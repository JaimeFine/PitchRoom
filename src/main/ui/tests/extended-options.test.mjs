import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { hourlyDispersion } from '../scripts/mock-utils.mjs'
let server, charts
const read = name => JSON.parse(readFileSync(new URL(`../src/mocks/data/${name}.json`, import.meta.url), 'utf8'))
const market = read('market'), stats = read('team-stats'), events = read('events')
before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
  charts = await server.ssrLoadModule('/src/lib/extended-options.ts')
})
after(async () => { await server?.close() })

test('G09全量桶与已生成数据一致，公司和阶段过滤后重新计算', () => {
  assert.deepEqual(charts.calculateDispersion(market.snapshots, [], 'all'), market.hourlyDispersion)
  const filtered = market.snapshots.filter(s => s.bookmakerName === 'Crown' && s.phase === 'pre')
  assert.deepEqual(charts.calculateDispersion(market.snapshots, ['Crown'], 'pre'), hourlyDispersion(filtered))
})
test('G09零水位保留、空值排除、少于3条的桶不绘制，采用n−1', () => {
  const rows = [0, 1, 2, null].map(homeOdds => ({ homeOdds, time: '2022-01-01 01:00:00', phase: 'live', bookmakerName: 'A' }))
  assert.equal(charts.calculateDispersion(rows)[0].standardDeviation, 1)
  assert.equal(charts.calculateDispersion(rows)[0].sampleCount, 3)
  assert.deepEqual(charts.calculateDispersion(rows.slice(0, 2)), [])
  const option = charts.buildDispersionOption(charts.calculateDispersion(rows))
  assert.equal(option.series[0].data[0].row.sampleCount, 3)
  assert.equal(option.dataZoom.length, 2)
})
test('G04遍历81场，7个雷达上限覆盖实际值，百分比不重复乘100', () => {
  for (const match of stats.matches) {
    const teams = stats.rows.filter(t => t.fixtureId === match.id)
    const before = JSON.stringify(teams)
    const radar = charts.buildComparisonOption(teams, 'radar')
    const metrics = charts.comparisonMetrics.filter(m => teams.every(t => t.metrics[m.key] !== null))
    metrics.forEach((m, i) => teams.forEach(t => assert.ok(radar.radar.indicator[i].max >= t.metrics[m.key])))
    assert.deepEqual(radar.series[0].data[0].value, metrics.map(m => teams[0].metrics[m.key]))
    const bar = charts.buildComparisonOption(teams, 'bar')
    assert.equal(bar.grid.length, 7)
    assert.equal(bar.series[4].data[0], teams[0].metrics.possessionPercent)
    assert.equal(JSON.stringify(teams), before)
  }
})
test('G04缺失值不补零，雷达剔除不完整维度，双柱和明细保持暂无', () => {
  const teams = structuredClone(stats.rows.slice(0, 2))
  teams[0].metrics.shots = null
  teams[1].metrics.offsides = 30
  const radar = charts.buildComparisonOption(teams, 'radar')
  assert.equal(radar.radar.indicator.length, 6)
  assert.ok(radar.radar.indicator.at(-1).max >= 30)
  assert.equal(charts.buildComparisonOption(teams, 'bar').series[0].data[0], null)
  assert.equal(charts.metricText(null, '次'), '暂无')
  assert.equal(charts.metricText(0, '次'), '0次')
})
test('G07五场累计总量与原始非点球大战事件一致，保留同分钟顺序，不修改数据', () => {
  for (const timeline of events.timelines) {
    const original = JSON.stringify(timeline.series)
    const option = charts.buildXgOption(timeline.series)
    timeline.series.forEach((s, i) => {
      const expected = events.shots.filter(r => r.matchId === timeline.matchId && r.team === s.team && r.period < 5).reduce((n, r) => n + (r.xg ?? 0), 0)
      assert.ok(Math.abs(option.series[i].data.at(-1)[1] - expected) < .00001)
      assert.equal(option.series[i].step, 'end')
      assert.deepEqual(option.series[i].data.slice(0, s.points.length), s.points.map(p => [p.minute, p.xg]))
    })
    assert.equal(JSON.stringify(timeline.series), original)
  }
})
test('G07只延长末值至两队最后已知射门分钟，不猜测完整比赛结束时间', () => {
  const input = [{ team: 'A', points: [{ minute: 0, xg: 0 }, { minute: 46, xg: .1 }, { minute: 46, xg: .3 }] }, { team: 'B', points: [{ minute: 0, xg: 0 }, { minute: 95, xg: .4 }] }]
  const option = charts.buildXgOption(input)
  assert.equal(option.xAxis.max, 95)
  assert.deepEqual(option.series[0].data, [[0, 0], [46, .1], [46, .3], [95, .3]])
})
