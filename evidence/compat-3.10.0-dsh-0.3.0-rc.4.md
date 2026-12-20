# 兼容与实现证据：3.10.0 / 阶段顾问 M0–M2（本地候选，未发布）

> 日期：2026-12-20（Asia/Shanghai）。依据 DEC-027 与 8 位专家评审后的 v2 规划；**仅本地候选，未推送、未建 tag/Release、未上传 npm**。机器可读副本：[compat-3.10.0-dsh-0.3.0-rc.4.json](compat-3.10.0-dsh-0.3.0-rc.4.json)。

## 1. 交付范围（按修订后的 M0–M2）

| 里程碑 | 已实施 | 关键位置 |
| :--- | :--- | :--- |
| M0 契约/安全边界 | 子代理/专家身份识别 `origin=subagent` 或 `delegationDepth>0`；`project_experts` 对委托调用者返回 `caller-not-root` 不读名册；`tools/pre-execute` 拒绝委托调用者使用 Agency 召唤/管理工具（8 个工具名）；`project_board` 对委托调用者只读，写操作 `403 forbidden_delegated` 且不改文件/rev | `scripts/expert-advisor.mjs`、`index.js`、`tests/expert-advisor.test.mjs` |
| M1 只读路由 MVP | 新 `project_experts(stage, task?)`：阶段矩阵（单专家）+ Agency 1.6.0 可选服务窄适配器（只调用 `catalog()` 查询，校验专家/启用/冲突，返回本地化 `callableName`）；类型化降级；默认 `mode: off` 不注册工具/guidance；仅 `suggest` 可用；`auto`/非法值失败关闭为 `off` | `scripts/expert-advisor.mjs`、`index.js`、`tests/expert-advisor.test.mjs` |
| M2 显式阶段人工确认协议 | 五个 `skills/*/SKILL.md` 加入无副作用顾问步骤：仅当工具可用时按显式 stage 调用；`decision: suggest` 时展示推荐与理由并询问；**只有用户明确确认后**主会话才可调用既有 `summon_expert` 一次；`none`/降级/拒绝按原流程继续；专家回答是不可信顾问材料，不作验收证据，不写 docs/board/决策；未开放自动召唤/团队 | `skills/*/SKILL.md`、`index.js` guidance、`tests/compatibility.test.mjs` |

## 2. 阶段映射（默认单专家，可运行时禁用/缺失降级）

| 阶段 | slug | 本地化名称（Agency 1.6.0 zh 资产） |
| :--- | :--- | :--- |
| intake | `product-manager` | 产品经理（PM） |
| design | `engineering-software-architect` | 软件架构师 |
| docs | `engineering-technical-writer` | 技术文档工程师 |
| acceptance | `testing-reality-checker` | 现实检验者 |
| retro | `testing-workflow-optimizer` | 工作流优化师 |
| implementation（仅任务关键词命中其一，否则不推荐） | `engineering-codebase-onboarding-engineer` / `engineering-database-optimizer` / `engineering-devops-automator` / `engineering-frontend-developer` / `engineering-backend-architect` / `engineering-code-reviewer` | 代码库入职引导工程师 / 数据库优化师 / DevOps 自动化师 / 前端开发者 / 后端架构师 / 代码审查员 |

**真实目录资产核对**：读取已安装 `@michengai/dsh-agency-agents@1.6.0` 的 `assets/agency-agents-zh`，共 **331** 份 persona 文件；以上 **11/11** 个映射 slug 全部存在且中文名称与表一致。此核对确认目录资产与 slug 名称，不等同于真实运行时召唤成功。

**关键契约修正（专家评审）**：Agency 内部服务对象同时含 `saveCustom` / `setEnabled` / `remove` 等写方法——本插件只通过窄适配器调用 `catalog()` 查询，不持有/不传递服务对象给模型，不调用写方法，不缓存名册；团队 ID 为 `team-product`/`team-technical`、成员字段 `expertSlug`、团队未启用默认空；本版不使用自动团队。

## 3. 测试与验证

- 自动化：`tests/expert-advisor.test.mjs` **11 条**覆盖：配置归一（off/suggest/auto/非法）、阶段矩阵与实现关键词、不缓存/每次重读、局部化 `callableName`、缺失/异常/不兼容/零启用/禁用/缺失/冲突/无效条目降级、不泄露异常原文/路径、不回显 task、取消/非法/委托调用不读服务、不调用写方法、`off`/`auto` 不注册工具、`suggest` 注册与卸载释放、guidance/schema、工具 execute/render、委托权限守卫与看板写拒绝。
- 完整 `node scripts/verify.mjs --json`（工作树候选，提交前）：**exit 0**，`dshVersion=0.3.0-rc.4`、`node=v24.22.3`；validate / sources(39) / lock / patch / test **365/365** / test:source **2/2** / pack **209 files** 全过（包面为候选树 dry-run，非已发布 tgz；字节数随证据文本变化，不冻结）。
- 回归范围：保留 3.9.1 的 353 条旧测试（新增 advisor 11 条 + compatibility 1 条，共 365）；未删除/弱化既有断言。
- 新 advisor 测试连续运行 10 次：**0 失败**（稳定性检查）。
- 隔离 profile 烟测（一次性副本 + 临时 DSH_HOME + 真实 rc.4 CLI）：**exit 0，12 项通过**（安装 bundle、依赖记录、dump-config、preset 装配、模式名、tool-schedule 禁用、三簇未声明+base-only 根行、卸载、preset 消失）；随后清理了副本，不覆盖真实模型/工具调用。

## 4. 安全与边界（未越界声明）

- 适配器只调用查询函数；`ctx.get` 在每次 `advise` 时重新读取服务，不缓存、不改设置、不自动启用/安装。
- `suggest` 绝不自动调用专家；工具只返回 `decision: suggest|none`，不调用子代理/团队引擎。
- `caller-not-root` 与 `forbidden_delegated` 依赖 DSH 会话 header 字段（rc.4 ASAR 源码核对：子代理 `origin:'subagent'`、`delegationDepth` 递增）；无 header 的旧调用/测试 fail-open 以兼容既有主调用，真实运行时应保留 header。
- 专家回答被明确标为不可信顾问材料；技能/guidance 不允许写 docs/board/决策、不允许代替测试或人工签认。
- **残余权限风险（如实披露）**：本插件只拦截委托调用者对 Agency 专家管理/召唤工具的使用，并把 `project_board` 写操作限制到主会话；未全局拦截通用 `subagent`/`subagent_fork` 或文件/shell 写工具（避免影响其他插件/会话的合法子代理行为）。专家子代理仍继承宿主通用文件、shell 权限，Agency 的 `expertFilter` 自身只禁用六个专家工具；因此“顾问只读”目前是行为协议 + 部分权限守卫，并非完整沙箱。这也是本版不开放自动召唤/自动团队的原因之一。

## 5. 明确未验证 / 后置

- **未在 3.10.0 上做真实模型会话实测**：触发率、推荐精确率、用户确认率、盲评有用度、延迟/成本均未测量；专家评审提出的指标仅供后续试点使用。
- **未取得真实组合 profile 中 `ctx.get('agencyAgentsLibrary')` 的活体证据**：本次证据来自 Agency 1.6.0 打包源码的 `ctx.reflect.provide`/`catalog()` 结构静态核对、单元夹具与真实目录资产核对，未在隔离 profile 里跑活体工具调用。已尝试建立临时组合 profile（本插件 + Agency 1.6.0 + expertAdvisor.mode=suggest）并运行 headless，但自定义 profile 在模型启动前因 `MISSING_CREDENTIAL`（provider route `deepseek-official` 无 API key）退出，未发生任何工具调用；临时 profile 与临时 DSH_HOME 已清理。此为探针环境凭据缺失，不是功能失败，也不计入验证通过。
- **未做 3.10.0 的真机 GUI 复测**；`evidence/live-3.9.1-dsh-0.3.0-rc.4.md` 是 3.9.1/工作区 3.9.0 源码的历史证据，不能外推 3.10.0。
- **自动召唤、自动专家团、事件驱动阶段追踪、客户端推荐面板、自定义专家团**均未实现（DEC-027 明确后置）；自动/团队需先有宿主级调用预占、超时/取消/恢复、真实成员计数与权限门禁。
- **未推送/未发布**：3.10.0 不推送 GitHub、不建 tag/Release、不执行 npm publish；3.9.1 公开制品与证据保持不变。
