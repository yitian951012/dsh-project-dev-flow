# CHANGELOG

## 4.0.3 — 2027-01-02（卡片详情 + 只读原文定位；DSH 0.4.0-rc.2 兼容核对；DEC-045 / DEC-046 / DEC-047，GitHub Release 发布）

**独立于已冻结的 4.0.2 候选的新批次；版本号 `4.0.3`（DEC-045 / DEC-046 / DEC-047）；正式发布到 GitHub Release v4.0.3；npm 4.0.3 由正式 GitHub Release 触发 GitHub Actions OIDC 自动发布（agent 不执行本地/手动 `npm publish`），发布回读在 Release 后写入 evidence。4.0.2 候选未单独发布，内容已并入 4.0.3。**

- **卡片详情（只读）**：每张行动/风险卡新增「详情」按钮与右侧抽屉，展示完整 ID、类型、标题、证据状态、原始队列、人工覆盖/备注与 `severity / evidence / criteria / area / cost / why / related / anchor`；缺失字段明确显示「文档未提供」，不伪造值、不显示 `undefined`。
- **只读原文定位**：新增 `GET /project-board/source`（与 `/board` 同级鉴权）：按 `project|root`、`doc`、`line`、`context`（默认 3，0..20）返回目标行上下文（UTF-8 文本、≤2MB、最多 41 行）；`doc` 必须位于目标项目 docs 根内，拒绝绝对路径、`..`、越界与 junction 逃逸；越界行按文件范围裁剪，不写盘、不回显绝对路径、不落 `board.json`。详情抽屉显示行号与目标行高亮，支持复制 `doc:line`。
- **降级与只读边界**：缺锚点/缺行号不发来源请求；404/405/501、响应非 JSON 或后端业务错误（含越界/过大/非文本）仅局部降级为「仅显示来源 anchor」，抽屉继续展示字段；Esc、关闭按钮、切换项目、刷新、导入、解绑都会清理详情并中止在途请求；全过程无写入入口、不改 `rev`/`overlay`/history。
- **DSH 0.4.0-rc.2 兼容核对（DEC-046）**：本机 DSH 桌面与 CLI 均为 `0.4.0-rc.2`（npm latest）；新增升级指南仅 `new-text-file-permissions`（POSIX 下新建文本文件默认 0644，受 umask 限制；插件不使用 `ctx.fs.writeText`，运行时零改动）。`compatibility.json` 的 `verifiedRuntime` 推进到 `0.4.0-rc.2`，证据 `evidence/compat-4.0.3-dsh-0.4.0-rc.2.{md,json}`；`engines.dsh` 仍只设下界。上游预发布 `0.4.1-alpha.2` 仅预检：升级指南未命中插件被改/移除 API，临时隔离 profile 烟测 exit 0（需环境提供 pnpm），不写入 `verifiedRuntime`、不宣称桌面已验证；其自定义预设原生 CUA 需显式 `tool-cua` 行（0.4.0-rc.2 无该包），待 0.4.1 成为目标通道时另立决策适配。
- **验证**：`node scripts/verify.mjs --json` exit 0（dshVersion `0.4.0-rc.2`；validate / sources / lock / patch / 测试 437/437 / test:source 2/2 / pack 254 files）；`node scripts/smoke-profile.mjs` exit 0（11 项断言）；新增 `tests/board-source.test.mjs`（8 项）与 `tests/client-panel.test.mjs` DEC-045 回归 2 项；真实桌面只读复验见 `evidence/live-4.0.3-dsh-0.4.0-rc.2.md`（OPEN-13/G-01/T-02 详情与原文上下文）与 `evidence/compat-4.0.3-dsh-0.4.0-rc.2.md`（流程面板「本会话已启用」、五阶段、阶段顾问默认 off）。
- **发布回读（2027-01-02）**：annotated tag `v4.0.3` → tag object `d376ce1f…` → commit `78cb938…`；GitHub Release v4.0.3（ID `507556331`，非 draft/非 prerelease/**Latest**，published `2027-01-02T11:47:17Z`），附件 `yitian951012-dsh-project-dev-flow-4.0.3.tgz` **8,579,254 bytes**、SHA-256 `e00133e6b7fe1e6d281da587750ce83bc30237df7decc8a70a2618fe081631d1`（= GitHub digest）；`Publish to npm` run `53292970950` completed/**success**；npm **4.0.3 latest**（published `2027-01-02T11:50:59.219Z`，`_npmUser=GitHub Actions <npm-oidc-no-reply@github.com>`，`gitHead=78cb938…`，integrity `sha512-LCMTkjwpwju339fCLW4cXXj1Y2+HZAZeqYZcGsoecYihxhZ42d9nvfzQ3XlIg0Tlm9IU//DD8UJlBj1IUQXoTA==`，shasum `fd0c6ff998936b7c7077099877e99d52d32b8752`，fileCount 254，attestations 2 份 npm publish + SLSA provenance）。详见 `evidence/release-4.0.3.*` 与 `evidence/npm-publication-4.0.3.md`。
- **未验证/非目标**：真实模型会话/自动顾问 E2E、皮套人真实写入/清理/重新导入、P2 置信度/多归属模型、跳编辑器/打开外部文件；发布回读见 `evidence/release-4.0.3.*` 与 `evidence/npm-publication-4.0.3.md`；皮套人 `board.json` 保持 rev66/101 条未修改。

## 4.0.2 — 2026-12-29（看板归类 P0 止血、五开放队列、工作流/风险/文档来源视图；DEC-039~044，本地候选未发布；已被 4.0.3 候选包含）

**本版在 P0 止血基础上完成五开放队列、工作流/风险/文档来源视图与文档治理；版本号 `4.0.2`（DEC-040）；本地候选，未推送、未建 tag/Release、未发布 npm。**

- **未归类可见可操作**：总览矩阵底部新增常驻「未归类 / 待归属」行（存在未完成未归类非节点项时出现），显示五列计数与卡片，卡片仍可调整/拖拽/备注/撤销（只写 overlay，遵守 `ifRev`/`opId`；节点不可移列、Agent 不可 done）；移除旧平铺「未映射」抽屉，避免同卡出现两处。
- **五开放队列（DEC-042）**：列改为待开始 / 进行中 / 待验收 / 阻塞 / 待裁决；`laneOf` 不再把 doing/verify 折叠进 todo，移列按钮增加 doing/verify；卡片显示证据状态、原始队列与人工覆盖；节点完成数（`节点已完成 X/Y`）与行动项完成数（`已完成行动项 N`）分开。`issue:hold` 归阻塞；菜单 lanes 与矩阵统一只统计非节点记录。
- **只读映射诊断**：`buildBoardDiagnostics(root)` 输出 docs 覆盖、stageMap 每键命中/目标有效性、零命中键、无效目标键、已归类/未归类数、跳过表与 warnings；`/project-board/board` 响应顶层增加 `diagnostics`（计算失败降级为空诊断，不影响 board 读取/drift），**不写入 board.json、不改 schema v1 字段**。`adapt-project` 只为有真实命中且目标存在的默认键生成 `stageMap`，对已有 manifest 的零命中键显式告警但不自动改配置。跳过表诊断对文件名去重并只展示前 5 个文件，避免多文档项目的跳过表铺满首屏。
- **后端修复（DEC-042）**：`buildBoard` 仅当 `stageMap` 目标存在于现存 stage/gate 时写入 `derived.stage`（无效目标不落盘但诊断仍报 `invalidTargetKeys`）；`adapt-project --strict` 对零命中键/无效目标键退出 1，普通模式兼容；`adapt-project` 复用 manifest 绑定与 `headerMatchesRole` 判定，避免 17 号表头变体误报缺 next；`skippedTables` 增加 `reason`（unrecognized-header / header-mismatch）；manifest 绑定角色解析 0 行时产生告警（如 04 待裁决为 bullet 时“待裁决 0”不再静默）。
- **P1 第一批（DEC-043）**：manifest 增加 `rowBy: stage|area`（默认 stage，schemaVersion 1 不变）；`/board` 响应增加只读 `view.rowBy`；前端增加「按流程节点 / 按工作流 / 风险与缺口」三个视图：按工作流按 WBS 的 `区域` 分 10 行（阶段/门禁以流程条保留），风险与缺口独立展示严重度/证据/状态，不计入行动待办；`summarizeBoard` 的 lanes 与矩阵统一为行动口径，issue 独立计入 `risks`。
- **DEC-044 本批完成项（部分完成，非全部剩余清空；后续详情/原文定位见 4.0.3 / DEC-045）**：04 待裁决 bullet 未决项解析为 `decision` 卡（仅未决、已裁/已关闭不生成）；`buildBoardDiagnostics.docs.files` 返回全部顶层 docs 的 `{path, registered, role, parsed}`；前端新增「文档来源」只读视图（47 份/5 登记/42 参考/跳过表原因）；五列窄屏 `@media` 横向滚动 + 最小列宽；搜索扩展到严重度/证据/工作流区域/验收标准。
- **评审修复（2026-12-29）**：`adapt --write --rebind` 空扫描拒绝写盘；`--strict` 识别诊断不可用并退出 1；导入无 diagnostics 时补一次 GET /board 刷新诊断；修正 CHANGELOG 4.0.2 标题/未验证项与 P1 事实矛盾。
- **验证**：工作树 `node scripts/verify.mjs --json` exit 0（validate / sources / lock / patch / 测试 427/427 / test:source 2/2 / pack 240 files）；`node scripts/smoke-profile.mjs` exit 0；详细证据见 `evidence/p0-board-classification.md`、`evidence/doc-governance.md`、`evidence/dec-042-known-issues.md`、`evidence/dec-043-p1.md`、`evidence/dec-044-remaining.md` 与 `evidence/review-fixes.md`。
- **文档治理（DEC-041）**：新增只读 `scripts/doc-lint.mjs`（默认 active ≤20 / ADR ≤4 预算、frontmatter、ADR 准入声明、索引/登记覆盖、精确重复与 canonical_for 冲突；`--strict` 将 warn 升为 error）与 `npm run doc:lint` / `doc:lint:strict`；ADR、docs-index、验证报告、项目档案模板改为默认合并/先查宿主/准入四问；四个流程技能默认写现有宿主、未批准提案进待裁决台账、不把实现切片另开 ADR；`adapt-project --write` 对已有 manifest 默认保留现有 `tables`，仅 `--rebind` 才重写绑定。未修改皮套人项目文件。
- **未验证**：真实模型会话/自动顾问 E2E、皮套人真实同步/写操作、皮套人数据清理、4.0.2 正式发布；真实桌面只读复核已覆盖看板五列、OPEN-13 待裁决卡、文档来源视图（47/5/42/101/6）、按工作流 10 行、风险 35 卡与菜单行动计数（见 `evidence/live-4.0.2-dsh-0.4.0-rc.1.md`）。

## 4.0.1 — 2026-12-27（DSH 0.4.0-rc.1 适配 + 移除最大适配版本；GitHub Release 发布）

**兼容性适配（DEC-035 / DEC-036 / DEC-037 / DEC-038；只在 `main` 维护）。** 版本 `4.0.0 → 4.0.1` 正式发布到 **GitHub Release v4.0.1**；npm 4.0.1 由正式 GitHub Release 触发 GitHub Actions OIDC 自动发布（agent 不执行本地/手动 `npm publish`），发布回读见 [release-4.0.1.md](evidence/release-4.0.1.md) 与 [npm-publication-4.0.1.md](evidence/npm-publication-4.0.1.md)。功能分支 `feature/knowledge-memory-map` 未改动。业务运行代码（`index.js`、`client/client.js`、`preset-budget.js`、`cordis.patch.yml`）未改；看板 schema 与阶段顾问行为不变。

### 变更

1. **移除最大适配版本**：`engines.dsh` 由 `>=0.2.3-alpha.3 <0.4.0-0` 改为 **`>=0.2.3-alpha.3`**，只设最低版本下界。`compatibility.json`、`README.md`、`detail/DETAIL.md`、`MIGRATION.md` 与版本契约测试同步；接受 `0.4.0-rc.1`、`0.4.0` 及更高版本（含未来 major 预发布），继续拒绝低于 `0.2.3-alpha.3` 的旧版本。已验证运行时推进到 `0.4.0-rc.1`（Node `24.22.3`）。
2. **DSH 0.4.0-rc.1 契约核对**：核对本机安装包内置升级指南 `v0.3.0-rc.4`、`v0.4.0-alpha.1/2/3` 与插件使用面：preset 引用的宿主包可解析；四个客户端槽位、`tools.register/restrict`、`tools/pre-execute`、`agent/pre-step`、`agent/disposed`、`webServer.register`、`profileContext` 与 `startSession(void)` 保持；底层 `Workspace.path/status()` 移除不影响本插件（只消费客户端 `WorkspaceView.path/sessionIds`，不消费 `workspace/follow`，不直接访问 `workspaceRegistry`）。
3. **隔离烟测判据修正（DEC-036）**：0.4.0-rc.1 安装包中已无 workflow 相关包；`dsh-base` 只保留 `tool-subagent-fork` 根行，`dsh-web-app` 只禁用该项。`scripts/smoke-profile.mjs` 把旧的「三簇都必须有 base-only 根行」检查改为**不计入通过/失败的信息性观察**；保留「本包未声明这三个关闭 id」三条断言、安装/装配/卸载回滚断言，`preset-budget.js` 运行代码不变。烟测口径为 **11 项断言 + 1 项宿主组合观察**。
4. **未来版本策略（DEC-037）**：`engines.dsh` 保持只设下界；未来 DSH 版本按范围可安装，但只有按 `AUTHORING.md` §10.2.1 在目标 DSH 上完成每版轻量烟测（`verify` + `smoke-profile`，涉及桌面 GUI/客户端槽位时补只读桌面检查）并留证后，才更新 `verifiedRuntime` 与对应证据；未通过不标为已验证。

### 验证

- `node scripts/verify.mjs --json`（DSH `0.4.0-rc.1` / Node `v24.22.3`）：**exit 0**；validate / sources / lock / patch / test **380/380** / test:source **2/2** / pack **227 files** 全部通过。
- `node scripts/smoke-profile.mjs`：**exit 0，11 项断言全过**；宿主组合观察 `tool-subagent-fork=1 / workflow-ptc=0 / tool-workflow=0`；临时 `DSH_HOME` 已清理。
- desktop profile：本地链接包读回 `4.0.1`、`engines.dsh >=0.2.3-alpha.3`；只读 HTTP 探测 `GET /project-board/health` 与 `/project-board/advisor` 均 **401**、不存在的路径 **404**。
- **真实桌面只读 GUI 复核（Computer Use，DEC-037）**：输入栏「打开项目开发流程入口」面板显示「本会话已启用」、五个阶段技能、阶段顾问「未启用（默认 off）…」；侧栏「项目看板」打开「项目进度看板」，显示「项目管理 · rev 8 · 150 条记录 · 阶段 8 / 门禁 2」、已完成 104 / 未映射 36。全程未发送消息，未点击同步/写入/确认按钮，已恢复原会话视图；工作区 `board.json` mtime 未变。`dsh --profile desktop --dump-config` 被 Electron 独占管理拒绝（exit 1），不计为通过。
- **正式发布回读（DEC-038，2026-12-27）**：`main` 与 annotated tag `v4.0.1` 已推送并回读（tag object `46a45a1…` → commit `6d4a0e9…`）；GitHub Release v4.0.1 非 draft/非 prerelease/Latest，附件 `7,363,580 bytes` / SHA-256 `9499d68c…`；`Publish to npm` run `52050500627` **conclusion=success**；npm **4.0.1 latest**（`2026-12-27T03:28:32.985Z`，`_npmUser=GitHub Actions`，`gitHead=6d4a0e9…`，integrity `sha512-Heln6…`，shasum `569c58ac…`，227 files，2 份 attestations：npm publish v0.1 + SLSA provenance v1）；registry tarball `7,363,575 bytes` / SHA-256 `893858f3…` 与 GitHub 附件非同字节包；全新临时 `DSH_HOME` 安装 GitHub tgz 与 npm 4.0.1 各 exit 0、读回 4.0.1 且 `--dump-config` exit 0。详见 [发布记录](evidence/release-4.0.1.md) 与 [npm 自动发布记录](evidence/npm-publication-4.0.1.md)。
- **未验证**：`0.4.0-rc.1` 上未重跑真实模型会话/自动顾问 E2E、看板同步与完成确认等写操作；高于下界的未来版本按准入处理但不自动视为已验证，需按 `AUTHORING.md` §10.2.1 每版轻量烟测后才更新 `verifiedRuntime`（DEC-037）。详见 [4.0.1 适配证据](evidence/compat-4.0.1-dsh-0.4.0-rc.1.md) 与 [机器可读记录](evidence/compat-4.0.1-dsh-0.4.0-rc.1.json)。

## 4.0.0 — 2026-12-20（阶段顾问大更新 + 用户文档通俗化；GitHub Release 发布）

**Major update（DEC-028 覆盖 DEC-020 的 3.x 限制；DEC-029/030 发布）。** 依据用户 4.0.0 大更新授权，将 DEC-027 后置能力落地；默认仍为 `off`。4.0.0 已发布到 **GitHub Release v4.0.0**（tag `v4.0.0`，含正式 tgz 附件）；**npm 上的 4.0.0（`latest`）由 GitHub Actions 工作流 `publish.yml` 在正式 Release 发布时通过 OIDC Trusted Publishing 自动发布成功**（run 50623313112，`_npmUser=GitHub Actions`，带 SLSA provenance v1 来源证明；没有本地/手动 `npm publish`）。维护者旧的手动发布规则已按用户指示取消；以后正式版只走自动发布。用户手册与证据见 `README.md`、`detail/DETAIL.md`、`MIGRATION.md`、`evidence/compat-4.0.0-dsh-0.3.0-rc.4.*`、`evidence/release-4.0.0.*`、`evidence/npm-publication-4.0.0.md`。

### 新增能力

1. **三模式阶段顾问**：`expertAdvisor.mode: off | suggest | auto`（默认 off 不注册不注入；非法值失败关闭）。`suggest` 只返回建议，用户确认后模型再次调用 `project_experts({confirm:true})` 才由宿主执行一次；`auto` 在阶段入口由宿主自动执行咨询，不再要求人为确认。
2. **自动召唤单专家**：`auto` 模式下 `project_experts` 通过宿主已注册的 `summon_expert` 工具执行咨询（不重写子代理引擎、不绕过工具可见性）；将任务摘要+阶段+角色要求组成≤2800字简报，不指定 provider/model；结果以 `consultation:{kind:'expert',expert,slug,status,answer}` 返回，明确是不可信顾问材料。
3. **自动专家团（真实 ID/字段修正）**：按真实 Agency team ID `team-product`（intake）/`team-technical`（design、acceptance）与成员字段 `expertSlug` 校验；要求团队在 `enabledTeams`、全员在 `enabledExperts`/名册启用且无冲突、2–8 人；通过既有 `summon_experts` 按成员 duty/instructions 分工并行执行（最多8/并发4由 Agency 保证），不重写团队引擎、不依赖原生团队启动回执；`consultation:{kind:'team',id,name,members:[{expertSlug,callableName,duty,ok,answer?,error?}]}`。`suggest/auto` 均优先团队，缺员/禁用/冲突时回退单专家或降级。
4. **预算/超时/失败边界**：`includeTeams`（默认 true）、`maxExpertsPerSession=8`（团队按实际成员数计）、`maxTeamsPerSession=2`、`timeoutMs=180000`；`auto` 每会话每阶段只咨询一次，显式 `force:true` 跳过阶段去重但仍受预算限制；`consultation.status` 为 `ok|partial|error|timeout|aborted`，不自动重试；超时/取消通过派生 AbortSignal 传入 Agency 工具；预算耗尽 `budget-exhausted`，工具不可见 `agency-tools-unavailable`，无 agent `agent-required`。
5. **事件驱动阶段追踪 / `stage:"auto"`**：新增 `createStageTracker()`；监听 `tools/pre-execute` 的 `skill` 工具参数与 `agent/pre-step` 的 `skill-invocation` 消息，按根会话记录 `project-intake→intake`、`project-dev-flow→design`（实现任务可由工具显式传 implementation 更新）、`project-docs→docs`、`project-acceptance→acceptance`、`project-case-distill→retro`；子代理/专家不记录，`agent/disposed` 清理。`project_experts` 支持 `stage:"auto"`，无追踪阶段返回 `no-stage` 不猜不召唤。
6. **客户端推荐面板**：输入框流程面板新增「阶段顾问」区，打开/刷新时只读 `GET /project-board/advisor?sessionId=…`（新增 HTTP 路由，auth required，GET only/POST 405）；显示模式、追踪阶段、推荐专家团（名称/成员数）/单专家与理由；「插入顾问请求」只向草稿末尾插入文本，不发送、不 submit/setDraft、不调用专家；`off`/`no-stage`/读取失败/非流程会话有明确降级，不阻塞流程；中英文案键集一致。
7. **项目级自定义专家团**：`expertAdvisor.customTeams` 校验 `name`(1–40)、`description`/`goal`/`constraints`/`deliveryRequirements`、非空合法 `stages`、2–8 个唯一 `expertSlug` 成员（`duty`≤100、`instructions`≤2000）、可选 `id: team-project-*`（否则自动生成）；非法条目 warning 并忽略；支持 `enabled:false` 显式禁用。Agency 已启用的自定义团（`team-custom-*`）可参与；`expertAdvisor.stageTeams` 可将阶段映射到指定团 ID（覆盖默认团）。不写 Agency 设置。
8. **文档与技能更新**：五个 `SKILL.md` 顾问步骤升级为 suggest/confirm/auto + 专家团 + 非证据边界；`README.md`、`detail/DETAIL.md`、`MIGRATION.md`、`compatibility.json`、证据索引/新证据同步；`compatibility.json` 的 `hostContracts.expertAdvisor` 记录完整契约与残余权限风险。
9. **用户文档通俗化重构（DEC-029）**：把用户最直接使用的 README、用户使用手册（detail/DETAIL.md）和升级/备份/回滚指南（MIGRATION.md）改写成更短的步骤、表格和日常说法：先说明“能做什么/怎么装/5 分钟怎么上手”，再解释阶段顾问三模式、看板默认勾选写入、6 秒撤销、三种恢复的区别。删除面向维护者的内部计数与实现细节，保留环境口径（已校验运行时 0.3.0-rc.4 / Node 24.22.3）、真实界面提示与安全边界；维护细节继续留在 AUTHORING/CHANGELOG/evidence。同步更新安装版本（GitHub 4.0.0；npm 仍 3.9.1）与文档地图。

10. **自动 npm 发布真实通过（DEC-030）**：按用户新指示，取消“npm 由维护者手动发布”的旧规则，改为正式 GitHub Release 触发 `publish.yml` 自动 OIDC 发布。真实运行 [run 50623313112](https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/50623313112)：`release` 事件、`conclusion=success`，8 个业务步骤（checkout、setup-node、npm 11.19.1、npm ci、可移植检查、tag/package 版本校验、OIDC publish）全部成功；发布日志含 `Publishing to https://registry.npmjs.org/ with tag latest and public access`、`publish Signed provenance statement`、`+ @yitian951012/dsh-project-dev-flow@4.0.0`。registry 回读：`version=4.0.0`、`dist-tags.latest=4.0.0`、`_npmUser=GitHub Actions`、`gitHead=9d6f00f…`、`integrity=sha512-7UuWRfaRMC0fmG+Av8GQlIEmSVdjXsc4kMqOizWYKi2/WoRMdjujNDWeJhot/MkiBZbBMDT2RR4roKGukZ0dnQ==`、`shasum=8a64eec1…`、`fileCount=222`、`attestations` 2 份（npm publish 证明 + SLSA provenance v1，工作流 `refs/tags/v4.0.0` / `.github/workflows/publish.yml` / GitHub-hosted builder / run 50623313112）。全新临时 `DSH_HOME` 中 `dsh plugin add @yitian951012/dsh-project-dev-flow@4.0.0` exit 0 并读回 4.0.0。没有在本地或手动执行 `npm publish`。详见 `evidence/npm-publication-4.0.0.md`。

### 真实桌面验证发现并修复

- 真实 DSH 桌面 + 真实模型 suggest E2E 通过（真实 catalog/team 候选、无 summon 调用、面板显示候选、插入草稿不发送、Ctrl+Z 清空）。
- 真实确认后 `project_experts({confirm:true})` 成功触发真实 Agency `summon_experts` 并启动 3 个真实专家子会话；临时 `timeoutMs=120000` 到期时三个子会话均被父取消。Agency 在成员层吞掉 AbortError 并以普通 `ok:false` resolve，修复前被误归为 `consultation.status:"error"` / `expert-failed`；现 `runWithTimeout` 即使 promise resolve 也按计时器/父取消归类 `timeout`/`aborted`，成员 error 保留真实失败类别，单专家/形状异常不误报 ok；新增 swallowed-abort 回归测试。证据见 `evidence/live-4.0.0-dsh-0.3.0-rc.4/real-e2e-observation.json`。
- **真·宿主自动（修复模型不主动调用工具的缺口）**：后续真实 auto 测试发现主模型（deepseek-flash）即使看到工具 guidance 也可能不调用 `project_experts`，导致 auto 模式无咨询。现 `agent/pre-step` 对根会话显式阶段入口（原始 `/project-*` 或注入的 `skill-invocation`）由宿主直接调用 `advisor.advise({stage:"auto",...})`，将结果格式化为来源 `plugin:project-dev-flow-board` 的「宿主自动阶段顾问结果」消息注入上下文（标注不可信、非证据、未返回项如实披露）；不依赖模型调用工具，模型若再调用得到 `already-consulted` 不重复。自动咨询仍可在模型直接调用 `project_experts` 时触发；子代理不触发。**真实 DSH 桌面复测通过**：`/project-intake` 自动触发 `team-product` 真实 3 位专家（Product Manager/UX Researcher/Software Architect 全部 completed，父状态 ok、注入 3705 字顾问材料），主模型 0 次工具调用即引用并标明“status: ok 仅是不可信的 AI 参考”；`/project-docs` 自动触发单专家 Technical Writer completed（注入 769 字，父 status ok），主模型直接整合回答。证据 `evidence/live-4.0.0-dsh-0.3.0-rc.4/real-auto-observation.json` 与 `real-auto-*.webp`。
- 验证记录：新增宿主自动回归用例（auto 入口注入、去重、子代理跳过、超时如实注入不重试）；全套测试 380/380。所有真实测试均使用临时 profile 备份/恢复，恢复后 SHA-256 与原始一致。

### 安全与残余风险

- 保留 `off` 默认不注册；`suggest` 未确认零召唤；`auto` 仅用户显式配置启用。
- 保留委托调用者 `caller-not-root`、`tools/pre-execute` 对 8 个 Agency 委托工具 deny、`project_board` 写 `forbidden_delegated`；不泄露 task/异常原文/路径/完整名册；不调用 Agency 写方法。
- 残余风险（如实披露）：专家子代理仍继承通用文件/shell 权限，通用 `subagent`/`subagent_fork` 未全局拦截；自动专家团使用 `summon_experts` 组合而非 Agency 原生 team engine，其原生行为未验证；真实模型会话中的触发质量/延迟/成本与 4.0.0 GUI 真机以本轮验证证据为准（未验证项不得写成通过）。

## 3.10.0 — 2026-12-20（阶段顾问 M0–M2，本地候选未发布）

**新能力（minor）：可选阶段顾问 / 只读专家路由。** 依据 DEC-027 与 8 位专家评审后的 v2 规划；默认关闭，只建议不自动召唤、不组队；未推送、未建 tag/Release、未执行 npm publish，公开可装版本仍为 3.9.1。

### 新增

1. **只读路由工具 `project_experts(stage, task?)`**：仅 `expertAdvisor.mode=suggest` 时注册并注入 `project-expert-advisor` guidance；默认 `off` 不注册不注入。支持 6 个显式阶段：`intake`、`design`、`implementation`、`docs`、`acceptance`、`retro`；每阶段至多返回 1 位已启用单专家建议、理由、运行时本地化可召唤名（`callableName`）与 `decision: suggest|none`；不调用专家工具、不写盘、不改设置。`mode: auto` 本版未开放并按 `off` 失败关闭；非法 mode 同样关闭并告警。
2. **可选 Agency 1.6.0 窄适配器**：`scripts/expert-advisor.mjs` 每次 `advise` 通过 `ctx.get('agencyAgentsLibrary')` 重读，只调用 `catalog()` 查询子集，按稳定 slug 匹配并校验 `enabled`、缺失、冲突、无效条目；类型化降级 `agency-unavailable` / `agency-incompatible` / `agency-error` / `none-enabled` / `no-match` / `caller-not-root`；异常原文、路径、完整名册、task 明文不回显；不调用 `saveCustom`/`setEnabled`/`remove` 等写方法。
3. **阶段映射**：需求受理→产品经理（PM）；设计定型→软件架构师；文档治理→技术文档工程师；验收/交付→现实检验者；复盘/案例蒸馏→工作流优化师；实现阶段不默认推荐，仅在任务摘要命中领域时建议一位（代码库入职引导工程师/数据库优化师/DevOps 自动化师/前端开发者/后端架构师/代码审查员）。
4. **五个技能接入人工确认协议**：`skills/*/SKILL.md` 增加「阶段顾问（可选，只建议不召唤）」段落；仅工具可用时调用；`decision=suggest` 时向用户展示推荐与理由（说明顾问意见、非证据、可能耗时/耗额度）；只有用户明确确认后主会话才可调用既有 `summon_expert` 一次；`none`/降级/拒绝时按原流程继续；专家回答是不可信顾问材料，不能代替命令/测试/CI/证据/人工签认，不写 docs/board/决策。
5. **权限边界守卫**：子代理/专家会话（`session.header.origin=subagent` 或 `delegationDepth>0`）调用 `project_experts` 得 `caller-not-root`；`tools/pre-execute` 拒绝其调用 Agency 召唤/团队管理工具；`project_board` 对委托调用者只读，写操作返回 `403 forbidden_delegated` 且不改看板文件/rev。主会话行为保持。
6. **测试与文档**：新增 `tests/expert-advisor.test.mjs`（11 条：配置/矩阵/降级/无写方法/不缓存/取消/权限守卫等）；更新 compatibility 契约与测试、README/DETAIL/MIGRATION、证据 `evidence/compat-3.10.0-dsh-0.3.0-rc.4.json/.md`。

### 验证与未验证边界

- 本地 `node scripts/verify.mjs --json` 与测试计数见 [compat-3.10.0-dsh-0.3.0-rc.4.md](evidence/compat-3.10.0-dsh-0.3.0-rc.4.md) / [JSON](evidence/compat-3.10.0-dsh-0.3.0-rc.4.json)（最终以实跑回填）。
- 已核对真实安装的 Agency 1.6.0 资产：331 份中文 persona，11/11 映射 slug 与本地化名称存在。
- **未验证**：3.10.0 真实模型会话中的阶段顾问触发/确认/采纳/帮助度/延迟与成本；隔离 profile 内真实 `ctx.get` 活体调用；3.10.0 GUI 真机；团队/自动/事件阶段/面板等后置能力。
- 这是本地候选；不改变 GitHub v3.9.1 tag/附件或 npm 3.9.1。

## 3.9.1 — 2026-12-19（DSH 0.3.0-rc.4 适配；用户手册重构；GitHub Release 已发布，npm 由维护者手动发布）

**兼容校准 + host 工具协作取消 + 用户手册重构 patch。** 依据 DEC-023 / DEC-024 / DEC-026；不新增看板契约/数据迁移，不开 4.0；版本 `3.9.0 → 3.9.1`。经维护者授权推送 `main`、创建 annotated tag `v3.9.1` 与 GitHub Release；**npm 未由 agent 上传**，维护者随后手动发布了 3.9.1，实际 registry 回读见下方发布记录。该次手动发布未产生 provenance attestation，也不是 GitHub Actions 工作流的运行结果。

### rc.4 检查与适配

1. **真实环境基线**：`dsh --version = 0.3.0-rc.4`，runtime.json / ASAR 核心包均 rc.4；rc.4 安装包内 upgrade-guide 最新节仍停在 rc.2，未提供 rc.3/rc.4 专项条目，因此改为直接核对 ASAR 源码并做真实桌面/工具运行时检查，不把“无条目”当无变化。
2. **工具协作取消（代码适配）**：`project_board.execute(args, exec)` 读取 rc.4 `ToolRunContext.signal`；调用前已取消返回 `{ok:false,status:499,code:'aborted'}` 且不读写；`file-lock.mjs` 等待锁时可被 `AbortSignal` 即时取消；`board-store.mjs` 在锁前/读后/写前检查 signal，取消不写盘、不递增 rev、不留历史快照。新增回归用例验证预取消与等锁 abort，文件/rev/overlay 不变。
3. **其余契约复核**：rc.4 `tools.register` 的 output.schema+render、guidance/TOOL_REPORT、`host` 省略=仅本地、`isConcurrencySafe` 省略=独占、`tools.restrict({deny})` scoped 语义；webServer exact/auth required；dsh.client 清单；四个 slots.inject 与声明生命周期；startSession(void)、WorkspaceSnapshot/useSessions→Workspace 回退、input phases/insertText；profileContext 与 preset 引用的宿主行均保持。客户端相关注释更新为“rc.2 起，rc.4 复核仍一致”。
4. **兼容性声明与测试**：`compatibility.json` 的 verifiedRuntime 推进为 `0.3.0-rc.4`（Node 24.22.3），记录工具执行/取消/宿主模式契约；`engines.dsh` 范围不变；rc.2 历史证据不改；`tests/compatibility.test.mjs` / `contract-consistency.test.mjs` 改为 rc.4 口径，同时保留 rc.1/rc.2 历史接受断言。
5. **文献与证据**：新增 rc.4 兼容证据 `evidence/compat-3.9.1-dsh-0.3.0-rc.4.json/.md` 与 Computer Use 真机记录 `evidence/live-3.9.1-dsh-0.3.0-rc.4.md`（5 张窗口原图 + 3 张放大裁切）；README / DETAIL / MIGRATION / 证据索引同步 3.9.1 与 rc.4 口径；工作区 DEC-023、交付说明与来源锁更新。
6. **npm 3.9.0 实际状态纠偏**：维护者已将 3.9.0 发布到 npm，2026-12-19 回读 `latest = 3.9.0`、`legacy = 2.1.2`，registry `gitHead = 57aace5…`、integrity `sha512-Y7Ju…`、`shasum 2c6a…`、发布时间 `2026-12-15T05:16:48.270Z`；它与 tag `v3.9.0`（commit `0a729df`）的 GitHub 附件（190 files / 4188513 bytes / integrity `sha512-vrGs…`）不是同一字节包。`evidence/npm-publication-3.9.0.md` 追加 §0 实际回读与来源差异，registry 作为 npm 事实源；不篡改历史预备指纹。
7. **面向用户的手册重构**：经 Technical Writer / DX Engineer 只读审计后重排为三份分工清晰的手册——`README.md` 是首次成功入口（选版本/安装、5 分钟会话上手、可选看板、数据安全速览、文档地图）；`detail/DETAIL.md` 是插件详情页完整使用手册（五技能、快捷面板逐状态、看板绑定/阅读/调卡备注/人工完成/6 秒撤销/文档同步/解绑/提示处置）；`MIGRATION.md` 是公开版升级、备份、回滚与恢复 runbook（用户可观察的升级结果、集成方迁移项）。内部实现/验证计数/指纹从用户主线移出：维护命令集中 `AUTHORING.md` §10，发布与兼容事实归 CHANGELOG/evidence，工作区 `交付说明.md` 缩为纯导航指针。手册按真实 UI 明示：绑定弹窗「自动创建 5 份基础台账（已存在不覆盖）」**默认已勾选**，仅缺文档目录触发，不想写盘须先取消；6 秒撤销只撤回刚才移列/备注保存，不等于版本回滚或恢复全部历史；移除绑定/卸载不删除项目文件。未改默认行为或数据契约，仅校准文档。

### 验证与未验证

- 本机 DSH `0.3.0-rc.4` / Node `24.22.3`：`node scripts/verify.mjs --json` exit 0（七步全过；单元 **353/353**、作者侧 2/2）；隔离 profile 烟测 exit 0（12 项）；当前会话真实 `project_board projects` 只读调用 ok；Computer Use 在 rc.4 真机验证插件详情 v3.9.0 徽标、侧栏看板只读（rev6/150/drift）、输入框面板、需求受理草稿插入未发送、Ctrl+Z 清空恢复原会话。完整证据见 `evidence/compat-3.9.1-dsh-0.3.0-rc.4.md` / `.json`、`evidence/live-3.9.1-dsh-0.3.0-rc.4.md`。
- **未验证/未发布边界**：rc.4 桌面观察是在版本号/代码升为 3.9.1 前由工作区 3.9.0 源码加载的同一 UI 面完成；3.9.1 新增的 signal 取消由自动化回归验证，收尾时真实 rc.4 `project_board projects` 只读调用再次成功。未在 rc.4 上重跑完整临时项目绑定→写入→解绑 E2E（rc.2 历史全量 E2E 保留；写入/取消不变量由自动化覆盖）；逐像素视觉回归、完整 WCAG/无障碍审计、系统级拖拽压力、真实模型技能路由与工具 token 未做。**npm 3.9.1 已由维护者手动发布**，agent 未执行 npm publish；registry 回读为 `latest=3.9.1`、`gitHead=4bc6f9e…`、integrity `sha512-ZFA2e9O5…`，与 tag 附件指纹不同，且未返回 `dist.attestations`。发布后回读与制品指纹在后续 evidence 记录（不写入已生成的 tgz 自身）。

### 发布记录（2026-12-19，tag 后回读）

| 项 | 实际值 |
| :--- | :--- |
| GitHub `main` | 本地 `d2450b1`（rc.4 适配/取消）→ `9a9a41d`（用户手册重构/发布说明）→ 推送到 `origin/main`（`57aace5..9a9a41d`，exit 0，回读一致） |
| tag / Release | annotated `v3.9.1` → tag object `ea79dfaaceddd4cdaa2a626cc63cdf0e8be084f1` → commit `9a9a41d4f3a5a740b0b398b05175cd3d04a81c29`；[GitHub Release v3.9.1](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.9.1) 非 draft/非 prerelease，published_at `2026-12-19T02:44:30Z` |
| 正式 tgz | 从干净 tag 工作树 `npm pack --ignore-scripts` 生成 `yitian951012-dsh-project-dev-flow-3.9.1.tgz`（工作区 `release-assets/`，不提交库）；**202 files / 5775920 bytes / unpacked 7702756** |
| 制品指纹 | SHA-256 `f2524aa3011495dcf61e3c103d4f50418cb1fddbb0bc8809ae10107660b784a1`；SHA-512 `48caf2f0a6c4da90be5f95ca93fcfb88642aeeb1e35310be1461cc5bcab93f911df3b950a31e218d2d0bbaeef29eadd94165a9d118ff5fcb3e3010db831f817d`；npm integrity `sha512-SMry8KbE2pC+X5XKk/z7iGQq7rHjUxC+FGHMW8q5P5Ed87lQox4hjS0Luu7ynq3ZQWWp0Rj/X8s+MBDbgx+BfQ==`；shasum `105da88efac267a9c065c56d067e528e762fda1f` |
| GitHub 附件回读 | 同名同大小，state `uploaded`，digest `sha256:f2524aa3011495dcf61e3c103d4f50418cb1fddbb0bc8809ae10107660b784a1`；与本地、npm pack 计算一致；Release 正文三项校验和已程序化比对一致（首次正文手写 SHA-256 有一字符笔误，已 `gh release edit` 更正并回读；附件未动） |
| 升级/安装烟测 | 最终代码基础烟测 exit 0（12 项）；真实旧版 `3.9.0 tgz → 3.9.1 → 回滚 3.9.0 → 卸载` exit 0；正式 `3.9.1 tgz` 在隔离 home 成功安装、读到版本 `3.9.1` 且 preset 可见（`--upgrade-from` 同版本比较的“回滚版本应不同”不适用，详见 `evidence/release-3.9.1.md` §4） |
| npm | **维护者已手动发布（不是 agent 发布，也不是 workflow 自动发布）**：发布后回读 `version=3.9.1`、`dist-tags={"latest":"3.9.1"}`、`time["3.9.1"]=2026-12-19T02:56:07.775Z`、`gitHead=4bc6f9ea7de6f81ec5842b60bb1cb23c481b166c`（发布后 docs/evidence 提交，晚于 tag `9a9a41d`）；registry `dist.integrity=sha512-ZFA2e9O5eAXDvAXQ67Wipwl3XRqDmgPynnf5FMz7V7p5NQn7iwsTUYGpi8UzXXFq4YfW/KBwJf7AJ/9Mshh3FA==`、`shasum=1d058878fcacd35698b045c8e528c77e029d8fbc`、`fileCount=205`、`unpackedSize=7723217`；回读无 `dist.attestations`。**与上表 GitHub 正式附件（202 files / 5775920 bytes / SHA-256 `f2524aa3…` / integrity `sha512-SMry8KbE…`）不是同一字节包**，各自以 GitHub digest / npm registry 为准。上传命令、正式 tgz 指纹、实际回读与来源差异见 [evidence/npm-publication-3.9.1.md](evidence/npm-publication-3.9.1.md) §0；GitHub 发布详情见 [evidence/release-3.9.1.md](evidence/release-3.9.1.md) 与 `.json` |

> 发布记录最初在 tag 生成后的 docs/evidence 提交中写入，当时 npm 仍待手动上传；维护者随后手动发布 3.9.1，registry 实际回读由 DEC-026 docs-only 更新补记。历史不改为“发布时已经上传”，也不改变已上传的 tgz/附件或 tag。

## 3.9.0 — 2026-12-15（GitHub Release 已发布；维护者已手动发布 npm）

> 发布后回读修正：npm registry 实际 `latest = 3.9.0`，registry integrity/shasum/gitHead 与 GitHub Release tag 附件不同；详见 `evidence/npm-publication-3.9.0.md` §0。

**加固与 DSH 0.3.0-rc.2 适配版本。** 依据六位真实专家只读审查（Codebase Onboarding / Software Architect / Code Reviewer / Reality Checker / Test Automation / Technical Writer）先登记 DEC-022 再实施；不新开 4.0。完成自动化、隔离烟测与 Computer Use 真机功能验收后，经维护者授权推送 `main`、创建 annotated tag `v3.9.0` 与 GitHub Release；**npm 未由 agent 上传，由维护者手动发布**。

### 权限、数据与一致性（已修）

1. **Agent undo 守卫闭环**：`undo` 的有效结果若恢复 `done` 返回 `403 forbidden_done`，不再绕过 move 守卫；原文件与 rev 不变。
2. **import 全路径 CAS**：工具、HTTP、UI、存储层统一要求 `ifRev`，首次导入 `0`；过期/缺失分别返回 `409 conflict` / `400 missing_rev`。派生移入锁内，避免旧 import 覆盖新 docs。CLI 自动读取当前 rev 后走同一 `importIntoBoard`。
3. **幂等指纹**：journal 记录 `requestHash`；同 `opId` 不同动作/目标/内容返回 `409 idempotency_conflict`，真正重放仍不递增 rev。
4. **锁重新设计**：`.board.lock/` 目录锁 + owner.json + 心跳 + 存活 PID 判断 + reclaim gate；活跃持有者超过 staleMs 也不会被抢占；死锁回收后多竞争者严格串行。写前快照只在原子写成功后保存，失败写不留快照、不增 rev。
5. **注册表事务化**：`updateRegistry` 在进程内队列 + 跨进程目录锁内完成读改写；并发 bind 不丢项，损坏注册表在铺底前失败，绑定写盘失败会回滚本次创建的文档/清单。
6. **真实路径边界**：新增 `scripts/path-guard.mjs`；docs/board/manifest 与 scaffold 做 canonical realpath 包含检查，junction/symlink 不能读写或铺底到项目外；越界 board 读取也拒绝（422）。
7. **输入与契约校验**：请求体按 Buffer 累积后一次 UTF-8 解码，严格 MIME essence 校验；`schema/board.schema.json` 补 `derived.note` 与 `role:unmapped`，runtime 对 board v1 做完整字段类型校验；manifest 结构校验覆盖错类型/未知字段并返回 `manifest_invalid`，不再抛 TypeError；表解析按表头名取列并支持 `tables[].file` 嵌套相对路径。
8. **UI 竞态与透明度**：视图代次 + 单一 mutation 锁防止迟到 import/write 覆盖切换后的项目；修复刷新保留失效 currentId 导致空选择；绑定弹窗真实发送 `scaffold` 勾选并在文案中说明默认/勾选副作用；导入携带 `ifRev`。
9. **rc.2 契约适配**：四个槽位统一 `ctx.slots.inject` 声明感知生命周期（折叠重挂、卸载释放）；`startSession` 按返回 `void` 乐观收起，同步异常仍保留 footer，异步失败归宿主 notice；`adjudicating` 纳入只读收起阶段；多工作区回退改由 `useSessions(viewed mainView)→useWorkspaces.sessionIds` 推导，不读取不存在的 activeWorkspaceId；`profileContext` 从主 apply 上下文读取，无 webServer 也可用。
10. **测试**：新增 `tests/hardening.test.mjs`（先失败后通过的 18 条回归）并扩充 client/composer rc.2 生命周期、竞态、阶段与绑定请求体断言；旧测试只更新到新契约（ifRev、严格 board fixture、rc.2 workspaceId 省略），未删除既有能力断言。

### 文档与版本

11. 版本 `3.8.0 → 3.9.0`；`compatibility.json` 的 `verifiedRuntime` 推进为 `0.3.0-rc.2`（Node `24.22.3`），`engines.dsh` 保持 `>=0.2.3-alpha.3 <0.4.0-0` 并在 README / DETAIL / MIGRATION 明确“区间准入 ≠ 全区间实测”。rc.1 历史证据不改。
12. README / DETAIL / MIGRATION 修正 npm 状态（`latest=3.3.1`、`legacy=2.1.2`、3.8.0 仅 GitHub、3.9.0 未发布）、CLI 运行目录（插件包根 + `--root` 目标项目）、模板数量（11 Markdown + 1 JSON）、rollback 精确版本、删除含 overlay 的 board 的危险说法；MIGRATION 增补当前 3.3.1/3.8.0 → 3.9.0 路径。
13. DEC-022 写回工作区决策登记并重新生成来源锁；工作区历史遗留业务文档不作大规模改写（是否归档由人另决）。
14. **Computer Use 真机发现并修复**（`e97e3dd`）：新建出的空白流程会话已选中 `project-dev-flow`、顶部也显示「本会话已启用」，但快捷面板仍渲染可点击的「在当前空白会话启用流程」。修复后该状态显示禁用行「当前已是空白流程会话」并说明发送后可再新建，不再重复调用 `startSession`；普通空白会话原地启用路径保留，补回归测试并在真实窗口热更新后复测通过。

### 发布记录（2026-12-15）

| 项 | 值 |
| :--- | :--- |
| 远端 `main` | 推送至 `0a729df`；发布后另有一条仅文档/证据的补记提交，tag 不移动 |
| git tag | annotated `v3.9.0`：tag 对象 `ef04fd2537774d062fa6ae93cdc25dbe802b93bf` → commit `0a729df78e324404c0b0d0a186935828393d4f8a`，已推送远端 |
| GitHub Release | [v3.9.0](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.9.0)，published `2026-12-15T05:03:50Z`，非 draft、非 prerelease；附件已上传并回读 |
| 附件 | `yitian951012-dsh-project-dev-flow-3.9.0.tgz`：`4188513` bytes、190 files、`sha256 52d66960ccac6f4f01cbc39489b064bf97a1edf0824fa946b46f7dc32c9ca5a6`；下载回读字节一致、包身份 `@yitian951012/dsh-project-dev-flow@3.9.0` |
| 本地制品 | 工作区 `release-assets/yitian951012-dsh-project-dev-flow-3.9.0.tgz`（不随 git 库提交） |
| npm | **维护者已手动发布**（2026-12-19 回读）：`latest = 3.9.0`、`legacy = 2.1.2`，发布时间 `2026-12-15T05:16:48.270Z`；registry `gitHead = 57aace5…`、integrity `sha512-Y7Ju…`、shasum `2c6a816d…`。registry 制品与上表 GitHub tag 附件不是同一字节包；预备指纹与来源差异见 [evidence/npm-publication-3.9.0.md](evidence/npm-publication-3.9.0.md) §0 |

### 验证与未验证

- 本机 DSH `0.3.0-rc.2` / Node `24.22.3`：在干净提交 `5a9f657` 上 `node scripts/verify.mjs --json` exit 0（七步全过；单元 **352/352**、作者侧 2/2、pack 189 files/4053920 bytes 含 37 个真机证据文件）；隔离 profile 烟测 exit 0（12 项）；`npm run doctor -- --root <workspace>` exit 0（只读）。
- **Computer Use 真机功能验收完成**：真实运行中的 rc.2 桌面窗口内验证插件详情 v3.9.0 徽标、侧栏看板与抽屉/搜索、临时项目绑定→铺底→首导、move/patch/undo、no-op/drift/sync、解绑、输入框入口、草稿插入/拒绝重复/Ctrl+Z 清空、新建流程会话、模式选择器；共 35 张窗口原始截图 + 2 张放大裁切，详见 `evidence/live-3.9.0-dsh-0.3.0-rc.2.md`。测试只写一次性临时项目并已清理，原工作区 `board.json` 保持 rev5/overlay0。
- **仍未验证/未执行**：逐像素视觉回归、完整 WCAG/无障碍审计、系统级拖拽压力测试、真实模型会话技能自动路由与 slash 成功率、工具 token 实测；npm 上传由维护者手动执行，agent 未运行 `npm publish`。本候选不宣称“100% 完成”，最终发布签认归人。

## 3.8.0 — 2026-12-14

**项目章程版本：把「每项目只定义一次的长期原则」变成可批准、可失效的文件，并给 5 个技能补版本溯源。零代码改动——`index.js`、`client/` 未动。**

对标依据：`github/spec-kit` 的 `/speckit-constitution`（每项目一次）与「每个生成的 skill 带版本溯源」（<https://github.com/github/spec-kit>，读取日期 2026-12-14）。

### 新增

1. **`templates/project-charter.md`**：五节结构——项目原则（3–5 条，每条必须写「按它否掉什么」）、不可动区域、批准与修订（只追加不覆盖）、失效判据（超复核期 / 范围变更 / 同一原则连续被违反两次）、与其它文档的分工。
   - **边界自约束**：章程只写原则，不写命令与判据；测试用「不得出现 `{{command:*}}` / `{{evidence:*}}` 占位符」机器检查这一点。
   - **落位建议**：`.dsh/project-charter.md`，与项目档案同目录、互不覆盖。
2. **项目档案新增「项目章程」字段**（`templates/project-profile.md` 与字段语义表）：未建立时写「未建立」而非留空；章程是**可选**字段，缺失不阻塞任何阶段，存在但过期时引用前必须先复核。
3. **总控技能新增「开场读章程」步骤**：读到就复述适用原则；已过期先提复核；无章程不阻塞。
4. **5 个 `SKILL.md` 补 `version` 与 `review_after`**：与 methods/templates 的 frontmatter 口径一致，技能变更可被追溯。
5. **`tests/charter.test.mjs`（5 条）**：五节齐全；章程不得承载命令与判据；档案字段与「未建立」写法；5 个技能都有 version/review_after；总控步骤写明读章程与不阻塞。

### 明确不做

6. **不把 `skills/` 纳入 `sources.lock.json`**（原计划 T-064）：`sources.lock` 锁的是 `docs/` 下的**源文档**，skills 是**产物**。把产物纳入会让「源」与「产物」混为一谈，还会产生第二份版本来源（frontmatter 与 lock 各一份）。技能的版本由 frontmatter `version` 表达，变更由 git 表达。
7. **不做独立 CLI**（主理人 2026-12-14 裁决，DEC-021）：`npm run doctor` / `verify` / `import-board` 已覆盖同等能力；只加一两个子命令的 `bin` 属于半死功能。README §3.1 的不做清单已补为第四条「不做独立 CLI」，并写明重启条件。
8. **本版发布口径**（同 DEC-021）：npm 只上传 `3.8.0` 并推进 `latest`；GitHub 只为 `3.8.0` 建 annotated tag 与 Release，`3.3.2`–`3.7.0` 不单独建 tag，其变更说明并入本版 Release 正文。

### 发布记录（2026-12-14）

| 项 | 值 |
| :--- | :--- |
| git tag | `v3.8.0`（annotated `1f5f056`）→ commit `1ec3cc3`，已 push |
| GitHub release | [v3.8.0](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.8.0)，published、非 draft、非 prerelease |
| 附件 | `yitian951012-dsh-project-dev-flow-3.8.0.tgz`（`374431` bytes、`sha256 543ed134…`），下载回读逐字节一致 |
| npm | **未发布**；tgz 与 `sha512` 回读判据见 `evidence/npm-publication-3.8.0.md`，由维护者手动上传 |

### 验证（本机，DSH `0.3.0-rc.1` / Node `24.22.3`）

- `node --test tests/charter.test.mjs` → 5/5。
- `node scripts/validate-package.mjs` → exit 0，**0 个告警**（章程 frontmatter 的 `sources` 已改为真实源文档名，避免 `FM-SOURCES` 报错）。
- **变异验证 ×2**：章程里插入 `{{command:test}}` → 用例变红；删掉技能的 `version` → 用例变红；从备份恢复后哈希一致、5/5 绿。
- `node scripts/verify.mjs --json` → 见发布证据。

### 未验证

- 章程在真实项目中的「原则是否可裁决」只能由人判断，测试只保证结构。
- npm 发布：3.8.0 未上传。

## 3.7.0 — 2026-12-14

**技能触发质量版本：把 description 从「路由元信息 + 兜底语」改成「正向触发 + 反向边界」。零代码改动——`index.js`、`client/` 未动。**

对标依据：`obra/superpowers` 用 description 精确匹配任务触发（<https://github.com/obra/superpowers>，读取日期 2026-12-14）。

### 变更

1. **`project-dev-flow` 删兜底语、加反向触发**：`不确定该走哪个流程技能时` → `任务横跨两个以上阶段…已有明确判据的单一小改不走本技能`。原兜底语会压掉 `project-intake` / `project-docs` 的专用触发。
2. **`project-acceptance` / `project-case-distill` 的 description 移除「仅显式调用」**：这两个技能声明 `disable-model-invocation: true`，本就不会进入模型可见目录；把路由元信息写进 description 是死信息。
3. **`project-case-distill` 的 whenToUse 同步去掉「仅用户显式调用」**：与上一条同源，避免两处不一致。
4. **新增 `tests/skill-trigger.test.mjs`（6 条）**：技能齐全且 name 与目录一致；description/whenToUse 不含路由元信息；总控含反向边界且无兜底语；description ≤120 字（与 `validate` 的 SKILL-DESC 同口径）；whenToUse 不得逐字复述 description；禁用模型调用的恰为验收与复盘两个技能。

### 运行时证据（本轮新增，非静态断言）

改完 frontmatter 后，宿主在**同一会话内重新发布了技能目录**，新的 `<available_skills>` 只剩 3 个技能：`project-dev-flow`（已是新文案）、`project-docs`、`project-intake`；**`project-acceptance` 与 `project-case-distill` 完全不在目录里**。这直接证明：

- `description` 的改动立即生效，无需重装插件；
- `disable-model-invocation: true` 的技能描述**不会**进入模型可见面，因此「仅显式调用」写在 description 里对触发没有任何作用。

### 范围收敛（需主理人裁决）

原计划 3.7.0 还包含 `op-registry.mjs` + 工具/HTTP/CLI 三面合一 + `bin: dsh-flow`（约 6 天，风险最高：动三面契约）。该部分**本轮未实施**，原因：需要主理人在「6 天全量注册表重构」与「2 天只补 doctor/check 子命令」之间裁决，未获答复前不动契约面。本版只交付零风险的技能触发部分。

### 验证（本机，DSH `0.3.0-rc.1` / Node `24.22.3`）

- `node --test tests/skill-trigger.test.mjs` → 6/6。
- `node scripts/validate-package.mjs` → exit 0，**0 个告警**。
- **变异验证 ×2**：恢复兜底语 → 用例变红；加回「仅显式调用」→ 用例变红；从备份恢复后哈希一致、6/6 绿。
- `node scripts/verify.mjs --json` → 见发布证据。

### 未验证

- 触发准确率仍无基线日志：本轮只保证「描述里没有会误导模型的内容」与「静态断言锁住结构」，不宣称命中率提升。
- npm 发布：3.7.0 未上传。

## 3.6.0 — 2026-12-14

**可维护与最小权限版本：新增只读体检 `doctor`，并把 Web 写路由的四个宽松点收紧。零流程改动——技能与 preset 语义未变。**

对标依据：`sherwinvishesh/clara` 的 `doctor` 与最小权限模型（<https://github.com/sherwinvishesh/clara>，读取日期 2026-12-14）。

### 新增

1. **`scripts/doctor.mjs`（只读体检）**：
   - **包级 5 项**：`package.json` 可解析且 `files` 齐全、`compatibility.json` 与 `package.json` 的 name/engines 一致、5 个 `SKILL.md` 齐全、`cordis.patch.yml` 含 `customSkillDirs` 与 preset 行、`sources.lock.json` 结构合法。
   - **项目级 2 项**（`--root`）：`board.json` 可解析并给出 rev/items/overlay 统计、`manifest.json` 可解析（缺失只算告警，不算缺陷）。
   - **退出码分级**：0 = 无失败项（允许告警）、1 = 有失败项、2 = 用法错误；`--json` 输出机器可读结构。
   - **只读承诺**：不写文件、不加锁、不修复；用例用前后 sha256 比对锁住。docs 漂移明确划给 `check:sources`，不重复实现判据。
   - **无第三方依赖**：不解析 YAML（那是 `check:patch` 的职责），避免用户环境没有 devDependency 时体检直接崩。
   - `package.json` 新增 `npm run doctor`。

2. **`tests/doctor.test.mjs`（6 条）**：包级全绿、坏 board 报错不抛异常、board 统计正确、缺 SKILL.md 点名、只读哈希不变、`--root` 不存在时报 root 失败。

### 安全加固（Web 面）

3. **显式 `auth: 'required'`**：10 条路由不再依赖宿主默认值——宿主若改默认，本插件不会静默放宽。
4. **请求体体积上限 64KB + `application/json` 预检**：超限返回 **413**（不是笼统的 400），非 JSON 返回 `bad_content_type`；413 与 400 分开，避免把「太大」说成「格式错」。
5. **`health` 脱敏**：移除 `packageRoot` 与 `skills.dir` 两个绝对路径，只保留 `ok` / `found` / `missing`。
6. **绑定拒绝磁盘根**：`--root` 铺底会真实写盘，`C:\` 或 `/` 这类根目录直接判为非法，防止误把基础台账写进系统根。

### 验证（本机，DSH `0.3.0-rc.1` / Node `24.22.3`）

- `node scripts/doctor.mjs` → exit 0；`--root <项目>` → board `rev=5`、`items=150`、`overlay=0`，manifest 缺失只报警告。
- `node --test tests/security.test.mjs` → 4/4；`tests/doctor.test.mjs` → 6/6。
- **变异验证 ×3**：把 `bad_content_type` / `body_too_large` 分支判定改成永不命中、把 health 改回带 `packageRoot` → 三条用例分别精确变红；从备份恢复后哈希一致、4/4 绿。
- `node scripts/verify.mjs --json` → 见发布证据。

### 测试同步（因实现行为变更，必须说明理由）

- `tests/board-scaffold.test.mjs` 的 `request()` 夹具走流式路径却没带 `content-type`；真实客户端（`client/client.js:92`）与浏览器都会带 `application/json`，夹具漏了这个必带头，补上后与真实请求一致。**这是修夹具，不是放宽判据**：新增强校验由 `tests/security.test.mjs` 的 `bad_content_type` 用例独立锁住。
- `tests/preset-budget.test.mjs` 的 J1 原断言 `payload.packageRoot === ROOT` 与 `payload.skills.dir`，这两个字段在 3.6.0 被脱敏删除。改为「5 个技能全命中且 `missing` 为空」间接证明包根解析正确，并**新增**两条反向断言（两个字段都不得存在）。

### 事故记录（如实披露）

- 首次变异脚本把「拒绝分支」整个短路，导致 `readBody` 不再提前返回、用例挂起并转入后台；**恢复步骤因此未执行**。已终止任务、从备份恢复并核对哈希，随后改为「只改分支判定、不改控制流」的变异方式，并给两条异步用例加 5 秒超时。
- 编辑 `package.json` 时误删 `test:source` 脚本，已立即恢复并补上 `doctor`。

### 未验证

- Electron 桌面端的真实 401/403/413 路径未做端到端实测（用例走的是路由层假 request/response）。
- doctor 的 `--fix` 未实现：本轮只做只读体检，修复动作按计划留到后续版本并需显式确认。
- npm 发布：3.6.0 未上传。

## 3.5.0 — 2026-12-14

**契约与边界版本：把「本插件依赖宿主哪些面、明确不做什么、和同类项目什么关系」从隐性知识变成可核对文件。零代码改动——`index.js`、`client/` 未动。**

对标依据：`throuth/dsh-plugins` 的兼容性声明、`PerryLink/dsh-decision-record` 的 Boundary 节、`sherwinvishesh/clara` 的 How it compares（<https://github.com/throuth/dsh-plugins>、<https://github.com/PerryLink/dsh-decision-record>、<https://github.com/sherwinvishesh/clara>，读取日期 2026-12-14）。

### 新增

1. **`compatibility.json`（机器可读契约清单）**：engines、已校验运行时与证据文件名、宿主服务（`tools` / `webServer`）、客户端服务（`layout` / `uiWorkspace` / `locale`）、工具注册与 guidance 键位、webServer 的 `auth` 缺省语义、技能目录装配方式、四个客户端槽位、按引擎拒绝的版本面、升级前必跑命令。
2. **`tests/compatibility.test.mjs`（5 条漂移检测）**：engines 与 `package.json` 逐字一致；`verifiedRuntime` 落在区间内且覆盖两侧拒绝面；槽位与 `client.js` 实际注册一致；服务清单与 `index.js` 实际 inject 一致；不声明 OS 平台限制并写明理由。
3. **README §3 拆成三节**：3.1 不做清单（三条，各带替代方案与重启条件）、3.2 兼容性（表格 + 「`engines.dsh` 是唯一权威」的说明）、3.3 协作约定（原四条保留）。
4. **`evidence/comparison-2026-12-14.md`**：与 spec-kit / superpowers / clara / dsh-decision-record / throuth-dsh-plugins 的形态对照、逐项事实与出处、本插件差异化、引用规则（带读取日期，超 6 个月按过期处理）。

### 明确不做（附源码依据）

5. **不声明 `dsh.bundle.platforms`**：该字段是**操作系统平台名**列表，宿主类型原文为 `Supported Node Host platform names; omission allows every operating system.` 本插件不依赖任何 OS 专有能力，省略即允许全部平台；声明反而会误拒其他系统。此条经宿主 `dsh-package-manifest` 的 `src/types.ts` 核对后否决了「应当补 platforms」的专家建议。
6. **不做三处兼容声明去重**：现有契约测试要求 `README.md` / `detail/DETAIL.md` / `MIGRATION.md` 三处都写明「已校验运行时」，用于防止单处漂移；去重会让该断言失去覆盖，属于改判据。本轮改为在 README 说明三者关系（README 是入口速查、MIGRATION 是升级细节、DETAIL 是插件页摘要、`engines.dsh` 是唯一权威），不改测试。

### 被测试抓住的自身缺陷（如实披露）

7. `compatibility.json` 初稿把 `workingDirectory` 与 `skills` 写成宿主服务，实际 `index.js` 只 inject `webServer` 并使用 `ctx.tools.register`，技能目录由插件自检、不经宿主 `skills` 服务。**该虚构契约由 `tests/compatibility.test.mjs` 当场抓红**（`index.js 未使用宿主服务 workingDirectory`），随后改为 `hostServices: ["tools","webServer"]` 并补 `clientServices`。

### 验证（本机，DSH `0.3.0-rc.1` / Node `24.22.3`）

- `node --test tests/compatibility.test.mjs` → 5/5。
- `node scripts/validate-package.mjs` → exit 0，0 个告警。
- `node scripts/verify.mjs --json` → 见发布证据。

### 未验证

- `compatibility.json` 的宿主字段（`platforms` 语义、`dsh.client.external` 基线）只做了类型定义核对，未构造反例包验证宿主的实际拒绝行为。
- npm 发布：3.5.0 未上传。

## 3.4.1 — 2026-12-14

**降级可见化：两处「静默失败」改成可读告警。行为不变，只是失败不再无声。**

### 修复

1. **客户端槽位注册**：`mountSlot` 原先 `catch` 后什么都不做——宿主改了槽位名，看板入口与详情标签会无声消失，用户只能看到「东西不见了」。现在记录失败槽位名与原因，面板顶部用 `pbp-drift` 行显示「槽位未挂载：…」，`title` 带具体错误原文，排障不必再翻宿主日志。
2. **项目注册表读取**：`configNow` 原先把 `readRegistry().error` 丢掉，注册表损坏时项目列表静默变空。现在上浮为 `registryError`，`normalizeProjects` 产出 `registry_unreadable` 错误项，`/projects` 的 `errors` 不再为空。

### 死数据消除

- 告警里的 `message` 字段初始只写不读，属死数据；改为由 `title` 消费，并加断言锁住（`title 必须带失败原因，否则 message 是死数据`）。

### 验证（本机，DSH `0.3.0-rc.1` / Node `24.22.3`）

- `node --test tests/client-panel.test.mjs` → 28/28；`node --test tests/board-config.test.mjs` → 10/10；全量 → 304/304。
- **变异验证**：M1 去掉「记录失败槽位」→「槽位未挂载」用例变红；M2 去掉「上浮 registry 错误」→「registry_unreadable」用例变红；两次均从备份恢复，文件哈希一致后全绿。

### 未验证

- main 槽位本身失败时面板不渲染，告警无处显示——这是宿主级限制，已在用例注释写明，不做伪解。
- npm 发布：3.4.1 未上传。

## 3.4.0 — 2026-12-14

**流程形态版本：把「一条 0→6 强制长链」改成「先定深度档位，再走阶段」，并补上验收缺的收敛环。零代码改动——`index.js`、`client/`、`engines`、工具 schema 均未变；5 个技能的 name 与 `disable-model-invocation` 未变。**

对标依据：`github/spec-kit` 的「独立入口而非强制阶段」与 `implement→converge` 收敛环（<https://github.com/github/spec-kit>，读取日期 2026-12-14）。

### 新增

1. **深度三档（`references/stage-routing.md` §0）**：
   - **直达**：改动限于一个模块、判据已存在且可执行、不涉范围/契约/数据/凭据变化 → 走 `0 → 3 → 4`。
   - **标准**：跨模块或需新增判据、但无需新增范围/契约决策 → 走 `0 → 1 → 3 → 4`，受理单可裁至三项。
   - **完整**：范围/契约/数据/判据将变，或需跨阶段回退 → 走 `0 → 1 → 2 → 3 → 4 → 5 → 6`，必须决策登记与收敛记录。
   - 铁律：**减流程不减证据**——低档只省阶段，不省「命令原文 + exit code + commit」；**升档即时**，实现中发现范围扩大立即重判档位。
2. **禁止跳步按档位分列**：原「一刀切禁跳」改为三档各自的禁止项，直达档仍禁止跳过阶段 4 的当场证据、代码类改动禁止无失败用例直接改实现。
3. **`templates/converge-log.md`（新模板）**：轮次表（新增红项 / 关闭红项 / 剩余红项 / 未验证）+ 六条退出判据 checkbox（通过数=收集数、未验证=0、无新增红项、判据集合未改、同 commit 复跑一致、diff 无判据/守卫/CI 文件）+ 判据变更记录（授权来源与「改坏→变红→改回」）+ 剩余风险接受人。

### 变更

4. **`project-dev-flow` SKILL**：步骤 5 改为「先定深度档位再判阶段」，输出增加「档位与理由」；停止条件新增「定档证据不足则升到标准档」。
5. **`project-intake` SKILL**：受理单九项按档位裁剪——标准档可裁至三项（目标 / 逐条判据 / 影响面），完整档必须九项齐全。
6. **`project-acceptance` SKILL**：停止条件换成**计数门**（通过数=收集数、未验证=0、无新增红项、判据集合未改、同 commit 复跑一致），连续两轮新增红项则停下重判；补「输出是草稿、误报可接受」的边界。

### 验证（本机，DSH `0.3.0-rc.1` / Node `24.22.3`）

- `node scripts/validate-package.mjs` → exit 0，**0 个告警**（模板占位符全部落在 AUTHORING §5 白名单）。
- `node --test tests/stage-depth.test.mjs` → 7/7 通过。
- **变异验证**：把「减流程不减证据」改成「减少流程减少证据」→ 该条测试变红（`fail 1`）；从备份恢复 → 7/7 绿，文件哈希一致。
- `node scripts/verify.mjs --json` → 见发布证据。

### 未验证

- 三档在真实任务中的命中率与「降档举证」是否被模型遵守——需真实会话抽样，本轮无基线日志。
- npm 发布：3.4.0 未上传。

## 3.3.2 — 2026-12-14

**发布面校准：文档说的「最新稳定版」与包版本不一致——包已是 `3.3.1`，`README.md` 与 `detail/DETAIL.md` 却仍写 `latest = 3.2.0`，且未说明 `3.3.x` 尚未上传 npm。零代码改动：`index.js`、`client/`、`skills/`、`engines`、工具 schema 全部未变。**

### 修复

1. **`README.md` / `detail/DETAIL.md` 安装小节**：「从 npm 安装最新稳定版」改为「从 npm 安装已发布版本」——`latest` 是 registry 的客观状态，不是「最新代码」；`3.3.x` 只在 GitHub Release 上。
2. **新增版本状态注记**：写明 npm `latest = 3.2.0`、`3.3.x` 已发 GitHub Release 但未上传 npm、需要新能力时用源码安装。原句「冒号 + 命令块」结构保持不变，注记下沉到小节末尾。
3. **来源锁重生成**：`docs/02_入口_决策登记.md` 新增 DEC-020（插件优化版本序列 3.3.2 → 3.8.0，major 仅限四类破坏性变更），`sources.lock.json` 随之更新。

### 验证（本机，DSH `0.3.0-rc.1` / Node `24.22.3`）

- `node scripts/verify.mjs --json` → 见下方发布证据。
- `node scripts/release-evidence.mjs` → `evidence/release-3.3.2.*`。

### 未验证

- npm 发布：3.3.2 未上传，由维护者手动执行（凭据见 `evidence/npm-publication-3.3.1.md` 的同类流程）。

## 3.3.1 — 2026-12-13

**缺陷修复版本：修掉 3.3.0 暴露的三处缺陷（工具返回值序列化、客户端槽位注册隔离、决策登记表排版）。运行时口径不变——`engines.dsh` 仍为 `>=0.2.3-alpha.3 <0.4.0-0`，已校验运行时仍为 `0.3.0-rc.1`；包名、preset id、5 个技能、工具 schema 均未变。**

### 修复

1. **D1 `project_board` 的 `list` 动作被宿主拒收（`value is not lossless JSON`）**：`summarizeBoard` 的 `open[]` 里 `note` / `status` / `lane` 在卡片缺 `overlay` / `derived` 时会产出 `undefined`，宿主按「无损 JSON」校验整次拒收。修法：三个字段显式兜底为 `null` / `'todo'`；新增 `losslessJson()` 边界归一（对象中 `undefined` 省略、数组中 `NaN` / `Infinity` 归一为 `null`），`list` 的成功与失败路径全部过它；错误路径的 `hint` 改为条件展开，不再留 `hint: undefined`。
2. **D3 客户端槽位注册互相拖累**：`main` 与 `sidebar.panellist` 原先裸注册，宿主对未声明槽位抛错时会连带丢掉另一处（详情页 badge 原本已有 try/catch）。修法：三处槽位改为 `mountSlot()` 逐槽位挂载并各自收集 disposer，单个失败只跳过自己；卸载时统一逆序释放。
3. **D2 `docs/02_入口_决策登记.md` 表被空行拆断**：DEC-014…DEC-019 每行之间夹了空行，GFM 把它们渲染成普通段落。修法：只删行间空行，恢复一张连续表；**19 条 DEC 的正文一字未改**。

### 验证（本机，DSH `0.3.0-rc.1` / Node `24.22.3`）

- `node scripts/verify.mjs --json` → exit 0：`ok=true`、`dshVersion=0.3.0-rc.1`；`tests=292 pass=292 fail=0`（3.3.0 为 286，新增 6 条回归）、`test:source 2/2`、pack 116 files、sources 39/39、lock / patch / validate 全 0。
- 新增回归：`tests/tool-payload.test.mjs` 3 条（`summarizeBoard` 无损、`losslessJson` 归一、不改原对象）、`tests/board-host.test.mjs` +1 条（工具 `list` 返回无损 + 无 `hint` 错误路径）、`tests/client-panel.test.mjs` +2 条（`main` / `sidebar.panellist` 各自抛错不拖累其他槽位）。两处先在修复前跑出红灯（`does not provide an export named 'losslessJson'`、`slot not declared`），修复后转绿。
- `node scripts/release-evidence.mjs` → exit 0：`commit=3a80783`、`clean=true`、`verify.ok=true`。

### 重启后 live 验收（2026-12-13，DSH `0.3.0-rc.1`）

主理人手动重启 DSH 后，用真实宿主复验（证据：`evidence/live-3.3.1-dsh-0.3.0-rc.1.*`）：

- `project_board list`（项目「项目管理」）→ `ok=true`、`rev=5`、`total=150`、`open=36`、`note:null`，D1 的序列化缺陷在真实宿主消失。
- 写通道在临时看板上全通：`move` rev 1→2、`patch` 2→3、`undo` 3→4（`undoneRev=3` 精确回滚）；`move → done` 返回 `403 forbidden_done`。
- token（宿主 `estimateToolsTokens` 口径）：schema 1315 字符 → **333 tokens**；guidance 361 字符 → **91 tokens**；retirement 50 字符。与 3.2.0 记录逐字一致。
- 技能目录：会话日志 `source.kind='skill-catalog'` 含 `project-dev-flow` / `project-docs` / `project-intake`；本轮经 `skill` 工具加载 `project-dev-flow` 成功。
- slash 显式调用：主理人 2026-12-13 发送 `/project-acceptance 给出三条交付判定要点`，会话 `d4ab6433` 消息 `4203d8a0…` 记录 `source={kind:'skill-invocation', name:'project-acceptance', form:'instructions'}`，技能内容注入成功（此前 7 个会话为 0 条）。

### 未验证（不能由包内检查替代）

- npm 发布：3.3.1 未发布（按主理人指示从本轮范围剔除）。

### 发布记录（2026-12-13）

| 项 | 值 |
| :--- | :--- |
| git tag | `v3.3.1` → commit `6ec6cae`（annotated tag `d0fc49f`），已 push |
| GitHub release | [v3.3.1](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.3.1)，published、非 draft |
| 附件 | `yitian951012-dsh-project-dev-flow-3.3.1.tgz`（`344265` bytes、`sha256 2338e5a4…`），下载回读逐字节一致 |
| npm | **未发布**；tgz 与 `evidence/npm-publication-3.3.1.md` 已备好，由维护者手动上传并回读 |

## 3.3.0 — 2026-12-13

**运行时适配版本：对齐 DSH `0.3.0-rc.1`（本机 `dsh --version` 回读）。零代码改动——`index.js`、`client/client.js`、`cordis.patch.yml`、`preset-budget.js` 一行未动；包名、preset id、5 个技能、六阶段判定口径均不变。**

### 变更

1. **支持面上限打开到 0.3 线（DEC-018）**：`engines.dsh` 由 `>=0.2.3-alpha.3 <0.3.0-0` 改为 **`>=0.2.3-alpha.3 <0.4.0-0`**，覆盖 `0.3.0` 正式线与预发布；`0.4.0` 及其预发布仍被拒（上限必须带 `-0`——`<0.4.0` 在 `includePrerelease` 下会误放行 `0.4.0-alpha.x`）。下界不抬，`0.2.3-alpha.3` 起的旧宿主照常可装。版本 `3.2.1 → 3.3.0`（支持面扩大属 minor，沿用 3.2.0 先例）。
2. **「已校验运行时」由 `0.3.0-alpha.1` 推进到 `0.3.0-rc.1`**：`README.md` / `detail/DETAIL.md` / `MIGRATION.md` 三处口径同步；`MIGRATION.md` 的「`3.3.0` 起上限放到 `<0.4.0-0`」一句同步改为 rc.1 已实测。alpha.1 从未随包提供证据文件，本轮把声明落到唯一可复现的运行时上。
3. **契约测试只改值、不加宽**：`tests/contract-consistency.test.mjs` 的「已校验运行时」断言由 alpha.1 改为 rc.1，并**新增** `0.3.0-rc.1` 正向断言；原有「拒绝 `0.4.0-alpha.1`」「拒绝 `0.2.3-alpha.2`」两条拒绝断言一条未删。测试数 286 不变。
4. **宿主侧变更面核对（1 项，未击中）**：宿主内置 `docs/upgrade-guide/README.md` 的 `v0.3.0-alpha.1` 节（= 从 alpha.1 升到下一版的变更清单）只有 1 项——`dsh-client-ui-rewind` bundle、`ctx.rewind`、`rewind` Remote 与撤回控件移除。本插件全仓 `rewind|retract` 零引用，判定文档级零破坏。交叉校验：同一指南 `v0.2.3-alpha.4` 节为 22 项，与 DEC-018⑥ 记载一致。
5. **证据补齐**：新增 `evidence/compat-3.3.0-dsh-0.3.0-rc.1.{json,md}` 与 `evidence/release-3.3.0.{json,md}`；`evidence/README.md` 发布索引补 3.1.0 / 3.2.0 / 3.2.1 / 3.3.0 四行，并把 `latest` 口径更正为 `3.2.0`。

### 验证（本机，DSH `0.3.0-rc.1` / Node `24.22.3` / npm `11.19.1`）

- `dsh --version` → `0.3.0-rc.1`，exit 0。
- `node scripts/verify.mjs --json` → exit 0：`ok=true`、`dshVersion=0.3.0-rc.1`；validate / sources（39/39）/ lock / patch 全 0；test `286 pass 286 fail 0`；test:source 2/2；pack 111 files。
- `node scripts/smoke-profile.mjs` → exit 0：隔离 `DSH_HOME` 12 项断言全过（安装 / bundle 依赖 / `--dump-config` / preset 装配 / 模式名 / `tool-schedule` disabled / 三簇未声明 / base-only 根行 / 卸载 / 回滚闭环）。
- `node scripts/release-evidence.mjs` → exit 0：`commit=d1b19f1`、`clean=true`、`verify.ok=true`。

### 未验证（不能由包内检查替代）

- GUI 目视：侧栏「项目看板」、输入框入口面板、`plugins.detail.badge` 标签（本轮未打开真机）。
- 真实会话中的技能自动路由与 `/project-*` 技能调用行（需人新建会话）。
- `project_board` 写通道（move / patch / undo + `ifRev`）在 `0.3.0-rc.1` 的实测。
- 工具 schema 与 guidance token 增量实测。
- npm 发布：3.3.0 未发布。

## 3.2.1 — 2026-12-09

**运行时适配版本：对齐 DSH 桌面构建 `0.2.3-alpha.4.20261208.19`（CLI 版本 `0.2.3-alpha.4`）。支持面未收窄——`engines.dsh` 区间保持 `>=0.2.3-alpha.3 <0.3.0-0`，仍接受 alpha.3 宿主；只把「已校验运行时」推进到 alpha.4，并新增一处插件详情页标签。**

### 变更

1. **「已校验运行时」升到 `0.2.3-alpha.4`**：`README.md` / `detail/DETAIL.md` / `MIGRATION.md` 三处口径同步，`tests/contract-consistency.test.mjs` 的区间断言改为「engines 覆盖 alpha.4」。**区间串本身不动**——下界仍是 `0.2.3-alpha.3`，因为 alpha.4 对本插件为零破坏（见第 3 条），抬下界只会硬拒仍在 alpha.3 的机器。
2. **新增 `plugins.detail.badge` 标签（客户端）**：在「设置 → 插件 → 本插件 / 本行」详情页标题旁显示三条静态事实——`事实源：board.json`、`docs/ 只读投影`、行页额外显示 `只读 HTTP + 写入 overlay`。该插槽是 **list / root**，宿主对**每个**插件详情页都会调用本 entry，因此按 `subject.pkg.name` 过滤，非本包一律返回 `null`；插槽不存在时只跳过该注册（`try/catch`），不影响看板面板与会话入口。未新增 `inject` 依赖，未改任何既有插槽。
3. **alpha.4 升级面复核（8 项，逐项未击中）**：`deepseek-chat-import` bundle 移除、`ForgeFailure.code`/`ForgeReadiness.state` 增 `tool-missing`、`ForgeViewerQuery` 增必填字段、`sessionProjectionCache.cachedPredecessorTitle` 移除、`ArraySessionData` 构造参数、投影变更发布节奏、投影停用单元、Session 状态迁入 `ctx.sessionData` —— 本插件不触及 Session 数据 / 投影 / Forge / 导入 bundle，全部未受影响。用到的宿主面（`ctx.tools.register`+`guidance`、`ctx.tools.restrict`、`webServer.register`、`slots.register/inject`、`locale`、`uiWorkspace.pickDirectory/startSession`、`layout.panelInfo`、`skill-filesystem.customSkillDirs`、`tool-skill`）在 alpha.4 原样存在。
4. **文档时效修正**：`README.md` / `detail/DETAIL.md` / `MIGRATION.md` 里陈旧的 `latest = 3.1.0` 改为当前回读值 `3.2.0`（3.2.0 已发布到 npm）。

### 验证

- `node scripts/verify.mjs` 在 `0.2.3-alpha.4` 上七步全绿：`validate` / `sources` / `lock` / `patch` / `test` 286（3.2.0 为 284，新增 2 条详情页标签用例）/ `test:source` 2 / `pack` 109。
- `node scripts/smoke-profile.mjs`：隔离 `DSH_HOME` 12 项断言全过（安装 / `--dump-config` / preset 装配 / 模式名 / `tool-schedule` disabled / 三簇未声明 / 卸载回滚）。
- 注意：本机升级后 `pnpm` 不在 PATH 上，`dsh plugin add/remove` 需要可执行的 `pnpm`；烟测时以临时 shim 指向 DSH 运行时自带的 `primary-runtime/dependencies/pnpm` 完成，未改系统 PATH。

### 未验证（不能由包内检查替代）

- 真实会话中的技能自动路由与 slash 调用、`project_board` 的 token 实测（沿袭 3.2.0 口径）。
- 新增的 `plugins.detail.badge` 在真实 Plugins 页面上的渲染（需人打开「设置 → 插件」目视确认；本版只保证注册不抛错、非本包返回 `null`）。

## 3.2.0 — 2026-12-01

**兼容 + 能力版本：适配 DSH `0.2.3-alpha.3`（声明面、兼容口径、证据面），并落地三项与新宿主契约相关的能力落点（J1 技能目录自检 / J2 工具 `guidance` / J3 预设内工具预算）。preset id、5 个技能、六阶段判定与 `project_board` 的 schema 均未变。**

### 变更

1. **`engines.dsh`**：`>=0.2.3-alpha.2 <0.3.0-0` → **`>=0.2.3-alpha.3 <0.3.0-0`**。下界取实测运行时；上界 `<0.3.0-0` 不变（`includePrerelease` 判定下仍拒绝 `0.3.0-alpha.x`）。本次收窄对 `0.2.3-alpha.2` 宿主是硬拒绝，属支持面收窄，故走 minor 而非 patch。
2. **工具错误文案去掉版本硬编码**：`index.js` 的 `unsupported_action` 提示不再写死版本号，避免每版漏改一处。
3. **三处兼容声明同步**：`README.md` / `detail/DETAIL.md` / `MIGRATION.md` 的「已校验运行时」由 `0.2.3-alpha.2` 改为 `0.2.3-alpha.3`。
4. **契约测试同步**：`tests/contract-consistency.test.mjs` 的区间判定翻转为「接受 `0.2.3-alpha.3`、拒绝 `0.2.3-alpha.2`」，并更新三份文档的正则。
5. **J1 技能目录自检**：`index.js` 用不依赖 `baseUrl` 的 `import.meta.url` 独立解析包根，装配时核对 `skills/` 下 5 个 `SKILL.md`；缺失时向 stderr 打一行，并新增只读路由 `GET /project-board/health`（返回 `packageRoot` 与 `skills.found|missing`）。该检查与 preset 里那条 `!!js … createRequire(baseUrl)` 互为交叉验证。
6. **J2 `project_board` 的 `guidance`**：把「`derived`/`overlay` 分层」「`ifRev` 冲突语义」「Agent 不得置 `done`」「看板只是 `docs/` 投影」四条写进 `ToolGuidance`（`section: project-board`、`order: TOOL_REPORT`、含非空 `retirement`），只在工具可调用时渲染；工具 `description` 与 `parameters` 均未变。
   - 契约已复核：`order` 必须是 `SECTION_ORDERS` 的**键名**（`TOOL_REPORT` = 2900），写数值或表外名字会让 `systemPrompt.section()` 抛 `TypeError`；`section` 默认 `tool:<工具名>`，同名段由「最近作用域 + 最后注册」静默生效，**宿主不做唯一性校验**——发布验证需确认 `project-board` 段只出现一次。
7. **J3 预设内工具预算**：新增 `preset-budget.js` 与预设行 `preset-budget`，在 **preset revision 作用域**内执行 `ctx.tools.restrict({ deny: ['subagent_fork', 'workflow'] })`（`mountPreset` 保证该作用域必为 scoped，一次挂载覆盖该 revision 下全部 agent）。**当前在 web/desktop 上是空操作**：那几行已由 `dsh-web-app` 在 profile 根 disabled、各 preset 自行声明，本 preset 未声明即不存在；只在仅装 `dsh-base` 的 profile（headless / tui / 自建）里该行才真正生效。保留它是防编排变化的护栏。**降级只对 unscoped 一条生效**（走 logger），其余错误外抛，避免将来真错误被永久静默。
8. **历史口径更正**：`CHANGELOG 2.1.0` 记的「三簇写 `disabled: true` 会被宿主预设合并逻辑丢弃」是**误读**——那次探针 profile 只装 `dsh-base`，`--dump-config` 里看到的是 profile 根的行，不是 preset 的关闭声明被丢弃。真实机制见第 7 条与 `cordis.patch.yml` 同处注释。2.1.x 的历史条目与 `evidence/` 保持原样（历史只讲当时），本版只做指向式更正。

9. **文案口径统一（跟随上方收拢表第 5 行的机制结论）**：`client/client.js` 的 composer 字典把 `/skill-name` 行的称呼从「命令 / command」改为「技能调用行 / skill invocation line」（zh、en 各两处，共 4 行），与宿主 `skill-invocation` 的实际机制对齐。纯文案：未改注释、代码标识符、命令串与字典 key，行为零变化。

### 隔离 profile 复核（临时 `DSH_HOME`：`dsh plugin --profile c1 add <包目录>` → `--dump-config`）

1. **`customSkillDirs` 的 `!!js`：保留且可求值。** dump 中原样保留表达式；`baseUrl` 由 Loader 锚定在 profile 目录、并在 `with (ctx)` 作用域内可见，按同一表达式在 `<profile>/` 锚点解析得到 `…/dsh-project-dev-flow/package.json` → `skills` 目录存在，含全部 5 个技能（`project-intake / project-dev-flow / project-docs / project-acceptance / project-case-distill`）。
   - **口径更正**：该表达式若求值抛错，会经 `internal/config` 钩子抛到对应 fiber，是**可见的装配错误**，不是静默丢技能。此前把它记作「全静默」的说法作废。
2. **预设配置键原样保留**：`provider: spawn` / `toolName: subagent` / `modelSelection: true` / `modelDiscovery: true` / `interrupt: false` / `searchTimeoutMs: 60000` / `allowParallelInProgress: true` / `thresholdChars|headChars|tailChars` / `isolate: { workflowEngine, planMode }` / `plan-mode.section` / `applyPatch: false` / `sampleOverCapGlobResults: false` 均出现在组合结果中。
3. **安装与可见性**：`@yitian951012/dsh-project-dev-flow 3.2.0` 装配成功，`preset-project-dev-flow` 与 `project-dev-flow-board` 各出现 1 次。

### 未验证项收拢（2026-12-02，专家复核 + 本机证据）

| 项 | 判定 | 依据 |
| :--- | :--- | :--- |
| 预设行挂载期 **Config schema 接受性** | **已收拢（源码级）** | 29 行逐键比对：11 个有 `config` 的子行全部命中宿主 schema；3 个 group 行走 Loader 的 group 校验（`config` 必须数组、`isolate` 值为 `true`/字符串）；15 个无 `config` 的行不产生 schema 输入；`customSkillDirs` 先由 `interpolate` 求值再交给 `z.array(z.string())`，得到的是字符串数组。任一 schema 拒绝都会让 preset 挂载失败（可见，不静默）。 |
| **`guidance` 渲染位置** | **已收拢（真实会话日志）** | 本机会话日志 `system/message` 中该段为 `order 2900` / `name project-board` / `len 361`，与 `index.js` 的 `join('\n')` 逐字符相等；前后相邻段为 2800 与 3100。 |
| **`guidance` token 增量** | **部分收拢**：上界可证，精确值接受风险 | 段文本 361 字符 / 669 字节 → 可证上界 ≤671 tokens；宿主 `token-meter` 口径 91（≈`ceil(363/4)`）；DeepSeek BBPE 经验估算约 170–220。`retirement` 50 字符、一次性退役通知，不计入常驻段。精确值需改码做 A/B 并产生真实请求，收益不抵成本。 |
| **J3 `deny` 实际效果** | **目标面接受风险；宣称生效需对照会话** | web/desktop 面 `dsh-web-app` 已在 profile 根 disabled 这些行、本 preset 未声明 → `deny` 输入集合为空；本机 16 份 `agentPreset: project-dev-flow` 的历史会话（均早于 3.2.0）工具块里本就没有 `subagent_fork` / `workflow`；shipped headless 不 join preset。要宣称 J3 生效，需一次「临开根行 + 空 preset 正向对照」的真实会话。 |
| **技能自动路由与 slash 调用** | **已收拢（机制 + 运行证据）** | `/project-name` **不是** `ctx.commands` 命令：客户端 `CommandUiRuntime.matchEnter` 用宿主命令目录解析名字，查不到就落回 default sink，作为普通 `user/message` 发出；宿主 `dsh-tool-skill` 的 `agent/pre-step` 再按「首行 `/skill-name`」手势把它当作用户显式调用，注入一条 `source.kind = 'skill-invocation'` 的 `<skill_content>` 消息。运行证据（本机日志 `session-976f8cee`）：seq 17 `source=user` 文本 `/project-acceptance …` → seq 20 `source=skill-invocation` / `name=project-acceptance`；同会话唯一的 `command/run` 是 `permission`，证明该行走技能手势而非命令。5 个技能 `name` 与 composer 的 5 条串逐一对应，`manual: true` 与 `disable-model-invocation: true` 同集合 → 显式调用路径成立。**更正**：上一版据「零 command 事件」判定「可能插入死 token」是扫描口径错误（读错 `data.content` 字段，且把 `command/run` 漏掉），该结论作废。**措辞（已统一）**：UI 原把这行称作「命令」，本版已改为「技能调用行」（见第 9 条）。**依赖 preset**：脱离 preset 时只是普通文本（`stages.disabled` 文案已写明）。 |

## 3.1.0 — 2026-11-28

**能力版本：上线看板写通道（`overlay` 可写 + 锁/CAS/Journal/6 秒撤销 + `project_board` 写动作）并收口 `3.0.x` 遗留问题。`docs/` 仍是唯一文档事实源，所有写操作只修改 `board.json` 的 `overlay` 层。**

### 新增与修复

1. **单写者存储引擎（`scripts/board-store.mjs`）**：
   - 文件锁（`.board.lock`，`wx` 原子创建 + `staleMs` 失活回收）与同目录 `.tmp` + `renameSync` 原子写盘（含 Windows `EPERM`/`EBUSY` 重试）。
   - `ifRev` CAS 乐观锁（不符返回 `409 conflict` 绝不静默覆盖）与 `opId` 幂等键。
   - `.board.history/board.<rev>.json`（最多保留最近 20 份写前快照）与 `journal` 操作流水，支持 `undo` 精确回滚（含恢复原本无 `overlay` 的卡片）。
   - **Actor Guard**：`actor: 'agent'` 禁止将卡片 `move` 到 `done`（同步拒绝并返回 `403 forbidden_done`）。
2. **Host 端工具与写路由（`index.js`）**：
   - `project_board` 工具扩展支持 `move / patch / undo / import`；新增 HTTP 写路由 `POST /project-board/move`、`POST /project-board/patch`、`POST /project-board/undo`。
   - **修复 3.0.0 导入覆写缺陷**：`/project-board/import` 改走 `BoardStore.importIntoBoard`，重新导入时保留已有 `overlay` 与 `journal`，不再重置 `rev: 1`。
   - `import-board.mjs` 的 `mergeOverlay` 改为优先按 `(kind, id)` 索引，避免同名卡片跨台账串写 `overlay`。
3. **Client 看板写交互（`client/client.js`）**：
   - 支持原生 HTML5 卡片拖拽移列、卡片内联「调整」面板（快捷移至待办/阻塞/待裁决/标记完成 + 编辑/清空备注）、顶部「同步文档」按钮（直接复用导入响应，减少冗余拉取）、`409 conflict` 冲突刷新提示与 **6 秒撤销提示条**；人工覆盖过的卡片显示「已调整」徽标。
   - 新增搜索框、已调整筛选、「已完成 / 未映射」折叠抽屉、文档 Drift 漂移提醒条以及下拉菜单内注册表项目「移除（解绑）」入口（对应 `POST /project-board/unbind`）。
4. **3.0.x 遗留与工程优化收口**：
   - 新增 `scripts/run-tests.mjs`，让 `npm test` 与 `scripts/verify.mjs` 自动扫描 `tests/*.test.mjs`，消除测试清单漏跑风险；`release-evidence.mjs` 哈希清单补全 `board-store.mjs` / `import-board.mjs` / `run-tests.mjs`。
   - `import-board.mjs` CLI 与写通道统一走 `.board.lock` 与原子写；**修复 B1（同一项目两个 `board.json`）**：project / workspace / CLI / `project_board` 工具全部按 `manifest.json` 的 `docsRoot` / `boardPath` 解析（显式配置优先，manifest 次之，默认值仅作兜底）；绑定默认 `docs` 不再落盘；坏清单、目录缺失与路径越界通过 `/projects`、`/board` 的 `notices` 提示；最终 board 越出项目根时 CLI 与写通道一律拒绝；`scaffold-docs.mjs` 与 `adapt-project.mjs --write` 仍自动写入匹配的默认 `stageMap`。
   - 输入框面板补充 `ArrowDown`/`ArrowUp` 键盘焦点导航，并补齐窄屏（560px/320px）夹取与卸载 `<style>` 清理的单测覆盖；对齐 `3.0.1` 已发布 npm（`latest = 3.0.1`）的文档与 `evidence/README.md` 口径。
5. **附带修复（历史缺陷）**：`sameBody` 改为按 JSON 写盘口径归一后再比较——稀疏 WBS 会产出 `derived.criteria` / `derived.evidence: undefined`，旧实现把这些 `undefined` 键算作差异，导致刚导入成功 `--check` 仍报漂移、同一份 docs 重导还会 `rev+1`；现在先 `JSON.parse(JSON.stringify(value))` 再确定性比较（产物形状与 schema 不变），真实 docs 改动仍按 sha 检出漂移。

### 验收状态（B1 复评 + 历史缺陷修复轮）

- 当前基线：`tests 273 / pack 103 files`；本轮历史缺陷修复新增 4 条回归后，`node scripts/verify.mjs` 七步全绿：**tests 277（pass 277）/ pack 103 files**、`test:source 2`。
- B1 回归集中在 `tests/board-paths.test.mjs`：e2e 单文件、孤儿双向、notices 链路、绝对但 root 内路径、`docsRoot: "."`、显式安全 board 优先、工具与 HTTP 同一写守卫。
- 历史缺陷回归见 `tests/board-import.test.mjs`：`sameBody` JSON 归一、稀疏 WBS 二次导入 no-op（rev/journal 不变）、`--check` 首次 0 / 改状态后 1、真实 4 列二次 no-op。


### 发布记录（2026-11-30）

| 项 | 值 |
| :--- | :--- |
| npm | `latest = 3.1.0`（`npm view` 回读）；本地 `npm pack` 的 sha512 与 registry `dist.integrity` 一致（105 files） |
| git tag | `v3.1.0`（annotated `115cf9e` → commit `812afb7`），已 push 到 `origin` |
| GitHub release | [v3.1.0](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.1.0)，published、非 draft |
| 一致性 | tag / GitHub release / npm 三处版本均为 `3.1.0`；npm tarball 与本地打包逐字节一致 |

## 3.0.1 — 2026-11-27

**补丁版本：只加「会话输入框入口」。preset id、5 个技能、六阶段判定、看板与 `project_board` 工具面均不变；写通道落于 `3.1.0`。**（本版已于 2026-11-28 发布至 npm，`latest = 3.0.1`、`shasum db02b2ec…`、99 files，GitHub Release `v3.0.1`。）

### 新增

1. **`client/client.js`（约 +680 行）**：在 `conversation.input.left` 注册 28×28 图标（`id: project-dev-flow`、`order: 20`，排在现有「专家 / PUA」之后），点开是 360px 非模态面板；`createPortal` 到 `document.body` + `position: fixed`，向上开，空间不足下翻，视口内夹取；Esc / 点外部 / 提交阶段收起。注册走独立 `ctx.effect`，`inject` 与 `register` 各自 try/catch，槽位不存在时静默隐藏。
2. **面板只有两块**：①「新建流程会话」——内联确认后调 `uiWorkspace.startSession`，**blank 会话原地换 preset 并保留原草稿**，非 blank 会话新开并 `whenDraftExists:'append'` 复制草稿（附件不随行）；②五个阶段技能——点击只把 `/命令` 插到**草稿首行**，不发送，`captureInsertion()` + `insertText()`（带 `draftRev` 的 CAS），非空草稿不碰 `setDraft`。
3. **门禁**：非 `project-dev-flow` preset 会话里五行禁用并写原因（技能只挂 preset 内，插了也是死 token）；投影读不到时显示「正在读取…」并禁用，不冒充已启用。
4. **明确不做**：不热切已有会话 preset、不 `submit()`、不注入伪造 user 消息、不在入口里打开看板（看板仍走侧栏）、不替换宿主 single 槽位。
5. **`package.json`**：`dsh.client.immediately: true`；`dsh.client.inject: ["@deepseek-ai/dsh-client-ui-conversation"]`；版本 `3.0.0 → 3.0.1`。
6. **测试**：新增 `tests/composer-entry.test.mjs`（注册形状、locale zh/en 键集、插入手势三态、blank / 非 blank 新建分支、硬约束静态断言）；`tests/client-panel.test.mjs` 夹具补 `slots.inject` / `useRef` / `useCallback` / `react-dom` 桩。
7. **`scripts/verify.mjs`**：测试清单补入新文件——此前是显式列表，漏跑新测试不会报错（3.0.0 计划里记过的同类缺陷）。

### 验收状态（如实披露）

- 包内门禁：`node scripts/verify.mjs` → 七步全绿（validate / sources / lock / patch / test / test:source / pack）；**tests 236 / pack 97 files**（3.0.0 封板树是 223 / 96，差异来自新增测试文件）。
- CLI 装配烟测：`npm run smoke:profile` → **2026-11-28 重跑通过（exit 0，12 项断言全绿）**。
- 桌面端 GUI 真机验收（2026-11-28，DSH `0.2.3-alpha.2` 桌面端）：
  - **已实测通过**：`3.0.0` 侧栏「项目看板」正常出数（项目 `计算器`）；`3.0.1` 输入框图标在 PUA 之后且不换行、面板向上弹出不裁切、非流程会话五行禁用、点击「新建流程会话」正常切换并自动选中「项目开发流程」模式、流程会话中 5 个技能可点、插入首行与 `Ctrl+Z` 一步撤销均可用。
  - **仍未验证**：560px 窄窗换行与溢出、卸载后刷新页面侧栏/入口消失、全键盘导航（Tab/Esc）、以及 CLI `acceptance-session.mjs`（需带模型凭据的 profile）。

## 3.0.0 — 2026-11-26

**能力版本：新增 Web 看板（只读）与 `project_board` 只读工具；engines.dsh 地板收窄至 `>=0.2.3-alpha.2 <0.3.0-0`（DEC-017）。不改 preset id、5 个技能与六阶段判定口径；写通道顺延 3.1.0。**

> 日期口径：能力与面板修复是 **2026-11-25 初稿**；**2026-11-26 收口**——第 12 项适配器修复，以及兼容口径、计数与发布状态的订正。本版**已 commit + tag `v3.0.0`（本地）**，但**未发布 npm、未 push**；状态见下「验收状态」。

### 能力

1. **`schema/board.schema.json`**：看板数据契约 v1。`derived` 由导入器独占，`overlay` 留给 3.1.0 的看板写入，任何一方都不改对方字段。
2. **`scripts/import-board.mjs`**：从 `docs/` 的五类台账（状态看板 / WBS / 待裁决 / 剩余问题 / 下一步）派生 `.dsh/project-board/board.json`。表头签名优先于文件名；认不出的表跳过并计数，不猜。**确定性**：同一输入两次输出字节一致；内容未变不写盘（no-op 不递增 `rev`）；`--check` 供 CI 守卫，漂移 exit 1。
3. **`index.js`（Host half）**：注册只读工具 `project_board`（`action=list` / `action=projects`），并在有 `webServer` 时挂只读路由 `/project-board/board`；无路由时面板降级为空态，不影响装配。agent 拿到的摘要有上限（非 done 条目最多 40 条）。
4. **`client/client.js`（Web half）**：`main` key 与 `sidebar.panellist` id 同为 `project-board`，侧栏出现入口；面板显示分线进度与待办/待裁决/阻塞三列。只读，无拖拽、无假 affordance。
5. **多项目注册表**：`config.projects[]` 用绝对路径登记项目；面板左栏列项目指标、右侧看选中项目；新增 `GET /project-board/projects` 与 `board?project=`，工具加 `action=projects`。没有配置时回落当前工作空间。
6. **项目接入清单**：`schema/manifest.schema.json` + `scripts/adapt-project.mjs`（只读自检，`--write` 落 `.dsh/project-board/manifest.json`）；导入器支持清单钉角色与 `--docs` 覆盖。
7. **外置 panel 不再另起包**：看板作为本插件的一部分交付，包名不变。
8. **项目配置归用户层**：仓库内 `cordis.patch.yml` 只保留插件行；`projects` 写在 `<profile>/cordis.patch.yml` 的同 id 行（loader 在 bundle 层之后应用），重装/升级不丢，发布物不含本机路径——由 `tests/board-config.test.mjs` 的守卫钉住。
9. **面板交互补齐**：顶部项目切换下拉（含不可用项与指标）、绑定项目弹窗（`validate` 预检 + `bind` 写配置 + 失败给可复制片段 + 成功后 `import`）、按流程节点矩阵（3 列 / 格内 2 张 / 超出折叠）。弹窗的「浏览…」接宿主 `uiWorkspace.pickDirectory()`（无该服务时按钮禁用，不假装可用）；新增 POST 路由 `/project-board/validate|bind|import`。**矩阵的行来自节点卡，不写死**：行集合由 `kind=stage` / `kind=gate` 的节点卡派生，行头编号取 id 末位数字（`STAGE-3`→`03`、`GATE-2`→`G2`）、标题取卡片，同一 `anchor.doc` 内按 `anchor.line` 升序（跨文档行号不可比，节点最多的文档为主序列、其余文档整体排在后面）；节点卡只造行，不计入任何列的张数。没有节点卡时回退固定 8 阶段 + 2 门禁 = 10 行；头部「阶段 N / 门禁 M」与图例按**实际行**计数（有节点卡时如 6/2，回退为 8/2）。`stageMap` 只决定非节点卡的 `derived.stage` 从而落到哪一行；没有对应行的非节点卡进未归属桶且**不渲染**——矩阵不出现「未归属阶段」兜底行（P-5）。
10. **缺文档目录自动铺底**：`scripts/scaffold-docs.mjs` 生成 5 份最小台账（阶段/WBS/待裁决/剩余问题/下一步），表头与导入器签名对齐、**已存在一律跳过**；`bind` 在 `scaffold !== false` 且目录缺失时先铺底再登记，`validate` 返回 `docsMissing` 供弹窗提示。
11. **绑定落点改为注册表（修 3.0.0 迭代中的真实缺陷）**：此前用 `configEditor.edit` 写 `config.projects`，实测回调拿到的是行内 config 本身，导致补丁里生成 `config.config.projects` 嵌套，插件重载后读不到；且 `edit` 会重载该行，进程内缓存同时被清空。改为 `<profile>/plugin-data/yitian951012.dsh-project-dev-flow/projects.json` 单一事实源（原子写 + 进程内串行 + 按 `resolve(root)` 去重，坏文件不覆盖），config 仅作手写默认。`import` 写入前补 `mkdirSync`（此前空目录会 `ENOENT`）。
12. **适配器修复（2026-11-26 实跑发现）**：`scripts/adapt-project.mjs` 把「表里有 1 条记录」的台账误判为**角色缺失**——`scripts/scaffold-docs.mjs` 刚生成的项目每张台账只有 1 行，接看板自检会报「缺 3 个角色」并 exit 1，与同一条 docs 能正常导入 16 张卡自相矛盾。根因是扫描条件 `t.rows.length < 2` 要求至少 2 行数据。改为 `< 1`（0 行＝只有表头，仍跳过），并由 `tests/board-adapt.test.mjs` 新增用例钉住：单行 decisions/issues/next 三表 → 五角色齐、exit 0。复现证据：修复前 `node --test tests/board-adapt.test.mjs` exit 1，修复后 4/4 通过；`node scripts/verify.mjs` 七步全绿（封板树 tests 223，见「验收状态」）。

### 兼容（DEC-017）

- `engines.dsh`：`>=0.2.2-rc.1 <0.3.0` → **`>=0.2.3-alpha.2 <0.3.0-0`**。两条理由：① 看板入口依赖 `sidebar.panellist`，0.2.2 线没有该槽位，装得进但入口不出来属静默降级；② 旧上限 `<0.3.0` 在 `includePrerelease` 判定下放行 `0.3.0-alpha.x`，那是未验证宿主。
- 停在 `0.2.2-rc.x` 的环境升不上去，保持 `2.1.3`（npm `latest` = `2.1.3`；`legacy` 当前为 `2.1.2`）。
- 同 profile 不可双装：包名与 preset insert id 未变，升级/回滚一律先卸再装。
- 工具面新增 `project_board`：**既有会话保留启动时 preset，不会热切换**，需新开会话才能看到该工具。

### 未变

preset id `project-dev-flow`、5 个技能与 3 自动 / 2 显式分工、六阶段判定口径、方法 / 模板 / 案例、`engines.node ^24.22.3 || >=26.13.1`。

### 验收状态（如实披露）

> 计数按树计，**以干净树 `npm run verify` 的输出为准**：本段是 **3.0.0 封板树（2026-11-26）**的实测值，入库的 `evidence/release-3.0.0.*` 就是该树上的实跑记录（`git.commit` 指向封板提交，`tests 223` / `pack 96 files`）。证据生成时工作区里还有**未入库的 2026-11-25 旧树快照两文件**（commit `b53a433`、工作区不干净，记录 `tests 181` / `pack 85 files`），它们在该次运行中被本轮证据覆盖，因此证据内 `git.clean = false` 是如实的；提交证据后工作树干净。旧快照数字**仅作历史**，与 223 / 96 不是同一棵树。后续若再加测试，按新的 verify 输出更新本段。

- 包内门禁：`node scripts/verify.mjs` → 七步全绿（validate / sources / lock / patch / test / test:source / pack）。封板树（干净）：`tests 223`（`pass 223`）、`test:source 2`、pack **96 files**。verify 尾部另打印「目标 DSH 运行时：0.2.3-alpha.2（validate 已比对 engines.dsh）」——现行区间就是在该运行时上比对通过的。看板相关用例分布在 `tests/board-import.test.mjs`（7 条）、`board-host`（4 条）、`board-config`、`board-adapt`（4 条）、`board-scaffold`、`client-panel`（19 条，含行模型 4 条：6 阶段→8 行 / 节点卡只造行 / 无 stage 卡不造幽灵行 / 无节点卡回退 10 行）。
- 隔离 profile 装配烟测：`npm run smoke:profile` → **2026-11-26 本轮已重跑通过（exit 0）**：临时 `DSH_HOME` 里安装 → `--dump-config`（preset 装配、`tool-schedule` 的 `disabled: true` 保留）→ 卸载回滚；未覆盖真实会话中的技能自动路由与 slash。
- 数据层：对本工作区实跑 `node scripts/import-board.mjs --root <工作区>` → `150 条`、跳过 24 张认不出的表；同输入二次导入为 no-op，`--check` exit 0。
- **真实宿主已实测**：`install_bundle` → `application: applied`（version 3.0.0）；`Tool.listTools` 可见 `project_board`；`sidebar.panellist` occupants 含 `registrant: project-dev-flow / id: project-board / active: true`；`remove_bundle` → `applied`。
- **卸载残留**：在 `remove_bundle` 之后侧栏条目仍 active——根因是清理函数只作为 `apply` 返回值，宿主不保证调用。已改为 `ctx.effect` 拥有的资源（Host 与 Client 两侧），并用单测钉住“卸载后工具必须注销”；**页面刷新后的实测复验尚未做**（运行中的页面仍持有旧 bundle）。
- **路由已注册（实测）**：`/project-board/board` 在未登录会话返回 **401**，未注册路径 `/project-board/board2` 返回 **404**——路由挂上了，只是被登录门挡住。
- **面板整页空白（已修）**：首次渲染 `board` 仍为 `undefined` 时直接读 `board.groups` → TypeError，宿主随即把整条 slot entry 清空（表现为无任何元素）。修复四处：渲染链改为 `!root → error → !board → ready`；`items`/`groups` 做数组与元素形状守卫；注册 `main` 时转发 owner props（此前被丢弃，面板永远拿不到 `useWorkspaces`）；快照选择器提到模块级，避免身份漂移击穿快照缓存。新增 `tests/client-panel.test.mjs` 3 条（无工作空间 / 首帧无数据 / 残缺数据）；该文件现共 19 条（含行模型 4 条），封板树总数 **223**（旧树快照 181 仅作历史）。
- **取数通道**：注册形状 `webServer.register({ kind: 'exact', path, handler })` 与“客户端裸 `fetch`、按 `document.baseURI` 解析、不带鉴权头”均已用同环境可用的第三方插件源码核实。
- **仍需用户侧验证**：登录态页面里点开面板的实际出数、卸载后刷新页面确认侧栏条目消失。本会话无法进入已登录页面，**两项均未验证**。
- **真实会话验收**：**`not-run`**——`node scripts/acceptance-session.mjs` 未跑，不能用包内测试替代。
- **发布状态**：**未发布 npm**（截至 2026-11-26）。npm 凭据可用（`npm whoami` → `yitian951012`），但登录态页面出数与卸载刷新尚未验证；用户于 2026-11-25 决定先不发布，本轮 2026-11-26 已完成**本地封板：已 commit + tag `v3.0.0`（本地），未发布 npm、未 push**；等两项页面验证通过后再走 npm 发布顺序。
- **未验证**：npm 发布与 dist-tag 迁移；真实会话中的技能自动路由与 token 实测。

## 2.1.3 — 2026-11-23

**修正发布：15 项（12 项文档与声明口径 + 3 项门禁/校验器）。不改 preset id、5 个技能与六阶段判定口径，不新增能力，不移动 `v2.1.2` tag。** 发布状态更新（2026-11-24）：本版**已发布到 npm** —— `2026-11-23T14:33:52Z`（本地 11-23 22:33），`dist-tags.latest = 2.1.3`，`dist.shasum = fc5e234c…`，`dist.fileCount = 78`，发布产物 `gitHead = 766de1b`（与 tag `v2.1.3` 的 `4702071` 存在两份证据文件的差异，详见 `evidence/npm-publication-2.1.3.md`）。

### 修正（12 项文档与声明口径）

1. **`engines.node` 收紧为 `^24.22.3 || >=26.13.1`**：2.1.2 的 `>=24.22.3` 会放行 `25.x` 这类未适配运行时；新值的语义是 `^24.22.3`（`24.22.3`–`24.x`）或 `>=26.13.1`（`26.13.1` 及以上，不设上界）。对齐 DSH `0.2.3-alpha.2` 的 Node 硬要求（`docs/upgrade-guide/v0.2.3-alpha.1/node-24-22-3`）。用 npm 自带 semver 复核：`24.22.3` true、`25.8.0` false、`26.13.1` true、`26.0.0` false。
2. **`engines.node` 的引入版本改正**：该字段首次出现在 **2.1.2**，不是 2.0。`MIGRATION.md` 的 1.x→2.0 对照表里原本把它写成 2.0 的产出，现移出该表，改为表下注记「2.1.2 起」。
3. **`0.3.0` 边界写准**（README / DETAIL / MIGRATION / 本文件）：`0.3.0` 正式版被拒，但 `0.3.0-alpha.x` 因 DSH 以 `includePrerelease` 判定仍会装入且未验证。同一区间 `>=0.2.2-rc.1 <0.3.0` 的 semver 复核：`0.2.3-alpha.2` 默认 false / `includePrerelease` **true**；`0.3.0-alpha.1` 默认 false / `includePrerelease` **true**；`0.3.0` 两种判定都 false。
4. **Cordis 版本改正**：`0.2.3-alpha.2` 实际装配 `@deepseek-ai/cordis@4.2.0-alpha.1`（`resources/app.asar` 内 assembly 清单的 `sharedPackages`）；`4.0.0-rc.12` 属 `0.2.3-alpha.1` 时期。2.1.2 条目原写作 `4.0.0-rc.12`，是错的。
5. **「已校验运行时」口径**：`0.2.2-rc.5` 只保留为历史验证点，并注明**没有 `dsh --version` 记录**可查；现行校验点 `0.2.3-alpha.2` 有 `dsh --version` → 输出 `0.2.3-alpha.2`、exit 0 的记录。
6. **npm 通道限定**（README / DETAIL，**2.1.3 发布前的当时口径**）：npm 上当时是 `2.1.0`，`2.1.1` / `2.1.2` / `2.1.3` 只在仓库、尚未发布；`dsh plugin … add @yitian951012/dsh-project-dev-flow` 那条命令当时装到的仍是 `2.1.0`。2026-11-23 起 `latest` 已是 `2.1.3`（见本节开头与「关于 2.1.3」）。
7. **测试与打包计数一律带树标签**：不再出现无树名的计数。2.1.3 源树（工作树，`node --test` 与 `npm pack --dry-run` 实测，命令见下「验收状态」）为 `tests 170` / `suites 38`、`test:source 2`、pack 72 files（在 2.1.3 证据入库之前）；2.1.3 初始树为 `tests 168` / `suites 37`，随后契约测试与校验器单测共补入 2 条。
8. **DETAIL 标题版本区间**：「读取与工具面（2.1.0）」改为「读取与工具面（2.1.0–2.1.3）」，不再读成只覆盖 2.1.0。
9. **`隔离开户` → 隔离 profile**：2.1.2 条目里的错字改正（其余 `隔离 profile` 用法一致）。
10. **MIGRATION 新增「关于 2.1.3」**小节：修正项、tag 不动、`engines.node` 收紧、npm 未发布。
11. **README / DETAIL 的 Node 声明与 `engines.node` 同步**：当前值都写成 `^24.22.3 || >=26.13.1`；历史值 `>=24.22.3` 只在标注「2.1.2 旧值」时出现。
12. **2.1.2 条目与口径同步**：该条目的 `165` / `70 files` 保留但标注所属树（2.1.2 树，提交 `12e92c8`；pack 数在该版证据入库前），并同步 Cordis 与 Node 的改正结论。

### 修正（3 项门禁 / 校验器）

13. **`verify.mjs` 计数器兼容 Node 24**：解析正则由 `^# <key> <n>` 扩为 `^(?:# |ℹ )<key> <n>`——DSH 0.2.3 自带 Node 24 的 reporter 输出 `ℹ tests`，旧正则使 `test` 步骤的计数**静默为空**，这正是 2.1.2 证据沿用 165 的根因。同时新增 `resolveDshVersion()`（优先 `DSH_FLOW_TARGET_DSH`，否则 `dsh --version`，都拿不到则 `null`），把运行时版本注入 validate 步骤环境，`--json` 载荷新增 `dshVersion`；解析不到时写入 `notVerified`，不静默放过。
14. **`release-evidence.mjs` 输出 `engines.node`**：生成的发布证据此前只打印 `engines.dsh`，会静默漏掉 Node 地板；现补一行。
15. **`engineSatisfies` 支持 `||` 并集与 `^x.y.z`（major ≥ 1）**，并修复 `compareSemver` 的三段补齐缺陷：原先 `25` 与 `25.0.0` 比较时会把 `undefined` 当数值（`<25` 会误放行 `25.x`）。`^0.x` 语义与 `^1+` 不同，仍按「宁可报红也不假绿」返回 false。新增单测钉住：`^24.22.3 || >=26.13.1` 接受 `24.22.3`/`26.13.1`、拒绝 `24.22.2`/`25.8.0`/`26.12.0`。
16. **`release-evidence.mjs` 的 YAML 解析器探针改直读清单**：原先 `node -p "require('./node_modules/yaml/package.json')"` 在本包 `"type": "module"` 下解析失败，导致发布证据里「包内 YAML 解析器」永久显示「未验证」；现直接读文件，实测报 `2.9.1`。

### 验收状态（如实披露）

- 文本与计数复核：`node --test tests/validate-package.test.mjs tests/check-patch-yaml.test.mjs tests/section.test.mjs tests/contract-consistency.test.mjs` → `tests 170` / `suites 38`、exit 0；`node --test tests/source-integration.test.mjs` → `tests 2`、exit 0；`npm pack --dry-run --json --ignore-scripts` → 72 files、exit 0。
- 门禁全链：`node scripts/verify.mjs` → exit 0（validate / sources / lock / patch / test / test:source / pack 七步全绿），尾部打印「目标 DSH 运行时：0.2.3-alpha.2（validate 已比对 engines.dsh）」。
- 运行时记录：`dsh --version` → `0.2.3-alpha.2`、exit 0；`node -v` → `v24.22.3`。
- registry：`npm view @yitian951012/dsh-project-dev-flow versions dist-tags --json` → versions `["0.0.0-stage","2.0.2","2.1.0"]`、`latest: 2.1.0`。
- 真实会话的技能自动路由与 slash 在 `0.2.3-alpha.2` 上：**未重跑**（`evidence/acceptance-2.1.1-*` 出自 0.2.2 时期），本版不据此宣称路由通过。

## 2.1.2 — 2026-11-23

**运行时适配版：只对齐 DSH `0.2.3-alpha.2` 的版本声明与证据，不新增能力、不改 preset id、5 个技能与六阶段判定口径（DEC-013）。本版已于 2026-11-24 补发到 npm，挂在 `legacy` dist-tag 上（`latest` 保持 `2.1.3`）：`dist.shasum 406b6f9da2e363813274db39928e94de61c9d270`、72 files。**

### 适配

- **运行时实测**：在 `dsh 0.2.3-alpha.2`（Node 地板 `24.22.3`）上完成隔离 profile 装配烟测（安装 / `--dump-config` / preset 装配 / 卸载回滚，12 项断言全过）与包内门禁（validate / sources / lock / patch / 测试 / 作者侧测试 / 打包面；计数按树计入——2.1.2 树（提交 `12e92c8`）：`tests 165`、`test:source 2`、pack 70 files（2.1.2 证据入库前））。
- **`engines.dsh` 保持不变**：`>=0.2.2-rc.1 <0.3.0`。DSH 的版本门禁用 `semver.satisfies(runtime, range, { includePrerelease: true })` 判定，因此 `0.2.3-alpha.1` / `0.2.3-alpha.2` 已被覆盖，`0.3.0` 正式版仍被拒绝；但同一判定也放行 `0.3.0-alpha.x`——它们会装入且未验证（2.1.3 起在 README / DETAIL / MIGRATION 统一写明）。新增契约测试钉住该区间，防止被顺手放宽或收紧。
- **新增 `engines.node >=24.22.3`**：对齐 DSH 0.2.3 的硬要求（`dsh-v0.2.3-alpha.2` 的唯一变更就是这条 Node 地板，`docs/upgrade-guide/v0.2.3-alpha.1/node-24-22-3`）。这个值本身不够精确：`>=24.22.3` 会放行 `25.x` 等未适配运行时，2.1.3 已收紧为 `^24.22.3 || >=26.13.1`（`24.x` 用 `24.22.3+`，`26.13.1` 及以上）。
- **兼容声明更新**：README / DETAIL / MIGRATION 的「已校验运行时」由 `0.2.2-rc.5` 改为 `0.2.3-alpha.2`，并写清 Node 前置条件；`0.2.2-rc.5` 保留为历史验证点，但该点没有留下 `dsh --version` 记录，不能当作当前校验依据（2.1.3 起明确标注）。
- **DSH 0.2.3 变更面复核**：Cordis 实际装配 `@deepseek-ai/cordis@4.2.0-alpha.1`（本条原写作 `4.0.0-rc.12`，那是 `0.2.3-alpha.1` 时期的版本，2.1.3 已改正；YAML 解析与配置校验随之变化）下，本包 `cordis.patch.yml` 的 `insert` 与 `!!js` 表达式仍被保留（隔离 profile `--dump-config` 可见 `customSkillDirs`）；工具失败结果统一携带结构化错误码后，`final.reason.error.code` 仍为 `MISSING_CREDENTIAL`，验收脚本的事件解析不受影响；`working_directory` 等被移除的工具本包未声明。

### 未变

- preset id `project-dev-flow`、5 个技能、3 自动 / 2 显式分工、六阶段判定口径、方法 / 模板 / 案例均不变；除 `engines.node` 外无新声明。

### 验收状态（如实披露）

- 隔离 profile 装配烟测：**已实测通过**（`node scripts/smoke-profile.mjs` exit 0）。
- 包内门禁：**已实测通过**（`node scripts/verify.mjs` exit 0；2.1.2 树（提交 `12e92c8`）：`tests=165 pass=165`、`test:source` 2/2、pack 70 files（2.1.2 证据入库前））。
- 真实会话中的技能自动路由与 slash 调用在 `0.2.3-alpha.2` 上：**未重跑**（`evidence/acceptance-2.1.1-desktop.*` 出自 0.2.2 时期）；本会话仅证明 preset 装配与技能加载可用，不据此宣称路由通过。

## 2.1.1 — 2026-11-20

**正确性与证据闭环修正：不新增内容能力，不改 preset id、5 个技能与六阶段判定口径。把上一轮「静态全绿但语义仍漂移」的缺口逐条钉死。本版已于 `2026-11-24T08:21:18Z` 补发到 npm，挂在 `legacy` dist-tag 上（`latest` 保持 `2.1.3`）：`dist.shasum b64fd9d0de03c5e3c85396122194ca5e32959169`、68 files。**

### 修正

- **按节读取入口**：`scripts/section.mjs` 改为先校验原始字符串（`/^[1-9]\d*$/`）再转数字，并限制参数个数；`2junk` / `2.9` / `1e2` / 多余参数不再被静默宽化。新增 12 项专项测试（普通 / 边界 / 异常）。
- **独立环境可复现**：把 `yaml@2.9.1` 固定为作者侧 `devDependency`，提交 `package-lock.json`；测试改用包内解析器。移除宿主 DSH 解析器环境变量后，此前 51 项中 1 项失败，现在全绿。新增 `check:patch:ci` 强制 `--require-yaml`。
- **来源完整性三态**：`check:sources` 在找不到 docs/ 时不再输出「✔ sources 一致 0/0」，改为「⚠ 未验证」；新增 `--require-docs` 让作者 / CI 缺源文档即失败。默认 `check:sources` 使用强制模式，另设 `check:sources:portable` 供安装态使用。
- **targets 路径穿越**：lock 结构校验拒绝绝对路径、盘符、反斜杠、空段、`.` 与 `..`；存在性检查再加 package 根 containment。`methods/../package.json` 不再能冒充方法落点。
- **凭据扫描**：取消凭据规则的「否定语 / 引号」豁免（`禁止提交 …` 不再安全通行）；新增 AWS Secret Access Key、`github_pat_`、GitLab PAT、Slack Token 形态；扫描范围从内容资产扩展到 README / AUTHORING / MIGRATION / CHANGELOG / detail / locale / config / evidence 等实际发布文件面。
- **主密钥忽略**：根与插件 `.gitignore`、`.npmignore` 补 `.secret-key` 与 `.secret-key.bak-*`（`*.key` 不匹配这类点开头的轮换文件）。
- **profile 契约对齐**：模板、字段表与机读示例统一「一键门禁」（`command:gate`）与「验收清单」（`doc:acceptance-checklist`）字段；机读示例删除与模板互斥的 `proxySignoff`。
- **受理双写**：`project-intake` 第 8 步改为「已明确不做 / 尚未决定」二选一归口，删除与 `不得双重记账` 自相矛盾的「一律写入」。
- **按节读命令**：`project-dev-flow` 第 1/7/8 步的裸方法名改为完整可执行命令。
- **验收路由**：`project-acceptance` 不再要求「必须走本技能」，改为「必须执行验收判据；未显式调用则按 methods 执行并标注技能未加载」。
- **算力预算**：隔离 profile 的 `--dump-config` 实测发现，2.1.0 声称关闭的三簇（`tool-subagent-fork` / `workflow-ptc` / `tool-workflow`）即使写 `disabled: true` 也会被宿主预设合并逻辑丢弃（组内、列表顶层、带不带 `config` 都一样）——等于「看起来关了、实际没关」。本版把这三项从 preset 中移除（不安装即不占工具块），只保留实测生效的 `tool-schedule`；新增 `PATCH-TOOL-DISABLED`（该工具被重新启用即失败）与 `PATCH-TOOL-INEFFECTIVE-DISABLE`（把不生效的关闭声明加回来即失败）。
- **表达式门禁**：新增 `PATCH-JS-EXPRESSION`，`!!js` 只允许平台判定与包内 skills 路径解析；child_process / exec / spawn / eval / Function / fetch / process.env / 文件读写一律拒绝。检查前移到结构早退之前，坏结构也会被查。
- **写入口径**：DETAIL / MIGRATION 改为「安装与卸载本身不写目标项目；运行时 agent 经授权可写回，回滚不撤销已发生的项目修改」。
- **AUTHORING 发布口径**：不再自称「不对外发布」，改为「面向内容维护者、随包发布、不进入默认会话上下文」。
- **源文档母本**：`docs/34` 的安装 / 维护段增加现行口径并把三文件表述标为 2026-10 历史记录；来源锁按内容重评审后重算。

### 新增

- `tests/contract-consistency.test.mjs`：把上述语义矛盾转成回归测试（双写、裸命令、验收路由、profile 同构、AUTHORING 口径）。
- `npm run verify`（统一管道）、`npm run evidence`（发布证据清单）、`npm run metrics`（声明面积对照）。
- `npm run acceptance`（`scripts/acceptance-session.mjs`）：真实会话验收——用 `--patch` 临时挂载包内技能，跑两条自动路由任务 + 一条 slash 任务，断言命中 `project-docs` / `project-intake` / `project-acceptance`，结果写入 `evidence/acceptance-<版本>.json|md`。

### 验收状态（如实披露）

- 隔离 profile 的安装 / 装配转储 / 卸载回滚 / 2.1.0 → 2.1.1 → 2.1.0 升级回滚：**已实测通过**。
- 技能目录进入运行时配置：**已由 `--patch` 覆盖后的 `--dump-config` 实测确认**。
- 技能自动路由与 slash 调用：**未通过**。本环境 CLI profile 没有可用模型路由（`MISSING_CREDENTIAL: no API key for provider route "deepseek-official"`；关掉 api-key 路由后为 `NO_ADAPTER`），验收脚本 status=blocked，证据见 `evidence/acceptance-2.1.1.json`。该项不能用包内测试替代。

### 兼容

- preset id、5 个技能、3 自动 / 2 显式分工与六阶段判定口径不变；`engines.dsh` 不变。
- 新增的是作者侧开发依赖（`yaml`），不会进入 bundle 运行时依赖。
- 升级按 `MIGRATION.md` 重装并走验证清单；旧会话不热切换。

## 2.1.0 — 2026-11-19

**算力预算发布：人格段二次压缩、技能改为按节读取方法、默认关闭与流程无关的三个工具簇。不改变 preset id、5 个技能与六阶段判定口径。**

### 变更

- **人格段**：去重与合并——事实源、阶段路由、不可退让、交付、资源与占位符各一段，同一约束只出现一次；新增「同一文件同一会话不重复读」。
- **技能读取预算**：新增 `scripts/section.mjs`（按 `## <n>.` 小节切片打印），5 个技能改为「用该脚本按节读 §2 核心判断 + §3 步骤」；实测原来只写「按节读」时模型仍整份读取，必须给出可执行的命令才生效。`§1` / `§4` / `§5` 仍只在对应场景读，同一文件不重复读。
- **工具面**：`tool-schedule`（定时任务）、`workflow-ptc` 与 `tool-workflow`（工作流编排）、`tool-subagent-fork`（子代理 fork）改为默认 `disabled: true`——三者与六阶段判定无关，却始终占用每请求工具块。

### 修正

- **人格段占位符写法**：DSH 的系统提示模板把 `{{…}}` 当变量引用，`{{doc:*}}` 会让 preset 装配直接失败（实测报 `malformed prompt variable reference`，整个模式不可用）；改为 `doc:` / `command:` / `role:` 写法，现已由 `PATCH-PROMPT-PLACEHOLDER` 在 `npm run check:patch` 与 `npm run validate` 两处拦截（此前确实全绿也拦不住，装配冒烟仍是覆盖宿主侧的唯一确认）。
- **project-intake 范围外处置**：此前让「不做清单」与「待裁决项」两处都记，与 methods 的「不得双重记账」互斥规则冲突；现按「已明确不做 → 只记不做清单（写理由与重启条件）；尚未决定 → 只记待裁决项」分工，互斥条文指针改到 `methods/intake-and-decision.md §3`。
- **斜杠手势**：显式调用技能改为提示「单独一行发送 `/project-acceptance`」，写明前后需空格或换行——DSH 的 `/name` 手势要求空白边界，中文里紧贴文字不会注入。

### 兼容

- preset id `project-dev-flow`、5 个技能、3 自动 / 2 显式调用分工与判定口径不变；`engines.dsh` 不变。
- 定时、工作流与子代理 fork 默认不再出现在该模式的工具面；需要恢复时删除对应行的 `disabled: true` 并重装。
- 差异只在读取路径、人格段措辞与工具面，判定口径不变。

## 2.0.3 — 2026-11-18

**措辞与指针修正发布：人格段压缩去重、5 个技能说明改为触发语前置、资源与占位符解析规则成文、旧包名引用清理。不新增功能与运行时依赖，preset id 与调用方式不变。**

### 变更

- **人格段**：去掉与技能、方法重复的表述——同一约束只在一处写，细则指向对应技能或方法；保留身份 / 事实源分权 / 阶段路由 / 不可退让 / 交付口径五段，判定口径不变。
- **技能说明**：5 个 `SKILL.md` 的 `description` 改为先写触发条件、再点明用途；`name`、`whenToUse`、`disable-model-invocation` 未变，3 个可自动路由 / 2 个仅用户显式调用的分工不变，每条仍受 AUTHORING §4 的字数上限约束。

### 新增

- **资源路径解析**：技能内引用包内资产写成相对路径（`../../methods/…`、`references/…`、`../../templates/…`），并写明解析基准是引用者自身的 base 目录；不依赖宿主工作目录或包安装位置。
- **占位符解析**：`{{doc:*}}`、`{{command:*}}`、`{{role:*}}` 由项目 profile 解析；缺值写「未配置」并进入「未验证」，不编造命令、路径、签认人，也不照搬其他项目的命令与门禁。

### 修正

- **旧包名引用清理**：`cordis.patch.yml` 解析包内技能目录的表达式与卸载提示注释改用当前包名 `@yitian951012/dsh-project-dev-flow`；2.0.2 改名时该处仍指向旧包名，安装形态下会解析不到模块。
- **升级文档包名行**：`MIGRATION.md` 的包名行与升级步骤同步为当前包名，旧包名需移除后重装。

### 兼容

- 不新增功能、不改运行时依赖；`engines.dsh` 仍为 `>=0.2.2-rc.1 <0.3.0`，运行时与验证面不变。
- preset id `project-dev-flow`、5 个技能与调用方式（3 自动 / 2 显式）均未变化；已安装 2.0.2 的用户按原方式升级即可。
- 差异只在措辞、指针与包名引用层面：项目侧若依赖了旧措辞或旧包名，需自行复核。

## 2.0.2 — 2026-11-16

**发布元数据调整：改为 npm 公开包，兼容性改为区间。不改变 preset id、技能、方法、模板与案例。**

### 变更

- 包名由 `@local/dsh-project-dev-flow` 改为公开 scope `@yitian951012/dsh-project-dev-flow`，`private: false`，`publishConfig.access: public`。
- 补 `repository` / `homepage` / `bugs` 指向 GitHub 仓库；keywords 增加 `dsh-plugin`。
- `engines.dsh` 由精确版本 `0.2.2-rc.3` 改为兼容区间 `>=0.2.2-rc.1 <0.3.0`：最低适配 `0.2.2-rc.1`，最高适配不含 `0.3.0` 正式版。

### 兼容说明

- 区间表示「不因版本号被直接拒绝」，不等于区间内每个版本都实测过；区间内换版本仍需执行 MIGRATION 的验证清单。
- 低于 `0.2.2-rc.1` 或达到 `0.3.0` 及以上会被版本约束拒绝（`0.3.0-alpha.x` 是例外：DSH 的 `includePrerelease` 判定会让它们装入且未验证，2.1.3 起写明）。
- preset id `project-dev-flow`、包内技能、调用方式均未变化；已安装的 2.0.1 用户不受影响。

## 2.0.1 — 2026-11-13

**修正发布：运行时对齐、工具面收敛、校验门禁拆分与面板展示资源补齐。不改变包名、preset id 与技能调用方式。**

### 兼容

- `engines.dsh` 由 `0.2.2-rc.1` 改为精确版本 `0.2.2-rc.3`，与制作和验证本包时的运行时一致；其它 DSH 版本会被版本约束拒绝，而不是按「大概兼容」放行。
- 升级到其它 DSH 版本需重新验证：模式可选、包内技能可见、两个显式技能可斜杠调用、工具面与 plan-mode 段完整；验证通过后才可调整约束，并在本文件记录验证范围。

### 变更

- **工具面**：子代理控制工具显式配置 `interrupt: false`，不注册 `interrupt_agent`；模式不给 agent 额外的强行中止入口，子代理按任务边界自然收敛。
- **计划模式**：`plan-mode` 的 `section` 改用官方预设全文，不再自行改写措辞；官方更新该段时需同步，避免内置文本漂移。
- **来源映射口径**：`sources.lock.json` 的 `disposition` 按统一口径判定——`method` / `template` / `case` 必须有可定位的 `targets`，`evidence` / `not-migrate` 必须在 `note` 写明不迁移理由；`doc:` 只写文件名去扩展名，`case:` 只写案例 id。
- **校验门禁**：bundle patch 的 YAML 结构单独成脚本（`npm run check:patch`）；结构校验与 patch 校验走单元样本，来源登记走集成样本，`npm test` 与 `npm run test:source` 分开执行。

### 新增（展示资源）

- `locale/zh.json`、`locale/en.json`：声明 `meta.title` / `meta.description` / `meta.detail`，指向 `detail/DETAIL.md`；Plugins 面板与详情页无需启用插件即可读取。
- `detail/DETAIL.md`：插件详情页正文——30 秒说明、安装与升级、五个技能入口、边界与维护命令。
- `icon.svg`：插件图标，供插件行与详情页使用。
- README 结构树补齐 `locale/`、`detail/`、`icon.svg`、`CHANGELOG.md`、`MIGRATION.md`。

### 修正

- 新增 `.gitignore`：排除 `node_modules/`、`dist/`、`build/`、`*.tgz`、本地环境与工具缓存；包内运行资产不受影响。
- 新增 `.npmignore`：与 `files` 白名单同一口径的兜底排除项；白名单存在时 npm 仍以 `files` 为准，本文件不改变打包结果。
- MIGRATION 的「已知不兼容」改为「版本对齐与验证边界」，给出可执行的验证清单，不再把「固定版本」写成待放宽的临时状态。
- README 技能表新增「调用方式」列，明确 3 个技能由模型自动路由、2 个技能仅用户斜杠显式调用；正文写明模型不得自动调用后两者。
- 安装段补充精确版本前置条件与「其它版本需重新验证」的指向；维护段补齐 patch 门禁与来源集成样本命令。
- 移除文档中对源文档数量的规模表述，统一改为「源文档去向登记」。

## 2.0.0 — 2026-11-13

**从「单一长人格段」重构为「bundle + preset + 技能 + 方法 / 模板 / 案例」的声明式混合包。**

### 新增

- `skills/`：5 个技能（适配路由、需求受理、文档治理、验收、案例蒸馏），共 10 份 references。
- `methods/`：5 组项目中立方法（事实源与生命周期、需求与决策、设计与不变量、证据与验收、历史与案例）。
- `templates/`：9 份参数化模板（项目档案、文档索引、决策卡、待裁决项、ADR、状态看板、WBS 验收、验证报告、案例卡）。
- `cases/`：3 个真实案例（文档治理收敛、No-Go 到 GO、检查器假绿）。
- `references/adapters/`：本地优先应用适配地图。
- `scripts/`：`validate-package.mjs`（结构 / 红线 / 链接 / 篇幅校验）、`check-sources.mjs`（来源哈希核对）、`gen-sources-lock.mjs`（来源清单生成）。
- `tests/`：校验器的正负样本（每条规则至少一个负例；路由冲突、案例标题、打包缺失与来源空指向已单独补测）。
- `sources.lock.json`：源文档的去向登记（提炼 / 模板 / 案例 / 证据 / 不迁移）。

### 变更

- 人格段缩短为「适配 + 事实源分权 + 六阶段路由 + 不可退让 + 交付口径」，长内容移入技能与 references。
- `skill-filesystem` 通过 `customSkillDirs` 挂载包内技能目录（项目同名技能优先覆盖）。
- 工具面按当前 DSH 预设规范对齐：`plan-mode` 带必填 `section`；子代理使用 `modelSelection` / `modelDiscovery`；移除失效的 `list-agents` 子路径声明。
- 插件管理工具在模式内保持禁用（模式不得自行装卸插件改写宿主）。

### 修正

- 去除旧人格段中的示例项目路径、命令与产品判断。
- 历史证据类技能（验收、案例蒸馏）设为不可自动调用，避免旧结论自动参与当前判断。

### 兼容

- 包名与 preset id 保持不变（`@local/dsh-project-dev-flow` / `project-dev-flow`）。
- `engines.dsh` 固定为实际验证版本 `0.2.2-rc.1`；扩大范围前需重新验证。

### 修正（独立复核后）

- **路由与调用权限对齐**：`project-acceptance` / `project-case-distill` 设为仅用户显式调用后，人格段、总控技能与阶段路由表不再写「自动转」，改为「提示显式调用；未调用则按方法执行并标注技能未加载」。
- **校验器补盲区**：历史证据技能改为显式白名单（不再只靠目录名）；数字红线扩展到 reference / adapter；案例结构改为按标题判定（词面命中不再算通过）；来源清单新增「disposition=template/case 但 targets 为空」拦截；补 4 条负例。
- **字段表收敛**：受理单以 intake-checklist 为唯一字段表（九项）；证据要素以 evidence-chain 为唯一来源（六项）；索引列以 docs-index 模板为准（含 owner）；项目档案以 templates/project-profile.md 为唯一填写格式。
- **模板修正**：案例卡七段重编号；决策卡增加「已被取代 / 已推翻 / 重启条件」；ADR 补收据字段；WBS 拆分「证据类型 / 状态」；看板补复盘阶段；验证报告区分总结论（三值）与逐条结论（四值）。
- **脱敏与诚实性**：校验器与被测定数据不再内嵌参考项目产品名与具体规模；三个案例显式标 `evidence_level: unavailable`，残余风险列改为「当时状态（截至案例时点）」。
- **分发一致性**：`files` 补齐 evidence / tests；README 结构与 registry 说明对齐实际包。

## 1.0.0 — 2026-11-06

初版：单一 `cordis.patch.yml` + 长人格段（六阶段协议、门禁纪律、证据三件套、人工签认边界）。无技能、无模板、无案例。
