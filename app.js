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

const probe = document.createElement('i');
probe.style.display = 'none';
document.body.append(probe);
const cssColor = v => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };

fetch('data/market.json')
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => start(d))
  .catch(e => { $('name').textContent = 'Could not load market data'; console.error(e); });

function start(data, files, label) {
  M = data;
  for (const k of Object.keys(cache)) delete cache[k];
  if (files) Object.assign(cache, files);
  idxColor = {}; cur = null; newsMode = 'mine';
  M.byTicker = {};
  M.artists.forEach(a => { a.kind = 'artist'; M.byTicker[a.ticker] = a; });
  M.indexes.forEach((x, i) => { x.kind = 'index'; M.byTicker[x.ticker] = x; idxColor[x.ticker] = COLORS[i % COLORS.length]; });
  $('asof').textContent = `Data through ${fmtDay(M.as_of)} · ${label || 'sample data: real artists, made-up listening'}`;
  $('ticker-list').innerHTML = [...M.indexes, ...M.artists].map(a => `<option value="${esc(a.ticker)} · ${esc(a.name)}">`).join('');
  $('foot').textContent = `${M.artists.length} artists · ${M.indexes.length - 1} genre indexes · ${M.edges.length} connections`;
  setRange(182, false);
  drawEconomy();
  drawWatchlist();
  drawMovers();
  netDrawn = false;
  const fromHash = M.byTicker[location.hash.slice(1).toUpperCase()];
  openTicker((fromHash || M.indexes[0]).ticker);
}
window.Ticker = {load: (market, files, label) => start(market, files, label), reload: () => fetch('data/market.json').then(r => r.json()).then(d => start(d))};

// ---------- opening a ticker ----------
async function openTicker(ticker) {
  const a = M.byTicker[ticker];
  if (!a) return;
  let series = a.series, fiery = [], releases = [];
  if (a.kind === 'artist') {
    if (!cache[ticker]) cache[ticker] = await fetch(`data/artists/${encodeURIComponent(ticker)}.json`).then(r => r.json());
    ({series, fiery_days: fiery, releases = []} = cache[ticker]);
  }
  const bench = a.kind === 'artist' ? M.byTicker[a.index] : null;
  cur = {meta: a, series, fiery: new Set(fiery), releases: Object.fromEntries(releases.map(x => [x.day, x])),
         bench, benchAt: bench ? Object.fromEntries(bench.series.map(r => [r[0], r[1]])) : {}};
  try { history.replaceState(null, '', '#' + ticker.toLowerCase()); } catch (e) {}
  const L = a.latest, isIdx = a.kind === 'index';
  $('sym').innerHTML = isIdx ? `$${esc(a.ticker)} · index`
    : `${esc(a.ticker)}<button data-t="${esc(a.index)}" title="Open its genre index">$${esc(a.index)}${a.index_weight == null ? '' : ' · ' + (a.index_weight * 100).toFixed(0) + '%'}</button>`;
  $('name').textContent = a.name;
  $('pic').hidden = !a.image;
  if (a.image) $('pic').src = a.image; else $('pic').removeAttribute('src');
  $('meta').innerHTML = isIdx ? `${L.members} active of ${a.members.length} members`
    : `${esc(a.genre)} · trading since ${esc(fmtDay(a.first_day))}<span class="badge ${esc(L.tier)}">${esc(TIER[L.tier] || L.tier)}</span>${L.fiery ? '<span class="badge">Fiery run</span>' : ''}`;
  $('price').textContent = num(isIdx ? L.level : L.price, 2);
  $('chg').textContent = `${pct(L.return_30)} 30D`;
  $('chg').className = 'chg ' + cls(L.return_30);
  $('cmp').hidden = !bench;
  if (bench) $('cmp').textContent = `Compare $${bench.ticker}`;
  $('cmp').setAttribute('aria-pressed', compare && bench ? 'true' : 'false');
  const last365 = series.slice(-365).map(r => r[1]);
  const kv = rows => rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('');
  $('stats').innerHTML = kv(isIdx ? [
    ['30-day VWAP', num(L.vwap_30, 2)],
    ['52-week high', num(Math.max(...last365), 2)],
    ['52-week low', num(Math.min(...last365), 2)],
    ['Members', a.members.length],
  ] : [
    ['30-day VWAP', num(L.vwap_30, 2)],
    ['52-week high', num(Math.max(...last365), 2)],
    ['52-week low', num(Math.min(...last365), 2)],
    ['Volatility (90D)', num(L.volatility_90, 2)],
    ['Market share (90D)', L.market_share_90 == null ? '–' : (L.market_share_90 * 100).toFixed(1) + '%'],
    ['Short interest (skips)', L.short_interest_30 == null ? '–' : (L.short_interest_30 * 100).toFixed(0) + '%'],
    [`Alpha vs $${a.index} (30D)`, `<span class="${cls(L.alpha_30)}">${pct(L.alpha_30)}</span>`],
  ]);
  drawMembers();
  newsShown = 30;
  drawNews();
  markSelected();
  $('q').value = '';
  if (netDrawn) document.querySelectorAll('#net circle').forEach(c => c.classList.toggle('sel', c.dataset.t === ticker));
  if (narrow()) closeDrawers();
  redraw();
}

function drawMembers() {
  const a = cur.meta;
  if (a.kind !== 'index') { $('members').innerHTML = ''; return; }
  const rows = a.members.map(t => M.byTicker[t]);
  const total = rows.reduce((s, m) => s + (m.latest.market_share_90 || 0), 0) || 1;
  $('members').innerHTML = `<h3>Holdings</h3><table><thead><tr><th>Ticker</th><th>Artist</th><th>Weight</th><th>30D</th></tr></thead><tbody>` +
    rows.map(m => {
      const w = (m.latest.market_share_90 || 0) / total;
      return `<tr><td><button data-t="${esc(m.ticker)}">${esc(m.ticker)}</button></td><td>${esc(m.name)}</td>` +
        `<td>${(w * 100).toFixed(1)}%<span class="bar" style="width:${(w * 100).toFixed(1)}%;background:${idxColor[m.index] || ''}"></span></td>` +
        `<td class="${cls(m.latest.return_30)}">${pct(m.latest.return_30)}</td></tr>`;
    }).join('') + '</tbody></table>';
}

// ---------- top strip, watchlist, movers ----------
function drawEconomy() {
  const e = M.economy, sum = rows => rows.reduce((s, r) => s + r[1], 0);
  const now = sum(e.slice(-90)), before = sum(e.slice(-180, -90)), chg = before ? now / before - 1 : null;
  const count = t => M.artists.filter(a => a.latest.tier === t).length;
  const mkt = M.indexes[0];
  $('economy').innerHTML = `<span>$MKT<b>${num(mkt.latest.level, 1)}</b> <span class="${cls(mkt.latest.return_30)}">${pct(mkt.latest.return_30)}</span></span>` +
    `<span>Economy 90D<b>${Math.round(now / 60).toLocaleString()} h</b> <span class="${cls(chg)}">${pct(chg)}</span></span>` +
    `<span>Listed<b>${count('listed')}</b></span><span>OTC<b>${count('otc')}</b></span><span>Delisted<b>${count('delisted')}</b></span>`;
}

function wlRows() {
  const f = wlFilter.toLowerCase();
  const match = a => !f || a.ticker.toLowerCase().includes(f) || a.name.toLowerCase().includes(f) || (a.genre || '').toLowerCase().includes(f);
  const price = a => a.kind === 'index' ? a.latest.level : a.latest.price;
  const sorters = {ticker: (a, b) => a.ticker.localeCompare(b.ticker), price: (a, b) => (price(b) || 0) - (price(a) || 0),
                   chg: (a, b) => (b.latest.return_30 ?? -9) - (a.latest.return_30 ?? -9),
                   default: (a, b) => (b.latest.market_share_90 || 0) - (a.latest.market_share_90 || 0)};
  const idx = wlKind === 'artist' ? [] : M.indexes.filter(match);
  const art = wlKind === 'index' ? [] : M.artists.filter(match).sort(sorters[wlSort] || sorters.default);
  if (wlSort !== 'default') idx.sort(sorters[wlSort]);
  return {idx, art};
}
function drawWatchlist() {
  const {idx, art} = wlRows();
  const row = a => {
    const p = a.kind === 'index' ? a.latest.level : a.latest.price, color = a.kind === 'index' ? idxColor[a.ticker] : idxColor[a.index];
    return `<li role="option" tabindex="-1" data-t="${esc(a.ticker)}" aria-selected="false"><span class="t"><i class="dot" style="background:${color || 'var(--mute)'}"></i>${a.kind === 'index' ? '$' : ''}${esc(a.ticker)}<small>${esc(a.kind === 'index' ? a.genre : a.name)}</small></span>` +
      `<span class="n">${num(p, p >= 100 ? 1 : 2)}</span><span class="n ${cls(a.latest.return_30)}">${pct(a.latest.return_30)}</span></li>`;
  };
  $('wl').innerHTML = (idx.length ? `<li class="sec" aria-hidden="true">Indexes</li>` + idx.map(row).join('') : '') +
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
  const item = (a, right) => `<li><button data-t="${esc(a.ticker)}"><span><b>${esc(a.ticker)}</b> ${esc(a.name)}</span><span>${right}</span></button></li>`;
  const list = (title, rows) => `<h3>${title}</h3><ul>${rows.length ? rows.join('') : '<li class="none">None right now</li>'}</ul>`;
  const ranked = A.filter(a => a.latest.return_30 != null && a.latest.tier === 'listed').sort((a, b) => b.latest.return_30 - a.latest.return_30);
  const ret = a => `<span class="${cls(a.latest.return_30)}">${pct(a.latest.return_30)}</span>`;
  $('movers').innerHTML =
    list('Top gainers, 30 days', ranked.slice(0, 5).map(a => item(a, ret(a)))) +
    list('Top losers, 30 days', ranked.slice(-3).reverse().filter(a => a.latest.return_30 < 0).map(a => item(a, ret(a)))) +
    list('Fiery runs', A.filter(a => a.latest.fiery).map(a => item(a, 'Fiery'))) +
    list('New listings', M.artists.filter(a => (asOf - Date.parse(a.first_day)) / 864e5 <= 90).map(a => item(a, 'New'))) +
    list('Penny stocks', M.artists.filter(a => a.latest.tier === 'otc').map(a => item(a, 'OTC'))) +
    list('Delisted', M.artists.filter(a => a.latest.tier === 'delisted').map(a => item(a, 'Delisted')));
}

// ---------- news ----------
function drawNews() {
  const a = cur.meta;
  const mine = a.kind === 'artist' ? new Set([a.ticker]) : a.ticker === 'MKT' ? null : new Set([a.ticker, ...a.members]);
  const items = newsMode === 'all' || !mine ? M.news : M.news.filter(n => mine.has(n.ticker));
  $('news-mine').textContent = a.kind === 'artist' ? a.ticker : a.ticker === 'MKT' ? 'This ticker' : `$${a.ticker} + members`;
  $('news-mine').disabled = !mine;
  $('news-mine').classList.toggle('on', newsMode === 'mine' && !!mine);
  $('news-all').classList.toggle('on', newsMode === 'all' || !mine);
  $('news').innerHTML = items.slice(0, newsShown).map(n => `<li><time datetime="${esc(n.day)}">${esc(fmtDay(n.day))}</time>` +
    `<span><button data-t="${esc(n.ticker)}">${M.byTicker[n.ticker]?.kind === 'index' ? '$' : ''}${esc(n.ticker)}</button>${esc(n.text)}</span></li>`).join('') ||
    '<li><span></span><span class="meta">No news yet</span></li>';
  $('news-more').hidden = items.length <= newsShown;
}

// ---------- view window (zoom) ----------
function setRange(days, draw = true) {
  view = days ? {d0: addDays(M.as_of, -days + 1), d1: M.as_of} : null;
  document.querySelectorAll('.ranges button[data-d]').forEach(b => b.classList.toggle('on', +b.dataset.d === days));
  if (draw) redraw();
}
function setView(d0, d1) {
  view = {d0, d1};
  document.querySelectorAll('.ranges button[data-d]').forEach(b => b.classList.remove('on'));
  redraw();
}
function windowIdx() {
  const S = cur.series, n = S.length;
  if (!view) return [0, n - 1];
  let i0 = S.findIndex(r => r[0] >= view.d0); if (i0 < 0) i0 = n - 2;
  let i1 = n - 1; while (i1 > 0 && S[i1][0] > view.d1) i1--;
  if (i1 - i0 < 1) { i0 = Math.max(0, Math.min(i0, n - 2)); i1 = i0 + 1; }
  return [i0, i1];
}
let frame = 0, hoverAt = null;
function redraw(hover) {
  if (!cur) return;
  hoverAt = hover;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => { drawChart(hoverAt); drawBrush(); drawPeriod(); });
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
    ['High', `${num(hi[1], 2)}<small>${esc(fmtDay(hi[0]))}</small>`],
    ['Low', `${num(lo[1], 2)}<small>${esc(fmtDay(lo[0]))}</small>`],
    ['Plays', plays.toLocaleString()],
    ['Hours', (mins / 60).toFixed(1)],
  ];
  if (cur.bench) {
    const b0 = cur.benchAt[S[0][0]], b1 = cur.benchAt[S[S.length - 1][0]];
    const bchg = b0 && b1 ? b1 / b0 - 1 : null, alpha = change == null || bchg == null ? null : change - bchg;
    rows.push([`Alpha vs $${cur.bench.ticker}`, `<span class="${cls(alpha)}">${pct(alpha)}</span>`]);
  }
  $('period-title').textContent = `In view · ${fmtDay(S[0][0])} to ${fmtDay(S[S.length - 1][0])}`;
  $('period').innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('');
}

// ---------- main chart ----------
let drag = null;
function geom() {
  const cv = $('chart'), box = cv.getBoundingClientRect();
  const W = box.width, H = box.height, top = 28, volH = Math.max(30, H * 0.16), dateH = 20;
  return {cv, box, W, H, top, volH, dateH, plotH: H - top - volH - dateH - 6, plotW: W - AXIS};
}
function drawChart(hoverIndex) {
  const G = geom(), {cv, W, H, top, volH, dateH, plotH, plotW} = G, dpr = devicePixelRatio || 1;
  if (W < 50 || H < 80) return;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const [i0, i1] = windowIdx(), S = cur.series.slice(i0, i1 + 1), n = S.length;
  const isIdx = cur.meta.kind === 'index';
  let maxP = Math.max(...S.map(r => Math.max(r[1] || 0, r[3] || 0)), 0.1);
  let minP = isIdx ? Math.min(...S.map(r => r[1])) : 0;
  const pad = (maxP - minP) * 0.08; maxP += pad; if (isIdx) minP = Math.max(0, minP - pad);
  const maxV = Math.max(...S.map(r => r[2]), 1);
  const step = plotW / n, x = i => (i + 0.5) * step, y = p => top + plotH - ((p - minP) / (maxP - minP || 1)) * plotH;
  const up = S[n - 1][1] >= S[0][1];
  const c = {line: cssColor(up ? '--up' : '--down'), up: cssColor('--up'), down: cssColor('--down'), vwap: cssColor('--vwap'),
             grid: cssColor('--line'), mute: cssColor('--mute'), fiery: cssColor('--fiery'), ink: cssColor('--ink'), bg: cssColor('--bg'), panel: cssColor('--panel2')};
  g.font = '11px Geist, system-ui, sans-serif';
  // fiery runs
  g.fillStyle = c.fiery;
  S.forEach((r, i) => { if (cur.fiery.has(r[0])) g.fillRect(x(i) - step / 2, top, step + 0.5, plotH); });
  // grid and price axis
  g.strokeStyle = c.grid; g.lineWidth = 1; g.fillStyle = c.mute; g.textAlign = 'left';
  for (let k = 0; k <= 5; k++) {
    const p = minP + (maxP - minP) * k / 5, yy = Math.round(y(p)) + 0.5;
    g.beginPath(); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke();
    g.fillText(p.toFixed(p < 10 ? 2 : 1), plotW + 8, yy + 4);
  }
  // time grid and dates
  const span = Date.parse(S[n - 1][0]) - Date.parse(S[0][0]);
  const opt = span < 200 * 864e5 ? {month: 'short', day: 'numeric'} : {month: 'short', year: '2-digit'};
  const ticks = Math.max(2, Math.min(8, Math.floor(plotW / 110)));
  g.textAlign = 'center';
  for (let k = 0; k < ticks; k++) {
    const i = Math.round(k * (n - 1) / (ticks - 1)), xx = Math.round(x(i)) + 0.5;
    g.strokeStyle = c.grid; g.beginPath(); g.moveTo(xx, top); g.lineTo(xx, H - dateH); g.stroke();
    g.fillStyle = c.mute;
    g.fillText(new Date(S[i][0] + 'T12:00:00').toLocaleDateString(undefined, opt), Math.min(Math.max(xx, 24), plotW - 24), H - 6);
  }
  // volume bars, coloured by day-on-day move
  const bw = Math.max(1, step * 0.7), vBase = H - dateH - 2;
  S.forEach((r, i) => {
    const h = (r[2] / maxV) * volH;
    g.fillStyle = i && r[1] < S[i - 1][1] ? c.down : c.up; g.globalAlpha = 0.35;
    g.fillRect(x(i) - bw / 2, vBase - h, bw, h);
  });
  g.globalAlpha = 1;
  // compare line
  if (compare && cur.bench) {
    const k0 = S.findIndex(r => cur.benchAt[r[0]] > 0 && r[1] > 0);
    if (k0 >= 0) {
      const scale = S[k0][1] / cur.benchAt[S[k0][0]];
      g.strokeStyle = idxColor[cur.bench.ticker] || c.vwap; g.lineWidth = 1.5; g.beginPath();
      let on = false;
      S.forEach((r, i) => { const b = cur.benchAt[r[0]]; if (i < k0 || b == null) return; const yy = y(Math.min(maxP, b * scale)); on ? g.lineTo(x(i), yy) : g.moveTo(x(i), yy); on = true; });
      g.stroke();
    }
  }
  // VWAP
  g.strokeStyle = c.vwap; g.setLineDash([4, 4]); g.lineWidth = 1.25; g.beginPath();
  let on = false;
  S.forEach((r, i) => { if (r[3] == null) { on = false; return; } on ? g.lineTo(x(i), y(r[3])) : g.moveTo(x(i), y(r[3])); on = true; });
  g.stroke(); g.setLineDash([]);
  // price: filled area + line
  const grad = g.createLinearGradient(0, top, 0, top + plotH);
  grad.addColorStop(0, c.line); grad.addColorStop(1, 'transparent');
  g.beginPath(); S.forEach((r, i) => i ? g.lineTo(x(i), y(r[1])) : g.moveTo(x(i), y(r[1])));
  g.lineTo(x(n - 1), top + plotH); g.lineTo(x(0), top + plotH); g.closePath();
  g.globalAlpha = 0.14; g.fillStyle = grad; g.fill(); g.globalAlpha = 1;
  g.strokeStyle = c.line; g.lineWidth = 2; g.beginPath();
  S.forEach((r, i) => i ? g.lineTo(x(i), y(r[1])) : g.moveTo(x(i), y(r[1])));
  g.stroke();
  // releases (earnings days)
  g.fillStyle = c.ink;
  S.forEach((r, i) => {
    if (!cur.releases[r[0]]) return;
    const xx = x(i), yy = top + plotH;
    g.beginPath(); g.moveTo(xx, yy - 11); g.lineTo(xx - 6, yy); g.lineTo(xx + 6, yy); g.closePath(); g.fill();
  });
  // last price tag on the axis
  const tag = (yy, text, fill, ink) => {
    g.fillStyle = fill; g.fillRect(plotW + 1, yy - 9, AXIS - 2, 18);
    g.fillStyle = ink; g.textAlign = 'left'; g.fillText(text, plotW + 7, yy + 4);
  };
  tag(y(S[n - 1][1]), num(S[n - 1][1], 2), c.line, '#fff');
  // drag selection
  if (drag && drag.moved) {
    const a = Math.min(drag.x0, drag.x1), b = Math.max(drag.x0, drag.x1);
    g.fillStyle = cssColor('--accent'); g.globalAlpha = 0.12; g.fillRect(a, top, b - a, plotH + volH); g.globalAlpha = 1;
  }
  // crosshair + legend
  const show = hoverIndex != null && hoverIndex >= 0 && hoverIndex < n && !drag;
  const r = show ? S[hoverIndex] : S[n - 1];
  if (show) {
    const xx = Math.round(x(hoverIndex)) + 0.5, yy = Math.round(y(r[1])) + 0.5;
    g.strokeStyle = c.mute; g.setLineDash([3, 3]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(xx, top); g.lineTo(xx, H - dateH); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke(); g.setLineDash([]);
    g.fillStyle = c.line; g.beginPath(); g.arc(xx, yy, 3.5, 0, 7); g.fill();
    tag(yy, num(r[1], 2), c.panel, c.ink);
    const d = new Date(r[0] + 'T12:00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
    const tw = g.measureText(d).width + 14;
    g.fillStyle = c.panel; g.fillRect(Math.min(Math.max(xx - tw / 2, 0), plotW - tw), H - dateH, tw, dateH);
    g.fillStyle = c.ink; g.textAlign = 'center'; g.fillText(d, Math.min(Math.max(xx, tw / 2), plotW - tw / 2), H - 6);
  }
  const rel = cur.releases[r[0]];
  const prev = show && hoverIndex ? S[hoverIndex - 1][1] : null, dchg = prev ? r[1] / prev - 1 : null;
  $('tip').innerHTML = `${esc(fmtDay(r[0]))} · ${isIdx ? 'Level' : 'Price'} <b>${num(r[1], 2)}</b>` +
    (dchg != null && prev >= 0.5 ? ` <span class="${cls(dchg)}">${pct(dchg)}</span>` : '') +
    ` · Vol <b>${r[2]}</b>` + (r[3] != null ? ` · VWAP <b>${num(r[3], 2)}</b>` : '') +
    (r[5] != null ? ` · Skips <b>${Math.round(r[5] * 100)}%</b>` : '') + (rel ? ` · Released <b>${esc(rel.title)}</b>` : '');
}

const chartIdx = clientX => { const G = geom(), [i0, i1] = windowIdx(); return Math.floor((clientX - G.box.left) / (G.plotW / (i1 - i0 + 1))); };
$('chart').addEventListener('pointerdown', e => {
  if (!cur || e.button !== 0) return;
  drag = {x0: e.clientX - $('chart').getBoundingClientRect().left, x1: 0, moved: false, id: e.pointerId};
  drag.x1 = drag.x0;
});
$('chart').addEventListener('pointermove', e => {
  if (!cur) return;
  const x = e.clientX - $('chart').getBoundingClientRect().left;
  if (drag) {
    drag.x1 = x;
    if (Math.abs(drag.x1 - drag.x0) > 6 && !drag.moved) { drag.moved = true; $('chart').setPointerCapture(drag.id); }
    if (drag.moved) { redraw(); return; }
  }
  let i = chartIdx(e.clientX);
  const [i0] = windowIdx();
  for (let k = -3; k <= 3; k++) { const r = cur.series[i0 + i + k]; if (r && cur.releases[r[0]]) { i += k; break; } }
  redraw(i);
});
$('chart').addEventListener('pointerup', e => {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.moved) { redraw(chartIdx(e.clientX)); return; }
  const G = geom(), [i0, i1] = windowIdx(), step = G.plotW / (i1 - i0 + 1);
  const a = Math.max(0, Math.floor(Math.min(d.x0, d.x1) / step)), b = Math.min(i1 - i0, Math.floor(Math.max(d.x0, d.x1) / step));
  if (b - a >= 3) setView(cur.series[i0 + a][0], cur.series[i0 + b][0]); else redraw();
});
$('chart').addEventListener('pointercancel', () => { drag = null; redraw(); });
$('chart').addEventListener('pointerleave', () => { if (!drag) redraw(); });
$('chart').addEventListener('dblclick', () => setRange(0));
// mouse wheel zooms around the cursor, like a trading chart
$('chart').addEventListener('wheel', e => {
  if (!cur) return;
  e.preventDefault();
  const [i0, i1] = windowIdx(), n = cur.series.length, w = i1 - i0;
  const at = i0 + Math.max(0, Math.min(w, chartIdx(e.clientX)));
  const nw = Math.max(14, Math.min(n - 1, Math.round(w * (e.deltaY > 0 ? 1.2 : 0.83))));
  let a = Math.round(at - (at - i0) * nw / (w || 1)); a = Math.max(0, Math.min(n - 1 - nw, a));
  setView(cur.series[a][0], cur.series[a + nw][0]);
}, {passive: false});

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

// ---------- panels: tabs, collapse, resize ----------
function selectTab(btns, attr, value, panePrefix) {
  btns.forEach(b => { const on = b.dataset[attr] === value; b.setAttribute('aria-selected', on); });
  btns.forEach(b => { const p = $(panePrefix + b.dataset[attr]); if (p) p.hidden = b.dataset[attr] !== value; });
}
const bottomTabs = [...document.querySelectorAll('#bottom [data-pane]')];
bottomTabs.forEach(b => b.addEventListener('click', () => {
  selectTab(bottomTabs, 'pane', b.dataset.pane, 'pane-');
  $('news-tools').hidden = b.dataset.pane !== 'news';
  setBottom(true);
  if (b.dataset.pane === 'net' && M) requestAnimationFrame(drawNetwork);
}));
const rightTabs = [...document.querySelectorAll('#right [data-rpane]')];
rightTabs.forEach(b => b.addEventListener('click', () => selectTab(rightTabs, 'rpane', b.dataset.rpane, 'rpane-')));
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
const widths = {lw: store.get('lw') || 280, rw: store.get('rw') || 320, bh: store.get('bh') || 220};
const applySizes = () => { root.style.setProperty('--lw', widths.lw + 'px'); root.style.setProperty('--rw', widths.rw + 'px'); root.style.setProperty('--bh', widths.bh + 'px'); };
applySizes();
if (store.get('leftClosed')) app.classList.add('left-closed');
if (store.get('rightClosed')) app.classList.add('right-closed');
if (store.get('bottomClosed')) $('center').classList.add('bottom-closed');

function closeDrawers() { app.classList.remove('left-open', 'right-open'); $('backdrop').hidden = true; }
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
$('left-toggle').addEventListener('click', () => toggleSide('left'));
$('right-toggle').addEventListener('click', () => toggleSide('right'));
$('backdrop').addEventListener('click', closeDrawers);
function setBottom(open) {
  $('center').classList.toggle('bottom-closed', !open);
  $('bottom-toggle').textContent = open ? '▾' : '▴';
  store.set('bottomClosed', !open);
  redraw();
}
$('bottom-toggle').addEventListener('click', () => setBottom($('center').classList.contains('bottom-closed')));

function makeResizer(el, key, axis, min, max, sign) {
  let startPos, startSize;
  el.addEventListener('pointerdown', e => {
    startPos = axis === 'x' ? e.clientX : e.clientY; startSize = widths[key];
    el.setPointerCapture(e.pointerId); el.classList.add('drag');
  });
  el.addEventListener('pointermove', e => {
    if (startPos == null) return;
    const d = ((axis === 'x' ? e.clientX : e.clientY) - startPos) * sign;
    widths[key] = Math.max(min, Math.min(max(), startSize + d));
    applySizes(); redraw();
  });
  const end = () => { if (startPos == null) return; startPos = null; el.classList.remove('drag'); store.set(key, widths[key]); if (netDrawn && !$('pane-net').hidden) drawNetwork(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', e => {
    const k = {ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1}[e.key];
    if (!k) return;
    e.preventDefault();
    widths[key] = Math.max(min, Math.min(max(), widths[key] + k * 20 * sign));
    applySizes(); store.set(key, widths[key]); redraw();
  });
  el.addEventListener('dblclick', () => {
    if (key === 'bh') setBottom($('center').classList.contains('bottom-closed'));
    else toggleSide(key === 'lw' ? 'left' : 'right');
  });
}
makeResizer($('left-resize'), 'lw', 'x', 200, () => Math.min(520, innerWidth * 0.4), 1);
makeResizer($('right-resize'), 'rw', 'x', 240, () => Math.min(560, innerWidth * 0.45), -1);
makeResizer($('bottom-resize'), 'bh', 'y', 90, () => innerHeight * 0.6, -1);

// ---------- search, buttons, links ----------
function search(v) {
  v = v.trim().toLowerCase().replace(/^\$/, '');
  if (!v) return;
  const all = [...M.indexes, ...M.artists];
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
}
