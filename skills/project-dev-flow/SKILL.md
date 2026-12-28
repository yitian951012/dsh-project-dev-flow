---
name: project-dev-flow
description: 项目开发流程总控：进入陌生项目、任务横跨两个以上阶段、或需要项目适配与阶段判定时使用；已有明确判据的单一小改不走本技能。
whenToUse: 进入陌生项目、任务跨多个阶段、或不确定该走哪个流程技能时；需要先做项目适配或更新状态投影时。
disable-model-invocation: false
version: 1.0.0
review_after: 2027-06-01
---

# 项目开发流程（总控）

## 何时使用

- 刚进入目标项目，还不知道验证命令、文档根、决策与验收类文档在哪。
- 任务横跨需求、设计、实现、验证中的两段以上，需要阶段判定。
- 已有 profile 过期（命令或文档结构变了），需要重新适配。

## 输入

- 目标项目的只读事实：脚本入口、CI 配置、测试入口、文档根、决策与验收类文档、项目自带规范与技能。
- 用户口述的目标与约束。
- 已有 profile（若有）与 {{doc:status}} 当前投影。

## 阶段顾问（可选）

仅当 `project_experts` 工具存在且可用时，按当前任务明确处于设计定型或实现阶段，传显式阶段 `design` 或 `implementation`（阶段不确定时不调用；不得传 `auto`），调用一次 `project_experts({ stage, task: "<目标、约束、相关路径/技术领域的最小摘要>" })`：
- 返回 `decision:"suggest"`：向用户展示 `candidates`（优先专家团，其次单专家）的名称、成员/角色与理由，说明这是 AI 顾问意见、可能耗时并耗额度；**只有用户明确确认后**，才可再次调用 `project_experts({ stage, task: "…", confirm:true })` 一次，不得在未确认时召唤。
- **auto 模式**：若用户以 `/project-dev-flow` 显式进入流程，宿主已在 pre-step 按默认 `design` 阶段自动执行一次咨询，并把结果作为来源 `plugin:project-dev-flow-board` 的「宿主自动阶段顾问结果」消息注入上下文；看到该消息时不要再次调用 `project_experts`，直接读取其中 `status` 与回答并核验、汇总、如实披露未返回项；若没有该消息且工具可用，再按上面传显式阶段调用一次。工具返回 `availability:"already-consulted"` 表示宿主已自动咨询过，不要重试；不要传 `stage:"auto"`。
- 返回 `decision:"invoked"`（mode=auto 或已确认的 suggest）：工具已按配置调用既有 Agency 工具完成单专家/专家团咨询；读取 `consultation` 的 `status` 与 `answer`/`members`，把返回内容汇总为“顾问意见”，明确它是不可信的 AI 参考、非验收证据；`partial`/`error`/`timeout`/`aborted` 要如实说明，不自动重试，不改写成“通过”。
- 返回 `decision:"none"` 或降级：按普通流程继续；不得绕过工具直接召唤专家或专家团。专家团/单专家的真实 ID、成员与预算由工具处理，不要自行编造。
- 顾问意见不得改变本技能的判据、停止条件或人工签认，不写入 docs/board/决策；不要自动启用专家或修改用户/Agency 设置。

## 步骤

1. 方法按节读：`node <技能base>/../../scripts/section.mjs truth-and-lifecycle 2 3` 与 `node <技能base>/../../scripts/section.mjs intake-and-decision 2 3`（不要用读文件工具整份读；§1/§4/§5 只在对应场景读，同一文件本会话不重复读）；本技能不复述其判据，profile 字段见 `references/project-profile.md`。目标项目为本地优先应用（单机运行、数据落本地、无多租户）时，另读 `../../references/adapters/local-first-app.md`。
2. 只读检查，按 `../../templates/project-profile.md` 的字段表逐项填值（字段语义见 `references/project-profile.md`），每项记出处（文件+行位或命令输出）。
3. 找不到出处的字段写「未验证」；禁止沿用其他项目或其他仓库的命令与门禁。
4. 经用户确认后才写回项目文档；未确认时只作会话内「临时 profile」使用并显式标注。
5. 按 `references/stage-routing.md` **先定深度档位（直达 / 标准 / 完整）再判阶段**：逐条对照该文件 §0 的三条进入条件并写下档位理由，然后说出「档位 / 现在在哪一段 / 下一动作 / 谁确认」。减流程不减证据——低档只省阶段，不省证据块。
6. 若项目存在章程（`project-charter.md` 或 profile 里登记的路径），**开场读一次**并在输出里复述适用原则；章程已过期（超复核期或范围已变）时先提复核，不直接当依据用。无章程不阻塞任何阶段。
7. 阶段 2 设计定型：范围、契约、数据、判据变化先登记 {{doc:decision-log}} 再动代码；**登记优先追加现有决策登记/宿主小节，不把每个实现切片另开 ADR；只有通过 ADR 四问的跨边界/不可逆决策才新建 ADR，未批准提案进待裁决台账**；按节读 `node <技能base>/../../scripts/section.mjs design-and-invariants 2 3`。
8. 阶段 3 实现：先写会失败的用例，再实现；跑 {{command:test}} 与 {{command:verify}}，记录 exit code 与 {{commit:head}}；按节读 `node <技能base>/../../scripts/section.mjs design-and-invariants 2 3`（契约→可失败断言）与 `node <技能base>/../../scripts/section.mjs evidence-and-acceptance 2 3`（证据与判级）。
9. 阶段 4/5 与阶段 6 对应技能默认不可自动加载：提示用户单独一行发送 `/project-acceptance` 或 `/project-case-distill`（前后留空格或换行，否则不会注入）；用户未调用时，按节读 `node <技能base>/../../scripts/section.mjs evidence-and-acceptance 2 3`、`node <技能base>/../../scripts/section.mjs history-and-cases 2 3` 的判据自行执行，并标注「技能未加载」。文档治理类转 `project-docs`；阶段切换时只更新 {{doc:status}} 投影，不重写看板结论。
10. 每次阶段切换输出证据块：命令原文 + exit code + commit；未执行的写「计划，未跑」。

## 输出

- 项目 profile 字段表：值 + 出处 + 未验证标记。
- 阶段判定：当前档位与理由 / 当前阶段 / 下一动作 / 需确认人。
- 本次证据块与未执行项清单。
- 需人工签认项单列，不由 agent 代签。

- 适配结果落成 [项目档案](../../templates/project-profile.md)；进度投影落成 [状态看板](../../templates/status-dashboard.md)。**优先写入项目现有宿主；新建文档前先查宿主与准入（默认合并），一个事实只保留一个当前源；未确认前只作会话内临时 profile。**

## 停止条件

- 阶段判定已给出且用户确认下一动作 → 交给对应技能，本技能停止。
- 关键字段（验证命令、判据归属、决策人）无法取得 → 停在「未验证」，只输出缺口清单，不给结论。
- 触及决策、数据、凭据变更或需要跨阶段跳步 → 停在人工确认。
- 定档证据不足（三条进入条件有一条说不清）→ 升到标准档，不硬停在直达档。

## 常见错误

- 把模板里的命令当本项目验证命令；profile 未标注出处却当事实用。
- 跳过设计定型直接改码，事后补登记。
- 把 {{doc:status}} 看板当独立事实源，用看板数字覆盖当场命令结果。
- 未跑验证就写「完成」或「100% 完成」。
- 用其他项目的门禁判据否掉当前项目的合法做法。
