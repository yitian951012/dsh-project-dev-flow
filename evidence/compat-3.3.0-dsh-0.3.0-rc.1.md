# DSH 0.3.0-rc.1 适配证据：`@yitian951012/dsh-project-dev-flow@3.3.0`

> 时间：2026-12-13 · 依据提交：`d1b19f1` · 决策：DEC-018（DEC-019 补登按主理人指示暂缓）· 工作区干净
> 结论：**包内门禁与隔离 profile 装配在 `0.3.0-rc.1` 上实测通过，零代码改动；GUI 目视与真实会话未验证。**

## 1. 运行环境

| 项 | 值 | 证据 |
| :--- | :--- | :--- |
| DSH | `0.3.0-rc.1` | `dsh --version` → exit **0**；宿主 `app.asar/dsh/package.json` 第 4 行同值 |
| Node | `24.22.3` | `node -v`；`release-3.3.0.json` 的 `runtime.node` |
| npm | `11.19.1` | `release-3.3.0.json` 的 `runtime.npm` |
| 包内 YAML 解析器 | `2.9.1` | `release-3.3.0.json` 的 `runtime.yaml` |

## 2. 宿主侧变更面（alpha.1 → rc.1）

宿主内置升级指南 `node_modules/@deepseek-ai/dsh/docs/upgrade-guide/README.md` 的首节是 `v0.3.0-alpha.1`，按该文件自述「v<T> 节 = 从 vT 升到下一版的变更，vT 是升级前版本」，即 alpha.1 → rc.1 的清单：

| 节 | 条目数 | 内容 | 对本插件 |
| :--- | ---: | :--- | :--- |
| `v0.3.0-alpha.1` | **1** | `dsh-client-ui-rewind` bundle、`ctx.rewind`、`rewind` Remote、撤回控件移除 | **零命中**：全仓 `grep -E 'rewind\|retract'` 无匹配 |

交叉校验：同一指南 `v0.2.3-alpha.4` 节为 **22 项**，与 DEC-018⑥ 记载的「22 份新增升级指南」一致，证明「节 = 升级前版本」的语义没有被误读。

**边界声明**：指南只覆盖**有文档的破坏性变更**；未列入指南的行为差异不在其证明范围，故仍需 §4 的装配烟测兜底。本轮没有再拿到 `0.3.0-alpha.1` 宿主副本做逐字节 diff。

## 3. 版本门禁与 semver 复核（exit 0）

`engines.dsh = >=0.2.3-alpha.3 <0.4.0-0`，DSH 门禁用 `semver.satisfies(runtime, range, { includePrerelease: true })`（`dsh-app-boot/src/plugin-compatibility.ts:51-53`）：

| 运行时 | 默认语义 | includePrerelease（DSH 实际） | 含义 |
| :--- | :---: | :---: | :--- |
| `0.2.3-alpha.2` | false | **false** | 低于下界，硬拒 |
| `0.2.3-alpha.4` | true | **true** | 历史已校验宿主，仍可装 |
| `0.3.0-alpha.1` | false | **true** | 上一轮声明的校验点，仍可装 |
| `0.3.0-rc.1` | false | **true** | **本轮已校验** |
| `0.3.0` | true | **true** | 正式线放行（未逐点校验） |
| `0.3.1` | true | **true** | 区间放行（未校验） |
| `0.4.0-alpha.1` | false | **false** | `-0` 上限生效，硬拒 |

> 默认语义下 rc.1 为 false 不影响装配：DSH 用 includePrerelease，而 npm 只校验 `engines.node`、不读 `engines.dsh`。

`engines.node = ^24.22.3 || >=26.13.1` 未变。

## 4. 命令与 exit code

| 检查 | 命令 | 结果 | exit |
| :--- | :--- | :--- | ---: |
| 版本 | `dsh --version` | `0.3.0-rc.1` | **0** |
| 包内门禁 | `node scripts/verify.mjs --json` | `ok=true`、`dshVersion=0.3.0-rc.1`；validate / sources（39/39）/ lock / patch 全 0；`tests=286 pass=286 fail=0`；`test:source 2/2`；`pack 111 files` | **0** |
| 隔离 profile 装配 | `node scripts/smoke-profile.mjs` | 12 项断言全过（安装 / bundle 依赖 / `--dump-config` / preset 装配 / 模式名 / `tool-schedule` disabled / 三簇未声明 / base-only 根行 / 卸载 / 回滚闭环） | **0** |
| 发布证据 | `node scripts/release-evidence.mjs` | `commit=d1b19f1`、`clean=true`、`verify.ok=true`、`yaml=2.9.1` | **0** |
| semver 复核 | 运行时自带 semver 探针 | 见 §3 | **0** |
| 引用面 | `grep -E 'rewind\|retract'`（全仓，含 md/json/yml） | 无匹配 | 1（预期） |

## 5. 本轮改动与“不改什么”

- **只改声明与证据**：三处「已校验运行时」+ 契约测试值改为 `rc.1`；**新增** `0.3.0-rc.1` 正向断言；原有「拒绝 `0.4.0-alpha.1`」「拒绝 `0.2.3-alpha.2`」一条未删。测试总数 286 不变。
- **零代码改动**：`index.js`、`client/client.js`、`cordis.patch.yml`、`preset-budget.js` 一行未动；`engines.dsh` 区间串、包名、preset id、5 个技能均未变。
- **不替代决策登记**：DEC-019 按主理人 2026-12-13 指示暂缓补登；本文件只作证据，不作决策依据。

## 6. 未验证项（如实披露）

1. **GUI 目视**：侧栏「项目看板」、输入框入口面板、`plugins.detail.badge` 标签未在真机打开确认（rc.1 的插槽 API 已由源码核对，但渲染未目视）。
2. **真实会话**：技能自动路由与 `/project-*` 技能调用行未重跑（需人新建会话）。
3. **写通道**：`project_board` 的 `move / patch / undo`（含 `ifRev` 冲突语义、Agent 禁置 `done`）未在 rc.1 实测。
4. **工具 token**：`project_board` 的 schema 与 guidance token 增量未实测。
5. **npm 发布**：`3.3.0` 未发布；本轮不发布。
