// The menu as a black planet with a ring. The words orbit it on a wider ellipse: the chosen one comes round to the
// front, the others go to the sides and behind. The ring and the planet's bands turn with them, so choosing a word
// turns the whole thing. Words are formed from points of light (orbs.js): all of them when the menu appears, the
// chosen one again when the choice changes, and a word flies apart when it opens its place.
import { gather, burst, textPoints } from './orbs.js';
import { fx } from './fx.js';
import { sky } from './sky.js';
import { store } from './store.js';

const { sin, cos, PI, min, max, abs } = Math;
let TILT = -9 * PI / 180, big = 1;
let box = null, list = [], chosen = 0, turn = 0, want = 0, raf = 0, last = 0, t = 0, geo = null, points = new WeakMap(), on = false, free = false;

function build(home) {
  if (box) return box;
  const dots = (n) => Array.from({ length: n }, (_, i) => `<i style="--a:${(i / n) * 360 + Math.random() * 6}deg;--r:${(0.86 + Math.random() * 0.14).toFixed(3)};--z:${(1 + Math.random() * 2.2).toFixed(1)}px;--o:${(0.35 + Math.random() * 0.65).toFixed(2)}"></i>`).join('');
  const ring = (cls) => `<div class="pl-ring ${cls}"><div class="pl-squash"><div class="pl-turn"><div class="pl-bands"></div><div class="pl-wheel">${dots(64)}</div></div></div></div>`;
  box = document.createElement('div'); box.id = 'planet'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<div class="pl-halo"></div>${ring('back')}<div class="pl-body"><div class="pl-surface"></div><div class="pl-grid"><svg viewBox="-50 -50 100 100" preserveAspectRatio="none">${[-36, -24, -12, 0, 12, 24, 36].map((y) => `<line x1="${-Math.sqrt(2500 - y * y)}" x2="${Math.sqrt(2500 - y * y)}" y1="${y}" y2="${y}"/>`).join('')}${[0, 1, 2, 3, 4, 5].map((i) => `<ellipse class="mer" cx="0" cy="0" rx="50" ry="50" style="animation-delay:${-i * 28 / 6}s"/>`).join('')}</svg></div><div class="pl-shade"></div><div class="pl-rim"></div></div>${ring('front')}`;
  home.prepend(box); addEventListener('resize', () => { if (on) { measure(); place(); } }); return box;
}

function measure() {
  const own = store.own.planet; TILT = (own.tilt ?? -9) * PI / 180; big = own.size || 1;
  const W = innerWidth, H = innerHeight, r = min(H * 0.2, W * 0.118), cx = W * 0.5, cy = H * 0.485;
  geo = { cx, cy, r, wx: min(r * 2.95, W * 0.36), wy: r * 1.52, rx: r * 2.3 };
  const s = box.style; s.setProperty('--cx', cx + 'px'); s.setProperty('--cy', cy + 'px'); s.setProperty('--r', r * big + 'px'); s.setProperty('--rx', geo.rx + 'px'); s.setProperty('--tilt', TILT + 'rad');
  for (const w of list) w._w = w.offsetWidth;
  fx.planet({ on: true, cx, cy, r: r * big, tilt: TILT, turn: angle() });
}

// How far the ring has turned.
const angle = () => -turn * 2 * PI / max(1, list.length);
// Where word i is now: the middle of its line, its size and how far in front.
function spot(i) {
  const n = list.length, step = (2 * PI) / n, drift = sin(t * 0.21) * 0.05;
  let d = i - turn; d = ((d % n) + n * 1.5) % n - n / 2; // the shortest way round
  const a = PI / 2 - d * step + drift * min(1, abs(d)), x = geo.wx * cos(a), y = geo.wy * sin(a), depth = sin(a);
  // The tilt alone would carry the front word off to the right; it is brought back under the middle of the planet.
  const k = (depth + 1) / 2, X = geo.cx + x * cos(TILT) - y * sin(TILT) + geo.wy * sin(TILT) * k, Y = geo.cy + x * sin(TILT) + y * cos(TILT);
  return { x: X, y: Y, s: (0.74 + 0.26 * k ** 1.25) * (i === chosen ? 1.1 : 1), depth, k };
}

function place() {
  for (let i = 0; i < list.length; i++) {
    const w = list[i], p = spot(i);
    w.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) scale(${p.s.toFixed(3)}) translate(-50%, -.62em)`;
    w.style.opacity = w.classList.contains('forming') ? 0 : (0.46 + 0.54 * p.k ** 1.7).toFixed(3);
    w.style.zIndex = p.depth > -0.12 ? 6 : 1; const b = Math.round((0.2 - p.depth) * 0.7 * 4) / 4, f = b > 0 && i !== chosen ? `blur(${b}px)` : ''; if (w.style.filter !== f) w.style.filter = f;
  }
  const rad = angle(); if (abs(rad - (box._rad ?? 99)) > 0.002) { box._rad = rad; fx.turn(rad); }
  if (fx.gpu) return; // the graphics card draws the planet; the rest is for the plain one
  box.style.setProperty('--turn', (-turn * 360 / max(1, list.length)) + 'deg'); box.style.setProperty('--shift', (-turn * geo.r * 0.55).toFixed(1) + 'px');
}

function frame(now) {
  raf = 0; if (!on) return;
  // 120 a second is as smooth as it gets for words; a 240 Hz screen would only do the work twice.
  if (now - last < 6.8) { raf = requestAnimationFrame(frame); return; } const dt = min(0.05, (now - last) / 1000); last = now; t += dt;
  // Critically damped toward the chosen word, so a quick change of mind never jumps.
  if (free) { place(); raf = requestAnimationFrame(frame); return; } // spin.js turns it
  const n = list.length; let d = want - turn; d = ((d % n) + n * 1.5) % n - n / 2; turn += d * min(1, dt * 7.5); if (abs(d) < 0.0005) turn = want;
  place(); raf = requestAnimationFrame(frame);
}

const where = (w) => () => { const i = list.indexOf(w); return i < 0 ? { x: -999, y: -999, s: 1 } : (({ x, y, s }) => ({ x, y: y + (w._lift || 0) * s, s }))(spot(i)); };
function pts(w) { let p = points.get(w); if (!p) { const said = w.firstChild?.textContent || '', label = document.body.classList.contains('upper') ? said.toUpperCase() : said; p = textPoints(w, label); points.set(w, p); w._lift = 0; } return p; }

export const planet = {
  get on() { return on; },
  // Lays the words out round the planet. enter: every word forms from the light around it.
  show(home, words, index, enter) {
    build(home); on = true; box.hidden = false; home.classList.add('orbit'); document.body.classList.add('planet'); sky.bare(true); list = words; chosen = index; want = index; if (enter || abs(turn - index) > list.length) turn = index;
    measure(); place(); if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    if (enter) fx.planet({ enter: true }); this.formAll(enter ? 1250 : 700);
  },
  // Turned by hand, as far as you like; rest() lets it settle on the nearest word and says which.
  spin(by) { free = true; turn += by; want = turn; },
  rest() { if (free) { free = false; const n = max(1, list.length); want = Math.round(turn); chosen = ((want % n) + n) % n; } return chosen; },
  hide() { on = false; free = false; cancelAnimationFrame(raf); raf = 0; if (box) box.hidden = true; fx.planet({ on: false }); },
  off(home) { this.hide(); home.classList.remove('orbit'); document.body.classList.remove('planet'); sky.bare(false); for (const w of list) { w.style.transform = w.style.opacity = w.style.zIndex = w.style.filter = ''; } list = []; },
  // Turning past words is quick and light: the ring carries them round and a faint wave follows. A click makes more of
  // it (strong): the old word flies apart and the new one is made of its light.
  pick(index, strong = false) {
    const was = list[chosen]; chosen = index; want = index; const w = list[index]; if (!w || !on) return; fx.pulse(strong ? 1 : 0.28); if (!strong) { w.classList.remove('forming'); return; }
    // The new word is made of the light of the one it replaces.
    if (was && was !== w) { burst([{ pts: pts(was).filter((_, i) => i % 3 === 0), at: where(was) }], { force: 0.35, dur: 520 }); }
    this.form(index, was && was !== w ? 'near' : 'scatter');
  },
  form(index, from = 'scatter') {
    const w = list[index]; if (!w) return; w.classList.add('forming'); place();
    const src = from === 'near' ? (i, n) => { const a = (i / n) * PI * 2, r = geo.r * (1.2 + Math.random() * 1.4); return { x: geo.cx + cos(a) * r * 2.2, y: geo.cy + sin(a) * r * 0.6 }; } : 'scatter';
    gather([{ pts: pts(w), at: where(w), arrive: () => { w.classList.remove('forming'); place(); } }], { from: src, dur: 620, hold: 90, fade: 300, big: 0.7 });
  },
  formAll(dur = 1250) {
    for (const w of list) w.classList.add('forming'); place();
    gather(list.map((w) => ({ pts: pts(w), at: where(w), arrive: () => { w.classList.remove('forming'); place(); } })), { from: dur > 1000 ? 'edges' : 'scatter', dur: dur * 0.8, stagger: dur > 1000 ? 60 : 35, hold: 120, fade: 380 });
  },
  burst(index) { const w = list[index]; if (w) burst([{ pts: pts(w), at: where(w) }], { force: 1.2, dur: 800 }); },
  // Call when the words' fonts or text changed.
  forget() { points = new WeakMap(); if (on) { measure(); place(); } },
};
