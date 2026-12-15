import test from 'node:test'
import assert from 'node:assert/strict'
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

test('compatibility.json：verifiedRuntime 落在 engines 区间内', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  assert.equal(engineSatisfies(compat.engines.dsh, compat.verifiedRuntime.dsh), true)
  assert.equal(engineSatisfies(compat.engines.node, compat.verifiedRuntime.node), true)
  assert.equal(engineSatisfies(compat.engines.dsh, '0.2.3-alpha.2'), false, '清单必须覆盖下界拒绝面')
  assert.equal(engineSatisfies(compat.engines.dsh, '0.4.0-alpha.1'), false, '清单必须覆盖上界拒绝面')
})

test('compatibility.json：四个槽位都经 slots.inject 声明感知注册，rc.2 客户端假设已对齐', async () => {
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
  for (const asyncService of compat.hostContracts.client.clientServices) {
    assert.ok(client.includes(`'${asyncService}'`), `client.js 未使用客户端服务 ${asyncService}`)
  }
})

test('compatibility.json：不声明 OS 平台限制，并写明理由', async () => {
  const compat = JSON.parse(await read('compatibility.json'))
  const pkg = JSON.parse(await read('package.json'))
  assert.equal(pkg.dsh.bundle.platforms, undefined, '跨平台插件声明 platforms 会误拒其他操作系统')
  assert.match(compat.notDeclared['dsh.bundle.platforms'], /操作系统平台名/)
})
