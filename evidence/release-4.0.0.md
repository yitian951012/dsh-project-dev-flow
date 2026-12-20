# 发布记录：v4.0.0（GitHub tag 与 Release 已发布；npm 未发布，仍为 3.9.1）

> 日期：2026-12-20（Asia/Shanghai）。机器可读副本：[release-4.0.0.json](release-4.0.0.json)。本次按用户指令“使用更通俗易懂的语言重构用户最直接使用的文档，维护完成后推送并进行GitHub的tag和release”执行；**仅发布 GitHub，不发布 npm**（AUTHORING §10.3 规定 npm 由维护者手动发布、agent 不代发）。

## 1. 源码、文档与发布引用

| 项 | 回读值 |
| :--- | :--- |
| 远端仓库 | `https://github.com/yitian951012/dsh-project-dev-flow` |
| 分支 | `main` |
| 发布提交（HEAD / tag peel） | `9d6f00f927c9e59e4f267b08a10a42d26970c889`（`docs(4.0.0): rewrite user docs in plain language for GitHub release`） |
| 推送前远端 main | `a1775a0`（本地领先 9 个提交；包含 4.0.0 功能、宿主真自动修复、真实桌面证据与本次文档重构） |
| annotated tag | `v4.0.0` → tag object `66a4b11528b5a2987697fd45807c487c7952b953` → commit `9d6f00f…` |
| `git push origin main` | **exit 0**（`a1775a0..9d6f00f main -> main`） |
| `git push origin v4.0.0` | **exit 0**（`[new tag] v4.0.0 -> v4.0.0`） |
| `git ls-remote` 回读 | `refs/heads/main=9d6f00f…`、`refs/tags/v4.0.0=66a4b115…`、`refs/tags/v4.0.0^{}=9d6f00f…` 三者一致 |
| 打包时状态 | 工作树干净；`HEAD == v4.0.0^{commit}` |

> 网络备注：当时本机 DNS 给出的 `github.com` 地址连接超时，`gh` API 与 `api.github.com` 正常。Git fetch/push 使用**单次命令参数** `git -c http.curloptResolve=github.com:443:140.82.114.4 …`（只做域名到可达 IP 的解析映射，TLS 证书/主机名仍是 github.com）；**没有改系统 hosts、全局 git 配置或仓库 remote**。发布成功后 `git status` 干净。

## 2. 用户文档通俗化重构（发布提交的一部分）

- 范围：用户最直接使用的 `README.md`、`detail/DETAIL.md`、`MIGRATION.md`，加 `CHANGELOG.md`、`compatibility.json`、`evidence/README.md` 与 `sources.lock.json`；`AUTHORING.md` 保持维护者规范定位。
- 做法：先回答“它能帮我做什么 / 装哪个版本 / 5 分钟怎么用 / 去哪里点”，再用短句、步骤和表格讲界面、阶段顾问三模式、看板、备份回滚；把内部测试数字、实现细节留在 CHANGELOG/evidence/AUTHORING，不打扰普通用户。
- 保留的真实口径：环境“已校验运行时 `0.3.0-rc.4`、Node `24.22.3`”；绑定弹窗「自动创建 5 份基础台账」默认已勾选；6 秒撤销只撤刚做的移列/备注；只有人能「标记完成」；三种“撤销/恢复”不同；阶段顾问默认 `off`、专家意见不可信非证据、残余权限风险。
- 文档检查：`node scripts/gen-sources-lock.mjs --strict` exit 0（39 份文档）；重写后 README/DETAIL/MIGRATION 的内部文件链接与锚点全部可解析；`node scripts/verify.mjs --json` exit 0。

## 3. 正式 tgz 与 GitHub Release 回读

| 项 | 回读值 |
| :--- | :--- |
| GitHub Release | https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.0 |
| 标题 | `v4.0.0 — 阶段顾问大更新与用户文档通俗化` |
| 状态 | 非 draft、非 prerelease、**Latest**；`--latest` |
| created_at / published_at | `2026-12-20T11:59:10Z` / `2026-12-20T12:00:36Z` |
| target_commitish | `main`（实际以 tag `v4.0.0` peel 到 `9d6f00f…` 为准） |
| tag | annotated `v4.0.0`，tag object `66a4b115…`，peel `9d6f00f…` |
| 附件 | `yitian951012-dsh-project-dev-flow-4.0.0.tgz`，state `uploaded`，**7,341,425 bytes** |
| GitHub 附件 digest | `sha256:279bf825783579e7b9009729db62dfb3e3291f75bdd709b2b907824187d1da51` |
| 一致性 | 本地 tgz SHA-256 = GitHub digest；SHA-512(hex) 经 base64 重新编码与 npm pack `integrity` 一致；shasum = 本地 SHA-1 |

正式 tgz 生成：

- 命令：`npm pack --json --ignore-scripts --pack-destination E:\dsh-workspace\项目管理\release-assets`（exit 0；tag 工作树干净、只生成一次；制品在仓库外 `release-assets/`，不提交进仓库）。
- 文件：`yitian951012-dsh-project-dev-flow-4.0.0.tgz`，**7,341,425 bytes / 222 files**（unpackedSize `9,536,065`）。
- SHA-256：`279bf825783579e7b9009729db62dfb3e3291f75bdd709b2b907824187d1da51`
- SHA-512（hex）：`f0aee604010d0c053810b05f7a47b62a858412f79b64b9d0083b61540174cee92603188d00bac49efa9c8ab71fdb871a4412a302b6c9ab5cdd8cde01d0817b71`
- integrity（npm pack）：`sha512-8K7mBAENDAU4ELBfeke2KoWEEvebZLnQCDthVAF0zukmAxiNALrEnvqcircf24caRBKjArbJq1zdjN4B0IF7cQ==`
- shasum（SHA-1）：`c6f50a2865699dc913306e6f65ba4802ff8ff1b7`
- 包含内容：4.0.0 代码、技能、客户端、宿主真自动修复、通俗化后的 README/DETAIL/MIGRATION、AUTHORING、CHANGELOG、兼容与真实桌面证据（截至发布提交）；**不包含**本发布后回填的 `release-4.0.0.*` 与兼容状态更新（docs-only 后续提交），避免自引用改变 tgz 指纹。

## 4. 发布时验证摘要

- **verify（发布提交、打包前）**：`node scripts/verify.mjs --json` **exit 0**；DSH `0.3.0-rc.4` / Node `24.22.3` / npm `11.19.1`；validate / sources(39) / lock / patch / test **380/380** / test:source **2/2** / pack **222 files** 全过。
- **隔离 profile 烟测（最终 tag 代码）**：`node scripts/smoke-profile.mjs` **exit 0，12 项通过**（真实 rc.4 CLI 安装 bundle、装配 preset、卸载回滚；临时环境清理）。
- **正式 tgz 安装烟测**：全新临时 `DSH_HOME` 中 `dsh plugin --profile smoke add <release-assets/…4.0.0.tgz>` **exit 0**；读回已安装 `@yitian951012/dsh-project-dev-flow` 版本 `4.0.0`，临时 home 已清理。
- **真实桌面 E2E**：见 [compat-4.0.0 证据 §5–§6](compat-4.0.0-dsh-0.3.0-rc.4.md) 与 `live-4.0.0-dsh-0.3.0-rc.4/real-e2e-observation.json`、`real-auto-observation.json`：默认 off 面板、suggest 推荐/确认门槛/插入草稿不发送/Ctrl-Z、真实 confirm 触发团队并修复 swallowed-abort 分类、宿主驱动 auto 产品团 3 位专家 completed `status：ok`、auto 单专家 Technical Writer completed `status：ok`。测试期间临时 profile 已恢复原始哈希（默认 off），当前用户配置未被改动。

## 5. npm 发布状态与工作流（未发布，仍为 3.9.1）

- **未执行 `npm publish`，未改 dist-tags/凭据**；发布后实时回读：`@yitian951012/dsh-project-dev-flow` 的 `version = 3.9.1`、`dist-tags.latest = 3.9.1`。npm 发布仍按 AUTHORING §10.3 由维护者手动执行。
- 仓库现有 `.github/workflows/publish.yml` 由 `release: [published]` 触发，且只对非 prerelease 运行。为避免本次仅授权 GitHub 的发布意外触发自动 npm 发布，采用**先创建 prerelease 并上传 tgz，再编辑为正式 release 并设为 latest** 的发布顺序（最终回读稳定版、Latest；不是 prerelease）。
- 工作流回读：仅观察到一次由 prerelease 发布事件产生的 run `50622303016`，`status=completed`、`conclusion=skipped`、`event=release`、`headSha=9d6f00f…`；**没有执行任何 npm 发布 job / publish step**。转为正式版后回读窗口内没有新的发布运行；npm registry 保持 `3.9.1`。未修改 workflow、未禁用仓库设置、未使用任何 npm 凭据。
- 若维护者后续希望自动或手动发布 npm 4.0.0：需自行确认 Trusted Publisher/手动上传策略，再以 npm registry 回读为准；本发布不声称 npm 4.0.0 可用，也不声称 OIDC provenance 已验证。

## 6. 未验证 / 不外推

- 未做逐像素视觉回归、完整 WCAG 无障碍审计、系统级拖拽压力测试；真实模型自动选技能成功率、工具 token 成本未做统计测量。
- 真实顾问回答质量、延迟、成本仅单次观察（单专家约 29 秒、产品团约 1 分钟），不作统计结论；原生 Agent Team 引擎未被本插件重写。
- 残余权限边界：专家子代理仍继承通用文件/终端权限，generic subagent 委派未全局拦截；auto 仅在用户显式配置 `mode:auto` 时启用。
- npm 4.0.0 未发布；GitHub Actions npm 自动发布路径本次未实际执行（skipped），其外部 OIDC 配置与真实运行仍未验证。
