# DEC-045 卡片详情 + 只读原文定位（4.0.3 本地候选）

> 日期：2027-01-02。范围：插件侧；**皮套人项目保持只读，未写 manifest/board/docs，未重新导入**。承接 DEC-044 后的产品评审结论：卡片只有摘要与「调整」，搜索却能命中 criteria/evidence/severity/area，且缺少可核验的来源定位。4.0.2 候选冻结为其历史验证点；本批另起 **4.0.3 本地候选**（未推送、未建 tag/Release、未发布 npm）。

## 1. 实施内容

### 1.1 后端只读原文接口

- 新增 `GET /project-board/source`（`index.js` 的 `createBoardRoutes` / `apply` 挂载，exact + auth required，与 `/board` 同级），并导出同形 `sourceRouteHandler` 供测试/调用。
- 参数：`project` 或 `root`（至少一个）、`doc`（相对项目根的文档路径）、`line`（可选正整数，默认 1，越界按文件范围裁剪）、`context`（可选 0..20，默认 3）。非 GET 返回 405。
- 安全与边界：`docs` 必须位于项目根内；`doc` 经词法 + `inspectPathContainment`（含 junction 真实落点）校验，必须落在目标项目 docs 根内；拒绝绝对路径、`..`、目录外、非普通文件与越界 junction；仅 UTF-8 文本（拒绝 NUL 与非法 UTF-8）；单文件 ≤2MB（stat 与实际读取双重检查）；最多返回 41 行；不写盘、不生成缓存、不回显绝对路径（`doc` 规范为 POSIX 相对路径）。
- 类型化错误：400（参数/越界/非文本）、403（不可读）、404（文档不存在/未知项目）、405（方法不允许）、413（过大）、500（未预期读取失败，不回显异常栈或绝对路径）。

### 1.2 前端卡片详情抽屉

- `client/client.js`：每张卡片增加「详情」按钮（`data-action="detail"`，`aria-haspopup="dialog"`），`Card/Cell/StageRow/Matrix` 逐层传递 `detailKey/onOpenDetail`；新增纯展示 `DetailDrawer` 组件与 `DetailDrawer` 渲染挂载。
- 字段：完整 ID、类型、标题、证据状态、原始队列、人工覆盖/备注、`severity / evidence / criteria / area / cost / why / related / anchor`；缺失/空值统一写 **「文档未提供」**，不显示 `undefined` 或伪造值（数组/对象降级为可读文本）。
- 原文：打开详情触发只读 `GET /project-board/source?project|root&doc&line&context=3`；显示行号+文本、总行数，目标行 `data-anchor="true"` 加粗高亮；「复制路径:行号」支持 Clipboard API，不可用时降级为 `execCommand('copy')`，再失败提示手动复制，不抛错。
- 降级：无锚点/缺行号不发 `/source`，仅显示 anchor 并说明原因；HTTP 404/405/501 或响应非 JSON 标为「后端不支持」；`ok:false` 业务错误显示后端原因；所有失败都只影响来源区，字段与抽屉保留。
- 只读生命周期：详情独立代次 `detailEpochRef` + `AbortController`；Esc（抽屉或根容器）、关闭按钮、遮罩点击、切项目、刷新、导入、解绑、绑定都会清理详情并中止在途请求，迟到响应不得回填；打开/关闭/复制不产生任何写请求、不改 `rev`/`overlay`/history；无写入入口。

### 1.3 测试

- 新增 `tests/board-source.test.mjs`（8 项）：合法 root/project 寻址与默认/显式 context、行越界裁剪/最多 41 行/空文件/CRLF/BOM、docs 根边界（`..`/绝对路径/目录外/junction）、不存在/目录/二进制/超大文件、非法参数/缺项目/未知项目/非 GET、自定义 docsRoot、只读不写盘（目录与 mtime 快照不变）、路由挂载形状（exact + auth required）。
- `tests/client-panel.test.mjs` 新增 2 项 DEC-045 回归：详情字段与 `/source` 参数/上下文行/目标行标记/复制降级/Esc/关闭/根容器 Esc/零写请求；404/业务错误/缺行号/缺路径降级、错误原因、切项目/刷新清理详情。

### 1.4 版本与文档

- 版本 `4.0.2 → 4.0.3`（`package.json`、`package-lock.json`、`compatibility.json`、`tests/compatibility.test.mjs`）；`release.current` 仍为 `local-candidate-not-published`、`tag:null`、`githubRelease:null`、`npmPublishExecutedByAgent:false`。
- 更新 `README.md`、`MIGRATION.md`、`detail/DETAIL.md`、`CHANGELOG.md`、`evidence/README.md`；修正 DEC-044“剩余问题清空”过度宣称（改为本批完成项/部分完成，后续见 DEC-045）。
- 决策登记：`E:\dsh-workspace\项目管理\docs\02_入口_决策登记.md` 新增 DEC-045，并重新生成 `sources.lock.json`（39 份文档）。

## 2. 验证

| 命令 / 检查 | 结果 |
| :--- | :--- |
| `node scripts/run-tests.mjs` | **437/437 pass**（新增 8 + 2 项回归） |
| `node scripts/verify.mjs --json` | **exit 0**；validate / sources（39/39）/ lock / patch 通过；单测 437/437；来源集成 2/2；pack 251 files |
| `node scripts/smoke-profile.mjs` | **exit 0**；隔离 profile 全部断言通过 |
| 只读调用 `sourceRouteHandler`（真实皮套人 docs/04 第 39 行） | status 200；`doc=docs/04_入口_待裁决台账.md`、`line=39`、`total=71`；返回第 37–41 行，第 39 行为 OPEN-13 bullet |
| 真实桌面只读复验（DSH 0.4.0-rc.2） | 见 `evidence/live-4.0.3-dsh-0.4.0-rc.2.md`：OPEN-13 / G-01 / T-02 详情抽屉与原文上下文真实可见、目标行高亮；皮套人 rev66/101/overlay0 未变 |

## 3. 仍未做 / 边界

- 4.0.3 为本地候选：**未推送、未建 tag、未创建 GitHub Release、未发布 npm**；发版需用户明确授权并走 `AUTHORING.md` 发布链。
- 皮套人 `board.json` 保持 rev66/101/overlay 0，manifest 未写 `rowBy=area`、未清理死键、未重新导入、docs 未清理。
- 未验证：真实模型会话/自动顾问 E2E；真机剪贴板复制成功路径与真机 Esc（由自动化测试覆盖）；跳编辑器/打开外部文件未做（无宿主文件打开契约，属另行评估）。
- P2 置信度/多归属/状态词典本批不做；仍为显式 `rowBy` 与确定性归类，不自动猜阶段。
