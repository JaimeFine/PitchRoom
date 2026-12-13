import type { EChartsOption } from 'echarts'
import type { DispersionPoint, OddsSnapshot, TeamStats, XgSeries } from '../types/data'
import { filterSnapshots, sourceTimeToAxis, formatSourceTime } from './business-options'
import type { MatchPhase } from './business-options'
import { chartPalette } from './chart-theme'

export function calculateDispersion(input: readonly OddsSnapshot[], companies: readonly string[] = [], phase: MatchPhase = 'live'): DispersionPoint[] {
  const buckets = new Map<string, number[]>()
  for (const row of filterSnapshots(input, companies, phase)) {
    if (row.homeOdds === null) continue
    const hour = row.time.slice(0, 13) + ':00:00'
    const values = buckets.get(hour) || []
    values.push(row.homeOdds); buckets.set(hour, values)
  }
  return [...buckets].sort(([a], [b]) => a.localeCompare(b)).filter(([, v]) => v.length >= 3).map(([time, v]) => {
    const mean = v.reduce((a, b) => a + b, 0) / v.length
    return { time, sampleCount: v.length, standardDeviation: Number(Math.sqrt(v.reduce((sum, n) => sum + (n - mean) ** 2, 0) / (v.length - 1)).toFixed(6)) }
  })
}

export function buildDispersionOption(points: readonly DispersionPoint[]): EChartsOption {
  return {
    useUTC: true, grid: { left: 18, right: 25, top: 40, bottom: 92, containLabel: true },
    tooltip: { trigger: 'item', renderMode: 'richText', confine: true, formatter: (p: any) => `${p.data.row.time.slice(0, 13)}时（源时间）\n样本标准差：${p.data.row.standardDeviation.toFixed(4)}\n有效快照：${p.data.row.sampleCount}条` },
    xAxis: { type: 'time', splitNumber: 3, axisLabel: { hideOverlap: true, formatter: (v: number) => `${formatSourceTime(v).slice(5, 10)}\n${formatSourceTime(v).slice(11, 16)}` } },
    yAxis: { type: 'value', name: '水位样本标准差', min: 0 },
    dataZoom: [{ type: 'inside', filterMode: 'none' }, { type: 'slider', height: 22, bottom: 10, filterMode: 'none' }],
    series: [{ name: '小时内水位离散度', type: 'line', connectNulls: false, symbolSize: 7, areaStyle: { opacity: .15 }, data: points.map(p => ({ value: [sourceTimeToAxis(p.time), p.standardDeviation], row: p })) }],
  }
}

export const comparisonMetrics: { key: keyof TeamStats['metrics']; label: string; unit: string; reference: number }[] = [
  { key: 'shots', label: '射门', unit: '次', reference: 25 },
  { key: 'shotsOnGoal', label: '射正', unit: '次', reference: 12 },
  { key: 'possessionPercent', label: '控球率', unit: '%', reference: 100 },
  { key: 'passPercent', label: '传球成功率', unit: '%', reference: 100 },
  { key: 'corners', label: '角球', unit: '次', reference: 12 },
  { key: 'fouls', label: '犯规', unit: '次', reference: 25 },
  { key: 'offsides', label: '越位', unit: '次', reference: 6 },
]
export const metricText = (value: number | null | undefined, unit: string) => value == null ? '暂无' : `${value}${unit}`
export function buildComparisonOption(teams: readonly TeamStats[], mode: 'radar' | 'bar'): EChartsOption {
  const metrics = comparisonMetrics.filter(m => teams.every(t => t.metrics[m.key] !== null))
  const tooltip = { trigger: 'item' as const, renderMode: 'richText' as const, confine: true, formatter: (p: any) => {
    const team = teams.find(t => t.teamName === p.seriesName) || teams.find(t => t.teamName === p.name)
    return team ? [team.teamName, ...comparisonMetrics.map(m => `${m.label}：${metricText(team.metrics[m.key], m.unit)}`)].join('\n') : ''
  } }
  if (mode === 'radar') return {
    color: chartPalette.slice(0, 2), legend: { type: 'scroll', top: 0, data: teams.map(t => t.teamName) }, tooltip,
    radar: { center: ['50%', '54%'], radius: '60%', indicator: metrics.map(m => ({ name: m.label, max: Math.max(m.reference, ...teams.map(t => t.metrics[m.key]!)) * 1.05 })) },
    series: [{ type: 'radar', areaStyle: { opacity: .12 }, data: teams.map(t => ({ name: t.teamName, value: metrics.map(m => t.metrics[m.key]!) })) }],
  }
  // 各指标量纲不同，用各自面板和坐标轴展示原值，避免百分比压缩次数。
  return {
    color: chartPalette.slice(0, 2), legend: { type: 'scroll', top: 0 }, tooltip,
    grid: comparisonMetrics.map((_, i) => ({ left: 100, right: 42, top: 46 + i * 68, height: 44 })),
    xAxis: comparisonMetrics.map((m, i) => ({ type: 'value', gridIndex: i, min: 0, max: m.unit === '%' ? Math.max(100, ...teams.map(t => t.metrics[m.key] ?? 0)) : undefined, axisLabel: { fontSize: 12, hideOverlap: true }, splitNumber: 3 })),
    yAxis: comparisonMetrics.map((m, i) => ({ type: 'category', gridIndex: i, data: [m.label + (m.unit === '%' ? ' %' : ' 次')], axisLabel: { fontSize: 14 } })),
    series: comparisonMetrics.flatMap((m, i) => teams.map((t, j) => ({ name: t.teamName, type: 'bar' as const, xAxisIndex: i, yAxisIndex: i, barMaxWidth: 12, itemStyle: { color: chartPalette[j] }, data: [t.metrics[m.key]], label: { show: true, position: 'right' as const, formatter: () => metricText(t.metrics[m.key], m.unit), fontSize: 12 } }))),
  }
}

export function buildXgOption(input: readonly XgSeries[]): EChartsOption {
  const end = Math.max(0, ...input.flatMap(s => s.points.map(p => p.minute)))
  return {
    color: chartPalette.slice(0, 2), legend: { type: 'scroll', top: 0 },
    grid: { left: 18, right: 28, top: 55, bottom: 50, containLabel: true },
    tooltip: { trigger: 'item', renderMode: 'richText', confine: true, formatter: (p: any) => `${p.seriesName}\n${p.value[0]}分钟 · 累计 ${p.value[1].toFixed(3)} xG` },
    xAxis: { type: 'value', name: '分钟', nameLocation: 'middle', nameGap: 30, min: 0, max: end || 90, splitNumber: 5 }, yAxis: { type: 'value', name: '累计 xG', min: 0 },
    series: input.map(s => {
      const points = s.points.map(p => [p.minute, p.xg])
      if (points.length && points.at(-1)![0]! < end) points.push([end, points.at(-1)![1]!])
      return { name: s.team, type: 'line', step: 'end', symbolSize: 6, connectNulls: false, data: points }
    }),
  }
}
