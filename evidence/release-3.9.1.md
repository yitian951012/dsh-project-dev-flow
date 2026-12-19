# 发布记录：v3.9.1（GitHub Release 已回读；npm 后由维护者手动发布）

> 日期：2026-12-19（Asia/Shanghai）。机器可读副本：[release-3.9.1.json](release-3.9.1.json)。npm 实际回读、指纹与来源差异见 [npm-publication-3.9.1.md](npm-publication-3.9.1.md) §0。本记录与 npm 文件是在 tag 生成后的 docs-only evidence 更新，不包含在已打好的 tgz 中（避免自引用改变指纹）；最初记录时 npm 待手动上传，维护者后来已发布 3.9.1，registry 状态于 12:06 补记。GitHub Release 正文也以 `gh release edit` 追加了“npm 已由维护者手动发布、非 workflow、无 attestations”的事后更新；正文校验和仍与附件一致，tag、published_at 与附件未改。

## 1. 源码与发布引用

| 项 | 回读值 |
| :--- | :--- |
| 远端仓库 | `https://github.com/yitian951012/dsh-project-dev-flow` |
| 分支 | `main` |
| 推送前公开提交 | `57aace57f0214c3906e7a863a421f92316490fc6`（`v3.9.0` 收尾） |
| 新增本地提交 | `d2450b1` feat(3.9.1) rc.4 适配与工具协作取消；`9a9a41d` docs(3.9.1) 用户手册重构与发布说明 |
| 发布提交（HEAD/tag peel） | `9a9a41d4f3a5a740b0b398b05175cd3d04a81c29` |
| annotated tag | `v3.9.1` → tag object `ea79dfaaceddd4cdaa2a626cc63cdf0e8be084f1` → commit `9a9a41d…` |
| 推送回读 | `git push origin main` exit 0（`57aace5..9a9a41d`）；`git push origin v3.9.1` exit 0（`[new tag]`）；`git ls-remote` 回读 main、tag object、peeled commit 三者一致 |
| 打包时状态 | 工作树干净；`HEAD == v3.9.1^{commit}` |

## 2. GitHub Release 回读

| 项 | 回读值 |
| :--- | :--- |
| tag / 标题 | `v3.9.1` / `v3.9.1 — DSH 0.3.0-rc.4 适配与用户手册更新` |
| URL | https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.9.1 |
| 状态 | 非 draft、非 prerelease；`--latest` 发布 |
| created_at / published_at | `2026-12-19T02:42:33Z` / `2026-12-19T02:44:30Z` |
| target_commitish | `main`（实际以 tag `v3.9.1` peel 到发布提交为准） |
| 附件 | `yitian951012-dsh-project-dev-flow-3.9.1.tgz`，state `uploaded`，`5775920` bytes |
| GitHub 附件 digest | `sha256:f2524aa3011495dcf61e3c103d4f50418cb1fddbb0bc8809ae10107660b784a1` |
| Release 正文校验和 | SHA-256 / SHA-512 integrity / SHA-1 三行与本地 tgz、GitHub digest 程序化比对均一致；首次正文 SHA-256 手写有一字符误差，已用 `gh release edit` 更正并回读为一致（附件未动） |

## 3. 正式 tgz（从干净 tag 工作树生成一次）

| 项 | 值 |
| :--- | :--- |
| 文件 | `yitian951012-dsh-project-dev-flow-3.9.1.tgz`（工作区 `release-assets/`，不提交进仓库） |
| 生成命令 | `npm pack --json --ignore-scripts --pack-destination ..\release-assets`，exit 0 |
| 大小 / 条目 | `5775920` bytes / `202` files（unpackedSize `7702756`） |
| SHA-256 | `f2524aa3011495dcf61e3c103d4f50418cb1fddbb0bc8809ae10107660b784a1` |
| SHA-512（hex） | `48caf2f0a6c4da90be5f95ca93fcfb88642aeeb1e35310be1461cc5bcab93f911df3b950a31e218d2d0bbaeef29eadd94165a9d118ff5fcb3e3010db831f817d` |
| integrity（npm pack） | `sha512-SMry8KbE2pC+X5XKk/z7iGQq7rHjUxC+FGHMW8q5P5Ed87lQox4hjS0Luu7ynq3ZQWWp0Rj/X8s+MBDbgx+BfQ==`（由本地 SHA-512 重新 base64 计算一致） |
| shasum（SHA-1） | `105da88efac267a9c065c56d067e528e762fda1f` |
| 附件一致性 | 本地 SHA-256 = npm pack integrity 派生值 = GitHub Release digest，均一致 |

tgz 内含 3.9.1 代码、重写后的 README/DETAIL/MIGRATION/AUTHORING/CHANGELOG、rc.4 兼容与真机验证证据（截至发布提交）。发布后追加的本记录、`npm-publication-3.9.1.md` 与配置/证据索引回填不在此 tgz 内。

## 4. 发布时验证摘要

- **verify（发布提交内容、打包前）**：`node scripts/verify.mjs --json` exit 0；dshVersion `0.3.0-rc.4`；validate / sources(39) / lock / patch / test **353/353** / test:source **2/2** / pack **202 files / 5775920 bytes** 全过。最终 dry-run 字节数与正式 tgz 相同。
- **隔离烟测（最终代码）**：`node scripts/smoke-profile.mjs` exit 0，12 项通过；真实 rc.4 / Node24.22.3、临时 `DSH_HOME`、安装/装配/卸载闭环、临时目录清理。
- **正式 3.9.1 tgz 安装**：`node scripts/smoke-profile.mjs --upgrade-from release-assets/yitian951012-dsh-project-dev-flow-3.9.1.tgz` 中安装该 tgz、profile 读到版本 `3.9.1`、旧版本 preset 可见三项均通过。该脚本的 `--upgrade-from` 用于“不同旧版”的升级回滚比较；同版本 3.9.1→3.9.1 时“回滚后版本与升级前不同”不适用，故脚本最终 exit 1，仅此断言失败，不是 tgz 不能安装。
- **真实升级/回滚烟测**：`--upgrade-from release-assets/yitian951012-dsh-project-dev-flow-3.9.0.tgz` exit 0：安装旧版3.9.0→preset可见→升级到3.9.1→preset可见→回滚安装3.9.0并读回旧版本号→卸载且preset消失。所有临时 smoke home 自动清理。
- **用户手册**：Technical Writer / DX Engineer 只读审计后重写；按实际 UI 标注绑定弹窗自动创建默认勾选、6 秒撤销边界、移除绑定/卸载不删数据；维护命令移至 AUTHORING §10，交付说明缩为导航。文档改动无运行时行为变更，全套测试保持353通过。
- **已有真机证据边界**：rc.4 桌面交互观察是版本号/源码升为3.9.1前加载工作区3.9.0时完成；3.9.1 新增 signal 取消由自动化覆盖，收尾真实 rc.4 `project_board projects` 只读调用成功。未重跑 rc.4 完整写入 E2E；历史 rc.2 全量证据保留。详细边界见 [compat-3.9.1](compat-3.9.1-dsh-0.3.0-rc.4.md) / [live-3.9.1](live-3.9.1-dsh-0.3.0-rc.4.md)。

## 5. npm 手动发布实际回读（不是 workflow 自动发布）

- 发布前初次记录：`@3.9.1` 查询为 E404，当时 `latest = 3.9.0`、`legacy = 2.1.2`（历史状态）。
- **维护者后来已手动发布 3.9.1**，agent **未执行 `npm publish`**、未改 dist-tag；GitHub Actions `publish.yml` 没有运行记录。registry 当前回读：`version = 3.9.1`、`dist-tags = {"latest":"3.9.1"}`、`time["3.9.1"] = 2026-12-19T02:56:07.775Z`；`gitHead = 4bc6f9ea7de6f81ec5842b60bb1cb23c481b166c`（发布后的 docs/evidence 提交，晚于 tag `9a9a41d`）；`dist.integrity = sha512-ZFA2e9O5eAXDvAXQ67Wipwl3XRqDmgPynnf5FMz7V7p5NQn7iwsTUYGpi8UzXXFq4YfW/KBwJf7AJ/9Mshh3FA==`、`shasum = 1d058878fcacd35698b045c8e528c77e029d8fbc`、`fileCount = 205`、`unpackedSize = 7723217`。
- **不是 §2/§3 的 GitHub 附件**：registry 制品从较晚的 `4bc6f9e` 口径打包，比 tag 附件多发布后 docs/evidence 文件；两者版本同为3.9.1，但 integrity/shasum/gitHead 和文件数均不同。GitHub 附件指纹仍为 §3 的 tag-built tgz，registry 为 npm 事实源，不混写。
- **Provenance 状态**：registry 返回 `dist.signatures`，但未返回 `dist.attestations`；本次是维护者手动发布，不是 OIDC trusted publishing，不能作为自动 provenance 或 Socket 分数提升的证据。完整回读和上传前预备指纹见 [npm-publication-3.9.1.md](npm-publication-3.9.1.md)。

## 6. 未验证 / 不外推

- 逐像素视觉回归、完整 WCAG/无障碍审计、系统级拖拽压力、真实模型技能自动路由成功率、工具 token 实测未做。
- rc.4 完整临时项目写入 E2E 未重跑（写入/取消不变量由自动化覆盖）；不把 rc.2 历史结果冒充 rc.4 全量写入实测。
- 3.9.1 npm 已由维护者手动发布且实际回读完成；但 OIDC/GitHub Actions 自动发布、自动 provenance attestation 与 Socket 分数变化仍未验证，不以 GitHub Release 成功或手动 npm 上传成功推断这些结果。
