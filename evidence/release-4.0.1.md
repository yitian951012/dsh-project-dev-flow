# 发布记录：v4.0.1（GitHub Release 与 npm 自动发布）

> 日期：2026-12-27（Asia/Shanghai）。机器可读副本：[release-4.0.1.json](release-4.0.1.json)；npm 专项记录：[npm-publication-4.0.1.md](npm-publication-4.0.1.md)。依据 DEC-035/036/037/038 与用户 2026-12-27 指令“推送远端、创建 tag/Release”，并在选项确认中选择 A「正式 Release，含自动 npm 发布」。

## 1. 源码、tag 与推送回读

| 项 | 回读值 |
| :--- | :--- |
| 远端仓库 | `https://github.com/yitian951012/dsh-project-dev-flow` |
| 分支 | `main` |
| 发布提交（tag peel） | `6d4a0e97171d6519a0610290698af007cc00d080`（`docs(4.0.1): prepare GitHub Release v4.0.1 and npm auto-publish`） |
| annotated tag | `v4.0.1` → tag object `46a45a1aba8d57afd3259a9dae71f87fa0eda15b` → commit `6d4a0e9…` |
| `git push origin v4.0.1` | **exit 0**（`[new tag] v4.0.1 -> v4.0.1`） |
| `git push origin main` | 首次 **exit 128**（`schannel: failed to receive handshake, SSL/TLS connection failed`，未改变远端）；重试 **exit 0**（`8819448..6d4a0e9 main -> main`） |
| `git ls-remote` 回读 | `refs/heads/main=6d4a0e9…`、`refs/tags/v4.0.1=46a45a1…`、`refs/tags/v4.0.1^{}=6d4a0e9…` |
| 发布时工作树 | 干净；`HEAD == v4.0.1^{commit}`；打包后未移动 tag |

## 2. 正式 tgz 与 GitHub Release 回读

| 项 | 回读值 |
| :--- | :--- |
| GitHub Release | https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.1 |
| Release ID / 标题 | `499133754` · `v4.0.1 — DSH 0.4.0-rc.1 适配与移除最大适配版本` |
| 最终状态 | 非 draft、非 prerelease、**Latest** |
| createdAt / publishedAt | `2026-12-27T03:25:38Z` / `2026-12-27T03:26:32Z` |
| target_commitish / author | `main` / `yitian951012` |
| 附件 | `yitian951012-dsh-project-dev-flow-4.0.1.tgz`，state `uploaded`，**7,363,580 bytes**，SHA-256 `9499d68c7efc069de89e37622f1c7b78fd5a62dd03ea0337c5da1d31dcb32d4c`（= GitHub digest） |

正式 tgz（从干净 tag 工作树生成一次；仓库外 `release-assets/`，不提交）：

- 命令 `npm pack --json --ignore-scripts --pack-destination E:\dsh-workspace\项目管理\release-assets` **exit 0**；**7,363,580 bytes / 227 files / unpacked 9,599,924 bytes**。
- SHA-256：`9499d68c7efc069de89e37622f1c7b78fd5a62dd03ea0337c5da1d31dcb32d4c`
- SHA-512(hex)：`a6261e272fc7bc63f70e70007d1aeec31df3d0bf4190ed4b698333305d409379941c7c20f29294ecd4104df902dd743906e8354f25da42c52b43915742ccf7e9`
- npm pack integrity：`sha512-piYeJy/HvGP3DnAAfRruwx3z0L9BkO1LaYMzMF1Ak3mUHHwg8pKU7NQQTfkC3XQ5Bug1TyXaQsUrQ5FXQsz36Q==`
- shasum(SHA-1)：`81ddff33b521cbfa552c6a5e02b172262fa55dbd`
- 从 GitHub Release 重新下载的附件与本地 tgz **逐字节一致**（SHA-256 相同）。

## 3. GitHub Actions 自动 npm 发布

| 项 | 回读值 |
| :--- | :--- |
| Run ID / URL | `52050500627` · https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/52050500627 |
| 工作流 / 事件 | `Publish to npm` · `event=release`（正式非 prerelease published） |
| 结论 | `status=completed` · **`conclusion=success`**；`03:26:34Z → 03:26:59Z` |
| headSha / 检出 | `6d4a0e97171d6519a0610290698af007cc00d080`；provenance 的 `workflow.ref=refs/tags/v4.0.1` |
| 执行步骤 | 全部 success：checkout tag → Node 24.22.3 → npm 11.19.1 → `npm ci` → 可移植检查（validate/test/sources/patch/pack:dry）→ tag 与 package.json 版本校验 → **Publish to npm with trusted publishing** |
| 发布日志摘录 | `Publishing to https://registry.npmjs.org/ with tag latest and public access`；`publish Signed provenance statement…`；`Provenance statement published to transparency log: https://search.sigstore.dev/?logIndex=4595273063`；`+ @yitian951012/dsh-project-dev-flow@4.0.1` |

**npm registry 实际回读**（发布后约 2 分钟可读，`2026-12-27T03:28:47Z` 观测到可用）：

| 项 | 值 |
| :--- | :--- |
| version / `dist-tags.latest` | `4.0.1` / `4.0.1` |
| registry time | `2026-12-27T03:28:32.985Z` |
| `_npmUser` | `GitHub Actions <npm-oidc-no-reply@github.com>` |
| `gitHead` | `6d4a0e97171d6519a0610290698af007cc00d080` |
| `dist.integrity` | `sha512-Heln6VDksy4dyZa6QcwGpXteOQ+ze0a77mN2PHUBiFzOy86jxhUBhL257zGY4awjH/NwruYPzPDpNKdmp0Y+5A==` |
| `dist.shasum` | `569c58ac4938bf362f58264fd5d1c7423cab2840` |
| `fileCount` / `unpackedSize` | `227` / `9,599,922 bytes` |
| registry tarball 实测 | `npm pack @yitian951012/dsh-project-dev-flow@4.0.1` exit 0；`7,363,575 bytes / 227 entries`，SHA-256 `893858f340d9ed6316aaa18d044c0fbc0028d507670fde4be199bda1811cf03e`，SHA-512(hex) `1de967e950e4b32e1dc996ba41cc06a57b5e390fb37b46bbee63763c7501885ccecbcea3c6150184bdb9ef3198e1ac231ff370aee60fccf0e934a766a7463ee4`；SHA-1 与 `dist.shasum` 一致，integrity 解码与 SLSA subject digest 一致 |
| attestations | **2** 份：npm publish v0.1 + **SLSA provenance v1**；subject `pkg:npm/%40yitian951012/dsh-project-dev-flow@4.0.1`；workflow `{ref:"refs/tags/v4.0.1", repository:"https://github.com/yitian951012/dsh-project-dev-flow", path:".github/workflows/publish.yml"}`；builder `https://github.com/actions/runner/github-hosted`；invocation `https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/52050500627/attempts/1`；Sigstore logIndex `4595273063`（SLSA）/ `4595276192`（npm publish） |
| 与 GitHub 附件关系 | 同 tag、同版本、同 227 个文件，**不是同一字节包**（GitHub 附件 7,363,580 bytes / SHA-256 `9499d68c…`；npm registry 制品 7,363,575 bytes / SHA-256 `893858f3…`）；各自以 GitHub digest / npm integrity 为准 |
| 安装验证 | 全新临时 `DSH_HOME`：安装 GitHub tgz **exit 0**、读回 `4.0.1` / `engines.dsh=>=0.2.3-alpha.3`、`--dump-config` exit 0（preset 只见 1 次）；安装 npm `@4.0.1` 同样 exit 0、读回 `4.0.1` / 同 engines、dump-config exit 0；两个临时 home 已清理 |

详细日志摘录、attestation 字段与 tarball 指纹见 [npm-publication-4.0.1.md](npm-publication-4.0.1.md)。

## 4. 发布提交 `6d4a0e9` 上的验证摘要

- `node scripts/verify.mjs --json`：**exit 0**；DSH `0.4.0-rc.1` / Node `v24.22.3`；validate / sources / lock / patch / test **380/380** / test:source **2/2** / pack **227 files** 全过。
- `node scripts/smoke-profile.mjs`：**exit 0，11 项断言全过**；宿主组合观察 `tool-subagent-fork=1 / workflow-ptc=0 / tool-workflow=0`；临时环境已清理。
- **真实桌面只读复核（DEC-037，同一版本）**：流程面板显示本会话已启用/五阶段/阶段顾问默认 off；项目看板读出 rev 8 / 150 条记录 / 阶段 8 / 门禁 2；未同步、未发送、未写操作，已恢复原会话视图。详见 [compat-4.0.1 证据](compat-4.0.1-dsh-0.4.0-rc.1.md) §4.2。
- **未验证**：真实模型会话/自动顾问 E2E、看板同步/完成确认等写操作；逐像素视觉、无障碍、拖拽压力；未来 DSH 版本仅按 DEC-037 每版轻量烟测更新已验证状态，不逐版预先实测。

## 5. 发布边界

- 发布提交内用户文档已是 4.0.1 正式版口径；发布后回执与 npm/GitHub 回读在本 docs-only 提交中补写，**不移动 tag、不替换已生成的 tgz**。npm 包内证据为发布时版本（`compat-4.0.1-dsh-0.4.0-rc.1.*` 的 release-prepared 状态），以后续 registry 与 Git 回读为准。
- agent 未执行本地/手动 `npm publish`，未修改 dist-tags 或凭据；未来版本策略保持 DEC-037。
