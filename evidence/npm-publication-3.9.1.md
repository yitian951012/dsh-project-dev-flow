# npm 发布记录：3.9.1（维护者已手动发布）

> 状态（2026-12-19 12:06 回读）：**已由维护者手动发布到 npm**；agent 始终没有执行 `npm publish`，该版本也不是 GitHub Actions/OIDC 工作流发布的。发布前本文件曾作为手动上传交接；下方 §1 的 GitHub 附件指纹与预备命令保留为历史，**npm registry 实际值以 §0 为准**。

## 0. npm registry 实际回读（事实源）

| 项 | 实际 registry 值 |
| :--- | :--- |
| `version` | `3.9.1` |
| dist-tags（当前回读） | 仅 `latest = 3.9.1`（未返回 `legacy`） |
| `time["3.9.1"]` | `2026-12-19T02:56:07.775Z` |
| `gitHead` | `4bc6f9ea7de6f81ec5842b60bb1cb23c481b166c`（发布后的 docs/evidence 提交，晚于 tag `9a9a41d`） |
| `dist.integrity` | `sha512-ZFA2e9O5eAXDvAXQ67Wipwl3XRqDmgPynnf5FMz7V7p5NQn7iwsTUYGpi8UzXXFq4YfW/KBwJf7AJ/9Mshh3FA==` |
| `dist.shasum` | `1d058878fcacd35698b045c8e528c77e029d8fbc` |
| `dist.fileCount` / `dist.unpackedSize` | `205` files / `7723217` bytes |
| `dist.tarball` | `https://registry.npmjs.org/@yitian951012/dsh-project-dev-flow/-/dsh-project-dev-flow-3.9.1.tgz` |
| `dist.attestations` | **未返回**；`dist.signatures` 是 registry 的完整性签名，不等于 provenance attestation |

**来源与性质（如实披露）**：

- 本次是**维护者手动上传**，发布前 agent 的探针曾返回 E404、当时 `latest=3.9.0`，之后维护者自行完成发布。agent 没有执行 npm 发布、没有读取 npm 凭据、没有改 dist-tag。
- registry `gitHead = 4bc6f9e` 指向发布后的 docs/evidence 回填提交（205-file 口径），**不是**发布 tag `9a9a41d` 的 202-file 正式 Release 附件；`dist.fileCount = 205`、`unpackedSize = 7723217` 也与附件不同。两者同为 `3.9.1`，但 integrity/shasum/字节不同，**不得互相套用指纹**。
- 回读无 `dist.attestations`，GitHub Actions `publish.yml` 也没有运行记录；因此这次手动发布**不能**作为 OIDC 可信发布成功、自动 provenance 或 Socket 供应链分数提升的证据。下一版本若通过该 workflow 发布，应另行回读其 attestation 与实际 registry 值。

## 1. GitHub Release 正式附件与预备指纹（历史保留）

| 项 | 值 |
| :--- | :--- |
| 版本 | `3.9.1` |
| 文件 | `yitian951012-dsh-project-dev-flow-3.9.1.tgz`（workspace `release-assets/`，不随 git 库提交） |
| 生成来源 | annotated tag `v3.9.1` → tag object `ea79dfaaceddd4cdaa2a626cc63cdf0e8be084f1` → commit `9a9a41d4f3a5a740b0b398b05175cd3d04a81c29`；工作树干净，HEAD 等于 tag peel |
| 命令 | `npm pack --json --ignore-scripts --pack-destination ..\release-assets`（exit 0） |
| 大小 / 文件数 | **5775920 bytes / 202 files**（unpackedSize 7702756） |
| SHA-256 | `f2524aa3011495dcf61e3c103d4f50418cb1fddbb0bc8809ae10107660b784a1` |
| SHA-512（hex） | `48caf2f0a6c4da90be5f95ca93fcfb88642aeeb1e35310be1461cc5bcab93f911df3b950a31e218d2d0bbaeef29eadd94165a9d118ff5fcb3e3010db831f817d` |
| `dist.integrity`（npm pack 计算） | `sha512-SMry8KbE2pC+X5XKk/z7iGQq7rHjUxC+FGHMW8q5P5Ed87lQox4hjS0Luu7ynq3ZQWWp0Rj/X8s+MBDbgx+BfQ==` |
| `shasum`（SHA-1 / npm pack） | `105da88efac267a9c065c56d067e528e762fda1f` |

**GitHub Release 已回读**：`v3.9.1` 非 draft、非 prerelease，published_at `2026-12-19T02:44:30Z`；附件同名同大小 `5775920`，GitHub digest `sha256:f2524aa3011495dcf61e3c103d4f50418cb1fddbb0bc8809ae10107660b784a1`，与本地 tgz、npm pack integrity 一致。GitHub Release 附件及 digest 未因后续 npm 手动发布或 docs-only 纠偏而改变。

**这个 GitHub 附件已在真实 rc.4 隔离环境验证**：`node scripts/smoke-profile.mjs --upgrade-from <附件 tgz>` 成功安装该包、读到 `3.9.1` 且 preset 可见；同版本 `--upgrade-from` 的“回滚后版本不同”断言不适用。真实 `3.9.0 tgz → 3.9.1 → 回滚 3.9.0 → 卸载` 升级烟测独立 exit 0，临时 profile 已清理。

## 2. 原预备手动上传步骤（历史，不是实际 registry 制品的来源证明）

2026-12-19 发布前预备时给出的命令为：

```bash
npm publish release-assets/yitian951012-dsh-project-dev-flow-3.9.1.tgz --access public
# 若账号启用 2FA：追加 --otp <6 位验证码>
```

维护者后来自行完成了手动发布；实际 registry `gitHead`/fileCount/integrity 与上述 GitHub 附件不同，说明上传的不是 §1 这份 tag-built tgz（可能是较晚工作树重新打包）。本段仅保留为预备历史，不推断维护者的确切命令，也不复用 3.9.0 或本次的凭据。

## 3. 为什么实际值与预备值不同不是“上传失败”

`npm view @…@3.9.1 version` 现在返回 `3.9.1` 且 `latest = 3.9.1`，发布事实成立；但 registry integrity `sha512-ZFA2…` 不等于 §1 的 `sha512-SMry…`，shasum/gitHead/fileCount 也不同。按此前约定：**npm 侧以 registry 回读为准，GitHub 侧以 Release digest 为准**；记录两者差异，不修改 §1 预备指纹去迁就结果，也不把实际 registry 制品宣传为 GitHub Release 附件。

## 4. 后续自动发布（尚未发生）

- 本文件的手动上传步骤已不再需要执行；`3.9.1` 已存在于 npm，不能重复发布同版本。
- GitHub Actions `publish.yml` 是给**未来新版本**用的：需先配置 npm Trusted Publisher 并允许直接发布，再 bump 到未发布版本、发正式 GitHub Release。成功后再单独记录其 registry integrity 与 `dist.attestations` provenance。
- DEC-026 的 docs-only 回填已更新 README、MIGRATION、CHANGELOG、compatibility.json、证据索引与发布记录，并在 GitHub Release v3.9.1 正文追加“npm 已由维护者手动发布、非 workflow、无 attestations”的事后说明；不改 npm registry、tag、GitHub Release 附件或 workflow。
