# 文档膨胀治理（DEC-041）

> 日期：2026-12-28。范围：插件侧默认规则与只读检查器；**皮套人项目只读，未修改其 docs/board/manifest**。

## 1. 专家只读结论

- 皮套人 docs 47 份 Markdown，其中 26 份 ADR；47/47 为 active + migration-draft；生命周期登记表只覆盖 18/47，缺 29 份（24 ADR + 33/34/39/51/53）。
- 插件 `scaffold-docs.mjs` 只创建 5 份基础台账，不生成 ADR；`adapt-project` 只写 manifest；`import-board` 只写 board.json，看板只投影 5 份来源（0 张 ADR 卡）。
- 根因是执行者把每个实现切片/评审/提案新开 ADR/旁支文档，加上“新增 = 索引 + 登记”的流程激励、缺少准入/预算/合并/归档检查；模板有“不写日常实现细节”的原则但无门禁。

## 2. 插件侧改动

- 新增 `scripts/doc-lint.mjs`：只读检查 frontmatter、ADR 准入门槛（decision_class/admission/host）、索引与生命周期登记覆盖、精确重复、canonical_for 冲突、active/ADR 预算（默认 active ≤20、ADR ≤4）。默认历史问题为 warn，`--strict` 升为 error。
- `package.json` 增加 `doc:lint` / `doc:lint:strict`；`AUTHORING.md` §10.2 记录用法。
- ADR / docs-index / verification-report / project-profile 模板：默认合并、先查宿主、准入四问、证据默认落现有 evidence/SUMMARY、项目档案单一宿主。
- project-docs / project-dev-flow / project-intake / project-acceptance 技能：默认写现有宿主，ADR 仅跨边界/不可逆决策新建，未批准提案进待裁决台账，验证报告默认落证据目录。
- `scripts/adapt-project.mjs`：已有 manifest 的 `--write` 默认保留现有 `tables`，只有显式 `--rebind` 才按扫描结果重写绑定，避免悄悄换源。
- `tests/doc-lint.test.mjs`（5 条）与 `tests/board-adapt.test.mjs` 新增 rebind 保护测试。

## 3. 只读目标检查结果（皮套人，未改）

`node scripts/doc-lint.mjs --root E:\dsh-workspace\皮套人 --json`：
- discovered=47、managed=46、active=46、ADR=26、indexCovered=46、registryCovered=25；
- 0 error、94 warning：`DOC-LEGACY-DRAFT`、`DOC-ADR-GATE-MISSING`、`DOC-REGISTRY-MISSING`、`DOC-BUDGET-ACTIVE`、`DOC-BUDGET-ADR`。

## 4. 验证

- `node --test tests/doc-lint.test.mjs tests/board-adapt.test.mjs`：14/14 pass。
- `node scripts/verify.mjs --json`：exit 0；validate / sources / lock / patch 通过；单测 398/398；来源集成 2/2；pack 235 files（`yitian951012-dsh-project-dev-flow-4.0.2.tgz`）。
- `node scripts/smoke-profile.mjs`：exit 0；11 项断言通过；临时 `DSH_HOME` 已清理。

## 5. 未做 / 未验证

- 未对皮套人执行清理、合并、归档、同步或写操作；项目级清理需另行授权。
- 未实现语义级重复检测/自动合并（只做精确重复与 canonical_for 冲突）；文档准入先以 warn 为主，strict 可作为新增门禁。
