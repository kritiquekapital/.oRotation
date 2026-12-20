"""Market news: turn the daily metrics into dated headlines. Imported by build.py.
Every rule here is a choice; tune the thresholds and note why."""
from datetime import date

def _d(s):
    return date.fromisoformat(s)

def _gap(a, b):
    return (_d(b) - _d(a)).days

def artist_news(a, rows, releases):
    """a: artist dict; rows: [day, price, volume, vwap_30, minutes, si30, tier, fiery]; releases: [(day, title, type)]."""
    t, out = a["ticker"], []
    add = lambda day, kind, text: out.append({"day": day, "ticker": t, "kind": kind, "text": text})
    first = rows[0]
    add(first[0], "ipo", f"{a['name']} ({t}) starts trading" + (" on the penny-stock board" if first[6] == "otc" else ""))
    run_max, last_ath, last_move, last_play, si_high = 0, None, None, first[0], False
    for i, (day, price, vol, vwap, mins, si, tier, fiery) in enumerate(rows):
        if i:
            prev = rows[i - 1]
            if prev[6] != tier:
                if tier == "listed" and prev[6] == "otc":
                    add(day, "uplist", f"{t} uplists to the main board after 60+ minutes in 90 days")
                elif tier == "otc" and prev[6] == "listed":
                    add(day, "downlist", f"{t} slips back to the penny-stock board")
                elif tier == "delisted":
                    add(day, "delist", f"{t} is delisted after 90 days without a play")
                elif prev[6] == "delisted":
                    add(day, "relist", f"{t} relists after {_gap(last_play, day)} days away")
            if fiery and not prev[7]:
                add(day, "fiery", f"{t} enters a fiery run: 5 straight days at twice its 90-day VWAP or more")
            # weekly move, listed artists only, at most one headline a month
            if i >= 7 and tier == "listed" and min(price, rows[i - 7][1]) >= 2 and (last_move is None or _gap(last_move, day) >= 60):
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
        # all-time high, once it has a real history, at most every 45 days
        if price > run_max:
            if i >= 60 and tier == "listed" and price >= 3 and (last_ath is None or _gap(last_ath, day) >= 45):
                add(day, "ath", f"{t} hits an all-time high of {price:.1f} minutes a day"); last_ath = day
            run_max = price
    days = [r[0] for r in rows]
    for rday, title, kind in releases:
        if rday < days[0] or rday > days[-1]:
            continue
        add(rday, "release", f"Earnings day: {a['name']} releases {title} ({kind.lower()})")
        i0 = days.index(rday)
        before, after_i = rows[max(0, i0 - 1)][1], i0 + 14
        if after_i < len(rows) and before >= 0.5:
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
