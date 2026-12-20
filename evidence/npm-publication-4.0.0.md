# npm 自动发布记录：4.0.0（GitHub Actions OIDC 可信发布，真实运行成功）

> 日期：2026-12-20（Asia/Shanghai）。发布对象：`@yitian951012/dsh-project-dev-flow@4.0.0`。本次按用户指示**只做真实自动发布验证，不做本地/手动 `npm publish`**。发布动作实际由 GitHub Actions 工作流 [`.github/workflows/publish.yml`](../.github/workflows/publish.yml) 在 GitHub 托管 runner 上执行，npm 认证由 OIDC Trusted Publishing 短期凭据完成，仓库未存储 `NPM_TOKEN`。

## 1. 为什么会先出现一次 skipped

- 第一次发布 `v4.0.0` 时，为避免触发自动 npm（当时误沿用“npm 手动发布”旧规则），先建了 prerelease 再编辑为正式版。结果：prerelease 的 `release: published` 事件产生 run `50622303016`，但 job `if: ${{ !github.event.release.prerelease }}` 为 false → `publish` job `skipped`、`steps=[]`；随后改成正式版只发送 `released` 事件，不会重新匹配 `types: [published]`，所以没有执行发布。
- 用户明确说明“npm 由维护者手动执行 npm publish”的旧规则已随自动化发布取消、不是真实意愿，要求真实验证一次自动发布。因此把 `v4.0.0` 的 GitHub Release 删除后，**直接用同一 annotated tag `v4.0.0`、同一正式 tgz 附件重建为非 prerelease 的正式发布**（不动 tag/代码/附件内容），从而真实触发 `release: published` 且 `prerelease=false`。

## 2. 真实触发与 GitHub Actions 运行

| 项 | 回读值 |
| :--- | :--- |
| 正式 Release 重建后 publishedAt | `2026-12-20T12:10:32Z`（`isDraft=false`、`isPrerelease=false`、Latest） |
| 触发事件 | `release` / `published`（正式非 prerelease） |
| Run ID / URL | `50623313112` · https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/50623313112 |
| 工作流 / 事件 / 状态 | `Publish to npm` · `event=release` · `status=completed` · `conclusion=success` |
| headSha / 检出 ref | `9d6f00f927c9e59e4f267b08a10a42d26970c889`（tag `v4.0.0^{commit}`）；工作流日志 `refs/tags/v4.0.0` |
| 起止时间（UTC） | created `2026-12-20T12:10:34Z` → updated `2026-12-20T12:10:59Z` |
| Job | `publish`：`completed/success`；无失败步骤 |

逐步结果（全部 `success`）：Set up job → Check out the released tag → Set up the verified Node.js version（Node 24.22.3）→ Pin the verified npm CLI（npm 11.19.1）→ Install dependencies from lockfile（`npm ci`）→ Run portable project checks（validate / npm test / check:sources:portable / check:patch:ci / pack:dry）→ Check that the release tag matches package.json → **Publish to npm with trusted publishing** → 收尾 steps。

发布步骤日志关键原文：

```text
npm notice Publishing to https://registry.npmjs.org/ with tag latest and public access
npm notice publish Signed provenance statement with source and build information from GitHub Actions
npm notice publish Provenance statement published to transparency log: https://search.sigstore.dev/?logIndex=4510311549
npm notice Your package is being processed and may take a few minutes to become available.
+ @yitian951012/dsh-project-dev-flow@4.0.0
```

> 注：GitHub Actions 提示包正在处理，registry 不是立刻可读；发布后轮询约 75 秒（第 5 次探测）后 `npm view @4.0.0 version` 返回 `4.0.0`。

## 3. npm registry 实际回读（发布后）

| 项 | 回读值 |
| :--- | :--- |
| package / version | `@yitian951012/dsh-project-dev-flow@4.0.0` |
| `dist-tags.latest` | `4.0.0` |
| `time["4.0.0"]` | `2026-12-20T12:13:04Z`（registry 时间字段；北京时间 20:13:04） |
| `_npmUser.name` | **`GitHub Actions`**（不是本地维护者账号上传） |
| `gitHead` | `9d6f00f927c9e59e4f267b08a10a42d26970c889`（与 tag 指向发布提交一致） |
| `dist.integrity` | `sha512-7UuWRfaRMC0fmG+Av8GQlIEmSVdjXsc4kMqOizWYKi2/WoRMdjujNDWeJhot/MkiBZbBMDT2RR4roKGukZ0dnQ==` |
| `dist.shasum`（SHA-1） | `8a64eec1a21037b285edd17a571e034f453f8640` |
| `fileCount` / `unpackedSize` | `222` / `9,536,063` bytes |
| tarball | `https://registry.npmjs.org/@yitian951012/dsh-project-dev-flow/-/dsh-project-dev-flow-4.0.0.tgz` |

实际下载 registry tarball 到临时目录核对（下载后临时文件已清理）：

- 大小：**7,341,412 bytes**；条目数：**222**。
- SHA-256：`1facd8e5e46eca04156d1db15f348557d6b5dfe6a55ff20ce16ca63c9a047f06`
- SHA-1：`8a64eec1a21037b285edd17a571e034f453f8640`（与 `dist.shasum` 一致）
- registry integrity 的 base64 解码 SHA-512 hex：`ed4b9645f691302d1f986f80bfc1909481264957635ec73890ca8e8b35982a2dbf5a844c763ba334359e261a2dfcc9220596c13034f6451e2ba0a1ae919d1d9d`（与来源证明 subject digest 一致）。

**与 GitHub Release 附件的关系**：GitHub Release 附件仍是 tag 工作树直接 `npm pack` 的 tgz（`7,341,425` bytes / 222 files，SHA-256 `279bf825783579e7b9009729db62dfb3e3291f75bdd709b2b907824187d1da51`，digest 未变）。npm registry 的 tgz 是发布工作流在 Linux runner 上执行 `npm publish` 时重新打包的制品（`7,341,412` bytes / 222 files，SHA-256 `1facd8e5…`，integrity/shasum 如上）；两者同版本、同 tag、同 222 个文件，但**不是同一字节包**。npm 安装以 registry 制品及其 integrity 为准，GitHub 附件以 Release digest 为准，不混写。

## 4. 来源证明（provenance / attestations）

registry 返回 `dist.signatures` 与 `dist.attestations`（2 份，`https://registry.npmjs.org/-/npm/v1/attestations/@yitian951012%2Fdsh-project-dev-flow@4.0.0`）：

1. `predicateType = https://github.com/npm/attestation/tree/main/specs/publish/v0.1`（npm publish 证明）
2. `predicateType = https://slsa.dev/provenance/v1`（SLSA provenance v1），subject：`pkg:npm/%40yitian951012/dsh-project-dev-flow@4.0.0`，digest `sha512=ed4b9645…d9d`（与 registry integrity 一致）；`buildDefinition.externalParameters.workflow = { ref: "refs/tags/v4.0.0", repository: "https://github.com/yitian951012/dsh-project-dev-flow", path: ".github/workflows/publish.yml" }`；`runDetails.builder.id = https://github.com/actions/runner/github-hosted`；`runDetails.metadata.invocationId = https://github.com/yitian951012/dsh-project-dev-flow/actions/runs/50623313112/attempts/1`。

Sigstore 透明日志：`https://search.sigstore.dev/?logIndex=4510311549`（来自 npm 发布日志）。

## 5. 安装验证（只验证已自动发布的 npm 制品，不执行本地发布）

- 全新临时 `DSH_HOME` 中执行 `dsh plugin --profile smoke add @yitian951012/dsh-project-dev-flow@4.0.0`：**exit 0**，读回已安装包 `name=@yitian951012/dsh-project-dev-flow`、`version=4.0.0`；临时目录已清理。
- 命令仅安装 registry 上的 4.0.0；未在本地或手动执行 `npm publish`，未修改 dist-tags、凭据或 workflow 权限。

## 6. 策略与文档同步

- 用户已明确取消旧规则“npm 由维护者手动执行 npm publish”。已更新 [AUTHORING.md §10.3](../AUTHORING.md)、[README](../README.md)、[MIGRATION](../MIGRATION.md)、[CHANGELOG](../CHANGELOG.md)、[compatibility.json](../compatibility.json)、[release evidence](release-4.0.0.md) 与发布工作流注释：**正式 GitHub Release 直接触发自动 OIDC npm 发布；不要再手动/本地 `npm publish`，也不要先建 prerelease 再改正式版来触发。**
- 已发布的 `4.0.0` npm 包与 GitHub 附件由 tag `9d6f00f…` 生成，包内 README/MIGRATION 仍写着发布当时的“npm 仍是 3.9.1/没有 4.0.0”；本次文档更新在 main 的发布后 docs-only 提交中，不改变已发布的 4.0.0 制品（npm 版本不可覆盖）。若要让 npm 包内文档也指向 4.0.0 已上架，需要未来发一个新版本（如 4.0.1），本轮不擅自 bump。
- 历史 3.9.1 的 npm 手动发布记录保留在 [npm-publication-3.9.1.md](npm-publication-3.9.1.md)，属于当时事实，不回写。

## 7. 未验证 / 不外推

- 本次仅验证 4.0.0 这一次真实 GitHub Actions OIDC 自动发布；未验证未来版本、组织级 npm 策略或 Trusted Publisher 配置变更后的行为。
- npm 包发布处理时间约 1 分钟量级（本次发布日志 12:10:53 开始 publish，约 12:13:04 registry 可见）；不同网络/registry 状态可能不同，不作 SLA。
- provenance 证明的真实性由 npm registry 回读与 Sigstore 日志参考；本记录不宣称完成独立第三方 SLSA 审计。
