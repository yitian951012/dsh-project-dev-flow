import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { validateManifest } from '../scripts/import-board.mjs'

const IMPORT = fileURLToPath(new URL('../scripts/import-board.mjs', import.meta.url))
const ADAPT = fileURLToPath(new URL('../scripts/adapt-project.mjs', import.meta.url))

// 文件名故意不匹配框架命名：靠表头签名识别，再由清单钉死角色。
const STATUS = `# 状态

| 阶段 | 名称 | 状态 | 交付物 | 关键说明 |
| :--- | :--- | :--- | :--- | :--- |
| **1** | 调研 | ✅ | - | 完成 |
| **2** | PRD | 🟡 | - | 进行 |
`
const TASKS = `# 任务

| ID | 区域 | 功能点 | 验收标准（可失败） | 证据 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| FE-01 | 壳 | 四区并列 | 断言一 | e2e/a.spec.ts | ✅ |
| FE-02 | 壳 | 次栏互斥 | 断言二 | e2e/b.spec.ts | 🟡 |
`

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'adapt-'))
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(join(docs, 'STATUS.md'), STATUS)
  writeFileSync(join(docs, 'TASKS.md'), TASKS)
  return root
}

test('适配脚本：识别非框架命名的表，缺角色时退出 1 并写出清单', () => {
  const root = fixture()
  const run = spawnSync(process.execPath, [ADAPT, '--root', root, '--write'], { encoding: 'utf8' })
  assert.equal(run.status, 1, '只找到 2 个角色，应报缺口')
  assert.match(run.stdout, /status@L/, '要打印识别到的角色与行号')
  assert.match(run.stdout, /缺 3 个角色/)

  const manifestPath = join(root, '.dsh', 'project-board', 'manifest.json')
  assert.equal(existsSync(manifestPath), true, '--write 必须落清单')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.equal(manifest.schemaVersion, 1)
  assert.equal(manifest.docsRoot, 'docs')
  assert.deepEqual(manifest.tables.map((t) => t.role).sort(), ['status', 'wbs'])
  assert.deepEqual(manifest.tables.map((t) => t.file).sort(), ['STATUS.md', 'TASKS.md'])
  assert.equal(Object.hasOwn(manifest, 'stageMap'), false, 'A/B 无真实命中、FE 目标 STAGE-3 不存在：不得写入死默认键')
})

test('清单生效：导入器按清单钉角色，文件名不匹配也能派生卡片', () => {
  const root = fixture()
  spawnSync(process.execPath, [ADAPT, '--root', root, '--write'], { encoding: 'utf8' })
  const run = spawnSync(process.execPath, [IMPORT, '--root', root], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)

  const board = JSON.parse(readFileSync(join(root, '.dsh', 'project-board', 'board.json'), 'utf8'))
  assert.ok(board.items.length >= 4, `应派生出阶段与 WBS 卡片，实际 ${board.items.length}`)
  assert.ok(board.items.some((i) => i.id === 'STAGE-1' && i.kind === 'stage'))
  assert.ok(board.items.some((i) => i.id === 'FE-01' && i.derived.status === 'done'))
  assert.deepEqual(board.groups.map((g) => g.id), ['FE'])
})

test('清单角色与表头不符时不乱解析：跳过并计数', () => {
  const root = fixture()
  // 把 STATUS.md 钉成 wbs：表头是阶段表，必须被拒绝
  mkdirSync(join(root, '.dsh', 'project-board'), { recursive: true })
  writeFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    docsRoot: 'docs',
    tables: [{ role: 'wbs', file: 'STATUS.md' }]
  }))
  const built = spawnSync(process.execPath, [IMPORT, '--root', root], { encoding: 'utf8' })
  assert.equal(built.status, 0, built.stderr)
  const board = JSON.parse(readFileSync(join(root, '.dsh', 'project-board', 'board.json'), 'utf8'))
  assert.equal(board.items.length, 0, '不匹配的表不得产出卡片')
  assert.ok(built.stdout.includes('跳过') || built.stdout.includes('认不出'), '要给出跳过诊断')
})

test('DEC-043 manifest.rowBy：缺省允许，合法值 stage/area 通过，未知值报错', () => {
  // 缺省：不写 rowBy 是合法的（默认 stage 由使用方决定，不落盘）。
  assert.deepEqual(validateManifest({ schemaVersion: 1 }), { ok: true, error: null })
  // 合法值
  for (const rowBy of ['stage', 'area']) {
    assert.deepEqual(validateManifest({ schemaVersion: 1, rowBy }), { ok: true, error: null }, `rowBy=${rowBy} 应合法`)
    assert.equal(validateManifest({ schemaVersion: 1, rowBy, tables: [{ role: 'status', file: 'STATUS.md' }] }).ok, true)
  }
  // 未知值 / 错类型一律报错，并给出可读原因（不静默回退）
  for (const rowBy of ['column', 'STAGE', 'AREA', '', ' area', null, 1, true, {}, [], ['area']]) {
    const checked = validateManifest({ schemaVersion: 1, rowBy })
    assert.equal(checked.ok, false, `rowBy=${JSON.stringify(rowBy)} 必须报错`)
    assert.match(checked.error, /rowBy/, '错误信息要指明是 rowBy')
  }
  // schemaVersion 仍为 1：不因新增可选键升版
  assert.equal(validateManifest({ schemaVersion: 2, rowBy: 'area' }).ok, false)
})

test('DEC-043 适配脚本：--write 原样保留已有 rowBy，--rebind 也不丢；原本没有则不写', () => {
  const root = fixture()
  const manifestDir = join(root, '.dsh', 'project-board')
  mkdirSync(manifestDir, { recursive: true })
  const manifestPath = join(manifestDir, 'manifest.json')
  const original = {
    schemaVersion: 1,
    docsRoot: 'docs',
    boardPath: '.dsh/project-board/board.json',
    rowBy: 'area',
    tables: [
      { role: 'status', file: 'STATUS.md' },
      { role: 'wbs', file: 'TASKS.md' }
    ]
  }
  writeFileSync(manifestPath, `${JSON.stringify(original, null, 2)}\n`)

  // --write（不重绑）：rowBy 原样保留
  const write = spawnSync(process.execPath, [ADAPT, '--root', root, '--write'], { encoding: 'utf8' })
  assert.equal(write.status, 1, '只有 2 个角色，仍按角色缺口退出 1')
  const afterWrite = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.equal(afterWrite.rowBy, 'area', '--write 必须原样保留 manifest.rowBy')
  assert.equal(afterWrite.schemaVersion, 1, 'schemaVersion 仍为 1')
  assert.deepEqual(afterWrite.tables, original.tables)

  // --rebind：重写 tables 也不丢 rowBy
  const rebind = spawnSync(process.execPath, [ADAPT, '--root', root, '--write', '--rebind'], { encoding: 'utf8' })
  assert.equal(rebind.status, 1)
  const afterRebind = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.equal(afterRebind.rowBy, 'area', '--rebind 不得丢 manifest.rowBy')
  assert.deepEqual(afterRebind.tables.map((t) => t.role).sort(), ['status', 'wbs'])

  // 原本没有 rowBy：--write 后也不凭空写入
  const plainRoot = fixture()
  const plainRun = spawnSync(process.execPath, [ADAPT, '--root', plainRoot, '--write'], { encoding: 'utf8' })
  assert.equal(plainRun.status, 1)
  const plainManifest = JSON.parse(readFileSync(join(plainRoot, '.dsh', 'project-board', 'manifest.json'), 'utf8'))
  assert.equal(Object.hasOwn(plainManifest, 'rowBy'), false, '原清单没有 rowBy 时 --write 不得写入该键')
})

test('适配脚本：坏清单保留 invalid 状态，--write 不得覆盖', () => {
  const root = fixture()
  const manifestDir = join(root, '.dsh', 'project-board')
  mkdirSync(manifestDir, { recursive: true })
  const broken = '{ 这不是 JSON'
  const manifestPath = join(manifestDir, 'manifest.json')
  writeFileSync(manifestPath, broken)

  const run = spawnSync(process.execPath, [ADAPT, '--root', root, '--write'], { encoding: 'utf8' })
  assert.equal(run.status, 1, '坏清单存在时 --write 必须拒绝')
  assert.match(run.stderr, /不会覆盖坏清单/)
  assert.equal(readFileSync(manifestPath, 'utf8'), broken, '坏清单必须原样保留')
})

test('适配脚本：单行台账也算角色（脚手架刚生出来的 1 条记录不能被判缺失）', () => {
  const root = fixture()
  const docs = join(root, 'docs')
  // 与 scaffold-docs.mjs 同构：每张台账只有一条占位记录
  writeFileSync(join(docs, 'DECISIONS.md'), `# 待裁决

| # | 项 | 为什么需要人 | 关联 |
| :--- | :--- | :--- | :--- |
| A1 | 选技术栈 | 影响维护成本 | — |
`)
  writeFileSync(join(docs, 'ISSUES.md'), `# 剩余问题

| ID | 限制 | 用户侧影响 | 严重度 | 证据 |
| :--- | :--- | :--- | :--- | :--- |
| P-1 | 无持久化 | 刷新丢历史 | 🟡 | 待补 |
`)
  writeFileSync(join(docs, 'NEXT.md'), `# 下一步

| # | 事项 | 工作量 | 验收 |
| :--- | :--- | :--- | :--- |
| N1 | 接入导入 | 0.5 天 | board 可导出 |
`)

  const run = spawnSync(process.execPath, [ADAPT, '--root', root], { encoding: 'utf8' })
  assert.equal(run.status, 0, `五个角色都该被认出，实际退出 ${run.status}\n${run.stdout}\n${run.stderr}`)
  assert.match(run.stdout, /decisions@L/, '单行待裁决表必须计入 decisions 角色')
  assert.match(run.stdout, /issues@L/, '单行剩余问题表必须计入 issues 角色')
  assert.match(run.stdout, /next@L/, '单行下一步清单必须计入 next 角色')
})

test('适配脚本：默认 stageMap 只写入有真实命中且目标存在的键（部分命中不补零命中键）', () => {
  const root = fixture()
  // 阶段 1/2/3 都存在：A/B 目标有效但没有任何 A-/B- 记录，FE 只命中 FE-01/FE-02。
  writeFileSync(join(root, 'docs', 'STATUS.md'), `# 状态

| 阶段 | 名称 | 状态 | 交付物 | 关键说明 |
| :--- | :--- | :--- | :--- | :--- |
| **1** | 调研 | ✅ | - | 完成 |
| **2** | PRD | 🟡 | - | 进行 |
| **3** | 实现 | ❌ | - | 未开始 |
`)
  const run = spawnSync(process.execPath, [ADAPT, '--root', root, '--write'], { encoding: 'utf8' })
  assert.equal(run.status, 1, '只有 2 个角色，仍按角色缺口退出 1')
  const manifest = JSON.parse(readFileSync(join(root, '.dsh', 'project-board', 'manifest.json'), 'utf8'))
  assert.deepEqual(manifest.stageMap, { FE: 'STAGE-3' }, '只写 FE：BE/CONN 无记录，A/B 零命中，P 目标 STAGE-4 不存在')
  assert.match(run.stdout, /仅写入有真实命中且目标存在的键/, '写清单时要说明默认映射来自真实命中')

  const imported = spawnSync(process.execPath, [IMPORT, '--root', root], { encoding: 'utf8' })
  assert.equal(imported.status, 0, imported.stderr)
  const board = JSON.parse(readFileSync(join(root, '.dsh', 'project-board', 'board.json'), 'utf8'))
  assert.equal(board.items.find((i) => i.id === 'FE-01').derived.stage, 'STAGE-3')
})

test('适配脚本：已有清单的零命中 stageMap 必须明确告警，且只读运行不改清单', async () => {
  const { scaffoldDocs } = await import('../scripts/scaffold-docs.mjs')
  const root = mkdtempSync(join(tmpdir(), 'adapt-dead-'))
  scaffoldDocs(root, { write: true })
  const manifestPath = join(root, '.dsh', 'project-board', 'manifest.json')
  const before = readFileSync(manifestPath, 'utf8')
  assert.ok(JSON.parse(before).stageMap.A, '脚手架夹具应自带 A/B 零命中键')

  const run = spawnSync(process.execPath, [ADAPT, '--root', root], { encoding: 'utf8' })
  assert.equal(run.status, 0, `五个角色齐全应退出 0\n${run.stdout}\n${run.stderr}`)
  const output = `${run.stdout}\n${run.stderr}`
  assert.match(output, /零命中/, '零命中 stageMap 不能静默健康')
  assert.match(output, /零命中键：A、B|零命中键：B、A/, '要报出具体零命中键')
  assert.match(output, /文档覆盖：登记 5\/5/, '要给出 discovered/registered 覆盖')
  assert.equal(readFileSync(manifestPath, 'utf8'), before, '只读适配不得改写已有清单')
})

test('适配脚本：--write 保留已有显式 stageMap（含零命中键）并告警，不自动删改项目配置', async () => {
  const { scaffoldDocs } = await import('../scripts/scaffold-docs.mjs')
  const root = mkdtempSync(join(tmpdir(), 'adapt-keep-dead-'))
  scaffoldDocs(root, { write: true })
  const manifestPath = join(root, '.dsh', 'project-board', 'manifest.json')
  const before = JSON.parse(readFileSync(manifestPath, 'utf8'))

  const run = spawnSync(process.execPath, [ADAPT, '--root', root, '--write'], { encoding: 'utf8' })
  assert.equal(run.status, 0, `五个角色齐全应退出 0\n${run.stdout}\n${run.stderr}`)
  assert.match(`${run.stdout}\n${run.stderr}`, /零命中/)
  const after = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.deepEqual(after.stageMap, before.stageMap, '显式 stageMap 不因零命中被自动删除/改写')

  // --strict 只收紧退出码：--write 仍然保留已有 stageMap（含零命中键），不自动清理。
  const strictWrite = spawnSync(process.execPath, [ADAPT, '--root', root, '--write', '--strict'], { encoding: 'utf8' })
  assert.equal(strictWrite.status, 1, `--write --strict：零命中键仍在，应退出 1\n${strictWrite.stdout}\n${strictWrite.stderr}`)
  assert.match(`${strictWrite.stdout}\n${strictWrite.stderr}`, /--strict/)
  const afterStrict = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.deepEqual(afterStrict.stageMap, before.stageMap, '--strict --write 也不得自动清理/改写已有 stageMap')
})

test('适配脚本：已有 manifest 的 --write 默认不重绑 tables，只有 --rebind 才重写', () => {
  const root = fixture()
  let run = spawnSync(process.execPath, [ADAPT, '--root', root, '--write'], { encoding: 'utf8' })
  assert.equal(run.status, 1)
  const manifestPath = join(root, '.dsh', 'project-board', 'manifest.json')
  const before = JSON.parse(readFileSync(manifestPath, 'utf8'))
  // 新增一个排序更靠前的 STATUS 表；无 --rebind 时不能把已钉住的来源悄悄换掉。
  writeFileSync(join(root, 'docs', 'ALT.md'), STATUS)
  run = spawnSync(process.execPath, [ADAPT, '--root', root, '--write'], { encoding: 'utf8' })
  assert.equal(run.status, 1)
  const afterDefault = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.deepEqual(afterDefault.tables, before.tables, '默认 --write 保留现有 tables 绑定')
  run = spawnSync(process.execPath, [ADAPT, '--root', root, '--write', '--rebind'], { encoding: 'utf8' })
  assert.equal(run.status, 1)
  const afterRebind = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.equal(afterRebind.tables.find((t) => t.role === 'status').file, 'ALT.md', '显式 --rebind 才按扫描结果重写')
})

test('适配脚本 --strict：角色齐全但 stageMap 有零命中键时退出 1；普通模式仍退出 0，且只读不改清单', async () => {
  const { scaffoldDocs } = await import('../scripts/scaffold-docs.mjs')
  const root = mkdtempSync(join(tmpdir(), 'adapt-strict-dead-'))
  scaffoldDocs(root, { write: true })
  const manifestPath = join(root, '.dsh', 'project-board', 'manifest.json')
  const before = readFileSync(manifestPath, 'utf8')
  assert.ok(JSON.parse(before).stageMap.A, '脚手架夹具应自带 A/B 零命中键')

  const normal = spawnSync(process.execPath, [ADAPT, '--root', root], { encoding: 'utf8' })
  assert.equal(normal.status, 0, `普通模式保持兼容：五个角色齐全退出 0\n${normal.stdout}\n${normal.stderr}`)

  const strict = spawnSync(process.execPath, [ADAPT, '--root', root, '--strict'], { encoding: 'utf8' })
  assert.equal(strict.status, 1, `--strict：零命中键必须非零退出\n${strict.stdout}\n${strict.stderr}`)
  const output = `${strict.stdout}\n${strict.stderr}`
  assert.match(output, /--strict/)
  assert.match(output, /零命中键：(A、B|B、A)/, '要报出具体零命中键')
  assert.equal(readFileSync(manifestPath, 'utf8'), before, '--strict 只读，不得改写清单')
})

test('适配脚本 --strict：角色齐全但 stageMap 有无效目标键时退出 1；普通模式仍退出 0；无效目标不落 derived.stage', async () => {
  const { scaffoldDocs } = await import('../scripts/scaffold-docs.mjs')
  const root = mkdtempSync(join(tmpdir(), 'adapt-strict-invalid-'))
  scaffoldDocs(root, { write: true })
  const manifestPath = join(root, '.dsh', 'project-board', 'manifest.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  // 四个键都有真实命中（无零命中键），但 P→STAGE-99 目标不存在。
  manifest.stageMap = { FE: 'STAGE-3', BE: 'STAGE-3', CONN: 'STAGE-3', P: 'STAGE-99' }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)

  const normal = spawnSync(process.execPath, [ADAPT, '--root', root], { encoding: 'utf8' })
  assert.equal(normal.status, 0, `普通模式保持兼容：只看角色缺口\n${normal.stdout}\n${normal.stderr}`)
  const normalOutput = `${normal.stdout}\n${normal.stderr}`
  assert.match(normalOutput, /无效目标键：P/)
  assert.doesNotMatch(normalOutput, /零命中键：/, '夹具不应有零命中键')

  const strict = spawnSync(process.execPath, [ADAPT, '--root', root, '--strict'], { encoding: 'utf8' })
  assert.equal(strict.status, 1, `--strict：无效目标键必须非零退出\n${strict.stdout}\n${strict.stderr}`)
  const strictOutput = `${strict.stdout}\n${strict.stderr}`
  assert.match(strictOutput, /--strict/)
  assert.match(strictOutput, /无效目标键：P/)
  assert.doesNotMatch(strictOutput, /零命中键：/)

  // 端到端：无效目标不落 board.json 的 derived.stage，有效目标照常写入。
  const imported = spawnSync(process.execPath, [IMPORT, '--root', root], { encoding: 'utf8' })
  assert.equal(imported.status, 0, imported.stderr)
  const board = JSON.parse(readFileSync(join(root, '.dsh', 'project-board', 'board.json'), 'utf8'))
  assert.equal(board.items.find((i) => i.id === 'FE-01').derived.stage, 'STAGE-3')
  assert.equal(Object.hasOwn(board.items.find((i) => i.id === 'P-1').derived, 'stage'), false, 'P→STAGE-99 目标不存在：不得写入 derived.stage')
})

test('适配脚本 --strict：stageMap 全部有命中且目标存在时退出 0；角色有缺口时仍退出 1', async () => {
  const { scaffoldDocs } = await import('../scripts/scaffold-docs.mjs')
  const root = mkdtempSync(join(tmpdir(), 'adapt-strict-clean-'))
  scaffoldDocs(root, { write: true })
  const manifestPath = join(root, '.dsh', 'project-board', 'manifest.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  manifest.stageMap = { FE: 'STAGE-3', BE: 'STAGE-3', CONN: 'STAGE-3', P: 'STAGE-4' }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)

  const clean = spawnSync(process.execPath, [ADAPT, '--root', root, '--strict'], { encoding: 'utf8' })
  assert.equal(clean.status, 0, `无零命中键、无无效目标键应退出 0\n${clean.stdout}\n${clean.stderr}`)

  const gapRoot = fixture()
  const gap = spawnSync(process.execPath, [ADAPT, '--root', gapRoot, '--strict'], { encoding: 'utf8' })
  assert.equal(gap.status, 1, '角色缺口在 --strict 下仍退出 1')
  assert.match(gap.stdout, /缺 3 个角色/)
})

test('适配脚本 --write --rebind：扫描不到任何表时拒绝覆盖现有 tables', async () => {
  const { scaffoldDocs } = await import('../scripts/scaffold-docs.mjs')
  const root = mkdtempSync(join(tmpdir(), 'adapt-rebind-empty-'))
  scaffoldDocs(root, { write: true })
  const manifestPath = join(root, '.dsh', 'project-board', 'manifest.json')
  const before = readFileSync(manifestPath, 'utf8')
  for (const f of readdirSync(join(root, 'docs'))) rmSync(join(root, 'docs', f), { force: true })
  const run = spawnSync(process.execPath, [ADAPT, '--root', root, '--write', '--rebind'], { encoding: 'utf8' })
  assert.equal(run.status, 1, `--rebind 扫描不到表必须拒绝写盘\n${run.stdout}\n${run.stderr}`)
  assert.match(`${run.stdout}\n${run.stderr}`, /拒绝用 --rebind 覆盖现有 tables/)
  assert.equal(readFileSync(manifestPath, 'utf8'), before, '现有 manifest 必须原样保留')
})

test('适配脚本 --strict：docs 缺失导致诊断不可用时必须退出 1，不能按参数错误退出 2', () => {
  const root = mkdtempSync(join(tmpdir(), 'adapt-strict-no-docs-'))
  const run = spawnSync(process.execPath, [ADAPT, '--root', root, '--strict'], { encoding: 'utf8' })
  assert.equal(run.status, 1, `docs 缺失时诊断不可用，--strict 必须退出 1\n${run.stdout}\n${run.stderr}`)
  const output = `${run.stdout}\n${run.stderr}`
  assert.match(output, /文档目录不存在/)
  assert.match(output, /--strict：映射诊断不可用/)
  assert.equal(existsSync(join(root, '.dsh', 'project-board', 'manifest.json')), false, '严格失败不得写盘')
})

test('适配脚本 --strict：诊断不可用（清单无效）必须非零退出，不能假绿', async () => {
  const { scaffoldDocs } = await import('../scripts/scaffold-docs.mjs')
  const root = mkdtempSync(join(tmpdir(), 'adapt-strict-unavailable-'))
  scaffoldDocs(root, { write: true })
  const manifestPath = join(root, '.dsh', 'project-board', 'manifest.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  manifest.rowBy = 'invalid-row-by'
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  const run = spawnSync(process.execPath, [ADAPT, '--root', root, '--strict'], { encoding: 'utf8' })
  assert.equal(run.status, 1, `诊断不可用时 --strict 必须退出 1\n${run.stdout}\n${run.stderr}`)
  assert.match(`${run.stdout}\n${run.stderr}`, /诊断不可用/)
})
