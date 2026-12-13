import test from 'node:test'
import assert from 'node:assert/strict'
import { summarizeBoard, losslessJson } from '../index.js'

/**
 * 宿主按「无损 JSON」校验工具返回值：对象里带 undefined / NaN 会被判为不可序列化。
 * 这里用 JSON 往返深比较复刻同一条判据，避免测试只验证「能 stringify」而漏掉丢键。
 */
function assertLossless(value, label) {
  const round = JSON.parse(JSON.stringify(value))
  assert.deepEqual(round, value, `${label} 不是无损 JSON：存在 undefined / NaN 等不可序列化值`)
}

test('summarizeBoard 对缺失 overlay/derived 的卡片仍产出无损 JSON', () => {
  const board = {
    schemaVersion: 1,
    rev: 4,
    source: { sha: 'abc123' },
    groups: [],
    items: [
      { id: 'A1', kind: 'decision', title: '无派生视图', anchor: { doc: 'docs/02_入口_决策登记.md', line: 39, sha: 'x' } },
      {
        id: 'A2',
        kind: 'wbs',
        title: '只有派生',
        anchor: { doc: 'docs/03_入口_不做清单.md', line: 2, sha: 'y' },
        derived: { lane: 'todo', status: 'done' }
      },
      { id: 'A3', kind: 'stage', title: '阶段行', anchor: { doc: 'docs/04_入口_待裁决台账.md', line: 3, sha: 'z' } }
    ]
  }
  const summary = summarizeBoard(board)
  assertLossless(summary, 'summarizeBoard')
  assert.equal(summary.open.length, 2, 'stage/gate 行不应进入 open')
  assert.equal(summary.open[0].lane, 'todo', 'lane 缺省应为 todo')
  assert.equal(summary.open[0].note, null, 'note 缺省应为 null')
  assert.equal(summary.open[0].status, null, 'status 缺省应为 null')
})

test('losslessJson 丢弃 undefined，并把非有限数归一为 null', () => {
  const value = { a: undefined, b: [1, NaN, Infinity], c: { d: undefined, e: null }, f: 0 }
  assert.deepEqual(losslessJson(value), { b: [1, null, null], c: { e: null }, f: 0 })
})

test('losslessJson 不改动原对象', () => {
  const value = { a: undefined, b: { c: 1 } }
  const before = JSON.stringify(value)
  losslessJson(value)
  assert.equal(JSON.stringify(value), before)
})
