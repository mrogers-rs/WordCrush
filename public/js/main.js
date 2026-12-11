// App shell: boot/loading, screens, map, level start, shop, daily gift, chests, settings.
import { Trie } from './trie.js';
import { WORLDS, TOTAL_LEVELS } from './worlds.js';
import { Store, BOOSTERS, DAILY, CHEST_STARS } from './store.js';
import { hydrateIcons, icon, POWER_ICONS } from './icons.js';
import { Sound } from './audio.js';
import { FX } from './fx.js';
import { MapView, decoSVG } from './map.js';
import { openHowTo } from './howto.js';
import { Game, goalIcon, goalText, starRule } from './game.js';
import { LB } from './leaderboard.js';
import { $, openModal, toast, fmt, esc, confirmBox, closeAll } from './ui.js';

const PRE = ['rocket', 'bomb', 'headstart'];

// Small cards for the twists on a level's board (shown on the level-start screen).
function twistCards(def) {
  const lay = def.layout.join('');
  const cnt = re => (lay.match(re) || []).length;
  const items = [
    ['ice', cnt(/[iI]/g), 'frozen tiles'], ['crate', cnt(/[123]/g), 'crates'], ['relic', cnt(/r/g), 'pearls'],
    ['timer', cnt(/t/g), 'time bombs'], ['fog', cnt(/[fg]/g), 'in fog'], ['vine', cnt(/[lk]/g), 'vines'],
  ].filter(x => x[1]);
  if (def.flip) items.push(['prism', def.flip, 'gravity flip every']);
  return items.map(([ic, n, txt]) => `<div class="goal-card"><div class="gi"><span class="ico">${icon(ic)}</span></div><b>${n}</b><small>${txt}</small></div>`).join('');
}

const app = {
  screen: 'splash',
  levels: [], themes: [], trie: null, hintTrie: null,
  lb: LB,

  async boot() {
    Store.load();
    LB.ensureName();
    // Players from before onboarding existed skip it.
    if (!Store.s.onboarded && (Store.s.unlocked > 1 || Object.keys(Store.s.stars).length)) { Store.s.onboarded = 1; Store.save(); }
    this.applySettings();
    hydrateIcons();
    this.logo();
    this.applyTheme(0);
    const bar = $('.splash-loader .bar i'), txt = $('#loadText');
    try {
      const fetchText = async (url, w0, w1) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(url);
        const len = +res.headers.get('content-length') || 0;
        if (!res.body || !len) { const t = await res.text(); bar.style.width = w1 + '%'; return t; }
        const reader = res.body.getReader(); const chunks = []; let got = 0;
        for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; bar.style.width = (w0 + (w1 - w0) * Math.min(1, got / len)) + '%'; }
        return new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
      };
      const [words, common, levels] = await Promise.all([
        fetchText('data/words.txt', 5, 70),
        fetchText('data/common.txt', 0, 5),
        fetch('data/levels.json').then(r => r.json()),
      ]);
      txt.textContent = 'Building the board…';
      await new Promise(r => setTimeout(r, 30));
      const list = words.split('\n');
      this.trie = new Trie(list);
      bar.style.width = '90%';
      await new Promise(r => setTimeout(r, 10));
      this.hintTrie = new Trie(common.split('\n'));
      const set = new Set(list);
      this.themes = WORLDS.map(w => new Set(w.words.split(' ').filter(x => set.has(x))));
      this.levels = levels;
      bar.style.width = '100%';
    } catch (e) {
      txt.textContent = 'Could not load the game. Check your connection and refresh.';
      return;
    }
    this.map = new MapView(this);
    this.game = new Game(this);
    this.bindTop();
    $('.splash-loader').classList.add('hidden');
    const play = $('#btnPlay');
    play.classList.remove('hidden');
    const help = $('#btnHelpSplash'); help.classList.remove('hidden'); help.onclick = () => { Sound.unlock(); openHowTo(); };
    const scores = $('#btnScoresSplash'); scores.classList.remove('hidden'); scores.onclick = () => { Sound.unlock(); Sound.click(); LB.open(this); };
    const reset = $('#btnReset'); reset.classList.remove('hidden'); reset.onclick = () => { Sound.unlock(); Sound.click(); this.startOver(); };
    play.onclick = () => { Sound.unlock(); Sound.click(); Sound.startMusic(); if (!Store.s.onboarded) { this.onboard(); return; } this.showMap(); setTimeout(() => this.maybeDaily(), 600); LB.flush(); };
  },

  // First run: ask for a name, show the tips carousel, then open level 1.
  onboard() {
    LB.rename(() => {
      openHowTo({ first: true, onClose: () => {
        Store.s.onboarded = 1; Store.save();
        this.showMap();
        setTimeout(() => this.openLevel(1), 500);
      } });
    }, true);
  },

  startOver() {
    const WORD = 'superwordcrush';
    const m = openModal(`<h2>Start Over?</h2>
      <p>This erases <b>all your progress</b>: unlocked levels, stars, coins and boosters. It cannot be undone.</p>
      <p>Type <b>${WORD}</b> to confirm.</p>
      <input class="reset-input" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${WORD}" maxlength="30">
      <div class="row"><button class="btn btn-ghost btn-sm" style="color:#6b5a82;box-shadow:inset 0 0 0 2px #e2d3f5" data-no>Cancel</button><button class="btn btn-danger btn-sm" data-yes disabled>Proceed</button></div>`, { cls: 'reset-modal' });
    const input = m.el.querySelector('.reset-input'), yes = m.el.querySelector('[data-yes]');
    const ok = () => input.value.trim().toLowerCase().replace(/\s+/g, '') === WORD;
    input.oninput = () => { yes.disabled = !ok(); input.classList.toggle('good', ok()); };
    input.onkeydown = e => { if (e.key === 'Enter' && ok()) yes.click(); };
    m.el.querySelector('[data-no]').onclick = () => m.close();
    yes.onclick = () => { if (!ok()) return; Store.reset(); m.close(); toast('Progress reset. Fresh start!'); setTimeout(() => location.reload(), 700); };
    setTimeout(() => input.focus(), 250);
  },

  logo() {
    const word = ['WORD', 'CRUSH'];
    let html = '<span class="logo-super">Super</span><span class="break"></span>', i = 0;
    word.forEach((w, wi) => { [...w].forEach(ch => { html += `<span class="lt col${i % 5}" style="animation-delay:${i * 70}ms">${ch}</span>`; i++; }); if (!wi) html += '<span class="break"></span>'; });
    $('.logo-tiles').innerHTML = html;
  },

  show(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === name));
    this.screen = name;
    Sound.music(name === 'game' ? 'game' : 'home');
  },

  showHome() { this.applyTheme(0); this.show('splash'); },

  applyTheme(w, soft = false) {
    const W = WORLDS[w];
    const r = document.documentElement.style;
    r.setProperty('--bg1', W.bg[0]); r.setProperty('--bg2', W.bg[1]); r.setProperty('--bg3', W.bg[2]); r.setProperty('--accent', W.accent);
    if (!soft || this.decoW !== w) { this.decoW = w; $('.bg-deco').innerHTML = decoSVG(W.deco, w * 11 + 3, 400, 800, 30, 'xMidYMid slice'); }
    document.querySelector('meta[name=theme-color]').content = W.bg[2];
  },

  applySettings() {
    const s = Store.s.settings;
    Sound.setSfx(s.sfx);
    Sound.setMusic(s.music);
  },

  bindTop() {
    $('#mapCoins').onclick = () => this.openShop();
    $('#mapStars').onclick = () => this.openChest();
    $('#btnChest').onclick = () => this.openChest();
    $('#btnDaily').onclick = () => this.openDaily();
    $('#btnBoard').onclick = () => LB.open(this);
    $('#btnSettings').onclick = () => this.openSettings();
    $('#btnHelp').onclick = () => openHowTo();
    $('#btnContinue').onclick = () => { Sound.click(); this.openLevel(Math.min(Store.s.unlocked, TOTAL_LEVELS)); };
  },
  refreshTop() {
    $('#mapCoins b').textContent = fmt(Store.s.coins);
    $('#mapStars b').textContent = Store.totalStars();
    const prog = Store.chestProgress();
    $('.chest-prog i').style.width = Math.min(100, (prog / CHEST_STARS) * 100) + '%';
    $('#chestText').textContent = `${Math.min(prog, CHEST_STARS)}/${CHEST_STARS}`;
    $('#btnChest').classList.toggle('ready', prog >= CHEST_STARS);
    $('#btnDaily .dot').classList.toggle('hidden', !Store.dailyAvailable());
    $('#nextLevelNum').textContent = Math.min(Store.s.unlocked, TOTAL_LEVELS);
  },

  showMap(scrollN = null, smooth = false) {
    closeAll();
    this.show('map');
    this.map.render();
    this.refreshTop();
    requestAnimationFrame(() => this.map.scrollTo(scrollN || Store.s.unlocked, smooth));
  },

  nodeTap(n) {
    Sound.click();
    if (n > Store.s.unlocked) { toast('Complete level ' + Store.s.unlocked + ' to unlock', 'lock'); return; }
    this.openLevel(n);
  },

  afterWin(n) {
    const next = Math.min(n + 1, TOTAL_LEVELS);
    this.showMap(n);
    setTimeout(() => {
      this.map.scrollTo(next, true);
      if (Store.chestProgress() >= CHEST_STARS) setTimeout(() => this.openChest(), 700);
      else if (n === Store.s.unlocked - 1 && n < TOTAL_LEVELS) setTimeout(() => this.openLevel(next), 900);
    }, 350);
  },

  // ---------- level start ----------
  openLevel(n) {
    closeAll();
    const def = this.levels[n - 1];
    if (!def) return;
    const w = WORLDS[def.w];
    const s = Store.s;
    const sel = this.preSel || (this.preSel = {});
    const firstOfWorld = (n - 1) % 30 === 0 && !s.seen['w' + def.w];
    const tierTxt = def.tier === 2 ? '<span style="background:#4b1aa8;color:#fff;border-radius:8px;padding:3px 10px;font-size:12px">SUPER HARD</span>' : def.tier === 1 ? '<span style="background:#c4251d;color:#fff;border-radius:8px;padding:3px 10px;font-size:12px">HARD LEVEL</span>' : '';
    const best = s.best[n];
    const m = openModal(`
      ${firstOfWorld ? `<div class="world-intro-art" style="background:linear-gradient(135deg, ${w.bg[0]}, ${w.bg[1]} 50%, ${w.bg[2]})"><div style="position:absolute;inset:0;opacity:.6">${decoSVG(w.deco, def.w, 360, 110, 12)}</div><h2>${esc(w.name)}</h2></div>
        <p>${esc(w.twist)}</p><div class="wb-power" style="display:inline-flex;align-items:center;gap:8px;margin:6px 0 4px;padding:6px 12px 6px 6px;border-radius:14px;background:#f0e6fc;font-size:13px"><span class="power-icon" style="width:32px;height:32px;border-radius:10px;--accent:${w.accent}">${POWER_ICONS[def.w]}</span><span><b>${esc(w.power.name)}</b> — ${esc(w.power.desc)}</span></div>`
        : `<div class="ribbon" style="--rb1:${w.bg[1]};--rb2:${w.accent}"><small>${esc(w.name)}</small>Level ${n}</div>`}
      ${tierTxt ? `<div style="margin:4px 0 8px">${tierTxt}</div>` : ''}
      <h3>Clear the board in ${def.moves} moves</h3>
      <div class="goal-cards"><div class="goal-card"><div class="gi">${goalIcon({ t: 'clear' })}</div><b>${def.layout.join('').replace(/_/g, '').length}</b><small>tiles to clear</small></div>${twistCards(def)}</div>
      <p style="font-size:13px;margin:6px 0">${starRule(def)}</p>
      ${best ? `<p style="font-size:13px">Your best: <b>${'★'.repeat(s.stars[n] || 0)}</b>${best >= 1000 ? ` · ${Math.round((best - 1000) / 250)} moves left` : ''}</p>` : ''}
      ${n >= BOOSTERS.rocket.unlock ? `<h3>Boosters</h3><div class="pre-boosts">${PRE.map(b => {
        const locked = n < BOOSTERS[b].unlock && s.unlocked <= BOOSTERS[b].unlock;
        const c = s.boosters[b] || 0;
        return `<div style="display:flex;flex-direction:column;align-items:center"><button class="pre-boost ${locked ? 'locked' : ''} ${sel[b] && c ? 'on' : ''}" data-b="${b}"><span class="ico">${icon(b)}</span>${locked ? '' : `<span class="cnt ${c ? '' : 'buy'}">${c || '+'}</span>`}</button><span class="pre-label">${BOOSTERS[b].name}</span></div>`;
      }).join('')}</div>` : ''}
      <div class="row"><button class="icon-btn" style="background:#efe6fb;width:58px;height:58px" data-lb title="Level leaderboard"><span class="ico">${icon('trophy')}</span></button><button class="btn btn-primary btn-big" style="flex:1" data-play>Play</button></div>`);
    if (firstOfWorld) { s.seen['w' + def.w] = 1; Store.save(); }
    m.el.querySelectorAll('.pre-boost').forEach(btn => btn.onclick = () => {
      const b = btn.dataset.b;
      if (btn.classList.contains('locked')) { toast(`${BOOSTERS[b].name} unlocks at level ${BOOSTERS[b].unlock}`, 'lock'); return; }
      Sound.click();
      if (!s.boosters[b]) { this.game.buyBooster(b, () => { sel[b] = true; this.openLevel(n); }); return; }
      sel[b] = !sel[b];
      btn.classList.toggle('on', sel[b]);
    });
    m.el.querySelector('[data-lb]').onclick = () => LB.open(this, n);
    m.el.querySelector('[data-play]').onclick = () => {
      Sound.click();
      const pre = {};
      for (const b of PRE) if (sel[b] && Store.use(b)) { if (b === 'rocket') pre.rocket = 2; if (b === 'bomb') pre.bomb = 1; if (b === 'headstart') pre.meter = true; }
      this.preSel = {};
      m.close();
      this.game.start(n, pre);
    };
  },

  // ---------- economy screens ----------
  openShop() {
    Sound.click();
    const s = Store.s;
    const m = openModal(`<h2>Booster Shop</h2><div class="coins-head"><span class="ico">${icon('coin')}</span><span id="shopCoins">${fmt(s.coins)}</span></div>
      <p style="font-size:13px">Earn coins by winning levels, collecting stars and claiming daily gifts.</p>
      <div class="shop-grid">${Object.entries(BOOSTERS).map(([k, b]) => `<div class="shop-item"><span class="ico">${icon(k)}</span><b>${b.name}</b><small>${b.desc}</small><span class="own">Owned: <span data-own="${k}">${s.boosters[k] || 0}</span></span><button class="btn btn-gold" data-buy="${k}"><span class="ico">${icon('coin')}</span>${b.price} · ×3</button></div>`).join('')}</div>`);
    m.el.querySelectorAll('[data-buy]').forEach(btn => btn.onclick = () => {
      const k = btn.dataset.buy;
      if (!Store.spend(BOOSTERS[k].price)) { toast('Not enough coins', 'coin'); Sound.invalid(); return; }
      Store.grant({ [k]: 3 }); Sound.coin();
      m.el.querySelector(`[data-own="${k}"]`).textContent = s.boosters[k];
      m.el.querySelector('#shopCoins').textContent = fmt(s.coins);
      const r = btn.getBoundingClientRect(); FX.sparkle(r.left + r.width / 2, r.top, 10, '#ffe17a');
      this.refreshTop();
    });
  },

  maybeDaily() { if (Store.dailyAvailable() && Store.s.unlocked > 1) this.openDaily(); },
  openDaily() {
    Sound.click();
    const avail = Store.dailyAvailable();
    const d = Store.s.daily;
    const y = new Date(Date.now() - 864e5);
    const cont = d.last === `${y.getFullYear()}-${y.getMonth() + 1}-${y.getDate()}`;
    const today = avail ? (cont ? (d.streak % 7) + 1 : 1) : d.streak;
    const rewTxt = r => Object.entries(r).map(([k, v]) => `<span class="ico">${icon(k === 'coins' ? 'coin' : k)}</span><b>${k === 'coins' ? v : '×' + v}</b>`).join('');
    const m = openModal(`<h2>Daily Gift</h2><p>Come back every day — rewards grow all week long!</p>
      <div class="daily-grid">${DAILY.map((r, i) => `<div class="daily-day ${i + 1 < today || (!avail && i + 1 === today) ? 'got' : ''} ${avail && i + 1 === today ? 'today' : ''} ${i === 6 ? 'big' : ''}">Day ${i + 1}${rewTxt(r)}</div>`).join('')}</div>
      <div class="row"><button class="btn ${avail ? 'btn-primary' : 'btn-ghost'}" ${avail ? '' : 'disabled'} data-claim>${avail ? 'Claim!' : 'Come back tomorrow'}</button></div>`);
    if (!avail) return;
    m.el.querySelector('[data-claim]').onclick = () => {
      const { rew } = Store.claimDaily();
      Sound.coin(); FX.fountain(innerWidth / 2, innerHeight * 0.6, 50);
      m.close();
      toast('Daily gift claimed: ' + Object.entries(rew).map(([k, v]) => `${v} ${k === 'coins' ? 'coins' : BOOSTERS[k].name}`).join(', '), 'gift');
      this.refreshTop();
    };
  },

  openChest() {
    Sound.click();
    const prog = Store.chestProgress();
    if (prog < CHEST_STARS) {
      openModal(`<h2>Star Chest</h2><div class="coach-art"><span class="ico" style="width:96px;height:90px">${icon('chest')}</span></div><p>Collect <b>${CHEST_STARS - prog}</b> more stars to open the chest. Replay levels for 3 stars!</p><p style="font-size:13px">Total stars: ${Store.totalStars()} / ${TOTAL_LEVELS * 3}</p>`);
      return;
    }
    const pool = ['hammer', 'shuffle', 'swap', 'wild', 'rocket', 'bomb', 'headstart'];
    const rew = { coins: 250 };
    for (let i = 0; i < 3; i++) { const b = pool[Math.floor(Math.random() * pool.length)]; rew[b] = (rew[b] || 0) + 1; }
    Store.s.chestsOpened++; Store.grant(rew);
    const m = openModal(`<h2>Star Chest!</h2><div class="coach-art"><span class="ico" style="width:110px;height:100px;animation:wiggle .6s 2">${icon('chest')}</span></div>
      <div class="rewards">${Object.entries(rew).map(([k, v], i) => `<div class="reward" style="animation-delay:${0.4 + i * 0.15}s"><span class="ico">${icon(k === 'coins' ? 'coin' : k)}</span>+${v}</div>`).join('')}</div>
      <div class="row"><button class="btn btn-primary" data-close>Awesome!</button></div>`, { closable: false, onClose: () => { this.refreshTop(); if (this.screen === 'map') setTimeout(() => this.openLevel(Math.min(Store.s.unlocked, TOTAL_LEVELS)), 300); } });
    void m;
    Sound.win(); FX.confetti(120);
    this.refreshTop();
  },

  openSettings() {
    Sound.click();
    const s = Store.s.settings;
    const m = openModal(`<h2>Settings</h2>
      <div class="toggle-row"><span>Sound effects</span><button class="switch ${s.sfx ? 'on' : ''}" data-k="sfx"></button></div>
      <div class="toggle-row"><span>Music</span><button class="switch ${s.music ? 'on' : ''}" data-k="music"></button></div>
      <div class="toggle-row"><span>Leaderboard name</span><button class="btn btn-sm btn-blue" data-name>${esc(LB.ensureName())}</button></div>
      <h3>How to play</h3>
      <p style="text-align:left;font-size:14px">• Drag (or tap) through touching tiles — diagonals count.<br>
      • <b>Match</b>: 3+ gems of the same colour.<br>
      • <b>Word</b>: letter blocks spelling a word, in any colours. <b>Gems are wildcards</b> — each can stand for any letter; a word just needs at least one real letter. Words also splash all 8 neighbours (thaw frozen tiles, break crates, cut vines).<br>
      • Cleared tiles are gone for good — the rest fall down and empty columns close up. Clear <b>every tile</b> to win.<br>
      • When only 1 or 2 gems of a colour are left, you can clear them on their own. If only a couple of stuck letters remain, they melt into gems.<br>
      • Match <b>5</b> / spell <b>4</b> → Rocket · <b>7</b> / <b>5</b> → Bomb · <b>9</b> / <b>6</b> → Prism. Tap a special twice to fire it.<br>
      • No moves possible? The board shuffles for free. Finish with moves to spare for more ★.</p>
      <p style="font-size:12px">Stats: ${Store.s.stats.won} wins · ${fmt(Store.s.stats.words)} words${Store.s.stats.bestWord ? ` · best word <b>${esc(Store.s.stats.bestWord.toUpperCase())}</b>` : ''}</p>
      <div class="row"><button class="btn btn-ghost btn-sm" style="color:#e0234f;box-shadow:inset 0 0 0 2px #f5c2cf" data-reset>Reset progress</button></div>`);
    m.el.querySelectorAll('.switch').forEach(sw => sw.onclick = () => { const k = sw.dataset.k; s[k] = !s[k]; sw.classList.toggle('on', s[k]); Store.save(); this.applySettings(); });
    m.el.querySelector('[data-name]').onclick = () => LB.rename(() => { m.el.querySelector('[data-name]').textContent = Store.s.player.name; this.map.placeAvatar(); });
    m.el.querySelector('[data-reset]').onclick = async () => {
      if (await confirmBox('Reset progress?', 'This erases all levels, stars, coins and boosters on this device. Your leaderboard entry stays.', 'Reset', 'Cancel')) { Store.reset(); this.showMap(); }
    };
  },
};

window.__app = app;
window.__sound = Sound;
window.addEventListener('DOMContentLoaded', () => app.boot());
// Prevent pinch-zoom / double-tap zoom on iOS while playing
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());
export default app;
