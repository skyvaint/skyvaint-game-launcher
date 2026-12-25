// The orbit down the left side, on the main menu and in every place. The places lie on a curve; where you are has a ring.
// Come near and they swell toward the mouse and say their names, in the menu's own letters. Back, Menu and Quit are always
// written out. The Browser has its own Exit instead.
// The two buttons on the side of the mouse are here too.
import { $$, el, icon } from './ui.js';
import { act } from './input.js';
import { store } from './store.js';
import { NAMES, GLYPH, order, leave } from './menu.js';
import { send } from './host.js';
import { sound } from './sound.js';

const SATURN = '<svg viewBox="0 0 40 32" aria-hidden="true"><g transform="rotate(-14 20 16)"><path d="M3 16a17 5 0 0 1 34 0"/><circle cx="20" cy="16" r="8.6"/><path d="M3 16a17 5 0 0 0 34 0"/></g></svg>';
const ARROW = '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M4 16c6-9 24-11 32-3M4 16l9-7M4 16l10 4"/></svg>', OFF = '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M13 7.500a11 11 0 1 0 14 0M20 3v11"/></svg>';
let app = null, node = null, next = null, spots = [], raf = 0, my = null, last = -1;

export function back() { const was = app.place; if (!was && !document.querySelector('#layers > *')) return; act('back'); setTimeout(() => { if (was && !app.place) next = was; }, 320); }
export const toMenu = () => { if (app.place) { next = app.place; sound.play('back'); app.home(); } };
const forward = () => { if (app.place === 'browser') return send('web', { op: 'forward' }); if (!app.place && next) app.go(next); };

const word = (cls, svg, say, title, run) => { const b = el(`<button class="ob-w ${cls}" tabindex="-1" title="${title}">${svg}<b>${say}</b></button>`); b.onclick = () => { b.blur(); run(b); }; return b; };
function lay() { spots = $$('.ob-m', node).map((n) => { const r = n.getBoundingClientRect(); return { n, y: r.top + r.height / 2, h: r.height }; }); }
// How near the mouse is to each moon, 0 to 1. The styles turn it into size, light and how far the name comes out.
function near() {
  raf = 0; if (!node) return; let top = -1, best = 0;
  spots.forEach((s, i) => { const p = my === null ? 0 : Math.max(0, 1 - Math.abs(my - s.y) / (s.h * 3.2)), v = p * p * (3 - 2 * p); s.n.style.setProperty('--p', v.toFixed(3)); if (v > best) { best = v; top = i; } });
  spots.forEach((s, i) => s.n.classList.toggle('top', i === top)); if (top !== last) { last = top; if (top >= 0) sound.play('nav'); }
}
// It opens once the mouse rests on it, not when it only passes by; and a click counts only on an icon or a name, after it
// has opened. So nothing starts by accident at the edge of the screen. Inside a place it never unfolds over the page: only the
// icon under the mouse says its name, and what lies beside the bar stays free to click (css: #orbit:not([data-at='menu'])).
let wait = 0, since = 0;
function show() { lay(); since = performance.now(); node.classList.add('open'); track(my); }
function hide() { clearTimeout(wait); since = 0; node.classList.remove('open'); track(null); }
const meant = (b, e) => { if (!e.detail) return true; if (!since || performance.now() - since < 220) return false; const r = b.children[1].getBoundingClientRect(); return e.clientX < r.right + 14; };
const track = (y) => { my = y; raf ||= requestAnimationFrame(near); };

export function draw() {
  if (!app || !store.own) return; const on = store.own.look.rail !== false, here = app.place; document.body.classList.toggle('rail', on); if (!on) { node?.remove(); node = null; return; }
  if (!node) {
    node = el('<nav id="orbit" aria-label="Places"><div class="ob-top"></div><div class="ob-arc"></div><div class="ob-low"></div></nav>'); document.body.append(node);
    const arc = node.children[1]; arc.onpointerenter = (e) => { my = e.clientY; clearTimeout(wait); wait = setTimeout(show, app.place ? 220 : 130); }; arc.onpointermove = (e) => { if (node.classList.contains('open')) track(e.clientY); else my = e.clientY; }; arc.onpointerleave = hide;
  }
  node.dataset.at = here || 'menu'; const l = order(), sig = [here, ...l].join(); if (node.dataset.sig === sig) return; node.dataset.sig = sig;
  const [top, arc, low] = node.children, mid = (l.length - 1) / 2;
  top.replaceChildren(word('ob-back', ARROW, 'Back', 'One step back', back), word('ob-menu', SATURN, 'Menu', 'Main menu', toMenu));
  arc.replaceChildren(...l.map((p, i) => { const k = (i - mid) / (mid || 1), b = el(`<button class="ob-m ${p === here ? 'on' : ''}" tabindex="-1" aria-label="${NAMES[p]}" style="--c:${(1 - k * k).toFixed(3)};--i:${i}"><i>${icon(GLYPH[p])}</i><b>${NAMES[p]}</b></button>`); b.onclick = (e) => { b.blur(); if (!meant(b, e)) return; hide(); app.go(p); }; return b; }));
  low.replaceChildren(word('ob-quit', OFF, 'Quit', 'Hide to the tray, start again or quit', (n) => { const r = n.getBoundingClientRect(); leave({ x: r.right + 8, y: r.top - 150 }); })); lay();
}
export function init(a) {
  app = a; draw(); addEventListener('resize', () => { if (node) lay(); });
  // Mouse side buttons. Inside a web page they go back and forward in that page, as in any browser.
  addEventListener('mousedown', (e) => { if (e.button === 3 || e.button === 4) e.preventDefault(); }, true);
  addEventListener('mouseup', (e) => { if (e.button === 3) { e.preventDefault(); if (app.place === 'browser' && !document.querySelector('#layers > *')) send('web', { op: 'back' }); else back(); } else if (e.button === 4) { e.preventDefault(); forward(); } }, true);
}
