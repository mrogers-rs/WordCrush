// Pure game engine: board state, matching & spelling, specials, blockers, gravity and
// the clear-the-board goal. No DOM access, so it runs in the browser and in Node (level building).
//
// The board holds coloured tiles: plain gems and letter blocks. Nothing refills — every
// tile you clear is gone, and the goal is to clear the whole board.
// One gesture, two kinds of move (both need 3+ touching tiles, any direction):
//   MATCH — every tile the same colour.
//   WORD  — every tile a letter block, spelling a word (any colours). Words also splash all
//           8 neighbours (crack frozen tiles, damage crates, cut vines, lift fog).
// Big moves leave a special behind; tap it twice (or include it in a move) to fire it.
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
export const SWEEP_MAX = 3; // stuck with this few tiles left: they're swept away for you

export class Engine {
  constructor(level, { trie, hintTrie = null, rng = null, themeWords = new Set() } = {}) {
    this.L = level;
    this.trie = trie;
    this.hintTrie = hintTrie || trie;
    this.rng = rng || (level.seed != null ? mulberry32(level.seed) : Math.random);
    this.theme = themeWords;
    this.rows = level.rows;
    this.cols = level.cols;
    this.nColors = level.colors || 4;
    this.letterRate = level.letters ?? 0.45;
    this.nextId = 1;
    this.used = 0;        // moves made
    this.moves = level.moves || 99; // moves left
    this.movesLeftAtWin = 0;
    this.shuffles = 0;
    this.turns = 0;
    this.meter = 0;
    this.meterCap = level.meter || 30;
    this.gravity = 1; // 1 = down, -1 = up
    this.status = 'play'; // play | won | lost
    this.loseReason = null;
    this.swept = false;
    this.stats = { color: Array(5).fill(0), relic: 0, timer: 0, words: 0, matches: 0, theme: 0, best: '' };
    this.mask = []; this.grid = []; this.ice = [];
    this.parseLayout();
    this.fillBoard();
    this.total = this.tilesLeft();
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
          case 'i': this.ice[r][c] = 1; this.grid[r][c] = this.newGem(); break;
          case 'I': this.ice[r][c] = 2; this.grid[r][c] = this.newGem(); break;
          case '1': case '2': case '3': this.grid[r][c] = this.mk({ k: 'C', hp: +ch }); break;
          case 'l': this.grid[r][c] = this.newGem({ lock: 1 }); break;
          case 'k': this.ice[r][c] = 1; this.grid[r][c] = this.newGem({ lock: 1 }); break;
          case 'f': this.grid[r][c] = this.newGem({ fog: 1 }); break;
          case 'g': this.ice[r][c] = 1; this.grid[r][c] = this.newGem({ fog: 1 }); break;
          case 't': this.grid[r][c] = this.newGem({ timer: this.L.timerStart || 9 }); break;
          case 'r': this.grid[r][c] = this.mk({ k: 'R' }); break;
        }
      }
    }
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

  fillBoard() {
    const own = [];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      if (!this.mask[r][c] || this.grid[r][c]) continue;
      this.grid[r][c] = this.newGem(); own.push(this.grid[r][c]);
    }
    for (let attempt = 0; attempt < 30; attempt++) {
      const words = this.findWords({ trie: this.hintTrie, limit: 6, minLen: 3, maxLen: 6 });
      const matches = this.findMatches({ limit: 4 });
      if (words.length >= 3 && matches.length >= 3) return;
      for (const t of own) { t.col = Math.floor(this.rng() * this.nColors); t.ch = this.rng() < this.letterRate ? this.pickLetter() : ''; }
    }
  }

  // ---------- helpers ----------
  eachTile(fn) {
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) { const t = this.grid[r][c]; if (t) fn(t, r, c); }
  }
  countKind(k) { let n = 0; this.eachTile(t => { if (t.k === k) n++; }); return n; }
  inside(r, c) { return r >= 0 && c >= 0 && r < this.rows && c < this.cols && this.mask[r][c]; }
  selectable(r, c) { const t = this.inside(r, c) && this.grid[r][c]; return !!t && t.k === 'L' && !t.fog && !this.ice[r][c]; }
  isFixed(t) { return !!t.lock; }
  adjacent(a, b) { return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) === 1; }
  colOrder(c) { // valid rows of column c, ordered from the gravity floor upward
    const rows = [];
    for (let r = 0; r < this.rows; r++) if (this.mask[r][c]) rows.push(r);
    return this.gravity === 1 ? rows.reverse() : rows;
  }
  snap() {
    const tiles = [];
    this.eachTile((t, r, c) => tiles.push({ ...t, r, c, ice: this.ice[r][c] }));
    return { tiles, ice: this.ice.map(row => row.slice()), gravity: this.gravity };
  }
  tilesLeft() { let n = 0; this.eachTile(() => n++); return n; }
  colourCounts() { const k = Array(5).fill(0); this.eachTile(t => { if (t.k === 'L' && !t.ch) k[t.col]++; }); return k; }
  // A match needs 3 tiles — or every remaining tile of that colour, if fewer than 3 are left.
  matchMin(col, counts = this.colourCounts()) { return Math.max(1, Math.min(3, counts[col])); }
  countRemaining() {
    let ice = 0, crates = 0, timers = 0;
    this.eachTile((t, r, c) => { ice += this.ice[r][c]; if (t.k === 'C') crates++; if (t.timer) timers++; });
    return { ice, crates, timers };
  }

  // ---------- goal & stars ----------
  objectiveProgress() {
    const left = this.tilesLeft();
    return [{ t: 'clear', n: this.total, have: Math.max(0, this.total - left), need: this.total, left, done: left === 0 }];
  }
  objectivesDone() { return this.tilesLeft() === 0; }
  // Stars by moves left when the board is clear: L.stars = [0, two-star, three-star].
  starsFor(left = this.movesLeftAtWin) {
    const st = this.L.stars || [0, 2, 5];
    let s = left >= st[2] ? 3 : left >= st[1] ? 2 : 1;
    if (this.swept) s = Math.min(s, 2);
    return s;
  }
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
  // Gems (and Wild Stars) stand in for any letter in a word.
  isWildLetter(t) { return !t.ch || t.ch === '*'; }
  // Resolve a path into a dictionary word; gems are wildcards, but a word needs at least
  // more real letters than wildcards. Common words are preferred. null if not a word.
  resolveWord(path) {
    if (path.length < 3) return null;
    const parts = [];
    let wild = 0;
    for (const [r, c] of path) { const t = this.grid[r][c]; if (t.k !== 'L') return null; if (this.isWildLetter(t)) { wild++; parts.push('*'); } else parts.push(spelled(t.ch)); }
    if (wild * 2 >= path.length) return null;
    if (!wild) { const w = parts.join(''); return this.trie.has(w) ? w : null; }
    for (const T of [this.hintTrie, this.trie]) {
      let best = null;
      const go = (i, node, acc) => {
        if (best) return;
        if (i === parts.length) { if (T.term[node]) best = acc; return; }
        if (parts[i] === '*') {
          for (let k = T.fc[node]; k !== -1 && !best; k = T.ns[k]) go(i + 1, k, acc + String.fromCharCode(97 + T.ch[k]));
        } else {
          const n = T.walk(node, parts[i]);
          if (n !== -1) go(i + 1, n, acc + parts[i]);
        }
      };
      go(0, 0, '');
      if (best) return best;
    }
    return null;
  }
  // Colour matches are for gems only (letter blocks are cleared by words).
  matchColor(path) {
    let col = null;
    for (const [r, c] of path) {
      const t = this.grid[r][c];
      if (this.isWild(t)) continue;
      if (t.k !== 'L' || t.ch) return null;
      if (col === null) col = t.col; else if (t.col !== col) return null;
    }
    return col;
  }
  // { type: 'word'|'match'|'fire', word?, col? } or null
  classify(path) {
    if (!this.validPath(path)) return null;
    if (path.length === 1) { const t = this.grid[path[0][0]][path[0][1]]; if (t.sp) return { type: 'fire', col: t.col, sp: t.sp }; }
    const col = this.matchColor(path);
    if (col !== null && path.length >= this.matchMin(col)) return { type: 'match', col };
    const word = this.resolveWord(path);
    if (word) return { type: 'word', word, col: null };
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
    return { valid: true, ...cls, theme: cls.type === 'word' && this.theme.has(cls.word), make: cls.type === 'fire' ? null : this.specialFor(path, cls.type) };
  }

  // ---------- search (hints, bot, playability) ----------
  findWords({ trie = this.trie, minLen = 3, maxLen = 8, limit = Infinity, budget = 60000 } = {}) {
    const found = new Map();
    const T = trie;
    const R = this.rows, C = this.cols;
    const used = new Uint8Array(R * C);
    const path = [];
    let stop = false, wild = 0;
    const ok = (r, c) => this.selectable(r, c);
    const dfs = (r, c, node, acc) => {
      if (stop || budget-- <= 0) { stop = true; return; }
      const t = this.grid[r][c];
      const isW = this.isWildLetter(t);
      // wildcards may never outnumber real letters by more than the remaining room allows
      if (isW && (wild + 1) * 2 > maxLen) return;
      const nodes = [];
      if (!isW) { const s = spelled(t.ch); const n = T.walk(node, s); if (n !== -1) nodes.push([n, acc + s]); }
      else for (let k = T.fc[node]; k !== -1; k = T.ns[k]) nodes.push([k, acc + String.fromCharCode(97 + T.ch[k])]);
      if (!nodes.length) return;
      used[r * C + c] = 1; path.push([r, c]); if (isW) wild++;
      const letters = path.length - wild;
      for (const [n, w] of nodes) {
        if (T.term[n] && w.length >= minLen && path.length >= 3 && wild < letters && !found.has(w)) {
          found.set(w, path.slice());
          if (found.size >= limit) { stop = true; break; }
        }
        if (w.length < maxLen && path.length < maxLen && T.fc[n] !== -1 && wild <= letters) {
          for (const [dr, dc] of D8) {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nc < 0 || nr >= R || nc >= C || used[nr * C + nc] || !ok(nr, nc)) continue;
            dfs(nr, nc, n, w);
            if (stop) break;
          }
        }
        if (stop) break;
      }
      used[r * C + c] = 0; path.pop(); if (isW) wild--;
    };
    // start from real letters first (a word needs them), then gems
    for (const wantLetter of [true, false]) for (let r = 0; r < R && !stop; r++) for (let c = 0; c < C && !stop; c++) {
      if (ok(r, c) && this.isWildLetter(this.grid[r][c]) !== wantLetter) dfs(r, c, 0, '');
    }
    return [...found].map(([word, p]) => ({ word, path: p, type: 'word' }));
  }

  // Same-colour chains: one long path per connected group (plus shorter variants).
  findMatches({ limit = Infinity, maxLen = 10 } = {}) {
    const R = this.rows, C = this.cols;
    const seen = new Uint8Array(R * C);
    const out = [];
    const counts = this.colourCounts();
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      if (seen[r * C + c] || !this.selectable(r, c) || this.grid[r][c].ch) continue;
      const col = this.grid[r][c].col;
      const group = [];
      const stack = [[r, c]]; seen[r * C + c] = 1;
      while (stack.length) {
        const [a, b] = stack.pop(); group.push([a, b]);
        for (const [dr, dc] of D8) {
          const nr = a + dr, nc = b + dc;
          if (nr < 0 || nc < 0 || nr >= R || nc >= C || seen[nr * C + nc] || !this.selectable(nr, nc)) continue;
          const t = this.grid[nr][nc];
          if (t.col !== col || t.ch) continue;
          seen[nr * C + nc] = 1; stack.push([nr, nc]);
        }
      }
      const need = this.matchMin(col, counts);
      if (group.length < need) continue;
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
      if (best.length >= need) {
        out.push({ path: best, type: 'match', col });
        if (best.length > 4) out.push({ path: best.slice(0, 4), type: 'match', col });
        if (best.length > 3) out.push({ path: best.slice(0, 3), type: 'match', col });
      }
      if (out.length >= limit) return out;
    }
    return out;
  }

  specialMoves() {
    const out = [];
    this.eachTile((t, r, c) => { if (t.sp && this.selectable(r, c)) out.push({ path: [[r, c]], type: 'fire', col: t.col }); });
    return out;
  }
  // Any legal move left? Uses the full dictionary (players may know rare words).
  hasMoves() {
    return this.specialMoves().length > 0 || this.findMatches({ limit: 1 }).length > 0 || this.findWords({ limit: 1 }).length > 0;
  }
  allMoves(limitWords = 150) {
    return [...this.findWords({ trie: this.hintTrie, minLen: 3, maxLen: 6, limit: limitWords }), ...this.findMatches(), ...this.specialMoves()];
  }
  hint() {
    const all = this.allMoves();
    if (!all.length) { const w = this.findWords({ limit: 1 }); return w[0] || null; }
    all.sort((a, b) => this.moveValue(b) - this.moveValue(a));
    const top = all.slice(0, Math.min(3, all.length));
    return top[Math.floor(this.rng() * top.length)];
  }
  // Heuristic value of a move (hints and the level-building bot).
  moveValue(m) {
    const n = m.path.length;
    let v = this.objectiveValue(m.path, m.type);
    if (m.type === 'fire') {
      const t = this.grid[m.path[0][0]][m.path[0][1]];
      return v + 40 * this.blastCells(t.sp, m.path[0][0], m.path[0][1], t.col, false).filter(([r, c]) => this.grid[r][c]).length;
    }
    v += n * 60 + (m.type === 'word' ? 50 : 0);
    const sp = this.specialFor(m.path, m.type);
    if (sp) v += sp === 'prism' ? 260 : sp === 'bomb' ? 200 : 140;
    return v;
  }
  objectiveValue(path, type = 'match') {
    let v = 0;
    const inPath = new Set(path.map(([r, c]) => r * 64 + c));
    const hit = new Set();
    const around = type === 'word' ? D8 : D4;
    for (const [r, c] of path) {
      const t = this.grid[r][c];
      if (t.timer) v += 80 + Math.max(0, 8 - t.timer) * 60;
      if (t.lock) v += 30;
      if (t.sp && type !== 'fire') v += 60;
      for (const [dr, dc] of around) {
        const nr = r + dr, nc = c + dc, k = nr * 64 + nc;
        if (!this.inside(nr, nc) || inPath.has(k) || hit.has(k)) continue;
        const n = this.grid[nr][nc];
        if (!n) continue;
        if (n.k === 'C' || n.fog || this.ice[nr][nc] || (type === 'word' && n.lock)) { v += 70; hit.add(k); }
      }
      const order = this.colOrder(c);
      const idx = order.indexOf(r);
      for (let i = idx + 1; i < order.length; i++) { const u = this.grid[order[i]][c]; if (u && u.k === 'R') { v += 50; break; } }
    }
    return v;
  }

  // ---------- core move ----------
  play(path) {
    if (this.status !== 'play') return { ok: false };
    const cls = this.classify(path);
    if (!cls) return { ok: false };
    const steps = [];
    this.used++; this.turns++; this.moves--;
    if (cls.type === 'fire') {
      const [r, c] = path[0];
      const t = this.grid[r][c];
      const step = { t: 'word', kind: 'fire', word: '', col: t.col, path: [{ r, c, id: t.id }], cleared: [], unlocked: [], hits: [], splash: [], make: null };
      this.removeTile(r, c, step);
      step.snap = this.snap();
      steps.push(step);
      this.fireQueue([{ r, c, sp: t.sp, col: t.col }], steps);
      this.settle(steps);
      this.afterMove(steps);
      return { ok: true, type: 'fire', steps };
    }
    const isWord = cls.type === 'word';
    if (isWord) {
      this.stats.words++;
      if (this.theme.has(cls.word)) this.stats.theme++;
      if (cls.word.length > this.stats.best.length || (cls.word.length === this.stats.best.length && cls.word > this.stats.best)) this.stats.best = cls.word;
    } else this.stats.matches++;
    const theme = isWord && this.theme.has(cls.word);
    const make = this.specialFor(path, cls.type);
    const last = path[path.length - 1];
    const lastTile = this.grid[last[0]][last[1]];
    const makeCol = cls.col !== null && cls.col !== undefined ? cls.col : lastTile.col;
    const big = path.filter(([r, c]) => this.grid[r][c].sp).length >= 2;

    // 1. clear the path
    const step = { t: 'word', kind: cls.type, word: cls.word || '', col: cls.col, theme, path: path.map(([r, c]) => ({ r, c, id: this.grid[r][c].id })), cleared: [], unlocked: [], hits: [], splash: [], make };
    const queue = [];
    const inPath = new Set(path.map(([r, c]) => r * 64 + c));
    for (const [r, c] of path) {
      const t = this.grid[r][c];
      if (t.sp) queue.push({ r, c, sp: t.sp, col: t.col, word: true });
      this.removeTile(r, c, step);
    }
    // neighbour effects: matches touch the 4 sides, words splash all 8 neighbours
    const hitSet = new Set();
    for (const [r, c] of path) for (const [dr, dc] of isWord ? D8 : D4) {
      const nr = r + dr, nc = c + dc, key = nr * 64 + nc;
      if (!this.inside(nr, nc) || inPath.has(key) || hitSet.has(key)) continue;
      const n = this.grid[nr][nc];
      if (!n) continue;
      if (this.ice[nr][nc]) { hitSet.add(key); this.ice[nr][nc]--; step.splash.push([nr, nc]); }
      else if (n.k === 'C' || n.fog) { hitSet.add(key); this.hitBlocker(nr, nc, step); }
      else if (isWord && n.lock) { hitSet.add(key); n.lock = 0; step.unlocked.push(n.id); }
    }
    step.snap = this.snap();
    steps.push(step);

    // 2. specials in the path fire
    this.fireQueue(queue, steps, { big });

    // 3. a big move leaves a special behind
    if (make) {
      let at = null;
      for (let i = path.length - 1; i >= 0 && !at; i--) { const [r, c] = path[i]; if (!this.grid[r][c] && !this.ice[r][c]) at = [r, c]; }
      if (at) {
        const t = this.mk({ k: 'L', ch: '', col: makeCol, sp: make });
        this.grid[at[0]][at[1]] = t;
        steps.push({ t: 'special', id: t.id, sp: make, r: at[0], c: at[1], snap: this.snap() });
      }
    }

    // 4. gravity / pearls
    this.settle(steps);

    // 5. power meter: turns an existing gem into the world power
    this.meter += isWord ? path.length * 2 + (theme ? 8 : 0) : path.length;
    if (this.meter >= this.meterCap) {
      this.meter = Math.min(this.meter - this.meterCap, this.meterCap - 1);
      const t = this.randomPlainGem();
      if (t) { t.sp = 'pw'; t.ch = ''; steps.push({ t: 'power', id: t.id, snap: this.snap() }); }
    }

    this.afterMove(steps);
    return { ok: true, type: cls.type, word: cls.word, steps };
  }

  afterMove(steps) {
    let boom = null;
    this.eachTile((t, r, c) => { if (t.timer) { t.timer--; if (t.timer <= 0 && !boom) boom = { r, c, id: t.id }; } });
    if (this.countRemaining().timers) steps.push({ t: 'tick', snap: this.snap() });
    if (this.L.flip && this.turns % this.L.flip === 0 && this.tilesLeft()) {
      this.gravity = -this.gravity;
      steps.push({ t: 'flip', gravity: this.gravity, snap: this.snap() });
      this.settle(steps);
    }
    this.checkEnd(steps, boom);
  }
  checkEnd(steps, boom = null) {
    if (!this.tilesLeft()) { this.win(); return; }
    if (boom) { this.status = 'lost'; this.loseReason = 'timer'; steps.push({ t: 'boom', ...boom, snap: this.snap() }); return; }
    if (this.moves <= 0) { this.status = 'lost'; this.loseReason = 'moves'; return; }
    this.status = 'play';
    for (let i = 0; i < 4; i++) {
      if (this.hasMoves()) return;
      let sel = 0;
      this.eachTile((t, r, c) => { if (this.selectable(r, c)) sel++; });
      if (this.tilesLeft() <= SWEEP_MAX) {
        let melted = 0;
        this.eachTile((t, r, c) => { if (t.k === 'L' && t.ch && t.ch !== '*' && this.selectable(r, c)) { t.ch = ''; melted++; } });
        if (!melted) break;
        steps.push({ t: 'melt', snap: this.snap() });
        continue;
      }
      if (sel < 3) break;
      this.shuffle(); this.shuffles++;
      steps.push({ t: 'shuffle', snap: this.snap() });
    }
    if (!this.hasMoves()) this.sweep(steps);
  }
  win() { this.status = 'won'; this.movesLeftAtWin = Math.max(0, this.moves); }
  // Final Sweep: the last few unclearable tiles are blasted away (caps stars at 2).
  sweep(steps) {
    const step = { t: 'blast', sp: 'sweep', r: 0, c: 0, cells: [], cleared: [], unlocked: [], hits: [], revealed: [] };
    this.eachTile((t, r, c) => { step.cells.push([r, c]); if (t.k === 'R') this.stats.relic++; this.grid[r][c] = null; this.ice[r][c] = 0; step.cleared.push(t.id); });
    const [r, c] = step.cells[0] || [0, 0]; step.r = r; step.c = c;
    step.snap = this.snap();
    steps.push(step);
    this.swept = true;
    this.win();
  }

  randomPlainGem(exclude = new Set()) {
    const c = [];
    this.eachTile((t, r, cc) => { if (t.k === 'L' && !t.sp && !t.ch && !t.lock && !t.fog && !t.timer && !this.ice[r][cc] && !exclude.has(t.id)) c.push(t); });
    if (!c.length) this.eachTile((t, r, cc) => { if (t.k === 'L' && !t.sp && !t.lock && !t.fog && !t.timer && t.ch !== '*' && !this.ice[r][cc] && !exclude.has(t.id)) c.push(t); });
    return c.length ? c[Math.floor(this.rng() * c.length)] : null;
  }

  removeTile(r, c, step) {
    const t = this.grid[r][c];
    if (!t) return;
    if (t.k === 'L') {
      this.stats.color[t.col]++;
      if (t.timer) this.stats.timer++;
    }
    this.grid[r][c] = null;
    step.cleared.push(t.id);
  }

  hitBlocker(r, c, step) {
    const n = this.grid[r][c];
    if (n.k === 'C') {
      n.hp--;
      step.hits.push({ id: n.id, kind: 'crate', hp: n.hp, r, c });
      if (n.hp <= 0) { this.grid[r][c] = null; step.cleared.push(n.id); }
    } else if (n.fog) {
      n.fog = 0; step.hits.push({ id: n.id, kind: 'fog', r, c });
    }
  }

  // Blast a single cell (specials, hammer, meteors).
  blastCell(r, c, step, queue) {
    if (!this.inside(r, c)) return 0;
    const t = this.grid[r][c];
    if (!t) return 0;
    if (this.ice[r][c]) { this.ice[r][c]--; step.hits.push({ id: t.id, kind: 'ice', r, c }); return 1; }
    if (t.k === 'R') { this.grid[r][c] = null; this.stats.relic++; step.cleared.push(t.id); return 1; }
    if (t.k === 'C') { this.hitBlocker(r, c, step); return 1; }
    if (t.sp && queue) queue.push({ r, c, sp: t.sp, col: t.col });
    this.removeTile(r, c, step);
    return 1;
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
          const pri = t && (t.k === 'C' || t.timer) ? 3 : t && (this.ice[rr][cc] || t.lock || t.fog) ? 2 : t && t.k === 'L' ? 1 : 0;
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
      for (const [r, c] of cells) { step.cells.push([r, c]); this.blastCell(r, c, step, queue); }
      step.snap = this.snap();
      steps.push(step);
    }
  }

  // Gravity + pearl collection, repeated until stable. Nothing refills.
  settle(steps) {
    for (let guard = 0; guard < 12; guard++) {
      const fall = this.applyGravity();
      if (fall.moved.length) steps.push({ t: 'fall', ...fall, gravity: this.gravity, snap: this.snap() });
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
    const moved = [];
    for (let c = 0; c < this.cols; c++) {
      const order = this.colOrder(c);
      const segs = [];
      let seg = [];
      for (const r of order) {
        const t = this.grid[r][c];
        if (t && this.isFixed(t)) { segs.push(seg); seg = []; }
        else seg.push(r);
      }
      segs.push(seg);
      for (const cells of segs) {
        const tiles = cells.filter(r => this.grid[r][c]).map(r => [this.grid[r][c], this.ice[r][c]]);
        const before = cells.map(r => this.grid[r][c] && this.grid[r][c].id).join();
        cells.forEach(r => { this.grid[r][c] = null; this.ice[r][c] = 0; });
        tiles.forEach(([t, ice], i) => { this.grid[cells[i]][c] = t; this.ice[cells[i]][c] = ice; });
        if (cells.map(r => this.grid[r][c] && this.grid[r][c].id).join() !== before) tiles.forEach(t => moved.push(t.id));
      }
    }
    if (this.L.compact !== false) this.compactColumns(moved);
    return { moved, spawns: [] };
  }
  // Empty columns close up toward the centre so the remaining tiles stay together.
  compactColumns(moved) {
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (!this.mask[r][c]) return;
    const full = [];
    for (let c = 0; c < this.cols; c++) { let any = false; for (let r = 0; r < this.rows; r++) if (this.grid[r][c]) any = true; if (any) full.push(c); }
    if (!full.length || full.length === this.cols) return;
    const start = Math.floor((this.cols - full.length) / 2);
    if (full.every((c, i) => c === start + i)) return;
    const g = this.grid.map(row => row.slice()), ice = this.ice.map(row => row.slice());
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) { this.grid[r][c] = null; this.ice[r][c] = 0; }
    full.forEach((c, i) => {
      const nc = start + i;
      for (let r = 0; r < this.rows; r++) { this.grid[r][nc] = g[r][c]; this.ice[r][nc] = ice[r][c]; if (g[r][c] && nc !== c) moved.push(g[r][c].id); }
    });
  }

  // Shuffle the movable tiles (rescue + booster). Re-colours plain gems if that's what it
  // takes to make a move possible.
  shuffle() {
    const cells = [], tiles = [];
    this.eachTile((t, r, c) => { if (t.k === 'L' && !t.lock && !t.fog && !this.ice[r][c]) { cells.push([r, c]); tiles.push(t); } });
    for (let attempt = 0; attempt < 20; attempt++) {
      for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; }
      cells.forEach(([r, c], i) => { this.grid[r][c] = tiles[i]; });
      if (this.findMatches({ limit: 1 }).length || this.findWords({ limit: 1 }).length) return;
      // still stuck: stranded letters melt into gems, and gems lean toward fewer colours
      if (attempt >= 4) for (const t of tiles) if (!t.sp && t.ch && t.ch !== '*' && this.rng() < 0.5) t.ch = '';
      if (attempt >= 8) for (const t of tiles) if (!t.sp && !t.ch && this.rng() < 0.5) t.col = Math.floor(this.rng() * Math.min(3, this.nColors));
    }
  }
  // ---------- boosters ----------
  boosterHammer(r, c) {
    if (this.status !== 'play' || !this.inside(r, c)) return null;
    const t = this.grid[r][c];
    if (!t) return null;
    const steps = [];
    const step = { t: 'blast', sp: 'hammer', r, c, cells: [[r, c]], cleared: [], unlocked: [], hits: [], revealed: [] };
    const queue = [];
    if (this.ice[r][c]) { this.ice[r][c] = 0; step.hits.push({ id: t.id, kind: 'ice', r, c }); }
    if (t.k === 'C') { this.grid[r][c] = null; step.cleared.push(t.id); }
    else this.blastCell(r, c, step, queue);
    step.snap = this.snap();
    steps.push(step);
    this.fireQueue(queue, steps);
    this.settle(steps);
    this.checkEnd(steps);
    return steps;
  }
  boosterShuffle() {
    if (this.status !== 'play') return null;
    this.shuffle();
    const steps = [{ t: 'shuffle', snap: this.snap() }];
    this.checkEnd(steps);
    return steps;
  }
  boosterSwap(a, b) {
    if (this.status !== 'play' || !this.selectable(...a) || !this.selectable(...b)) return null;
    const ta = this.grid[a[0]][a[1]], tb = this.grid[b[0]][b[1]];
    this.grid[a[0]][a[1]] = tb; this.grid[b[0]][b[1]] = ta;
    const steps = [{ t: 'swap', snap: this.snap() }];
    this.checkEnd(steps);
    return steps;
  }
  boosterWild(r, c) {
    if (this.status !== 'play' || !this.selectable(r, c)) return null;
    const t = this.grid[r][c];
    t.ch = '*'; t.sp = null; t.timer = 0;
    const steps = [{ t: 'special', id: t.id, sp: 'wild', r, c, snap: this.snap() }];
    this.checkEnd(steps);
    return steps;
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
    const steps = [{ t: 'tick', snap: this.snap() }];
    this.checkEnd(steps);
    return steps;
  }

}
