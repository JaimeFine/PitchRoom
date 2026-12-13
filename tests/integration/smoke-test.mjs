import assert from 'node:assert/strict'

const base = (process.env.MATCHROOM_API_URL || 'http://127.0.0.1:8080/api').replace(/\/$/, '')
let cookie
async function request(path, { status = 200, pick, useSession = true } = {}) {
  const headers = {}
  if (useSession && cookie) headers.cookie = cookie
  if (pick) headers['content-type'] = 'application/json'
  const res = await fetch(base + path, {
    headers,
    method: pick ? 'PUT' : 'GET',
    body: pick ? JSON.stringify({ pick }) : undefined,
    signal: AbortSignal.timeout(15_000),
  })
  const session = res.headers.get('set-cookie')
  if (useSession && session) cookie = session.split(';')[0]
  const body = await res.json()
  assert.equal(res.status, status, path + ': ' + JSON.stringify(body).slice(0, 500))
  return body
}

assert.equal((await request('/matches')).data.length, 1)
assert.equal((await request('/matches/2277873/review')).data.snapshots.length, 3423)
await request('/matches/3857255/review', { status: 404 })
assert.equal((await request('/analytics/seasons')).data.length, 9)
const ratings = (await request('/analytics/team-rating?season=2022&limit=3')).data
assert.equal(ratings.length, 3)
assert.ok(ratings[0].rating >= ratings[1].rating)
await request('/analytics/team-rating?season=2022&limit=-1', { status: 400 })
assert.equal((await request('/analytics/calibration')).data.bins.length, 8)
await request('/analytics/calibration?leagueId=1', { status: 400 })
assert.equal((await request('/analytics/leagues')).data.length, 108)
assert.equal((await request('/team-stats')).data.length, 81)
assert.deepEqual((await request('/team-stats/867990')).data.teams.map(t => t.teamName),
  ['Leicester', 'Manchester United'])
assert.equal((await request('/events')).data.length, 5)
assert.ok((await request('/events/3857255')).data.xgSeries.length > 0)
assert.equal((await request('/laliga/matches')).data.length, 380)
assert.equal((await request('/laliga/season')).data.teams.length, 20)
assert.equal((await request('/laliga/unbound-example')).data.matchId, null)
assert.equal((await request('/quality')).data.funnelAvailable, false)

const match = await request('/football/matches/3857255/review')
assert.equal(match.match.homeScore, 2)
assert.equal(match.match.awayScore, 1)
assert.ok(match.shots.length > 0 && match.shots.every(s => s.period !== 5))
const substitution = match.timeline.find(e => e.type === 'Substitution')
const { beforeSeconds, afterSeconds } = await request('/football/matches/3857255/substitutions/' + substitution.eventOrder)
assert.ok(beforeSeconds >= 0 && beforeSeconds <= 600)
assert.ok(afterSeconds >= 0 && afterSeconds <= 600)
assert.equal((await request('/football/matches/3825562/review')).match.hasDetails,
  process.env.MATCHROOM_TEST_FULL_SEASON === 'true')

const fixtures = await request('/predictions/fixtures')
if (fixtures.some(f => f.id === 'demo-open' && f.status === 'OPEN')) {
  await request('/matches/demo-open/prediction', { pick: 'INVALID', status: 400 })
  assert.equal((await request('/matches/demo-open/prediction', { pick: 'HOME' })).pick, 'HOME')
  assert.equal((await request('/matches/demo-open/prediction', { pick: 'AWAY' })).pick, 'AWAY')
  assert.equal((await request('/matches/demo-open/prediction', { useSession: false })).pick, null)
  assert.equal((await request('/matches/demo-open/prediction')).pick, 'AWAY')
  const locked = await request('/matches/demo-locked/prediction', { pick: 'HOME', status: 403 })
  assert.equal(locked.code, 'PREDICTION_LOCKED')
} else {
  console.warn('Prediction writes skipped. Start with a fresh demo fixture to exercise them.')
}

console.log('MatchRoom API checks passed.')
