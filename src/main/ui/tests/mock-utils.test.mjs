import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTsv, number, flag, sourceTime, score, cumulativeXg, scoreObservations, hourlyDispersion } from '../scripts/mock-utils.mjs'

test('TSV兼容BOM、CRLF、引号内制表符、换行与转义引号，保留行末空值', () => {
  assert.deepEqual(parseTsv('\uFEFFa\tb\tc\r\n1\t"x\ty\n""z"""\t\r\n'), [{ a: '1', b: 'x\ty\n"z"', c: '' }])
  assert.throws(() => parseTsv('a\tb\n1'), /列数/)
  assert.throws(() => parseTsv('a\n"x'), /引号/)
})
test('不把缺失值转成0，拒绝非法数值、日期、布尔与比分', () => {
  assert.equal(number(''), null)
  assert.equal(number('NULL'), null)
  assert.equal(number('0'), 0)
  assert.throws(() => number('oops'))
  assert.throws(() => number(undefined))
  assert.throws(() => flag('2'))
  assert.throws(() => sourceTime('2022-02-30 01:00:00'))
  assert.throws(() => sourceTime('2022-01-01 25:00:00'))
  assert.equal(sourceTime('2022-01-01 03:00:00'), '2022-01-01 03:00:00')
  assert.equal(score(''), null)
  assert.throws(() => score('1:0'))
})
test('xG按球队、半场、分钟与文件顺序累加，排除点球大战', () => {
  const shots = [
    { team: 'A', period: 2, minute: 46, eventOrder: 2, xg: 0.2 },
    { team: 'A', period: 1, minute: 20, eventOrder: 0, xg: 0.1 },
    { team: 'A', period: 5, minute: 120, eventOrder: 4, xg: 0.8 },
    { team: 'A', period: 2, minute: 46, eventOrder: 3, xg: null },
    { team: 'B', period: 1, minute: 21, eventOrder: 1, xg: 0.4 },
  ]
  const result = cumulativeXg(shots)
  assert.deepEqual(result[0].points.map(p => [p.minute, p.xg]), [[0, 0], [20, 0.1], [46, 0.3]])
  assert.equal(result[0].missingXgCount, 1)
  assert.equal(result[1].points.at(-1).xg, 0.4)
})
test('比分初始0比0不是进球，同一时刻冲突不伪造唯一比分', () => {
  const values = [
    ['01', '0-0'], ['01', '0-0'], ['02', '1-0'], ['03', '1-0'], ['03', '1-1'], ['04', '0-0'], ['05', '2-0'],
  ].map(([time, value]) => ({ time, score: score(value) }))
  assert.deepEqual(scoreObservations(values).map(o => o.kind), ['initial', 'change', 'conflict', 'rollback', 'jump'])
})
test('小时离散度使用样本标准差，样本不足不输出', () => {
  const snapshots = [1, 2, 3, null].map(homeOdds => ({ time: '2022-01-01 01:00:00', homeOdds }))
  assert.deepEqual(hourlyDispersion(snapshots), [{ time: '2022-01-01 01:00:00', standardDeviation: 1, sampleCount: 3 }])
  assert.deepEqual(hourlyDispersion(snapshots.slice(0, 2)), [])
})
