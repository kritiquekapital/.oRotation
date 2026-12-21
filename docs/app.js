// .oRotation front end: a trading-terminal layout over data/market.json and data/artists/<TICKER>.json
// (made by scripts/build.py), or over a visitor's own data handed in by own.js. No libraries.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = x => x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const num = (x, d = 1) => x == null ? '–' : Number(x).toFixed(d);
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
let wlKind = 'all', wlSort = store.get('wlSort') || 'default', wlFilter = '';
const cache = {};

// ---------- modes: Trader (the terminal) and Music (same panels, music words and looks) ----------
const SKINS = ['vinyl', 'club', 'booth', 'darkroom', 'print', 'cassette', 'radio', 'seasons'];
let mode = store.get('mode') === 'music' ? 'music' : 'trader', skin = SKINS.includes(store.get('skin')) ? store.get('skin') : 'vinyl';
const SEASON = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][new Date().getMonth()];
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
  ['pop', /pop/i, '#ff6fb5'],
];
// World markets: one color per regional exchange, and a tile map of countries (column, row)
const REGION_COLORS = {NYC: '#5b8def', SAO: '#ff9f43', LDN: '#e85d75', PAR: '#a78bfa', LOS: '#2ec27e', DXB: '#f7c948', SEL: '#ff6fb5', BOM: '#ff7f3f', SYD: '#3fd0e0'};
const TILES = ('CA 2 0,US 2 1,MX 2 2,CU 3 2,JM 3 3,DO 4 3,PR 5 3,CO 4 4,VE 5 4,PE 4 5,BR 5 5,CL 4 6,AR 5 6,' +
  'IS 8 0,DK 10 0,NO 11 0,SE 12 0,FI 13 0,RU 14 0,IE 8 1,GB 9 1,BE 10 1,NL 11 1,DE 12 1,PL 13 1,UA 14 1,' +
  'PT 8 2,ES 9 2,FR 10 2,IT 11 2,CH 12 2,AT 13 2,TR 14 2,CN 17 2,KR 18 2,JP 19 2,' +
  'MA 9 3,DZ 10 3,TN 11 3,EG 12 3,IL 13 3,LB 14 3,IR 15 3,PK 16 3,IN 17 3,HK 18 3,TW 19 3,' +
  'SN 8 4,GH 9 4,NG 10 4,CM 11 4,ET 12 4,SA 13 4,AE 14 4,LK 16 4,BD 17 4,TH 18 4,PH 19 4,' +
  'CI 9 5,CD 10 5,UG 11 5,KE 12 5,MY 17 5,VN 18 5,ID 19 5,AO 10 6,ZA 11 6,TZ 12 6,AU 18 6,NZ 19 7')
  .split(',').map(t => { const [c, x, y] = t.split(' '); return {c, x: +x, y: +y}; });
const regionNames = (() => { try { return new Intl.DisplayNames(['en'], {type: 'region'}); } catch { return null; } })();
const isRegion = a => !!a && a.kind === 'index' && a.region === true;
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
}
const inkOn = color => {   // dark or white text, whichever reads better on a color
  const m = String(color).match(/[\d.]+/g); if (!m) return '#fff';
  const [r, g, b] = m.map(Number), lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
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
    .then(d => { window.Ticker.siteMarket = true; $('own-reset').textContent = 'Back to the main market'; start(d); })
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

function start(data, files, label) {
  M = data;
  for (const k of Object.keys(cache)) delete cache[k];
  if (files) Object.assign(cache, files);
  idxColor = {}; cur = null; newsMode = 'mine';
  M.byTicker = {};
  M.artists.forEach(a => { a.kind = 'artist'; M.byTicker[a.ticker] = a; });
  M.indexes.forEach(x => { x.kind = 'index'; M.byTicker[x.ticker] = x; });
  M.regions = M.regions || [];
  M.regions.forEach(x => { x.kind = 'index'; x.region = true; if (!M.byTicker[x.ticker]) M.byTicker[x.ticker] = x; });
  setColors();
  $('asof').textContent = `Data through ${fmtDay(M.as_of)} · ${label || 'sample data: real artists, made-up listening'}`;
  $('ticker-list').innerHTML = [...M.indexes, ...M.regions, ...M.artists].map(a => `<option value="${esc(a.ticker)} · ${esc(a.name)}">`).join('');
  $('foot').textContent = `${M.artists.length} artists · ${M.indexes.length - 1} genre indexes · ${M.edges.length} connections`;
  setRange(182, false);
  drawEconomy();
  drawWatchlist();
  drawMovers();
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
window.Ticker = {load: (market, files, label) => { document.documentElement.classList.remove('no-market'); start(market, files, label); }, reload: () => loadSiteMarket()};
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
  $('sym').innerHTML = isRegion(a) ? w(`$${esc(a.ticker)} · exchange`, `$${esc(a.ticker)} · region`) : isIdx ? w(`$${esc(a.ticker)} · index`, `$${esc(a.ticker)} · genre`)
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
  const hi = Math.max(...series.slice(-365).map(r => r[1]), 0.0001);   // Radio's VU needle: today's level against the year's peak
  $('vu').style.setProperty('--vu', (-45 + 90 * Math.min(1, (heat || 0) / hi)).toFixed(1) + 'deg');
  const home = !isIdx && a.country ? ` · <span class="flag" aria-hidden="true">${flag(a.country)}</span>${esc(countryName(a.country))}` +
    (a.region && M.byTicker[a.region] ? ` <button class="link" data-t="${esc(a.region)}">${esc(M.byTicker[a.region].city || a.region)}</button>` : '') : '';
  const where = isRegion(a) ? ` · ${a.countries.map(c => `<span class="flag" aria-hidden="true">${flag(c)}</span>`).join('')} ${a.countries.length} ${a.countries.length === 1 ? 'country' : 'countries'}` : '';
  $('meta').innerHTML = isIdx ? w(`${L.members} active of ${a.members.length} members`, `${L.members} of ${a.members.length} artists playing`) + where + (lead ? ` · ${w('top holding', 'most played')} <button class="link" data-t="${esc(lead.ticker)}">${esc(lead.name)}</button>` : '')
    : `${esc(a.genre)}${home} · ${w('trading since', 'in your rotation since')} ${esc(fmtDay(a.first_day))}<span class="badge ${esc(L.tier)}">${esc(tierName(L.tier))}</span>${L.fiery ? `<span class="badge">${w('Fiery run', 'On fire')}</span>` : ''}`;
  $('price').innerHTML = esc(num(heat, 2)) + (MUSIC() ? `<span class="unit">${isIdx ? 'heat' : 'min a day'}</span>` : '');
  $('chg').textContent = `${pct(L.return_30)} 30D`;
  $('chg').className = 'chg ' + cls(L.return_30);
  $('cmp').hidden = !bench;
  if (bench) $('cmp').textContent = w(`Compare $${bench.ticker}`, `Compare with ${bench.genre}`);
  $('cmp').setAttribute('aria-pressed', compare && bench ? 'true' : 'false');
  const last365 = series.slice(-365).map(r => r[1]);
  const kv = rows => rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('');
  const common = [
    [w('30-day VWAP', '30-day average'), num(L.vwap_30, 2)],
    [w('52-week high', 'Peak this year'), num(Math.max(...last365), 2)],
    [w('52-week low', 'Low this year'), num(Math.min(...last365), 2)],
  ];
  const leadBtn = lead ? `<button class="link" data-t="${esc(lead.ticker)}">${esc(MUSIC() ? lead.name : lead.ticker)}</button><small>${num(lead.latest.price, 1)} min/day</small>` : '–';
  $('stats').innerHTML = kv(isIdx ? [...common, [w('Top holding (by price)', 'Most played'), leadBtn], [w('Members', 'Artists'), a.members.length]] : [
    ...common,
    [w('Volatility (90D)', 'Mood swings (90D)'), num(L.volatility_90, 2)],
    [w('Market share (90D)', 'Share of your listening (90D)'), L.market_share_90 == null ? '–' : (L.market_share_90 * 100).toFixed(1) + '%'],
    [w('Short interest (skips)', 'Skip rate (30D)'), L.short_interest_30 == null ? '–' : (L.short_interest_30 * 100).toFixed(0) + '%'],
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
  $('members').innerHTML = `<h3>${w('Holdings', 'Artists in this genre')}</h3><table><thead><tr><th>${w('Ticker', 'Tag')}</th><th>Artist</th><th>${w('Weight', 'Share')}</th><th>30D</th></tr></thead><tbody>` +
    rows.map(m => {
      const share = (m.latest.market_share_90 || 0) / total;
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
  const reg = wlKind === 'all' || wlKind === 'world' ? M.regions.filter(match) : [];
  const art = wlKind === 'all' || wlKind === 'artist' ? M.artists.filter(match).sort(sorters[wlSort] || sorters.default) : [];
  if (wlSort !== 'default') { idx.sort(sorters[wlSort]); reg.sort(sorters[wlSort]); }
  return {idx, reg, art};
}
function drawWatchlist() {
  const {idx, reg, art} = wlRows();
  const row = a => {
    const p = a.kind === 'index' ? a.latest.level : a.latest.price, color = a.kind === 'index' ? idxColor[a.ticker] : idxColor[a.index];
    const reg = isRegion(a);
    const main = MUSIC() ? (reg ? a.city : a.kind === 'index' ? a.genre : a.name) : (a.kind === 'index' ? '$' : '') + a.ticker;
    const sub = MUSIC() ? (reg ? a.genre : a.kind === 'index' ? '' : a.ticker) : reg ? a.city : a.kind === 'index' ? a.genre : a.name;
    return `<li role="option" tabindex="-1" data-t="${esc(a.ticker)}" aria-selected="false"><span class="t">${a.image ? `<img class="av" src="${esc(a.image)}" alt="" loading="lazy" style="border-color:${color || 'transparent'}">` : `<i class="dot" style="background:${color || 'var(--mute)'}"></i>`}${esc(main)}<small>${esc(sub)}</small></span>` +
      `<span class="n">${num(p, p >= 100 ? 1 : 2)}</span><span class="n ${cls(a.latest.return_30)}">${pct(a.latest.return_30)}</span></li>`;
  };
  $('wl').innerHTML = (idx.length ? `<li class="sec" aria-hidden="true">${w('Indexes', 'Genres')}</li>` + idx.map(row).join('') : '') +
    (reg.length ? `<li class="sec" aria-hidden="true">${w('World exchanges', 'Around the world')}</li>` + reg.map(row).join('') : '') +
    (art.length ? `<li class="sec" aria-hidden="true">Artists · ${art.length}</li>` + art.map(row).join('') : '') ||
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
    case 'fiery': return 'On fire: 5 straight days at double their usual heat';
    case 'move': return (x = m(/(up|down) (\d+%)/)) ? `${x[1] === 'up' ? 'Heats up' : 'Cools off'} ${x[2]} this week` : t;
    case 'short': return (x = m(/(\d+%)/)) ? `You're skipping ${x[1]} of their tracks` : t;
    case 'ath': return (x = m(/of ([\d.]+)/)) ? `New peak: ${x[1]} minutes a day` : 'New peak';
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
  const change = first >= 0.5 ? last / first - 1 : null;
  const rows = [
    ['Change', `<span class="${cls(change)}">${pct(change)}</span>`],
    [w('High', 'Peak'), `${num(hi[1], 2)}<small>${esc(fmtDay(hi[0]))}</small>`],
    ['Low', `${num(lo[1], 2)}<small>${esc(fmtDay(lo[0]))}</small>`],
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

// ---------- main chart: one chart, or two side by side, each with overlays ----------
// Both charts share the time range. The watchlist and search load into the selected chart (outlined when split).
const OV_COLORS = ['#ffb020', '#36c5f0', '#e86bff', '#7bd389', '#ff6b81', '#c7a4ff', '#f7e26b', '#5ee0c8'];
const panes = [0, 1].map(k => ({k, el: document.querySelector(`.pane[data-pane="${k}"]`), cv: $(k ? 'chart2' : 'chart'), tip: $(k ? 'tip2' : 'tip'),
  chips: $('chips-' + k), data: null, overlays: [], fx: [], events: [], runs: [], fired: new Set(), hint: false}));
let active = 0, split = false;
const P = () => panes[active];
const shownPanes = () => split ? panes : [panes[0]];
const saveCharts = () => store.set('charts', {split, t: panes.map(p => p.data ? p.data.meta.ticker : null), ov: panes.map(p => p.overlays.map(o => o.meta.ticker))});

async function loadTicker(ticker) {
  const a = M.byTicker[ticker];
  if (!a) return null;
  let series = a.series, fiery = [], releases = [];
  if (a.kind === 'artist') {
    if (!cache[ticker]) cache[ticker] = await fetch(`data/artists/${encodeURIComponent(ticker)}.json`).then(r => r.json());
    ({series, fiery_days: fiery, releases} = cache[ticker]);
  }
  const bench = a.kind === 'artist' ? M.byTicker[a.index] : null;
  return {meta: a, series, fiery: new Set(fiery || []), releases: Object.fromEntries((releases || []).map(x => [x.day, x])),
          at: Object.fromEntries(series.map((r, i) => [r[0], i])), ms: series.map(r => Date.parse(r[0] + 'T12:00:00Z')),
          bench, benchAt: bench ? Object.fromEntries(bench.series.map(r => [r[0], r[1]])) : {}};
}
// the line color for a ticker in the current mode and theme
function lineColorOf(d, up) {
  if (!MUSIC()) return cssColor(up ? '--up' : '--down');
  if (skin === 'print') return cssColor('--ink');
  if (skin === 'radio' || skin === 'seasons') return cssColor('--accent');
  const a = d.meta, gIdx = a.kind === 'index' ? a : M.byTicker[a.index];
  const col = (a.kind !== 'index' && a.color) || (gIdx && gIdx.ticker !== 'MKT' && idxColor[gIdx.ticker]);
  return col ? (probe.style.color = col, getComputedStyle(probe).color) : cssColor('--accent');
}

function markPanes() {
  $('chart-box').classList.toggle('split', split);
  panes[1].el.hidden = !split;
  panes.forEach(p => p.el.classList.toggle('on', split && p.k === active));
  $('split').setAttribute('aria-pressed', String(split));
  $('split').textContent = split ? '◫ One chart' : '◫ Split';
  $('m-split').checked = split;
}
function selectPane(k) {
  if (k === active || !panes[k].data) return;
  active = k; cur = P().data; markPanes();
  openTicker(cur.meta.ticker);
}
function setSplit(on) {
  stopReplay(false);
  split = on;
  if (on) {   // duplicate the open chart into the right half and select it, so the next pick lands there
    panes[1].data = panes[active].data;
    panes[1].overlays = panes[active].overlays.map(o => ({...o}));
    panes[1].hint = true; active = 1;
  } else { active = 0; panes[1].overlays = []; panes[1].hint = false; }
  cur = P().data; markPanes(); saveCharts();
  if (cur) openTicker(cur.meta.ticker);
}
function drawChips() {
  panes.forEach(p => {
    p.chips.innerHTML = p.overlays.map(o => `<span class="ovc" style="--c:${o.color}"><i></i>${esc(nameOf(o.meta))}<button data-ov-x="${esc(o.meta.ticker)}" data-pane="${p.k}" aria-label="Remove ${esc(nameOf(o.meta))} from the chart">✕</button></span>`).join('');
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
// after a new market loads: put back the charts you had (split, both tickers, overlays) where they still exist
async function restoreCharts(first, fromHash) {
  const saved = store.get('charts') || {};
  const ok = t => t && M.byTicker[t];
  if (ok((saved.t || [])[0]) && (!fromHash || saved.t.includes(fromHash))) first = saved.t[0];
  panes.forEach(p => { p.data = null; p.overlays = []; p.fx = []; p.hint = false; });
  split = !!saved.split && !!ok((saved.t || [])[1]);
  active = 0; markPanes();
  await openTicker(first);
  if (split) {
    active = 1; markPanes();
    await openTicker(saved.t[1]);
    for (const t of (saved.ov || [])[1] || []) if (ok(t)) await addOverlay(t, 1);
    active = 0; cur = panes[0].data; markPanes();
    await openTicker(first);
  }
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
const SEASON_OF = m => ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][m];
const tiles = {};
function tile(key, w, h, paint) {   // a small picture repeated as a fill pattern, made once
  if (!tiles[key]) { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); tiles[key] = c; }
  return tiles[key];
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
  if (look === 'vinyl') {   // record grooves under a raised, lit line
    fade(color, 0.26);
    patternFill(tile('grooves', 4, 4, (t) => { t.fillStyle = 'rgba(0,0,0,.4)'; t.fillRect(0, 0, 4, 1); t.fillStyle = 'rgba(255,232,190,.22)'; t.fillRect(0, 2, 4, 1); }), 0.9);
    stroke('rgba(0,0,0,.55)', 5, 1, 0, 0, 1.6);
    stroke(color, 3);
    stroke('rgba(255,246,214,.7)', 1, 1, 0, 0, -0.9);
  } else if (look === 'club') {   // neon tube with a split-color echo, over laser scanlines
    const gr = g.createLinearGradient(0, top, 0, base);
    gr.addColorStop(0, color); gr.addColorStop(0.55, cssColor('--up')); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.22; g.fillStyle = gr; area(); g.fill(); g.globalAlpha = 1;
    patternFill(tile('scan:' + color, 6, 6, (t) => { t.fillStyle = color; t.fillRect(0, 0, 6, 1); }), 0.35);
    stroke(cssColor('--up'), 2, 0.55, 0, -1.6, 0);
    stroke(cssColor('--accent'), 2, 0.55, 0, 1.6, 0);
    stroke(color, 3.2, 1, 22);
    stroke('rgba(255,255,255,.9)', 1.1);
  } else if (look === 'booth') {   // a track waveform, blue at the bottom and orange at the peaks, with a playhead
    const wave = g.createLinearGradient(0, top, 0, base);
    wave.addColorStop(0, '#ff8a1f'); wave.addColorStop(0.45, '#ffb15c'); wave.addColorStop(0.55, '#5aa7ff'); wave.addColorStop(1, '#1f5fd6');
    const ww = Math.max(1, X.step * 0.62);
    g.fillStyle = wave; g.globalAlpha = 0.85;
    pts.forEach(([x, y]) => g.fillRect(x - ww / 2, y, ww, base - y));
    g.globalAlpha = 1; g.fillStyle = 'rgba(255,255,255,.75)';
    pts.forEach(([x, y]) => g.fillRect(x - ww / 2, y - 1, ww, 1));
    stroke(color, 1.5, 0.9, 6);
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(last[0], top); g.lineTo(last[0], base); g.stroke();
  } else if (look === 'darkroom') {   // film grain under a safelight glow
    fade(color, 0.3);
    patternFill(tile('grain', 96, 96, (t) => {
      let z = 2026; const rnd = () => { z = (z + 0x6D2B79F5) | 0; let q = Math.imul(z ^ (z >>> 15), 1 | z); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
      for (let i = 0; i < 900; i++) { const a = 0.12 + rnd() * 0.4; t.fillStyle = `rgba(255,${130 + Math.floor(rnd() * 90)},${100 + Math.floor(rnd() * 60)},${a.toFixed(2)})`; t.fillRect(Math.floor(rnd() * 96), Math.floor(rnd() * 96), rnd() < 0.3 ? 2 : 1, 1); }
    }), 0.75);
    stroke(color, 2.6, 1, 14);
  } else if (look === 'print') {   // newspaper engraving: hatched fill and an ink line that bleeds a little
    patternFill(tile('hatch:' + color, 7, 7, (t) => { t.strokeStyle = color; t.lineWidth = 1; t.beginPath(); t.moveTo(-1, 8); t.lineTo(8, -1); t.stroke(); }), 0.42);
    stroke(color, 1.2, 0.35, 0, 0.7, 0.5);
    stroke(color, 2.2);
  } else if (look === 'cassette') {   // a 70s label in stripes, and the line drawn as tape
    patternFill(tile('bands', 2, 28, (t) => { ['#ff6a2b', '#ffc93c', '#ff8e3c', '#e0442f'].forEach((c, i) => { t.fillStyle = c; t.fillRect(0, i * 7, 2, 5); }); }), 0.2);
    fade(color, 0.18);
    stroke('rgba(30,18,10,.9)', 7);
    stroke(color, 3.2);
    stroke('rgba(255,255,255,.4)', 1, 1, 0, 0, -0.8);
  } else if (look === 'radio') {   // LED meter columns, warm at the top, under a phosphor trace
    const every = Math.max(1, Math.ceil(pts.length / 220)), cw = Math.max(1.5, X.step * every * 0.6), seg = 3, gap = 2;
    const hot = cssColor('--hot'), h = base - top;
    for (let i = 0; i < pts.length; i += every) {
      const [x, y] = pts[i];
      for (let yy = base - seg; yy >= y; yy -= seg + gap) {
        const r = (base - yy) / h;
        g.fillStyle = r > 0.85 ? '#ff3b2f' : r > 0.6 ? hot : color; g.globalAlpha = r > 0.6 ? 0.5 : 0.32;
        g.fillRect(x - cw / 2, yy, cw, seg);
      }
    }
    g.globalAlpha = 1;
    stroke(color, 2, 1, 14);
  } else if (look === 'seasons') {   // the line and fill change color with the season of each day
    const gr = g.createLinearGradient(pts[0][0], 0, Math.max(last[0], pts[0][0] + 1), 0), span = Math.max(1, last[0] - pts[0][0]);
    let prev = null, runStart = pts[0][0];
    const stopAt = (x, s) => gr.addColorStop(Math.max(0, Math.min(1, (x - pts[0][0]) / span)), SEASON_COL[s]);
    X.days.forEach((d, i) => {
      if (i >= pts.length) return;
      const s = SEASON_OF(+d.slice(5, 7) - 1);
      if (s !== prev) { if (prev) { stopAt((runStart + pts[i][0]) / 2, prev); } prev = s; runStart = pts[i][0]; }
    });
    stopAt((runStart + last[0]) / 2, prev);
    stopAt(pts[0][0], SEASON_OF(+X.days[0].slice(5, 7) - 1)); stopAt(last[0], prev);
    g.globalAlpha = 0.24; g.fillStyle = gr; area(); g.fill(); g.globalAlpha = 1;
    const fadeOut = g.createLinearGradient(0, top, 0, base); fadeOut.addColorStop(0, 'rgba(0,0,0,0)'); fadeOut.addColorStop(1, X.bg);
    g.fillStyle = fadeOut; g.globalAlpha = 0.7; area(); g.fill(); g.globalAlpha = 1;
    stroke(gr, 2.6, 1, 8);
  } else {   // Trader: a clean terminal line, a soft fill and a dotted last-price line
    fade(color, 0.2);
    stroke(color, 2);
    g.save(); g.strokeStyle = color; g.globalAlpha = 0.55; g.setLineDash([2, 3]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(X.plotW, last[1]); g.stroke(); g.restore();
  }
  // the head of the line: a dot with a soft ring
  g.fillStyle = color; g.beginPath(); g.arc(last[0], last[1], 3.2, 0, 7); g.fill();
  g.globalAlpha = 0.22; g.beginPath(); g.arc(last[0], last[1], 7.5, 0, 7); g.fill(); g.globalAlpha = 1;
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
  const ovs = p.overlays.map(o => {
    const vals = S.map(r => { const j = o.data.at[r[0]]; return j == null ? null : o.data.series[j][1]; });
    let f = 1;
    if ((o.meta.kind === 'index') !== isIdx) { const k = S.findIndex((r, i) => r[1] > 0 && vals[i] > 0); f = k < 0 ? 1 : S[k][1] / vals[k]; }
    return {...o, vals: vals.map(v => v == null ? null : v * f), rebased: f !== 1};
  });
  const allP = S.map(r => Math.max(r[1] || 0, r[3] || 0)).concat(...ovs.map(o => o.vals.filter(v => v != null)));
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
    g.fillText(v.toFixed(v < 10 ? 2 : 1), plotW + 8, yy + 4);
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
    const k0 = S.findIndex(r => d.benchAt[r[0]] > 0 && r[1] > 0);
    if (k0 >= 0) {
      const scale = S[k0][1] / d.benchAt[S[k0][0]];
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
  // overlays: one line each in its own color
  ovs.forEach(o => {
    g.strokeStyle = o.color; g.lineWidth = 1.8; g.lineJoin = 'round';
    if (music && (skin === 'club' || skin === 'radio' || skin === 'darkroom')) { g.shadowColor = o.color; g.shadowBlur = 8; }
    g.beginPath(); let open = false;
    o.vals.forEach((v, i) => { if (i >= k || v == null) { open = false; return; } open ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)); open = true; });
    if (frac > 0 && o.vals[k] != null && o.vals[k - 1] != null) g.lineTo(head[0], y(o.vals[k - 1] + (o.vals[k] - o.vals[k - 1]) * frac));
    g.stroke(); g.shadowBlur = 0;
    let li = Math.min(k, n) - 1; while (li > 0 && o.vals[li] == null) li--;
    if (li >= 0 && o.vals[li] != null) { g.fillStyle = o.color; g.beginPath(); g.arc(x(li), y(o.vals[li]), 2.6, 0, 7); g.fill(); }
  });
  // price: the theme's own line and fill
  paintPrice(g, pts, {top, base: top + plotH, plotW, plotH, step, color: c.line, music, bg: c.bg, days: S.slice(0, pts.length).map(r => r[0])});
  // music mode: fiery stretches of the line glow hot
  if (music) {
    g.strokeStyle = c.hot; g.lineWidth = 3; g.shadowColor = c.hot; g.shadowBlur = 14;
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
  if (rp || p.fx.length) drawEffects(g, p, {x, y, i0, S, k, cut, head, c, top, plotH, plotW, music});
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
  if (head) tag(head[1], num(frac > 0 ? S[k - 1][1] + (S[k][1] - S[k - 1][1]) * frac : S[k - 1][1], 2), c.line, inkOn(c.line));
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
    tag(yy, num(r[1], 2), c.panel, c.ink);
    const dl = new Date(r[0] + 'T12:00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
    const tw = g.measureText(dl).width + 14;
    g.fillStyle = c.panel; g.fillRect(Math.min(Math.max(xx - tw / 2, 0), plotW - tw), H - dateH, tw, dateH);
    g.fillStyle = c.ink; g.textAlign = 'center'; g.fillText(dl, Math.min(Math.max(xx, tw / 2), plotW - tw / 2), H - 6);
  }
  const rel = d.releases[r[0]];
  const prev = ri ? S[ri - 1][1] : null, dchg = show && prev ? r[1] / prev - 1 : null;
  const who = split ? `<b class="pt">${esc(nameOf(d.meta))}</b> · ` : '';
  p.tip.innerHTML = (p.hint ? `<span class="pick">Pick any ticker for this chart</span> · ` : '') + who + `${esc(fmtDay(r[0]))} · ${music ? 'Heat' : isIdx ? 'Level' : 'Price'} <b>${num(r[1], 2)}</b>` +
    (dchg != null && prev >= 0.5 ? ` <span class="${cls(dchg)}">${pct(dchg)}</span>` : '') +
    ` · ${w('Vol', 'Plays')} <b>${r[2]}</b>` + (r[3] != null ? ` · ${w('VWAP', 'Avg 30D')} <b>${num(r[3], 2)}</b>` : '') +
    (r[5] != null ? ` · Skips <b>${Math.round(r[5] * 100)}%</b>` : '') + (rel ? ` · ${w('Released', 'Dropped')} <b>${esc(rel.title)}</b>` : '') +
    ovs.map(o => o.vals[ri] == null ? '' : ` · <i class="dot" style="background:${o.color}"></i>${esc(nameOf(o.meta))} <b>${num(o.vals[ri], 2)}</b>${o.rebased ? '<small>rebased</small>' : ''}`).join('');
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
  kept.forEach(m => events.push({i: m.i, ms: ms[m.i], kind: m.kind,
    label: m.prev >= 0.5 ? pct(m.dv / m.prev) : (m.dv > 0 ? '+' : '') + num(m.dv, 1) + (MUSIC() ? ' min' : '')}));
  // hot streaks: 6+ days in a row running above the 30-day average; cold streaks: 10+ falling days that lose 40%+
  let hs = null;
  for (let i = i0; i <= i1 + 1; i++) {
    const hot = i <= i1 && S[i][3] != null && S[i][1] > S[i][3] && S[i][1] > 0.2;
    if (hot && hs == null) hs = i;
    if (!hot && hs != null) { const e = i - 1; if (e - hs + 1 >= 6 && S[e][1] >= maxP * 0.15) runs.push({s: hs, e, dir: 1, off: 1, need: 6, len: e - hs + 1}); hs = null; }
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
  runs.forEach(r => { const at = r.s + r.need - r.off; events.push({i: at, ms: ms[at], kind: r.dir > 0 ? 'streak' : 'slide'}); });
  return {events, runs};
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function spawnFx(p, e, now) {
  p.fx.push({...e, t0: now, dur: e.kind === 'gain' || e.kind === 'loss' ? 1700 : 1100, seed: (e.i * 7919) % 997});
}
function drawEffects(g, p, E) {
  const {x, y, i0, S, k, cut, c, top, plotH, plotW, music} = E, now = performance.now();
  const ms = p.data.ms;
  const pill = (px, py, text, col, a) => {
    g.save(); g.globalAlpha = a; g.font = '600 11px Geist, system-ui, sans-serif';
    const tw = g.measureText(text).width + 16, bx = Math.min(Math.max(px - tw / 2, 2), plotW - tw - 2), by = Math.max(top + 2, Math.min(top + plotH - 22, py));
    g.fillStyle = col; g.beginPath(); g.roundRect ? g.roundRect(bx, by, tw, 20, 10) : g.rect(bx, by, tw, 20); g.fill();
    g.fillStyle = inkOn(col); g.textAlign = 'center'; g.fillText(text, bx + tw / 2, by + 14); g.restore();
  };
  // live streaks during replay: the run glows and a counter rides its head
  if (rp) (p.runs || []).forEach(run => {
    const shownTo = Math.min(run.e, i0 + k - 1), days = shownTo - run.s + run.off;
    if (days < run.need) return;
    const after = (cut - ms[run.e]) / 864e5, fadeDays = Math.max(3, (S.length) / 40);
    if (after > fadeDays) return;
    const a = after > 0 ? Math.max(0, 1 - after / fadeDays) : 1, col = run.dir > 0 ? (music ? c.hot : c.up) : c.down;
    g.save(); g.globalAlpha = 0.8 * a; g.strokeStyle = col; g.lineWidth = 4; g.lineCap = 'round'; g.shadowColor = col; g.shadowBlur = calm() ? 0 : 16;
    g.beginPath();
    for (let i = run.s; i <= shownTo; i++) { const xx = x(i - i0), yy = y(S[i - i0][1]); i === run.s ? g.moveTo(xx, yy) : g.lineTo(xx, yy); }
    g.stroke(); g.restore();
    const hx = x(shownTo - i0), hy = y(S[shownTo - i0][1]);
    const text = run.dir > 0 ? w(`▲ ${days}-day hot streak`, `🔥 Hot streak · ${days} days`) : w(`▼ ${days}-day slide`, `❄ Cooling off · ${days} days`);
    pill(hx, run.dir > 0 ? hy - 34 : hy + 12, text, col, a);
  });
  // bursts
  p.fx = p.fx.filter(f => now - f.t0 < f.dur);
  p.fx.forEach(f => {
    const j = f.i - i0; if (j < 0 || j >= S.length) return;
    const big = f.kind === 'gain' || f.kind === 'loss';
    const t = (now - f.t0) / f.dur, ox = x(j), oy = y(S[j][1]), gain = f.kind === 'gain' || f.kind === 'streak';
    const col = gain ? (music ? c.hot : c.up) : c.down;
    g.save();
    if (big && t < 0.35 && !calm()) { g.globalAlpha = 0.1 * (1 - t / 0.35); g.fillStyle = col; g.fillRect(0, top, plotW, plotH); }
    // a ring that opens out
    g.globalAlpha = Math.max(0, 1 - t); g.strokeStyle = col; g.lineWidth = 2;
    g.beginPath(); g.arc(ox, oy, 5 + 36 * Math.sqrt(t), 0, 7); g.stroke();
    if (!calm()) {   // sparks: up and out for a gain, falling for a drop
      g.fillStyle = col;
      for (let q = 0; q < 18; q++) {
        const r1 = ((f.seed + q * 37) % 101) / 101, r2 = ((f.seed * 3 + q * 53) % 89) / 89;
        const ang = gain ? -Math.PI * (0.1 + 0.8 * r1) : Math.PI * 2 * r1, sp = 30 + 60 * r2;
        const px = ox + Math.cos(ang) * sp * t, py = oy + Math.sin(ang) * sp * t + (gain ? 10 : 70) * t * t;
        g.globalAlpha = Math.max(0, 1 - t) * 0.9; g.fillRect(px - 1.5, py - 1.5, 3, 3);
      }
    }
    g.restore();
    if (!big) return;
    const lift = gain ? -26 - 22 * t : 12 + 18 * t;
    const word = gain ? w('Rally', music ? 'Heating up' : 'Rally') : w('Selloff', 'Cooling');
    pill(ox, oy + lift, `${gain ? '▲' : '▼'} ${word} ${f.label}`, col, t < 0.75 ? 1 : Math.max(0, 1 - (t - 0.75) / 0.25));
  });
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
  if (e.target.closest('.pane-x')) setSplit(false);
});
$('split').addEventListener('click', () => setSplit(!split));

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
  $('ov-note').textContent = p.overlays.length >= 6 ? 'That’s the most for one chart (6).' : split ? `Adds to the ${active ? 'right' : 'left'} chart.` : '';
}
function toggleOv(open) {
  ovPop.hidden = !open; $('ov-add').setAttribute('aria-expanded', String(open));
  if (open) { drawOvSuggest(); $('ov-q').value = ''; $('ov-q').focus(); }
}
function pickOv(v) {
  v = v.trim().toLowerCase().replace(/^\$/, ''); if (!v) return;
  const all = [...M.indexes, ...M.regions, ...M.artists], t = v.split(' · ')[0];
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
    t: a.ticker, name: a.name, color: idxColor[a.index] || COLORS[8],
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
      n.x = Math.min(W - n.r - 4, Math.max(n.r + 4, n.x + n.vx * cool)); n.y = Math.min(H - n.r - 14, Math.max(n.r + 4, n.y + n.vy * cool));
      n.vx *= 0.6; n.vy *= 0.6;
    }
  }
  svg.innerHTML =
    links.map(l => `<line x1="${l.s.x}" y1="${l.s.y}" x2="${l.t.x}" y2="${l.t.y}" stroke-width="${0.5 + l.w * 4}"/>`).join('') +
    nodes.map(n => `<g><circle data-t="${esc(n.t)}" cx="${n.x}" cy="${n.y}" r="${n.r}" fill="${n.color}" tabindex="0"${cur && cur.meta.ticker === n.t ? ' class="sel"' : ''}><title>${esc(n.name)}</title></circle>` +
      `<text x="${n.x}" y="${n.y + n.r + 12}" text-anchor="middle">${esc(n.t)}</text></g>`).join('');
  $('legend').innerHTML = M.indexes.filter(x => x.genre !== 'Total market').map(x => `<i style="background:${idxColor[x.ticker]}"></i>${esc(x.genre)}`).join('');
}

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
    (M.regions.length < 5 ? 'This market is mostly one or two regions. <button class="link" data-demo>Try the sample market</button> for a fuller map.' : '');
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
  const line = cssColor(!music ? ((L.return_30 || 0) >= 0 ? '--up' : '--down') : skin === 'print' ? '--ink' : skin === 'radio' || skin === 'seasons' ? '--accent' : '--gc');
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
  g.fillStyle = col('--ink'); g.font = `700 120px ${display}`; g.fillText(num(heat, 2), 80, 450);
  const wNum = g.measureText(num(heat, 2)).width;
  g.font = `500 32px ${bodyFont}`; g.fillStyle = col('--mute');
  g.fillText(music ? (isIdx ? 'heat' : 'min a day') : (isIdx ? 'level' : 'price'), 96 + wNum, 450);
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
  const stats = isIdx ? [[w('Members', 'Artists'), a.members.length], [w('52-week high', 'Peak this year'), num(Math.max(...yr), 1)], [w('30-day VWAP', '30-day average'), num(L.vwap_30, 1)],
                         ['Top', (topOf(a.members) || {}).name || '–'], [w('Active', 'Playing'), L.members], ['As of', fmtDay(M.as_of)]]
    : [[w('52-week high', 'Peak this year'), num(Math.max(...yr), 1)], [w('30-day VWAP', '30-day average'), num(L.vwap_30, 1)], [w('Short interest', 'Skip rate'), L.short_interest_30 == null ? '–' : Math.round(L.short_interest_30 * 100) + '%'],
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
  rp.t = Math.min(rp.t1, rp.t + (rp.t1 - rp.t0) * dt * speed / rp.dur);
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
// the three-line button opens the menu: watchlist, charts, mode and theme, layouts and the rest
const sideMenu = $('side-menu');
function syncMenu() {
  $('m-wl').checked = narrow() ? app.classList.contains('left-open') : !app.classList.contains('left-closed');
  $('m-split').checked = split;
  $('m-skin').value = skin; $('m-skin-row').hidden = !MUSIC();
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
$('m-split').addEventListener('change', e => { openMenu(false); setSplit(e.target.checked); });
$('m-ov').addEventListener('click', () => { openMenu(false); if (!board.mods.chart.open) setOpen('chart', true); setTimeout(() => toggleOv(true), 0); });
$('m-skin').addEventListener('change', e => { skin = e.target.value; store.set('skin', skin); applyMode(); });
$('m-recap').addEventListener('click', () => { openMenu(false); $('recap-open').click(); });
$('m-own').addEventListener('click', () => { openMenu(false); $('own-dlg').showModal(); });
sideMenu.addEventListener('click', e => { if (e.target.closest('[data-preset], [data-set-mode]')) setTimeout(syncMenu, 0); if (e.target.closest('[data-preset]')) openMenu(false); });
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
const saveBoard = () => store.set('board', board);
const modEl = k => $('mod-' + k), bodyEl = k => modEl(k).querySelector('.mod-body');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function placeMod(k) {
  const el = modEl(k), m = board.mods[k];
  el.hidden = !m.open;
  bodyEl(k).hidden = !m.open;   // the rest of the page checks a module's body to know whether it's showing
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
  if (!M || !board.mods[k].open) return;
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
  if (!open) { m.max = false; m.float = null; }
  if (open) front(k); else placeMod(k);
  saveBoard(); drawModList(); refreshMod(k);
}
function layoutBoard() { MODS.forEach(placeMod); drawModList(); }
function drawModList() {
  $('mod-list').innerHTML = MODS.map(k => `<label><input type="checkbox" data-mod-toggle="${k}"${board.mods[k].open ? ' checked' : ''}> ${MOD_NAMES[k][MUSIC() ? 1 : 0]}</label>`).join('');
}
$('mod-list').addEventListener('change', e => { const c = e.target.closest('[data-mod-toggle]'); if (c) setOpen(c.dataset.modToggle, c.checked); });
document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
  board = presetLayout(b.dataset.preset); saveBoard(); layoutBoard(); refreshAll();
}));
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
  if (b.dataset.act === 'close') { setOpen(k, false); return; }
  if (b.dataset.act === 'max') { m.max = !m.max; if (m.max) m.float = null; }
  if (b.dataset.act === 'pop') {
    if (m.float) m.float = null;
    else { const r = el.getBoundingClientRect(); m.max = false; m.float = {l: Math.round(r.left + 24), t: Math.round(r.top + 24), w: Math.round(Math.max(320, r.width * 0.8)), h: Math.round(Math.max(220, r.height * 0.8))}; }
  }
  front(k); saveBoard(); refreshMod(k);
});

// dragging by the title bar, and resizing from the right edge, bottom edge or corner
let act = null;
document.querySelectorAll('.mod').forEach(el => el.insertAdjacentHTML('beforeend', '<span class="mod-edge r" aria-hidden="true"></span><span class="mod-edge b" aria-hidden="true"></span>'));
$('board').addEventListener('pointerdown', e => {
  const el = e.target.closest('.mod'); if (!el || e.button !== 0) return;
  const k = el.dataset.mod, m = board.mods[k];
  if (board.z[board.z.length - 1] !== k) front(k);
  if (narrow() || m.max) return;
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
  const all = [...M.indexes, ...M.regions, ...M.artists];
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

// ---------- the record, the now-playing bar and the mode switch ----------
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
  $('np-stat').textContent = `${num(top.latest.price, 1)} min a day`;
  const share = (top.latest.market_share_90 || 0) * 100;
  $('np-bar').style.width = Math.min(100, share).toFixed(1) + '%';
  $('np-bar-wrap').title = `${share.toFixed(1)}% of your listening over 90 days`;
  $('np-up').hidden = !hot;
  if (hot) { $('np-up').dataset.t = hot.ticker; $('np-up').innerHTML = `Heating up${g ? ' in ' + esc(g.genre) : ''}: <b>${esc(hot.name)}</b> <span class="up">${pct(hot.latest.return_30)}</span>`; }
}
function applyMode() {
  root.dataset.mode = mode; root.dataset.skin = skin; root.dataset.season = SEASON;
  document.querySelectorAll('.mode [data-set-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.setMode === mode)));
  $('skin').value = skin;
  $('skin-pick').hidden = !MUSIC();
  $('m-skin').value = skin; $('m-skin-row').hidden = !MUSIC();
  document.querySelectorAll('[data-m]').forEach(el => { if (el.dataset.t0 == null) el.dataset.t0 = el.textContent; el.textContent = MUSIC() ? el.dataset.m : el.dataset.t0; });
  $('q').placeholder = w('Search ticker, artist or genre', 'Search an artist or genre');
  if (!M) return;
  setColors();
  if (!MUSIC()) root.dataset.genre = '';
  drawEconomy(); drawWatchlist(); drawMovers(); drawNowPlaying(); drawModList();
  if (!$('rpane-cal').hidden) drawCalendar();
  if (cur) openTicker(cur.meta.ticker);
  if (netDrawn && !$('pane-net').hidden) drawNetwork();
  if (!$('pane-world').hidden) drawWorld();
  if (!$('pane-heat').hidden) drawHeatmap();
}
document.querySelectorAll('.mode [data-set-mode]').forEach(b => b.addEventListener('click', () => {
  if (mode === b.dataset.setMode) return;
  mode = b.dataset.setMode; store.set('mode', mode); applyMode();
}));
$('skin').addEventListener('change', e => { skin = e.target.value; store.set('skin', skin); applyMode(); });
applyMode();
}
