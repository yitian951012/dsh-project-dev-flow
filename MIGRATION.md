# 升级、备份与回滚指南

这份指南帮你安全地换版本：先判断要不要升，再备份、安装、确认结果；要退回旧版时，也告诉你“换回程序”和“恢复数据”各自能做什么。

> 当前版本：**4.0.3**。从 [GitHub Release v4.0.3](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.3) 下载 `yitian951012-dsh-project-dev-flow-4.0.3.tgz` 安装；**npm 上 4.0.3 由 GitHub Actions 在正式 Release 发布时自动通过 OIDC 可信发布并生成来源证明**（不需要本地手动 `npm publish`）。4.0.1 仍可从 [GitHub Release v4.0.1](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.1) 或 npm 精确安装，4.0.0 仍可从 [GitHub Release v4.0.0](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.0) 或 npm 精确安装。4.0.3 与 4.0.1 的看板数据和用法兼容，详见 [CHANGELOG](CHANGELOG.md)。第一次安装看 [README](README.md)；日常操作看 [用户使用手册](detail/DETAIL.md)；发布回读见 [证据索引](evidence/README.md)。

## 1. 先看：我该用哪个版本？

- **环境要求**：DSH `>=0.2.3-alpha.3`（只设最低版本，不设最大适配版本）；本次已校验运行时：`0.4.0-rc.2`，已验证 Node.js `24.22.3`（要求 `^24.22.3 || >=26.13.1`）。`0.2.3-alpha.2` 及更早会被拒绝；高于下界的新版本（包括 0.4.0 及以后版本）按无上限下界准入，但不代表每个未来版本都逐版实测过。

| 你现在的情况 | 建议装什么 | 怎么装 |
| :--- | :--- | :--- |
| 在用 4.0.0 或更早版本，DSH 是 `0.4.0-rc.2` 或更新 | **4.0.3** | 下载 v4.0.3 Release 的 tgz，或 `dsh plugin --profile <你的 profile> add @yitian951012/dsh-project-dev-flow@4.0.3`（见第 4 节） |
| 仍在 DSH `0.3.0-rc.4`，想装公开版 | **4.0.0** | 下载 v4.0.0 Release 的 tgz，或 npm 精确安装 `@yitian951012/dsh-project-dev-flow@4.0.0`（见第 4 节） |
| 想用 npm 自动安装 | **4.0.3** | `@yitian951012/dsh-project-dev-flow@4.0.3`（由正式 GitHub Release 自动发布并带来源证明） |
| 还在用 DSH `0.3.0-rc.2`，暂时不升级宿主 | 可以继续用 `3.9.0` | 从 npm 精确安装 `@yitian951012/dsh-project-dev-flow@3.9.0`；它更旧，不含之后的适配和改进 |

## 2. 从 4.0.1 升到 4.0.3，以及 4.0.0 升到 4.0.1

- **4.0.3（正式发布）**：在 4.0.1 基础上并入 4.0.2 候选的看板五开放队列、工作流/风险/文档来源视图，并新增卡片「详情」只读抽屉与 `GET /project-board/source` 原文上下文（DEC-045）；不改变看板 schema v1，不自动迁移数据。从 GitHub Release v4.0.3 下载 tgz 或 npm 精确安装 `@yitian951012/dsh-project-dev-flow@4.0.3`。
- **4.0.2（未单独发布，内容已并入 4.0.3）**：看板新增未归类/待归属常驻行、只读映射诊断、五开放队列、工作流/风险/文档来源视图；不改变看板 schema v1，不自动迁移数据。
- **移除 DSH 最大适配版本**：`engines.dsh` 由带最大上界的范围改为 `>=0.2.3-alpha.3`，只保留最低版本要求；当前已校验 DSH `0.4.0-rc.2`（DEC-046：0.4.0-rc.2 仅新增 POSIX 新建文件权限指南，插件运行时零改动；上游 0.4.1-alpha.2 仅作预检，不写入已验证运行时）。只要 DSH 底层没有完全重构，高于下界的版本按准入处理（不逐版实测）。
- **用法和数据不变**：看板仍是 schema v1，已有项目绑定、备注、移列和 `docs/` 都不需要迁移；4.0.0 的阶段顾问与自动咨询行为不变。升级后新开一个会话即可。
- **详细兼容说明**：见 [4.0.3 / DSH 0.4.0-rc.2 兼容核对](evidence/compat-4.0.3-dsh-0.4.0-rc.2.md) 与 [4.0.1 适配证据](evidence/compat-4.0.1-dsh-0.4.0-rc.1.md)。

### 4.0.0 相对 3.9.1 的变化（仍适用）

- **新增可选的阶段顾问**：可以请 Agency 的专家或专家团在阶段开始时给参考意见。默认 `off`（关闭），需要你另外安装并启用 `@michengai/dsh-agency-agents@1.6.0`，再在 profile 里配置 `expertAdvisor.mode` 才会用。不配置就和以前一样，不会叫专家、不会产生相关耗时或额度。
- **自动咨询由宿主负责触发**：如果选了 `mode: auto`，你用 `/project-*` 进入阶段时系统会自动咨询一次，把顾问材料交给助手；不会依赖助手记得调用工具。每个会话每个阶段默认只问一次，失败/超时不重试。
- **原来的看板用法不变**：看板格式仍是 schema v1，已有项目绑定、备注、移列和 `docs/` 都不需要迁移。升级后新开一个会话即可。
- **详细配置和边界**：阶段顾问怎么配、 `suggest` 与 `auto` 的区别、自定义专家团怎么写，看 [用户使用手册 · 阶段顾问](detail/DETAIL.md#阶段顾问可选但很实用)；真实桌面验证记录看 [4.0.0 证据](evidence/compat-4.0.0-dsh-0.3.0-rc.4.md)。

如果你是从更早的 3.9.0、3.3.1 或 2.x 升上来，也会一并获得 3.9.1 的 rc.4 适配和看板写入改进：取消操作时不会留下写了一半的看板；看板/文档路径必须在项目目录内；损坏的看板不会被当空文件覆盖。日常用法不变，按第 3 节先备份即可。

## 3. 升级前：先备份，给自己留后路

升级程序本身通常不会删数据，但把程序换回旧版不会帮你恢复数据，所以先留一份能恢复的副本。

1. **备份看板文件**：默认是项目里的 `.dsh/project-board/board.json`。它包含文档内容和你的备注、移列、版本记录，**不是可以随手删的缓存**。如果你用过自定义清单 `manifest.json`，按清单里的实际路径备份；拿不准就把整个 `.dsh/project-board/` 文件夹复制一份。
2. **顺手备份历史快照**：如果存在 `.dsh/project-board/.board.history/`，也一并复制，里面的最近快照能帮你找回写入前的状态。
3. **可选：备份项目绑定列表**：`<profile>/plugin-data/yitian951012.dsh-project-dev-flow/projects.json`。丢了只是要重新绑定，不会丢项目文件。
4. 把备份放到项目目录之外或你信任的版本库里。备份时尽量不要同时让 Agent 或多个页面写看板。你的 `docs/` 按项目自己的版本管理维护即可，插件不会改写它。

## 4. 升级到 4.0.3，或已发布的 4.0.1 / 4.0.0

1. 先完成第 3 节备份；如果打算随时回滚，也可以把现在在用的旧版安装包或版本号记下来。
2. **升级到 4.0.3（面向 DSH `0.4.0-rc.2` 及更新版本）**：从 [GitHub Release v4.0.3](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.3) 下载 `yitian951012-dsh-project-dev-flow-4.0.3.tgz`，然后安装：

   ```bash
   dsh plugin --profile <你的 profile> add <下载文件的绝对路径>
   ```

   也可以直接用 npm 精确安装：

   ```bash
   dsh plugin --profile <你的 profile> add @yitian951012/dsh-project-dev-flow@4.0.3
   ```

   安装后在 Plugins 详情里应看到版本 **4.0.3**。不熟悉命令的话，可以在 DSH 的 Plugins 面板用本地安装，指向下载好的 tgz。4.0.3 包含 4.0.2 候选的全部看板改动，4.0.2 未单独发布。
3. **升级到 4.0.1（面向 DSH `0.4.0-rc.1` 及更新版本）**：从 [GitHub Release v4.0.1](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.1) 下载 `yitian951012-dsh-project-dev-flow-4.0.1.tgz`，然后安装：

   ```bash
   dsh plugin --profile <你的 profile> add <下载文件的绝对路径>
   ```

   也可以直接用 npm 精确安装：

   ```bash
   dsh plugin --profile <你的 profile> add @yitian951012/dsh-project-dev-flow@4.0.1
   ```

   安装后在 Plugins 详情里应看到版本 **4.0.1**。不熟悉命令的话，可以在 DSH 的 Plugins 面板用本地安装，指向下载好的 tgz。
4. **已发布 4.0.0（面向 DSH `0.3.0-rc.4`）**：从 [GitHub Release v4.0.0](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.0) 下载 `yitian951012-dsh-project-dev-flow-4.0.0.tgz` 安装，或运行：

   ```bash
   dsh plugin --profile <你的 profile> add @yitian951012/dsh-project-dev-flow@4.0.0
   ```

   4.0.0 的发布包仍带最大适配上界，在 `0.4.0-rc.1` 上会被版本门禁拒绝；要在 0.4.0-rc.1 上使用请装 4.0.1。`@3.9.1` 仍可精确安装，但它不含 4.0.0 的阶段顾问，也没有 0.4.0-rc.1 适配。

5. **升级完以后新开一个会话。** 会话模式在创建时确定，旧会话不会自动切换。

从很老的 1.x/2.x/早期 3.x 升上来也一样：先备份，再直接装目标版本（4.0.3、4.0.1 或 4.0.0）。旧版规范生成的 schema v1 看板仍可读；如果新版说看板或清单结构无效，先保留原文件，按提示修复或从备份恢复，不要强行重建覆盖。

## 5. 升级后怎么确认一切正常？

不用记内部测试数字，看用户能感知的地方：

- Plugins 已安装列表或详情里显示版本 **4.0.1**（或公开版 **4.0.0**）。如果还看到旧版本号，先确认 profile 里装的是新包，再重启 DSH 或新开会话；旧会话不会自动切换。
- 新开一个会话，模式选择里有 **「项目开发流程」**；选中后输入框工具行出现流程图标，点开显示「本会话已启用」。
- 点左侧「更多」→ **「项目看板」** 能正常打开；原来绑定的项目、备注和移列都还在，刷新或重开后仍能读到。
- 改了 `docs/` 后仍会提示文档有新改动，并能同步；你仍然只能在界面上点「调整 → 标记完成」来确认完成。
- 如果你配置了阶段顾问：流程图标面板里会多出「阶段顾问」区；`mode: off`（默认）时显示未启用说明；`suggest` 会显示推荐并等你确认；`auto` 在用 `/project-*` 进入阶段时会自动咨询一次。不确定怎么配，就先别配，保持默认关闭。

遇到旧版本号或入口不见了：先检查安装命令用的包、重启 DSH 或新开会话，不要用删除看板的办法“修”。

## 6. 回滚与恢复数据

### 6.1 先分清：换回程序 ≠ 恢复数据

- **回滚程序**：把插件换回旧版本。它**不会**还原看板文件、备注/移列、项目绑定或已经生成的初始台账。
- **恢复项目数据**：用第 3 节的备份把某个项目的看板文件放回去。只换回旧版程序时，如果旧版能正常读当前数据，一般不用恢复数据；只有文件损坏、旧版不认或你想回到升级前状态时才恢复。

### 6.2 退回 4.0.0（已发布）

4.0.1 和 4.0.0 的看板数据格式同为 schema v1。4.0.0 仍带最大适配上界，只适用于 DSH 0.3.0-rc.4 及更早受支持版本；如果当前已升级到 DSH 0.4.0-rc.1，退回 4.0.0 会被版本门禁拒绝。退回步骤：

```bash
# 先卸载或替换当前插件，再精确安装 4.0.0
dsh plugin --profile <你的 profile> add @yitian951012/dsh-project-dev-flow@4.0.0
```

也可以用 [GitHub Release v4.0.0](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.0) 的 tgz 本地安装。更早的 3.9.1 没有阶段顾问功能；如果你在 4.0.x 里配置过 `expertAdvisor`，退回 3.9.1 后那段配置不生效，不影响看板；想彻底干净可以删掉它。安装后新开会话，确认模式、看板和项目绑定即可。

### 6.3 退到更早版本

- npm 上仍可能有 `3.9.0`、`@3.3.1` 等精确版本，但它们更旧，缺少之后的适配和加固，不推荐在 DSH 0.4.0-rc.1 或 0.3.0-rc.4 上日常使用；只在你明确需要旧行为且已备份时临时回退。
- `3.8.0` 只在你曾经保存过它的 Release 附件时可用；更早的 2.x 属于历史线，不建议作为现在的通用回滚目标。历史改动看 [CHANGELOG](CHANGELOG.md)。

### 6.4 从备份恢复看板（需要时）

1. 先退出 DSH，或至少关掉看板并停止任何 Agent/命令行写入；把当前有问题的文件另存一份，避免二次损失。
2. 找到项目的 `board.json`（默认 `.dsh/project-board/board.json`；用过自定义清单就按清单/绑定里的实际路径），用备份中的整个 `board.json` 放回去。不要只恢复一部分，否则可能丢失你的备注和移列。
3. 想恢复更早的写前状态，可以把 `.dsh/project-board/.board.history/` 里对应快照复制到看板路径，同时保留当前副本；不要直接删历史目录。
4. 如果绑定列表也没了：把备份的 `projects.json` 放回 `<profile>/plugin-data/yitian951012.dsh-project-dev-flow/projects.json`，或者重新在「项目看板 → 绑定项目」登记。重新绑定不会重写已有台账。
5. 重启 DSH，新开会话并打开看板，核对项目名、卡片、备注/移列和版本号 `rev`。如果提示清单或结构无效，说明备份和当前版本对不上：先停在原文件，人工对照项目文档版本或历史快照。

> 不是每次升级都必须回滚；但**升级前复制整个看板数据**、出现异常先停止写入并另存当前文件，是最稳妥的习惯。

## 7. 给自动化脚本/集成方的提醒

只通过界面用的用户可以跳过这一节。如果你直接调用 `project_board` 工具、HTTP 接口或导入脚本，请遵守：

- `move` / `patch` / `undo` / `import` 必须带 `ifRev`（用你上次读到的当前版本号）；**第一次导入传 `ifRev: 0`**。版本已变会返回 `409 conflict`，不会覆盖别人的修改。界面会自动带上版本。
- 写操作可以带 `opId` 用于幂等重试；同一个 `opId` 用在不同的目标或内容上会返回 `409 idempotency_conflict`，只有真正重放才按幂等成功处理。
- `actor='agent'` 的 `move` 不能把卡设为 `done`，`undo` 也不能把卡恢复成 `done`；越权会返回 `403 forbidden_done`。最终完成由人在界面确认。
- 调用前已被取消时直接返回 `{ok:false, code:'aborted'}`，不读不写；等锁时被取消会尽快返回 `aborted`，不写盘、不增加版本号。调用方应把 `aborted` 当作取消，而不是写入成功。
- 文档、看板和配置文件必须位于项目真实根目录内，指向项目外会被拒绝。看板数据格式仍是 schema v1，不需要批量改字段。
- 4.0.0 新增的阶段顾问工具 `project_experts` 默认不注册；`mode:auto` 时宿主会在显式 `/project-*` 阶段入口自动执行咨询并注入顾问材料。子代理/专家调用阶段顾问会被拒绝（`caller-not-root`），写看板会被拒绝（`forbidden_delegated`）。完整契约见 [compatibility.json](compatibility.json)、[4.0.1 适配证据](evidence/compat-4.0.1-dsh-0.4.0-rc.1.md) 与 [4.0.0 证据](evidence/compat-4.0.0-dsh-0.3.0-rc.4.md)。

更早的 rc.4 兼容记录见 [evidence/README.md](evidence/README.md)；维护者验证命令在 [AUTHORING.md](AUTHORING.md#10-维护与验证维护者参考)。
