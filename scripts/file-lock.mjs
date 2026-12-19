/**
 * file-lock.mjs — 带心跳与存活持有者保护的目录锁（跨进程）。
 *
 * 安全口径：
 * - 抢锁用 mkdir 原子完成；锁目录内 owner.json 记录 pid / nonce。
 * - 持有者存活时无论锁年龄多大都不得回收；心跳只用于异常/损坏锁的陈旧判断。
 * - 只有 owner 进程已退出（或锁结构损坏且超过 staleMs）才在 reclaim gate 保护下回收，
 *   不会把另一位活跃写者刚创建的新锁当成旧锁删除。
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'

const sleep = (ms) => new Promise((resolveTimer) => setTimeout(resolveTimer, ms))

function ownerFile(lockDir) {
  return join(lockDir, 'owner.json')
}

function readOwner(lockDir) {
  try {
    const parsed = JSON.parse(readFileSync(ownerFile(lockDir), 'utf8'))
    if (parsed && typeof parsed === 'object' && Number.isInteger(parsed.pid) && typeof parsed.nonce === 'string') {
      return parsed
    }
  } catch { /* 尚未写完、损坏或已消失 */ }
  return null
}

function ageMs(lockDir) {
  try {
    return Math.max(0, Date.now() - statSync(lockDir).mtimeMs)
  } catch {
    return 0
  }
}

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

function tryCreateLock(lockDir, owner) {
  try {
    mkdirSync(lockDir)
  } catch (error) {
    if (error?.code === 'EEXIST') return false
    throw error
  }
  try {
    writeFileSync(ownerFile(lockDir), JSON.stringify(owner), 'utf8')
    return true
  } catch (error) {
    try { rmSync(lockDir, { recursive: true, force: true }) } catch { /* 忽略 */ }
    throw error
  }
}

function deadOwner(lockDir, staleMs) {
  const owner = readOwner(lockDir)
  if (owner) return !isProcessAlive(owner.pid)
  return ageMs(lockDir) >= staleMs
}

/** 在 reclaim gate 内二次核验并回收；拿不到 gate 时不做任何破坏性动作。 */
function reclaimIfDead(lockDir, staleMs) {
  const gate = `${lockDir}.reclaim`
  const gateOwner = { pid: process.pid, nonce: randomUUID(), at: new Date().toISOString() }
  if (!tryCreateLock(gate, gateOwner)) {
    const holder = readOwner(gate)
    const gateDead = holder ? !isProcessAlive(holder.pid) : ageMs(gate) >= staleMs
    if (gateDead && ageMs(gate) >= Math.min(staleMs, 100)) {
      try { rmSync(gate, { recursive: true, force: true }) } catch { /* 其他回收者已处理 */ }
    }
    return
  }
  try {
    if (!existsSync(lockDir) || !deadOwner(lockDir, staleMs)) return
    const tombstone = `${lockDir}.stale.${randomUUID()}`
    try {
      renameSync(lockDir, tombstone)
    } catch { return }
    try { rmSync(tombstone, { recursive: true, force: true }) } catch { /* 残留墓碑不影响互斥 */ }
  } finally {
    const holder = readOwner(gate)
    if (holder?.nonce === gateOwner.nonce) {
      try { rmSync(gate, { recursive: true, force: true }) } catch { /* 忽略 */ }
    }
  }
}

/**
 * @returns {Promise<{ok:true, release:()=>void}|{ok:false,status:number,code:string,message:string}>}
 */
export async function acquireFileLock(lockDir, opts = {}) {
  const absLock = resolve(lockDir)
  const signal = opts.signal
  const aborted = () => ({
    ok: false,
    status: 499,
    code: 'aborted',
    message: '操作已取消，未获取锁、未写入资源'
  })
  if (signal?.aborted) return aborted()
  mkdirSync(dirname(absLock), { recursive: true })
  const staleMs = Number.isFinite(opts.staleMs) ? Math.max(0, opts.staleMs) : 10_000
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? Math.max(10, opts.timeoutMs) : 2_000
  const pollMs = Number.isFinite(opts.pollMs) ? Math.max(5, opts.pollMs) : 20
  const nonce = randomUUID()
  const owner = {
    pid: process.pid,
    nonce,
    opId: typeof opts.opId === 'string' ? opts.opId : null,
    at: new Date().toISOString()
  }
  const deadline = Date.now() + timeoutMs

  for (;;) {
    if (signal?.aborted) return aborted()
    let created = false
    try {
      created = tryCreateLock(absLock, owner)
    } catch (error) {
      return {
        ok: false,
        status: 500,
        code: 'lock_error',
        message: `无法创建锁：${String(error?.message ?? error)}`
      }
    }
    if (created) {
      const intervalMs = Math.max(20, Math.min(Math.floor(staleMs / 3) || 20, 1_000))
      const heartbeat = setInterval(() => {
        try {
          const now = new Date()
          utimesSync(absLock, now, now)
        } catch { /* 锁已被清理或文件系统不支持 mtime：pid 存活判断仍有效 */ }
      }, intervalMs)
      heartbeat.unref?.()
      let released = false
      const release = () => {
        if (released) return
        released = true
        clearInterval(heartbeat)
        const current = readOwner(absLock)
        if (current?.nonce !== nonce) return
        try { rmSync(absLock, { recursive: true, force: true }) } catch { /* 忽略 */ }
      }
      if (signal?.aborted) {
        release()
        return aborted()
      }
      return { ok: true, release }
    }

    if (existsSync(absLock) && deadOwner(absLock, staleMs)) reclaimIfDead(absLock, staleMs)
    if (Date.now() >= deadline) {
      return { ok: false, status: 423, code: 'lock_timeout', message: '资源正在被其他操作写入，请稍后重试' }
    }
    await sleep(pollMs)
  }
}
