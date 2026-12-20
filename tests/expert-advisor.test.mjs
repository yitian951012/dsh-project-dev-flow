import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import {
  ADVISOR_SCHEMA_VERSION,
  ADVISOR_STAGES,
  AGENCY_LIBRARY_SERVICE,
  createExpertAdvisor,
  isDelegatedCaller,
  matchAdvisorRoles,
  normalizeExpertAdvisorConfig
} from '../scripts/expert-advisor.mjs'

const EXPERTS = [
  { slug: 'product-manager', name: '产品经理（PM）', division: 'product' },
  { slug: 'engineering-software-architect', name: '软件架构师', division: 'engineering' },
  { slug: 'engineering-technical-writer', name: '技术文档工程师', division: 'engineering' },
  { slug: 'testing-reality-checker', name: '现实检验者', division: 'testing' },
  { slug: 'testing-workflow-optimizer', name: '工作流优化师', division: 'testing' },
  { slug: 'engineering-codebase-onboarding-engineer', name: '代码库入职引导工程师', division: 'engineering' },
  { slug: 'engineering-frontend-developer', name: '前端开发者', division: 'engineering' },
  { slug: 'engineering-backend-architect', name: '后端架构师', division: 'engineering' },
  { slug: 'engineering-database-optimizer', name: '数据库优化师', division: 'engineering' },
  { slug: 'engineering-devops-automator', name: 'DevOps 自动化师', division: 'engineering' },
  { slug: 'engineering-code-reviewer', name: '代码审查员', division: 'engineering' }
]

function fakeLibrary({ enabled = ['engineering-software-architect'], experts = EXPERTS, catalog } = {}) {
  const calls = { catalog: 0, writes: 0 }
  const library = {
    async catalog() {
      calls.catalog += 1
      if (catalog) return catalog()
      return { experts, enabled: [...enabled], revision: 1 }
    },
    async saveCustom() { calls.writes += 1; throw new Error('write must not be called') },
    async setEnabled() { calls.writes += 1; throw new Error('write must not be called') },
    async remove() { calls.writes += 1; throw new Error('write must not be called') }
  }
  return { library, calls }
}

function fakeCtx({ get, on } = {}) {
  const tools = new Map()
  const disposers = []
  const warnings = []
  const ctx = {
    logger: { warn: (msg) => warnings.push(String(msg)) },
    effect(fn) { const off = fn(); if (typeof off === 'function') disposers.push(off) },
    tools: { register(def) { tools.set(def.name, def); return () => { tools.delete(def.name) } } },
    inject() { return () => {} },
    get: typeof get === 'function' ? get : () => undefined
  }
  if (typeof on === 'function') ctx.on = on
  return {
    ctx, tools, warnings,
    dispose() { for (const off of disposers.reverse()) { try { off() } catch { /* 测试清理 */ } } }
  }
}

function subExec() {
  return { agent: { session: { header: { id: 'child', origin: 'subagent', parentSession: 'root', delegationDepth: 1 } } } }
}

test('阶段公告配置：默认 off，仅 suggest 可用；auto/未知值失败关闭为 off', () => {
  assert.deepEqual(normalizeExpertAdvisorConfig(undefined), { mode: 'off', usable: false, requested: 'off' })
  assert.deepEqual(normalizeExpertAdvisorConfig({}), { mode: 'off', usable: false, requested: 'off' })
  assert.deepEqual(normalizeExpertAdvisorConfig({ mode: 'suggest' }), { mode: 'suggest', usable: true, requested: 'suggest' })
  assert.deepEqual(normalizeExpertAdvisorConfig({ mode: ' OFF ' }), { mode: 'off', usable: false, requested: 'off' })
  const auto = normalizeExpertAdvisorConfig({ mode: 'auto' })
  assert.equal(auto.mode, 'off'); assert.equal(auto.usable, false); assert.match(auto.notice, /未开放/)
  const bad = normalizeExpertAdvisorConfig({ mode: 'always' })
  assert.equal(bad.mode, 'off'); assert.equal(bad.usable, false); assert.match(bad.notice, /无效/)
})

test('阶段矩阵：显式阶段至多一个单专家建议；未识别/实现无关键词返回空', () => {
  assert.deepEqual(matchAdvisorRoles('intake').map((r) => r.slug), ['product-manager'])
  assert.deepEqual(matchAdvisorRoles('design').map((r) => r.slug), ['engineering-software-architect'])
  assert.deepEqual(matchAdvisorRoles('docs').map((r) => r.slug), ['engineering-technical-writer'])
  assert.deepEqual(matchAdvisorRoles('acceptance').map((r) => r.slug), ['testing-reality-checker'])
  assert.deepEqual(matchAdvisorRoles('retro').map((r) => r.slug), ['testing-workflow-optimizer'])
  assert.deepEqual(matchAdvisorRoles('implementation'), [])
  assert.deepEqual(matchAdvisorRoles('implementation', '前端组件拆分').map((r) => r.slug), ['engineering-frontend-developer'])
  assert.deepEqual(matchAdvisorRoles('implementation', '不熟悉的代码库快速入职').map((r) => r.slug), ['engineering-codebase-onboarding-engineer'])
  assert.deepEqual(matchAdvisorRoles('implementation', '数据库索引优化').map((r) => r.slug), ['engineering-database-optimizer'])
  assert.deepEqual(matchAdvisorRoles('implementation', '部署流水线与 docker 镜像').map((r) => r.slug), ['engineering-devops-automator'])
  assert.deepEqual(matchAdvisorRoles('implementation', '后端接口并发').map((r) => r.slug), ['engineering-backend-architect'])
  assert.deepEqual(matchAdvisorRoles('implementation', '重构前做代码审查').map((r) => r.slug), ['engineering-code-reviewer'])
  assert.deepEqual(matchAdvisorRoles('unknown'), [])
  for (const stage of ADVISOR_STAGES) assert.ok(matchAdvisorRoles(stage, '任意').length <= 1, `${stage} 最多返回一个候选`)
})

test('委托调用者识别：subagent 或 delegationDepth>0 为委托；普通/侧会话/无 header 不是', () => {
  assert.equal(isDelegatedCaller(undefined), false)
  assert.equal(isDelegatedCaller({}), false)
  assert.equal(isDelegatedCaller({ agent: { session: { header: { delegationDepth: 0 } } } }), false)
  assert.equal(isDelegatedCaller({ agent: { session: { header: { origin: 'side', parentSession: 'r' } } } }), false)
  assert.equal(isDelegatedCaller(subExec()), true)
  assert.equal(isDelegatedCaller({ agent: { session: { header: { delegationDepth: 2 } } } }), true)
})

test('advisor：已启用目标返回单专家建议、理由与本地化可召唤名；不泄露/回显 task、不调用写方法', async () => {
  const { library, calls } = fakeLibrary({ enabled: ['engineering-software-architect'] })
  const advisor = createExpertAdvisor({ get: (name) => name === AGENCY_LIBRARY_SERVICE ? library : undefined }, { expertAdvisor: { mode: 'suggest' } })
  const secret = '不要回显这个任务摘要 token=super-secret'
  const out = await advisor.advise({ stage: 'design', task: secret })
  assert.equal(out.ok, true)
  assert.equal(out.schemaVersion, ADVISOR_SCHEMA_VERSION)
  assert.equal(out.mode, 'suggest')
  assert.equal(out.decision, 'suggest')
  assert.equal(out.availability, 'ready')
  assert.equal(out.candidates.length, 1)
  assert.deepEqual(out.candidates[0], {
    kind: 'expert', slug: 'engineering-software-architect', callableName: '软件架构师', tool: 'summon_expert',
    reason: '独立评审架构、接口、数据流与取舍风险'
  })
  assert.equal(out.unavailable.length, 0)
  assert.match(out.notice, /不替代命令、测试、证据或人工签认/)
  assert.match(out.nextStep, /明确确认后/)
  assert.equal(JSON.stringify(out).includes('super-secret'), false, '工具输出不得回显任务摘要明文')
  assert.equal(calls.writes, 0, '任何写方法都不得调用')
  assert.equal(calls.catalog, 1)
})

test('advisor：每次 advise 重新读取名册（不缓存），语言/启用状态变化即时生效', async () => {
  let language = 'en'
  let enabled = []
  let gets = 0
  const ctx = {
    get(name) {
      gets += 1
      assert.equal(name, AGENCY_LIBRARY_SERVICE)
      return {
        async catalog() {
          const name = language === 'en' ? 'Software Architect' : '软件架构师'
          return { experts: [{ slug: 'engineering-software-architect', name }], enabled: [...enabled], revision: gets }
        }
      }
    }
  }
  const advisor = createExpertAdvisor(ctx, { expertAdvisor: { mode: 'suggest' } })
  const off = await advisor.advise({ stage: 'design' })
  assert.equal(off.availability, 'none-enabled')
  assert.equal(off.decision, 'none')
  enabled = ['engineering-software-architect']
  language = 'en'
  const en = await advisor.advise({ stage: 'design' })
  assert.equal(en.candidates[0].callableName, 'Software Architect')
  assert.equal(en.availability, 'ready')
  language = 'zh'
  const zh = await advisor.advise({ stage: 'design' })
  assert.equal(zh.candidates[0].callableName, '软件架构师')
  assert.equal(gets, 3, '每次 advise 都通过 ctx.get 取服务')
})

test('advisor：降级状态类型化，不抛异常、不泄露异常原文、不召唤', async () => {
  const make = (ctx) => createExpertAdvisor(ctx, { expertAdvisor: { mode: 'suggest' } })
  const cases = [
    ['agency-unavailable', { get: () => undefined }],
    ['agency-error', { get: () => { throw new Error('C:/secret/profile exploded') } }],
    ['agency-incompatible', { get: () => ({ catalog: 'not-a-function' }) }],
    ['agency-error', { get: () => ({ async catalog() { throw new Error('raw secret path C:/Users/x') } }) }],
    ['agency-incompatible', { get: () => ({ async catalog() { return { experts: null, enabled: [] } } }) }],
    ['agency-incompatible', { get: () => ({ async catalog() { return [] } }) }]
  ]
  for (const [availability, ctx] of cases) {
    const out = await make(ctx).advise({ stage: 'design' })
    assert.equal(out.ok, true)
    assert.equal(out.decision, 'none')
    assert.equal(out.availability, availability)
    assert.deepEqual(out.candidates, [])
    assert.equal(/secret|C:\/Users/.test(JSON.stringify(out)), false, '异常原文/路径不得外泄')
  }
})

test('advisor：目标禁用/缺失/冲突/无效条目分别说明原因，不静默替换，不推荐未启用', async () => {
  const base = { get: (name) => name === AGENCY_LIBRARY_SERVICE ? { async catalog() { return this.snapshot } } : undefined }
  const run = async (snapshot, stage = 'design', task = '') => {
    const ctx = { get: () => ({ async catalog() { return snapshot } }) }
    return createExpertAdvisor(ctx, { expertAdvisor: { mode: 'suggest' } }).advise({ stage, task })
  }
  const disabled = await run({ experts: EXPERTS, enabled: ['product-manager'] })
  assert.equal(disabled.availability, 'no-match')
  assert.deepEqual(disabled.unavailable, [{ kind: 'expert', slug: 'engineering-software-architect', reason: 'disabled' }])
  assert.equal(disabled.candidates.length, 0)

  const missing = await run({ experts: [{ slug: 'product-manager', name: '产品经理（PM）' }], enabled: ['engineering-software-architect'] })
  assert.equal(missing.unavailable[0].reason, 'missing')

  const conflictFlag = await run({ experts: [{ ...EXPERTS[1], conflict: true }], enabled: ['engineering-software-architect'] })
  assert.equal(conflictFlag.unavailable[0].reason, 'conflict')

  const duplicate = await run({ experts: [EXPERTS[1], { ...EXPERTS[1], name: '别的架构师' }], enabled: ['engineering-software-architect'] })
  assert.equal(duplicate.unavailable[0].reason, 'conflict')

  const invalid = await run({ experts: [{ slug: 'engineering-software-architect', name: '' }], enabled: ['engineering-software-architect'] })
  assert.equal(invalid.unavailable[0].reason, 'invalid-entry')

  const enabledOther = await run({ experts: [EXPERTS[0], ...EXPERTS], enabled: ['product-manager', 'engineering-software-architect'] })
  assert.equal(enabledOther.availability, 'ready')
  assert.equal(enabledOther.candidates[0].slug, 'engineering-software-architect')
  assert.equal(enabledOther.unavailable.length, 0, '首选可用时不额外返回备选')
})

test('advisor：空启用名册 -> none-enabled；实现阶段无匹配/无关键词不硬配；off/取消/非法/委托调用不读服务', async () => {
  let reads = 0
  const ctx = { get: () => ({ async catalog() { reads += 1; return { experts: EXPERTS, enabled: [] } } }) }
  const advisor = createExpertAdvisor(ctx, { expertAdvisor: { mode: 'suggest' } })
  const none = await advisor.advise({ stage: 'acceptance' })
  assert.equal(none.availability, 'none-enabled'); assert.equal(none.decision, 'none'); assert.equal(reads, 1)

  const noMatch = await advisor.advise({ stage: 'implementation', task: '小改一个格式化' })
  assert.equal(noMatch.availability, 'no-match'); assert.equal(noMatch.decision, 'none'); assert.equal(noMatch.unavailable.length, 0)
  const impl = await advisor.advise({ stage: 'implementation', task: '后端接口评审' })
  assert.equal(impl.decision, 'none', '实现阶段候选未启用时仍不自动召唤')
  assert.equal(impl.unavailable[0].reason, 'disabled')

  const before = reads
  const aborted = await advisor.advise({ stage: 'design', signal: AbortSignal.abort() })
  assert.equal(aborted.ok, false); assert.equal(aborted.code, 'aborted')
  const invalid = await advisor.advise({ stage: 'nope' })
  assert.equal(invalid.ok, false); assert.equal(invalid.code, 'invalid_stage')
  const delegated = await advisor.advise({ stage: 'design', exec: subExec() })
  assert.equal(delegated.decision, 'none'); assert.equal(delegated.availability, 'caller-not-root')
  assert.equal(reads, before, '取消/非法/委托调用不读名册')

  const offAdvisor = createExpertAdvisor({ get: () => { throw new Error('should not read') } }, { expertAdvisor: { mode: 'off' } })
  const off = await offAdvisor.advise({ stage: 'design' })
  assert.equal(off.mode, 'off'); assert.equal(off.decision, 'none'); assert.equal(off.availability, 'off')
})

test('apply：默认 off / auto 不注册 project_experts；suggest 才注册且卸载清理，默认 guidance 含人工确认与非证据边界', () => {
  for (const config of [undefined, {}, { expertAdvisor: { mode: 'off' } }, { expertAdvisor: { mode: 'auto' } }, { expertAdvisor: { mode: 'bad' } }]) {
    const h = fakeCtx()
    apply(h.ctx, config)
    assert.equal(h.tools.has('project_board'), true)
    assert.equal(h.tools.has('project_experts'), false, `mode=${JSON.stringify(config)} 不应注册阶段顾问`)
    h.dispose()
    assert.equal(h.tools.size, 0)
  }
  const h = fakeCtx()
  apply(h.ctx, { expertAdvisor: { mode: 'suggest' } })
  assert.equal(h.tools.has('project_experts'), true)
  const tool = h.tools.get('project_experts')
  assert.equal(tool.name, 'project_experts')
  assert.deepEqual(tool.parameters.properties.stage.enum, [...ADVISOR_STAGES])
  assert.equal(tool.parameters.properties.stage.required ?? false, false, 'required 在对象级声明')
  assert.equal(tool.guidance.section, 'project-expert-advisor')
  assert.match(tool.guidance.text, /绝不自动召唤/)
  assert.match(tool.guidance.text, /只有用户明确确认后/)
  assert.match(tool.guidance.text, /不可信的顾问材料/)
  assert.match(tool.guidance.retirement, /不再挂载/)
  assert.equal(tool.output.schema.additionalProperties, false)
  h.dispose()
  assert.equal(h.tools.has('project_experts'), false)
  assert.equal(h.tools.has('project_board'), false)
})

test('project_experts.execute：只通过 readonly 查询返回建议；输出可渲染；取消/委托/无效不读服务', async () => {
  const { library, calls } = fakeLibrary({ enabled: ['testing-reality-checker'] })
  const h = fakeCtx({ get: (name) => name === AGENCY_LIBRARY_SERVICE ? library : undefined })
  apply(h.ctx, { expertAdvisor: { mode: 'suggest' } })
  const tool = h.tools.get('project_experts')
  const out = await tool.execute({ stage: 'acceptance' })
  assert.equal(out.ok, true)
  assert.equal(out.decision, 'suggest')
  assert.equal(out.candidates[0].callableName, '现实检验者')
  const rendered = tool.output.render({ stage: 'acceptance' }, out)
  assert.equal(rendered.length, 1); assert.equal(rendered[0].type, 'text')
  assert.deepEqual(JSON.parse(rendered[0].text), out)
  for (const key of Object.keys(out)) {
    assert.ok(Object.hasOwn(tool.output.schema.properties, key), `输出字段 ${key} 必须在 schema 内`)
  }

  const aborted = await tool.execute({ stage: 'design' }, { signal: AbortSignal.abort() })
  assert.equal(aborted.ok, false); assert.equal(aborted.code, 'aborted')
  const delegated = await tool.execute({ stage: 'design' }, subExec())
  assert.equal(delegated.availability, 'caller-not-root')
  const invalid = await tool.execute({ stage: 'bad' })
  assert.equal(invalid.code, 'invalid_stage')
  assert.equal(calls.writes, 0)
  assert.equal(calls.catalog, 1)
  h.dispose()
})

test('权限边界：子代理/专家会话不能召唤/管理专家；project_board 可只读但不能写', async () => {
  const root = mkdtempSync(join(tmpdir(), 'pb-advisor-'))
  const dir = join(root, '.dsh', 'project-board')
  mkdirSync(dir, { recursive: true })
  const boardPath = join(dir, 'board.json')
  const board = {
    schemaVersion: 1, rev: 3, project: { root }, source: { sha: 'abc123', docs: [] },
    items: [{ id: 'A-1', kind: 'wbs', title: 'A-1', anchor: { doc: 'docs/x.md', line: 1, sha: 'abc123' }, derived: { status: 'missing', lane: 'todo' } }],
    groups: []
  }
  writeFileSync(boardPath, JSON.stringify(board))

  let registeredGuard
  let onEvent
  const h = fakeCtx({
    on: (name, handler) => { onEvent = name; registeredGuard = handler; return () => { registeredGuard = null } }
  })
  apply(h.ctx, {})
  assert.equal(onEvent, 'tools/pre-execute')
  const next = () => 'allowed'
  const denied = registeredGuard({ name: 'summon_expert', ...subExec() }, next)
  assert.equal(denied.kind, 'deny')
  assert.match(denied.reason, /子代理\/专家会话不能召唤或管理专家/)
  assert.equal(registeredGuard({ name: 'summon_expert_team', ...subExec() }, next).kind, 'deny')
  assert.equal(registeredGuard({ name: 'propose_expert_team', ...subExec() }, next).kind, 'deny')
  assert.equal(registeredGuard({ name: 'summon_expert', agent: { session: { header: { origin: 'side' } } } }, next), 'allowed')
  assert.equal(registeredGuard({ name: 'read_file', ...subExec() }, next), 'allowed')
  assert.equal(registeredGuard({ name: 'summon_expert' }, next), 'allowed', '无 agent 元数据时fail-open? 不应误伤主代理/旧测试')

  const boardTool = h.tools.get('project_board')
  const listed = await boardTool.execute({ action: 'list', workspace: root }, subExec())
  assert.equal(listed.ok, true, '子代理/专家可只读看板')
  const before = readFileSync(boardPath, 'utf8')
  const moved = await boardTool.execute({ action: 'move', workspace: root, id: 'A-1', lane: 'blocked', ifRev: 3 }, subExec())
  assert.equal(moved.ok, false); assert.equal(moved.code, 'forbidden_delegated')
  assert.equal(readFileSync(boardPath, 'utf8'), before, '被拒绝的子代理写入不得改动看板文件/rev/overlay')
  const patched = await boardTool.execute({ action: 'patch', workspace: root, id: 'A-1', note: 'x', ifRev: 3 }, subExec())
  assert.equal(patched.code, 'forbidden_delegated')
  const imported = await boardTool.execute({ action: 'import', workspace: root, ifRev: 3 }, subExec())
  assert.equal(imported.code, 'forbidden_delegated')
  const mainMoved = await boardTool.execute({ action: 'move', workspace: root, id: 'A-1', lane: 'blocked', ifRev: 3 }, { agent: { session: { header: { origin: 'main' } } } })
  assert.equal(mainMoved.ok, true, '主会话仍可正常写看板')
  h.dispose()
  assert.equal(registeredGuard, null, '卸载时注销工具权限守卫')
})
