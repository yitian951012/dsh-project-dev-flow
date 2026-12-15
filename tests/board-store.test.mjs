import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { atomicWriteJson, importIntoBoard, moveItem, patchItem, readBoardStrict, undoBoard } from '../scripts/board-store.mjs'

function makeFixtureBoard(items, extra = {}) {
  const root = mkdtempBoardRoot()
  const boardPath = join(root, '.dsh', 'project-board', 'board.json')
  mkdirSync(dirname(boardPath), { recursive: true })
  writeFileSync(boardPath, JSON.stringify({
    schemaVersion: 1,
    rev: 1,
    project: { root },
    source: { sha: 'src-sha', docs: [] },
    items,
    groups: [],
    journal: [],
    ...extra
  }, null, 2))
  return { root, boardPath }
}

let seq = 0
function mkdtempBoardRoot() {
  const base = join(tmpdir(), `bs-${process.pid}-${Date.now()}-${seq += 1}`)
  mkdirSync(base, { recursive: true })
  return base
}

const CARD = (id, lane = 'todo', kind = 'wbs', doc = 'docs/31_x.md', line = 5) => ({
  id,
  kind,
  title: `标题 ${id}`,
  anchor: { doc, line, sha: 'abc' },
  derived: { status: 'missing', lane }
})

test('moveItem：CAS 成功写入 overlay、journal 与历史快照，并释放 .board.lock', async () => {
  const { boardPath } = makeFixtureBoard([CARD('FE-01', 'todo')])
  const res = await moveItem({ boardPath, id: 'FE-01', lane: 'blocked', note: '等待接口', ifRev: 1, actor: 'user', opId: 'op-1' })
  assert.equal(res.ok, true)
  assert.equal(res.rev, 2)
  assert.deepEqual(res.item.overlay, { lane: 'blocked', note: '等待接口' })
  assert.equal(res.journalEntry.op, 'move')
  assert.equal(res.journalEntry.by, 'user')
  assert.equal(existsSync(join(dirname(boardPath), '.board.lock')), false, '写后不得残留锁文件')
  assert.equal(existsSync(join(dirname(boardPath), '.board.history', 'board.1.json')), true, '应保留 rev 1 写前快照')
})

test('Actor Guard：Agent 试图置 done 被同步拒绝，用户操作允许置 done', async () => {
  const { boardPath } = makeFixtureBoard([CARD('FE-01', 'todo')])
  const denied = await moveItem({ boardPath, id: 'FE-01', lane: 'done', ifRev: 1, actor: 'agent' })
  assert.equal(denied.ok, false)
  assert.equal(denied.code, 'forbidden_done')
  assert.equal(denied.status, 403)
  assert.equal(readBoardStrict(boardPath).board.rev, 1, '拒绝操作不得递增 rev')

  const allowed = await moveItem({ boardPath, id: 'FE-01', lane: 'done', ifRev: 1, actor: 'user' })
  assert.equal(allowed.ok, true)
  assert.equal(allowed.item.overlay.lane, 'done')
})

test('节点卡保护与 CAS 冲突：stage/gate 不可移列，错误 ifRev 返回 conflict', async () => {
  const { boardPath } = makeFixtureBoard([
    { id: 'STAGE-1', kind: 'stage', title: '调研', anchor: { doc: 'docs/01.md', line: 10, sha: 'a' }, derived: { status: 'done', lane: 'done' } },
    CARD('FE-01', 'todo')
  ])
  const nodeBlocked = await moveItem({ boardPath, id: 'STAGE-1', lane: 'blocked', ifRev: 1, actor: 'user' })
  assert.equal(nodeBlocked.ok, false)
  assert.equal(nodeBlocked.code, 'invalid_target')

  const noRev = await moveItem({ boardPath, id: 'FE-01', lane: 'blocked', actor: 'user' })
  assert.equal(noRev.code, 'missing_rev')

  const conflict = await moveItem({ boardPath, id: 'FE-01', lane: 'blocked', ifRev: 99, actor: 'user' })
  assert.equal(conflict.ok, false)
  assert.equal(conflict.status, 409)
  assert.equal(conflict.code, 'conflict')
  assert.equal(conflict.currentRev, 1)
})

test('并发抢锁与 opId 幂等：同 rev 并发只成功一次；同 opId 重放不递增 rev', async () => {
  const { boardPath } = makeFixtureBoard([CARD('FE-01', 'todo')])
  const [r1, r2] = await Promise.all([
    moveItem({ boardPath, id: 'FE-01', lane: 'blocked', ifRev: 1, actor: 'user', opId: 'c1' }),
    moveItem({ boardPath, id: 'FE-01', lane: 'decision', ifRev: 1, actor: 'user', opId: 'c2' })
  ])
  const winners = [r1, r2].filter((r) => r.ok)
  const losers = [r1, r2].filter((r) => !r.ok)
  assert.equal(winners.length, 1, '并发同 ifRev 只能赢一个')
  assert.equal(losers.length, 1)
  assert.equal(losers[0].code, 'conflict')

  const replay = await moveItem({
    boardPath,
    id: 'FE-01',
    lane: 'blocked',
    ifRev: 1,
    actor: 'user',
    opId: winners[0].journalEntry.opId
  })
  assert.equal(replay.ok, true)
  assert.equal(replay.idempotent, true)
  assert.equal(readBoardStrict(boardPath).board.rev, 2, '幂等重放不得再递增 rev')
})

test('过期锁回收与活跃锁超时：失活锁被接管，活跃锁返回 lock_timeout', async () => {
  const { boardPath } = makeFixtureBoard([CARD('FE-01', 'todo')])
  const lockFile = join(dirname(boardPath), '.board.lock')

  // 1) 活跃锁目录（owner 进程存活）在短 timeout 下报 lock_timeout
  mkdirSync(lockFile, { recursive: true })
  writeFileSync(join(lockFile, 'owner.json'), JSON.stringify({ pid: process.pid, nonce: 'other', at: new Date().toISOString() }))
  const blocked = await moveItem({
    boardPath,
    id: 'FE-01',
    lane: 'blocked',
    ifRev: 1,
    lockOpts: { staleMs: 60_000, timeoutMs: 40, pollMs: 10 }
  })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.code, 'lock_timeout')

  // 2) owner 进程已退出（且时间戳过期）的失活锁会被安全接管并成功写盘
  rmSync(lockFile, { recursive: true, force: true })
  mkdirSync(lockFile, { recursive: true })
  writeFileSync(join(lockFile, 'owner.json'), JSON.stringify({ pid: 99999, nonce: 'dead', at: new Date(Date.now() - 30_000).toISOString() }))
  const recovered = await moveItem({
    boardPath,
    id: 'FE-01',
    lane: 'blocked',
    ifRev: 1,
    lockOpts: { staleMs: 1000 }
  })
  assert.equal(recovered.ok, true)
  assert.equal(existsSync(lockFile), false)
})

test('同名卡片消歧：跨台账重复 id 不传 kind 报 ambiguous_item，传入后精确写入', async () => {
  const { boardPath } = makeFixtureBoard([
    CARD('A1', 'decision', 'decision', 'docs/04.md', 12),
    CARD('A1', 'todo', 'next', 'docs/17.md', 20)
  ])
  const amb = await moveItem({ boardPath, id: 'A1', lane: 'blocked', ifRev: 1 })
  assert.equal(amb.ok, false)
  assert.equal(amb.code, 'ambiguous_item')

  const exact = await moveItem({ boardPath, id: 'A1', kind: 'next', anchorDoc: 'docs/17.md', lane: 'blocked', ifRev: 1 })
  assert.equal(exact.ok, true)
  const items = readBoardStrict(boardPath).board.items
  assert.equal(items[0].overlay, undefined, 'decision 的 A1 不受影响')
  assert.equal(items[1].overlay?.lane, 'blocked')
})

test('patchItem 与 undoBoard：备注清空移除空 overlay，undo 精确还原且不可连撤两次', async () => {
  const { boardPath } = makeFixtureBoard([CARD('FE-01', 'todo')])
  const p1 = await patchItem({ boardPath, id: 'FE-01', note: '先看单测', ifRev: 1 })
  assert.equal(p1.ok, true)
  assert.equal(p1.item.overlay.note, '先看单测')

  const u1 = await undoBoard({ boardPath, ifRev: p1.rev, targetRev: p1.rev })
  assert.equal(u1.ok, true)
  assert.equal(u1.undoneRev, p1.rev)
  assert.equal(u1.item.overlay, undefined, '原本无 overlay 的卡片撤销后应还原为无 overlay 字段')

  const u2 = await undoBoard({ boardPath, ifRev: u1.rev })
  assert.equal(u2.ok, false)
  assert.equal(u2.code, 'nothing_to_undo')

  // 先写入非空备注，再传空串清空 → overlay 整体清理
  const p2 = await patchItem({ boardPath, id: 'FE-01', note: '临时', ifRev: u1.rev })
  const p3 = await patchItem({ boardPath, id: 'FE-01', note: '', ifRev: p2.rev })
  assert.equal(p3.ok, true)
  assert.equal(p3.item.overlay, undefined)
})

test('历史快照留存上限：连续写入 24 次仅保留最近 20 份 .board.history 快照', async () => {
  const { boardPath } = makeFixtureBoard([CARD('FE-01', 'todo')])
  let rev = 1
  for (let i = 0; i < 24; i += 1) {
    const lane = i % 2 === 0 ? 'blocked' : 'todo'
    const res = await moveItem({ boardPath, id: 'FE-01', lane, ifRev: rev })
    assert.equal(res.ok, true)
    rev = res.rev
  }
  const files = readdirSync(join(dirname(boardPath), '.board.history')).filter((n) => n.endsWith('.json'))
  assert.equal(files.length, 20)
})

test('atomicWriteJson：Windows EPERM 重试成功；全败后清理 .tmp 且保留原文件', async () => {
  const { boardPath } = makeFixtureBoard([CARD('FE-01', 'todo')])
  const original = readBoardStrict(boardPath).board
  let attempts = 0
  const ok = await atomicWriteJson(boardPath, { ...original, rev: 2, items: [] }, {
    retryDelaysMs: [5, 5],
    renameFn(tmp, dest) {
      attempts += 1
      if (attempts < 3) {
        const err = new Error('locked')
        err.code = 'EPERM'
        throw err
      }
      writeFileSync(dest, readFileSync(tmp))
      unlinkSync(tmp)
    }
  })
  assert.equal(ok.ok, true)
  assert.equal(attempts, 3)

  const fail = await atomicWriteJson(boardPath, { ...original, rev: 99, items: [] }, {
    retryDelaysMs: [5],
    renameFn() {
      const err = new Error('still locked')
      err.code = 'EPERM'
      throw err
    }
  })
  assert.equal(fail.ok, false)
  assert.equal(fail.code, 'write_failed')
  assert.equal(readBoardStrict(boardPath).board.rev, 2, '写失败时原文件必须保持完整')
  const leftovers = readdirSync(dirname(boardPath)).filter((n) => n.endsWith('.tmp'))
  assert.equal(leftovers.length, 0, '失败后应清理临时文件')
})

test('importIntoBoard：docs 更新重导入保留 overlay 与 journal，no-op 不递增 rev', async () => {
  const root = mkdtempBoardRoot()
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  const wbsPath = join(docs, '31_验收_WBS拆解明细.md')
  writeFileSync(wbsPath, `| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| FE-01 | UI | 看板 | 可用 | — | ❌ |\n`)
  const boardPath = join(root, '.dsh', 'project-board', 'board.json')

  const imp1 = await importIntoBoard({ root, boardPath, ifRev: 0 })
  assert.equal(imp1.ok, true)
  assert.equal(imp1.rev, 1)

  const mv = await moveItem({ boardPath, id: 'FE-01', lane: 'blocked', note: '等设计师', ifRev: 1 })
  assert.equal(mv.ok, true)

  // 文档未变：no-op 不写盘、保留 rev=2 与 overlay
  const noop = await importIntoBoard({ root, boardPath, ifRev: 2 })
  assert.equal(noop.ok, true)
  assert.equal(noop.noop, true)
  assert.equal(noop.rev, 2)

  // 文档变更：重导入应递增 rev 为 3、保留 overlay 与既有 journal
  writeFileSync(wbsPath, `| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| FE-01 | UI | 看板 | 可用 | — | ❌ |\n| FE-02 | UI | 新卡 | 可用 | — | ❌ |\n`)
  const imp2 = await importIntoBoard({ root, boardPath, ifRev: 2 })
  assert.equal(imp2.ok, true)
  assert.equal(imp2.noop, false)
  assert.equal(imp2.rev, 3)
  const fe1 = imp2.board.items.find((i) => i.id === 'FE-01')
  assert.deepEqual(fe1.overlay, { lane: 'blocked', note: '等设计师' })
  assert.ok(imp2.board.journal.some((j) => j.op === 'move'), '重导入不得清空既有 journal')
})
