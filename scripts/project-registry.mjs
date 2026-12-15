/**
 * project-registry.mjs — 绑定项目的持久化注册表（单一事实源）。
 *
 * 位置：<profile>/plugin-data/yitian951012.dsh-project-dev-flow/projects.json
 * 约定：只写这个文件；config 里的 projects 视为“手写默认”，合并时优先。
 * 原子写：同目录唯一 tmp → rename；读改写由 updateRegistry 在进程内队列 + 跨进程目录锁内完成。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { acquireFileLock } from './file-lock.mjs'

const PACKAGE_DIR = 'yitian951012.dsh-project-dev-flow'
const FILE = 'projects.json'
const plainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** 解析注册表路径：profileContext.dir > DSH_PROFILE_DIR > DSH_HOME/profiles/<DSH_PROFILE> > ~/.dsh。 */
export function registryPath(runtime = {}) {
  const ctx = runtime.ctx
  const profileDir = (ctx && typeof ctx.get === 'function' ? ctx.get('profileContext') : null)?.dir
    || process.env.DSH_PROFILE_DIR
  if (profileDir) return join(profileDir, 'plugin-data', PACKAGE_DIR, FILE)

  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  const profile = process.env.DSH_PROFILE
  if (profile) return join(home, 'profiles', profile, 'plugin-data', PACKAGE_DIR, FILE)
  return join(home, 'plugin-data', PACKAGE_DIR, FILE)
}

export function readRegistry(file) {
  if (!file || !existsSync(file)) return { projects: [], error: null, mtimeMs: 0 }
  try {
    const text = readFileSync(file, 'utf8')
    const data = JSON.parse(text)
    if (!plainObject(data) || data.schemaVersion !== 1 || !Array.isArray(data.projects)) {
      return { projects: [], error: '注册表结构无效：需要 { schemaVersion: 1, projects: [] }', mtimeMs: 0 }
    }
    for (let i = 0; i < data.projects.length; i += 1) {
      const entry = data.projects[i]
      if (!plainObject(entry) || typeof entry.root !== 'string' || !entry.root.trim()) {
        return { projects: [], error: `注册表结构无效：projects[${i}] 缺少 root`, mtimeMs: 0 }
      }
      if (entry.docs !== undefined && typeof entry.docs !== 'string') {
        return { projects: [], error: `注册表结构无效：projects[${i}].docs 必须是字符串`, mtimeMs: 0 }
      }
      if (entry.board !== undefined && typeof entry.board !== 'string') {
        return { projects: [], error: `注册表结构无效：projects[${i}].board 必须是字符串`, mtimeMs: 0 }
      }
    }
    return { projects: data.projects, error: null, mtimeMs: statSync(file).mtimeMs }
  } catch (error) {
    // 坏文件不静默覆盖：交给调用方决定是否重建。
    return { projects: [], error: `注册表无法解析：${String(error?.message ?? error)}`, mtimeMs: 0 }
  }
}

function writeRegistryUnlocked(file, projects) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${randomUUID().slice(0, 8)}.tmp`
  try {
    writeFileSync(tmp, `${JSON.stringify({ schemaVersion: 1, projects }, null, 2)}\n`, 'utf8')
    renameSync(tmp, file)
  } catch (error) {
    try { rmSync(tmp, { force: true }) } catch { /* 忽略 */ }
    throw error
  }
}

let queue = Promise.resolve()

function enqueue(task) {
  const result = queue.then(task, task)
  queue = result.then(() => undefined, () => undefined)
  return result
}

/** 原子写；同一进程内串行。路由层应优先使用 updateRegistry 把读改写放进同一临界区。 */
export function writeRegistry(file, projects) {
  return enqueue(() => writeRegistryUnlocked(file, projects))
}

/**
 * 在跨进程锁 + 进程内队列内完成「读 → 校验 → 合并 → 写」。
 * mutator 返回 { write: true, projects, ... } 才写盘；返回其它结构原样透传。
 * 若写盘失败且 mutator 给了 onPersistError，会执行它清理本次已产生的副作用。
 */
export function updateRegistry(file, mutator) {
  return enqueue(async () => {
    const abs = resolve(file)
    const lock = await acquireFileLock(`${abs}.lock`, { timeoutMs: 5_000, staleMs: 10_000, pollMs: 10 })
    if (!lock.ok) return lock
    try {
      const reg = readRegistry(abs)
      if (reg.error) return { ok: false, status: 500, code: 'registry_corrupt', message: reg.error }
      let outcome
      try {
        outcome = await mutator(reg.projects.slice())
      } catch (error) {
        return { ok: false, status: 500, code: 'persist_failed', message: String(error?.message ?? error) }
      }
      if (!outcome || outcome.write !== true) return outcome
      try {
        writeRegistryUnlocked(abs, outcome.projects)
        return outcome
      } catch (error) {
        if (typeof outcome.onPersistError === 'function') {
          try { await outcome.onPersistError() } catch { /* 清理失败不得掩盖原始写盘错误 */ }
        }
        return { ok: false, status: 500, code: 'persist_failed', message: String(error?.message ?? error), ...(outcome.snippet ? { snippet: outcome.snippet } : {}) }
      }
    } finally {
      lock.release()
    }
  })
}

/** 合并：config（手写默认）优先；按绝对路径去重。 */
export function mergeProjects(configProjects, registryProjects) {
  const seen = new Set()
  const out = []
  for (const p of [...configProjects, ...registryProjects]) {
    if (!p || typeof p !== 'object') continue
    const root = typeof p.root === 'string' ? resolve(p.root) : ''
    if (!root || seen.has(root)) continue
    seen.add(root)
    out.push(p)
  }
  return out
}

/** 生成不与现有 id 冲突的项目 id。 */
export function uniqueProjectId(projects, base) {
  const taken = new Set(projects.map((p) => String(p?.id ?? '')))
  const clean = String(base || 'project')
  if (!taken.has(clean)) return clean
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${clean}-${i}`
    if (!taken.has(candidate)) return candidate
  }
  return `${clean}-${Date.now()}`
}
