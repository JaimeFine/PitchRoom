import type { EChartsOption, LineSeriesOption, ScatterSeriesOption } from 'echarts'
import type { CalibrationBin, OddsSnapshot, ScoreObservation, Shot, TeamRating } from '../types/data'
import { chartPalette } from './chart-theme'

export type MatchPhase = 'all' | 'pre' | 'live'
const scoreColor = '#f48e95'
const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' ? value as Record<string, unknown> : {}
const numeric = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
const percent = (value: unknown) => numeric(value) ? `${((value as number) * 100).toFixed(1)}%` : '暂无'

// 将没有时区的源年月日映射到固定坐标，再用UTC格式化还原原样文字。
// 这是绘图坐标约定，不表示源时间已被认定为UTC。
export function sourceTimeToAxis(time: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(time)
  if (!match) throw new Error(`无法识别源时间：${time}`)
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number)
  const value = Date.UTC(year!, month! - 1, day!, hour!, minute!, second!)
  if (formatSourceTime(value) !== time) throw new Error(`无效源时间：${time}`)
  return value
}
export function formatSourceTime(value: number) { return new Date(value).toISOString().slice(0, 19).replace('T', ' ') }

export function filterSnapshots(rows: readonly OddsSnapshot[], companies: readonly string[], phase: MatchPhase) {
  return rows.filter(r => (!companies.length || companies.includes(r.bookmakerName)) && (phase === 'all' || r.phase === phase))
}

function marketTooltip(params: unknown): string {
  const points = (Array.isArray(params) ? params : [params]).map(record)
  const firstValue = points.map(p => p.value).find(Array.isArray)
  const title = Array.isArray(firstValue) && numeric(firstValue[0]) ? `${formatSourceTime(firstValue[0] as number)}（源时间）` : '快照观测'
  return [title, ...points.map(p => {
    const value = Array.isArray(p.value) ? p.value[1] : null
    const data = record(p.data)
    if (p.seriesName === '比分观测') return data.kind === 'conflict' ? '比分观测：同一时刻存在冲突' : `比分观测：${String(data.scoreLabel ?? '暂无')}`
    return `${String(p.seriesName)}：${numeric(value) ? (value as number).toFixed(2) : '暂无'} 水位`
  })].join('\n')
}

function marketLines(all: readonly OddsSnapshot[], companies: readonly string[], phase: MatchPhase): LineSeriesOption[] {
  const colors = [...new Set(all.map(r => r.bookmakerName))].sort()
  const rows = filterSnapshots(all, companies, phase)
    .sort((a, b) => a.time.localeCompare(b.time) || a.eventOrder - b.eventOrder)
  return colors.filter(name => rows.some(r => r.bookmakerName === name)).map(name => ({
    id: `odds-${name}`, name, type: 'line', showSymbol: false, connectNulls: false,
    lineStyle: { width: 1.5, color: chartPalette[colors.indexOf(name) % chartPalette.length] },
    itemStyle: { color: chartPalette[colors.indexOf(name) % chartPalette.length] },
    emphasis: { focus: 'series', lineStyle: { width: 3 } },
    data: rows.filter(r => r.bookmakerName === name).map(r => [sourceTimeToAxis(r.time), r.homeOdds]),
  }))
}

function marketBase(): EChartsOption {
  return {
    useUTC: true,
    grid: { left: 18, right: 24, top: 75, bottom: 96, containLabel: true },
    legend: { type: 'scroll', top: 8, left: 15, right: 15, itemWidth: 18 },
    tooltip: { trigger: 'axis', renderMode: 'richText', confine: true, formatter: marketTooltip },
    xAxis: { type: 'time', name: '源时间', nameLocation: 'middle', nameGap: 44, splitNumber: 4, axisLabel: { hideOverlap: true, formatter: (value: number) => { const text = formatSourceTime(value); return `${text.slice(5, 10)}\n${text.slice(11, 16)}` } } },
    yAxis: { type: 'value', name: '主队水位', min: 0 },
    dataZoom: [{ type: 'inside', filterMode: 'none' }, { type: 'slider', bottom: 10, height: 22, filterMode: 'none' }],
  }
}

export function buildOddsOption(snapshots: readonly OddsSnapshot[], companies: readonly string[] = []): EChartsOption {
  return { ...marketBase(), series: marketLines(snapshots, companies, 'pre') }
}

export function buildProgressOption(snapshots: readonly OddsSnapshot[], observations: readonly ScoreObservation[], companies: readonly string[] = [], phase: MatchPhase = 'live'): EChartsOption {
  const series = marketLines(snapshots, companies, phase)
  const scores = phase === 'pre' ? [] : [...observations].sort((a, b) => a.time.localeCompare(b.time))
  if (scores.length) {
    const scoreData: { value: (number | null)[]; scoreLabel: string; kind: ScoreObservation['kind'] }[] = []
    let stable: ScoreObservation | undefined
    for (const observation of scores) {
      const time = sourceTimeToAxis(observation.time)
      // 保留冲突前最后一个已知比分的水平段，冲突本身仍作为断点。
      if (observation.kind === 'conflict' && stable) scoreData.push({ value: [time, stable.scores[0]?.total ?? null], scoreLabel: stable.scores[0]?.label ?? '', kind: stable.kind })
      scoreData.push({ value: [time, observation.kind === 'conflict' ? null : (observation.scores[0]?.total ?? null)], scoreLabel: observation.scores.map(s => s.label).join(' / '), kind: observation.kind })
      if (observation.kind !== 'conflict') stable = observation
    }
    const maxTime = Math.max(...filterSnapshots(snapshots, companies, phase).map(r => sourceTimeToAxis(r.time)), ...scoreData.map(d => d.value[0] as number))
    const last = scores.at(-1)
    // 将最后已观测比分延续到该图最后快照；不推断其后的赛果。
    if (last && last.kind !== 'conflict' && maxTime > sourceTimeToAxis(last.time)) {
      scoreData.push({ value: [maxTime, last.scores[0]?.total ?? null], scoreLabel: last.scores[0]?.label ?? '', kind: last.kind })
    }
    series.push({
      id: 'observed-score', name: '比分观测', type: 'line', yAxisIndex: 1, step: 'end',
      showSymbol: false, connectNulls: false, z: 8,
      lineStyle: { width: 3, color: scoreColor }, itemStyle: { color: scoreColor }, data: scoreData,
      markLine: {
        silent: true, symbol: ['none', 'none'], animation: false,
        lineStyle: { type: 'dashed', color: scoreColor, opacity: .65 },
        label: { color: '#f4a2a8', fontSize: 12, position: 'insideEndTop', rotate: 90, formatter: '{b}' },
        data: scores.filter(o => o.kind === 'change').map(o => ({ name: o.scores[0]?.label ?? '', xAxis: sourceTimeToAxis(o.time) })),
      },
    })
  }
  const maximumGoals = Math.max(0, ...scores.flatMap(o => o.scores.map(s => s.total)))
  return {
    ...marketBase(), grid: { left: 18, right: 24, top: 80, bottom: 96, containLabel: true },
    yAxis: [
      { type: 'value', name: '主队水位', min: 0 },
      { type: 'value', name: '总进球', position: 'right', min: 0, max: Math.max(1, maximumGoals + 1), minInterval: 1, show: scores.length > 0, splitLine: { show: false } },
    ], series,
  }
}

export function buildRatingOption(input: readonly TeamRating[]): EChartsOption {
  const rows = input.filter(r => r.rating !== null).sort((a, b) => b.rating! - a.rating!).slice(0, 10)
  const categories = rows.map(r => rows.filter(other => other.teamName === r.teamName).length > 1 ? `${r.teamName}（${r.leagueId}）` : r.teamName)
  const data = rows.map(r => ({ value: r.rating, row: r }))
  return {
    grid: { left: 14, right: 65, top: 20, bottom: 42, containLabel: true },
    xAxis: { type: 'value', name: '市场实力评分', nameLocation: 'middle', nameGap: 28, splitNumber: 4, axisLabel: { hideOverlap: true } },
    yAxis: { type: 'category', inverse: true, data: categories, axisLabel: { width: 115, overflow: 'truncate', interval: 0 } },
    tooltip: { trigger: 'item', renderMode: 'richText', confine: true, formatter: (params: unknown) => {
      const row = record(record(record(params).data).row)
      return [String(row.teamName), `市场评级：${numeric(row.rating) ? (row.rating as number).toFixed(3) : '暂无'}`, `比赛数：${String(row.matches)}`, `胜率：${percent(row.winRate)}`, `上盘打出率：${percent(row.handicapWinRate)}`].join('\n')
    } },
    series: [{ id: 'team-rating', name: '市场评级', type: 'bar', realtimeSort: false, barMaxWidth: 27, data,
      itemStyle: { color: '#80baff', borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', color: '#b9d8ff', fontSize: 14, formatter: p => numeric(p.value) ? (p.value as number).toFixed(3) : '暂无' },
    }],
    media: [
      { query: { maxWidth: 380 }, option: { grid: { right: 54 }, yAxis: { axisLabel: { width: 70 } }, xAxis: { splitNumber: 2 } } },
      { option: { grid: { right: 65 }, yAxis: { axisLabel: { width: 115 } }, xAxis: { splitNumber: 4 } } },
    ],
  }
}

export function visibleShots(input: readonly Shot[], goalsOnly: boolean, team = '', player = '') {
  return input.filter(s => s.period !== 5 && (!goalsOnly || s.isGoal) && (!team || s.team === team) && (!player || s.player === player) && s.x !== null && s.y !== null)
}

function pitchLines(): LineSeriesOption[] {
  const lines = [
    [[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]], [[60, 0], [60, 80]],
    [[0, 18], [18, 18], [18, 62], [0, 62]], [[120, 18], [102, 18], [102, 62], [120, 62]],
    [[0, 30], [6, 30], [6, 50], [0, 50]], [[120, 30], [114, 30], [114, 50], [120, 50]],
    Array.from({ length: 73 }, (_, i) => [60 + Math.cos(i * Math.PI / 36) * 10, 40 + Math.sin(i * Math.PI / 36) * 10]),
  ]
  return lines.map((data, i) => ({ id: `pitch-${i}`, type: 'line', data, silent: true, showSymbol: false, lineStyle: { color: '#648f87', width: 1.2 }, tooltip: { show: false }, animation: false, z: 0 }))
}

export function buildShotsOption(input: readonly Shot[], goalsOnly = false, teamColors = false, team = '', player = ''): EChartsOption {
  const rows = visibleShots(input, goalsOnly, team, player)
  const teams = [...new Set(input.map(s => s.team))].sort()
  const groups = new Map<string, Shot[]>()
  for (const shot of rows) {
    const name = `${teamColors ? `${shot.team} · ` : ''}${shot.isGoal ? '进球' : '未进球'}`
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(shot)
  }
  const shots: ScatterSeriesOption[] = [...groups].map(([name, values]) => {
    const goal = values[0]!.isGoal
    const color = teamColors ? chartPalette[teams.indexOf(values[0]!.team) % chartPalette.length] : goal ? scoreColor : '#80baff'
    return {
      id: `shots-${name}`, name, type: 'scatter', z: goal ? 4 : 3, symbol: goal ? 'diamond' : 'circle',
      symbolSize: (value: unknown) => Math.max(7, Array.isArray(value) && numeric(value[2]) ? (value[2] as number) * 60 : 7),
      itemStyle: { color, opacity: goal ? .95 : .65, borderColor: goal ? '#fff0e8' : color, borderWidth: goal ? 1.5 : .6 },
      emphasis: { scale: 1.25, itemStyle: { opacity: 1, borderWidth: 2 } },
      data: values.map(shot => ({ name: shot.player, value: [shot.x, shot.y, shot.xg], shot })),
    }
  })
  return {
    grid: { left: 16, right: 16, top: 52, bottom: 24 },
    legend: { type: 'scroll', data: [...groups.keys()], left: 12, right: 12, top: 10 },
    xAxis: { type: 'value', min: 0, max: 120, show: false },
    yAxis: { type: 'value', min: 0, max: 80, inverse: true, show: false },
    tooltip: { trigger: 'item', renderMode: 'richText', confine: true, formatter: (params: unknown) => {
      const shot = record(record(record(params).data).shot)
      return [`${String(shot.player)} · ${String(shot.team)}`, `${String(shot.minute)} 分钟 · ${String(shot.outcome)}`, `xG：${numeric(shot.xg) ? (shot.xg as number).toFixed(3) : '暂无'}`, `位置：${String(shot.x)}, ${String(shot.y)}`].join('\n')
    } },
    series: [...pitchLines(), ...shots],
  }
}

export function buildCalibrationOption(input: readonly CalibrationBin[], showSamples = false): EChartsOption {
  const bins = input.filter(b => b.predictedProbability !== null && b.actualRate !== null)
  const maxSamples = Math.max(1, ...bins.map(b => b.sampleCount))
  return {
    grid: { left: 18, right: 24, top: 65, bottom: 60, containLabel: true },
    legend: { type: 'scroll', top: 8 },
    xAxis: { type: 'value', name: '隐含上盘概率', nameLocation: 'middle', nameGap: 32, min: 0, max: 1, splitNumber: 4, axisLabel: { formatter: (v: number) => `${Math.round(v * 100)}%` } },
    yAxis: { type: 'value', name: '实际上盘打出率', min: 0, max: 1, splitNumber: 4, axisLabel: { formatter: (v: number) => `${Math.round(v * 100)}%` } },
    tooltip: { trigger: 'item', renderMode: 'richText', confine: true, formatter: (params: unknown) => {
      const bin = record(record(record(params).data).bin)
      return [`分箱：${String(bin.bin)}`, `隐含上盘概率：${percent(bin.predictedProbability)}`, `实际上盘打出率：${percent(bin.actualRate)}`, `样本数：${numeric(bin.sampleCount) ? (bin.sampleCount as number).toLocaleString() : '暂无'} 场`].join('\n')
    } },
    series: [
      { id: 'perfect-calibration', name: '理想参考', type: 'line', data: [[0, 0], [1, 1]], silent: true, symbol: 'none', lineStyle: { type: 'dashed', color: '#7e8fa9', width: 1.5 }, itemStyle: { color: '#7e8fa9' } },
      { id: 'observed-calibration', name: '实际校准', type: 'line', showAllSymbol: true, symbol: 'circle',
        symbolSize: (_value: unknown, params) => { const n = record(record(params.data).bin).sampleCount; return showSamples && numeric(n) ? 7 + Math.sqrt((n as number) / maxSamples) * 15 : 8 },
        lineStyle: { width: 2.5, color: '#80baff' }, itemStyle: { color: '#80baff', borderColor: '#dbeaff', borderWidth: 1 },
        data: bins.map(bin => ({ value: [bin.predictedProbability, bin.actualRate], bin })),
      },
    ],
  }
}
