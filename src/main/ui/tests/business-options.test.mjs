import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

let server, charts
const read = name => JSON.parse(readFileSync(new URL(`../src/mocks/data/${name}.json`, import.meta.url), 'utf8'))
const market = read('market'), ratings = read('ratings'), events = read('events'), calibration = read('calibration')
before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
  charts = await server.ssrLoadModule('/src/lib/business-options.ts')
})
after(async () => { await server?.close() })

test('源时间显示保持原样，时间坐标不受本机时区解释影响', () => {
  const source = '2022-10-13 03:41:00'
  assert.equal(charts.sourceTimeToAxis(source), Date.UTC(2022, 9, 13, 3, 41))
  assert.equal(charts.formatSourceTime(charts.sourceTimeToAxis(source)), source)
  assert.throws(() => charts.sourceTimeToAxis('10-13 03:41'))
  assert.throws(() => charts.sourceTimeToAxis('2022-02-30 03:41:00'))
})

test('G01仅绘制赛前真实快照，公司筛选不会混入赛中；颜色保持一致', () => {
  const all = charts.buildOddsOption(market.snapshots)
  assert.equal(all.useUTC, true)
  assert.equal(all.legend.type, 'scroll')
  assert.equal(all.dataZoom.length, 2)
  assert.equal(all.series.reduce((n, s) => n + s.data.length, 0), 1421)
  const one = charts.buildOddsOption(market.snapshots, ['Crown'])
  assert.equal(one.series.length, 1)
  assert.equal(one.series[0].name, 'Crown')
  assert.equal(one.series[0].lineStyle.color, all.series.find(s => s.name === 'Crown').lineStyle.color)
  assert.equal(one.series[0].data.length, market.snapshots.filter(s => s.phase === 'pre' && s.bookmakerName === 'Crown').length)
})

test('G23双轴按时间排序，6条比分变化线不包含初始0比0或5处冲突', () => {
  const option = charts.buildProgressOption(market.snapshots, market.scoreObservations, [], 'live')
  assert.equal(option.yAxis.length, 2)
  const score = option.series.find(s => s.id === 'observed-score')
  assert.equal(score.yAxisIndex, 1)
  assert.equal(score.step, 'end')
  assert.equal(score.connectNulls, false)
  assert.equal(score.data.filter(d => d.value[1] === null).length, 5)
  assert.equal(score.markLine.data.length, 6)
  assert.ok(!score.markLine.data.some(d => d.name === '0-0'))
  assert.ok(score.data.every((d, i) => i === 0 || d.value[0] >= score.data[i - 1].value[0]))
  assert.equal(score.data.at(-1).value[1], 6)
  const oddsCount = option.series.filter(s => s.id !== 'observed-score').reduce((n, s) => n + s.data.length, 0)
  assert.equal(oddsCount, 2002)
  const pre = charts.buildProgressOption(market.snapshots, market.scoreObservations, [], 'pre')
  assert.ok(!pre.series.some(s => s.id === 'observed-score'))
  assert.equal(pre.yAxis[1].show, false)
})

test('比分不随公司筛选改变；跳跃与回退不伪造进球标记', () => {
  const selected = charts.buildProgressOption(market.snapshots, market.scoreObservations, ['Crown'], 'live')
  const baseline = charts.buildProgressOption(market.snapshots, market.scoreObservations, [], 'live')
  assert.deepEqual(selected.series.at(-1).data, baseline.series.at(-1).data)
  const anomalies = market.scoreObservations.map(o => o.kind === 'change' ? { ...o, kind: 'jump' } : o)
  assert.equal(charts.buildProgressOption(market.snapshots, anomalies, [], 'live').series.at(-1).markLine.data.length, 0)
})

test('G12前十名按评分排序，完整保留提示字段，不启动赛跑或自动播放', () => {
  const rows = ratings.rows.filter(r => r.season === '2014')
  const before = JSON.stringify(rows)
  const option = charts.buildRatingOption(rows)
  assert.equal(option.series[0].data.length, 10)
  assert.equal(option.yAxis.inverse, true)
  assert.equal(option.series[0].realtimeSort, false)
  assert.equal(option.timeline, undefined)
  assert.ok(option.series[0].data.every((d, i, array) => !i || array[i - 1].value >= d.value))
  assert.equal(JSON.stringify(rows), before)
  const tooltip = option.tooltip.formatter({ data: option.series[0].data[0] })
  assert.match(tooltip, /比赛数/)
  assert.match(tooltip, /胜率/)
})

test('G06坐标与进球筛选正确，球队着色不丢失数据或改变原坐标', () => {
  const shots = events.shots.filter(s => s.matchId === '3869685')
  const base = charts.buildShotsOption(shots)
  assert.equal(base.xAxis.max, 120)
  assert.equal(base.yAxis.max, 80)
  assert.equal(base.yAxis.inverse, true)
  const scatter = base.series.filter(s => s.type === 'scatter')
  assert.equal(scatter.reduce((n, s) => n + s.data.length, 0), 30)
  assert.ok(base.series.filter(s => s.type === 'line').every(s => s.silent))
  const goals = charts.buildShotsOption(shots, true, true).series.filter(s => s.type === 'scatter')
  assert.equal(goals.reduce((n, s) => n + s.data.length, 0), 6)
  assert.ok(goals.every(s => s.symbol === 'diamond' && s.data.every(d => d.shot.isGoal)))
  assert.ok(goals.every(s => s.data.every(d => d.value[0] === d.shot.x && d.value[1] === d.shot.y)))
  assert.ok(goals.every(s => s.symbolSize([108, 40, 0.8]) > s.symbolSize([108, 40, 0.01])))
})

test('未知射门坐标不补零，点球大战不绘制；缺失xG保持暂无', () => {
  const shot = events.shots[0]
  const source = [{ ...shot, x: null }, { ...shot, period: 5 }, { ...shot, xg: null }]
  assert.equal(charts.visibleShots(source, false).length, 1)
  const option = charts.buildShotsOption(source)
  const point = option.series.find(s => s.type === 'scatter').data[0]
  assert.equal(point.value[2], null)
  assert.match(option.tooltip.formatter({ data: point }), /xG：暂无/)
})

test('G16使用全局8分箱和正确概率口径，点大小开关只改变显示', () => {
  const a = charts.buildCalibrationOption(calibration.bins, false)
  const b = charts.buildCalibrationOption(calibration.bins, true)
  assert.deepEqual(a.series[0].data, [[0, 0], [1, 1]])
  assert.equal(a.series[1].data.length, 8)
  assert.deepEqual(a.series[1].data, b.series[1].data)
  const tiny = a.series[1].data[0], large = a.series[1].data[4]
  assert.equal(a.series[1].symbolSize(null, { data: tiny }), 8)
  assert.ok(b.series[1].symbolSize(null, { data: large }) > b.series[1].symbolSize(null, { data: tiny }))
  const tooltip = a.tooltip.formatter({ data: tiny })
  assert.match(tooltip, /隐含上盘概率/)
  assert.match(tooltip, /实际上盘打出率/)
  assert.match(tooltip, /样本数/)
})
