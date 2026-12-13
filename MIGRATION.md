# 升级与迁移指南（MIGRATION）

本文说明如何从 `2.x` 升级到 `3.0.x`，以及各版本的环境要求与回滚方式。如需回溯 `1.x → 2.0` 的早期变更，请看文末的历史说明。

---

## 1. 环境要求

以包内 `package.json` 的 `engines` 为准，当前 `3.x` 要求：

- **DSH 版本**：`>=0.2.3-alpha.3 <0.4.0-0`（已校验运行时：`0.3.0-rc.1`）
  - `3.0.0` 的侧栏看板依赖 `0.2.3` 新增的 `sidebar.panellist` 槽位，`0.2.2` 及更早版本装不上或无法显示看板，请继续使用 `2.1.3`。
  - `3.2.0` 起下界抬到 `0.2.3-alpha.3`：在 `0.2.3-alpha.2` 上安装会被版本门禁拒绝（`incompatible-version`），请先升级 DSH 再装本包。
  - `3.3.0` 起上限放到 `<0.4.0-0`：`0.3.0-rc.1` 已实测，`0.3` 全线（含 `0.3.0` 正式版）可装；`0.4.0` 及其预发布版本仍被拒绝，升级到新大版本前需重新验证。
- **Node.js 版本**：`^24.22.3 || >=26.13.1`（`24.x` 需 `24.22.3+`，`26.x` 需 `26.13.1+`；低于要求时 DSH 与 `npm` 会拒绝启动或安装）。

---

## 2. 从 2.x 升级到 3.0.x

1. **先卸旧包，再装新包**：包名与 preset id 未变，同一 profile 不能同时装两个版本。请在 Plugins 面板先移除旧版，再安装 `3.0.x` 目录。
2. **新开一个会话**：`3.0.0` 新增了 `project_board` 只读工具，`3.0.1` 新增了输入框快捷入口；已打开的旧会话不会热切换，需新开会话才能使用。
3. **生成看板数据（可选）**：如需在侧栏看项目看板，在工作区执行：
   ```bash
   node scripts/import-board.mjs --root <工作区绝对路径>
   ```
   如需在 CI 中检查文档与看板是否同步，可加 `--check` 参数。

> **当前发布说明**：`3.0.0` / `3.0.1` / `3.1.0` / `3.2.0` 均已发布到 npm（当前 `latest = 3.2.0`，`legacy = 2.1.2`）；`3.2.0` 含 DSH `0.2.3-alpha.3` 适配（技能自检 / 工具 `guidance` / 预设预算）与「技能调用行」文案统一，tag `v3.2.0` 与 GitHub release 同日发布。

## 关于 3.1.0（看板写通道）

1. **新增能力**：看板界面支持拖拽与快捷调整列位、备注编辑、6 秒撤销及「同步文档」；`project_board` 工具新增 `move / patch / undo / import`（带 `ifRev` 乐观锁与 Agent 禁置 `done` 守卫）。
2. **修复 `/project-board/import`**：重新导入时不再重置 `rev` 或覆盖既有 `overlay` 与 `journal`。
3. **升级方式**：直接先卸旧包再装 `3.1.0` 目录，新开会话即可使用；既有 `.dsh/project-board/board.json` 完全兼容。
4. **manifest 项目升级后请重跑一次导入**：`node scripts/import-board.mjs --root <项目绝对路径>`。旧版可能把看板写在默认 `.dsh/project-board/board.json`；新版所有入口（project / workspace / CLI / 工具）统一按 `manifest.json` 的 `docsRoot` / `boardPath` 解析，**默认路径那份可能成为孤儿文件**。`GET /project-board/board` 的 `drift.orphanBoard` 会给出候选 `{ path, rev }`，确认其中没有需要保留的 `overlay` 后，再手动删除旧文件；绑定只登记项目根，文档目录默认不落盘，读取时按清单解析。

---

## 3. 升级后快速核对

1. 新建会话时，模式选择器中出现 **「项目开发流程」** 且可选中。
2. 输入框左侧工具行出现流程图标（`3.0.1`），点击可展开「新建流程会话」与 5 个阶段技能面板。
3. 侧栏出现 **「项目看板」** 入口（`3.0.0`），可正常查看或绑定项目。
4. 在插件目录运行 `node scripts/section.mjs design-and-invariants 2 3` 能正常输出方法文档的 §2–§3。
5. 需要验证完整包状态时，可运行 `npm run verify` 或 `npm run smoke:profile`。

---

## 4. 回滚方式

如需退回 `2.1.3`：

1. 在 Plugins 面板卸载当前版本。
2. 重新安装 `2.1.3`（例如 `dsh plugin --profile <profile> add @yitian951012/dsh-project-dev-flow`）。

**关于已修改的项目文件**：安装、卸载和回滚插件本身不会改动你的项目代码或文档；但运行期间 Agent 经你确认后写入的决策记录、文档或 `.dsh/project-board/board.json` 会保留在工作区中，回滚不会撤销这些文件。`board.json` 只是派生缓存，随时可以安全删除或重新生成。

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
- **2.1.1**：锁定开发依赖 `yaml@2.9.1`；补充 `verify`、`smoke:profile`、`evidence`、`metrics` 脚本；去掉不生效的宿主工具禁用声明。
- **2.1.2**：引入 `engines.node` 声明。
- **2.1.3**：将 `engines.node` 收紧为 `^24.22.3 || >=26.13.1`，修正文档与版本边界说明（当前 npm `latest` 版本）。

</details>
