import type { DataFiles } from '../types/data'

// 按业务懒加载，不让比赛详情页提前加载全部赛季数据。
const loaders = {
  market: async () => (await import('./data/market.json')).default,
  ratings: async () => (await import('./data/ratings.json')).default,
  calibration: async () => (await import('./data/calibration.json')).default,
  teamStats: async () => (await import('./data/team-stats.json')).default,
  events: async () => (await import('./data/events.json')).default,
  leagues: async () => (await import('./data/leagues.json')).default,
  laliga: async () => (await import('./data/laliga.json')).default,
  quality: async () => (await import('./data/quality.json')).default,
}

export async function loadMock<K extends keyof DataFiles>(name: K): Promise<DataFiles[K]> {
  // 生成脚本校验来源；JSON模块的字符串字段在TS中会被拓宽为string。
  return await loaders[name]() as DataFiles[K]
}
