export type DataSource = 'market' | 'api-football' | 'statsbomb-world-cup' | 'statsbomb-laliga'
export type DataMode = 'mock' | 'api'
export interface SourceMeta {
  source: DataSource
  sourceFiles: string[]
  notes: string[]
}
export interface DataResult<T> { meta: SourceMeta; data: T }
export interface RequestOptions { signal?: AbortSignal }
export interface MatchSummary {
  id: string
  source: DataSource
  label: string
  hasDetails: boolean
}
export interface Score { label: string; home: number; away: number; total: number }
export interface OddsSnapshot {
  matchId: string
  eventOrder: number
  time: string
  bookmakerCode: string
  bookmakerName: string
  homeOdds: number | null
  awayOdds: number | null
  handicapGrade: number | null
  leadMinutes: number | null
  score: Score | null
  phase: 'pre' | 'live'
}
export interface ScoreObservation {
  time: string
  scores: Score[]
  kind: 'initial' | 'change' | 'conflict' | 'rollback' | 'jump'
}
export interface DispersionPoint { time: string; standardDeviation: number; sampleCount: number }
export interface MarketDataset {
  meta: SourceMeta
  matches: MatchSummary[]
  snapshots: OddsSnapshot[]
  scoreObservations: ScoreObservation[]
  hourlyDispersion: DispersionPoint[]
  diagnostics: { phaseTimeDisagreements: number }
}
export interface TeamRating {
  season: string
  teamName: string
  leagueId: string
  matches: number
  rating: number | null
  winRate: number | null
  handicapWinRate: number | null
}
export interface RatingsDataset { meta: SourceMeta; seasons: string[]; rows: TeamRating[] }
export interface CalibrationBin {
  bin: string
  sampleCount: number
  predictedProbability: number | null
  actualRate: number | null
}
export interface CalibrationDataset { meta: SourceMeta; leagueFilterAvailable: boolean; bins: CalibrationBin[] }
export interface TeamStats {
  fixtureId: string
  leagueName: string
  teamName: string
  isHome: boolean
  goals: number | null
  metrics: {
    shots: number | null
    shotsOnGoal: number | null
    possessionPercent: number | null
    passPercent: number | null
    corners: number | null
    fouls: number | null
    offsides: number | null
    passes: number | null
  }
}
export interface TeamStatsDataset { meta: SourceMeta; matches: MatchSummary[]; rows: TeamStats[] }
export interface Shot {
  matchId: string
  matchLabel: string
  team: string
  player: string
  eventOrder: number
  minute: number
  period: number
  x: number | null
  y: number | null
  xg: number | null
  outcome: string
  isGoal: boolean
}
export interface XgSeries {
  team: string
  points: { minute: number; period: number; xg: number; eventOrder: number }[]
  missingXgCount: number
}
export interface EventsDataset {
  meta: SourceMeta
  matches: MatchSummary[]
  shots: Shot[]
  timelines: { matchId: string; series: XgSeries[] }[]
}
export interface LeaguesDataset {
  meta: SourceMeta
  rows: { leagueName: string; games: number; meanHandicap: number | null; handicapDeviation: number | null; averageSnapshots: number | null }[]
}
export interface LaligaDataset {
  meta: SourceMeta
  matches: (MatchSummary & { date: string; home: string; away: string; homeScore: number | null; awayScore: number | null })[]
  players: {
    player: string; team: string; goals: number | null; xg: number | null; shots: number | null
    xgPerShot: number | null; completedPasses: number | null; events: number | null
  }[]
  teams: {
    team: string; matches: number; goals: number | null; xg: number | null; shots: number | null
    passes: number | null; completedPasses: number | null; passPercent: number | null
    carries: number | null; pressures: number | null; interceptions: number | null
    foulsCommitted: number | null; ballRecoveries: number | null
  }[]
  unboundExample: {
    matchId: null
    shots: { team: string; player: string; minute: number; x: number | null; y: number | null; xg: number | null; outcome: string; isGoal: boolean; eventOrder: number }[]
    passes: { fromPlayer: string; toPlayer: string; passes: number }[]
  }
}
export interface QualityDataset {
  meta: SourceMeta
  cards: { label: string; value: number; unit: string; sourceFile: string }[]
  funnelAvailable: boolean
  funnel: { label: string; value: number }[]
}
export interface DataFiles {
  market: MarketDataset
  ratings: RatingsDataset
  calibration: CalibrationDataset
  teamStats: TeamStatsDataset
  events: EventsDataset
  leagues: LeaguesDataset
  laliga: LaligaDataset
  quality: QualityDataset
}
