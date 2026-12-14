import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const read = (rel) => readFile(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8')

test('深度三档：三档齐全且各有阶段序列', async () => {
  const text = await read('skills/project-dev-flow/references/stage-routing.md')
  for (const tier of ['直达', '标准', '完整']) {
    assert.match(text, new RegExp(`\\*\\*${tier}\\*\\*`), `缺档位：${tier}`)
  }
  assert.match(text, /0 → 3 → 4/, '直达档阶段序列缺失')
  assert.match(text, /0 → 1 → 3 → 4/, '标准档阶段序列缺失')
  assert.match(text, /0 → 1 → 2 → 3 → 4 → 5 → 6/, '完整档阶段序列缺失')
})

test('深度三档：写明减流程不减证据与升档即时', async () => {
  const text = await read('skills/project-dev-flow/references/stage-routing.md')
  assert.match(text, /减流程不减证据/)
  assert.match(text, /升档即时/)
})

test('禁止跳步按档位分列，不再一刀切', async () => {
  const text = await read('skills/project-dev-flow/references/stage-routing.md')
  assert.match(text, /\*\*直达档\*\*：禁止跳过阶段 4/)
  assert.match(text, /\*\*标准档\*\*：禁止跳过阶段 1/)
  assert.match(text, /\*\*完整档\*\*：禁止跳过阶段 2/)
})

test('收敛模板：退出判据六条 checkbox 齐全且可数', async () => {
  const text = await read('templates/converge-log.md')
  const boxes = text.match(/- \[ \]/g) ?? []
  assert.equal(boxes.length, 6, `退出判据应为 6 条，实际 ${boxes.length}`)
  assert.match(text, /通过数 = 收集数/)
  assert.match(text, /判据集合未被修改/)
  assert.match(text, /同一 commit 上复跑结果一致/)
})

test('验收技能：停止条件换成计数门并指向收敛模板', async () => {
  const text = await read('skills/project-acceptance/SKILL.md')
  assert.match(text, /通过数 = 收集数/)
  assert.match(text, /未验证 = 0/)
  assert.match(text, /converge-log\.md/)
  assert.match(text, /连续两轮出现新增红项/)
})

test('受理技能：受理单按档位裁剪', async () => {
  const text = await read('skills/project-intake/SKILL.md')
  assert.match(text, /标准档可裁至三项/)
  assert.match(text, /完整档必须九项齐全/)
})

test('总控技能：先定档再判阶段', async () => {
  const text = await read('skills/project-dev-flow/SKILL.md')
  assert.match(text, /先定深度档位/)
  assert.match(text, /直达 \/ 标准 \/ 完整/)
})
