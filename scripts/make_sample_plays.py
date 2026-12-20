"""Make SAMPLE listening history in the same shape as Spotify's Extended streaming
history, so the pipeline and page can be built before the real export arrives.
The artist names are real; every play count is invented.
Output: data/raw/Streaming_History_Audio_SAMPLE.json

Run from the project folder:  python3 scripts/make_sample_plays.py
"""
import csv, json, math, random
from datetime import datetime, timedelta, timezone
from pathlib import Path

random.seed(26)
ROOT = Path(__file__).resolve().parent.parent
START, END = datetime(2023, 7, 1), datetime(2026, 12, 15)
DAYS = (END - START).days
D = lambda iso: (datetime.fromisoformat(iso) - START).days   # day number of a date

# Story shapes: expected plays per day on day d. Mixed together so the market has
# steady blue chips, spikes, slow risers, fades, delistings, relistings and penny stocks.
def steady(base, wobble=0.3, period=60):
    return lambda d: base * (1 + wobble * math.sin(d / period))
def spike(base, peak, day, width=25):
    return lambda d: base + peak * math.exp(-((d - day) / width) ** 2)
def drop(peak, day, decay=35):
    """A release: jumps on release day, then cools off."""
    return lambda d: 0 if d < day else peak * math.exp(-(d - day) / decay)
def riser(start_day, top, ramp=200):
    return lambda d: 0.03 if d < start_day else min(top, 0.03 + top * (d - start_day) / ramp)
def fade(base, end_day):
    return lambda d: max(0.0, base * (1 - d / end_day))
def newcomer(start_day, level):
    return lambda d: 0 if d < start_day else level
def winter(base, peak):
    return lambda d: base + peak * max(0, math.cos(2 * math.pi * (d - 170) / 365)) ** 6
def returner(base, off, on):
    return lambda d: base if d < off or d >= on else 0
def penny(level=0.03):
    return lambda d: level
def mix(*fs):
    return lambda d: sum(f(d) for f in fs)

# Spikes line up with the real release dates in data/releases.csv; the listening itself is invented.
STORIES = {
    "Lizzy McAlpine": mix(steady(2.0), drop(6, D("2024-04-05"))),
    "Big Thief": mix(steady(1.8, 0.5, 45), drop(5, D("2025-09-05"))),
    "Adrianne Lenker": riser(D("2024-03-22"), 1.6, 120),
    "Smog": mix(steady(1.4, 0.2), spike(0, 5, 1150, 18)),
    "Phoebe Bridgers": fade(2.8, 900),
    "boygenius": mix(penny(0.4), drop(7, D("2023-10-13"), 30)),
    "MJ Lenderman": riser(D("2024-09-06") - 10, 2.6, 160),
    "Wednesday": mix(penny(0.05), riser(D("2025-09-19"), 1.4, 90)),
    "Feeble Little Horse": mix(steady(0.9, 0.6, 30), spike(0, 4, 760)),
    "Ethel Cain": mix(steady(2.0), drop(10, D("2025-01-08"), 40), drop(6, D("2025-08-08"), 30)),
    "Fontaines D.C.": mix(steady(1.2), drop(7, D("2024-08-23"), 30)),
    "Gang of Four": returner(1.0, 300, 1100),
    "Joy Division": winter(0.3, 2.5),
    "Sade": steady(2.8, 0.25, 90),
    "Erykah Badu": steady(1.5, 0.4, 70),
    "Jill Scott": mix(penny(0.04), spike(0, 3, 1180, 20)),
    "D'Angelo": newcomer(DAYS - 60, 2.2),
    "deadmau5": steady(1.6, 0.6, 50),
    "CREAM SODA": mix(steady(1.8, 0.3, 40), spike(0, 5, 300)),
    "Daft Punk": winter(0.6, 1.8),
    "Lady Gaga": mix(steady(0.8), drop(3, D("2024-09-27"), 20), drop(6, D("2025-03-07"), 35)),
    "Adele": fade(1.6, 700),
    "Whitney Houston": penny(0.05),
    "Madonna": penny(0.03),
    "Aretha Franklin": returner(0.8, 500, 1180),
    "Green Day": mix(fade(2.0, 560), drop(4, D("2024-01-19"), 20)),
    "Fleetwood Mac": steady(1.1, 0.5, 120),
    "Goo Goo Dolls": mix(penny(0.04), spike(0, 2.5, 880, 15)),
    "Pantera": penny(0.04),
    "KISS": penny(0.02),
}

def skip_chance(story, d):
    """You skip more of an artist when you're cooling on them: compare now with 60 days ago."""
    now, then = story(d), story(max(0, d - 60))
    cooling = max(0.0, 1 - now / then) if then > 0.05 else 0.0
    return min(0.6, 0.1 + 0.35 * cooling)

with (ROOT / "data" / "artists.csv").open() as f:
    GENRE = {r["artist"]: r["genre"] for r in csv.DictReader(f)}

def poisson(lam):
    if lam <= 0: return 0
    L, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= random.random()
        if p <= L: return k
        k += 1

rows = []
for d in range(DAYS + 1):
    day = START + timedelta(days=d)
    queue = []
    for name, story in STORIES.items():
        queue += [name] * poisson(story(d))
    skip_p = {name: skip_chance(story, d) for name, story in STORIES.items()}
    if not queue:
        continue
    # Listening clusters by genre (mood), with some randomness, across 1 to 3 sessions a day.
    mood = {g: random.random() for g in sorted(set(GENRE.values()))}
    queue.sort(key=lambda a: mood[GENRE[a]] + random.random() * 0.35)
    cuts = sorted(random.sample(range(1, len(queue)), k=min(len(queue) - 1, random.randint(0, 2)))) if len(queue) > 1 else []
    sessions = [queue[i:j] for i, j in zip([0] + cuts, cuts + [len(queue)])]
    hours = sorted(random.sample([8, 12, 16, 19, 22], k=len(sessions)))
    for session, hour in zip(sessions, hours):
        t = day.replace(hour=hour, minute=random.randint(0, 59))
        for name in session:
            skipped = random.random() < skip_p[name]
            ms = random.randint(4_000, 29_000) if skipped else random.randint(30_000, 300_000)
            t += timedelta(milliseconds=ms + random.randint(0, 15_000))
            rows.append({
                "ts": (t + timedelta(hours=5)).replace(tzinfo=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "platform": "ios",
                "ms_played": ms,
                "conn_country": "US",
                "master_metadata_track_name": None,
                "master_metadata_album_artist_name": name,
                "master_metadata_album_album_name": None,
                "spotify_track_uri": None,
                "reason_start": "trackdone",
                "reason_end": "fwdbtn" if skipped else "trackdone",
                "shuffle": True,
                "skipped": skipped,
                "offline": False,
                "incognito_mode": False,
            })

out = ROOT / "data" / "raw" / "Streaming_History_Audio_SAMPLE.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(rows))
print(f"wrote {len(rows)} sample plays for {len(STORIES)} artists to {out}")
