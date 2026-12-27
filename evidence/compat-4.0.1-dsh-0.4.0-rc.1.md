# 4.0.1 · DSH 0.4.0-rc.1 适配证据

> 结论：**验证通过，业务代码零改动；GitHub Release v4.0.1 与 npm 4.0.1 均已发布**。版本 `4.0.0 → 4.0.1`（DEC-035 / DEC-036 / DEC-037 / DEC-038），只在 `main` 维护；npm 4.0.1 由正式 Release 触发 GitHub Actions OIDC 自动发布。发布回读见 [release-4.0.1.md](release-4.0.1.md)、[release-4.0.1.json](release-4.0.1.json) 与 [npm-publication-4.0.1.md](npm-publication-4.0.1.md)。

## 1. 环境与版本声明

| 项 | 实测/结果 |
| :--- | :--- |
| 运行中的 DSH | `0.4.0-rc.1`（`dsh --version` 与安装包 manifest 一致） |
| Node / npm | `24.22.3` / `11.19.1` |
| `engines.dsh` 之前 | `>=0.2.3-alpha.3 <0.4.0-0` |
| `engines.dsh` 之后 | `>=0.2.3-alpha.3`（只设最低版本，不设最大适配版本） |
| 已校验运行时 | `0.4.0-rc.1`（Node `24.22.3`） |

## 2. 升级指南核对（v0.3.0-rc.4 → v0.4.0-rc.1）

逐项阅读本机 DSH `0.4.0-rc.1` 内置 `docs/upgrade-guide` 的 `v0.3.0-rc.4`、`v0.4.0-alpha.1`、`v0.4.0-alpha.2`、`v0.4.0-alpha.3` 四节并对照插件使用面。命中的相关项与结论：

- **workspace-environment / workspace-client-environments**：底层 `dsh-workspace` 移除 `Workspace.path`/`status()`，但指南明确线上 `WorkspaceView.path` 名称不变并指向默认环境主目录。插件客户端只读取 `WorkspaceView.path` 与 `sessionIds`，不消费 `workspace/follow`，不直接访问 `workspaceRegistry`，无需改动。
- **tool-registry-selector**（rc.4）：插件 preset 未引用已移除的 `@deepseek-ai/dsh-agent-tool-presentation`。
- **cordis-event-options / cordis-associate-colon**：插件 `ctx.on()` 未使用布尔第三参；未使用 `remote.*` / `connection.authentication` / `uiSession.*` 服务键。
- **compaction / subagent-results / agent-loop-create / session-search / 其它条目**：插件未使用对应被改接口（不调用 `ctx.agentLoop.create`、不声明 `outputSchema`、不消费 `session/search` 等）。

## 3. 源码与运行面核对

- preset 引用的宿主包均可从已安装 DSH 解析；`@deepseek-ai/dsh-plugin-manager/tools` 与 `@deepseek-ai/dsh-plugin-market/tools` 包存在。
- 客户端槽位 `main`、`sidebar.panellist`（`dsh-client-ui-sidebar`）、`plugins.detail.badge`（`dsh-client-ui-plugin-manager`）、`conversation.input.left`（`dsh-client-ui-conversation`）仍声明。
- 宿主插件使用的 `ctx.tools.register` / `restrict`、`tools/pre-execute`、`agent/pre-step`、`agent/disposed`、`webServer.register`、`profileContext`、可选 Agency 服务契约保持。
- `startSession` 仍为 void 语义；四个槽位统一走 `slots.inject`。

## 4. 自动化与真实宿主验证

执行日期 2026-12-27，发布提交 `6d4a0e9`（tag `v4.0.1`）的同一工作树（DEC-035 / DEC-036 / DEC-037 / DEC-038；版本 4.0.1）。

| 命令 / 检查 | 结果 |
| :--- | :--- |
| `dsh --version` / `node --version` / `npm --version` | `0.4.0-rc.1` / `v24.22.3` / `11.19.1` |
| `node scripts/verify.mjs --json` | **exit 0**；7 步全过：validate / sources / lock / patch / test **380/380**（fail 0）/ test:source **2/2**（fail 0）/ pack **227 files**（`yitian951012-dsh-project-dev-flow-4.0.1.tgz`） |
| `node scripts/smoke-profile.mjs`（修判据前） | **exit 1**：唯一失败为旧断言「三簇在 base-only 探针 profile 里由根行提供」；其余 11 项通过（安装、bundle 依赖、dump-config、preset 装配、模式名、tool-schedule disabled、3 条本包未声明、卸载、卸载后预设消失） |
| `node scripts/smoke-profile.mjs`（DEC-036 修判据后） | **exit 0**：**11 项断言全过**；宿主组合观察 `tool-subagent-fork=1 / workflow-ptc=0 / tool-workflow=0`；临时 DSH_HOME 已清理 |
| 本机 DSH 0.4.0-rc.1 安装包核对 | `@deepseek-ai` 394 个包中无名称含 workflow 的包；`dsh-base/cordis.patch.yml` 仍含 `tool-subagent-fork`，不含 `workflow-ptc` / `tool-workflow`；`dsh-web-app/cordis.patch.yml` 只禁 `tool-subagent-fork`；与隔离 dump 一致 |
| desktop profile 读回 | `package.json` 依赖本仓库目录链接；链接包 `package.json` 读回 `version=4.0.1`、`engines.dsh=>=0.2.3-alpha.3`；`dsh --profile desktop --dump-config` **exit 1**（`profile "desktop" is managed exclusively by the Electron application`），不计为通过 |
| desktop 只读 HTTP 探测 | `GET /project-board/health` → **401**；`GET /project-board/advisor` → **401**；`GET /__dsh_route_probe_not_exists__` → **404**（前两条为已注册的受保护路由） |
| desktop 真实桌面只读 GUI（Computer Use，DEC-037） | 输入栏「打开项目开发流程入口」可打开面板：显示「本会话已启用」、五个阶段技能、阶段顾问「未启用（默认 off）…」；侧栏「项目看板」可打开「项目进度看板」：显示「项目管理 · rev 8 · 150 条记录 · 阶段 8 / 门禁 2」、已完成 104 / 未映射 36；未同步、未发送消息、未做写操作，已恢复原会话视图 |

### 4.1 烟测判据修正（DEC-036）

- 旧断言（`smoke-profile.mjs` 原第 10 项）描述的是**宿主 base-only 组合**（旧版 dsh-base 提供 `tool-subagent-fork` / `workflow-ptc` / `tool-workflow` 根行），不是插件契约。
- 0.4.0-rc.1 的实际组合：只保留 `tool-subagent-fork` 根行；`workflow-ptc` 与 `tool-workflow` 已不在安装包中。`preset-budget.js` 仍为 `restrict({ deny: ['subagent_fork','workflow'] })`，运行代码未改；对仍存在的 `subagent_fork` 保持预算声明，对已不存在的工具无需预算。
- 修正后仍守住的插件断言：三条「本包未声明不生效的关闭」；安装 / 依赖记录 / dump-config / preset 装配 / 模式名 / tool-schedule disabled / 卸载 / 卸载后 preset 消失。
- 未在本轮真实会话中实测活体工具面（预算在运行中工具清单的实际生效情况）；由现有单测与配置组合核对覆盖。

### 4.2 desktop profile 真实桌面只读复核（DEC-037）

- **环境**：当前运行中的 DSH 桌面 `0.4.0-rc.1`（`http://127.0.0.1:58708`）；desktop profile 的 `@yitian951012/dsh-project-dev-flow` 依赖指向本仓库目录，链接包 `package.json` 读回 `version=4.0.1`、`engines.dsh=>=0.2.3-alpha.3`。
- **入口面板**：Computer Use 在后台窗口（不切换前台）展开输入栏的「打开项目开发流程入口」。面板显示「本会话已启用」、五个阶段技能（需求受理 / 设计定型 / 文档治理 / 验收 / 案例蒸馏），以及阶段顾问「未启用（默认 off）；可在插件配置设置 expertAdvisor.mode 为 suggest 或 auto」。没有出现读取失败或错误态。
- **项目看板**：关闭入口面板后，打开侧栏「项目看板」→「项目进度看板」，显示「项目管理 · rev 8 · 150 条记录 · 阶段 8 / 门禁 2」、已完成 104 / 未映射 36 及阶段矩阵；页面提示文档目录有新改动，但**未点击**「同步文档」或「立即同步文档」。
- **只读边界**：未发送任何消息，未点击同步、完成确认、移列、备注或其他写操作；工作区 `.dsh/project-board/board.json` 的 mtime 仍为 2026-12-24；之后切回原会话视图。本轮只证明 desktop profile 的 4.0.1 流程入口、阶段顾问默认态与项目看板在 0.4.0-rc.1 上可加载并读出数据，不证明看板写入/同步、真实模型会话或自动顾问 E2E。
- **dump-config**：`dsh --profile desktop --dump-config` 被 Electron 独占管理拒绝（exit 1）；该命令不计为通过，也不使用上述 GUI/路由结果替代隔离 profile 的 dump 断言。

### 4.3 未计入通过的检查 / 未执行项

- 未在 0.4.0-rc.1 上重跑真实模型会话、自动顾问 E2E，或看板同步/完成确认等写操作；4.0.0 的历史 rc.4 真机证据保留，不冒充本轮结果。
- 未在本轮真实会话中实测活体工具面（工具预算在运行中工具清单的实际生效情况）；由现有单测与配置组合核对覆盖。

### 4.4 未来 DSH 版本的已验证状态策略（DEC-037）

- `engines.dsh` 继续只设最低下界 `>=0.2.3-alpha.3`，不设最大适配版本；高于下界的版本可以按范围安装，但**不自动等于已验证**。
- 维护者只有在目标 DSH 上实际完成轻量烟测（`dsh --version`、`node scripts/verify.mjs --json` exit 0、`node scripts/smoke-profile.mjs` exit 0；涉及桌面 GUI/客户端槽位时再补只读桌面检查并留证），才更新 `compatibility.json` 的 `verifiedRuntime` 与对应 `evidence/compat-*`；未通过则不更新已验证状态并如实记录。操作细节见 `AUTHORING.md` §10.2.1。
- 若未来要收紧上界或抬高下界，必须先登记决策；不能把下界放行写成逐版实测通过。

## 5. 未验证与边界

- 本轮已完成 `0.4.0-rc.1` desktop profile 的只读 GUI 复核（流程面板 + 项目看板，见 §4.2）；**未重跑**真实模型会话、自动顾问 E2E 与看板同步/完成确认等写操作。4.0.0 阶段顾问代码未改，历史 rc.4 真机证据保留。
- `engines.dsh` 只保留下界；未来版本按准入处理，不自动视为已验证，需按 `AUTHORING.md` §10.2.1 每版轻量烟测后才更新 `verifiedRuntime`（DEC-037）。若 DSH 底层完全重构，需要重新评估。
- 4.0.1 已发布到 GitHub Release v4.0.1（Latest），npm 4.0.1 已由 GitHub Actions OIDC 自动发布（latest）；回读见 [release-4.0.1.md](release-4.0.1.md) 与 [npm-publication-4.0.1.md](npm-publication-4.0.1.md)。
- `dsh --profile desktop --dump-config` 因 Electron 独占管理而拒绝（exit 1）；运行中 desktop profile 仅确认本地链接包元数据为 4.0.1，并完成上述只读 GUI 与 HTTP 路由检查，不做运行中 config dump 或真实模型通过声明。
