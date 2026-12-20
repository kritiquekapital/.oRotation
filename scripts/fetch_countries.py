"""Optional: look up each artist's home country on MusicBrainz and add it to data/artist_countries.csv.

Run from the project folder:  python3 scripts/fetch_countries.py
No key needed. It only asks about artists that aren't in the file yet, one per second
(MusicBrainz's limit), and only keeps a result whose name matches exactly with a full score.
Check new rows by hand: a common name can match the wrong artist, and a band's "country" is
where MusicBrainz says it formed. Blank a row's country to leave that artist out of the world markets.
"""
import csv, json, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "artist_countries.csv"
UA = "rotation/0.1 (personal portfolio project)"

names = []
with (ROOT / "data" / "artists.csv").open() as f:
    names += [r["artist"] for r in csv.DictReader(f)]
market = ROOT / "docs" / "data" / "market.json"
if market.exists():
    names += [a["name"] for a in json.loads(market.read_text())["artists"]]
names = list(dict.fromkeys(names))

have = {}
if OUT.exists():
    with OUT.open() as f:
        have = {r["artist"]: r["country"] for r in csv.DictReader(f)}

for name in names:
    if name in have:
        continue
    url = "https://musicbrainz.org/ws/2/artist/?" + urllib.parse.urlencode({"query": f'artist:"{name}"', "fmt": "json", "limit": 5})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=20) as r:
            hits = json.load(r).get("artists", [])
    except Exception as e:
        print(f"  {name}: {e}"); time.sleep(1); continue
    hit = next((h for h in hits if h.get("score") == 100 and h.get("name", "").casefold() == name.casefold()), None)
    code = (hit or {}).get("country") or ""
    if not code and hit:
        codes = ((hit.get("area") or {}).get("iso-3166-1-codes") or [])
        code = codes[0] if codes else ""
    have[name] = code
    print(f"  {name}: {code or 'not found'}")
    time.sleep(1.1)

with OUT.open("w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["artist", "country"])
    for k in sorted(have, key=str.casefold):
        w.writerow([k, have[k]])
print(f"saved {len(have)} artists to {OUT}")
