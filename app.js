// Rotation front end. Reads data/market.json and data/artists/<TICKER>.json (made by
// scripts/build.py) and draws the ticker view, genre indexes, movers and node view.
// No libraries, no build step.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = x => x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const num = (x, d = 1) => x == null ? '–' : Number(x).toFixed(d);
const cls = x => x > 0 ? 'up' : x < 0 ? 'down' : '';
const fmtDay = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const COLORS = ['#00a83a', '#2f6bff', '#ff7a00', '#c2389e', '#00a3a3', '#8a5cf6', '#d4a100', '#e2321b', '#6b7280'];
const TIER = {listed: 'Listed', otc: 'Penny stock (OTC)', delisted: 'Delisted'};
const PAD_R = 52;

let M, cur = null, view = null, rangeDays = 182, idxColor = {}, compare = false, newsMode = 'mine', newsShown = 25;
const cache = {};

const probe = document.createElement('i');
probe.style.display = 'none';
document.body.append(probe);
const cssColor = v => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };

fetch('data/market.json')
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(start)
  .catch(e => { $('asof').textContent = 'Could not load data/market.json. Run scripts/build.py first.'; console.error(e); });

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
  drawStrip();
  drawMovers();
  drawNetwork();
  const fromHash = M.byTicker[location.hash.slice(1).toUpperCase()];
  openTicker((fromHash || M.indexes[0]).ticker, false);
}
window.Ticker = {load: (market, files, label) => start(market, files, label), reload: () => fetch('data/market.json').then(r => r.json()).then(d => start(d))};

// ---------- selecting a ticker ----------
async function openTicker(ticker, scroll = true) {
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
  $('cmp').hidden = !bench;
  if (bench) $('cmp').textContent = `Compare to $${bench.ticker}`;
  $('cmp').setAttribute('aria-pressed', compare && bench ? 'true' : 'false');
  $('k-cmp').hidden = !(compare && bench);
  if (bench) $('k-cmp-t').textContent = `$${bench.ticker} index, rescaled`;
  newsShown = 25;
  try { history.replaceState(null, '', '#' + ticker.toLowerCase()); } catch (e) {}
  const L = a.latest, isIdx = a.kind === 'index';
  $('sym').innerHTML = isIdx ? `$${esc(a.ticker)} · index`
    : `${esc(a.ticker)}<button data-t="${esc(a.index)}">$${esc(a.index)} · ${a.index_weight == null ? '' : (a.index_weight * 100).toFixed(0) + '% weight'}</button>`;
  $('name').textContent = a.name;
  $('pic').hidden = !a.image;
  if (a.image) $('pic').src = a.image; else $('pic').removeAttribute('src');
  $('meta').innerHTML = isIdx
    ? `${L.members} active members · ${a.members.length} total`
    : `${esc(a.genre)} · listed since ${esc(fmtDay(a.first_day))}<span class="badge ${esc(L.tier)}">${esc(TIER[L.tier] || L.tier)}</span>${L.fiery ? '<span class="badge">Fiery run</span>' : ''}`;
  $('price').textContent = num(isIdx ? L.level : L.price, 2);
  $('chg').textContent = `${pct(L.return_30)} in 30 days`;
  $('chg').className = 'chg ' + cls(L.return_30);
  const last365 = series.slice(-365).map(r => r[1]);
  const fixed = isIdx ? [
    ['30-day VWAP', num(L.vwap_30, 2)],
    ['52-week high', num(Math.max(...last365), 2)],
    ['52-week low', num(Math.min(...last365), 2)],
    ['Members', a.members.length],
  ] : [
    ['30-day VWAP', num(L.vwap_30, 2)],
    ['52-week high / low', `${num(Math.max(...last365), 1)} / ${num(Math.min(...last365), 1)}`],
    ['Volatility (90 days)', num(L.volatility_90, 2)],
    ['Market share (90 days)', L.market_share_90 == null ? '–' : (L.market_share_90 * 100).toFixed(1) + '%'],
    ['Short interest (skips, 30 days)', L.short_interest_30 == null ? '–' : (L.short_interest_30 * 100).toFixed(0) + '%'],
    [`Alpha vs $${a.index} (30 days)`, pct(L.alpha_30)],
  ];
  $('stats').innerHTML = fixed.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('');
  drawMembers();
  drawNews();
  document.querySelectorAll('#strip button').forEach(b => b.classList.toggle('on', b.dataset.t === ticker));
  document.querySelectorAll('#net circle').forEach(c => c.classList.toggle('sel', c.dataset.t === ticker));
  $('q').value = '';
  redraw();
  if (scroll) document.querySelector('.ticker').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
}

function drawMembers() {
  const a = cur.meta;
  if (a.kind !== 'index') { $('members').innerHTML = ''; return; }
  const rows = a.members.map(t => M.byTicker[t]);
  const total = rows.reduce((s, m) => s + (m.latest.market_share_90 || 0), 0) || 1;
  $('members').innerHTML = `<table><thead><tr><th>Ticker</th><th>Artist</th><th>Weight</th><th>30 days</th></tr></thead><tbody>` +
    rows.map(m => {
      const w = (m.latest.market_share_90 || 0) / total;
      return `<tr><td><button data-t="${esc(m.ticker)}">${esc(m.ticker)}</button></td><td>${esc(m.name)}${m.latest.tier !== 'listed' ? ` <small class="meta">${esc(TIER[m.latest.tier])}</small>` : ''}</td>` +
        `<td>${(w * 100).toFixed(1)}%<span class="bar" style="width:${(w * 100).toFixed(1)}%;background:${idxColor[m.index] || ''}"></span></td>` +
        `<td class="${cls(m.latest.return_30)}">${pct(m.latest.return_30)}</td></tr>`;
    }).join('') + '</tbody></table>';
}

// ---------- news ----------
function drawNews() {
  const a = cur.meta;
  const mine = a.kind === 'artist' ? new Set([a.ticker]) : a.ticker === 'MKT' ? null : new Set([a.ticker, ...a.members]);
  const items = newsMode === 'all' || !mine ? M.news : M.news.filter(n => mine.has(n.ticker));
  $('news-mine').textContent = a.kind === 'artist' ? `${a.ticker} only` : a.ticker === 'MKT' ? 'This ticker' : `$${a.ticker} and members`;
  $('news-mine').disabled = !mine;
  $('news-mine').classList.toggle('on', newsMode === 'mine' && !!mine);
  $('news-all').classList.toggle('on', newsMode === 'all' || !mine);
  $('news').innerHTML = items.slice(0, newsShown).map(n => `<li><time datetime="${esc(n.day)}">${esc(fmtDay(n.day))}</time>` +
    `<span class="k-${esc(n.kind)}"><button data-t="${esc(n.ticker)}">${M.byTicker[n.ticker]?.kind === 'index' ? '$' : ''}${esc(n.ticker)}</button>${esc(n.text)}</span></li>`).join('') ||
    '<li><span></span><span class="meta">No news yet</span></li>';
  $('news-more').hidden = items.length <= newsShown;
}

// ---------- market summary, index strip, movers ----------
function drawEconomy() {
  const e = M.economy, sum = rows => rows.reduce((s, r) => s + r[1], 0);
  const now = sum(e.slice(-90)), before = sum(e.slice(-180, -90));
  const count = t => M.artists.filter(a => a.latest.tier === t).length;
  const chg = before ? now / before - 1 : null;
  $('economy').innerHTML = [
    ['Economy: minutes, last 90 days', Math.round(now).toLocaleString(), `<span class="${cls(chg)}">${pct(chg)} vs prior 90</span>`],
    ['Listed', count('listed'), ''],
    ['Penny stocks', count('otc'), ''],
    ['Delisted', count('delisted'), ''],
  ].map(([k, v, x]) => `<div><span>${k}</span><b>${v}</b>${x}</div>`).join('');
}

function drawStrip() {
  $('strip').innerHTML = M.indexes.map(x => `<button data-t="${esc(x.ticker)}"><small><span class="dot" style="background:${idxColor[x.ticker]}"></span>$${esc(x.ticker)} · ${esc(x.genre)}</small>` +
    `<b>${num(x.latest.level, 1)}</b><small class="${cls(x.latest.return_30)}">${pct(x.latest.return_30)} in 30 days</small></button>`).join('');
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

// ---------- view window (zoom) ----------
function setRange(days, draw = true) {
  rangeDays = days;
  view = days ? {d0: addDays(M.as_of, -days + 1), d1: M.as_of} : null;
  document.querySelectorAll('.ranges button[data-d]').forEach(b => b.classList.toggle('on', +b.dataset.d === days));
  if (draw) redraw();
}
function setView(d0, d1) {
  view = {d0, d1}; rangeDays = -1;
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

let frame = 0;
function redraw(hover) {
  if (!cur) return;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => { drawChart(hover); drawBrush(); drawPeriod(); });
}

function drawPeriod() {
  const [i0, i1] = windowIdx(), S = cur.series.slice(i0, i1 + 1);
  const first = S[0][1], last = S[S.length - 1][1];
  let hi = S[0], lo = S[0];
  S.forEach(r => { if (r[1] > hi[1]) hi = r; if (r[1] < lo[1]) lo = r; });
  const plays = S.reduce((s, r) => s + r[2], 0), mins = S.reduce((s, r) => s + (r[4] || 0), 0);
  const change = first >= 0.5 ? last / first - 1 : null;
  let vs = [];
  if (cur.bench) {
    const b0 = cur.benchAt[S[0][0]], b1 = cur.benchAt[S[S.length - 1][0]];
    const bchg = b0 && b1 ? b1 / b0 - 1 : null, alpha = change == null || bchg == null ? null : change - bchg;
    vs = [[`Alpha vs $${cur.bench.ticker} in view`, `<span class="${cls(alpha)}">${pct(alpha)}</span>`]];
  }
  $('period').innerHTML = [
    [`${fmtDay(S[0][0])} to ${fmtDay(S[S.length - 1][0])}`, `<span class="${cls(change)}">${pct(change)}</span>`],
    ['High in view', `${num(hi[1], 2)} <small class="meta">${esc(fmtDay(hi[0]))}</small>`],
    ['Low in view', `${num(lo[1], 2)} <small class="meta">${esc(fmtDay(lo[0]))}</small>`],
    ['Plays in view', plays.toLocaleString()],
    ['Hours in view', (mins / 60).toFixed(1)],
    ...vs,
  ].map(([k, v]) => `<div><span>${esc(k)}</span><b>${v}</b></div>`).join('');
}

// ---------- main chart ----------
let drag = null;
function geom() {
  const cv = $('chart'), box = cv.getBoundingClientRect();
  const W = box.width, H = box.height, volH = H * 0.18, top = 12;
  return {cv, box, W, H, volH, top, plotH: H - volH - top - 24, plotW: W - PAD_R};
}

function drawChart(hoverIndex) {
  const G = geom(), {cv, W, H, volH, top, plotH, plotW} = G, dpr = devicePixelRatio || 1;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const [i0, i1] = windowIdx(), S = cur.series.slice(i0, i1 + 1), n = S.length;
  const maxP = Math.max(...S.map(r => Math.max(r[1] || 0, r[3] || 0)), 0.1);
  const minP = cur.meta.kind === 'index' ? Math.min(...S.map(r => r[1])) * 0.95 : 0;
  const maxV = Math.max(...S.map(r => r[2]), 1);
  const step = plotW / n, x = i => (i + 0.5) * step, y = p => top + plotH - ((p - minP) / (maxP - minP || 1)) * plotH;
  const up = S[n - 1][1] >= S[0][1];
  const c = {line: cssColor(up ? '--up' : '--down'), vwap: cssColor('--vwap'), grid: cssColor('--line'), mute: cssColor('--mute'), fiery: cssColor('--fiery'), ink: cssColor('--ink')};
  g.fillStyle = c.fiery;
  S.forEach((r, i) => { if (cur.fiery.has(r[0])) g.fillRect(x(i) - step / 2, top, step + 0.5, plotH); });
  g.strokeStyle = c.grid; g.fillStyle = c.mute; g.font = '12px Geist, system-ui, sans-serif'; g.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const p = minP + (maxP - minP) * k / 4, yy = y(p);
    g.beginPath(); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke();
    g.fillText(p.toFixed(p < 10 ? 1 : 0), plotW + 6, yy + 4);
  }
  const bw = Math.max(1, step - 1);
  g.fillStyle = c.grid;
  S.forEach((r, i) => { const h = (r[2] / maxV) * volH; g.fillRect(x(i) - bw / 2, H - 20 - h, bw, h); });
  g.strokeStyle = c.vwap; g.setLineDash([5, 4]); g.lineWidth = 1.25; g.beginPath();
  let on = false;
  S.forEach((r, i) => { if (r[3] == null) { on = false; return; } on ? g.lineTo(x(i), y(r[3])) : g.moveTo(x(i), y(r[3])); on = true; });
  g.stroke(); g.setLineDash([]);
  if (compare && cur.bench) {
    // index line rescaled so it starts where the artist starts in this window
    const k0 = S.findIndex(r => cur.benchAt[r[0]] > 0 && r[1] > 0);
    if (k0 >= 0) {
      const scale = S[k0][1] / cur.benchAt[S[k0][0]];
      g.strokeStyle = idxColor[cur.bench.ticker] || c.vwap; g.lineWidth = 1.5; g.globalAlpha = 0.8; g.beginPath();
      let on2 = false;
      S.forEach((r, i) => { const b = cur.benchAt[r[0]]; if (i < k0 || b == null) return; const yy = y(Math.min(maxP, b * scale)); on2 ? g.lineTo(x(i), yy) : g.moveTo(x(i), yy); on2 = true; });
      g.stroke(); g.globalAlpha = 1;
    }
  }
  g.strokeStyle = c.line; g.lineWidth = 2; g.beginPath();
  S.forEach((r, i) => i ? g.lineTo(x(i), y(r[1])) : g.moveTo(x(i), y(r[1])));
  g.stroke();
  g.fillStyle = c.ink;
  S.forEach((r, i) => {
    if (!cur.releases[r[0]]) return;
    const xx = x(i), yy = top + plotH;
    g.beginPath(); g.moveTo(xx, yy - 12); g.lineTo(xx - 6, yy); g.lineTo(xx + 6, yy); g.closePath(); g.fill();
  });
  g.fillStyle = c.mute;
  const ticks = n > 2 ? [0, Math.floor(n / 2), n - 1] : [0, n - 1];
  ticks.forEach((i, k) => {
    const span = Date.parse(S[n - 1][0]) - Date.parse(S[0][0]);
    const opt = span < 200 * 864e5 ? {month: 'short', day: 'numeric'} : {month: 'short', year: '2-digit'};
    g.textAlign = k === 0 ? 'left' : k === ticks.length - 1 ? 'right' : 'center';
    g.fillText(new Date(S[i][0] + 'T12:00:00').toLocaleDateString(undefined, opt), k === 0 ? 0 : k === ticks.length - 1 ? plotW : x(i), H - 4);
  });
  g.textAlign = 'left';
  if (drag && drag.moved) {
    const a = Math.min(drag.x0, drag.x1), b = Math.max(drag.x0, drag.x1);
    g.fillStyle = c.ink; g.globalAlpha = 0.08; g.fillRect(a, top, b - a, plotH); g.globalAlpha = 1;
    g.strokeStyle = c.mute; g.strokeRect(a + 0.5, top + 0.5, b - a, plotH);
  }
  const tip = $('tip');
  if (hoverIndex == null || hoverIndex < 0 || hoverIndex >= n || drag) { tip.hidden = true; return; }
  const r = S[hoverIndex];
  g.strokeStyle = c.mute; g.beginPath(); g.moveTo(x(hoverIndex), top); g.lineTo(x(hoverIndex), H - 20); g.stroke();
  g.fillStyle = c.line; g.beginPath(); g.arc(x(hoverIndex), y(r[1]), 4, 0, 7); g.fill();
  tip.hidden = false;
  const rel = cur.releases[r[0]];
  tip.textContent = `${fmtDay(r[0])} · ${cur.meta.kind === 'index' ? 'level' : 'price'} ${num(r[1], 2)} · ${r[2]} plays${r[3] == null ? '' : ' · VWAP ' + num(r[3], 2)}` +
    (r[5] != null ? ` · ${Math.round(r[5] * 100)}% skipped` : '') + (rel ? ` · released ${rel.title}` : '');
}

const chartIdx = clientX => { const G = geom(), [i0, i1] = windowIdx(); return Math.floor((clientX - G.box.left) / (G.plotW / (i1 - i0 + 1))); };
$('chart').addEventListener('pointerdown', e => {
  if (!cur || e.button !== 0) return;
  const x = e.clientX - $('chart').getBoundingClientRect().left;
  drag = {x0: x, x1: x, moved: false, id: e.pointerId};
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

// ---------- range slider (brush) ----------
let brush = null;
function brushGeom() {
  const cv = $('brush'), box = cv.getBoundingClientRect(), n = cur.series.length;
  const [i0, i1] = windowIdx(), xs = i => (i / (n - 1)) * box.width;
  return {cv, box, n, i0, i1, xs, a: xs(i0), b: xs(i1)};
}
function drawBrush() {
  const B = brushGeom(), {cv, box, n, xs} = B, dpr = devicePixelRatio || 1, H = box.height;
  cv.width = box.width * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const S = cur.series, maxP = Math.max(...S.map(r => r[1]), 0.1);
  g.fillStyle = cssColor('--panel'); g.fillRect(0, 0, box.width, H);
  g.strokeStyle = cssColor('--mute'); g.lineWidth = 1; g.beginPath();
  S.forEach((r, i) => { const yy = H - 4 - (r[1] / maxP) * (H - 8); i ? g.lineTo(xs(i), yy) : g.moveTo(xs(i), yy); });
  g.stroke();
  g.fillStyle = cssColor('--bg'); g.globalAlpha = 0.6;
  g.fillRect(0, 0, B.a, H); g.fillRect(B.b, 0, box.width - B.b, H); g.globalAlpha = 1;
  g.strokeStyle = cssColor('--ink'); g.lineWidth = 2; g.strokeRect(B.a, 1, Math.max(2, B.b - B.a), H - 2);
  g.fillStyle = cssColor('--ink');
  [B.a, B.b].forEach(x => g.fillRect(x - 3, H / 2 - 10, 6, 20));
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

// ---------- node view ----------
function drawNetwork() {
  const svg = $('net'), W = svg.clientWidth || 800, H = svg.clientHeight || 420;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const shown = [...M.artists].sort((a, b) => (b.latest.market_share_90 || 0) - (a.latest.market_share_90 || 0)).slice(0, 60);
  const nodes = shown.map((a, i) => ({
    t: a.ticker, name: a.name, color: idxColor[a.index] || COLORS[8],
    r: 6 + Math.sqrt(a.latest.market_share_90 || 0) * 70,
    x: W / 2 + Math.cos(i * 2.4) * W * 0.3, y: H / 2 + Math.sin(i * 2.4) * H * 0.3, vx: 0, vy: 0,
  }));
  const at = Object.fromEntries(nodes.map(n => [n.t, n]));
  const maxW = Math.max(...M.edges.map(e => e.weight), 1);
  const links = M.edges.filter(e => at[e.a] && at[e.b] && e.weight / maxW > 0.05).map(e => ({s: at[e.a], t: at[e.b], w: e.weight / maxW}));
  for (let step = 0; step < 400; step++) {
    const cool = 1 - step / 400;
    for (const a of nodes) for (const b of nodes) {
      if (a === b) continue;
      const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.01, d = Math.sqrt(d2), f = 1800 / d2;
      a.vx += dx / d * f; a.vy += dy / d * f;
    }
    for (const l of links) {
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, f = 0.006 * l.w;
      l.s.vx += dx * f; l.s.vy += dy * f; l.t.vx -= dx * f; l.t.vy -= dy * f;
    }
    for (const n of nodes) {
      n.vx += (W / 2 - n.x) * 0.01; n.vy += (H / 2 - n.y) * 0.012;
      n.x = Math.min(W - n.r - 4, Math.max(n.r + 4, n.x + n.vx * cool)); n.y = Math.min(H - n.r - 18, Math.max(n.r + 4, n.y + n.vy * cool));
      n.vx *= 0.6; n.vy *= 0.6;
    }
  }
  svg.innerHTML =
    links.map(l => `<line x1="${l.s.x}" y1="${l.s.y}" x2="${l.t.x}" y2="${l.t.y}" stroke-width="${0.5 + l.w * 4}"/>`).join('') +
    nodes.map(n => `<g><circle data-t="${esc(n.t)}" cx="${n.x}" cy="${n.y}" r="${n.r}" fill="${n.color}" tabindex="0"><title>${esc(n.name)}</title></circle>` +
      `<text x="${n.x}" y="${n.y + n.r + 14}" text-anchor="middle">${esc(n.t)}</text></g>`).join('');
  $('legend').innerHTML = M.indexes.filter(x => x.genre !== 'Total market').map(x => `<i style="background:${idxColor[x.ticker]}"></i>${esc(x.genre)}`).join('');
}

// ---------- events ----------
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
$('cmp').addEventListener('click', () => {
  compare = !compare;
  $('cmp').setAttribute('aria-pressed', String(compare));
  $('k-cmp').hidden = !compare;
  redraw();
});
$('news-mine').addEventListener('click', () => { newsMode = 'mine'; newsShown = 25; drawNews(); });
$('news-all').addEventListener('click', () => { newsMode = 'all'; newsShown = 25; drawNews(); });
$('news-more').addEventListener('click', () => { newsShown += 25; drawNews(); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') search(e.target.value); });
document.querySelectorAll('.ranges button[data-d]').forEach(b => b.addEventListener('click', () => setRange(+b.dataset.d)));
document.addEventListener('click', e => {
  const b = e.target.closest('button[data-t]');
  if (b && M) openTicker(b.dataset.t);
});
$('net').addEventListener('click', e => { const c = e.target.closest('circle'); if (c) openTicker(c.dataset.t); });
$('net').addEventListener('keydown', e => { const c = e.target.closest('circle'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTicker(c.dataset.t); } });
const ro = new ResizeObserver(() => redraw());
ro.observe($('chart'));
}
