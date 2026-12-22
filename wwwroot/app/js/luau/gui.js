// Where everything on a Roblox screen ends up, worked out from the same numbers Roblox uses: UDim2, anchor points, lists,
// grids, padding, aspect ratios. Both sides use it: the runner for AbsoluteSize, the page to draw (js/screen.js).
// A node: { i: id, c: class, n: name, p: { plain values }, ch: [nodes] }. UDim2 = [scale, offset, scale, offset].
export const FS = 0.87; // a letter's size inside Roblox's TextSize, which is the height of the line
export const fontOf = (p) => { const f = p.Font || ''; return { fam: /Code|Mono/.test(f) ? "'Cascadia Mono', Consolas, monospace" : /Bangers|Luckiest|Fredoka|Cartoon|Creepster/.test(f) ? "'Comic Sans MS', 'Segoe UI', sans-serif" : /Merri|Garamond|Bodoni|Antique|Fantasy/.test(f) ? 'Georgia, serif' : "'Segoe UI', sans-serif", w: /Black|Heavy/.test(f) ? 800 : /Bold|Luckiest|Fredoka/.test(f) ? 700 : /SemiBold/.test(f) ? 600 : /Medium/.test(f) ? 500 : /Light/.test(f) ? 300 : 400 }; };
let pen = null;
export function measure(text, size, font, wrap = Infinity) {
  pen ||= new OffscreenCanvas(8, 8).getContext('2d'); pen.font = `${font.w} ${size * FS}px ${font.fam}`; let w = 0, n = 0; const len = (s) => pen.measureText(s).width;
  for (const line of String(text).split('\n')) { if (wrap === Infinity || len(line) <= wrap) { w = Math.max(w, len(line)); n++; continue; } let now = ''; for (const word of line.split(' ')) { const next = now ? now + ' ' + word : word; if (now && len(next) > wrap) { w = Math.max(w, len(now)); n++; now = word; } else now = next; } w = Math.max(w, len(now)); n++; }
  return { w, h: n * size };
}
const plain = (p) => (p.RichText ? String(p.Text).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '') : p.Text === '' && p.PlaceholderText ? p.PlaceholderText : p.Text);
export const comp = (n, c) => n.ch.find((x) => x.c === c && x.p.Enabled !== false);
// The biggest letters that still fit, as TextScaled looks for them.
export function fitText(p, w, h, k = 1, most = 100, least = 1) { const f = fontOf(p), t = plain(p); let lo = least, hi = most; while (hi - lo > 0.5) { const m = (lo + hi) / 2, s = measure(t, m * k, f, w); if (s.h <= h && s.w <= w) lo = m; else hi = m; } return Math.floor(lo * 2) / 2; }

export function layout(roots, W, H) {
  const out = new Map(), len = (s, o, p, k) => s * p + o * k, at = (a, n) => (/Center/.test(a) ? n / 2 : /Right|Bottom/.test(a) ? n : 0);
  const pads = (n, w, h, k) => { const q = comp(n, 'UIPadding')?.p; return q ? { l: len(...q.PaddingLeft, w, k), r: len(...q.PaddingRight, w, k), t: len(...q.PaddingTop, h, k), b: len(...q.PaddingBottom, h, k) } : { l: 0, r: 0, t: 0, b: 0 }; };
  // How big one thing is, in a space of pw x ph. cell: a grid has decided already.
  function size(n, pw, ph, k0, cell) {
    const k = k0 * (comp(n, 'UIScale')?.p.Scale ?? 1), z = k / k0, [a, b, c, d] = n.p.Size; let w = cell ? cell[0] * z : len(a, b, pw, k0) * z, h = cell ? cell[1] * z : len(c, d, ph, k0) * z; const m = comp(n, 'UISizeConstraint')?.p, r = comp(n, 'UIAspectRatioConstraint')?.p, auto = n.p.AutomaticSize || 'None';
    if (auto !== 'None' && !cell) {
      const p = pads(n, w, h, k), X = /X/.test(auto), Y = /Y/.test(auto); if (n.p.Text !== undefined) { const f = fontOf(n.p), t = plain(n.p); if (X) w = Math.max(w, measure(t, n.p.TextSize * k, f).w + p.l + p.r + 1); if (Y) h = Math.max(h, measure(t, n.p.TextSize * k, f, n.p.TextWrapped ? Math.max(1, w - p.l - p.r) : Infinity).h + p.t + p.b); }
      const e = arrange(n, w, h, k, false); if (X) w = Math.max(w, e.w); if (Y) h = Math.max(h, X ? arrange(n, w, h, k, false).h : e.h);
    }
    if (m) { w = Math.min(Math.max(w, m.MinSize[0] * k), m.MaxSize[0] * k); h = Math.min(Math.max(h, m.MinSize[1] * k), m.MaxSize[1] * k); } if (r?.AspectRatio > 0) { const q = r.AspectRatio; if (/ScaleWithParent/.test(r.AspectType || '')) { if (/Height/.test(r.DominantAxis || '')) w = h * q; else h = w / q; } else if (w / h > q) w = h * q; else h = w / q; } return { w: Math.max(0, w), h: Math.max(0, h), k };
  }
  // Puts the children of n in their places and says how much room they take.
  function arrange(n, w, h, k, keep = true) {
    const p = pads(n, w, h, k), iw = w - p.l - p.r, ih = h - p.t - p.b, list = comp(n, 'UIListLayout')?.p, grid = comp(n, 'UIGridLayout')?.p, L = list || grid; let kids = n.ch.filter((x) => x.p.Size && x.p.Visible !== false), ex = 0, ey = 0; const put = (x, s, X, Y) => { ex = Math.max(ex, X + s.w); ey = Math.max(ey, Y + s.h); if (keep) { out.set(x.i, { x: X, y: Y, ...s }); inside(x, s); } };
    if (L) kids = kids.map((x, i) => [x, i]).sort(([a, i], [b, j]) => (L.SortOrder === 'LayoutOrder' ? a.p.LayoutOrder - b.p.LayoutOrder : a.n < b.n ? -1 : a.n > b.n ? 1 : 0) || i - j).map(([x]) => x);
    if (list) {
      const v = list.FillDirection !== 'Horizontal', ss = kids.map((x) => size(x, iw, ih, k)), gap = len(...list.Padding, v ? ih : iw, k), M = v ? 'h' : 'w', every = list[v ? 'VerticalFlex' : 'HorizontalFlex'] === 'Fill', flex = kids.map((x, i) => (every || comp(x, 'UIFlexItem')?.p.FlexMode === 'Fill' ? ss[i] : null)).filter(Boolean); if (flex.length) { const left = (v ? ih : iw) - gap * (kids.length - 1) - ss.reduce((a, s) => a + s[M], 0); flex.forEach((s) => { s[M] = Math.max(0, s[M] + left / flex.length); }); } const all = ss.reduce((a, s) => a + (v ? s.h : s.w), 0) + gap * Math.max(0, kids.length - 1); let q = v ? at(list.VerticalAlignment, ih - all) : at(list.HorizontalAlignment, iw - all);
      kids.forEach((x, i) => { const s = ss[i]; if (v) put(x, s, p.l + at(list.HorizontalAlignment, iw - s.w), p.t + q); else put(x, s, p.l + q, p.t + at(list.VerticalAlignment, ih - s.h)); q += (v ? s.h : s.w) + gap; }); if (keep) out.set('c' + n.i, v ? { w: Math.max(0, ...ss.map((s) => s.w)), h: all } : { w: all, h: Math.max(0, ...ss.map((s) => s.h)) });
    } else if (grid) {
      const [a, b, c, d] = grid.CellSize, [e, f, g, i0] = grid.CellPadding, cell = [len(a, b, iw, k), len(c, d, ih, k)], gx = len(e, f, iw, k), gy = len(g, i0, ih, k), across = grid.FillDirection !== 'Vertical', fit = Math.max(1, Math.floor(((across ? iw + gx : ih + gy) + 0.01) / ((across ? cell[0] + gx : cell[1] + gy) || 1))), per = grid.FillDirectionMaxCells > 0 ? Math.min(fit, grid.FillDirectionMaxCells) : fit, used = Math.min(per, kids.length), rows = Math.ceil(kids.length / per), tw = (across ? used : rows) * (cell[0] + gx) - gx, th = (across ? rows : used) * (cell[1] + gy) - gy, ox = at(grid.HorizontalAlignment, iw - tw), oy = at(grid.VerticalAlignment, ih - th);
      kids.forEach((x, i) => { const s = size(x, iw, ih, k, cell), q = i % per, r = Math.floor(i / per); put(x, s, p.l + ox + (across ? q : r) * (cell[0] + gx), p.t + oy + (across ? r : q) * (cell[1] + gy)); }); if (keep) out.set('c' + n.i, { w: Math.max(0, tw), h: Math.max(0, th) });
    } else for (const x of kids) { const s = size(x, iw, ih, k), [a, b, c, d] = x.p.Position; put(x, s, p.l + len(a, b, iw, k) - s.w * x.p.AnchorPoint[0], p.t + len(c, d, ih, k) - s.h * x.p.AnchorPoint[1]); }
    return { w: kids.length ? ex + p.r : 0, h: kids.length ? ey + p.b : 0 };
  }
  function inside(n, s) {
    if (n.c !== 'ScrollingFrame') { arrange(n, s.w, s.h, s.k); return; } const [a, b, c, d] = n.p.CanvasSize, auto = n.p.AutomaticCanvasSize || 'None'; let cw = Math.max(s.w, len(a, b, s.w, s.k)), ch = Math.max(s.h, len(c, d, s.h, s.k)); const e = arrange(n, cw, ch, s.k); if (/X/.test(auto)) cw = Math.max(cw, e.w); if (/Y/.test(auto)) ch = Math.max(ch, e.h); Object.assign(out.get(n.i), { cw, ch });
  }
  for (const r of roots) { out.set(r.i, { x: 0, y: 0, w: W, h: H, k: 1 }); arrange(r, W, H, 1); } return out;
}
// How an easing moves, from 0 to 1.
export function ease(t, style = 'Quad', dir = 'Out') {
  const s = 1.70158, F = { Linear: (x) => x, Sine: (x) => 1 - Math.cos((x * Math.PI) / 2), Quad: (x) => x * x, Cubic: (x) => x ** 3, Quart: (x) => x ** 4, Quint: (x) => x ** 5, Exponential: (x) => (x ? 2 ** (10 * x - 10) : 0), Circular: (x) => 1 - Math.sqrt(1 - x * x), Back: (x) => (s + 1) * x ** 3 - s * x * x, Elastic: (x) => (x <= 0 || x >= 1 ? x : -(2 ** (10 * x - 10)) * Math.sin(((x * 10 - 10.75) * 2 * Math.PI) / 3)), Bounce: (x) => { let y = 1 - x; const n = 7.5625, d = 2.75; y = y < 1 / d ? n * y * y : y < 2 / d ? n * (y -= 1.5 / d) * y + 0.75 : y < 2.5 / d ? n * (y -= 2.25 / d) * y + 0.9375 : n * (y -= 2.625 / d) * y + 0.984375; return 1 - y; } }, f = F[style] || F.Quad;
  return dir === 'In' ? f(t) : dir === 'InOut' ? (t < 0.5 ? f(t * 2) / 2 : 1 - f(2 - t * 2) / 2) : 1 - f(1 - t);
}
