import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const out = process.env.MATCHROOM_SCREENSHOTS
if (!out || !process.env.MATCHROOM_PLAYWRIGHT) throw Error('Set MATCHROOM_SCREENSHOTS and MATCHROOM_PLAYWRIGHT.')
const { chromium } = createRequire(import.meta.url)(process.env.MATCHROOM_PLAYWRIGHT)
const command = spawn('pwsh',['-NoProfile','-File','demo.ps1','-Isolated','-NoBrowser'],{windowsHide:true})
const closed = new Promise((resolve,reject) => {command.once('close',resolve);command.once('error',reject)})
let stdout = '', stderr = ''
command.stdout.setEncoding('utf8').on('data',c=>stdout+=c)
command.stderr.setEncoding('utf8').on('data',c=>stderr+=c)
await mkdir(out,{recursive:true})
let browser
try {
  for (let i=0;i<600 && !stdout.includes('http://');i++) {
    if(command.exitCode!==null) throw Error(stdout+stderr)
    await new Promise(r=>setTimeout(r,200))
  }
  const origin = stdout.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
  assert.ok(origin,stdout+stderr)
  const catalog = await fetch(`${origin}/api/matchday/catalog`).then(r=>r.json())
  assert.equal(catalog.fixtures.length,310)
  assert.equal(catalog.simulation.asOf,'2021-10-15')
  const hashes = {catalog:createHash('sha256').update(JSON.stringify(catalog)).digest('hex')}
  browser = await chromium.launch({executablePath:process.env.MATCHROOM_CHROMIUM,headless:true})
  const page = await browser.newPage({reducedMotion:'reduce',deviceScaleFactor:1})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto(origin)
  await page.getByRole('heading', {level:1, name:/拉齐奥\s*vs\s*国际米兰/i}).waitFor()
  const account = await page.evaluate(()=>fetch('/api/matchday/account').then(r=>r.json()))
  assert.equal(account.picks.filter(p=>p.phase==='FINISHED').length,4)
  assert.equal(account.picks.filter(p=>p.phase!=='FINISHED').length,2)
  const views={fixtures:'.forecast-triplet',data:'.shot-pitch',replay:'.replay-controls',picks:'.pick-row',model:'.doc-timeline'}
  async function capture(name) {
    await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))})
    const image = await page.screenshot({path:path.join(out,`${name}.png`),animations:'disabled',caret:'hide'})
    hashes[name]=createHash('sha256').update(image).digest('hex')
  }
  for (const [width,height] of [[1366,768],[1440,900],[1920,1080],[390,844]]) {
    await page.setViewportSize({width,height})
    for (const [route,selector] of Object.entries(views)) {
      await page.goto(`${origin}/#${route}/2053392`)
      await page.locator(selector).first().waitFor()
      await page.mouse.move(0,0)
      await capture(`${width}-${route}`)
      if(route==='picks') {
        for(const [button,dialog] of [['.workspace-wallet','.wallet-dialog'],['.pick-row','.result-dialog']]){
          await page.locator(button).first().click()
          await page.locator(dialog).waitFor()
          await page.mouse.move(0,0)
          await capture(`${width}-${dialog.slice(1)}`)
          await page.keyboard.press('Escape')
          await page.locator(dialog).waitFor({state:'hidden'})
        }
      }
      if(route==='data') {
        await page.locator('#data-tab-season').click()
        await page.locator('.season-option').first().waitFor()
        await page.waitForTimeout(250)
        await page.mouse.move(0,0)
        await capture(`${width}-season`)
      }
    }
  }
  assert.deepEqual(errors,[])
  await writeFile(path.join(out,'hashes.json'),JSON.stringify(hashes,null,2)+'\n')
  console.log(`Captured ${Object.keys(hashes).length-1} UI states and hashed the catalog.`)
} finally {
  await browser?.close()
  command.stdin.end('Q\n')
  assert.equal(await closed,0,stdout+stderr)
}
