"""ETFs: funds of artists, priced from their members' Rotation prices.

data/etfs.csv lists the ETFs to publish (ticker,name,source). Only listed ones are built, so a
playlist's name goes public only if you put it there. Sources:

  playlist:<exact playlist name>   holdings = the playlist's artists, weighted by how many tracks each has
  liked                            holdings = your Liked Songs, weighted the same way
  late-night                       holdings = the 40 artists you play most between midnight and 5 AM (Eastern),
                                   weighted by those minutes
  playlists:8                      every playlist lists itself as an ETF once its artists get 8% (the number
                                   after the colon) of your last 90 days of listening, has at least 10 artists
                                   in your market and no more than 300. It delists after 30 days in a row under
                                   half that bar, and keeps its history, marked delisted. At most 25 at once.
  exclude:<exact playlist name>    never list this playlist, whatever its share (keeps it private)

Playlist and Liked Songs holdings come from data/history/spotify_playlists_clean.json.gz and
data/history/spotify_library_clean.json.gz (written by scripts/clean_export.py; keep them out of a
public repo). Each build saves the holdings of the listed ETFs to data/etf_holdings.json, which is
safe to commit, so the daily rebuild works without the full playlist files.

Level: each day, the holdings' prices times their weights, added up and rebased so 100 = the fund's
average over every day with listening, like the genre indexes.
"""
import csv, gzip, json, re
from pathlib import Path


def load_list(root):
    f = Path(root) / "data" / "etfs.csv"
    if not f.exists():
        return []
    with f.open() as fh:
        return [((r.get("ticker") or "").strip().upper(), (r.get("name") or "").strip(), r["source"].strip())
                for r in csv.DictReader(fh) if r.get("source") and (r.get("ticker") or r["source"].startswith(("playlists", "exclude:")))]


def _read_gz(path):
    return json.load(gzip.open(path, "rt", encoding="utf-8")) if path.exists() else None


def _count(tracks):
    w = {}
    for t in tracks:
        a = (t.get("artist") or "").strip()
        if a:
            w[a] = w.get(a, 0) + 1
    return w


LIST_AT = 0.08        # default bar for "playlists" rows; "playlists:6" sets 6%
DELIST_DAYS = 30
MIN_ARTISTS, MAX_ARTISTS, MAX_AUTO = 10, 300, 25


CYR = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюяіїєґ", ["A","B","V","G","D","E","E","ZH","Z","I","Y","K","L","M","N","O","P","R","S","T","U","F","KH","TS","CH","SH","SHCH","","Y","","E","YU","YA","I","YI","YE","G"]))
DULL = {"SQUARED", "WHITE", "BLACK", "HEAVY", "LARGE", "SMALL", "MEDIUM", "SIGN", "SYMBOL", "WITH", "FACE", "OF", "THE"}


def auto_ticker(name, taken):
    """Letters from the name; Cyrillic spelled out; an emoji by its name (DUCK for 🦆); a date like 7.14.26 as D714."""
    import unicodedata
    letters = "".join(CYR.get(c, c) for c in name.lower()).upper()
    letters = "".join(c for c in letters if "A" <= c <= "Z")
    if not letters:
        digits = [p for p in re.split(r"[^0-9]+", name) if p]
        if len(digits) >= 2:
            letters = "D" + digits[0] + digits[1]
        else:
            for c in name:
                try:
                    words = [w for w in unicodedata.name(c).split() if w not in DULL]
                except ValueError:
                    continue
                if words:
                    letters = re.sub(r"[^A-Z]", "", words[0])
                    break
    base = (letters[:4] or "PLST")
    t, k = base, 2
    while t in taken:
        t, k = (f"{base[:3]}{k}" if len(base) >= 4 else f"{base}{k}"), k + 1
    taken.add(t)
    return t


def holdings(root, con, specs):
    """ticker -> {artist: raw weight}. Uses the full playlist files when present, else data/etf_holdings.json."""
    root = Path(root)
    hist = root / "data" / "history"
    saved_f = root / "data" / "etf_holdings.json"
    saved = json.loads(saved_f.read_text()) if saved_f.exists() else {}
    playlists = _read_gz(hist / "spotify_playlists_clean.json.gz")
    library = _read_gz(hist / "spotify_library_clean.json.gz")
    out, keep = {}, {}
    for ticker, name, source in specs:
        w = None
        if source.startswith("playlist:"):
            want = source.split(":", 1)[1].strip()
            if playlists is not None:
                pl = next((p for p in playlists if p["name"] == want), None)
                w = _count(pl["tracks"]) if pl else None
                if pl is None:
                    print(f"ETF {ticker}: no playlist named {want!r} in the export")
                    continue
            else:
                w = saved.get(ticker)
        elif source == "liked":
            w = _count(library) if library is not None else saved.get(ticker)
        elif source == "late-night":
            rows = con.execute("""SELECT artist, SUM(minutes) FROM plays
                                  WHERE hour(played_at) < 5 GROUP BY 1 ORDER BY 2 DESC LIMIT 40""").fetchall()
            w = {a: round(m, 1) for a, m in rows if m > 0}
        else:
            print(f"ETF {ticker}: unknown source {source!r}")
        if w:
            out[ticker] = w
            if source != "late-night":
                keep[ticker] = w
        elif source != "late-night" and w is None and ticker not in saved:
            print(f"ETF {ticker}: no holdings yet (run scripts/clean_export.py and put its files in data/history/)")
    if "auto" in saved:
        keep["auto"] = saved["auto"]
    saved_f.write_text(json.dumps(keep, ensure_ascii=False, indent=1, sort_keys=True))
    return out


def _fund(ticker, name, kind, weights, by_name, artist_rows, day_i, days, tot_min, rnd, listed=None):
    n = len(days)
    cap, vol, mins = [0.0] * n, [0] * n, [0.0] * n
    for a, w in weights.items():
        for x in artist_rows[a]:
            i = day_i.get(x[0])
            if i is None:
                continue
            cap[i] += w * (x[1] or 0)
            vol[i] += x[2] or 0
            mins[i] += x[4] or 0
    firsts = [c for c in cap if c > 0]
    if not firsts:
        return None
    base = sum(firsts) / len(firsts)
    level = [100 * c / base for c in cap]
    series = []
    for i in range(n):
        lo = max(0, i - 29)
        v30 = sum(vol[lo:i + 1])
        vwap = sum(level[k] * vol[k] for k in range(lo, i + 1)) / v30 if v30 else None
        series.append([days[i], rnd(level[i], 2), vol[i], rnd(vwap, 2), rnd(mins[i], 1)])
    lag = level[-31] if n > 30 else None
    last30, all30 = sum(mins[-30:]), sum(tot_min[-30:])
    members = sorted(weights, key=lambda a: -weights[a])
    active = sum(1 for a in members if any((x[2] or 0) > 0 for x in artist_rows[a][-30:]))
    out = {
        "name": name if name.lower().endswith("etf") else f"{name} ETF", "genre": name, "ticker": ticker, "etf": kind,
        "members": [by_name[a]["ticker"] for a in members], "weights": [rnd(weights[a], 4) for a in members],
        "latest": {"level": rnd(level[-1], 2), "return_30": rnd(level[-1] / lag - 1) if lag else None,
                   "vwap_30": series[-1][3], "members": active,
                   "tracking_30": rnd(last30 / all30, 4) if all30 else None},
        "series": series,
    }
    if listed:
        out["latest"].update(listed)
    return out


def _auto(root, specs, bar, by_name, artist_rows, day_i, days, tot_min, taken):
    """Playlists that list themselves: share of rolling 90-day listening going to their artists."""
    root = Path(root)
    excluded = {src.split(":", 1)[1].strip() for _, _, src in specs if src.startswith("exclude:")}
    explicit = {src.split(":", 1)[1].strip() for _, _, src in specs if src.startswith("playlist:")}
    saved_f = root / "data" / "etf_holdings.json"
    saved = json.loads(saved_f.read_text()) if saved_f.exists() else {}
    playlists = _read_gz(root / "data" / "history" / "spotify_playlists_clean.json.gz")
    if playlists is not None:
        pools = {p["name"]: _count(p["tracks"]) for p in playlists}
    else:
        pools = saved.get("auto", {})   # the daily rebuild: only playlists that listed before
    n = len(days)
    mins = {}
    for a, rows in artist_rows.items():
        m = [0.0] * n
        for x in rows:
            i = day_i.get(x[0])
            if i is not None:
                m[i] = x[4] or 0
        mins[a] = m
    def roll(arr):
        out, run = [0.0] * n, 0.0
        for i in range(n):
            run += arr[i] - (arr[i - 90] if i >= 90 else 0)
            out[i] = run
        return out
    tot90 = roll(tot_min)
    rolled = {}
    found = []
    for name, w in pools.items():
        if name in excluded or name in explicit:
            continue
        arts = [a for a in w if a in by_name]
        if len(arts) < MIN_ARTISTS or len(w) > MAX_ARTISTS:
            continue
        held = [0.0] * n
        for a in arts:
            r = rolled.get(a) or rolled.setdefault(a, roll(mins[a]))
            for i in range(n):
                held[i] += r[i]
        share = [held[i] / tot90[i] if tot90[i] else 0 for i in range(n)]
        status, on_day, low_run, first_on = None, None, 0, None
        for i in range(90 if n > 90 else 0, n):   # judge only once a full 90-day window exists
            if status != "listed" and share[i] >= bar:
                status, on_day, low_run = "listed", days[i], 0
                first_on = first_on or days[i]
            elif status == "listed":
                low_run = low_run + 1 if share[i] < bar / 2 else 0
                if low_run >= DELIST_DAYS:
                    status, on_day = "delisted", days[i]
        if status:
            found.append((status, share[-1], name, {a: w[a] for a in arts}, first_on, on_day))
    listed = sorted([f for f in found if f[0] == "listed"], key=lambda f: -f[1])[:MAX_AUTO]
    gone = sorted([f for f in found if f[0] == "delisted"], key=lambda f: f[5], reverse=True)[:15]
    keep = listed + gone
    saved["auto"] = {f[2]: f[3] for f in keep}
    saved_f.write_text(json.dumps(saved, ensure_ascii=False, indent=1, sort_keys=True))
    out = []
    for status, share, name, w, first_on, on_day in keep:
        total = sum(w.values())
        out.append((auto_ticker(name, taken), name, {a: v / total for a, v in w.items()},
                    {"status": status, "share_90": round(share, 4), "listed_on": first_on, "delisted_on": on_day if status == "delisted" else None}))
    return out


def build(root, con, artists, artist_rows, days, rnd):
    specs = load_list(root)
    if not specs:
        return []
    by_name = {a["name"]: a for a in artists}
    taken = {a["ticker"] for a in artists} | {t for t, _, _ in specs}
    plain = [x for x in specs if not x[2].startswith(("playlists", "exclude:"))]
    held = holdings(root, con, plain)
    day_i = {d: i for i, d in enumerate(days)}
    n = len(days)
    tot_min = [0.0] * n
    for rows in artist_rows.values():
        for x in rows:
            i = day_i.get(x[0])
            if i is not None:
                tot_min[i] += x[4] or 0
    etfs = []
    for ticker, name, source in plain:
        raw = {a: w for a, w in held.get(ticker, {}).items() if a in by_name}
        total = sum(raw.values())
        if not total:
            continue
        f = _fund(ticker, name, source.split(":")[0], {a: w / total for a, w in raw.items()}, by_name, artist_rows, day_i, days, tot_min, rnd)
        if f:
            f["holdings_listed"] = len(held.get(ticker, {}))
            etfs.append(f)
    auto_row = next((src for _, _, src in specs if src.startswith("playlists")), None)
    if auto_row:
        bar = float(auto_row.split(":", 1)[1]) / 100 if ":" in auto_row else LIST_AT
        for ticker, name, weights, listed in _auto(root, specs, bar, by_name, artist_rows, day_i, days, tot_min, taken):
            f = _fund(ticker, name, "playlist", weights, by_name, artist_rows, day_i, days, tot_min, rnd, listed)
            if f:
                f["holdings_listed"] = len(weights)
                etfs.append(f)
    return etfs
