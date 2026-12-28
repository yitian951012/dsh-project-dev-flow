import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readBoard, summarizeBoard, apply, boardRouteHandler, createBoardRoutes } from '../index.js'

function boardAt(items) {
  const root = mkdtempSync(join(tmpdir(), 'pb-'))
  const dir = join(root, '.dsh', 'project-board')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'board.json'), JSON.stringify({
    schemaVersion: 1, rev: 3, project: { root }, source: { sha: 'abc123', docs: [] }, items, groups: []
  }))
  return root
}

const ITEM = (id, lane, kind = 'wbs', status = 'missing') => ({
  id, kind, title: id, anchor: { doc: 'docs/31_x.md', line: 9, sha: 'abc123' }, derived: { status, lane }
})

function fakeRes() {
  return {
    status: 0,
    body: '',
    headers: null,
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(body) { this.body = body }
  }
}

test('readBoard：缺参数 / 无数据 / schema 不符 三类都给出可读错误码', () => {
  assert.equal(readBoard(undefined).code, 'missing_root')

  const empty = mkdtempSync(join(tmpdir(), 'pb-empty-'))
  assert.equal(readBoard(empty).code, 'no_board')
  assert.match(readBoard(empty).hint ?? '', /import-board\.mjs/)

  const bad = mkdtempSync(join(tmpdir(), 'pb-bad-'))
  mkdirSync(join(bad, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(bad, '.dsh', 'project-board', 'board.json'), '{"schemaVersion":2,"items":[]}')
  assert.equal(readBoard(bad).code, 'schema_error')
})

test('summarizeBoard：分列计数、排除阶段/门禁、摘要上限 40 条', () => {
  const items = [
    ITEM('STAGE-1', 'done', 'stage', 'done'),
    ITEM('GATE-1', 'done', 'gate', 'done'),
    ITEM('A-1', 'todo'),
    ITEM('A-2', 'todo'),
    ITEM('B-1', 'decision'),
    ITEM('C-1', 'done'),
    ITEM('ISSUE-1', 'todo', 'issue', 'partial')
  ]
  const board = { schemaVersion: 1, rev: 7, items, groups: [{ id: 'FE', total: 1, done: 0 }], source: { sha: 'abc123' } }
  const s = summarizeBoard(board)
  assert.equal(s.counts.total, 7)
  assert.deepEqual(s.counts.lanes, { done: 1, todo: 2, decision: 1 }, '菜单 lanes 与矩阵同口径：排除阶段/门禁节点与风险/缺口')
  assert.deepEqual(s.counts.risks, { total: 1, lanes: { todo: 1 } }, 'issue 独立计入 risks，不混入行动 lanes')
  assert.equal(s.open.length, 3, '阶段、门禁与 issue 不进行动未完成摘要')
  assert.deepEqual(s.open.map((x) => x.id), ['A-1', 'A-2', 'B-1'])
  assert.equal(s.groups[0].id, 'FE')
})

test('路由处理器：200 带数据 / 404 无数据 / 400 坏参数', () => {
  const okRoot = boardAt([ITEM('A-1', 'todo')])
  const res1 = fakeRes()
  boardRouteHandler({ url: `/project-board/board?root=${encodeURIComponent(okRoot)}` }, res1)
  assert.equal(res1.status, 200)
  assert.equal(JSON.parse(res1.body).ok, true)
  assert.deepEqual(JSON.parse(res1.body).view, { rowBy: 'stage' }, 'DEC-043：无 manifest 时 /board 200 带默认 view.stage')
  assert.equal(res1.headers['cache-control'], 'no-store')

  const empty = mkdtempSync(join(tmpdir(), 'pb-404-'))
  const res2 = fakeRes()
  boardRouteHandler({ url: `/project-board/board?root=${encodeURIComponent(empty)}` }, res2)
  assert.equal(res2.status, 404)
  assert.equal(JSON.parse(res2.body).code, 'no_board')

  const res3 = fakeRes()
  boardRouteHandler({ url: '/project-board/board' }, res3)
  assert.equal(res3.status, 400)
  assert.equal(JSON.parse(res3.body).code, 'missing_project', '无 project/root 参数时按新语义报 missing_project')
})

test('工具 execute：支持 list/move/patch/undo/import，禁止 Agent 置 done；effect 可清理注册', async () => {
  let registered
  const disposers = []
  const ctx = {
    effect: (fn) => { const off = fn(); if (typeof off === 'function') disposers.push(off) },
    tools: { register: (def) => { registered = def; return () => { registered = null } } },
    inject: () => () => {}
  }
  apply(ctx)
  assert.equal(registered.name, 'project_board')

  const bad = await registered.execute({ action: 'delete', workspace: 'C:/x' })
  assert.equal(bad.code, 'unsupported_action')

  const empty = mkdtempSync(join(tmpdir(), 'pb-tool-'))
  const none = await registered.execute({ action: 'list', workspace: empty })
  assert.equal(none.ok, false)
  assert.equal(none.code, 'no_board')

  const root = boardAt([ITEM('A-1', 'todo')])
  const hit = await registered.execute({ action: 'list', workspace: root })
  assert.equal(hit.ok, true)
  assert.equal(hit.counts.total, 1)

  // Agent 禁置 done guard
  const denied = await registered.execute({ action: 'move', workspace: root, id: 'A-1', lane: 'done', ifRev: 3 })
  assert.equal(denied.ok, false)
  assert.equal(denied.code, 'forbidden_done')

  // Agent 可移至 blocked、加备注并 undo
  const mv = await registered.execute({ action: 'move', workspace: root, id: 'A-1', lane: 'blocked', ifRev: 3 })
  assert.equal(mv.ok, true)
  assert.equal(mv.rev, 4)

  const pt = await registered.execute({ action: 'patch', workspace: root, id: 'A-1', note: 'Agent 补注', ifRev: 4 })
  assert.equal(pt.ok, true)
  assert.equal(pt.item.overlay.note, 'Agent 补注')

  const ud = await registered.execute({ action: 'undo', workspace: root, ifRev: 5 })
  assert.equal(ud.ok, true)
  assert.equal(ud.rev, 6)
  assert.equal(ud.item.overlay.lane, 'blocked')
  assert.equal(ud.item.overlay.note, undefined)

  for (const off of disposers.reverse()) off?.()
  assert.equal(registered, null, '卸载后工具必须注销')
})

test('HTTP 写路由：/move /patch /undo /import 与 409 conflict，import 不覆盖 overlay', async () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-http-'))
  const docsDir = join(root, 'docs')
  mkdirSync(docsDir, { recursive: true })
  writeFileSync(join(docsDir, '31_验收_WBS拆解明细.md'),
    '| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| A-1 | UI | 写路由 | 通过 | — | ❌ |\n')

  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })

  // 1) import 初始化
  const rImp1 = fakeRes()
  await routes.importHandler({ body: { project: 'p1', ifRev: 0 } }, rImp1)
  assert.equal(rImp1.status, 200)
  const imp1Body = JSON.parse(rImp1.body)
  assert.equal(imp1Body.ok, true)
  assert.equal(imp1Body.rev, 1)

  // 2) user 通过 HTTP move 到 done（用户允许置 done）
  const rMove = fakeRes()
  await routes.moveHandler({ body: { project: 'p1', id: 'A-1', lane: 'done', ifRev: 1 } }, rMove)
  assert.equal(rMove.status, 200)
  assert.equal(JSON.parse(rMove.body).rev, 2)

  // 3) 过期 ifRev 返回 409 conflict
  const rConflict = fakeRes()
  await routes.patchHandler({ body: { project: 'p1', id: 'A-1', note: '旧版本', ifRev: 1 } }, rConflict)
  assert.equal(rConflict.status, 409)
  assert.equal(JSON.parse(rConflict.body).code, 'conflict')

  // 4) undo 恢复到 todo
  const rUndo = fakeRes()
  await routes.undoHandler({ body: { project: 'p1', ifRev: 2, targetRev: 2 } }, rUndo)
  assert.equal(rUndo.status, 200)
  assert.equal(JSON.parse(rUndo.body).rev, 3)

  // 5) patch 写备注后再次调用 /import（文档新增一行）→ 保留 overlay，不归零 rev
  const rPatch = fakeRes()
  await routes.patchHandler({ body: { project: 'p1', id: 'A-1', note: '保留备注', ifRev: 3 } }, rPatch)
  assert.equal(rPatch.status, 200)
  assert.equal(JSON.parse(rPatch.body).rev, 4)

  writeFileSync(join(docsDir, '31_验收_WBS拆解明细.md'),
    '| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| A-1 | UI | 写路由 | 通过 | — | ❌ |\n| A-2 | UI | 新项 | 通过 | — | ❌ |\n')
  const rImp2 = fakeRes()
  await routes.importHandler({ body: { project: 'p1', ifRev: 4 } }, rImp2)
  assert.equal(rImp2.status, 200)
  const imp2Body = JSON.parse(rImp2.body)
  assert.equal(imp2Body.rev, 5, '重导入必须递增 rev，不得重置为 1')
  assert.equal(imp2Body.board.items.find((i) => i.id === 'A-1').overlay.note, '保留备注')
})

test('manifest 穿透、drift 漂移检测与 unbind 解绑路由', async () => {
  const profileDir = mkdtempSync(join(tmpdir(), 'pb-prof-'))
  const runtime = { ctx: { get: (n) => (n === 'profileContext' ? { dir: profileDir } : undefined) } }

  // 1) 自定义 docsRoot / boardPath 的项目，直接按 root 读写应穿透 manifest.json
  const customRoot = mkdtempSync(join(tmpdir(), 'pb-manifest-'))
  mkdirSync(join(customRoot, 'spec'), { recursive: true })
  mkdirSync(join(customRoot, '.dsh', 'project-board'), { recursive: true })
  mkdirSync(join(customRoot, 'out'), { recursive: true })
  writeFileSync(join(customRoot, 'spec', 'wbs.md'),
    '| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| FE-1 | UI | 自定义 | 可用 | — | ❌ |\n')
  writeFileSync(join(customRoot, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'spec',
    boardPath: 'out/custom-board.json',
    tables: [{ role: 'wbs', file: 'wbs.md' }]
  }))

  const cfgRoot = boardAt([ITEM('C-1', 'todo')])
  const routes = createBoardRoutes({ projects: [{ id: 'cfg', root: cfgRoot }] }, runtime)

  // 导入自定义项目
  const rImp = fakeRes()
  await routes.importHandler({ body: { root: customRoot, ifRev: 0 } }, rImp)
  assert.equal(rImp.status, 200)
  assert.equal(readBoard(customRoot).ok, true, 'readBoard 必须识别 manifest.json 的自定义 boardPath')

  // 刚导入后 drift.hasDrift 必须为 false；修改 spec/wbs.md 后变为 true
  const rBoard1 = fakeRes()
  routes.boardHandler({ url: `/project-board/board?root=${encodeURIComponent(customRoot)}` }, rBoard1)
  assert.equal(JSON.parse(rBoard1.body).drift.hasDrift, false)

  writeFileSync(join(customRoot, 'spec', 'wbs.md'),
    '| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| FE-1 | UI | 自定义改 | 可用 | — | ✅ |\n')
  const rBoard2 = fakeRes()
  routes.boardHandler({ url: `/project-board/board?root=${encodeURIComponent(customRoot)}` }, rBoard2)
  assert.equal(JSON.parse(rBoard2.body).drift.hasDrift, true, 'docs 改动后 boardHandler 应检测出 drift')

  // 2) bind 注册的项目 removable=true 且可解绑；config 项目 removable=false 且拒绝解绑
  const rBind = fakeRes()
  await routes.bindHandler({ body: { root: customRoot, docs: 'spec' } }, rBind)
  assert.equal(rBind.status, 200)
  const boundId = JSON.parse(rBind.body).project.id

  const rList = fakeRes()
  routes.projectsHandler({}, rList)
  const listed = JSON.parse(rList.body).projects
  assert.equal(listed.find((p) => p.id === 'cfg').removable, false)
  assert.equal(listed.find((p) => p.id === boundId).removable, true)

  const rCfgUnbind = fakeRes()
  await routes.unbindHandler({ body: { project: 'cfg' } }, rCfgUnbind)
  assert.equal(rCfgUnbind.status, 409)
  assert.equal(JSON.parse(rCfgUnbind.body).code, 'config_managed')

  const rUnbind = fakeRes()
  await routes.unbindHandler({ body: { project: boundId } }, rUnbind)
  assert.equal(rUnbind.status, 200)

  const rAfter = fakeRes()
  routes.projectsHandler({}, rAfter)
  assert.equal(JSON.parse(rAfter.body).projects.some((p) => p.id === boundId), false)
})

test('工具 execute：list 返回值无损 JSON（缺省 note/status 与无 hint 错误路径）', async () => {
  let registered
  const ctx = {
    effect: (fn) => fn(),
    tools: { register: (def) => { registered = def; return () => {} } },
    inject: () => () => {}
  }
  apply(ctx)

  // 1) 合法但字段最少的卡片：无 overlay、可选 derived 字段缺省 —— 摘要不得产出 undefined
  const root = boardAt([{ id: 'S-1', kind: 'decision', title: '稀疏卡片', anchor: { doc: 'docs/02.md', line: 39, sha: 'abc123' }, derived: { status: 'unknown' } }])
  const list = await registered.execute({ action: 'list', workspace: root })
  assert.equal(list.ok, true)
  assert.deepEqual(JSON.parse(JSON.stringify(list)), list, 'list 返回值不是无损 JSON')
  assert.equal(list.open[0].note, null)
  assert.equal(list.open[0].lane, 'todo')
  const direct = summarizeBoard({ rev: 1, items: [{ id: 'S-2', kind: 'decision', title: '旧派生态', derived: {} }], groups: [] })
  assert.deepEqual(JSON.parse(JSON.stringify(direct)), direct, '防御性摘要仍须是无损 JSON')

  // 2) 错误路径：相对路径错误不带 hint，不得留 undefined 键（宿主会整次拒收）
  const rel = await registered.execute({ action: 'list', workspace: 'relative/path' })
  assert.equal(rel.code, 'relative_root')
  assert.equal(Object.hasOwn(rel, 'hint'), false, '缺省 hint 必须以省略表达，不能是 undefined')
  assert.deepEqual(JSON.parse(JSON.stringify(rel)), rel, '错误返回值不是无损 JSON')
})
