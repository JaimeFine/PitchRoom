export type PageKind = 'review' | 'analytics' | 'teams' | 'events' | 'quality'
export interface ChartSlot { code: string; title: string; description: string; note: string; wide?: boolean; message?: string }
export interface WorkspacePageConfig { title: string; section: string; description: string; source: string; filterLabel: string; filterAria: string; scope: string; charts: ChartSlot[] }
export const pageConfigs: Record<PageKind, WorkspacePageConfig> = {
  review: {
    title: '市场复盘', section: 'MATCH REVIEW', description: '沿着时间轴，观察市场判断与比赛进程的变化。', source: 'A层 · 市场数据', filterLabel: '选择比赛', filterAria: '选择市场比赛',
    scope: '当前提供1场完整赔率详情。技术统计与射门事件在各自页面独立选择比赛。',
    charts: [
      { code: 'G23', title: '赛中进程', description: '水位与比分变化，共用一条时间轴。', note: '比分变化为快照首次观测，不代表精确进球时间。', wide: true },
      { code: 'G01', title: '赛前赔率走势', description: '比较不同公司在开赛前的主队水位。', note: '水位不是主胜概率；显示与提示保留源时间文字。', wide: true },
      { code: 'G09', title: '小时内水位离散度', description: '观察所选公司及阶段每小时水位记录的波动。', note: '包含时间波动，不等同于同步的跨公司分歧。', wide: true },
    ],
  },
  analytics: {
    title: '市场分析', section: 'MARKET ANALYTICS', description: '把单场观察放进更长的赛季，理解球队评级与市场概率。', source: 'A层 · 市场数据', filterLabel: '分析赛季', filterAria: '选择分析赛季',
    scope: '球队榜单随赛季更新。校准数据仅有全局分箱，不受赛季筛选影响。',
    charts: [
      { code: 'G12', title: '球队市场评级', description: '按赛季查看市场实力评分 Top 10。', note: '只做手动切换，不自动播放；评分沿用交付数据。', wide: true },
      { code: 'G16', title: '市场概率校准', description: '比较隐含上盘概率与实际上盘打出率。', note: '当前仅有全局分箱，不开放联赛筛选；走水口径待确认。', wide: true },
    ],
  },
  teams: {
    title: '技术统计', section: 'TEAM COMPARISON', description: '从射门、控球与传球出发，比较两队的比赛表现。', source: 'B层 · API-Football', filterLabel: '选择技术统计比赛', filterAria: '选择技术统计比赛',
    scope: '81场真实样例使用独立的API-Football比赛编号，不自动关联市场数据。',
    charts: [{ code: 'G04', title: '双方技术统计', description: '雷达与分组柱状图的共用对比区域。', note: '缺失指标显示暂无；百分数字段直接按原值展示。', wide: true }],
  },
  events: {
    title: '事件分析', section: 'MATCH EVENTS', description: '把射门放回球场位置，观察机会质量与进攻过程。', source: 'C层 · StatsBomb', filterLabel: '选择事件比赛', filterAria: '选择射门事件比赛',
    scope: '世界杯样例独立展示。西甲全赛季分析将在扩展阶段加入。',
    charts: [
      { code: 'G06', title: '射门位置', description: '位置、结果与xG，一起呈现每次机会。', note: '球场坐标120×80；已排除点球大战。', wide: true },
      { code: 'G07', title: '累计期望进球', description: '按比赛时间累计两队每次射门的xG。', note: '分钟沿用事件时间，不额外加45；同一分钟保留文件顺序。', wide: true },
    ],
  },
  quality: {
    title: '数据质量', section: 'DATA QUALITY', description: '了解数据从哪里来、覆盖多少，以及每个数字的含义。', source: '交付报告与样例范围', filterLabel: '', filterAria: '',
    scope: '快照条数与比赛场数采用不同单位，不据此计算清洗通过率。',
    charts: [{ code: 'G19', title: '清洗阶段统计', description: '在统一单位和可核对的阶段统计就绪后，展示数据清洗流程。', note: '不混用快照与比赛数量，也不使用未经核对的阶段数值。', message: '阶段统计待核对，暂不展示漏斗', wide: true }],
  },
}
