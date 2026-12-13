# PitchRoom 服务运行与架构

PitchRoom 是一个 Spring Boot 应用。Vue 是应用内的客户端源码，位于 `src/main/ui/`；构建产物进入 Spring Boot 的静态资源目录并与 `/api` 同源。默认课堂入口为 `demo.ps1`，步骤见[根目录 README](../README.md)。`demo.ps1 -DevUi` 仅用于需要 Vite 热更新的开发场景。

## 可执行 JAR 与外部 PostgreSQL

1. 安装 JDK 17+、Maven、Node.js 和 pnpm。先执行 `pnpm --dir src/main/ui install --frozen-lockfile`，再执行 `pwsh -NoProfile -File ./scripts/build-app.ps1`。脚本先清理 Maven 输出，再构建 UI，最后把 `target/ui-dist/` 打包到 JAR 的 `static/`。
2. 创建 UTF-8 PostgreSQL 数据库。部署时先用具备 DDL 权限的账号应用 [V001 数据库基线](../src/main/resources/db/migration/V001__initial_schema.sql)，例如 `psql -v ON_ERROR_STOP=1 -d matchroom -f src/main/resources/db/migration/V001__initial_schema.sql`。应用使用独立、仅具备运行所需读写权限的账号。当前未集成自动版本迁移引擎；`MATCHROOM_DB_INIT_MODE=always` 仅用于一次性本地库，默认 `never`。演示种子 SQL 与基线分开。
3. 按 [`.env.example`](../.env.example) 注入进程环境（不会自动读 `.env` 文件）。从项目根目录运行：

```powershell
$env:MATCHROOM_DB_URL = 'jdbc:postgresql://127.0.0.1:5432/matchroom'
$env:MATCHROOM_DB_USER = 'matchroom'
# 通过本机环境设置 MATCHROOM_DB_PASSWORD；不要提交真实密码。
$catalog = (Resolve-Path './prediction/artifacts/simulation-catalog.json').Path
$samples = (Resolve-Path './src/main/ui/src/mocks/data').Path
java -jar target/matchroom-backend-0.1.0.jar "--matchroom.matchday-catalog=$catalog" "--matchroom.curated-samples=$samples"
```

网站默认只监听 `127.0.0.1:8080`。冻结预测档案是服务端输入，不能放入 `public/` 或 `static/`。课堂积分和会话不是真实账户，不应直接开放到公网。

### 可选的旧版分析导入

主界面不要求执行这个步骤。若要用数据库支持旧版 `/api/matches` 和完整 StatsBomb 复盘，先建库，再设置 `MATCHROOM_DATA_DIR`（UI 中的 `src/mocks/data`）、可选的 `MATCHROOM_EVENTS_DIR` 和 `MATCHROOM_LALIGA_EVENTS`。运行 `java -jar target/matchroom-backend-0.1.0.jar --spring.profiles.active=import --spring.main.web-application-type=none`。导入结束后启动正常服务，不要继续带 `import` 配置。

## 数据范围

- 图表现有接口使用交付数据生成的 JSON 文件，写入 PostgreSQL 后查询。市场时序覆盖导出样例中的 1 场比赛，其余页面分别使用市场聚合、81 场技术统计和 5 场世界杯射门样例。历史规模数字来自交付报告。
- 清洗后的 TSV 更新时，在前端目录运行 `pnpm mocks:generate`，然后重新执行后端导入。生成脚本读取 `MATCHROOM_HANDOFF_DIR` 所指交付包内的 TSV 与来源文档（原始 TSV 未随本项目附带）。
- StatsBomb 复盘另从清洗包随附的原始事件文件导入进球、射门、换人和牌事件。启用全赛季导入后可按 StatsBomb 编号查询 380 场西甲的复盘。导入按场次使用事务；重复导入替换本场事件，竞猜记录保留。
- 市场、API-Football 和 StatsBomb 的编号各自独立。前端原有西甲未绑定的示例保持独立，用 StatsBomb 比赛编号访问新复盘接口。
- 换人对比以换人球员所在球队为准，前后各最多 600 秒，区间截断在同一半场或加时阶段；同秒事件按来源事件顺序划入前后。点球大战不进入射门统计。

## 常用接口

| 请求 | 用途 |
| --- | --- |
| `GET /api/matches/2277873/review` | 市场比赛的赔率快照与比分观测 |
| `GET /api/analytics/team-rating?season=2022&limit=10` | 球队市场评级 |
| `GET /api/team-stats/867990` | 两队技术统计 |
| `GET /api/events/3857255` | 现有世界杯页面的射门及累计 xG |
| `GET /api/football/matches/3857255/review` | 比分、射门和关键事件 |
| `GET /api/football/matches/{id}/substitutions/{eventIndex}` | 某次换人的前后对比；编号取自复盘时间线的 `eventOrder` |
| `GET /api/predictions/fixtures` | 可用于竞猜的独立赛程及状态 |
| `GET /api/matches/{id}/prediction` | 当前会话的竞猜、状态和核对结果 |
| `PUT /api/matches/{id}/prediction` | 提交 JSON，例如 `{"pick":"HOME"}`，同一会话开球前可修改 |

## 竞猜和联调

现有 Vue 演示版的五个业务页面已经接入数据服务。竞猜和完整复盘接口可独立调用，其新页面或交互可在现有 Vue 上继续实现。

竞猜按浏览器会话区分参与者。同一会话和比赛只留一条记录；后端在数据库保存前检查截止时间，已到开球时间返回 403。录入常规时间比分后，`GET` 会按胜平负返回是否猜中。未录入比分时 `hit` 为 `null`。真实赛程以及比分由维护人员写入 `prediction_fixture`。

本机演练可在启动前设置 `$env:MATCHROOM_DEMO = 'true'`。首次启动会建立两场虚构比赛，以创建时间为准，`demo-open` 一小时后开球，`demo-locked` 已开球一小时。重启保留原时间与记录。开球后可由维护者录入结果：

```sql
UPDATE prediction_fixture
SET home_score = 2, away_score = 1
WHERE fixture_id = 'demo-open' AND demo AND kickoff <= clock_timestamp();
```

开发时可以执行 `node tests/integration/smoke-test.mjs` 检查真实 HTTP 接口。启用了全西甲事件导入时，同时设置 `MATCHROOM_TEST_FULL_SEASON=true`。新建测试库并开启演练模式才能覆盖开放竞猜的写入检查。

比赛与射门数据由 StatsBomb Open Data 提供。市场和技术统计的来源与覆盖见清洗包的后端交付说明。
