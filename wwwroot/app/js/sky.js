// The page's side of the sky: starts the worker, tells it where we are, and stops it whenever nobody can see it.
import { MORE_PALETTES } from './themes.js';
const listeners = new Map();
const emit = (type, m) => (listeners.get(type) || []).forEach((fn) => fn(m));

// Three colours each: the lower edge, the middle, and the top of the rays.
export const PALETTES = {
  boreal: { name: 'Boreal', colors: ['#34e2ff', '#3f6dff', '#ff4fbf'], ice: '#28c8ff' },
  green: { name: 'Green and violet', colors: ['#3df0a0', '#22b4ff', '#8f5bff'], ice: '#3df0a0' },
  polar: { name: 'Polar blue', colors: ['#38e4ff', '#2b7dff', '#5a4bff'], ice: '#38b6ff' },
  rose: { name: 'Rose', colors: ['#ff5aa8', '#a558ff', '#4b7bff'], ice: '#ff7ab8' },
  ember: { name: 'Solar storm', colors: ['#ff6a3d', '#ff2f5e', '#a03dff'], ice: '#ff8a5c' },
  moss: { name: 'Deep green', colors: ['#b8ff5a', '#2fe08a', '#12a2a8'], ice: '#63f0a0' },
  mono: { name: 'Moonlight', colors: ['#dfe9f5', '#8fa6c2', '#5a6b85'], ice: '#d3e2f2' },
  ...MORE_PALETTES,
  theme: { name: 'My theme colours', colors: null, ice: null },
};
export const SKIES = [['boreal', 'Boreal', 'Curtains over still water'], ['corona', 'Corona', 'The same lights, seen from underneath'], ['storm', 'Storm', 'Fast folds and tall rays'], ['silk', 'Silk', 'Slow ribbons, close and wide'],
  ['console', 'Console fog', 'Deep blue, the 2000 menu'], ['cloth', 'Dot cloth', 'A woven sheet of light'], ['mine', 'My 3.x aurora', 'The one from before, in your colours'], ['void', 'Console black', 'Pure black, only the orbs and shapes move']];

export const sky = {
  worker: null, ready: false, stats: { fps: 0, step: 0 }, reasons: new Set(),

  on(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); return () => listeners.set(type, listeners.get(type).filter((f) => f !== fn)); },

  init(canvas, cfg) {
    if (!('OffscreenCanvas' in window)) return false;
    this.worker = new Worker(new URL('./sky.worker.js', import.meta.url));
    const off = canvas.transferControlToOffscreen();
    this.worker.postMessage({ t: 'init', canvas: off, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, cfg }, [off]);
    this.worker.onmessage = ({ data: m }) => {
      if (m.t === 'ready') this.ready = true;
      if (m.t === 'fps') this.stats = m;
      if (m.t === 'error') console.error(m.text);
      emit(m.t === 'boot' ? 'boot:' + m.at : m.t, m);
    };
    let timer = 0;
    addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => this.post({ t: 'size', w: innerWidth, h: innerHeight, dpr: devicePixelRatio }), 80); });
    let at = 0;
    addEventListener('pointermove', (e) => { const now = performance.now(); if (now - at < 30) return; at = now; this.post({ t: 'pointer', x: e.clientX / innerWidth * 2 - 1, y: e.clientY / innerHeight * 2 - 1 }); }, { passive: true });
    document.addEventListener('visibilitychange', () => this.hold('hidden', document.hidden));
    return true;
  },

  post(m) { if (this.worker) this.worker.postMessage(m); },
  configure(cfg) { this.post({ t: 'cfg', cfg }); },
  place(name, now = false) { this.post({ t: 'place', name, now }); },
  form(n) { this.post({ t: 'form', n }); },
  // The menu without its shapes, orbs and towers (the planet menu has its own light).
  bare(on) { this.post({ t: 'bare', on }); },
  hours(list) { this.post({ t: 'hours', list }); },
  level(v) { this.post({ t: 'level', v }); },
  boot(from = 0) { this.post({ t: 'boot', from }); },
  skip() { this.post({ t: 'skip' }); },

  // Any part of the page can say "nothing to see" (a web page in front, a game running); it runs when nobody does.
  hold(why, yes) {
    if (yes) this.reasons.add(why); else this.reasons.delete(why);
    this.post({ t: 'run', on: this.reasons.size === 0 });
  },
};
