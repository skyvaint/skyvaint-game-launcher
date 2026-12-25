// Your own main menus (Extras, Custom creator): what one consists of, the ready ones to begin with, and which one is in use.
// Kept in store.own.creator: { on: id or '', list: [...] }.
import { store, save, changed, id } from './store.js';
import { panels } from './panels.js';
import { node, spin, hold } from './holo.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const fill = (base, more) => { const o = clone(base); for (const k in more || {}) o[k] = more[k] && typeof more[k] === 'object' && !Array.isArray(more[k]) && o[k] && typeof o[k] === 'object' ? fill(o[k], more[k]) : more[k]; return o; };
export const BASE = {
  name: 'My menu', menu: 'words', layout: 'hero', count: 4, x: 0.67, y: 0.54, size: 1.02, art: [],
  change: 'off', every: 12, trans: 'burn', click: 'next', places: 0.2,
  aura: { on: true, style: 'fire', a: '#8b3dff', b: '#ff3fa4', power: 1, reach: 1, speed: 1, dark: 0.9, arcs: 0.7, rim: 1, blast: true },
  ink: { tone: 'orig', contrast: 1, dots: 0, dark: '#12001f', light: '#ffd9ee', border: 4, borderColor: '#ffffff' },
  motion: { float: 1, parallax: 1, edge: 1 },
  back: { kind: 'solid', a: '#000000', b: '#12031c', lines: 0.25, linesColor: '#2a1436', embers: 0.5, dots: 0 },
  words: { style: 'stack', jp: true, font: '', size: 1, x: 0.13, y: 0.5, align: 'left', slant: -8, upper: true, on: '', idle: '#8f8a99', stroke: 0, gap: 1, line: true },
  launch: { on: true, kind: 'blast', pic: 'menu', u: '', a: '', b: '', say: '', sound: '', logo: true },
};
export const whole = (t) => { const o = fill(BASE, t); if (o.words.style === 'balls') o.words.style = 'holo'; return o; };
const O = 'own/';
// [name, sentence, what differs, the drawings it uses when they are on this PC (own/, never part of the repository)]
export const READY = [
  ['Hologram', 'A ring of light in the colours of the aura', { aura: { a: '#8b3dff', b: '#ff3fa4' }, words: { style: 'holo', x: 0.27, y: 0.53, align: 'center', slant: 0 }, launch: { kind: 'blast', say: 'ゴゴゴゴ' } }, ['goku-black.webp']],
  ['Black Rosé', 'Pink fire over black, like skyvaint.com', { aura: { a: '#8b3dff', b: '#ff3fa4' }, launch: { kind: 'blast', say: 'ゴゴゴゴ' } }, ['goku-black.webp']],
  ['Blue lock', 'Blue and cyan, lightning and three cuts', { x: 0.68, aura: { a: '#2b59ff', b: '#1fd6ff', arcs: 1.1, style: 'storm' }, back: { b: '#02091f', linesColor: '#0b2350' }, words: { idle: '#8593ab' }, launch: { kind: 'slash', say: 'ドン' } }, ['fighter-cut.webp']],
  ['Manga page', 'Five slanted panels that change on a click', { layout: 'page', x: 0.68, y: 0.5, size: 1, trans: 'slash', words: { style: 'panels', x: 0.075 }, aura: { power: 0.7, reach: 0.6, arcs: 0.4 }, ink: { tone: 'ink', contrast: 1.2, dots: 0.35 }, back: { lines: 0, embers: 0.35 }, launch: { kind: 'panels' } }],
  ['Night page', 'White ink on black paper', { layout: 'page', x: 0.68, y: 0.5, trans: 'flash', aura: { a: '#5b6bff', b: '#c9d4ff', power: 0.5, reach: 0.5 }, ink: { tone: 'night', contrast: 1.25, border: 2, borderColor: '#5a6072' }, back: { a: '#000000', b: '#07080f', lines: 0.15, linesColor: '#141a2c', embers: 0.2 }, launch: { kind: 'burn' } }],
  ['Strips', 'Tall panels over the whole screen, the words in front', { layout: 'strips', count: 5, x: 0.5, y: 0.5, size: 1, change: 'timer', every: 5, trans: 'shatter', aura: { power: 0.6, reach: 0.5 }, ink: { tone: 'duo', dark: '#10001a', light: '#ff7cc0', border: 0 }, words: { style: 'list', x: 0.5, align: 'center' }, launch: { kind: 'panels' } }],
  ['Golden', 'A golden aura and falling sparks', { aura: { a: '#ff8a00', b: '#ffe45c', reach: 1.2, power: 1.2 }, back: { b: '#1a0e00', linesColor: '#3a2502', embers: 0.9 }, words: { idle: '#a39a86' }, launch: { kind: 'blast', say: 'ドドドド' } }],
  ['Changes with the word', 'Each word of the menu has its own picture', { change: 'word', trans: 'shatter', aura: { a: '#00c2a8', b: '#7dffd8', style: 'outline' }, back: { b: '#00140f', linesColor: '#06382e' } }],
  ['Planet and panels', 'Saturn stays; your panels are the background', { menu: 'planet', layout: 'wall', x: 0.5, y: 0.5, size: 1.02, change: 'timer', every: 8, trans: 'burn', aura: { on: false }, ink: { tone: 'night', contrast: 0.7, border: 2, borderColor: '#101722' }, back: { lines: 0, embers: 0.4 }, launch: { on: false } }],
];

const C = () => (store.own.creator ||= { on: '', list: [] });
export const creator = {
  all: () => C().list, of: (k) => C().list.find((t) => t.id === k), get now() { const c = C(); return c.on ? c.list.find((t) => t.id === c.on) || null : null; },
  async make(ready, art = []) {
    const [name, , more, files = []] = ready || ['My menu', '', {}]; const mine = []; if (!art.length) for (const f of files) if (await fetch(O + f, { method: 'HEAD' }).then((r) => r.ok).catch(() => false)) mine.push({ u: O + f });
    const t = { ...whole(more), id: id(), name, art: art.length ? art.map((u) => ({ u })) : mine }; C().list.push(t); save(); return t;
  },
  copy(t) { const c = { ...clone(t), id: id(), name: t.name + ' 2' }; C().list.push(c); save(); return c; },
  drop(t) { const c = C(); c.list = c.list.filter((x) => x.id !== t.id); if (c.on === t.id) c.on = ''; save(); changed('look'); },
  use(k) { C().on = k || ''; save(); changed('look'); },
};
// Which kind of menu is on screen: yours, or the one from Settings.
export const menuStyle = () => creator.now?.menu || store.own.look.menu;

// ---- the words. holo: a ring of light round a core (holo.js). stack: a pile of slanted panels cut from your pictures, the chosen one pulled out in front. fan: they stand round the picture like an open hand, the chosen one huge on a slash of ink. panels: each
// has its own slice of your pictures, which opens when it is chosen. list: one under the other.
const JP = { browser: 'ブラウザ', games: 'ゲーム', friends: '仲間', settings: '設定', roblox: 'ロブロックス', media: '映像', lab: '研究所', classes: '修行', stats: '記録', work: '仕事', console: '戦場', extras: '奥義' };
export const wordParts = (p, i = 0, glyph = '') => `${node(i + 1, glyph)}<i class="w-slab" aria-hidden="true"></i><em class="w-jp" aria-hidden="true">${JP[p] || ''}</em>`;
export const wordsMove = () => { const t = creator.now; return !!t && t.menu === 'words' && ['fan', 'stack', 'holo'].includes(whole(t).words.style); };
export function placeWords(box, t, chosen, how) {
  if (whole(t).words.style === 'holo') { spin(box, whole(t), how); hold(box, chosen); return; }
  const w = whole(t).words, l = [...box.querySelectorAll('.word')], n = l.length, right = w.align === 'right' ? -1 : 1, art = whole(t).art;
  l.forEach((b, i) => {
    const s = b.style; if (w.style !== 'fan') { s.transform = s.opacity = s.zIndex = ''; if (w.style === 'panels' || w.style === 'stack') { s.setProperty('--pic', art.length ? `url("${new URL(art[i % art.length].u, document.baseURI).href}")` : 'none'); s.setProperty('--py', `${18 + ((i * 29) % 45)}%`); s.setProperty('--px', `${30 + ((i * 37) % 45)}%`); } if (w.style !== 'stack') return; }
    let d = i - chosen; d = ((d % n) + n * 1.5) % n - n / 2; const a = Math.abs(d), sg = Math.sign(d);
    if (w.style === 'stack') { // each a little smaller, further in and turned another way, lying under the one before
      const tilt = a ? ((i * 53) % 7 - 3) * 0.75 + d * -0.7 * right : -2.4 * right, Y = sg * (a ? 9.4 + (a - 1) * 6.9 - Math.max(0, a - 1) ** 2 * 0.34 : 0), X = a ? 1.6 + a * 1.25 + ((i * 31) % 5) * 0.32 : 0;
      s.transform = `translate(${(X * right).toFixed(2)}rem, calc(-50% + ${(Y * w.size * w.gap).toFixed(2)}vh)) rotate(${tilt.toFixed(2)}deg) scale(${(a ? Math.max(0.5, 0.93 - a * 0.062) : 1.16).toFixed(3)})`; s.opacity = a > n / 2 - 0.6 ? 0 : 1; s.zIndex = 20 - Math.round(a); s.setProperty('--shade', Math.min(0.86, 0.2 + a * 0.13).toFixed(2)); return;
    }
    const y = sg * (a ? 10.6 + (a - 1) * 6.7 - Math.max(0, a - 2) ** 2 * 0.42 : 0), x = a ? 0.6 + 13 * (1 - Math.cos(Math.min(a, 6) * 0.3)) : 0, turn = d * -3.6 * right, k = a ? Math.max(0.42, 1 - a * 0.1) : 1.85;
    s.transform = `translate(${(x * right).toFixed(2)}rem, calc(-50% + ${(y * w.size * w.gap).toFixed(2)}vh)) rotate(${(a ? turn : -5 * right).toFixed(2)}deg) skewX(${a ? w.slant : w.slant * 1.3}deg) scale(${k.toFixed(3)})`; s.opacity = a > n / 2 - 0.6 ? 0 : Math.max(0.16, 1 - a * 0.16).toFixed(2); s.zIndex = 20 - Math.round(a);
  });
}
const FONT = (f) => (f ? `"${f}", var(--menu)` : 'var(--menu)');
// The words of a menu of your own, on the real menu and in the editor alike.
export function dressWords(box, t) {
  const w = t.words, s = box.style, x = w.align === 'center' ? '-50%' : w.align === 'right' ? '-100%' : '0%'; box.dataset.align = w.align; box.dataset.look = w.style; box.classList.toggle('no-jp', w.jp === false); s.setProperty('--ma', t.aura.a); s.setProperty('--mb', t.aura.b); box.classList.toggle('mw-line', w.line !== false);
  for (const [k, v] of Object.entries({ '--mx0': `${w.x * 100}%`, '--my0': `${w.y * 100}%`, '--mtx': x, '--mfont': FONT(w.font), '--msize': w.size, '--mslant': `${w.slant}deg`, '--mon': w.on || t.aura.b, '--mglow': t.aura.b, '--midle': w.idle, '--mstroke': `${w.stroke}px`, '--mgap': w.gap, '--mcase': w.upper ? 'uppercase' : 'none' })) s.setProperty(k, v);
}
export function dress(calm) {
  // see-through keeps the scene and the sky under it
  const t = creator.now, words = document.querySelector('#words'); panels.dress(t ? whole(t) : null, calm); const mine = !!t && t.menu === 'words';
  if (words) { words.classList.toggle('mw', mine); if (mine) dressWords(words, whole(t)); else { words.removeAttribute('data-align'); words.removeAttribute('data-look'); words.classList.remove('mw-line'); words.style.cssText = ''; } } if (t && panels.on) document.body.dataset.panels = whole(t).back.kind === 'clear' ? 'clear' : 'on'; if (t) document.body.dataset.mside = t.words.x < 0.4 ? 'left' : t.words.x > 0.6 ? 'right' : 'center'; else delete document.body.dataset.mside;
}
