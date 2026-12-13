"""Compare fixed candidate families on validation, then write an honest reused-holdout audit."""
from __future__ import annotations
from collections import defaultdict
from dataclasses import asdict, dataclass
from hashlib import sha256
from itertools import product
from math import inf, log
from pathlib import Path
from random import Random
import json
import statistics

from matchroom_prediction.dataset import read_league_cache
from matchroom_prediction.features import build_features
from matchroom_prediction.model import softmax
from matchroom_prediction.score_model import components, rates_for, score_grid, align_grid, outcome_probabilities

ROOT = Path(__file__).resolve().parent
ARTIFACT = ROOT / 'artifacts'
RUN = ARTIFACT / 'forecast-experiment.json'
PREVIEW = ARTIFACT / 'analysis-forecasts.json'

@dataclass(frozen=True)
class Config:
    family: str
    half_life: float | None = None
    prior: float = 8
    fast: int | None = None
    sensitivity: float = 2
    window: int = 0
    rho: float = 0
    score_weight: float = 1

FAMILIES = {
    'prior': '历史赛果频率', 'elo': 'Elo 与近期状态逻辑回归', 'static': '长期攻防泊松', 'decay': '时间衰减攻防泊松',
    'adaptive': '双时间尺度自适应攻防', 'dependent': '低比分相关攻防泊松', 'hybrid': '攻防比分与 Elo 融合',
}


def metrics(rows, predictions):
    squares, draw, ranked, loss, correct, draws, draw_count = [], [], [], [], [], 0, 0
    for row, p in zip(rows, predictions, strict=True):
        y = row.outcome_index
        label = [float(i == y) for i in range(3)]
        pick = max(range(3), key=p.__getitem__)
        loss.append(-log(p[y]))
        correct.append(pick == y)
        squares.append(sum((a-b)**2 for a,b in zip(p, label, strict=True)))
        draw.append((p[1]-label[1])**2)
        ranked.append(((p[0]-label[0])**2 + (p[2]-label[2])**2)/2)
        draws += pick == 1
        draw_count += (pick == y == 1)
    n = len(rows)
    return dict(logLoss=sum(loss)/n, accuracy=sum(correct)/n, brier=sum(squares)/n, rps=sum(ranked)/n,
                drawBrier=sum(draw)/n, topDraw=draws, correctDraw=draw_count, observedDraw=sum(r.outcome_index==1 for r in rows), n=n)


def date_interval(rows, new, old):
    blocks = defaultdict(list)
    for row, p, q in zip(rows, new, old, strict=True):
        blocks[row.match.match_date].append(log(q[row.outcome_index])-log(p[row.outcome_index]))
    totals = [(sum(v),len(v)) for v in blocks.values()]
    rng = Random(45179)
    distribution = []
    for _ in range(2000):
        sample = rng.choices(totals, k=len(totals))
        distribution.append(sum(x for x,_ in sample)/sum(n for _,n in sample))
    a, b = statistics.quantiles(distribution, n=40)[0::38]
    return dict(low=a, high=b, dates=len(totals), samples=2000)


def legacy_outputs(rows, old):
    scaler = old['features']['standardization']
    weights = old['model']['candidateWeights']
    result = {}
    for row in rows:
        z = (1, *((x-m)/s for x,m,s in zip(row.features, scaler['means'], scaler['scales'], strict=True)))
        result[row.match.game_id] = tuple(softmax([sum(a*b for a,b in zip(w,z,strict=True)) for w in weights]))
    return result


def write(path, value, pretty=False):
    path.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2 if pretty else None,
                               separators=None if pretty else (',', ':'))+'\n', encoding='utf-8', newline='\n')


def main():
    data = ROOT / 'data/league_56_matches.csv'
    old = json.loads((ARTIFACT/'evaluation.json').read_text(encoding='utf-8'))
    assert sha256(data.read_bytes()).hexdigest() == old['pipeline']['cacheSha256']
    games = read_league_cache(str(data))
    rows = build_features(games)
    train, val, test = ([r for r in rows if r.split == s] for s in ('train','validation','test'))
    bases = (statistics.mean(r.match.home_score for r in train), statistics.mean(r.match.away_score for r in train))
    validation_games = [r.match for r in rows if r.split != 'test']
    legacy_val = legacy_outputs(val,old)
    prior = tuple(old['validation']['baseline']['probabilities'])
    fixed = [(None, 8, None, 2)] + [(h,p,None,2) for h,p in product((90,180,365,730),(4,8,16))]
    adaptive = [(h,8,f,s) for (h,f),s in product(((365,60),(730,90)),(1,3))]
    val_cache = {}
    for h,p,f,s in fixed+adaptive:
        rates = rates_for(validation_games, bases, h or inf, p, fast_half_life=f, sensitivity=s)
        val_cache[(h,p,f,s)] = [components(rates[r.match.game_id]) for r in val]

    def probabilities(config, rows, legacy, cache):
        if config.family == 'prior':
            return [prior]*len(rows)
        if config.family == 'elo':
            return [legacy[r.match.game_id] for r in rows]
        result = []
        for row,(base,delta) in zip(rows, cache[(config.half_life,config.prior,config.fast,config.sensitivity)],strict=True):
            p = tuple(x+config.rho*d for x,d in zip(base,delta.get(config.window,(0,0,0)),strict=True))
            old_p = legacy[row.match.game_id]
            w = config.score_weight
            result.append(tuple(w*x+(1-w)*y for x,y in zip(p,old_p,strict=True)))
        return result

    configs = [Config('prior'), Config('elo'), Config('static')]
    configs += [Config('decay',*spec) for spec in fixed[1:]]
    configs += [Config('adaptive',*spec) for spec in adaptive]
    corrected = [Config('dependent',*spec,window,rho) for spec,window,rho in product(fixed[1:]+adaptive,(1,2),(-0.5,-0.25,0.25,0.5))]
    configs += corrected
    # Compare blend with both independent and low-score-corrected versions on validation only.
    configs += [Config('hybrid',c.half_life,c.prior,c.fast,c.sensitivity,c.window,c.rho,w)
                for c,w in product(configs[2:],(0.25,0.5,0.75))]
    best = {}
    for c in configs:
        values = probabilities(c,val,legacy_val,val_cache)
        loss = statistics.mean(-log(p[r.outcome_index]) for r,p in zip(val,values,strict=True))
        if c.family not in best or loss < best[c.family][0]:
            best[c.family] = (loss,c)
    winner = min(best,key=lambda family: best[family][0])
    # Choose the score-grid backbone for any non-generative winner by validation exact-score log loss.
    def validation_score_nll(c):
        result = []
        record = val_cache[(c.half_life,c.prior,c.fast,c.sensitivity)]
        for r,p in zip(val,probabilities(c,val,legacy_val,val_cache),strict=True):
            m=r.match
            vals=validation_rates[(c.half_life,c.prior,c.fast,c.sensitivity)]
            grid=score_grid(vals[m.game_id],c.window,c.rho)
            result.append(-log(align_grid(grid,p)[m.home_score][m.away_score]))
        return statistics.mean(result)
    validation_rates = {key: rates_for(validation_games,bases,key[0] or inf,key[1],fast_half_life=key[2],sensitivity=key[3])
                        for key in {(c.half_life,c.prior,c.fast,c.sensitivity) for _,c in best.values() if c.family not in {'elo','prior'}}}
    score_winner=min((c for _,c in best.values() if c.family not in {'elo','prior'}),key=validation_score_nll)
    deployed=best[winner][1]
    backbone=score_winner if winner in {'elo','prior'} else deployed
    print(f'验证选定：{FAMILIES[winner]}；比数结构：{FAMILIES[backbone.family]}，开始评估留出集。',flush=True)

    legacy_test = legacy_outputs(test,old)
    test_cache, all_rates = {}, {}
    for _,c in best.values():
        key=(c.half_life,c.prior,c.fast,c.sensitivity)
        if c.family in {'prior','elo'} or key in test_cache: continue
        rates=rates_for(games,bases,c.half_life or inf,c.prior,fast_half_life=c.fast,sensitivity=c.sensitivity)
        all_rates[key]=rates
        test_cache[key]=[components(rates[r.match.game_id]) for r in test]
    test_outputs={name: probabilities(c,test,legacy_test,test_cache) for name,(_,c) in best.items()}
    exact_loss = defaultdict(list)
    defaults={key: dict(family=key, name=FAMILIES[key], config=asdict(c), validation=metrics(val,probabilities(c,val,legacy_val,val_cache)),
                        holdout=metrics(test,test_outputs[key])) for key,(_,c) in best.items()}
    records = []
    for at,r in enumerate(test):
        m=r.match
        for family,(_,c) in best.items():
            if family in {'prior','elo'} and family != winner: continue
            g = backbone if family == winner else c
            probs=test_outputs[family][at]
            key=(g.half_life,g.prior,g.fast,g.sensitivity)
            grid=align_grid(score_grid(all_rates[key][m.game_id],g.window,g.rho),probs)
            exact_loss[family].append(-log(grid[m.home_score][m.away_score]))
            if family != winner: continue
            matrix=[list(row[:6]) for row in grid[:6]]
            means=[sum(i*p for i,row in enumerate(grid) for p in row),sum(j*p for row in grid for j,p in enumerate(row))]
            records.append(dict(id=str(m.game_id),date=m.match_date,cutoff=r.cutoff_date,probabilities=probs,means=means,
                                grid=matrix,remaining=1-sum(map(sum,matrix)), bothScore=sum(sum(row[1:]) for row in grid[1:]),
                                overTwo=sum(p for i,row in enumerate(grid) for j,p in enumerate(row) if i+j>2)))
    for family,loss in exact_loss.items(): defaults[family]['holdout']['scoreLogLoss']=statistics.mean(loss)
    experiment=dict(schemaVersion=1, edition=f'seriea-{winner}-v2', count=len(configs), selected=winner,
                    scoreBackbone=asdict(backbone), trainingMeans=bases, comparison=list(defaults.values()),
                    historicalReuse=True, intervalVsElo=date_interval(test,test_outputs[winner],test_outputs['elo']),
                    dataSha256=sha256(data.read_bytes()).hexdigest())
    write(RUN,experiment,True)
    write(PREVIEW,records)
    for family,data in defaults.items():
        print(f"{family:11} 验证 {data['validation']['logLoss']:.6f} / 留出 {data['holdout']['logLoss']:.6f} / 平局首选 {data['holdout']['topDraw']:3}")

if __name__=='__main__':
    main()
