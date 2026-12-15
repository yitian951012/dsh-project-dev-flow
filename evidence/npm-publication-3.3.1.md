# npm 手动发布：`@yitian951012/dsh-project-dev-flow@3.3.1`

> 状态（原文，2026-12-13 预备时点）：**未发布**（registry 当时为 `latest = 3.2.0`）。
> GitHub Release 已发布并附 tgz；npm 由维护者手动上传，本文件是上传与回读校验的唯一凭据。
>
> **日期补记（2026-12-15 回读，不改写上方历史记录）**：registry 现已有 `3.3.1` 且 `latest = 3.3.1`、`legacy = 2.1.2`。实际回读 `gitHead = aec4ff0…`、`fileCount = 121`、integrity 与本文件 §1 预备的 `6ec6cae`/120 files 不同；本文件不能作为线上 3.3.1 与本地旧 tgz 字节相同的证明。3.8.0 仍未上传 npm（E404）。

## 1. 制品指纹

| 项 | 值 |
| :--- | :--- |
| 文件 | `yitian951012-dsh-project-dev-flow-3.3.1.tgz`（仓库根目录，已被 `.gitignore` 忽略） |
| 大小 | `344265` bytes |
| `sha256` | `2338e5a494c7ef4f3a0a5c2591d526e95585198daf92cd24a2353b2bd7dbf297` |
| `sha512`（npm `dist.integrity` 口径） | `sha512-FAAdq8y5s381p+l4G31cmwSyI1Ke35wl64eWvi8xRcSe9scWA1TXKx2QOf5c5jJYvfSha9z6RTLcvYwyVvnuMg==` |
| 打包面 | 120 files（`npm pack --ignore-scripts`） |
| 代码提交 | `6ec6cae`（tag `v3.3.1` → `d0fc49f`） |
| GitHub Release | <https://github.com/yitian951012/dsh-project-dev-flow/releases/tag/v3.3.1> |

## 2. 上传

```bash
cd <仓库根目录>
npm publish yitian951012-dsh-project-dev-flow-3.3.1.tgz --access public
# 若账号开启 2FA：追加 --otp <6 位验证码>
```

## 3. 上传后回读（必须做，不能凭发布命令的 0 退出码）

```bash
npm view @yitian951012/dsh-project-dev-flow@3.3.1 version dist.integrity dist.shasum dist.tarball
```

通过判据：

1. `version = 3.3.1`；
2. `dist.integrity` 与 §1 的 `sha512-…` **逐字符一致**；
3. `npm view @yitian951012/dsh-project-dev-flow dist-tags.latest` 为 `3.3.1`（若维护者决定推进 `latest`）。

任一不符：先查是否传错文件，不要改指纹迁就。

## 4. 发布后回填

- `evidence/README.md` 的 `latest` 口径改为 `3.3.1`（仅在上传并回读一致后）；
- 在 `CHANGELOG.md` 的 3.3.1 发布记录表补一行 npm 结果；
- 若 registry 拒绝（例如版本已存在），保留本文件并把错误原文贴进发布记录，不重写指纹。
