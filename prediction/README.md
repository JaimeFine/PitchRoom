# MatchRoom offline 1X2 prediction

The source requires the separately supplied artifacts/cache for full verification. It reads the local SQL handoff in streaming mode,
audits `fact_game_result`, selects one league on data quality/sample count,
builds walk-forward pre-match features, tunes on validation, scores a held-out
test split, and exports a replay forecast in the frozen v1 contract.

## Reproduce

From the repository root, with the resource package installed:

```powershell
python prediction/run.py --rebuild --source <authorized-handoff.sql>
Push-Location prediction
python -m unittest discover -s tests -v
Pop-Location
python prediction/validate_forecast.py
```

`--rebuild` re-reads the SQL dump (about 3 minutes on the delivery machine) and
regenerates the audit, league cache, metrics, and forecast. Without `--rebuild`,
the existing audit/cache are reused and only fitting/evaluation run.

## Outputs

| File | Purpose |
|---|---|
| `artifacts/source-audit.json` | Row/ID/date/team/score/league audit |
| `artifacts/evaluation.json` | Splits, tuning, test metrics, leakage checks, model weights |
| `artifacts/replay-forecast.json` | Frozen schema v1 forecast for the earliest held-out test match |
| `artifacts/test-predictions.csv` | Per-match candidate and baseline probabilities |
| `data/league_56_matches.csv` | Cached selected-league rows (derived, not source data) |

## Contract

The replay artifact has exactly the v1 fields, with `HOME`/`DRAW`/`AWAY`
probabilities strictly inside `(0, 1)`, summing to 1 within `1e-6`, and
`featureCutoffDate < originalMatchDate`. Validate it with:

```powershell
python prediction/validate_forecast.py
```

The product side should load this file as local input. It is not a Vue `public/`
asset, and the historical score must stay out of public API responses until the
operator settles the replay fixture.
