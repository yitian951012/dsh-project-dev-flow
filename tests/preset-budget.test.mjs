/**
 * preset-budget.test.mjs — 3.2.0 的 J1/J2/J3 三项落点的契约测试
 *
 * J1 技能目录自检：`/project-board/health` 必须能证明「包根解析到本包、5 个技能都在」，
 *    这是 preset 里 `!!js … createRequire(baseUrl)` 那条链的独立复核点。
 * J2 工具 guidance：`project_board` 的治理规则挂在 `guidance` 上，只在工具可调用时渲染。
 * J3 预设工具预算：`restrict({ deny })` 的行、导出、清单三处必须一致，否则装了也不生效。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply, createBoardRoutes } from '../index.js'
import * as budget from '../preset-budget.js'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SKILLS = ['project-intake', 'project-dev-flow', 'project-docs', 'project-acceptance', 'project-case-distill']

function fakeRes() {
  return {
    status: 0,
    body: '',
    headers: null,
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(body) { this.body = body }
  }
}

/** 足够跑通 apply 的最小 ctx：工具注册、effect 回收、webServer 注入。 */
function fakeCtx() {
  const state = { tools: [], effects: 0, injected: [], routes: [], restrict: [], warnings: [] }
  const hostCtx = {
    effect(fn) { state.effects++; const off = fn(); return typeof off === 'function' ? off : () => {} },
    webServer: { register(route) { state.routes.push(route); return () => {} } }
  }
  return {
    state,
    logger: { warn(line) { state.warnings.push(String(line)) } },
    effect(fn) { return hostCtx.effect(fn) },
    tools: {
      register(tool) { state.tools.push(tool); return () => {} },
      restrict(filter) { state.restrict.push(filter); return () => {} }
    },
    inject(deps, cb) { state.injected.push(deps); cb(hostCtx) }
  }
}

/* ---------------------------------- J1 ---------------------------------- */

test('J1：health 路由用真实包根自检，5 个技能目录齐全', () => {
  const res = fakeRes()
  createBoardRoutes({}).healthHandler({}, res)

  assert.equal(res.status, 200)
  const payload = JSON.parse(res.body)
  assert.equal(payload.ok, true, `自检失败：缺少 ${payload.skills.missing.join('、')}`)
  // 3.6.0 起 health 不再返回绝对路径：用「5 个技能全命中且无缺失」间接证明包根解析正确。
  assert.equal(Object.hasOwn(payload, 'packageRoot'), false, 'health 不得返回绝对包根')
  assert.equal(Object.hasOwn(payload.skills, 'dir'), false, 'health 不得返回绝对技能目录')
  assert.deepEqual([...payload.skills.found].sort(), [...SKILLS].sort())
  assert.deepEqual(payload.skills.missing, [])

  // 磁盘侧的交叉核对：expected 名单不能比实际目录多也不能少。
  const onDisk = readdirSync(join(ROOT, 'skills')).filter((name) => existsSync(join(ROOT, 'skills', name, 'SKILL.md')))
  assert.deepEqual([...onDisk].sort(), [...SKILLS].sort(), 'EXPECTED_SKILLS 与包内实际技能目录不一致')
})

test('J1：技能缺失时 health 报 ok=false 并列出缺项（不静默）', () => {
  const res = fakeRes()
  const routes = createBoardRoutes({}, { skills: { ok: false, dir: '/nope/skills', found: ['project-intake'], missing: ['project-docs'] } })
  routes.healthHandler({}, res)
  const payload = JSON.parse(res.body)
  assert.equal(payload.ok, false)
  assert.deepEqual(payload.skills.missing, ['project-docs'])
})

/* ---------------------------------- J2 ---------------------------------- */

test('J2：project_board 带 guidance，且 order 是宿主 SECTION_ORDERS 的合法键位', () => {
  const ctx = fakeCtx()
  apply(ctx, {})

  assert.equal(ctx.state.tools.length, 1)
  const tool = ctx.state.tools[0]
  assert.equal(tool.name, 'project_board')

  const guidance = tool.guidance
  assert.ok(guidance, 'guidance 缺失：治理规则会退回常驻人格段')
  assert.equal(typeof guidance.text, 'string')
  assert.equal(guidance.section, 'project-board')
  // 键位取自 @deepseek-ai/dsh-system-prompt 的 SECTION_ORDERS；写错键等于不排序。
  assert.equal(guidance.order, 'TOOL_REPORT')

  // 三条不可退让的治理口径必须在段里出现，否则迁过去也没有约束力。
  assert.match(guidance.text, /derived/)
  assert.match(guidance.text, /ifRev/)
  assert.match(guidance.text, /done/)
  assert.match(guidance.text, /conflict/)
  // retirement 必须非空字面文本：写空串会让 section 注册抛 TypeError。
  assert.equal(typeof guidance.retirement, 'string')
  assert.ok(guidance.retirement.trim().length > 0, 'retirement 不能是空串')
})

test('J2：工具 schema 的既有契约没有被 guidance 改动', () => {
  const ctx = fakeCtx()
  apply(ctx, {})
  const tool = ctx.state.tools[0]
  const actions = tool.parameters.properties.action.enum
  assert.deepEqual(actions, ['list', 'projects', 'move', 'patch', 'undo', 'import'])
  assert.equal(tool.parameters.properties.lane.enum.includes('done'), true)
  assert.equal(typeof tool.output.render, 'function')
  assert.equal(typeof tool.execute, 'function')
})

/* ---------------------------------- J3 ---------------------------------- */

test('J3：预设内 restrict 只 deny 成簇工具名，且走 effect 回收', () => {
  const ctx = fakeCtx()
  budget.apply(ctx)

  assert.equal(ctx.state.restrict.length, 1, 'restrict 没有在 apply 时调用')
  const filter = ctx.state.restrict[0]
  assert.deepEqual(filter.deny, ['subagent_fork', 'workflow'])
  assert.equal(filter.allow, undefined, 'allow 会把继承工具收窄成白名单，不是本意')
})

test('J3：只对 unscoped 这一条已知原因降级，其余错误照常抛出', () => {
  const ctx = fakeCtx()
  ctx.tools.restrict = () => { throw new Error('tools.restrict() requires a scoped context (agent.ctx)') }
  assert.doesNotThrow(() => budget.apply(ctx))
  assert.equal(ctx.state.warnings.length, 1, '降级必须有且只有一行日志，不能静默')
  assert.match(ctx.state.warnings[0], /工具预算未生效/)

  const other = fakeCtx()
  other.tools.restrict = () => { throw new TypeError('deny names must be strings') }
  assert.throws(() => budget.apply(other), /deny names must be strings/, '非 unscoped 错误必须外抛，不能被永久静默')
})

test('J3：行、导出、清单三处一致（缺一处就等于没装）', () => {
  const patch = readFileSync(join(ROOT, 'cordis.patch.yml'), 'utf8')
  const lines = patch.split(/\r?\n/)
  const at = (pattern) => lines.findIndex((line) => pattern.test(line))

  const presetAt = at(/^\s*-\s*id:\s*preset-project-dev-flow\s*$/)
  const budgetAt = at(/^\s*-\s*id:\s*preset-budget\s*$/)
  const bundleAt = at(/^\s*-\s*id:\s*project-dev-flow-board\s*$/)
  assert.ok(presetAt >= 0 && budgetAt >= 0 && bundleAt >= 0, '三行必须都存在')
  assert.ok(budgetAt > presetAt && budgetAt < bundleAt, 'preset-budget 必须在 preset 的 plugins 列表内，不能落到 bundle 顶层')

  assert.match(patch, /name: '@yitian951012\/dsh-project-dev-flow\/preset-budget'/)

  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.exports['./preset-budget'], './preset-budget.js', 'exports 缺 ./preset-budget 时宿主解析不到该行')
  assert.ok(pkg.files.includes('preset-budget.js'), 'files 缺该文件时 npm 包内不含它，装上也加载失败')
  assert.ok(existsSync(join(ROOT, 'preset-budget.js')))
})
