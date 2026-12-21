// Sounds. The small ones are the engine from 3.x (same packs, your own files still win); the startup is written here,
// note by note, so nothing is borrowed from anyone.
import { store } from './store.js';

let engine = null, wait = null;
const load = () => (wait ||= import('../../js/audio.js').then(() => { engine = window.SV && window.SV.audio; sound.apply(); return engine; }).catch(() => null));

// Ambience: 'console' pads and 'hum' come from the engine; 'heaven' (the default since 4.1) and your own file are played
// here, so they can fade in as the startup ends and swell the way the old console menu did.
const mineAmbience = () => { const a = store.cfg.sound; return !!a.ambientFile || a.ambientKind === 'heaven'; };
let wantAmbient = false, held = false;
export const sound = {
  play(name, vol) { if (engine) engine.play(name, vol); else if (store.cfg.sound.master > 0) load().then((e) => e && e.play(name, vol)); },
  // onlyAmbience is a switch of 3.x that has no button here; carried over, it would silence everything but the ambience.
  apply() { const a = store.cfg.sound; if (engine) engine.configure({ ...a, onlyAmbience: false, ...(mineAmbience() ? { ambient: 0, ambientFile: '' } : {}) }); air.update(); },
  ambient(on) { wantAmbient = on; load().then((e) => e && e.setAmbientActive(on)); air.update(); },
  hold(on) { held = !!on; if (engine) engine.holdAmbient(on); air.update(); },
  file(url) { load().then((e) => e && e.preview(url)); },
  get engine() { return engine; },
  ready: load,
  boot,
  // The rising, shimmering swell: about 1.6 s when moving between places, 5.5 s when a game starts. size 0..1.
  swell(size = 1) { if (store.cfg.sound.master <= 0 || (store.cfg.sound.events || {}).swell === false) return; swell(size); },
};

// ---- one context for what is played here
let ctx = null, bus = null, verb = null;
function audio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  try { ctx = new AudioContext({ latencyHint: 'playback' }); } catch { return null; }
  bus = ctx.createGain(); const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.02; comp.release.value = 0.5;
  verb = ctx.createConvolver(); verb.buffer = room(ctx, 4.6, 2.2); const wet = ctx.createGain(); wet.gain.value = 0.85;
  verb.connect(wet); wet.connect(comp); bus.connect(comp); comp.connect(ctx.destination); return ctx;
}
function room(c, secs, fall) {
  const n = Math.floor(c.sampleRate * secs), b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const k = i / n; lp += (Math.random() * 2 - 1 - lp) * (0.5 - 0.42 * k); d[i] = lp * (1 - k) ** fall; } }
  return b;
}
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
// out: a gain that goes both to the room and dry.
function voiceOut(c, dry, wet) { const g = c.createGain(), d = c.createGain(), w = c.createGain(); d.gain.value = dry; w.gain.value = wet; g.connect(d); d.connect(bus); g.connect(w); w.connect(verb); return g; }
function bell(c, m, at, len, peak, pan, dest) {
  const f = hz(m), o = c.createOscillator(), mo = c.createOscillator(), mg = c.createGain(), g = c.createGain(), p = c.createStereoPanner();
  o.frequency.value = f; mo.frequency.value = f * 3.5; mg.gain.setValueAtTime(f * 1.2, at); mg.gain.exponentialRampToValueAtTime(1, at + len * 0.6); mo.connect(mg); mg.connect(o.frequency);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + len); p.pan.value = pan;
  o.connect(g); g.connect(p); p.connect(dest); for (const x of [o, mo]) { x.start(at); x.stop(at + len + 0.05); }
}

function swell(size) {
  const c = audio(); if (!c) return; const vol = store.cfg.sound.master * 0.9, L = 1.6 + size * 3.9, t = c.currentTime + 0.03;
  const out = voiceOut(c, 0.55, 1); out.gain.value = vol;
  // The choir: a wide major-ninth chord, each note three slightly different voices, through a filter that opens.
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7; lp.frequency.setValueAtTime(260, t); lp.frequency.exponentialRampToValueAtTime(5200, t + L * 0.62); lp.frequency.exponentialRampToValueAtTime(1400, t + L); lp.connect(out);
  const pad = c.createGain(); pad.gain.setValueAtTime(0.0001, t); pad.gain.exponentialRampToValueAtTime(0.16, t + L * 0.6); pad.gain.setTargetAtTime(0.0001, t + L * 0.68, L * 0.16); pad.connect(lp);
  const chord = size > 0.6 ? [50, 57, 62, 66, 69, 73, 76] : [62, 69, 74, 78, 81];
  for (const m of chord) for (const d of [-8, 0, 8]) { const o = c.createOscillator(), g = c.createGain(); o.type = d ? 'sawtooth' : 'triangle'; o.frequency.value = hz(m); o.detune.value = d; g.gain.value = d ? 0.022 : 0.05; o.connect(g); g.connect(pad); o.start(t); o.stop(t + L + 0.2);
    const v = c.createOscillator(), vg = c.createGain(); v.frequency.value = 4.6 + Math.random(); vg.gain.value = 6; v.connect(vg); vg.connect(o.detune); v.start(t); v.stop(t + L + 0.2); }
  // Air rising through it.
  const n = Math.ceil(c.sampleRate * L), nb = c.createBuffer(1, n, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const ns = c.createBufferSource(), bp = c.createBiquadFilter(), ng = c.createGain(); ns.buffer = nb; bp.type = 'bandpass'; bp.Q.value = 0.8;
  bp.frequency.setValueAtTime(350, t); bp.frequency.exponentialRampToValueAtTime(7000, t + L * 0.62); ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.09, t + L * 0.58); ng.gain.exponentialRampToValueAtTime(0.0001, t + L * 0.85);
  ns.connect(bp); bp.connect(ng); ng.connect(out); ns.start(t);
  // The bloom: a soft low swell and a cascade of glassy notes falling through the light.
  const bloom = t + L * 0.6;
  if (size > 0.6) { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(110, bloom - 0.05); o.frequency.exponentialRampToValueAtTime(41, bloom + 1.2); g.gain.setValueAtTime(0.0001, bloom - 0.06); g.gain.exponentialRampToValueAtTime(0.5, bloom); g.gain.exponentialRampToValueAtTime(0.0001, bloom + 2); o.connect(g); g.connect(out); o.start(bloom - 0.06); o.stop(bloom + 2.1); }
  const fall = [93, 90, 88, 85, 81, 78, 76, 74].slice(0, size > 0.6 ? 8 : 5);
  fall.forEach((m, i) => bell(c, m, bloom - L * 0.12 + i * (size > 0.6 ? 0.11 : 0.07), 2.4, 0.045 * vol + 0.01, i % 2 ? 0.55 : -0.55, out));
  bell(c, 74, bloom, 3.4, 0.07 * vol + 0.01, 0, out); bell(c, 81, bloom + 0.02, 3, 0.05 * vol, 0.2, out);
}

// ---- the ambience made here: slow chords that breathe into each other, air, and far glassy notes, under a long room.
const air = {
  node: null, el: null, chimes: 0, url: '',
  update() {
    const a = store.cfg.sound, on = wantAmbient && !held && a.ambient > 0 && mineAmbience(); const level = on ? a.ambient * a.master : 0;
    if (a.ambientFile) { this.stopPads(); return this.file(a.ambientFile, level); }
    this.file('', 0); if (a.ambientKind === 'heaven' && level > 0) this.pads(level); else this.stopPads();
  },
  file(url, level) {
    if (!url) { if (this.el) { this.fade(0, 0.8, () => { this.el?.pause(); }); } return; }
    if (!this.el || this.url !== url) { this.el?.pause(); this.el = new Audio(url); this.el.loop = true; this.el.volume = 0; this.url = url; }
    if (level > 0) { this.el.play().catch(() => {}); this.fade(Math.min(1, level), store.cfg.sound.ambientFade ?? 4); } else this.fade(0, 0.8, () => this.el?.pause());
  },
  fade(to, secs, then) {
    const e = this.el; if (!e) return; clearInterval(this.ft); const from = e.volume, t0 = performance.now(), ms = Math.max(1, secs * 1000);
    this.ft = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / ms); e.volume = Math.max(0, Math.min(1, from + (to - from) * k)); if (k >= 1) { clearInterval(this.ft); then && then(); } }, 50);
  },
  pads(level) {
    const c = audio(); if (!c) return;
    if (!this.node) {
      const out = voiceOut(c, 0.35, 1), lp = c.createBiquadFilter(), lfo = c.createOscillator(), depth = c.createGain(), made = [];
      out.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 1300; lp.Q.value = 0.5; lfo.frequency.value = 0.045; depth.gain.value = 650; lfo.connect(depth); depth.connect(lp.frequency); lfo.start(); made.push(lfo); lp.connect(out);
      // Four chords, each fading in and out on its own slow wave, a quarter turn apart.
      const chords = [[38, 50, 57, 62, 66, 69], [43, 55, 59, 62, 67, 71], [36, 48, 55, 60, 64, 71], [41, 53, 57, 60, 65, 72]];
      chords.forEach((ch, k) => {
        const sw = c.createGain(), w = c.createOscillator(), wg = c.createGain(), bias = c.createConstantSource(); sw.gain.value = 0; w.frequency.value = 1 / 48; wg.gain.value = 0.5; bias.offset.value = 0.5;
        const ph = c.createDelay(48); ph.delayTime.value = k * 12; w.connect(ph); ph.connect(wg); wg.connect(sw.gain); bias.connect(sw.gain); w.start(); bias.start(); made.push(w, bias); sw.connect(lp);
        ch.forEach((m, i) => [-6, 6].forEach((det) => { const o = c.createOscillator(), g = c.createGain(); o.type = i < 2 ? 'sine' : 'triangle'; o.frequency.value = hz(m); o.detune.value = det; g.gain.value = 0.05 / (1 + i * 0.35); o.connect(g); g.connect(sw); o.start(); made.push(o); }));
      });
      const n = c.createBufferSource(), nb = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const bp = c.createBiquadFilter(), ng = c.createGain(); n.buffer = nb; n.loop = true; bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.5; ng.gain.value = 0.012; n.connect(bp); bp.connect(ng); ng.connect(out); n.start(); made.push(n);
      this.node = { out, made };
    }
    clearTimeout(this.off); const o = this.node.out.gain; o.cancelScheduledValues(ctx.currentTime); o.setTargetAtTime(level * 0.7, ctx.currentTime, (store.cfg.sound.ambientFade ?? 4) / 3);
    if (!this.chimes) { const chime = () => { if (!this.node) { this.chimes = 0; return; } const m = [74, 76, 78, 81, 83, 86, 88][Math.random() * 7 | 0]; bell(ctx, m, ctx.currentTime + 0.05, 5, 0.03, Math.random() * 1.4 - 0.7, this.node.out); this.chimes = setTimeout(chime, 4000 + Math.random() * 7000); }; this.chimes = setTimeout(chime, 2500); }
  },
  stopPads() {
    if (!this.node) return; const n = this.node; n.out.gain.setTargetAtTime(0, ctx.currentTime, 0.6); clearTimeout(this.chimes); this.chimes = 0; clearTimeout(this.off);
    this.off = setTimeout(() => { n.made.forEach((x) => { try { x.stop(); x.disconnect(); } catch {} }); n.out.disconnect(); if (this.node === n) this.node = null; }, 4000);
  },
};

// The startup, timed to the picture: a low note under the fog, a minor chord over the towers, lights passing, the word
// at 5.2 s, then the same key turned towards the light for the auroras. Returns a function that fades it out.
function boot(volume = 0.8, from = 0) {
  let c; try { c = new AudioContext({ latencyHint: 'playback' }); } catch { return () => {}; }
  const t0 = c.currentTime + 0.05 - from, at = (s) => Math.max(c.currentTime + 0.01, t0 + s), hz = (m) => 440 * 2 ** ((m - 69) / 12);
  const out = c.createGain(), comp = c.createDynamicsCompressor(), wet = c.createGain(), dry = c.createGain(), rev = c.createConvolver();
  comp.threshold.value = -16; comp.ratio.value = 3.5; comp.attack.value = 0.01; comp.release.value = 0.4; out.gain.value = volume;
  dry.connect(comp); wet.connect(rev); rev.connect(comp); comp.connect(out); out.connect(c.destination); wet.gain.value = 0.9;

  // the room: three seconds of noise that darkens as it dies
  const n = Math.floor(c.sampleRate * 3.2), ir = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const k = i / n; lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.45 * k); d[i] = lp * (1 - k) ** 2.6; } }
  rev.buffer = ir;

  const both = (node, a, b) => { const d = c.createGain(), w = c.createGain(); d.gain.value = a; w.gain.value = b; node.connect(d); d.connect(dry); node.connect(w); w.connect(wet); };
  const tone = (type, f, a, b, peak, rise, dest, det = 0) => {
    if (from > b - 0.1) return null; const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det;
    g.gain.setValueAtTime(0, at(a)); g.gain.linearRampToValueAtTime(peak, at(a + rise)); g.gain.setValueAtTime(peak, at(Math.max(a + rise, b - (b - a) * 0.45))); g.gain.linearRampToValueAtTime(0, at(b));
    o.connect(g); g.connect(dest); o.start(at(a)); o.stop(at(b) + 0.05); return o;
  };
  const air = (a, b, f0, f1, q, peak) => {
    if (from > b - 0.1) return; const len = Math.ceil(c.sampleRate * (b - a)), bf = c.createBuffer(1, len, c.sampleRate), d = bf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain(); s.buffer = bf; bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, at(a)); bp.frequency.exponentialRampToValueAtTime(f1, at(b));
    g.gain.setValueAtTime(0.0001, at(a)); g.gain.exponentialRampToValueAtTime(peak, at(a + (b - a) * 0.78)); g.gain.exponentialRampToValueAtTime(0.0001, at(b));
    s.connect(bp); bp.connect(g); both(g, 1, 1); s.start(at(a));
  };
  const bell = (m, a, len, peak, p) => {
    if (from > a) return; const f = hz(m), o = c.createOscillator(), mo = c.createOscillator(), mg = c.createGain(), g = c.createGain(), s = c.createStereoPanner();
    o.frequency.value = f; mo.frequency.value = f * 3.51; mg.gain.setValueAtTime(f * 1.5, at(a)); mg.gain.exponentialRampToValueAtTime(1, at(a + len * 0.5)); mo.connect(mg); mg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, at(a)); g.gain.exponentialRampToValueAtTime(peak, at(a + 0.006)); g.gain.exponentialRampToValueAtTime(0.0001, at(a + len)); s.pan.value = p;
    o.connect(g); g.connect(s); both(s, 0.45, 0.8); for (const x of [o, mo]) { x.start(at(a)); x.stop(at(a + len)); }
  };

  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6; both(lp, 0.8, 0.35);
  lp.frequency.setValueAtTime(90, at(0)); lp.frequency.exponentialRampToValueAtTime(420, at(4.4)); lp.frequency.exponentialRampToValueAtTime(1100, at(5.3)); lp.frequency.exponentialRampToValueAtTime(260, at(8.8));
  for (const [m, d] of [[24, -5], [24, 6], [31, 3]]) tone('sawtooth', hz(m), 0, 8.8, 0.1, 1.8, lp, d);

  const pl = c.createBiquadFilter(); pl.type = 'lowpass'; pl.Q.value = 0.8; both(pl, 0.4, 0.75);
  pl.frequency.setValueAtTime(240, at(0.6)); pl.frequency.exponentialRampToValueAtTime(1500, at(4.8));
  [48, 55, 58, 62, 63, 67].forEach((m, i) => { for (const d of [-7, 7]) tone(i % 2 ? 'triangle' : 'sawtooth', hz(m), 0.7 + i * 0.16, 5.5, i % 2 ? 0.036 : 0.015, 2.4, pl, d); });
  for (const [m, a, p] of [[79, 2.2, -0.7], [86, 2.62, 0.6], [82, 3.02, -0.3], [91, 3.42, 0.8], [87, 3.86, -0.8], [94, 4.2, 0.2]]) bell(m, a, 2.6, 0.055, p);
  air(0.2, 5, 180, 520, 0.5, 0.03); air(3.7, 5.18, 260, 5200, 0.7, 0.16);

  if (from < 5.2) {
    const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(92, at(5.2)); o.frequency.exponentialRampToValueAtTime(33, at(6.1));
    g.gain.setValueAtTime(0.0001, at(5.19)); g.gain.exponentialRampToValueAtTime(0.85, at(5.215)); g.gain.exponentialRampToValueAtTime(0.0001, at(7.5));
    o.connect(g); both(g, 1, 0.25); o.start(at(5.19)); o.stop(at(7.6)); air(5.18, 5.5, 1800, 160, 0.4, 0.22);
  }
  bell(60, 5.22, 5.5, 0.12, 0); bell(72, 5.24, 5, 0.075, -0.35); bell(79, 5.27, 4.6, 0.05, 0.35);

  const vo = c.createGain();
  for (const [f, q, k] of [[640, 5, 1], [1150, 7, 0.7], [2500, 8, 0.32]]) { const b = c.createBiquadFilter(), g = c.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = k; vo.connect(b); b.connect(g); both(g, 0.5, 1.3); }
  [44, 51, 56, 60, 63, 67, 72].forEach((m, i) => {
    for (const d of [-9, 0, 9]) {
      const o = tone('sawtooth', hz(m), 5.7 + i * 0.1, 10.6, 0.03, 1.5, vo, d); if (!o) continue;
      const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 4.7 + i * 0.13; lg.gain.value = 7; l.connect(lg); lg.connect(o.detune); l.start(at(6.4)); l.stop(at(10.7));
    }
  });
  [[96, 7.55], [91, 7.72], [87, 7.9], [84, 8.1], [79, 8.34]].forEach(([m, a], i) => bell(m, a, 2.2, 0.03, i % 2 ? 0.6 : -0.6));

  const shut = () => { if (c.state !== 'closed') c.close().catch(() => {}); }, end = setTimeout(shut, (12.5 - from) * 1000);
  return (s = 0.5) => { if (c.state === 'closed') return; out.gain.cancelScheduledValues(c.currentTime); out.gain.setTargetAtTime(0, c.currentTime, s / 3); clearTimeout(end); setTimeout(shut, s * 1000 + 400); };
}
