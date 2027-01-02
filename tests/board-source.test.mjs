import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import { apply, createBoardRoutes, sourceRouteHandler } from '../index.js'

function fakeRes() {
  return {
    status: 0,
    body: '',
    headers: null,
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(body) { this.body = body }
  }
}

function callSource(handler, params = {}, method = 'GET') {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) search.set(key, String(value))
  }
  const res = fakeRes()
  handler({ method, url: `/project-board/source?${search.toString()}` }, res)
  return { res, body: JSON.parse(res.body) }
}

function projectWithText(text = '', name = 'sample.md') {
  const base = mkdtempSync(join(tmpdir(), 'pb-source-'))
  const root = join(base, 'project')
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  const file = join(docs, name)
  writeFileSync(file, text)
  return { base, root, docs, file }
}

const SAMPLE = Array.from({ length: 10 }, (_, index) => `第${index + 1}行`).join('\n') + '\n'

function snapshotTree(dir, base = dir, out = {}) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name)
    const key = relative(base, abs).split('\\').join('/')
    const info = statSync(abs)
    if (info.isDirectory()) {
      out[key] = `dir:${info.mtimeMs}`
      snapshotTree(abs, base, out)
    } else {
      out[key] = `file:${info.size}:${info.mtimeMs}:${readFileSync(abs).toString('base64')}`
    }
  }
  return out
}

test('合法读取：root/project 两种寻址、默认与显式 context、仅返回定位窗口', () => {
  const { root } = projectWithText(SAMPLE)
  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })

  const asRoot = callSource(routes.sourceHandler, { root, doc: 'docs/sample.md', line: 5 })
  assert.equal(asRoot.res.status, 200)
  assert.equal(asRoot.res.headers['cache-control'], 'no-store')
  assert.match(asRoot.res.headers['content-type'], /application\/json/)
  assert.deepEqual(asRoot.body, {
    ok: true,
    doc: 'docs/sample.md',
    line: 5,
    lines: [2, 3, 4, 5, 6, 7, 8].map((no) => ({ no, text: `第${no}行` })),
    total: 10
  })
  assert.equal(isAbsolute(asRoot.body.doc), false, 'doc 必须是项目相对路径，不能泄露绝对路径')

  const asProject = callSource(routes.sourceHandler, { project: 'p1', doc: 'docs/sample.md', line: 4, context: 1 })
  assert.equal(asProject.res.status, 200)
  assert.deepEqual(asProject.body.lines, [3, 4, 5].map((no) => ({ no, text: `第${no}行` })))

  const onlyLine = callSource(routes.sourceHandler, { project: 'p1', doc: 'docs/sample.md', line: 4, context: 0 })
  assert.equal(onlyLine.res.status, 200)
  assert.deepEqual(onlyLine.body.lines, [{ no: 4, text: '第4行' }])

  const fromTop = callSource(routes.sourceHandler, { project: 'p1', doc: 'docs/sample.md' })
  assert.equal(fromTop.res.status, 200)
  assert.equal(fromTop.body.line, 1, 'line 省略时从第 1 行开始')
  assert.deepEqual(fromTop.body.lines.map((item) => item.no), [1, 2, 3, 4], 'context 缺省为 3')
})

test('line 越界按文件范围裁剪；响应窗口最多 41 行；空文件与 CRLF/BOM 正确处理', () => {
  const { root, docs } = projectWithText(SAMPLE)
  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })

  const beyond = callSource(routes.sourceHandler, { root, doc: 'docs/sample.md', line: 999, context: 2 })
  assert.equal(beyond.res.status, 200)
  assert.equal(beyond.body.line, 10)
  assert.deepEqual(beyond.body.lines.map((item) => item.no), [8, 9, 10])
  assert.equal(beyond.body.total, 10)

  const many = Array.from({ length: 60 }, (_, index) => `L${index + 1}`).join('\n') + '\n'
  writeFileSync(join(docs, 'many.md'), many)
  const wide = callSource(routes.sourceHandler, { root, doc: 'docs/many.md', line: 30, context: 20 })
  assert.equal(wide.res.status, 200)
  assert.equal(wide.body.lines.length, 41, 'context 上限 20 时最多返回 41 行')
  assert.equal(wide.body.lines[0].no, 10)
  assert.equal(wide.body.lines.at(-1).no, 50)

  writeFileSync(join(docs, 'empty.md'), '')
  const empty = callSource(routes.sourceHandler, { root, doc: 'docs/empty.md', line: 8 })
  assert.deepEqual(empty.body, { ok: true, doc: 'docs/empty.md', line: 0, lines: [], total: 0 })

  writeFileSync(join(docs, 'crlf.md'), Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    Buffer.from('第一行\r\n第二行\r\n第三行\r\n', 'utf8')
  ]))
  const crlf = callSource(routes.sourceHandler, { root, doc: 'docs/crlf.md', line: 2, context: 0 })
  assert.deepEqual(crlf.body, { ok: true, doc: 'docs/crlf.md', line: 2, lines: [{ no: 2, text: '第二行' }], total: 3 })
})

test('doc 必须位于目标项目 docs：拒绝 ..、绝对路径、目录外与越界 junction，且不回显绝对路径', () => {
  const { base, root, docs, file } = projectWithText(SAMPLE)
  const outside = join(base, 'outside')
  mkdirSync(outside, { recursive: true })
  writeFileSync(join(outside, 'secret.md'), 'TOP SECRET\n')
  writeFileSync(join(root, 'secret.md'), 'ROOT SECRET\n')
  mkdirSync(join(root, 'docs2'), { recursive: true })
  writeFileSync(join(root, 'docs2', 'secret.md'), 'SIBLING SECRET\n')
  mkdirSync(join(docs, 'subdir'), { recursive: true })
  symlinkSync(outside, join(docs, 'escape'), process.platform === 'win32' ? 'junction' : 'dir')

  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })
  const cases = [
    ['../outside/secret.md', 'doc_outside_docs'],
    ['docs/../outside/secret.md', 'doc_outside_docs'],
    ['docs/../../outside/secret.md', 'doc_outside_docs'],
    ['docs\\..\\..\\outside\\secret.md', 'doc_outside_docs'],
    ['secret.md', 'doc_outside_docs'],
    ['docs2/secret.md', 'doc_outside_docs'],
    ['docs/escape/secret.md', 'doc_outside_docs'],
    [file, 'absolute_doc'],
    ['/etc/passwd', 'absolute_doc']
  ]
  for (const [doc, code] of cases) {
    const { res, body } = callSource(routes.sourceHandler, { root, doc, line: 1 })
    assert.equal(res.status, 400, `${doc} 应为 400`)
    assert.equal(body.ok, false)
    assert.equal(body.code, code, `${doc} 错误码`)
    assert.equal(/SECRET/.test(res.body), false, '拒绝时不得泄露目标文件内容')
    assert.equal(res.body.includes(':\\'), false, '错误响应不得包含盘符绝对路径')
    for (const secretPath of [base, root, docs, outside]) assert.equal(res.body.includes(secretPath), false)
  }

  // docs 目录本身是 junction 指向项目外：即使 doc 是普通相对路径也必须拒绝。
  const junctionRoot = join(base, 'junction-project')
  mkdirSync(junctionRoot, { recursive: true })
  symlinkSync(outside, join(junctionRoot, 'docs'), process.platform === 'win32' ? 'junction' : 'dir')
  const escapedRoot = callSource(routes.sourceHandler, { root: junctionRoot, doc: 'docs/secret.md' })
  assert.equal(escapedRoot.res.status, 400)
  assert.equal(escapedRoot.body.code, 'doc_outside_docs')
  assert.equal(escapedRoot.res.body.includes(base), false)
})

test('不存在/目录/二进制/超大文件返回类型化错误', () => {
  const { root, docs } = projectWithText(SAMPLE)
  mkdirSync(join(docs, 'folder'), { recursive: true })
  writeFileSync(join(docs, 'nul.bin'), Buffer.from([0x23, 0x00, 0x01]))
  writeFileSync(join(docs, 'bad-utf8.bin'), Buffer.from([0xff, 0xfe, 0xfd]))
  writeFileSync(join(docs, 'too-big.md'), Buffer.alloc(2 * 1024 * 1024 + 1, 0x61))
  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })

  const missing = callSource(routes.sourceHandler, { root, doc: 'docs/missing.md' })
  assert.equal(missing.res.status, 404)
  assert.equal(missing.body.code, 'doc_not_found')
  assert.equal(missing.res.body.includes(root), false)

  const directory = callSource(routes.sourceHandler, { root, doc: 'docs/folder' })
  assert.equal(directory.res.status, 400)
  assert.equal(directory.body.code, 'not_a_file')

  for (const name of ['nul.bin', 'bad-utf8.bin']) {
    const binary = callSource(routes.sourceHandler, { root, doc: `docs/${name}` })
    assert.equal(binary.res.status, 400)
    assert.equal(binary.body.code, 'doc_not_text')
  }

  const tooLarge = callSource(routes.sourceHandler, { root, doc: 'docs/too-big.md' })
  assert.equal(tooLarge.res.status, 413)
  assert.equal(tooLarge.body.code, 'doc_too_large')
  assert.equal(tooLarge.res.body.includes(root), false)

  // docs 路径本身是普通文件（而不是目录）时，doc=docs 也不能被当成可读文本文件。
  const notDirRoot = mkdtempSync(join(tmpdir(), 'pb-source-notdir-'))
  writeFileSync(join(notDirRoot, 'docs'), 'this is not a docs directory')
  const notDir = callSource(routes.sourceHandler, { root: notDirRoot, doc: 'docs' })
  assert.equal(notDir.res.status, 400)
  assert.equal(notDir.body.code, 'docs_not_directory')
  assert.equal(notDir.res.body.includes(notDirRoot), false)

  const noDocsRoot = mkdtempSync(join(tmpdir(), 'pb-source-nodocs-'))
  const noDocs = callSource(routes.sourceHandler, { root: noDocsRoot, doc: 'docs/missing.md' })
  assert.equal(noDocs.res.status, 404)
  assert.equal(noDocs.body.code, 'doc_not_found')
})

test('非法参数：缺 doc、非法整数、缺项目/未知项目与非 GET 均被拒', () => {
  const { root } = projectWithText(SAMPLE)
  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })

  const noProject = callSource(routes.sourceHandler, { doc: 'docs/sample.md' })
  assert.equal(noProject.res.status, 400)
  assert.equal(noProject.body.code, 'missing_project')

  const unknown = callSource(routes.sourceHandler, { project: 'ghost', doc: 'docs/sample.md' })
  assert.equal(unknown.res.status, 404)
  assert.equal(unknown.body.code, 'unknown_project')

  const relativeRoot = callSource(routes.sourceHandler, { root: 'relative/project', doc: 'docs/sample.md' })
  assert.equal(relativeRoot.res.status, 400)
  assert.equal(relativeRoot.body.code, 'relative_root')

  const noDoc = callSource(routes.sourceHandler, { root })
  assert.equal(noDoc.res.status, 400)
  assert.equal(noDoc.body.code, 'missing_doc')

  for (const doc of ['', '   ', `docs/sample.md${String.fromCharCode(0)}x`]) {
    const badDoc = callSource(routes.sourceHandler, { root, doc })
    assert.equal(badDoc.res.status, 400)
    assert.equal(badDoc.body.code, 'invalid_doc')
  }

  for (const line of ['0', '-1', 'abc', '1.5', '1e2', '', '9007199254740992']) {
    const badLine = callSource(routes.sourceHandler, { root, doc: 'docs/sample.md', line })
    assert.equal(badLine.res.status, 400, `line=${line} 应为 400`)
    assert.equal(badLine.body.code, 'invalid_line')
  }

  for (const context of ['-1', '21', 'abc', '1.5', '', '9007199254740992']) {
    const badContext = callSource(routes.sourceHandler, { root, doc: 'docs/sample.md', context })
    assert.equal(badContext.res.status, 400, `context=${context} 应为 400`)
    assert.equal(badContext.body.code, 'invalid_context')
  }

  const post = callSource(routes.sourceHandler, { root, doc: 'docs/sample.md', line: 1 }, 'POST')
  assert.equal(post.res.status, 405)
  assert.equal(post.body.code, 'method_not_allowed')

  const handlerRes = fakeRes()
  sourceRouteHandler({ url: `/project-board/source?root=${encodeURIComponent(root)}&doc=docs/sample.md&line=1&context=0` }, handlerRes)
  assert.equal(handlerRes.status, 200)
  assert.deepEqual(JSON.parse(handlerRes.body).lines, [{ no: 1, text: '第1行' }])
})

test('自定义 manifest docsRoot 生效：只读 spec，默认 docs 的其它文件不算合法来源', () => {
  const base = mkdtempSync(join(tmpdir(), 'pb-source-manifest-'))
  const root = join(base, 'project')
  mkdirSync(join(root, 'spec'), { recursive: true })
  mkdirSync(join(root, 'docs'), { recursive: true })
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(root, 'spec', 'manual.md'), 'spec line 1\nspec line 2\n')
  writeFileSync(join(root, 'docs', 'decoy.md'), 'not registered docs\n')
  writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'spec',
    boardPath: '.dsh/project-board/board.json',
    tables: [{ role: 'wbs', file: 'manual.md' }]
  }))
  const routes = createBoardRoutes({})

  const allowed = callSource(routes.sourceHandler, { root, doc: 'spec/manual.md', line: 2, context: 0 })
  assert.equal(allowed.res.status, 200)
  assert.deepEqual(allowed.body, { ok: true, doc: 'spec/manual.md', line: 2, lines: [{ no: 2, text: 'spec line 2' }], total: 2 })

  const denied = callSource(routes.sourceHandler, { root, doc: 'docs/decoy.md' })
  assert.equal(denied.res.status, 400)
  assert.equal(denied.body.code, 'doc_outside_docs')
})

test('只读不写盘：成功/失败请求前后项目目录内容、mtime 完全不变，不生成看板或缓存', () => {
  const { base, root } = projectWithText(SAMPLE)
  writeFileSync(join(root, 'untouched.txt'), 'keep me')
  const before = snapshotTree(base)
  const routes = createBoardRoutes({ projects: [{ id: 'p1', root }] })

  assert.equal(callSource(routes.sourceHandler, { project: 'p1', doc: 'docs/sample.md', line: 5 }).res.status, 200)
  assert.equal(callSource(routes.sourceHandler, { root, doc: 'docs/sample.md', line: 999 }).res.status, 200)
  assert.equal(callSource(routes.sourceHandler, { root, doc: 'docs/missing.md' }).res.status, 404)
  assert.equal(callSource(routes.sourceHandler, { root, doc: 'docs/sample.md', line: 0 }).res.status, 400)
  assert.equal(callSource(routes.sourceHandler, { root, doc: 'docs/sample.md' }, 'POST').res.status, 405)

  assert.deepEqual(snapshotTree(base), before, 'GET /source 不得改动任何文件、目录或生成 .dsh/project-board')
  assert.equal(Object.keys(before).some((name) => name.startsWith('.dsh')), false)
})

test('路由挂载形状：/project-board/source 为 exact + auth required，与 /board 同级', () => {
  const { root } = projectWithText(SAMPLE)
  const routes = new Map()
  const disposers = []
  const tools = []
  const hostCtx = {
    effect(fn) { const off = fn(); if (typeof off === 'function') disposers.push(off); return off },
    webServer: {
      register(route) {
        routes.set(route.path, route)
        return () => { routes.delete(route.path) }
      }
    }
  }
  const ctx = {
    logger: { warn() {} },
    effect(fn) { return hostCtx.effect(fn) },
    tools: { register(tool) { tools.push(tool); return () => {} } },
    inject(deps, callback) { if (deps.includes('webServer')) callback(hostCtx) }
  }
  apply(ctx, {})

  const board = routes.get('/project-board/board')
  const source = routes.get('/project-board/source')
  assert.ok(board, '/board 应已挂载')
  assert.ok(source, '/project-board/source 应挂载在 apply 的 mount 列表')
  assert.equal(source.kind, 'exact')
  assert.equal(source.auth, 'required')
  assert.equal(source.auth, board.auth, 'source 与 board 的 auth 等级必须相同')
  assert.equal(typeof source.handler, 'function')

  const mounted = fakeRes()
  source.handler({ method: 'GET', url: `/project-board/source?root=${encodeURIComponent(root)}&doc=docs/sample.md&line=3&context=0` }, mounted)
  assert.equal(mounted.status, 200)
  assert.deepEqual(JSON.parse(mounted.body).lines, [{ no: 3, text: '第3行' }])
  assert.equal(tools.some((tool) => tool.name === 'project_board'), true)

  for (const off of disposers.reverse()) off()
  assert.equal(routes.has('/project-board/source'), false, '卸载后 source 路由应随 effect 清理')
})
