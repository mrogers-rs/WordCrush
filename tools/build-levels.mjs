// Generates public/data/levels.json. Each level is simulated with a human-like bot to
// pick a fair move budget and star thresholds (moves left) for its difficulty tier.
// Usage: SIMS=14 node tools/build-levels.mjs [from] [to]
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
const SIMS = +process.env.SIMS || 12;

function sim(def, seed, maxMoves) {
  const rng = mulberry32(seed);
  const eng = new Engine({ ...def, moves: maxMoves }, { trie, hintTrie, rng, themeWords: themes[def.w] });
  for (let guard = 0; guard < 200 && eng.status === 'play'; guard++) {
    const m = botMove(eng, rng);
    if (!m) break;
    eng.play(m.path);
  }
  return { won: eng.status === 'won', used: maxMoves - eng.movesLeftAtWin, left: eng.movesLeftAtWin };
}

const from = +process.argv[2] || 1, to = +process.argv[3] || 300;
const out = fs.existsSync('public/data/levels.json') ? JSON.parse(fs.readFileSync('public/data/levels.json', 'utf8')) : [];
const t0 = Date.now();
for (let n = from; n <= to; n++) {
  const def = designLevel(n);
  const winRate = [0.95, 0.82, 0.68][def.tier] - def.w * 0.01 - (def.i / 29) * 0.04;
  let moves;
  for (let attempt = 0; attempt < 6; attempt++) {
    const used = [];
    for (let s = 0; s < SIMS; s++) { const r = sim(def, n * 1000 + s + attempt * 97, 60); used.push(r.won ? r.used : Infinity); }
    const q = quant(used, winRate);
    if (q !== Infinity && q <= 32) { moves = Math.max(10, Math.min(36, q + (def.tier === 0 ? 3 : 2))); break; }
    for (const o of def.obj) if (['color', 'relic', 'gold', 'timer', 'word'].includes(o.t)) o.n = Math.max(1, Math.round(o.n * 0.75));
    if (def.relics) { def.relics.total = Math.max(1, Math.round(def.relics.total * 0.75)); def.obj.forEach(o => { if (o.t === 'relic') o.n = def.relics.total; }); }
    if (def.timers) def.timers.start += 2;
    if (attempt >= 2) def.layout = def.layout.map(row => row.replace(/[23]/g, '1').replace(/I/g, 'i'));
  }
  if (!moves) { moves = 36; console.warn('level', n, 'very hard'); }
  def.moves = moves;
  const left = [];
  let wins = 0;
  for (let s = 0; s < SIMS; s++) { const r = sim(def, n * 7777 + s, moves); if (r.won) { wins++; left.push(r.left); } }
  // humans are slower than the bot: keep star thresholds modest
  const s2 = Math.max(1, Math.min(left.length ? quant(left, 0.25) : 1, Math.floor(moves * 0.15)));
  const s3 = Math.max(s2 + 1, Math.min(left.length ? quant(left, 0.6) : 3, Math.floor(moves * 0.35)));
  def.stars = [0, s2, s3];
  def.botWin = +(wins / SIMS).toFixed(2);
  delete def.i;
  out[n - 1] = def;
  if (n % 10 === 0 || n === to) console.log(`level ${n} moves ${moves} win ${def.botWin} obj ${def.obj.map(o => o.t + ':' + o.n).join(',')} stars ${def.stars} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
fs.writeFileSync('public/data/levels.json', JSON.stringify(out));
