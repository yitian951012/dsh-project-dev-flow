# 发布证据：@yitian951012/dsh-project-dev-flow@3.5.0

> 生成时间：2026-12-14T07:52:47.689Z · 结论：**包内验证全部通过**

## 基线与制品

| 项 | 值 |
| :--- | :--- |
| 包名 | `@yitian951012/dsh-project-dev-flow` |
| 版本 | `3.5.0` |
| engines.dsh | `>=0.2.3-alpha.3 <0.4.0-0` |
| engines.node | `^24.22.3 || >=26.13.1` |
| dsh.client | `web` |
| commit | `2625f8542ca25873e371c9b3a51d80a442f0b696` |
| 工作区干净 | 是 |
| Node | `v24.22.3` |
| npm | `11.19.1` |
| 包内 YAML 解析器 | 2.9.1 |

## 验证步骤

| 步骤 | 退出码 | 耗时 | 关键指标 |
| :--- | :---: | :---: | :--- |
| `validate` | 0 | 129ms | — |
| `sources` | 0 | 96ms | docs=39 / entries=39 |
| `lock` | 0 | 78ms | — |
| `patch` | 0 | 102ms | — |
| `test` | 0 | 6657ms | tests=307 / pass=307 |
| `test:source` | 0 | 217ms | tests=2 / pass=2 |
| `pack` | 0 | 616ms | files=132 |

## 关键文件哈希

| 文件 | sha256 |
| :--- | :--- |
| `package.json` | `cb36f127640010dade718e91842bc8ef0404c5415c2860547fac4bffc38136cd` |
| `package-lock.json` | `d05e3f85ad248baf397bd5cffd3d2180bec72688ea8dfe570e39113f9197f8a3` |
| `cordis.patch.yml` | `9652611172e07f43e385db53d1da7faa2b62140431e4753a2bd6e35391d913bf` |
| `sources.lock.json` | `632e157a70f92397e2125ad74e8f74eb78fdaa5e247b5f5bfb7bb7f9119a781a` |
| `client/client.js` | `122d449f8084de92b4d057dbb5607a84c7f180429d89c96326506ed096996f35` |
| `schema/board.schema.json` | `68928face5a9dfff61b42524094193ac00914621fbeaa62392eea6e22c5354ce` |
| `index.js` | `986d9503998a42738d5c69cd3681c96fbc09ba960d36710eeb874945381a19ac` |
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
