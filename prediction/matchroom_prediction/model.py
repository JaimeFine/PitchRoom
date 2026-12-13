"""Small, dependency-free multiclass models and metrics.

The environment for the offline pipeline is the stock Python 3.10 interpreter
(no numpy/scipy/sklearn), so the candidate is a from-scratch multinomial
logistic regression fitted with full-batch gradient descent.  The dataset is
small enough (a few thousand matches) for this to be reproducible and fast.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass
from typing import Iterable, Sequence

from .features import OUTCOMES

EPS = 1e-15
PROBABILITY_FLOOR = 1e-6


def softmax(logits: Sequence[float]) -> list[float]:
    largest = max(logits)
    exps = [math.exp(value - largest) for value in logits]
    total = sum(exps)
    return [value / total for value in exps]


def dot(weights: Sequence[float], values: Sequence[float]) -> float:
    total = 0.0
    for weight, value in zip(weights, values):
        total += weight * value
    return total


def _with_intercept(row: Sequence[float]) -> list[float]:
    return [1.0, *row]


def clip_probabilities(probabilities: Sequence[float]) -> list[float]:
    """Make a probability vector finite, strictly inside (0, 1), sum 1."""
    values = [float(value) for value in probabilities]
    if not values or any(not math.isfinite(value) or value < 0 for value in values):
        raise ValueError(f"invalid probabilities: {probabilities!r}")
    total = sum(values)
    if total <= 0:
        raise ValueError("probabilities sum to zero")
    values = [value / total for value in values]
    values = [min(max(value, PROBABILITY_FLOOR), 1.0 - PROBABILITY_FLOOR) for value in values]
    total = sum(values)
    values = [value / total for value in values]
    # Renormalization after the floor cannot push a value outside the bounds
    # for three classes, but assert it so a future change cannot silently break
    # the frozen JSON contract.
    for value in values:
        if not (0.0 < value < 1.0) or not math.isfinite(value):
            raise AssertionError(f"clipping produced invalid probability {value!r}")
    if abs(sum(values) - 1.0) > 1e-12:
        raise AssertionError("clipping did not preserve normalization")
    return values


class SmoothedPrior:
    """Training-only H/D/A frequency baseline with Dirichlet smoothing."""

    def __init__(self, alpha: float = 1.0) -> None:
        self.alpha = float(alpha)
        self.probabilities: tuple[float, ...] = (1 / 3, 1 / 3, 1 / 3)
        self.counts: tuple[int, int, int] = (0, 0, 0)

    def fit(self, labels: Sequence[int]) -> "SmoothedPrior":
        counts = [0, 0, 0]
        for label in labels:
            if label not in (0, 1, 2):
                raise ValueError(f"invalid class label {label!r}")
            counts[label] += 1
        total = len(labels)
        if total == 0:
            raise ValueError("cannot fit prior on zero rows")
        probabilities = [
            (count + self.alpha) / (total + 3.0 * self.alpha) for count in counts
        ]
        self.counts = tuple(counts)  # type: ignore[assignment]
        self.probabilities = tuple(probabilities)
        return self

    def predict_proba(self, count: int) -> list[list[float]]:
        return [list(self.probabilities) for _ in range(count)]


@dataclass
class TrainingReport:
    epochs: int
    final_loss: float
    converged: bool
    loss_history: list[float]


class MultinomialLogistic:
    """Multinomial logistic regression with L2 regularization."""

    def __init__(
        self,
        *,
        l2: float = 0.1,
        learning_rate: float = 0.6,
        epochs: int = 700,
        tolerance: float = 1e-8,
    ) -> None:
        self.l2 = float(l2)
        self.learning_rate = float(learning_rate)
        self.epochs = int(epochs)
        self.tolerance = float(tolerance)
        self.weights: list[list[float]] | None = None
        self.report: TrainingReport | None = None

    def fit(self, features: Sequence[Sequence[float]], labels: Sequence[int]) -> "MultinomialLogistic":
        if len(features) != len(labels) or not features:
            raise ValueError("features and labels must be non-empty and equal length")
        labels = list(labels)
        if any(label not in (0, 1, 2) for label in labels):
            raise ValueError("labels must be 0, 1, or 2 in HOME, DRAW, AWAY order")

        rows = [_with_intercept(row) for row in features]
        width = len(rows[0])
        if any(len(row) != width for row in rows):
            raise ValueError("ragged feature matrix")
        weights = [[0.0] * width for _ in range(3)]
        count = len(rows)
        history: list[float] = []
        converged = False
        epoch = 0

        for epoch in range(1, self.epochs + 1):
            gradients = [[0.0] * width for _ in range(3)]
            loss = 0.0
            for row, label in zip(rows, labels):
                logits = [dot(weights[class_index], row) for class_index in range(3)]
                largest = max(logits)
                exps = [math.exp(value - largest) for value in logits]
                total = sum(exps)
                probabilities = [value / total for value in exps]
                loss -= math.log(max(probabilities[label], EPS))
                for class_index in range(3):
                    error = probabilities[class_index] - (1.0 if class_index == label else 0.0)
                    gradient = gradients[class_index]
                    for column in range(width):
                        gradient[column] += error * row[column]

            loss /= count
            history.append(loss)
            largest_change = 0.0
            for class_index in range(3):
                gradient = gradients[class_index]
                for column in range(width):
                    value = gradient[column] / count
                    if column > 0:
                        value += self.l2 * weights[class_index][column]
                    change = self.learning_rate * value
                    weights[class_index][column] -= change
                    largest_change = max(largest_change, abs(change))

            if epoch > 50 and largest_change < self.tolerance:
                converged = True
                break

        self.weights = weights
        self.report = TrainingReport(
            epochs=epoch,
            final_loss=history[-1] if history else float("nan"),
            converged=converged,
            loss_history=history,
        )
        return self

    def predict_proba(self, features: Sequence[Sequence[float]]) -> list[list[float]]:
        if self.weights is None:
            raise RuntimeError("model is not fitted")
        result: list[list[float]] = []
        for row in features:
            values = _with_intercept(row)
            logits = [dot(weights, values) for weights in self.weights]
            result.append(softmax(logits))
        return result

    def predict(self, features: Sequence[Sequence[float]]) -> list[str]:
        return [
            OUTCOMES[max(range(3), key=lambda index: probabilities[index])]
            for probabilities in self.predict_proba(features)
        ]


def log_loss(labels: Sequence[int], probabilities: Sequence[Sequence[float]]) -> float:
    if len(labels) != len(probabilities) or not labels:
        raise ValueError("labels and probabilities must be non-empty and equal length")
    total = 0.0
    for label, row in zip(labels, probabilities):
        if len(row) != 3:
            raise ValueError("each probability row must have three entries")
        total -= math.log(max(row[label], EPS))
    return total / len(labels)


def accuracy(labels: Sequence[int], probabilities: Sequence[Sequence[float]]) -> float:
    if not labels:
        raise ValueError("empty labels")
    correct = 0
    for label, row in zip(labels, probabilities):
        if max(range(3), key=lambda index: row[index]) == label:
            correct += 1
    return correct / len(labels)


def brier_score(labels: Sequence[int], probabilities: Sequence[Sequence[float]]) -> float:
    total = 0.0
    for label, row in zip(labels, probabilities):
        for index, probability in enumerate(row):
            target = 1.0 if index == label else 0.0
            total += (probability - target) ** 2
    return total / len(labels)


def confusion_matrix(
    labels: Sequence[int], probabilities: Sequence[Sequence[float]]
) -> list[list[int]]:
    matrix = [[0, 0, 0] for _ in range(3)]
    for label, row in zip(labels, probabilities):
        predicted = max(range(3), key=lambda index: row[index])
        matrix[label][predicted] += 1
    return matrix


def per_class_metrics(
    labels: Sequence[int], probabilities: Sequence[Sequence[float]]
) -> dict[str, dict[str, float]]:
    predicted = [max(range(3), key=lambda index: row[index]) for row in probabilities]
    result: dict[str, dict[str, float]] = {}
    for class_index, name in enumerate(OUTCOMES):
        tp = sum(1 for label, pred in zip(labels, predicted) if label == class_index and pred == class_index)
        fp = sum(1 for label, pred in zip(labels, predicted) if label != class_index and pred == class_index)
        fn = sum(1 for label, pred in zip(labels, predicted) if label == class_index and pred != class_index)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        result[name] = {
            "precision": round(precision, 6),
            "recall": round(recall, 6),
            "f1": round(f1, 6),
            "support": tp + fn,
        }
    return result


def evaluate(labels: Sequence[int], probabilities: Sequence[Sequence[float]]) -> dict[str, object]:
    return {
        "logLoss": round(log_loss(labels, probabilities), 6),
        "accuracy": round(accuracy(labels, probabilities), 6),
        "brier": round(brier_score(labels, probabilities), 6),
        "confusionMatrix": confusion_matrix(labels, probabilities),
        "perClass": per_class_metrics(labels, probabilities),
        "n": len(labels),
    }


def tune_prior(
    labels_train: Sequence[int],
    labels_validation: Sequence[int],
    alphas: Iterable[float],
) -> tuple[SmoothedPrior, list[dict[str, float]]]:
    rows: list[dict[str, float]] = []
    best: SmoothedPrior | None = None
    best_loss = float("inf")
    for alpha in alphas:
        model = SmoothedPrior(alpha).fit(labels_train)
        probabilities = model.predict_proba(len(labels_validation))
        loss = log_loss(labels_validation, probabilities)
        rows.append({"alpha": float(alpha), "validationLogLoss": round(loss, 6)})
        if loss < best_loss:
            best_loss = loss
            best = model
    assert best is not None
    return best, rows


def tune_logistic(
    features_train: Sequence[Sequence[float]],
    labels_train: Sequence[int],
    features_validation: Sequence[Sequence[float]],
    labels_validation: Sequence[int],
    lambdas: Iterable[float],
    *,
    epochs: int = 700,
    learning_rate: float = 0.6,
) -> tuple[MultinomialLogistic, list[dict[str, float]]]:
    rows: list[dict[str, float]] = []
    best: MultinomialLogistic | None = None
    best_loss = float("inf")
    for l2 in lambdas:
        model = MultinomialLogistic(
            l2=l2, epochs=epochs, learning_rate=learning_rate
        ).fit(features_train, labels_train)
        probabilities = model.predict_proba(features_validation)
        loss = log_loss(labels_validation, probabilities)
        report = model.report
        rows.append(
            {
                "l2": float(l2),
                "epochsRun": report.epochs if report else None,
                "trainLogLoss": round(report.final_loss, 6) if report else None,
                "validationLogLoss": round(loss, 6),
                "validationAccuracy": round(accuracy(labels_validation, probabilities), 6),
            }
        )
        if loss < best_loss:
            best_loss = loss
            best = model
    assert best is not None
    return best, rows


def bootstrap_log_loss_difference(
    labels: Sequence[int],
    probabilities_a: Sequence[Sequence[float]],
    probabilities_b: Sequence[Sequence[float]],
    *,
    samples: int = 2000,
    seed: int = 20261212,
) -> dict[str, float]:
    """Paired bootstrap CI for logloss(A) - logloss(B)."""
    differences = [
        -math.log(max(row_a[label], EPS)) + math.log(max(row_b[label], EPS))
        for label, row_a, row_b in zip(labels, probabilities_a, probabilities_b)
    ]
    rng = random.Random(seed)
    count = len(differences)
    estimates = []
    for _ in range(samples):
        total = 0.0
        for _ in range(count):
            total += differences[rng.randrange(count)]
        estimates.append(total / count)
    estimates.sort()
    mean = sum(differences) / count
    return {
        "meanDifference": round(mean, 6),
        "ci95Low": round(estimates[int(0.025 * samples)], 6),
        "ci95High": round(estimates[int(0.975 * samples) - 1], 6),
        "bootstrapSamples": samples,
        "seed": seed,
    }
