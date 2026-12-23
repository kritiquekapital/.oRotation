"""ETFs: funds of artists, priced from their members' Rotation prices.

data/etfs.csv lists the ETFs to publish (ticker,name,source). Only listed ones are built, so a
playlist's name goes public only if you put it there. Sources:

  playlist:<exact playlist name>   holdings = the playlist's artists, weighted by how many tracks each has
  liked                            holdings = your Liked Songs, weighted the same way
  late-night                       holdings = the 40 artists you play most between midnight and 5 AM (Eastern),
                                   weighted by those minutes

Playlist and Liked Songs holdings come from data/history/spotify_playlists_clean.json.gz and
data/history/spotify_library_clean.json.gz (written by scripts/clean_export.py; keep them out of a
public repo). Each build saves the holdings of the listed ETFs to data/etf_holdings.json, which is
safe to commit, so the daily rebuild works without the full playlist files.

Level: each day, the holdings' prices times their weights, added up and rebased so 100 = the fund's
average over every day with listening, like the genre indexes.
"""
import csv, gzip, json
from pathlib import Path


def load_list(root):
    f = Path(root) / "data" / "etfs.csv"
    if not f.exists():
        return []
    with f.open() as fh:
        return [(r["ticker"].strip().upper(), r["name"].strip(), r["source"].strip())
                for r in csv.DictReader(fh) if r.get("ticker") and r.get("source")]


def _read_gz(path):
    return json.load(gzip.open(path, "rt", encoding="utf-8")) if path.exists() else None


def _count(tracks):
    w = {}
    for t in tracks:
        a = (t.get("artist") or "").strip()
        if a:
            w[a] = w.get(a, 0) + 1
    return w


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
    saved_f.write_text(json.dumps(keep, ensure_ascii=False, indent=1, sort_keys=True))
    return out


def build(root, con, artists, artist_rows, days, rnd):
    specs = load_list(root)
    if not specs:
        return []
    by_name = {a["name"]: a for a in artists}
    held = holdings(root, con, specs)
    day_i = {d: i for i, d in enumerate(days)}
    n = len(days)
    tot_min = [0.0] * n
    for rows in artist_rows.values():
        for x in rows:
            i = day_i.get(x[0])
            if i is not None:
                tot_min[i] += x[4] or 0
    etfs = []
    for ticker, name, source in specs:
        raw = {a: w for a, w in held.get(ticker, {}).items() if a in by_name}
        total = sum(raw.values())
        if not total:
            continue
        weights = {a: w / total for a, w in raw.items()}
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
            continue
        base = sum(firsts) / len(firsts)
        level = [100 * c / base for c in cap]
        series = []
        for i in range(n):
            lo = max(0, i - 29)
            v30 = sum(vol[lo:i + 1])
            vwap = sum(level[k] * vol[k] for k in range(lo, i + 1)) / v30 if v30 else None
            series.append([days[i], rnd(level[i], 2), vol[i], rnd(vwap, 2), rnd(mins[i], 1)])
        lag = level[-31] if n > 30 else None
        last30 = sum(mins[-30:]); all30 = sum(tot_min[-30:])
        members = sorted(weights, key=lambda a: -weights[a])
        active = sum(1 for a in members if any((x[2] or 0) > 0 for x in artist_rows[a][-30:]))
        etfs.append({
            "name": f"{name} ETF" if not name.lower().endswith("etf") else name, "genre": name, "ticker": ticker,
            "etf": source.split(":")[0], "members": [by_name[a]["ticker"] for a in members],
            "weights": [rnd(weights[a], 4) for a in members],
            "holdings_listed": len(held.get(ticker, {})),
            "latest": {"level": rnd(level[-1], 2), "return_30": rnd(level[-1] / lag - 1) if lag else None,
                       "vwap_30": series[-1][3], "members": active,
                       "tracking_30": rnd(last30 / all30, 4) if all30 else None},
            "series": series,
        })
    return etfs
