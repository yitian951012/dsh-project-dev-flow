# 项目开发流程（dsh-project-dev-flow）

一个面向 DSH 的开发流程插件，把「需求 → 设计 → 开发 → 验证 → 交付 → 复盘」整套工程习惯带进对话里，并把项目台账投影为可读写的进度看板。

当前仓库版本：**3.9.1（DSH `0.3.0-rc.4` 适配候选；本地验证通过，未发布 npm/tag/push）**。上一个公开版本 `3.9.0` 已有 GitHub Release `v3.9.0` 并由维护者发布到 npm（当前 npm `latest = 3.9.0`）。安装后，DSH 会多出三个入口：

1. **会话模式「项目开发流程」**：按阶段推进任务，要求每条结论都附带命令输出、文件路径等实际证据，不替你拍板或签字。
2. **输入框快捷按钮**：在任意会话输入框左侧点开，可新建/启用流程会话，或把 5 个阶段技能的 `/命令` 插入草稿（只预置，不自动发送）。
3. **侧栏「项目看板」**：按流程节点展示项目进度；人工可拖拽或快捷调整卡片、备注并 6 秒撤销，所有调整只写 `board.json` 的 `overlay` 层，不改写 `docs/` 原文。

> 本插件只是流程助手，不替代项目自己的工程文档，也不会强制拦截你的操作；真正的门禁仍在项目的测试、CI 与人工确认上。

---

## 1. 快速开始

### 环境要求

- **DSH**：`>=0.2.3-alpha.3 <0.4.0-0`（**已校验运行时：`0.3.0-rc.4`**；Node `24.22.3`。区间是准入范围，不代表区间内每个版本均已实机认证；rc.1 / rc.2 的历史证据保留不改）
- **Node.js**：`^24.22.3 || >=26.13.1`（`24.x` 需 `24.22.3+`，`26.x` 需 `26.13.1+`）

### 安装与版本状态（截至 2026-12-15）

- **npm 实际状态（2026-12-19 回读）**：`latest = 3.9.0`、`legacy = 2.1.2`。直接执行不带版本的 `dsh plugin --profile <profile> add @yitian951012/dsh-project-dev-flow` 解析到 **3.9.0**（rc.2 口径），不包含本仓库 3.9.1 的 rc.4 适配与工具协作取消。
- **3.9.1（当前仓库候选，未发布）**：适配 DSH `0.3.0-rc.4`；仅在本地通过自动化、隔离烟测与真机功能面检查，未 push、未建 tag/Release、未上传 npm。
- **3.9.0（公开版本）**：annotated tag `v3.9.0` → commit `0a729df`；[GitHub Release v3.9.0](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.9.0) 附件 4188513 bytes / SHA-256 `52d66960…`。维护者已手动发布到 npm，registry 实测 `gitHead = 57aace5…`、integrity `sha512-Y7Ju…`，与 tag 附件不是同一打包产物；实际回读与来源差异见 [evidence/npm-publication-3.9.0.md](evidence/npm-publication-3.9.0.md)。

### 三步用起来

1. 在 DSH 的 Plugins 面板启用本插件（本地验证选择本包目录）。
2. 新开一个会话，在模式选择器中选择 **「项目开发流程」**（或点击输入框左侧流程图标新建）。
3. 直接描述要做的事，或输入 `/project-` 选择对应阶段技能。

---

## 2. 功能介绍

### 2.1 输入框快捷入口

在会话输入框左侧工具行点击流程图标，弹出快捷面板：

- **新建流程会话**：空白会话可原地切换为「项目开发流程」并保留草稿；已有对话则新建流程会话，把当前草稿复制过去（附件不随行，不自动发送）。
- **插入阶段技能**：点击任意技能，把对应 `/命令` 插到输入框第一行，发送前可继续编辑。未启用本流程模式的会话中按钮自动禁用。

**客户端行为说明（rc.2 起，rc.4 复核仍适用）**：`startSession()` 返回 `void`，异步创建/草稿失败由宿主 Workspace notice 呈现；插件调用成功后乐观收起面板。同步抛错仍保留面板并在 footer 显示原因。`adjudicating / submitting / sending` 三个只读阶段都会自动收起面板。

### 2.2 五个阶段技能

插件内置 5 个技能。前 3 个可由模型按场景自动调用，后 2 个只能由你通过 `/命令` 手动触发：

| 技能命令 | 适用场景 | 触发方式 |
| :--- | :--- | :--- |
| `/project-dev-flow` | 接手新项目、跨阶段推进或需要项目适配 | 自动 / 手动 |
| `/project-intake` | 新需求、范围/契约/验收标准变更 | 自动 / 手动 |
| `/project-docs` | 文档散乱、索引/生命周期/漂移治理 | 自动 / 手动 |
| `/project-acceptance` | 准备交付、核对证据是否齐全 | 仅手动 |
| `/project-case-distill` | 将真实交付或排障过程沉淀为复用案例 | 仅手动 |

### 2.3 侧栏项目看板

侧栏「项目看板」按项目内 `.dsh/project-board/manifest.json` 解析出的 `docsRoot` / `boardPath` 读写；未配置清单时才回退默认 `docs/` 与 `.dsh/project-board/board.json`。同时为 Agent 提供 `project_board` 工具。

#### 写入不变量（3.9.0 加固；3.9.1 增补工具协作取消）

- **CAS 全覆盖**：`project_board` 的 `move / patch / undo / import` 与全部 HTTP 写路由都必须携带 `ifRev`；版本不符返回 `409 conflict`。**首次导入传 `ifRev: 0`**。界面导入会自动携带当前 rev。
- **幂等指纹**：同一 `opId` 只在请求指纹一致时返回幂等成功；同一 `opId` 用于不同卡片、动作或导入内容返回 `409 idempotency_conflict`。
- **Agent 禁置 done**：Agent 既不能直接 move 到 `done`，也不能通过 `undo` 把卡片恢复为 `done`；`done` 由人在界面确认或允许的人工操作完成。
- **单写者存储**：目录锁 `.board.lock/` 带 owner PID、心跳与回收门；存活持有者不会因锁“年龄大”被抢占。写盘采用同目录唯一临时文件 + 原子 rename；**成功后**才保存 `.board.history/board.<rev>.json` 写前快照（最多 20 份），失败不会留下新快照或递增 rev。
- **严格校验**：损坏的 `board.json`、非整数 rev、缺字段/错类型条目一律 `schema_error`，不会被当作空看板覆盖；损坏或同 `opId` 冲突的旧文件也不会被静默重置。
- **路径边界**：`docs`、`board` 与清单路径同时做词法 + 真实路径（junction / symlink）包含检查；越界 board 的读取与写入都返回 `422 manifest_path_outside_root`，显式越界 docs 在验证/绑定/铺底前被拒绝。
- **清单健壮性**：`schemaVersion: 1` 但字段类型错误的清单标为 `invalid` 并给出原因；导入结构化返回 `422 manifest_invalid`，不再抛原始 `TypeError`。`tables[].file` 支持相对 `docsRoot` 的子目录路径。
- **CLI 同源**：`import-board.mjs` 不再自写盘，统一调用存储层 `importIntoBoard`，保留写前快照、严格读与 CAS。
- **rc.4 工具协作取消**：`project_board` 的 `execute(args, exec)` 观察 `exec.signal`；调用前已取消直接返回 `{ok:false,code:'aborted'}` 且不读写，等锁期间 abort 可及时取消并释放等待，取消前不写盘。输出仍声明 `output.schema + render`；省略 `host` 表示仅本地主机、省略 `isConcurrencySafe` 表示独占调度，符合 rc.4 `ToolDefinition` 默认语义。

#### 界面与绑定

- **界面写操作**：拖拽或卡片菜单移列、编辑/清空备注、6 秒撤销条、搜索过滤、已完成/未映射抽屉、Drift 提示、移除绑定与解锁提示。
- **绑定弹窗**：默认只登记 profile 注册表；只有勾选「缺目录时自动创建基础台账」时才会在文档目录缺失时创建 5 份基础台账与默认清单，失败绑定会清理本次创建的文件。并发绑定在同一注册表锁内串行，不再丢项。
- **迟到响应隔离**：切换项目/刷新会使旧视图代次失效，旧项目的迟到导入或写入响应不得覆盖当前选中项目的看板、rev 或撤销条。
- **配置与数据位置**：面板绑定写入 `<profile>/plugin-data/yitian951012.dsh-project-dev-flow/projects.json`；升级或卸载不会自动删除项目内 `.dsh/project-board/board.json`。**不要删除含人工 `overlay / journal / rev` 的 board 当作“清理缓存”**；如需删除先备份并确认没有需要保留的调整。
- **多工作区回退**：未显式配置项目时，主面板按 rc.2 的 `useSessions`（`retainedBy.mainView > 0`）→ `useWorkspaces` 的 `sessionIds` 归属推导当前工作区；无查看中的会话时，仅单工作区可无歧义回退，多工作区不猜。推荐始终显式绑定项目。

#### 看板数据命令

以下脚本属于**本插件包**，请在插件包根目录（源码 checkout 或已安装的插件包目录）运行，`--root` 指向被管理的目标项目，不是直接在被管理项目根目录里运行：

```bash
# 从目标项目 docs/ 派生/更新看板（锁内派生、强制 CAS、保留 overlay/rev/journal、成功后保存写前快照）
node scripts/import-board.mjs --root <目标项目绝对路径>

# 只读检查看板是否与 docs 一致（损坏看板也会报错）
node scripts/import-board.mjs --root <目标项目绝对路径> --check

# 只读适配检查 / 写入映射清单（不写 board）
node scripts/adapt-project.mjs --root <目标项目绝对路径>
node scripts/adapt-project.mjs --root <目标项目绝对路径> --write

# 仅当项目缺 docs/ 时生成 5 份基础台账（已存在文件跳过；--write 才落盘）
node scripts/scaffold-docs.mjs --root <目标项目绝对路径> --write
```

> CLI 导入会在锁外先严格读取当前 rev 再以该 `ifRev` 进入存储层；其他进程若同时修改，CLI 会返回 `conflict` 并拒绝覆盖，重跑即可。`--out` 只允许落在项目根内，可覆盖越界的 `manifest.boardPath`。

手写配置示例与自定义 `manifest.json` 的 `stageMap` 说明沿用原格式：

```yaml
- id: project-dev-flow-board
  name: '@yitian951012/dsh-project-dev-flow'
  config:
    projects:
      - root: E:/dsh-workspace/项目管理
      - root: D:/work/other-project
        docs: spec   # 可选；仅显式写出的 docs / board 才优先于 manifest
```

---

## 3. 使用边界

### 3.1 不做清单（Boundary）

| 不做 | 原因 | 替代方案 | 重启条件 |
| :--- | :--- | :--- | :--- |
| **不做门禁** | 不拦截工具调用、不阻断写盘、不做 CI 替身；门禁权威在项目自身 | 目标项目测试、CI 与人工确认 | 宿主开放可拦截工具调用的 policy hook |
| **不做独立任务编排器** | 不内置队列/调度器；preset 可按宿主能力透传子代理工具，但插件自身不自行派生子代理或编排多 Agent | 宿主 workflow / 子代理工具 | 宿主开放稳定编排 API 且出现真实需求 |
| **不做第二事实源** | 不改写 `docs/`，不把看板当真相；看板只是 `docs/` 的投影 | `project_board` 的 `import` 从 docs 重建 | 永不——这是性质约束 |
| **不做独立 CLI** | `npm run doctor` / `verify` / `import-board.mjs` 已覆盖同等能力；只加一两个子命令的 `bin` 属于半死功能 | 现有 npm scripts 与 `scripts/` 入口 | 出现非 DSH 宿主，或批量运维出现真实需求 |

> 本表约束**插件本身**；目标项目的不做清单由该项目维护，插件只提供格式与归口规则（见 `methods/intake-and-decision.md`）。

### 3.2 兼容性（DSH 0.3.0-rc.4）

| 项 | 值 |
| :--- | :--- |
| `engines.dsh` | `>=0.2.3-alpha.3 <0.4.0-0` |
| 已校验运行时 | `0.3.0-rc.4`（Node `24.22.3`；证据 `evidence/compat-3.9.1-dsh-0.3.0-rc.4.json`、真机 `evidence/live-3.9.1-dsh-0.3.0-rc.4.md`） |
| 拒绝 | `0.2.3-alpha.2` 及更早（低于下界）；`0.4.0` 及其预发布（高于上界） |
| 机器可读契约 | `compatibility.json`——工具 execute/output/host/signal、tools.restrict、webServer、锁/CAS、技能目录、四个客户端槽位与 rc.4 复核的客户端假设 |
| 升级前必跑 | 维护者侧 `node scripts/verify.mjs` 与 `node scripts/smoke-profile.mjs`（需本包 devDependencies） |
| rc.4 真机功能面 | **Computer Use 已验**：真实 rc.4 桌面窗口显示插件详情 v3.9.0 徽标；侧栏看板只读显示 `rev 6 / 150 条` 与 drift；输入框面板显示已启用/五阶段/仅手动，点需求受理只插入草稿、Ctrl+Z 清空且未发送；当前会话真实 `project_board projects` 只读调用成功。rc.2 的历史全量写入 E2E（绑定/导入/move/patch/undo/drift/sync/解绑）保留在 `evidence/live-3.9.0-dsh-0.3.0-rc.2.md`，写入不变量由自动化套件覆盖 |
| 仍未验证 | 逐像素视觉回归、完整 WCAG/无障碍审计、系统级拖拽压力测试、真实模型技能路由成功率、工具 token、rc.4 上重新执行完整临时项目写入 E2E、3.9.1 发布 |

**客户端契约（rc.2 起，rc.4 复核保持）**：四个槽位统一走 `ctx.slots.inject(name, () => ctx.slots.register(...))`，随槽位声明/折叠自动挂载与释放；`startSession` 按 `void` 处理；工作区回退不读取不存在的 `activeWorkspaceId`；`profileContext` 从主上下文读取，webServer 只是可选传输层。rc.4 源码依据、工具协作取消与未验证边界见 `evidence/compat-3.9.1-dsh-0.3.0-rc.4.md`。

### 3.3 协作约定

1. **项目自身规范优先**：目标项目已有工程手册或同名技能时，以项目自身为准。
2. **重大决策与签认归人**：范围变更、契约调整与最终验收签字只能由人决定，Agent 只整理与起草。
3. **如实报告未验证项**：没有实际跑通的检查直接写「未验证」，不用静态绿灯冒充运行时证明。
4. **宿主工具面**：定时任务工具 `tool-schedule` 默认禁用；工作流/子代理等能力由宿主与 preset 配置决定。

---

## 4. 目录结构与维护（开发者参考）

```text
dsh-project-dev-flow/
├── index.js                    # Host 入口：project_board 工具、/project-board/* 路由与路径/绑定校验
├── client/client.js            # Web 静态入口：侧栏看板、详情标签、输入框快捷面板（无构建步骤）
├── compatibility.json          # 机器可读宿主契约与验证范围
├── cordis.patch.yml            # preset + 技能目录 + 看板插件挂载
├── skills/                     # 5 个技能及参考资料
├── methods/                    # 5 份通用工程方法（按节读取）
├── templates/                  # 11 份 Markdown 模板 + board-manifest.example.json
├── cases/                      # 3 份参考案例
├── schema/                     # board / manifest / preset 数据契约
├── scripts/                    # 导入、存储、锁、路径守卫、注册表、脚手架、doctor、verify、发布证据
├── tests/                      # 单元、契约、加固回归与作者侧集成测试
└── evidence/                   # 各版本验证/兼容/发布证据
```

维护与检查命令（均在插件包根目录运行，需要先 `npm ci` 安装 `yaml@2.9.1`）：

```bash
npm ci
npm test                                    # 全量包内测试（含 tests/hardening.test.mjs）
npm run verify                              # validate → sources → lock → patch → test → test:source → pack
npm run smoke:profile                       # 隔离 profile 中真实 dsh 安装/装配/卸载烟测（建议在一次性副本运行）
npm run doctor -- --root <目标项目>         # 只读体检（不写盘、不加锁）
node scripts/section.mjs <方法名> 2 3       # 按节读取方法文档的 §2–§3
npm run acceptance -- --profile <name>      # 真实会话验收，需要已配置模型凭据；本轮未自动执行
```

> 更多细节见 [插件详情页](detail/DETAIL.md)、[版本记录](CHANGELOG.md)、[升级指南](MIGRATION.md)、[内容编写规范](AUTHORING.md)、[证据索引](evidence/README.md)。
