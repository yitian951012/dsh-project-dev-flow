# 项目开发流程（dsh-project-dev-flow）

一个面向 DSH 的开发流程插件，把「需求 → 设计 → 开发 → 验证 → 交付 → 复盘」整套工程习惯带进对话里。

安装后，DSH 会多出三个入口：
1. **会话模式「项目开发流程」**：按阶段推进任务，要求每条结论都附带命令输出、文件路径等实际证据，不替你拍板或签字。
2. **输入框快捷按钮**（`3.0.1`）：在任意会话输入框左侧点开，可一键新建流程会话，或把 5 个阶段技能的 `/命令` 插入草稿。
3. **侧栏「项目看板」**（`3.0.0` 起只读，`3.1.0` 支持 `overlay` 写操作）：按流程节点展示项目进度，支持拖拽或点击调整卡片列位、记录备注与 6 秒撤销，只写 `overlay` 层而不改写 `docs/` 原文。

> 本插件只是流程助手，不替代项目自己的工程文档，也不会强制拦截你的操作；真正的门禁仍在项目的测试、CI 与人工确认上。

---

## 1. 快速开始

### 环境要求

- **DSH**：`>=0.2.3-alpha.3 <0.4.0-0`（已校验运行时：`0.3.0-rc.1`；`0.2.3-alpha.2` 及更早版本会被版本门禁拒绝）
- **Node.js**：`^24.22.3 || >=26.13.1`（`24.x` 需 `24.22.3` 及以上，或 `26.13.1` 及以上）

### 安装

- **从 npm 安装已发布版本（`latest = 3.2.0`，含看板写通道与输入框入口）**：
  ```bash
  dsh plugin --profile <profile> add @yitian951012/dsh-project-dev-flow
  ```
- **安装指定旧版或源码开发版**：请在 DSH 的 Plugins 面板选择「本地目录安装」并指向本包目录，或通过 GitHub 源安装：
  ```bash
  dsh plugin --profile <profile> add github:yitian951012/dsh-project-dev-flow
  ```

> **版本状态**：npm `latest = 3.2.0`；`3.3.x` 已发布 GitHub Release 但尚未上传 npm，需要 `3.3` 的修复与新能力时请用上面的源码安装。
>
> **升级提示**：从 `2.x` 升级到 `3.0.x` 时，请先卸载旧版本再安装新版本；已经开启的旧会话会保留原来的模式，需要**新开一个会话**才会看到新工具和完整功能。

### 三步用起来

1. 在 DSH 的 Plugins 面板启用本插件。
2. 新建一个会话，在模式选择器中选择 **「项目开发流程」**（或在已有会话里点击输入框左侧的流程图标新建）。
3. 直接描述你要做的事，或输入 `/project-` 选择对应阶段的技能。

---

## 2. 功能介绍

### 2.1 输入框快捷入口（3.0.1）

在会话输入框左侧工具行中，点击流程图标会弹出一个快捷面板，包含两项功能：

- **新建流程会话**：点击后二次确认即可开启。如果当前是还没发过消息的空白会话，会直接把当前会话切换为「项目开发流程」模式并保留草稿；如果已有对话记录，会新开一个流程会话并把当前草稿复制过去（附件不会随行，也不会自动发送）。
- **插入阶段技能**：点击下方任意技能，会把对应的 `/命令` 插入到输入框第一行，方便你在发送前补充具体要求。
  - 仅在已启用「项目开发流程」模式的会话中可点；在普通会话中会自动禁用，避免发出无效命令。

> 面板不会替你发送消息，也不会在这个弹窗里打开看板（看板请从侧栏进入）。输入框入口本身不写项目数据；看板与项目绑定都按项目内的 `.dsh/project-board/manifest.json` 解析，默认 `docs/` 与 `.dsh/project-board/board.json` 仅作兜底（见 2.3）。

### 2.2 五个阶段技能

插件内置 5 个技能。前 3 个会在对话中由模型根据场景自动调用，后 2 个涉及验收判定与复盘归档，只能由你通过 `/命令` 手动触发：

| 技能命令 | 适用场景 | 触发方式 |
| :--- | :--- | :--- |
| `/project-dev-flow` | 接手新项目、梳理全局流程、按阶段推进开发 | 自动 / 手动 |
| `/project-intake` | 提新需求、调整范围、变更接口契约或验收标准 | 自动 / 手动 |
| `/project-docs` | 文档散乱、需要建立索引或排查文档与代码不一致 | 自动 / 手动 |
| `/project-acceptance` | 准备交付、核对验收清单、检查证据是否齐全 | 仅手动 |
| `/project-case-distill` | 将一次真实交付或排障过程沉淀为复用案例 | 仅手动 |

使用示例：`/project-acceptance 帮我核对这次版本是否满足交付条件`

### 2.3 侧栏项目看板（3.1.0 支持写操作）

侧栏的 **「项目看板」** 按项目内 `.dsh/project-board/manifest.json` 解析出的 `boardPath` / `docsRoot` 读写（未配置清单或字段缺省时才回退默认 `.dsh/project-board/board.json` 与 `docs/`），按阶段或状态展示待办、阻塞与待裁决项，同时为 Agent 提供 `project_board` 工具。

- **界面写操作（`3.1.0`）**：可直接把卡片拖到其他列，或点卡片右上角「调整」快捷移至「待办 / 阻塞 / 待裁决 / 标记完成」、添加或清空备注；支持搜索过滤、「已完成 / 未映射」抽屉查看与恢复、文档变更 Drift 提醒、下拉菜单移除绑定项目以及 **6 秒撤销条**，后台通过 `.board.lock` 文件锁、`ifRev` 乐观锁与 `.board.history/` 快照防止并发覆盖。
- **权限边界**：`project_board` 工具支持 `list / projects / move / patch / undo / import`，但 **Agent 禁止直接将卡片置为 `done`**（会返回 `forbidden_done`），必须由用户在面板确认完成。
- **不改写 `docs/`**：所有调整只写入 `board.json` 的 `overlay` 层（卡片上会标「已调整」），点顶部「同步文档」或重跑导入脚本时会保留你的 `overlay` 与历史记录。

#### 生成或更新看板数据

```bash
# 从项目 docs/ 派生看板数据（只识别匹配表头的台账；board 输出路径按 manifest.boardPath 解析，默认路径仅兜底）
node scripts/import-board.mjs --root <项目绝对路径>
```

> 旧版升级后建议先重跑一次导入；若项目用了自定义 `manifest.boardPath`，旧默认路径那份 `board.json` 可能是孤儿文件，`/project-board/board` 的 `drift.orphanBoard` 会给出候选路径，确认后再手动删除。

如果新项目还没有 `docs/` 目录，可以在看板的「绑定项目」弹窗中勾选自动生成基础台账，或手动执行：

```bash
# 生成 5 份最小基础台账（已存在的文件会自动跳过）
node scripts/scaffold-docs.mjs --root <项目绝对路径> --write
```

#### 管理多个项目

- **面板绑定（推荐）**：直接在看板顶部的项目切换器里选择目录并绑定，配置保存在用户 profile 的 `plugin-data` 中，升级插件不会丢失。绑定只登记项目根；文档目录不预填、不写死，读取时按项目的 `manifest.docsRoot` 解析，默认 `docs/` 与默认 `board.json` 仅作兜底。
- **手写配置（可选）**：也可以在 `<profile>/cordis.patch.yml` 中按如下格式声明（请勿写进插件包内的 `cordis.patch.yml`）；只有显式写出的 `docs` / `board` 才优先于 manifest。

```yaml
- id: project-dev-flow-board
  name: '@yitian951012/dsh-project-dev-flow'
  config:
    projects:
      - root: E:/dsh-workspace/项目管理
      - root: D:/work/other-project
        docs: spec   # 可选：自定义文档目录名
```

#### 自定义阶段映射（可选）

如果项目需要固定表格映射或将条目归类到指定阶段，可运行自检并生成 `.dsh/project-board/manifest.json`：清单里的 `docsRoot` / `boardPath` 可写相对项目根或绝对路径，但解析结果必须落在项目根内；显式 `docs` / `board` 配置优先于清单，默认值仅作兜底。

```bash
node scripts/adapt-project.mjs --root <项目绝对路径>          # 只读检查
node scripts/adapt-project.mjs --root <项目绝对路径> --write  # 写入映射清单
```

看板按 `docs/` 中识别到的阶段与门禁节点自动生成行（无节点时使用默认的 8 阶段 + 2 门禁），未归属到具体节点的条目不会强行显示为「未归属」行。

---

## 3. 使用边界

### 3.1 不做清单（Boundary）

本插件明确**不做**下面四件事。每条给出替代方案与「什么条件下会重启讨论」，避免读者按错误预期使用。

| 不做 | 原因 | 替代方案 | 重启条件 |
| :--- | :--- | :--- | :--- |
| **不做门禁** | 不拦截工具调用、不阻断写盘、不做 CI 替身；门禁的权威在项目自身 | 目标项目的测试、CI 与人工确认 | 宿主开放可拦截工具调用的 policy hook |
| **不做任务编排器** | 不派生子代理、不排队执行、不做多 Agent 调度面板 | 宿主的 workflow / 子代理工具 | 宿主开放编排 API |
| **不做第二事实源** | 不改写 `docs/`，不把看板当真相；看板只是 `docs/` 的投影 | `project_board` 的 `import` 从 docs 重建 | 永不——这是性质约束，不是能力缺口 |
| **不做独立 CLI** | `npm run doctor` / `verify` / `import-board` 已覆盖同等能力；只加一两个子命令的 `bin` 属于半死功能 | 现有 npm scripts 与 `scripts/` 入口 | 出现非 DSH 宿主，或出现批量运维的真实需求 |

> 与目标项目自己的「不做清单」分工：本表约束**插件本身**；目标项目的不做清单由该项目维护，插件只提供格式与归口规则（见 `methods/intake-and-decision.md`）。两处不双重记账。

### 3.2 兼容性

| 项 | 值 |
| :--- | :--- |
| `engines.dsh` | `>=0.2.3-alpha.3 <0.4.0-0` |
| 已校验运行时 | `0.3.0-rc.1`（证据 `evidence/compat-3.3.0-dsh-0.3.0-rc.1.json`） |
| 拒绝 | `0.2.3-alpha.2` 及更早（低于下界）；`0.4.0` 及其预发布（高于上界） |
| 机器可读契约 | `compatibility.json`——宿主服务、工具 API、webServer、技能目录、客户端槽位与 inject |
| 升级前必跑 | `node scripts/verify.mjs` 与 `node scripts/smoke-profile.mjs` |

> 本插件依赖的宿主面（工具注册、`webServer` 路由、技能目录、四个客户端槽位）属宿主契约，DSH 升级可能改变。**升级 DSH 后请先跑上面两条命令**，红项按 `MIGRATION.md` 回滚；`package.json` 的 `engines.dsh` 是版本裁决的唯一权威，本表只是摘要。

### 3.3 协作约定

1. **项目自身规范优先**：如果目标项目已有自己的工程手册或同名技能，以项目自身的为准。
2. **重大决策与签认归人**：范围变更、契约调整与最终验收签字只能由人决定，Agent 只负责整理和起草。
3. **如实报告未验证项**：没有可用测试命令或未实际跑通的检查，会直接标注「未验证」，不会用猜想代替。
4. **工具面说明**：插件默认关闭了定时任务工具（`tool-schedule`），如需开启可在 `cordis.patch.yml` 中移除对应的 `disabled: true`；工作流编排与子代理相关工具由宿主控制，如需关闭请在宿主 profile 中配置。

---

## 4. 目录结构与维护（开发者参考）

```text
dsh-project-dev-flow/
├── index.js              # Host 端入口：注册 project_board 工具与看板接口
├── client/client.js      # Web 端入口：侧栏看板与输入框快捷面板
├── compatibility.json    # 机器可读的宿主契约清单（CI 断言 + 升级前对照）
├── cordis.patch.yml      # 插件配置：声明 preset 与挂载包内技能
├── skills/               # 5 个技能及参考资料
├── methods/              # 5 份通用工程方法（按节读取以节省上下文）
├── templates/            # 9 份通用文档模板
├── cases/                # 3 份参考案例
├── schema/ & scripts/    # 数据校验、看板导入、脚手架与发布检查脚本
└── tests/ & evidence/    # 单元测试与各版本发布验证记录
```

常用开发与检查命令：

```bash
npm ci                                  # 安装开发依赖
npm run verify                          # 运行全量检查（包结构、来源、patch、测试、打包）
npm run smoke:profile                   # 在隔离 profile 中测试安装与卸载
npm run acceptance -- --profile <name>  # 真实会话验收（需 profile 已配置模型凭据）
node scripts/section.mjs <方法名> 2 3   # 按节读取方法文档的 §2–§3
```

> 更多细节见：插件详情页 [detail/DETAIL.md](detail/DETAIL.md) · 版本记录 [CHANGELOG.md](CHANGELOG.md) · 升级指南 [MIGRATION.md](MIGRATION.md) · 内容编写规范 [AUTHORING.md](AUTHORING.md)
