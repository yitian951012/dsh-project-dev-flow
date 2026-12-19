# 真机功能面验收：DSH 0.3.0-rc.4（Computer Use，2026-12-19）

> 状态：**rc.4 真机功能面检查通过**。在正在运行的 DeepSeek Harness 桌面窗口（本机 `dsh --version = 0.3.0-rc.4`，Node `24.22.3`，profile `desktop` 以 `link:` 加载本工作区插件）通过 Computer Use 实际操作并截图。真机检查时窗口加载的是工作区 3.9.0 源码；随后工作区升为 3.9.1（本次新增的仅是 host 工具 `exec.signal` 协作取消、元数据/文档/测试；客户端 UI 未改行为），真实 rc.4 的 `project_board` 工具在收尾时再次只读调用确认。
> 截图目录：`evidence/live-3.9.1-dsh-0.3.0-rc.4/`，8 个文件 = 5 张窗口原始截图 + 3 张从原图放大的关键区域裁切。原始截图里左上角出现的系统/电脑操作窗口缩略预览与深色悬停卡属于截图时的桌面浮层，不是插件 UI；`*-zoom.png` 为明确标注的派生裁切。

## 1. 环境与对象

| 项 | 实测 |
| :--- | :--- |
| DSH CLI | `dsh --version` → `0.3.0-rc.4`，exit 0（stderr 有 Electron crashpad 路径噪声，不影响版本输出） |
| 运行时元数据 | `resources/runtime/primary-runtime/runtime.json` → `desktopVersion: 0.3.0-rc.4`, `node: 24.22.3`, `pnpm: 11.28.5` |
| ASAR 内核心包 | `@deepseek-ai/dsh` / `dsh-app-boot` / `dsh-client-ui-conversation` / `dsh-client-ui-workspace` 均 `0.3.0-rc.4`；desktop runtime `@deepseek-ai/dsh-desktop-runtime` `0.3.0-rc.4` |
| 插件加载 | `C:\Users\TBQ\.dsh\profiles\desktop\package.json` dependencies `@yitian951012/dsh-project-dev-flow = link:E:/dsh-workspace/项目管理/dsh-project-dev-flow`，bundle 已启用 |
| 插件版本 | 真机截图时详情页/v3.9.0（工作区版本）；此后本地候选升至3.9.1，未发布 |
| 桌面窗口 | DeepSeek Harness，窗口标题仍为当前会话旧标题 “⚡ 优化｜插件项目梳理与适配dsh V0.3.0-rc.2 — DeepSeek Harness”（标题是会话名，不是安装版本） |

## 2. 真机检查项与结果

| # | 项目 | 实际操作 | 观察 | 证据 |
| ---: | :--- | :--- | :--- | :--- |
| 1 | 真实宿主工具调用 | 在当前 rc.4 会话调用 `project_board action=projects` | 返回 `ok:true, configured:2, configReceived:true`；项目 `项目管理` available rev6 / 150 条（112 done,24 todo,12 decision,2 doing），分组 BE40/40、CONN30/30、FE34/34；`计算器` available rev12 /32 条；notices/errors 空。只读，未写任何文件。 | 工具返回（本记录 §3） |
| 2 | 侧栏入口 | 在左侧「更多 (8)」展开导航 | 真实出现新导航项「项目看板」，位于「插件市场」下方、「专家」上方，可点击；点击后进入看板，左侧菜单保持展开并高亮该项目（载入「更多」中） | `rc4-01-board-open.webp` |
| 3 | 看板只读渲染 | 点「项目看板」 | 主区域显示「项目进度看板 · 按流程节点」；标题 `项目管理 · rev 6 · 150 条记录 · 阶段 8 / 门禁 2 · 每行三态：待办 / 阻塞 / 待裁决`；原 workspace drift 正确提示「检测到文档目录已有新改动，当前看板可能已过期」；筛选「已调整 (0) / 已完成 (104) / 未映射 (36)」；8 阶段/2 门禁矩阵正常；未触发同步或任何写操作 | `rc4-01-board-open.webp` |
| 4 | 输入框流程入口 | 返回原会话，点输入框工具行流程图标 | 面板在输入框上方非模态打开：标题「项目开发流程」、绿字「本会话已启用」、「新建流程会话」、五阶段技能（需求受理/设计定型/文档治理/验收/案例蒸馏）、验收与案例蒸馏带「仅手动」、footer「阶段技能只插入技能调用行，不自动发送」 | `rc4-02-composer-panel-full.jpg`、`rc4-02b-composer-panel-zoom.png` |
| 5 | 阶段插入不发送 | 点面板「需求受理」 | 草稿首行出现 `/project-intake`；footer 绿字「已插入 /project-intake（未发送）· Ctrl/⌘+Z 撤销」；没有新用户消息、没有发送 | `rc4-03-composer-insert.jpg`、`rc4-03b-composer-insert-zoom.png` |
| 6 | 撤销草稿恢复 | 点击输入框可见区域（浮动面板外）聚焦编辑器后按 Ctrl+Z | 面板收起，草稿清空恢复占位「发消息或创建任务，/ 调用指令，@ 文件或对话」；没有发送任何测试消息 | `rc4-04-composer-draft-cleared.jpg`、`rc4-04b-composer-cleared-zoom.png` |
| 7 | 插件详情页与徽标 | 进入「插件」已安装列表滚动到「项目开发流程」并点开 | 显示 `项目开发流程 v3.9.0`、概览行「事实源：board.json · docs/ 只读投影」；DETAIL 内容渲染正常；「项目开发流程」bundle 与「Agent 预设定义」preset 两个组件显示运行中 | `rc4-05-plugin-detail.jpg` |
| 8 | 收尾恢复 | 导航测试后返回原会话、关闭流程面板并撤销草稿 | 原会话恢复，输入框为空占位，右侧环境/子智能体面板恢复；未写原工作区 board/docs/profile 绑定；仅进行只读检查与可撤销草稿操作 | 操作观察 |

> 说明：真机检查中一次侧栏导航误点到「代码评审」页面，已立即返回原会话；该页面为宿主/其它插件功能，与 `dsh-project-dev-flow` 无关，也未写入插件数据。

## 3. 真实宿主工具返回摘要（rc.4）

```json
{
  "ok": true,
  "fallbackToWorkspace": true,
  "configured": 2,
  "configReceived": true,
  "projects": [
    { "id": "项目管理", "available": true, "rev": 6, "counts": { "total": 150 }, "groups": [{"id":"BE","total":40,"done":40},{"id":"CONN","total":30,"done":30},{"id":"FE","total":34,"done":34}] },
    { "id": "计算器", "available": true, "rev": 12, "counts": { "total": 32 } }
  ],
  "notices": [], "errors": []
}
```

（完整返回由本次会话工具记录保留；上为关键字段摘要。）该调用证明 rc.4 下 `ctx.tools.register` 接受本插件的 `guidance{order:'TOOL_REPORT'}`、`parameters`、`output.schema+render`、`execute` 实际可执行且返回值通过 output 校验。

## 4. 本轮真机覆盖边界

- 已覆盖 rc.4：真实工具只读调用、侧栏看板只读渲染、输入框面板与草稿插入/Ctrl+Z 清空、插件详情/badge、原会话恢复。
- 未在 rc.4 真机上重跑：临时项目绑定→铺底→导入、move/patch/undo/drift/sync/解绑的完整写入 E2E（3.9.0 于 rc.2 的全量真机证据保留在 `evidence/live-3.9.0-dsh-0.3.0-rc.2.md`；这些写入语义在3.9.1自动化回归中全量通过）。
- 3.9.1 新增的 `exec.signal` 协作取消通过自动化用例验证（预取消与等锁 abort 均不写盘）；当前对话工具接口不能主动注入已取消 signal，故未在真机模型调用中人为触发 abort。
- 未做：逐像素视觉回归、完整 WCAG/无障碍审计、真实模型技能路由成功率、工具 token 实测。
