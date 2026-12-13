# Resource distribution and release maintenance

## Preparing your own resources

The public repository includes the PitchRoom logo, but not the original data, derived forecasts, or third-party artwork. Use the [source inventory](data-sources.md) and [required file layout](../scripts/resource-layout.json) to identify compatible inputs. Arbitrary CSVs are not drop-in replacements: the demo expects compatible schemas, fixture IDs, and team mappings.

- To generate curated JSON from compatible TSVs, set `MATCHROOM_HANDOFF_DIR` and run `pnpm --dir src/main/ui mocks:generate`. The generator lists the expected inputs.
- See the [prediction guide](../prediction/README.md) for the SQL input contract and export commands. Use only data and artwork you are authorized to use; independent inputs may not reproduce the original demo.
- Once all required files are in place, run `pwsh -NoProfile -File .\scripts\package-data.ps1 -LocalVerificationOnly` to build an archive for your own use. Pass that archive to `scripts/setup.ps1` with `-ResourceArchive` and `-AllowLocalVerification`. Keep the inputs and ZIP out of Git.

## Private teammate distribution

1. Review `data-sources.md` and the exact list in `scripts/resource-layout.json`. Obtain permission for the current files and intended recipients. Prepare an approval JSON outside source control with `version: "3.3.0"` and `categories` mapping each category name in the provenance table to a private evidence reference. Keep the approval file private. Approval assertions do not substitute for actual permission checks.
2. Run `pwsh -NoProfile -File .\scripts\package-data.ps1 -ApprovalFile <private-approval.json>` from the owner's complete checkout. The output in `.distribution/` contains an inventory, per-file hashes and source-tag compatibility. This script intentionally does not produce a shareable archive without approval. `-LocalVerificationOnly` builds a differently named, non-distributable rehearsal artifact.
3. Send the approved archive and printed SHA-256 via your agreed private transfer channel, separately from the source. Do not attach it to GitHub Releases. The recipient runs `scripts/setup.ps1 -ResourceArchive <file>` as shown in the README. `scripts/install-data.ps1 -Archive <file>` restores just the payload; rerunning with identical files is safe.
4. For a new release, update and audit the resource layout/version, run package and verify on a fresh clone with the new archive, stage and inspect only approved source, and push a normal commit and matching annotated tag. Never replace a released archive or tag without explicitly versioning the replacement.

Optional training: the raw handoff SQL can be supplied separately **only if permitted**. No raw training archive is needed for a demonstration and none is generated automatically.
