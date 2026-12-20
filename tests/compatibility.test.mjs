import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { engineSatisfies } from '../scripts/validate-package.mjs'

const read = (rel) => readFile(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8')

test('compatibility.json：engines 与 package.json 逐字一致', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  const pkg = JSON.parse(await read('package.json'))
  assert.equal(compat.schemaVersion, 1)
  assert.equal(compat.package, pkg.name)
  assert.deepEqual(compat.engines, pkg.engines, 'engines 漂移会让清单与真实门禁不一致')
})

test('compatibility.json：verifiedRuntime 推进到 DSH 0.3.0-rc.4，证据文件存在且仍在 engines 区间内', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  assert.equal(engineSatisfies(compat.engines.dsh, compat.verifiedRuntime.dsh), true)
  assert.equal(engineSatisfies(compat.engines.node, compat.verifiedRuntime.node), true)
  assert.equal(engineSatisfies(compat.engines.dsh, '0.2.3-alpha.2'), false, '清单必须覆盖下界拒绝面')
  assert.equal(engineSatisfies(compat.engines.dsh, '0.4.0-alpha.1'), false, '清单必须覆盖上界拒绝面')
  assert.equal(compat.verifiedRuntime.dsh, '0.3.0-rc.4', '当前认证运行时必须是本机实际安装的 rc.4（DEC-023）')
  assert.equal(compat.verifiedRuntime.node, '24.22.3')
  assert.match(compat.verifiedRuntime.evidence, /compat-3\.10\.0-dsh-0\.3\.0-rc\.4\.json$/)
  assert.equal(existsSync(fileURLToPath(new URL(`../${compat.verifiedRuntime.evidence}`, import.meta.url))), true, 'verifiedRuntime 指向的证据文件必须存在')
  assert.match(compat.verifiedRuntime.historicalLiveEvidence, /live-3\.9\.1-dsh-0\.3\.0-rc\.4\.md$/)
  assert.equal(existsSync(fileURLToPath(new URL(`../${compat.verifiedRuntime.historicalLiveEvidence}`, import.meta.url))), true, '历史真机证据文件必须存在')
  assert.match(compat.verifiedRuntime.scope, /3\.10\.0 尚未在真实模型会话中实测/, '必须如实披露 3.10.0 的真实模型/真机未验证边界')
})

test('compatibility.json：四个槽位都经 slots.inject 声明感知注册，rc.2→rc.4 客户端假设仍对齐', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  const client = await read('client/client.js')
  assert.deepEqual([...compat.hostContracts.client.slots].sort(), [
    'conversation.input.left', 'main', 'plugins.detail.badge', 'sidebar.panellist'
  ])
  for (const slot of compat.hostContracts.client.slots) {
    assert.ok(client.includes(slot), `client.js 未出现槽位 ${slot}，清单与实现漂移`)
  }
  for (const slot of ['main', 'sidebar.panellist', 'plugins.detail.badge']) {
    assert.ok(client.includes(`name: '${slot}'`), `槽位 ${slot} 未以 slots.register({ name }) 形式注册`)
  }
  assert.match(client, /COMPOSER_SLOT = 'conversation\.input\.left'/)
  assert.match(client, /ctx\.slots\.inject\(name, \(\) =>/)
  assert.match(client, /ctx\.slots\.inject\(COMPOSER_SLOT/)
  assert.match(client, /COMPOSER_CLOSE_PHASES = \['adjudicating', 'submitting', 'sending'\]/)
  assert.match(client, /startSession\(undefined, options\)/)
  assert.match(client, /retainedBy && row\.retainedBy\.mainView/)
  assert.match(compat.hostContracts.client.startSession, /void/)
  assert.ok(compat.hostContracts.client.clientServices.includes('slots'))
})

test('compatibility.json：宿主与客户端服务清单与实现一致', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  const idx = await read('index.js')
  const client = await read('client/client.js')
  assert.deepEqual(compat.hostContracts.hostServices, ['tools', 'webServer'], '宿主服务清单必须与 index.js 实际 inject 一致')
  assert.ok(idx.includes("ctx.inject(['webServer']"), 'index.js 未 inject webServer')
  assert.match(idx, /export function apply\(ctx, config\) \{\s*\/\/[^\n]*\n\s*const runtime = \{ ctx \}/, '主上下文必须从一开始传入 runtime，不能只在 webServer 回调里赋值')
  assert.match(idx, /ctx\.tools\.register\(/, 'index.js 未注册工具')
  assert.match(compat.hostContracts.optionalHostServices[0], /profileContext/)
  assert.match(compat.hostContracts.toolExecution, /exec\.signal/, 'rc.4 工具执行契约必须记录协作取消口径')
  assert.match(compat.hostContracts.toolExecution, /host 省略/, 'rc.4 工具宿主模式口径必须记录')
  assert.match(compat.hostContracts.toolExecution, /isConcurrencySafe 省略/, 'rc.4 并发调度口径必须记录')
  for (const asyncService of compat.hostContracts.client.clientServices) {
    assert.ok(client.includes(`'${asyncService}'`), `client.js 未使用客户端服务 ${asyncService}`)
  }
})

test('compatibility.json：阶段顾问契约与实现/skill 一致，默认 off 且仅 suggest 可用', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  const idx = await read('index.js')
  const advisor = await read('scripts/expert-advisor.mjs')
  const c = compat.hostContracts.expertAdvisor
  assert.ok(c, '必须登记 expertAdvisor 契约')
  assert.equal(compat.release.current.version, '3.10.0')
  assert.equal(compat.release.current.status, 'local-candidate-unreleased')
  assert.equal(compat.release.current.npmPublishExecutedByAgent, false)
  assert.match(c.mode, /off \| suggest \| auto/)
  assert.match(c.mode, /默认 off/)
  assert.match(c.mode, /不自动调用/)
  assert.match(advisor, /export const ADVISOR_STAGES = Object\.freeze\(\['intake', 'design', 'implementation', 'docs', 'acceptance', 'retro'\]\)/)
  assert.match(advisor, /AGENCY_LIBRARY_SERVICE = 'agencyAgentsLibrary'/)
  assert.match(idx, /name: 'project_experts'/)
  assert.match(idx, /if \(advisor\.settings\.mode === 'suggest'\)/)
  assert.match(idx, /isDelegatedCaller\(exec\)/)
  assert.match(idx, /forbidden_delegated/)
  assert.match(idx, /AGENCY_CONTROL_TOOLS/)
  for (const skill of ['project-intake', 'project-dev-flow', 'project-docs', 'project-acceptance', 'project-case-distill']) {
    const text = await read(`skills/${skill}/SKILL.md`)
    assert.match(text, /## 阶段顾问（可选，只建议不召唤）/, `${skill} 缺少阶段顾问步骤`)
    assert.match(text, /只有用户明确确认后/)
    assert.match(text, /不得自动召唤/)
  }
})

test('compatibility.json：不声明 OS 平台限制，并写明理由', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  const pkg = JSON.parse(await read('package.json'))
  assert.equal(pkg.dsh.bundle.platforms, undefined, '跨平台插件声明 platforms 会误拒其他操作系统')
  assert.match(compat.notDeclared['dsh.bundle.platforms'], /操作系统平台名/)
})
