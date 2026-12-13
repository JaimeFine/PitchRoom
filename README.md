# PitchRoom 3.3 — Nocturne

PitchRoom is a football analytics and match prediction application. It combines historical match exploration, shot maps and expected goals (xG), pre-match probabilities from a frozen model, and a virtual-points prediction simulator. It uses historical data and does not support real-money betting.

## Quick Start (Windows x64)

You need access to the private GitHub repository and a separate copy of `PitchRoom-Resources-v3.3.0.zip` from the project owner. Verify the archive against the SHA-256 checksum supplied by the owner. Archives marked `LOCAL-ONLY` are not for distribution.

**Prerequisites:** Git, PowerShell 7, JDK 17+, Maven 3.9.x (tested with 3.9.12), Node.js 22.12+, and pnpm 11.25.0. Make sure these tools are on `PATH`. Initial setup requires internet access and installs PostgreSQL automatically. The prediction tests require Python 3.10+, but launching the app does not require Python or model retraining.

```powershell
git clone --branch v3.3.0 https://github.com/JaimeFine/PitchRoom.git
cd PitchRoom
pwsh -NoProfile -File .\scripts\setup.ps1 -ResourceArchive "$HOME\Downloads\PitchRoom-Resources-v3.3.0.zip"
pwsh -NoProfile -File .\demo.ps1
```

After setup, run only the last command. Open the URL printed in the console. Enter **Q** to stop the application or **O** to reopen it in your browser. See [Troubleshooting](docs/troubleshooting.md) for setup and resource validation errors.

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

PitchRoom runs as one application: the default demo builds the Vue bundle and Spring Boot serves that bundle plus `/api` on one loopback origin. PostgreSQL is provisioned from a pinned dependency and initialized from the project schema; no existing user database is imported. `-DevUi` enables Vite hot reload, and `-NoBrowser -Isolated` is suitable for local smoke tests. Keep the default launcher bound to loopback.

- [Architecture](docs/architecture.md) · [Database](docs/database.md) · [Demo](docs/demonstration.md)
- [Owner packaging and releases](docs/data-setup.md) · [Data rights and provenance](docs/data-sources.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
- [Model](docs/model.md) · [Troubleshooting](docs/troubleshooting.md)

## Verification

With resources installed, run `pwsh -NoProfile -File .\scripts\verify.ps1`. It checks resources, tests the frontend and prediction code, builds Vue and Spring Boot, and exercises the isolated launcher and API. Without the resource pack, CI tests only the resource-independent portion; a full Vue build uses local JSON modules and the brand icon supplied by the pack. See [demo verification](docs/demonstration.md) for the optional browser suite.

## Licensing

No open-source license is granted for the project as a whole. See [Third-party notices](THIRD_PARTY_NOTICES.md) and [Data rights and provenance](docs/data-sources.md) for dependency licenses and resource-sharing restrictions.
