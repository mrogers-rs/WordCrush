// "How to play" carousel: swipeable illustrated tips (opened from the title and map screens).
import { openModal, esc } from './ui.js';
import { Store } from './store.js';
import { ICONS, GEM_SVG } from './icons.js';
import { Sound } from './audio.js';
import { MATCH_SPECIAL, WORD_SPECIAL } from './engine.js';

// --- tiny static tiles for the illustrations ---
const gem = (c, o = {}) => `<div class="tile gem ${o.sp ? '' : 'plain'} col${c}${o.sp ? ' sp-' + o.sp : ''}${o.cls ? ' ' + o.cls : ''}" style="${o.d != null ? `--dl:${o.d}s` : ''}"><div class="face"><div class="fx"></div><span class="gm">${GEM_SVG[c]}</span>${o.sp === 'rh' ? `<span class="badge">${ICONS.rocket()}</span>` : o.sp === 'bomb' ? `<span class="badge">${ICONS.bomb()}</span>` : ''}</div>${o.ice ? '<div class="ice"></div>' : ''}${o.stand ? `<b class="stand htp-stand" style="--dl:${o.d}s">${o.stand}</b>` : ''}</div>`;
const let_ = (ch, c, o = {}) => `<div class="tile letter col${c}${o.cls ? ' ' + o.cls : ''}" style="${o.d != null ? `--dl:${o.d}s` : ''}"><div class="face"><span class="ch">${ch}</span></div>${o.ice ? '<div class="ice"></div>' : ''}</div>`;
const crate = (o = {}) => `<div class="tile crate hp1${o.cls ? ' ' + o.cls : ''}"><div class="face"></div></div>`;
const row = (...t) => `<div class="htp-row">${t.join('')}</div>`;
const sel = (i) => ({ cls: 'hsel', d: i * 0.3 });

const SLIDES = [
  {
    title: 'Clear the Board',
    text: 'Your goal: <b>clear every tile</b> before you run out of moves. Cleared tiles are gone for good — the rest fall down and empty columns slide together.',
    art: `<div class="htp-grid htp-fade">${row(gem(0), let_('C', 3), gem(2))}${row(let_('A', 1), gem(0), let_('T', 4))}${row(gem(2), gem(2), gem(0))}</div>`,
  },
  {
    title: 'Match Gems',
    text: 'Drag through <b>3 or more touching gems</b> of the same colour. Diagonals count! Release to clear them.',
    art: `<div class="htp-grid chain">${row(gem(0, sel(0)), gem(2), gem(3))}${row(gem(1), gem(0, sel(1)), gem(0, sel(2)))}${row(gem(3), gem(1), gem(2))}</div>`,
  },
  {
    title: 'Spell Words',
    text: 'Letter blocks are cleared by <b>spelling real words</b> of 3+ letters — in any colours, in any direction. Tap tiles one by one or drag.',
    art: `<div class="htp-grid chain">${row(let_('C', 0, sel(0)), gem(2), let_('S', 3))}${row(gem(1), let_('A', 1, sel(1)), let_('T', 3, sel(2)))}${row(let_('O', 4), gem(0), gem(2))}</div><div class="htp-word">CAT</div>`,
  },
  {
    title: 'Gems Are Wild Letters',
    text: 'Short a letter? <b>Gems can stand in for any letters</b> in a word — you just need at least one real letter. The gem shows the letter it became.',
    art: `<div class="htp-grid chain">${row(let_('A', 1, sel(0)), let_('M', 0, sel(1)), gem(3, { ...sel(2), stand: 'U' }), gem(2, { ...sel(3), stand: 'S' }), let_('E', 4, sel(4)))}</div><div class="htp-word">AMUSE <small>2 gems as letters!</small></div>`,
  },
  {
    title: 'Words Splash',
    text: 'A word also hits <b>all 8 tiles around it</b>: it thaws frozen tiles, breaks crates, cuts vines and lifts fog. Matches only hit the 4 sides.',
    art: `<div class="htp-grid chain">${row(gem(3, { ice: 1, cls: 'hthaw' }), crate({ cls: 'hshake' }), gem(1, { ice: 1, cls: 'hthaw' }))}${row(let_('S', 2, sel(0)), let_('U', 0, sel(1)), let_('N', 4, sel(2)))}${row(gem(0), gem(2, { ice: 1, cls: 'hthaw' }), crate({ cls: 'hshake' }))}</div>`,
  },
  {
    title: 'Build Specials',
    text: `Big moves leave a special behind: match <b>${MATCH_SPECIAL.rocket}</b> gems or spell <b>${WORD_SPECIAL.rocket}</b> letters for a <b>Rocket</b>, <b>${MATCH_SPECIAL.bomb}</b> / <b>${WORD_SPECIAL.bomb}</b> for a <b>Bomb</b>, <b>${MATCH_SPECIAL.prism}</b> / <b>${WORD_SPECIAL.prism}</b> for a <b>Prism</b> that clears a whole colour.`,
    art: `<div class="htp-grid">${row(gem(3, { sp: 'rh', cls: 'hpulse' }), gem(1, { sp: 'bomb', cls: 'hpulse' }), gem(4, { sp: 'prism', cls: 'hpulse' }))}</div><div class="htp-labels"><span>Rocket</span><span>Bomb</span><span>Prism</span></div>`,
  },
  {
    title: 'Fire Specials',
    text: '<b>Tap a special twice</b> to fire it — or include it in a match or word. Rockets clear a row or column, Bombs blast around them. Combine two for a super blast!',
    art: `<div class="htp-grid htp-blast">${row(gem(0), gem(2), gem(1), gem(4))}${row(let_('R', 2, { cls: 'hbeam' }), gem(3, { sp: 'rh', cls: 'hbeam hpulse' }), gem(0, { cls: 'hbeam' }), let_('E', 1, { cls: 'hbeam' }))}${row(gem(4), let_('A', 0), gem(2), gem(3))}</div>`,
  },
  {
    title: 'Never Stuck',
    text: 'When only <b>1 or 2 gems</b> of a colour are left, you can clear them on their own. No moves at all? The board <b>shuffles for free</b>, and the last stuck letters melt into gems.',
    art: `<div class="htp-grid chain">${row(gem(4, sel(0)), gem(4, sel(1)), `<div class="tile ghost"></div>`)}${row(gem(1), let_('Q', 3), gem(2))}</div>`,
  },
  {
    title: 'Stars & Boosters',
    text: 'Finish with <b>moves to spare</b> to earn up to 3 stars. In a tight spot, use boosters: <b>Hammer</b> smashes a tile, <b>Shuffle</b> mixes the board, <b>Swap</b> trades two tiles and <b>Wild Star</b> makes any tile wild.',
    art: `<div class="htp-icons"><span class="ico">${ICONS.star()}</span><span class="ico">${ICONS.star()}</span><span class="ico">${ICONS.star()}</span></div><div class="htp-icons small"><span class="ico">${ICONS.hammer()}</span><span class="ico">${ICONS.shuffle()}</span><span class="ico">${ICONS.swap()}</span><span class="ico">${ICONS.wild()}</span></div>`,
  },
];

export function openHowTo({ onClose, first = false } = {}) {
  Sound.click();
  const m = openModal(`<h2>${first ? `Hi, ${esc(Store.s.player.name)}!` : 'How to Play'}</h2>${first ? '<p class="htp-intro">Here is how to play. Swipe through the tips.</p>' : ''}
    <div class="htp"><div class="htp-track">${SLIDES.map((s, i) => `<section class="htp-slide" data-i="${i}"><div class="htp-art">${s.art}</div><h3>${s.title}</h3><p>${s.text}</p></section>`).join('')}</div></div>
    <div class="htp-dots">${SLIDES.map((_, i) => `<button data-dot="${i}" aria-label="Tip ${i + 1}"></button>`).join('')}</div>
    <div class="row"><button class="btn btn-ghost btn-sm htp-prev" style="color:#6b5a82;box-shadow:inset 0 0 0 2px #e2d3f5">Back</button><button class="btn btn-primary btn-sm htp-next">Next</button></div>`, { cls: 'htp-modal', onClose });
  const el = m.el, track = el.querySelector('.htp-track'), prev = el.querySelector('.htp-prev'), next = el.querySelector('.htp-next');
  let i = 0;
  const go = (k, sound = true) => {
    i = Math.max(0, Math.min(SLIDES.length - 1, k));
    track.style.transform = `translateX(${-i * 100}%)`;
    el.querySelectorAll('.htp-slide').forEach((s, j) => s.classList.toggle('on', j === i));
    el.querySelectorAll('[data-dot]').forEach((d, j) => d.classList.toggle('on', j === i));
    prev.style.visibility = i ? 'visible' : 'hidden';
    next.textContent = i === SLIDES.length - 1 ? "Let's Play!" : 'Next';
    if (sound) Sound.select(i);
  };
  prev.onclick = () => go(i - 1);
  next.onclick = () => { if (i === SLIDES.length - 1) { Sound.click(); m.close(); } else go(i + 1); };
  el.querySelectorAll('[data-dot]').forEach(d => d.onclick = () => go(+d.dataset.dot));
  // swipe
  const box = el.querySelector('.htp');
  let x0 = null, dx = 0;
  box.addEventListener('pointerdown', e => { x0 = e.clientX; dx = 0; track.style.transition = 'none'; box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', e => { if (x0 == null) return; dx = e.clientX - x0; track.style.transform = `translateX(calc(${-i * 100}% + ${dx}px))`; });
  const end = () => { if (x0 == null) return; x0 = null; track.style.transition = ''; if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1)); else go(i, false); };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  addEventListener('keydown', function key(e) {
    if (!el.isConnected) { removeEventListener('keydown', key); return; }
    if (e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowLeft') go(i - 1);
  });
  go(0, false);
  return m;
}
