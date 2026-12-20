# 兼容与实现证据：4.0.0 / 阶段顾问大更新（本地候选，未发布）

> 日期：2026-12-20（Asia/Shanghai）。依据 DEC-028（覆盖 DEC-020 的 3.x 限制）与用户 goal「完成自动召唤、自动专家团、事件驱动阶段追踪/stage:auto、客户端推荐面板、自定义专家团；专家团的真实 ID/字段修正等剩余功能，该版本为大更新，版本号更新至4.0.0，如果在测试阶段遇到真实性校验，则使用computer use完成该项任务」。**当前为本地候选，未推送、未建 tag/Release、未 npm 发布**。机器可读副本：[compat-4.0.0-dsh-0.3.0-rc.4.json](compat-4.0.0-dsh-0.3.0-rc.4.json)。

## 1. 已交付范围

| 能力 | 实现要点 | 主要位置 |
| :--- | :--- | :--- |
| 三模式顾问 | `expertAdvisor.mode: off(默认)|suggest|auto`；off 不注册/不注入；非法值失败关闭；`suggest` 只建议，用户确认后 `project_experts({confirm:true})` 执行一次；`auto` 由宿主自动执行 | `scripts/expert-advisor.mjs`、`index.js`、`skills/*/SKILL.md` |
| 自动召唤单专家 | `auto` 下 `project_experts` 通过 `ctx.tools.get('summon_expert', agent)` 调用既有工具；组织≤2800字简报（阶段/任务摘要/角色/非证据要求）；返回 `decision:'invoked'` + `consultation{kind:'expert',expert,slug,status,answer?}`；不指定 provider/model | `scripts/expert-advisor.mjs` |
| 自动专家团（真实 ID/字段） | 真实 `team-product`（intake）与 `team-technical`（design、acceptance）；校验 `enabledTeams`、`enabledExperts`、名册启用/无冲突、`members[].expertSlug` 2–8 唯一；通过既有 `summon_experts` 按成员 `duty`/`instructions` 组任务并行执行；`consultation{kind:'team',id,name,members:[{expertSlug,callableName,duty,ok,answer?,error?}]}`；不重写团队引擎、不依赖原生团队仅启动回执 | 同上；真实字段从 Agency `lib/src-*.js` 核对 |
| 预算/超时/失败 | `includeTeams` 默认 true；`maxExpertsPerSession` 默认8（团队按实际成员数计）、`maxTeamsPerSession` 默认2、`timeoutMs` 默认180000；auto 每会话每阶段只自动咨询一次（`force:true` 可显式再问但仍受预算）；团队预算不足回退单专家；`budget-exhausted`/`agency-tools-unavailable`/`agent-required`；`consultation.status=ok|partial|error|timeout|aborted`，不自动重试；通过派生 AbortSignal 取消 | `scripts/expert-advisor.mjs` |
| 事件驱动阶段追踪 / `stage:"auto"` | `createStageTracker()`；`tools/pre-execute` 读取 `skill` 工具 `arguments.name`，`agent/pre-step` 读取 `source.kind='skill-invocation'` 消息；映射 `project-intake→intake`、`project-dev-flow→design`、`project-docs→docs`、`project-acceptance→acceptance`、`project-case-distill→retro`；按根会话隔离，子代理不记录，`agent/disposed` 清理；无阶段 `no-stage` 不猜不召唤 | `scripts/expert-advisor.mjs`、`index.js`、`tests/expert-advisor.test.mjs` |
| 客户端推荐面板 | 流程输入框面板新增「阶段顾问」区块（有 sessionId 的流程会话）：打开/刷新 GET `/project-board/advisor?sessionId=…`；展示模式、追踪阶段、推荐专家团（名称/成员数）或单专家与理由；「插入顾问请求」仅向草稿末尾插入文本（`insertText` with draftRev CAS），不 submit/setDraft、不调用专家；off/no-stage/error/非流程会话安全降级；GET only，POST 405；HTTP 路由 `auth:'required'` | `client/client.js`、`index.js`、`tests/composer-entry.test.mjs` |
| 自定义专家团 | `expertAdvisor.customTeams` 校验 2–8 唯一成员、真实 `expertSlug`/`duty`/`instructions`、非空合法 `stages`、名称/描述/目标/交付要求、可选 `id:team-project-*`；非法条目 warning 并忽略；`enabled:false` 禁用；`stageTeams` 覆盖阶段→团；支持已启用 Agency 自定义团 `team-custom-*`；不写 Agency 设置 | `scripts/expert-advisor.mjs`、`tests/expert-advisor.test.mjs`、README/DETAIL |
| 权限/安全守卫 | 保留委托调用者 `caller-not-root`、8 个 Agency 工具 deny、`project_board` 写 `403 forbidden_delegated`；不回显 task/异常原文/路径/完整名册；每次 `ctx.get` 重读不缓存；不调用 Agency 写方法 | `scripts/expert-advisor.mjs`、`index.js` |

## 2. 真实 Agency 1.6.0 契约核对

已安装 `@michengai/dsh-agency-agents@1.6.0`（`assets/agency-agents-zh` 共 **331** 份中文 persona）。修正并采用真实契约：

- 内置团稳定 ID 为 **`team-product`**、**`team-technical`**（`define()` 自动加 `team-` 前缀），不再是 `product`/`technical`。
- 团队成员字段为 **`expertSlug`**（另 `duty`、`instructions`），最多 8 人、最少 2 人；团队快照字段 `teams` / `enabledTeams` / `enabledExperts` / `revision`。
- 单专家工具任务长度默认 3000 字符；团队工具内部 `TEAM_TASK_MAX_CHARS = 2e4`；本实现仍把单专家/成员任务限制在约 2800 字符的简报内。
- `EXPERT_TOOL_DENY` 仅含 `summon_expert`/`summon_experts`/`list_experts`/`list_expert_teams`/`get_expert_team`/`summon_expert_team` 六项；通用 `subagent` 委托、专家继承的文件/shell 权限仍未全局拦截，是本候选的**残余权限风险**，不能把顾问称为完整沙箱。
- 11 个阶段映射单专家 slug 在真实目录中全部存在（产品经理（PM）、软件架构师、技术文档工程师、现实检验者、工作流优化师、代码库入职引导工程师、数据库优化师、DevOps 自动化师、前端开发者、后端架构师、代码审查员）。

## 3. 自动化验证与边界

- 新增/更新单测：`tests/expert-advisor.test.mjs` **22** 条（配置/自定义团校验、真实团 ID/字段 readiness 及降级、事件阶段追踪、suggest/auto 单专家、auto 专家团、confirm 执行、部分失败/全部失败/抛错/超时/取消、预算、工具缺失、无 agent、无阶段、preview/HTTP GET/POST405、apply 注册/卸载/事件/权限守卫）；`tests/composer-entry.test.mjs` 新增 **3** 条客户端面板测试（只读 GET 展示、插入草稿不发送、off/no-stage/error/非流程会话降级）。
- 全量 `node scripts/verify.mjs --json`（工作树候选）：**exit 0**，`dshVersion=0.3.0-rc.4`、`node=v24.22.3`；validate / sources(39) / lock / patch / test **379/379**（fail 0）/ test:source **2/2** / pack **211 files** 全过。
- `tests/expert-advisor.test.mjs` + `tests/composer-entry.test.mjs` 连续运行 5 次：**0 失败**。
- 隔离 profile 烟测（一次性副本 + 临时 `DSH_HOME` + 真实 rc.4 CLI）：**exit 0，12 项通过**；副本与临时环境已清理。
- 真实 rc.4 CLI 组合探针（临时 `DSH_HOME`，Round 2）：`dsh plugin --profile p add <本地4.0.0>` 与 `add @michengai/dsh-agency-agents@1.6.0` 均 exit 0；profile overlay 写入 `expertAdvisor.mode=auto / includeTeams=true / maxExpertsPerSession=4 / maxTeamsPerSession=1 / timeoutMs=5000 / stageTeams.acceptance=team-technical / customTeams[id=team-project-release + expertSlug...]` 后 `dsh --profile p --dump-config` **exit 0**（551 行），回显 `project-dev-flow-board`、`agency-agents` 及全部 expertAdvisor 配置字段/团队成员；临时 home 已清理。此探针只证明真实 CLI 的 profile 组合与配置透传，不证明工具执行、`ctx.get` 活体调用或 GUI。
- **未验证/不能宣称**：真实模型会话中 auto 咨询的触发准确率、成本/延迟与质量；真实 `ctx.get` 活体组合 profile（仅单测夹具 + 真实目录/源码静态核对）；原生 Agent Team 模式；专家继承通用权限的完整沙箱。
- **Computer Use 真实性校验（Round 4 部分观察，未完成，不计通过）**：
  - Rounds 1–3：`cua.getCapabilities()` 返回 `sessionLocked: true`、`permissions.accessibility: false / screenRecording: false`，`listApps()` 抛出 `SESSION_LOCKED`；按技能要求停止 UI 操作，属于环境锁定不是产品失败。
  - Round 4 解锁窗口内：`sessionLocked:false`、权限可用；在真实运行中的 DSH 桌面点击输入框工具行流程图标，**新版客户端面板确实渲染出「阶段顾问」新区块**，但当时显示「无法读取阶段顾问状态（不影响流程）」错误态（截图：[ui-01-advisor-panel-offline-error.webp](live-4.0.0-dsh-0.3.0-rc.4/ui-01-advisor-panel-offline-error.webp)）。没有发送任何消息、没有调用专家、没有改动用户配置。
  - 同机 HTTP 只读探测运行中的桌面服务：`GET /project-board/advisor` → **404**，而 `GET /project-board/health` → **401**（旧路由存在、需鉴权）。说明当时 DSH 桌面进程里的 **host 插件仍是旧版预 4.0 代码**（没有 advisor 路由），而客户端 bundle 已显示新版；需要重载/重启 host 插件后，面板的只读 GET 才能返回数据。随后再次点击/截图返回 `SESSION_LOCKED`，已停止 UI 操作。
  - Round 4 当时的结论是 host 未重载、端到端验证未完成；该错误态不当作功能通过。历史 3.9.1 真机证据只适用于 3.9.1。
- **Round 6 复测（DSH 桌面重启/重载 host 后，成功部分 GUI 验收）**：
  - 新 DSH 桌面进程于 17:07 启动，GUI URL 更新为 `http://127.0.0.1:64605`，仓库仍为 HEAD `33d4676`（4.0.0 本地候选）。
  - `cua.getCapabilities()`：`sessionLocked:false`，`accessibility:true`、`screenRecording:true`。
  - 对运行中桌面服务探测：`GET /project-board/advisor` → **401**、`GET /project-board/health` → **401**，说明新 host 已加载 4.0.0 的 advisor 路由并与其他受保护路由一样要求鉴权。
  - Computer Use 在真实 DSH 桌面点击输入框工具行的流程图标：4.0 客户端流程面板正常打开，出现「阶段顾问」区块，显示默认关闭文案「未启用（默认 off）；可在插件配置设置 expertAdvisor.mode 为 suggest 或 auto」，**不再显示读取失败错误**；这证明客户端经鉴权 GET `/project-board/advisor` 成功取得 mode=off 响应并完成渲染。截图：[ui-02-advisor-panel-default-off.webp](live-4.0.0-dsh-0.3.0-rc.4/ui-02-advisor-panel-default-off.webp)。
  - 随后再次点击流程图标关闭面板，恢复原会话视图；全程未发送消息、未调用专家、未改动用户/Agency 配置或文件。
  - **验收范围边界**：真实桌面 GUI 已验证“新版客户端+重载后 host 路由+默认 off 面板渲染与关闭”这一端到端只读状态；用户桌面 profile 仍为默认 `mode:off`，因此**未在真实桌面中启用 suggest/auto 去实测候选列表、插入顾问请求草稿、自动召唤/自动团队**。这些交互与执行路径由自动化单测（advisor 22 条 + composer 3 条）+ 真实 rc.4 CLI 配置组合探针（mode=auto/customTeams/stageTeams dump-config 通过）覆盖；真实模型咨询的质量/成本/延迟仍未测量，不宣称实测通过。
## 5. 真实桌面 E2E 复测（用户要求“真实验证”，Computer Use 实际操作）

> 以下均为真实 DSH 桌面 + 真实模型 + 真实 Agency 1.6.0 会话；临时 profile 配置已按备份恢复（SHA-256 `81B99CBE1C315F48DBA03440DF16358752B2FFCBAF47D0C52D37025FC3C3A2B0` 一致）。脱敏的会话日志节选与子会话状态见 [real-e2e-observation.json](live-4.0.0-dsh-0.3.0-rc.4/real-e2e-observation.json)。

### 5.1 suggest 模式：通过（真实模型 + 真实 GUI）

- **环境**：备份桌面 profile 后临时写入 `expertAdvisor: {mode: suggest, includeTeams: true, maxExpertsPerSession: 4, maxTeamsPerSession: 1, timeoutMs: 120000}`；DSH 热重载后出现 4.0 `project_experts` guidance。用 Computer Use 新建流程会话（项目开发流程模式）并发送真实输入：`/project-intake 请评审给计算器增加历史记录功能的最小需求范围与验收标准，不要修改任何文件或看板；只输出顾问建议。`
- **真实调用**：会话 `session-9cfcbbdf-f4b4-4d90-981b-368ca41a76a6` 日志共 48 次工具调用，其中专家相关只有 `project_experts` 一次（seq 27，参数 `stage:"intake"` + task 摘要）；结果（seq 28）为 `mode:"suggest"`、`stage:"intake"`、`stageSource:"tracked:expert-tool"`、`decision:"suggest"`、`availability:"ready"`：
  - `team-product`（产品方案评审团，source agency，tool summon_experts，memberCount 3）：`product-manager` 产品经理（需求价值与优先级）、`design-ux-researcher` UX 研究员（用户需求与体验障碍）、`engineering-software-architect` 软件架构师（实现成本与技术约束）；
  - 备选单专家 `product-manager` 产品经理；
  - 无 `summon_expert` / `summon_experts` / `summon_expert_team` 调用（真实日志核对）。
  - 模型最终明确写“工具本次只返回推荐，未实际召唤……只有你明确确认后才会调用”，并要求用户确认。证明确实读取了真实已安装 Agency 的 catalog/teams 快照，真实 team ID/成员字段/本地化名称可用。
- **真实 GUI**：Computer Use 打开流程面板，实时显示「阶段顾问 / 只建议：确认后才咨询 / 需求受理 / 专家团 · 产品方案评审团（3 位成员）/ 专家 · 产品经理」及理由，按钮「插入顾问请求」「刷新」；截图 [real-e2e-01-advisor-panel-suggest.webp](live-4.0.0-dsh-0.3.0-rc.4/real-e2e-01-advisor-panel-suggest.webp)。点击「插入顾问请求」后：草稿末尾出现请求文本，底部显示「已插入顾问请求（未发送）」，右上仍为停止按钮、没有新消息产生；截图 [real-e2e-02-insert-draft-not-sent.webp](live-4.0.0-dsh-0.3.0-rc.4/real-e2e-02-insert-draft-not-sent.webp)。点击输入框后 Ctrl+Z 清空草稿，输入框恢复占位文案，会话仍停在原回答（未发送、未新增工具调用）；截图 [real-e2e-03-draft-cleared-and-response.webp](live-4.0.0-dsh-0.3.0-rc.4/real-e2e-03-draft-cleared-and-response.webp)。

### 5.2 suggest 确认 → 真实 expert team 调用：真实触发但超时，发现并修复分类缺陷

- 在同一真实会话发送明确确认：“确认。请实际咨询产品方案评审团，给出针对最小需求范围和验收标准的三位专家意见；仍然不要修改任何文件或看板。”截图 [real-e2e-04-confirm-sent.webp](live-4.0.0-dsh-0.3.0-rc.4/real-e2e-04-confirm-sent.webp)。
- 真实日志 seq 193：模型调用 `project_experts({confirm:true, stage:"intake", task:"…"})`。插件通过宿主工具实际调用了 Agency `summon_experts`，DSH 为该次团队咨询启动 3 个真实专家子会话：`c078bd04…` Product Manager、`a2e7d047…` UX Researcher、`fec43138…` Software Architect；它们分别执行了真实的 skill/文件读取/工具步骤（各自 38/54/36 条事件）。
- 本次临时配置 `timeoutMs=120000`（2 分钟）到期时，3 个子会话的 `turn/end` 均为 `aborted/parent`；它们当时仍在执行分析，未返回最终答案。**覆盖 0/3，未取得任何专家意见**；主会话模型如实报告咨询失败，没有伪造或代替专家意见。
- **真实缺陷发现**：Agency `summon_experts` 在成员层捕获 AbortError 并以普通 `ok:false` 结果正常 resolve；修复前插件 `runWithTimeout` 只看 promise 是否 reject，于是把超时误判为 `consultation.status:"error"`，成员统一 `expert-failed`。已在 `scripts/expert-advisor.mjs` 修复：计时器触发或父 signal 取消时，即便底层 promise 正常 resolve 也分别归类为 `timeout` / `aborted`；成员错误保留真实类别（不泄露原始异常），单专家/形状异常也不得误报 ok；`tests/expert-advisor.test.mjs` 增加“swallowed abort”回归用例并通过。**此修复后的真实团队重测尚未完成**：运行中的 DSH 桌面 host 仍加载旧模块（且临时 profile 已恢复、随后模型出现 429 重试），需重启 host 后用更大 `timeoutMs`（如 600000）复测；不宣称真实团队回答已取得。`auto` 模式的真实模型桌面运行同样未完成（仅自动化 + 真实 Agency catalog/team 候选已实测）。
- **结论**：真实 suggest 生成/确认门槛/不召唤/面板候选/插入草稿不发送与 Ctrl+Z 清空已通过；真实 Agency `summon_experts` 调用与 3 个真实子代理启动已发生，但因 120 秒超时未完成；找到并修复了状态分类缺陷，真实完成答案的上限验证待后续更长超时重测。

### 5.3 早前被阻塞的真实验证尝试（2026-12-20 17:29–17:50）
  - 计划：备份桌面 profile → 临时设 `suggest`（includeTeams/budgets/timeout）→ 用真实模型会话走 `/project-intake` 验证 suggest 候选/确认、客户端面板数据与插入草稿；再设 `auto` 验证真实自动单专家/自动产品团；最后恢复 profile。
  - 实际：先备份 `desktop/cordis.patch.yml`（SHA-256 `81B99CBE…`），写入 `expertAdvisor.mode=suggest`；DSH 热重载出现 4.0 guidance 注入，但随即 `cua.getCapabilities()` 返回 `sessionLocked:true`，无法创建/操作测试会话或取得候选面板/自动召唤 GUI 证据；已立即恢复 profile 并核对 SHA-256 一致（`advisor-config` 为 null，配置已还原；退场 guidance 也回读为失效）。
  - 尝试用真实 headless 临时 profile 复用桌面模型设置做无 GUI 真实工具调用：复制 `llm-pi-ai`/`agent-default-model` 配置（无内联凭据打印），`dsh --profile advisorlive --json` 在模型启动前因 `MISSING_CREDENTIAL`（provider route `tokenrouter` 的 `TOKENROUTER_API_KEY` 未对该 profile 解析）退出；未发生工具调用，不计为通过；临时 profile `advisorlive` 已删除，桌面 profile 哈希复验未变。
  - 自动化基线复跑：`node scripts/verify.mjs --json` exit 0，379/379 tests，源集成 2/2，pack 213 files。真实模型/桌面 suggest/auto 的全部 E2E 仍待桌面解锁后完成。

## 4. 验证记录

（由本轮最终命令输出回填）
