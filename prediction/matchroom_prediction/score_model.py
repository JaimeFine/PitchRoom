"""Chronological, opponent-adjusted attack/defence filter and Sarmanov-style score kernel."""
from __future__ import annotations
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
from itertools import groupby
from math import exp, inf, log

MAX_GOALS = 16

@dataclass
class State:
    attack_goals: float = 0.0
    attack_exposure: float = 0.0
    defence_goals: float = 0.0
    defence_exposure: float = 0.0
    last: int = 0

    def advance(self, day, half_life):
        factor = 2 ** (-(day - self.last) / half_life) if self.last else 1
        self.attack_goals *= factor
        self.attack_exposure *= factor
        self.defence_goals *= factor
        self.defence_exposure *= factor
        self.last = day

    def strength(self, prior):
        return ((self.attack_goals + prior) / (self.attack_exposure + prior),
                (self.defence_goals + prior) / (self.defence_exposure + prior))

@dataclass
class AttackDefence:
    home_base: float
    away_base: float
    half_life: float
    prior: float
    teams: dict = field(default_factory=lambda: defaultdict(State))

    def before_day(self, matches, as_of=None):
        day = date.fromisoformat(as_of or matches[0].match_date).toordinal()
        ids = {team for m in matches for team in (m.home_team_id, m.away_team_id)}
        for team in ids:
            self.teams[team].advance(day, self.half_life)
        return {team: self.teams[team].strength(self.prior) for team in ids}

    def rates(self, m, snapshot):
        ha, hd = snapshot[m.home_team_id]
        aa, ad = snapshot[m.away_team_id]
        return self.home_base * ha * ad, self.away_base * aa * hd

    def update(self, matches, snapshot, override):
        for m in matches:
            h, a = self.teams[m.home_team_id], self.teams[m.away_team_id]
            ha, hd = snapshot[m.home_team_id]
            aa, ad = snapshot[m.away_team_id]
            home, away = override.get(m.game_id, (m.home_score, m.away_score))
            h.attack_goals += home
            h.attack_exposure += self.home_base * ad
            a.defence_goals += home
            a.defence_exposure += self.home_base * ha
            a.attack_goals += away
            a.attack_exposure += self.away_base * hd
            h.defence_goals += away
            h.defence_exposure += self.away_base * aa


def rates_for(matches, bases, half_life=inf, prior=8, *, fast_half_life=None, sensitivity=2.0, override=None, results_before=None):
    model = AttackDefence(*bases, half_life, prior)
    fast = AttackDefence(*bases, fast_half_life, prior) if fast_half_life else None
    rates = {}
    for source_date, group in groupby(sorted(matches, key=lambda m: (m.match_date, m.game_id)), key=lambda m: m.match_date):
        day = list(group)
        frozen = results_before is not None and source_date >= results_before
        as_of = results_before if frozen else None
        snapshot = model.before_day(day, as_of)
        if fast:
            short = fast.before_day(day, as_of)
            def combine(slow, recent):
                weight = min(0.85, max(0.0, sensitivity*(abs(log(recent / slow))-0.05)))
                return slow + weight*(recent - slow)
            blended = {team: tuple(combine(s, f) for s, f in zip(snapshot[team], short[team], strict=True)) for team in snapshot}
            rates.update((m.game_id, model.rates(m, blended)) for m in day)
            if not frozen:
                fast.update(day, short, override or {})
        else:
            rates.update((m.game_id, model.rates(m, snapshot)) for m in day)
        if not frozen:
            model.update(day, snapshot, override or {})
    return rates


def poisson(rate):
    values = [exp(-rate)]
    for g in range(1, MAX_GOALS + 1):
        values.append(values[-1] * rate / g)
    mass = sum(values)
    return tuple(p / mass for p in values)


def kernel(marginal, window):
    if window not in (1, 2):
        raise ValueError('window must be 1 or 2')
    shape = (1, -1) if window == 1 else (1, 0, -1)
    normalizer = sum(marginal[:window+1])
    mean = sum(x*p for x, p in zip(shape, marginal, strict=False)) / normalizer
    centred = tuple(x-mean for x in shape)
    largest = max(abs(x) for x in centred)
    return tuple(x/largest for x in centred)


def outcome(i, j):
    return 0 if i > j else 2 if i < j else 1


def components(rates):
    home, away = map(poisson, rates)
    draw = sum(a*b for a, b in zip(home, away, strict=True))
    home_win, cumulative = 0.0, 0.0
    for h, a in zip(home, away, strict=True):
        home_win += h*cumulative
        cumulative += a
    base = (home_win, draw, 1-home_win-draw)
    adjustments = {}
    for window in (1, 2):
        h, a = kernel(home, window), kernel(away, window)
        delta = [0.0]*3
        for i, u in enumerate(h):
            for j, v in enumerate(a):
                delta[outcome(i, j)] += home[i]*away[j]*u*v
        adjustments[window] = tuple(delta)
    return base, adjustments


def score_grid(rates, window=0, rho=0):
    if not -0.95 <= rho <= 0.95:
        raise ValueError('invalid correlation adjustment')
    home, away = map(poisson, rates)
    h, a = (kernel(home, window), kernel(away, window)) if window else ((), ())
    return tuple(tuple(p*q*(1 + rho*h[i]*a[j] if i < len(h) and j < len(a) else 1)
                       for j, q in enumerate(away)) for i, p in enumerate(home))


def outcome_probabilities(grid):
    result = [0.0]*3
    for i, row in enumerate(grid):
        for j, p in enumerate(row):
            result[outcome(i,j)] += p
    return tuple(result)


def align_grid(grid, probs):
    original = outcome_probabilities(grid)
    return tuple(tuple(p*probs[outcome(i,j)]/original[outcome(i,j)] for j,p in enumerate(row)) for i,row in enumerate(grid))

