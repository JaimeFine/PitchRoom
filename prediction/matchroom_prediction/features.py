"""Walk-forward, pre-match-only features.

Every feature for a match on source date D is computed from results with source
date < D.  Results from date D are applied only after all D matches have been
featurized, so same-day ordering cannot leak and a target score cannot enter its
own feature vector.
"""

from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Iterable

from .dataset import Match

OUTCOMES = ("HOME", "DRAW", "AWAY")
OUTCOME_INDEX = {name: index for index, name in enumerate(OUTCOMES)}

TRAIN_END = "2019-06-30"
VALIDATION_END = "2021-06-30"
TEST_START = "2021-07-01"

ELO_START = 1500.0
ELO_K = 20.0
ELO_HOME_ADVANTAGE = 60.0
FORM_WINDOW = 5

FEATURE_NAMES = (
    "elo_diff",
    "home_ppg5",
    "away_ppg5",
    "ppg_diff5",
    "home_gd5",
    "away_gd5",
    "gd_diff5",
    "home_matches",
    "away_matches",
)


@dataclass(frozen=True)
class FeatureRow:
    match: Match
    split: str
    cutoff_date: str | None
    features: tuple[float, ...]

    @property
    def outcome_index(self) -> int:
        return OUTCOME_INDEX[self.match.outcome]


def split_for_date(match_date: str) -> str:
    if match_date <= TRAIN_END:
        return "train"
    if match_date <= VALIDATION_END:
        return "validation"
    if match_date >= TEST_START:
        return "test"
    # There is no gap under the declared boundaries; this is a guard.
    raise ValueError(f"date {match_date} is outside the declared split boundaries")


def _recent_stats(history: dict[int, deque[tuple[int, int]]], team_id: int) -> tuple[float, float]:
    recent = history.get(team_id)
    if not recent:
        return 0.0, 0.0
    points = 0
    goal_difference = 0
    for goals_for, goals_against in recent:
        goal_difference += goals_for - goals_against
        if goals_for > goals_against:
            points += 3
        elif goals_for == goals_against:
            points += 1
    count = len(recent)
    return points / count, goal_difference / count


def build_features(
    matches: Iterable[Match],
    *,
    result_override: dict[int, tuple[int, int]] | None = None,
    feature_names: tuple[str, ...] = FEATURE_NAMES,
    results_before: str | None = None,
) -> list[FeatureRow]:
    """Build one FeatureRow per match, sorted by (date, game_id).

    `result_override` is test instrumentation: it changes the score used when
    updating state after a date, never the score used to featurize that date.
    A fixed snapshot only updates from dates strictly before results_before.
    """
    ordered = sorted(matches, key=lambda match: (match.match_date, match.game_id))
    elo: dict[int, float] = defaultdict(lambda: ELO_START)
    history: dict[int, deque[tuple[int, int]]] = defaultdict(
        lambda: deque(maxlen=FORM_WINDOW)
    )
    played: dict[int, int] = defaultdict(int)
    rows: list[FeatureRow] = []
    last_result_date: str | None = None

    index = 0
    size = len(ordered)
    while index < size:
        date = ordered[index].match_date
        end = index
        while end < size and ordered[end].match_date == date:
            end += 1
        day_matches = ordered[index:end]

        for match in day_matches:
            home_elo = elo[match.home_team_id]
            away_elo = elo[match.away_team_id]
            home_ppg, home_gd = _recent_stats(history, match.home_team_id)
            away_ppg, away_gd = _recent_stats(history, match.away_team_id)
            values = {
                "elo_diff": home_elo - away_elo,
                "home_ppg5": home_ppg,
                "away_ppg5": away_ppg,
                "ppg_diff5": home_ppg - away_ppg,
                "home_gd5": home_gd,
                "away_gd5": away_gd,
                "gd_diff5": home_gd - away_gd,
                "home_matches": float(played[match.home_team_id]),
                "away_matches": float(played[match.away_team_id]),
            }
            rows.append(
                FeatureRow(
                    match=match,
                    split=split_for_date(match.match_date),
                    cutoff_date=last_result_date,
                    features=tuple(float(values[name]) for name in feature_names),
                )
            )

        if results_before is not None and date >= results_before:
            index = end
            continue

        # Only now, after every match on this date has its features, apply the
        # date's results to the state used by later dates.
        for match in day_matches:
            home_score, away_score = match.home_score, match.away_score
            if result_override and match.game_id in result_override:
                home_score, away_score = result_override[match.game_id]
            home_elo = elo[match.home_team_id]
            away_elo = elo[match.away_team_id]
            expected_home = 1.0 / (
                1.0 + 10.0 ** (-(home_elo + ELO_HOME_ADVANTAGE - away_elo) / 400.0)
            )
            if home_score > away_score:
                actual_home = 1.0
            elif home_score == away_score:
                actual_home = 0.5
            else:
                actual_home = 0.0
            delta = ELO_K * (actual_home - expected_home)
            elo[match.home_team_id] = home_elo + delta
            elo[match.away_team_id] = away_elo - delta
            history[match.home_team_id].append((home_score, away_score))
            history[match.away_team_id].append((away_score, home_score))
            played[match.home_team_id] += 1
            played[match.away_team_id] += 1

        last_result_date = date
        index = end

    return rows


def labels(rows: Iterable[FeatureRow]) -> list[int]:
    return [row.outcome_index for row in rows]


def standardizer(rows: Iterable[FeatureRow]) -> tuple[list[float], list[float]]:
    """Return train-only feature means and standard deviations."""
    data = [list(row.features) for row in rows]
    if not data:
        raise ValueError("cannot standardize an empty feature set")
    width = len(data[0])
    count = len(data)
    means = [sum(row[column] for row in data) / count for column in range(width)]
    variances = [
        sum((row[column] - means[column]) ** 2 for row in data) / count
        for column in range(width)
    ]
    scales = [value ** 0.5 if value > 1e-12 else 1.0 for value in variances]
    return means, scales


def scaled_features(
    rows: Iterable[FeatureRow], means: list[float], scales: list[float]
) -> list[list[float]]:
    return [
        [
            (value - mean) / scale
            for value, mean, scale in zip(row.features, means, scales)
        ]
        for row in rows
    ]


def find_leakage_probe(rows: list[FeatureRow]) -> tuple[FeatureRow, FeatureRow] | None:
    """Find (target, later_match_sharing_a_team) for an end-to-end leak test."""
    for index, target in enumerate(rows):
        if target.split not in {"validation", "test"}:
            continue
        teams = {target.match.home_team_id, target.match.away_team_id}
        for later in rows[index + 1:]:
            if (
                later.match.match_date > target.match.match_date
                and (
                    later.match.home_team_id in teams
                    or later.match.away_team_id in teams
                )
            ):
                return target, later
    return None


def verify_no_lookahead(
    matches: list[Match],
    base_rows: list[FeatureRow],
    override_match_id: int,
    override_score: tuple[int, int],
) -> dict[str, object]:
    """Rebuild features with one changed result and compare earlier rows.

    Returns a serializable report.  The changed match's own feature row and all
    rows on or before its date must be byte-identical; at least one later row
    should change, proving the override actually affected the walk-forward.
    """
    changed = [
        match
        for match in matches
        if match.game_id == override_match_id
    ]
    if not changed:
        raise ValueError(f"override match {override_match_id} not found")
    changed_match = changed[0]
    override_rows = build_features(
        matches, result_override={override_match_id: override_score}
    )
    base_by_id = {row.match.game_id: row for row in base_rows}
    override_by_id = {row.match.game_id: row for row in override_rows}

    unchanged_before = True
    unchanged_same_day = True
    changed_later = 0
    for game_id, base in base_by_id.items():
        other = override_by_id[game_id]
        if base.match.match_date < changed_match.match_date:
            unchanged_before = unchanged_before and base.features == other.features
        elif base.match.match_date == changed_match.match_date:
            unchanged_same_day = unchanged_same_day and base.features == other.features
        else:
            if base.features != other.features:
                changed_later += 1

    target = base_by_id[override_match_id]
    return {
        "overrideMatchId": str(override_match_id),
        "overrideDate": changed_match.match_date,
        "targetFeaturesUnchanged": target.features == override_by_id[override_match_id].features,
        "earlierRowsUnchanged": unchanged_before,
        "sameDayRowsUnchanged": unchanged_same_day,
        "laterRowsChanged": changed_later,
    }
