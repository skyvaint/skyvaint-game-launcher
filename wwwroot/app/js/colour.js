// Colour sums: OKLCH (lightness, strength, hue the way eyes see them), how well one colour reads on another, a whole theme
// from one colour, and the main colours of a picture. No page parts here.
const { PI, cbrt, cos, sin, atan2, hypot, max, min, round, abs } = Math;
export const isHex = (h) => /^#[0-9a-f]{6}$/i.test(h || '');
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), unlin = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const hex = (r, g, b) => '#' + [r, g, b].map((v) => max(0, min(255, round(v))).toString(16).padStart(2, '0')).join('');

export function toLch(h) {
  const [r, g, b] = rgb(h).map((v) => lin(v / 255)), l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, hypot(A, B), ((atan2(B, A) * 180) / PI + 360) % 360];
}
function raw(L, C, H) {
  const a = C * cos((H * PI) / 180), b = C * sin((H * PI) / 180), l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
// A colour a screen can show: the strength gives way before the lightness or the hue does.
export function fromLch(L, C, H) {
  L = max(0, min(1, L)); const ok = (c) => c.every((v) => v >= -0.0005 && v <= 1.0005); let c = raw(L, C, H);
  if (!ok(c)) { let lo = 0, hi = C; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (ok(raw(L, m, H))) lo = m; else hi = m; } c = raw(L, lo, H); }
  return hex(...c.map((v) => unlin(max(0, v)) * 255));
}
export const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return hex(...x.map((v, i) => v + (y[i] - v) * k)); };
const light = (h) => { const [r, g, b] = rgb(h).map((v) => lin(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = light(a), y = light(b); return (max(x, y) + 0.05) / (min(x, y) + 0.05); };
// The same colour, only as much lighter as it takes to be read on that background.
export function readable(h, on, want = 4.5) { let [L, C, H] = toLch(h), out = h; for (let i = 0; i < 40 && contrast(out, on) < want && L < 1; i++) { L += 0.02; out = fromLch(L, C, H); } return out; }

export const HARMONY = [['near', 'Close by', [28, -24]], ['opposite', 'Opposite', [180, 150]], ['split', 'Split', [150, -150]], ['three', 'Three ways', [120, 240]], ['four', 'Four ways', [90, 180]], ['same', 'One colour', [0, 0]]];
// A whole theme out of one colour. depth: how much of it is in the dark parts (0 black, 1 clearly tinted).
export function grow(seed, { harmony = 'near', depth = 0.5, soft = 0.5 } = {}) {
  const [L0, C0, H] = toLch(seed), [d1, d2] = (HARMONY.find((x) => x[0] === harmony) || HARMONY[0])[2], C = min(C0, 0.26), L = max(0.7, min(0.88, L0)), grey = C0 < 0.03;
  const bg = fromLch(0.075 + 0.05 * depth, grey ? 0 : 0.012 + 0.03 * depth, H), panel = fromLch(0.13 + 0.05 * depth, grey ? 0 : 0.014 + 0.035 * depth, H), on = (h, w = 4.5) => readable(h, panel, w);
  const accent = on(fromLch(L, max(grey ? 0 : 0.08, C), H)), extra = on(fromLch(harmony === 'same' ? 0.62 : 0.7, grey ? 0 : max(0.1, C * 0.95), H + d1), 3), tint = grey ? 0 : 0.02 + 0.03 * soft;
  return { c: { accent, heading: on(fromLch(0.93, tint * 1.6, harmony === 'same' ? H : H + d2 * 0.12)), keys: on(fromLch(0.88, tint * 2, H + d1 * 0.3)), ink: fromLch(0.945, tint * 0.5, H), mist: on(fromLch(0.7, tint, H)), faint: on(fromLch(0.54, tint, H), 3), good: on(fromLch(0.85, 0.17, 155)), warn: on(fromLch(0.84, 0.14, 78)), bad: on(fromLch(0.7, 0.19, abs(((H - 22 + 540) % 360) - 180) < 24 ? 45 : 22)), extra, lines: fromLch(0.78, tint * 1.8, H), panel, bg }, sky: [accent, extra, fromLch(0.55, max(0.1, C), H + d2)] };
}

// The strongest colours of a picture, most important first; hues at least 35 degrees apart.
export function strongest(img, n = 3) {
  const S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, S, S); const d = g.getImageData(0, 0, S, S).data, bins = Array.from({ length: 36 }, () => ({ w: 0, L: 0, C: 0, x: 0, y: 0 })); let grey = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const [L, C, H] = toLch(hex(d[i], d[i + 1], d[i + 2])); if (C < 0.035 || L < 0.18) { grey++; continue; } const w = C * C * (1 - abs(L - 0.68)) * 100, b = bins[(H / 10) | 0]; b.w += w; b.L += L * w; b.C += C * w; b.x += cos((H * PI) / 180) * w; b.y += sin((H * PI) / 180) * w; }
  const out = []; for (const b of bins.filter((x) => x.w > 0).sort((a, b) => b.w - a.w)) { const h = ((atan2(b.y, b.x) * 180) / PI + 360) % 360; if (out.some((o) => abs(((o.h - h + 540) % 360) - 180) < 35)) continue; out.push({ h, c: fromLch(max(0.6, min(0.85, b.L / b.w)), max(0.09, b.C / b.w), h) }); if (out.length === n) break; }
  return out.length ? out.map((o) => o.c) : ['#d8dee6'];
}
