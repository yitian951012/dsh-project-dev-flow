# DEC-042 剩余已知问题修复批次

> 日期：2026-12-28。范围：插件侧代码/测试/文档；**皮套人项目保持只读，未执行导入、同步、清理或任何写入**。

## 1. 本批修复

### 后端

- `buildBoard` 仅当 `stageMap` 目标存在于现存 stage/gate（大小写/空白归一）时写入 `derived.stage`；无效目标不写入，但诊断仍报告 `invalidTargetKeys` 与零命中键。
- `adapt-project --strict`：角色齐但存在零命中键/无效目标键时退出 1；普通模式退出码保持兼容；`--write`/`--write --strict` 均保留已有 `stageMap`，不自动清理。
- `adapt-project` 复用 manifest 绑定与 `headerMatchesRole` 判定，修复 17 号表头变体被误报缺 next；`--strict` 不再因角色缺口跳过 stageMap 检查。
- `skippedTables` 增加 `reason`：`unrecognized-header` / `header-mismatch`。
- `buildBoardDiagnostics` 对 manifest 绑定角色解析出 0 行产生告警（例如 04 待裁决为 bullet 时“待裁决 0”不再静默）。
- `LANE_BY` 增加 `issue:hold → blocked`（原 3 条 issue hold 误落 todo）。
- `summarizeBoard` 的 lanes 与矩阵统一为非节点口径（stage/gate 不计入开放列）。
- 跳过表诊断按文件去重并只展示前 5 个唯一文件 + `等 N 个文件`，避免项目管理看板的 685 张跳过表铺满首屏（皮套人实际为 6 张，均 header-mismatch）。

### 前端

- 开放队列改为五列：**待开始 / 进行中 / 待验收 / 阻塞 / 待裁决**；`laneOf` 不再把 doing/verify 折叠进 todo。
- 移列按钮增加 doing/verify；保留 todo/blocked/decision/done，节点不可移列、Agent 不可 done。
- 矩阵行/单元格/计数/图例/空态/拖拽/调整/备注/撤销/未归类行均按五列工作；CSS grid 改为 5 列。
- `DOT_TONES` 增加 doing/verify 颜色。

## 2. 验证

| 命令 / 检查 | 结果 |
| :--- | :--- |
| `node scripts/run-tests.mjs` | **406/406 pass** |
| `node --test tests/client-panel.test.mjs` | **37/37 pass** |
| `node --test tests/board-diagnostics.test.mjs tests/board-adapt.test.mjs tests/board-import.test.mjs tests/board-scaffold.test.mjs` | **40 pass** |
| `node scripts/verify.mjs --json` | **exit 0**；validate / sources / lock / patch 通过；单测 406/406；来源集成 2/2；pack 237 files |
| 只读 `buildBoard('E:/dsh-workspace/皮套人')` | 100 条；非节点 lanes：todo 52 / doing 9 / verify 4 / blocked 27 / decision 0（应用新后端后；当前落盘 board.json rev65 仍是旧值 55/9/4/24/0） |
| 只读 `adapt-project --root 皮套人 --strict` | 不再误报缺 next；仅缺 decisions；`--strict` 报 A/B/FE/BE/CONN/P 零命中并 exit 1；未写盘 |
| 真实桌面截图 | 五列矩阵在「项目管理」「皮套人」看板可见；皮套人当前落盘 rev65 显示 待开始 55 / 进行中 9 / 待验收 4 / 阻塞 24 / 待裁决 0（旧数据；需重新导入才反映 issue:hold 修复后的 52/9/4/27/0） |

## 3. 真实桌面复验边界

- 客户端五列已通过 F5 重新加载并截图验证；当前运行中的 DSH host 进程仍加载旧 `index.js`，因此 `/projects` 菜单仍显示旧的含节点计数（57/10/4/26/0），且角色零行告警需 host 重启/重载后才出现在 UI；代码与单测已验证，未冒充 live host 已验证。
- 皮套人 `board.json` 未重新导入（保持 rev65 / 100 条 / overlay 0）；当前 UI 的 55/9/4/24/0 是旧落盘数据，不是新后端计算值。

## 4. 仍未解决（P1/P2）

- 皮套人 `stageMap` 六键零命中、0/92 映射；真实工作流/阶段归类（P1 `rowBy/area`）未实现。
- 风险/缺口仍进入行动队列（35 条 issue 仍算待开始/阻塞），未独立风险视图；`待开始` 含风险卡，不能解读为 35 件可开工任务。
- 04 待裁决为 bullet 文本，当前只产生“0 行告警”，未解析为 OPEN-13 待裁决卡。
- 皮套人 47 份 docs / 26 ADR 存量清理、manifest 死键清理、文档合并归档均需另行授权；本轮未改皮套人。
- 4.0.2 仍为本地候选，未推送/未建 tag/Release/未发布 npm。
