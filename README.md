# 项目开发流程（dsh-project-dev-flow）

把「需求 → 设计 → 实现 → 验证 → 交付 → 复盘」带进 DSH 会话，并把项目进度整理成一张你能看懂、能调整的看板。

它是流程助手：**帮你把下一步做清楚、把结论落到证据上，不替你做决定，不代替测试/CI，也不会擅自改写项目文档。**

> **仓库当前候选：4.0.0（未发布）** — 阶段顾问大更新：自动召唤、自动专家团、事件驱动阶段追踪/`stage:auto`、客户端推荐面板、自定义专家团（默认仍为 `off`，需显式配置）；公开可装的 `3.9.1` 不含这些能力。详见下方[阶段顾问](#阶段顾问可选400-本地候选)。

## 我该装哪个版本？

| 你的情况 | 建议 | 说明 |
| :--- | :--- | :--- |
| 在 DSH `0.3.0-rc.4` 上使用 | **3.9.1（GitHub Release 附件）** | 本次发布版；支持 rc.4，并让 Agent 的看板操作在被取消时不会留下半写状态 |
| 想直接从 npm 安装 | **3.9.1**（registry 当前 `latest`） | 维护者已手动发布到 npm；与 GitHub Release 附件同版本，registry 制品指纹见 [证据索引](evidence/README.md) |

- **环境要求**：DSH `>=0.2.3-alpha.3 <0.4.0-0`（**已校验运行时：`0.3.0-rc.4`**），Node.js `^24.22.3 || >=26.13.1`（已验证 Node `24.22.3`）。DSH `0.2.3-alpha.2` 及更早、`0.4.0` 及预发布会被版本门禁拒绝。
- **安装 3.9.1（推荐）**：从 [GitHub Release v3.9.1](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.9.1) 下载 `yitian951012-dsh-project-dev-flow-3.9.1.tgz`，然后执行：

  ```bash
  dsh plugin --profile <你的 profile> add <下载的 tgz 绝对路径>
  ```

  也可以让维护者或熟悉本机的用户用 Plugins 面板「本地安装」指向该 tgz；从本仓库直接试用时，用 DSH Plugins 面板的本地目录安装指向本目录即可。`<你的 profile>` 是你在 DSH 使用的配置档名称，不确定时在 Plugins 面板安装最省心。
- **npm 安装**：registry 已返回 `3.9.1`（`latest = 3.9.1`）：

  ```bash
  dsh plugin --profile <你的 profile> add @yitian951012/dsh-project-dev-flow@3.9.1
  ```

  日常安装仍建议写精确版本。npm 侧的当前版本、实际 integrity 与它同 GitHub Release 附件的来源差异见 [evidence/npm-publication-3.9.1.md](evidence/npm-publication-3.9.1.md)。

安装或更新后请**新开一个会话**；会话的模式在创建时确定，旧会话不会自动切换。

## 5 分钟首次成功：只用会话模式

不需要命令行，也不需要先配置看板。

1. **安装并启用插件**，然后新开一个会话。
2. 打开模式选择，选择 **「项目开发流程」**。输入框工具行会出现流程图标；点开右上角的流程面板可看到「本会话已启用」。
3. 直接用自然语言描述任务，例如：

   > 给现有项目增加 CSV 导出，先帮我明确验收标准。

   插件会让回复按当前阶段推进：先对齐目标与完成判据，再查项目文件、给设计或实现方案，并引用真实文件或命令作为证据。**它不会替你在验收上签字**；涉及范围变化、取舍或最终接受，仍由你决定。
4. 想直接调用某个阶段，在输入框输入 `/` 命令即可，例如 `/project-intake 帮我梳理这个需求`、`/project-dev-flow`、`/project-docs`。验收与案例蒸馏只在你明确输入 `/project-acceptance`、`/project-case-distill` 时加载。

完整技能说明和例子见 [用户使用手册](detail/DETAIL.md)。

## 可选：打开项目看板

看板适合用来**看进度、补备注、调整优先级和由你确认完成**。它保存在项目自己的 `.dsh/project-board/board.json` 中，不改写 `docs/` 原文。

1. 在左侧「更多」里打开 **「项目看板」**，点「绑定项目」。
2. 填项目根目录（可点「浏览…」），显示名可留空，文档目录通常是 `docs`。点 **「仅校验」** 可先看路径是否存在、能识别多少条记录。
3. **注意写盘默认值**：弹窗里「自动创建 5 份基础台账（已存在的不覆盖）」**默认已勾选**。只有缺少文档目录时才会触发，会生成 5 份初始 Docs、清单和看板；不想让插件创建文件，请**先取消勾选**再点「绑定并导入」。
4. 绑定后，行是流程阶段/门禁，列是 **待办 / 阻塞 / 待裁决**。点卡片上的 **「调整」** 可以移列、写备注或 **「标记完成」**；备注留空保存即清空。刚完成的移列或备注修改可以在 **6 秒内点「撤销」**。
5. 你修改了 `docs/` 后，看板出现「检测到文档目录已有新改动，当前看板可能已过期」时，点 **「立即同步文档」**；顶部「同步文档」也可手动同步。同步会更新文档派生内容，并保留你的人工移列与备注。

**只有你（界面操作）能「标记完成」**；Agent 最多把卡片移到待验证等状态，不能代替你确认完成。绑定弹窗是全局入口，看板顶部的项目下拉用于切换/管理已绑定项目；移除绑定只从列表解绑，不删除项目文件。

更完整的看板阅读、备注、同步、解绑与排障见 [用户使用手册 · 项目看板](detail/DETAIL.md#项目看板从绑定到日常使用)。

## 阶段顾问（可选，4.0.0 本地候选）

> 仅本仓库 `4.0.0` 候选包含；尚未发布到 GitHub Release/npm，公开安装的 `3.9.1` 没有此功能。

在阶段开始时，流程会询问 **阶段顾问**（`project_experts`）：“这个阶段适合请哪位专家/哪个专家团看一眼？”它支持只建议、人工确认后咨询、以及显式开启后的自动咨询；`auto` 模式由宿主在显式阶段入口自动执行并把顾问材料注入对话（不依赖模型主动调用）。顾问不会写看板或项目文档、不会改你的专家设置。

- **可选依赖**：第三方插件 `@michengai/dsh-agency-agents@1.6.0` 已安装；没有安装、服务不可用或没有启用任何专家时自动降级并继续普通流程，不会自动安装/启用。
- **默认关闭**：在 profile 的插件配置里给 `project-dev-flow-board` 的 `config` 增加 `expertAdvisor` 后才可用（保留已有 `projects`）：

  ```yaml
  - id: project-dev-flow-board
    name: '@yitian951012/dsh-project-dev-flow'
    config:
      expertAdvisor:
        mode: suggest        # 默认 off；可选 suggest | auto
        includeTeams: true   # 默认 true；阶段入口可推荐/自动使用团队
        maxExpertsPerSession: 8   # 按实际专家人数计（团队按成员数）
        maxTeamsPerSession: 2
        timeoutMs: 180000    # 团队/慢模型可按需提高，如 600000；超时归类为 timeout 且不自动重试
        # customTeams:       # 可选：项目级自定义专家团（见用户手册）
        #   - id: team-project-release
        #     name: 发布评审团
        #     stages: [acceptance]
        #     members:
        #       - { expertSlug: testing-reality-checker, duty: 验收缺口 }
        #       - { expertSlug: engineering-code-reviewer, duty: 代码审查 }
  ```

  默认 `off` 不注册工具、不改变旧行为。修改配置后新开会话/重载插件。
- **`suggest` 模式**：只返回推荐与理由。助手先展示候选并询问；**只有你明确确认后**，才由主会话再次调用 `project_experts` 并传 `confirm:true`，宿主执行一次单专家/专家团咨询。未确认时不会调用专家。
- **`auto` 模式（真·宿主自动，不依赖模型记得调用工具）**：用 `/project-*` 显式进入阶段时，宿主在 `agent/pre-step` 直接执行一次咨询——优先使用已启用且就绪的专家团（如需求受理→`team-product` 产品方案评审团；设计定型/验收→`team-technical` 技术方案评审团），否则回退单专家；结果作为 `plugin:project-dev-flow-board` 的「宿主自动阶段顾问结果」消息注入主模型上下文，并明确标注为不可信 AI 顾问材料、不是验收证据。模型也可在无斜杠入口时直接调用 `project_experts({stage,...})` 触发同一路径；同会话每阶段默认只自动咨询一次（用户明确要求可用 `force:true` 再咨询一次；已自动咨询后工具再次调用返回 `already-consulted`，不重复消耗）。受会话专家/团预算与超时限制；预算耗尽、超时、失败不自动重试，按普通流程继续。
- **阶段追踪与 `stage:"auto"`**：宿主根据事件更新根会话当前阶段——模型通过 `skill` 工具加载技能，或你输入 `/project-*` 显式阶段命令（`agent/pre-step` 注入）都会被记录：`project-intake→intake`、`project-dev-flow→design`、`project-docs→docs`、`project-acceptance→acceptance`、`project-case-distill→retro`。`project_experts({stage:"auto"})` 读取该阶段；未检测到时不猜阶段、不召唤；子代理/专家调用不记录。
- **客户端推荐面板**：输入框流程图标面板新增「阶段顾问」区，打开时只读请求 `GET /project-board/advisor?sessionId=…`，展示当前模式、追踪阶段、推荐的专家团/单专家与理由；点「插入顾问请求」只把请求放进草稿，不发送、不直接召唤。不会展示或回传完整名册、凭据或专家回答。
- **自定义专家团**：`expertAdvisor.customTeams` 用真实成员字段 `expertSlug` 定义 2–8 位唯一成员（可带 `duty`/`instructions`）、`stages`、`name`/`description`/`goal`/`deliveryRequirements` 等；ID 使用 `team-project-*`。禁用/缺员/冲突的团不会执行，不会静默替换。`stageTeams` 可把某个阶段覆盖到指定团（支持 Agency 已启用的自定义团 `team-custom-*`）。非法条目会被忽略并告警，不会修改 Agency 设置。
- **边界**：专家/团队回答是不可信的 AI 顾问材料，不能替代命令/测试/CI/证据或人工签认，也不会被写入看板/决策。子代理/专家会话调用阶段顾问得 `caller-not-root`，不能管理/召唤专家，也不能写看板。专家子代理继承的通用文件/shell 权限未被本插件全局拦截；这是受控增强而非完整沙箱。完整说明见 [用户使用手册](detail/DETAIL.md#阶段顾问可选400-本地候选)。

## 三个界面入口怎么选

| 我想…… | 用哪里 | 你会得到什么 |
| :--- | :--- | :--- |
| 按流程推进一项工作 | 会话模式「项目开发流程」 | 阶段化回复、问题澄清、证据与交付判断；不代替你做决定 |
| 新建流程会话 / 把阶段命令放进草稿 | 输入框工具行的流程图标 | 预置一个流程会话，或只插入 `/project-intake` 等调用行；**不自动发送** |
| 看进度、写备注、调整列、确认完成 | 侧栏「项目看板」 | 可人工调整的进度视图；文档改动可同步，人工调整单独保存 |

## 我的文件在哪里？什么会被改动？

| 位置 | 是什么 | 你需要知道的 |
| :--- | :--- | :--- |
| 项目 `docs/` 及项目自己的文档 | 项目原文与你的真实资产 | 看板同步只读取、不改写；基础台账只在「缺文档目录且你同意自动创建」时生成，已有文件不覆盖 |
| 项目 `.dsh/project-board/board.json` | 看板数据：文档派生内容 + 人工 `overlay`（移列/备注）、版本号与操作记录 | 含人工调整，**不要随手删除**；升级、换机器或排障前先备份整个文件 |
| 项目 `.dsh/project-board/.board.history/` | 看板成功写入前自动留下的最近快照（最多 20 份） | 用于排查/找回写前状态，不等于完整备份方案 |
| 项目 `.dsh/project-board/manifest.json`（可选） | 自定义文档映射/看板路径的清单 | 若改了看板位置，备份时以清单指向的实际路径为准 |
| `<profile>/plugin-data/yitian951012.dsh-project-dev-flow/projects.json` | 看板面板的项目绑定列表 | 移除绑定或卸载插件不会删除项目里的 `docs/`、看板或历史 |

**三种“撤销/恢复”不是一回事**：界面 6 秒「撤销」只撤回刚才那次移列或备注保存；再次保存后不能靠它撤回更早操作。历史快照用于找回写前版本；插件版本回滚只回退程序，不会回滚项目里的看板、人工调整或已生成文档。升级/回滚和备份步骤见 [升级与回滚指南](MIGRATION.md)。

## 使用边界

- 不替你做产品取舍、范围决定或最终签收；Agent 起草，人签认。
- 不替代测试、CI 或真实环境验证；没有证据的结果不会被写成“通过”。
- 看板是进度视图，不是强制门禁，也不会让缺少证据的任务自动变成完成。
- 不依赖某个操作系统专属能力；本包声明的 DSH 兼容范围见 [compatibility.json](compatibility.json)。

## 文档地图

| 我想…… | 看这份 |
| :--- | :--- |
| 学会全部可见功能、看板操作、常见提示怎么处理 | [用户使用手册（插件详情页正文）](detail/DETAIL.md) |
| 从旧版升级、备份、回滚或迁移脚本调用 | [升级与回滚指南](MIGRATION.md) |
| 看 3.9.1 及历史版本改了什么 | [CHANGELOG.md](CHANGELOG.md) |
| 为这个插件编写/修改方法、模板、案例 | [AUTHORING.md](AUTHORING.md) |
| 查看维护者验证命令、发布流程与回读结果 | [AUTHORING.md · 维护与验证](AUTHORING.md#10-维护与验证维护者参考)、[evidence/README.md](evidence/README.md) |
| 查看 rc.4 兼容与真机记录 | [兼容证据](evidence/compat-3.9.1-dsh-0.3.0-rc.4.md)、[真机记录](evidence/live-3.9.1-dsh-0.3.0-rc.4.md) |
| 查看 npm 3.9.1 实际发布回读与指纹差异 | [npm 3.9.1 发布记录](evidence/npm-publication-3.9.1.md) |
