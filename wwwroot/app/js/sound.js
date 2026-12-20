// Sounds. The small ones are the engine from 3.x (same packs, your own files still win); the startup is written here,
// note by note, so nothing is borrowed from anyone.
import { store } from './store.js';

let engine = null, wait = null;
const load = () => (wait ||= import('../../js/audio.js').then(() => { engine = window.SV && window.SV.audio; sound.apply(); return engine; }).catch(() => null));

export const sound = {
  play(name, vol) { if (engine) engine.play(name, vol); else if (store.cfg.sound.master > 0) load().then((e) => e && e.play(name, vol)); },
  apply() { if (engine) engine.configure({ ...store.cfg.sound }); },
  ambient(on) { load().then((e) => e && e.setAmbientActive(on)); },
  hold(on) { if (engine) engine.holdAmbient(on); },
  file(url) { load().then((e) => e && e.preview(url)); },
  get engine() { return engine; },
  ready: load,
  boot,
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
