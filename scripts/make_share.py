"""Draw the picture that shows when someone shares the site's link (docs/og.png, 1200 x 630).

It reads docs/data/market.json (or a market file you name), so it matches the latest build: the whole market's line
over the last year, the artists heating up most over 30 days, and who you play most right now
(or, with --generic, the genres heating up and placeholder words, for the sample market).
build.py calls this at the end. Needs Pillow (python3 -m pip install pillow); without it the
picture is skipped and the old one stays.

Run on its own from the project folder:  python3 scripts/make_share.py
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1200, 630
BG, PANEL, INK, MUTE, LINE = (11, 13, 18), (19, 22, 30), (245, 247, 251), (150, 158, 176), (40, 46, 60)
ACCENT, UP, DOWN = (143, 214, 255), (92, 230, 160), (255, 107, 107)
FONT_DIRS = ["/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/dejavu", "/Library/Fonts", "C:/Windows/Fonts"]


def font(bold, size):
    names = ["DejaVuSans-Bold.ttf", "Arial Bold.ttf", "arialbd.ttf"] if bold else ["DejaVuSans.ttf", "Arial.ttf", "arial.ttf"]
    for d in FONT_DIRS:
        for n in names:
            p = Path(d) / n
            if p.exists():
                return ImageFont.truetype(str(p), size)
    return ImageFont.load_default(size)


def fit(draw, text, f, width):
    """Shorten text with an ellipsis until it fits."""
    if draw.textlength(text, font=f) <= width:
        return text
    while text and draw.textlength(text + "…", font=f) > width:
        text = text[:-1]
    return text.rstrip() + "…"


def render(market, out, generic=False):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    for x in range(0, W, 40):   # a faint grid, like a terminal
        d.line([(x, 0), (x, H)], fill=(16, 19, 26))
    for y in range(0, H, 40):
        d.line([(0, y), (W, y)], fill=(16, 19, 26))

    # title
    d.text((60, 52), ".oRotation", font=font(True, 64), fill=INK)
    d.text((62, 132), "Spotify listening as a stock market", font=font(False, 28), fill=MUTE)
    d.text((62, 170), "Artists are tickers. Genres are indexes.", font=font(False, 22), fill=(110, 118, 136))

    # the whole market over the last year
    mkt = next((x for x in market["indexes"] if x["ticker"] == "MKT"), market["indexes"][0])
    raw = [r[1] for r in mkt["series"][-371:] if r[1] is not None]
    pts = [sum(raw[max(0, i - 6):i + 1]) / len(raw[max(0, i - 6):i + 1]) for i in range(len(raw))][-365:]   # a 7-day average reads better small
    box = (60, 240, 700, 560)
    d.rounded_rectangle(box, 16, fill=PANEL, outline=LINE)
    d.text((84, 258), "WHOLE MARKET · 1 YEAR", font=font(True, 16), fill=MUTE)
    if len(pts) > 1:
        lo, hi = min(pts), max(pts)
        span = (hi - lo) or 1
        x0, x1, y0, y1 = box[0] + 24, box[2] - 24, box[1] + 62, box[3] - 24
        line = [(x0 + (x1 - x0) * i / (len(pts) - 1), y1 - (y1 - y0) * (v - lo) / span) for i, v in enumerate(pts)]
        chg = pts[-1] / pts[0] - 1 if pts[0] else 0
        col = UP if chg >= 0 else DOWN
        fill = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        fd = ImageDraw.Draw(fill)
        fd.polygon(line + [(x1, y1), (x0, y1)], fill=col + (46,))
        img.paste(fill, (0, 0), fill)
        glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(glow).line(line, fill=col + (140,), width=9, joint="curve")
        glow = glow.filter(ImageFilter.GaussianBlur(6))
        img.paste(glow, (0, 0), glow)
        d = ImageDraw.Draw(img)
        d.line(line, fill=col, width=3, joint="curve")
        d.ellipse([line[-1][0] - 6, line[-1][1] - 6, line[-1][0] + 6, line[-1][1] + 6], fill=INK)
        label = f"{'+' if chg >= 0 else ''}{chg * 100:.1f}%"
        f = font(True, 22)
        d.text((box[2] - 24 - d.textlength(label, font=f), 254), label, font=f, fill=col)

    # heating up and most played: artists, or with generic=True genres and placeholder words (for the sample market)
    if generic:
        rows = [(x["genre"], x["latest"].get("return_30")) for x in market["indexes"]
                if x["ticker"] != "MKT" and x["latest"].get("return_30") is not None]
        movers = sorted(rows, key=lambda r: -r[1])[:4]
        top_name, side_title = "Your top artist", "GENRES HEATING UP · 30 DAYS"
    else:
        arts = [a for a in market["artists"] if a["latest"].get("tier") != "delisted"]
        movers = [(a["name"], a["latest"]["return_30"]) for a in sorted(
            [a for a in arts if a["latest"].get("return_30") is not None and a["latest"].get("price", 0) >= 0.5],
            key=lambda a: -a["latest"]["return_30"])[:4]]
        top = max(arts, key=lambda a: a["latest"].get("price") or 0, default=None)
        top_name, side_title = (top["name"] if top else ""), "HEATING UP · 30 DAYS"
    side = (730, 240, 1140, 560)
    d.rounded_rectangle(side, 16, fill=PANEL, outline=LINE)
    d.text((754, 258), side_title, font=font(True, 16), fill=MUTE)
    y = 296
    for name, r30 in movers:
        pct = f"{'+' if r30 >= 0 else ''}{r30 * 100:.0f}%"
        f, fp = font(False, 24), font(True, 24)
        d.text((754, y), fit(d, name, f, 250), font=f, fill=INK)
        d.text((side[2] - 24 - d.textlength(pct, font=fp), y), pct, font=fp, fill=UP if r30 >= 0 else DOWN)
        y += 44
    if top_name:
        d.line([(754, 486), (side[2] - 24, 486)], fill=LINE, width=1)
        d.text((754, 498), "PLAYING MOST RIGHT NOW", font=font(True, 14), fill=MUTE)
        d.text((754, 520), fit(d, top_name, font(True, 24), 360), font=font(True, 24), fill=ACCENT)

    d.text((62, 584), "rotation.ideo.cam", font=font(True, 22), fill=ACCENT)
    d.text((W - 60 - d.textlength(f"as of {market['as_of']}", font=font(False, 18)), 588),
           f"as of {market['as_of']}", font=font(False, 18), fill=MUTE)
    img.save(out, optimize=True)


def main(root, market_path=None, generic=False):
    src = Path(market_path) if market_path else root / "docs" / "data" / "market.json"
    if not src.exists():
        print(f"share image skipped: no {src}")
        return
    out = root / "docs" / "og.png"
    render(json.loads(src.read_text()), out, generic)
    print(f"share image: {out.relative_to(root)}")


if __name__ == "__main__":
    import sys
    # optional: a market.json to draw from, e.g. one built from the sample market,
    # and --generic to show genres and placeholder words instead of artist names
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    main(Path(__file__).resolve().parent.parent, args[0] if args else None, "--generic" in sys.argv)
