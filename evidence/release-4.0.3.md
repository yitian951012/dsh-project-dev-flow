# 发布记录：v4.0.3（GitHub Release 与 npm 自动发布）

> 日期：2027-01-02（Asia/Shanghai）。机器可读副本：[release-4.0.3.json](release-4.0.3.json)；npm 专项记录：[npm-publication-4.0.3.md](npm-publication-4.0.3.md)。依据 DEC-045 / DEC-046 / DEC-047 与用户 2027-01-02 指令「推送4.0.3，发布tag、Release」。正式非 prerelease Release 的 `published` 事件触发仓库既有 `publish.yml` 的 GitHub Actions OIDC 自动 npm 发布；agent 未执行本地/手动 `npm publish`。

## 1. 源码、tag 与推送回读

| 项 | 回读值 |
| :--- | :--- |
| 远端仓库 | `https://github.com/yitian951012/dsh-project-dev-flow` |
| 分支 | `main` |
| 发布提交（tag peel） | `78cb938c1031add8ee36920293a06df18ba5f275`（`docs(4.0.3): prepare GitHub Release v4.0.3 and npm auto-publish`） |
| annotated tag | `v4.0.3` → tag object `d376ce1fbfcbabcccc4af56cc2143ced13752a4a` → commit `78cb938…` |
| `git push origin main` | **exit 0**（`356ecc6..78cb938 main -> main`） |
| `git push origin v4.0.3` | **exit 0**（`* [new tag] v4.0.3 -> v4.0.3`） |
| `git ls-remote` 回读 | `refs/heads/main=78cb938…`、`refs/tags/v4.0.3=d376ce1f…`、`refs/tags/v4.0.3^{}=78cb938…` |
| 发布时工作树 | 干净；`HEAD == v4.0.3^{commit}`；打包后未移动 tag |

## 2. 正式 tgz 与 GitHub Release 回读

| 项 | 回读值 |
| :--- | :--- |
| GitHub Release | https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v4.0.3 |
| Release ID / 标题 | `507556331` · `v4.0.3 — 卡片详情与只读原文定位（DSH 0.4.0-rc.2）` |
| 最终状态 | 非 draft、非 prerelease、**Latest**（`releases/latest` 回读 `tag_name=v4.0.3`） |
| createdAt / publishedAt | `2027-01-02T11:45:45Z` / `2027-01-02T11:47:17Z` |
| target_commitish / author | `main` / `yitian951012` |
| 附件 | `yitian951012-dsh-project-dev-flow-4.0.3.tgz`，state `uploaded`，**8,579,254 bytes**，SHA-256 `e00133e6b7fe1e6d281da587750ce83bc30237df7decc8a70a2618fe081631d1`（= GitHub API `asset.digest`） |

正式 tgz（从干净 tag 工作树生成一次；仓库外 `release-assets/`，不提交）：

- 命令 `npm pack --json --ignore-scripts --pack-destination E:\dsh-workspace\项目管理\release-assets` **exit 0**；**8,579,254 bytes / 254 files / unpacked 11,252,646 bytes**。
- SHA-256：`e00133e6b7fe1e6d281da587750ce83bc30237df7decc8a70a2618fe081631d1`
- SHA-512(hex)：`bcfb5c73cf7ce0ba587706190baa26470e1e647f47a5643ff4640cdb8080c187a9c4d7c35b7d540a340d772dcb66eed2d68e1dda4ab93bba354bd70f6d8355cb`
- npm pack integrity：`sha512-vPtcc8984LpYdwYZC6omRw4eZH9HpWQ/9GQM24CAwYepxNfDW31UCjQNdy3LZu7S1o4d2kq5O7o1S9cPbYNVyw==`
- shasum(SHA-1)：`fd533a1021313fdd6bf2e986664aee22ff5cc234`
- 附件字节一致性：GitHub API `asset.digest=sha256:e00133e6…` 与本地 tgz SHA-256 一致；用 `curl.exe -L` 直接下载附件在 90 秒超时（仅收到 2,111,504 / 8,579,254 bytes，网络限速），未完成整包下载；附件完整性以 GitHub digest 回读与实际安装在隔离 profile 中验证（见 §4）。

## 3. GitHub Actions 自动 npm 发布

| 项 | 回读值 |
| :--- | :--- |
| Run ID / URL | `53292970950` · https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/53292970950 |
| 工作流 / 事件 | `Publish to npm` · `event=release`（正式非 prerelease published） |
| 结论 | `status=completed` · **`conclusion=success`**；`11:47:18Z → 11:47:55Z`；job `publish` success，全部步骤 success |
| headSha / 分支 | `78cb938c1031add8ee36920293a06df18ba5f275` · `v4.0.3` |
| 执行步骤 | 全部 success：checkout tag → Node 24.22.3 → npm 11.19.1 → `npm ci` → 可移植检查（validate/test/sources/patch/pack:dry）→ tag 与 package.json 版本校验 → **Publish to npm with trusted publishing** |
| 发布日志摘录 | `Publishing to https://registry.npmjs.org/ with tag latest and public access`；`publish Signed provenance statement with source and build information from GitHub Actions`；`Provenance statement published to transparency log: https://search.sigstore.dev/?logIndex=4701465241`；`+ @yitian951012/dsh-project-dev-flow@4.0.3` |

**npm registry 回读**：

| 项 | 值 |
| :--- | :--- |
| version / `dist-tags.latest` | `4.0.3` / `4.0.3` |
| registry time | `2027-01-02T11:50:59.219Z`（发布后处理延迟；11:48 首次查询仍 404 / latest 4.0.1，稍后出现） |
| `_npmUser` | `GitHub Actions <npm-oidc-no-reply@github.com>` |
| `gitHead` | `78cb938c1031add8ee36920293a06df18ba5f275` |
| `dist.integrity` | `sha512-LCMTkjwpwju339fCLW4cXXj1Y2+HZAZeqYZcGsoecYihxhZ42d9nvfzQ3XlIg0Tlm9IU//DD8UJlBj1IUQXoTA==` |
| `dist.shasum` | `fd0c6ff998936b7c7077099877e99d52d32b8752` |
| `fileCount` / `unpackedSize` | `254` / `11,247,108 bytes` |
| registry tarball 实测 | `npm pack @yitian951012/dsh-project-dev-flow@4.0.3` exit 0；`8,578,879 bytes`，SHA-256 `7eceb8165f8803925f44d8afa3aa202ad32d59fcbd814cccd4c7885f45c85591`，SHA-512(hex) `2c2313923c29c23bb7dfd7c22d6e1c5d78f5636f8764065ea9865c1aca1e7188a1c61678d9df67bdfcd0dd79488344e59bd214fff0c3f14265063d485105e84c`，SHA-1 与 `dist.shasum` 一致，integrity 解码与 SLSA subject digest 一致 |
| attestations | **2** 份：npm publish v0.1 + **SLSA provenance v1**；subject `pkg:npm/%40yitian951012/dsh-project-dev-flow@4.0.3`（sha512 同上）；workflow ref `refs/tags/v4.0.3`；repository `https://github.com/yitian951012/dsh-project-dev-flow`；工作流 provenance transparency logIndex `4701465241` |
| 与 GitHub 附件关系 | 同 tag、同版本、同 254 个文件，**不是同一字节包**（GitHub 附件 8,579,254 bytes / SHA-256 `e00133e6…`；npm registry 制品 8,578,879 bytes / SHA-256 `7eceb816…`）；各自以 GitHub digest / npm integrity 为准 |
| 安装验证 | npm `@yitian951012/dsh-project-dev-flow@4.0.3`：隔离 profile `smoke` `dsh plugin add` **exit 0**，读回 `version=4.0.3`、`engines.dsh=>=0.2.3-alpha.3`（该临时 profile 已清理）；本地正式 tgz：全新临时 `DSH_HOME` 下 `dsh plugin --profile smoke add <tgz>` **exit 0**，读回 `version=4.0.3` / 同 engines，临时 home 已清理 |

详细日志摘录、attestation 字段与 tarball 指纹见 [npm-publication-4.0.3.md](npm-publication-4.0.3.md)。

## 4. 发布提交 `78cb938` 上的验证摘要

- `node scripts/verify.mjs --json`：**exit 0**；DSH `0.4.0-rc.2` / Node `v24.22.3`；validate / sources 39 份 / lock / patch / test **437/437** / test:source **2/2** / pack **254 files** 全过。
- `node scripts/smoke-profile.mjs`：**exit 0，11 项断言全过**；宿主组合观察 `tool-subagent-fork=1 / workflow-ptc=0 / tool-workflow=0`；临时环境已清理。
- **真实桌面只读复核（同一 DSH 0.4.0-rc.2）**：流程面板显示「本会话已启用」、五个阶段技能（验收/案例蒸馏 仅手动）、阶段顾问默认 off；项目看板/风险/工作流视图与 OPEN-13 / G-01 / T-02 详情及原文上下文只读通过；未发送消息、未点击同步/调整/保存，已恢复视图；皮套人 `board.json` 保持 rev66/101、mtime `2026-12-29 13:21:49`。详见 [compat-4.0.3-dsh-0.4.0-rc.2.md](compat-4.0.3-dsh-0.4.0-rc.2.md) 与 [live-4.0.3-dsh-0.4.0-rc.2.md](live-4.0.3-dsh-0.4.0-rc.2.md)。
- **未验证**：真实模型会话/自动顾问 E2E、看板同步/完成确认等写操作、0.4.1-alpha.2 桌面 GUI（仅隔离 profile 烟测预检，不写入 verifiedRuntime）；逐像素视觉、无障碍、拖拽压力。

## 5. 发布边界

- 发布提交内用户文档已是 4.0.3 正式版口径；发布后回执与 npm/GitHub 回读在本 docs-only 提交中补写，**不移动 tag、不替换已生成的 tgz**。npm 包内证据为发布时版本（`compat-4.0.3-dsh-0.4.0-rc.2.*` 的 release-prepared 状态），以后续 registry 与 Git 回读为准。
- agent 未执行本地/手动 `npm publish`，未修改 dist-tags 或凭据；0.4.2 未单独发布，其看板改动已并入 4.0.3。未来 DSH 版本策略保持 DEC-037 / DEC-046。
