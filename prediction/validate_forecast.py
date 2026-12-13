#!/usr/bin/env python
"""Validate prediction/artifacts/replay-forecast.json against the frozen v1 contract.

This is intentionally standalone: the product-side Codex agent can run it
without importing the model or touching the source SQL.

    python prediction/validate_forecast.py
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

PREDICTION_DIR = Path(__file__).resolve().parent
if str(PREDICTION_DIR) not in sys.path:
    sys.path.insert(0, str(PREDICTION_DIR))

from matchroom_prediction.contract import ContractError, validate_replay_forecast  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--path",
        default=str(PREDICTION_DIR / "artifacts" / "replay-forecast.json"),
        help="artifact path (default: prediction/artifacts/replay-forecast.json)",
    )
    parser.add_argument(
        "--evaluation",
        default=str(PREDICTION_DIR / "artifacts" / "evaluation.json"),
        help="optional evaluation JSON used to verify the earliest test match",
    )
    args = parser.parse_args()

    with open(args.path, "r", encoding="utf-8") as handle:
        artifact = json.load(handle)

    expected_match = None
    test_ids = None
    earliest_id = None
    evaluation_path = Path(args.evaluation)
    if evaluation_path.exists():
        with open(evaluation_path, "r", encoding="utf-8") as handle:
            evaluation = json.load(handle)
        replay = evaluation["replayForecast"]
        earliest_id = replay["sourceMatchId"]
        expected_match = {
            "game_id": replay["sourceMatchId"],
            "match_date": replay["originalMatchDate"],
            "home_team": artifact["homeTeam"],
            "away_team": artifact["awayTeam"],
            "home_score": replay["result"]["homeScore"],
            "away_score": replay["result"]["awayScore"],
        }
        # The test id set is not embedded in evaluation.json; the contract
        # module still checks membership when called by the pipeline.  Here we
        # at least bind the artifact to the evaluation's replay summary.
        if artifact["sourceMatchId"] != replay["sourceMatchId"]:
            raise ContractError("artifact sourceMatchId disagrees with evaluation.json")

    try:
        validate_replay_forecast(
            artifact,
            expected_match=expected_match,
            earliest_test_match_id=earliest_id,
        )
    except ContractError as exc:
        print(f"INVALID: {exc}", file=sys.stderr)
        return 1

    probabilities = artifact["probabilities"]
    print("VALID replay-forecast v1")
    print(f"  sourceMatchId: {artifact['sourceMatchId']}")
    print(f"  match: {artifact['homeTeam']} vs {artifact['awayTeam']} on {artifact['originalMatchDate']}")
    print(f"  cutoff: {artifact['featureCutoffDate']} (strictly earlier)")
    print(
        "  probabilities: "
        f"HOME={probabilities['HOME']:.6f} "
        f"DRAW={probabilities['DRAW']:.6f} "
        f"AWAY={probabilities['AWAY']:.6f} "
        f"(sum={sum(probabilities.values()):.12f})"
    )
    print(f"  result: {artifact['result']['homeScore']}-{artifact['result']['awayScore']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
