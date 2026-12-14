import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { createBoardRoutes } from '../index.js'

function fakeRes() {
  return {
    status: 0,
    body: '',
    headers: null,
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(body) { this.body = body }
  }
}

/** 构造流式 request：readBody 走真实 HTTP 分支（要求 content-type 与体积上限）。 */
function streamRequest(contentType) {
  const handlers = {}
  return {
    headers: { 'content-type': contentType },
    on(event, cb) { handlers[event] = cb },
    fire(event, arg) { handlers[event]?.(arg) }
  }
}

const routes = createBoardRoutes({}, {})

test('安全：非 application/json 的写请求被 400 拒绝', { timeout: 5000 }, async () => {
  const res = fakeRes()
  const done = routes.bindHandler(streamRequest('text/plain'), res)
  await done
  assert.equal(res.status, 400)
  assert.equal(JSON.parse(res.body).code, 'bad_content_type')
})

test('安全：超过 64KB 的请求体返回 413，不静默截断成 JSON 错误', { timeout: 5000 }, async () => {
  const res = fakeRes()
  const request = streamRequest('application/json')
  const done = routes.bindHandler(request, res)
  request.fire('data', 'x'.repeat(70 * 1024))
  request.fire('end')
  await done
  assert.equal(res.status, 413)
  assert.equal(JSON.parse(res.body).code, 'body_too_large')
})

test('安全：health 不返回绝对路径与包根', () => {
  const res = fakeRes()
  routes.healthHandler({}, res)
  const payload = JSON.parse(res.body)
  assert.equal(Object.hasOwn(payload, 'packageRoot'), false, 'health 不得泄露包根绝对路径')
  assert.equal(Object.hasOwn(payload.skills ?? {}, 'dir'), false, 'health 不得泄露 skills 绝对路径')
  assert.equal(res.body.includes(':\\'), false, 'health 响应里不得出现盘符路径')
  assert.equal(typeof payload.ok, 'boolean')
})

test('安全：绑定校验拒绝磁盘根，防止铺底写到 C:\\ 或 /', () => {
  const fsRoot = path.parse(process.cwd()).root
  const result = routes.validateBind({ root: fsRoot })
  assert.equal(result.ok, false)
  assert.ok(
    result.errors.some((item) => item.includes('不能是磁盘根')),
    `磁盘根应被拒绝，实际错误：${result.errors.join('；')}`
  )
})
