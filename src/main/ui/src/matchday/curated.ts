import type statsSource from '../mocks/data/team-stats.json'
import type eventsSource from '../mocks/data/events.json'
import type seasonSource from '../mocks/data/laliga.json'
export type FinalScore = { home: number; away: number; afterExtraTime?: boolean }
export const scoreText = (score: FinalScore) => `${score.home}:${score.away}`
export const scoreLabel = (score: FinalScore) => `${score.afterExtraTime ? '加时后' : '全场'} ${scoreText(score)}`

export type Curated = {
  stats: { matches: Pick<typeof statsSource.matches[number], 'id'|'label'|'leagueName'>[]; rows: (Pick<typeof statsSource.rows[number], 'fixtureId'|'teamName'|'isHome'|'metrics'> & {goals?: number | null})[] }
  events: { matches: Pick<typeof eventsSource.matches[number], 'id'|'label'>[]; shots: Pick<typeof eventsSource.shots[number], 'matchId'|'team'|'eventOrder'|'minute'|'period'|'x'|'y'|'xg'|'outcome'|'isGoal'>[] }
  league: { matchCount:number; teams: Pick<typeof seasonSource.teams[number], 'team'|'goals'|'xg'|'shots'|'passPercent'|'pressures'|'ballRecoveries'>[] }
}
export type MarketSnapshot = { matchId: string; eventOrder: number; bookmakerCode: string; bookmakerName: string; homeOdds: number | null; awayOdds: number | null; handicapGrade: number | null; leadMinutes: number | null; phase: string }
export type MarketData = { lastObservedScore?: FinalScore; matches: { id: string; label: string }[]; snapshots: MarketSnapshot[]; coverage: { leagueName:string; games:number; meanHandicap:number | null; handicapDeviation:number | null; averageSnapshots:number | null }[] }
