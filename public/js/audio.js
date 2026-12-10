// Synthesised sound effects and a light generative music loop (Web Audio, no assets).
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];
let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
const state = { sfx: true, music: true };
let musicTimer = null, musicStep = 0, nextNote = 0, theme = 'home';

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp); comp.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = state.sfx ? 0.85 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = state.music ? 0.3 : 0; musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
// ---- unlocking ----
// Browsers start audio suspended until a user gesture, and iOS also mutes Web Audio when
// the ring/silent switch is on unless a media element is playing. So on every gesture we
// resume the context, play a silent buffer, and keep a silent looping <audio> running.
let keepAlive = null;
function silentWav() {
  const n = 4000, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, str) => [...str].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
function onGesture() {
  if (!ensure()) return;
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  try { const b = ctx.createBuffer(1, 1, 22050), src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(0); } catch { /* ignore */ }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* ignore */ }
  if (!keepAlive) { keepAlive = new Audio(silentWav()); keepAlive.loop = true; keepAlive.setAttribute('playsinline', ''); }
  if (keepAlive.paused && !document.hidden) keepAlive.play().catch(() => {});
  if (state.music) Sound.startMusic();
}
if (typeof document !== 'undefined') {
  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(ev, onGesture, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (keepAlive) keepAlive.pause(); if (ctx) ctx.suspend().catch(() => {}); }
    else if (ctx) ctx.resume().catch(() => {});
  });
}
const hz = semi => 440 * Math.pow(2, (semi - 9) / 12); // semitone 0 = C4

function tone(freq, { t = 0, dur = 0.18, type = 'sine', vol = 0.3, attack = 0.005, bus = sfxBus, slide = 0, detune = 0 } = {}) {
  if (!ctx) return;
  const now = ctx.currentTime + t;
  const o = ctx.createOscillator(), gn = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, now); o.detune.value = detune;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), now + dur);
  gn.gain.setValueAtTime(0.0001, now);
  gn.gain.exponentialRampToValueAtTime(vol, now + attack);
  gn.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  o.connect(gn); gn.connect(bus);
  o.start(now); o.stop(now + dur + 0.05);
}
function noise({ t = 0, dur = 0.3, vol = 0.3, freq = 1200, q = 0.8, type = 'lowpass', sweep = 0.3, bus = sfxBus } = {}) {
  if (!ctx) return;
  const now = ctx.currentTime + t;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, now); f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * sweep), now + dur);
  const gn = ctx.createGain(); gn.gain.setValueAtTime(vol, now); gn.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(f); f.connect(gn); gn.connect(bus);
  src.start(now); src.stop(now + dur + 0.05);
}

// ---- music ----
// Two looping themes built from 16th-note steps. Notes are [step, semitone, length].
const kick = t => tone(150, { t, dur: 0.22, type: 'sine', vol: 0.45, slide: 0.25, bus: musicBus });
const snare = t => noise({ t, dur: 0.16, vol: 0.16, freq: 2200, type: 'bandpass', q: 0.7, sweep: 0.6, bus: musicBus });
const hat = (t, v = 0.06) => noise({ t, dur: 0.05, vol: v, freq: 9000, type: 'highpass', sweep: 1, bus: musicBus });
const HOME_CHORDS = [[0, 4, 7], [-5, -1, 2], [-3, 0, 4], [-7, -3, 0], [0, 4, 7], [-5, -1, 2], [-3, 0, 4], [-7, -3, 0]];
const HOME_MEL = [
  [[0, 16, 2], [2, 14, 2], [4, 12, 2], [6, 14, 2], [8, 16, 3], [12, 19, 4]],
  [[0, 19, 2], [2, 17, 2], [4, 14, 2], [6, 11, 2], [8, 14, 4], [12, 7, 4]],
  [[0, 9, 2], [2, 12, 2], [4, 16, 2], [6, 12, 2], [8, 14, 2], [10, 16, 2], [12, 21, 4]],
  [[0, 17, 2], [2, 16, 2], [4, 14, 2], [6, 12, 2], [8, 14, 6]],
  [[0, 24, 3], [3, 23, 1], [4, 21, 2], [6, 19, 2], [8, 16, 2], [10, 19, 2], [12, 16, 4]],
  [[0, 14, 2], [2, 16, 2], [4, 19, 2], [6, 23, 2], [8, 26, 4], [12, 23, 4]],
  [[0, 24, 2], [2, 21, 2], [4, 16, 2], [6, 21, 2], [8, 19, 2], [10, 16, 2], [12, 12, 4]],
  [[0, 14, 2], [2, 12, 2], [4, 9, 2], [6, 11, 2], [8, 12, 8]],
];
const GAME_CHORDS = [[-3, 0, 4, 7], [-7, -3, 0, 4], [0, 4, 7, 11], [-5, -1, 2, 7]];
const THEMES = {
  home: {
    bpm: 116,
    step(i, t) {
      const st = 60 / 116 / 4, bar = Math.floor(i / 16) % 8, b = i % 16, ch = HOME_CHORDS[bar];
      for (const [s0, semi, len] of HOME_MEL[bar]) if (s0 === b) {
        tone(hz(semi), { t, dur: st * len * 0.95, type: 'square', vol: 0.045, attack: 0.01, bus: musicBus });
        tone(hz(semi), { t, dur: st * len * 1.1, type: 'triangle', vol: 0.11, attack: 0.01, bus: musicBus });
      }
      if (b === 0 || b === 6 || b === 8 || b === 14) tone(hz(ch[0] - 12 - (b === 6 || b === 14 ? 0 : 12)), { t, dur: st * 2.2, type: 'triangle', vol: 0.22, bus: musicBus });
      if (b === 4 || b === 12) ch.forEach(s => tone(hz(s + 12), { t, dur: st * 1.6, type: 'triangle', vol: 0.05, bus: musicBus }));
      if (b === 0 || b === 8) kick(t);
      if (b === 4 || b === 12) snare(t);
      if (b % 2 === 0) hat(t, b % 4 === 2 ? 0.07 : 0.035);
    },
  },
  game: {
    bpm: 92,
    step(i, t) {
      const st = 60 / 92 / 4, bar = Math.floor(i / 16) % 4, b = i % 16, ch = GAME_CHORDS[bar];
      if (b === 0) ch.forEach(s => tone(hz(s), { t, dur: st * 15, type: 'sine', vol: 0.08, attack: 0.35, bus: musicBus }));
      if (b % 2 === 0) { const s = ch[(b / 2 + bar) % 4] + 24; tone(hz(s), { t, dur: 0.3, type: 'triangle', vol: b % 4 === 0 ? 0.08 : 0.045, bus: musicBus }); }
      if (b === 0 || b === 10) tone(hz(ch[0] - 12), { t, dur: st * 5, type: 'triangle', vol: 0.14, bus: musicBus });
      if (b === 0) tone(120, { t, dur: 0.18, type: 'sine', vol: 0.18, slide: 0.3, bus: musicBus });
      if (b % 4 === 2) hat(t, 0.025);
    },
  },
};

export const Sound = {
  unlock() { onGesture(); },
  debug() { return { ctx: ctx ? ctx.state : 'none', music: !!musicTimer, keepAlive: keepAlive ? !keepAlive.paused : false, state }; },
  setSfx(on) { state.sfx = on; if (sfxBus) sfxBus.gain.value = on ? 0.85 : 0; },
  setMusic(on) { state.music = on; if (musicBus) musicBus.gain.value = on ? 0.3 : 0; if (!on) this.stopMusic(); else if (ctx) this.startMusic(); },
  select(i) { if (!ensure()) return; const s = PENTA[Math.min(i, PENTA.length - 1)] + 12; tone(hz(s), { type: 'triangle', dur: 0.16, vol: 0.28 }); tone(hz(s + 12), { type: 'sine', dur: 0.1, vol: 0.08 }); },
  deselect() { if (!ensure()) return; tone(hz(7), { type: 'triangle', dur: 0.08, vol: 0.12, slide: 0.8 }); },
  invalid() { if (!ensure()) return; tone(160, { type: 'square', dur: 0.12, vol: 0.08 }); tone(120, { t: 0.08, type: 'square', dur: 0.16, vol: 0.08 }); },
  word(len) {
    if (!ensure()) return;
    const base = 12 + Math.min(len, 8);
    [0, 4, 7, 12].forEach((s, i) => tone(hz(base + s), { t: i * 0.05, type: 'triangle', dur: 0.32, vol: 0.18 }));
    noise({ dur: 0.2, vol: 0.08, freq: 6000, type: 'highpass', sweep: 1 });
  },
  pop(n = 0) { if (!ensure()) return; tone(hz(24 + (n % 5) * 2), { type: 'sine', dur: 0.08, vol: 0.12, slide: 1.6 }); },
  rocket() { if (!ensure()) return; noise({ dur: 0.45, vol: 0.35, freq: 400, type: 'bandpass', q: 2, sweep: 8 }); tone(300, { type: 'sawtooth', dur: 0.35, vol: 0.06, slide: 4 }); },
  bomb() { if (!ensure()) return; noise({ dur: 0.7, vol: 0.6, freq: 900, sweep: 0.08 }); tone(90, { type: 'sine', dur: 0.5, vol: 0.5, slide: 0.4 }); },
  prism() { if (!ensure()) return; for (let i = 0; i < 8; i++) tone(hz(24 + PENTA[i]), { t: i * 0.035, type: 'sine', dur: 0.25, vol: 0.12 }); noise({ dur: 0.5, vol: 0.1, freq: 8000, type: 'highpass', sweep: 1 }); },
  power() { if (!ensure()) return; this.bomb(); [0, 7, 12, 19, 24].forEach((s, i) => tone(hz(12 + s), { t: 0.05 + i * 0.06, type: 'sawtooth', dur: 0.4, vol: 0.06 })); },
  special() { if (!ensure()) return; [0, 7, 12, 19].forEach((s, i) => tone(hz(24 + s), { t: i * 0.04, type: 'sine', dur: 0.3, vol: 0.12 })); },
  ice() { if (!ensure()) return; noise({ dur: 0.18, vol: 0.18, freq: 5000, type: 'highpass', sweep: 1 }); tone(hz(36), { dur: 0.1, vol: 0.06, type: 'triangle' }); },
  thud() { if (!ensure()) return; tone(110, { type: 'sine', dur: 0.15, vol: 0.25, slide: 0.6 }); noise({ dur: 0.12, vol: 0.12, freq: 600 }); },
  land() { if (!ensure()) return; tone(220, { type: 'sine', dur: 0.05, vol: 0.05, slide: 0.7 }); },
  relic() { if (!ensure()) return; [0, 4, 7, 11, 14].forEach((s, i) => tone(hz(19 + s), { t: i * 0.07, type: 'sine', dur: 0.4, vol: 0.14 })); },
  coin() { if (!ensure()) return; tone(hz(31), { type: 'square', dur: 0.07, vol: 0.06 }); tone(hz(36), { t: 0.07, type: 'square', dur: 0.2, vol: 0.06 }); },
  star(i) { if (!ensure()) return; tone(hz(19 + i * 5), { type: 'triangle', dur: 0.5, vol: 0.2 }); tone(hz(31 + i * 5), { t: 0.05, type: 'sine', dur: 0.4, vol: 0.08 }); },
  click() { if (!ensure()) return; tone(hz(19), { type: 'triangle', dur: 0.05, vol: 0.1 }); },
  shuffle() { if (!ensure()) return; for (let i = 0; i < 6; i++) tone(hz(12 + PENTA[(i * 3) % 8]), { t: i * 0.05, type: 'triangle', dur: 0.12, vol: 0.08 }); },
  tick() { if (!ensure()) return; tone(hz(28), { type: 'square', dur: 0.04, vol: 0.05 }); },
  win() { if (!ensure()) return; [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(hz(12 + s), { t: i * 0.09, type: 'triangle', dur: 0.5, vol: 0.16 })); [0, 4, 7].forEach(s => tone(hz(12 + s), { t: 0.7, dur: 1.2, type: 'sine', vol: 0.1 })); },
  lose() { if (!ensure()) return; [7, 4, 0, -5].forEach((s, i) => tone(hz(12 + s), { t: i * 0.18, type: 'triangle', dur: 0.4, vol: 0.14 })); },
  praise() { if (!ensure()) return; [12, 16, 19, 24].forEach((s, i) => tone(hz(12 + s), { t: i * 0.05, type: 'sine', dur: 0.35, vol: 0.12 })); },
  match(n) {
    if (!ensure()) return;
    for (let i = 0; i < Math.min(n, 9); i++) tone(hz(19 + PENTA[i % PENTA.length]), { t: i * 0.035, type: 'sine', dur: 0.14, vol: 0.12, slide: 1.25 });
    noise({ dur: 0.12, vol: 0.06, freq: 7000, type: 'highpass', sweep: 1 });
  },
  // Pick the music theme: 'home' (title + map) or 'game' (levels)
  music(name) {
    if (theme === name) return;
    theme = name; musicStep = 0;
    if (ctx) nextNote = ctx.currentTime + 0.12;
  },
  startMusic() {
    if (!state.music || !ctx || musicTimer) return;
    nextNote = ctx.currentTime + 0.1; musicStep = 0;
    musicTimer = setInterval(() => {
      if (!ctx || ctx.state !== 'running') return;
      if (nextNote < ctx.currentTime - 0.2) nextNote = ctx.currentTime + 0.05;
      while (nextNote < ctx.currentTime + 0.2) {
        const T = THEMES[theme];
        T.step(musicStep, nextNote - ctx.currentTime);
        musicStep++;
        nextNote += 60 / T.bpm / 4;
      }
    }, 40);
  },
  stopMusic() { clearInterval(musicTimer); musicTimer = null; },
};
