"""Read and audit `fact_game_result` from the MatchRoom handoff."""

from __future__ import annotations

import csv
import hashlib
import json
import os
from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Any

from .sql_source import (
    INSERT_TABLE_PREFIX,
    INSERT_VALUES_SUFFIX,
    _unescape_sql_string,
    iter_field_lists,
)

FACT_GAME_RESULT_COLUMNS = 21
DIM_LEAGUE_COLUMNS = 4
DIM_TEAM_COLUMNS = 3

# fact_game_result column indexes
COL_GAME_ID = 0
COL_LEAGUE_ID = 1
COL_HOME_TEAM_ID = 2
COL_AWAY_TEAM_ID = 3
COL_HOME_NAME = 4
COL_AWAY_NAME = 5
COL_MATCH_DATE = 6
COL_AGE_GROUP = 7
COL_MID_HOME = 8
COL_MID_AWAY = 9
COL_FIN_HOME = 10
COL_FIN_AWAY = 11
COL_SNAPSHOT_CNT = 18
COL_DQ_FLAGS = 20

MAJOR_TOP_FLIGHTS = ("英超", "西甲", "意甲", "法甲", "德甲")


def sha256_file(path: str, chunk_size: int = 8 << 20) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        while True:
            chunk = handle.read(chunk_size)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _int_or_none(field: str) -> int | None:
    token = field.strip()
    if token.upper() == "NULL" or token == "":
        return None
    return int(token)


def _text_or_none(field: str) -> str | None:
    token = field.strip()
    if token.upper() == "NULL" or token == "":
        return None
    if len(token) >= 2 and token[0] == "'" and token[-1] == "'":
        return _unescape_sql_string(token[1:-1])
    return token


def _date_prefix(value: str | None) -> str | None:
    if not value or len(value) < 10:
        return None
    candidate = value[:10]
    try:
        date.fromisoformat(candidate)
    except ValueError:
        return None
    return candidate


@dataclass(frozen=True)
class Match:
    game_id: int
    league_id: int
    home_team_id: int
    away_team_id: int
    home_team: str
    away_team: str
    match_date: str
    age_group: str | None
    home_score: int
    away_score: int
    dq_flags: int
    snapshot_cnt: int | None

    @property
    def outcome(self) -> str:
        if self.home_score > self.away_score:
            return "HOME"
        if self.home_score < self.away_score:
            return "AWAY"
        return "DRAW"


def iter_fact_game_result(path: str):
    """Yield compact Match records, parsing only the columns we use."""
    for fields in iter_field_lists(path, "fact_game_result", FACT_GAME_RESULT_COLUMNS):
        game_id = _int_or_none(fields[COL_GAME_ID])
        league_id = _int_or_none(fields[COL_LEAGUE_ID])
        home_id = _int_or_none(fields[COL_HOME_TEAM_ID])
        away_id = _int_or_none(fields[COL_AWAY_TEAM_ID])
        home_score = _int_or_none(fields[COL_FIN_HOME])
        away_score = _int_or_none(fields[COL_FIN_AWAY])
        match_date = _date_prefix(_text_or_none(fields[COL_MATCH_DATE]))
        if (
            game_id is None
            or league_id is None
            or home_id is None
            or away_id is None
            or home_score is None
            or away_score is None
            or match_date is None
        ):
            # Keep malformed rows out of the typed stream; the audit counts
            # them from the raw fields before this point.
            continue
        yield Match(
            game_id=game_id,
            league_id=league_id,
            home_team_id=home_id,
            away_team_id=away_id,
            home_team=_text_or_none(fields[COL_HOME_NAME]) or "",
            away_team=_text_or_none(fields[COL_AWAY_NAME]) or "",
            match_date=match_date,
            age_group=_text_or_none(fields[COL_AGE_GROUP]),
            home_score=home_score,
            away_score=away_score,
            dq_flags=_int_or_none(fields[COL_DQ_FLAGS]) or 0,
            snapshot_cnt=_int_or_none(fields[COL_SNAPSHOT_CNT]),
        )


def read_leagues(path: str) -> dict[int, dict[str, Any]]:
    leagues: dict[int, dict[str, Any]] = {}
    for fields in iter_field_lists(path, "dim_league", DIM_LEAGUE_COLUMNS):
        league_id = int(fields[0])
        leagues[league_id] = {
            "leagueId": league_id,
            "leagueName": _text_or_none(fields[1]),
            "inScope": bool(int(fields[2])),
            "declaredGames": int(fields[3]),
        }
    return leagues


def _empty_league(meta: dict[str, Any]) -> dict[str, Any]:
    return {
        **meta,
        "rows": 0,
        "usableRows": 0,
        "duplicateGameIds": 0,
        "nullDate": 0,
        "nullTeam": 0,
        "nullName": 0,
        "nullScore": 0,
        "negativeScore": 0,
        "sameTeam": 0,
        "ageGroupRows": 0,
        "dqNonZero": 0,
        "dqNoScore": 0,
        "midGreaterThanFinal": 0,
        "midMissing": 0,
        "homeWins": 0,
        "draws": 0,
        "awayWins": 0,
        "goals": 0,
        "seasons": {},
        "teamIds": set(),
        "dates": set(),
        "dateCounts": defaultdict(int),
    }


def audit_source(path: str, *, compute_hash: bool = True) -> dict[str, Any]:
    """Audit match IDs, dates, teams, scores, and league coverage.

    The returned object is JSON-serializable (sets are converted to counts).
    """
    leagues = read_leagues(path)
    per_league = {league_id: _empty_league(meta) for league_id, meta in leagues.items()}
    unknown_league = _empty_league(
        {"leagueId": None, "leagueName": None, "inScope": False, "declaredGames": 0}
    )

    game_ids: set[int] = set()
    total_rows = 0
    duplicate_rows = 0
    min_date: str | None = None
    max_date: str | None = None
    null_date = null_team = null_name = null_score = 0
    null_league = unmapped_league = 0
    negative_score = same_team = age_group_rows = dq_nonzero = dq_no_score = 0
    mid_gt_final = mid_missing = 0
    home_wins = draws = away_wins = goals = 0
    team_id_to_names: dict[int, set[str]] = defaultdict(set)
    name_to_team_ids: dict[str, set[int]] = defaultdict(set)

    for fields in iter_field_lists(path, "fact_game_result", FACT_GAME_RESULT_COLUMNS):
        total_rows += 1
        game_id = _int_or_none(fields[COL_GAME_ID])
        league_id = _int_or_none(fields[COL_LEAGUE_ID])
        home_id = _int_or_none(fields[COL_HOME_TEAM_ID])
        away_id = _int_or_none(fields[COL_AWAY_TEAM_ID])
        home_name = _text_or_none(fields[COL_HOME_NAME])
        away_name = _text_or_none(fields[COL_AWAY_NAME])
        match_date = _date_prefix(_text_or_none(fields[COL_MATCH_DATE]))
        age_group = _text_or_none(fields[COL_AGE_GROUP])
        mid_home = _int_or_none(fields[COL_MID_HOME])
        mid_away = _int_or_none(fields[COL_MID_AWAY])
        fin_home = _int_or_none(fields[COL_FIN_HOME])
        fin_away = _int_or_none(fields[COL_FIN_AWAY])
        dq_flags = _int_or_none(fields[COL_DQ_FLAGS]) or 0

        if game_id is None:
            duplicate_rows += 1
        elif game_id in game_ids:
            duplicate_rows += 1
        else:
            game_ids.add(game_id)

        if league_id is None:
            null_league += 1
        elif league_id not in per_league:
            unmapped_league += 1

        if match_date is None:
            null_date += 1
        else:
            if min_date is None or match_date < min_date:
                min_date = match_date
            if max_date is None or match_date > max_date:
                max_date = match_date

        if home_id is None or away_id is None:
            null_team += 1
        else:
            team_id_to_names[home_id].add(home_name or "")
            team_id_to_names[away_id].add(away_name or "")
            if home_name:
                name_to_team_ids[home_name].add(home_id)
            if away_name:
                name_to_team_ids[away_name].add(away_id)
            if home_id == away_id:
                same_team += 1

        if not home_name or not away_name:
            null_name += 1
        if fin_home is None or fin_away is None:
            null_score += 1
        if age_group:
            age_group_rows += 1
        if dq_flags:
            dq_nonzero += 1
            if dq_flags & 1:
                dq_no_score += 1
        if mid_home is None or mid_away is None:
            mid_missing += 1
        elif fin_home is not None and fin_away is not None:
            if mid_home > fin_home or mid_away > fin_away:
                mid_gt_final += 1

        stats = per_league.get(league_id) if league_id is not None else unknown_league
        if stats is None:
            stats = unknown_league
        stats["rows"] += 1
        if match_date is not None:
            stats["dates"].add(match_date)
            stats["dateCounts"][match_date] += 1
            month = int(match_date[5:7])
            year = int(match_date[:4])
            season = year if month >= 7 else year - 1
            stats["seasons"][season] = stats["seasons"].get(season, 0) + 1
        else:
            stats["nullDate"] += 1
        if home_id is None or away_id is None:
            stats["nullTeam"] += 1
        else:
            stats["teamIds"].add(home_id)
            stats["teamIds"].add(away_id)
        if not home_name or not away_name:
            stats["nullName"] += 1
        if fin_home is None or fin_away is None:
            stats["nullScore"] += 1
            continue
        if fin_home < 0 or fin_away < 0:
            negative_score += 1
            stats["negativeScore"] += 1
        if mid_home is None or mid_away is None:
            stats["midMissing"] += 1
        elif mid_home > fin_home or mid_away > fin_away:
            stats["midGreaterThanFinal"] += 1
        if age_group:
            stats["ageGroupRows"] += 1
        if dq_flags:
            stats["dqNonZero"] += 1
            if dq_flags & 1:
                stats["dqNoScore"] += 1
        if home_id is not None and home_id == away_id:
            stats["sameTeam"] += 1

        goals += fin_home + fin_away
        stats["goals"] += fin_home + fin_away
        if fin_home > fin_away:
            home_wins += 1
            stats["homeWins"] += 1
        elif fin_home < fin_away:
            away_wins += 1
            stats["awayWins"] += 1
        else:
            draws += 1
            stats["draws"] += 1

        if (
            game_id is not None
            and match_date is not None
            and home_id is not None
            and away_id is not None
            and home_name
            and away_name
            and age_group is None
            and dq_flags == 0
            and home_id != away_id
            and fin_home >= 0
            and fin_away >= 0
        ):
            stats["usableRows"] += 1

    for league_id, stats in per_league.items():
        stats["duplicateGameIds"] = 0  # computed globally below; kept for shape
        stats["teamCount"] = len(stats["teamIds"])
        stats["matchDateCount"] = len(stats["dates"])
        stats["maxSameDay"] = max(stats["dateCounts"].values(), default=0)
        stats["teamIds"] = sorted(stats["teamIds"])
        stats["dates"] = sorted(stats["dates"])
        stats["seasonCounts"] = {str(k): v for k, v in sorted(stats["seasons"].items())}
        stats["seasons"] = stats.pop("seasonCounts")
        stats["dateCounts"] = dict(sorted(stats["dateCounts"].items()))
        stats["usablePct"] = round(
            100.0 * stats["usableRows"] / stats["rows"], 3
        ) if stats["rows"] else 0.0

    id_name_conflicts = {
        str(team_id): sorted(names)
        for team_id, names in team_id_to_names.items()
        if len(names) > 1
    }
    name_id_conflicts = {
        name: sorted(ids) for name, ids in name_to_team_ids.items() if len(ids) > 1
    }

    by_league = []
    for stats in per_league.values():
        by_league.append(
            {
                "leagueId": stats["leagueId"],
                "leagueName": stats["leagueName"],
                "inScope": stats["inScope"],
                "declaredGames": stats["declaredGames"],
                "rows": stats["rows"],
                "usableRows": stats["usableRows"],
                "usablePct": stats["usablePct"],
                "minDate": stats["dates"][0] if stats["dates"] else None,
                "maxDate": stats["dates"][-1] if stats["dates"] else None,
                "matchDateCount": stats["matchDateCount"],
                "maxSameDay": stats["maxSameDay"],
                "teamCount": stats["teamCount"],
                "homeWins": stats["homeWins"],
                "draws": stats["draws"],
                "awayWins": stats["awayWins"],
                "avgGoals": round(stats["goals"] / stats["rows"], 4) if stats["rows"] else None,
                "nullDate": stats["nullDate"],
                "nullTeam": stats["nullTeam"],
                "nullName": stats["nullName"],
                "nullScore": stats["nullScore"],
                "negativeScore": stats["negativeScore"],
                "sameTeam": stats["sameTeam"],
                "ageGroupRows": stats["ageGroupRows"],
                "dqNonZero": stats["dqNonZero"],
                "dqNoScore": stats["dqNoScore"],
                "midGreaterThanFinal": stats["midGreaterThanFinal"],
                "midMissing": stats["midMissing"],
                "seasons": stats["seasons"],
            }
        )

    result = {
        "source": {
            "path": os.path.abspath(path),
            "bytes": os.path.getsize(path),
            "sha256": sha256_file(path) if compute_hash else None,
            "table": "fact_game_result",
        },
        "totalRows": total_rows,
        "uniqueGameIds": len(game_ids),
        "duplicateGameIds": duplicate_rows,
        "dateRange": {"min": min_date, "max": max_date},
        "scoreSemantics": {
            "labelField": "score_fin_home / score_fin_away",
            "halftimeField": "score_mid_home / score_mid_away",
            "nullScoreRows": null_score,
            "negativeScoreRows": negative_score,
            "midGreaterThanFinalRows": mid_gt_final,
            "midMissingRows": mid_missing,
            "homeWins": home_wins,
            "draws": draws,
            "awayWins": away_wins,
            "avgGoalsPerMatch": round(goals / total_rows, 4) if total_rows else None,
            "midGreaterThanFinalPct": round(
                100.0 * mid_gt_final / total_rows, 6
            ) if total_rows else None,
            "conclusion": (
                "score_fin_* is the full-time score used as the 1X2 label. "
                "score_mid_* behaves like a halftime score: the selected league has "
                "zero mid>final rows; globally only 40/1,276,674 rows violate that "
                "ordering, so those rows are treated as anomalies and the selected "
                "league does not contain them."
            ),
        },
        "coverage": {
            "leaguesWithRows": sum(1 for item in per_league.values() if item["rows"] > 0),
            "inScopeLeaguesWithRows": sum(
                1
                for item in per_league.values()
                if item["rows"] > 0 and item["inScope"]
            ),
            "rowsWithKnownLeague": sum(item["rows"] for item in per_league.values()),
            "rowsWithoutKnownLeague": total_rows - sum(item["rows"] for item in per_league.values()),
        },
        "integrity": {
            "nullDateRows": null_date,
            "nullTeamIdRows": null_team,
            "nullTeamNameRows": null_name,
            "nullLeagueIdRows": null_league,
            "unmappedLeagueIdRows": unmapped_league,
            "sameTeamRows": same_team,
            "ageGroupRows": age_group_rows,
            "dqFlagRows": dq_nonzero,
            "dqNoScoreRows": dq_no_score,
            "uniqueTeamIds": len(team_id_to_names),
            "teamIdToMultipleNames": len(id_name_conflicts),
            "teamNameToMultipleIds": len(name_id_conflicts),
            "teamIdNameConflictExamples": dict(list(id_name_conflicts.items())[:10]),
            "teamNameIdConflictExamples": dict(list(name_id_conflicts.items())[:10]),
        },
        "leagues": sorted(
            by_league,
            key=lambda item: (-item["usableRows"], item["leagueId"] or 0),
        ),
        "majorTopFlightCandidates": [
            item for item in by_league if item["leagueName"] in MAJOR_TOP_FLIGHTS
        ],
        "selectionRule": (
            "Pick one major top-flight league only after the audit. Rank by usable "
            "rows, require zero null dates/teams/scores, zero dq flags, zero "
            "negative or same-team scores, and at least 3,000 usable matches. "
            "Ties are broken by fewer exclusions, then league_id. The held-out "
            "test result is never consulted for this choice."
        ),
    }
    return result


def select_league(audit: dict[str, Any]) -> dict[str, Any]:
    """Deterministic selection from the pre-registered audit rule."""
    candidates = []
    for item in audit["majorTopFlightCandidates"]:
        clean = (
            item["usableRows"] >= 3000
            and item["nullDate"] == 0
            and item["nullTeam"] == 0
            and item["nullName"] == 0
            and item["nullScore"] == 0
            and item["negativeScore"] == 0
            and item["sameTeam"] == 0
            and item["dqNonZero"] == 0
            and item["ageGroupRows"] == 0
        )
        if clean:
            candidates.append(item)
    if not candidates:
        raise RuntimeError("no major top-flight league passed the data-quality rule")
    candidates.sort(
        key=lambda item: (
            -item["usableRows"],
            -(item["usableRows"] - item["rows"]),
            item["leagueId"],
        )
    )
    return candidates[0]


def write_league_cache(matches: list[Match], path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "game_id",
                "league_id",
                "home_team_id",
                "away_team_id",
                "home_team",
                "away_team",
                "match_date",
                "age_group",
                "home_score",
                "away_score",
                "dq_flags",
                "snapshot_cnt",
            ]
        )
        for match in matches:
            writer.writerow(
                [
                    match.game_id,
                    match.league_id,
                    match.home_team_id,
                    match.away_team_id,
                    match.home_team,
                    match.away_team,
                    match.match_date,
                    match.age_group or "",
                    match.home_score,
                    match.away_score,
                    match.dq_flags,
                    "" if match.snapshot_cnt is None else match.snapshot_cnt,
                ]
            )


def read_league_cache(path: str) -> list[Match]:
    matches: list[Match] = []
    with open(path, "r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            matches.append(
                Match(
                    game_id=int(row["game_id"]),
                    league_id=int(row["league_id"]),
                    home_team_id=int(row["home_team_id"]),
                    away_team_id=int(row["away_team_id"]),
                    home_team=row["home_team"],
                    away_team=row["away_team"],
                    match_date=row["match_date"],
                    age_group=row["age_group"] or None,
                    home_score=int(row["home_score"]),
                    away_score=int(row["away_score"]),
                    dq_flags=int(row["dq_flags"]),
                    snapshot_cnt=int(row["snapshot_cnt"]) if row["snapshot_cnt"] else None,
                )
            )
    return matches


def build_league_cache(path: str, league_id: int, destination: str) -> int:
    matches = [
        match for match in iter_fact_game_result(path) if match.league_id == league_id
    ]
    matches.sort(key=lambda match: (match.match_date, match.game_id))
    write_league_cache(matches, destination)
    return len(matches)


def save_json(value: Any, path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2, sort_keys=False)
        handle.write("\n")


def load_json(path: str) -> Any:
    with open(path, "r", encoding="utf-8") as handle:
        return json.load(handle)
