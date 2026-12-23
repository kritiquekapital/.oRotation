"""Build the site's data from the raw Spotify export.

Writes docs/data/market.json (summary, indexes, edges) and each artist's daily history in 16
gzipped packs, docs/data/packs/NN.json.gz, so the page loads only the pack of the ticker you open.

1. Put the Streaming_History_Audio_*.json files from Spotify's ZIP in data/raw/
   (delete the SAMPLE file when the real data arrives).
2. Tag artists in data/artists.csv (artist,ticker,genre). Untagged artists get an automatic
   ticker and land in the "Untagged" index. Release dates go in data/releases.csv
   (fill it by hand, or run scripts/fetch_releases.py).
3. Run from the project folder:  python3 scripts/build.py

Needs DuckDB:  python3 -m pip install duckdb
"""
import csv, gzip, json, re, shutil, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
import duckdb

sys.path.insert(0, str(Path(__file__).resolve().parent))
import etfs as etf_lib, news, regions

ROOT = Path(__file__).resolve().parent.parent
RAW = sorted((ROOT / "data" / "raw").glob("Streaming_History_Audio_*.json"))
HISTORY = ROOT / "data" / "history"
SPOTIFY_CLEAN = HISTORY / "spotify_plays.json.gz"   # the export minus private fields (IP, username, device)
LASTFM = HISTORY / "lastfm_scrobbles.json.gz"      # written by scripts/lastfm_sync.py
KEEP = ["ts", "ms_played", "master_metadata_album_artist_name", "master_metadata_track_name", "skipped", "reason_end"]
if not RAW and not SPOTIFY_CLEAN.exists() and not LASTFM.exists():
    raise SystemExit("No data: put Spotify's Streaming_History_Audio_*.json files in data/raw/, or run lastfm_sync.py")

INDEX_TICKERS = {"Indie folk": "FOLK", "Indie rock": "INDY", "Post-punk": "POST", "Neo-soul": "SOUL",
                 "Electronic": "ELEC", "Pop": "POPX", "Rock": "ROCK", "Untagged": "MISC", "Total market": "MKT"}

info = []
afile = ROOT / "data" / "artists.csv"
if afile.exists():
    with afile.open() as f:
        info = [(r["artist"], r["ticker"].strip().upper(), r["genre"].strip()) for r in csv.DictReader(f)]

releases = {}
rfile = ROOT / "data" / "releases.csv"
if rfile.exists():
    with rfile.open() as f:
        for r in csv.DictReader(f):
            releases.setdefault(r["artist"], []).append((r["date"], r["title"], r["type"] or "Album"))

con = duckdb.connect()
cols = ", ".join(KEEP)
# fixed column types, so a column that happens to be empty in one file still lines up
typed = ("CAST(ts AS VARCHAR) AS ts, CAST(ms_played AS BIGINT) AS ms_played, "
         "CAST(master_metadata_album_artist_name AS VARCHAR) AS master_metadata_album_artist_name, "
         "CAST(master_metadata_track_name AS VARCHAR) AS master_metadata_track_name, "
         "CAST(skipped AS BOOLEAN) AS skipped, CAST(reason_end AS VARCHAR) AS reason_end")
if RAW:
    # Fresh export on this computer: load it and save a cleaned copy that's safe to commit,
    # so the daily GitHub Action can rebuild without the raw files.
    con.execute(f"CREATE TABLE raw_plays AS SELECT {typed}, 'spotify' AS source FROM read_json_auto(?, union_by_name = true)",
                [[str(p) for p in RAW]])
    HISTORY.mkdir(parents=True, exist_ok=True)
    con.execute(f"COPY (SELECT {cols} FROM raw_plays ORDER BY ts) TO '{SPOTIFY_CLEAN}' (FORMAT JSON, ARRAY true, COMPRESSION gzip)")
elif SPOTIFY_CLEAN.exists():
    con.execute(f"CREATE TABLE raw_plays AS SELECT {typed}, 'spotify' AS source FROM read_json_auto(?)", [str(SPOTIFY_CLEAN)])
else:
    con.execute("CREATE TABLE raw_plays (ts VARCHAR, ms_played BIGINT, master_metadata_album_artist_name VARCHAR, "
                "master_metadata_track_name VARCHAR, skipped BOOLEAN, reason_end VARCHAR, source VARCHAR)")

if LASTFM.exists():
    # Last.fm fills in after the export. Only scrobbles newer than the newest Spotify play are used,
    # so the overlap never counts twice. Scrobbles carry no play length, so each one gets that
    # artist's typical full-play length from the export (3.5 minutes if the artist is new).
    # They also carry no skips: Last.fm only logs tracks you played at least half of.
    aliases = {}
    afile2 = ROOT / "data" / "lastfm_aliases.csv"
    if afile2.exists():
        with afile2.open() as f:
            aliases = {r["lastfm_name"]: r["spotify_name"] for r in csv.DictReader(f)}
    with gzip.open(LASTFM, "rt") as f:
        scrobbles = json.load(f)
    cutoff = con.execute("SELECT MAX(CAST(ts AS TIMESTAMPTZ)) FROM raw_plays").fetchone()[0]
    typical = dict(con.execute("""SELECT master_metadata_album_artist_name, MEDIAN(ms_played) FROM raw_plays
                                  WHERE ms_played >= 30000 GROUP BY 1""").fetchall())
    rows = []
    for sc in scrobbles:
        when = datetime.fromtimestamp(sc["uts"], tz=timezone.utc)
        if cutoff is not None and when <= cutoff:
            continue
        artist = aliases.get(sc["artist"], sc["artist"])
        rows.append((when.strftime("%Y-%m-%dT%H:%M:%SZ"), int(typical.get(artist, 210000)), artist, sc["track"], None, None, "lastfm"))
    con.executemany("INSERT INTO raw_plays VALUES (?, ?, ?, ?, ?, ?, ?)", rows)
    print(f"Last.fm: {len(rows)} scrobbles after {cutoff or 'the start'} added")

con.execute("CREATE TABLE artist_info (artist VARCHAR, ticker VARCHAR, genre VARCHAR)")
if info:
    con.executemany("INSERT INTO artist_info VALUES (?, ?, ?)", info)
con.execute((ROOT / "scripts" / "metrics.sql").read_text())

def r(x, n=3):
    return None if x is None else round(float(x), n)

# Tickers: from artists.csv, else made from the name (letters only, up to 4, made unique).
used = {t for _, t, _ in info}
# keep artist tickers clear of the genre and city index tickers (Post Malone would otherwise be POST, the post-punk index)
used |= {t for t, _, _ in etf_lib.load_list(ROOT) if t}
used |= set(INDEX_TICKERS.values()) | set(regions.REGIONS) | {re.sub(r"[^A-Z0-9]", "", g.upper())[:4] for _, _, g in info if g}
ticker_of = {a: t for a, t, _ in info}
def auto_ticker(name):
    letters = re.sub(r"[^A-Za-z0-9]", "", name).upper() or "X"
    base = letters[:4]
    t, k = base, 2
    while t in used:
        t, k = f"{base[:3]}{k}", k + 1
    used.add(t)
    return t

out_dir = ROOT / "docs" / "data"
# Artist files go into PACKS gzipped bundles (docs/data/packs/00.json.gz ...), so the site is a
# couple dozen files instead of one per artist. app.js finds an artist's pack with the same sum.
PACKS = 16
pack_of = lambda t: sum(ord(c) for c in t) % PACKS
packs = [{} for _ in range(PACKS)]
shutil.rmtree(out_dir / "artists", ignore_errors=True)   # the old one-file-per-artist layout
pack_dir = out_dir / "packs"
shutil.rmtree(pack_dir, ignore_errors=True)
pack_dir.mkdir(parents=True)

weights = dict(con.execute("SELECT artist, weight FROM index_weights").fetchall())
images, colors = {}, {}
ifile = ROOT / "data" / "artist_images.csv"
if ifile.exists():
    with ifile.open() as f:
        for row in csv.DictReader(f):
            if (row.get("image") or "").startswith("https://"):
                images[row["artist"]] = row["image"]
            if re.fullmatch(r"#[0-9a-fA-F]{6}", (row.get("color") or "").strip()):
                colors[row["artist"]] = row["color"].strip().lower()
artists, feed, artist_rows = [], [], {}
# The song behind each day: for every artist and day, the track you played the most minutes of,
# and each artist's five most played tracks. Days or plays with no track name are skipped.
day_song, top_tracks = {}, {}
for artist, day, track, mins in con.execute("""SELECT artist, strftime(day, '%Y-%m-%d'), track, SUM(minutes)
                                              FROM plays WHERE track IS NOT NULL AND track <> '' GROUP BY 1, 2, 3""").fetchall():
    best = day_song.setdefault(artist, {})
    if day not in best or mins > best[day][1] or (mins == best[day][1] and track < best[day][0]):
        best[day] = (track, mins)
for artist, track, n in con.execute("""SELECT artist, track, COUNT(*) FROM plays WHERE track IS NOT NULL AND track <> ''
                                       GROUP BY 1, 2 ORDER BY 1, 3 DESC, 2""").fetchall():
    if len(top_tracks.setdefault(artist, [])) < 5:
        top_tracks[artist].append([track, n])
countries = regions.load_countries(ROOT)
first_day = con.execute("SELECT MIN(day) FROM artist_day").fetchone()[0]
news.WARMUP_UNTIL = str(first_day + timedelta(days=90)) if first_day else ""
calendar = []
for name, genre in con.execute("""SELECT DISTINCT m.artist, COALESCE(i.genre, 'Untagged')
                                  FROM metrics m LEFT JOIN artist_info i USING (artist) ORDER BY 1""").fetchall():
    ticker = ticker_of.get(name) or auto_ticker(name)
    rows = con.execute("""
        SELECT strftime(day, '%Y-%m-%d'), price, volume, vwap_30, minutes, short_interest_30, tier, fiery,
               return_30, volatility_90, market_share_90, heat, return_90, pace, songs_365, days_365, minutes_part
        FROM metrics WHERE artist = ? ORDER BY day""", [name]).fetchall()
    last = rows[-1]
    a = {
        "name": name, "ticker": ticker, "genre": genre, "index": INDEX_TICKERS.get(genre, re.sub(r"[^A-Z0-9]", "", genre.upper())[:4] or "MISC"),
        "first_day": rows[0][0], "index_weight": r(weights.get(name), 4),
        "latest": {"price": r(last[1]), "volume": last[2], "vwap_30": r(last[3]),
                   "short_interest_30": r(last[5]), "tier": last[6], "fiery": bool(last[7]),
                   "return_30": r(last[8]), "volatility_90": r(last[9]), "market_share_90": r(last[10], 4),
                   "heat": r(last[11]), "return_90": r(last[12]), "days": sum(1 for x in rows if x[2]),
                   "pace": r(last[13]), "songs_365": last[14], "days_365": last[15]},
    }
    if name in images:
        a["image"] = images[name]
    if name in colors:
        a["color"] = colors[name]
    if name in countries:
        a["country"] = countries[name]
        a["region"] = regions.REGION_OF.get(countries[name])
    artist_rows[name] = rows
    artists.append(a)
    rel = sorted(releases.get(name, []))
    price_on = {x[0]: x[1] for x in rows}
    for d, t, k in rel:   # the release calendar: each drop and how the price moved two weeks later
        day0 = datetime.strptime(d, "%Y-%m-%d").date()
        before = price_on.get(str(day0 - timedelta(days=1)))
        after = price_on.get(str(day0 + timedelta(days=14)))
        calendar.append({"day": d, "ticker": ticker, "title": t, "type": k,
                         "move_14": r(after / before - 1) if before and after is not None and before >= 5 else None})
    feed += news.artist_news(a, [x[:8] + (x[16],) for x in rows], rel)
    # day, price, volume, vwap_30, minutes, short interest, heat (the 7-day line)
    out = {
        "series": [[x[0], r(x[1]), x[2], r(x[3]), r(x[4], 1), r(x[5]), r(x[11])] for x in rows],
        "fiery_days": [x[0] for x in rows if x[7]],
        "releases": [{"day": d, "title": t, "type": k} for d, t, k in rel],
    }
    if name in day_song:   # songs: each day's top track as a number into a short list of names, to keep the file small
        counts = {}
        for t, _ in day_song[name].values():
            counts[t] = counts.get(t, 0) + 1
        songs = sorted(counts, key=lambda t: (-counts[t], t))
        num_of = {t: i for i, t in enumerate(songs)}
        out["songs"] = songs
        out["song_day"] = {d: num_of[t] for d, (t, _) in sorted(day_song[name].items())}
    if name in top_tracks:
        out["top_tracks"] = top_tracks[name]
    packs[pack_of(ticker)][ticker] = out

indexes = []
for (idx,) in con.execute("SELECT DISTINCT idx FROM index_day ORDER BY idx = 'Total market' DESC, idx").fetchall():
    rows = con.execute("""SELECT strftime(day, '%Y-%m-%d'), level, volume, vwap_30, minutes, return_30, members
                          FROM index_day WHERE idx = ? ORDER BY day""", [idx]).fetchall()
    last = rows[-1]
    members = [a for a in artists if idx == "Total market" or a["genre"] == idx]
    indexes.append({
        "name": idx if idx == "Total market" else f"{idx} index",
        "genre": idx, "ticker": INDEX_TICKERS.get(idx, re.sub(r"[^A-Z0-9]", "", idx.upper())[:4] or "MISC"),
        "members": [a["ticker"] for a in sorted(members, key=lambda a: -(a["latest"]["market_share_90"] or 0))],
        "latest": {"level": r(last[1], 2), "return_30": r(last[5]), "vwap_30": r(last[3], 2), "members": last[6]},
        "series": [[d, r(l, 2), v, r(w, 2), r(m, 1)] for d, l, v, w, m, *_ in rows],
    })
    feed += news.index_news(indexes[-1], rows)

# Alpha: an artist's 30-day return minus its genre index's 30-day return.
idx_ret = {x["ticker"]: x["latest"]["return_30"] for x in indexes}
for a in artists:
    ar, ir = a["latest"]["return_30"], idx_ret.get(a["index"])
    a["latest"]["alpha_30"] = None if ar is None or ir is None else r(ar - ir)

economy = con.execute("""SELECT strftime(day, '%Y-%m-%d'), round(SUM(minutes), 1)
                         FROM artist_day GROUP BY day ORDER BY day""").fetchall()
feed += news.economy_news(economy)
# World markets: regional exchanges built from artists' home countries
region_idx = regions.region_indexes(artists, artist_rows, [d for d, _ in economy], r)
# ETFs: playlists, Liked Songs and listening-built funds from data/etfs.csv
etfs = etf_lib.build(ROOT, con, artists, artist_rows, [d for d, _ in economy], r)
for x in etfs:
    feed += news.index_news(x, x["series"])
for x in region_idx:
    feed += news.index_news(x, x["series"])
for k, pk in enumerate(packs):
    with gzip.open(pack_dir / f"{k:02d}.json.gz", "wt", encoding="utf-8") as fh:
        json.dump(pk, fh, ensure_ascii=False, separators=(",", ":"))
(out_dir / "countries.json").write_text(json.dumps(countries, ensure_ascii=False, sort_keys=True, separators=(",", ":")))
feed.sort(key=lambda e: (e["day"], e["ticker"], e["kind"], e["text"]), reverse=True)
tick = {a["name"]: a["ticker"] for a in artists}
edges = con.execute("SELECT a, b, weight FROM edges ORDER BY weight DESC, a, b").fetchall()

(out_dir / "market.json").write_text(json.dumps({
    "as_of": economy[-1][0],
    "economy": economy,
    "indexes": indexes,
    "regions": region_idx,
    "etfs": etfs,
    "releases": sorted(calendar, key=lambda x: (x["day"], x["ticker"]), reverse=True),
    "artists": artists,
    "edges": [{"a": tick[a], "b": tick[b], "weight": w} for a, b, w in edges],
    "news": feed,
    "packs": PACKS,
}, separators=(",", ":")))
size = (out_dir / "market.json").stat().st_size // 1024
print(f"{len(artists)} artists, {len(indexes)} indexes, {len(region_idx)} regions, {len(etfs)} ETFs, {len(edges)} edges, {len(feed)} news items; market.json {size} KB")

# the picture that shows when the link is shared (docs/og.png); skipped without Pillow
try:
    import make_share
    make_share.main(ROOT)
except ImportError as e:
    print(f"share image skipped ({e}); install Pillow to draw it")
