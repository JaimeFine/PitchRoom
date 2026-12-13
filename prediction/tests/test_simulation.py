from dataclasses import replace
from pathlib import Path
import json
import unittest

from export_simulation import build_snapshot, partition
from matchroom_prediction.analysis_context import season_of
from matchroom_prediction.dataset import read_league_cache

ROOT = Path(__file__).resolve().parent.parent


class FixedOriginTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = read_league_cache(str(ROOT / 'data/league_56_matches.csv'))
        cls.snapshot = json.loads((ROOT / 'artifacts/simulation-catalog.json').read_text(encoding='utf-8'))

    def test_split_and_published_history(self):
        history, future = partition(reversed(self.source))
        simulation = self.snapshot['simulation']
        self.assertEqual(simulation['asOf'], '2021-10-15')
        self.assertEqual(simulation['seasonStartYear'], 2021)
        self.assertEqual(simulation['seasonPlayed'], 70)
        self.assertEqual((len(history), len(future)), (5373, 310))
        self.assertEqual((history[-1].match_date, future[0].match_date, future[-1].match_date),
                         ('2021-10-04', '2021-10-16', '2022-05-23'))
        self.assertTrue(all(season_of(m.match_date) == 2021 for m in future))
        self.assertLess(history[-1].match_date, simulation['asOf'])
        self.assertLess(simulation['asOf'], future[0].match_date)
        self.assertEqual([str(m.game_id) for m in future], [f['id'] for f in self.snapshot['matches']])
        for fixture in self.snapshot['matches']:
            self.assertEqual(fixture['cutoff'], simulation['history']['max'])
            a = fixture['analysis']
            self.assertEqual((a['home']['season']['played'], a['away']['season']['played']), (7, 7))
            for past in [*a['home']['recent'], *a['away']['recent'], *a['headToHead']]:
                self.assertLessEqual(past['date'], fixture['cutoff'])

    def test_mutating_all_future_scores_changes_evaluation_not_forecasts(self):
        def visible(f):
            return {k: v for k, v in f.items() if k not in {'homeScore', 'awayScore'}}
        with_future_changed = [replace(m, home_score=15, away_score=0)
                               if m.match_date > self.snapshot['simulation']['asOf'] else m for m in self.source]
        changed = build_snapshot(with_future_changed)
        self.assertEqual(list(map(visible, changed['matches'])), list(map(visible, self.snapshot['matches'])))
        self.assertNotEqual(changed['simulation']['evaluation'], self.snapshot['simulation']['evaluation'])
        self.assertNotEqual(changed['predictionsSha256'], self.snapshot['predictionsSha256'])

    def test_same_day_and_following_season_are_not_inputs(self):
        same_day = replace(self.source[0], game_id=99999999, match_date='2021-10-15')
        history, future = partition(self.source)
        self.assertEqual(partition([*self.source, same_day]), (history, future))
        self.assertEqual(partition([*history, *future]), (history, future))
