# MatchRoom 1X2 offline model and held-out evaluation

**Status:** complete. One league was selected from the audited handoff, one
multinomial-logistic candidate was compared with a training-only smoothed 1X2
prior, and a real held-out match was exported in the frozen replay-forecast v1
contract.

**Scope:** this folder only. No Vue, Java, PostgreSQL, root docs, or source SQL
were modified.

## 1. Source and audit

The delivery package contains the 688,166,274-byte file
`<authorized-handoff>/nb3clean_handoff.sql`
(the brief's `b3clean_handoff.sql` path does not exist). It was read locally in
streaming mode. It was not imported, modified, or uploaded.

- SHA-256: `2cd00689b96dddee8017a2e24cafcd135830b8f06bd93023e15d83c25abdff65`
- `fact_game_result`: **1,276,674 rows**, **1,276,674 unique `game_id`s**, **0 duplicates**
- Source date range: **2007-08-29 through 2022-10-13**
- League coverage: **1,866 leagues with rows**, of which **108 are `in_scope=1`**.
  **29 rows have a null `league_id`** and sit outside league coverage; they cannot
  enter the selected league and are counted in the audit, not silently dropped.
- **43,740 unique team IDs**
- Global nulls: 0 dates, 0 team IDs, 0 team names, 0 final scores
- Global anomalies: 13 same-team rows, 275 age-group rows, 26 `dq_flags` rows,
  40 rows where `score_mid` exceeds `score_fin` (0.0031%)
- `score_fin_home` / `score_fin_away` are the full-time scores used as the
  1X2 labels. `score_mid_*` behaves like halftime: 0 ordering violations in the
  selected league; the 40 global violations are treated as anomalies. The
  selected league contains none of those anomalies.

Full audit: [`artifacts/source-audit.json`](artifacts/source-audit.json).

## 2. League selection

Rule, fixed before looking at test performance: among the five major top
flights, require at least 3,000 usable matches and zero null dates/teams/scores,
zero `dq_flags`, zero negative scores, zero same-team rows, and zero age-group
rows. Rank by usable match count, then by fewest exclusions, then `league_id`.

| League | id | rows | usable | nulls | dq flags | age rows | date range |
|---|---:|---:|---:|---:|---:|---:|---|
| 意甲 (Serie A) | 56 | **5,773** | **5,773** | 0 | 0 | 0 | 2007-09-02..2022-10-11 |
| 英超 (Premier League) | 1 | 5,722 | 5,722 | 0 | 0 | 0 | 2007-09-01..2022-10-11 |
| 西甲 (La Liga) | 26 | 5,682 | 5,682 | 0 | 0 | 0 | 2007-09-02..2022-10-11 |
| 法甲 (Ligue 1) | 341 | 5,638 | 5,638 | 0 | 0 | 0 | 2007-08-30..2022-10-10 |
| 德甲 (Bundesliga) | 20 | 4,633 | 4,633 | 0 | 0 | 0 | 2007-09-01..2022-10-10 |

**Selected: 意甲 / Serie A (league_id 56).** It has the largest fully clean
usable sample. Coverage: 40 teams, 16 seasons (2007-08 through the start of
2022-23), 1,717 match dates, at most 10 matches on any one date. Outcomes:
2,599 home wins, 1,489 draws, 1,685 away wins; 2.7128 goals per match.

Same-day ordering is not assumed. Features for a date use only results from
strictly earlier source dates.

## 3. Chronological protocol

The boundaries were declared before fitting and encoded as constants:

| Split | Date boundary | Dates present | Matches | H / D / A |
|---|---|---|---:|---|
| Train | through 2019-06-30 | 2007-09-02..2019-05-27 | **4,549** | 2,102 / 1,184 / 1,263 |
| Validation | 2019-07-01..2021-06-30 | 2019-08-24..2021-05-24 | **754** | 311 / 181 / 262 |
| Test (held out) | from 2021-07-01 | 2021-08-22..2022-10-11 | **470** | 186 / 124 / 160 |

Exclusions in the selected league: **0** (no null dates, teams, names, or
scores; no `dq_flags`; no age-group rows; no negative or same-team scores).
Season-break gaps explain the empty dates inside the calendar boundaries.

The test split was not used to fit either model or to choose hyperparameters.
The forecast source is selected on **validation log loss** only. Test metrics
were inspected during development, but the final feature set, model family,
split boundaries, and validation-selected hyperparameters were not tuned
against test; the final pipeline is deterministic and reproduces
byte-identical artifacts.

## 4. Features and leakage controls

Nine pre-match features:

1. Elo difference (`K=20`, home advantage `60`, start `1500`)
2. Home trailing-5 matches: points per game
3. Away trailing-5 matches: points per game
4. Points-per-game difference
5. Home trailing-5 matches: goal difference per game
6. Away trailing-5 matches: goal difference per game
7. Goal-difference difference
8. Home prior matches played
9. Away prior matches played

Standardization means/scales are fitted on **train only**. A walk-forward loop
featurizes every match on date `D` first, then applies all `D` results to the
Elo/form state. Therefore:

- the target match's score never enters its own features;
- same-day results never enter another same-day match's features;
- future results never enter earlier features.

Not used: target score, same-day results, opening/closing odds, snapshot
counts, bookmaker counts, or full-season aggregates.

## 5. Models and validation tuning

**Baseline:** smoothed training-only Home/Draw/Away frequencies, fitted on the
4,549 train rows. The Dirichlet `alpha` grid was tuned on validation; the
minimum was `alpha = 750` (validation log loss 1.083059). Train counts:
2,102 / 1,184 / 1,263; probabilities:
0.419473 / 0.284454 / 0.296073.

**Candidate:** multinomial logistic regression on the nine standardized
features with L2 regularization, fitted on the train split only. Full-batch
gradient descent converged in 387 epochs at `L2 = 0.01` (train log loss
0.983021). The five-point L2 grid and the fourteen-point alpha grid are in
[`artifacts/evaluation.json`](artifacts/evaluation.json).

Validation comparison:

| Model | Multiclass log loss (primary) | Accuracy (secondary) | Brier |
|---|---:|---:|---:|
| Smoothed prior (train only) | 1.083059 | 0.412467 | 0.656166 |
| Elo/form logistic | **0.968271** | **0.562334** | **0.573113** |

The candidate beat the baseline on validation on both metrics. The forecast
source rule uses that validation result only; the test split is not part of the
selection.

## 6. Held-out test results

Test window: **2021-08-22 through 2022-10-11**, **470 matches**
(186 HOME / 124 DRAW / 160 AWAY).

| Model | Multiclass log loss (primary) | Accuracy (secondary) | Brier |
|---|---:|---:|---:|
| Smoothed prior (train only) | 1.089837 | 0.395745 | 0.660846 |
| Elo/form logistic | **0.986212** | **0.517021** | **0.584921** |

- Log-loss improvement: **-0.103625** for the candidate (paired bootstrap 95%
  CI **-0.149672 to -0.053872**, 2,000 resamples, seed 20261212).
- Accuracy improvement: **+0.121276** (12.13 percentage points).
- **Winner on the held-out test: the candidate.** It did not lose; the
  forecast is therefore labeled with the candidate model version.

Candidate test confusion matrix (rows = actual H/D/A, columns = predicted):

| actual \ predicted | HOME | DRAW | AWAY |
|---|---:|---:|---:|
| HOME | 145 | 0 | 41 |
| DRAW | 80 | 0 | 44 |
| AWAY | 62 | 0 | 98 |

The candidate never has DRAW as its argmax on this league; draw probabilities
are still meaningful for log loss, but draw recall is 0. The baseline also
never predicts DRAW (it always predicts HOME). This is an honest limitation,
not a hidden class-order bug. Class order is `HOME=0, DRAW=1, AWAY=2` and is
covered by tests.

## 7. Leakage and class-order checks

Two perturbation probes rebuild all features after changing one result:

| Probe | Changed match | Target features unchanged | Earlier rows unchanged | Same-day rows unchanged | Later rows changed |
|---|---|---|---:|---:|---:|
| Later development result | `1763333` on 2019-08-24 | yes | yes | yes | 1,198 |
| Earliest test match's own score | `2053320` on 2021-08-22 | yes | yes | yes | 431 |

The second probe directly checks that the exported match's own final score
cannot influence its forecast. The first checks that a later result cannot
change any earlier forecast. The nonzero later-row counts prove the probes
actually changed the state.

Unit tests: **19 passed** (`python -m unittest discover -s tests -v` from `prediction/`),
covering the SQL parser, cutoff/leakage behavior, class order, probability
normalization, prior smoothing, the frozen JSON contract, and a recomputation
of the saved test metrics from `test-predictions.csv`.

## 8. Replay forecast

Exported file: [`artifacts/replay-forecast.json`](artifacts/replay-forecast.json).

The **earliest eligible held-out match**, sorted by `(match_date, game_id)`, is:

- `sourceMatchId`: `2053320`
- **恩波利 (Empoli) vs 拉齐奥 (Lazio)**
- `originalMatchDate`: `2021-08-22`
- `featureCutoffDate`: `2021-05-24` (strictly earlier; the previous Serie A
  match date available to the walk-forward state)
- `modelVersion`: `seriea-elo-form-logreg-v1`
- Probabilities: **HOME 0.179006, DRAW 0.250181, AWAY 0.570813** (sum 1.0)
- Historical result: **1-3** (not used by the model; exported for settlement)

This is the first test match by date and ID, not a match selected because the
model looked good. The `methodSummary` in the artifact names the actual inputs:
Elo difference, trailing-5 form, prior matches played, the earlier-date cutoff,
and the train-only fit.

## 9. Reproduce

From the repository root:

```powershell
python prediction/run.py --rebuild
Push-Location prediction
python -m unittest discover -s tests -v
Pop-Location
python prediction/validate_forecast.py
```

`--rebuild` re-audits the SQL, rebuilds the league cache, tunes on validation,
scores the test split, and rewrites the artifacts. It takes roughly three
minutes on the delivery machine and uses the Python standard library only
(no numpy/scipy/sklearn). Two consecutive runs produced identical SHA-256
hashes for the audit, evaluation, forecast, predictions CSV, and cache.

Artifacts:

| File | Contents |
|---|---|
| [`artifacts/source-audit.json`](artifacts/source-audit.json) | Row/ID/date/team/score/league audit |
| [`artifacts/evaluation.json`](artifacts/evaluation.json) | Boundaries, tuning grids, validation/test metrics, confusion matrices, leakage probes, model weights |
| [`artifacts/replay-forecast.json`](artifacts/replay-forecast.json) | Frozen v1 forecast |
| [`artifacts/test-predictions.csv`](artifacts/test-predictions.csv) | Per-test-match candidate and baseline probabilities |
| [`data/league_56_matches.csv`](data/league_56_matches.csv) | Derived selected-league cache |

## 10. Contract handoff

`replay-forecast.json` has exactly the frozen fields: `schemaVersion=1`,
`modelVersion`, `source="fact_game_result"`, string `sourceMatchId`, team names,
`originalMatchDate`, `featureCutoffDate`, exactly three probability keys,
`methodSummary`, and integer `result.homeScore` / `result.awayScore`.
Probabilities are finite, strictly inside `(0, 1)`, and sum to 1 within
`1e-6`. The cutoff precedes the match date.

Validate without importing the pipeline:

```powershell
python prediction/validate_forecast.py
```

The backend should load this file as local input, not serve it as a Vue public
asset. The historical score must remain out of public fixture responses until
the local operator settles the replay fixture.

## 11. Limitations and honest claims

- This is one league and one historical test window, not a general football
  model. It is not calibrated for betting and claims no edge or profit.
- The candidate's argmax never selects DRAW. The draw probabilities still
  improve log loss, but draw classification is absent.
- The candidate was fitted on train only; validation was used for model
  selection, not appended to the final fit. A refit on train+validation could
  change the test numbers and was deliberately not done here to keep the
  baseline comparison clean.
- Source timestamps are treated as source-calendar dates; no timezone
  reconstruction is attempted.
- The handoff has 13 same-team rows, 26 `dq_flags` rows, 275 age-group rows,
  40 mid>final rows, and 29 rows with a null `league_id` globally. None are in
  the selected league; they are reported rather than silently dropped.
- The forecast is a real held-out historical match, not a live prediction.
