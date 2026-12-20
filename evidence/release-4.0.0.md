# 发布记录：v4.0.0（GitHub tag/Release 已发布；npm 4.0.0 已由 GitHub Actions OIDC 自动发布）

> 日期：2026-12-20（Asia/Shanghai）。机器可读副本：[release-4.0.0.json](release-4.0.0.json)；npm 发布专门记录：[npm-publication-4.0.0.md](npm-publication-4.0.0.md)。本次按用户指令“使用更通俗易懂的语言重构用户最直接使用的文档，维护完成后推送并进行GitHub的tag和release”发布；随后用户澄清“npm 由维护者手动执行 npm publish”的旧规则已随自动化发布取消，并要求**真实验证一次自动发布，不考虑手动发布和本地 npm publish**。最终：GitHub Release 与 npm 4.0.0 均已发布，npm 由 GitHub Actions 自动完成，agent 未执行本地/手动 npm publish。

## 1. 源码、文档与发布引用

| 项 | 回读值 |
| :--- | :--- |
| 远端仓库 | `https://github.com/yitian951012/dsh-project-dev-flow` |
| 分支 | `main` |
| 发布提交（tag peel） | `9d6f00f927c9e59e4f267b08a10a42d26970c889`（`docs(4.0.0): rewrite user docs in plain language for GitHub release`） |
| annotated tag | `v4.0.0` → tag object `66a4b11528b5a2987697fd45807c487c7952b953` → commit `9d6f00f…` |
| `git push origin main` | **exit 0**（`a1775a0..9d6f00f main -> main`）；发布后证据提交继续推送 main |
| `git push origin v4.0.0` | **exit 0**（`[new tag] v4.0.0 -> v4.0.0`） |
| `git ls-remote` 回读 | `refs/tags/v4.0.0=66a4b115…`、`refs/tags/v4.0.0^{}=9d6f00f…` 一致 |
| 发布时工作树 | 干净；`HEAD == v4.0.0^{commit}`；打包后未移动 tag |

> 网络备注：当时本机 DNS 的 `github.com` 地址连接超时，`api.github.com`/`gh` 与 npm registry 正常；Git fetch/push 使用单次命令参数 `git -c http.curloptResolve=github.com:443:140.82.114.4 …`（不修改 hosts、全局配置或 remote）。

## 2. 用户文档通俗化重构（发布提交的一部分）

- 范围：用户最直接使用的 `README.md`、`detail/DETAIL.md`、`MIGRATION.md`，以及 `CHANGELOG.md`、`compatibility.json`、`evidence/README.md`、`sources.lock.json`；`AUTHORING.md` 保持维护者规范。
- 做法：先回答“它帮我做什么 / 装哪个版本 / 5 分钟怎么用 / 去哪里点”，再用短句、步骤和表格讲界面、阶段顾问三模式、看板、备份回滚；内部计数与实现细节留在 CHANGELOG/evidence/AUTHORING。
- 保留的真实口径：环境“已校验运行时 `0.3.0-rc.4`、Node `24.22.3`”；绑定弹窗自动创建基础台账默认已勾选；6 秒撤销只撤刚做的移列/备注；只有人能「标记完成」；三种恢复的区别；阶段顾问默认 `off`、专家意见不可信非证据、残余权限风险。
- 验证：`gen-sources-lock --strict` exit 0（39 份文档）；README/DETAIL/MIGRATION 本地链接与锚点 0 断链；`node scripts/verify.mjs --json` exit 0。

## 3. 正式 tgz 与 GitHub Release 回读

| 项 | 回读值 |
| :--- | :--- |
| GitHub Release | https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.0 |
| 标题 | `v4.0.0 — 阶段顾问大更新与用户文档通俗化` |
| 最终状态 | 非 draft、非 prerelease、**Latest** |
| createdAt / 最终 publishedAt | `2026-12-20T11:59:10Z` / `2026-12-20T12:10:32Z` |
| target_commitish | `main`（实际以 tag `v4.0.0` peel 到 `9d6f00f…` 为准） |
| 附件 | `yitian951012-dsh-project-dev-flow-4.0.0.tgz`，state `uploaded`，**7,341,425 bytes**，SHA-256 `279bf825783579e7b9009729db62dfb3e3291f75bdd709b2b907824187d1da51`（= GitHub digest） |

正式 tgz（tag 工作树直接生成一次；仓库外 `release-assets/`，不提交）：

- 命令 `npm pack --json --ignore-scripts --pack-destination E:\dsh-workspace\项目管理\release-assets` exit 0；**7,341,425 bytes / 222 files / unpackedSize 9,536,065**。
- SHA-256：`279bf825783579e7b9009729db62dfb3e3291f75bdd709b2b907824187d1da51`
- SHA-512(hex)：`f0aee604010d0c053810b05f7a47b62a858412f79b64b9d0083b61540174cee92603188d00bac49efa9c8ab71fdb871a4412a302b6c9ab5cdd8cde01d0817b71`
- integrity：`sha512-8K7mBAENDAU4ELBfeke2KoWEEvebZLnQCDthVAF0zukmAxiNALrEnvqcircf24caRBKjArbJq1zdjN4B0IF7cQ==`
- shasum(SHA-1)：`c6f50a2865699dc913306e6f65ba4802ff8ff1b7`

**Release 事件顺序说明**：首次发布时误沿用“npm 手动发布”旧规则，先创建 prerelease 再编辑为正式版；prerelease 的 `published` 事件只产生 run `50622303016`，job 因 `prerelease=true` 被 `skipped`；编辑为正式版只发送 `released` 事件，不会重新触发只监听 `published` 的工作流。为真实验证自动发布，删除旧 Release（保留 tag 与同一附件），于 `2026-12-20T12:10:32Z` **直接用同一 tag/附件重建为非 prerelease 正式 Latest Release**，真实触发正式 `published` 事件。附件 digest 与上述相同。

## 4. GitHub Actions 真实自动 npm 发布

| 项 | 回读值 |
| :--- | :--- |
| Run ID / URL | `50623313112` · https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/50623313112 |
| 工作流 / 事件 | `Publish to npm` · `event=release`（正式非 prerelease published） |
| 结论 | `status=completed` · **`conclusion=success`**；时间 `12:10:34Z → 12:10:59Z` |
| headSha / 检出 ref | `9d6f00f927c9e59e4f267b08a10a42d26970c889`；provenance 的 `workflow.ref=refs/tags/v4.0.0` |
| 执行步骤 | 全部 success：checkout tag → Node 24.22.3 → npm 11.19.1 → `npm ci` → 可移植检查（validate/test/sources/patch/pack:dry）→ tag 与 package.json 版本校验 → **Publish to npm with trusted publishing** |
| npm 发布日志 | `Publishing to https://registry.npmjs.org/ with tag latest and public access`；`Signed provenance statement`；Sigstore 透明日志 `https://search.sigstore.dev/?logIndex=4510311549`；`+ @yitian951012/dsh-project-dev-flow@4.0.0` |
| 历史 skipped run | `50622303016`：此前 prerelease 顺序导致 job skipped；已由直接正式发布的 run `50623313112` 取代，保留为历史 |

**npm registry 实际回读（约 1 分钟后可读）**：

| 项 | 值 |
| :--- | :--- |
| version / `dist-tags.latest` | `4.0.0` / `4.0.0` |
| registry time | `2026-12-20T12:13:04Z` |
| `_npmUser.name` | **`GitHub Actions`**（非本地维护者账号） |
| `gitHead` | `9d6f00f927c9e59e4f267b08a10a42d26970c889` |
| `dist.integrity` | `sha512-7UuWRfaRMC0fmG+Av8GQlIEmSVdjXsc4kMqOizWYKi2/WoRMdjujNDWeJhot/MkiBZbBMDT2RR4roKGukZ0dnQ==` |
| `dist.shasum` | `8a64eec1a21037b285edd17a571e034f453f8640` |
| `fileCount` / `unpackedSize` | `222` / `9,536,063` bytes |
| registry tarball 实测 | 下载后 `7,341,412 bytes / 222 entries`，SHA-256 `1facd8e5e46eca04156d1db15f348557d6b5dfe6a55ff20ce16ca63c9a047f06`，SHA-1 与 `dist.shasum` 一致；integrity 解码 SHA-512 hex 与 provenance subject digest 一致 |
| 与 GitHub 附件关系 | 同 tag、同版本、同 222 个文件，**不是同一字节包**（GitHub 附件 7,341,425 bytes / sha256 `279bf825…`；npm 在发布 runner 重新打包 7,341,412 bytes / sha256 `1facd8e5…`）；各自以 GitHub digest / npm integrity 为准 |
| attestations | `dist.attestations` 共 **2** 份：npm publish v0.1 + **SLSA provenance v1**；subject `pkg:npm/%40yitian951012/dsh-project-dev-flow@4.0.0`；workflow `{ref:"refs/tags/v4.0.0",repository:"https://github.com/yitian951012/dsh-project-dev-flow",path:".github/workflows/publish.yml"}`；builder `https://github.com/actions/runner/github-hosted`；invocation `https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/50623313112/attempts/1` |
| 安装验证 | 全新临时 `DSH_HOME`：`dsh plugin --profile smoke add @yitian951012/dsh-project-dev-flow@4.0.0` **exit 0**，读回已安装版本 `4.0.0`；临时目录清理。未执行本地/手动 `npm publish`、未改 dist-tags/凭据。 |

详细日志摘录、tarball 指纹与 attestation 证据见 [npm-publication-4.0.0.md](npm-publication-4.0.0.md)。

## 5. 发布时验证摘要

- **verify（发布提交、打包前）**：`node scripts/verify.mjs --json` **exit 0**；DSH `0.3.0-rc.4` / Node `24.22.3` / npm `11.19.1`；validate / sources(39) / lock / patch / test **380/380** / test:source **2/2** / pack **222 files** 全过。
- **隔离 profile 烟测**：`node scripts/smoke-profile.mjs` **exit 0，12 项通过**（真实 rc.4 CLI 安装/装配/卸载，临时环境清理）。
- **正式 tgz 安装烟测**：全新临时 `DSH_HOME` 安装 GitHub Release tgz exit 0、读回 `4.0.0`；另在全新临时 `DSH_HOME` 从 **npm registry 自动发布的 4.0.0** 安装 exit 0、读回 `4.0.0`。
- **真实桌面 E2E**：见 [compat-4.0.0 证据 §5–§6](compat-4.0.0-dsh-0.3.0-rc.4.md)：默认 off 面板、suggest 推荐/确认门槛/插入草稿不发送/Ctrl-Z、真实 confirm 触发团队并修复 swallowed-abort 分类、宿主驱动 auto 产品团 3 位专家 completed `status：ok`、auto 单专家 Technical Writer completed `status：ok`；测试期间临时 profile 已恢复原始哈希（默认 off）。

## 6. 策略更新与历史边界

- 旧规则“npm 由维护者手动执行 `npm publish`、agent 不代发”已按用户 2026-12-20 指示取消，不是用户真实意愿。已更新 [AUTHORING.md §10.3](../AUTHORING.md)、[README](../README.md)、[MIGRATION](../MIGRATION.md)、[CHANGELOG](../CHANGELOG.md)、[compatibility.json](../compatibility.json) 与 [publish.yml](../.github/workflows/publish.yml) 注释：**正式 GitHub Release 直接发布即触发自动 OIDC npm 发布；不再手动/本地 npm publish；不要用 prerelease→正式版的方式企图触发。**
- 已发布的 `4.0.0` GitHub 附件与 npm 包均由 tag `9d6f00f…` 生成；包内 README/MIGRATION 仍写着发布当时“npm 尚未上架”的旧文案。本次策略/状态更新在 main 的发布后 docs-only 提交中；npm 4.0.0 不可覆盖，如需包内文档也同步需未来发新版本（本轮不擅自 bump）。
- 3.9.1 的 npm 手动发布记录保留在 [npm-publication-3.9.1.md](npm-publication-3.9.1.md)，属当时事实。
- 本次只验证 4.0.0 一次真实自动发布，不代表未来版本/组织策略变化后的行为；npm 发布处理约 1 分钟量级不作 SLA；不做独立第三方 SLSA 审计。
