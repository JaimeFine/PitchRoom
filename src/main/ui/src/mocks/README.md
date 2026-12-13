# PitchRoom 样例数据与服务说明

本地样例由项目已有真实数据转换而来，用于后端交接前的前端开发。页面统一通过 src/services/index.ts 读取数据，不直接导入JSON。返回格式为 `{ meta, data }`：meta包含数据源、来源文件和统计限制，data为业务数据。

## 可用范围

| 数据文件 | 内容 | 可用交互 |
| --- | --- | --- |
| market.json | 比赛2277873的3423条赔率快照、比分观测、小时离散度 | 单场复盘、公司筛选、赛前和赛中切换 |
| ratings.json | 2014至2022年的18691行评级，保留完整行而非只存Top10 | 切换赛季、联赛ID筛选、Top数量 |
| calibration.json | 全局8个分箱 | 样本数开关；没有按联赛数据 |
| team-stats.json | API-Football 81场比赛、162行球队统计 | 独立比赛选择与双方指标对比 |
| events.json | StatsBomb世界杯5场、116条非点球大战射门及逐队累计xG | 选择比赛、进球过滤、球队着色、累积曲线 |
| leagues.json | 108个联赛的盘口汇总 | 联赛分布 |
| laliga.json | 西甲380场列表、265名球员样例和20队赛季统计；另有未绑定的29次射门和87条传球关系 | 赛季统计；未绑定单场样例不能用于任意比赛详情 |
| quality.json | 有来源与单位的历史规模卡片 | 仅数据规模；漏斗尚不可用 |
| manifest.json | 来源行数、SHA256、文档依据与生成文件大小 | 核对数据版本和重新生成 |

报告中的完整原始库规模不等于浏览器当前可查询的数据规模。西甲球员样例265人也不等于完整球员库人数。

## 服务用法

```ts
import { dataService, DataServiceError } from '@/services'

const { meta, data } = await dataService.market.getReview('2277873')
// data.match、data.snapshots、data.scoreObservations、data.hourlyDispersion

const seasons = await dataService.analytics.listSeasons()
const ratings = await dataService.analytics.getTeamRatings('2022', { limit: 10 })
const calibration = await dataService.analytics.getCalibration()
const statsMatches = await dataService.teamStats.listMatches()
const stats = await dataService.teamStats.getMatchStats('867990')
const eventMatches = await dataService.events.listMatches()
const events = await dataService.events.getMatchEvents(eventMatches.data[0]!.id)
const quality = await dataService.quality.getSummary()
```

扩展入口为 analytics.getLeagueDistribution、laliga.listMatches、laliga.getSeasonData和laliga.getUnboundExample。榜单默认取10条，也可按leagueId过滤；当前没有对应联赛名称字典接口，不推测ID对应名称。未知联赛过滤得到空数组，未知赛季与比赛返回NOT_FOUND。

请求支持最后一个参数 `{ signal: controller.signal }`，在加载前后检查取消。每次返回独立副本，页面加工不会修改后续请求的数据。页面后续仍需要在切换选择器时取消旧请求或核对请求序号。

业务错误用 DataServiceError 表达：NOT_FOUND、UNSUPPORTED_FILTER、INVALID_ARGUMENT、API_NOT_CONFIGURED。取消为标准AbortError。示例中调用不存在的比赛会报错，不会退回另一场比赛。

## 转换和统计规则

- 空字符串与NULL转为null，0保留为0；非法数值或必需字段缺失时生成失败。
- 不转换源数据时间的时区，保留标准年月日时分秒字符串；按时间排序并保留原行顺序。
- score空值判定赛前，有值判定赛中；与lead_minutes的分歧计入diagnostics.phaseTimeDisagreements。
- 比分初始状态不作为进球。比分观测按时间合并，标记conflict、rollback、jump；change也是快照观测变化，不能作为精确事件时间。
- 小时离散度对该小时所有有效水位计算样本标准差，至少3条；包含时间波动，不解释为同步的跨公司分歧。
- 射门排除period=5；球场120×80，分钟不额外加45；同一分钟按文件顺序排列。逐队累计xG从0开始，缺失xG另计，不伪造为0。
- 技术统计百分数字段保持54、82等原值；胜率字段保持0到1比例，展示时再格式化。
- 校准图展示上盘概率与上盘打出率。全局样例不提供联赛过滤，走水是否纳入分母需与后端确认。
- 质量卡片引用交付材料，保留单位；不将快照条数与比赛场数混画为清洗通过率。

## 后端接入

当前VITE_DATA_MODE=mock时懒加载对应JSON；api模式返回明确错误，不发送不存在的API请求。后端交接后，在services中添加响应适配并保持业务方法及返回类型稳定。无需让图表了解后端字段命名或响应包装。

生成命令读取本项目上级资源，因此重新生成需保留demo及相关文档。仅运行前端时无需原始TSV或MySQL。

StatsBomb 数据来自 [StatsBomb open-data](https://github.com/statsbomb/open-data)。事件页面接入时需要保留署名并遵守原数据许可；世界杯与西甲数据选择独立于市场数据。
