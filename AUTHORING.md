# 内容编写规范（AUTHORING）

> 本文件是插件内容的生产规范，面向内容维护者，随包发布（不进入默认会话上下文）。任何作者（人或 agent）新增/修改 `methods/`、`templates/`、`cases/`、`skills/`、`skills/*/references/` 时必须遵守。
> 违反本规范的内容由 `scripts/validate-package.mjs` 拦下，不靠人工记忆。

---

## 1. 四类资产的分工

| 目录 | kind | 回答的问题 | 不允许出现 |
| :--- | :--- | :--- | :--- |
| `methods/` | `method` | 应该怎样判断和推进 | 任何当前项目的数字、命令、路径、产品名 |
| `templates/` | `template` | 项目要生成什么文档 | 真实项目结论；必须全部使用占位符 |
| `cases/` | `case` | 方法为什么值得采用、在哪里失败过 | 未脱敏的路径/账号/密钥；不得写成「推荐做法」 |
| `references/adapters/` | `adapter` | 某类项目的领域适配地图 | 当前进度数字 |
| `skills/*/references/` | `reference` | 某个技能的按需细节 | 与 SKILL.md 重复的大段正文 |

**判定口诀**：可复用的判断 → method；可填空的文档 → template；带日期与失败过程的真实经历 → case；只能溯源不能推断 → evidence。

---

## 2. 文件头（method / template / case / adapter 必须有）

```yaml
---
id: method-truth-and-lifecycle        # 全局唯一，kebab-case，前缀=kind
title: 事实源分权与文档生命周期
kind: method                          # method | template | case | adapter
domain: governance                    # governance | product | architecture | acceptance | history | operations
authority: fallback                   # fallback | example | evidence-only
lifecycle: active                     # active | historical | archive
status: active                        # draft | active | superseded | closed
version: 1.0.0
applies_when:
  - 需要判断某条结论该信谁
not_for:
  - 把单个项目的取舍当成通用规则
sources:
  - doc:00_入口_文档总索引
review_after: 2027-05-01
---
```

规则：

- `authority: fallback` = 缺省方法，项目明确规则优先；`example` = 只作示例；`evidence-only` = 只作证据索引。
- `lifecycle` 与 `status` 是两个维度：历史案例可以是 `lifecycle: historical` + `status: closed`，仍生效的决策是 `active` + `active`。
- `sources` 使用 `doc:<文件名不含扩展名>` 或 `case:<case-id>`；不得写绝对路径。
- `review_after` 必填，最长不超过 12 个月。

## 3. 篇幅预算

| 文件 | 上限 | 说明 |
| :--- | ---: | :--- |
| `methods/*.md` | 110 行 | 方法正文；细节放 references |
| `templates/*.md` | 90 行 | 占位符 + 必填项 + 校验规则 |
| `cases/*/case.md` | 100 行 | 必须包含失败过程与残余风险 |
| `skills/*/SKILL.md` | 75 行 | 是路由与协议，不是手册 |
| `skills/*/references/*.md` | 70 行 | 单主题，可独立阅读 |

超预算不是硬性运行错误，但 `validate-package.mjs` 会告警；连续两次告警视为缺陷。

---

## 4. 技能文件（SKILL.md）

```markdown
---
name: project-docs
description: 项目文档治理：把项目自己的文档落地成唯一索引 + 活/史/档 + 生命周期登记，并审计漂移与断链。
whenToUse: 用户要求整理、审计、迁移、合并项目文档，或文档与代码开始漂移时。
disable-model-invocation: false
---
```

规则：

- `name` 必须等于目录名，kebab-case，仅小写字母、数字、连字符。
- `description` 一句话说明「什么时候用」，不超过 120 字。
- 历史证据类技能必须 `disable-model-invocation: true`，只能用户显式调用。
- 正文结构固定：**何时使用 → 输入 → 步骤 → 输出 → 停止条件 → 常见错误**。
- 正文不得重复 methods 全文；用「先加载 `methods/xxx.md`」引用。

---

## 5. 占位符约定

模板与技能中一律使用以下占位符，禁止写死具体项目的命令与文件名：

| 占位符 | 含义 |
| :--- | :--- |
| `{{project.name}}` | 项目名 |
| `{{doc:root}}` | 文档根目录 |
| `{{doc:index}}` / `{{doc:decision-log}}` / `{{doc:status}}` | 逻辑文档引用 |
| `{{command:verify}}` / `{{command:test}}` / `{{command:build}}` / `{{command:e2e}}` | 由项目 profile 解析出的命令 |
| `{{role:approver}}` / `{{role:owner}}` | 决策人 / 负责人角色 |
| `{{date:today}}` / `{{commit:head}}` | 日期与提交 |
| `{{evidence:ttl}}` | 证据有效期 |

找不到对应值时，输出「未配置」并进入「未验证」模式，**不得编造命令**。
> **注意（2.1.0 起）**：`{{…}}` 只对 methods / templates / skills 的**正文**有效（模型读到的是字面量）。
> `cordis.patch.yml` 的 prompt 段（persona `prefix`/`suffix`、plan-mode `section`）由宿主求值，
> 那里写 `{{…}}` 会让 preset 装配直接失败（`malformed prompt variable reference`）。
> patch 里一律用 `doc:index` / `command:test` / `role:approver` 这种不带花括号的写法；
> 门禁为 `PATCH-PROMPT-PLACEHOLDER`（`npm run check:patch` 与 `npm run validate` 两处都会拦截）。

---

## 6. 内容红线（validate-package 强制）

1. **禁止项目特定规模数字**：测试用例数、路由数、文件行数、覆盖率、通过数等一律不得出现在 `methods/`、`templates/`、`skills/`、`references/`、`adapters/`。需要量级时写「按项目实测」或给区间，不给具体值。
2. **禁止绝对路径与主机信息**：`E:\`、`D:\`、`C:\Users`、`/Users/`、用户名、内网 IP、`localhost:` 端口。
3. **禁止凭据**：API Key、token、密码、`.env` 内容、账号 ID。
4. **禁止真实作品与可识别业务数据**：真实书名、真实客户、真实原稿片段。案例中统一写「来源项目（下称 P）」。
5. **禁止未授权第三方表达性内容**：大段引用外部作品原文。
6. **禁止把历史当现状**：`lifecycle: historical` 的内容不得被 method 以肯定语气引用为当前事实。
7. **禁止「AI 代签」成为默认流程**：只能写「agent 起草、人类签认」；代理签认只能作为项目级显式策略案例出现。
8. **禁止「100% 完成」类断言**：统一写「候选完成 + 证据链 + 剩余风险」。

允许出现的「来源项目」写法：`来源：P 项目 2026-11 文档治理审计（脱敏，原文不随包发布）`。

---

## 7. 案例的必备结构

`cases/<case-id>/case.md` 必须包含：

1. 背景与约束；
2. 当时的错误判断（**必须写**）；
3. 候选方案与实际取舍；
4. 可观察证据（命令类型、结果量级、时间；不含真实数字以外的主机信息）；
5. 修复后仍未解决的风险；
6. 能提炼的方法 + **不可外推的边界**；
7. 与插件内方法的链接。

没有第 2 条或第 6 条的案例不予收录——只写「最佳实践」的案例价值为零。

---

## 8. 来源登记

新增任何入包资产时，必须同步 `sources.lock.json`：

- `path`：源文档相对路径（`docs/xx.md`）；
- `sha256`：源文档哈希（由 `scripts/gen-sources-lock.mjs` 生成，不手写）；
- `lifecycle`：`active` / `historical` / `archive`；
- `disposition`：`method` / `template` / `case` / `evidence` / `not-migrate`；
- `targets`：插件内目标文件；`evidence` / `not-migrate` 允许为空，`method` / `template` / `case` 必须至少有一个对应目录下的落点（`methods/`、`templates/`、`cases/`），否则 `check-sources` 报 `SOURCE-TARGET-KIND`；
- `note`：一句话说明为什么不迁移或如何提炼。

服务端脚本 `scripts/check-sources.mjs` 会比对哈希；源文档变更后必须重新评审提炼内容，而不是静默更新哈希。

---

## 9. 评审与验收

- 内容提交前至少过一遍 `node scripts/validate-package.mjs`；
- `validate-package` 的每条规则都必须有负向样本（`tests/`），否则视为「没验证的检查器」；
- 方法类内容每季度复核一次，`review_after` 到期未复核视为过期。

---

## 10. 维护与验证（维护者参考）

以下命令面向维护者，普通使用者不需要运行；它们不属于首次安装或日常操作步骤。

### 10.1 用户手册与发布记录的分工

- `README.md`：第一次来的用户，选版本/安装与最短首次成功；不堆测试计数、commit、字节数或源码契约。
- `detail/DETAIL.md`：插件详情页展示的完整用户手册；写清可见操作、真实提示与预期结果，不写内部实现和维护命令。
- `MIGRATION.md`：公开版升级、备份、回滚、用户可观察的升级检查；完整技术变更交 CHANGELOG/evidence。
- `CHANGELOG.md`、`evidence/*`：版本改动、兼容证据、验证命令与计数、制品 tag/commit/哈希/发布回读。发布后的证据保存在后续 docs/evidence 提交，不塞回已生成的 tgz 自引用哈希。

文案必须跟真实界面走。例如绑定弹窗的「自动创建 5 份基础台账」复选框默认已勾选，手册必须提醒不想生成文件要先取消，不能照抄“默认只读”副标题掩盖实际写盘行为；出现界面默认值与文案冲突时先登记并决定是否改产品，不能只把手册写成愿望。

### 10.2 本地验证（插件包根目录）

```bash
dsh --version
node scripts/verify.mjs --json     # validate / sources / lock / patch / tests / test:source / pack 七步
node scripts/smoke-profile.mjs     # 真实 DSH CLI、一次性隔离 profile 安装/装配/卸载
node scripts/doctor.mjs --root <目标项目绝对路径>
node scripts/doc-lint.mjs --root <目标项目绝对路径> [--json] [--strict]  # 只读：文档预算/准入/索引登记/重复检查
```

- `doc-lint.mjs` 是只读检查器：默认把历史文档的 owner/复核/ADR 准入/预算问题列为 warn；`--strict` 把 warn 提升为 error，用于新增文档门禁。默认预算 active ≤20、ADR ≤4，可用 `--max-active/--max-adr` 按项目调整。文档治理默认先查现有宿主、默认合并；只有通过 ADR 四问的跨边界/不可逆决策才新建独立 ADR，未批准提案进待裁决台账/决策登记。
- `smoke-profile.mjs` 不应指向用户正在使用的 profile；建议复制包到一次性临时目录、清除继承的 `DSH_PROFILE` / `DSH_PROFILE_DIR` 后运行，并保留其隔离 `DSH_HOME` 的输出用于证据。
- 修改 `docs/02` 等受来源锁约束的源文档后，先评审提炼内容再运行 `node scripts/gen-sources-lock.mjs --strict`，随后 `--check` 与完整 `verify`；不得手改哈希。
- 改测试/判据必须与实际契约一致；保留旧地板拒绝面与历史接受断言，不为了让红变绿而弱化断言。迁移或删除旧断言必须有决策与宿主实测依据（例如 DEC-036）。

### 10.2.1 新 DSH 版本的轻量烟测与已验证状态（DEC-037）

`engines.dsh` 只设最低下界 `>=0.2.3-alpha.3`，不设最大适配版本。高于下界的版本可以按范围安装，但**不自动等于已验证**。只有完成下面的轻量烟测并留证，才可更新 `compatibility.json` 的 `verifiedRuntime`、`evidence/compat-*` 与对外文案：

1. 在本机实际目标 DSH 上运行 `dsh --version` 确认版本。
2. 运行 `node scripts/verify.mjs --json`，exit 0（七步全过；目标 DSH 会参与 `engines.dsh` 比对）。
3. 运行 `node scripts/smoke-profile.mjs`，exit 0（真实 CLI 的一次性隔离 profile 安装/装配/卸载回滚；不触碰用户 profile）。
4. 若目标包含桌面 GUI，或改动触及客户端槽位/入口，补做一次**只读**桌面检查：能打开输入栏的「项目开发流程」面板（显示「本会话已启用」与阶段顾问状态）和侧栏「项目看板」；不点击「同步文档/立即同步文档」、完成确认或其他写操作，不发送消息；记录实际观察并恢复原视图。需要真实模型/写入结论时另做对应验证，不能用只读检查冒充。
5. 通过后新建或更新 `evidence/compat-<版本>-dsh-<目标版本>.{md,json}`，写明命令、exit code、实际观察、未验证项与 commit；未通过则不更新 `verifiedRuntime`，如实记录失败或已知不兼容。

未来版本按同一流程逐版记录；`engines.dsh` 保持只设下界。若未来要收紧上界或抬高下界，必须先登记决策；不能把“下界放行”写成“逐版实测通过”。

### 10.3 打包与发布交接

1. 发布前确认工作树干净、`verify` 全绿；发布提交上打 annotated tag（版本号 `vX.Y.Z`）并推送 `main` 与 tag。
2. 只从干净 tag 工作树执行 `npm pack --ignore-scripts` 生成正式 tgz；记录文件名、大小、文件数、sha256、sha512 与 sha1。不要把发布后补写的记录再塞回同一 tgz，否则会自引用改变指纹。
3. 建 GitHub Release 时上传同一 tgz 并回读附件摘要；**npm 发布由 `.github/workflows/publish.yml` 自动完成，不再由维护者手动 `npm publish`，也不在本地执行 `npm publish`。** 工作流在 GitHub Release 正式发布事件（`release: published` 且 `prerelease=false`）上运行：校验 tag 必须等于 `v`+package.json 版本、执行可移植检查，然后用 npm OIDC Trusted Publishing（不存 `NPM_TOKEN`）执行 `npm publish --access public` 并自动生成 provenance 来源证明。发布时直接创建**正式非 prerelease** Release；不要把 prerelease 再改成正式版来触发——前者 publish job 会因 `prerelease=true` 被跳过，后者只会发送 `released`/`edited` 事件，不会重新触发只监听 `published` 的工作流。实际 npm registry 制品由发布时的 Linux 环境重新打包，字节数/指纹可能与 GitHub Release 附件或本地 tgz 略有不同；**以 npm registry 回读为准，并在发布证据中记录两边各自的指纹**，见 `evidence/npm-publication-4.0.0.md`。
4. 发布后的回执、tag/commit 对应、GitHub/npm 实际回读（版本、dist-tags、integrity、shasum、gitHead、来源证明）写入 evidence 与 CHANGELOG；手册只保留对用户有用的当前可装版本和安装/升级路径。
