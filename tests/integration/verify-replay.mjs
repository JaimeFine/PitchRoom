import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const base = (process.env.MATCHROOM_API_URL || 'http://127.0.0.1:8080/api').replace(/\/$/, '')
assert.equal(new URL(base).hostname, '127.0.0.1', 'this test is only for a local throwaway instance')
assert.equal(process.env.MATCHROOM_VERIFY_REPLAY, 'true', 'set MATCHROOM_VERIFY_REPLAY=true on a scratch database')
assert.ok(process.env.MATCHROOM_DB_URL, 'point the operator at the same scratch database as the API')
const file = path => fileURLToPath(new URL(path, import.meta.url))
const real = file('../../prediction/artifacts/replay-forecast.json')
const draw = file('./fixtures/replay-draw.json')
const invalid = file('./fixtures/replay-invalid.json')
function operator(args, ok = true) {
  const r = spawnSync(process.env.MATCHROOM_POWERSHELL || 'pwsh', ['-NoProfile', '-File', file('../../scripts/replay.ps1'), ...args], { encoding: 'utf8' })
  assert.ifError(r.error)
  assert.equal(r.status === 0, ok, `${args[0]}:\n${r.stdout}\n${r.stderr}`)
  return r.stdout.trim()
}
function client() {
  let cookie
  return async (path, status = 200, payload) => {
    const res = await fetch(base + path, {
      method: payload ? 'PUT' : 'GET', signal: AbortSignal.timeout(8000),
      headers: { ...(cookie ? { cookie } : {}), ...(payload ? { 'content-type': 'application/json' } : {}) },
      body: payload ? JSON.stringify(payload) : undefined,
    })
    cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie
    const body = await res.json()
    assert.equal(res.status, status, `${path}: ${JSON.stringify(body)}`)
    if (path.endsWith('/bet') && status === 200) assert.equal(res.headers.get('cache-control'), 'no-store')
    return body
  }
}
const fan = client(), other = client()
operator(['seed', invalid, '15', '--synthetic'], false)
const id = operator(['seed', real, '15'])
const path = `/matches/${id}/bet`
const match = await fan('/betting/replay')
assert.equal(match.id, id)
assert.equal(match.modelVersion, 'seriea-elo-form-logreg-v1')
assert.deepEqual(match.quotes.map(q => [q.pick, q.decimalOdds]), [['HOME','5.59'], ['DRAW','4.00'], ['AWAY','1.75']])
assert.equal(match.homeScore, null)
assert.equal(match.awayScore, null)
assert.equal(match.outcome, null)
assert.equal((await fan('/predictions/fixtures')).find(f => f.id === id).homeScore, null)
operator(['settle', id, real], false)
assert.equal((await fan(path, 400, {pick:'INVALID'})).code, 'INVALID_ARGUMENT')
assert.equal((await fan(path, 200, {pick:'HOME'})).slip.pick, 'HOME')
assert.equal((await fan(path, 200, {pick:'AWAY', odds:'100', stake:100})).slip.decimalOdds, '1.75')
assert.equal((await fan(path)).slip.stake, 10)
assert.equal((await other(path)).slip, null)
await other(path, 200, {pick:'HOME'})
operator(['close', id])
assert.equal((await fan(path)).status, 'LOCKED')
assert.equal((await fan(path, 403, {pick:'DRAW'})).code, 'BET_LOCKED')
assert.equal((await fan(path)).slip.pick, 'AWAY')
operator(['settle', id, draw], false)
assert.equal((await fan(path)).homeScore, null)
operator(['settle', id, real])
const win = await fan(path), loss = await other(path)
assert.deepEqual([win.status, win.homeScore, win.awayScore, win.slip.won, win.slip.grossPoints, win.slip.netPoints], ['FINISHED',1,3,true,17,7])
assert.deepEqual([loss.slip.won,loss.slip.grossPoints,loss.slip.netPoints], [false,0,-10])
assert.equal((await client()(path)).slip, null)
assert.equal((await fan(path, 403, {pick:'HOME'})).code, 'BET_LOCKED')
operator(['settle', id, real], false)
console.log('PASS: real replay, odds snapshot, edits, refresh GET, session isolation, kickoff, score privacy, win and loss.')

const drawId = operator(['seed', draw, '15', '--synthetic'])
const drawPath = `/matches/${drawId}/bet`
assert.equal((await fan(drawPath)).synthetic, true)
await fan(drawPath, 200, {pick:'DRAW'})
operator(['close', drawId])
operator(['settle', drawId, draw])
const settled = await fan(drawPath)
assert.deepEqual([settled.outcome, settled.slip.decimalOdds, settled.slip.grossPoints, settled.slip.netPoints], ['DRAW','3.33',33,23])
console.log('PASS: synthetic draw, early/wrong/repeated settlement rejected, invalid artifact rejected.')

assert.equal((await fan('/matches')).data.length, 1)
assert.equal((await fan('/analytics/team-rating?season=2022&limit=10')).data.length, 10)
assert.equal((await fan('/team-stats')).data.length, 81)
assert.equal((await fan('/events')).data.length, 5)
assert.ok((await fan('/quality')).data)
assert.equal((await fan('/matches/demo-open/prediction', 200, {pick:'HOME'})).pick, 'HOME')
assert.equal((await fan('/matches/demo-locked/prediction', 403, {pick:'HOME'})).code, 'PREDICTION_LOCKED')
console.log('PASS: all five analytics data families and legacy prediction writes/locks.')
