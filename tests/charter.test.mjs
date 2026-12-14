import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const read = (rel) => readFile(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8')
const skillsDir = fileURLToPath(new URL('../skills', import.meta.url))

test('章程模板：五节齐全（原则 / 不可动 / 批准修订 / 失效判据 / 分工）', async () => {
  const text = await read('templates/project-charter.md')
  for (const heading of ['## 1. 项目原则', '## 2. 不可动区域', '## 3. 批准与修订', '## 4. 失效判据', '## 5. 与其它文档的分工']) {
    assert.ok(text.includes(heading), `章程缺少小节：${heading}`)
  }
  assert.match(text, /只写原则/, '必须写明「只写原则」的边界')
  assert.match(text, /review_after/, '失效判据必须引用复核期')
})

test('章程模板：不得承载命令与判据（边界不能只写在正文里）', async () => {
  const text = await read('templates/project-charter.md')
  const commandPlaceholders = text.match(/\{\{command:[^}]+\}\}/g) ?? []
  assert.deepEqual(commandPlaceholders, [], `章程里出现命令占位符：${commandPlaceholders.join('、')}`)
  const evidencePlaceholders = text.match(/\{\{evidence:[^}]+\}\}/g) ?? []
  assert.deepEqual(evidencePlaceholders, [], '章程里不得出现证据有效期占位符')
})

test('项目档案模板：新增「项目章程」字段，且未建立时写「未建立」', async () => {
  const template = await read('templates/project-profile.md')
  assert.match(template, /\| 项目章程 \|/, '项目档案缺少章程字段')
  assert.match(template, /未建立/, '未建立时必须有明确写法，不能留空')
  const reference = await read('skills/project-dev-flow/references/project-profile.md')
  assert.match(reference, /\| 项目章程 \|/, '字段语义表缺少章程行')
  assert.match(reference, /可选/, '章程的可选性质必须写明')
})

test('技能溯源：5 个 SKILL.md 都有 version 与 review_after', async () => {
  const names = (await readdir(skillsDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
  assert.equal(names.length, 5)
  for (const name of names) {
    const text = await readFile(`${skillsDir}/${name}/SKILL.md`, 'utf8')
    const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
    assert.match(head, /^version:\s*\d+\.\d+\.\d+$/m, `${name} 缺 version`)
    assert.match(head, /^review_after:\s*\d{4}-\d{2}-\d{2}$/m, `${name} 缺 review_after`)
  }
})

test('总控技能：步骤里说明开场读章程，且缺失不阻塞', async () => {
  const text = await read('skills/project-dev-flow/SKILL.md')
  assert.match(text, /开场读一次/, '缺少「开场读章程」的步骤')
  assert.match(text, /无章程不阻塞任何阶段/, '缺失章程时的行为必须写明')
  assert.match(text, /先提复核/, '章程过期时应先复核，不能直接引用')
})
