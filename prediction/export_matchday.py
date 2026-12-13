"""Package the frozen held-out forecasts for the local MatchRoom demo (no refit)."""
import csv
import hashlib
import json
import math
from pathlib import Path

from matchroom_prediction.analysis_context import analysis_context
from matchroom_prediction.dataset import read_league_cache
from matchroom_prediction.features import FEATURE_NAMES, build_features

ROOT = Path(__file__).resolve().parent
ARTIFACTS = ROOT / 'artifacts'
CLUBS = dict(zip(
    '博洛尼亚 都灵 恩波利 佛罗伦萨 国际米兰 卡利亚里 克雷莫纳 拉齐奥 莱切 罗马 蒙扎 那不勒斯 热那亚 萨勒尼塔纳 桑普多利亚 森索罗 斯佩齐亚 威尼斯 维罗纳 乌迪内斯 亚特兰大 尤文图斯 AC米兰'.split(),
    'Bologna|Torino|Empoli|Fiorentina|Inter|Cagliari|Cremonese|Lazio|Lecce|Roma|Monza|Napoli|Genoa|Salernitana|Sampdoria|Sassuolo|Spezia|Venezia|Verona|Udinese|Atalanta|Juventus|AC Milan'.split('|'),
    strict=True,
))


def main():
    source = ARTIFACTS / 'test-predictions.csv'
    evaluation = json.loads((ARTIFACTS / 'evaluation.json').read_text(encoding='utf-8'))
    cache = ROOT / 'data/league_56_matches.csv'
    cache_hash = hashlib.sha256(cache.read_bytes()).hexdigest()
    if cache_hash != evaluation['pipeline']['cacheSha256']:
        raise ValueError('Fixture cache does not match the evaluation run')
    league = read_league_cache(str(cache))
    test_rows = [r for r in build_features(league) if r.split == 'test']
    features = {str(r.match.game_id): r for r in test_rows}
    history = analysis_context(league, {r.match.game_id for r in test_rows})
    experiment_path = ARTIFACTS / 'forecast-experiment.json'
    previews_path = ARTIFACTS / 'analysis-forecasts.json'
    experiment = json.loads(experiment_path.read_text(encoding='utf-8'))
    if experiment['dataSha256'] != cache_hash:
        raise ValueError('Model experiment and fixture cache differ')
    forecasts = {r['id']: r for r in json.loads(previews_path.read_text(encoding='utf-8'))}
    config = evaluation['validation']['candidate']
    validation_prior = evaluation['validation']['baseline']
    scaler = evaluation['features']['standardization']
    weights = evaluation['model']['candidateWeights']
    pick = evaluation['replayForecast']['forecastSource']
    matches = []
    with source.open(encoding='utf-8', newline='') as file:
        for raw in csv.DictReader(file):
            row = features.pop(raw['game_id'])
            match = row.match
            if not (row.cutoff_date and row.cutoff_date < match.match_date and (
                match.match_date, match.home_team, match.away_team, match.home_score, match.away_score, match.outcome
            ) == (raw['match_date'], raw['home_team'], raw['away_team'], int(raw['home_score']), int(raw['away_score']), raw['outcome'])):
                raise ValueError(f'Mismatched match: {match.game_id}')
            probs = [float(raw[f'{pick}_{key}']) for key in ('home', 'draw', 'away')]
            if abs(sum(probs) - 1.0) > 1e-6 or not all(0 < p < 1 for p in probs):
                raise ValueError(f'Invalid probability: {match.game_id}')
            z = [(x - mean) / scale for x, mean, scale in zip(row.features, scaler['means'], scaler['scales'], strict=True)]
            logits = [sum(w * x for w, x in zip(vector, [1, *z], strict=True)) for vector in weights]
            exps = [math.exp(value - max(logits)) for value in logits]
            computed = [value / sum(exps) for value in exps] if pick == 'candidate' else validation_prior['probabilities']
            if any(abs(a - b) > 1e-8 for a, b in zip(computed, probs, strict=True)):
                raise ValueError(f'Model weights do not reproduce fixture {match.game_id}')
            prediction = forecasts.pop(raw['game_id'])
            if (prediction['date'], prediction['cutoff']) != (match.match_date, row.cutoff_date):
                raise ValueError(f'Prediction dates do not match fixture {match.game_id}')
            context = dict(**history[match.game_id], **{k: prediction[k] for k in ('means','grid','remaining','bothScore','overTwo')})
            matches.append(dict(id=raw['game_id'], date=match.match_date, cutoff=row.cutoff_date,
                homeTeam=match.home_team, awayTeam=match.away_team, homeAlias=CLUBS[match.home_team], awayAlias=CLUBS[match.away_team],
                probabilities=prediction['probabilities'], analysis=context, logits=[round(value, 6) for value in logits], features=dict(zip(FEATURE_NAMES, (round(v, 6) for v in row.features), strict=True)),
                homeScore=match.home_score, awayScore=match.away_score))
    test = evaluation['test']
    if features or forecasts or len(matches) != test['counts']['n']:
        raise ValueError('Incomplete held-out catalog')
    model = dict(version=experiment['edition'], forecastSource=pick, experiment=experiment, splits=evaluation['split']['counts'],
        featureNames=FEATURE_NAMES, elo=evaluation['features']['elo'], formWindow=evaluation['features']['formWindow'],
        candidate=test['candidate']['metrics'], baseline=test['baseline']['metrics'],
        logLossDifference=test['differenceCandidateMinusBaselineLogLoss'],
        training=dict(l2=config['l2'], epochs=config['epochsRun'], validationLogLoss=config['metrics']['logLoss'],
            baselineValidationLogLoss=validation_prior['metrics']['logLoss']))
    result = dict(schemaVersion=2, predictionsSha256=hashlib.sha256(previews_path.read_bytes()).hexdigest(), model=model, matches=matches)
    (ARTIFACTS / 'matchday-catalog.json').write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    print(f'Packaged {len(matches)} held-out forecasts ({model["version"]})')


if __name__ == '__main__':
    main()


