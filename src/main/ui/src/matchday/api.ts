import type { Curated, MarketData } from './curated'
export const outcomes = ['HOME', 'DRAW', 'AWAY'] as const
export type Pick = typeof outcomes[number]
export type Phase = 'OPEN' | 'LOCKED' | 'FINISHED'
export type Fixture = { id: string; date: string; cutoff: string; homeTeam: string; awayTeam: string; homeAlias: string; awayAlias: string; probabilities: [number, number, number]; odds: [number, number, number]; logits: [number, number, number]; features: Record<string, number> }
export type Slip = { pick: Pick; odds: number; stake: number; savedAt: string; won: boolean | null; gross: number | null; net: number | null }
export type Replay = { id: string; phase: Phase; slip: Slip | null; result: { home: number; away: number; outcome: Pick } | null }
export type Split = { n: number; min: string; max: string }
export type Metrics = { logLoss: number; accuracy: number; n: number; perClass: Record<Pick, { recall: number; support: number }> }
export type CompareMetrics = { logLoss: number; accuracy: number; brier: number; rps: number; drawBrier: number; topDraw: number; correctDraw: number; observedDraw: number; scoreLogLoss?: number }
export type Experiment = { edition: string; selected: string; count: number; historicalReuse: boolean; intervalVsElo: { low: number; high: number; dates: number }; comparison: { family: string; name: string; config: { half_life: number | null; prior: number; fast: number | null; window: number; rho: number; score_weight: number }; validation: CompareMetrics; holdout: CompareMetrics }[] }
export type Recent = { date: string; opponent: string; venue: 'HOME'|'AWAY'; gf: number; ga: number; form: 'W'|'D'|'L' }
export type TeamData = { recent: Recent[]; recentGf: number; recentGa: number; recentPts: number; season: { rank: number | null; played: number; pts: number; gf: number; ga: number } }
export type Analysis = { home: TeamData; away: TeamData; headToHead: { date: string; home: number; away: number; venue: 'HOME'|'AWAY'; form: 'W'|'D'|'L' }[]; means: [number, number]; grid: number[][]; remaining: number; bothScore: number; overTwo: number }
export type Model = { version: string; experiment: Experiment; forecastSource: 'candidate' | 'baseline'; splits: Record<'train' | 'validation' | 'test', Split>; featureNames: string[]; elo: { start: number; k: number; homeAdvantage: number }; formWindow: number; training: { l2: number; epochs: number; validationLogLoss: number; baselineValidationLogLoss: number }; candidate: Metrics; baseline: Metrics; logLossDifference: { meanDifference: number; ci95Low: number; ci95High: number } }
export type Simulation = {
  asOf: string; seasonStartYear?: number; seasonPlayed?: number; history: Split; future: Split;
  method: { eloL2: number; eloEpochs: number; scoreHalfLife: number; scorePrior: number; scoreWeight: number };
  evaluation: { modelLogLoss: number; modelAccuracy: number; baselineLogLoss: number; baselineAccuracy: number };
}
export const seasonLabel = (year: number) => `${year}/${String(year + 1).slice(-2)}`
export type Catalog = { fixtures: Fixture[]; model: Model | null; simulation?: Simulation | null }
export type Action = 'pick' | 'kickoff' | 'settle' | 'reset'
export class MatchdayError extends Error {
  constructor(readonly code: string, message: string, readonly status?: number) { super(message) }
}
async function request<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(`/api/matchday/${path}`, {
    credentials: 'same-origin', cache: 'no-store',
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Matchroom-Client': 'matchday' }, body: JSON.stringify(body) } : {}),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new MatchdayError(error.code ?? 'REQUEST_FAILED', error.message ?? `暂时无法连接赛事服务（${response.status}）。`, response.status)
  }
  return response.json()
}
export const getCatalog = () => request<Catalog>('catalog')
export const getAnalysis = (id: string) => request<Analysis>(`analysis/${encodeURIComponent(id)}`)
export type Wallet = { opening: number; available: number; reserved: number; realized: number; stake: number }
export type LedgerFixture = { id: string; date: string; homeTeam: string; awayTeam: string; homeAlias: string; awayAlias: string }
export type Account = { picks: Replay[]; wallet: Wallet; history: LedgerFixture[] }
export type WalletOperation = 'deposit' | 'withdraw'
export const getAccount = () => request<Account>('account')
export const transferPoints = (operation: WalletOperation, amount: number) => request<Account>('wallet', { operation, amount })
export const getReplay = (id: string) => request<Replay>(`replays/${encodeURIComponent(id)}`)
export const act = (id: string, action: Action, pick?: Pick) => request<Replay>(`replays/${encodeURIComponent(id)}`, { action, ...(pick ? { pick } : {}) })
export const percentage = (n: number) => `${(n * 100).toFixed(1)}%`
export const formatDate = (day: string) => new Intl.DateTimeFormat('zh-CN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(day))
export const pickName = (match: LedgerFixture, pick: Pick) => pick === 'HOME' ? match.homeTeam : pick === 'AWAY' ? match.awayTeam : '平局'
export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`



export const outcomeNames = ['主胜', '平局', '客胜'] as const
export const formName = { W: '胜', D: '平', L: '负' } as const


export const getCurated = () => request<Curated>('curated')


export async function getMarketSample(): Promise<{ sample: MarketData; local: boolean }> {
  try {
    return { sample: await request<MarketData>('market-sample'), local: false }
  } catch (error) {
    if (!(error instanceof MatchdayError) || error.status !== 404) throw error
    // Older demo backends do not expose this route. Reuse the original historical data.
    const [{ default: market }, { default: leagues }] = await Promise.all([
      import('../mocks/data/market.json'), import('../mocks/data/leagues.json'),
    ])
    const observed = market.scoreObservations.at(-1)?.scores
    return { local: true, sample: {
      lastObservedScore: observed?.length === 1 ? observed[0] : undefined,
      matches: market.matches.map(({ id, label }) => ({ id, label })),
      snapshots: market.snapshots.map(({ matchId, eventOrder, bookmakerCode, bookmakerName, homeOdds, awayOdds, handicapGrade, leadMinutes, phase }) =>
        ({ matchId, eventOrder, bookmakerCode, bookmakerName, homeOdds, awayOdds, handicapGrade, leadMinutes, phase })),
      coverage: leagues.rows,
    } }
  }
}

