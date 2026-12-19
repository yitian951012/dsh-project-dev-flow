# npm 手动发布交接：3.9.1

> 状态（2026-12-19 回读）：**尚未发布到 npm，由维护者手动上传**。`npm view @yitian951012/dsh-project-dev-flow@3.9.1 version --json` 返回 E404 `No match found for version 3.9.1`；dist-tags 仍为 `latest = 3.9.0`、`legacy = 2.1.2`。agent 没有执行 `npm publish`，本文件只固化**本次 GitHub Release 的正式 tgz 指纹**、上传命令和回读判据。

## 1. 正式制品（从干净 tag 工作树生成一次，禁止重打）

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

**GitHub Release 已回读**：`v3.9.1` 非 draft、非 prerelease，published_at `2026-12-19T02:44:30Z`；附件同名同大小 `5775920`，GitHub digest `sha256:f2524aa3011495dcf61e3c103d4f50418cb1fddbb0bc8809ae10107660b784a1`，与本文件及本地 tgz 一致。Release 正文中的校验和也已回读核对，与附件/本地三方一致。

**这个 tgz 已在真实 rc.4 隔离环境安装验证**：`node scripts/smoke-profile.mjs --upgrade-from <本 tgz>` 的「安装旧版本包 / 旧版本已就位 3.9.1 / 旧版本 preset 可见」三项成功（该命令设计为比较不同版本的升级回滚，同版本 3.9.1→3.9.1 的“回滚后版本不同”断言不适用；不是安装失败）。真正的 `3.9.0 tgz → 3.9.1 工作树 → 回滚 3.9.0 → 卸载` 升级烟测独立 exit 0。所有临时 profile 已清理。

## 2. 维护者手动上传

在已取得正式 tgz 的位置（如下例为工作区根目录）执行：

```bash
npm publish release-assets/yitian951012-dsh-project-dev-flow-3.9.1.tgz --access public
# 若账号启用 2FA：追加 --otp <6 位验证码>
```

请发布这一个已校验的 tgz，不要在源码目录直接 `npm publish` 重新打包，也不要复用 3.9.0 的凭据或改指纹。npm 凭据只由维护者持有，不写入仓库、命令历史或证据文件。

## 3. 上传后的回读判据

```bash
npm view @yitian951012/dsh-project-dev-flow@3.9.1 version dist.integrity dist.shasum dist.tarball gitHead --json
npm view @yitian951012/dsh-project-dev-flow dist-tags version --json
npm view @yitian951012/dsh-project-dev-flow@3.9.1 time --json
```

正常发布同一 tgz 时核对：

1. `version = 3.9.1`；
2. `dist.integrity` 与 §1 的 `sha512-SMry8KbE…` 逐字符一致；
3. `dist.shasum` 与 §1 的 `105da88efac267a9c065c56d067e528e762fda1f` 一致；
4. `dist-tags.latest` 若由本次默认发布推进，应为 `3.9.1`（`legacy` 保持 `2.1.2`）；也可选择用 `--tag next` 不推进 latest，但应如实记录；
5. `gitHead` 若返回，仅作来源信息记录，不作为 tgz 字节一致的判据。

**若 version 已是 3.9.1 但 integrity/shasum 与 §1 不同**：说明 registry 收到的不是这份 tgz（例如在源码目录重打/二次打包，3.9.0 就出现过这种情况）。先停止重复发布并核对实际来源；**npm 侧以 registry 回读为事实源**，保留 §1 作为 GitHub Release 附件指纹，追加实际 registry 值及来源差异，不得把两者混写为同一字节包，也不要为对齐而改预备指纹。

## 4. 上传后回填（由维护者或回读后的 docs-only 提交完成）

1. 在本文件追加实际 `npm view` 输出、上传时间、dist-tags 与 registry integrity/shasum/gitHead；
2. 更新 `evidence/README.md`、`compatibility.json` 的 3.9.1 npm 状态和 `release` 记录；
3. 更新 README / DETAIL / MIGRATION 的 npm 可用性口径：实际已发布后，用户可精确安装 `@yitian951012/dsh-project-dev-flow@3.9.1`；不要把 3.9.0 的 `gitHead`/integrity 套给 3.9.1；
4. 若发布失败（403/2FA/已存在/网络），记录错误原文，保留本文件，不修改 tgz。

> 历史对照：3.9.0 的 npm registry 实际值与它的 GitHub tag 附件不同（维护者从较晚提交口径打包），详见 [npm-publication-3.9.0.md](npm-publication-3.9.0.md) §0。本文件的 3.9.1 指纹是本次 tag 工作树直接 `npm pack` 的正式制品，尚未经 npm registry 二次确认。
