"""As-of-date analysis for football fans: context is strictly older than the fixture."""
from collections import defaultdict, deque
from itertools import groupby


def season_of(day):
    return int(day[:4]) - (int(day[5:7]) < 7)


def outcome(goals, against):
    return 'W' if goals > against else 'L' if goals < against else 'D'


def card(match, team):
    is_home = team == match.home_team_id
    gf, ga = (match.home_score, match.away_score) if is_home else (match.away_score, match.home_score)
    return dict(date=match.match_date, opponent=match.away_team if is_home else match.home_team,
                venue='HOME' if is_home else 'AWAY', gf=gf, ga=ga, form=outcome(gf,ga))


def analysis_context(matches, keys, *, results_before=None):
    history = defaultdict(lambda: deque(maxlen=5))
    h2h = defaultdict(lambda: deque(maxlen=5))
    tables = defaultdict(lambda: defaultdict(lambda: [0,0,0,0]))
    answers = {}
    for day, group in groupby(sorted(matches,key=lambda m:(m.match_date,m.game_id)),key=lambda m:m.match_date):
        current=list(group)
        table = tables[season_of(day)]
        ranks = {}
        last_key = None
        for i, (team, data) in enumerate(sorted(table.items(), key=lambda v:(-v[1][1],v[1][3]-v[1][2],-v[1][2],v[0])),1):
            key = data[1],data[2]-data[3],data[2]
            ranks[team] = i if key != last_key else rank
            rank, last_key = ranks[team], key
        def snapshot(team):
            played,pts,gf,ga = table.get(team,(0,0,0,0))
            recent = [card(match,team) for match in reversed(history[team])]
            return dict(recent=recent, season=dict(rank=ranks.get(team), played=played,pts=pts,gf=gf,ga=ga),
                        recentGf=sum(m['gf'] for m in recent), recentGa=sum(m['ga'] for m in recent),
                        recentPts=sum({'W':3,'D':1,'L':0}[m['form']] for m in recent))
        for match in current:
            if match.game_id in keys:
                home, away = match.home_team_id,match.away_team_id
                meetings = []
                for earlier in reversed(h2h[tuple(sorted((home, away))) ]):
                    result = card(earlier,home)
                    meetings.append(dict(date=result['date'],home=result['gf'],away=result['ga'],venue=result['venue'],form=result['form']))
                answers[match.game_id] = dict(home=snapshot(home),away=snapshot(away),headToHead=meetings)
        if results_before is not None and day >= results_before:
            continue
        for match in current:
            home,away=match.home_team_id,match.away_team_id
            history[home].append(match)
            history[away].append(match)
            h2h[tuple(sorted((home,away)))].append(match)
            for team in (home,away):
                r=card(match,team)
                v=table[team]
                v[0]+=1
                v[1]+={'W':3,'D':1,'L':0}[r['form']]
                v[2]+=r['gf']
                v[3]+=r['ga']
    return answers
