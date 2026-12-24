// "Try it with your own listening": reads a Spotify export or Last.fm scrobbles in the browser,
// builds the market with engine.js and hands it to the page. Nothing is uploaded or stored.
{
const $ = id => document.getElementById(id);
const status = t => {   // also brings the line into view, so a phone shows it without scrolling the window
  const el = $('own-status'); el.textContent = t;
  try { el.scrollIntoView({block: 'nearest', behavior: 'smooth'}); } catch { /* old browsers */ }
};
const E = window.TickerEngine;
const JSZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
let spotifyPlays = [];
let countries = {};   // known artists' home countries, for the world markets (from this site, not the internet)
fetch('data/countries.json').then(r => r.ok ? r.json() : {}).then(c => { countries = {...countries, ...c}; }).catch(() => {});

// ---------- the built-in sample market: sample.json.gz (made by scripts/make_sample.py) ----------
// ~130 widely streamed artists, their best-known songs and real release days, with made-up listening.
let samplePromise = null;
function readSample() {
  samplePromise = samplePromise || (async () => {
    const r = await fetch('sample.json.gz');
    if (!r.ok) throw new Error(`sample file ${r.status}`);
    let bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {   // still gzipped (some servers unpack it on the way, some don't)
      bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    }
    const d = JSON.parse(new TextDecoder().decode(bytes));
    const plays = [], P = d.plays, A = d.artists;
    for (let i = 0, t = d.start; i < P.length; i += 3) {
      t += P[i];
      const a = A[P[i + 1] >> 3];
      plays.push({t: t * 1000, artist: a[0], track: a[3][P[i + 1] & 7], ms: (P[i + 2] >> 1) * 1000, skipped: (P[i + 2] & 1) === 1, src: 'spotify'});
    }
    const genres = {}, cc = {}, releases = {};
    for (const [name, genre, country] of A) { genres[name] = genre; cc[name] = country; }
    for (const [ai, day, title, type] of d.releases) (releases[A[ai][0]] = releases[A[ai][0]] || []).push([day, title, type]);
    countries = {...cc, ...countries};   // known home countries help the world map for your own data too
    return {plays, genres, countries: cc, releases, tickers: d.tickers || {}, label: `sample data: ${A.length} popular artists, made-up listening`};
  })();
  samplePromise.catch(() => { samplePromise = null; });
  return samplePromise;
}
async function buildSample() {
  const s = await readSample();
  const {market, files} = E.build(s.plays, {genres: s.genres, tickers: s.tickers, countries: s.countries, releases: s.releases});
  return {market, files, label: s.label};
}
// A random listener: the sample's artists, songs and real release days, with brand new made-up listening.
// Each press builds a profile that reads like a person: a home base (one or two genres for about half
// their plays), neighbor genres they drift into, comfort artists who never leave, a stan surprise from
// far outside their usual taste, a phase they dove into for a few months, a seasonal habit, new finds
// and a few artists they drop. The profile comes back as one line, shown when the market loads.
const NEAR = {
  'Pop': ['R&B', 'K-pop', 'Indie', 'Electronic', 'Latin'], 'Hip-hop': ['R&B', 'UK rap', 'Afrobeats', 'Latin', 'Pop'],
  'Latin': ['Pop', 'Brazilian', 'Reggae', 'Hip-hop'], 'R&B': ['Hip-hop', 'Pop', 'Afrobeats', 'Jazz & classical'],
  'K-pop': ['J-pop', 'Pop', 'Mandopop', 'Hyperpop'], 'Rock': ['Indie', 'Country', 'Electronic', 'Russian'],
  'Indie': ['Rock', 'Hyperpop', 'Pop', 'Electronic', 'Jazz & classical'], 'Country': ['Rock', 'Pop', 'Indie'],
  'Afrobeats': ['R&B', 'Hip-hop', 'Reggae', 'UK rap', 'Latin'], 'Electronic': ['Hyperpop', 'Pop', 'Indie', 'Russian', 'French'],
  'South Asian': ['Pop', 'Arabic & Turkish', 'Hip-hop'], 'J-pop': ['K-pop', 'Mandopop', 'Electronic', 'Indie'],
  'UK rap': ['Hip-hop', 'Afrobeats', 'Electronic', 'French'], 'French': ['UK rap', 'Electronic', 'Pop', 'Afrobeats'],
  'Brazilian': ['Latin', 'Jazz & classical', 'Reggae', 'Pop'], 'Arabic & Turkish': ['French', 'South Asian', 'Pop'],
  'Mandopop': ['K-pop', 'J-pop', 'Pop'], 'Reggae': ['Afrobeats', 'Hip-hop', 'Latin'], 'Jazz & classical': ['R&B', 'Indie', 'Brazilian'],
  'Hyperpop': ['Electronic', 'Indie', 'Pop', 'K-pop'], 'Russian': ['Electronic', 'Rock', 'Hyperpop'],
};
const lowerGenre = g => /^(Pop|Rock|Indie|Country|Electronic|Hip-hop|Hyperpop|Reggae|Jazz & classical)$/.test(g) ? g.toLowerCase() : g;
async function randomListener() {
  const s = await readSample(), A = await sampleArtists(), real = await realTypes();
  const R = Math.random, rnd = (a, b) => a + R() * (b - a), pick = arr => arr[Math.floor(R() * arr.length)];
  const shuffle = arr => arr.map(x => [R(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const DAY = 864e5, t0 = Math.min(...s.plays.slice(0, 50).map(p => p.t)), t1 = s.plays[s.plays.length - 1].t;
  const days = Math.floor((t1 - t0) / DAY), dayDate = d => new Date(t0 + d * DAY);
  const genres = [...new Set(A.map(a => a.genre))].filter(g => A.some(a => a.genre === g && a.songs.length));
  const near = g => (NEAR[g] || []).filter(x => genres.includes(x));

  // 0. once 10+ visitors have shared, most presses start from a real listener's type
  const STYLES = ['daily', 'binger', 'mixed'], TIMES = ['night owl', 'early bird', 'daytime', 'evening'];
  let seed = null;
  if (real && real.total >= 10 && Array.isArray(real.types) && real.types.length && R() < 0.6) {
    const list = real.types.filter(t => t && STYLES.includes(t.style) && t.n > 0), sum = list.reduce((x, t) => x + t.n, 0);
    let r = R() * sum; for (const t of list) if ((r -= t.n) <= 0) { seed = t; break; }
  }
  // 1. home base, 2. neighbors, everything else is far away
  const seedHome = seed ? [seed.home1, seed.home2].filter(g => g && genres.includes(g)) : [];
  const home = seedHome.length ? seedHome : [pick(genres)];
  if (!seedHome.length && R() < 0.5 && near(home[0]).length) home.push(pick(near(home[0])));
  const nb = shuffle([...new Set(home.flatMap(near))].filter(g => !home.includes(g))).slice(0, 2 + Math.floor(R() * 2));
  const far = genres.filter(g => !home.includes(g) && !nb.includes(g));
  const gw = {};
  genres.forEach(g => { gw[g] = home.includes(g) ? rnd(2.6, 3.6) / home.length * 1.4 : nb.includes(g) ? rnd(0.6, 1.3) : rnd(0, 0.08); });

  // artists: bigger names (earlier in each genre's list) are more likely to be played; far genres are mostly never found
  const rank = {}; A.forEach(a => { rank[a.genre] = (rank[a.genre] || 0); a._r = rank[a.genre]++; });
  const pool = A.filter(a => a.songs.length && (gw[a.genre] > 0.5 || R() < 0.35));
  const level = new Map(pool.map(a => [a, gw[a.genre] * rnd(0.3, 1.7) / (a._r + 1) ** 0.45]));

  // 3. comfort artists: three or four from home, steady near the top the whole time
  const comfort = shuffle(pool.filter(a => home.includes(a.genre))).slice(0, 3 + Math.floor(R() * 2));
  const topLevel = Math.max(...level.values());
  comfort.forEach(a => level.set(a, Math.max(level.get(a), topLevel * rnd(0.55, 0.95))));   // favorites, but spread out like a real library
  // 4. the stan surprise: one artist (sometimes two) from far away, played as hard as the favorites
  const stanPool = A.filter(a => a.songs.length && far.includes(a.genre) && a._r < 4);
  const stans = shuffle(stanPool).slice(0, R() < 0.3 ? 2 : 1);
  stans.forEach(a => { if (!level.has(a)) pool.push(a); level.set(a, topLevel * rnd(0.6, 1.0)); });
  // 5. a phase: a genre they dive into for a few months, then drop
  const phaseG = pick(far.filter(g => !stans.some(a => a.genre === g)).concat(nb.slice(0, 1)));
  const pStart = 30 + Math.floor(R() * Math.max(1, days - 200)), pLen = 60 + Math.floor(R() * 90);
  const phaseArtists = shuffle(A.filter(a => a.genre === phaseG && a.songs.length && a._r < 5)).slice(0, 3);
  phaseArtists.forEach(a => { if (!level.has(a)) { pool.push(a); level.set(a, 0); } });
  const phaseBoost = d => d < pStart - 20 || d > pStart + pLen + 30 ? 0 : Math.min(1, (d - pStart + 20) / 20, (pStart + pLen + 30 - d) / 30);
  // no single artist takes more than about 4% of a year's plays, so prices land on the same scale as a real library
  { const cap = (seed?.breadth === 'explorer' ? rnd(0.015, 0.025) : seed?.breadth === 'loyal' ? rnd(0.05, 0.07) : rnd(0.03, 0.045)) * [...level.values()].reduce((x, y) => x + y, 0); for (const [a, v] of level) if (v > cap) level.set(a, cap); }
  // 6. habits: one seasonal artist, some new finds, a few dropped
  const seasonal = pick(pool.filter(a => !comfort.includes(a) && !stans.includes(a) && !phaseArtists.includes(a) && gw[a.genre] > 0.5)) || null;
  const peak = Math.floor(R() * 365);

  // 7. listening style: a little of everyone every day, big sessions on a few artists, or a mix
  const style = seed ? seed.style : pick(['daily', 'binger', 'mixed', 'mixed']);
  const time = seed && TIMES.includes(seed.time) ? seed.time : null;   // when their day's listening starts
  const startHour = () => time === 'night owl' ? 20 + Math.floor(R() * 6) : time === 'early bird' ? 5 + Math.floor(R() * 4)
    : time === 'daytime' ? 9 + Math.floor(R() * 6) : time === 'evening' ? 16 + Math.floor(R() * 5) : 7 + Math.floor(R() * 15);
  // 8. genre weeks: every few weeks a genre they like takes over for several days (sector drift on the indexes)
  const spells = [];
  for (let d = Math.floor(rnd(10, 40)); d < days; d += Math.floor(rnd(20, 45))) spells.push({g: pick(R() < 0.6 ? home.concat(nb) : genres), from: d, to: d + Math.floor(rnd(4, 11)), x: rnd(1.6, 2.6)});
  const spellX = (g, d) => spells.reduce((x, p) => x * (p.g === g && d >= p.from && d <= p.to ? p.x : 1), 1);
  const arts = pool.map(a => {
    const base = level.get(a), rel = (s.releases[a.name] || []).map(([d]) => Math.round((Date.parse(d) - t0) / DAY));
    let shape;
    if (comfort.includes(a)) shape = d => base * (1 + 0.25 * Math.sin(d / rnd(40, 90)));
    else if (stans.includes(a)) { const from = R() < 0.5 ? 0 : Math.floor(R() * days * 0.5); shape = d => d < from ? base * 0.1 : base * (1 + 0.3 * Math.sin(d / 50)); }
    else if (phaseArtists.includes(a)) { const top = topLevel * rnd(0.5, 0.9); shape = d => base + top * phaseBoost(d); }
    else if (a === seasonal) shape = d => base * (0.15 + Math.max(0, Math.cos(2 * Math.PI * (d - peak) / 365)) ** 6 * 4);
    else {
      const kind = pick(['steady', 'steady', 'steady', 'spike', 'riser', 'fade', 'new', 'gone']);
      const at = 60 + Math.floor(R() * Math.max(1, days - 120)), w = rnd(15, 60), wave = rnd(30, 120);
      shape = d => kind === 'spike' ? base * 0.6 + (d < at ? 0 : base * 4 * Math.exp(-(d - at) / w))
        : kind === 'riser' ? base * Math.min(1.6, Math.max(0.05, (d - at + 200) / 300))
        : kind === 'fade' ? base * Math.max(0.05, 1.5 - d / Math.max(at, 200))
        : kind === 'new' ? (d < at ? 0 : base * 1.3) : kind === 'gone' ? (d < at ? base : 0)
        : base * (1 + 0.45 * Math.sin(d / wave));
    }
    // favorite songs: artists they're deep into get the whole catalog, casual ones one or two songs (song depth in the price)
    const deep = comfort.includes(a) || stans.includes(a) || phaseArtists.includes(a) || R() < 0.3;
    const fav = a.songs.map((_, i) => deep || i < 1 + Math.floor(R() * 2) ? R() ** 2 + 0.05 : 0);
    const bump = Math.max(base, topLevel * 0.2),
      skip = seed?.skips === 'skipper' ? rnd(0.2, 0.4) : seed?.skips === 'finisher' ? rnd(0.01, 0.07) : 0.04 + R() * 0.25, peakLevel = Math.max(base, 1e-9);
    // how they play this artist: a little most days, or in binges a few days apart (the two parts of the price)
    const binge = comfort.includes(a) ? rnd(0.3, 0.7) : style === 'daily' ? rnd(0.4, 1.4) : style === 'binger' ? rnd(1.5, 3.5) : rnd(0.6, 2.5);
    return {...a, level: d => shape(d) + rel.reduce((x, r) => x + (d >= r ? bump * 2.2 * Math.exp(-(d - r) / 25) : 0), 0),
            // skips climb as they cool on an artist, so short interest shows up before the price falls
            skipAt: d => Math.min(0.6, skip + 0.3 * Math.max(0, 1 - shape(d) / peakLevel) * (shape(d) < base ? 1 : 0)),
            binge, len: rnd(150, 260), fav};
  });
  const poisson = lam => { if (lam <= 0) return 0; if (lam > 30) return Math.max(0, Math.round(lam + Math.sqrt(lam) * (R() + R() + R() - 1.5) * 2)); const L = Math.exp(-lam); let k = 0, q = 1; for (;;) { q *= R(); if (q <= L) return k; k++; } };
  // 9. passing through: the odd song from artists they never come back to, like a real library's long tail
  const inPool = new Set(pool), tailPool = A.filter(a => a.songs.length && !inPool.has(a));
  const tail = tailPool.map(a => ({...a, binge: 1, len: rnd(150, 260), fav: a.songs.map((_, i) => i ? 0 : 1), skipAt: () => 0.35, w: 1 / (a._r + 2)}));
  const tailW = tail.reduce((x, a) => x + a.w, 0), tailRate = rnd(0.3, 0.9);
  const perDay = rnd(25, 60), plays = [];
  for (let d = 0; d <= days; d++) {
    const lv = arts.map(a => Math.max(0, a.level(d)) * spellX(a.genre, d)), tot = lv.reduce((x, y) => x + y, 0) || 1, scale = perDay * rnd(0.6, 1.4) / tot, queue = [];
    arts.forEach((a, k) => {
      const e = lv[k] * scale; if (e <= 0) return;
      const on = 1 - Math.exp(-e / a.binge);            // chance they play this artist today at all
      if (R() < on) for (let n = Math.max(1, poisson(e / on)); n > 0; n--) queue.push(a);
    });
    if (tail.length) for (let n = poisson(tailRate); n > 0; n--) { let r = R() * tailW, k = 0; while (k < tail.length - 1 && (r -= tail[k].w) > 0) k++; queue.push(tail[k]); }
    let t = t0 + d * DAY + startHour() * 36e5;
    for (const a of shuffle(queue)) {
      const skipped = R() < a.skipAt(d), sec = skipped ? 3 + Math.floor(R() * 27) : Math.max(31, Math.round(a.len + (R() - 0.5) * 50));
      let r = R() * a.fav.reduce((x, y) => x + y, 0), si = 0; while (si < a.fav.length - 1 && (r -= a.fav[si]) > 0) si++;
      plays.push({t, artist: a.name, track: a.songs[si], ms: sec * 1000, skipped, src: 'spotify'});
      t += (sec + Math.floor(R() * 15)) * 1000; if (R() < 0.04) t += (2 + Math.floor(R() * 4)) * 36e5;
    }
  }
  const {market, files} = E.build(plays, {genres: s.genres, countries: s.countries, releases: s.releases, tickers: s.tickers});

  // the profile in one line
  const pd = dayDate(pStart + Math.floor(pLen / 2)), mo = pd.getUTCMonth();
  const season = mo <= 1 || mo === 11 ? 'winter' : mo <= 4 ? 'spring' : mo <= 7 ? 'summer' : 'fall';
  const year = mo === 11 ? pd.getUTCFullYear() + 1 : pd.getUTCFullYear();
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const parts = [seed ? 'shaped like a real listener' : '', `${home.map(lowerGenre).join(' and ')} at heart`,
    `secret ${stans.map(a => a.name).join(' and ')} stan`,
    phaseArtists.length ? `had ${/^(R&B|[aeio])/i.test(phaseG) ? 'an' : 'a'} ${lowerGenre(phaseG)} phase in ${season} ${year}` : '',
    seasonal ? `${seasonal.name} every ${MONTHS[dayDate(peak).getUTCMonth()]}` : ''].filter(Boolean);
  const profile = parts.join(' · ');
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  const traits = [
    {icon: '♥', label: 'At heart', text: cap(home.map(lowerGenre).join(' and '))},
    {icon: '★', label: stans.length > 1 ? 'Secret stan of' : 'Secret stan', text: stans.map(a => a.name).join(' and ')},
    phaseArtists.length ? {icon: '↯', label: `Phase, ${season} ${year}`, text: cap(lowerGenre(phaseG))} : null,
    seasonal ? {icon: '◷', label: `Every ${MONTHS[dayDate(peak).getUTCMonth()]}`, text: seasonal.name} : null,
    seed ? {icon: '◎', label: 'Shaped like', text: 'A listener who shared their type'} : null,
    time ? {icon: '☾', label: 'When', text: {'night owl': 'Late at night', 'early bird': 'Early mornings', daytime: 'During the day', evening: 'In the evening'}[time]} : null,
    style !== 'mixed' ? {icon: style === 'daily' ? '↻' : '▮', label: 'Listens', text: style === 'daily' ? 'A little of everyone, every day' : 'In long binges'} : null].filter(Boolean);
  return {market, files, profile, traits, label: `random listener: ${profile}`};
}
async function sampleArtists() {
  const s = await readSample();
  if (!s.artistList) {
    const songs = new Map();
    s.plays.forEach(p => { if (p.track) { let x = songs.get(p.artist); if (!x) songs.set(p.artist, x = new Set()); x.add(p.track); } });
    s.artistList = Object.keys(s.genres).map(name => ({name, genre: s.genres[name], songs: [...(songs.get(name) || [])]}));
  }
  return s.artistList;
}
window.RotationSample = {build: buildSample, random: randomListener};
readSample().catch(() => document.documentElement.classList.add('no-demo'));   // no sample on the site: hide its buttons

function loadScript(src) {
  return new Promise((ok, fail) => {
    if (window.JSZip) return ok();
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => fail(new Error('Could not load the ZIP reader'));
    document.head.append(s);
  });
}

// Extended streaming history (Streaming_History_Audio_*, older endsong_*) or the smaller Account data export (StreamingHistory_music_*, StreamingHistory0)
const isHistoryName = n => /(Streaming_History_Audio|endsong|StreamingHistory_music|StreamingHistory\d)[^/]*\.json$/i.test(n);

let zipNote = '';
// Optional tag files you can drop in with your history, read only in this browser:
// artists.csv (artist,genre or artist,ticker,genre) and artist_countries.csv (artist,country, two-letter codes)
let tagGenres = {}, tagCountries = {}, tagTickers = {};
function csvRows(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { cells.push(cur); cur = ''; } else cur += ch;
    }
    cells.push(cur); rows.push(cells.map(c => c.trim()));
  }
  return rows;
}
function readTags(text) {
  const [head, ...rows] = csvRows(text), h = (head || []).map(x => x.toLowerCase());
  const ai = h.indexOf('artist'), gi = h.indexOf('genre'), ci = h.indexOf('country'), ti = h.indexOf('ticker');
  if (ai < 0) return 0;
  let n = 0;
  for (const r of rows) {
    const a = r[ai]; if (!a) continue;
    if (gi >= 0 && r[gi] && !/^untagged$/i.test(r[gi])) { tagGenres[a] = r[gi]; n++; }   // "Untagged" leaves it to the lookup
    if (ci >= 0 && /^[A-Za-z]{2}$/.test(r[ci] || '')) { tagCountries[a] = r[ci].toUpperCase(); n++; }
    if (ti >= 0 && /^[A-Z0-9]{1,5}$/.test(r[ti] || '')) tagTickers[a] = r[ti];
  }
  return n;
}
const gunzip = async f => new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text();
async function readFiles(list) {
  const texts = []; zipNote = ''; tagGenres = {}; tagCountries = {}; tagTickers = {};
  for (const f of list) {
    if (/\.csv$/i.test(f.name)) { readTags(await f.text()); continue; }
    if (/\.json\.gz$/i.test(f.name) && /plays/i.test(f.name)) { try { texts.push(await gunzip(f)); } catch { /* not gzip */ } continue; }
    if (/\.zip$/i.test(f.name) || f.type.includes('zip')) {
      status('Opening the ZIP…');
      await loadScript(JSZIP);
      const zip = await window.JSZip.loadAsync(await f.arrayBuffer());
      const all = Object.values(zip.files).filter(e => !e.dir), entries = all.filter(e => isHistoryName(e.name));
      if (!entries.length) zipNote = `That ZIP has ${all.length} files but none of Spotify's listening history files. Look for a ZIP with Streaming_History_Audio files in it.`;
      for (const [i, e] of entries.entries()) { status(`Reading ${i + 1} of ${entries.length} history files…`); texts.push(await e.async('string')); }
      for (const e of all.filter(e => /\.csv$/i.test(e.name))) readTags(await e.async('string'));
    } else if (/\.json$/i.test(f.name)) {
      texts.push(await f.text());
    }
  }
  const plays = [];
  for (const t of texts) {
    let list; try { list = JSON.parse(t); } catch { continue; }
    if (!Array.isArray(list) || !list.length) continue;
    if ('master_metadata_album_artist_name' in list[0]) plays.push(...E.fromSpotifyJson(list));
    else if ('artistName' in list[0] && 'endTime' in list[0]) plays.push(...fromAccountData(list));
  }
  return plays;   // only time, artist, length and skip are kept; IP, username and device are never read
}
// The Account data export: one year, times in UTC to the minute, no skips. Plays under 30 seconds count as skips.
function fromAccountData(list) {
  const out = [];
  for (const r of list) {
    if (!r.artistName || !r.endTime || r.artistName === 'Unknown Artist') continue;
    const ms = +r.msPlayed || 0, end = Date.parse(r.endTime.replace(' ', 'T') + ':00Z');
    if (!isFinite(end)) continue;
    out.push({t: end - ms, artist: r.artistName, track: r.trackName || undefined, ms, skipped: ms < 30000, src: 'spotify'});
  }
  return out;
}

let mbGenres = {}, mbCountries = {}, holdOpen = false;   // holdOpen: keep the window up while a lookup runs
async function show(plays, label, genres = {}, viaLastfm = false, tickers = {}) {
  status(`Building your market from ${plays.length.toLocaleString()} plays…`);
  await new Promise(r => setTimeout(r, 30));
  // your tag files win over MusicBrainz, which wins over Last.fm and the site's own list
  const {market, files} = E.build(plays, {genres: {...genres, ...mbGenres, ...tagGenres}, tickers: {...tickers, ...tagTickers},
    countries: {...countries, ...mbCountries, ...tagCountries}, indexTickers: {'Untagged': 'MISC', 'Other': 'OTHR'}});
  lastMarket = market.artists.length ? market : null;
  $('mb-dl').hidden = !lastMarket;
  if (!market.artists.length) { status('No music plays found in those files.'); return null; }
  window.Ticker.load(market, files, label);
  $('own-reset').hidden = false;
  if (!holdOpen) setTimeout(() => { const d = document.getElementById('own-dlg'); if (d && d.open) d.close(); }, 1500);
  status(`Done: ${market.artists.length} artists from ${plays.length.toLocaleString()} plays. ` +
    (viaLastfm ? 'Only Last.fm was asked for anything; nothing else left your browser.' : 'Nothing left your browser.'));
  return market;
}

// ---------- Spotify files ----------
async function onFiles(list) {
  if (!list.length) return;
  try {
    const plays = await readFiles([...list]);
    if (!plays.length) { status(zipNote || 'Those files had no listening history. Look for Streaming_History_Audio files in the ZIP.'); return; }
    spotifyPlays = plays; mbGenres = {}; mbCountries = {};
    const mode = mbMode(), useMb = mode !== 'off';
    holdOpen = useMb; hideShare();
    let market = await show(plays, 'your Spotify export');
    if (market && useMb) {
      const found = await mbLookup(market.artists, mode === 'top' ? {max: 800, rg: 150} : {}, async part => { mbGenres = part.genres; mbCountries = part.countries; await show(plays, 'your Spotify export'); });
      mbGenres = found.genres; mbCountries = found.countries;
      market = await show(plays, 'your Spotify export', {}, false);
      // with a Last.fm key, Last.fm fills in whoever is still untagged, then co-listening guesses the rest
      const key = $('lfm-key').value.trim();
      const lfmGot = market && key && $('lfm-tags').checked ? await lfmFill(market.artists, key) : {};
      if (Object.keys(lfmGot).length) market = await show(plays, 'your Spotify export', lfmGot, true);
      const near = market ? genresFromNeighbors(market) : {};
      holdOpen = false;
      if (Object.keys(near).length) market = await show(plays, 'your Spotify export', {...near, ...lfmGot}, Object.keys(lfmGot).length > 0);
      const left = market ? market.artists.filter(a => a.genre === 'Untagged').length : 0;
      if (market) status(`Done: ${market.artists.length} artists. MusicBrainz gave genres for ${Object.keys(mbGenres).length} and home countries for ${Object.keys(mbCountries).length} of them; only artist names were sent.` +
        (Object.keys(near).length ? ` ${Object.keys(near).length} more took the genre of artists you play them with.` : '') +
        (Object.keys(lfmGot).length ? ` Last.fm tagged ${Object.keys(lfmGot).length} more.` : '') +
        ` ${left} are still untagged, ${mode === 'top' ? 'many of them past your top 800; pick Every artist to look up the rest' : "mostly artists MusicBrainz doesn't list"}. Download tags saves them to fix and drop back in.`);
      if (market) offerShare(market, plays, 'spotify');
      return;
    }
    holdOpen = false;
    const key = $('lfm-key').value.trim(), tagged = Object.keys(tagGenres).length;
    if (market && key && $('lfm-tags').checked) market = await show(plays, 'your Spotify export', await genresFor(market.artists, '', key), true) || market;
    else if (market && tagged) status($('own-status').textContent + ` Genres for ${tagged} artists and home countries for ${Object.keys(tagCountries).length} came from your tag files.`);
    else if (market) status($('own-status').textContent + ' Pick a MusicBrainz lookup, add a Last.fm API key, or drop in an artists.csv with artist,genre, to sort artists into genre indexes.');
    if (market) offerShare(market, plays, 'spotify');
  } catch (e) { status(`Couldn't read those files: ${e.message}`); }
}
$('files').addEventListener('change', e => onFiles(e.target.files));
const drop = $('drop');
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => onFiles(e.dataTransfer.files));

// ---------- "Random listener" buttons: a new made-up listener over the sample's artists, each press ----------
async function loadDemo(btn) {
  const was = btn && btn.innerHTML;
  if (btn) { btn.disabled = true; btn.textContent = 'Dealing…'; }
  try {
    status('Making up a new listener…');
    await new Promise(r => setTimeout(r, 30));
    const {market, files, label, profile, traits} = await randomListener();
    window.Ticker.load(market, files, label, {traits});
    $('own-reset').hidden = window.Ticker.siteMarket === false;   // nothing else to go back to
    status(`Your listener: ${profile}. Press again to meet someone else.`);
    setTimeout(() => { const d = $('own-dlg'); if (d && d.open) d.close(); }, 2600);
  } catch (e) { status(`Couldn't load the sample: ${e.message}`); }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = was; } }
}
document.addEventListener('click', e => {
  const quick = e.target.closest('[data-demo-quick]');   // the listener card's own button: deal again without the dialog
  if (quick) { loadDemo(quick); return; }
  if (e.target.closest('[data-demo]')) { const d = $('own-dlg'); if (d && !d.open && d.showModal) d.showModal(); loadDemo(); }
});

// ---------- MusicBrainz: genres and home countries, only when you tick the box ----------
// Only artist names are sent, one a second (MusicBrainz's limit). Answers are kept in this browser,
// so each artist is looked up once.
const MB = 'https://musicbrainz.org/ws/2/', MB_KEY = 'rotation-mb-v2';
// Everyone in your history is asked about, ten names a request, most-played first. The answers keep each
// artist's own tags, so a better genre rule never needs a second lookup. (v1 answers are dropped: a request
// that failed used to be saved as "no genre" for good.)
const MB_MAX = 4000, MB_BATCH = 10, MB_RG = 400, MISS_DAYS = 30;   // MB_RG: tagless artists whose releases are checked
// MusicBrainz tags -> Rotation's genres. Earlier rules win a tie, so regional scenes beat plain "pop" or "rap".
const GENRE_RULES = [
  ['K-pop', /\bk-?pop\b|korean/], ['J-pop', /\bj-?(pop|rock)\b|japanese|anime|city pop|vocaloid|visual kei/],
  ['Mandopop', /mandopop|c-?pop|cantopop|chinese|taiwanese/], ['Afrobeats', /afro ?beats?|afropop|amapiano|afro-?fusion|nigerian|alté/],
  ['Brazilian', /\bmpb\b|bossa nova|sertanejo|funk carioca|baile funk|brazilian|samba|pagode|forr[oó]/],
  ['Arabic & Turkish', /arabic|turkish|khaleeji|ra[iï]\b|mahraganat|anatolian/],
  ['South Asian', /bollywood|filmi|punjabi|bhangra|indian|desi|pakistani|qawwali|tamil|telugu/],
  ['Latin', /reggaet[oó]n|\blatin|urbano|bachata|salsa|cumbia|regional mexican|corridos|dembow|tango|flamenco/],
  ['Reggae', /reggae|dancehall|\bdub\b|\bska\b|roots/], ['Russian', /russian/], ['French', /\bfrench|chanson|vari[eé]t[eé]/],
  ['UK rap', /grime|uk drill|uk hip.?hop|british hip.?hop|road rap/],
  ['Hyperpop', /hyperpop|digicore|glitchcore|bubblegum bass|pc music|plugg|rage|cloud rap|emo rap/],
  ['Hip-hop', /hip.?hop|\brap\b|trap|drill|boom bap|gangsta/],
  ['R&B', /\br&b\b|\brnb\b|rhythm and blues|neo.?soul|\bsoul\b|funk\b/],
  ['Country', /country|americana|bluegrass|\bfolk\b|singer.songwriter/],
  ['Jazz & classical', /jazz|classical|orchestral|opera|baroque|romantic era|contemporary classical|modern classical|minimalism/],
  ['Electronic', /electronic|house|techno|\bedm\b|dubstep|drum and bass|\bdnb\b|trance|ambient|\bidm\b|electro|breakbeat|garage|dance|bass music|future bass|footwork|jungle|downtempo|trip hop/],
  ['Indie', /\bindie|shoegaze|dream pop|lo-?fi|bedroom pop|slowcore|post-rock|math rock|midwest emo|alternative\b/],
  ['Rock', /\brock\b|metal|punk|grunge|hardcore|\bemo\b|post-punk|new wave|garage rock|psychedelic/],
  ['Pop', /\bpop\b|synth-?pop|dance-?pop|electropop|teen pop|art pop/],
];
function genreFromTags(tags) {
  const score = {};
  for (const {name, count} of tags || []) {
    const t = String(name).toLowerCase(), w = Math.max(1, +count || 1);
    const rule = GENRE_RULES.findIndex(([, re]) => re.test(t));
    if (rule >= 0) score[rule] = (score[rule] || 0) + w;
  }
  const best = Object.entries(score).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  return best ? GENRE_RULES[best[0]][0] : null;
}
const norm = s => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
function pickArtist(name, list, exactOnly = false) {
  const want = norm(name), exact = (list || []).filter(a => norm(a.name) === want || (a.aliases || []).some(x => norm(x.name) === want));
  // a ten-name answer only counts exact names; a one-name answer may also take MusicBrainz's single perfect match
  const pool = exact.length ? exact : exactOnly ? [] : (list || []).filter(a => +a.score >= 100).slice(0, 1);
  // among exact matches, prefer the one MusicBrainz knows most about
  return pool.sort((a, b) => ((b.tags || []).length + (b.country ? 3 : 0) + +b.score / 50) - ((a.tags || []).length + (a.country ? 3 : 0) + +a.score / 50))[0] || null;
}
const mbCache = () => { try { localStorage.removeItem('rotation-mb-v1'); return JSON.parse(localStorage.getItem(MB_KEY) || '{}'); } catch { return {}; } };
const sleep = ms => new Promise(z => setTimeout(z, ms));
const mbQuote = name => `artist:"${String(name).replace(/["\\]/g, ' ').trim()}"`;
const keepTags = tags => (tags || []).filter(t => t && t.name).sort((a, b) => (+b.count || 0) - (+a.count || 0)).slice(0, 8)
  .map(t => [String(t.name).toLowerCase(), Math.max(1, +t.count || 1)]);
const tagGenre = x => x && x.t ? genreFromTags(x.t.map(([name, count]) => ({name, count}))) : null;
function mbEntry(hit) {
  const cc = hit.country || (hit.area && (hit.area['iso-3166-1-codes'] || [])[0]);
  return {t: keepTags(hit.tags), c: cc && /^[A-Z]{2}$/.test(cc) && !/^X[A-Z]$/.test(cc) ? cc : null, id: /^[\w-]{1,64}$/.test(hit.id || '') ? hit.id : null};
}
// one request, waiting longer each time MusicBrainz says slow down; null if it never answered (nothing is saved then)
async function mbGet(path, params) {
  for (let k = 0; k < 4; k++) {
    try {
      const r = await fetch(MB + path + '?' + new URLSearchParams({...params, fmt: 'json'}), {headers: {Accept: 'application/json'}});
      if (r.status === 503 || r.status === 429) { await sleep(1500 * 2 ** k); continue; }
      return r.ok ? await r.json() : null;
    } catch { await sleep(1500 * 2 ** k); }
  }
  return null;
}
async function mbLookup(artists, {max = MB_MAX, rg = MB_RG} = {}, onBatch) {
  const cache = mbCache(), save = () => { try { localStorage.setItem(MB_KEY, JSON.stringify(cache)); } catch { /* storage full or off */ } };
  const now = Date.now(), stale = x => !x || (x.miss && now - x.miss > MISS_DAYS * 864e5);
  const all = [...artists].filter(a => norm(a.name))
    .sort((a, b) => (b.latest.days || 0) - (a.latest.days || 0) || (b.latest.price || 0) - (a.latest.price || 0)).slice(0, max);
  const todo = all.filter(a => stale(cache[a.name]));
  const found = () => { const genres = {}, cc = {}; for (const a of all) { const x = cache[a.name], g = tagGenre(x); if (g) genres[a.name] = g; if (x?.c) cc[a.name] = x.c; } return {genres, countries: cc}; };
  let sinceShow = 0;
  const step = async n => { sinceShow += n; if (onBatch && sinceShow >= 150) { sinceShow = 0; save(); await onBatch(found()); } };   // show what's in so far
  const minsLeft = requests => Math.max(1, Math.ceil(requests * 1.4 / 60));

  // 1. ten names a request
  const single = [];
  for (let i = 0; i < todo.length; i += MB_BATCH) {
    const part = todo.slice(i, i + MB_BATCH);
    status(`Looking up genres and home countries on MusicBrainz: ${i + part.length} of ${todo.length} artists (about ${minsLeft((todo.length - i) / MB_BATCH)} min left)…`);
    const d = await mbGet('artist/', {query: part.map(a => mbQuote(a.name)).join(' OR '), limit: 100});
    const list = d && Array.isArray(d.artists) ? d.artists : null;
    const whole = list && list.length < 100 && !(+d.count > list.length);   // every match came back, so a missing name isn't there
    for (const a of part) {
      const hit = list && pickArtist(a.name, list, true);
      if (hit) cache[a.name] = mbEntry(hit);
      else if (whole) cache[a.name] = {miss: now};
      else single.push(a);   // the answer was cut off at 100 or never came: ask about this one on its own
    }
    await step(part.length);
    await sleep(1100);   // MusicBrainz allows one request a second
  }
  // 2. names that need asking one at a time
  for (const [j, a] of single.entries()) {
    status(`Looking up genres on MusicBrainz, one name at a time: ${j + 1} of ${single.length} (about ${minsLeft(single.length - j)} min left)…`);
    const d = await mbGet('artist/', {query: mbQuote(a.name), limit: 25});
    if (d && Array.isArray(d.artists)) { const hit = pickArtist(a.name, d.artists); cache[a.name] = hit ? mbEntry(hit) : {miss: now}; }
    if (j % 10 === 9) save();
    await step(1);
    await sleep(1100);
  }
  // 3. artists MusicBrainz knows but hasn't tagged: add up the tags on their albums, EPs and singles
  const bare = all.filter(a => { const x = cache[a.name]; return x && x.id && !x.rg && !tagGenre(x); }).slice(0, rg);
  for (const [j, a] of bare.entries()) {
    status(`Checking the releases of ${bare.length} artists MusicBrainz has no genre for: ${j + 1} of ${bare.length} (about ${minsLeft(bare.length - j)} min left)…`);
    const x = cache[a.name], d = await mbGet('release-group/', {query: `arid:${x.id}`, limit: 50});
    if (d && Array.isArray(d['release-groups'])) {
      const sum = {};
      for (const g of d['release-groups']) for (const t of g.tags || []) { const k = String(t.name).toLowerCase(); sum[k] = (sum[k] || 0) + Math.max(1, +t.count || 1); }
      for (const [k, n] of x.t || []) sum[k] = (sum[k] || 0) + n;
      x.t = keepTags(Object.entries(sum).map(([name, count]) => ({name, count}))); x.rg = 1;
    }
    if (j % 10 === 9) save();
    await step(1);
    await sleep(1100);
  }
  save();
  return {...found(), looked: todo.length, asked: all.length};
}
// artists nobody could tag take the genre of the artists you play them back to back with (3+ times, 40%+ of it)
function genresFromNeighbors(market) {
  const byT = Object.fromEntries(market.artists.map(a => [a.ticker, a])), guess = {};
  const tagged = a => a && a.genre && a.genre !== 'Untagged' ? a.genre : guess[a?.name];
  for (let pass = 0; pass < 2; pass++) {
    const votes = {};
    for (const e of market.edges || []) for (const [x, y] of [[e.a, e.b], [e.b, e.a]]) {
      const me = byT[x], g = tagged(byT[y]);
      if (!me || tagged(me) || !g) continue;
      (votes[me.name] = votes[me.name] || {})[g] = (votes[me.name][g] || 0) + e.weight;
    }
    for (const [name, v] of Object.entries(votes)) {
      const total = Object.values(v).reduce((s, n) => s + n, 0), [g, n] = Object.entries(v).sort((p, q) => q[1] - p[1])[0];
      if (total >= 3 && n / total >= 0.4) guess[name] = g;
    }
  }
  return guess;
}
// save what this market knows as the two tag files, to fix by hand and drop back in
let lastMarket = null;
function downloadTags() {
  if (!lastMarket) return;
  const q = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
  const list = [...lastMarket.artists].sort((a, b) => (b.latest.days || 0) - (a.latest.days || 0));
  const g = 'artist,genre\n' + list.map(a => `${q(a.name)},${q(a.genre && a.genre !== 'Untagged' ? a.genre : '')}`).join('\n') + '\n';
  const c = 'artist,country\n' + list.filter(a => a.country).map(a => `${q(a.name)},${a.country}`).join('\n') + '\n';
  for (const [name, text] of [['artists.csv', g], ['artist_countries.csv', c]]) {
    const url = URL.createObjectURL(new Blob([text], {type: 'text/csv'})), link = document.createElement('a');
    link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}
$('mb-dl').addEventListener('click', downloadTags);
// the lookup choice: off, your top 800, or everyone. Remembered in this browser (an old "on" from the checkbox becomes everyone).
const mbRadios = () => [...document.querySelectorAll('input[name="mb-mode"]')];
const mbMode = () => (mbRadios().find(r => r.checked) || {}).value || 'off';
try {
  const saved = localStorage.getItem('rotation-mb-mode') || (localStorage.getItem('rotation-mb-on') === '1' ? 'all' : '');
  if (saved) mbRadios().forEach(r => { r.checked = r.value === saved; });
} catch { /* storage off */ }
mbRadios().forEach(r => r.addEventListener('change', () => { try { localStorage.setItem('rotation-mb-mode', mbMode()); } catch { /* storage off */ } }));

// ---------- Sharing your listener type: only when the site has a share address and you press Send ----------
// What goes: a listener type (home genres, daily or binges, time of day, wide or loyal, skips) and five rounded
// numbers. No artist names, songs, dates, time zone or file contents. In return you see how you compare.
const SHARE_URL = (document.querySelector('meta[name="rotation-share"]') || {}).content || '';
const SHARE_BASE = /^https:\/\/[^/]+/.test(SHARE_URL) ? SHARE_URL.match(/^https:\/\/[^/]+/)[0] : '';
let shareBody = null;
if (SHARE_BASE) $('share-sec').hidden = false;
function hideShare() { shareBody = null; $('share-box').hidden = true; $('share-note').textContent = ''; $('share-compare').textContent = ''; }
const STYLE_WORDS = {daily: 'daily regular', binger: 'binger', mixed: 'a bit of both'};
const typeLabel = t => [t.home.length ? t.home.join(' and ') : 'all over the map', STYLE_WORDS[t.style], t.time, t.breadth,
  t.skips === 'skipper' ? 'quick to skip' : t.skips === 'finisher' ? 'plays songs through' : ''].filter(Boolean).join(' · ');
// your listener type and numbers, worked out on this page from your plays and market
function listenerType(market, plays) {
  const known = new Set(GENRE_RULES.map(r => r[0])), byName = new Map(market.artists.map(a => [a.name, a]));
  const mins = new Map(), perDay = new Map(), hours = [0, 0, 0, 0];
  let total = 0, skips = 0;
  for (const p of plays) {
    const m = (p.ms || 0) / 6e4, d = new Date(p.t);
    total += m; mins.set(p.artist, (mins.get(p.artist) || 0) + m); hours[Math.floor(d.getHours() / 6)] += m;
    if (p.skipped) skips++;
    if ((p.ms || 0) >= 30000) { let x = perDay.get(p.artist); if (!x) perDay.set(p.artist, x = new Map()); const k = d.toDateString(); x.set(k, (x.get(k) || 0) + 1); }
  }
  const ranked = [...mins].sort((x, y) => y[1] - x[1]), share = n => total ? ranked.slice(0, n).reduce((x, [, m]) => x + m, 0) / total : 0;
  // home genres: the one or two tagged genres with 15%+ of your tagged listening
  const g = {}; let tagged = 0;
  for (const [name, m] of mins) { const a = byName.get(name); if (a && known.has(a.genre)) { g[a.genre] = (g[a.genre] || 0) + m; tagged += m; } }
  const home = Object.entries(g).sort((x, y) => y[1] - x[1]).filter(([, m]) => tagged && m / tagged >= 0.15).slice(0, 2).map(([k]) => k);
  // daily or binges: plays per listening day for your top artists (5+ days), the middle value
  const ppd = ranked.slice(0, 30).map(([name]) => perDay.get(name)).filter(x => x && x.size >= 5)
    .map(x => [...x.values()].reduce((a, b) => a + b, 0) / x.size).sort((a, b) => a - b);
  const mid = ppd.length >= 5 ? ppd[Math.floor(ppd.length / 2)] : null;
  const style = mid == null ? 'mixed' : mid <= 2.5 ? 'daily' : mid >= 5.5 ? 'binger' : 'mixed';
  const h = hours.map(x => total ? x / total : 0);
  const time = h[0] >= 0.25 ? 'night owl' : h[1] >= 0.35 ? 'early bird' : h[3] >= h[2] ? 'evening' : 'daytime';
  const top10 = share(10), skipPct = plays.length ? Math.round(100 * skips / plays.length) : 0;
  const days = new Set(plays.map(p => new Date(p.t).toDateString())).size;
  return {
    type: {home, style, time, breadth: top10 < 0.25 ? 'explorer' : top10 > 0.5 ? 'loyal' : 'balanced', skips: skipPct >= 30 ? 'skipper' : skipPct <= 10 ? 'finisher' : 'average'},
    artists: Math.min(10000, Math.round(market.artists.length / 10) * 10),
    minutes_per_day: Math.min(1440, Math.round(total / Math.max(1, days) / 5) * 5),
    skip_pct: skipPct, top_artist_pct: Math.round(100 * share(1)), top_10_pct: Math.round(100 * top10),
  };
}
function offerShare(market, plays, source) {
  if (!SHARE_BASE || !plays.length) return;
  shareBody = {v: 2, source, ...listenerType(market, plays)};
  $('share-preview').textContent = `Your type: ${typeLabel(shareBody.type)}\n\nExactly what would be sent:\n${JSON.stringify(shareBody, null, 1)}`;
  $('share-compare').textContent = '';
  $('share-box').hidden = false; $('share-send').disabled = false; $('share-note').textContent = 'Nothing is sent unless you press the button.';
}
// the answer: what share of listeners you're above on each number
function compareLines(r, me) {
  const total = (r && r.total) || 0;
  if (!total) return ["You're the first to share. The next listener will see how they compare with you."];
  const b = r.beats || {}, lines = [];
  // with fewer than 10 before you, counts read better than percentages
  const who = share => total >= 10 ? `${share}% of listeners`
    : total === 1 ? 'the one listener before you'
    : Math.round(share * total / 100) >= total ? `all ${total} listeners before you` : `${Math.round(share * total / 100)} of the ${total} listeners before you`;
  const everyone = total === 1 ? 'the one listener before you' : total >= 10 ? 'most listeners' : `the ${total} listeners before you`;
  const line = (k, more, less, same) => {
    const x = b[k]; if (x == null) return;
    lines.push(x === 50 ? same.replace('{who}', everyone) : x > 50 ? more.replace('{who}', who(x)) : less.replace('{who}', who(100 - x)));
  };
  line('minutes_per_day', 'You listen more each day than {who}.', 'You listen less each day than {who}.', 'You listen about as much each day as {who}.');
  line('artists', 'You play more artists than {who}.', 'You play fewer artists than {who}.', 'You play about as many artists as {who}.');
  line('skip_pct', 'You skip more than {who}.', 'You skip less than {who}.', 'You skip about as much as {who}.');
  line('top_artist_pct', 'You lean on your top artist more than {who}.', 'You lean on your top artist less than {who}.', 'You lean on your top artist about as much as {who}.');
  const n = r.same_style, one = n === 1;
  if (n) lines.push(me.type.style === 'mixed' ? `${n} other listener${one ? '' : 's'} mix${one ? 'es' : ''} daily plays and binges too.`
    : `${n} other listener${one ? ' is a' : 's are'} ${me.type.style === 'daily' ? 'daily regular' : 'binger'}${one ? '' : 's'} too.`);
  if (me.type.home[0] && r.same_home) lines.push(`${r.same_home} other${r.same_home === 1 ? '' : 's'} share${r.same_home === 1 ? 's' : ''} your love of ${lowerGenre(me.type.home[0])}.`);
  return [`Compared with ${total === 1 ? 'the one listener' : `the ${total} listeners`} who shared before you:`, ...lines];
}
$('share-send').addEventListener('click', async () => {
  if (!shareBody) return;
  const btn = $('share-send'), sent = shareBody; btn.disabled = true; $('share-note').textContent = 'Sending…';
  try {
    const r = await fetch(SHARE_BASE + '/share', {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: JSON.stringify(sent), credentials: 'omit'});
    if (!r.ok) { $('share-note').textContent = r.status === 429 ? 'Too many shares from here for now. Try again in a minute.' : `The share didn't go through (${r.status}). Nothing else was sent.`; btn.disabled = false; return; }
    let answer = null; try { answer = await r.json(); } catch { /* no comparison came back */ }
    shareBody = null; $('share-note').textContent = 'Sent. Thank you, the random listener can now deal your type.';
    $('share-compare').textContent = compareLines(answer, sent).join('\n');
  } catch { $('share-note').textContent = "The share didn't go through. Nothing else was sent."; btn.disabled = false; }
});
// shared types for the random listener: fetched once per visit, only when the site has a share address
let typesPromise = null;
function realTypes() {
  if (!SHARE_BASE) return Promise.resolve(null);
  typesPromise = typesPromise || (async () => {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null, timer = ctl && setTimeout(() => ctl.abort(), 3000);
    try { const r = await fetch(SHARE_BASE + '/types', {credentials: 'omit', signal: ctl && ctl.signal}); return r.ok ? await r.json() : null; }
    catch { return null; } finally { if (timer) clearTimeout(timer); }
  })();
  return typesPromise;
}

// ---------- Last.fm ----------
const API = 'https://ws.audioscrobbler.com/2.0/';
async function lfm(params, tries = 5) {
  const url = API + '?' + new URLSearchParams({...params, format: 'json'});
  for (let k = 0; k < tries; k++) {
    let data;
    try { data = await (await fetch(url)).json(); } catch { data = {error: 'network'}; }
    if (!data.error) return data;
    if ([29, 8, 16, 'network'].includes(data.error)) { await new Promise(r => setTimeout(r, 1000 * 2 ** k)); continue; }
    throw new Error(data.message || `Last.fm error ${data.error}`);
  }
  throw new Error('Last.fm kept failing. Try again in a few minutes.');
}

const JUNK_TAGS = new Set(['seen live', 'favorites', 'favourites', 'favorite', 'all', 'love', 'beautiful', 'awesome', 'female vocalists', 'male vocalists', 'spotify', 'my favorites', 'under 2000 listeners']);
// after MusicBrainz: Last.fm's tags for artists still untagged, mapped onto the same genres
async function lfmFill(artists, key) {
  const todo = artists.filter(a => a.genre === 'Untagged').sort((a, b) => (b.latest.days || 0) - (a.latest.days || 0)).slice(0, 400), got = {};
  for (const [i, a] of todo.entries()) {
    status(`Asking Last.fm about artists still untagged: ${i + 1} of ${todo.length}…`);
    try {
      const d = await lfm({method: 'artist.gettoptags', artist: a.name, api_key: key, autocorrect: 1}, 2);
      const g = genreFromTags((d.toptags?.tag || []).slice(0, 10).map(t => ({name: t.name, count: +t.count || 1})));
      if (g) got[a.name] = g;
    } catch { /* leave it untagged */ }
    await new Promise(r => setTimeout(r, 220));
  }
  return got;
}
async function genresFor(artists, user, key) {
  const top = [...artists].sort((a, b) => (b.latest.market_share_90 || 0) - (a.latest.market_share_90 || 0)).slice(0, 40);
  const tagOf = {};
  for (const [i, a] of top.entries()) {
    status(`Looking up genres: ${i + 1} of ${top.length}…`);
    try {
      const d = await lfm({method: 'artist.gettoptags', artist: a.name, api_key: key, autocorrect: 1});
      const tag = (d.toptags?.tag || []).map(t => t.name.toLowerCase()).find(t => !JUNK_TAGS.has(t) && !/^\d{2,4}s?$/.test(t));
      if (tag) tagOf[a.name] = tag.replace(/\b\w/g, c => c.toUpperCase());
    } catch { /* leave it untagged */ }
    await new Promise(r => setTimeout(r, 220));
  }
  // keep the 7 biggest genres as indexes; the rest go in Other
  const count = {}; Object.values(tagOf).forEach(g => count[g] = (count[g] || 0) + 1);
  const keep = new Set(Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([g]) => g));
  return Object.fromEntries(Object.entries(tagOf).map(([a, g]) => [a, keep.has(g) ? g : 'Other']));
}

$('lfm-go').addEventListener('click', async () => {
  const user = $('lfm-user').value.trim(), key = $('lfm-key').value.trim();
  if (!user || !key) { status('Add your Last.fm username and API key first.'); return; }
  const btn = $('lfm-go'); btn.disabled = true;
  try {
    const scrobbles = [];
    let page = 1, pages = 1;
    while (page <= pages) {
      const d = await lfm({method: 'user.getrecenttracks', user, api_key: key, limit: 200, page});
      pages = +(d.recenttracks?.['@attr']?.totalPages || 1);
      let tracks = d.recenttracks?.track || [];
      if (!Array.isArray(tracks)) tracks = [tracks];
      for (const t of tracks) if (t.date && t['@attr']?.nowplaying !== 'true') scrobbles.push({uts: +t.date.uts, artist: t.artist?.['#text'], track: t.name});
      status(`Downloading scrobbles: page ${page} of ${pages}…`);
      page++;
      await new Promise(r => setTimeout(r, 220));   // stays under Last.fm's request limit
    }
    // if a Spotify export is loaded too, Last.fm only fills in after it, so nothing counts twice
    let plays = [...spotifyPlays, ...E.fromLastfm(scrobbles, spotifyPlays)];
    const label = spotifyPlays.length ? 'your Spotify export plus Last.fm' : `Last.fm user ${user}`;
    hideShare();
    let market = await show(plays, label, {}, true);
    if (market && $('lfm-tags').checked) {
      const genres = await genresFor(market.artists, user, key);
      market = await show(plays, label, genres, true) || market;
    }
    if (market) offerShare(market, plays, spotifyPlays.length ? 'both' : 'lastfm');
  } catch (e) { status(`Last.fm: ${e.message}`); }
  btn.disabled = false;
});

$('own-reset').addEventListener('click', () => {
  spotifyPlays = []; lastMarket = null; $('mb-dl').hidden = true; hideShare();
  window.Ticker.reload();
  $('own-reset').hidden = true;
  status(window.Ticker.siteMarket === false ? 'Back on the sample market.' : 'Back on the site market.');
});
}
