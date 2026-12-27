# npm 自动发布记录：@yitian951012/dsh-project-dev-flow@4.0.1

> 日期：2026-12-27（Asia/Shanghai）。发布方式：**正式 GitHub Release 触发的 GitHub Actions OIDC Trusted Publishing**；agent 未执行本地/手动 `npm publish`，未读取/写入 npm 凭据，未修改 dist-tags。发布总记录见 [release-4.0.1.md](release-4.0.1.md)。

## 1. 触发与工作流

| 项 | 回读值 |
| :--- | :--- |
| GitHub Release | `v4.0.1`，非 draft、非 prerelease、Latest；publishedAt `2026-12-27T03:26:32Z` |
| 工作流 | `.github/workflows/publish.yml`（`Publish to npm`），`on: release: [published]` |
| Run | `52050500627` · https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/52050500627 |
| 事件 / 状态 | `event=release` · `status=completed` · **`conclusion=success`** |
| 时间 | run `03:26:34Z → 03:26:59Z`；job `publish` `03:26:37Z → 03:26:58Z` |
| headSha / ref | `6d4a0e97171d6519a0610290698af007cc00d080` / provenance `refs/tags/v4.0.1` |
| 步骤 | 全部 success：checkout → Node 24.22.3 → npm 11.19.1 → `npm ci` → 可移植检查（validate/test/sources/patch/pack:dry）→ tag/package 版本校验 → **Publish to npm with trusted publishing** |

发布步骤日志关键行：

```text
npm notice Publishing to https://registry.npmjs.org/ with tag latest and public access
npm notice publish Signed provenance statement with source and build information from GitHub Actions
npm notice publish Provenance statement published to transparency log: https://search.sigstore.dev/?logIndex=4595273063
npm notice Your package is being processed and may take a few minutes to become available.
+ @yitian951012/dsh-project-dev-flow@4.0.1
```

## 2. npm registry 实际回读

`npm view @yitian951012/dsh-project-dev-flow@4.0.1 --json`（在 `2026-12-27T03:28:47Z` 观测到可用；此前 `03:27` 左右短暂 404 是 registry 处理延迟，不是失败）：

| 字段 | 值 |
| :--- | :--- |
| `name` / `version` | `@yitian951012/dsh-project-dev-flow` / **`4.0.1`** |
| `dist-tags.latest` | **`4.0.1`**（4.0.0 降为历史版本） |
| `time["4.0.1"]` | `2026-12-27T03:28:32.985Z` |
| `_npmUser` | `GitHub Actions <npm-oidc-no-reply@github.com>` |
| `gitHead` | `6d4a0e97171d6519a0610290698af007cc00d080` |
| `dist.integrity` | `sha512-Heln6VDksy4dyZa6QcwGpXteOQ+ze0a77mN2PHUBiFzOy86jxhUBhL257zGY4awjH/NwruYPzPDpNKdmp0Y+5A==` |
| `dist.shasum` | `569c58ac4938bf362f58264fd5d1c7423cab2840` |
| `dist.fileCount` / `dist.unpackedSize` | `227` / `9,599,922 bytes` |
| `dist.tarball` | `https://registry.npmjs.org/@yitian951012/dsh-project-dev-flow/-/dsh-project-dev-flow-4.0.1.tgz` |

## 3. 下载制品与来源证明

`npm pack @yitian951012/dsh-project-dev-flow@4.0.1 --pack-destination <临时目录> --json`：**exit 0**。

- registry 制品：`7,363,575 bytes / 227 files / unpacked 9,599,922 bytes`
- SHA-256：`893858f340d9ed6316aaa18d044c0fbc0028d507670fde4be199bda1811cf03e`
- SHA-512(hex)：`1de967e950e4b32e1dc996ba41cc06a57b5e390fb37b46bbee63763c7501885ccecbcea3c6150184bdb9ef3198e1ac231ff370aee60fccf0e934a766a7463ee4`
- SHA-1：`569c58ac4938bf362f58264fd5d1c7423cab2840`（= `dist.shasum`）
- npm pack 报出的 integrity：`sha512-Heln6VDksy4dyZa6QcwGpXteOQ+ze0a77mN2PHUBiFzOy86jxhUBhL257zGY4awjH/NwruYPzPDpNKdmp0Y+5A==`（= registry `dist.integrity`）
- registry 制品与 GitHub Release 附件**不是同一字节包**：GitHub 附件 `7,363,580 bytes / SHA-256 9499d68c…`；npm 在 Linux runner 重新打包为 `7,363,575 bytes / SHA-256 893858f3…`。两者同 tag、同版本、同 227 个文件，各自以 GitHub digest / npm integrity 为准。

`dist.attestations` 回读（`https://registry.npmjs.org/-/npm/v1/attestations/@yitian951012%2fdsh-project-dev-flow@4.0.1`）：

- 共 **2** 份 attestations：
  1. `https://github.com/npm/attestation/tree/main/specs/publish/v0.1`（npm publish 证明），Sigstore `logIndex=4595276192`
  2. `https://slsa.dev/provenance/v1`（SLSA Provenance v1），Sigstore `logIndex=4595273063`
- SLSA subject：`pkg:npm/%40yitian951012/dsh-project-dev-flow@4.0.1`，`sha512=1de967e9…`（与下载制品 SHA-512 一致）
- `predicate.buildDefinition.externalParameters.workflow`：`{ ref: "refs/tags/v4.0.1", repository: "https://github.com/yitian951012/dsh-project-dev-flow", path: ".github/workflows/publish.yml" }`
- `predicate.buildDefinition.internalParameters.github.event_name`：`release`
- `predicate.buildDefinition.resolvedDependencies`：`git+https://github.com/yitian951012/dsh-project-dev-flow@refs/tags/v4.0.1` digest `gitCommit=6d4a0e97171d6519a0610290698af007cc00d080`
- builder：`https://github.com/actions/runner/github-hosted`
- invocation：`https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/52050500627/attempts/1`

## 4. 隔离安装验证

- **GitHub Release tgz**：全新临时 `DSH_HOME`，`dsh plugin --profile smoke add <下载的 v4.0.1 tgz>` **exit 0**；已安装包 `version=4.0.1`、`engines.dsh=>=0.2.3-alpha.3`；`dsh --profile smoke --dump-config` exit 0，preset 出现 1 次；临时目录已清理。
- **npm 4.0.1**：全新临时 `DSH_HOME`，`dsh plugin --profile smoke add @yitian951012/dsh-project-dev-flow@4.0.1` **exit 0**；已安装包 `version=4.0.1`、`engines.dsh=>=0.2.3-alpha.3`；`--dump-config` exit 0，preset 出现 1 次；临时目录已清理。

## 5. 未验证与边界

- 真实模型会话/自动顾问 E2E、看板同步/完成确认写操作未在 0.4.0-rc.1 上重跑（见 [compat-4.0.1 证据](compat-4.0.1-dsh-0.4.0-rc.1.md)）。
- 本次只验证 4.0.1 一次正式自动发布；不把 npm registry 处理延迟作为 SLA，也不做独立第三方 SLSA 审计。
- agent 未执行本地或手动 `npm publish`，未使用 `NPM_TOKEN`，未修改 dist-tags 或任何凭据。
