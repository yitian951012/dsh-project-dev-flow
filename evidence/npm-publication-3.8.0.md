# npm 手动发布：`@yitian951012/dsh-project-dev-flow@3.8.0`

> 状态：**未发布**。按 2026-12-14 裁决（DEC-021），只上传 `3.8.0` 并推进 `latest`；`3.3.2`–`3.7.0` 不单独补发。
> GitHub Release 已发布并附 tgz；npm 由维护者手动上传，本文件是上传与回读校验的唯一凭据。

## 1. 制品指纹

| 项 | 值 |
| :--- | :--- |
| 文件 | `yitian951012-dsh-project-dev-flow-3.8.0.tgz`（仓库根目录，已被 `.gitignore` 忽略） |
| 大小 | `374431` bytes |
| `sha256` | `543ed134a72630b06523a40a1206cd94f7f73a61a6f9e5030c64b023ed3114a7` |
| `sha512`（npm `dist.integrity` 口径） | `sha512-6qmuQOZzsIbzyhfLCpWanR6FacPZ4i2fOGKerAyzR7IbBzMp2mj4VtFAaHBWoO5JAOkQVaB/L6iLKyc6ZmfSeg==` |
| 代码提交 | `1ec3cc3`（annotated tag `1f5f056` → `v3.8.0`） |
| GitHub Release | <https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.8.0> |
| 附件回读 | 已下载比对：`sha256` 与 §1 一致、`size=374431` |

## 2. 上传

```bash
cd <仓库根目录>
npm publish yitian951012-dsh-project-dev-flow-3.8.0.tgz --access public
# 若账号开启 2FA：追加 --otp <6 位验证码>
```

## 3. 上传后回读（必须做，不能凭发布命令的 0 退出码）

```bash
npm view @yitian951012/dsh-project-dev-flow@3.8.0 version dist.integrity dist.shasum
npm view @yitian951012/dsh-project-dev-flow dist-tags.latest
```

通过判据：

1. `version = 3.8.0`；
2. `dist.integrity` 与 §1 的 `sha512-…` **逐字符一致**；
3. `dist-tags.latest = 3.8.0`（裁决定于推进 latest）。

任一不符：先查是否传错文件，不要改指纹迁就。

## 4. 发布后回填

- `evidence/README.md` 的 `latest` 口径改为 `3.8.0`（仅在上传并回读一致后）；
- `README.md` 的「版本状态」注记与 `detail/DETAIL.md` 同步改口径；
- 在 `CHANGELOG.md` 的 3.8.0「发布记录」补一行 npm 结果；
- 若 registry 拒绝（版本已存在 / 权限 / 2FA），把错误原文贴进发布记录，不重写指纹、不重打 tgz。
