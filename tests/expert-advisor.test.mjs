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
  AGENCY_TEAMS_SERVICE,
  DEFAULT_STAGE_TEAMS,
  SKILL_STAGE_MAP,
  createAdvisorHttpHandler,
  createExpertAdvisor,
  createStageTracker,
  isDelegatedCaller,
  matchAdvisorRoles,
  normalizeExpertAdvisorConfig
} from '../scripts/expert-advisor.mjs'

const EXPERTS = [
  { slug: 'product-manager', name: '产品经理（PM）', division: 'product' },
  { slug: 'design-ux-researcher', name: 'UX 研究员', division: 'design' },
  { slug: 'engineering-software-architect', name: '软件架构师', division: 'engineering' },
  { slug: 'security-appsec-engineer', name: '应用安全工程师', division: 'security' },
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
const ALL_SLUGS = EXPERTS.map((e) => e.slug)

const PRODUCT_TEAM = {
  id: 'team-product', name: '产品方案评审团', description: '评估价值、体验与可行性', goal: '评估产品方案', deliveryRequirements: '优先级与行动清单',
  members: [
    { expertSlug: 'product-manager', duty: '需求价值与优先级', instructions: '检查目标用户与需求范围' },
    { expertSlug: 'design-ux-researcher', duty: '用户需求与体验障碍', instructions: '按用户步骤定位障碍' },
    { expertSlug: 'engineering-software-architect', duty: '实现成本与技术约束', instructions: '评估最小交付路径' }
  ]
}
const TECHNICAL_TEAM = {
  id: 'team-technical', name: '技术方案评审团', description: '检查架构、安全与验收边界', goal: '评估技术方案', deliveryRequirements: '风险与验收清单',
  members: [
    { expertSlug: 'engineering-software-architect', duty: '架构与扩展性', instructions: '检查职责边界、依赖与兼容性' },
    { expertSlug: 'security-appsec-engineer', duty: '权限与安全风险', instructions: '识别信任边界与最小修复' },
    { expertSlug: 'testing-reality-checker', duty: '验收边界与质量', instructions: '列出正常边界异常与回归场景' }
  ]
}

function makeTeamsSnapshot({ teams = [PRODUCT_TEAM, TECHNICAL_TEAM], enabledTeams = ['team-product', 'team-technical'], enabledExperts = ALL_SLUGS } = {}) {
  return { teams, enabledTeams, enabledExperts, revision: 3 }
}

function makeLibrary({ enabled = ALL_SLUGS, experts = EXPERTS, snapshot } = {}) {
  const calls = { catalog: 0, writes: 0 }
  const library = {
    async catalog() {
      calls.catalog += 1
      if (snapshot) return snapshot()
      return { experts, enabled: [...enabled], revision: 1 }
    },
    async saveCustom() { calls.writes += 1; throw new Error('write must not be called') },
    async setEnabled() { calls.writes += 1; throw new Error('write must not be called') },
    async remove() { calls.writes += 1; throw new Error('write must not be called') }
  }
  return { library, calls }
}

function makeTeamsLibrary({ snapshot } = {}) {
  const calls = { snapshot: 0, writes: 0 }
  const service = {
    async snapshot() {
      calls.snapshot += 1
      if (typeof snapshot === 'function') return snapshot()
      if (snapshot !== undefined) return snapshot
      return makeTeamsSnapshot()
    },
    async save() { calls.writes += 1; throw new Error('write must not be called') },
    async setEnabled() { calls.writes += 1; throw new Error('write must not be called') },
    async remove() { calls.writes += 1; throw new Error('write must not be called') }
  }
  return { service, calls }
}

function makeGet({ library, teamsLibrary, libraryService, teamsService } = {}) {
  const libService = libraryService !== undefined ? libraryService : library
  const teamService = teamsService !== undefined ? teamsService : teamsLibrary
  return (name) => {
    if (name === AGENCY_LIBRARY_SERVICE) return libService
    if (name === AGENCY_TEAMS_SERVICE) return teamService
    return undefined
  }
}

function rootAgent(id = 'root-1') {
  return { id, session: { header: { id, origin: 'main', delegationDepth: 0 } } }
}

function rootExec(id = 'root-1', signal) {
  return { agent: rootAgent(id), ...(signal ? { signal } : {}) }
}

function subExec() {
  return { agent: { id: 'child', session: { header: { id: 'child', origin: 'subagent', parentSession: 'root', delegationDepth: 1 } } } }
}

function fakeCtx({ get, toolImplementations = {} } = {}) {
  const tools = new Map()
  const disposers = []
  const warnings = []
  const handlers = new Map()
  const routes = new Map()
  for (const [name, impl] of Object.entries(toolImplementations)) tools.set(name, { name, execute: impl })
  const ctx = {
    logger: { warn: (msg) => warnings.push(String(msg)) },
    effect(fn) { const off = fn(); if (typeof off === 'function') disposers.push(off) },
    tools: {
      register(def) { tools.set(def.name, def); return () => { tools.delete(def.name) } },
      get(name) { return tools.get(name) }
    },
    inject(deps, cb) {
      if (Array.isArray(deps) && deps.includes('webServer') && typeof cb === 'function') cb(ctx)
      return () => {}
    },
    webServer: {
      register(route) { routes.set(route.path, route); return () => { routes.delete(route.path) } }
    },
    get: typeof get === 'function' ? get : () => undefined,
    on(name, handler) {
      if (!handlers.has(name)) handlers.set(name, new Set())
      handlers.get(name).add(handler)
      return () => { handlers.get(name)?.delete(handler) }
    }
  }
  return {
    ctx, tools, warnings, handlers, routes,
    async webHandler(req, res) {
      const path = String(req.url || '').split('?')[0]
      const route = routes.get(path)
      if (!route) throw new Error(`route not found: ${path}`)
      return route.handler(req, res)
    },
    async runPre(name, exec, next = () => Promise.resolve({ kind: 'allow' })) {
      let chain = next
      for (const handler of [...(handlers.get(name) || [])].reverse()) {
        const previous = chain
        chain = () => handler(exec, previous)
      }
      return chain()
    },
    async runWaterfall(name, payload, next = async () => ({ kind: 'allow', messages: payload?.messages ?? [] })) {
      let chain = next
      for (const handler of [...(handlers.get(name) || [])].reverse()) {
        const previous = chain
        chain = () => handler(payload, previous)
      }
      return chain()
    },
    dispose() { for (const off of disposers.reverse()) { try { off() } catch { /* 测试清理 */ } } }
  }
}

function fakeToolRecorder(impl) {
  const calls = []
  const fn = async (args, exec) => { calls.push({ args, exec }); return impl ? impl(args, exec) : {} }
  return { fn, calls }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

test('配置归一：off/suggest/auto 可用，非法失败关闭；默认 includeTeams=true 与预算/超时限制', () => {
  const off = normalizeExpertAdvisorConfig(undefined)
  assert.equal(off.mode, 'off'); assert.equal(off.usable, false)
  assert.equal(off.includeTeams, true); assert.equal(off.maxExpertsPerSession, 8); assert.equal(off.maxTeamsPerSession, 2)
  assert.equal(off.timeoutMs, 180000)
  assert.deepEqual(normalizeExpertAdvisorConfig({ mode: 'suggest' }).mode, 'suggest')
  const auto = normalizeExpertAdvisorConfig({ mode: 'auto' })
  assert.equal(auto.mode, 'auto'); assert.equal(auto.usable, true); assert.equal(auto.notice, undefined)
  const bad = normalizeExpertAdvisorConfig({ mode: 'always' })
  assert.equal(bad.mode, 'off'); assert.equal(bad.usable, false); assert.match(bad.notice, /无效/)
  const clamped = normalizeExpertAdvisorConfig({ mode: 'auto', includeTeams: false, maxExpertsPerSession: 999, maxTeamsPerSession: -2, timeoutMs: 5 })
  assert.equal(clamped.includeTeams, false); assert.equal(clamped.maxExpertsPerSession, 32); assert.equal(clamped.maxTeamsPerSession, 0); assert.equal(clamped.timeoutMs, 5)
})

test('自定义专家团配置校验：真实 expertSlug/duty/instructions/stages 与唯一 2–8 成员；非法条目警告不入列表', () => {
  const ok = normalizeExpertAdvisorConfig({
    mode: 'auto',
    customTeams: [
      { id: 'team-project-release', name: '发布评审团', description: '上线前评审', goal: '降低发布风险', deliveryRequirements: '上线清单', stages: ['acceptance', 'acceptance'], members: [
        { expertSlug: 'testing-reality-checker', duty: '验收缺口', instructions: '找未验证项' },
        { expertSlug: 'engineering-code-reviewer', duty: '代码审查', instructions: '关注回归风险' }
      ] },
      { name: '临时团', stages: ['docs'], members: [{ expertSlug: 'engineering-technical-writer' }, { expertSlug: 'engineering-code-reviewer' }] }
    ]
  })
  assert.equal(ok.warnings.length, 0)
  assert.equal(ok.customTeams.length, 2)
  assert.equal(ok.customTeams[0].id, 'team-project-release')
  assert.deepEqual(ok.customTeams[0].stages, ['acceptance'])
  assert.equal(ok.customTeams[0].members[1].expertSlug, 'engineering-code-reviewer')
  assert.match(ok.customTeams[1].id, /^team-project-/)
  const invalid = normalizeExpertAdvisorConfig({ customTeams: [
    { name: '坏团', stages: ['docs'], members: [{ expertSlug: 'a' }] },
    { name: '坏阶段', stages: ['unknown'], members: [{ expertSlug: 'engineering-code-reviewer' }, { expertSlug: 'engineering-technical-writer' }] },
    { name: '重复人', stages: ['docs'], members: [{ expertSlug: 'engineering-code-reviewer' }, { expertSlug: 'engineering-code-reviewer' }] },
    { id: 'team-project-x', name: '好团', stages: ['docs'], members: [{ expertSlug: 'engineering-code-reviewer' }, { expertSlug: 'engineering-technical-writer' }] },
    { id: 'team-project-x', name: '重名', stages: ['docs'], members: [{ expertSlug: 'engineering-code-reviewer' }, { expertSlug: 'engineering-technical-writer' }] }
  ] })
  assert.equal(invalid.customTeams.length, 1)
  assert.ok(invalid.warnings.length >= 4, '每类非法条目都要产生警告')
  const mapping = normalizeExpertAdvisorConfig({ stageTeams: { design: 'team-technical', bad: 'team-x', intake: 'not-a-team' } })
  assert.deepEqual(mapping.stageTeams, { design: 'team-technical' })
  assert.equal(mapping.warnings.length, 2)
})

test('阶段矩阵与真实团 ID / 技能-阶段映射', () => {
  assert.equal(DEFAULT_STAGE_TEAMS.intake, 'team-product')
  assert.equal(DEFAULT_STAGE_TEAMS.design, 'team-technical')
  assert.equal(DEFAULT_STAGE_TEAMS.acceptance, 'team-technical')
  assert.deepEqual(SKILL_STAGE_MAP, { 'project-intake': 'intake', 'project-dev-flow': 'design', 'project-docs': 'docs', 'project-acceptance': 'acceptance', 'project-case-distill': 'retro' })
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
  for (const stage of ADVISOR_STAGES) assert.ok(matchAdvisorRoles(stage, '任意').length <= 1)
})

test('事件阶段追踪：skill 名/agent pre-step 的 skill-invocation 记录；子代理不记录；clear 可清理', () => {
  const tracker = createStageTracker()
  const root = rootAgent('root-1')
  assert.equal(tracker.get(root), null)
  assert.equal(tracker.record(root, 'intake', 'skill-tool'), true)
  assert.equal(tracker.get(root), 'intake')
  assert.equal(tracker.getEntry('root-1').source, 'skill-tool')
  assert.equal(tracker.recordSkill(root, 'project-docs', 'skill-tool'), true)
  assert.equal(tracker.get('root-1'), 'docs')
  const pre = { agent: root, messages: [{ source: { kind: 'skill-invocation', name: 'project-acceptance', form: 'instructions' } }] }
  assert.equal(tracker.observePreStep(pre), 'acceptance')
  assert.equal(tracker.get(root), 'acceptance')
  assert.equal(tracker.observePreStep({ agent: root, messages: [{ source: { kind: 'user' } }] }), null)
  assert.equal(tracker.get(root), 'acceptance', '无阶段消息不改变已追踪阶段')
  // 真实 agent/pre-step：用户消息首行 /project-docs 或 next() 注入的 skill-invocation 消息都应识别
  assert.equal(tracker.observePreStep({ agent: root, messages: [{ source: { kind: 'user' }, content: [{ type: 'text', text: '/project-docs 梳理文档' }] }] }), 'docs')
  assert.equal(tracker.get(root), 'docs')
  const decisionMessages = [{ source: { kind: 'skill-invocation', name: 'project-acceptance', form: 'instructions' }, content: [{ type: 'text', text: '---\nname: project-acceptance\n---\n# 验收' }] }]
  assert.equal(tracker.observePreStep({ agent: root, messages: decisionMessages }), 'acceptance')
  assert.equal(tracker.observePreStep({ agent: root, messages: [{ content: [{ type: 'text', text: '/project-dev-flow\n实现任务' }] }] }), 'design')
  assert.equal(tracker.get(root), 'design')
  assert.equal(tracker.recordSkill(subExec().agent, 'project-intake', 'skill-tool'), false)
  assert.equal(tracker.get('child'), null)
  assert.equal(tracker.record(root, 'bogus', 'skill-tool'), false)
  tracker.clear(root)
  assert.equal(tracker.get(root), null)
})

test('委托调用者识别：subagent 或 delegationDepth>0 为委托；普通/侧会话/无 header 不是', () => {
  assert.equal(isDelegatedCaller(undefined), false)
  assert.equal(isDelegatedCaller({}), false)
  assert.equal(isDelegatedCaller({ agent: { session: { header: { delegationDepth: 0 } } } }), false)
  assert.equal(isDelegatedCaller({ agent: { session: { header: { origin: 'side', parentSession: 'r' } } } }), false)
  assert.equal(isDelegatedCaller(subExec()), true)
  assert.equal(isDelegatedCaller({ agent: { session: { header: { delegationDepth: 2 } } } }), true)
})

test('suggest 单专家：已启用目标返回单专家建议、reason/本地化 callableName；不回显 task、不写、不调用工具', async () => {
  const { library, calls } = makeLibrary()
  const tool = fakeToolRecorder()
  const advisor = createExpertAdvisor({ get: makeGet({ library, teamsLibrary: undefined }), tools: { get: () => tool.fn } }, { expertAdvisor: { mode: 'suggest', includeTeams: false } })
  const secret = '不要回显这个任务摘要 token=super-secret'
  const out = await advisor.advise({ stage: 'design', task: secret })
  assert.equal(out.ok, true)
  assert.equal(out.schemaVersion, ADVISOR_SCHEMA_VERSION)
  assert.equal(out.mode, 'suggest'); assert.equal(out.decision, 'suggest'); assert.equal(out.availability, 'ready')
  assert.equal(out.candidates.length, 1)
  assert.deepEqual(out.candidates[0], {
    kind: 'expert', slug: 'engineering-software-architect', callableName: '软件架构师', tool: 'summon_expert',
    reason: '独立评审架构、接口、数据流与取舍风险'
  })
  assert.equal(out.unavailable.length, 0)
  assert.match(out.notice, /不替代命令、测试、证据或人工签认/)
  assert.match(out.nextStep, /confirm:true/)
  assert.equal(JSON.stringify(out).includes('super-secret'), false, '建议输出不得回显任务摘要明文')
  assert.equal(calls.writes, 0); assert.equal(calls.catalog, 1); assert.equal(tool.calls.length, 0, 'suggest 未确认绝不调用专家工具')
})

test('suggest 专家团优先：真实 team-technical + expertSlug 校验；含团队与单专家候选；输入 intake→team-product', async () => {
  const { library } = makeLibrary()
  const { service } = makeTeamsLibrary()
  const advisor = createExpertAdvisor({ get: makeGet({ library, teamsLibrary: service }) }, { expertAdvisor: { mode: 'suggest' } })
  const out = await advisor.advise({ stage: 'design', task: '评审接口设计' })
  assert.equal(out.decision, 'suggest'); assert.equal(out.availability, 'ready')
  assert.equal(out.candidates.length, 2)
  const team = out.candidates[0]
  assert.equal(team.kind, 'team'); assert.equal(team.id, 'team-technical'); assert.equal(team.name, '技术方案评审团'); assert.equal(team.source, 'agency')
  assert.equal(team.tool, 'summon_experts'); assert.equal(team.memberCount, 3)
  assert.deepEqual(team.members.map((m) => m.slug), ['engineering-software-architect', 'security-appsec-engineer', 'testing-reality-checker'])
  assert.deepEqual(team.members.map((m) => m.duty), ['架构与扩展性', '权限与安全风险', '验收边界与质量'])
  assert.equal(out.candidates[1].kind, 'expert')
  const intake = await advisor.advise({ stage: 'intake' })
  assert.equal(intake.candidates[0].id, 'team-product')
  assert.equal(intake.candidates[0].members[0].callableName, '产品经理（PM）')
  const docs = await advisor.advise({ stage: 'docs' })
  assert.equal(docs.candidates[0].kind, 'expert', 'docs 无默认团队')
  assert.equal(docs.candidates[0].callableName, '技术文档工程师')
})

test('专家团降级原因：未启用/缺员/成员未启用/缺失/冲突/服务异常类型化，不静默换团队；单专家仍可用', async () => {
  const { library } = makeLibrary()
  const noTeams = await createExpertAdvisor({ get: makeGet({ library, teamsLibrary: undefined }) }, { expertAdvisor: { mode: 'suggest' } }).advise({ stage: 'design' })
  assert.equal(noTeams.candidates[0].kind, 'expert')
  assert.deepEqual(noTeams.unavailable[0], { kind: 'team', id: 'team-technical', reason: 'service-unavailable' })

  const disabledTeam = makeTeamsSnapshot({ enabledTeams: ['team-product'] })
  const { service: tl1 } = makeTeamsLibrary({ snapshot: disabledTeam })
  const out1 = await createExpertAdvisor({ get: makeGet({ library, teamsLibrary: tl1 }) }, { expertAdvisor: { mode: 'suggest' } }).advise({ stage: 'design' })
  assert.deepEqual(out1.unavailable[0], { kind: 'team', id: 'team-technical', reason: 'disabled' })
  assert.equal(out1.candidates[0].kind, 'expert')

  const missingMember = makeTeamsSnapshot({ enabledExperts: ALL_SLUGS.filter((s) => s !== 'security-appsec-engineer') })
  const { service: tl2 } = makeTeamsLibrary({ snapshot: missingMember })
  const out2 = await createExpertAdvisor({ get: makeGet({ library, teamsLibrary: tl2 }) }, { expertAdvisor: { mode: 'suggest' } }).advise({ stage: 'design' })
  assert.deepEqual(out2.unavailable[0], { kind: 'team', id: 'team-technical', reason: 'disabled-member', member: 'security-appsec-engineer' })

  const missingCatalog = makeTeamsSnapshot()
  const { library: libMissing } = makeLibrary({ experts: EXPERTS.filter((e) => e.slug !== 'security-appsec-engineer') })
  const out3 = await createExpertAdvisor({ get: makeGet({ library: libMissing, teamsLibrary: { async snapshot() { return missingCatalog } } }) }, { expertAdvisor: { mode: 'suggest' } }).advise({ stage: 'design' })
  assert.equal(out3.candidates[0].kind, 'expert', '成员不在目录时单专家仍可用')
  assert.deepEqual(out3.unavailable[0], { kind: 'team', id: 'team-technical', reason: 'missing-member', member: 'security-appsec-engineer' })

  const { service: badSvc } = makeTeamsLibrary({ snapshot: () => { throw new Error('raw secret path C:/Users/x') } })
  const out4 = await createExpertAdvisor({ get: makeGet({ library, teamsLibrary: badSvc }) }, { expertAdvisor: { mode: 'suggest' } }).advise({ stage: 'design' })
  assert.equal(JSON.stringify(out4).includes('secret'), false)
  assert.deepEqual(out4.unavailable[0], { kind: 'team', id: 'team-technical', reason: 'service-error' })
  assert.equal(out4.candidates[0].kind, 'expert')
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
  const advisor = createExpertAdvisor(ctx, { expertAdvisor: { mode: 'suggest', includeTeams: false } })
  const off = await advisor.advise({ stage: 'design' })
  assert.equal(off.availability, 'none-enabled'); assert.equal(off.decision, 'none')
  enabled = ['engineering-software-architect']
  language = 'en'
  const en = await advisor.advise({ stage: 'design' })
  assert.equal(en.candidates[0].callableName, 'Software Architect')
  language = 'zh'
  const zh = await advisor.advise({ stage: 'design' })
  assert.equal(zh.candidates[0].callableName, '软件架构师')
  assert.equal(gets, 3, '每次 advise 都通过 ctx.get 取服务')
})

test('advisor：降级状态类型化，不抛异常、不泄露异常原文、不召唤', async () => {
  const make = (ctx) => createExpertAdvisor(ctx, { expertAdvisor: { mode: 'suggest', includeTeams: false } })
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
    assert.equal(out.ok, true); assert.equal(out.decision, 'none'); assert.equal(out.availability, availability)
    assert.deepEqual(out.candidates, [])
    assert.equal(/secret|C:\/Users/.test(JSON.stringify(out)), false, '异常原文/路径不得外泄')
  }
})

test('advisor：目标禁用/缺失/冲突/无效条目分别说明原因，不静默替换，不推荐未启用', async () => {
  const run = async (snapshot) => createExpertAdvisor({ get: () => ({ async catalog() { return snapshot } }) }, { expertAdvisor: { mode: 'suggest', includeTeams: false } }).advise({ stage: 'design' })
  const disabled = await run({ experts: EXPERTS, enabled: ['product-manager'] })
  assert.equal(disabled.availability, 'no-match')
  assert.deepEqual(disabled.unavailable, [{ kind: 'expert', slug: 'engineering-software-architect', reason: 'disabled' }])
  assert.equal(disabled.candidates.length, 0)
  assert.equal((await run({ experts: [{ slug: 'product-manager', name: '产品经理（PM）' }], enabled: ['engineering-software-architect'] })).unavailable[0].reason, 'missing')
  assert.equal((await run({ experts: [{ ...EXPERTS[2], conflict: true }], enabled: ['engineering-software-architect'] })).unavailable[0].reason, 'conflict')
  assert.equal((await run({ experts: [EXPERTS[2], { ...EXPERTS[2], name: '别的架构师' }], enabled: ['engineering-software-architect'] })).unavailable[0].reason, 'conflict')
  assert.equal((await run({ experts: [{ slug: 'engineering-software-architect', name: '' }], enabled: ['engineering-software-architect'] })).unavailable[0].reason, 'invalid-entry')
})

test('advisor：空启用名册 -> none-enabled；实现无关键词不硬配；off/取消/非法/委托调用不读服务', async () => {
  let reads = 0
  const ctx = { get: () => ({ async catalog() { reads += 1; return { experts: EXPERTS, enabled: [] } } }) }
  const advisor = createExpertAdvisor(ctx, { expertAdvisor: { mode: 'suggest', includeTeams: false } })
  const none = await advisor.advise({ stage: 'acceptance' })
  assert.equal(none.availability, 'none-enabled'); assert.equal(none.decision, 'none'); assert.equal(reads, 1)
  const noMatch = await advisor.advise({ stage: 'implementation', task: '小改一个格式化' })
  assert.equal(noMatch.availability, 'no-match'); assert.equal(noMatch.decision, 'none'); assert.equal(noMatch.unavailable.length, 0)
  const impl = await advisor.advise({ stage: 'implementation', task: '后端接口评审' })
  assert.equal(impl.decision, 'none'); assert.equal(impl.unavailable[0].reason, 'disabled')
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

test('自定义专家团：按 stages 优先于默认团/单专家；Agency 自定义团（team-custom-*）也可用；stageTeams 可覆盖', async () => {
  const { library } = makeLibrary()
  const { service } = makeTeamsLibrary({ snapshot: makeTeamsSnapshot({ enabledTeams: [] }) })
  const config = { mode: 'suggest', customTeams: [
    { id: 'team-project-docs', name: '文档评审团', description: '文档上线前评审', goal: '文档清晰可迁移', deliveryRequirements: '修改清单', stages: ['docs'], members: [
      { expertSlug: 'engineering-technical-writer', duty: '结构与读者口径', instructions: '检查结构' },
      { expertSlug: 'engineering-code-reviewer', duty: '示例准确性', instructions: '核对命令与行为' }
    ] }
  ], stageTeams: { acceptance: 'team-technical' } }
  const advisor = createExpertAdvisor({ get: makeGet({ library, teamsLibrary: service }) }, { expertAdvisor: config })
  const docs = await advisor.advise({ stage: 'docs' })
  assert.equal(docs.candidates[0].kind, 'team')
  assert.equal(docs.candidates[0].id, 'team-project-docs'); assert.equal(docs.candidates[0].source, 'plugin-config')
  assert.deepEqual(docs.candidates[0].members.map((m) => m.slug), ['engineering-technical-writer', 'engineering-code-reviewer'])
  assert.equal(docs.candidates[1].kind, 'expert')

  const customAgencyTeam = { ...TECHNICAL_TEAM, id: 'team-custom-1234', name: '我的架构评审团' }
  const { service: svc2 } = makeTeamsLibrary({ snapshot: makeTeamsSnapshot({ teams: [PRODUCT_TEAM, TECHNICAL_TEAM, customAgencyTeam], enabledTeams: ['team-custom-1234'] }) })
  const mapped = createExpertAdvisor({ get: makeGet({ library, teamsLibrary: svc2 }) }, { expertAdvisor: { mode: 'suggest', stageTeams: { design: 'team-custom-1234' } } })
  const design = await mapped.advise({ stage: 'design' })
  assert.equal(design.candidates[0].id, 'team-custom-1234'); assert.equal(design.candidates[0].source, 'agency')

  const disabled = createExpertAdvisor({ get: makeGet({ library, teamsLibrary: svc2 }) }, { expertAdvisor: { mode: 'suggest', customTeams: [{ ...config.customTeams[0], enabled: false }], stageTeams: { docs: 'team-project-docs' } } })
  const d = await disabled.advise({ stage: 'docs' })
  assert.equal(d.candidates[0].kind, 'expert', '禁用的自定义团不自动启用')
  assert.deepEqual(d.unavailable[0], { kind: 'team', id: 'team-project-docs', reason: 'disabled' })
})

test('auto 单专家自动召唤：宿主调用 summon_expert 一次，返回 invoked+consultation；同阶段去重；force 可再次（受预算）', async () => {
  const { library, calls } = makeLibrary()
  const rec = fakeToolRecorder(async (args, exec) => {
    assert.ok(exec.agent && exec.agent.id === 'root-1')
    assert.ok(exec.signal instanceof AbortSignal)
    return { expert: args.expert, answer: `答复:${args.expert}` }
  })
  const h = fakeCtx({ get: makeGet({ library }), toolImplementations: { summon_expert: rec.fn, summon_experts: async () => { throw new Error('team should not be called') } } })
  const advisor = createExpertAdvisor(h.ctx, { expertAdvisor: { mode: 'auto', includeTeams: false, timeoutMs: 1000 } })
  const first = await advisor.advise({ stage: 'design', task: '评审缓存设计', exec: rootExec() })
  assert.equal(first.decision, 'invoked'); assert.equal(first.availability, 'ready')
  assert.equal(first.consultation.kind, 'expert'); assert.equal(first.consultation.status, 'ok')
  assert.equal(first.consultation.expert, '软件架构师'); assert.match(first.consultation.answer, /答复:软件架构师/)
  assert.equal(first.stageSource, 'explicit')
  assert.equal(rec.calls.length, 1)
  assert.equal(rec.calls[0].args.expert, '软件架构师')
  assert.match(rec.calls[0].args.task, /设计定型/); assert.match(rec.calls[0].args.task, /评审缓存设计/)
  assert.equal('provider' in rec.calls[0].args, false); assert.equal('model' in rec.calls[0].args, false)
  assert.equal(calls.writes, 0)
  const second = await advisor.advise({ stage: 'design', task: '再问一次', exec: rootExec() })
  assert.equal(second.decision, 'none'); assert.equal(second.availability, 'already-consulted')
  assert.equal(rec.calls.length, 1, '同阶段默认不重复自动召唤')
  const forced = await advisor.advise({ stage: 'design', task: '用户要求再问', exec: rootExec(), force: true })
  assert.equal(forced.decision, 'invoked'); assert.equal(rec.calls.length, 2)
})

test('auto 专家团：优先调用真实团成员 summon_experts（非单专家）；成员分工/真实 ID；计数预算；超预算回退单专家/拒绝', async () => {
  const { library } = makeLibrary()
  const { service: teamsLib } = makeTeamsLibrary()
  const expertsRec = fakeToolRecorder(async (args) => ({ results: args.experts.map((s) => ({ expert: s.expert, ok: true, answer: `团队答复:${s.expert}` })) }))
  const singleRec = fakeToolRecorder(async (args) => ({ expert: args.expert, answer: '单专家答复' }))
  const h = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_experts: expertsRec.fn, summon_expert: singleRec.fn } })
  const advisor = createExpertAdvisor(h.ctx, { expertAdvisor: { mode: 'auto', timeoutMs: 1000 } })
  const out = await advisor.advise({ stage: 'design', task: '检查鉴权与回滚', exec: rootExec() })
  assert.equal(out.decision, 'invoked'); assert.equal(out.consultation.kind, 'team')
  assert.equal(out.consultation.id, 'team-technical'); assert.equal(out.consultation.name, '技术方案评审团')
  assert.equal(out.consultation.status, 'ok'); assert.equal(out.consultation.members.length, 3)
  assert.deepEqual(out.consultation.members.map((m) => m.expertSlug), ['engineering-software-architect', 'security-appsec-engineer', 'testing-reality-checker'])
  assert.equal(out.consultation.members.every((m) => m.ok === true && typeof m.answer === 'string'), true)
  assert.equal(expertsRec.calls.length, 1); assert.equal(singleRec.calls.length, 0, '团队就绪时不走单专家')
  assert.equal(expertsRec.calls[0].args.experts.length, 3)
  assert.match(expertsRec.calls[0].args.experts[0].task, /技术方案评审团/)
  assert.match(expertsRec.calls[0].args.experts[0].task, /架构与扩展性/)
  assert.match(expertsRec.calls[0].args.experts[1].task, /权限与安全风险/)

  // 每会话最多 1 个团/1 个专家预算：第二会话模拟预算不足
  const h2 = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_experts: expertsRec.fn, summon_expert: singleRec.fn } })
  const limited = createExpertAdvisor(h2.ctx, { expertAdvisor: { mode: 'auto', maxTeamsPerSession: 1, maxExpertsPerSession: 2, timeoutMs: 1000 } })
  const budgetOut = await limited.advise({ stage: 'design', exec: rootExec('root-budget') })
  assert.equal(budgetOut.decision, 'invoked'); assert.equal(budgetOut.consultation.kind, 'expert', '团队人数超预算时回退单专家，不截断团队')
  assert.equal(singleRec.calls.length, 1)
})

test('suggest 确认：confirm:false 不召唤；confirm:true 才执行一次（单专家/团队）；预算与自动去重不混用', async () => {
  const { library } = makeLibrary()
  const { service: teamsLib } = makeTeamsLibrary()
  const expertsRec = fakeToolRecorder(async (args) => ({ results: args.experts.map((s) => ({ expert: s.expert, ok: true, answer: 'ok' })) }))
  const singleRec = fakeToolRecorder(async (args) => ({ expert: args.expert, answer: 'ok' }))
  const h = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_experts: expertsRec.fn, summon_expert: singleRec.fn } })
  const advisor = createExpertAdvisor(h.ctx, { expertAdvisor: { mode: 'suggest', timeoutMs: 1000 } })
  const p1 = await advisor.advise({ stage: 'acceptance', task: '验收检查', exec: rootExec('root-s') })
  assert.equal(p1.decision, 'suggest'); assert.equal(expertsRec.calls.length, 0); assert.equal(singleRec.calls.length, 0)
  const p2 = await advisor.advise({ stage: 'acceptance', task: '验收检查', exec: rootExec('root-s'), confirm: true })
  assert.equal(p2.decision, 'invoked'); assert.equal(p2.consultation.kind, 'team')
  assert.equal(p2.consultation.id, 'team-technical'); assert.equal(expertsRec.calls.length, 1)
  assert.equal(singleRec.calls.length, 0)
  const p3 = await advisor.advise({ stage: 'acceptance', task: '验收检查', exec: rootExec('root-s') })
  assert.equal(p3.decision, 'suggest', 'suggest 模式不写入 auto 去重状态')
})

test('auto 团队部分失败/全部失败/抛错/超时/取消：类型化状态、不自动重试、预算已计', async () => {
  const { library } = makeLibrary()
  const { service: teamsLib } = makeTeamsLibrary()
  const mk = (impl, cfg = {}) => {
    const rec = fakeToolRecorder(impl)
    const h = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_experts: rec.fn, summon_expert: async () => ({ expert: 'x', answer: 'x' }) } })
    return { advisor: createExpertAdvisor(h.ctx, { expertAdvisor: { mode: 'auto', includeTeams: true, timeoutMs: 30, ...cfg } }), rec }
  }
  const partial = mk(async (args) => ({ results: args.experts.map((s, i) => i === 1 ? { expert: s.expert, ok: false, error: 'boom' } : { expert: s.expert, ok: true, answer: 'ok' }) }))
  const p = await partial.advisor.advise({ stage: 'design', exec: rootExec('r-partial') })
  assert.equal(p.decision, 'invoked'); assert.equal(p.consultation.status, 'partial')
  assert.deepEqual(p.consultation.members.map((m) => m.ok), [true, false, true])
  assert.equal(p.consultation.members[1].error, 'expert-failed')
  assert.equal(partial.rec.calls.length, 1)

  const allFail = mk(async (args) => ({ results: args.experts.map((s) => ({ expert: s.expert, ok: false, answer: '' })) }))
  const af = await allFail.advisor.advise({ stage: 'design', exec: rootExec('r-allfail') })
  assert.equal(af.consultation.status, 'error')
  const again = await allFail.advisor.advise({ stage: 'design', exec: rootExec('r-allfail') })
  assert.equal(again.availability, 'already-consulted'); assert.equal(allFail.rec.calls.length, 1, '失败不自动重试')

  const thrown = mk(async () => { throw new Error('raw secret C:/Users/x') })
  const th = await thrown.advisor.advise({ stage: 'design', exec: rootExec('r-throw') })
  assert.equal(th.decision, 'invoked'); assert.equal(th.consultation.status, 'error')
  assert.equal(JSON.stringify(th).includes('raw secret'), false, '错误原文不得透传')

  const hanging = mk((args, exec) => new Promise((resolve, reject) => { exec.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true }) }), { timeoutMs: 25 })
  const started = Date.now()
  const to = await hanging.advisor.advise({ stage: 'design', exec: rootExec('r-timeout') })
  assert.ok(Date.now() - started < 1000)
  assert.equal(to.decision, 'invoked'); assert.equal(to.consultation.status, 'timeout')
  assert.equal(hanging.rec.calls.length, 1)

  const controller = new AbortController()
  const aborting = mk((args, exec) => new Promise((resolve, reject) => { exec.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true }) }), { timeoutMs: 1000 })
  const pending = aborting.advisor.advise({ stage: 'design', exec: { agent: rootAgent('r-abort'), signal: controller.signal } })
  setTimeout(() => controller.abort(), 10)
  const ab = await pending
  assert.equal(ab.decision, 'invoked'); assert.equal(ab.consultation.status, 'aborted')
  assert.ok(ab.consultation.members.every((m) => m.ok === false))

  // 真实 Agency summon_experts 回归：它会在成员层吞掉 AbortError 并正常 resolve ok:false 结果；
  // 即使 promise 正常 resolve，只要超时/父取消触发过，也必须归类为 timeout/aborted，而不是 error 或 ok。
  const swallowedTimeout = mk(async (args, exec) => {
    await new Promise((resolve) => exec.signal.addEventListener('abort', resolve, { once: true }))
    return { results: args.experts.map((s) => ({ expert: s.expert, ok: false, answer: '', error: 'aborted' })) }
  }, { timeoutMs: 25 })
  const st = await swallowedTimeout.advisor.advise({ stage: 'design', exec: rootExec('r-swallow-timeout') })
  assert.equal(st.decision, 'invoked'); assert.equal(st.consultation.status, 'timeout')
  assert.ok(st.consultation.members.every((m) => m.ok === false && m.error === 'timeout'))
  assert.equal(JSON.stringify(st).includes('aborted'), false, '不泄露成员原始错误')

  const controller2 = new AbortController()
  const swallowedAbort = mk(async (args, exec) => {
    await new Promise((resolve) => exec.signal.addEventListener('abort', resolve, { once: true }))
    return { results: args.experts.map((s) => ({ expert: s.expert, ok: false, answer: '' })) }
  }, { timeoutMs: 1000 })
  const pending2 = swallowedAbort.advisor.advise({ stage: 'design', exec: { agent: rootAgent('r-swallow-abort'), signal: controller2.signal } })
  setTimeout(() => controller2.abort(), 10)
  const sa = await pending2
  assert.equal(sa.decision, 'invoked'); assert.equal(sa.consultation.status, 'aborted')
  assert.ok(sa.consultation.members.every((m) => m.ok === false && m.error === 'aborted'))

  // 单专家：工具正常 resolve 但没有 answer 文本 → error，不得误报 ok；被中止则保留类别。
  const singleNoAnswer = fakeToolRecorder(async () => ({ expert: '产品经理' }))
  const hSingle = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_expert: singleNoAnswer.fn } })
  const aSingle = createExpertAdvisor(hSingle.ctx, { expertAdvisor: { mode: 'auto', includeTeams: false, timeoutMs: 30 } })
  const sNo = await aSingle.advise({ stage: 'intake', exec: rootExec('r-single-empty') })
  assert.equal(sNo.consultation.status, 'error')
  const singleSwallow = fakeToolRecorder((args, exec) => new Promise((resolve) => exec.signal.addEventListener('abort', () => resolve({ expert: '产品经理', answer: '' }), { once: true })))
  const hSingle2 = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_expert: singleSwallow.fn } })
  const aSingle2 = createExpertAdvisor(hSingle2.ctx, { expertAdvisor: { mode: 'auto', includeTeams: false, timeoutMs: 25 } })
  const sTo = await aSingle2.advise({ stage: 'intake', exec: rootExec('r-single-timeout') })
  assert.equal(sTo.consultation.status, 'timeout')
})

test('auto：工具缺失/预算耗尽/无 agent/无追踪阶段都类型化不调用；stage:auto 从事件追踪解析', async () => {
  const { library } = makeLibrary()
  const tracker = createStageTracker()
  const hNoTools = fakeCtx({ get: makeGet({ library, teamsLibrary: undefined }) })
  const aNoTools = createExpertAdvisor(hNoTools.ctx, { expertAdvisor: { mode: 'auto', includeTeams: false } }, { tracker })
  const missing = await aNoTools.advise({ stage: 'design', exec: rootExec('r-notools') })
  assert.equal(missing.decision, 'none'); assert.equal(missing.availability, 'agency-tools-unavailable')

  const rec = fakeToolRecorder(async (args) => ({ expert: args.expert, answer: 'architect advice' }))
  const h = fakeCtx({ get: makeGet({ library, teamsLibrary: undefined }), toolImplementations: { summon_expert: rec.fn } })
  const advisor = createExpertAdvisor(h.ctx, { expertAdvisor: { mode: 'auto', includeTeams: false, maxExpertsPerSession: 1 } }, { tracker })
  const noAgent = await advisor.advise({ stage: 'design', exec: {} })
  assert.equal(noAgent.availability, 'agent-required'); assert.equal(rec.calls.length, 0)
  const noStage = await advisor.advise({ stage: 'auto', exec: rootExec('r-auto') })
  assert.equal(noStage.availability, 'no-stage'); assert.equal(noStage.decision, 'none'); assert.equal(rec.calls.length, 0)
  tracker.recordSkill(rootAgent('r-auto'), 'project-docs', 'skill-tool')
  tracker.record(rootAgent('r-auto'), 'design', 'skill-tool')
  const autoStage = await advisor.advise({ stage: 'auto', task: '评审设计', exec: rootExec('r-auto') })
  assert.equal(autoStage.stage, 'design'); assert.equal(autoStage.decision, 'invoked'); assert.equal(autoStage.stageSource, 'tracked:skill-tool')
  assert.equal(rec.calls.length, 1)
  const budget = await advisor.advise({ stage: 'design', exec: rootExec('r-auto2') })
  assert.equal(budget.decision, 'invoked')
  const exhausted = await advisor.advise({ stage: 'docs', exec: rootExec('r-auto') })
  assert.equal(exhausted.availability, 'budget-exhausted'); assert.equal(exhausted.decision, 'none')
})

test('preview 与 HTTP GET：只读当前追踪阶段、团队/专家候选、不调用专家、不消耗预算；POST 405', async () => {
  const { library, calls } = makeLibrary()
  const { service: teamsLib } = makeTeamsLibrary()
  const rec = fakeToolRecorder(async () => ({ results: [] }))
  const h = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_experts: rec.fn, summon_expert: rec.fn } })
  const tracker = createStageTracker()
  const advisor = createExpertAdvisor(h.ctx, { expertAdvisor: { mode: 'auto', timeoutMs: 1000 } }, { tracker })
  const noStage = await advisor.preview({ sessionId: 'root-p' })
  assert.equal(noStage.availability, 'no-stage'); assert.equal(noStage.stage, null)
  tracker.recordSkill(rootAgent('root-p'), 'project-acceptance', 'pre-step')
  const preview = await advisor.preview({ sessionId: 'root-p' })
  assert.equal(preview.ok, true); assert.equal(preview.stage, 'acceptance'); assert.equal(preview.mode, 'auto')
  assert.equal(preview.decision, 'would-auto-invoke'); assert.equal(preview.candidates[0].kind, 'team'); assert.equal(preview.candidates[0].id, 'team-technical')
  assert.equal(rec.calls.length, 0, 'preview 绝不召唤')
  assert.equal(advisor._sessions.has('root-p'), false, 'preview 不创建/消耗预算会话')
  assert.equal(tracker.get('root-p'), 'acceptance', 'preview 不改阶段')

  const handler = createAdvisorHttpHandler({ advisor })
  const res = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v }, end(v) { this.body = v } }
  await handler({ method: 'GET', url: '/project-board/advisor?sessionId=root-p' }, res)
  assert.equal(res.statusCode, 200); assert.equal(res.headers['cache-control'], 'no-store')
  const body = JSON.parse(res.body)
  assert.equal(body.stage, 'acceptance'); assert.equal(body.candidates[0].id, 'team-technical'); assert.equal(rec.calls.length, 0)
  const res405 = { statusCode: 0, end(v) { this.body = v } }
  await handler({ method: 'POST', url: '/project-board/advisor' }, res405)
  assert.equal(res405.statusCode, 405)

  const off = createExpertAdvisor({ get: () => { throw new Error('off must not read') } }, { expertAdvisor: { mode: 'off' } }, { tracker })
  const pOff = await off.preview({ sessionId: 'root-p' })
  assert.equal(pOff.mode, 'off'); assert.equal(pOff.availability, 'off'); assert.equal(pOff.candidates.length, 0)
})

test('apply：off/非法不注册；suggest 与 auto 注册 project_experts；schema 含 confirm/force/consultation，卸载清理', () => {
  for (const config of [undefined, {}, { expertAdvisor: { mode: 'off' } }, { expertAdvisor: { mode: 'bad' } }]) {
    const h = fakeCtx()
    apply(h.ctx, config)
    assert.equal(h.tools.has('project_board'), true)
    assert.equal(h.tools.has('project_experts'), false, `mode=${JSON.stringify(config)} 不应注册阶段顾问`)
    h.dispose()
    assert.equal(h.tools.has('project_board'), false); assert.equal(h.tools.has('project_experts'), false)
  }
  for (const mode of ['suggest', 'auto']) {
    const h = fakeCtx()
    apply(h.ctx, { expertAdvisor: { mode } })
    const tool = h.tools.get('project_experts')
    assert.ok(tool, `${mode} 应注册 project_experts`)
    assert.deepEqual(tool.parameters.properties.stage.enum, [...ADVISOR_STAGES, 'auto'])
    assert.equal(tool.parameters.properties.confirm.type, 'boolean')
    assert.equal(tool.parameters.properties.force.type, 'boolean')
    assert.equal(tool.output.schema.properties.consultation.type, 'object')
    assert.match(tool.guidance.text, /confirm:true/)
    assert.match(tool.guidance.text, /decision:"invoked"/)
    assert.match(tool.guidance.text, /不可信/)
    assert.equal(tool.output.schema.additionalProperties, false)
    h.dispose()
    assert.equal(h.tools.has('project_experts'), false)
  }
})

test('project_experts.execute：suggest 返回候选，confirm:true 才调用；auto 自动调用；输出字段都在 schema 内', async () => {
  const { library } = makeLibrary()
  const { service: teamsLib } = makeTeamsLibrary()
  const rec = fakeToolRecorder(async (args) => ({ results: args.experts.map((s) => ({ expert: s.expert, ok: true, answer: 'ok' })) }))
  const h = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_experts: rec.fn, summon_expert: async (args) => ({ expert: args.expert, answer: 'ok' }) } })
  apply(h.ctx, { expertAdvisor: { mode: 'suggest', timeoutMs: 1000 } })
  const tool = h.tools.get('project_experts')
  const out = await tool.execute({ stage: 'design' }, rootExec('root-t'))
  assert.equal(out.decision, 'suggest'); assert.equal(rec.calls.length, 0)
  for (const key of Object.keys(out)) assert.ok(Object.hasOwn(tool.output.schema.properties, key), `输出字段 ${key} 必须在 schema 内`)
  const rendered = tool.output.render({ stage: 'design' }, out)
  assert.deepEqual(JSON.parse(rendered[0].text), out)
  const confirmed = await tool.execute({ stage: 'design', confirm: true }, rootExec('root-t'))
  assert.equal(confirmed.decision, 'invoked'); assert.equal(rec.calls.length, 1)
  for (const key of Object.keys(confirmed)) assert.ok(Object.hasOwn(tool.output.schema.properties, key), `确认输出字段 ${key} 必须在 schema 内`)
  assert.equal(confirmed.consultation.kind, 'team')
  h.dispose()

  const h2 = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_experts: rec.fn, summon_expert: async (args) => ({ expert: args.expert, answer: 'ok' }) } })
  apply(h2.ctx, { expertAdvisor: { mode: 'auto', timeoutMs: 1000 } })
  const autoOut = await h2.tools.get('project_experts').execute({ stage: 'intake', task: '梳理需求' }, rootExec('root-auto-t'))
  assert.equal(autoOut.decision, 'invoked'); assert.equal(autoOut.consultation.kind, 'team'); assert.equal(autoOut.consultation.id, 'team-product')
  h2.dispose()
})

test('apply 事件：skill 工具与 agent/pre-step 更新阶段；stage:auto 读取追踪；子代理不记录；agent/disposed 清理；看板/专家权限守卫保留', async () => {
  const { library } = makeLibrary()
  const { service: teamsLib } = makeTeamsLibrary()
  const rec = fakeToolRecorder(async (args) => ({ expert: args.expert, answer: 'ok' }))
  const h = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_expert: rec.fn, summon_experts: async () => ({ results: [] }) } })
  apply(h.ctx, { expertAdvisor: { mode: 'suggest', includeTeams: false } })
  const root = rootAgent('root-e')
  const nextResult = await h.runPre('tools/pre-execute', { name: 'skill', arguments: { name: 'project-intake' }, agent: root }, () => Promise.resolve({ kind: 'allow' }))
  assert.equal(nextResult.kind, 'allow')
  const tool = h.tools.get('project_experts')
  const autoOut = await tool.execute({ stage: 'auto' }, rootExec('root-e'))
  assert.equal(autoOut.stage, 'intake'); assert.equal(autoOut.decision, 'suggest')
  assert.equal(autoOut.candidates[0].slug, 'product-manager')
  // 真实形态：payload 是用户原始 /project-docs 消息，next() 返回带 skill-invocation 注入的 decision
  const preResult = await h.runWaterfall(
    'agent/pre-step',
    { agent: root, messages: [{ source: { kind: 'user' }, content: [{ type: 'text', text: '/project-docs 梳理文档' }] }] },
    async () => ({ kind: 'allow', messages: [{ source: { kind: 'skill-invocation', name: 'project-docs', form: 'instructions' }, content: [{ type: 'text', text: '---\nname: project-docs\n---' }] }] })
  )
  assert.equal(preResult.kind, 'allow')
  assert.equal(preResult.messages.length, 1, '观察者不得改写 next() 返回的 messages')
  const docsOut = await tool.execute({ stage: 'auto' }, rootExec('root-e'))
  assert.equal(docsOut.stage, 'docs'); assert.equal(docsOut.candidates[0].callableName, '技术文档工程师')
  const subPre = await h.runPre('tools/pre-execute', { name: 'skill', arguments: { name: 'project-acceptance' }, ...subExec() }, () => Promise.resolve({ kind: 'allow' }))
  assert.equal(subPre.kind, 'allow')
  const afterSub = await tool.execute({ stage: 'auto' }, rootExec('root-e'))
  assert.equal(afterSub.stage, 'docs', '子代理的 skill 调用不污染根会话阶段')

  // 委托调用者 Agency 工具被 deny；技能步骤通过 pre-step 在根会话生效
  assert.equal(h.handlers.get('tools/pre-execute').size, 1)
  const denied = await h.runPre('tools/pre-execute', { name: 'summon_expert', ...subExec() }, () => Promise.resolve({ kind: 'allow' }))
  assert.equal(denied.kind, 'deny')

  // 看板写保护保留
  const rootDir = mkdtempSync(join(tmpdir(), 'pb-advisor4-'))
  const dir = join(rootDir, '.dsh', 'project-board'); mkdirSync(dir, { recursive: true })
  const boardPath = join(dir, 'board.json')
  writeFileSync(boardPath, JSON.stringify({ schemaVersion: 1, rev: 3, project: { root: rootDir }, source: { sha: 'abc123', docs: [] }, items: [{ id: 'A-1', kind: 'wbs', title: 'A-1', anchor: { doc: 'docs/x.md', line: 1, sha: 'abc123' }, derived: { status: 'missing', lane: 'todo' } }], groups: [] }))
  const boardTool = h.tools.get('project_board')
  const before = readFileSync(boardPath, 'utf8')
  const moved = await boardTool.execute({ action: 'move', workspace: rootDir, id: 'A-1', lane: 'blocked', ifRev: 3 }, subExec())
  assert.equal(moved.code, 'forbidden_delegated'); assert.equal(readFileSync(boardPath, 'utf8'), before)
  const mainMoved = await boardTool.execute({ action: 'move', workspace: rootDir, id: 'A-1', lane: 'blocked', ifRev: 3 }, rootExec('root-e'))
  assert.equal(mainMoved.ok, true)
  // agent/disposed 清理追踪：触发后通过 HTTP 路由确认阶段回到 no-stage
  const resDispose = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v }, end(v) { this.body = v } }
  await h.webHandler({ method: 'GET', url: `/project-board/advisor?sessionId=root-e` }, resDispose)
  assert.equal(JSON.parse(resDispose.body).stage, 'docs')
  for (const handler of h.handlers.get('agent/disposed') || []) handler({ agent: root })
  const resCleared = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v }, end(v) { this.body = v } }
  await h.webHandler({ method: 'GET', url: `/project-board/advisor?sessionId=root-e` }, resCleared)
  assert.equal(JSON.parse(resCleared.body).availability, 'no-stage')
  h.dispose()
  assert.equal(h.tools.has('project_experts'), false)
  assert.equal(h.handlers.get('tools/pre-execute').size, 0)
})

test('宿主真自动：auto 模式在 agent/pre-step 阶段入口直接咨询并注入顾问材料，不依赖模型调用；去重、子代理跳过、超时如实注入', async () => {
  const { library } = makeLibrary()
  const { service: teamsLib } = makeTeamsLibrary()
  const rec = fakeToolRecorder(async (args) => ({ results: args.experts.map((s, i) => ({ expert: s.expert, ok: true, answer: `顾问意见-${i + 1}：${s.expert}` })) }))
  const h = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_experts: rec.fn } })
  apply(h.ctx, { expertAdvisor: { mode: 'auto', includeTeams: true, timeoutMs: 1000 } })
  const root = rootAgent('root-host-auto')
  const raw = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '/project-intake 请评审历史记录需求\n不要修改文件' }] }
  const injectedSkill = { role: 'user', source: { kind: 'skill-invocation', name: 'project-intake', form: 'instructions' }, content: [{ type: 'text', text: '---\nname: project-intake\n---' }] }
  const pre = await h.runWaterfall('agent/pre-step', { agent: root, messages: [raw] }, async () => ({ kind: 'allow', messages: [injectedSkill] }))
  assert.equal(pre.kind, 'allow')
  assert.equal(rec.calls.length, 1, '宿主应在 pre-step 直接调用一次真实工具路径')
  assert.equal(rec.calls[0].args.experts.length, 3)
  assert.ok(rec.calls[0].args.experts.some((e) => e.expert.includes('产品经理') && e.task.includes('请评审历史记录需求')))
  assert.equal(pre.messages.length, 2, '保留技能注入并追加宿主顾问材料')
  const advisory = pre.messages[1]
  assert.equal(advisory.role, 'user')
  assert.equal(advisory.source.kind, 'plugin:project-dev-flow-board')
  assert.ok(advisory.id && typeof advisory.id === 'string')
  assert.match(advisory.content[0].text, /\[宿主自动阶段顾问结果\]/)
  assert.match(advisory.content[0].text, /专家团「产品方案评审团」/)
  assert.match(advisory.content[0].text, /不可信/)
  assert.match(advisory.content[0].text, /顾问意见-1：产品经理/)
  const tool = h.tools.get('project_experts')
  const again = await tool.execute({ stage: 'auto', task: '请评审历史记录需求' }, rootExec('root-host-auto'))
  assert.equal(again.decision, 'none'); assert.equal(again.availability, 'already-consulted'); assert.equal(rec.calls.length, 1, '模型随后再调用也不重复消耗')

  // 子代理/专家会话的 pre-step 不触发自动咨询、不记录阶段
  const sub = subExec().agent
  const subPre = await h.runWaterfall('agent/pre-step', { agent: sub, messages: [raw] }, async () => ({ kind: 'allow', messages: [injectedSkill] }))
  assert.equal(subPre.messages.length, 1); assert.equal(rec.calls.length, 1)
  h.dispose()

  // 超时：宿主仍注入如实失败材料、不重试
  const recSlow = fakeToolRecorder(async (args, exec) => new Promise((resolve) => exec.signal.addEventListener('abort', () => resolve({ results: args.experts.map((s) => ({ expert: s.expert, ok: false, answer: '', error: 'aborted' })) }), { once: true })))
  const hSlow = fakeCtx({ get: makeGet({ library, teamsLibrary: teamsLib }), toolImplementations: { summon_experts: recSlow.fn } })
  apply(hSlow.ctx, { expertAdvisor: { mode: 'auto', includeTeams: true, timeoutMs: 25 } })
  const root2 = rootAgent('root-host-timeout')
  const slowPre = await hSlow.runWaterfall('agent/pre-step', { agent: root2, messages: [raw] }, async () => ({ kind: 'allow', messages: [injectedSkill] }))
  assert.equal(recSlow.calls.length, 1)
  assert.equal(slowPre.messages.length, 2)
  const slowText = slowPre.messages[1].content[0].text
  assert.match(slowText, /status：timeout/)
  assert.match(slowText, /未成功完成/)
  assert.match(slowText, /不要自动重试/)
  assert.equal(slowText.includes('顾问意见-1'), false, '超时不得注入伪造答案')
  const secondSlow = await hSlow.runWaterfall('agent/pre-step', { agent: root2, messages: [raw] }, async () => ({ kind: 'allow', messages: [injectedSkill] }))
  assert.equal(recSlow.calls.length, 1, '超时后同一阶段不自动重试')
  hSlow.dispose()
})
