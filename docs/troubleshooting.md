# Troubleshooting

- **Missing command**: verify `pwsh`, `java`, `javac`, `mvn`, `node`, `npm`, and `pnpm` are on PATH in the same terminal.
- **GitHub 404**: accept the private-repository invite and authenticate Git for that account. Do not paste access tokens into chat or project files.
- **Missing resource / mismatch**: compare the owner-provided SHA-256 with `Get-FileHash -Algorithm SHA256 -LiteralPath <zip>`. Use the ZIP matching the source tag. The installer rejects collisions; use a clean checkout or move conflicting files to a private backup.
- **Setup fails during downloads**: check Maven Central and npm registry access and retry setup. The initial run needs internet access; do not copy another person's package manager or user profile.
- **Launch failed**: read the folder printed under `.runtime/demo-logs/`. Close an already running demo with `Q`; use its printed URL rather than assuming a fixed port.
- **Prediction tests fail to import modules**: use `scripts/verify.ps1` or set `$env:PYTHONPATH = "$PWD/prediction"` before running unittest discovery.
- **Chinese checkout path**: the pinned Windows PostgreSQL build uses the existing ASCII short-path alias on NTFS when needed. If the volume disables short aliases, choose an ASCII-only checkout path (spaces are okay). The scripts do not change Windows settings.
