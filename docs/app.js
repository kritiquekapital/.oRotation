// .oRotation front end: a trading-terminal layout over data/market.json and data/artists/<TICKER>.json
// (made by scripts/build.py), or over a visitor's own data handed in by own.js. No libraries.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = x => x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const num = (x, d = 1) => x == null ? '–' : Number(x).toFixed(d);
// prices: 2 decimals under 100, 1 under 1,000, then whole numbers with commas
const pz = x => x == null || !isFinite(x) ? '–' : x >= 1000 ? Math.round(x).toLocaleString('en-US') : Number(x).toFixed(x >= 100 ? 1 : 2);
const cls = x => x > 0 ? 'up' : x < 0 ? 'down' : '';
const fmtDay = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const COLORS = ['#4c7dff', '#22ab94', '#ff9f43', '#c86bdc', '#00b8d4', '#f7c948', '#ff6b81', '#7bd389', '#a0a6b5'];
const TIER = {listed: 'Listed', otc: 'Penny stock (OTC)', delisted: 'Delisted'};
const AXIS = 58;   // width of the price axis on the right
const store = {get: k => { try { return JSON.parse(localStorage.getItem('rot.' + k)); } catch { return null; } },
               set: (k, v) => { try { localStorage.setItem('rot.' + k, JSON.stringify(v)); } catch {} }};
const narrow = () => matchMedia('(max-width: 900px)').matches;

let M, cur = null, view = null, idxColor = {}, compare = false, newsMode = 'mine', newsShown = 30;
let wlKind = 'all', wlSort = store.get('wlSort') || 'default', wlFilter = '', wlQuietOpen = false, wlPassOpen = false;
const cache = {};

// ---------- themes: Trader is the plain terminal with market words; every other theme uses music words and its own look ----------
const SKINS = ['trader', 'club', 'metal', 'y2k', 'sea', 'galaxy', 'arcade', 'radio', 'terminal', 'gold', 'casino', 'seasons'];
const OLD_SKINS = {vinyl: 'seasons', print: 'seasons', cassette: 'seasons', booth: 'club', darkroom: 'metal', rain: 'casino'};   // themes that were merged or retired
const savedSkin = OLD_SKINS[store.get('skin')] || store.get('skin');
// Trader used to be a separate mode. On the first visit after the change, someone who was on Trader stays on it, and someone on Music keeps their theme.
let skin;
if (store.get('themes') !== '2') {
  skin = store.get('mode') === 'music' && SKINS.includes(savedSkin) ? savedSkin : store.get('mode') === 'music' ? 'seasons' : 'trader';
  store.set('skin', skin); store.set('themes', '2');
} else skin = SKINS.includes(savedSkin) ? savedSkin : 'trader';
let mode = skin === 'trader' ? 'trader' : 'music';
// Seasons theme: the four Kritique Kapital colors. Starts on the season it is now; the season button switches it.
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
const SEASON_NAMES = {winter: 'Winter', spring: 'Spring', summer: 'Summer', autumn: 'Autumn'};
let season = SEASONS.includes(store.get('season')) ? store.get('season')
  : ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][new Date().getMonth()];
const MUSIC = () => mode === 'music';
const w = (trader, music) => MUSIC() ? music : trader;
const TIER_M = {listed: 'In rotation', otc: 'Deep cut', delisted: 'Out of rotation'};
const tierName = t => (MUSIC() ? TIER_M : TIER)[t] || t;
const nameOf = a => !a ? '' : MUSIC() ? (a.kind === 'index' ? a.genre : a.name) : (a.kind === 'index' ? '$' + a.ticker : a.ticker);
// the artist you play most right now, among some tickers (all artists if none given)
const topOf = list => (list || M.artists).map(t => typeof t === 'string' ? M.byTicker[t] : t)
  .filter(a => a && a.latest.tier !== 'delisted' && a.latest.price > 0).sort((a, b) => b.latest.price - a.latest.price)[0];
// Each genre's look in Music mode: a color, plus a pattern and type style set in style.css by key.
const LOOKS = [
  ['postpunk', /post-?punk|punk|goth|new wave|shoegaze/i, '#ececec'],
  ['folk', /folk|americana|country|singer/i, '#9cc276'],
  ['indie', /indie|alt/i, '#ff8466'],
  ['soul', /soul|r&b|rnb|funk/i, '#f2ae4f'],
  ['electronic', /electro|house|techno|edm|dance|ambient/i, '#3fe0ff'],
  ['asiapop', /k-?pop|j-?pop|mandopop|c-?pop/i, '#b99cff'],
  ['hiphop', /hip.?hop|rap|trap|grime|drill/i, '#ffd23f'],
  ['latin', /latin|reggaeton|salsa|brazil|samba|bossa/i, '#ff7f3f'],
  ['afro', /afro|reggae|dancehall|amapiano/i, '#3ccf8e'],
  ['jazz', /jazz|classical|blues/i, '#d9b45a'],
  ['rock', /rock|metal|grunge/i, '#ff5055'],
  ['hyperpop', /hyperpop|pc music|digicore|bubblegum bass/i, '#c8ff3d'],
  ['pop', /pop/i, '#ff6fb5'],
];
// World markets: one color per regional exchange, and a tile map of countries (column, row)
const REGION_COLORS = {NYC: '#5b8def', SAO: '#ff9f43', LDN: '#e85d75', PAR: '#a78bfa', STO: '#7dd3fc', MOS: '#d9534f', LOS: '#2ec27e', DXB: '#f7c948',
  SEL: '#ff6fb5', TYO: '#f472b6', HKG: '#ef4444', SGP: '#14b8a6', BOM: '#ff7f3f', SYD: '#3fd0e0'};
const TILES = ('CA 2 0,US 2 1,MX 2 2,CU 3 2,JM 3 3,DO 4 3,PR 5 3,BB 6 3,CO 4 4,VE 5 4,TT 6 4,PE 4 5,BR 5 5,CL 4 6,AR 5 6,' +
  'IS 8 0,DK 10 0,NO 11 0,SE 12 0,FI 13 0,RU 14 0,BY 15 0,KZ 16 1,MN 18 1,IE 8 1,GB 9 1,BE 10 1,NL 11 1,DE 12 1,PL 13 1,UA 14 1,' +
  'PT 8 2,ES 9 2,FR 10 2,IT 11 2,CH 12 2,AT 13 2,TR 14 2,CN 17 2,KR 18 2,JP 19 2,' +
  'MA 9 3,DZ 10 3,TN 11 3,EG 12 3,IL 13 3,LB 14 3,IR 15 3,PK 16 3,IN 17 3,HK 18 3,TW 19 3,' +
  'SN 8 4,GH 9 4,NG 10 4,CM 11 4,ET 12 4,SA 13 4,AE 14 4,LK 16 4,BD 17 4,TH 18 4,PH 19 4,' +
  'CI 9 5,CD 10 5,UG 11 5,KE 12 5,MY 17 5,VN 18 5,ID 19 5,AO 10 6,ZA 11 6,TZ 12 6,SG 17 6,AU 18 6,NZ 19 7')
  .split(',').map(t => { const [c, x, y] = t.split(' '); return {c, x: +x, y: +y}; });
const regionNames = (() => { try { return new Intl.DisplayNames(['en'], {type: 'region'}); } catch { return null; } })();
const isRegion = a => !!a && a.kind === 'index' && a.region === true;
const isEtf = a => !!a && a.kind === 'index' && !!a.etf;
const countryName = c => (regionNames && regionNames.of(c)) || c;
const flag = c => /^[A-Z]{2}$/.test(c || '') ? String.fromCodePoint(...[...c].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 65)) : '';
const SPARE = ['#7fd1c7', '#9ad0ff', '#ffc2a8', '#c7e57a', '#f7a8ff', '#ffe08a', '#a8b4ff'];
const lookOf = genre => { const L = LOOKS.find(([, re]) => re.test(genre || '')); return L ? {key: L[0], color: L[2]} : {key: '', color: null}; };
function setColors() {   // trader: a plain palette; music: each genre's own color, never two the same
  idxColor = {};
  const used = new Set();
  let spare = 0;
  M.indexes.forEach((x, i) => {
    x.look = lookOf(x.genre).key;
    if (!MUSIC() || x.ticker === 'MKT') { idxColor[x.ticker] = COLORS[i % COLORS.length]; return; }
    let c = lookOf(x.genre).color;
    if (!c || used.has(c)) c = SPARE[spare++ % SPARE.length];
    used.add(c); idxColor[x.ticker] = c;
  });
  (M.regions || []).forEach((x, i) => { idxColor[x.ticker] = REGION_COLORS[x.ticker] || SPARE[i % SPARE.length]; });
  (M.etfs || []).forEach((x, i) => { idxColor[x.ticker] = SPARE[(i + 3) % SPARE.length]; });
}
const inkOn = color => {   // dark or white text, whichever reads better on a color
  const s = String(color).trim(); let r, g, b;
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) { let h = hex[1]; if (h.length === 3) h = h.replace(/./g, ch => ch + ch); [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
  else { const m = s.match(/[\d.]+/g); if (!m) return '#fff'; [r, g, b] = m.map(Number); }
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? '#1b130b' : '#fff';
};
const initials = s => (s.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('') || '?').toUpperCase();

const probe = document.createElement('i');
probe.style.display = 'none';
document.body.append(probe);
const cssColor = v => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };

// The site's market: data/market.json when the real build is published, else the built-in sample
// (sample.json.gz, built in the browser by own.js), else an empty page that points to "Use my data".
function loadSiteMarket() {
  return fetch('data/market.json')
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => { window.Ticker.siteMarket = true; $('own-reset').textContent = 'Back to the main market'; start(d, null, SITE); })
    .catch(async () => {
      window.Ticker.siteMarket = false;
      $('own-reset').textContent = 'Back to the sample market';
      try {
        if (!window.RotationSample) await new Promise(r => window.addEventListener('load', r, {once: true}));
        const {market, files, label} = await window.RotationSample.build();
        document.documentElement.classList.remove('no-market');
        start(market, files, label);
      } catch (e) { console.error(e); emptyMarket(); }
    });
}

// No market and no sample on the site: say so and point to "Use my data".
function emptyMarket() {
  document.documentElement.classList.add('no-market');
  $('own-reset').textContent = 'Clear my data';
  $('name').textContent = 'Market opens soon';
  $('asof').innerHTML = 'No listening data is published yet. <button class="link" id="empty-own">Load your own Spotify or Last.fm history</button> to see your market. It stays in your browser.';
  $('foot').textContent = '';
  $('empty-own').addEventListener('click', () => $('own-dlg').showModal());
}

const SITE = 'real Spotify listening';   // the label of the published market (docs/data)
function start(data, files, label, who) {
  M = data;
  drawWho(who || null, label);
  for (const k of Object.keys(cache)) delete cache[k];
  for (const k of Object.keys(packs)) delete packs[k];
  if (files) Object.assign(cache, files);
  idxColor = {}; cur = null; newsMode = 'mine';
  M.byTicker = {};
  M.artists.forEach(a => { a.kind = 'artist'; M.byTicker[a.ticker] = a; });
  M.indexes.forEach(x => { x.kind = 'index'; M.byTicker[x.ticker] = x; });
  M.regions = M.regions || [];
  M.regions.forEach(x => { x.kind = 'index'; x.region = true; if (!M.byTicker[x.ticker]) M.byTicker[x.ticker] = x; });
  M.etfs = M.etfs || [];
  M.etfs.forEach(x => { x.kind = 'index'; if (!M.byTicker[x.ticker]) M.byTicker[x.ticker] = x; });
  setColors();
  $('asof').textContent = `Data through ${fmtDay(M.as_of)} · ${label || 'sample data: real artists, made-up listening'}`;
  $('ticker-list').innerHTML = [...M.indexes, ...M.etfs, ...M.regions, ...M.artists].map(a => `<option value="${esc(a.ticker)} · ${esc(a.name)}">`).join('');
  $('foot').textContent = `${M.artists.length} artists · ${M.indexes.length - 1} genre indexes · ${M.edges.length} connections`;
  setRange(182, false);
  drawEconomy();
  drawWatchlist();
  drawMovers();
  drawTape();
  drawNowPlaying();
  if (!$('rpane-cal').hidden) drawCalendar();
  netDrawn = false;
  if (!$('pane-net').hidden) requestAnimationFrame(drawNetwork);
  if (!$('pane-world').hidden) requestAnimationFrame(drawWorld);
  $('hm').innerHTML = '';
  if (!$('pane-heat').hidden) requestAnimationFrame(() => drawHeatmap());
  const fromHash = M.byTicker[location.hash.slice(1).toUpperCase()];
  stopReplay(false);
  restoreCharts((fromHash || M.indexes[0]).ticker, fromHash && fromHash.ticker);
}
// the random listener's profile, as a card on the board (hidden for real data and the plain sample)
// On a phone there's always a strip here with Random listener and Use my data, since the top bar has no room for them.
let lastWho = null, whoHidden = false, lastLabel = '';
function drawWho(who, label) {
  const el = $('who'), has = !!(who && who.traits && who.traits.length);
  if (who !== undefined) { if (who !== lastWho) whoHidden = false; lastWho = who; }
  if (label !== undefined) lastLabel = label || '';
  el.classList.toggle('intro', !has);
  const site = lastLabel === SITE, sample = !site && (/random|sample/i.test(lastLabel) || !lastLabel);
  $('who-kick').textContent = has ? 'Random listener' : site ? 'Live market' : sample ? 'Sample market' : 'Your listening';
  $('who-sub').textContent = has ? '' : site ? 'Real listening, one artist per ticker. Deal a random listener, or load your own Spotify or Last.fm history.'
    : sample ? 'Real artists, made-up listening. Deal a random listener, or load your own Spotify or Last.fm history.' : 'Loaded in this browser only.';
  $('who-traits').innerHTML = has ? lastWho.traits.map(t => `<li><i aria-hidden="true">${esc(t.icon)}</i><span><small>${esc(t.label)}</small>${esc(t.text)}</span></li>`).join('') : '';
  el.hidden = whoHidden || (!has && !narrow());
}
$('who-x').addEventListener('click', () => { whoHidden = true; $('who').hidden = true; });
$('who-own').addEventListener('click', () => $('own-dlg').showModal());
window.Ticker = {load: (market, files, label, who) => { document.documentElement.classList.remove('no-market'); start(market, files, label, who); }, reload: () => loadSiteMarket()};
loadSiteMarket();

// ---------- opening a ticker ----------
async function openTicker(ticker) {
  const a = M.byTicker[ticker];
  if (!a) return;
  stopReplay(false);
  const p = P();
  cur = await loadTicker(ticker);
  p.data = cur; p.hint = false;
  p.overlays = p.overlays.filter(o => o.meta.ticker !== ticker);
  const {series, bench} = cur;
  try { history.replaceState(null, '', '#' + ticker.toLowerCase()); } catch (e) {}
  const L = a.latest, isIdx = a.kind === 'index';
  const weight = a.index_weight == null ? '' : ' · ' + (a.index_weight * 100).toFixed(0) + '%';
  $('sym').innerHTML = isEtf(a) ? `$${esc(a.ticker)} · ETF` : isRegion(a) ? w(`$${esc(a.ticker)} · exchange`, `$${esc(a.ticker)} · region`) : isIdx ? w(`$${esc(a.ticker)} · index`, `$${esc(a.ticker)} · genre`)
    : `${esc(a.ticker)}<button data-t="${esc(a.index)}" title="${w('Open its genre index', 'Open their genre')}">${w('$' + esc(a.index), esc(a.genre))}${weight}</button>`;
  $('name').textContent = a.name;
  const lead = isIdx ? topOf(a.members) : null;   // a genre's record is its most played artist
  const gIdx = isIdx ? a : M.byTicker[a.index];
  root.dataset.genre = MUSIC() && gIdx && gIdx.ticker !== 'MKT' ? gIdx.look || 'other' : '';
  root.style.setProperty('--gc', (!isIdx && a.color) || (gIdx && gIdx.ticker !== 'MKT' && idxColor[gIdx.ticker]) || 'var(--accent)');
  fillDisc($('disc'), lead || a);
  const heat = isIdx ? L.level : L.price, r30 = L.return_30;
  const spin = !(heat > 0) ? 0 : r30 == null ? 6 : r30 >= 0 ? Math.max(1.4, 6 / (1 + Math.min(r30, 3))) : Math.min(20, 6 * (1 - r30 * 2));
  $('disc').style.setProperty('--spin', (spin || 6).toFixed(2) + 's');
  $('disc').classList.toggle('stopped', !spin);
  document.querySelector('.quote').dataset.gname = MUSIC() && gIdx && gIdx.ticker !== 'MKT' ? (gIdx.genre || gIdx.name || '') : '';   // the genre's name, drawn faint behind the header
  const home = !isIdx && a.country ? ` · <span class="flag" aria-hidden="true">${flag(a.country)}</span>${esc(countryName(a.country))}` +
    (a.region && M.byTicker[a.region] ? ` <button class="link" data-t="${esc(a.region)}">${esc(M.byTicker[a.region].city || a.region)}</button>` : '') : '';
  const where = isRegion(a) ? ` · ${a.countries.map(c => `<span class="flag" aria-hidden="true">${flag(c)}</span>`).join('')} ${a.countries.length} ${a.countries.length === 1 ? 'country' : 'countries'}` : '';
  const track = (isEtf(a) && L.tracking_30 != null ? ` · ${(L.tracking_30 * 100).toFixed(1)}% of ${w('volume', 'your listening')} (30D)` : '') +
    (L.status === 'listed' && L.listed_on ? ` · listed ${esc(fmtDay(L.listed_on))}` : '') +
    (L.status === 'delisted' ? `<span class="badge delisted">${w('Delisted', 'Dropped off')} ${esc(fmtDay(L.delisted_on))}</span>` : '');
  $('meta').innerHTML = isIdx ? w(`${L.members} active of ${a.members.length} members`, `${L.members} of ${a.members.length} artists playing`) + where + track + (lead ? ` · ${w('top holding', 'most played')} <button class="link" data-t="${esc(lead.ticker)}">${esc(lead.name)}</button>` : '')
    : `${esc(a.genre)}${home} · ${w('trading since', 'in your rotation since')} ${esc(fmtDay(a.first_day))}<span class="badge ${esc(L.tier)}">${esc(tierName(L.tier))}</span>${L.fiery ? `<span class="badge">${w('Fiery run', 'On fire')}</span>` : ''}`;
  $('price').innerHTML = esc(pz(heat)) + (MUSIC() ? `<span class="unit">heat</span>` : '');
  $('chg').textContent = `${pct(L.return_30)} 30D`;
  $('chg').className = 'chg ' + cls(L.return_30);
  $('cmp').hidden = !bench;
  if (bench) $('cmp').textContent = w(`Compare $${bench.ticker}`, `Compare with ${bench.genre}`);
  $('cmp').setAttribute('aria-pressed', compare && bench ? 'true' : 'false');
  const last365 = series.slice(-365).map(r => r[1]);
  const kv = rows => rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('');
  const common = [
    [w('30-day VWAP', '30-day average'), pz(L.vwap_30)],
    [w('52-week high', 'Peak this year'), pz(Math.max(...last365))],
    [w('52-week low', 'Low this year'), pz(Math.min(...last365))],
  ];
  const leadBtn = lead ? `<button class="link" data-t="${esc(lead.ticker)}">${esc(MUSIC() ? lead.name : lead.ticker)}</button><small>${pz(lead.latest.price)}</small>` : '–';
  const etfRows = isEtf(a) ? [[w('Tracking (30D)', 'Your listening in it (30D)'), L.tracking_30 == null ? '–' : (L.tracking_30 * 100).toFixed(1) + '%'],
    ...(L.share_90 != null ? [[w('Listing share (90D)', 'Share of your last 90 days'), (L.share_90 * 100).toFixed(1) + '%']] : []),
    [w('Biggest holding', 'Biggest holding'), a.members.length ? `<button class="link" data-t="${esc(a.members[0])}">${esc(nameOf(M.byTicker[a.members[0]]))}</button><small>${(a.weights[0] * 100).toFixed(1)}%</small>` : '–']] : [];
  $('stats').innerHTML = kv(isIdx ? [...common, ...etfRows, [w('Top holding (by price)', 'Most played'), leadBtn], [w('Members', 'Artists'), a.members.length]] : [
    ...common,
    [w('Return (90D)', '90-day change'), `<span class="${cls(L.return_90)}">${pct(L.return_90)}</span>`],
    [w('Volatility (90D, weekly)', 'Mood swings (week to week)'), num(L.volatility_90, 2)],
    [w('Market share (90D)', 'Share of your listening (90D)'), L.market_share_90 == null ? '–' : (L.market_share_90 * 100).toFixed(1) + '%'],
    [w('Short interest (skips)', 'Skip rate (30D)'), L.short_interest_30 == null ? '–' : (L.short_interest_30 * 100).toFixed(0) + '%'],
    ...(L.days_365 != null ? [[w('Days heard (1Y)', 'Days you played them (1Y)'), L.days_365], [w('Songs played (1Y)', 'Different songs (1Y)'), L.songs_365]] : []),
    [w(`Alpha vs $${a.index} (30D)`, `vs ${a.genre} (30D)`), `<span class="${cls(L.alpha_30)}">${pct(L.alpha_30)}</span>`],
    ...(cache[ticker] && cache[ticker].top_tracks ? [[w('Top holdings (songs)', 'Top songs'), cache[ticker].top_tracks.slice(0, 3).map(([t, n]) => `${esc(t)} <small>${n}</small>`).join('<br>')]] : []),
  ]);
  drawMembers();
  newsShown = 30;
  drawNews();
  markSelected();
  $('q').value = '';
  if (netDrawn) document.querySelectorAll('#net circle').forEach(c => c.classList.toggle('sel', c.dataset.t === ticker));
  if (narrow()) closeDrawers();
  drawNowPlaying();
  if (!$('pane-world').hidden) drawWorld();
  markHeatmap();
  drawChips(); markPanes(); saveCharts();
  redraw();
}

function drawMembers() {
  const a = cur.meta;
  if (a.kind !== 'index') { $('members').innerHTML = ''; return; }
  const rows = a.members.map(t => M.byTicker[t]);
  const total = rows.reduce((s, m) => s + (m.latest.market_share_90 || 0), 0) || 1;
  const wt = a.weights ? Object.fromEntries(a.members.map((t, i) => [t, a.weights[i]])) : null;   // ETFs carry their own weights
  $('members').innerHTML = `<h3>${a.weights ? 'Holdings' + (a.holdings_listed > a.members.length ? ` <small>${a.members.length} of ${a.holdings_listed} artists are in your market</small>` : '') : w('Holdings', isRegion(a) ? 'Artists here' : 'Artists in this genre')}</h3><table><thead><tr><th>${w('Ticker', 'Tag')}</th><th>Artist</th><th>${w('Weight', 'Share')}</th><th>30D</th></tr></thead><tbody>` +
    rows.map(m => {
      const share = wt ? wt[m.ticker] : (m.latest.market_share_90 || 0) / total;
      return `<tr><td><button data-t="${esc(m.ticker)}">${esc(m.ticker)}</button></td><td>${esc(m.name)}</td>` +
        `<td>${(share * 100).toFixed(1)}%<span class="bar" style="width:${(share * 100).toFixed(1)}%;background:${idxColor[m.index] || ''}"></span></td>` +
        `<td class="${cls(m.latest.return_30)}">${pct(m.latest.return_30)}</td></tr>`;
    }).join('') + '</tbody></table>';
}

// ---------- top strip, watchlist, movers ----------
function drawEconomy() {
  const e = M.economy, sum = rows => rows.reduce((s, r) => s + r[1], 0);
  const now = sum(e.slice(-90)), before = sum(e.slice(-180, -90)), chg = before ? now / before - 1 : null;
  const count = t => M.artists.filter(a => a.latest.tier === t).length;
  const mkt = M.indexes[0];
  $('economy').innerHTML = `<span>${w('$MKT', 'All music')}<b>${num(mkt.latest.level, 1)}</b> <span class="${cls(mkt.latest.return_30)}">${pct(mkt.latest.return_30)}</span></span>` +
    `<span>${w('Economy 90D', 'Listening 90D')}<b>${Math.round(now / 60).toLocaleString()} h</b> <span class="${cls(chg)}">${pct(chg)}</span></span>` +
    `<span>${w('Listed', 'In rotation')}<b>${count('listed')}</b></span><span>${w('OTC', 'Deep cuts')}<b>${count('otc')}</b></span><span>${w('Delisted', 'Out of rotation')}<b>${count('delisted')}</b></span>`;
}

function wlRows() {
  const f = wlFilter.toLowerCase();
  const match = a => !f || a.ticker.toLowerCase().includes(f) || a.name.toLowerCase().includes(f) || (a.genre || '').toLowerCase().includes(f);
  const price = a => a.kind === 'index' ? a.latest.level : a.latest.price;
  const sorters = {ticker: (a, b) => a.ticker.localeCompare(b.ticker), price: (a, b) => (price(b) || 0) - (price(a) || 0),
                   chg: (a, b) => (b.latest.return_30 ?? -9) - (a.latest.return_30 ?? -9),
                   default: (a, b) => (b.latest.market_share_90 || 0) - (a.latest.market_share_90 || 0)};
  const idx = wlKind === 'all' || wlKind === 'index' ? M.indexes.filter(match) : [];
  const etf = wlKind === 'all' || wlKind === 'index' ? M.etfs.filter(match) : [];
  const reg = wlKind === 'all' || wlKind === 'world' ? M.regions.filter(match) : [];
  const art = wlKind === 'all' || wlKind === 'artist' ? M.artists.filter(match).sort(sorters[wlSort] || sorters.default) : [];
  if (wlSort !== 'default') { idx.sort(sorters[wlSort]); reg.sort(sorters[wlSort]); etf.sort(sorters[wlSort]); }
  return {idx, etf, reg, art};
}
function drawWatchlist() {
  const {idx, etf, reg, art} = wlRows();
  const row = a => {
    const p = a.kind === 'index' ? a.latest.level : a.latest.price, color = a.kind === 'index' ? idxColor[a.ticker] : idxColor[a.index];
    const reg = isRegion(a);
    const main = MUSIC() ? (reg ? a.city : a.kind === 'index' ? a.genre : a.name) : (a.kind === 'index' ? '$' : '') + a.ticker;
    const sub = MUSIC() ? (reg ? a.genre : a.kind === 'index' ? '' : a.ticker) : reg ? a.city : a.kind === 'index' ? a.genre : a.name;
    return `<li role="option" tabindex="-1" data-t="${esc(a.ticker)}" aria-selected="false"><span class="t">${a.image ? `<img class="av" src="${esc(a.image)}" alt="" loading="lazy" style="border-color:${color || 'transparent'}">` : `<i class="dot" style="background:${color || 'var(--mute)'}"></i>`}${esc(main)}<small>${esc(sub)}</small></span>` +
      `<span class="n">${a.kind === 'index' ? num(p, p >= 100 ? 1 : 2) : pz(p)}</span><span class="n ${cls(a.latest.return_30)}">${pct(a.latest.return_30)}</span></li>`;
  };
  // anything at zero right now (not played lately) drops into one folded "Quiet" group at the bottom,
  // so the list doesn't fill with empties; a filter search opens it
  // artists heard on fewer than 5 days drop into their own folded "Passing through" group too
  const quiet = [], passing = [];
  const lvl = a => a.kind === 'index' ? a.latest.level : a.latest.pace != null ? a.latest.pace : a.latest.heat != null ? a.latest.heat : a.latest.price;   // pace: minutes a day lately
  const loud = list => list.filter(a => {
    if (a.kind !== 'index' && a.latest.days != null && a.latest.days < 5) { passing.push(a); return false; }
    if (a.latest.status === 'delisted') { quiet.push(a); return false; }   // an ETF that fell under its bar
    return (lvl(a) || 0) >= 0.05 || (quiet.push(a), false);
  });
  const I = loud(idx), E = loud(etf), Rg = loud(reg), Ar = loud(art), open = wlQuietOpen || !!wlFilter, popen = wlPassOpen || !!wlFilter;
  $('wl').innerHTML = ((I.length ? `<li class="sec" aria-hidden="true">${w('Indexes', 'Genres')}</li>` + I.map(row).join('') : '') +
    (E.length ? `<li class="sec" aria-hidden="true">ETFs</li>` + E.map(row).join('') : '') +
    (Rg.length ? `<li class="sec" aria-hidden="true">${w('World exchanges', 'Around the world')}</li>` + Rg.map(row).join('') : '') +
    (Ar.length ? `<li class="sec" aria-hidden="true">${w('Artists', 'Artists')} · ${Ar.length}</li>` + Ar.map(row).join('') : '') +
    (quiet.length ? `<li class="sec quiet-sec"><button class="quiet-tog" aria-expanded="${open}">${open ? '▾' : '▸'} ${w('Not trading now', 'Quiet lately')} · ${quiet.length}</button></li>` + (open ? quiet.map(row).join('') : '') : '') +
    (passing.length ? `<li class="sec quiet-sec"><button class="quiet-tog" data-pass aria-expanded="${popen}">${popen ? '▾' : '▸'} ${w('Thinly traded', 'Passing through')} · ${passing.length}</button></li>` + (popen ? passing.map(row).join('') : '') : '')) ||
    '<li class="sec">No matches</li>';
  markSelected();
}
function markSelected() {
  if (!cur) return;
  document.querySelectorAll('#wl li[data-t]').forEach(li => {
    const on = li.dataset.t === cur.meta.ticker;
    li.setAttribute('aria-selected', on); li.tabIndex = on ? 0 : -1;
    if (on && !narrow()) li.scrollIntoView({block: 'nearest'});
  });
}

function drawMovers() {
  const A = M.artists.filter(a => a.latest.tier !== 'delisted'), asOf = Date.parse(M.as_of);
  const item = (a, right) => `<li><button data-t="${esc(a.ticker)}"><span>${MUSIC() ? `<b>${esc(a.name)}</b>` : `<b>${esc(a.ticker)}</b> ${esc(a.name)}`}</span><span>${right}</span></button></li>`;
  const list = (title, rows) => `<h3>${title}</h3><ul>${rows.length ? rows.join('') : '<li class="none">None right now</li>'}</ul>`;
  const ranked = A.filter(a => a.latest.return_30 != null && a.latest.tier === 'listed').sort((a, b) => b.latest.return_30 - a.latest.return_30);
  const ret = a => `<span class="${cls(a.latest.return_30)}">${pct(a.latest.return_30)}</span>`;
  $('movers').innerHTML =
    list(w('Top gainers, 30 days', 'Heating up, 30 days'), ranked.slice(0, 5).map(a => item(a, ret(a)))) +
    list(w('Top losers, 30 days', 'Cooling off, 30 days'), ranked.slice(-3).reverse().filter(a => a.latest.return_30 < 0).map(a => item(a, ret(a)))) +
    list(w('Fiery runs', 'On fire'), A.filter(a => a.latest.fiery).map(a => item(a, w('Fiery', 'Hot')))) +
    list(w('New listings', 'New in your rotation'), M.artists.filter(a => (asOf - Date.parse(a.first_day)) / 864e5 <= 90).map(a => item(a, 'New'))) +
    list(w('Penny stocks', 'Deep cuts'), M.artists.filter(a => a.latest.tier === 'otc').map(a => item(a, w('OTC', 'Deep cut')))) +
    list(w('Delisted', 'Out of rotation'), M.artists.filter(a => a.latest.tier === 'delisted').map(a => item(a, w('Delisted', 'Out'))));
}

// ---------- ticker tape: an ESPN-style crawl along the bottom of the page ----------
// Same segments, in the same order, as the listening ticker on kritiquekapital.com's music section.
// Two copies of the run sit side by side so the loop is seamless; hover or focus pauses it.
function drawTape() {
  const el = $('tape'), trk = $('tape-track');
  if (!M) { el.hidden = true; return; }
  const A = M.artists.filter(a => a.latest && a.latest.tier !== 'delisted');
  const ranked = A.filter(a => a.latest.tier === 'listed' && a.latest.return_30 != null).sort((a, b) => b.latest.return_30 - a.latest.return_30);
  const num = pz;   // same price format as the rest of the page
  const mv = r => {
    if (r == null || !isFinite(r)) return '<i class="tp-mv">–</i>';
    const p = Math.abs(r * 100), up = r > 0.0005, dn = r < -0.0005;
    return `<i class="tp-mv ${up ? 'up' : dn ? 'down' : ''}">${up ? '▲' : dn ? '▼' : '•'} ${p >= 10 ? p.toFixed(0) : p.toFixed(1)}%</i>`;
  };
  const q = (a, v) => `<button class="tp-it" data-t="${esc(a.ticker)}" title="${esc(a.name)}"><b>${esc(MUSIC() ? a.name : a.ticker)}</b><span>${v}</span>${mv(a.latest.return_30)}</button>`;
  const seg = (head, items) => items.length ? `<span class="tp-seg"><span class="tp-head">${head}</span>${items.join('')}</span>` : '';
  const most = [...A].sort((a, b) => (b.latest.market_share_90 || 0) - (a.latest.market_share_90 || 0)).slice(0, 10);
  const html =
    seg(w('Market', 'Genres'), M.indexes.slice(0, 9).map(x => q(x, num(x.latest && x.latest.level)))) +
    seg(w('Most active', 'Most played'), most.map(a => q(a, num(a.latest.price)))) +
    seg(w('Gainers · 30d', 'Heating up'), ranked.slice(0, 5).map(a => q(a, num(a.latest.price)))) +
    seg(w('Losers · 30d', 'Cooling off'), ranked.slice(-3).reverse().filter(a => a.latest.return_30 < 0).map(a => q(a, num(a.latest.price)))) +
    seg(w('Fiery runs', 'On fire'), A.filter(a => a.latest.fiery).slice(0, 6).map(a => q(a, num(a.latest.price)))) +
    seg('Headlines', (M.news || []).slice(0, 6).map(n => `<button class="tp-it tp-news" data-t="${esc(n.ticker)}">${esc(n.text)}</button>`));
  if (!html) { el.hidden = true; return; }
  trk.innerHTML = `<span class="tp-run">${html}</span><span class="tp-run" aria-hidden="true">${html}</span>`;
  trk.querySelectorAll('.tp-run[aria-hidden="true"] button').forEach(b => { b.tabIndex = -1; });
  $('tape-asof').textContent = M.as_of ? new Date(M.as_of + 'T12:00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric'}) : '';
  el.hidden = false;
  requestAnimationFrame(() => {
    const wd = trk.firstElementChild ? trk.firstElementChild.scrollWidth : 0;
    if (wd) el.style.setProperty('--tape-dur', `${Math.max(20, Math.round(wd / 70))}s`);
  });
}

// ---------- news ----------
function drawNews() {
  const a = cur.meta;
  const mine = a.kind === 'artist' ? new Set([a.ticker]) : a.ticker === 'MKT' ? null : new Set([a.ticker, ...a.members]);
  const items = newsMode === 'all' || !mine ? M.news : M.news.filter(n => mine.has(n.ticker));
  $('news-mine').textContent = a.kind === 'artist' ? w(a.ticker, a.name) : a.ticker === 'MKT' ? w('This ticker', 'This one') : w(`$${a.ticker} + members`, `${a.genre} + artists`);
  $('news-mine').disabled = !mine;
  $('news-mine').classList.toggle('on', newsMode === 'mine' && !!mine);
  $('news-all').classList.toggle('on', newsMode === 'all' || !mine);
  $('news').innerHTML = items.slice(0, newsShown).map(n => `<li><time datetime="${esc(n.day)}">${esc(fmtDay(n.day))}</time>` +
    `<span><button data-t="${esc(n.ticker)}">${esc(nameOf(M.byTicker[n.ticker]) || n.ticker)}</button>${esc(MUSIC() ? musicNews(n) : n.text)}</span></li>`).join('') ||
    '<li><span></span><span class="meta">No news yet</span></li>';
  $('news-more').hidden = items.length <= newsShown;
}

// The same news, told as music news. Falls back to the original line if it doesn't recognise one.
function musicNews(n) {
  const a = M.byTicker[n.ticker], nm = a ? (a.kind === 'index' ? a.genre : a.name) : n.ticker, t = n.text, m = re => t.match(re);
  let x;
  switch (n.kind) {
    case 'ipo': return `Joins your rotation${/penny/.test(t) ? ' as a deep cut' : ''}`;
    case 'uplist': return 'Breaks into your regular rotation';
    case 'downlist': return 'Slips back to a deep cut';
    case 'delist': return 'Falls out of rotation after 90 days without a play';
    case 'relist': return (x = m(/after (\d+) days/)) ? `Back in rotation after ${x[1]} days away` : 'Back in rotation';
    case 'fiery': return 'On fire: 5 straight days at three times their usual listening';
    case 'move': return (x = m(/(up|down) (\d+%)/)) ? `${x[1] === 'up' ? 'Heats up' : 'Cools off'} ${x[2]} this week` : t;
    case 'short': return (x = m(/(\d+%)/)) ? `You're skipping ${x[1]} of their tracks` : t;
    case 'ath': return (x = m(/of ([\d,.]+)/)) ? `New peak: ${x[1]}` : 'New peak';
    case 'release': return t.replace(/^Earnings day: /, 'Drop day: ');
    case 'reaction': return (x = m(/(up|down) (\d+%) two weeks after (.+)$/)) ? `${x[1] === 'up' ? 'Up' : 'Down'} ${x[2]} two weeks after ${x[3]}` : t;
    case 'index':
      if ((x = m(/(rallies|falls) (\d+%)/))) return `${x[1] === 'rallies' ? 'Heats up' : 'Cools off'} ${x[2]} this week`;
      if ((x = m(/record at ([\d.]+)/))) return `New peak for ${nm} at ${x[1]}`;
      return t;
    case 'economy': return t.replace(/^Record month for the economy/, 'Your biggest month yet');
    default: return t;
  }
}

// ---------- view window (zoom) ----------
function setRange(days, draw = true) {
  const replaying = typeof rp !== 'undefined' && !!rp;   // picking a range mid-replay replays that range instead
  if (replaying) stopReplay(false);
  view = days ? {d0: addDays(M.as_of, -days + 1), d1: M.as_of} : null;
  document.querySelectorAll('.ranges button[data-d]').forEach(b => b.classList.toggle('on', +b.dataset.d === days));
  if (draw) redraw();
  if (replaying) startReplay();
}
function setView(d0, d1) {
  if (rp) stopReplay(false);
  view = {d0, d1};
  document.querySelectorAll('.ranges button[data-d]').forEach(b => b.classList.remove('on'));
  redraw();
}
const windowIdx = () => windowOf(cur.series);   // the selected chart's window (shared dates)
let frame = 0, hoverAt = null;
function redraw(hover) {
  if (!cur) return;
  hoverAt = hover;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => { if (!rp) shownPanes().forEach(p => drawChart(p, hoverAt)); drawBrush(); drawPeriod(); });
}

function drawPeriod() {
  const [i0, i1] = windowIdx(), S = cur.series.slice(i0, i1 + 1);
  const first = S[0][1], last = S[S.length - 1][1];
  let hi = S[0], lo = S[0];
  S.forEach(r => { if (r[1] > hi[1]) hi = r; if (r[1] < lo[1]) lo = r; });
  const plays = S.reduce((s, r) => s + r[2], 0), mins = S.reduce((s, r) => s + (r[4] || 0), 0);
  const change = first >= 3 ? last / first - 1 : null;
  const rows = [
    ['Change', `<span class="${cls(change)}">${pct(change)}</span>`],
    [w('High', 'Peak'), `${pz(hi[1])}<small>${esc(fmtDay(hi[0]))}</small>`],
    ['Low', `${pz(lo[1])}<small>${esc(fmtDay(lo[0]))}</small>`],
    ['Plays', plays.toLocaleString()],
    ['Hours', (mins / 60).toFixed(1)],
  ];
  if (cur.bench) {
    const b0 = cur.benchAt[S[0][0]], b1 = cur.benchAt[S[S.length - 1][0]];
    const bchg = b0 && b1 ? b1 / b0 - 1 : null, alpha = change == null || bchg == null ? null : change - bchg;
    rows.push([w(`Alpha vs $${cur.bench.ticker}`, `vs ${cur.bench.genre}`), `<span class="${cls(alpha)}">${pct(alpha)}</span>`]);
  }
  $('period-title').textContent = `In view · ${fmtDay(S[0][0])} to ${fmtDay(S[S.length - 1][0])}`;
  $('period').innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('');
}

// ---------- main chart: one to four charts in a grid, each with overlays ----------
// All charts share the time range. The watchlist and search load into the selected chart (outlined when there are several).
const OV_COLORS = ['#ffb020', '#36c5f0', '#e86bff', '#7bd389', '#ff6b81', '#c7a4ff', '#f7e26b', '#5ee0c8'];
const MAX_CHARTS = 4;
const panes = [0, 1, 2, 3].map(k => ({k, el: document.querySelector(`.pane[data-pane="${k}"]`), cv: $(k ? 'chart' + (k + 1) : 'chart'), tip: $(k ? 'tip' + (k + 1) : 'tip'),
  chips: $('chips-' + k), data: null, overlays: [], fx: [], events: [], runs: [], fired: new Set(), hint: false}));
let active = 0, nCharts = 1, split = false, restoring = false;   // split: more than one chart showing
const P = () => panes[active];
const nShown = () => narrow() ? 1 : nCharts;   // phones show one chart (overlays still work); the rest wait for a wider screen
const shownPanes = () => panes.slice(0, nShown());
const saveCharts = () => { const kept = panes.slice(0, nCharts); store.set('charts', {n: nCharts, split: nCharts > 1, t: kept.map(p => p.data ? p.data.meta.ticker : null), ov: kept.map(p => p.overlays.map(o => o.meta.ticker))}); };

// The published market keeps artists in M.packs gzipped bundles; an artist's pack is the sum of its ticker's
// character codes (same rule as scripts/build.py). Each pack is fetched once.
const packs = {};
function loadPack(ticker) {
  const k = [...ticker].reduce((n, c) => n + c.charCodeAt(0), 0) % M.packs;
  return packs[k] = packs[k] || (async () => {
    const r = await fetch(`data/packs/${String(k).padStart(2, '0')}.json.gz`);
    if (!r.ok) throw new Error(`pack ${k}: ${r.status}`);
    let bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    return JSON.parse(new TextDecoder().decode(bytes));
  })();
}
async function loadTicker(ticker) {
  const a = M.byTicker[ticker];
  if (!a) return null;
  let series = a.series, fiery = [], releases = [], songs = [], songDay = {};
  if (a.kind === 'artist') {
    if (!cache[ticker]) cache[ticker] = M.packs ? (await loadPack(ticker))[ticker] : await fetch(`data/artists/${encodeURIComponent(ticker)}.json`).then(r => r.json());
    if (!cache[ticker]) return null;
    ({series, fiery_days: fiery, releases} = cache[ticker]);
    songs = cache[ticker].songs || []; songDay = cache[ticker].song_day || {};
  }
  const bench = a.kind === 'artist' ? M.byTicker[a.index] : null;
  return {meta: a, series, songs, songDay, fiery: new Set(fiery || []), releases: Object.fromEntries((releases || []).map(x => [x.day, x])),
          at: Object.fromEntries(series.map((r, i) => [r[0], i])), ms: series.map(r => Date.parse(r[0] + 'T12:00:00Z')),
          bench, benchAt: bench ? Object.fromEntries(bench.series.map(r => [r[0], r[1]])) : {}};
}
// the song behind a move: over a stretch of days, the day-top song that carried the most minutes
function songOf(d, from, to) {
  if (!d || !d.songs || !d.songs.length) return '';
  const tally = new Map();
  for (let i = Math.max(0, from); i <= Math.min(d.series.length - 1, to); i++) {
    const k = d.songDay[d.series[i][0]]; if (k == null) continue;
    tally.set(k, (tally.get(k) || 0) + (d.series[i][4] || 0.01));
  }
  let best = null, bm = 0; tally.forEach((m, k) => { if (m > bm) { bm = m; best = k; } });
  return best == null ? '' : d.songs[best] || '';
}
// the line color for a ticker in the current mode and theme
function lineColorOf(d, up) {
  if (!MUSIC()) return cssColor(up ? '--up' : '--down');
  return cssColor('--accent');   // each theme draws its line in its own color
}

function markPanes() {
  const n = nShown();
  if (active >= n && !restoring) { active = 0; if (panes[0].data) cur = panes[0].data; }
  split = n > 1;
  $('chart-box').classList.toggle('split', split);
  $('chart-box').dataset.n = n;
  panes.forEach(p => { p.el.hidden = p.k >= n; p.el.classList.toggle('on', split && p.k === active); });
  $('split').disabled = nCharts >= MAX_CHARTS;
  $('split').textContent = nCharts >= MAX_CHARTS ? '◫ 4 charts' : '◫ Add chart';
  $('split').title = nCharts >= MAX_CHARTS ? 'Four charts is the most. Close one with its ✕ to add another.' : 'Add a chart next to the ones showing (up to four)';
  $('m-charts').value = String(nCharts);
}
function selectPane(k) {
  if (k === active || !panes[k].data) return;
  active = k; cur = P().data; markPanes();
  openTicker(cur.meta.ticker);
}
function addChart() {   // a new chart, a copy of the selected one, selected so the next pick lands there
  if (nCharts >= MAX_CHARTS || !P().data) return;
  stopReplay(false);
  const src = P(), p = panes[nCharts];
  p.data = src.data; p.overlays = src.overlays.map(o => ({...o})); p.hint = true; p.fx = [];
  nCharts++; active = p.k;
  cur = P().data; markPanes(); saveCharts();
  openTicker(cur.meta.ticker);
}
function closeChart(k) {   // the charts after it move up a place
  if (nCharts <= 1) return;
  stopReplay(false);
  for (let i = k; i < nCharts - 1; i++) { const a = panes[i], b = panes[i + 1]; a.data = b.data; a.overlays = b.overlays; a.hint = b.hint; a.fx = []; }
  const last = panes[nCharts - 1]; last.data = null; last.overlays = []; last.hint = false; last.fx = [];
  nCharts--; if (active >= nCharts || active === k) active = Math.max(0, Math.min(k, nCharts - 1));
  cur = P().data; markPanes(); drawChips(); saveCharts();
  if (cur) openTicker(cur.meta.ticker);
}
function setCharts(n) {   // the menu's chart count
  n = Math.max(1, Math.min(MAX_CHARTS, n));
  while (nCharts < n && P().data) addChart();
  while (nCharts > n) closeChart(nCharts - 1);
}
const setSplit = on => setCharts(on ? Math.max(2, nCharts) : 1);
function drawChips() {
  panes.forEach(p => {
    p.chips.innerHTML = p.overlays.map((o, j) => `<span class="ovc" style="--c:${ovCol(o, j)}"><i></i>${esc(nameOf(o.meta))}<button data-ov-x="${esc(o.meta.ticker)}" data-pane="${p.k}" aria-label="Remove ${esc(nameOf(o.meta))} from the chart">✕</button></span>`).join('');
  });
}
async function addOverlay(ticker, k = active) {
  const p = panes[k];
  if (!p.data || !M.byTicker[ticker] || ticker === p.data.meta.ticker || p.overlays.some(o => o.meta.ticker === ticker) || p.overlays.length >= 6) return false;
  const d = await loadTicker(ticker);
  if (!d) return false;
  const used = new Set(p.overlays.map(o => o.color));
  p.overlays.push({meta: d.meta, data: d, color: OV_COLORS.find(c => !used.has(c)) || OV_COLORS[p.overlays.length % OV_COLORS.length]});
  drawChips(); saveCharts(); redraw();
  return true;
}
function removeOverlay(ticker, k) {
  panes[k].overlays = panes[k].overlays.filter(o => o.meta.ticker !== ticker);
  drawChips(); saveCharts(); redraw();
}
// after a new market loads: put back the charts you had (how many, their tickers, overlays) where they still exist
async function restoreCharts(first, fromHash) {
  const saved = store.get('charts') || {};
  const ok = t => t && M.byTicker[t];
  if (ok((saved.t || [])[0]) && (!fromHash || saved.t.includes(fromHash))) first = saved.t[0];
  panes.forEach(p => { p.data = null; p.overlays = []; p.fx = []; p.hint = false; });
  const more = (saved.t || []).slice(1, saved.n || (saved.split ? 2 : 1)).filter(ok).slice(0, MAX_CHARTS - 1);
  nCharts = 1 + more.length; active = 0; markPanes();
  await openTicker(first);
  restoring = true;
  for (let k = 1; k < nCharts; k++) {
    active = k; markPanes();
    await openTicker(more[k - 1]);
    const orig = saved.t.indexOf(more[k - 1]);
    for (const t of (saved.ov || [])[orig] || []) if (ok(t)) await addOverlay(t, k);
  }
  restoring = false;
  if (nCharts > 1) { active = 0; cur = panes[0].data; markPanes(); await openTicker(first); }
  for (const t of (saved.ov || [])[0] || []) if (ok(t)) await addOverlay(t, 0);
}

let drag = null;
function geom(p) {
  const cv = p.cv, box = cv.getBoundingClientRect();
  const W = box.width, H = box.height, top = p.overlays.length ? 50 : 28, volH = Math.max(30, H * 0.16), dateH = 20;
  return {cv, box, W, H, top, volH, dateH, plotH: H - top - volH - dateH - 6, plotW: W - AXIS};
}
function windowOf(S) {
  const n = S.length;
  if (!view) return [0, n - 1];
  let i0 = S.findIndex(r => r[0] >= view.d0); if (i0 < 0) i0 = n - 2;
  let i1 = n - 1; while (i1 > 0 && S[i1][0] > view.d1) i1--;
  if (i1 - i0 < 1) { i0 = Math.max(0, Math.min(i0, n - 2)); i1 = i0 + 1; }
  return [i0, i1];
}

// ---------- each theme's own look for the price line and its fill ----------
const SEASON_COL = {winter: '#8fd6ff', spring: '#8edfc0', summer: '#efc488', autumn: '#ffb89d'};
// overlay colors that suit the theme: in Seasons, the other three seasons first; in Y2K, colors that read on pink
const THEME_OV = {
  y2k: ['#8fd8ff', '#b48bff', '#ffe08f', '#7dffcf', '#ffffff', '#ff9a6b'],
  radio: ['#fff1cf', '#5ed3c3', '#ff5a3d', '#9fb7ff', '#c7e57a', '#e3a6ff'],
  club: ['#2df5c4', '#3bd6ff', '#ffb02e', '#a98bff', '#ffe45c', '#ffffff'],
  metal: ['#d9d4d2', '#8f99a6', '#ff5a5a', '#c9a96b', '#7fd1ff', '#a3ff8a'],
  galaxy: ['#7fe3ff', '#ff8fd0', '#ffe9a8', '#8dffb0', '#ffffff', '#ffb36b'],
  arcade: ['#3df0ff', '#ff3df0', '#3dff6e', '#ff7a1a', '#ffffff', '#a07cff'],
  sea: ['#c58bff', '#ffd27a', '#5ff5d2', '#ff7a8a', '#ffffff', '#7f9cff'],
  casino: ['#f7f1e1', '#5fb3ff', '#ff6f8a', '#c9a7ff', '#7dffb0', '#ffb36b'],
  terminal: ['#ffd25a', '#5fd7ff', '#ff5f4a', '#d7a8ff', '#ffffff', '#ff9a3c'],
  gold: ['#d9d9d9', '#4fd18b', '#c9a7ff', '#7fc8ff', '#ff8a7a', '#ffffff'],
};
function ovCol(o, j) {
  if (MUSIC() && skin === 'seasons') { const c = SEASONS.filter(x => x !== season).map(x => SEASON_COL[x])[j]; if (c) return c; }
  if (MUSIC() && THEME_OV[skin]) return THEME_OV[skin][j % THEME_OV[skin].length];
  return o.color;
}
// the Seasons cursor blinks like [kk]_
let blinkOn = true;
setInterval(() => { if (MUSIC() && ['seasons', 'arcade', 'terminal'].includes(skin) && !rp && !drag && cur) { blinkOn = !blinkOn; redraw(hoverAt); } else blinkOn = true; }, 600);
const tiles = {};
function tile(key, w, h, paint) {   // a small picture repeated as a fill pattern, made once
  if (!tiles[key]) { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); tiles[key] = c; }
  return tiles[key];
}
// a four-point sparkle and a little heart (Y2K)
function sparkle(g, x, y, r, fill, edge) {
  g.save(); g.beginPath();
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, rr = k % 2 ? r * 0.28 : r; g.lineTo(x + Math.cos(a - Math.PI / 2) * rr, y + Math.sin(a - Math.PI / 2) * rr); }
  g.closePath(); g.fillStyle = fill; g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = 1.2; g.stroke(); } g.restore();
}
function heart(g, x, y, r, fill) {
  g.save(); g.translate(x, y); g.beginPath();
  g.moveTo(0, r * 0.9); g.bezierCurveTo(-r * 1.4, -r * 0.1, -r * 0.6, -r * 1.2, 0, -r * 0.45); g.bezierCurveTo(r * 0.6, -r * 1.2, r * 1.4, -r * 0.1, 0, r * 0.9);
  g.closePath(); g.fillStyle = fill; g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.stroke(); g.fill(); g.restore();
}
function paintPrice(g, pts, X) {
  if (!pts.length) return;
  const {top, base, color} = X, last = pts[pts.length - 1];
  const trace = () => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); };
  const area = () => { trace(); g.lineTo(last[0], base); g.lineTo(pts[0][0], base); g.closePath(); };
  const fade = (col, a) => { const gr = g.createLinearGradient(0, top, 0, base); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = a; g.fillStyle = gr; area(); g.fill(); g.globalAlpha = 1; };
  const patternFill = (canvas, a) => { g.save(); area(); g.clip(); g.globalAlpha = a; g.fillStyle = g.createPattern(canvas, 'repeat'); g.fillRect(0, top, X.plotW, base - top); g.restore(); };
  const stroke = (col, w, a = 1, blur = 0, dx = 0, dy = 0) => {
    g.save(); g.translate(dx, dy); g.strokeStyle = col; g.lineWidth = w; g.globalAlpha = a;
    if (blur) { g.shadowColor = col; g.shadowBlur = blur; }
    trace(); g.stroke(); g.restore();
  };
  g.lineJoin = 'round'; g.lineCap = 'round';
  const look = X.music ? skin : 'trader';
  let headDone = false;
  if (look === 'radio') {   // a hi-fi receiver: warm amber glow under a glowing tube-filament line, the red tuning needle standing at the tip
    const amb = g.createLinearGradient(0, top, 0, base); amb.addColorStop(0, 'rgba(255,176,0,.34)'); amb.addColorStop(0.5, 'rgba(255,120,20,.12)'); amb.addColorStop(1, 'rgba(60,20,0,0)');
    g.fillStyle = amb; area(); g.fill();
    stroke('rgba(255,140,0,.22)', 9, 1, 0);
    stroke(color, 2.4, 1, 14);
    stroke('rgba(255,248,225,.85)', 0.8);
    g.save(); g.shadowColor = 'rgba(255,60,30,.9)'; g.shadowBlur = 10; g.fillStyle = '#ff3b1f';
    g.fillRect(Math.round(last[0]) - 1, top, 2, base - top);
    g.fillStyle = '#ffd9a0'; g.beginPath(); g.arc(last[0], last[1], 3.4, 0, 7); g.fill(); g.restore();
    headDone = true;
  } else if (look === 'seasons') {   // Kritique Kapital: one clean line in the season's color, ending in the blinking [kk]_ cursor
    fade(color, 0.2);
    stroke(color, 2.2, 1, 6);
    g.fillStyle = color; g.beginPath(); g.arc(last[0], last[1], 3, 0, 7); g.fill();
    if (blinkOn || rp) g.fillRect(last[0] + 6, last[1] + 2, 11, 3);
    headDone = true;
  } else if (look === 'club') {   // lights down: UV haze under the line, light shafts, and the line as a laser with a flare at its tip
    const uv = cssColor('--uv') || '#8a5cff';
    const haze = g.createLinearGradient(0, top, 0, base); haze.addColorStop(0, uv); haze.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.32; g.fillStyle = haze; area(); g.fill(); g.globalAlpha = 1;
    stroke(color, 10, 0.1);
    stroke(color, 4, 0.35, 18);
    stroke(color, 1.8, 1, 10);
    stroke('#ffffff', 0.8, 0.9);
    stroke(cssColor('--up'), 1, 0.45, 0, 0, 3);   // a thin mint echo under the pink laser
    const fl = g.createRadialGradient(last[0], last[1], 0, last[0], last[1], 16); fl.addColorStop(0, '#ffffff'); fl.addColorStop(0.3, color); fl.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fl; g.beginPath(); g.arc(last[0], last[1], 16, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(last[0] - 20, last[1]); g.lineTo(last[0] + 20, last[1]); g.moveTo(last[0], last[1] - 12); g.lineTo(last[0], last[1] + 12); g.stroke();
    headDone = true;
  } else if (look === 'metal') {   // hellfire: the ground under the line burns, embers drift in it, and the line is molten metal
    const fire = g.createLinearGradient(0, top, 0, base);
    fire.addColorStop(0, 'rgba(120,0,0,0)'); fire.addColorStop(0.5, 'rgba(200,18,10,.26)'); fire.addColorStop(1, 'rgba(255,110,10,.6)');
    g.fillStyle = fire; area(); g.fill();
    stroke('#000000', 6, 0.85);
    const molten = g.createLinearGradient(0, top, 0, base);
    molten.addColorStop(0, '#ffe08a'); molten.addColorStop(0.45, '#ff7a1a'); molten.addColorStop(1, '#d0101a');
    g.save(); g.shadowColor = '#ff4a1a'; g.shadowBlur = 14; g.strokeStyle = molten; g.lineWidth = 2.6; trace(); g.stroke(); g.restore();
    const ember = g.createRadialGradient(last[0], last[1], 0, last[0], last[1], 11); ember.addColorStop(0, '#fff3c4'); ember.addColorStop(0.35, '#ff8a1f'); ember.addColorStop(1, 'rgba(255,40,0,0)');
    g.fillStyle = ember; g.beginPath(); g.arc(last[0], last[1], 11, 0, 7); g.fill();
    headDone = true;
  } else if (look === 'y2k') {   // flip-phone glam: a hot pink chrome line on black, glitter under it, rhinestones on the peaks, a heart for a head
    const gr = g.createLinearGradient(0, 0, X.plotW, 0);   // pinned to the chart, so colors stay put while replay draws in
    ['#ff2d95', '#ff8fd0', '#b48bff', '#8fd8ff'].forEach((c, i) => gr.addColorStop(i / 3, c));
    g.globalAlpha = 0.2; g.fillStyle = gr; area(); g.fill(); g.globalAlpha = 1;
    const fadeOut = g.createLinearGradient(0, top, 0, base); fadeOut.addColorStop(0, 'rgba(0,0,0,0)'); fadeOut.addColorStop(1, X.bg);
    g.fillStyle = fadeOut; g.globalAlpha = 0.55; area(); g.fill(); g.globalAlpha = 1;
    stroke('rgba(0,0,0,.65)', 6.5);
    g.save(); g.shadowColor = '#ff2d95'; g.shadowBlur = 12; g.strokeStyle = gr; g.lineWidth = 3.2; trace(); g.stroke(); g.restore();
    stroke('rgba(255,255,255,.6)', 1, 1, 0, 0, -1);
    const peaks = pts.map((pt, i) => ({pt, i})).filter(({i}) => i > 2 && i < pts.length - 3 && pts[i][1] <= Math.min(...pts.slice(i - 3, i + 4).map(q => q[1])))
      .sort((a, b) => a.pt[1] - b.pt[1]).slice(0, 6);
    peaks.forEach(({pt}) => { g.save(); g.shadowColor = '#ff8fd0'; g.shadowBlur = 8; sparkle(g, pt[0], pt[1] - 11, 6, '#ffffff', '#ff8fd0'); g.restore(); });
    heart(g, last[0], last[1], 7, '#ff2d95');
    headDone = true;
  } else if (look === 'galaxy') {   // a comet: soft violet-teal nebula under a glowing tail, a bright star at the tip
    const neb = g.createLinearGradient(0, top, 0, base); neb.addColorStop(0, 'rgba(169,139,255,.32)'); neb.addColorStop(0.6, 'rgba(79,216,255,.12)'); neb.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = neb; area(); g.fill();
    stroke(color, 7, 0.12, 0);
    stroke(color, 3, 0.55, 16);
    stroke('#ffffff', 1.2, 0.95);
    const st = g.createRadialGradient(last[0], last[1], 0, last[0], last[1], 14); st.addColorStop(0, '#ffffff'); st.addColorStop(0.3, color); st.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = st; g.beginPath(); g.arc(last[0], last[1], 14, 0, 7); g.fill();
    sparkle(g, last[0], last[1], 9, '#ffffff');
    headDone = true;
  } else if (look === 'arcade') {   // 8-bit: the line snapped to chunky pixel columns over a dithered fill, a little pixel ship at the tip
    const px = 8, h = base - top, cols = [], cellY = {};
    pts.forEach(([x, y]) => { const c = Math.floor(x / px); cellY[c] = Math.min(cellY[c] ?? Infinity, y); });   // each 8px column keeps its highest point, so spikes survive
    const c0 = Math.floor(pts[0][0] / px), c1 = Math.floor(last[0] / px);
    let prev = null;
    for (let c = c0; c <= c1; c++) {
      let y = cellY[c];
      if (y == null) { let n = c + 1; while (n <= c1 && cellY[n] == null) n++; y = prev == null ? cellY[n] : cellY[n] == null ? prev : prev + (cellY[n] - prev) / (n - c + 1); }
      prev = y; cols.push([c * px, c * px + px, Math.min(base - px, Math.round(y / px) * px)]);
    }
    // the fill: an 8-bit dither under each column, dense pink right under the line thinning to violet and blue as it sinks
    const H = Math.max(8, Math.round(h)), strip = tile('dither-' + H, 8, H, (t, w, hh) => {
      const B = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
      for (let yy = 0; yy < hh; yy += 2) for (let xx = 0; xx < w; xx += 2) {
        const r = yy / hh, d = Math.max(0, 0.62 - r * 1.25);
        if (d * 16 <= B[(yy / 2) % 4][(xx / 2) % 4]) continue;
        t.fillStyle = r < 0.12 ? '#ff3df0' : r < 0.3 ? '#a07cff' : '#3d6bff'; t.fillRect(xx, yy, 2, 2);
      }
    });
    g.save(); g.imageSmoothingEnabled = false; g.globalAlpha = 0.42;
    cols.forEach(([q0, q1, cy]) => { const hh = Math.round(base - cy); if (hh > 0) g.drawImage(strip, 0, 0, q1 - q0, hh, q0, cy, q1 - q0, hh); });
    g.restore();
    g.save(); g.lineJoin = 'miter'; g.lineCap = 'butt';
    const step = () => { g.beginPath(); cols.forEach(([q0, q1, cy], i) => { if (!i) g.moveTo(q0, cy); else g.lineTo(q0, cy); g.lineTo(q1, cy); }); };
    g.strokeStyle = '#000000'; g.lineWidth = 5; step(); g.stroke();
    g.strokeStyle = color; g.lineWidth = 2; step(); g.stroke();
    g.restore();
    // the player: a little pixel ship riding the tip of the line, its flame flickering
    const SHIP = ['XX.......', 'XWX......', 'XWWXXXX..', 'XWWWCCWXX', 'XWWXXXX..', 'XWX......', 'XX.......'], cell = 3;
    const tipY = cols.length ? cols[cols.length - 1][2] : last[1], sx = Math.round(last[0]) - 24, sy = Math.round(tipY) - 22;
    SHIP.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '.') return; g.fillStyle = ch === 'X' ? '#000000' : ch === 'C' ? '#3df0ff' : color; g.fillRect(sx + c * cell, sy + r * cell, cell, cell); }));
    if (blinkOn || rp) { g.fillStyle = '#ff7a1a'; g.fillRect(sx - 6, sy + 6, 6, 3); g.fillRect(sx - 3, sy + 9, 3, 3); g.fillRect(sx - 3, sy + 3, 3, 3); g.fillStyle = '#ffd400'; g.fillRect(sx - 3, sy + 6, 3, 3); }
    headDone = true;
  } else if (look === 'sea') {   // the deep: a glowing jellyfish-blue line over water that darkens as it sinks
    const deep = g.createLinearGradient(0, top, 0, base); deep.addColorStop(0, 'rgba(79,216,255,.3)'); deep.addColorStop(0.5, 'rgba(20,120,170,.18)'); deep.addColorStop(1, 'rgba(2,20,40,.1)');
    g.fillStyle = deep; area(); g.fill();
    stroke(color, 8, 0.1);
    stroke(color, 2.6, 1, 16);
    stroke('rgba(220,250,255,.8)', 0.8);
    const orb = g.createRadialGradient(last[0], last[1], 0, last[0], last[1], 12); orb.addColorStop(0, '#e9fdff'); orb.addColorStop(0.35, color); orb.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = orb; g.beginPath(); g.arc(last[0], last[1], 12, 0, 7); g.fill();
    headDone = true;
  } else if (look === 'casino') {   // the table: green felt under a gold rail of a line, a poker chip at the tip (bulbs and falling chips are on the live layer)
    const felt = g.createLinearGradient(0, top, 0, base); felt.addColorStop(0, 'rgba(36,176,98,.46)'); felt.addColorStop(0.6, 'rgba(14,104,58,.2)'); felt.addColorStop(1, 'rgba(6,52,28,.06)');
    g.fillStyle = felt; area(); g.fill();
    patternFill(tile('felt', 4, 4, (t, w, h) => { t.fillStyle = 'rgba(255,255,255,.06)'; t.fillRect(0, 0, 1, 1); t.fillStyle = 'rgba(0,0,0,.12)'; t.fillRect(2, 2, 1, 1); }), 1);
    stroke('rgba(0,0,0,.72)', 6.5, 1, 0, 0, 1.4);
    const rail = g.createLinearGradient(0, top, 0, base); rail.addColorStop(0, '#fff2b8'); rail.addColorStop(0.45, '#f2c14e'); rail.addColorStop(1, '#a8781e');
    g.save(); g.shadowColor = 'rgba(242,193,78,.6)'; g.shadowBlur = 9; g.strokeStyle = rail; g.lineWidth = 3.2; trace(); g.stroke(); g.restore();
    stroke('rgba(255,252,235,.7)', 0.8, 1, 0, 0, -1);
    g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 6; g.shadowOffsetY = 2; drawChip(g, last[0], last[1], 9, '#c8102e', '#ffffff'); g.restore();
    headDone = true;
  } else if (look === 'terminal') {   // green phosphor on black, ending in a blinking block cursor
    fade(color, 0.14);
    stroke(color, 2, 1, 10);
    if (blinkOn || rp) { g.fillStyle = color; g.fillRect(last[0] + 4, last[1] - 7, 7, 13); }
    headDone = true;
  } else if (look === 'gold') {   // gold foil: a bright-to-antique gold line with a hairline shine, warm gold under it
    const metal = g.createLinearGradient(0, top, 0, base); metal.addColorStop(0, 'rgba(241,212,136,.38)'); metal.addColorStop(0.45, 'rgba(184,137,46,.22)'); metal.addColorStop(1, 'rgba(90,64,18,.08)');
    g.fillStyle = metal; area(); g.fill();
    const foil = g.createLinearGradient(0, top, 0, base); foil.addColorStop(0, '#fff3c4'); foil.addColorStop(0.35, '#e8c46a'); foil.addColorStop(0.7, '#b8892e'); foil.addColorStop(1, '#7a5a1c');
    stroke('rgba(0,0,0,.6)', 5, 1, 0, 0, 1.2);
    g.save(); g.shadowColor = 'rgba(232,196,106,.6)'; g.shadowBlur = 10; g.strokeStyle = foil; g.lineWidth = 2.8; trace(); g.stroke(); g.restore();
    stroke('rgba(255,250,230,.75)', 0.8, 1, 0, 0, -0.9);
    g.save(); g.translate(last[0], last[1]); g.rotate(Math.PI / 4); g.fillStyle = '#fff3c4'; g.fillRect(-4, -4, 8, 8); g.restore();
    headDone = true;
  } else {   // Trader: a clean terminal line, a soft fill and a dotted last-price line
    fade(color, 0.2);
    stroke(color, 2);
    g.save(); g.strokeStyle = color; g.globalAlpha = 0.55; g.setLineDash([2, 3]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(X.plotW, last[1]); g.stroke(); g.restore();
  }
  if (headDone) return;
  // the head of the line: a dot with a soft ring
  g.fillStyle = color; g.beginPath(); g.arc(last[0], last[1], 3.2, 0, 7); g.fill();
  g.globalAlpha = 0.22; g.beginPath(); g.arc(last[0], last[1], 7.5, 0, 7); g.fill(); g.globalAlpha = 1;
}

// ---------- live fills: moving fire (Metal), rainbow shimmer and sparkles (Y2K), moving club lights (Club) ----------
// Drawn on a see-through layer above each chart, blended so it only adds light, and clipped to the area under the line.
const CASINO_SUITS = ['♠', '♥', '♦', '♣'];
const CASINO_CHIPS = [['#c8102e', '#ffffff'], ['#1f4fd1', '#ffffff'], ['#151515', '#ffffff'], ['#0f8a4b', '#ffffff'], ['#6a2bb8', '#ffd54a'], ['#f2c14e', '#7a1020']];
function drawChip(g, x, y, r, base, edge, sq = 1, rot = 0) {   // a casino chip: edge inserts, an inner ring, a raised center and a little shine; sq < 1 tips it away from you
  g.save(); g.translate(x, y); g.rotate(rot);
  if (sq < 0.98) { g.save(); g.scale(1, sq); g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(0, (1 - sq) * r * 0.9 / sq, r, 0, 7); g.fill(); g.restore(); }   // the chip's thickness
  g.scale(1, Math.max(0.08, sq));
  g.fillStyle = base; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.strokeStyle = edge; g.lineWidth = r * 0.3; g.lineCap = 'butt';
  for (let i = 0; i < 6; i++) { const a0 = i * Math.PI / 3; g.beginPath(); g.arc(0, 0, r * 0.84, a0 - 0.2, a0 + 0.2); g.stroke(); }
  g.globalAlpha = 0.75; g.lineWidth = Math.max(0.6, r * 0.07); g.beginPath(); g.arc(0, 0, r * 0.6, 0, 7); g.stroke(); g.globalAlpha = 1;
  g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.arc(0, 0, r * 0.46, 0, 7); g.fill();
  const sh = g.createRadialGradient(-r * 0.4, -r * 0.45, 0, -r * 0.4, -r * 0.45, r * 1.1); sh.addColorStop(0, 'rgba(255,255,255,.35)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sh; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.restore();
}
const LIVE_FILLS = ['radio', 'metal', 'y2k', 'club', 'galaxy', 'arcade', 'sea', 'casino', 'terminal', 'gold'];
const fxState = {raf: 0, last: 0};
const sprites = {};
function sprite(color) {   // a soft round glow, drawn once per color
  if (!sprites[color]) {
    const c = document.createElement('canvas'); c.width = c.height = 32; const t = c.getContext('2d');
    const gr = t.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, color); gr.addColorStop(0.4, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
    t.globalAlpha = 1; t.fillStyle = gr; t.fillRect(0, 0, 32, 32); sprites[color] = c;
  }
  return sprites[color];
}
const fxCanvas = p => p.el.querySelector('canvas.fx');
function clearFx(p) { const c = fxCanvas(p); if (c && c.width) { c.width = 0; c.height = 0; } p.fire = []; p.spk = []; }
const lineYAt = (A, x) => {   // the line's height at x, from the drawn points
  const P = A.pts; if (x <= P[0][0]) return P[0][1]; if (x >= P[P.length - 1][0]) return P[P.length - 1][1];
  let i = Math.min(P.length - 2, Math.max(0, Math.floor((x - P[0][0]) / A.step)));
  while (i > 0 && P[i][0] > x) i--; while (i < P.length - 2 && P[i + 1][0] < x) i++;
  const [x0, y0] = P[i], [x1, y1] = P[i + 1]; return y0 + (y1 - y0) * ((x - x0) / ((x1 - x0) || 1));
};
function startFx() { if (!fxState.raf) { fxState.last = 0; fxState.raf = requestAnimationFrame(fxTick); } }
function fxTick(now) {
  fxState.raf = 0;
  const live = shownPanes().filter(p => p.area);
  if (!live.length || document.hidden) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still) fxState.raf = requestAnimationFrame(fxTick);
  if (fxState.last && now - fxState.last < 33) return;   // about 30 frames a second
  const dt = fxState.last ? Math.min(0.1, (now - fxState.last) / 1000) : 0.4; fxState.last = now;
  live.forEach(p => drawFx(p, now / 1000, still ? 0.6 : dt));
}
function drawFx(p, t, dt) {
  const A = p.area, cv = fxCanvas(p);
  if (p.fxSkin !== skin) { p.fxSkin = skin; p.fire = []; p.spk = []; p.sparks = []; p.rainCols = null; }   // each theme starts its own particles
  if (cv.width !== Math.round(A.W * A.dpr) || cv.height !== Math.round(A.H * A.dpr)) { cv.width = Math.round(A.W * A.dpr); cv.height = Math.round(A.H * A.dpr); }
  const g = cv.getContext('2d'); g.setTransform(A.dpr, 0, 0, A.dpr, 0, 0); g.clearRect(0, 0, A.W, A.H);
  const P = A.pts, x0 = P[0][0], x1 = P[P.length - 1][0], wide = Math.max(1, x1 - x0), rnd = (a, b) => a + Math.random() * (b - a);
  const clipArea = () => { g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.lineTo(x1, A.base); g.lineTo(x0, A.base); g.closePath(); g.clip(); };
  g.save(); clipArea(); g.globalCompositeOperation = 'lighter';
  if (skin === 'metal') {   // flames: hot blobs born along the bottom that rise toward the line, cooling from white-yellow to orange to red
    p.fire = (p.fire || []).filter(f => (f.age += dt) < f.life);
    const born = Math.min(700 - p.fire.length, Math.round(wide * dt * 1.6));
    for (let i = 0; i < born; i++) {
      const x = rnd(x0, x1), depth = Math.max(12, A.base - lineYAt(A, x)), life = rnd(0.55, 1.15);
      p.fire.push({x, y: A.base + 6, vx: rnd(-6, 6), vy: -(depth / life) * rnd(0.6, 1.1), life, age: 0, s: rnd(8, 20)});
    }
    p.fire.forEach(f => {
      f.x += (f.vx + Math.sin(t * 6 + f.y * 0.05) * 10) * dt; f.y += f.vy * dt;
      const k = f.age / f.life, size = f.s * (1 - k * 0.6);
      const col = k < 0.22 ? '#fff1b0' : k < 0.5 ? '#ffae2a' : k < 0.78 ? '#ff5a12' : '#c4100c';
      g.globalAlpha = (1 - k) * 0.3; g.drawImage(sprite(col), f.x - size * 0.35, f.y - size * 0.8, size * 0.7, size * 1.6);   // tall, so they merge into tongues
    });
    // a low, bright bed of coals along the bottom
    const bed = g.createLinearGradient(0, A.base - 26, 0, A.base); bed.addColorStop(0, 'rgba(255,90,10,0)'); bed.addColorStop(1, 'rgba(255,150,40,.35)');
    g.globalAlpha = 0.6 + 0.25 * Math.sin(t * 7) * Math.sin(t * 3.1); g.fillStyle = bed; g.fillRect(x0, A.base - 26, wide, 26);
  } else if (skin === 'radio') {   // a spectrum analyzer: amber LED bars bouncing to the beat under the line, a peak light hanging over each, and a slow tuning sweep
    const bw = 7, gap = 2, seg = 3, n = Math.ceil(wide / (bw + gap));
    if (!p.eq || p.eq.length !== n) p.eq = Array.from({length: n}, () => ({v: Math.random(), pk: 0, sp: 2 + Math.random() * 4, ph: Math.random() * 6}));
    const beat = Math.pow(Math.max(0, Math.sin(t * 7.2)), 6);   // a kick every beat
    g.globalCompositeOperation = 'source-over';
    p.eq.forEach((b, i) => {
      const x = x0 + i * (bw + gap), top0 = lineYAt(A, x + bw / 2), H = A.base - top0; if (H < 6) return;
      const target = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(t * b.sp + b.ph)) * (0.6 + 0.4 * Math.sin(i * 0.37 + t * 1.3)) + 0.3 * beat * (i % 3 ? 0.6 : 1);
      b.v += (Math.min(1, target) - b.v) * Math.min(1, dt * 12); b.pk = Math.max(b.v, b.pk - dt * 0.35);
      for (let yy = A.base - seg; yy > A.base - H * b.v; yy -= seg + 1) {
        const r = (A.base - yy) / H; g.fillStyle = r > 0.82 ? '#ff3b1f' : r > 0.6 ? '#ff8a1a' : '#ffb000'; g.globalAlpha = 0.28 + 0.3 * r;
        g.fillRect(x, yy, bw, seg);
      }
      g.globalAlpha = 0.85; g.fillStyle = '#ffe2a8'; g.fillRect(x, A.base - H * b.pk - 2, bw, 2);
    });
    const sx = x0 + ((t * 0.06) % 1) * wide, sweep = g.createLinearGradient(sx - 60, 0, sx + 60, 0);
    sweep.addColorStop(0, 'rgba(255,200,120,0)'); sweep.addColorStop(0.5, 'rgba(255,200,120,.12)'); sweep.addColorStop(1, 'rgba(255,200,120,0)');
    g.globalAlpha = 1; g.fillStyle = sweep; g.fillRect(sx - 60, A.top, 120, A.base - A.top);
  } else if (skin === 'y2k') {   // a rainbow that slowly slides through the fill, a glossy shine passing over, sparkles and little hearts
    const gr = g.createLinearGradient(x0, 0, x1, 0), h0 = (t * 35) % 360;
    for (let i = 0; i <= 6; i++) gr.addColorStop(i / 6, `hsl(${(h0 + i * 55) % 360},100%,68%)`);
    g.globalAlpha = 0.3; g.fillStyle = gr; g.fillRect(x0, A.top, wide, A.base - A.top);
    const sx = x0 + ((t * 0.18) % 1.4 - 0.2) * wide, shine = g.createLinearGradient(sx - 60, 0, sx + 60, 0);
    shine.addColorStop(0, 'rgba(255,255,255,0)'); shine.addColorStop(0.5, 'rgba(255,255,255,.35)'); shine.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalAlpha = 1; g.fillStyle = shine; g.fillRect(sx - 60, A.top, 120, A.base - A.top);
    p.spk = (p.spk || []).filter(s => (s.age += dt) < s.life);
    const want = Math.round(wide / 9);
    while (p.spk.length < want) { const x = rnd(x0, x1), ly = lineYAt(A, x); p.spk.push({x, y: rnd(ly + 4, A.base), life: rnd(0.7, 1.6), age: rnd(0, 0.5), s: rnd(2.5, 6.5), h: Math.floor(rnd(0, 360)), heart: Math.random() < 0.18}); }
    g.globalCompositeOperation = 'source-over';
    p.spk.forEach(s => {
      const k = s.age / s.life, a = Math.sin(Math.PI * k); g.globalAlpha = a;
      if (s.heart) { s.y -= 10 * dt; heart(g, s.x, s.y, s.s * 0.8, `hsl(${(s.h + t * 40) % 360},100%,72%)`); }
      else sparkle(g, s.x, s.y, s.s * (0.6 + 0.4 * a), '#ffffff', `hsl(${(s.h + t * 40) % 360},100%,70%)`);
    });
  } else if (skin === 'galaxy') {   // nebula clouds drifting through the fill, and stars twinkling in it
    [['#a98bff', 0.07, 0], ['#4fd8ff', 0.05, 2], ['#ff8fd0', 0.06, 4]].forEach(([col, sp, ph]) => {
      for (let j = 0; j < 3; j++) {
        const cx = x0 + ((Math.sin(t * sp + ph + j * 2.1) + 1) / 2) * wide, cy = A.base - (A.base - A.top) * (0.25 + 0.3 * ((Math.cos(t * sp * 1.3 + j) + 1) / 2)), r = 70 + 30 * j;
        g.globalAlpha = 0.22; g.drawImage(sprite(col), cx - r, cy - r, r * 2, r * 2);
      }
    });
    p.spk = (p.spk || []).filter(s => (s.age += dt) < s.life);
    while (p.spk.length < Math.round(wide / 7)) { const x = rnd(x0, x1); p.spk.push({x, y: rnd(lineYAt(A, x) + 3, A.base), life: rnd(1, 3), age: rnd(0, 1), s: rnd(0.6, 1.8)}); }
    g.globalCompositeOperation = 'source-over';
    p.spk.forEach(s => { g.globalAlpha = Math.sin(Math.PI * s.age / s.life) * 0.9; g.fillStyle = '#ffffff'; g.fillRect(s.x, s.y, s.s, s.s); });
  } else if (skin === 'arcade') {   // a CRT refresh band rolling down through the fill, and the odd pixel glint
    const by = A.top + ((t * 0.35) % 1.2 - 0.1) * (A.base - A.top), band = g.createLinearGradient(0, by - 30, 0, by + 30);
    band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(160,200,255,.1)'); band.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = band; g.fillRect(x0, by - 30, wide, 60);
    p.spk = (p.spk || []).filter(s => (s.age += dt) < s.life);
    while (p.spk.length < Math.round(wide / 60)) { const x = rnd(x0, x1); p.spk.push({x: Math.round(x / 6) * 6, y: Math.round(rnd(lineYAt(A, x) + 12, A.base) / 6) * 6, life: rnd(0.25, 0.6), age: 0}); }
    p.spk.forEach(s => { const k = s.age / s.life, a2 = k < 0.5 ? k * 2 : 2 - k * 2; g.globalAlpha = 0.7 * a2; g.fillStyle = '#ffffff'; g.fillRect(s.x, s.y + 2, 6, 2); g.fillRect(s.x + 2, s.y, 2, 6); });
  } else if (skin === 'sea') {   // light ripples wavering through the water, and bubbles rising
    for (let j = 0; j < 7; j++) {
      g.beginPath();
      for (let x = x0; x <= x1; x += 8) { const yy = A.top + (A.base - A.top) * (0.15 + j * 0.12) + Math.sin(x * 0.02 + t * (0.8 + j * 0.13) + j) * 8 + Math.sin(x * 0.051 - t * 1.1) * 4; x === x0 ? g.moveTo(x, yy) : g.lineTo(x, yy); }
      g.strokeStyle = 'rgba(160,240,255,.14)'; g.lineWidth = 3; g.stroke();
    }
    p.spk = (p.spk || []).filter(s => (s.age += dt) < s.life && s.y > lineYAt(A, s.x));
    while (p.spk.length < Math.round(wide / 18)) { const x = rnd(x0, x1); p.spk.push({x, y: A.base + 4, vy: rnd(18, 42), life: rnd(3, 8), age: 0, r: rnd(1.2, 3.4), ph: rnd(0, 6)}); }
    g.globalCompositeOperation = 'source-over';
    p.spk.forEach(s => { s.y -= s.vy * dt; const bx = s.x + Math.sin(t * 2 + s.ph) * 3; g.globalAlpha = 0.55; g.strokeStyle = '#bff4ff'; g.lineWidth = 1; g.beginPath(); g.arc(bx, s.y, s.r, 0, 7); g.stroke(); });
  } else if (skin === 'casino') {   // poker chips tumbling down through the felt, now and then landing on a stack
    p.spk = (p.spk || []).filter(s => (s.age += dt) < s.life && s.y < A.base + 14);
    while (p.spk.length < Math.round(wide / 42)) { const x = rnd(x0, x1), c = CASINO_CHIPS[Math.floor(rnd(0, CASINO_CHIPS.length))]; p.spk.push({x, y: lineYAt(A, x) - rnd(0, 24), vy: rnd(22, 52), vx: rnd(-6, 6), life: rnd(4, 9), age: 0, rot: rnd(0, 6.3), vr: rnd(1.2, 3.4), spin: rnd(-1, 1), r: rnd(5.5, 8.5), c}); }
    g.globalCompositeOperation = 'source-over';
    const fall = g.createLinearGradient(0, A.top, 0, A.base); fall.addColorStop(0, 'rgba(255,240,190,.0)'); fall.addColorStop(1, 'rgba(255,240,190,.05)');
    g.fillStyle = fall; g.fillRect(x0, A.top, wide, A.base - A.top);
    p.spk.forEach(s => {
      s.y += s.vy * dt; s.x += s.vx * dt; s.rot += s.vr * dt;
      g.globalAlpha = 0.95 * Math.min(1, s.age * 2.5);
      drawChip(g, s.x, s.y, s.r, s.c[0], s.c[1], Math.abs(Math.cos(s.rot)), s.spin * s.age);
    });
  } else if (skin === 'terminal') {   // green code raining down through the fill
    const cw = 12, ch = 14, cols = Math.ceil(wide / cw), CH = '01アイウエオカキクケコサシスセソ<>/{}[]#$%=+ABCDEF';
    // each column starts falling from the line above it, so the code always rains inside the fill
    const topAt = i => lineYAt(A, x0 + i * cw + cw / 2);
    if (!p.rainCols || p.rainCols.length !== cols) p.rainCols = Array.from({length: cols}, (_, i) => ({y: topAt(i) + rnd(0, A.base - topAt(i)), v: rnd(50, 140), seed: Math.floor(rnd(0, 999))}));
    g.globalCompositeOperation = 'source-over'; g.font = '12px "Share Tech Mono", monospace'; g.textAlign = 'center';
    p.rainCols.forEach((c, i) => {
      c.y += c.v * dt; if (c.y - 10 * ch > A.base) { c.y = topAt(i) - rnd(0, 40); c.v = rnd(50, 140); c.seed = Math.floor(rnd(0, 999)); }
      const x = x0 + i * cw + cw / 2;
      for (let k = 0; k < 10; k++) {
        const yy = c.y - k * ch; if (yy > A.base + ch) continue; if (yy < A.top) break;
        const chr = CH[(c.seed + k * 7 + Math.floor(t * 8 + i)) % CH.length];
        g.globalAlpha = k === 0 ? 0.95 : 0.7 * (1 - k / 10); g.fillStyle = k === 0 ? '#e8ffe8' : '#39ff7a'; g.fillText(chr, x, yy);
      }
    });
  } else if (skin === 'gold') {   // polished gold: light sliding across the metal, and gold leaf turning as it drifts down
    const sweep = (speed, w0, a, ang) => {
      const sx = x0 + ((t * speed) % 1.6 - 0.3) * wide, gl = g.createLinearGradient(sx - w0, A.top, sx + w0 + ang, A.base);
      gl.addColorStop(0, 'rgba(255,236,170,0)'); gl.addColorStop(0.5, `rgba(255,244,200,${a})`); gl.addColorStop(1, 'rgba(255,236,170,0)');
      g.fillStyle = gl; g.fillRect(x0, A.top, wide, A.base - A.top);
    };
    g.globalAlpha = 1; sweep(0.11, 70, 0.28, 60); sweep(0.07, 140, 0.12, -40);
    p.spk = (p.spk || []).filter(s => (s.age += dt) < s.life && s.y < A.base + 8);
    while (p.spk.length < Math.round(wide / 22)) { const x = rnd(x0, x1); p.spk.push({x, y: lineYAt(A, x) + rnd(-4, 30), vy: rnd(8, 22), life: rnd(5, 12), age: 0, s: rnd(3, 6), rot: rnd(0, 6.3), vr: rnd(1.5, 4), ph: rnd(0, 6)}); }
    g.globalCompositeOperation = 'source-over';
    p.spk.forEach(s => {
      s.y += s.vy * dt; s.rot += s.vr * dt; const fx = s.x + Math.sin(t * 0.9 + s.ph) * 10, face = Math.cos(s.rot);
      g.save(); g.translate(fx, s.y); g.rotate(Math.sin(s.ph + t) * 0.6); g.scale(Math.max(0.12, Math.abs(face)), 1);
      g.globalAlpha = 0.85 * Math.min(1, s.age * 2) * Math.min(1, (s.life - s.age) * 2);
      g.fillStyle = face > 0.75 ? '#fff6d6' : face > 0 ? '#e8c46a' : '#a77d2c';   // flashes bright when it turns to face you
      g.beginPath(); g.moveTo(-s.s, -s.s * 0.6); g.lineTo(s.s * 0.8, -s.s * 0.8); g.lineTo(s.s, s.s * 0.5); g.lineTo(-s.s * 0.7, s.s * 0.7); g.closePath(); g.fill();
      g.restore();
    });
  } else if (skin === 'club') {   // stage lights sweeping across the fill, pink and mint, through a little haze
    [['#ff3fd8', 0.55, 0], ['#2df5c4', 0.42, 2.1], ['#ffffff', 0.3, 4.2]].forEach(([col, sp, ph]) => {
      const cx = x0 + (0.5 + 0.48 * Math.sin(t * sp + ph)) * wide, bw = Math.max(40, wide * 0.12);
      const beam = g.createLinearGradient(cx - bw, 0, cx + bw, 0); beam.addColorStop(0, 'rgba(0,0,0,0)'); beam.addColorStop(0.5, col); beam.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = col === '#ffffff' ? 0.12 : 0.26; g.fillStyle = beam; g.fillRect(cx - bw, A.top, bw * 2, A.base - A.top);
    });
    const haze = g.createLinearGradient(0, A.top, 0, A.base); haze.addColorStop(0, 'rgba(0,0,0,0)'); haze.addColorStop(1, 'rgba(160,140,220,.18)');
    g.globalAlpha = 0.7 + 0.3 * Math.sin(t * 0.7); g.fillStyle = haze; g.fillRect(x0, A.top, wide, A.base - A.top);
  }
  g.restore();
  if (skin === 'casino') {   // marquee bulbs: one on every real peak and dip of the line (and both ends), the rest spaced evenly between them, chasing in threes
    const minGap = 26, anchors = [0];
    let dir = 0;
    for (let i = 1; i < P.length - 1; i++) {
      const d = Math.sign(P[i + 1][1] - P[i][1]);
      if (d && dir && d !== dir && P[i][0] - P[anchors[anchors.length - 1]][0] >= minGap) anchors.push(i);
      if (d) dir = d;
    }
    if (P.length > 1) { if (P[P.length - 1][0] - P[anchors[anchors.length - 1]][0] < minGap / 2 && anchors.length > 1) anchors.pop(); anchors.push(P.length - 1); }
    const bulbs = [];
    for (let k = 0; k < anchors.length; k++) {
      const ia = anchors[k]; bulbs.push([P[ia][0], P[ia][1], true]);
      if (k === anchors.length - 1) break;
      const ib = anchors[k + 1], lens = []; let L = 0;
      for (let i = ia + 1; i <= ib; i++) { const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); lens.push(d); L += d; }
      const n = Math.max(0, Math.round(L / 22) - 1);
      for (let j = 1; j <= n; j++) {
        let want = L * j / (n + 1), i = 0;
        while (i < lens.length - 1 && want > lens[i]) { want -= lens[i]; i++; }
        const f = lens[i] ? want / lens[i] : 0, A0 = P[ia + i], A1 = P[ia + i + 1];
        bulbs.push([A0[0] + (A1[0] - A0[0]) * f, A0[1] + (A1[1] - A0[1]) * f, false]);
      }
    }
    const phase = Math.floor(t * 9);
    g.save();
    bulbs.forEach(([qx, qy, anchor], n) => {
      const lit = (n + phase) % 3 === 0, r = anchor ? 3.3 : 2.5;
      if (lit) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = anchor ? 0.95 : 0.8; const s = anchor ? 22 : 17; g.drawImage(sprite('#ffd36a'), qx - s / 2, qy - s / 2, s, s); }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      g.fillStyle = '#3a2a10'; g.beginPath(); g.arc(qx, qy, r + 0.8, 0, 7); g.fill();
      g.fillStyle = lit ? '#fff6d8' : '#8a6a2a'; g.beginPath(); g.arc(qx, qy, r, 0, 7); g.fill();
    });
    g.restore();
  }
  if (skin === 'arcade') {   // above the ground: pixel stars blinking in the sky, and coins spinning over the highest peaks
    const H = A.base - A.top;
    if (!p.sky || p.sky.w !== Math.round(wide)) p.sky = {w: Math.round(wide), stars: Array.from({length: Math.round(wide / 34)}, () => ({fx: Math.random(), fy: Math.random(), ph: rnd(0, 6), sp: rnd(1.5, 4)}))};
    g.save();
    p.sky.stars.forEach(s => {
      const sx = Math.round((x0 + s.fx * wide) / 2) * 2, sy = Math.round((A.top + s.fy * H) / 2) * 2;
      if (sy > lineYAt(A, sx) - 14) return;
      const on = Math.sin(t * s.sp + s.ph); if (on < -0.2) return;
      g.globalAlpha = 0.25 + 0.35 * on; g.fillStyle = on > 0.85 ? '#ffffff' : '#7f8cff'; g.fillRect(sx, sy, 2, 2);
      if (on > 0.85) { g.fillRect(sx - 2, sy, 1, 2); g.fillRect(sx + 3, sy, 1, 2); }
    });
    const peaks = []; const span = Math.max(4, Math.round(P.length / 9));
    for (let i = span; i < P.length - span; i += span) { let best = i; for (let j = i - span; j < i + span; j++) if (P[j][1] < P[best][1]) best = j; if (!peaks.includes(best)) peaks.push(best); }
    peaks.sort((u, v) => P[u][1] - P[v][1]).slice(0, 4).forEach((i, n) => {
      const cx = Math.round(P[i][0]), cy = Math.round(P[i][1] - 20 + Math.sin(t * 3 + n) * 2), w = Math.max(1, Math.round(5 * Math.abs(Math.cos(t * 3.2 + n * 1.3))));
      g.globalAlpha = 0.95; g.fillStyle = '#000000'; g.fillRect(cx - w - 1, cy - 6, w * 2 + 2, 12); g.fillRect(cx - Math.max(1, w - 2) - 1, cy - 8, Math.max(1, w - 2) * 2 + 2, 16);
      g.fillStyle = '#ffd400'; g.fillRect(cx - w, cy - 5, w * 2, 10); g.fillRect(cx - Math.max(1, w - 2), cy - 7, Math.max(1, w - 2) * 2, 14);
      if (w > 2) { g.fillStyle = '#b38f00'; g.fillRect(cx - 1, cy - 4, 2, 8); g.fillStyle = '#fff6b0'; g.fillRect(cx - w + 1, cy - 5, 2, 4); }
    });
    g.restore();
  }
  if (skin === 'metal') {   // a few sparks fly up out of the fire, above the line
    p.sparks = (p.sparks || []).filter(f => (f.age += dt) < f.life);
    if (p.sparks.length < wide / 30 && Math.random() < 0.5) { const x = rnd(x0, x1); p.sparks.push({x, y: lineYAt(A, x), vx: rnd(-12, 12), vy: rnd(-70, -35), life: rnd(0.6, 1.3), age: 0}); }
    g.save(); g.globalCompositeOperation = 'lighter';
    p.sparks.forEach(f => { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 25 * dt; g.globalAlpha = 1 - f.age / f.life; g.fillStyle = '#ffcf6a'; g.fillRect(f.x - 1, f.y - 1, 2, 2); });
    g.restore();
  }
}

// the color a hot streak or fiery run turns the line, per theme (Y2K turns it rainbow)
const HOT_BY_SEASON = {winter: '#efc488', spring: '#ffb89d', summer: '#ffb89d', autumn: '#efc488'};
const HOT_BY_SKIN = {radio: '#ff3b2f', club: '#2df5c4', metal: '#fff1b0', galaxy: '#ffe9a8', arcade: '#ff3df0', sea: '#c58bff', casino: '#ff2d55', terminal: '#ffd25a', gold: '#4fd18b'};
function hotColor(c) { return !MUSIC() ? c.up : skin === 'seasons' ? HOT_BY_SEASON[season] : HOT_BY_SKIN[skin] || (skin === 'y2k' ? '#ff8fd0' : c.hot); }
function hotStroke(g, c, xa, xb) {
  if (!(MUSIC() && skin === 'y2k')) return hotColor(c);
  const gr = g.createLinearGradient(xa, 0, Math.max(xb, xa + 1), 0);
  for (let i = 0; i <= 6; i++) gr.addColorStop(i / 6, `hsl(${i * 55},100%,70%)`);
  return gr;
}

function drawChart(p, hoverDay) {
  const d = p.data;
  if (!d) return;
  const G = geom(p), {cv, W, H, top, volH, dateH, plotH, plotW} = G, dpr = devicePixelRatio || 1;
  if (W < 50 || H < 80) return;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const [i0, i1] = windowOf(d.series), S = d.series.slice(i0, i1 + 1), n = S.length;
  const isIdx = d.meta.kind === 'index';
  // overlays, lined up by date; another kind (artist vs index) is rebased to this chart's line
  const ovs = p.overlays.map((o0, j) => {
    const o = {...o0, color: ovCol(o0, j)};
    const vals = S.map(r => { const j = o.data.at[r[0]]; return j == null ? null : o.data.series[j][1]; });
    let f = 1;
    if ((o.meta.kind === 'index') !== isIdx) { const k = S.findIndex((r, i) => r[1] > 0 && vals[i] > 0); f = k < 0 ? 1 : S[k][1] / vals[k]; }
    return {...o, vals: vals.map(v => v == null ? null : v * f), rebased: f !== 1};
  });
  const pTop = Math.max(...S.map(r => Math.max(r[1] || 0, r[3] || 0)), 0.1);
  const allP = S.map(r => Math.max(r[1] || 0, r[3] || 0, Math.min(r[6] || 0, pTop * 1.6))).concat(...ovs.map(o => o.vals.filter(v => v != null)));   // heat may stretch the scale a little, then clips
  let maxP = Math.max(...allP, 0.1);
  let minP = isIdx ? Math.min(...S.map(r => r[1]), ...ovs.flatMap(o => o.vals.filter(v => v != null))) : 0;
  const pad = (maxP - minP) * 0.08; maxP += pad; if (isIdx) minP = Math.max(0, minP - pad);
  const maxV = Math.max(...S.map(r => r[2]), 1);
  const step = plotW / n, x = i => (i + 0.5) * step, y = v => top + plotH - ((v - minP) / (maxP - minP || 1)) * plotH;
  // replay: draw only up to the replay's day, sliding smoothly into the next one
  const cut = rp ? rp.t : Infinity, ms = d.ms.slice(i0, i1 + 1);
  let k = n; if (cut < Infinity) { k = 0; while (k < n && ms[k] <= cut) k++; }
  const frac = k > 0 && k < n ? Math.max(0, Math.min(1, (cut - ms[k - 1]) / 864e5)) : 0;
  const head = k === 0 ? null : frac > 0 ? [x(k - 1) + step * frac, y(S[k - 1][1] + (S[k][1] - S[k - 1][1]) * frac)] : [x(k - 1), y(S[k - 1][1])];
  const pts = []; for (let i = 0; i < k; i++) pts.push([x(i), y(S[i][1])]); if (frac > 0) pts.push(head);
  const up = S[Math.max(0, k - 1)][1] >= S[0][1], music = MUSIC();
  const c = {line: lineColorOf(d, up), hot: cssColor('--hot'), up: cssColor('--up'), down: cssColor('--down'), vwap: cssColor('--vwap'),
             grid: cssColor('--line'), mute: cssColor('--mute'), fiery: cssColor('--fiery'), ink: cssColor('--ink'), bg: cssColor('--bg'), panel: cssColor('--panel2')};
  g.font = '11px Geist, system-ui, sans-serif';
  // fiery runs
  g.fillStyle = c.fiery;
  S.forEach((r, i) => { if (i < k && d.fiery.has(r[0])) g.fillRect(x(i) - step / 2, top, step + 0.5, plotH); });
  // grid and price axis
  g.strokeStyle = c.grid; g.lineWidth = 1; g.fillStyle = c.mute; g.textAlign = 'left';
  for (let q = 0; q <= 5; q++) {
    const v = minP + (maxP - minP) * q / 5, yy = Math.round(y(v)) + 0.5;
    g.beginPath(); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke();
    const st = (maxP - minP) / 5, dp = st < 0.1 ? 2 : st < 1 ? 1 : 0;   // enough decimals to tell the lines apart
    g.fillText(dp === 0 && v >= 1000 ? Math.round(v).toLocaleString('en-US') : v.toFixed(dp), plotW + 8, yy + 4);
  }
  // time grid and dates
  const span = Date.parse(S[n - 1][0]) - Date.parse(S[0][0]);
  const opt = span < 200 * 864e5 ? {month: 'short', day: 'numeric'} : {month: 'short', year: '2-digit'};
  const ticks = Math.max(2, Math.min(8, Math.floor(plotW / 110)));
  g.textAlign = 'center';
  for (let q = 0; q < ticks; q++) {
    const i = Math.round(q * (n - 1) / (ticks - 1)), xx = Math.round(x(i)) + 0.5;
    g.strokeStyle = c.grid; g.beginPath(); g.moveTo(xx, top); g.lineTo(xx, H - dateH); g.stroke();
    g.fillStyle = c.mute;
    g.fillText(new Date(S[i][0] + 'T12:00:00').toLocaleDateString(undefined, opt), Math.min(Math.max(xx, 24), plotW - 24), H - 6);
  }
  // volume bars, coloured by day-on-day move (music mode: equalizer blocks)
  const bw = Math.max(1, step * 0.7), vBase = H - dateH - 2;
  if (music) {
    const seg = 3, gap = 1.5, rows = Math.max(1, Math.floor(volH / (seg + gap)));
    g.fillStyle = c.line;
    S.forEach((r, i) => {
      if (i >= k || !r[2]) return;
      const h = Math.max(1, Math.round((r[2] / maxV) * rows));
      for (let j = 0; j < h; j++) { g.globalAlpha = 0.18 + 0.5 * (j / rows); g.fillRect(x(i) - bw / 2, vBase - (j + 1) * (seg + gap) + gap, bw, seg); }
    });
  } else S.forEach((r, i) => {
    if (i >= k) return;
    const h = (r[2] / maxV) * volH;
    g.fillStyle = i && r[1] < S[i - 1][1] ? c.down : c.up; g.globalAlpha = 0.35;
    g.fillRect(x(i) - bw / 2, vBase - h, bw, h);
  });
  g.globalAlpha = 1;
  // compare line (its genre index)
  if (compare && d.bench) {
    // fit the genre line to the artist over the days in view (same average), so both lines share the chart;
    // matching only the first day made an artist that started near zero squash its genre flat
    let sa = 0, sb = 0;
    S.forEach((r, i) => { const b = d.benchAt[r[0]]; if (i < k && b > 0 && r[1] > 0) { sa += r[1]; sb += b; } });
    const k0 = S.findIndex(r => d.benchAt[r[0]] > 0 && r[1] > 0);
    if (k0 >= 0 && sb > 0) {
      const scale = sa / sb;
      g.strokeStyle = idxColor[d.bench.ticker] || c.vwap; g.lineWidth = 1.5; g.beginPath();
      let on = false;
      S.forEach((r, i) => { const b = d.benchAt[r[0]]; if (i < k0 || i >= k || b == null) return; const yy = y(Math.min(maxP, b * scale)); on ? g.lineTo(x(i), yy) : g.moveTo(x(i), yy); on = true; });
      g.stroke();
    }
  }
  // VWAP
  g.strokeStyle = c.vwap; g.setLineDash([4, 4]); g.lineWidth = 1.25; g.beginPath();
  let on = false;
  S.forEach((r, i) => { if (i >= k || r[3] == null) { on = false; return; } on ? g.lineTo(x(i), y(r[3])) : g.moveTo(x(i), y(r[3])); on = true; });
  g.stroke(); g.setLineDash([]);
  // heat: the 7-day line under the price, so each binge still shows as a bump
  if (S.length && S[0].length > 6) {
    g.save(); g.strokeStyle = c.up; g.globalAlpha = 0.38; g.lineWidth = 1; g.beginPath(); on = false;
    S.forEach((r, i) => { if (i >= k || r[6] == null) { on = false; return; } const yy = y(Math.min(maxP, r[6])); on ? g.lineTo(x(i), yy) : g.moveTo(x(i), yy); on = true; });
    g.stroke(); g.restore();
  }
  // overlays: one line each in its own color
  ovs.forEach(o => {
    g.strokeStyle = o.color; g.lineWidth = 1.8; g.lineJoin = 'round';
    if (music && (skin === 'club' || skin === 'radio' || skin === 'metal')) { g.shadowColor = o.color; g.shadowBlur = 8; }
    if (music && skin === 'y2k') { g.save(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 4.5; g.beginPath(); let op = false;
      o.vals.forEach((v, i) => { if (i >= k || v == null) { op = false; return; } op ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)); op = true; }); g.stroke(); g.restore(); }
    g.beginPath(); let open = false;
    o.vals.forEach((v, i) => { if (i >= k || v == null) { open = false; return; } open ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)); open = true; });
    if (frac > 0 && o.vals[k] != null && o.vals[k - 1] != null) g.lineTo(head[0], y(o.vals[k - 1] + (o.vals[k] - o.vals[k - 1]) * frac));
    g.stroke(); g.shadowBlur = 0;
    let li = Math.min(k, n) - 1; while (li > 0 && o.vals[li] == null) li--;
    if (li >= 0 && o.vals[li] != null) { g.fillStyle = o.color; g.beginPath(); g.arc(x(li), y(o.vals[li]), 2.6, 0, 7); g.fill(); }
  });
  // price: the theme's own line and fill
  paintPrice(g, pts, {top, base: top + plotH, plotW, plotH, step, color: c.line, music, bg: c.bg, days: S.slice(0, pts.length).map(r => r[0])});
  p.area = music && LIVE_FILLS.includes(skin) && pts.length > 1 ? {pts, base: top + plotH, top, plotW, W, H, dpr, step} : null;
  if (!p.area) clearFx(p); else startFx();
  // music mode: fiery stretches of the line glow hot
  if (music) {
    g.strokeStyle = hotStroke(g, c, 0, plotW); g.lineWidth = 3; g.shadowColor = hotColor(c); g.shadowBlur = 14;
    let open = false; g.beginPath();
    S.forEach((r, i) => {
      if (i >= k || !d.fiery.has(r[0])) { open = false; return; }
      if (!open && i) g.moveTo(x(i - 1), y(S[i - 1][1]));
      open ? g.lineTo(x(i), y(r[1])) : i ? g.lineTo(x(i), y(r[1])) : g.moveTo(x(i), y(r[1]));
      open = true;
    });
    g.stroke(); g.shadowBlur = 0;
  }
  // replay effects: streaks, then bursts on big gains and drops
  if (rp || p.fx.length) drawEffects(g, p, {x, y, i0, S, k, cut, head, c, top, plotH, plotW, music}); else setZoom(p, 1, 0, 0);
  // releases (earnings days): a triangle, or a little record in music mode
  S.forEach((r, i) => {
    if (i >= k || !d.releases[r[0]]) return;
    const xx = x(i), yy = top + plotH;
    g.fillStyle = c.ink;
    if (music) {
      g.beginPath(); g.arc(xx, yy - 8, 7, 0, 7); g.fill();
      g.fillStyle = c.line; g.beginPath(); g.arc(xx, yy - 8, 2.6, 0, 7); g.fill();
    } else { g.beginPath(); g.moveTo(xx, yy - 11); g.lineTo(xx - 6, yy); g.lineTo(xx + 6, yy); g.closePath(); g.fill(); }
  });
  // last price tag on the axis
  const tag = (yy, text, fill, ink) => {
    g.fillStyle = fill; g.fillRect(plotW + 1, yy - 9, AXIS - 2, 18);
    g.fillStyle = ink; g.textAlign = 'left'; g.fillText(text, plotW + 7, yy + 4);
  };
  if (head) tag(head[1], pz(frac > 0 ? S[k - 1][1] + (S[k][1] - S[k - 1][1]) * frac : S[k - 1][1]), c.line, inkOn(c.line));
  // drag selection
  if (drag && drag.moved && drag.p === p) {
    const a = Math.min(drag.x0, drag.x1), b = Math.max(drag.x0, drag.x1);
    g.fillStyle = cssColor('--accent'); g.globalAlpha = 0.12; g.fillRect(a, top, b - a, plotH + volH); g.globalAlpha = 1;
  }
  // crosshair (on the same day in both charts) + legend
  const hi = hoverDay && !drag && !rp ? S.findIndex(r => r[0] === hoverDay) : -1;
  const show = hi >= 0;
  const ri = show ? hi : Math.max(0, k - 1), r = S[ri];
  if (show) {
    const xx = Math.round(x(hi)) + 0.5, yy = Math.round(y(r[1])) + 0.5;
    g.strokeStyle = c.mute; g.setLineDash([3, 3]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(xx, top); g.lineTo(xx, H - dateH); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke(); g.setLineDash([]);
    g.fillStyle = c.line; g.beginPath(); g.arc(xx, yy, 3.5, 0, 7); g.fill();
    ovs.forEach(o => { const v = o.vals[hi]; if (v != null) { g.fillStyle = o.color; g.beginPath(); g.arc(xx, y(v), 3, 0, 7); g.fill(); } });
    tag(yy, pz(r[1]), c.panel, c.ink);
    const dl = new Date(r[0] + 'T12:00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
    const tw = g.measureText(dl).width + 14;
    g.fillStyle = c.panel; g.fillRect(Math.min(Math.max(xx - tw / 2, 0), plotW - tw), H - dateH, tw, dateH);
    g.fillStyle = c.ink; g.textAlign = 'center'; g.fillText(dl, Math.min(Math.max(xx, tw / 2), plotW - tw / 2), H - 6);
  }
  const rel = d.releases[r[0]];
  const prev = ri ? S[ri - 1][1] : null, dchg = show && prev ? r[1] / prev - 1 : null;
  const who = split ? `<b class="pt">${esc(nameOf(d.meta))}</b> · ` : '';
  p.tip.innerHTML = (p.hint ? `<span class="pick">Pick any ticker for this chart</span> · ` : '') + who + `${esc(fmtDay(r[0]))} · ${music ? 'Heat' : isIdx ? 'Level' : 'Price'} <b>${pz(r[1])}</b>` +
    (dchg != null && prev >= 3 ? ` <span class="${cls(dchg)}">${pct(dchg)}</span>` : '') +
    ` · ${w('Vol', 'Plays')} <b>${r[2]}</b>` + (r[3] != null ? ` · ${w('VWAP', 'Avg 30D')} <b>${pz(r[3])}</b>` : '') +
    (r[5] != null ? ` · Skips <b>${Math.round(r[5] * 100)}%</b>` : '') + (d.songDay && d.songDay[r[0]] != null && d.songs[d.songDay[r[0]]] ? ` · ${w('Top track', '\u266A')} <b>${esc(d.songs[d.songDay[r[0]]])}</b>` : '') + (rel ? ` · ${w('Released', 'Dropped')} <b>${esc(rel.title)}</b>` : '') +
    ovs.map(o => o.vals[ri] == null ? '' : ` · <i class="dot" style="background:${o.color}"></i>${esc(nameOf(o.meta))} <b>${pz(o.vals[ri])}</b>${o.rebased ? '<small>rebased</small>' : ''}`).join('');
}

// ---------- replay effects ----------
// Big days are the largest day-on-day moves in the range shown. Hot streaks are 6+ days above the 30-day average; slides are 10+ falling days.
function findEvents(p) {
  const S = p.data.series, [i0, i1] = windowOf(S), ms = p.data.ms, events = [], runs = [];
  if (i1 - i0 < 3) return {events, runs};
  let maxP = 0; for (let i = i0; i <= i1; i++) maxP = Math.max(maxP, S[i][1]);
  const moves = [];
  for (let i = i0 + 1; i <= i1; i++) moves.push({i, dv: S[i][1] - S[i - 1][1], prev: S[i - 1][1]});
  const q = (arr, f) => arr.length ? arr.sort((x, y) => x - y)[Math.floor((arr.length - 1) * f)] : 0;
  const thr = {gain: Math.max(q(moves.filter(m => m.dv > 0).map(m => m.dv), 0.9), maxP * 0.07, 0.05),
               loss: Math.max(q(moves.filter(m => m.dv < 0).map(m => -m.dv), 0.9), maxP * 0.05, 0.05)};
  const cap = Math.max(2, Math.min(8, Math.round((i1 - i0) / 60)));
  // the biggest moves first, spaced out so two bursts never land on top of each other
  const gap = Math.max(6, Math.round((i1 - i0) / 14)), kept = [];
  moves.map(m => ({...m, kind: m.dv > 0 ? 'gain' : 'loss'}))
    .filter(m => Math.abs(m.dv) >= thr[m.kind] && (m.prev < 0.5 || Math.abs(m.dv) / m.prev >= (m.kind === 'gain' ? 0.15 : 0.12)))
    .sort((a, b) => Math.abs(b.dv) / thr[b.kind] - Math.abs(a.dv) / thr[a.kind])
    .forEach(m => { if (kept.filter(o => o.kind === m.kind).length < cap && !kept.some(o => Math.abs(o.i - m.i) < gap)) kept.push(m); });
  kept.forEach(m => events.push({i: m.i, ms: ms[m.i], kind: m.kind, mag: Math.abs(m.dv) / thr[m.kind], song: m.kind === 'gain' ? songOf(p.data, m.i - 3, m.i) : '',
    label: m.prev >= 0.5 ? pct(m.dv / m.prev) : (m.dv > 0 ? '+' : '') + num(m.dv, 1) + (MUSIC() ? ' min' : '')}));
  // smaller heat-ups and cool-downs get a little effect of their own, never right on top of a big one
  const smallGap = Math.max(3, Math.round(gap / 2)), small = [];
  moves.map(m => ({...m, kind: m.dv > 0 ? 'gainS' : 'lossS'}))
    .filter(m => Math.abs(m.dv) >= thr[m.kind === 'gainS' ? 'gain' : 'loss'] * 0.45 && (m.prev < 0.5 || Math.abs(m.dv) / m.prev >= 0.08))
    .sort((a, b) => Math.abs(b.dv) - Math.abs(a.dv))
    .forEach(m => { if (small.length < cap * 3 && !kept.some(o => Math.abs(o.i - m.i) < smallGap) && !small.some(o => Math.abs(o.i - m.i) < smallGap)) small.push(m); });
  small.forEach(m => events.push({i: m.i, ms: ms[m.i], kind: m.kind, mag: Math.min(0.95, Math.abs(m.dv) / thr[m.kind === 'gainS' ? 'gain' : 'loss']), label: m.prev >= 0.5 ? pct(m.dv / m.prev) : (m.dv > 0 ? '+' : '') + num(m.dv, 1)}));
  // hot streaks: 6+ days in a row running above the 30-day average; cold streaks: 10+ falling days that lose 40%+
  let hs = null;
  for (let i = i0; i <= i1 + 1; i++) {
    const hot = i <= i1 && S[i][3] != null && S[i][1] > S[i][3] && S[i][1] > 0.2;
    if (hot && hs == null) hs = i;
    if (!hot && hs != null) { const e = i - 1; if (e - hs + 1 >= 6 && S[e][1] >= maxP * 0.15) runs.push({s: hs, e, dir: 1, off: 1, need: 6, len: e - hs + 1, chg: S[hs][1] > 0.2 ? S[e][1] / S[hs][1] - 1 : 1}); hs = null; }
  }
  let fs = i0;
  for (let i = i0 + 1; i <= i1 + 1; i++) {
    const falling = i <= i1 && S[i][1] < S[i - 1][1] * 0.998;
    if (falling) continue;
    const e = i - 1, len = e - fs;
    if (len >= 10 && S[fs][1] >= maxP * 0.2 && S[e][1] / S[fs][1] - 1 <= -0.4) runs.push({s: fs, e, dir: -1, off: 0, need: 10, len});
    fs = i;
  }
  runs.sort((a, b) => b.len - a.len).splice(Math.max(1, Math.round(cap / 2)));
  runs.forEach(r => {
    const at = r.s + r.need - r.off, strength = Math.min(2.5, 0.8 + r.len / 12 + Math.max(0, r.chg || 0) * 0.5);
    r.song = r.dir > 0 ? songOf(p.data, r.s, r.e) : '';
    events.push({i: at, ms: ms[at], kind: r.dir > 0 ? 'streak' : 'slide', mag: r.dir > 0 ? strength : 0.8, song: r.song});
    if (r.dir > 0) events.push({i: r.e, ms: ms[r.e], kind: 'streakEnd', mag: strength, label: String(r.len), song: r.song});
  });
  return {events, runs};
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Effects grow with the move: m is how big it is against this range's big-move mark (about 0.45 for a small tick, 1 for a big hit, 2+ for a huge one).
function spawnFx(p, e, now) {
  const m = Math.min(2.5, e.mag || 1);
  p.fx.push({...e, m, t0: now, dur: e.kind === 'streak' || e.kind === 'slide' ? 1200 + 300 * m : e.kind === 'streakEnd' ? 1400 : 550 + 650 * m, seed: (e.i * 7919) % 997});
  // big hits and hot streaks: replay slows right down for a moment, longer and deeper the bigger it is
  if (rp && !calm() && (m >= 1 || e.kind === 'streak')) { rp.hit = now; rp.hitLen = 300 + 260 * m; rp.hitFloor = Math.max(0.04, 0.3 - 0.11 * m); }
}
// the camera move on a big hit: a quick push in toward the point, a little shake, then back out
function setZoom(p, z, ox, oy, sx = 0, sy = 0) {
  const tf = z === 1 && !sx && !sy ? '' : `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) scale(${z.toFixed(3)})`;
  [p.cv, fxCanvas(p)].forEach(el => { if (!el) return; if (tf) el.style.transformOrigin = `${ox.toFixed(0)}px ${oy.toFixed(0)}px`; if (el.style.transform !== tf) el.style.transform = tf; });
}
function burstBit(g, px, py, q, m, gain, col, t) {   // one spark, drawn the theme's way
  const music = MUSIC(), r = 2 + 1.2 * Math.min(m, 2);
  if (music && skin === 'arcade') { g.fillStyle = '#ffd400'; g.beginPath(); g.arc(px, py, r + 1, 0, 7); g.fill(); g.fillStyle = '#b38f00'; g.fillRect(px - 0.8, py - r * 0.6, 1.6, r * 1.2); }
  else if (music && skin === 'radio') { g.font = `${Math.round(9 + 4 * m)}px Georgia, serif`; g.textAlign = 'center'; g.fillStyle = q % 3 ? '#ffb000' : '#ffe2a8'; g.fillText(q % 2 ? '\u266A' : '\u266B', px, py); }
  else if (music && skin === 'gold') { g.save(); g.translate(px, py); g.rotate(q + t * 8); g.fillStyle = q % 3 ? '#e8c46a' : '#fff6d6'; g.fillRect(-r, -r * 0.45, r * 2, r * 0.9); g.restore(); }
  else if (music && skin === 'casino') {
    if (q % 3 === 0) { g.font = `700 ${Math.round(9 + 4 * m)}px Georgia, serif`; g.textAlign = 'center'; g.fillStyle = q % 2 ? '#ff2d55' : '#f7f1e1'; g.fillText(CASINO_SUITS[q % 4], px, py); }
    else { const c = CASINO_CHIPS[q % CASINO_CHIPS.length]; drawChip(g, px, py, r + 2.5, c[0], c[1], Math.abs(Math.cos(q + t * 6)), q); }
  }
  else if (music && skin === 'galaxy') sparkle(g, px, py, r + 1.5, '#ffffff');
  else if (music && skin === 'sea') { g.strokeStyle = '#bff4ff'; g.lineWidth = 1; g.beginPath(); g.arc(px, py, r, 0, 7); g.stroke(); }
  else if (music && skin === 'y2k') { q % 2 ? heart(g, px, py, r + 1, gain ? '#ff2d95' : '#9b6bff') : sparkle(g, px, py, r + 2, gain ? '#ffd1ec' : '#8fd8ff'); }
  else { g.fillStyle = col; g.fillRect(px - r / 2, py - r / 2, r, r); }
}
function drawEffects(g, p, E) {
  const {x, y, i0, S, k, cut, c, top, plotH, plotW, music} = E, now = performance.now();
  const ms = p.data.ms, still = calm();
  const pill = (px, py, text, col, a, scale = 1) => {
    g.save(); g.globalAlpha = a; g.font = `600 ${Math.round(11 * scale)}px Geist, system-ui, sans-serif`;
    const hgt = 20 * scale, tw = g.measureText(text).width + 16 * scale, bx = Math.min(Math.max(px - tw / 2, 2), plotW - tw - 2), by = Math.max(top + 2, Math.min(top + plotH - hgt - 2, py));
    g.fillStyle = col; g.beginPath(); g.roundRect ? g.roundRect(bx, by, tw, hgt, hgt / 2) : g.rect(bx, by, tw, hgt); g.fill();
    g.fillStyle = inkOn(col); g.textAlign = 'center'; g.fillText(text, bx + tw / 2, by + hgt * 0.7); g.restore();
    return {cx: bx + tw / 2, bottom: by + hgt, top: by};
  };
  const songLine = (box, song, col, a, below = true) => {   // the song behind it, in small type under (or over) its label
    if (!song || !box || a <= 0.02) return;
    let s = '\u266A ' + song; g.save(); g.globalAlpha = a; g.font = `500 11px Geist, system-ui, sans-serif`;
    while (g.measureText(s).width > 220 && s.length > 6) s = s.slice(0, -2) + '\u2026';
    if (!below && box.top - 5 < top + 11) below = true;   // no room over it: put it under
    const tw = g.measureText(s).width, cx = Math.min(Math.max(box.cx, tw / 2 + 4), plotW - tw / 2 - 4), yy = below ? box.bottom + 13 : box.top - 5;
    g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(s, cx, yy);
    g.fillStyle = col; g.fillText(s, cx, yy); g.restore();
  };
  let zoom = null;
  const wantZoom = (amount, ox, oy, shake) => { if (still) return; if (!zoom || amount > zoom.z - 1) zoom = {z: 1 + amount, ox, oy, sx: (Math.random() - 0.5) * 2 * shake, sy: (Math.random() - 0.5) * 2 * shake}; };
  // live streaks: the run's line gets hotter and thicker every day it holds, a combo counter rides its head and pulses
  // each new day, sparks trail behind it, and the edges of the chart glow. Slides do the same, colder and quieter.
  if (rp) (p.runs || []).forEach(run => {
    const shownTo = Math.min(run.e, i0 + k - 1), days = shownTo - run.s + run.off;
    if (days < run.need) return;
    const after = (cut - ms[run.e]) / 864e5, fadeDays = Math.max(3, S.length / 40);
    if (after > fadeDays) return;
    const hot = run.dir > 0, a = after > 0 ? Math.max(0, 1 - after / fadeDays) : 1, col = hot ? hotColor(c) : c.down;
    const heat = Math.min(1, (days - run.need + 1) / 10), hx = x(shownTo - i0), hy = y(S[shownTo - i0][1]);
    if (run.lastDays !== days) { run.lastDays = days; run.pulse = now; }
    const pulse = Math.max(0, 1 - (now - (run.pulse || 0)) / 380);
    if (hot && !still) {   // the aura: the chart's edges glow in the streak color
      const au = g.createRadialGradient(plotW / 2, top + plotH / 2, Math.min(plotW, plotH) * 0.35, plotW / 2, top + plotH / 2, Math.max(plotW, plotH) * 0.75);
      au.addColorStop(0, 'rgba(0,0,0,0)'); au.addColorStop(1, col);
      g.save(); g.globalAlpha = a * (0.08 + 0.16 * heat + 0.08 * pulse); g.fillStyle = au; g.fillRect(0, top, plotW, plotH); g.restore();
    }
    g.save(); g.globalAlpha = (0.65 + 0.3 * heat) * a; g.strokeStyle = hot ? hotStroke(g, c, x(run.s - i0), hx) : col;
    g.lineWidth = (hot ? 3.5 : 3) + (hot ? 5 : 2) * heat + 2 * pulse; g.lineCap = 'round'; g.lineJoin = 'round'; g.shadowColor = col; g.shadowBlur = still ? 0 : 12 + 22 * heat;
    g.beginPath();
    for (let i = run.s; i <= shownTo; i++) { const xx = x(i - i0), yy = y(S[i - i0][1]); i === run.s ? g.moveTo(xx, yy) : g.lineTo(xx, yy); }
    g.stroke(); g.restore();
    if (hot && !still && after <= 0) {   // sparks peel off the head, more of them the longer it runs
      run.trail = (run.trail || []).filter(s => now - s.t0 < 700);
      const want = Math.round(2 + 6 * heat);
      for (let q = 0; q < want; q++) run.trail.push({x: hx, y: hy, vx: -20 - Math.random() * 40, vy: (Math.random() - 0.7) * 50, t0: now - Math.random() * 120, seed: Math.floor(Math.random() * 997)});
      if (run.trail.length > 90) run.trail.splice(0, run.trail.length - 90);
      run.trail.forEach(s => { const tt = (now - s.t0) / 700; g.save(); g.globalAlpha = (1 - tt) * 0.9; burstBit(g, s.x + s.vx * tt, s.y + s.vy * tt, s.seed, 0.4 + heat, true, col, tt); g.restore(); });
    }
    const text = hot ? w(`▲ ${days}-day hot streak`, `🔥 ${days}-day streak`) : w(`▼ ${days}-day slide`, `❄ Cooling ${days} days`);
    const sb = pill(hx, hot ? hy - 40 - 8 * heat : hy + 14, text + (hot && days >= 10 ? ' ×' + Math.floor(days / 5) : ''), col, a, 1 + 0.35 * heat + 0.25 * pulse);
    if (hot) songLine(sb, run.song, col, a, false);
    if (hot && pulse > 0.6) wantZoom(0.015 + 0.03 * heat, hx, hy, 0);
  });
  // bursts, sized by the move
  p.fx = p.fx.filter(f => now - f.t0 < f.dur);
  p.fx.forEach(f => {
    const j = f.i - i0; if (j < 0 || j >= S.length) return;
    const m = f.m || 1, t = (now - f.t0) / f.dur, ox = x(j), oy = y(S[j][1]);
    const gain = f.kind === 'gain' || f.kind === 'gainS' || f.kind === 'streak' || f.kind === 'streakEnd', col = gain ? (music ? hotColor(c) : c.up) : c.down;
    const label = f.kind === 'gain' || f.kind === 'loss' || f.kind === 'gainS' || f.kind === 'lossS';
    if (m >= 1 && !still && now - f.t0 < 650 + 250 * m) {   // camera: push in fast, hold, ease out, with a shake that grows with the hit
      const a = (now - f.t0) / (650 + 250 * m), z = a < 0.15 ? a / 0.15 : a < 0.45 ? 1 : 1 - (a - 0.45) / 0.55, sh = a < 0.2 ? (1 - a / 0.2) * (1.5 + 2.5 * (m - 1)) : 0;
      wantZoom(Math.min(0.2, 0.05 + 0.07 * m) * z * z * (3 - 2 * z), ox, oy, sh);
    }
    g.save();
    if (m >= 1 && t < 0.35 && !still) {
      const strobe = music && skin === 'club';   // Club: a white strobe hit instead of a color wash
      g.globalAlpha = Math.min(0.3, (strobe ? 0.12 : 0.05) * m) * (1 - t / 0.35); g.fillStyle = strobe ? '#ffffff' : col; g.fillRect(0, top, plotW, plotH);
    }
    g.globalAlpha = Math.max(0, 1 - t); g.strokeStyle = col; g.lineWidth = 1 + 1.2 * Math.min(m, 2);   // a ring that opens out
    g.beginPath(); g.arc(ox, oy, 4 + 26 * Math.pow(m, 0.8) * Math.sqrt(t), 0, 7); g.stroke();
    if (m >= 1.6) { g.globalAlpha = Math.max(0, 1 - t * 1.4) * 0.6; g.beginPath(); g.arc(ox, oy, 4 + 44 * Math.pow(m, 0.8) * Math.sqrt(t), 0, 7); g.stroke(); }
    if (!still) {   // sparks: up and out for a gain, falling for a drop; more and faster the bigger the move
      const n = Math.round(4 + 11 * Math.min(m, 2.5));
      for (let q = 0; q < n; q++) {
        const r1 = ((f.seed + q * 37) % 101) / 101, r2 = ((f.seed * 3 + q * 53) % 89) / 89;
        const ang = gain ? -Math.PI * (0.1 + 0.8 * r1) : Math.PI * 2 * r1, sp = (18 + 40 * r2) * (0.6 + 0.5 * m);
        const px = ox + Math.cos(ang) * sp * t, py = oy + Math.sin(ang) * sp * t + (gain ? 10 : 70) * t * t;
        g.globalAlpha = Math.max(0, 1 - t) * 0.9; burstBit(g, px, py, q, m, gain, col, t);
      }
    }
    g.restore();
    if (f.kind === 'streakEnd') { pill(ox, oy - 34, w(`${f.label}-day streak ends`, `Streak over · ${f.label} days`), col, Math.max(0, 1 - t)); return; }
    if (!label) return;
    const fade = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
    if (m < 1) {   // small ones: the move in small type
      g.save(); g.font = `600 ${Math.round(9 + 3 * m)}px Geist, system-ui, sans-serif`; g.textAlign = 'center'; g.fillStyle = col; g.globalAlpha = 0.95 * fade;
      g.fillText(`${gain ? '▲' : '▼'} ${f.label}`, ox, gain ? oy - 12 - 10 * t : oy + 18 + 8 * t); g.restore();
      return;
    }
    const lift = gain ? -26 - 22 * t - 8 * (m - 1) : 12 + 18 * t;
    const word = m >= 2 ? (gain ? w('Moonshot', music && skin === 'casino' ? 'JACKPOT' : 'On fire') : w('Crash', 'Freefall')) : gain ? w('Rally', music ? 'Heating up' : 'Rally') : w('Selloff', 'Cooling');
    const bb = pill(ox, oy + lift, `${gain ? '▲' : '▼'} ${word} ${f.label}`, col, fade, Math.min(1.6, 0.85 + 0.3 * m));
    if (gain) songLine(bb, f.song, col, fade);
  });
  if (zoom) setZoom(p, zoom.z, zoom.ox, zoom.oy, zoom.sx, zoom.sy); else setZoom(p, 1, 0, 0);
}

// pointer: hover shows the day on both charts, drag zooms, wheel zooms, double-click resets
const chartIdx = (p, clientX) => { const G = geom(p), [i0, i1] = windowOf(p.data.series); return Math.floor((clientX - G.box.left) / (G.plotW / (i1 - i0 + 1))); };
panes.forEach(p => {
  const cv = p.cv;
  cv.addEventListener('pointerdown', e => {
    if (!p.data || e.button !== 0) return;
    if (split && p.k !== active) selectPane(p.k);
    stopReplay(false);
    drag = {p, x0: e.clientX - cv.getBoundingClientRect().left, x1: 0, moved: false, id: e.pointerId};
    drag.x1 = drag.x0;
  });
  cv.addEventListener('pointermove', e => {
    if (!p.data) return;
    const px = e.clientX - cv.getBoundingClientRect().left;
    if (drag && drag.p === p) {
      drag.x1 = px;
      if (Math.abs(drag.x1 - drag.x0) > 6 && !drag.moved) { drag.moved = true; cv.setPointerCapture(drag.id); }
      if (drag.moved) { redraw(); return; }
    }
    if (rp) return;
    let i = chartIdx(p, e.clientX);
    const [i0, i1] = windowOf(p.data.series);
    for (let q = -3; q <= 3; q++) { const r = p.data.series[i0 + i + q]; if (r && p.data.releases[r[0]]) { i += q; break; } }
    const r = p.data.series[Math.max(i0, Math.min(i1, i0 + i))];
    redraw(r && r[0]);
  });
  cv.addEventListener('pointerup', e => {
    if (!drag || drag.p !== p) return;
    const dd = drag; drag = null;
    if (!dd.moved) { redraw(); return; }
    const G = geom(p), [i0, i1] = windowOf(p.data.series), step = G.plotW / (i1 - i0 + 1);
    const a = Math.max(0, Math.floor(Math.min(dd.x0, dd.x1) / step)), b = Math.min(i1 - i0, Math.floor(Math.max(dd.x0, dd.x1) / step));
    if (b - a >= 3) setView(p.data.series[i0 + a][0], p.data.series[i0 + b][0]); else redraw();
  });
  cv.addEventListener('pointercancel', () => { drag = null; redraw(); });
  cv.addEventListener('pointerleave', () => { if (!drag && !rp) redraw(); });
  cv.addEventListener('dblclick', () => setRange(0));
  cv.addEventListener('wheel', e => {
    if (!p.data) return;
    stopReplay(false);
    e.preventDefault();
    const S = p.data.series, [i0, i1] = windowOf(S), n = S.length, wd = i1 - i0;
    const at = i0 + Math.max(0, Math.min(wd, chartIdx(p, e.clientX)));
    const nw = Math.max(14, Math.min(n - 1, Math.round(wd * (e.deltaY > 0 ? 1.2 : 0.83))));
    let a = Math.round(at - (at - i0) * nw / (wd || 1)); a = Math.max(0, Math.min(n - 1 - nw, a));
    setView(S[a][0], S[a + nw][0]);
  }, {passive: false});
});
$('chart-box').addEventListener('click', e => {
  const x = e.target.closest('[data-ov-x]');
  if (x) { removeOverlay(x.dataset.ovX, +x.dataset.pane); return; }
  const px = e.target.closest('.pane-x'); if (px) closeChart(+px.closest('.pane').dataset.pane);
});
$('split').addEventListener('click', () => addChart());

// overlay picker: type a ticker, or pick its genre or one of your top artists
const ovPop = $('ov-pop');
function drawOvSuggest() {
  const p = P(); if (!p.data) return;
  const have = new Set([p.data.meta.ticker, ...p.overlays.map(o => o.meta.ticker)]);
  const a = p.data.meta, picks = [];
  if (a.kind === 'artist' && a.index) picks.push(a.index);
  if (a.kind === 'artist' && a.region && M.byTicker[a.region]) picks.push(a.region);
  if (a.kind === 'index') picks.push(...(a.members || []).map(t => M.byTicker[t]).filter(Boolean).sort((x, y) => y.latest.price - x.latest.price).slice(0, 5).map(x => x.ticker));
  picks.push(...M.artists.filter(x => x.latest.tier !== 'delisted').sort((x, y) => y.latest.price - x.latest.price).slice(0, 8).map(x => x.ticker));
  const list = [...new Set(picks)].filter(t => !have.has(t)).slice(0, 8);
  $('ov-sug').innerHTML = list.map(t => `<button class="chip" data-ov-add="${esc(t)}">${esc(nameOf(M.byTicker[t]))}</button>`).join('');
  $('ov-note').textContent = p.overlays.length >= 6 ? 'That’s the most for one chart (6).' : split ? `Adds to chart ${active + 1}, the outlined one.` : '';
}
function toggleOv(open) {
  ovPop.hidden = !open; $('ov-add').setAttribute('aria-expanded', String(open));
  if (open) { drawOvSuggest(); $('ov-q').value = ''; $('ov-q').focus(); }
}
function pickOv(v) {
  v = v.trim().toLowerCase().replace(/^\$/, ''); if (!v) return;
  const all = [...M.indexes, ...M.etfs, ...M.regions, ...M.artists], t = v.split(' · ')[0];
  const hit = all.find(a => a.ticker.toLowerCase() === t) || all.find(a => a.name.toLowerCase() === v) || all.find(a => a.name.toLowerCase().startsWith(v)) || all.find(a => a.name.toLowerCase().includes(v));
  if (hit) addOverlay(hit.ticker).then(() => { $('ov-q').value = ''; drawOvSuggest(); });
}
$('ov-add').addEventListener('click', e => { e.stopPropagation(); toggleOv(ovPop.hidden); });
$('ov-q').addEventListener('change', e => pickOv(e.target.value));
$('ov-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pickOv(e.target.value); } if (e.key === 'Escape') toggleOv(false); });
ovPop.addEventListener('click', e => { const b = e.target.closest('[data-ov-add]'); if (b) addOverlay(b.dataset.ovAdd).then(drawOvSuggest); });
document.addEventListener('click', e => { if (!ovPop.hidden && !e.target.closest('.ov-wrap')) toggleOv(false); });

// ---------- range slider (brush) ----------
let brush = null;
function brushGeom() {
  const cv = $('brush'), box = cv.getBoundingClientRect(), n = cur.series.length;
  const [i0, i1] = windowIdx(), xs = i => (i / (n - 1)) * box.width;
  return {cv, box, n, i0, i1, xs, a: xs(i0), b: xs(i1)};
}
function drawBrush() {
  const B = brushGeom(), {cv, box, xs} = B, dpr = devicePixelRatio || 1, H = box.height;
  if (box.width < 20) return;
  cv.width = box.width * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const S = cur.series, maxP = Math.max(...S.map(r => r[1]), 0.1);
  g.fillStyle = cssColor('--panel'); g.fillRect(0, 0, box.width, H);
  g.strokeStyle = cssColor('--mute'); g.lineWidth = 1; g.beginPath();
  S.forEach((r, i) => { const yy = H - 4 - (r[1] / maxP) * (H - 8); i ? g.lineTo(xs(i), yy) : g.moveTo(xs(i), yy); });
  g.stroke();
  g.fillStyle = cssColor('--accent'); g.globalAlpha = 0.16; g.fillRect(B.a, 0, Math.max(2, B.b - B.a), H); g.globalAlpha = 1;
  g.strokeStyle = cssColor('--accent'); g.lineWidth = 1.5; g.strokeRect(B.a + 0.75, 0.75, Math.max(2, B.b - B.a) - 1.5, H - 1.5);
  g.fillStyle = cssColor('--accent');
  [B.a, B.b].forEach(x => g.fillRect(x - 2.5, H / 2 - 9, 5, 18));
}
function brushDates(i0, i1) {
  const S = cur.series, n = S.length;
  i0 = Math.max(0, Math.min(n - 8, Math.round(i0))); i1 = Math.max(i0 + 7, Math.min(n - 1, Math.round(i1)));
  setView(S[i0][0], S[i1][0]);
}
$('brush').addEventListener('pointerdown', e => {
  if (!cur) return;
  const B = brushGeom(), x = e.clientX - B.box.left, toI = px => px / B.box.width * (B.n - 1);
  let mode = Math.abs(x - B.a) < 12 ? 'left' : Math.abs(x - B.b) < 12 ? 'right' : x > B.a && x < B.b ? 'pan' : 'jump';
  if (mode === 'jump') { const w = B.i1 - B.i0, c = toI(x); brushDates(c - w / 2, c + w / 2); mode = 'pan'; }
  const B2 = brushGeom();
  brush = {mode, x0: x, i0: B2.i0, i1: B2.i1, toI};
  $('brush').setPointerCapture(e.pointerId);
  $('brush').style.cursor = 'grabbing';
});
$('brush').addEventListener('pointermove', e => {
  if (!brush) return;
  const x = e.clientX - $('brush').getBoundingClientRect().left, d = brush.toI(x) - brush.toI(brush.x0);
  if (brush.mode === 'pan') { const n = cur.series.length, w = brush.i1 - brush.i0; let a = brush.i0 + d; a = Math.max(0, Math.min(n - 1 - w, a)); brushDates(a, a + w); }
  if (brush.mode === 'left') brushDates(Math.min(brush.i0 + d, brush.i1 - 7), brush.i1);
  if (brush.mode === 'right') brushDates(brush.i0, Math.max(brush.i1 + d, brush.i0 + 7));
});
const endBrush = () => { brush = null; $('brush').style.cursor = 'grab'; };
$('brush').addEventListener('pointerup', endBrush);
$('brush').addEventListener('pointercancel', endBrush);

// ---------- node view (drawn when its tab is first opened, at its real size) ----------
let netDrawn = false;
function drawNetwork() {
  const svg = $('net'), W = svg.clientWidth || 800, H = svg.clientHeight || 300;
  if (W < 50 || H < 50) return;
  netDrawn = true;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const shown = [...M.artists].sort((a, b) => (b.latest.market_share_90 || 0) - (a.latest.market_share_90 || 0)).slice(0, 60);
  const nodes = shown.map((a, i) => ({
    t: a.ticker, name: a.name, g: a.index, genre: a.genre, color: idxColor[a.index] || COLORS[8],
    r: 5 + Math.sqrt(a.latest.market_share_90 || 0) * Math.min(W, H) / 7,
    x: W / 2 + Math.cos(i * 2.4) * W * 0.3, y: H / 2 + Math.sin(i * 2.4) * H * 0.3, vx: 0, vy: 0,
  }));
  const at = Object.fromEntries(nodes.map(n => [n.t, n]));
  const maxW = Math.max(...M.edges.map(e => e.weight), 1);
  const links = M.edges.filter(e => at[e.a] && at[e.b] && e.weight / maxW > 0.05).map(e => ({s: at[e.a], t: at[e.b], w: e.weight / maxW}));
  for (let step = 0; step < 400; step++) {
    const cool = 1 - step / 400;
    for (const a of nodes) for (const b of nodes) {
      if (a === b) continue;
      const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.01, d = Math.sqrt(d2), f = 1400 / d2;
      a.vx += dx / d * f; a.vy += dy / d * f;
    }
    for (const l of links) {
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, f = 0.006 * l.w;
      l.s.vx += dx * f; l.s.vy += dy * f; l.t.vx -= dx * f; l.t.vy -= dy * f;
    }
    for (const n of nodes) {
      n.vx += (W / 2 - n.x) * 0.008; n.vy += (H / 2 - n.y) * 0.02;
      n.x = Math.min(W - n.r - 4, Math.max(n.r + 4, n.x + n.vx * cool)); n.y = Math.min(H - n.r - 36, Math.max(n.r + 4, n.y + n.vy * cool));   // room at the bottom for the key
      n.vx *= 0.6; n.vy *= 0.6;
    }
  }
  svg.innerHTML =
    links.map(l => `<line x1="${l.s.x}" y1="${l.s.y}" x2="${l.t.x}" y2="${l.t.y}" stroke-width="${0.5 + l.w * 4}"/>`).join('') +
    nodes.map(n => `<g data-g="${esc(n.g)}"><circle data-t="${esc(n.t)}" cx="${n.x}" cy="${n.y}" r="${n.r}" fill="${n.color}" tabindex="0"${cur && cur.meta.ticker === n.t ? ' class="sel"' : ''}><title>${esc(n.name)} · ${esc(n.genre)}</title></circle>` +
      `<text x="${n.x}" y="${n.y + n.r + 12}" text-anchor="middle">${esc(n.t)}</text></g>`).join('');
  // the key: one row of genre chips, only the genres on the map, most artists first. Hover one to light up its artists.
  const count = {}; nodes.forEach(n => { count[n.g] = (count[n.g] || 0) + 1; });
  $('legend').innerHTML = M.indexes.filter(x => count[x.ticker]).sort((p, q) => count[q.ticker] - count[p.ticker])
    .map(x => `<span class="lg" data-g="${esc(x.ticker)}" tabindex="0"><i style="background:${idxColor[x.ticker]}"></i>${esc(x.genre)} <small>${count[x.ticker]}</small></span>`).join('');
}
// hovering a genre chip, or an artist, lights up that genre on the map and dims the rest
function netFocus(g) {
  $('net').classList.toggle('focus', !!g);
  $('net').querySelectorAll('g[data-g]').forEach(el => el.classList.toggle('hl', el.dataset.g === g));
  $('legend').querySelectorAll('.lg').forEach(el => el.classList.toggle('hl', el.dataset.g === g));
}
['pointerover', 'focusin'].forEach(ev => {
  $('legend').addEventListener(ev, e => { const c = e.target.closest('.lg'); netFocus(c ? c.dataset.g : null); });
  $('net').addEventListener(ev, e => { const c = e.target.closest('g[data-g]'); netFocus(c ? c.dataset.g : null); });
});
['pointerleave', 'focusout'].forEach(ev => { $('legend').addEventListener(ev, () => netFocus(null)); $('net').addEventListener(ev, () => netFocus(null)); });

// ---------- world markets: a tile map, the exchanges and currency pairs ----------
function drawWorld() {
  if (!M) return;
  const byC = {}, total = M.artists.reduce((s, a) => s + (a.latest.market_share_90 || 0), 0) || 1;
  for (const a of M.artists) {
    if (!a.country) continue;
    const c = byC[a.country] = byC[a.country] || {share: 0, n: 0, top: null};
    c.share += (a.latest.market_share_90 || 0) / total; c.n++;
    if (!c.top || (a.latest.market_share_90 || 0) > (c.top.latest.market_share_90 || 0)) c.top = a;
  }
  const max = Math.max(...Object.values(byC).map(c => c.share), 0.0001);
  const T = 30, G = 4, x0 = Math.min(...TILES.map(t => t.x)), W = (Math.max(...TILES.map(t => t.x)) - x0 + 1) * (T + G), H = (Math.max(...TILES.map(t => t.y)) + 1) * (T + G);
  const svg = $('map');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const regOf = c => (M.regions.find(r => r.countries.includes(c)) || {}).ticker;
  const curReg = cur && (isRegion(cur.meta) ? cur.meta.ticker : cur.meta.kind === 'artist' ? cur.meta.region : null);
  svg.innerHTML = TILES.map(t => {
    const px = (t.x - x0) * (T + G), py = t.y * (T + G), c = byC[t.c], reg = c && regOf(t.c);
    if (!c || !reg) return `<rect x="${px}" y="${py}" width="${T}" height="${T}" fill="var(--panel2)" opacity=".55"/><text class="off" x="${px + T / 2}" y="${py + T / 2 + 3}">${t.c}</text>`;
    const op = (0.3 + 0.7 * Math.sqrt(c.share / max)).toFixed(2);
    return `<rect class="on${reg === curReg ? ' sel' : ''}" data-t="${esc(reg)}" tabindex="0" x="${px}" y="${py}" width="${T}" height="${T}" fill="${idxColor[reg]}" fill-opacity="${op}">` +
      `<title>${esc(countryName(t.c))}: ${(c.share * 100).toFixed(1)}% of your listening, ${c.n} ${c.n === 1 ? 'artist' : 'artists'}. Most played: ${esc(c.top.name)}</title></rect>` +
      `<text x="${px + T / 2}" y="${py + T / 2 + 3}">${t.c}</text>`;
  }).join('');
  // exchanges, by share of listening
  const regShare = r => r.members.reduce((s, t) => s + (M.byTicker[t]?.latest.market_share_90 || 0), 0) / total;
  const regs = [...M.regions].sort((a, b) => regShare(b) - regShare(a));
  $('exchanges').innerHTML = regs.map(r => `<li><button data-t="${esc(r.ticker)}"><i style="background:${idxColor[r.ticker]}"></i>` +
    `<span>${MUSIC() ? `<b>${esc(r.city)}</b> <small>${esc(r.genre)}</small>` : `<b>$${esc(r.ticker)}</b> <small>${esc(r.city)}</small>`}</span>` +
    `<span>${(regShare(r) * 100).toFixed(0)}%</span><span class="${cls(r.latest.return_30)}">${pct(r.latest.return_30)}</span></button></li>`).join('') ||
    '<li class="meta">No artists with a home country yet</li>';
  // currency pairs: how much you listen to a region for every hour of your biggest one
  const base = regs[0], ago = (r, k) => r.series.length > k ? r.series[r.series.length - 1 - k][1] : null;
  const pairs = regs.slice(1, 6).filter(r => regShare(r) > 0).map(r => {
    const rate = regShare(r) / (regShare(base) || 1);
    const a0 = ago(r, 30), b0 = ago(base, 30), a1 = r.latest.level, b1 = base.latest.level;
    const chg = a0 > 0 && b0 > 0 && b1 > 0 ? (a1 / a0) / (b1 / b0) - 1 : null;
    return `<li><span class="pair"><span>${MUSIC() ? `${esc(r.city)} / ${esc(base.city)}` : `${esc(r.ticker)}/${esc(base.ticker)}`}</span>` +
      `<span><b>${rate.toFixed(3)}</b> <span class="${cls(chg)}">${pct(chg)}</span></span></span></li>`;
  });
  $('fx').innerHTML = pairs.join('') || '<li class="meta">Needs listening from two regions</li>';
  const missing = M.artists.filter(a => !a.country).length;
  $('world-note').innerHTML = (pairs.length ? `A pair is how many hours you spend with the first region for every hour with ${esc(MUSIC() ? base.city : base.ticker)}, with its 30-day change. ` : '') +
    (missing ? `${missing} ${missing === 1 ? 'artist has' : 'artists have'} no home country yet. ` : '') +
    (M.regions.length < 5 ? 'This market is mostly one or two regions. <button class="link" data-demo>Try a random listener</button> for a fuller map.' : '');
}
$('map').addEventListener('click', e => { const r = e.target.closest('rect.on'); if (r) openTicker(r.dataset.t); });
$('map').addEventListener('keydown', e => { const r = e.target.closest('rect.on'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTicker(r.dataset.t); } });

// ---------- release calendar (earnings days / drop days) ----------
function drawCalendar() {
  const list = M.releases || [], asOf = M.as_of;
  const up = list.filter(x => x.day > asOf).sort((a, b) => a.day.localeCompare(b.day)), past = list.filter(x => x.day <= asOf);
  const row = x => { const a = M.byTicker[x.ticker]; return `<li><time datetime="${esc(x.day)}">${esc(new Date(x.day + 'T12:00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric'}))}</time>` +
    `<span><button class="link" data-t="${esc(x.ticker)}">${esc(a ? a.name : x.ticker)}</button><small>${esc(x.title)} · ${esc((x.type || '').toLowerCase())}</small></span>` +
    `<span class="${cls(x.move_14)}">${x.day > asOf ? '' : pct(x.move_14)}</span></li>`; };
  let html = `<h3>${w('Upcoming earnings', 'Coming up')}</h3>` + (up.length ? `<ul>${up.map(row).join('')}</ul>` : `<span class="none">Nothing on the calendar. Add future release dates to data/releases.csv and they show up here.</span>`);
  if (past.length) {
    let year = '';
    html += `<h3>${w('Past earnings · price two weeks later', 'Past drops · heat two weeks later')}</h3>`;
    for (const x of past) {
      const y = x.day.slice(0, 4);
      if (y !== year) { html += `${year ? '</ul>' : ''}<h3>${y}</h3><ul>`; year = y; }
      html += row(x);
    }
    html += '</ul>';
  } else if (!list.length) html += `<span class="none">No release dates in this market.</span>`;
  $('cal').innerHTML = html;
}

// ---------- trading card: a picture of the open ticker, drawn in the current theme ----------
function drawCard() {
  if (!cur) return;
  const a = cur.meta, isIdx = a.kind === 'index', L = a.latest, S = cur.series;
  const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
  const g = cv.getContext('2d'), music = MUSIC();
  const col = v => cssColor(v);
  const line = cssColor(!music ? ((L.return_30 || 0) >= 0 ? '--up' : '--down') : '--accent');
  const display = getComputedStyle($('name')).fontFamily || 'Geist, sans-serif';
  const bodyFont = 'Geist, system-ui, sans-serif';
  g.fillStyle = col('--bg'); g.fillRect(0, 0, 1080, 1350);
  g.fillStyle = col('--panel'); g.fillRect(40, 40, 1000, 1270);
  g.fillStyle = line; g.fillRect(40, 40, 1000, 14);
  // the record with initials
  const cx = 170, cy = 210;
  g.fillStyle = col('--disc') || '#111'; g.beginPath(); g.arc(cx, cy, 105, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
  for (let r = 48; r < 102; r += 4) { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); }
  g.fillStyle = a.color || (isIdx ? idxColor[a.ticker] : idxColor[a.index]) || line; g.beginPath(); g.arc(cx, cy, 40, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.font = `700 28px ${bodyFont}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(initials(isIdx ? (a.genre || a.name) : a.name), cx, cy + 1);
  // name and line under it
  g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = col('--ink');
  let size = 72; g.font = `700 ${size}px ${display}`;
  while (g.measureText(a.name).width > 700 && size > 36) { size -= 4; g.font = `700 ${size}px ${display}`; }
  g.fillText(a.name, 310, 200);
  g.fillStyle = col('--mute'); g.font = `500 30px ${bodyFont}`;
  const sub = isIdx ? `${isRegion(a) ? '$' + a.ticker + ' · exchange' : '$' + a.ticker + ' · ' + w('index', 'genre')}`
    : `${a.ticker} · ${a.genre}${a.country ? ' · ' + flag(a.country) + ' ' + countryName(a.country) : ''}`;
  g.fillText(sub, 310, 250);
  // the number
  const heat = isIdx ? L.level : L.price;
  g.fillStyle = col('--ink'); g.font = `700 120px ${display}`; g.fillText(pz(heat), 80, 450);
  const wNum = g.measureText(pz(heat)).width;
  g.font = `500 32px ${bodyFont}`; g.fillStyle = col('--mute');
  g.fillText(music ? 'heat' : (isIdx ? 'level' : 'price'), 96 + wNum, 450);
  g.fillStyle = (L.return_30 || 0) >= 0 ? col('--up') : col('--down'); g.font = `700 44px ${bodyFont}`;
  g.fillText(`${pct(L.return_30)} in 30 days`, 80, 510);
  // chart: the last six months
  const R = S.slice(-182), maxP = Math.max(...R.map(r => r[1]), 0.1), minP = isIdx ? Math.min(...R.map(r => r[1])) : 0;
  const X = i => 80 + i * (920 / Math.max(1, R.length - 1)), Y = p => 950 - ((p - minP) / (maxP - minP || 1)) * 360;
  g.strokeStyle = col('--line'); g.lineWidth = 2;
  for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(80, 590 + k * 90); g.lineTo(1000, 590 + k * 90); g.stroke(); }
  g.beginPath(); R.forEach((r, i) => i ? g.lineTo(X(i), Y(r[1])) : g.moveTo(X(i), Y(r[1]))); g.lineTo(X(R.length - 1), 950); g.lineTo(80, 950); g.closePath();
  g.globalAlpha = 0.18; g.fillStyle = line; g.fill(); g.globalAlpha = 1;
  g.beginPath(); R.forEach((r, i) => i ? g.lineTo(X(i), Y(r[1])) : g.moveTo(X(i), Y(r[1]))); g.strokeStyle = line; g.lineWidth = 6; g.lineJoin = 'round'; g.stroke();
  g.fillStyle = col('--mute'); g.font = `500 24px ${bodyFont}`; g.fillText('Last 6 months', 80, 990);
  // stats
  const yr = S.slice(-365).map(r => r[1]);
  const stats = isIdx ? [[w('Members', 'Artists'), a.members.length], [w('52-week high', 'Peak this year'), pz(Math.max(...yr))], [w('30-day VWAP', '30-day average'), pz(L.vwap_30)],
                         ['Top', (topOf(a.members) || {}).name || '–'], [w('Active', 'Playing'), L.members], ['As of', fmtDay(M.as_of)]]
    : [[w('52-week high', 'Peak this year'), pz(Math.max(...yr))], [w('30-day VWAP', '30-day average'), pz(L.vwap_30)], [w('Short interest', 'Skip rate'), L.short_interest_30 == null ? '–' : Math.round(L.short_interest_30 * 100) + '%'],
       [w('Market share', 'Share of listening'), L.market_share_90 == null ? '–' : (L.market_share_90 * 100).toFixed(1) + '%'], [w('Tier', 'Status'), tierName(L.tier)], [w('Trading since', 'Since'), fmtDay(a.first_day)]];
  stats.forEach(([k, v], i) => {
    const sx = 80 + (i % 3) * 310, sy = 1070 + Math.floor(i / 3) * 110;
    g.fillStyle = col('--mute'); g.font = `500 24px ${bodyFont}`; g.fillText(k, sx, sy);
    g.fillStyle = col('--ink'); g.font = `700 36px ${bodyFont}`;
    let t = String(v); while (g.measureText(t).width > 290 && t.length > 4) t = t.slice(0, -2) + '…';
    g.fillText(t, sx, sy + 46);
  });
  g.fillStyle = line; g.font = `700 30px ${bodyFont}`; g.fillText('.oRotation', 80, 1285);
  g.fillStyle = col('--mute'); g.font = `500 24px ${bodyFont}`; g.textAlign = 'right'; g.fillText('rotation.ideo.cam', 1000, 1285);
  try {
    const url = cv.toDataURL('image/png');
    $('card-img').src = url; $('card-save').href = url; $('card-save').download = `${a.ticker.toLowerCase()}-rotation-card.png`;
  } catch (e) { $('card-img').alt = 'Could not draw the card in this browser.'; }
  $('card-dlg').showModal();
}
$('card-open').addEventListener('click', drawCard);
$('card-close').addEventListener('click', () => $('card-dlg').close());

// ---------- year in review ----------
async function loadAllArtists() {
  const need = M.artists.filter(a => !cache[a.ticker]);
  await Promise.all(need.map(a => fetch(`data/artists/${encodeURIComponent(a.ticker)}.json`).then(r => r.json()).then(d => { cache[a.ticker] = d; }).catch(() => {})));
}
async function drawRecap(year) {
  const box = $('recap');
  box.innerHTML = '<p class="meta">Adding up your year…</p>';
  await loadAllArtists();
  const inY = d => d.startsWith(year), prevY = String(+year - 1);
  const eco = M.economy.filter(r => inY(r[0])), hours = eco.reduce((s, r) => s + r[1], 0) / 60;
  const prevHours = M.economy.filter(r => r[0].startsWith(prevY)).reduce((s, r) => s + r[1], 0) / 60;
  const months = {}; eco.forEach(r => { const k = r[0].slice(0, 7); months[k] = (months[k] || 0) + r[1]; });
  const bestMonth = Object.entries(months).sort((p, q) => q[1] - p[1])[0];
  const per = M.artists.map(a => {
    const S = (cache[a.ticker] || {}).series || [];
    let mins = 0, plays = 0, best = null, worst = null, skipSum = 0, skipN = 0;
    S.forEach((r, i) => {
      if (!inY(r[0])) return;
      mins += r[4] || 0; plays += r[2] || 0;
      if (r[5] != null) { skipSum += r[5]; skipN++; }
      const old = S[i - 30];
      if (old && old[1] >= 2) {
        const ch = r[1] / old[1] - 1;
        if (!best || ch > best.ch) best = {ch, day: r[0]};
        if (r[1] >= 0.3 && (!worst || ch < worst.ch)) worst = {ch, day: r[0]};   // ignore falls all the way to silence
      }
    });
    return {a, mins, plays, best, worst, skip: skipN >= 60 ? skipSum / skipN : null};
  });
  const played = per.filter(p => p.mins > 0);
  if (!played.length) { box.innerHTML = '<p class="meta">No listening in that year.</p>'; return; }
  const top = [...played].sort((p, q) => q.mins - p.mins).slice(0, 5);
  const run = played.filter(p => p.best).sort((p, q) => q.best.ch - p.best.ch)[0];
  const drop = played.filter(p => p.worst).sort((p, q) => p.worst.ch - q.worst.ch)[0];
  const fresh = played.filter(p => p.a.first_day.startsWith(year)).sort((p, q) => q.mins - p.mins);
  const sumBy = key => { const t = {}; played.forEach(p => { const k = key(p.a); if (k) t[k] = (t[k] || 0) + p.mins; }); return Object.entries(t).sort((p, q) => q[1] - p[1]); };
  const genres = sumBy(a => a.genre), regionsBy = sumBy(a => a.region);
  const skipper = played.filter(p => p.skip != null).sort((p, q) => q.skip - p.skip)[0];
  const artistBtn = a => `<button data-t="${esc(a.ticker)}">${esc(a.name)}</button>`;
  const monthName = k => new Date(k + '-15T12:00:00').toLocaleDateString(undefined, {month: 'long'});
  const partial = M.as_of.startsWith(year) && M.as_of.slice(5) < '12-31';
  const card = (title, body) => `<section><h3>${title}</h3>${body}</section>`;
  box.innerHTML = [
    card(partial ? `Hours so far in ${year}` : `Hours in ${year}`, `<div class="big">${Math.round(hours).toLocaleString()}</div>` +
      (prevHours ? `<p class="meta"><span class="${cls(hours / prevHours - 1)}">${pct(hours / prevHours - 1)}</span> vs ${prevY}${partial ? ' (whole year)' : ''}</p>` : '')),
    card('Most played', `<ol>${top.map(p => `<li>${artistBtn(p.a)} <small>${Math.round(p.mins / 60)} h</small></li>`).join('')}</ol>`),
    bestMonth ? card('Biggest month', `<div class="big">${monthName(bestMonth[0])}</div><p class="meta">${Math.round(bestMonth[1] / 60)} hours</p>`) : '',
    run ? card(w('Biggest run', 'Hottest run'), `<div class="big up">${pct(run.best.ch)}</div><p class="meta">${artistBtn(run.a)} in 30 days, to ${esc(fmtDay(run.best.day))}</p>`) : '',
    drop && drop.worst.ch < 0 ? card(w('Biggest drop', 'Coldest stretch'), `<div class="big down">${pct(drop.worst.ch)}</div><p class="meta">${artistBtn(drop.a)} in 30 days, to ${esc(fmtDay(drop.worst.day))}</p>`) : '',
    card(w('New listings', 'New in your rotation'), `<div class="big">${fresh.length}</div>` + (fresh.length ? `<ol>${fresh.slice(0, 5).map(p => `<li>${artistBtn(p.a)} <small>${Math.round(p.mins / 60)} h</small></li>`).join('')}</ol>` : '<p class="meta">No first-timers this year.</p>')),
    genres.length ? card('Top genre', `<div class="big">${esc(genres[0][0])}</div><p class="meta">${Math.round(genres[0][1] / 60)} hours${genres[1] ? `, then ${esc(genres[1][0])}` : ''}</p>`) : '',
    regionsBy.length ? card('Top region', `<div class="big">${esc((M.byTicker[regionsBy[0][0]] || {}).city || regionsBy[0][0])}</div><p class="meta">${esc((M.byTicker[regionsBy[0][0]] || {}).genre || '')} · ${Math.round(regionsBy[0][1] / 60)} hours</p>`) : '',
    skipper ? card(w('Most shorted', 'Most skipped'), `<div class="big">${Math.round(skipper.skip * 100)}%</div><p class="meta">of ${artistBtn(skipper.a)} tracks skipped, on average</p>`) : '',
  ].join('');
}
$('recap-open').addEventListener('click', () => {
  if (!M) return;
  const years = [...new Set(M.economy.filter(r => r[1] > 0).map(r => r[0].slice(0, 4)))].sort().reverse();
  $('recap-year').innerHTML = years.map(y => `<option>${y}</option>`).join('');
  $('recap-dlg').showModal();
  drawRecap(years[0]);
});
$('recap-year').addEventListener('change', e => drawRecap(e.target.value));
$('recap-close').addEventListener('click', () => $('recap-dlg').close());
$('recap').addEventListener('click', e => { if (e.target.closest('button[data-t]')) $('recap-dlg').close(); });

// ---------- replay: draws the selected range in from its first day to its last ----------
// Whatever range is showing (1M, 3M, 6M, 1Y, All, or one you dragged) is what plays. The axis stays fixed
// so the line climbs and falls inside it. About 8 seconds for a month, 20 for a year, 45 at most, at 1x.
const SPEEDS = [0.5, 1, 2];
let speed = SPEEDS.includes(store.get('speed')) ? store.get('speed') : 1, rp = null, fxRaf = 0;
const speedLabel = () => (speed === 0.5 ? '½' : speed) + '×';
$('speed').textContent = speedLabel();
$('speed').addEventListener('click', () => {
  speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; store.set('speed', speed);
  $('speed').textContent = speedLabel(); $('speed').title = `Replay speed: ${speedLabel()}`;
});
function stopReplay(finish = true) {
  cancelAnimationFrame(fxRaf); fxRaf = 0;
  panes.forEach(p => { p.fx = []; });
  if (!rp) return;
  cancelAnimationFrame(rp.raf); rp = null;
  $('replay').setAttribute('aria-pressed', 'false'); $('replay').textContent = '▶ Replay';
  redraw();
}
function startReplay() {
  if (!cur) return;
  const live = shownPanes().filter(p => p.data);
  const spans = live.map(p => { const [a, b] = windowOf(p.data.series); return [p.data.ms[a], p.data.ms[b]]; });
  const t0 = Math.min(...spans.map(s => s[0])), t1 = Math.max(...spans.map(s => s[1]));
  if (!(t1 > t0)) return;
  const days = (t1 - t0) / 864e5;
  live.forEach(p => { Object.assign(p, findEvents(p)); p.fired = new Set(); p.fx = []; });
  rp = {t0, t1, t: t0, dur: Math.min(45, Math.max(8, 7 + days * 0.035)) * 1000, last: performance.now(), raf: 0};
  $('replay').setAttribute('aria-pressed', 'true'); $('replay').textContent = '■ Stop';
  rp.raf = requestAnimationFrame(replayTick);
}
function replayTick(now) {
  if (!rp) return;
  const dt = Math.min(100, Math.max(0, now - rp.last)); rp.last = now;
  const since = rp.hit ? now - rp.hit : 1e9, len = rp.hitLen || 700, floor = rp.hitFloor || 0.08;
  const slow = since < len ? floor + (1 - floor) * Math.pow(since / len, 2) : 1;
  rp.t = Math.min(rp.t1, rp.t + (rp.t1 - rp.t0) * dt * speed * slow / rp.dur);
  shownPanes().forEach(p => (p.events || []).forEach((e, j) => { if (e.ms <= rp.t && !p.fired.has(j)) { p.fired.add(j); spawnFx(p, e, now); } }));
  shownPanes().forEach(p => drawChart(p, null));
  if (rp.t < rp.t1) { rp.raf = requestAnimationFrame(replayTick); return; }
  // done: the full range stays on screen; let the last sparks finish
  rp = null;
  $('replay').setAttribute('aria-pressed', 'false'); $('replay').textContent = '▶ Replay';
  const settle = () => {
    shownPanes().forEach(p => drawChart(p, null));
    if (shownPanes().some(p => p.fx.length)) fxRaf = requestAnimationFrame(settle); else { fxRaf = 0; redraw(); }
  };
  fxRaf = requestAnimationFrame(settle);
}
$('replay').addEventListener('click', () => rp ? stopReplay(true) : startReplay());

// ---------- heatmap: boxes sized by share of listening, colored by 30-day change ----------
let hmGroup = 'genre';
function squarify(items, x, y, w, h) {   // items: [{v}], returns [{item, x, y, w, h}]
  const out = [], total = items.reduce((s, i) => s + i.v, 0);
  if (!total || w <= 0 || h <= 0) return out;
  const scale = (w * h) / total, rest = items.map(i => ({item: i, a: i.v * scale})).sort((p, q) => q.a - p.a);
  const worst = (row, side) => { const s = row.reduce((t, r) => t + r.a, 0), mx = Math.max(...row.map(r => r.a)), mn = Math.min(...row.map(r => r.a)); return Math.max(side * side * mx / (s * s), (s * s) / (side * side * mn)); };
  while (rest.length) {
    const side = Math.min(w, h), row = [rest.shift()];
    while (rest.length && worst([...row, rest[0]], side) <= worst(row, side)) row.push(rest.shift());
    const s = row.reduce((t, r) => t + r.a, 0);
    if (w >= h) { const cw = s / h; let yy = y; for (const r of row) { const ch = r.a / cw; out.push({item: r.item, x, y: yy, w: cw, h: ch}); yy += ch; } x += cw; w -= cw; }
    else { const ch = s / w; let xx = x; for (const r of row) { const cw = r.a / ch; out.push({item: r.item, x: xx, y, w: cw, h: ch}); xx += cw; } y += ch; h -= ch; }
  }
  return out;
}
function heatColor(r) {   // red through grey to green, like a market map
  if (r == null) return 'color-mix(in srgb,var(--mute) 45%,var(--panel2))';
  const k = Math.max(-1, Math.min(1, r / 0.6)), pctMix = Math.round(25 + Math.abs(k) * 70);
  return `color-mix(in srgb,var(${k >= 0 ? '--up' : '--down'}) ${pctMix}%,#3a3f4a)`;
}
// Boxes are placed in percentages, so while a module is being resized they simply stretch with it;
// the layout is worked out again once the size settles. Boxes are reused by ticker, so regrouping
// slides them to their new places instead of redrawing everything.
let hmSize = '';
function drawHeatmap(animate = false) {
  const box = $('hm'), pane = $('pane-heat'), W = Math.floor(pane.clientWidth), H = Math.floor(pane.clientHeight);
  if (W < 50 || H < 50 || !M) return;
  hmSize = W + 'x' + H;
  const live = M.artists.filter(a => (a.latest.market_share_90 || 0) > 0);
  const keyOf = a => hmGroup === 'genre' ? a.index : hmGroup === 'region' ? (a.region || '—') : 'all';
  const groups = {};
  live.forEach(a => (groups[keyOf(a)] = groups[keyOf(a)] || []).push({v: a.latest.market_share_90, a}));
  const gItems = Object.entries(groups).map(([k, list]) => ({v: list.reduce((t, i) => t + i.v, 0), k, list})).sort((p, q) => q.v - p.v || p.k.localeCompare(q.k));
  const cells = [], frames = [];
  if (hmGroup === 'none') squarify(gItems[0] ? gItems[0].list : [], 0, 0, W, H).forEach(c => cells.push(c));
  else squarify(gItems, 0, 0, W, H).forEach(g => {
    const k = g.item.k, ix = M.byTicker[k];
    frames.push({k, x: g.x, y: g.y, w: g.w, h: g.h, label: ix ? (MUSIC() ? (isRegion(ix) ? ix.city : ix.genre) : '$' + ix.ticker + ' ' + (isRegion(ix) ? ix.city : ix.genre)) : 'No country'});
    squarify(g.item.list, 0, 0, Math.max(0, g.w - 2), Math.max(0, g.h - 17)).forEach(c => cells.push({...c, x: c.x + g.x + 1, y: c.y + g.y + 16}));
  });
  const P = (v, of) => (v / of * 100).toFixed(4) + '%';
  const place = (el, r) => { el.style.left = P(r.x, W); el.style.top = P(r.y, H); el.style.width = P(r.w, W); el.style.height = P(r.h, H); };
  box.classList.toggle('anim', animate);
  const have = new Map([...box.children].map(el => [el.dataset.key, el]));
  const keep = new Set();
  frames.forEach(f => {
    const key = 'g:' + f.k; let el = have.get(key);
    if (!el) { el = document.createElement('div'); el.className = 'hm-group'; el.dataset.key = key; el.innerHTML = '<span></span>'; box.prepend(el); }
    el.firstChild.textContent = f.label; place(el, f); keep.add(key);
  });
  cells.forEach(c => {
    const a = c.item.a, key = 'a:' + a.ticker; let el = have.get(key);
    if (!el) {
      el = document.createElement('div'); el.className = 'hm-cell'; el.dataset.key = key; el.dataset.t = a.ticker;
      el.setAttribute('role', 'listitem'); el.tabIndex = 0; el.innerHTML = '<b></b><small></small>'; box.append(el);
    }
    el.classList.toggle('tiny', c.w < 46 || c.h < 30);
    el.classList.toggle('sel', !!cur && cur.meta.ticker === a.ticker);
    el.style.background = heatColor(a.latest.return_30);
    el.title = `${a.name}: ${((a.latest.market_share_90 || 0) * 100).toFixed(1)}% of your listening, ${pct(a.latest.return_30)} in 30 days`;
    el.firstChild.textContent = MUSIC() ? a.name : a.ticker;
    el.lastChild.textContent = pct(a.latest.return_30);
    place(el, c); keep.add(key);
  });
  have.forEach((el, key) => { if (!keep.has(key)) el.remove(); });
  if (animate) setTimeout(() => box.classList.remove('anim'), 400);
}
function markHeatmap() {   // opening a ticker only moves the highlight
  document.querySelectorAll('#hm .hm-cell').forEach(el => el.classList.toggle('sel', !!cur && el.dataset.t === cur.meta.ticker));
}
let hmTimer = 0;
new ResizeObserver(() => {
  clearTimeout(hmTimer);
  hmTimer = setTimeout(() => {
    const pane = $('pane-heat');
    if (!M || pane.hidden || Math.floor(pane.clientWidth) + 'x' + Math.floor(pane.clientHeight) === hmSize) return;
    drawHeatmap();
  }, 140);
}).observe($('pane-heat'));
document.querySelectorAll('[data-hm]').forEach(b => b.addEventListener('click', () => {
  hmGroup = b.dataset.hm; document.querySelectorAll('[data-hm]').forEach(o => o.classList.toggle('on', o === b)); drawHeatmap(true);
}));
$('hm').addEventListener('click', e => { const c = e.target.closest('.hm-cell'); if (c) openTicker(c.dataset.t); });
$('hm').addEventListener('keydown', e => { const c = e.target.closest('.hm-cell'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTicker(c.dataset.t); } });

// ---------- watchlist (the one panel that stays put) ----------
const wlTabs = [...document.querySelectorAll('#left [data-wl]')];
wlTabs.forEach(b => b.addEventListener('click', () => { wlKind = b.dataset.wl; wlTabs.forEach(o => o.setAttribute('aria-selected', o === b)); drawWatchlist(); }));
document.querySelectorAll('.wl-cols [data-sort]').forEach(b => b.addEventListener('click', () => {
  wlSort = wlSort === b.dataset.sort ? 'default' : b.dataset.sort; store.set('wlSort', wlSort); drawWatchlist();
}));
$('wl-filter').addEventListener('input', e => { wlFilter = e.target.value.trim(); drawWatchlist(); });
$('wl').addEventListener('click', e => { const q = e.target.closest('.quiet-tog'); if (q) { if (q.hasAttribute('data-pass')) wlPassOpen = !wlPassOpen; else wlQuietOpen = !wlQuietOpen; drawWatchlist(); } });
$('wl').addEventListener('click', e => { const li = e.target.closest('li[data-t]'); if (li) openTicker(li.dataset.t); });
$('wl').addEventListener('keydown', e => {
  const items = [...$('wl').querySelectorAll('li[data-t]')], i = items.findIndex(li => li.dataset.t === cur?.meta.ticker);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const next = items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (next) { openTicker(next.dataset.t).then(() => next.focus()); }
  }
});

const app = $('app'), root = document.documentElement;
const widths = {lw: store.get('lw') || 280};
const applySizes = () => { root.style.setProperty('--lw', widths.lw + 'px'); };
applySizes();
if (store.get('leftClosed')) app.classList.add('left-closed');

function closeDrawers() { app.classList.remove('left-open'); $('backdrop').hidden = true; }
function toggleSide(side) {
  if (narrow()) {
    const open = !app.classList.contains(side + '-open');
    closeDrawers();
    if (open) { app.classList.add(side + '-open'); $('backdrop').hidden = false; }
    return;
  }
  const closed = app.classList.toggle(side + '-closed');
  store.set(side + 'Closed', closed);
  redraw();
}
// the three-line button opens the menu: watchlist, charts, theme, layouts and the rest
const sideMenu = $('side-menu');
function syncMenu() {
  $('m-wl').checked = narrow() ? app.classList.contains('left-open') : !app.classList.contains('left-closed');
  $('m-charts').value = String(nCharts);
  $('m-skin').value = skin;
  $('m-charts-row').hidden = narrow();
}
function openMenu(open) {
  sideMenu.hidden = !open; $('menu-bg').hidden = !open;
  $('left-toggle').setAttribute('aria-expanded', String(open));
  if (open) { syncMenu(); sideMenu.querySelector('input, button').focus(); } else $('left-toggle').focus({preventScroll: true});
}
$('left-toggle').addEventListener('click', () => openMenu(sideMenu.hidden));
$('menu-close').addEventListener('click', () => openMenu(false));
$('menu-bg').addEventListener('click', () => openMenu(false));
$('m-wl').addEventListener('change', () => { if (narrow()) openMenu(false); toggleSide('left'); syncMenu(); });
$('m-charts').addEventListener('change', e => { openMenu(false); setCharts(+e.target.value); });
$('m-ov').addEventListener('click', () => { openMenu(false); if (!board.mods.chart.open) setOpen('chart', true); setTimeout(() => toggleOv(true), 0); });
$('m-skin').addEventListener('change', e => { skin = e.target.value; store.set('skin', skin); applyMode(); });
$('m-recap').addEventListener('click', () => { openMenu(false); $('recap-open').click(); });
$('m-own').addEventListener('click', () => { openMenu(false); $('own-dlg').showModal(); });
sideMenu.addEventListener('click', e => { if (e.target.closest('[data-preset]')) setTimeout(syncMenu, 0); if (e.target.closest('[data-preset]')) openMenu(false); });
$('m-own2').addEventListener('click', () => { openMenu(false); $('own-dlg').showModal(); });
sideMenu.addEventListener('click', e => { if (e.target.closest('[data-demo]')) openMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sideMenu.hidden) openMenu(false); });
$('backdrop').addEventListener('click', closeDrawers);

(function makeResizer(el) {
  let startPos, startSize;
  const max = () => Math.min(520, innerWidth * 0.4), min = 200;
  el.addEventListener('pointerdown', e => { startPos = e.clientX; startSize = widths.lw; el.setPointerCapture(e.pointerId); el.classList.add('drag'); });
  el.addEventListener('pointermove', e => {
    if (startPos == null) return;
    widths.lw = Math.max(min, Math.min(max(), startSize + e.clientX - startPos)); applySizes(); redraw();
  });
  const end = () => { if (startPos == null) return; startPos = null; el.classList.remove('drag'); store.set('lw', widths.lw); refreshAll(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', e => {
    const k = {ArrowLeft: -1, ArrowRight: 1}[e.key];
    if (!k) return;
    e.preventDefault(); widths.lw = Math.max(min, Math.min(max(), widths.lw + k * 20)); applySizes(); store.set('lw', widths.lw); redraw();
  });
  el.addEventListener('dblclick', () => toggleSide('left'));
})($('left-resize'));

// ---------- workspace board: modules on a 24 x 24 grid that you drag, resize, pop out, maximize or close ----------
const GRID = 24;
const MODS = ['chart', 'news', 'heat', 'world', 'net', 'details', 'movers', 'cal', 'about'];
const MOD_NAMES = {chart: ['Chart', 'Chart'], news: ['News', 'The feed'], heat: ['Heatmap', 'Heatmap'], world: ['World', 'World'], net: ['Network', 'Back to back'],
                   details: ['Details', 'Details'], movers: ['Movers', 'Charts'], cal: ['Earnings', 'Drop days'], about: ['About', 'About']};
const PRESETS = {   // [x, y, w, h] in grid cells
  trading: {chart: [0, 0, 16, 15], details: [16, 0, 8, 11], movers: [16, 11, 8, 13], news: [0, 15, 9, 9], heat: [9, 15, 7, 9]},
  chart: {chart: [0, 0, 18, 24], details: [18, 0, 6, 12], news: [18, 12, 6, 12]},
  research: {chart: [0, 0, 12, 12], heat: [12, 0, 12, 12], world: [0, 12, 9, 12], news: [9, 12, 8, 12], cal: [17, 12, 7, 12]},
  all: {chart: [0, 0, 10, 12], heat: [10, 0, 8, 12], details: [18, 0, 6, 12], news: [0, 12, 6, 12], world: [6, 12, 7, 6], net: [6, 18, 7, 6],
        movers: [13, 12, 5, 12], cal: [18, 12, 6, 6], about: [18, 18, 6, 6]},
};
const presetLayout = name => ({
  mods: Object.fromEntries(MODS.map(k => { const p = PRESETS[name][k]; return [k, p ? {x: p[0], y: p[1], w: p[2], h: p[3], open: true} : {x: 4, y: 4, w: 8, h: 10, open: false}]; })),
  z: [...MODS],
});
let board = store.get('board');
if (!board || !board.mods || !Array.isArray(board.z) || MODS.some(k => !board.mods[k])) board = presetLayout('trading');
const fixOrder = () => {   // the stacked order on a phone: every module once
  const o = Array.isArray(board.order) ? board.order.filter((k, i, a) => MODS.includes(k) && a.indexOf(k) === i) : [];
  board.order = o.concat(MODS.filter(k => !o.includes(k)));
};
fixOrder();
const saveBoard = () => store.set('board', board);
const modEl = k => $('mod-' + k), bodyEl = k => modEl(k).querySelector('.mod-body');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function placeMod(k) {
  const el = modEl(k), m = board.mods[k], phone = narrow(), col = phone && !!m.col;
  el.hidden = !m.open;
  bodyEl(k).hidden = !m.open || col;   // the rest of the page checks a module's body to know whether it's showing
  el.classList.toggle('collapsed', col);
  el.style.order = phone ? String(board.order.indexOf(k)) : '';
  const x = el.querySelector('[data-act=close]'), nm = MOD_NAMES[k][MUSIC() ? 1 : 0];
  x.textContent = phone ? (col ? '▸' : '▾') : '✕';
  x.title = phone ? (col ? 'Expand' : 'Collapse') : 'Close';
  x.setAttribute('aria-label', `${phone ? (col ? 'Expand' : 'Collapse') : 'Close'} ${nm}`);
  x.setAttribute('aria-expanded', phone ? String(!col) : '');
  if (!phone) x.removeAttribute('aria-expanded');
  el.classList.toggle('floating', !!m.float);
  el.classList.toggle('maxed', !!m.max && !m.float);
  if (m.float) Object.assign(el.style, {left: m.float.l + 'px', top: m.float.t + 'px', width: m.float.w + 'px', height: m.float.h + 'px'});
  else Object.assign(el.style, {left: `calc(${(m.x / GRID * 100).toFixed(3)}% + 3px)`, top: `calc(${(m.y / GRID * 100).toFixed(3)}% + 3px)`,
                                width: `calc(${(m.w / GRID * 100).toFixed(3)}% - 6px)`, height: `calc(${(m.h / GRID * 100).toFixed(3)}% - 6px)`});
  el.style.zIndex = String((m.float ? 50 : m.max ? 40 : 1) + board.z.indexOf(k));
  const pop = el.querySelector('[data-act=pop]'), mx = el.querySelector('[data-act=max]');
  pop.textContent = m.float ? '⤓' : '⧉'; pop.title = m.float ? 'Put back on the board' : 'Pop out';
  mx.textContent = m.max ? '⤡' : '⤢'; mx.title = m.max ? 'Restore' : 'Maximize';
}
function refreshMod(k) {
  if (!M || !board.mods[k].open || bodyEl(k).hidden) return;   // closed, or folded on a phone
  requestAnimationFrame(() => {
    if (k === 'chart') redraw();
    if (k === 'heat') drawHeatmap();
    if (k === 'world') drawWorld();
    if (k === 'net') drawNetwork();
    if (k === 'cal') drawCalendar();
    if (k === 'news') drawNews();
  });
}
function refreshAll() { MODS.forEach(refreshMod); }
function front(k) { board.z = board.z.filter(x => x !== k).concat(k); MODS.forEach(placeMod); }
function setOpen(k, open) {
  const m = board.mods[k]; m.open = open;
  if (!open) { m.max = false; m.float = null; } else m.col = false;
  if (open) front(k); else placeMod(k);
  saveBoard(); drawModList(); refreshMod(k);
}
function layoutBoard() { MODS.forEach(placeMod); drawModList(); }
function drawModList() {
  const html = MODS.map(k => `<label><input type="checkbox" data-mod-toggle="${k}"${board.mods[k].open ? ' checked' : ''}> ${MOD_NAMES[k][MUSIC() ? 1 : 0]}</label>`).join('');
  $('mod-list').innerHTML = html; $('m-mods').innerHTML = html;
}
['mod-list', 'm-mods'].forEach(id => $(id).addEventListener('change', e => { const c = e.target.closest('[data-mod-toggle]'); if (c) setOpen(c.dataset.modToggle, c.checked); }));
document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
  board = presetLayout(b.dataset.preset); fixOrder(); saveBoard(); layoutBoard(); refreshAll();
}));
matchMedia('(max-width: 900px)').addEventListener('change', () => { markPanes(); MODS.forEach(placeMod); refreshAll(); drawWho(lastWho); });
const menu = $('layout-menu');
$('layout-open').addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; $('layout-open').setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) drawModList(); });
document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('.menu-wrap')) { menu.hidden = true; $('layout-open').setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !$('side-menu').hidden) return;
  if (!menu.hidden) { menu.hidden = true; $('layout-open').setAttribute('aria-expanded', 'false'); return; }
  const k = MODS.find(x => board.mods[x].max);
  if (k) { board.mods[k].max = false; placeMod(k); saveBoard(); refreshMod(k); }
});

// module buttons: pop out / put back, maximize / restore, close
$('board').addEventListener('click', e => {
  const b = e.target.closest('.mod-btn'); if (!b) return;
  const k = b.closest('.mod').dataset.mod, m = board.mods[k], el = modEl(k);
  if (b.dataset.act === 'close') {
    if (narrow()) { m.col = !m.col; placeMod(k); saveBoard(); if (!m.col) refreshMod(k); return; }   // phones fold a box instead of closing it
    setOpen(k, false); return;
  }
  if (b.dataset.act === 'max') { m.max = !m.max; if (m.max) m.float = null; }
  if (b.dataset.act === 'pop') {
    if (m.float) m.float = null;
    else { const r = el.getBoundingClientRect(); m.max = false; m.float = {l: Math.round(r.left + 24), t: Math.round(r.top + 24), w: Math.round(Math.max(320, r.width * 0.8)), h: Math.round(Math.max(220, r.height * 0.8))}; }
  }
  front(k); saveBoard(); refreshMod(k);
});

// dragging by the title bar, and resizing from the right edge, bottom edge or corner
let act = null;
document.querySelectorAll('.mod').forEach(el => { el.insertAdjacentHTML('beforeend', '<span class="mod-edge r" aria-hidden="true"></span><span class="mod-edge b" aria-hidden="true"></span>');
  el.querySelector('.mod-head').insertAdjacentHTML('afterbegin', '<span class="mod-drag" aria-hidden="true" title="Drag to move">⋮⋮</span>'); });
$('board').addEventListener('pointerdown', e => {
  const el = e.target.closest('.mod'); if (!el || e.button !== 0) return;
  const k = el.dataset.mod, m = board.mods[k];
  if (narrow()) { phoneDown(e, el, k); return; }
  if (board.z[board.z.length - 1] !== k) front(k);
  if (m.max) return;
  const ed = e.target.closest('.mod-grip') ? 'rb' : e.target.closest('.mod-edge.r') ? 'r' : e.target.closest('.mod-edge.b') ? 'b' : '';
  const onHead = e.target.closest('.mod-head') && !e.target.closest('button, input, select, a');
  if (!ed && !onHead) return;
  e.preventDefault();
  const br = $('board').getBoundingClientRect();
  act = {k, el, mode: ed ? 'size' : 'move', ed, sx: e.clientX, sy: e.clientY, cw: br.width / GRID, ch: br.height / GRID,
         start: {...m, float: m.float ? {...m.float} : null}};
  el.classList.add(ed ? 'sizing' : 'dragging');
  el.setPointerCapture(e.pointerId);
});
// phones: the boxes stack, so dragging a title bar moves the box up or down the stack
let lift = null;
function phoneDown(e, el, k) {
  if (!e.target.closest('.mod-drag')) return;   // only the ⋮⋮ handle moves a box, so the rest of the title bar scrolls the page
  lift = {k, el, sy: e.clientY, on: false};
  el.setPointerCapture(e.pointerId);
}
function phoneMove(e) {
  if (!lift) return;
  if (!lift.on) { if (Math.abs(e.clientY - lift.sy) < 8) return; lift.on = true; lift.el.classList.add('lifting'); }
  e.preventDefault();
  const bd = $('board'), br = bd.getBoundingClientRect();
  if (e.clientY < br.top + 48) bd.scrollTop -= 14; else if (e.clientY > br.bottom - 48) bd.scrollTop += 14;
  const shown = board.order.filter(k => board.mods[k].open && k !== lift.k);
  let at = shown.length;
  for (let i = 0; i < shown.length; i++) { const r = modEl(shown[i]).getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { at = i; break; } }
  const next = [...shown.slice(0, at), lift.k, ...shown.slice(at)];
  const hid = board.order.filter(k => !board.mods[k].open);
  const order = next.concat(hid);
  if (order.join() !== board.order.join()) { board.order = order; MODS.forEach(k => { modEl(k).style.order = String(board.order.indexOf(k)); }); }
}
function phoneUp() {
  if (!lift) return;
  const was = lift.on; lift.el.classList.remove('lifting'); lift = null;
  if (was) saveBoard();
}
$('board').addEventListener('pointermove', phoneMove);
$('board').addEventListener('pointerup', phoneUp);
$('board').addEventListener('pointercancel', phoneUp);
function moveAct(e) {
  if (!act) return;
  const m = board.mods[act.k], s0 = act.start, dx = e.clientX - act.sx, dy = e.clientY - act.sy;
  if (m.float) {
    const f = m.float, f0 = s0.float;
    if (act.mode === 'move') { f.l = clamp(f0.l + dx, -f0.w + 80, innerWidth - 80); f.t = clamp(f0.t + dy, 0, innerHeight - 40); }
    else { if (act.ed.includes('r')) f.w = clamp(f0.w + dx, 260, innerWidth); if (act.ed.includes('b')) f.h = clamp(f0.h + dy, 160, innerHeight); }
  } else if (act.mode === 'move') {
    m.x = clamp(s0.x + Math.round(dx / act.cw), 0, GRID - m.w); m.y = clamp(s0.y + Math.round(dy / act.ch), 0, GRID - m.h);
  } else {
    if (act.ed.includes('r')) m.w = clamp(s0.w + Math.round(dx / act.cw), 3, GRID - m.x);
    if (act.ed.includes('b')) m.h = clamp(s0.h + Math.round(dy / act.ch), 3, GRID - m.y);
  }
  placeMod(act.k);
}
function endAct() {
  if (!act) return;
  const k = act.k; act.el.classList.remove('dragging', 'sizing'); act = null;
  saveBoard(); refreshMod(k);
}
$('board').addEventListener('pointermove', moveAct);
$('board').addEventListener('pointerup', endAct);
$('board').addEventListener('pointercancel', endAct);
$('board').addEventListener('dblclick', e => {   // double-click a title bar to maximize or restore
  const h = e.target.closest('.mod-head'); if (!h || e.target.closest('button') || narrow()) return;
  const k = h.closest('.mod').dataset.mod, m = board.mods[k]; m.max = !m.max; if (m.max) m.float = null;
  front(k); saveBoard(); refreshMod(k);
});
layoutBoard();

// ---------- search, buttons, links ----------
function search(v) {
  v = v.trim().toLowerCase().replace(/^\$/, '');
  if (!v) return;
  const all = [...M.indexes, ...M.etfs, ...M.regions, ...M.artists];
  const t = v.split(' · ')[0];
  const hit = all.find(a => a.ticker.toLowerCase() === t) || all.find(a => a.name.toLowerCase() === v)
    || all.find(a => a.name.toLowerCase().startsWith(v)) || all.find(a => a.name.toLowerCase().includes(v))
    || all.find(a => a.genre && a.genre.toLowerCase().startsWith(v) && a.kind === 'index');
  if (hit) openTicker(hit.ticker);
}
$('q').addEventListener('change', e => search(e.target.value));
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') search(e.target.value); });
document.addEventListener('keydown', e => {   // "/" jumps to search, like trading apps
  if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('q').focus(); }
});
$('cmp').addEventListener('click', () => { compare = !compare; $('cmp').setAttribute('aria-pressed', String(compare)); redraw(); });
document.querySelectorAll('.ranges button[data-d]').forEach(b => b.addEventListener('click', () => setRange(+b.dataset.d)));
$('news-mine').addEventListener('click', () => { newsMode = 'mine'; newsShown = 30; drawNews(); });
$('news-all').addEventListener('click', () => { newsMode = 'all'; newsShown = 30; drawNews(); });
$('news-more').addEventListener('click', () => { newsShown += 30; drawNews(); });
document.addEventListener('click', e => {
  const b = e.target.closest('button[data-t]');
  if (b && M) openTicker(b.dataset.t);
});
$('net').addEventListener('click', e => { const c = e.target.closest('circle'); if (c) openTicker(c.dataset.t); });
$('net').addEventListener('keydown', e => { const c = e.target.closest('circle'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTicker(c.dataset.t); } });
$('own-open').addEventListener('click', () => $('own-dlg').showModal());
$('own-close').addEventListener('click', () => $('own-dlg').close());
const ro = new ResizeObserver(() => { redraw(); });
ro.observe($('chart-box'));
ro.observe($('brush'));
let netTimer = 0;
new ResizeObserver(() => { clearTimeout(netTimer); netTimer = setTimeout(() => { if (M && !$('pane-net').hidden) drawNetwork(); }, 200); }).observe($('pane-net'));

// ---------- page effects: snow, petals, fireflies or leaves (Seasons), bubbles (Deep sea), shooting stars (Galaxy) ----------
// A see-through layer on top that never takes a click. Few, slow, faint particles; none when the system asks for less motion.
const ambient = {cv: $('ambient'), parts: [], raf: 0, last: 0, kind: null};
const AMBIENT_SKINS = ['seasons', 'sea', 'galaxy'];
const ambientKind = () => skin === 'seasons' ? season : skin;
function ambientOn() { return MUSIC() && AMBIENT_SKINS.includes(skin) && !matchMedia('(prefers-reduced-motion: reduce)').matches; }
function seedAmbient() {
  const kind = ambientKind(), W = innerWidth, H = innerHeight;
  const n = kind === 'galaxy' ? 3 : Math.round(Math.min(46, Math.max(14, W * H / 42000)));
  const rnd = (a, b) => a + Math.random() * (b - a), pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const cols = {spring: ['#ffd1e0', '#ffc0d6', '#fbe3ec', '#8edfc0'], summer: ['#efc488', '#ffe2a8', '#fff1c9'], autumn: ['#ffb89d', '#e8894f', '#c9643b', '#efc488'],
    winter: ['#ffffff', '#e6f6ff', '#8fd6ff'], sea: ['#bff4ff', '#8fe9ff', '#ffffff'], galaxy: ['#ffffff']}[kind];
  ambient.parts = Array.from({length: n}, () => ({x: rnd(0, W), y: rnd(-H, H), r: rnd(0.6, 1), sp: rnd(0.6, 1.2), ph: rnd(0, 6.3), rot: rnd(0, 6.3), vr: rnd(-1, 1),
    c: pick(cols), wait: rnd(1, 9)}));
}
function drawAmbient(now) {
  const {cv} = ambient;
  if (!ambientOn() || document.hidden) { ambient.raf = 0; cv.hidden = true; return; }
  ambient.raf = requestAnimationFrame(drawAmbient);
  if (now - ambient.last < 33) return;   // about 30 frames a second is plenty for drifting things
  const dt = Math.min(0.1, (now - (ambient.last || now)) / 1000); ambient.last = now;
  const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const kind = ambientKind();
  if (ambient.kind !== kind) { ambient.kind = kind; seedAmbient(); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const t = now / 1000;
  ambient.parts.forEach(p => {
    if (kind === 'galaxy') {   // now and then a shooting star crosses the sky
      p.wait -= dt;
      if (p.wait > 0) return;
      if (p.wait > -dt * 1.5) { p.x = Math.random() * W * 0.8; p.y = Math.random() * H * 0.35; p.ang = 0.35 + Math.random() * 0.35; }
      const age = -p.wait, len = 140, sp = 900, hx = p.x + Math.cos(p.ang) * sp * age, hy = p.y + Math.sin(p.ang) * sp * age;
      const tr = g.createLinearGradient(hx, hy, hx - Math.cos(p.ang) * len, hy - Math.sin(p.ang) * len); tr.addColorStop(0, 'rgba(255,255,255,.9)'); tr.addColorStop(1, 'rgba(255,255,255,0)');
      g.strokeStyle = tr; g.lineWidth = 1.6; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - Math.cos(p.ang) * len, hy - Math.sin(p.ang) * len); g.stroke();
      if (age > 1.1) p.wait = 4 + Math.random() * 9;
      return;
    }
    if (kind === 'winter') { p.y += 26 * p.sp * dt; p.x += Math.sin(t * 0.8 + p.ph) * 14 * dt; }
    else if (kind === 'spring') { p.y += 20 * p.sp * dt; p.x += (Math.sin(t * 0.6 + p.ph) * 22 + 10) * dt; p.rot += p.vr * 1.2 * dt; }
    else if (kind === 'summer') { p.y -= 6 * p.sp * dt; p.x += Math.sin(t * 0.5 + p.ph) * 12 * dt; }
    else if (kind === 'sea') { p.y -= 34 * p.sp * dt; p.x += Math.sin(t * 1.4 + p.ph) * 18 * dt; }
    else { p.y += 30 * p.sp * dt; p.x += Math.sin(t * 0.9 + p.ph) * 30 * dt; p.rot += p.vr * 2 * dt; }
    if (p.y > H + 20) { p.y = -20; p.x = Math.random() * (W + 200); }
    if (p.y < -20) { p.y = H + 20; p.x = Math.random() * W; }
    if (p.x > W + 20) p.x = -20; if (p.x < -40) p.x = W + 20;
    g.save(); g.translate(p.x, p.y); g.fillStyle = p.c;
    if (kind === 'winter') { g.globalAlpha = 0.7; g.beginPath(); g.arc(0, 0, 1.2 + 1.6 * p.r, 0, 7); g.fill(); }
    else if (kind === 'spring') { g.rotate(p.rot); g.globalAlpha = 0.75; g.beginPath(); g.ellipse(0, 0, 4 * p.r + 1.5, 2.2 * p.r + 1, 0, 0, 7); g.fill(); }
    else if (kind === 'summer') { const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.3 + p.ph)); const gl = g.createRadialGradient(0, 0, 0, 0, 0, 7); gl.addColorStop(0, p.c); gl.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = tw * 0.8; g.fillStyle = gl; g.beginPath(); g.arc(0, 0, 7, 0, 7); g.fill(); g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(0, 0, 1.2, 0, 7); g.fill(); }
    else if (kind === 'sea') { const r = 2 + 4 * p.r; g.globalAlpha = 0.5; g.strokeStyle = p.c; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke();
      g.globalAlpha = 0.7; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(-r * 0.35, -r * 0.35, r * 0.25, 0, 7); g.fill(); }
    else { g.rotate(p.rot); g.globalAlpha = 0.75; const s = 4 + 3 * p.r; g.beginPath(); g.moveTo(0, -s); g.quadraticCurveTo(s * 0.9, 0, 0, s); g.quadraticCurveTo(-s * 0.9, 0, 0, -s); g.fill();
      g.strokeStyle = 'rgba(60,25,10,.45)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(0, -s); g.lineTo(0, s + 2); g.stroke(); }
    g.restore();
  });
}
function syncAmbient() {
  const on = ambientOn(); ambient.cv.hidden = !on;
  if (on && !ambient.raf) { ambient.last = 0; ambient.raf = requestAnimationFrame(drawAmbient); }
}
document.addEventListener('visibilitychange', () => { syncAmbient(); startFx(); });

// ---------- the record, the now-playing bar and the theme ----------
function fillDisc(el, a) {
  el.style.setProperty('--g', a.color || (a.kind === 'index' ? idxColor[a.ticker] : idxColor[a.index]) || '#777');
  el.innerHTML = a.image ? `<img src="${esc(a.image)}" alt="">` : `<span class="mono">${esc(initials(a.kind === 'index' ? a.genre : a.name))}</span>`;
  el.classList.toggle('noimg', !a.image);
}
function drawNowPlaying() {
  // inside a genre, the bar shows that genre's most played artist; elsewhere, yours overall
  const g = cur && cur.meta.kind === 'index' && cur.meta.ticker !== 'MKT' ? cur.meta : null;
  const pool = g ? g.members.map(t => M.byTicker[t]) : M.artists;
  const live = pool.filter(a => a && a.latest.tier !== 'delisted' && a.latest.price > 0);
  const top = topOf(live);
  const hot = live.filter(a => a.latest.tier === 'listed' && a.latest.return_30 > 0).sort((a, b) => b.latest.return_30 - a.latest.return_30)[0];
  $('np').hidden = !top;
  if (!top) return;
  $('np-main').dataset.t = top.ticker;
  fillDisc($('np-disc'), top);
  $('np-name').textContent = top.name;
  $('np-scope').textContent = g ? `Most played in ${g.genre}` : 'Most played right now';
  $('np-stat').textContent = top.latest.pace != null ? `${num(top.latest.pace, 1)} min a day lately` : pz(top.latest.price);
  const share = (top.latest.market_share_90 || 0) * 100;
  $('np-bar').style.width = Math.min(100, share).toFixed(1) + '%';
  $('np-bar-wrap').title = `${share.toFixed(1)}% of your listening over 90 days`;
  $('np-up').hidden = !hot;
  if (hot) { $('np-up').dataset.t = hot.ticker; $('np-up').innerHTML = `Heating up${g ? ' in ' + esc(g.genre) : ''}: <b>${esc(hot.name)}</b> <span class="up">${pct(hot.latest.return_30)}</span>`; }
}
function applyMode() {
  mode = skin === 'trader' ? 'trader' : 'music';
  root.dataset.mode = mode; root.dataset.skin = skin; root.dataset.season = season;
  const seasonal = MUSIC() && skin === 'seasons';
  $('season-btn').hidden = !seasonal; $('m-season-row').hidden = !seasonal;
  $('season-btn').querySelector('span').textContent = SEASON_NAMES[season];
  $('season-btn').title = `Season colors: ${SEASON_NAMES[season]}. Click for the next season.`;
  document.querySelectorAll('[data-season-pick]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.seasonPick === season)));
  syncAmbient();
  $('skin').value = skin; $('m-skin').value = skin;
  document.querySelectorAll('[data-m]').forEach(el => { if (el.dataset.t0 == null) el.dataset.t0 = el.textContent; el.textContent = MUSIC() ? el.dataset.m : el.dataset.t0; });
  $('q').placeholder = w('Search ticker, artist or genre', 'Search an artist or genre');
  if (!M) return;
  setColors();
  if (!MUSIC()) root.dataset.genre = '';
  drawEconomy(); drawWatchlist(); drawMovers(); drawTape(); drawNowPlaying(); drawModList();
  if (!$('rpane-cal').hidden) drawCalendar();
  if (cur) openTicker(cur.meta.ticker);
  if (netDrawn && !$('pane-net').hidden) drawNetwork();
  if (!$('pane-world').hidden) drawWorld();
  if (!$('pane-heat').hidden) drawHeatmap();
}
$('skin').addEventListener('change', e => { skin = e.target.value; store.set('skin', skin); applyMode(); });
const setSeason = s => { season = s; store.set('season', s); applyMode(); };
$('season-btn').addEventListener('click', () => setSeason(SEASONS[(SEASONS.indexOf(season) + 1) % SEASONS.length]));
document.querySelectorAll('[data-season-pick]').forEach(b => b.addEventListener('click', () => setSeason(b.dataset.seasonPick)));
applyMode();
}
