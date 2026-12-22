// How it all looks, put together: choosing a theme (and one for the time of day), looking at one before choosing it, your
// own themes and the codes to share them, letters and shapes, and the dimmer in front of everything.
import { store, save, changed } from './store.js';
import { THEMES, COLOURS, themeOf, allThemes, familyOf, colours, paint, mine } from './themes.js';
import { PALETTES } from './sky.js';
import { fx } from './fx.js';
import { planet } from './planet.js';
import { sound } from './sound.js';
import { isHex, readable } from './colour.js';
import { id } from './store.js';

const T = () => store.own.themes;
export function useTheme(k, quiet) {
  const o = store.own, t = themeOf(k); if (!t) return; const keep = T().tints;
  // Your changes to a theme stay with that theme.
  if (Object.keys(o.look.colors || {}).length) keep[o.look.theme] = o.look.colors; else delete keep[o.look.theme];
  o.look.theme = k; o.look.colors = { ...(keep[k] || {}) };
  if (o.look.themeSky !== false) { o.sky.palette = t.sky; if (t.own) o.sky.mine = [...t.colors]; if (t.kind) o.sky.kind = t.kind; else if (o.sky.kind === 'void') o.sky.kind = 'boreal'; }
  save(); changed('look', 'sky'); followSky(); if (!quiet) sound.play('toggle');
}
export function followSky() { if (!store.own.look.follow) return; const c = (PALETTES[store.own.sky.palette] || {}).colors || store.own.sky.mine; if (!c) return; store.cfg.theme.accent = c[0]; store.cfg.theme.accent2 = c[1] || c[0]; save(); changed('theme'); }

// Seen, not chosen: the page takes the colours until show(null) puts yours back. Nothing is kept.
let shown = null;
export function show(what) {
  if (what === shown) return; shown = what; const c = what ? (typeof what === 'string' ? themeOf(what)?.c : what) : null; if (what && !c) return;
  const now = c ? paint({ theme: 'aurora', colors: c }) : paint(store.own.look); shape(); fx.colours([now.accent, now.extra, '#ffffff']);
}

export const pool = () => { const p = T().pool, l = allThemes().map(([k]) => k); const x = p === 'fav' ? l.filter((k) => T().fav.includes(k)) : p === 'mine' ? l.filter((k) => k.startsWith('my:')) : p === 'all' ? l : l.filter((k) => familyOf(k) === p); return x.length ? x : l; };
export function surprise(quiet) { const l = pool().filter((k) => k !== store.own.look.theme); if (l.length) useTheme(l[Math.floor(Math.random() * l.length)], quiet); }
export function step(d) { const l = pool(), i = l.indexOf(store.own.look.theme); useTheme(l[(i + d + l.length) % l.length]); }
export function favourite(k) { const f = T().fav, i = f.indexOf(k); if (i < 0) f.push(k); else f.splice(i, 1); save(); return i < 0; }

// ---- by itself: day and night, or another one every hour, every day or every start
const clock = (s, d) => { const [h, m] = String(s || d).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
export const between = (from, to, at = new Date()) => { const n = at.getHours() * 60 + at.getMinutes(), a = clock(from, '20:00'), b = clock(to, '07:00'); return a <= b ? n >= a && n < b : n >= a || n < b; };
export function tick(start) {
  const t = T(), d = new Date(), day = d.toDateString(); let slot = '';
  if (t.auto === 'day') slot = between(t.dayAt, t.nightAt, d) ? 'day' : 'night'; else if (t.auto === 'hour') slot = `${day} ${d.getHours()}`; else if (t.auto === 'daily') slot = day; else if (t.auto === 'start') slot = start ? 'start ' + Date.now() : t.slot;
  if (slot !== t.slot) { t.slot = slot; save(); if (slot) { if (t.auto === 'day') useTheme(t[slot], true); else surprise(true); } }
  eyes();
}

// ---- your own themes
export function keep(t) { const l = T().mine, i = l.findIndex((x) => x.id === t.id); if (i < 0) l.push({ ...t, id: (t.id = id()) }); else l[i] = { ...t }; save(); return 'my:' + t.id; }
export function forget(k) { const i = mine().findIndex((x) => 'my:' + x.id === k); if (i < 0) return null; const [t] = T().mine.splice(i, 1); T().fav = T().fav.filter((x) => x !== k); delete T().tints[k]; if (store.own.look.theme === k) useTheme('aurora', true); else save(); return t; }
const KEYS = COLOURS.map((c) => c[0]);
export function codeOf(k) { const t = themeOf(k); if (!t) return ''; const c = k === store.own.look.theme ? colours(store.own.look) : t.c, sky = t.colors || PALETTES[t.sky]?.colors || [c.accent, c.extra, c.extra]; return `skyvaint-${[...KEYS.map((x) => c[x]), ...sky].map((h) => h.slice(1).toLowerCase()).join('')}-${encodeURIComponent(t.name)}`; }
export function fromCode(s) {
  const m = /skyvaint-([0-9a-f]+)-([^\s]*)/i.exec(s || ''), n = KEYS.length + 3; if (!m || m[1].length !== n * 6) return null; const l = m[1].match(/.{6}/g).map((x) => '#' + x); let name = 'A theme'; try { name = decodeURIComponent(m[2]).slice(0, 40) || name; } catch { /* the name was cut off */ }
  return { name, c: Object.fromEntries(KEYS.map((k, i) => [k, l[i]])), sky: l.slice(KEYS.length) };
}

// ---- letters and shapes
// Fonts that come with Windows, or that many people have. Only those this PC really has are offered.
const FONTS = ['Bahnschrift', 'Segoe UI', 'Segoe UI Variable Display', 'Arial', 'Arial Black', 'Calibri', 'Cambria', 'Candara', 'Century Gothic', 'Comic Sans MS', 'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Franklin Gothic Medium', 'Gabriola', 'Garamond', 'Georgia', 'Impact', 'Ink Free', 'Lucida Console', 'Lucida Sans Unicode', 'OCR A Extended', 'Palatino Linotype', 'Rockwell', 'Segoe Print', 'Segoe Script', 'Sitka Text', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana', 'Cascadia Code', 'Cascadia Mono', 'JetBrains Mono', 'Fira Code', 'Inter', 'Roboto', 'Montserrat', 'Poppins', 'Orbitron', 'Rajdhani', 'Exo 2', 'Oxanium', 'Press Start 2P'];
let have = null;
export function fonts() {
  if (have) return have; const g = document.createElement('canvas').getContext('2d'), w = (f) => { g.font = `40px ${f}`; return g.measureText('mmMwWiIl10&Qg').width; }, base = ['monospace', 'serif', 'sans-serif'].map((b) => [b, w(b)]);
  return (have = FONTS.filter((f) => base.some(([b, n]) => Math.abs(w(`"${f}", ${b}`) - n) > 0.1)));
}
// Corners: every rule that rounds one with a small, fixed size is made to follow one number. Done once per sheet, and only
// when somebody wants other corners.
const round = new WeakSet();
function corners() {
  const walk = (rules) => { for (const r of rules) { if (r.cssRules?.length) walk(r.cssRules); const v = r.style?.getPropertyValue('border-radius'); if (v && /rem/.test(v) && !v.includes('--rd')) r.style.setProperty('border-radius', v.replace(/(?<![\w.])(\d*\.?\d+)rem/g, (m, n) => (+n > 2 ? m : `calc(${n}rem * var(--rd))`)), r.style.getPropertyPriority('border-radius')); } };
  for (const s of document.styleSheets) { if (round.has(s)) continue; try { walk(s.cssRules); round.add(s); } catch { /* not ready yet */ } }
}
let was = '';
export function shape() {
  const t = store.own.type, st = document.documentElement.style, b = document.body, set = (k, v) => (v ? st.setProperty(k, v) : st.removeProperty(k)), face = (f, rest) => (f ? `"${f.replace(/["\\]/g, '')}", ${rest}` : '');
  set('--menu', face(t.menu, "Bahnschrift, 'Segoe UI', sans-serif")); set('--text', face(t.text, "'Segoe UI', system-ui, sans-serif")); set('--mono', face(t.mono, 'Consolas, monospace'));
  set('--rd', t.round === 1 && !round.has(document.styleSheets[0]) ? '' : String(t.round)); if (t.round !== 1) corners();
  set('--ls', t.space ? `${t.space}em` : ''); set('--line', t.lines === 1 ? '' : `color-mix(in srgb, var(--lines) ${Math.round(16 * t.lines)}%, transparent)`); set('--line-2', t.lines === 1 ? '' : `color-mix(in srgb, var(--lines) ${Math.round(8 * t.lines)}%, transparent)`);
  for (const [k, v] of [['weight', t.weight], ['dense', t.dense], ['glow', t.glow === false ? 'off' : '']]) if (v && v !== 'normal') b.dataset[k] = v; else delete b.dataset[k]; b.classList.toggle('upper', !!t.upper);
  if (t.contrast) { const c = shown ? null : colours(store.own.look); if (c) { set('--mist', readable(c.mist, c.panel, 8)); set('--faint', readable(c.faint, c.panel, 5.5)); } }
  const sig = [t.menu, t.upper, t.weight, t.space].join(); if (sig !== was) { was = sig; planet.forget(); }
}
export const sheetCame = () => { if (store.own.type.round !== 1) corners(); };

// ---- easier on the eyes: darker, warmer, or with less colour. One layer each, there only while it is used.
export function eyes() {
  const e = store.own.eyes, warm = e.warmAt === 'time' ? (between(e.from, e.to) ? e.warm || 0.5 : 0) : e.warm, put = (n, on, css) => { let x = document.getElementById(n); if (!on) return x?.remove(); if (!x) { x = document.createElement('div'); x.id = n; x.className = 'eyes'; x.setAttribute('aria-hidden', 'true'); document.body.append(x); } x.style.cssText = css; };
  put('eye-dim', e.dim > 0.01, `background:#000;opacity:${(e.dim * 0.8).toFixed(2)}`); put('eye-warm', warm > 0.01, `background:rgb(255 ${Math.round(255 - 95 * warm)} ${Math.round(255 - 190 * warm)});mix-blend-mode:multiply`); put('eye-grey', e.color < 0.99, `background:#808080;mix-blend-mode:saturation;opacity:${(1 - e.color).toFixed(2)}`);
}
export { isHex };
