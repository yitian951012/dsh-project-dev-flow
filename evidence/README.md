# 证据索引（evidence）

> 本目录**不参与默认上下文**，只用于回答「这个案例当时凭什么这样判断」。
> 它不随技能目录加载，也不进入人格段；只有人显式要求溯源时才读取。

## 1. 证据可获得性三态

| 标记 | 含义 | 能否被第三方独立复现 |
| :--- | :--- | :--- |
| `bundled` | 随包提供，可直接核对 | 可以 |
| `external` | 外部可访问（仓库、报告链接） | 可以，但受访问权限影响 |
| `unavailable` | 只有摘要或摘要 + 时点，原始产物未保留 | **不可以**，不得宣称可复现 |

本包当前**没有** `bundled` 级原始证据：三个案例的证据级别均为 `unavailable`（原项目产物与现场未随包发布）。
因此案例正文只写机制、结论与代价，不写「可复现某数字」这类断言。

## 2. 案例溯源表

| 案例 | 证据级别 | 依赖的源文档 | 说明 |
| :--- | :---: | :--- | :--- |
| [文档治理收敛](../cases/docs-governance/case.md) | unavailable | 文档审计、生命周期登记、唯一索引 | 只保留审计结论与索引结构变化 |
| [No-Go 到 GO](../cases/no-go-to-go/case.md) | unavailable | 全量测试报告、复测报告 | 只保留判定逻辑与关注点，不含项目数字 |
| [检查器假绿](../cases/false-green-guard/case.md) | unavailable | 不变量守卫、技术债计划、实测问题 | 只保留失败机制与判别方法 |

## 3. 使用规则

1. 引用证据必须写明级别；`unavailable` 只能作为「当时的判断依据」，不能作为「今天仍然成立」的证明。
2. 不把证据摘录复制进 `methods/` 或 `skills/`：那会把历史数字带进默认上下文。
3. 若要把某条案例升级为通用规则，必须补齐 `bundled` 或 `external` 级证据，并由人类裁决。
4. 新增证据必须脱敏：无绝对路径、无账号、无内网地址、无凭据、无可识别业务数据。

## 4. 与来源清单的关系

每份源文档的去向与哈希记录在 [`../sources.lock.json`](../sources.lock.json)；本目录只登记**证据级别与案例对应**，不复制源文档正文。
源文档变更后先跑 `node scripts/check-sources.mjs`，不一致时重新评审提炼内容，而不是静默更新哈希。

## 5. 发布证据索引（`release-*.json|md`）

`release-evidence.mjs` 在 2.1.1 才引入，因此 2.1.0 及更早没有同类文件。逐版状态：

| 版本 | 文件 | verify 结论 | 基线 commit | tests / pack | Node / 包内 YAML | 三态 | 备注 |
| :--- | :--- | :---: | :--- | :--- | :--- | :---: | :--- |
| `2.1.0` | **无** | n/a | — | — | — | unavailable（不适用） | 发布当时无 `release-evidence.mjs`；可复现证据是 npm 上的 tarball：`shasum 5c10910c…`、`gitHead 3f32e9d`、55 files（`npm view …@2.1.0 dist`） |
| `2.1.1` | `release-2.1.1.json|md` | ok=true | `36640ae` | 165 / 36；68 files | v22.23.0 / 未验证 | bundled | 发布当时生成；该版于 **2026-11-24T08:21:18Z 补发到 npm**（`legacy` tag），`dist.shasum b64fd9d0…` 与归档附件 SHA1 一致 |
| `2.1.2` | `release-2.1.2.json|md` | ok=**false** | `6b5dd3c` | metrics 空（该树脚本缺陷）；72 files | v24.22.3 / 未验证 | **unavailable**（事后补录） | 唯一失败原因是 `docs/02` 哈希前移（不可复现）；`patch/test/test:source/pack` 均 exit 0；见文件内「补录说明」。该版已于 2026-11-24 补发到 npm（当前 `legacy` 指向它），`dist.shasum 406b6f9d…` 与归档附件 SHA1 一致 |
| `2.1.3` | `release-2.1.3.json\|md` | ok=true | `8e87e98` | 170 / 38；72 files | v24.22.3 / 2.9.1 | bundled | **早于 npm 发布的快照**（生成于 2026-11-23 21:39）；同版随后发布到 npm：2026-11-23T14:33:52Z，`dist.shasum fc5e234c…`、78 files、`gitHead 766de1b`——以 [npm-publication-2.1.3.md](npm-publication-2.1.3.md) 为准 |
| `3.0.0` | `release-3.0.0.json\|md` | ok=true | `bd9fcb5` | 223 / 2；96 files | v24.22.3 / 2.9.1 | bundled | 本地封板提交 `af7f55d`，已于 2026-11-26 发布至 npm 与 GitHub Release `v3.0.0`；桌面端侧栏看板出数于 2026-11-28 实测通过 |
| `3.0.1` | `release-3.0.1.json\|md` | ok=true | `dced524` | 236 / 2；97 files | v24.22.3 / 2.9.1 | bundled | 封板提交 `7c7f8fe`，已于 2026-11-28 发布至 npm（`latest = 3.0.1`，`shasum db02b2ec…`、99 files）与 GitHub Release `v3.0.1`；桌面端输入框入口核心交互 V1–V5 已实测通过 |
| `3.1.0` | `release-3.1.0.json\|md` | ok=true | `7b3d419` | 277 / 2；103 files | v24.22.3 / 2.9.1 | bundled | 2026-11-30 发布 npm 与 GitHub Release `v3.1.0`（看板写通道） |
| `3.2.0` | `release-3.2.0.json\|md` | ok=true | `238db70` | 284 / 2；107 files | v24.22.3 / 2.9.1 | bundled | `latest = 3.2.0`；GitHub Release `v3.2.0`（技能目录自检 / 工具 guidance / 预设预算） |
| `3.2.1` | `release-3.2.1.json\|md` | ok=true | `202b128` | 286 / 2；109 files | v24.22.3 / 2.9.1 | bundled | 仅 GitHub tag/release（npm 不发布）；插件详情页 badge |
| `3.3.0` | `release-3.3.0.json\|md` | ok=true | `d1b19f1` | 286 / 2；111 files | v24.22.3 / 2.9.1 | bundled | DSH `0.3.0-rc.1` 适配（零代码改动，见 `compat-3.3.0-dsh-0.3.0-rc.1.*`）；未发布 |
| `3.3.1` | `release-3.3.1.json\|md` | ok=true | `3a80783` | 292 / 2；116 files | v24.22.3 / 2.9.1 | bundled | 缺陷修复（工具无损 JSON / 槽位注册隔离 / 决策表排版）+6 条回归；另见 `live-3.3.1-dsh-0.3.0-rc.1.*`（rc.1 重启后 live 验收）；GitHub release `v3.3.1` + tgz（`sha256 2338e5a4…`）。**2026-12-15 回读更正**：npm 已发布 3.3.1（registry `gitHead aec4ff0…`、`fileCount 121`，与预备证据不同）；见 `npm-publication-3.3.1.md` 日期补记 |
| `3.8.0` | `release-3.8.0.json\|md`（预标签快照） | ok=true | `5e37764`（早于 tag `1ec3cc3`） | 146 files / 374327 bytes（快照） | v24.22.3 / 2.9.1 | bundled（历史快照） | 2026-12-14 GitHub tag/Release `v3.8.0` 与 tgz（374431 bytes）；**npm 未发布**。验证记录为 rc.1 / 真实会话 `not-run`；附件与当前 HEAD 的差异见 `npm-publication-3.8.0.md` |
| `3.9.0` | `compat-3.9.0-dsh-0.3.0-rc.2.json\|md` + `live-3.9.0-dsh-0.3.0-rc.2.md` + `npm-publication-3.9.0.md`（GitHub 与 npm 均已发布） | 见证据文件 | tag `v3.9.0`（annotated `ef04fd2…`）→ `0a729df`；最终验证树 `5a9f657` 后仅补文档 | 352 tests / 2 source；GitHub tag 制品 **190 files / 4188513 bytes**；npm registry 3.9.0 另源（gitHead `57aace5…`） | v24.22.3 / 2.9.1 | bundled（已发布） | DSH `0.3.0-rc.2` 契约适配 + 并发/权限/路径加固；Computer Use 真机功能验收完成并修复空白流程会话误导文案；GitHub Release v3.9.0 于 2026-12-15T05:03:50Z 发布（附件 sha256 `52d66960…`）；**维护者已发布 npm 3.9.0**（2026-12-15T05:16:48.270Z，latest=3.9.0、integrity `sha512-Y7Ju…`，与 tag 附件并非同一字节包，见 `npm-publication-3.9.0.md` §0）；逐像素视觉/完整无障碍/真实模型路由未验证 |
| `3.9.1` | `compat-3.9.1-dsh-0.3.0-rc.4.json\|md` + `live-3.9.1-dsh-0.3.0-rc.4.md` + `release-3.9.1.json\|md` + `npm-publication-3.9.1.md`（GitHub 与 npm 均已发布；npm 由维护者手动） | 通过（GitHub 与 npm 均已回读） | annotated tag `v3.9.1`（`ea79dfa…`）→ 发布提交 `9a9a41d`；前序 feat 提交 `d2450b1` | 353 tests / 2 source；正式 Release tgz **202 files / 5775920 bytes**，SHA-256 `f2524aa3…`；隔离 rc.4 烟测 12 项 + 3.9.0 tgz→3.9.1→回滚3.9.0→卸载通过 | v24.22.3 / 2.9.1 | bundled（GitHub Release 与 npm 均已发布；npm 手动） | **DSH `0.3.0-rc.4` 适配 + 用户手册重构**：host 工具 `ToolRunContext.signal` 协作取消（预取消/等锁 abort 不写盘）；README/DETAIL/MIGRATION/AUTHORING 分工重写，明确绑定默认勾选写盘与撤销边界；rc.4 只读真机观察（详情 v3.9.0 徽标为升版前源码，详见 live 记录）、真实 `project_board projects` 只读成功；GitHub Release v3.9.1 于 2026-12-19T02:44:30Z 发布并回读附件 digest；**npm 3.9.1 后由维护者手动发布**：2026-12-19T02:56:07.775Z，当前 `latest=3.9.1`、`gitHead=4bc6f9e…`、integrity `sha512-ZFA2…`、fileCount205；与 GitHub tag 附件（`sha512-SMry…`、202 files）不是同一字节包；未返回 `dist.attestations`，非 OIDC/workflow 发布；rc.4 完整写入 E2E/逐像素/无障碍/真实模型路由未验证 |

| `3.10.0` | `compat-3.10.0-dsh-0.3.0-rc.4.json\|md`（阶段顾问 M0–M2，本地候选未发布） | 通过（候选 verify） | 工作树候选（未 commit/push/tag/Release） | 365 tests / 2 source；pack dry-run 209 files；真实 Agency 1.6.0 目录核对 331 persona / 11 mapped slugs | v24.22.3 / 2.9.1 | bundled（本地候选，未发布） | 可选阶段顾问只读路由 `project_experts`；默认 `off`、仅 `suggest` 只读单专家建议；人工确认后才可 summon_expert；权限守卫拒绝委托调用者管理专家/写看板；真实模型会话/活体 ctx.get/GUI/自动/团队未验证（DEC-027） |

| `4.0.0` | `compat-4.0.0-dsh-0.3.0-rc.4.json\|md` + `live-4.0.0-dsh-0.3.0-rc.4/` + `release-4.0.0.json\|md`（阶段顾问大更新 + 用户文档通俗化 + 真实桌面 E2E/auto 证据；GitHub Release v4.0.0 与 npm 4.0.0 均已发布，npm 由 GitHub Actions OIDC 自动发布） | 通过（verify exit 0；GitHub Release/附件、Actions run、npm registry/attestations 均已回读） | annotated tag `v4.0.0`（tag object `66a4b115…`）→ 发布提交 `9d6f00f`；发布后 docs-only 证据提交另行推送 | 380 tests / 2 source；pack 222 files；正式 tgz **7,341,425 bytes / 222 files**，SHA-256 `279bf825…`；隔离烟测 12 项 + 正式 tgz 安装读回 4.0.0 | v24.22.3 / 2.9.1 | bundled（GitHub Release v4.0.0 Latest；npm 4.0.0 latest 自动 OIDC 发布成功，带 SLSA provenance；详见 npm-publication-4.0.0.md） | **用户文档通俗化重构**（README/DETAIL/MIGRATION）；DEC-028/029：真实 `team-product`/`team-technical`、`expertSlug`、`summon_experts` 组合自动团；事件追踪→`stage:auto`；**宿主 pre-step 真自动咨询并注入顾问材料（auto 产品团 3 专家 completed status ok；单专家 Technical Writer completed status ok）**；suggest 真实验证推荐/确认门槛/面板候选/插入草稿不发送/Ctrl-Z；发现并修复 swallowed-abort 分类缺陷；真实模型质量/成本仅单次观察、残余权限风险见证据 |

| `4.0.3` | `dec-045-card-detail-source.md` + `live-4.0.3-dsh-0.4.0-rc.2.md` + `live-4.0.3-dsh-0.4.0-rc.2/` + `compat-4.0.3-dsh-0.4.0-rc.2.md\|json` + `compat-4.0.3-dsh-0.4.0-rc.2/` + `release-4.0.3.md\|json` + `npm-publication-4.0.3.md`（卡片详情 + 只读原文定位；DSH 0.4.0-rc.2 兼容核对与 0.4.1-alpha.2 预检；独立于 4.0.2 候选；GitHub Release v4.0.3 已发布，npm 4.0.3 由 GitHub Actions OIDC 自动发布） | 通过（verify exit 0；437/437 单测 + 2/2 来源集成；隔离烟测 exit 0；DSH 0.4.0-rc.2 真实桌面只读复验；alpha.2 仅隔离 profile 烟测通过；GitHub Release/npm Actions run/registry/attestations 已回读） | annotated tag `v4.0.3`（tag object `d376ce1f…`）→ 发布提交 `78cb938`；GitHub Release v4.0.3 **Latest**；npm 4.0.3 **latest**（GitHub Actions OIDC 自动发布，run 53292970950 success） | 437 tests / 2 source；pack 254 files（tag 提交）；GitHub 附件 8,579,254 bytes / SHA-256 `e00133e6…`；npm 制品 8,578,879 bytes / SHA-256 `7eceb816…` | v24.22.3 / 2.9.1 | bundled（GitHub Release v4.0.3；npm 4.0.3 自动发布，带 2 份 attestations） | DEC-045：卡片详情只读抽屉（完整派生字段、缺失显示文档未提供、复制 anchor）；GET /project-board/source 只读原文上下文（docs 根限制、越界/junction 拒绝、2MB/41 行上限、404/业务失败局部降级）；Esc/关闭/切项目/刷新清理详情；真实桌面 OPEN-13/G-01/T-02 只读复验通过；DEC-046：DSH 0.4.0-rc.2 新增 new-text-file-permissions 无影响、运行时零改动、verifiedRuntime 推进到 0.4.0-rc.2；0.4.1-alpha.2 预检（指南无阻断、临时隔离 smoke exit 0；不写入 verifiedRuntime；CUA 需 0.4.1+ 显式 tool-cua）；皮套人未改；P2/发布/真实模型 E2E 未做 |
| `4.0.2` | `p0-board-classification.md` + `doc-governance.md` + `dec-042-known-issues.md` + `dec-043-p1.md` + `dec-044-remaining.md` + `review-fixes.md` + `cua-4.0.2-verification.md` + `live-4.0.2-dsh-0.4.0-rc.1.md`（看板归类 P0 止血、五开放队列、文档治理、剩余已知问题、P1 工作流/风险分域与插件侧剩余项；本地候选未发布） | 通过（verify exit 0；427/427 单测 + 2/2 来源集成；隔离烟测 exit 0；真实桌面截图复核） | 本地 `main` 候选（不推送、不建 tag/Release、不发布 npm） | 427 tests / 2 source；pack 240 files | v24.22.3 / 2.9.1 | bundled（本地候选，未发布） | DEC-039/040/041/042/043/044：未归类行可见可操作；五开放队列；doing/verify 独立移列；只读映射诊断与跳过表截断；无效 stageMap 目标不落盘；`adapt --strict`、role 零行告警、issue:hold 归阻塞；文档治理默认合并/ADR 准入/doc-lint；rowBy/area 工作流视图；风险与缺口独立视图；04 bullet 待裁决解析；文档来源视图；窄屏/搜索增强；评审修复（rebind/strict/导入诊断刷新/CHANGELOG）；皮套人数据清理与默认 rowBy/发布仍需后续授权 |
| `4.0.1` | `compat-4.0.1-dsh-0.4.0-rc.1.json\|md` + `release-4.0.1.json\|md` + `npm-publication-4.0.1.md`（DSH 0.4.0-rc.1 适配，移除最大适配版本；GitHub Release v4.0.1 与 npm 4.0.1 已发布） | 通过（发布提交 verify exit 0；隔离烟测 exit 0：11 项断言 + 1 项宿主组合观察；desktop 只读 GUI + 路由探测通过；GitHub Release/附件、Actions run、npm registry/attestations 均已回读） | annotated tag `v4.0.1`（tag object `46a45a1…`）→ 发布提交 `6d4a0e9…`；GitHub Release v4.0.1 **Latest**；npm 4.0.1 **latest**（GitHub Actions OIDC 自动发布） | 380 tests / 2 source；pack 227 files；GitHub 附件 7,363,580 bytes / SHA-256 `9499d68c…`；npm 制品 7,363,575 bytes / SHA-256 `893858f3…`；隔离安装 GitHub tgz 与 npm 4.0.1 各 exit 0 | v24.22.3 / 2.9.1 | bundled（GitHub Release + npm 自动发布；正式 Release/SLA 回读见证据） | DEC-035/036/037/038：`engines.dsh >=0.2.3-alpha.3` 只设下界、不设最大适配版本；核对 0.4.0-rc.1 升级指南与宿主/客户端面；业务运行代码零改动；0.4.0-rc.1 安装包已无 workflow 相关包，base-only 只剩 `tool-subagent-fork` 根行，旧“三簇根行”检查改为信息观察（不再计入通过/失败）；desktop profile 本地链接包读回 4.0.1，CLI 拒绝 dump Electron 管理的 desktop profile；真实桌面只读 GUI 复核通过（流程面板：本会话已启用/五阶段/顾问默认 off；项目看板：rev 8 / 150 条记录 / 阶段 8 / 门禁 2；未同步未发送未写操作，已恢复视图；GET health 与 advisor 均 401、未知路径 404）；真实模型/写操作 E2E 未重跑；未来版本按 AUTHORING §10.2.1 每版轻量烟测后才更新 verifiedRuntime（DEC-037）；发布授权与回执见 DEC-038 |

> `pack` 数是「生成证据那一刻的打包面」；证据文件/文档入库后包体变大。发布包的指纹以 npm registry 为准。**2026-12-27 自动发布后 `npm view` 当前回读**：`version = 4.0.1`、`latest = 4.0.1`，由 GitHub Actions OIDC 自动发布（run 52050500627 success，`_npmUser=GitHub Actions <npm-oidc-no-reply@github.com>`，integrity `sha512-Heln6…`，attestations 2 份），GitHub Release v4.0.1 为 Latest（附件 `9499d68c…`），详见 `release-4.0.1.md` 与 `npm-publication-4.0.1.md`。**2026-12-20 回读（历史，4.0.0 现为 previous）**：`version = 4.0.0`、当时 `latest = 4.0.0`，由 GitHub Actions OIDC 自动发布（run 50623313112 success，`_npmUser=GitHub Actions`，integrity `sha512-7UuWR…`，attestations 2 份），详见 `npm-publication-4.0.0.md`。**2026-12-19 历史回读**：当时 `version = 3.9.1`、`latest = 3.9.1`；3.9.1 由维护者手动发布，registry `gitHead=4bc6f9e…`、integrity `sha512-ZFA2…`、shasum `1d058878…`、fileCount205，无 `dist.attestations`，与 GitHub Release 附件另源，详见 `npm-publication-3.9.1.md` §0。3.9.0（历史）已由维护者发布：当时 `latest=3.9.0`、`legacy=2.1.2`，registry integrity `sha512-Y7Ju…` 与 GitHub tag 附件 `sha512-vrGs…` 不同。**2026-12-15 历史回读**：当时 `latest = 3.3.1`、`3.8.0` 仅 GitHub 未上 npm、`3.2.1` 已于 2026-12-11 发布；“latest = 3.2.0 / npm 待手动”早被回读取代。
