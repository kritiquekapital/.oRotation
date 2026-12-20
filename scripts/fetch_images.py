"""Optional: find a picture for each artist on Deezer and save it to data/artist_images.csv,
with the picture's main color so the page can tint that artist's record and chart line.

Run from the project folder:  python3 scripts/fetch_images.py
No key needed. It asks Deezer's public search for each artist in data/artists.csv (and any
artist already in docs/data/market.json), keeps the first result whose name matches, and skips
artists it has already found. The page shows the picture straight from Deezer; nothing is saved
but its address. For the color it reads the small version once; that needs Pillow
(python3 -m pip install pillow). Without Pillow the color column stays empty and the page uses
the genre's color instead.
Check the file by hand: a common name can match the wrong artist. Fix or blank a row to override,
and type your own #rrggbb into the color column if you don't like the one it picked.
"""
import colorsys, csv, io, json, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "artist_images.csv"
UA = "rotation/0.1 (personal portfolio project)"
FIELDS = ["artist", "deezer_id", "image", "color"]

try:
    from PIL import Image
except ImportError:
    Image = None


def main_color(img):
    """The most common color that isn't near-black, near-white or grey, as #rrggbb (None if there's none)."""
    img = img.convert("RGB").resize((48, 48))
    pal = img.quantize(colors=8, method=Image.Quantize.MEDIANCUT)
    rgb = pal.getpalette()[:24]
    best, best_score = None, 0
    for count, i in sorted(pal.getcolors(), reverse=True):
        r, g, b = rgb[i * 3:i * 3 + 3]
        h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
        if l < 0.12 or l > 0.92 or s < 0.18:
            continue
        score = count * (0.4 + s)          # common and colorful wins
        if score > best_score:
            best, best_score = (h, l, s), score
    if not best:
        return None
    h, l, s = best
    l = min(max(l, 0.5), 0.72)            # readable as a line on dark and on wood
    s = max(s, 0.45)
    r, g, b = colorsys.hls_to_rgb(h, l, s)
    return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))


def color_of(url):
    if not Image or not url:
        return ""
    req = urllib.request.Request(url.replace("/250x250-", "/56x56-"), headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as r:
        return main_color(Image.open(io.BytesIO(r.read()))) or ""


def search(name):
    url = "https://api.deezer.com/search/artist?" + urllib.parse.urlencode({"q": name, "limit": 5})
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r).get("data", [])


if __name__ == "__main__":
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
            have = {r["artist"]: {k: r.get(k) or "" for k in FIELDS} for r in csv.DictReader(f)}

    for name in names:
        row = have.get(name)
        try:
            if row is None:
                hits = search(name)
                match = next((h for h in hits if h.get("name", "").casefold() == name.casefold()), None)
                row = have[name] = {"artist": name, "deezer_id": match["id"] if match else "",
                                    "image": match.get("picture_medium", "") if match else "", "color": ""}
                print(f"  {name}: {'found' if match else 'no exact match'}")
                time.sleep(0.2)   # Deezer allows about 50 requests in 5 seconds
            if row["image"] and not row["color"] and Image:
                row["color"] = color_of(row["image"])
                time.sleep(0.1)
        except Exception as e:
            print(f"  {name}: {e}")

    with OUT.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(sorted(have.values(), key=lambda r: r["artist"].casefold()))
    print(f"saved {len(have)} artists to {OUT}" + ("" if Image else " (install Pillow to get colors too)"))
