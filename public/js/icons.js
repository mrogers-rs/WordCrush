// Hand-made SVG icon set (no external assets).
const S = (body, vb = '0 0 64 64') => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
const grad = (id, a, b) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>`;
let uid = 0;
const g = (a, b) => { const id = 'g' + (uid++); return [grad(id, a, b), `url(#${id})`]; };

const starPath = 'M32 4l8.6 17.6 19.4 2.8-14 13.7 3.3 19.3L32 48.3 14.7 57.4 18 38.1 4 24.4l19.4-2.8z';

export const ICONS = {
  star: () => { const [d, f] = g('#fff27a', '#f5a300'); return S(`${d}<path d="${starPath}" fill="${f}" stroke="#c46f00" stroke-width="3" stroke-linejoin="round"/><path d="M32 13l5.5 11.3" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>`); },
  coin: () => { const [d, f] = g('#ffe98a', '#f0a000'); return S(`${d}<circle cx="32" cy="32" r="27" fill="${f}" stroke="#b86b00" stroke-width="4"/><circle cx="32" cy="32" r="18" fill="none" stroke="#fff6c4" stroke-width="3" opacity=".8"/><text x="32" y="41" font-size="25" font-family="Fredoka,sans-serif" font-weight="700" text-anchor="middle" fill="#b86b00">W</text>`); },
  gift: () => S(`<rect x="10" y="26" width="44" height="30" rx="5" fill="#ff5a8a" stroke="#fff" stroke-width="3"/><rect x="6" y="18" width="52" height="12" rx="4" fill="#ff7aa3" stroke="#fff" stroke-width="3"/><rect x="28" y="18" width="8" height="38" fill="#ffd34d"/><path d="M32 18c-6-12-18-10-14-2 2 3 8 3 14 2zm0 0c6-12 18-10 14-2-2 3-8 3-14 2z" fill="#ffd34d" stroke="#fff" stroke-width="2"/>`),
  trophy: () => { const [d, f] = g('#ffe98a', '#f0a000'); return S(`${d}<path d="M18 8h28v14a14 14 0 0 1-28 0z" fill="${f}" stroke="#fff" stroke-width="3"/><path d="M18 12H8c0 10 5 14 11 15M46 12h10c0 10-5 14-11 15" fill="none" stroke="#fff" stroke-width="4"/><rect x="28" y="34" width="8" height="10" fill="#f0a000"/><rect x="18" y="44" width="28" height="10" rx="3" fill="${f}" stroke="#fff" stroke-width="3"/>`); },
  gear: () => S(`<path fill="#fff" d="M28 4h8l1.5 7.2a21 21 0 0 1 6 2.5l6.2-4 5.6 5.6-4 6.2a21 21 0 0 1 2.5 6L61 28v8l-7.2 1.5a21 21 0 0 1-2.5 6l4 6.2-5.6 5.6-6.2-4a21 21 0 0 1-6 2.5L36 61h-8l-1.5-7.2a21 21 0 0 1-6-2.5l-6.2 4-5.6-5.6 4-6.2a21 21 0 0 1-2.5-6L3 36v-8l7.2-1.5a21 21 0 0 1 2.5-6l-4-6.2 5.6-5.6 6.2 4a21 21 0 0 1 6-2.5z"/><circle cx="32" cy="32" r="10" fill="#7b4ad6"/>`),
  pause: () => S(`<rect x="16" y="12" width="11" height="40" rx="4" fill="#fff"/><rect x="37" y="12" width="11" height="40" rx="4" fill="#fff"/>`),
  chest: () => S(`<path d="M8 28h48v26a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="#c0702c" stroke="#5e2f0c" stroke-width="3"/><path d="M8 28c0-12 8-20 24-20s24 8 24 20z" fill="#e08a3c" stroke="#5e2f0c" stroke-width="3"/><rect x="6" y="26" width="52" height="7" fill="#ffd34d" stroke="#5e2f0c" stroke-width="2"/><rect x="27" y="29" width="10" height="13" rx="2" fill="#ffd34d" stroke="#5e2f0c" stroke-width="2"/><path d="M14 10l3 4M50 10l-3 4M32 2v5" stroke="#fff27a" stroke-width="3" stroke-linecap="round"/>`),
  lock: () => S(`<rect x="12" y="28" width="40" height="30" rx="6" fill="#fff"/><path d="M20 28v-8a12 12 0 0 1 24 0v8" fill="none" stroke="#fff" stroke-width="6"/><circle cx="32" cy="42" r="4" fill="#9a91ad"/>`),
  hammer: () => S(`<rect x="28" y="24" width="9" height="36" rx="3" fill="#b9733a" stroke="#5e2f0c" stroke-width="2.5" transform="rotate(-35 32 40)"/><rect x="10" y="8" width="38" height="18" rx="5" fill="#9fb0c6" stroke="#38414f" stroke-width="3" transform="rotate(-35 29 17)"/><rect x="14" y="10" width="10" height="14" rx="2" fill="#d6e0ec" transform="rotate(-35 29 17)"/>`),
  shuffle: () => S(`<path d="M6 20h12c10 0 14 24 26 24h8M6 44h12c10 0 14-24 26-24h8" fill="none" stroke="#2a6fe6" stroke-width="9" stroke-linecap="round"/><path d="M48 10l10 10-10 10M48 34l10 10-10 10" fill="none" stroke="#2a6fe6" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 20h12c10 0 14 24 26 24h8M6 44h12c10 0 14-24 26-24h8" fill="none" stroke="#38c8ff" stroke-width="3" stroke-linecap="round"/>`),
  swap: () => S(`<rect x="4" y="14" width="24" height="24" rx="6" fill="#ff6f8e" stroke="#fff" stroke-width="3"/><rect x="36" y="26" width="24" height="24" rx="6" fill="#6cc4ff" stroke="#fff" stroke-width="3"/><path d="M20 50c4 6 14 6 18 2M44 14c-4-6-14-6-18-2" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M34 46l5 6-7 3M30 18l-5-6 7-3" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`),
  wild: () => { const [d, f] = g('#ffffff', '#ffd34d'); return S(`${d}<rect x="8" y="8" width="48" height="48" rx="12" fill="${f}" stroke="#f5a300" stroke-width="4"/><path d="${starPath}" fill="#f5a300" transform="translate(14 14) scale(.56)"/>`); },
  rocket: () => S(`<path d="M44 6c8 0 14 6 14 14L34 44l-14-14z" fill="#fff" stroke="#3a2350" stroke-width="3" stroke-linejoin="round"/><circle cx="43" cy="21" r="5" fill="#38c8ff" stroke="#3a2350" stroke-width="3"/><path d="M20 30l-10 2 8-12 10-2M34 44l-2 10 12-8 2-10" fill="#ff5a7a" stroke="#3a2350" stroke-width="3" stroke-linejoin="round"/><path d="M22 42c-4 0-10 6-12 16 10-2 16-8 16-12" fill="#ffb30f" stroke="#3a2350" stroke-width="3" stroke-linejoin="round"/>`),
  bomb: () => S(`<circle cx="28" cy="38" r="20" fill="#3a2350" stroke="#fff" stroke-width="3"/><circle cx="21" cy="31" r="5" fill="#fff" opacity=".5"/><path d="M40 22l6-6" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M46 16c4-6 10-4 10-10" fill="none" stroke="#c9a46a" stroke-width="3"/><circle cx="56" cy="6" r="5" fill="#ffd34d"/><circle cx="56" cy="6" r="2.5" fill="#fff"/>`),
  prism: () => S(`<path d="M32 4l26 48H6z" fill="#fff" stroke="#3a2350" stroke-width="3" stroke-linejoin="round"/><path d="M32 4L19 52M32 4l13 48" stroke="#c68bff" stroke-width="2"/><path d="M6 52l26-18 26 18" fill="none" stroke="#5cb8ff" stroke-width="2"/><path d="M0 30l22 4" stroke="#fff" stroke-width="3"/>`),
  moves: () => S(`<circle cx="32" cy="32" r="26" fill="#2fc45a" stroke="#fff" stroke-width="4"/><path d="M32 18v28M18 32h28" stroke="#fff" stroke-width="8" stroke-linecap="round"/>`),
  headstart: () => S(`<path d="M36 4L12 36h16l-4 24 26-34H34z" fill="#ffd34d" stroke="#b86b00" stroke-width="3" stroke-linejoin="round"/>`),
  ice: () => S(`<path d="M32 4l24 14v28L32 60 8 46V18z" fill="#bfe9ff" stroke="#fff" stroke-width="3"/><path d="M32 4v28L8 18M32 32l24-14M32 32v28" stroke="#fff" stroke-width="2" opacity=".8"/><path d="M14 24l10 6" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`),
  crate: () => S(`<rect x="6" y="6" width="52" height="52" rx="6" fill="#a3683b" stroke="#5b3217" stroke-width="4"/><rect x="12" y="12" width="40" height="40" fill="none" stroke="#b8804e" stroke-width="3"/><path d="M12 12l40 40M52 12L12 52" stroke="#5b3217" stroke-width="5"/>`),
  lava: () => S(`<path d="M8 40c0-16 10-30 24-34 14 4 24 18 24 34a24 24 0 0 1-48 0z" fill="#ff6a1a" stroke="#fff" stroke-width="3"/><path d="M20 40c0-8 6-16 12-18 6 2 12 10 12 18a12 12 0 0 1-24 0z" fill="#ffd34d"/>`),
  relic: () => S(`<circle cx="32" cy="32" r="24" fill="#e7d6ff" stroke="#fff" stroke-width="4"/><circle cx="32" cy="32" r="24" fill="url(#rg)"/><defs><radialGradient id="rg" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="#e7d6ff"/><stop offset="1" stop-color="#8a5cd0"/></radialGradient></defs><circle cx="24" cy="23" r="6" fill="#fff" opacity=".9"/>`),
  gold: () => { const [d, f] = g('#fff2a8', '#e59a00'); return S(`${d}<rect x="8" y="8" width="48" height="48" rx="12" fill="${f}" stroke="#fff" stroke-width="4"/><path d="M32 16l4.7 9.6 10.6 1.5-7.7 7.5 1.8 10.5L32 40.2l-9.4 4.9 1.8-10.5-7.7-7.5 10.6-1.5z" fill="#fff" stroke="#b86b00" stroke-width="1.5" stroke-linejoin="round"/>`); },
  timer: () => S(`<circle cx="32" cy="36" r="22" fill="#222" stroke="#ffb30f" stroke-width="4"/><path d="M32 36V22M32 36l9 6" stroke="#fff" stroke-width="4" stroke-linecap="round"/><rect x="26" y="4" width="12" height="8" rx="2" fill="#ffb30f"/>`),
  mono: () => S(`<rect x="4" y="22" width="18" height="20" rx="5" fill="#6cc4ff" stroke="#fff" stroke-width="2"/><rect x="23" y="22" width="18" height="20" rx="5" fill="#6cc4ff" stroke="#fff" stroke-width="2"/><rect x="42" y="22" width="18" height="20" rx="5" fill="#6cc4ff" stroke="#fff" stroke-width="2"/><text x="32" y="16" font-size="13" font-family="Fredoka,sans-serif" font-weight="700" text-anchor="middle" fill="#fff">×2</text>`),
  score: () => ICONS.star(),
  sound: () => S(`<path d="M8 24h12l14-12v40L20 40H8z" fill="#8446e6"/><path d="M42 22c5 5 5 15 0 20M48 16c9 9 9 23 0 32" fill="none" stroke="#8446e6" stroke-width="4" stroke-linecap="round"/>`),
  hand: () => S(`<path d="M24 58c-6-4-14-14-16-20-1-4 3-6 6-3l6 7V12a4 4 0 0 1 8 0v18-6a4 4 0 0 1 8 0v6-4a4 4 0 0 1 8 0v6-2a4 4 0 0 1 8 0v14c0 8-4 14-8 16z" fill="#fff" stroke="#3a2350" stroke-width="3" stroke-linejoin="round"/>`),
  vine: () => S(`<path d="M2 12c16 10 44 30 60 40M2 52C18 42 46 22 62 12" stroke="#2f7d32" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M2 12c16 10 44 30 60 40M2 52C18 42 46 22 62 12" stroke="#5ccf5f" stroke-width="3" fill="none" stroke-linecap="round" stroke-dasharray="6 5"/><ellipse cx="18" cy="19" rx="6" ry="3.5" fill="#5ccf5f" transform="rotate(-30 18 19)"/><ellipse cx="46" cy="45" rx="6" ry="3.5" fill="#5ccf5f" transform="rotate(-30 46 45)"/><ellipse cx="48" cy="19" rx="6" ry="3.5" fill="#5ccf5f" transform="rotate(30 48 19)"/>`),
  fog: () => S(`<path d="M12 44a10 10 0 0 1 2-20 14 14 0 0 1 27-4 11 11 0 0 1 11 24z" fill="#a78bfa" stroke="#fff" stroke-width="3"/><text x="32" y="42" font-size="20" font-family="Fredoka,sans-serif" font-weight="700" text-anchor="middle" fill="#fff">?</text>`),
  long: () => S(`<rect x="2" y="20" width="60" height="24" rx="8" fill="#8446e6" stroke="#fff" stroke-width="3"/><text x="32" y="38" font-size="16" font-family="Fredoka,sans-serif" font-weight="700" text-anchor="middle" fill="#fff">ABC+</text>`),
  user: () => S(`<circle cx="32" cy="22" r="12" fill="#8446e6"/><path d="M10 58c0-14 10-22 22-22s22 8 22 22z" fill="#8446e6"/>`),
};

// World power glyphs
export const POWER_ICONS = [
  S(`<g fill="#fff"><circle cx="32" cy="16" r="10"/><circle cx="48" cy="28" r="10"/><circle cx="42" cy="46" r="10"/><circle cx="22" cy="46" r="10"/><circle cx="16" cy="28" r="10"/></g><circle cx="32" cy="33" r="8" fill="#ffd34d"/>`),
  S(`<g stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M32 4v56M8 18l48 28M8 46l48-28"/><path d="M26 8l6 6 6-6M26 56l6-6 6 6M6 26l8 0 -4 -7M58 38l-8 0 4 7M6 38l8 0-4 7M58 26l-8 0 4-7" fill="none" stroke-width="3"/></g>`),
  S(`<path d="M2 40c8-10 14-10 20 0s12 10 20 0 14-10 20 0v20H2z" fill="#fff"/><path d="M2 26c8-10 14-10 20 0s12 10 20 0 14-10 20 0" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".7"/>`),
  S(`<circle cx="40" cy="40" r="14" fill="#fff"/><path d="M30 30L6 6M36 26L20 2M26 36L2 20" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"/>`),
  S(`<path fill="#fff" d="M28 6h8l1 6a20 20 0 0 1 6 3l5-4 6 6-4 5a20 20 0 0 1 3 6l6 1v8l-6 1a20 20 0 0 1-3 6l4 5-6 6-5-4a20 20 0 0 1-6 3l-1 6h-8l-1-6a20 20 0 0 1-6-3l-5 4-6-6 4-5a20 20 0 0 1-3-6l-6-1v-8l6-1a20 20 0 0 1 3-6l-4-5 6-6 5 4a20 20 0 0 1 6-3z"/><circle cx="32" cy="32" r="8" fill="#5d4126"/>`),
  S(`<rect x="22" y="4" width="20" height="6" rx="2" fill="#fff"/><path d="M18 14h28l-4 36H22z" fill="#fff" opacity=".9"/><circle cx="32" cy="32" r="8" fill="#ffd34d"/><rect x="20" y="50" width="24" height="8" rx="2" fill="#fff"/>`),
  S(`<path d="M8 56L44 12c6-6 14-4 12 4L18 60z" fill="#fff"/><rect x="2" y="50" width="16" height="8" rx="3" fill="#fff" transform="rotate(-45 10 54)"/>`),
  S(`<path d="M10 18h40M6 30h50M12 42h40M20 54h26" stroke="#fff" stroke-width="6" stroke-linecap="round"/><circle cx="52" cy="12" r="7" fill="#fff"/>`),
  S(`<path d="M2 20h60M2 44h60M20 2v60M44 2v60" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="20" cy="20" r="5" fill="#fff"/><circle cx="44" cy="44" r="5" fill="#fff"/>`),
  S(`<circle cx="32" cy="32" r="12" fill="#fff"/><g stroke="#fff" stroke-width="4" stroke-linecap="round"><path d="M32 2v10M32 52v10M2 32h10M52 32h10M11 11l7 7M46 46l7 7M11 53l7-7M46 18l7-7"/></g>`),
];

export const icon = (name) => (ICONS[name] ? ICONS[name]() : '');
export function hydrateIcons(root = document) {
  root.querySelectorAll('.ico').forEach(el => {
    if (el.dataset.done) return;
    const name = [...el.classList].find(c => c.startsWith('ico-'));
    if (name) { el.innerHTML = icon(name.slice(4)); el.dataset.done = 1; }
  });
}

// Candy gem shapes, one per colour: heart, star, hexagon, diamond, drop.
const GEM_COLS = [['#ff9db3', '#ff3d6b', '#a3123a'], ['#ffe28a', '#ffa41c', '#b55d00'], ['#9dffc6', '#1fc46e', '#0b6b3a'], ['#a8dcff', '#2f7cf0', '#163f9e'], ['#e4c2ff', '#9552ec', '#4f1f99']];
const GEM_PATHS = [
  'M32 56C18 46 6 36 6 22 6 12 14 6 22 6c5 0 8 2 10 6 2-4 5-6 10-6 8 0 16 6 16 16 0 14-12 24-26 34z',
  'M32 4l8.2 16.6 18.3 2.7-13.2 12.9 3.1 18.2L32 45.8 15.6 54.4l3.1-18.2L5.5 23.3l18.3-2.7z',
  'M32 4l24 13.5v29L32 60 8 46.5v-29z',
  'M32 3l27 29-27 29L5 32z',
  'M32 4C40 18 54 28 54 42a22 22 0 0 1-44 0C10 28 24 18 32 4z',
];
const GEM_FACETS = [
  '<path d="M18 14c-5 0-8 4-8 9" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".8"/>',
  '<path d="M32 12l4 9M24 24h-9" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".75"/>',
  '<path d="M32 4v18M8 17.5l14 8M56 17.5l-14 8M22 25.5h20v15H22z" stroke="#fff" stroke-width="2" fill="none" opacity=".45"/><path d="M14 20l10-6" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/>',
  '<path d="M5 32h54M32 3l-11 29 11 29 11-29z" stroke="#fff" stroke-width="2" fill="none" opacity=".45"/><path d="M20 20l7-8" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85"/>',
  '<path d="M20 36c0-6 4-12 8-16" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".8"/>',
];
export const GEM_SVG = GEM_PATHS.map((d, i) => {
  const [a, b, k] = GEM_COLS[i];
  return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="gg${i}" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${k}"/></radialGradient></defs>
  <path d="${d}" fill="${k}" transform="translate(0 3)" opacity=".55"/><path d="${d}" fill="url(#gg${i})" stroke="${k}" stroke-width="2.5" stroke-linejoin="round"/>${GEM_FACETS[i]}</svg>`;
});
ICONS.word = () => S(`<rect x="3" y="14" width="18" height="36" rx="5" fill="#ff5a7a" stroke="#fff" stroke-width="2.5"/><rect x="23" y="14" width="18" height="36" rx="5" fill="#2f7cf0" stroke="#fff" stroke-width="2.5"/><rect x="43" y="14" width="18" height="36" rx="5" fill="#1fc46e" stroke="#fff" stroke-width="2.5"/><text x="12" y="39" font-size="17" font-family="Fredoka,sans-serif" font-weight="700" text-anchor="middle" fill="#fff">W</text><text x="32" y="39" font-size="17" font-family="Fredoka,sans-serif" font-weight="700" text-anchor="middle" fill="#fff">O</text><text x="52" y="39" font-size="17" font-family="Fredoka,sans-serif" font-weight="700" text-anchor="middle" fill="#fff">W</text>`);
export const gemIcon = col => `<span class="gemi">${GEM_SVG[col]}</span>`;
ICONS.clear = () => S(`<rect x="6" y="6" width="52" height="52" rx="12" fill="#3b2a6b" stroke="#fff" stroke-width="3"/><rect x="13" y="13" width="17" height="17" rx="5" fill="#ff5a7a" opacity=".35"/><rect x="34" y="13" width="17" height="17" rx="5" fill="#2f7cf0" opacity=".35"/><rect x="13" y="34" width="17" height="17" rx="5" fill="#1fc46e" opacity=".35"/><path d="M42 33l2.6 6.4 6.4 2.6-6.4 2.6L42 51l-2.6-6.4-6.4-2.6 6.4-2.6z" fill="#ffe17a"/><path d="M22 19l1.5 3.5 3.5 1.5-3.5 1.5L22 29l-1.5-3.5-3.5-1.5 3.5-1.5z" fill="#fff"/>`);
ICONS.help = () => S(`<circle cx="32" cy="32" r="26" fill="#fff"/><path d="M24 25a8 8 0 1 1 12 7c-3 1.8-4 3.4-4 6.5" stroke="#6a3fd1" stroke-width="6.5" fill="none" stroke-linecap="round"/><circle cx="32" cy="48" r="4" fill="#6a3fd1"/>`);
