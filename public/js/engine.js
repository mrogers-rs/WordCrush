// Pure game engine: board state, word validation, scoring, specials, blockers, gravity
// and objectives. No DOM access, so it runs in the browser and in Node (level calibration).
// Every action returns a list of "steps"; each step carries a snapshot of the board after
// it was applied, which the UI animates one by one.
import { VALUES, nextLetter, isVowel, spelled } from './letters.js';

export const LEN_MULT = [0, 1, 1, 1, 1.5, 2, 2.6, 3.2, 4, 5, 6, 7, 8, 9, 10];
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
  prism: { name: 'Prism', desc: 'Clears every tile sharing a letter with your word' },
  pw: { name: 'World Power', desc: '' },
};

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
    this.nextId = 1;
    this.moves = level.moves;
    this.movesUsed = 0;
    this.score = 0;
    this.streak = 0;
    this.meter = 0;
    this.meterCap = level.meter || 30;
    this.gravity = 1; // 1 = down, -1 = up
    this.status = 'play';
    this.loseReason = null;
    this.relicsSpawned = 0;
    this.stats = { color: Array(5).fill(0), letters: {}, relic: 0, gold: 0, timer: 0, long: 0, theme: 0, mono: 0, words: 0, best: '' };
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
          case 'l': this.grid[r][c] = this.newLetter({ lock: 1 }); break;
          case 'k': this.ice[r][c] = 1; this.grid[r][c] = this.newLetter({ lock: 1 }); break;
          case 'f': this.grid[r][c] = this.newLetter({ fog: 1 }); break;
          case 'g': this.ice[r][c] = 1; this.grid[r][c] = this.newLetter({ fog: 1 }); break;
          case 't': this.grid[r][c] = this.newLetter({ timer: (this.L.timers && this.L.timers.start) || 9 }); break;
          case 'r': this.grid[r][c] = this.mk({ k: 'R' }); this.relicsSpawned++; break;
          case 'o': this.grid[r][c] = this.newLetter({ gold: 1 }); break;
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

  newLetter(props = {}) {
    const ch = nextLetter(this.letterCounts(), this.rng, this.L.vowels || 0.4);
    return this.mk({ k: 'L', ch, col: Math.floor(this.rng() * this.nColors), ...props });
  }

  fillBoard(initial) {
    for (let attempt = 0; attempt < 40; attempt++) {
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
        if (!this.mask[r][c]) continue;
        const t = this.grid[r][c];
        if (!t) this.grid[r][c] = this.newLetter();
        else if (t.k === 'L' && attempt > 0 && !t.sp) { t.ch = ''; }
      }
      if (attempt > 0) this.eachTile(t => { if (t.k === 'L' && t.ch === '') t.ch = nextLetter(this.letterCounts(), this.rng, this.L.vowels || 0.4); });
      if (initial) {
        // Place relics on the top row initially
        const rl = this.L.relics;
        if (rl && attempt === 0) {
          const want = Math.min(rl.max || 1, rl.total) - this.countKind('R');
          const top = this.spawnEdgeCells();
          for (let i = 0; i < want && top.length; i++) {
            const idx = Math.floor(this.rng() * top.length);
            const [r, c] = top.splice(idx, 1)[0];
            const t = this.grid[r][c];
            if (t && t.k === 'L' && !t.lock && !t.fog && !t.timer) { this.grid[r][c] = this.mk({ k: 'R' }); this.relicsSpawned++; }
          }
        }
      }
      const words = this.findWords({ trie: this.hintTrie, limit: 40, minLen: 3 });
      const long = words.filter(w => w.word.length >= 4).length;
      if (words.length >= 12 && long >= 4) return;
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
        case 'score': have = this.score; break;
        case 'color': have = this.stats.color[o.c]; break;
        case 'letter': have = this.stats.letters[o.ch] || 0; break;
        case 'ice': need = this.initialIce; have = this.initialIce - rem.ice; break;
        case 'crate': need = this.initial ? this.initial.crates : 0; have = need - rem.crates; break;
        case 'lava': have = rem.lava === 0 ? 1 : 0; need = 1; break;
        case 'relic': have = this.stats.relic; break;
        case 'gold': have = this.stats.gold; break;
        case 'timer': have = this.stats.timer; break;
        case 'long': have = this.stats.long; break;
        case 'mono': have = this.stats.mono; break;
        case 'theme': have = this.stats.theme; break;
      }
      return { ...o, have: Math.min(have, need), need, done: have >= need };
    });
  }
  objectivesDone() { return this.objectiveProgress().every(o => o.done); }
  starsFor(score) { const s = this.L.stars || [0, 0, 0]; return score >= s[2] ? 3 : score >= s[1] ? 2 : 1; }

  // ---------- words ----------
  pathWord(path) { // all concrete letters, '*' for wildcards
    return path.map(([r, c]) => spelled(this.grid[r][c].ch)).join('');
  }
  validPath(path) {
    if (path.length < 2) return false;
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
  // Resolve a path into a dictionary word (handles wildcards); null if not a word.
  resolveWord(path) {
    if (!this.validPath(path)) return null;
    const parts = path.map(([r, c]) => spelled(this.grid[r][c].ch));
    const letters = parts.join('');
    if (letters.length < 3) return null;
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

  scoreWord(path, word) {
    let sum = 0;
    const cols = new Set();
    for (const [r, c] of path) {
      const t = this.grid[r][c];
      if (t.ch === '*') continue;
      sum += (VALUES[t.ch] + (t.ch === 'q' ? 1 : 0)) * (t.gold ? 3 : 1);
      cols.add(t.col);
    }
    const len = word.length;
    let pts = sum * LEN_MULT[Math.min(len, LEN_MULT.length - 1)] * 10;
    const mono = path.length >= 3 && cols.size === 1;
    const theme = this.theme.has(word);
    if (mono) pts *= 2;
    if (theme) pts = pts * 1.5 + 150;
    const streak = len >= 4 ? this.streak + 1 : 0;
    const mult = 1 + Math.min(Math.max(streak - 1, 0), 5) * 0.1;
    pts *= mult;
    return { pts: Math.round(pts / 10) * 10, mono, theme, streak, mult };
  }

  preview(path) {
    const word = this.resolveWord(path);
    if (!word) return { valid: false, letters: this.validPath(path) || path.length < 2 ? this.pathWord(path) : '' };
    return { valid: true, word, ...this.scoreWord(path, word), make: this.specialFor(path) };
  }

  specialFor(path) {
    const n = path.length;
    if (n >= 7) return 'prism';
    if (n === 6) return 'bomb';
    if (n === 5) {
      let dx = 0, dy = 0;
      for (let i = 1; i < n; i++) { dx += Math.abs(path[i][1] - path[i - 1][1]); dy += Math.abs(path[i][0] - path[i - 1][0]); }
      return dx >= dy ? 'rh' : 'rv';
    }
    return null;
  }

  // Enumerate words on the board. Returns [{word, path}] (one path per distinct word).
  findWords({ trie = this.trie, minLen = 3, maxLen = 10, limit = Infinity } = {}) {
    const found = new Map();
    const T = trie;
    const R = this.rows, C = this.cols;
    const used = new Uint8Array(R * C);
    const path = [];
    let stop = false;
    const dfs = (r, c, node, acc) => {
      if (stop) return;
      const t = this.grid[r][c];
      const parts = t.ch === '*' ? null : spelled(t.ch);
      const nodes = [];
      if (parts) { const n = T.walk(node, parts); if (n !== -1) nodes.push([n, acc + parts]); }
      else for (let k = T.fc[node]; k !== -1; k = T.ns[k]) nodes.push([k, acc + String.fromCharCode(97 + T.ch[k])]);
      if (!nodes.length) return;
      used[r * C + c] = 1; path.push([r, c]);
      for (const [n, w] of nodes) {
        if (T.term[n] && w.length >= minLen && !found.has(w)) {
          found.set(w, path.slice());
          if (found.size >= limit) { stop = true; break; }
        }
        if (w.length < maxLen && T.fc[n] !== -1) {
          for (const [dr, dc] of D8) {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nc < 0 || nr >= R || nc >= C || used[nr * C + nc] || !this.selectable(nr, nc)) continue;
            dfs(nr, nc, n, w);
            if (stop) break;
          }
        }
        if (stop) break;
      }
      used[r * C + c] = 0; path.pop();
    };
    for (let r = 0; r < R && !stop; r++) for (let c = 0; c < C && !stop; c++) if (this.selectable(r, c)) dfs(r, c, 0, '');
    return [...found].map(([word, p]) => ({ word, path: p }));
  }

  hint() {
    const words = this.findWords({ trie: this.hintTrie, minLen: 3, maxLen: 7, limit: 400 });
    if (!words.length) return null;
    words.sort((a, b) => this.hintValue(b) - this.hintValue(a));
    const top = words.slice(0, Math.min(5, words.length));
    return top[Math.floor(this.rng() * top.length)];
  }
  hintValue(w) {
    const len = w.word.length;
    return (len >= 4 && len <= 6 ? 10 : len >= 7 ? 6 : 2) + len + this.objectiveValue(w.path) / 60 + this.rng();
  }

  // Heuristic value of the tiles in a path toward the level objectives (used by hints and the bot).
  objectiveValue(path) {
    let v = 0;
    const prog = this.objectiveProgress().filter(o => !o.done);
    const want = t => prog.some(o => (o.t === 'color' && o.c === t.col) || (o.t === 'letter' && o.ch === t.ch) || (o.t === 'gold' && t.gold));
    const inPath = new Set(path.map(([r, c]) => r * 64 + c));
    const hit = new Set();
    for (const [r, c] of path) {
      const t = this.grid[r][c];
      if (want(t)) v += 60;
      if (this.ice[r][c]) v += 45 * this.ice[r][c];
      if (t.timer) v += 120 + Math.max(0, 8 - t.timer) * 60;
      if (t.lock) v += 70;
      if (t.sp) v += 120;
      for (const [dr, dc] of D4) {
        const nr = r + dr, nc = c + dc;
        if (!this.inside(nr, nc) || inPath.has(nr * 64 + nc) || hit.has(nr * 64 + nc)) continue;
        const n = this.grid[nr][nc];
        if (n && (n.k === 'C' || n.k === 'V' || n.fog)) { v += n.k === 'V' ? 110 : 70; hit.add(nr * 64 + nc); }
      }
      if (prog.some(o => o.t === 'relic')) {
        // tiles between a relic and the floor are valuable
        const order = this.colOrder(c);
        const idx = order.indexOf(r);
        for (let i = idx + 1; i < order.length; i++) { const u = this.grid[order[i]][c]; if (u && u.k === 'R') { v += 70; break; } }
      }
    }
    const monoObj = prog.find(o => o.t === 'mono');
    if (monoObj && path.length >= 3 && path.every(([r, c]) => this.grid[r][c].col === this.grid[path[0][0]][path[0][1]].col && this.grid[r][c].ch !== '*')) v += 320;
    const long = prog.find(o => o.t === 'long');
    if (long && path.length >= long.len) v += 260;
    return v;
  }

  // ---------- core move ----------
  play(path) {
    if (this.status !== 'play') return { ok: false };
    const word = this.resolveWord(path);
    if (!word) return { ok: false };
    const steps = [];
    this.moves--; this.movesUsed++;
    const sc = this.scoreWord(path, word);
    this.streak = sc.streak;
    this.stats.words++;
    if (word.length > this.stats.best.length || (word.length === this.stats.best.length && word > this.stats.best)) this.stats.best = word;
    const longObj = (this.L.obj || []).find(o => o.t === 'long');
    if (longObj && path.length >= longObj.len) this.stats.long++;
    if (sc.theme) this.stats.theme++;
    if (sc.mono) this.stats.mono++;
    const make = this.specialFor(path);
    const last = path[path.length - 1];
    const lastTile = this.grid[last[0]][last[1]];
    const makeTile = make ? { ch: lastTile.ch === '*' ? word[word.length - 1] : lastTile.ch, col: lastTile.col } : null;
    const pathSpecials = path.map(([r, c]) => this.grid[r][c]).filter(t => t.sp);
    const big = pathSpecials.length >= 2;
    const wordLetters = new Set(word.replace(/qu/g, 'q').split(''));

    // 1. clear the word
    const step = { t: 'word', word, path: path.map(([r, c]) => ({ r, c, id: this.grid[r][c].id })), pts: sc.pts, mono: sc.mono, theme: sc.theme, streak: sc.streak, mult: sc.mult, cleared: [], unlocked: [], hits: [], make };
    const queue = [];
    const inPath = new Set(path.map(([r, c]) => r * 64 + c));
    for (const [r, c] of path) {
      const t = this.grid[r][c];
      if (t.lock) { t.lock = 0; step.unlocked.push(t.id); if (this.ice[r][c]) this.ice[r][c]--; continue; }
      if (t.sp) queue.push({ r, c, sp: t.sp, ch: t.ch, col: t.col, word: true });
      this.removeTile(r, c, step);
    }
    // adjacent effects (each neighbour hit once)
    const hitSet = new Set();
    for (const [r, c] of path) for (const [dr, dc] of D4) {
      const nr = r + dr, nc = c + dc, key = nr * 64 + nc;
      if (!this.inside(nr, nc) || inPath.has(key) || hitSet.has(key)) continue;
      const n = this.grid[nr][nc];
      if (!n) continue;
      if (n.k === 'C' || n.k === 'V' || n.fog) { hitSet.add(key); this.hitBlocker(nr, nc, step); }
    }
    this.score += sc.pts;
    step.score = this.score;
    step.snap = this.snap();
    steps.push(step);

    // 2. specials
    this.fireQueue(queue, steps, { big, wordLetters });

    // 3. created special
    if (make) {
      let at = null;
      for (let i = path.length - 1; i >= 0 && !at; i--) { const [r, c] = path[i]; if (!this.grid[r][c]) at = [r, c]; }
      if (at) {
        const t = this.mk({ k: 'L', ch: makeTile.ch, col: makeTile.col, sp: make });
        this.grid[at[0]][at[1]] = t;
        steps.push({ t: 'special', id: t.id, sp: make, r: at[0], c: at[1], snap: this.snap() });
      }
    }

    // 4. gravity / relics
    this.settle(steps);

    // 5. power meter
    const gain = word.length + (sc.theme ? 8 : 0) + (sc.mono ? 4 : 0) + Math.max(0, word.length - 4) * 2;
    this.meter += gain;
    if (this.meter >= this.meterCap) {
      this.meter -= this.meterCap;
      this.meter = Math.min(this.meter, this.meterCap - 1);
      const t = this.randomPlainLetter();
      if (t) { t.sp = 'pw'; steps.push({ t: 'power', id: t.id, snap: this.snap() }); }
    }

    this.afterMove(steps);
    return { ok: true, word, steps, pts: sc.pts };
  }

  afterMove(steps) {
    // lava spread
    if (this.lavaHitThisMove) this.lavaHitThisMove = false;
    else if (this.countKind('V')) this.spreadLava(steps);
    // timers
    let boom = null;
    this.eachTile((t, r, c) => { if (t.timer) { t.timer--; if (t.timer <= 0 && !boom) boom = { r, c, id: t.id }; } });
    if (this.countRemaining().timers) steps.push({ t: 'tick', snap: this.snap() });
    // gravity flip
    if (this.L.flip && this.movesUsed % this.L.flip === 0 && this.status === 'play') {
      this.gravity = -this.gravity;
      steps.push({ t: 'flip', gravity: this.gravity, snap: this.snap() });
      this.settle(steps);
    }
    if (this.objectivesDone()) { this.status = 'won'; return; }
    if (boom) { this.status = 'lost'; this.loseReason = 'timer'; steps.push({ t: 'boom', ...boom, snap: this.snap() }); return; }
    if (this.moves <= 0) { this.status = 'lost'; this.loseReason = 'moves'; return; }
    this.ensurePlayable(steps);
  }

  randomPlainLetter(exclude = new Set()) {
    const c = [];
    this.eachTile(t => { if (t.k === 'L' && !t.sp && !t.lock && !t.fog && !t.timer && t.ch !== '*' && !exclude.has(t.id)) c.push(t); });
    return c.length ? c[Math.floor(this.rng() * c.length)] : null;
  }

  removeTile(r, c, step) {
    const t = this.grid[r][c];
    if (!t) return;
    if (t.k === 'L') {
      this.stats.color[t.col]++;
      if (t.ch && t.ch !== '*') this.stats.letters[t.ch] = (this.stats.letters[t.ch] || 0) + 1;
      if (t.gold) this.stats.gold++;
      if (t.timer) this.stats.timer++;
    }
    this.grid[r][c] = null;
    if (this.ice[r][c]) { this.ice[r][c]--; }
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

  // Blast a single cell (specials, hammer, meteors). Returns points.
  blastCell(r, c, step, queue, opts = {}) {
    if (!this.inside(r, c)) return 0;
    const t = this.grid[r][c];
    if (!t) { if (this.ice[r][c]) { this.ice[r][c]--; return 20; } return 0; }
    if (t.k === 'R') return 0;
    if (t.k === 'C' || t.k === 'V') { this.hitBlocker(r, c, step); if (this.ice[r][c] && !this.grid[r][c]) this.ice[r][c]--; return 60; }
    if (t.lock) { t.lock = 0; step.unlocked.push(t.id); if (this.ice[r][c]) this.ice[r][c]--; return 40; }
    if (t.sp && queue && !opts.noChain) queue.push({ r, c, sp: t.sp, ch: t.ch, col: t.col });
    const pts = 30 + (VALUES[t.ch] || 0) * 5 * (t.gold ? 3 : 1);
    this.removeTile(r, c, step);
    return pts;
  }

  blastCells(sp, r, c, ch, big, ctx) {
    const cells = [];
    const add = (rr, cc) => { if (this.inside(rr, cc)) cells.push([rr, cc]); };
    const R = this.rows, C = this.cols;
    if (sp === 'rh') { for (let d = big ? -1 : 0; d <= (big ? 1 : 0); d++) for (let cc = 0; cc < C; cc++) add(r + d, cc); }
    else if (sp === 'rv') { for (let d = big ? -1 : 0; d <= (big ? 1 : 0); d++) for (let rr = 0; rr < R; rr++) add(rr, c + d); }
    else if (sp === 'bomb') { const k = big ? 2 : 1; for (let dr = -k; dr <= k; dr++) for (let dc = -k; dc <= k; dc++) add(r + dr, c + dc); }
    else if (sp === 'prism') {
      const set = ctx && ctx.wordLetters ? ctx.wordLetters : new Set([ch]);
      add(r, c);
      this.eachTile((t, rr, cc) => { if (t.k === 'L' && set.has(t.ch) && !(rr === r && cc === c)) add(rr, cc); });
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
      case 2: { add(r, c); const order = this.colOrder(0); const rows = this.gravity === 1 ? [R - 1, R - 2] : [0, 1]; void order; for (const rr of rows) for (let cc = 0; cc < C; cc++) add(rr, cc); break; }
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
    // de-duplicate
    const seen = new Set();
    return cells.filter(([rr, cc]) => { const k = rr * 64 + cc; if (seen.has(k)) return false; seen.add(k); return true; });
  }

  fireQueue(queue, steps, ctx = {}) {
    let guard = 0;
    while (queue.length && guard++ < 200) {
      const s = queue.shift();
      const step = { t: 'blast', sp: s.sp, r: s.r, c: s.c, big: !!ctx.big && s.word, world: this.L.w || 0, cells: [], cleared: [], unlocked: [], hits: [], revealed: [] };
      if (s.sp === 'pw' && (this.L.w || 0) === 1) { // Blizzard: crack every ice layer once
        for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.ice[r][c]) { this.ice[r][c]--; step.cells.push([r, c]); }
      }
      if (s.sp === 'pw' && (this.L.w || 0) === 5) { // Lantern: lift all fog
        this.eachTile(t => { if (t.fog) { t.fog = 0; step.revealed.push(t.id); } });
      }
      const cells = this.blastCells(s.sp, s.r, s.c, s.ch, step.big, s.word && s.sp === 'prism' ? ctx : null);
      let pts = 0;
      for (const [r, c] of cells) { step.cells.push([r, c]); pts += this.blastCell(r, c, step, queue); }
      this.score += pts;
      step.pts = pts; step.score = this.score;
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
      this.score += got.length * 500;
      steps.push({ t: 'relic', ids: got, score: this.score, snap: this.snap() });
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
        tiles.forEach((t, i) => {
          const r = s.cells[i];
          this.grid[r][c] = t;
          moved.push(t.id);
        });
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
    if (open && L.relics && this.relicsSpawned < L.relics.total && this.countKind('R') < (L.relics.max || 1) && this.rng() < 0.18) {
      this.relicsSpawned++; return this.mk({ k: 'R' });
    }
    const props = {};
    if (L.timers && L.timers.chance && this.countRemaining().timers < (L.timers.max || 2) && this.rng() < L.timers.chance) props.timer = L.timers.start;
    else if (L.gold && this.rng() < L.gold) props.gold = 1;
    else if (L.fogSpawn && this.rng() < L.fogSpawn) props.fog = 1;
    return this.newLetter(props);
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
      const words = this.findWords({ trie: this.hintTrie, minLen: 3, limit: 6 });
      if (words.length >= 3) return;
      this.shuffle(i >= 2);
      steps.push({ t: 'shuffle', snap: this.snap() });
    }
  }

  shuffle(reletter = false) {
    const cells = [], tiles = [];
    this.eachTile((t, r, c) => { if (t.k === 'L' && !t.lock && !t.fog) { cells.push([r, c]); tiles.push(t); } });
    for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; }
    if (reletter) for (const t of tiles) if (!t.sp && t.ch !== '*') t.ch = '';
    cells.forEach(([r, c], i) => { this.grid[r][c] = tiles[i]; });
    if (reletter) for (const t of tiles) if (t.ch === '') t.ch = nextLetter(this.letterCounts(), this.rng, this.L.vowels || 0.4);
  }

  // ---------- boosters ----------
  boosterHammer(r, c) {
    if (this.status !== 'play' || !this.inside(r, c)) return null;
    const t = this.grid[r][c];
    if (!t && !this.ice[r][c]) return null;
    const steps = [];
    const step = { t: 'blast', sp: 'hammer', r, c, cells: [[r, c]], cleared: [], unlocked: [], hits: [], revealed: [] };
    const queue = [];
    if (t && t.k === 'R') { this.grid[r][c] = null; this.stats.relic++; step.cleared.push(t.id); this.score += 500; }
    else this.score += this.blastCell(r, c, step, queue);
    step.score = this.score; step.snap = this.snap();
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
    if (this.objectivesDone()) { this.status = 'won'; return; }
    this.ensurePlayable(steps);
  }

  // Pre-level boosters: place specials on the board.
  startBoosts({ rocket = 0, bomb = 0, meter = false } = {}) {
    const steps = [];
    for (let i = 0; i < rocket + bomb; i++) {
      const t = this.randomPlainLetter();
      if (!t) break;
      t.sp = i < rocket ? (this.rng() < 0.5 ? 'rh' : 'rv') : 'bomb';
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

  // End-of-level bonus: each spare move becomes a rocket, then every special on the board fires.
  frenzy() {
    const steps = [];
    const spare = Math.min(this.moves, 15);
    for (let i = 0; i < spare; i++) {
      const t = this.randomPlainLetter();
      this.moves--;
      this.score += 100;
      if (!t) continue;
      t.sp = this.rng() < 0.5 ? 'rh' : 'rv';
      steps.push({ t: 'special', id: t.id, sp: t.sp, frenzy: true, moves: this.moves, score: this.score, snap: this.snap() });
    }
    this.score += Math.max(0, this.moves) * 100;
    this.moves = 0;
    for (let guard = 0; guard < 40; guard++) {
      let pick = null;
      this.eachTile((t, r, c) => { if (!pick && t.k === 'L' && t.sp && !t.lock && !t.fog) pick = { r, c, sp: t.sp, ch: t.ch, col: t.col }; });
      if (!pick) break;
      const step = { t: 'word', word: '', path: [], pts: 0, cleared: [], unlocked: [], hits: [], frenzy: true };
      const id = this.grid[pick.r][pick.c].id;
      this.removeTile(pick.r, pick.c, step);
      step.path.push({ r: pick.r, c: pick.c, id });
      step.snap = this.snap(); step.score = this.score;
      steps.push(step);
      this.fireQueue([pick], steps);
      this.settle(steps);
    }
    steps.push({ t: 'done', score: this.score, snap: this.snap() });
    return steps;
  }
}
