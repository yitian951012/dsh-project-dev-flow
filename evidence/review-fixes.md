# 独立评审修复批次（2026-12-29）

> 针对独立审查对 `e60ac0d` 的 5 项发现；只修插件侧，皮套人文件保持只读（未写入/未重新导入）。

## 1. 修复状态

1. **`adapt-project --write --rebind` 空扫描写坏 manifest**：已关闭。已有 manifest 且 `--rebind` 扫描不到任何表时直接拒绝写盘（exit 1），现有 `tables` 原样保留，不再写 `tables: []`；回归测试断言 exit 1、拒绝文案、manifest 字节不变。
2. **`adapt-project --strict` 诊断不可用假绿**：已关闭。清单无效/诊断降级（`诊断不可用` warning）时 strict 退出 1；补充残余缺口：docs 目录缺失时 `scan()` 在 strict 下也退出 1（非 strict 保持 exit 2），避免绕过 strict 判断。
3. **导入后诊断不刷新**：已关闭。`importBoard` 返回 `payload.board` 但无顶层 `diagnostics` 时 `reloadTick+1` 补一次 GET `/board`；不可用项目空态导入也补拉（仅 `!currentAvailable && diagnostics` 时才设置 skipNextFetchRef），并补 `boardLoading:false` 结束“读取中…”；测试断言 GET 恰好 +1 且诊断面板恢复。
4. **CHANGELOG 4.0.2 自相矛盾**：已关闭。标题/开头改为“P0 止血、五开放队列、工作流/风险/文档来源视图；DEC-039~044”，日期更新为 2026-12-29，未验证项不再把已做 P1 列为未做。
5. **桌面复验缺口**：**已关闭（2027-01-01 解锁 Windows 后补做）**。真实桌面只读复验见 `evidence/live-4.0.2-dsh-0.4.0-rc.1.md` 与 4 张截图：皮套人 rev66/101 条，菜单行动计数 `待开始 20 · 进行中 9 · 待验收 4 · 阻塞 24 · 裁决 1`，待裁决列出现 OPEN-13，文档来源视图 47 份/5 登记/42 参考/101 解析/6 跳过表（header-mismatch ×6），按工作流 10 行，风险 35 条（高25/中高4/中5/低1）。未触发同步/写入；皮套人文件未修改（rev66 由外部更新）。

## 2. 验证

| 命令 / 检查 | 结果 |
| :--- | :--- |
| `node scripts/run-tests.mjs` | **427/427 pass** |
| `node scripts/verify.mjs --json` | **exit 0**；validate / sources / lock / patch 通过；单测 427/427；来源集成 2/2；pack 240 files |
| `node scripts/smoke-profile.mjs` | **exit 0**；11 项断言通过 |
| 新增/加强测试 | `--rebind` 空扫描拒绝且 manifest 不变；`--strict` 清单无效与 docs 缺失退出 1；可用项目与不可用空态导入缺 diagnostics 均补一次 GET `/board` 并恢复诊断/看板 |

## 3. 当前状态与边界

- 复核时皮套人 `board.json` 已被外部更新为 **rev66 / 101 条 / overlay 0**（docs 47 份；本批未写入、未重新导入，只读观察）；此前记录中的 rev65/100 为 2026-12-28 快照。
- 4.0.2 仍为本地候选，未推送/未建 tag/Release/未发布 npm；桌面只读复验已于 2027-01-01 补做，发版仍需用户明确授权并走发布门。
- 真实模型会话/自动顾问 E2E、皮套人写操作、皮套人数据清理、P2 置信度/多归属模型未做。
