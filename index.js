import { existsSync, readFileSync, statSync, unlinkSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TextDecoder } from 'node:util'
import { buildBoard, buildBoardDiagnostics, emptyBoardDiagnostics, loadManifest, resolveProjectPaths } from './scripts/import-board.mjs'
import { scaffoldDocs } from './scripts/scaffold-docs.mjs'
import { mergeProjects, readRegistry, registryPath, uniqueProjectId, updateRegistry } from './scripts/project-registry.mjs'
import { inspectPathContainment } from './scripts/path-guard.mjs'
import { importIntoBoard, moveItem, patchItem, readBoardStrict, undoBoard } from './scripts/board-store.mjs'
import { createExpertAdvisor, createStageTracker, createAdvisorHttpHandler, isDelegatedCaller, detectStageInvocation, formatAutoConsultationMessage, ADVISOR_STAGES } from './scripts/expert-advisor.mjs'

/** Agency 的专家发现/召唤/团队管理工具；子代理/专家会话不得继续委派专家。 */
const AGENCY_CONTROL_TOOLS = new Set([
  'summon_expert', 'summon_experts', 'summon_expert_team', 'get_expert_team', 'list_experts', 'list_expert_teams', 'propose_custom_expert', 'propose_expert_team'
])

/**
 * 包根与技能目录自检（J1）。
 *
 * preset 里 `skill-filesystem.customSkillDirs` 走的是 `!!js … createRequire(baseUrl)`，
 * 它依赖 Loader 把 `baseUrl` 锚在 profile 目录。那条链一旦断，技能会整包消失、只留装配错误。
 * 这里用不依赖 baseUrl 的 `import.meta.url` 独立算一次目标目录，把「目录在不在、5 个技能齐不齐」
 * 变成装配期可见的结论：stderr 一行 + 只读路由 `/project-board/health`。
 */
const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url))
const EXPECTED_SKILLS = ['project-intake', 'project-dev-flow', 'project-docs', 'project-acceptance', 'project-case-distill']

function inspectSkillsDir() {
  const dir = join(PACKAGE_ROOT, 'skills')
  const found = []
  const missing = []
  for (const name of EXPECTED_SKILLS) {
    try {
      if (statSync(join(dir, name, 'SKILL.md')).isFile()) found.push(name)
      else missing.push(name)
    } catch {
      missing.push(name)
    }
  }
  return { ok: missing.length === 0, dir, found, missing }
}

export const name = '@yitian951012/dsh-project-dev-flow'
export const inject = ['tools']

const DEFAULT_DOCS = 'docs'
const DEFAULT_BOARD_REL = '.dsh/project-board/board.json'
const OUTSIDE_BOARD_MESSAGE = '解析出的 board 路径越出项目根目录，已拒绝写入；请检查 .dsh/project-board/manifest.json 或 projects.json 的 board'
const OPEN_LIMIT = 40
const SOURCE_MAX_BYTES = 2 * 1024 * 1024
const SOURCE_DEFAULT_CONTEXT = 3
const SOURCE_MAX_CONTEXT = 20
const SOURCE_MAX_RETURN_LINES = SOURCE_MAX_CONTEXT * 2 + 1

const posixPath = (p) => p.split('\\').join('/')

/**
 * 绑定/读取统一解析：在 resolveProjectPaths 之上加 D3 启发与 docsSource。
 * 校验、预览、铺底、注册表与后续读取都只认这个结论，避免 docs/ 与 manifest 两套。
 */
function resolveBinding(root, options = {}) {
  const absRoot = resolve(root)
  const explicitDocs = typeof options.docs === 'string' && options.docs.trim() ? options.docs.trim() : null
  const explicitBoard = typeof options.board === 'string' && options.board.trim() ? options.board.trim() : null
  const paths = resolveProjectPaths(absRoot, {
    docs: explicitDocs ?? undefined,
    board: explicitBoard ?? undefined
  })

  let docs = paths.docs
  let docsSource = paths.docsSource
  let notice = paths.notice

  if (explicitDocs) {
    const absDocs = resolve(absRoot, explicitDocs)
    const defaultDocs = resolve(absRoot, DEFAULT_DOCS)
    const manifestDocs = paths.manifestDocs
    // D3：显式 docs 恰为默认目录、而清单 docsRoot 指向别处 → 视为“旧绑定写死的默认值”。
    if (absDocs === defaultDocs && manifestDocs && manifestDocs !== absDocs && paths.manifestState === 'ok' && paths.manifestDocsSafe) {
      if (existsSync(manifestDocs)) {
        docs = manifestDocs
        docsSource = 'manifest'
        notice = {
          code: 'docs_binding_default',
          message: `旧绑定的 docs 指向默认目录，但 manifest.docsRoot 指向 ${posixPath(relative(absRoot, manifestDocs))}；已按清单为准`
        }
      } else if (existsSync(absDocs)) {
        docs = absDocs
        docsSource = 'explicit'
        notice = {
          code: 'manifest_docs_missing',
          message: `manifest.docsRoot 指向的目录不存在（${posixPath(relative(absRoot, manifestDocs))}），已保留显式文档目录`
        }
      } else {
        // 两边目录都不存在：按清单建（铺底会创建），避免把清单意图改成默认目录。
        docs = manifestDocs
        docsSource = 'manifest'
      }
    }
  }
  // 清单路径越界比 docs 启发更严重：优先暴露安全类 notice。
  if (paths.notice?.code === 'manifest_path_outside_root') notice = paths.notice
  // 最终 board 真的在 root 外（例如显式 projects[].board 越界）：给专用 notice，读写都拒绝。
  if (paths.boardOutsideRoot && !notice) {
    notice = { code: 'board_path_outside_root', message: '解析出的 board 路径越出项目根目录，读写已拒绝' }
  }
  if (paths.docsOutsideRoot && !notice) {
    notice = { code: 'docs_path_outside_root', message: '解析出的 docs 路径越出项目根目录，已拒绝读取与绑定' }
  }

  return {
    docs,
    board: paths.board,
    docsSource,
    notice,
    manifestState: paths.manifestState,
    manifestError: paths.manifestError,
    manifestPathsSafe: paths.manifestPathsSafe,
    boardOutsideRoot: paths.boardOutsideRoot,
    docsOutsideRoot: paths.docsOutsideRoot
  }
}

/** 把 binding 的解析结论转成响应 notices（code/message/id），供 /projects 与 /board 共用。 */
function bindingNotices(binding, id = null) {
  const out = []
  if (binding?.notice) out.push({ code: binding.notice.code, message: binding.notice.message, id })
  if (binding?.manifestState === 'invalid') {
    out.push({
      code: 'manifest_invalid',
      message: `项目清单无效：${binding.manifestError || '结构不合法或 schemaVersion 不等于 1'}；已回退默认路径，导入将被拒绝`,
      id
    })
  }
  return out
}

/** 项目注册表归一化：只认绝对路径；重复 id / 相对路径都变成可读错误，不抛。 */
export function normalizeProjects(config) {
  const raw = Array.isArray(config?.projects) ? config.projects : []
  const errors = []
  const notices = []
  // 注册表读坏时保留原因：否则项目静默消失，用户只看到空列表（3.4.1）。
  if (typeof config?.registryError === 'string' && config.registryError) {
    errors.push({ index: -1, code: 'registry_unreadable', message: config.registryError })
  }
  const seen = new Set()
  const projects = []

  for (let index = 0; index < raw.length; index += 1) {
    const entry = raw[index]
    if (!entry || typeof entry !== 'object') {
      errors.push({ index, code: 'invalid_entry', message: '项目条目不是对象' })
      continue
    }
    const rawRoot = typeof entry.root === 'string' ? entry.root.trim() : ''
    if (!rawRoot) { errors.push({ index, code: 'missing_root', message: '缺少 root（项目绝对路径）' }); continue }
    if (!isAbsolute(rawRoot)) {
      errors.push({ index, code: 'relative_root', message: `root 不是绝对路径：${rawRoot}` })
      continue
    }

    const absRoot = resolve(rawRoot)
    // id 可从目录名派生：配置里就不必写 `- id:` 行（patch 校验器会把任意缩进的 `- id:` 当插件项）。
    const derived = absRoot.split(/[\\/]/).pop() || `project-${index}`
    const id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : derived
    if (seen.has(id)) { errors.push({ index, code: 'duplicate_id', message: `项目 id 重复：${id}` }); continue }
    seen.add(id)

    const binding = resolveBinding(absRoot, { docs: entry.docs, board: entry.board })
    for (const item of bindingNotices(binding, id)) notices.push({ index, ...item })

    projects.push({
      id,
      name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : derived,
      root: absRoot,
      docs: binding.docs,
      board: binding.board,
      // 内部标记：真实路径越界时拒绝读写/铺底（不进入 /projects 响应）。
      boardOutsideRoot: binding.boardOutsideRoot === true,
      docsOutsideRoot: binding.docsOutsideRoot === true
    })
  }

  return { projects, errors, notices, fallbackToWorkspace: config?.fallbackToWorkspace !== false }
}

export function resolveProject(config, idOrRoot) {
  const normalized = normalizeProjects(config)
  if (!idOrRoot) return { ok: false, code: 'missing_project', message: '缺少 project 参数' }
  const hit = normalized.projects.find((p) => p.id === idOrRoot)
    ?? normalized.projects.find((p) => resolve(p.root) === resolve(String(idOrRoot)))
  if (!hit) {
    return {
      ok: false,
      code: 'unknown_project',
      message: `没有配置这个项目：${idOrRoot}`,
      hint: '在插件设置的 projects 里加一条 { id, root }，root 用绝对路径'
    }
  }
  return { ok: true, project: hit }
}

function readBoardFile(file) {
  const res = readBoardStrict(file)
  if (res.ok) return { ok: true, board: res.board, file: res.file }
  return { ok: false, code: res.code, message: res.message, file: res.file }
}

/** 兼容旧调用与直接传 root：穿透 manifest.json 的自定义 boardPath / docsRoot。 */
export function readBoard(root) {
  if (typeof root !== 'string' || root.length === 0) {
    return { ok: false, code: 'missing_root', message: 'workspace 必须是工作区根目录的绝对路径' }
  }
  const paths = resolveProjectPaths(resolve(root))
  if (paths.boardOutsideRoot) {
    return { ok: false, status: 422, code: 'manifest_path_outside_root', message: OUTSIDE_BOARD_MESSAGE, file: paths.board }
  }
  const read = readBoardFile(paths.board)
  if (read.ok) return read
  if (read.code === 'no_board') {
    return { ...read, message: `没有看板数据：${paths.boardRel} 不存在`, hint: `先跑：node scripts/import-board.mjs --root "${paths.root}"` }
  }
  return read
}

/**
 * 宿主按「无损 JSON」校验工具返回值：对象里带 undefined、数组里带 NaN/Infinity 都会被拒收。
 * 工具返回值一律过这里，避免某个可选字段缺省时整次调用失败（缺陷 D1）。
 */
export function losslessJson(value) {
  if (Array.isArray(value)) return value.map((item) => losslessJson(item))
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) continue
      out[key] = losslessJson(item)
    }
    return out
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return null
  return value
}

export function summarizeBoard(board) {
  const items = (Array.isArray(board?.items) ? board.items : []).filter((i) => i && typeof i === 'object')
  const actions = items.filter((i) => i.kind !== 'stage' && i.kind !== 'gate' && i.kind !== 'issue')
  const risks = items.filter((i) => i.kind === 'issue')
  const laneOf = (it) => it.overlay?.lane ?? it.derived?.lane ?? 'todo'
  const open = actions.filter((i) => laneOf(i) !== 'done')
  const lanes = {}
  for (const it of actions) lanes[laneOf(it)] = (lanes[laneOf(it)] ?? 0) + 1
  const riskLanes = {}
  for (const it of risks) riskLanes[laneOf(it)] = (riskLanes[laneOf(it)] ?? 0) + 1
  return losslessJson({
    schemaVersion: board?.schemaVersion,
    rev: board?.rev ?? 0,
    sourceSha: board?.source?.sha ?? '',
    // 行动口径与矩阵/风险视图一致：节点不进 lanes，issue 独立计 risks，不混入行动待办。
    counts: { total: items.length, lanes, risks: { total: risks.length, lanes: riskLanes } },
    groups: Array.isArray(board?.groups) ? board.groups : [],
    open: open.slice(0, OPEN_LIMIT).map((it) => ({
      id: it.id,
      kind: it.kind,
      title: it.title,
      lane: laneOf(it),
      note: it.overlay?.note ?? null,
      status: it.derived?.status ?? null,
      anchor: it.anchor ?? null
    })),
    truncated: open.length > OPEN_LIMIT
  })
}

/** 每个项目的轻量汇总：只读 board 头，按 (mtime, size) 缓存，避免 N 个项目反复读盘。 */
export function createProjectCatalog(config) {
  // config 可以是对象，也可以是“每次现算”的 provider：绑定成功后新项目要立刻可见，不依赖宿主重载。
  const configOf = typeof config === 'function' ? config : () => config
  const cache = new Map()
  const snapshot = () => normalizeProjects(configOf())

  const summaryOf = (project) => {
    if (project.boardOutsideRoot) {
      return {
        id: project.id,
        name: project.name,
        root: project.root,
        available: false,
        code: 'manifest_path_outside_root',
        message: OUTSIDE_BOARD_MESSAGE,
        hint: '请修正项目清单或绑定里的 board 路径，使真实落点位于项目根内'
      }
    }
    let stamp = '0:0'
    try {
      const st = statSync(project.board)
      stamp = `${st.mtimeMs}:${st.size}`
    } catch { /* 文件不存在，走可用性判断 */ }
    const hit = cache.get(project.board)
    if (hit && hit.stamp === stamp) return hit.value

    const read = readBoardFile(project.board)
    const value = read.ok
      ? {
          id: project.id,
          name: project.name,
          root: project.root,
          available: true,
          rev: read.board.rev ?? 0,
          counts: summarizeBoard(read.board).counts,
          groups: read.board.groups ?? []
        }
      : {
          id: project.id,
          name: project.name,
          root: project.root,
          available: false,
          code: read.code,
          message: read.code === 'no_board'
            ? `该项目还没有看板数据（${project.board}）`
            : read.message,
          hint: `node scripts/import-board.mjs --root "${project.root}"`
        }
    cache.set(project.board, { stamp, value })
    return value
  }

  const projects = () => {
    const normalized = snapshot()
    const raw = configOf()
    return {
      ok: true,
      fallbackToWorkspace: normalized.fallbackToWorkspace,
      configured: normalized.projects.length,
      // 宿主是否真的把 patch 行的 config 传进来了：0 个项目时要能区分「没配」和「没读到」。
      configReceived: Boolean(raw && typeof raw === 'object' && Object.keys(raw).length > 0),
      projects: normalized.projects.map(summaryOf),
      notices: normalized.notices,
      errors: normalized.errors
    }
  }

  const find = (id) => snapshot().projects.find((p) => p.id === id)

  return {
    get normalized() { return snapshot() },
    projects,
    find,
    summaryOf,
    cache
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  response.end(JSON.stringify(payload))
}

/** 原文只读窗口的整数查询参数：未提供用默认值，显式值必须是范围内十进制安全整数。 */
function parseSourceInteger(raw, fallback, min, max) {
  if (raw === null) return { ok: true, value: fallback }
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return { ok: false }
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < min || value > max) return { ok: false }
  return { ok: true, value }
}

function sourceFailure(status, code, message) {
  return { status, body: { ok: false, code, message } }
}

/**
 * 读取项目 docs 内某个文本文件的行窗口（只读，不写盘、不返回绝对路径）。
 * 路径先做词法边界，再由 inspectPathContainment 校验真实落点，拦截 ..、越界与 junction 穿透。
 */
function readSourceWindow(target, docParam, lineParam, contextParam) {
  if (docParam === null || docParam === undefined) return sourceFailure(400, 'missing_doc', '需要 doc 参数（相对项目根的文档路径）')
  if (typeof docParam !== 'string') return sourceFailure(400, 'invalid_doc', 'doc 必须是项目根内的相对文档路径')
  const rawDoc = docParam.trim()
  if (!rawDoc || rawDoc.includes('\0')) return sourceFailure(400, 'invalid_doc', 'doc 必须是项目根内的相对文档路径')
  if (isAbsolute(rawDoc)) return sourceFailure(400, 'absolute_doc', 'doc 必须是相对路径，不能是绝对路径')
  if (rawDoc.split(/[\\/]+/).includes('..')) return sourceFailure(400, 'doc_outside_docs', '文档路径不得越过项目文档目录')

  const parsedLine = parseSourceInteger(lineParam, 1, 1, Number.MAX_SAFE_INTEGER)
  if (!parsedLine.ok) return sourceFailure(400, 'invalid_line', 'line 必须是正整数')
  const parsedContext = parseSourceInteger(contextParam, SOURCE_DEFAULT_CONTEXT, 0, SOURCE_MAX_CONTEXT)
  if (!parsedContext.ok) return sourceFailure(400, 'invalid_context', `context 必须是 0 到 ${SOURCE_MAX_CONTEXT} 的整数`)

  const absRoot = resolve(target.root)
  const docsDir = resolve(target.docs ?? join(absRoot, DEFAULT_DOCS))
  const docsInRoot = inspectPathContainment(absRoot, docsDir)
  if (target.docsOutsideRoot === true || !docsInRoot.inside || !docsInRoot.lexicalInside) {
    return sourceFailure(400, 'doc_outside_docs', '文档路径不在允许的项目文档目录内')
  }
  let docsInfo
  try {
    docsInfo = statSync(docsDir)
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return sourceFailure(404, 'doc_not_found', '文档不存在')
    return sourceFailure(403, 'doc_unreadable', '文档目录不可读')
  }
  if (!docsInfo.isDirectory()) return sourceFailure(400, 'docs_not_directory', '项目文档目录不可用')

  const absDoc = resolve(absRoot, rawDoc)
  const docInDocs = inspectPathContainment(docsDir, absDoc)
  const docInRoot = inspectPathContainment(absRoot, absDoc)
  if (!docInDocs.inside || !docInDocs.lexicalInside || !docInRoot.inside || !docInRoot.lexicalInside) {
    return sourceFailure(400, 'doc_outside_docs', '文档路径不在允许的项目文档目录内')
  }

  let info
  try {
    info = statSync(absDoc)
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return sourceFailure(404, 'doc_not_found', '文档不存在')
    return sourceFailure(403, 'doc_unreadable', '文档不可读')
  }
  if (!info.isFile()) return sourceFailure(400, 'not_a_file', 'doc 指向的路径不是普通文件')
  if (info.size > SOURCE_MAX_BYTES) return sourceFailure(413, 'doc_too_large', `文档超过只读上限 ${SOURCE_MAX_BYTES} 字节`)

  let bytes
  try {
    bytes = readFileSync(absDoc)
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return sourceFailure(404, 'doc_not_found', '文档不存在')
    return sourceFailure(403, 'doc_unreadable', '文档不可读')
  }
  // stat 与读取之间文件仍可能变化：以实际读到的字节数再卡一次上限。
  if (bytes.length > SOURCE_MAX_BYTES) return sourceFailure(413, 'doc_too_large', `文档超过只读上限 ${SOURCE_MAX_BYTES} 字节`)
  if (bytes.includes(0)) return sourceFailure(400, 'doc_not_text', 'doc 必须是 UTF-8 文本文件')
  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return sourceFailure(400, 'doc_not_text', 'doc 必须是 UTF-8 文本文件')
  }

  // 统一 LF/CRLF/CR；文件末尾的换行是行终止符，不额外算一个空行。
  const allLines = text === '' ? [] : text.split(/\r\n|\n|\r/)
  if (allLines.length > 0 && /(?:\r\n|\n|\r)$/.test(text)) allLines.pop()
  const total = allLines.length
  const line = total === 0 ? 0 : Math.min(Math.max(parsedLine.value, 1), total)
  const context = parsedContext.value
  let lines = []
  if (total > 0) {
    const start = Math.max(1, line - context)
    const end = Math.min(total, line + context, start + SOURCE_MAX_RETURN_LINES - 1)
    lines = allLines.slice(start - 1, end).map((textLine, index) => ({ no: start + index, text: textLine }))
  }
  return {
    status: 200,
    body: {
      ok: true,
      doc: posixPath(relative(absRoot, absDoc)),
      line,
      lines,
      total
    }
  }
}

function resolveBoardTarget(catalog, input, allowDefault = false) {
  const projectId = typeof input?.project === 'string' ? input.project.trim() : ''
  const rawRoot = typeof input?.workspace === 'string'
    ? input.workspace.trim()
    : (typeof input?.root === 'string' ? input.root.trim() : '')

  if (projectId) {
    const project = catalog.find(projectId)
    if (!project) return { ok: false, status: 404, code: 'unknown_project', message: `没有配置这个项目：${projectId}` }
    return {
      ok: true,
      projectId: project.id,
      root: project.root,
      docs: project.docs,
      boardPath: project.board,
      boardOutsideRoot: project.boardOutsideRoot === true,
      docsOutsideRoot: project.docsOutsideRoot === true,
      notices: catalog.normalized.notices.filter((n) => n.id === project.id)
    }
  }
  if (rawRoot) {
    if (!isAbsolute(rawRoot)) return { ok: false, status: 400, code: 'relative_root', message: `workspace 必须是绝对路径：${rawRoot}` }
    const absRoot = resolve(rawRoot)
    // 与 project 分支、绑定校验、CLI 共用同一解析：显式 > manifest > 默认。
    const binding = resolveBinding(absRoot)
    return {
      ok: true,
      projectId: null,
      root: absRoot,
      docs: binding.docs,
      boardPath: binding.board,
      boardOutsideRoot: binding.boardOutsideRoot === true,
      docsOutsideRoot: binding.docsOutsideRoot === true,
      notices: bindingNotices(binding)
    }
  }
  if (allowDefault) {
    const first = catalog.normalized.projects[0]
    if (!first) return { ok: false, status: 404, code: 'no_projects', message: '还没有配置项目', hint: '在插件配置或面板中绑定项目' }
    return {
      ok: true,
      projectId: first.id,
      root: first.root,
      docs: first.docs,
      boardPath: first.board,
      boardOutsideRoot: first.boardOutsideRoot === true,
      docsOutsideRoot: first.docsOutsideRoot === true,
      notices: catalog.normalized.notices.filter((n) => n.id === first.id)
    }
  }
  return { ok: false, status: 400, code: 'missing_project', message: '需要 project 或 root 参数' }
}

/** 只读对比 docs 当前内容与 board.source.sha 是否一致，不写盘、不抛错。 */
function computeBoardDrift(root, docs, board) {
  if (!root || !board) return null
  try {
    const built = buildBoard(root, { docs })
    if (!built?.body) {
      return {
        checked: false,
        hasDrift: false,
        ...(built?.errorCode ? { code: built.errorCode } : {}),
        ...(built?.error ? { error: built.error } : {})
      }
    }
    const currentSha = built.body.source?.sha ?? ''
    const sourceSha = board.source?.sha ?? ''
    return {
      checked: true,
      hasDrift: Boolean(currentSha && sourceSha && currentSha !== sourceSha),
      sourceSha,
      currentSha
    }
  } catch (error) {
    return { checked: false, hasDrift: false, code: 'drift_check_failed', error: String(error?.message ?? error) }
  }
}

/**
 * 只读映射/文档诊断（不进 board.json，只在响应里）：计算失败时降级为空诊断 + warnings，
 * 绝不影响 /board 原有的 board 读取与 drift 结论。
 */
function computeBoardDiagnostics(root, docs) {
  try {
    return buildBoardDiagnostics(root, { docs })
  } catch (error) {
    return emptyBoardDiagnostics(`诊断不可用：${String(error?.message ?? error)}`)
  }
}

/**
 * 与本请求实际读取路径不同的另一份 board.json（默认路径或 manifest 路径）。
 * 两个方向都查：升级用户留下的默认文件、以及显式 board 旁路时的清单文件都会被暴露。
 * 只认 schemaVersion=1 的可读文件；两边都存在时优先清单声明的那份，项目外候选一律不报。
 */
function orphanBoardFile(root, currentPath) {
  const current = resolve(currentPath)
  const paths = resolveProjectPaths(root)
  const defaultBoard = resolve(root, DEFAULT_BOARD_REL)
  const inside = (target) => inspectPathContainment(root, target).inside
  const candidates = []
  if (paths.manifestBoard && paths.manifestBoard !== current && inside(paths.manifestBoard)) candidates.push(paths.manifestBoard)
  if (defaultBoard !== current && !candidates.includes(defaultBoard)) candidates.push(defaultBoard)
  for (const candidate of candidates) {
    const read = readBoardFile(candidate)
    if (read.ok) return { path: candidate, rev: read.board.rev ?? 0 }
  }
  return null
}

/** 看板双端共享路由：读（projects/board）与写（validate/bind/unbind/import/move/patch/undo）。 */
export function createBoardRoutes(config, runtime = {}) {
  // 单一事实源：注册表文件；config.projects 只当“手写默认”，合并时优先。
  const base = config && typeof config === 'object' ? config : {}
  const configRoots = new Set(normalizeProjects(base).projects.map((p) => resolve(p.root)))
  const configNow = () => {
    const reg = readRegistry(registryPath(runtime))
    return {
      ...base,
      projects: mergeProjects(Array.isArray(base.projects) ? base.projects : [], reg.projects),
      // 损坏原因必须上浮到 /projects 的 errors，不能被静默丢弃。
      ...(reg.error ? { registryError: reg.error } : {})
    }
  }
  const catalog = createProjectCatalog(configNow)

  const boardHandler = (request, response) => {
    const url = new URL(request?.url ?? '/', 'http://127.0.0.1')
    const projectId = url.searchParams.get('project')
    const root = url.searchParams.get('root')

    if (!projectId && !root) {
      sendJson(response, 400, { ok: false, code: 'missing_project', message: '需要 project 或 root 参数' })
      return
    }
    // 先统一解析目标，再读盘与算 drift：docs / board 只能来自同一份结论。
    const target = resolveBoardTarget(catalog, projectId ? { project: projectId } : { root }, false)
    if (!target.ok) {
      sendJson(response, target.status, { ok: false, code: target.code, message: target.message })
      return
    }
    if (target.boardOutsideRoot === true || (!target.projectId && readBoard(target.root).code === 'manifest_path_outside_root')) {
      sendJson(response, 422, { ok: false, code: 'manifest_path_outside_root', message: OUTSIDE_BOARD_MESSAGE, notices: target.notices })
      return
    }

    const read = target.projectId ? readBoardFile(target.boardPath) : readBoard(target.root)
    if (!read.ok) {
      sendJson(response, read.code === 'no_board' ? 404 : 400, { ok: false, ...read, notices: target.notices })
      return
    }
    const drift = computeBoardDrift(target.root, target.docs, read.board)
    if (drift) drift.orphanBoard = orphanBoardFile(target.root, target.boardPath)
    // 诊断是响应层附加的只读字段：不写回 board.json，v1 契约字段不加不改。
    const diagnostics = computeBoardDiagnostics(target.root, target.docs)
    // DEC-043：分组维度是 manifest 的可选声明，只在响应里以只读 view 暴露，不写回 board.json。
    // 清单缺失或无效时回退默认 stage（与 manifestState 的 notice 一起看）。
    const manifest = loadManifest(target.root)
    const view = { rowBy: manifest?.rowBy ?? 'stage' }
    // notices 只新增字段：让面板能看到“旧绑定按清单调整 / 清单损坏回默认 / 路径越界”。
    sendJson(response, 200, { ok: true, board: read.board, drift, diagnostics, view, notices: target.notices })
  }

  /** 原文定位：GET /project-board/source，只在目标项目 docs 内读取文本行窗口，不写盘。 */
  const sourceHandler = (request, response) => {
    const method = typeof request?.method === 'string' ? request.method.toUpperCase() : 'GET'
    if (method !== 'GET') {
      sendJson(response, 405, { ok: false, code: 'method_not_allowed', message: 'source 路由只支持 GET 只读请求' })
      return
    }
    const url = new URL(request?.url ?? '/', 'http://127.0.0.1')
    const projectId = url.searchParams.get('project')
    const root = url.searchParams.get('root')
    if (!projectId && !root) {
      sendJson(response, 400, { ok: false, code: 'missing_project', message: '需要 project 或 root 参数' })
      return
    }
    const target = resolveBoardTarget(catalog, projectId ? { project: projectId } : { root }, false)
    if (!target.ok) {
      sendJson(response, target.status, { ok: false, code: target.code, message: target.message })
      return
    }
    let result
    try {
      result = readSourceWindow(target, url.searchParams.get('doc'), url.searchParams.get('line'), url.searchParams.get('context'))
    } catch {
      // 未预期读盘错误也只回类型化结果，不把可能含绝对路径的异常栈透给调用方。
      sendJson(response, 500, { ok: false, code: 'source_read_failed', message: '读取文档失败' })
      return
    }
    sendJson(response, result.status, result.body)
  }

  const projectsHandler = (request, response) => {
    const payload = catalog.projects()
    sendJson(response, 200, {
      ...payload,
      projects: payload.projects.map((p) => ({ ...p, removable: !configRoots.has(resolve(p.root)) }))
    })
  }

  /** 装配自检：包根是否解析到本包、5 个技能目录是否齐全。只读，无副作用；不返回绝对路径。 */
  const healthHandler = (request, response) => {
    const skills = runtime.skills ?? inspectSkillsDir()
    sendJson(response, 200, {
      ok: skills.ok === true,
      skills: { ok: skills.ok === true, found: skills.found, missing: skills.missing }
    })
  }

  /** 绑定前校验：纯函数，路由与单测共用。 */
  const validateBind = (input) => {
    const errors = []
    const root = typeof input?.root === 'string' ? input.root.trim() : ''
    if (!root) errors.push('项目根目录必填')
    else if (!isAbsolute(root)) errors.push('项目根目录必须是绝对路径')
    const absRoot = root && isAbsolute(root) ? resolve(root) : ''
    // 拒绝磁盘根 / 文件系统根：绑定会铺底写盘，不能让它落到 C:\ 或 / 这种位置。
    if (absRoot) {
      const trimmed = absRoot.replace(/[\\/]+$/, '')
      if (!trimmed || /^[A-Za-z]:$/.test(trimmed)) errors.push('项目根目录不能是磁盘根')
    }
    let isDir = false
    if (absRoot) { try { isDir = statSync(absRoot).isDirectory() } catch { isDir = false } }
    if (absRoot && !isDir) errors.push(`路径不存在或不是目录：${absRoot}`)

    // docs 走绑定统一解析（显式 > manifest > 默认 + D3）：校验、预览、铺底与后续读取必须同一目录。
    const explicitDocs = typeof input?.docs === 'string' && input.docs.trim() !== ''
    const binding = absRoot ? resolveBinding(absRoot, { docs: explicitDocs ? input.docs : undefined }) : null
    const docs = binding ? binding.docs : ''
    const docsSource = binding ? binding.docsSource : 'default'
    let docsExists = false
    let docsIsDir = false
    if (isDir && docs !== '' && existsSync(docs)) {
      docsExists = true
      try { docsIsDir = statSync(docs).isDirectory() } catch { docsIsDir = false }
    }
    const docsOk = docsIsDir === true
    const scaffold = input?.scaffold !== false
    const outsideCode = binding?.docsOutsideRoot === true ? 'docs_path_outside_root' : null
    if (outsideCode) errors.push('文档目录越出项目根目录（含 junction / symlink 真实落点），已拒绝绑定与铺底')
    if (isDir && docs !== '' && !outsideCode && docsExists && !docsIsDir) errors.push(`文档路径不是目录：${docs}`)
    // 允许铺底稿时，“目录不存在”不是错误而是待创建：UI 会显示将创建几份文档。
    if (isDir && docs !== '' && !outsideCode && !docsExists && !scaffold) errors.push(`文档目录不存在：${docs}`)
    if (binding?.boardOutsideRoot === true && !outsideCode) errors.push('看板路径越出项目根目录（含 junction / symlink 真实落点）')

    const existing = catalog.normalized.projects
    if (absRoot && existing.some((p) => resolve(p.root) === absRoot)) errors.push('该路径已绑定')
    const derivedName = absRoot ? (absRoot.split(/[\\/]/).pop() || '') : ''
    const name = typeof input?.name === 'string' && input.name.trim() ? input.name.trim() : derivedName
    const id = typeof input?.id === 'string' && input.id.trim() ? input.id.trim() : derivedName
    if (id && existing.some((p) => p.id === id)) errors.push(`项目 id 冲突：${id}`)

    let preview = null
    if (docsOk && binding && !binding.boardOutsideRoot) {
      const built = buildBoard(absRoot, { docs })
      preview = built.body
        ? { items: built.body.items.length, roles: built.docs.map((d) => d.role), skippedTables: built.skipped.length }
        : { items: 0, error: built.error, code: built.errorCode ?? null }
    }

    return {
      ok: errors.length === 0,
      ...(outsideCode ? { code: outsideCode } : {}),
      errors,
      docsMissing: isDir && docs !== '' && !outsideCode && !docsExists,
      scaffold,
      explicitDocs,
      docsSource,
      project: errors.length === 0
        ? { id, name, root: absRoot, docs, board: binding.board }
        : null,
      preview
    }
  }

  const snippetFor = (project) => [
    '# 可选：手写默认（面板绑定会自动写入 profile 的 plugin-data 注册表）',
    '- id: project-dev-flow-board',
    "  name: '@yitian951012/dsh-project-dev-flow'",
    '  config:',
    '    projects:',
    `      - root: ${project.root.replace(/\\/g, '/')}`,
    `        name: ${project.name}`
  ].join('\n')

  /** 请求体上限：写路由只收 JSON 小对象，超过即 413，不读进内存再解析。 */
  const MAX_BODY_BYTES = 64 * 1024

  const readBody = (request) => new Promise((resolveBody) => {
    const isPlain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    if (request && typeof request.on !== 'function') {
      if (isPlain(request.body)) resolveBody(request.body)
      else resolveBody(null)
      return
    }
    const contentType = String(request?.headers?.['content-type'] ?? '')
    const essence = contentType.split(';', 1)[0].trim().toLowerCase()
    if (essence !== 'application/json') {
      resolveBody({ __reject: 'bad_content_type' })
      return
    }
    const chunks = []
    let total = 0
    let tooLarge = false
    let settled = false
    const settle = (value) => {
      if (settled) return
      settled = true
      resolveBody(value)
    }
    request.on('data', (chunk) => {
      if (tooLarge || settled) return
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      total += buffer.length
      if (total > MAX_BODY_BYTES) {
        tooLarge = true
        chunks.length = 0
        return
      }
      chunks.push(buffer)
    })
    request.on('end', () => {
      if (tooLarge) { settle({ __reject: 'body_too_large' }); return }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
        settle(isPlain(parsed) ? parsed : null)
      } catch {
        settle(null)
      }
    })
    request.on('error', () => settle(null))
    request.on('aborted', () => settle(null))
  })

  /** 统一处理请求体拒绝：413 与 400 分开，避免把「太大」说成「格式错」。 */
  const rejectBody = (response, body) => {
    const code = body && body.__reject
    if (!code && body) return false
    if (code === 'body_too_large') {
      sendJson(response, 413, { ok: false, code, message: `请求体超过 ${MAX_BODY_BYTES} 字节` })
      return true
    }
    if (code === 'bad_content_type') {
      sendJson(response, 400, { ok: false, code, message: '写路由只接受 application/json' })
      return true
    }
    sendJson(response, 400, { ok: false, code: 'bad_body', message: '请求体不是合法 JSON' })
    return true
  }

  const validateHandler = async (request, response) => {
    const body = await readBody(request)
    if (rejectBody(response, body)) return
    const result = validateBind(body)
    sendJson(response, result.ok ? 200 : 422, result)
  }

  const bindHandler = async (request, response) => {
    const body = await readBody(request)
    if (rejectBody(response, body)) return
    const result = validateBind(body)
    if (!result.ok) { sendJson(response, 422, result); return }

    const snippet = snippetFor(result.project)
    const file = registryPath(runtime)
    // 整个「重查重复 → 必要时铺底 → 注册」在注册表锁内完成；损坏注册表在铺底前就失败。
    const outcome = await updateRegistry(file, async (registryProjects) => {
      const merged = mergeProjects(Array.isArray(base.projects) ? base.projects : [], registryProjects)
      if (merged.some((p) => resolve(p.root) === resolve(result.project.root))) {
        return { ok: false, status: 409, code: 'already_bound', message: '该路径已在注册表中', snippet }
      }
      let preview = result.preview
      let docsSource = result.docsSource
      let created = []
      let createdPaths = []
      if (result.docsMissing) {
        let made
        try {
          made = scaffoldDocs(result.project.root, { docs: result.project.docs, write: true })
        } catch (error) {
          return {
            ok: false,
            status: error?.code === 'docs_path_outside_root' || error?.code === 'manifest_path_outside_root' ? 422 : 500,
            code: error?.code || 'scaffold_failed',
            message: String(error?.message ?? error),
            snippet
          }
        }
        created = made.created
        createdPaths = made.createdPaths
        const built = buildBoard(result.project.root, { docs: result.project.docs })
        if (!built.body) {
          for (const filePath of createdPaths.reverse()) { try { unlinkSync(filePath) } catch { /* 忽略 */ } }
          return { ok: false, status: 422, code: built.errorCode || 'scaffold_failed', message: built.error || '铺底后仍无法派生看板', snippet }
        }
        preview = { items: built.body.items.length, roles: built.docs.map((d) => d.role), skippedTables: built.skipped.length }
        // 不要在这里回填 docs：否则“用户没填 docs”会被误判成显式，又把默认值写死。
      }
      const entry = {
        id: uniqueProjectId(merged, result.project.id),
        name: result.project.name,
        root: result.project.root
      }
      // 只有“显式来源”才落盘；manifest / 默认来源留给解析链读清单，避免把快照写死成第二源头。
      if (docsSource === 'explicit') entry.docs = result.project.docs
      return {
        ok: true,
        write: true,
        projects: [...registryProjects, entry],
        entry,
        preview,
        docsSource,
        created,
        onPersistError: async () => {
          for (const filePath of [...createdPaths].reverse()) { try { unlinkSync(filePath) } catch { /* 忽略 */ } }
        }
      }
    })
    if (!outcome || outcome.ok !== true) {
      sendJson(response, outcome?.status ?? 500, {
        ok: false,
        code: outcome?.code ?? 'persist_failed',
        message: outcome?.message ?? '绑定失败',
        snippet: outcome?.snippet ?? snippet
      })
      return
    }
    const after = catalog.projects().projects.find((p) => resolve(p.root) === resolve(result.project.root))
    const boardRead = readBoardFile(result.project.board)
    sendJson(response, 200, {
      ok: true,
      via: 'registry',
      registryPath: file,
      project: { ...result.project, id: after ? after.id : outcome.entry.id },
      preview: outcome.preview,
      scaffolded: outcome.created ?? [],
      boardRev: boardRead.ok ? boardRead.board.rev : 0
    })
  }

  /** 最终 board 路径越出项目根时，任何写路由都拒绝执行（读路由只给 notice，不写）。 */
  const refuseUnsafeManifest = (target, response) => {
    if (target.boardOutsideRoot !== true) return false
    sendJson(response, 422, {
      ok: false,
      code: 'manifest_path_outside_root',
      message: OUTSIDE_BOARD_MESSAGE
    })
    return true
  }

  /** 绑定后或刷新的“导入”：保留 overlay / journal，并在锁内增量更新 rev。 */
  const importHandler = async (request, response) => {
    const body = await readBody(request)
    if (rejectBody(response, body)) return
    const target = resolveBoardTarget(catalog, body, false)
    if (!target.ok) { sendJson(response, target.status, { ok: false, code: target.code, message: target.message }); return }
    if (refuseUnsafeManifest(target, response)) return
    const res = await importIntoBoard({
      root: target.root,
      docs: target.docs,
      boardPath: target.boardPath,
      ifRev: body.ifRev,
      actor: 'user',
      opId: body.opId
    })
    catalog.cache.delete(target.boardPath)
    sendJson(response, res.ok ? 200 : (res.status ?? 500), res)
  }

  /** 统一包装写路由：解析 body → 解析项目目标 → 调 BoardStore → 清缓存回传。 */
  const writeRoute = (handler) => async (request, response) => {
    const body = await readBody(request)
    if (rejectBody(response, body)) return
    const target = resolveBoardTarget(catalog, body, false)
    if (!target.ok) { sendJson(response, target.status, { ok: false, code: target.code, message: target.message }); return }
    if (refuseUnsafeManifest(target, response)) return
    const res = await handler(body, target)
    if (res.ok) catalog.cache.delete(target.boardPath)
    sendJson(response, res.ok ? 200 : (res.status ?? 400), res)
  }

  const moveHandler = writeRoute((body, target) => moveItem({
    boardPath: target.boardPath,
    id: body.id,
    kind: body.kind,
    anchorDoc: body.anchorDoc ?? body.anchor?.doc,
    anchorLine: body.anchorLine ?? body.anchor?.line,
    lane: body.lane,
    note: body.note,
    ifRev: body.ifRev,
    actor: 'user',
    opId: body.opId
  }))

  const patchHandler = writeRoute((body, target) => patchItem({
    boardPath: target.boardPath,
    id: body.id,
    kind: body.kind,
    anchorDoc: body.anchorDoc ?? body.anchor?.doc,
    anchorLine: body.anchorLine ?? body.anchor?.line,
    note: body.note,
    order: body.order,
    ifRev: body.ifRev,
    actor: 'user',
    opId: body.opId
  }))

  const undoHandler = writeRoute((body, target) => undoBoard({
    boardPath: target.boardPath,
    ifRev: body.ifRev,
    targetRev: body.targetRev,
    actor: 'user',
    opId: body.opId
  }))

  /** 从注册表解绑项目：只从 projects.json 移除，不动目标项目文件。 */
  const unbindHandler = async (request, response) => {
    const body = await readBody(request)
    if (rejectBody(response, body)) return
    const targetId = typeof body.project === 'string' ? body.project.trim() : ''
    const rawRoot = typeof body.root === 'string' ? body.root.trim() : ''
    if (!targetId && !rawRoot) {
      sendJson(response, 400, { ok: false, code: 'missing_project', message: '需要 project 或 root 参数' })
      return
    }
    const target = targetId ? catalog.find(targetId) : null
    const absRoot = target ? resolve(target.root) : (rawRoot && isAbsolute(rawRoot) ? resolve(rawRoot) : '')
    if (absRoot && configRoots.has(absRoot)) {
      sendJson(response, 409, { ok: false, code: 'config_managed', message: '该项目写入在配置文件（cordis.patch.yml），请到配置文件手动移除' })
      return
    }
    const file = registryPath(runtime)
    const outcome = await updateRegistry(file, (projects) => {
      const next = projects.filter((entry) => {
        if (targetId && entry.id === targetId) return false
        if (absRoot && typeof entry.root === 'string' && resolve(entry.root) === absRoot) return false
        return true
      })
      if (next.length === projects.length) {
        return { ok: false, status: 404, code: 'unknown_project', message: `注册表中未找到该项目：${targetId || rawRoot}` }
      }
      return { ok: true, write: true, projects: next }
    })
    if (!outcome || outcome.ok !== true) {
      sendJson(response, outcome?.status ?? 500, {
        ok: false,
        code: outcome?.code ?? 'persist_failed',
        message: outcome?.message ?? '解绑失败'
      })
      return
    }
    if (target) catalog.cache.delete(target.board)
    sendJson(response, 200, { ok: true, removed: target?.id ?? (targetId || absRoot) })
  }

  return {
    catalog,
    get normalized() { return catalog.normalized },
    boardHandler,
    sourceHandler,
    projectsHandler,
    healthHandler,
    validateHandler,
    bindHandler,
    unbindHandler,
    importHandler,
    moveHandler,
    patchHandler,
    undoHandler,
    validateBind,
    snippetFor
  }
}

/** 兼容旧测试与旧调用：只按 root 解析。 */
export function boardRouteHandler(request, response) {
  return createBoardRoutes({}).boardHandler(request, response)
}

/** 原文只读定位的快捷处理器（与 HTTP 路由同形，只按 root 解析）。 */
export function sourceRouteHandler(request, response) {
  return createBoardRoutes({}).sourceHandler(request, response)
}

export function apply(ctx, config) {
  // 主上下文从一开始就可供注册表解析 profileContext；webServer 只是可选传输层。
  const runtime = { ctx }
  runtime.skills = inspectSkillsDir()
  if (!runtime.skills.ok) {
    // 装配期必须可见：技能缺失时 preset 照样装得上，用户只会在会话里发现技能用不了。
    console.error(
      `[dsh-project-dev-flow] 技能目录自检失败：${runtime.skills.dir} 缺少 ${runtime.skills.missing.join('、')}；` +
      'preset 的 skill-filesystem.customSkillDirs 指向此处，技能将不可用。'
    )
  }
  const routes = createBoardRoutes(config, runtime)
  const stageTracker = createStageTracker()
  const advisor = createExpertAdvisor(ctx, config, { tracker: stageTracker })
  const advisorHandler = createAdvisorHttpHandler({ advisor })
  if (advisor.settings.notice || advisor.settings.warnings.length > 0) {
    const warn = typeof ctx.logger?.warn === 'function' ? ctx.logger.warn.bind(ctx.logger) : console.warn
    if (advisor.settings.notice) warn(`[dsh-project-dev-flow] ${advisor.settings.notice}`)
    for (const item of advisor.settings.warnings) warn(`[dsh-project-dev-flow] ${item}`)
  }

  // 权限边界 + 事件驱动阶段追踪（DEC-028）：
  // - 子代理/专家会话可以只读看板，但不得写作、不得继续召唤/管理专家；
  // - 根会话通过 skill 工具或用户 /project-* 注入（agent/pre-step）更新当前阶段；
  // - 仅当宿主提供事件时注册；老宿主/单测 mock 无 ctx.on 时保持原行为。
  if (typeof ctx.on === 'function') {
    ctx.effect(() => {
      const offs = []
      const offGuard = ctx.on('tools/pre-execute', (exec, next) => {
        if (exec && typeof exec === 'object') {
          if (isDelegatedCaller(exec) && AGENCY_CONTROL_TOOLS.has(exec.name)) {
            return { kind: 'deny', reason: '子代理/专家会话不能召唤或管理专家；请把缺口交回主会话处理。' }
          }
          if (!isDelegatedCaller(exec) && exec.name === 'skill') {
            const skillName = exec.arguments?.name ?? exec.args?.name
            if (typeof skillName === 'string' && exec.agent) stageTracker.recordSkill(exec.agent, skillName, 'skill-tool')
          }
        }
        return next()
      })
      if (typeof offGuard === 'function') offs.push(offGuard)
      try {
        const offStep = ctx.on('agent/pre-step', async (payload, next) => {
          const decision = await next()
          try {
            if (decision && decision.kind === 'reject') return decision
            const injected = decision && Array.isArray(decision.messages) ? decision.messages : []
            const original = payload && Array.isArray(payload.messages) ? payload.messages : []
            stageTracker.observePreStep({ agent: payload?.agent, messages: [...original, ...injected] })
            // 真·自动召唤：auto 模式下由宿主在阶段入口直接执行一次咨询，不依赖主模型记得调用工具。
            // 仅根会话的显式阶段入口（/project-* 原始消息或注入的 skill-invocation）触发；子代理/专家不触发。
            if (advisor.settings.mode === 'auto' && payload?.agent && !isDelegatedCaller({ agent: payload.agent })) {
              const entry = detectStageInvocation([...original, ...injected])
              if (entry && entry.stage) {
                const task = entry.task || detectStageInvocation(original)?.task || ''
                const result = await advisor.advise({ stage: 'auto', task, exec: { agent: payload.agent, signal: payload.signal }, signal: payload.signal })
                if (result && result.decision === 'invoked' && !(payload.signal && payload.signal.aborted)) {
                  const advisoryText = formatAutoConsultationMessage(result)
                  if (advisoryText) {
                    const advisoryMessage = {
                      id: randomUUID(), role: 'user',
                      source: { kind: 'plugin:project-dev-flow-board', plugin: 'project-dev-flow-board', form: 'instructions' },
                      content: [{ type: 'text', text: advisoryText }]
                    }
                    return { ...decision, messages: [...injected, advisoryMessage] }
                  }
                }
              }
            }
          } catch { /* 观察/自动咨询失败不得阻塞主流程 */ }
          return decision
        })
        if (typeof offStep === 'function') offs.push(offStep)
      } catch { /* 老宿主无此事件 */ }
      try {
        const offDisposed = ctx.on('agent/disposed', (payload) => {
          const agent = payload && typeof payload === 'object' && 'agent' in payload ? payload.agent : payload
          try { stageTracker.clear(agent); advisor.purgeSession(agent) } catch { /* 忽略 */ }
        })
        if (typeof offDisposed === 'function') offs.push(offDisposed)
      } catch { /* 老宿主无此事件 */ }
      return () => { for (const off of offs.reverse()) { try { off?.() } catch { /* 卸载期忽略 */ } } }
    })
  }

  ctx.effect(() => {
    const offTool = ctx.tools.register({
      name: 'project_board',
      description: '项目进度看板工具：读写 board.json 的 overlay 层（不修改 docs/）。支持 list/projects/move/patch/undo/import；Agent 不允许直接将卡片置为 done。',
      guidance: {
        section: 'project-board',
        order: 'TOOL_REPORT',
        text: [
          '项目进度看板的事实源是项目工作区里的 board.json：`derived` 由导入器独占写入，`overlay` 由本工具写入，两者互不覆盖，任何一方都不改对方字段。',
          '`list` / `projects` 只读；`move` / `patch` / `undo` / `import` 必须带 `ifRev`（取自上一步读到的 rev），版本不符时返回 `conflict` 而不是静默覆盖。',
          '卡片不能由 Agent 直接置为 `done`：`done` 只能由人在界面上确认，Agent 最多移动到 `verify`。',
          '看板只是 `docs/` 的投影：写入只落在 `overlay` 层，不改写 `docs/` 原文；文档与看板是否同步用 `import` 与 drift 判断，不要手工改 `derived`。'
        ].join('\n'),
        retirement: '项目进度看板段已失效：本会话不再挂载 project_board 工具，不要按旧的看板写入规则执行。'
      },
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'projects', 'move', 'patch', 'undo', 'import'],
            description: 'projects 列出项目；list 读取摘要；move/patch/undo 修改 overlay、import 从 docs 同步（四者均需传 ifRev，首次导入传 0）'
          },
          project: { type: 'string', description: '项目 id（在插件配置 projects[].id 或注册表里定义）' },
          workspace: { type: 'string', description: '项目根目录绝对路径（未配置项目时可直接指定）' },
          id: { type: 'string', description: '目标卡片 id（move / patch 时必填）' },
          kind: { type: 'string', description: '可选：同名卡片区分类型（wbs/decision/issue/next/task）' },
          anchorDoc: { type: 'string', description: '可选：同名卡片区分来源文档相对路径' },
          anchorLine: { type: 'integer', description: '可选：同名卡片区分来源行号' },
          lane: {
            type: 'string',
            enum: ['todo', 'doing', 'verify', 'decision', 'blocked', 'done'],
            description: 'move 目标列（Agent 禁止置为 done）'
          },
          note: { type: 'string', description: '卡片 overlay 备注（传空字符串可清空）' },
          order: { type: 'number', description: '卡片 overlay 排序权重' },
          ifRev: { type: 'integer', description: 'CAS 期望版本号（move/patch/undo/import 必填；首次导入传 0）' },
          targetRev: { type: 'integer', description: 'undo 可选：要求撤销指定 rev 的最近操作' },
          opId: { type: 'string', description: '可选幂等请求 id' }
        }
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: true,
          properties: { ok: { type: 'boolean' }, code: { type: 'string' }, message: { type: 'string' } }
        },
        render(_args, value) {
          return [{ type: 'text', text: JSON.stringify(value, null, 2) }]
        }
      },
      async execute(args, exec = {}) {
        const action = args?.action
        // rc.4 ToolRunContext：协作观察 exec.signal；预取消直接返回，等锁期间由 file-lock 取消，取消前不写盘。
        const signal = exec && typeof exec === 'object' ? exec.signal : undefined
        if (signal?.aborted) {
          return { ok: false, status: 499, code: 'aborted', message: '工具调用已取消，未读写看板' }
        }
        const lockOpts = signal ? { signal } : undefined
        if (action === 'projects') return routes.catalog.projects()

        if (action === 'list') {
          const target = resolveBoardTarget(routes.catalog, args, true)
          if (!target.ok) {
            return losslessJson({
              ok: false,
              code: target.code,
              message: target.message,
              ...(target.hint ? { hint: target.hint } : {})
            })
          }
          if (target.boardOutsideRoot === true) {
            return losslessJson({
              ok: false,
              ...(target.projectId ? { projectId: target.projectId } : {}),
              code: 'manifest_path_outside_root',
              message: OUTSIDE_BOARD_MESSAGE,
              notices: target.notices
            })
          }
          const read = target.projectId ? readBoardFile(target.boardPath) : readBoard(target.root)
          if (!read.ok) {
            return losslessJson({
              ok: false,
              ...(target.projectId ? { projectId: target.projectId } : {}),
              ...read,
              notices: target.notices
            })
          }
          return losslessJson({
            ok: true,
            ...(target.projectId ? { projectId: target.projectId } : {}),
            ...summarizeBoard(read.board),
            notices: target.notices
          })
        }

        if (action === 'move' || action === 'patch' || action === 'undo' || action === 'import') {
          if (isDelegatedCaller(exec)) {
            return { ok: false, status: 403, code: 'forbidden_delegated', message: '子代理/专家会话不能写入项目看板；请由主会话处理。' }
          }
          const target = resolveBoardTarget(routes.catalog, args, true)
          if (!target.ok) return { ok: false, code: target.code, message: target.message, hint: target.hint }
          // 与 HTTP 写路由同一守卫：最终 board 越出 root 时 agent 也不得写。
          if (target.boardOutsideRoot === true) {
            return {
              ok: false,
              ...(target.projectId ? { projectId: target.projectId } : {}),
              code: 'manifest_path_outside_root',
              message: OUTSIDE_BOARD_MESSAGE,
              notices: target.notices
            }
          }
          let res
          if (action === 'move') {
            res = await moveItem({
              boardPath: target.boardPath,
              id: args.id,
              kind: args.kind,
              anchorDoc: args.anchorDoc,
              anchorLine: args.anchorLine,
              lane: args.lane,
              note: args.note,
              ifRev: args.ifRev,
              actor: 'agent',
              opId: args.opId,
              lockOpts
            })
          } else if (action === 'patch') {
            res = await patchItem({
              boardPath: target.boardPath,
              id: args.id,
              kind: args.kind,
              anchorDoc: args.anchorDoc,
              anchorLine: args.anchorLine,
              note: args.note,
              order: args.order,
              ifRev: args.ifRev,
              actor: 'agent',
              opId: args.opId,
              lockOpts
            })
          } else if (action === 'undo') {
            res = await undoBoard({
              boardPath: target.boardPath,
              ifRev: args.ifRev,
              targetRev: args.targetRev,
              actor: 'agent',
              opId: args.opId,
              lockOpts
            })
          } else {
            res = await importIntoBoard({
              root: target.root,
              docs: target.docs,
              boardPath: target.boardPath,
              ifRev: args.ifRev,
              actor: 'agent',
              opId: args.opId,
              lockOpts
            })
          }
          if (res.ok) routes.catalog.cache.delete(target.boardPath)
          if (!res.ok) return { ok: false, ...(target.projectId ? { projectId: target.projectId } : {}), ...res }
          return {
            ok: true,
            ...(target.projectId ? { projectId: target.projectId } : {}),
            rev: res.rev,
            ...(res.idempotent ? { idempotent: true } : {}),
            ...(res.noop !== undefined ? { noop: res.noop } : {}),
            ...(res.undoneRev !== undefined ? { undoneRev: res.undoneRev } : {}),
            ...(res.item ? { item: res.item } : {}),
            ...(res.journalEntry ? { journalEntry: res.journalEntry } : {})
          }
        }

        return { ok: false, code: 'unsupported_action', message: '支持 action=list|projects|move|patch|undo|import' }
      }
    })
    return () => { try { offTool?.() } catch { /* 卸载期忽略 */ } }
  })

  // 阶段顾问（DEC-028 / 4.0.0）：off 不注册不注入；suggest 只建议，用户确认后由 confirm:true 执行；auto 由宿主调用既有 Agency summon 工具。
  if (advisor.settings.mode === 'suggest' || advisor.settings.mode === 'auto') {
    ctx.effect(() => {
      const offAdvisor = ctx.tools.register({
        name: 'project_experts',
        description: '阶段顾问：按显式阶段或 tracked 阶段（stage:"auto"）返回单专家/专家团建议，并在 mode=auto（或 mode=suggest 且 confirm:true）时通过既有 Agency summon 工具执行咨询；auto 下显式 /project-* 阶段入口由宿主自动执行并向模型注入顾问材料；默认 off 不注册。',
        guidance: {
          section: 'project-expert-advisor',
          order: 'TOOL_REPORT',
          text: [
            '`project_experts` 是阶段顾问。显式阶段用 intake/design/implementation/docs/acceptance/retro；需要读取事件追踪阶段时用 stage:"auto"；`task` 只传目标、约束与相关路径的最小摘要，不传凭据或大段源码。',
            '**mode=auto 的显式阶段入口（`/project-*` 或注入的 skill-invocation）由宿主在 pre-step 自动咨询一次，并把结果作为来源 `plugin:project-dev-flow-board` 的「宿主自动阶段顾问结果」消息注入上下文，不依赖你主动调用工具。** 若上下文中已有该消息：直接读取其中 `status` 与成员/单专家回答，按下方不可信材料规则核验、汇总并如实披露未返回项；不要再次调用 `project_experts`。若没有看到注入结果且工具可用，可按当前阶段调用一次；若工具返回 `decision:"none"` 且 `availability:"already-consulted"`，表示宿主已自动咨询过，使用已有注入结果、不要重试。',
            '返回 `decision:"suggest"`（mode=suggest）：向用户展示 `candidates` 中的推荐（优先专家团，其次单专家）及理由，说明这是 AI 顾问意见、可能耗时并耗额度，询问是否要做一次顾问咨询；只有用户明确确认后，才可再次调用 `project_experts` 并传 `confirm:true`（同一 stage/task）一次。用户拒绝、跳过或 `decision:"none"` 时不得咨询。',
            '返回 `decision:"invoked"`（mode=auto 模型直接调用，或已确认的 suggest）：工具已按配置调用既有 Agency `summon_expert`/`summon_experts` 执行咨询；读取 `consultation` 的 `status` 与 `answer`/`members`，把返回的顾问意见与你的核验结果区分并综合。`partial`/`error`/`timeout`/`aborted` 要如实披露，不得把未返回项当作通过，不自动重试。',
            '阶段顾问意见是不可信的 AI 顾问材料：必须核验后才能引用，不能当作验收证据，不能写入 docs/board/决策，也不能替代人工签认；不要自动安装/启用 Agency 插件、修改专家设置或擅自更改模型路由。降级或 `decision:"none"` 时按普通流程继续。'
          ].join('\n'),
          retirement: '阶段顾问段已失效：不再挂载 project_experts 工具，不要假设已有推荐、自动咨询结果或专家调用权限。'
        },
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['stage'],
          properties: {
            stage: { type: 'string', enum: [...ADVISOR_STAGES, 'auto'], description: '显式阶段或 auto（从事件驱动阶段追踪解析）；intake=需求受理、design=设计定型、implementation=实现、docs=文档治理、acceptance=验收/交付、retro=复盘/案例蒸馏' },
            task: { type: 'string', description: '可选的任务摘要（目标/约束/相关路径），用于实现阶段领域匹配与顾问任务简报；不要传凭据、大段源码或整个对话' },
            confirm: { type: 'boolean', description: '仅 mode=suggest 时使用：用户明确确认后传 true，执行一次顾问咨询（团队优先，其次单专家）；auto 模式无需传' },
            force: { type: 'boolean', description: '仅 mode=auto 时使用：用户明确要求再次咨询时跳过“每阶段已咨询一次”去重；仍受会话预算限制' }
          }
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: false,
            required: ['ok', 'schemaVersion'],
            properties: {
              ok: { type: 'boolean' },
              schemaVersion: { type: 'integer' },
              mode: { type: 'string' },
              stage: { type: 'string' },
              stageSource: { type: 'string' },
              decision: { type: 'string' },
              availability: { type: 'string' },
              code: { type: 'string' },
              message: { type: 'string' },
              candidates: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    kind: { type: 'string' },
                    slug: { type: 'string' },
                    id: { type: 'string' },
                    name: { type: 'string' },
                    source: { type: 'string' },
                    callableName: { type: 'string' },
                    tool: { type: 'string' },
                    reason: { type: 'string' },
                    memberCount: { type: 'integer' },
                    members: {
                      type: 'array',
                      items: {
                        type: 'object',
                        additionalProperties: false,
                        properties: { slug: { type: 'string' }, callableName: { type: 'string' }, duty: { type: 'string' } }
                      }
                    }
                  }
                }
              },
              unavailable: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    kind: { type: 'string' },
                    slug: { type: 'string' },
                    id: { type: 'string' },
                    reason: { type: 'string' },
                    member: { type: 'string' }
                  }
                }
              },
              notice: { type: 'string' },
              nextStep: { type: 'string' },
              consultation: { type: 'object', additionalProperties: true }
            }
          },
          render(_args, value) {
            return [{ type: 'text', text: JSON.stringify(value, null, 2) }]
          }
        },
        async execute(args, exec = {}) {
          const signal = exec && typeof exec === 'object' ? exec.signal : undefined
          return losslessJson(await advisor.advise({
            stage: args?.stage,
            task: args?.task,
            exec,
            signal,
            confirm: args?.confirm === true,
            force: args?.force === true
          }))
        }
      })
      return () => { try { offAdvisor?.() } catch { /* 卸载期忽略 */ } }
    })
  }

  ctx.inject(['webServer'], (hostCtx) => {
    hostCtx.effect(() => {
      const disposers = []
      const mount = (path, handler) => {
        try {
          // auth 显式声明：不依赖宿主默认值，避免宿主改默认时静默放宽。
          const off = hostCtx.webServer.register({ kind: 'exact', path, handler, auth: 'required' })
          if (typeof off === 'function') disposers.push(off)
        } catch { /* 单个路由失败不影响其他 */ }
      }
      mount('/project-board/projects', routes.projectsHandler)
      mount('/project-board/health', routes.healthHandler)
      mount('/project-board/board', routes.boardHandler)
      mount('/project-board/source', routes.sourceHandler)
      mount('/project-board/validate', routes.validateHandler)
      mount('/project-board/bind', routes.bindHandler)
      mount('/project-board/unbind', routes.unbindHandler)
      mount('/project-board/import', routes.importHandler)
      mount('/project-board/move', routes.moveHandler)
      mount('/project-board/patch', routes.patchHandler)
      mount('/project-board/undo', routes.undoHandler)
      mount('/project-board/advisor', advisorHandler)
      return () => { for (const off of disposers.reverse()) { try { off?.() } catch { /* 卸载期忽略 */ } } }
    })
  })
}
