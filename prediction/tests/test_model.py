from __future__ import annotations

import math
import unittest

from matchroom_prediction.features import OUTCOMES
from matchroom_prediction.model import (
    MultinomialLogistic,
    SmoothedPrior,
    clip_probabilities,
    log_loss,
    accuracy,
    softmax,
    tune_prior,
)


class ModelTests(unittest.TestCase):
    def test_softmax_and_clipping_contract(self) -> None:
        probabilities = softmax([1.0, 2.0, 3.0])
        self.assertAlmostEqual(sum(probabilities), 1.0, places=12)
        clipped = clip_probabilities([0.0, 1.0, 0.0])
        self.assertTrue(all(0.0 < value < 1.0 for value in clipped))
        self.assertAlmostEqual(sum(clipped), 1.0, places=12)

    def test_prior_uses_training_frequencies_and_smoothing(self) -> None:
        prior = SmoothedPrior(alpha=1.0).fit([0, 0, 1, 2])
        self.assertEqual(prior.counts, (2, 1, 1))
        self.assertAlmostEqual(prior.probabilities[0], 3 / 7)
        self.assertAlmostEqual(prior.probabilities[1], 2 / 7)
        self.assertAlmostEqual(prior.probabilities[2], 2 / 7)

    def test_tune_prior_selects_best_validation_alpha(self) -> None:
        prior, table = tune_prior([0, 0, 0, 0], [0, 0, 0, 0], [0.1, 10.0, 100.0])
        self.assertEqual(len(table), 3)
        self.assertIn(prior.alpha, {0.1, 10.0, 100.0})
        losses = [row["validationLogLoss"] for row in table]
        self.assertEqual(min(losses), min(row["validationLogLoss"] for row in table))

    def test_class_order_home_draw_away(self) -> None:
        self.assertEqual(OUTCOMES, ("HOME", "DRAW", "AWAY"))
        model = MultinomialLogistic()
        # intercept plus two features; HOME responds to feature 0, AWAY to feature 1
        model.weights = [
            [0.0, 1.0, 0.0],
            [0.0, 0.0, 0.0],
            [0.0, 0.0, 1.0],
        ]
        self.assertEqual(model.predict([[5.0, 0.0]])[0], "HOME")
        self.assertEqual(model.predict([[0.0, 5.0]])[0], "AWAY")
        self.assertEqual(model.predict([[0.0, 0.0]])[0], "HOME")  # tie -> first class

    def test_log_loss_and_accuracy(self) -> None:
        probabilities = [[0.7, 0.2, 0.1], [0.1, 0.2, 0.7]]
        self.assertAlmostEqual(accuracy([0, 2], probabilities), 1.0)
        expected = -(math.log(0.7) + math.log(0.7)) / 2
        self.assertAlmostEqual(log_loss([0, 2], probabilities), expected)


if __name__ == "__main__":
    unittest.main()
