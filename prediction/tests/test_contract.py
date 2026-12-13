from __future__ import annotations

import csv
import json
import unittest
from pathlib import Path

from matchroom_prediction.contract import ContractError, validate_replay_forecast
from matchroom_prediction.dataset import read_league_cache
from matchroom_prediction.features import OUTCOME_INDEX, build_features
from matchroom_prediction.model import accuracy, log_loss

PREDICTION = Path(__file__).resolve().parents[1]
ARTIFACTS = PREDICTION / "artifacts"


def _artifact() -> dict:
    with open(ARTIFACTS / "replay-forecast.json", "r", encoding="utf-8") as handle:
        return json.load(handle)


class ContractTests(unittest.TestCase):
    def test_replay_artifact_is_valid_and_earliest(self) -> None:
        artifact = _artifact()
        with open(ARTIFACTS / "evaluation.json", "r", encoding="utf-8") as handle:
            league_id = json.load(handle)["league"]["leagueId"]
        cache = read_league_cache(
            str(PREDICTION / "data" / f"league_{league_id}_matches.csv")
        )
        test_rows = [row for row in build_features(cache) if row.split == "test"]
        earliest = test_rows[0]
        validate_replay_forecast(
            artifact,
            expected_match={
                "game_id": earliest.match.game_id,
                "match_date": earliest.match.match_date,
                "home_team": earliest.match.home_team,
                "away_team": earliest.match.away_team,
                "home_score": earliest.match.home_score,
                "away_score": earliest.match.away_score,
            },
            expected_test_match_ids={str(row.match.game_id) for row in test_rows},
            earliest_test_match_id=str(earliest.match.game_id),
        )
        self.assertEqual(artifact["schemaVersion"], 1)
        self.assertLess(
            artifact["featureCutoffDate"], artifact["originalMatchDate"]
        )

    def test_evaluation_and_forecast_agree(self) -> None:
        artifact = _artifact()
        with open(ARTIFACTS / "evaluation.json", "r", encoding="utf-8") as handle:
            evaluation = json.load(handle)
        replay = evaluation["replayForecast"]
        self.assertEqual(replay["sourceMatchId"], artifact["sourceMatchId"])
        self.assertEqual(replay["modelVersion"], artifact["modelVersion"])
        self.assertEqual(replay["probabilities"], artifact["probabilities"])
        self.assertEqual(evaluation["test"]["counts"]["n"], 470)
        self.assertEqual(evaluation["split"]["counts"]["test"]["n"], 470)
        self.assertEqual(evaluation["test"]["testWinner"], "candidate")
        self.assertTrue(evaluation["test"]["candidateWinsTest"])
        self.assertTrue(all(evaluation["leakageChecks"][key]["targetFeaturesUnchanged"] for key in evaluation["leakageChecks"]))

    def test_saved_test_predictions_recompute_metrics(self) -> None:
        with open(ARTIFACTS / "evaluation.json", "r", encoding="utf-8") as handle:
            evaluation = json.load(handle)
        labels = []
        candidate = []
        baseline = []
        with open(ARTIFACTS / "test-predictions.csv", "r", encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                labels.append(OUTCOME_INDEX[row["outcome"]])
                candidate.append(
                    [
                        float(row["candidate_home"]),
                        float(row["candidate_draw"]),
                        float(row["candidate_away"]),
                    ]
                )
                baseline.append(
                    [
                        float(row["baseline_home"]),
                        float(row["baseline_draw"]),
                        float(row["baseline_away"]),
                    ]
                )
        self.assertEqual(len(labels), evaluation["test"]["counts"]["n"])
        self.assertAlmostEqual(
            round(log_loss(labels, candidate), 6),
            evaluation["test"]["candidate"]["metrics"]["logLoss"],
            places=6,
        )
        self.assertAlmostEqual(
            round(accuracy(labels, candidate), 6),
            evaluation["test"]["candidate"]["metrics"]["accuracy"],
            places=6,
        )
        self.assertAlmostEqual(
            round(log_loss(labels, baseline), 6),
            evaluation["test"]["baseline"]["metrics"]["logLoss"],
            places=6,
        )

    def test_bad_cutoff_is_rejected(self) -> None:
        artifact = _artifact()
        bad = dict(artifact)
        bad["featureCutoffDate"] = bad["originalMatchDate"]
        with self.assertRaises(ContractError):
            validate_replay_forecast(bad)

    def test_probability_contract_is_strict(self) -> None:
        artifact = _artifact()
        for key in ("HOME", "DRAW", "AWAY"):
            bad = json.loads(json.dumps(artifact))
            bad["probabilities"][key] = 0.0
            with self.assertRaises(ContractError):
                validate_replay_forecast(bad)
        bad_sum = json.loads(json.dumps(artifact))
        bad_sum["probabilities"]["HOME"] += 0.01
        with self.assertRaises(ContractError):
            validate_replay_forecast(bad_sum)
        bad_key = json.loads(json.dumps(artifact))
        bad_key["probabilities"]["TIE"] = 0.1
        with self.assertRaises(ContractError):
            validate_replay_forecast(bad_key)

    def test_negative_or_bool_score_is_rejected(self) -> None:
        artifact = _artifact()
        for value in (-1, True, 1.5):
            bad = json.loads(json.dumps(artifact))
            bad["result"]["homeScore"] = value
            with self.assertRaises(ContractError):
                validate_replay_forecast(bad)


if __name__ == "__main__":
    unittest.main()
