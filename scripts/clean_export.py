"""Make a cleaned copy of your Spotify export that's safe to share.

Usage:  python3 scripts/clean_export.py my_spotify_data.zip
        (or point it at the unzipped folder)

Writes spotify_plays_clean.json.gz next to the ZIP. It keeps only, for each play:
when it played, the artist, the song, how long it played, and whether it was skipped.
Everything else in the export is dropped: IP address, username, country, device and
platform, album, track and episode links, shuffle, offline and private-session flags.
Plays from private sessions are dropped too, and so are podcasts and audiobooks.

If the export has your playlists (Playlist1.json in the Account data ZIP), it also writes
spotify_playlists_clean.json.gz: each playlist's name and the artist and song of each track.
Descriptions, followers, collaborators, dates and links are dropped. Your Liked Songs (YourLibrary.json)
go to spotify_library_clean.json.gz the same way. Rotation turns playlists and Liked Songs into ETFs.

It needs nothing but Python 3, reads the files on your computer and sends nothing anywhere.
"""
import gzip, json, re, sys, zipfile
from pathlib import Path

HISTORY = re.compile(r"(Streaming_History_Audio|endsong)[^/\\]*\.json$", re.I)
ACCOUNT = re.compile(r"StreamingHistory(_music_)?\d+\.json$", re.I)
PLAYLIST = re.compile(r"Playlist\d+\.json$", re.I)
LIBRARY = re.compile(r"YourLibrary\.json$", re.I)


def sources(path, pattern=None):
    match = (lambda n: pattern.search(n)) if pattern else (lambda n: HISTORY.search(n) or ACCOUNT.search(n))
    if path.is_dir():
        for p in sorted(path.rglob("*.json")):
            if match(p.name):
                yield p.name, p.read_text(encoding="utf-8")
    else:
        with zipfile.ZipFile(path) as z:
            for n in sorted(z.namelist()):
                if match(n):
                    yield n, z.read(n).decode("utf-8")


def clean_playlists(data):
    out = []
    for pl in (data.get("playlists") or []) if isinstance(data, dict) else []:
        tracks = []
        for it in pl.get("items") or []:
            t = it.get("track") or {}
            if t.get("artistName"):
                tracks.append({"artist": t["artistName"], "track": t.get("trackName")})
        if pl.get("name") and tracks:
            out.append({"name": pl["name"], "tracks": tracks})
    return out


def clean(rows):
    out, dropped_private = [], 0
    for r in rows:
        if "master_metadata_album_artist_name" in r:      # Extended streaming history
            if r.get("incognito_mode"):
                dropped_private += 1
                continue
            if not r.get("master_metadata_album_artist_name") or not r.get("ts"):
                continue                                   # podcasts, audiobooks
            out.append({"ts": r["ts"], "ms_played": int(r.get("ms_played") or 0),
                        "master_metadata_album_artist_name": r["master_metadata_album_artist_name"],
                        "master_metadata_track_name": r.get("master_metadata_track_name"),
                        "skipped": bool(r.get("skipped")), "reason_end": r.get("reason_end")})
        elif "artistName" in r and "endTime" in r:        # the smaller Account data export
            if r["artistName"] and r["artistName"] != "Unknown Artist":
                out.append({"endTime": r["endTime"], "artistName": r["artistName"],
                            "trackName": r.get("trackName"), "msPlayed": int(r.get("msPlayed") or 0)})
    return out, dropped_private


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1]).expanduser()
    plays, private, files = [], 0, 0
    for name, text in sources(src):
        files += 1
        kept, p = clean(json.loads(text))
        plays += kept
        private += p
    if not files:
        sys.exit("No Spotify listening history files found there (looked for Streaming_History_Audio_*.json).")
    plays.sort(key=lambda r: r.get("ts") or r.get("endTime"))
    dest = (src if src.is_dir() else src.parent) / "spotify_plays_clean.json.gz"
    with gzip.open(dest, "wt", encoding="utf-8") as f:
        json.dump(plays, f, ensure_ascii=False)
    print(f"Read {files} history files. Kept {len(plays):,} plays, dropped {private:,} private-session plays.")
    print(f"Wrote {dest} ({dest.stat().st_size / 1e6:.1f} MB). That file is the one to share.")
    playlists = [p for _, text in sources(src, PLAYLIST) for p in clean_playlists(json.loads(text))]
    if playlists:
        pdest = dest.with_name("spotify_playlists_clean.json.gz")
        with gzip.open(pdest, "wt", encoding="utf-8") as f:
            json.dump(playlists, f, ensure_ascii=False)
        print(f"Wrote {pdest}: {len(playlists)} playlists, {sum(len(p['tracks']) for p in playlists):,} tracks. Share it too for playlist ETFs.")
    liked = []
    for _, text in sources(src, LIBRARY):
        data = json.loads(text)
        for t in (data.get("tracks") or []) if isinstance(data, dict) else []:
            if t.get("artist"):
                liked.append({"artist": t["artist"], "track": t.get("track")})
    if liked:
        ldest = dest.with_name("spotify_library_clean.json.gz")
        with gzip.open(ldest, "wt", encoding="utf-8") as f:
            json.dump(liked, f, ensure_ascii=False)
        print(f"Wrote {ldest}: {len(liked):,} liked songs. Share it too for the Liked Songs ETF.")


if __name__ == "__main__":
    main()
