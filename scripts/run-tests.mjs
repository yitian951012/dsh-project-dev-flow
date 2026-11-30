#!/usr/bin/env node
/**
 * run-tests.mjs — 统一包内测试发现与执行入口
 *
 * 消除 package.json 与 verify.mjs 各自手写显式测试列表导致的“新增测试漏跑”隐患：
 * 自动扫描 tests/*.test.mjs（排除作者侧集成测试 source-integration.test.mjs），
 * 按文件名排序后以 `node --test` 执行，透传退出码与输出。
 */
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const EXCLUDED = new Set(['source-integration.test.mjs'])

export function discoverUnitTests(root = PLUGIN_ROOT) {
  const dir = path.join(root, 'tests')
  return readdirSync(dir)
    .filter((name) => name.endsWith('.test.mjs') && !EXCLUDED.has(name))
    .sort()
    .map((name) => `tests/${name}`)
}

const files = discoverUnitTests()
const result = spawnSync(process.execPath, ['--test', ...files], {
  cwd: PLUGIN_ROOT,
  stdio: 'inherit'
})
process.exitCode = result.status ?? 1
