export type Pick = 'HOME' | 'DRAW' | 'AWAY'
export interface Quote { pick: Pick; probability: number; decimalOdds: string }
export interface Slip {
  pick: Pick; stake: number; decimalOdds: string; modelVersion: string; placedAt: string
  won: boolean | null; grossPoints: number | null; netPoints: number | null
}
export interface Replay {
  id: string; homeTeam: string; awayTeam: string; kickoff: string; serverTime: string
  originalMatchDate: string; featureCutoffDate: string; sourceMatchId: string
  status: 'OPEN' | 'LOCKED' | 'FINISHED'; modelVersion: string; methodSummary: string
  synthetic: boolean; stake: number; quotes: Quote[]; homeScore: number | null; awayScore: number | null
  outcome: Pick | null; slip: Slip | null
}

import { appConfig } from '../config'

export class BetApiError extends Error {
  constructor(readonly status: number, readonly code?: string) { super(`Replay API returned HTTP ${status}`) }
}
export function isBetLocked(error: unknown): boolean {
  return error instanceof BetApiError && error.status === 403 && error.code === 'BET_LOCKED'
}

async function request(path: string, method: 'GET' | 'PUT' = 'GET', pick?: Pick, signal?: AbortSignal): Promise<Replay> {
  const response = await fetch(`${appConfig.apiBaseUrl.replace(/\/$/, '')}${path}`, {
    method, signal, cache: 'no-store', credentials: 'same-origin',
    ...(pick ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pick }) } : {}),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    signal?.throwIfAborted()
    throw new BetApiError(response.status, typeof body?.code === 'string' ? body.code : undefined)
  }
  return response.json()
}
export const getReplay = (signal?: AbortSignal) => request('/betting/replay', 'GET', undefined, signal)
export const getBet = (id: string, signal?: AbortSignal) => request(`/matches/${encodeURIComponent(id)}/bet`, 'GET', undefined, signal)
export const saveBet = (id: string, pick: Pick, signal?: AbortSignal) => request(`/matches/${encodeURIComponent(id)}/bet`, 'PUT', pick, signal)
