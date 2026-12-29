import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildBoard, buildBoardDiagnostics } from '../scripts/import-board.mjs'
import { importIntoBoard } from '../scripts/board-store.mjs'
import { boardRouteHandler } from '../index.js'

const STATUS = `# 状态

| 阶段 | 名称 | 状态 | 交付物 | 关键说明 |
| :--- | :--- | :--- | :--- | :--- |
| **1** | 调研 | ✅ | — | 完成 |
| **2** | PRD | 🟡 部分就绪 | — | 进行 |
| 🛑 **门禁 1** | 需求定稿 | ✅ 通过 | — | 通过 |
`

// 第 9 行起是一张表头认不出的辅助表（2 行数据），用来验证 skippedTables。
const WBS = `# WBS

| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| FE-01 | 壳 | 四区并列 | 断言一 | — | ✅ |
| FE-02 | 壳 | 次栏互斥 | 断言二 | — | 🟡 |
| BE-01 | 服务 | 建项目 | 断言三 | — | ❌ |

| 备注 | 说明 |
| :--- | :--- |
| 辅助一 | 不是卡片表 |
| 辅助二 | 也不是卡片表 |
`

const WBS_DOC = '31_验收_WBS拆解明细.md'

/** 4 份顶层 .md：登记 2 份（status+wbs），另 2 份仅参考（notes/extra）。 */
function fixture({ stageMap, rowBy } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'diag-'))
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(join(docs, '01_入口_项目状态看板.md'), STATUS)
  writeFileSync(join(docs, WBS_DOC), WBS)
  writeFileSync(join(docs, 'notes.md'), '# 参考\n\n只有叙述，不是卡片表。\n')
  writeFileSync(join(docs, 'extra.md'), '# 参考二\n\n| 列一 | 列二 |\n| --- | --- |\n| a | b |\n')

  const manifestDir = join(root, '.dsh', 'project-board')
  mkdirSync(manifestDir, { recursive: true })
  const manifest = {
    schemaVersion: 1,
    docsRoot: 'docs',
    tables: [
      { role: 'status', file: '01_入口_项目状态看板.md' },
      { role: 'wbs', file: WBS_DOC }
    ],
    ...(rowBy !== undefined ? { rowBy } : {}),
    ...(stageMap !== undefined ? { stageMap } : {})
  }
  const manifestPath = join(manifestDir, 'manifest.json')
  const manifestText = `${JSON.stringify(manifest, null, 2)}\n`
  writeFileSync(manifestPath, manifestText)
  return { root, docs, manifestPath, manifestText }
}

test('buildBoardDiagnostics：零命中键、部分命中、无效目标、discovered/registered、跳过表与 warnings', () => {
  const { root, manifestPath, manifestText } = fixture({
    stageMap: { FE: 'STAGE-2', BE: 'STAGE-3', A: 'STAGE-2', GHOST: 'STAGE-2' }
  })
  const beforeBuilt = buildBoard(root)
  assert.equal(beforeBuilt.body.items.filter((i) => i.kind === 'stage' || i.kind === 'gate').length, 3)
  assert.equal(beforeBuilt.docs.length, 2)

  const diag = buildBoardDiagnostics(root)
  assert.deepEqual(Object.keys(diag).sort(), ['docs', 'mapping', 'skippedTables', 'warnings'])
  assert.deepEqual(Object.keys(diag.docs).sort(), ['discovered', 'files', 'registered'])
  assert.deepEqual(
    Object.keys(diag.mapping).sort(),
    ['invalidTargetKeys', 'keys', 'mapped', 'present', 'total', 'unmapped', 'zeroHitKeys']
  )

  // docs：顶层 .md 4 份，实际登记 2 份（notes.md / extra.md 不参与派生）。
  assert.equal(diag.docs.discovered, 4)
  assert.equal(diag.docs.registered, 2)
  assert.deepEqual(diag.docs.files, [
    { path: 'docs/01_入口_项目状态看板.md', registered: true, role: 'status', parsed: 3 },
    { path: 'docs/31_验收_WBS拆解明细.md', registered: true, role: 'wbs', parsed: 3 },
    { path: 'docs/extra.md', registered: false, role: null, parsed: 0 },
    { path: 'docs/notes.md', registered: false, role: null, parsed: 0 }
  ])

  // 只统计非 stage/gate 记录：FE-01 / FE-02 / BE-01 共 3 条。
  assert.equal(diag.mapping.present, true)
  assert.equal(diag.mapping.total, 3)
  assert.equal(diag.mapping.mapped, 2, '只有 derived.stage 指向现存节点的 FE-01/FE-02 算已映射')
  assert.equal(diag.mapping.unmapped, 1, 'BE-01 的目标 STAGE-3 不存在，仍算未映射')

  assert.deepEqual(diag.mapping.keys, [
    { key: 'FE', target: 'STAGE-2', hits: 2, targetExists: true },
    { key: 'BE', target: 'STAGE-3', hits: 1, targetExists: false },
    { key: 'A', target: 'STAGE-2', hits: 0, targetExists: true },
    { key: 'GHOST', target: 'STAGE-2', hits: 0, targetExists: true }
  ])
  assert.deepEqual(diag.mapping.zeroHitKeys, ['A', 'GHOST'])
  assert.deepEqual(diag.mapping.invalidTargetKeys, ['BE'])

  // 跳过表要带 file/line/forced/reason：WBS.md 被钉成 wbs，但第 9 行的辅助表表头不是 WBS 签名 → header-mismatch。
  assert.deepEqual(diag.skippedTables, [{ file: WBS_DOC, line: 9, forced: 'wbs', reason: 'header-mismatch' }])

  // 无效目标（BE→STAGE-3 不存在）不得落进 derived.stage；有效目标照常写入。
  const builtItems = beforeBuilt.body.items
  assert.equal(builtItems.find((i) => i.id === 'FE-01').derived.stage, 'STAGE-2')
  assert.equal(Object.hasOwn(builtItems.find((i) => i.id === 'BE-01').derived, 'stage'), false, '无效目标不得写入 derived.stage')

  const warnings = diag.warnings.join('\n')
  assert.match(warnings, /零命中键[^\n]*A[^\n]*GHOST/, '零命中键必须明确告警')
  assert.match(warnings, /目标节点不存在[^\n]*BE[^\n]*STAGE-3/, '无效目标必须明确告警')
  assert.match(warnings, /未映射/, '未映射记录数必须可见')
  assert.match(warnings, /4 份[^\n]*2 份[^\n]*未登记 2 份/, '未登记参考文档要可见')

  // 纯读：不改 manifest，也不生成 board.json。
  assert.equal(readFileSync(manifestPath, 'utf8'), manifestText)
  assert.equal(existsSync(join(root, '.dsh', 'project-board', 'board.json')), false)
})

test('buildBoardDiagnostics：完整 ID 优先于首段前缀（hits 与导入器写 stage 同口径）', () => {
  const { root } = fixture({ stageMap: { 'FE-01': 'STAGE-1', FE: 'STAGE-2' } })
  const diag = buildBoardDiagnostics(root)
  assert.deepEqual(diag.mapping.keys, [
    { key: 'FE-01', target: 'STAGE-1', hits: 1, targetExists: true },
    { key: 'FE', target: 'STAGE-2', hits: 1, targetExists: true }
  ], 'FE-01 被完整 ID 命中后，不能再算到 FE 前缀键上')
  assert.deepEqual(diag.mapping.zeroHitKeys, [])
  assert.deepEqual(diag.mapping.invalidTargetKeys, [])
  assert.equal(diag.mapping.total, 3)
  assert.equal(diag.mapping.mapped, 2, 'FE-01 / FE-02 已映射，BE-01 无映射')
  assert.equal(diag.mapping.unmapped, 1)

  const built = buildBoard(root).body
  assert.equal(built.items.find((i) => i.id === 'FE-01').derived.stage, 'STAGE-1')
  assert.equal(built.items.find((i) => i.id === 'FE-02').derived.stage, 'STAGE-2')
})

test('buildBoard：target 大小写归一命中现存 stage/gate 才写 derived.stage；无效目标不写入，诊断仍报告零命中与无效目标', () => {
  const { root } = fixture({
    stageMap: { FE: ' stage-2 ', BE: 'STAGE-3', A: 'STAGE-2', GHOST: 'STAGE-2', 'STAGE-2': 'STAGE-1' }
  })
  const built = buildBoard(root).body
  const derivedOf = (id) => built.items.find((i) => i.id === id).derived

  assert.equal(derivedOf('FE-01').stage, 'stage-2', '去空白 + 大小写归一后命中现存 STAGE-2：写入 trim 后的清单值')
  assert.equal(derivedOf('FE-02').stage, 'stage-2')
  assert.equal(Object.hasOwn(derivedOf('BE-01'), 'stage'), false, 'BE→STAGE-3 目标不存在：不得写入 derived.stage')
  assert.equal(Object.hasOwn(derivedOf('STAGE-2'), 'stage'), false, 'stageMap 只作用于非节点记录（与诊断统计口径一致），节点卡不落 derived.stage')

  const diag = buildBoardDiagnostics(root)
  assert.deepEqual(diag.mapping.invalidTargetKeys, ['BE'], '无效目标键仍必须报告')
  assert.deepEqual(diag.mapping.zeroHitKeys, ['A', 'GHOST', 'STAGE-2'], '零命中键仍必须报告')
  assert.deepEqual(diag.mapping.keys.map((k) => [k.key, k.targetExists]), [
    ['FE', true], ['BE', false], ['A', true], ['GHOST', true], ['STAGE-2', true]
  ])
  assert.equal(diag.mapping.mapped, 2, '只有 FE-01/FE-02 落到现存节点')
  assert.equal(diag.mapping.unmapped, 1)
  assert.match(diag.warnings.join('\n'), /目标节点不存在[^\n]*BE[^\n]*STAGE-3/)
  assert.match(diag.warnings.join('\n'), /零命中键[^\n]*A[^\n]*GHOST[^\n]*STAGE-2/)
})

test('skippedTables：reason 区分 unrecognized-header（forced 为空）与 header-mismatch（forced 非空但表头不相容）', () => {
  // 有清单：WBS.md 被钉成 wbs，文件里第二张辅助表表头不是 WBS 签名 → header-mismatch。
  const forced = fixture({ stageMap: { FE: 'STAGE-2' } })
  assert.deepEqual(buildBoardDiagnostics(forced.root).skippedTables, [
    { file: WBS_DOC, line: 9, forced: 'wbs', reason: 'header-mismatch' }
  ])
  assert.equal(buildBoard(forced.root).skipped[0].reason, 'header-mismatch')

  // 无清单：forced 为空、表头签名认不出的辅助表 → unrecognized-header。
  const plainRoot = mkdtempSync(join(tmpdir(), 'diag-skip-plain-'))
  const docs = join(plainRoot, 'docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(join(docs, '01_入口_项目状态看板.md'), STATUS)
  writeFileSync(join(docs, WBS_DOC), WBS)
  assert.deepEqual(buildBoardDiagnostics(plainRoot).skippedTables, [
    { file: WBS_DOC, line: 9, forced: null, reason: 'unrecognized-header' }
  ])
  assert.equal(buildBoard(plainRoot).skipped[0].reason, 'unrecognized-header')
})

test('buildBoardDiagnostics：无 manifest 时 present=false、全部非节点记录未映射、不落盘', () => {
  const root = mkdtempSync(join(tmpdir(), 'diag-nomanifest-'))
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(join(docs, '01_入口_项目状态看板.md'), STATUS)
  writeFileSync(join(docs, WBS_DOC), WBS)

  const diag = buildBoardDiagnostics(root)
  assert.equal(diag.docs.discovered, 2)
  assert.equal(diag.docs.registered, 2)
  assert.deepEqual(diag.docs.files, [
    { path: 'docs/01_入口_项目状态看板.md', registered: true, role: 'status', parsed: 3 },
    { path: 'docs/31_验收_WBS拆解明细.md', registered: true, role: 'wbs', parsed: 3 }
  ])
  assert.equal(diag.mapping.present, false)
  assert.deepEqual(diag.mapping.keys, [])
  assert.deepEqual(diag.mapping.zeroHitKeys, [])
  assert.deepEqual(diag.mapping.invalidTargetKeys, [])
  assert.equal(diag.mapping.total, 3)
  assert.equal(diag.mapping.mapped, 0)
  assert.equal(diag.mapping.unmapped, 3)
  assert.deepEqual(diag.skippedTables, [{ file: WBS_DOC, line: 9, forced: null, reason: 'unrecognized-header' }])
  assert.ok(diag.warnings.some((w) => w.includes('未配置 stageMap') && w.includes('3 条')), '未配置映射不能静默')
  assert.equal(existsSync(join(root, '.dsh')), false, '诊断不得创建任何文件')
})

test('/project-board/board 200 带顶层 diagnostics；board.json 字节不变且不新增字段，drift 仍工作', async () => {
  const { root, docs } = fixture({
    stageMap: { FE: 'STAGE-2', BE: 'STAGE-3', A: 'STAGE-2', GHOST: 'STAGE-2' }
  })
  const imported = await importIntoBoard({ root, ifRev: 0, actor: 'test' })
  assert.equal(imported.ok, true, imported.message)
  assert.equal(imported.board.items.find((i) => i.id === 'FE-01').derived.stage, 'STAGE-2')
  assert.equal(Object.hasOwn(imported.board.items.find((i) => i.id === 'BE-01').derived, 'stage'), false, '无效目标不得落进 board.json 的 derived.stage')
  const boardPath = join(root, '.dsh', 'project-board', 'board.json')
  const before = readFileSync(boardPath, 'utf8')
  const beforeKeys = Object.keys(JSON.parse(before)).sort()
  assert.deepEqual(beforeKeys, ['groups', 'items', 'journal', 'project', 'rev', 'schemaVersion', 'source'])

  const callBoard = () => {
    const res = { status: 0, body: '', writeHead(status) { this.status = status }, end(body) { this.body = body } }
    boardRouteHandler({ url: `/project-board/board?root=${encodeURIComponent(root)}` }, res)
    return { status: res.status, payload: JSON.parse(res.body) }
  }

  const first = callBoard()
  assert.equal(first.status, 200)
  assert.equal(first.payload.ok, true)
  assert.equal(first.payload.drift.hasDrift, false)
  assert.ok(first.payload.diagnostics, '/board 200 响应必须带顶层 diagnostics')
  assert.deepEqual(first.payload.diagnostics, buildBoardDiagnostics(root, { docs }), '响应诊断应与只读诊断一致')
  assert.equal(first.payload.diagnostics.docs.discovered, 4)
  assert.equal(first.payload.diagnostics.docs.registered, 2)
  assert.deepEqual(first.payload.diagnostics.mapping.zeroHitKeys, ['A', 'GHOST'])
  assert.deepEqual(first.payload.diagnostics.mapping.invalidTargetKeys, ['BE'])
  assert.equal(first.payload.diagnostics.mapping.total, 3)
  assert.equal(first.payload.diagnostics.mapping.mapped, 2)
  assert.equal(first.payload.diagnostics.mapping.unmapped, 1)

  // 响应里的 board 对象也不得夹带 diagnostics；磁盘 board.json 一个字节都不能变。
  assert.equal(Object.hasOwn(first.payload.board, 'diagnostics'), false)
  assert.equal(readFileSync(boardPath, 'utf8'), before, '/board 读取不得写 board.json')

  // docs 改动后 drift 仍然为 true，诊断继续可用，board.json 仍不被写。
  writeFileSync(join(docs, WBS_DOC), WBS.replace(
    '| FE-02 | 壳 | 次栏互斥 | 断言二 | — | 🟡 |',
    '| FE-02 | 壳 | 次栏互斥 | 断言二 | — | ✅ |'
  ))
  const second = callBoard()
  assert.equal(second.status, 200)
  assert.equal(second.payload.drift.hasDrift, true, '新增诊断不得破坏原有 drift 判断')
  assert.equal(second.payload.diagnostics.docs.discovered, 4)
  assert.equal(second.payload.diagnostics.docs.registered, 2)
  assert.equal(second.payload.diagnostics.docs.files.length, 4)
  assert.equal(readFileSync(boardPath, 'utf8'), before, '改动 docs 后 /board 也只读')
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(boardPath, 'utf8'))).sort(), beforeKeys)
  assert.equal('diagnostics' in JSON.parse(readFileSync(boardPath, 'utf8')), false)
})

test('DEC-043 /project-board/board 200 带只读 view.rowBy：取自 manifest（缺省 stage），不写回 board.json', async () => {
  const callBoard = (root) => {
    const res = { status: 0, body: '', writeHead(status) { this.status = status }, end(body) { this.body = body } }
    boardRouteHandler({ url: `/project-board/board?root=${encodeURIComponent(root)}` }, res)
    return { status: res.status, payload: JSON.parse(res.body) }
  }

  // 1) manifest 声明 rowBy: 'area' → 响应 view 原样反映，board.json 与 manifest 字节都不变。
  const area = fixture({ rowBy: 'area' })
  const imported = await importIntoBoard({ root: area.root, ifRev: 0, actor: 'test' })
  assert.equal(imported.ok, true, imported.message)
  const boardPath = join(area.root, '.dsh', 'project-board', 'board.json')
  const boardBefore = readFileSync(boardPath, 'utf8')
  const manifestBefore = readFileSync(area.manifestPath, 'utf8')
  const areaRes = callBoard(area.root)
  assert.equal(areaRes.status, 200)
  assert.deepEqual(areaRes.payload.view, { rowBy: 'area' }, '/board 200 必须带 view.rowBy')
  assert.equal(Object.hasOwn(areaRes.payload.board, 'view'), false, 'view 不得夹进 board 对象')
  assert.equal(Object.hasOwn(JSON.parse(boardBefore), 'view'), false, 'board.json 不新增 view 字段')
  assert.equal(readFileSync(boardPath, 'utf8'), boardBefore, '/board 读取不得写 board.json')
  assert.equal(readFileSync(area.manifestPath, 'utf8'), manifestBefore, '/board 读取不得改写 manifest')

  // 2) manifest 没有 rowBy → 响应默认 stage，manifest 也不会被补写 rowBy。
  const plain = fixture()
  const plainImported = await importIntoBoard({ root: plain.root, ifRev: 0, actor: 'test' })
  assert.equal(plainImported.ok, true, plainImported.message)
  const plainRes = callBoard(plain.root)
  assert.equal(plainRes.status, 200)
  assert.deepEqual(plainRes.payload.view, { rowBy: 'stage' }, '缺省 rowBy 时 view 必须为 stage')
  assert.equal(readFileSync(plain.manifestPath, 'utf8'), plain.manifestText, '读取不得往清单补写 rowBy')

  // 3) manifest 写了非法 rowBy → 清单无效（notice 可见），view 回退默认 stage，board.json 不被改。
  const bad = fixture({ rowBy: 'column' })
  mkdirSync(join(bad.root, '.dsh', 'project-board'), { recursive: true })
  const badBoard = join(bad.root, '.dsh', 'project-board', 'board.json')
  const badBoardText = `${JSON.stringify({
    schemaVersion: 1, rev: 0, project: { root: bad.root }, source: { sha: 'abc123', docs: [] }, items: [], groups: []
  }, null, 2)}\n`
  writeFileSync(badBoard, badBoardText)
  const badRes = callBoard(bad.root)
  assert.equal(badRes.status, 200)
  assert.deepEqual(badRes.payload.view, { rowBy: 'stage' }, '非法 rowBy 的清单无效，view 回退默认 stage')
  assert.ok(badRes.payload.notices.some((n) => n.code === 'manifest_invalid'), '非法 rowBy 必须作为清单无效暴露')
  assert.equal(readFileSync(bad.manifestPath, 'utf8'), bad.manifestText, '不得修复/改写非法清单')
  assert.equal(readFileSync(badBoard, 'utf8'), badBoardText)
})

test('DEC-044 docs.files：47 份顶层 Markdown / 5 份登记 / 42 份参考，registered/role/parsed 正确且只读', () => {
  const ISSUES = `# 剩余问题

| ID | 限制 | 严重度 | 证据 |
| :--- | :--- | :--- | :--- |
| R-01 | 限制一 | 高 | e1 |
`
  const NEXT = `# 下一步

| # | 事项 | 工作量 |
| :--- | :--- | :--- |
| N1 | 做一件事 | S |
`
  const DECISIONS = `# 待裁决台账

- <a id="open-13"></a>**OPEN-13 多帧 MJPG sample 处理（待用户裁决）**：待用户裁决。
- <a id="open-04"></a>**OPEN-04 已裁**：历史项。
`
  const root = mkdtempSync(join(tmpdir(), 'diag-files47-'))
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  const registeredDocs = [
    ['01_入口_项目状态看板.md', STATUS, 'status', 3],
    [WBS_DOC, WBS, 'wbs', 3],
    ['04_入口_待裁决台账.md', DECISIONS, 'decisions', 1],
    ['15_功能_剩余问题.md', ISSUES, 'issues', 1],
    ['17_功能_下一步工作清单.md', NEXT, 'next', 1]
  ]
  for (const [name, text] of registeredDocs) writeFileSync(join(docs, name), text)
  for (let i = 1; i <= 42; i += 1) {
    writeFileSync(join(docs, `ref-${String(i).padStart(2, '0')}.md`), `# 参考 ${i}\n\n只有叙述，不参与派生。\n`)
  }
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  const manifestPath = join(root, '.dsh', 'project-board', 'manifest.json')
  const manifestText = `${JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'docs',
    tables: registeredDocs.map(([file, , role]) => ({ role, file }))
  }, null, 2)}\n`
  writeFileSync(manifestPath, manifestText)

  const diag = buildBoardDiagnostics(root)
  assert.equal(diag.docs.discovered, 47)
  assert.equal(diag.docs.registered, 5)
  assert.equal(diag.docs.files.length, 47, '每个顶层 Markdown 一项')
  assert.equal(diag.docs.files.filter((f) => f.registered).length, 5)
  assert.equal(diag.docs.files.filter((f) => !f.registered).length, 42)

  for (const [name, , role, parsed] of registeredDocs) {
    assert.deepEqual(
      diag.docs.files.find((f) => f.path === `docs/${name}`),
      { path: `docs/${name}`, registered: true, role, parsed },
      `${name} 的 registered/role/parsed`
    )
  }
  for (const file of diag.docs.files.filter((f) => !f.registered)) {
    assert.equal(file.role, null, '未登记文件 role 必须为 null')
    assert.equal(file.parsed, 0, '未登记文件不派生卡片')
    assert.equal(file.registered, false)
  }
  for (const file of diag.docs.files) {
    assert.equal(file.path.includes('\\'), false, 'path 必须为 posix')
    assert.equal(file.path.startsWith('docs/'), true, 'path 与 anchor.doc 同口径（相对项目根）')
  }
  assert.deepEqual(
    diag.docs.files.map((f) => f.path),
    [...diag.docs.files.map((f) => f.path)].sort(),
    'files 顺序确定（按路径排序）'
  )

  const warnings = diag.warnings.join('\n')
  assert.match(warnings, /47 份[^\n]*5 份[^\n]*未登记 42 份/, '覆盖告警仍兼容 discovered/registered')
  assert.equal(/decisions[^\n]*0 条/.test(warnings), false, 'bullet 已解析为 decision 卡，零行告警消失')
  assert.equal(readFileSync(manifestPath, 'utf8'), manifestText, '诊断只读，不改 manifest')
  assert.equal(existsSync(join(root, '.dsh', 'project-board', 'board.json')), false, '诊断不写 board.json')
})

test('诊断失败优雅降级：docs 缺失 / manifest 损坏时 /board 仍 200，返回空诊断与 warnings', () => {
  const callBoard = (root) => {
    const res = { status: 0, body: '', writeHead(status) { this.status = status }, end(body) { this.body = body } }
    boardRouteHandler({ url: `/project-board/board?root=${encodeURIComponent(root)}` }, res)
    return { status: res.status, payload: JSON.parse(res.body) }
  }
  const boardJson = (root) => `${JSON.stringify({
    schemaVersion: 1,
    rev: 0,
    project: { root },
    source: { sha: 'abc123', docs: [] },
    items: [],
    groups: []
  }, null, 2)}\n`

  // 1) board 在但 docs 目录缺失：原有读取仍 200，drift 给出 no_docs，诊断降级为空形状 + 原因。
  const noDocs = mkdtempSync(join(tmpdir(), 'diag-nodocs-'))
  mkdirSync(join(noDocs, '.dsh', 'project-board'), { recursive: true })
  const noDocsBoard = join(noDocs, '.dsh', 'project-board', 'board.json')
  writeFileSync(noDocsBoard, boardJson(noDocs))
  const first = callBoard(noDocs)
  assert.equal(first.status, 200)
  assert.equal(first.payload.ok, true)
  assert.equal(first.payload.drift.checked, false)
  assert.equal(first.payload.drift.code, 'no_docs')
  assert.deepEqual(first.payload.diagnostics.docs, { discovered: 0, registered: 0, files: [] })
  assert.deepEqual(first.payload.diagnostics.mapping, {
    present: false, keys: [], zeroHitKeys: [], invalidTargetKeys: [], mapped: 0, unmapped: 0, total: 0
  })
  assert.deepEqual(first.payload.diagnostics.skippedTables, [])
  assert.ok(first.payload.diagnostics.warnings.some((w) => w.includes('诊断不可用')), '降级要说明原因')
  assert.equal(readFileSync(noDocsBoard, 'utf8'), boardJson(noDocs))

  // 2) manifest 损坏：不抛错，drift 报 manifest_invalid，诊断同样降级且不改坏清单。
  const badManifest = mkdtempSync(join(tmpdir(), 'diag-badmanifest-'))
  mkdirSync(join(badManifest, '.dsh', 'project-board'), { recursive: true })
  const manifestPath = join(badManifest, '.dsh', 'project-board', 'manifest.json')
  writeFileSync(manifestPath, '{ 这不是 JSON')
  const badBoard = join(badManifest, '.dsh', 'project-board', 'board.json')
  writeFileSync(badBoard, boardJson(badManifest))
  const second = callBoard(badManifest)
  assert.equal(second.status, 200)
  assert.equal(second.payload.ok, true)
  assert.equal(second.payload.drift.checked, false)
  assert.equal(second.payload.drift.code, 'manifest_invalid')
  assert.ok(Array.isArray(second.payload.diagnostics.warnings))
  assert.ok(second.payload.diagnostics.warnings.some((w) => w.includes('诊断不可用')))
  assert.equal(second.payload.diagnostics.mapping.total, 0)
  assert.equal(readFileSync(manifestPath, 'utf8'), '{ 这不是 JSON', '诊断不得修复/改写损坏清单')
  assert.equal(readFileSync(badBoard, 'utf8'), boardJson(badManifest))
})
