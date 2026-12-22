// Rest: when nobody touched the menu for a while, everything steps back and the planet becomes a clock. Twelve crystals
// stand round it, one for each hour; the hour's crystal glows, light fills the crystals up to the minute, and seven
// sparks circle once a minute. Any key, button or movement brings everything back.
import { store, watch } from './store.js';
import { on } from './host.js';
import { fx } from './fx.js';
import { sound } from './sound.js';
import { input } from './input.js';
import { $, el, esc, fmt, layers } from './ui.js';

const { PI, sin, cos, min, max } = Math;
let node = null, raf = 0, at = performance.now(), poll = 0, playing = null, free = () => false, since = 0, was = null, moved = 0;
export const resting = () => !!node;
const touch = () => { at = performance.now(); };
export function init(isFree) {
  free = isFree; for (const t of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(t, (e) => { if (t === 'pointermove' && !e.movementX && !e.movementY) return; touch(); if (!node || performance.now() - since < 700) return; if (t === 'pointermove' && (moved += Math.abs(e.movementX) + Math.abs(e.movementY)) < 12) return; if (t === 'keydown') { e.preventDefault(); e.stopImmediatePropagation(); } wake(); }, { capture: true, passive: false });
  on('nowPlaying', (m) => { playing = m.playing && m.title ? m : null; if (node) line(); });
  poll = setInterval(() => { const m = +(store.own.look.rest ?? 10); if (input.last > at) at = input.last; if (m > 0 && !node && free() && performance.now() - at > m * 60000) rest(); }, 5000); watch('look', touch);
}
// The time the way you would say it.
const N = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'], PART = { 5: 'five', 10: 'ten', 15: 'a quarter', 20: 'twenty', 25: 'twenty-five', 30: 'half' };
export function inWords(d) { const m = Math.round(d.getMinutes() / 5) * 5, h = d.getHours() + (m > 30 ? 1 : 0), name = N[h % 12]; return m === 0 || m === 60 ? `${name} o\u2019clock` : m <= 30 ? `${PART[m]} past ${name}` : `${PART[60 - m]} to ${name}`; }
// The clocks that are drawn round the planet instead of the crystals.
function other(g, face, { cx, cy, r, s, m, h, d, ice, vio }) {
  const R0 = r * 1.5, dot = (x, y, q, c, o) => { g.globalAlpha = o; g.fillStyle = c; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); }, on = (a, q) => [cx + cos(a - PI / 2) * q, cy + sin(a - PI / 2) * q];
  if (face === 'hands') {
    for (let i = 0; i < 60; i++) { const a = (i / 60) * 2 * PI, k = i % 5 === 0, [x0, y0] = on(a, R0), [x1, y1] = on(a, R0 + (k ? r * 0.14 : r * 0.06)); g.globalAlpha = k ? 0.85 : 0.35; g.strokeStyle = k ? ice : vio; g.lineWidth = k ? 2 : 1; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
    for (const [a, len, w, c] of [[(h / 12) * 2 * PI, 0.95, 5, '#fff'], [(m / 60) * 2 * PI, 1.36, 3, ice], [(s / 60) * 2 * PI, 1.46, 1.3, vio]]) { const [x, y] = on(a, r * len); g.globalAlpha = 0.95; g.strokeStyle = c; g.shadowColor = c; g.shadowBlur = 14; g.lineCap = 'round'; g.lineWidth = w; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); } g.shadowBlur = 0; dot(cx, cy, 5, '#fff', 1);
  } else if (face === 'dots') {
    for (let i = 0; i < 60; i++) { const [x, y] = on((i / 60) * 2 * PI, R0); const lit = i <= s; dot(x, y, lit ? 4 : 2, lit ? ice : vio, lit ? 0.95 : 0.3); if (lit) dot(x, y, 10, ice, 0.12); }
    for (let i = 0; i < 12; i++) { const [x, y] = on((i / 12) * 2 * PI, R0 + r * 0.24), now = i === Math.floor(h) % 12; dot(x, y, now ? 7 : 3, now ? '#fff' : vio, now ? 1 : 0.5); }
  } else if (face === 'binary') {
    const u = r * 0.17, two = [d.getHours(), d.getMinutes(), d.getSeconds()].flatMap((v) => [Math.floor(v / 10), v % 10]); two.forEach((v, i) => { const x = cx + (i - 2.5) * u * 1.5 + (Math.floor(i / 2) - 1) * u * 0.6; for (let b = 0; b < 4; b++) { const yes = v & (1 << b), y = innerHeight * 0.2 - b * u * 1.05; dot(x, y, u * 0.32, yes ? ice : vio, yes ? 1 : 0.22); if (yes) dot(x, y, u * 0.7, ice, 0.14); } });
  }
  g.globalAlpha = 1;
}
const line = () => { const n = $('.rs-song', node); if (n) n.innerHTML = playing ? `<b>${esc(playing.title)}</b>${playing.artist ? ` <i>${esc(playing.artist)}</i>` : ''}` : ''; };
export function rest() {
  if (node) return; since = performance.now(); moved = 0; node = el('<div id="rest" role="img" aria-label="Clock"><canvas></canvas><div class="rs-t"><b></b><span></span><p class="rs-song"></p></div></div>'); document.body.append(node); document.body.classList.add('resting'); fx.place('rest'); sound.swell?.(0.4); line(); requestAnimationFrame(() => node?.classList.add('on'));
  was = input.first; input.first = () => { if (performance.now() - since > 700) wake(); return true; }; const c = $('canvas', node), g = c.getContext('2d'); let sec = -1;
  const calm = document.body.classList.contains('calm'), css = getComputedStyle(document.body), ice = css.getPropertyValue('--ice').trim(), vio = css.getPropertyValue('--violet').trim();
  const face = store.own.look.face || 'crystal', box = $('.rs-t', node); if (face === 'digits') box.classList.add('big'); if (face === 'words') box.classList.add('say');
  const draw = () => {
    if (!node) return; raf = requestAnimationFrame(draw); if (document.hidden) return; const D = min(1.5, devicePixelRatio || 1), W = innerWidth, H = innerHeight; if (c.width !== Math.round(W * D)) c.width = Math.round(W * D); if (c.height !== Math.round(H * D)) c.height = Math.round(H * D); g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
    const d = new Date(), s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = d.getHours() % 12; if (d.getSeconds() !== sec) { sec = d.getSeconds(); $('.rs-t b', node).textContent = face === 'words' ? inWords(d) : fmt.time(d, store.cfg.behavior.clock24 !== false); $('.rs-t span', node).textContent = d.toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }); }
    const cx = W / 2, cy = H * 0.485, r = min(H * 0.2, W * 0.118), rx = r * 2.45, ry = r * 0.92, tt = calm ? 0 : performance.now() / 1000, drift = sin(tt * 0.09) * 0.12, tilt = -9 * PI / 180, ps = (a, q = 1) => { const x = rx * q * cos(a), y = ry * q * sin(a); return [cx + x * cos(tilt) - y * sin(tilt), cy + x * sin(tilt) + y * cos(tilt)]; };
    g.globalCompositeOperation = 'lighter'; if (face !== 'crystal') return other(g, face, { cx, cy, r, s, m, h, d, ice, vio, tt });
    const rods = Array.from({ length: 12 }, (_, i) => ({ i, a: (i / 12) * 2 * PI - PI / 2 + drift })).sort((a, b) => sin(a.a) - sin(b.a));
    for (const { i, a } of rods) {
      const [x, y] = ps(a), near = (sin(a) + 1) / 2, k = 0.55 + near * 0.6, now = i === (h || 0), fill = now ? 1 : max(0, min(1, m / 5 - i)), hh = r * (now ? 0.36 : 0.23) * k, ww = r * (now ? 0.115 : 0.085) * k, sway = sin(tt * 0.6 + i * 1.7) * 0.09, tw = tt * 0.35 + i;
      if (near < 0.42 && Math.abs(x - cx) < r * 0.93) continue; // behind the planet
      g.save(); g.translate(x, y + sin(tt * 0.5 + i) * 4); g.rotate(sway); const col = now ? '#ffffff' : ice; for (let f = 0; f < 3; f++) {
        // A cut stone: six long faces meeting in a point above and below, turning slowly. The three in front are drawn.
        const q = tw % (PI / 3) + f * (PI / 3) - PI / 2 - PI / 6, b0 = q, x0 = sin(b0) * ww, x1 = sin(b0 + PI / 3) * ww, lit = 0.25 + 0.75 * Math.abs(cos(b0 + PI / 6 - 0.7));
        const gr = g.createLinearGradient(0, -hh, 0, hh); gr.addColorStop(0, vio); gr.addColorStop(max(0.01, 1 - fill), vio); gr.addColorStop(min(1, 1 - fill + 0.03), col); gr.addColorStop(1, col);
        g.globalAlpha = lit * (0.35 + near * 0.55) * (0.4 + fill * 0.6); g.fillStyle = gr; g.beginPath(); g.moveTo(0, -hh); g.lineTo(x0, -hh * 0.32); g.lineTo(x0, hh * 0.32); g.lineTo(0, hh); g.lineTo(x1, hh * 0.32); g.lineTo(x1, -hh * 0.32); g.closePath(); g.fill();
        g.globalAlpha = 0.55 * (0.4 + near * 0.6); g.strokeStyle = now || fill > 0 ? '#dff6ff' : vio; g.lineWidth = 0.7; g.stroke();
      }
      const aura = g.createRadialGradient(0, 0, 0, 0, 0, hh * 1.5); aura.addColorStop(0, fill > 0 ? ice : vio); aura.addColorStop(1, 'transparent'); g.globalAlpha = 0.16 + 0.14 * fill; g.fillStyle = aura; g.fillRect(-hh * 1.5, -hh * 1.5, hh * 3, hh * 3);
      if (now) { const gl = g.createRadialGradient(0, 0, 0, 0, 0, hh * 1.7); gl.addColorStop(0, ice); gl.addColorStop(1, 'transparent'); g.globalAlpha = 0.34 + 0.08 * sin(tt * 1.4); g.fillStyle = gl; g.fillRect(-hh * 2, -hh * 2, hh * 4, hh * 4); } g.restore();
    }
    for (let o = 0; o < 7; o++) for (let j = 0; j < 16; j++) { const a = ((s - j * 0.16) / 60) * 2 * PI - PI / 2 + (o / 7) * 0.5 - 0.21, q = 1.2 + 0.09 * sin(o * 2.3 + tt * 0.5), [x, y] = ps(a, q), near = (sin(a) + 1) / 2; if (near < 0.4 && Math.abs(x - cx) < r * 0.9) continue; const rr = (o ? 2.1 : 3.4) * (1 - j / 16) * (0.6 + near * 0.6); g.globalAlpha = (1 - j / 16) * (o ? 0.55 : 1); g.fillStyle = o % 3 === 1 ? vio : o ? ice : '#fff'; g.beginPath(); g.arc(x, y - o * 1.5, rr, 0, 7); g.fill(); }
  }; draw();
}
export function wake() { if (!node) return; const n = node; node = null; cancelAnimationFrame(raf); touch(); input.first = was; document.body.classList.remove('resting'); n.classList.remove('on'); fx.place('menu'); sound.play('open'); setTimeout(() => n.remove(), 700); }
