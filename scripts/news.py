"""Market news: turn the daily metrics into dated headlines. Imported by build.py.
Every rule here is a choice; tune the thresholds and note why."""
from datetime import date

def _d(s):
    return date.fromisoformat(s)

def _gap(a, b):
    return (_d(b) - _d(a)).days

WARMUP_UNTIL = ""   # build.py sets this to the market's first day + 90: board moves need a full 90-day window


def artist_news(a, rows, releases):
    """a: artist dict; rows: [day, price, volume, vwap_30, minutes, si30, tier, fiery]; releases: [(day, title, type)]."""
    t, out = a["ticker"], []
    add = lambda day, kind, text: out.append({"day": day, "ticker": t, "kind": kind, "text": text})
    # An artist "starts trading" on its 5th listening day, so one-off plays don't fill the feed.
    run_max, last_ath, last_move, last_play, si_high = 0, None, None, rows[0][0], False
    days_heard, was_listed, last_board = 0, False, None   # board moves make news at most once in 60 days
    for i, (day, price, vol, vwap, mins, si, tier, fiery, *more) in enumerate(rows):
        pace_part = more[0] if more else price   # the minutes part of the price, without days heard
        if vol:
            days_heard += 1
            if days_heard == 5:
                add(day, "ipo", f"{a['name']} ({t}) starts trading after 5 days in your rotation" + (" on the penny-stock board" if tier == "otc" else ""))
        if tier == "listed":
            was_listed = True
        if i:
            prev = rows[i - 1]
            if prev[6] != tier:
                # board moves: the first move up makes news, after that only moves 90+ days apart
                quiet = day < WARMUP_UNTIL or (last_board is not None and _gap(last_board, day) < 90)
                if False:
                    pass
                elif tier == "otc" and prev[6] == "listed" and not quiet and last_board is not None:
                    add(day, "downlist", f"{t} slips back to the penny-stock board"); last_board = day
                elif tier == "delisted" and was_listed and days_heard >= 10:   # only real regulars make news leaving
                    add(day, "delist", f"{t} is delisted after 90 days without a play")
                elif prev[6] == "delisted" and was_listed and days_heard >= 10:
                    add(day, "relist", f"{t} relists after {_gap(last_play, day)} days away")
            # uplist: news once it has held the main board for 7 days straight
            if i >= 7 and tier == "listed" and rows[i - 7][6] == "otc" and all(r[6] == "listed" for r in rows[i - 6:i + 1]) \
                    and day >= WARMUP_UNTIL and (last_board is None or _gap(last_board, day) >= 90):
                add(day, "uplist", f"{t} uplists to the main board: a steady share of your listening"); last_board = day
            if fiery and not prev[7]:
                add(day, "fiery", f"{t} enters a fiery run: a binge at 3x its usual pace")
            # weekly move, listed artists only, at most one headline a month
            if i >= 7 and tier == "listed" and min(price, rows[i - 7][1]) >= 60 and (last_move is None or _gap(last_move, day) >= 60):
                r7 = price / rows[i - 7][1] - 1
                if r7 >= 1.5:
                    add(day, "move", f"{t} up {r7:.0%} this week"); last_move = day
                elif r7 <= -0.7:
                    add(day, "move", f"{t} down {abs(r7):.0%} this week"); last_move = day
            # short interest (skips) crossing 35%
            if si is not None and si >= 0.35 and not si_high:
                add(day, "short", f"Short interest in {t} climbs to {si:.0%}: you're skipping more of its tracks")
                si_high = True
            elif si is not None and si < 0.2:
                si_high = False
        if vol:
            last_play = day
        # all-time high: a new peak in how much you listen (the minutes part, since days heard climbs
        # steadily through a first year), once it has a real history, at most every 45 days
        if pace_part > run_max:
            if i >= 60 and tier == "listed" and pace_part >= 90 and (last_ath is None or _gap(last_ath, day) >= 45):
                add(day, "ath", f"{t} hits an all-time high of {price:,.0f}"); last_ath = day
            run_max = pace_part
    days = [r[0] for r in rows]
    for rday, title, kind in releases:
        if rday < days[0] or rday > days[-1]:
            continue
        add(rday, "release", f"Earnings day: {a['name']} releases {title} ({kind.lower()})")
        i0 = days.index(rday)
        before, after_i = rows[max(0, i0 - 1)][1], i0 + 14
        if after_i < len(rows) and before >= 5:
            move = rows[after_i][1] / before - 1
            add(days[after_i], "reaction", f"{t} is {'up' if move >= 0 else 'down'} {abs(move):.0%} two weeks after {title}")
    return out

def index_news(x, rows):
    """x: index dict; rows: [day, level, volume, vwap, minutes]."""
    t, out, run_max, last_ath, last_move = x["ticker"], [], 0, None, None
    for i, (day, level, *_r) in enumerate(rows):
        if i >= 7 and min(level, rows[i - 7][1]) >= 20 and (last_move is None or _gap(last_move, day) >= 60):
            r7 = level / rows[i - 7][1] - 1
            if abs(r7) >= (0.6 if r7 > 0 else 0.4):
                out.append({"day": day, "ticker": t, "kind": "index",
                            "text": f"${t} {'rallies' if r7 > 0 else 'falls'} {abs(r7):.0%} this week"})
                last_move = day
        if level > run_max:
            if i >= 90 and (last_ath is None or _gap(last_ath, day) >= 60):
                out.append({"day": day, "ticker": t, "kind": "index", "text": f"${t} sets a record at {level:.1f}"})
                last_ath = day
            run_max = level
    return out

def economy_news(economy):
    """Record listening months for the whole market."""
    months = {}
    for day, mins in economy:
        months[day[:7]] = months.get(day[:7], 0) + mins
    out, best = [], 0
    keys = sorted(months)
    for k in keys[:-1]:  # skip the month still in progress
        if months[k] > best:
            if best:
                out.append({"day": f"{k}-28", "ticker": "MKT", "kind": "economy",
                            "text": f"Record month for the economy: {months[k] / 60:.0f} hours of listening in {date.fromisoformat(k + '-01'):%B %Y}"})
            best = months[k]
    return out
