# 发布证据：@yitian951012/dsh-project-dev-flow@3.3.0

> 生成时间：2026-12-13T04:35:20.922Z · 结论：**包内验证全部通过**

## 基线与制品

| 项 | 值 |
| :--- | :--- |
| 包名 | `@yitian951012/dsh-project-dev-flow` |
| 版本 | `3.3.0` |
| engines.dsh | `>=0.2.3-alpha.3 <0.4.0-0` |
| engines.node | `^24.22.3 || >=26.13.1` |
| dsh.client | `web` |
| commit | `d1b19f105c05a696c0266d2d017bafa3acf60a6b` |
| 工作区干净 | 是 |
| Node | `v24.22.3` |
| npm | `11.19.1` |
| 包内 YAML 解析器 | 2.9.1 |

## 验证步骤

| 步骤 | 退出码 | 耗时 | 关键指标 |
| :--- | :---: | :---: | :--- |
| `validate` | 0 | 98ms | — |
| `sources` | 0 | 68ms | docs=39 / entries=39 |
| `lock` | 0 | 62ms | — |
| `patch` | 0 | 90ms | — |
| `test` | 0 | 6502ms | tests=286 / pass=286 |
| `test:source` | 0 | 184ms | tests=2 / pass=2 |
| `pack` | 0 | 512ms | files=111 |

## 关键文件哈希

| 文件 | sha256 |
| :--- | :--- |
| `package.json` | `d75967fa10262893383e39866d19f4878373f9aa2c0778ce7fd1870d2b008480` |
| `package-lock.json` | `567c85fab5477b6f4798b3fd760f6d0d2276009d23f744fdbcf9127060ad0d92` |
| `cordis.patch.yml` | `9652611172e07f43e385db53d1da7faa2b62140431e4753a2bd6e35391d913bf` |
| `sources.lock.json` | `1ec4bc5027ea12314ad9767fdbc2e15226aa87a901cdff27c446265722427c76` |
| `client/client.js` | `a1df11104de826e844e35a5ae33f75fc13dd281c4951f48984c6779bd3ae759c` |
| `schema/board.schema.json` | `68928face5a9dfff61b42524094193ac00914621fbeaa62392eea6e22c5354ce` |
| `index.js` | `57ae9f3016d164672031bb94b36e0c0785acad9fe51c8183da7f80e37781dd1a` |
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
