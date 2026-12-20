// "Try it with your own listening": reads a Spotify export or Last.fm scrobbles in the browser,
// builds the market with engine.js and hands it to the page. Nothing is uploaded or stored.
{
const $ = id => document.getElementById(id);
const status = t => { $('own-status').textContent = t; };
const E = window.TickerEngine;
const JSZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
let spotifyPlays = [];
let countries = {};   // known artists' home countries, for the world markets (from this site, not the internet)
// The global demo files may be left off the site; hide its buttons when they aren't there.
fetch('demo/global_artists.json', {method: 'HEAD'}).then(r => { if (!r.ok) document.documentElement.classList.add('no-demo'); }).catch(() => document.documentElement.classList.add('no-demo'));
fetch('data/countries.json').then(r => r.ok ? r.json() : {}).then(c => { countries = c; }).catch(() => {});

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

// ---------- the global demo: 99 artists from around the world, made-up listening ----------
async function loadDemo() {
  try {
    status('Loading the global demo…');
    const [demo, info] = await Promise.all([fetch('demo/global_plays.json').then(r => r.json()), fetch('demo/global_artists.json').then(r => r.json())]);
    // flat list: seconds since the previous play, artist index, seconds played, skipped
    const plays = [], P = demo.plays;
    for (let i = 0, t = 0; i < P.length; i += 4) {
      t += P[i];
      plays.push({t: t * 1000, artist: demo.artists[P[i + 1]], ms: P[i + 2] * 1000, skipped: P[i + 3] === 1, src: 'spotify'});
    }
    const genres = {}, tickers = {};
    for (const [a, v] of Object.entries(info)) { genres[a] = v.genre; tickers[a] = v.ticker; }
    await show(plays, 'global demo: 99 artists, made-up listening', genres, false, tickers);
  } catch (e) { status(`Couldn't load the demo: ${e.message}`); }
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
      for (const t of tracks) if (t.date && t['@attr']?.nowplaying !== 'true') scrobbles.push({uts: +t.date.uts, artist: t.artist?.['#text']});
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
  if (window.Ticker.siteMarket === false) { location.reload(); return; }   // nothing published to go back to
  window.Ticker.reload();
  $('own-reset').hidden = true;
  status('Back on the demo market.');
});
}
