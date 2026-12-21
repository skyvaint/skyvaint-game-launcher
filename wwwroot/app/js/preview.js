// Listening to something before you use it: one sound at a time for the whole page, its waveform, and what it does to the
// light: while it plays, the planet, the ring and the field move with it. Roblox's library, Media and the soundboard use it.
import { store, save } from './store.js';
import { sound } from './sound.js';
import { fx } from './fx.js';
import { $, el, esc, icon, toast, clamp } from './ui.js';

let audio = null, ctx = null, an = null, raf = 0, waveData = null; const tell = new Set(), freq = new Uint8Array(1024);
const say = () => tell.forEach((f) => f());
export const bands = new Float32Array(56); // how loud each part of the sound is now, low to high, 0 to 1

function ready() {
  if (audio) return; audio = new Audio(); audio.crossOrigin = 'anonymous'; audio.preload = 'auto'; audio.volume = volume();
  for (const t of ['play', 'pause', 'ended', 'loadedmetadata', 'durationchange']) audio.addEventListener(t, () => { if (t === 'play') run(); if (t === 'pause' || t === 'ended') hush(); say(); });
  audio.addEventListener('error', () => { if (!preview.item || !audio.src) return; preview.error = 'This file can\u2019t be played here.'; preview.busy = false; say(); });
}
// The analyser is made on the first play: a page may only make sound after a click anyway.
function tap() { if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; } try { ctx = new AudioContext(); an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.78; ctx.createMediaElementSource(audio).connect(an); an.connect(ctx.destination); waveData = new Uint8Array(an.fftSize); } catch { an = null; } }
function run() { sound.hold(true); if (!raf) raf = requestAnimationFrame(step); }
function hush() { cancelAnimationFrame(raf); raf = 0; sound.hold(false); fx.level(0); bands.fill(0); }
function step() {
  raf = requestAnimationFrame(step); if (an) {
    an.getByteFrequencyData(freq); const n = bands.length; let sum = 0;
    for (let i = 0; i < n; i++) { const a = Math.floor(2 * 380 ** (i / n)), b = Math.max(a + 1, Math.floor(2 * 380 ** ((i + 1) / n))); let m = 0; for (let k = a; k < b && k < 1024; k++) m = Math.max(m, freq[k]); const v = (m / 255) ** 1.6; bands[i] += (v - bands[i]) * (v > bands[i] ? 0.6 : 0.2); sum += bands[i]; }
    fx.level(Math.min(1, (sum / n) * 2.1));
  } say();
}
const volume = () => store.own.media?.volume ?? 0.8;

export const preview = {
  item: null, busy: false, error: '', need: '',
  get playing() { return !!audio && !audio.paused && !audio.ended; }, get at() { return audio?.currentTime || 0; }, get length() { const d = audio?.duration; return Number.isFinite(d) && d > 0 ? d : this.item?.secs || 0; },
  get url() { return audio?.currentSrc || ''; }, get volume() { return volume(); }, set volume(v) { (store.own.media ||= {}).volume = clamp(v); save(); if (audio) audio.volume = volume(); },
  get loop() { return !!audio?.loop; }, set loop(v) { ready(); audio.loop = !!v; say(); }, get rate() { return audio?.playbackRate || 1; }, set rate(v) { ready(); audio.playbackRate = clamp(v, 0.25, 4); audio.preservesPitch = false; say(); },
  // item: { key, name, sub, secs, url } or with load() that finds the address when it is wanted.
  async play(item) {
    ready(); if (this.item?.key === item.key && audio.src && !this.error) { tap(); if (audio.ended) audio.currentTime = 0; return audio.play().catch(() => {}); }
    audio.pause(); hush(); this.item = item; this.error = this.need = ''; this.busy = true; say();
    try { item.url ||= await item.load(); if (this.item !== item) return; audio.src = item.url; audio.volume = volume(); tap(); await audio.play(); this.busy = false; } catch (e) { if (this.item !== item || e.name === 'AbortError') return; this.busy = false; this.error = e.name === 'NotSupportedError' ? 'This file can\u2019t be played here.' : e.message; this.need = e.need || ''; }
    say();
  },
  toggle(item = this.item) { if (!item) return; if (this.item?.key === item.key && this.playing) audio.pause(); else this.play(item); },
  seek(s) { if (audio && this.length) { audio.currentTime = clamp(s, 0, this.length - 0.01); say(); } },
  stop() { if (!audio) return; audio.pause(); audio.removeAttribute('src'); audio.load(); this.item = null; this.error = this.need = ''; this.busy = false; hush(); say(); },
  on(fn) { tell.add(fn); return () => tell.delete(fn); },
};

// ---- the shape of a sound: how loud it is at each moment. Read once per file and kept small.
const shapes = new Map(); let reading = Promise.resolve();
export function peaks(url, n = 720) {
  if (shapes.has(url)) return shapes.get(url);
  const p = (reading = reading.catch(() => {}).then(async () => {
    const r = await fetch(url); if (+r.headers.get('content-length') > 60e6) return null; const b = await r.arrayBuffer(); if (b.byteLength > 60e6) return null;
    const c = new OfflineAudioContext(1, 8, 22050), d = await c.decodeAudioData(b), a = d.getChannelData(0), z = d.numberOfChannels > 1 ? d.getChannelData(1) : a, out = new Float32Array(n), w = a.length / n; let top = 0.02;
    for (let i = 0; i < n; i++) { const s = Math.floor(i * w), e = Math.max(s + 1, Math.floor((i + 1) * w)), hop = Math.max(1, Math.floor((e - s) / 260)); let m = 0; for (let k = s; k < e; k += hop) m = Math.max(m, Math.abs(a[k]), Math.abs(z[k])); out[i] = m; top = Math.max(top, m); }
    for (let i = 0; i < n; i++) out[i] /= top; return { v: out, secs: d.duration, loud: top, rate: d.sampleRate, channels: d.numberOfChannels };
  }));
  const kept = p.catch(() => null); shapes.set(url, kept); if (shapes.size > 300) shapes.delete(shapes.keys().next().value); return kept;
}

// A waveform you can click. It shows the item given, or whatever is playing (item = null), and lights up as it plays.
export function wave(item, { big = false, bars = big ? 150 : 64 } = {}) {
  const box = el(`<div class="wv ${big ? 'big' : ''}" role="slider" aria-label="Position in the sound" tabindex="${big ? 0 : -1}"><canvas></canvas></div>`), cv = $('canvas', box), g = cv.getContext('2d'); let shape = null, key = '', hover = -1, W = 0, H = 0, dead = false, ice = '', violet = '', lines = '';
  const tint = () => { const s = getComputedStyle(document.documentElement); ice = s.getPropertyValue('--ice') || '#28c8ff'; violet = s.getPropertyValue('--violet') || '#9b7bff'; lines = s.getPropertyValue('--lines') || '#96b9dc'; };
  const now = () => item || preview.item, live = () => now() && preview.item?.key === now().key;
  const read = () => { const it = now(), url = it?.url || ''; if (key === url) return; key = url; shape = null; if (url) peaks(url).then((s) => { if (key === url && !dead) { shape = s; draw(); } }); };
  const size = () => { const r = box.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!r.width) return false; if (W !== r.width || H !== r.height) { W = r.width; H = r.height; cv.width = Math.round(W * d); cv.height = Math.round(H * d); g.setTransform(d, 0, 0, d, 0, 0); } return true; };
  function draw() {
    if (!box.isConnected) { if (W) { dead = true; off(); ro.disconnect(); } return; } read(); if (!size()) return; g.clearRect(0, 0, W, H); const step = W / bars, w = Math.max(1, step * 0.58), mid = H / 2, on = live(), part = on && preview.length ? preview.at / preview.length : 0;
    for (let i = 0; i < bars; i++) {
      const k = (i + 0.5) / bars; let v = 0.035; if (shape) { const a = Math.floor((i / bars) * shape.v.length), b = Math.max(a + 1, Math.floor(((i + 1) / bars) * shape.v.length)); for (let j = a; j < b; j++) v = Math.max(v, shape.v[j]); }
      if (on && preview.playing) { const b = bands[Math.floor(Math.abs(k - part) * 1.6 * bands.length)] || 0; v = Math.min(1, v + b * 0.32 * Math.exp(-Math.abs(k - part) * 9)); }
      const h = Math.max(1.5, v * (H - 2)), done = on && k <= part; g.globalAlpha = done ? 1 : hover >= 0 && k <= hover ? 0.75 : shape ? 0.34 : 0.16; g.fillStyle = done ? (k > part - 0.05 ? '#fff' : k > part * 0.55 ? ice : violet) : lines;
      g.beginPath(); g.roundRect(i * step + (step - w) / 2, mid - h / 2, w, h, w / 2); g.fill();
    } g.globalAlpha = 1; box.setAttribute('aria-valuenow', Math.round(part * 100));
  }
  const at = (e) => { const r = box.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width); };
  box.onpointermove = (e) => { hover = at(e); if (e.buttons & 1 && live()) preview.seek(hover * preview.length); draw(); }; box.onpointerleave = () => { hover = -1; draw(); };
  box.onpointerdown = async (e) => { const it = now(); if (!it) return; e.stopPropagation(); const k = at(e); box.setPointerCapture(e.pointerId); if (!live() || !preview.length) await preview.play(it); preview.seek(k * preview.length); };
  box.onkeydown = (e) => { const s = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key]; if (!s || !live()) return; e.preventDefault(); e.stopPropagation(); preview.seek(preview.at + s * preview.length); };
  tint(); const off = preview.on(draw), ro = new ResizeObserver(draw); ro.observe(box); box.redraw = () => { tint(); draw(); }; box.shape = () => shape; requestAnimationFrame(draw); return box;
}

export const clock = (s) => { s = Math.max(0, s || 0); return s < 10 ? s.toFixed(1) + ' s' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
// The round button every list of sounds uses. It knows by itself whether its sound is the one playing.
export function playButton(item, { size = '' } = {}) {
  const b = el(`<button class="pv ${size}" aria-label="Play ${esc(item.name)}">${icon('play')}</button>`); let was = '';
  const paint = () => { if (!b.isConnected && was) { off(); return; } const mine = preview.item?.key === item.key, s = mine ? (preview.busy ? 'busy' : preview.error ? 'bad' : preview.playing ? 'on' : 'held') : 'off'; if (s === was) return; was = s; b.className = `pv ${size} ${s}`; b.innerHTML = s === 'busy' ? '<i class="spin"></i>' : icon(s === 'on' ? 'pause' : s === 'bad' ? 'alert' : 'play'); b.title = mine && preview.error ? preview.error : ''; };
  b.onclick = (e) => { e.stopPropagation(); if (preview.item?.key === item.key && preview.error) toast(preview.error, 'bad'); preview.toggle(item); }; const off = preview.on(paint); requestAnimationFrame(paint); return b;
}
