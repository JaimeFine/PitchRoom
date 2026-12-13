"""End-to-end audit -> features -> tune -> test -> export pipeline."""

from __future__ import annotations

import csv
import json
import os
import platform
from collections import Counter
from pathlib import Path
from typing import Any

from .contract import validate_replay_forecast
from .dataset import (
    MAJOR_TOP_FLIGHTS,
    Match,
    audit_source,
    build_league_cache,
    read_league_cache,
    save_json,
    select_league,
    sha256_file,
)
from .features import (
    FEATURE_NAMES,
    OUTCOMES,
    FeatureRow,
    TEST_START,
    TRAIN_END,
    VALIDATION_END,
    build_features,
    find_leakage_probe,
    labels,
    scaled_features,
    standardizer,
    verify_no_lookahead,
)
from .model import (
    MultinomialLogistic,
    bootstrap_log_loss_difference,
    clip_probabilities,
    evaluate,
    tune_logistic,
    tune_prior,
)

PREDICTION_DIR = Path(__file__).resolve().parents[1]
ARTIFACTS_DIR = PREDICTION_DIR / "artifacts"
DATA_DIR = PREDICTION_DIR / "data"

ALPHAS = (0.1, 0.5, 1.0, 2.0, 5.0, 10.0, 20.0, 50.0, 100.0, 200.0, 300.0, 500.0, 750.0, 1000.0)
LAMBDAS = (0.0001, 0.001, 0.01, 0.1, 1.0)
EPOCHS = 700
MODEL_VERSION_CANDIDATE = "seriea-elo-form-logreg-v1"
MODEL_VERSION_BASELINE = "seriea-smoothed-prior-v1"


def default_source() -> str:
    candidate = os.environ.get("MATCHROOM_SOURCE_SQL")
    if candidate and Path(candidate).is_file():
        return candidate
    raise FileNotFoundError("Pass --source <authorized handoff SQL> or set MATCHROOM_SOURCE_SQL.")

def _date_range(rows: list[FeatureRow]) -> dict[str, str | None]:
    if not rows:
        return {"min": None, "max": None}
    return {"min": rows[0].match.match_date, "max": rows[-1].match.match_date}


def _split_summary(rows: list[FeatureRow]) -> dict[str, Any]:
    summary: dict[str, Any] = {}
    for split in ("train", "validation", "test"):
        part = [row for row in rows if row.split == split]
        summary[split] = {
            "n": len(part),
            **_date_range(part),
            "outcomes": dict(Counter(row.match.outcome for row in part)),
        }
    return summary


def _exclusion_counts(matches: list[Match]) -> tuple[list[Match], dict[str, int]]:
    reasons: Counter[str] = Counter()
    eligible: list[Match] = []
    for match in matches:
        if not match.match_date:
            reasons["missing_or_invalid_date"] += 1
        elif match.home_score < 0 or match.away_score < 0:
            reasons["negative_score"] += 1
        elif match.home_team_id == match.away_team_id:
            reasons["same_team_id"] += 1
        elif not match.home_team or not match.away_team:
            reasons["missing_team_name"] += 1
        elif match.age_group:
            reasons["age_group_not_senior"] += 1
        elif match.dq_flags:
            reasons["dq_flags_nonzero"] += 1
        else:
            eligible.append(match)
    return eligible, dict(reasons)


def _assert_chronology(rows: list[FeatureRow]) -> None:
    train = [row.match.match_date for row in rows if row.split == "train"]
    validation = [row.match.match_date for row in rows if row.split == "validation"]
    test = [row.match.match_date for row in rows if row.split == "test"]
    if not train or not validation or not test:
        raise RuntimeError("all three chronological splits must be non-empty")
    if max(train) > TRAIN_END:
        raise RuntimeError("train split crosses TRAIN_END")
    if min(validation) <= TRAIN_END or max(validation) > VALIDATION_END:
        raise RuntimeError("validation split crosses its boundaries")
    if min(test) < TEST_START:
        raise RuntimeError("test split starts before TEST_START")
    if max(train) >= min(validation):
        raise RuntimeError("train and validation overlap")
    if max(validation) >= min(test):
        raise RuntimeError("validation and test overlap")


def _logistic_metrics(model: MultinomialLogistic, rows: list[FeatureRow], means, scales) -> list[list[float]]:
    return model.predict_proba(scaled_features(rows, means, scales))


def _artifact(
    *,
    model_version: str,
    row: FeatureRow,
    probabilities: list[float],
    cutoff_date: str,
    method_summary: str,
) -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "modelVersion": model_version,
        "source": "fact_game_result",
        "sourceMatchId": str(row.match.game_id),
        "homeTeam": row.match.home_team,
        "awayTeam": row.match.away_team,
        "originalMatchDate": row.match.match_date,
        "featureCutoffDate": cutoff_date,
        "probabilities": {
            "HOME": probabilities[0],
            "DRAW": probabilities[1],
            "AWAY": probabilities[2],
        },
        "methodSummary": method_summary,
        "result": {
            "homeScore": row.match.home_score,
            "awayScore": row.match.away_score,
        },
    }


def _write_predictions_csv(
    path: Path,
    test_rows: list[FeatureRow],
    candidate_probs: list[list[float]],
    baseline_probs: list[list[float]],
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "game_id",
                "match_date",
                "home_team",
                "away_team",
                "home_score",
                "away_score",
                "outcome",
                "candidate_home",
                "candidate_draw",
                "candidate_away",
                "candidate_pick",
                "baseline_home",
                "baseline_draw",
                "baseline_away",
                "baseline_pick",
            ]
        )
        for row, candidate, baseline in zip(test_rows, candidate_probs, baseline_probs):
            writer.writerow(
                [
                    row.match.game_id,
                    row.match.match_date,
                    row.match.home_team,
                    row.match.away_team,
                    row.match.home_score,
                    row.match.away_score,
                    row.match.outcome,
                    f"{candidate[0]:.10f}",
                    f"{candidate[1]:.10f}",
                    f"{candidate[2]:.10f}",
                    OUTCOMES[max(range(3), key=lambda index: candidate[index])],
                    f"{baseline[0]:.10f}",
                    f"{baseline[1]:.10f}",
                    f"{baseline[2]:.10f}",
                    OUTCOMES[max(range(3), key=lambda index: baseline[index])],
                ]
            )


def run(
    *,
    source: str | None = None,
    rebuild: bool = False,
    epochs: int = EPOCHS,
    audit_only: bool = False,
) -> dict[str, Any]:
    source_path = os.path.abspath(source or default_source())
    if not os.path.exists(source_path):
        raise FileNotFoundError(source_path)
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    audit_path = ARTIFACTS_DIR / "source-audit.json"
    if rebuild or not audit_path.exists():
        print("auditing fact_game_result ...", flush=True)
        audit = audit_source(source_path)
        save_json(audit, str(audit_path))
    else:
        with open(audit_path, "r", encoding="utf-8") as handle:
            audit = json.load(handle)
        if audit.get("source", {}).get("bytes") != os.path.getsize(source_path):
            raise RuntimeError(
                "source size changed since the audit; rerun with --rebuild"
            )
    selected = select_league(audit)
    league_id = int(selected["leagueId"])
    league_name = str(selected["leagueName"])
    print(f"selected league: {league_name} (id={league_id}, usable={selected['usableRows']})", flush=True)
    if audit_only:
        return {"audit": audit, "selected": selected}

    cache_path = DATA_DIR / f"league_{league_id}_matches.csv"
    if rebuild or not cache_path.exists():
        print(f"building league cache -> {cache_path} ...", flush=True)
        count = build_league_cache(source_path, league_id, str(cache_path))
        print(f"cached {count} matches", flush=True)
    matches = read_league_cache(str(cache_path))
    eligible, exclusions = _exclusion_counts(matches)
    if len(eligible) != selected["usableRows"]:
        raise RuntimeError(
            f"cache has {len(eligible)} eligible matches but audit says "
            f"{selected['usableRows']}; rerun with --rebuild"
        )

    print("building walk-forward features ...", flush=True)
    rows = build_features(eligible)
    _assert_chronology(rows)
    split_summary = _split_summary(rows)
    train = [row for row in rows if row.split == "train"]
    validation = [row for row in rows if row.split == "validation"]
    test = [row for row in rows if row.split == "test"]
    if not test:
        raise RuntimeError("no held-out test rows")

    # Leakage probes: alter one result and prove earlier/same-day features do not move.
    leakage_checks: dict[str, Any] = {}
    probe = find_leakage_probe(rows)
    if probe is not None:
        target, _later = probe
        flipped = (0, 3) if target.match.home_score > target.match.away_score else (3, 0)
        leakage_checks["laterDevelopmentResultPerturbation"] = verify_no_lookahead(
            eligible, rows, target.match.game_id, flipped
        )
    earliest = test[0]
    leakage_checks["earliestTestTargetScorePerturbation"] = verify_no_lookahead(
        eligible,
        rows,
        earliest.match.game_id,
        (0, 3) if earliest.match.home_score > earliest.match.away_score else (3, 0),
    )
    if not all(
        check.get("targetFeaturesUnchanged", False)
        and check.get("earlierRowsUnchanged", False)
        and check.get("sameDayRowsUnchanged", False)
        for check in leakage_checks.values()
    ):
        raise RuntimeError(f"look-ahead leakage check failed: {leakage_checks}")
    if "laterDevelopmentResultPerturbation" in leakage_checks and leakage_checks[
        "laterDevelopmentResultPerturbation"
    ].get("laterRowsChanged", 0) <= 0:
        raise RuntimeError("perturbation did not affect any later row; probe is ineffective")

    print("tuning baseline prior on validation ...", flush=True)
    labels_train = labels(train)
    labels_validation = labels(validation)
    labels_test = labels(test)
    prior, prior_table = tune_prior(labels_train, labels_validation, ALPHAS)
    prior_prob_validation = prior.predict_proba(len(validation))
    prior_prob_test = prior.predict_proba(len(test))
    baseline_validation = evaluate(labels_validation, prior_prob_validation)

    print(f"tuning multinomial logistic on validation ({len(LAMBDAS)} candidates) ...", flush=True)
    means, scales = standardizer(train)
    features_train = scaled_features(train, means, scales)
    features_validation = scaled_features(validation, means, scales)
    features_test = scaled_features(test, means, scales)
    candidate, logistic_table = tune_logistic(
        features_train,
        labels_train,
        features_validation,
        labels_validation,
        LAMBDAS,
        epochs=epochs,
    )
    candidate_prob_validation = _logistic_metrics(candidate, validation, means, scales)
    candidate_prob_test = _logistic_metrics(candidate, test, means, scales)
    candidate_validation = evaluate(labels_validation, candidate_prob_validation)
    candidate_test = evaluate(labels_test, candidate_prob_test)
    baseline_test = evaluate(labels_test, prior_prob_test)

    candidate_wins_validation = candidate_validation["logLoss"] <= baseline_validation["logLoss"]
    candidate_wins_test = candidate_test["logLoss"] <= baseline_test["logLoss"]
    if candidate_wins_validation:
        forecast_source = "candidate"
        forecast_model_version = MODEL_VERSION_CANDIDATE
        forecast_probabilities = candidate_prob_test[0]
        forecast_cutoff = earliest.cutoff_date
        method_summary = (
            "Multinomial logistic regression on pre-match-only features: Elo difference "
            f"(K={20.0:g}, home advantage={60.0:g}), trailing {5}-match points per game and "
            "goal-difference form for home and away, plus prior matches played. Features "
            f"use results strictly before the source date (cutoff {earliest.cutoff_date}); "
            "no same-day results, odds, snapshot counts, or full-season aggregates. "
            f"Fitted on training matches through {max(row.match.match_date for row in train)}."
        )
    else:
        forecast_source = "baseline"
        forecast_model_version = MODEL_VERSION_BASELINE
        forecast_probabilities = prior_prob_test[0]
        forecast_cutoff = max(row.match.match_date for row in train)
        method_summary = (
            "Smoothed training-only Home/Draw/Away frequencies "
            f"(Dirichlet alpha={prior.alpha:g}); no match-specific inputs. "
            f"Fitted on training matches through {forecast_cutoff}."
        )
    if forecast_cutoff is None:
        raise RuntimeError("forecast cutoff is missing")
    if forecast_cutoff >= earliest.match.match_date:
        raise RuntimeError("forecast cutoff does not precede the source match")
    clipped = clip_probabilities(forecast_probabilities)
    artifact = _artifact(
        model_version=forecast_model_version,
        row=earliest,
        probabilities=clipped,
        cutoff_date=forecast_cutoff,
        method_summary=method_summary,
    )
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
        expected_test_match_ids={str(row.match.game_id) for row in test},
        earliest_test_match_id=str(earliest.match.game_id),
    )
    save_json(artifact, str(ARTIFACTS_DIR / "replay-forecast.json"))

    _write_predictions_csv(
        ARTIFACTS_DIR / "test-predictions.csv",
        test,
        candidate_prob_test,
        prior_prob_test,
    )

    difference = bootstrap_log_loss_difference(
        labels_test,
        candidate_prob_test,
        prior_prob_test,
        samples=2000,
        seed=20261212,
    )
    train_range = _date_range(train)
    validation_range = _date_range(validation)
    test_range = _date_range(test)

    evaluation = {
        "schemaVersion": 1,
        "pipeline": {
            "command": "python prediction/run.py --rebuild",
            "pythonVersion": platform.python_version(),
            "dependencies": "Python standard library only (no numpy/scipy/sklearn)",
            "artifacts": {
                "sourceAudit": "prediction/artifacts/source-audit.json",
                "evaluation": "prediction/artifacts/evaluation.json",
                "replayForecast": "prediction/artifacts/replay-forecast.json",
                "testPredictions": "prediction/artifacts/test-predictions.csv",
                "leagueCache": str(cache_path.relative_to(PREDICTION_DIR.parent)),
            },
            "sourceSha256": sha256_file(source_path),
            "cacheSha256": sha256_file(str(cache_path)),
        },
        "source": {
            "path": source_path,
            "bytes": os.path.getsize(source_path),
            "sha256": audit["source"]["sha256"],
            "table": "fact_game_result",
            "rowsTotal": audit["totalRows"],
            "uniqueGameIds": audit["uniqueGameIds"],
            "duplicateGameIds": audit["duplicateGameIds"],
            "dateRange": audit["dateRange"],
            "coverage": audit.get("coverage"),
            "integrity": {
                key: value
                for key, value in audit["integrity"].items()
                if not key.endswith("Examples")
            },
            "scoreSemantics": audit["scoreSemantics"],
        },
        "league": {
            "leagueId": league_id,
            "leagueName": league_name,
            "selectionRule": audit["selectionRule"],
            "majorTopFlightCandidates": [
                {
                    "leagueId": item["leagueId"],
                    "leagueName": item["leagueName"],
                    "rows": item["rows"],
                    "usableRows": item["usableRows"],
                    "minDate": item["minDate"],
                    "maxDate": item["maxDate"],
                    "maxSameDay": item["maxSameDay"],
                    "nullDate": item["nullDate"],
                    "nullScore": item["nullScore"],
                    "dqNonZero": item["dqNonZero"],
                    "ageGroupRows": item["ageGroupRows"],
                }
                for item in audit["majorTopFlightCandidates"]
            ],
            "auditedCandidateNames": list(MAJOR_TOP_FLIGHTS),
        },
        "split": {
            "boundaries": {
                "trainEnd": TRAIN_END,
                "validationStart": "2019-07-01",
                "validationEnd": VALIDATION_END,
                "testStart": TEST_START,
            },
            "ranges": {
                "train": train_range,
                "validation": validation_range,
                "test": test_range,
            },
            "counts": split_summary,
            "exclusions": exclusions,
            "totalCached": len(matches),
            "eligible": len(eligible),
            "chronologicalOrderVerified": True,
        },
        "features": {
            "names": list(FEATURE_NAMES),
            "cutoffPolicy": (
                "All features for a source date D use only results with source date < D. "
                "Results from D update state only after every D match is featurized."
            ),
            "elo": {"start": 1500.0, "k": 20.0, "homeAdvantage": 60.0},
            "formWindow": 5,
            "standardization": {
                "fitOn": "train only",
                "means": [round(value, 10) for value in means],
                "scales": [round(value, 10) for value in scales],
            },
            "excludedInputs": [
                "target match score",
                "same-day results",
                "closing odds",
                "opening odds",
                "snapshot counts",
                "bookmaker counts",
                "full-season aggregates",
            ],
        },
        "validation": {
            "selectionBasis": "multiclass log loss on the validation split only",
            "counts": split_summary["validation"],
            "baseline": {
                "model": "smoothed training-only H/D/A prior",
                "alpha": prior.alpha,
                "countsTrain": list(prior.counts),
                "probabilities": list(prior.probabilities),
                "metrics": baseline_validation,
                "tuning": prior_table,
            },
            "candidate": {
                "model": "multinomial logistic regression",
                "l2": candidate.l2,
                "epochsRun": candidate.report.epochs if candidate.report else None,
                "converged": candidate.report.converged if candidate.report else None,
                "metrics": candidate_validation,
                "tuning": logistic_table,
            },
        },
        "test": {
            "counts": split_summary["test"],
            "primaryMetric": "multiclass log loss (lower is better)",
            "secondaryMetric": "accuracy (higher is better)",
            "baseline": {
                "modelVersion": MODEL_VERSION_BASELINE,
                "metrics": baseline_test,
            },
            "candidate": {
                "modelVersion": MODEL_VERSION_CANDIDATE,
                "metrics": candidate_test,
            },
            "differenceCandidateMinusBaselineLogLoss": difference,
            "testWinner": "candidate" if candidate_wins_test else "baseline",
            "candidateWinsValidation": candidate_wins_validation,
            "candidateWinsTest": candidate_wins_test,
            "honestyNote": (
                "The forecast source was selected on validation log loss before the "
                "test split was scored. The test comparison is reported as-is."
            ),
        },
        "classOrder": {
            "classes": list(OUTCOMES),
            "index": {name: index for index, name in enumerate(OUTCOMES)},
            "labelField": "score_fin_home vs score_fin_away",
        },
        "leakageChecks": leakage_checks,
        "replayForecast": {
            "sourceMatchId": artifact["sourceMatchId"],
            "originalMatchDate": artifact["originalMatchDate"],
            "featureCutoffDate": artifact["featureCutoffDate"],
            "modelVersion": artifact["modelVersion"],
            "forecastSource": forecast_source,
            "probabilities": artifact["probabilities"],
            "result": artifact["result"],
            "earliestEligibleTestMatch": True,
        },
        "model": {
            "candidateVersion": MODEL_VERSION_CANDIDATE,
            "baselineVersion": MODEL_VERSION_BASELINE,
            "candidateWeights": candidate.weights,
            "candidateBiasNote": "weights include the intercept at index 0",
            "candidateTrainingLoss": candidate.report.final_loss if candidate.report else None,
        },
        "limitations": [
            "The model is a deterministic, uncalibrated baseline demonstration, not a betting edge.",
            "The candidate's argmax never selects DRAW on this league; draw probabilities are still scored by log loss.",
            "Only one league and one historical window are evaluated; results do not generalize to other competitions.",
            "Source timestamps are treated as source-calendar dates; no timezone reconstruction is attempted.",
            "The replay forecast is a real held-out historical match, not a live prediction.",
        ],
    }
    save_json(evaluation, str(ARTIFACTS_DIR / "evaluation.json"))

    print("validation:", json.dumps({"baseline": baseline_validation, "candidate": candidate_validation}, ensure_ascii=False))
    print("test:", json.dumps({"baseline": baseline_test, "candidate": candidate_test}, ensure_ascii=False))
    print("replay forecast:", json.dumps(artifact, ensure_ascii=False, indent=2))
    return {"audit": audit, "selected": selected, "evaluation": evaluation, "forecast": artifact}
