// Effects for the whole page. The heavy part (planet, field of light, dust, warp) is drawn by fx.worker.js; this side
// tells it where the pointer is and what is on screen, and offers two small helpers any place can use: text that
// decodes itself into place, and numbers that count up.
const reasons = new Set();
let worker = null, canvas = null, glow = null, level = 'full', works = true;
// body.gpu: the graphics card draws the planet. Without it (no WebGL2, or effects off) planet.js shows its own, plain one.
const mark = () => document.body.classList.toggle('gpu', !!worker && works && level !== 'off');

export const fx = {
  init(colors) {
    if (worker || !('OffscreenCanvas' in window)) return;
    canvas = document.createElement('canvas'); canvas.id = 'fxc'; canvas.setAttribute('aria-hidden', 'true');
    glow = document.createElement('div'); glow.id = 'glow'; glow.setAttribute('aria-hidden', 'true');
    const vfx = document.getElementById('vfx'); vfx.prepend(canvas); document.body.append(glow);
    worker = new Worker(new URL('./fx.worker.js', import.meta.url));
    const off = canvas.transferControlToOffscreen();
    worker.postMessage({ t: 'init', canvas: off, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, cfg: { colors } }, [off]); mark();
    worker.addEventListener('message', ({ data: m }) => { if (m.t === 'ready') works = true; else if (m.t === 'none' || m.t === 'lost') { works = false; if (m.text) console.warn('fx: ' + m.text); } else return; mark(); });
    let timer = 0; addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => worker.postMessage({ t: 'size', w: innerWidth, h: innerHeight, dpr: devicePixelRatio }), 80); });
    let at = 0;
    addEventListener('pointermove', (e) => {
      const now = performance.now(); glow.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`; glow.classList.add('on');
      if (now - at < 16) return; at = now; worker.postMessage({ t: 'pointer', x: e.clientX, y: e.clientY });
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { glow.classList.remove('on'); worker.postMessage({ t: 'leave' }); });
    addEventListener('pointerdown', (e) => { if (e.button === 0 && level !== 'off' && (document.body.dataset.click || 'wave') === 'wave') fx.spark(e.clientX, e.clientY, !!e.target.closest('.word, .btn, button')); }, { passive: true });
    document.addEventListener('visibilitychange', () => fx.hold('hidden', document.hidden));
    this.hold('hidden', document.hidden);
  },
  colours(colors) { worker?.postMessage({ t: 'cfg', cfg: { colors } }); },
  configure({ colors, level: lv, calm, world = {} }) { level = calm ? 'off' : lv || 'full'; this.hold('off', level === 'off'); mark(); worker?.postMessage({ t: 'cfg', cfg: { colors, level, calm, ...world } }); },
  place(name) { worker?.postMessage({ t: 'cfg', cfg: { place: name || 'menu' } }); },
  spark(x, y, big = false) { worker?.postMessage({ t: 'click', x, y, big }); },
  // The planet the field turns round, and how far its ring has turned (radians).
  planet(p) { worker?.postMessage({ t: 'planet', p }); },
  turn(v) { worker?.postMessage({ t: 'turn', v }); },
  // A wave through the ring and the field: another word was chosen. a: how strong.
  pulse(a = 1) { worker?.postMessage({ t: 'pulse', a }); },
  // Streaks of light out of a point, while one place gives way to another.
  warp(x, y, a = 1) { if (level !== 'off') worker?.postMessage({ t: 'warp', x, y, a }); },
  // A game starts: Saturn at x, y with radius r, then the lights. launchEnd when that screen goes away.
  launch(x, y, r, { streaks = false, rate = 1 } = {}) { worker?.postMessage({ t: 'launch', x, y, r, streaks, rate }); },
  // The game is there: many more lights come in from beyond the edges.
  launchOut() { worker?.postMessage({ t: 'launchOut' }); },
  launchEnd() { worker?.postMessage({ t: 'launchEnd' }); },
  // The ring is running by itself (spin.js): 0 to 1.
  charge(v) { worker?.postMessage({ t: 'charge', v }); },
  // How loud the PC is, while the sky follows the music.
  level(v) { worker?.postMessage({ t: 'level', v }); },
  get gpu() { return document.body.classList.contains('gpu'); },
  // For checks from the console: moves on by so many steps, then times n frames.
  probe(steps = 0, n = 0) { return new Promise((ok) => { const f = ({ data: m }) => { if (m.t !== 'probe') return; worker.removeEventListener('message', f); ok(m); }; worker.addEventListener('message', f); worker.postMessage({ t: 'probe', steps, n }); }); },
  // Like the sky: any part of the page can say "nothing to see"; it runs when nobody does.
  hold(why, yes) { if (yes) reasons.add(why); else reasons.delete(why); worker?.postMessage({ t: 'run', on: reasons.size === 0 }); document.body.classList.toggle('fx-held', reasons.size > 0); },
};

// Text that decodes itself: every letter runs through a few signs, then settles, left to right.
const SIGNS = '▚▞▖▘░▒#%&*+=<>/\\|01ΛΣΞΩ';
export function scramble(node, text = node.textContent, { speed = 1, delay = 0 } = {}) {
  if (!node || document.body.classList.contains('calm')) { if (node) node.textContent = text; return; }
  cancelAnimationFrame(node._scr || 0); const start = performance.now() + delay, len = text.length, per = 28 / speed, settle = 260 / speed;
  const step = (now) => {
    const t = now - start; let out = '', done = true;
    for (let i = 0; i < len; i++) {
      const at = i * per; const c = text[i];
      if (c === ' ' || t >= at + settle) out += c; else if (t < at) { out += ' '; done = false; } else { out += SIGNS[(Math.random() * SIGNS.length) | 0]; done = false; }
    }
    node.textContent = out; if (!done) node._scr = requestAnimationFrame(step); else node.textContent = text;
  };
  node._scr = requestAnimationFrame(step);
}

// A number that counts up to its value, then stays exact. format turns the running value into text.
export function countUp(node, value, { ms = 1100, format = (v) => Math.round(v).toLocaleString('en') } = {}) {
  if (!node) return; if (!Number.isFinite(value) || document.body.classList.contains('calm')) { node.textContent = Number.isFinite(value) ? format(value) : '—'; return; }
  cancelAnimationFrame(node._cnt || 0); const from = Number(node.dataset.n || 0), t0 = performance.now(); node.dataset.n = value;
  const step = (now) => { const k = Math.min(1, (now - t0) / ms), e = 1 - (1 - k) ** 4; node.textContent = format(from + (value - from) * e); if (k < 1) node._cnt = requestAnimationFrame(step); else node.textContent = format(value); };
  node._cnt = requestAnimationFrame(step);
}
