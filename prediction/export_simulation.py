"""Build the classroom catalog as a frozen 2021/22 mid-season snapshot."""
import hashlib
import json
from pathlib import Path
from statistics import mean

from export_matchday import CLUBS
from matchroom_prediction.analysis_context import analysis_context, season_of
from matchroom_prediction.dataset import read_league_cache
from matchroom_prediction.features import FEATURE_NAMES, build_features, scaled_features, standardizer
from matchroom_prediction.model import MultinomialLogistic, SmoothedPrior, accuracy, dot, log_loss
from matchroom_prediction.score_model import align_grid, outcome_probabilities, rates_for, score_grid

ROOT = Path(__file__).resolve().parent
CLUBS = {**CLUBS, '史帕尔': 'SPAL', '克罗托内': 'Crotone', '布雷西亚': 'Brescia', '帕尔马': 'Parma', '贝内文托': 'Benevento'}
VERSION = 'seriea-fixed-origin-2021-22-v1'
AS_OF = '2021-10-15'
SEASON_START_YEAR = 2021
L2, HALF_LIFE, PRIOR, SCORE_WEIGHT = 0.1, 365, 8, 0.5


def partition(matches):
    ordered = sorted(matches, key=lambda m: (m.match_date, m.game_id))
    history = [m for m in ordered if m.match_date < AS_OF]
    future = [m for m in ordered if m.match_date > AS_OF and season_of(m.match_date) == SEASON_START_YEAR]
    if not history or not future or len({m.game_id for m in future}) != len(future):
        raise ValueError('The snapshot requires historical matches and unique remaining 2021/22 fixtures')
    return history, future


def build_snapshot(matches):
    history, future = partition(matches)
    history_rows = build_features(history)
    future_rows = build_features([*history, *future], results_before=AS_OF)[len(history):]
    means, scales = standardizer(history_rows)
    labels = [row.outcome_index for row in history_rows]
    # Fixed, documented parameters; no selection based on the future matches.
    elo = MultinomialLogistic(l2=L2, epochs=200).fit(scaled_features(history_rows, means, scales), labels)
    baseline = SmoothedPrior().fit(labels)
    bases = (mean(m.home_score for m in history), mean(m.away_score for m in history))
    data = [*history, *future]
    rates = rates_for(data, bases, HALF_LIFE, PRIOR, results_before=AS_OF)
    contexts = analysis_context(data, {m.game_id for m in future}, results_before=AS_OF)
    fixtures = []
    for row, scaled in zip(future_rows, scaled_features(future_rows, means, scales), strict=True):
        m = row.match
        elo_probs = elo.predict_proba([scaled])[0]
        poisson = score_grid(rates[m.game_id])
        probs = [(1-SCORE_WEIGHT)*a + SCORE_WEIGHT*b for a,b in zip(elo_probs, outcome_probabilities(poisson), strict=True)]
        grid = align_grid(poisson, probs)
        matrix = [list(r[:6]) for r in grid[:6]]
        context = dict(contexts[m.game_id], grid=matrix, remaining=1-sum(map(sum,matrix)),
                       means=[sum(i*p for i,r in enumerate(grid) for p in r), sum(j*p for r in grid for j,p in enumerate(r))],
                       bothScore=sum(sum(r[1:]) for r in grid[1:]),
                       overTwo=sum(p for i,r in enumerate(grid) for j,p in enumerate(r) if i+j > 2))
        fixtures.append(dict(id=str(m.game_id), date=m.match_date, cutoff=row.cutoff_date,
                             homeTeam=m.home_team, awayTeam=m.away_team, homeAlias=CLUBS[m.home_team], awayAlias=CLUBS[m.away_team],
                             probabilities=probs, logits=[round(dot(w, [1,*scaled]), 6) for w in elo.weights],
                             features=dict(zip(FEATURE_NAMES, (round(v, 6) for v in row.features), strict=True)),
                             analysis=context, homeScore=m.home_score, awayScore=m.away_score))
    actual = [r.outcome_index for r in future_rows]
    forecasts = [f['probabilities'] for f in fixtures]
    prior = baseline.predict_proba(len(future))
    simulation = dict(asOf=AS_OF, seasonStartYear=SEASON_START_YEAR,
                      seasonPlayed=sum(season_of(m.match_date) == SEASON_START_YEAR for m in history),
                      history=dict(n=len(history), min=history[0].match_date, max=history[-1].match_date),
                      future=dict(n=len(future), min=future[0].match_date, max=future[-1].match_date),
                      method=dict(eloL2=L2, eloEpochs=elo.report.epochs, scoreHalfLife=HALF_LIFE,
                                  scorePrior=PRIOR, scoreWeight=SCORE_WEIGHT),
                      evaluation=dict(modelLogLoss=log_loss(actual, forecasts), modelAccuracy=accuracy(actual, forecasts),
                                      baselineLogLoss=log_loss(actual, prior), baselineAccuracy=accuracy(actual, prior)))
    # The identity changes when the prediction snapshot or its settlement data changes.
    identity = hashlib.sha256(encode([VERSION, simulation, fixtures]).encode()).hexdigest()
    return dict(schemaVersion=3, predictionsSha256=identity, version=VERSION,
                simulation=simulation, matches=fixtures)


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


if __name__ == '__main__':
    games = read_league_cache(str(ROOT / 'data/league_56_matches.csv'))
    catalog = build_snapshot(games)
    (ROOT / 'artifacts/simulation-catalog.json').write_text(encode(catalog)+'\n', encoding='utf-8', newline='\n')
    print(encode(catalog['simulation']))
