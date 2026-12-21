// "Try it with your own listening": reads a Spotify export or Last.fm scrobbles in the browser,
// builds the market with engine.js and hands it to the page. Nothing is uploaded or stored.
{
const $ = id => document.getElementById(id);
const status = t => { $('own-status').textContent = t; };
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
window.RotationSample = {build: buildSample};
readSample().catch(() => document.documentElement.classList.add('no-demo'));   // no sample on the site: hide its buttons

function loadScript(src) {
  return new Promise((ok, fail) => {
    if (window.JSZip) return ok();
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => fail(new Error('Could not load the ZIP reader'));
    document.head.append(s);
  });
}

const isHistoryName = n => /(Streaming_History_Audio|endsong)[^/]*\.json$/i.test(n);

async function readFiles(list) {
  const texts = [];
  for (const f of list) {
    if (/\.zip$/i.test(f.name) || f.type.includes('zip')) {
      status('Opening the ZIP…');
      await loadScript(JSZIP);
      const zip = await window.JSZip.loadAsync(await f.arrayBuffer());
      const entries = Object.values(zip.files).filter(e => !e.dir && isHistoryName(e.name));
      for (const [i, e] of entries.entries()) { status(`Reading ${i + 1} of ${entries.length} history files…`); texts.push(await e.async('string')); }
    } else if (/\.json$/i.test(f.name)) {
      texts.push(await f.text());
    }
  }
  const plays = [];
  for (const t of texts) {
    let list; try { list = JSON.parse(t); } catch { continue; }
    if (Array.isArray(list) && list.length && 'master_metadata_album_artist_name' in list[0]) plays.push(...E.fromSpotifyJson(list));
  }
  return plays;   // only time, artist, length and skip are kept; IP, username and device are never read
}

async function show(plays, label, genres = {}, viaLastfm = false, tickers = {}) {
  status(`Building your market from ${plays.length.toLocaleString()} plays…`);
  await new Promise(r => setTimeout(r, 30));
  const {market, files} = E.build(plays, {genres, tickers, countries, indexTickers: {'Untagged': 'MISC', 'Other': 'OTHR'}});
  if (!market.artists.length) { status('No music plays found in those files.'); return null; }
  window.Ticker.load(market, files, label);
  $('own-reset').hidden = false;
  setTimeout(() => { const d = document.getElementById('own-dlg'); if (d && d.open) d.close(); }, 1500);
  status(`Done: ${market.artists.length} artists from ${plays.length.toLocaleString()} plays. ` +
    (viaLastfm ? 'Only Last.fm was asked for anything; nothing else left your browser.' : 'Nothing left your browser.'));
  return market;
}

// ---------- Spotify files ----------
async function onFiles(list) {
  if (!list.length) return;
  try {
    const plays = await readFiles([...list]);
    if (!plays.length) { status('Those files had no listening history. Look for Streaming_History_Audio files in the ZIP.'); return; }
    spotifyPlays = plays;
    const market = await show(plays, 'your Spotify export');
    const key = $('lfm-key').value.trim();
    if (market && key && $('lfm-tags').checked) await show(plays, 'your Spotify export', await genresFor(market.artists, '', key), true);
    else if (market) status($('own-status').textContent + ' Add a Last.fm API key to sort artists into genre indexes.');
  } catch (e) { status(`Couldn't read those files: ${e.message}`); }
}
$('files').addEventListener('change', e => onFiles(e.target.files));
const drop = $('drop');
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => onFiles(e.dataTransfer.files));

// ---------- "Try the sample market" buttons ----------
async function loadDemo() {
  try {
    status('Building the sample market…');
    await new Promise(r => setTimeout(r, 30));
    const {market, files, label} = await buildSample();
    window.Ticker.load(market, files, label);
    $('own-reset').hidden = window.Ticker.siteMarket === false;   // nothing else to go back to
    status(`Done: ${market.artists.length} artists. The listening is made up.`);
    setTimeout(() => { const d = $('own-dlg'); if (d && d.open) d.close(); }, 1200);
  } catch (e) { status(`Couldn't load the sample: ${e.message}`); }
}
document.addEventListener('click', e => { if (e.target.closest('[data-demo]')) { const d = $('own-dlg'); if (d && !d.open && d.showModal) d.showModal(); loadDemo(); } });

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
    const market = await show(plays, label, {}, true);
    if (market && $('lfm-tags').checked) {
      const genres = await genresFor(market.artists, user, key);
      await show(plays, label, genres, true);
    }
  } catch (e) { status(`Last.fm: ${e.message}`); }
  btn.disabled = false;
});

$('own-reset').addEventListener('click', () => {
  spotifyPlays = [];
  window.Ticker.reload();
  $('own-reset').hidden = true;
  status(window.Ticker.siteMarket === false ? 'Back on the sample market.' : 'Back on the site market.');
});
}
