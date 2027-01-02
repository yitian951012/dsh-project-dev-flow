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

test('compatibility.json：verifiedRuntime 推进到 DSH 0.4.0-rc.2，证据文件存在且引擎只设下界', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  assert.equal(engineSatisfies(compat.engines.dsh, compat.verifiedRuntime.dsh), true)
  assert.equal(engineSatisfies(compat.engines.node, compat.verifiedRuntime.node), true)
  assert.equal(engineSatisfies(compat.engines.dsh, '0.2.3-alpha.2'), false, '清单必须覆盖下界拒绝面')
  for (const future of ['0.4.0-alpha.1', '0.4.0-rc.1', '0.4.0-rc.2', '0.4.0', '0.4.1-alpha.2', '0.5.0', '1.0.0', '10.0.0-rc.1']) {
    assert.equal(engineSatisfies(compat.engines.dsh, future), true, `engines.dsh=${compat.engines.dsh} 未按无上限下界接受 ${future}`)
  }
  assert.equal(compat.engines.dsh.includes('<'), false, 'engines.dsh 不得再声明最大适配版本（DEC-035）')
  assert.equal(compat.verifiedRuntime.dsh, '0.4.0-rc.2', '当前认证运行时必须是本机实际完成轻量烟测的 0.4.0-rc.2（DEC-037/DEC-046）')
  assert.equal(compat.verifiedRuntime.node, '24.22.3')
  assert.match(compat.verifiedRuntime.evidence, /compat-4\.0\.3-dsh-0\.4\.0-rc\.2\.json$/)
  assert.equal(existsSync(fileURLToPath(new URL(`../${compat.verifiedRuntime.evidence}`, import.meta.url))), true, 'verifiedRuntime 指向的证据文件必须存在')
  assert.match(compat.verifiedRuntime.historicalLiveEvidence, /live-3\.9\.1-dsh-0\.3\.0-rc\.4\.md$/)
  assert.equal(existsSync(fileURLToPath(new URL(`../${compat.verifiedRuntime.historicalLiveEvidence}`, import.meta.url))), true, '历史真机证据文件必须存在')
  assert.match(compat.verifiedRuntime.scope, /4\.0\.3/, 'verifiedRuntime 必须写明 4.0.3 当前范围')
  assert.match(compat.verifiedRuntime.scope, /0\.4\.0-rc\.2/)
  assert.match(compat.verifiedRuntime.scope, /0\.4\.1-alpha\.2/, 'scope 必须披露 alpha 预检边界')
})

test('compatibility.json：四个槽位都经 slots.inject 声明感知注册，rc.2 起至 0.4.0-rc.1 客户端假设仍对齐', async () => {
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

test('compatibility.json：4.0.x 阶段顾问契约与实现/skill 一致（off/suggest/auto、自动团队、事件阶段、面板、自定义团）', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  const idx = await read('index.js')
  const advisor = await read('scripts/expert-advisor.mjs')
  const client = await read('client/client.js')
  const c = compat.hostContracts.expertAdvisor
  const pkg = JSON.parse(await read('package.json'))
  assert.ok(c, '必须登记 expertAdvisor 契约')
  assert.equal(pkg.version, '4.0.3')
  assert.equal(compat.release.current.version, '4.0.3')
  assert.match(compat.release.current.status, /^(local-candidate-not-published|github-(release-prepared|released-npm-not-published|released-and-npm-published-automatically))$/)
  assert.equal(compat.release.current.npmPublishExecutedByAgent, false)
  assert.equal(compat.release.current.tag, 'v4.0.3')
  assert.equal(compat.release.current.githubRelease, 'https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.3')
  assert.equal(compat.release.previous.version, '4.0.1')
  assert.equal(compat.release.previous.tag, 'v4.0.1')
  assert.equal(compat.release.previous.githubRelease, 'https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.1')
  assert.match(c.mode, /off \| suggest \| auto/)
  assert.match(c.mode, /默认 off/)
  assert.match(c.mode, /auto 由宿主自动调用/)
  assert.match(c.teams, /team-product/)
  assert.match(c.teams, /team-technical/)
  assert.match(c.teams, /expertSlug/)
  assert.match(c.teams, /summon_experts/)
  assert.match(c.customTeams, /customTeams/)
  assert.match(c.stageTracking, /tools\/pre-execute/)
  assert.match(c.stageTracking, /agent\/pre-step/)
  assert.match(c.clientPanel, /\/project-board\/advisor/)
  assert.match(advisor, /export const ADVISOR_STAGES = Object\.freeze\(\['intake', 'design', 'implementation', 'docs', 'acceptance', 'retro'\]\)/)
  assert.match(advisor, /AGENCY_LIBRARY_SERVICE = 'agencyAgentsLibrary'/)
  assert.match(advisor, /AGENCY_TEAMS_SERVICE = 'agencyAgentsTeams'/)
  assert.match(advisor, /DEFAULT_STAGE_TEAMS[^]*team-product/)
  assert.match(advisor, /export function createStageTracker/)
  assert.match(advisor, /export function createAdvisorHttpHandler/)
  assert.match(idx, /name: 'project_experts'/)
  assert.match(idx, /mode === 'suggest' \|\| advisor\.settings\.mode === 'auto'/)
  assert.match(idx, /createStageTracker\(\)/)
  assert.match(idx, /agent\/pre-step/)
  assert.match(idx, /mount\('\/project-board\/advisor', advisorHandler\)/)
  assert.match(idx, /isDelegatedCaller\(exec\)/)
  assert.match(idx, /forbidden_delegated/)
  assert.match(idx, /AGENCY_CONTROL_TOOLS/)
  assert.match(client, /\/project-board\/advisor/)
  assert.match(client, /data-advisor/)
  for (const skill of ['project-intake', 'project-dev-flow', 'project-docs', 'project-acceptance', 'project-case-distill']) {
    const text = await read(`skills/${skill}/SKILL.md`)
    assert.match(text, /## 阶段顾问（可选）/, `${skill} 缺少阶段顾问步骤`)
    assert.match(text, /confirm:true/)
    assert.match(text, /decision:"invoked"/)
    assert.match(text, /不得绕过工具直接召唤/)
  }
})

test('compatibility.json：不声明 OS 平台限制，并写明理由', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  const pkg = JSON.parse(await read('package.json'))
  assert.equal(pkg.dsh.bundle.platforms, undefined, '跨平台插件声明 platforms 会误拒其他操作系统')
  assert.match(compat.notDeclared['dsh.bundle.platforms'], /操作系统平台名/)
})
