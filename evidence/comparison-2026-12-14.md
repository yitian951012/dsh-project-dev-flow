# 同类项目对照（读取日期 2026-12-14）

> 用途：README「定位」与「不做清单」的证据底稿。每行事实来自该项目的 README 或仓库页面，读取日期见标题。
> 证据级别：`external`——链接可访问，但内容会变化；本文件不复制其内部数字，只记录形态与机制差异。
> 引用规则：本文件是「当时的对照」，不是「今天仍然成立」的承诺；竞品改版后需重新核对。

## 1. 对照表

| 项目 | 形态 | 本插件借鉴的点 | 本插件明确不跟随的点 |
| :--- | :--- | :--- | :--- |
| [github/spec-kit](https://github.com/github/spec-kit) | 规格驱动开发工具包（SDD / 缺陷修复 / 想法评估三个独立入口） | 独立入口而非强制长链；`implement → converge` 收敛环；每项目一次的 constitution | 六层能力分层（extension / preset / workflow / overlay / bundle / catalog）——宿主未提供等价扩展点，改名不产能力 |
| [obra/superpowers](https://github.com/obra/superpowers) | 可组合、自动触发的 Agent Skills 方法集 | `description` 精确匹配任务即可触发；技能只写协议不写手册 | subagent 驱动的开发流水线——执行权在宿主，插件不越权编排 |
| [sherwinvishesh/clara](https://github.com/sherwinvishesh/clara) | 仓库内 markdown 看板 + CLI + Web + MCP + 库 | 单一操作注册表供多入口共用；`doctor` 体检；Agent 不能把自己的工作移到 done；性能与体积预算进 CI | 多 Agent 调度、REST/MCP 第二入口、多协议同步——本插件只服务 DSH 一个宿主 |
| [PerryLink/dsh-decision-record](https://github.com/PerryLink/dsh-decision-record) | DSH 生态：把会话转成架构决策记录 | 显式 Boundary 节（它不做什么）；输出是草稿而非判决；确定性、不调模型 | 用模型生成决策——决策必须由人签认 |
| [throuth/dsh-plugins](https://github.com/throuth/dsh-plugins) | DSH 生态插件 monorepo（thinking-guard、superagent） | 兼容性声明 + 「DSH 升级可能打破，升级前跑测试」的显式提醒 | 工单状态机、注意力漏斗、双评审等编排能力 |

## 2. 逐项事实与出处

| 事实 | 出处 | 读取日期 |
| :--- | :--- | :--- |
| spec-kit 把 SDD、bug fixing、idea assessment 作为**独立入口**，并声明「这些是独立入口，不是强制阶段」 | <https://github.com/github/spec-kit> | 2026-12-14 |
| spec-kit 的 SDD 流程为 constitution → specify → plan → tasks → implement → converge，并提示「重复 implement 与 converge 直到报告 Converged」 | 同上 | 2026-12-14 |
| spec-kit 提供 extension / preset / workflow / workflow overlay / bundle / catalog 六层能力 | 同上 | 2026-12-14 |
| superpowers 以可组合、自动触发的 Agent Skills 组织开发方法，覆盖 spec 引导、分块设计签认、red/green TDD 与 subagent 驱动 | <https://github.com/obra/superpowers> | 2026-12-14 |
| clara 的护栏：agent 不能把自己的工作移到 done、不能改评审人、不能自行信任命令；仓库配置里的命令需人确认，命令变更要重新确认 | <https://github.com/sherwinvishesh/clara> | 2026-12-14 |
| clara 用一套操作注册表支撑 CLI / Web / MCP / REST / library 五个入口，并把性能与体积做成 CI 预算门禁 | 同上 | 2026-12-14 |
| dsh-decision-record 声明自己是「给人编辑的草稿，不是判决」，误报可接受；README 有独立 Boundary 节 | <https://github.com/PerryLink/dsh-decision-record> | 2026-12-14 |
| throuth/dsh-plugins 声明「依赖宿主内部实现与实验性 API，DSH 升级可能打破，升级前先看兼容性说明并跑测试」 | <https://github.com/throuth/dsh-plugins> | 2026-12-14 |

## 3. 本插件的差异化

| 能力 | 本插件 | 对照结论 |
| :--- | :--- | :--- |
| 证据绑 commit | 每条「通过」要求命令 + exit code + commit | spec-kit 记录产物但不强制绑 commit |
| 看板分层 | `derived`（导入器独占）/ `overlay`（人写）分离，`ifRev` 乐观锁，Agent 禁置 done | clara 有类似护栏（agent 不能移到 done） |
| 来源锁 | `sources.lock.json` 对源文档做 sha256 登记 | 对照项目未见等价机制 |
| 阶段深度 | 直达 / 标准 / 完整三档，减流程不减证据 | spec-kit 用独立入口达到相近效果 |

## 4. 使用约定

1. 本表只用于回答「为什么这样设计」，不作为竞品能力背书。
2. 引用竞品能力时必须带读取日期；超过 6 个月未复核的条目按过期处理。
3. 竞品若新增与本插件冲突的机制，先在 `docs/02_入口_决策登记.md` 登记，再改实现。
