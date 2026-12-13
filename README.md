# PitchRoom 3.3 — Nocturne

PitchRoom is a football analytics and match prediction application. It combines historical match exploration, shot maps and expected goals (xG), pre-match probabilities from a frozen model, and a virtual-points prediction simulator. It uses historical data and does not support real-money betting.

## Interface Preview

Screenshots of the running Vue application using historical match data. The screenshots show the interface only; the underlying dataset and resource bundle are not distributed through GitHub.

### Match analysis

![PitchRoom match analysis with a fixture sidebar, three-way probabilities, recent form, and likely scorelines](docs/screenshots/match-analysis.png)

### Shot analytics

![Interactive football shot map with shot quality, team comparisons, and a cumulative expected-goals chart](docs/screenshots/shot-analytics.png)

### Prediction ledger and mobile replay

<table>
  <tr>
    <td valign="top"><img src="docs/screenshots/prediction-ledger.png" width="600" alt="Desktop ledger with settled and pending picks and a virtual wallet summary"><br><strong>Desktop ledger</strong> — settlement status and virtual-point changes.</td>
    <td valign="top"><img src="docs/screenshots/mobile-prediction.png" width="220" alt="Mobile replay with matchup, three-way odds, saved prediction, and simulated kickoff control"><br><strong>Mobile replay</strong> — pick selection and kickoff controls.</td>
  </tr>
</table>

## Quick Start (Windows x64)

GitHub contains the application code and project-owned assets, including the PitchRoom logo. The original datasets and generated forecasts stay off GitHub. Obtain compatible local data and any third-party artwork you are authorized to use. Start with the [data sources](docs/data-sources.md), [required file layout](scripts/resource-layout.json), and [resource preparation guide](docs/data-setup.md). A clone alone cannot run the full demo, and independently sourced data may produce different results.

**Prerequisites:** Git, PowerShell 7, JDK 17+, Maven 3.9.x (tested with 3.9.12), Node.js 22.12+, and pnpm 11.25.0. Make sure these tools are on `PATH`. Initial setup requires internet access and installs PostgreSQL automatically. The prediction tests require Python 3.10+, but launching the app does not require Python or model retraining.

```powershell
git clone https://github.com/JaimeFine/PitchRoom.git
cd PitchRoom
pwsh -NoProfile -File .\scripts\setup.ps1 -ResourceArchive "$HOME\Downloads\PitchRoom-Resources-v3.3.0.zip"
pwsh -NoProfile -File .\demo.ps1
```

Replace the archive path with your own compatible resource ZIP. The original resource bundle is for authorized teammates only and is not distributed through GitHub. If you receive that bundle privately, verify its SHA-256 against the separately supplied checksum.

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

With resources installed, run `pwsh -NoProfile -File .\scripts\verify.ps1`. It checks resources, tests the frontend and prediction code, builds Vue and Spring Boot, and exercises the isolated launcher and API. Without the resource pack, CI tests only the resource-independent portion; a full Vue build uses locally supplied JSON modules. See [demo verification](docs/demonstration.md) for the optional browser suite.

## Licensing

No open-source license is granted for the project as a whole. See [Third-party notices](THIRD_PARTY_NOTICES.md) and [Data rights and provenance](docs/data-sources.md) for dependency licenses and resource-sharing restrictions.
