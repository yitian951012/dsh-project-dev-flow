# DSH 0.3.0-rc.1 重启后 live 验收：`@yitian951012/dsh-project-dev-flow@3.3.1`

> 时间：2026-12-13 · 代码提交：`3a80783` · 证据生成时 HEAD：`bf349f1` · 运行时：DSH `0.3.0-rc.1` / Node `24.22.3`
> 结论：**工具、写通道、CAS、Agent 禁置 done、token 口径、技能目录均已在真实宿主闭环；slash 显式调用仍缺一条真实用户消息。**

## 1. 工具与写通道（live，非单测）

| 检查 | 调用 | 观察 | 结果 |
| :--- | :--- | :--- | :---: |
| 读摘要 | `list`（项目 `项目管理`） | `ok=true`、`rev=5`、`total=150`、`open=36`、`note:null` | ✔ |
| 移列 | `move`（temp 板，`ifRev:1`） | `rev=2`、overlay 写入、journal `op=move`、`by=agent` | ✔ |
| 备注 | `patch`（`ifRev:2`） | `rev=3`、before/after 入 journal | ✔ |
| 撤销 | `undo`（`ifRev:3`） | `rev=4`、`undoneRev=3`、overlay 回到上一状态 | ✔ |
| 人类签认守卫 | `move → done`（`ifRev:4`） | `ok=false`、`status=403`、`code=forbidden_done` | ✔ |

写通道用例跑在 `%TEMP%` 的临时看板上，**没有改动项目看板 `E:\dsh-workspace\项目管理\.dsh\project-board\board.json`**。

## 2. Token 口径（按宿主公式实测）

宿主 `dsh-token-meter/src/estimate.ts` 定义：`estimateToolsTokens = ceil(JSON.stringify(tools).length / 4) + 4`。

| 项 | 字符数 | tokens（宿主口径） |
| :--- | ---: | ---: |
| `project_board` schema（`{name, description, parameters}`） | 1315 | **333** |
| guidance 文本 | 361 | **91** |
| retirement（一次性退役通知，不常驻） | 50 | — |

与 3.2.0 记录的 guidance「361 字符 / 91 tokens」逐字一致，说明本轮 3.3.1 的修复没有改变工具面文本。

## 3. 技能路由

| 证据 | 内容 |
| :--- | :--- |
| 目录已挂载 | 本会话日志 `source.kind='skill-catalog'`，entries 含 `project-dev-flow` / `project-docs` / `project-intake` |
| 模型调用路径 | 本会话第 1 轮经 `skill` 工具加载 `project-dev-flow`，返回完整 SKILL.md |
| slash 手势（源码） | `dsh-tool-skill/src/index.ts:202-243`：只扫 `source.kind='user'` 的首行 `/<name>`，注入 `source.kind='skill-invocation'` |
| slash 运行事件 | **0 条**：解压全部 7 个会话日志，未发现 `kind:"skill-invocation"` |

## 4. 未验证（如实披露）

1. **slash 显式调用的 runtime 证据**：需要一条 `source.kind='user'` 且首行为 `/project-*` 的消息。协议注释明确「外部文本不可伪造该手势」，所以 agent 侧无法代发；这是安全边界，不是实现缺口。
2. **npm 发布**：按主理人 2026-12-13 指示从本轮范围剔除。
