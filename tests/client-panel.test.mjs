import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const CLIENT = fileURLToPath(new URL('../client/client.js', import.meta.url))

/**
 * 用一个最小 React 影子装载 client.js：槽位注册拿得到组件，组件可被调用一次。
 * 会话输入框入口新增了 useRef / useCallback 与模块装载期的 react-dom 依赖：
 * 影子必须补齐，否则 client.js 的新路径根本无法装进夹具（此处只保证可装载，不模拟 DOM）。
 */
function loadClient(injected) {
  const pick = (init) => (injected && Object.prototype.hasOwnProperty.call(injected, 'value') ? injected.value : init)
  const React = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: (init) => [pick(init), () => {}],
    useEffect: () => {},
    useRef: (init) => ({ current: init }),
    useCallback: (fn) => fn
  }
  let captured
  const window = { innerWidth: 1280, innerHeight: 720, __ModuleLoader__: { load: (m) => { captured = m } } }
  new Function('window', readFileSync(CLIENT, 'utf8'))(window)
  assert.ok(captured, 'client.js 没有调用 __ModuleLoader__.load')
  assert.equal(captured.id, '@yitian951012/dsh-project-dev-flow')
  return captured.factory((name) => {
    if (name === 'react') return React
    // 入口面板在模块装载期就 require('react-dom')：影子 createPortal 就地返回节点。
    if (name === 'react-dom') return { createPortal: (node) => node }
    throw new Error(`未预期的模块依赖：${name}`)
  })
}

function mount(mod, props, services = {}) {
  const regs = []
  const effects = []
  const ctx = {
    effect: (fn) => { effects.push(fn()) },
    // locale 服务可能不存在：入口自身有本地回退字典，夹具保持 undefined 以走回退路径。
    get: (name) => (name === 'locale' ? services.locale : undefined),
    inject: (deps, cb) => {
      const scope = {
        layout: {
          panelInfo: { getSnapshot: () => ({ activePanelId: null }) },
          selectPanel() {}
        }
      }
      if (Array.isArray(deps) && deps.includes('uiWorkspace')) scope.uiWorkspace = services.uiWorkspace
      cb(scope)
    },
    slots: {
      register: (opts, comp) => { regs.push({ opts, comp }); return () => {} },
      // 新入口用 slots.inject 探测插槽是否存在：夹具视为存在，执行注册并返回可调用的 stop。
      inject: (name, cb) => {
        const dispose = typeof cb === 'function' ? cb() : undefined
        return () => { if (typeof dispose === 'function') dispose() }
      }
    }
  }
  mod.apply(ctx)
  const panel = regs.find((r) => r.opts.name === 'main')
  const row = regs.find((r) => r.opts.name === 'sidebar.panellist')
  assert.ok(panel, 'main 槽位没有注册')
  assert.ok(row, 'sidebar.panellist 没有注册')
  assert.equal(row.opts.id, panel.opts.key, '面板 key 与侧栏 id 必须同名')
  // 宿主 main 槽恒带 standardProps；夹具也始终提供，避免 hook 条件调用掩盖问题。
  return (extra) => panel.comp({ useWorkspaces: () => undefined, ...props, ...extra })
}

function texts(node, out = []) {
  if (node === null || node === undefined || typeof node === 'boolean') return out
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (Array.isArray(node)) { for (const child of node) texts(child, out); return out }
  if (typeof node.type === 'function') return texts(node.type(node.props ?? {}), out)
  if (node.children) texts(node.children, out)
  if (node.props && node.props.children) texts(node.props.children, out)
  return out
}

/** 深度优先找“子节点文本包含 label”的最深元素（会执行函数组件）。 */
function findByText(node, label) {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) { const hit = findByText(child, label); if (hit) return hit }
    return null
  }
  if (typeof node.type === 'function') return findByText(node.type(node.props ?? {}), label)
  for (const child of (node.children ?? [])) { const hit = findByText(child, label); if (hit) return hit }
  if (node.type && texts(node.children ?? []).join(' ').includes(label)) return node
  return null
}

test('绑定弹窗的“浏览…”调用宿主目录选择器并回填根目录', () => {
  let calls = 0
  const mod = loadClient(READY_STATE({
    bindOpen: true,
    bindPhase: 'idle',
    bindRoot: '',
    bindName: '',
    bindDocs: 'docs',
    bindResult: null,
    bindMessage: ''
  }))
  const render = mount(mod, {}, {
    uiWorkspace: { pickDirectory: () => { calls += 1; return Promise.resolve('E:/picked/project') } }
  })
  const tree = render({})
  const button = findByText(tree, '浏览…')
  assert.ok(button, '弹窗里必须有浏览按钮')
  assert.equal(button.props.disabled, false, '有选择器时按钮必须可用')
  button.props.onClick({ preventDefault() {} })
  assert.equal(calls, 1, '点击必须真的调用 pickDirectory')
})

test('宿主没有目录选择器时按钮保持禁用，不抛错', () => {
  const mod = loadClient(READY_STATE({ bindOpen: true, bindRoot: '', bindName: '', bindDocs: 'docs', bindResult: null }))
  const render = mount(mod, {})
  const button = findByText(render({}), '浏览…')
  assert.ok(button)
  assert.equal(button.props.disabled, true)
})

/** 深度优先收集满足条件的元素（会执行函数组件）。 */
function collect(node, pred, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { for (const child of node) collect(child, pred, out); return out }
  if (typeof node.type === 'function') { collect(node.type(node.props ?? {}), pred, out); return out }
  if (node.type && pred(node)) out.push(node)
  for (const child of (node.children ?? [])) collect(child, pred, out)
  return out
}

test('绑定弹窗默认勾选“缺目录时自动创建基础台账”', () => {
  const mod = loadClient(READY_STATE({
    bindOpen: true, bindRoot: '', bindName: '', bindDocs: 'docs', bindResult: null, bindMessage: ''
  }))
  const tree = mount(mod, {})({})
  const boxes = collect(tree, (el) => el.props && el.props.type === 'checkbox')
  assert.equal(boxes.length, 1, '绑定弹窗必须只有一个铺底勾选框')
  assert.equal(boxes[0].props.checked, true, '默认必须勾选（缺目录时自动建基础台账）')
  assert.match(String(boxes[0].props['aria-label']), /自动创建/)
})

test('DEC-039 矩阵：真实节点行保留，未归类非完成项在「未归类 / 待归属」行直接可见', () => {
  const mod = loadClient(READY_STATE({
    board: {
      rev: 3,
      items: [
        { id: 'STAGE-1', kind: 'stage', title: '调研', derived: { status: 'done', lane: 'done' } },
        { id: 'A-1', kind: 'wbs', title: '无阶段卡片', derived: { lane: 'todo' }, anchor: { doc: 'docs/x.md', line: 1 } }
      ],
      groups: []
    }
  }))
  const tree = mount(mod, {})({})
  const out = texts(tree).join(' ')
  assert.match(out, /调研/, '真实阶段仍要渲染')
  assert.match(out, /无阶段卡片/, 'P0 起无 stage 的非完成卡片必须在总览矩阵可见，不能只藏在抽屉')
  const rows = elementsByClass(tree, 'pbp-row')
  const unassignedRows = rows.filter((row) => row.props['data-unassigned'] === 'true')
  assert.equal(unassignedRows.length, 1, '恰好一行未归类 / 待归属')
  assert.equal(rows.length, 2, '1 行真实节点 + 1 行未归类')
  assert.equal(texts(elementsByClass(unassignedRows[0], 'pbp-nm')[0]).join(''), '未归类 / 待归属')
})

const READY_STATE = (overrides = {}) => ({
  value: {
    phase: 'ready',
    projects: [{ id: 'a', name: '甲项目', root: 'E:/a', available: true, counts: { lanes: { todo: 1, decision: 0 } } }],
    currentId: 'a',
    errors: [],
    board: {
      rev: 2,
      items: [{ id: 'A-1', kind: 'wbs', title: '真实卡片', derived: { lane: 'todo' }, anchor: { doc: 'docs/31_x.md', line: 3 } }],
      groups: [{ id: 'FE', total: 2, done: 2 }]
    },
    boardError: null,
    ...overrides
  }
})

test('首帧（未注入状态）渲染标题与加载提示，而不是整页空白', () => {
  const mod = loadClient()
  const render = mount(mod, {})
  const out = texts(render({})).join(' ')
  assert.match(out, /项目进度看板/, '标题必须出现——空白页说明组件抛错了')
  assert.match(out, /读取项目列表/)
})

test('有工作空间但注册表未返回时不得抛错', () => {
  const mod = loadClient()
  const render = mount(mod, {
    useWorkspaces: () => ({ items: [{ workspaceId: 'w1', path: 'E:/demo', title: '演示' }] })
  })
  const out = texts(render({})).join(' ')
  assert.match(out, /项目进度看板/)
  assert.match(out, /读取项目列表/)
})

test('ready 分支：渲染项目条目与选中项目看板，残缺数据不抛错', () => {
  const mod = loadClient(READY_STATE({
    board: {
      rev: 2,
      items: [
        { id: 'A-1', kind: 'wbs', title: '真实卡片', derived: { lane: 'todo' }, anchor: { doc: 'docs/31_x.md', line: 3 } },
        null
      ],
      groups: {}
    }
  }))
  const render = mount(mod, { useWorkspaces: () => ({ items: [{ path: 'E:/demo' }] }) })
  const out = texts(render({})).join(' ')
  assert.match(out, /甲项目/)
  assert.match(out, /A-1/, 'DEC-039：无 stage 的非完成卡片必须落在可见的未归类 / 待归属行')
  assert.match(out, /未归类 \/ 待归属/)
  assert.match(out, /rev 2/)
})

test('多项目：不可用项目给出自己的原因，不拖垮其他项目', () => {
  const mod = loadClient(READY_STATE({
    projects: [
      { id: 'a', name: '甲项目', root: 'E:/a', available: true, counts: { lanes: { todo: 2 } } },
      { id: 'b', name: '乙项目', root: 'E:/b', available: false, code: 'no_board', message: '该项目还没有看板数据', hint: 'node scripts/import-board.mjs --root "E:/b"' }
    ],
    currentId: 'b',
    boardError: '该项目还没有看板数据',
    board: null
  }))
  const render = mount(mod, {})
  const out = texts(render({})).join(' ')
  assert.match(out, /甲项目/)
  assert.match(out, /乙项目/)
  assert.match(out, /未导入看板数据/, '列表里要标出不可用项目')
  assert.match(out, /该项目还没有看板数据/, '选中不可用项目时给出原因')
  assert.match(out, /import-board\.mjs/, '给出下一步命令')
})

/* -------------------------------------------------------------------------- *
 * 3.0.0 行模型回归：行集合由 kind=stage/gate 节点卡派生，缺卡才回退固定模板。
 *
 * 所有断言都钉在「渲染出来的行」上（pbp-no / pbp-nm / pbp-meta / 头部 / 图例），
 * 不读 client.js 里的 STAGE_ROWS 常量。只要退回固定 8 阶段行序，下面前 3 条
 * 必红：行数变 10、G2 跑到 04 之后、07/08 重新出现、STAGE-7 卡片会落进真实
 * 存在的 07 行；第 4 条则保证回退模板本身没被改坏。
 * -------------------------------------------------------------------------- */

const SCAFFOLD_DOC = 'docs/01_入口_项目状态看板.md'

const byClass = (className) => (el) =>
  Boolean(el && el.type && el.props && el.props.className === className)

function elementsByClass(node, className) {
  return collect(node, byClass(className))
}

function textOfClass(node, className) {
  const el = elementsByClass(node, className)[0]
  return el ? texts(el).join('') : ''
}

/**
 * 6 阶段 scaffold 的 8 张节点卡（6 阶段 + 2 门禁）。
 * 「1/2/G1/3/G2/4/5/6」是行号（由 id 末位数字派生），title 取状态表「名称」列。
 * 输入顺序故意打乱：行序只能由同一 anchor.doc 内的 anchor.line 升序决定。
 */
const SCAFFOLD_NODES = [
  { id: 'STAGE-4', kind: 'stage', title: '验证', line: 17, status: 'partial' },
  { id: 'GATE-2', kind: 'gate', title: '实现完成确认', line: 16, status: 'missing' },
  { id: 'STAGE-1', kind: 'stage', title: '需求受理', line: 12, status: 'done' },
  { id: 'STAGE-6', kind: 'stage', title: '复盘', line: 19, status: 'missing' },
  { id: 'GATE-1', kind: 'gate', title: '设计定稿确认', line: 14, status: 'done' },
  { id: 'STAGE-2', kind: 'stage', title: '设计定型', line: 13, status: 'done' },
  { id: 'STAGE-5', kind: 'stage', title: '交付', line: 18, status: 'missing' },
  { id: 'STAGE-3', kind: 'stage', title: '实现', line: 15, status: 'partial' }
]

/** 节点卡：派生行与行头状态，但本身永远不算「卡片」。 */
const nodeItem = (spec) => ({
  id: spec.id,
  kind: spec.kind,
  title: spec.title,
  anchor: { doc: SCAFFOLD_DOC, line: spec.line, sha: 'node-sha' },
  derived: {
    status: spec.status,
    lane: spec.status === 'done' ? 'done' : spec.status === 'partial' ? 'verify' : 'todo'
  }
})

/** 非节点卡：靠 derived.stage 找行；找不到就进可见的未归类 / 待归属行（DEC-039）。 */
function cardItem(id, title, stage, lane = 'todo') {
  return {
    id,
    kind: 'wbs',
    title,
    anchor: { doc: 'docs/31_验收_WBS拆解明细.md', line: 7, sha: 'card-sha' },
    derived: { lane, ...(stage ? { stage } : {}) }
  }
}

function renderBoard(items) {
  const mod = loadClient(READY_STATE({ board: { rev: 41, items, groups: [] } }))
  return mount(mod, {})({})
}

/** 行头三元组：编号 / 标题（去掉状态标签）/ meta（状态 · N 张卡）/ 状态标签。 */
function rowInfos(tree) {
  return elementsByClass(tree, 'pbp-row').map((row) => {
    const noEl = elementsByClass(row, 'pbp-no')[0]
    const nameEl = elementsByClass(row, 'pbp-nm')[0]
    const metaEl = elementsByClass(row, 'pbp-meta')[0]
    const nameTexts = nameEl ? texts(nameEl) : []
    return {
      row,
      no: noEl ? texts(noEl).join('') : '',
      // pbp-nm 的结构是「标题 span + 可选状态标签 span」；取第一个才是标题。
      title: String(nameTexts[0] ?? '').trim(),
      meta: metaEl ? texts(metaEl).join('') : '',
      tags: elementsByClass(row, 'pbp-tag').map((el) => texts(el).join('')),
      gate: row.props['data-gate'] === 'true',
      unassigned: row.props['data-unassigned'] === 'true'
    }
  })
}

/** 通用节点卡：可指定 doc / line（含显式 null），覆盖锚点、跨文档和大小写边界。 */
function rawNode(spec = {}) {
  return {
    id: spec.id ?? 'STAGE-1',
    kind: spec.kind ?? 'stage',
    title: spec.title ?? spec.id ?? '节点',
    anchor: {
      doc: spec.doc ?? SCAFFOLD_DOC,
      ...(Object.prototype.hasOwnProperty.call(spec, 'line') ? { line: spec.line } : {}),
      sha: 'node-sha'
    },
    derived: { status: spec.status ?? 'missing', lane: 'todo' }
  }
}

test('行模型：6 阶段 scaffold 节点卡派生 8 行，G2 在 03 与 04 之间，无 07/08', () => {
  const tree = renderBoard(SCAFFOLD_NODES.map(nodeItem))
  const rows = rowInfos(tree)
  assert.equal(rows.length, 8,
    `应只渲染节点卡派生的 8 行（6 阶段 + 2 门禁），实际 ${rows.length} 行：${rows.map((row) => row.no).join(',')}`)
  assert.deepEqual(rows.map((row) => row.no), ['01', '02', 'G1', '03', 'G2', '04', '05', '06'])
  assert.deepEqual(rows.map((row) => row.title), [
    '需求受理', '设计定型', '设计定稿确认', '实现', '实现完成确认', '验证', '交付', '复盘'
  ])
  assert.deepEqual(rows.map((row) => row.gate), [false, false, true, false, true, false, false, false])

  // G2 的真实位置：紧跟 03 实现，且在 04 验证之前——退回固定模板时这里必红。
  const at03 = rows.findIndex((row) => row.no === '03')
  const atG2 = rows.findIndex((row) => row.no === 'G2')
  const at04 = rows.findIndex((row) => row.no === '04')
  assert.equal(atG2, at03 + 1, 'G2 必须紧跟在 03 实现之后')
  assert.equal(at04, atG2 + 1, '04 验证必须紧随 G2，不能被固定模板挤到后面')

  assert.equal(rows.some((row) => row.no === '07' || row.no === '08'), false,
    '6 阶段数据不得渲染固定模板的 07/08 行')
  assert.equal(rows.some((row) => /打包部署|运维监控/.test(row.title)), false,
    '6 阶段数据不得渲染固定模板第 7/8 阶段的标题')

  assert.match(textOfClass(tree, 'pbp-sub'), /阶段 6 \/ 门禁 2/,
    '头部计数必须由行集合派生，而不是写死 8/2')
  assert.equal(textOfClass(tree, 'pbp-tip'), '行 = 流程节点（6 阶段 + 2 门禁）· 格内上限 2 张')
})

test('行模型：节点卡只造行不计数，每行 meta 都是 0 张卡', () => {
  const tree = renderBoard(SCAFFOLD_NODES.map(nodeItem))
  const rows = rowInfos(tree)
  assert.equal(rows.length, 8,
    `节点卡应派生 8 行，实际 ${rows.length} 行：${rows.map((row) => row.no).join(',')}`)
  assert.match(textOfClass(tree, 'pbp-sub'), /8 条记录/,
    '夹具里确实有 8 条节点卡记录')
  assert.equal(elementsByClass(tree, 'pbp-card').length, 0,
    '节点卡是行头，不应作为矩阵卡片渲染')
  for (const row of rows) {
    assert.match(row.meta, /· 0 张卡$/,
      `${row.no} 行不得把节点卡计入张数，实际 meta：${row.meta}`)
  }
})

test('行模型：非节点卡按 derived.stage 进对应行，STAGE-7 不造幽灵 07 行', () => {
  const tree = renderBoard([
    ...SCAFFOLD_NODES.map(nodeItem),
    cardItem('FE-01', '落 04 的验收卡', 'STAGE-4'),
    cardItem('BE-01', '落 01 的接口卡', 'STAGE-1'),
    cardItem('CONN-01', '幽灵 07 卡', 'STAGE-7'),
    cardItem('A-1', '无阶段归属卡')
  ])
  const rows = rowInfos(tree)
  const nodeRows = rows.filter((row) => !row.unassigned)
  const unassignedRows = rows.filter((row) => row.unassigned)
  assert.equal(nodeRows.length, 8,
    `节点卡仍应派生 8 行，实际 ${nodeRows.length} 行：${nodeRows.map((row) => row.no).join(',')}`)
  assert.equal(unassignedRows.length, 1, 'DEC-039：存在未归类非完成项时恰好渲染一行未归类 / 待归属')
  assert.equal(rows.at(-1).unassigned, true, '未归类行排在所有节点行之后')
  assert.equal(rows.some((row) => row.no === '07'), false,
    'derived.stage=STAGE-7 的非节点卡不得造出 07 行')

  const row01 = rows.find((row) => row.no === '01')
  const row03 = rows.find((row) => row.no === '03')
  const row04 = rows.find((row) => row.no === '04')
  assert.ok(row01 && row03 && row04, `缺行：01=${Boolean(row01)} 03=${Boolean(row03)} 04=${Boolean(row04)}`)
  assert.match(texts(row01.row).join(' '), /落 01 的接口卡/, 'STAGE-1 的卡必须落在 01 行')
  assert.match(texts(row04.row).join(' '), /落 04 的验收卡/, 'STAGE-4 的卡必须落在 04 行')
  assert.equal(/落 01 的接口卡/.test(texts(row03.row).join(' ')), false,
    'STAGE-1 的卡不得被行序变化挤到 03 行')
  assert.equal(/落 04 的验收卡/.test(texts(row03.row).join(' ')), false,
    'STAGE-4 的卡不得被行序变化挤到 03 行')
  assert.match(row01.meta, /· 1 张卡$/)
  assert.match(row04.meta, /· 1 张卡$/)

  const unassignedRow = unassignedRows[0]
  const unassignedText = texts(unassignedRow.row).join(' ')
  assert.equal(unassignedRow.title, '未归类 / 待归属')
  assert.match(unassignedText, /幽灵 07 卡/, 'STAGE-7 的卡应进未归类行并可见')
  assert.match(unassignedText, /无阶段归属卡/, '无 derived.stage 的卡应进未归类行并可见')
  assert.equal(/幽灵 07 卡|无阶段归属卡/.test(texts(row01.row).join(' ')), false,
    '未归类卡片不得同时出现在已归类节点行')
  assert.match(unassignedRow.meta, /缺 stage 证据 · 未归类 2 张未完成卡$/)
  assert.equal(elementsByClass(unassignedRow.row, 'pbp-card').length, 2, '两张未归类卡恰好各渲染一次')
})

test('行模型：无节点卡回退固定 10 行模板，头部/图例回到 8 阶段 2 门禁', () => {
  const tree = renderBoard([cardItem('FE-01', '回退模板里的卡', 'STAGE-3')])
  const rows = rowInfos(tree)
  assert.equal(rows.length, 10, '没有任何 stage/gate 节点卡时必须回退固定模板')
  assert.deepEqual(rows.map((row) => row.no), ['01', '02', 'G1', '03', '04', 'G2', '05', '06', '07', '08'])
  assert.deepEqual(rows.map((row) => row.gate),
    [false, false, true, false, false, true, false, false, false, false])
  assert.match(textOfClass(tree, 'pbp-sub'), /阶段 8 \/ 门禁 2/)
  assert.equal(textOfClass(tree, 'pbp-tip'), '行 = 流程节点（8 阶段 + 2 门禁）· 格内上限 2 张')
  const row03 = rows.find((row) => row.no === '03')
  assert.ok(row03, '回退模板必须包含 03 行')
  assert.match(texts(row03.row).join(' '), /回退模板里的卡/,
    '回退模板下非节点卡仍须按 derived.stage 落位')
  assert.match(row03.meta, /· 1 张卡$/)
})

test('行模型边界：anchor.line 优先于 id（02@10、G1@15、01@20 渲染为 02,G1,01）', () => {
  const tree = renderBoard([
    rawNode({ id: 'STAGE-2', title: '需求规格 PRD', line: 10 }),
    rawNode({ id: 'GATE-1', kind: 'gate', title: '需求定稿确认', line: 15 }),
    rawNode({ id: 'STAGE-1', title: '市场与竞品调研', line: 20 })
  ])
  const rows = rowInfos(tree)
  assert.equal(rows.length, 3,
    `3 张节点卡应派生 3 行，实际 ${rows.length} 行：${rows.map((row) => row.no).join(',')}`)
  assert.deepEqual(rows.map((row) => row.no), ['02', 'G1', '01'],
    '行序必须按 anchor.line 升序；按 id 会变成 01,02,G1')
  assert.deepEqual(rows.map((row) => row.title),
    ['需求规格 PRD', '需求定稿确认', '市场与竞品调研'])
  assert.deepEqual(rows.map((row) => row.gate), [false, true, false])
  assert.match(textOfClass(tree, 'pbp-sub'), /阶段 2 \/ 门禁 1/)
})

test('行模型边界：同 id 两卡由首次 anchor 定行位，末卡只提供标题/状态', () => {
  const tree = renderBoard([
    rawNode({ id: 'STAGE-1', title: '首行卡', line: 10 }),
    rawNode({ id: 'STAGE-2', title: '初始标题', line: 30, status: 'missing' }),
    // 同 id 的末卡 anchor 更靠前（5），但它只能改标题/状态，不能把 02 挪到 01 前面。
    rawNode({ id: 'STAGE-2', title: '末卡标题', line: 5, status: 'done' })
  ])
  const rows = rowInfos(tree)
  assert.equal(rows.length, 2,
    `同 id 必须合并为一行，实际 ${rows.length} 行：${rows.map((row) => row.no).join(',')}`)
  assert.deepEqual(rows.map((row) => row.no), ['01', '02'],
    '首次 anchor(30) 决定 02 在 01 之后；若用末卡 anchor(5)，行序会变成 02,01')
  assert.equal(rows[1].title, '末卡标题', '末卡必须提供标题')
  assert.equal(rows[1].meta, '已完成 · 0 张卡', '末卡必须提供状态')
  assert.equal(rows.filter((row) => row.no === '02').length, 1, '同 id 只能有一行')
})

test('行模型边界：跨文档以节点最多的文档为主序列，先输入的少量文档整体追加', () => {
  const tree = renderBoard([
    rawNode({ id: 'STAGE-4', title: 'A 四', doc: 'docs/a.md', line: 10 }),
    rawNode({ id: 'STAGE-5', title: 'A 五', doc: 'docs/a.md', line: 20 }),
    rawNode({ id: 'STAGE-1', title: 'B 一', doc: 'docs/b.md', line: 10 }),
    rawNode({ id: 'STAGE-2', title: 'B 二', doc: 'docs/b.md', line: 20 }),
    rawNode({ id: 'STAGE-3', title: 'B 三', doc: 'docs/b.md', line: 30 })
  ])
  const rows = rowInfos(tree)
  assert.equal(rows.length, 5,
    `5 张节点卡应派生 5 行，实际 ${rows.length} 行：${rows.map((row) => row.no).join(',')}`)
  assert.deepEqual(rows.map((row) => row.no), ['01', '02', '03', '04', '05'],
    'doc B 有 3 个节点，应作为主序列在前；按输入顺序会变成 04,05,01,02,03')
  assert.deepEqual(rows.map((row) => row.title), ['B 一', 'B 二', 'B 三', 'A 四', 'A 五'])
})

test('行模型边界：null 行号排在同文档末尾（STAGE-1 无行号 → 02,01）', () => {
  const tree = renderBoard([
    rawNode({ id: 'STAGE-1', title: '无行号卡', line: null }),
    rawNode({ id: 'STAGE-2', title: '有行号卡', line: 5 })
  ])
  const rows = rowInfos(tree)
  assert.equal(rows.length, 2,
    `2 张节点卡应派生 2 行，实际 ${rows.length} 行：${rows.map((row) => row.no).join(',')}`)
  assert.deepEqual(rows.map((row) => row.no), ['02', '01'],
    'null 行号视为不可比，必须排在同文档有行号的节点之后')
  assert.deepEqual(rows.map((row) => row.title), ['有行号卡', '无行号卡'])

  // “无 line 字段”与显式 null 同义：不能被当成 0 排到最前。
  const omittedTree = renderBoard([
    rawNode({ id: 'STAGE-1', title: '缺省行号卡' }),
    rawNode({ id: 'STAGE-2', title: '显式行号卡', line: 5 })
  ])
  const omittedRows = rowInfos(omittedTree)
  assert.deepEqual(omittedRows.map((row) => row.no), ['02', '01'],
    '省略 anchor.line 字段也必须排在有行号的节点之后')
})

test('行模型边界：id 大小写/空白归一后合并，小写 derived.stage 仍落对应行', () => {
  const tree = renderBoard([
    rawNode({ id: 'STAGE-1', title: '首卡标题', line: 10, status: 'missing' }),
    rawNode({ id: ' stage-1 ', title: '末卡标题', line: 20, status: 'done' }),
    rawNode({ id: 'stage-3', title: '小写节点', line: 30, status: 'missing' }),
    cardItem('FE-01', '小写 stage 落位卡', 'stage-3')
  ])
  const rows = rowInfos(tree)
  assert.equal(rows.length, 2,
    `大小写/空白应合并，缩放后应只有 01、03 两行，实际 ${rows.length} 行：${rows.map((row) => row.no).join(',')}`)
  assert.deepEqual(rows.map((row) => row.no), ['01', '03'])
  assert.equal(rows.filter((row) => row.no === '01').length, 1, 'STAGE-1 与 " stage-1 " 只能有一行')
  assert.equal(rows[0].title, '末卡标题', '合并后末卡提供标题')
  assert.equal(rows[0].meta, '已完成 · 0 张卡', '合并后末卡提供状态')

  const row03 = rows[1]
  assert.match(texts(row03.row).join(' '), /小写 stage 落位卡/,
    'derived.stage 大小写归一后，非节点卡必须落进小写 id 的节点行')
  assert.equal(row03.meta, '缺失 · 1 张卡')
})

test('行模型边界：原型键/非法状态降级为待确认，正常五态文案不变', () => {
  const illegalTree = renderBoard([
    rawNode({ id: 'STAGE-1', title: '原型键', line: 10, status: '__proto__' }),
    rawNode({ id: 'STAGE-2', title: '构造键', line: 20, status: 'constructor' }),
    rawNode({ id: 'STAGE-3', title: '未知态', line: 30, status: 'doing' })
  ])
  const illegalRows = rowInfos(illegalTree)
  assert.equal(illegalRows.length, 3)
  for (const row of illegalRows) {
    assert.equal(row.meta, '待确认 · 0 张卡',
      `${row.no} 行的非法状态必须降级为待确认，实际 ${row.meta}`)
    assert.deepEqual(row.tags, [], `${row.no} 行不得渲染状态标签`)
  }
  assert.equal(texts(illegalTree).join(' ').includes('[object Object]'), false,
    '原型键不能被当成 React 子节点或插进文案')

  const normalTree = renderBoard([
    rawNode({ id: 'STAGE-1', title: '完成', line: 10, status: 'done' }),
    rawNode({ id: 'STAGE-2', title: '部分', line: 20, status: 'partial' }),
    rawNode({ id: 'STAGE-3', title: '缺失', line: 30, status: 'missing' }),
    rawNode({ id: 'STAGE-4', title: '搁置', line: 40, status: 'hold' }),
    rawNode({ id: 'STAGE-5', title: '待确认', line: 50, status: 'unknown' })
  ])
  const normalRows = rowInfos(normalTree)
  assert.deepEqual(normalRows.map((row) => row.meta), [
    '已完成 · 0 张卡',
    '部分就绪 · 0 张卡',
    '缺失 · 0 张卡',
    '搁置 · 0 张卡',
    '待确认 · 0 张卡'
  ], '正常五态文案不得被降级守卫误伤')
  assert.deepEqual(normalRows.map((row) => row.tags.length), [1, 1, 1, 1, 0],
    'done/partial/missing/hold 保留状态标签；unknown 本就没有标签')
})

test('行模型边界：回退模板 STAGE-1 固定标题与 07/08 空行 meta 不被改坏', () => {
  const tree = renderBoard([cardItem('FE-01', '回退卡', 'STAGE-3')])
  const rows = rowInfos(tree)
  assert.equal(rows.length, 10)
  const row01 = rows.find((row) => row.no === '01')
  const row07 = rows.find((row) => row.no === '07')
  const row08 = rows.find((row) => row.no === '08')
  assert.ok(row01 && row07 && row08, '回退模板必须包含 01/07/08 行')
  assert.equal(row01.title, '市场与竞品调研', 'STAGE-1 的固定标题被改坏')
  assert.equal(row01.meta, '节点未建 · 0 张卡')
  assert.equal(row07.meta, '节点未建 · 0 张卡')
  assert.equal(row08.meta, '节点未建 · 0 张卡')
  assert.equal(row07.title, '打包部署与交付')
  assert.equal(row08.title, '运维监控与知识沉淀')
})

/* -------------------------------------------------------------------------- *
 * 3.1.0 写通道交互测试：影子 React + fetch 桩，验证 move/patch/undo/drag/conflict
 * -------------------------------------------------------------------------- */
function createInteractivePanel(fetchHandler, rootPropsOverride = {}) {
  let currentInstance = null
  const instances = new Map()
  let effectQueue = []
  let phase = 'idle'
  let dirty = false
  let rootComp = null
  let rootProps = null
  let tree = null

  const requireInstance = () => {
    if (!currentInstance) throw new Error('hook 只能在组件渲染期间调用')
    return currentInstance
  }

  const React = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: (init) => {
      const instance = requireInstance()
      const idx = instance.index++
      if (instance.hooks[idx] === undefined) instance.hooks[idx] = { value: typeof init === 'function' ? init() : init }
      const cell = instance.hooks[idx]
      const set = (next) => {
        const val = typeof next === 'function' ? next(cell.value) : next
        if (Object.is(val, cell.value)) return
        cell.value = val
        requestRender()
      }
      return [cell.value, set]
    },
    useRef: (init) => {
      const instance = requireInstance()
      const idx = instance.index++
      if (instance.hooks[idx] === undefined) instance.hooks[idx] = { current: init }
      return instance.hooks[idx]
    },
    useCallback: (fn) => {
      const instance = requireInstance()
      instance.index += 1
      return fn
    },
    useEffect: (fn, deps) => {
      const instance = requireInstance()
      const idx = instance.index++
      const prev = instance.hooks[idx]
      const changed = !prev || !Array.isArray(deps) || deps.length !== prev.deps?.length
        || deps.some((d, i) => !Object.is(d, prev.deps[i]))
      if (changed) {
        instance.hooks[idx] = { deps }
        effectQueue.push(fn)
      }
    }
  }

  function renderEl(el, path) {
    if (el === null || el === undefined || typeof el === 'boolean') return null
    if (typeof el === 'string' || typeof el === 'number') return el
    if (Array.isArray(el)) return el.map((c, i) => renderEl(c, `${path}[${i}]`))
    if (el.type === React.Fragment) return renderEl(el.children, `${path}#f`)
    if (typeof el.type === 'function') {
      const key = `${path}|${el.type.name || 'fn'}`
      let inst = instances.get(key)
      if (!inst) { inst = { hooks: [], index: 0 }; instances.set(key, inst) }
      const prev = currentInstance
      currentInstance = inst
      inst.index = 0
      let out
      try { out = el.type(el.props || {}) } finally { currentInstance = prev }
      return renderEl(out, `${key}>`)
    }
    const children = Array.isArray(el.children) && el.children.length > 0
      ? el.children
      : (el.props && el.props.children !== undefined ? [el.props.children] : [])
    return { type: el.type, props: el.props || {}, children: children.map((c, i) => renderEl(c, `${path}/${i}`)) }
  }

  function requestRender() {
    if (phase !== 'idle') { dirty = true; return }
    let guard = 0
    do {
      dirty = false
      effectQueue = []
      phase = 'render'
      tree = renderEl(React.createElement(rootComp, rootProps), 'root')
      phase = 'effects'
      for (const fn of effectQueue) fn()
      phase = 'idle'
      guard += 1
      if (guard > 25) throw new Error('渲染循环超出上限')
    } while (dirty)
  }

  const prevFetch = globalThis.fetch
  const prevDoc = globalThis.document
  globalThis.document = { baseURI: 'http://127.0.0.1/' }
  globalThis.fetch = async (url, init) => {
    const res = await fetchHandler(String(url), init || {})
    return {
      ok: (res.status ?? 200) >= 200 && (res.status ?? 200) < 300,
      status: res.status ?? 200,
      json: async () => res.body
    }
  }

  let captured
  const window = { innerWidth: 1280, innerHeight: 720, __ModuleLoader__: { load: (m) => { captured = m } } }
  new Function('window', readFileSync(CLIENT, 'utf8'))(window)
  const mod = captured.factory((name) => {
    if (name === 'react') return React
    if (name === 'react-dom') return { createPortal: (n) => n }
    throw new Error(`unexpected ${name}`)
  })

  const regs = []
  const disposers = []
  mod.apply({
    effect: (fn) => { const d = fn(); if (typeof d === 'function') disposers.push(d) },
    get: () => undefined,
    inject: (_deps, cb) => cb({ layout: { panelInfo: { getSnapshot: () => ({ activePanelId: null }) }, selectPanel() {} } }),
    slots: {
      register: (opts, comp) => { const off = () => {}; regs.push({ opts, comp }); return off },
      inject: (_n, cb) => { const d = cb(); return () => { if (typeof d === 'function') d() } }
    }
  })

  const panel = regs.find((r) => r.opts.name === 'main')
  rootComp = panel.comp
  rootProps = { useWorkspaces: () => undefined, ...rootPropsOverride }
  requestRender()

  return {
    getTree: () => tree,
    dispose: () => {
      for (const d of disposers.reverse()) d()
      globalThis.fetch = prevFetch
      globalThis.document = prevDoc
    }
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

test('3.1.0 写通道 UI：显示 overlay 标记/备注，支持移列、保存备注、6秒撤销条与拖拽、409冲突提示', async () => {
  const requests = []
  let serverBoard = {
    schemaVersion: 1,
    rev: 2,
    items: [
      { id: 'STAGE-1', kind: 'stage', title: '需求', anchor: { doc: 'docs/01.md', line: 10 }, derived: { status: 'partial', lane: 'todo' } },
      {
        id: 'FE-01',
        kind: 'wbs',
        title: '可写看板卡片',
        anchor: { doc: 'docs/31.md', line: 5 },
        derived: { status: 'missing', lane: 'todo', stage: 'STAGE-1' },
        overlay: { lane: 'decision', note: '初始备注' }
      }
    ],
    groups: []
  }
  let forceConflict = false

  const app = createInteractivePanel(async (url, init) => {
    requests.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null })
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '测试项目', root: 'E:/p1', available: true }] } }
    }
    if (url.includes('/project-board/board')) {
      return { status: 200, body: { ok: true, board: serverBoard } }
    }
    if (forceConflict) {
      return { status: 409, body: { ok: false, code: 'conflict', message: '看板已被更新（当前 rev 9）' } }
    }
    if (url.includes('/project-board/move')) {
      const body = JSON.parse(init.body)
      serverBoard = {
        ...serverBoard,
        rev: 3,
        items: serverBoard.items.map((it) => (it.id === body.id ? { ...it, overlay: { ...(it.overlay || {}), lane: body.lane } } : it))
      }
      return { status: 200, body: { ok: true, rev: 3, board: serverBoard } }
    }
    if (url.includes('/project-board/patch')) {
      const body = JSON.parse(init.body)
      serverBoard = {
        ...serverBoard,
        rev: 4,
        items: serverBoard.items.map((it) => (it.id === body.id ? { ...it, overlay: { ...(it.overlay || {}), note: body.note } } : it))
      }
      return { status: 200, body: { ok: true, rev: 4, board: serverBoard } }
    }
    if (url.includes('/project-board/undo')) {
      serverBoard = {
        ...serverBoard,
        rev: 5,
        items: serverBoard.items.map((it) => (it.id === 'FE-01' ? { ...it, overlay: { lane: 'decision', note: '初始备注' } } : it))
      }
      return { status: 200, body: { ok: true, rev: 5, board: serverBoard } }
    }
    return { status: 404, body: { ok: false } }
  })

  try {
    await flush()
    await flush()

    // 1) 初始渲染显示「已调整」徽标与「备注：初始备注」
    const initialText = texts(app.getTree()).join(' ')
    assert.match(initialText, /已调整/)
    assert.match(initialText, /备注：初始备注/)
    assert.match(initialText, /同步文档/)

    // 2) 点击「调整」展开操作区，点击「阻塞」触发 /project-board/move
    const editBtn = elementsByClass(app.getTree(), 'pbp-cbtn')[0]
    assert.ok(editBtn)
    editBtn.props.onClick()
    const blockBtn = collect(app.getTree(), (el) => el.props && el.props['data-move-to'] === 'blocked')[0]
    assert.ok(blockBtn)
    blockBtn.props.onClick()
    await flush()

    const moveReq = requests.find((r) => r.url.includes('/project-board/move'))
    assert.ok(moveReq)
    assert.equal(moveReq.body.lane, 'blocked')
    assert.equal(moveReq.body.ifRev, 2)
    assert.match(texts(app.getTree()).join(' '), /已将 FE-01 移至「阻塞」/)

    // 3) 点击「撤销」触发 /project-board/undo
    const undoBanner = elementsByClass(app.getTree(), 'pbp-undo')[0]
    assert.ok(undoBanner)
    const undoBtn = findByText(undoBanner, '撤销')
    assert.ok(undoBtn)
    undoBtn.props.onClick()
    await flush()
    const undoReq = requests.find((r) => r.url.includes('/project-board/undo'))
    assert.ok(undoReq)
    assert.equal(undoReq.body.targetRev, 3)
    assert.equal(undoReq.body.ifRev, 3)
    assert.match(texts(app.getTree()).join(' '), /已撤销刚才的看板调整/)

    // 4) 原生拖拽到 todo 列触发 move
    const card = elementsByClass(app.getTree(), 'pbp-card')[0]
    card.props.onDragStart({ dataTransfer: { setData() {} } })
    const cells = elementsByClass(app.getTree(), 'pbp-cell')
    cells[0].props.onDrop({ preventDefault() {} })
    await flush()
    const dragMoves = requests.filter((r) => r.url.includes('/project-board/move'))
    assert.equal(dragMoves.length, 2)
    assert.equal(dragMoves[1].body.lane, 'todo')

    // 5) 409 conflict 显示错误与「加载最新看板」按钮
    forceConflict = true
    elementsByClass(app.getTree(), 'pbp-cbtn')[0].props.onClick()
    collect(app.getTree(), (el) => el.props && el.props['data-move-to'] === 'decision')[0].props.onClick()
    await flush()
    const alertText = texts(app.getTree()).join(' ')
    assert.match(alertText, /看板已被更新/)
    assert.match(alertText, /加载最新看板/)
  } finally {
    app.dispose()
  }
})

test('3.1.0 深度优化 UI：Drift 提示与同步复用、未归类行常驻与已完成行动项抽屉、搜索与解绑按钮', async () => {
  const requests = []
  let boardGetCount = 0
  let currentBoard = null
  let synced = false
  const refreshedDiagnostics = {
    docs: { discovered: 3, registered: 2 },
    mapping: { present: true, keys: [], zeroHitKeys: [], invalidTargetKeys: [], mapped: 3, unmapped: 1, total: 4 },
    skippedTables: [],
    warnings: []
  }
  const serverBoard = {
    schemaVersion: 1,
    rev: 1,
    items: [
      { id: 'STAGE-1', kind: 'stage', title: '需求', anchor: { doc: 'docs/01.md', line: 10 }, derived: { status: 'partial', lane: 'todo' } },
      { id: 'FE-01', kind: 'wbs', title: '待办卡', anchor: { doc: 'docs/31.md', line: 5 }, derived: { status: 'missing', lane: 'todo', stage: 'STAGE-1' } },
      { id: 'FE-02', kind: 'wbs', title: '已完成卡', anchor: { doc: 'docs/31.md', line: 6 }, derived: { status: 'done', lane: 'done', stage: 'STAGE-1' } },
      { id: 'ORPHAN-1', kind: 'wbs', title: '无阶段卡', anchor: { doc: 'docs/31.md', line: 7 }, derived: { status: 'missing', lane: 'todo' } }
    ],
    groups: []
  }

  const app = createInteractivePanel(async (url, init) => {
    requests.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null })
    if (url.includes('/project-board/projects')) {
      return {
        status: 200,
        body: { ok: true, projects: [{ id: 'p1', name: '可解绑项目', root: 'E:/p1', available: true, removable: true }] }
      }
    }
    if (url.includes('/project-board/board')) {
      boardGetCount += 1
      return {
        status: 200,
        body: {
          ok: true,
          board: currentBoard ?? serverBoard,
          ...(synced ? { diagnostics: refreshedDiagnostics } : {}),
          drift: { checked: true, hasDrift: !synced }
        }
      }
    }
    if (url.includes('/project-board/import')) {
      synced = true
      currentBoard = { ...serverBoard, rev: 2 }
      return { status: 200, body: { ok: true, rev: 2, noop: false, items: 4, board: currentBoard } }
    }
    if (url.includes('/project-board/unbind')) {
      return { status: 200, body: { ok: true, removed: 'p1' } }
    }
    return { status: 404, body: { ok: false } }
  })

  try {
    await flush()
    await flush()

    // 1) 默认显示 drift 提醒；已完成行动项未展开前不可见；未归类非完成项 DEC-039 起直接在矩阵行可见
    const baseText = texts(app.getTree()).join(' ')
    assert.match(baseText, /检测到文档目录已有新改动/)
    assert.equal(baseText.includes('已完成卡'), false)
    assert.match(baseText, /无阶段卡/, '未归类 / 待归属行必须默认可见，不能只藏在抽屉')
    const defaultUnassignedRow = elementsByClass(app.getTree(), 'pbp-row')
      .filter((el) => el.props['data-unassigned'] === 'true')
    assert.equal(defaultUnassignedRow.length, 1, '默认恰好一行未归类 / 待归属')
    assert.equal(elementsByClass(app.getTree(), 'pbp-card')
      .filter((el) => el.props['data-card-id'] === 'ORPHAN-1').length, 1, '未归类卡片默认只渲染一次')

    // 2) 点击「立即同步文档」复用 import 返回的 board；import 不带 diagnostics 时触发一次 GET /board 刷新诊断
    const beforeGets = boardGetCount
    const syncBtn = findByText(elementsByClass(app.getTree(), 'pbp-drift')[0], '立即同步文档')
    syncBtn.props.onClick()
    await flush()
    await flush()
    await flush()
    assert.equal(boardGetCount, beforeGets + 1, 'import 不带 diagnostics 时应恰好补一次 GET /board 刷新诊断')
    assert.equal(elementsByClass(app.getTree(), 'pbp-drift').length, 0, '同步后应消除 drift 提醒')
    assert.match(texts(app.getTree()).join(' '), /rev 2/)
    const recoveredDiag = elementsByClass(app.getTree(), 'pbp-diag')
    assert.equal(recoveredDiag.length, 1, '补拉 /board 后映射诊断面板应恢复')
    assert.equal(recoveredDiag[0].props['data-diagnostics'], 'present', '诊断不能只清空不恢复')
    assert.match(texts(recoveredDiag[0]).join(' '), /映射覆盖：已归类 3\/4 · 未归类 1/)

    // 3) 打开「已完成行动项 (1)」抽屉可见已完成行动卡；未归类卡已在未归类行，旧的平铺未映射抽屉入口必须消失
    const doneChip = collect(app.getTree(), (el) => el.props?.className === 'pbp-chip' && texts(el).join('').includes('已完成行动项'))[0]
    assert.ok(doneChip, '工具栏必须有“已完成行动项 (N)”芯片，与节点完成分开')
    doneChip.props.onClick()
    const doneDrawer = collect(app.getTree(), (el) => el.props?.['data-drawer'] === 'done')[0]
    assert.ok(doneDrawer, '点击后应展开已完成行动项抽屉')
    assert.match(texts(doneDrawer).join(' '), /已完成卡/)
    assert.match(texts(doneDrawer).join(' '), /已完成行动项 · 1/)
    assert.equal(collect(app.getTree(), (el) => el.props?.['data-drawer'] === 'unmapped').length, 0,
      '不得再保留旧的平铺未映射抽屉，否则同卡会出现两处')
    assert.equal(collect(app.getTree(), (el) => el.props?.className === 'pbp-chip' && texts(el).join('').includes('未映射')).length, 0,
      '旧“未映射 (N)”入口改为常驻矩阵行后应移除')
    const drawerText = texts(app.getTree()).join(' ')
    assert.match(drawerText, /无阶段卡/, '未归类行与已完成抽屉同时打开时两张卡都可见')
    assert.equal(elementsByClass(app.getTree(), 'pbp-card')
      .filter((el) => el.props['data-card-id'] === 'ORPHAN-1').length, 1, '未归类卡在全树中只能出现一次')
    assert.equal(elementsByClass(app.getTree(), 'pbp-card')
      .filter((el) => el.props['data-card-id'] === 'FE-02').length, 1, '已完成卡只在已完成行动项抽屉出现一次')

    // 4) 搜索过滤命中关键字
    const searchInput = elementsByClass(app.getTree(), 'pbp-search')[0]
    searchInput.props.onChange({ target: { value: '不存在的词' } })
    assert.equal(texts(app.getTree()).join(' ').includes('待办卡'), false)

    // 5) 下拉菜单里的「移除」按钮调用 /project-board/unbind
    elementsByClass(app.getTree(), 'pbp-pbtn')[0].props.onClick()
    const unbindBtn = elementsByClass(app.getTree(), 'pbp-munbind')[0]
    assert.ok(unbindBtn)
    unbindBtn.props.onClick({ stopPropagation() {} })
    await flush()
    assert.ok(requests.some((r) => r.url.includes('/project-board/unbind') && r.body.project === 'p1'))
  } finally {
    app.dispose()
  }
})

test('导入补诊断：不可用项目空态导入返回 board 但缺 diagnostics 时，补一次 GET /board 并恢复诊断与看板', async () => {
  const requests = []
  let boardGetCount = 0
  let available = false
  let imported = false
  const importedBoard = {
    schemaVersion: 1,
    rev: 3,
    items: [
      { id: 'STAGE-1', kind: 'stage', title: '需求', anchor: { doc: 'docs/01.md', line: 10 }, derived: { status: 'partial', lane: 'todo' } },
      { id: 'FE-01', kind: 'wbs', title: '导入后出现的卡', anchor: { doc: 'docs/31.md', line: 5 }, derived: { status: 'missing', lane: 'todo', stage: 'STAGE-1' } }
    ],
    groups: []
  }
  const diagnostics = {
    docs: { discovered: 2, registered: 1 },
    mapping: { present: true, keys: [], zeroHitKeys: [], invalidTargetKeys: [], mapped: 1, unmapped: 1, total: 2 },
    skippedTables: [],
    warnings: []
  }
  const app = createInteractivePanel(async (url, init) => {
    requests.push({ url: String(url), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null })
    if (url.includes('/project-board/projects')) {
      return {
        status: 200,
        body: { ok: true, projects: [{ id: 'p1', name: '待导入项目', root: 'E:/p1', available, removable: true }] }
      }
    }
    if (url.includes('/project-board/board')) {
      boardGetCount += 1
      return { status: 200, body: { ok: true, board: importedBoard, diagnostics } }
    }
    if (url.includes('/project-board/import')) {
      imported = true
      available = true
      // 导入接口只回 board，不带顶层 diagnostics。
      return { status: 200, body: { ok: true, rev: 3, noop: false, items: 2, board: importedBoard } }
    }
    return { status: 404, body: { ok: false } }
  })

  try {
    await flush()
    await flush()
    assert.equal(boardGetCount, 0, '不可用项目初始不应发 /board')
    const importBtn = elementsByClass(app.getTree(), 'pbp-btn').find((el) => texts(el).join(' ').includes('导入看板数据'))
    assert.ok(importBtn, '不可用项目空态必须提供“导入看板数据”按钮')
    importBtn.props.onClick()
    await flush()
    await flush()
    await flush()
    assert.equal(imported, true, '应发出 /project-board/import 请求')
    assert.equal(boardGetCount, 1, '导入返回 board 但无 diagnostics 时必须恰好补一次 GET /board')
    const text = texts(app.getTree()).join(' ')
    assert.match(text, /导入后出现的卡/, '导入成功后应展示看板，不能停在“读取中…”')
    assert.equal(text.includes('读取中…'), false, '导入成功后 loading 必须结束')
    const diagPanel = elementsByClass(app.getTree(), 'pbp-diag')
    assert.equal(diagPanel.length, 1, '补拉 /board 后映射诊断面板应恢复')
    assert.equal(diagPanel[0].props['data-diagnostics'], 'present', '诊断不能只清空不恢复')
    assert.match(texts(diagPanel[0]).join(' '), /映射覆盖：已归类 1\/2 · 未归类 1/)
  } finally {
    app.dispose()
  }
})

test('3.1.0 绑定草稿：未填 docs 时不带 docs 字段，显式填写才带', async () => {
  const requests = []
  const serverBoard = { schemaVersion: 1, rev: 1, items: [], groups: [] }
  const app = createInteractivePanel(async (url, init) => {
    requests.push({ url, body: init.body ? JSON.parse(init.body) : null })
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '已有项目', root: 'E:/p1', available: true }] } }
    }
    if (url.includes('/project-board/board')) return { status: 200, body: { ok: true, board: serverBoard } }
    if (url.includes('/project-board/validate') || url.includes('/project-board/bind')) {
      return {
        status: 200,
        body: {
          ok: true,
          explicitDocs: false,
          project: { id: 'proj', name: '新项目', root: 'E:/proj', docs: 'E:/proj/specs', board: 'E:/proj/out/board.json' },
          preview: { items: 0, roles: [] }
        }
      }
    }
    if (url.includes('/project-board/import')) return { status: 200, body: { ok: true, rev: 1, items: 0, board: serverBoard } }
    return { status: 404, body: { ok: false } }
  })

  const openModal = () => {
    const opener = findByText(app.getTree(), '绑定项目…')
    assert.ok(opener, '面板里必须有绑定入口')
    opener.props.onClick()
  }
  const fill = (label, value) => {
    const input = collect(app.getTree(), (el) => el.props && el.props['aria-label'] === label)[0]
    assert.ok(input, `找不到输入框：${label}`)
    input.props.onChange({ target: { value } })
  }
  const submit = async () => {
    const button = collect(app.getTree(), (el) => typeof el.props?.onClick === 'function' && texts(el).join('').includes('绑定并导入'))[0]
    assert.ok(button, '弹窗里必须有绑定按钮')
    button.props.onClick()
    await flush()
  }

  try {
    await flush()
    await flush()

    // 1) 用户没填 docs：草稿不伪造 'docs'，请求体不带 docs 字段（服务端读 manifest）
    openModal()
    const emptyDocs = collect(app.getTree(), (el) => el.props && el.props['aria-label'] === '文档目录')[0]
    assert.ok(emptyDocs)
    assert.equal(emptyDocs.props.value, '', 'docs 输入框默认必须为空，不能把默认值当用户输入')
    fill('项目根目录', 'E:/proj')
    await submit()
    const implicitValidate = requests.filter((r) => r.url.includes('/project-board/validate')).at(-1)
    const implicitBind = requests.filter((r) => r.url.includes('/project-board/bind')).at(-1)
    assert.ok(implicitValidate && implicitBind)
    assert.equal(Object.prototype.hasOwnProperty.call(implicitValidate.body, 'docs'), false)
    assert.equal(Object.prototype.hasOwnProperty.call(implicitBind.body, 'docs'), false)
    assert.equal(implicitBind.body.scaffold, true, '默认勾选必须真实传到服务端')
    const implicitImport = requests.filter((r) => r.url.includes('/project-board/import')).at(-1)
    assert.equal(implicitImport.body.ifRev, 0, '绑定后的首次导入必须携带 ifRev:0（响应未给 boardRev 时）')

    // 2) 用户显式填 docs：请求体必须带上，服务端才能按“显式 > manifest”处理
    openModal()
    fill('文档目录', 'elsewhere')
    await submit()
    const explicitValidate = requests.filter((r) => r.url.includes('/project-board/validate')).at(-1)
    assert.equal(explicitValidate.body.docs, 'elsewhere')

    // 3) 取消勾选自动铺底：必须把 scaffold:false 发送给 validate 与 bind
    openModal()
    const checkbox = collect(app.getTree(), (el) => el.props && el.props.type === 'checkbox')[0]
    assert.ok(checkbox)
    checkbox.props.onChange({ target: { type: 'checkbox', checked: false } })
    await submit()
    const noScaffoldValidate = requests.filter((r) => r.url.includes('/project-board/validate')).at(-1)
    const noScaffoldBind = requests.filter((r) => r.url.includes('/project-board/bind')).at(-1)
    assert.equal(noScaffoldValidate.body.scaffold, false)
    assert.equal(noScaffoldBind.body.scaffold, false)
  } finally {
    app.dispose()
  }
})

test('3.1.0 看板提示条：/board 的 notices 渲染一行并可关闭', async () => {
  const serverBoard = { schemaVersion: 1, rev: 1, items: [], groups: [] }
  const app = createInteractivePanel(async (url) => {
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '旧绑定项目', root: 'E:/p1', available: true }] } }
    }
    if (url.includes('/project-board/board')) {
      return {
        status: 200,
        body: {
          ok: true,
          board: serverBoard,
          notices: [{ id: 'p1', code: 'docs_binding_default', message: '旧绑定的 docs 已按清单调整' }]
        }
      }
    }
    return { status: 404, body: { ok: false } }
  })

  try {
    await flush()
    await flush()
    const row = elementsByClass(app.getTree(), 'pbp-notice')[0]
    assert.ok(row, '有 notices 时必须渲染提示行')
    assert.match(texts(row).join(' '), /提示：/)
    assert.match(texts(row).join(' '), /旧绑定的 docs 已按清单调整/)
    const close = findByText(row, '关闭')
    assert.ok(close, '提示行必须可关闭')
    close.props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-notice').length, 0, '关闭后不得再显示')
  } finally {
    app.dispose()
  }
})

test('3.1.0 不可用项目用 /projects notices 兜底，切项目不串旧提示', async () => {
  const requests = []
  const serverBoard = { schemaVersion: 1, rev: 1, items: [], groups: [] }
  const app = createInteractivePanel(async (url) => {
    requests.push(String(url))
    if (url.includes('/project-board/projects')) {
      return {
        status: 200,
        body: {
          ok: true,
          projects: [
            { id: 'a', name: '甲项目', root: 'E:/a', available: true },
            { id: 'b', name: '乙项目', root: 'E:/b', available: false, code: 'manifest_invalid', message: '项目清单损坏' }
          ],
          notices: [{ id: 'b', code: 'manifest_invalid', message: '乙项目清单损坏，已回退默认路径' }]
        }
      }
    }
    if (url.includes('/project-board/board')) {
      return {
        status: 200,
        body: {
          ok: true,
          board: serverBoard,
          notices: [{ id: 'a', code: 'docs_binding_default', message: '甲项目旧绑定已按清单调整' }]
        }
      }
    }
    return { status: 404, body: { ok: false } }
  })

  try {
    await flush()
    await flush()
    // 1) 可用项目：显示 /board 的提示
    const firstRow = elementsByClass(app.getTree(), 'pbp-notice')[0]
    assert.ok(firstRow)
    assert.match(texts(firstRow).join(' '), /甲项目旧绑定已按清单调整/)

    // 2) 切到不可用项目：不发 /board，用 /projects 的 notices 兜底，且旧提示必须清空
    elementsByClass(app.getTree(), 'pbp-pbtn')[0].props.onClick()
    const target = collect(app.getTree(), (el) => el.props?.className === 'pbp-mitem')
      .find((el) => texts(el).join(' ').includes('乙项目'))
    assert.ok(target, '项目下拉里必须能找到乙项目')
    target.props.onClick()
    await flush()

    const switchedRow = elementsByClass(app.getTree(), 'pbp-notice')[0]
    assert.ok(switchedRow, '不可用项目也要显示 /projects 的解析提示')
    assert.match(texts(switchedRow).join(' '), /乙项目清单损坏/)
    assert.equal(texts(switchedRow).join(' ').includes('甲项目旧绑定'), false, '切项目后不得残留上一个项目的提示')
    assert.equal(requests.some((u) => u.includes('/project-board/board') && u.includes('project=b')), false, '不可用项目不应发 /board')
  } finally {
    app.dispose()
  }
})

/** 槽位计划夹具：plan[name] === 'throw' 时让该槽位注册抛错，用来验证槽位之间是否互相拖累。 */
function mountWithSlotPlan(mod, plan = {}) {
  const regs = []
  const ctx = {
    effect: (fn) => fn(),
    get: () => undefined,
    inject: (deps, cb) => {
      const scope = {
        layout: { panelInfo: { getSnapshot: () => ({ activePanelId: null }) }, selectPanel() {} }
      }
      if (Array.isArray(deps) && deps.includes('uiWorkspace')) scope.uiWorkspace = undefined
      cb(scope)
    },
    slots: {
      register: (opts, comp) => {
        if (plan[opts.name] === 'throw') throw new Error(`slot not declared: ${opts.name}`)
        regs.push({ opts, comp })
        return () => {}
      },
      inject: (name, cb) => {
        // rc.2：槽位声明存在时才执行回调；此处模拟“已声明但 register 失败”，由调用方记录 SLOT_HEALTH。
        const dispose = typeof cb === 'function' ? cb() : undefined
        return () => { if (typeof dispose === 'function') dispose() }
      }
    }
  }
  mod.apply(ctx)
  return regs
}

test('槽位注册隔离：main 抛错不拖累侧栏与详情标签（D3 回归）', () => {
  const mod = loadClient(READY_STATE())
  const regs = mountWithSlotPlan(mod, { main: 'throw' })
  assert.ok(regs.find((r) => r.opts.name === 'sidebar.panellist'), 'main 失败时侧栏仍应注册')
  assert.ok(regs.find((r) => r.opts.name === 'plugins.detail.badge'), 'main 失败时详情标签仍应注册')
})

test('槽位注册隔离：sidebar.panellist 抛错不拖累 main 与详情标签（D3 回归）', () => {
  const mod = loadClient(READY_STATE())
  const regs = mountWithSlotPlan(mod, { 'sidebar.panellist': 'throw' })
  assert.ok(regs.find((r) => r.opts.name === 'main'), '侧栏失败时 main 仍应注册')
  assert.ok(regs.find((r) => r.opts.name === 'plugins.detail.badge'), '侧栏失败时详情标签仍应注册')
})

test('槽位未挂载时面板顶部显示告警，不再静默消失（3.4.1）', () => {
  const mod = loadClient(READY_STATE())
  const regs = mountWithSlotPlan(mod, { 'sidebar.panellist': 'throw' })
  const panel = regs.find((r) => r.opts.name === 'main')
  assert.ok(panel, 'main 槽位没有注册')
  const tree = panel.comp({ useWorkspaces: () => undefined })
  const out = texts(tree).join(' ')
  assert.match(out, /项目进度看板/)
  assert.match(out, /槽位未挂载：sidebar\.panellist/, '失败槽位必须显式出现在面板上')
  const alert = collect(tree, (el) => el.props?.className === 'pbp-drift' && typeof el.props?.title === 'string')[0]
  assert.ok(alert, '告警节点必须带 title')
  assert.match(alert.props.title, /sidebar\.panellist: slot not declared/, 'title 必须带失败原因，否则 message 是死数据')
})

test('槽位全部注册成功时不出现告警行（3.4.1 反向断言）', () => {
  const mod = loadClient(READY_STATE())
  const regs = mountWithSlotPlan(mod, {})
  const panel = regs.find((r) => r.opts.name === 'main')
  assert.ok(panel, 'main 槽位没有注册')
  const out = texts(panel.comp({ useWorkspaces: () => undefined })).join(' ')
  assert.equal(/槽位未挂载/.test(out), false, '全部成功时不得出现告警')
})

test('rc.2 多工作区：按主视图正在查看的 Session 推导 Workspace，不读取不存在的 activeWorkspaceId', async () => {
  const requests = []
  const board = {
    schemaVersion: 1,
    rev: 1,
    items: [{ id: 'STAGE-1', kind: 'stage', title: '阶段一', anchor: { doc: 'docs/01.md', line: 1, sha: 'x' }, derived: { status: 'missing', lane: 'todo' } }],
    groups: []
  }
  const app = createInteractivePanel(async (url) => {
    requests.push(String(url))
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, fallbackToWorkspace: true, projects: [], notices: [], errors: [] } }
    }
    if (url.includes('/project-board/board')) return { status: 200, body: { ok: true, board, notices: [] } }
    return { status: 404, body: { ok: false } }
  }, {
    useWorkspaces: (select) => select({
      items: [
        { workspaceId: 'w1', path: 'E:/ws1', sessionIds: ['s1'] },
        { workspaceId: 'w2', path: 'E:/ws2', sessionIds: ['s2'] }
      ],
      state: 'idle', phase: 'ready'
    }),
    useSessions: (select) => select({
      byId: {
        s1: { id: 's1', retainedBy: { mainView: 0 } },
        s2: { id: 's2', retainedBy: { mainView: 1 } }
      }
    })
  })
  try {
    await flush()
    await flush()
    const boardRequest = requests.find((url) => url.includes('/project-board/board'))
    assert.ok(boardRequest, '多工作区下应能回退读取当前查看的 workspace')
    assert.equal(new URL(boardRequest, 'http://127.0.0.1/').searchParams.get('root'), 'E:/ws2')
    assert.match(texts(app.getTree()).join(' '), /E:\/ws2/)
  } finally {
    app.dispose()
  }
})

test('rc.2 竞态：切换项目后迟到的 import 响应不得覆盖新项目名称、rev 或卡片；导入携带 ifRev', async () => {
  let resolveImport
  const pendingImport = new Promise((resolve) => { resolveImport = resolve })
  const stage = { id: 'STAGE-1', kind: 'stage', title: '阶段一', anchor: { doc: 'docs/01.md', line: 1, sha: 's' }, derived: { status: 'missing', lane: 'todo' } }
  const boardA = {
    schemaVersion: 1, rev: 1,
    items: [stage, { id: 'A-1', kind: 'wbs', title: '甲项目卡片', anchor: { doc: 'docs/31.md', line: 3, sha: 'a' }, derived: { status: 'missing', lane: 'todo', stage: 'STAGE-1' } }],
    groups: []
  }
  const boardB = {
    schemaVersion: 1, rev: 7,
    items: [stage, { id: 'B-1', kind: 'wbs', title: '乙项目卡片', anchor: { doc: 'docs/31.md', line: 3, sha: 'b' }, derived: { status: 'missing', lane: 'todo', stage: 'STAGE-1' } }],
    groups: []
  }
  const requests = []
  const app = createInteractivePanel(async (url, init) => {
    requests.push({ url: String(url), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null })
    if (url.includes('/project-board/projects')) {
      return {
        status: 200,
        body: {
          ok: true,
          projects: [
            { id: 'a', name: '甲项目', root: 'E:/a', available: true },
            { id: 'b', name: '乙项目', root: 'E:/b', available: true }
          ],
          notices: [], errors: []
        }
      }
    }
    if (url.includes('/project-board/board')) {
      return { status: 200, body: { ok: true, board: url.includes('project=b') ? boardB : boardA, notices: [] } }
    }
    if (url.includes('/project-board/import')) return pendingImport
    return { status: 404, body: { ok: false } }
  })
  try {
    await flush()
    await flush()
    assert.match(texts(app.getTree()).join(' '), /甲项目卡片/)
    const syncButton = findByText(app.getTree(), '同步文档')
    assert.ok(syncButton, '同步文档按钮必须存在')
    syncButton.props.onClick()
    await flush()
    const importRequest = requests.find((request) => request.url.includes('/project-board/import'))
    assert.ok(importRequest, '应发出 import 请求')
    assert.equal(importRequest.body.ifRev, 1, '导入必须携带当前 board.rev')

    elementsByClass(app.getTree(), 'pbp-pbtn')[0].props.onClick()
    const target = collect(app.getTree(), (el) => el.props?.className === 'pbp-mitem')
      .find((el) => texts(el).join(' ').includes('乙项目'))
    assert.ok(target)
    target.props.onClick()
    await flush()
    await flush()
    assert.match(texts(app.getTree()).join(' '), /乙项目卡片/)
    assert.match(texts(app.getTree()).join(' '), /rev 7/)

    resolveImport({ status: 200, body: { ok: true, rev: 2, noop: false, items: 2, board: { ...boardA, rev: 2 } } })
    await flush()
    const finalText = texts(app.getTree()).join(' ')
    assert.match(finalText, /乙项目卡片/, '当前项目仍应是乙项目')
    assert.match(finalText, /rev 7/, '迟到响应不得把 rev 改成旧项目的 2')
    assert.equal(finalText.includes('甲项目卡片'), false, '甲项目的卡片不得渗入乙项目面板')
  } finally {
    app.dispose()
  }
})

/* -------------------------------------------------------------------------- *
 * DEC-039 P0：未归类 / 待归属行、只读映射诊断、overlay 写通道与最小语义纠偏
 * -------------------------------------------------------------------------- */

test('DEC-039 未归类行：每列计数与卡片可见、卡片全树唯一、节点行保留、已完成项不混入', () => {
  const board = {
    rev: 42,
    items: [
      ...SCAFFOLD_NODES.map(nodeItem),
      cardItem('T-01', '待开始未归类卡', '', 'todo'),
      cardItem('T-02', '进行中未归类卡', '', 'doing'),
      cardItem('T-03', '待验收已归类卡', 'STAGE-3', 'verify'),
      cardItem('T-04', '阻塞未归类卡', '', 'blocked'),
      cardItem('T-05', '搁置未归类卡', '', 'hold'),
      cardItem('T-06', '裁决未归类卡', '', 'decision'),
      cardItem('T-07', '进行中已归类卡', 'STAGE-1', 'doing'),
      cardItem('T-08', '已完成未归类卡', '', 'done')
    ],
    groups: []
  }
  const tree = mount(loadClient(READY_STATE({ board })), {})({})
  const rows = rowInfos(tree)
  const nodeRows = rows.filter((row) => !row.unassigned)
  const unassignedRows = rows.filter((row) => row.unassigned)
  assert.equal(nodeRows.length, 8, '8 个节点行（6 阶段 + 2 门禁）必须保留')
  assert.equal(unassignedRows.length, 1, '未归类 / 待归属行恰好一行')
  assert.equal(rows.at(-1).unassigned, true, '未归类行位于所有节点行之后')
  const unRow = unassignedRows[0]
  assert.equal(unRow.title, '未归类 / 待归属')
  // DEC-042 五列 = todo / doing / verify / blocked(+hold) / decision；未完成未归类项共 5 张。
  assert.deepEqual(
    elementsByClass(unRow.row, 'pbp-ccount').map((el) => texts(el).join('')),
    ['待开始 1', '进行中 1', '待验收 0', '阻塞 2', '待裁决 1'],
    '未归类行必须显示五列计数（doing 单列、verify 单列、hold 计入阻塞、裁决单列）'
  )
  assert.match(unRow.meta, /缺 stage 证据 · 未归类 5 张未完成卡$/)

  const cardIds = (root) => elementsByClass(root, 'pbp-card').map((el) => el.props['data-card-id'])
  const cellIds = (row) => elementsByClass(row, 'pbp-cell').map((cell) => cardIds(cell))
  assert.deepEqual(cardIds(unRow.row).sort(), ['T-01', 'T-02', 'T-04', 'T-05', 'T-06'],
    '未归类行内可见 5 张未完成未归类卡，已完成 T-08 不在其中')
  assert.deepEqual(cellIds(unRow.row),
    [['T-01'], ['T-02'], [], ['T-04', 'T-05'], ['T-06']],
    '未归类行五列各自落位：todo/doing/verify/blocked(+hold)/decision')
  const row03 = nodeRows.find((row) => row.no === '03')
  const row01 = nodeRows.find((row) => row.no === '01')
  assert.ok(row03 && row01)
  assert.deepEqual(cellIds(row03.row), [[], [], ['T-03'], [], []],
    'verify 已归类卡落在 STAGE-3 行的待验收列（第 3 格），不进未归类行')
  assert.deepEqual(cellIds(row01.row), [[], ['T-07'], [], [], []],
    'doing 已归类卡留在 STAGE-1 行的进行中列（第 2 格）')
  assert.equal(row03.meta, '部分就绪 · 1 张卡')
  assert.equal(row01.meta, '已完成 · 1 张卡', '节点状态与节点下挂的行动项卡片数分开')
  assert.equal(elementsByClass(unRow.row, 'pbp-card').every((el) => texts(el).join(' ').includes('证据：')), true,
    '每张卡都显示证据状态')

  // 全树每张未完成卡恰好出现一次（不丢、不重）
  const allIds = cardIds(tree)
  for (const id of ['T-01', 'T-02', 'T-03', 'T-04', 'T-05', 'T-06', 'T-07']) {
    assert.equal(allIds.filter((value) => value === id).length, 1, `${id} 必须在全树恰好出现一次`)
  }
  assert.equal(allIds.includes('T-08'), false, '未展开已完成行动项时 T-08 不出现')
  assert.equal(elementsByClass(tree, 'pbp-card').some((el) => /^STAGE-|^GATE-/.test(el.props['data-card-id'])), false,
    '节点卡只做行头，不渲染成可拖拽/调整的卡片')

  // 展开已完成行动项：T-08 只在抽屉出现一次，仍未混入未归类行
  const doneTree = mount(loadClient(READY_STATE({ board, showDone: true })), {})({})
  const doneDrawer = collect(doneTree, (el) => el.props?.['data-drawer'] === 'done')[0]
  assert.ok(doneDrawer, '已完成行动项抽屉应可展开')
  assert.deepEqual(cardIds(doneDrawer), ['T-08'])
  const doneUnRow = elementsByClass(doneTree, 'pbp-row').find((el) => el.props['data-unassigned'] === 'true')
  assert.ok(doneUnRow)
  assert.equal(cardIds(doneUnRow).includes('T-08'), false, '已完成未归类卡不得在未归类行重复出现')
  assert.equal(cardIds(doneTree).filter((value) => value === 'T-08').length, 1, '已完成卡全树恰好一次')
})

test('DEC-039 映射诊断：/board 顶层 diagnostics 显示覆盖率、零命中键、跳过表与告警；缺失/残缺时降级不崩', async () => {
  const baseItems = [
    { id: 'STAGE-1', kind: 'stage', title: '需求', anchor: { doc: 'docs/01.md', line: 10 }, derived: { status: 'done', lane: 'done' } },
    { id: 'ORPHAN-1', kind: 'wbs', title: '待归类行动卡', anchor: { doc: 'docs/31.md', line: 5 }, derived: { status: 'missing', lane: 'todo' } }
  ]
  const renderWithBody = async (extra) => {
    const app = createInteractivePanel(async (url) => {
      if (url.includes('/project-board/projects')) {
        return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '诊断项目', root: 'E:/p1', available: true }] } }
      }
      if (url.includes('/project-board/board')) {
        return { status: 200, body: { ok: true, board: { schemaVersion: 1, rev: 3, items: baseItems, groups: [] }, ...extra } }
      }
      return { status: 404, body: { ok: false } }
    })
    await flush()
    await flush()
    return app
  }

  const diagnostics = {
    docs: { discovered: 40, registered: 5 },
    mapping: {
      present: true,
      keys: [
        { key: 'A', target: 'STAGE-2', hits: 0, targetExists: true },
        { key: 'B', target: 'STAGE-2', hits: 0, targetExists: true },
        { key: 'X', target: 'STAGE-99', hits: 0, targetExists: false }
      ],
      zeroHitKeys: ['A', 'B', 'X'],
      invalidTargetKeys: ['X'],
      mapped: 0,
      unmapped: 92,
      total: 92
    },
    skippedTables: [{ table: '02_索引', reason: '非卡片表' }, '03_附录'],
    warnings: ['stageMap 所有键命中为 0', { code: 'mapping_zero_hit', message: '映射零命中' }]
  }
  const present = await renderWithBody({ diagnostics })
  try {
    const panel = elementsByClass(present.getTree(), 'pbp-diag')
    assert.equal(panel.length, 1, '映射诊断面板只渲染一处')
    assert.equal(panel[0].props['data-diagnostics'], 'present')
    const text = texts(panel[0]).join(' ')
    assert.match(text, /映射覆盖：已归类 0\/92 · 未归类 92/, '覆盖率必须显示“已归类 0/92、未归类 92”')
    assert.match(text, /文档登记：已登记 5\/40/, '文档覆盖必须显示已登记/发现数')
    assert.match(text, /A → STAGE-2（命中 0）/, '每个 stageMap 键都要显示目标与命中数')
    assert.match(text, /X → STAGE-99（命中 0，目标不存在）/)
    assert.match(text, /零命中键：A、B、X/, '零命中键必须显式列出，不能假装健康')
    assert.match(text, /目标不存在键：X/)
    assert.match(text, /跳过表 2 张：02_索引（非卡片表）；03_附录/)
    assert.match(text, /告警：stageMap 所有键命中为 0；映射零命中/)
    // 矩阵行仍按 items 计算：1 张未完成未归类卡
    const unRow = elementsByClass(present.getTree(), 'pbp-row').find((el) => el.props['data-unassigned'] === 'true')
    assert.ok(unRow)
    assert.match(texts(unRow).join(' '), /待归类行动卡/)
  } finally {
    present.dispose()
  }

  const missing = await renderWithBody({})
  try {
    const panel = elementsByClass(missing.getTree(), 'pbp-diag')
    assert.equal(panel.length, 1)
    assert.equal(panel[0].props['data-diagnostics'], 'missing')
    const text = texts(panel[0]).join(' ')
    assert.match(text, /未归类（未完成）：1/, 'diagnostics 缺失时仅显示由 items 计算的未归类数')
    assert.match(text, /映射诊断未提供/, '必须说明是降级展示')
    assert.equal(text.includes('已归类'), false, '缺失诊断时不得伪造覆盖率')
    assert.match(texts(missing.getTree()).join(' '), /待归类行动卡/, '降级不得影响矩阵与未归类行的正常渲染')
  } finally {
    missing.dispose()
  }

  // 诊断字段残缺/类型异常：不抛、不出现 [object Object]，映射计数缺失时回退到 items 口径
  const brokenBoard = { rev: 4, items: baseItems, groups: [] }
  const broken = loadClient(READY_STATE({
    board: brokenBoard,
    diagnostics: {
      docs: null,
      mapping: { present: true, keys: 'oops', zeroHitKeys: 7, invalidTargetKeys: null, mapped: 'NaN' },
      skippedTables: { bad: 1 },
      warnings: [null, 42, { message: '可读告警' }, { code: 'only_code' }]
    }
  }))
  const brokenTree = mount(broken, {})({})
  const brokenPanel = elementsByClass(brokenTree, 'pbp-diag')[0]
  assert.ok(brokenPanel)
  const brokenText = texts(brokenPanel).join(' ')
  assert.match(brokenText, /未归类（未完成）：1/, '映射计数缺失时回退 items 口径')
  assert.match(brokenText, /映射诊断缺少覆盖计数/)
  assert.match(brokenText, /告警：42；可读告警；only_code/)
  assert.equal(texts(brokenTree).join(' ').includes('[object Object]'), false)
})

test('DEC-039 未归类行写通道：调整/备注/拖拽/撤销只走原有 move/patch/undo（overlay + CAS），节点不可移列', async () => {
  const requests = []
  let rev = 1
  let lastBefore = null
  let serverBoard = {
    schemaVersion: 1,
    rev,
    items: [
      { id: 'STAGE-1', kind: 'stage', title: '需求', anchor: { doc: 'docs/01.md', line: 10 }, derived: { status: 'done', lane: 'done' } },
      { id: 'ORPHAN-A', kind: 'wbs', title: '未归类行动项A', anchor: { doc: 'docs/31.md', line: 5 }, derived: { status: 'missing', lane: 'todo' } },
      { id: 'ORPHAN-B', kind: 'wbs', title: '未归类行动项B', anchor: { doc: 'docs/31.md', line: 6 }, derived: { status: 'partial', lane: 'blocked' } }
    ],
    groups: []
  }
  const commit = (items) => {
    lastBefore = serverBoard
    rev += 1
    serverBoard = { ...serverBoard, rev, items }
    return { status: 200, body: { ok: true, rev, board: serverBoard } }
  }

  const app = createInteractivePanel(async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : null
    requests.push({ url: String(url), method: init.method || 'GET', body })
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '写通道项目', root: 'E:/p1', available: true }] } }
    }
    if (url.includes('/project-board/board')) {
      return {
        status: 200,
        body: {
          ok: true,
          board: serverBoard,
          diagnostics: {
            docs: { discovered: 40, registered: 5 },
            mapping: { present: true, keys: [{ key: 'A', target: 'STAGE-2', hits: 0, targetExists: true }], zeroHitKeys: ['A'], invalidTargetKeys: [], mapped: 0, unmapped: 2, total: 2 },
            skippedTables: [], warnings: []
          }
        }
      }
    }
    if (url.includes('/project-board/move')) {
      assert.equal(body.lane !== 'done' || body.id !== 'STAGE-1', true)
      return commit(serverBoard.items.map((it) => (
        it.id === body.id ? { ...it, overlay: { ...(it.overlay || {}), lane: body.lane } } : it
      )))
    }
    if (url.includes('/project-board/patch')) {
      return commit(serverBoard.items.map((it) => (
        it.id === body.id ? { ...it, overlay: { ...(it.overlay || {}), note: body.note } } : it
      )))
    }
    if (url.includes('/project-board/undo')) {
      rev += 1
      serverBoard = { ...(lastBefore || serverBoard), rev }
      return { status: 200, body: { ok: true, rev, board: serverBoard } }
    }
    return { status: 404, body: { ok: false } }
  })

  const cardById = (id) => elementsByClass(app.getTree(), 'pbp-card').find((el) => el.props['data-card-id'] === id)
  const unassignedRow = () => elementsByClass(app.getTree(), 'pbp-row').find((el) => el.props['data-unassigned'] === 'true')
  const counts = () => elementsByClass(unassignedRow(), 'pbp-ccount').map((el) => texts(el).join(''))

  try {
    await flush()
    await flush()
    // 0) 初始：诊断来自 /board 顶层；两张未归类卡分别在待开始/阻塞列；节点卡不是卡片
    assert.match(texts(elementsByClass(app.getTree(), 'pbp-diag')[0]).join(' '), /已归类 0\/2 · 未归类 2/)
    assert.deepEqual(counts(), ['待开始 1', '进行中 0', '待验收 0', '阻塞 1', '待裁决 0'])
    assert.ok(cardById('ORPHAN-A') && cardById('ORPHAN-B'))
    assert.equal(cardById('STAGE-1'), undefined, '节点卡只做行头，不能调整或拖拽移列')
    assert.equal(requests.some((r) => r.method !== 'GET'), false, '初始加载不得产生任何写请求')

    // 1) 未归类卡点“调整”→ 选“阻塞”：POST /project-board/move，带 ifRev，无其他写入
    elementsByClass(cardById('ORPHAN-A'), 'pbp-cbtn')[0].props.onClick()
    const moveBlocked = collect(cardById('ORPHAN-A'), (el) => el.props && el.props['data-move-to'] === 'blocked')[0]
    assert.ok(moveBlocked, '未归类卡必须有调整按钮与移列选项')
    moveBlocked.props.onClick()
    await flush()
    const moveReq = requests.filter((r) => r.url.includes('/project-board/move')).at(-1)
    assert.ok(moveReq)
    assert.equal(moveReq.method, 'POST')
    assert.equal(moveReq.body.id, 'ORPHAN-A')
    assert.equal(moveReq.body.kind, 'wbs')
    assert.equal(moveReq.body.anchorDoc, 'docs/31.md')
    assert.equal(moveReq.body.anchorLine, 5)
    assert.equal(moveReq.body.lane, 'blocked')
    assert.equal(moveReq.body.ifRev, 1, '首次调整必须带当前 rev 做 CAS')
    assert.equal(typeof moveReq.body.opId, 'string')
    assert.equal(requests.some((r) => r.url.includes('/project-board/import')), false, '调整不得触发导入/derived 重写')
    assert.deepEqual(counts(), ['待开始 0', '进行中 0', '待验收 0', '阻塞 2', '待裁决 0'], '移列后未归类行计数立即变化')
    assert.match(texts(cardById('ORPHAN-A')).join(' '), /人工：阻塞（文档：待开始）/, '人工覆盖必须写清“人工：X（文档：Y）”')
    assert.equal(elementsByClass(app.getTree(), 'pbp-card').filter((el) => el.props['data-card-id'] === 'ORPHAN-A').length, 1,
      '移列后卡片仍只出现一次')
    assert.match(texts(app.getTree()).join(' '), /已将 ORPHAN-A 移至「阻塞」/)

    // 2) 未归类卡保存备注：POST /project-board/patch，仅 note + CAS
    elementsByClass(cardById('ORPHAN-A'), 'pbp-cbtn')[0].props.onClick()
    const noteInput = collect(cardById('ORPHAN-A'), (el) => el.props && el.props['aria-label'] === '卡片 ORPHAN-A 备注')[0]
    assert.ok(noteInput, '未归类卡必须可编辑备注')
    noteInput.props.onChange({ target: { value: '现场备注' } })
    findByText(cardById('ORPHAN-A'), '保存备注').props.onClick()
    await flush()
    const patchReq = requests.filter((r) => r.url.includes('/project-board/patch')).at(-1)
    assert.ok(patchReq)
    assert.equal(patchReq.body.id, 'ORPHAN-A')
    assert.equal(patchReq.body.note, '现场备注')
    assert.equal(patchReq.body.ifRev, 2, '备注写入必须带最新 rev 做 CAS')
    assert.equal(Object.prototype.hasOwnProperty.call(patchReq.body, 'lane'), false, '备注写入不得夹带队列/derived 修改')
    assert.match(texts(cardById('ORPHAN-A')).join(' '), /备注：现场备注/)

    // 3) 原生拖拽：未归类卡 ORPHAN-B 从阻塞拖到未归类行待办列 → POST /project-board/move
    cardById('ORPHAN-B').props.onDragStart({ dataTransfer: { setData() {} } })
    elementsByClass(unassignedRow(), 'pbp-cell')[0].props.onDrop({ preventDefault() {} })
    await flush()
    const dragReq = requests.filter((r) => r.url.includes('/project-board/move')).at(-1)
    assert.equal(dragReq.body.id, 'ORPHAN-B')
    assert.equal(dragReq.body.lane, 'todo')
    assert.equal(dragReq.body.ifRev, 3)
    assert.deepEqual(counts(), ['待开始 1', '进行中 0', '待验收 0', '阻塞 1', '待裁决 0'])
    assert.match(texts(cardById('ORPHAN-B')).join(' '), /人工：待开始（文档：阻塞）/)

    // 4) 撤销：POST /project-board/undo（targetRev + ifRev），恢复计数
    const undoBtn = findByText(elementsByClass(app.getTree(), 'pbp-undo')[0], '撤销')
    assert.ok(undoBtn)
    undoBtn.props.onClick()
    await flush()
    const undoReq = requests.filter((r) => r.url.includes('/project-board/undo')).at(-1)
    assert.ok(undoReq)
    assert.equal(undoReq.body.targetRev, 4)
    assert.equal(undoReq.body.ifRev, 4)
    assert.deepEqual(counts(), ['待开始 0', '进行中 0', '待验收 0', '阻塞 2', '待裁决 0'], '撤销后未归类行计数恢复')
    assert.match(texts(app.getTree()).join(' '), /已撤销刚才的看板调整/)

    // 所有写请求只落在原有 move/patch/undo 通道，且都带 ifRev/opId；没有直接写 board/derived 的入口
    const writes = requests.filter((r) => r.method !== 'GET')
    assert.ok(writes.length >= 4)
    for (const write of writes) {
      assert.equal(
        write.url.includes('/project-board/move') || write.url.includes('/project-board/patch') || write.url.includes('/project-board/undo'),
        true,
        `未预期的写端点：${write.url}`
      )
      assert.equal(Number.isFinite(write.body.ifRev), true, '每个写请求都必须带 ifRev')
      assert.equal(typeof write.body.opId, 'string', '每个写请求都必须带幂等 opId')
    }
  } finally {
    app.dispose()
  }
})

test('DEC-039 语义纠偏：列头/图例不再称 doing/verify“可开工”，卡片显示证据与人工覆盖，节点/行动完成分开计数', () => {
  const board = {
    rev: 6,
    items: [
      ...SCAFFOLD_NODES.map(nodeItem),
      {
        id: 'T-01', kind: 'wbs', title: '待验收行动卡', anchor: { doc: 'docs/31.md', line: 5 },
        derived: { status: 'partial', lane: 'verify', stage: 'STAGE-3' }
      },
      {
        id: 'T-02', kind: 'wbs', title: '人工阻塞卡', anchor: { doc: 'docs/31.md', line: 6 },
        derived: { status: 'missing', lane: 'doing' }, overlay: { lane: 'blocked', note: '人工备注' }
      },
      {
        id: 'T-03', kind: 'wbs', title: '已完成行动卡', anchor: { doc: 'docs/31.md', line: 7 },
        derived: { status: 'done', lane: 'done', stage: 'STAGE-1' }
      }
    ],
    groups: []
  }
  const tree = mount(loadClient(READY_STATE({ board })), {})({})
  const out = texts(tree).join(' ')
  assert.equal(out.includes('可开工'), false, 'doing/verify 不得再被描述为“可开工”')
  assert.equal(out.includes('待办（含进行中）'), false, '旧的合并口径文案必须更新')

  const headers = elementsByClass(tree, 'pbp-ch').map((el) => texts(el).join(' '))
  assert.equal(headers.length, 6, '流程节点列 + 5 个工作列')
  assert.match(headers[0], /流程节点/)
  assert.match(headers[1], /待开始/, '第 1 个工作列是待开始')
  assert.match(headers[2], /进行中/, '第 2 个工作列是进行中（doing 单列）')
  assert.match(headers[3], /待验收/, '第 3 个工作列是待验收（verify 单列）')
  assert.match(headers[4], /阻塞/)
  assert.match(headers[5], /待裁决/)
  assert.equal(headers.some((text) => text.includes('合并列') || text.includes('待办 / 进行中 / 待验收')), false,
    '旧的合并三列列头必须消失')
  assert.equal(headers.slice(1).some((text) => text.includes('可开工')), false)

  const legend = elementsByClass(tree, 'pbp-lg').map((el) => texts(el).join(''))
  assert.equal(legend.length, 5, '图例必须覆盖五个开放列')
  assert.match(legend[0], /待开始（尚未开始）/)
  assert.match(legend[1], /进行中（正在推进）/)
  assert.match(legend[2], /待验收（等待验收）/)
  assert.match(legend[3], /阻塞（等条件）/)
  assert.match(legend[4], /待裁决（等人拍板）/)
  assert.equal(legend.some((text) => text.includes('合并列')), false, '图例不得再出现合并列口径')
  assert.equal(legend.some((text) => text.includes('可开工')), false)

  // 节点完成（STAGE-1/GATE-1/STAGE-2 = 3/8）与行动项完成（T-03 = 1）分开计数
  assert.equal(textOfClass(tree, 'pbp-donecounts'), '节点已完成 3/8 · 行动项已完成 1')
  const doneChip = collect(tree, (el) => el.props?.className === 'pbp-chip' && texts(el).join('').includes('已完成'))[0]
  assert.ok(doneChip)
  assert.match(texts(doneChip).join(''), /已完成行动项 \(1\)/, '已完成芯片只数行动项，不混入节点完成数')

  const cardById = (id) => elementsByClass(tree, 'pbp-card').find((el) => el.props['data-card-id'] === id)
  const verifyCard = cardById('T-01')
  assert.ok(verifyCard)
  const verifyText = texts(verifyCard).join(' ')
  assert.match(verifyText, /证据：部分就绪/, '卡片必须显示派生证据状态')
  assert.match(verifyText, /原始队列：待验收/, '卡片必须显示原始队列（verify 不得被吞成普通待办）')

  const manualCard = cardById('T-02')
  assert.ok(manualCard)
  const manualText = texts(manualCard).join(' ')
  assert.match(manualText, /证据：缺失/)
  assert.match(manualText, /人工：阻塞（文档：进行中）/, '人工覆盖必须写清“人工：X（文档：Y）”')
  assert.match(manualText, /已调整/)
  assert.match(manualText, /备注：人工备注/)

  // 落位：verify 卡在 STAGE-3 行的待验收列（第 3 格）；人工阻塞的未归类卡在未归类行阻塞列（第 4 格）
  const rows = elementsByClass(tree, 'pbp-row')
  const row03 = rows.find((el) => texts(elementsByClass(el, 'pbp-no')[0]).join('') === '03')
  assert.ok(row03)
  const row03Cells = elementsByClass(row03, 'pbp-cell')
  assert.equal(row03Cells.length, 5, '每个节点行必须渲染 5 个开放列单元格')
  assert.ok(elementsByClass(row03Cells[2], 'pbp-card')
    .some((el) => el.props['data-card-id'] === 'T-01'), 'verify 卡必须落在第 3 格待验收列')
  const unRow = rows.find((el) => el.props['data-unassigned'] === 'true')
  assert.ok(unRow, '存在未归类非完成项时未归类行必须可见')
  const cells = elementsByClass(unRow, 'pbp-cell')
  assert.equal(cells.length, 5, '未归类行也必须渲染 5 个开放列单元格')
  assert.ok(elementsByClass(cells[3], 'pbp-card').some((el) => el.props['data-card-id'] === 'T-02'))
  assert.match(texts(cells[3]).join(' '), /人工：阻塞（文档：进行中）/)

  // 展开已完成行动项：抽屉标题与图例/芯片口径一致
  const doneTree = mount(loadClient(READY_STATE({ board, showDone: true })), {})({})
  const doneDrawer = collect(doneTree, (el) => el.props?.['data-drawer'] === 'done')[0]
  assert.ok(doneDrawer)
  assert.match(texts(doneDrawer).join(' '), /已完成行动项 · 1/)
  assert.match(texts(doneDrawer).join(' '), /已完成行动卡/)
  assert.equal(elementsByClass(doneDrawer, 'pbp-card').length, 1)
})

test('DEC-039 诊断：大量跳过表去重并截断展示，不铺满首屏', async () => {
  const baseItems = [
    { id: 'STAGE-1', kind: 'stage', title: '需求', anchor: { doc: 'docs/01.md', line: 10 }, derived: { status: 'done', lane: 'done' } },
    { id: 'ORPHAN-1', kind: 'wbs', title: '待归类行动卡', anchor: { doc: 'docs/31.md', line: 5 }, derived: { status: 'missing', lane: 'todo' } }
  ]
  const skippedTables = Array.from({ length: 12 }, (_, i) => ({ file: `0${i}_文档.md`, line: i + 1 }))
  skippedTables.push({ file: '00_文档.md', line: 99 })
  const app = createInteractivePanel(async (url) => {
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '诊断项目', root: 'E:/p1', available: true }] } }
    }
    if (url.includes('/project-board/board')) {
      return {
        status: 200,
        body: {
          ok: true,
          board: { schemaVersion: 1, rev: 3, items: baseItems, groups: [] },
          diagnostics: {
            docs: { discovered: 40, registered: 5 },
            mapping: { present: true, keys: [], zeroHitKeys: [], invalidTargetKeys: [], mapped: 0, unmapped: 1, total: 1 },
            skippedTables,
            warnings: []
          }
        }
      }
    }
    return { status: 404, body: { ok: false } }
  })
  try {
    await flush()
    await flush()
    const text = texts(elementsByClass(app.getTree(), 'pbp-diag')[0]).join(' ')
    assert.match(text, /跳过表 13 张：00_文档\.md；01_文档\.md；02_文档\.md；03_文档\.md；04_文档\.md；等 12 个文件/)
    assert.equal(text.includes('11_文档.md'), false, '只展示前 5 个文件，不把几十份文档铺满首屏')
  } finally {
    app.dispose()
  }
})

/* -------------------------------------------------------------------------- *
 * DEC-042：开放队列五列——todo(待开始) / doing(进行中) / verify(待验收) /
 * blocked(阻塞) / decision(待裁决)；done 不进开放列。
 * -------------------------------------------------------------------------- */

test('DEC-042 五列矩阵：列头/图例/单元格/计数/空态/未归类行均按五列工作，done 不进开放列', () => {
  const board = {
    rev: 7,
    items: [
      ...SCAFFOLD_NODES.map(nodeItem),
      cardItem('L-TODO', '待开始卡', 'STAGE-1', 'todo'),
      cardItem('L-DOING', '进行中卡', 'STAGE-1', 'doing'),
      cardItem('L-VERIFY', '待验收卡', 'STAGE-1', 'verify'),
      cardItem('L-BLOCKED', '阻塞卡', 'STAGE-1', 'blocked'),
      cardItem('L-DECISION', '待裁决卡', 'STAGE-1', 'decision'),
      cardItem('U-TODO', '未归类待开始卡', '', 'todo'),
      cardItem('U-DOING', '未归类进行中卡', '', 'doing'),
      cardItem('U-VERIFY', '未归类待验收卡', '', 'verify'),
      cardItem('U-HOLD', '未归类搁置卡', '', 'hold'),
      cardItem('U-DONE', '未归类已完成卡', '', 'done')
    ],
    groups: []
  }
  const tree = mount(loadClient(READY_STATE({
    projects: [{ id: 'a', name: '甲项目', root: 'E:/a', available: true, counts: { lanes: { todo: 2, doing: 1, verify: 1, blocked: 1, decision: 1 } } }],
    board
  })), {})({})

  // 头部口径与项目菜单计数都按五列
  assert.match(textOfClass(tree, 'pbp-sub'), /每行五列：待开始 · 进行中 · 待验收 · 阻塞 · 待裁决/)
  assert.match(texts(elementsByClass(tree, 'pbp-mmetrics')[0]).join(''), /待开始 2 · 进行中 1 · 待验收 1 · 阻塞 1 · 裁决 1/)

  // 列头：流程节点 + 5 个工作列
  const headers = elementsByClass(tree, 'pbp-ch').map((el) => texts(el).join(' '))
  assert.equal(headers.length, 6, '流程节点列 + 5 个工作列')
  assert.deepEqual(headers.slice(1).map((header) => header.split(' ')[0]),
    ['待开始', '进行中', '待验收', '阻塞', '待裁决'])

  // 布局：列头与行都是 210px + 5 个等分列
  const css = collect(tree, (el) => el.type === 'style').map((el) => texts(el).join('')).join('')
  assert.equal((css.match(/grid-template-columns:210px repeat\(5,minmax\(0,1fr\)\)/g) || []).length, 2,
    '列头与矩阵行都必须按 5 个工作列布局')

  // 每行 5 个单元格（含未归类行）
  const rows = rowInfos(tree)
  assert.equal(rows.length, 9, '8 个节点行 + 1 行未归类')
  for (const row of rows) {
    assert.equal(elementsByClass(row.row, 'pbp-cell').length, 5, `${row.no} 行必须恰好 5 个开放列单元格`)
  }
  const cellIds = (row) => elementsByClass(row.row, 'pbp-cell').map((cell) =>
    elementsByClass(cell, 'pbp-card').map((el) => el.props['data-card-id']))
  const row01 = rows.find((row) => row.no === '01')
  assert.deepEqual(cellIds(row01),
    [['L-TODO'], ['L-DOING'], ['L-VERIFY'], ['L-BLOCKED'], ['L-DECISION']],
    '五种队列的卡各自落在对应列，不再合并')
  assert.equal(row01.meta, '已完成 · 5 张卡')

  // 空态：没有任何卡的行五列都显示“无事项”
  const row02 = rows.find((row) => row.no === '02')
  assert.equal(elementsByClass(row02.row, 'pbp-none').length, 5, '空行五列都要显示空态')
  assert.equal(elementsByClass(row02.row, 'pbp-none').every((el) => texts(el).join('') === '无事项'), true)

  // 未归类行：五列计数 + 落位 + 已完成项不混入
  const unRow = rows.at(-1)
  assert.equal(unRow.unassigned, true)
  assert.equal(unRow.title, '未归类 / 待归属')
  assert.deepEqual(elementsByClass(unRow.row, 'pbp-ccount').map((el) => texts(el).join('')),
    ['待开始 1', '进行中 1', '待验收 1', '阻塞 1', '待裁决 0'],
    '未归类行五列计数：hold 仍计入阻塞，done 不计数')
  assert.match(unRow.meta, /缺 stage 证据 · 未归类 4 张未完成卡$/)
  assert.deepEqual(cellIds(unRow), [['U-TODO'], ['U-DOING'], ['U-VERIFY'], ['U-HOLD'], []],
    '未归类卡按五列落位；裁决列为空')
  assert.equal(texts(elementsByClass(unRow.row, 'pbp-cell')[4]).join(''), '待裁决 0无事项',
    '空列仍显示计数 0 与空态')
  const allIds = elementsByClass(tree, 'pbp-card').map((el) => el.props['data-card-id'])
  assert.equal(allIds.includes('U-DONE'), false, 'done 不进开放列也不进未归类行')
  for (const id of ['L-TODO', 'L-DOING', 'L-VERIFY', 'L-BLOCKED', 'L-DECISION', 'U-TODO', 'U-DOING', 'U-VERIFY', 'U-HOLD']) {
    assert.equal(allIds.filter((value) => value === id).length, 1, `${id} 必须在全树恰好出现一次`)
  }
  assert.equal(elementsByClass(tree, 'pbp-card').some((el) => /^STAGE-|^GATE-/.test(el.props['data-card-id'])), false,
    '节点卡只做行头，不渲染成卡片')

  // 图例五列且无合并口径
  const legend = elementsByClass(tree, 'pbp-lg').map((el) => texts(el).join(''))
  assert.deepEqual(legend,
    ['待开始（尚未开始）', '进行中（正在推进）', '待验收（等待验收）', '阻塞（等条件）', '待裁决（等人拍板）'])
  assert.equal(texts(tree).join(' ').includes('合并列'), false)
})

test('DEC-042 doing/verify 移列：调整按钮覆盖五列，点击与拖拽走原有 move（overlay+CAS），撤销恢复', async () => {
  const requests = []
  let rev = 1
  let lastBefore = null
  let serverBoard = {
    schemaVersion: 1,
    rev,
    items: [
      { id: 'STAGE-1', kind: 'stage', title: '需求', anchor: { doc: 'docs/01.md', line: 10 }, derived: { status: 'partial', lane: 'todo' } },
      { id: 'C-1', kind: 'wbs', title: '可移列卡', anchor: { doc: 'docs/31.md', line: 5 }, derived: { status: 'missing', lane: 'todo', stage: 'STAGE-1' } },
      { id: 'C-2', kind: 'wbs', title: '待验收卡', anchor: { doc: 'docs/31.md', line: 6 }, derived: { status: 'partial', lane: 'verify', stage: 'STAGE-1' } }
    ],
    groups: []
  }
  const commit = (items) => {
    lastBefore = serverBoard
    rev += 1
    serverBoard = { ...serverBoard, rev, items }
    return { status: 200, body: { ok: true, rev, board: serverBoard } }
  }
  const app = createInteractivePanel(async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : null
    requests.push({ url: String(url), method: init.method || 'GET', body })
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '五列项目', root: 'E:/p1', available: true }] } }
    }
    if (url.includes('/project-board/board')) {
      return { status: 200, body: { ok: true, board: serverBoard } }
    }
    if (url.includes('/project-board/move')) {
      return commit(serverBoard.items.map((it) => (
        it.id === body.id ? { ...it, overlay: { ...(it.overlay || {}), lane: body.lane } } : it
      )))
    }
    if (url.includes('/project-board/undo')) {
      rev += 1
      serverBoard = { ...(lastBefore || serverBoard), rev }
      return { status: 200, body: { ok: true, rev, board: serverBoard } }
    }
    return { status: 404, body: { ok: false } }
  })

  const row01 = () => elementsByClass(app.getTree(), 'pbp-row')
    .find((el) => texts(elementsByClass(el, 'pbp-no')[0]).join('') === '01')
  const cells = () => elementsByClass(row01(), 'pbp-cell')
  const cellIds = (index) => elementsByClass(cells()[index], 'pbp-card').map((el) => el.props['data-card-id'])
  const cardById = (id) => elementsByClass(app.getTree(), 'pbp-card').find((el) => el.props['data-card-id'] === id)
  const openMoves = (id) => {
    elementsByClass(cardById(id), 'pbp-cbtn')[0].props.onClick()
    return collect(cardById(id), (el) => el.props && typeof el.props['data-move-to'] === 'string')
  }

  try {
    await flush()
    await flush()
    // 0) 初始：C-1 在待开始列（第 1 格），C-2 在待验收列（第 3 格）
    assert.equal(cells().length, 5)
    assert.deepEqual(cellIds(0), ['C-1'])
    assert.deepEqual(cellIds(2), ['C-2'])
    assert.equal(cardById('STAGE-1'), undefined, '节点卡只做行头，不可调整/拖拽移列')

    // 1) 调整按钮：六个目标齐全（五列 + 人工标记完成），当前列禁用
    let buttons = openMoves('C-1')
    assert.deepEqual(buttons.map((el) => el.props['data-move-to']),
      ['todo', 'doing', 'verify', 'blocked', 'decision', 'done'])
    assert.deepEqual(buttons.map((el) => texts(el).join('')),
      ['待开始', '进行中', '待验收', '阻塞', '待裁决', '标记完成'])
    assert.equal(buttons.find((el) => el.props['data-move-to'] === 'todo').props.disabled, true, '当前所在列必须禁用')
    assert.equal(buttons.find((el) => el.props['data-move-to'] === 'doing').props.disabled, false, '进行中必须可移')

    // 2) 点击「进行中」→ POST /project-board/move（overlay + ifRev + opId），卡片进入第 2 格
    buttons.find((el) => el.props['data-move-to'] === 'doing').props.onClick()
    await flush()
    let moveReq = requests.filter((r) => r.url.includes('/project-board/move')).at(-1)
    assert.ok(moveReq)
    assert.equal(moveReq.method, 'POST')
    assert.equal(moveReq.body.id, 'C-1')
    assert.equal(moveReq.body.kind, 'wbs')
    assert.equal(moveReq.body.anchorDoc, 'docs/31.md')
    assert.equal(moveReq.body.anchorLine, 5)
    assert.equal(moveReq.body.lane, 'doing')
    assert.equal(moveReq.body.ifRev, 1, '移列必须带当前 rev 做 CAS')
    assert.equal(typeof moveReq.body.opId, 'string')
    assert.deepEqual(cellIds(0), [])
    assert.deepEqual(cellIds(1), ['C-1'], 'doing 必须单独落在进行中列')
    assert.match(texts(cardById('C-1')).join(' '), /人工：进行中（文档：待开始）/, '人工覆盖写清“人工：X（文档：Y）”')
    assert.match(texts(cardById('C-1')).join(' '), /已调整/)
    assert.match(texts(app.getTree()).join(' '), /已将 C-1 移至「进行中」/)

    // 3) 再点「待验收」→ POST move lane=verify；当前列（进行中）禁用、待验收可选
    buttons = openMoves('C-1')
    assert.equal(buttons.find((el) => el.props['data-move-to'] === 'doing').props.disabled, true, '已在进行中的卡不能再次移到进行中')
    assert.equal(buttons.find((el) => el.props['data-move-to'] === 'verify').props.disabled, false, '待验收必须可移')
    buttons.find((el) => el.props['data-move-to'] === 'verify').props.onClick()
    await flush()
    moveReq = requests.filter((r) => r.url.includes('/project-board/move')).at(-1)
    assert.equal(moveReq.body.lane, 'verify')
    assert.equal(moveReq.body.ifRev, 2)
    assert.deepEqual(cellIds(1), [])
    assert.deepEqual(cellIds(2), ['C-1', 'C-2'], 'verify 列同时容纳人工移入的卡与派生 verify 卡')
    assert.match(texts(cardById('C-1')).join(' '), /人工：待验收（文档：待开始）/)
    assert.match(texts(app.getTree()).join(' '), /已将 C-1 移至「待验收」/)

    // 4) 拖拽：C-2 从待验收列（第 3 格）拖到进行中列（第 2 格）→ POST move lane=doing
    cardById('C-2').props.onDragStart({ dataTransfer: { setData() {} } })
    cells()[1].props.onDrop({ preventDefault() {} })
    await flush()
    moveReq = requests.filter((r) => r.url.includes('/project-board/move')).at(-1)
    assert.equal(moveReq.body.id, 'C-2')
    assert.equal(moveReq.body.lane, 'doing')
    assert.equal(moveReq.body.ifRev, 3)
    assert.deepEqual(cellIds(1), ['C-2'])
    assert.deepEqual(cellIds(2), ['C-1'])
    assert.match(texts(cardById('C-2')).join(' '), /人工：进行中（文档：待验收）/)
    assert.match(texts(app.getTree()).join(' '), /已将 C-2 移至「进行中」/)

    // 5) 撤销：POST /project-board/undo（targetRev + ifRev），恢复 C-2 到待验收列
    const undoBtn = findByText(elementsByClass(app.getTree(), 'pbp-undo')[0], '撤销')
    assert.ok(undoBtn)
    undoBtn.props.onClick()
    await flush()
    const undoReq = requests.filter((r) => r.url.includes('/project-board/undo')).at(-1)
    assert.ok(undoReq)
    assert.equal(undoReq.body.targetRev, 4)
    assert.equal(undoReq.body.ifRev, 4)
    assert.deepEqual(cellIds(1), [])
    assert.deepEqual(cellIds(2), ['C-1', 'C-2'], '撤销后 C-2 回到待验收列')
    assert.match(texts(app.getTree()).join(' '), /已撤销刚才的看板调整/)

    // 6) 写通道边界：只有 move/undo，均带 ifRev/opId；未触发 import
    assert.equal(requests.some((r) => r.url.includes('/project-board/import')), false)
    const writes = requests.filter((r) => r.method !== 'GET')
    assert.equal(writes.length, 4)
    for (const write of writes) {
      assert.equal(write.url.includes('/project-board/move') || write.url.includes('/project-board/undo'), true)
      assert.equal(Number.isFinite(write.body.ifRev), true, '每个写请求都必须带 ifRev')
      assert.equal(typeof write.body.opId, 'string', '每个写请求都必须带幂等 opId')
    }
  } finally {
    app.dispose()
  }
})

/* -------------------------------------------------------------------------- *
 * DEC-043 P1 第一批：视图切换（按流程节点 / 按工作流 / 风险与缺口）、
 * area 视图按 WBS derived.area 分 10 个工作流、kind=issue 35 条独立成卡。
 * -------------------------------------------------------------------------- */

const AREA_COUNTS = [
  ['W1 基座', 3],
  ['采集组合', 3],
  ['感知映射', 6],
  ['资产渲染', 3],
  ['输出合规', 2],
  ['授权诊断', 2],
  ['控制面', 4],
  ['条件模块', 3],
  ['后续版本', 6],
  ['门禁发版', 7]
]

/**
 * 复刻皮套人看板形状的临时夹具（不读真实项目文件）：
 * 8 个节点（6 阶段 + 2 门禁）+ 39 WBS / 10 工作流 + 18 next + 35 issue（高 25 / 中高 4 / 中 5 / 低 1）。
 */
function dec043Board() {
  const items = SCAFFOLD_NODES.map(nodeItem)
  let seq = 0
  for (const [area, count] of AREA_COUNTS) {
    for (let i = 1; i <= count; i += 1) {
      seq += 1
      const lane = seq % 5 === 0 ? 'verify' : (seq % 3 === 0 ? 'blocked' : 'todo')
      items.push({
        id: `T-${String(seq).padStart(2, '0')}`,
        kind: 'wbs',
        title: `${area} 卡 ${i}`,
        anchor: { doc: 'docs/31_验收_WBS拆解明细.md', line: 6 + seq, sha: 'wbs-sha' },
        derived: { status: lane === 'todo' ? 'missing' : 'partial', lane, stage: 'STAGE-3', area }
      })
    }
  }
  for (let i = 1; i <= 18; i += 1) {
    const lane = i <= 9 ? 'doing' : (i <= 16 ? 'blocked' : 'todo')
    items.push({
      id: `N-${String(i).padStart(2, '0')}`,
      kind: 'next',
      title: `下一步 ${i}`,
      anchor: { doc: 'docs/17_功能_下一步工作清单.md', line: 23 + i, sha: 'next-sha' },
      derived: { status: lane === 'blocked' ? 'hold' : 'partial', lane }
    })
  }
  const severities = [
    ...Array.from({ length: 25 }, () => '高'),
    ...Array.from({ length: 4 }, () => '中高'),
    ...Array.from({ length: 5 }, () => '中'),
    '低'
  ]
  for (let i = 1; i <= 35; i += 1) {
    const status = i <= 12 ? 'missing' : (i <= 32 ? 'partial' : 'hold')
    items.push({
      id: `G-${String(i).padStart(2, '0')}`,
      kind: 'issue',
      title: `风险 ${i}`,
      anchor: { doc: 'docs/15_功能_剩余问题.md', line: 27 + i, sha: 'issue-sha' },
      derived: {
        status,
        lane: 'todo',
        severity: severities[i - 1],
        ...(i % 5 === 0 ? {} : { evidence: `证据文本 ${i}` })
      }
    })
  }
  return { schemaVersion: 1, rev: 64, items, groups: [] }
}

const areaRowsOf = (tree) => elementsByClass(tree, 'pbp-row').filter((el) => el.props['data-area'] === 'true')

test('DEC-043 默认视图：rowBy 缺省/非法回退 stage，issue 不进行动矩阵，area 需显式切换', () => {
  const board = dec043Board()
  const tree = mount(loadClient(READY_STATE({ board, rowByDefault: 'bogus' })), {})({})
  assert.equal(elementsByClass(tree, 'pbp-root')[0].props['data-view'], 'stage', 'rowBy 缺失/非法必须回退 stage')
  const tabs = elementsByClass(tree, 'pbp-viewtab')
  // DEC-044：新增只读「文档来源」页签；原有 stage/area/risk 顺序与标签不变。
  assert.deepEqual(tabs.map((el) => el.props['data-view']), ['stage', 'area', 'risk', 'docs'])
  assert.deepEqual(tabs.map((el) => el.props['data-on']), ['true', 'false', 'false', 'false'])
  assert.equal(texts(tabs[0]).join(''), '按流程节点')
  assert.equal(texts(tabs[1]).join(''), '按工作流')
  assert.equal(texts(tabs[2]).join(''), '风险与缺口 (35)')
  assert.match(textOfClass(tree, 'pbp-h2'), /按流程节点/)

  const rows = elementsByClass(tree, 'pbp-row')
  assert.equal(areaRowsOf(tree).length, 0, '默认 stage 视图不得出现工作流行')
  assert.equal(rows.length, 9, '8 个节点行 + 1 行未归类（18 张 next 无 stage）')
  assert.match(textOfClass(tree, 'pbp-tip'), /行 = 流程节点（6 阶段 \+ 2 门禁）/)

  // 39 张 WBS 全落 STAGE-3（阶段 03 行），18 张 next 落未归类行；issue 35 条既不在节点行也不在未归类行
  const row03 = rows.find((row) => texts(elementsByClass(row, 'pbp-no')[0]).join('') === '03')
  assert.ok(row03)
  assert.equal(texts(elementsByClass(row03, 'pbp-meta')[0]).join(''), '部分就绪 · 39 张卡', 'issue 不得计入行动行张数')
  const unRow = rows.find((row) => row.props['data-unassigned'] === 'true')
  assert.ok(unRow)
  assert.match(texts(elementsByClass(unRow, 'pbp-meta')[0]).join(''), /缺 stage 证据 · 未归类 18 张未完成卡$/)
  const cardIds = elementsByClass(tree, 'pbp-card').map((el) => el.props['data-card-id'])
  assert.equal(cardIds.some((id) => /^G-/.test(id)), false, 'stage 行动矩阵不得渲染 issue 卡片')
  assert.equal(cardIds.some((id) => /^STAGE-|^GATE-/.test(id)), false, '节点只做行头，不渲染成卡片')
  assert.deepEqual(elementsByClass(unRow, 'pbp-ccount').map((el) => texts(el).join('')),
    ['待开始 2', '进行中 9', '待验收 0', '阻塞 7', '待裁决 0'],
    '未归类行只有 18 张 next（doing 9 / blocked 7 / todo 2），35 条 issue 不计数')
})

test('DEC-043 area 视图：10 个工作流按首次出现成行，计数 7/6/6/4/3/3/3/3/2/2，未归类行唯一且节点不丢', () => {
  const board = dec043Board()
  // 额外一张无 area 的 WBS：area 视图必须进未归类行，不能造幽灵工作流
  board.items.push({
    id: 'T-NOAREA', kind: 'wbs', title: '无工作流 WBS',
    anchor: { doc: 'docs/31_验收_WBS拆解明细.md', line: 999, sha: 'wbs-sha' },
    derived: { status: 'missing', lane: 'todo', stage: 'STAGE-3' }
  })
  const tree = mount(loadClient(READY_STATE({
    board,
    viewMode: 'area',
    expanded: {
      '__unassigned__|todo': true,
      '__unassigned__|doing': true,
      '__unassigned__|verify': true,
      '__unassigned__|blocked': true,
      '__unassigned__|decision': true
    }
  })), {})({})

  assert.equal(elementsByClass(tree, 'pbp-root')[0].props['data-view'], 'area')
  const tabs = elementsByClass(tree, 'pbp-viewtab')
  assert.deepEqual(tabs.map((el) => el.props['data-on']), ['false', 'true', 'false', 'false'])
  assert.match(textOfClass(tree, 'pbp-h2'), /按工作流/)
  assert.match(textOfClass(tree, 'pbp-sub'), /阶段 6 \/ 门禁 2/)
  assert.match(textOfClass(tree, 'pbp-sub'), /工作流 10 个/)
  assert.match(textOfClass(tree, 'pbp-sub'), /每行五列：待开始 · 进行中 · 待验收 · 阻塞 · 待裁决/)

  const rows = elementsByClass(tree, 'pbp-row')
  const areaRows = areaRowsOf(tree)
  const unRows = rows.filter((row) => row.props['data-unassigned'] === 'true')
  assert.equal(areaRows.length, 10, '10 个工作流各一行')
  assert.equal(unRows.length, 1, '未归类 / 待归属行全树唯一')
  assert.equal(rows.at(-1).props['data-unassigned'], 'true', '未归类行排在所有工作流行之后')
  assert.equal(rows.length, 11, '10 个工作流行 + 1 行未归类；不得混入阶段/门禁节点行')

  // 行序按首次出现（稳定），编号 01..10
  assert.deepEqual(areaRows.map((row) => texts(elementsByClass(row, 'pbp-nm')[0]).join('').trim()), AREA_COUNTS.map(([area]) => area))
  assert.deepEqual(areaRows.map((row) => texts(elementsByClass(row, 'pbp-no')[0]).join('')), ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'])

  // 行计数 = 每个工作流的 WBS 总数（7/6/6/4/3/3/3/3/2/2 为降序口径）
  const counts = areaRows.map((row) => {
    const meta = texts(elementsByClass(row, 'pbp-meta')[0]).join('')
    assert.match(meta, /^工作流 · \d+ 张卡$/)
    return Number(/工作流 · (\d+) 张卡/.exec(meta)[1])
  })
  assert.deepEqual(counts, AREA_COUNTS.map(([, count]) => count))
  assert.deepEqual(counts.slice().sort((a, b) => b - a), [7, 6, 6, 4, 3, 3, 3, 3, 2, 2], 'DEC-043 验收：area 行计数 7/6/6/4/3/3/3/3/2/2')
  assert.equal(counts.reduce((sum, count) => sum + count, 0), 39, '39 张 WBS 全部分配到 10 个工作流')

  // 每行（含未归类行）都是 5 个开放队列单元格；工作流行逐列显示计数
  for (const row of rows) {
    assert.equal(elementsByClass(row, 'pbp-cell').length, 5, '每个工作流行/未归类行都必须有 5 个开放队列单元格')
  }
  assert.deepEqual(elementsByClass(areaRows[0], 'pbp-ccount').map((el) => texts(el).join('').replace(/\s\d+$/, '')),
    ['待开始', '进行中', '待验收', '阻塞', '待裁决'], '工作流行五列计数齐全')

  // 未归类行：18 张 next + 1 张无 area 的 WBS；issue 35 条不得混入
  const unRow = unRows[0]
  assert.equal(texts(elementsByClass(unRow, 'pbp-nm')[0]).join(''), '未归类 / 待归属')
  assert.match(texts(elementsByClass(unRow, 'pbp-meta')[0]).join(''), /无 area \/ 非 WBS · 未归类 19 张未完成卡$/)
  assert.deepEqual(elementsByClass(unRow, 'pbp-ccount').map((el) => texts(el).join('')),
    ['待开始 3', '进行中 9', '待验收 0', '阻塞 7', '待裁决 0'], '未归类行五列计数：next 9 doing / 7 blocked / 2 todo + 1 张无 area WBS')
  assert.equal(elementsByClass(unRow, 'pbp-card').length, 19, '未归类行展开后 19 张行动卡全部可见')
  assert.equal(elementsByClass(unRow, 'pbp-card').some((el) => /^G-/.test(el.props['data-card-id'])), false)
  assert.ok(elementsByClass(unRow, 'pbp-card').some((el) => el.props['data-card-id'] === 'T-NOAREA'), '无 area 的 WBS 必须进未归类行')

  const cardIds = elementsByClass(tree, 'pbp-card').map((el) => el.props['data-card-id'])
  assert.equal(cardIds.some((id) => /^G-/.test(id)), false, 'area 行动矩阵不得渲染 issue 卡片')
  assert.equal(cardIds.some((id) => /^STAGE-|^GATE-/.test(id)), false, '节点不渲染成行动卡片')
  assert.equal(new Set(cardIds).size, cardIds.length, '全树卡片 ID 唯一（未归类行不重复）')

  // 阶段/门禁 8 个节点在 area 视图以流程条保留：编号、标题、状态都不丢
  const flow = elementsByClass(tree, 'pbp-flowbar')[0]
  assert.ok(flow, 'area 视图必须保留流程节点摘要（流程条）')
  assert.equal(elementsByClass(flow, 'pbp-flowchip').length, 8)
  assert.deepEqual(elementsByClass(flow, 'pbp-flowchip').map((el) => el.props['data-node-id']),
    ['STAGE-1', 'STAGE-2', 'GATE-1', 'STAGE-3', 'GATE-2', 'STAGE-4', 'STAGE-5', 'STAGE-6'])
  const flowText = texts(flow).join(' ')
  for (const spec of SCAFFOLD_NODES) assert.match(flowText, new RegExp(spec.title), `流程条不得丢节点：${spec.title}`)
  assert.match(flowText, /流程节点（6 阶段 \+ 2 门禁）/)
  assert.equal(elementsByClass(flow, 'pbp-flowchip')[2].props['data-gate'], 'true', '门禁节点样式保留')

  // 图例改为工作流口径，仍保留五列
  assert.equal(elementsByClass(tree, 'pbp-lg').length, 5)
  assert.equal(textOfClass(tree, 'pbp-tip'), '行 = 工作流（10 个）· 格内上限 2 张')
  assert.equal(textOfClass(tree, 'pbp-donecounts'), '节点已完成 3/8 · 行动项已完成 0')
})

test('DEC-043 risk 视图：35 条风险/缺口独立成卡（ID/标题/严重度/证据/状态/队列），不计入行动待办', () => {
  const board = dec043Board()
  const tree = mount(loadClient(READY_STATE({ board, viewMode: 'risk' })), {})({})
  assert.equal(elementsByClass(tree, 'pbp-root')[0].props['data-view'], 'risk')
  assert.match(textOfClass(tree, 'pbp-h2'), /风险与缺口/)
  assert.match(textOfClass(tree, 'pbp-sub'), /风险 \/ 缺口 35 条/)
  assert.equal(elementsByClass(tree, 'pbp-row').length, 0, 'risk 视图不渲染行动矩阵行')
  assert.equal(elementsByClass(tree, 'pbp-matrix').length, 0)
  assert.equal(elementsByClass(tree, 'pbp-flowbar').length, 0)

  const cards = elementsByClass(tree, 'pbp-card')
  assert.equal(cards.length, 35, '风险/缺口必须 35 条全部可见（不折叠）')
  assert.equal(cards.every((el) => el.props['data-risk'] === 'true'), true)
  assert.deepEqual(cards.map((el) => el.props['data-card-id']),
    Array.from({ length: 35 }, (_, i) => `G-${String(i + 1).padStart(2, '0')}`), '每张风险卡恰好一次，无重复无丢失')

  const firstText = texts(cards[0]).join(' ')
  assert.match(firstText, /G-01 · 缺口/, 'ID + 类型')
  assert.match(firstText, /风险 1/, '标题')
  assert.match(firstText, /严重度：高/, '严重度')
  assert.match(firstText, /证据：证据文本 1/, '证据原文')
  assert.match(firstText, /状态：缺失/, '证据状态')
  assert.match(firstText, /原始队列：待开始/, '队列')
  assert.equal(elementsByClass(cards[0], 'pbp-csev')[0].props['data-severity'], '高')
  const emptyEvidence = cards.find((el) => el.props['data-card-id'] === 'G-05')
  assert.match(texts(emptyEvidence).join(' '), /证据：未提供/, '证据缺失时明确标注')

  const head = elementsByClass(tree, 'pbp-riskhead')[0]
  assert.ok(head)
  assert.match(texts(head).join(' '), /风险 \/ 缺口 · 35 条/)
  assert.match(texts(elementsByClass(tree, 'pbp-risksev')[0]).join(' '), /严重度：高 25 · 中高 4 · 中 5 · 低 1/)
  assert.match(textOfClass(tree, 'pbp-risksum'), /不计入行动待办分母/)

  const tabs = elementsByClass(tree, 'pbp-viewtab')
  assert.deepEqual(tabs.map((el) => el.props['data-on']), ['false', 'false', 'true', 'false'])
  assert.equal(texts(tabs[2]).join(''), '风险与缺口 (35)')
  assert.equal(texts(tree).join(' ').includes('已完成行动项 ('), false, 'risk 视图不显示行动待办芯片/分母')
  // 风险卡不是行动卡：没有任何矩阵单元格/行
  assert.equal(elementsByClass(tree, 'pbp-cell').length, 0)
})

test('DEC-043 交互：view.rowBy=area 作为默认，可切 stage/risk；风险卡与工作流卡调整仍走 overlay+CAS+撤销', async () => {
  const requests = []
  let rev = 64
  let lastBefore = null
  let serverBoard = dec043Board()
  const commit = (items) => {
    lastBefore = serverBoard
    rev += 1
    serverBoard = { ...serverBoard, rev, items }
    return { status: 200, body: { ok: true, rev, board: serverBoard } }
  }
  const app = createInteractivePanel(async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : null
    requests.push({ url: String(url), method: init.method || 'GET', body })
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '工作流项目', root: 'E:/p1', available: true }] } }
    }
    if (url.includes('/project-board/board')) {
      return { status: 200, body: { ok: true, board: serverBoard, view: { rowBy: 'area' } } }
    }
    if (url.includes('/project-board/move')) {
      return commit(serverBoard.items.map((it) => (
        it.id === body.id ? { ...it, overlay: { ...(it.overlay || {}), lane: body.lane } } : it
      )))
    }
    if (url.includes('/project-board/undo')) {
      rev += 1
      serverBoard = { ...(lastBefore || serverBoard), rev }
      return { status: 200, body: { ok: true, rev, board: serverBoard } }
    }
    return { status: 404, body: { ok: false } }
  })
  const tab = (mode) => elementsByClass(app.getTree(), 'pbp-viewtab').find((el) => el.props['data-view'] === mode)
  const cardById = (id) => elementsByClass(app.getTree(), 'pbp-card').find((el) => el.props['data-card-id'] === id)
  const openMove = (id, lane) => {
    elementsByClass(cardById(id), 'pbp-cbtn')[0].props.onClick()
    const btn = collect(cardById(id), (el) => el.props && el.props['data-move-to'] === lane)[0]
    assert.ok(btn, `${id} 必须有「${lane}」移列按钮`)
    btn.props.onClick()
  }

  try {
    await flush()
    await flush()

    // 1) 默认来自 /board 顶层 view.rowBy=area（用户未切换）
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'area')
    assert.equal(tab('area').props['data-on'], 'true')
    assert.equal(areaRowsOf(app.getTree()).length, 10)
    assert.equal(elementsByClass(app.getTree(), 'pbp-flowchip').length, 8, 'area 默认视图保留 8 个节点摘要')
    assert.match(textOfClass(app.getTree(), 'pbp-h2'), /按工作流/)
    assert.equal(requests.some((r) => r.method !== 'GET'), false, '加载与视图切换不得产生写请求')
    const boardGets = requests.filter((r) => r.url.includes('/project-board/board')).length

    // 2) 用户切到 stage：节点行回归、工作流行与流程条消失
    tab('stage').props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'stage')
    assert.equal(elementsByClass(app.getTree(), 'pbp-row').length, 9, '8 个节点行 + 1 行未归类')
    assert.equal(areaRowsOf(app.getTree()).length, 0)
    assert.equal(elementsByClass(app.getTree(), 'pbp-flowbar').length, 0)
    assert.match(textOfClass(app.getTree(), 'pbp-h2'), /按流程节点/)

    // 3) 切到 risk：35 张风险卡；行动矩阵与未归类行都不渲染
    tab('risk').props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'risk')
    assert.equal(elementsByClass(app.getTree(), 'pbp-card').length, 35)
    assert.equal(elementsByClass(app.getTree(), 'pbp-row').length, 0)
    assert.equal(requests.filter((r) => r.url.includes('/project-board/board')).length, boardGets, '视图切换不重新拉取看板')
    assert.equal(requests.some((r) => r.method !== 'GET'), false, '视图切换不写服务端')

    // 4) 风险卡调整（G-01 待开始 → 阻塞）：POST move 带 ifRev/opId，卡片显示人工覆盖，仍是 35 张
    openMove('G-01', 'blocked')
    await flush()
    let moveReq = requests.filter((r) => r.url.includes('/project-board/move')).at(-1)
    assert.ok(moveReq)
    assert.equal(moveReq.method, 'POST')
    assert.equal(moveReq.body.id, 'G-01')
    assert.equal(moveReq.body.kind, 'issue')
    assert.equal(moveReq.body.lane, 'blocked')
    assert.equal(moveReq.body.ifRev, 64, '风险卡写入也必须带当前 rev 做 CAS')
    assert.equal(typeof moveReq.body.opId, 'string')
    const g01 = cardById('G-01')
    assert.match(texts(g01).join(' '), /人工：阻塞（文档：待开始）/, '人工覆盖写清“人工：X（文档：Y）”')
    assert.match(texts(g01).join(' '), /已调整/)
    assert.equal(elementsByClass(app.getTree(), 'pbp-card').length, 35, '风险卡仍全量可见')
    assert.match(texts(elementsByClass(app.getTree(), 'pbp-undo')[0]).join(' '), /已将 G-01 移至「阻塞」/)

    // 5) 撤销：POST undo（targetRev + ifRev），恢复原队列
    findByText(elementsByClass(app.getTree(), 'pbp-undo')[0], '撤销').props.onClick()
    await flush()
    let undoReq = requests.filter((r) => r.url.includes('/project-board/undo')).at(-1)
    assert.ok(undoReq)
    assert.equal(undoReq.body.targetRev, 65)
    assert.equal(undoReq.body.ifRev, 65)
    const restored = cardById('G-01')
    assert.match(texts(restored).join(' '), /原始队列：待开始/)
    assert.equal(texts(restored).join(' ').includes('人工：'), false)

    // 6) 切回 area：工作流矩阵不受风险卡调整影响，issue 仍不在行动矩阵
    tab('area').props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'area')
    assert.equal(areaRowsOf(app.getTree()).length, 10)
    assert.equal(cardById('G-01'), undefined, 'issue 不得出现在 area 行动矩阵')
    const w1 = areaRowsOf(app.getTree())[0]
    assert.equal(texts(elementsByClass(w1, 'pbp-meta')[0]).join(''), '工作流 · 3 张卡')

    // 7) 工作流视图里的行动卡调整（T-01 待开始 → 进行中）：行分组不变，走同一 move/undo 通道
    openMove('T-01', 'doing')
    await flush()
    moveReq = requests.filter((r) => r.url.includes('/project-board/move')).at(-1)
    assert.equal(moveReq.body.id, 'T-01')
    assert.equal(moveReq.body.kind, 'wbs')
    assert.equal(moveReq.body.lane, 'doing')
    assert.equal(moveReq.body.ifRev, 66, '工作流视图移列同样带最新 rev 做 CAS')
    assert.equal(areaRowsOf(app.getTree()).length, 10, '移列只改队列，不改 derived.area 分组')
    assert.equal(texts(elementsByClass(areaRowsOf(app.getTree())[0], 'pbp-meta')[0]).join(''), '工作流 · 3 张卡')
    assert.match(texts(cardById('T-01')).join(' '), /人工：进行中（文档：待开始）/)
    findByText(elementsByClass(app.getTree(), 'pbp-undo')[0], '撤销').props.onClick()
    await flush()
    undoReq = requests.filter((r) => r.url.includes('/project-board/undo')).at(-1)
    assert.equal(undoReq.body.targetRev, 67)
    assert.equal(undoReq.body.ifRev, 67)
    assert.match(texts(cardById('T-01')).join(' '), /原始队列：待开始/)
    assert.equal(areaRowsOf(app.getTree()).length, 10)

    // 8) 写通道边界：只有 move/undo，均带 ifRev/opId；节点卡不可调整，视图切换本身不发请求
    const writes = requests.filter((r) => r.method !== 'GET')
    assert.equal(writes.length, 4, '2 次 move + 2 次 undo，视图切换/搜索不写服务端')
    for (const write of writes) {
      assert.equal(write.url.includes('/project-board/move') || write.url.includes('/project-board/undo'), true, `未预期的写端点：${write.url}`)
      assert.equal(Number.isFinite(write.body.ifRev), true, '每个写请求都必须带 ifRev')
      assert.equal(typeof write.body.opId, 'string', '每个写请求都必须带幂等 opId')
    }
    assert.equal(elementsByClass(app.getTree(), 'pbp-card').some((el) => /^STAGE-|^GATE-/.test(el.props['data-card-id'])), false,
      '节点卡只做行头/流程条，不渲染成可调整/可拖拽的卡片')
  } finally {
    app.dispose()
  }
})

test('DEC-043 交互：/board 缺 view 时默认 stage，点击“按工作流/按流程节点”即时切换且不写服务端', async () => {
  const requests = []
  const board = dec043Board()
  const app = createInteractivePanel(async (url, init) => {
    requests.push({ url: String(url), method: init.method || 'GET' })
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '缺省项目', root: 'E:/p1', available: true }] } }
    }
    if (url.includes('/project-board/board')) return { status: 200, body: { ok: true, board } }
    return { status: 404, body: { ok: false } }
  })
  const tab = (mode) => elementsByClass(app.getTree(), 'pbp-viewtab').find((el) => el.props['data-view'] === mode)
  try {
    await flush()
    await flush()
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'stage', '无 view.rowBy 时默认 stage')
    assert.equal(areaRowsOf(app.getTree()).length, 0)

    tab('area').props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'area')
    assert.equal(areaRowsOf(app.getTree()).length, 10)
    assert.equal(elementsByClass(app.getTree(), 'pbp-flowchip').length, 8)

    tab('stage').props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'stage')
    assert.equal(areaRowsOf(app.getTree()).length, 0)
    assert.equal(elementsByClass(app.getTree(), 'pbp-row').length, 9)

    assert.equal(requests.some((r) => r.method !== 'GET'), false, '视图切换不得写服务端（不写 manifest/board）')
    assert.equal(requests.filter((r) => r.url.includes('/project-board/board')).length, 1, '视图切换不重新拉取看板')
  } finally {
    app.dispose()
  }
})

/* -------------------------------------------------------------------------- *
 * DEC-044 前端：文档来源视图（47 份清单 / 统计 / 跳过表 reason / 降级）、
 * 窄屏五列矩阵 CSS、搜索扩展到 derived.severity/evidence/area/criteria。
 * -------------------------------------------------------------------------- */

/** 47 份顶层文档：前 5 份登记为看板来源（role 依次 status/wbs/decisions/issues/next，parsed=1..5），其余 42 份仅参考。 */
function docsDiagnosticsFixture() {
  const roles = ['status', 'wbs', 'decisions', 'issues', 'next']
  const files = []
  for (let i = 1; i <= 47; i += 1) {
    const registered = i <= 5
    files.push({
      path: `docs/${String(i).padStart(2, '0')}_文档${i}.md`,
      registered,
      role: registered ? roles[i - 1] : null,
      parsed: registered ? i : 0
    })
  }
  return {
    docs: { discovered: 47, registered: 5, files },
    mapping: { present: true, keys: [], zeroHitKeys: [], invalidTargetKeys: [], mapped: 1, unmapped: 0, total: 1 },
    skippedTables: [
      { file: 'docs/02_索引.md', line: 9, forced: null, reason: 'unrecognized-header' },
      { file: 'docs/03_附录.md', line: 4, forced: 'wbs', reason: 'header-mismatch' }
    ],
    warnings: []
  }
}

test('DEC-044 文档来源视图：47 份清单（5 已登记 / 42 仅参考）显示 path、状态、role、parsed 与跳过表 reason', () => {
  const diagnostics = docsDiagnosticsFixture()
  const tree = mount(loadClient(READY_STATE({ viewMode: 'docs', diagnostics })), {})({})

  assert.equal(elementsByClass(tree, 'pbp-root')[0].props['data-view'], 'docs')
  const tabs = elementsByClass(tree, 'pbp-viewtab')
  assert.deepEqual(tabs.map((el) => el.props['data-view']), ['stage', 'area', 'risk', 'docs'])
  assert.equal(texts(tabs[3]).join(''), '文档来源 (47)', '文档来源页签显示发现份数')
  assert.equal(tabs[3].props['data-on'], 'true')
  assert.equal(tabs[3].props['aria-selected'], 'true')
  assert.match(textOfClass(tree, 'pbp-h2'), /文档来源/)
  assert.match(textOfClass(tree, 'pbp-sub'), /文档来源 47 份/)

  const docs = elementsByClass(tree, 'pbp-docs')
  assert.equal(docs.length, 1, '文档来源视图只渲染一处')
  assert.equal(docs[0].props['data-docs-view'], 'present')
  const text = texts(docs[0]).join(' ')
  assert.match(text, /发现 47 份/)
  assert.match(text, /已登记 5 份/)
  assert.match(text, /仅参考（未登记） 42 份/, '统计必须给出未登记（仅参考）42 份')
  assert.match(text, /解析条目 15 条/, '解析条目 = 已登记文档 parsed 之和（1+2+3+4+5）')
  assert.match(text, /跳过表 2 张：表头无法识别（unrecognized-header） ×1 · 表头不匹配（header-mismatch） ×1/,
    '跳过表张数必须带 reason（归并计数）')

  const rows = elementsByClass(docs[0], 'pbp-docrow')
  assert.equal(rows.length, 47, '47 份顶层文档逐份列出，不截断不合并')
  assert.deepEqual(rows.map((el) => el.props['data-doc-path']), diagnostics.docs.files.map((f) => f.path))
  assert.equal(rows.filter((el) => el.props['data-doc-registered'] === 'true').length, 5)
  assert.equal(rows.filter((el) => el.props['data-doc-registered'] === 'false').length, 42)

  const first = rows[0]
  assert.equal(first.props['data-doc-registered'], 'true')
  assert.equal(first.props['data-doc-role'], 'status')
  assert.equal(first.props['data-doc-parsed'], '1')
  assert.match(texts(first).join(' '), /已登记/)
  assert.match(texts(first).join(' '), /状态（status）/, 'role 保留原文并附中文名')
  assert.match(texts(first).join(' '), /解析 1 条/)
  assert.match(texts(rows[2]).join(' '), /裁决（decisions）/, '04 未决项所在文档角色为 decisions')
  assert.match(texts(rows[4]).join(' '), /下一步（next）/)

  const sixth = rows[5]
  assert.equal(sixth.props['data-doc-registered'], 'false')
  assert.equal(sixth.props['data-doc-role'], '', '仅参考文档没有 role')
  assert.match(texts(sixth).join(' '), /仅参考/)
  assert.match(texts(sixth).join(' '), /解析 0 条/)
  assert.equal(texts(sixth).join(' ').includes('已登记'), false, '未登记文档不得标成已登记')

  // 文档来源是独立只读视图：不渲染行动矩阵/风险卡，不出现调整/移列等写入口
  assert.equal(elementsByClass(tree, 'pbp-row').length, 0)
  assert.equal(elementsByClass(tree, 'pbp-matrix').length, 0)
  assert.equal(elementsByClass(tree, 'pbp-card').length, 0)
  assert.equal(elementsByClass(tree, 'pbp-cbtn').length, 0)
  assert.equal(elementsByClass(tree, 'pbp-search').length, 0)
})

test('DEC-044 文档来源：空清单 / 旧后端无 files / diagnostics 缺失 / 脏数据都降级为说明文案，不伪造清单不崩', () => {
  const empty = mount(loadClient(READY_STATE({
    viewMode: 'docs',
    diagnostics: { docs: { discovered: 0, registered: 0, files: [] }, mapping: { present: false, keys: [] }, skippedTables: [], warnings: [] }
  })), {})({})
  const emptyDocs = elementsByClass(empty, 'pbp-docs')[0]
  assert.equal(emptyDocs.props['data-docs-view'], 'empty')
  const emptyText = texts(emptyDocs).join(' ')
  assert.match(emptyText, /未发现顶层文档/)
  assert.match(emptyText, /发现 0 份/)
  assert.match(emptyText, /跳过表 0 张/)
  assert.equal(elementsByClass(empty, 'pbp-docrow').length, 0)
  assert.equal(texts(elementsByClass(empty, 'pbp-viewtab')[3]).join(''), '文档来源 (0)')

  // 旧后端：docs 只有 discovered/registered，没有 files —— 只显示汇总，不伪造清单
  const legacy = mount(loadClient(READY_STATE({
    viewMode: 'docs',
    diagnostics: {
      docs: { discovered: 40, registered: 5 },
      mapping: { present: true, keys: [], mapped: 0, unmapped: 1, total: 1 },
      skippedTables: [],
      warnings: []
    }
  })), {})({})
  const legacyDocs = elementsByClass(legacy, 'pbp-docs')[0]
  assert.equal(legacyDocs.props['data-docs-view'], 'no-files')
  const legacyText = texts(legacyDocs).join(' ')
  assert.match(legacyText, /文档清单未提供/)
  assert.match(legacyText, /diagnostics\.docs\.files/)
  assert.match(legacyText, /发现 40 份/)
  assert.match(legacyText, /已登记 5 份/)
  assert.match(legacyText, /仅参考（未登记） 35 份/)
  assert.match(legacyText, /解析条目 — 条/, '无清单时不编造解析条目数')
  assert.equal(elementsByClass(legacy, 'pbp-docrow').length, 0)

  // diagnostics 整体缺失：降级说明，面板其它部分不崩
  const missing = mount(loadClient(READY_STATE({ viewMode: 'docs' })), {})({})
  const missingDocs = elementsByClass(missing, 'pbp-docs')[0]
  assert.equal(missingDocs.props['data-docs-view'], 'missing')
  assert.match(texts(missingDocs).join(' '), /映射诊断未提供/)
  assert.match(texts(missingDocs).join(' '), /文档来源不可用/)
  assert.equal(elementsByClass(missing, 'pbp-docrow').length, 0)
  assert.match(texts(missing).join(' '), /项目进度看板/, '诊断缺失不得拖垮整个面板')
  assert.equal(texts(elementsByClass(missing, 'pbp-viewtab')[3]).join(''), '文档来源', '无发现数时页签不带计数')

  // 脏数据：files 非对象条目、registered 非布尔、role 非字符串、parsed 非数值、reason 自定义/缺失 —— 不抛、不出现 [object Object]
  const broken = mount(loadClient(READY_STATE({
    viewMode: 'docs',
    diagnostics: {
      docs: {
        discovered: 'NaN',
        registered: null,
        files: [null, 7, { path: 'docs/ok.md', registered: 'yes', role: 42, parsed: 'x' }, { registered: true }, { path: '' }]
      },
      mapping: { present: true, keys: [] },
      skippedTables: [{ file: 'docs/a.md', reason: 'custom-reason' }, { reason: 'header-mismatch' }, null],
      warnings: []
    }
  })), {})({})
  const brokenDocs = elementsByClass(broken, 'pbp-docs')[0]
  assert.equal(brokenDocs.props['data-docs-view'], 'present')
  const brokenRows = elementsByClass(broken, 'pbp-docrow')
  assert.equal(brokenRows.length, 1, '无 path 的条目被丢弃，不渲染空行')
  assert.equal(brokenRows[0].props['data-doc-path'], 'docs/ok.md')
  assert.equal(brokenRows[0].props['data-doc-registered'], 'false', 'registered 只有严格 true 才算已登记')
  assert.match(texts(brokenDocs).join(' '), /发现 1 份/, 'discovered 缺失时按清单长度回退')
  assert.match(texts(brokenDocs).join(' '), /已登记 0 份/)
  assert.match(texts(brokenDocs).join(' '), /跳过表 2 张：custom-reason ×1 · 表头不匹配（header-mismatch） ×1/)
  assert.equal(texts(broken).join(' ').includes('[object Object]'), false)
})

test('DEC-044 窄屏 CSS：@media (max-width:1200px) 下矩阵容器横向滚动，五列有最小列宽/最小总宽，不被压成几十像素', () => {
  const source = readFileSync(CLIENT, 'utf8')
  const mediaLines = source.split('\n').filter((line) => line.includes('@media (max-width:1200px)'))
  assert.equal(mediaLines.length, 1, '必须恰好有一条 @media (max-width:1200px) 规则')
  const media = mediaLines[0]
  assert.match(media, /\.pbp-matrix\{overflow-x:auto/, '窄屏下矩阵容器必须横向滚动（overflow-x:auto）')
  assert.match(media, /\.pbp-mrowhead,\.pbp-row\{[^}]*grid-template-columns:210px repeat\(5,minmax\(150px,1fr\)\)/,
    '窄屏下五列列宽最小 150px（minmax），不再被压扁')
  assert.match(media, /min-width:960px/, '行最小总宽 = 210 + 5×150 = 960px')
  assert.equal(210 + 5 * 150, 960)
  // 媒体块必须闭合（同一字符串内 { } 配平），且不覆盖成隐藏
  const block = media.slice(media.indexOf('@media (max-width:1200px){'))
  assert.equal((block.match(/\{/g) || []).length, (block.match(/\}/g) || []).length, '媒体查询花括号必须配平')
  assert.equal(/\.pbp-matrix\{overflow-x:hidden/.test(block), false, '不得把窄屏矩阵重新设为 overflow-x:hidden')
  // 桌面基线不变：矩阵仍是五列网格
  assert.match(source, /'\.pbp-row\{display:grid;grid-template-columns:210px repeat\(5,minmax\(0,1fr\)\);'/)
})

test('DEC-044 搜索：命中 derived.severity/evidence/area/criteria，并保留 ID/标题/备注与大小写不敏感', () => {
  const items = [
    { id: 'STAGE-3', kind: 'stage', title: '开发', derived: { status: 'partial', lane: 'doing' } },
    {
      id: 'W-1', kind: 'wbs', title: '普通任务甲',
      derived: { lane: 'todo', stage: 'STAGE-3', area: '支付工作流', criteria: '输入金额为空时必须拒绝', evidence: '验收记录甲乙', severity: '中高' },
      overlay: { note: '备注含蓝鲸' }
    },
    {
      id: 'W-2', kind: 'wbs', title: '普通任务乙',
      derived: { lane: 'todo', stage: 'STAGE-3', area: '订单工作流', criteria: '订单落库', evidence: '回归脚本', severity: '低' }
    }
  ]
  const cardIds = (overrides) => {
    const tree = mount(loadClient(READY_STATE({ board: { rev: 1, items, groups: [] }, ...overrides })), {})({})
    return elementsByClass(tree, 'pbp-card').map((el) => el.props['data-card-id'])
  }
  assert.deepEqual(cardIds({ searchQuery: '中高' }), ['W-1'], 'derived.severity 命中')
  assert.deepEqual(cardIds({ searchQuery: '验收记录甲乙' }), ['W-1'], 'derived.evidence 命中')
  assert.deepEqual(cardIds({ searchQuery: '订单工作流' }), ['W-2'], 'derived.area 命中')
  assert.deepEqual(cardIds({ searchQuery: '金额为空' }), ['W-1'], 'derived.criteria 命中')
  assert.deepEqual(cardIds({ searchQuery: 'w-2' }), ['W-2'], 'ID 命中（大小写不敏感）')
  assert.deepEqual(cardIds({ searchQuery: '普通任务甲' }), ['W-1'], '标题命中')
  assert.deepEqual(cardIds({ searchQuery: '蓝鲸' }), ['W-1'], '备注命中')
  assert.deepEqual(cardIds({ searchQuery: '不存在的词' }), [], '无命中时卡片全部过滤')
  assert.deepEqual(cardIds({ searchQuery: '  低  ' }), ['W-2'], '首尾空白不影响命中')

  // 风险/缺口视图同样走同一搜索口径：证据与严重度可命中 issue 卡
  const riskItems = [
    { id: 'STAGE-3', kind: 'stage', title: '开发', derived: { status: 'partial', lane: 'doing' } },
    { id: 'G-1', kind: 'issue', title: '风险甲', derived: { lane: 'todo', severity: '高', evidence: '压测超时' } },
    { id: 'G-2', kind: 'issue', title: '风险乙', derived: { lane: 'todo', severity: '低', evidence: '日志缺失' } }
  ]
  const riskIds = (query) => {
    const tree = mount(loadClient(READY_STATE({ viewMode: 'risk', searchQuery: query, board: { rev: 1, items: riskItems, groups: [] } })), {})({})
    return elementsByClass(tree, 'pbp-card').map((el) => el.props['data-card-id'])
  }
  assert.deepEqual(riskIds('高'), ['G-1'], '风险视图 severity 命中')
  assert.deepEqual(riskIds('日志缺失'), ['G-2'], '风险视图 evidence 命中')

  // 占位与帮助文案覆盖新增字段，并保留原有字段
  const tree = mount(loadClient(READY_STATE()), {})({})
  const search = elementsByClass(tree, 'pbp-search')[0]
  assert.ok(search, '有卡片时必须渲染搜索框')
  const placeholder = String(search.props.placeholder)
  for (const word of ['ID', '标题', '备注', '严重度', '证据', '工作流', '验收标准']) {
    assert.match(placeholder, new RegExp(word), `占位文案必须提到${word}`)
  }
  const help = String(search.props.title)
  for (const word of ['severity', 'evidence', 'area', 'criteria']) {
    assert.match(help, new RegExp(word), `帮助文案必须说明可搜索 ${word}`)
  }
  assert.equal(search.props['aria-label'], '搜索看板卡片')
})

test('DEC-044 交互：文档来源页签可切入切出、只读不写服务端不重新拉取，后端解析的 decision 卡照常进待裁决列', async () => {
  const requests = []
  const diagnostics = docsDiagnosticsFixture()
  const board = {
    rev: 9,
    items: [
      { id: 'STAGE-1', kind: 'stage', title: '需求', derived: { status: 'done', lane: 'done' } },
      { id: 'DEC-01', kind: 'decision', title: '待拍板的事项', derived: { lane: 'decision' }, anchor: { doc: 'docs/04_待裁决.md', line: 5 } }
    ],
    groups: []
  }
  const app = createInteractivePanel(async (url, init) => {
    requests.push({ url: String(url), method: init.method || 'GET' })
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '文档项目', root: 'E:/p1', available: true }] } }
    }
    if (url.includes('/project-board/board')) return { status: 200, body: { ok: true, board, diagnostics } }
    return { status: 404, body: { ok: false } }
  })
  const tab = (mode) => elementsByClass(app.getTree(), 'pbp-viewtab').find((el) => el.props['data-view'] === mode)
  try {
    await flush()
    await flush()
    assert.deepEqual(elementsByClass(app.getTree(), 'pbp-viewtab').map((el) => el.props['data-view']), ['stage', 'area', 'risk', 'docs'])
    assert.equal(elementsByClass(app.getTree(), 'pbp-docs').length, 0, '默认 stage 视图不渲染文档来源')
    // 04 bullet 未决项由后端解析为 decision 卡：前端按普通行动卡渲染进待裁决列
    const decisionCard = elementsByClass(app.getTree(), 'pbp-card').find((el) => el.props['data-card-id'] === 'DEC-01')
    assert.ok(decisionCard, '后端解析的 decision 卡必须照常渲染')
    assert.match(texts(decisionCard).join(' '), /待拍板的事项/)
    assert.match(texts(decisionCard).join(' '), /原始队列：待裁决/)
    assert.equal(texts(tab('docs')).join(''), '文档来源 (47)')

    const boardGets = requests.filter((r) => r.url.includes('/project-board/board')).length
    tab('docs').props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'docs')
    assert.equal(elementsByClass(app.getTree(), 'pbp-vstack')[0].props['data-active-view'], 'docs')
    assert.equal(elementsByClass(app.getTree(), 'pbp-docs')[0].props['data-docs-view'], 'present')
    assert.equal(elementsByClass(app.getTree(), 'pbp-docrow').length, 47)
    assert.equal(elementsByClass(app.getTree(), 'pbp-row').length, 0, '文档来源视图不渲染行动矩阵')
    assert.equal(elementsByClass(app.getTree(), 'pbp-card').length, 0)
    assert.match(textOfClass(app.getTree(), 'pbp-sub'), /文档来源 47 份/)

    tab('stage').props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'stage')
    assert.equal(elementsByClass(app.getTree(), 'pbp-docs').length, 0)
    assert.ok(elementsByClass(app.getTree(), 'pbp-card').find((el) => el.props['data-card-id'] === 'DEC-01'), '切回后 decision 卡仍在')

    assert.equal(requests.some((r) => r.method !== 'GET'), false, '文档来源视图只读：切入/切出不得写服务端')
    assert.equal(requests.filter((r) => r.url.includes('/project-board/board')).length, boardGets, '切入/切出文档来源不重新拉取看板')
  } finally {
    app.dispose()
  }
})

test('DEC-045 卡片详情：只读字段、来源上下文与目标行标记、复制降级、Esc/关闭清理且无写请求', async () => {
  const requests = []
  const sourceLines = [2, 3, 4, 5, 6, 7, 8].map((no) => ({
    no,
    text: no === 5 ? '| W-1 | 金额为空时拒绝提交 | 验收记录甲乙 |' : `第 ${no} 行原文`
  }))
  const board = {
    rev: 10,
    items: [
      { id: 'STAGE-1', kind: 'stage', title: '开发', derived: { status: 'done', lane: 'done' } },
      {
        id: 'W-1',
        kind: 'wbs',
        title: '订单校验完整标题',
        anchor: { doc: 'docs/31_x.md', line: 5 },
        derived: { status: 'partial', lane: 'todo', area: '订单工作流', criteria: '金额为空时拒绝提交', evidence: '验收记录甲乙' },
        overlay: { lane: 'doing', note: '已和产品确认' }
      },
      { id: 'DEC-01', kind: 'decision', title: '待拍板的事项', anchor: { doc: 'docs/04_x.md', line: 2 }, derived: { status: 'pending', lane: 'decision' } }
    ],
    groups: []
  }
  const app = createInteractivePanel(async (url, init) => {
    requests.push({ url: String(url), method: init.method || 'GET' })
    if (url.includes('/project-board/projects')) {
      return { status: 200, body: { ok: true, projects: [{ id: 'p1', name: '详情项目', root: 'E:/p1', available: true }] } }
    }
    if (url.includes('/project-board/board')) return { status: 200, body: { ok: true, board } }
    if (url.includes('/project-board/source')) {
      return { status: 200, body: { ok: true, doc: 'docs/31_x.md', line: 5, lines: sourceLines, total: 20 } }
    }
    return { status: 404, body: { ok: false } }
  })
  try {
    await flush()
    await flush()
    const cards = elementsByClass(app.getTree(), 'pbp-card')
    assert.equal(cards.length, 2, 'stage 视图应渲染 wbs/decision 两张行动卡（issue 在风险视图）')
    for (const card of cards) {
      const btn = elementsByClass(card, 'pbp-dbtn')[0]
      assert.ok(btn, `${card.props['data-card-id']} 必须有详情入口`)
      assert.match(String(btn.props['aria-label']), /详情/)
    }
    const open = (id) => {
      const card = elementsByClass(app.getTree(), 'pbp-card').find((el) => el.props['data-card-id'] === id)
      assert.ok(card, `找不到卡片 ${id}`)
      elementsByClass(card, 'pbp-dbtn')[0].props.onClick({ stopPropagation() {} })
    }
    const field = (name) => {
      const el = elementsByClass(app.getTree(), 'pbp-dfield').find((row) => row.props['data-field'] === name)
      return el ? texts(el).join('') : ''
    }

    open('W-1')
    const dialogEl = elementsByClass(app.getTree(), 'pbp-detail')[0]
    assert.ok(dialogEl, '点击详情必须打开抽屉')
    assert.equal(dialogEl.props.role, 'dialog')
    assert.equal(dialogEl.props['aria-modal'], 'true')
    assert.equal(dialogEl.props['data-detail-for'], 'W-1')
    assert.match(field('title'), /订单校验完整标题/)
    assert.match(field('status'), /部分就绪/)
    assert.match(field('status'), /partial/)
    assert.match(field('lane'), /待开始/)
    assert.match(field('override'), /进行中/)
    assert.match(field('override'), /已和产品确认/)
    assert.match(field('area'), /订单工作流/)
    assert.match(field('criteria'), /金额为空时拒绝提交/)
    assert.match(field('evidence'), /验收记录甲乙/)
    assert.match(field('severity'), /文档未提供/)
    assert.match(field('cost'), /文档未提供/)
    assert.match(field('why'), /文档未提供/)
    assert.match(field('related'), /文档未提供/)
    assert.match(field('anchor'), /docs\/31_x\.md:5/)

    const sourceReq = requests.find((r) => r.url.includes('/project-board/source'))
    assert.ok(sourceReq, '打开详情必须请求只读 /project-board/source')
    assert.equal(sourceReq.method, 'GET')
    const srcUrl = new URL(sourceReq.url)
    assert.equal(srcUrl.searchParams.get('project'), 'p1')
    assert.equal(srcUrl.searchParams.get('doc'), 'docs/31_x.md')
    assert.equal(srcUrl.searchParams.get('line'), '5')
    assert.equal(srcUrl.searchParams.get('context'), '3')

    await flush()
    const sourceBox = elementsByClass(app.getTree(), 'pbp-dsource')[0]
    assert.equal(sourceBox.props['data-source-state'], 'ready')
    const lineEls = elementsByClass(app.getTree(), 'pbp-srcline')
    assert.equal(lineEls.length, 7, 'line=5、context=3 应返回 2..8 共 7 行')
    const anchorLines = lineEls.filter((el) => el.props['data-anchor'] === 'true')
    assert.equal(anchorLines.length, 1, '目标行必须有唯一可辨识标记')
    assert.equal(anchorLines[0].props['data-line-no'], '5')
    assert.match(texts(anchorLines[0]).join(''), /金额为空时拒绝提交/)
    assert.match(texts(app.getTree()).join(' '), /全文 20 行/)

    // 剪贴板不可用时只提示手动复制，不抛错、不写服务端
    const copyBtn = elementsByClass(app.getTree(), 'pbp-btn').find((el) => el.props['data-action'] === 'copy-anchor')
    assert.ok(copyBtn, '详情抽屉必须有复制路径:行号按钮')
    copyBtn.props.onClick()
    const copyMsg = elementsByClass(app.getTree(), 'pbp-dcopymsg')
    assert.equal(copyMsg.length, 1, '复制后必须有结果提示（不可用时降级提示手动复制）')
    assert.match(texts(copyMsg[0]).join(' '), /已复制|手动复制/)
    assert.match(texts(copyMsg[0]).join(' '), /docs\/31_x\.md:5/)
    assert.equal(requests.every((r) => r.method === 'GET'), true, '打开详情/复制/原文读取都必须是只读 GET')
    assert.equal(requests.some((r) => /\/project-board\/(move|patch|undo|import|bind|unbind)/.test(r.url)), false, '详情不得触发任何写请求')

    // Esc 关闭抽屉：只清前端状态，不再发任何请求
    const beforeClose = requests.length
    dialogEl.props.onKeyDown({ key: 'Escape', stopPropagation() {} })
    assert.equal(elementsByClass(app.getTree(), 'pbp-detail').length, 0, 'Esc 必须关闭详情')
    assert.equal(elementsByClass(app.getTree(), 'pbp-detail-overlay').length, 0)
    assert.equal(requests.length, beforeClose, '关闭详情不得发请求')

    // 关闭按钮
    open('W-1')
    assert.ok(elementsByClass(app.getTree(), 'pbp-detail')[0])
    const closeBtn = collect(app.getTree(), (el) => el.props && el.props['data-action'] === 'close-detail')[0]
    assert.ok(closeBtn)
    closeBtn.props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-detail').length, 0, '关闭按钮必须关闭详情')

    // 根容器 Esc
    open('W-1')
    assert.ok(elementsByClass(app.getTree(), 'pbp-detail')[0])
    elementsByClass(app.getTree(), 'pbp-root')[0].props.onKeyDown({ key: 'Escape' })
    assert.equal(elementsByClass(app.getTree(), 'pbp-detail').length, 0, '根容器 Esc 也必须关闭详情')
    assert.equal(requests.every((r) => r.method === 'GET'), true)
  } finally {
    app.dispose()
  }
})

test('DEC-045 详情降级：404/业务错误/无锚点均保留来源并局部降级，切项目/刷新清理详情', async () => {
  const requests = []
  const boardById = {
    p1: {
      rev: 11,
      items: [
        { id: 'STAGE-1', kind: 'stage', title: '开发', derived: { status: 'done', lane: 'done' } },
        { id: 'G-1', kind: 'issue', title: '压测超时风险', anchor: { doc: 'docs/15_x.md', line: 4 }, derived: { status: 'missing', lane: 'todo', severity: '高', evidence: '压测超时' }, overlay: { note: '人工补充' } },
        { id: 'W-2', kind: 'wbs', title: '越界来源卡', anchor: { doc: 'docs/99_x.md', line: 1 }, derived: { status: 'missing', lane: 'todo' } },
        { id: 'DEC-02', kind: 'decision', title: '缺行号裁决', anchor: { doc: 'docs/04_x.md' }, derived: { status: 'pending', lane: 'decision' } },
        { id: 'DEC-03', kind: 'decision', title: '无锚点裁决', derived: { status: 'pending', lane: 'decision' } }
      ],
      groups: []
    },
    p2: {
      rev: 12,
      items: [
        { id: 'STAGE-1', kind: 'stage', title: '交付', derived: { status: 'done', lane: 'done' } },
        { id: 'B-1', kind: 'wbs', title: '乙项目卡片', derived: { status: 'missing', lane: 'todo' } }
      ],
      groups: []
    }
  }
  const app = createInteractivePanel(async (url, init) => {
    requests.push({ url: String(url), method: init.method || 'GET' })
    if (url.includes('/project-board/projects')) {
      return {
        status: 200,
        body: {
          ok: true,
          projects: [
            { id: 'p1', name: '甲项目', root: 'E:/p1', available: true },
            { id: 'p2', name: '乙项目', root: 'E:/p2', available: true }
          ]
        }
      }
    }
    if (url.includes('/project-board/board')) {
      const id = new URL(String(url)).searchParams.get('project')
      return { status: 200, body: { ok: true, board: boardById[id] || boardById.p1 } }
    }
    if (url.includes('/project-board/source')) {
      const doc = new URL(String(url)).searchParams.get('doc')
      if (doc === 'docs/15_x.md') return { status: 404, body: { ok: false, code: 'doc_not_found', message: '文档不存在' } }
      if (doc === 'docs/99_x.md') return { status: 200, body: { ok: false, code: 'doc_outside_docs', message: '文档路径不在允许的项目文档目录内' } }
    }
    return { status: 404, body: { ok: false } }
  })
  try {
    await flush()
    await flush()
    const open = (id) => {
      const card = elementsByClass(app.getTree(), 'pbp-card').find((el) => el.props['data-card-id'] === id)
      assert.ok(card, `找不到卡片 ${id}`)
      elementsByClass(card, 'pbp-dbtn')[0].props.onClick({ stopPropagation() {} })
    }
    const field = (name) => {
      const el = elementsByClass(app.getTree(), 'pbp-dfield').find((row) => row.props['data-field'] === name)
      return el ? texts(el).join('') : ''
    }
    const sourceState = () => elementsByClass(app.getTree(), 'pbp-dsource')[0].props['data-source-state']
    const close = () => {
      const btn = collect(app.getTree(), (el) => el.props && el.props['data-action'] === 'close-detail')[0]
      if (btn) btn.props.onClick()
    }

    // 风险卡在独立风险视图渲染；先切到风险视图再打开详情
    const tab = (mode) => elementsByClass(app.getTree(), 'pbp-viewtab').find((el) => el.props['data-view'] === mode)
    tab('risk').props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'risk')

    // 1) 404：降级为“后端不支持”，抽屉仍展示完整字段与来源 anchor
    open('G-1')
    await flush()
    assert.equal(sourceState(), 'unsupported')
    assert.match(texts(elementsByClass(app.getTree(), 'pbp-dsource')[0]).join(' '), /原文上下文不可用/)
    assert.match(field('severity'), /高/)
    assert.match(field('evidence'), /压测超时/)
    assert.match(field('override'), /人工补充/)
    assert.match(field('anchor'), /docs\/15_x\.md:4/)
    assert.equal(elementsByClass(app.getTree(), 'pbp-detail').length, 1, '原文失败不能关闭抽屉')
    close()
    assert.equal(elementsByClass(app.getTree(), 'pbp-detail').length, 0)

    // 切回流程视图继续验证行动卡
    tab('stage').props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-root')[0].props['data-view'], 'stage')

    // 2) 业务错误（200 + ok:false）：显示后端原因并降级
    open('W-2')
    await flush()
    assert.equal(sourceState(), 'error')
    assert.match(texts(elementsByClass(app.getTree(), 'pbp-dsource')[0]).join(' '), /文档路径不在允许的项目文档目录内/)
    assert.match(field('anchor'), /docs\/99_x\.md:1/)
    close()

    // 3) 缺行号 / 缺路径：不发 /source，仅显示 anchor 并说明原因
    const before = requests.filter((r) => r.url.includes('/project-board/source')).length
    open('DEC-02')
    assert.equal(sourceState(), 'unavailable')
    assert.match(texts(elementsByClass(app.getTree(), 'pbp-dsource')[0]).join(' '), /缺少可用的来源行号/)
    assert.match(field('anchor'), /docs\/04_x\.md/)
    assert.match(field('why'), /文档未提供/)
    close()
    open('DEC-03')
    assert.equal(sourceState(), 'unavailable')
    assert.match(texts(elementsByClass(app.getTree(), 'pbp-dsource')[0]).join(' '), /缺少来源路径/)
    assert.equal(field('anchor'), '来源（anchor）：文档未提供')
    const after = requests.filter((r) => r.url.includes('/project-board/source')).length
    assert.equal(after, before, '无有效锚点时不得请求 /source')
    close()

    // 4) 切项目清理详情并加载新项目，不残留旧抽屉
    open('W-2')
    assert.ok(elementsByClass(app.getTree(), 'pbp-detail')[0])
    elementsByClass(app.getTree(), 'pbp-pbtn')[0].props.onClick()
    const target = collect(app.getTree(), (el) => el.props?.className === 'pbp-mitem')
      .find((el) => texts(el).join(' ').includes('乙项目'))
    assert.ok(target)
    target.props.onClick()
    await flush()
    await flush()
    assert.equal(elementsByClass(app.getTree(), 'pbp-detail').length, 0, '切换项目必须关闭详情')
    assert.match(texts(app.getTree()).join(' '), /乙项目卡片/)

    // 5) 刷新清理详情
    elementsByClass(app.getTree(), 'pbp-pbtn')[0].props.onClick()
    const back = collect(app.getTree(), (el) => el.props?.className === 'pbp-mitem')
      .find((el) => texts(el).join(' ').includes('甲项目'))
    assert.ok(back)
    back.props.onClick()
    await flush()
    await flush()
    open('W-2')
    assert.ok(elementsByClass(app.getTree(), 'pbp-detail')[0])
    const refreshBtn = findAllButtons(app.getTree()).find((el) => texts(el).join('') === '刷新')
    assert.ok(refreshBtn, '必须有刷新按钮')
    refreshBtn.props.onClick()
    assert.equal(elementsByClass(app.getTree(), 'pbp-detail').length, 0, '刷新必须关闭详情')
    await flush()
    await flush()
    assert.equal(requests.every((r) => r.method === 'GET'), true, '详情打开/降级/关闭全过程无写请求')
  } finally {
    app.dispose()
  }
})

function findAllButtons(node, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { for (const child of node) findAllButtons(child, out); return out }
  if (typeof node.type === 'function') { findAllButtons(node.type(node.props ?? {}), out); return out }
  if (node.type === 'button') out.push(node)
  for (const child of (node.children ?? [])) findAllButtons(child, out)
  return out
}
