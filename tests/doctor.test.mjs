import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  PLUGIN_ROOT, REQUIRED_SKILLS, checkBoard, checkSkills, runDoctor
} from '../scripts/doctor.mjs'

const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

/** 造一个最小项目：只有 .dsh/project-board/board.json。 */
function makeProject(boardBody) {
  const root = mkdtempSync(join(tmpdir(), 'doctor-'))
  const dir = join(root, '.dsh', 'project-board')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'board.json'), typeof boardBody === 'string' ? boardBody : JSON.stringify(boardBody))
  return root
}

test('doctor：真实包根的包级检查全绿', () => {
  const result = runDoctor({ packageRoot: PLUGIN_ROOT })
  assert.equal(result.ok, true, `包级检查不应有失败项：${result.failed.join(',')}`)
  assert.deepEqual(result.failed, [])
  for (const id of ['package', 'compatibility', 'skills', 'patch', 'lock']) {
    assert.ok(result.checks.some((item) => item.id === id), `缺少检查项 ${id}`)
  }
})

test('doctor：board 损坏时报 fail 并给错误码，不抛异常', () => {
  const root = makeProject('{ 这不是 JSON')
  const item = checkBoard(root)
  assert.equal(item.level, 'fail')
  assert.match(item.detail, /schema_error|no_board|parse/i)
})

test('doctor：board 正常时报统计信息', () => {
  const root = makeProject({
    schemaVersion: 1,
    rev: 7,
    project: { root: 'fixture' },
    source: { sha: 'src', docs: [] },
    items: [
      { id: 'A-1', kind: 'wbs', title: 't', anchor: { doc: 'd', line: 1, sha: 'x' }, derived: { status: 'missing', lane: 'todo' } },
      { id: 'A-2', kind: 'wbs', title: 't2', anchor: { doc: 'd', line: 2, sha: 'x' }, derived: { status: 'done', lane: 'done' }, overlay: { lane: 'done' } }
    ],
    groups: []
  })
  const item = checkBoard(root)
  assert.equal(item.level, 'ok')
  assert.match(item.detail, /rev=7/)
  assert.match(item.detail, /items=2/)
  assert.match(item.detail, /overlay=1/)
})

test('doctor：缺 SKILL.md 时报 fail 并点名缺哪个技能', () => {
  const root = mkdtempSync(join(tmpdir(), 'doctor-skills-'))
  mkdirSync(join(root, 'skills', REQUIRED_SKILLS[0]), { recursive: true })
  writeFileSync(join(root, 'skills', REQUIRED_SKILLS[0], 'SKILL.md'), '---\nname: x\n---\n')
  const item = checkSkills(root)
  assert.equal(item.level, 'fail')
  assert.match(item.detail, /缺少 SKILL\.md/)
  assert.match(item.detail, new RegExp(REQUIRED_SKILLS[1]))
})

test('doctor：只读——体检前后 board.json 与注册表字节不变', () => {
  const root = makeProject({
    schemaVersion: 1, rev: 3, project: { root: 'fixture' }, source: { sha: 'src', docs: [] }, items: [], groups: []
  })
  const board = join(root, '.dsh', 'project-board', 'board.json')
  const before = sha(board)
  const result = runDoctor({ packageRoot: PLUGIN_ROOT, root })
  const after = sha(board)
  assert.equal(before, after, 'doctor 不得写 board.json')
  assert.equal(result.ok, true, `健康项目不应有失败项：${result.failed.join(',')}`)
})

test('doctor：--root 指向不存在目录时报 root 失败项', () => {
  const result = runDoctor({ packageRoot: PLUGIN_ROOT, root: join(tmpdir(), 'definitely-not-here-xyz') })
  assert.equal(result.ok, false)
  assert.ok(result.failed.includes('root'))
})
