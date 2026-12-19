# 项目开发流程

## 简介

安装本插件后，DSH 增加三个能力：

1. **「项目开发流程」会话模式**：让 Agent 按「需求受理 → 设计定型 → 实现 → 验证 → 交付 → 复盘」推进工作，每条结论附带实际命令或文件证据，不替你拍板或签字。
2. **输入框快捷面板**：点输入框左侧流程图标，可新建/原地启用流程会话，或把 5 个阶段技能的 `/命令` 插入草稿首行（只预置，不自动发送）。
3. **侧栏「项目看板」**：按流程节点展示项目进度，支持拖拽/快捷移列、备注、6 秒撤销与同步文档；调整只写 `board.json` 的 `overlay` 层，不改写 `docs/`。

当前仓库版本：**3.9.1（DSH `0.3.0-rc.4` 适配候选；未发布）**。公开版本 `3.9.0` 已在 GitHub Release 与 npm（当前 npm `latest = 3.9.0`）。

## 五个技能入口

前 3 个技能由模型按场景自动调用，后 2 个只能由用户通过 `/命令` 手动调用：

| 技能命令 | 适用场景 | 触发方式 |
| :--- | :--- | :--- |
| `project-dev-flow` | 接手陌生项目、跨阶段推进复杂任务 | 自动 / 手动 |
| `project-intake` | 新需求、变更或缺陷，需要明确范围与验收标准 | 自动 / 手动 |
| `project-docs` | 文档散乱、索引或文档与代码不一致 | 自动 / 手动 |
| `project-acceptance` | 准备交付、核对验收清单与证据 | 仅手动 |
| `project-case-distill` | 将真实交付或排障沉淀为复用案例 | 仅手动 |

手动调用示例：`/project-acceptance 帮我核对这次能不能交付`

> 这 5 个技能只在「项目开发流程」模式的会话中可用；普通会话里输入框面板的技能按钮自动禁用。

## 环境要求与安装

- **DSH 版本**：`>=0.2.3-alpha.3 <0.4.0-0`（**已校验运行时：`0.3.0-rc.4`**；`0.2.3-alpha.2` 及更早、`0.4.0` 及预发布会被版本门禁拒绝）。区间是准入范围，不等于全区间逐版实测；rc.2 / rc.4 证据分别保留。
- **Node.js 版本**：`^24.22.3 || >=26.13.1`（推荐 `24.22.3`）。

### 安装与版本状态（截至 2026-12-15）

- **npm 实际状态（2026-12-19 回读）**：`latest = 3.9.0`、`legacy = 2.1.2`。不带版本执行 `dsh plugin --profile <profile> add @yitian951012/dsh-project-dev-flow` 得到 3.9.0（rc.2 口径），不含本仓库 3.9.1 的 rc.4 适配。
- **3.9.1（当前仓库候选，未发布）**：适配 DSH `0.3.0-rc.4`；新增工具 `exec.signal` 协作取消，仅在本地通过自动化/烟测/真机功能面检查；未 push、未建 tag/Release、未上传 npm。
- **3.9.0（公开版本）**：GitHub tag/Release `v3.9.0` 附件 commit `0a729df`、4188513 bytes、SHA-256 `52d66960…`；维护者已发布到 npm，registry 实际 `gitHead=57aace5…`、integrity `sha512-Y7Ju…`，与 tag 附件不是同一打包产物，详见 [evidence/npm-publication-3.9.0.md](../evidence/npm-publication-3.9.0.md)。

### 上手步骤

1. 安装并启用插件后，新开一个会话（旧会话不会热切换模式）。
2. 在模式选择器选择 **「项目开发流程」**。
3. 看板数据命令在**插件包根目录**运行，`--root` 指向被管理项目，例如：
   `node scripts/import-board.mjs --root <项目绝对路径>`
   随后在侧栏打开「项目看板」。

升级时先移除旧包再安装新包；卸载不会删除项目自己的 `.dsh/project-board/board.json`、文档或 `.dsh/skills`。

## 3.9.0 使用边界与行为校准

1. **项目规范优先**：项目已有工程手册或同名技能时优先遵循项目约定。
2. **人不缺位**：范围、契约变更与最终验收签字由人确认，Agent 只整理和起草。
3. **如实标注未验证项**：缺少命令或未实际跑通的检查直接写「未验证」。
4. **看板只写 overlay**：不改写 `docs/`；Agent 不能直接 move 或通过 undo 把卡片置为/恢复为 `done`。
5. **CAS 全覆盖**：工具/HTTP 的 `move / patch / undo / import` 都必须带 `ifRev`，首次导入传 `0`；过期返回 `409 conflict`，同 `opId` 不同请求返回 `409 idempotency_conflict`。
6. **真实路径边界**：`docs` / `board` / 清单路径必须落在项目根内（含 junction / symlink 真实落点）；越界 board 读写都返回 `422 manifest_path_outside_root`，越界显式 docs 拒绝绑定/铺底。
7. **绑定副作用透明**：默认只写 profile 注册表；只有勾选自动创建且文档目录缺失时才铺底 5 份基础台账与清单，失败绑定会清理本次创建的文件。
8. **损坏数据不覆盖**：损坏 `board.json`、结构错误的 manifest 不被当成空数据；CLI 与 UI 导入统一走存储层，成功后保存写前快照，失败不递增 rev、不留新快照。
9. **rc.2 会话入口**：`startSession` 返回 `void`，调用成功后乐观收起面板，异步失败由宿主 Workspace notice 展示；`adjudicating / submitting / sending` 阶段自动收起；主面板多工作区回退按当前查看 Session 的 Workspace 归属推导，不猜第一个工作区。
10. **已启用空白流程会话**：面板显示「当前已是空白流程会话」并停用重复启用入口；可直接插入阶段技能或开始输入，开始对话后再回来新建另一个流程会话。
11. **rc.4 工具协作取消**：`project_board` 的 `execute(args, exec)` 观察 `exec.signal`；预取消返回 `aborted` 且不读写，等锁期间 abort 可取消，取消前不写盘。rc.4 下 `host` 省略只在本机可用、`isConcurrencySafe` 省略按独占调度，与本工具本地文件语义一致。

## 常用维护命令（插件包根目录）

```bash
npm ci                 # 安装开发依赖 yaml@2.9.1
npm run validate       # 包结构、链接与内容规范
npm run check:sources  # 源文档一致性
npm run check:patch    # bundle patch 校验
npm test               # 全量包内测试
npm run verify         # validate / sources / lock / patch / tests / test:source / pack
npm run smoke:profile  # 隔离 profile 真实 rc.2 装配/卸载烟测
npm run doctor -- --root <项目绝对路径>
```

> 详细变更见 [CHANGELOG](../CHANGELOG.md)，升级与回滚见 [MIGRATION](../MIGRATION.md)，rc.2 证据与未验证边界见 [证据索引](../evidence/README.md)。
