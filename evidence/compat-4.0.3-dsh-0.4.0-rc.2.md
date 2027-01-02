# 4.0.3 · DSH 0.4.0-rc.2 兼容核对与 0.4.1-alpha.2 预检

> 日期：2027-01-02。决策：DEC-046（按 AUTHORING §10.2.1 / DEC-037 的每版轻量烟测策略）与 DEC-047（4.0.3 正式发布授权）。被测代码基线：`main @ 9331a42`（4.0.3）；**本轮运行时代码零改动**，仅更新兼容声明、契约测试、文档与证据。**4.0.3 正式发布到 GitHub Release v4.0.3；npm 由正式 Release 触发 GitHub Actions OIDC 自动发布（发布回读见 release-4.0.3.* / npm-publication-4.0.3.md）。**

## 1. 环境与版本

| 项 | 实测 / 结果 |
| :--- | :--- |
| 本机 DSH 桌面运行时 | `0.4.0-rc.2`（`@deepseek-ai/dsh-desktop` 与 `@deepseek-ai/dsh-desktop-runtime` 包版本、`desktop-runtime.json` 均为 0.4.0-rc.2；hostProtocolVersion 5） |
| 本机 DSH CLI | `dsh --version` → `0.4.0-rc.2`（exit 0） |
| npm dist-tags（核对时） | `@deepseek-ai/dsh`：`latest=0.4.0-rc.2`、`next=0.4.0-rc.2`、`alpha=0.4.1-alpha.2` |
| Node | `24.22.3` |
| 插件版本 | `4.0.3`（正式发布）；`engines.dsh >=0.2.3-alpha.3` 不变 |
| 公开已发布版本 | 仍为 `4.0.1`（本次不改发布状态） |

## 2. 0.4.0-rc.2 升级指南核对

本机安装包内置 `docs/upgrade-guide` 相比 0.4.0-rc.1 新增一节：

- **`v0.4.0-rc.2/new-text-file-permissions`（New text files default to `0644`）**：POSIX 下 `write`、`apply_patch`（Add File）以及通过 `ctx.fs.writeText` 新建文件由 `0600` 改为请求 `0644`（受宿主 umask 限制），替换已有文件保留原权限位；需要仅所有者可读时由启动者设 `umask 077` 或把敏感文件放进 `700` 私有目录。
- **对本插件的影响：无。** 插件不使用宿主 `ctx.fs.writeText`/`writeBytes`；运行时文件写入全部使用 Node `fs`（`writeFileSync`/`renameSync` 等），客户端复制按钮使用浏览器 `navigator.clipboard.writeText`（与宿主文件权限无关）；且当前桌面运行在 Windows。无需为该项改代码或改用户文档的启动方式。
- 官方 0.4.0-rc.2 另外修复了部分已结束/手动停止轮次不显示分叉按钮的 UI 问题，不涉及插件槽位或 API。

## 3. 自动化与真实桌面验证（DSH 0.4.0-rc.2）

| 命令 / 检查 | 结果 |
| :--- | :--- |
| `node scripts/verify.mjs --json` | **exit 0**，`dshVersion: 0.4.0-rc.2`；validate / sources（39/39）/ lock / patch 通过；单测 **437/437**；来源集成 **2/2**；pack **254 files**（`yitian951012-dsh-project-dev-flow-4.0.3.tgz`） |
| `node scripts/smoke-profile.mjs` | **exit 0**；隔离 profile 11 项断言全过：安装 bundle、记录依赖、dump-config、preset 装配、模式名可见、tool-schedule disabled、3 条未声明不生效关闭、卸载、卸载后 preset 消失；base-only 观察 `tool-subagent-fork=1 / workflow-ptc=0 / tool-workflow=0` |
| 真实桌面只读 GUI（Computer Use，DSH 0.4.0-rc.2） | 输入栏「打开项目开发流程入口」→ 面板「项目开发流程面板」：`本会话已启用`、五个阶段技能（需求受理 / 设计定型 / 文档治理 / 验收「仅手动」/ 案例蒸馏「仅手动」）、阶段顾问 `未启用（默认 off）；可在插件配置设置 expertAdvisor.mode 为 suggest 或 auto`；关闭面板恢复会话视图。截图：`evidence/compat-4.0.3-dsh-0.4.0-rc.2/composer-flow-panel.jpg` |
| 项目看板 + DEC-045（同一 DSH 0.4.0-rc.2 桌面） | 见 `evidence/live-4.0.3-dsh-0.4.0-rc.2.md`：项目管理看板、皮套人 rev66/101 看板、风险/工作流视图、OPEN-13/G-01/T-02 详情抽屉与原文上下文均正常；未点击同步/调整/保存，皮套人 `board.json` mtime 保持 `2026-12-29 13:21:49` |
| 只读边界 | 本轮未发送消息、未触发同步/写操作；面板已收起，会话视图恢复 |

## 4. 上游预发布 0.4.1-alpha.2 预检（不计入 verifiedRuntime）

- 来源：npm `@deepseek-ai/dsh@0.4.1-alpha.2` tarball（`alpha` dist-tag；发布 2027-01-01），解包到 `%TEMP%` 只读检查 `docs/upgrade-guide`；未安装到用户环境/未触碰用户 profile。
- 升级指南条目（`v0.4.1-alpha.1` + `v0.4.1-alpha.2`）：Cordis class/function dispatch（函数插件按 effect 调用）、`ctx.on` 返回 `Disposable<void>`（类型变化）、`ctx.get(name)` 去 `strict` 参数、`fiber.setInject()`、`agentPresets.select` 替代 `recompose`、`writeText/writeBytes` 必填 `FsWriteOptions`、`session-modes`（默认 `ptc`、移除内置创造模式）、`cua-preset-tools`（自定义预设需显式 `tool-cua` 行）、`local-shell-providers`、`cordis-symbol-hosts` 等。
- 与本插件使用面核对（`git grep`）：插件**未使用** `ctx.get` 第二参、`agentPresets.recompose`、`ctx.plugin`、`ctx.use`、`ctx.fs.writeText`/`writeBytes`、`ctx.agentLoop.create`、`isBailed`/`isConstructor`/`CordisError`；`index.js` / `preset-budget.js` 的 `apply(ctx, config)` 不使用 `this` 且返回合法 effect/undefined；所有 `ctx.on` disposer 只被调用、不读取布尔返回值。
- **隔离实测**：把 `@deepseek-ai/dsh@0.4.1-alpha.2` 与 `pnpm@11.28.5` 安装到 `%TEMP%`（不改全局/用户 profile），以其 CLI 运行 `node scripts/smoke-profile.mjs`（临时 `DSH_HOME`、一次 profile）：**exit 0**，11 项断言全过。首次运行因环境 PATH 缺少 `pnpm` 在安装步骤失败（exit 1，非插件缺陷）；补入临时 pnpm 后通过。
- **已知行为差异（未在本批改动）**：`v0.4.1-alpha.1` 起自定义 Agent 预设需在 `config.plugins` 显式声明 `@deepseek-ai/dsh-tool-cua` 才获得原生 CUA 工具；本插件预设当前未声明，且 `@deepseek-ai/dsh-tool-cua` 在 0.4.0-rc.2 安装包中不存在，因此**本批不向 `cordis.patch.yml` 无条件添加**（否则会破坏当前 rc.2 装配）。待 0.4.1 进入 `latest`/用户要求支持 alpha 时，另立决策加入并按当时宿主做隔离/真机验证。另：0.4.1-alpha.1 的 `session-modes` 默认改为 `ptc`，本插件自定义预设未受 smoke 影响；未在 alpha 上做真实桌面 GUI/真实会话验证。

## 5. 结论与未验证项

- **0.4.0-rc.2（当前安装 / npm latest）：无需适配代码**；仅把 `compatibility.json` 的 `verifiedRuntime` 从 0.4.0-rc.1 推进到 **0.4.0-rc.2**，证据指向本文件与同名 JSON（AUTHORING §10.2.1）。`engines.dsh` 仍只设下界 `>=0.2.3-alpha.3`。
- **0.4.1-alpha.2（预发布通道）：隔离 profile 烟测通过，未发现阻断性 API 破坏；不写入 `verifiedRuntime`，不宣称桌面 GUI 已验证。** 原生 CUA 需在 0.4.1+ 单独加 `tool-cua` 行（见 §4）。
- 未验证：真实模型会话/自动顾问 E2E、看板同步/完成确认写操作、0.4.1-alpha.2 真实桌面 GUI。4.0.3 已按 DEC-047 正式发布（GitHub Release v4.0.3；npm 自动发布回读见 `evidence/release-4.0.3.*` 与 `evidence/npm-publication-4.0.3.md`）。
