// Persistent player state (localStorage): progress, coins, boosters, settings, daily gifts.
const KEY = 'wordcrush.save.v1';
export const BOOSTERS = {
  hammer: { name: 'Hammer', desc: 'Smash any single tile or blocker. Free move.', price: 300, unlock: 4 },
  shuffle: { name: 'Shuffle', desc: 'Mix up every letter on the board.', price: 200, unlock: 6 },
  swap: { name: 'Swap', desc: 'Swap any two letters. Free move.', price: 250, unlock: 11 },
  wild: { name: 'Wild Star', desc: 'Turn a letter into a wildcard that fits any word.', price: 400, unlock: 16 },
  rocket: { name: 'Rockets', desc: 'Start a level with 2 Rockets on the board.', price: 250, unlock: 8, pre: true },
  bomb: { name: 'Bomb', desc: 'Start a level with a Bomb on the board.', price: 350, unlock: 8, pre: true },
  headstart: { name: 'Head Start', desc: 'Start with the World Power meter 70% charged.', price: 300, unlock: 21, pre: true },
};
export const EXTRA_MOVES_PRICE = 700;
export const CHEST_STARS = 30;
export const DAILY = [
  { coins: 100 }, { hammer: 1 }, { coins: 200 }, { shuffle: 1, swap: 1 }, { coins: 300 }, { rocket: 1, bomb: 1 }, { coins: 500, wild: 1, hammer: 1 },
];

const fresh = () => ({
  v: 1,
  best: {},      // level -> best score
  stars: {},     // level -> best stars
  unlocked: 1,
  coins: 600,
  boosters: { hammer: 3, shuffle: 3, swap: 2, wild: 1, rocket: 2, bomb: 2, headstart: 1 },
  settings: { sfx: true, music: true, haptics: true },
  player: { id: rid(), token: rid() + rid(), name: '' },
  daily: { last: '', streak: 0 },
  chestsOpened: 0,
  seen: {},      // tutorials / intros shown
  pending: {},   // scores not yet uploaded: level -> [score, stars]
  stats: { played: 0, won: 0, words: 0, bestWord: '' },
});
function rid() { const a = new Uint8Array(8); crypto.getRandomValues(a); return [...a].map(b => b.toString(16).padStart(2, '0')).join(''); }

export const Store = {
  s: null,
  load() {
    try { this.s = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { this.s = fresh(); }
    // v2: levels are now board-clearing; best = 1000 + 250 × moves left. Old totals no longer apply.
    if (!this.s.v2) { this.s.v2 = 1; for (const k in this.s.best) this.s.best[k] = 1000; this.s.pending = {}; this.s.synced = false; }
    if (!this.s.player || !this.s.player.id) this.s.player = fresh().player;
    this.s.boosters = { ...fresh().boosters, ...this.s.boosters };
    return this.s;
  },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* storage full or blocked */ } },
  reset() { const { player, settings } = this.s; this.s = { ...fresh(), v2: 1, synced: false, player, settings }; this.save(); },
  totalStars() { return Object.values(this.s.stars).reduce((a, b) => a + b, 0); },
  totalScore() { return Object.values(this.s.best).reduce((a, b) => a + b, 0); },
  worldStars(w) { let n = 0; for (let i = w * 30 + 1; i <= w * 30 + 30; i++) n += this.s.stars[i] || 0; return n; },
  chestProgress() { const t = this.totalStars() - this.s.chestsOpened * CHEST_STARS; return Math.max(0, t); },
  recordResult(level, score, stars, won) {
    const s = this.s;
    s.stats.played++;
    let newBest = false;
    if (won) {
      s.stats.won++;
      if (score > (s.best[level] || 0)) { s.best[level] = score; newBest = true; }
      if (stars > (s.stars[level] || 0)) s.stars[level] = stars;
      if (level >= s.unlocked) s.unlocked = level + 1;
      if (newBest) s.pending[level] = [s.best[level], s.stars[level]];
    }
    this.save();
    return newBest;
  },
  addCoins(n) { this.s.coins += n; this.save(); },
  spend(n) { if (this.s.coins < n) return false; this.s.coins -= n; this.save(); return true; },
  grant(rew) {
    for (const [k, v] of Object.entries(rew)) {
      if (k === 'coins') this.s.coins += v; else this.s.boosters[k] = (this.s.boosters[k] || 0) + v;
    }
    this.save();
  },
  use(b) { if ((this.s.boosters[b] || 0) <= 0) return false; this.s.boosters[b]--; this.save(); return true; },
  today() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; },
  dailyAvailable() { return this.s.daily.last !== this.today(); },
  claimDaily() {
    const d = this.s.daily;
    const y = new Date(Date.now() - 864e5);
    const yesterday = `${y.getFullYear()}-${y.getMonth() + 1}-${y.getDate()}`;
    d.streak = d.last === yesterday ? (d.streak % 7) + 1 : 1;
    d.last = this.today();
    const rew = DAILY[d.streak - 1];
    this.grant(rew);
    return { day: d.streak, rew };
  },
};
