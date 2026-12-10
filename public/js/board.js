// Board view: renders the engine's snapshots as DOM tiles, handles drag/tap word input,
// and animates the engine's step list (clears, blasts, falls, specials...).
import { display } from './letters.js';
import { ICONS, POWER_ICONS, GEM_SVG } from './icons.js';
import { FX, TILE_COLORS } from './fx.js';
import { Sound } from './audio.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const BADGE = { rh: ICONS.rocket(), rv: ICONS.rocket(), bomb: ICONS.bomb() };
const VINE = ICONS.vine();

export class BoardView {
  constructor(ctrl) {
    this.ctrl = ctrl;
    this.boardEl = document.getElementById('board');
    this.wrap = document.getElementById('boardWrap');
    this.cellsEl = document.getElementById('cells');
    this.tilesEl = document.getElementById('tiles');
    this.canvas = document.getElementById('pathCanvas');
    this.cx = this.canvas.getContext('2d');
    this.els = new Map();
    this.path = [];
    this.busy = false;
    this.targetMode = null;
    this.bindInput();
    const relayout = () => {
      if (!this.eng || !this.wrap.clientHeight) return;
      const before = this.cell;
      this.layout();
      if (this.cell !== before) this.sync(this.eng.snap(), { instant: true });
    };
    addEventListener('resize', relayout);
    if (window.ResizeObserver) new ResizeObserver(relayout).observe(this.wrap);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
  }

  setup(eng, world) {
    this.eng = eng; this.world = world;
    this.els.forEach(el => el.remove()); this.els.clear();
    this.cellsEl.innerHTML = '';
    this.cellEls = [];
    for (let r = 0; r < eng.rows; r++) {
      this.cellEls.push([]);
      for (let c = 0; c < eng.cols; c++) {
        const d = document.createElement('div');
        d.className = 'cell' + (eng.mask[r][c] ? '' : ' void');
        this.cellsEl.appendChild(d);
        this.cellEls[r].push(d);
      }
    }
    this.boardEl.classList.toggle('flipped', eng.gravity === -1);
    this.layout();
    this.path = [];
    this.sync(eng.snap(), { intro: true });
  }

  layout() {
    const e = this.eng;
    const w = this.wrap.clientWidth - 36, h = this.wrap.clientHeight - 28;
    const cell = Math.floor(Math.max(28, Math.min(w / e.cols, h / e.rows, 74)));
    this.cell = cell;
    document.documentElement.style.setProperty('--cell', cell + 'px');
    this.boardEl.style.width = cell * e.cols + 16 + 'px';
    this.boardEl.style.height = cell * e.rows + 16 + 'px';
    for (let r = 0; r < e.rows; r++) for (let c = 0; c < e.cols; c++) {
      const d = this.cellEls[r][c];
      d.style.left = c * cell + 'px'; d.style.top = r * cell + 'px';
    }
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = (cell * e.cols + 16) * dpr; this.canvas.height = (cell * e.rows + 16) * dpr;
    this.canvas.style.width = cell * e.cols + 16 + 'px'; this.canvas.style.height = cell * e.rows + 16 + 'px';
    this.cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawPath();
  }

  // screen coordinates of a cell centre
  pt(r, c) {
    const b = this.boardEl.getBoundingClientRect();
    return { x: b.left + 8 + (c + 0.5) * this.cell, y: b.top + 8 + (r + 0.5) * this.cell };
  }
  local(r, c) { return { x: 8 + (c + 0.5) * this.cell, y: 8 + (r + 0.5) * this.cell }; }

  // ---------- tile rendering ----------
  tileSig(t) { return [t.k, t.ch, t.col, t.sp, t.hp, t.lock, t.fog, t.timer, t.gold, t.ice].join('|'); }
  renderTile(el, t) {
    const sig = this.tileSig(t);
    if (el._sig === sig) return;
    el._sig = sig;
    const cls = ['tile'];
    let inner = '<div class="fx"></div>';
    if (t.k === 'L') {
      cls.push(t.ch === '*' ? 'wild' : 'col' + t.col);
      const gem = !t.ch;
      if (gem) cls.push(t.sp ? 'gem' : 'gem plain'); else if (t.ch !== '*') cls.push('letter');
      if (t.sp) cls.push('sp-' + t.sp);
      if (t.gold) cls.push('gold');
      if (t.fog) cls.push('fog');
      if (t.lock) cls.push('locked');
      if (t.timer) cls.push('timer', t.timer <= 3 ? 'urgent' : '');
      if (gem) { if (t.sp !== 'pw') inner += `<span class="gm">${GEM_SVG[t.col] || GEM_SVG[0]}</span>`; }
      else inner += `<span class="ch${t.ch === 'q' ? ' qu' : ''}">${display(t.ch)}</span>`;
      if (BADGE[t.sp]) inner += `<span class="badge" style="${t.sp === 'rv' ? 'transform:rotate(-45deg)' : t.sp === 'rh' ? 'transform:rotate(45deg)' : ''}">${BADGE[t.sp]}</span>`;
      if (t.sp === 'pw') inner += `<span class="badge">${POWER_ICONS[this.eng.L.w || 0]}</span>`;
      if (t.timer) inner += `<span class="badge">${t.timer}</span>`;
    } else if (t.k === 'C') { cls.push('crate', 'hp' + t.hp); inner += `<span class="hp">${t.hp > 1 ? '' : ''}</span>`; }
    else if (t.k === 'V') cls.push('lava');
    else if (t.k === 'R') cls.push('relic');
    el.className = cls.filter(Boolean).join(' ');
    const cracked = el._ice > (t.ice || 0) && !this.quiet ? el._ice : 0;
    el._ice = t.ice || 0;
    el.innerHTML = `<div class="face">${inner}</div>` + (t.ice ? `<div class="ice${t.ice > 1 ? ' l2' : ''}"></div>` : '') + (t.lock ? `<div class="lockov">${VINE}</div>` : '');
    if (cracked) {
      const crack = document.createElement('div');
      crack.className = 'ice ice-crack' + (cracked > 1 ? ' l2' : '');
      el.appendChild(crack);
      setTimeout(() => crack.remove(), 400);
      if (el.isConnected) { const p = this.pt(el._r, el._c); FX.burst(p.x, p.y, '#dff4ff', 10, 0.9); }
      Sound.ice();
    }
    if (this.path.some(([r, c]) => el._r === r && el._c === c)) el.classList.add('sel');
  }
  place(el, r, c) { el.style.transform = `translate(${c * this.cell}px, ${r * this.cell}px)`; }

  // Reconcile DOM with a snapshot. Returns time (ms) until motion settles.
  sync(snap, { spawns = [], instant = false, intro = false, dur = null, fall = false } = {}) {
    this.quiet = instant || intro;
    const seen = new Set();
    const sp = new Map(spawns.map(s => [s.id, s]));
    let maxT = 0;
    for (const t of snap.tiles) {
      seen.add(t.id);
      let el = this.els.get(t.id);
      const fresh = !el;
      if (fresh) {
        el = document.createElement('div');
        this.els.set(t.id, el);
        this.renderTile(el, t);
        const s = sp.get(t.id);
        el.style.setProperty('--dur', '0s');
        if (s && !s.fade) this.place(el, s.from, t.c);
        else {
          this.place(el, t.r, t.c);
          el.classList.add('fadein');
          if (intro) el.style.animationDelay = (t.r * 40 + t.c * 25) + 'ms';
        }
        if (intro) { this.place(el, t.r - this.eng.rows - 1, t.c); }
        this.tilesEl.appendChild(el);
        el._r = s && !s.fade ? s.from : t.r; el._c = t.c;
        if (intro) el._r = t.r - this.eng.rows - 1;
        void el.offsetWidth;
      } else this.renderTile(el, t);
      if (el._r !== t.r || el._c !== t.c) {
        const dist = Math.hypot(el._r - t.r, el._c - t.c);
        let d = instant ? 0 : dur != null ? dur : fall || intro ? 110 + Math.sqrt(dist) * 95 : 260;
        let delay = 0;
        if (intro) delay = (this.eng.rows - t.r) * 30 + t.c * 18;
        el.style.setProperty('--dur', d + 'ms');
        el.style.setProperty('--ease', fall || intro ? 'cubic-bezier(.45,.02,.7,1)' : 'cubic-bezier(.3,.9,.4,1.15)');
        el.style.transitionDelay = delay + 'ms';
        this.place(el, t.r, t.c);
        el._r = t.r; el._c = t.c;
        if ((fall || intro) && d) {
          const e2 = el;
          setTimeout(() => { e2.classList.remove('landed'); void e2.offsetWidth; e2.classList.add('landed'); }, d + delay);
        }
        maxT = Math.max(maxT, d + delay);
      }
    }
    for (const [id, el] of this.els) {
      if (seen.has(id)) continue;
      this.els.delete(id);
      if (!el.classList.contains('dying')) { el.classList.add('dying'); }
      setTimeout(() => el.remove(), 400);
    }
    if (instant) for (const el of this.els.values()) { el.style.setProperty('--dur', '0s'); this.place(el, el._r, el._c); }
    return maxT;
  }

  syncIce(ice, quiet) {
    for (let r = 0; r < ice.length; r++) for (let c = 0; c < ice[r].length; c++) {
      const cell = this.cellEls[r][c];
      let el = cell.querySelector('.ice');
      const n = ice[r][c];
      const prev = el ? +el.dataset.n : 0;
      if (n === prev) continue;
      if (n < prev && !quiet) {
        const crack = document.createElement('div');
        crack.className = 'ice ice-crack' + (prev > 1 ? ' l2' : '');
        cell.appendChild(crack);
        setTimeout(() => crack.remove(), 400);
        const p = this.pt(r, c);
        FX.burst(p.x, p.y, '#dff4ff', 8, 0.8);
        Sound.ice();
      }
      if (!n) { if (el) el.remove(); continue; }
      if (!el) { el = document.createElement('div'); cell.appendChild(el); }
      el.className = 'ice' + (n > 1 ? ' l2' : '');
      el.dataset.n = n;
    }
  }

  // ---------- input ----------
  cellAt(x, y, strict) {
    const b = this.boardEl.getBoundingClientRect();
    const fx = (x - b.left - 8) / this.cell, fy = (y - b.top - 8) / this.cell;
    const c = Math.floor(fx), r = Math.floor(fy);
    if (!this.eng || r < 0 || c < 0 || r >= this.eng.rows || c >= this.eng.cols) return null;
    if (strict) {
      const dx = fx - c - 0.5, dy = fy - r - 0.5;
      if (Math.hypot(dx, dy) > 0.43) return null;
    }
    return [r, c];
  }
  bindInput() {
    const el = this.boardEl;
    el.addEventListener('pointerdown', e => this.down(e));
    addEventListener('pointermove', e => this.move(e));
    addEventListener('pointerup', e => this.up(e));
    addEventListener('pointercancel', e => this.up(e));
  }
  inPath(r, c) { return this.path.findIndex(([a, b]) => a === r && b === c); }
  down(e) {
    if (!this.eng || this.busy) return;
    Sound.unlock();
    const cell = this.cellAt(e.clientX, e.clientY);
    if (!cell) return;
    this.ctrl.activity();
    if (this.targetMode) { this.ctrl.onTarget(cell); return; }
    const [r, c] = cell;
    if (!this.eng.selectable(r, c)) {
      const t = this.eng.grid[r][c];
      if (t) { const el = this.els.get(t.id); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } }
      return;
    }
    this.pressing = true; this.dragged = false; this.pendingSubmit = false; this.pendingClear = false;
    e.preventDefault();
    const idx = this.inPath(r, c);
    if (!this.path.length) this.setPath([[r, c]]);
    else if (idx === this.path.length - 1) { if (this.ctrl.previewValid) this.pendingSubmit = true; else if (this.path.length === 1) this.pendingClear = true; }
    else if (idx >= 0) this.setPath(this.path.slice(0, idx + 1), true);
    else if (this.eng.adjacent(this.path[this.path.length - 1], [r, c])) this.setPath([...this.path, [r, c]]);
    else this.setPath([[r, c]]);
  }
  move(e) {
    if (!this.pressing || this.busy) return;
    const cell = this.cellAt(e.clientX, e.clientY, true);
    if (!cell) return;
    const [r, c] = cell;
    const p = this.path;
    const last = p[p.length - 1];
    if (last && last[0] === r && last[1] === c) return;
    if (p.length >= 2 && p[p.length - 2][0] === r && p[p.length - 2][1] === c) { this.dragged = true; this.setPath(p.slice(0, -1), true); return; }
    if (this.inPath(r, c) >= 0 || !this.eng.selectable(r, c)) return;
    if (last && this.eng.adjacent(last, [r, c])) { this.dragged = true; this.pendingSubmit = false; this.pendingClear = false; this.setPath([...p, [r, c]]); }
  }
  up() {
    if (!this.pressing) return;
    this.pressing = false;
    if (this.dragged) { if (this.path.length >= 2 || this.ctrl.previewValid) this.ctrl.submit(this.path); else this.setPath([]); }
    else if (this.pendingSubmit) this.ctrl.submit(this.path);
    else if (this.pendingClear) { this.pendingClear = false; this.setPath([], true); }
    else this.ctrl.onPath(this.path);
  }
  setPath(p, back = false) {
    const prev = this.path;
    this.path = p;
    const on = new Set(p.map(([r, c]) => this.eng.grid[r][c] && this.eng.grid[r][c].id));
    for (const [id, el] of this.els) el.classList.toggle('sel', on.has(id));
    if (p.length > prev.length) Sound.select(p.length - 1);
    else if (back && p.length < prev.length) Sound.deselect();
    this.drawPath();
    this.ctrl.onPath(p);
  }
  clearPath() { this.setPath([]); }
  // Show the letter each gem stands for in the current word.
  markStand(path, stand) {
    this.tilesEl.querySelectorAll('.stand').forEach(b => b.remove());
    path.forEach(([r, c], i) => {
      const t = this.eng.grid[r][c];
      const el = t && this.els.get(t.id);
      if (!el || !stand[i] || t.ch) return;
      const b = document.createElement('b');
      b.className = 'stand'; b.textContent = stand[i].toUpperCase();
      el.appendChild(b);
    });
  }
  drawPath(color = null) {
    const g = this.cx;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.path.length < 2) return;
    const pts = this.path.map(([r, c]) => this.local(r, c));
    const draw = (w, style, blur) => {
      g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = w; g.strokeStyle = style; g.shadowBlur = blur; g.shadowColor = style;
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke();
    };
    const valid = this.ctrl.previewValid, kind = this.ctrl.previewKind;
    const glow = !valid ? 'rgba(255,255,255,.45)' : kind === 'word' ? 'rgba(255,225,122,.75)' : (TILE_COLORS[this.ctrl.previewCol] || '#7cf58a');
    draw(this.cell * 0.34, glow, 14);
    draw(this.cell * 0.12, color || (valid ? (kind === 'word' ? '#fff6cf' : '#ffffff') : '#ffffff'), 0);
    g.shadowBlur = 0;
    for (const p of pts) { g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x, p.y, this.cell * 0.09, 0, Math.PI * 2); g.fill(); }
  }

  hintShow(path) { this.hintClear(); this.hinted = path.map(([r, c]) => this.eng.grid[r][c].id); this.hinted.forEach(id => { const el = this.els.get(id); if (el) el.classList.add('hintglow'); }); }
  hintClear() { (this.hinted || []).forEach(id => { const el = this.els.get(id); if (el) el.classList.remove('hintglow'); }); this.hinted = null; }

  // ---------- animations ----------
  popTile(id, delay = 0, power = 1) {
    const el = this.els.get(id);
    if (!el) return;
    this.els.delete(id);
    const r = el._r, c = el._c;
    const colorClass = [...el.classList].find(k => /^col\d$/.test(k));
    const color = colorClass ? TILE_COLORS[+colorClass[3]] : el.classList.contains('crate') ? '#a3683b' : el.classList.contains('lava') ? '#ff6a1a' : '#ffe17a';
    setTimeout(() => {
      el.classList.remove('sel', 'hintglow');
      el.classList.add('dying');
      const p = this.pt(r, c);
      FX.burst(p.x, p.y, color, 10, power);
      setTimeout(() => el.remove(), 380);
    }, delay);
  }
  floatText(text, r, c, big = false) {
    const d = document.createElement('div');
    d.className = 'float-score' + (big ? ' big' : '');
    d.textContent = text;
    const p = this.local(r, c);
    d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
    this.boardEl.appendChild(d);
    setTimeout(() => d.remove(), 1150);
  }
  beam(kind, r, c, glow) {
    const d = document.createElement('div');
    d.className = 'beam ' + kind;
    d.style.setProperty('--glow', glow);
    const p = this.local(r, c);
    if (kind === 'h') { d.style.left = '8px'; d.style.right = '8px'; d.style.top = p.y + 'px'; }
    else { d.style.top = '8px'; d.style.bottom = '8px'; d.style.left = p.x + 'px'; }
    this.boardEl.appendChild(d);
    setTimeout(() => d.remove(), 500);
  }
  shock(r, c, radiusCells, glow) {
    const d = document.createElement('div');
    d.className = 'shock';
    const size = (radiusCells * 2 + 1) * this.cell;
    const p = this.local(r, c);
    Object.assign(d.style, { width: size + 'px', height: size + 'px', left: p.x - size / 2 + 'px', top: p.y - size / 2 + 'px' });
    d.style.setProperty('--glow', glow);
    this.boardEl.appendChild(d);
    setTimeout(() => d.remove(), 550);
  }
  zap(r, c, r2, c2, glow, delay = 0) {
    const a = this.local(r, c), b = this.local(r2, c2);
    const d = document.createElement('div');
    d.className = 'zap';
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    Object.assign(d.style, { left: a.x + 'px', top: a.y - 2 + 'px', width: len + 'px', transform: `rotate(${Math.atan2(b.y - a.y, b.x - a.x)}rad)`, animationDelay: delay + 'ms' });
    d.style.setProperty('--glow', glow);
    this.boardEl.appendChild(d);
    setTimeout(() => d.remove(), 500 + delay);
  }
  pulse(id, cls = 'pulse') {
    const el = this.els.get(id);
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    const p = this.pt(el._r, el._c);
    FX.sparkle(p.x, p.y, 10, '#fff');
  }

  async play(steps, fast = false) {
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#fff';
    for (const s of steps) {
      this.ctrl.onStep(s);
      switch (s.t) {
        case 'word': {
          const ids = new Set(s.cleared);
          s.path.forEach((p, i) => { if (ids.has(p.id)) this.popTile(p.id, i * (fast ? 15 : 40)); });
          for (const id of s.unlocked) { const el = this.els.get(id); if (el) { const p = this.pt(el._r, el._c); FX.burst(p.x, p.y, '#5ccf5f', 10); } }
          for (const h of s.hits) {
            if (ids.has(h.id)) this.popTile(h.id, 120);
            else { const el = this.els.get(h.id); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } }
            if (h.kind === 'fog') { const p = this.pt(h.r, h.c); FX.sparkle(p.x, p.y, 6, '#d8ccff'); }
          }
          if (s.hits.some(h => h.kind === 'crate' || h.kind === 'lava')) Sound.thud();
          for (const [r, c] of s.splash || []) { const p = this.pt(r, c); FX.sparkle(p.x, p.y, 8, '#fff6cf'); }
          const last = s.path[s.path.length - 1];
          if (s.kind === 'word') {
            Sound.word(s.word.length);
            if (last && !this.skipFloat) this.floatText(s.word.toUpperCase(), last.r, last.c, s.word.length >= 5);
            this.skipFloat = false;
          } else if (s.kind === 'match') {
            Sound.match(s.path.length);
            if (last && s.path.length >= 5) this.floatText('×' + s.path.length, last.r, last.c, true);
          }
          this.setPath([]);
          await wait(fast ? 120 : 260 + s.path.length * 25);
          this.sync(s.snap);
          break;
        }
        case 'blast': {
          const glow = s.sp === 'pw' ? accent : s.sp === 'prism' ? '#c68bff' : s.sp === 'bomb' ? '#ffb347' : '#ffe17a';
          if (s.sp === 'rh' || s.sp === 'rv') {
            for (let d = s.big ? -1 : 0; d <= (s.big ? 1 : 0); d++) this.beam(s.sp === 'rh' ? 'h' : 'v', s.sp === 'rh' ? s.r + d : s.r, s.sp === 'rh' ? s.c : s.c + d, glow);
            Sound.rocket();
          } else if (s.sp === 'bomb') { this.shock(s.r, s.c, s.big ? 2.5 : 1.6, glow); Sound.bomb(); FX.shake(this.boardEl, 14, 350); }
          else if (s.sp === 'sweep') { this.ctrl.banner('Final Sweep!', 'The last tiles are swept away'); s.cells.forEach(([r, c], i) => this.zap(Math.floor(this.eng.rows / 2), Math.floor(this.eng.cols / 2), r, c, '#fff6cf', i * 40)); Sound.prism(); await wait(500); }
          else if (s.sp === 'hammer') { this.shock(s.r, s.c, 0.8, '#fff'); Sound.thud(); FX.shake(this.boardEl, 8); }
          else if (s.sp === 'prism') { s.cells.forEach(([r, c], i) => this.zap(s.r, s.c, r, c, glow, i * 12)); Sound.prism(); }
          else {
            this.shock(s.r, s.c, 3, glow);
            const rows = new Map(), cols = new Map();
            s.cells.forEach(([r, c]) => { rows.set(r, (rows.get(r) || 0) + 1); cols.set(c, (cols.get(c) || 0) + 1); });
            let lines = 0;
            rows.forEach((n, r) => { if (n >= this.eng.cols - 1) { this.beam('h', r, 0, glow); lines++; } });
            cols.forEach((n, c) => { if (n >= this.eng.rows - 1) { this.beam('v', 0, c, glow); lines++; } });
            if (!lines) s.cells.forEach(([r, c], i) => this.zap(s.r, s.c, r, c, glow, i * 10));
            Sound.power(); FX.shake(this.boardEl, 16, 420);
          }
          const ids = new Set(s.cleared);
          const distOf = id => { const el = this.els.get(id); return el ? Math.hypot(el._r - s.r, el._c - s.c) : 0; };
          for (const id of ids) this.popTile(id, (fast ? 20 : 45) * distOf(id), 1.2);
          for (const h of s.hits) if (!ids.has(h.id)) { const el = this.els.get(h.id); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } }
          await wait(fast ? 180 : 380);
          this.sync(s.snap);
          break;
        }
        case 'special': {
          this.sync(s.snap);
          this.pulse(s.id);
          Sound.special();
          await wait(fast ? 90 : 300);
          break;
        }
        case 'power': {
          this.sync(s.snap);
          this.pulse(s.id);
          Sound.special();
          await wait(450);
          break;
        }
        case 'fall': {
          const t = this.sync(s.snap, { spawns: s.spawns, fall: true });
          if (t) setTimeout(() => Sound.land(), t * 0.8);
          await wait(Math.min(t, 700) + 40);
          break;
        }
        case 'relic': {
          const target = this.ctrl.goalPoint('relic');
          for (const id of s.ids) {
            const el = this.els.get(id);
            if (!el) continue;
            this.els.delete(id);
            const p = this.pt(el._r, el._c);
            FX.sparkle(p.x, p.y, 14, '#e7d6ff');
            if (target) {
              const b = this.boardEl.getBoundingClientRect();
              el.style.setProperty('--dur', '600ms'); el.style.setProperty('--ease', 'cubic-bezier(.5,-0.3,.7,1)');
              el.style.transform = `translate(${target.x - b.left - 8 - this.cell / 2}px, ${target.y - b.top - 8 - this.cell / 2}px) scale(.5)`;
              el.style.zIndex = 9;
            }
            setTimeout(() => el.remove(), 620);
          }
          Sound.relic();
          await wait(450);
          this.sync(s.snap);
          break;
        }
        case 'lava': {
          this.sync(s.snap);
          this.pulse(s.id, 'shake');
          Sound.thud();
          await wait(280);
          break;
        }
        case 'shuffle': {
          Sound.shuffle();
          this.ctrl.banner('Shuffle!', 'No moves left — mixing it up');
          await wait(300);
          for (const el of this.els.values()) el.style.setProperty('--dur', '450ms');
          this.sync(s.snap, { dur: 450 });
          await wait(520);
          break;
        }
        case 'melt': { Sound.special(); this.ctrl.banner('Letters → Gems!', 'The last letters melt into gems'); this.sync(s.snap); await wait(600); break; }
        case 'swap': { Sound.shuffle(); this.sync(s.snap, { dur: 320 }); await wait(360); break; }
        case 'flip': {
          this.boardEl.classList.toggle('flipped', s.gravity === -1);
          this.ctrl.banner(s.gravity === -1 ? 'Gravity Up!' : 'Gravity Down!', 'Tiles now fall ' + (s.gravity === -1 ? 'upward' : 'downward'));
          Sound.prism();
          await wait(650);
          this.sync(s.snap);
          break;
        }
        case 'tick': {
          this.sync(s.snap);
          if (s.snap.tiles.some(t => t.timer && t.timer <= 3)) Sound.tick();
          break;
        }
        case 'boom': {
          const p = this.pt(s.r, s.c);
          FX.burst(p.x, p.y, '#ff3b1f', 40, 2.2);
          this.shock(s.r, s.c, 4, '#ff3b1f');
          Sound.bomb();
          FX.shake(document.getElementById('game'), 24, 600);
          await wait(700);
          break;
        }
        default: if (s.snap) this.sync(s.snap);
      }
    }
  }
}
