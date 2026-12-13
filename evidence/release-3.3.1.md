# 发布证据：@yitian951012/dsh-project-dev-flow@3.3.1

> 生成时间：2026-12-13T04:43:32.019Z · 结论：**包内验证全部通过**

## 基线与制品

| 项 | 值 |
| :--- | :--- |
| 包名 | `@yitian951012/dsh-project-dev-flow` |
| 版本 | `3.3.1` |
| engines.dsh | `>=0.2.3-alpha.3 <0.4.0-0` |
| engines.node | `^24.22.3 || >=26.13.1` |
| dsh.client | `web` |
| commit | `3a80783860c58ffa37cecdf32194150ddf2cebf9` |
| 工作区干净 | 是 |
| Node | `v24.22.3` |
| npm | `11.19.1` |
| 包内 YAML 解析器 | 2.9.1 |

## 验证步骤

| 步骤 | 退出码 | 耗时 | 关键指标 |
| :--- | :---: | :---: | :--- |
| `validate` | 0 | 98ms | — |
| `sources` | 0 | 70ms | docs=39 / entries=39 |
| `lock` | 0 | 65ms | — |
| `patch` | 0 | 92ms | — |
| `test` | 0 | 6514ms | tests=292 / pass=292 |
| `test:source` | 0 | 183ms | tests=2 / pass=2 |
| `pack` | 0 | 537ms | files=116 |

## 关键文件哈希

| 文件 | sha256 |
| :--- | :--- |
| `package.json` | `16f2492985a753989f3b0723ff0517c785e508d161960cd2e3a073eccfc66be8` |
| `package-lock.json` | `1f9ee380244fbc1ca3662ce6bffcf8b82c79c6501efa764653848dbe0a049507` |
| `cordis.patch.yml` | `9652611172e07f43e385db53d1da7faa2b62140431e4753a2bd6e35391d913bf` |
| `sources.lock.json` | `3c6c5677c385a057a4b28a700a428086a82eedf7a13a616085219bf846049c7a` |
| `client/client.js` | `296f219f880f56f80101c60941e53fd0a50f495b6615448f4b715696e09a9920` |
| `schema/board.schema.json` | `68928face5a9dfff61b42524094193ac00914621fbeaa62392eea6e22c5354ce` |
| `index.js` | `fa9b6bac19a61da6fbc512729def1a5609afb754d4380335757b45a7a2994765` |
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
