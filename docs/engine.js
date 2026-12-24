// Rotation engine: the same market math as scripts/metrics.sql and scripts/news.py,
// written in plain JavaScript so a visitor's own data is processed only in their browser.
// Input: plays [{t: epoch ms, artist, ms, skipped, src: 'spotify' | 'lastfm', track (optional)}].
// opts.releases: {artist: [[day, title, type]]} for earnings days and the release calendar.
// Output: {market, files} shaped like docs/data/market.json and docs/data/artists/<TICKER>.json.
(function (root) {
const DAY = 864e5;
const r3 = (x, n = 3) => x == null || !isFinite(x) ? null : Math.round(x * 10 ** n) / 10 ** n;
const iso = d => new Date(d * DAY).toISOString().slice(0, 10);          // day number -> 'YYYY-MM-DD'
const dayNum = s => Math.round(Date.parse(s + 'T00:00:00Z') / DAY);     // 'YYYY-MM-DD' -> day number

function localDayFn(tz) {
  const fmt = new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'});
  const cache = new Map();
  return t => {                    // cache per hour: every time zone offset is a whole or half hour... close enough per 15 min
    const k = Math.floor(t / 9e5);
    let v = cache.get(k);
    if (v === undefined) { v = dayNum(fmt.format(new Date(t))); cache.set(k, v); }
    return v;
  };
}

// World markets, the same list as scripts/regions.py. ticker: [exchange city, region, countries]
const REGIONS = {
  NYC: ['New York', 'North America', 'US CA'],
  SAO: ['São Paulo', 'Latin America & Caribbean', 'MX PR CO BR AR CL PE CU DO VE JM TT BB'],
  LDN: ['London', 'UK & Ireland', 'GB IE'],
  PAR: ['Paris', 'Europe', 'FR BE DE ES IT NL PT PL UA CH AT GR CZ HU RO RS HR'],
  STO: ['Stockholm', 'Nordics', 'SE NO DK FI IS'],
  MOS: ['Moscow', 'Russia & Central Asia', 'RU BY KZ UZ KG TJ TM'],
  LOS: ['Lagos', 'Africa', 'NG GH ZA KE SN CI CM TZ UG CD AO ET ML ZW'],
  DXB: ['Dubai', 'Middle East & North Africa', 'EG LB SA AE MA DZ TN TR IL IR IQ JO SY KW QA'],
  SEL: ['Seoul', 'Korea', 'KR'],
  TYO: ['Tokyo', 'Japan', 'JP'],
  HKG: ['Hong Kong', 'Greater China', 'CN TW HK MO MN'],
  SGP: ['Singapore', 'Southeast Asia', 'PH TH ID VN MY SG KH MM LA'],
  BOM: ['Mumbai', 'South Asia', 'IN PK BD LK NP'],
  SYD: ['Sydney', 'Oceania', 'AU NZ'],
};
const REGION_OF = {};
for (const [t, [, , cs]] of Object.entries(REGIONS)) for (const c of cs.split(' ')) REGION_OF[c] = t;

function autoTicker(name, used) {
  const base = (name.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'X').slice(0, 4);
  let t = base, k = 2;
  while (used.has(t)) t = base.slice(0, 3) + k++;
  used.add(t);
  return t;
}

function build(plays, opts = {}) {
  const tz = opts.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const genreOf = opts.genres || {};
  const indexTicker = opts.indexTickers || {};
  const toDay = localDayFn(tz);

  // per artist: day -> [volume, minutes, starts, skips]
  const per = new Map();
  const real = [], songs = new Map();   // artist -> track -> real plays
  const daySongs = new Map();   // artist -> day -> track -> minutes, for the song behind each day
  let lastDay = -Infinity;
  for (const p of plays) {
    if (!p.artist) continue;
    const d = toDay(p.t);
    let m = per.get(p.artist); if (!m) per.set(p.artist, m = new Map());
    let c = m.get(d); if (!c) m.set(d, c = [0, 0, 0, 0]);
    if (p.src === 'spotify') { c[2]++; if (p.skipped) c[3]++; }
    if (p.ms >= 30000) {
      c[0]++; c[1] += p.ms / 60000; real.push(p); if (d > lastDay) lastDay = d;
      if (p.track) { let s = songs.get(p.artist); if (!s) songs.set(p.artist, s = new Map()); s.set(p.track, (s.get(p.track) || 0) + 1); }
      if (p.track) { let ds = daySongs.get(p.artist); if (!ds) daySongs.set(p.artist, ds = new Map()); let t = ds.get(d); if (!t) ds.set(d, t = new Map()); t.set(p.track, (t.get(p.track) || 0) + p.ms / 60000); }
    }
  }
  // artists only count once they have a real (30 s+) play
  const names = [...per.keys()].filter(a => [...per.get(a).values()].some(c => c[0] > 0)).sort();
  let firstDay = Infinity;
  const first = {};
  for (const a of names) { first[a] = Math.min(...[...per.get(a)].filter(([, c]) => c[0] > 0).map(([d]) => d)); firstDay = Math.min(firstDay, first[a]); }
  warmUntil = isFinite(firstDay) ? iso(firstDay + 90) : '';
  const N = lastDay - firstDay + 1;
  const economy = new Float64Array(N);
  for (const a of names) for (const [d, c] of per.get(a)) if (d >= first[a] && d <= lastDay) economy[d - firstDay] += c[1];
  const ecoPre = new Float64Array(N + 1); for (let i = 0; i < N; i++) ecoPre[i + 1] = ecoPre[i] + economy[i];

  // sector mood (same as scripts/metrics.sql): each genre's 7-day EMA of minutes against its 90-day EMA,
  // with the artist itself left out, moves every artist in it by 0.875x to 1.25x. Untagged has no sector.
  const gMin = {};
  for (const a of names) {
    const g = genreOf[a]; if (!g || g === 'Untagged') continue;
    const arr = gMin[g] = gMin[g] || new Float64Array(N);
    for (const [d, c] of per.get(a)) if (d >= first[a] && d <= lastDay) arr[d - firstDay] += c[1];
  }
  const G7 = {}, G90 = {};
  for (const [g, arr] of Object.entries(gMin)) {
    const a7 = G7[g] = new Float64Array(N), a90 = G90[g] = new Float64Array(N); let x7 = 0, x90 = 0;
    for (let i = 0; i < N; i++) { x7 = 0.25 * arr[i] + 0.75 * x7; x90 += (arr[i] - x90) * 2 / 91; a7[i] = x7; a90[i] = x90; }
  }
  const used = new Set([...Object.values(opts.tickers || {}), ...Object.keys(REGIONS), "MKT", "MISC", "OTHR"]);   // artists never take an exchange or index ticker
  const artists = [], files = {}, rowsBy = {};
  for (const a of names) {
    const d0 = first[a], n = lastDay - d0 + 1, m = per.get(a);
    const vol = new Float64Array(n), min = new Float64Array(n), st = new Float64Array(n), sk = new Float64Array(n);
    for (const [d, c] of m) if (d >= d0 && d <= lastDay) { const i = d - d0; vol[i] = c[0]; min[i] = c[1]; st[i] = c[2]; sk[i] = c[3]; }
    // price (same as scripts/metrics.sql): (minutes part + days heard) x song depth x skips.
    //   minutes part: 30 x (0.7 x (0.5 EMA30 + 0.3 EMA60 + 0.2 EMA90) + 0.3 x EMA365) of daily minutes
    //   days heard: 120 x a 90-day EMA of played-or-not; depth: 0.8 to 1.2 by songs in the last 365 days (log, 30+ = 1.2);
    //   skips: 1.2 at no skips to 0.8 at 50%+ over 90 days (10+ starts). heat: the same with the 7-day EMA,
    //   pace: the raw 7-day EMA in minutes a day. Every average starts from zero the day before the first play.
    const price = new Float64Array(n), heat = new Float64Array(n), pace = new Float64Array(n), part = new Float64Array(n);
    const songsN = new Float64Array(n), daysN = new Float64Array(n);
    const pre = arr => { const p = new Float64Array(n + 1); for (let i = 0; i < n; i++) p[i + 1] = p[i] + arr[i]; return p; };
    {
      const heard = vol.map(v => v > 0 ? 1 : 0), H = pre(heard), ST = pre(st), SK = pre(sk);
      const ds = daySongs.get(a), last = new Map(), expire = new Map(); let live = 0;
      let e7 = 0, e30 = 0, e60 = 0, e90 = 0, e365 = 0, h90 = 0;
      for (let i = 0; i < n; i++) {
        for (const t of expire.get(i) || []) if (last.get(t) + 365 === i) live--;
        const today = ds && ds.get(d0 + i);
        if (today) for (const t of today.keys()) {
          if (!(last.has(t) && last.get(t) + 365 > i)) live++;
          last.set(t, i); let q = expire.get(i + 365); if (!q) expire.set(i + 365, q = []); q.push(t);
        }
        songsN[i] = live; daysN[i] = H[i + 1] - H[Math.max(0, i - 364)];
        e7 = 0.25 * min[i] + 0.75 * e7; e30 += (min[i] - e30) * 2 / 31; e60 += (min[i] - e60) * 2 / 61; e90 += (min[i] - e90) * 2 / 91; e365 += (min[i] - e365) * 2 / 366; h90 += (heard[i] - h90) * 2 / 91;
        const s90 = ST[i + 1] - ST[Math.max(0, i - 89)], k90 = SK[i + 1] - SK[Math.max(0, i - 89)];
        const g = genreOf[a], gi = d0 + i - firstDay, rest90 = G90[g] ? G90[g][gi] - e90 : 0;
        const sector = rest90 >= 1 ? 1 + 0.25 * (Math.min(2, Math.max(0.5, (G7[g][gi] - e7) / rest90)) - 1) : 1;
        const k = (0.8 + 0.4 * Math.min(1, Math.log(Math.max(1, live)) / Math.log(30)))
                * (s90 >= 10 ? Math.min(1.2, Math.max(0.8, 1.2 - 0.8 * k90 / s90)) : 1) * sector;
        part[i] = 30 * (0.7 * (0.5 * e30 + 0.3 * e60 + 0.2 * e90) + 0.3 * e365);
        price[i] = (part[i] + 120 * h90) * k;   // days heard: 120 x the recent share of days you played it
        heat[i] = (30 * e7 + 120 * h90) * k; pace[i] = e7;
      }
    }
    const pv = new Float64Array(n); for (let i = 0; i < n; i++) pv[i] = price[i] * vol[i];
    const P = {vol: pre(vol), min: pre(min), st: pre(st), sk: pre(sk), pv: pre(pv)};
    const m7 = new Float64Array(n); for (let i = 0; i < n; i++) m7[i] = P.min[i + 1] - P.min[Math.max(0, i - 6)];   // minutes over the last 7 days
    P.m7 = pre(m7); P.m72 = pre(m7.map(x => x * x));
    const sum = (k, i, w) => P[k][i + 1] - P[k][Math.max(0, i - w + 1)];
    // listening weeks (Monday-based) in each 90-day window
    const weekOf = i => Math.floor((d0 + i + 3) / 7);   // day 0 (1970-01-01) was a Thursday
    const wcount = new Map(); let weeks = 0;
    const rows = [], ratio = [];
    for (let i = 0; i < n; i++) {
      if (vol[i] > 0) { const w = weekOf(i); wcount.set(w, (wcount.get(w) || 0) + 1); if (wcount.get(w) === 1) weeks++; }
      const out = i - 90; if (out >= 0 && vol[out] > 0) { const w = weekOf(out); wcount.set(w, wcount.get(w) - 1); if (!wcount.get(w)) weeks--; }
      const v30 = sum('vol', i, 30), v90 = sum('vol', i, 90);
      const vwap30 = v30 ? sum('pv', i, 30) / v30 : null, vwap90 = v90 ? sum('pv', i, 90) / v90 : null;
      // returns need a price of at least 3 back then; volatility is week to week (same as scripts/metrics.sql)
      const lag = i >= 30 ? price[i - 30] : null, lag90 = i >= 90 ? price[i - 90] : null;
      const ret30 = lag != null && lag >= 3 ? price[i] / lag - 1 : null;
      const ret90 = lag90 != null && lag90 >= 3 ? price[i] / lag90 - 1 : null;
      const w90 = Math.min(90, i + 1), m90 = sum('min', i, 90), mean7 = sum('m7', i, 90) / w90;
      const sd = Math.sqrt(Math.max(0, sum('m72', i, 90) / w90 - mean7 * mean7));
      const vola = mean7 ? sd / mean7 : null;
      const gi = d0 + i - firstDay, eco90 = ecoPre[gi + 1] - ecoPre[Math.max(gi - 89, d0 - firstDay)];
      const share = eco90 ? m90 / eco90 : null;
      const s30 = sum('st', i, 30), si = s30 >= 10 ? sum('sk', i, 30) / s30 : null;
      // fiery: a real binge, a 7-day pace at 3x the 90-day average and 5+ minutes a day, 5 days running
      ratio.push(m90 && pace[i] >= 5 ? pace[i] / (m90 / w90) : 0);
      const fiery = i >= 4 && ratio.slice(-5).every(x => x >= 3);
      // listed: 0.4% of your last 90 days of listening over 3+ weeks; delisted: no plays in 90 days
      const tier = v90 === 0 && i + 1 > 90 ? 'delisted' : eco90 && m90 >= 0.004 * eco90 && weeks >= 3 ? 'listed' : 'otc';
      rows.push([iso(d0 + i), price[i], vol[i], vwap30, min[i], si, tier, fiery, ret30, vola, share, m90, heat[i], ret90, pace[i], songsN[i], daysN[i], part[i]]);
    }
    rowsBy[a] = rows;
  }

  // tickers and genres
  const tickers = {};
  for (const a of names) tickers[a] = (opts.tickers || {})[a] || autoTicker(a, used);
  const genres = {};
  for (const a of names) genres[a] = genreOf[a] || 'Untagged';
  const idxT = g => indexTicker[g] || g.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'MISC';

  // genre index weights over the last 90 days
  const m90Last = a => rowsBy[a].at(-1)[11];
  const genreTotal = {};
  for (const a of names) genreTotal[genres[a]] = (genreTotal[genres[a]] || 0) + m90Last(a);

  const feed = [], calendar = [];
  for (const a of names) {
    const rows = rowsBy[a], last = rows.at(-1);
    const art = {
      name: a, ticker: tickers[a], genre: genres[a], index: idxT(genres[a]), first_day: rows[0][0],
      index_weight: r3(genreTotal[genres[a]] ? m90Last(a) / genreTotal[genres[a]] : null, 4),
      latest: {price: r3(last[1]), volume: last[2], vwap_30: r3(last[3]), short_interest_30: r3(last[5]),
               tier: last[6], fiery: last[7], return_30: r3(last[8]), volatility_90: r3(last[9]), market_share_90: r3(last[10], 4),
               heat: r3(last[12]), return_90: r3(last[13]), days: rows.reduce((k, x) => k + (x[2] > 0 ? 1 : 0), 0),
               pace: r3(last[14]), songs_365: last[15], days_365: last[16]},
    };
    if (opts.images && opts.images[a]) art.image = opts.images[a];
    const cc = (opts.countries || {})[a];
    if (cc) { art.country = cc; art.region = REGION_OF[cc] || null; }
    artists.push(art);
    const rel = [...((opts.releases || {})[a] || [])].sort((p, q) => p[0].localeCompare(q[0]));
    const priceOn = Object.fromEntries(rows.map(x => [x[0], x[1]]));
    for (const [day, title, type] of rel) {   // the release calendar: each drop and how the price moved two weeks later
      const before = priceOn[iso(dayNum(day) - 1)], after = priceOn[iso(dayNum(day) + 14)];
      calendar.push({day, ticker: art.ticker, title, type, move_14: before >= 5 && after != null ? r3(after / before - 1) : null});
    }
    files[art.ticker] = {
      series: rows.map(x => [x[0], r3(x[1]), x[2], r3(x[3]), r3(x[4], 1), r3(x[5]), r3(x[12])]),
      fiery_days: rows.filter(x => x[7]).map(x => x[0]),
      releases: rel.map(([day, title, type]) => ({day, title, type})),
    };
    const tr = songs.get(a);
    if (tr) files[art.ticker].top_tracks = [...tr].sort((p, q) => q[1] - p[1]).slice(0, 5);
    const ds = daySongs.get(a);
    if (ds) {   // each day's top track, as a number into a short list of names
      const best = [...ds].map(([d, t]) => [d, [...t].sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : 1))[0][0]]).sort((p, q) => p[0] - q[0]);
      const count = new Map(); best.forEach(([, t]) => count.set(t, (count.get(t) || 0) + 1));
      const list = [...count.keys()].sort((p, q) => count.get(q) - count.get(p) || (p < q ? -1 : 1)), numOf = new Map(list.map((t, i) => [t, i]));
      files[art.ticker].songs = list;
      files[art.ticker].song_day = Object.fromEntries(best.map(([d, t]) => [iso(d), numOf.get(t)]));
    }
    feed.push(...artistNews(art, rows.map(x => [...x.slice(0, 8), x[17]]), rel));
  }

  // indexes: sum of member prices, rebased so 100 = the index's average over every day with listening
  // (a first-30-days base blows up when prices are still warming up from zero)
  const groups = {'Total market': names};
  for (const a of names) (groups[genres[a]] = groups[genres[a]] || []).push(a);
  const indexes = [];
  const order = ['Total market', ...Object.keys(groups).filter(g => g !== 'Total market').sort()];
  const makeSeries = (members, fixedBase = null) => {
    const cap = new Float64Array(N), vol = new Float64Array(N), mins = new Float64Array(N);
    for (const a of members) rowsBy[a].forEach(x => { const i = dayNum(x[0]) - firstDay; cap[i] += x[1]; vol[i] += x[2]; mins[i] += x[4]; });
    const caps = [...cap].filter(c => c > 0);
    const base = fixedBase || caps.reduce((s, c) => s + c, 0) / (caps.length || 1) || 1;
    const series = [];
    for (let i = 0; i < N; i++) {
      const level = 100 * cap[i] / base;
      let pv = 0, v = 0;
      for (let k = Math.max(0, i - 29); k <= i; k++) { pv += 100 * cap[k] / base * vol[k]; v += vol[k]; }
      series.push([iso(firstDay + i), r3(level, 2), vol[i], r3(v ? pv / v : null, 2), r3(mins[i], 1)]);
    }
    return series;
  };
  for (const g of order) {
    const series = makeSeries(groups[g]);
    const lastL = series.at(-1)[1], lag = series.length > 30 ? series.at(-31)[1] : null;
    const x = {
      name: g === 'Total market' ? g : `${g} index`, genre: g, ticker: g === 'Total market' ? 'MKT' : idxT(g),
      members: groups[g].map(a => tickers[a]).sort((p, q) => (artistsBy(q).latest.market_share_90 || 0) - (artistsBy(p).latest.market_share_90 || 0)),
      latest: {level: lastL, return_30: lag ? r3(lastL / lag - 1) : null, vwap_30: series.at(-1)[3],
               members: groups[g].filter(a => rowsBy[a].at(-1)[6] !== 'delisted').length},
      series,
    };
    indexes.push(x);
    feed.push(...indexNews(x, series));
  }
  function artistsBy(t) { return artists.find(a => a.ticker === t); }
  // world markets: artists with a known home country roll up into regional exchanges, all on one scale
  // where 1,000 = the whole market's average (same as scripts/regions.py), so a level shows size too
  const regions = [];
  const mktCap = new Float64Array(N);
  for (const a of names) rowsBy[a].forEach(x => { mktCap[dayNum(x[0]) - firstDay] += x[1]; });
  const liveCaps = [...mktCap].filter(c => c > 0), regionBase = liveCaps.length ? liveCaps.reduce((s, c) => s + c, 0) / liveCaps.length / 10 : 1;
  for (const [t, [city, region]] of Object.entries(REGIONS)) {
    const members = artists.filter(a => a.region === t);
    if (!members.length) continue;
    const series = makeSeries(members.map(a => a.name), regionBase);
    const lastL = series.at(-1)[1], lag = series.length > 30 ? series.at(-31)[1] : null;
    const x = {name: `${city} · ${region}`, genre: region, city, ticker: t, region: true,
               countries: [...new Set(members.map(a => a.country))].sort(),
               members: members.sort((p, q) => (q.latest.market_share_90 || 0) - (p.latest.market_share_90 || 0)).map(a => a.ticker),
               latest: {level: lastL, return_30: lag ? r3(lastL / lag - 1) : null, vwap_30: series.at(-1)[3],
                        members: members.filter(a => a.latest.tier !== 'delisted').length},
               series};
    regions.push(x);
    feed.push(...indexNews(x, series));
  }
  const idxRet = Object.fromEntries(indexes.map(x => [x.ticker, x.latest.return_30]));
  for (const a of artists) { const ar = a.latest.return_30, ir = idxRet[a.index]; a.latest.alpha_30 = ar == null || ir == null ? null : r3(ar - ir); }

  // co-listening edges: back-to-back plays under 30 minutes apart
  real.sort((p, q) => p.t - q.t);
  const edgeMap = new Map();
  for (let i = 1; i < real.length; i++) {
    const p = real[i - 1], q = real[i];
    if (p.artist === q.artist || q.t - p.t >= 30 * 6e4 || !tickers[p.artist] || !tickers[q.artist]) continue;
    const [x, y] = [p.artist, q.artist].sort(), k = x + '\u0000' + y;
    edgeMap.set(k, (edgeMap.get(k) || 0) + 1);
  }
  const edges = [...edgeMap].map(([k, w]) => { const [x, y] = k.split('\u0000'); return {a: tickers[x], b: tickers[y], weight: w}; })
    .sort((p, q) => q.weight - p.weight || (p.a + p.b).localeCompare(q.a + q.b));

  const eco = [...economy].map((m, i) => [iso(firstDay + i), r3(m, 1)]);
  feed.push(...economyNews(eco));
  feed.sort((p, q) => (q.day + q.ticker + q.kind + q.text).localeCompare(p.day + p.ticker + p.kind + p.text));
  calendar.sort((p, q) => (q.day + q.ticker).localeCompare(p.day + p.ticker));
  return {market: {as_of: iso(lastDay), economy: eco, indexes, regions, releases: calendar, artists, edges, news: feed}, files};
}

// ---------- news (same rules as scripts/news.py) ----------
const gap = (a, b) => dayNum(b) - dayNum(a);
let warmUntil = '';   // the market's first day + 90, set by build()
function artistNews(a, rows, releases = []) {
  const t = a.ticker, out = [], add = (day, kind, text) => out.push({day, ticker: t, kind, text});
  // same rules as scripts/news.py: trading starts on the 5th listening day, board moves wait for a full
  // 90-day window and come 90+ days apart, and only regulars (10+ days, once listed) make news leaving
  let runMax = 0, lastAth = null, lastMove = null, lastPlay = rows[0][0], siHigh = false;
  let heard = 0, wasListed = false, lastBoard = null;
  const warm = warmUntil;
  rows.forEach(([day, price, vol, , , si, tier, fiery, part = price], i) => {
    if (vol && ++heard === 5) add(day, 'ipo', `${a.name} (${t}) starts trading after 5 days in your rotation` + (tier === 'otc' ? ' on the penny-stock board' : ''));
    if (tier === 'listed') wasListed = true;
    if (i) {
      const prev = rows[i - 1];
      if (prev[6] !== tier) {
        const quiet = day < warm || (lastBoard != null && gap(lastBoard, day) < 90);
        if (tier === 'otc' && prev[6] === 'listed' && !quiet && lastBoard != null) { add(day, 'downlist', `${t} slips back to the penny-stock board`); lastBoard = day; }
        else if (tier === 'delisted' && wasListed && heard >= 10) add(day, 'delist', `${t} is delisted after 90 days without a play`);
        else if (prev[6] === 'delisted' && wasListed && heard >= 10) add(day, 'relist', `${t} relists after ${gap(lastPlay, day)} days away`);
      }
      if (i >= 7 && tier === 'listed' && rows[i - 7][6] === 'otc' && rows.slice(i - 6, i + 1).every(r => r[6] === 'listed')
          && day >= warm && (lastBoard == null || gap(lastBoard, day) >= 90)) { add(day, 'uplist', `${t} uplists to the main board: a steady share of your listening`); lastBoard = day; }
      if (fiery && !prev[7]) add(day, 'fiery', `${t} enters a fiery run: a binge at 3x its usual pace`);
      if (i >= 7 && tier === 'listed' && Math.min(price, rows[i - 7][1]) >= 60 && (lastMove == null || gap(lastMove, day) >= 60)) {
        const r7 = price / rows[i - 7][1] - 1;
        if (r7 >= 1.5) { add(day, 'move', `${t} up ${Math.round(r7 * 100)}% this week`); lastMove = day; }
        else if (r7 <= -0.7) { add(day, 'move', `${t} down ${Math.round(-r7 * 100)}% this week`); lastMove = day; }
      }
      if (si != null && si >= 0.35 && !siHigh) { add(day, 'short', `Short interest in ${t} climbs to ${Math.round(si * 100)}%: you're skipping more of its tracks`); siHigh = true; }
      else if (si != null && si < 0.2) siHigh = false;
    }
    if (vol) lastPlay = day;
    if (part > runMax) {   // a new peak in how much you listen (days heard climbs steadily through a first year)
      if (i >= 60 && tier === 'listed' && part >= 90 && (lastAth == null || gap(lastAth, day) >= 45)) { add(day, 'ath', `${t} hits an all-time high of ${Math.round(price).toLocaleString('en-US')}`); lastAth = day; }
      runMax = part;
    }
  });
  const days = rows.map(r => r[0]);
  for (const [rday, title, kind] of releases) {   // same as news.py
    if (rday < days[0] || rday > days.at(-1)) continue;
    add(rday, 'release', `Earnings day: ${a.name} releases ${title} (${String(kind || 'Album').toLowerCase()})`);
    const i0 = days.indexOf(rday), before = rows[Math.max(0, i0 - 1)][1], ai = i0 + 14;
    if (i0 >= 0 && ai < rows.length && before >= 5) {
      const move = rows[ai][1] / before - 1;
      add(days[ai], 'reaction', `${t} is ${move >= 0 ? 'up' : 'down'} ${Math.round(Math.abs(move) * 100)}% two weeks after ${title}`);
    }
  }
  return out;
}
function indexNews(x, rows) {
  const t = x.ticker, out = []; let runMax = 0, lastAth = null, lastMove = null;
  rows.forEach(([day, level], i) => {
    if (i >= 7 && Math.min(level, rows[i - 7][1]) >= 20 && (lastMove == null || gap(lastMove, day) >= 60)) {
      const r7 = level / rows[i - 7][1] - 1;
      if (Math.abs(r7) >= (r7 > 0 ? 0.6 : 0.4)) { out.push({day, ticker: t, kind: 'index', text: `$${t} ${r7 > 0 ? 'rallies' : 'falls'} ${Math.round(Math.abs(r7) * 100)}% this week`}); lastMove = day; }
    }
    if (level > runMax) {
      if (i >= 90 && (lastAth == null || gap(lastAth, day) >= 60)) { out.push({day, ticker: t, kind: 'index', text: `$${t} sets a record at ${level.toFixed(1)}`}); lastAth = day; }
      runMax = level;
    }
  });
  return out;
}
function economyNews(eco) {
  const months = {}; eco.forEach(([d, m]) => months[d.slice(0, 7)] = (months[d.slice(0, 7)] || 0) + m);
  const keys = Object.keys(months).sort(), out = []; let best = 0;
  for (const k of keys.slice(0, -1)) {
    if (months[k] > best) {
      if (best) out.push({day: `${k}-28`, ticker: 'MKT', kind: 'economy', text: `Record month for the economy: ${Math.round(months[k] / 60)} hours of listening in ${new Date(k + '-15T12:00:00Z').toLocaleDateString('en-US', {month: 'long', year: 'numeric', timeZone: 'UTC'})}`});
      best = months[k];
    }
  }
  return out;
}

// ---------- readers: keep only what the market needs, drop everything private ----------
function fromSpotifyJson(list) {
  const out = [];
  for (const r of list) {
    const artist = r.master_metadata_album_artist_name;
    if (!artist || !r.ts) continue;   // podcasts and audiobooks have no artist
    out.push({t: Date.parse(r.ts), artist, track: r.master_metadata_track_name || undefined, ms: +r.ms_played || 0, skipped: !!r.skipped || r.reason_end === 'fwdbtn', src: 'spotify'});
  }
  return out;
}
function fromLastfm(scrobbles, spotifyPlays = []) {
  // only after the newest Spotify play; length = artist's typical full play from Spotify, else 3.5 min
  const cutoff = spotifyPlays.reduce((m, p) => Math.max(m, p.t), -Infinity);
  const lens = {};
  for (const p of spotifyPlays) if (p.ms >= 30000) (lens[p.artist] = lens[p.artist] || []).push(p.ms);
  const typical = a => { const l = lens[a]; if (!l) return 210000; l.sort((x, y) => x - y); return l[Math.floor(l.length / 2)]; };
  return scrobbles.filter(s => s.uts * 1000 > cutoff).map(s => ({t: s.uts * 1000, artist: s.artist, track: s.track, ms: typical(s.artist), skipped: false, src: 'lastfm'}));
}

root.TickerEngine = {build, fromSpotifyJson, fromLastfm, REGIONS, REGION_OF};
})(typeof window !== 'undefined' ? window : globalThis);
