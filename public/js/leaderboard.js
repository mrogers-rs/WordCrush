// Global leaderboard client (talks to the Cloudflare Pages Functions in /functions/api).
import { Store } from './store.js';
import { openModal, esc, fmt, toast } from './ui.js';
import { Sound } from './audio.js';

const ADJ = ['Swift', 'Clever', 'Brave', 'Sunny', 'Cosmic', 'Witty', 'Lucky', 'Mighty', 'Jolly', 'Zesty', 'Nimble', 'Bold', 'Sparky', 'Frosty', 'Golden', 'Neon'];
const NOUN = ['Otter', 'Falcon', 'Panda', 'Fox', 'Lynx', 'Koala', 'Comet', 'Wizard', 'Tiger', 'Puffin', 'Badger', 'Gecko', 'Raven', 'Dolphin', 'Owl', 'Yak'];
export const randomName = () => ADJ[Math.floor(Math.random() * ADJ.length)] + NOUN[Math.floor(Math.random() * NOUN.length)] + Math.floor(10 + Math.random() * 90);

async function api(path, opts = {}) {
  const res = await fetch('/api/' + path, { headers: { 'content-type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Request failed'); e.status = res.status; throw e; }
  return data;
}

export const LB = {
  online: null,
  ensureName() { if (!Store.s.player.name) { Store.s.player.name = randomName(); Store.save(); } return Store.s.player.name; },
  queue(level, score, stars) { Store.s.pending[level] = [score, stars]; Store.save(); },
  async flush(force = false) {
    const p = Store.s.player;
    this.ensureName();
    const scores = Object.entries(Store.s.pending).map(([l, [s, st]]) => [+l, s, st]);
    if (!scores.length && !force) return null;
    try {
      const r = await api('scores', { method: 'POST', body: JSON.stringify({ id: p.id, token: p.token, name: p.name, scores }) });
      Store.s.pending = {}; Store.save();
      this.online = true;
      return r;
    } catch (e) {
      if (e.status === 400 && /name/i.test(e.message)) throw e;
      this.online = false;
      return null;
    }
  },
  // Upload every best score (first time, or after a rename).
  async syncAll() {
    for (const [l, s] of Object.entries(Store.s.best)) Store.s.pending[l] = [s, Store.s.stars[l] || 1];
    return this.flush(true);
  },
  async get(params) {
    const q = new URLSearchParams({ ...params, id: Store.s.player.id });
    return api('leaderboard?' + q);
  },
  async levelRank(n) { const r = await this.get({ type: 'level', level: n }); return r.me; },

  async open(app, level = null) {
    Sound.click();
    this.ensureName();
    const tabs = [['stars', 'Stars'], ['score', 'Points']];
    if (level) tabs.push(['level', 'Level ' + level]);
    const m = openModal(`<h2>Leaderboard</h2>
      <p style="font-size:13px">Playing as <b id="lbName">${esc(Store.s.player.name)}</b> · <a href="#" id="lbRename" style="color:#8446e6">change name</a></p>
      <div class="tabs">${tabs.map(([k, t], i) => `<button class="tab ${i === (level ? 2 : 0) ? 'on' : ''}" data-k="${k}">${t}</button>`).join('')}</div>
      <div class="lb-list" id="lbList"><div class="spinner"></div></div>`);
    const list = m.el.querySelector('#lbList');
    const load = async (k) => {
      list.innerHTML = '<div class="spinner"></div>';
      try {
        await this.flush();
        const r = await this.get(k === 'level' ? { type: 'level', level } : { type: 'global', sort: k });
        const val = row => k === 'level' ? `${'★'.repeat(row.stars || 0)}<small>${Math.max(0, Math.round((row.score - 1000) / 250))} moves left</small>` : k === 'stars' ? `${fmt(row.stars)} ★<small>${fmt(row.total)} pts</small>` : `${fmt(row.total)}<small>${fmt(row.stars)} ★ · ${row.levels} lvls</small>`;
        const rowHtml = (row, rank) => `<div class="lb-row ${row.me ? 'me' : ''}"><div class="lb-rank ${rank <= 3 ? 'r' + rank : ''}">${rank}</div><div class="lb-name">${esc(row.name)}${row.me ? ' (you)' : ''}</div><div class="lb-val">${val(row)}</div></div>`;
        if (!r.top.length) { list.innerHTML = '<div class="lb-empty">No scores yet — be the first!</div>'; return; }
        let html = r.top.map((row, i) => rowHtml(row, i + 1)).join('');
        if (r.me && r.me.rank > r.top.length) html += `<div class="lb-sep">⋯</div>` + rowHtml({ ...r.me, me: true }, r.me.rank);
        list.innerHTML = html + `<p style="text-align:center;font-size:12px">${fmt(r.count || 0)} players worldwide</p>`;
      } catch (e) {
        list.innerHTML = `<div class="lb-empty">The global leaderboard is offline right now.<br>Your scores are saved and will upload automatically.<br><br><b>Your total:</b> ${fmt(Store.totalScore())} pts · ${Store.totalStars()} ★</div>`;
      }
    };
    m.el.querySelectorAll('.tab').forEach(t => t.onclick = () => { m.el.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === t)); load(t.dataset.k); });
    m.el.querySelector('#lbRename').onclick = e => { e.preventDefault(); this.rename(() => { m.el.querySelector('#lbName').textContent = Store.s.player.name; load(m.el.querySelector('.tab.on').dataset.k); }); };
    load(level ? 'level' : 'stars');
  },
  // welcome = first-run version: not closable, empty box, no toast.
  rename(done, welcome = false) {
    const m = openModal(welcome
      ? `<div class="welcome-wave">👋</div><h2>Welcome!</h2><p>What should we call you? Your name appears on the global leaderboard.</p>
      <input class="text-input" id="nm" maxlength="18" value="${Store.s.player.named ? esc(Store.s.player.name) : ''}" placeholder="Your name" autocomplete="off" spellcheck="false" enterkeyhint="done">
      <div class="err" id="nmErr"></div>
      <div class="row"><button class="btn btn-ghost btn-sm" style="color:#6b5a82;box-shadow:inset 0 0 0 2px #e2d3f5" id="nmRand">Surprise me</button><button class="btn btn-primary btn-sm" id="nmOk">Next</button></div>`
      : `<h2>Your Name</h2><p>This is how you appear on the global leaderboard.</p>
      <input class="text-input" id="nm" maxlength="18" value="${esc(Store.s.player.name)}" autocomplete="off" spellcheck="false" enterkeyhint="done">
      <div class="err" id="nmErr"></div>
      <div class="row"><button class="btn btn-ghost btn-sm" style="color:#6b5a82;box-shadow:inset 0 0 0 2px #e2d3f5" id="nmRand">Random</button><button class="btn btn-primary btn-sm" id="nmOk">Save</button></div>`, welcome ? { closable: false, cls: 'welcome' } : {});
    const inp = m.el.querySelector('#nm'), err = m.el.querySelector('#nmErr');
    m.el.querySelector('#nmRand').onclick = () => { inp.value = randomName(); err.textContent = ''; };
    inp.oninput = () => { err.textContent = ''; };
    inp.onkeydown = e => { if (e.key === 'Enter') m.el.querySelector('#nmOk').click(); };
    if (welcome) setTimeout(() => inp.focus(), 300);
    m.el.querySelector('#nmOk').onclick = async () => {
      const v = inp.value.trim().replace(/\s+/g, ' ');
      if (!/^[A-Za-z0-9 _.-]{3,18}$/.test(v)) { err.textContent = '3–18 letters, numbers, spaces, _ . -'; return; }
      const old = Store.s.player.name;
      Store.s.player.name = v; Store.save();
      try { await this.syncAll(); } catch (e) { Store.s.player.name = old; Store.save(); err.textContent = 'That name is not allowed.'; return; }
      Store.s.player.named = true; Store.save();
      if (!welcome) toast('Name saved', 'user');
      m.close(); if (done) done();
    };
  },
};
