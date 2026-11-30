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
import { readFileSync, readdirSync, existsSync, mkdirSync, statSync, writeFileSync, renameSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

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
  'issue:done': 'done', 'issue:partial': 'todo', 'issue:missing': 'todo', 'issue:unknown': 'todo',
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
  if (h[0] === 'ID' && has('验收标准（可失败）') && has('状态')) return 'wbs'
  if (h[0] === '#' && has('项') && (has('为什么需要人') || has('可能的复核方向'))) return 'decision'
  if (has('ID') && has('严重度')) return 'issue'
  if (h[0] === '#' && has('事项') && (has('工作量') || has('说明'))) return 'next'
  return null
}

const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12)
const posix = (p) => p.split('\\').join('/')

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

/** 读清单并区分 missing / invalid（区分是 B1 的关键：静默回退默认正是双源入口）。 */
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

  let value = { state: 'missing', manifest: null }
  if (stamp !== 'missing') {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      value = parsed?.schemaVersion === 1
        ? { state: 'ok', manifest: parsed }
        : { state: 'invalid', manifest: null }
    } catch {
      value = { state: 'invalid', manifest: null }
    }
  }
  manifestCache.set(absRoot, { stamp, value })
  return value
}

/** 读取项目清单（可选）：只看 JSON，不引 YAML 依赖；结果按 (root, mtime) 记忆化。 */
export function loadManifest(root) {
  return inspectManifest(root).manifest
}

/** 目标路径允许等于 root 本身（docsRoot "."），但不得越出 root。 */
function isWithinRoot(root, target) {
  const rel = relative(root, target)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/**
 * 清单里声明的路径：相对路径基于 root，绝对路径原样 resolve。
 * 只以“解析结果是否仍在 root 内”判定越界（绝对但在 root 内是合法的）。
 */
function declaredPathOf(raw, root) {
  if (typeof raw !== 'string' || !raw.trim()) return { path: null, unsafe: false }
  const value = raw.trim()
  const abs = isAbsolute(value) ? resolve(value) : resolve(root, value)
  return { path: abs, unsafe: !isWithinRoot(root, abs) }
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
  const inspected = options.manifest !== undefined
    ? { state: options.manifest ? 'ok' : 'missing', manifest: options.manifest ?? null }
    : inspectManifest(absRoot)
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

  // 显式 board 优先；否则清单声明的 boardPath（即使越界也保留，写入由 boardOutsideRoot 拒绝）；最后默认。
  const board = boardArg ? resolve(absRoot, boardArg) : (manifestBoard ?? defaultBoard)

  return {
    root: absRoot,
    docs,
    board,
    docsRel: posix(relative(absRoot, docs)) || '.',
    boardRel: posix(relative(absRoot, board)) || '.',
    manifestState: inspected.state,
    docsSource,
    notice,
    manifestDocs,
    manifestBoard,
    manifestDocsSafe,
    manifestPathsSafe,
    boardOutsideRoot: !isWithinRoot(absRoot, board),
    docsOutsideRoot: !isWithinRoot(absRoot, docs)
  }
}

/** 清单角色（对外词表）→ 表解析角色（内部词表）。两套词必须显式映射，否则清单钉不住。 */
export const TABLE_ROLE_FOR_MANIFEST = {
  status: 'stage', wbs: 'wbs', decisions: 'decision', issues: 'issue', next: 'next'
}

/** 强制角色必须与表头签名相容，否则清单就是错的——宁可报诊断也不乱解析。 */
export function headerMatchesRole(role, header) {
  const h = header.map(deBold)
  const has = (k) => h.includes(k)
  if (role === 'status') return has('阶段') && has('状态') && has('名称')
  if (role === 'wbs') return h[0] === 'ID' && has('验收标准（可失败）') && has('状态')
  if (role === 'decisions') return h[0] === '#' && has('项')
  if (role === 'issues') return has('ID') && has('严重度')
  if (role === 'next') return h[0] === '#' && has('事项')
  return false
}

export function buildBoard(root, options = {}) {
  const manifest = options.manifest === undefined ? loadManifest(root) : options.manifest
  // docs 走同一解析规则（显式 > manifest > 默认），不再在派生入口复制第三份判断。
  const docsDir = resolveProjectPaths(root, { docs: options.docs, manifest }).docs

  const items = []
  const groups = new Map()
  const docs = []
  const skipped = []
  const warnings = []

  if (!existsSync(docsDir)) {
    return { body: null, skipped, warnings, docs, error: `docs 目录不存在：${docsDir}` }
  }

  const files = manifest?.tables
    ? [...new Set(manifest.tables.map((t) => t.file).filter(Boolean))].map((f) => f.split(/[\\/]/).pop())
    : readdirSync(docsDir).filter((f) => f.endsWith('.md')).sort()
  const forcedRoles = new Map()
  if (manifest?.tables) {
    for (const t of manifest.tables) {
      if (!t?.file || !t?.role) continue
      forcedRoles.set(String(t.file).split(/[\\/]/).pop(), t.role)
    }
  }

  for (const f of files) {
    const abs = join(docsDir, f)
    if (!existsSync(abs)) { warnings.push(`清单列出的文件不存在：${f}`); continue }
    const text = readFileSync(abs, 'utf8')
    const docSha = sha(text)
    const docPath = posix(relative(root, abs))
    docs.push({ role: forcedRoles.get(f) ?? roleOf(f) ?? 'unmapped', path: docPath, sha: docSha })

    for (const t of tables(text)) {
      const forced = forcedRoles.get(f)
      const tr = forced
        ? (headerMatchesRole(forced, t.header) ? (TABLE_ROLE_FOR_MANIFEST[forced] ?? null) : null)
        : tableRole(t.header)
      if (!tr) {
        if (t.rows.length >= 2) skipped.push({ file: f, line: t.line, forced: forced ?? null })
        continue
      }
      for (const row of t.rows) {
        const c = row.cells.map(deBold)
        if (struck(row.cells[0]) || struck(row.cells[1])) continue

        let id = null; let kind = tr; let title = ''; let status = 'unknown'; let lane = null; const extra = {}

        if (tr === 'stage') {
          const gate = row.cells[0].match(/门禁\s*(\d+)/)
          const n = (row.cells[0].match(/(\d+)/) || [])[1]
          kind = gate ? 'gate' : 'stage'
          id = gate ? `GATE-${gate[1]}` : `STAGE-${n}`
          title = c[1]; status = statusOf(row.cells[2])
          extra.note = c[4] || ''
        } else if (tr === 'wbs') {
          const line = (/^(FE|BE|CONN)/.exec(c[0]) || [])[1] || c[1]
          id = c[0]; title = c[2]; status = statusOf(row.cells[5])
          extra.area = c[1]; extra.criteria = c[3]; extra.evidence = c[4]
          if (!groups.has(line)) groups.set(line, { id: line, total: 0, done: 0, partial: 0, missing: 0 })
          const g = groups.get(line)
          g.total += 1
          if (status === 'done') g.done += 1
          else if (status === 'partial') g.partial += 1
          else if (status === 'missing') g.missing += 1
        } else if (tr === 'decision') {
          const human = t.header.map(deBold).includes('为什么需要人')
          id = c[0]; kind = human ? 'decision' : 'task'; title = c[1]
          extra.why = c[2]; extra.related = c[3] || ''
        } else if (tr === 'issue') {
          id = c[0]; title = c[1]; extra.severity = row.cells[3]; extra.evidence = c[4] || ''
        } else if (tr === 'next') {
          id = c[0]; title = c[1]; status = statusOf(row.cells[2] || row.cells[3] || '')
          extra.cost = t.header.map(deBold).includes('工作量') ? c[2] : ''
        }

        if (!id) { warnings.push(`${docPath}:${row.line} 无稳定 ID`); continue }
        if (!title) title = c[1] || id
        if (!lane) lane = LANE_BY[`${kind}:${status}`] || 'todo'
        // 阶段归属只认清单：前缀（FE/A/B/P）或完整 id 命中才写，没命中就不写——不猜。
        const stage = manifest?.stageMap
          ? (manifest.stageMap[id] ?? manifest.stageMap[String(id).split('-')[0]] ?? undefined)
          : undefined
        if (stage) extra.stage = String(stage)
        items.push({
          id, kind, title: title.trim(), anchor: { doc: docPath, line: row.line, sha: docSha },
          derived: { status, lane, ...extra }
        })
      }
    }
  }

  items.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const body = {
    schemaVersion: 1,
    project: { root: posix(resolve(root)) },
    source: { sha: sha(docs.map((d) => `${d.role}:${d.sha}`).join('|')), docs },
    items,
    groups: [...groups.values()].sort((a, b) => (a.id < b.id ? -1 : 1))
  }
  return { body, skipped, warnings, docs, error: null }
}

/** 把 overlay 原样贴回新主体：优先按 (kind, id) 索引（避免同 id 跨表串写），缺 kind 时回退按 id。 */
export function mergeOverlay(body, previous) {
  const byKindId = new Map()
  const byId = new Map()
  for (const it of previous?.items ?? []) {
    if (!it?.overlay) continue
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
    const prevText = existsSync(args.out) ? readFileSync(args.out, 'utf8') : null
    let prev = null
    if (prevText) { try { prev = JSON.parse(prevText) } catch { prev = null } }
    const merged = mergeOverlay(built.body, prev)
    const unchanged = sameBody(merged.body, bodyOf(prev))
    if (!prevText) { console.error(`✘ 没有可对照的 ${args.out}；先跑一次导入`); return 1 }
    if (unchanged) { console.log(`✔ board.json 与 docs 一致（${merged.body.items.length} 条）`); return 0 }
    const prevIds = new Set((prev?.items ?? []).map((i) => i.id))
    const nextIds = new Set(merged.body.items.map((i) => i.id))
    const added = [...nextIds].filter((id) => !prevIds.has(id)).slice(0, 8)
    const removed = [...prevIds].filter((id) => !nextIds.has(id)).slice(0, 8)
    console.error('✘ 发现漂移：board.json 与 docs 不一致')
    if (added.length) console.error(`  新增：${added.join(', ')}`)
    if (removed.length) console.error(`  消失：${removed.join(', ')}`)
    console.error('  修复：node scripts/import-board.mjs --root <工作区根>')
    return 1
  }

  // 与 3.1.0 Host/UI 写通道共用同一把 .board.lock 与原子写盘（动态导入避免 ESM 静态环）。
  const { atomicWriteJson, withBoardLock } = await import('./board-store.mjs')
  const outcome = await withBoardLock(args.out, async () => {
    const prevText = existsSync(args.out) ? readFileSync(args.out, 'utf8') : null
    let prev = null
    if (prevText) { try { prev = JSON.parse(prevText) } catch { prev = null } }

    const merged = mergeOverlay(built.body, prev)
    if (sameBody(merged.body, bodyOf(prev))) {
      console.log(`= no-op：内容未变，不写盘（${merged.body.items.length} 条，rev ${prev?.rev ?? 0}）`)
      return 0
    }

    const rev = (prev?.rev ?? 0) + 1
    const journal = Array.isArray(prev?.journal) ? prev.journal.slice(-49) : []
    journal.push({ rev, op: 'import', at: new Date().toISOString(), items: merged.body.items.length })
    const next = { ...merged.body, rev, journal }

    const written = await atomicWriteJson(args.out, next)
    if (!written.ok) {
      console.error(written.message)
      return 1
    }

    console.log(`✔ 已写入 ${args.out}（rev ${rev}，${next.items.length} 条，overlay 保留 ${next.items.filter((i) => i.overlay).length} 条）`)
    if (merged.dropped.length) console.log(`  overlay 丢弃 ${merged.dropped.length} 条（对应卡已不存在）：${merged.dropped.slice(0, 5).join(', ')}`)
    if (built.skipped.length) console.log(`  跳过 ${built.skipped.length} 张认不出的表（不猜）`)
    return 0
  })

  if (typeof outcome === 'number') return outcome
  console.error(outcome?.message || '导入加锁失败')
  return 1
}

const invoked = fileURLToPath(import.meta.url)
if (process.argv[1] && resolve(process.argv[1]) === resolve(invoked)) {
  Promise.resolve(main(process.argv.slice(2))).then((code) => { process.exitCode = code })
}
