// How things answer the hand: four corner marks that glide to whatever you are about to press and close in when you
// press it, and a light inside buttons and rows that follows the pointer. One set of marks for the whole page, moved by
// transform only. Off with Settings → Look → Hover effects, Effects, or Movement.
import { hoverLevel } from './hover.js';
import { still } from './ui.js';

const AIM = '.btn, .ib, .who-card, .chip, .words button, button.row, .mi, .fi, .start .go';
const LIGHT = '.btn, .row, .who-card, .mi, .fi, .words button';
let box = null, marks = [], now = null, lit = null, watchId = 0;

const allowed = () => hoverLevel() === 'full' && !still() && document.body.dataset.vfx !== 'off';

function build() {
  box = document.createElement('div'); box.id = 'aim'; box.setAttribute('aria-hidden', 'true');
  marks = ['tl', 'tr', 'bl', 'br'].map((c) => { const i = document.createElement('i'); i.className = c; box.append(i); return i; }); document.body.append(box);
}
function put(node, tight = 0) {
  const r = node.getBoundingClientRect(); if (!r.width || !r.height) return drop();
  const g = 5 - tight, l = r.left - g, t = r.top - g, x = r.right + g, y = r.bottom + g;
  [[l, t], [x, t], [l, y], [x, y]].forEach(([a, b], i) => { marks[i].style.transform = `translate3d(${a.toFixed(1)}px, ${b.toFixed(1)}px, 0)`; });
}
function aim(node) {
  if (node === now) return; if (!node || !allowed()) return drop();
  if (!box) build(); const fresh = !now; now = node;
  if (fresh) { box.classList.add('jump'); put(node, -9); void box.offsetWidth; box.classList.remove('jump'); } // from just outside, not from the last place
  put(node); box.classList.add('on'); clearInterval(watchId);
  // What it holds on to can scroll, move or go away.
  watchId = setInterval(() => { if (!now?.isConnected || now.closest('[hidden]')) drop(); else put(now); }, 120);
}
function drop() { if (!now) return; now = null; clearInterval(watchId); box?.classList.remove('on'); }

const pressable = (n) => { const x = n?.closest?.(AIM); return x && !x.disabled ? x : null; };
addEventListener('pointerover', (e) => { if (document.body.dataset.input === 'mouse') aim(pressable(e.target)); }, { passive: true });
addEventListener('pointermove', (e) => {
  const n = e.target.closest?.(LIGHT) || null; if (n !== lit) { lit?.style.removeProperty('--mx'); lit?.style.removeProperty('--my'); lit = n; } if (!n || !allowed()) return;
  const r = n.getBoundingClientRect(); n.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(0)}px`); n.style.setProperty('--my', `${(e.clientY - r.top).toFixed(0)}px`);
}, { passive: true });
document.documentElement.addEventListener('pointerleave', drop);
addEventListener('focusin', (e) => { if (document.body.dataset.input !== 'mouse') aim(pressable(e.target)); });
addEventListener('device', () => { drop(); if (document.body.dataset.input !== 'mouse') aim(pressable(document.activeElement)); });
addEventListener('pointerdown', () => { if (now) { put(now, 4); box.classList.add('press'); } }, { passive: true });
addEventListener('pointerup', () => { if (now) put(now); box?.classList.remove('press'); }, { passive: true });
