// Procedural level designer. Produces level definitions (layout + objectives) for
// all 300 levels; build-levels.mjs then calibrates moves and star thresholds by simulation.
import { mulberry32 } from '../public/js/engine.js';

export const COLS = 7, ROWS = 8;

const SHAPES = {
  full: () => true,
  notch: (r, c) => !((r === 0 || r === ROWS - 1) && (c === 0 || c === COLS - 1)),
  topnotch: (r, c) => !(r === 0 && (c === 0 || c === COLS - 1)),
  hourglass: (r, c) => !((r === 3 || r === 4) && (c === 0 || c === COLS - 1)),
  pillar: (r, c) => !((r === 3 || r === 4) && c === 3),
  ring: (r, c) => !((r === 3 || r === 4) && (c === 2 || c === 4)) ,
  arch: (r, c) => !(r >= 6 && c === 3),
  diamond: (r, c) => { const d = Math.abs(c - 3); return !(r === 0 && d >= 2) && !(r === ROWS - 1 && d >= 2) && !(r === 1 && d === 3) && !(r === ROWS - 2 && d === 3); },
  bowl: (r, c) => !(r <= 1 && c === 3),
  wings: (r, c) => !((r === 0 || r === 1) && c === 3) && !((r === 6 || r === 7) && (c === 0 || c === 6)),
  zig: (r, c) => !((r === 2 && c === 1) || (r === 2 && c === 5) || (r === 5 && c === 3)),
};
const SHAPE_KEYS = Object.keys(SHAPES);

export function tierOf(i) { return i === 29 || i === 19 || i === 9 ? 2 : i % 5 === 4 ? 1 : 0; }

export function designLevel(n) {
  const w = Math.floor((n - 1) / 30), i = (n - 1) % 30;
  const rng = mulberry32(n * 7919 + 13);
  const ri = k => Math.floor(rng() * k);
  const pick = a => a[ri(a.length)];
  const tier = tierOf(i);
  const prog = i / 29; // progress through world 0..1
  const level = { n, w, i, tier, cols: COLS, rows: ROWS, colors: (w === 0 && i < 12) ? 4 : 5, vowels: 0.4, obj: [] };

  // shape
  let shape = 'full';
  if (n > 4) shape = i % 3 === 0 ? 'full' : pick(SHAPE_KEYS.slice(1, Math.min(SHAPE_KEYS.length, 3 + w + Math.floor(prog * 6))));
  const grid = [];
  for (let r = 0; r < ROWS; r++) { grid.push([]); for (let c = 0; c < COLS; c++) grid[r].push(SHAPES[shape](r, c) ? '.' : '_'); }
  const valid = (r, c) => r >= 0 && c >= 0 && r < ROWS && c < COLS && grid[r][c] !== '_';
  const setSym = (r, c, ch) => { if (valid(r, c)) grid[r][c] = ch; if (valid(r, COLS - 1 - c)) grid[r][COLS - 1 - c] = ch; };
  const plain = (r, c) => valid(r, c) && grid[r][c] === '.';

  const placeIce = (amount, double) => { // patterns
    const pat = ri(4);
    const cells = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!plain(r, c)) continue;
      let on = false;
      if (pat === 0) on = r >= ROWS - Math.ceil(amount / COLS);
      else if (pat === 1) on = Math.abs(c - 3) + Math.abs(r - 3.5) <= amount / 6;
      else if (pat === 2) on = (r + c) % 2 === 0 && r >= ROWS - Math.ceil(amount / 3.5);
      else on = c <= 1 || c >= COLS - 2 ? r >= ROWS - Math.ceil(amount / 4) : false;
      if (on) cells.push([r, c]);
    }
    for (const [r, c] of cells.slice(0, amount + 4)) grid[r][c] = double && (r + c) % 3 !== 0 ? 'I' : 'i';
  };
  const placeSym = (count, ch, rowMin, rowMax) => {
    let placed = 0;
    for (let tries = 0; tries < 200 && placed < count; tries++) {
      const r = rowMin + ri(rowMax - rowMin + 1), c = ri(Math.ceil(COLS / 2));
      if (!plain(r, c) || !plain(r, COLS - 1 - c)) continue;
      setSym(r, c, ch); placed += c === (COLS - 1) / 2 ? 1 : 2;
    }
  };
  const crateBand = (hpMax) => {
    const r = 3 + ri(3);
    for (let c = 0; c < COLS; c++) if (plain(r, c) && (c % 2 === 0 || rng() < 0.4)) grid[r][c] = String(1 + ri(hpMax));
  };

  const scoreLevel = () => level.obj.push({ t: 'score', n: 0 });
  const colorObj = (k = 1) => {
    const cs = [0, 1, 2, 3, 4].slice(0, level.colors).sort(() => rng() - 0.5).slice(0, k);
    for (const c of cs) level.obj.push({ t: 'color', c, n: Math.round((12 + w * 1.5 + prog * 10 + tier * 5) / k * (k > 1 ? 1.3 : 1)) });
  };
  const letterObj = () => {
    const ch = pick(['e', 'a', 'o', 'i', 's', 't', 'r', 'n', 'l', 'e', 'a']);
    level.obj.push({ t: 'letter', ch, n: Math.round(6 + prog * 5 + tier * 3 + w * 0.4) });
  };
  const iceLvl = (amt, dbl) => { placeIce(amt, dbl); level.obj.push({ t: 'ice', n: 0 }); };
  const longObj = (len) => level.obj.push({ t: 'long', len, n: Math.max(2, Math.round((len === 4 ? 6 : len === 5 ? 3 : 2) + prog * 2 + tier)) });

  const twist = (kind) => {
    switch (kind) {
      case 'ice': iceLvl(Math.round((w ? 14 : 8) + prog * 12 + tier * 4 + Math.min(w, 4)), w >= 1 && (rng() < 0.4 + prog * 0.4)); break;
      case 'relic': level.relics = { total: Math.round(2 + prog * 2 + tier), max: tier ? 2 : 1 + (prog > 0.5 ? 1 : 0) }; level.obj.push({ t: 'relic', n: level.relics.total }); break;
      case 'crate': { const hp = Math.min(3, 1 + Math.floor(prog * 2) + (tier ? 1 : 0)); crateBand(hp); if (w >= 3 && (prog > 0.25 || tier)) crateBand(hp); if (prog > 0.3) placeSym(2 + tier * 2, String(1 + ri(Math.min(3, hp + 1))), 0, 2); } level.obj.push({ t: 'crate', n: 0 }); break;
      case 'lava': placeSym(2 + (prog > 0.5 ? 1 : 0) + tier, 'v', ROWS - 4, ROWS - 1); level.obj.push({ t: 'lava', n: 1 }); break;
      case 'timer': level.timers = { start: Math.max(6, 11 - Math.floor(prog * 4) - tier), chance: 0.05 + prog * 0.04, max: 1 + (prog > 0.4 ? 1 : 0) + (tier ? 1 : 0) }; placeSym(1, 't', 1, 3); level.obj.push({ t: 'timer', n: Math.round(3 + prog * 4 + tier * 2) }); break;
      case 'fog': placeSym(4 + Math.round(prog * 8) + tier * 2, 'f', 0, ROWS - 1); level.fogSpawn = 0.04 + prog * 0.06; break;
      case 'lock': placeSym(4 + Math.round(prog * 6) + tier * 2, 'l', 1, ROWS - 1); break;
      case 'gold': level.gold = 0.06; level.obj.push({ t: 'gold', n: Math.round(5 + prog * 6 + tier * 2) }); break;
      case 'long': longObj(pick(prog < 0.3 ? [4, 5] : [5, 5, 6])); break;
      case 'mono': level.obj.push({ t: 'mono', n: Math.round(2 + prog * 2 + tier) }); break;
      case 'color': colorObj(rng() < 0.3 + prog * 0.4 ? 2 : 1); break;
      case 'letter': letterObj(); break;
      case 'score': scoreLevel(); break;
    }
  };

  // world-specific design
  const plan = [];
  if (w === 0) {
    if (i < 3) plan.push('score');
    else if (i < 8) plan.push(i % 2 ? 'color' : 'letter');
    else if (i < 14) plan.push(i % 3 === 0 ? 'score' : 'ice');
    else plan.push(pick(['ice', 'color', 'letter', 'long', 'ice']), ...(prog > 0.6 && rng() < 0.5 ? [pick(['color', 'letter'])] : []));
  } else if (w === 1) { plan.push('ice'); if (rng() < 0.3 + prog * 0.4) plan.push(pick(['letter', 'color'])); }
  else if (w === 2) { plan.push('relic'); if (rng() < 0.5) plan.push('ice'); if (prog > 0.5 && rng() < 0.3) plan.push('color'); }
  else if (w === 3) { plan.push(i % 3 === 1 ? 'lava' : 'crate'); if (prog > 0.35 && rng() < 0.6) plan.push(i % 3 === 1 ? 'crate' : 'lava'); if (rng() < 0.3) plan.push('ice'); }
  else if (w === 4) { plan.push('timer'); if (rng() < 0.6) plan.push(pick(['crate', 'ice', 'color'])); }
  else if (w === 5) { plan.push('fog', pick(['ice', 'relic', 'color', 'letter', 'crate'])); }
  else if (w === 6) { plan.push('lock', pick(['crate', 'ice', 'color', 'relic'])); }
  else if (w === 7) { level.vowels = 0.32 - prog * 0.03; plan.push('gold'); if (rng() < 0.6) plan.push(pick(['lock', 'ice', 'crate', 'letter'])); }
  else if (w === 8) { plan.push(pick(['long', 'mono', 'score', 'long'])); if (rng() < 0.5) plan.push(pick(['color', 'ice', 'crate', 'timer'])); }
  else { level.flip = i < 3 ? 4 : pick([3, 4, 5]); const pool = ['ice', 'relic', 'crate', 'lava', 'timer', 'fog', 'lock', 'gold', 'long', 'color']; plan.push(pick(pool)); if (rng() < 0.4 + prog * 0.4) plan.push(pick(pool)); }

  const uniq = [...new Set(plan)];
  // fog/lock twists don't carry their own objective; pair them with one
  for (const k of uniq) twist(k);
  if (!level.obj.length) scoreLevel();
  // relic and score objectives don't mix well; keep it clean
  if (level.obj.some(o => o.t === 'score') && level.obj.length > 1) level.obj = level.obj.filter(o => o.t !== 'score');
  level.layout = grid.map(r => r.join(''));
  level.meter = 26 + w * 2;
  level.shape = shape;
  return level;
}
