import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, api
before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
  api = await server.ssrLoadModule('/src/services/betting.ts')
})
after(async () => { await server?.close() })

test('replay has no fallback; sends only the selected outcome and uses the session cookie', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, ...options })
    if (url === '/api/betting/replay') return new Response(null, { status: 404 })
    return new Response(null, { status: 403 })
  })
  await assert.rejects(api.getReplay(), { status: 404 })
  await assert.rejects(api.saveBet('fixture/id', 'DRAW'), { status: 403 })
  assert.equal(requests[1].url, '/api/matches/fixture%2Fid/bet')
  assert.equal(requests[1].credentials, 'same-origin')
  assert.deepEqual(JSON.parse(requests[1].body), { pick: 'DRAW' })
})

test('only an explicit BET_LOCKED response is treated as kickoff, not every 403', async t => {
  const errors = [Response.json({ code: 'BET_LOCKED', message: 'Kickoff has passed.' }, { status: 403 }), new Response('Forbidden', { status: 403 })]
  t.mock.method(globalThis, 'fetch', async () => errors.shift())
  await assert.rejects(api.saveBet('fixture', 'HOME'), error => error.status === 403 && api.isBetLocked(error))
  await assert.rejects(api.saveBet('fixture', 'HOME'), error => error.status === 403 && !api.isBetLocked(error))
})
