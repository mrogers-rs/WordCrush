// Procedural level designer for the clear-the-board game. Produces each level's board size,
// colours, letter mix and twist layout; build-levels.mjs then picks a seed the solver can
// clear and sets the star par.
import { mulberry32 } from '../public/js/engine.js';

export function tierOf(i) { return i === 29 || i === 19 || i === 9 ? 2 : i % 5 === 4 ? 1 : 0; }

// Board size ramps up inside each world (later worlds start a bit bigger).
function sizeFor(w, i, tier) {
  const steps = [[5, 5], [5, 6], [6, 6], [6, 7], [7, 7], [7, 8]];
  let k = Math.min(steps.length - 1, Math.floor(i / 6) + Math.min(2, Math.floor(w / 2)) + (tier ? 1 : 0));
  if (w === 0 && i < 3) k = 0;
  const [cols, rows] = steps[k];
  return { cols, rows };
}

const SHAPES = {
  full: () => true,
  notch: (r, c, R, C) => !((r === 0 || r === R - 1) && (c === 0 || c === C - 1)),
  topnotch: (r, c, R, C) => !(r === 0 && (c === 0 || c === C - 1)),
  pillar: (r, c, R, C) => !(r === Math.floor(R / 2) && c === Math.floor(C / 2) && C % 2),
  diamond: (r, c, R, C) => { const m = (C - 1) / 2, d = Math.abs(c - m); return !(r === 0 && d >= m - 0.5) && !(r === R - 1 && d >= m - 0.5); },
  bowl: (r, c, R, C) => !(r === 0 && Math.abs(c - (C - 1) / 2) < 1),
  zig: (r, c, R, C) => !((r === 1 && c === 1) || (r === 1 && c === C - 2)),
};
const SHAPE_KEYS = Object.keys(SHAPES);

export function designLevel(n) {
  const w = Math.floor((n - 1) / 30), i = (n - 1) % 30;
  const rng = mulberry32(n * 7919 + 13);
  const ri = k => Math.floor(rng() * k);
  const pick = a => a[ri(a.length)];
  const tier = tierOf(i);
  const prog = i / 29;
  const { cols: COLS, rows: ROWS } = sizeFor(w, i, tier);
  const colors = w === 0 ? (i < 8 ? 3 : 4) : tier === 2 || (w >= 6 && prog > 0.6) ? 5 : 4;
  const level = { n, w, i, tier, cols: COLS, rows: ROWS, colors, vowels: 0.42, letters: 0.45 };

  let shape = 'full';
  // boards stay rectangular so empty columns can close up
  const grid = [];
  for (let r = 0; r < ROWS; r++) { grid.push([]); for (let c = 0; c < COLS; c++) grid[r].push(SHAPES[shape](r, c, ROWS, COLS) ? '.' : '_'); }
  const valid = (r, c) => r >= 0 && c >= 0 && r < ROWS && c < COLS && grid[r][c] !== '_';
  const plain = (r, c) => valid(r, c) && grid[r][c] === '.';
  const setSym = (r, c, ch) => { if (plain(r, c)) grid[r][c] = ch; if (plain(r, COLS - 1 - c)) grid[r][COLS - 1 - c] = ch; };
  const scatter = (count, ch, rowMin = 0, rowMax = ROWS - 1) => {
    let placed = 0;
    for (let tries = 0; tries < 300 && placed < count; tries++) {
      const r = rowMin + ri(rowMax - rowMin + 1), c = ri(Math.ceil(COLS / 2));
      if (!plain(r, c) || !plain(r, COLS - 1 - c)) continue;
      setSym(r, c, ch); placed += c === (COLS - 1) / 2 ? 1 : 2;
    }
  };
  const cellCount = grid.flat().filter(x => x !== '_').length;
  const amt = (lo, hi) => Math.round((lo + (hi - lo) * prog + tier * 2) * cellCount / 49);

  const twist = kind => {
    switch (kind) {
      case 'ice': scatter(amt(4, 12), 'i', Math.floor(ROWS / 3)); if (w >= 1 && prog > 0.3) scatter(amt(1, 5), 'I', Math.floor(ROWS / 2)); break;
      case 'relic': scatter(Math.round(1 + prog * 2 + tier), 'r', 0, 1); break;
      case 'crate': scatter(amt(3, 8), String(1 + ri(Math.min(3, 1 + Math.floor(prog * 2) + (tier ? 1 : 0)))), 2, ROWS - 1); break;
      case 'timer': level.timerStart = Math.max(7, 12 - Math.floor(prog * 4) - tier); scatter(1 + (prog > 0.5 ? 1 : 0), 't', 0, ROWS - 2); break;
      case 'fog': scatter(amt(4, 10), 'f'); break;
      case 'lock': scatter(amt(3, 8), 'l', 1); break;
    }
  };

  const plan = [];
  if (w === 0) { if (i >= 12 && rng() < 0.5) plan.push('ice'); }
  else if (w === 1) plan.push('ice');
  else if (w === 2) { plan.push('relic'); if (rng() < 0.4) plan.push('ice'); }
  else if (w === 3) { plan.push('crate'); if (prog > 0.4 && rng() < 0.4) plan.push('ice'); }
  else if (w === 4) { plan.push('timer'); if (rng() < 0.5) plan.push(pick(['crate', 'ice'])); }
  else if (w === 5) plan.push('fog', ...(rng() < 0.5 ? [pick(['ice', 'relic', 'crate'])] : []));
  else if (w === 6) plan.push('lock', ...(rng() < 0.5 ? [pick(['crate', 'ice', 'relic'])] : []));
  else if (w === 7) { level.vowels = 0.36; plan.push(pick(['crate', 'ice', 'lock'])); }
  else if (w === 8) { level.letters = 0.6; plan.push(pick(['ice', 'crate', 'fog', 'timer'])); }
  else { level.flip = pick([3, 4, 5]); const pool = ['ice', 'relic', 'crate', 'timer', 'fog', 'lock']; plan.push(pick(pool)); if (rng() < 0.3 + prog * 0.4) plan.push(pick(pool)); }
  for (const k of new Set(plan)) twist(k);
  level.layout = grid.map(r => r.join(''));
  level.meter = 22 + w * 2;
  level.shape = shape;
  return level;
}
