import type { PageKind } from '../config/pages'
import type { MatchPhase } from './business-options'

export interface PageFilterState {
  selection: string
  companies: string[]
  phase: MatchPhase
  goalsOnly: boolean
  teamColors: boolean
  showSamples: boolean
  team: string
  player: string
}
type Query = Record<string, unknown>
type FilterStorage = Pick<Storage, 'getItem' | 'setItem'>
export const filterQueryKeys: Record<PageKind, string[]> = {
  review: ['company', 'phase'], analytics: ['season', 'samples'],
  events: ['match', 'goals', 'colors', 'team', 'player'], teams: ['match'], quality: [],
}
const text = (value: unknown, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : ''
const scalar = (value: unknown) => Array.isArray(value) ? value[0] : value
const enabled = (value: unknown) => value === true || scalar(value) === '1'

export function defaultFilters(kind: PageKind, reviewId = '2277873'): PageFilterState {
  return { selection: { review: reviewId, analytics: '2022', events: '3869685', teams: '867990', quality: '' }[kind], companies: [], phase: 'live', goalsOnly: false, teamColors: false, showSamples: false, team: '', player: '' }
}

export function normalizeFilters(kind: PageKind, input: Partial<Record<keyof PageFilterState, unknown>>, reviewId = '2277873'): PageFilterState {
  const state = defaultFilters(kind, reviewId)
  if (kind !== 'review' && kind !== 'quality') state.selection = text(scalar(input.selection), 64) || state.selection
  if (kind === 'analytics' && !/^\d{4}$/.test(state.selection)) state.selection = '2022'
  if (kind === 'review') {
    const companies = Array.isArray(input.companies) ? input.companies : typeof input.companies === 'string' ? [input.companies] : []
    state.companies = [...new Set(companies.map(v => text(v, 64)).filter(Boolean))].slice(0, 16).sort()
    if (input.phase === 'all' || input.phase === 'pre' || input.phase === 'live') state.phase = input.phase
  }
  if (kind === 'analytics') state.showSamples = enabled(input.showSamples)
  if (kind === 'events') {
    state.goalsOnly = enabled(input.goalsOnly); state.teamColors = enabled(input.teamColors)
    state.team = text(scalar(input.team)); state.player = text(scalar(input.player))
  }
  return state
}

export function parseFilterQuery(kind: PageKind, query: Query, reviewId?: string): PageFilterState {
  return normalizeFilters(kind, {
    selection: kind === 'analytics' ? scalar(query.season) : scalar(query.match),
    companies: query.company, phase: scalar(query.phase), goalsOnly: query.goals,
    teamColors: query.colors, showSamples: query.samples, team: query.team, player: query.player,
  }, reviewId)
}

export function serializeFilters(kind: PageKind, state: PageFilterState): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {}
  const defaults = defaultFilters(kind)
  if (kind === 'review') {
    if (state.companies.length) query.company = [...state.companies]
    if (state.phase !== 'live') query.phase = state.phase
  }
  if (kind === 'analytics') {
    if (state.selection !== defaults.selection) query.season = state.selection
    if (state.showSamples) query.samples = '1'
  }
  if (kind === 'events' || kind === 'teams') {
    if (state.selection !== defaults.selection) query.match = state.selection
  }
  if (kind === 'events') {
    if (state.goalsOnly) query.goals = '1'
    if (state.teamColors) query.colors = '1'
    if (state.team) query.team = state.team
    if (state.player) query.player = state.player
  }
  return query
}

export function hasFilterQuery(kind: PageKind, query: Query) { return filterQueryKeys[kind].some(key => Object.hasOwn(query, key)) }
export function filterStorageKey(kind: PageKind, reviewId?: string) { return `matchroom:filters:v1:${kind}${kind === 'review' ? `:${reviewId || '2277873'}` : ''}` }
export function readSavedFilters(storage: FilterStorage | undefined, kind: PageKind, reviewId?: string): PageFilterState {
  try {
    const raw = storage?.getItem(filterStorageKey(kind, reviewId))
    if (!raw) return defaultFilters(kind, reviewId)
    const saved: unknown = JSON.parse(raw)
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return defaultFilters(kind, reviewId)
    return normalizeFilters(kind, saved, reviewId)
  } catch { return defaultFilters(kind, reviewId) }
}
export function saveFilters(storage: FilterStorage | undefined, kind: PageKind, state: PageFilterState, reviewId?: string) {
  try { storage?.setItem(filterStorageKey(kind, reviewId), JSON.stringify(state)) } catch { /* 存储被禁用时，URL与当前页面仍可正常使用。 */ }
}

export function reconcileFilterEntities(state: PageFilterState, companies: readonly string[], shots: readonly { team: string; player: string }[]): Partial<PageFilterState> {
  const patch: Partial<PageFilterState> = {}
  const validCompanies = state.companies.filter(name => companies.includes(name))
  if (validCompanies.length !== state.companies.length) patch.companies = validCompanies
  const team = state.team && shots.some(s => s.team === state.team) ? state.team : ''
  if (team !== state.team) patch.team = team
  if (state.player && !shots.some(s => (!team || s.team === team) && s.player === state.player)) patch.player = ''
  return patch
}
