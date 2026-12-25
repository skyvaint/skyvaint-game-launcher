// The main menu as a hologram: the places stand on a slowly turning ring of light, in the colours of the aura. The one you point
// at (or choose with the arrows) flies into the core and locks there, and a beam shows where it came from; let go and it
// flies back. The number at each is the key that opens it.
const { cos, sin, PI, hypot, min, max, atan2 } = Math, rings = new WeakMap();
export const node = (n, glyph) => `<i class="w-node" aria-hidden="true"><svg class="hx" viewBox="0 0 100 100"><path d="M50 3 91 26.500v47L50 97 9 73.500v-47z"/><path class="in" d="M50 12 83 31v38L50 88 17 69V31z"/><path class="tk" d="M50 3 70 14.500M91 73.500 71 85M9 50v23.500"/></svg>${glyph}<b>${String(n).padStart(2, '0')}</b></i>`;
const ticks = (n, r, l, every = 5) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * PI, k = i % every ? l : l * 2.1; return `M${(cos(a) * r).toFixed(2)} ${(sin(a) * r).toFixed(2)}L${(cos(a) * (r - k)).toFixed(2)} ${(sin(a) * (r - k)).toFixed(2)}`; }).join('');
const arc = (r, from, to) => { const p = (d) => `${(cos((d * PI) / 180) * r).toFixed(2)} ${(sin((d * PI) / 180) * r).toFixed(2)}`; return `M${p(from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${p(to)}`; };
const HUD = `<i class="hud" aria-hidden="true"><s class="beam"></s><svg viewBox="-100 -100 200 200"><g class="r1"><path d="${ticks(120, 99, 1.6)}"/></g><circle r="82"/><g class="r2"><path class="w" d="${arc(90, 8, 74)}${arc(90, 128, 150)}${arc(90, 200, 292)}"/><path d="${arc(93, 80, 122)}${arc(93, 300, 356)}"/></g><g class="r3"><path class="w b" d="${arc(56, 20, 96)}${arc(56, 140, 176)}${arc(56, 236, 330)}"/><path d="${ticks(72, 53, 1.2, 6)}"/></g><g class="r4"><path class="b" d="${arc(43, 0, 52)}${arc(43, 90, 142)}${arc(43, 180, 232)}${arc(43, 270, 322)}"/></g><path class="x" d="M-100 0h-8M100 0h8M0-100v-8M0 100v8"/></svg></i>`;

export function spin(box, t, { pick, free = () => true } = {}) {
  let s = rings.get(box); const vh = () => innerHeight / 100; if (s) { s.t = t; s.pick = pick || s.pick; s.free = free; s.wake(); return s; }
  const words = () => box.querySelectorAll('.word');
  s = { t, pick, free, a: -PI / 2, v: 1, hover: -1, key: -1, mx: -1e4, my: -1e4, lost: 0, pos: [], raf: 0, last: 0 }; rings.set(box, s);
  const R = () => 26.5 * vh() * s.t.words.size * s.t.words.gap, D = () => 9.6 * vh() * s.t.words.size, on = () => box.isConnected && box.dataset.look === 'holo' && box.getClientRects().length > 0 && !document.hidden;
  const slot = (i, n) => { const a = s.a + (i / n) * 2 * PI; return [cos(a) * R(), sin(a) * R()]; };
  // Which one is meant: by the place it has on the ring, not where it flew to, or it would slip from under the pointer.
  const meant = () => { const l = words(), n = l.length, d = D(); if (s.hover >= 0 && hypot(s.mx, s.my) < d * 1.35) return s.hover; let best = -1, near = d * 0.68; for (let i = 0; i < n; i++) { const [x, y] = slot(i, n), k = hypot(s.mx - x, s.my - y); if (k < near) { near = k; best = i; } } return best; };
  const frame = (now) => {
    s.raf = 0; if (!on()) { s.hover = -1; return; } s.raf = requestAnimationFrame(frame); const dt = min(0.05, (now - s.last) / 1000); s.last = now; const l = words(), n = l.length, d = D(), m = s.free() ? meant() : -1;
    if (m >= 0) { s.lost = 0; if (m !== s.hover) { s.hover = m; s.key = -1; s.pick?.(m); } } else if (s.hover >= 0 && (s.lost += dt) > 0.28) s.hover = -1;
    const mid = s.hover >= 0 ? s.hover : s.key; s.v += ((mid >= 0 ? 0.12 : 1) - s.v) * min(1, dt * 4); if (!document.body.classList.contains('calm')) s.a += dt * 0.2 * s.v;
    for (let i = 0; i < n; i++) {
      const p = (s.pos[i] ||= { x: 0, y: 0, k: 0.2, vx: 0, vy: 0, vk: 0 }), [hx, hy] = slot(i, n), c = i === mid; const tx = c ? 0 : hx, ty = c ? -d * 0.3 : hy, tk = c ? 1.95 : mid >= 0 ? 0.88 : 1;
      p.vx += ((tx - p.x) * 95 - p.vx * 15) * dt; p.vy += ((ty - p.y) * 95 - p.vy * 15) * dt; p.vk += ((tk - p.k) * 110 - p.vk * 15) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.k += p.vk * dt; const w = l[i];
      w.style.transform = `translate(calc(${p.x.toFixed(1)}px - 50%), calc(${p.y.toFixed(1)}px - ${(d / 2).toFixed(1)}px))`; w.style.setProperty('--d', `${d.toFixed(1)}px`); w.style.setProperty('--k', max(0.1, p.k).toFixed(3)); w.style.zIndex = c ? 30 : 5; w.classList.toggle('mid', c);
    }
    if (!box.querySelector('.hud')) box.insertAdjacentHTML('beforeend', HUD); // the words were drawn again
    if (mid >= 0) { const [x, y] = slot(mid, n); box.style.setProperty('--aim', `${atan2(y, x).toFixed(3)}rad`); }
    box.classList.toggle('held', mid >= 0); box.style.setProperty('--rad', `${R().toFixed(1)}px`);
  };
  s.wake = () => { if (!s.raf) { s.last = performance.now(); s.raf = requestAnimationFrame(frame); } };
  addEventListener('pointermove', (e) => { if (!on()) return; const r = box.getBoundingClientRect(); s.mx = e.clientX - r.left; s.my = e.clientY - r.top; if (s.key >= 0 && hypot(e.movementX, e.movementY) > 2) s.key = -1; s.wake(); }, { passive: true });
  // The place a node left on the ring still belongs to it.
  box.parentElement.addEventListener('click', (e) => { if (!on() || s.hover < 0 || !s.free() || e.target.closest('button, a, input, .word')) return; const b = words()[s.hover]; if (b instanceof HTMLButtonElement) { e.stopImmediatePropagation(); b.click(); } }, true);
  document.addEventListener('visibilitychange', () => s.wake()); s.wake(); return s;
}
// Chosen by the arrows or a controller: that one comes to the middle until the mouse moves.
export function hold(box, i) { const s = rings.get(box); if (!s) return; const was = s.chosen; s.chosen = i; if (was !== undefined && was !== i && document.body.dataset.input !== 'mouse') { s.key = i; s.wake(); } }
