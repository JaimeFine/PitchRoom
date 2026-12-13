# Model

The demo reads the release's frozen Serie A forecasts and held-out comparisons. The simulation is pinned to October 15, 2021, in the 2021/22 season: inputs precede the simulated date, and outcomes for future fixtures are revealed during settlement, not used to form the displayed forecasts. The model is a historical demonstration, not evidence of real-money profitability.

See [prediction README](../prediction/README.md), [model report](../prediction/REPORT.md) and [held-out audit](../prediction/HELDOUT-AUDIT.md). Do not retrain to run a published release. The separate source SQL is needed only for a fresh corpus audit and can be explicitly selected with `--source` or `MATCHROOM_SOURCE_SQL`.
