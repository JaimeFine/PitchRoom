import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import net from 'node:net'
import { createRequire } from 'node:module'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
// Hold the requested UI port to confirm the launcher picks a free one and leaves this process alone.
const occupied = net.createServer()
await new Promise((resolve, reject) => {
  occupied.once('error', error => error.code === 'EADDRINUSE' ? resolve() : reject(error))
  occupied.listen(5173, '127.0.0.1', resolve)
})
const devUi = process.env.MATCHROOM_TEST_DEV_UI === 'true'
const consoleDemo = spawn(process.env.MATCHROOM_POWERSHELL || 'pwsh', [
  '-NoProfile', '-File', 'demo.ps1', '-NoBrowser', '-Isolated', ...(devUi ? ['-DevUi'] : []),
], { cwd: root, windowsHide: true })
let output = ''
consoleDemo.stdout.setEncoding('utf8').on('data', chunk => { output += chunk })
consoleDemo.stderr.setEncoding('utf8').on('data', chunk => { output += chunk })
let exited = false
const exit = new Promise((resolve, reject) => {
  consoleDemo.on('error', reject)
  consoleDemo.on('close', code => { exited = true; resolve(code) })
})
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function observed(regex, timeout = 60_000) {
  const deadline = Date.now() + timeout
  do {
    const match = output.match(regex)
    if (match) return match
    if (exited) break
    await pause(100)
  } while (Date.now() < deadline)
  assert.fail(`Missing ${regex}:\n${output}`)
}
const command = line => consoleDemo.stdin.write(`${line}\n`)
async function bound(port) {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port })
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => resolve(false))
    socket.setTimeout(1500, () => { socket.destroy(); resolve(false) })
  })
}
let ports
try {
  const [,pg,api,ui] = await observed(/PostgreSQL=(\d+) API=(\d+) UI=(\d+)/)
  ports = [...new Set([pg,api,ui].map(Number))]
  assert.equal(api === ui, !devUi, 'the default app must serve UI and API over one origin')
  assert.notEqual(Number(ui), 5173)
  const [,origin] = await observed(/(http:\/\/127\.0\.0\.1:\d+)/)
  const page = await fetch(origin)
  assert.equal(page.status, 200)
  const html = await page.text()
  assert.match(html, /id="app"/)
  if (!devUi) {
    const [, bundle] = html.match(/src="(\/assets\/[^"\s]+\.js)"/) ?? []
    assert.ok(bundle, 'Spring must serve the built bundle, not a Vite source module')
    assert.equal((await fetch(new URL(bundle, origin))).status, 200)
  }
  for (const privatePath of ['/prediction/artifacts/simulation-catalog.json', '/db/migration/V001__initial_schema.sql']) {
    const url = `${origin}${privatePath}`
    const response = await fetch(url, { headers: { accept: 'application/json' } })
    assert.equal(response.status, 404, `${privatePath} must not be public`)
  }
  if (devUi) {
    const artifact = pathToFileURL(path.join(root, 'prediction/artifacts/simulation-catalog.json'))
    const direct = await fetch(`${origin}/@fs${artifact.pathname}`, { headers: { accept: 'application/json' } })
    assert.ok([403, 404].includes(direct.status), 'Vite must not serve the server-only catalog via its file route')
  }
  const legacyFixtures = await fetch(`${origin}/api/predictions/fixtures`)
  assert.equal(legacyFixtures.status, 200, 'the relocated MatchMapper must load')
  assert.deepEqual(await legacyFixtures.json(), [])
  const legacyDataset = await fetch(`${origin}/api/matches`)
  assert.equal(legacyDataset.status, 503, 'the relocated DatasetMapper must report unimported data')
  assert.equal((await legacyDataset.json()).code, 'DATA_NOT_IMPORTED')
  const endpoint = '/api/matchday'
  const board = await (await fetch(`${origin}${endpoint}/catalog`)).json()
  assert.equal(board.model, null)
  assert.equal(board.simulation.asOf, '2021-10-15')
  assert.equal(board.simulation.history.n, 5373)
  assert.equal(board.simulation.future.n, 310)
  assert.equal(board.simulation.seasonStartYear, 2021)
  assert.equal(board.simulation.seasonPlayed, 70)
  assert.equal(board.simulation.history.max, '2021-10-04')
  assert.equal(board.fixtures[0].date, '2021-10-16')
  assert.equal(board.fixtures.at(-1).date, '2022-05-23')
  assert.equal(board.fixtures.length, board.simulation.future.n)
  assert.equal(new Set(board.fixtures.map(m => m.id)).size, board.simulation.future.n)
  const context = await (await fetch(`${origin}${endpoint}/analysis/2053391`)).json()
  assert.ok(context.home.recent.length && context.away.recent.length)
  for (const item of [...context.home.recent, ...context.away.recent, ...context.headToHead]) assert.ok(item.date <= board.simulation.history.max)
  assert.equal(context.grid.flat().length, 36)
  assert.ok(Math.abs(context.grid.flat().reduce((a, b) => a + b, context.remaining) - 1) < 1e-8)
  assert.equal('homeScore' in context, false)
  assert.deepEqual([context.home.season.played, context.away.season.played], [7, 7])
  for (const match of board.fixtures) {
    assert.deepEqual(Object.keys(match).sort(), ['awayAlias', 'awayTeam', 'cutoff', 'date', 'features', 'homeAlias', 'homeTeam', 'id', 'logits', 'odds', 'probabilities'])
    assert.equal(match.cutoff, board.simulation.history.max)
    assert.ok(match.date > board.simulation.asOf)
    assert.ok(Math.abs(match.probabilities.reduce((a, b) => a + b, 0) - 1) < 1e-6)
    assert.equal(Object.keys(match.features).length, 9)
  }
  const id = '2053391', draw = '2053390'
  const historicalId = '154112'
  const initial = await fetch(`${origin}${endpoint}/replays/${id}`)
  const cookie = initial.headers.get('set-cookie').split(';')[0]
  const get = (target, header = cookie) => fetch(`${origin}${endpoint}/replays/${target}`, { headers: { cookie: header } })
  const json = response => response.then(r => r.json())
  const post = (target, action, pick) => fetch(`${origin}${endpoint}/replays/${target}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json', 'X-Matchroom-Client': 'matchday' }, body: JSON.stringify({ action, pick }) })
  const listPicks = (header = cookie) => json(fetch(`${origin}${endpoint}/replays`, { headers: { cookie: header } }))
  const settledStarterCases = new Map([
    ['2053378', { result: { home: 2, away: 3, outcome: 'AWAY' }, gross: 24 }],
    ['2053377', { result: { home: 2, away: 0, outcome: 'HOME' }, gross: 0 }],
    ['2053379', { result: { home: 3, away: 0, outcome: 'HOME' }, gross: 0 }],
    ['2053384', { result: { home: 1, away: 2, outcome: 'AWAY' }, gross: 17 }],
  ])
  const starterNet = 1
  const showNet = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`
  assert.deepEqual(await initial.json(), { id, phase: 'OPEN', result: null, slip: null })
  const starters = await listPicks()
  assert.deepEqual(starters.map(entry => [entry.id, entry.phase, entry.slip.pick]), [
    ['2053378', 'FINISHED', 'AWAY'], ['2053377', 'FINISHED', 'DRAW'],
    ['2053379', 'FINISHED', 'AWAY'], ['2053384', 'FINISHED', 'AWAY'],
    ['2053392', 'OPEN', 'AWAY'], ['2053394', 'OPEN', 'HOME'],
  ])
  for (const entry of starters) {
    const expected = settledStarterCases.get(entry.id)
    assert.deepEqual(entry.result, expected?.result ?? null)
    assert.equal(entry.slip.won, expected ? expected.gross > 0 : null)
    assert.equal(entry.slip.gross, expected?.gross ?? null)
    assert.equal(entry.slip.net, expected ? expected.gross - 10 : null)
    if (expected) assert.ok(!board.fixtures.some(match => match.id === entry.id))
  }
  const source = (await readFile(path.join(root, 'prediction/data/league_56_matches.csv'), 'utf8')).trim().split(/\r?\n/).slice(1).map(row => row.split(','))
  const sourceById = new Map(source.map(row => [row[0], row]))
  const asOf = board.simulation.asOf
  const closestPast = source.filter(row => row[6] < asOf).map(row => row[6]).sort().slice(-4).reverse()
  const closestFuture = source.filter(row => row[6] > asOf && row[6] <= board.simulation.future.max).map(row => row[6]).sort().slice(0, 2)
  const pending = starters.filter(entry => entry.phase === 'OPEN')
  assert.deepEqual(closestFuture, ['2021-10-16', '2021-10-16'])
  assert.deepEqual(pending.map(entry => board.fixtures.find(match => match.id === entry.id).date), closestFuture)
  for (const entry of pending) assert.deepEqual(await json(get(entry.id)), entry)
  for (const [id, { result }] of settledStarterCases) {
    const row = sourceById.get(id)
    assert.deepEqual([result.home, result.away], row.slice(8, 10).map(Number))
    assert.equal((await get(id)).status, 404)
    assert.equal((await post(id, 'pick', 'AWAY')).status, 404)
  }
  for (const excluded of [historicalId, '2053320', '2222787']) {
    assert.equal((await get(excluded)).status, 404)
    assert.equal((await post(excluded, 'pick', 'HOME')).status, 404)
  }
  const account = (header = cookie) => json(fetch(`${origin}${endpoint}/account`, { headers: { cookie: header } }))
  const initialAccount = await account()
  assert.deepEqual(initialAccount.picks, starters)
  assert.deepEqual(initialAccount.wallet, { opening:100, available:81, reserved:20, realized:starterNet, stake:10 })
  assert.deepEqual(initialAccount.history.map(({ id, date, homeTeam, awayTeam }) => [id, date, homeTeam, awayTeam]), [...settledStarterCases.keys()].map(id => {
    const row = sourceById.get(id)
    return [id, row[6], row[4], row[5]]
  }))
  assert.deepEqual(closestPast, ['2021-10-04', '2021-10-03', '2021-10-03', '2021-10-03'])
  assert.deepEqual(initialAccount.history.map(entry => entry.date), closestPast)
  assert.deepEqual(await listPicks(), starters)
  assert.equal((await post(id, 'settle')).status, 409)
  assert.equal((await post(id, 'pick', 'HOME')).status, 200)
  assert.equal((await post(draw, 'pick', 'DRAW')).status, 200)
  assert.equal((await json(get(id))).slip.pick, 'HOME')
  assert.equal((await json(get(draw))).slip.pick, 'DRAW')
  assert.equal((await account()).wallet.reserved, 40)
  assert.equal((await account()).wallet.available, 60 + starterNet)
  const locked = await json(post(id, 'kickoff'))
  assert.equal(locked.phase, 'LOCKED')
  assert.equal(locked.result, null)
  const denied = await post(id, 'pick', 'AWAY')
  assert.equal(denied.status, 403)
  assert.equal((await denied.json()).code, 'BET_LOCKED')
  assert.equal((await json(get(draw))).phase, 'OPEN')
  const settled = await json(post(id, 'settle'))
  assert.deepEqual(settled.result, { home: 1, away: 0, outcome: 'HOME' })
  const afterSettlement = await json(fetch(`${origin}${endpoint}/catalog`))
  assert.deepEqual(afterSettlement.fixtures, board.fixtures, 'Settling must not change any published forecast')
  assert.equal(settled.slip.net, Math.trunc(board.fixtures.find(match => match.id === id).odds[0] * 10 + 1e-8) - 10)
  assert.deepEqual(await json(get(id, '')), { id, phase: 'OPEN', result: null, slip: null })
  await post(draw, 'kickoff')
  const drawn = await json(post(draw, 'settle'))
  assert.deepEqual(drawn.result, { home: 2, away: 2, outcome: 'DRAW' })
  assert.equal(drawn.slip.net, Math.trunc(board.fixtures.find(match => match.id === draw).odds[1] * 10 + 1e-8) - 10)
  assert.equal((await listPicks()).length, starters.length + 2)
  const walletAfterSettlement = (await account()).wallet
  assert.equal(walletAfterSettlement.reserved, 20)
  assert.equal(walletAfterSettlement.realized, starterNet + settled.slip.net + drawn.slip.net)
  assert.equal(walletAfterSettlement.available, 80 + walletAfterSettlement.realized)
  assert.deepEqual(await json(post(id, 'reset')), { id, phase: 'OPEN', result: null, slip: null })
  assert.equal((await json(get(draw))).phase, 'FINISHED')
  const starterReset = { id: '2053394', phase: 'OPEN', result: null, slip: null }
  assert.deepEqual(await json(post(starterReset.id, 'reset')), starterReset)
  assert.deepEqual(await json(get(starterReset.id)), starterReset)
  assert.ok(!(await listPicks()).some(entry => entry.id === starterReset.id), 'A reset starter must not reappear')
  assert.equal((await post('2053378', 'reset')).status, 404)
  assert.deepEqual((await listPicks()).find(entry => entry.id === '2053378'), starters[0])
  assert.deepEqual(await listPicks(''), starters, 'Other sessions retain their own starter records')
  console.log('PASS: catalog privacy, two different fixtures, cookie persistence, lock, two settlements, session isolation, fixture-only reset')
  const walletStarter = await fetch(`${origin}${endpoint}/account`)
  const walletCookie = walletStarter.headers.get('set-cookie').split(';')[0]
  const walletAction = (target, action, pick) => fetch(`${origin}${endpoint}/replays/${target}`, { method: 'POST', headers: { cookie: walletCookie, 'content-type': 'application/json', 'X-Matchroom-Client': 'matchday' }, body: JSON.stringify({ action, pick }) })
  const remainingBets = Math.floor((80 + starterNet) / 10)
  const emptyIds = board.fixtures.filter(f => !starters.some(s => s.id === f.id)).map(f => f.id)
  for (const fixtureId of emptyIds.slice(0, remainingBets - 1)) assert.equal((await walletAction(fixtureId, 'pick', 'HOME')).status, 200)
  const competing = await Promise.all(emptyIds.slice(remainingBets - 1, remainingBets + 1).map(id => walletAction(id,'pick','HOME')))
  assert.deepEqual(competing.map(r => r.status).sort(), [200, 409])
  assert.equal((await competing.find(r => r.status === 409).json()).code, 'INSUFFICIENT_POINTS')
  const depleted = (await account(walletCookie)).wallet
  assert.ok(depleted.available >= 0 && depleted.available < 10)
  assert.equal((await walletAction(emptyIds[0], 'pick','AWAY')).status, 200)
  assert.deepEqual((await account(walletCookie)).wallet, depleted)
  assert.equal((await walletAction(emptyIds[0], 'reset')).status, 200)
  assert.equal((await account(walletCookie)).wallet.available, depleted.available + 10)
  console.log('PASS: wallet balances, settlement payout, reset refund, no double charge, and concurrent overspending guard')

  const transferStarter = await fetch(`${origin}${endpoint}/account`)
  const transferCookie = transferStarter.headers.get('set-cookie').split(';')[0]
  const baseBalance = (await transferStarter.json()).wallet.available
  const transfer = (operation, amount) => fetch(`${origin}${endpoint}/wallet`, {
    method: 'POST', headers: { cookie: transferCookie, 'content-type': 'application/json', 'X-Matchroom-Client': 'matchday' },
    body: JSON.stringify({ operation, amount }),
  })
  for (const [operation, amount] of [['deposit', 0], ['deposit', -1], ['deposit', 1.5], ['deposit', '5'], ['deposit', 100001], ['unsupported', 1]]) {
    assert.equal((await transfer(operation, amount)).status, 400)
  }
  const deposit = await transfer('deposit', 35)
  assert.equal(deposit.status, 200)
  assert.equal(deposit.headers.get('cache-control'), 'no-store')
  assert.deepEqual((await deposit.json()).wallet, { opening:100, available:baseBalance + 35, reserved:20, realized:starterNet, stake:10 })
  assert.equal((await account(transferCookie)).wallet.available, baseBalance + 35)
  assert.equal((await account('')).wallet.available, baseBalance)
  assert.equal((await transfer('withdraw', baseBalance + 36)).status, 409)
  const [first, second] = await Promise.all([transfer('withdraw', baseBalance + 26), transfer('withdraw', baseBalance + 26)])
  assert.deepEqual([first.status, second.status].sort(), [200, 409])
  assert.equal((await account(transferCookie)).wallet.available, 9)
  const transferBet = () => fetch(`${origin}${endpoint}/replays/${emptyIds[0]}`, {
    method: 'POST', headers: { cookie: transferCookie, 'content-type': 'application/json', 'X-Matchroom-Client': 'matchday' },
    body: JSON.stringify({ action: 'pick', pick: 'HOME' }),
  })
  assert.equal((await transferBet()).status, 409)
  assert.equal((await transfer('deposit', 1)).status, 200)
  assert.equal((await transferBet()).status, 200)
  assert.equal((await account(transferCookie)).wallet.available, 0)
  assert.equal((await account(transferCookie)).wallet.reserved, 30)
  console.log('PASS: wallet recharge and withdrawal, validation, persistence, isolation, and shared replay balance')

  if (process.env.MATCHROOM_PLAYWRIGHT) {
    const { chromium } = createRequire(import.meta.url)(process.env.MATCHROOM_PLAYWRIGHT)
    const browser = await chromium.launch({ executablePath: process.env.MATCHROOM_CHROMIUM, headless: true })
    const out = process.env.MATCHROOM_SCREENSHOTS
    try {
      const walletPage = await browser.newPage({ viewport: { width: 1440, height: 900 } })
      try {
        await walletPage.goto(`${origin}/#picks/2053392`)
        const trigger = walletPage.getByRole('button', { name: '打开虚拟钱包' })
        const footerClock = walletPage.locator('footer time')
        await footerClock.waitFor()
        assert.equal(await footerClock.textContent(), '2021-10-15')
        assert.equal(await walletPage.locator('header .workspace-clock').count(), 0)
        const wallet = walletPage.getByRole('dialog', { name: '虚拟钱包' })
        await trigger.click()
        await wallet.waitFor()
        const amount = wallet.getByLabel('积分数量')
        await amount.fill('25')
        await wallet.getByRole('button', { name: '滑动确认充值', exact: true }).press('Enter')
        await wallet.getByRole('button', { name: '再次按下确认充值', exact: true }).press('Enter')
        await wallet.getByRole('status').filter({ hasText: '充值成功' }).waitFor()
        assert.equal(await wallet.locator('dd').first().textContent(), String(baseBalance + 25))
        await wallet.getByRole('button', { name: '提现', exact: true }).click()
        await amount.fill(String(baseBalance + 26))
        assert.ok(await wallet.getByRole('button', { name: '确认提现' }).isDisabled())
        await amount.fill('10')
        await wallet.getByRole('button', { name: '滑动确认提现', exact: true }).press('Enter')
        await wallet.getByRole('button', { name: '再次按下确认提现', exact: true }).press('Enter')
        await wallet.getByRole('status').filter({ hasText: '提现成功' }).waitFor()
        await walletPage.keyboard.press('Escape')
        await wallet.waitFor({ state: 'hidden' })
        assert.ok(await trigger.evaluate(el => el === document.activeElement))
        assert.equal(new URL(walletPage.url()).hash, '#picks/2053392')
        await walletPage.reload()
        await walletPage.waitForFunction(value => document.querySelector('.wallet-available b')?.textContent === value, String(baseBalance + 15))
        await walletPage.setViewportSize({ width: 320, height: 700 })
        assert.ok(await footerClock.isVisible())
        await trigger.click()
        await wallet.waitFor()
        const bounds = await wallet.boundingBox()
        assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 320 && bounds.y + bounds.height <= 700)
        await wallet.getByRole('button', { name: '关闭钱包' }).click()
        await walletPage.goto(`${origin}/#data/2053392`)
        await walletPage.locator('#data-credit .work-credit').waitFor()
        const footLayout = await walletPage.locator('.site-foot').evaluate(el => ({ scroll: el.scrollWidth, width: el.clientWidth }))
        assert.ok(footLayout.scroll <= footLayout.width)
        console.log('PASS: wallet dialog, same-route transactions, reload persistence, Escape, and mobile footer')
      } finally { await walletPage.close() }
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
      page.setDefaultTimeout(15_000)
      const pageErrors = []
      page.on('pageerror', error => pageErrors.push(error.message))
      const title = page.locator('#match-title')
      const capture = async name => { if (out) await page.screenshot({ path: path.join(out, name), fullPage: true, animations: 'disabled' }) }
      if (out) await mkdir(out, { recursive: true })
      const titleStyle = async (route, name) => {
          await page.goto(`${origin}/#${route}/2053392`)
          const heading = page.getByRole('heading', { level: 1, name, exact: true })
          await heading.waitFor()
          assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1)
          return heading.evaluate(el => {
            const frame = el.closest('.page-title')
            const band = getComputedStyle(frame)
            const edge = getComputedStyle(frame, '::after').boxShadow
            const text = getComputedStyle(el)
            return [band.backgroundImage, band.borderRadius, text.fontSize, text.lineHeight, edge]
          })
      }
      const dataTitleStyle = await titleStyle('data', '数据展示')
      assert.match(dataTitleStyle[0], /linear-gradient/)
      assert.equal(dataTitleStyle[1], '20px')
      assert.match(dataTitleStyle[4], /inset/)
      for (const [route, name] of [['replay', '虚拟竞猜'], ['picks', '竞猜记录']]) {
        assert.deepEqual(await titleStyle(route, name), dataTitleStyle, `${route} title does not match Selected Data`)
      }
      const shellGeometry = () => page.evaluate(() => {
        const rect = selector => {
          const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect()
          return [x, y, width, height].map(value => Math.round(value * 10) / 10)
        }
        const root = document.documentElement
        return {
          viewport: [root.scrollWidth, root.scrollHeight], head: rect('.head-inner'),
          frame: rect('.main-frame'), stage: rect('.route-view'), foot: rect('.site-foot'),
        }
      })
      for (const [width, height] of [[1920,1080],[1440,900],[1280,720],[1024,650],[768,900],[390,844],[360,640],[320,700],[667,375]]) {
        await page.setViewportSize({ width, height })
        let baseline, band
        for (const [route, heading] of [
          ['fixtures','拉齐奥 vs 国际米兰'], ['data','数据展示'], ['replay','虚拟竞猜'],
          ['picks','竞猜记录'], ['model','意甲赛果预测：方法与回测'],
        ]) {
          await page.goto(`${origin}/#${route}/2053392`)
          const title = page.getByRole('heading', { level:1, name:heading, exact:true })
          await title.waitFor()
          const actual = await shellGeometry()
          const corners = await page.locator('.route-view :is(.panel, .page-title, .analysis-hero, .replay-event-card, .replay-controls):visible').evaluateAll(boxes => [...new Set(boxes.map(box => getComputedStyle(box).borderRadius))])
          assert.ok(corners.every(radius => radius === '20px'), `Inconsistent frame corners: ${route} (${corners})`)
          if (actual.viewport[0] !== width || actual.viewport[1] !== height) console.error(await page.evaluate(() => ['.page-shell', '.head-inner', '.main-frame', '.route-view', '.snapshot-page', '.site-foot'].map(name => {
            const el = document.querySelector(name)
            if (!el) return [name, 'not rendered']
            const style = getComputedStyle(el)
            return [name, el.clientHeight, el.scrollHeight, style.gridTemplateRows, style.overflow, el.getBoundingClientRect().bottom]
          })))
          assert.deepEqual(actual.viewport, [width,height], `Outer viewport overflow: ${route} at ${width}×${height}`)
          assert.deepEqual(actual, baseline ??= actual, `Workspace shifted: ${route} at ${width}×${height}`)
          if (['data','replay','picks'].includes(route)) {
            const box = await page.locator('.route-view .page-title').boundingBox()
            assert.deepEqual(box, band ??= box, `Title band shifted: ${route} at ${width}×${height}`)
          }
        }
      }
      await page.setViewportSize({ width:1440, height:1000 })
      console.log('PASS: identical header, content frame, and footer across five routes at nine desktop/mobile sizes')
      const personal = page.getByRole('region', { name: '我的竞猜' })
      const verifyStarterLedger = async () => {
        await personal.getByRole('heading', { name: `${starters.length} 场已保存` }).waitFor()
        const wallet = personal.getByRole('group', { name: '虚拟积分钱包' })
        await wallet.waitFor()
        assert.deepEqual(await wallet.locator('b').allTextContents(), [String(80+starterNet), '20', showNet(starterNet)])
        assert.equal(await personal.getByRole('listitem').count(), starters.length)
        assert.equal(await page.getByRole('heading', { name: '演示记录' }).count(), 0)
        assert.equal(await page.getByRole('link', { name: '竞猜记录', exact: true }).innerText(), '竞猜记录')
        assert.deepEqual(await personal.locator('.phase').allTextContents(), ['已结算 · 猜中', '已结算 · 未中', '已结算 · 未中', '已结算 · 猜中', '已保存', '已保存'])
        assert.deepEqual(await personal.locator('.pick-net').allTextContents(), ['+14 分', '−10 分', '−10 分', '+7 分', '待结算', '待结算'])
        assert.deepEqual(await personal.locator('.pick-score').allTextContents(), ['全场 2:3', '全场 2:0', '全场 3:0', '全场 1:2'])
        const palette = await personal.locator('.pick-row').evaluateAll(rows => rows.reduce((colors, row) => {
          colors[row.dataset.result] = getComputedStyle(row).backgroundImage
          return colors
        }, {}))
        assert.equal(new Set(Object.values(palette)).size, 3, 'Pending, won and lost rows should use distinct tints')
        const crests = await personal.locator('.club-mark img').evaluateAll(images => Promise.all(images.map(async image => { await image.decode(); return image.naturalWidth > 0 })))
        assert.deepEqual(crests, Array(starters.length * 2).fill(true))
      }
      await page.goto(`${origin}/#replay/2053392`)
      await page.getByRole('button', { name: '竞猜已保存', exact: true }).waitFor()
      const nav = page.getByRole('navigation', { name: '主要导航' })
      assert.equal(await nav.getByRole('link',{name:'虚拟竞猜'}).getAttribute('aria-current'),'page')
      assert.equal(await nav.getByRole('link').count(), 5)
      assert.equal(await nav.locator('svg[aria-hidden="true"]').count(), 5)
      await page.getByRole('link', { name: '跳转到主要内容' }).focus()
      assert.ok(await page.getByRole('link', { name: '跳转到主要内容' }).evaluate(el => {
        const r = el.getBoundingClientRect()
        return document.elementFromPoint(r.x+r.width/2, r.y+r.height/2) === el && getComputedStyle(el).outlineStyle !== 'none'
      }), 'The skip link must be visible above the header')
      await page.keyboard.press('Enter')
      assert.equal(await page.locator('#main-area').evaluate(el => document.activeElement === el), true)
      await page.locator('#main-area').blur()
      for (const [width,height] of [[1440,900],[1280,720],[1024,650],[390,844],[320,700]]) {
        await page.setViewportSize({width,height})
        const geometry = await page.evaluate(() => {
          const event = document.querySelector('.replay-event-card').getBoundingClientRect()
          const ticket = document.querySelector('.replay-controls').getBoundingClientRect()
          return { scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight], stacked:event.bottom <= ticket.top, within:ticket.bottom <= innerHeight }
        })
        assert.deepEqual(geometry,{scroll:[width,height],stacked:true,within:true},`Replay workspace layout at ${width}x${height}`)
        if (width === 1440 || width === 390) await capture(`replay-open-${width}.png`)
      }
      await page.setViewportSize({width:1440,height:1000})
      await page.goto(`${origin}/#picks/2053392`)
      await verifyStarterLedger()
      await page.reload()
      await verifyStarterLedger()
      const historicRows = personal.locator('button.pick-row[data-historic]')
      assert.equal(await historicRows.count(), 4)
      assert.equal(await personal.locator('button.pick-row').count(), starters.length)
      const resultDialog = page.getByRole('dialog', { name: '比赛结果' })
      for (const [index, { result }] of [...settledStarterCases.values()].entries()) {
        const row = historicRows.nth(index)
        await row.click()
        await resultDialog.waitFor()
        assert.equal(await resultDialog.locator('.result-score strong').innerText(), `${result.home}:${result.away}`)
        assert.equal(await resultDialog.getByRole('button', { name: '查看赛事回放' }).count(), 0)
        await page.keyboard.press('Escape')
        await resultDialog.waitFor({ state: 'hidden' })
        assert.equal(await row.evaluate(el => el === document.activeElement), true)
        assert.equal(new URL(page.url()).hash, '#picks/2053392')
      }
      await personal.getByRole('button', { name: /斯佩齐亚 vs 萨勒尼塔纳/ }).click()
      const pendingDialog = page.getByRole('dialog', { name: '竞猜详情' })
      await pendingDialog.waitFor()
      assert.equal(new URL(page.url()).hash, '#picks/2053392')
      assert.equal(await pendingDialog.locator('.result-score strong').count(), 0)
      assert.match(await pendingDialog.locator('.result-status').innerText(), /待结算/)
      await pendingDialog.getByRole('button', { name: '前往回放结算' }).click()
      assert.equal(await page.locator('.replay-event-card .score').count(), 0)
      await page.getByRole('button', { name: '竞猜已保存', exact: true }).waitFor()
      await page.getByRole('link', { name: /竞猜记录/ }).click()
      await verifyStarterLedger()
      for (const [width, height] of [[1280, 720], [390, 844]]) {
        await page.setViewportSize({ width, height })
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Picks overflow horizontally at ${width}`)
        if (width === 1280) {
          assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'The preset picks should fit in the desktop viewport')
          const footerGap = await page.locator('.site-foot').evaluate(footer => innerHeight - footer.getBoundingClientRect().bottom)
          assert.ok(footerGap >= 0 && footerGap <= 16, `Picks footer is not at the bottom: ${footerGap}px`)
        }
        await capture(`picks-personal-${width}.png`)
      }
      await page.setViewportSize({ width: 1440, height: 1000 })
      await page.goto(origin)
      assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
      await page.getByRole('heading', { name: '模拟未来赛程' }).waitFor()
      await page.locator('.fixture-season').getByText('意甲 2021/22').waitFor()
      assert.equal(await page.locator('.workspace-clock time').textContent(), '2021-10-15')
      await page.getByRole('heading', { name: '拉齐奥 vs 国际米兰' }).waitFor()
      await page.getByRole('heading', { name: '主胜、平局与客胜' }).waitFor()
      assert.equal(await page.locator('.archive-badge[data-settled]').count(), 0, 'The default fixture has not been settled')
      assert.equal(await page.locator('.fan-board .fixture-final').count(), 0, 'Unrevealed fixtures must not display a final score')
      assert.equal(await page.getByRole('radio').count(),0, 'Betting must not be the default screen')
      for (const [width, height] of [[1440, 1000], [1024, 900], [768, 900], [390, 844]]) {
        await page.setViewportSize({ width, height })
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Horizontal overflow at ${width}`)
        if (width === 1440 || width === 390) await capture(`analysis-zh-${width}.png`)
      }
      await page.goto(`${origin}/#fixtures/2053551`)
      await page.getByRole('heading', { name: '主胜、平局与客胜' }).waitFor()
      const crests = await (await fetch(`${origin}/crests/sources.json`)).json()
      for (const club of ['Inter', 'AC Milan', 'Lazio', 'Fiorentina']) assert.ok(crests[club], `Missing crest: ${club}`)
      for (const file of new Set(Object.values(crests).map(c=>c.file))) {
        const r = await fetch(`${origin}/crests/${file}`)
        assert.equal(r.status, 200)
        assert.equal(r.headers.get('content-type'), 'image/png')
      }
      const heroBadges = page.locator('.analysis-hero .club-mark img')
      assert.equal(await heroBadges.count(), 2)
      assert.deepEqual(await heroBadges.evaluateAll(async nodes => Promise.all(nodes.map(async el=>{await el.decode();return el.getAttribute('src')}))), ['/crests/inter.png','/crests/ac-milan.png'])
      assert.deepEqual(await heroBadges.evaluateAll(nodes => nodes.map(img => {
        const badge = getComputedStyle(img.parentElement)
        return [badge.backgroundColor, badge.borderTopWidth]
      })), [['rgba(0, 0, 0, 0)', '0px'], ['rgba(0, 0, 0, 0)', '0px']])
      for (const [width,height] of [[1920,1080],[1440,900],[1366,768],[1280,720],[1024,650]]) {
        await page.setViewportSize({width,height})
        const [heroHeight, stageHeight] = await page.locator('.analysis-hero').evaluate(el => [el.getBoundingClientRect().height, el.parentElement.getBoundingClientRect().height])
        assert.ok(Math.abs(heroHeight / stageHeight - 0.4) < 0.005, `Hero does not occupy 40% at ${width}x${height}: ${heroHeight}/${stageHeight}`)
        const alignment = await heroBadges.evaluateAll(nodes => nodes.map(img => {
          const badge = img.getBoundingClientRect()
          const name = img.closest('.hero-team').querySelector('.hero-team-name').getBoundingClientRect()
          return Math.abs(badge.top + badge.height / 2 - name.top - name.height / 2)
        }))
        assert.ok(alignment.every(d => d <= 1), `Crests misaligned with team names at ${width}x${height}: ${alignment}`)
        for (const name of ['赛前总览','近期战绩','比分分布']) {
          await page.getByRole('button',{name,exact:true}).click()
          const result = await page.evaluate(() => ({
            scroll:[document.documentElement.scrollWidth, document.documentElement.scrollHeight],
            view:[innerWidth,innerHeight],
            outside:[...document.querySelectorAll('.fan-board,.matchup,.analysis-stage .panel,.site-foot')].filter(el=>{
              const r=el.getBoundingClientRect()
              return r.bottom>innerHeight+1 || r.right>innerWidth+1 || el.scrollHeight>el.clientHeight+1 || el.scrollWidth>el.clientWidth+1
            }).map(el=>({name:el.querySelector('h2')?.textContent ?? el.className, size:[el.clientWidth,el.clientHeight], scroll:[el.scrollWidth,el.scrollHeight]})),
          }))
          assert.deepEqual(result.scroll,result.view,`Analysis ${name} scrolls at ${width}x${height}`)
          assert.deepEqual(result.outside,[],`Analysis ${name} overflows at ${width}x${height}`)
          if (name === '近期战绩') {
            const y = await page.locator('.history-grid > section').evaluateAll(nodes=>nodes.map(el=>Math.round(el.getBoundingClientRect().top)))
            assert.equal(y.length,3)
            assert.equal(new Set(y).size,1)
            const results = await page.locator('.history-grid .form-chip').evaluateAll(chips => chips.reduce((colors, chip) => {
              colors[chip.dataset.form] = getComputedStyle(chip).color
              return colors
            }, {}))
            assert.deepEqual(Object.keys(results).sort(), ['D','L','W'])
            assert.equal(new Set(Object.values(results)).size, 3, 'Win, draw and loss must be visually distinct')
            if (width===1440) await capture('analysis-form-1440.png')
          }
          if (height>=768) {
            const layout = {赛前总览:'.overview-grid',近期战绩:'.history-grid',比分分布:'.score-layout'}[name]
            const bottomGap = await page.locator(layout).evaluate(el=>document.querySelector('.site-foot').getBoundingClientRect().top - el.getBoundingClientRect().bottom)
            assert.ok(bottomGap>=0 && bottomGap<20, `${name} leaves ${bottomGap}px above footer`)
          }
          if (name==='赛前总览' && width===1440) await capture('analysis-viewport-1440.png')
          if (name === '比分分布') {
            const buckets = await page.locator('.goal-bucket').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.probability)))
            assert.equal(buckets.length,6)
            assert.ok(Math.abs(buckets.reduce((sum,p)=>sum+p,0)-1)<1e-8)
            if (width === 1440) await capture('analysis-scores-1440.png')
          }
        }
      }
      await page.setViewportSize({width:390,height:844})
      await page.getByRole('button', {name:'选择其他比赛 ↓'}).click()
      assert.equal(await page.locator('#board-title').evaluate(el => el === document.activeElement), true)
      await page.setViewportSize({ width: 1440, height: 1000 })
      await page.getByRole('searchbox').fill('尤文图斯 罗马')
      await page.getByRole('button', { name: /尤文图斯 vs 罗马 2021年10月18日/ }).click()
      await page.getByRole('heading', { name: '尤文图斯 vs 罗马' }).waitFor()
      await page.getByRole('button', { name: '近期战绩', exact: true }).click()
      await page.getByRole('heading', { name: '最近五次交手' }).waitFor()
      await page.getByRole('button', { name: '比分分布', exact: true }).click()
      await page.getByRole('heading', { name: '比分概率矩阵' }).waitFor()
      assert.equal(await page.locator('.heatmap td').count(), 36)
      await capture('score-zh-1440.png')
      await page.getByRole('button', { name: /进入虚拟竞猜/ }).click()
      assert.match(await title.innerText(), /尤文图斯[\s\S]*罗马/)
      await page.locator('.markets label').filter({ hasText: '主胜' }).click()
      await page.getByRole('button', { name: '保存竞猜', exact: true }).click()
      await page.getByRole('button', { name: '竞猜已保存', exact: true }).waitFor()
      await page.reload()
      await page.getByRole('button', { name: '竞猜已保存', exact: true }).waitFor()
      await page.getByRole('button', { name: '模拟开球' }).click()
      await page.getByText('已开球，不能再修改竞猜。').waitFor()
      for (const radio of await page.getByRole('radio').all()) assert.equal(await radio.isDisabled(), true)
      await page.getByRole('button', { name: '揭晓比分' }).click()
      await page.locator('.replay-event-card .score').filter({ hasText: /^1:0$/ }).waitFor()
      await page.getByRole('link', { name: '赛事分析', exact: true }).click()
      const revealedBadge = page.locator('.archive-badge[data-settled]')
      await revealedBadge.waitFor()
      assert.equal(await revealedBadge.innerText(), '全场 1:0')
      assert.equal(await page.locator('.fan-board .fixture.is-active .fixture-final strong').innerText(), '1:0')
      await page.getByRole('link', { name: '虚拟竞猜', exact: true }).click()
      await page.getByRole('searchbox').fill('热那亚 森索罗')
      await page.getByRole('button', { name: /热那亚 vs 森索罗 2021年10月17日/ }).click()
      assert.match(await title.innerText(), /热那亚[\s\S]*森索罗/)
      await page.locator('.markets label').filter({ hasText: '平局' }).click()
      await page.getByRole('button', { name: '保存竞猜', exact: true }).click()
      await page.getByRole('button', { name: '竞猜已保存', exact: true }).waitFor()
      await page.getByRole('button', { name: '模拟开球' }).click()
      await page.getByRole('button', { name: '揭晓比分' }).click()
      await page.locator('.replay-event-card .score').filter({ hasText: /^2:2$/ }).waitFor()
      await capture('replay-zh-1440.png')
      await page.getByRole('link', { name: /竞猜记录/ }).click()
      await personal.getByRole('heading', { name: `${starters.length + 2} 场已保存` }).waitFor()
      assert.equal(await personal.getByRole('listitem').count(), starters.length + 2)
      const total = [[id, 0], [draw, 1]].reduce((sum, [fixtureId, index]) => sum + Math.trunc(board.fixtures.find(match => match.id === fixtureId).odds[index] * 10 + 1e-8) - 10, starterNet)
      assert.deepEqual(await personal.getByRole('group', { name: '虚拟积分钱包' }).locator('b').allTextContents(), [String(80+total), '20', showNet(total)])
      assert.equal(await page.getByRole('link', { name: '竞猜记录', exact: true }).innerText(), '竞猜记录')
      await personal.getByRole('button', { name: /热那亚 vs 森索罗/ }).click()
      await resultDialog.waitFor()
      assert.equal(await resultDialog.locator('.result-score strong').innerText(), '2:2')
      await resultDialog.getByRole('button', { name: '查看赛事回放' }).click()
      await page.locator('.replay-event-card .score').filter({ hasText: /^2:2$/ }).waitFor()
      console.log('PASS: personal starter rows persist; settled rows show results, and replayable fixtures open their replay')
      await page.getByRole('link', { name: '模型评估' }).click()
      await page.getByRole('heading', { name: '热那亚 vs 森索罗' }).waitFor()
      await page.getByRole('heading', { name: '先看历史，再猜未来' }).waitFor()
      assert.equal(await page.locator('.split-list li').count(), 2)
      await page.getByRole('heading', { name: '是否超过历史频率基线？' }).waitFor()
      await page.goto(`${origin}/#model/2053392`)
      const modelDoc = page.getByRole('article', { name: '固定时间点预测说明' })
      const contents = page.getByRole('navigation', { name: '模型文档目录' })
      const references = modelDoc.locator('.doc-bibliography li')
      const masthead = page.locator('.doc-masthead')
      const modelTitle = masthead.getByRole('heading', { level: 1, name: '意甲赛果预测：方法与回测' })
      await modelTitle.waitFor()
      assert.equal(await modelTitle.evaluate(el => el.closest('.page-title') === null), true, 'Model uses a documentation masthead, not the dashboard title band')
      const titleX = (await modelTitle.boundingBox()).x
      const backBounds = await page.locator('.doc-back').boundingBox()
      const contentsBounds = await contents.boundingBox()
      const sidebarGap = contentsBounds.y - (backBounds.y + backBounds.height)
      assert.ok(sidebarGap >= 8 && sidebarGap <= 18, `Model contents should sit just below Back, measured ${sidebarGap}px`)
      assert.equal(await contents.evaluate(el => getComputedStyle(el.parentElement).position), 'sticky')
      const bodyX = (await modelDoc.getByRole('heading', { name: '先看历史，再猜未来' }).boundingBox()).x
      assert.ok(Math.abs(titleX - bodyX) < 1, 'Document title and body need a shared reading edge')
      const timeline = modelDoc.locator('.doc-timeline')
      assert.deepEqual(await timeline.locator('.split-list strong').allTextContents(), ['70 场', '310 场'])
      const doneShare = await timeline.locator('.doc-timeline-track').evaluate(el => {
        const parts = Array.from(el.children, part => part.getBoundingClientRect().width)
        return parts[0] / (parts[0] + parts[1])
      })
      assert.ok(Math.abs(doneShare - 70 / 380) < .002, 'Season chart must encode the actual timeline split')
      const dates = modelDoc.locator('.doc-fold')
      await dates.getByText('查看数据日期范围').click()
      assert.equal(await dates.evaluate(el => el.open), true)
      await dates.getByText('查看数据日期范围').click()
      await modelDoc.getByRole('heading', { name: '参考文献与复现' }).waitFor()
      const dois = ['10.1016/j.ijforecast.2009.10.002', '10.1111/j.1467-9574.1982.tb00782.x', '10.1198/016214506000001437']
      assert.deepEqual(await references.getByRole('link').evaluateAll(links => links.map(link => link.href)), dois.map(doi => `https://doi.org/${doi}`))
      const focused = () => page.evaluate(() => document.activeElement.id)
      await contents.getByRole('button', { name: '模型方法' }).click()
      assert.equal(await focused(), 'pipeline-heading')
      await contents.getByRole('button', { name: '模型方法', current: 'location' }).waitFor()
      const notes = modelDoc.getByRole('button', { name: /^查看参考文献/ })
      assert.equal(await notes.count(), 3)
      for (const [i, id] of ['model-ref-elo', 'model-ref-goals', 'model-ref-score'].entries()) {
        await notes.nth(i).click()
        assert.equal(await focused(), id)
        assert.equal(new URL(page.url()).hash, '#model/2053392')
      }
      await contents.getByRole('button', { name: '参考文献与复现' }).click()
      assert.equal(await focused(), 'model-references')
      await page.evaluate(() => document.querySelector('.route-view').scrollTo(0, 0))
      await capture('model-zh-1440.png')
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 })
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Model overflows at ${width}px`)
      }
      await page.setViewportSize({ width: 390, height: 844 })
      await capture('model-zh-390.png')
      console.log('PASS: model document, DOI references, keyboard focus targets, hash route preservation, and mobile widths')
      const getSample = async name => {
        const response = await fetch(`${origin}${endpoint}/${name}`)
        assert.equal(response.status, 200)
        return response.json()
      }
      const curated = await getSample('curated'), market = await getSample('market-sample')
      for (const club of new Set([...curated.events.matches.flatMap(m=>m.label.split(' vs ')), ...curated.stats.rows.map(r=>r.teamName), ...curated.league.teams.map(t=>t.team)])) assert.ok(crests[club],`Missing curated mark: ${club}`)
      assert.equal(curated.events.matches.length, 5)
      assert.equal(curated.stats.matches.length, 81)
      assert.ok(curated.stats.rows.every(r => Number.isInteger(r.goals) && r.goals >= 0))
      assert.deepEqual(market.lastObservedScore, { home:3, away:3 })
      assert.equal(new Set(curated.stats.matches.map(m => m.leagueName)).size, 5)
      assert.equal(curated.league.teams.length, 20)
      assert.equal(curated.league.matchCount, 380)
      assert.deepEqual(market.matches.map(m => m.id), ['2277873'])
      assert.equal(market.coverage.length, 108)
      assert.equal(market.snapshots.length, 3423)
      assert.equal(new Set(market.snapshots.map(s => s.bookmakerCode)).size, 12)
      assert.equal(market.snapshots.filter(s => s.phase === 'pre' && s.leadMinutes > 0).length, 1421)
      assert.equal(market.snapshots.filter(s => s.phase === 'live' && s.leadMinutes <= 0).length, 2002)

      const button = name => page.getByRole(['射门','技术统计','赛季对比','历史赔率'].includes(name) ? 'tab' : 'button', { name, exact: true })
      const select = async (name, value) => {
        await page.getByLabel(name, { exact: true }).selectOption(value)
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      }
      const chooseFixture = id => page.locator(`.fixture-choices button[data-match-id="${id}"]`).click()
      const shots = page.locator('.work-pitch circle[data-side]')
      const chart = page.locator('.work-line')
      const rail = page.locator('.work-rail')
      const railToggle = rail.locator('.rail-toggle')
      const openRailIfCompact = async () => {
        if (await railToggle.isVisible() && (await railToggle.getAttribute('aria-expanded'))==='false') await railToggle.click()
      }
      const closeRailIfCompact = async () => {
        if (await railToggle.isVisible() && (await railToggle.getAttribute('aria-expanded'))==='true') await rail.getByRole('button',{name:'收起',exact:true}).click()
      }
      const rows = page.locator('.bar-row')
      await page.setViewportSize({width:1440,height:900})
      await page.goto(`${origin}/#data/2053326`)
      await page.getByRole('heading', {name:'射门位置与机会质量'}).waitFor()
      assert.match(await page.title(), /^PitchRoom(?: · .+)?$/)
      const brand = page.getByRole('link', { name: 'PitchRoom首页' })
      assert.equal(await brand.innerText(), 'PitchRoom')
      const brandImage = brand.locator('img')
      const markUrl = await brandImage.evaluate(async img => { await img.decode(); return img.currentSrc })
      const favicon = await page.locator('link[rel="icon"]').evaluate(link => link.href)
      assert.equal(favicon, markUrl, 'The favicon must use the same logo as the header')
      assert.equal((await page.request.get(favicon)).ok(), true)
      assert.doesNotMatch(await page.locator('body').innerText(), /意甲历史档案|足球观察室/)
      const categories = page.getByRole('tablist', { name: '数据展示分类' })
      const sheet = page.getByRole('tabpanel')
      await categories.getByRole('tab', { name: '射门', selected: true }).focus()
      await page.keyboard.press('ArrowRight')
      await sheet.getByRole('heading', { name: '赛后技术统计对照' }).waitFor()
      await categories.getByRole('tab', { name: '技术统计', selected: true }).waitFor()
      await page.keyboard.press('Home')
      await sheet.getByRole('heading', { name: '射门位置与机会质量' }).waitFor()
      const index = await categories.boundingBox()
      const outerBook = page.locator('.data-book')
      const pageFrame = await outerBook.boundingBox()
      const contentFrame = await sheet.boundingBox()
      const titleFrame = await page.locator('.work-heading').boundingBox()
      assert.ok(pageFrame.y - titleFrame.y - titleFrame.height >= 4, 'Keep visible space between the title and data book')
      assert.ok(index.x >= pageFrame.x && index.y >= pageFrame.y && index.y + index.height <= contentFrame.y + 1,
        'The flat tab bar must sit entirely inside the data frame')
      const tabGeometry = await categories.getByRole('tab').evaluateAll(tabs => tabs.map(tab => {
        const r = tab.getBoundingClientRect()
        return [r.top, r.height, getComputedStyle(tab).borderTopWidth]
      }))
      assert.ok(tabGeometry.every(item => item.join(',') === tabGeometry[0].join(',')) && tabGeometry[0][2] === '0px', 'Tabs must be flat and level')
      assert.equal(await outerBook.evaluate(el => getComputedStyle(el).borderTopWidth), '1px')
      assert.deepEqual(await sheet.locator('.panel').evaluateAll(tiles => [...new Set(tiles.map(tile => getComputedStyle(tile).borderTopColor))]), ['rgba(0, 0, 0, 0)'])
      await categories.getByRole('tab', { name: '射门', selected: true }).blur()
      await capture('section-index-1440.png')
      const titleShare = await page.locator('.work-heading').evaluate(el => {
        const title = el.getBoundingClientRect().height
        return title / (title + el.nextElementSibling.getBoundingClientRect().height)
      })
      assert.ok(Math.abs(titleShare - 0.2) < 0.005, `Curated title share: ${titleShare}`)
      await page.goto(`${origin}/#data/2053550`)
      await page.getByRole('heading', {name:'射门位置与机会质量'}).waitFor()
      const final = curated.events.shots.filter(s => s.matchId === '3869685')
      assert.equal(final.length, 30)
      const coordinates = await shots.evaluateAll(nodes => nodes.map(el => ['data-side', 'cx', 'cy'].map(a => Number(el.getAttribute(a)))))
      const expected = final.filter(s => s.x != null && s.y != null).map(s => s.team === 'Argentina' ? [0,s.x,s.y] : [1,120-s.x,80-s.y])
      assert.deepEqual(coordinates, expected)
      const shotHead = page.locator('.pitch-card .match-pills')
      assert.equal(await shotHead.locator('.curated-score').innerText(), '加时后 3:3')
      await chooseFixture('3857255')
      assert.equal(await shotHead.locator('.curated-score').innerText(), '全场 2:1')
      const scoreGap = await shotHead.evaluate(el => {
        const score = el.querySelector('.curated-score').getBoundingClientRect()
        const count = el.querySelector('.work-pill').getBoundingClientRect()
        return count.left - score.right
      })
      assert.ok(scoreGap >= 12, `Shot heading score and count must have breathing room, measured ${scoreGap}px`)
      await capture('shot-score-spacing-1440.png')
      await chooseFixture('3869685')
      assert.ok(coordinates.some(([side, x]) => side === 0 && x > 60))
      assert.ok(coordinates.some(([side, x]) => side === 1 && x < 60))
      await page.getByLabel('只看进球').check()
      assert.equal(await shots.count(), 6)
      await page.getByLabel('只看进球').uncheck()
      await button('射门明细').click()
      const shotRecords = page.locator('.work-records tbody tr')
      const renderedOrders = () => shotRecords.evaluateAll(nodes => nodes.map(n => Number(n.dataset.eventOrder)))
      const sourceOrders = matchId => curated.events.shots.filter(s => s.matchId === matchId).sort((a,b)=>a.period-b.period || a.minute-b.minute || a.eventOrder-b.eventOrder).map(s => s.eventOrder)
      await shotRecords.nth(29).waitFor()
      assert.deepEqual(await renderedOrders(), sourceOrders('3869685'))
      assert.equal(await page.locator('.work-pager').count(), 0)
      await chooseFixture('3857255')
      assert.deepEqual(await renderedOrders(), sourceOrders('3857255'))
      assert.equal(await page.locator('.work-pager').count(), 0)
      const detailGap = await page.locator('.shot-details').evaluate(el => el.getBoundingClientRect().bottom - Math.max(...[...el.querySelectorAll('table')].map(t=>t.getBoundingClientRect().bottom)))
      assert.ok(detailGap > 0 && detailGap < 25, `Shot table leaves ${detailGap}px blank under its rows`)
      await capture('workbench-details-japan-spain-1440.png')
      await chooseFixture('3869685')
      await page.setViewportSize({width:390,height:640})
      await button('下一页').waitFor()
      const pagedOrders = await renderedOrders()
      assert.ok(pagedOrders.length >= 4 && pagedOrders.length < 30, `Unexpected mobile page size: ${pagedOrders.length}`)
      while (!(await button('下一页').isDisabled())) {
        await button('下一页').click()
        pagedOrders.push(...await renderedOrders())
      }
      assert.deepEqual(pagedOrders, sourceOrders('3869685'))
      await openRailIfCompact()
      await page.getByLabel('只看进球').check()
      assert.equal(await shotRecords.count(), 6)
      assert.equal(await page.locator('.work-pager').count(), 0)
      await page.getByLabel('只看进球').uncheck()
      await closeRailIfCompact()
      await page.setViewportSize({width:1440,height:900})
      await button('射门质量').click()
      assert.equal(await chart.count(), 0, 'Quality uses bars instead of axes or a duplicate cumulative xG plot')
      assert.equal(await rows.count(), 0, 'Quality must not repeat aggregate totals')
      const counts = selector => page.locator(`${selector} .count-row`).evaluateAll(nodes => nodes.map(n => [Number(n.dataset.a),Number(n.dataset.b)]))
      const sumCounts = rows => rows.reduce(([sa,sb], [a,b]) => [sa+a,sb+b], [0,0])
      assert.equal(await page.locator('.quality-figures figure:visible').count(), 3)
      const seams = await page.locator('.quality-card').evaluate(el => {
        const right = selector => el.querySelector(selector).getBoundingClientRect().right
        const left = selector => el.querySelector(selector).getBoundingClientRect().left
        return [Math.abs(right('.quality-home') - right('.quality-distribution')), Math.abs(left('.quality-away') - left('.quality-outcomes'))]
      })
      assert.ok(seams.every(d=>d <= 0.5), `Team strip and chart divider are misaligned: ${seams}`)
      assert.deepEqual(sumCounts(await counts('.quality-distribution')), ['Argentina','France'].map(team => final.filter(s => s.team === team && s.xg != null).length))
      assert.deepEqual(sumCounts(await counts('.quality-outcomes')), [20,10])
      const periods = [s=>s.period===1,s=>s.period===2,s=>s.period===3 || s.period===4]
      assert.deepEqual(await counts('.quality-timeline'), periods.map(period => ['Argentina','France'].map(team=>final.filter(s=>s.team===team && period(s)).length)))
      await chooseFixture('3857283')
      assert.deepEqual(await counts('.quality-timeline'), [[6,3],[4,7]])
      await capture('workbench-quality-belgium-morocco-1440.png')
      await chooseFixture('3869685')
      await select('查看哪支球队的射门','France')
      assert.deepEqual(sumCounts(await counts('.quality-timeline')), [0,10])
      await page.getByLabel('只看进球').check()
      assert.deepEqual(sumCounts(await counts('.quality-timeline')), [0,3])
      assert.deepEqual(sumCounts(await counts('.quality-distribution')), [0,3])
      assert.deepEqual(await counts('.quality-outcomes'), [[0,3],[0,0],[0,0],[0,0],[0,0]])
      await page.getByLabel('只看进球').uncheck()
      await select('查看哪支球队的射门','all')
      await button('射门图').click()
      assert.equal(await chart.locator('path').count(), 2, 'Main panel retains cumulative xG')
      await button('技术统计').click()
      await page.setViewportSize({width:1024,height:650})
      await select('技术统计联赛','意甲')
      const statList = page.getByRole('group', {name:'技术统计比赛列表'})
      const leagueControl = page.getByLabel('技术统计联赛')
      const leagueTop = (await leagueControl.boundingBox()).y
      assert.ok(await statList.evaluate(el => el.scrollHeight > el.clientHeight), 'Long league fixtures must scroll inside the left rail')
      const lastFixture = statList.getByRole('button').last()
      await lastFixture.click()
      assert.equal(await lastFixture.getAttribute('aria-pressed'), 'true')
      assert.ok(await statList.evaluate(el => el.scrollTop > 0 && el.getBoundingClientRect().bottom <= el.closest('.rail-panel').getBoundingClientRect().bottom))
      assert.equal((await leagueControl.boundingBox()).y, leagueTop, 'Scrolling fixtures must not move the league selector')
      const dataViewport = page.locator('.route-view[data-screen="data"]')
      const statsChart = page.getByRole('heading', { name: '赛后技术统计对照' })
      const chartTop = (await statsChart.boundingBox()).y
      await statsChart.hover()
      await page.mouse.wheel(0, 600)
      assert.deepEqual(await dataViewport.evaluate(el => {
        el.scrollTo(0, 400)
        return [getComputedStyle(el).overflowY, el.scrollHeight === el.clientHeight, el.scrollTop, window.scrollY]
      }), ['hidden', true, 0, 0], 'The dashboard itself must not scroll')
      assert.equal((await statsChart.boundingBox()).y, chartTop)
      await page.setViewportSize({width:1440,height:900})
      await select('技术统计联赛','法甲')
      assert.equal(await statList.evaluate(el => el.scrollTop), 0)
      const franceFixtures = curated.stats.matches.filter(m=>m.leagueName==='法甲')
      assert.equal(await rail.locator('.fixture-choices button:visible').count(),15)
      const firstTeams = await rows.first().getAttribute('aria-label')
      const activeStatID = franceFixtures[1].id
      await chooseFixture(activeStatID)
      const statGoals = curated.stats.rows.filter(r=>r.fixtureId===activeStatID)
      assert.equal(await page.locator('.insights-card .curated-score').innerText(), `全场 ${statGoals.find(r=>r.isHome).goals}:${statGoals.find(r=>!r.isHome).goals}`)
      assert.notEqual(await rows.first().getAttribute('aria-label'), firstTeams)
      assert.equal(await rows.count(), 8)
      assert.match(await rows.nth(4).getAttribute('aria-label'), /传球/)
      const homeStat = curated.stats.rows.find(r=> r.fixtureId===activeStatID && r.isHome).metrics
      assert.match(await page.locator('.derived-row').first().innerText(), new RegExp((100*homeStat.shotsOnGoal/homeStat.shots).toFixed(1)+'%'))
      const franceIds = new Set(franceFixtures.filter(m=>m.id!==activeStatID).map(m=>m.id))
      const refShots = curated.stats.rows.filter(r=>franceIds.has(r.fixtureId)).map(r=>r.metrics.shots).filter(n=>n!=null)
      assert.equal(await page.locator('.benchmark-reference b').first().innerText(), `${Number((refShots.reduce((a,b)=>a+b,0)/refShots.length).toFixed(1))}次`)
      assert.equal(await chart.count(),0)
      assert.equal(await button('传球与对抗').count(), 0)
      await button('赛季对比').click()
      const pickers=page.locator('.season-picker')
      const seasonOption=(side,name)=>page.locator(`.season-picker-${side} button[data-team="${name}"]`)
      assert.equal(await pickers.count(),2)
      assert.equal(await seasonOption('b','Barcelona').isDisabled(),true)
      assert.equal(await seasonOption('a','Real Madrid').isDisabled(),true)
      assert.deepEqual(await pickers.locator('.season-options').evaluateAll(lists=>lists.map(list=>({
        clubs:list.querySelectorAll('button').length, crests:list.querySelectorAll('img').length,
        scrollable:list.scrollHeight>list.clientHeight && getComputedStyle(list).overflowY==='auto',
      }))), [{clubs:20,crests:20,scrollable:true},{clubs:20,crests:20,scrollable:true}])
      await seasonOption('b','Villarreal').click()
      assert.equal(await seasonOption('b','Villarreal').getAttribute('aria-pressed'),'true')
      assert.ok(await pickers.nth(1).locator('.season-options').evaluate(list=>list.scrollTop > 0))
      assert.equal(await pickers.nth(0).locator('.season-options').evaluate(list=>list.scrollTop),0)
      assert.equal(await rows.count(), 6)
      assert.match(await rows.first().getAttribute('aria-label'), /比利亚雷亚尔/)
      assert.equal(await page.locator('.benchmark-reference b').count(),2)
      assert.equal(await page.locator('.benchmark-column i').count(),4)
      assert.equal(await page.locator('.benchmark-axis').count(),2)
      assert.equal(await chart.count(),0)
      const checkZeroAlignment = async () => {
        const xs = await page.locator('.derived-zero').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().left))
        assert.equal(xs.length,2)
        assert.ok(Math.abs(xs[0] - xs[1]) <= 0.5, `Derived zero marks aren't aligned: ${xs}`)
      }
      await checkZeroAlignment()
      await seasonOption('b','Real Madrid').click()
      await checkZeroAlignment()
      await capture('workbench-season-aligned-1440.png')
      assert.equal(await button('控传与防守').count(), 0)
      await button('历史赔率').click()
      await page.getByRole('heading', {name:/巴塞罗那 对 国际米兰/}).waitFor()
      assert.equal(await page.getByLabel('第一家博彩公司').locator('option').count(), 12)
      const first = await page.getByLabel('第一家博彩公司').inputValue()
      const second = market.snapshots.find(s => s.bookmakerCode !== first && s.phase === 'live').bookmakerCode
      await select('对比博彩公司', second)
      assert.equal(await chart.locator('[data-series]').count(), 2)
      await select('赔率时段','live')
      await select('赔率指标','handicapGrade')
      for (const [i, code] of [first, second].entries()) {
        const snapshots = market.snapshots.filter(s => s.bookmakerCode === code && s.phase === 'live' && s.handicapGrade != null)
        const grouped = page.locator('.market-values > div').nth(i)
        if (snapshots.length) assert.match(await grouped.innerText(), new RegExp(`· ${snapshots.length} 条`))
        else await grouped.getByText('此时段无可用记录').waitFor()
      }
      await select('赔率时段','day')
      await select('赔率指标','homeOdds')

      const fit = async (name, width, height) => {
        const overflow = await page.evaluate(async () => {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          const root = document.documentElement
          const pageOverflow = root.scrollWidth > innerWidth || root.scrollHeight > innerHeight
          const panels = [...document.querySelectorAll('.work-card, .work-controls, .work-credit, .quality-figures figure, .insight-figure, .insights-core, .season-picker')]
          return { pageOverflow, clipped: panels.flatMap(el => {
            const r = el.getBoundingClientRect()
            return r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1 ? [{ name:el.className, box:[el.clientWidth,el.clientHeight], content:[el.scrollWidth,el.scrollHeight] }] : []
          }) }
        })
        if (overflow.pageOverflow || overflow.clipped.length) console.error(await page.evaluate(() => ({ scroll: [document.documentElement.scrollWidth,document.documentElement.scrollHeight], outside: [...document.querySelectorAll('body *')].slice(0,600).filter(el => {
          const r = el.getBoundingClientRect(), style = getComputedStyle(el)
          return style.position !== 'absolute' && style.display !== 'none' && (r.bottom > innerHeight+1 || r.right > innerWidth+1)
        }).slice(0,15).map(el => [el.tagName, el.getAttribute('class'),el.getBoundingClientRect().toJSON()]) })))
        assert.deepEqual(overflow, { pageOverflow:false, clipped:[] }, `${name} overflow at ${width}x${height}`)
      }
      const verifyTeamHeaders = async (selector, width, height) => {
        const marks = page.locator(`${selector} .club-mark:visible`)
        const names = page.locator(`${selector} .team-label:visible`)
        const crest = height <= 450 ? 20 : width <= 980 || height <= 690 ? 24 : 32
        const font = width <= 980 || height <= 690 ? 13 : 16
        assert.deepEqual(await marks.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width)), [crest, crest])
        assert.equal(await names.count(), 2)
        assert.ok(await names.evaluateAll((nodes, min) => nodes.every(node => node.textContent.trim() && parseFloat(getComputedStyle(node).fontSize) >= min), font))
      }
      for (const [width,height] of [[1440,900],[1366,768],[1024,650],[768,900],[390,844],[360,640],[667,375]]) {
        await page.setViewportSize({width,height})
        await button('射门').click()
        const shotTabs = await page.getByRole('group', { name: '射门视图' }).boundingBox()
        const shotRail = await rail.locator('.rail-panel').boundingBox()
        assert.ok(shotTabs.y + shotTabs.height <= shotRail.y && Math.abs(shotTabs.x - shotRail.x) <= 1 && Math.abs(shotTabs.width - shotRail.width) <= 1, 'Shot views should be stacked directly above the match rail')
        assert.equal(await rail.locator('.fixture-choices button:visible').count(), 5)
        assert.equal(await rail.locator('.rail-toggle').count(), 0)
        for (const [label,key] of [['射门图','shots'],['射门质量','quality'],['射门明细','details']]) {
          await page.getByRole('group', { name:'射门视图' }).getByRole('button', { name:label, exact:true }).click()
          await fit(key,width,height)
          if (key === 'shots') {
            await verifyTeamHeaders('.field-legend', width, height)
            const order = await page.locator('.field-legend > span').evaluateAll(teams => teams.map(team =>
              [...team.children].sort((a,b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
                .map(el => el.matches('.club-mark') ? 'crest' : el.matches('.team-label') ? 'name' : 'direction')))
            assert.deepEqual(order, [['crest', 'name', 'direction'], ['direction', 'name', 'crest']])
          }
          if (key === 'quality') await verifyTeamHeaders('.quality-teams', width, height)
          if (width === 1440 || width === 390) await capture(`workbench-${key}-${width}.png`)
          if (key === 'quality' && (width <= 980 || height <= 690)) {
            const switcher = page.getByRole('group', {name:'射门质量图表'})
            for (const [caption,kind] of [['机会等级','distribution'],['射门结果','outcomes'],['射门时段','timeline']]) {
              await switcher.getByRole('button',{name:caption,exact:true}).click()
              assert.equal(await page.locator('.quality-figures figure:visible').count(), 1)
              assert.equal(await page.locator(`.quality-${kind}`).isVisible(), true)
              await fit(kind,width,height)
            }
          }
        }
        for (const [label,key,heading] of [['技术统计','stats','赛后技术统计对照'],['赛季对比','season','赛季球队对比'],['历史赔率','market',/巴塞罗那 对 国际米兰/]]) {
          await button(label).click()
          await page.getByRole('heading',{name:heading}).waitFor()
          await fit(key,width,height)
          if (key !== 'market') await verifyTeamHeaders('.insights-core .team-legend', width, height)
          if (width === 1440 || width === 390) await capture(`workbench-${key}-${width}.png`)
          if (key === 'stats') {
            await openRailIfCompact()
            assert.equal(await rail.locator('.fixture-choices button:visible').count(), 15)
            await fit(`open ${key} rail`,width,height)
            await closeRailIfCompact()
          }
          if (key === 'season') assert.equal(await pickers.locator('.season-options:visible').count(),2)
          if (key === 'market') {
            await openRailIfCompact()
            await button('跨赛事覆盖').click()
            await page.getByRole('heading',{name:'亚洲让球样本覆盖'}).waitFor()
            assert.equal(await page.getByLabel('盘口覆盖赛事一').locator('option').count(), 108)
            await select('盘口覆盖赛事一','日职联')
            assert.match(await rows.first().getAttribute('aria-label'), /日职联 4,609/)
            await fit('open odds rail',width,height)
            await closeRailIfCompact()
            await fit('coverage',width,height)
            if (width === 1440 || width === 390) await capture(`workbench-coverage-${width}.png`)
          }
        }
      }
      await page.setViewportSize({width:1440,height:900})
      await button('射门').click()
      const legacyMarket='**/api/matchday/market-sample'
      await page.route(legacyMarket, route=>route.fulfill({status:404,json:{status:404,error:'Not Found'}}))
      await button('历史赔率').click()
      await page.getByRole('heading',{name:/巴塞罗那 对 国际米兰/}).waitFor()
      await page.getByText(/本地历史样本 · 12 家公司 · 3,423 条/).waitFor()
      assert.equal(await page.getByLabel('第一家博彩公司').locator('option').count(),12)
      await fit('legacy market fallback',1440,900)
      await capture('workbench-market-fallback-1440.png')
      await button('跨赛事覆盖').click()
      assert.equal(await page.getByLabel('盘口覆盖赛事一').locator('option').count(),108)
      await page.unroute(legacyMarket)
      assert.deepEqual(pageErrors, [])
      console.log('PASS: browser fixture selection, search, refresh, kickoff, result, My picks, model calculation, and responsive widths, all seven curated states (including adaptive shot details and both market views) without scrolling')
    } finally { await browser.close() }
  }
  command('quit')
  assert.equal(await exit, 0, output)
  for (const port of ports) assert.equal(await bound(port), false, `Demo left port ${port} running`)
  console.log('PASS: one-console boot, occupied-port handling, and cleanup')
} catch (error) {
  console.error(output)
  throw error
} finally {
  if (!exited) { command('quit'); await Promise.race([exit, pause(6000)]) }
  if (occupied.listening) occupied.close()
  consoleDemo.stdin.destroy()
}
