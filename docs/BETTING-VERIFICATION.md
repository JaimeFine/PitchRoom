# MatchRoom betting replay verification — 2026-12-12

> **Legacy verification:** This report describes the original single-fixture prototype, not the current classroom workflow. The active demo freezes 2021/22 Serie A on **2021-10-15** and opens the remaining 310 fixtures. See the [current demo instructions](../README.md) and `tests/integration/verify-demo-console.mjs`.

Tested using the full Vue → Vite proxy → Spring Boot → isolated PostgreSQL path. The test database was separate from the delivered `pg-test` cluster. Operators used the local `replay.ps1` script; public HTTP did not have a settlement endpoint.

| Requirement | Evidence |
|---|---|
| Betting is the landing page | `/` redirected to a named replay route for forecast `2053320`; Analytics opened the existing chart workspace. |
| Responsive and keyboard usable | Checked desktop at 1440 and 1024 px, tablet at 768 px, phone at 390 px; no horizontal overflow. Selected the away pick by keyboard from the home radio, then submitted and refreshed. |
| Actual trained forecast | Seeded the delivered `prediction/artifacts/replay-forecast.json`; the UI showed Home 17.9% / 5.59, Draw 25.0% / 4.00, Away 57.1% / 1.75. Verified the underlying CSV separately. |
| Receipt, isolation and closing | Saved a slip and refreshed; the browser kept Away, 10 points, 1.75 and the model version. Kickoff removed the submit button and disabled the outcome controls. Direct PUT returned HTTP 403 (`BET_LOCKED`); the saved quote was unchanged. The API smoke test also covered session isolation and pre-kickoff updates. |
| Result privacy | Browser and public reads did not reveal a result before settlement; the Vite filesystem route rejected access to the local forecast artifact. Early, mismatched-artifact, and repeated settlement were rejected. An unavailable fixture showed no odds or bet buttons. |
| Settlement | Browser displayed 1–3 and returned 17 points (+7 net). Independent HTTP sessions verified real win/loss and a controlled synthetic draw (33 gross, +23 net at 3.33). |
| Existing behavior | Loaded the imported Analytics page in API mode; the smoke test checked all five charts families and old prediction update/lock endpoints. |

Reproduce the commands in the [root README](../README.md). This does not establish performance on current fixtures or a real betting edge, and the demo does not include a public deployment or the separate raw StatsBomb import.
