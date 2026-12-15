# 真机验收记录：3.9.0 / DSH 0.3.0-rc.2（Computer Use，进行中）

> 状态：**部分完成**。桌面端通过 `cua.getCapabilities()` + `getApp` + 真实窗口截图/鼠标键盘操作验收；尚未完成输入框快捷面板、模式选择器/新建流程会话。2026-12-15 测试中途 Windows 桌面被锁定（`SESSION_LOCKED` / `sessionLocked:true`），按 CUA 安全契约停止所有 GUI 输入，待解锁后继续。
> 截图相对目录：`evidence/live-3.9.0-dsh-0.3.0-rc.2/`（24 张，来自真实 DSH 窗口截图，原样复制）。

## 1. 环境与对象

- 桌面应用：DeepSeek Harness，窗口标题为当前真实会话；`dsh --version` = `0.3.0-rc.2`；Node `24.22.3`。
- 插件：本仓库通过 profile 的 `link:` 依赖直接加载，插件详情页显示 **v3.9.0**（当前工作树候选版，无 npm 发布）。
- 测试隔离：写操作只在 `%TEMP%` 下一次性临时项目 `dsh-flow-cua-live-<随机>` 进行；绑定前 profile 注册表文件不存在，测试后用界面解绑并确认注册表 `projects=[]`，删除本次创建的空注册表文件与临时项目目录。原工作区 `board.json` 未写入，测试前后均为 `rev=5, items=150, overlay=0`。

## 2. 已通过的真机验收项

| # | 验收项 | 实际操作 | 观察结果 | 截图 |
| ---: | :--- | :--- | :--- | :--- |
| 1 | 插件详情版本与徽标 | 插件页滚动到「项目开发流程」并点开 | 标题显示 `项目开发流程 v3.9.0`；概览行出现「事实源：board.json · docs/ 只读投影」；正文是本轮新版 DETAIL | `01-plugins-page.jpg`、`02-plugins-scrolled.jpg`、`03-plugin-detail.jpg` |
| 2 | 侧栏「项目看板」入口 | 展开左侧「更多」 | 真实出现「项目看板」菜单项；点击后主区域切为「项目进度看板 · 按流程节点」 | `05-more-menu.jpg`、`06-board-panel.jpg` |
| 3 | 原工作区只读展示 | 打开面板，不执行同步/写入 | 显示 `项目管理 · rev 5 · 150 条记录 · 阶段 8 / 门禁 2`；原有 docs 漂移正确提示「检测到文档目录已有新改动，当前看板可能已过期」；分组 BE 40/40、CONN 30/30、FE 34/34 | `06-board-panel.jpg`、`07-board-before-changes.jpg` |
| 4 | 未映射抽屉 | 点「未映射 (36)」 | 抽屉展开，显示 36 张未映射卡片、列明 ID/类型/标题，「已调整 (0)」「已完成 (104)」计数正常 | `08-board-unmapped-drawer.jpg` |
| 5 | 搜索过滤 | 搜索框键入 `MCP`，再 Ctrl+A+Backspace 清空 | 过滤后「已完成 (1)」「未映射 (2)」并出现「清除筛选」；仅保留匹配卡片；清空恢复 36/104/0 | `09-board-search-mcp.jpg` |
| 6 | 项目选择器 | 点顶栏项目下拉 | 显示已绑定项目 `项目管理`、`计算器` 及「＋ 绑定项目…」；本次未改动手写项目 | `10-project-picker.jpg` |
| 7 | 绑定弹窗文案与勾选 | 点「绑定项目…」 | 新文案明确：默认只读接入，只有勾选自动创建且缺文档目录时才铺底；默认勾选；写入位置为 profile `projects.json` | `11-bind-modal.jpg` |
| 8 | 填表与校验 | 根目录填临时项目路径、显示名「CUA临时验收项目」、docs 留空，点「仅校验」 | 返回：路径存在且可读、识别 0 条、尚未派生条目、文档目录缺失将创建 5 份基础台账、校验通过可绑定导入 | `12-bind-filled.jpg`、`13-bind-validated.jpg` |
| 9 | 真实绑定 → 铺底 → 首次导入 | 点「绑定并导入」 | 界面提示已绑定并已导入 16 条看板记录；面板显示 `CUA临时验收项目 · rev 1 · 16 条记录 · 阶段 6 / 门禁 2`；文件核对 5 份 docs + manifest + board 存在，board `rev=1, items=16, overlays=0, journal=1` | `14-bind-import-success.jpg` |
| 10 | 卡片展开写控件 | 点「实现」行 `BE-01` 的「调整」 | 展开显示 待办/阻塞/待裁决/标记完成、备注输入、「保存备注」 | `15-card-adjust-open.jpg` |
| 11 | 真实 move | 点 `BE-01` 的「阻塞」 | 界面 rev 变 `2`；顶部出现 6 秒撤销条「已将 BE-01 移至『阻塞』」；`已调整 (1)`；卡片出现在阻塞列并带「已调整」标记；文件 `overlay.lane=blocked`、`derived.lane=todo`、journal `move by=user to=blocked`，生成 `.board.history/board.1.json` | `16-moved-BE01-to-blocked.jpg` |
| 12 | 真实 patch | 展开阻塞列 `BE-01`，输入「CUA真机验收备注」，点「保存备注」；随后改为「…-二次修改」 | 第一次 rev `3`、撤销条「已更新 BE-01 的备注」、卡片显示备注；第二次 rev `4`、卡片显示二次修改；文件 overlay 同时保留 lane 与 note | `17-blocked-card-adjust-open.jpg`、`18-patch-note-saved.jpg`、`19-patch-before-undo.jpg` |
| 13 | 真实 undo | 第二次 patch 后立即点撤销条 | rev `5`；顶部提示「已撤销刚才的看板调整」；卡片备注恢复为「CUA真机验收备注」，阻塞列/已调整保留；文件 journal `rev=5, op=undo, undoneRev=4`，历史快照 `board.1..4` | `20-undo-restored.jpg` |
| 14 | 无变更同步 no-op | 点顶栏「同步文档」 | 提示「文档已最新，无需重新导入」；rev 保持 5，人工阻塞与备注保留 | `21-sync-noop.jpg` |
| 15 | 真实 drift 检测 | 仅修改临时项目 WBS 文档，追加 `FE-03`，点「刷新」 | 面板出现「检测到文档目录已有新改动，当前看板可能已过期」及「立即同步文档」，rev 暂为 5 | `22-drift-detected.jpg` |
| 16 | 真实 drift 同步 | 点「立即同步文档」 | 提示「已同步 17 条看板记录」；rev `6`、17 条；FE 分组 0/3；drift 消失；`BE-01` 仍是阻塞并保留备注；文件 journal `rev=6, op=import, by=user`，历史快照新增 `board.5.json`，`FE-03` 派生为 `missing/todo/STAGE-3` | `23-sync-after-drift.jpg` |
| 17 | 真实解绑与清理 | 项目下拉点临时项目右侧「移除」 | 提示「已移除绑定『CUA临时验收项目』（本地项目文件未改动）」；面板回到原项目且原看板仍 rev5；随后确认注册表为空并清理空文件/临时目录；未触碰原项目文档 | `24-picker-three-projects.jpg`、`25-unbound-temp-project.jpg` |

## 3. 文件侧交叉核对（PowerShell 只读命令，主体提交 d0b5fbd 后的执行环境）

绑定后临时板状态变化：

```text
rev=1 items=16 overlays=0 journal=1
rev=2 overlay={"lane":"blocked"}                       journal: move by=user to=blocked
rev=3 overlay={"lane":"blocked","note":"CUA真机验收备注"}
rev=4 overlay={"lane":"blocked","note":"CUA真机验收备注-二次修改"}
rev=5 overlay={"lane":"blocked","note":"CUA真机验收备注"}  journal: undo undoneRev=4
rev=6 items=17 overlay 保持 blocked + 备注；FE-03 title=CUA真机新增用例 status=missing lane=todo stage=STAGE-3
history: board.1.json .. board.5.json
tmp/lock residue: 无（仅 .board.history、board.json、manifest.json）
```

清理后核对：profile 注册表文件 removed / 不存在；临时项目目录 `exists=False`；原工作区 `rev=5, items=150, overlays=0`。

## 4. 未完成 / 待解锁继续

以下项目因桌面锁定尚未执行，不能计为通过：

- 输入框左侧流程入口是否出现、快捷面板打开/状态文案/键盘关闭；
- 点击阶段技能只插入命令到草稿、不发送，撤销/清理草稿；
- 模式选择器中的「项目开发流程」以及新建/原地启用流程会话的真机表现；
- 若真机发现问题，修复 → 自动化复测 → 真机复测；
- 最终 `compat-3.9.0-dsh-0.3.0-rc.2.json/.md` 与 CHANGELOG 的本节真机状态更新、最终提交。

> 当前桌面 `cua.getCapabilities().sessionLocked === true`。CUA 安全契约要求停止 UI 输入并等待用户解锁；解锁后从当前真实 DSH 窗口状态继续，不复放锁定期间的输入。
