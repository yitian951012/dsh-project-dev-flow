/**
 * 阶段顾问（Stage Advisor）— 只读专家路由。
 *
 * 设计边界（DEC-027 / 专家评审 v2）：
 * - 只调用可选 Agency 插件内部服务的查询子集 `agencyAgentsLibrary.catalog()`；绝不调用写方法、
 *   不改用户设置、不缓存名册、不直接启动子代理。
 * - 本版仅支持单一 `mode`：`off`（默认，不注册工具）或 `suggest`（只给建议，绝不自动调用）。
 *   `auto` 在本版不可用，按 `off` 失败关闭，待宿主级调用账本/权限门禁就绪后另案。
 * - 匹配使用稳定 slug；返回运行时本地化可召唤名（Agency 的 summon_expert 只接受本地化名称）。
 * - 所有降级只返回类型化 availability/notice，不把异常原文、profile 路径或完整名册暴露给模型。
 */

export const ADVISOR_SCHEMA_VERSION = 1
export const ADVISOR_STAGES = Object.freeze(['intake', 'design', 'implementation', 'docs', 'acceptance', 'retro'])
export const ADVISOR_MODES = Object.freeze(['off', 'suggest', 'auto'])
export const ADVISOR_AVAILABILITY = Object.freeze([
  'off',
  'ready',
  'no-match',
  'none-enabled',
  'agency-unavailable',
  'agency-incompatible',
  'agency-error',
  'caller-not-root'
])
export const AGENCY_LIBRARY_SERVICE = 'agencyAgentsLibrary'
const SUPPORTED_MODE = 'off'
const DEFAULT_MODE = 'off'

/** 阶段 → 单个首选专家（MVP 只做单专家建议；专家团按 DEC-027 后置）。 */
const STAGE_ROLES = Object.freeze({
  intake: Object.freeze({
    slug: 'product-manager',
    reason: '梳理需求价值、范围与验收判据，识别未澄清的假设'
  }),
  design: Object.freeze({
    slug: 'engineering-software-architect',
    reason: '独立评审架构、接口、数据流与取舍风险'
  }),
  docs: Object.freeze({
    slug: 'engineering-technical-writer',
    reason: '校对文档结构、读者口径、迁移与升级说明'
  }),
  acceptance: Object.freeze({
    slug: 'testing-reality-checker',
    reason: '以怀疑视角找出验收证据缺口与未验证项'
  }),
  retro: Object.freeze({
    slug: 'testing-workflow-optimizer',
    reason: '从流程与协作角度提炼可复用的改进建议'
  })
})

/** 实现阶段不默认上团队/专家，只在任务摘要命中明确领域时给一个候选。 */
const IMPLEMENTATION_RULES = Object.freeze([
  { pattern: /陌生|不了解|不熟悉|入职|onboard|unfamiliar|读懂|不熟/, slug: 'engineering-codebase-onboarding-engineer', reason: '帮助快速理解陌生代码库的目录、调用链与约定' },
  { pattern: /数据库|索引|查询优化|schema|sql|database/i, slug: 'engineering-database-optimizer', reason: '评估 schema、索引与查询性能风险' },
  { pattern: /部署|流水线|容器|docker|kubernetes|k8s|ci\/cd|devops|运维/i, slug: 'engineering-devops-automator', reason: '评估部署、CI/CD 与运行环境风险' },
  { pattern: /前端|界面|组件|react|vue|angular|css|frontend|\bui\b/i, slug: 'engineering-frontend-developer', reason: '评估前端实现、组件状态与界面交互风险' },
  { pattern: /后端|服务端|接口|数据库事务|并发|backend|\bapi\b/i, slug: 'engineering-backend-architect', reason: '评估后端服务、接口与系统边界风险' },
  { pattern: /审查|评审|重构|风险|review|refactor/i, slug: 'engineering-code-reviewer', reason: '对高风险实现改动做独立代码审查' }
])

/** 把插件配置归一为单一 mode；invalid/auto 一律失败关闭为 off。 */
export function normalizeExpertAdvisorConfig(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const rawMode = source.mode
  const requested = typeof rawMode === 'string' ? rawMode.trim().toLowerCase() : (rawMode === undefined ? DEFAULT_MODE : String(rawMode))
  if (requested === 'suggest') return { mode: 'suggest', usable: true, requested }
  if (requested === 'off') return { mode: 'off', usable: false, requested }
  if (requested === 'auto') {
    return {
      mode: 'off',
      usable: false,
      requested,
      notice: 'expertAdvisor.mode=auto 本版未开放（缺少宿主级调用账本/权限门禁），已按 off 处理；如需建议请显式设置 mode: suggest。'
    }
  }
  return {
    mode: 'off',
    usable: false,
    requested,
    notice: `expertAdvisor.mode 无效（${requested.slice(0, 40)}），仅支持 off|suggest（auto 本版未开放），已按 off 处理。`
  }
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

const ADVISORY_NOTICE = '阶段顾问仅提供 AI 顾问意见，不替代命令、测试、证据或人工签认；不会自动发送专家调用。'

function degraded(stage, availability, notice, extra = {}) {
  return {
    ok: true,
    schemaVersion: ADVISOR_SCHEMA_VERSION,
    mode: 'suggest',
    stage,
    decision: 'none',
    availability,
    candidates: [],
    unavailable: [],
    notice,
    nextStep: '不要召唤专家；按普通流程继续。不要自动安装插件或更改专家启用设置。',
    ...extra
  }
}

function normalizeCatalog(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null
  if (!Array.isArray(snapshot.experts) || !Array.isArray(snapshot.enabled)) return null
  const enabled = new Set()
  for (const slug of snapshot.enabled) {
    if (typeof slug === 'string' && slug) enabled.add(slug)
  }
  return { experts: snapshot.experts, enabled }
}

/**
 * 创建 advisor。每次 advise 都通过 ctx.get 取最新服务与名册；不保存 service/名册引用。
 */
export function createExpertAdvisor(ctx, config) {
  const settings = normalizeExpertAdvisorConfig(config?.expertAdvisor)

  async function advise({ stage, task = '', exec, signal } = {}) {
    const baseMode = settings.mode
    if (signal?.aborted) {
      return { ok: false, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: baseMode, code: 'aborted', message: '工具调用已取消，未读取专家名册' }
    }
    if (baseMode !== 'suggest') {
      return {
        ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: 'off', stage: typeof stage === 'string' ? stage : '',
        decision: 'none', availability: 'off', candidates: [], unavailable: [],
        notice: '阶段顾问未启用（默认 off）。', nextStep: '按普通流程继续。'
      }
    }
    if (!ADVISOR_STAGES.includes(stage)) {
      return { ok: false, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: baseMode, code: 'invalid_stage', message: `stage 只能是 ${ADVISOR_STAGES.join('|')}` }
    }
    if (isDelegatedCaller(exec)) {
      return {
        ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: baseMode, stage,
        decision: 'none', availability: 'caller-not-root', candidates: [], unavailable: [],
        notice: '子代理/专家会话不能使用阶段顾问路由，也不能继续召唤专家。',
        nextStep: '把缺口交回主理人处理；主会话负责向用户建议与汇总。'
      }
    }

    const roles = matchAdvisorRoles(stage, task)
    if (roles.length === 0) {
      return {
        ok: true, schemaVersion: ADVISOR_SCHEMA_VERSION, mode: baseMode, stage,
        decision: 'none', availability: 'no-match', candidates: [], unavailable: [],
        notice: '当前阶段没有明确的单一专家匹配（实现阶段不默认推荐专家）；不会为了“有专家”而硬配角色。',
        nextStep: '按普通流程继续；若用户明确指定了某位专家，可由用户确认后另行发起咨询。'
      }
    }

    let service
    try {
      service = typeof ctx?.get === 'function' ? ctx.get(AGENCY_LIBRARY_SERVICE) : undefined
    } catch {
      return degraded(stage, 'agency-error', '读取专家服务失败；本阶段按普通流程继续，不召唤专家。')
    }
    if (service === undefined || service === null) {
      return degraded(stage, 'agency-unavailable', '未检测到可选的专家服务（可能未安装/未加载 Agency 专家插件）；本阶段按普通流程继续。不要自动安装或启用插件。')
    }
    if (typeof service.catalog !== 'function') {
      return degraded(stage, 'agency-incompatible', '专家服务返回了无法识别的结构；本阶段按普通流程继续，不召唤专家。')
    }

    let snapshot
    try {
      snapshot = await service.catalog()
    } catch {
      return degraded(stage, 'agency-error', '读取专家名册失败；本阶段按普通流程继续，不召唤专家。')
    }
    const catalog = normalizeCatalog(snapshot)
    if (!catalog) {
      return degraded(stage, 'agency-incompatible', '专家名册结构不符合已适配版本；本阶段按普通流程继续，不召唤专家。')
    }

    const candidates = []
    const unavailable = []
    for (const role of roles) {
      const matches = catalog.experts.filter((expert) => expert && typeof expert === 'object' && expert.slug === role.slug)
      if (matches.length === 0) {
        unavailable.push({ kind: 'expert', slug: role.slug, reason: 'missing' })
        continue
      }
      if (matches.length > 1 || matches.some((expert) => expert.conflict === true)) {
        unavailable.push({ kind: 'expert', slug: role.slug, reason: 'conflict' })
        continue
      }
      const expert = matches[0]
      if (typeof expert.name !== 'string' || !expert.name.trim()) {
        unavailable.push({ kind: 'expert', slug: role.slug, reason: 'invalid-entry' })
        continue
      }
      if (!catalog.enabled.has(role.slug)) {
        unavailable.push({ kind: 'expert', slug: role.slug, reason: 'disabled' })
        continue
      }
      candidates.push({
        kind: 'expert',
        slug: role.slug,
        callableName: expert.name.trim(),
        tool: 'summon_expert',
        reason: role.reason
      })
    }

    if (candidates.length > 0) {
      const chosen = candidates[0]
      return {
        ok: true,
        schemaVersion: ADVISOR_SCHEMA_VERSION,
        mode: baseMode,
        stage,
        decision: 'suggest',
        availability: 'ready',
        candidates: [chosen],
        unavailable,
        notice: ADVISORY_NOTICE,
        nextStep: `向用户展示建议专家「${chosen.callableName}」及理由，并询问是否要做一次顾问咨询；只有用户明确确认后，主会话才可调用 summon_expert 一次（传入目标、约束、相关路径摘要；不传凭据或大段源码）。用户拒绝或只是普通任务时按原流程继续；不要把顾问意见当作验收证据。`
      }
    }

    if (catalog.enabled.size === 0) {
      return degraded(stage, 'none-enabled', '当前 profile 没有已启用的 Agency 专家；阶段顾问不会自动启用或安装专家。可提示用户到「设置 → 专家」按需启用后重试，本阶段先按普通流程继续。', { unavailable })
    }
    return degraded(stage, 'no-match', '匹配的首选专家当前不可调用（可能未启用、缺失或冲突）；不会静默替换成其他专家或推荐未启用项，本阶段按普通流程继续。', { unavailable })
  }

  return { settings, advise }
}
