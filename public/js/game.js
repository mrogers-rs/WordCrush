// Game screen controller: HUD, word bar, boosters, tutorials, win/lose flow.
import { Engine, SPECIAL_INFO, MATCH_SPECIAL, WORD_SPECIAL } from './engine.js';
import { BoardView } from './board.js';
import { WORLDS, COLOR_NAMES } from './worlds.js';
import { Store, BOOSTERS, EXTRA_MOVES_PRICE } from './store.js';
import { ICONS, POWER_ICONS, GEM_SVG, gemIcon, icon, hydrateIcons } from './icons.js';
import { Sound } from './audio.js';
import { FX } from './fx.js';
import { $, h, openModal, toast, fmt, letterTiles, esc } from './ui.js';
import { display, spelled } from './letters.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const IN_GAME = ['hammer', 'shuffle', 'swap', 'wild'];

export function goalIcon(o) {
  return `<span class="ico">${icon(o.t === 'clear' ? 'clear' : o.t)}</span>`;
}
export function goalText(o) {
  return o.t === 'clear' ? 'Clear every tile' : '';
}
export function starRule(def) {
  const st = def.stars || [0, 2, 5];
  return `★★★ ${st[2]}+ moves left · ★★ ${st[1]}+`;
}

export class Game {
  constructor(app) {
    this.app = app;
    this.board = new BoardView(this);
    this.previewValid = false;
    $('#btnPause').onclick = () => { Sound.click(); this.pause(); };
    $('#wordGo').onclick = () => { if (this.board.path.length) this.submit(this.board.path); };
    $('#wordBar').onclick = e => { if (e.target.closest('#wordGo')) return; if (this.board.path.length >= 3 && !this.board.busy) this.submit(this.board.path); };
    this.boostersEl = $('#boosters');
    this.idleTimer = null;
    addEventListener('keydown', e => {
      if (this.app.screen !== 'game' || !this.eng || document.querySelector('.modal-back')) return;
      const p = this.board.path;
      if (e.key === 'Enter' && p.length) this.submit(p);
      else if (e.key === 'Escape') this.board.clearPath();
      else if (e.key === 'Backspace' && p.length) this.board.setPath(p.slice(0, -1), true);
    });
  }

  // ---------- lifecycle ----------
  async start(n, pre = {}) {
    const def = this.app.levels[n - 1];
    this.n = n; this.def = def; this.world = WORLDS[def.w];
    this.pre = pre;
    this.extraBought = 0;
    this.eng = new Engine(def, { trie: this.app.trie, hintTrie: this.app.hintTrie, themeWords: this.app.themes[def.w] });
    this.app.applyTheme(def.w);
    this.app.show('game');
    await wait(30);
    this.board.busy = true;
    this.board.targetMode = null;
    this.board.setup(this.eng, this.world);
    $('#hudLevel').textContent = 'Level ' + n;
    $('#powerName').textContent = this.world.power.name;
    $('#powerIcon').innerHTML = POWER_ICONS[def.w];
    this.renderGoals(true);
    this.renderBoosters();
    this.updateHUD();
    this.showWord([]);
    this.shownStars = null;
    await wait(700);
    const steps = this.eng.startBoosts(pre);
    if (steps.length) await this.board.play(steps);
    this.updateHUD();
    this.board.busy = false;
    this.activity();
    this.tutorials();
  }

  activity() {
    clearTimeout(this.idleTimer);
    this.board.hintClear();
    if (!this.eng || this.eng.status !== 'play') return;
    this.idleTimer = setTimeout(() => {
      if (this.board.busy || this.board.path.length || this.app.screen !== 'game' || document.querySelector('.modal-back')) return this.activity();
      const hnt = this.eng.hint();
      if (hnt) this.board.hintShow(hnt.path);
    }, this.n <= 3 ? 6000 : 11000);
  }

  // ---------- HUD ----------
  renderGoals(full) {
    const prog = this.eng.objectiveProgress();
    const el = $('#hudGoals');
    if (full) {
      el.innerHTML = prog.map((o, i) => `<div class="goal" data-i="${i}" data-t="${o.t}"${o.t === 'color' ? ` data-c="${o.c}"` : ''}><div class="gi">${goalIcon(o)}</div><b></b></div>`).join('');
    }
    prog.forEach((o, i) => {
      const g = el.querySelector(`[data-i="${i}"]`);
      const left = String(o.left != null ? o.left : Math.max(0, o.need - o.have));
      const b = g.querySelector('b');
      if (b.textContent !== left && !full) { g.classList.remove('bump'); void g.offsetWidth; g.classList.add('bump'); }
      b.textContent = o.done ? '' : left;
      g.classList.toggle('done', o.done);
    });
  }
  goalPoint(t) {
    const g = document.querySelector(`#hudGoals [data-t="${t}"]`);
    if (!g) return null;
    const r = g.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 3 };
  }
  updateHUD() {
    const e = this.eng;
    $('#hudMoves').textContent = Math.max(0, e.moves);
    $('#hudMoves').parentElement.classList.toggle('low', e.moves <= 5 && e.status === 'play');
    this.renderStars(e.status === 'play' ? e.starsFor(Math.max(0, e.moves)) : e.starsFor());
    const pct = Math.min(100, (e.meter / e.meterCap) * 100);
    $('#powerFill').style.width = pct + '%';
    $('#powerPct').textContent = Math.floor(pct) + '%';
    const st2 = $('#streak');
    if (e.streak >= 2) { st2.classList.remove('hidden'); st2.textContent = 'Streak ×' + e.streak; }
    else st2.classList.add('hidden');
    this.renderGoals(false);
  }
  // Stars you'd get if you finished right now (by moves left)
  renderStars(n) {
    const box = $('#hudStars');
    box.querySelectorAll('span').forEach((sp, i) => {
      if (!sp.innerHTML) sp.innerHTML = ICONS.star();
      const on = i < n;
      if (!on && !sp.classList.contains('off') && this.shownStars != null) { sp.classList.remove('lose'); void sp.offsetWidth; sp.classList.add('lose'); }
      sp.classList.toggle('off', !on);
    });
    this.shownStars = n;
    const st = this.def.stars || [0, 2, 5];
    const next = n >= 3 ? `keep ${st[2]}+ moves` : n === 2 ? `keep ${st[1]}+ moves` : 'finish to win';
    $('#hudRule').textContent = next;
  }

  renderBoosters() {
    const s = Store.s;
    this.boostersEl.innerHTML = IN_GAME.map(b => {
      const info = BOOSTERS[b];
      const locked = this.n < info.unlock && s.unlocked <= info.unlock;
      const cnt = s.boosters[b] || 0;
      return `<button class="booster${locked ? ' locked' : ''}" data-b="${b}" title="${info.name}"><span class="ico">${icon(b === 'wild' ? 'wild' : b)}</span>${locked ? '' : `<span class="cnt${cnt ? '' : ' buy'}">${cnt || '+'}</span>`}</button>`;
    }).join('');
    this.boostersEl.querySelectorAll('.booster').forEach(btn => btn.onclick = () => this.boosterTap(btn.dataset.b));
  }

  // ---------- word bar ----------
  onPath(path) {
    this.activity();
    this.showWord(path);
  }
  // Split a resolved word into the letters each tile of the path stands for.
  standFor(path, word) {
    const out = [];
    let pos = 0;
    for (const [r, c] of path) { const t = this.eng.grid[r][c]; const len = !t.ch || t.ch === '*' ? 1 : spelled(t.ch).length; out.push(word.substr(pos, len)); pos += len; }
    return out;
  }
  // Big centre-screen celebration for a word that used gems as letters.
  celebrate(tiles) {
    const gems = tiles.filter(x => x.wild).length;
    const size = Math.max(30, Math.min(58, Math.floor((Math.min(innerWidth, 560) - 40) / tiles.length) - 6));
    const d = h(`<div class="celebrate"><div class="cw">${tiles.map((x, i) => `<span class="lt ${x.wild ? 'wildch' : 'letter-chip col' + x.col}" style="width:${size}px;height:${size + 4}px;font-size:${Math.round(size * 0.58)}px;animation-delay:${i * 70}ms">${esc(x.ch.toUpperCase())}</span>`).join('')}</div><div class="cs">${gems} gem${gems > 1 ? 's' : ''} as letters!</div></div>`);
    $('#game').appendChild(d);
    const r = d.getBoundingClientRect();
    FX.confetti(60 + gems * 25);
    FX.sparkle(r.left + r.width / 2, r.top + r.height / 2, 24, '#ffe17a');
    Sound.praise();
    setTimeout(() => d.remove(), 2000);
  }
  showWord(path) {
    const bar = $('#wordBar'), letters = $('#wordLetters'), meta = $('#wordMeta'), go = $('#wordGo');
    bar.classList.remove('valid', 'theme', 'invalid', 'match', 'word');
    this.previewValid = false; this.previewKind = null; this.previewCol = null;
    if (!path.length) {
      this.lastLen = 0;
      letters.innerHTML = '<span class="word-hint">' + (this.eng && this.eng.status === 'play' ? 'Match 3+ gems or spell a word (gems = any letter)' : '') + '</span>';
      meta.innerHTML = ''; go.classList.add('hidden');
      this.board.markStand([], []);
      return;
    }
    const pv = this.eng.preview(path);
    const grew = path.length > (this.lastLen || 0);
    this.lastLen = path.length;
    const maxW = letters.parentElement.clientWidth - 150;
    const each = Math.max(16, Math.min(30, Math.floor(maxW / path.length) - 3));
    // for a valid word, work out which letter each gem (wildcard) stands for
    const stand = pv.valid && pv.type === 'word' ? this.standFor(path, pv.word) : [];
    letters.innerHTML = path.map(([r, c], i) => {
      const t = this.eng.grid[r][c];
      const nw = grew && i === path.length - 1 ? ' new' : '';
      const sz = `width:${each}px;height:${each + 2}px;font-size:${Math.round(each * 0.6)}px`;
      if (!t.ch) return `<span class="gemi lt-gem${nw}" style="width:${each}px;height:${each}px">${GEM_SVG[t.col]}${stand[i] ? `<b class="gem-letter" style="font-size:${Math.round(each * 0.55)}px">${stand[i].toUpperCase()}</b>` : ''}</span>`;
      return `<span class="lt ${t.ch === '*' ? 'wild' : 'letter-chip col' + t.col}${nw}" style="${sz}">${display(t.ch)}</span>`;
    }).join('');
    this.board.markStand(path, stand);
    if (pv.valid) {
      this.previewValid = true; this.previewKind = pv.type; this.previewCol = pv.col;
      let m = '';
      if (pv.type === 'word') {
        bar.classList.add(pv.theme ? 'theme' : 'word');
        if (pv.theme) m += ' <span class="tag">THEME</span>';
      } else if (pv.type === 'fire') {
        bar.classList.add('word');
        m += '<span class="free">TAP AGAIN TO FIRE</span>';
      } else {
        bar.classList.add('match');
        bar.style.setProperty('--mc', ['#ff4f74', '#ffb52e', '#2fd07a', '#3d8dff', '#a86bff'][pv.col] || '#fff');
        m += `×${path.length}`;
      }
      if (pv.make) m += ` <span class="ico">${icon(pv.make === 'rh' || pv.make === 'rv' ? 'rocket' : pv.make)}</span>`;
      meta.innerHTML = m;
    } else meta.innerHTML = '';
    go.classList.toggle('hidden', !(pv.valid && !this.board.pressing));
    this.board.drawPath();
  }

  // ---------- moves ----------
  async submit(path) {
    if (this.board.busy || this.eng.status !== 'play') return;
    const pv = this.eng.preview(path);
    if (!pv.valid) {
      if (path.length >= 2) { Sound.invalid(); const bar = $('#wordBar'); bar.classList.remove('invalid'); void bar.offsetWidth; bar.classList.add('invalid'); }
      this.board.clearPath();
      setTimeout(() => $('#wordBar').classList.remove('invalid'), 400);
      return;
    }
    this.board.busy = true;
    this.hideTip();
    clearTimeout(this.idleTimer);
    const celeb = pv.type === 'word' && path.some(([r, c]) => this.eng.isWildLetter(this.eng.grid[r][c]))
      ? this.standFor(path, pv.word).map((ch, i) => { const t = this.eng.grid[path[i][0]][path[i][1]]; return { ch, wild: this.eng.isWildLetter(t), col: t.col }; }) : null;
    const res = this.eng.play(path);
    $('#wordGo').classList.add('hidden');
    $('#hudMoves').textContent = Math.max(0, this.eng.moves);
    this.board.skipFloat = !!celeb;
    if (celeb) this.celebrate(celeb); else this.praise(res, pv);
    if (res.type === 'word') Store.s.stats.words++;
    await this.board.play(res.steps);
    this.updateHUD();
    this.showWord([]);
    await this.afterAction(res.steps);
  }

  async afterAction(steps = []) {
    const made = steps.find(s => s.t === 'special' && !s.frenzy && s.sp !== 'wild');
    if (made) this.coachSpecial(made.sp);
    if (steps.some(s => s.t === 'power')) { this.banner(this.world.power.name + '!', 'World Power ready — tap it twice to fire'); this.coachOnce('power', () => this.coach('World Power', `Your power meter filled up and a <b>${this.world.power.name}</b> tile appeared! ${this.world.power.desc} Tap it twice (or include it in a move) to unleash it.`, `<div class="demo"><div class="tile gem sp-pw" style="--accent:${this.world.accent}"><div class="face"><span class="badge">${POWER_ICONS[this.def.w]}</span></div></div></div>`)); }
    if (this.eng.status === 'play' && this.eng.colourCounts().some(k => k > 0 && k < 3)) this.coachOnce('lastTiles', () => this.coach('Last Tiles', 'When only <b>1 or 2</b> gems of a colour are left, you can clear them on their own — just tap (or drag) them and press ✓.', `<span class="gemi" style="width:64px;height:64px">${GEM_SVG[0]}</span>`));
    if (this.eng.status === 'won') { await this.winSequence(); return; }
    if (this.eng.status === 'lost') { await wait(400); this.showLose(); return; }
    this.board.busy = false;
    this.activity();
  }

  onStep(s) {
    if (s.moves != null) $('#hudMoves').textContent = s.moves;
    if (s.t === 'word' && !s.frenzy) this.renderGoals(false);
  }

  praise(res, pv) {
    let txt = null, sub = '';
    if (pv.type === 'word') {
      const n = res.word.length;
      if (pv.theme) { txt = 'Theme Word!'; sub = this.world.name; }
      else if (n >= 7) txt = 'Spectacular!';
      else if (n === 6) txt = 'Brilliant!';
      else if (n === 5) txt = 'Sweet!';
      else if (n === 4) txt = 'Nice Word!';
      if (txt && !sub) sub = res.word.toUpperCase();
    } else if (pv.type === 'match') {
      const n = res.steps[0] ? res.steps[0].path.length : 0;
      if (n >= 9) txt = 'Divine!'; else if (n >= 7) txt = 'Delicious!'; else if (n >= 5) txt = 'Tasty!';
    }
    if (txt) setTimeout(() => { this.banner(txt, sub); Sound.praise(); }, 250);
  }
  banner(text, sub = '') {
    const layer = $('#bannerLayer');
    const d = h(`<div class="praise" style="--pc:${this.world.accent}">${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}</div>`);
    layer.innerHTML = '';
    layer.appendChild(d);
    setTimeout(() => d.remove(), 1300);
  }

  // ---------- boosters ----------
  boosterTap(b) {
    if (this.board.busy || this.eng.status !== 'play') return;
    Sound.click();
    const info = BOOSTERS[b];
    if (this.n < info.unlock && Store.s.unlocked <= info.unlock) { toast(`${info.name} unlocks at level ${info.unlock}`, 'lock'); return; }
    if (this.board.targetMode === b) { this.disarm(); return; }
    if (!Store.s.boosters[b]) { this.buyBooster(b); return; }
    this.board.clearPath();
    if (b === 'shuffle') { this.useBooster(b, () => this.eng.boosterShuffle()); return; }
    this.board.targetMode = b;
    this.swapFirst = null;
    this.boostersEl.querySelectorAll('.booster').forEach(x => x.classList.toggle('armed', x.dataset.b === b));
    const txt = { hammer: 'Tap any tile or blocker to smash it', swap: 'Tap two tiles to swap them', wild: 'Tap a tile to turn it into a Wild Star (any colour, any letter)' }[b];
    this.showHelp(txt);
  }
  showHelp(txt) {
    this.hideHelp();
    this.helpEl = h(`<div class="booster-help">${txt}</div>`);
    $('#game').appendChild(this.helpEl);
  }
  hideHelp() { if (this.helpEl) { this.helpEl.remove(); this.helpEl = null; } }
  disarm() {
    this.board.targetMode = null; this.swapFirst = null;
    this.boostersEl.querySelectorAll('.booster').forEach(x => x.classList.remove('armed'));
    this.hideHelp();
    this.board.hintClear();
  }
  onTarget([r, c]) {
    const b = this.board.targetMode;
    if (b === 'hammer') {
      if (!this.eng.grid[r][c] && !this.eng.ice[r][c]) return;
      this.useBooster(b, () => this.eng.boosterHammer(r, c));
    } else if (b === 'wild') {
      if (!this.eng.selectable(r, c)) return;
      this.useBooster(b, () => this.eng.boosterWild(r, c));
    } else if (b === 'swap') {
      if (!this.eng.selectable(r, c)) return;
      if (!this.swapFirst) { this.swapFirst = [r, c]; this.board.hintShow([[r, c]]); Sound.select(0); return; }
      const a = this.swapFirst;
      if (a[0] === r && a[1] === c) { this.swapFirst = null; this.board.hintClear(); return; }
      this.useBooster(b, () => this.eng.boosterSwap(a, [r, c]));
    }
  }
  async useBooster(b, fn) {
    const steps = fn();
    this.disarm();
    if (!steps) return;
    Store.use(b);
    this.renderBoosters();
    this.board.busy = true;
    await this.board.play(steps);
    this.updateHUD();
    await this.afterAction(steps);
  }
  buyBooster(b, after) {
    const info = BOOSTERS[b];
    const m = openModal(`<h2>${info.name}</h2><div class="coach-art"><span class="ico" style="width:80px;height:80px">${icon(b)}</span></div><p>${info.desc}</p>
      <div class="row"><button class="btn btn-gold" data-buy><span class="ico ico-coin"></span>${info.price} · Buy 3</button></div><p style="font-size:13px">You have ${fmt(Store.s.coins)} coins</p>`);
    m.el.querySelector('[data-buy]').onclick = () => {
      if (!Store.spend(info.price)) { toast('Not enough coins', 'coin'); return; }
      Store.grant({ [b]: 3 }); Sound.coin(); m.close(); this.renderBoosters(); this.app.refreshTop();
      if (after) after();
    };
  }

  // ---------- end of level ----------
  async winSequence() {
    clearTimeout(this.idleTimer);
    await wait(300);
    Sound.win();
    this.banner('Board Cleared!', this.eng.movesLeftAtWin ? `${this.eng.movesLeftAtWin} moves to spare` : '');
    FX.confetti(90);
    await wait(1500);
    this.showWin();
  }
  showWin() {
    const e = this.eng, n = this.n;
    const stars = e.starsFor();
    const left = e.movesLeftAtWin;
    const prevStars = Store.s.stars[n] || 0;
    const firstClear = !Store.s.best[n];
    const newBest = Store.recordResult(n, e.points(), stars, true);
    if (e.stats.best.length > (Store.s.stats.bestWord || '').length) Store.s.stats.bestWord = e.stats.best;
    const coins = 10 + stars * 10 + (firstClear ? 20 : 0) + (stars === 3 && prevStars < 3 ? 30 : 0);
    Store.addCoins(coins);
    const rewards = [{ coins }];
    if (firstClear && n % 5 === 0) { const b = ['hammer', 'shuffle', 'swap', 'rocket', 'bomb', 'wild'][(n / 5) % 6]; Store.grant({ [b]: 1 }); rewards.push({ [b]: 1 }); }
    if (firstClear && n % 30 === 0) { Store.grant({ coins: 500, wild: 2, bomb: 2 }); rewards.push({ coins: 500 }, { wild: 2 }, { bomb: 2 }); }
    this.app.lb.queue(n, Store.s.best[n], Store.s.stars[n]);
    const best = e.stats.best;
    const m = openModal(`
      <div class="ribbon" style="--rb1:${this.world.bg[1]};--rb2:${this.world.accent}"><small>Level ${n}</small>${['', 'Well Done!', 'Great Job!', 'Superb!'][stars]}</div>
      <div class="big-stars">${[0, 1, 2].map(i => `<div class="bs"><div class="off">${ICONS.star()}</div><div class="on">${ICONS.star()}</div></div>`).join('')}</div>
      <div class="result-sub">Moves left${newBest && !firstClear ? ' · New Best!' : ''}</div>
      <div class="result-score" id="resScore">0</div>
      <div class="result-sub" style="font-size:12px">${starRule(this.def)}</div>
      ${best ? `<div style="margin-top:12px"><div class="result-sub">Best word</div><div class="best-word">${letterTiles(best)}</div></div>` : ''}
      <div class="rewards">${rewards.map(r => Object.entries(r).map(([k, v]) => `<div class="reward"><span class="ico">${icon(k === 'coins' ? 'coin' : k)}</span>+${v}</div>`).join('')).join('')}</div>
      <p id="rankLine" style="font-size:13px;min-height:20px"></p>
      <div class="row"><button class="btn btn-ghost btn-sm" style="color:#6b5a82;box-shadow:inset 0 0 0 2px #e2d3f5" data-replay>Replay</button><button class="btn btn-primary" data-next>Next Level</button></div>
      <button class="end-quit" data-quit>Quit to Home</button>`, { closable: false, cls: 'win' });
    FX.confetti(160);
    const sc = m.el.querySelector('#resScore');
    const t0 = performance.now();
    const tick = now => { const k = Math.min(1, (now - t0) / 1200); sc.textContent = Math.round(left * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    m.el.querySelectorAll('.bs').forEach((b, i) => { if (i < stars) setTimeout(() => { b.classList.add('lit'); Sound.star(i); const r = b.getBoundingClientRect(); FX.sparkle(r.left + r.width / 2, r.top + r.height / 2, 14, '#ffe17a'); }, 500 + i * 450); });
    setTimeout(() => Sound.coin(), 1900);
    m.el.querySelector('[data-next]').onclick = () => { Sound.click(); m.close(); this.app.afterWin(n); };
    m.el.querySelector('[data-quit]').onclick = () => { Sound.click(); m.close(); this.quitHome(); };
    m.el.querySelector('[data-replay]').onclick = () => { Sound.click(); m.close(); this.app.openLevel(n); };
    this.app.lb.flush().then(() => this.app.lb.levelRank(n)).then(r => {
      const line = m.el.querySelector('#rankLine');
      if (r && r.rank && line) line.innerHTML = `🌍 You're <b>#${fmt(r.rank)}</b> of ${fmt(r.total)} players on this level`;
    }).catch(() => {});
  }

  showLose() {
    const e = this.eng;
    Sound.lose();
    const timer = e.loseReason === 'timer';
    const price = EXTRA_MOVES_PRICE * (1 + this.extraBought);
    const prog = e.objectiveProgress();
    const m = openModal(`
      <div class="ribbon" style="--rb1:#9a8ab8;--rb2:#5d4a80"><small>Level ${this.n}</small>${timer ? 'Kaboom!' : 'Out of Moves!'}</div>
      <p>${timer ? 'A Time Bomb went off! Clear it in a match or a word before it hits zero.' : 'So close! Tiles still on the board:'}</p>
      <div class="goal-cards">${prog.map(o => `<div class="goal-card"><div class="gi">${goalIcon(o)}</div><b>${o.left} left</b><small>${goalText(o)}</small></div>`).join('')}</div>
      <div class="row" style="flex-direction:column"><button class="btn btn-gold" data-more><span class="ico ico-coin"></span>${fmt(price)} · ${timer ? 'Reset bombs +5 moves' : '+5 Moves'}</button>
      <div style="display:flex;gap:10px"><button class="btn btn-ghost btn-sm" style="flex:1;color:#6b5a82;box-shadow:inset 0 0 0 2px #e2d3f5" data-map>Map</button><button class="btn btn-primary btn-sm" style="flex:1" data-retry>Retry</button></div></div>
      <p style="font-size:13px">You have ${fmt(Store.s.coins)} coins</p>
      <button class="end-quit" data-quit>Quit to Home</button>`, { closable: false, cls: 'lose' });
    Store.recordResult(this.n, 0, 0, false);
    m.el.querySelector('[data-more]').onclick = async () => {
      if (!Store.spend(price)) { toast('Not enough coins', 'coin'); return; }
      Sound.coin(); this.extraBought++; m.close(); this.app.refreshTop();
      const steps = e.addMoves(5);
      await this.board.play(steps);
      this.updateHUD();
      this.board.busy = false;
      this.activity();
    };
    m.el.querySelector('[data-retry]').onclick = () => { Sound.click(); m.close(); this.app.openLevel(this.n); };
    m.el.querySelector('[data-map]').onclick = () => { Sound.click(); m.close(); this.app.showMap(); };
    m.el.querySelector('[data-quit]').onclick = () => { Sound.click(); m.close(); this.quitHome(); };
  }

  quitHome() { clearTimeout(this.idleTimer); this.app.showHome(); }

  pause() {
    if (!this.eng) return;
    const s = Store.s.settings;
    const m = openModal(`<h2>Paused</h2><p>Level ${this.n} · ${esc(this.world.name)}</p>
      <div class="goal-cards">${this.eng.objectiveProgress().map(o => `<div class="goal-card"><div class="gi">${goalIcon(o)}</div><small>${goalText(o)}</small></div>`).join('')}</div>
      <div class="toggle-row"><span>Sound effects</span><button class="switch ${s.sfx ? 'on' : ''}" data-k="sfx"></button></div>
      <div class="toggle-row"><span>Music</span><button class="switch ${s.music ? 'on' : ''}" data-k="music"></button></div>
      <div class="row"><button class="btn btn-ghost btn-sm" style="color:#6b5a82;box-shadow:inset 0 0 0 2px #e2d3f5" data-quit>Quit</button><button class="btn btn-blue btn-sm" data-restart>Restart</button><button class="btn btn-primary btn-sm" data-close>Resume</button></div>`);
    m.el.querySelectorAll('.switch').forEach(sw => sw.onclick = () => { const k = sw.dataset.k; s[k] = !s[k]; sw.classList.toggle('on', s[k]); Store.save(); this.app.applySettings(); });
    m.el.querySelector('[data-quit]').onclick = () => { m.close(); clearTimeout(this.idleTimer); this.app.showMap(); };
    m.el.querySelector('[data-restart]').onclick = () => { m.close(); this.app.openLevel(this.n); };
  }

  // ---------- tutorials ----------
  coachOnce(key, fn) { if (Store.s.seen[key]) return; Store.s.seen[key] = 1; Store.save(); fn(); }
  coach(title, text, art = '') {
    (this.coachQ = this.coachQ || []).push([title, text, art]);
    if (!this.coachOpen) this.nextCoach();
  }
  nextCoach() {
    const item = this.coachQ.shift();
    if (!item) { this.coachOpen = false; return; }
    this.coachOpen = true;
    const [title, text, art] = item;
    openModal(`<h2>${title}</h2>${art ? `<div class="coach-art">${art}</div>` : ''}<p>${text}</p><div class="row"><button class="btn btn-primary" data-close>Got it!</button></div>`, { closable: false, onClose: () => setTimeout(() => this.nextCoach(), 250) });
  }
  coachSpecial(sp) {
    const key = 'sp_' + (sp === 'rv' ? 'rh' : sp);
    const demo = `<div class="demo"><div class="tile gem col3 sp-${sp}"><div class="face"><div class="fx"></div><span class="gm">${GEM_SVG[3]}</span>${sp === 'rh' || sp === 'rv' ? `<span class="badge">${ICONS.rocket()}</span>` : sp === 'bomb' ? `<span class="badge">${ICONS.bomb()}</span>` : ''}</div></div></div>`;
    const text = {
      rh: `You built a <b>Rocket</b>! Match <b>${MATCH_SPECIAL.rocket}</b> gems or spell a <b>${WORD_SPECIAL.rocket}-letter word</b> to make one. Tap it twice (or include it in a move) to clear a whole row or column.`,
      bomb: `A <b>Bomb</b>! Match <b>${MATCH_SPECIAL.bomb}</b> gems or spell a <b>${WORD_SPECIAL.bomb}-letter word</b>. Tap it twice to blast everything around it.`,
      prism: `Incredible — a <b>Prism</b>! Match <b>${MATCH_SPECIAL.prism}</b> gems or spell <b>${WORD_SPECIAL.prism}+ letters</b>. Tap it twice to clear every tile of its colour.`,
    }[sp === 'rv' ? 'rh' : sp];
    if (text) this.coachOnce(key, () => setTimeout(() => this.coach(SPECIAL_INFO[sp].name + '!', text + ' <br><small>Tip: specials also join any match of their colour.</small>', demo), 300));
  }
  tip(text, pos = 'bottom') {
    this.hideTip();
    this.tipEl = h(`<div class="tut-tip" style="${pos === 'bottom' ? 'bottom:calc(var(--safe-bot) + 160px)' : 'top:calc(var(--safe-top) + 140px)'}">${text}</div>`);
    $('#game').appendChild(this.tipEl);
  }
  hideTip() { if (this.tipEl) { this.tipEl.remove(); this.tipEl = null; } if (this.handEl) { this.handEl.remove(); this.handEl = null; clearInterval(this.handLoop); } }
  showHand(path) {
    this.handEl = h(`<div class="hand">${ICONS.hand()}</div>`);
    document.getElementById('app').appendChild(this.handEl);
    const run = async () => {
      if (!this.handEl) return;
      const p0 = this.board.pt(...path[0]);
      this.handEl.style.transition = 'none';
      this.handEl.style.transform = `translate(${p0.x - 14}px, ${p0.y - 6}px)`;
      this.handEl.style.opacity = 1;
      for (let i = 1; i < path.length; i++) {
        await wait(i === 1 ? 500 : 420);
        if (!this.handEl) return;
        const p = this.board.pt(...path[i]);
        this.handEl.style.transition = '';
        this.handEl.style.transform = `translate(${p.x - 14}px, ${p.y - 6}px)`;
      }
      await wait(500);
      if (this.handEl) this.handEl.style.opacity = 0;
    };
    run();
    this.handLoop = setInterval(run, 600 + path.length * 420 + 800);
  }
  tutorials() {
    const n = this.n, s = Store.s.seen;
    if (n === 1 && !s.t1) {
      s.t1 = 1; Store.save();
      const m = this.eng.findMatches({ limit: 30, maxLen: 4 }).sort((a, b) => a.path.length - b.path.length)[0];
      this.tip('<b>Clear the whole board!</b> Drag through <b>3 or more</b> touching gems of the same colour. Diagonals count!');
      if (m) this.showHand(m.path.slice(0, Math.max(3, Math.min(4, m.path.length))));
      return;
    }
    if (n === 2 && !s.t2) {
      s.t2 = 1; Store.save();
      const w = this.eng.findWords({ trie: this.app.hintTrie, minLen: 3, maxLen: 4, limit: 200 })[0];
      this.tip('<b>Letter blocks</b> are cleared by spelling words. <b>Gems can stand in for any letters</b> — a word just needs at least one real letter!');
      if (w) this.showHand(w.path);
      return;
    }
    if (n === 3 && !s.t3) { s.t3 = 1; Store.save(); this.tip(`Big moves build specials: match <b>${MATCH_SPECIAL.rocket}</b> or spell <b>${WORD_SPECIAL.rocket}</b> letters for a Rocket. <b>Tap a special twice</b> to fire it!`); setTimeout(() => this.hideTip(), 9000); return; }
    const lay = (this.def.layout || []).join('');
    const intro = [
      ['ice', lay.match(/[iI]/), 'Frozen Tiles', 'Frozen tiles can\'t be selected. Clear tiles right next to them to thaw them — words thaw everything around them! Thick ice needs two hits.', 'ice'],
      ['crate', lay.match(/[123]/), 'Crates', 'Crates must be cleared too. Clear tiles right next to a crate to break it — words hit all 8 sides, or blast it with a special.', 'crate'],
      ['relic', lay.includes('r'), 'Pearls', 'Pearls can\'t be matched. Clear the tiles below them and they drop off the bottom of the board.', 'relic'],
      ['timer', lay.includes('t'), 'Time Bombs', 'Each Time Bomb counts down every move. Clear it in a match or word before it reaches zero!', 'timer'],
      ['fog', lay.match(/[fg]/), 'Fog', 'Fog hides a tile. Clear a tile next to it to reveal what is underneath.', 'fog'],
      ['lock', lay.match(/[lk]/), 'Vines', 'Vines hold a tile in place so it won\'t fall. Use it in a move — or splash it with a word — to cut it free.', 'vine'],
      ['flip', this.def.flip, 'Gravity Flip', `Every ${this.def.flip} moves, gravity reverses and tiles fall the other way!`, 'prism'],
    ].find(([k, cond]) => cond && !s['m_' + k]);
    if (intro) {
      const [k, , title, text, ico] = intro;
      s['m_' + k] = 1; Store.save();
      setTimeout(() => this.coach(title, text, ico ? `<span class="ico" style="width:72px;height:72px">${icon(ico)}</span>` : `<span class="gemi" style="width:64px;height:64px">${GEM_SVG[3]}</span>`), 400);
    }
  }
}
export { hydrateIcons };
