// The mouse: how the pointer looks, what it leaves behind, and what a click does. The canvas for it exists only while
// something on it still moves.
import { store } from './store.js';
import { still } from './ui.js';

export const CURSORS = [['windows', 'Like Windows'], ['dot', 'Dot'], ['ring', 'Ring'], ['cross', 'Cross'], ['arrow', 'Arrow of light'], ['blade', 'Blade'], ['diamond', 'Diamond'], ['pixel', 'Pixel hand'], ['aim', 'Aim'], ['star', 'Star']];
export const TRAILS = [['off', 'None'], ['comet', 'Comet'], ['ribbon', 'Ribbon'], ['sparks', 'Sparks'], ['stars', 'Stars'], ['bubbles', 'Bubbles'], ['pixels', 'Pixels'], ['smoke', 'Smoke']];
export const CLICKS = [['wave', 'Wave'], ['ring', 'Ring'], ['burst', 'Burst'], ['stars', 'Stars'], ['pixels', 'Pixels'], ['hearts', 'Hearts'], ['shards', 'Shards'], ['off', 'None']];
let col = ['#28c8ff', '#8f5bff', '#ffffff'], cv = null, g = null, raf = 0, last = 0, bits = [], line = [], px = 0, py = 0;
const { PI, random: R, cos, sin, max, min, hypot } = Math, m = () => store.own.mouse, quiet = () => still() || document.body.dataset.vfx === 'off';

const SHAPE = {
  dot: (a, b) => [32, 16, 16, `<circle cx="16" cy="16" r="9" fill="${a}" opacity=".25"/><circle cx="16" cy="16" r="4.5" fill="${b}" stroke="${a}" stroke-width="1.6"/>`],
  ring: (a) => [32, 16, 16, `<circle cx="16" cy="16" r="9.5" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="4"/><circle cx="16" cy="16" r="9.5" fill="none" stroke="${a}" stroke-width="2"/><circle cx="16" cy="16" r="1.8" fill="#fff"/>`],
  cross: (a) => [32, 16, 16, `<path d="M16 3v9M16 20v9M3 16h9M20 16h9" stroke="#000" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"/><path d="M16 3v9M16 20v9M3 16h9M20 16h9" stroke="${a}" stroke-width="1.8" stroke-linecap="round"/>`],
  arrow: (a, b) => [32, 4, 3, `<path d="M4 3l19 10.5-8.6 2.4L10.500 25z" fill="#05080f" stroke="${a}" stroke-width="2" stroke-linejoin="round"/><path d="M8 7.500l9 5.200-4.600 1.300z" fill="${b}" opacity=".85"/>`],
  blade: (a, b) => [32, 3, 3, `<path d="M3 3l21 7-11 3-3 11z" fill="${a}"/><path d="M3 3l10 10-3 11z" fill="${b}" opacity=".7"/>`],
  diamond: (a, b) => [32, 16, 4, `<path d="M16 4l7 10-7 13-7-13z" fill="#05080f" stroke="${a}" stroke-width="1.8" stroke-linejoin="round"/><path d="M16 8l3.500 6L16 20.500 12.500 14z" fill="${b}"/>`],
  pixel: (a) => [32, 11, 3, `<path d="M10 3h3v9h3v2h3v2h4v2h2v7h-2v4H11v-3H9v-3H7v-3H5v-4h3v2h2z" fill="#05080f" stroke="${a}" stroke-width="1.5"/>`],
  aim: (a, b) => [32, 16, 16, `<path d="M4 10V4h6M22 4h6v6M28 22v6h-6M10 28H4v-6" fill="none" stroke="${a}" stroke-width="2"/><circle cx="16" cy="16" r="2.200" fill="${b}"/>`],
  star: (a, b) => [32, 16, 16, `<path d="M16 2q1.500 12.500 14 14-12.500 1.500-14 14-1.500-12.500-14-14 12.500-1.500 14-14z" fill="${b}" stroke="${a}" stroke-width="1.300"/>`],
};
export function cursorUrl(k, size = 1) { const s = SHAPE[k]; if (!s) return ''; const [box, x, y, art] = s(col[0], '#ffffff'), n = Math.round(box * size); return [`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 ${box} ${box}">${art}</svg>`)}`, Math.round(x * size), Math.round(y * size)]; }
export function dress(colours) {
  if (colours) col = colours; const o = m(), c = cursorUrl(o.cursor, o.size); document.body.classList.toggle('own-cursor', !!c); document.body.dataset.click = o.click;
  if (c) document.documentElement.style.setProperty('--cursor', `url("${c[0]}") ${c[1]} ${c[2]}, auto`); else document.documentElement.style.removeProperty('--cursor');
}

function wake() {
  if (!cv) { cv = document.createElement('canvas'); cv.id = 'trail'; cv.setAttribute('aria-hidden', 'true'); document.body.append(cv); g = cv.getContext('2d'); }
  if (cv.width !== innerWidth || cv.height !== innerHeight) { cv.width = innerWidth; cv.height = innerHeight; } if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
}
const bit = (x, y, o) => { if (bits.length < 420) bits.push({ x, y, vx: 0, vy: 0, t: 0, n: 0.6, r: 3, a: R() * 7, c: col[(R() * 3) | 0], w: R() * 6 - 3, ...o }); };
const sparkle = (x, y, r) => { g.beginPath(); g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y); g.quadraticCurveTo(x, y, x, y + r); g.quadraticCurveTo(x, y, x - r, y); g.quadraticCurveTo(x, y, x, y - r); g.fill(); };
const heart = (x, y, r) => { g.beginPath(); g.moveTo(x, y + r); g.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.8, y - r * 1.2, x, y - r * 0.3); g.bezierCurveTo(x + r * 0.8, y - r * 1.2, x + r * 1.6, y - r * 0.2, x, y + r); g.fill(); };
function frame(now) {
  raf = 0; const d = min(0.05, (now - last) / 1000); last = now; g.clearRect(0, 0, cv.width, cv.height); g.globalCompositeOperation = 'lighter';
  line = line.filter((p) => now - p.t < 380); const kind = m().trail;
  if (line.length > 1 && (kind === 'comet' || kind === 'ribbon')) for (let i = 1; i < line.length; i++) { const p = line[i - 1], q = line[i], k = 1 - (now - q.t) / 380; g.strokeStyle = kind === 'ribbon' ? col[i % 2] : col[0]; g.globalAlpha = k * (kind === 'ribbon' ? 0.55 : 0.8); g.lineWidth = (kind === 'ribbon' ? 9 + sin(i * 0.5) * 4 : 7) * k * m().size; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }
  bits = bits.filter((b) => (b.t += d) < b.n);
  for (const b of bits) {
    const k = 1 - b.t / b.n; b.x += b.vx * d; b.y += b.vy * d; b.vy += (b.g || 0) * d; b.vx *= 1 - 1.8 * d; b.a += b.w * d; g.globalAlpha = k * (b.o || 1); g.fillStyle = g.strokeStyle = b.c; const r = b.r * (b.grow ? 1 + (1 - k) * b.grow : 0.4 + 0.6 * k);
    if (b.k === 'ring') { g.lineWidth = 2.4 * k; g.beginPath(); g.arc(b.x, b.y, r, 0, PI * 2); g.stroke(); } else if (b.k === 'star') sparkle(b.x, b.y, r * 2); else if (b.k === 'heart') heart(b.x, b.y, r * 1.5); else if (b.k === 'px') g.fillRect(Math.round((b.x - r) / 4) * 4, Math.round((b.y - r) / 4) * 4, 5, 5);
    else if (b.k === 'shard') { g.beginPath(); g.moveTo(b.x + cos(b.a) * r * 2.4, b.y + sin(b.a) * r * 2.4); g.lineTo(b.x + cos(b.a + 2.4) * r, b.y + sin(b.a + 2.4) * r); g.lineTo(b.x + cos(b.a - 2.4) * r, b.y + sin(b.a - 2.4) * r); g.fill(); }
    else if (b.k === 'smoke') { const l = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, r * 5); l.addColorStop(0, b.c); l.addColorStop(1, 'transparent'); g.fillStyle = l; g.fillRect(b.x - r * 5, b.y - r * 5, r * 10, r * 10); } else { g.beginPath(); g.arc(b.x, b.y, r, 0, PI * 2); g.fill(); }
  }
  g.globalAlpha = 1; if (bits.length || line.length > 1) raf = requestAnimationFrame(frame); else { line = []; cv.remove(); cv = null; }
}
addEventListener('pointermove', (e) => {
  const o = m?.(), kind = store.cfg?.skyvaint?.mouse?.trail; if (!kind || kind === 'off' || quiet() || e.pointerType === 'touch') return; const x = e.clientX, y = e.clientY, far = hypot(x - px, y - py); if (far < 3) return; px = x; py = y;
  if (kind === 'comet' || kind === 'ribbon') { line.push({ x, y, t: performance.now() }); if (line.length > 60) line.shift(); return wake(); }
  const n = min(4, max(1, Math.round((far / 9) * o.amount))), s = o.size; for (let i = 0; i < n; i++) bit(x + R() * 8 - 4, y + R() * 8 - 4, { sparks: { vx: R() * 90 - 45, vy: R() * 60 - 50, g: 220, r: 1.7 * s }, stars: { k: 'star', vy: 26, r: (2 + 2.500 * R()) * s, n: 0.8 }, bubbles: { k: 'ring', vy: -40 - 30 * R(), r: (2 + 5 * R()) * s, grow: 0.5, n: 0.9 }, pixels: { k: 'px', vy: 40, r: 2, n: 0.55 }, smoke: { k: 'smoke', vy: -22, r: 3.500 * s, grow: 1.500, o: 0.12, n: 0.9 } }[kind]); wake();
}, { passive: true });
export function click(x, y, kind = m().click) {
  if (kind === 'off' || kind === 'wave' || quiet()) return; const s = m().size, all = (n, f) => { for (let i = 0; i < n * m().amount; i++) { const a = (i / n) * PI * 2 + R() * 0.4, v = 90 + R() * 170; bit(x, y, { vx: cos(a) * v, vy: sin(a) * v, ...f(i) }); } };
  if (kind === 'ring') { bit(x, y, { k: 'ring', r: 6 * s, grow: 7, n: 0.5, c: col[0] }); bit(x, y, { k: 'ring', r: 3 * s, grow: 9, n: 0.7, c: col[1] }); } else if (kind === 'burst') all(20, () => ({ r: 2.200 * s, g: 160 })); else if (kind === 'stars') all(10, () => ({ k: 'star', r: (2.500 + 2 * R()) * s, n: 0.8 })); else if (kind === 'pixels') all(18, () => ({ k: 'px', n: 0.5 })); else if (kind === 'hearts') all(8, () => ({ k: 'heart', r: (3 + 2 * R()) * s, g: -120, n: 0.9 })); else if (kind === 'shards') all(12, () => ({ k: 'shard', r: 4 * s, w: 6, n: 0.65 }));
  wake();
}
addEventListener('pointerdown', (e) => { if (e.button === 0 && store.cfg?.skyvaint?.mouse) click(e.clientX, e.clientY); }, { passive: true });
