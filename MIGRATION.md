# 升级与迁移指南（MIGRATION）

本文说明当前升级路径、环境要求与回滚方式。当前仓库版本为 **3.9.1（DSH `0.3.0-rc.4` 适配候选，未发布）**；公开的 `3.9.0` 已在 GitHub Release 与 npm（npm `latest = 3.9.0`）。

---

## 1. 环境要求与版本状态（截至 2026-12-19）

- **DSH 版本**：`>=0.2.3-alpha.3 <0.4.0-0`（**已校验运行时：`0.3.0-rc.4`**，Node `24.22.3`）
  - `0.2.3-alpha.2` 及更早低于下界，`0.4.0` 及预发布高于上界，会被版本门禁拒绝。
  - 区间是准入范围，不等于区间内每个版本都通过实机验证；rc.1 / rc.2 的旧证据保留为历史。
- **Node.js 版本**：`^24.22.3 || >=26.13.1`
- **npm 实际状态（2026-12-19 回读）**：`latest = 3.9.0`、`legacy = 2.1.2`。3.9.0 由维护者发布到 npm，registry `gitHead = 57aace5…`、integrity `sha512-Y7Ju…`；GitHub Release v3.9.0 附件则是 tag commit `0a729df` 的 4188513-byte tgz（SHA-256 `52d66960…`），二者不是同一打包产物，npm 以 registry 回读为准。**当前仓库 3.9.1 是本地候选，未 push、未 tag/Release、未上传 npm**。

---

## 2. 升级到 3.9.1（DSH 0.3.0-rc.4 适配，从公开 3.9.0 或更早版本）

### 2.1 升级前

1. **备份项目看板**：复制目标项目的 `.dsh/project-board/board.json`（以及同目录 `.board.history/`）。其中含人工 `overlay`、备注、`rev` 与 `journal`，不是可随手删除的纯缓存；只删 `derived/source` 无法重建这些人工调整。
2. 可选备份 `<profile>/plugin-data/yitian951012.dsh-project-dev-flow/projects.json`（面板绑定的项目注册表）。
3. 确认 DSH 为 `0.3.0-rc.4`（`dsh --version`）与 Node 满足要求。rc.2 上验证过的记录保留为历史；3.9.1 的认证目标是 rc.4。
4. 若项目使用自定义 `manifest.json`，确认 `schemaVersion:1`、`tables` 为对象数组、`stageMap` 的值为非空字符串；结构错误会在升级后明确报 `manifest_invalid`。

### 2.2 安装

- **3.9.1（当前仓库候选，未发布）**：用 DSH Plugins 面板「本地目录安装」指向本仓库，或在一次性隔离 profile 运行 `npm run smoke:profile` / `node scripts/verify.mjs`。本轮未推送、未建 tag/Release、未写 npm。
- **3.9.0（公开版本）**：`dsh plugin --profile <profile> add @yitian951012/dsh-project-dev-flow@3.9.0`（npm latest = 3.9.0）；或从 [GitHub Release v3.9.0](https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.9.0) 下载 4188513-byte tgz（SHA-256 `52d66960…`）。3.9.0 在 rc.4 上基本界面/工具面已观察可用，但不含 3.9.1 的 `exec.signal` 协作取消；npm 与 GitHub 附件来源差异见 [npm-publication-3.9.0.md](evidence/npm-publication-3.9.0.md)。
- 升级后**新开一个会话**，让 rc.4 客户端 slot 注册与 preset 使用新代码。

### 2.3 3.9.1 变化（rc.4 适配，无看板数据/契约变更）

1. **工具协作取消**：`project_board.execute(args, exec)` 观察 rc.4 `ToolRunContext.signal`；已取消调用返回 `{ok:false,code:'aborted'}` 且不读写；等锁可由 `AbortSignal` 打断，取消前不写盘，原 rev/overlay/历史快照不变。
2. **rc.4 契约复核**：`tools.register` 的 output.schema/render 与 guidance、tools.restrict 的 deny/scoped 语义、webServer 签名、dsh.client 清单、四个 slots.inject、startSession(void)、WorkspaceSnapshot/useSessions、input 只读阶段/insertText、profileContext 均保持；`host` 省略仅本机、`isConcurrencySafe` 省略独占，与本工具语义一致。
3. **版本元数据与证据**：`verifiedRuntime` 从 rc.2 推进到 rc.4（Node 24.22.3、DSH 0.3.0-rc.4）；engines 范围不变；rc.2 历史证据不改；新增 rc.4 兼容与 Computer Use 真机证据。
4. **npm 事实修正**：3.9.0 已由维护者发布到 npm，3.9.1 尚未发布。无 board schema 迁移，无需改动项目文档数据。

### 2.3.1 3.9.0 行为变化（从更早版本升级仍需同步）

1. **导入强制 CAS**：`project_board` 与 HTTP `/project-board/import` 必须带 `ifRev`，首次导入传 `0`；过期返回 `409 conflict`。界面会自动携带；直接调用 API/脚本的集成方需更新。
2. **Agent `undo` 守卫**：Agent 通过 `undo` 得到 `done` 的请求返回 `403 forbidden_done`；人工操作不变。
3. **幂等冲突显式化**：同 `opId` 但目标/动作/内容不同返回 `409 idempotency_conflict`，不再误报成功；真正重放仍是幂等成功。
4. **严格 board 契约**：`readBoardStrict` 与所有读写入口校验 `schema v1` 的字段类型（`rev` 非负整数、`items` 不可为 null、`derived.status` 等）。旧版非法/残缺 board 会返回 `schema_error`，不会被导入器当作空看板覆盖；应先从备份修复或人工确认后重建。规范生成的旧 board 仍兼容。
5. **真实路径边界**：`docs`、`board`、清单路径经 canonical realpath 校验；越界 board 读写均 `422 manifest_path_outside_root`；显式越界 docs 拒绝校验/绑定/铺底。旧版依赖项目外 docs/board 的配置需迁回项目根内。
6. **清单结构失败分级**：结构错误的 manifest 标为 `invalid`；导入返回 `422 manifest_invalid`，不会抛裸 `TypeError`，也不会静默按健康处理。`tables[].file` 现在正确支持 `docsRoot` 下的子目录相对路径。
7. **CLI 与锁**：`import-board.mjs` 统一走存储层，成功后保存写前快照；`.board.lock` 由单文件改为带 owner.json/心跳的目录锁，存活写者不被抢占。文件锁目录在正常退出后移除。
8. **rc.2 客户端**：四个入口都通过 `slots.inject` 声明感知注册；`startSession` 返回 `void` 时面板乐观收起，异步失败由宿主 Workspace notice 提示；`adjudicating` 阶段自动收起；多工作区无显式绑定时按当前查看会话所属 Workspace 回退，不读取不存在的 `activeWorkspaceId`；`profileContext` 独立于 webServer。

### 2.4 升级后核对（维护者侧，插件包根目录）

```bash
dsh --version
node scripts/verify.mjs
node scripts/smoke-profile.mjs
node scripts/doctor.mjs --root <目标项目绝对路径>
```

**rc.4 真机功能面**已通过 Computer Use 在当前桌面窗口检查：插件详情 v3.9.0 徽标、侧栏「项目看板」只读打开并显示 drift、输入框流程面板与五阶段/仅手动标签、点需求受理只插入草稿、聚焦编辑器 Ctrl+Z 清空且未发送；当前会话真实 `project_board projects` 只读调用成功。记录见 `evidence/live-3.9.1-dsh-0.3.0-rc.4.md` 与 `evidence/compat-3.9.1-dsh-0.3.0-rc.4.md`。
**rc.2 历史全量 E2E**（绑定→铺底→导入、move/patch/undo、no-op/drift/sync、解绑、新建流程会话与模式选择器）保留在 `evidence/live-3.9.0-dsh-0.3.0-rc.2.md`；3.9.1 写入不变量由自动化回归覆盖。逐像素视觉回归、完整无障碍、真实模型技能路由、rc.4 完整写入 E2E、3.9.1 发布与最终人工签认仍属待验证/待执行项。

---

## 3. 回滚方式

回滚前先备份项目看板与 profile 注册表。插件版本回退不会回滚项目里已写入的 `overlay`、注册表绑定或新生成的文档。

- **回滚到 npm 当前已发布的 3.9.0**（注意：不含 3.9.1 的 `exec.signal` 协作取消；npm 与 GitHub 附件来源不同，以 npm registry 为准）：
  1. 在 Plugins 面板卸载当前本地/新版本。
  2. 精确安装 `dsh plugin --profile <profile> add @yitian951012/dsh-project-dev-flow@3.9.0`。
- **回滚到更早的 3.3.1**：精确安装 `@yitian951012/dsh-project-dev-flow@3.3.1`（不含 3.9.x 加固/rc.4 适配），或安装留存的 3.8.0 tgz。
- **回滚到 2.1.3**：命令必须带版本号：`dsh plugin --profile <profile> add @yitian951012/dsh-project-dev-flow@2.1.3`；不要省略 `@2.1.3`。
- 回滚到旧版后新开一个会话。3.9.x 生成的规范 `board.json` 保持 schema v1；旧版是否能读取新字段（如 `derived.note` / `role:unmapped`）取决于该旧版实现，出现问题先从备份恢复 board 再导入。

---

## 4. 从 2.x 升级到 3.x 的旧说明（保留）

1. 先卸旧包再装新包；同一 profile 不能同时装两个版本。包名自 2.0.2 起为 `@yitian951012/dsh-project-dev-flow`。
2. `3.0.0` 依赖 `sidebar.panellist`；`3.1.0` 起看板写通道只改 `overlay`；`3.3.0` 起支持 DSH 0.3 线。升级后必须新开会话。
3. 自定义 `manifest.json` 项目升级后重跑导入，确认实际 board 路径；旧默认路径文件若成为孤儿，先检查其中是否有需保留的 `overlay`，备份确认后再手动清理，**不要直接删除**。
4. 看板数据生成命令在插件包根目录运行，`--root` 指向目标项目。

---

## 5. 历史版本迁移参考（1.x / 2.0 / 2.1.x）

<details>
<summary>展开查看 1.x → 2.0 及 2.1.x 各版本差异</summary>

### 1.x → 2.0 主要变化

- **包名变更**：由 `@local/dsh-project-dev-flow` 改为 `@yitian951012/dsh-project-dev-flow`（2.0.2 起），需先卸载旧包名再重装。
- **内置技能与精简人格**：原先写在长人格段里的细则拆分为 5 个技能与按节读取的方法文档。
- **显式调用边界**：`project-acceptance` 与 `project-case-distill` 改为仅用户通过 `/命令` 手动调用。
- **不猜项目命令**：不再内置假示例命令，找不到项目配置时直接标注「未验证」。

### 2.1.x 各补丁要点

- **2.1.0**：精简人格段；方法文档改为通过 `scripts/section.mjs` 按节读取；默认禁用 `tool-schedule`。
- **2.1.1**：锁定开发依赖 `yaml@2.9.1`；补充 `verify`、`smoke:profile`、`evidence`、`metrics` 脚本。
- **2.1.2**：引入 `engines.node` 声明。
- **2.1.3**：将 `engines.node` 收紧为 `^24.22.3 || >=26.13.1`，修正文档与版本边界说明。

</details>
