#!/usr/bin/env node
/**
 * board-store.mjs — 看板 3.1.0 单写者存储引擎
 *
 * Host 工具（project_board）与 HTTP 写路由共用本模块，保证只有一套写盘、加锁与回滚语义：
 *   1. 文件锁（.board.lock）：openSync(..., 'wx') 原子抢锁，超过 staleMs 自动回收失活锁。
 *   2. CAS（ifRev）：所有人工/Agent 写操作必须携带期望 rev，不符返回 conflict，绝不静默覆盖。
 *   3. 幂等（opId）：同一 opId 已记录于 journal 时原样返回，不递增 rev。
 *   4. 历史与撤销：每次变更留存最近 20 份写前快照（.board.history/board.<rev>.json）并追加 journal；
 *      undo 仅撤销最近一条尚未被覆盖的 move/patch 记录。
 *   5. 权限守卫：actor === 'agent' 禁止将任何卡片置为 done（forbidden_done）。
 *   6. 原子写盘：同目录临时文件 + renameSync（含 Windows EPERM/EBUSY 短重试）。
 */
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { bodyOf, buildBoard, mergeOverlay, sameBody } from './import-board.mjs'

export const VALID_LANES = Object.freeze(['todo', 'doing', 'verify', 'decision', 'blocked', 'done'])
export const NON_WRITABLE_KINDS = new Set(['stage', 'gate'])
export const DEFAULT_STALE_LOCK_MS = 10_000
export const DEFAULT_LOCK_TIMEOUT_MS = 2_000
export const MAX_HISTORY = 20
export const MAX_JOURNAL = 50

const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EBUSY', 'EACCES'])

function sleep(ms) {
  return new Promise((resolveTimer) => setTimeout(resolveTimer, ms))
}

function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function cleanOverlay(raw) {
  if (!raw || typeof raw !== 'object') return undefined
  const out = {}
  if (typeof raw.lane === 'string' && VALID_LANES.includes(raw.lane)) out.lane = raw.lane
  if (typeof raw.order === 'number' && Number.isFinite(raw.order)) out.order = raw.order
  if (typeof raw.note === 'string' && raw.note.trim() !== '') out.note = raw.note
  return Object.keys(out).length > 0 ? out : undefined
}

function historyDirFor(boardPath) {
  return join(dirname(boardPath), '.board.history')
}

function lockPathFor(boardPath) {
  return join(dirname(boardPath), '.board.lock')
}

function readLockAgeMs(lockFile) {
  try {
    const raw = readFileSync(lockFile, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed.at === 'string') {
      const ts = Date.parse(parsed.at)
      if (Number.isFinite(ts)) return Math.max(0, Date.now() - ts)
    }
  } catch { /* 锁文件损坏或正在写入：退回文件 mtime 判定 */ }
  try {
    const st = statSync(lockFile)
    return Math.max(0, Date.now() - st.mtimeMs)
  } catch {
    return 0
  }
}

function tryUnlinkOwnLock(lockFile, nonce) {
  try {
    const raw = readFileSync(lockFile, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && parsed.nonce !== nonce) return
  } catch { /* 锁不可读时不误删别人锁；若已不存在则忽略 */ }
  try {
    unlinkSync(lockFile)
  } catch { /* 忽略 ENOENT */ }
}

/** 获取目录级 .board.lock 并执行异步写事务。 */
export async function withBoardLock(boardPath, fn, opts = {}) {
  const absBoard = resolve(boardPath)
  const dir = dirname(absBoard)
  mkdirSync(dir, { recursive: true })
  const lockFile = lockPathFor(absBoard)
  const staleMs = Number.isFinite(opts.staleMs) ? Math.max(0, opts.staleMs) : DEFAULT_STALE_LOCK_MS
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? Math.max(10, opts.timeoutMs) : DEFAULT_LOCK_TIMEOUT_MS
  const pollMs = Number.isFinite(opts.pollMs) ? Math.max(5, opts.pollMs) : 20
  const nonce = randomUUID()
  const deadline = Date.now() + timeoutMs

  let acquired = false
  while (!acquired) {
    let fd = null
    try {
      fd = openSync(lockFile, 'wx')
      const payload = JSON.stringify({
        pid: process.pid,
        nonce,
        opId: typeof opts.opId === 'string' ? opts.opId : null,
        at: new Date().toISOString()
      })
      writeFileSync(fd, payload, 'utf8')
      closeSync(fd)
      fd = null
      acquired = true
    } catch (error) {
      if (fd !== null) {
        try { closeSync(fd) } catch { /* 忽略 */ }
      }
      if (error?.code !== 'EEXIST') {
        return { ok: false, status: 500, code: 'lock_error', message: `无法创建看板锁：${String(error?.message ?? error)}` }
      }
      if (readLockAgeMs(lockFile) >= staleMs) {
        try { unlinkSync(lockFile) } catch { /* 可能已被另一进程抢先清理 */ }
        continue
      }
      if (Date.now() >= deadline) {
        return { ok: false, status: 423, code: 'lock_timeout', message: '看板正在被其他操作写入，请稍后重试' }
      }
      await sleep(pollMs)
    }
  }

  try {
    return await fn()
  } finally {
    tryUnlinkOwnLock(lockFile, nonce)
  }
}

/** 写前把旧 board.<rev>.json 存入 .board.history/，仅保留最近 MAX_HISTORY 份。 */
function saveHistorySnapshot(boardPath, board) {
  const rev = Number.isInteger(board?.rev) ? board.rev : 0
  const dir = historyDirFor(boardPath)
  mkdirSync(dir, { recursive: true })
  const snapPath = join(dir, `board.${rev}.json`)
  writeFileSync(snapPath, `${JSON.stringify(board, null, 2)}\n`, 'utf8')

  try {
    const files = readdirSync(dir)
      .map((name) => {
        const m = /^board\.(\d+)\.json$/.exec(name)
        return m ? { name, rev: Number(m[1]) } : null
      })
      .filter(Boolean)
      .sort((a, b) => a.rev - b.rev)
    const excess = files.length - MAX_HISTORY
    for (let i = 0; i < excess; i += 1) {
      try { unlinkSync(join(dir, files[i].name)) } catch { /* 忽略 */ }
    }
  } catch { /* 清理失败不影响主流程 */ }
}

/** 同目录临时文件 + renameSync（含 Windows EPERM/EBUSY 有限次短重试）。 */
export async function atomicWriteJson(filePath, payload, opts = {}) {
  const abs = resolve(filePath)
  mkdirSync(dirname(abs), { recursive: true })
  const tmp = `${abs}.${randomUUID().slice(0, 8)}.tmp`
  const text = `${JSON.stringify(payload, null, 2)}\n`
  writeFileSync(tmp, text, 'utf8')

  const delays = Array.isArray(opts.retryDelaysMs) ? opts.retryDelaysMs : [15, 30, 60, 120]
  let lastError = null
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    try {
      if (typeof opts.renameFn === 'function') opts.renameFn(tmp, abs)
      else renameSync(tmp, abs)
      return { ok: true, tmp }
    } catch (error) {
      lastError = error
      if (!RETRYABLE_RENAME_CODES.has(error?.code) || attempt === delays.length) break
      await sleep(delays[attempt])
    }
  }
  try { unlinkSync(tmp) } catch { /* 忽略 */ }
  return {
    ok: false,
    status: 500,
    code: 'write_failed',
    message: `原子写盘失败：${String(lastError?.message ?? lastError)}`
  }
}

export function readBoardStrict(boardPath) {
  if (!existsSync(boardPath)) {
    return { ok: false, status: 404, code: 'no_board', message: `看板文件不存在：${boardPath}`, file: boardPath }
  }
  let board
  try {
    board = JSON.parse(readFileSync(boardPath, 'utf8'))
  } catch (error) {
    return { ok: false, status: 400, code: 'schema_error', message: `board.json 无法解析：${String(error?.message ?? error)}`, file: boardPath }
  }
  if (board?.schemaVersion !== 1 || !Array.isArray(board.items)) {
    return { ok: false, status: 400, code: 'schema_error', message: 'board.json 的 schemaVersion 不是 1，或 items 缺失', file: boardPath }
  }
  return { ok: true, board, file: boardPath }
}

/** 匹配目标卡片：优先 (id + kind + anchor)，无歧义时允许只按 id 匹配（跳过只读节点卡）。 */
function findTargetIndex(items, { id, kind, anchorDoc, anchorLine } = {}) {
  if (typeof id !== 'string' || id.trim() === '') return { ok: false, status: 400, code: 'missing_id', message: '缺少卡片 id' }
  const targetId = id.trim()
  const candidates = []
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i]
    if (!it || it.id !== targetId) continue
    if (kind && it.kind !== kind) continue
    if (anchorDoc && it.anchor?.doc !== anchorDoc) continue
    if (Number.isInteger(anchorLine) && it.anchor?.line !== anchorLine) continue
    candidates.push(i)
  }
  if (candidates.length === 0) {
    return { ok: false, status: 404, code: 'unknown_item', message: `未找到卡片：${targetId}` }
  }
  if (candidates.length > 1) {
    const writable = candidates.filter((idx) => !NON_WRITABLE_KINDS.has(items[idx].kind))
    if (writable.length === 1) return { ok: true, index: writable[0] }
    return {
      ok: false,
      status: 409,
      code: 'ambiguous_item',
      message: `卡片 id「${targetId}」在多个台账中重复出现，请同时传入 kind 或 anchor.doc`
    }
  }
  return { ok: true, index: candidates[0] }
}

function checkIdempotent(board, opId) {
  if (typeof opId !== 'string' || !opId.trim()) return null
  const journal = Array.isArray(board.journal) ? board.journal : []
  const hit = [...journal].reverse().find((entry) => entry && entry.opId === opId.trim())
  if (!hit) return null
  const item = hit.id ? (board.items.find((it) => it.id === hit.id && (!hit.kind || it.kind === hit.kind)) ?? null) : null
  return { ok: true, idempotent: true, rev: board.rev ?? 0, board, item, journalEntry: hit }
}

function checkCas(board, ifRev) {
  if (!Number.isInteger(ifRev) || ifRev < 0) {
    return { ok: false, status: 400, code: 'missing_rev', message: '写操作必须传入有效的整数 ifRev' }
  }
  const currentRev = Number.isInteger(board.rev) ? board.rev : 0
  if (ifRev !== currentRev) {
    return {
      ok: false,
      status: 409,
      code: 'conflict',
      currentRev,
      board,
      message: `看板已被其他操作更新（期望 rev ${ifRev}，当前已是 rev ${currentRev}），请刷新后再试`
    }
  }
  return null
}

function appendJournal(board, entry) {
  const prev = Array.isArray(board.journal) ? board.journal : []
  return [...prev.slice(-(MAX_JOURNAL - 1)), entry]
}

/** 移动卡片列位（或同步更新 note），强制执行 Actor Guard、CAS 与历史留存。 */
export async function moveItem({ boardPath, id, kind, anchorDoc, anchorLine, lane, note, ifRev, actor = 'user', opId, lockOpts, writeOpts } = {}) {
  const targetLane = typeof lane === 'string' ? lane.trim() : ''
  if (!VALID_LANES.includes(targetLane)) {
    return { ok: false, status: 400, code: 'invalid_lane', message: `不支持的目标列：${targetLane || '(空)'}` }
  }
  if (actor === 'agent' && targetLane === 'done') {
    return {
      ok: false,
      status: 403,
      code: 'forbidden_done',
      message: 'Agent 不允许直接将卡片置为 done，请先移至待验收/待裁决并由人类签认'
    }
  }

  return withBoardLock(boardPath, async () => {
    const read = readBoardStrict(boardPath)
    if (!read.ok) return read
    const board = read.board

    const dup = checkIdempotent(board, opId)
    if (dup) return dup

    const cas = checkCas(board, ifRev)
    if (cas) return cas

    const located = findTargetIndex(board.items, { id, kind, anchorDoc, anchorLine })
    if (!located.ok) return located

    const target = board.items[located.index]
    if (NON_WRITABLE_KINDS.has(target.kind)) {
      return { ok: false, status: 400, code: 'invalid_target', message: `节点卡（${target.kind}）由文档派生，不可移列` }
    }

    const beforeOverlay = target.overlay ? cloneJson(target.overlay) : null
    const nextRaw = { ...(beforeOverlay || {}), lane: targetLane }
    if (typeof note === 'string') nextRaw.note = note
    const afterOverlay = cleanOverlay(nextRaw) ?? null

    const prevRev = Number.isInteger(board.rev) ? board.rev : 0
    const nextRev = prevRev + 1
    saveHistorySnapshot(boardPath, board)

    const items = board.items.slice()
    const updatedItem = { ...target }
    if (afterOverlay) updatedItem.overlay = afterOverlay
    else delete updatedItem.overlay
    items[located.index] = updatedItem

    const journalEntry = {
      rev: nextRev,
      op: 'move',
      opId: typeof opId === 'string' && opId.trim() ? opId.trim() : randomUUID(),
      id: target.id,
      kind: target.kind,
      anchor: target.anchor ? { doc: target.anchor.doc, line: target.anchor.line } : undefined,
      from: beforeOverlay?.lane ?? target.derived?.lane ?? 'todo',
      to: targetLane,
      before: beforeOverlay,
      after: afterOverlay,
      by: actor,
      at: new Date().toISOString()
    }

    const nextBoard = {
      ...board,
      rev: nextRev,
      items,
      journal: appendJournal(board, journalEntry)
    }

    const written = await atomicWriteJson(boardPath, nextBoard, writeOpts)
    if (!written.ok) return written
    return { ok: true, rev: nextRev, board: nextBoard, item: updatedItem, journalEntry }
  }, { ...lockOpts, opId })
}

/** 更新卡片 overlay 备注或排序（不改变 lane 与 derived）。 */
export async function patchItem({ boardPath, id, kind, anchorDoc, anchorLine, note, order, ifRev, actor = 'user', opId, lockOpts, writeOpts } = {}) {
  const hasNote = typeof note === 'string'
  const hasOrder = typeof order === 'number' && Number.isFinite(order)
  if (!hasNote && !hasOrder) {
    return { ok: false, status: 400, code: 'empty_patch', message: 'patch 至少需要提供 note 或 order' }
  }

  return withBoardLock(boardPath, async () => {
    const read = readBoardStrict(boardPath)
    if (!read.ok) return read
    const board = read.board

    const dup = checkIdempotent(board, opId)
    if (dup) return dup

    const cas = checkCas(board, ifRev)
    if (cas) return cas

    const located = findTargetIndex(board.items, { id, kind, anchorDoc, anchorLine })
    if (!located.ok) return located

    const target = board.items[located.index]
    if (NON_WRITABLE_KINDS.has(target.kind)) {
      return { ok: false, status: 400, code: 'invalid_target', message: `节点卡（${target.kind}）不可修改 overlay` }
    }

    const beforeOverlay = target.overlay ? cloneJson(target.overlay) : null
    const nextRaw = { ...(beforeOverlay || {}) }
    if (hasNote) nextRaw.note = note
    if (hasOrder) nextRaw.order = order
    const afterOverlay = cleanOverlay(nextRaw) ?? null

    const prevRev = Number.isInteger(board.rev) ? board.rev : 0
    const nextRev = prevRev + 1
    saveHistorySnapshot(boardPath, board)

    const items = board.items.slice()
    const updatedItem = { ...target }
    if (afterOverlay) updatedItem.overlay = afterOverlay
    else delete updatedItem.overlay
    items[located.index] = updatedItem

    const journalEntry = {
      rev: nextRev,
      op: 'patch',
      opId: typeof opId === 'string' && opId.trim() ? opId.trim() : randomUUID(),
      id: target.id,
      kind: target.kind,
      anchor: target.anchor ? { doc: target.anchor.doc, line: target.anchor.line } : undefined,
      before: beforeOverlay,
      after: afterOverlay,
      by: actor,
      at: new Date().toISOString()
    }

    const nextBoard = {
      ...board,
      rev: nextRev,
      items,
      journal: appendJournal(board, journalEntry)
    }

    const written = await atomicWriteJson(boardPath, nextBoard, writeOpts)
    if (!written.ok) return written
    return { ok: true, rev: nextRev, board: nextBoard, item: updatedItem, journalEntry }
  }, { ...lockOpts, opId })
}

/** 精确撤销最近一条尚未被新写入/导入覆盖的 move 或 patch 操作。 */
export async function undoBoard({ boardPath, ifRev, targetRev, actor = 'user', opId, lockOpts, writeOpts } = {}) {
  return withBoardLock(boardPath, async () => {
    const read = readBoardStrict(boardPath)
    if (!read.ok) return read
    const board = read.board

    const dup = checkIdempotent(board, opId)
    if (dup) return dup

    const cas = checkCas(board, ifRev)
    if (cas) return cas

    const journal = Array.isArray(board.journal) ? board.journal : []
    const last = journal[journal.length - 1]
    if (!last || (last.op !== 'move' && last.op !== 'patch')) {
      return { ok: false, status: 409, code: 'nothing_to_undo', currentRev: board.rev ?? 0, message: '没有可撤销的最近操作' }
    }
    if (Number.isInteger(targetRev) && last.rev !== targetRev) {
      return {
        ok: false,
        status: 409,
        code: 'conflict',
        currentRev: board.rev ?? 0,
        board,
        message: `只能撤销最新操作（targetRev=${targetRev}，当前最新为 rev ${last.rev}）`
      }
    }

    const located = findTargetIndex(board.items, {
      id: last.id,
      kind: last.kind,
      anchorDoc: last.anchor?.doc,
      anchorLine: last.anchor?.line
    })
    if (!located.ok) {
      return { ok: false, status: 409, code: 'item_missing', message: `无法撤销：卡片「${last.id}」已不存在` }
    }

    const target = board.items[located.index]
    const currentOverlay = target.overlay ? cloneJson(target.overlay) : null
    const restoredOverlay = last.before ? cleanOverlay(cloneJson(last.before)) ?? null : null

    const prevRev = Number.isInteger(board.rev) ? board.rev : 0
    const nextRev = prevRev + 1
    saveHistorySnapshot(boardPath, board)

    const items = board.items.slice()
    const updatedItem = { ...target }
    if (restoredOverlay) updatedItem.overlay = restoredOverlay
    else delete updatedItem.overlay
    items[located.index] = updatedItem

    const journalEntry = {
      rev: nextRev,
      op: 'undo',
      opId: typeof opId === 'string' && opId.trim() ? opId.trim() : randomUUID(),
      id: target.id,
      kind: target.kind,
      anchor: target.anchor ? { doc: target.anchor.doc, line: target.anchor.line } : undefined,
      undoneRev: last.rev,
      before: currentOverlay,
      after: restoredOverlay,
      by: actor,
      at: new Date().toISOString()
    }

    const nextBoard = {
      ...board,
      rev: nextRev,
      items,
      journal: appendJournal(board, journalEntry)
    }

    const written = await atomicWriteJson(boardPath, nextBoard, writeOpts)
    if (!written.ok) return written
    return { ok: true, rev: nextRev, undoneRev: last.rev, board: nextBoard, item: updatedItem, journalEntry }
  }, { ...lockOpts, opId })
}

/** 锁内从 docs 重新派生：严格保留既有 overlay、rev 与 journal，内容无变化时不写盘。 */
export async function importIntoBoard({ root, docs, boardPath, actor = 'user', opId, lockOpts, writeOpts } = {}) {
  const absRoot = resolve(root)
  const built = buildBoard(absRoot, { docs })
  if (!built.body) {
    return { ok: false, status: 422, code: 'no_docs', message: built.error || '无法派生看板数据' }
  }

  return withBoardLock(boardPath, async () => {
    let prev = null
    if (existsSync(boardPath)) {
      const read = readBoardStrict(boardPath)
      if (!read.ok) return read
      prev = read.board
    }

    const dup = prev ? checkIdempotent(prev, opId) : null
    if (dup) return { ...dup, items: prev.items.length, path: boardPath, noop: true }

    const merged = mergeOverlay(built.body, prev)
    if (prev && sameBody(merged.body, bodyOf(prev))) {
      return {
        ok: true,
        noop: true,
        rev: prev.rev ?? 0,
        items: merged.body.items.length,
        dropped: merged.dropped,
        board: prev,
        path: boardPath
      }
    }

    if (prev) saveHistorySnapshot(boardPath, prev)
    const prevRev = prev && Number.isInteger(prev.rev) ? prev.rev : 0
    const nextRev = prevRev + 1
    const journalEntry = {
      rev: nextRev,
      op: 'import',
      opId: typeof opId === 'string' && opId.trim() ? opId.trim() : randomUUID(),
      items: merged.body.items.length,
      by: actor,
      at: new Date().toISOString()
    }
    const nextBoard = {
      ...merged.body,
      rev: nextRev,
      journal: appendJournal(prev ?? { journal: [] }, journalEntry)
    }

    const written = await atomicWriteJson(boardPath, nextBoard, writeOpts)
    if (!written.ok) return written
    return {
      ok: true,
      noop: false,
      rev: nextRev,
      items: nextBoard.items.length,
      dropped: merged.dropped,
      board: nextBoard,
      path: boardPath,
      journalEntry
    }
  }, { ...lockOpts, opId })
}
