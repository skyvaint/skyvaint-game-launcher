// Your games as a galaxy. Each game is a body on a spiral: the arm is where it comes from, the nearer to the middle the
// later you played it, the bigger the more hours it has. Each shows its icon and nothing else; drag one and it stays where
// you put it. Drawn on one canvas; fly with the mouse, the arrows or a stick.
import { thumb, isVideo, hue, PLATFORM, timeOf } from './library.js';
import { store, save } from './store.js';
import { sound } from './sound.js';
import { $, el, esc, fmt, clamp, toast } from './ui.js';

const { PI, sin, cos, sqrt, min, max, hypot } = Math, TILT = 0.58, SPAN = 620;
const TINT = { steam: 205, epic: 268, riot: 352, roblox: 190, emu: 320, ubisoft: 225, ea: 12, gog: 285, custom: 160, app: 45, site: 95 };
const keep = { x: 0, y: 0, z: 0, sel: '' }, pics = new Map();
const rnd = (n) => { const v = sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const DUST = Array.from({ length: 2600 }, (_, i) => { const r = 40 + rnd(i) ** 0.7 * SPAN * 1.12, arm = Math.floor(rnd(i + 0.3) * 4) * (PI / 2); return { r, a: arm + r * 0.0062 + (rnd(i + 0.6) - 0.5) * (1.5 - r / SPAN), s: 0.5 + rnd(i + 0.9) * 1.5, o: 0.12 + rnd(i + 0.2) * 0.5, c: Math.floor(rnd(i + 0.8) * 3) }; });
const FAR = Array.from({ length: 260 }, (_, i) => [rnd(i + 0.11), rnd(i + 0.47), 0.4 + rnd(i + 0.71) * 1.1, rnd(i + 0.93) * 7]);

// Where you put them yourself, by game.
const placed = () => (store.own.games.galaxy ||= {});
function lay(items) {
  const arms = [...new Set(items.map((x) => x.platform))].sort((a, b) => items.filter((x) => x.platform === b).length - items.filter((x) => x.platform === a).length), order = [...items].sort((a, b) => b.last - a.last || b.seconds - a.seconds || a.name.localeCompare(b.name)), top = max(1, ...items.map((x) => x.seconds)), n = arms.map(() => 0), out = [];
  order.forEach((x, i) => { const k = arms.indexOf(x.platform), j = n[k]++, r = 92 + (SPAN - 92) * sqrt((i + 0.5) / order.length), a = (k / arms.length) * 2 * PI + r * 0.0062 + (arms.length < 3 ? (j % 5) * 1.31 : ((j % 3) - 1) * 0.3), size = 19 + 21 * sqrt(x.seconds / top); out.push({ x: r * cos(a), y: r * sin(a), r: size, item: x, tint: TINT[x.platform] ?? hue(x.platform), name: x.name, ph: rnd(i) * 7 }); });
  // A few rounds of pushing apart, so no two bodies cover each other.
  for (let t = 0; t < 60; t++) for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) { const p = out[i], q = out[j], dx = q.x - p.x, dy = (q.y - p.y) * TILT, d = hypot(dx, dy) || 1, need = p.r + q.r + 18; if (d < need) { const m = (need - d) / 2 / d; p.x -= dx * m; q.x += dx * m; p.y -= (dy * m) / TILT; q.y += (dy * m) / TILT; } }
  const own = placed(); for (const p of out) { p.hx = p.x; p.hy = p.y; const at = own[p.item.key]; if (Array.isArray(at)) [p.x, p.y] = at; }
  return out;
}
// The icon; without one the cover cut square, and without that the first letter.
function picture(x) {
  let e = pics.get(x.key); const l = [x.icon, x.cover, x.wide].filter((v) => v && !isVideo(v)), id = l.join('|');
  if (!e || e.id !== id) { e = { id, img: null }; pics.set(x.key, e); const mine = e, next = (k) => { if (k >= l.length) return; const i = new Image(); i.decoding = 'async'; i.onload = () => { mine.img = i; }; i.onerror = () => next(k + 1); i.src = thumb(l[k], 192); }; next(0); }
  return e.img;
}

export function galaxy(box, items, { start, more, chosen }) {
  const node = el('<div class="gx"><canvas tabindex="0" aria-label="Your games as a galaxy. Move with the arrows, Enter starts."></canvas><div class="gx-card" role="status"></div><div class="gx-tip"><p>Drag a planet to put it where you like. Near the middle: played lately. Bigger: more hours.</p><button class="btn quiet">Put them back</button></div></div>'), c = $('canvas', node), g = c.getContext('2d'), card = $('.gx-card', node); box.append(node);
  const out = lay(items), reset = $('.gx-tip button', node), tidy = () => { reset.hidden = !out.some((p) => placed()[p.item.key]); }; tidy(); let W = 0, H = 0, D = 1, alive = true, raf = 0, last = 0, T = 0, over = null, drag = null, fresh = !keep.z; const calm = document.body.classList.contains('calm'), css = getComputedStyle(document.body), ice = css.getPropertyValue('--ice').trim() || '#28c8ff', vio = css.getPropertyValue('--violet').trim() || '#8f5bff';
  const fit = () => min(W / (SPAN * 2.25), H / (SPAN * 2.05 * TILT)), cam = { x: keep.x, y: keep.y, z: keep.z || 0.1 }, want = { x: keep.x, y: keep.y, z: keep.z || 1 }; let sel = out.find((p) => p.item.key === keep.sel) || null;
  const size = () => { const r = node.getBoundingClientRect(); if (!r.width) return; W = r.width; H = r.height; D = min(2, devicePixelRatio || 1); c.width = W * D; c.height = H * D; }, ro = new ResizeObserver(size); ro.observe(node); size(); if (fresh) want.z = fit();
  const sx = (x) => W / 2 + (x - cam.x) * cam.z, sy = (y) => H / 2 + (y - cam.y) * TILT * cam.z;
  // Everything glides home, and one click undoes it.
  reset.onclick = () => { const was = store.own.games.galaxy; store.own.games.galaxy = {}; save(); for (const p of out) p.to = [p.hx, p.hy]; tidy(); sound.play('back'); c.focus({ preventScroll: true }); toast('Every planet is back on its arm', '', { label: 'Undo', run: () => { store.own.games.galaxy = was; save(); if (!alive) return; for (const p of out) if (was[p.item.key]) p.to = [...was[p.item.key]]; tidy(); } }); };
  const show = () => { const p = sel; card.classList.toggle('on', !!p); if (!p) return; const x = p.item; card.innerHTML = `<h2>${esc(x.name)}</h2><p>${[PLATFORM[x.platform] || '', x.on ? { live: timeOf(x) } : x.seconds ? `${fmt.hours(x.seconds)} played` : x.last ? '' : 'Not played yet', x.last ? (x.seconds ? '' : 'Played ') + fmt.ago(x.last) : ''].filter(Boolean).map((t) => (t.live ? t.live + ' played' : esc(t))).join('<i>\u00b7</i>')}</p><div class="acts2"></div>`; const b = el(`<button class="btn main">${x.on ? 'Return' : 'Start'}</button>`), m = el('<button class="btn quiet">Options</button>'); b.onclick = () => { sound.play('confirm'); start(x); }; m.onclick = () => more(x, m); $('.acts2', card).append(b, m); };
  const choose = (p, fly = true) => { if (!p) return; if (p !== sel) sound.play('nav'); sel = p; keep.sel = p.item.key; chosen(p.item); if (fly) { want.x = p.x; want.y = p.y + 40 / max(0.6, want.z); want.z = max(want.z, fit() * 1.75); } show(); };
  const hit = (x, y) => { let b = null, bd = 1e9; for (const p of out) { const d = hypot(sx(p.x) - x, sy(p.y) - y), r = max(11, p.r * cam.z + 5); if (d < r && d < bd) { b = p; bd = d; } } return b; };
  const zoom = (k, x = W / 2, y = H / 2) => { const z = clamp(want.z * k, fit() * 0.8, 6), wx = want.x + (x - W / 2) / want.z, wy = want.y + (y - H / 2) / want.z / TILT; want.x = wx - (x - W / 2) / z; want.y = wy - (y - H / 2) / z / TILT; want.z = z; };
  c.onwheel = (e) => { e.preventDefault(); e.stopPropagation(); const r = c.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.18 : 0.85, e.clientX - r.left, e.clientY - r.top); };
  c.onpointerdown = (e) => { if (e.button) return; c.setPointerCapture(e.pointerId); const r = c.getBoundingClientRect(); drag = { x: e.clientX, y: e.clientY, far: 0, p: hit(e.clientX - r.left, e.clientY - r.top) }; c.focus({ preventScroll: true }); };
  c.onpointermove = (e) => { const r = c.getBoundingClientRect(); if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (drag.far > 5) {
      c.style.cursor = 'grabbing'; const p = drag.p; if (!p) { want.x -= dx / cam.z; want.y -= dy / cam.z / TILT; cam.x -= dx / cam.z; cam.y -= dy / cam.z / TILT; }
      else { p.to = null; const r2 = c.getBoundingClientRect(), x = cam.x + (e.clientX - r2.left - W / 2) / cam.z, y = cam.y + (e.clientY - r2.top - H / 2) / TILT / cam.z, k = min(1, (SPAN * 1.15) / (hypot(x, y) || 1)); p.x = x * k; p.y = y * k; } } } else { over = hit(e.clientX - r.left, e.clientY - r.top); c.style.cursor = over ? 'pointer' : 'grab'; c.title = over ? over.name : ''; } };
  const drop = (p) => { if (!p) return; placed()[p.item.key] = [Math.round(p.x), Math.round(p.y)]; save(); tidy(); sound.play('confirm'); };
  c.onpointercancel = () => { const d = drag; drag = null; if (d?.far > 5) drop(d.p); };
  c.onpointerup = (e) => { const d = drag; drag = null; c.style.cursor = 'grab'; if (!d) return; if (d.far > 5) { drop(d.p); return; } const r = c.getBoundingClientRect(), p = hit(e.clientX - r.left, e.clientY - r.top); if (!p) { sel = null; keep.sel = ''; show(); return; } if (p === sel) { sound.play('confirm'); start(p.item); } else choose(p); }; c.onpointerleave = () => { over = null; };
  c.oncontextmenu = (e) => { e.preventDefault(); const r = c.getBoundingClientRect(), p = hit(e.clientX - r.left, e.clientY - r.top); if (p) { choose(p, false); more(p.item, { x: e.clientX, y: e.clientY }); } };

  function draw(now) {
    raf = 0; if (!alive) return; if (!node.isConnected) { stop(); return; } const dt = min(0.05, (now - last) / 1000 || 0.016); last = now; if (!calm) T += dt; const e = calm ? 1 : 1 - Math.exp(-dt * 5.2); cam.x += (want.x - cam.x) * e; cam.y += (want.y - cam.y) * e; cam.z += (want.z - cam.z) * e; keep.x = want.x; keep.y = want.y; keep.z = want.z;
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); g.fillStyle = '#fff'; for (const [x, y, s, ph] of FAR) { g.globalAlpha = 0.25 + 0.25 * sin(T * 0.8 + ph); g.fillRect(((x * W - cam.x * cam.z * 0.05) % W + W) % W, ((y * H - cam.y * cam.z * 0.03) % H + H) % H, s, s); }
    g.globalCompositeOperation = 'lighter'; const cx = sx(0), cy = sy(0), R = 210 * cam.z; g.globalAlpha = 1; g.save(); g.translate(cx, cy); g.scale(1, TILT + 0.12); const core = g.createRadialGradient(0, 0, 0, 0, 0, R); core.addColorStop(0, '#fff'); core.addColorStop(0.07, ice); core.addColorStop(0.3, vio + '55'); core.addColorStop(1, 'transparent'); g.fillStyle = core; g.fillRect(-R, -R, R * 2, R * 2); g.restore();
    const col = [ice, vio, '#fff'], zs = min(2.2, 0.55 + cam.z * 0.7); for (const d of DUST) { const a = d.a + (T * 9) / (d.r + 60), x = sx(d.r * cos(a)), y = sy(d.r * sin(a)); if (x < 0 || y < 0 || x > W || y > H) continue; g.globalAlpha = d.o; g.fillStyle = col[d.c]; const s = d.s * zs; g.fillRect(x, y, s, s); }
    // The arm of the chosen one, from game to game in the order you played them.
    if (sel) { const l = out.filter((p) => p.item.platform === sel.item.platform); g.globalAlpha = 0.3; g.strokeStyle = `hsl(${sel.tint} 90% 65%)`; g.lineWidth = 1; g.beginPath(); l.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](sx(p.x), sy(p.y))); g.stroke(); }
    g.globalCompositeOperation = 'source-over'; g.textAlign = 'center';
    for (const p of [...out].sort((a, b) => a.y - b.y)) {
      if (p.to) { p.x += (p.to[0] - p.x) * e; p.y += (p.to[1] - p.y) * e; if (hypot(p.to[0] - p.x, p.to[1] - p.y) < 0.5) { [p.x, p.y] = p.to; p.to = null; } }
      const x = sx(p.x), y = sy(p.y) + sin(T * 0.7 + p.ph) * 1.6, on = p === sel, held = drag?.p === p && drag.far > 5, hot = p === over || held, r = p.r * cam.z * (held ? 1.28 : on ? 1.18 : hot ? 1.1 : 1); if (x < -r * 3 || y < -r * 3 || x > W + r * 3 || y > H + r * 3) continue; const tint = `hsl(${p.tint} 90% 62%)`, dim = p.item.installed ? 1 : 0.45;
      g.globalAlpha = dim * (on ? 0.9 : 0.42); const halo = g.createRadialGradient(x, y, r * 0.7, x, y, r * 2.3); halo.addColorStop(0, tint); halo.addColorStop(1, 'transparent'); g.fillStyle = halo; g.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8); g.globalAlpha = dim;
      const ring = p.item.fav || on, back = (f0, f1) => { g.beginPath(); g.ellipse(x, y, r * 1.62, r * 0.46, -0.32, f0, f1); g.lineWidth = max(1, r * 0.1); g.strokeStyle = on ? '#fff' : tint; g.stroke(); }; if (ring) back(PI, 2 * PI);
      const pic = picture(p.item); g.beginPath(); g.arc(x, y, r, 0, 2 * PI); const body = g.createRadialGradient(x - r * 0.4, y - r * 0.5, r * 0.1, x, y, r * 1.05); body.addColorStop(0, `hsl(${p.tint} 48% 34%)`); body.addColorStop(0.55, `hsl(${p.tint} 52% 16%)`); body.addColorStop(1, `hsl(${p.tint} 60% 6%)`); g.fillStyle = body; g.fill();
      if (pic) { // the icon lies on top, never shaded; a small one is not blown up into a blur
        const nw = pic.naturalWidth, nh = pic.naturalHeight, side = min(r * 1.42, max(nw, nh) * 2), square = nw / nh > 0.8 && nw / nh < 1.25, cutTo = min(nw, nh); g.save(); g.beginPath(); g.roundRect(x - side / 2, y - side / 2, side, side, side * 0.22); g.clip(); g.imageSmoothingQuality = 'high';
        if (square) { const k = side / max(nw, nh); g.drawImage(pic, x - (nw * k) / 2, y - (nh * k) / 2, nw * k, nh * k); } else g.drawImage(pic, (nw - cutTo) / 2, (nh - cutTo) / 2, cutTo, cutTo, x - side / 2, y - side / 2, side, side); g.restore();
      } else { g.fillStyle = '#fff'; g.font = `${r * 0.95}px Bahnschrift`; g.textBaseline = 'middle'; g.fillText((p.name.match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase(), x, y + r * 0.06); }
      if (ring) back(0, PI);
      if (p.item.on) { g.beginPath(); g.arc(x, y, r + 5 + 3 * sin(T * 4), 0, 2 * PI); g.lineWidth = 2; g.strokeStyle = '#5dffb0'; g.stroke(); }
    }
    raf = requestAnimationFrame(draw);
  }
  const stop = () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); }; raf = requestAnimationFrame(draw); show(); if (sel) chosen(sel.item);
  return {
    stop, out, focus: () => c.focus({ preventScroll: true }),
    action(a) {
      if (!['left', 'right', 'up', 'down'].includes(a)) { if (a === 'ok' && sel && (document.activeElement === c || !node.contains(document.activeElement))) { sound.play('confirm'); start(sel.item); return true; } if (a === 'back' && sel) { sel = null; keep.sel = ''; want.x = want.y = 0; want.z = fit(); show(); sound.play('back'); return true; } return false; }
      const n = document.activeElement; if (n && n !== c && n !== document.body && !n.closest('.gx')) return false; if (n && n.closest('.gx-card')) { if (a === 'left' || a === 'right') return false; c.focus({ preventScroll: true }); return true; }
      const at = sel || { x: want.x, y: want.y }, d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[a]; let b = null, bs = 1e9; for (const p of out) { if (p === sel) continue; const dx = p.x - at.x, dy = (p.y - at.y) * TILT, f = dx * d[0] + dy * d[1], s = Math.abs(dx * d[1] - dy * d[0]); if (f <= 2) continue; const v = f + s * 2.1; if (v < bs) { bs = v; b = p; } }
      if (b) { choose(b); c.focus({ preventScroll: true }); return true; } return a !== 'up';
    },
  };
}
