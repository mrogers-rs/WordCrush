// Modal dialogs, toasts and small DOM helpers.
import { hydrateIcons, icon } from './icons.js';
import { Sound } from './audio.js';
import { display } from './letters.js';

export const $ = (s, r = document) => r.querySelector(s);
export const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = n => Math.round(n).toLocaleString('en-US');

let stack = [];
export function openModal(html, { onClose, closable = true, cls = '' } = {}) {
  const back = h(`<div class="modal-back"><div class="modal ${cls}">${closable ? '<button class="modal-close" data-close>✕</button>' : ''}${html}</div></div>`);
  document.getElementById('modals').appendChild(back);
  hydrateIcons(back);
  const m = back.querySelector('.modal');
  let closed = false;
  const close = (val) => {
    if (closed) return; closed = true;
    m.classList.add('out');
    back.style.transition = 'opacity .2s'; back.style.opacity = 0;
    setTimeout(() => back.remove(), 200);
    stack = stack.filter(x => x !== api);
    if (onClose) onClose(val);
  };
  back.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) { Sound.click(); close(); }
    else if (e.target === back && closable) close();
  });
  const api = { el: m, close };
  stack.push(api);
  return api;
}
export const closeAll = () => [...stack].forEach(m => m.close());
export const modalOpen = () => stack.length > 0;

export function toast(msg, ico = '') {
  const t = h(`<div class="toast">${ico ? `<span class="ico">${icon(ico)}</span>` : ''}<span>${msg}</span></div>`);
  document.getElementById('toasts').appendChild(t);
  setTimeout(() => t.remove(), 2500);
}
export const letterTiles = (word, col = null) => [...word.replace(/qu/g, 'q')].map((ch, i) => `<span class="lt col${col ?? i % 5}">${display(ch)}</span>`).join('');
export function confirmBox(title, text, yes = 'OK', no = 'Cancel') {
  return new Promise(res => {
    const m = openModal(`<h2>${title}</h2><p>${text}</p><div class="row"><button class="btn btn-ghost btn-sm" style="color:#6b5a82;box-shadow:inset 0 0 0 2px #e2d3f5" data-no>${no}</button><button class="btn btn-primary btn-sm" data-yes>${yes}</button></div>`, { onClose: v => res(!!v) });
    m.el.querySelector('[data-yes]').onclick = () => m.close(true);
    m.el.querySelector('[data-no]').onclick = () => m.close(false);
  });
}
