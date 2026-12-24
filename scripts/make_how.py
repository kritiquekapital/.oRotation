"""Write docs/how.html: a plain-English walk through the SQL behind every number on the site.

Run from the project folder after changing scripts/metrics.sql:  python3 scripts/make_how.py
It copies each numbered section of metrics.sql into the page word for word, next to an explanation,
so the page can't drift from the code.
"""
import html, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sql = (ROOT / "scripts" / "metrics.sql").read_text()
regions_py = (ROOT / "scripts" / "regions.py").read_text()

# split metrics.sql on its "-- N." section comments
parts = re.split(r"(?m)^(?=-- \d+b?\. )", sql)
sections = {re.match(r"-- (\d+b?)\.", p).group(1): p.strip() for p in parts if re.match(r"-- \d+b?\.", p)}

EXPLAIN = [
    ("1", "Plays", "Every row in the Spotify export is one track starting. Only listens of 30 seconds or more count as a play, the same line Spotify uses for a stream. Times are moved to Eastern time so a day means your day. Private fields like IP address and username are never selected."),
    ("1b", "Skips", "Short interest needs every track start, skips included. A skip is Spotify's skipped flag, or the track ending because you pressed next. Last.fm scrobbles are left out here, because Last.fm never records skips and would make skipping look rarer than it is."),
    ("2", "One row per artist per day", "A stock has a price on days nobody trades it, so every artist gets a row for every day from their first play to the end of the data, with zeros on quiet days. That's what lets a price fall when you stop listening."),
    ("3", "Price", "Price has two parts, so it rewards both kinds of fan. Minutes rewards loading up on an artist: your listening pace as a 30-day figure, so 1 minute a day reads as 30. The pace is 70% a blend of exponential moving averages (EMAs) of minutes a day (half the 30-day, three tenths the 60-day, a fifth the 90-day) and 30% the 365-day EMA, so an artist you play all year keeps a floor between binges. Days heard rewards showing up often: up to 120, by the share of recent days you played the artist (a 90-day EMA of played or not), so it climbs while you keep coming back and fades when you stop. Then two adjustments of up to 20% each way: song depth (one song on repeat counts less than 30 or more different songs, on a log scale) and skips (no skips adds 20%, a 25% skip rate is even, 50% or more takes 20% off, over 90 days once there are 10 starts). Last, a sector mood moves every tagged artist by 0.875 to 1.25 times: how much you're playing the rest of its genre this week against usual, so a country day lifts all country artists and a genre you stop playing slides together. Heat is the same formula with the fast 7-day EMA, a faint line that still shows each binge. An EMA depends on yesterday, so it's written as a recursive query that walks forward one day at a time."),
    ("4", "Every other metric", "These are window functions: each row looks back over the 30 or 90 days before it. VWAP is price weighted by plays. The 30 and 90-day returns are left empty when the old price is under 3, so a near-zero start doesn't print a 10,000% gain. Volatility is how much your week-to-week minutes swing compared with their average: under 1 is a steady fan, 2 and up comes in binges. Market share is your minutes on an artist over all your minutes. Short interest is skips over starts, once there are 10 starts. Listing tiers scale with how much you listen: an artist is listed once it has 0.4% of your last 90 days of listening, spread over 3 or more weeks. A fiery run is a real binge: a 7-day pace at least 3 times the 90-day average and at least 5 minutes a day, 5 days running."),
    ("5", "Co-listening network", "Two artists are connected each time you play them back to back, less than 30 minutes apart. The count becomes the line's weight in the Network tab."),
    ("6", "Genre indexes", "An index adds up its members' prices each day, like a market cap, then rescales so 100 is its average over every day with listening. The total market index does the same with every artist. ETFs work the same way over a chosen set of artists, weighted: a playlist's artists by how many of its tracks they have, Liked Songs the same, and the Late Night ETF by minutes played between midnight and 5 AM."),
    ("7", "Index weights", "Each artist's share of their genre's listening over the last 90 days, shown as the weight in Holdings."),
]

def code(text, lang):
    t = html.escape(text)
    if lang == "sql":
        t = re.sub(r"(?m)(--.*)$", r'<span class="c">\1</span>', t)
    else:
        t = re.sub(r'(?m)^(\s*#.*)$', r'<span class="c">\1</span>', t)
        t = re.sub(r'(&quot;&quot;&quot;[\s\S]*?&quot;&quot;&quot;)', r'<span class="c">\1</span>', t)
    return f'<pre><code>{t}</code></pre>'

body = []
for key, title, text in EXPLAIN:
    if key not in sections:
        continue
    body.append(f'<section id="s{key}"><h2>{html.escape(title)}</h2><p>{html.escape(text)}</p>{code(sections[key], "sql")}</section>')
fn = re.search(r"(?ms)^def region_indexes.*?(?=^\S|\Z)", regions_py)
body.append('<section id="regions"><h2>World markets</h2><p>Each artist has a home country, and countries roll up into fourteen regional exchanges. '
            'A regional index adds up its members\' prices like a genre index, but every region shares one scale where 1,000 = your whole market\'s average, so its level shows how big the region is as well as which way it\'s moving. This part runs in Python (scripts/regions.py) after the SQL, and the same steps run in the browser for visitors\' own data.</p>'
            + code(fn.group(0).rstrip() if fn else "", "py") + '</section>')
toc = "".join(f'<li><a href="#s{k}">{html.escape(t)}</a></li>' for k, t, _ in EXPLAIN if k in sections) + '<li><a href="#regions">World markets</a></li>'

page = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; base-uri 'none'; form-action 'none'; object-src 'none'">
<title>How .oRotation is built</title>
<meta name="description" content="The SQL behind every number on .oRotation: how a Spotify listening history becomes prices, indexes, short interest and world markets, written in DuckDB.">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;700&family=Geist+Mono&display=swap" rel="stylesheet">
<style>
:root{{color-scheme:dark light;--bg:light-dark(#fff,#131722);--panel:light-dark(#f5f6f8,#1a1e29);--ink:light-dark(#131722,#d9dce3);--mute:light-dark(#5d6371,#8a90a0);--line:light-dark(#e0e3e9,#2a2e39);--accent:light-dark(#2962ff,#4c7dff)}}
body{{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Geist,system-ui,sans-serif}}
main{{max-width:860px;margin:0 auto;padding:32px 20px 80px}}
a{{color:var(--accent)}}
h1{{font-size:32px;line-height:1.15;margin:12px 0 8px}}
h2{{font-size:22px;margin:0 0 8px}}
.lede{{color:var(--mute);font-size:18px;max-width:640px}}
section{{border-top:1px solid var(--line);padding-top:24px;margin-top:28px}}
pre{{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 16px;overflow-x:auto;font:13px/1.55 'Geist Mono',ui-monospace,monospace}}
.c{{color:var(--mute)}}
.toc{{columns:2;padding-left:20px;color:var(--mute)}}
.back{{font-weight:600;text-decoration:none}}
</style>
</head>
<body>
<main>
<a class="back" href="index.html">← Back to the market</a>
<h1>How .oRotation is built</h1>
<p class="lede">.oRotation treats a Spotify listening history like a stock market. Everything on the site comes from one DuckDB SQL file run by a Python build script. Here is each step in plain English, with the code copied straight from the project.</p>
<p>The stack: the Spotify Extended Streaming History export (and optionally Last.fm) goes into DuckDB, <code>scripts/metrics.sql</code> turns it into daily prices and metrics, <code>scripts/build.py</code> writes small JSON files, and a static page with no libraries draws the charts. A GitHub Action rebuilds it every day.</p>
<ul class="toc">{toc}</ul>
{''.join(body)}
<p style="margin-top:40px"><a class="back" href="index.html">← Back to the market</a></p>
</main>
</body>
</html>
'''
(ROOT / "docs" / "how.html").write_text(page)
print("wrote docs/how.html", len(page) // 1024, "KB")
