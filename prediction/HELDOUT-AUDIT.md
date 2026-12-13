# Independent frozen holdout audit

Run `node prediction/audit-heldout.mjs` from the main project folder. This checks the delivered prediction CSV without re-training, selecting a model, editing any existing artifact, or reading the original SQL dump. It verifies each row's score-derived outcome and class mapping, checks unique match IDs and probability normalization, and ties the replay to the earliest held-out row and to the probabilities actually exported.

| Outcome | Observed | Candidate mean probability | Candidate binary Brier | Baseline binary Brier | Candidate top picks |
|---|---:|---:|---:|---:|---:|
| Home | 39.6% | 44.5% | 0.2053 | 0.2397 | 287 |
| Draw | 26.4% | 24.1% | 0.1910 | 0.1946 | 0 |
| Away | 34.0% | 31.5% | 0.1886 | 0.2265 | 183 |

The model improves draw probability error modestly on this sample even though it never chooses Draw as the most likely result. It also overestimates the overall home-win rate by about 4.9 percentage points. Aggregate probabilities and Brier scores are useful diagnostics, not proof of calibration. For the next iteration, compare against a stronger dynamic baseline and fit any calibration on validation only; evaluate on a new untouched period rather than tuning to this one.

## Independent training reproduction (December 12, 2026)

I reran the full validation grid and multinomial logistic fit with Python 3.12 in an isolated copy, starting from the delivered 5,773-row Serie A cache (not rebuilding the raw SQL extraction). All 19 Python tests passed. The held-out CSV was byte-identical, and validation/test metrics matched exactly. Full-precision JSON differed in the last bits across the original and reproduced runs: maximum absolute forecast difference `8.33e-17`, maximum coefficient difference `4.38e-16`. The model has 30 fitted coefficients including the three intercepts. The demo continues to use the original unchanged artifact.
