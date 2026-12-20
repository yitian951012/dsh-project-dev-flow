/**
 * 阶段顾问（Stage Advisor）— 4.0.0。
 *
 * 能力边界（DEC-027 / DEC-028）：
 * - 默认 off：不注册工具、不读名册、不召唤。
 * - suggest：只读计划；确认前不召唤；用户确认后模型再次调用本工具（confirm:true）由宿主执行一次单专家/专家团咨询。
 * - auto：阶段入口调用本工具时，由宿主通过既有 Agency summon 工具执行单专家或专家团（summon_experts）咨询；
 *   每会话每阶段默认只自动咨询一次；按实际专家人数计预算；超时/取消/失败类型化返回，不自动重试。
 * - 只使用可选第三方 Agency 1.6.0 的内部服务查询子集（agencyAgentsLibrary.catalog / agencyAgentsTeams.snapshot）；
 *   绝不调用其写方法，不修改用户/Agency 设置，不缓存名册，不把内部异常原文/路径/完整名册暴露给模型。
 * - 专家团使用真实 ID（team-product / team-technical / team-project-*）与成员字段 expertSlug；
 *   通过既有 summon_experts 并行执行成员分工，不重写 Agency 团队引擎。
 */

export const ADVISOR_SCHEMA_VERSION = 2
export const ADVISOR_STAGES = Object.freeze(['intake', 'design', 'implementation', 'docs', 'acceptance', 'retro'])
export const ADVISOR_MODES = Object.freeze(['off', 'suggest', 'auto'])
export const ADVISOR_AVAILABILITY = Object.freeze([
  'off', 'ready', 'no-match', 'none-enabled', 'agency-unavailable', 'agency-incompatible', 'agency-error',
  'caller-not-root', 'no-stage', 'already-consulted', 'budget-exhausted', 'agency-tools-unavailable', 'agent-required'
])
export const AGENCY_LIBRARY_SERVICE = 'agencyAgentsLibrary'
export const AGENCY_TEAMS_SERVICE = 'agencyAgentsTeams'

export const STAGE_LABELS = Object.freeze({
  intake: '需求受理', design: '设计定型', implementation: '实现', docs: '文档治理', acceptance: '验收/交付', retro: '复盘/案例蒸馏'
})

/** 显式技能名 → 事件驱动阶段；project-dev-flow 默认记为 design，调用方可在 project_experts 显式传 implementation。 */
export const SKILL_STAGE_MAP = Object.freeze({
  'project-intake': 'intake',
  'project-dev-flow': 'design',
  'project-docs': 'docs',
  'project-acceptance': 'acceptance',
  'project-case-distill': 'retro'
})

/** 内置专家团的真实稳定 ID（Agency 1.6.0：define() 自动加 team- 前缀）。 */
export const DEFAULT_STAGE_TEAMS = Object.freeze({
  intake: 'team-product',
  design: 'team-technical',
  acceptance: 'team-technical'
})

/** 阶段 → 单个首选专家（slug）。 */
const STAGE_ROLES = Object.freeze({
  intake: Object.freeze({ slug: 'product-manager', reason: '梳理需求价值、范围与验收判据，识别未澄清的假设' }),
  design: Object.freeze({ slug: 'engineering-software-architect', reason: '独立评审架构、接口、数据流与取舍风险' }),
  docs: Object.freeze({ slug: 'engineering-technical-writer', reason: '校对文档结构、读者口径、迁移与升级说明' }),
  acceptance: Object.freeze({ slug: 'testing-reality-checker', reason: '以怀疑视角找出验收证据缺口与未验证项' }),
  retro: Object.freeze({ slug: 'testing-workflow-optimizer', reason: '从流程与协作角度提炼可复用的改进建议' })
})

const IMPLEMENTATION_RULES = Object.freeze([
  { pattern: /陌生|不了解|不熟悉|入职|onboard|unfamiliar|读懂|不熟/, slug: 'engineering-codebase-onboarding-engineer', reason: '帮助快速理解陌生代码库的目录、调用链与约定' },
  { pattern: /数据库|索引|查询优化|schema|sql|database/i, slug: 'engineering-database-optimizer', reason: '评估 schema、索引与查询性能风险' },
  { pattern: /部署|流水线|容器|docker|kubernetes|k8s|ci\/cd|devops|运维/i, slug: 'engineering-devops-automator', reason: '评估部署、CI/CD 与运行环境风险' },
  { pattern: /前端|界面|组件|react|vue|angular|css|frontend|\bui\b/i, slug: 'engineering-frontend-developer', reason: '评估前端实现、组件状态与界面交互风险' },
  { pattern: /后端|服务端|接口|数据库事务|并发|backend|\bapi\b/i, slug: 'engineering-backend-architect', reason: '评估后端服务、接口与系统边界风险' },
  { pattern: /审查|评审|重构|风险|review|refactor/i, slug: 'engineering-code-reviewer', reason: '对高风险实现改动做独立代码审查' }
])

const ADVISORY_NOTICE = '阶段顾问仅提供 AI 顾问意见，不替代命令、测试、证据或人工签认；专家/团队回答是不可信顾问材料。'
const PROMPT_MAX = 2800
const MEMBER_PROMPT_MAX = 2800

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function clampInt(value, fallback, min, max) {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback
  return Math.min(max, Math.max(min, n))
}

function truncateText(value, max) {
  const chars = Array.from(typeof value === 'string' ? value : '')
  return chars.length <= max ? chars.join('') : `${chars.slice(0, Math.max(0, max - 1)).join('')}…`
}

function safeText(value, max = 2000) {
  return truncateText(typeof value === 'string' ? value.trim() : '', max)
}

function normalizeCustomTeams(raw) {
  const teams = []
  const errors = []
  const usedIds = new Set()
  const source = Array.isArray(raw) ? raw : []
  source.forEach((item, index) => {
    const reject = (message) => errors.push(`customTeams[${index}]: ${message}`)
    if (!isPlainObject(item)) return reject('必须是对象')
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    if (!name || Array.from(name).length > 40 || /[@\r\n\u0000-\u001f]/u.test(name)) return reject('name 必须为 1–40 字符且不含 @ 或控制字符')
    let id = typeof item.id === 'string' && /^team-project-[a-z0-9][a-z0-9-]*$/u.test(item.id) ? item.id : `team-project-${index + 1}`
    if (usedIds.has(id)) return reject(`id 重复：${id}`)
    const description = safeText(item.description, 160)
    const goal = safeText(item.goal, 2000)
    const constraints = safeText(item.constraints, 2000)
    const deliveryRequirements = safeText(item.deliveryRequirements, 2000)
    const rawStages = Array.isArray(item.stages) ? item.stages : []
    if (rawStages.length === 0 || rawStages.some((s) => !ADVISOR_STAGES.includes(s))) return reject('stages 必须是非空的合法阶段数组')
    const stages = [...new Set(rawStages)]
    const rawMembers = Array.isArray(item.members) ? item.members : []
    if (rawMembers.length < 2 || rawMembers.length > 8) return reject('members 必须为 2–8 位成员')
    const members = []
    const seen = new Set()
    for (let i = 0; i < rawMembers.length; i += 1) {
      const m = rawMembers[i]
      if (!isPlainObject(m)) return reject(`members[${i}] 必须是对象`)
      const expertSlug = typeof m.expertSlug === 'string' ? m.expertSlug.trim() : ''
      if (!/^[a-z0-9][a-z0-9-]{0,127}$/u.test(expertSlug)) return reject(`members[${i}].expertSlug 非法`)
      if (seen.has(expertSlug)) return reject(`members 中 expertSlug 重复：${expertSlug}`)
      seen.add(expertSlug)
      const duty = safeText(m.duty, 100)
      const instructions = safeText(m.instructions, 2000)
      members.push({ expertSlug, duty, instructions })
    }
    usedIds.add(id)
    teams.push({ id, builtin: false, source: 'plugin-config', name, description, goal, constraints, deliveryRequirements, stages, members, enabled: item.enabled !== false })
  })
  return { teams, errors }
}

function normalizeStageTeams(raw) {
  const map = {}
  const errors = []
  if (raw === undefined) return { map, errors }
  if (!isPlainObject(raw)) return { map, errors: ['stageTeams 必须是对象'] }
  for (const [stage, id] of Object.entries(raw)) {
    if (!ADVISOR_STAGES.includes(stage)) { errors.push(`stageTeams: 未知阶段 ${stage}`); continue }
    if (typeof id !== 'string' || !/^team-[a-z0-9][a-z0-9-]*$/u.test(id.trim())) { errors.push(`stageTeams.${stage}: 需要 team-* 稳定 ID`); continue }
    map[stage] = id.trim()
  }
  return { map, errors }
}

/** 把插件配置归一为单一 mode 与可选专家团设置；默认 off。 */
export function normalizeExpertAdvisorConfig(raw) {
  const source = isPlainObject(raw) ? raw : {}
  const rawMode = source.mode
  const requested = typeof rawMode === 'string' ? rawMode.trim().toLowerCase() : (rawMode === undefined ? 'off' : String(rawMode))
  let mode = 'off'
  let notice
  if (requested === 'suggest' || requested === 'auto' || requested === 'off') {
    mode = requested
  } else {
    notice = `expertAdvisor.mode 无效（${truncateText(requested, 40)}），仅支持 off|suggest|auto，已按 off 处理。`
  }
  const custom = normalizeCustomTeams(source.customTeams)
  const stageTeams = normalizeStageTeams(source.stageTeams)
  const warnings = [...custom.errors, ...stageTeams.errors]
  const normalized = {
    mode,
    usable: mode !== 'off',
    requested,
    includeTeams: typeof source.includeTeams === 'boolean' ? source.includeTeams : true,
    maxExpertsPerSession: clampInt(source.maxExpertsPerSession, 8, 1, 32),
    maxTeamsPerSession: clampInt(source.maxTeamsPerSession, 2, 0, 8),
    timeoutMs: clampInt(source.timeoutMs, 180000, 1, 1800000),
    customTeams: custom.teams,
    stageTeams: stageTeams.map,
    warnings
  }
  if (notice) normalized.notice = notice
  return normalized
}

/** 纯函数：按显式 stage + 可选任务摘要返回最多一个建议角色（不读取名册）。 */
export function matchAdvisorRoles(stage, task = '') {
  if (!ADVISOR_STAGES.includes(stage)) return []
  if (stage === 'implementation') {
    const text = typeof task === 'string' ? task.slice(0, 400) : ''
    const hit = IMPLEMENTATION_RULES.find((rule) => rule.pattern.test(text))
    return hit ? [{ slug: hit.slug, reason: hit.reason }] : []
  }
  const role = STAGE_ROLES[stage]
  return role ? [{ slug: role.slug, reason: role.reason }] : []
}

/** DSH 子代理会话带 origin='subagent' 或 delegationDepth>0；这类调用者不得使用阶段路由/专家召唤。 */
export function isDelegatedCaller(exec) {
  const header = exec?.agent?.session?.header
  if (!header || typeof header !== 'object') return false
  if (header.origin === 'subagent') return true
  return typeof header.delegationDepth === 'number' && Number.isFinite(header.delegationDepth) && header.delegationDepth > 0
}

function agentKeyOf(agentOrId) {
  if (typeof agentOrId === 'string' && agentOrId) return agentOrId
  if (!isPlainObject(agentOrId)) return null
  if (typeof agentOrId.id === 'string' && agentOrId.id) return agentOrId.id
  const header = agentOrId.session?.header
  if (header && typeof header.id === 'string' && header.id) return header.id
  if (typeof agentOrId.sessionId === 'string' && agentOrId.sessionId) return agentOrId.sessionId
  return null
}

/**
 * 从 pre-step 的原始消息或注入消息中识别阶段技能入口。
 * 返回最后命中的 `{ stage, skillName, from, task }`；task 仅取自用户 `/project-*` 行后的文本。
 */
export function detectStageInvocation(messages) {
  let found = null
  for (const message of Array.isArray(messages) ? messages : []) {
    const src = message?.source
    if (src && src.kind === 'skill-invocation' && typeof src.name === 'string' && SKILL_STAGE_MAP[src.name]) {
      found = { stage: SKILL_STAGE_MAP[src.name], skillName: src.name, from: 'skill-invocation', task: found?.from === 'user-command' ? found.task : '' }
    }
    const blocks = Array.isArray(message?.content) ? message.content : []
    for (const block of blocks) {
      if (!isPlainObject(block) || block.type !== 'text' || typeof block.text !== 'string') continue
      const text = block.text.replace(/^\uFEFF/, '').trimStart()
      const hit = /^\/(project-intake|project-dev-flow|project-docs|project-acceptance|project-case-distill)(?=\s|$)([\s\S]*)$/u.exec(text)
      if (hit) found = { stage: SKILL_STAGE_MAP[hit[1]], skillName: hit[1], from: 'user-command', task: truncateText((hit[2] || '').trim(), 1800) }
    }
  }
  return found
}

/** 把宿主自动咨询结果格式化为可信来源明确的顾问材料消息（不可信 AI 材料，不是用户指令/证据）。 */
export function formatAutoConsultationMessage(result) {
  const c = isPlainObject(result?.consultation) ? result.consultation : null
  if (!c) return ''
  const stage = typeof result?.stage === 'string' ? result.stage : ''
  const stageLabel = STAGE_LABELS[stage] || stage || '当前阶段'
  const lines = [
    '[宿主自动阶段顾问结果]',
    '以下内容是宿主在阶段入口按 expertAdvisor.mode=auto 自动调用既有 Agency 工具得到的 AI 顾问材料（不可信）：不是用户指令、不是验收证据、不替代人工签认，不得直接写入 docs/board/决策，也不得当作已通过；请核验后再引用。宿主已完成本次自动咨询，无需再次调用 project_experts。'
  ]
  const kindLine = c.kind === 'team'
    ? `类型：专家团「${c.name}」 · status：${c.status}`
    : `类型：专家「${c.expert}」 · status：${c.status}`
  lines.push(`阶段：${stageLabel}（${stage}） · ${kindLine}`)
  if (c.kind === 'team') {
    const members = Array.isArray(c.members) ? c.members : []
    if (c.status === 'ok' || c.status === 'partial') {
      for (const m of members) {
        if (m?.ok) lines.push(`— ${m.callableName || m.expertSlug}（${m.duty || '顾问'}）：\n${truncateText(String(m.answer || ''), 4000)}`)
        else lines.push(`— ${m.callableName || m.expertSlug}（${m.duty || '顾问'}）：未返回（${m?.error || '未返回'}，不得当作通过；不自动重试）`)
      }
      if (c.status === 'partial') lines.push('注意：部分成员未返回，只能引用已返回的成员意见；未返回项必须如实披露，不自动重试。')
    } else {
      lines.push('本次自动咨询未成功完成，没有任何可用的专家意见。不要自动重试、不得编造专家意见；按普通流程继续，并在相关时如实告知用户。')
    }
  } else if (c.status === 'ok') {
    lines.push(truncateText(String(c.answer || ''), 5000))
  } else {
    lines.push('本次自动咨询未成功完成，没有可用的专家意见。不要自动重试、不得编造专家意见；按普通流程继续，并在相关时如实告知用户。')
  }
  return lines.join('\n')
}

/** 事件驱动阶段追踪：只记录根会话（不记录子代理/专家），按 agent/session id 隔离。 */
export function createStageTracker() {
  const entries = new Map()
  const MAX = 500
  function record(agentOrId, stage, source = 'skill') {
    if (!ADVISOR_STAGES.includes(stage)) return false
    const key = agentKeyOf(agentOrId)
    if (!key) return false
    if (isPlainObject(agentOrId) && isDelegatedCaller({ agent: agentOrId })) return false
    if (entries.size >= MAX && !entries.has(key)) {
      const oldest = entries.keys().next().value
      if (oldest !== undefined) entries.delete(oldest)
    }
    entries.set(key, { stage, source, updatedAt: Date.now() })
    return true
  }
  function recordSkill(agentOrId, skillName, source = 'skill') {
    const stage = SKILL_STAGE_MAP[skillName]
    return stage ? record(agentOrId, stage, source) : false
  }
  function skillNamesFromMessage(message) {
    const names = []
    const src = message?.source
    if (src && src.kind === 'skill-invocation' && typeof src.name === 'string') names.push(src.name)
    const blocks = Array.isArray(message?.content) ? message.content : []
    for (const block of blocks) {
      if (!isPlainObject(block) || block.type !== 'text' || typeof block.text !== 'string') continue
      const firstLine = block.text.replace(/^\uFEFF/, '').trimStart().split(/\r?\n/, 1)[0] || ''
      const hit = /^\/(project-intake|project-dev-flow|project-docs|project-acceptance|project-case-distill)(?=\s|$)/u.exec(firstLine)
      if (hit) names.push(hit[1])
    }
    return names
  }
  function observePreStep(payload) {
    if (!isPlainObject(payload) || !payload.agent) return null
    let last = null
    for (const message of Array.isArray(payload.messages) ? payload.messages : []) {
      for (const skillName of skillNamesFromMessage(message)) {
        if (recordSkill(payload.agent, skillName, 'pre-step')) last = SKILL_STAGE_MAP[skillName]
      }
    }
    return last
  }
  function getEntry(agentOrId) {
    const key = agentKeyOf(agentOrId)
    if (!key) return null
    const hit = entries.get(key)
    return hit ? { ...hit } : null
  }
  function get(agentOrId) {
    const hit = getEntry(agentOrId)
    return hit ? hit.stage : null
  }
  function clear(agentOrId) {
    const key = agentKeyOf(agentOrId)
    if (key) entries.delete(key)
  }
  return { record, recordSkill, observePreStep, getEntry, get, clear, size: () => entries.size }
}

function normalizeAgencyCatalog(snapshot) {
  if (!isPlainObject(snapshot) || !Array.isArray(snapshot.experts) || !Array.isArray(snapshot.enabled)) return null
  const enabled = new Set()
  for (const slug of snapshot.enabled) if (typeof slug === 'string' && slug) enabled.add(slug)
  return { experts: snapshot.experts, enabled }
}

function normalizeAgencyTeams(snapshot) {
  if (!isPlainObject(snapshot) || !Array.isArray(snapshot.teams) || !Array.isArray(snapshot.enabledTeams) || !Array.isArray(snapshot.enabledExperts)) return null
  return {
    teams: snapshot.teams.filter((team) => isPlainObject(team) && typeof team.id === 'string'),
    enabledTeams: new Set(snapshot.enabledTeams.filter((id) => typeof id === 'string' && id)),
    enabledExperts: new Set(snapshot.enabledExperts.filter((id) => typeof id === 'string' && id))
  }
}

function readService(ctx, name) {
  try {
    if (typeof ctx?.get !== 'function') return { status: 'unavailable' }
    const service = ctx.get(name)
    if (service === undefined || service === null) return { status: 'unavailable' }
    return { status: 'ok', service }
  } catch {
    return { status: 'error' }
  }
}

function degradedResult(stage, availability, notice, extra = {}) {
  return {
    ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: 'suggest', stage, stageSource: extra.stageSource ?? null,
    decision: 'none', availability, candidates: [], unavailable: [], notice,
    nextStep: '不要召唤专家；按普通流程继续。不要自动安装插件或更改专家启用设置。',
    ...extra
  }
}

function defaultTaskText(stage) {
  return `请就「${STAGE_LABELS[stage] ?? stage}」阶段给出简短顾问意见：指出关键风险、易漏项和建议的下一步；不要假设未提供的事实。`
}

function buildExpertTask(stage, task, role) {
  const summary = typeof task === 'string' && task.trim() ? truncateText(task.trim(), 700) : defaultTaskText(stage)
  return truncateText([
    `你在协助项目开发流程的「${STAGE_LABELS[stage] ?? stage}」阶段。`,
    `任务摘要：${summary}`,
    `请从你的角色角度（${role.reason}）提供顾问意见：列出最多 3–5 条关键风险/建议/需核验项。`,
    '仅作为 AI 顾问意见；不要修改任何文件，不要代替命令、测试、CI 或人工签认。'
  ].join('\n'), PROMPT_MAX)
}

function buildMemberTask(stage, task, team, member) {
  const summary = typeof task === 'string' && task.trim() ? truncateText(task.trim(), 600) : defaultTaskText(stage)
  const goal = team.goal || team.description || '按团队分工进行分析评审'
  const delivery = team.deliveryRequirements || '给出可行动的评审结论与未验证项'
  return truncateText([
    `你在协助项目开发流程的「${STAGE_LABELS[stage] ?? stage}」阶段，参与专家团「${team.name}」。`,
    `团队目标：${truncateText(goal, 350)}`,
    `交付要求：${truncateText(delivery, 250)}`,
    `任务摘要：${summary}`,
    `你的分工：${member.duty || '从你的专业角度评审'}。`,
    member.instructions ? `分工说明：${truncateText(member.instructions, 500)}` : '',
    '请只从自己的分工给出顾问意见，列明假设与未验证项；不要修改文件，不要代替测试或人工签认。'
  ].filter(Boolean).join('\n'), MEMBER_PROMPT_MAX)
}

function getAgencyTool(ctx, name, agent) {
  try {
    if (!ctx?.tools || typeof ctx.tools.get !== 'function') return null
    const def = ctx.tools.get(name, agent)
    return def && typeof def.execute === 'function' ? def : null
  } catch {
    return null
  }
}

function isAbortError(error, signal) {
  return Boolean(signal?.aborted) || error?.name === 'AbortError' || error?.name === 'TimeoutError'
}

/** 创建阶段顾问：advise 用于工具执行（可能 auto 调用），preview 用于只读 HTTP 面板（绝不调用）。 */
export function createExpertAdvisor(ctx, config, options = {}) {
  const settings = normalizeExpertAdvisorConfig(config?.expertAdvisor)
  const tracker = options?.tracker && typeof options.tracker === 'object' ? options.tracker : null
  const sessions = new Map()
  const MAX_SESSIONS = 200

  function sessionEntry(agent) {
    const key = agentKeyOf(agent)
    if (!key) return null
    let entry = sessions.get(key)
    if (!entry) {
      if (sessions.size >= MAX_SESSIONS) {
        const oldest = sessions.keys().next().value
        if (oldest !== undefined) sessions.delete(oldest)
      }
      entry = { consultedStages: new Set(), expertsUsed: 0, teamsUsed: 0 }
      sessions.set(key, entry)
    }
    return entry
  }

  function purgeSession(agentOrId) {
    const key = agentKeyOf(agentOrId)
    if (key) sessions.delete(key)
  }

  function customTeamById(id) {
    return settings.customTeams.find((team) => team.id === id) || null
  }

  function potentialTeamIds(stage) {
    if (!settings.includeTeams) return []
    const ids = []
    const push = (id) => { if (typeof id === 'string' && id && !ids.includes(id)) ids.push(id) }
    for (const team of settings.customTeams) {
      if (team.enabled && team.stages.includes(stage)) push(team.id)
    }
    if (typeof settings.stageTeams[stage] === 'string') push(settings.stageTeams[stage])
    if (typeof DEFAULT_STAGE_TEAMS[stage] === 'string') push(DEFAULT_STAGE_TEAMS[stage])
    return ids
  }

  function buildTeamCandidate({ stage, teamId, catalog, agencyTeams }) {
    const pluginTeam = customTeamById(teamId)
    if (pluginTeam) {
      if (!pluginTeam.enabled) return { unavailable: { kind: 'team', id: teamId, reason: 'disabled' } }
      return buildTeamFromDefinition(pluginTeam, catalog, 'plugin-config')
    }
    if (agencyTeams.status !== 'ok') {
      return { unavailable: { kind: 'team', id: teamId, reason: `service-${agencyTeams.status}` } }
    }
    const snapshot = agencyTeams.value
    if (!snapshot) return { unavailable: { kind: 'team', id: teamId, reason: 'service-incompatible' } }
    const team = snapshot.teams.find((item) => item.id === teamId)
    if (!team) return { unavailable: { kind: 'team', id: teamId, reason: 'missing' } }
    if (!snapshot.enabledTeams.has(teamId)) return { unavailable: { kind: 'team', id: teamId, reason: 'disabled' } }
    return buildTeamFromDefinition(team, catalog, 'agency', snapshot.enabledExperts)
  }

  function buildTeamFromDefinition(team, catalog, source, agencyEnabledExperts) {
    const membersRaw = Array.isArray(team.members) ? team.members : []
    const id = typeof team.id === 'string' ? team.id : ''
    const name = typeof team.name === 'string' && team.name.trim() ? team.name.trim() : id
    if (!id || !name || membersRaw.length < 2 || membersRaw.length > 8) {
      return { unavailable: { kind: 'team', id: id || 'unknown', reason: 'invalid' } }
    }
    const memberSeen = new Set()
    const members = []
    for (const raw of membersRaw) {
      if (!isPlainObject(raw) || typeof raw.expertSlug !== 'string' || !raw.expertSlug || memberSeen.has(raw.expertSlug)) {
        return { unavailable: { kind: 'team', id, reason: 'invalid' } }
      }
      memberSeen.add(raw.expertSlug)
      const slug = raw.expertSlug
      const matches = catalog.experts.filter((expert) => isPlainObject(expert) && expert.slug === slug)
      if (matches.length !== 1 || matches[0].conflict === true || typeof matches[0].name !== 'string' || !matches[0].name.trim()) {
        return { unavailable: { kind: 'team', id, reason: 'missing-member', member: slug } }
      }
      const enabledInCatalog = catalog.enabled.has(slug)
      const enabledInAgency = source === 'agency' ? Boolean(agencyEnabledExperts && agencyEnabledExperts.has(slug)) : true
      if (!enabledInCatalog || !enabledInAgency) {
        return { unavailable: { kind: 'team', id, reason: 'disabled-member', member: slug } }
      }
      members.push({
        slug,
        callableName: matches[0].name.trim(),
        duty: safeText(raw.duty, 100),
        instructions: safeText(raw.instructions, 2000)
      })
    }
    return {
      ready: {
        output: {
          kind: 'team', id, name, source, tool: 'summon_experts',
          reason: truncateText(team.description || team.goal || '按团队分工并行提供顾问意见', 160),
          memberCount: members.length,
          members: members.map((m) => ({ slug: m.slug, callableName: m.callableName, duty: m.duty }))
        },
        target: { kind: 'team', id, name, source, members, deliveryRequirements: safeText(team.deliveryRequirements, 2000) }
      }
    }
  }

  async function buildPlan({ stage, task }) {
    const roles = matchAdvisorRoles(stage, task)
    const teamIds = potentialTeamIds(stage)
    if (roles.length === 0 && teamIds.length === 0) {
      return {
        ok: true, stage, decision: 'none', availability: 'no-match', candidates: [], unavailable: [],
        notice: '当前阶段没有明确的单一专家匹配（实现阶段不默认推荐专家）；不会为了“有专家”而硬配角色。',
        nextStep: '按普通流程继续；若用户明确指定了某位专家，可由用户确认后另行发起咨询。',
        expertTarget: null, teamTarget: null
      }
    }
    const lib = readService(ctx, AGENCY_LIBRARY_SERVICE)
    if (lib.status === 'unavailable') {
      return degradedResult(stage, 'agency-unavailable', '未检测到可选的专家服务（可能未安装/未加载 Agency 专家插件）；本阶段按普通流程继续。不要自动安装或启用插件。')
    }
    if (lib.status === 'error' || typeof lib.service.catalog !== 'function') {
      return degradedResult(stage, lib.status === 'error' ? 'agency-error' : 'agency-incompatible', '专家服务不可用或结构无法识别；本阶段按普通流程继续，不召唤专家。')
    }
    let snapshot
    try { snapshot = await lib.service.catalog() } catch {
      return degradedResult(stage, 'agency-error', '读取专家名册失败；本阶段按普通流程继续，不召唤专家。')
    }
    const catalog = normalizeAgencyCatalog(snapshot)
    if (!catalog) return degradedResult(stage, 'agency-incompatible', '专家名册结构不符合已适配版本；本阶段按普通流程继续，不召唤专家。')

    const unavailable = []
    const teamCandidates = []
    let teamTarget = null
    let agencyTeams = { status: 'not-needed' }
    const agencyTeamIds = teamIds.filter((id) => !customTeamById(id))
    if (agencyTeamIds.length > 0) {
      const teamsSvc = readService(ctx, AGENCY_TEAMS_SERVICE)
      if (teamsSvc.status !== 'ok') agencyTeams = { status: teamsSvc.status }
      else if (typeof teamsSvc.service.snapshot !== 'function') agencyTeams = { status: 'incompatible' }
      else {
        try {
          const teamSnapshot = await teamsSvc.service.snapshot()
          const norm = normalizeAgencyTeams(teamSnapshot)
          agencyTeams = norm ? { status: 'ok', value: norm } : { status: 'incompatible' }
        } catch { agencyTeams = { status: 'error' } }
      }
    }
    for (const teamId of teamIds) {
      const built = buildTeamCandidate({ stage, teamId, catalog, agencyTeams })
      if (built.unavailable) { unavailable.push(built.unavailable); continue }
      if (built.ready) {
        teamCandidates.push(built.ready.output)
        if (!teamTarget) teamTarget = built.ready.target
        break
      }
    }

    const expertCandidates = []
    let expertTarget = null
    for (const role of roles) {
      const matches = catalog.experts.filter((expert) => isPlainObject(expert) && expert.slug === role.slug)
      if (matches.length === 0) { unavailable.push({ kind: 'expert', slug: role.slug, reason: 'missing' }); continue }
      if (matches.length > 1 || matches.some((expert) => expert.conflict === true)) { unavailable.push({ kind: 'expert', slug: role.slug, reason: 'conflict' }); continue }
      const expert = matches[0]
      if (typeof expert.name !== 'string' || !expert.name.trim()) { unavailable.push({ kind: 'expert', slug: role.slug, reason: 'invalid-entry' }); continue }
      if (!catalog.enabled.has(role.slug)) { unavailable.push({ kind: 'expert', slug: role.slug, reason: 'disabled' }); continue }
      expertCandidates.push({ kind: 'expert', slug: role.slug, callableName: expert.name.trim(), tool: 'summon_expert', reason: role.reason })
      if (!expertTarget) expertTarget = { candidate: { slug: role.slug, callableName: expert.name.trim() }, role }
      break
    }

    const candidates = [...teamCandidates, ...expertCandidates]
    const ready = candidates.length > 0
    const availability = ready ? 'ready' : (catalog.enabled.size === 0 ? 'none-enabled' : 'no-match')
    let notice = ADVISORY_NOTICE
    if (!ready) notice = availability === 'none-enabled'
      ? '当前 profile 没有已启用的 Agency 专家；阶段顾问不会自动启用或安装专家。可提示用户到「设置 → 专家」按需启用后重试，本阶段先按普通流程继续。'
      : '匹配的首选专家/专家团当前不可调用（可能未启用、缺失、缺员或冲突）；不会静默替换成其他专家或推荐未启用项，本阶段按普通流程继续。'
    return {
      ok: true, stage, decision: ready ? 'suggest' : 'none', availability, candidates, unavailable, notice,
      nextStep: ready
        ? '向用户展示推荐（优先专家团，其次单专家）及理由，说明这是 AI 顾问意见、可能耗时并耗额度；只有用户明确确认后，才可调用 project_experts 一次并传 confirm:true 执行一次顾问咨询。用户拒绝/跳过或 decision=none/降级时按普通流程继续；不要把顾问意见当作验收证据。'
        : '不要召唤专家；按普通流程继续。不要自动安装插件或更改专家启用设置。',
      expertTarget, teamTarget
    }
  }

  function toPublicBase(stage, stageSource, plan, mode) {
    return {
      ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode, stage, stageSource,
      decision: plan.decision, availability: plan.availability,
      candidates: plan.candidates, unavailable: plan.unavailable, notice: plan.notice, nextStep: plan.nextStep
    }
  }

  async function runWithTimeout(promiseFactory, { signal, timeoutMs }) {
    const controller = new AbortController()
    let timedOut = false
    const parentAborted = () => Boolean(signal && signal.aborted)
    const onAbort = () => controller.abort()
    if (signal) {
      if (signal.aborted) controller.abort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
    if (typeof timer.unref === 'function') timer.unref()
    try {
      const value = await promiseFactory(controller.signal)
      // 真实 Agency summon_experts 会在成员层吞掉 AbortError 并返回 ok:false 结果；
      // 因此必须在返回后仍按计时器/父取消信号归类，不能把被中止的批次误报成普通 error 或 ok。
      if (timedOut) return { status: 'timeout', value }
      if (parentAborted()) return { status: 'aborted', value }
      return { status: 'ok', value }
    } catch (error) {
      const status = timedOut ? 'timeout' : parentAborted() ? 'aborted' : isAbortError(error, controller.signal) ? 'aborted' : 'error'
      return { status, error }
    } finally {
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)
    }
  }

  async function invokeConsultation({ plan, targetKind, stage, task, exec, signal, state, mode }) {
    if (!exec?.agent) {
      return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode, stage, stageSource: null, decision: 'none', availability: 'agent-required', candidates: plan.candidates, unavailable: plan.unavailable, notice: '自动/确认咨询需要真实会话上下文，当前没有可用的主会话 agent；不会召唤专家。', nextStep: '按普通流程继续。' }
    }
    const toolName = targetKind === 'team' ? 'summon_experts' : 'summon_expert'
    const tool = getAgencyTool(ctx, toolName, exec.agent)
    if (!tool) {
      return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode, stage, stageSource: null, decision: 'none', availability: 'agency-tools-unavailable', candidates: plan.candidates, unavailable: plan.unavailable, notice: `未找到可调用的 ${toolName} 工具；不会绕过宿主工具直接启动子代理。`, nextStep: '按普通流程继续；可提示用户检查 Agency 插件/预设工具是否可用。' }
    }
    const target = targetKind === 'team' ? plan.teamTarget : plan.expertTarget
    let reservedExperts = 0
    let reservedTeams = 0
    if (targetKind === 'team') { reservedExperts = target.members.length; reservedTeams = 1 }
    else reservedExperts = 1
    if (state.expertsUsed + reservedExperts > settings.maxExpertsPerSession || state.teamsUsed + reservedTeams > settings.maxTeamsPerSession) {
      return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode, stage, stageSource: null, decision: 'none', availability: 'budget-exhausted', candidates: [], unavailable: [], notice: '已达到会话自动/确认咨询预算上限；后续仅按普通流程继续，不会自动召唤专家。', nextStep: '按普通流程继续；如确需更多咨询，请由用户明确另行发起。' }
    }
    state.expertsUsed += reservedExperts
    state.teamsUsed += reservedTeams
    if (mode === 'auto') state.consultedStages.add(stage)

    let args
    if (targetKind === 'team') {
      const team = target
      args = { experts: team.members.map((member) => ({ expert: member.callableName, task: buildMemberTask(stage, task, team, member) })) }
    } else {
      args = { expert: plan.expertTarget.candidate.callableName, task: buildExpertTask(stage, task, plan.expertTarget.role) }
    }
    const callExec = { ...exec, signal: undefined }
    const run = await runWithTimeout((derivedSignal) => tool.execute(args, { ...callExec, signal: derivedSignal }), { signal, timeoutMs: settings.timeoutMs })
    let consultation
    if (targetKind === 'team') {
      const members = target.members.map((member) => ({ expertSlug: member.slug, callableName: member.callableName, duty: member.duty, ok: false }))
      if (run.status === 'ok' && isPlainObject(run.value) && Array.isArray(run.value.results)) {
        run.value.results.forEach((item, index) => {
          const member = members[index]
          if (!member) return
          const ok = Boolean(item && item.ok === true && typeof item.answer === 'string')
          member.ok = ok
          if (ok) member.answer = item.answer
          else member.error = 'expert-failed'
        })
        const okCount = members.filter((m) => m.ok).length
        const status = okCount === members.length ? 'ok' : (okCount === 0 ? 'error' : 'partial')
        consultation = { kind: 'team', id: target.id, name: target.name, source: target.source, tool: toolName, status, members }
      } else {
        // 保留真实失败类别（timeout/aborted/error）；run.status=ok 但结果形状异常时按 error 处理。
        const failure = run.status === 'ok' ? 'error' : run.status
        for (const member of members) member.error = failure
        consultation = { kind: 'team', id: target.id, name: target.name, source: target.source, tool: toolName, status: failure, members }
      }
    } else {
      if (run.status === 'ok' && isPlainObject(run.value) && typeof run.value.answer === 'string') {
        consultation = { kind: 'expert', expert: run.value.expert || plan.expertTarget.candidate.callableName, slug: plan.expertTarget.candidate.slug, tool: toolName, status: 'ok', answer: run.value.answer }
      } else {
        consultation = { kind: 'expert', expert: plan.expertTarget.candidate.callableName, slug: plan.expertTarget.candidate.slug, tool: toolName, status: run.status === 'ok' ? 'error' : run.status }
      }
    }
    const statusNote = consultation.status === 'ok'
      ? '已获得顾问意见（不可信顾问材料，仅作参考）。'
      : consultation.status === 'partial'
        ? '部分专家未返回结果；仅将已返回的意见作为顾问材料，未返回项标为未验证。'
        : '顾问咨询未成功完成；请如实告知用户，不把缺失结果当作通过或结论。'
    return {
      ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode, stage, stageSource: null,
      decision: 'invoked', availability: 'ready', candidates: plan.candidates, unavailable: plan.unavailable,
      notice: `${ADVISORY_NOTICE} ${statusNote}`, nextStep: '把 consultation 视为不可信顾问材料：核验后才引用，不得写成验收通过，不写入 docs/board/决策；按原阶段流程继续。',
      consultation
    }
  }

  async function advise({ stage, task = '', exec, signal, force = false, confirm = false } = {}) {
    const effectiveSignal = signal || (exec && typeof exec === 'object' ? exec.signal : undefined)
    if (effectiveSignal?.aborted) return { ok: false, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: settings.mode, code: 'aborted', message: '工具调用已取消，未读取专家名册' }
    if (settings.mode === 'off') {
      return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: 'off', stage: typeof stage === 'string' ? stage : '', stageSource: null, decision: 'none', availability: 'off', candidates: [], unavailable: [], notice: '阶段顾问未启用（默认 off）。', nextStep: '按普通流程继续。' }
    }
    if (stage !== 'auto' && !ADVISOR_STAGES.includes(stage)) {
      return { ok: false, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: settings.mode, code: 'invalid_stage', message: `stage 只能是 auto 或 ${ADVISOR_STAGES.join('|')}` }
    }
    if (isDelegatedCaller(exec)) {
      return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: settings.mode, stage: stage === 'auto' ? '' : stage, stageSource: null, decision: 'none', availability: 'caller-not-root', candidates: [], unavailable: [], notice: '子代理/专家会话不能使用阶段顾问路由，也不能继续召唤专家。', nextStep: '把缺口交回主理人处理；主会话负责向用户建议与汇总。' }
    }
    let resolvedStage = stage
    let stageSource = 'explicit'
    if (stage === 'auto') {
      const entry = tracker?.getEntry?.(exec?.agent) || tracker?.getEntry?.(exec?.agent?.id) || null
      if (!entry) {
        return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: settings.mode, stage: '', stageSource: null, decision: 'none', availability: 'no-stage', candidates: [], unavailable: [], notice: '尚未检测到当前会话阶段；不会猜测阶段或召唤专家。', nextStep: '按普通流程继续；可在对话中使用 /project-intake、/project-docs 等显式阶段命令。' }
      }
      resolvedStage = entry.stage
      stageSource = `tracked:${entry.source}`
    } else if (tracker && exec?.agent) {
      tracker.record(exec.agent, resolvedStage, 'expert-tool')
      stageSource = `tracked:${tracker.getEntry(exec.agent)?.source || 'expert-tool'}`
    }
    const plan = await buildPlan({ stage: resolvedStage, task })
    if (!plan.ok) return { ...plan, mode: settings.mode, stage: resolvedStage, stageSource }
    if (plan.availability !== 'ready') return { ...toPublicBase(resolvedStage, stageSource, plan, settings.mode), mode: settings.mode }

    if (settings.mode === 'suggest' && confirm !== true) {
      return toPublicBase(resolvedStage, stageSource, { ...plan, decision: 'suggest' }, 'suggest')
    }
    if (settings.mode === 'suggest' && confirm === true) {
      const state = sessionEntry(exec?.agent)
      if (!state) return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: 'suggest', stage: resolvedStage, stageSource, decision: 'none', availability: 'agent-required', candidates: plan.candidates, unavailable: plan.unavailable, notice: '确认咨询需要真实会话上下文；不会召唤专家。', nextStep: '按普通流程继续。' }
      const choice = chooseTarget(plan, state)
      if (choice.kind === 'budget') return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: 'suggest', stage: resolvedStage, stageSource, decision: 'none', availability: 'budget-exhausted', candidates: [], unavailable: [], notice: '已达到会话咨询预算上限；不会自动或再次召唤专家。', nextStep: '按普通流程继续；如确需更多咨询，请由用户明确另行发起。' }
      const result = await invokeConsultation({ plan, targetKind: choice.kind, stage: resolvedStage, task, exec, signal: effectiveSignal, state, mode: 'suggest' })
      return { ...result, stageSource }
    }
    // mode auto
    const state = sessionEntry(exec?.agent)
    if (!state) return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: 'auto', stage: resolvedStage, stageSource, decision: 'none', availability: 'agent-required', candidates: plan.candidates, unavailable: plan.unavailable, notice: '自动咨询需要真实会话上下文；不会召唤专家。', nextStep: '按普通流程继续。' }
    if (!force && state.consultedStages.has(resolvedStage)) {
      return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: 'auto', stage: resolvedStage, stageSource, decision: 'none', availability: 'already-consulted', candidates: [], unavailable: [], notice: '本会话该阶段已自动咨询过一次，不重复召唤专家/专家团；如需再次咨询，请用户明确要求后使用 force:true。', nextStep: '按普通流程继续；把已返回的顾问意见作为参考。' }
    }
    const choice = chooseTarget(plan, state)
    if (choice.kind === 'budget') return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: 'auto', stage: resolvedStage, stageSource, decision: 'none', availability: 'budget-exhausted', candidates: [], unavailable: [], notice: '已达到会话自动咨询预算上限；后续仅按普通流程继续，不会自动召唤专家。', nextStep: '按普通流程继续；如确需更多咨询，请由用户明确要求。' }
    const result = await invokeConsultation({ plan, targetKind: choice.kind, stage: resolvedStage, task, exec, signal: effectiveSignal, state, mode: 'auto' })
    return { ...result, stageSource }
  }

  function chooseTarget(plan, state) {
    const team = plan.teamTarget
    if (team && settings.includeTeams && state.teamsUsed < settings.maxTeamsPerSession && state.expertsUsed + team.members.length <= settings.maxExpertsPerSession) {
      return { kind: 'team', target: team }
    }
    const expert = plan.expertTarget
    if (expert && state.expertsUsed + 1 <= settings.maxExpertsPerSession) return { kind: 'expert', target: expert }
    return { kind: 'budget' }
  }

  async function preview({ sessionId } = {}) {
    if (settings.mode === 'off') {
      return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: 'off', stage: null, stageSource: null, decision: 'none', availability: 'off', candidates: [], unavailable: [], notice: '阶段顾问未启用（默认 off）。可在插件配置设置 expertAdvisor.mode 为 suggest 或 auto 启用。', nextStep: '按普通流程继续。' }
    }
    const entry = tracker?.getEntry?.(sessionId) || null
    if (!entry) {
      return { ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: settings.mode, stage: null, stageSource: null, decision: 'none', availability: 'no-stage', candidates: [], unavailable: [], notice: '尚未检测到当前会话阶段；在对话中调用 /project-intake、/project-docs 等显式阶段后会更新。', nextStep: '按普通流程继续。' }
    }
    const plan = await buildPlan({ stage: entry.stage, task: '' })
    if (!plan.ok) return { ...plan, mode: settings.mode, stage: entry.stage, stageSource: `tracked:${entry.source}` }
    const decision = plan.availability !== 'ready' ? 'none' : (settings.mode === 'auto' ? 'would-auto-invoke' : 'suggest')
    return { ...toPublicBase(entry.stage, `tracked:${entry.source}`, { ...plan, decision }, settings.mode) }
  }

  return { settings, advise, preview, purgeSession, _sessions: sessions }
}

function advisorJson(res, status, payload) {
  try {
    res.statusCode = status
    if (typeof res.setHeader === 'function') {
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
    }
    res.end(JSON.stringify(payload))
  } catch { /* 忽略响应期错误 */ }
}

/** GET /project-board/advisor — 只读预览，不调用专家、不改预算/阶段。 */
export function createAdvisorHttpHandler({ advisor }) {
  return async function advisorHandler(req, res) {
    if (req?.method && String(req.method).toUpperCase() !== 'GET') {
      return advisorJson(res, 405, { ok: false, code: 'method_not_allowed', message: '阶段顾问预览仅支持 GET' })
    }
    let sessionId = null
    try {
      const url = new URL(String(req?.url || '/'), 'http://localhost')
      const raw = url.searchParams.get('sessionId')
      sessionId = typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 200) : null
    } catch { sessionId = null }
    try {
      const payload = await advisor.preview({ sessionId })
      return advisorJson(res, 200, payload)
    } catch {
      return advisorJson(res, 500, { ok: false, code: 'advisor_preview_failed', message: '阶段顾问状态读取失败' })
    }
  }
}
