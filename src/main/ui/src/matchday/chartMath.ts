import type { MarketSnapshot } from './curated'

export function mirrorShot(x: number, y: number, opposite: boolean) {
  return opposite ? { x: 120 - x, y: 80 - y } : { x, y }
}

export type DrawPoint = { x: number; y: number }
export function staircase(points: DrawPoint[]) {
  return points.map((p, i) => `${i === 0 ? 'M' : 'H'}${p.x.toFixed(2)}${i === 0 ? ' ' : 'V'}${p.y.toFixed(2)}`).join(' ')
}

export function accumulate(events: { minute: number; xg: number | null }[], end: number) {
  let total = 0
  const rows = [...events].sort((a,b) => a.minute-b.minute)
  const data = [{x:0,y:0}]
  for (const item of rows) {
    if (item.xg == null) continue
    total += item.xg
    data.push({ x:item.minute, y:total })
  }
  data.push({ x:end, y:total })
  return data
}

export type MarketWindow = 'pre'|'day'|'live'
export type MarketField = 'homeOdds'|'awayOdds'|'handicapGrade'
export function marketSeries(rows: MarketSnapshot[], code: string, window: MarketWindow, field: MarketField) {
  return rows.filter(r => r.bookmakerCode === code && r.leadMinutes != null && Number.isFinite(r[field]) && (
    window === 'live' ? r.phase === 'live' && r.leadMinutes <= 0 : r.phase === 'pre' && r.leadMinutes > 0 && (window !== 'day' || r.leadMinutes <= 1440)
  )).sort((a, b) => (b.leadMinutes! - a.leadMinutes!) || (a.eventOrder-b.eventOrder))
    .map(r => ({ x:-r.leadMinutes!, y:r[field]! }))
}
