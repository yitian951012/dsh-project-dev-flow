# 兼容与加固验证记录：3.9.1 / DSH 0.3.0-rc.4

> 状态：**GitHub Release v3.9.1 已发布并回读；npm 3.9.1 也已由维护者手动发布**（agent 未执行 npm publish，registry 回读无 attestations，不属于 OIDC 自动发布）。发布日期：2026-12-19（Asia/Shanghai）；npm 实际回读补记于 12:06。GitHub 发布/附件指纹见 [release-3.9.1.md](release-3.9.1.md)，npm 实际回读与来源差异见 [npm-publication-3.9.1.md](npm-publication-3.9.1.md) §0。
> 机器可读副本：[compat-3.9.1-dsh-0.3.0-rc.4.json](compat-3.9.1-dsh-0.3.0-rc.4.json)。真机记录：[live-3.9.1-dsh-0.3.0-rc.4.md](live-3.9.1-dsh-0.3.0-rc.4.md)。

## 1. 实测环境

| 项 | 值 | 来源 |
| :--- | :--- | :--- |
| DSH | `0.3.0-rc.4` | `dsh --version` exit 0；runtime.json `desktopVersion`；ASAR 内 `dsh` / `dsh-app-boot` / `dsh-client-ui-conversation` / `dsh-client-ui-workspace` 等版本一致 |
| Node | `v24.22.3` | `node --version` / verify 输出 |
| npm | `11.19.1` | `npm --version` |
| 包版本 | `3.9.1` | `package.json` / `package-lock.json` |
| 上一个公开版本 | `3.9.0`（GitHub `v3.9.0` + npm latest） | npm registry 回读见 §4 |

**升级指南核对**：rc.4 安装包内 `dsh/docs/upgrade-guide/README.md` 最新一节仍为 `v0.3.0-rc.2`，没有 rc.3/rc.4 专门条目；因此本轮不以“没有指南条目”推断无变化，而是直接读取 ASAR 内 rc.4 源码关键契约并在真实 rc.4 桌面/工具运行时核验。

## 2. 实际执行结果

| 命令 / 实测 | exit | 结果 |
| :--- | ---: | :--- |
| `node scripts/verify.mjs --json` | **0** | `ok:true`，`dshVersion:"0.3.0-rc.4"`，`node:"v24.22.3"`；validate / sources / lock / patch / test / test:source / pack 七步全过 |
| `node scripts/run-tests.mjs` | **0** | **353 tests / 38 suites；pass 353、fail 0、cancelled/skipped/todo 0**（原 352 + 1 条 rc.4 ToolRunContext 协作取消回归） |
| `verify` 的 `test:source` | **0** | 作者侧集成 2/2 |
| `verify` 的 `pack` | **0** | 发布提交内容 dry-run `202 files / 5775920 bytes`，与随后从干净 tag 生成的正式 Release tgz 大小/条目一致（tgz SHA-256 见发布记录；发布后追加的 evidence 不在 tgz 内） |
| `node scripts/smoke-profile.mjs`（一次性副本、清继承 profile 环境、隔离 `DSH_HOME`） | **0** | 真实 rc.4 CLI：安装 bundle、profile 记录依赖、dump-config、preset 装配、模式名、tool-schedule disabled、三簇未由本包声明且 base-only 根行存在、卸载、preset 消失；**12 项全过** |
| `project_board action=projects`（当前运行中的 rc.4 会话真实工具调用） | 工具返回 ok:true | `configured:2, configReceived:true`；`项目管理` rev6/150、`计算器` rev12/32，available:true；notices/errors 空。只读，无写盘 |
| Computer Use 真机功能面 | 通过 | 侧栏看板只读打开（rev6/150、drift 提示正常）、输入框流程面板、五阶段与仅手动标签、点需求受理只插入 `/project-intake` 未发送、聚焦编辑器 Ctrl+Z 清空、插件详情 v3.9.0 徽标/事实源标签正常；详见 live 记录与 8 个截图/裁切文件 |

## 3. rc.4 源码契约核对与适配

| 契约面 | rc.4 源码事实 | 本插件处理 |
| :--- | :--- | :--- |
| 工具注册 | `ToolDefinition` 必填 `output { schema, render, presentationMeta? }`；注册时 `assertToolDefinition` + `assertSupportedJsonSchema`；`guidance { section?, order, text, retirement? }` 仍支持，`TOOL_REPORT` 仍为 2900 | 现有 output.schema/render 与 guidance 保留，真实 rc.4 调用通过 |
| 工具执行签名 | `execute(args, exec: ToolRunContext)`；`exec.signal` 用于协作取消，异步工作须观察或转发并在自有工作静止后结算 | **3.9.1 代码适配**：`index.js` 的 execute 读取 `exec.signal`；预取消返回 `{ok:false,status:499,code:'aborted'}` 不读写；`file-lock.mjs` 等锁循环观察 signal；`board-store.mjs` 在获取锁前后/写入前检查，取消返回 aborted 且不写盘；新增回归验证预取消与等锁 abort，rev/overlay/历史/临时文件不变 |
| 工具 host/concurrency | `host` 省略 = 仅本地主机，跨主机调用在策略前失败；`isConcurrencySafe` 省略 = 独占调度 | `project_board` 仅读写本机 profile/项目路径，保持省略 `host` 即只本地；写操作不 declare 并发安全，保守独占 |
| tools.restrict | 需 scoped context；`deny` 接受尚未提供且非保留的任意名字；`allow` 才校验继承工具存在 | `preset-budget.js` 的 `{deny:['subagent_fork','workflow']}` 继续合法，不改为 allow |
| webServer | `register({ kind:'exact'|'prefix', path, handler, auth?='required' })`；handler 仍 `(IncomingMessage, ServerResponse, peer?)` | 十个 exact 路由与 auth:'required' 不变 |
| dsh.client/静态入口 | bundle patch + client `platform:'web'`, `immediately:true`, `inject:[conversation]`；静态工厂经模块加载器执行 | 真机插件详情/侧栏/输入框均实际加载显示 |
| 客户端 slots | 四个槽位仍为 `main`、`sidebar.panellist`、`plugins.detail.badge`、`conversation.input.left`；`slots.inject` 声明生命周期语义保持 | 不改注册机制；实际四个面均工作（main=看板、sidebar=项目看板入口、detail.badge=事实源标签、input.left=流程面板） |
| 标准 props | rc.4 仍有 `useWorkspaces`、`useSessions`、`useSession`、`useProjection`、`useInput`、`inputActions`，另加入 `useConversation` | 插件继续使用已验证的 props；未消费 `useConversation`，不依赖不存在的 activeWorkspaceId |
| Workspace / startSession | WorkspaceSnapshot 仍无 activeWorkspaceId；`startSession(workspaceId?, options): void` 及省略继承语义保持 | 客户端注释更新为 rc.2 起至 rc.4 复核一致，逻辑不改；不传不存在字段 |
| 输入阶段/草稿 | `phase: plain|adjudicating|claimed|submitting|sending`，三只读阶段仍冻结；`insertText` 等接口保持 | 真机插入成功、Ctrl+Z 清空；只读阶段集合保持 `adjudicating/submitting/sending` |
| profileContext / preset 行 | profile 启动器仍在插件前提供 profileContext；cordis.patch.yml 引用的所有非本包行在 rc.4 存在；`tool-subagent` 的 `provider/toolName/modelSelection/modelDiscovery`、`tool-subagent-control.interrupt:false`、`plan-mode.section`、`tool-schedule.disabled` 均仍受支持 | preset/budget 不改；隔离 profile rc.4 装配/卸载通过 |

> 结论：rc.4 未发现需要变更看板数据契约或客户端 API 用法的破坏性变化；需要适配的代码点是 host 工具 `ToolRunContext` 协作取消契约，已在 3.9.1 落地并验证。

## 4. 发布状态与来源差异（2026-12-19 回读；npm 状态于 12:06 补记）

- **3.9.1 / GitHub**：已推送 `main` → `9a9a41d`，创建并推送 annotated tag `v3.9.1`（tag object `ea79dfa…`），GitHub Release 于 `2026-12-19T02:44:30Z` 发布并回读附件 `202 files / 5775920 bytes` / `sha256:f2524aa3…` / integrity `sha512-SMry8KbE…`。
- **3.9.1 / npm（后续维护者手动发布）**：`version=3.9.1`、`dist-tags={"latest":"3.9.1"}`、`time["3.9.1"]=2026-12-19T02:56:07.775Z`；registry `gitHead=4bc6f9ea7de6f81ec5842b60bb1cb23c481b166c`、`dist.integrity=sha512-ZFA2e9O5eAXDvAXQ67Wipwl3XRqDmgPynnf5FMz7V7p5NQn7iwsTUYGpi8UzXXFq4YfW/KBwJf7AJ/9Mshh3FA==`、`shasum=1d058878fcacd35698b045c8e528c77e029d8fbc`、`fileCount=205`、`unpackedSize=7723217`；回读无 `dist.attestations`。agent 始终未运行 `npm publish`；发布 workflow 无运行记录，不能把此次上传写成 OIDC 可信发布或带 provenance。
- **3.9.1 来源差异**：GitHub 附件从发布 tag `9a9a41d` 的 202-file 工作树打包；npm registry 制品的 `gitHead` 是之后的 docs/evidence 回填提交 `4bc6f9e`，`fileCount=205`、大小更大，integrity/shasum 亦不同。两者同为 `3.9.1` 但不是同一字节包；两类来源不可互套指纹，npm 以 registry 为准、GitHub 以 Release digest 为准。详见 [npm-publication-3.9.1.md](npm-publication-3.9.1.md) §0。
- **3.9.0（历史；当时由维护者手动发布）**：当时回读 `latest = 3.9.0`、`legacy = 2.1.2`；registry `gitHead = 57aace5…`、integrity `sha512-Y7Ju…`、shasum `2c6a816d…`、发布时间 `2026-12-15T05:16:48.270Z`。GitHub Release v3.9.0 附件（tag `0a729df`，190 files / 4188513 bytes / `sha512-vrGs…`）与 npm registry 3.9.0（从 `57aace5` 口径打包）同样不是同一字节包，详情见 [npm-publication-3.9.0.md](npm-publication-3.9.0.md) §0。

## 5. 未验证 / 不外推

- rc.4 真机本轮覆盖只读看板、面板/草稿与真实工具只读调用；**未在 rc.4 上重新执行完整临时项目绑定→写入→解绑 E2E**。rc.2 全量真机证据保留为历史（3.9.0）；3.9.1 的写入/取消不变量由自动化 353 条覆盖，不把历史 rc.2 结果冒充 rc.4 全量写入实测。
- 未做逐像素视觉回归、完整 WCAG/无障碍审计、系统级拖拽压力测试。
- 未验证真实模型会话的技能自动路由与 slash 成功率、工具 token 实测、真实模型任务成功率。
- 不对 `engines.dsh` 区间内每个版本或未来 rc 作自动兼容保证。
- `exec.signal` 取消已由自动化测试覆盖；当前对话工具接口不能向真机调用主动注入已取消 signal，故未在真机模型调用中人为触发 abort。
- 3.9.1 已手动发布到 npm，但 registry 回读无 `dist.attestations`；GitHub Actions OIDC 自动发布、自动 provenance 与 Socket 分数变化尚未发生/未验证，不在本记录背书范围。
