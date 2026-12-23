"""World markets: each artist's home country rolls up into a regional exchange with its own index.

Countries live in data/artist_countries.csv (artist,country as a two-letter code). Fill it by hand
or run scripts/fetch_countries.py, which asks MusicBrainz. Artists with no country stay out of the
regional indexes. The same region list is in docs/engine.js (REGIONS) for visitors' own data.
"""
import csv
from pathlib import Path

# ticker: (exchange city, region name, countries)
REGIONS = {
    "NYC": ("New York", "North America", "US CA"),
    "SAO": ("São Paulo", "Latin America & Caribbean", "MX PR CO BR AR CL PE CU DO VE JM TT BB"),
    "LDN": ("London", "UK & Ireland", "GB IE"),
    "PAR": ("Paris", "Europe", "FR BE DE ES IT NL PT PL UA CH AT GR CZ HU RO RS HR"),
    "STO": ("Stockholm", "Nordics", "SE NO DK FI IS"),
    "MOS": ("Moscow", "Russia & Central Asia", "RU BY KZ UZ KG TJ TM"),
    "LOS": ("Lagos", "Africa", "NG GH ZA KE SN CI CM TZ UG CD AO ET ML ZW"),
    "DXB": ("Dubai", "Middle East & North Africa", "EG LB SA AE MA DZ TN TR IL IR IQ JO SY KW QA"),
    "SEL": ("Seoul", "Korea", "KR"),
    "TYO": ("Tokyo", "Japan", "JP"),
    "HKG": ("Hong Kong", "Greater China", "CN TW HK MO MN"),
    "SGP": ("Singapore", "Southeast Asia", "PH TH ID VN MY SG KH MM LA"),
    "BOM": ("Mumbai", "South Asia", "IN PK BD LK NP"),
    "SYD": ("Sydney", "Oceania", "AU NZ"),
}
REGION_OF = {c: t for t, (_, _, cs) in REGIONS.items() for c in cs.split()}


def load_countries(root):
    f = Path(root) / "data" / "artist_countries.csv"
    if not f.exists():
        return {}
    with f.open() as fh:
        return {r["artist"]: r["country"].strip().upper() for r in csv.DictReader(fh) if len(r.get("country", "").strip()) == 2}


def region_indexes(artists, rows_by_name, days, rnd):
    """artists: built artist dicts (with 'country'); rows_by_name: name -> [(day, price, volume, ...)];
    days: every day in the market. Each exchange is the sum of its members' prices on one shared scale,
    where 1,000 = your whole market's average over every day with listening. So a region's level shows
    its size as well as its direction: a region with a handful of plays sits near zero. 30-day VWAP too."""
    out = []
    pos = {d: i for i, d in enumerate(days)}
    total = [0.0] * len(days)
    for rows in rows_by_name.values():
        for row in rows:
            total[pos[row[0]]] += row[1] or 0
    live = [c for c in total if c > 0]
    base = (sum(live) / len(live) / 10) if live else 1   # level 1,000 = the whole market's average
    for t, (city, region, _) in REGIONS.items():
        members = [a for a in artists if REGION_OF.get(a.get("country")) == t]
        if not members:
            continue
        n = len(days)
        cap, vol, mins = [0.0] * n, [0] * n, [0.0] * n
        for a in members:
            for row in rows_by_name[a["name"]]:
                i = pos[row[0]]
                cap[i] += row[1] or 0; vol[i] += row[2] or 0; mins[i] += row[4] or 0
        series = []
        for i in range(n):
            lv = 100 * cap[i] / base
            lo = max(0, i - 29)
            v = sum(vol[lo:i + 1])
            pv = sum(100 * cap[k] / base * vol[k] for k in range(lo, i + 1))
            series.append([days[i], rnd(lv, 2), vol[i], rnd(pv / v, 2) if v else None, rnd(mins[i], 1)])
        last, lag = series[-1][1], (series[-31][1] if n > 30 else None)
        out.append({
            "name": f"{city} · {region}", "genre": region, "city": city, "ticker": t, "region": True,
            "countries": sorted({a["country"] for a in members}),
            "members": [a["ticker"] for a in sorted(members, key=lambda a: -(a["latest"]["market_share_90"] or 0))],
            "latest": {"level": last, "return_30": rnd(last / lag - 1) if lag else None, "vwap_30": series[-1][3],
                       "members": sum(1 for a in members if a["latest"]["tier"] != "delisted")},
            "series": series,
        })
    return out
