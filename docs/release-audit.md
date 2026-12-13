# Release cleanup audit

- Preserved the integrated Maven/Vue/Java layout and the ordering of active Nocturne styles. No controller, model, API, or production stylesheet was removed.
- Archived three unreferenced old assets (`bevel.svg`, `lacquer.svg`, `pitchroom-brand.png`, 312,041 bytes) in the owner's local release-audit directory after a source/reference search; the active brand mark is preserved in the resource layout.
- Removed private absolute paths from model source discovery and the report. Historical plan, preview images and old machine-specific onboarding notes are kept locally and excluded from the release.
- Data and runtime outputs are kept locally and not committed. No live databases, source datasets or unique offline inputs were deleted.
- Pre-release footprint evidence and active resource/source hashes are saved locally under `.runtime/release-audit/`.

## Reproduction evidence

- Same-machine Windows x64 clone into a separate path with spaces and Chinese characters. Used a newly resolved Maven cache, a fresh npm PostgreSQL install, and a fresh checkout-local `node_modules` restored from the lockfile (pnpm's normal global content cache was reused). No owner's live database or prebuilt application was used in the clone.
- `scripts/verify.ps1` passed with the resource pack: 48 frontend tests, 26 prediction tests, Vue typecheck and Vite production build, Maven packaging, and the isolated API/launcher suite. Maven reports no standalone Java unit tests. The legacy 812 kB market-data chunk still triggers the Vite advisory. The API suite validates forecast privacy, persistence, phase locking, settlement, and wallet operations. Two consecutive isolated starts and stops succeeded.
- `tests/integration/capture-release.mjs`: 32 screenshot hashes and the public catalog hash matched between the owner's workspace and remote clone. Coverage includes all five routes, the season view, wallet dialog and result dialog at 1366×768, 1440×900, 1920×1080 and 390×844. This is not a separate-machine test.
- Repeated packaging produced identical bytes; installation is idempotent and rejected an unexpected traversal path and a local-only archive without explicit opt-in.
- The local-only rehearsal ZIP is not a teammate distribution package. It does not establish third-party rights or teammate access to the private repository.
