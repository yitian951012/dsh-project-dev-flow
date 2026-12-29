#!/usr/bin/env node
/**
 * import-board.mjs — 把项目 docs 里的台账派生为 board.json。
 *
 * 三条纪律：
 *   1. 只写 derived：overlay 只保留、不修改（3.1.0 起才允许看板写 overlay）。
 *   2. 确定性：同一输入两次输出字节一致；无变更不写盘（no-op）。
 *   3. 不猜：表头签名认不出的表一律跳过并记诊断，不编造条目。
 *
 * 用法：
 *   node scripts/import-board.mjs [--root <工作区根>] [--out <board.json>] [--check]
 * 退出码：0 成功/一致；1 --check 发现漂移；2 参数错误。
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectPathContainment, isPathInside } from './path-guard.mjs'

const FILE_ROLES = [
  { role: 'status', re: /_入口_项目状态看板\.md/ },
  { role: 'wbs', re: /_验收_WBS拆解明细\.md/ },
  { role: 'decisions', re: /_入口_待裁决台账\.md/ },
  { role: 'issues', re: /_功能_剩余问题\.md/ },
  { role: 'next', re: /_功能_下一步工作清单\.md/ }
]

const LANE_BY = {
  'stage:done': 'done', 'stage:partial': 'doing', 'stage:missing': 'todo', 'stage:hold': 'blocked', 'stage:unknown': 'todo',
  'gate:done': 'done', 'gate:partial': 'verify', 'gate:missing': 'todo', 'gate:hold': 'blocked', 'gate:unknown': 'todo',
  'wbs:done': 'done', 'wbs:partial': 'verify', 'wbs:missing': 'todo', 'wbs:hold': 'blocked', 'wbs:unknown': 'todo',
  'decision:unknown': 'decision',
  'issue:done': 'done', 'issue:partial': 'todo', 'issue:missing': 'todo', 'issue:hold': 'blocked', 'issue:unknown': 'todo',
  'next:done': 'done', 'next:partial': 'doing', 'next:missing': 'todo', 'next:hold': 'blocked', 'next:unknown': 'todo'
}

export function roleOf(name) {
  for (const f of FILE_ROLES) if (f.re.test(name)) return f.role
  return null
}

/** 按未转义的 | 切分：docs 的命令列里有 `\|` 转义。 */
export function splitRow(line) {
  let body = line.trim()
  if (body.startsWith('|')) body = body.slice(1)
  if (body.endsWith('|') && !body.endsWith('\\|')) body = body.slice(0, -1)
  const cells = []
  let cur = ''
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]
    if (ch === '\\' && body[i + 1] === '|') { cur += '|'; i += 1; continue }
    if (ch === '|') { cells.push(cur.trim()); cur = ''; continue }
    cur += ch
  }
  cells.push(cur.trim())
  return cells
}

export function tables(text) {
  const lines = text.split(/\r?\n/)
  const out = []
  let cur = null
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim()
    if (!line.startsWith('|') || !line.endsWith('|')) { cur = null; continue }
    const cells = splitRow(line)
    if (!cur) { cur = { line: i + 1, header: cells, rows: [] }; out.push(cur); continue }
    const sep = cells.every((c) => /^:?-{2,}:?$/.test(c.replace(/\s/g, '')))
    if (sep) continue
    cur.rows.push({ line: i + 1, cells })
  }
  return out
}

const deBold = (s) => String(s ?? '').replace(/\*\*/g, '').replace(/~~/g, '').replace(/`/g, '').trim()
const linkText = (s) => {
  const m = String(s ?? '').match(/\[([^\]]+)\]\(([^)]+)\)/)
  return m ? deBold(m[1]) : deBold(s)
}
export const statusOf = (s) => {
  if (/🟡/.test(s)) return 'partial'
  if (/❌/.test(s)) return 'missing'
  if (/⏸️/.test(s)) return 'hold'
  if (/✅|✓/.test(s)) return 'done'
  return 'unknown'
}
const struck = (s) => /~~/.test(String(s ?? ''))

/** 表头签名优先于文件名：项目换了文件名也能认出表。 */
export function tableRole(header) {
  const h = header.map(deBold)
  const has = (k) => h.includes(k)
  if (has('阶段') && has('状态') && has('名称')) return 'stage'
  if (has('ID') && has('验收标准（可失败）') && has('状态')) return 'wbs'
  if (has('#') && has('项') && (has('为什么需要人') || has('可能的复核方向'))) return 'decision'
  if (has('ID') && has('严重度')) return 'issue'
  if (has('#') && has('事项') && (has('工作量') || has('说明'))) return 'next'
  return null
}

const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12)
const posix = (p) => p.split('\\').join('/')

/**
 * 待裁决 bullet（DEC-044）：04 台账没有表格时，顶层 bullet 形如
 *   - <a id="open-13"></a>**OPEN-13 标题（待用户裁决）**：说明……
 * 只收未决项：命中未决语义且不含任何已关闭语义。已裁/已关闭/转作门禁/已实施/已签认一律不生成卡。
 */
const OPEN_BULLET_ANCHOR = /<a\s+id="(open-[^"]+)"\s*><\/a>/i
const OPEN_SEMANTICS = /待用户裁决|待裁决|待裁|未决|暂缓/
const CLOSED_SEMANTICS = /已裁|已关闭|转作门禁|已实施|已签认/
const OPEN_STATUS_PAREN = /[（(][^（）()]*(?:待用户裁决|待裁决|待裁|未决|暂缓)[^（）()]*[）)]\s*$/

export function decisionBullets(text) {
  const lines = String(text ?? '').split(/\r?\n/)
  const out = []
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (!/^-\s+/.test(line)) continue
    const anchor = line.match(OPEN_BULLET_ANCHOR)
    if (!anchor) continue
    const flat = deBold(line)
    if (!OPEN_SEMANTICS.test(flat) || CLOSED_SEMANTICS.test(flat)) continue
    const id = anchor[1].toUpperCase()
    const afterAnchor = line.slice(line.indexOf(anchor[0]) + anchor[0].length).replace(/<a\s+id="[^"]+"\s*><\/a>/gi, '')
    const bold = afterAnchor.match(/^\*\*(.+?)\*\*/)
    let title = deBold(bold ? bold[1] : afterAnchor.split('：')[0])
    title = title.replace(OPEN_STATUS_PAREN, '').trim()
    if (!title) title = id
    if (!/^OPEN-/i.test(title)) title = `${id} ${title}`
    out.push({ id, title, line: i + 1 })
  }
  return out
}

/**
 * 纯函数：给定工作区根，产出不依赖时间与环境的 board 主体。
 * 排序、键序、哈希全部确定，同一输入必得同一字节。
 */
const MANIFEST_REL = join('.dsh', 'project-board', 'manifest.json')
const DEFAULT_DOCS_REL = 'docs'
const DEFAULT_BOARD_REL = join('.dsh', 'project-board', 'board.json')

/**
 * 清单缓存：键为解析后的项目根，值为 (mtime, ctime, size) 指纹 + 读取结论。
 * 目的：面板每个请求会对每个项目解析一次路径，只靠 stat 判变化，避免重复读 JSON。
 */
const manifestCache = new Map()

const MANIFEST_ROLES = new Set(['status', 'wbs', 'decisions', 'issues', 'next'])
const MANIFEST_KEYS = new Set(['schemaVersion', 'projectId', 'docsRoot', 'boardPath', 'tables', 'stageMap', 'rowBy'])
/** 看板分组维度（DEC-043）：只影响界面按哪一维分行，不改变 board.json 的任何字段。 */
export const ROW_BY_VALUES = ['stage', 'area']
const plainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** 清单结构校验：解析成功不等于结构合法；错类型不能拖到 buildBoard 才炸。 */
export function validateManifest(value) {
  if (!plainObject(value)) return { ok: false, error: '项目清单必须是 JSON 对象' }
  if (value.schemaVersion !== 1) return { ok: false, error: '项目清单 schemaVersion 必须为 1' }
  for (const key of Object.keys(value)) {
    if (!MANIFEST_KEYS.has(key)) return { ok: false, error: `项目清单含未知字段：${key}` }
  }
  if (value.projectId !== undefined && typeof value.projectId !== 'string') return { ok: false, error: 'projectId 必须是字符串' }
  for (const key of ['docsRoot', 'boardPath']) {
    if (value[key] !== undefined && (typeof value[key] !== 'string' || !value[key].trim())) {
      return { ok: false, error: `${key} 必须是非空字符串` }
    }
  }
  if (value.tables !== undefined) {
    if (!Array.isArray(value.tables) || value.tables.length === 0) return { ok: false, error: 'tables 必须是非空数组' }
    for (let i = 0; i < value.tables.length; i += 1) {
      const entry = value.tables[i]
      if (!plainObject(entry) || !MANIFEST_ROLES.has(entry.role) || typeof entry.file !== 'string' || !entry.file.trim()) {
        return { ok: false, error: `tables[${i}] 必须包含合法 role 与非空 file 字符串` }
      }
    }
  }
  if (value.rowBy !== undefined && !ROW_BY_VALUES.includes(value.rowBy)) {
    return { ok: false, error: `rowBy 只能是 ${ROW_BY_VALUES.join(' 或 ')}（当前：${JSON.stringify(value.rowBy)}）` }
  }
  if (value.stageMap !== undefined) {
    if (!plainObject(value.stageMap)) return { ok: false, error: 'stageMap 必须是对象' }
    for (const [key, mapped] of Object.entries(value.stageMap)) {
      if (!key.trim() || typeof mapped !== 'string' || !mapped.trim()) {
        return { ok: false, error: `stageMap.${key} 必须映射到非空节点 id` }
      }
    }
  }
  return { ok: true, error: null }
}

/** 读清单并区分 missing / ok / invalid；invalid 带上可读原因，绝不静默变成健康。 */
function inspectManifest(root) {
  const absRoot = resolve(root)
  const file = join(absRoot, MANIFEST_REL)
  let stamp = 'missing'
  try {
    const st = statSync(file)
    stamp = `${st.mtimeMs}:${st.ctimeMs}:${st.size}`
  } catch { /* 文件不存在：按 missing 处理 */ }
  const hit = manifestCache.get(absRoot)
  if (hit && hit.stamp === stamp) return hit.value

  let value = { state: 'missing', manifest: null, error: null }
  if (stamp !== 'missing') {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      const checked = validateManifest(parsed)
      value = checked.ok
        ? { state: 'ok', manifest: parsed, error: null }
        : { state: 'invalid', manifest: null, error: checked.error }
    } catch (error) {
      value = { state: 'invalid', manifest: null, error: `清单不是合法 JSON：${String(error?.message ?? error)}` }
    }
  }
  manifestCache.set(absRoot, { stamp, value })
  return value
}

/** 读取项目清单（可选）：只看 JSON，不引 YAML 依赖；结果按 (root, mtime) 记忆化。 */
export function loadManifest(root) {
  return inspectManifest(root).manifest
}

/** 清单里声明的路径：相对路径基于 root，绝对路径原样 resolve；包含关系按真实路径判定。 */
function declaredPathOf(raw, root) {
  if (typeof raw !== 'string' || !raw.trim()) return { path: null, unsafe: false }
  const value = raw.trim()
  const abs = isAbsolute(value) ? resolve(value) : resolve(root, value)
  return { path: abs, unsafe: !isPathInside(root, abs) }
}

/**
 * 项目路径的唯一解析函数（读写共用）：显式参数 > manifest.json > 默认值。
 * - 显式 docs / board 与现有语义一致：绝对路径原样、相对路径基于 root。
 * - manifestState 区分 ok / invalid / missing（invalid 表示坏 JSON 或 schemaVersion≠1）。
 * - docsSource 标明最终 docs 来自显式 / 清单 / 默认；notice 给出路径回退原因（没有则 null）。
 * - manifest.docsRoot 目录不存在而默认 docs/ 存在时回退默认（不把人绑到不存在的目录）。
 * - 清单声明的 docsRoot 越界时回退默认 docs；boardPath 越界保留解析值但标记 boardOutsideRoot，
 *   由写通道拒绝（显式 projects[].board 优先，显式安全时不会误伤）。
 */
export function resolveProjectPaths(root, options = {}) {
  const absRoot = resolve(root)
  let inspected
  if (options.manifest === undefined) {
    inspected = inspectManifest(absRoot)
  } else if (options.manifest === null) {
    inspected = { state: 'missing', manifest: null, error: null }
  } else {
    const checked = validateManifest(options.manifest)
    inspected = checked.ok
      ? { state: 'ok', manifest: options.manifest, error: null }
      : { state: 'invalid', manifest: null, error: checked.error }
  }
  const manifest = inspected.manifest

  const docsArg = options.docs === undefined || options.docs === null ? '' : String(options.docs).trim()
  const boardArg = options.board === undefined || options.board === null ? '' : String(options.board).trim()
  const defaultDocs = resolve(absRoot, DEFAULT_DOCS_REL)
  const defaultBoard = resolve(absRoot, DEFAULT_BOARD_REL)

  const declaredDocs = manifest ? declaredPathOf(manifest.docsRoot, absRoot) : { path: null, unsafe: false }
  const declaredBoard = manifest ? declaredPathOf(manifest.boardPath, absRoot) : { path: null, unsafe: false }
  const manifestDocsSafe = !declaredDocs.unsafe
  const manifestPathsSafe = manifestDocsSafe && !declaredBoard.unsafe
  const manifestDocs = declaredDocs.path
  const manifestBoard = declaredBoard.path

  let notice = null
  if (!manifestPathsSafe) {
    const parts = []
    if (declaredDocs.unsafe) {
      parts.push(`docsRoot 越出项目根目录（${posix(relative(absRoot, declaredDocs.path))}），已回退默认文档目录`)
    }
    if (declaredBoard.unsafe) {
      parts.push(`boardPath 越出项目根目录（${posix(relative(absRoot, declaredBoard.path))}），写入已拒绝`)
    }
    notice = { code: 'manifest_path_outside_root', message: `项目清单：${parts.join('；')}` }
  }

  let docs
  let docsSource
  if (docsArg) {
    docs = resolve(absRoot, docsArg)
    docsSource = 'explicit'
  } else if (declaredDocs.unsafe) {
    // 清单文档目录越界：不回读到项目外，回退默认 docs。
    docs = defaultDocs
    docsSource = 'default'
  } else if (manifestDocs) {
    docs = manifestDocs
    if (existsSync(manifestDocs)) {
      docsSource = 'manifest'
    } else if (existsSync(defaultDocs)) {
      // 清单指向的目录不存在，但默认 docs/ 在：回退默认并提示，别让读取/铺底落到空目录。
      docs = defaultDocs
      docsSource = 'default'
      if (!notice) {
        notice = {
          code: 'manifest_docs_missing',
          message: `项目清单的 docsRoot 指向不存在的目录（${posix(relative(absRoot, manifestDocs)) || '.'}），已回退现有默认文档目录`
        }
      }
    } else {
      docsSource = 'manifest'
    }
  } else {
    docs = defaultDocs
    docsSource = 'default'
  }

  // 显式 board 优先；否则清单声明的 boardPath（即使越界也保留，由 boardOutsideRoot 同时拒绝读写）；最后默认。
  const board = boardArg ? resolve(absRoot, boardArg) : (manifestBoard ?? defaultBoard)
  const boardOutsideRoot = !inspectPathContainment(absRoot, board).inside
  const docsOutsideRoot = !inspectPathContainment(absRoot, docs).inside

  if (docsArg && docsOutsideRoot && notice?.code !== 'manifest_path_outside_root') {
    notice = { code: 'docs_path_outside_root', message: '显式 docs 路径越出项目根目录，已拒绝读取、铺底与绑定' }
  }

  return {
    root: absRoot,
    docs,
    board,
    docsRel: posix(relative(absRoot, docs)) || '.',
    boardRel: posix(relative(absRoot, board)) || '.',
    manifestState: inspected.state,
    manifestError: inspected.error ?? null,
    docsSource,
    notice,
    manifestDocs,
    manifestBoard,
    manifestDocsSafe,
    manifestPathsSafe,
    boardOutsideRoot,
    docsOutsideRoot
  }
}

/** 清单角色（对外词表）→ 表解析角色（内部词表）。两套词必须显式映射，否则清单钉不住。 */
export const TABLE_ROLE_FOR_MANIFEST = {
  status: 'stage', wbs: 'wbs', decisions: 'decision', issues: 'issue', next: 'next'
}

/** 节点种类：阶段/门禁是矩阵固定行，不是行动/风险记录（诊断映射覆盖时不计入）。 */
export function isNodeKind(kind) {
  return kind === 'stage' || kind === 'gate'
}

/** 节点 ID 归一：与客户端 stageOf() 同口径（去空白 + 大写）。导入器写 derived.stage 与诊断判定目标有效性共用。 */
const normNodeId = (value) => String(value ?? '').trim().toUpperCase()

/**
 * stageMap 命中键：完整 ID 优先，其次首段前缀（id.split('-')[0]）。
 * 导入器写 derived.stage 与诊断统计命中数共用这一口径，避免两边算法漂移。
 */
export function stageMapKeyOf(stageMap, id) {
  if (!plainObject(stageMap)) return null
  if (Object.hasOwn(stageMap, id)) return id
  const prefix = String(id).split('-')[0]
  return Object.hasOwn(stageMap, prefix) ? prefix : null
}

/** 强制角色必须与表头签名相容，否则清单就是错的——宁可报诊断也不乱解析。 */
export function headerMatchesRole(role, header) {
  const h = header.map(deBold)
  const has = (k) => h.includes(k)
  if (role === 'status') return has('阶段') && has('状态') && has('名称')
  if (role === 'wbs') return has('ID') && has('验收标准（可失败）') && has('状态')
  if (role === 'decisions') return has('#') && has('项')
  if (role === 'issues') return has('ID') && has('严重度')
  if (role === 'next') return has('#') && has('事项')
  return false
}

export function buildBoard(root, options = {}) {
  const absRoot = resolve(root)
  const items = []
  const groups = new Map()
  const docs = []
  const skipped = []
  const warnings = []

  let inspected
  if (options.manifest === undefined) inspected = inspectManifest(absRoot)
  else if (options.manifest === null) inspected = { state: 'missing', manifest: null, error: null }
  else {
    const checked = validateManifest(options.manifest)
    inspected = checked.ok
      ? { state: 'ok', manifest: options.manifest, error: null }
      : { state: 'invalid', manifest: null, error: checked.error }
  }
  if (inspected.state === 'invalid') {
    return {
      body: null, skipped, warnings, docs,
      error: `项目清单无效：${inspected.error || '结构不合法'}`,
      errorCode: 'manifest_invalid'
    }
  }
  const manifest = inspected.manifest
  const paths = resolveProjectPaths(absRoot, { docs: options.docs, manifest })
  const docsDir = paths.docs
  if (paths.docsOutsideRoot) {
    return { body: null, skipped, warnings, docs, error: 'docs 路径越出项目根目录，拒绝读取', errorCode: 'docs_path_outside_root' }
  }
  if (!existsSync(docsDir)) {
    return { body: null, skipped, warnings, docs, error: `docs 目录不存在：${docsDir}`, errorCode: 'no_docs' }
  }
  try {
    if (!statSync(docsDir).isDirectory()) {
      return { body: null, skipped, warnings, docs, error: `docs 路径不是目录：${docsDir}`, errorCode: 'no_docs' }
    }
  } catch (error) {
    return { body: null, skipped, warnings, docs, error: `无法读取 docs 目录：${String(error?.message ?? error)}`, errorCode: 'no_docs' }
  }

  const files = []
  const forcedRoles = new Map()
  if (manifest?.tables) {
    for (const t of manifest.tables) {
      const rawFile = t.file.trim()
      const candidate = resolve(docsDir, rawFile)
      const safe = !isAbsolute(rawFile)
        && inspectPathContainment(docsDir, candidate).inside
        && inspectPathContainment(absRoot, candidate).inside
      if (!safe) {
        warnings.push(`清单列出的文件路径越出文档目录：${t.file}`)
        continue
      }
      const relKey = posix(relative(docsDir, candidate))
      if (!forcedRoles.has(relKey)) {
        forcedRoles.set(relKey, t.role)
        files.push(relKey)
      }
    }
  } else {
    for (const entry of readdirSync(docsDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.md')) files.push(entry.name)
    }
    files.sort()
  }

  for (const f of files) {
    const abs = resolve(docsDir, f)
    if (!inspectPathContainment(docsDir, abs).inside || !inspectPathContainment(absRoot, abs).inside) {
      warnings.push(`跳过越出文档目录的文件：${f}`)
      continue
    }
    if (!existsSync(abs)) { warnings.push(`清单列出的文件不存在：${f}`); continue }
    let fileStat
    try { fileStat = statSync(abs) } catch { warnings.push(`清单列出的文件不存在：${f}`); continue }
    if (!fileStat.isFile()) { warnings.push(`清单列出的路径不是文件：${f}`); continue }
    let text
    try { text = readFileSync(abs, 'utf8') } catch (error) {
      warnings.push(`无法读取文件：${f}（${String(error?.message ?? error)}）`)
      continue
    }
    const docSha = sha(text)
    const docPath = posix(relative(absRoot, abs))
    docs.push({ role: forcedRoles.get(f) ?? roleOf(f) ?? 'unmapped', path: docPath, sha: docSha })

    let tableDecisionCards = 0
    for (const t of tables(text)) {
      const forced = forcedRoles.get(f)
      const tr = forced
        ? (headerMatchesRole(forced, t.header) ? (TABLE_ROLE_FOR_MANIFEST[forced] ?? null) : null)
        : tableRole(t.header)
      if (!tr) {
        if (t.rows.length >= 2) {
          // reason：没有强制角色时是表头签名认不出；有强制角色仍被跳过，只能是强制角色与表头不相容。
          skipped.push({
            file: f,
            line: t.line,
            forced: forced ?? null,
            reason: forced ? 'header-mismatch' : 'unrecognized-header'
          })
        }
        continue
      }
      const headers = t.header.map(deBold)
      const columns = new Map()
      headers.forEach((name, index) => { if (!columns.has(name)) columns.set(name, index) })
      for (const row of t.rows) {
        const c = row.cells.map(deBold)
        if (struck(row.cells[0]) || struck(row.cells[1])) continue
        const cell = (name) => {
          const index = columns.get(name)
          return index === undefined ? '' : (c[index] ?? '')
        }

        let id = null; let kind = tr; let title = ''; let status = 'unknown'; let lane = null; const extra = {}

        if (tr === 'stage') {
          const stageCell = cell('阶段')
          const gate = stageCell.match(/门禁\s*(\d+)/)
          const n = (stageCell.match(/(\d+)/) || [])[1]
          if (!gate && !n) { warnings.push(`${docPath}:${row.line} 阶段无稳定编号`); continue }
          kind = gate ? 'gate' : 'stage'
          id = gate ? `GATE-${gate[1]}` : `STAGE-${n}`
          title = cell('名称'); status = statusOf(cell('状态'))
          extra.note = cell('关键说明') || cell('说明') || ''
        } else if (tr === 'wbs') {
          id = cell('ID')
          title = cell('功能点') || cell('验收标准（可失败）') || id
          status = statusOf(cell('状态'))
          const area = cell('区域')
          const line = (/^(FE|BE|CONN)/.exec(id) || [])[1] || area || '未分组'
          extra.area = area
          extra.criteria = cell('验收标准（可失败）')
          extra.evidence = cell('证据')
          if (!groups.has(line)) groups.set(line, { id: line, total: 0, done: 0, partial: 0, missing: 0 })
          const g = groups.get(line)
          g.total += 1
          if (status === 'done') g.done += 1
          else if (status === 'partial') g.partial += 1
          else if (status === 'missing') g.missing += 1
        } else if (tr === 'decision') {
          const human = headers.includes('为什么需要人')
          id = cell('#'); kind = human ? 'decision' : 'task'; title = cell('项')
          extra.why = human ? cell('为什么需要人') : cell('可能的复核方向')
          extra.related = cell('关联')
        } else if (tr === 'issue') {
          id = cell('ID')
          title = cell('限制') || cell('问题') || cell('标题') || cell('项') || id
          status = cell('状态') ? statusOf(cell('状态')) : 'unknown'
          extra.severity = cell('严重度')
          extra.evidence = cell('证据 / 现状') || cell('证据') || cell('现状')
        } else if (tr === 'next') {
          id = cell('#'); title = cell('事项')
          const workload = cell('工作量')
          status = statusOf(cell('状态') || workload || cell('说明') || '')
          extra.cost = workload
        }

        if (!id) { warnings.push(`${docPath}:${row.line} 无稳定 ID`); continue }
        if (!title) title = id
        if (!lane) lane = LANE_BY[`${kind}:${status}`] || 'todo'
        items.push({
          id, kind, title: title.trim(), anchor: { doc: docPath, line: row.line, sha: docSha },
          derived: { status, lane, ...extra }
        })
        if (tr === 'decision') tableDecisionCards += 1
      }
    }

    // DEC-044：清单绑定为 decisions 的文件没有表格 decision/task 卡时，回退解析未决 bullet。
    // 有表格 decisions 时不重复解析 bullet，避免同一事项双卡。
    if (forcedRoles.get(f) === 'decisions' && tableDecisionCards === 0) {
      for (const b of decisionBullets(text)) {
        items.push({
          id: b.id, kind: 'decision', title: b.title,
          anchor: { doc: docPath, line: b.line, sha: docSha },
          derived: { status: 'unknown', lane: 'decision' }
        })
      }
    }
  }

  // 阶段归属只认清单：完整 id 或前缀命中才写，没命中就不写——不猜。
  // 目标必须是现存 stage/gate 节点（ID 去空白 + 大写归一，与诊断同口径）；
  // 无效目标不落 derived.stage（由 buildBoardDiagnostics 的 invalidTargetKeys / 零命中键报告，清单不自动改）。
  if (manifest?.stageMap) {
    const nodeIds = new Set(items.filter((it) => isNodeKind(it.kind)).map((it) => normNodeId(it.id)))
    for (const it of items) {
      if (isNodeKind(it.kind)) continue
      const key = stageMapKeyOf(manifest.stageMap, String(it.id))
      if (key === null) continue
      const mapped = manifest.stageMap[key]
      if (typeof mapped !== 'string') continue
      const target = mapped.trim()
      if (target && nodeIds.has(normNodeId(target))) it.derived.stage = target
    }
  }

  items.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const body = {
    schemaVersion: 1,
    project: { root: posix(absRoot) },
    source: { sha: sha(docs.map((d) => `${d.role}:${d.sha}`).join('|')), docs },
    items,
    groups: [...groups.values()].sort((a, b) => (a.id < b.id ? -1 : 1))
  }
  return { body, skipped, warnings, docs, error: null, errorCode: null }
}

/** 诊断降级形状：字段与正常诊断一致，只带空计数与原因 warnings，绝不让调用方拿到 undefined。 */
export function emptyBoardDiagnostics(reason) {
  return {
    docs: { discovered: 0, registered: 0, files: [] },
    mapping: { present: false, keys: [], zeroHitKeys: [], invalidTargetKeys: [], mapped: 0, unmapped: 0, total: 0 },
    skippedTables: [],
    warnings: reason ? [String(reason)] : []
  }
}

/**
 * 只读诊断：文档覆盖、stageMap 每键命中/目标有效性、映射覆盖率、跳过表与 warnings。
 * 纯读（不写 manifest / board / docs）；计算失败时返回空诊断 + warnings，不抛错。
 * 口径：
 *   - docs.discovered = 解析后的 docs 目录顶层 .md 文件数；docs.registered = buildBoard 实际登记的来源文档数。
 *   - mapping 只统计非 stage/gate 记录；hits 与导入器写 derived.stage 完全相同（完整 ID 优先，其次首段前缀）。
 *   - mapped = derived.stage 指向现存 stage/gate 节点 id 的记录数；unmapped = total - mapped（含目标无效者）。
 */
export function buildBoardDiagnostics(root, options = {}) {
  const absRoot = resolve(root)
  let built
  try {
    built = buildBoard(absRoot, options)
  } catch (error) {
    return emptyBoardDiagnostics(`诊断不可用：${String(error?.message ?? error)}`)
  }
  if (!built?.body) {
    return emptyBoardDiagnostics(`诊断不可用：${built?.error || '无法派生看板'}`)
  }

  // 取 buildBoard 实际使用的清单：显式传入 > 磁盘（与 buildBoard 的 inspectManifest 同一缓存）。
  let manifest = null
  if (options.manifest === null) manifest = null
  else if (options.manifest !== undefined) manifest = validateManifest(options.manifest).ok ? options.manifest : null
  else manifest = loadManifest(absRoot)
  const stageMap = plainObject(manifest?.stageMap) ? manifest.stageMap : null

  const items = Array.isArray(built.body.items) ? built.body.items : []
  // 与客户端 stageOf() 同口径：节点 ID 按大写比较，避免 manifest 写小写目标时“界面已入格、诊断却判未归类”。
  const nodeIds = new Set(items.filter((it) => isNodeKind(it.kind)).map((it) => normNodeId(it.id)))
  const records = items.filter((it) => !isNodeKind(it.kind))
  const total = records.length

  const keys = (stageMap ? Object.keys(stageMap) : []).map((key) => {
    const target = stageMap[key]
    let hits = 0
    for (const it of records) if (stageMapKeyOf(stageMap, String(it.id)) === key) hits += 1
    return { key, target, hits, targetExists: nodeIds.has(normNodeId(target)) }
  })
  const zeroHitKeys = keys.filter((k) => k.hits === 0).map((k) => k.key)
  const invalidTargetKeys = keys.filter((k) => !k.targetExists).map((k) => k.key)
  const mapped = records.filter((it) => typeof it?.derived?.stage === 'string' && nodeIds.has(normNodeId(it.derived.stage))).length
  const unmapped = total - mapped
  const present = keys.length > 0

  // 文档发现数：与导入器一致的 docs 路径解析（显式 > 清单 > 默认，越界回退规则同源）。
  // files（DEC-044）：每个顶层 Markdown 一项，path 与 anchor.doc 同口径（相对项目根、posix），
  // registered/role 取自 buildBoard 实际登记，parsed 为该文档锚定的卡片数。
  let discovered = 0
  let discoveredNames = []
  let docsRel = 'docs'
  let discoveryError = null
  try {
    const paths = resolveProjectPaths(absRoot, { docs: options.docs, manifest })
    docsRel = paths.docsRel
    if (!paths.docsOutsideRoot) {
      for (const entry of readdirSync(paths.docs, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith('.md')) discoveredNames.push(entry.name)
      }
      discoveredNames.sort()
      discovered = discoveredNames.length
    }
  } catch (error) {
    discoveryError = error
  }
  const registered = built.docs.length
  const registeredByPath = new Map(built.docs.map((d) => [d.path, d]))
  const parsedByDoc = new Map()
  for (const it of items) {
    const doc = it?.anchor?.doc
    if (typeof doc === 'string') parsedByDoc.set(doc, (parsedByDoc.get(doc) ?? 0) + 1)
  }
  const files = discoveredNames.map((name) => {
    const docPath = docsRel === '.' ? name : `${docsRel}/${name}`
    const entry = registeredByPath.get(docPath)
    return {
      path: docPath,
      registered: Boolean(entry),
      role: entry ? entry.role : null,
      parsed: parsedByDoc.get(docPath) ?? 0
    }
  })

  const warnings = [...(built.warnings ?? [])]
  if (discoveryError) warnings.push(`无法统计 docs 顶层文档：${String(discoveryError?.message ?? discoveryError)}`)
  if (present) {
    if (zeroHitKeys.length > 0) {
      warnings.push(`stageMap 零命中键：${zeroHitKeys.join('、')}（未命中任何非节点记录）`)
    }
    if (invalidTargetKeys.length > 0) {
      warnings.push(`stageMap 目标节点不存在：${invalidTargetKeys.map((k) => `${k}→${stageMap[k]}`).join('、')}`)
    }
    if (unmapped > 0) {
      warnings.push(`stageMap 已映射 ${mapped}/${total} 条非节点记录，仍有 ${unmapped} 条未映射到现存阶段/门禁`)
    }
  } else if (total > 0) {
    warnings.push(`未配置 stageMap：${total} 条非节点记录全部未映射`)
  }
  if (discovered > registered) {
    warnings.push(`docs 目录顶层 Markdown 共 ${discovered} 份，仅 ${registered} 份登记为看板来源（未登记 ${discovered - registered} 份仅作参考，不参与卡片派生）`)
  }
  // manifest 明确绑定的角色解析出 0 行时必须告警：0 条不等于业务清零（如 04 待裁决是 bullet 而非表格）。
  const ROLE_KINDS = { status: ['stage', 'gate'], wbs: ['wbs'], decisions: ['decision', 'task'], issues: ['issue'], next: ['next'] }
  for (const t of (Array.isArray(manifest?.tables) ? manifest.tables : [])) {
    const kinds = ROLE_KINDS[t?.role]
    if (!kinds) continue
    const fileName = String(t.file ?? '').split('/').pop()
    const count = items.filter((it) => kinds.includes(it.kind) && String(it?.anchor?.doc ?? '').split('/').pop() === fileName).length
    if (count === 0) warnings.push(`manifest 绑定的 ${t.role}（${t.file}）解析出 0 条记录；可能不是表格或表头不匹配，0 条不等于业务清零`)
  }

  return {
    docs: { discovered, registered, files },
    mapping: { present, keys, zeroHitKeys, invalidTargetKeys, mapped, unmapped, total },
    skippedTables: (built.skipped ?? []).map((t) => ({
      file: t.file,
      line: t.line,
      forced: t.forced ?? null,
      reason: t.reason ?? (t.forced ? 'header-mismatch' : 'unrecognized-header')
    })),
    warnings
  }
}

/** 把 overlay 原样贴回新主体：优先按 (kind, id) 索引（避免同 id 跨表串写），缺 kind 时回退按 id。 */
export function mergeOverlay(body, previous) {
  const byKindId = new Map()
  const byId = new Map()
  for (const it of Array.isArray(previous?.items) ? previous.items : []) {
    if (!it || typeof it !== 'object' || !it.overlay) continue
    if (it.kind) byKindId.set(`${it.kind}:${it.id}`, it.overlay)
    else byId.set(it.id, it.overlay)
  }
  const dropped = []
  const used = new Set()
  for (const item of body.items) {
    const key = `${item.kind}:${item.id}`
    if (byKindId.has(key)) {
      item.overlay = byKindId.get(key)
      used.add(key)
    } else if (byId.has(item.id)) {
      item.overlay = byId.get(item.id)
      used.add(item.id)
    }
  }
  for (const key of byKindId.keys()) if (!used.has(key)) dropped.push(key.split(':').slice(1).join(':'))
  for (const id of byId.keys()) if (!used.has(id)) dropped.push(id)
  return { body, dropped }
}

/** 写盘是 JSON：比较前先按 JSON 语义归一（对象上的 undefined 键会被丢弃、数组里的 undefined 变 null）。 */
function jsonNormalize(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

/** 主体内容是否等价（不含 rev / journal；按 JSON 写盘口径比较，避免 undefined 键被误判为差异）。 */
export function sameBody(a, b) {
  if (!a || !b) return false
  return stableStringify(jsonNormalize(a)) === stableStringify(jsonNormalize(b))
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** 只取主体字段：rev/journal 属于写通道，不参与一致性比较。 */
export function bodyOf(board) {
  if (!board) return null
  return {
    schemaVersion: board.schemaVersion,
    project: board.project,
    source: board.source,
    items: board.items,
    groups: board.groups
  }
}

function parseArgs(argv) {
  const out = { root: process.cwd(), out: null, check: false, docs: null }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--check') out.check = true
    else if (a === '--root') out.root = argv[++i]
    else if (a === '--out') out.out = argv[++i]
    else if (a === '--docs') out.docs = argv[++i]
    else if (a === '--help') out.help = true
    else return { error: `未知参数：${a}` }
  }
  return out
}

async function main(argv) {
  const args = parseArgs(argv)
  if (args.error) { console.error(args.error); return 2 }
  if (args.help) { console.log('用法：node scripts/import-board.mjs [--root <工作区根>] [--out <board.json>] [--check]'); return 0 }

  // 最终 board 解析到项目外时拒绝落盘；显式 --out 在 root 内可覆盖越界的 manifest.boardPath。
  const paths = resolveProjectPaths(args.root, { docs: args.docs, board: args.out ?? undefined })
  if (paths.boardOutsideRoot) {
    console.error(`✘ ${paths.notice?.message ?? '解析出的 board 路径越出项目根目录，拒绝写入'}`)
    return 1
  }
  if (paths.notice) console.error(`⚠ ${paths.notice.message}`)

  const built = buildBoard(args.root, { docs: args.docs })
  if (built.error) { console.error(built.error); return 1 }

  // 默认输出路径与面板/工具共用同一解析：manifest.boardPath > 默认；--out 仍优先。
  if (!args.out) args.out = paths.board

  if (args.check) {
    if (!existsSync(args.out)) { console.error(`✘ 没有可对照的 ${args.out}；先跑一次导入`); return 1 }
    const { readBoardStrict } = await import('./board-store.mjs')
    const previous = readBoardStrict(args.out)
    if (!previous.ok) { console.error(`✘ 现有看板不可读：${previous.message}`); return 1 }
    const prev = previous.board
    const merged = mergeOverlay(built.body, prev)
    const unchanged = sameBody(merged.body, bodyOf(prev))
    if (unchanged) { console.log(`✔ board.json 与 docs 一致（${merged.body.items.length} 条）`); return 0 }
    const prevIds = new Set((prev.items ?? []).map((i) => i.id))
    const nextIds = new Set(merged.body.items.map((i) => i.id))
    const added = [...nextIds].filter((id) => !prevIds.has(id)).slice(0, 8)
    const removed = [...prevIds].filter((id) => !nextIds.has(id)).slice(0, 8)
    console.error('✘ 发现漂移：board.json 与 docs 不一致')
    if (added.length) console.error(`  新增：${added.join(', ')}`)
    if (removed.length) console.error(`  消失：${removed.join(', ')}`)
    console.error('  修复：node scripts/import-board.mjs --root <工作区根>')
    return 1
  }

  // CLI 不再自己写盘：与 Host/UI 共用 importIntoBoard（严格读、锁内派生、CAS、历史快照与原子写）。
  const { importIntoBoard, readBoardStrict } = await import('./board-store.mjs')
  let ifRev = 0
  if (existsSync(args.out)) {
    const previous = readBoardStrict(args.out)
    if (!previous.ok) { console.error(`✘ 现有看板不可读，拒绝覆盖：${previous.message}`); return 1 }
    ifRev = previous.board.rev
  }
  const outcome = await importIntoBoard({
    root: args.root,
    docs: args.docs ?? undefined,
    boardPath: args.out,
    ifRev,
    actor: 'cli'
  })
  if (!outcome.ok) {
    console.error(outcome.message || '导入失败')
    return 1
  }
  if (outcome.noop) {
    if (outcome.idempotent) console.log(`= no-op：幂等重放，不写盘（${outcome.items} 条，rev ${outcome.rev}）`)
    else console.log(`= no-op：内容未变，不写盘（${outcome.items} 条，rev ${outcome.rev}）`)
    return 0
  }
  console.log(`✔ 已写入 ${args.out}（rev ${outcome.rev}，${outcome.items} 条，overlay 保留 ${(outcome.board?.items ?? []).filter((i) => i.overlay).length} 条）`)
  if (outcome.dropped?.length) console.log(`  overlay 丢弃 ${outcome.dropped.length} 条（对应卡已不存在）：${outcome.dropped.slice(0, 5).join(', ')}`)
  if (outcome.warnings?.length) console.log(`  ${outcome.warnings.join('；')}`)
  if (outcome.skipped?.length) console.log(`  跳过 ${outcome.skipped.length} 张认不出的表（不猜）`)
  return 0
}

const invoked = fileURLToPath(import.meta.url)
if (process.argv[1] && resolve(process.argv[1]) === resolve(invoked)) {
  Promise.resolve(main(process.argv.slice(2))).then((code) => { process.exitCode = code })
}
