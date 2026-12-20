"""Make a TEST Spotify export with ~100 real artists from around the world and invented listening,
to try the "Try it with your own listening" panel or the build. Nothing in it is anyone's real
listening. Output: data/test/rotation_test_export_global.zip (about 2 MB), laid out like Spotify's
download, with fake private fields (IP, username) so you can see the page drop them.

Run from the project folder:  python3 scripts/make_global_test_export.py
To build the demo site from it instead of the 30-artist sample:
  copy the JSON files from the zip into data/raw/, copy data/test/artists_global.csv over
  data/artists.csv, then run python3 scripts/build.py
"""
import csv, io, json, math, random, zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

random.seed(2026)
ROOT = Path(__file__).resolve().parent.parent
START, END = datetime(2025, 1, 1), datetime(2026, 12, 15)
DAYS = (END - START).days

with (ROOT / "data" / "test" / "artists_global.csv").open(encoding="utf-8") as f:
    ARTISTS = [(r["artist"], r["genre"]) for r in csv.DictReader(f)]

# Popularity follows a power law, like real listening: a few blue chips, a long tail of penny stocks.
order = list(range(len(ARTISTS)))
random.shuffle(order)
base = {ARTISTS[i][0]: 10.0 / (rank + 1) ** 0.85 for rank, i in enumerate(order)}

def story(name):
    """Each artist gets a random shape on top of its base level."""
    b, kind = base[name], random.choice(["steady", "steady", "spike", "spike", "riser", "fade", "new", "gone", "season"])
    a, w = random.randint(0, DAYS), random.randint(15, 60)
    if kind == "steady": return lambda d: b * (1 + 0.4 * math.sin(d / random.randint(30, 120)))
    if kind == "spike":  return lambda d: b * 0.6 + (0 if d < a else b * 4 * math.exp(-(d - a) / w))
    if kind == "riser":  return lambda d: b * min(1.5, max(0.02, (d - a) / 150))
    if kind == "fade":   return lambda d: b * max(0, 1.4 - d / max(a, 120))
    if kind == "new":    return lambda d: 0 if d < a else b * 1.2
    if kind == "gone":   return lambda d: b if d < a else 0
    return lambda d: b * (0.3 + max(0, math.cos(2 * math.pi * (d - a) / 365)) ** 4 * 2)

STORIES = {n: story(n) for n, _ in ARTISTS}
GENRE = dict(ARTISTS)
PODCASTS = ["Song Exploder", "Switched on Pop", "Planet Money"]

def poisson(lam):
    if lam <= 0: return 0
    L, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= random.random()
        if p <= L: return k
        k += 1

by_year = {}
for d in range(DAYS + 1):
    day = START + timedelta(days=d)
    queue = [n for n, s in STORIES.items() for _ in range(poisson(s(d)))]
    if not queue: continue
    mood = {g: random.random() for g in sorted(set(GENRE.values()))}
    queue.sort(key=lambda a: mood[GENRE[a]] + random.random() * 0.4)
    t = day.replace(hour=random.choice([7, 12, 17, 21]), minute=random.randint(0, 59))
    for name in queue:
        skipped = random.random() < 0.15
        ms = random.randint(3_000, 29_000) if skipped else random.randint(30_000, 320_000)
        t += timedelta(milliseconds=ms + random.randint(0, 20_000))
        by_year.setdefault(t.year, []).append({
            "ts": (t + timedelta(hours=5)).replace(tzinfo=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "username": "test_user", "platform": "ios", "ms_played": ms, "conn_country": "US",
            "ip_addr": "203.0.113.7", "user_agent_decrypted": "test",   # fake: the page never reads these
            "master_metadata_track_name": f"{name} track {random.randint(1, 15)}",
            "master_metadata_album_artist_name": name, "master_metadata_album_album_name": f"{name} album",
            "spotify_track_uri": None, "episode_name": None, "episode_show_name": None, "spotify_episode_uri": None,
            "reason_start": "trackdone", "reason_end": "fwdbtn" if skipped else "trackdone",
            "shuffle": random.random() < 0.5, "skipped": skipped, "offline": False, "incognito_mode": False,
        })
    if random.random() < 0.3:  # the odd podcast, which has no artist and should be ignored
        t += timedelta(minutes=5)
        by_year[t.year].append({"ts": (t + timedelta(hours=5)).replace(tzinfo=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "username": "test_user", "platform": "ios", "ms_played": random.randint(600_000, 2_400_000), "conn_country": "US",
            "ip_addr": "203.0.113.7", "master_metadata_track_name": None, "master_metadata_album_artist_name": None,
            "master_metadata_album_album_name": None, "episode_name": "Episode", "episode_show_name": random.choice(PODCASTS),
            "reason_start": "clickrow", "reason_end": "trackdone", "skipped": None})

out = ROOT / "data" / "test" / "rotation_test_export_global.zip"
total = 0
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for year, rows in sorted(by_year.items()):
        total += len(rows)
        z.writestr(f"Spotify Extended Streaming History/Streaming_History_Audio_{year}_{0}.json", json.dumps(rows))
    z.writestr("Spotify Extended Streaming History/README.txt",
               "TEST DATA for .oRotation. Real artist names, invented listening. Not anyone's real history.\n")
print(f"wrote {total} rows for {len(ARTISTS)} artists to {out} ({out.stat().st_size // 1024} KB)")
