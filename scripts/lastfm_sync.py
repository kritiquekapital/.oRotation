"""Pull new Last.fm scrobbles into data/history/lastfm_scrobbles.json.gz.

Needs two environment variables (never put them in the repo):
  LASTFM_USER     your Last.fm username
  LASTFM_API_KEY  a free API key from Last.fm's API account page

Run from the project folder:  python3 scripts/lastfm_sync.py
It only asks Last.fm for scrobbles newer than the last one it saved, so it's quick to run daily.
build.py uses scrobbles only for time after your newest Spotify export play, so nothing counts twice.
"""
import gzip, json, os, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "history" / "lastfm_scrobbles.json.gz"
API = "https://ws.audioscrobbler.com/2.0/"
UA = "rotation/0.1 (personal portfolio project)"

def fetch_page(params):
    """One API call. Retries rate limits and server hiccups with a growing pause."""
    url = API + "?" + urllib.parse.urlencode(params)
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.load(r)
        except urllib.error.HTTPError as e:
            data = {"error": e.code, "message": str(e)}
        except (urllib.error.URLError, TimeoutError) as e:
            data = {"error": "network", "message": str(e)}
        if "error" not in data:
            return data
        # 29 = rate limit, 8/16 = temporary Last.fm errors, 5xx/network = try again
        if data["error"] in (29, 8, 16, "network") or (isinstance(data["error"], int) and data["error"] >= 500):
            time.sleep(2 ** attempt)
            continue
        raise SystemExit(f"Last.fm error {data['error']}: {data.get('message')}")
    raise SystemExit("Last.fm kept failing; try again later.")

def load():
    if OUT.exists():
        with gzip.open(OUT, "rt") as f:
            return json.load(f)
    return []

def parse(page):
    """Turn one getRecentTracks page into scrobble rows, skipping the track playing right now."""
    rows = []
    tracks = page.get("recenttracks", {}).get("track", [])
    if isinstance(tracks, dict):  # a single result comes back as an object, not a list
        tracks = [tracks]
    for t in tracks:
        if t.get("@attr", {}).get("nowplaying") == "true" or "date" not in t:
            continue
        rows.append({"uts": int(t["date"]["uts"]), "artist": t["artist"]["#text"],
                     "track": t.get("name"), "album": (t.get("album") or {}).get("#text")})
    return rows

def sync(user, key, fetch=fetch_page):
    saved = load()
    since = max((s["uts"] for s in saved), default=0)
    params = {"method": "user.getrecenttracks", "user": user, "api_key": key, "format": "json", "limit": 200}
    if since:
        params["from"] = since + 1
    new, page, pages = [], 1, 1
    while page <= pages:
        data = fetch(dict(params, page=page))
        pages = int(data.get("recenttracks", {}).get("@attr", {}).get("totalPages", 1) or 1)
        new += parse(data)
        page += 1
        time.sleep(0.25)  # stay well under Last.fm's request limit
    seen = {(s["uts"], s["artist"], s["track"]) for s in saved}
    added = [s for s in new if (s["uts"], s["artist"], s["track"]) not in seen]
    allrows = sorted(saved + added, key=lambda s: s["uts"])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUT, "wt") as f:
        json.dump(allrows, f, separators=(",", ":"))
    return len(added), len(allrows)

if __name__ == "__main__":
    user, key = os.environ.get("LASTFM_USER"), os.environ.get("LASTFM_API_KEY")
    if not user or not key:
        sys.exit("Set LASTFM_USER and LASTFM_API_KEY first.")
    added, total = sync(user, key)
    print(f"added {added} new scrobbles ({total} saved) to {OUT}")
