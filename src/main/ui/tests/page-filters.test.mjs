import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { effectScope, nextTick, ref } from 'vue'

let server, filters, charts, useAsyncData
before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
  filters = await server.ssrLoadModule('/src/lib/page-filters.ts')
  charts = await server.ssrLoadModule('/src/lib/business-options.ts')
  ;({ useAsyncData } = await server.ssrLoadModule('/src/composables/useAsyncData.ts'))
})
after(async () => { await server?.close() })

test('复盘URL支持多公司和阶段，去重并限制异常参数', () => {
  const state = filters.parseFilterQuery('review', { company: ['Crown', '365', 'Crown', '', null], phase: 'pre' }, '2277873')
  assert.deepEqual(state.companies, ['365', 'Crown'])
  assert.equal(state.phase, 'pre')
  assert.equal(state.selection, '2277873')
  assert.deepEqual(filters.serializeFilters('review', state), { company: ['365', 'Crown'], phase: 'pre' })
  assert.equal(filters.parseFilterQuery('review', { phase: 'invalid', company: { bad: true } }).phase, 'live')
  assert.deepEqual(filters.parseFilterQuery('review', { company: { bad: true } }).companies, [])
})

test('完整射门筛选可往返URL；默认值不制造冗余参数', () => {
  const query = { match: '3857255', team: 'Japan', player: 'Ritsu Doan', goals: '1', colors: '1' }
  const state = filters.parseFilterQuery('events', query)
  assert.deepEqual(filters.serializeFilters('events', state), query)
  assert.equal(state.goalsOnly, true)
  assert.deepEqual(filters.serializeFilters('events', filters.defaultFilters('events')), {})
  assert.equal(filters.parseFilterQuery('events', { goals: 'false', colors: '0' }).goalsOnly, false)
})

test('赛季与校准样本开关独立；不把未知但合法赛季悄悄换成别的赛季', () => {
  const state = filters.parseFilterQuery('analytics', { season: '2014', samples: '1' })
  assert.deepEqual(filters.serializeFilters('analytics', state), { season: '2014', samples: '1' })
  assert.equal(filters.normalizeFilters('analytics', { ...state, selection: '2015' }).showSamples, true)
  assert.equal(filters.parseFilterQuery('analytics', { season: '1900' }).selection, '1900')
  assert.equal(filters.parseFilterQuery('analytics', { season: 'not-a-year' }).selection, '2022')
  assert.equal(filters.hasFilterQuery('events', { season: '2014' }), false)
})

test('会话记录按页面和市场比赛隔离，不会跨数据源带入选择', () => {
  const entries = new Map()
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const review = filters.parseFilterQuery('review', { company: 'Crown', phase: 'all' }, '2277873')
  filters.saveFilters(storage, 'review', review, '2277873')
  assert.deepEqual(filters.readSavedFilters(storage, 'review', '2277873'), review)
  assert.deepEqual(filters.readSavedFilters(storage, 'review', 'another').companies, [])
  assert.equal(filters.readSavedFilters(storage, 'events').selection, '3869685')
})

test('会话存储损坏或被禁用时仍能使用默认值及地址参数', () => {
  const broken = { getItem: () => '{bad json', setItem: () => { throw new Error('blocked') } }
  assert.equal(filters.readSavedFilters(broken, 'analytics').selection, '2022')
  assert.doesNotThrow(() => filters.saveFilters(broken, 'analytics', filters.defaultFilters('analytics')))
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => {} }
  assert.equal(filters.readSavedFilters(blocked, 'events').team, '')
})

test('选择球队后可校验不属于该队的球员；换场不保留失效实体', () => {
  const state = filters.parseFilterQuery('events', { team: 'France', player: 'Lionel Messi' })
  const shots = [{ team: 'France', player: 'Kylian Mbappé' }, { team: 'Argentina', player: 'Lionel Messi' }]
  assert.deepEqual(filters.reconcileFilterEntities(state, [], shots), { player: '' })
  assert.deepEqual(filters.reconcileFilterEntities(state, [], []), { team: '', player: '' })
  const company = filters.parseFilterQuery('review', { company: ['Crown', 'unknown'] })
  assert.deepEqual(filters.reconcileFilterEntities(company, ['Crown'], []), { companies: ['Crown'] })
})

test('球队和球员筛选只显示对应射门，颜色及整场原始数据保持稳定', () => {
  const events = JSON.parse(readFileSync(new URL('../src/mocks/data/events.json', import.meta.url), 'utf8'))
  const shots = events.shots.filter(s => s.matchId === '3869685')
  const before = JSON.stringify(shots)
  const all = charts.buildShotsOption(shots, true, true).series.filter(s => s.type === 'scatter')
  const filtered = charts.buildShotsOption(shots, true, true, 'France', 'Kylian Mbappé Lottin').series.filter(s => s.type === 'scatter')
  assert.equal(filtered.reduce((n, s) => n + s.data.length, 0), 3)
  assert.equal(filtered[0].itemStyle.color, all.find(s => s.name === 'France · 进球').itemStyle.color)
  assert.equal(charts.visibleShots(shots, true, 'Argentina', 'Kylian Mbappé Lottin').length, 0)
  assert.equal(JSON.stringify(shots), before)
})

test('快速切换后，即使旧请求较晚成功，也不能覆盖当前选择', async () => {
  const scope = effectScope(), selection = ref('A'), requests = []
  const result = scope.run(() => useAsyncData(signal => new Promise(resolve => requests.push({ signal, resolve })), [selection]))
  selection.value = 'B'; await nextTick()
  assert.equal(requests[0].signal.aborted, true)
  requests[1].resolve('B'); await nextTick()
  requests[0].resolve('A'); await nextTick()
  assert.equal(result.data.value, 'B')
  assert.equal(result.error.value, null)
  assert.equal(result.loading.value, false)
  scope.stop()
})

test('过期请求的失败不弹出错误；卸载后的请求不再更新页面', async () => {
  const scope = effectScope(), selection = ref('A'), requests = []
  const result = scope.run(() => useAsyncData(signal => new Promise((resolve, reject) => requests.push({ signal, resolve, reject })), [selection]))
  selection.value = 'B'; await nextTick()
  requests[1].resolve(0); await nextTick()
  requests[0].reject(new Error('old failure')); await nextTick()
  assert.equal(result.data.value, 0)
  assert.equal(result.error.value, null)
  selection.value = 'C'; await nextTick()
  scope.stop()
  assert.equal(requests[2].signal.aborted, true)
  requests[2].resolve('after unmount'); await nextTick()
  assert.equal(result.data.value, null)
})
