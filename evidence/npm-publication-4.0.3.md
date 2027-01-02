# npm 自动发布记录：@yitian951012/dsh-project-dev-flow@4.0.3

> 日期：2027-01-02（Asia/Shanghai）。由正式 GitHub Release v4.0.3 的 `release: published` 事件触发仓库 `.github/workflows/publish.yml`，通过 GitHub Actions OIDC Trusted Publishing 自动发布；**agent 未执行本地/手动 `npm publish`**。总发布记录见 [release-4.0.3.md](release-4.0.3.md)。

## 1. 触发与工作流

- GitHub Release：`v4.0.3`，ID `507556331`，非 draft、非 prerelease、Latest，published `2027-01-02T11:47:17Z`，tag peel `78cb938c1031add8ee36920293a06df18ba5f275`。
- `Publish to npm` run：`53292970950`（https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/53292970950），`event=release`，`headBranch=v4.0.3`，`headSha=78cb938c1031add8ee36920293a06df18ba5f275`，`status=completed`、**`conclusion=success`**（`11:47:18Z → 11:47:55Z`）。
- job `publish`（started `11:47:22Z` / completed `11:47:54Z`）全部步骤 success:
  1. Set up job
  2. Check out the released tag
  3. Set up the verified Node.js version（24.22.3）
  4. Pin the verified npm CLI（11.19.1）
  5. Install dependencies from lockfile（`npm ci`）
  6. Run portable project checks（`npm run validate` / `npm test` / `check:sources:portable` / `check:patch:ci` / `pack:dry`）
  7. Check that the release tag matches package.json（v4.0.3 ↔ 4.0.3）
  8. **Publish to npm with trusted publishing**（`npm publish --access public`）
  9. Post Set up the verified Node.js version / Post Check out the released tag / Complete job

发布步骤日志摘录（2027-01-02T11:47:47–11:47:51Z）：

- `npm notice name: @yitian951012/dsh-project-dev-flow`
- `npm notice version: 4.0.3`
- `npm notice filename: yitian951012-dsh-project-dev-flow-4.0.3.tgz`
- `npm notice package size: 8.6 MB`
- `npm notice unpacked size: 11.2 MB`
- `npm notice shasum: fd0c6ff998936b7c7077099877e99d52d32b8752`
- `npm notice integrity: sha512-LCMTkjwpwju33[...]UJlBj1IUQXoTA==`
- `npm notice total files: 254`
- `npm notice Publishing to https://registry.npmjs.org/ with tag latest and public access`
- `npm notice publish Signed provenance statement with source and build information from GitHub Actions`
- `npm notice publish Provenance statement published to transparency log: https://search.sigstore.dev/?logIndex=4701465241`
- `npm notice Your package is being processed and may take a few minutes to become available.`
- `+ @yitian951012/dsh-project-dev-flow@4.0.3`

## 2. npm registry 回读（npm view / registry API / npm pack）

| 项 | 值 |
| :--- | :--- |
| version / `dist-tags.latest` | `4.0.3` / `4.0.3` |
| registry time | `2027-01-02T11:50:59.219Z`（发布后处理延迟；11:48:41Z 首次查询仍 404 且 latest=4.0.1，等待后 4.0.3 可读） |
| `_npmUser` | `GitHub Actions <npm-oidc-no-reply@github.com>` |
| `gitHead` | `78cb938c1031add8ee36920293a06df18ba5f275` |
| `dist.tarball` | `https://registry.npmjs.org/@yitian951012/dsh-project-dev-flow/-/dsh-project-dev-flow-4.0.3.tgz` |
| `dist.integrity` | `sha512-LCMTkjwpwju339fCLW4cXXj1Y2+HZAZeqYZcGsoecYihxhZ42d9nvfzQ3XlIg0Tlm9IU//DD8UJlBj1IUQXoTA==` |
| `dist.shasum` | `fd0c6ff998936b7c7077099877e99d52d32b8752` |
| `dist.fileCount` / `dist.unpackedSize` | `254` / `11,247,108 bytes` |
| registry tarball 实测 | `npm pack @yitian951012/dsh-project-dev-flow@4.0.3` **exit 0**；`8,578,879 bytes` |
| registry tarball SHA-256 | `7eceb8165f8803925f44d8afa3aa202ad32d59fcbd814cccd4c7885f45c85591` |
| registry tarball SHA-512(hex) | `2c2313923c29c23bb7dfd7c22d6e1c5d78f5636f8764065ea9865c1aca1e7188a1c61678d9df67bdfcd0dd79488344e59bd214fff0c3f14265063d485105e84c` |
| registry tarball SHA-1 | `fd0c6ff998936b7c7077099877e99d52d32b8752`（与 `dist.shasum` 一致） |
| integrity 校验 | base64 `dist.integrity` 解码后的 SHA-512 hex 与实测 tarball SHA-512 一致 |

## 3. Attestations（来源证明）

`npm view '@yitian951012/dsh-project-dev-flow@4.0.3' dist.attestations --json` → `{ url: "https://registry.npmjs.org/-/npm/v1/attestations/@yitian951012%2fdsh-project-dev-flow@4.0.3", provenance: { predicateType: "https://slsa.dev/provenance/v1" } }`；registry attestations API 返回 **2** 份：

| predicateType | subject | 说明 |
| :--- | :--- | :--- |
| `https://github.com/npm/attestation/tree/main/specs/publish/v0.1` | `pkg:npm/%40yitian951012/dsh-project-dev-flow@4.0.3`，sha512 `2c2313923c29c23bb7dfd7c22d6e1c5d78f5636f8764065ea9865c1aca1e7188a1c61678d9df67bdfcd0dd79488344e59bd214fff0c3f14265063d485105e84c` | npm publish 证明 |
| `https://slsa.dev/provenance/v1` | 同上 subject 与 digest；`workflow.ref=refs/tags/v4.0.3`、repository `https://github.com/yitian951012/dsh-project-dev-flow` | SLSA provenance v1；工作流日志签名透明度日志 `logIndex=4701465241`（https://search.sigstore.dev/?logIndex=4701465241） |

## 4. 安装验证与与 GitHub 附件关系

- **npm 安装**：在隔离 profile `smoke` 下执行 `dsh plugin --profile smoke add @yitian951012/dsh-project-dev-flow@4.0.3` **exit 0**，profile 依赖记录 `4.0.3`，读回 `version=4.0.3`、`engines.dsh=>=0.2.3-alpha.3`；临时 profile 已清理。
- **GitHub Release 附件**：从干净 tag 工作树生成的本地正式 tgz `8,579,254 bytes / 254 files`，SHA-256 `e00133e6b7fe1e6d281da587750ce83bc30237df7decc8a70a2618fe081631d1`，与 GitHub API `asset.digest=sha256:e00133e6…` 一致；在全新临时 `DSH_HOME` 下 `dsh plugin --profile smoke add <本地 tgz>` **exit 0**，读回 `version=4.0.3`、`engines.dsh=>=0.2.3-alpha.3`，临时 home 已清理。直接 `curl.exe -L` 下载附件在 90 秒超时（收到 2,111,504 / 8,579,254 bytes，网络限速），未完成整包下载。
- **两制品差异**：同 tag/版本/文件数（254），但 GitHub 附件 `8,579,254 bytes` / SHA-256 `e00133e6…` 与 npm registry 制品 `8,578,879 bytes` / SHA-256 `7eceb816…` **不是同一字节包**（npm 在发布时由 Linux 环境重新打包）；各自以 GitHub digest / npm integrity 为准。
- **边界**：本记录只证明发布与自动 npm 结果；不替代真实模型会话/自动顾问 E2E 或看板写操作验证（未跑，见 release-4.0.3.md §5）。
