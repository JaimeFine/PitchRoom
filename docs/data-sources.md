# Data provenance and sharing policy

The public repository includes the project-owned PitchRoom mark. It does not distribute the datasets, derived forecasts, or third-party artwork listed below. Authorize sharing **with the intended recipients** before passing on the resource ZIP. The repo owner should retain documentary evidence privately; it should not include credentials or personal information in this repo.

| Resource category | Provenance and runtime use | Authorization status |
|---|---|---|
| `curated-data` | Generated Vite/API samples from the course data handoff: historic odds and match snapshots, API-Football statistics, and StatsBomb shot/league samples. The generated manifest records source filenames and hashes. | No blanket permission established for the handoff or upstream API data. Confirm provider terms and the handoff owner's permission; retain StatsBomb credit. |
| `club-crests` | ESPN CDN, historical Football Logos collection and other sources listed per image in the pack's `crests/sources.json`; fixture and match analysis marks. | Source URLs do not grant redistribution or trademark rights. Confirm permission for each included source/mark. |
| `frozen-predictions` | Project-generated forecasts, evaluations, fixture and outcome catalogs derived from the historical SQL dataset and league cache. Provides released model outputs and verification. | Confirm the terms applying to derived artifacts with the dataset owner; includes real results not intended for premature game disclosure. |
| `model-verification-data` | Compact league-56 match export, derived from the source `fact_game_result` SQL table. Used in integration/prediction tests and model regeneration, not required by the application to train at startup. | Same underlying rights question as the source corpus. |
| `statsbomb-credit` | StatsBomb Open Data attribution image used on analytics views. | Verify the particular artwork and use against StatsBomb's open-data attribution conditions. |
| `pitchroom-brand` | Active PitchRoom mark created by the project owner. | Included in GitHub. The original `v3.3.0` resource layout still lists it for compatibility with the tagged release; on `main`, keep the identical checked-in file. |

No source SQL dump, raw training data package, bundled third-party runtimes, credentials, logs, personal wallet/session data, local PostgreSQL cluster, or dependency cache is distributed. The SQL migration and synthetic SQL starter fixtures are ordinary program source. The checked-in JetBrains Mono font has its own OFL notice. This document records provenance, not a legal determination or approval.
