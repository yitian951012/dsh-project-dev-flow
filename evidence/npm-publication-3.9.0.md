# npm 手动发布凭据：`@yitian951012/dsh-project-dev-flow@3.9.0`

> 预备状态（2026-12-15，历史）：当时 **npm 尚未发布**，本文件预先记录 tag 附件指纹供维护者上传。agent 未执行 `npm publish`。
> **2026-12-19 回读更新**：维护者已手动发布 3.9.0 到 npm；实际 registry 指纹与下方预备指纹不同，见 §0。下方 §1 保留为 GitHub Release 附件指纹与预备记录，**不再代表 npm 上的 3.9.0 字节**。

## 0. 实际发布回读（2026-12-19，以 npm registry 为准）

| 项 | 实际 registry 值 |
| :--- | :--- |
| `version` | `3.9.0` |
| dist-tags | `latest = 3.9.0`、`legacy = 2.1.2` |
| 发布时间（`time["3.9.0"]`） | `2026-12-15T05:16:48.270Z` |
| `gitHead` | `57aace57f0214c3906e7a863a421f92316490fc6`（发布后的 docs/evidence 收尾提交；不含发布后补写的本指南） |
| `dist.integrity` | `sha512-Y7JufUqPTyG2Eod9i64/hQ4SnOLu3JEcTI3oFfibTVQAu3Tkw8VDS/kP6uXsqNGWXkz5e4Qlqy7LNgCWLhErKw==` |
| `dist.shasum` | `2c6a816de193359554095f2eaa39994ddad25291` |

**来源差异（如实披露）**：npm registry 的 3.9.0 是维护者从 `57aace5` 口径（较 tag commit 多发布记录/截图补录/本指南新增前）打包上传的产物，`gitHead`/integrity/shasum 均不同于 §1 的 GitHub Release 附件（tag `0a729df`、`4188513` bytes、`sha256 52d66960…`、`sha512-vrGs…`）。两者版本号均为 `3.9.0`，但**不是字节相同的一份 tgz**。npm 侧以 §0 registry 回读为事实源；GitHub Release 侧以 §1/Release digest 为事实源。不得用 §1 的 integrity 判定 npm 上传失败，也不得宣称两者一致。

## 1. GitHub Release 附件与预备指纹（历史保留）

| 项 | 值 |
| :--- | :--- |
| 文件 | `yitian951012-dsh-project-dev-flow-3.9.0.tgz` |
| 本地副本 | 工作区 `release-assets/yitian951012-dsh-project-dev-flow-3.9.0.tgz`（不入插件 git 仓库） |
| GitHub Release 附件 | <https://github.com/yitian951012/dsh-project-dev-flow/releases/download/v3.9.0/yitian951012-dsh-project-dev-flow-3.9.0.tgz> |
| 大小 | `4188513` bytes |
| 打包文件数 | `190` |
| `sha256` | `52d66960ccac6f4f01cbc39489b064bf97a1edf0824fa946b46f7dc32c9ca5a6` |
| `sha1`（npm `dist.shasum` 口径） | `12104a20c97b2911d06ac715074e76f67f0a9e16` |
| `sha512`（npm `dist.integrity` 口径） | `sha512-vrGs8UcA7btZRgystQ8+7Sn6i8nz+ED5E1wBL1ZS2qeDUjxR9swmjNtcPleExX8hmizuCqdwaZ+RZjEv1QYwCA==` |
| 代码提交 | `0a729df78e324404c0b0d0a186935828393d4f8a`（`docs(evidence): record completed rc.2 Computer Use acceptance`） |
| annotated tag | `v3.9.0` → tag 对象 `ef04fd2537774d062fa6ae93cdc25dbe802b93bf` → commit `0a729df…` |
| GitHub Release | <https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.9.0> ，published `2026-12-15T05:03:50Z`，非 draft、非 prerelease |
| 附件回读 | GitHub API digest `sha256:52d66960…`；下载到临时目录实测 `4188513` bytes、SHA-256 一致、190 entries、包身份 `@yitian951012/dsh-project-dev-flow@3.9.0` |

> 本文件是 **tag 之后的发布记录补写**，不包含在 tag 对应的 tgz 中（避免自引用哈希）。制品只从 tag 指向的 `0a729df` 干净工作树执行 `npm pack --ignore-scripts` 得到；不要为补文件重新打包，否则 npm `dist.integrity` 将变化。

## 2. 原预备手动上传步骤（历史记录，未按此字节上传）

2026-12-15 预备时建议在工作区根目录执行：

```bash
npm publish release-assets/yitian951012-dsh-project-dev-flow-3.9.0.tgz --access public
```

维护者随后自行完成了发布；实际 registry 制品（§0，gitHead `57aace5…`、integrity `sha512-Y7Ju…`）不是上述 tag 附件，故本段仅保留为预备历史，不能当作实际发布命令或字节来源的证明。

## 3. 实际回读结果（按 registry 事实判定）

```bash
npm view @yitian951012/dsh-project-dev-flow@3.9.0 version dist.integrity dist.shasum gitHead
npm view @yitian951012/dsh-project-dev-flow dist-tags version --json
```

2026-12-19 实际返回 `version = 3.9.0`、`gitHead = 57aace5…`、`dist.integrity = sha512-Y7Ju…`、`dist.shasum = 2c6a816d…`、`latest = 3.9.0`、`legacy = 2.1.2`；npm 已发布事实成立，但产物不是 §1 预制字节。registry 为 npm 侧事实源，§1 的 `sha512-vrGs…` 仅对应 GitHub Release tag 附件，不能用于判定 npm 是否一致。

## 4. 发布后回填（2026-12-19 已执行）

- `evidence/README.md` 已记录 GitHub 与 npm 两套制品来源，npm 状态为 `latest = 3.9.0`；
- `README.md`、`detail/DETAIL.md`、`MIGRATION.md` 已改为 3.9.0 已发布（npm/GitHub 来源差异明示）、3.9.1 为本地候选；
- `CHANGELOG.md` 3.9.0 发布记录 npm 行已改为实际回读；3.9.1 新增独立条目，不复用本凭据上传；
- 后续若发布 3.9.1，应单独记录其 registry integrity，不与 3.9.0 的任一指纹混用。
