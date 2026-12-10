// Generates public/data/levels.json. Each designed level gets a fixed board seed, then a
// human-like bot clears it many times to set a fair move limit and star thresholds.
// Usage: SIMS=16 node tools/build-levels.mjs [from] [to]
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
const SIMS = +process.env.SIMS || 16;

function sim(def, botSeed, moves = 99) {
  const rng = mulberry32(botSeed);
  const eng = new Engine({ ...def, moves }, { trie, hintTrie, themeWords: themes[def.w] });
  for (let guard = 0; guard < 150 && eng.status === 'play'; guard++) {
    const m = botMove(eng, rng);
    if (!m) break;
    eng.play(m.path);
  }
  return { won: eng.status === 'won', swept: eng.swept, used: eng.used, left: eng.movesLeftAtWin, shuffles: eng.shuffles };
}

const from = +process.argv[2] || 1, to = +process.argv[3] || 300;
const out = fs.existsSync('public/data/levels.json') ? JSON.parse(fs.readFileSync('public/data/levels.json', 'utf8')) : [];
const t0 = Date.now();
for (let n = from; n <= to; n++) {
  const def = designLevel(n);
  def.seed = n * 1000;
  const winRate = [0.93, 0.8, 0.66][def.tier] - def.w * 0.01 - (def.i / 29) * 0.04;
  let res = [];
  for (let s = 0; s < SIMS; s++) res.push(sim(def, n * 31 + s));
  if (res.filter(r => !r.won).length > SIMS / 2 && def.timerStart) { def.timerStart += 4; res = []; for (let s = 0; s < SIMS; s++) res.push(sim(def, n * 31 + s)); }
  const used = res.map(r => (r.won ? r.used : Infinity));
  let q = quant(used, winRate);
  if (q === Infinity) { q = Math.max(...used.filter(isFinite), 10); console.warn('level', n, 'bot often fails'); }
  def.moves = Math.max(5, Math.min(40, q + (def.tier === 0 ? 2 : 1)));
  const check = [];
  for (let s = 0; s < SIMS; s++) check.push(sim(def, n * 7777 + s, def.moves));
  const left = check.filter(r => r.won).map(r => r.left);
  const s2 = Math.max(1, Math.min(left.length ? quant(left, 0.3) : 1, Math.floor(def.moves * 0.2)));
  const s3 = Math.max(s2 + 1, Math.min(left.length ? quant(left, 0.7) : 2, Math.floor(def.moves * 0.4)));
  def.stars = [0, s2, s3];
  def.botWin = +(left.length / SIMS).toFixed(2);
  const swept = check.filter(r => r.swept).length, shuf = check.reduce((a, r) => a + r.shuffles, 0) / SIMS;
  delete def.i;
  out[n - 1] = def;
  if (n % 10 === 0 || n === to) console.log(`level ${n} ${def.cols}x${def.rows} c${def.colors} moves ${def.moves} win ${def.botWin} swept ${swept} shuf ${shuf.toFixed(1)} stars ${def.stars} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
fs.writeFileSync('public/data/levels.json', JSON.stringify(out.slice(0, 300)));
