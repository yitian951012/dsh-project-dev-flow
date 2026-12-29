# 独立评审修复批次（2026-12-29）

> 针对独立审查对 `e60ac0d` 的 5 项发现；只修插件侧，皮套人文件保持只读。

## 1. 已修复

1. **`adapt-project --write --rebind` 空扫描写坏 manifest**：已有 manifest 且 `--rebind` 扫描不到任何表时直接拒绝写盘（exit 1），现有 `tables` 原样保留，不再写 `tables: []`。
2. **`adapt-project --strict` 诊断不可用假绿**：`buildBoardDiagnostics` 降级返回空诊断时带 `诊断不可用` warning；`--strict` 识别该 warning 并退出 1（清单无效/诊断不可用不再假绿）。
3. **导入后诊断不刷新**：`importBoard` 返回 `payload.board` 但无顶层 `diagnostics` 时触发一次 `reloadTick` 增量，重新 GET `/board` 刷新诊断；已有 diagnostics 的响应仍直接复用，不额外拉取。
4. **CHANGELOG 自相矛盾**：4.0.2 标题/开头改为“P0 止血、五开放队列、工作流/风险/文档来源视图；DEC-039~044”，移除“不含 P1/风险分域”的旧句；未验证项改为真实模型 E2E/皮套人写操作/数据清理/发布，不再把已做 P1 列为未做。
5. **桌面复验缺口**：本轮完成 F5 客户端 + 只读截图（见下）；DEC-044 的 host 新代码（04 解析 + docs.files）仍需用户重启 DSH 后补一次真实桌面只读复验，证据不冒充 live。

## 2. 验证

| 命令 / 检查 | 结果 |
| :--- | :--- |
| `node scripts/run-tests.mjs` | **425/425 pass** |
| `node scripts/verify.mjs --json` | **exit 0**；validate / sources / lock / patch 通过；单测 425/425；来源集成 2/2；pack 240 files |
| 新增测试 | `adapt --write --rebind` 空扫描拒绝且 manifest 不变；`--strict` 诊断不可用退出 1；import 无 diagnostics 时补 GET /board 并刷新诊断 |
| 真实桌面 | 重启后客户端 F5 截图可见五列/视图页签；DEC-044 文档来源视图与 OPEN-13 卡的 live 复验需再次重启 host |

## 3. 仍未验证/边界

- 皮套人 `board.json` 仍 rev65/100 条/overlay 0，docs 47 份；未写 manifest、未重新导入。
- 4.0.2 仍为本地候选，未推送/未建 tag/Release/未发布 npm。
- 真实模型会话/自动顾问 E2E、皮套人写操作、P2 置信度/多归属模型未做。
