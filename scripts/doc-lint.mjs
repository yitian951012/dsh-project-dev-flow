#!/usr/bin/env node
/**
 * doc-lint.mjs — 项目文档膨胀与一致性的只读检查器。
 *
 * 不创建、不移动、不删除任何文档；只报告问题。默认把历史/legacy 问题列为 warn，
 * `--strict` 时把 warn 提升为 error，用于新增文档的提交门禁。
 *
 * 用法：node scripts/doc-lint.mjs --root <项目绝对路径> [--docs docs] [--json] [--strict]
 *       [--max-active 20] [--max-adr 4]
 * 退出码：0 无 error；1 有 error；2 参数错误。
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_MAX_ACTIVE = 20
const DEFAULT_MAX_ADR = 4

function parseArgs(argv) {
  const out = { root: null, docs: null, json: false, strict: false, maxActive: DEFAULT_MAX_ACTIVE, maxAdr: DEFAULT_MAX_ADR }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--root') out.root = argv[++i]
    else if (a === '--docs') out.docs = argv[++i]
    else if (a === '--json') out.json = true
    else if (a === '--strict') out.strict = true
    else if (a === '--max-active') out.maxActive = Number(argv[++i])
    else if (a === '--max-adr') out.maxAdr = Number(argv[++i])
    else if (a === '--help') out.help = true
    else return { error: `未知参数：${a}` }
  }
  if (out.help) return out
  if (!out.root) return { error: '缺少 --root <项目绝对路径>' }
  if (!Number.isFinite(out.maxActive) || out.maxActive < 1) return { error: '--max-active 必须是正数' }
  if (!Number.isFinite(out.maxAdr) || out.maxAdr < 0) return { error: '--max-adr 必须是非负数' }
  return out
}

/** 只读 YAML front matter 的顶层标量；不引入第三方 YAML 依赖。 */
export function parseFrontMatter(text) {
  if (typeof text !== 'string') return null
  const normalized = text.replace(/^\uFEFF/, '')
  if (!normalized.startsWith('---')) return null
  const end = normalized.indexOf('\n---', 3)
  if (end < 0) return null
  const block = normalized.slice(3, end)
  const out = {}
  for (const raw of block.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const at = line.indexOf(':')
    if (at <= 0) continue
    const key = line.slice(0, at).trim()
    let value = line.slice(at + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    out[key] = value
  }
  return out
}

function readText(file) {
  try { return readFileSync(file, 'utf8') } catch { return '' }
}

function listMarkdown(dir) {
  if (!existsSync(dir)) return []
  try { return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name).sort() } catch { return [] }
}

function isAdr(name, fm) {
  return Boolean(fm && (String(fm.kind || '').toLowerCase() === 'adr' || /ADR/i.test(name)))
}

function pushUnique(list, item) {
  if (!list.some((x) => x.rule === item.rule && x.file === item.file && x.message === item.message)) list.push(item)
}

/**
 * 只读检查项目 docs。
 * @returns {{ok:boolean, skipped?:boolean, errors:Array, warnings:Array, summary:object}}
 */
export function lintDocs(root, options = {}) {
  const absRoot = resolve(root)
  const docsDir = resolve(absRoot, options.docs || 'docs')
  const errors = []
  const warnings = []
  const strict = options.strict === true
  const maxActive = options.maxActive ?? DEFAULT_MAX_ACTIVE
  const maxAdr = options.maxAdr ?? DEFAULT_MAX_ADR
  if (!existsSync(docsDir) || !statSync(docsDir).isDirectory()) {
    return { ok: true, skipped: true, errors, warnings, summary: { docsDir, discovered: 0, active: 0, adr: 0, indexCovered: 0, registryCovered: 0 } }
  }
  const names = listMarkdown(docsDir)
  const managed = names.filter((name) => name.toLowerCase() !== 'readme.md')
  const front = new Map()
  const hashes = new Map()
  let active = 0
  let adr = 0
  const canonical = new Map()

  for (const name of managed) {
    const text = readText(join(docsDir, name))
    const fm = parseFrontMatter(text)
    front.set(name, fm)
    if (!fm) {
      pushUnique(errors, { rule: 'DOC-FRONTMATTER-MISSING', file: name, message: '缺少 YAML front matter' })
      continue
    }
    if (fm.owner === undefined || !String(fm.owner).trim()) {
      pushUnique(warnings, { rule: 'DOC-OWNER-MISSING', file: name, message: '缺少 owner' })
    }
    if (fm.review_due === undefined && fm.review_after === undefined) {
      pushUnique(warnings, { rule: 'DOC-REVIEW-DUE-MISSING', file: name, message: '缺少 review_due / review_after' })
    }
    if (!fm.lifecycle) {
      pushUnique(warnings, { rule: 'DOC-LIFECYCLE-MISSING', file: name, message: '缺少 lifecycle（active/historical/archive/proposal）' })
    } else if (!['active', 'historical', 'archive', 'proposal'].includes(String(fm.lifecycle))) {
      pushUnique(warnings, { rule: 'DOC-LIFECYCLE-INVALID', file: name, message: `未知 lifecycle：${fm.lifecycle}` })
    }
    if (fm.lifecycle === 'active') {
      active += 1
      if (fm.doc_status === 'migration-draft') {
        pushUnique(warnings, { rule: 'DOC-LEGACY-DRAFT', file: name, message: 'active 文档仍标 doc_status: migration-draft' })
      }
    }
    if (isAdr(name, fm)) {
      adr += 1
      if (!fm.decision_class && !fm.admission && !fm.host && !fm.merge_target) {
        pushUnique(warnings, { rule: 'DOC-ADR-GATE-MISSING', file: name, message: 'ADR 缺少 decision_class/admission/host（未通过准入声明）' })
      }
    }
    const canonicalFor = String(fm.canonical_for || '').trim()
    if (canonicalFor) {
      if (canonical.has(canonicalFor)) {
        pushUnique(warnings, { rule: 'DOC-CANONICAL-DUPLICATE', file: name, message: `canonical_for 重复：${canonicalFor}（另见 ${canonical.get(canonicalFor)}）` })
      } else canonical.set(canonicalFor, name)
    }
    const normalized = text.replace(/\r\n/g, '\n').trim()
    if (normalized.length > 0) {
      if (hashes.has(normalized)) {
        pushUnique(errors, { rule: 'DOC-EXACT-DUPLICATE', file: name, message: `内容与 ${hashes.get(normalized)} 完全相同` })
      } else hashes.set(normalized, name)
    }
  }

  // 索引与生命周期登记只做覆盖统计；缺失是 legacy 警告，strict 下升级为错误。
  const readme = join(docsDir, 'README.md')
  const indexText = existsSync(readme) ? readText(readme) : ''
  let indexCovered = 0
  for (const name of managed) {
    if (indexText.includes(name)) indexCovered += 1
    else pushUnique(warnings, { rule: 'DOC-INDEX-MISSING', file: name, message: 'README.md 唯一索引未覆盖该文档' })
  }
  const registryName = managed.find((name) => name.includes('文档生命周期登记') || name.includes('doc-lifecycle'))
  const registryText = registryName ? readText(join(docsDir, registryName)) : ''
  let registryCovered = 0
  if (registryName) {
    for (const name of managed) {
      if (name === registryName) continue
      if (registryText.includes(name)) registryCovered += 1
      else pushUnique(warnings, { rule: 'DOC-REGISTRY-MISSING', file: name, message: `${registryName} 的受管登记未覆盖该文档` })
    }
  }

  if (active > maxActive) pushUnique(warnings, { rule: 'DOC-BUDGET-ACTIVE', file: 'docs/', message: `active 文档 ${active} 份，超过预算 ${maxActive}` })
  if (adr > maxAdr) pushUnique(warnings, { rule: 'DOC-BUDGET-ADR', file: 'docs/', message: `ADR 文件 ${adr} 份，超过预算 ${maxAdr}` })

  const allWarnings = warnings.slice()
  const finalErrors = strict ? [...errors, ...allWarnings] : errors
  const finalWarnings = strict ? [] : allWarnings
  return {
    ok: finalErrors.length === 0,
    skipped: false,
    errors: finalErrors,
    warnings: finalWarnings,
    summary: {
      docsDir,
      discovered: names.length,
      managed: managed.length,
      active,
      adr,
      indexCovered,
      registryCovered,
      maxActive,
      maxAdr
    }
  }
}

function main(argv) {
  const args = parseArgs(argv)
  if (args.error) { console.error(args.error); return 2 }
  if (args.help) {
    console.log('用法：node scripts/doc-lint.mjs --root <项目绝对路径> [--docs docs] [--json] [--strict] [--max-active 20] [--max-adr 4]')
    return 0
  }
  const result = lintDocs(args.root, args)
  if (args.json) {
    console.log(JSON.stringify(result, null, 2))
  } else if (result.skipped) {
    console.log(`ℹ 未发现 docs 目录（${result.summary.docsDir}），跳过文档治理检查`)
  } else {
    const s = result.summary
    console.log(`文档治理：${s.discovered} 份 Markdown（active ${s.active} / ADR ${s.adr} / 索引覆盖 ${s.indexCovered}/${s.managed} / 登记覆盖 ${s.registryCovered}/${s.managed}）`)
    for (const e of result.errors) console.error(`✗ [${e.rule}] ${e.file}: ${e.message}`)
    for (const w of result.warnings) console.log(`⚠ [${w.rule}] ${w.file}: ${w.message}`)
    console.log(result.ok ? '✔ 文档治理检查通过（无 error）' : `✗ 文档治理检查失败（${result.errors.length} 个 error）`)
  }
  return result.ok ? 0 : 1
}

const invoked = fileURLToPath(import.meta.url)
if (process.argv[1] && resolve(process.argv[1]) === resolve(invoked)) process.exitCode = main(process.argv.slice(2))
