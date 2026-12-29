#!/usr/bin/env node
/**
 * adapt-project.mjs — 让一个新项目接进项目看板。
 *
 * 只读探测：找出 docs 里哪些表能被识别、哪些角色缺、清单该怎么写。
 * 只有 --write 才落 `.dsh/project-board/manifest.json`；不写 board.json（导入是另一条命令）。
 *
 * 用法：node scripts/adapt-project.mjs --root <项目绝对路径> [--docs <相对/绝对目录>] [--write] [--strict]
 * 退出码：0 五个角色齐；1 有缺口（仍会打印建议）；2 参数错误。
 *   --strict：五个角色齐时，stageMap 含零命中键或无效目标键（诊断不可用）也返回 1；不自动清理/改写已有 stageMap。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildBoard, buildBoardDiagnostics, headerMatchesRole, isNodeKind, loadManifest, resolveProjectPaths, stageMapKeyOf, tableRole, tables } from './import-board.mjs'

const DEFAULT_STAGE_PREFIXES = {
  A: 'STAGE-2',
  B: 'STAGE-2',
  FE: 'STAGE-3',
  BE: 'STAGE-3',
  CONN: 'STAGE-3',
  P: 'STAGE-4'
}

/**
 * 根据项目真实记录与现存阶段/门禁节点推导默认 stageMap：
 * 只写入真实非节点记录里实际有命中（完整 ID 或首段前缀，与导入器同口径）且目标节点存在的键。
 * 没有命中/目标不存在的默认键一个都不写（宁可不配，也不制造零命中死键）。
 */
export function defaultStageMapFor(root, docsDir) {
  const built = buildBoard(root, { docs: docsDir, manifest: null })
  const items = built.body?.items ?? []
  const nodeIds = new Set(
    items.filter((it) => isNodeKind(it.kind)).map((it) => String(it.id).toUpperCase())
  )
  const records = items.filter((it) => !isNodeKind(it.kind))
  const stageMap = {}
  for (const [prefix, target] of Object.entries(DEFAULT_STAGE_PREFIXES)) {
    if (!nodeIds.has(target)) continue
    const hits = records.filter((it) => stageMapKeyOf(DEFAULT_STAGE_PREFIXES, String(it.id)) === prefix).length
    if (hits > 0) stageMap[prefix] = target
  }
  return Object.keys(stageMap).length > 0 ? stageMap : undefined
}

const ROLES = [
  { role: 'status', label: '阶段/门禁（状态看板）' },
  { role: 'wbs', label: 'WBS 明细' },
  { role: 'decisions', label: '待裁决台账' },
  { role: 'issues', label: '剩余问题' },
  { role: 'next', label: '下一步清单' }
]

/** 表解析角色 → 清单角色：清单对外只用 status/wbs/decisions/issues/next。 */
const MANIFEST_ROLE = { stage: 'status', wbs: 'wbs', decision: 'decisions', issue: 'issues', next: 'next' }

/** 打印只读诊断：文档覆盖、每键命中/目标有效性、映射覆盖与 warnings；绝不改写清单。 */
function printDiagnostics(diagnostics) {
  const { discovered, registered } = diagnostics.docs
  const m = diagnostics.mapping
  console.log(`文档覆盖：登记 ${registered}/${discovered} 份顶层 Markdown 为看板来源`)
  console.log(`映射覆盖：${m.mapped}/${m.total} 条非节点记录已映射到现存阶段/门禁（未映射 ${m.unmapped} 条）`)
  if (m.present) {
    for (const k of m.keys) {
      const flags = []
      if (k.hits === 0) flags.push('零命中')
      if (!k.targetExists) flags.push('目标节点不存在')
      console.log(`  stageMap.${k.key} → ${k.target}：命中 ${k.hits} 条${flags.length ? `（${flags.join('，')}）` : ''}`)
    }
    if (m.zeroHitKeys.length > 0) console.log(`  ⚠ 零命中键：${m.zeroHitKeys.join('、')}`)
    if (m.invalidTargetKeys.length > 0) console.log(`  ⚠ 无效目标键：${m.invalidTargetKeys.join('、')}`)
  } else if (m.total > 0) {
    console.log('  ⚠ 未配置 stageMap')
  }
  for (const w of diagnostics.warnings) console.error(`⚠ ${w}`)
}

function parseArgs(argv) {
  const out = { root: null, docs: null, write: false, rebind: false, strict: false }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--root') out.root = argv[++i]
    else if (a === '--docs') out.docs = argv[++i]
    else if (a === '--write') out.write = true
    else if (a === '--rebind') out.rebind = true
    else if (a === '--strict') out.strict = true
    else if (a === '--help') out.help = true
    else return { error: `未知参数：${a}` }
  }
  if (!out.help && !out.root) return { error: '缺少 --root <项目绝对路径>' }
  return out
}

function scan(docsDir, manifest) {
  const found = []
  const fileReport = []
  if (!existsSync(docsDir)) return { found, fileReport, error: `文档目录不存在：${docsDir}` }

  const forcedRoles = new Map()
  for (const t of (Array.isArray(manifest?.tables) ? manifest.tables : [])) {
    if (typeof t?.file === 'string' && typeof t?.role === 'string') forcedRoles.set(t.file, t.role)
  }
  const files = readdirSync(docsDir).filter((f) => f.endsWith('.md')).sort()
  for (const file of files) {
    const parsed = tables(readFileSync(join(docsDir, file), 'utf8'))
    const roles = []
    const forced = forcedRoles.get(file)
    for (const t of parsed) {
      let role = null
      if (forced) {
        // 已有 manifest 绑定优先用 buildBoard 同一套 headerMatchesRole 判定，避免 17 号表头变体被误报缺角色。
        if (headerMatchesRole(forced, t.header)) role = forced
      } else {
        const tableRole_ = tableRole(t.header)
        if (tableRole_) role = MANIFEST_ROLE[tableRole_] ?? tableRole_
      }
      // 一条记录就是一条：脚手架刚生出的台账每张只有 1 行，不能判「角色缺失」。
      if (!role || t.rows.length < 1) continue
      roles.push({ role, line: t.line, rows: t.rows.length })
      if (!found.some((f) => f.role === role)) found.push({ role, file, line: t.line, rows: t.rows.length })
    }
    if (roles.length > 0) fileReport.push({ file, roles })
  }
  return { found, fileReport, error: null }
}

function main(argv) {
  const args = parseArgs(argv)
  if (args.error) { console.error(args.error); return 2 }
  if (args.help) {
    console.log('用法：node scripts/adapt-project.mjs --root <项目绝对路径> [--docs <目录>] [--write] [--rebind] [--strict]')
    return 0
  }
  if (!isAbsolute(args.root)) { console.error('--root 必须是绝对路径'); return 2 }

  const root = resolve(args.root)
  const manifest = loadManifest(root)
  // docs 走统一解析（显式 > manifest > 默认）：与面板/CLI 同一结论。
  const paths = resolveProjectPaths(root, { docs: args.docs })
  const docsDir = paths.docs

  // 坏清单保留 invalid 状态：--write 不允许覆盖坏文件（先人工修复或删除）。
  if (paths.manifestState === 'invalid') {
    console.error('✘ 项目清单损坏或 schemaVersion≠1：--write 不会覆盖坏清单；请先修复或删除 .dsh/project-board/manifest.json')
    if (args.write) return 1
  }
  // 最终 board 解析到项目外时拒绝 --write（避免把越界 boardPath 继续写回清单）；绝对但在 root 内合法。
  if (paths.boardOutsideRoot) {
    console.error(`✘ ${paths.notice?.message ?? '解析出的 board 路径越出项目根目录，拒绝写入'}`)
    if (args.write) return 1
  }
  if (paths.notice && !paths.boardOutsideRoot) console.error(`⚠ ${paths.notice.message}`)

  const { found, fileReport, error } = scan(docsDir, manifest)
  if (error) {
    console.error(error)
    // docs 缺失/不可读时诊断同样不可用：--strict 必须按严格模式失败退出 1，而不是当成参数错误 2。
    if (args.strict) {
      console.error('✘ --strict：映射诊断不可用，无法确认 stageMap 没有零命中键或无效目标键')
      return 1
    }
    return 2
  }

  // 只读诊断：已有清单的零命中 stageMap 必须显式告警，不能静默当作健康；不自动改清单。
  let diagnostics = null
  try {
    diagnostics = buildBoardDiagnostics(root, { docs: docsDir })
  } catch (diagError) {
    console.error(`⚠ 诊断不可用：${String(diagError?.message ?? diagError)}`)
  }

  console.log(`项目：${root}`)
  console.log(`文档目录：${paths.docsRel}（${fileReport.length} 个文件含可识别表）`)
  for (const f of fileReport) {
    console.log(`  ${f.file}: ${f.roles.map((r) => `${r.role}@L${r.line}(${r.rows}行)`).join(', ')}`)
  }
  if (diagnostics) printDiagnostics(diagnostics)

  const missing = ROLES.filter((r) => !found.some((f) => f.role === r.role))
  console.log('')
  if (missing.length === 0) {
    console.log('✔ 五个角色都找到了，可直接导出：')
    console.log(`   node scripts/import-board.mjs --root "${root}"`)
  } else {
    console.log(`⚠ 缺 ${missing.length} 个角色：${missing.map((m) => `${m.role}（${m.label}）`).join('、')}`)
    console.log('  缺的角色不会自动建卡；要么把该表加进文档，要么在清单里钉到已有文件（表头仍须相容）。')
  }

  // --strict：五个角色齐全时，stageMap 不得含零命中键或无效目标键；诊断不可用则无法确认健康，同样非零。
  // 普通模式保持既有退出码（只看角色缺口）；--write 永远保留已有 stageMap，不自动清理（strict 只影响退出码）。
  const zeroHitKeys = Array.isArray(diagnostics?.mapping?.zeroHitKeys) ? diagnostics.mapping.zeroHitKeys : []
  const invalidTargetKeys = Array.isArray(diagnostics?.mapping?.invalidTargetKeys) ? diagnostics.mapping.invalidTargetKeys : []
  let strictFailed = false
  const diagnosticsUnavailable = !diagnostics
    || (Array.isArray(diagnostics.warnings) && diagnostics.warnings.some((w) => String(w).startsWith('诊断不可用')))
  if (args.strict) {
    if (diagnosticsUnavailable) {
      strictFailed = true
      console.error('✘ --strict：映射诊断不可用，无法确认 stageMap 没有零命中键或无效目标键')
    } else if (zeroHitKeys.length > 0 || invalidTargetKeys.length > 0) {
      strictFailed = true
      if (zeroHitKeys.length > 0) console.error(`✘ --strict：stageMap 存在零命中键：${zeroHitKeys.join('、')}`)
      if (invalidTargetKeys.length > 0) console.error(`✘ --strict：stageMap 存在无效目标键：${invalidTargetKeys.join('、')}`)
      console.error('  请人工修正清单里的 stageMap（--write 不会自动清理已有键）')
    }
  }

  if (args.write) {
    const existingTables = Array.isArray(manifest?.tables) && manifest.tables.length > 0
    if (!existingTables && found.length === 0) { console.error('没有可写进清单的表，未写盘'); return 1 }
    if (existingTables && args.rebind && found.length === 0) {
      console.error('扫描不到任何可识别的表，拒绝用 --rebind 覆盖现有 tables，未写盘')
      return 1
    }
    if (existingTables && !args.rebind && found.length === 0) {
      console.log('ℹ 本次扫描未发现新表；已有 manifest 且未加 --rebind，保留现有 tables。')
    }
    const docsRel = paths.docsRel
    const stageMap = manifest?.stageMap ?? defaultStageMapFor(root, docsDir)
    const tables = existingTables && !args.rebind
      ? manifest.tables
      : found.map((f) => ({ role: f.role, file: f.file }))
    const payload = {
      schemaVersion: 1,
      docsRoot: docsRel || 'docs',
      boardPath: manifest?.boardPath || '.dsh/project-board/board.json',
      // DEC-043：rowBy 是项目侧显式选择，--write / --rebind 都原样保留；原本没有就不写。
      ...(manifest?.rowBy !== undefined ? { rowBy: manifest.rowBy } : {}),
      tables,
      ...(stageMap ? { stageMap } : {})
    }
    const out = join(root, '.dsh', 'project-board', 'manifest.json')
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, `${JSON.stringify(payload, null, 2)}\n`)
    console.log('')
    console.log(`✔ 已写入清单：${relative(root, out)}（${payload.tables.length} 条）`)
    if (existingTables && !args.rebind) {
      console.log('  已有 manifest：已保留现有 tables 绑定（不按扫描结果重绑）；如确需重绑，请显式加 --rebind 并复核 old/new diff。')
    } else if (existingTables && args.rebind) {
      console.log(`  已按 --rebind 重写 tables：${JSON.stringify(tables)}`)
    }
    if (manifest?.stageMap) {
      console.log('  已保留现有清单的 stageMap 原样（不自动删改键；零命中/无效目标见上方诊断，请人工修正）')
    } else if (stageMap) {
      console.log(`  默认 stageMap 仅写入有真实命中且目标存在的键：${JSON.stringify(stageMap)}`)
    } else {
      console.log('  未生成默认 stageMap：没有真实命中且目标存在的默认键')
    }
    console.log(`  然后：node scripts/import-board.mjs --root "${root}"`)
  }

  return missing.length === 0 && !strictFailed ? 0 : 1
}

const invoked = fileURLToPath(import.meta.url)
if (process.argv[1] && resolve(process.argv[1]) === resolve(invoked)) process.exit(main(process.argv.slice(2)))
