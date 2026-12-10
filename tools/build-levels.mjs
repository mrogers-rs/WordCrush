// Generates public/data/levels.json. Each level is simulated with a human-like bot to
// pick a fair move budget, score target and star thresholds for its difficulty tier.
// Usage: node tools/build-levels.mjs [from] [to]
import fs from 'node:fs';
import { Engine, mulberry32 } from '../public/js/engine.js';
import { Trie } from '../public/js/trie.js';
import { WORLDS } from '../public/js/worlds.js';
import { designLevel } from './levelgen.mjs';
import { botMove } from './bot.mjs';

const words = fs.readFileSync('public/data/words.txt', 'utf8').split('\n');
const common = fs.readFileSync('public/data/common.txt', 'utf8').split('\n');
const trie = new Trie(words), hintTrie = new Trie(common);
const wordSet = new Set(words);
const themes = WORLDS.map(w => new Set(w.words.split(' ').filter(x => wordSet.has(x))));

const quant = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))]; };
const SIMS = +process.env.SIMS || 10;

function sim(def, seed, maxMoves, frenzy) {
  const rng = mulberry32(seed);
  const eng = new Engine({ ...def, moves: maxMoves }, { trie, hintTrie, rng, themeWords: themes[def.w] });
  const traj = [0];
  let done = Infinity;
  while (eng.status === 'play') {
    const m = botMove(eng, rng);
    if (!m) break;
    eng.play(m.path);
    traj.push(eng.score);
    if (eng.status === 'won') done = eng.movesUsed;
  }
  if (eng.status === 'won' && frenzy) eng.frenzy();
  return { done, traj, won: eng.status === 'won', score: eng.score, reason: eng.loseReason };
}

const from = +process.argv[2] || 1, to = +process.argv[3] || 300;
const out = fs.existsSync('public/data/levels.json') ? JSON.parse(fs.readFileSync('public/data/levels.json', 'utf8')) : [];
const t0 = Date.now();
for (let n = from; n <= to; n++) {
  let def = designLevel(n);
  const winRate = [0.9, 0.7, 0.55][def.tier] - (def.w * 0.012) - (def.i / 29) * 0.06;
  const isScore = def.obj.length === 1 && def.obj[0].t === 'score';
  let moves;
  if (isScore) {
    moves = 12 + Math.round(def.i / 6) + def.tier * 2;
    const scores = [];
    def.obj[0].n = 1e9;
    for (let s = 0; s < SIMS; s++) { const r = sim(def, n * 1000 + s, moves, false); scores.push(r.traj[Math.min(moves, r.traj.length - 1)]); }
    def.obj[0].n = Math.max(500, Math.round(quant(scores, 1 - winRate) / 100) * 100);
  } else {
    for (let attempt = 0; attempt < 6; attempt++) {
      const dones = [];
      for (let s = 0; s < SIMS; s++) dones.push(sim(def, n * 1000 + s, 60, false).done);
      const q = quant(dones, winRate);
      if (q !== Infinity && q <= 34) { moves = Math.max(10, Math.min(40, q + (def.tier === 0 ? 3 : 2))); break; }
      // too hard: soften counted objectives
      for (const o of def.obj) if (['color', 'letter', 'relic', 'gold', 'timer', 'long', 'mono'].includes(o.t)) o.n = Math.max(1, Math.round(o.n * 0.75));
      if (def.relics) def.relics.total = Math.max(1, Math.round(def.relics.total * 0.75)), def.obj.forEach(o => { if (o.t === 'relic') o.n = def.relics.total; });
      if (def.timers) def.timers.start += 2;
      if (attempt >= 3) def.layout = def.layout.map(row => row.replace(/[23]/g, '1').replace(/I/g, 'i'));
    }
    if (!moves) { moves = 40; console.warn('level', n, 'very hard'); }
  }
  def.moves = moves;
  // star thresholds from final scores (with end-of-level bonus)
  const finals = [];
  let wins = 0;
  for (let s = 0; s < SIMS; s++) { const r = sim(def, n * 7777 + s, moves, true); if (r.won) { wins++; finals.push(r.score); } }
  const base = isScore ? def.obj[0].n : 0;
  const s2 = Math.max(base * 1.25, finals.length ? quant(finals, 0.45) : base * 1.3);
  const s3 = Math.max(base * 1.6, finals.length ? quant(finals, 0.85) : base * 1.7, s2 * 1.2);
  def.stars = [base, Math.round(s2 / 100) * 100, Math.round(s3 / 100) * 100];
  def.botWin = +(wins / SIMS).toFixed(2);
  delete def.i;
  out[n - 1] = def;
  if (n % 10 === 0 || n === to) console.log(`level ${n} moves ${moves} win ${def.botWin} obj ${def.obj.map(o => o.t + ':' + o.n).join(',')} stars ${def.stars} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
fs.writeFileSync('public/data/levels.json', JSON.stringify(out));
