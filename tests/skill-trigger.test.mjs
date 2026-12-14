import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const skillsDir = fileURLToPath(new URL('../skills', import.meta.url))

/** 解析 SKILL.md 的 frontmatter，只取本测试关心的四个键。 */
function frontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  assert.ok(match, 'SKILL.md 缺少 frontmatter')
  const fields = {}
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z-]+):\s*(.*)$/.exec(line)
    if (pair) fields[pair[1]] = pair[2].trim()
  }
  return fields
}

async function readSkills() {
  const names = (await readdir(skillsDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
  const out = []
  for (const name of names) {
    const text = await readFile(`${skillsDir}/${name}/SKILL.md`, 'utf8')
    out.push({ name, text, fields: frontmatter(text) })
  }
  return out
}

test('技能触发：5 个技能齐全且 name 与目录名一致', async () => {
  const skills = await readSkills()
  assert.deepEqual(skills.map((item) => item.name).sort(), [
    'project-acceptance', 'project-case-distill', 'project-dev-flow', 'project-docs', 'project-intake'
  ])
  for (const skill of skills) assert.equal(skill.fields.name, skill.name)
})

test('技能触发：description 不承载路由元信息（仅显式调用 / 仅 /xxx）', async () => {
  const skills = await readSkills()
  for (const skill of skills) {
    const description = skill.fields.description ?? ''
    assert.equal(/仅\s*显式|仅\s*\//.test(description), false, `${skill.name} 的 description 混入了路由元信息`)
    assert.equal(/仅在?用户显式/.test(skill.fields.whenToUse ?? ''), false, `${skill.name} 的 whenToUse 混入了路由元信息`)
  }
})

test('技能触发：总控技能不含兜底语，改带反向触发', async () => {
  const skills = await readSkills()
  const flow = skills.find((item) => item.name === 'project-dev-flow')
  const description = flow.fields.description ?? ''
  assert.equal(/不确定该走哪个流程/.test(description), false, '兜底语会压掉专用技能的触发')
  assert.match(description, /两个以上阶段/, '应写明阶段跨度')
  assert.match(description, /单一小改不走本技能/, '缺少反向触发边界')
})

test('技能触发：description 全部在 120 字以内（与 validate 的 SKILL-DESC 同口径）', async () => {
  const skills = await readSkills()
  for (const skill of skills) {
    const length = (skill.fields.description ?? '').length
    assert.ok(length > 0 && length <= 120, `${skill.name} 的 description 长度为 ${length}`)
  }
})

test('技能触发：whenToUse 不得与 description 逐字相同', async () => {
  const skills = await readSkills()
  for (const skill of skills) {
    assert.notEqual(skill.fields.whenToUse, skill.fields.description, `${skill.name} 的 whenToUse 是 description 的复述`)
  }
})

test('技能触发：仅验收与复盘两个技能禁用模型调用（与运行时目录一致）', async () => {
  const skills = await readSkills()
  const disabled = skills.filter((item) => item.fields['disable-model-invocation'] === 'true').map((item) => item.name).sort()
  assert.deepEqual(disabled, ['project-acceptance', 'project-case-distill'])
  for (const skill of skills) {
    if (skill.name === 'project-acceptance' || skill.name === 'project-case-distill') continue
    assert.equal(skill.fields['disable-model-invocation'], 'false', `${skill.name} 应允许模型自动调用`)
  }
})
