# Demo and validation

Run `pwsh -NoProfile -File .\demo.ps1`, open the URL printed in the console and use **Q** to stop. The default fixture is Lazio vs Inter; the replay clock represents October 15, 2021, not the machine's current date. Explore match analysis, data, virtual picks/replay, personal records and the model documentation. Select a future fixture, save a pick, refresh, simulate kickoff, confirm further picks are rejected, then settle against the withheld result. Wallet operations use virtual points only.

Execute `node tests/integration/verify-demo-console.mjs` for live API and console acceptance. Optional browser coverage requires `MATCHROOM_PLAYWRIGHT` pointing at a resolvable Playwright module with Chromium installed; the suite writes local screenshots. Keep baseline and clone images separate. `pwsh -NoProfile -File .\scripts\verify.ps1` runs the application build and integrated verification with the supplied resources.
