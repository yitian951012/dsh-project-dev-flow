# 发布证据：@yitian951012/dsh-project-dev-flow@3.1.0

> 生成时间：2026-11-30T10:17:36.749Z · 结论：**包内验证全部通过**

## 基线与制品

| 项 | 值 |
| :--- | :--- |
| 包名 | `@yitian951012/dsh-project-dev-flow` |
| 版本 | `3.1.0` |
| engines.dsh | `>=0.2.3-alpha.2 <0.3.0-0` |
| engines.node | `^24.22.3 || >=26.13.1` |
| dsh.client | `web` |
| commit | `7b3d419edd2b07d238817784c894dc3d1a81b709` |
| 工作区干净 | 是 |
| Node | `v24.22.3` |
| npm | `11.19.1` |
| 包内 YAML 解析器 | 2.9.1 |

## 验证步骤

| 步骤 | 退出码 | 耗时 | 关键指标 |
| :--- | :---: | :---: | :--- |
| `validate` | 0 | 105ms | — |
| `sources` | 0 | 71ms | docs=39 / entries=39 |
| `lock` | 0 | 68ms | — |
| `patch` | 0 | 93ms | — |
| `test` | 0 | 6538ms | tests=277 / pass=277 |
| `test:source` | 0 | 189ms | tests=2 / pass=2 |
| `pack` | 0 | 594ms | files=103 |

## 关键文件哈希

| 文件 | sha256 |
| :--- | :--- |
| `package.json` | `b8aeda8309709a9712b57dfcf980c3c725a7671af6db93bbb0452e55bc17bf38` |
| `package-lock.json` | `468c14ea49073791cd6a1dc3384d22097fb794f47663f5def4f4277041cea438` |
| `cordis.patch.yml` | `502e61a4b1908c39a7dad7d0af7f5034736dcd4745e890e965faad06049d20be` |
| `sources.lock.json` | `0baf2c78b69de61d8849cb1043a45a00d78c0e272032e6ec397bc63505eeeb62` |
| `client/client.js` | `f15bd33fc06f10d975f8e04a2282be57da2652f8823a2d0228500c5fb7074dfd` |
| `schema/board.schema.json` | `68928face5a9dfff61b42524094193ac00914621fbeaa62392eea6e22c5354ce` |
| `index.js` | `f315cf601738799f9894700b17ad89e900a00cb3b04942859f509ec83e754051` |
| `scripts/board-store.mjs` | `4ec8f3a5f79d6f5f6054548cc7351c47994f497f65af8ef21c41672f395f63e4` |
| `scripts/import-board.mjs` | `fc6fe2dc1355a1a10a3b65ad2fd4d491890ea2538e6734a2f8006bafd45babcf` |
| `scripts/run-tests.mjs` | `7e6435f010a2ea564592cc937f2e34a3318d177a124ba5c1bc1d083c89211b4d` |

## 真实会话验收

| 项 | 值 |
| :--- | :--- |
| 状态 | **not-run** |
| 技能目录进入运行时配置 | 未验证 |
| 证据时间 | — |

## 未验证（需要真实宿主，不能由本清单替代）

- 真实会话中的技能自动路由与 slash 调用
- 工具 schema 与 token 实测
- 真实模型的任务成功率

> 本清单证明的是「当前 commit 上包内检查全部通过」。它**不证明** DSH 装配、技能路由、升级回滚可用；那需要隔离 profile 的真实安装记录。

## 发布记录（2026-11-30）

| 项 | 值 |
| :--- | :--- |
| npm | `latest = 3.1.0`；tarball integrity 与本地 `npm pack` 一致（105 files） |
| git tag | `v3.1.0` → `812afb70714371b65580840ada43edc84cb7f029`（annotated `115cf9e`） |
| GitHub release | https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.1.0（published、非 draft） |
| 结论 | tag / GitHub release / npm 三处一致，发布完成 |
