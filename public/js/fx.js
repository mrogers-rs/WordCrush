// Full-screen particle canvas: bursts, sparkles, confetti and screen shake.
const canvas = document.getElementById('fx');
const ctx = canvas.getContext('2d');
let parts = [];
let running = false;
let dpr = 1;
export const TILE_COLORS = ['#ff4f74', '#ffb52e', '#2fd07a', '#3d8dff', '#a86bff'];

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
}
addEventListener('resize', resize); resize();

function loop() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const now = performance.now();
  parts = parts.filter(p => now - p.born < p.life);
  for (const p of parts) {
    const k = (now - p.born) / p.life;
    p.vx *= p.drag; p.vy = p.vy * p.drag + p.g;
    p.x += p.vx; p.y += p.vy; p.rot += p.vr;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - Math.pow(k, 2));
    ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    const s = p.size * (p.shape === 'spark' ? 1 - k : 1);
    ctx.fillStyle = p.color;
    if (p.shape === 'rect') ctx.fillRect(-s / 2, -s / 4, s, s / 2);
    else if (p.shape === 'star') { drawStar(s); }
    else if (p.shape === 'ring') { ctx.strokeStyle = p.color; ctx.lineWidth = 3 * (1 - k); ctx.beginPath(); ctx.arc(0, 0, s * (0.3 + k * 1.4), 0, Math.PI * 2); ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(0, 0, s / 2, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  if (parts.length) requestAnimationFrame(loop); else { running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
}
function drawStar(s) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.22 : s * 0.5, a = (i * Math.PI) / 5 - Math.PI / 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  ctx.closePath(); ctx.fill();
}
function add(p) {
  parts.push({ born: performance.now(), life: 700, drag: 0.94, g: 0.25, vr: 0, rot: 0, shape: 'dot', size: 8, ...p });
  if (parts.length > 900) parts.splice(0, parts.length - 900);
  if (!running) { running = true; requestAnimationFrame(loop); }
}

export const FX = {
  burst(x, y, color, n = 12, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (2 + Math.random() * 5) * power;
      add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, color, size: 5 + Math.random() * 7, life: 500 + Math.random() * 400, shape: Math.random() < 0.3 ? 'star' : 'dot' });
    }
    add({ x, y, vx: 0, vy: 0, g: 0, color: '#fff', size: 30, life: 380, shape: 'ring' });
  },
  sparkle(x, y, n = 8, color = '#fff') {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 3;
      add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0, drag: 0.92, color, size: 8 + Math.random() * 8, life: 600, shape: 'star', vr: 0.1 });
    }
  },
  trail(x, y, color) { add({ x, y, vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 2, g: 0, color, size: 6 + Math.random() * 6, life: 350, shape: 'spark' }); },
  confetti(n = 140) {
    const colors = [...TILE_COLORS, '#fff', '#ffe17a'];
    for (let i = 0; i < n; i++) {
      add({ x: innerWidth * Math.random(), y: -20 - Math.random() * innerHeight * 0.4, vx: (Math.random() - 0.5) * 4, vy: 2 + Math.random() * 4, g: 0.06, drag: 0.995, color: colors[i % colors.length], size: 8 + Math.random() * 8, life: 3200 + Math.random() * 1500, shape: 'rect', vr: (Math.random() - 0.5) * 0.3, rot: Math.random() * 6 });
    }
  },
  fountain(x, y, n = 40) {
    const colors = [...TILE_COLORS, '#ffe17a'];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.4, v = 6 + Math.random() * 8;
      add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.3, drag: 0.98, color: colors[i % colors.length], size: 7 + Math.random() * 6, life: 1400, shape: Math.random() < 0.5 ? 'star' : 'rect', vr: 0.2 });
    }
  },
  shake(el, amt = 8, dur = 300) {
    if (!el || !el.animate) return;
    const k = [];
    for (let i = 0; i < 6; i++) k.push({ transform: `translate(${(Math.random() - 0.5) * amt}px, ${(Math.random() - 0.5) * amt}px)` });
    k.push({ transform: 'none' });
    el.animate(k, { duration: dur, easing: 'ease-out' });
  },
};
