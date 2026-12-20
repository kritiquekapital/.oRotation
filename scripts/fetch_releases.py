"""Optional: fill data/releases.csv with album and EP release dates from MusicBrainz.

Run from the project folder:  python3 scripts/fetch_releases.py
It looks up every artist in data/artists.csv, keeps albums and EPs (no live albums or
compilations) released since your history starts, and adds rows that aren't already in the
file. Check the result by hand: MusicBrainz can pick the wrong artist for common names.
MusicBrainz asks for at most 1 request a second and a User-Agent that names your app.
"""
import csv, json, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SINCE = "2023-07-01"
UA = "rotation/0.1 (personal portfolio project)"

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.load(r)
    time.sleep(1.1)
    return data

with (ROOT / "data" / "artists.csv").open() as f:
    artists = [r["artist"] for r in csv.DictReader(f)]
rfile = ROOT / "data" / "releases.csv"
existing = set()
if rfile.exists():
    with rfile.open() as f:
        existing = {(r["artist"], r["title"]) for r in csv.DictReader(f)}

new = []
for name in artists:
    q = urllib.parse.quote(f'artist:"{name}"')
    hits = get(f"https://musicbrainz.org/ws/2/artist/?query={q}&fmt=json&limit=1").get("artists", [])
    if not hits:
        print(f"  no match for {name}"); continue
    mbid = hits[0]["id"]
    groups = get(f"https://musicbrainz.org/ws/2/release-group?artist={mbid}&type=album|ep&fmt=json&limit=100").get("release-groups", [])
    for g in groups:
        day = g.get("first-release-date", "")
        if len(day) == 10 and day >= SINCE and not g.get("secondary-types") and (name, g["title"]) not in existing:
            new.append({"artist": name, "date": day, "title": g["title"], "type": g.get("primary-type", "Album")})
    print(f"  {name}: {hits[0]['name']} ({len(groups)} release groups)")

needs_header = not rfile.exists() or rfile.stat().st_size == 0
with rfile.open("a", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["artist", "date", "title", "type"])
    if needs_header:
        w.writeheader()
    w.writerows(sorted(new, key=lambda r: r["date"]))
print(f"added {len(new)} releases to {rfile}")
