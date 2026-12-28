---
name: project-acceptance
description: 验收与交付：需要逐条判定是否通过、准备验收或交付交接、复核证据是否过期时使用。
whenToUse: 需要判定某项是否通过、准备验收或交付交接、或需要复核已有证据是否过期时。
disable-model-invocation: true
version: 1.0.0
review_after: 2027-06-01
---

# 验收与交付

## 何时使用

- 交给用户一条「完成了」的结论之前，必须执行验收判据；本技能只在用户显式调用时加载，未加载则按 `methods/evidence-and-acceptance.md` 的判据执行并标注「技能未加载」。
- 需要把一批判据逐条判定为通过 / 失败 / 未验证。
- 需要交付交接包，或复核历史证据是否仍可作为现状。

## 输入

- 验收判据集合与其归属层（单测 / 接口 / 端到端 / 人工）。
- 项目 profile 的命令与证据有效期 {{evidence:ttl}}。
- 待验收的 {{commit:head}} 与实现方提交的证据（若有）。

## 阶段顾问（可选）

仅当 `project_experts` 工具存在且可用时，调用一次 `project_experts({ stage: "acceptance", task: "<目标、约束、相关路径的最小摘要>" })`：
- 返回 `decision:"suggest"`：向用户展示 `candidates`（优先专家团，其次单专家）的名称、成员/角色与理由，说明这是 AI 顾问意见、可能耗时并耗额度；**只有用户明确确认后**，才可再次调用 `project_experts({ stage: "acceptance", task: "…", confirm:true })` 一次，不得在未确认时召唤。
- **auto 模式**：若用户以 `/project-*` 显式进入阶段，宿主已在 pre-step 自动执行一次咨询，并把结果作为来源 `plugin:project-dev-flow-board` 的「宿主自动阶段顾问结果」消息注入上下文；看到该消息时不要再次调用 `project_experts`，直接读取其中 `status` 与回答并核验、汇总、如实披露未返回项；若没有该消息且工具可用，再按上面调用一次。工具返回 `availability:"already-consulted"` 表示宿主已自动咨询过，不要重试。
- 返回 `decision:"invoked"`（mode=auto 或已确认的 suggest）：工具已按配置调用既有 Agency 工具完成单专家/专家团咨询；读取 `consultation` 的 `status` 与 `answer`/`members`，把返回内容汇总为“顾问意见”，明确它是不可信的 AI 参考、非验收证据；`partial`/`error`/`timeout`/`aborted` 要如实说明，不自动重试，不改写成“通过”。
- 返回 `decision:"none"` 或降级：按普通流程继续；不得绕过工具直接召唤专家或专家团。专家团/单专家的真实 ID、成员与预算由工具处理，不要自行编造。
- 顾问意见不得改变本技能的判据、停止条件或人工签认，不写入 docs/board/决策；不要自动启用专家或修改用户/Agency 设置。

## 步骤

1. 方法按节读：`node <技能base>/../../scripts/section.mjs evidence-and-acceptance 2 3`（不要用读文件工具整份读，同一文件本会话不重复读）；证据要素见 `references/evidence-chain.md`，判据或白名单被动过时用同法读 `design-and-invariants` 的 §2–§3 做变异复核。
2. 逐条判据确定可执行命令（{{command:verify}} / {{command:test}} / {{command:e2e}} / {{command:build}}）；未配置 → 记「未验证」，不编造命令。
3. 在同一 {{commit:head}} 上跑；跨 commit 的证据必须标注差异，不得混用。
4. 反证优先：先跑最可能红的用例；红了记录最小复现与失败细节，按 `references/red-item-triage.md` 处置。
5. 一条「通过」= 判据编号 + 五要素（命令原文 + exit code + {{commit:head}} + 时间 + 输出摘要），完整定义见 `references/evidence-chain.md`（六项最小要素）；缺任一即降为「未验证」。
6. 未执行的写「计划，未跑」；降级或替代验证如实标「降级验证」，不得说成真实产出。
7. 交付口径固定顺序：结论先行 → 证据 → 剩余风险 → 人工签认项。
8. 签认：agent 只起草验收记录，{{role:approver}} 签认；证据超过 {{evidence:ttl}} 或 commit 变更需重跑。

## 输出

- 验收记录表：判据编号 / 命令 / exit code / commit / 结论。
- 未验证与未跑清单，含缺什么要素。
- 剩余风险与残余问题（含不修的项与理由）。
- 签认待办：需要谁签、签什么。

- 产出一份 [验证报告](../../templates/verification-report.md) 与 [WBS 验收行](../../templates/wbs-acceptance.md)；**默认写入现有证据目录/SUMMARY 或现有 WBS 行，不默认在 `docs/` 顶层新建独立报告；确需新建先过文档准入并说明为什么不能并入。**

## 停止条件

- **收敛判据全部满足**：通过数 = 收集数、未验证 = 0（或逐项写明缺口与接受人）、本轮无新增红项、判据集合未被修改、同一 commit 复跑一致 → 可交付记录；收敛过程填 `../../templates/converge-log.md`，不另设进度表。
- 出现红项 → 回阶段 3 修复，按 `references/red-item-triage.md` 处置；连续两轮出现新增红项 → 停下重判档位与判据，不继续堆轮次。
- 证据过期、commit 变更、或关键命令未配置 → 回阶段 4 重跑，不出交付结论。
- 输出是**草稿**：agent 只起草，签认归 {{role:approver}}；误报可接受，改到能签为止。

## 常见错误

- 没有 commit 的「通过」；把不同 commit 的证据拼成一组。
- 改测试、改判据、改守卫让红变绿。
- 未跑写成「通过」，或把降级验证写成真实产出。
- 代签，或把「草稿已写」说成「已签认」。
- 写「100% 完成」，而非「候选完成 + 证据链 + 剩余风险」。
