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

test('矩阵只显示真实流程节点：不得出现「未归属阶段」兜底行', () => {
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
  const out = texts(mount(mod, {})({})).join(' ')
  assert.equal(/未归属/.test(out), false, '未归属行是开发期产物，用户界面不应出现')
  assert.match(out, /调研/, '真实阶段仍要渲染')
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
  assert.equal(/A-1/.test(out), false, '无 stage 的卡片不再进矩阵（已取消兜底行）')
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

/** 非节点卡：靠 derived.stage 找行，找不到就进未归属（未归属不渲染）。 */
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
  assert.equal(rows.length, 8,
    `节点卡应派生 8 行，实际 ${rows.length} 行：${rows.map((row) => row.no).join(',')}`)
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

  const all = texts(tree).join(' ')
  assert.equal(all.includes('幽灵 07 卡'), false,
    'STAGE-7 的卡应进未归属，且未归属不渲染')
  assert.equal(all.includes('无阶段归属卡'), false,
    '无 derived.stage 的卡应进未归属，且未归属不渲染')
  assert.equal(all.includes('未归属'), false, '界面不得出现未归属兜底行')
  assert.equal(rows.some((row) => row.unassigned), false, '渲染出的行里不得有未归属行')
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

test('3.1.0 深度优化 UI：Drift 提示与同步复用、已完成/未映射抽屉、搜索与解绑按钮', async () => {
  const requests = []
  let boardGetCount = 0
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
      return { status: 200, body: { ok: true, board: serverBoard, drift: { checked: true, hasDrift: true } } }
    }
    if (url.includes('/project-board/import')) {
      return { status: 200, body: { ok: true, rev: 2, noop: false, items: 4, board: { ...serverBoard, rev: 2 } } }
    }
    if (url.includes('/project-board/unbind')) {
      return { status: 200, body: { ok: true, removed: 'p1' } }
    }
    return { status: 404, body: { ok: false } }
  })

  try {
    await flush()
    await flush()

    // 1) 默认显示 drift 提醒，且「已完成卡」「无阶段卡」未展开前不在渲染树里
    const baseText = texts(app.getTree()).join(' ')
    assert.match(baseText, /检测到文档目录已有新改动/)
    assert.equal(baseText.includes('已完成卡'), false)
    assert.equal(baseText.includes('无阶段卡'), false)

    // 2) 点击「立即同步文档」直接复用 import 返回的 board，不额外再发 GET /board
    const beforeGets = boardGetCount
    const syncBtn = findByText(elementsByClass(app.getTree(), 'pbp-drift')[0], '立即同步文档')
    syncBtn.props.onClick()
    await flush()
    assert.equal(boardGetCount, beforeGets, 'import 返回 board 后不应重复 GET /board')
    assert.equal(elementsByClass(app.getTree(), 'pbp-drift').length, 0, '同步后应消除 drift 提醒')
    assert.match(texts(app.getTree()).join(' '), /rev 2/)

    // 3) 打开「已完成 (1)」和「未映射 (1)」抽屉可见对应卡片
    const doneChip = collect(app.getTree(), (el) => el.props?.className === 'pbp-chip' && texts(el).join('').includes('已完成'))[0]
    doneChip.props.onClick()
    const unmappedChip = collect(app.getTree(), (el) => el.props?.className === 'pbp-chip' && texts(el).join('').includes('未映射'))[0]
    unmappedChip.props.onClick()
    const drawerText = texts(app.getTree()).join(' ')
    assert.match(drawerText, /已完成卡/)
    assert.match(drawerText, /无阶段卡/)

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
