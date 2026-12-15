# 兼容与加固验证记录：3.9.0 / DSH 0.3.0-rc.2

> 状态：**GitHub Release `v3.9.0` 已发布并回读；npm 待维护者手动上传；真机功能验收完成**。代码提交：`ad982803aa5532c2d8426524b0da48f2de838488`（主体加固与 rc.2 适配）+ `e97e3dd`（真机发现并修复的空白流程会话文案/状态）；最终验证的干净提交：`5a9f657491d1f310ebb16e5028f50f0e11fb0ae8`。
> 机器可读副本：[compat-3.9.0-dsh-0.3.0-rc.2.json](compat-3.9.0-dsh-0.3.0-rc.2.json)。Computer Use 真机逐项记录与截图：[live-3.9.0-dsh-0.3.0-rc.2.md](live-3.9.0-dsh-0.3.0-rc.2.md)。本文件为后续证据/变更日志补录提交，不改变验证过的代码。

## 1. 实测环境（2026-12-15，Asia/Shanghai）

| 项 | 值 | 来源 |
| :--- | :--- | :--- |
| DSH | `0.3.0-rc.2` | `dsh --version`、安装包 runtime.json / ASAR 内核心包 |
| Node | `v24.22.3` | `node --version` / `verify` 输出 |
| npm | `11.19.1` | `npm --version` |
| 包版本 | `3.9.0`（候选） | `package.json` / `package-lock.json` |
| 工作树 | 主体提交时 clean，仅领先 `origin/main` 1 个本地提交；未 push | `git status --short --branch` |

## 2. 实际执行的验证与结果

| 命令 | exit | 实测结果 |
| :--- | ---: | :--- |
| `node scripts/verify.mjs --json` | **0** | `ok:true`；`dshVersion:"0.3.0-rc.2"`；validate / sources / lock / patch / test / test:source / pack 七步全 0 |
| `node scripts/run-tests.mjs` | **0** | **352 tests / 38 suites；pass 352、fail 0、cancelled/skipped/todo 0**（基线 328 + 18 条 hardening + 6 条 rc.2/真机回归增量；其中真机发现的已启用空白会话误显问题由 `e97e3dd` 修复并补用例） |
| `node scripts/verify.mjs` 的 `test:source` | **0** | 作者侧集成 2/2 通过 |
| `node scripts/verify.mjs` 的 `pack` | **0** | `5a9f657`（含 37 个真机证据文件）时 dry-run 189 files / `4053920` bytes；随后只改文档/证据状态，不把该数当发布归档 |
| 隔离 profile `node scripts/smoke-profile.mjs` | **0** | 在主体提交的一次性副本上、清除继承的 `DSH_PROFILE` / `DSH_PROFILE_DIR`、临时 `DSH_HOME` 中 12 项全过：安装 bundle、profile 记录依赖、dump-config、preset 装配、模式名、tool-schedule disabled、三簇未由本包声明且 base-only 根行存在、卸载、preset 消失 |
| `npm run doctor -- --root <工作区>` | **0** | 包级 5 项通过（compatibility 显示已校验 rc.2）；工作区 board `rev=5, items=150, overlay=0`；manifest 缺失仅为告警；只读不改文件 |
| `npm view @yitian951012/dsh-project-dev-flow dist-tags version --json` | **0** | `latest=3.3.1`、`legacy=2.1.2`、`version=3.3.1` |
| **Computer Use 真机 GUI**（运行中的 DSH rc.2 桌面窗口） | 功能验收通过 | 详情页 v3.9.0/事实源徽标；侧栏看板与搜索/抽屉；临时项目真实绑定→铺底→导入、move/patch/undo、no-op/drift/sync、解绑；输入框入口、阶段插入不发送/拒绝重复/Ctrl+Z 清空；新建流程会话、模式选择器；发现并修复已启用空白流程会话的误导文案并在热更新后真机复测通过。35 张窗口原始截图 + 2 张放大裁切，详见 [live-3.9.0-dsh-0.3.0-rc.2.md](live-3.9.0-dsh-0.3.0-rc.2.md) |

> 烟测刻意使用一次性副本：`dsh plugin add` 会建目录联接，脚本已有 lstat 防误删逻辑，但沿用历史事故后的隔离做法，避免任何清理风险触及工作仓库。烟测证明真实 rc.2 的安装/装配/卸载；**不证明** GUI 像素/焦点、真实模型路由或 npm 发布。

## 3. rc.2 源码契约核对（相对 ASAR 内安装包）

- `tools.register`、`guidance/TOOL_REPORT`、`webServer.register({kind:'exact',auth:'required'})`、`customSkillDirs` 的 `!!js` 锚点与 rc.2 一致；`webServer` 保持可选。
- `slots.inject(name, callback)`：回调在声明存在时同步执行，之后随声明折叠释放、再次声明重挂；返回幂等 stop。插件四个槽位都改走该路径，动态回归验证声明前不 register、折叠释放、重声明重挂（4→5 次 register）、卸载清空。
- `uiWorkspace.startSession(...): void`：插件不再把非 Promise 返回误当成功判断；void 时乐观收起，同步抛错保留面板显示 footer；返回 Promise 的旧夹具路径仍兼容。
- 输入阶段：`plain | adjudicating | claimed | submitting | sending`，其中 `adjudicating / submitting / sending` 冻结编辑器并触发面板收起。
- `WorkspaceSnapshot` 只有 `items/archivedSessionIds/pinnedSessionIds/state/phase/error`，没有 activeWorkspaceId；主面板用 `useSessions` 中 `retainedBy.mainView > 0` 的 Session，再按 `sessionIds` 找 Workspace。会话入口省略 workspaceId，由 rc.2 `startSession` 继承当前/最近 Workspace。
- `profileContext.dir` 由 profile 启动器在插件组合前提供；主 `apply` 直接把主上下文放入 runtime，registry 在无 webServer 注入时仍读取正确 profile；缺失时保留环境变量/家目录适配回退。

## 4. 加固回归覆盖（18 + 5 条新增，均先验证旧失败面）

1. HTTP import 强制 ifRev、过期 409、匹配才写并保留 overlay。
2. Agent undo 恢复 done 被 403 拒绝，文件字节与 rev 不变。
3. 显式 docs `../` 越界在 validate/bind 前拒绝且项目外零文件。
4. NTFS junction 指向项目外：真实路径检查标越界，读 422、写拒绝且外部 board 字节不变。
5. 结构损坏的 schemaVersion=1 manifest 不抛 TypeError，返回 manifest_invalid，catalog 可见 notice。
6. 中文多字节 UTF-8 跨 chunk 不损坏；`text/plain; application/json` 被 bad_content_type 拒绝。
7. 存活锁持有者超过 staleMs 仍独占，竞争者 lock_timeout；死锁回收后 5 竞争者最大并发=1。
8. 同 opId 用于不同目标返回 idempotency_conflict，不误报成功、不改其他卡。
9. 稀疏/换序 WBS 表按表头取到正确 id/标题/状态；嵌套 manifest file 正确读取。
10. 非整数 rev / items:[null] 被严格 schema_error 拒绝。
11. CLI import 成功后保留写前快照；损坏 board 不被静默覆盖。
12. 两个并发 bind 均落盘；损坏注册表在铺底前失败、目标项目零写入。
13. 无 webServer 的 headless 上下文仍从 profileContext 读注册表。
14. importIntoBoard 缺失 ifRev 拒绝、首导 ifRev:0 成功、同 opId 重放幂等。
15. 失败原子写不留历史快照、不递增 rev、无锁/tmp 残留。
16. 派生阶段 note、unmapped 源角色、overlay 通过完整 v1 契约校验。
17. manifest 错类型/未知字段/非法 stageMap 全部结构拒绝。
18. scaffold 直接调用也拒绝越界。
19. rc.2 多工作区由 viewed Session 推导出第二工作区路径；迟到 import 不覆盖切换后的乙项目 rev 7/卡片。
20. 四个槽位声明生命周期；adjudicating 收起；startSession 同步抛错留面板；绑定默认/取消 scaffold 均真实发送，导入携带 ifRev。

## 5. 未验证与发布边界（必须保留）

- **已做真机功能验收**：通过 Computer Use 对真实运行中的 rc.2 桌面应用完成上述 26 项功能路径（含键盘输入、Escape、Ctrl+Z、真实会话/空白流程会话切换与模式选择器），并修复复测 1 项真机发现的 UX 问题。证据见 [live 记录](live-3.9.0-dsh-0.3.0-rc.2.md)。
- **仍未做**：逐像素视觉回归、完整 WCAG/无障碍审计、系统级拖拽压力测试；真实模型会话的技能自动路由与 slash 调用成功率；工具 token 实测；真实模型任务成功率。真机功能验收不等同于这些专项验收，也不替代人的最终签认。
- **发布状态**：3.9.0 已推送 `main`、创建 annotated tag `v3.9.0`（`ef04fd2…` → `0a729df`）并发布 GitHub Release，附件 `yitian951012-dsh-project-dev-flow-3.9.0.tgz`（4188513 bytes、190 files、SHA-256 `52d66960…`）下载回读一致。**npm 未由 agent 上传**（`npm view …@3.9.0` 为 E404，`latest` 仍为 `3.3.1`），由维护者按 [npm-publication-3.9.0.md](npm-publication-3.9.0.md) 手动发布并回读。最终人工签认仍归维护者。
- **区间声明**：`engines.dsh` 保持 `>=0.2.3-alpha.3 <0.4.0-0`（DEC-018/019/022），实测仅当前 rc.2（以及历史 rc.1 的旧证据）；不对区间内每个未来版本作兼容保证。
- **工作区数据**：未改写任何项目 `docs/` 台账或 `board.json`；只追加 DEC-022、更新总览指针并重生成源锁。工作区看板仍有历史漂移与遗留业务语料，归档与否由人另决。
