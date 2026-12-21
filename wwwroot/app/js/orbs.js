// Points of light that gather into a shape: the words of the menu as they appear or are chosen, the square of a game
// that starts. One canvas over the page, drawn only while points are moving; it is empty and still the rest of the time.
let cv = null, g = null, raf = 0, last = 0, dpr = 1, sprite = null, white = null, color = '';
let parts = [];

function ensure() {
  if (cv) return;
  cv = document.createElement('canvas'); cv.id = 'orbs'; cv.setAttribute('aria-hidden', 'true'); document.body.append(cv);
  g = cv.getContext('2d'); size(); addEventListener('resize', size);
}
function size() { if (!cv) return; dpr = Math.min(1.5, devicePixelRatio || 1); cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); }
function makeSprite(c) {
  const s = 32, x = new OffscreenCanvas(s, s), q = x.getContext('2d'), gr = q.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.2, c); gr.addColorStop(0.55, c + '55'); gr.addColorStop(1, c + '00'); q.fillStyle = gr; q.fillRect(0, 0, s, s); return x;
}
function colours() {
  const c = getComputedStyle(document.documentElement).getPropertyValue('--ice').trim() || '#28c8ff';
  // A registered colour reads back as rgb(…), not as it was written.
  if (c !== color) { color = c; const n = c.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/), hex = n ? '#' + n.slice(1, 4).map((v) => Math.round(+v).toString(16).padStart(2, '0')).join('') : /^#[0-9a-f]{6}$/i.test(c) ? c : '#28c8ff'; sprite = makeSprite(hex); white = makeSprite('#ffffff'); }
}
const calm = () => document.body.classList.contains('calm') || document.body.dataset.vfx === 'off';

// Where the light of a piece of text is, as offsets from its middle, at the size it has on screen.
export function textPoints(node, text, { gap, max = 520 } = {}) {
  const cs = getComputedStyle(node), px = parseFloat(cs.fontSize) || 40, step = gap || Math.max(2, Math.round(px / 13));
  const font = `${cs.fontStyle} ${cs.fontWeight} ${px}px ${cs.fontFamily}`, m = new OffscreenCanvas(8, 8).getContext('2d'); m.font = font; if ('letterSpacing' in m) m.letterSpacing = cs.letterSpacing;
  const w = Math.ceil(m.measureText(text).width) + 8, h = Math.ceil(px * 1.3), c = new OffscreenCanvas(w, h), x = c.getContext('2d');
  x.font = font; if ('letterSpacing' in x) x.letterSpacing = cs.letterSpacing; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillStyle = '#fff'; x.fillText(text, w / 2, h / 2);
  const d = x.getImageData(0, 0, w, h).data, out = [];
  for (let y = 0; y < h; y += step) for (let i = (y / step) & 1 ? step >> 1 : 0; i < w; i += step) if (d[(y * w + i) * 4 + 3] > 120) out.push([i - w / 2, y - h / 2]);
  if (out.length > max) { const k = out.length / max; return Array.from({ length: max }, (_, i) => out[Math.floor(i * k)]); }
  return out;
}
// A filled square with a brighter edge, for a game's logo.
export function squarePoints(side, step = Math.max(5, side / 22)) {
  const out = [], h = side / 2;
  for (let y = -h; y <= h; y += step) for (let x = -h; x <= h; x += step) { const edge = Math.abs(x) > h - step || Math.abs(y) > h - step; if (edge || Math.random() < 0.55) out.push([x, y]); }
  return out;
}

// groups: [{ pts, at: () => ({x, y, s}), arrive }]; from: 'scatter' | 'edges' | 'live' | {x, y} | (i) => ({x, y}).
export function gather(groups, { from = 'scatter', dur = 900, delay = 0, stagger = 0, hold = 140, fade = 380, big = 1 } = {}) {
  if (calm()) { groups.forEach((gr) => gr.arrive && gr.arrive()); return; }
  ensure(); colours(); const now = performance.now(), old = from === 'live' ? parts.filter((p) => p.a > 0.05) : [];
  if (from === 'live') parts = [];
  groups.forEach((gr, gi) => {
    const t0 = now + delay + gi * stagger, n = gr.pts.length; let told = false; gr.done = 0;
    gr.pts.forEach((pt, i) => {
      let sx, sy; const W = innerWidth, H = innerHeight;
      if (old.length) { const o = old[(i * 7) % old.length]; sx = o.x; sy = o.y; }
      else if (typeof from === 'function') ({ x: sx, y: sy } = from(i, n));
      else if (from && from.x !== undefined) { const a = Math.random() * Math.PI * 2, r = Math.random() * 40; sx = from.x + Math.cos(a) * r; sy = from.y + Math.sin(a) * r; }
      else if (from === 'edges') { const e = Math.random() * 4 | 0, f = Math.random(); [sx, sy] = [[f * W, -20], [W + 20, f * H], [f * W, H + 20], [-20, f * H]][e]; }
      else { const p = gr.at(), a = Math.random() * Math.PI * 2, r = (0.25 + Math.random() * 0.6) * Math.min(W, H) * 0.5 * big; sx = p.x + Math.cos(a) * r * 1.6; sy = p.y + Math.sin(a) * r; }
      const bend = (Math.random() - 0.5) * 260 * big;
      parts.push({ gr, pt, sx, sy, bend, t0: t0 + Math.random() * dur * 0.25, dur: dur * (0.6 + Math.random() * 0.4), hold: hold + Math.random() * 120, fade, z: 0.7 + Math.random() * 1.1, w: Math.random() < 0.18, x: sx, y: sy, a: 0, arrive: () => { if (!told && ++gr.done >= n * 0.82) { told = true; gr.arrive && gr.arrive(); } } });
    });
  });
  go();
}
// Everything flies apart from a point (a word that opens a place), or from text that is leaving.
export function burst(groups, { force = 1, dur = 700 } = {}) {
  if (calm()) return; ensure(); colours(); const now = performance.now();
  for (const gr of groups) { const p = gr.at(); for (const pt of gr.pts) { const x = p.x + pt[0] * p.s, y = p.y + pt[1] * p.s, a = Math.atan2(pt[1] || Math.random() - 0.5, pt[0] || Math.random() - 0.5) + (Math.random() - 0.5) * 0.8, v = (180 + Math.random() * 520) * force; parts.push({ fly: true, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t0: now, dur: dur * (0.5 + Math.random() * 0.5), z: 0.6 + Math.random(), w: Math.random() < 0.2, a: 1 }); } }
  go();
}
export const busy = () => parts.length > 0;

const ease = (k) => 1 - (1 - k) ** 3;
function frame(now) {
  raf = 0; const dt = Math.min(0.05, (now - last) / 1000); last = now;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight); g.globalCompositeOperation = 'lighter';
  const R = innerHeight / 1080;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i], t = now - p.t0;
    if (p.fly) { const k = t / p.dur; if (k >= 1) { parts.splice(i, 1); continue; } p.vx *= 0.93; p.vy *= 0.93; p.x += p.vx * dt; p.y += p.vy * dt; p.a = 1 - k; }
    else {
      if (t < 0) { p.a = 0; continue; }
      const k = Math.min(1, t / p.dur), e = ease(k), at = p.gr.at(), tx = at.x + p.pt[0] * at.s, ty = at.y + p.pt[1] * at.s;
      // A curve, not a line: the middle point is pushed sideways, so the points swirl in.
      const mx = (p.sx + tx) / 2 + p.bend * 0.6, my = (p.sy + ty) / 2 - p.bend * 0.35, u = 1 - e;
      p.px = p.x; p.py = p.y; p.x = u * u * p.sx + 2 * u * e * mx + e * e * tx; p.y = u * u * p.sy + 2 * u * e * my + e * e * ty;
      if (k >= 1) { p.arrive(); const h = t - p.dur; if (h > p.hold + p.fade) { parts.splice(i, 1); continue; } p.a = h < p.hold ? 1 : 1 - (h - p.hold) / p.fade; }
      else p.a = Math.min(1, k * 3);
      // A short streak behind a moving point.
      if (k < 1 && p.px !== undefined) { g.globalAlpha = p.a * 0.35; const s = 2.2 * p.z * R; g.drawImage(sprite, p.px - s, p.py - s, s * 2, s * 2); }
    }
    const s = (p.w ? 4.2 : 3) * p.z * R * (p.fly ? 1 : 1 + (1 - Math.min(1, t / (p.dur || 1))) * 0.8);
    g.globalAlpha = Math.max(0, p.a); g.drawImage(p.w ? white : sprite, p.x - s, p.y - s, s * 2, s * 2);
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  if (parts.length) raf = requestAnimationFrame(frame); else g.clearRect(0, 0, innerWidth, innerHeight);
}
function go() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
