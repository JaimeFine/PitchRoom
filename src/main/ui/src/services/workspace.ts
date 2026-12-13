import { dataService } from './index'
import type { CalibrationBin, OddsSnapshot, ScoreObservation, Shot, TeamRating, TeamStats, XgSeries, SourceMeta } from '../types/data'
import type { PageKind } from '../config/pages'

export interface MetricSummary { label: string; value: string | number; unit?: string; note: string }
export interface PageSummary {
  sources: SourceMeta[]
  options: { id: string; label: string }[]
  metrics: MetricSummary[]
  context?: { label: string; caption: string; valueLabel: string; value: string }
  previews: Record<string, string[]>
  snapshots?: OddsSnapshot[]
  scoreObservations?: ScoreObservation[]
  calibrationBins?: CalibrationBin[]
  shots?: Shot[]
  rankings?: TeamRating[]
  teamStats?: TeamStats[]
  xgSeries?: XgSeries[]
  coverage?: { label: string; value: number; description: string; icon: string }[]
}

// 页面摘要来自统一服务；这里只负责格式化和布局，不重写统计算法。
export async function loadWorkspacePage(kind: PageKind, selection: string, signal: AbortSignal): Promise<PageSummary> {
  const options = { signal }
  if (kind === 'review') {
    const [matches, response] = await Promise.all([dataService.market.listMatches(options), dataService.market.getReview(selection, options)])
    const d = response.data
    const companies = new Set(d.snapshots.map(s => s.bookmakerName)).size
    const lastScore = d.scoreObservations.filter(o => o.kind !== 'conflict').at(-1)?.scores[0]?.label || '暂无'
    return {
      sources: [response.meta], options: matches.data, snapshots: d.snapshots, scoreObservations: d.scoreObservations,
      context: { label: d.match.label.split(' · ')[0]!, caption: `${d.match.label.split(' · ').slice(1).join(' · ')} · 精选复盘 ${selection}`, valueLabel: '最后观测比分', value: lastScore.replace('-', ' : ') },
      metrics: [
        { label: '当前筛选快照', value: d.snapshots.length.toLocaleString(), unit: '条', note: '按公司与赛前 / 赛中范围筛选' },
        { label: '博彩公司覆盖', value: companies, unit: '家', note: '同场多家公司水位记录' },
        { label: '快照时间跨度', value: `${d.snapshots[0]?.time.slice(5, 10)} — ${d.snapshots.at(-1)?.time.slice(5, 10)}`, note: '保留源数据时间，时区待确认' },
      ],
      previews: { G23: [`赛前 ${d.snapshots.filter(s => s.phase === 'pre').length.toLocaleString()} 条 / 赛中 ${d.snapshots.filter(s => s.phase === 'live').length.toLocaleString()} 条`] },
    }
  }
  if (kind === 'analytics') {
    const [seasons, ratings, calibration] = await Promise.all([dataService.analytics.listSeasons(options), dataService.analytics.getTeamRatings(selection, {}, options), dataService.analytics.getCalibration({}, options)])
    const bins = calibration.data.bins
    return {
      sources: [ratings.meta, calibration.meta], options: seasons.data.map(s => ({ id: s, label: `${s} 赛季` })), rankings: ratings.data, calibrationBins: bins,
      metrics: [
        { label: '赛季覆盖', value: seasons.data.length, unit: '季', note: '2014 — 2022 年市场评级样例' },
        { label: '当前赛季', value: selection, note: '球队榜单随赛季更新' },
        { label: '校准样本数', value: bins.reduce((n, b) => n + b.sampleCount, 0).toLocaleString(), unit: '场', note: '全局8个分箱合计，与赛季筛选独立' },
      ],
      previews: { G16: [`可用分箱 ${bins.length} 组`, '不受上方赛季选择影响'] },
    }
  }
  if (kind === 'teams') {
    const [matches, stats] = await Promise.all([dataService.teamStats.listMatches(options), dataService.teamStats.getMatchStats(selection, options)])
    const teams = stats.data.teams
    return {
      sources: [stats.meta], options: matches.data, teamStats: teams,
      context: { label: stats.data.match.label, caption: `${teams[0]?.leagueName || ''} · 技术统计比赛 ${selection}`, valueLabel: '球队统计中的进球', value: teams.map(t => t.goals ?? '—').join(' : ') },
      metrics: [
        { label: '可选比赛', value: matches.data.length, unit: '场', note: '独立的API-Football比赛编号' },
        { label: '技术对比', value: 7, unit: '项', note: '射门、射正、控球、传球成功率等' },
        { label: '当前比赛编号', value: selection, note: '支持通过上方选择器搜索队名' },
      ],
      previews: { G04: teams.map(t => `${t.teamName} · 控球率 ${t.metrics.possessionPercent === null ? '暂无' : `${t.metrics.possessionPercent}%`} · 射门 ${t.metrics.shots ?? '暂无'}次`) },
    }
  }
  if (kind === 'events') {
    const [matches, events] = await Promise.all([dataService.events.listMatches(options), dataService.events.getMatchEvents(selection, options)])
    const d = events.data
    return {
      sources: [events.meta], options: matches.data, shots: d.shots, xgSeries: d.xgSeries,
      context: { label: d.match.label, caption: '世界杯真实事件样例 · 不含点球大战', valueLabel: '球场坐标', value: '120 × 80' },
      metrics: [
        { label: '当前展示射门', value: d.shots.length, unit: '次', note: '包括进球与未进球射门' },
        { label: '射门事件中的进球', value: d.shots.filter(s => s.isGoal).length, unit: '次', note: '不包括点球大战，不代替完整赛果' },
        { label: '两队累计 xG', value: d.xgSeries.reduce((n, s) => n + (s.points.at(-1)?.xg || 0), 0).toFixed(2), note: '两队射门期望进球合计' },
      ],
      previews: { G07: d.xgSeries.map(s => `${s.team} · ${s.points.at(-1)?.xg.toFixed(2) ?? '—'} xG`) },
    }
  }
  const [quality, market, stats, events] = await Promise.all([dataService.quality.getSummary(options), dataService.market.listMatches(options), dataService.teamStats.listMatches(options), dataService.events.listMatches(options)])
  return {
    sources: [quality.meta, market.meta, stats.meta, events.meta], options: [], previews: {},
    metrics: quality.data.cards.map(c => ({ label: c.label, value: c.value.toLocaleString(), unit: c.unit, note: '交付材料中的历史规模' })),
    coverage: [
      { label: '市场赔率', value: market.data.length, description: '完整赔率时间序列', icon: 'review' },
      { label: '技术统计', value: stats.data.length, description: '双方球队技术指标', icon: 'teams' },
      { label: '世界杯事件', value: events.data.length, description: '射门坐标与累计xG', icon: 'events' },
    ],
  }
}
