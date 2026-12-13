import { appConfig } from '../config'
import { loadMock } from '../mocks/loaders'
import type { DataMode, DataResult, RequestOptions, SourceMeta } from '../types/data'
import { DataServiceError } from './errors'

export { DataServiceError } from './errors'
export type * from '../types/data'

function result<T>(meta: SourceMeta, data: T): DataResult<T> { return { meta, data } }

/** 页面只调用这里，mock转换和将来的后端响应适配均留在数据层。 */
export function createDataService(mode: DataMode = appConfig.dataMode) {
  async function request<T>(path: string, action: () => Promise<T>, options: RequestOptions = {}): Promise<T> {
    options.signal?.throwIfAborted()
    if (mode === 'api') {
      const response = await fetch(`${appConfig.apiBaseUrl.replace(/\/$/, "")}${path}`, { signal: options.signal })
      if (!response.ok) {
        const error = await response.json().catch(() => null)
        options.signal?.throwIfAborted()
        const code = error?.code
        throw new DataServiceError(code === 'NOT_FOUND' || code === 'UNSUPPORTED_FILTER' || code === 'INVALID_ARGUMENT' ? code : 'API_ERROR', error?.message || `HTTP ${response.status}`)
      }
      return await response.json() as T
    }
    const value = await action()
    options.signal?.throwIfAborted()
    // JSON模块会被缓存，每次返回副本，筛选和图表加工不得污染后续请求。
    return structuredClone(value)
  }
  const missing = (label: string): never => { throw new DataServiceError('NOT_FOUND', `当前样例没有${label}。`) }

  return {
    market: {
      listMatches: (options?: RequestOptions) => request('/matches', async () => {
        const file = await loadMock('market')
        return result(file.meta, file.matches)
      }, options),
      getReview: (matchId: string, options?: RequestOptions) => request(`/matches/${encodeURIComponent(matchId)}/review`, async () => {
        const file = await loadMock('market')
        const match = file.matches.find(m => m.id === matchId) ?? missing(`市场比赛${matchId}`)
        return result(file.meta, {
          match, snapshots: file.snapshots.filter(s => s.matchId === matchId),
          scoreObservations: file.scoreObservations, hourlyDispersion: file.hourlyDispersion,
          diagnostics: file.diagnostics,
        })
      }, options),
    },
    analytics: {
      listSeasons: (options?: RequestOptions) => request('/analytics/seasons', async () => {
        const file = await loadMock('ratings')
        return result(file.meta, file.seasons)
      }, options),
      getTeamRatings: (season: string, filters: { leagueId?: string; limit?: number } = {}, options?: RequestOptions) => request(`/analytics/team-rating?${new URLSearchParams({ season, limit: String(filters.limit ?? 10), ...(filters.leagueId ? { leagueId: filters.leagueId } : {}) })}`, async () => {
        const file = await loadMock('ratings')
        if (!file.seasons.includes(season)) missing(`赛季${season}`)
        const limit = filters.limit ?? 10
        if (!Number.isInteger(limit) || limit < 1) throw new DataServiceError('INVALID_ARGUMENT', '榜单条数必须为正整数。')
        const rows = file.rows.filter(r => r.season === season && (!filters.leagueId || r.leagueId === filters.leagueId))
          .sort((a, b) => (b.rating ?? -Infinity) - (a.rating ?? -Infinity) || a.teamName.localeCompare(b.teamName, 'zh-CN'))
          .slice(0, limit)
        return result(file.meta, rows)
      }, options),
      getCalibration: (filters: { leagueId?: string } = {}, options?: RequestOptions) => request('/analytics/calibration' + (filters.leagueId ? `?leagueId=${encodeURIComponent(filters.leagueId)}` : ''), async () => {
        if (filters.leagueId) throw new DataServiceError('UNSUPPORTED_FILTER', '校准样例只有全局分箱，无法按联赛筛选。')
        const { meta, ...data } = await loadMock('calibration')
        return result(meta, data)
      }, options),
      getLeagueDistribution: (options?: RequestOptions) => request('/analytics/leagues', async () => {
        const file = await loadMock('leagues')
        return result(file.meta, file.rows)
      }, options),
    },
    teamStats: {
      listMatches: (options?: RequestOptions) => request('/team-stats', async () => {
        const file = await loadMock('teamStats')
        return result(file.meta, file.matches)
      }, options),
      getMatchStats: (fixtureId: string, options?: RequestOptions) => request(`/team-stats/${encodeURIComponent(fixtureId)}`, async () => {
        const file = await loadMock('teamStats')
        const match = file.matches.find(m => m.id === fixtureId) ?? missing(`技术统计比赛${fixtureId}`)
        return result(file.meta, { match, teams: file.rows.filter(r => r.fixtureId === fixtureId).sort((a, b) => Number(b.isHome) - Number(a.isHome)) })
      }, options),
    },
    events: {
      listMatches: (options?: RequestOptions) => request('/events', async () => {
        const file = await loadMock('events')
        return result(file.meta, file.matches)
      }, options),
      getMatchEvents: (matchId: string, options?: RequestOptions) => request(`/events/${encodeURIComponent(matchId)}`, async () => {
        const file = await loadMock('events')
        const match = file.matches.find(m => m.id === matchId) ?? missing(`世界杯事件比赛${matchId}`)
        return result(file.meta, { match, shots: file.shots.filter(s => s.matchId === matchId), xgSeries: file.timelines.find(t => t.matchId === matchId)?.series ?? [] })
      }, options),
    },
    laliga: {
      listMatches: (options?: RequestOptions) => request('/laliga/matches', async () => {
        const file = await loadMock('laliga')
        return result(file.meta, file.matches)
      }, options),
      getSeasonData: (options?: RequestOptions) => request('/laliga/season', async () => {
        const file = await loadMock('laliga')
        return result(file.meta, { players: file.players, teams: file.teams })
      }, options),
      getUnboundExample: (options?: RequestOptions) => request('/laliga/unbound-example', async () => {
        const file = await loadMock('laliga')
        return result(file.meta, file.unboundExample)
      }, options),
    },
    quality: {
      getSummary: (options?: RequestOptions) => request('/quality', async () => {
        const { meta, ...data } = await loadMock('quality')
        return result(meta, data)
      }, options),
    },
  }
}

export const dataService = createDataService()
