# DEC-044 插件侧本批完成项（部分完成，非全部剩余清空）

> 日期：2026-12-29。范围：插件侧；**皮套人项目保持只读，未写 manifest/board/docs，未重新导入**。

## 1. 实现

### 04 待裁决 bullet 解析（后端）

- `decisionBullets(text)` 解析顶层 `- <a id="open-..."></a>**...**` bullet；仅未决语义（待用户裁决/待裁决/待裁/未决/暂缓）且不含已关闭语义（已裁/已关闭/转作门禁/已实施/已签认）才生成卡。
- 仅当 manifest 强制 `role=decisions` 且该文件表格未生成任何 `decision/task` 卡时回退解析；有表格 decisions 不重复。
- 卡：`kind=decision`、`derived.status=unknown`、`derived.lane=decision`、`anchor.doc/line/sha` 指向源文件。
- 只读复验真实皮套人：`buildBoard` 生成 **1 张 OPEN-13**（line 39，标题“OPEN-13 多帧 MJPG sample 处理”），`decisions` 零行告警消失；复核时发现落盘 `board.json` 已被外部更新为 **rev66 / 101 条**（含 OPEN-13；本批未写入、未重新导入）。

### 文档来源只读清单（后端 + 前端）

- `buildBoardDiagnostics.docs.files`：全部顶层 Markdown 的 `{path, registered, role, parsed}`；path 为项目根相对 posix（如 `docs/04_入口_待裁决台账.md`），parsed 为 items 中 anchor.doc 精确计数。
- 前端新增 **文档来源** 页签：显示发现/已登记/仅参考/解析条目/跳过表张数、跳过表 reason 归并（表头无法识别/表头不匹配/未说明原因）、逐份清单（路径、已登记/仅参考、role、parsed）；只读、不发请求。
- 降级：旧后端无 `files` 显示汇总不伪造清单；空清单/缺失 diagnostics 有明确空态。

### 窄屏与搜索（前端）

- 新增 `@media (max-width:1200px)`：矩阵容器横向滚动，行最小宽度 960px（210px + 5×150px），避免五列压成不可读列。
- 搜索扩展为 ID/标题/备注 + `derived.severity` / `evidence` / `area` / `criteria`；占位与帮助文案同步。

## 2. 验证

| 命令 / 检查 | 结果 |
| :--- | :--- |
| `node scripts/run-tests.mjs` | **427/427 pass**（含评审修复测试） |
| `node --test tests/client-panel.test.mjs` | **47/47 pass** |
| `node --test tests/composer-entry.test.mjs tests/compatibility.test.mjs` | **29/29 pass** |
| `node scripts/verify.mjs --json` | **exit 0**；validate / sources / lock / patch 通过；单测 427/427；来源集成 2/2；pack 240 files |
| `node scripts/smoke-profile.mjs` | **exit 0**；11 项断言通过 |
| 只读 `buildBoard('E:/dsh-workspace/皮套人')` | 101 条（100 + OPEN-13 decision）；`docs.files` 47 份/5 登记/42 参考；04 文件 parsed=1；decisions 零行告警消失 |
| 只读 `buildBoardDiagnostics('E:/dsh-workspace/皮套人')` | discovered=47、registered=5、files=47；OPEN-13 lane=decision；无 decisions 零行告警 |

## 3. 真实桌面与边界

- 前一轮真实桌面截图已验证五列、area 10 行、risk 35 卡与重启后 role 零行告警/跳过表 reason；2027-01-01 解锁 Windows 并重启 DSH 后已补做真实桌面只读复验（见 `live-4.0.2-dsh-0.4.0-rc.1.md`）：文档来源 47/5/42/101/6、OPEN-13 待裁决卡、菜单行动 20/9/4/24/1、工作流 10 行与风险 35 卡均真实可见。
- 复核时皮套人 `board.json` 已被外部更新为 rev66/101 条/overlay 0/docs 47 份（非本批写入）；本批未写 manifest、未重新导入。
- 仍未做：皮套人默认 `rowBy=area`/manifest 死键清理/重新导入、47 份文档清理、4.0.2 发布、P2 置信度/多归属模型、卡片详情/原文定位（2027-01-01 live 复验已确认 04 解析/文档来源/菜单口径）。
