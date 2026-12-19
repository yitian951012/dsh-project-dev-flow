#!/usr/bin/env node
/**
 * board-store.mjs — 看板单写者存储引擎
 *
 * Host 工具（project_board）、HTTP 写路由与 CLI 导入共用本模块：
 *   1. 目录锁（.board.lock/）：mkdir 原子抢锁，心跳 + 存活 PID 判定；活跃持有者不被按年龄抢占。
 *   2. CAS（ifRev）：move/patch/undo/import 全部强制期望 rev；首次导入用 ifRev=0。
 *   3. 幂等（opId）：同一 opId + 同一请求指纹原样返回；同 opId 换目标/动作返回 idempotency_conflict。
 *   4. 历史与撤销：成功写入后保存写前快照（最近 20 份）；undo 只撤销最近一条 move/patch。
 *   5. 权限守卫：actor === 'agent' 禁止把任何卡片置为 done（包括 undo 的有效结果）。
 *   6. 原子写盘：同目录唯一临时文件 + renameSync（Windows EPERM/EBUSY 有限重试），失败不留历史快照。
 *   7. 严格读：board.json 必须符合 schema v1 的字段类型；损坏文件绝不当作空看板覆盖。
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { bodyOf, buildBoard, mergeOverlay, sameBody } from './import-board.mjs'
import { acquireFileLock } from './file-lock.mjs'

export const VALID_LANES = Object.freeze(['todo', 'doing', 'verify', 'decision', 'blocked', 'done'])
const VALID_KINDS = Object.freeze(['stage', 'gate', 'wbs', 'decision', 'task', 'issue', 'next'])
const VALID_STATUSES = Object.freeze(['done', 'partial', 'missing', 'hold', 'unknown'])
const VALID_ROLES = Object.freeze(['status', 'wbs', 'decisions', 'issues', 'next', 'unmapped'])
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

function abortIfRequested(lockOpts) {
  if (!lockOpts?.signal?.aborted) return null
  return {
    ok: false,
    status: 499,
    code: 'aborted',
    message: '操作已取消，未写入看板'
  }
}

const plainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function onlyKeys(object, allowed, path, fail) {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) return fail(`${path} 含未声明字段 ${key}`)
  }
  return null
}

/** 与 schema/board.schema.json v1 对齐的字段类型校验；返回 null 表示合法。 */
export function validateBoardContract(board) {
  const fail = (message) => message
  let error = null
  if (!plainObject(board)) return '顶层必须是 JSON 对象'
  error = onlyKeys(board, ['schemaVersion', 'rev', 'project', 'source', 'items', 'groups', 'journal'], 'board', fail)
  if (error) return error
  if (board.schemaVersion !== 1) return 'schemaVersion 必须为 1'
  if (!Number.isInteger(board.rev) || board.rev < 0) return 'rev 必须是非负整数'
  if (!plainObject(board.project)) return 'project 必须是对象'
  error = onlyKeys(board.project, ['root', 'name'], 'project', fail)
  if (error) return error
  if (typeof board.project.root !== 'string') return 'project.root 必须是字符串'
  if (board.project.name !== undefined && typeof board.project.name !== 'string') return 'project.name 必须是字符串'
  if (!plainObject(board.source)) return 'source 必须是对象'
  error = onlyKeys(board.source, ['sha', 'docs'], 'source', fail)
  if (error) return error
  if (typeof board.source.sha !== 'string') return 'source.sha 必须是字符串'
  if (!Array.isArray(board.source.docs)) return 'source.docs 必须是数组'
  for (let i = 0; i < board.source.docs.length; i += 1) {
    const doc = board.source.docs[i]
    if (!plainObject(doc)) return `source.docs[${i}] 必须是对象`
    error = onlyKeys(doc, ['role', 'path', 'sha'], `source.docs[${i}]`, fail)
    if (error) return error
    if (!VALID_ROLES.includes(doc.role)) return `source.docs[${i}].role 非法`
    if (typeof doc.path !== 'string' || typeof doc.sha !== 'string') return `source.docs[${i}] 的 path/sha 必须是字符串`
  }
  if (!Array.isArray(board.items)) return 'items 必须是数组'
  const derivedStrings = ['stage', 'area', 'evidence', 'severity', 'criteria', 'why', 'related', 'cost', 'note']
  for (let i = 0; i < board.items.length; i += 1) {
    const item = board.items[i]
    if (!plainObject(item)) return `items[${i}] 必须是对象`
    error = onlyKeys(item, ['id', 'kind', 'title', 'anchor', 'derived', 'overlay'], `items[${i}]`, fail)
    if (error) return error
    if (typeof item.id !== 'string' || !item.id) return `items[${i}].id 必须是非空字符串`
    if (!VALID_KINDS.includes(item.kind)) return `items[${i}].kind 非法`
    if (typeof item.title !== 'string') return `items[${i}].title 必须是字符串`
    if (!plainObject(item.anchor)) return `items[${i}].anchor 必须是对象`
    error = onlyKeys(item.anchor, ['doc', 'line', 'sha'], `items[${i}].anchor`, fail)
    if (error) return error
    if (typeof item.anchor.doc !== 'string' || typeof item.anchor.sha !== 'string') return `items[${i}].anchor 的 doc/sha 必须是字符串`
    if (!Number.isInteger(item.anchor.line) || item.anchor.line < 1) return `items[${i}].anchor.line 必须是正整数`
    if (!plainObject(item.derived)) return `items[${i}].derived 必须是对象`
    error = onlyKeys(item.derived, ['status', 'lane', ...derivedStrings], `items[${i}].derived`, fail)
    if (error) return error
    if (!VALID_STATUSES.includes(item.derived.status)) return `items[${i}].derived.status 非法`
    if (item.derived.lane !== undefined && !VALID_LANES.includes(item.derived.lane)) return `items[${i}].derived.lane 非法`
    for (const key of derivedStrings) {
      if (item.derived[key] !== undefined && typeof item.derived[key] !== 'string') return `items[${i}].derived.${key} 必须是字符串`
    }
    if (item.overlay !== undefined) {
      if (!plainObject(item.overlay)) return `items[${i}].overlay 必须是对象`
      error = onlyKeys(item.overlay, ['lane', 'order', 'note'], `items[${i}].overlay`, fail)
      if (error) return error
      if (item.overlay.lane !== undefined && !VALID_LANES.includes(item.overlay.lane)) return `items[${i}].overlay.lane 非法`
      if (item.overlay.order !== undefined && (typeof item.overlay.order !== 'number' || !Number.isFinite(item.overlay.order))) return `items[${i}].overlay.order 必须是有限数字`
      if (item.overlay.note !== undefined && typeof item.overlay.note !== 'string') return `items[${i}].overlay.note 必须是字符串`
    }
  }
  if (!Array.isArray(board.groups)) return 'groups 必须是数组'
  for (let i = 0; i < board.groups.length; i += 1) {
    const group = board.groups[i]
    if (!plainObject(group)) return `groups[${i}] 必须是对象`
    error = onlyKeys(group, ['id', 'total', 'done', 'partial', 'missing'], `groups[${i}]`, fail)
    if (error) return error
    if (typeof group.id !== 'string') return `groups[${i}].id 必须是字符串`
    for (const key of ['total', 'done']) {
      if (!Number.isInteger(group[key]) || group[key] < 0) return `groups[${i}].${key} 必须是非负整数`
    }
    for (const key of ['partial', 'missing']) {
      if (group[key] !== undefined && (!Number.isInteger(group[key]) || group[key] < 0)) return `groups[${i}].${key} 必须是非负整数`
    }
  }
  if (board.journal !== undefined) {
    if (!Array.isArray(board.journal)) return 'journal 必须是数组'
    for (let i = 0; i < board.journal.length; i += 1) {
      const entry = board.journal[i]
      if (!plainObject(entry)) return `journal[${i}] 必须是对象`
      if (!Number.isInteger(entry.rev) || typeof entry.at !== 'string' || !['import', 'move', 'patch', 'undo'].includes(entry.op)) {
        return `journal[${i}] 缺少合法的 rev / op / at`
      }
    }
  }
  return null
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

/** 获取目录级 .board.lock/ 并执行异步写事务；存活持有者不被回收。 */
export async function withBoardLock(boardPath, fn, opts = {}) {
  const absBoard = resolve(boardPath)
  const dir = dirname(absBoard)
  mkdirSync(dir, { recursive: true })
  const lock = await acquireFileLock(lockPathFor(absBoard), {
    staleMs: Number.isFinite(opts.staleMs) ? opts.staleMs : DEFAULT_STALE_LOCK_MS,
    timeoutMs: Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : DEFAULT_LOCK_TIMEOUT_MS,
    pollMs: opts.pollMs,
    opId: opts.opId,
    signal: opts.signal
  })
  if (!lock.ok) return lock
  try {
    return await fn()
  } finally {
    lock.release()
  }
}

/** 成功写盘后把旧 board.<rev>.json 存入 .board.history/，仅保留最近 MAX_HISTORY 份。 */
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
  const tmp = `${abs}.${randomUUID().slice(0, 8)}.tmp`
  try {
    mkdirSync(dirname(abs), { recursive: true })
    const text = `${JSON.stringify(payload, null, 2)}\n`
    writeFileSync(tmp, text, 'utf8')
  } catch (error) {
    try { unlinkSync(tmp) } catch { /* 忽略 */ }
    return { ok: false, status: 500, code: 'write_failed', message: `写临时文件失败：${String(error?.message ?? error)}` }
  }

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
  const invalid = validateBoardContract(board)
  if (invalid) {
    return { ok: false, status: 400, code: 'schema_error', message: `board.json 不符合 v1 契约：${invalid}`, file: boardPath }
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

function stableText(value) {
  if (Array.isArray(value)) return `[${value.map(stableText).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableText(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function fingerprint(value) {
  return createHash('sha256').update(stableText(value)).digest('hex').slice(0, 32)
}

function checkIdempotent(board, opId, requestHash) {
  if (typeof opId !== 'string' || !opId.trim()) return null
  const journal = Array.isArray(board.journal) ? board.journal : []
  const hit = [...journal].reverse().find((entry) => entry && entry.opId === opId.trim())
  if (!hit) return null
  if (hit.requestHash && hit.requestHash !== requestHash) {
    return {
      ok: false,
      status: 409,
      code: 'idempotency_conflict',
      currentRev: board.rev,
      message: `opId「${opId.trim()}」已用于另一项不同的操作；不会把本次请求误报为幂等成功`
    }
  }
  const item = hit.id ? (board.items.find((it) => it.id === hit.id && (!hit.kind || it.kind === hit.kind)) ?? null) : null
  return { ok: true, idempotent: true, rev: board.rev, board, item, journalEntry: hit }
}

function checkCas(board, ifRev) {
  if (!Number.isInteger(ifRev) || ifRev < 0) {
    return { ok: false, status: 400, code: 'missing_rev', message: '写操作必须传入有效的整数 ifRev' }
  }
  const currentRev = Number.isInteger(board?.rev) ? board.rev : 0
  if (ifRev !== currentRev) {
    return {
      ok: false,
      status: 409,
      code: 'conflict',
      currentRev,
      ...(board ? { board } : {}),
      message: `看板已被其他操作更新（期望 rev ${ifRev}，当前已是 rev ${currentRev}），请刷新后再试`
    }
  }
  return null
}

function appendJournal(board, entry) {
  const prev = Array.isArray(board?.journal) ? board.journal : []
  return [...prev.slice(-(MAX_JOURNAL - 1)), entry]
}

function newOpId(opId) {
  return typeof opId === 'string' && opId.trim() ? opId.trim() : randomUUID()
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
  const requestHash = fingerprint({
    op: 'move', actor, id: typeof id === 'string' ? id.trim() : null, kind: kind ?? null,
    anchorDoc: anchorDoc ?? null, anchorLine: anchorLine ?? null, lane: targetLane,
    note: typeof note === 'string' ? note : null
  })

  const preAborted = abortIfRequested(lockOpts)
  if (preAborted) return preAborted
  return withBoardLock(boardPath, async () => {
    const read = readBoardStrict(boardPath)
    if (!read.ok) return read
    const board = read.board
    const aborted = abortIfRequested(lockOpts)
    if (aborted) return aborted

    const dup = checkIdempotent(board, opId, requestHash)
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

    const nextRev = board.rev + 1
    const items = board.items.slice()
    const updatedItem = { ...target }
    if (afterOverlay) updatedItem.overlay = afterOverlay
    else delete updatedItem.overlay
    items[located.index] = updatedItem

    const journalEntry = {
      rev: nextRev,
      op: 'move',
      opId: newOpId(opId),
      requestHash,
      id: target.id,
      kind: target.kind,
      anchor: { doc: target.anchor.doc, line: target.anchor.line },
      from: beforeOverlay?.lane ?? target.derived.lane ?? 'todo',
      to: targetLane,
      before: beforeOverlay,
      after: afterOverlay,
      by: actor,
      at: new Date().toISOString()
    }

    const nextBoard = { ...board, rev: nextRev, items, journal: appendJournal(board, journalEntry) }
    const abortedBeforeWrite = abortIfRequested(lockOpts)
    if (abortedBeforeWrite) return abortedBeforeWrite
    const written = await atomicWriteJson(boardPath, nextBoard, writeOpts)
    if (!written.ok) return written
    try { saveHistorySnapshot(boardPath, board) } catch { /* 主写已成功，历史清理失败不回滚数据 */ }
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
  const requestHash = fingerprint({
    op: 'patch', actor, id: typeof id === 'string' ? id.trim() : null, kind: kind ?? null,
    anchorDoc: anchorDoc ?? null, anchorLine: anchorLine ?? null,
    note: hasNote ? note : null, order: hasOrder ? order : null
  })

  const preAborted = abortIfRequested(lockOpts)
  if (preAborted) return preAborted
  return withBoardLock(boardPath, async () => {
    const read = readBoardStrict(boardPath)
    if (!read.ok) return read
    const board = read.board
    const aborted = abortIfRequested(lockOpts)
    if (aborted) return aborted

    const dup = checkIdempotent(board, opId, requestHash)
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

    const nextRev = board.rev + 1
    const items = board.items.slice()
    const updatedItem = { ...target }
    if (afterOverlay) updatedItem.overlay = afterOverlay
    else delete updatedItem.overlay
    items[located.index] = updatedItem

    const journalEntry = {
      rev: nextRev,
      op: 'patch',
      opId: newOpId(opId),
      requestHash,
      id: target.id,
      kind: target.kind,
      anchor: { doc: target.anchor.doc, line: target.anchor.line },
      before: beforeOverlay,
      after: afterOverlay,
      by: actor,
      at: new Date().toISOString()
    }

    const nextBoard = { ...board, rev: nextRev, items, journal: appendJournal(board, journalEntry) }
    const abortedBeforeWrite = abortIfRequested(lockOpts)
    if (abortedBeforeWrite) return abortedBeforeWrite
    const written = await atomicWriteJson(boardPath, nextBoard, writeOpts)
    if (!written.ok) return written
    try { saveHistorySnapshot(boardPath, board) } catch { /* 主写已成功 */ }
    return { ok: true, rev: nextRev, board: nextBoard, item: updatedItem, journalEntry }
  }, { ...lockOpts, opId })
}

/** 精确撤销最近一条尚未被新写入/导入覆盖的 move 或 patch 操作。 */
export async function undoBoard({ boardPath, ifRev, targetRev, actor = 'user', opId, lockOpts, writeOpts } = {}) {
  const requestHash = fingerprint({ op: 'undo', actor, targetRev: Number.isInteger(targetRev) ? targetRev : null })
  const preAborted = abortIfRequested(lockOpts)
  if (preAborted) return preAborted
  return withBoardLock(boardPath, async () => {
    const read = readBoardStrict(boardPath)
    if (!read.ok) return read
    const board = read.board
    const aborted = abortIfRequested(lockOpts)
    if (aborted) return aborted

    const dup = checkIdempotent(board, opId, requestHash)
    if (dup) return dup

    const cas = checkCas(board, ifRev)
    if (cas) return cas

    const journal = Array.isArray(board.journal) ? board.journal : []
    const last = journal[journal.length - 1]
    if (!last || (last.op !== 'move' && last.op !== 'patch')) {
      return { ok: false, status: 409, code: 'nothing_to_undo', currentRev: board.rev, message: '没有可撤销的最近操作' }
    }
    if (Number.isInteger(targetRev) && last.rev !== targetRev) {
      return {
        ok: false,
        status: 409,
        code: 'conflict',
        currentRev: board.rev,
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
    const restoredLane = restoredOverlay?.lane ?? target.derived.lane ?? 'todo'
    if (actor === 'agent' && restoredLane === 'done') {
      return {
        ok: false,
        status: 403,
        code: 'forbidden_done',
        message: 'Agent 不能通过 undo 将卡片恢复为 done；done 只能由人撤销或签认'
      }
    }

    const nextRev = board.rev + 1
    const items = board.items.slice()
    const updatedItem = { ...target }
    if (restoredOverlay) updatedItem.overlay = restoredOverlay
    else delete updatedItem.overlay
    items[located.index] = updatedItem

    const journalEntry = {
      rev: nextRev,
      op: 'undo',
      opId: newOpId(opId),
      requestHash,
      id: target.id,
      kind: target.kind,
      anchor: { doc: target.anchor.doc, line: target.anchor.line },
      undoneRev: last.rev,
      before: currentOverlay,
      after: restoredOverlay,
      by: actor,
      at: new Date().toISOString()
    }

    const nextBoard = { ...board, rev: nextRev, items, journal: appendJournal(board, journalEntry) }
    const abortedBeforeWrite = abortIfRequested(lockOpts)
    if (abortedBeforeWrite) return abortedBeforeWrite
    const written = await atomicWriteJson(boardPath, nextBoard, writeOpts)
    if (!written.ok) return written
    try { saveHistorySnapshot(boardPath, board) } catch { /* 主写已成功 */ }
    return { ok: true, rev: nextRev, undoneRev: last.rev, board: nextBoard, item: updatedItem, journalEntry }
  }, { ...lockOpts, opId })
}

/** 锁内从 docs 重新派生：严格读旧板 → 锁内派生 → CAS/幂等 → 合并 overlay → 原子写 → 成功后留存写前快照。 */
export async function importIntoBoard({ root, docs, boardPath, ifRev, actor = 'user', opId, lockOpts, writeOpts } = {}) {
  const absRoot = resolve(root)
  const absBoard = resolve(boardPath ?? join(absRoot, '.dsh', 'project-board', 'board.json'))
  const preAborted = abortIfRequested(lockOpts)
  if (preAborted) return preAborted

  return withBoardLock(absBoard, async () => {
    let prev = null
    if (existsSync(absBoard)) {
      const read = readBoardStrict(absBoard)
      if (!read.ok) return read
      prev = read.board
    }
    const aborted = abortIfRequested(lockOpts)
    if (aborted) return aborted

    const built = buildBoard(absRoot, { docs })
    if (!built.body) {
      return {
        ok: false,
        status: 422,
        code: built.errorCode || 'no_docs',
        message: built.error || '无法派生看板数据',
        warnings: built.warnings ?? []
      }
    }

    const requestHash = fingerprint({
      op: 'import', actor, root: absRoot, boardPath: absBoard,
      sourceSha: built.body.source?.sha ?? '', items: built.body.items.length
    })
    const dup = prev ? checkIdempotent(prev, opId, requestHash) : null
    if (dup) {
      if (!dup.ok) return dup
      return { ...dup, items: prev.items.length, path: absBoard, noop: true, warnings: built.warnings, skipped: built.skipped, dropped: [] }
    }

    const cas = checkCas(prev, ifRev)
    if (cas) return cas

    const merged = mergeOverlay(built.body, prev)
    if (prev && sameBody(merged.body, bodyOf(prev))) {
      return {
        ok: true,
        noop: true,
        rev: prev.rev,
        items: merged.body.items.length,
        dropped: merged.dropped,
        board: prev,
        path: absBoard,
        warnings: built.warnings,
        skipped: built.skipped
      }
    }

    const nextRev = (prev ? prev.rev : 0) + 1
    const journalEntry = {
      rev: nextRev,
      op: 'import',
      opId: newOpId(opId),
      requestHash,
      items: merged.body.items.length,
      by: actor,
      at: new Date().toISOString()
    }
    const nextBoard = {
      ...merged.body,
      rev: nextRev,
      journal: appendJournal(prev ?? { journal: [] }, journalEntry)
    }

    const abortedBeforeWrite = abortIfRequested(lockOpts)
    if (abortedBeforeWrite) return abortedBeforeWrite
    const written = await atomicWriteJson(absBoard, nextBoard, writeOpts)
    if (!written.ok) return written
    if (prev) {
      try { saveHistorySnapshot(absBoard, prev) } catch { /* 主写已成功 */ }
    }
    return {
      ok: true,
      noop: false,
      rev: nextRev,
      items: nextBoard.items.length,
      dropped: merged.dropped,
      board: nextBoard,
      path: absBoard,
      journalEntry,
      warnings: built.warnings,
      skipped: built.skipped
    }
  }, { ...lockOpts, opId })
}
