import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { effectScope, nextTick } from 'vue'
let server, useAsyncData, DataServiceError, presentation, loadWorkspacePage
const originalMode = process.env.VITE_DATA_MODE
before(async () => {
  process.env.VITE_DATA_MODE = 'mock'
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
  ;({ useAsyncData } = await server.ssrLoadModule('/src/composables/useAsyncData.ts'))
  ;({ DataServiceError } = await server.ssrLoadModule('/src/services/errors.ts'))
  ;({ requestPresentation: presentation } = await server.ssrLoadModule('/src/lib/request-presentation.ts'))
  ;({ loadWorkspacePage } = await server.ssrLoadModule('/src/services/workspace.ts'))
})
after(async () => {
  await server?.close()
  if (originalMode === undefined) delete process.env.VITE_DATA_MODE
  else process.env.VITE_DATA_MODE = originalMode
})

test('首次加载没有旧结果；成功后结束loading；再次加载清空旧结果和错误', async () => {
  const scope = effectScope(), requests = []
  const state = scope.run(() => useAsyncData(() => new Promise(resolve => requests.push(resolve))))
  assert.equal(state.loading.value, true)
  assert.equal(state.data.value, null)
  requests[0](['A']); await nextTick()
  assert.deepEqual(state.data.value, ['A'])
  assert.equal(state.loading.value, false)
  const pending = state.reload()
  assert.equal(state.data.value, null)
  assert.equal(state.loading.value, true)
  requests[1]([]); await pending
  assert.deepEqual(state.data.value, [])
  assert.equal(state.error.value, null)
  scope.stop()
})
test('已知业务错误保留分类，重试成功后清空错误及错误码', async () => {
  const scope = effectScope(); let attempt = 0
  const state = scope.run(() => useAsyncData(async () => {
    if (++attempt === 1) throw new DataServiceError('NOT_FOUND', '当前样例没有该比赛。')
    return ['recovered']
  }))
  await nextTick()
  assert.equal(state.errorCode.value, 'NOT_FOUND')
  assert.match(state.error.value, /没有该比赛/)
  assert.equal(state.loading.value, false)
  await state.reload()
  assert.equal(state.error.value, null)
  assert.equal(state.errorCode.value, null)
  assert.deepEqual(state.data.value, ['recovered'])
  scope.stop()
})
test('未知请求失败显示可操作的通用提示，不把模块内部错误原文显示到页面', async () => {
  const scope = effectScope()
  const state = scope.run(() => useAsyncData(async () => { throw new Error('internal module stack') }))
  await nextTick()
  assert.equal(state.errorCode.value, 'REQUEST_FAILED')
  assert.doesNotMatch(state.error.value, /internal module stack/)
  assert.match(presentation(state.errorCode.value).hint, /重新加载/)
  scope.stop()
})
test('缺少数据、非法筛选与请求失败有不同恢复说明', () => {
  assert.match(presentation('NOT_FOUND').hint, /不会增加样例/)
  assert.equal(presentation('API_ERROR').title, '暂时无法读取数据')
  assert.match(presentation('INVALID_ARGUMENT').hint, /调整筛选/)
  assert.match(presentation('UNSUPPORTED_FILTER').hint, /默认筛选/)
  assert.equal(presentation(null).title, '暂时无法读取数据')
})
test('五页均提供来源文件与口径；多来源页面不丢失校准和质量范围', async () => {
  const controller = new AbortController()
  const pages = await Promise.all([['review','2277873'],['analytics','2022'],['teams','867990'],['events','3869685'],['quality','']].map(([kind,id]) => loadWorkspacePage(kind,id,controller.signal)))
  for (const page of pages) {
    assert.ok(page.sources.length > 0)
    assert.ok(page.sources.every(meta => meta.sourceFiles.length && Array.isArray(meta.notes)))
  }
  assert.equal(pages[1].sources.length, 2)
  assert.ok(pages[1].sources.some(meta => meta.sourceFiles.includes('demo/g16_calib.tsv')))
  assert.equal(pages[4].sources.length, 4)
})
