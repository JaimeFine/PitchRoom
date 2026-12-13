import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { parseTsv, number, requiredNumber, requiredText, nullableText, flag, sourceTime, score,
  scoreObservations, hourlyDispersion, cumulativeXg } from './mock-utils.mjs'

const root = new URL('../', import.meta.url)
const handoffPath = process.env.MATCHROOM_HANDOFF_DIR
if (!handoffPath) {
  console.error('Set MATCHROOM_HANDOFF_DIR to the original data delivery folder (containing demo/, docs/, and README.md). The generated JSON is already included for normal use.')
  process.exit(1)
}
const handoff = pathToFileURL(resolve(handoffPath) + sep)
const demo = new URL('demo/', handoff)
const output = new URL('src/mocks/data/', root)
const check = process.argv.includes('--check')
const inputs = []
const outputs = []
if (!check) mkdirSync(output, { recursive: true })

function read(name) {
  const bytes = readFileSync(new URL(name, demo))
  const rows = parseTsv(bytes.toString('utf8'))
  inputs.push({ file: `demo/${name}`, rows: rows.length, sha256: createHash('sha256').update(bytes).digest('hex') })
  return rows
}
function meta(source, sourceFiles, notes = []) {
  return { source, sourceFiles: sourceFiles.map(f => `demo/${f}`), notes }
}
function save(name, content) {
  const serialized = JSON.stringify(content) + '\n'
  const path = new URL(name, output)
  if (check) {
    if (readFileSync(path, 'utf8') !== serialized) throw new Error(`生成数据与来源不一致：${name}；请运行 pnpm mocks:generate`)
  } else writeFileSync(path, serialized, 'utf8')
  outputs.push({ file: `src/mocks/data/${name}`, bytes: Buffer.byteLength(serialized) })
}

const snapshots = read('match_2277873.tsv').map((r, eventOrder) => ({
  matchId: '2277873', eventOrder, time: sourceTime(r.snapshot_time),
  bookmakerCode: requiredText(r.bookmaker_code), bookmakerName: requiredText(r.bookmaker_name),
  homeOdds: number(r.odd_home), awayOdds: number(r.odd_guest), handicapGrade: number(r.handicap_grade),
  leadMinutes: number(r.lead_minutes), score: score(r.score), phase: nullableText(r.score) === null ? 'pre' : 'live',
})).sort((a, b) => a.time.localeCompare(b.time) || a.eventOrder - b.eventOrder)
const market = {
  meta: meta('market', ['match_2277873.tsv'], [
    '仅比赛2277873具有本套轻量赔率样例；源时间时区待后端确认。',
    '比分为快照观测，不代表精确进球时刻；冲突、回退和跳跃另行标记。',
    '小时内水位离散度包含时间波动，不等同于同一时刻跨公司分歧。',
  ]),
  matches: [{ id: '2277873', source: 'market', label: '巴塞罗那 vs 国际米兰 · 欧冠 2022-10-13', hasDetails: true }],
  snapshots, scoreObservations: scoreObservations(snapshots), hourlyDispersion: hourlyDispersion(snapshots),
  diagnostics: {
    phaseTimeDisagreements: snapshots.filter(s => s.leadMinutes !== null && ((s.phase === 'pre' && s.leadMinutes <= 0) || (s.phase === 'live' && s.leadMinutes > 0))).length,
  },
}
save('market.json', market)

const ratings = read('g12_team_rating.tsv').map(r => ({
  season: requiredText(r.season), teamName: requiredText(r.team_name_cn), leagueId: requiredText(r.league_id),
  matches: requiredNumber(r.matches), rating: number(r.market_rating), winRate: number(r.win_rate), handicapWinRate: number(r.ah_win_rate),
}))
save('ratings.json', { meta: meta('market', ['g12_team_rating.tsv']), seasons: [...new Set(ratings.map(r => r.season))].sort(), rows: ratings })

save('calibration.json', {
  meta: meta('market', ['g16_calib.tsv'], ['仅全局8个分箱，不支持按联赛筛选。', '实际上盘打出率口径包含走水样本，待后端交接确认。']),
  leagueFilterAvailable: false,
  bins: read('g16_calib.tsv').map(r => ({ bin: requiredText(r.bin), sampleCount: requiredNumber(r.n), predictedProbability: number(r.avg_prob), actualRate: number(r.actual_rate) })),
})

const statFields = ['total_shots', 'shots_on_goal', 'possession_pct', 'passes_pct', 'corner_kicks', 'fouls', 'offsides', 'total_passes']
const statNames = ['shots', 'shotsOnGoal', 'possessionPercent', 'passPercent', 'corners', 'fouls', 'offsides', 'passes']
const statRows = read('g04_radar.tsv').map(r => ({
  fixtureId: requiredText(r.fixture_id), leagueName: requiredText(r.league_cn), teamName: requiredText(r.team_en),
  isHome: flag(r.is_home), goals: number(r.goals),
  metrics: Object.fromEntries(statFields.map((field, i) => [statNames[i], number(r[field])])),
}))
const fixtures = [...new Set(statRows.map(r => r.fixtureId))].map(id => {
  const teams = statRows.filter(r => r.fixtureId === id).sort((a, b) => Number(b.isHome) - Number(a.isHome))
  if (teams.length !== 2 || teams.filter(t => t.isHome).length !== 1) throw new Error(`技术统计比赛${id}主客队不完整`)
  return { id, source: 'api-football', label: `${teams[0].teamName} vs ${teams[1].teamName}`, leagueName: teams[0].leagueName, hasDetails: true }
})
save('team-stats.json', { meta: meta('api-football', ['g04_radar.tsv'], ['比赛编号属于API-Football，不与市场比赛ID自动关联。', '比例指标以百分数存储；缺失值保留null。']), matches: fixtures, rows: statRows })

const shots = read('g06_shots.tsv').map((r, eventOrder) => ({
  matchId: requiredText(r.match_id), matchLabel: requiredText(r.match_label), team: requiredText(r.team), player: requiredText(r.player),
  eventOrder, minute: requiredNumber(r.minute), period: requiredNumber(r.period), x: number(r.x), y: number(r.y), xg: number(r.xg),
  outcome: requiredText(r.outcome), isGoal: flag(r.is_goal),
})).filter(s => s.period !== 5)
for (const shot of shots) {
  if ((shot.x !== null && (shot.x < 0 || shot.x > 120)) || (shot.y !== null && (shot.y < 0 || shot.y > 80)) || (shot.xg !== null && (shot.xg < 0 || shot.xg > 1))) throw new Error(`射门坐标或xG越界：${shot.matchId}`)
}
const shotMatches = [...new Set(shots.map(s => s.matchId))].map(id => ({ id, source: 'statsbomb-world-cup', label: shots.find(s => s.matchId === id).matchLabel, hasDetails: true }))
save('events.json', {
  meta: meta('statsbomb-world-cup', ['g06_shots.tsv'], ['数据来源：StatsBomb open-data。', '球场坐标120×80；已排除点球大战；分钟无需额外加45。', '同一分钟内保留文件顺序；轻量样例没有秒级时间。']),
  matches: shotMatches, shots,
  timelines: shotMatches.map(m => ({ matchId: m.id, series: cumulativeXg(shots.filter(s => s.matchId === m.id)) })),
})

save('leagues.json', {
  meta: meta('market', ['g12b_league_dist.tsv']),
  rows: read('g12b_league_dist.tsv').map(r => ({ leagueName: requiredText(r.league_name), games: requiredNumber(r.games), meanHandicap: number(r.avg_grade), handicapDeviation: number(r.sd_grade), averageSnapshots: number(r.avg_snap) })),
})

save('laliga.json', {
  meta: meta('statsbomb-laliga', ['g29_match_list.tsv', 'g25_player_scatter.tsv', 'g26_team_season.tsv', 'g28_shots_ll.tsv', 'g27_pass_network.tsv'], [
    '数据来源：StatsBomb open-data，西甲2015/16赛季。',
    '380场列表不等于380场详情。单场射门和传球样例没有match_id，在核对前保持未绑定，不提供任意比赛详情接口。',
  ]),
  matches: read('g29_match_list.tsv').map(r => ({ id: requiredText(r.match_id), source: 'statsbomb-laliga', label: `${r.home_team} ${r.home_score}-${r.away_score} ${r.away_team}`, date: requiredText(r.match_date), home: requiredText(r.home_team), away: requiredText(r.away_team), homeScore: number(r.home_score), awayScore: number(r.away_score), hasDetails: false })),
  players: read('g25_player_scatter.tsv').map(r => ({ player: requiredText(r.player), team: requiredText(r.team), goals: number(r.Goal), xg: number(r.xg), shots: number(r.Shot), xgPerShot: number(r.xg_per_shot), completedPasses: number(r.pass_completed), events: number(r.events) })),
  teams: read('g26_team_season.tsv').map(r => ({ team: requiredText(r.team), matches: requiredNumber(r.matches), goals: number(r.Goal), xg: number(r.xg), shots: number(r.Shot), passes: number(r.Pass), completedPasses: number(r.pass_completed), passPercent: number(r.pass_pct), carries: number(r.Carry), pressures: number(r.Pressure), interceptions: number(r.Interception), foulsCommitted: number(r.foul_committed), ballRecoveries: number(r.ball_recovery) })),
  unboundExample: {
    matchId: null,
    shots: read('g28_shots_ll.tsv').map((r, eventOrder) => ({ team: requiredText(r.team), player: requiredText(r.player), minute: requiredNumber(r.minute), x: number(r.loc_x), y: number(r.loc_y), xg: number(r.shot_xg), outcome: requiredText(r.shot_outcome), isGoal: flag(r.is_goal), eventOrder })),
    passes: read('g27_pass_network.tsv').map(r => ({ fromPlayer: requiredText(r.from_player), toPlayer: requiredText(r.to_player), passes: requiredNumber(r.passes) })),
  },
})

// 清洗规模与当前浏览器样例是不同概念，保留依据与单位，不生成假漏斗。
const qualityReport = readFileSync(new URL('docs/04-数据质量报告.md', handoff), 'utf8')
const readme = readFileSync(new URL('README.md', handoff), 'utf8')
const qualityCards = [
  { label: '原始赔率快照', value: 465065314, unit: '条快照', sourceFile: 'docs/04-数据质量报告.md', verifiedText: '465,065,314' },
  { label: '有赛果比赛', value: 1276674, unit: '场比赛', sourceFile: 'docs/04-数据质量报告.md', verifiedText: '1,276,674' },
  { label: '分析范围比赛', value: 440024, unit: '场比赛', sourceFile: 'README.md', verifiedText: '440,024' },
]
for (const card of qualityCards) {
  const source = card.sourceFile === 'README.md' ? readme : qualityReport
  if (!source.includes(card.verifiedText)) throw new Error(`规模来源已变化，请重新核对：${card.label}`)
}
save('quality.json', { meta: { source: 'market', sourceFiles: ['docs/04-数据质量报告.md', 'README.md'], notes: ['以下为交付材料中的历史规模，不是当前前端已加载的数据量。', '尚无同单位且可核对的完整阶段统计，清洗漏斗不可用。'] }, cards: qualityCards.map(({ verifiedText, ...card }) => card), funnelAvailable: false, funnel: [] })

const references = [
  { file: 'docs/04-数据质量报告.md', sha256: createHash('sha256').update(qualityReport).digest('hex') },
  { file: 'README.md', sha256: createHash('sha256').update(readme).digest('hex') },
]
save('manifest.json', { schemaVersion: 1, inputs, references, outputs: [...outputs], note: '由 pnpm mocks:generate 生成；无随机值或生成时刻，重复运行内容一致。' })
console.log(`${check ? '已核对' : '已生成'} ${outputs.length} 个JSON，${inputs.length} 个TSV来源。目录：${fileURLToPath(output)}`)
