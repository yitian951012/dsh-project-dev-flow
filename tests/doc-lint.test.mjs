import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lintDocs, parseFrontMatter } from '../scripts/doc-lint.mjs'

function fixture({ owner = 'role:owner', lifecycle = 'active', decisionClass = 'cross_boundary_contract', duplicate = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'doc-lint-'))
  const docs = join(root, 'docs')
  mkdirSync(docs, { recursive: true })
  const adr = [
    '---',
    'kind: adr',
    `lifecycle: ${lifecycle}`,
    'owner: ' + owner,
    'review_due: 2027-01-01',
    ...(decisionClass ? [`decision_class: ${decisionClass}`] : []),
    '---',
    '',
    '# ADR-001：边界'
  ].join('\n')
  const status = '---\nkind: status-dashboard\nlifecycle: active\nowner: role:owner\nreview_due: 2027-01-01\ncanonical_for: progress\n---\n\n# 状态\n'
  const registry = '---\nkind: document-lifecycle-register\nlifecycle: active\nowner: role:owner\nreview_due: 2027-01-01\n---\n\n# 文档生命周期登记\n\n| 文档 | 性质 |\n| --- | --- |\n| 01_入口_状态.md | 活 |\n| 35_ADR_边界.md | 活 |\n'
  const readme = '# 索引\n\n- [01_入口_状态.md](01_入口_状态.md)\n- [05_入口_文档生命周期登记.md](05_入口_文档生命周期登记.md)\n- [35_ADR_边界.md](35_ADR_边界.md)\n'
  writeFileSync(join(docs, 'README.md'), readme)
  writeFileSync(join(docs, '01_入口_状态.md'), status)
  writeFileSync(join(docs, '05_入口_文档生命周期登记.md'), registry)
  writeFileSync(join(docs, '35_ADR_边界.md'), duplicate ? status : adr)
  return root
}

test('parseFrontMatter 只读顶层标量并去引号', () => {
  const fm = parseFrontMatter('---\nkind: "adr"\nowner: \'role:owner\'\n---\n正文')
  assert.deepEqual(fm, { kind: 'adr', owner: 'role:owner' })
  assert.equal(parseFrontMatter('# 无 front matter'), null)
})

test('doc-lint：完整 frontmatter、索引与登记覆盖通过', () => {
  const result = lintDocs(fixture())
  assert.equal(result.ok, true)
  assert.equal(result.summary.discovered, 4)
  assert.equal(result.summary.active, 3)
  assert.equal(result.summary.adr, 1)
  assert.equal(result.summary.indexCovered, 3)
  assert.equal(result.summary.registryCovered, 2)
  assert.deepEqual(result.errors, [])
})

test('doc-lint：缺 owner / ADR 准入门槛在默认是 warn，strict 升级为 error', () => {
  const root = fixture({ owner: '', decisionClass: '' })
  const loose = lintDocs(root)
  assert.equal(loose.ok, true)
  assert.ok(loose.warnings.some((w) => w.rule === 'DOC-OWNER-MISSING'))
  assert.ok(loose.warnings.some((w) => w.rule === 'DOC-ADR-GATE-MISSING'))
  const strict = lintDocs(root, { strict: true })
  assert.equal(strict.ok, false)
  assert.ok(strict.errors.some((e) => e.rule === 'DOC-OWNER-MISSING'))
  assert.ok(strict.errors.some((e) => e.rule === 'DOC-ADR-GATE-MISSING'))
})

test('doc-lint：完全相同内容与预算超限可被拦截', () => {
  const duplicate = lintDocs(fixture({ duplicate: true }))
  assert.equal(duplicate.ok, false)
  assert.ok(duplicate.errors.some((e) => e.rule === 'DOC-EXACT-DUPLICATE'))

  const budget = lintDocs(fixture(), { maxActive: 1, maxAdr: 0 })
  assert.equal(budget.ok, true)
  assert.ok(budget.warnings.some((w) => w.rule === 'DOC-BUDGET-ACTIVE'))
  assert.ok(budget.warnings.some((w) => w.rule === 'DOC-BUDGET-ADR'))
  assert.equal(lintDocs(fixture(), { maxActive: 1, maxAdr: 0, strict: true }).ok, false)
})

test('doc-lint：无 docs 目录时跳过而不是失败', () => {
  const root = mkdtempSync(join(tmpdir(), 'doc-lint-empty-'))
  const result = lintDocs(root)
  assert.equal(result.ok, true)
  assert.equal(result.skipped, true)
})
