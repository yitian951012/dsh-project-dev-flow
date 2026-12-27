# 看板归类 P0 止血实施证据（DEC-039）

> 日期：2026-12-27（Asia/Shanghai）。工作树：`E:\dsh-workspace\项目管理\dsh-project-dev-flow-p0`，分支 `feature/board-p0`，基线 commit `356ecc6`（main）。本文件对应建议稿 P0，**不是 P1 目标态完成，也不是已发布版本**。

## 1. 范围

依据 `proposals/项目进度看板展示优化建议.md` P0 与 DEC-039：

- 总览矩阵新增常驻「未归类 / 待归属」行；有未完成未归类非节点项时显示三列计数与卡片，旧平铺「未映射」抽屉移除，卡片全树唯一。
- 未归类卡沿用原 `move` / `patch` / `undo`（overlay + `ifRev` + `opId`），节点卡不可移列/加备注、Agent 不可 done 的边界未改。
- 最小语义纠偏：第一列改名「待办 / 进行中 / 待验收（合并列，原始队列见卡片）」；移除「可开工」文案；卡片显示证据状态、原始队列与人工覆盖（「人工：X（文档：Y）」）；节点完成与行动项完成分开计数。
- 只读映射诊断：`buildBoardDiagnostics` 报告 docs 覆盖、stageMap 每键命中/目标有效性、零命中键、无效目标键、已归类/未归类数、跳过表、warnings；`/project-board/board` 响应新增顶层 `diagnostics`（不写 board.json、不改 schema v1 字段；计算失败返回空诊断 + warnings）。`adapt-project` 只为真实有命中且目标存在的默认键写 `stageMap`；已有 manifest 的零命中键明确告警但不自动改配置。
- 未包含：P1（`rowBy`/工作流视图、五开放队列、风险/文档分域）、P2（置信度/多归属/状态词典）、发布/推送。

## 2. 自动化验证

| 命令 | 结果 |
| :--- | :--- |
| `node scripts/verify.mjs --json`（工作树） | **exit 0**；DSH `0.4.0-rc.1` / Node `v24.22.3`；validate / sources / lock / patch / test **392/392**（fail 0）/ test:source **2/2** / pack **231 files**（`yitian951012-dsh-project-dev-flow-4.0.1.tgz`） |
| `node scripts/smoke-profile.mjs` | **exit 0**；11 项断言通过；宿主组合观察 `tool-subagent-fork=1 / workflow-ptc=0 / tool-workflow=0`；临时 `DSH_HOME` 已清理 |
| `node --test tests/board-diagnostics.test.mjs tests/board-adapt.test.mjs tests/board-import.test.mjs tests/board-host.test.mjs tests/client-panel.test.mjs` | **exit 0，66/66 通过** |
| `node scripts/import-board.mjs --root E:\dsh-workspace\皮套人 --check` | **exit 0**（当次只读：board.json 与 docs 一致，100 条；未写入） |
| `buildBoardDiagnostics('E:/dsh-workspace/皮套人')`（只读） | `docs.discovered=43`、`registered=5`；`mapping.total=92`、`mapped=0`、`unmapped=92`；`zeroHitKeys=[A,B,FE,BE,CONN,P]`；`invalidTargetKeys=[]`；`skippedTables=6`；warnings 报零命中键、0/92 未映射、43 份仅 5 份登记为来源 |

> 皮套人 docs 由其他执行方持续更新（建议稿快照 40 份 → 本次只读 43 份），本文件只记录当次只读结果；没有对皮套人执行同步、写入或改写 manifest/board/docs。

## 3. 新增/更新测试覆盖

- `tests/board-diagnostics.test.mjs`（新增）：诊断字段形状与零命中/部分命中/无效目标/文档覆盖/跳过表/warnings；`/board` 响应带 diagnostics 且 board schema 不被添加字段；诊断失败降级；不写盘。
- `tests/board-adapt.test.mjs`：默认 stageMap 只生成实际有命中的键；零命中告警；`--write` 对已有显式 stageMap 不自动删除/改写。
- `tests/client-panel.test.mjs`：未归类行可见、每列计数、卡片全树唯一、已完成不混入；诊断显示与缺失/残缺降级；未归类调整/备注/拖拽/撤销只写 move/patch/undo 且 `ifRev`/`opId` 齐全；语义与完成计数；旧 P-5 断言按 DEC-039 更新。

## 4. 明确未验证

- 真实桌面 GUI 截图/交互（本工作树代码尚未合并 main、未重载 DSH 桌面插件）。
- 皮套人真实同步、move/patch/undo 写操作与 GUI 展示（本轮只读 diagnostics 与 `--check`）。
- P1 目标态（WBS 工作流视图、行动/风险/文档分域、五开放队列、文档来源页）。
- 版本号、发布、远端推送尚未决定/执行。
