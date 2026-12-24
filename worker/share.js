// Rotation share Worker: takes the listener types that visitors choose to share from Use my data,
// stores them in a D1 table (schema.sql), and answers with how that visitor compares with everyone
// who shared. GET /types gives the random listener real types to deal; GET /count says how many.
// Keeps no IP address, cookie or user agent, and throws away anything that isn't the exact shape.

const GENRES = ['K-pop', 'J-pop', 'Mandopop', 'Afrobeats', 'Brazilian', 'Arabic & Turkish', 'South Asian', 'Latin', 'Reggae',
  'Russian', 'French', 'UK rap', 'Hyperpop', 'Hip-hop', 'R&B', 'Country', 'Jazz & classical', 'Electronic', 'Indie', 'Rock', 'Pop'];
const ONE_OF = {style: ['daily', 'binger', 'mixed'], time: ['night owl', 'early bird', 'daytime', 'evening'],
  breadth: ['explorer', 'balanced', 'loyal'], skips: ['skipper', 'average', 'finisher']};
const NUMBERS = {artists: 10000, minutes_per_day: 1440, skip_pct: 100, top_artist_pct: 100, top_10_pct: 100};
const SOURCES = ['spotify', 'lastfm', 'both'];
const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

function clean(b) {
  if (!b || typeof b !== 'object' || b.v !== 2 || !SOURCES.includes(b.source)) return null;
  const t = b.type;
  if (!t || typeof t !== 'object' || !Array.isArray(t.home) || t.home.length > 2 || !t.home.every(g => GENRES.includes(g))) return null;
  if (Object.keys(t).some(k => k !== 'home' && !(k in ONE_OF))) return null;
  const out = {source: b.source, home1: t.home[0] || null, home2: t.home[1] || null};
  for (const [k, list] of Object.entries(ONE_OF)) { if (!list.includes(t[k])) return null; out[k] = t[k]; }
  for (const [k, max] of Object.entries(NUMBERS)) { if (!int(b[k], max)) return null; out[k] = b[k]; }
  if (Object.keys(b).some(k => !['v', 'source', 'type', ...Object.keys(NUMBERS)].includes(k))) return null;
  return out;
}

export default {
  async fetch(req, env) {
    const origin = env.ALLOW_ORIGIN || '';
    const cors = {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, GET', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin'};
    const json = (o, extra = {}) => new Response(JSON.stringify(o), {headers: {...cors, 'Content-Type': 'application/json', ...extra}});
    const no = (status, text) => new Response(text, {status, headers: cors});
    if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
    const path = new URL(req.url).pathname;

    if (req.method === 'GET' && path === '/count') {
      const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM shares').first();
      return json({count: row ? row.n : 0});
    }
    if (req.method === 'GET' && path === '/types') {
      const total = (await env.DB.prepare('SELECT COUNT(*) AS n FROM shares').first())?.n || 0;
      const {results} = await env.DB.prepare(
        'SELECT home1, home2, style, time, breadth, skips, COUNT(*) AS n FROM shares GROUP BY 1, 2, 3, 4, 5, 6 ORDER BY n DESC LIMIT 200').all();
      return json({total, types: results}, {'Cache-Control': 'public, max-age=3600'});
    }
    if (req.method !== 'POST' || path !== '/share') return no(404, 'Not found');
    if (origin && req.headers.get('Origin') !== origin) return no(403, 'Wrong site');
    if (env.SHARE_LIMIT) {   // counts by address in memory only
      const {success} = await env.SHARE_LIMIT.limit({key: req.headers.get('CF-Connecting-IP') || 'unknown'});
      if (!success) return no(429, 'Too many shares, try again in a minute');
    }
    const text = await req.text();
    if (text.length > 2000) return no(413, 'Too big');
    let body; try { body = JSON.parse(text); } catch { return no(400, 'Not JSON'); }
    const s = clean(body);
    if (!s) return no(400, 'Not a Rotation listener type');

    // compare first, so the answer is about everyone else
    const c = await env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN minutes_per_day < ?1 THEN 1.0 WHEN minutes_per_day = ?1 THEN 0.5 ELSE 0 END) AS minutes_per_day,
        SUM(CASE WHEN artists < ?2 THEN 1.0 WHEN artists = ?2 THEN 0.5 ELSE 0 END) AS artists,
        SUM(CASE WHEN skip_pct < ?3 THEN 1.0 WHEN skip_pct = ?3 THEN 0.5 ELSE 0 END) AS skip_pct,
        SUM(CASE WHEN top_artist_pct < ?4 THEN 1.0 WHEN top_artist_pct = ?4 THEN 0.5 ELSE 0 END) AS top_artist_pct,
        SUM(CASE WHEN style = ?5 THEN 1 ELSE 0 END) AS same_style,
        SUM(CASE WHEN ?6 IS NOT NULL AND (home1 = ?6 OR home2 = ?6) THEN 1 ELSE 0 END) AS same_home
      FROM shares`).bind(s.minutes_per_day, s.artists, s.skip_pct, s.top_artist_pct, s.style, s.home1).first();
    await env.DB.prepare(`INSERT INTO shares (month, source, home1, home2, style, time, breadth, skips, artists, minutes_per_day, skip_pct, top_artist_pct, top_10_pct)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`)
      .bind(new Date().toISOString().slice(0, 7), s.source, s.home1, s.home2, s.style, s.time, s.breadth, s.skips,
        s.artists, s.minutes_per_day, s.skip_pct, s.top_artist_pct, s.top_10_pct).run();
    const total = c?.total || 0, pct = k => total ? Math.round(100 * (c[k] || 0) / total) : null;
    return json({total, beats: {minutes_per_day: pct('minutes_per_day'), artists: pct('artists'), skip_pct: pct('skip_pct'), top_artist_pct: pct('top_artist_pct')},
      same_style: c?.same_style || 0, same_home: c?.same_home || 0});
  },
};
