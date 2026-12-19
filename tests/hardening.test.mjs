import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { apply, createBoardRoutes, readBoard } from '../index.js'
import { importIntoBoard, moveItem, readBoardStrict, undoBoard, validateBoardContract, withBoardLock } from '../scripts/board-store.mjs'
import { buildBoard, resolveProjectPaths, validateManifest } from '../scripts/import-board.mjs'
import { scaffoldDocs } from '../scripts/scaffold-docs.mjs'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const WBS_HEADER = '| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n'
const sleep = (ms) => new Promise((resolveTimer) => setTimeout(resolveTimer, ms))
const temp = (prefix) => mkdtempSync(join(tmpdir(), prefix))

function fakeRes() {
  return {
    status: 0,
    body: '',
    headers: null,
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(body) { this.body = body }
  }
}

function streamRequest(chunks, contentType = 'application/json') {
  const stream = Readable.from(chunks)
  stream.headers = { 'content-type': contentType }
  return stream
}

function makeBoard(items = []) {
  const root = temp('hard-board-')
  const boardPath = join(root, '.dsh', 'project-board', 'board.json')
  mkdirSync(dirname(boardPath), { recursive: true })
  writeFileSync(boardPath, JSON.stringify({
    schemaVersion: 1,
    rev: 1,
    project: { root },
    source: { sha: 'src', docs: [] },
    items,
    groups: [],
    journal: []
  }))
  return { root, boardPath }
}

const CARD = (id, lane = 'todo', kind = 'wbs', status = 'missing') => ({
  id,
  kind,
  title: id,
  anchor: { doc: 'docs/31_验收_WBS拆解明细.md', line: 3, sha: 'abc' },
  derived: { status, lane }
})

function makeDocsRoot(rows = '| A-1 | UI | 写路由 | 通过 | — | ❌ |\n', prefix = 'hard-docs-') {
  const root = temp(prefix)
  const docsDir = join(root, 'docs')
  mkdirSync(docsDir, { recursive: true })
  writeFileSync(join(docsDir, '31_验收_WBS拆解明细.md'), `${WBS_HEADER}${rows}`)
  return { root, docsDir }
}

test('import：HTTP 全路径强制 ifRev，过期返回 409，匹配才写且保留 overlay', async () => {
  const { root, docsDir } = makeDocsRoot()
  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })

  const first = fakeRes()
  await routes.importHandler({ body: { project: 'p1', ifRev: 0 } }, first)
  assert.equal(first.status, 200)
  assert.equal(JSON.parse(first.body).rev, 1)

  const moved = fakeRes()
  await routes.moveHandler({ body: { project: 'p1', id: 'A-1', lane: 'done', ifRev: 1 } }, moved)
  assert.equal(moved.status, 200)

  writeFileSync(join(docsDir, '31_验收_WBS拆解明细.md'), `${WBS_HEADER}| A-1 | UI | 写路由 | 通过 | — | ❌ |\n| A-2 | UI | 新项 | 通过 | — | ❌ |\n`)

  const missing = fakeRes()
  await routes.importHandler({ body: { project: 'p1' } }, missing)
  assert.equal(missing.status, 400)
  assert.equal(JSON.parse(missing.body).code, 'missing_rev')

  const stale = fakeRes()
  await routes.importHandler({ body: { project: 'p1', ifRev: 1 } }, stale)
  assert.equal(stale.status, 409)
  assert.equal(JSON.parse(stale.body).code, 'conflict')
  assert.equal(readBoardStrict(routes.catalog.find('p1').board).board.rev, 2)

  const good = fakeRes()
  await routes.importHandler({ body: { project: 'p1', ifRev: 2 } }, good)
  assert.equal(good.status, 200)
  const body = JSON.parse(good.body)
  assert.equal(body.rev, 3)
  assert.equal(body.board.items.find((it) => it.id === 'A-1').overlay.lane, 'done')
  assert.equal(body.board.items.some((it) => it.id === 'A-2'), true)
})

test('Agent undo 不得把卡片恢复为 done；输入文件与 rev 保持不变', async () => {
  const { root, boardPath } = makeBoard([CARD('A-1', 'done', 'wbs', 'done')])
  const user = await moveItem({ boardPath, id: 'A-1', lane: 'verify', ifRev: 1, actor: 'user' })
  assert.equal(user.ok, true)
  const bytes = readFileSync(boardPath, 'utf8')
  const denied = await undoBoard({ boardPath, ifRev: 2, targetRev: 2, actor: 'agent' })
  assert.equal(denied.ok, false)
  assert.equal(denied.code, 'forbidden_done')
  assert.equal(denied.status, 403)
  assert.equal(readFileSync(boardPath, 'utf8'), bytes)
  assert.equal(readBoardStrict(boardPath).board.rev, 2)
  assert.equal(readBoardStrict(boardPath).board.items[0].overlay.lane, 'verify')
})

test('显式 docs 越界：validate/bind 拒绝且项目外不落任何文件', async () => {
  const root = temp('hard-bind-')
  const profile = temp('hard-profile-')
  const outsideName = `outside-${basename(root)}`
  const outside = resolve(root, '..', outsideName)
  const runtime = { ctx: { get: (name) => (name === 'profileContext' ? { dir: profile } : undefined) } }
  const routes = createBoardRoutes({}, runtime)
  const checked = routes.validateBind({ root, docs: `../${outsideName}` })
  assert.equal(checked.ok, false)
  assert.equal(checked.code, 'docs_path_outside_root')
  const response = fakeRes()
  await routes.bindHandler({ body: { root, docs: `../${outsideName}` } }, response)
  assert.equal(response.status, 422)
  assert.equal(existsSync(outside), false)
  assert.equal(JSON.parse(response.body).ok, false)
})

test('junction 不能绕过项目边界：外部 board 拒绝读取，也拒绝借清单写入', async () => {
  const { root, docsDir } = makeDocsRoot()
  const outside = temp('hard-outside-')
  const outsideBoard = join(outside, 'board.json')
  writeFileSync(outsideBoard, JSON.stringify({
    schemaVersion: 1, rev: 9, project: { root: outside }, source: { sha: 'OUTSIDE', docs: [] },
    items: [], groups: []
  }))
  const linked = join(root, 'outlink')
  symlinkSync(outside, linked, 'junction')
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'docs',
    boardPath: 'outlink/board.json',
    tables: [{ role: 'wbs', file: '31_验收_WBS拆解明细.md' }]
  }))
  const paths = resolveProjectPaths(root)
  assert.equal(paths.boardOutsideRoot, true, '真实路径包含检查必须识别 junction')
  assert.equal(readBoard(root).ok, false)
  assert.equal(readBoard(root).code, 'manifest_path_outside_root')

  const routes = createBoardRoutes({ projects: [{ id: 'j', root }] })
  const readRes = fakeRes()
  routes.boardHandler({ url: '/project-board/board?project=j' }, readRes)
  assert.equal(readRes.status, 422)
  assert.equal(JSON.parse(readRes.body).code, 'manifest_path_outside_root')

  writeFileSync(outsideBoard, '{"sentinel":true}')
  const before = readFileSync(outsideBoard, 'utf8')
  const imp = fakeRes()
  await routes.importHandler({ body: { project: 'j', ifRev: 0 } }, imp)
  assert.equal(imp.status, 422)
  assert.equal(readFileSync(outsideBoard, 'utf8'), before, '外部 board 不得被改写')
  assert.equal(existsSync(join(outside, '.board.lock')), false)
  assert.ok(docsDir)
})

test('损坏的 schemaVersion=1 清单按结构拒绝：不抛 TypeError、不显示成健康', async () => {
  const { root } = makeDocsRoot()
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({ schemaVersion: 1, tables: {} }))
  const paths = resolveProjectPaths(root)
  assert.equal(paths.manifestState, 'invalid')
  let built
  assert.doesNotThrow(() => { built = buildBoard(root) })
  assert.equal(built.body, null)
  assert.equal(built.errorCode, 'manifest_invalid')
  const routes = createBoardRoutes({ projects: [{ id: 'bad', root }] })
  const res = fakeRes()
  await routes.importHandler({ body: { project: 'bad', ifRev: 0 } }, res)
  assert.equal(res.status, 422)
  assert.equal(JSON.parse(res.body).code, 'manifest_invalid')
  const listed = routes.catalog.projects()
  assert.ok(listed.notices.some((notice) => notice.code === 'manifest_invalid'))
})

test('请求体：跨 chunk 的多字节 UTF-8 不损坏；冒牌 Content-Type 返回 bad_content_type', async () => {
  const root = temp('hard-中文-')
  const routes = createBoardRoutes({})
  const bytes = Buffer.from(JSON.stringify({ root }), 'utf8')
  const split = bytes.indexOf(Buffer.from('中', 'utf8')) + 1
  assert.ok(split > 0)
  const okRes = fakeRes()
  await routes.validateHandler(streamRequest([bytes.subarray(0, split), bytes.subarray(split)]), okRes)
  assert.equal(okRes.status, 200)
  assert.equal(JSON.parse(okRes.body).ok, true, '中文路径应保持完整可验证')

  const badType = fakeRes()
  await routes.validateHandler(streamRequest([Buffer.from(JSON.stringify({ root }))], 'text/plain; application/json'), badType)
  assert.equal(badType.status, 400)
  assert.equal(JSON.parse(badType.body).code, 'bad_content_type')
})

test('锁：存活持有者超过 staleMs 仍不得被抢占，后来者按超时失败', async () => {
  const { boardPath } = makeBoard([CARD('A-1')])
  let releaseFirst
  const first = withBoardLock(boardPath, async () => {
    await new Promise((resolveHold) => { releaseFirst = resolveHold })
    return 'first-done'
  }, { staleMs: 30, timeoutMs: 500, pollMs: 5 })
  for (let i = 0; i < 50 && typeof releaseFirst !== 'function'; i += 1) await sleep(5)
  assert.equal(typeof releaseFirst, 'function')
  await sleep(90)
  const contender = await moveItem({
    boardPath, id: 'A-1', lane: 'blocked', ifRev: 1,
    lockOpts: { staleMs: 30, timeoutMs: 70, pollMs: 5 }
  })
  assert.equal(contender.ok, false)
  assert.equal(contender.code, 'lock_timeout')
  releaseFirst()
  assert.equal(await first, 'first-done')
  assert.equal(readBoardStrict(boardPath).board.rev, 1)
})

test('幂等：同 opId 用于不同目标/动作返回 idempotency_conflict，不误报成功', async () => {
  const { boardPath } = makeBoard([CARD('A-1'), CARD('B-1')])
  const first = await moveItem({ boardPath, id: 'A-1', lane: 'blocked', ifRev: 1, opId: 'same-key' })
  assert.equal(first.ok, true)
  const second = await moveItem({ boardPath, id: 'B-1', lane: 'decision', ifRev: 2, opId: 'same-key' })
  assert.equal(second.ok, false)
  assert.equal(second.status, 409)
  assert.equal(second.code, 'idempotency_conflict')
  const board = readBoardStrict(boardPath).board
  assert.equal(board.items.find((it) => it.id === 'B-1').overlay, undefined)
  assert.equal(board.rev, 2)
})

test('表解析按表头取列：稀疏/换序列仍得到正确 id、标题与状态；清单保留嵌套路径', () => {
  const { root, docsDir } = makeDocsRoot('| ❌ | FE-01 | 断言一 |\n', 'hard-sparse-')
  writeFileSync(join(docsDir, '31_验收_WBS拆解明细.md'), '| 状态 | ID | 验收标准（可失败） |\n| :--- | :--- | :--- |\n| ❌ | FE-01 | 断言一 |\n')
  const sparse = buildBoard(root)
  assert.equal(sparse.body.items.length, 1)
  assert.equal(sparse.body.items[0].id, 'FE-01')
  assert.equal(sparse.body.items[0].title, '断言一')
  assert.equal(sparse.body.items[0].derived.status, 'missing')
  assert.equal(sparse.body.items[0].derived.lane, 'todo')

  const nested = temp('hard-nested-')
  const ledgers = join(nested, 'docs', 'ledgers')
  mkdirSync(ledgers, { recursive: true })
  writeFileSync(join(ledgers, 'wbs.md'), `${WBS_HEADER}| FE-02 | UI | 嵌套清单 | 可用 | — | ❌ |\n`)
  mkdirSync(join(nested, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(nested, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1, docsRoot: 'docs', boardPath: '.dsh/project-board/board.json',
    tables: [{ role: 'wbs', file: 'ledgers/wbs.md' }]
  }))
  const built = buildBoard(nested)
  assert.equal(built.body.items.length, 1)
  assert.equal(built.body.items[0].id, 'FE-02')
  assert.ok(built.body.source.docs[0].path.endsWith('docs/ledgers/wbs.md'))
})

test('坏 board 结构被严格拒绝：非整数 rev、items:[null] 不会进入汇总读取', () => {
  const { root, boardPath } = makeBoard([])
  writeFileSync(boardPath, JSON.stringify({
    schemaVersion: 1, rev: '2', project: { root }, source: { sha: 'x', docs: [] }, items: [null], groups: []
  }))
  const read = readBoardStrict(boardPath)
  assert.equal(read.ok, false)
  assert.equal(read.code, 'schema_error')
})

test('CLI import 统一走存储层：保留写前历史；损坏 board 不被静默覆盖', async () => {
  const { root, docsDir } = makeDocsRoot()
  const script = join(ROOT, 'scripts', 'import-board.mjs')
  let run = spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  const boardPath = join(root, '.dsh', 'project-board', 'board.json')
  const store = await import('../scripts/board-store.mjs')
  const mv = await store.moveItem({ boardPath, id: 'A-1', lane: 'blocked', ifRev: 1 })
  assert.equal(mv.ok, true)
  writeFileSync(join(docsDir, '31_验收_WBS拆解明细.md'), `${WBS_HEADER}| A-1 | UI | 写路由 | 通过 | — | ❌ |\n| A-2 | UI | 新项 | 通过 | — | ❌ |\n`)
  run = spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  const after = readBoardStrict(boardPath).board
  assert.equal(after.rev, 3)
  assert.equal(after.items.find((it) => it.id === 'A-1').overlay.lane, 'blocked')
  assert.equal(existsSync(join(dirname(boardPath), '.board.history', 'board.2.json')), true, 'CLI 重导入必须留写前快照')

  writeFileSync(boardPath, '{ broken json')
  const corrupt = readFileSync(boardPath, 'utf8')
  run = spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' })
  assert.notEqual(run.status, 0)
  assert.equal(readFileSync(boardPath, 'utf8'), corrupt, '损坏的 board 不得被当成不存在后覆盖')
})

test('注册表：并发绑定不丢项；损坏注册表在铺底前失败、目标项目零写入', async () => {
  const profile = temp('hard-reg-profile-')
  const runtime = { ctx: { get: (name) => (name === 'profileContext' ? { dir: profile } : undefined) } }
  const a = makeDocsRoot(undefined, 'hard-bind-a-').root
  const b = makeDocsRoot(undefined, 'hard-bind-b-').root
  const routes = createBoardRoutes({}, runtime)
  const ra = fakeRes()
  const rb = fakeRes()
  await Promise.all([
    routes.bindHandler({ body: { root: a, scaffold: false } }, ra),
    routes.bindHandler({ body: { root: b, scaffold: false } }, rb)
  ])
  assert.equal(ra.status, 200, ra.body)
  assert.equal(rb.status, 200, rb.body)
  const regPath = join(profile, 'plugin-data', 'yitian951012.dsh-project-dev-flow', 'projects.json')
  const saved = JSON.parse(readFileSync(regPath, 'utf8'))
  assert.deepEqual(saved.projects.map((p) => resolve(p.root)).sort(), [resolve(a), resolve(b)].sort())

  const profile2 = temp('hard-reg-corrupt-')
  const regDir = join(profile2, 'plugin-data', 'yitian951012.dsh-project-dev-flow')
  mkdirSync(regDir, { recursive: true })
  writeFileSync(join(regDir, 'projects.json'), '{ not json')
  const cleanRoot = temp('hard-bind-clean-')
  const routes2 = createBoardRoutes({}, { ctx: { get: (name) => (name === 'profileContext' ? { dir: profile2 } : undefined) } })
  const corrupt = fakeRes()
  await routes2.bindHandler({ body: { root: cleanRoot } }, corrupt)
  assert.equal(corrupt.status, 500)
  assert.equal(JSON.parse(corrupt.body).code, 'registry_corrupt')
  assert.equal(existsSync(join(cleanRoot, 'docs')), false, '注册表损坏时不得先铺底')
  assert.equal(existsSync(join(cleanRoot, '.dsh', 'project-board', 'manifest.json')), false)
})

test('profileContext 独立于 webServer：无 Web 注入时工具仍读主上下文的注册表', async () => {
  const profile = temp('hard-headless-')
  const root = makeDocsRoot(undefined, 'hard-headless-proj-').root
  const regDir = join(profile, 'plugin-data', 'yitian951012.dsh-project-dev-flow')
  mkdirSync(regDir, { recursive: true })
  writeFileSync(join(regDir, 'projects.json'), JSON.stringify({
    schemaVersion: 1,
    projects: [{ id: 'headless-only', name: 'Headless', root }]
  }))
  let registered
  const ctx = {
    effect: (fn) => fn(),
    get: (name) => (name === 'profileContext' ? { dir: profile } : undefined),
    inject: () => () => {},
    tools: { register: (def) => { registered = def; return () => {} } }
  }
  apply(ctx, {})
  assert.ok(registered)
  const payload = await registered.execute({ action: 'projects' })
  assert.ok(payload.projects.some((p) => p.id === 'headless-only'), '应读到 profileContext 指向的注册表')
})

test('importIntoBoard 允许无竞态首导：缺失 ifRev 拒绝，ifRev:0 成功，重复同 opId 幂等', async () => {
  const { root } = makeDocsRoot()
  const boardPath = join(root, '.dsh', 'project-board', 'board.json')
  const missing = await importIntoBoard({ root, boardPath })
  assert.equal(missing.ok, false)
  assert.equal(missing.code, 'missing_rev')
  const first = await importIntoBoard({ root, boardPath, ifRev: 0, opId: 'imp-1' })
  assert.equal(first.ok, true)
  assert.equal(first.rev, 1)
  const replay = await importIntoBoard({ root, boardPath, ifRev: 1, opId: 'imp-1' })
  assert.equal(replay.ok, true)
  assert.equal(replay.idempotent, true)
  assert.equal(replay.rev, 1)
  assert.equal(existsSync(join(root, '.dsh', 'project-board', '.board.lock')), false)
  assert.equal(readdirSync(join(root, '.dsh', 'project-board')).some((name) => name.endsWith('.tmp')), false)
})

test('失败的写事务不留历史快照、不递增 rev，并清理临时文件', async () => {
  const { boardPath } = makeBoard([CARD('A-1')])
  const result = await moveItem({
    boardPath, id: 'A-1', lane: 'blocked', ifRev: 1,
    writeOpts: { retryDelaysMs: [], renameFn() { const error = new Error('disk busy'); error.code = 'EPERM'; throw error } }
  })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'write_failed')
  assert.equal(readBoardStrict(boardPath).board.rev, 1)
  assert.equal(existsSync(join(dirname(boardPath), '.board.history', 'board.1.json')), false, '失败写不得留下新快照')
  assert.equal(readdirSync(dirname(boardPath)).some((name) => name.endsWith('.tmp') || name === '.board.lock'), false)
})

test('派生输出符合 v1 契约：阶段 note、unmapped 源角色与 overlay 都可被严格读取', async () => {
  const root = temp('hard-schema-')
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(join(docs, '01_入口_项目状态看板.md'), [
    '# 状态',
    '',
    '| 阶段 | 名称 | 状态 | 交付物 | 关键说明 |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **1** | 需求受理 | 🟡 进行中 | — | 关键说明示例 |',
    ''
  ].join('\n'))
  writeFileSync(join(docs, '自由笔记.md'), '# 不映射为台账的普通笔记\n')
  const boardPath = join(root, '.dsh', 'project-board', 'board.json')
  const imported = await importIntoBoard({ root, boardPath, ifRev: 0 })
  assert.equal(imported.ok, true, imported.message)
  assert.equal(imported.board.source.docs.some((doc) => doc.role === 'unmapped'), true)
  const stage = imported.board.items.find((item) => item.id === 'STAGE-1')
  assert.equal(stage.derived.note, '关键说明示例')
  assert.equal(validateBoardContract(imported.board), null, JSON.stringify(validateBoardContract(imported.board)))
  const moved = await moveItem({ boardPath, id: 'STAGE-1', lane: 'blocked', ifRev: 1 })
  assert.equal(moved.ok, false)
})

test('manifest 结构校验覆盖错类型与未知字段，坏结构不会等到派生时才崩', () => {
  const bad = [
    null,
    [],
    { schemaVersion: 2 },
    { schemaVersion: 1, extra: true },
    { schemaVersion: 1, docsRoot: 42 },
    { schemaVersion: 1, boardPath: '' },
    { schemaVersion: 1, tables: {} },
    { schemaVersion: 1, tables: [] },
    { schemaVersion: 1, tables: [null] },
    { schemaVersion: 1, tables: [{ role: 'unknown', file: 'a.md' }] },
    { schemaVersion: 1, tables: [{ role: 'wbs', file: 42 }] },
    { schemaVersion: 1, stageMap: [] },
    { schemaVersion: 1, stageMap: { FE: { target: 'STAGE-1' } } }
  ]
  for (const sample of bad) assert.equal(validateManifest(sample).ok, false, JSON.stringify(sample))
  assert.equal(validateManifest({ schemaVersion: 1 }).ok, true, '缺省 docsRoot/boardPath/tables 允许按默认解析')
  assert.equal(validateManifest({ schemaVersion: 1, projectId: 'p', docsRoot: 'docs', stageMap: { FE: 'STAGE-3' } }).ok, true)
})

test('路径守卫：scaffold 直接调用也拒绝越界，死锁回收后多竞争者仍严格串行', async () => {
  const root = temp('hard-scaffold-guard-')
  const outside = resolve(root, '..', `outside-scaffold-${basename(root)}`)
  assert.throws(() => scaffoldDocs(root, { docs: `../${basename(outside)}`, write: true }), /越出项目根目录/)
  assert.equal(existsSync(outside), false)

  const { boardPath } = makeBoard([CARD('A-1')])
  const lockDir = join(dirname(boardPath), '.board.lock')
  mkdirSync(lockDir, { recursive: true })
  writeFileSync(join(lockDir, 'owner.json'), JSON.stringify({ pid: 99999, nonce: 'dead', at: new Date(Date.now() - 30_000).toISOString() }))
  let inside = 0
  let maxInside = 0
  const outcomes = await Promise.all(Array.from({ length: 5 }, () => withBoardLock(boardPath, async () => {
    inside += 1
    maxInside = Math.max(maxInside, inside)
    await sleep(12)
    inside -= 1
    return 'ok'
  }, { timeoutMs: 4_000, staleMs: 1_000, pollMs: 5 })))
  assert.deepEqual(outcomes, ['ok', 'ok', 'ok', 'ok', 'ok'])
  assert.equal(maxInside, 1, '回收死锁后同一时刻只能有一个持有者')
  assert.equal(existsSync(lockDir), false)
})

test('rc.4 ToolRunContext：已取消 signal 不写盘；等锁时可被 AbortSignal 及时取消', async () => {
  let registered
  const ctx = {
    effect: (fn) => fn(),
    get: () => undefined,
    inject: () => () => {},
    tools: { register: (def) => { registered = def; return () => {} } }
  }
  apply(ctx, {})
  assert.ok(registered)

  const { root, boardPath } = makeBoard([CARD('A-1')])
  const already = await registered.execute(
    { action: 'move', workspace: root, id: 'A-1', lane: 'blocked', ifRev: 1 },
    { signal: AbortSignal.abort() }
  )
  assert.equal(already.ok, false)
  assert.equal(already.code, 'aborted')
  assert.equal(readBoardStrict(boardPath).board.rev, 1, '已取消调用不得写盘')

  let releaseHolder
  const holder = withBoardLock(boardPath, async () => {
    await new Promise((resolveHold) => { releaseHolder = resolveHold })
    return 'held'
  })
  for (let i = 0; i < 100 && typeof releaseHolder !== 'function'; i += 1) await sleep(3)
  assert.equal(typeof releaseHolder, 'function')
  const controller = new AbortController()
  let autoReleased = false
  const autoRelease = setTimeout(() => { autoReleased = true; releaseHolder() }, 450)
  const started = Date.now()
  const pending = registered.execute(
    { action: 'move', workspace: root, id: 'A-1', lane: 'blocked', ifRev: 1 },
    { signal: controller.signal }
  )
  setTimeout(() => controller.abort(), 30)
  const cancelled = await pending
  const elapsed = Date.now() - started
  clearTimeout(autoRelease)
  if (!autoReleased) releaseHolder()
  await holder
  assert.equal(cancelled.ok, false)
  assert.equal(cancelled.code, 'aborted')
  assert.ok(elapsed < 400, `abort 应打断等锁而不是等到持有者释放后才返回（耗时 ${elapsed}ms）`)
  assert.equal(readBoardStrict(boardPath).board.rev, 1, '取消后文件不变')
  assert.equal(readBoardStrict(boardPath).board.items[0].overlay, undefined)
})
