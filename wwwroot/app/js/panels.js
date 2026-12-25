// The stage for your own pictures: behind the main menu and the other screens, in the Custom creator, and while a game starts.
// Each stage is a canvas with a worker of its own (panels.worker.js). It stands still whenever nobody can see it.
import { el } from './ui.js';
import { on, send } from './host.js';

const load = async (u) => createImageBitmap(await (await fetch(u)).blob());
export const usable = (u) => !/\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(u || '');

export function stage(into, { cls = '', before = null } = {}) {
  const cv = el(`<canvas class="pn ${cls}" aria-hidden="true"></canvas>`), why = new Set(), had = new Map(); into.insertBefore(cv, before); let w = null, dead = false, theme = null;
  try { w = new Worker(new URL('./panels.worker.js', import.meta.url)); const off = cv.transferControlToOffscreen(); w.postMessage({ t: 'init', canvas: off, w: cv.clientWidth || innerWidth, h: cv.clientHeight || innerHeight }, [off]); } catch { dead = true; }
  if (w) w.onmessage = ({ data: m }) => { if (m.t === 'error' || m.t === 'none' || m.t === 'lost') { dead = true; cv.classList.add('dead'); send('clientError', { text: `panels: ${m.t} ${m.text || ''}` }); me.failed?.(m); } };
  const post = (m, t) => { if (!dead) w?.postMessage(m, t || []); }, run = () => post({ t: 'run', on: why.size === 0 }), size = () => post({ t: 'size', w: cv.clientWidth || innerWidth, h: cv.clientHeight || innerHeight }), eye = new ResizeObserver(size); eye.observe(cv);
  const me = {
    canvas: cv, get dead() { return dead; }, post,
    // The pictures are told apart by their address and how they are cut out, so changing a colour loads nothing again.
    set(t, { still = false } = {}) {
      theme = t; const art = t.art.filter((a) => usable(a.u)).map((a) => ({ ...a, id: `${a.u}|${a.cut || 'auto'}` })), keep = art.map((a) => a.id);
      for (const a of art) if (!had.has(a.id)) had.set(a.id, load(a.u).then((b) => post({ t: 'image', id: a.id, bitmap: b, cut: a.cut || 'auto' }, [b])).catch(() => had.delete(a.id)));
      for (const k of [...had.keys()]) if (!keep.includes(k)) had.delete(k); post({ t: 'forget', keep }); post({ t: 'cfg', cfg: { ...JSON.parse(JSON.stringify(t)), art, still, dpr: Math.min(devicePixelRatio, 1.5) } });
    },
    loaded: () => Promise.all([...had.values()]), hold(k, yes) { if (yes) why.add(k); else why.delete(k); run(); },
    pointer: (x, y) => post({ t: 'pointer', x, y }), click: (x, y) => post({ t: 'click', x, y }), word: (i) => post({ t: 'word', i }), next: () => post({ t: 'next' }),
    play: (o) => post({ t: 'play', ...o }), out: () => post({ t: 'out' }), stop() { eye.disconnect(); w?.terminate(); w = null; dead = true; cv.remove(); }, get theme() { return theme; },
  };
  return me;
}

// ---- the one behind the menu and the screens
let back = null; const reasons = new Set();
export const panels = {
  get on() { return !!back && !back.dead; },
  dress(theme, calm) {
    if (!theme) { back?.stop(); back = null; delete document.body.dataset.panels; return; }
    if (!back) { back = stage(document.body, { cls: 'pn-back', before: document.querySelector('#shade') }); for (const k of reasons) back.hold(k, true); }
    document.body.dataset.panels = 'on'; document.documentElement.style.setProperty('--pp', theme.places ?? 0.2); back.set(theme, { still: calm });
  },
  hold(k, yes) { if (yes) reasons.add(k); else reasons.delete(k); back?.hold(k, yes); },
  click: (x, y) => back?.click(x, y), word: (i) => back?.word(i),
};
let at = 0; addEventListener('pointermove', (e) => { const n = performance.now(); if (!back || n - at < 24) return; at = n; back.pointer(e.clientX, e.clientY); }, { passive: true });
document.addEventListener('visibilitychange', () => panels.hold('hidden', document.hidden)); on('mode', (m) => panels.hold('away', m.mode === 'hidden'));
