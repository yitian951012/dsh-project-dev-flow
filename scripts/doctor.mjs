#!/usr/bin/env node
/**
 * doctor.mjs — 只读体检
 *
 * 回答「包与看板现在还健康吗」，只诊断不修复：
 *   包级：package.json / compatibility.json / skills 目录 / cordis.patch.yml / sources.lock 结构
 *   项目级（--root）：board.json 可解析性与统计 / manifest.json 可解析性
 *
 * 设计约束：
 *   - 只读：不写文件、不加锁、不修复。修复动作另开显式命令，避免体检顺手改坏 overlay。
 *   - 无第三方依赖：YAML 语义校验归 `check:patch`，本脚本只做存在性与关键字检查，并如实标注。
 *   - 退出码分级：0 全部 ok（允许 warn）；1 有 fail；2 用法错误。
 *   - docs 漂移不在本工具范围：那是 `check:sources` 的职责，重复实现会分裂判据。
 *
 * 用法：node scripts/doctor.mjs [--root <项目根>] [--json] [--no-color]
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readBoardStrict } from './board-store.mjs'
import { resolveProjectPaths } from './import-board.mjs'
import { validateLockShape } from './check-sources.mjs'

export const PLUGIN_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
export const REQUIRED_SKILLS = ['project-intake', 'project-dev-flow', 'project-docs', 'project-acceptance', 'project-case-distill']
export const REQUIRED_PATCH_KEYS = ['customSkillDirs', 'preset-project-dev-flow']

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

/** 每条检查返回 { id, level, detail }；level ∈ ok / warn / fail。 */
export function checkPackage(root = PLUGIN_ROOT) {
  const file = path.join(root, 'package.json')
  if (!existsSync(file)) return { id: 'package', level: 'fail', detail: 'package.json 不存在' }
  let pkg
  try { pkg = readJson(file) } catch (error) {
    return { id: 'package', level: 'fail', detail: `package.json 无法解析：${error.message}` }
  }
  const listed = Array.isArray(pkg.files) ? pkg.files : []
  const missing = listed.filter((rel) => !existsSync(path.join(root, rel)))
  if (missing.length > 0) return { id: 'package', level: 'fail', detail: `files 列出的路径缺失：${missing.join('、')}` }
  return { id: 'package', level: 'ok', detail: `${pkg.name}@${pkg.version}，files ${listed.length} 项齐全`, pkg }
}

export function checkCompatibility(root = PLUGIN_ROOT, pkg = null) {
  const file = path.join(root, 'compatibility.json')
  if (!existsSync(file)) return { id: 'compatibility', level: 'fail', detail: 'compatibility.json 不存在' }
  let compat
  try { compat = readJson(file) } catch (error) {
    return { id: 'compatibility', level: 'fail', detail: `compatibility.json 无法解析：${error.message}` }
  }
  const manifest = pkg ?? (() => { try { return readJson(path.join(root, 'package.json')) } catch { return null } })()
  if (!manifest) return { id: 'compatibility', level: 'warn', detail: '无法读取 package.json，跳过一致性比对' }
  const drift = []
  if (compat.package !== manifest.name) drift.push('package')
  if (JSON.stringify(compat.engines) !== JSON.stringify(manifest.engines)) drift.push('engines')
  if (drift.length > 0) return { id: 'compatibility', level: 'fail', detail: `与 package.json 漂移：${drift.join('、')}` }
  return { id: 'compatibility', level: 'ok', detail: `engines 一致，已校验运行时 ${compat.verifiedRuntime?.dsh ?? '未声明'}` }
}

export function checkSkills(root = PLUGIN_ROOT) {
  const dir = path.join(root, 'skills')
  if (!existsSync(dir)) return { id: 'skills', level: 'fail', detail: 'skills 目录不存在' }
  const missing = REQUIRED_SKILLS.filter((name) => !existsSync(path.join(dir, name, 'SKILL.md')))
  if (missing.length > 0) return { id: 'skills', level: 'fail', detail: `缺少 SKILL.md：${missing.join('、')}` }
  return { id: 'skills', level: 'ok', detail: `${REQUIRED_SKILLS.length} 个技能齐全` }
}

export function checkPatch(root = PLUGIN_ROOT) {
  const file = path.join(root, 'cordis.patch.yml')
  if (!existsSync(file)) return { id: 'patch', level: 'fail', detail: 'cordis.patch.yml 不存在' }
  const text = readFileSync(file, 'utf8')
  const missing = REQUIRED_PATCH_KEYS.filter((key) => !text.includes(key))
  if (missing.length > 0) return { id: 'patch', level: 'fail', detail: `缺少关键声明：${missing.join('、')}` }
  return { id: 'patch', level: 'ok', detail: `含 ${REQUIRED_PATCH_KEYS.join(' 与 ')}（YAML 语义由 check:patch 负责，本工具不重复）` }
}

export function checkLock(root = PLUGIN_ROOT) {
  const file = path.join(root, 'sources.lock.json')
  if (!existsSync(file)) return { id: 'lock', level: 'fail', detail: 'sources.lock.json 不存在' }
  let lock
  try { lock = readJson(file) } catch (error) {
    return { id: 'lock', level: 'fail', detail: `sources.lock.json 无法解析：${error.message}` }
  }
  const shape = validateLockShape(lock)
  if (shape.errors.length > 0) {
    return { id: 'lock', level: 'fail', detail: `${shape.errors.length} 条结构错误：${shape.errors[0].message}` }
  }
  const detail = `${shape.entries.length} 条登记${shape.warnings.length > 0 ? `，${shape.warnings.length} 条告警` : ''}`
  return { id: 'lock', level: shape.warnings.length > 0 ? 'warn' : 'ok', detail }
}

export function checkBoard(root) {
  const paths = resolveProjectPaths(path.resolve(root))
  const read = readBoardStrict(paths.board)
  if (!read.ok) return { id: 'board', level: 'fail', detail: `${read.code}：${read.message ?? paths.board}` }
  const board = read.board
  const items = Array.isArray(board.items) ? board.items : []
  const overlays = items.filter((item) => item && item.overlay).length
  return {
    id: 'board',
    level: 'ok',
    detail: `rev=${board.rev ?? 0}，items=${items.length}，overlay=${overlays}，board=${paths.boardRel}`
  }
}

export function checkManifest(root) {
  const file = path.join(path.resolve(root), '.dsh', 'project-board', 'manifest.json')
  if (!existsSync(file)) {
    return { id: 'manifest', level: 'warn', detail: '未配置 manifest.json（使用默认 docs/ 与 board 路径，不是缺陷）' }
  }
  try {
    readJson(file)
  } catch (error) {
    return { id: 'manifest', level: 'fail', detail: `manifest.json 无法解析：${error.message}` }
  }
  return { id: 'manifest', level: 'ok', detail: 'manifest.json 可解析' }
}

/**
 * 跑全部检查。
 * @param {{ root?: string, packageRoot?: string }} options root 为目标项目根；packageRoot 为插件包根。
 * @returns {{ ok: boolean, checks: Array, failed: string[], warned: string[] }}
 */
export function runDoctor(options = {}) {
  const packageRoot = options.packageRoot ?? PLUGIN_ROOT
  const root = options.root ? path.resolve(options.root) : null

  const pkgCheck = checkPackage(packageRoot)
  const checks = [
    pkgCheck,
    checkCompatibility(packageRoot, pkgCheck.pkg ?? null),
    checkSkills(packageRoot),
    checkPatch(packageRoot),
    checkLock(packageRoot)
  ]
  if (root) {
    if (!existsSync(root)) {
      checks.push({ id: 'root', level: 'fail', detail: `--root 指向的目录不存在：${root}` })
    } else {
      checks.push(checkBoard(root), checkManifest(root))
    }
  }

  const failed = checks.filter((item) => item.level === 'fail').map((item) => item.id)
  const warned = checks.filter((item) => item.level === 'warn').map((item) => item.id)
  return { ok: failed.length === 0, checks, failed, warned, root }
}

function paint(level, text, enabled) {
  if (!enabled) return text
  const color = level === 'fail' ? 31 : level === 'warn' ? 33 : 32
  return `\u001b[${color}m${text}\u001b[0m`
}

function main(argv) {
  const json = argv.includes('--json')
  const noColor = argv.includes('--no-color')
  const rootIndex = argv.indexOf('--root')
  const root = rootIndex >= 0 ? argv[rootIndex + 1] : null
  if (rootIndex >= 0 && !root) {
    process.stderr.write('用法：node scripts/doctor.mjs [--root <项目根>] [--json] [--no-color]\n')
    return 2
  }

  const result = runDoctor({ root })
  if (json) {
    process.stdout.write(`${JSON.stringify({ tool: 'dsh-project-dev-flow/doctor', ...result }, null, 2)}\n`)
    return result.ok ? 0 : 1
  }

  const color = !noColor && process.stdout.isTTY === true
  process.stdout.write('\nDSH 项目开发流程 · doctor（只读）\n')
  for (const item of result.checks) {
    const icon = item.level === 'fail' ? '✘' : item.level === 'warn' ? '⚠' : '✔'
    process.stdout.write(`${paint(item.level, icon, color)} ${item.id.padEnd(14)} ${item.detail}\n`)
  }
  process.stdout.write(`\n${result.ok ? '✔ 无失败项' : `✘ ${result.failed.length} 项失败：${result.failed.join('、')}`}`)
  process.stdout.write(result.warned.length > 0 ? `；告警：${result.warned.join('、')}\n` : '\n')
  if (!root) process.stdout.write('ℹ 未指定 --root，已跳过项目级检查（board / manifest）\n')
  process.stdout.write('ℹ 本工具只读：不修复、不加锁；docs 漂移由 check:sources 负责\n')
  return result.ok ? 0 : 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
