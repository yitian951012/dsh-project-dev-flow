window.__ModuleLoader__.load({
  id: '@yitian951012/dsh-project-dev-flow',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const h = React.createElement

    const PANEL_KEY = 'project-board'
    const NS = 'project-dev-flow'
    const PACKAGE_NAME = '@yitian951012/dsh-project-dev-flow'

    // 槽位注册体检：宿主改了槽位名时不能静默消失（3.4.1）。模块级——注册发生在首帧渲染之前。
    const SLOT_HEALTH = { failed: [] }

    // 选择器身份必须稳定：每次渲染新建箭头函数会击穿宿主快照缓存（useSyncExternalStore 契约）。
    const SELECT_WORKSPACE_ITEMS = (snapshot) => (snapshot && typeof snapshot === 'object' ? (snapshot.items || snapshot.workspaces || null) : null)
    const SELECT_SESSIONS_BY_ID = (snapshot) => (snapshot && typeof snapshot === 'object' ? (snapshot.byId || null) : null)

    /* ------------------------------------------------------------------ *
     * 安全取值：面板任何一条数据都可能残缺，取值一律不抛。
     * ------------------------------------------------------------------ */
    const arr = (value) => (Array.isArray(value) ? value : [])
    const obj = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})
    const plainObjectOrNull = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : null)
    const text = (value, fallback) => {
      if (typeof value === 'string') return value
      if (typeof value === 'number' && Number.isFinite(value)) return String(value)
      return typeof fallback === 'string' ? fallback : ''
    }
    const num = (value, fallback) => {
      const parsed = Number(value)
      return Number.isFinite(parsed) ? parsed : (typeof fallback === 'number' ? fallback : 0)
    }

    // 服务端 notice 自带中文；缺失时按 code 用本地回退文案（不引新依赖、不依赖宿主字典是否齐全）。
    const NOTICE_FALLBACK = {
      docs_binding_default: '旧绑定的文档目录已按项目清单调整',
      manifest_docs_missing: '清单指向的文档目录不存在，已改用现有文档目录',
      manifest_invalid: '项目清单损坏，已回退默认路径',
      manifest_path_outside_root: '项目清单路径越出项目根目录，写入已拒绝',
      board_path_outside_root: '看板路径越出项目根目录，写入已拒绝'
    }
    const noticeText = (entry) => {
      const notice = obj(entry)
      return text(notice.message) || text(NOTICE_FALLBACK[text(notice.code)]) || '项目路径已自动调整'
    }

    const pathOf = (workspace) => text(workspace && (workspace.path || workspace.dir || workspace.root))

    /**
     * rc.2 起（rc.4 复核仍一致）WorkspaceSnapshot 没有 activeWorkspace 字段；当前工作区只能由“正被主视图查看的
     * Session → 所属 Workspace”推导。没有 viewed session 时仅在单工作区下无歧义回退；
     * 多工作区且无法判定时返回 null，不猜 items[0]，UI 继续依赖显式绑定。
     */
    function pickWorkspace(snapshot, sessionsById) {
      const list = Array.isArray(snapshot)
        ? arr(snapshot)
        : (snapshot && typeof snapshot === 'object' ? arr(snapshot.items || snapshot.workspaces) : [])
      if (list.length === 0) return null
      const byId = sessionsById && typeof sessionsById === 'object'
        ? (sessionsById.byId && typeof sessionsById.byId === 'object' ? sessionsById.byId : sessionsById)
        : {}
      const rows = Object.values(byId).filter((row) => row && typeof row === 'object')
      const viewed = rows.find((row) => num(row.retainedBy && row.retainedBy.mainView) > 0)
      if (viewed) {
        const sid = text(viewed.id) || text(viewed.sessionId)
        return list.find((item) => item && arr(item.sessionIds).includes(sid)) || null
      }
      return rows.length === 0 && list.length === 1 ? list[0] : null
    }

    /* ------------------------------------------------------------------ *
     * 裸 fetch：路由相对 document.baseURI 解析，规避宿主 fetch 包装差异。
     * ------------------------------------------------------------------ */
    const baseUrl = (path, params) => {
      const origin = typeof document !== 'undefined' && document && document.baseURI ? document.baseURI : 'http://127.0.0.1/'
      const url = new URL(String(path || '').replace(/^\/+/, ''), origin)
      for (const [key, value] of Object.entries(params || {})) {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
      }
      return url.toString()
    }

    const getJson = async (url, signal) => {
      const res = await fetch(url, { signal, cache: 'no-store' })
      if (!res.ok) {
        const error = new Error(res.status === 401 || res.status === 403
          ? '宿主鉴权拒绝：当前页面不是已登录会话'
          : `取数失败：HTTP ${res.status}`)
        error.status = res.status
        throw error
      }
      try {
        return await res.json()
      } catch {
        throw new Error('响应不是 JSON（路由未注册，或返回了页面）')
      }
    }

    /** 一律返回解析后的 body：非 2xx 时也要能读到 errors / snippet。 */
    const postJson = async (path, payload) => {
      const res = await fetch(baseUrl(path), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload || {}),
        cache: 'no-store'
      })
      let body = null
      try {
        body = await res.json()
      } catch {
        body = null
      }
      const parsed = obj(body)
      return {
        status: res.status,
        ok: Boolean(res.ok) && parsed.ok !== false,
        body: parsed
      }
    }

    /* ------------------------------------------------------------------ *
     * 数据词汇：动画/文案全部中文，颜色只用 --dsw-alias-* token。
     * ------------------------------------------------------------------ */
    const KIND_LABEL = { stage: '阶段', gate: '门禁', wbs: 'WBS', decision: '裁决', task: '任务', issue: '缺口', next: '下一步' }
    const ROLE_LABEL = { status: '状态', wbs: 'WBS', decisions: '裁决', issues: '缺口', next: '下一步' }
    const STATUS_LABEL = { done: '已完成', partial: '部分就绪', missing: '缺失', hold: '搁置', unknown: '待确认' }
    const STATUS_TAG = { done: '✅', partial: '🟡', missing: '⚠', hold: '⏸', unknown: '' }
    // DEC-042：开放队列五列——待开始 / 进行中 / 待验收 / 阻塞 / 待裁决；done 只进“已完成行动项”，不进开放列。
    // 原始队列（derived.lane）与人工覆盖（overlay.lane）的差异在卡片上逐张标明。
    const LANE_COLUMNS = [
      { id: 'todo', label: '待开始', shortLabel: '待开始', note: '尚未开始' },
      { id: 'doing', label: '进行中', shortLabel: '进行中', note: '正在推进' },
      { id: 'verify', label: '待验收', shortLabel: '待验收', note: '等待验收' },
      { id: 'blocked', label: '阻塞', shortLabel: '阻塞', note: '等条件' },
      { id: 'decision', label: '待裁决', shortLabel: '待裁决', note: '等人拍板' }
    ]
    // 列 id 的唯一来源：计数/分桶都按它遍历，避免新增列时漏算。
    const OPEN_LANE_IDS = LANE_COLUMNS.map((column) => column.id)
    const CN_COUNT = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
    const RAW_LANE_LABEL = {
      todo: '待开始',
      doing: '进行中',
      verify: '待验收',
      blocked: '阻塞',
      hold: '搁置',
      decision: '待裁决',
      done: '已完成'
    }
    // DEC-043：视图切换——按流程节点（stage）/ 按工作流（area）/ 风险与缺口（risk）。
    // DEC-044：新增只读“文档来源”（docs）页签——展示 diagnostics.docs.files 清单与跳过表原因，不进入行动矩阵。
    // rowBy 只来自 /project-board/board 顶层 view.rowBy（缺省 stage）；risk 是独立分域，不进入行动矩阵。
    const VIEW_MODES = ['stage', 'area', 'risk', 'docs']
    const VIEW_LABEL = { stage: '按流程节点', area: '按工作流', risk: '风险与缺口', docs: '文档来源' }
    const SEVERITY_RANK = { 高: 0, 中高: 1, 中: 2, 低: 3 }
    // DEC-039：未归类/待归属是矩阵里的常驻兜底行（有未完成未归类项时才出现），不是开发期产物。
    const UNASSIGNED_ROW = { id: '__unassigned__', no: '—', title: '未归类 / 待归属', unassigned: true }
    // 固定 8 阶段 + 2 门禁只是回退模板：看板带 kind=stage/gate 节点卡时，
    // 行集合、行序、行头标题都以卡片为准（见 deriveNodeRows）。
    const STAGE_ROWS = [
      { id: 'STAGE-1', no: '01', title: '市场与竞品调研' },
      { id: 'STAGE-2', no: '02', title: '需求规格 PRD' },
      { id: 'GATE-1', no: 'G1', title: '需求定稿确认', gate: true },
      { id: 'STAGE-3', no: '03', title: '产品与交互设计' },
      { id: 'STAGE-4', no: '04', title: '系统架构与技术选型' },
      { id: 'GATE-2', no: 'G2', title: '架构定稿确认', gate: true },
      { id: 'STAGE-5', no: '05', title: '模块化敏捷开发' },
      { id: 'STAGE-6', no: '06', title: '测试与质量验证' },
      { id: 'STAGE-7', no: '07', title: '打包部署与交付' },
      { id: 'STAGE-8', no: '08', title: '运维监控与知识沉淀' }
    ]
    // DEC-042：移列按钮覆盖五个开放列；done 仍只作为人工“标记完成”入口，节点卡不渲染成卡片、不可移列。
    const CARD_MOVE_TARGETS = [
      { id: 'todo', label: '待开始' },
      { id: 'doing', label: '进行中' },
      { id: 'verify', label: '待验收' },
      { id: 'blocked', label: '阻塞' },
      { id: 'decision', label: '待裁决' },
      { id: 'done', label: '标记完成' }
    ]
    const UNDO_TIMEOUT_MS = 6000

    function cardKeyOf(item, fallbackIndex) {
      const id = text(obj(item).id, String(fallbackIndex ?? ''))
      const kind = text(obj(item).kind)
      const anchor = obj(obj(item).anchor)
      return `${kind}|${id}|${text(anchor.doc)}|${text(anchor.line)}`
    }

    function cardPayload(item) {
      const target = obj(item)
      const anchor = obj(target.anchor)
      return {
        id: text(target.id),
        kind: text(target.kind) || undefined,
        anchorDoc: text(anchor.doc) || undefined,
        anchorLine: Number.isInteger(anchor.line) ? anchor.line : undefined
      }
    }
    const DOT_TONES = {
      ok: 'var(--dsw-alias-state-success-primary)',
      err: 'var(--dsw-alias-state-error-primary)',
      blocked: 'var(--dsw-alias-state-error-primary)',
      decision: 'var(--dsw-alias-brand-primary)',
      doing: 'var(--dsw-alias-brand-primary)',
      verify: 'var(--dsw-alias-state-success-primary)',
      brand: 'var(--dsw-alias-brand-primary)',
      todo: 'var(--dsw-alias-label-secondary)',
      mute: 'var(--dsw-alias-label-secondary)'
    }

    /** 行 = 流程节点（优先由节点卡派生，缺卡时回退固定模板）；列 = 开放队列五态；done 不进开放列，只计入已完成行动项。 */
    function laneOf(item) {
      const raw = text(obj(item.overlay).lane) || text(obj(item.derived).lane) || text(item.lane) || 'todo'
      const lane = raw.trim().toLowerCase()
      if (lane === 'blocked' || lane === 'hold' || lane === '阻塞' || lane === '搁置') return 'blocked'
      if (lane === 'decision' || lane === '待裁决' || lane === '裁决') return 'decision'
      if (lane === 'done' || lane === '已完成' || lane === '完成') return 'done'
      // DEC-042：doing/verify 各自成列，按原始 lane 返回，不再折进 todo。
      if (lane === 'doing' || lane === '进行中') return 'doing'
      if (lane === 'verify' || lane === '待验收') return 'verify'
      if (lane === 'todo' || lane === '待办' || lane === '待开始') return 'todo'
      // 只有未知/空队列才回退到待开始；hold 仍归阻塞（等条件）。
      return 'todo'
    }

    function stageOf(item) {
      const raw = text(obj(item.derived).stage) || text(item.stage) || text(obj(item.extra).stage)
      return raw.trim().toUpperCase()
    }

    /** DEC-043：manifest.rowBy 只认 stage / area，其余（含缺失/非法）一律回退 stage。 */
    function normalizeRowBy(value) {
      const raw = text(value).trim().toLowerCase()
      return raw === 'area' ? 'area' : 'stage'
    }

    /** 用户切换的视图：stage | area | risk | docs；空/非法返回 ''（由调用方回退到 rowBy 默认）。 */
    function normalizeViewMode(value) {
      const raw = text(value).trim().toLowerCase()
      return raw === 'stage' || raw === 'area' || raw === 'risk' || raw === 'docs' ? raw : ''
    }

    /** area 视图只按 WBS 的 derived.area 分组；空白/缺失返回 ''（进未归类行）。 */
    function areaOf(item) {
      return text(obj(obj(item).derived).area).trim()
    }

    /** 原始队列/人工覆盖的中文标签（只做展示，不参与写入语义）。 */
    function queueLabelOf(raw) {
      const key = text(raw).trim().toLowerCase()
      if (!key) return '未标注'
      return Object.hasOwn(RAW_LANE_LABEL, key) ? RAW_LANE_LABEL[key] : text(raw).trim()
    }

    /** 证据状态（derived.status）的自有键守卫：非法/原型键降级为“待确认”，不当 React 子节点。 */
    function statusKeyOf(item) {
      const raw = (text(obj(obj(item).derived).status) || text(obj(item).status) || 'unknown').trim()
      return Object.hasOwn(STATUS_LABEL, raw) ? raw : 'unknown'
    }

    const finiteNum = (value) => {
      if (value === null || value === undefined || value === '') return null
      const parsed = Number(value)
      return Number.isFinite(parsed) ? parsed : null
    }

    /** 诊断里的告警/跳过表条目形状由后端决定：字符串、对象、数字都安全降级为可读文本。 */
    function warningLabel(entry) {
      if (typeof entry === 'string') return entry.trim()
      if (typeof entry === 'number' && Number.isFinite(entry)) return String(entry)
      const value = obj(entry)
      return text(value.message) || text(value.code) || text(value.text) || text(value.detail) || ''
    }

    function skippedTableLabel(entry) {
      if (typeof entry === 'string') return entry.trim()
      const value = obj(entry)
      const name = text(value.table) || text(value.doc) || text(value.path) || text(value.name) || text(value.id) || text(value.file)
      const reason = text(value.reason) || text(value.code) || text(value.message) || text(value.note)
      if (!name && !reason) return ''
      return reason ? `${name || '未命名表'}（${reason}）` : name
    }

    /** 跳过表的原因原文（后端给 reason 码或自定义文案）；缺失返回 ''，由展示层兜底“未说明原因”。 */
    function skippedReasonOf(entry) {
      if (typeof entry === 'string') return ''
      const value = obj(entry)
      return text(value.reason) || text(value.code) || text(value.message) || text(value.note)
    }

    const SKIP_REASON_LABEL = { 'unrecognized-header': '表头无法识别', 'header-mismatch': '表头不匹配' }
    const reasonLabelOf = (reason) => {
      const raw = text(reason).trim()
      if (!raw) return ''
      return Object.hasOwn(SKIP_REASON_LABEL, raw) ? `${SKIP_REASON_LABEL[raw]}（${raw}）` : raw
    }

    /** DEC-044 文档角色展示：已登记文档的 role 原样保留，已知角色附中文名（如“裁决（decisions）”）。 */
    const roleLabelOf = (role) => {
      const raw = text(role).trim()
      if (!raw) return '—'
      return Object.hasOwn(ROLE_LABEL, raw) ? `${ROLE_LABEL[raw]}（${raw}）` : raw
    }

    const keyNameOf = (entry) => {
      if (typeof entry === 'string') return entry.trim()
      const value = obj(entry)
      return text(value.key) || text(value.name) || text(value.id)
    }

    /**
     * DEC-039 映射诊断：只读展示 /project-board/board 顶层 diagnostics，绝不写回 board.json。
     * 任何字段缺失/类型不对都不抛；返回 null 表示“没有可用诊断”，由调用方降级为仅显示 items 计算的未归类数。
     */
    function normalizeDiagnostics(raw) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
      const value = obj(raw)
      const docs = obj(value.docs)
      const mapping = obj(value.mapping)
      const keys = arr(mapping.keys)
        .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
        .map((entry) => ({
          key: text(entry.key),
          target: text(entry.target),
          hits: finiteNum(entry.hits),
          targetExists: entry.targetExists === true ? true : (entry.targetExists === false ? false : null)
        }))
      const zeroHitKeys = Array.isArray(mapping.zeroHitKeys)
        ? mapping.zeroHitKeys.map(keyNameOf).filter(Boolean)
        : keys.filter((entry) => entry.key && entry.hits === 0).map((entry) => entry.key)
      const invalidTargetKeys = Array.isArray(mapping.invalidTargetKeys)
        ? mapping.invalidTargetKeys.map(keyNameOf).filter(Boolean)
        : keys.filter((entry) => entry.key && entry.targetExists === false).map((entry) => entry.key)
      const skippedRaw = value.skippedTables
      let skipped = { count: 0, labels: [], reasons: [] }
      if (Array.isArray(skippedRaw)) {
        const allLabels = skippedRaw.map(skippedTableLabel).filter(Boolean)
        // 按 reason 归并计数（DEC-044 文档来源视图展示“跳过表张数及 reason”）；无原因条目计入“未说明原因”。
        const reasonCounts = new Map()
        for (const entry of skippedRaw) {
          if (!skippedTableLabel(entry)) continue
          const reason = skippedReasonOf(entry) || '未说明原因'
          reasonCounts.set(reason, (reasonCounts.get(reason) || 0) + 1)
        }
        // 同一文件可能有多张非卡片表：计数保留总张数，展示去重，避免几十份文档的跳过表铺满首屏。
        skipped = {
          count: allLabels.length,
          labels: [...new Set(allLabels)],
          reasons: [...reasonCounts.entries()].map(([reason, count]) => ({ reason, count }))
        }
      } else if (finiteNum(skippedRaw) !== null) {
        skipped = { count: finiteNum(skippedRaw), labels: [], reasons: [] }
      }
      // DEC-044：docs.files 为逐份顶层文档清单 [{path, registered, role, parsed}]；旧后端不返回时保持空清单，
      // 由文档来源视图降级为“清单未提供”，不伪造条目。registered 只有严格 true 才算已登记。
      const files = arr(docs.files)
        .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
        .map((entry) => ({
          path: text(entry.path).trim(),
          registered: entry.registered === true,
          role: text(entry.role).trim(),
          parsed: finiteNum(entry.parsed)
        }))
        .filter((entry) => entry.path)
      const discovered = finiteNum(docs.discovered) ?? (files.length > 0 ? files.length : null)
      const registered = finiteNum(docs.registered) ?? (files.length > 0 ? files.filter((entry) => entry.registered).length : null)
      return {
        docs: { discovered, registered, files },
        mapping: {
          present: mapping.present === true,
          mapped: finiteNum(mapping.mapped),
          unmapped: finiteNum(mapping.unmapped),
          total: finiteNum(mapping.total)
        },
        keys,
        zeroHitKeys,
        invalidTargetKeys,
        skipped,
        warnings: arr(value.warnings).map(warningLabel).filter(Boolean)
      }
    }

    /** 节点卡锚点：同一份文档内 anchor.line 升序即流程顺序，跨文档的行号不可比。 */
    function anchorOf(item) {
      const anchor = obj(item.anchor)
      const raw = anchor.line
      const parsed = raw === null || raw === undefined || raw === '' ? NaN : Number(raw)
      return { doc: text(anchor.doc), line: Number.isFinite(parsed) ? parsed : null }
    }

    /** 详情抽屉的派生字段值：缺失/空白一律显示“文档未提供”，数组/对象降级为可读文本。 */
    function detailValue(value) {
      if (typeof value === 'string') return value.trim() || '文档未提供'
      if (typeof value === 'number' && Number.isFinite(value)) return String(value)
      if (typeof value === 'boolean') return value ? '是' : '否'
      if (Array.isArray(value)) {
        const parts = value
          .filter((entry) => entry !== null && entry !== undefined)
          .map((entry) => (typeof entry === 'string' ? entry.trim() : detailValue(entry)))
          .filter((entry) => entry && entry !== '文档未提供')
        return parts.length > 0 ? parts.join('、') : '文档未提供'
      }
      if (value && typeof value === 'object') {
        try {
          const json = JSON.stringify(value)
          if (json && json !== '{}' && json !== '[]') return json
        } catch { /* 忽略 */ }
      }
      return '文档未提供'
    }

    /** 派生字段优先取 derived，其次兼容顶层/extra 里的旧形状；空值仍返回“文档未提供”。 */
    function derivedFieldOf(item, key) {
      const target = obj(item)
      const derived = obj(target.derived)
      if (Object.prototype.hasOwnProperty.call(derived, key) && detailValue(derived[key]) !== '文档未提供') return derived[key]
      if (Object.prototype.hasOwnProperty.call(target, key) && detailValue(target[key]) !== '文档未提供') return target[key]
      const extra = obj(target.extra)
      if (Object.prototype.hasOwnProperty.call(extra, key)) return extra[key]
      return derived[key]
    }

    /** 队列字段的中文标签 + 原始值：如“阻塞（blocked）”；空白返回 ''。 */
    function queueDetailOf(raw) {
      const value = text(raw).trim()
      if (!value) return ''
      const label = queueLabelOf(value)
      return label === value ? label : `${label}（${value}）`
    }

    /** 来源 anchor 的可复制文本：doc:line；缺行号时只给 doc，缺路径返回 ''。 */
    function anchorTextOf(anchor) {
      const info = obj(anchor)
      const doc = text(info.doc).trim()
      const line = finiteNum(info.line)
      if (!doc) return ''
      return line === null ? doc : `${doc}:${line}`
    }

    /** 行头编号（01…06 / G1…G2）：取 id 末位数字，缺失时退回占位符。 */
    function rowNoOf(id, gate) {
      const hit = /(\d+)\s*$/.exec(text(id))
      if (!hit) return gate ? 'G' : '—'
      const digits = String(Number(hit[1]))
      return gate ? `G${digits}` : digits.padStart(2, '0')
    }

    /**
     * 行集合优先从节点卡派生：id/title 用卡片，同一 anchor.doc 内按 anchor.line 升序。
     * 跨文档行号不可比，故以“节点最多的文档”为主序列，其余文档整体排在主文档之后。
     * 没有节点卡时返回 null，由调用方回退 STAGE_ROWS。
     */
    function deriveNodeRows(entries) {
      if (entries.length === 0) return null
      const docCount = new Map()
      for (const entry of entries) {
        const doc = entry.anchor.doc
        docCount.set(doc, (docCount.get(doc) || 0) + 1)
      }
      let primaryDoc = ''
      let primaryCount = -1
      for (const [doc, count] of docCount) {
        if (count > primaryCount) { primaryDoc = doc; primaryCount = count }
      }
      const docRank = new Map([[primaryDoc, 0]])
      for (const entry of entries) {
        const doc = entry.anchor.doc
        if (docRank.has(doc)) continue
        docRank.set(doc, docRank.size)
      }
      const ordered = entries.slice().sort((a, b) => {
        const rankA = docRank.get(a.anchor.doc) || 0
        const rankB = docRank.get(b.anchor.doc) || 0
        if (rankA !== rankB) return rankA - rankB
        const lineA = a.anchor.line === null ? Infinity : a.anchor.line
        const lineB = b.anchor.line === null ? Infinity : b.anchor.line
        if (lineA !== lineB) return lineA - lineB
        return a.index - b.index
      })
      return ordered.map((entry) => ({
        id: entry.id,
        no: rowNoOf(entry.id, entry.kind === 'gate'),
        title: text(entry.item.title) || entry.id,
        gate: entry.kind === 'gate'
      }))
    }

    function itemMatchesFilter(item, query, adjustedOnly) {
      const overlay = obj(item.overlay)
      const derived = obj(item.derived)
      const adjusted = Boolean((overlay.lane && overlay.lane !== text(derived.lane)) || text(overlay.note))
      if (adjustedOnly && !adjusted) return false
      const q = text(query).trim().toLowerCase()
      if (!q) return true
      // DEC-044：搜索覆盖 ID/标题/备注（原有）以及派生字段 severity/evidence/area/criteria。
      const hay = [
        text(item.id),
        text(item.title),
        text(overlay.note),
        text(derived.severity),
        text(derived.evidence),
        text(derived.area),
        text(derived.criteria)
      ].join(' ').toLowerCase()
      return hay.includes(q)
    }

    /**
     * DEC-043 行动矩阵：行 = 流程节点（stage，默认）或 WBS 工作流（area）；列 = 开放队列五态。
     * kind=issue 的风险/缺口独立展示（buildRiskList），不进行动矩阵、不计入行动待办与未归类行。
     */
    function buildMatrix(items, opts) {
      const filter = obj(opts)
      const query = text(filter.query)
      const adjustedOnly = filter.adjustedOnly === true
      const rowBy = filter.rowBy === 'area' ? 'area' : 'stage'
      const bucket = () => {
        const out = { total: 0 }
        for (const laneId of OPEN_LANE_IDS) out[laneId] = []
        return out
      }
      // 节点卡只贡献行与行头状态，不作为卡片计入任何列（原行为不变）。
      const nodeEntries = new Map()
      for (const raw of arr(items)) {
        const item = obj(raw)
        const kind = text(item.kind)
        if (kind !== 'stage' && kind !== 'gate') continue
        const id = text(item.id).trim().toUpperCase()
        if (!id) continue
        const existing = nodeEntries.get(id)
        if (existing) {
          // 同 id 重复时只保留一行：首次出现的 anchor 决定行序（位置稳定），
          // 最后一张卡只提供展示数据（item/kind → 标题、状态、门禁样式）。
          existing.item = item
          existing.kind = kind
          continue
        }
        nodeEntries.set(id, { id, kind, item, anchor: anchorOf(item), index: nodeEntries.size })
      }
      const derived = deriveNodeRows([...nodeEntries.values()])
      const stageRows = derived || STAGE_ROWS
      const nodes = new Map()
      for (const entry of nodeEntries.values()) nodes.set(entry.id, entry.item)
      // area 视图：行 = kind=wbs 且 derived.area 非空的分组；行序按首次出现（稳定），
      // 无 area 的 WBS 与 next/task/decision 等非 WBS 行动项一律进可见的未归类行。
      const rows = rowBy === 'area' ? [] : stageRows
      if (rowBy === 'area') {
        const seen = new Set()
        for (const raw of arr(items)) {
          const item = obj(raw)
          if (text(item.kind) !== 'wbs') continue
          const area = areaOf(item)
          if (!area || seen.has(area)) continue
          seen.add(area)
          rows.push({
            id: `area:${area}`,
            no: String(rows.length + 1).padStart(2, '0'),
            title: area,
            area: true
          })
        }
      }
      const byRow = new Map()
      for (const row of rows) byRow.set(row.id, bucket())
      const unassigned = bucket()
      const unmappedItems = []
      const doneItems = []
      let adjustedCount = 0
      // 未归类行是否出现看“全量数据里有没有未完成且未归类的行动项”，不受搜索/筛选影响：
      // 行始终可见，格内计数与卡片随筛选变化。已完成项只进“已完成行动项”，不在未归类行重复出现。
      let unassignedOpenTotal = 0
      for (const raw of arr(items)) {
        const item = obj(raw)
        const kind = text(item.kind)
        if (kind === 'stage' || kind === 'gate' || kind === 'issue') continue
        const overlay = obj(item.overlay)
        if ((overlay.lane && overlay.lane !== text(obj(item.derived).lane)) || text(overlay.note)) adjustedCount += 1
        const rowId = rowBy === 'area'
          ? (kind === 'wbs' && areaOf(item) ? `area:${areaOf(item)}` : '')
          : stageOf(item)
        const inMatrix = Boolean(rowId && byRow.has(rowId))
        const lane = laneOf(item)
        if (!inMatrix && lane !== 'done') unassignedOpenTotal += 1
        if (!itemMatchesFilter(item, query, adjustedOnly)) continue
        const target = inMatrix ? byRow.get(rowId) : unassigned
        target.total += 1
        if (lane === 'done') {
          doneItems.push(item)
        } else {
          if (!inMatrix) unmappedItems.push(item)
          const list = target[lane]
          if (Array.isArray(list)) list.push(item)
          else target.todo.push(item)
        }
      }
      const unassignedOpen = OPEN_LANE_IDS.reduce((count, laneId) => count + arr(unassigned[laneId]).length, 0)
      let nodeDoneCount = 0
      for (const node of nodes.values()) {
        if (statusKeyOf(node) === 'done') nodeDoneCount += 1
      }
      const stageCount = stageRows.reduce((count, row) => count + (row.gate ? 0 : 1), 0)
      return {
        rowBy,
        rows,
        stageRows,
        areaCount: rowBy === 'area' ? rows.length : 0,
        nodes,
        byRow,
        unassigned,
        unmappedItems,
        doneItems,
        adjustedCount,
        unassignedOpen,
        unassignedOpenTotal,
        nodeDoneCount,
        nodeCount: nodes.size,
        stageCount,
        gateCount: stageRows.length - stageCount
      }
    }

    /** DEC-043 风险/缺口视图：kind=issue 独立成卡，不计入行动待办分母。 */
    function buildRiskList(items, opts) {
      const filter = obj(opts)
      const query = text(filter.query)
      const adjustedOnly = filter.adjustedOnly === true
      const all = []
      const shown = []
      const severityCounts = new Map()
      let adjustedCount = 0
      for (const raw of arr(items)) {
        const item = obj(raw)
        if (text(item.kind) !== 'issue') continue
        all.push(item)
        const overlay = obj(item.overlay)
        if ((overlay.lane && overlay.lane !== text(obj(item.derived).lane)) || text(overlay.note)) adjustedCount += 1
        const severity = text(obj(item.derived).severity).trim() || '未标注'
        severityCounts.set(severity, (severityCounts.get(severity) || 0) + 1)
        if (!itemMatchesFilter(item, query, adjustedOnly)) continue
        shown.push(item)
      }
      const severities = [...severityCounts.entries()]
        .map(([label, count], index) => ({ label, count, index }))
        .sort((a, b) => {
          const rankA = Object.hasOwn(SEVERITY_RANK, a.label) ? SEVERITY_RANK[a.label] : 9
          const rankB = Object.hasOwn(SEVERITY_RANK, b.label) ? SEVERITY_RANK[b.label] : 9
          return rankA !== rankB ? rankA - rankB : a.index - b.index
        })
        .map(({ label, count }) => ({ label, count }))
      return { items: shown, total: all.length, adjustedCount, severities }
    }

    /* ------------------------------------------------------------------ *
     * 样式：只用 --dsw-alias-* 语义 token，不写死色值。
     * ------------------------------------------------------------------ */
    const STYLES = [
      '.pbp-root{position:relative;height:100%;display:flex;flex-direction:column;gap:12px;padding:16px 20px 18px;',
      'background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);overflow:auto;',
      'font:13px/1.5 -apple-system,"Segoe UI","Microsoft YaHei",system-ui,sans-serif}',
      '.pbp-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}',
      '.pbp-h1{font-size:19px;font-weight:650;line-height:1.3}',
      '.pbp-h2{font-size:12px;font-weight:400;color:var(--dsw-alias-label-secondary)}',
      '.pbp-sub{margin-top:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-acts{display:flex;align-items:center;gap:8px;flex:none}',
      '.pbp-picker{position:relative}',
      '.pbp-pbtn{display:flex;align-items:center;gap:8px;border:1px solid var(--dsw-alias-border-l2);',
      'background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:8px;',
      'padding:6px 10px;font:inherit;font-size:12px;min-width:260px;max-width:min(440px,64vw);cursor:pointer}',
      '.pbp-pname{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pbp-ppath{margin-left:auto;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
      'font:10.5px/1.2 ui-monospace,Consolas,monospace;color:var(--dsw-alias-label-secondary)}',
      '.pbp-cv{color:var(--dsw-alias-label-secondary);font-size:10px}',
      '.pbp-dot{width:7px;height:7px;border-radius:50%;flex:none;display:inline-block}',
      '.pbp-menu{position:absolute;right:0;top:calc(100% + 6px);width:420px;max-width:min(420px,86vw);',
      'background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;',
      'overflow:hidden;z-index:5}',
      '.pbp-menu[data-open=false]{display:none}',
      '.pbp-mhead{padding:8px 12px 6px;font-size:10.5px;color:var(--dsw-alias-label-secondary);',
      'border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-mrow{display:flex;align-items:stretch;border-top:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-mrow[data-on=true]{background:var(--dsw-alias-bg-layer-2)}',
      '.pbp-mrow:hover{background:var(--dsw-alias-bg-layer-2)}',
      '.pbp-mitem{display:flex;align-items:flex-start;gap:8px;flex:1;min-width:0;padding:9px 12px;text-align:left;',
      'background:transparent;border:0;color:inherit;font:inherit;cursor:pointer}',
      '.pbp-munbind{border:0;border-left:1px solid var(--dsw-alias-border-l1);background:transparent;padding:0 10px;',
      'font:inherit;font-size:10.5px;color:var(--dsw-alias-state-error-primary);cursor:pointer;flex:none}',
      '.pbp-munbind:hover{background:var(--dsw-alias-bg-layer-1)}',
      '.pbp-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.pbp-search{flex:1;min-width:160px;max-width:280px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;',
      'background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:4px 9px;font:inherit;font-size:11.5px}',
      '.pbp-chip{border:1px solid var(--dsw-alias-border-l2);border-radius:99px;padding:3px 9px;font:inherit;font-size:11px;',
      'background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pbp-chip[data-on=true]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);',
      'background:var(--dsw-alias-bg-layer-2)}',
      '.pbp-drift{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:8px;font-size:11.5px;',
      'background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}',
      '.pbp-drawer{border:1px dashed var(--dsw-alias-border-l2);border-radius:10px;padding:10px 12px;',
      'display:flex;flex-direction:column;gap:8px;background:var(--dsw-alias-bg-layer-1)}',
      '.pbp-dhead{display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:600;',
      'color:var(--dsw-alias-label-secondary)}',
      '.pbp-dgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px}',
      '.pbp-views{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
      '.pbp-viewtab{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:5px 12px;font:inherit;font-size:12px;',
      'background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pbp-viewtab[data-on=true]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);',
      'background:var(--dsw-alias-bg-layer-2);font-weight:600}',
      '.pbp-flowbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px;border:1px solid var(--dsw-alias-border-l1);',
      'border-radius:10px;background:var(--dsw-alias-bg-layer-1);font-size:11px}',
      '.pbp-flowtitle{font-weight:600;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
      '.pbp-flowchips{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
      '.pbp-flowchip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--dsw-alias-border-l2);border-radius:99px;',
      'padding:2px 9px;background:var(--dsw-alias-bg-layer-2)}',
      '.pbp-flowchip[data-gate=true]{border-style:dashed}',
      '.pbp-flowname{font-weight:600}',
      '.pbp-flowstatus{color:var(--dsw-alias-label-secondary)}',
      '.pbp-risk{display:flex;flex-direction:column;gap:8px}',
      '.pbp-riskhead{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px}',
      '.pbp-risktitle{font-weight:600}',
      '.pbp-risksev,.pbp-risksum{color:var(--dsw-alias-label-secondary);font-size:11px}',
      '.pbp-card[data-risk=true]{padding:9px 11px;gap:4px}',
      '.pbp-card[data-risk=true] .pbp-ct{display:block;-webkit-line-clamp:unset}',
      '.pbp-csev{font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.pbp-csev[data-severity="高"]{color:var(--dsw-alias-state-error-primary)}',
      '.pbp-cedv{font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-secondary);white-space:normal;word-break:break-word}',
      '.pbp-mbody{min-width:0;flex:1}',
      '.pbp-mname{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600}',
      '.pbp-tick{color:var(--dsw-alias-brand-primary);font-size:11px}',
      '.pbp-badge{font-size:9.5px;font-weight:500;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;',
      'padding:0 4px;color:var(--dsw-alias-state-error-primary)}',
      '.pbp-mpath{font:10px/1.3 ui-monospace,Consolas,monospace;color:var(--dsw-alias-label-secondary);',
      'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.pbp-mmetrics{font-size:10px;color:var(--dsw-alias-label-secondary);white-space:normal;text-align:right;',
      'line-height:1.35;flex:none;max-width:150px}',
      '.pbp-mempty{padding:10px 12px;font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-newitem{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:10px 12px;',
      'border:0;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);',
      'color:var(--dsw-alias-brand-primary);font:inherit;font-size:12px;cursor:pointer}',
      '.pbp-kbd{margin-left:auto;font-size:9.5px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-vstack{display:flex;flex-direction:column;gap:8px;min-width:0}',
      '.pbp-matrix{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;overflow:hidden;',
      'background:var(--dsw-alias-bg-layer-1)}',
      '.pbp-mrowhead{display:grid;grid-template-columns:210px repeat(5,minmax(0,1fr));',
      'border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-ch{display:flex;align-items:center;gap:6px;padding:8px 12px;font-size:11.5px;',
      'color:var(--dsw-alias-label-secondary);border-left:1px solid var(--dsw-alias-border-l1);min-width:0}',
      '.pbp-ch[data-first=true]{border-left:0}',
      '.pbp-chnote{font-size:10px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-row{display:grid;grid-template-columns:210px repeat(5,minmax(0,1fr));',
      'border-top:1px solid var(--dsw-alias-border-l1);min-height:74px}',
      '.pbp-row[data-gate=true]{background:var(--dsw-alias-bg-layer-2)}',
      '.pbp-row[data-unassigned=true]{border-top:1px dashed var(--dsw-alias-border-l2)}',
      '.pbp-node{display:flex;flex-direction:column;gap:3px;padding:9px 12px;min-width:0;',
      'border-right:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-no{font:600 10px/1 ui-monospace,Consolas,monospace;color:var(--dsw-alias-label-secondary)}',
      '.pbp-nm{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;line-height:1.3;min-width:0}',
      '.pbp-tag{font-size:9px;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;padding:0 4px;',
      'color:var(--dsw-alias-label-secondary);flex:none}',
      '.pbp-meta{font-size:10px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-cell{display:flex;flex-direction:column;gap:6px;padding:7px 9px;min-width:0;',
      'border-left:1px solid var(--dsw-alias-border-l1);transition:background .12s ease}',
      '.pbp-cell[data-drop=true]{background:var(--dsw-alias-bg-layer-2);outline:1px dashed var(--dsw-alias-brand-primary);outline-offset:-2px}',
      '.pbp-card{display:flex;flex-direction:column;gap:3px;padding:6px 8px;',
      'background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:7px}',
      '.pbp-card[draggable=true]{cursor:grab}',
      '.pbp-card[data-tone=b]{border-left:2px solid var(--dsw-alias-state-error-primary)}',
      '.pbp-card[data-tone=v]{border-left:2px solid var(--dsw-alias-brand-primary)}',
      '.pbp-ctop{display:flex;align-items:center;gap:6px;min-width:0}',
      '.pbp-id{font:600 9.5px/1.4 ui-monospace,Consolas,monospace;color:var(--dsw-alias-label-secondary);',
      'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}',
      '.pbp-ov{font-size:9px;border:1px solid var(--dsw-alias-brand-primary);border-radius:4px;',
      'padding:0 4px;color:var(--dsw-alias-brand-primary);flex:none}',
      '.pbp-cmeta{display:flex;flex-wrap:wrap;gap:2px 8px;font-size:9.5px;line-height:1.4;color:var(--dsw-alias-label-secondary)}',
      '.pbp-cev{white-space:nowrap}',
      '.pbp-cq,.pbp-covq{white-space:normal;word-break:break-word}',
      '.pbp-covq{color:var(--dsw-alias-brand-primary)}',
      '.pbp-ccount{font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
      '.pbp-diag{display:flex;flex-direction:column;gap:3px;padding:8px 12px;border-radius:8px;',
      'border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);',
      'font-size:11px;line-height:1.5;color:var(--dsw-alias-label-primary)}',
      '.pbp-diagrow{word-break:break-word}',
      '.pbp-diagstrong{font-weight:600}',
      '.pbp-diagwarn{color:var(--dsw-alias-state-error-primary)}',
      '.pbp-donecounts{white-space:nowrap;color:var(--dsw-alias-label-secondary)}',
      '.pbp-cbtn{border:0;background:transparent;padding:0 4px;border-radius:4px;font:inherit;font-size:10px;',
      'color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none}',
      '.pbp-cbtn:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}',
      '.pbp-ct{margin:0;font-size:11.5px;font-weight:600;line-height:1.32;display:-webkit-box;',
      '-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
      '.pbp-cnote{font-size:10.5px;line-height:1.35;color:var(--dsw-alias-label-secondary);',
      'padding-top:2px;border-top:1px dashed var(--dsw-alias-border-l1)}',
      '.pbp-cedit{display:flex;flex-direction:column;gap:5px;margin-top:4px;padding-top:5px;',
      'border-top:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-cmoves{display:flex;flex-wrap:wrap;gap:4px}',
      '.pbp-cmini{border:1px solid var(--dsw-alias-border-l2);border-radius:5px;padding:2px 6px;',
      'font:inherit;font-size:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer}',
      '.pbp-cmini:disabled{opacity:.45;cursor:not-allowed}',
      '.pbp-cnoteedit{display:flex;gap:4px;align-items:center}',
      '.pbp-cinp{flex:1;min-width:0;border:1px solid var(--dsw-alias-border-l2);border-radius:5px;',
      'background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:2px 6px;font:inherit;font-size:10.5px}',
      '.pbp-undo{display:flex;align-items:center;gap:8px;padding:7px 12px;border-radius:8px;',
      'background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-brand-primary);font-size:11.5px}',
      '.pbp-undotxt{flex:1;min-width:0}',
      '.pbp-more{align-self:flex-start;background:transparent;border:0;padding:1px 2px;font:inherit;',
      'font-size:10px;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pbp-none{padding:2px;font-size:10.5px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:10.5px;',
      'color:var(--dsw-alias-label-secondary)}',
      '.pbp-lg{display:inline-flex;align-items:center;gap:5px}',
      '.pbp-tip{margin-left:auto;flex:1;min-width:220px;text-align:right;font-size:10px}',
      '.pbp-groups{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:10.5px;',
      'color:var(--dsw-alias-label-secondary)}',
      '.pbp-gchip{border:1px solid var(--dsw-alias-border-l1);border-radius:5px;padding:1px 6px;',
      'background:var(--dsw-alias-bg-layer-1)}',
      '.pbp-state{display:flex;flex-direction:column;align-items:center;gap:8px;padding:22px 16px;',
      'border:1px dashed var(--dsw-alias-border-l2);border-radius:10px;text-align:center}',
      '.pbp-empty{font-size:12.5px;font-weight:600}',
      '.pbp-hint{max-width:640px;font-size:11px;color:var(--dsw-alias-label-secondary);line-height:1.6}',
      '.pbp-note{font-size:10.5px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center}',
      '.pbp-btn{border:1px solid var(--dsw-alias-border-l2);border-radius:7px;padding:5px 10px;',
      'font:inherit;font-size:11.5px;background:var(--dsw-alias-bg-layer-1);',
      'color:var(--dsw-alias-label-primary);cursor:pointer}',
      '.pbp-btn[data-primary=true]{border-color:var(--dsw-alias-brand-primary);',
      'color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}',
      '.pbp-btn:disabled{opacity:.55;cursor:not-allowed}',
      '.pbp-notice{font-size:11px;color:var(--dsw-alias-brand-primary)}',
      '.pbp-errs{font-size:10.5px;color:var(--dsw-alias-state-error-primary)}',
      '.pbp-overlay{position:absolute;inset:0;z-index:6;display:flex;align-items:flex-start;justify-content:center}',
      '.pbp-dim{position:absolute;inset:0;background:var(--dsw-alias-bg-base);opacity:.55}',
      '.pbp-modal{position:relative;margin-top:32px;width:min(560px,calc(100% - 24px));',
      'max-height:calc(100% - 64px);overflow:auto;background:var(--dsw-alias-bg-layer-1);',
      'border:1px solid var(--dsw-alias-border-l2);border-radius:12px;z-index:7}',
      '.pbp-mtop{padding:13px 16px 10px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-mtitle{font-size:15px;font-weight:650}',
      '.pbp-msub{margin-top:3px;font-size:11.5px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-field{display:grid;grid-template-columns:96px minmax(0,1fr);gap:8px;align-items:center;',
      'padding:10px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-k{font-size:11.5px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-k[data-req=true]{color:var(--dsw-alias-state-error-primary)}',
      '.pbp-rowin{display:flex;gap:6px;min-width:0}',
      '.pbp-inp{width:100%;min-width:0;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;',
      'background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);',
      'padding:6px 8px;font:11.5px/1.4 ui-monospace,Consolas,monospace}',
      '.pbp-inp:focus{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.pbp-tick{display:flex;align-items:center;gap:6px;font-size:11px;line-height:1.4;',
      'color:var(--dsw-alias-label-secondary)}',
      '.pbp-check{padding:9px 16px;display:flex;flex-direction:column;gap:5px;',
      'background:var(--dsw-alias-bg-layer-2);border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-checkline{display:flex;align-items:flex-start;gap:7px;font-size:11px;line-height:1.5;',
      'color:var(--dsw-alias-label-secondary)}',
      '.pbp-ok{color:var(--dsw-alias-state-success-primary)}',
      '.pbp-bad{color:var(--dsw-alias-state-error-primary)}',
      '.pbp-mute{color:var(--dsw-alias-label-secondary)}',
      '.pbp-snip{margin:0;padding:8px 16px;max-height:180px;overflow:auto;',
      'background:var(--dsw-alias-bg-layer-2);border-bottom:1px solid var(--dsw-alias-border-l1);',
      'font:10.5px/1.5 ui-monospace,Consolas,monospace;color:var(--dsw-alias-label-secondary);',
      'white-space:pre-wrap;word-break:break-all}',
      '.pbp-mfoot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:11px 16px}',
      '.pbp-mnote{flex:1;min-width:180px;font-size:10px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
      // DEC-044 文档来源视图（只读）
      '.pbp-docs{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);',
      'border-radius:10px;background:var(--dsw-alias-bg-layer-1);min-width:0}',
      '.pbp-docshead{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '.pbp-docstitle{font-size:12.5px;font-weight:600}',
      '.pbp-docsnote{font-size:10.5px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-docstats{display:flex;flex-wrap:wrap;gap:6px}',
      '.pbp-docstat{border:1px solid var(--dsw-alias-border-l2);border-radius:99px;padding:2px 9px;font-size:10.5px;',
      'background:var(--dsw-alias-bg-layer-2);white-space:nowrap}',
      '.pbp-docsrow{font-size:11px;color:var(--dsw-alias-label-primary);word-break:break-word}',
      '.pbp-doclist{list-style:none;margin:0;padding:0;max-height:440px;overflow:auto;border-top:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-docrow{display:grid;grid-template-columns:minmax(0,1fr) 56px 150px 86px;align-items:center;gap:8px;',
      'padding:5px 4px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:11px;min-width:0}',
      '.pbp-docpath{font:10.5px/1.4 ui-monospace,Consolas,monospace;color:var(--dsw-alias-label-primary);',
      'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
      '.pbp-docflag{font-size:10px;font-weight:600;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
      '.pbp-docflag[data-registered=true]{color:var(--dsw-alias-state-success-primary)}',
      '.pbp-docrole{font-size:10.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pbp-docparsed{font-size:10.5px;color:var(--dsw-alias-label-secondary);text-align:right;white-space:nowrap}',
      // 卡片详情抽屉（只读）：右侧抽屉展示完整派生字段与原文上下文，不写服务端。
      '.pbp-dbtn{border:1px solid var(--dsw-alias-border-l2);border-radius:5px;padding:0 6px;font:inherit;font-size:9.5px;',
      'line-height:1.5;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none}',
      '.pbp-dbtn:hover{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}',
      '.pbp-detail-overlay{position:absolute;inset:0;z-index:8;display:flex;justify-content:flex-end}',
      '.pbp-detail-dim{position:absolute;inset:0;background:var(--dsw-alias-bg-base);opacity:.55}',
      '.pbp-detail{position:relative;z-index:9;display:flex;flex-direction:column;width:min(560px,calc(100% - 24px));',
      'height:100%;overflow:auto;background:var(--dsw-alias-bg-layer-1);border-left:1px solid var(--dsw-alias-border-l2)}',
      '.pbp-dtop{display:flex;align-items:flex-start;gap:10px;padding:13px 16px 10px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-dtopmain{flex:1;min-width:0}',
      '.pbp-dtitle{font-size:15px;font-weight:650;line-height:1.35;word-break:break-word}',
      '.pbp-dsub{margin-top:3px;font-size:10.5px;color:var(--dsw-alias-label-secondary)}',
      '.pbp-dfields{display:flex;flex-direction:column;padding:4px 16px 8px}',
      '.pbp-dfield{display:grid;grid-template-columns:140px minmax(0,1fr);gap:8px;padding:5px 0;',
      'border-bottom:1px solid var(--dsw-alias-border-l1);font-size:11.5px;line-height:1.5}',
      '.pbp-dk{color:var(--dsw-alias-label-secondary);word-break:break-word}',
      '.pbp-dv{color:var(--dsw-alias-label-primary);white-space:pre-wrap;word-break:break-word;min-width:0}',
      '.pbp-dv[data-mono=true]{font:10.5px/1.5 ui-monospace,Consolas,monospace}',
      '.pbp-dsource{margin:6px 16px 16px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;',
      'background:var(--dsw-alias-bg-layer-2);display:flex;flex-direction:column;gap:6px;min-width:0}',
      '.pbp-dshead{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '.pbp-dstitle{font-size:12px;font-weight:600;word-break:break-word}',
      '.pbp-dsnote{font-size:10.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);word-break:break-word}',
      '.pbp-dsfail{color:var(--dsw-alias-state-error-primary)}',
      '.pbp-dslines{display:flex;flex-direction:column;gap:1px;margin:0;padding:4px 0 0;max-height:320px;overflow:auto;',
      'font:10.5px/1.55 ui-monospace,Consolas,monospace;border-top:1px solid var(--dsw-alias-border-l1)}',
      '.pbp-srcline{display:grid;grid-template-columns:44px minmax(0,1fr);gap:8px;padding:0 4px;border-radius:4px;min-width:0}',
      '.pbp-srcline[data-anchor=true]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-weight:600}',
      '.pbp-srcln{color:var(--dsw-alias-label-secondary);text-align:right;user-select:none}',
      '.pbp-srctext{white-space:pre-wrap;word-break:break-word;min-width:0}',
      '.pbp-dcopy{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.pbp-dcopymsg{font-size:10px;color:var(--dsw-alias-label-secondary);word-break:break-all}',
      // DEC-044 窄屏（≤1200px）：五列矩阵不再压缩——列最小 150px、行最小总宽 960px（210 + 5×150），容器横向滚动。
      '@media (max-width:1200px){.pbp-matrix{overflow-x:auto;overflow-y:hidden}.pbp-mrowhead,.pbp-row{grid-template-columns:210px repeat(5,minmax(150px,1fr));min-width:960px}}'
    ].join('')

    /* ------------------------------------------------------------------ *
     * 原子组件：全部无 hooks、无副作用，任何 props 都不抛。
     * ------------------------------------------------------------------ */
    function Dot(props) {
      const input = props || {}
      const color = DOT_TONES[text(input.tone, 'mute')] || DOT_TONES.mute
      return h('span', { className: 'pbp-dot', style: { background: color }, 'aria-hidden': 'true' })
    }

    function Card(props) {
      const input = obj(props)
      const item = obj(input.item)
      const kind = text(item.kind)
      const id = text(item.id, '—')
      const label = KIND_LABEL[kind] || kind || '记录'
      const lane = text(input.lane)
      const tone = lane === 'blocked' ? 'b' : (lane === 'decision' ? 'v' : '')
      const title = text(item.title) || text(obj(item.extra).note) || '（无标题）'
      const overlay = obj(item.overlay)
      const note = text(overlay.note)
      const adjusted = Boolean(overlay.lane && overlay.lane !== text(obj(item.derived).lane))
      const key = text(input.cardKey)
      const editing = Boolean(key && input.activeCardKey === key)
      const busy = input.writeBusy === true
      const canWrite = typeof input.onMove === 'function' || typeof input.onPatch === 'function'
      // DEC-043：风险/缺口卡片（kind=issue）额外展示严重度与证据原文，状态/队列沿用同一套 overlay 口径。
      const risk = input.risk === true
      const derived = obj(item.derived)
      const severity = text(derived.severity).trim() || '未标注'
      const evidence = text(derived.evidence).trim()
      // 证据状态（来自文档派生）与工作队列分开显示；人工覆盖写清“人工：X（文档：Y）”，不再混为一谈。
      const statusKey = statusKeyOf(item)
      const statusLabel = STATUS_LABEL[statusKey]
      const docLane = text(derived.lane) || text(item.lane)
      const manualLane = text(overlay.lane)
      const detailOpen = Boolean(key && text(input.detailKey) === key)
      const canDetail = typeof input.onOpenDetail === 'function'

      return h('article', {
        className: 'pbp-card',
        'data-tone': tone,
        'data-card-id': id,
        'data-risk': risk ? 'true' : undefined,
        'data-severity': risk ? severity : undefined,
        draggable: typeof input.onDragStart === 'function' && !busy,
        onDragStart: typeof input.onDragStart === 'function'
          ? (event) => {
              try {
                if (event && event.dataTransfer) {
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', id)
                }
              } catch { /* 忽略 */ }
              input.onDragStart(item, lane)
            }
          : undefined,
        onDragEnd: typeof input.onDragEnd === 'function' ? () => input.onDragEnd() : undefined
      },
        h('div', { className: 'pbp-ctop' },
          h('span', { className: 'pbp-id' }, `${id} · ${label}`),
          adjusted ? h('span', { className: 'pbp-ov' }, '已调整') : null,
          canDetail
            ? h('button', {
                type: 'button',
                className: 'pbp-dbtn',
                'data-action': 'detail',
                'aria-label': `查看卡片 ${id} 详情`,
                'aria-haspopup': 'dialog',
                'aria-expanded': detailOpen ? 'true' : 'false',
                onClick: (event) => {
                  if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
                  if (typeof input.onOpenDetail === 'function') input.onOpenDetail(item, key)
                }
              }, '详情')
            : null,
          canWrite
            ? h('button', {
                type: 'button',
                className: 'pbp-cbtn',
                'aria-label': `调整卡片 ${id}`,
                'aria-expanded': editing ? 'true' : 'false',
                onClick: () => { if (typeof input.onToggleEdit === 'function') input.onToggleEdit(key, note) }
              }, editing ? '收起' : '调整')
            : null),
        h('h4', { className: 'pbp-ct' }, title),
        risk ? h('div', { className: 'pbp-csev', 'data-severity': severity }, `严重度：${severity}`) : null,
        risk ? h('div', { className: 'pbp-cedv' }, `证据：${evidence || '未提供'}`) : null,
        h('div', { className: 'pbp-cmeta' },
          h('span', { className: 'pbp-cev', 'data-status': statusKey }, `${risk ? '状态' : '证据'}：${statusLabel}`),
          manualLane
            ? h('span', { className: 'pbp-covq', 'data-queue': 'manual' }, `人工：${queueLabelOf(manualLane)}（文档：${queueLabelOf(docLane)}）`)
            : h('span', { className: 'pbp-cq', 'data-queue': 'derived' }, `原始队列：${queueLabelOf(docLane)}`)),
        note ? h('div', { className: 'pbp-cnote' }, `备注：${note}`) : null,
        editing
          ? h('div', { className: 'pbp-cedit' },
              h('div', { className: 'pbp-cmoves' },
                CARD_MOVE_TARGETS.map((target) => h('button', {
                  key: target.id,
                  type: 'button',
                  className: 'pbp-cmini',
                  disabled: busy || lane === target.id,
                  'data-move-to': target.id,
                  onClick: () => { if (typeof input.onMove === 'function') input.onMove(item, target.id) }
                }, target.label))),
              h('div', { className: 'pbp-cnoteedit' },
                h('input', {
                  className: 'pbp-cinp',
                  value: text(input.noteDraft),
                  placeholder: '添加备注（留空保存可清空）',
                  'aria-label': `卡片 ${id} 备注`,
                  onChange: (event) => {
                    if (typeof input.onNoteChange === 'function') input.onNoteChange(text(event && event.target && event.target.value))
                  }
                }),
                h('button', {
                  type: 'button',
                  className: 'pbp-cmini',
                  disabled: busy,
                  onClick: () => { if (typeof input.onPatch === 'function') input.onPatch(item, text(input.noteDraft)) }
                }, '保存备注')))
          : null)
    }

    function Cell(props) {
      const input = props || {}
      const list = arr(input.items)
      const expanded = obj(input.expanded)
      const cellKey = text(input.cellKey)
      const open = expanded[cellKey] === true
      const shown = open ? list : list.slice(0, 2)
      const hidden = Math.max(list.length - shown.length, 0)
      const onToggle = typeof input.onToggle === 'function' ? input.onToggle : null
      const lane = text(input.lane)
      const isDropTarget = Boolean(cellKey && input.dragOverCell === cellKey)
      const showCount = input.showCount === true
      const column = LANE_COLUMNS.find((entry) => entry.id === lane) || null
      return h('div', {
        className: 'pbp-cell',
        role: 'cell',
        'data-drop': isDropTarget ? 'true' : 'false',
        onDragOver: typeof input.onDragOver === 'function'
          ? (event) => {
              if (event && typeof event.preventDefault === 'function') event.preventDefault()
              input.onDragOver(cellKey)
            }
          : undefined,
        onDragLeave: typeof input.onDragLeave === 'function' ? () => input.onDragLeave(cellKey) : undefined,
        onDrop: typeof input.onDrop === 'function'
          ? (event) => {
              if (event && typeof event.preventDefault === 'function') event.preventDefault()
              input.onDrop(lane, cellKey)
            }
          : undefined
      },
        showCount
          ? h('span', { className: 'pbp-ccount', 'data-lane': lane }, `${column ? column.shortLabel : lane} ${list.length}`)
          : null,
        shown.length === 0 ? h('span', { className: 'pbp-none' }, '无事项') : null,
        shown.map((it, index) => {
          const ck = `${cellKey}:${cardKeyOf(it, index)}`
          return h(Card, {
            key: ck,
            cardKey: ck,
            item: it,
            lane,
            activeCardKey: input.activeCardKey,
            noteDraft: input.noteDraft,
            writeBusy: input.writeBusy,
            onToggleEdit: input.onToggleEdit,
            onNoteChange: input.onNoteChange,
            onMove: input.onMove,
            onPatch: input.onPatch,
            onDragStart: input.onDragStart,
            onDragEnd: input.onDragEnd,
            detailKey: input.detailKey,
            onOpenDetail: input.onOpenDetail
          })
        }),
        list.length > 2
          ? h('button', {
              key: 'more',
              className: 'pbp-more',
              type: 'button',
              onClick: () => { if (onToggle) onToggle(cellKey) }
            }, open ? '收起' : `＋ ${hidden} 展开`)
          : null)
    }

    function StageRow(props) {
      const input = props || {}
      const row = obj(input.row)
      const node = input.node ? obj(input.node) : null
      const bucket = obj(input.bucket)
      const rowBy = input.rowBy === 'area' ? 'area' : 'stage'
      const statusKey = node ? (text(obj(node.derived).status) || text(node.status) || 'unknown') : ''
      const title = (node && text(node.title)) || text(row.title, '未命名节点')
      // 手工 board 的派生状态可能是原型键（如 "__proto__"）：STATUS_TAG / STATUS_LABEL
      // 都只认自有键，避免把 Object.prototype 对象当 React 子节点或插进文案。
      const tag = Object.hasOwn(STATUS_TAG, statusKey) ? STATUS_TAG[statusKey] : ''
      const statusLabel = node
        ? (Object.hasOwn(STATUS_LABEL, statusKey) ? STATUS_LABEL[statusKey] : STATUS_LABEL.unknown)
        : '节点未建'
      const openCount = OPEN_LANE_IDS.reduce((count, laneId) => count + arr(bucket[laneId]).length, 0)
      const meta = row.unassigned
        ? (rowBy === 'area'
            ? `无 area / 非 WBS · 未归类 ${openCount} 张未完成卡`
            : `缺 stage 证据 · 未归类 ${openCount} 张未完成卡`)
        : (row.area === true
            ? `工作流 · ${num(bucket.total)} 张卡`
            : `${statusLabel} · ${num(bucket.total)} 张卡`)
      return h('div', {
        className: 'pbp-row',
        role: 'row',
        'data-gate': row.gate ? 'true' : 'false',
        'data-area': row.area === true ? 'true' : 'false',
        'data-unassigned': row.unassigned ? 'true' : 'false'
      },
        h('div', { className: 'pbp-node' },
          h('span', { className: 'pbp-no' }, text(row.no, '—')),
          h('span', { className: 'pbp-nm' },
            h('span', null, title),
            tag ? h('span', { className: 'pbp-tag' }, tag) : null),
          h('span', { className: 'pbp-meta' }, meta)),
        LANE_COLUMNS.map((column) => h(Cell, {
          key: column.id,
          cellKey: `${text(row.id, 'row')}|${column.id}`,
          lane: column.id,
          items: arr(bucket[column.id]),
          showCount: row.unassigned === true || row.area === true,
          expanded: input.expanded,
          onToggle: input.onToggle,
          activeCardKey: input.activeCardKey,
          noteDraft: input.noteDraft,
          writeBusy: input.writeBusy,
          dragOverCell: input.dragOverCell,
          onToggleEdit: input.onToggleEdit,
          onNoteChange: input.onNoteChange,
          onMove: input.onMove,
          onPatch: input.onPatch,
          onDragStart: input.onDragStart,
          onDragEnd: input.onDragEnd,
          onDragOver: input.onDragOver,
          onDragLeave: input.onDragLeave,
          onDrop: input.onDrop,
          detailKey: input.detailKey,
          onOpenDetail: input.onOpenDetail
        })))
    }

    function Matrix(props) {
      const input = props || {}
      const grid = obj(input.matrix)
      const rowBy = grid.rowBy === 'area' ? 'area' : 'stage'
      const nodes = grid.nodes instanceof Map ? grid.nodes : new Map()
      const byRow = grid.byRow instanceof Map ? grid.byRow : new Map()
      const head = h('div', { className: 'pbp-mrowhead', role: 'row' },
        h('div', { className: 'pbp-ch', 'data-first': 'true', role: 'columnheader' }, rowBy === 'area' ? '工作流' : '流程节点'),
        LANE_COLUMNS.map((column) => h('div', {
          className: 'pbp-ch',
          key: column.id,
          role: 'columnheader'
        },
          h(Dot, { tone: column.id }),
          h('span', null, column.label),
          h('span', { className: 'pbp-chnote' }, column.note))))
      const rowDefs = Array.isArray(grid.rows) ? grid.rows : STAGE_ROWS
      // DEC-039：存在未归类非完成项时，未归类/待归属行永远跟在行集合之后、始终可见。
      const displayRows = num(grid.unassignedOpenTotal) > 0 ? [...rowDefs, UNASSIGNED_ROW] : rowDefs
      const rows = displayRows.map((row) => {
        const unassignedRow = row.unassigned === true
        return h(StageRow, {
          key: row.id,
          row,
          rowBy,
          node: unassignedRow || row.area === true ? null : (nodes.get(row.id) || null),
          bucket: unassignedRow ? obj(grid.unassigned) : (byRow.get(row.id) || {}),
          expanded: input.expanded,
          onToggle: input.onToggle,
          activeCardKey: input.activeCardKey,
          noteDraft: input.noteDraft,
          writeBusy: input.writeBusy,
          dragOverCell: input.dragOverCell,
          onToggleEdit: input.onToggleEdit,
          onNoteChange: input.onNoteChange,
          onMove: input.onMove,
          onPatch: input.onPatch,
          onDragStart: input.onDragStart,
          onDragEnd: input.onDragEnd,
          onDragOver: input.onDragOver,
          onDragLeave: input.onDragLeave,
          onDrop: input.onDrop,
          detailKey: input.detailKey,
          onOpenDetail: input.onOpenDetail
        })
      })
      return h('div', {
        className: 'pbp-matrix',
        role: 'table',
        'data-row-by': rowBy,
        'aria-label': rowBy === 'area' ? '按工作流的项目看板矩阵' : '按流程节点的项目看板矩阵'
      }, head, rows)
    }

    /** DEC-043：area 视图不丢流程节点——8 个阶段/门禁节点以流程条摘要展示（只读，不进行动矩阵）。 */
    function FlowBar(props) {
      const input = props || {}
      const rows = arr(input.rows)
      const nodes = input.nodes instanceof Map ? input.nodes : new Map()
      if (rows.length === 0) return null
      return h('div', { className: 'pbp-flowbar', 'data-flowbar': 'true', role: 'group', 'aria-label': '流程节点摘要' },
        h('span', { className: 'pbp-flowtitle' }, `流程节点（${num(input.stageCount)} 阶段 + ${num(input.gateCount)} 门禁）`),
        h('div', { className: 'pbp-flowchips' },
          rows.map((row) => {
            const node = nodes.get(row.id) || null
            const statusKey = node ? statusKeyOf(node) : 'unknown'
            const tag = node && Object.hasOwn(STATUS_TAG, statusKey) ? STATUS_TAG[statusKey] : ''
            const label = node
              ? (Object.hasOwn(STATUS_LABEL, statusKey) ? STATUS_LABEL[statusKey] : STATUS_LABEL.unknown)
              : '节点未建'
            return h('span', {
              key: row.id,
              className: 'pbp-flowchip',
              'data-node-id': row.id,
              'data-gate': row.gate ? 'true' : 'false'
            },
              h('span', { className: 'pbp-no' }, text(row.no, '—')),
              h('span', { className: 'pbp-flowname' }, text(row.title, row.id)),
              h('span', { className: 'pbp-flowstatus' }, `${tag ? `${tag} ` : ''}${label}`))
          })))
    }

    /** DEC-043/044：视图切换——按流程节点 / 按工作流 / 风险与缺口 / 文档来源。 */
    function ViewTabs(props) {
      const input = props || {}
      const active = normalizeViewMode(input.viewMode) || 'stage'
      const riskCount = num(input.riskCount)
      const docsCount = finiteNum(input.docsCount)
      return h('div', { className: 'pbp-views', role: 'tablist', 'aria-label': '看板视图切换' },
        VIEW_MODES.map((mode) => h('button', {
          key: mode,
          type: 'button',
          role: 'tab',
          className: 'pbp-viewtab',
          'data-view': mode,
          'data-on': active === mode ? 'true' : 'false',
          'aria-selected': active === mode ? 'true' : 'false',
          onClick: () => { if (typeof input.onSwitch === 'function') input.onSwitch(mode) }
        }, mode === 'risk'
          ? `${VIEW_LABEL[mode]} (${riskCount})`
          : (mode === 'docs' && docsCount !== null ? `${VIEW_LABEL[mode]} (${docsCount})` : VIEW_LABEL[mode]))))
    }

    function Legend(props) {
      const input = props || {}
      const rowBy = input.rowBy === 'area' ? 'area' : 'stage'
      const stages = num(input.stageCount, 8)
      const gates = num(input.gateCount, 2)
      const areas = num(input.areaCount)
      return h('div', { className: 'pbp-foot' },
        LANE_COLUMNS.map((column) => h('span', { className: 'pbp-lg', key: column.id },
          h(Dot, { tone: column.id }), `${column.label}（${column.note}）`)),
        // 节点完成（阶段/门禁）与行动项完成分开计数，口径不混。
        h('span', { className: 'pbp-donecounts' },
          `节点已完成 ${num(input.nodeDoneCount)}/${num(input.nodeCount)} · 行动项已完成 ${num(input.actionDoneCount)}`),
        h('span', { className: 'pbp-tip' }, rowBy === 'area'
          ? `行 = 工作流（${areas} 个）· 格内上限 2 张`
          : `行 = 流程节点（${stages} 阶段 + ${gates} 门禁）· 格内上限 2 张`))
    }

    /**
     * P0 映射诊断（只读）：覆盖率、文档登记、stageMap 命中/零命中键、无效目标键、跳过表与告警。
     * 诊断缺失或不完整时只显示由 items 计算的未归类数，保证面板不崩、不假装健康。
     */
    function Diagnostics(props) {
      const input = props || {}
      const diag = input.diag && typeof input.diag === 'object' ? input.diag : null
      const fallback = num(input.unassignedCount)
      const rows = []
      if (!diag) {
        rows.push(h('div', {
          key: 'coverage', className: 'pbp-diagrow pbp-diagstrong', 'data-diag': 'coverage'
        }, `未归类（未完成）：${fallback}`))
        rows.push(h('div', {
          key: 'missing', className: 'pbp-diagrow pbp-mute', 'data-diag': 'missing'
        }, '映射诊断未提供：未归类数仅按看板条目计算（后端未返回 diagnostics）。'))
        return h('div', {
          className: 'pbp-diag', 'data-diagnostics': 'missing', role: 'status', 'aria-label': '映射诊断'
        }, rows)
      }
      const mapping = obj(diag.mapping)
      const docs = obj(diag.docs)
      const mapped = mapping.mapped
      const unmapped = mapping.unmapped
      const total = mapping.total !== null && mapping.total !== undefined
        ? mapping.total
        : (mapped !== null && mapped !== undefined && unmapped !== null && unmapped !== undefined ? mapped + unmapped : null)
      if (mapped !== null && mapped !== undefined && unmapped !== null && unmapped !== undefined) {
        rows.push(h('div', {
          key: 'coverage', className: 'pbp-diagrow pbp-diagstrong', 'data-diag': 'coverage'
        }, `映射覆盖：已归类 ${mapped}/${total !== null && total !== undefined ? total : '—'} · 未归类 ${unmapped}`))
      } else {
        rows.push(h('div', {
          key: 'coverage', className: 'pbp-diagrow pbp-diagstrong', 'data-diag': 'coverage'
        }, `未归类（未完成）：${fallback}`))
        rows.push(h('div', {
          key: 'incomplete', className: 'pbp-diagrow pbp-mute', 'data-diag': 'incomplete'
        }, '映射诊断缺少覆盖计数：未归类数仅按看板条目计算。'))
      }
      if (docs.discovered !== null || docs.registered !== null) {
        rows.push(h('div', {
          key: 'docs', className: 'pbp-diagrow', 'data-diag': 'docs'
        }, `文档登记：已登记 ${docs.registered !== null ? docs.registered : '—'}/${docs.discovered !== null ? docs.discovered : '—'}`))
      }
      const keys = arr(diag.keys).filter((entry) => entry && entry.key)
      if (keys.length > 0 || mapping.present === false) {
        const keyText = keys.length > 0
          ? keys.map((entry) => `${entry.key} → ${entry.target || '（空目标）'}（命中 ${entry.hits !== null ? entry.hits : '—'}${entry.targetExists === false ? '，目标不存在' : ''}）`).join('；')
          : '未配置任何映射键'
        rows.push(h('div', {
          key: 'keys', className: 'pbp-diagrow', 'data-diag': 'keys'
        }, `stageMap：${keyText}`))
      }
      const zeroHitKeys = arr(diag.zeroHitKeys).filter(Boolean)
      if (zeroHitKeys.length > 0) {
        rows.push(h('div', {
          key: 'zero-hit', className: 'pbp-diagrow pbp-diagwarn', 'data-diag': 'zero-hit'
        }, `零命中键：${zeroHitKeys.join('、')}`))
      }
      const invalidTargetKeys = arr(diag.invalidTargetKeys).filter(Boolean)
      if (invalidTargetKeys.length > 0) {
        rows.push(h('div', {
          key: 'invalid-targets', className: 'pbp-diagrow pbp-diagwarn', 'data-diag': 'invalid-targets'
        }, `目标不存在键：${invalidTargetKeys.join('、')}`))
      }
      const skipped = obj(diag.skipped)
      if (num(skipped.count) > 0) {
        const labels = arr(skipped.labels).filter(Boolean)
        const shown = labels.slice(0, 5)
        rows.push(h('div', {
          key: 'skipped', className: 'pbp-diagrow', 'data-diag': 'skipped'
        }, `跳过表 ${num(skipped.count)} 张${shown.length > 0 ? `：${shown.join('；')}${labels.length > shown.length ? `；等 ${labels.length} 个文件` : ''}` : ''}`))
      }
      const warnings = arr(diag.warnings).filter(Boolean)
      if (warnings.length > 0) {
        rows.push(h('div', {
          key: 'warnings', className: 'pbp-diagrow pbp-diagwarn', 'data-diag': 'warnings'
        }, `告警：${warnings.join('；')}`))
      }
      return h('div', {
        className: 'pbp-diag', 'data-diagnostics': 'present', role: 'status', 'aria-label': '映射诊断'
      }, rows)
    }

    /**
     * DEC-044 文档来源视图（只读）：/project-board/board 顶层 diagnostics.docs.files 的逐份清单
     * （path / 已登记·仅参考 / role / parsed 条数）、发现·登记·未登记·解析条目统计、跳过表张数及 reason。
     * 诊断缺失、清单为空、旧后端未返回 files 时都降级为说明文案，绝不伪造清单、绝不写服务端。
     */
    function DocsView(props) {
      const input = obj(props)
      const diag = input.diag && typeof input.diag === 'object' ? input.diag : null
      const shell = (state, children) => h('div', {
        className: 'pbp-docs', 'data-docs-view': state, role: 'region', 'aria-label': '文档来源'
      }, children)
      if (!diag) {
        return shell('missing', [
          h('div', { key: 'title', className: 'pbp-docstitle' }, '文档来源不可用'),
          h('div', { key: 'hint', className: 'pbp-hint' },
            '映射诊断未提供（后端未返回 diagnostics）：无法列出顶层文档清单与跳过表。看板其它视图不受影响。')
        ])
      }
      const docs = obj(diag.docs)
      const files = arr(docs.files)
      const skipped = obj(diag.skipped)
      const discovered = finiteNum(docs.discovered)
      const registered = finiteNum(docs.registered)
      const listed = files.length > 0
      const refOnly = discovered !== null && registered !== null ? Math.max(discovered - registered, 0) : null
      const parsedTotal = files.reduce((sum, entry) => sum + num(entry.parsed), 0)
      const stat = (key, label) => h('span', { key, className: 'pbp-docstat', 'data-stat': key }, label)
      const stats = h('div', { className: 'pbp-docstats' },
        stat('discovered', `发现 ${discovered !== null ? discovered : '—'} 份`),
        stat('registered', `已登记 ${registered !== null ? registered : '—'} 份`),
        stat('unregistered', `仅参考（未登记） ${refOnly !== null ? refOnly : '—'} 份`),
        stat('parsed', `解析条目 ${listed ? parsedTotal : '—'} 条`),
        stat('skipped', `跳过表 ${num(skipped.count)} 张`))
      const reasons = arr(skipped.reasons).filter((entry) => entry && text(entry.reason))
      const reasonText = reasons.map((entry) => `${reasonLabelOf(entry.reason)} ×${num(entry.count, 1)}`).join(' · ')
      const skippedLine = h('div', { key: 'skipped', className: 'pbp-docsrow', 'data-docs': 'skipped' },
        `跳过表 ${num(skipped.count)} 张${reasonText ? `：${reasonText}` : ''}`)
      if (!listed) {
        const empty = discovered === 0
        return shell(empty ? 'empty' : 'no-files', [
          h('div', { key: 'title', className: 'pbp-docstitle' }, empty ? '未发现顶层文档' : '文档清单未提供'),
          h('div', { key: 'hint', className: 'pbp-hint' }, empty
            ? 'docs 目录下没有顶层 Markdown 文档：没有可登记的来源文档，也没有可跳过的表。'
            : '后端诊断未返回逐份文档清单（diagnostics.docs.files），只能显示汇总统计；不伪造清单。'),
          stats,
          skippedLine
        ])
      }
      const rows = files.map((entry, index) => h('li', {
        key: `${entry.path}#${index}`,
        className: 'pbp-docrow',
        'data-doc-path': entry.path,
        'data-doc-registered': entry.registered ? 'true' : 'false',
        'data-doc-role': entry.role,
        'data-doc-parsed': entry.parsed === null ? '' : String(entry.parsed)
      },
        h('span', { className: 'pbp-docpath' }, entry.path),
        h('span', { className: 'pbp-docflag', 'data-registered': entry.registered ? 'true' : 'false' },
          entry.registered ? '已登记' : '仅参考'),
        h('span', { className: 'pbp-docrole' }, roleLabelOf(entry.role)),
        h('span', { className: 'pbp-docparsed' }, entry.parsed === null ? '解析 — 条' : `解析 ${entry.parsed} 条`)))
      return shell('present', [
        h('div', { key: 'head', className: 'pbp-docshead' },
          h('span', { key: 'title', className: 'pbp-docstitle' }, `文档来源 · ${files.length} 份顶层文档`),
          h('span', { key: 'note', className: 'pbp-docsnote' }, '只读：来自 /board 顶层 diagnostics，不写服务端')),
        stats,
        skippedLine,
        h('ul', { key: 'list', className: 'pbp-doclist', 'aria-label': '顶层文档清单' }, rows)
      ])
    }

    function GroupsLine(props) {
      const groups = arr(obj(props).groups)
      if (groups.length === 0) return null
      return h('div', { className: 'pbp-groups' },
        h('span', null, '分线进度'),
        groups.map((raw, index) => {
          const group = obj(raw)
          return h('span', { className: 'pbp-gchip', key: text(group.id) || String(index) },
            `${text(group.id, '—')} ${num(group.done)}/${num(group.total)}`)
        }))
    }

    function StateBox(props) {
      const input = props || {}
      const actions = arr(input.actions)
      return h('div', { className: 'pbp-state' },
        h('div', { className: 'pbp-empty' }, text(input.title, '暂无数据')),
        text(input.hint) ? h('div', { className: 'pbp-hint' }, text(input.hint)) : null,
        text(input.note) ? h('div', { className: 'pbp-note' }, text(input.note)) : null,
        actions.length > 0 ? h('div', { className: 'pbp-actions' }, actions) : null)
    }

    function MenuItem(props) {
      const input = props || {}
      const project = obj(input.project)
      const available = project.available !== false
      const lanes = obj(obj(project.counts).lanes)
      const name = text(project.name) || text(project.id) || '未命名项目'
      const metrics = available
        ? `待开始 ${num(lanes.todo)} · 进行中 ${num(lanes.doing)} · 待验收 ${num(lanes.verify)} · 阻塞 ${num(lanes.blocked)} · 裁决 ${num(lanes.decision)}`
        : '—'
      const badge = available
        ? ''
        : (text(project.code) === 'no_board' ? '未导入看板数据' : '不可用')
      const onSelect = typeof input.onSelect === 'function' ? input.onSelect : null
      const onUnbind = typeof input.onUnbind === 'function' ? input.onUnbind : null
      return h('div', { className: 'pbp-mrow', 'data-on': input.active ? 'true' : 'false' },
        h('button', {
          type: 'button',
          className: 'pbp-mitem',
          role: 'menuitem',
          onClick: () => { if (onSelect) onSelect(text(project.id)) }
        },
          h(Dot, { tone: available ? 'ok' : 'err' }),
          h('div', { className: 'pbp-mbody' },
            h('div', { className: 'pbp-mname' },
              h('span', null, name),
              input.active ? h('span', { className: 'pbp-tick' }, '✓') : null,
              badge ? h('span', { className: 'pbp-badge' }, badge) : null),
            text(project.root) ? h('div', { className: 'pbp-mpath' }, text(project.root)) : null),
          h('div', { className: 'pbp-mmetrics' }, metrics)),
        project.removable === true && onUnbind
          ? h('button', {
              type: 'button',
              className: 'pbp-munbind',
              'aria-label': `移除项目 ${name}`,
              title: '从看板列表解绑（不删除本地项目文件）',
              onClick: (event) => {
                if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
                onUnbind(text(project.id), name)
              }
            }, '移除')
          : null)
    }

    /** 绑定弹窗两态：校验前（idle/busy）与校验后（ok / 错误清单 + snippet）。 */
    function BindModal(props) {
      const input = props || {}
      const draft = obj(input.draft)
      const result = obj(input.result)
      const phase = text(input.phase, 'idle')
      const busy = input.busy === true || phase === 'checking' || phase === 'binding'
      const errors = arr(result.errors)
        .map((entry) => (typeof entry === 'string' ? entry : text(obj(entry).message)))
        .filter(Boolean)
      const preview = obj(result.preview)
      const roles = arr(preview.roles).map((role) => ROLE_LABEL[text(role)] || text(role)).filter(Boolean)
      const call = (fn) => () => { if (typeof fn === 'function') fn() }
      const change = (field, event) => {
        if (typeof input.onChange !== 'function') return
        const target = event && event.target
        if (!target) return
        if (target.type === 'checkbox') { input.onChange(field, target.checked === true); return }
        input.onChange(field, typeof target.value === 'string' ? target.value : '')
      }
      const line = (key, tone, prefix, message) => h('div', { className: 'pbp-checkline', key },
        h('span', { className: tone }, prefix),
        h('span', null, message))

      const lines = []
      if (errors.length > 0) {
        errors.forEach((message, index) => lines.push(line(`err-${index}`, 'pbp-bad', '✗', message)))
      } else if (busy) {
        lines.push(line('busy', 'pbp-mute', '…', phase === 'binding' ? '正在写入配置并导入…' : '正在校验目录与文档…'))
      } else if (phase === 'idle') {
        lines.push(line('idle', 'pbp-mute', '·', '填好项目根目录后点“仅校验”试跑，或直接“绑定并导入”。'))
      } else if (result.ok === true) {
        lines.push(line('ok-path', 'pbp-ok', '✓', '路径存在且可读'))
        lines.push(line('ok-preview', 'pbp-ok', '✓',
          `识别 ${num(preview.items)} 条记录${roles.length ? ` · 角色 ${roles.join('/')}` : ''}`))
        if (num(preview.items) === 0) lines.push(line('ok-zero', 'pbp-mute', '⚠', '尚未派生出条目：绑定后可先导入，再回看目标项目。'))
        if (result.docsMissing === true) lines.push(line('ok-scaffold', 'pbp-mute', '·', '文档目录缺失：绑定时会先创建 5 份基础台账（已存在的不覆盖）。'))
      } else {
        lines.push(line('pending', 'pbp-mute', '·', '尚未校验。'))
      }
      if (text(input.message)) lines.push(line('message', 'pbp-mute', '·', text(input.message)))
      lines.push(line('where', 'pbp-mute', '·', '写入位置：<profile>/plugin-data/yitian951012.dsh-project-dev-flow/projects.json（默认不写项目目录；仅勾选自动创建且缺目录时铺底基础台账，不改 patch）'))

      return h('div', { className: 'pbp-overlay' },
        h('div', { className: 'pbp-dim', onClick: call(input.onClose) }),
        h('div', {
          className: 'pbp-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '绑定项目'
        },
          h('div', { className: 'pbp-mtop' },
            h('div', { className: 'pbp-mtitle' }, '绑定项目'),
            h('div', { className: 'pbp-msub' }, '登记一个已存在的项目目录；默认只读接入，只有勾选自动创建且缺少文档目录时才铺底基础台账。')),
          h('div', { className: 'pbp-field' },
            h('span', { className: 'pbp-k', 'data-req': 'true' }, '项目根目录 *'),
            h('div', { className: 'pbp-rowin' },
              h('input', {
                className: 'pbp-inp',
                value: text(draft.root),
                placeholder: '项目根目录绝对路径（如 E:/dsh-workspace/项目管理）',
                'aria-label': '项目根目录',
                onChange: (event) => change('bindRoot', event)
              }),
              h('button', {
                type: 'button',
                className: 'pbp-btn',
                disabled: typeof input.onPick !== 'function',
                title: typeof input.onPick === 'function' ? '选择项目文件夹' : '宿主未提供目录选择器，请粘贴绝对路径',
                onClick: (event) => {
                  if (event && typeof event.preventDefault === 'function') event.preventDefault()
                  if (typeof input.onPick === 'function') input.onPick()
                }
              }, '浏览…'))),
          h('div', { className: 'pbp-field' },
            h('span', { className: 'pbp-k' }, '显示名'),
            h('input', {
              className: 'pbp-inp',
              value: text(draft.name),
              placeholder: '缺省取目录名',
              'aria-label': '显示名',
              onChange: (event) => change('bindName', event)
            })),
          h('div', { className: 'pbp-field' },
            h('span', { className: 'pbp-k' }, '文档目录'),
            h('div', { className: 'pbp-rowin' },
              h('input', {
                className: 'pbp-inp',
                value: text(draft.docs),
                placeholder: 'docs',
                'aria-label': '文档目录',
                onChange: (event) => change('bindDocs', event)
              }),
              h('button', {
                type: 'button',
                className: 'pbp-btn',
                disabled: busy,
                onClick: call(input.onValidate)
              }, '检测'))),
          h('div', { className: 'pbp-field' },
            h('span', { className: 'pbp-k' }, '缺目录时'),
            h('label', { className: 'pbp-tick' },
              h('input', {
                type: 'checkbox',
                checked: draft.scaffold !== false,
                'aria-label': '缺少文档目录时自动创建基础台账',
                onChange: (event) => change('bindScaffold', event)
              }),
              '自动创建 5 份基础台账（已存在的不覆盖）')),
          h('div', { className: 'pbp-check' }, lines),
          text(input.snippet) ? h('pre', { className: 'pbp-snip' }, text(input.snippet)) : null,
          h('div', { className: 'pbp-mfoot' },
            h('div', { className: 'pbp-mnote' },
              '重复路径或同名 id 会被拒绝；取消不产生任何写入。'),
            h('button', { type: 'button', className: 'pbp-btn', onClick: call(input.onClose) }, '取消'),
            h('button', { type: 'button', className: 'pbp-btn', disabled: busy, onClick: call(input.onValidate) }, '仅校验'),
            h('button', {
              type: 'button',
              className: 'pbp-btn',
              'data-primary': 'true',
              disabled: busy,
              onClick: call(input.onBind)
            }, busy ? '处理中…' : '绑定并导入'))))
    }

    /**
     * 卡片详情抽屉（只读）：展示完整派生字段、人工覆盖与来源 anchor；
     * 原文上下文来自只读 GET /project-board/source，加载/失败/后端不支持时降级为仅显示 anchor 路径:行号。
     * 纯展示组件：没有 hooks、没有任何写入入口。
     */
    function DetailDrawer(props) {
      const input = props || {}
      const detail = obj(input.detail)
      const item = obj(detail.item)
      const anchor = anchorOf(item)
      const source = obj(input.source)
      const phase = text(source.phase, 'idle')
      const lines = arr(source.lines).filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
      const total = finiteNum(source.total)
      const message = text(source.message)
      const id = text(item.id)
      const kind = text(item.kind)
      const kindLabel = KIND_LABEL[kind] || kind || '记录'
      const kindText = kind && kindLabel !== kind ? `${kindLabel}（${kind}）` : kindLabel
      const title = text(item.title) || text(obj(item.extra).note) || '（无标题）'
      const statusKey = statusKeyOf(item)
      const statusText = `${STATUS_LABEL[statusKey]}（${statusKey}）`
      const derived = obj(item.derived)
      const overlay = obj(item.overlay)
      const rawLane = text(derived.lane) || text(item.lane)
      const rawLaneText = rawLane.trim() ? queueDetailOf(rawLane) : '未标注'
      const manualLane = text(overlay.lane).trim()
      const note = text(overlay.note).trim()
      const overrideParts = []
      if (manualLane) overrideParts.push(queueDetailOf(manualLane))
      if (note) overrideParts.push(`备注：${note}`)
      const overrideText = overrideParts.length > 0 ? overrideParts.join('；') : '未覆盖'
      const anchorText = anchorTextOf(anchor)
      const anchorValue = anchorText || '文档未提供'
      const anchorLine = anchor.doc && anchor.line !== null ? `${anchor.doc}:${anchor.line}` : (anchor.doc || '')
      const call = (fn) => () => { if (typeof fn === 'function') fn() }
      const fields = [
        ['id', 'ID', text(item.id) || '—', false],
        ['kind', '类型', kindText, false],
        ['title', '标题', title, false],
        ['status', '证据状态', statusText, false],
        ['lane', '原始队列', rawLaneText, false],
        ['override', '人工覆盖', overrideText, false],
        ['severity', 'severity', detailValue(derivedFieldOf(item, 'severity')), false],
        ['evidence', 'evidence', detailValue(derivedFieldOf(item, 'evidence')), false],
        ['criteria', 'criteria', detailValue(derivedFieldOf(item, 'criteria')), false],
        ['area', 'area', detailValue(derivedFieldOf(item, 'area')), false],
        ['cost', 'cost', detailValue(derivedFieldOf(item, 'cost')), false],
        ['why', 'why', detailValue(derivedFieldOf(item, 'why')), false],
        ['related', 'related', detailValue(derivedFieldOf(item, 'related')), false],
        ['anchor', '来源（anchor）', anchorValue, true]
      ]

      const sourceLines = lines.length > 0
        ? h('div', { className: 'pbp-dslines', role: 'list', 'aria-label': '原文上下文行' },
            lines.map((entry, index) => {
              const no = finiteNum(entry.no)
              const lineText = text(entry.text)
              const isAnchor = no !== null && anchor.line !== null && no === anchor.line
              return h('div', {
                key: `${no === null ? 'x' : no}-${index}`,
                className: 'pbp-srcline',
                role: 'listitem',
                'data-line-no': no === null ? '' : String(no),
                'data-anchor': isAnchor ? 'true' : 'false'
              },
                h('span', { className: 'pbp-srcln' }, no === null ? '—' : String(no)),
                h('span', { className: 'pbp-srctext' }, lineText === '' ? ' ' : lineText))
            }))
        : null

      let sourceBody
      if (phase === 'loading') {
        sourceBody = h('div', { className: 'pbp-dsnote', role: 'status' },
          `正在读取原文上下文（${anchorLine || '来源缺失'}）…`)
      } else if (phase === 'ready') {
        sourceBody = sourceLines || h('div', { className: 'pbp-dsnote' }, '原文上下文为空。')
      } else if (phase === 'empty') {
        sourceBody = h('div', { className: 'pbp-dsnote' }, '原文上下文为空：目标行可能超出文档范围；已保留来源 anchor。')
      } else if (phase === 'unsupported') {
        sourceBody = h('div', { className: 'pbp-dsnote pbp-dsfail', role: 'status' },
          `原文上下文不可用：后端不支持该只读接口${message ? `（${message}）` : ''}。已降级为仅显示来源 ${anchorValue}。`)
      } else if (phase === 'unavailable') {
        sourceBody = h('div', { className: 'pbp-dsnote pbp-dsfail', role: 'status' },
          `原文上下文不可用：${message || '缺少来源定位信息'}。已降级为仅显示来源 ${anchorValue}。`)
      } else if (phase === 'error') {
        sourceBody = h('div', { className: 'pbp-dsnote pbp-dsfail', role: 'status' },
          `原文上下文不可用${message ? `（${message}）` : ''}。已降级为仅显示来源 ${anchorValue}。`)
      } else {
        sourceBody = h('div', { className: 'pbp-dsnote' }, `尚未读取原文，仅显示来源 ${anchorValue}。`)
      }

      return h('div', { className: 'pbp-detail-overlay', 'data-detail-overlay': 'true' },
        h('div', { className: 'pbp-detail-dim', onClick: call(input.onClose) }),
        h('div', {
          className: 'pbp-detail',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': `卡片详情 ${id || '—'}`,
          'data-detail': 'open',
          'data-detail-for': id,
          tabIndex: -1,
          onKeyDown: typeof input.onKeyDown === 'function' ? input.onKeyDown : undefined
        },
          h('div', { className: 'pbp-dtop' },
            h('div', { className: 'pbp-dtopmain' },
              h('div', { className: 'pbp-dtitle' }, `卡片详情 · ${id || '—'}`),
              h('div', { className: 'pbp-dsub' }, '只读查看：不修改看板，也不写服务端')),
            h('button', {
              type: 'button',
              className: 'pbp-btn pbp-dclose',
              'data-action': 'close-detail',
              'aria-label': '关闭卡片详情',
              onClick: call(input.onClose)
            }, '关闭')),
          h('div', { className: 'pbp-dfields' },
            fields.map(([fieldKey, label, value, mono]) => h('div', {
              key: fieldKey,
              className: 'pbp-dfield',
              'data-field': fieldKey
            },
              h('span', { className: 'pbp-dk' }, `${label}：`),
              h('span', { className: 'pbp-dv', 'data-mono': mono ? 'true' : undefined }, value)))),
          h('div', { className: 'pbp-dsource', 'data-source-state': phase, role: 'region', 'aria-label': '原文上下文' },
            h('div', { className: 'pbp-dshead' },
              h('span', { className: 'pbp-dstitle' },
                `原文上下文${anchorLine ? ` · ${anchorLine}` : ''}${total !== null ? ` · 全文 ${total} 行` : ''}`),
              h('div', { className: 'pbp-dcopy' },
                h('button', {
                  type: 'button',
                  className: 'pbp-btn',
                  'data-action': 'copy-anchor',
                  onClick: call(input.onCopy)
                }, '复制路径:行号'),
                text(input.copyMessage)
                  ? h('span', { className: 'pbp-dcopymsg', role: 'status' }, text(input.copyMessage))
                  : null)),
            sourceBody)))
    }

    /* ------------------------------------------------------------------ *
     * 页面状态：整块面板只有一个 useState，夹具注入该对象即可渲染任意态。
     * ------------------------------------------------------------------ */
    function makePageState() {
      return {
        phase: 'loading',        // loading | ready | empty | error
        projects: [],
        errors: [],
        configured: 0,
        configReceived: true,
        currentId: null,
        board: null,
        // /project-board/board 顶层只读诊断（docs/mapping/skippedTables/warnings）；缺失时为 null，UI 降级。
        diagnostics: null,
        boardLoading: false,
        boardError: null,
        reloadTick: 0,
        pickerOpen: false,
        expanded: {},
        bindOpen: false,
        bindRoot: '',
        bindName: '',
        bindDocs: '',
        bindScaffold: true,
        bindPhase: 'idle',       // idle | checking | binding | checked
        bindResult: null,
        bindMessage: '',
        bindSnippet: '',
        importBusy: false,
        importMessage: '',
        notice: '',
        activeCardKey: null,
        noteDraft: '',
        writeBusy: false,
        writeError: null,
        undoItem: null,
        dragging: null,
        dragOverCell: null,
        drift: null,
        boardNotices: [],
        projectNotices: [],
        searchQuery: '',
        filterAdjusted: false,
        showDone: false,
        // DEC-043：视图切换。viewMode 为 null 时跟随 /board 顶层 view.rowBy 默认（缺省 stage）；
        // rowByDefault 只来自响应，用户切换不改写服务端/board.json。
        viewMode: null,
        rowByDefault: 'stage',
        // 卡片详情抽屉（只读）：detail 为当前打开的卡片快照；detailSource 为 /source 原文上下文读取状态。
        detail: null,
        detailSource: null,
        detailCopy: ''
      }
    }

    function BoardPanel(props) {
      const [state, setState] = React.useState(makePageState())
      const page = obj(state)
      // 视图代次：切项目/刷新/绑定/解绑时递增，迟到响应一律丢弃，不能覆盖当前项目。
      const viewEpochRef = React.useRef(0)
      const mutationInFlightRef = React.useRef(false)
      // 详情独立代次：关闭/切换项目/刷新时递增并中止在途 /source，迟到响应不得回填到新详情或旧面板。
      const detailEpochRef = React.useRef(0)
      const detailAbortRef = React.useRef(null)

      const cancelDetailRequest = () => {
        detailEpochRef.current += 1
        const pending = detailAbortRef.current
        detailAbortRef.current = null
        if (pending) {
          try { pending.abort() } catch { /* 忽略 */ }
        }
      }

      // 关闭详情只清理前端状态：不触碰 board/overlay，也不发任何写请求。
      const closeDetail = () => {
        cancelDetailRequest()
        setState((prev) => {
          if (!prev.detail && !prev.detailSource && !prev.detailCopy) return prev
          return { ...prev, detail: null, detailSource: null, detailCopy: '' }
        })
      }

      // 顶层无条件调用：owner 是否携带该 prop 不应改变 hooks 顺序（宿主 main 槽恒带 standardProps）。
      let snapshot = null
      try {
        snapshot = typeof props.useWorkspaces === 'function' ? props.useWorkspaces(SELECT_WORKSPACE_ITEMS) : null
      } catch {
        snapshot = null // 夹具/宿主未提供时退化为无工作空间，绝不让整页空白
      }
      let sessionMap = null
      try {
        sessionMap = typeof props.useSessions === 'function' ? props.useSessions(SELECT_SESSIONS_BY_ID) : null
      } catch {
        sessionMap = null
      }
      const workspace = pickWorkspace(snapshot, sessionMap)
      const fallbackRoot = pathOf(workspace)
      const reloadTick = num(page.reloadTick)

      // 1) 项目注册表：GET /project-board/projects
      React.useEffect(() => {
        let live = true
        const controller = new AbortController()
        getJson(baseUrl('/project-board/projects'), controller.signal)
          .then((body) => {
            if (!live) return
            const payload = obj(body)
            if (payload.ok === false) {
              setState((prev) => ({ ...prev, phase: 'error', boardError: text(payload.message, '读取项目注册表失败') }))
              return
            }
            const projects = arr(payload.projects).filter((entry) => entry && typeof entry === 'object')
            const errors = arr(payload.errors)
            const meta = {
              configReceived: payload.configReceived !== false,
              configured: Number.isFinite(Number(payload.configured)) ? Number(payload.configured) : projects.length,
              projects,
              errors,
              // /projects 的解析提示：不可用项目不发 /board，用它兜底；刷新/切项目时同时清空旧看板提示。
              projectNotices: arr(payload.notices),
              boardNotices: []
            }
            if (projects.length > 0) {
              setState((prev) => {
                // 只有仍在列表里的 currentId 才保留；已解绑/失效的 id 不得把面板卡在空选择。
                const keepId = projects.some((entry) => text(entry.id) === text(prev.currentId))
                  ? prev.currentId
                  : text(projects[0].id)
                if (keepId === prev.currentId && prev.board) {
                  return { ...prev, ...meta, phase: 'ready', boardLoading: false }
                }
                return {
                  ...prev, ...meta, phase: 'ready', currentId: keepId,
                  board: null, diagnostics: null, boardError: null, boardLoading: true, expanded: {},
                  detail: null, detailSource: null, detailCopy: ''
                }
              })
              return
            }
            if (payload.fallbackToWorkspace && fallbackRoot) {
              setState((prev) => ({
                ...prev,
                ...meta,
                phase: 'ready',
                projects: [{
                  id: '__workspace__',
                  name: '当前工作空间',
                  root: fallbackRoot,
                  available: true,
                  workspaceFallback: true
                }],
                currentId: '__workspace__',
                board: null,
                diagnostics: null,
                boardError: null,
                boardLoading: true,
                detail: null,
                detailSource: null,
                detailCopy: ''
              }))
              return
            }
            setState((prev) => ({ ...prev, ...meta, phase: 'empty' }))
          })
          .catch((error) => {
            if (!live) return
            setState((prev) => ({
              ...prev,
              phase: 'error',
              boardError: text(error && error.message, '读取项目列表失败')
            }))
          })
        return () => {
          live = false
          try { controller.abort() } catch { /* 忽略 */ }
        }
      }, [reloadTick, fallbackRoot])

      // 2) 选中项目的看板：GET /project-board/board?project=|root=
      const currentId = text(page.currentId)
      const currentProject = arr(page.projects).find((entry) => text(obj(entry).id) === currentId) || null
      const currentAvailable = Boolean(currentProject && obj(currentProject).available !== false)
      const currentKey = currentProject
        ? `${currentId}|${obj(currentProject).workspaceFallback ? 'ws' : 'id'}|${text(obj(currentProject).root)}|${currentAvailable}`
        : ''
      const skipNextFetchRef = React.useRef(false)
      React.useEffect(() => {
        if (!currentId || !currentAvailable || !currentProject) return undefined
        if (skipNextFetchRef.current === true) {
          skipNextFetchRef.current = false
          return undefined
        }
        let live = true
        const controller = new AbortController()
        setState((prev) => ({ ...prev, boardLoading: true, boardError: null }))
        const params = obj(currentProject).workspaceFallback
          ? { root: text(obj(currentProject).root) }
          : { project: currentId }
        getJson(baseUrl('/project-board/board', params), controller.signal)
          .then((body) => {
            if (!live) return
            const payload = obj(body)
            if (payload.ok === false) {
              setState((prev) => ({
                ...prev,
                board: null,
                diagnostics: null,
                boardLoading: false,
                boardError: text(payload.message, '读取看板失败'),
                // 404/400 也可能带解析提示（如清单路径越界），一并展示。
                boardNotices: arr(payload.notices)
              }))
              return
            }
            setState((prev) => ({
              ...prev,
              board: obj(payload.board),
              // DEC-039：只读诊断来自 /board 顶层 diagnostics，缺失/损坏时置 null 由 UI 降级；
              // 不写入 board，也不把诊断字段混进 board.json v1。
              diagnostics: plainObjectOrNull(payload.diagnostics),
              drift: payload.drift && typeof payload.drift === 'object' ? payload.drift : null,
              // 解析相关的提示（旧绑定按清单调整 / 清单损坏等）只新增字段，空数组也要覆盖旧值。
              boardNotices: arr(payload.notices),
              // DEC-043：顶层只读 view.rowBy 只作默认视图（缺省 stage）；用户切换保存在 viewMode，不写回。
              rowByDefault: normalizeRowBy(obj(payload.view).rowBy),
              boardLoading: false,
              boardError: null
            }))
          })
          .catch((error) => {
            if (!live) return
            setState((prev) => ({
              ...prev,
              board: null,
              diagnostics: null,
              boardLoading: false,
              boardError: text(error && error.message, '读取看板失败')
            }))
          })
        return () => {
          live = false
          try { controller.abort() } catch { /* 忽略 */ }
        }
      }, [currentKey, reloadTick])

      /* ------------------------------ 交互 ------------------------------ */
      const selectProject = (id) => {
        if (!text(id)) return
        cancelDetailRequest()
        viewEpochRef.current += 1
        mutationInFlightRef.current = false
        setState((prev) => {
          if (text(id) === text(prev.currentId) && prev.board) {
            return { ...prev, pickerOpen: false, detail: null, detailSource: null, detailCopy: '' }
          }
          return {
            ...prev,
            currentId: id,
            pickerOpen: false,
            board: null,
            diagnostics: null,
            boardError: null,
            boardLoading: true,
            writeBusy: false,
            importBusy: false,
            undoItem: null,
            writeError: null,
            importMessage: '',
            // 切换项目必须丢掉上一个项目的解析提示，等 /board 返回本项目的 notices。
            boardNotices: [],
            expanded: {},
            // DEC-043：切项目后重新跟随该项目 /board 的 view.rowBy 默认。
            viewMode: null,
            // 切换项目必须关闭详情并丢弃原文上下文，不能把上一个项目的卡片/原文留在抽屉里。
            detail: null,
            detailSource: null,
            detailCopy: ''
          }
        })
      }

      const refresh = () => {
        cancelDetailRequest()
        viewEpochRef.current += 1
        mutationInFlightRef.current = false
        setState((prev) => ({
          ...prev,
          reloadTick: num(prev.reloadTick) + 1,
          pickerOpen: false,
          notice: '',
          importMessage: '',
          writeBusy: false,
          importBusy: false,
          undoItem: null,
          writeError: null,
          detail: null,
          detailSource: null,
          detailCopy: ''
        }))
      }

      const toggleCell = (cellKey) => {
        if (!text(cellKey)) return
        setState((prev) => {
          const expanded = { ...obj(prev.expanded) }
          expanded[cellKey] = expanded[cellKey] !== true
          return { ...prev, expanded }
        })
      }

      const togglePicker = () => setState((prev) => ({ ...prev, pickerOpen: prev.pickerOpen !== true, notice: '' }))
      const closePicker = () => setState((prev) => ({ ...prev, pickerOpen: false }))

      const openBind = () => setState((prev) => ({
        ...prev,
        pickerOpen: false,
        bindOpen: true,
        bindPhase: 'idle',
        bindResult: null,
        bindMessage: '',
        bindSnippet: '',
        bindRoot: text(prev.bindRoot) || fallbackRoot,
        bindName: text(prev.bindName),
        bindDocs: text(prev.bindDocs)
      }))

      const closeBind = () => setState((prev) => ({
        ...prev,
        bindOpen: false,
        bindPhase: 'idle',
        bindResult: null,
        bindMessage: '',
        bindSnippet: ''
      }))

      const changeDraft = (field, value) => {
        if (!text(field)) return
        setState((prev) => ({
          ...prev,
          [field]: typeof value === 'boolean' ? value : (typeof value === 'string' ? value : '')
        }))
      }

      const submitBind = async (mode) => {
        const isBind = mode === 'bind'
        const typedDocs = text(page.bindDocs).trim()
        const draft = {
          root: text(page.bindRoot).trim(),
          name: text(page.bindName).trim(),
          scaffold: page.bindScaffold !== false
        }
        // 用户没填 docs 就不带该字段：让服务端按 manifest.docsRoot / 默认解析，避免把默认值写死。
        if (typedDocs) draft.docs = typedDocs
        if (!draft.root) {
          setState((prev) => ({
            ...prev,
            bindPhase: 'checked',
            bindResult: { ok: false, errors: ['项目根目录必填'] }
          }))
          return
        }
        setState((prev) => ({
          ...prev,
          bindPhase: isBind ? 'binding' : 'checking',
          bindMessage: '',
          bindSnippet: ''
        }))

        let check
        try {
          check = await postJson('/project-board/validate', draft)
        } catch (error) {
          setState((prev) => ({
            ...prev,
            bindPhase: 'checked',
            bindResult: { ok: false, errors: [text(error && error.message, '校验请求失败')] }
          }))
          return
        }
        const checked = obj(check.body)
        const checkOk = check.ok === true && checked.ok !== false
        if (!isBind || !checkOk) {
          const explicit = arr(checked.errors).length > 0 || text(checked.message)
          setState((prev) => ({
            ...prev,
            bindPhase: 'checked',
            bindResult: checkOk || explicit
              ? (checkOk ? checked : { ...checked, ok: false })
              : { ...checked, ok: false, errors: ['校验未通过：宿主没有返回具体原因（可能路由未注册或响应不是 JSON）'] },
            bindMessage: checkOk
              ? '校验通过：可以绑定并导入。'
              : text(checked.message, '校验未通过，按下面清单修正后再试。')
          }))
          return
        }

        let bound
        try {
          bound = await postJson('/project-board/bind', draft)
        } catch (error) {
          setState((prev) => ({
            ...prev,
            bindPhase: 'checked',
            bindResult: { ok: false, errors: [text(error && error.message, '绑定请求失败')] },
            bindMessage: '绑定请求失败'
          }))
          return
        }
        const bindBody = obj(bound.body)
        if (bound.ok !== true || bindBody.ok !== true) {
          setState((prev) => ({
            ...prev,
            bindPhase: 'checked',
            bindMessage: text(bindBody.message, '绑定失败'),
            bindSnippet: text(bindBody.snippet),
            bindResult: { ...bindBody, ok: false }
          }))
          return
        }

        const created = obj(bindBody.project)
        const checkedProject = obj(checked.project)
        const newId = text(created.id) || text(checkedProject.id)
        const newName = text(created.name) || text(checkedProject.name) || draft.name
        let imported = null
        try {
          imported = await postJson('/project-board/import', {
            ...(newId ? { project: newId } : { root: draft.root }),
            ifRev: num(bindBody.boardRev, 0)
          })
        } catch {
          imported = null
        }
        const importBody = obj(imported && imported.body)
        const importOk = Boolean(imported && imported.ok === true && importBody.ok === true)
        cancelDetailRequest()
        viewEpochRef.current += 1
        mutationInFlightRef.current = false
        setState((prev) => ({
          ...prev,
          bindOpen: false,
          bindPhase: 'idle',
          bindResult: null,
          bindMessage: '',
          bindSnippet: '',
          currentId: newId || prev.currentId,
          board: null,
          diagnostics: null,
          boardLoading: true,
          boardError: null,
          viewMode: null,
          detail: null,
          detailSource: null,
          detailCopy: '',
          notice: `已绑定「${newName || '新项目'}」${importOk
            ? `，已导入 ${num(importBody.items)} 条看板记录`
            : '；导入未完成，可在空态里点“导入看板数据”'}；若列表里还没有它，等宿主重载插件配置后点“刷新”`,
          reloadTick: num(prev.reloadTick) + 1
        }))
      }

      const importBoard = async (id, root) => {
        if (mutationInFlightRef.current) return
        const epoch = viewEpochRef.current
        const targetId = text(id || page.currentId)
        const currentBoard = page.board && typeof page.board === 'object' ? page.board : null
        const projectEntry = arr(page.projects).find((entry) => text(obj(entry).id) === targetId)
        const ifRev = currentBoard ? num(currentBoard.rev) : num(obj(projectEntry).rev, 0)
        mutationInFlightRef.current = true
        setState((prev) => ({ ...prev, importBusy: true, importMessage: '' }))
        let result
        try {
          result = await postJson('/project-board/import', {
            ...(id ? { project: id } : { root }),
            ifRev,
            opId: `ui-import-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
          })
        } catch (error) {
          if (epoch !== viewEpochRef.current) return
          mutationInFlightRef.current = false
          setState((prev) => ({
            ...prev,
            importBusy: false,
            importMessage: text(error && error.message, '导入请求失败')
          }))
          return
        }
        if (epoch !== viewEpochRef.current) return
        mutationInFlightRef.current = false
        const payload = obj(result.body)
        if (result.ok !== true || payload.ok !== true) {
          setState((prev) => ({
            ...prev,
            importBusy: false,
            importMessage: text(payload.message, '导入失败')
          }))
          return
        }
        // 直接复用接口返回的最新 board，避免再触发一次重复的 GET 拉取。
        if (payload.board && typeof payload.board === 'object') {
          const diagnostics = plainObjectOrNull(payload.diagnostics)
          // 导入等于刷新了看板数据：关闭详情并丢弃旧原文上下文，避免抽屉停留在旧快照。
          cancelDetailRequest()
          // 只有无需补诊断刷新时才跳过可用性变化触发的 /board 拉取；
          // 导入返回 board 但缺 diagnostics 时，无论项目此前是否可用，都必须补一次 GET /board。
          if (!currentAvailable && diagnostics) skipNextFetchRef.current = true
          setState((prev) => {
            if (text(prev.currentId) !== targetId) return { ...prev, importBusy: false }
            return {
              ...prev,
              importBusy: false,
              // 空态（项目此前不可用）导入成功后也要结束 loading，否则面板会停在“读取中…”。
              boardLoading: false,
              board: obj(payload.board),
              // 导入接口若带顶层 diagnostics 就更新；不带则置空并触发一次 GET /board 刷新诊断。
              diagnostics,
              ...(diagnostics ? {} : { reloadTick: num(prev.reloadTick) + 1 }),
              drift: { checked: true, hasDrift: false },
              detail: null,
              detailSource: null,
              detailCopy: '',
              projects: arr(prev.projects).map((p) => (
                text(obj(p).id) === text(id) || (root && text(obj(p).root) === text(root))
                  ? { ...obj(p), available: true, rev: num(payload.rev, obj(p).rev) }
                  : p
              )),
              importMessage: payload.noop === true
                ? '文档已最新，无需重新导入'
                : `已同步 ${num(payload.items)} 条看板记录`
            }
          })
          return
        }
        if (epoch !== viewEpochRef.current) return
        cancelDetailRequest()
        setState((prev) => ({
          ...prev,
          importBusy: false,
          importMessage: `已导入 ${num(payload.items)} 条看板记录`,
          reloadTick: num(prev.reloadTick) + 1,
          detail: null,
          detailSource: null,
          detailCopy: ''
        }))
      }

      const unbindProject = async (id, name) => {
        if (!text(id)) return
        const epoch = viewEpochRef.current
        setState((prev) => ({ ...prev, writeError: null, notice: '' }))
        let result
        try {
          result = await postJson('/project-board/unbind', { project: id })
        } catch (error) {
          if (epoch !== viewEpochRef.current) return
          setState((prev) => ({
            ...prev,
            writeError: { code: 'unbind_failed', message: text(error && error.message, '解绑请求失败'), conflict: false }
          }))
          return
        }
        if (epoch !== viewEpochRef.current) return
        const payload = obj(result.body)
        if (result.ok !== true || payload.ok !== true) {
          setState((prev) => ({
            ...prev,
            writeError: { code: text(payload.code, 'unbind_failed'), message: text(payload.message, '解绑失败'), conflict: false }
          }))
          return
        }
        cancelDetailRequest()
        viewEpochRef.current += 1
        mutationInFlightRef.current = false
        setState((prev) => {
          const remaining = arr(prev.projects).filter((p) => text(obj(p).id) !== id)
          const removedCurrent = text(prev.currentId) === id
          return {
            ...prev,
            projects: remaining,
            currentId: removedCurrent ? (remaining[0] ? text(obj(remaining[0]).id) : null) : prev.currentId,
            board: removedCurrent ? null : prev.board,
            diagnostics: removedCurrent ? null : prev.diagnostics,
            viewMode: removedCurrent ? null : prev.viewMode,
            detail: null,
            detailSource: null,
            detailCopy: '',
            pickerOpen: false,
            notice: `已移除绑定「${text(name, id)}」（本地项目文件未改动）`,
            reloadTick: num(prev.reloadTick) + 1
          }
        })
      }

      const onKeyDown = (event) => {
        if (!event || event.key !== 'Escape') return
        // 详情抽屉在绑定弹窗/项目菜单之上：Esc 先关详情，且只清前端状态、不发任何请求。
        if (page.detail && typeof page.detail === 'object') closeDetail()
        else if (page.bindOpen === true) closeBind()
        else if (page.pickerOpen === true) closePicker()
        else if (page.activeCardKey) setState((prev) => ({ ...prev, activeCardKey: null }))
      }

      // 6 秒撤销提示条自动收起（与方案约定一致）。
      const activeUndoRev = page.undoItem && page.undoItem.targetRev
      React.useEffect(() => {
        if (!activeUndoRev) return undefined
        const timer = setTimeout(() => {
          setState((prev) => (prev.undoItem && prev.undoItem.targetRev === activeUndoRev ? { ...prev, undoItem: null } : prev))
        }, UNDO_TIMEOUT_MS)
        return () => clearTimeout(timer)
      }, [activeUndoRev])

      const projectScope = () => {
        const hit = arr(page.projects).find((entry) => text(obj(entry).id) === text(page.currentId))
        if (!hit) return null
        return obj(hit).workspaceFallback ? { root: text(obj(hit).root) } : { project: text(obj(hit).id) }
      }

      /**
       * 打开卡片详情：只读快照 + 只读 GET /project-board/source（带 project|root、doc、line、context=3）。
       * 任何失败都只影响 detailSource 状态，抽屉继续展示字段与 anchor 路径:行号，绝不做写请求。
       */
      const openDetail = (item, key) => {
        const target = obj(item)
        const anchor = anchorOf(target)
        const detailKeyValue = text(key) || cardKeyOf(target)
        cancelDetailRequest()
        const epoch = detailEpochRef.current
        const scope = projectScope()
        const canFetch = Boolean(scope && anchor.doc && anchor.line !== null)
        const unavailableMessage = anchor.doc
          ? '缺少可用的来源行号，无法定位原文'
          : '缺少来源路径，无法定位原文'
        setState((prev) => ({
          ...prev,
          detail: { key: detailKeyValue, item: target, anchor },
          detailCopy: '',
          detailSource: canFetch
            ? { phase: 'loading', doc: anchor.doc, line: anchor.line, lines: [], total: null, message: '' }
            : { phase: 'unavailable', doc: anchor.doc, line: anchor.line, lines: [], total: null, message: unavailableMessage }
        }))
        if (!canFetch) return
        let controller = null
        try {
          if (typeof AbortController === 'function') controller = new AbortController()
        } catch { controller = null }
        detailAbortRef.current = controller
        const settleFailure = (error) => {
          if (epoch !== detailEpochRef.current) return
          if (detailAbortRef.current === controller) detailAbortRef.current = null
          const status = Number(error && error.status)
          const message = text(error && error.message, '读取原文失败')
          // 404/405/501 或路由未注册时返回 HTML：统一视为后端不支持，降级只显示 anchor。
          const unsupported = status === 404 || status === 405 || status === 501 || /响应不是 JSON/.test(message)
          setState((prev) => {
            if (!prev.detail || epoch !== detailEpochRef.current) return prev
            return {
              ...prev,
              detailSource: {
                phase: unsupported ? 'unsupported' : 'error',
                doc: anchor.doc,
                line: anchor.line,
                lines: [],
                total: null,
                message
              }
            }
          })
        }
        getJson(
          baseUrl('/project-board/source', { ...scope, doc: anchor.doc, line: anchor.line, context: 3 }),
          controller ? controller.signal : undefined
        ).then((body) => {
          if (epoch !== detailEpochRef.current) return
          if (detailAbortRef.current === controller) detailAbortRef.current = null
          const payload = obj(body)
          if (payload.ok === false) {
            const code = text(payload.code)
            const failure = new Error(text(payload.message, code === 'unsupported' ? '后端不支持原文上下文' : '读取原文失败'))
            if (code === 'unsupported' || code === 'not_supported' || code === 'unsupported_route' || code === 'route_not_found') failure.status = 501
            throw failure
          }
          if (!Array.isArray(payload.lines)) {
            setState((prev) => {
              if (!prev.detail || epoch !== detailEpochRef.current) return prev
              return {
                ...prev,
                detailSource: {
                  phase: 'unsupported',
                  doc: anchor.doc,
                  line: anchor.line,
                  lines: [],
                  total: null,
                  message: '响应缺少原文上下文（lines）'
                }
              }
            })
            return
          }
          const lines = payload.lines
            .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
            .map((entry) => ({ no: finiteNum(entry.no), text: text(entry.text) }))
          setState((prev) => {
            if (!prev.detail || epoch !== detailEpochRef.current) return prev
            return {
              ...prev,
              detailSource: {
                phase: lines.length > 0 ? 'ready' : 'empty',
                doc: anchor.doc,
                line: anchor.line,
                lines,
                total: finiteNum(payload.total),
                message: ''
              }
            }
          })
        }).catch(settleFailure)
      }

      // 剪贴板不可用时的降级：尝试旧式复制；仍失败就提示用户手动复制路径:行号，不抛错。
      const fallbackCopyText = (value) => {
        try {
          if (typeof document === 'undefined' || !document) return false
          if (typeof document.createElement !== 'function' || typeof document.execCommand !== 'function') return false
          if (!document.body || typeof document.body.appendChild !== 'function') return false
          const area = document.createElement('textarea')
          area.value = value
          if (typeof area.setAttribute === 'function') area.setAttribute('readonly', '')
          area.style.position = 'fixed'
          area.style.opacity = '0'
          document.body.appendChild(area)
          if (typeof area.select === 'function') area.select()
          const ok = document.execCommand('copy') === true
          if (typeof document.body.removeChild === 'function') document.body.removeChild(area)
          return ok
        } catch {
          return false
        }
      }

      const copyDetailAnchor = () => {
        const currentDetail = page.detail && typeof page.detail === 'object' ? page.detail : null
        if (!currentDetail) return
        const value = anchorTextOf(anchorOf(currentDetail.item))
        const epoch = detailEpochRef.current
        const finish = (ok) => {
          if (epoch !== detailEpochRef.current) return
          setState((prev) => (prev.detail ? {
            ...prev,
            detailCopy: ok ? `已复制 ${value}` : `无法访问剪贴板，请手动复制：${value}`
          } : prev))
        }
        if (!value) {
          if (epoch === detailEpochRef.current) {
            setState((prev) => (prev.detail ? { ...prev, detailCopy: '来源路径缺失，无法复制' } : prev))
          }
          return
        }
        try {
          const clip = typeof navigator !== 'undefined' && navigator ? navigator.clipboard : null
          if (clip && typeof clip.writeText === 'function') {
            Promise.resolve(clip.writeText(value)).then(() => finish(true), () => finish(fallbackCopyText(value)))
            return
          }
        } catch { /* 剪贴板不可用：走降级 */ }
        finish(fallbackCopyText(value))
      }

      const toggleCardEdit = (key, noteValue) => {
        setState((prev) => ({
          ...prev,
          activeCardKey: prev.activeCardKey === key ? null : key,
          noteDraft: prev.activeCardKey === key ? '' : text(noteValue),
          writeError: null
        }))
      }

      const setNoteDraft = (value) => setState((prev) => ({ ...prev, noteDraft: text(value) }))

      const runBoardWrite = async (endpoint, body, onDone) => {
        if (mutationInFlightRef.current) return
        const scope = projectScope()
        const currentBoard = page.board && typeof page.board === 'object' ? page.board : null
        if (!scope || !currentBoard) return
        const epoch = viewEpochRef.current
        mutationInFlightRef.current = true
        setState((prev) => ({ ...prev, writeBusy: true, writeError: null, notice: '' }))
        let result
        try {
          result = await postJson(endpoint, {
            ...scope,
            ...body,
            ifRev: num(currentBoard.rev),
            opId: `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
          })
        } catch (error) {
          if (epoch !== viewEpochRef.current) return
          mutationInFlightRef.current = false
          setState((prev) => ({
            ...prev,
            writeBusy: false,
            writeError: { code: 'network_error', message: text(error && error.message, '请求失败'), conflict: false }
          }))
          return
        }
        if (epoch !== viewEpochRef.current) return
        mutationInFlightRef.current = false
        const payload = obj(result.body)
        if (result.ok !== true || payload.ok !== true) {
          const isConflict = result.status === 409 || payload.code === 'conflict' || payload.code === 'idempotency_conflict'
          setState((prev) => ({
            ...prev,
            writeBusy: false,
            writeError: {
              code: text(payload.code, 'write_failed'),
              message: text(payload.message, '写入失败'),
              conflict: isConflict
            }
          }))
          return
        }
        onDone(payload)
      }

      const moveCard = (item, targetLane) => {
        const target = obj(item)
        const payload = cardPayload(target)
        const laneInfo = CARD_MOVE_TARGETS.find((t) => t.id === targetLane)
        runBoardWrite('/project-board/move', { ...payload, lane: targetLane }, (res) => {
          setState((prev) => ({
            ...prev,
            writeBusy: false,
            activeCardKey: null,
            dragging: null,
            dragOverCell: null,
            board: res.board && typeof res.board === 'object' ? res.board : prev.board,
            undoItem: {
              targetRev: num(res.rev),
              label: `已将 ${payload.id} 移至「${laneInfo ? laneInfo.label : targetLane}」`
            }
          }))
        })
      }

      const patchCard = (item, noteText) => {
        const target = obj(item)
        const payload = cardPayload(target)
        runBoardWrite('/project-board/patch', { ...payload, note: text(noteText) }, (res) => {
          setState((prev) => ({
            ...prev,
            writeBusy: false,
            activeCardKey: null,
            board: res.board && typeof res.board === 'object' ? res.board : prev.board,
            undoItem: {
              targetRev: num(res.rev),
              label: text(noteText) ? `已更新 ${payload.id} 的备注` : `已清空 ${payload.id} 的备注`
            }
          }))
        })
      }

      const undoLast = () => {
        const targetRev = page.undoItem && num(page.undoItem.targetRev)
        if (!targetRev) return
        runBoardWrite('/project-board/undo', { targetRev }, (res) => {
          setState((prev) => ({
            ...prev,
            writeBusy: false,
            undoItem: null,
            board: res.board && typeof res.board === 'object' ? res.board : prev.board,
            notice: '已撤销刚才的看板调整'
          }))
        })
      }

      const dismissUndo = () => setState((prev) => ({ ...prev, undoItem: null }))
      const dismissNotices = () => setState((prev) => ({ ...prev, boardNotices: [], projectNotices: [] }))
      const handleDragStart = (item, fromLane) => setState((prev) => ({ ...prev, dragging: { item, fromLane } }))
      const handleDragEnd = () => setState((prev) => ({ ...prev, dragging: null, dragOverCell: null }))
      const handleDragOver = (cellKey) => {
        if (page.dragOverCell !== cellKey) setState((prev) => ({ ...prev, dragOverCell: cellKey }))
      }
      const handleDragLeave = (cellKey) => {
        if (page.dragOverCell === cellKey) setState((prev) => ({ ...prev, dragOverCell: null }))
      }
      const handleDrop = (targetLane) => {
        const drag = page.dragging
        setState((prev) => ({ ...prev, dragging: null, dragOverCell: null }))
        if (!drag || !drag.item || drag.fromLane === targetLane) return
        moveCard(drag.item, targetLane)
      }

      /* ------------------------------ 渲染 ------------------------------ */
      const phase = text(page.phase, 'loading')
      const projects = arr(page.projects).filter((entry) => entry && typeof entry === 'object')
      const current = projects.find((entry) => text(obj(entry).id) === text(page.currentId)) || null
      const board = page.board && typeof page.board === 'object' ? page.board : null
      const items = board ? arr(board.items).filter((entry) => entry && typeof entry === 'object') : []
      // DEC-043：默认视图来自 /board 顶层 view.rowBy（缺省 stage）；用户可在 stage/area/risk 之间切换。
      const rowByDefault = normalizeRowBy(page.rowByDefault)
      const activeView = normalizeViewMode(page.viewMode) || rowByDefault
      const actionRowBy = activeView === 'area' ? 'area' : (activeView === 'stage' ? 'stage' : rowByDefault)
      const matrix = buildMatrix(items, {
        query: page.searchQuery,
        adjustedOnly: page.filterAdjusted === true,
        rowBy: actionRowBy
      })
      // 风险 / 缺口独立于行动矩阵：stage/area 视图不渲染 issue，risk 视图不渲染行动矩阵。
      const riskView = buildRiskList(items, { query: page.searchQuery, adjustedOnly: page.filterAdjusted === true })
      const switchView = (mode) => {
        const next = normalizeViewMode(mode)
        if (!next) return
        setState((prev) => {
          const currentView = normalizeViewMode(prev.viewMode) || normalizeRowBy(prev.rowByDefault)
          if (currentView === next) return prev
          return { ...prev, viewMode: next, activeCardKey: null, noteDraft: '', pickerOpen: false }
        })
      }
      // 诊断只来自 /board 顶层；缺失时 normalizeDiagnostics 返回 null，由 Diagnostics 降级为 items 口径的未归类数。
      const diagnostics = normalizeDiagnostics(page.diagnostics)
      const groups = board ? arr(board.groups).filter((entry) => entry && typeof entry === 'object') : []
      const errors = arr(page.errors)
      const notice = text(page.notice)
      const drift = page.drift && typeof page.drift === 'object' && page.drift.hasDrift === true ? page.drift : null
      const noticeScopeAvailable = Boolean(current) && obj(current).available !== false
      const boardNotices = arr(page.boardNotices).filter((entry) => entry && typeof entry === 'object')
      const projectNotices = arr(page.projectNotices).filter((entry) => entry && typeof entry === 'object')
      // 不可用项目不会发 /board：用 /projects 的解析提示兜底；可用项目只认 /board 的本次结论。
      const shownNotices = noticeScopeAvailable
        ? boardNotices
        : projectNotices.filter((entry) => !text(entry.id) || text(entry.id) === text(page.currentId))

      const act = (label, onClick, extra, key) => h('button', {
        key,
        type: 'button',
        className: 'pbp-btn',
        onClick,
        ...(extra || {})
      }, label)

      const onImportCurrent = () => {
        const project = obj(current)
        const id = project.workspaceFallback ? '' : text(project.id)
        importBoard(id, text(project.root))
      }

      const subParts = []
      if (current) subParts.push(text(obj(current).name) || text(obj(current).id))
      if (board) {
        subParts.push(`rev ${num(board.rev)}`)
        subParts.push(`${items.length} 条记录`)
        subParts.push(`阶段 ${num(matrix.stageCount)} / 门禁 ${num(matrix.gateCount)}`)
        if (activeView === 'area') subParts.push(`工作流 ${num(matrix.areaCount)} 个`)
        if (activeView === 'risk') subParts.push(`风险 / 缺口 ${num(riskView.total)} 条`)
        else if (activeView === 'docs') subParts.push(`文档来源 ${diagnostics && diagnostics.docs.discovered !== null ? diagnostics.docs.discovered : '—'} 份`)
        else subParts.push(`每行${CN_COUNT[LANE_COLUMNS.length] || LANE_COLUMNS.length}列：${LANE_COLUMNS.map((column) => column.label).join(' · ')}`)
      }
      if (!current) subParts.push(phase === 'loading' ? '正在读取项目注册表…' : '还没有选中项目')
      const subText = subParts.filter(Boolean).join(' · ')

      const picker = h('div', { className: 'pbp-picker' },
        h('button', {
          type: 'button',
          className: 'pbp-pbtn',
          onClick: togglePicker,
          'aria-haspopup': 'menu',
          'aria-expanded': page.pickerOpen === true ? 'true' : 'false'
        },
          h(Dot, { tone: current && obj(current).available !== false ? 'ok' : 'mute' }),
          h('span', { className: 'pbp-pname' },
            current ? (text(obj(current).name) || text(obj(current).id) || '未命名项目') : '选择项目'),
          h('span', { className: 'pbp-ppath' }, current ? text(obj(current).root) : ''),
          h('span', { className: 'pbp-cv' }, '▾')),
        h('div', { className: 'pbp-menu', 'data-open': page.pickerOpen === true ? 'true' : 'false', role: 'menu' },
          h('div', { className: 'pbp-mhead' }, `已绑定项目 · ${projects.length}`),
          projects.length === 0
            ? h('div', { className: 'pbp-mempty' }, phase === 'loading' ? '读取项目列表…' : '还没有已绑定项目')
            : projects.map((entry, index) => h(MenuItem, {
                key: text(obj(entry).id) || `project-${index}`,
                project: entry,
                active: text(obj(entry).id) === text(page.currentId),
                onSelect: selectProject,
                onUnbind: unbindProject
              })),
          h('button', { type: 'button', className: 'pbp-newitem', onClick: openBind },
            '＋ 绑定项目…',
            h('span', { className: 'pbp-kbd' }, page.pickerOpen === true ? 'Esc 关闭' : ''))))

      const buildPane = () => {
        if (phase === 'error') {
          return h(StateBox, {
            title: '读取项目列表失败',
            hint: text(page.boardError, '宿主没有回应 /project-board/projects（路由未注册或未登录）。'),
            actions: [act('重试', refresh, null, 'retry')]
          })
        }
        if (phase === 'empty') {
          return h(StateBox, {
            title: '还没有配置项目',
            hint: '还没有项目：用下面的「绑定项目…」登记一个绝对路径，会写入 profile 的 plugin-data 注册表（刷新即生效，不需重装）。',
            actions: [act('绑定项目…', openBind, { 'data-primary': 'true' }, 'bind-empty')]
          })
        }
        if (phase === 'loading') {
          return h(StateBox, {
            title: '读取项目列表…',
            hint: '正在向宿主读取已绑定的项目注册表。'
          })
        }
        if (!current) {
          return h(StateBox, {
            title: '还没有选中项目',
            hint: '在顶部项目切换里选择一个已绑定项目；列表为空就先点“绑定项目…”。'
          })
        }
        if (obj(current).available === false) {
          return h(StateBox, {
            title: text(obj(current).message) || text(page.boardError) || '该项目还没有看板数据',
            hint: text(obj(current).hint, '先在项目目录里生成 .dsh/project-board/board.json，再点“导入看板数据”。'),
            note: text(page.importMessage) || (page.importBusy === true ? '正在导入…' : ''),
            actions: [
              act(page.importBusy === true ? '导入中…' : '导入看板数据', onImportCurrent,
                { 'data-primary': 'true', disabled: page.importBusy === true }, 'import'),
              act('刷新', refresh, null, 'refresh')
            ]
          })
        }
        if (page.boardLoading === true) {
          return h(StateBox, { title: '读取中…', hint: '正在读取该项目的 board.json。' })
        }
        if (text(page.boardError)) {
          return h(StateBox, {
            title: '读取看板失败',
            hint: text(page.boardError),
            actions: [act('重试', refresh, null, 'retry-board')]
          })
        }
        if (!board) {
          return h(StateBox, {
            title: '还没有可显示的看板数据',
            hint: '该项目未导入 board.json，或宿主的 /project-board/board 路由未注册。',
            note: text(page.importMessage) || (page.importBusy === true ? '正在导入…' : ''),
            actions: [
              act('刷新', refresh, null, 'refresh-none'),
              act(page.importBusy === true ? '导入中…' : '导入看板数据', onImportCurrent,
                { 'data-primary': 'true', disabled: page.importBusy === true }, 'import-none')
            ]
          })
        }
        const renderExtraCard = (item, index, laneId) => {
          const ck = `extra:${laneId}:${cardKeyOf(item, index)}`
          return h(Card, {
            key: ck,
            cardKey: ck,
            item,
            lane: laneId,
            activeCardKey: page.activeCardKey,
            noteDraft: page.noteDraft,
            writeBusy: page.writeBusy === true,
            onToggleEdit: toggleCardEdit,
            onNoteChange: setNoteDraft,
            onMove: moveCard,
            onPatch: patchCard,
            detailKey: page.detail ? text(obj(page.detail).key) : '',
            onOpenDetail: openDetail
          })
        }
        const renderRiskCard = (item, index) => {
          const ck = `risk:${cardKeyOf(item, index)}`
          return h(Card, {
            key: ck,
            cardKey: ck,
            item,
            lane: laneOf(item),
            risk: true,
            activeCardKey: page.activeCardKey,
            noteDraft: page.noteDraft,
            writeBusy: page.writeBusy === true,
            onToggleEdit: toggleCardEdit,
            onNoteChange: setNoteDraft,
            onMove: moveCard,
            onPatch: patchCard,
            detailKey: page.detail ? text(obj(page.detail).key) : '',
            onOpenDetail: openDetail
          })
        }
        const hasSearch = text(page.searchQuery) !== ''
        const hasFilters = hasSearch || page.filterAdjusted === true
        const adjustedCount = activeView === 'risk' ? num(riskView.adjustedCount) : num(matrix.adjustedCount)
        const tabs = h(ViewTabs, {
          viewMode: activeView,
          riskCount: riskView.total,
          docsCount: diagnostics && diagnostics.docs.discovered !== null ? diagnostics.docs.discovered : null,
          onSwitch: switchView
        })
        const searchBar = items.length > 0
          ? h('div', { className: 'pbp-bar' },
              h('input', {
                className: 'pbp-search',
                type: 'search',
                value: text(page.searchQuery),
                placeholder: '搜索 ID / 标题 / 备注 / 严重度 / 证据 / 工作流 / 验收标准…',
                'aria-label': '搜索看板卡片',
                title: '可按 ID、标题、备注、严重度（severity）、证据（evidence）、工作流（area）、验收标准（criteria）搜索',
                onChange: (event) => setState((prev) => ({
                  ...prev,
                  searchQuery: text(event && event.target && event.target.value)
                }))
              }),
              h('button', {
                type: 'button',
                className: 'pbp-chip',
                'data-on': page.filterAdjusted === true ? 'true' : 'false',
                onClick: () => setState((prev) => ({ ...prev, filterAdjusted: prev.filterAdjusted !== true }))
              }, `已调整 (${adjustedCount})`),
              activeView === 'risk'
                ? null
                : h('button', {
                    type: 'button',
                    className: 'pbp-chip',
                    'data-on': page.showDone === true ? 'true' : 'false',
                    onClick: () => setState((prev) => ({ ...prev, showDone: prev.showDone !== true }))
                  }, `已完成行动项 (${matrix.doneItems.length})`),
              hasFilters
                ? h('button', {
                    type: 'button',
                    className: 'pbp-chip',
                    onClick: () => setState((prev) => ({ ...prev, searchQuery: '', filterAdjusted: false }))
                  }, '清除筛选')
                : null)
          : null
        if (activeView === 'risk') {
          const severityText = riskView.severities.map((entry) => `${entry.label} ${entry.count}`).join(' · ')
          return h('div', { className: 'pbp-vstack', 'data-active-view': 'risk' },
            tabs,
            searchBar,
            h('div', { className: 'pbp-risk', 'data-risk-view': 'true' },
              h('div', { className: 'pbp-riskhead' },
                h('span', { className: 'pbp-risktitle' }, `风险 / 缺口 · ${num(riskView.total)} 条`),
                severityText ? h('span', { className: 'pbp-risksev' }, `严重度：${severityText}`) : null,
                h('span', { className: 'pbp-risksum' }, '不计入行动待办分母')),
              riskView.items.length === 0
                ? h('span', { className: 'pbp-none' }, hasFilters ? '没有匹配的风险 / 缺口' : '暂无风险 / 缺口')
                : h('div', { className: 'pbp-dgrid' },
                    riskView.items.map((it, idx) => renderRiskCard(it, idx)))))
        }
        // DEC-044：文档来源视图独立于行动矩阵/风险分域；只读展示诊断里的文档清单与跳过表，不提供任何写入口。
        if (activeView === 'docs') {
          return h('div', { className: 'pbp-vstack', 'data-active-view': 'docs' },
            tabs,
            h(DocsView, { diag: diagnostics }))
        }
        return h('div', { className: 'pbp-vstack', 'data-active-view': activeView },
          tabs,
          searchBar,
          h(Diagnostics, { diag: diagnostics, unassignedCount: num(matrix.unassignedOpenTotal) }),
          // DEC-043：area 视图以流程条保留 8 个阶段/门禁节点信息；stage 视图节点就是矩阵行。
          activeView === 'area'
            ? h(FlowBar, {
                rows: matrix.stageRows,
                nodes: matrix.nodes,
                stageCount: matrix.stageCount,
                gateCount: matrix.gateCount
              })
            : null,
          h(Matrix, {
            matrix,
            expanded: page.expanded,
            onToggle: toggleCell,
            activeCardKey: page.activeCardKey,
            noteDraft: page.noteDraft,
            writeBusy: page.writeBusy === true,
            dragOverCell: page.dragOverCell,
            onToggleEdit: toggleCardEdit,
            onNoteChange: setNoteDraft,
            onMove: moveCard,
            onPatch: patchCard,
            onDragStart: handleDragStart,
            onDragEnd: handleDragEnd,
            onDragOver: handleDragOver,
            onDragLeave: handleDragLeave,
            onDrop: handleDrop,
            detailKey: page.detail ? text(obj(page.detail).key) : '',
            onOpenDetail: openDetail
          }),
          page.showDone === true
            ? h('div', { className: 'pbp-drawer', 'data-drawer': 'done' },
                h('div', { className: 'pbp-dhead' },
                  h('span', null, `已完成行动项 · ${matrix.doneItems.length}`),
                  h('button', {
                    type: 'button',
                    className: 'pbp-cbtn',
                    onClick: () => setState((prev) => ({ ...prev, showDone: false }))
                  }, '收起')),
                matrix.doneItems.length === 0
                  ? h('span', { className: 'pbp-none' }, '暂无已完成卡片')
                  : h('div', { className: 'pbp-dgrid' },
                      matrix.doneItems.map((it, idx) => renderExtraCard(it, idx, 'done'))))
            : null,
          // DEC-039：未归类非完成项只在矩阵的“未归类 / 待归属”行渲染一次；旧平铺抽屉入口已移除，避免同卡出现两处。
          h(GroupsLine, { groups }),
          h(Legend, {
            rowBy: activeView,
            stageCount: matrix.stageCount,
            gateCount: matrix.gateCount,
            areaCount: matrix.areaCount,
            nodeDoneCount: matrix.nodeDoneCount,
            nodeCount: matrix.nodeCount,
            actionDoneCount: matrix.doneItems.length
          }))
      }

      let pane
      try {
        pane = buildPane()
      } catch (error) {
        pane = h(StateBox, {
          title: '看板数据残缺，已降级为空态',
          hint: text(error && error.message, '渲染异常被捕获，不影响其他面板；可点“刷新”重试。'),
          actions: [act('重试', refresh, null, 'retry-crash')]
        })
      }

      const writeError = page.writeError && typeof page.writeError === 'object' ? page.writeError : null
      const undoItem = page.undoItem && typeof page.undoItem === 'object' ? page.undoItem : null

      return h('div', { className: 'pbp-root', tabIndex: -1, onKeyDown, 'data-view': activeView },
        h('style', null, STYLES),
        h('div', { className: 'pbp-head' },
          h('div', null,
            h('div', { className: 'pbp-h1' }, '项目进度看板', h('span', { className: 'pbp-h2' }, ` · ${VIEW_LABEL[activeView]}`)),
            h('div', { className: 'pbp-sub' }, subText)),
          h('div', { className: 'pbp-acts' },
            picker,
            current && obj(current).available !== false
              ? h('button', {
                  type: 'button',
                  className: 'pbp-btn',
                  disabled: page.importBusy === true,
                  onClick: onImportCurrent
                }, page.importBusy === true ? '同步中…' : '同步文档')
              : null,
            h('button', { type: 'button', className: 'pbp-btn', onClick: refresh }, '刷新'))),
        SLOT_HEALTH.failed.length > 0
          ? h('div', {
              className: 'pbp-drift',
              role: 'status',
              // 失败原因必须可读：只显示槽位名会让排障者还得去翻宿主日志。
              title: SLOT_HEALTH.failed.map((item) => `${item.name}: ${item.message}`).join('\n')
            },
              h('span', { className: 'pbp-undotxt' }, `槽位未挂载：${SLOT_HEALTH.failed.map((item) => item.name).join('、')}（宿主可能改了槽位名，对应入口已跳过；悬停看原因）`))
          : null,
        shownNotices.length > 0
          ? h('div', { className: 'pbp-notice', role: 'status' },
              h('span', null, `提示：${shownNotices.map(noticeText).filter(Boolean).join('；')}`),
              h('button', { type: 'button', className: 'pbp-cbtn', onClick: dismissNotices }, '关闭'))
          : null,
        drift
          ? h('div', { className: 'pbp-drift', role: 'status' },
              h('span', { className: 'pbp-undotxt' }, '检测到文档目录已有新改动，当前看板可能已过期'),
              h('button', {
                type: 'button',
                className: 'pbp-btn',
                'data-primary': 'true',
                disabled: page.importBusy === true,
                onClick: onImportCurrent
              }, page.importBusy === true ? '同步中…' : '立即同步文档'))
          : null,
        undoItem
          ? h('div', { className: 'pbp-undo', role: 'status' },
              h('span', { className: 'pbp-undotxt' }, text(undoItem.label)),
              h('button', {
                type: 'button',
                className: 'pbp-btn',
                'data-primary': 'true',
                disabled: page.writeBusy === true,
                onClick: undoLast
              }, '撤销'),
              h('button', { type: 'button', className: 'pbp-btn', onClick: dismissUndo }, '关闭'))
          : null,
        writeError
          ? h('div', { className: 'pbp-errs', role: 'alert' },
              text(writeError.message, '看板写入失败'),
              writeError.conflict
                ? h('button', {
                    type: 'button',
                    className: 'pbp-cmini',
                    style: { marginLeft: '8px' },
                    onClick: refresh
                  }, '加载最新看板')
                : null)
          : null,
        notice ? h('div', { className: 'pbp-notice' }, notice) : null,
        text(page.importMessage) && current && obj(current).available !== false
          ? h('div', { className: 'pbp-notice' }, text(page.importMessage))
          : null,
        errors.length > 0
          ? h('div', {
              className: 'pbp-errs'
            }, `配置里有 ${errors.length} 条无效项：${errors.map((entry) => text(obj(entry).message, '未知错误')).join('；')}`)
          : null,
        pane,
        page.bindOpen === true
          ? h(BindModal, {
              draft: { root: page.bindRoot, name: page.bindName, docs: page.bindDocs, scaffold: page.bindScaffold !== false },
              phase: page.bindPhase,
              busy: page.bindPhase === 'checking' || page.bindPhase === 'binding',
              result: page.bindResult,
              message: page.bindMessage,
              snippet: page.bindSnippet,
              onChange: changeDraft,
              onValidate: () => submitBind('validate'),
              onBind: () => submitBind('bind'),
              onPick: typeof props.pickDirectory === 'function'
                ? () => {
                    Promise.resolve(props.pickDirectory())
                      .then((picked) => { if (typeof picked === 'string' && picked) changeDraft('bindRoot', picked) })
                      .catch(() => { /* 选择器取消或不可用：保持当前输入 */ })
                  }
                : undefined,
              onClose: closeBind
            })
          : null,
        page.detail && typeof page.detail === 'object'
          ? h(DetailDrawer, {
              detail: page.detail,
              source: page.detailSource,
              copyMessage: page.detailCopy,
              onClose: closeDetail,
              onCopy: copyDetailAnchor,
              onKeyDown: (event) => {
                if (!event || event.key !== 'Escape') return
                if (typeof event.stopPropagation === 'function') event.stopPropagation()
                closeDetail()
              }
            })
          : null)
    }

    /* ------------------------------------------------------------------ *
     * 会话输入框入口（conversation.input.left）
     * 28×28 图标按钮 + 360px 非模态面板（createPortal 到 body + position:fixed）。
     * 只做两件事：把阶段技能命令插到草稿首行；新建 preset 会话前预置草稿。
     * 绝不 submit / setDraft / agentPresets.select，也不读别人的 DOM。
     * ------------------------------------------------------------------ */
    const COMPOSER_NS = 'project-dev-flow.composer'
    const COMPOSER_SLOT = 'conversation.input.left'
    const COMPOSER_STYLE_ID = 'pdflow-composer-styles'
    const COMPOSER_PRESET = 'project-dev-flow'
    const PANEL_WIDTH = 360
    // rc.2 起（rc.4 复核仍一致）adjudicating / submitting / sending 三个阶段编辑器都冻结；面板必须收起，避免死按钮。
    const COMPOSER_CLOSE_PHASES = ['adjudicating', 'submitting', 'sending']

    // 选择器身份必须稳定：每次渲染新建箭头函数会击穿宿主快照缓存。
    const SELECT_INPUT_STATE = (state) => state || null
    // 会话快照的 blank 位：blank 会话会被 connectWorkspace 解析复用，新建流程会话时要按它分支。
    const SELECT_SESSION_BLANK = (session) => Boolean(session && session.blank === true)
    const SELECT_SESSION_ID = (session) => {
      if (!session || typeof session !== 'object') return ''
      if (typeof session.sessionId === 'string') return session.sessionId
      if (typeof session.id === 'string') return session.id
      return ''
    }

    // 五个阶段技能：命令只在消息首行生效，所以插入手势见 insertStage。
    const COMPOSER_STAGES = [
      { id: 'intake', key: 'stage.intake', command: '/project-intake', manual: false },
      { id: 'flow', key: 'stage.flow', command: '/project-dev-flow', manual: false },
      { id: 'docs', key: 'stage.docs', command: '/project-docs', manual: false },
      { id: 'acceptance', key: 'stage.acceptance', command: '/project-acceptance', manual: true },
      { id: 'distill', key: 'stage.distill', command: '/project-case-distill', manual: true }
    ]

    // 本地回退字典：locale 服务可用时以注册进 COMPOSER_NS 的同一份为准。
    const COMPOSER_DICT = {
      zh: {
        'entry': '项目开发流程',
        'a11y.open': '打开项目开发流程入口',
        'a11y.panel': '项目开发流程面板',
        'title': '项目开发流程',
        'close': '关闭',
        'status.on': '本会话已启用',
        'status.off': '未启用 · 模式在会话创建时绑定',
        'status.unknown': '正在读取…',
        'new.row': '新建流程会话',
        'new.row.keep': '在当前空白会话启用流程',
        'new.row.already': '当前已是空白流程会话',
        'new.note.already': '可直接在下方插入阶段技能或开始输入；本会话开始对话后，再回来新建另一个流程会话。',
        'new.note.keep': '当前草稿会保留：这个空白会话原地切换 preset，不会把草稿再写一遍。',
        'new.note.copy': '当前输入会复制到新会话，附件留在原会话；只预置，不发送。',
        'new.confirm': '新建并预置当前草稿？',
        'new.confirm.keep': '把当前空白会话切换为「项目开发流程」？',
        'new.cancel': '取消',
        'new.create': '新建',
        'new.create.keep': '启用',
        'stages.title': '阶段技能',
        'stages.manual': '仅手动',
        'stages.disabled': '未绑定 project-dev-flow preset：技能只挂在 preset 内，插进去也是死 token。',
        'footer.default': '阶段技能只插入技能调用行，不自动发送',
        'footer.inserted': '已插入 {cmd}（未发送）· Ctrl/⌘+Z 撤销',
        'footer.hasCommand': '输入框已有技能调用行，请先清空',
        'footer.noInput': '宿主没有提供插入接口，无法写入草稿',
        'footer.failed': '插入被拒绝（草稿版本已变），请再点一次',
        'footer.newFail': '新建会话失败：{message}',
        'footer.noWorkspace': '宿主没有提供会话创建接口',
        'common.unknownError': '未知错误',
        'stage.intake': '需求受理',
        'stage.flow': '设计定型',
        'stage.docs': '文档治理',
        'stage.acceptance': '验收',
        'stage.distill': '案例蒸馏',
        'advisor.title': '阶段顾问',
        'advisor.loading': '读取推荐…',
        'advisor.error': '无法读取阶段顾问状态（不影响流程）',
        'advisor.off': '未启用（默认 off）；可在插件配置设置 expertAdvisor.mode 为 suggest 或 auto',
        'advisor.noStage': '尚未检测到阶段；运行 /project-intake 等显式阶段后更新',
        'advisor.mode.suggest': '只建议：确认后才咨询',
        'advisor.mode.auto': '自动咨询已开启：阶段入口按预算自动咨询',
        'advisor.team': '专家团',
        'advisor.expert': '专家',
        'advisor.members': '{count} 位成员',
        'advisor.noCandidate': '当前没有已启用且可调用的推荐',
        'advisor.insert': '插入顾问请求',
        'advisor.inserted': '已插入顾问请求（未发送）',
        'advisor.refresh': '刷新',
        'advisor.advisoryNote': '仅作 AI 顾问意见，不替代证据与签认',
        'advisor.stage.intake': '需求受理',
        'advisor.stage.design': '设计定型',
        'advisor.stage.implementation': '实现',
        'advisor.stage.docs': '文档治理',
        'advisor.stage.acceptance': '验收/交付',
        'advisor.stage.retro': '复盘/案例蒸馏'
      },
      en: {
        'entry': 'Project dev flow',
        'a11y.open': 'Open the project dev flow entry',
        'a11y.panel': 'Project dev flow panel',
        'title': 'Project dev flow',
        'close': 'Close',
        'status.on': 'Enabled for this session',
        'status.off': 'Not enabled · the mode binds at session creation',
        'status.unknown': 'Reading…',
        'new.row': 'New flow session',
        'new.row.keep': 'Enable the flow in this blank session',
        'new.row.already': 'Already a blank flow session',
        'new.note.already': 'Insert a stage skill or start typing below. Once this conversation starts, come back here to create another flow session.',
        'new.note.keep': 'The current draft stays here: this blank session switches preset in place, so nothing is written twice.',
        'new.note.copy': 'The current input is copied into the new session and attachments stay here; seed only, never send.',
        'new.confirm': 'Create it and seed the current draft?',
        'new.confirm.keep': 'Switch this blank session to the project dev flow?',
        'new.cancel': 'Cancel',
        'new.create': 'Create',
        'new.create.keep': 'Enable',
        'stages.title': 'Stage skills',
        'stages.manual': 'Manual only',
        'stages.disabled': 'The project-dev-flow preset is not bound here: its skills ship inside that preset, so an inserted token is dead.',
        'footer.default': 'Stage skills only insert the skill invocation line; nothing is sent',
        'footer.inserted': 'Inserted {cmd} (not sent) · Ctrl/⌘+Z to undo',
        'footer.hasCommand': 'The input already starts with a skill invocation line; clear it first',
        'footer.noInput': 'The Host exposes no insertion actions, so nothing can be written',
        'footer.failed': 'Insert refused (the draft revision moved); click again',
        'footer.newFail': 'Could not create the session: {message}',
        'footer.noWorkspace': 'The Host exposes no session-creation action',
        'common.unknownError': 'Unknown error',
        'stage.intake': 'Demand intake',
        'stage.flow': 'Design lock-in',
        'stage.docs': 'Document governance',
        'stage.acceptance': 'Acceptance',
        'stage.distill': 'Case distillation',
        'advisor.title': 'Stage advisor',
        'advisor.loading': 'Loading recommendation…',
        'advisor.error': 'Could not read advisor status (flow continues)',
        'advisor.off': 'Off by default; set expertAdvisor.mode in plugin config to suggest or auto',
        'advisor.noStage': 'No stage tracked yet; run an explicit stage such as /project-intake',
        'advisor.mode.suggest': 'Suggest only: consult after you confirm',
        'advisor.mode.auto': 'Auto consult is on: runs by session budget',
        'advisor.team': 'Team',
        'advisor.expert': 'Expert',
        'advisor.members': '{count} members',
        'advisor.noCandidate': 'No enabled, callable recommendation right now',
        'advisor.insert': 'Insert advisor request',
        'advisor.inserted': 'Advisor request inserted (not sent)',
        'advisor.refresh': 'Refresh',
        'advisor.advisoryNote': 'AI advisory only; not evidence or sign-off',
        'advisor.stage.intake': 'Demand intake',
        'advisor.stage.design': 'Design lock-in',
        'advisor.stage.implementation': 'Implementation',
        'advisor.stage.docs': 'Document governance',
        'advisor.stage.acceptance': 'Acceptance/delivery',
        'advisor.stage.retro': 'Retrospective/case distillation'
      }
    }

    /* ------------------------------------------------------------------ *
     * 样式：只用 --dsw-alias-* 语义 token，选择器统一 pdflow- 前缀。
     * ------------------------------------------------------------------ */
    const COMPOSER_STYLES = [
      '.pbp-badge-facts{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap}',
      '.pbp-badge-fact{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:4px;',
      'border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);',
      'font-size:11px;line-height:18px;white-space:nowrap}',
      '.pdflow-entry{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;',
      'padding:0;flex:none;border:0;border-radius:6px;background:transparent;cursor:pointer;',
      'color:var(--dsw-alias-label-secondary);transition:background .12s ease,color .12s ease}',
      '.pdflow-entry:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.pdflow-entry[data-on=true]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}',
      '.pdflow-entry:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.pdflow-anchor{display:inline-flex;flex:none}',
      '.pdflow-panel{position:fixed;z-index:60;box-sizing:border-box;display:flex;flex-direction:column;',
      'background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);',
      'border:1px solid var(--dsw-alias-border-l2);border-radius:12px;overflow:hidden;',
      'font:13px/1.5 -apple-system,"Segoe UI","Microsoft YaHei",system-ui,sans-serif}',
      '.pdflow-head{display:flex;align-items:flex-start;gap:8px;padding:11px 13px 9px;flex:none;',
      'border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.pdflow-htext{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}',
      '.pdflow-title{font-size:13.5px;font-weight:650;line-height:1.35}',
      '.pdflow-status{font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary)}',
      '.pdflow-status[data-on=true]{color:var(--dsw-alias-state-success-primary)}',
      '.pdflow-x{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;flex:none;',
      'border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);',
      'font:inherit;font-size:13px;line-height:1;cursor:pointer}',
      '.pdflow-x:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.pdflow-body{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;overflow:auto}',
      '.pdflow-sec{padding:9px 13px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.pdflow-sechead{margin-bottom:5px;font-size:10.5px;line-height:1.4;',
      'color:var(--dsw-alias-label-secondary)}',
      '.pdflow-newbt{display:flex;align-items:center;gap:6px;width:100%;padding:6px 9px;text-align:left;',
      'border:1px dashed var(--dsw-alias-border-l2);border-radius:8px;background:transparent;',
      'color:inherit;font:inherit;font-size:12px;cursor:pointer}',
      '.pdflow-newbt:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}',
      '.pdflow-newbt:disabled{opacity:.72;cursor:default}',
      '.pdflow-note{margin-top:5px;font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
      '.pdflow-note[data-warn=true]{color:var(--dsw-alias-state-error-primary)}',
      '.pdflow-confirm{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 0 0}',
      '.pdflow-confirm-q{flex:1;min-width:150px;font-size:11.5px;line-height:1.45}',
      '.pdflow-btn{border:1px solid var(--dsw-alias-border-l2);border-radius:7px;padding:4px 9px;',
      'font:inherit;font-size:11.5px;background:var(--dsw-alias-bg-layer-1);',
      'color:var(--dsw-alias-label-primary);cursor:pointer}',
      '.pdflow-btn[data-primary=true]{border-color:var(--dsw-alias-brand-primary);',
      'color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}',
      '.pdflow-btn:disabled{opacity:.55;cursor:not-allowed}',
      '.pdflow-row{display:flex;align-items:center;gap:8px;width:100%;padding:6px 9px;margin-top:4px;',
      'text-align:left;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;',
      'background:var(--dsw-alias-bg-layer-2);color:inherit;font:inherit;font-size:12px;cursor:pointer}',
      '.pdflow-row:hover:not(:disabled){border-color:var(--dsw-alias-border-l2)}',
      '.pdflow-row:disabled{opacity:.5;cursor:not-allowed}',
      '.pdflow-rowname{flex:1;min-width:0;line-height:1.35}',
      '.pdflow-rowtag{flex:none;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;padding:0 4px;',
      'font-size:9.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
      '.pdflow-cmd{flex:none;font:11px/1.2 ui-monospace,Consolas,monospace;',
      'color:var(--dsw-alias-label-secondary)}',
      '.pdflow-foot{flex:none;padding:8px 13px;border-top:1px solid var(--dsw-alias-border-l1);',
      'font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
      '.pdflow-foot[data-kind=ok]{color:var(--dsw-alias-brand-primary)}',
      '.pdflow-foot[data-kind=warn]{color:var(--dsw-alias-state-error-primary)}',
      '.pdflow-advcand{margin-top:5px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1);',
      'border-radius:7px;background:var(--dsw-alias-bg-layer-2);font-size:11.5px;line-height:1.45}',
      '.pdflow-advname{font-weight:600}',
      '.pdflow-advwhy{margin-top:2px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.45}',
      '.pdflow-advacts{display:flex;align-items:center;gap:8px;margin-top:6px;flex-wrap:wrap}'
    ].join('')

    /** 16px 单色流程图标：三节点汇成一条主线，颜色跟随按钮的 currentColor。 */
    function FlowGlyph(props) {
      const size = num(obj(props).size, 16)
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': 'true'
      },
        h('circle', { cx: 3, cy: 3.2, r: 1.6 }),
        h('circle', { cx: 3, cy: 12.8, r: 1.6 }),
        h('circle', { cx: 12.6, cy: 8, r: 1.6 }),
        h('path', { d: 'M3 4.8v6.4' }),
        h('path', { d: 'M4.6 3.2h4.4a2.4 2.4 0 0 1 2.4 2.4v.8' }),
        h('path', { d: 'M4.6 12.8h4.4a2.4 2.4 0 0 0 2.4-2.4v-.8' }))
    }

    /** 指针按下即 preventDefault：按钮不抢输入框焦点，草稿选区与引用芯片都留在编辑器里。 */
    function keepPointerFocus(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault()
    }

    /** locale 服务缺失时的回退语言：浏览器主语言是中文就用中文，其余英文。 */
    function composerFallbackLocale() {
      try {
        const lang = typeof navigator === 'undefined' || !navigator ? '' : text(navigator.language)
        if (/^zh/i.test(lang)) return 'zh'
        if (lang) return 'en'
      } catch { /* 忽略 */ }
      return 'zh'
    }

    /** 模板占位符 {name}：只替换已知键，缺键时原样保留。 */
    function composerFill(template, vars) {
      const values = obj(vars)
      return String(text(template)).replace(/\{(\w+)\}/g, (whole, key) => (
        Object.hasOwn(values, key) ? text(values[key]) : whole
      ))
    }

    /**
     * 取文案：优先宿主 locale（字典已注册到 COMPOSER_NS），服务不可用或键缺失时
     * 回退本地字典；两条路都取不到就显示键名。全程不抛。
     */
    function makeComposerTranslator(ctx) {
      let cachedService = null
      let cachedBind = null
      const resolve = () => {
        let service = null
        try { service = ctx.get('locale') || null } catch { service = null }
        if (!service || typeof service.bind !== 'function') return { service, bind: null }
        if (service !== cachedService) {
          cachedService = service
          try { cachedBind = service.bind(COMPOSER_NS) } catch { cachedBind = null }
        }
        return { service, bind: cachedBind }
      }
      return function t(key, vars) {
        const name = text(key)
        if (!name) return ''
        const found = resolve()
        let value = ''
        if (found.bind) {
          try { value = text(found.bind(name)) } catch { value = '' }
          // 宿主查不到键时会原样回键名，这种“命中”不算翻译成功。
          if (value && value !== name) return composerFill(value, vars)
        }
        let active = ''
        try {
          const snapshot = found.service && typeof found.service.getSnapshot === 'function'
            ? obj(found.service.getSnapshot())
            : {}
          active = text(snapshot.active)
        } catch { active = '' }
        const bucket = Object.hasOwn(COMPOSER_DICT, active) ? COMPOSER_DICT[active] : COMPOSER_DICT[composerFallbackLocale()]
        const local = bucket && Object.hasOwn(bucket, name) ? bucket[name] : ''
        return composerFill(text(local, name), vars)
      }
    }

    /**
     * 面板位置：输入条在页面底部，默认向上开；上方空间不足就向下翻转。
     * 水平夹在视口内，可用高度一并返回，由面板自己 maxHeight + body overflow 裁剪。
     */
    function composerPlacement(rect) {
      const viewportWidth = num(typeof window === 'undefined' ? 0 : window.innerWidth, PANEL_WIDTH + 16) || PANEL_WIDTH + 16
      const viewportHeight = num(typeof window === 'undefined' ? 0 : window.innerHeight, 720) || 720
      const width = Math.max(240, Math.min(PANEL_WIDTH, viewportWidth - 16))
      const gap = 8
      const edge = 8
      const anchor = obj(rect)
      const anchorTop = Number.isFinite(Number(anchor.top)) ? Number(anchor.top) : viewportHeight - 48
      const anchorBottom = Number.isFinite(Number(anchor.bottom)) ? Number(anchor.bottom) : anchorTop + 28
      const anchorLeft = Number.isFinite(Number(anchor.left)) ? Number(anchor.left) : edge
      const spaceAbove = Math.max(anchorTop - gap - edge, 0)
      const spaceBelow = Math.max(viewportHeight - anchorBottom - gap - edge, 0)
      const above = spaceAbove >= 300 || spaceAbove >= spaceBelow
      const height = Math.max(140, above ? spaceAbove : spaceBelow)
      const left = Math.max(edge, Math.min(anchorLeft, Math.max(edge, viewportWidth - width - edge)))
      const style = {
        left: `${Math.round(left)}px`,
        width: `${Math.round(width)}px`,
        maxHeight: `${Math.round(height)}px`
      }
      if (above) style.bottom = `${Math.round(viewportHeight - anchorTop + gap)}px`
      else style.top = `${Math.round(anchorBottom + gap)}px`
      return style
    }

    /** portal：面板必须脱离输入条的 overflow 裁剪；拿不到 react-dom 时退化就地渲染。 */
    function loadCreatePortal() {
      try {
        const dom = require('react-dom')
        return dom && typeof dom.createPortal === 'function' ? dom.createPortal : null
      } catch {
        return null
      }
    }
    const CREATE_PORTAL = loadCreatePortal()

    /**
     * 入口组件：28×28 图标按钮 + 非模态面板。
     * owner 自带标准 props（useInput / inputActions / useProjection / useWorkspaces …），
     * apply 再补 pdflowT / pdflowStartSession / pdflowPortal 三个闭包。
     */
    function PdFlowComposer(props) {
      const input = props || {}
      const t = typeof input.pdflowT === 'function' ? input.pdflowT : (key) => text(key)
      const startSession = typeof input.pdflowStartSession === 'function' ? input.pdflowStartSession : null
      const portal = typeof input.pdflowPortal === 'function' ? input.pdflowPortal : null

      const [open, setOpen] = React.useState(false)
      const [confirmOpen, setConfirmOpen] = React.useState(false)
      const [placement, setPlacement] = React.useState(null)
      const [footer, setFooter] = React.useState(null)
      // 阶段顾问推荐面板：只读 GET /project-board/advisor；打开时/点刷新时加载，不自动发送或调用专家。
      const [advisorState, setAdvisorState] = React.useState({ status: 'idle', data: null })
      // 本次打开是否由键盘触发：只有键盘打开才抢焦点并做焦点圈定，鼠标打开保持原语义。
      const [openedByKeyboard, setOpenedByKeyboard] = React.useState(false)
      const buttonRef = React.useRef(null)
      const panelRef = React.useRef(null)

      // 顶层无条件调用：宿主缺 hook 时退化为无草稿，绝不让入口崩掉（崩溃会清空整个 slot）。
      let inputState = null
      try {
        inputState = typeof input.useInput === 'function' ? input.useInput(SELECT_INPUT_STATE) : null
      } catch {
        inputState = null
      }
      const draft = text(obj(inputState).draft)
      const phase = text(obj(inputState).phase, 'plain')
      const actions = obj(input.inputActions)

      // 绑定判定：agentPreset 投影取不到就按 unknown 处理，绝不冒充已启用。
      let preset
      let presetKnown = false
      try {
        if (typeof input.useProjection === 'function') {
          preset = input.useProjection('agentPreset')
          presetKnown = typeof preset === 'string' || preset === null
        }
      } catch {
        preset = undefined
        presetKnown = false
      }
      const bound = presetKnown === true && text(preset) === COMPOSER_PRESET

      // rc.2 起（rc.4 复核仍一致）startSession 在省略 workspaceId 时继承「当前或最近工作区」，不读取不存在的 activeWorkspace 字段。

      // 当前会话是否仍是“没跑过 turn 的空白会话”：blank 会被 connectWorkspace 解析复用。
      // 新建流程会话必须按它分支，否则宿主换 preset 保留的原草稿会被 append 再写一遍。
      // useSession 缺失（旧宿主）时按非 blank 处理，保持原有 append 行为。
      let isBlank = false
      let sessionId = ''
      try {
        isBlank = typeof input.useSession === 'function' ? input.useSession(SELECT_SESSION_BLANK) === true : false
      } catch {
        isBlank = false
      }
      try {
        sessionId = typeof input.useSession === 'function' ? text(input.useSession(SELECT_SESSION_ID)) : ''
      } catch {
        sessionId = ''
      }

      const place = React.useCallback(() => {
        let rect = null
        try {
          const node = buttonRef.current
          rect = node && typeof node.getBoundingClientRect === 'function' ? node.getBoundingClientRect() : null
        } catch { rect = null }
        try {
          setPlacement(composerPlacement(rect))
        } catch { /* 位置算不出来就保持上一次的 */ }
      }, [])

      const close = React.useCallback((refocus) => {
        setConfirmOpen(false)
        setOpen(false)
        setFooter(null)
        if (refocus === true) {
          try {
            const node = buttonRef.current
            if (node && typeof node.focus === 'function') node.focus()
          } catch { /* 忽略 */ }
        }
      }, [])

      // 打开期间跟随视口重算位置，并监听 Esc / 点外部 / Tab。
      React.useEffect(() => {
        if (open !== true) return undefined
        if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
        place()
        const onViewport = () => place()
        const onPointerDown = (event) => {
          const target = event && event.target
          const panel = panelRef.current
          const button = buttonRef.current
          if (panel && typeof panel.contains === 'function' && panel.contains(target)) return
          if (button && typeof button.contains === 'function' && button.contains(target)) return
          // 点外部只关闭不回焦：回焦等于把焦点从编辑器手里抢走，下一次插入就失效。
          close(false)
        }
        const onKeyDown = (event) => {
          if (!event) return
          if (event.key === 'Escape') { close(true); return }
          const isArrow = event.key === 'ArrowDown' || event.key === 'ArrowUp'
          if (event.key !== 'Tab' && !isArrow) return
          // 鼠标打开的面板不拦 Tab：焦点本来就在输入框，用户随时可以离开。
          if (event.key === 'Tab' && openedByKeyboard !== true) return
          const panel = panelRef.current
          if (!panel || typeof panel.querySelectorAll !== 'function') return
          // 键盘打开后面板是焦点圈：Tab / Shift+Tab / ArrowUp / ArrowDown 在可聚焦控件间循环。
          const nodes = panel.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')
          const list = Array.prototype.slice.call(nodes)
          if (list.length === 0) return
          const first = list[0]
          const last = list[list.length - 1]
          let active = null
          try { active = typeof document === 'undefined' ? null : document.activeElement } catch { active = null }
          const idx = list.indexOf(active)
          const inside = active && typeof panel.contains === 'function' ? panel.contains(active) : false
          if (isArrow) {
            if (inside !== true && openedByKeyboard !== true) return
            if (typeof event.preventDefault === 'function') event.preventDefault()
            const delta = event.key === 'ArrowDown' ? 1 : -1
            const nextIdx = idx < 0 ? (delta > 0 ? 0 : list.length - 1) : (idx + delta + list.length) % list.length
            const target = list[nextIdx]
            if (target && typeof target.focus === 'function') target.focus()
            return
          }
          if (event.shiftKey === true) {
            // 在第一个上反向 Tab，或焦点已漏到面板外：从最后一个接上。
            if (inside !== true || active === first) {
              if (typeof event.preventDefault === 'function') event.preventDefault()
              if (typeof last.focus === 'function') last.focus()
            }
            return
          }
          // 在最后一个上正向 Tab，或焦点已漏到面板外：从第一个接上。
          if (inside !== true || active === last) {
            if (typeof event.preventDefault === 'function') event.preventDefault()
            if (typeof first.focus === 'function') first.focus()
          }
        }
        window.addEventListener('resize', onViewport)
        document.addEventListener('scroll', onViewport, true)
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          window.removeEventListener('resize', onViewport)
          document.removeEventListener('scroll', onViewport, true)
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
        }
      }, [open, place, close, openedByKeyboard])

      // 键盘打开后把焦点送进面板（DOM 顺序第一个 button，即右上角关闭键）。
      // 鼠标打开不动焦点：草稿选区、引用芯片都留在编辑器里。
      React.useEffect(() => {
        if (open !== true || openedByKeyboard !== true) return
        const panel = panelRef.current
        if (!panel || typeof panel.querySelector !== 'function') return
        const target = panel.querySelector('button')
        if (target && typeof target.focus === 'function') {
          try { target.focus() } catch { /* 忽略：焦点失败不影响面板可用 */ }
        }
      }, [open, openedByKeyboard])

      // 面板打开时一旦进入提交/发送就静默收起（不回焦，避开提交瞬间）。
      React.useEffect(() => {
        if (open !== true) return
        if (COMPOSER_CLOSE_PHASES.includes(phase)) close(false)
      }, [open, phase, close])

      const setFooterText = (kind, value) => {
        try { setFooter({ kind, text: text(value) }) } catch { /* 忽略 */ }
      }

      const loadAdvisor = () => {
        if (bound !== true || sessionId === '') return
        setAdvisorState({ status: 'loading', data: null })
        try {
          getJson(baseUrl('/project-board/advisor', { sessionId })).then(
            (data) => setAdvisorState({ status: 'ok', data: obj(data) }),
            () => setAdvisorState({ status: 'error', data: null })
          )
        } catch {
          setAdvisorState({ status: 'error', data: null })
        }
      }

      /** 只把顾问请求插入草稿；不提交、不直接调用专家（用户可编辑/确认后再发送）。 */
      const insertAdvisorRequest = () => {
        const data = obj(obj(advisorState).data)
        const first = obj(arr(data.candidates)[0])
        const kind = text(first.kind)
        const name = kind === 'team' ? text(first.name) : text(first.callableName)
        if (!name) return
        const capture = typeof actions.captureInsertion === 'function' ? actions.captureInsertion : null
        const insert = typeof actions.insertText === 'function' ? actions.insertText : null
        if (!capture || !insert) { setFooterText('warn', t('footer.noInput')); return }
        let span = null
        try { span = obj(capture()) } catch { span = null }
        if (typeof span.draftRev !== 'number') { setFooterText('warn', t('footer.failed')); return }
        const stageLabel = t(`advisor.stage.${text(data.stage)}`)
        const kindLabel = t(kind === 'team' ? 'advisor.team' : 'advisor.expert')
        const request = `请就「${stageLabel}」阶段咨询${kindLabel}「${name}」：${text(first.reason)}。请先说明这是 AI 顾问意见，仅作参考，不替代证据与人工签认。`
        const body = text(draft)
        const pos = body.length
        const injected = (body.trim() === '' ? '' : '\n\n') + request
        const settle = (outcome) => {
          if (outcome === false) setFooterText('warn', t('footer.failed'))
          else setFooterText('ok', t('advisor.inserted'))
        }
        let outcome
        try {
          outcome = insert(injected, { start: pos, end: pos, draftRev: span.draftRev })
        } catch { outcome = false }
        if (outcome && typeof outcome.then === 'function') {
          outcome.then(settle).catch(() => settle(false))
          return
        }
        settle(outcome)
      }

      /**
       * 插入阶段命令：技能命令必须落在“消息首行且以 / 开头”。
       * 空草稿 → 首行插 `/stage `；非空且不以 / 开头 → 0 处插 `/stage\n`，原文本整体后移；
       * 已以 / 开头 → 不插，只提示清空。只用 captureInsertion / insertText，非空草稿绝不 setDraft。
       */
      const insertStage = (command) => {
        const name = text(command)
        if (!name) return
        const capture = typeof actions.captureInsertion === 'function' ? actions.captureInsertion : null
        const insert = typeof actions.insertText === 'function' ? actions.insertText : null
        if (!capture || !insert) { setFooterText('warn', t('footer.noInput')); return }
        const body = text(draft)
        if (body.trimStart().startsWith('/')) { setFooterText('warn', t('footer.hasCommand')); return }
        let span = null
        try { span = obj(capture()) } catch { span = null }
        // insertText 是 CAS：span 必须带上当前 draftRev，否则宿主直接拒绝。
        if (typeof span.draftRev !== 'number') { setFooterText('warn', t('footer.failed')); return }
        const injected = body.trim() === '' ? `${name} ` : `${name}\n`
        const target = { start: 0, end: 0, draftRev: span.draftRev }
        const settle = (outcome) => {
          if (outcome === false) setFooterText('warn', t('footer.failed'))
          else setFooterText('ok', t('footer.inserted', { cmd: name }))
        }
        let outcome
        try { outcome = insert(injected, target) } catch { outcome = false }
        if (outcome && typeof outcome.then === 'function') {
          // 异步插入：拒绝结果留成 footer 提示，等用户自己再点。
          outcome.then(settle).catch(() => settle(false))
          return
        }
        settle(outcome)
      }

      /**
       * 新建会话：只在“非 blank 且草稿非空”时把草稿预置进新会话（whenDraftExists=append）。
       * blank 会话可能被宿主复用并保留原草稿，再传 prompt 会重复追加，因此只传 agentPreset。
       * rc.2 起（rc.4 复核仍一致）startSession 返回 void 并由宿主 workspace notice 报告异步失败：调用成功即乐观收起面板；
       * 同步异常仍留在面板显示 footer。若旧宿主/夹具明确返回 Promise，则继续按其结果处理。全程绝不 submit。
       */
      const createSession = () => {
        setConfirmOpen(false)
        if (!startSession) { setFooterText('warn', t('footer.newFail', { message: t('footer.noWorkspace') })); return }
        const fail = (error) => setFooterText('warn', t('footer.newFail', { message: text(error && error.message, t('common.unknownError')) }))
        const body = text(draft)
        const options = { agentPreset: COMPOSER_PRESET }
        if (isBlank !== true && body !== '') {
          options.prompt = body
          options.whenDraftExists = 'append'
        }
        try {
          const outcome = startSession(undefined, options)
          if (outcome && typeof outcome.then === 'function') {
            outcome.then(() => setOpen(false), fail)
            return
          }
          // rc.2 起至 rc.4：startSession 返回 void。异步失败由宿主 Workspace notice 呈现，面板不伪装成能感知它。
          setOpen(false)
        } catch (error) {
          fail(error)
        }
      }

      const statusKey = presetKnown !== true ? 'status.unknown' : (bound ? 'status.on' : 'status.off')
      const stageDisabled = bound !== true
      // 已经是空白流程会话时，不应再提供“启用流程”或重复 startSession；先让用户开始对话，再回来新建另一个。
      const alreadyInFlowBlank = isBlank === true && bound === true
      const keepBlankSession = isBlank === true && bound !== true

      const stageRows = COMPOSER_STAGES.map((stage) => h('button', {
        key: stage.id,
        type: 'button',
        className: 'pdflow-row',
        disabled: stageDisabled,
        'data-stage': stage.id,
        title: stageDisabled ? t('stages.disabled') : stage.command,
        onPointerDown: keepPointerFocus,
        onClick: () => { if (!stageDisabled) insertStage(stage.command) }
      },
        h('span', { className: 'pdflow-rowname' }, t(stage.key)),
        stage.manual ? h('span', { className: 'pdflow-rowtag' }, t('stages.manual')) : null,
        h('span', { className: 'pdflow-cmd' }, stage.command)))

      // 阶段顾问区块：仅流程会话且有 sessionId 时显示；读取只读接口，数据可能异步更新。
      let advisorSection = null
      if (bound === true && sessionId !== '') {
        const advStatus = text(obj(advisorState).status, 'idle')
        const advData = obj(obj(advisorState).data)
        const advMode = text(advData.mode)
        const advStage = text(advData.stage)
        const advCandidates = arr(advData.candidates)
        let advisorBody
        if (advStatus === 'loading' || advStatus === 'idle') {
          advisorBody = h('div', { className: 'pdflow-note' }, t('advisor.loading'))
        } else if (advStatus === 'error') {
          advisorBody = h('div', { className: 'pdflow-note', 'data-warn': 'true' }, t('advisor.error'))
        } else if (advMode === 'off') {
          advisorBody = h('div', { className: 'pdflow-note' }, t('advisor.off'))
        } else if (advStage === '') {
          advisorBody = h('div', { className: 'pdflow-note' }, t('advisor.noStage'))
        } else {
          const items = advCandidates.map((raw, index) => {
            const c = obj(raw)
            const kind = text(c.kind)
            const name = kind === 'team' ? text(c.name) : text(c.callableName)
            const kindLabel = t(kind === 'team' ? 'advisor.team' : 'advisor.expert')
            const members = kind === 'team' && num(c.memberCount) > 0 ? `（${t('advisor.members', { count: num(c.memberCount) })}）` : ''
            return h('div', { key: `${kind}:${text(c.id) || text(c.slug) || index}`, className: 'pdflow-advcand' },
              h('div', { className: 'pdflow-advname' }, `${kindLabel} · ${name}${members}`),
              h('div', { className: 'pdflow-advwhy' }, text(c.reason)))
          })
          advisorBody = h(React.Fragment, null,
            h('div', { className: 'pdflow-note', 'data-agentmode': advMode }, t(`advisor.mode.${advMode}`)),
            h('div', { className: 'pdflow-note', 'data-advstage': advStage }, t(`advisor.stage.${advStage}`)),
            items.length > 0 ? items : h('div', { className: 'pdflow-note' }, t('advisor.noCandidate')),
            h('div', { className: 'pdflow-advacts' },
              items.length > 0
                ? h('button', {
                    type: 'button',
                    className: 'pdflow-btn',
                    'data-primary': 'true',
                    onPointerDown: keepPointerFocus,
                    onClick: insertAdvisorRequest
                  }, t('advisor.insert'))
                : null,
              h('button', {
                type: 'button',
                className: 'pdflow-btn',
                onPointerDown: keepPointerFocus,
                onClick: loadAdvisor
              }, t('advisor.refresh'))),
            h('div', { className: 'pdflow-note' }, t('advisor.advisoryNote')))
        }
        advisorSection = h('div', { className: 'pdflow-sec', 'data-advisor': 'true' },
          h('div', { className: 'pdflow-sechead' }, t('advisor.title')),
          advisorBody)
      }

      const panel = h('div', {
        className: 'pdflow-panel',
        ref: panelRef,
        role: 'dialog',
        'aria-modal': 'false',
        'aria-label': t('a11y.panel'),
        style: placement || composerPlacement(null)
      },
        h('div', { className: 'pdflow-head' },
          h('div', { className: 'pdflow-htext' },
            h('div', { className: 'pdflow-title' }, t('title')),
            h('div', {
              className: 'pdflow-status',
              'data-on': bound ? 'true' : 'false',
              'data-unknown': presetKnown === true ? 'false' : 'true'
            }, t(statusKey))),
          h('button', {
            type: 'button',
            className: 'pdflow-x',
            'aria-label': t('close'),
            title: t('close'),
            onPointerDown: keepPointerFocus,
            onClick: () => close(true)
          }, '✕')),
        h('div', { className: 'pdflow-body' },
          h('div', { className: 'pdflow-sec' },
            alreadyInFlowBlank
              ? h('button', {
                  type: 'button',
                  className: 'pdflow-newbt',
                  disabled: true,
                  'data-current': 'true'
                }, t('new.row.already'))
              : h('button', {
                  type: 'button',
                  className: 'pdflow-newbt',
                  'aria-expanded': confirmOpen ? 'true' : 'false',
                  onPointerDown: keepPointerFocus,
                  onClick: () => setConfirmOpen(confirmOpen !== true)
                }, t(keepBlankSession ? 'new.row.keep' : 'new.row')),
            h('div', { className: 'pdflow-note' },
              t(alreadyInFlowBlank ? 'new.note.already' : (keepBlankSession ? 'new.note.keep' : 'new.note.copy'))),
            confirmOpen === true && !alreadyInFlowBlank
              ? h('div', { className: 'pdflow-confirm' },
                  h('span', { className: 'pdflow-confirm-q' }, t(keepBlankSession ? 'new.confirm.keep' : 'new.confirm')),
                  h('button', {
                    type: 'button',
                    className: 'pdflow-btn',
                    onPointerDown: keepPointerFocus,
                    onClick: () => setConfirmOpen(false)
                  }, t('new.cancel')),
                  h('button', {
                    type: 'button',
                    className: 'pdflow-btn',
                    'data-primary': 'true',
                    onPointerDown: keepPointerFocus,
                    onClick: createSession
                  }, t(keepBlankSession ? 'new.create.keep' : 'new.create')))
              : null),
          h('div', { className: 'pdflow-sec' },
            h('div', { className: 'pdflow-sechead' }, t('stages.title')),
            stageRows,
            stageDisabled
              ? h('div', { className: 'pdflow-note', 'data-warn': 'true' }, t('stages.disabled'))
              : null)),
        advisorSection,
        h('div', {
          className: 'pdflow-foot',
          'data-kind': footer ? text(footer.kind) : 'hint'
        }, footer ? text(footer.text) : t('footer.default')))

      return h('div', { className: 'pdflow-anchor' },
        h('button', {
          ref: buttonRef,
          type: 'button',
          className: 'pdflow-entry',
          'data-on': open ? 'true' : 'false',
          'aria-haspopup': 'dialog',
          'aria-expanded': open ? 'true' : 'false',
          'aria-label': t('a11y.open'),
          title: t('entry'),
          onPointerDown: keepPointerFocus,
          onClick: (event) => {
            if (open === true) { close(false); return }
            // 键盘（Enter / Space）触发的 click 其 detail 为 0；只有这种打开才抢焦点并做焦点圈定。
            const byKeyboard = Boolean(event && event.detail === 0)
            place()
            setFooter(null)
            setOpenedByKeyboard(byKeyboard)
            setOpen(true)
            loadAdvisor()
          }
        }, h(FlowGlyph, { size: 16 })),
        open === true
          ? (portal && typeof document !== 'undefined' && document.body ? portal(panel, document.body) : panel)
          : null)
    }

    function RowIcon(owner) {
      const size = (owner && owner.size) || 16
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': 'true' },
        h('rect', { x: 1.5, y: 2.5, width: 3.5, height: 11, rx: 1, fill: 'var(--dsw-alias-label-secondary)' }),
        h('rect', { x: 6.25, y: 2.5, width: 3.5, height: 7, rx: 1, fill: 'var(--dsw-alias-label-secondary)' }),
        h('rect', { x: 11, y: 2.5, width: 3.5, height: 9, rx: 1, fill: 'var(--dsw-alias-label-secondary)' })
      )
    }

    /**
     * 插件详情页标签（plugins.detail.badge，list / root）。owner 只带 subject：
     *   {kind:'bundle', pkg} | {kind:'row', pkg, row} | {kind:'item', id}
     * 宿主对**每个**插件详情页都会调用本 entry，所以不相关的 subject 必须返回 null，
     * 否则会把标签画到别人的页面上。只写静态事实，不读看板数据（详情页没有工作区上下文）。
     */
    function FactBadges(owner) {
      const subject = obj(owner && owner.subject)
      const pkg = obj(subject.pkg)
      if (text(pkg.name) !== PACKAGE_NAME) return null

      const chip = (key, label) => h('span', { key, className: 'pbp-badge-fact' }, label)
      const chips = [
        chip('src', '事实源：board.json'),
        chip('proj', 'docs/ 只读投影')
      ]
      if (subject.kind === 'row') chips.push(chip('row', '只读 HTTP + 写入 overlay'))
      return h('span', { className: 'pbp-badge-facts' }, chips)
    }

    function apply(ctx) {
      SLOT_HEALTH.failed.length = 0
      let layout
      ctx.inject(['layout'], (scoped) => { layout = (scoped && scoped.layout) || null })

      // 宿主自带的目录选择器：uiWorkspace.pickDirectory()（Service 目录实测存在）。
      // 同一份 Service 也用于 startSession：新建流程会话时只预置草稿，不发送。
      let pickDirectory = null
      let workspaceService = null
      ctx.inject(['uiWorkspace'], (scoped) => {
        const workspace = scoped && scoped.uiWorkspace
        workspaceService = workspace || null
        if (workspace && typeof workspace.pickDirectory === 'function') pickDirectory = () => workspace.pickDirectory()
      })

      // rc.2 起（rc.4 复核仍一致）：slots.register 只对已声明槽位成功；必须经 slots.inject 等待声明、随声明生命周期重挂并在折叠时自动清理。
      // 每个槽位单独挂载：一个 register 失败不能连带丢掉其他入口（D3）；真实失败仍记入 SLOT_HEALTH 可见告警。
      ctx.effect(() => {
        const disposers = []
        const markFailed = (name, error) => {
          const message = String((error && error.message) || error)
          if (!SLOT_HEALTH.failed.some((item) => item.name === name && item.message === message)) {
            SLOT_HEALTH.failed.push({ name, message })
          }
        }
        const clearFailed = (name) => {
          for (let i = SLOT_HEALTH.failed.length - 1; i >= 0; i -= 1) {
            if (SLOT_HEALTH.failed[i].name === name) SLOT_HEALTH.failed.splice(i, 1)
          }
        }
        const mountSlot = (name, register) => {
          try {
            const stop = ctx.slots.inject(name, () => {
              try {
                const off = register()
                clearFailed(name)
                return typeof off === 'function' ? off : () => {}
              } catch (error) {
                markFailed(name, error)
                return () => {}
              }
            })
            if (typeof stop === 'function') disposers.push(stop)
          } catch (error) {
            markFailed(name, error)
          }
        }
        // owner 里带着 useWorkspaces / useSessions 等标准 props：转发它们，面板才能按当前查看的会话推导工作区。
        mountSlot('main', () => ctx.slots.register({ name: 'main', key: PANEL_KEY }, (owner) => h(BoardPanel, { ...(owner || {}), pickDirectory })))
        mountSlot('sidebar.panellist', () => ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL_KEY, order: 2, label: () => '项目看板' },
          (owner) => h(RowIcon, owner || {})
        ))
        mountSlot('plugins.detail.badge', () => ctx.slots.register(
          { name: 'plugins.detail.badge', id: 'project-dev-flow-facts', order: 10 },
          (owner) => h(FactBadges, owner || {})
        ))

        return () => {
          try {
            if (layout && layout.panelInfo.getSnapshot().activePanelId === PANEL_KEY) layout.selectPanel(null)
          } catch { /* 宿主无 layout 时忽略 */ }
          for (const off of disposers.reverse()) { try { off?.() } catch { /* 卸载期忽略 */ } }
        }
      })

      /* ---------------------- 会话输入框入口 ---------------------- */
      const composerT = makeComposerTranslator(ctx)

      // 字典：locale 服务不在就什么都不注册，组件自动走本地回退字典。
      ctx.effect(() => {
        try {
          const locale = ctx.get('locale')
          if (locale && typeof locale.register === 'function') {
            return locale.register(COMPOSER_NS, COMPOSER_DICT)
          }
        } catch { /* 忽略：回退本地字典 */ }
        return undefined
      }, 'project-dev-flow: composer copy')

      // 样式：幂等注入（同 id 已存在就复用），卸载只清理自己创建的那一份。
      ctx.effect(() => {
        let node = null
        let created = false
        try {
          if (typeof document !== 'undefined' && document && document.head) {
            const existing = typeof document.getElementById === 'function' ? document.getElementById(COMPOSER_STYLE_ID) : null
            if (existing) {
              node = existing
            } else {
              node = document.createElement('style')
              node.id = COMPOSER_STYLE_ID
              node.textContent = COMPOSER_STYLES
              document.head.appendChild(node)
              created = true
            }
          }
        } catch { node = null; created = false }
        return () => {
          try {
            if (created && node && node.parentNode) node.parentNode.removeChild(node)
          } catch { /* 忽略 */ }
        }
      }, 'project-dev-flow: composer styles')

      // 入口注册：插槽可能不存在（旧宿主），inject 与 register 全部 try/catch。
      ctx.effect(() => {
        const startSession = (targetWorkspaceId, options) => {
          const service = workspaceService
          // 抛出的消息走 locale 键，footer 翻译后再展示，组件里不留中文。
          if (!service || typeof service.startSession !== 'function') throw new Error(composerT('footer.noWorkspace'))
          return service.startSession(targetWorkspaceId, options)
        }
        let stop = null
        try {
          stop = ctx.slots.inject(COMPOSER_SLOT, () => ctx.slots.register({
            name: COMPOSER_SLOT,
            id: 'project-dev-flow',
            order: 20,
            // label 用 thunk：每次投影重读，语言切换后不必重新注册。
            label: () => composerT('entry')
          }, (owner) => h(PdFlowComposer, {
            ...(owner || {}),
            pdflowT: composerT,
            pdflowStartSession: startSession,
            pdflowPortal: CREATE_PORTAL
          })))
        } catch { stop = null }
        return () => {
          try {
            if (typeof stop === 'function') stop()
          } catch { /* 忽略 */ }
        }
      }, 'project-dev-flow: composer entry')
    }

    exports.apply = apply
    exports.inject = ['slots']
    exports.name = NS
    return module.exports
  }
})
