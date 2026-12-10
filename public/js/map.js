// Saga map: 10 themed worlds stacked bottom-to-top, 30 level nodes each on a winding path.
import { WORLDS, LEVELS_PER_WORLD } from './worlds.js';
import { Store } from './store.js';
import { ICONS, POWER_ICONS } from './icons.js';
import { mulberry32 } from './engine.js';
import { esc } from './ui.js';

const SPACING = 96, BANNER = 230, TOP_PAD = 70;
export const worldHeight = () => BANNER + TOP_PAD + LEVELS_PER_WORLD * SPACING;

export function decoSVG(type, seed, W, H, count = 26, fit = 'none') {
  const rng = mulberry32(seed);
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = rng() * W, y = rng() * H, s = 0.5 + rng() * 1.2, o = (0.25 + rng() * 0.4).toFixed(2), rot = Math.floor(rng() * 360);
    const t = `transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${s.toFixed(2)}) rotate(${rot})" opacity="${o}"`;
    switch (type) {
      case 'flowers': out += `<g ${t}><g fill="#fff">${[0, 72, 144, 216, 288].map(a => `<ellipse rx="7" ry="12" transform="rotate(${a}) translate(0 -11)"/>`).join('')}</g><circle r="6" fill="#ffd34d"/></g>`; break;
      case 'snow': out += `<g ${t} stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M0-14v28M-12-7l24 14M-12 7l24-14"/></g>`; break;
      case 'bubbles': out += `<g ${t}><circle r="12" fill="none" stroke="#fff" stroke-width="2.5"/><circle cx="-4" cy="-4" r="3" fill="#fff"/></g>`; break;
      case 'embers': out += `<g ${t}><path d="M0-16C8-6 10 4 0 14-10 4-8-6 0-16z" fill="#ffd34d"/></g>`; break;
      case 'gears': out += `<g ${t}><circle r="14" fill="none" stroke="#fff" stroke-width="6" stroke-dasharray="5 4"/><circle r="5" fill="#fff"/></g>`; break;
      case 'stars': out += `<g ${t}><path d="M0-10L3-3 10 0 3 3 0 10-3 3-10 0-3-3z" fill="#fff"/></g>`; break;
      case 'leaves': out += `<g ${t}><path d="M0-16C12-8 12 8 0 16-12 8-12-8 0-16z" fill="#c9ffb0"/><path d="M0-14V14" stroke="#145236" stroke-width="2"/></g>`; break;
      case 'sun': out += `<g ${t}><path d="M-16 6c6-8 10-8 16 0s10 8 16 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>`; break;
      case 'grid': out += `<g ${t}><rect x="-10" y="-10" width="20" height="20" rx="3" fill="none" stroke="#ff8af1" stroke-width="3"/></g>`; break;
      case 'galaxy': out += `<g ${t}><circle r="${(1 + rng() * 2).toFixed(1)}" fill="#fff"/><path d="M0-8V8M-8 0H8" stroke="#fff" stroke-width="1" opacity=".6"/></g>`; break;
    }
  }
  return `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="${fit}" xmlns="http://www.w3.org/2000/svg">${out}</svg>`;
}

export class MapView {
  constructor(app) {
    this.app = app;
    this.scroll = document.getElementById('mapScroll');
    this.inner = document.getElementById('mapInner');
    this.built = false;
    addEventListener('resize', () => { if (this.built) { this.built = false; if (app.screen === 'map') this.render(); } });
    this.scroll.addEventListener('scroll', () => this.onScroll(), { passive: true });
  }
  nodePos(i, W) { // i = 0..29 within world (0 at bottom)
    const H = worldHeight();
    const x = W / 2 + Math.sin(i * 0.85 + 0.6) * Math.min(W * 0.3, 150);
    const y = H - BANNER - 40 - i * SPACING;
    return { x, y };
  }
  build() {
    const W = this.scroll.clientWidth || innerWidth;
    this.W = W;
    const H = worldHeight();
    this.inner.innerHTML = '';
    this.nodes = [];
    WORLDS.forEach((w, wi) => {
      const sec = document.createElement('div');
      sec.className = 'world';
      sec.style.height = H + 'px';
      sec.dataset.w = wi;
      const pts = Array.from({ length: LEVELS_PER_WORLD }, (_, i) => this.nodePos(i, W));
      let d = `M${pts[0].x} ${H}`;
      pts.forEach((p, i) => { const prev = i ? pts[i - 1] : { x: pts[0].x, y: H - 60 }; const my = (prev.y + p.y) / 2; d += ` C${prev.x} ${my} ${p.x} ${my} ${p.x} ${p.y}`; });
      d += ` C${pts[29].x} ${pts[29].y - 50} ${W / 2} ${-10} ${W / 2} ${-40}`;
      sec.innerHTML = `
        <div class="world-bg" style="background:linear-gradient(0deg, ${w.bg[2]} 0%, ${w.bg[1]} 55%, ${w.bg[0]} 100%)"></div>
        <div class="world-deco">${decoSVG(w.deco, wi * 31 + 7, W, H, 34)}</div>
        <svg class="path-svg" width="${W}" height="${H}"><path d="${d}" fill="none" stroke="rgba(0,0,0,.18)" stroke-width="26" stroke-linecap="round" transform="translate(0 4)"/><path d="${d}" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="22" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${w.accent}" stroke-width="6" stroke-dasharray="2 16" stroke-linecap="round" opacity=".7"/></svg>
        <div class="world-banner" style="bottom:24px">
          <div class="wb-stars"><span class="ico">${ICONS.star()}</span><span class="wst">0/90</span></div>
          <small>World ${wi + 1}</small><h2>${esc(w.name)}</h2><p>${esc(w.twist)}</p>
          <div class="wb-power"><span class="pw-mini power-icon" style="--accent:${w.accent}">${POWER_ICONS[wi]}</span><span>World Power: <b>${esc(w.power.name)}</b></span></div>
        </div>`;
      pts.forEach((p, i) => {
        const n = wi * LEVELS_PER_WORLD + i + 1;
        const node = document.createElement('button');
        node.className = 'node';
        node.style.left = p.x + 'px'; node.style.top = p.y + 'px';
        node.style.setProperty('--na', w.bg[0]); node.style.setProperty('--nb', w.accent);
        node.dataset.n = n;
        node.onclick = () => this.app.nodeTap(n);
        sec.appendChild(node);
        this.nodes[n] = node;
      });
      this.inner.appendChild(sec);
    });
    this.built = true;
  }
  render() {
    if (!this.built) this.build();
    const s = Store.s;
    const tier = n => this.app.levels[n - 1] ? this.app.levels[n - 1].tier : 0;
    for (let n = 1; n < this.nodes.length; n++) {
      const node = this.nodes[n];
      const locked = n > s.unlocked;
      const stars = s.stars[n] || 0;
      const t = tier(n);
      node.className = 'node' + (locked ? ' locked' : '') + (t === 1 ? ' hard' : t === 2 ? ' super' : '') + (n === s.unlocked ? ' current' : '');
      if (locked) node.style.removeProperty('--na'), node.style.removeProperty('--nb');
      else if (!t) { const w = WORLDS[Math.floor((n - 1) / 30)]; node.style.setProperty('--na', w.bg[0]); node.style.setProperty('--nb', w.accent); }
      node.innerHTML = locked ? `<span class="ico">${ICONS.lock()}</span>` : `${n}${n < s.unlocked ? `<div class="nstars">${[0, 1, 2].map(i => `<span class="ico ${i < stars ? '' : 'off'}">${ICONS.star()}</span>`).join('')}</div>` : ''}`;
    }
    this.inner.querySelectorAll('.world').forEach(sec => {
      const wi = +sec.dataset.w;
      sec.classList.toggle('locked', s.unlocked <= wi * 30);
      sec.querySelector('.wst').textContent = `${Store.worldStars(wi)}/90`;
    });
    this.placeAvatar();
  }
  placeAvatar() {
    const n = Math.min(Store.s.unlocked, this.nodes.length - 1);
    let av = this.inner.querySelector('.avatar');
    if (!av) { av = document.createElement('div'); av.className = 'avatar'; }
    const node = this.nodes[n];
    node.parentElement.appendChild(av);
    av.style.left = node.style.left; av.style.top = node.style.top;
    av.textContent = (Store.s.player.name || 'You').trim()[0].toUpperCase();
  }
  nodeTop(n) {
    const node = this.nodes[n];
    if (!node) return 0;
    const sec = node.parentElement;
    return sec.offsetTop + parseFloat(node.style.top);
  }
  scrollTo(n, smooth = false) {
    const y = this.nodeTop(n) - this.scroll.clientHeight * 0.55;
    this.scroll.scrollTo({ top: Math.max(0, y), behavior: smooth ? 'smooth' : 'auto' });
  }
  onScroll() {
    // tint the app background toward the world in view
    const mid = this.scroll.scrollTop + this.scroll.clientHeight / 2;
    const total = this.inner.scrollHeight;
    const wi = Math.max(0, Math.min(WORLDS.length - 1, Math.floor((total - mid) / worldHeight())));
    if (wi !== this.lastW) { this.lastW = wi; this.app.applyTheme(wi, true); }
  }
}
