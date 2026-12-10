// Global leaderboard API (Cloudflare Pages Function).
// Requires a D1 database bound to this Pages project as `DB` (Settings → Bindings).
// The schema is created automatically on first use.
//   POST /api/scores       { id, token, name, scores: [[level, score, stars], ...] }
//   GET  /api/leaderboard  ?type=global&sort=score|stars&id=...   or   ?type=level&level=N&id=...
import BLOCK from '../../lib/blocklist.json';

const MAX_LEVEL = 300;
const MAX_SCORE = 20000; // points = 1000 + 250 × moves left
let ready = false;

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

async function init(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, token TEXT NOT NULL, name TEXT NOT NULL, total INTEGER NOT NULL DEFAULT 0, stars INTEGER NOT NULL DEFAULT 0, levels INTEGER NOT NULL DEFAULT 0, created INTEGER, updated INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS scores (player TEXT NOT NULL, level INTEGER NOT NULL, score INTEGER NOT NULL, stars INTEGER NOT NULL, updated INTEGER, PRIMARY KEY (player, level))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_players_total ON players (total DESC)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_players_stars ON players (stars DESC, total DESC)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_scores_level ON scores (level, score DESC)`),
  ]);
  ready = true;
}

async function sha(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function badName(name) {
  const flat = name.toLowerCase().replace(/[^a-z]/g, '');
  const tokens = name.toLowerCase().split(/[^a-z]+/);
  return BLOCK.some(w => (w.length >= 4 ? flat.includes(w) : tokens.includes(w)));
}

async function postScores(request, db) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
  const { id, token } = body || {};
  if (typeof id !== 'string' || !/^[a-f0-9]{16}$/.test(id) || typeof token !== 'string' || token.length < 16 || token.length > 64) return json({ error: 'bad identity' }, 400);
  const name = String(body.name || '').trim().replace(/\s+/g, ' ');
  if (!/^[A-Za-z0-9 _.-]{3,18}$/.test(name)) return json({ error: 'invalid name' }, 400);
  if (badName(name)) return json({ error: 'name not allowed' }, 400);
  const scores = Array.isArray(body.scores) ? body.scores.slice(0, MAX_LEVEL) : [];
  const now = Date.now();
  const hash = await sha(token);
  const existing = await db.prepare('SELECT token FROM players WHERE id = ?').bind(id).first();
  if (existing && existing.token !== hash) return json({ error: 'forbidden' }, 403);
  const stmts = [];
  if (!existing) stmts.push(db.prepare('INSERT INTO players (id, token, name, created, updated) VALUES (?, ?, ?, ?, ?)').bind(id, hash, name, now, now));
  else stmts.push(db.prepare('UPDATE players SET name = ?, updated = ? WHERE id = ?').bind(name, now, id));
  for (const row of scores) {
    if (!Array.isArray(row)) continue;
    const [level, score, stars] = row.map(Number);
    if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) continue;
    if (!Number.isFinite(score) || score < 0) continue;
    const sc = Math.min(Math.round(score), MAX_SCORE), st = Math.max(0, Math.min(3, Math.round(stars) || 0));
    stmts.push(db.prepare(`INSERT INTO scores (player, level, score, stars, updated) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (player, level) DO UPDATE SET score = MAX(score, excluded.score), stars = MAX(stars, excluded.stars), updated = excluded.updated`).bind(id, level, sc, st, now));
  }
  stmts.push(db.prepare(`UPDATE players SET total = COALESCE((SELECT SUM(score) FROM scores WHERE player = ?1), 0),
    stars = COALESCE((SELECT SUM(stars) FROM scores WHERE player = ?1), 0), levels = (SELECT COUNT(*) FROM scores WHERE player = ?1) WHERE id = ?1`).bind(id));
  await db.batch(stmts);
  const me = await db.prepare('SELECT total, stars, levels FROM players WHERE id = ?').bind(id).first();
  const rank = await db.prepare('SELECT COUNT(*) + 1 AS rank FROM players WHERE total > ?').bind(me.total).first();
  return json({ ok: true, total: me.total, stars: me.stars, levels: me.levels, rank: rank.rank });
}

async function getBoard(url, db) {
  const type = url.searchParams.get('type') || 'global';
  const id = url.searchParams.get('id') || '';
  if (type === 'level') {
    const level = parseInt(url.searchParams.get('level'), 10);
    if (!(level >= 1 && level <= MAX_LEVEL)) return json({ error: 'bad level' }, 400);
    const top = await db.prepare(`SELECT p.id, p.name, s.score, s.stars FROM scores s JOIN players p ON p.id = s.player WHERE s.level = ? ORDER BY s.score DESC, s.updated ASC LIMIT 50`).bind(level).all();
    const count = await db.prepare('SELECT COUNT(*) AS n FROM scores WHERE level = ?').bind(level).first();
    let me = null;
    const mine = id && await db.prepare('SELECT p.name, s.score, s.stars FROM scores s JOIN players p ON p.id = s.player WHERE s.level = ? AND s.player = ?').bind(level, id).first();
    if (mine) {
      const r = await db.prepare('SELECT COUNT(*) + 1 AS rank FROM scores WHERE level = ? AND score > ?').bind(level, mine.score).first();
      me = { ...mine, rank: r.rank, total: count.n };
    }
    return json({ top: top.results.map(({ id: pid, ...r }) => ({ ...r, me: pid === id })), me, count: count.n });
  }
  const byStars = url.searchParams.get('sort') === 'stars';
  const order = byStars ? 'stars DESC, total DESC' : 'total DESC, stars DESC';
  const top = await db.prepare(`SELECT id, name, total, stars, levels FROM players WHERE levels > 0 ORDER BY ${order} LIMIT 50`).all();
  const count = await db.prepare('SELECT COUNT(*) AS n FROM players WHERE levels > 0').first();
  let me = null;
  const mine = id && await db.prepare('SELECT name, total, stars, levels FROM players WHERE id = ?').bind(id).first();
  if (mine && mine.levels > 0) {
    const r = byStars
      ? await db.prepare('SELECT COUNT(*) + 1 AS rank FROM players WHERE levels > 0 AND (stars > ?1 OR (stars = ?1 AND total > ?2))').bind(mine.stars, mine.total).first()
      : await db.prepare('SELECT COUNT(*) + 1 AS rank FROM players WHERE levels > 0 AND total > ?').bind(mine.total).first();
    me = { ...mine, rank: r.rank };
  }
  return json({ top: top.results.map(({ id: pid, ...r }) => ({ ...r, me: pid === id })), me, count: count.n });
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'leaderboard not configured' }, 503);
  const route = (params.route || []).join('/');
  const url = new URL(request.url);
  try {
    await init(db);
    if (route === 'scores' && request.method === 'POST') return await postScores(request, db);
    if (route === 'leaderboard' && request.method === 'GET') return await getBoard(url, db);
    return json({ error: 'not found' }, 404);
  } catch (e) {
    return json({ error: 'server error' }, 500);
  }
}
