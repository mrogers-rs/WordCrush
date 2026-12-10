// Pure game engine: board state, matching & spelling, specials, blockers, gravity and
// objectives. No DOM access, so it runs in the browser and in Node (level calibration).
//
// The board holds coloured tiles. Some are plain gems, some are letter blocks.
// One gesture, two kinds of move (both need 3+ touching tiles, any direction):
//   MATCH — every tile the same colour. Clears them.
//   WORD  — every tile a letter block, spelling a word (any colours). Clears them and
//           splashes all 8 neighbours (cracks ice, damages blockers). 4+ letters = free move.
// Every action returns "steps"; each step carries a snapshot of the board after it was
// applied, which the UI animates one by one.
import { nextLetter, isVowel, spelled } from './letters.js';

const D8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const D4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SPECIAL_INFO = {
  rh: { name: 'Rocket', desc: 'Clears its whole row' },
  rv: { name: 'Rocket', desc: 'Clears its whole column' },
  bomb: { name: 'Bomb', desc: 'Blasts everything around it' },
  prism: { name: 'Prism', desc: 'Clears every tile of its colour' },
  pw: { name: 'World Power', desc: '' },
};
// Tiles needed to build a special
export const MATCH_SPECIAL = { rocket: 5, bomb: 7, prism: 9 };
export const WORD_SPECIAL = { rocket: 4, bomb: 5, prism: 6 };
export const FREE_WORD_LEN = 4;

export class Engine {
  constructor(level, { trie, hintTrie = null, rng = Math.random, themeWords = new Set() } = {}) {
    this.L = level;
    this.trie = trie;
    this.hintTrie = hintTrie || trie;
    this.rng = rng;
    this.theme = themeWords;
    this.rows = level.rows;
    this.cols = level.cols;
    this.nColors = level.colors || 5;
    this.letterRate = level.letters ?? 0.45;
    this.nextId = 1;
    this.moves = level.moves;
    this.turns = 0;
    this.score = 0;
    this.meter = 0;
    this.meterCap = level.meter || 30;
    this.gravity = 1; // 1 = down, -1 = up
    this.status = 'play';
    this.loseReason = null;
    this.movesLeftAtWin = 0;
    this.relicsSpawned = 0;
    this.stats = { color: Array(5).fill(0), relic: 0, gold: 0, timer: 0, words: 0, matches: 0, theme: 0, free: 0, best: '' };
    this.mask = []; this.grid = []; this.ice = [];
    this.initialIce = 0;
    this.parseLayout();
    this.fillBoard(true);
    this.initial = this.countRemaining();
  }

  // ---------- setup ----------
  parseLayout() {
    const lay = this.L.layout;
    const at = (r, c) => (lay && lay[r] && lay[r][c]) || '.';
    for (let r = 0; r < this.rows; r++) {
      this.mask.push([]); this.grid.push([]); this.ice.push([]);
      for (let c = 0; c < this.cols; c++) { this.mask[r].push(at(r, c) !== '_'); this.ice[r].push(0); this.grid[r].push(null); }
    }
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const ch = at(r, c);
        if (ch === '_') continue;
        switch (ch) {
          case 'i': this.ice[r][c] = 1; break;
          case 'I': this.ice[r][c] = 2; break;
          case '1': case '2': case '3': this.grid[r][c] = this.mk({ k: 'C', hp: +ch }); break;
          case 'v': this.grid[r][c] = this.mk({ k: 'V' }); break;
          case 'l': this.grid[r][c] = this.newGem({ lock: 1 }); break;
          case 'k': this.ice[r][c] = 1; this.grid[r][c] = this.newGem({ lock: 1 }); break;
          case 'f': this.grid[r][c] = this.newGem({ fog: 1 }); break;
          case 'g': this.ice[r][c] = 1; this.grid[r][c] = this.newGem({ fog: 1 }); break;
          case 't': this.grid[r][c] = this.newGem({ timer: (this.L.timers && this.L.timers.start) || 9 }); break;
          case 'r': this.grid[r][c] = this.mk({ k: 'R' }); this.relicsSpawned++; break;
          case 'o': this.grid[r][c] = this.newGem({ gold: 1 }); break;
        }
      }
    }
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) this.initialIce += this.ice[r][c];
  }

  mk(props) { return { id: this.nextId++, k: 'L', ch: '', col: 0, sp: null, hp: 0, lock: 0, fog: 0, timer: 0, gold: 0, ...props }; }

  letterCounts() {
    const counts = { total: 0, vowels: 0 };
    this.eachTile(t => {
      if (t.k !== 'L' || !t.ch || t.ch === '*') return;
      counts.total++; if (isVowel(t.ch)) counts.vowels++;
      counts[t.ch] = (counts[t.ch] || 0) + 1;
    });
    return counts;
  }
  pickLetter() { return nextLetter(this.letterCounts(), this.rng, this.L.vowels || 0.42); }

  newGem(props = {}) {
    const letter = props.letter ?? (this.rng() < this.letterRate);
    delete props.letter;
    return this.mk({ k: 'L', ch: letter ? this.pickLetter() : '', col: Math.floor(this.rng() * this.nColors), ...props });
  }

  fillBoard(initial) {
    for (let attempt = 0; attempt < 40; attempt++) {
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
        if (!this.mask[r][c]) continue;
        const t = this.grid[r][c];
        if (!t) this.grid[r][c] = this.newGem();
      }
      if (attempt > 0) {
        this.eachTile(t => { if (t.k === 'L' && !t.sp) { t.col = Math.floor(this.rng() * this.nColors); t.ch = ''; } });
        this.eachTile(t => { if (t.k === 'L' && !t.sp && this.rng() < this.letterRate) t.ch = this.pickLetter(); });
      }
      if (initial && attempt === 0) {
        const rl = this.L.relics;
        if (rl) {
          const want = Math.min(rl.max || 1, rl.total) - this.countKind('R');
          const top = this.spawnEdgeCells();
          for (let i = 0; i < want && top.length; i++) {
            const [r, c] = top.splice(Math.floor(this.rng() * top.length), 1)[0];
            const t = this.grid[r][c];
            if (t && t.k === 'L' && !t.lock && !t.fog && !t.timer) { this.grid[r][c] = this.mk({ k: 'R' }); this.relicsSpawned++; }
          }
        }
      }
      const words = this.findWords({ trie: this.hintTrie, limit: 12, minLen: 3, maxLen: 6 });
      const matches = this.findMatches({ limit: 6 });
      if (words.length >= 4 && matches.length >= 3) return;
    }
  }

  spawnEdgeCells() {
    const out = [];
    for (let c = 0; c < this.cols; c++) {
      const order = this.colOrder(c);
      const r = order[order.length - 1];
      if (r !== undefined) out.push([r, c]);
    }
    return out;
  }

  // ---------- helpers ----------
  eachTile(fn) {
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) { const t = this.grid[r][c]; if (t) fn(t, r, c); }
  }
  countKind(k) { let n = 0; this.eachTile(t => { if (t.k === k) n++; }); return n; }
  inside(r, c) { return r >= 0 && c >= 0 && r < this.rows && c < this.cols && this.mask[r][c]; }
  selectable(r, c) { const t = this.inside(r, c) && this.grid[r][c]; return !!t && t.k === 'L' && !t.fog; }
  isFixed(t) { return t.k === 'C' || t.k === 'V' || !!t.lock; }
  adjacent(a, b) { return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) === 1; }
  colOrder(c) { // valid rows of column c, ordered from the gravity floor upward
    const rows = [];
    for (let r = 0; r < this.rows; r++) if (this.mask[r][c]) rows.push(r);
    return this.gravity === 1 ? rows.reverse() : rows;
  }
  snap() {
    const tiles = [];
    this.eachTile((t, r, c) => tiles.push({ ...t, r, c }));
    return { tiles, ice: this.ice.map(row => row.slice()), gravity: this.gravity };
  }
  countRemaining() {
    let ice = 0, crates = 0, lava = 0, timers = 0;
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      ice += this.ice[r][c];
      const t = this.grid[r][c];
      if (!t) continue;
      if (t.k === 'C') crates++;
      if (t.k === 'V') lava++;
      if (t.timer) timers++;
    }
    return { ice, crates, lava, timers };
  }

  // ---------- objectives ----------
  objectiveProgress() {
    const rem = this.countRemaining();
    return (this.L.obj || []).map(o => {
      let have = 0, need = o.n;
      switch (o.t) {
        case 'color': have = this.stats.color[o.c]; break;
        case 'ice': need = this.initialIce; have = this.initialIce - rem.ice; break;
        case 'crate': need = this.initial ? this.initial.crates : 0; have = need - rem.crates; break;
        case 'lava': have = rem.lava === 0 ? 1 : 0; need = 1; break;
        case 'relic': have = this.stats.relic; break;
        case 'gold': have = this.stats.gold; break;
        case 'timer': have = this.stats.timer; break;
        case 'word': have = this.stats.words; break;
      }
      return { ...o, have: Math.min(have, need), need, done: have >= need };
    });
  }
  objectivesDone() { return this.objectiveProgress().every(o => o.done); }
  // Stars depend on moves left when the goals are complete.
  starsFor(left = this.movesLeftAtWin) { const s = this.L.stars || [0, 2, 5]; return left >= s[2] ? 3 : left >= s[1] ? 2 : 1; }
  points() { return 1000 + 250 * this.movesLeftAtWin; }

  // ---------- paths ----------
  validPath(path) {
    if (path.length < 1) return false;
    const seen = new Set();
    for (let i = 0; i < path.length; i++) {
      const [r, c] = path[i];
      if (!this.selectable(r, c)) return false;
      const key = r * 64 + c;
      if (seen.has(key)) return false;
      seen.add(key);
      if (i && !this.adjacent(path[i - 1], path[i])) return false;
    }
    return true;
  }
  isWild(t) { return t.ch === '*'; }
  // Resolve letters into a dictionary word (handles wildcards); null if not a word.
  resolveWord(path) {
    const parts = [];
    for (const [r, c] of path) { const t = this.grid[r][c]; if (!t.ch) return null; parts.push(spelled(t.ch)); }
    const letters = parts.join('');
    if (path.length < 3) return null;
    if (!letters.includes('*')) return this.trie.has(letters) ? letters : null;
    let best = null;
    const T = this.trie;
    const go = (i, node, acc) => {
      if (best) return;
      if (i === parts.length) { if (T.term[node]) best = acc; return; }
      if (parts[i] === '*') {
        for (let k = T.fc[node]; k !== -1; k = T.ns[k]) go(i + 1, k, acc + String.fromCharCode(97 + T.ch[k]));
      } else {
        const n = T.walk(node, parts[i]);
        if (n !== -1) go(i + 1, n, acc + parts[i]);
      }
    };
    go(0, 0, '');
    return best;
  }
  matchColor(path) {
    let col = null;
    for (const [r, c] of path) {
      const t = this.grid[r][c];
      if (this.isWild(t)) continue;
      if (col === null) col = t.col; else if (t.col !== col) return null;
    }
    return col;
  }
  // { type: 'word'|'match', word?, col? } or null
  classify(path) {
    if (path.length < 3 || !this.validPath(path)) return null;
    const word = this.resolveWord(path);
    if (word) return { type: 'word', word, col: this.matchColor(path) };
    const col = this.matchColor(path);
    if (col !== null) return { type: 'match', col };
    return null;
  }

  specialFor(path, type) {
    const n = path.length, T = type === 'word' ? WORD_SPECIAL : MATCH_SPECIAL;
    if (n >= T.prism) return 'prism';
    if (n >= T.bomb) return 'bomb';
    if (n >= T.rocket) {
      let dx = 0, dy = 0;
      for (let i = 1; i < n; i++) { dx += Math.abs(path[i][1] - path[i - 1][1]); dy += Math.abs(path[i][0] - path[i - 1][0]); }
      return dx >= dy ? 'rh' : 'rv';
    }
    return null;
  }

  preview(path) {
    const cls = this.classify(path);
    if (!cls) return { valid: false };
    const free = cls.type === 'word' && path.length >= FREE_WORD_LEN;
    return { valid: true, ...cls, theme: cls.type === 'word' && this.theme.has(cls.word), make: this.specialFor(path, cls.type), free };
  }

  // ---------- search (hints, bot, playability) ----------
  findWords({ trie = this.trie, minLen = 3, maxLen = 8, limit = Infinity } = {}) {
    const found = new Map();
    const T = trie;
    const R = this.rows, C = this.cols;
    const used = new Uint8Array(R * C);
    const path = [];
    let stop = false;
    const isLetter = (r, c) => this.selectable(r, c) && !!this.grid[r][c].ch;
    const dfs = (r, c, node, acc) => {
      if (stop) return;
      const t = this.grid[r][c];
      const nodes = [];
      if (t.ch !== '*') { const s = spelled(t.ch); const n = T.walk(node, s); if (n !== -1) nodes.push([n, acc + s]); }
      else for (let k = T.fc[node]; k !== -1; k = T.ns[k]) nodes.push([k, acc + String.fromCharCode(97 + T.ch[k])]);
      if (!nodes.length) return;
      used[r * C + c] = 1; path.push([r, c]);
      for (const [n, w] of nodes) {
        if (T.term[n] && w.length >= minLen && path.length >= 3 && !found.has(w)) {
          found.set(w, path.slice());
          if (found.size >= limit) { stop = true; break; }
        }
        if (w.length < maxLen && T.fc[n] !== -1) {
          for (const [dr, dc] of D8) {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nc < 0 || nr >= R || nc >= C || used[nr * C + nc] || !isLetter(nr, nc)) continue;
            dfs(nr, nc, n, w);
            if (stop) break;
          }
        }
        if (stop) break;
      }
      used[r * C + c] = 0; path.pop();
    };
    for (let r = 0; r < R && !stop; r++) for (let c = 0; c < C && !stop; c++) if (isLetter(r, c)) dfs(r, c, 0, '');
    return [...found].map(([word, p]) => ({ word, path: p, type: 'word' }));
  }

  // Same-colour chains: one long path per connected group (plus shorter variants).
  findMatches({ limit = Infinity, maxLen = 10 } = {}) {
    const R = this.rows, C = this.cols;
    const seen = new Uint8Array(R * C);
    const out = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      if (seen[r * C + c] || !this.selectable(r, c) || this.isWild(this.grid[r][c])) continue;
      const col = this.grid[r][c].col;
      const group = [];
      const stack = [[r, c]]; seen[r * C + c] = 1;
      while (stack.length) {
        const [a, b] = stack.pop(); group.push([a, b]);
        for (const [dr, dc] of D8) {
          const nr = a + dr, nc = b + dc;
          if (nr < 0 || nc < 0 || nr >= R || nc >= C || seen[nr * C + nc] || !this.selectable(nr, nc)) continue;
          const t = this.grid[nr][nc];
          if (t.col !== col || this.isWild(t)) continue;
          seen[nr * C + nc] = 1; stack.push([nr, nc]);
        }
      }
      if (group.length < 3) continue;
      // longest simple path through the group (bounded search)
      const inG = new Set(group.map(([a, b]) => a * 64 + b));
      let best = [], budget = 3000;
      const used = new Set();
      const p = [];
      const dfs = (a, b) => {
        if (budget-- <= 0 || best.length >= Math.min(group.length, maxLen)) return;
        used.add(a * 64 + b); p.push([a, b]);
        if (p.length > best.length) best = p.slice();
        if (p.length < maxLen) for (const [dr, dc] of D8) { const k = (a + dr) * 64 + b + dc; if (inG.has(k) && !used.has(k)) dfs(a + dr, b + dc); }
        used.delete(a * 64 + b); p.pop();
      };
      for (const [a, b] of group) { dfs(a, b); if (best.length >= Math.min(group.length, maxLen)) break; }
      if (best.length >= 3) {
        out.push({ path: best, type: 'match', col });
        if (best.length > 4) out.push({ path: best.slice(0, 4), type: 'match', col });
        if (best.length > 3) out.push({ path: best.slice(0, 3), type: 'match', col });
      }
      if (out.length >= limit) return out;
    }
    return out;
  }

  hint() {
    const words = this.findWords({ trie: this.hintTrie, minLen: 3, maxLen: 6, limit: 150 });
    const matches = this.findMatches();
    const all = [...words, ...matches];
    if (!all.length) return null;
    all.sort((a, b) => this.moveValue(b) - this.moveValue(a));
    const top = all.slice(0, Math.min(4, all.length));
    return top[Math.floor(this.rng() * top.length)];
  }
  moveValue(m) {
    const n = m.path.length;
    let v = this.objectiveValue(m.path, m.type);
    if (m.type === 'word') v += 120 + n * 40 + (n >= FREE_WORD_LEN ? 220 : 0);
    else v += n * 25;
    const sp = this.specialFor(m.path, m.type);
    if (sp) v += sp === 'prism' ? 420 : sp === 'bomb' ? 280 : 170;
    return v;
  }

  // Heuristic value of a move toward the level objectives (hints and the calibration bot).
  objectiveValue(path, type = 'match') {
    let v = 0;
    const prog = this.objectiveProgress().filter(o => !o.done);
    const inPath = new Set(path.map(([r, c]) => r * 64 + c));
    const want = t => prog.some(o => (o.t === 'color' && o.c === t.col) || (o.t === 'gold' && t.gold));
    const hit = new Set();
    const around = type === 'word' ? D8 : D4;
    for (const [r, c] of path) {
      const t = this.grid[r][c];
      if (want(t)) v += 60;
      if (this.ice[r][c]) v += 50 * this.ice[r][c];
      if (t.timer) v += 120 + Math.max(0, 8 - t.timer) * 60;
      if (t.lock) v += 70;
      if (t.sp) v += 140;
      for (const [dr, dc] of around) {
        const nr = r + dr, nc = c + dc, k = nr * 64 + nc;
        if (!this.inside(nr, nc) || inPath.has(k) || hit.has(k)) continue;
        const n = this.grid[nr][nc];
        if (n && (n.k === 'C' || n.k === 'V' || n.fog)) { v += n.k === 'V' ? 110 : 70; hit.add(k); }
        else if (type === 'word' && this.ice[nr][nc]) { v += 40; hit.add(k); }
      }
      if (prog.some(o => o.t === 'relic')) {
        const order = this.colOrder(c);
        const idx = order.indexOf(r);
        for (let i = idx + 1; i < order.length; i++) { const u = this.grid[order[i]][c]; if (u && u.k === 'R') { v += 70; break; } }
      }
    }
    if (type === 'word' && prog.some(o => o.t === 'word')) v += 300;
    return v;
  }

  // ---------- core move ----------
  play(path) {
    if (this.status !== 'play') return { ok: false };
    const cls = this.classify(path);
    if (!cls) return { ok: false };
    const steps = [];
    const isWord = cls.type === 'word';
    const free = isWord && path.length >= FREE_WORD_LEN;
    if (!free) this.moves--;
    this.turns++;
    if (isWord) {
      this.stats.words++;
      if (free) this.stats.free++;
      if (this.theme.has(cls.word)) this.stats.theme++;
      if (cls.word.length > this.stats.best.length || (cls.word.length === this.stats.best.length && cls.word > this.stats.best)) this.stats.best = cls.word;
    } else this.stats.matches++;
    const theme = isWord && this.theme.has(cls.word);
    const make = this.specialFor(path, cls.type);
    const last = path[path.length - 1];
    const lastTile = this.grid[last[0]][last[1]];
    const makeCol = cls.col !== null && cls.col !== undefined ? cls.col : lastTile.col;
    const pathSpecials = path.map(([r, c]) => this.grid[r][c]).filter(t => t.sp);
    const big = pathSpecials.length >= 2;

    // 1. clear the path
    const step = { t: 'word', kind: cls.type, word: cls.word || '', col: cls.col, theme, free, path: path.map(([r, c]) => ({ r, c, id: this.grid[r][c].id })), cleared: [], unlocked: [], hits: [], splash: [], make };
    const queue = [];
    const inPath = new Set(path.map(([r, c]) => r * 64 + c));
    for (const [r, c] of path) {
      const t = this.grid[r][c];
      if (t.lock) { t.lock = 0; step.unlocked.push(t.id); if (this.ice[r][c]) this.ice[r][c]--; continue; }
      if (t.sp) queue.push({ r, c, sp: t.sp, ch: t.ch, col: t.col, word: true });
      this.removeTile(r, c, step);
    }
    // neighbour effects: matches touch the 4 sides, words splash all 8 neighbours
    const hitSet = new Set();
    for (const [r, c] of path) for (const [dr, dc] of isWord ? D8 : D4) {
      const nr = r + dr, nc = c + dc, key = nr * 64 + nc;
      if (!this.inside(nr, nc) || inPath.has(key) || hitSet.has(key)) continue;
      const n = this.grid[nr][nc];
      if (n && (n.k === 'C' || n.k === 'V' || n.fog)) { hitSet.add(key); this.hitBlocker(nr, nc, step); }
      else if (isWord && this.ice[nr][nc]) { hitSet.add(key); this.ice[nr][nc]--; step.splash.push([nr, nc]); }
      else if (isWord && n && n.lock) { hitSet.add(key); n.lock = 0; step.unlocked.push(n.id); }
    }
    this.score += path.length * (isWord ? 60 : 30);
    step.snap = this.snap();
    steps.push(step);

    // 2. specials
    this.fireQueue(queue, steps, { big });

    // 3. created special
    if (make) {
      let at = null;
      for (let i = path.length - 1; i >= 0 && !at; i--) { const [r, c] = path[i]; if (!this.grid[r][c]) at = [r, c]; }
      if (at) {
        const t = this.mk({ k: 'L', ch: '', col: makeCol, sp: make });
        this.grid[at[0]][at[1]] = t;
        steps.push({ t: 'special', id: t.id, sp: make, r: at[0], c: at[1], snap: this.snap() });
      }
    }

    // 4. gravity / relics
    this.settle(steps);

    // 5. power meter
    this.meter += isWord ? path.length * 2 + (theme ? 8 : 0) : path.length;
    if (this.meter >= this.meterCap) {
      this.meter = Math.min(this.meter - this.meterCap, this.meterCap - 1);
      const t = this.randomPlainGem();
      if (t) { t.sp = 'pw'; t.ch = ''; steps.push({ t: 'power', id: t.id, snap: this.snap() }); }
    }

    this.afterMove(steps);
    return { ok: true, type: cls.type, word: cls.word, free, steps };
  }

  afterMove(steps) {
    if (this.lavaHitThisMove) this.lavaHitThisMove = false;
    else if (this.countKind('V')) this.spreadLava(steps);
    let boom = null;
    this.eachTile((t, r, c) => { if (t.timer) { t.timer--; if (t.timer <= 0 && !boom) boom = { r, c, id: t.id }; } });
    if (this.countRemaining().timers) steps.push({ t: 'tick', snap: this.snap() });
    if (this.L.flip && this.turns % this.L.flip === 0 && this.status === 'play') {
      this.gravity = -this.gravity;
      steps.push({ t: 'flip', gravity: this.gravity, snap: this.snap() });
      this.settle(steps);
    }
    if (this.objectivesDone()) { this.win(); return; }
    if (boom) { this.status = 'lost'; this.loseReason = 'timer'; steps.push({ t: 'boom', ...boom, snap: this.snap() }); return; }
    if (this.moves <= 0) { this.status = 'lost'; this.loseReason = 'moves'; return; }
    this.ensurePlayable(steps);
  }
  win() { this.status = 'won'; this.movesLeftAtWin = Math.max(0, this.moves); }

  randomPlainGem(exclude = new Set()) {
    const c = [];
    this.eachTile(t => { if (t.k === 'L' && !t.sp && !t.lock && !t.fog && !t.timer && t.ch !== '*' && !exclude.has(t.id)) c.push(t); });
    return c.length ? c[Math.floor(this.rng() * c.length)] : null;
  }

  removeTile(r, c, step) {
    const t = this.grid[r][c];
    if (!t) return;
    if (t.k === 'L') {
      this.stats.color[t.col]++;
      if (t.gold) this.stats.gold++;
      if (t.timer) this.stats.timer++;
    }
    this.grid[r][c] = null;
    if (this.ice[r][c]) this.ice[r][c]--;
    step.cleared.push(t.id);
  }

  hitBlocker(r, c, step) {
    const n = this.grid[r][c];
    if (n.k === 'C') {
      n.hp--;
      step.hits.push({ id: n.id, kind: 'crate', hp: n.hp, r, c });
      if (n.hp <= 0) { this.grid[r][c] = null; step.cleared.push(n.id); }
    } else if (n.k === 'V') {
      this.grid[r][c] = null; this.lavaHitThisMove = true;
      step.hits.push({ id: n.id, kind: 'lava', r, c }); step.cleared.push(n.id);
    } else if (n.fog) {
      n.fog = 0; step.hits.push({ id: n.id, kind: 'fog', r, c });
    }
  }

  // Blast a single cell (specials, hammer, meteors).
  blastCell(r, c, step, queue) {
    if (!this.inside(r, c)) return 0;
    const t = this.grid[r][c];
    if (!t) { if (this.ice[r][c]) { this.ice[r][c]--; return 20; } return 0; }
    if (t.k === 'R') return 0;
    if (t.k === 'C' || t.k === 'V') { this.hitBlocker(r, c, step); if (this.ice[r][c] && !this.grid[r][c]) this.ice[r][c]--; return 60; }
    if (t.lock) { t.lock = 0; step.unlocked.push(t.id); if (this.ice[r][c]) this.ice[r][c]--; return 40; }
    if (t.sp && queue) queue.push({ r, c, sp: t.sp, ch: t.ch, col: t.col });
    this.removeTile(r, c, step);
    return 30;
  }

  blastCells(sp, r, c, col, big) {
    const cells = [];
    const add = (rr, cc) => { if (this.inside(rr, cc)) cells.push([rr, cc]); };
    const R = this.rows, C = this.cols;
    if (sp === 'rh') { for (let d = big ? -1 : 0; d <= (big ? 1 : 0); d++) for (let cc = 0; cc < C; cc++) add(r + d, cc); }
    else if (sp === 'rv') { for (let d = big ? -1 : 0; d <= (big ? 1 : 0); d++) for (let rr = 0; rr < R; rr++) add(rr, c + d); }
    else if (sp === 'bomb') { const k = big ? 2 : 1; for (let dr = -k; dr <= k; dr++) for (let dc = -k; dc <= k; dc++) add(r + dr, c + dc); }
    else if (sp === 'prism') {
      add(r, c);
      this.eachTile((t, rr, cc) => { if (t.k === 'L' && t.col === col && !(rr === r && cc === c)) add(rr, cc); });
    } else if (sp === 'pw') return this.powerCells(r, c);
    return cells;
  }

  powerCells(r, c) {
    const w = this.L.w || 0;
    const cells = [];
    const add = (rr, cc) => { if (this.inside(rr, cc)) cells.push([rr, cc]); };
    const R = this.rows, C = this.cols;
    const rand = (n, pred) => {
      const pool = [];
      this.eachTile((t, rr, cc) => { if (pred(t, rr, cc)) pool.push([rr, cc]); });
      for (let i = 0; i < n && pool.length; i++) add(...pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
    };
    switch (w) {
      case 0: for (let d = -3; d <= 3; d++) { add(r + d, c); if (d) add(r, c + d); } for (const [dr, dc] of D8) add(r + dr, c + dc); break;
      case 1: add(r, c); rand(8, t => t.k === 'L'); break;
      case 2: { add(r, c); const rows = this.gravity === 1 ? [R - 1, R - 2] : [0, 1]; for (const rr of rows) for (let cc = 0; cc < C; cc++) add(rr, cc); break; }
      case 3: {
        add(r, c);
        const targets = [];
        for (let rr = 0; rr < R; rr++) for (let cc = 0; cc < C; cc++) {
          if (!this.mask[rr][cc]) continue;
          const t = this.grid[rr][cc];
          const pri = t && (t.k === 'C' || t.k === 'V') ? 3 : t && t.timer ? 3 : this.ice[rr][cc] ? 2 : t && (t.lock || t.fog) ? 2 : t && t.k === 'L' ? 1 : 0;
          if (pri) targets.push([pri + this.rng(), rr, cc]);
        }
        targets.sort((a, b) => b[0] - a[0]);
        for (const [, rr, cc] of targets.slice(0, 10)) add(rr, cc);
        break;
      }
      case 4: for (let d = -Math.max(R, C); d <= Math.max(R, C); d++) { add(r + d, c + d); if (d) add(r + d, c - d); } break;
      case 5: for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) if (Math.abs(dr) + Math.abs(dc) <= 2) add(r + dr, c + dc); break;
      case 6: for (let d = -1; d <= 1; d++) for (let rr = 0; rr < R; rr++) add(rr, c + d); break;
      case 7: for (let d = -1; d <= 1; d++) for (let cc = 0; cc < C; cc++) add(r + d, cc); break;
      case 8: {
        const pts = [[r, c], [Math.floor(this.rng() * R), Math.floor(this.rng() * C)]];
        for (const [pr, pc] of pts) { for (let cc = 0; cc < C; cc++) add(pr, cc); for (let rr = 0; rr < R; rr++) add(rr, pc); }
        break;
      }
      case 9: for (let dr = -3; dr <= 3; dr++) for (let dc = -3; dc <= 3; dc++) if (dr * dr + dc * dc <= 6.5) add(r + dr, c + dc); break;
    }
    const seen = new Set();
    return cells.filter(([rr, cc]) => { const k = rr * 64 + cc; if (seen.has(k)) return false; seen.add(k); return true; });
  }

  fireQueue(queue, steps, ctx = {}) {
    let guard = 0;
    while (queue.length && guard++ < 200) {
      const s = queue.shift();
      const step = { t: 'blast', sp: s.sp, r: s.r, c: s.c, col: s.col, big: !!ctx.big && s.word, world: this.L.w || 0, cells: [], cleared: [], unlocked: [], hits: [], revealed: [] };
      if (s.sp === 'pw' && (this.L.w || 0) === 1) {
        for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.ice[r][c]) { this.ice[r][c]--; step.cells.push([r, c]); }
      }
      if (s.sp === 'pw' && (this.L.w || 0) === 5) {
        this.eachTile(t => { if (t.fog) { t.fog = 0; step.revealed.push(t.id); } });
      }
      const cells = this.blastCells(s.sp, s.r, s.c, s.col, step.big);
      let pts = 0;
      for (const [r, c] of cells) { step.cells.push([r, c]); pts += this.blastCell(r, c, step, queue); }
      this.score += pts;
      step.snap = this.snap();
      steps.push(step);
    }
  }

  // Gravity + refill + relic collection, repeated until stable.
  settle(steps) {
    for (let guard = 0; guard < 12; guard++) {
      const fall = this.applyGravity();
      if (fall.moved.length || fall.spawns.length) steps.push({ t: 'fall', ...fall, gravity: this.gravity, snap: this.snap() });
      const got = [];
      for (let c = 0; c < this.cols; c++) {
        const order = this.colOrder(c);
        if (!order.length) continue;
        const r = order[0];
        const t = this.grid[r][c];
        if (t && t.k === 'R') { got.push(t.id); this.grid[r][c] = null; this.stats.relic++; }
      }
      if (!got.length) break;
      steps.push({ t: 'relic', ids: got, snap: this.snap() });
    }
  }

  applyGravity() {
    const moved = [], spawns = [];
    for (let c = 0; c < this.cols; c++) {
      const order = this.colOrder(c);
      const segs = [];
      let seg = [];
      for (const r of order) {
        const t = this.grid[r][c];
        if (t && this.isFixed(t)) { segs.push({ cells: seg, cap: r }); seg = []; }
        else seg.push(r);
      }
      segs.push({ cells: seg, cap: null });
      let spawnIdx = 0;
      for (const s of segs) {
        const tiles = s.cells.map(r => this.grid[r][c]).filter(Boolean);
        s.cells.forEach(r => { this.grid[r][c] = null; });
        tiles.forEach((t, i) => { this.grid[s.cells[i]][c] = t; moved.push(t.id); });
        for (let i = tiles.length; i < s.cells.length; i++) {
          const r = s.cells[i];
          const t = this.spawnTile(s.cap === null);
          this.grid[r][c] = t;
          const edge = this.gravity === 1 ? -1 : this.rows;
          spawns.push({ id: t.id, from: s.cap === null ? edge - this.gravity * spawnIdx++ : s.cap, fade: s.cap !== null });
        }
      }
    }
    return { moved, spawns };
  }

  spawnTile(open) {
    const L = this.L;
    if (open && L.relics && this.relicsSpawned < L.relics.total && this.countKind('R') < (L.relics.max || 1) && this.rng() < 0.2) {
      this.relicsSpawned++; return this.mk({ k: 'R' });
    }
    const props = {};
    if (L.timers && L.timers.chance && this.countRemaining().timers < (L.timers.max || 2) && this.rng() < L.timers.chance) props.timer = L.timers.start;
    else if (L.gold && this.rng() < L.gold) props.gold = 1;
    else if (L.fogSpawn && this.rng() < L.fogSpawn) props.fog = 1;
    return this.newGem(props);
  }

  spreadLava(steps) {
    const lavas = [];
    this.eachTile((t, r, c) => { if (t.k === 'V') lavas.push([r, c]); });
    for (let tries = 0; tries < 8 && lavas.length; tries++) {
      const [r, c] = lavas[Math.floor(this.rng() * lavas.length)];
      const opts = D4.map(([dr, dc]) => [r + dr, c + dc]).filter(([nr, nc]) => {
        if (!this.inside(nr, nc)) return false;
        const n = this.grid[nr][nc];
        return n && n.k === 'L' && !n.sp && !n.lock && !n.timer;
      });
      if (!opts.length) continue;
      const [nr, nc] = opts[Math.floor(this.rng() * opts.length)];
      const old = this.grid[nr][nc];
      const t = this.mk({ k: 'V' });
      this.grid[nr][nc] = t;
      steps.push({ t: 'lava', old: old.id, id: t.id, r: nr, c: nc, snap: this.snap() });
      return;
    }
  }

  ensurePlayable(steps) {
    for (let i = 0; i < 6; i++) {
      if (this.findMatches({ limit: 2 }).length >= 2 || this.findWords({ trie: this.hintTrie, limit: 2 }).length) return;
      this.shuffle(i >= 2);
      steps.push({ t: 'shuffle', snap: this.snap() });
    }
  }

  shuffle(reroll = false) {
    const cells = [], tiles = [];
    this.eachTile((t, r, c) => { if (t.k === 'L' && !t.lock && !t.fog) { cells.push([r, c]); tiles.push(t); } });
    for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; }
    if (reroll) for (const t of tiles) if (!t.sp && t.ch !== '*') { t.col = Math.floor(this.rng() * this.nColors); if (t.ch) t.ch = ''; }
    cells.forEach(([r, c], i) => { this.grid[r][c] = tiles[i]; });
    if (reroll) for (const t of tiles) if (!t.sp && t.ch !== '*' && this.rng() < this.letterRate) t.ch = this.pickLetter();
  }

  // ---------- boosters ----------
  boosterHammer(r, c) {
    if (this.status !== 'play' || !this.inside(r, c)) return null;
    const t = this.grid[r][c];
    if (!t && !this.ice[r][c]) return null;
    const steps = [];
    const step = { t: 'blast', sp: 'hammer', r, c, cells: [[r, c]], cleared: [], unlocked: [], hits: [], revealed: [] };
    const queue = [];
    if (t && t.k === 'R') { this.grid[r][c] = null; this.stats.relic++; step.cleared.push(t.id); }
    else this.blastCell(r, c, step, queue);
    step.snap = this.snap();
    steps.push(step);
    this.fireQueue(queue, steps);
    this.settle(steps);
    this.postBooster(steps);
    return steps;
  }
  boosterShuffle() {
    if (this.status !== 'play') return null;
    this.shuffle(true);
    const steps = [{ t: 'shuffle', snap: this.snap() }];
    this.postBooster(steps);
    return steps;
  }
  boosterSwap(a, b) {
    if (this.status !== 'play' || !this.selectable(...a) || !this.selectable(...b)) return null;
    const ta = this.grid[a[0]][a[1]], tb = this.grid[b[0]][b[1]];
    this.grid[a[0]][a[1]] = tb; this.grid[b[0]][b[1]] = ta;
    return [{ t: 'swap', snap: this.snap() }];
  }
  boosterWild(r, c) {
    if (this.status !== 'play' || !this.selectable(r, c)) return null;
    const t = this.grid[r][c];
    t.ch = '*'; t.sp = null; t.timer = 0;
    return [{ t: 'special', id: t.id, sp: 'wild', r, c, snap: this.snap() }];
  }
  postBooster(steps) {
    if (this.objectivesDone()) { this.win(); return; }
    this.ensurePlayable(steps);
  }

  startBoosts({ rocket = 0, bomb = 0, meter = false } = {}) {
    const steps = [];
    for (let i = 0; i < rocket + bomb; i++) {
      const t = this.randomPlainGem();
      if (!t) break;
      t.sp = i < rocket ? (this.rng() < 0.5 ? 'rh' : 'rv') : 'bomb';
      t.ch = '';
      steps.push({ t: 'special', id: t.id, sp: t.sp, snap: this.snap() });
    }
    if (meter) this.meter = Math.floor(this.meterCap * 0.7);
    return steps;
  }

  addMoves(n) {
    this.moves += n;
    if (this.loseReason === 'timer') this.eachTile(t => { if (t.timer) t.timer += 5; });
    this.status = 'play'; this.loseReason = null;
    return [{ t: 'tick', snap: this.snap() }];
  }

  // End-of-level celebration: each spare move becomes a rocket, then every special fires.
  frenzy() {
    const steps = [];
    const spare = Math.min(this.moves, 12);
    for (let i = 0; i < spare; i++) {
      const t = this.randomPlainGem();
      this.moves--;
      if (!t) continue;
      t.sp = this.rng() < 0.5 ? 'rh' : 'rv'; t.ch = '';
      steps.push({ t: 'special', id: t.id, sp: t.sp, frenzy: true, moves: this.moves, snap: this.snap() });
    }
    this.moves = 0;
    for (let guard = 0; guard < 30; guard++) {
      let pick = null;
      this.eachTile((t, r, c) => { if (!pick && t.k === 'L' && t.sp && !t.lock && !t.fog) pick = { r, c, sp: t.sp, ch: t.ch, col: t.col }; });
      if (!pick) break;
      const step = { t: 'word', kind: 'frenzy', word: '', path: [], cleared: [], unlocked: [], hits: [], splash: [], frenzy: true };
      const id = this.grid[pick.r][pick.c].id;
      this.removeTile(pick.r, pick.c, step);
      step.path.push({ r: pick.r, c: pick.c, id });
      step.snap = this.snap();
      steps.push(step);
      this.fireQueue([pick], steps);
      this.settle(steps);
    }
    steps.push({ t: 'done', snap: this.snap() });
    return steps;
  }
}
