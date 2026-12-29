import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { buildBoard, buildBoardDiagnostics, mergeOverlay, sameBody, splitRow, tableRole, statusOf, roleOf } from '../scripts/import-board.mjs'

const SCRIPT = fileURLToPath(new URL('../scripts/import-board.mjs', import.meta.url))

const STATUS_DOC = `# 状态

| 阶段 | 名称 | 状态 | 交付物 | 关键说明 |
| :--- | :--- | :--- | :--- | :--- |
| **1** | 调研 | ✅ | — | 完成 |
| 🛑 **门禁 1** | 需求定稿 | ✅ 通过 | — | 通过 |
| **2** | PRD | 🟡 部分就绪 | — | 进行 |
`

const WBS_DOC = `# WBS

| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| FE-01 | 壳 | 四区并列 | \`[a\\|b]\` 各一 | e2e/x.spec.ts | ✅ |
| BE-01 | 项目 | 建项目 | 返回 200 | tests/y.test.ts | 🟡 |
| BE-02 | 项目 | 删项目 | 404 | tests/z.test.ts | ❌ |
`

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'board-'))
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(join(docs, '01_入口_项目状态看板.md'), STATUS_DOC)
  writeFileSync(join(docs, '31_验收_WBS拆解明细.md'), WBS_DOC)
  return root
}

// 稀疏 WBS：只有 3 列，buildBoard 的 c[3]/c[4] 会是 undefined（历史缺陷触发点）。
const SPARSE_WBS = `# WBS
| ID | 验收标准（可失败） | 状态 |
| :--- | :--- | :--- |
| FE-01 | 断言一 | ❌ |
| FE-02 | 断言二 | ✅ |
`

// 真实 4 列表：表头带 criteria/evidence，但 c[4] 仍是 undefined。
const FOUR_COL_WBS = `# WBS
| ID | 验收标准（可失败） | 证据 | 状态 |
| :--- | :--- | :--- | :--- |
| FE-01 | 断言一 | e2e/a.spec.ts | ❌ |
| FE-02 | 断言二 | e2e/b.spec.ts | ✅ |
`

function wbsOnlyFixture(text, prefix) {
  const root = mkdtempSync(join(tmpdir(), prefix))
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(join(docs, '31_验收_WBS拆解明细.md'), text)
  return root
}

test('splitRow 不把转义管道当分隔符', () => {
  const cells = splitRow('| A | `[a\\|b]` 各一 | ✅ |')
  assert.equal(cells.length, 3)
  assert.equal(cells[1], '`[a|b]` 各一')
})

test('表头签名识别四类表', () => {
  assert.equal(tableRole(['阶段', '名称', '状态', '交付物', '关键说明']), 'stage')
  assert.equal(tableRole(['ID', '区域', '功能点', '验收标准（可失败）', '证据', '状态']), 'wbs')
  assert.equal(tableRole(['ID', '限制', '影响', '严重度', '证据']), 'issue')
  assert.equal(tableRole(['#', '项', '为什么需要人', '关联']), 'decision')
  assert.equal(tableRole(['文档', '性质', '一句话']), null)
})

test('状态与文件名映射', () => {
  assert.equal(statusOf('✅ 通过'), 'done')
  assert.equal(statusOf('🟡 部分就绪'), 'partial')
  assert.equal(statusOf('❌ 未实现'), 'missing')
  assert.equal(statusOf('⏸️ 屏蔽'), 'hold')
  assert.equal(roleOf('01_入口_项目状态看板.md'), 'status')
  assert.equal(roleOf('41_历史_交付日志.md'), null)
})

test('派生结果确定：同一输入两次相同', () => {
  const root = fixture()
  const a = buildBoard(root)
  const b = buildBoard(root)
  assert.equal(a.body.items.length, 6)
  assert.equal(sameBody(a.body, b.body), true)
  assert.deepEqual(a.body.groups.map((g) => `${g.id}:${g.done}/${g.total}`), ['BE:0/2', 'FE:1/1'])
})

test('overlay 保留、卡消失则丢弃', () => {
  const root = fixture()
  const body = buildBoard(root).body
  const prev = { items: [{ id: 'FE-01', overlay: { lane: 'doing', order: 2 } }, { id: 'GONE-1', overlay: { lane: 'todo' } }] }
  const merged = mergeOverlay(body, prev)
  const fe = merged.body.items.find((i) => i.id === 'FE-01')
  assert.deepEqual(fe.overlay, { lane: 'doing', order: 2 })
  assert.equal(merged.dropped.length, 1)
})

test('no-op 与 --check：内容未变不写盘，改动后 exit 1', () => {
  const root = fixture()
  const out = join(root, '.dsh', 'project-board', 'board.json')
  const first = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out], { encoding: 'utf8' })
  assert.equal(first.status, 0, first.stderr)
  const rev1 = JSON.parse(readFileSync(out, 'utf8')).rev
  assert.equal(rev1, 1)

  const second = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out], { encoding: 'utf8' })
  assert.equal(second.status, 0, second.stderr)
  assert.match(second.stdout, /no-op/)
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).rev, rev1, 'no-op 不得递增 rev')

  const checkOk = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out, '--check'], { encoding: 'utf8' })
  assert.equal(checkOk.status, 0, checkOk.stderr)

  writeFileSync(join(root, 'docs', '31_验收_WBS拆解明细.md'), WBS_DOC.replace('| ❌ |', '| ✅ |'))
  const checkDrift = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out, '--check'], { encoding: 'utf8' })
  assert.equal(checkDrift.status, 1)
  assert.match(checkDrift.stderr, /发现漂移/)
})

test('sameBody 按 JSON 写盘口径：带 undefined 键与 JSON round-trip 等价', () => {
  const sparse = {
    items: [{ id: 'FE-01', kind: 'wbs', derived: { status: 'unknown', criteria: undefined, evidence: undefined } }]
  }
  assert.equal(sameBody(sparse, JSON.parse(JSON.stringify(sparse))), true, '对象上的 undefined 键必须按写盘 JSON 忽略')
  assert.equal(
    sameBody(
      { items: [{ id: 'A', derived: { criteria: undefined } }] },
      { items: [{ id: 'A', derived: {} }] }
    ),
    true
  )
  assert.equal(
    sameBody(
      { items: [{ id: 'A', derived: { criteria: 'x' } }] },
      { items: [{ id: 'A', derived: {} }] }
    ),
    false,
    '真实内容差异仍必须判定不等'
  )
})

test('稀疏 WBS（3 列）导入两次 no-op：rev 与 journal 都不增长', () => {
  const root = wbsOnlyFixture(SPARSE_WBS, 'board-sparse-')
  const out = join(root, '.dsh', 'project-board', 'board.json')

  const first = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out], { encoding: 'utf8' })
  assert.equal(first.status, 0, first.stderr)
  const rev1 = JSON.parse(readFileSync(out, 'utf8'))
  assert.equal(rev1.rev, 1)
  const journalLen = rev1.journal.length
  assert.equal(journalLen, 1)

  const second = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out], { encoding: 'utf8' })
  assert.equal(second.status, 0, second.stderr)
  assert.match(second.stdout, /no-op/, 'undefined 字段不得让第二次导入误判为变更')
  const rev2 = JSON.parse(readFileSync(out, 'utf8'))
  assert.equal(rev2.rev, 1, 'no-op 不得递增 rev')
  assert.equal(rev2.journal.length, journalLen, 'no-op 不得追加 journal')
})

test('稀疏 WBS：首次导入 --check exit 0，改状态后 exit 1（真漂移仍能检出）', () => {
  const root = wbsOnlyFixture(SPARSE_WBS, 'board-sparse-check-')
  const out = join(root, '.dsh', 'project-board', 'board.json')
  const first = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out], { encoding: 'utf8' })
  assert.equal(first.status, 0, first.stderr)

  const checkOk = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out, '--check'], { encoding: 'utf8' })
  assert.equal(checkOk.status, 0, checkOk.stderr || checkOk.stdout)

  writeFileSync(join(root, 'docs', '31_验收_WBS拆解明细.md'), SPARSE_WBS.replace('| ❌ |', '| ✅ |'))
  const checkDrift = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out, '--check'], { encoding: 'utf8' })
  assert.equal(checkDrift.status, 1, '改 docs 后必须仍报漂移')
  assert.match(checkDrift.stderr, /发现漂移/)
})

test('真实 4 列表（带 criteria/evidence）导入两次也 no-op', () => {
  const root = wbsOnlyFixture(FOUR_COL_WBS, 'board-four-col-')
  const out = join(root, '.dsh', 'project-board', 'board.json')

  const first = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out], { encoding: 'utf8' })
  assert.equal(first.status, 0, first.stderr)
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).rev, 1)

  const second = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out], { encoding: 'utf8' })
  assert.equal(second.status, 0, second.stderr)
  assert.match(second.stdout, /no-op/)
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).rev, 1)
})

const DECISIONS_DOC = '04_入口_待裁决台账.md'

/** 只有 decisions 一份台账（bullet 文本，无表格）的夹具。 */
function decisionsOnlyFixture(text, prefix = 'board-decisions-') {
  const root = mkdtempSync(join(tmpdir(), prefix))
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(join(docs, DECISIONS_DOC), text)
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'docs',
    tables: [{ role: 'decisions', file: DECISIONS_DOC }]
  }))
  return root
}

test('DEC-044 04 bullet：未决项生成 1 张 decision 卡，已裁/已关闭/转作门禁/已实施/已签认不生成', () => {
  const text = `# 待裁决台账

## 1. 已关闭 / 已转门禁

- <a id="open-04"></a>**OPEN-04 已裁**：先冻结离线安全底线。
- <a id="open-05"></a>**OPEN-05 已关闭**：历史记录。
- <a id="open-03"></a>**OPEN-03 转作门禁条件，不外聘法务**：GPL 边界等四项不再列 A 类待裁。
- <a id="open-06"></a>**OPEN-06 已实施**：已落地。
- <a id="open-07"></a>**OPEN-07 已签认**：已签认。

## 2. 未决

- <a id="open-13"></a>**OPEN-13 多帧 MJPG sample 处理（待用户裁决）**：真实设备偶发同一 sample 含两个完整 JPEG，必须由用户裁决。
  - **方案 A**：识别并排队两个 JPEG。
  - **方案 B**：可计数协议错误 + 受控重开。
`
  const root = decisionsOnlyFixture(text)
  const built = buildBoard(root)
  const decisions = built.body.items.filter((i) => i.kind === 'decision' || i.kind === 'task')

  assert.equal(decisions.length, 1, '仅未决 bullet 生成卡；已裁/已关闭/转作门禁/已实施/已签认一律不生成')
  const card = decisions[0]
  assert.equal(card.id, 'OPEN-13')
  assert.equal(card.kind, 'decision')
  assert.equal(card.title, 'OPEN-13 多帧 MJPG sample 处理', '标题用 OPEN 编号 + 标题，不带状态括注')
  assert.equal(card.derived.status, 'unknown')
  assert.equal(card.derived.lane, 'decision')
  assert.equal(card.anchor.doc, `docs/${DECISIONS_DOC}`)
  assert.equal(card.anchor.line, text.split(/\r?\n/).findIndex((l) => l.includes('open-13')) + 1)
  assert.equal(card.anchor.sha, built.docs.find((d) => d.path === `docs/${DECISIONS_DOC}`).sha)

  for (const closed of ['OPEN-04', 'OPEN-05', 'OPEN-03', 'OPEN-06', 'OPEN-07']) {
    assert.equal(built.body.items.some((i) => i.id === closed), false, `${closed} 已关闭，不得生成卡`)
  }

  // DEC-044：已解析出 decision 卡后，manifest 绑定 decisions 的零行告警必须消失。
  const diag = buildBoardDiagnostics(root)
  assert.equal(diag.warnings.some((w) => /decisions/.test(w) && /0 条/.test(w)), false, '不应再报 decisions 解析出 0 条')
  const file = diag.docs.files.find((f) => f.path === `docs/${DECISIONS_DOC}`)
  assert.deepEqual(file, { path: `docs/${DECISIONS_DOC}`, registered: true, role: 'decisions', parsed: 1 })
})

test('DEC-044 bullet：待裁/未决/暂缓也收；子级 bullet 不解析；同时含已关闭语义的不生成', () => {
  const text = `# 待裁决台账

- <a id="open-14"></a>**OPEN-14 待裁事项**：需要用户拍板。
- <a id="open-15"></a>**OPEN-15 仍未决**：说明。
- <a id="open-16"></a>**OPEN-16 暂缓事项**：先放一放。
- <a id="open-17"></a>**OPEN-17 混合项（待裁）**：曾已实施，仅保留历史。
  - <a id="open-18"></a>**OPEN-18 子项未决**：不是顶层 bullet，不解析。
`
  const built = buildBoard(decisionsOnlyFixture(text, 'board-decisions-synonyms-'))
  const ids = built.body.items.map((i) => i.id).sort()
  assert.deepEqual(ids, ['OPEN-14', 'OPEN-15', 'OPEN-16'])
  for (const item of built.body.items) {
    assert.equal(item.kind, 'decision')
    assert.equal(item.derived.status, 'unknown')
    assert.equal(item.derived.lane, 'decision')
  }
})

test('DEC-044 有表格 decisions 时不重复解析 bullet', () => {
  const text = `# 待裁决台账

| # | 项 | 为什么需要人 | 关联 |
| :--- | :--- | :--- | :--- |
| A1 | 表格里的待裁决项 | 需要人拍板 | §1 |

- <a id="open-13"></a>**OPEN-13 多帧 MJPG sample 处理（待用户裁决）**：不应再生成第二张卡。
`
  const built = buildBoard(decisionsOnlyFixture(text, 'board-decisions-table-'))
  const cards = built.body.items.filter((i) => i.kind === 'decision' || i.kind === 'task')
  assert.equal(cards.length, 1, '表格已生成 decision 卡时不得重复解析 bullet')
  assert.equal(cards[0].id, 'A1')
  assert.equal(cards[0].kind, 'decision')
  assert.equal(cards.some((c) => c.id === 'OPEN-13'), false)
})

const SCHEMA = fileURLToPath(new URL('../schema/board.schema.json', import.meta.url))

test('清单 stageMap：前缀命中才写 stage，未命中不猜', () => {
  const root = fixture()
  // 目标必须是现存的 stage/gate 节点（DEC-042）：给本用例夹具补上 STAGE-4 / STAGE-5 两个阶段行。
  writeFileSync(
    join(root, 'docs', '01_入口_项目状态看板.md'),
    STATUS_DOC.replace(
      '| **2** | PRD | 🟡 部分就绪 | — | 进行 |\n',
      '| **2** | PRD | 🟡 部分就绪 | — | 进行 |\n| **4** | 验证 | ❌ | — | 未开始 |\n| **5** | 交付 | ❌ | — | 未开始 |\n'
    )
  )
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'docs',
    tables: [
      { role: 'status', file: '01_入口_项目状态看板.md' },
      { role: 'wbs', file: '31_验收_WBS拆解明细.md' }
    ],
    stageMap: { FE: 'STAGE-5', 'BE-01': 'STAGE-4' }
  }))
  const body = buildBoard(root).body
  const fe = body.items.find((i) => i.id === 'FE-01')
  const be1 = body.items.find((i) => i.id === 'BE-01')
  const be2 = body.items.find((i) => i.id === 'BE-02')
  assert.equal(fe.derived.stage, 'STAGE-5', '前缀命中')
  assert.equal(be1.derived.stage, 'STAGE-4', '完整 id 优先')
  assert.equal(be2.derived.stage, undefined, '未命中不得编造阶段')
})

test('派生结果符合冻结契约 schemaVersion 1', () => {
  const root = fixture()
  const out = join(root, '.dsh', 'project-board', 'board.json')
  const run = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  const body = JSON.parse(readFileSync(out, 'utf8'))
  const schema = JSON.parse(readFileSync(SCHEMA, 'utf8'))

  for (const key of schema.required) assert.ok(key in body, `缺少顶层字段 ${key}`)
  assert.equal(body.schemaVersion, schema.properties.schemaVersion.const)

  const itemProps = schema.properties.items.items
  const allowedKind = itemProps.properties.kind.enum
  const derivedProps = itemProps.properties.derived
  const allowedStatus = derivedProps.properties.status.enum
  const allowedLane = derivedProps.properties.lane.enum

  for (const item of body.items) {
    for (const key of itemProps.required) assert.ok(item[key] !== undefined, `${item.id} 缺少 ${key}`)
    assert.ok(allowedKind.includes(item.kind), `${item.id} kind 越界：${item.kind}`)
    assert.ok(allowedStatus.includes(item.derived.status), `${item.id} status 越界：${item.derived.status}`)
    assert.ok(allowedLane.includes(item.derived.lane), `${item.id} lane 越界：${item.derived.lane}`)
    assert.equal(typeof item.anchor.line, 'number')
    assert.ok(item.anchor.line >= 1, `${item.id} 锚点行号非法`)
  }

  for (const g of body.groups) {
    assert.equal(typeof g.total, 'number')
    assert.ok(g.done <= g.total, `${g.id} done 超过 total`)
  }
})
