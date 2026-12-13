# Release cleanup audit

- Preserved the integrated Maven/Vue/Java layout and the ordering of active Nocturne styles. No controller, model, API, or production stylesheet was removed.
- Archived three unreferenced old assets (`bevel.svg`, `lacquer.svg`, `pitchroom-brand.png`, 312,041 bytes) in the owner's local release-audit directory after a source/reference search; the active brand mark is preserved in the resource layout.
- Removed private absolute paths from model source discovery and the report. Historical plan, preview images and old machine-specific onboarding notes are kept locally and excluded from the release.
- Data and runtime outputs are kept locally and not committed. No live databases, source datasets or unique offline inputs were deleted.
- Pre-release footprint evidence and active resource/source hashes are saved locally under `.runtime/release-audit/`.
