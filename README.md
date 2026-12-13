# PitchRoom 3.3 — Nocturne

PitchRoom is a football analytics and match-prediction application for classroom demonstrations. It combines historical match exploration, shot maps and xG, a frozen pre-match probability model, and a virtual-points prediction workflow. There is no real-money betting, live feed, or claim of betting profit.

## 同学快速启动（Windows x64）

先让项目所有者邀请你加入 GitHub 私有仓库，并向所有者领取获准分享的 `PitchRoom-Resources-v3.3.0.zip` 及 SHA-256。**代码从 GitHub 获取，数据包单独获取。** 不能用标有 `LOCAL-ONLY` 的测试包。

安装 Git、PowerShell 7、JDK 17+、Maven 3.9.x（验证版本 3.9.12）、Node.js 22.12+ 和 pnpm 11.25.0；重开终端确认命令可用。运行完整预测测试另需 Python 3.10+；普通演示不需要 Python 或联网重新训练。首次安装依赖需要网络。无需预装 PostgreSQL。

```powershell
 git clone --branch v3.3.0 https://github.com/JaimeFine/PitchRoom.git
 cd PitchRoom
 pwsh -NoProfile -File .\scripts\setup.ps1 -ResourceArchive "$HOME\Downloads\PitchRoom-Resources-v3.3.0.zip"
 pwsh -NoProfile -File .\demo.ps1
```

下次只需运行最后一行。在同一个 PowerShell 中输入 **Q** 回车退出；按 **O** 重新打开浏览器。页面地址以控制台打印为准（端口占用时会自动选择）。找不到 `mvn`、`java`、`javac` 或 `pnpm`：把对应程序加入 `PATH` 后重新打开 PowerShell。资源校验失败：核对标签、文件名和所有者发来的 SHA-256；不要手动覆盖冲突文件。详见 [排错](docs/troubleshooting.md)。

## Layout

| Path | Role |
|---|---|
| `src/main/java/edu/matchroom/` | Spring entry point, API controllers, service logic, models and repository access |
| `src/main/resources/` | Spring configuration, SQL schema and MyBatis mappings |
| `src/main/ui/` | Vue + TypeScript + Vite, ECharts, Nocturne styles and UI tests |
| `prediction/` | Offline model training/evaluation and Python tests; artifacts installed from resource pack |
| `scripts/` | Windows setup, resource validation and packaging, DB replay, builds |
| `tests/integration/` | Launcher, API and browser acceptance tests |
| `docs/` | Architecture, database, model and release instructions |

PitchRoom runs as one application: the default demo builds the Vue bundle and Spring Boot serves that bundle plus `/api` on one loopback origin. PostgreSQL is provisioned from a pinned dependency and initialized from the project schema; no existing user database is imported. `-DevUi` enables Vite hot reload, and `-NoBrowser -Isolated` is suitable for local smoke tests. Do not bind the classroom demo to a shared network.

- [Architecture](docs/architecture.md) · [Database](docs/database.md) · [Demo](docs/demonstration.md)
- [Owner packaging and releases](docs/data-setup.md) · [Data rights and provenance](docs/data-sources.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
- [Model](docs/model.md) · [Troubleshooting](docs/troubleshooting.md)

## Verification

With resources installed, run `pwsh -NoProfile -File .\scripts\verify.ps1`. It checks resources, tests the frontend and prediction code, builds Vue and Spring Boot, and exercises the isolated launcher and API. Without the resource pack, CI tests only the resource-independent portion; a full Vue build uses local JSON modules and the brand icon supplied by the pack. See [demo verification](docs/demonstration.md) for the optional browser suite.

## Contributors

PitchRoom was developed as a course team project with data curation, frontend, backend, prediction, and integration work. This release snapshot does not recreate prior development history or assign unverified individual credits. No blanket open-source license is asserted for the project or its resources.
