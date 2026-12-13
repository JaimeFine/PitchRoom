// 纯转换工具，同时供生成脚本与数据边界测试使用。
export function parseTsv(text) {
  const rows = []
  let row = [], cell = '', quoted = false
  const input = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (c === '"') {
      if (quoted && input[i + 1] === '"') { cell += '"'; i++ }
      else if (quoted || cell === '') quoted = !quoted
      else cell += c
    } else if (!quoted && (c === '\t' || c === '\n' || c === '\r')) {
      row.push(cell); cell = ''
      if (c !== '\t') {
        if (row.some(v => v !== '')) rows.push(row)
        row = []
        if (c === '\r' && input[i + 1] === '\n') i++
      }
    } else cell += c
  }
  if (quoted) throw new Error('TSV 引号未闭合')
  if (cell !== '' || row.length) {
    row.push(cell)
    if (row.some(v => v !== '')) rows.push(row)
  }
  const headers = rows.shift()
  if (!headers || new Set(headers).size !== headers.length) throw new Error('TSV 表头为空或重复')
  return rows.map((values, index) => {
    if (values.length !== headers.length) throw new Error(`TSV 第${index + 2}行列数不一致`)
    return Object.fromEntries(headers.map((header, i) => [header, values[i]]))
  })
}

export function nullableText(value) {
  if (value === undefined) throw new Error('缺少必需字段')
  const text = value.trim()
  return text === '' || text === 'NULL' ? null : text
}

export function number(value) {
  const text = nullableText(value)
  if (text === null) return null
  const result = Number(text)
  if (!Number.isFinite(result)) throw new Error(`无效数值：${text}`)
  return result
}

export function requiredNumber(value) {
  const result = number(value)
  if (result === null) throw new Error('必需数值为空')
  return result
}

export function requiredText(value) {
  const result = nullableText(value)
  if (result === null) throw new Error('必需文本为空')
  return result
}

export function flag(value) {
  const result = requiredNumber(value)
  if (result !== 0 && result !== 1) throw new Error(`无效布尔值：${value}`)
  return result === 1
}

// 仅校验并保留源时间，不进行时区推断或转换。
export function sourceTime(value) {
  const time = requiredText(value)
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(time)
  if (!match) throw new Error(`无效时间格式：${time}`)
  const [y, m, d, h, min, s] = match.slice(1).map(Number)
  const date = new Date(Date.UTC(y, m - 1, d, h, min, s))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || h > 23 || min > 59 || s > 59) {
    throw new Error(`无效时间：${time}`)
  }
  return time
}

export function score(value) {
  const result = nullableText(value)
  if (result === null) return null
  if (!/^\d+-\d+$/.test(result)) throw new Error(`无效比分：${result}`)
  const [home, away] = result.split('-').map(Number)
  return { label: result, home, away, total: home + away }
}

export function cumulativeXg(shots) {
  const series = []
  for (const team of [...new Set(shots.map(s => s.team))]) {
    let total = 0
    const points = [{ minute: 0, period: 1, xg: 0, eventOrder: -1 }]
    const sorted = shots.filter(s => s.team === team && s.period !== 5)
      .toSorted((a, b) => a.period - b.period || a.minute - b.minute || a.eventOrder - b.eventOrder)
    for (const shot of sorted) {
      // 未知xG不当作0累加，同时让图表知道累计值不完整。
      if (shot.xg === null) continue
      total += shot.xg
      points.push({ minute: shot.minute, period: shot.period, xg: Number(total.toFixed(6)), eventOrder: shot.eventOrder })
    }
    series.push({ team, points, missingXgCount: sorted.filter(s => s.xg === null).length })
  }
  return series
}

export function scoreObservations(snapshots) {
  const byTime = new Map()
  for (const snapshot of snapshots) {
    if (!snapshot.score) continue
    if (!byTime.has(snapshot.time)) byTime.set(snapshot.time, new Map())
    byTime.get(snapshot.time).set(snapshot.score.label, snapshot.score)
  }
  const observations = []
  let previous = null
  for (const [time, scores] of [...byTime].sort(([a], [b]) => a.localeCompare(b))) {
    const values = [...scores.values()]
    if (values.length > 1) {
      observations.push({ time, scores: values, kind: 'conflict' })
      continue
    }
    const current = values[0]
    if (previous?.label === current.label) continue
    const kind = !previous ? 'initial'
      : current.home < previous.home || current.away < previous.away ? 'rollback'
      : current.total - previous.total > 1 ? 'jump' : 'change'
    observations.push({ time, scores: values, kind })
    previous = current
  }
  return observations
}

export function hourlyDispersion(snapshots) {
  const buckets = new Map()
  for (const snapshot of snapshots) {
    if (snapshot.homeOdds === null) continue
    const key = snapshot.time.slice(0, 13) + ':00:00'
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(snapshot.homeOdds)
  }
  return [...buckets].sort(([a], [b]) => a.localeCompare(b)).filter(([, values]) => values.length >= 3)
    .map(([time, values]) => {
      const mean = values.reduce((a, b) => a + b, 0) / values.length
      const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1)
      return { time, standardDeviation: Number(Math.sqrt(variance).toFixed(6)), sampleCount: values.length }
    })
}
