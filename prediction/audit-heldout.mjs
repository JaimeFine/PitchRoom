import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Independent, descriptive audit of the frozen forecast CSV. No fitting or changes to artifacts.
const classes = ['HOME', 'DRAW', 'AWAY']
const models = ['candidate', 'baseline']
function parse(line) {
  const fields = []
  let quoted = false, cell = ''
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"' && quoted && line[i + 1] === '"') { cell += '"'; i++ }
    else if (c === '"') quoted = !quoted
    else if (c === ',' && !quoted) { fields.push(cell); cell = '' }
    else cell += c
  }
  assert.equal(quoted, false, 'unexpected multiline CSV field')
  fields.push(cell)
  return fields
}
const [header, ...lines] = readFileSync(new URL('./artifacts/test-predictions.csv', import.meta.url), 'utf8').trim().split(/\r?\n/)
const columns = parse(header)
const rows = lines.map(line => {
  const values = parse(line)
  assert.equal(values.length, columns.length)
  const row = Object.fromEntries(columns.map((key, i) => [key, values[i]]))
  const h = Number(row.home_score), a = Number(row.away_score)
  assert.equal(row.outcome, h > a ? 'HOME' : h < a ? 'AWAY' : 'DRAW')
  for (const model of models) {
    const probabilities = classes.map(c => Number(row[`${model}_${c.toLowerCase()}`]))
    assert.ok(probabilities.every(p => p > 0 && p < 1))
    assert.ok(Math.abs(probabilities.reduce((sum, p) => sum + p, 0) - 1) < 1e-8)
    assert.equal(row[`${model}_pick`], classes[probabilities.indexOf(Math.max(...probabilities))])
  }
  return row
})
assert.equal(new Set(rows.map(row => row.game_id)).size, rows.length)
const mean = xs => xs.reduce((sum, x) => sum + x, 0) / xs.length
const summary = Object.fromEntries(models.map(model => [model, {
  logLoss: mean(rows.map(r => -Math.log(Number(r[`${model}_${r.outcome.toLowerCase()}`])))),
  accuracy: mean(rows.map(r => Number(r.outcome === r[`${model}_pick`]))),
  classes: Object.fromEntries(classes.map(c => {
    const observations = rows.map(row => ({ p: Number(row[`${model}_${c.toLowerCase()}`]), y: Number(row.outcome === c) }))
    return [c, { observed: mean(observations.map(r => r.y)), meanForecast: mean(observations.map(r => r.p)),
      classBrier: mean(observations.map(r => (r.p - r.y) ** 2)), argmaxPicks: rows.filter(r => r[`${model}_pick`] === c).length }]
  })),
}]))
const forecast = JSON.parse(readFileSync(new URL('./artifacts/replay-forecast.json', import.meta.url), 'utf8'))
const first = rows.slice().sort((a, b) => a.match_date.localeCompare(b.match_date) || Number(a.game_id) - Number(b.game_id))[0]
assert.equal(first.game_id, forecast.sourceMatchId)
assert.equal(first.match_date, forecast.originalMatchDate)
assert.ok(forecast.featureCutoffDate < first.match_date)
const matching = models.filter(model => classes.every(c => Math.abs(Number(first[`${model}_${c.toLowerCase()}`]) - forecast.probabilities[c]) < 1e-8))
assert.equal(matching.length, 1)
console.log(JSON.stringify({ rows: rows.length, firstMatchId: first.game_id, exportedModel: matching[0], summary }, null, 2))
