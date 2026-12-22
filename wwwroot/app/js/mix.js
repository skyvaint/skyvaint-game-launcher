// Sounds to work, play or sleep by, mixed by you. All of them are made here from noise and tones, so there is nothing to
// download and they never repeat in the same way. They stop with the ambience: when a game starts or the window goes away.
import { store, save, changed } from './store.js';
import { on } from './host.js';

export const SOUNDS = [['rain', 'Rain', 'drop'], ['thunder', 'Thunder', 'bolt'], ['wind', 'Wind', 'wind'], ['sea', 'Sea', 'waves'], ['stream', 'Stream', 'waves'], ['fire', 'Fire', 'flame'], ['crickets', 'Crickets', 'moon'], ['birds', 'Birds', 'bird'], ['train', 'Night train', 'next'], ['fan', 'Fan', 'reload'], ['brown', 'Deep noise', 'sound'], ['white', 'White noise', 'sound'], ['space', 'Space', 'aurora'], ['vinyl', 'Old record', 'disc']];
export const BLENDS = [['Rainy night', { rain: 0.7, thunder: 0.4, wind: 0.2 }], ['Campfire', { fire: 0.8, crickets: 0.35, wind: 0.15 }], ['By the sea', { sea: 0.8, wind: 0.2, birds: 0.15 }], ['Deep focus', { brown: 0.7 }], ['Forest', { birds: 0.5, stream: 0.5, wind: 0.2 }], ['Sleeper train', { train: 0.7, rain: 0.35 }], ['Orbit', { space: 0.8, brown: 0.15 }], ['Record store', { vinyl: 0.6, rain: 0.3 }]];
let c = null, out = null, noise = null, brownN = null, live = new Map(), away = false, held = false, stopper = 0;
const X = () => store.own.mix, R = Math.random;
function buffers() {
  const n = c.sampleRate * 6; noise = c.createBuffer(2, n, c.sampleRate); brownN = c.createBuffer(2, n, c.sampleRate);
  for (let h = 0; h < 2; h++) { const a = noise.getChannelData(h), b = brownN.getChannelData(h); let l = 0; for (let i = 0; i < n; i++) { const w = R() * 2 - 1; a[i] = w * 0.5; l = (l + 0.02 * w) / 1.02; b[i] = l * 3.2; } const f = 4000; for (const d of [a, b]) for (let i = 0; i < f; i++) d[i] = d[i] * (i / f) + d[n - f + i] * (1 - i / f); }
}
// One sound: its parts, and little events now and then.
function kit(g) {
  const c = g.context; // its own: the shared one may be gone while the last sounds fade
  const made = [], timers = new Set(); let dead = false;
  const k = {
    noise(type, f, q, v, brown) { const s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = brown ? brownN : noise; s.loop = true; s.loopStart = 0.1; s.loopEnd = 5.9; b.type = type; b.frequency.value = f; b.Q.value = q; a.gain.value = v; s.connect(b); b.connect(a); a.connect(g); s.start(0, R() * 5); made.push(s); return { b, a }; },
    wave(param, hz, depth) { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = hz; a.gain.value = depth; o.connect(a); a.connect(param); o.start(); made.push(o); },
    tone(type, f, v) { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = f; a.gain.value = v; o.connect(a); a.connect(g); o.start(); made.push(o); return { o, a }; },
    every(lo, hi, fn) { const go = () => { if (dead) return; fn(c.currentTime + 0.03); const t = setTimeout(() => { timers.delete(t); go(); }, (lo + R() * (hi - lo)) * 1000); timers.add(t); }; const t = setTimeout(() => { timers.delete(t); go(); }, R() * lo * 1000); timers.add(t); },
    puff(t, len, type, f, q, v, pan = 0, brown) { const s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(), p = c.createStereoPanner(); s.buffer = brown ? brownN : noise; b.type = type; b.frequency.value = f; b.Q.value = q; p.pan.value = pan; a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(v, t + Math.min(0.02, len * 0.2)); a.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(b); b.connect(a); a.connect(p); p.connect(g); s.start(t, R() * 4, len + 0.1); return b; },
    chirp(t, len, f0, f1, v, pan) { const o = c.createOscillator(), a = c.createGain(), p = c.createStereoPanner(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); p.pan.value = pan; a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(v, t + len * 0.2); a.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(a); a.connect(p); p.connect(g); o.start(t); o.stop(t + len + 0.05); },
    end() { dead = true; timers.forEach(clearTimeout); for (const x of made) try { x.stop(); x.disconnect(); } catch { /* already over */ } g.disconnect(); },
  };
  return k;
}
const MAKE = {
  rain(k) { k.noise('highpass', 1400, 0.4, 0.3); const l = k.noise('bandpass', 700, 0.5, 0.22); k.wave(l.a.gain, 0.07, 0.07); k.every(0.03, 0.16, (t) => k.puff(t, 0.03 + R() * 0.04, 'bandpass', 1800 + R() * 4200, 5, 0.12 * R() + 0.02, R() * 1.6 - 0.8)); },
  thunder(k) { k.every(14, 48, (t) => { const p = R() - 0.5; for (let i = 0; i < 4; i++) { const b = k.puff(t + i * (0.15 + R() * 0.5), 2.5 + R() * 3.5, 'lowpass', 240 - i * 34, 0.6, 1.5 / (i + 1), p, true); b.frequency.setTargetAtTime(60, t + 0.4, 1.4); } }); },
  wind(k) { const a = k.noise('bandpass', 420, 1.1, 0.85, true), b = k.noise('bandpass', 900, 3.5, 0.07); k.wave(a.b.frequency, 0.06, 210); k.wave(a.a.gain, 0.045, 0.42); k.wave(b.b.frequency, 0.09, 420); k.wave(b.a.gain, 0.05, 0.05); },
  sea(k) { const a = k.noise('lowpass', 620, 0.4, 0.9, true), b = k.noise('highpass', 1800, 0.3, 0.07); k.wave(a.a.gain, 0.085, 0.6); k.wave(b.a.gain, 0.085, 0.07); k.wave(a.b.frequency, 0.085, 260); },
  stream(k) { k.noise('bandpass', 1500, 0.8, 0.14); k.noise('lowpass', 500, 0.5, 0.3, true); k.every(0.04, 0.14, (t) => { const f = 500 + R() * 900; k.chirp(t, 0.05 + R() * 0.06, f, f * (1.3 + R() * 0.5), 0.035, R() * 1.4 - 0.7); }); },
  fire(k) { const a = k.noise('lowpass', 260, 0.5, 0.75, true); k.wave(a.a.gain, 0.4, 0.16); k.noise('bandpass', 1100, 0.6, 0.025); k.every(0.05, 0.55, (t) => k.puff(t, 0.012 + R() * 0.03, 'bandpass', 900 + R() * 3600, 2, 0.35 * R() ** 2 + 0.03, R() * 1.2 - 0.6)); },
  crickets(k) { [[4300, -0.5], [4750, 0.45], [3950, 0.1]].forEach(([f, p], i) => k.every(0.7 + i * 0.3, 1.5 + i * 0.6, (t) => { for (let j = 0; j < 4; j++) k.chirp(t + j * 0.055, 0.035, f, f * 1.01, 0.05, p); })); },
  birds(k) { k.every(1.6, 6.5, (t) => { const f = 1900 + R() * 2200, p = R() * 1.6 - 0.8, n = 2 + (R() * 5 | 0); for (let i = 0; i < n; i++) k.chirp(t + i * (0.09 + R() * 0.07), 0.06 + R() * 0.09, f * (0.9 + R() * 0.3), f * (0.85 + R() * 0.55), 0.06, p); }); },
  train(k) { const a = k.noise('lowpass', 210, 0.6, 1.1, true); k.wave(a.a.gain, 0.12, 0.2); k.every(1.32, 1.34, (t) => { for (const d of [0, 0.17, 0.62, 0.79]) k.puff(t + d, 0.09, 'lowpass', 320, 1.5, 0.6, d < 0.5 ? -0.2 : 0.2, true); }); },
  fan(k) { const a = k.noise('lowpass', 480, 0.4, 0.8, true); k.wave(a.a.gain, 7.5, 0.05); k.tone('sine', 118, 0.018); },
  brown(k) { k.noise('lowpass', 420, 0.3, 1.1, true); },
  white(k) { k.noise('lowpass', 9000, 0.1, 0.24); },
  space(k) { for (const [f, h] of [[55, 0.031], [82.4, 0.043], [110, 0.027], [164.8, 0.019]]) { const a = k.tone('sine', f, 0.07); k.wave(a.a.gain, h, 0.05); k.wave(a.o.detune, h * 2.3, 9); } const b = k.noise('bandpass', 300, 1.4, 0.2, true); k.wave(b.b.frequency, 0.02, 180); },
  vinyl(k) { k.noise('bandpass', 3200, 0.4, 0.02); k.noise('lowpass', 90, 0.6, 0.3, true); k.every(0.05, 0.6, (t) => k.puff(t, 0.006 + R() * 0.01, 'highpass', 2200, 0.7, 0.18 * R() + 0.03, R() - 0.5)); },
};
export const playing = () => X().on && Object.values(X().sounds).some((v) => v > 0);
export function apply() {
  const x = X(), yes = x.on && !away && !held && (!x.stop || Date.now() < x.stop), want = yes ? Object.entries(x.sounds).filter(([k, v]) => v > 0 && MAKE[k]) : [];
  if (x.on && x.stop && Date.now() >= x.stop) { x.on = false; x.stop = 0; save(); dispatchEvent(new Event('mixed')); }
  clearTimeout(stopper); if (yes && x.stop) stopper = setTimeout(apply, Math.min(2e9, x.stop - Date.now() + 50));
  if (!want.length && !live.size) return; if (!c) { try { c = new AudioContext({ latencyHint: 'playback' }); } catch { return; } out = c.createGain(); out.connect(c.destination); buffers(); } if (c.state === 'suspended') c.resume().catch(() => {});
  out.gain.setTargetAtTime(x.level * Math.min(1, (store.cfg.sound.master ?? 0.6) * 1.5), c.currentTime, 0.2);
  for (const [k, v] of want) { let l = live.get(k); if (!l) { const g = c.createGain(); g.gain.value = 0; g.connect(out); l = { g, k: kit(g) }; MAKE[k](l.k); live.set(k, l); } l.g.gain.setTargetAtTime(v * v, c.currentTime, 0.5); }
  for (const [k, l] of [...live]) if (!want.some((w) => w[0] === k)) { live.delete(k); l.g.gain.setTargetAtTime(0, c.currentTime, 0.4); setTimeout(() => l.k.end(), 2200); }
  if (!want.length) { const old = c; c = null; setTimeout(() => old.close().catch(() => {}), 2600); }
}
const tell = () => { save(); apply(); dispatchEvent(new Event('mixed')); };
export function set(k, v) { const s = X().sounds; if (v > 0.01) s[k] = v; else delete s[k]; if (v > 0.01) X().on = true; tell(); }
export function blend(l) { X().sounds = { ...l }; X().on = true; tell(); }
export function power(yes) { X().on = yes; if (yes && !Object.keys(X().sounds).length) X().sounds = { ...BLENDS[0][1] }; if (!yes) X().stop = 0; tell(); }
export function sleep(min) { X().stop = min ? Date.now() + min * 60000 : 0; if (min) X().on = true; tell(); }
export const quiet = (yes) => { held = yes; apply(); };
on('mode', (m) => { away = m.mode === 'hidden'; if (store.cfg.skyvaint?.mix) apply(); });
