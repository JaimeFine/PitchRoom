from math import inf
import unittest

from matchroom_prediction.analysis_context import analysis_context
from matchroom_prediction.dataset import Match
from matchroom_prediction.score_model import align_grid, components, outcome_probabilities, poisson, rates_for, score_grid


def game(key, day, home, away, goals, conceded):
    return Match(key, 56, home, away, f'球队{home}', f'球队{away}', day, None, goals, conceded, 0, 1)


class ScoreModelTests(unittest.TestCase):
    def test_corrections_preserve_both_marginals_and_are_normalized(self):
        for rates in ((.4,2.8),(1.6,1.1),(3.5,.5)):
            base, deltas = components(rates)
            for window in (1, 2):
                for rho in (-.8,.0,.8):
                    joint=score_grid(rates,window,rho)
                    self.assertTrue(all(p>0 for row in joint for p in row))
                    for row,want in zip(joint,poisson(rates[0]),strict=True): self.assertAlmostEqual(sum(row),want)
                    for col,want in zip(zip(*joint,strict=True),poisson(rates[1]),strict=True): self.assertAlmostEqual(sum(col),want)
                    for i,value in enumerate(outcome_probabilities(joint)):
                        self.assertAlmostEqual(value,base[i]+rho*deltas[window][i])

    def test_ratio_mixing_aligns_all_outcome_and_keeps_rank_within_class(self):
        goal_grid=score_grid((1.4,.9),2,.25)
        requested=(.52,.3,.18)
        aligned=align_grid(goal_grid,requested)
        for a,b in zip(outcome_probabilities(aligned),requested,strict=True): self.assertAlmostEqual(a,b)
        self.assertAlmostEqual(aligned[0][0]/aligned[1][1],goal_grid[0][0]/goal_grid[1][1])

    def test_current_and_same_day_matches_are_blind_to_results(self):
        x=[game(1,'2019-08-22',1,2,1,0),game(2,'2019-08-23',1,2,0,0),game(3,'2019-08-23',1,3,0,0),game(4,'2019-08-24',1,3,0,0)]
        for config in (dict(half_life=inf),dict(half_life=90),dict(half_life=365,fast_half_life=60)):
            old=rates_for(x,(1.5,1.2),**config)
            changed=rates_for(reversed(x),(1.5,1.2),**config,override={2:(6,0)})
            for i in (1,2,3): self.assertEqual(old[i],changed[i])
            self.assertNotEqual(old[4],changed[4])
        context=analysis_context(x,{2,3,4})
        self.assertEqual(context[2]['home']['recent'],context[3]['home']['recent'])
        self.assertEqual([r['date'] for r in context[3]['home']['recent']],['2019-08-22'])
        self.assertEqual(context[4]['home']['season']['played'],3)

    def test_context_is_split_on_season_and_scores_follow_teams(self):
        x=[game(1,'2021-05-23',2,1,2,0),game(2,'2021-08-21',1,2,5,0)]
        card=analysis_context(x,{2})[2]
        self.assertEqual(card['home']['season']['played'],0)
        self.assertEqual(card['home']['recent'][0]['gf'],0)
        self.assertEqual(card['home']['recent'][0]['ga'],2)
        self.assertEqual(card['away']['recent'][0]['form'],'W')
        self.assertEqual(card['headToHead'][0],dict(date='2021-05-23',home=0,away=2,venue='AWAY',form='L'))
