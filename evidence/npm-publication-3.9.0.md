# npm 手动发布凭据：`@yitian951012/dsh-project-dev-flow@3.9.0`

> 状态（2026-12-15）：**npm 尚未发布**，由维护者手动上传。`npm view …@3.9.0` 返回 `E404 No match found for version 3.9.0`；当前 dist-tags 仍为 `latest = 3.3.1`、`legacy = 2.1.2`。
> **GitHub tag / Release 已发布并附 tgz**；agent 只完成 GitHub 发布与本地制品打包/回读，未执行 `npm publish`。

## 1. 制品指纹（禁止重打）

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

## 2. 维护者手动上传

在工作区根目录（或把命令里的 tgz 换成 GitHub 下载的同一附件）：

```bash
npm publish release-assets/yitian951012-dsh-project-dev-flow-3.9.0.tgz --access public
# 若账号开启 2FA：追加 --otp <6 位验证码>
```

不要用 `npm publish` 在源码目录重新打包；不要修改版本号后复用本凭据。

## 3. 上传后必须回读

```bash
npm view @yitian951012/dsh-project-dev-flow@3.9.0 version dist.integrity dist.shasum dist.tarball
npm view @yitian951012/dsh-project-dev-flow dist-tags.latest
```

通过判据：

1. `version = 3.9.0`；
2. `dist.integrity` 与 §1 的 `sha512-vrGs…` **逐字符一致**；
3. `dist.shasum` 与 §1 的 `12104a20c97b2911d06ac715074e76f67f0a9e16` 一致；
4. 若决定推进 `latest`，`dist-tags.latest = 3.9.0`（未推进前仍为 3.3.1）。

任一不符：先查是否传错文件或 registry 端重写；不要修改本凭据的指纹去迁就结果。

## 4. 发布后回填（仅在回读一致后）

- `evidence/README.md` 的 npm 状态改为 `latest = 3.9.0` 并记录 registry gitHead/integrity/fileCount；
- `README.md`、`detail/DETAIL.md`、`MIGRATION.md` 的版本状态与安装命令改为已发布口径；
- `CHANGELOG.md` 3.9.0 发布记录的 npm 行由“未发布/待手动上传”改为实际回读结果；
- 若上传失败（403/2FA/已存在），把错误原文贴进发布记录，保留本文件不改指纹。
