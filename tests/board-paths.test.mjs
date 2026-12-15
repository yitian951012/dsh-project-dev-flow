import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { apply, createBoardRoutes, normalizeProjects, readBoard } from '../index.js'
import { resolveProjectPaths } from '../scripts/import-board.mjs'

const CLI = fileURLToPath(new URL('../scripts/import-board.mjs', import.meta.url))

/**
 * B1（同一项目两个 board.json）回归：路径解析必须唯一。
 * 这些用例都钉在「同一份 manifest 结论被所有入口复用」上，改回默认路径即变红。
 */

const WBS_DOC = (status = '❌') => [
  '| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |',
  '| :--- | :--- | :--- | :--- | :--- | :--- |',
  `| FE-1 | UI | 测试卡 | 可用 | — | ${status} |`,
  ''
].join('\n')

function boardBody(root, rev = 1) {
  return {
    schemaVersion: 1,
    rev,
    project: { root },
    source: { sha: 'abc123', docs: [] },
    items: [{
      id: 'FE-1',
      kind: 'wbs',
      title: '测试卡',
      anchor: { doc: 'docs/31_验收_WBS拆解明细.md', line: 3, sha: 'abc123' },
      derived: { status: 'missing', lane: 'todo' }
    }],
    groups: []
  }
}

/**
 * 造项目 fixture：
 * - docsDir 下的 WBS 文档；
 * - 可选 manifest（对象或原始字符串，用于坏 JSON 用例）；
 * - 在 boardRel（缺省跟随 manifest.boardPath，再缺省默认路径）写一份合法 board.json。
 */
function makeRoot({ docsDir = 'docs', manifest = null, boardRel = null, boardRev = 1 } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'pb-path-'))
  mkdirSync(join(root, docsDir), { recursive: true })
  writeFileSync(join(root, docsDir, '31_验收_WBS拆解明细.md'), WBS_DOC())
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  if (manifest !== null) {
    const text = typeof manifest === 'string' ? manifest : JSON.stringify({ schemaVersion: 1, ...manifest })
    writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), text)
  }
  if (boardRel === false) return root
  const rel = boardRel || (typeof manifest === 'object' && manifest?.boardPath) || join('.dsh', 'project-board', 'board.json')
  const file = resolve(root, rel)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(boardBody(root, boardRev)))
  return root
}

function fakeRes() {
  return {
    status: 0,
    body: '',
    writeHead(status) { this.status = status },
    end(body) { this.body = body }
  }
}

test('resolveProjectPaths：显式 > manifest > 默认，坏清单单独标 invalid', () => {
  const plain = makeRoot()
  const defaults = resolveProjectPaths(plain)
  assert.equal(defaults.manifestState, 'missing')
  assert.equal(defaults.docs, resolve(plain, 'docs'))
  assert.equal(defaults.board, resolve(plain, '.dsh', 'project-board', 'board.json'))
  assert.equal(defaults.docsRel, 'docs')
  assert.equal(defaults.boardRel, '.dsh/project-board/board.json')

  const custom = makeRoot({
    docsDir: 'specs',
    manifest: { docsRoot: 'specs', boardPath: 'out/custom-board.json' }
  })
  const paths = resolveProjectPaths(custom)
  assert.equal(paths.manifestState, 'ok')
  assert.equal(paths.docs, resolve(custom, 'specs'))
  assert.equal(paths.board, resolve(custom, 'out', 'custom-board.json'))
  assert.equal(paths.docsRel, 'specs')
  assert.equal(paths.boardRel, 'out/custom-board.json')

  // 显式参数优先：相对路径基于 root，绝对路径原样生效。
  const explicit = resolveProjectPaths(custom, { docs: 'other', board: 'out/other.json' })
  assert.equal(explicit.docs, resolve(custom, 'other'))
  assert.equal(explicit.board, resolve(custom, 'out', 'other.json'))
  const absolute = resolveProjectPaths(custom, { docs: resolve(custom, 'abs-docs'), board: resolve(custom, 'abs-board.json') })
  assert.equal(absolute.docs, resolve(custom, 'abs-docs'))
  assert.equal(absolute.board, resolve(custom, 'abs-board.json'))

  const broken = makeRoot({ manifest: '{ 不是 JSON' })
  assert.equal(resolveProjectPaths(broken).manifestState, 'invalid')
  assert.equal(resolveProjectPaths(broken).board, resolve(broken, '.dsh', 'project-board', 'board.json'))

  const wrongVersion = makeRoot({ manifest: JSON.stringify({ schemaVersion: 2, boardPath: 'out/x.json' }) })
  assert.equal(resolveProjectPaths(wrongVersion).manifestState, 'invalid')
  assert.equal(resolveProjectPaths(wrongVersion).board, resolve(wrongVersion, '.dsh', 'project-board', 'board.json'))
})

test('manifest 自定义 boardPath：normalizeProjects / readBoard / 读写路由都指向同一份', async () => {
  const root = makeRoot({ manifest: { boardPath: 'out/custom-board.json' } })
  const custom = resolve(root, 'out', 'custom-board.json')
  const fallback = resolve(root, '.dsh', 'project-board', 'board.json')

  const normalized = normalizeProjects({ projects: [{ id: 'p1', root }] })
  const project = normalized.projects[0]
  assert.equal(project.docs, resolve(root, 'docs'))
  assert.equal(project.board, custom, 'normalizeProjects 必须穿透 manifest.boardPath')

  const read = readBoard(root)
  assert.equal(read.ok, true)
  assert.equal(read.file, custom, 'readBoard 必须读 manifest.boardPath')
  assert.equal(read.board.rev, 1)

  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })
  const resProject = fakeRes()
  routes.boardHandler({ url: '/project-board/board?project=p1' }, resProject)
  assert.equal(resProject.status, 200)
  const resRoot = fakeRes()
  routes.boardHandler({ url: `/project-board/board?root=${encodeURIComponent(root)}` }, resRoot)
  assert.equal(resRoot.status, 200)
  assert.equal(JSON.parse(resProject.body).board.rev, JSON.parse(resRoot.body).board.rev)

  const move = fakeRes()
  await routes.moveHandler({ body: { project: 'p1', id: 'FE-1', lane: 'doing', ifRev: 1 } }, move)
  assert.equal(move.status, 200, move.body)
  const written = JSON.parse(readFileSync(custom, 'utf8'))
  assert.equal(written.rev, 2, '写路由必须落在 manifest.boardPath')
  assert.equal(existsSync(fallback), false, '默认路径不得再生成第二份 board.json')
})

test('bind 不传 docs：注册表条目不带 docs，仍按 manifest 路径读写', async () => {
  const profileDir = mkdtempSync(join(tmpdir(), 'pb-path-prof-'))
  const runtime = { ctx: { get: (n) => (n === 'profileContext' ? { dir: profileDir } : undefined) } }
  const root = makeRoot({
    docsDir: 'specs',
    manifest: { docsRoot: 'specs', boardPath: 'out/custom-board.json' }
  })
  const routes = createBoardRoutes({}, runtime)

  const checked = routes.validateBind({ root })
  assert.equal(checked.ok, true)
  assert.equal(checked.explicitDocs, false, '没传 docs 时必须标成隐式')
  assert.equal(checked.project.docs, resolve(root, 'specs'))
  assert.equal(checked.project.board, resolve(root, 'out', 'custom-board.json'))

  const bound = fakeRes()
  await routes.bindHandler({ body: { root } }, bound)
  assert.equal(bound.status, 200)
  const entryId = JSON.parse(bound.body).project.id

  const registryFile = join(profileDir, 'plugin-data', 'yitian951012.dsh-project-dev-flow', 'projects.json')
  const entries = JSON.parse(readFileSync(registryFile, 'utf8')).projects
  const entry = entries.find((p) => resolve(p.root) === resolve(root))
  assert.ok(entry)
  assert.equal(Object.prototype.hasOwnProperty.call(entry, 'docs'), false, '隐式 docs 不得写进注册表')

  const project = routes.catalog.find(entryId)
  assert.equal(project.docs, resolve(root, 'specs'))
  assert.equal(project.board, resolve(root, 'out', 'custom-board.json'))

  const res = fakeRes()
  routes.boardHandler({ url: `/project-board/board?project=${entryId}` }, res)
  assert.equal(res.status, 200)
  assert.equal(JSON.parse(res.body).board.rev, 1)
})

test('docsRoot 自定义：drift 用 manifest 文档目录，改 docs 前后都不误报', async () => {
  const root = makeRoot({ docsDir: 'specs', manifest: { docsRoot: 'specs' } })
  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })

  const imported = fakeRes()
  await routes.importHandler({ body: { project: 'p1', ifRev: 1 } }, imported)
  assert.equal(imported.status, 200, imported.body)

  const before = fakeRes()
  routes.boardHandler({ url: '/project-board/board?project=p1' }, before)
  const beforeBody = JSON.parse(before.body)
  assert.equal(beforeBody.drift.hasDrift, false, '刚导入后不得因默认 docs 不存在而误报/漏检')

  // 改 manifest 指向的 specs 文档：两个视图都必须看到漂移。
  writeFileSync(join(root, 'specs', '31_验收_WBS拆解明细.md'), WBS_DOC('✅'))
  const afterProject = fakeRes()
  routes.boardHandler({ url: '/project-board/board?project=p1' }, afterProject)
  assert.equal(JSON.parse(afterProject.body).drift.hasDrift, true)
  const afterRoot = fakeRes()
  routes.boardHandler({ url: `/project-board/board?root=${encodeURIComponent(root)}` }, afterRoot)
  assert.equal(JSON.parse(afterRoot.body).drift.hasDrift, true)
})

test('旧绑定 docs 恰为 <root>/docs：以 manifest.docsRoot 为准并给 notice', () => {
  const root = makeRoot({ docsDir: 'specs', manifest: { docsRoot: 'specs', boardPath: 'out/b.json' } })

  const legacyAbs = normalizeProjects({ projects: [{ id: 'p1', root, docs: resolve(root, 'docs') }] })
  assert.equal(legacyAbs.projects[0].docs, resolve(root, 'specs'), '旧绑定默认值不得覆盖 manifest')
  assert.ok(legacyAbs.notices.some((n) => n.code === 'docs_binding_default' && n.id === 'p1'))

  const legacyRel = normalizeProjects({ projects: [{ id: 'p2', root, docs: 'docs' }] })
  assert.equal(legacyRel.projects[0].docs, resolve(root, 'specs'))
  assert.equal(legacyRel.notices.filter((n) => n.code === 'docs_binding_default').length, 1)

  // 未写 docs 的条目不需要 notice：默认值本来就由 manifest 接管。
  const implicit = normalizeProjects({ projects: [{ id: 'p3', root }] })
  assert.equal(implicit.notices.length, 0)

  // 显式非默认 docs 仍优先于 manifest（契约：显式 > manifest）。
  const pinned = normalizeProjects({ projects: [{ id: 'p4', root, docs: 'pinned' }] })
  assert.equal(pinned.projects[0].docs, resolve(root, 'pinned'))
  assert.equal(pinned.notices.length, 0)
})

test('坏清单给 manifest_invalid notice，不静默冒充 normal', () => {
  const root = makeRoot({ manifest: '{"schemaVersion":2}' })
  const normalized = normalizeProjects({ projects: [{ id: 'p1', root }] })
  assert.ok(normalized.notices.some((n) => n.code === 'manifest_invalid'))
  assert.equal(normalized.projects[0].docs, resolve(root, 'docs'))
})

test('drift.orphanBoard：显式 board 与 manifest 不同且旧文件存在时给出候选', async () => {
  const root = makeRoot({ manifest: { boardPath: 'out/custom-board.json' }, boardRev: 7 })
  const canonical = resolve(root, 'out', 'custom-board.json')
  const legacy = resolve(root, '.dsh', 'project-board', 'board.json')
  writeFileSync(legacy, JSON.stringify(boardBody(root, 2)))

  const routes = createBoardRoutes({ projects: [{ id: 'p1', root, board: legacy }] })

  const resProject = fakeRes()
  routes.boardHandler({ url: '/project-board/board?project=p1' }, resProject)
  const body = JSON.parse(resProject.body)
  assert.equal(body.board.rev, 2, '显式 board 优先，project 视图读旧文件')
  assert.deepEqual(body.drift.orphanBoard, { path: canonical, rev: 7 })

  // 按 root 读 manifest 路径时，默认路径那份旧文件就是孤儿——升级用户最常见的方向。
  const resRoot = fakeRes()
  routes.boardHandler({ url: `/project-board/board?root=${encodeURIComponent(root)}` }, resRoot)
  const rootBody = JSON.parse(resRoot.body)
  assert.equal(rootBody.board.rev, 7)
  assert.deepEqual(rootBody.drift.orphanBoard, { path: legacy, rev: 2 })
})

test('CLI 默认输出：manifest.boardPath 优先，--out 仍优先', () => {
  const root = makeRoot({ manifest: { boardPath: 'out/cli-board.json' } })
  const fallback = resolve(root, '.dsh', 'project-board', 'board.json')

  const run = spawnSync(process.execPath, [CLI, '--root', root], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.ok(existsSync(resolve(root, 'out', 'cli-board.json')), '默认输出必须落在 manifest.boardPath')
  assert.equal(existsSync(fallback), false, '不得同时生成默认路径的第二份')

  const explicit = resolve(root, 'out', 'explicit.json')
  const run2 = spawnSync(process.execPath, [CLI, '--root', root, '--out', explicit], { encoding: 'utf8' })
  assert.equal(run2.status, 0, run2.stderr)
  assert.ok(existsSync(explicit), '--out 必须仍然优先')
})

test('bind 隐式 docs + 铺底：重校验不得把隐式变成显式', async () => {
  const profileDir = mkdtempSync(join(tmpdir(), 'pb-path-scaf-'))
  const runtime = { ctx: { get: (n) => (n === 'profileContext' ? { dir: profileDir } : undefined) } }
  // specs 目录不存在：靠 scaffoldDocs 铺底；manifest 决定铺到哪里。
  const root = mkdtempSync(join(tmpdir(), 'pb-path-scaf-root-'))
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'specs',
    boardPath: 'out/custom-board.json'
  }))
  const routes = createBoardRoutes({}, runtime)

  const checked = routes.validateBind({ root })
  assert.equal(checked.ok, true)
  assert.equal(checked.docsMissing, true)
  assert.equal(checked.explicitDocs, false)
  assert.equal(checked.project.docs, resolve(root, 'specs'))

  const bound = fakeRes()
  await routes.bindHandler({ body: { root } }, bound)
  assert.equal(bound.status, 200, bound.body)
  const payload = JSON.parse(bound.body)
  assert.ok(payload.scaffolded.length > 0, 'docs 缺失时应铺底')
  assert.ok(existsSync(join(root, 'specs', '01_入口_项目状态看板.md')), '必须铺在 manifest.docsRoot 下')

  const registryFile = join(profileDir, 'plugin-data', 'yitian951012.dsh-project-dev-flow', 'projects.json')
  const entry = JSON.parse(readFileSync(registryFile, 'utf8')).projects.find((p) => resolve(p.root) === resolve(root))
  assert.ok(entry)
  assert.equal(Object.prototype.hasOwnProperty.call(entry, 'docs'), false, '铺底后的重校验不得把隐式 docs 写成显式')
})

test('e2e：不预置 board 的 manifest 项目：bind→import→move 始终只有一个文件', async () => {
  const profileDir = mkdtempSync(join(tmpdir(), 'pb-e2e-prof-'))
  const runtime = { ctx: { get: (n) => (n === 'profileContext' ? { dir: profileDir } : undefined) } }
  const root = makeRoot({
    docsDir: 'specs',
    manifest: { docsRoot: 'specs', boardPath: 'out/board.json' },
    boardRel: false
  })
  const outBoard = resolve(root, 'out', 'board.json')
  const defaultBoard = resolve(root, '.dsh', 'project-board', 'board.json')
  const routes = createBoardRoutes({}, runtime)

  assert.equal(existsSync(defaultBoard), false, 'fixture 不得预置默认 board')
  assert.equal(existsSync(outBoard), false, 'bind 之前 out/board.json 也不得存在')
  const bind = fakeRes()
  await routes.bindHandler({ body: { root } }, bind)
  assert.equal(bind.status, 200, bind.body)
  const entryId = JSON.parse(bind.body).project.id
  assert.equal(routes.catalog.find(entryId).board, outBoard, '绑定后 catalog 必须指向 manifest.boardPath')

  const imported = fakeRes()
  await routes.importHandler({ body: { project: entryId, ifRev: 0 } }, imported)
  assert.equal(imported.status, 200, imported.body)
  assert.equal(existsSync(outBoard), true)
  assert.equal(existsSync(defaultBoard), false, '导入不得同时生成默认路径')

  const laneOf = (body) => {
    const item = body.board.items.find((i) => i.id === 'FE-1')
    return item?.overlay?.lane ?? item?.derived?.lane
  }
  const view = (scope) => {
    const res = fakeRes()
    routes.boardHandler({ url: `/project-board/board?${scope}` }, res)
    assert.equal(res.status, 200, res.body)
    return JSON.parse(res.body)
  }
  const beforeProject = view(`project=${entryId}`)
  const beforeRoot = view(`root=${encodeURIComponent(root)}`)
  assert.equal(beforeProject.board.rev, beforeRoot.board.rev, '两个视图 rev 必须相同')
  assert.equal(laneOf(beforeProject), laneOf(beforeRoot))
  assert.equal(beforeProject.board.source.sha, beforeRoot.board.source.sha)

  const move = fakeRes()
  await routes.moveHandler({ body: { project: entryId, id: 'FE-1', lane: 'doing', ifRev: beforeProject.board.rev } }, move)
  assert.equal(move.status, 200, move.body)
  const afterProject = view(`project=${entryId}`)
  const afterRoot = view(`root=${encodeURIComponent(root)}`)
  assert.equal(afterProject.board.rev, afterRoot.board.rev)
  assert.equal(laneOf(afterProject), 'doing')
  assert.equal(laneOf(afterRoot), 'doing')
  assert.equal(afterProject.board.source.sha, afterRoot.board.source.sha)
  assert.equal(existsSync(defaultBoard), false, 'move 后默认路径仍不得出现')

  const check = spawnSync(process.execPath, [CLI, '--root', root, '--check'], { encoding: 'utf8' })
  assert.equal(check.status, 0, check.stderr || check.stdout)
  assert.equal(existsSync(defaultBoard), false, 'CLI --check 后默认路径仍不得出现')
})

test('bind 带旧默认 docs：按 manifest 校验/预览/落盘，注册表不写 docs', async () => {
  const profileDir = mkdtempSync(join(tmpdir(), 'pb-d3-prof-'))
  const runtime = { ctx: { get: (n) => (n === 'profileContext' ? { dir: profileDir } : undefined) } }
  const root = makeRoot({ docsDir: 'specs', manifest: { docsRoot: 'specs' } })
  const routes = createBoardRoutes({}, runtime)

  const bound = fakeRes()
  // 模拟 3.0.1 旧绑定：docs 被写成默认目录的绝对路径。
  await routes.bindHandler({ body: { root, docs: resolve(root, 'docs') } }, bound)
  assert.equal(bound.status, 200, bound.body)
  const payload = JSON.parse(bound.body)
  assert.equal(payload.project.docs, resolve(root, 'specs'), '校验/预览/绑定都必须按 manifest 的 docsRoot')
  assert.equal(payload.preview.items, 1, '预览必须派生自 manifest 文档目录')

  const entryId = payload.project.id
  assert.equal(routes.catalog.find(entryId).docs, resolve(root, 'specs'))
  const registryFile = join(profileDir, 'plugin-data', 'yitian951012.dsh-project-dev-flow', 'projects.json')
  const entry = JSON.parse(readFileSync(registryFile, 'utf8')).projects.find((p) => resolve(p.root) === resolve(root))
  assert.ok(entry)
  assert.equal(Object.prototype.hasOwnProperty.call(entry, 'docs'), false, 'D3 按 manifest 走时不得写死旧默认 docs')
})

test('manifest.docsRoot 目录不存在：回落显式/默认 docs，不绑到空目录', () => {
  const root = makeRoot({ manifest: { docsRoot: 'specs' }, boardRel: false })
  const routes = createBoardRoutes({})
  const defaultDocs = resolve(root, 'docs')

  const explicit = routes.validateBind({ root, docs: defaultDocs })
  assert.equal(explicit.ok, true)
  assert.equal(explicit.docsSource, 'explicit', '清单目录不存在时必须保留显式目录')
  assert.equal(explicit.project.docs, defaultDocs)
  assert.equal(explicit.preview.items, 1)

  const implicit = routes.validateBind({ root })
  assert.equal(implicit.ok, true)
  assert.equal(implicit.docsSource, 'default', '隐式绑定回落到现有默认 docs/')
  assert.equal(implicit.project.docs, defaultDocs)
})

test('notices 端到端：/projects 与 /board 都返回解析提示', () => {
  const legacyRoot = makeRoot({ docsDir: 'specs', manifest: { docsRoot: 'specs' } })
  const brokenRoot = makeRoot({ manifest: '{ 坏清单' })
  const routes = createBoardRoutes({
    projects: [
      { id: 'legacy', root: legacyRoot, docs: resolve(legacyRoot, 'docs') },
      { id: 'broken', root: brokenRoot }
    ]
  })

  const projects = fakeRes()
  routes.projectsHandler({}, projects)
  const listed = JSON.parse(projects.body)
  assert.ok(listed.notices.some((n) => n.code === 'docs_binding_default' && n.id === 'legacy'), '/projects 必须暴露 docs_binding_default')
  assert.ok(listed.notices.some((n) => n.code === 'manifest_invalid' && n.id === 'broken'), '/projects 必须暴露 manifest_invalid')

  const board = fakeRes()
  routes.boardHandler({ url: '/project-board/board?project=legacy' }, board)
  const boardBody = JSON.parse(board.body)
  assert.ok(boardBody.notices.some((n) => n.code === 'docs_binding_default' && n.id === 'legacy'), '/board 必须带本次解析的 notices')
})

test('manifest 绝对路径但解析后仍在 root 内：接受，不误判越界', () => {
  const root = makeRoot({ manifest: { docsRoot: 'docs' } })
  const manifestFile = join(root, '.dsh', 'project-board', 'manifest.json')
  writeFileSync(manifestFile, JSON.stringify({
    schemaVersion: 1,
    docsRoot: resolve(root, 'docs'),
    boardPath: resolve(root, '.dsh', 'project-board', 'board.json')
  }))

  const paths = resolveProjectPaths(root)
  assert.equal(paths.docs, resolve(root, 'docs'))
  assert.equal(paths.board, resolve(root, '.dsh', 'project-board', 'board.json'))
  assert.equal(paths.manifestPathsSafe, true, '绝对但在 root 内是合法路径')
  assert.equal(paths.boardOutsideRoot, false)
  assert.equal(paths.notice, null)

  const normalized = normalizeProjects({ projects: [{ id: 'p1', root }] })
  assert.equal(normalized.notices.length, 0)
  assert.equal(normalized.projects[0].boardOutsideRoot, false)
})

test('docsRoot 为 "."：解析为项目根，允许', () => {
  const root = makeRoot({ docsDir: '.', manifest: { docsRoot: '.' }, boardRel: false })
  const paths = resolveProjectPaths(root)
  assert.equal(paths.docs, root, 'docsRoot "." 解析到项目根本身')
  assert.equal(paths.manifestPathsSafe, true)
  assert.equal(paths.docsOutsideRoot, false)
  assert.equal(paths.notice, null)

  const routes = createBoardRoutes({})
  const checked = routes.validateBind({ root })
  assert.equal(checked.ok, true)
  assert.equal(checked.docsSource, 'manifest')
  assert.equal(checked.project.docs, root)
  assert.equal(checked.preview.items, 1)
})

test('显式安全 board + manifest 越界：写允许且走显式', async () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-explicit-'))
  mkdirSync(join(root, 'docs'), { recursive: true })
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(root, 'docs', '31_验收_WBS拆解明细.md'), WBS_DOC())
  const escaped = join(tmpdir(), `pb-escaped-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`)
  writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'docs',
    boardPath: escaped
  }))
  const safeBoard = resolve(root, '.dsh', 'project-board', 'board.json')
  writeFileSync(safeBoard, JSON.stringify(boardBody(root, 1)))

  const routes = createBoardRoutes({ projects: [{ id: 'p1', root, board: safeBoard }] })
  assert.equal(routes.catalog.find('p1').board, safeBoard, '显式 board 优先')
  assert.equal(routes.catalog.find('p1').boardOutsideRoot, false)

  const projects = fakeRes()
  routes.projectsHandler({}, projects)
  const listed = JSON.parse(projects.body)
  assert.ok(listed.notices.some((n) => n.code === 'manifest_path_outside_root'), '清单越界仍要给 notice，但不能关成只读')

  const move = fakeRes()
  await routes.moveHandler({ body: { project: 'p1', id: 'FE-1', lane: 'doing', ifRev: 1 } }, move)
  assert.equal(move.status, 200, move.body)
  const written = JSON.parse(readFileSync(safeBoard, 'utf8'))
  assert.equal(written.rev, 2, '写入必须落在显式安全 board')
  assert.equal(existsSync(escaped), false, '不得写到清单声明的项目外路径')
})

test('工具写分支与 HTTP 同一守卫；list 带 notices', async () => {
  let registered = null
  const disposers = []
  const ctx = {
    effect: (fn) => { const off = fn(); if (typeof off === 'function') disposers.push(off) },
    tools: { register: (def) => { registered = def; return () => { registered = null } } },
    inject: () => () => {}
  }
  const root = mkdtempSync(join(tmpdir(), 'pb-tool-guard-'))
  mkdirSync(join(root, 'docs'), { recursive: true })
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(root, 'docs', '31_验收_WBS拆解明细.md'), WBS_DOC())
  const escaped = join(tmpdir(), `pb-escaped-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`)
  writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'docs',
    boardPath: escaped
  }))
  const safeRoot = mkdtempSync(join(tmpdir(), 'pb-tool-safe-'))
  mkdirSync(join(safeRoot, 'docs'), { recursive: true })
  mkdirSync(join(safeRoot, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(safeRoot, 'docs', '31_验收_WBS拆解明细.md'), WBS_DOC())
  const safeBoard = resolve(safeRoot, '.dsh', 'project-board', 'board.json')
  writeFileSync(safeBoard, JSON.stringify(boardBody(safeRoot, 1)))
  writeFileSync(join(safeRoot, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'docs',
    boardPath: escaped
  }))

  apply(ctx, { projects: [{ id: 'unsafe', root }, { id: 'safe', root: safeRoot, board: safeBoard }] })
  assert.ok(registered)

  // 1) list 返回解析提示
  const listUnsafe = await registered.execute({ action: 'list', project: 'unsafe' })
  assert.equal(listUnsafe.ok, false)
  assert.ok(listUnsafe.notices.some((n) => n.code === 'manifest_path_outside_root'))
  const listSafe = await registered.execute({ action: 'list', project: 'safe' })
  assert.equal(listSafe.ok, true)
  assert.ok(listSafe.notices.some((n) => n.code === 'manifest_path_outside_root'))

  // 2) 工具写：最终 board 在 root 外必须拒绝，显式安全 board 才放行
  const denied = await registered.execute({ action: 'move', project: 'unsafe', id: 'FE-1', lane: 'doing', ifRev: 1 })
  assert.equal(denied.code, 'manifest_path_outside_root', '工具写必须与 HTTP 同一守卫')
  const allowed = await registered.execute({ action: 'move', project: 'safe', id: 'FE-1', lane: 'blocked', ifRev: 1 })
  assert.equal(allowed.ok, true)
  assert.equal(allowed.rev, 2)

  for (const off of disposers.reverse()) off?.()
  assert.equal(registered, null)
})

test('清单路径越界：读写都拒绝并给 notice，CLI 报错', async () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-unsafe-'))
  mkdirSync(join(root, 'docs'), { recursive: true })
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(root, 'docs', '31_验收_WBS拆解明细.md'), WBS_DOC())
  const escaped = join(tmpdir(), `pb-escaped-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`)
  writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'docs',
    boardPath: escaped
  }))

  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })
  const board = fakeRes()
  routes.boardHandler({ url: '/project-board/board?project=p1' }, board)
  const body = JSON.parse(board.body)
  assert.equal(board.status, 422, '不得读取项目外的 board')
  assert.equal(body.code, 'manifest_path_outside_root')
  assert.ok(body.notices.some((n) => n.code === 'manifest_path_outside_root'), '读路径必须给路径越界 notice')

  const move = fakeRes()
  await routes.moveHandler({ body: { project: 'p1', id: 'FE-1', lane: 'doing', ifRev: 1 } }, move)
  assert.equal(move.status, 422)
  assert.equal(JSON.parse(move.body).code, 'manifest_path_outside_root', '写路由必须拒绝越界清单')

  const cli = spawnSync(process.execPath, [CLI, '--root', root], { encoding: 'utf8' })
  assert.notEqual(cli.status, 0, 'CLI 必须报错而不是落盘')
  assert.match(cli.stderr, /越出项目根目录/)
  assert.equal(existsSync(escaped), false, '项目外不得出现 board 文件')
  assert.equal(existsSync(resolve(root, '.dsh', 'project-board', 'board.json')), false, 'CLI 拒绝后也不得写默认路径')
})
