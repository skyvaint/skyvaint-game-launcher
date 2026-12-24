// Keys and controllers become a few actions: up down left right ok back menu alt find prev next (views) prevPlace nextPlace.
// The top thing on screen gets them first; whatever it does not use moves the focus.
import { layers, moveFocus, $ } from './ui.js';
import { on } from './host.js';
import { store } from './store.js';
import { press, said, keyOf } from './keymap.js';

const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'back', Backspace: 'back', ContextMenu: 'menu', KeyM: 'menu', KeyX: 'alt', KeyQ: 'prev', KeyE: 'next', PageUp: 'prev', PageDown: 'next', Space: 'space' };
const PAD = { 0: 'ok', 1: 'back', 2: 'alt', 3: 'find', 4: 'prev', 5: 'next', 6: 'prevPlace', 7: 'nextPlace', 8: 'find', 9: 'menu', 12: 'up', 13: 'down', 14: 'left', 15: 'right', 16: 'home' };
// Buttons you gave another job (Console, Controllers). Kept in store.own.padMap: button number -> action.
let mapOf = null, mapSig = ''; // read every frame, so made only when it changed
export const padMap = () => { const o = store.own?.padMap, s = o ? JSON.stringify(o) : ''; if (!mapOf || s !== mapSig) { mapSig = s; mapOf = { ...PAD, ...(o || {}) }; } return mapOf; };
export function setPad(i, a) { const m = { ...padMap() }, was = m[i], own = (store.own.padMap ||= {}); for (const k in m) if (m[k] === a && +k !== i) own[k] = was || ''; own[i] = a; }
export const PADNAMES = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick press', 'Right stick press', 'Up', 'Down', 'Left', 'Right', 'Xbox'],
  ps: ['\u2715', '\u25cb', '\u25a1', '\u25b3', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'Up', 'Down', 'Left', 'Right', 'PS'],
  nin: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '\u2212', '+', 'Left stick press', 'Right stick press', 'Up', 'Down', 'Left', 'Right', 'Home'],
};
const REPEAT = new Set(['up', 'down', 'left', 'right']);
export const input = { screen: null, family: 'xbox', device: 'keys', raw: null, first: null, last: 0, global: () => false }; // first: the tour, before anything else

export const typing = (n) => !!n && (n.matches?.('input:not([type=range]):not([type=checkbox]), textarea, select') || n.isContentEditable);
export function act(a, e) {
  input.last = performance.now();
  if (input.first && input.first(a, e)) return true;
  const top = layers.at(-1), here = top || input.screen;
  if (here && here.action && here.action(a, e)) return true;
  const root = top ? top.el : $('#place:not([hidden])') || $('#home');
  if (REPEAT.has(a)) return moveFocus(a, root);
  if (a === 'ok') { const n = document.activeElement; if (n && n !== document.body && root.contains(n)) { n.click(); return true; } return false; }
  return !top && input.global(a, e);
}
function device(d) { if (input.device === d) return; input.device = d; document.body.dataset.input = d; dispatchEvent(new Event('device')); }

addEventListener('keydown', (e) => {
  if (mute.has('ending')) { e.preventDefault(); return; } // the game is there already: keys are meant for it
  const mod = e.ctrlKey || e.metaKey;
  if (!layers.length && input.raw && input.raw(e)) return; // a place with keys of its own (the browser, the code reader)
  if (!layers.length && press(e)) return;
  if (layers.length && !input.first && said(e) && said(e) === keyOf('home')) { e.preventDefault(); input.global('exit'); return; } // out, whatever is open
  if (mod && e.code === 'KeyK') { e.preventDefault(); if (!layers.length) input.global('find', e); return; }
  if (typing(e.target)) {
    if (e.code === 'Escape') { e.preventDefault(); if (layers.length) act('back', e); else e.target.blur(); }
    else if ((e.code === 'ArrowUp' || e.code === 'ArrowDown') && e.target.matches('input:not([type=number]):not([type=date]):not([type=time]):not([list])')) { if (act(KEYS[e.code], e)) e.preventDefault(); }
    return;
  }
  if (mod || e.altKey) return;
  if (/^(Digit|Numpad)[1-9]$/.test(e.code)) { if (!layers.length && input.global('place' + e.code.slice(-1), e)) e.preventDefault(); return; }
  if (e.key === '/') { e.preventDefault(); act('search', e); return; }
  const n = document.activeElement, onButton = n && n !== document.body && n.matches('button, a, [role=switch], summary');
  if (e.code === 'Enter' || e.code === 'NumpadEnter') { if (!onButton) { e.preventDefault(); act('ok', e); } return; }
  if (e.code === 'Space' && onButton) return;
  if (e.target.matches?.('input[type=range]') && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) return;
  const a = KEYS[e.code]; if (!a || (e.repeat && !REPEAT.has(a))) return;
  device('keys'); e.preventDefault(); act(a, e);
});
for (const t of ['pointerdown', 'wheel']) addEventListener(t, () => device('mouse'), { capture: true, passive: true });
let mx = 0, mt = 0;
addEventListener('pointermove', (e) => {
  if (input.device === 'mouse') return;
  const now = performance.now(); if (now - mt > 250) mx = 0; mt = now; mx += Math.abs(e.movementX) + Math.abs(e.movementY); if (mx > 14) device('mouse');
}, { passive: true });

// Controllers: looked at every frame only while one is connected and skyvaint is in front.
// A game reads the same controller at the same time, so skyvaint does not listen while it is not the window in front, while
// it starts a game, or while one runs (until you use the mouse or a key here, or switched that off in Settings).
const held = {}; let backAt = 0, pads = 0, loop = 0, last = 0, stale = false, front = true, away = false, playing = 0, taken = false; const mute = new Set();
const deaf = () => !front || away || mute.size > 0 || (playing > 0 && !taken && store.cfg.behavior.padInGame !== true);
input.deaf = (why, yes) => { if (yes) mute.add(why); else mute.delete(why); if (deaf()) for (const a in held) delete held[a]; look(); };
on('focus', (m) => { front = !!m.on; if (!front) taken = false; look(); });
on('mode', (m) => { away = m.mode === 'hidden'; if (away) taken = false; look(); });
on('running', (m) => { playing = (m.ids || []).length; if (!playing) taken = false; look(); });
for (const t of ['pointerdown', 'keydown']) addEventListener(t, (e) => { if (e.isTrusted && playing && front && !mute.size) { taken = true; look(); } }, { capture: true, passive: true });
function poll(now) {
  const inWeb = !document.hasFocus() && front && document.body.classList.contains('webon'); // a web page has the keyboard: only leaving it is listened for
  loop = 0; if (!pads || document.hidden || (!document.hasFocus() && !inWeb) || deaf()) { stale = true; return; }
  loop = requestAnimationFrame(poll); const dt = Math.min(50, now - last), down = new Set(); last = now; let x = 0, y = 0, ry = 0; const map = padMap();
  for (const p of navigator.getGamepads()) {
    if (!p || !p.connected) continue;
    p.buttons.forEach((b, i) => { if ((b.pressed || b.value > 0.6) && map[i]) down.add(map[i]); });
    if (Math.abs(p.axes[0]) > Math.abs(x)) x = p.axes[0]; if (Math.abs(p.axes[1]) > Math.abs(y)) y = p.axes[1];
    if (p.mapping === 'standard' && Math.abs(p.axes[3] || 0) > Math.abs(ry)) ry = p.axes[3];
  }
  const lim = (d) => (d in held ? 0.35 : 0.58);
  if (Math.abs(x) >= Math.abs(y)) { if (x < -lim('left')) down.add('left'); else if (x > lim('right')) down.add('right'); } else if (y < -lim('up')) down.add('up'); else if (y > lim('down')) down.add('down');
  if (Math.abs(ry) > 0.2) {
    const root = layers.at(-1)?.el || $('#place'), s = [...root.querySelectorAll('.scroll, .menu, .res, .fields')].find((n) => n.scrollHeight > n.clientHeight + 4 && n.offsetParent);
    if (s) { device('pad'); s.scrollTop += ry * Math.abs(ry) * dt * 1.7; }
  }
  // Back from a game: what is still held down belonged to the game. Nothing counts until every button was let go.
  if (stale) { if (down.size) return; stale = false; }
  if (!down.has('back')) backAt = 0; else if (!backAt) backAt = now; else if (backAt > 0 && now - backAt > 650) { backAt = -1; if (!layers.length) { input.global('exit'); rumble(0.4, 90); } }
  if (inWeb) { if (down.has('home') && !('home' in held)) input.global('exit'); for (const a in held) if (!down.has(a)) delete held[a]; for (const a of down) held[a] ??= now + 380; return; }
  for (const a of down) if (!(a in held)) { held[a] = now + 380; device('pad'); act(a); } else if (REPEAT.has(a) && now >= held[a]) { held[a] = now + 105; act(a); }
  for (const a in held) if (!down.has(a)) delete held[a];
}
function look() {
  const l = navigator.getGamepads ? [...navigator.getGamepads()].filter((p) => p && p.connected) : []; pads = l.length;
  if (!pads) { if (input.device === 'pad') device('keys'); return; }
  const s = l[0].id.toLowerCase();
  input.family = /dualsense|dualshock|wireless controller|054c/.test(s) ? 'ps' : /nintendo|pro controller|057e/.test(s) ? 'nin' : 'xbox';
  if (deaf()) stale = true;
  if (!loop && !document.hidden && !deaf()) { last = performance.now(); loop = requestAnimationFrame(poll); }
}
for (const t of ['gamepadconnected', 'gamepaddisconnected', 'focus']) addEventListener(t, look);
document.addEventListener('visibilitychange', look); setInterval(look, 2000); addEventListener('blur', () => setTimeout(look, 60));
export function rumble(power = 0.5, ms = 120) { if (input.device === 'pad') for (const p of navigator.getGamepads()) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: power, weakMagnitude: power * 0.6 }).catch(() => {}); }

// What each action is called on the keys and on the three kinds of controller.
const CAP = { ok: 'ENTER', back: 'ESC', menu: 'M', alt: 'X', find: 'CTRL K', prev: 'Q', next: 'E', space: 'SPACE', search: '/', move: '▲▼', side: '◀▶' };
const XB = { ok: ['A', '#7ddc6f'], back: ['B', '#ff7a7a'], alt: ['X', '#6fb5ff'], find: ['Y', '#ffd45e'], menu: ['≡'], prev: ['LB'], next: ['RB'], move: ['✛'], side: ['✛'], space: ['X', '#6fb5ff'], search: ['Y', '#ffd45e'] };
const PADS = {
  xbox: XB,
  ps: { ...XB, ok: ['✕', '#8fb4ff'], back: ['○', '#ff8f9f'], alt: ['□', '#f0a6df'], find: ['△', '#7fe3c8'], menu: ['OPTIONS'], prev: ['L1'], next: ['R1'], space: ['□', '#f0a6df'], search: ['△', '#7fe3c8'] },
  nin: { ...XB, ok: ['B'], back: ['A'], alt: ['Y'], find: ['X'], menu: ['+'], prev: ['L'], next: ['R'], space: ['Y'], search: ['X'] },
};
export const cap = (a) => {
  if (input.device !== 'pad') return `<kbd>${CAP[a] || a}</kbd>`;
  let [t, c] = PADS[input.family][a] || [a]; const own = store.own?.padMap; if (own && Object.values(own).includes(a)) { const i = Object.keys(own).find((k) => own[k] === a); t = PADNAMES[input.family][i] || t; c = ''; } return `<span class="padk ${t.length > 1 ? 'wide' : ''}" ${c ? `style="--pc:${c}"` : ''}>${t}</span>`;
};
