"""Validation for the frozen replay-forecast JSON v1 contract."""

from __future__ import annotations

import json
import math
from datetime import date
from typing import Any

REQUIRED_TOP_LEVEL = {
    "schemaVersion",
    "modelVersion",
    "source",
    "sourceMatchId",
    "homeTeam",
    "awayTeam",
    "originalMatchDate",
    "featureCutoffDate",
    "probabilities",
    "methodSummary",
    "result",
}
PROBABILITY_KEYS = {"HOME", "DRAW", "AWAY"}
RESULT_KEYS = {"homeScore", "awayScore"}


class ContractError(ValueError):
    pass


def _parse_date(value: Any, field: str) -> date:
    if not isinstance(value, str):
        raise ContractError(f"{field} must be a YYYY-MM-DD string")
    try:
        parsed = date.fromisoformat(value)
    except ValueError as exc:
        raise ContractError(f"{field} is not YYYY-MM-DD: {value!r}") from exc
    if parsed.isoformat() != value:
        raise ContractError(f"{field} is not canonical YYYY-MM-DD: {value!r}")
    return parsed


def _nonempty_string(value: Any, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ContractError(f"{field} must be a nonempty string")
    return value


def _score(value: Any, field: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ContractError(f"{field} must be a nonnegative integer")
    return value


def validate_replay_forecast(
    artifact: dict[str, Any],
    *,
    expected_match: dict[str, Any] | None = None,
    expected_test_match_ids: set[str] | None = None,
    earliest_test_match_id: str | None = None,
) -> None:
    """Raise ContractError unless the artifact satisfies the frozen v1 schema.

    Optional checks bind the artifact to the evaluated dataset:
    * expected_match: the source match's id/date/team names/scores.
    * expected_test_match_ids: the match must be in the held-out test set.
    * earliest_test_match_id: deterministic export check.
    """
    if not isinstance(artifact, dict):
        raise ContractError("artifact must be a JSON object")
    keys = set(artifact)
    if keys != REQUIRED_TOP_LEVEL:
        missing = sorted(REQUIRED_TOP_LEVEL - keys)
        extra = sorted(keys - REQUIRED_TOP_LEVEL)
        raise ContractError(f"top-level keys mismatch; missing={missing}, extra={extra}")

    if artifact["schemaVersion"] != 1:
        raise ContractError("schemaVersion must be the integer 1")
    _nonempty_string(artifact["modelVersion"], "modelVersion")
    _nonempty_string(artifact["source"], "source")
    _nonempty_string(artifact["sourceMatchId"], "sourceMatchId")
    _nonempty_string(artifact["homeTeam"], "homeTeam")
    _nonempty_string(artifact["awayTeam"], "awayTeam")
    _nonempty_string(artifact["methodSummary"], "methodSummary")

    original = _parse_date(artifact["originalMatchDate"], "originalMatchDate")
    cutoff = _parse_date(artifact["featureCutoffDate"], "featureCutoffDate")
    if cutoff >= original:
        raise ContractError("featureCutoffDate must be strictly before originalMatchDate")

    probabilities = artifact["probabilities"]
    if not isinstance(probabilities, dict) or set(probabilities) != PROBABILITY_KEYS:
        raise ContractError("probabilities must contain exactly HOME, DRAW, AWAY")
    values: list[float] = []
    for name in ("HOME", "DRAW", "AWAY"):
        value = probabilities[name]
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ContractError(f"probabilities.{name} must be numeric")
        numeric = float(value)
        if not math.isfinite(numeric):
            raise ContractError(f"probabilities.{name} must be finite")
        if not (0.0 < numeric < 1.0):
            raise ContractError(f"probabilities.{name} must be strictly between 0 and 1")
        values.append(numeric)
    if abs(sum(values) - 1.0) > 1e-6:
        raise ContractError(f"probabilities must sum to 1 within 1e-6, got {sum(values)!r}")

    result = artifact["result"]
    if not isinstance(result, dict) or set(result) != RESULT_KEYS:
        raise ContractError("result must contain exactly homeScore, awayScore")
    home_score = _score(result["homeScore"], "result.homeScore")
    away_score = _score(result["awayScore"], "result.awayScore")

    if expected_match is not None:
        if artifact["sourceMatchId"] != str(expected_match["game_id"]):
            raise ContractError("sourceMatchId does not match the expected held-out match")
        if artifact["originalMatchDate"] != expected_match["match_date"]:
            raise ContractError("originalMatchDate does not match the source match")
        if artifact["homeTeam"] != expected_match["home_team"]:
            raise ContractError("homeTeam does not match the source match")
        if artifact["awayTeam"] != expected_match["away_team"]:
            raise ContractError("awayTeam does not match the source match")
        if home_score != expected_match["home_score"] or away_score != expected_match["away_score"]:
            raise ContractError("result does not match the source match's final score")

    if expected_test_match_ids is not None:
        if artifact["sourceMatchId"] not in expected_test_match_ids:
            raise ContractError("sourceMatchId is not in the held-out test set")
    if earliest_test_match_id is not None:
        if artifact["sourceMatchId"] != earliest_test_match_id:
            raise ContractError(
                f"forecast must use the earliest eligible held-out match "
                f"{earliest_test_match_id!r}, not {artifact['sourceMatchId']!r}"
            )


def load_and_validate(path: str, **kwargs: Any) -> dict[str, Any]:
    with open(path, "r", encoding="utf-8") as handle:
        # json.loads accepts NaN by default; the finite checks above reject it.
        artifact = json.load(handle)
    validate_replay_forecast(artifact, **kwargs)
    return artifact
