import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

let server, createDataService, service
before(async () => {
  // 使用Vite解析实际TS服务和JSON懒加载，不启动HTTP服务器，不另装测试依赖。
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
  ;({ createDataService } = await server.ssrLoadModule('/src/services/index.ts'))
  service = createDataService('mock')
})
after(async () => { await server?.close() })

test('真实样例数量、数据源和比赛详情正确', async () => {
  assert.equal((await service.market.listMatches()).data.length, 1)
  const review = await service.market.getReview('2277873')
  assert.equal(review.data.snapshots.length, 3423)
  assert.equal(review.meta.source, 'market')
  assert.ok(review.data.snapshots.some(s => s.phase === 'pre' && s.score === null))
  assert.equal((await service.teamStats.listMatches()).data.length, 81)
  const stats = await service.teamStats.getMatchStats('867990')
  assert.deepEqual(stats.data.teams.map(t => t.teamName), ['Leicester', 'Manchester United'])
  assert.equal(stats.data.teams[0].metrics.possessionPercent, 54)
  const events = await service.events.listMatches()
  assert.equal(events.data.length, 5)
  let shotsCount = 0
  for (const match of events.data) {
    const detail = (await service.events.getMatchEvents(match.id)).data
    shotsCount += detail.shots.length
    assert.ok(detail.shots.every(s => s.matchId === match.id && s.period !== 5))
    for (const series of detail.xgSeries) {
      const total = detail.shots.filter(s => s.team === series.team).reduce((n, s) => n + (s.xg ?? 0), 0)
      assert.ok(Math.abs(series.points.at(-1).xg - total) < 0.000001)
    }
  }
  assert.equal(shotsCount, 116)
})
test('榜单按指定赛季筛选、降序排列，保留全部9个赛季', async () => {
  assert.deepEqual((await service.analytics.listSeasons()).data, ['2014', '2015', '2016', '2017', '2018', '2019', '2020', '2021', '2022'])
  for (const season of ['2014', '2022']) {
    const rows = (await service.analytics.getTeamRatings(season)).data
    assert.equal(rows.length, 10)
    assert.ok(rows.every(r => r.season === season))
    assert.ok(rows.every((r, i) => i === 0 || rows[i - 1].rating >= r.rating))
    const league = rows[0].leagueId
    assert.ok((await service.analytics.getTeamRatings(season, { leagueId: league })).data.every(r => r.leagueId === league))
  }
})
test('返回独立副本，不污染下一次请求；支持取消', async () => {
  const first = await service.market.getReview('2277873')
  first.data.snapshots[0].homeOdds = 999
  first.meta.notes.push('modified')
  const second = await service.market.getReview('2277873')
  assert.notEqual(second.data.snapshots[0].homeOdds, 999)
  assert.ok(!second.meta.notes.includes('modified'))
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(service.events.listMatches({ signal: controller.signal }), { name: 'AbortError' })
  const later = new AbortController()
  const pending = service.events.listMatches({ signal: later.signal })
  later.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})
test('拒绝未知ID、非法条数、不支持的筛选和未交接API模式', async () => {
  await assert.rejects(service.market.getReview('not-found'), { code: 'NOT_FOUND' })
  await assert.rejects(service.events.getMatchEvents('2277873'), { code: 'NOT_FOUND' })
  await assert.rejects(service.analytics.getTeamRatings('1900'), { code: 'NOT_FOUND' })
  await assert.rejects(service.analytics.getTeamRatings('2022', { limit: -1 }), { code: 'INVALID_ARGUMENT' })
  await assert.rejects(service.analytics.getCalibration({ leagueId: '1' }), { code: 'UNSUPPORTED_FILTER' })
})
test('不夸大西甲详情或质量漏斗覆盖范围', async () => {
  const matches = (await service.laliga.listMatches()).data
  assert.equal(matches.length, 380)
  assert.ok(matches.every(m => !m.hasDetails))
  const example = (await service.laliga.getUnboundExample()).data
  assert.equal(example.matchId, null)
  assert.equal(example.shots.length, 29)
  assert.equal(example.passes.length, 87)
  const season = (await service.laliga.getSeasonData()).data
  assert.equal(season.players.length, 265)
  assert.equal(season.teams.length, 20)
  const quality = (await service.quality.getSummary()).data
  assert.equal(quality.funnelAvailable, false)
  assert.deepEqual(quality.funnel, [])
  assert.equal((await service.analytics.getCalibration()).data.bins.length, 8)
  assert.equal((await service.analytics.getLeagueDistribution()).data.length, 108)
})

test('API mode uses backend responses without mock fallback', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url === '/api/matches') return Response.json({ data: [{ id: 'from-db' }] })
    assert.equal(url, '/api/matches/missing%2Fid/review')
    return Response.json({ code: 'NOT_FOUND' }, { status: 404 })
  })
  const api = createDataService('api')
  assert.deepEqual((await api.market.listMatches()).data, [{ id: 'from-db' }])
  await assert.rejects(api.market.getReview('missing/id'), { code: 'NOT_FOUND' })
})
