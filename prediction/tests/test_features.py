from __future__ import annotations

import unittest

from matchroom_prediction.dataset import Match
from matchroom_prediction.features import (
    FEATURE_NAMES,
    OUTCOME_INDEX,
    TEST_START,
    TRAIN_END,
    VALIDATION_END,
    build_features,
    find_leakage_probe,
    split_for_date,
    verify_no_lookahead,
)


def make_match(
    game_id: int,
    date: str,
    home_id: int,
    away_id: int,
    home_score: int,
    away_score: int,
    home_name: str = "Home",
    away_name: str = "Away",
) -> Match:
    return Match(
        game_id=game_id,
        league_id=56,
        home_team_id=home_id,
        away_team_id=away_id,
        home_team=home_name,
        away_team=away_name,
        match_date=date,
        age_group=None,
        home_score=home_score,
        away_score=away_score,
        dq_flags=0,
        snapshot_cnt=10,
    )


class FeatureTests(unittest.TestCase):
    def setUp(self) -> None:
        self.matches = [
            make_match(1, "2019-01-01", 10, 20, 2, 0),
            make_match(2, "2019-01-01", 30, 40, 1, 1),
            make_match(3, "2019-01-08", 10, 30, 0, 3),
            make_match(4, "2019-01-15", 20, 40, 2, 1),
            make_match(5, "2021-08-22", 10, 40, 1, 3),
            make_match(6, "2021-09-01", 10, 20, 2, 0),
        ]

    def test_cutoff_is_strictly_before_target(self) -> None:
        rows = build_features(self.matches)
        self.assertIsNone(rows[0].cutoff_date)
        self.assertEqual(rows[2].cutoff_date, "2019-01-01")
        self.assertEqual(rows[4].cutoff_date, "2019-01-15")
        for row in rows:
            if row.cutoff_date is not None:
                self.assertLess(row.cutoff_date, row.match.match_date)

    def test_same_day_result_does_not_affect_same_day_features(self) -> None:
        base = build_features(self.matches)
        changed = build_features(
            self.matches, result_override={2: (7, 0)}
        )
        base_by_id = {row.match.game_id: row for row in base}
        changed_by_id = {row.match.game_id: row for row in changed}
        self.assertEqual(base_by_id[1].features, changed_by_id[1].features)
        self.assertEqual(base_by_id[2].features, changed_by_id[2].features)
        self.assertNotEqual(base_by_id[3].features, changed_by_id[3].features)

    def test_target_score_does_not_enter_its_own_features(self) -> None:
        base = build_features(self.matches)
        changed = build_features(
            self.matches, result_override={5: (0, 9)}
        )
        base_by_id = {row.match.game_id: row for row in base}
        changed_by_id = {row.match.game_id: row for row in changed}
        self.assertEqual(base_by_id[5].features, changed_by_id[5].features)

    def test_verify_no_lookahead_report(self) -> None:
        rows = build_features(self.matches)
        report = verify_no_lookahead(self.matches, rows, 3, (9, 0))
        self.assertTrue(report["targetFeaturesUnchanged"])
        self.assertTrue(report["earlierRowsUnchanged"])
        self.assertTrue(report["sameDayRowsUnchanged"])
        self.assertGreater(report["laterRowsChanged"], 0)

    def test_leakage_probe_finds_a_later_shared_team(self) -> None:
        rows = build_features(self.matches)
        probe = find_leakage_probe(rows)
        self.assertIsNotNone(probe)
        target, later = probe
        self.assertLess(target.match.match_date, later.match.match_date)
        self.assertTrue(
            {target.match.home_team_id, target.match.away_team_id}
            & {later.match.home_team_id, later.match.away_team_id}
        )

    def test_class_order_and_split_boundaries(self) -> None:
        self.assertEqual(OUTCOME_INDEX, {"HOME": 0, "DRAW": 1, "AWAY": 2})
        self.assertEqual(split_for_date(TRAIN_END), "train")
        self.assertEqual(split_for_date(VALIDATION_END), "validation")
        self.assertEqual(split_for_date(TEST_START), "test")
        self.assertEqual(len(FEATURE_NAMES), 9)


if __name__ == "__main__":
    unittest.main()
