// What skyvaint draws on your desktop: the bars and the widgets. The shell draws them; their settings are kept here, in the
// same shape as every older version, whatever place is open. Changes made by right-clicking a bar or a widget arrive too.
import { on, send, ask } from './host.js';
import { store, save, changed, id, watch } from './store.js';
import { library } from './library.js';
import { question, toast } from './ui.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

// ---- the bars
export const BAR = { enabled: true, position: 'bottom', size: 52, backing: 'glass', names: true, autohide: false, magnify: true, hideFullscreen: true, align: 'center', gap: 12, radius: 22, offset: 0, idleOpacity: 100, opacity: 47, magnifyAmount: 145, glow: 100,
  screen: 0, freeX: 500, freeY: 500, indicator: 'dot', bounce: true, alwaysNames: false, tagStyle: 'dark', group: true, visibility: 'always', fadeStyle: 'fade', fadeMs: 220, length: 0, hoverStyle: 'magnify', clickMode: 'single', launchMode: 'normal', fx: 'none', fxSize: 1 };
export const STARTS = {
  desktop: ['Desktop dock', 'Only on the desktop, with big icons', { visibility: 'desktop', position: 'bottom', length: 55, backing: 'glass', size: 60, hoverStyle: 'magnify' }],
  side: ['Side bar', 'On the left, tucked away until you reach for it', { visibility: 'always', position: 'left', backing: 'pill', size: 44, hoverStyle: 'lift', autohide: true }],
  top: ['Top strip', 'Along the whole top edge, small', { visibility: 'always', position: 'top', length: 100, backing: 'square', size: 36, hoverStyle: 'scale', alwaysNames: false }],
  blank: ['New bar', 'Like the main one, with nothing on it', {}],
};
const main = () => (store.cfg.nexus ||= { ...clone(BAR), enabled: false, seeded: false, items: [] });
// Shown on the desktop at once while you drag a slider; the settings file is written a moment later.
const soon = (type, what) => { let t = 0; return () => { t ||= setTimeout(() => { t = 0; send(type, what()); }, 45); }; };
const showBars = soon('nexusLive', () => ({ nexus: store.cfg.nexus })), showWidgets = soon('widgetsLive', () => ({ widgets: store.cfg.widgets }));
const told = () => { bars.keep(); changed('bars'); };
const favicon = (url) => { try { return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(url).hostname)}&sz=128`; } catch { return ''; } };

export const bars = {
  main, told, keep: () => { save(); showBars(); },
  all: () => [main(), ...(main().bars ||= [])],
  of: (k) => (k && k !== 'main' && (main().bars || []).find((b) => b.id === k)) || main(),
  id: (b) => (b === main() ? 'main' : b.id),
  name: (b) => b.name || (b === main() ? 'Main bar' : 'Bar'),
  items: (b) => (b.items ||= []),
  add(kind) { const [name, , look] = STARTS[kind], b = { ...clone(BAR), ...look, name, id: id(), items: [{ id: id(), kind: 'home', name: 'skyvaint utility', icon: '' }] }; (main().bars ||= []).push(b); told(); return b; },
  copy(from) { const b = clone(from), l = (main().bars ||= []), i = l.indexOf(from); delete b.bars; delete b.seeded; delete b.wantApps; for (const k in BAR) b[k] ??= BAR[k]; Object.assign(b, { id: id(), name: this.name(from) + ' copy', enabled: true }); b.items = (b.items || []).map((x) => ({ ...x, id: id() })); l.splice(i < 0 ? 0 : i + 1, 0, b); told(); return b; },
  drop(b) { main().bars = (main().bars || []).filter((x) => x !== b); told(); },
  // Puts something on a bar, once.
  put(b, x) {
    const l = this.items(b); if (l.some((y) => (x.kind === 'game' ? y.gameId === x.gameId : x.kind === 'home' ? y.kind === 'home' : y.target && y.target === x.target))) { toast(`${x.name} is already on ${this.name(b)}`); return false; }
    l.push({ id: id(), ...x }); told(); return true;
  },
  shift(b, i, d) { const l = this.items(b), j = i + d; if (j < 0 || j >= l.length) return i; [l[i], l[j]] = [l[j], l[i]]; told(); return j; },
  // The launcher itself, the games you played last, and the programs you use with them.
  async fill(b) {
    const m = await ask('nexusSeed', {}, { wait: 15000 }).catch(() => ({ apps: [] })), l = this.items(b), has = (f) => l.some(f), was = l.length, push = (x) => l.push({ id: id(), ...x });
    if (!has((x) => x.kind === 'home')) l.unshift({ id: id(), kind: 'home', name: 'skyvaint utility', icon: '' });
    for (const g of library.all().filter((x) => x.kind === 'game' && x.installed && !x.hidden).sort((a, c) => c.last - a.last).slice(0, 5)) if (!has((x) => x.gameId === g.key)) push(asItem(g));
    for (const a of m.apps || []) if (!has((x) => x.target && x.target.toLowerCase() === a.target.toLowerCase())) push({ kind: 'app', name: a.name, target: a.target, args: a.args || '', process: a.process || '', icon: a.icon || '' });
    b.enabled = true; main().seeded = true; told(); toast(l.length > was ? `${l.length - was} added to ${this.name(b)}` : 'Everything is already there');
  },
};
// A game, place, program or site from the shelf, as something a bar can hold.
export const asItem = (x) => (x.kind === 'game' ? { kind: 'game', gameId: x.key, name: x.name, icon: x.icon || x.cover } : x.kind === 'place' ? { kind: 'url', name: x.name, target: `roblox://experiences/start?placeId=${x.ref.placeId}`, icon: x.icon || '', placeId: x.ref.placeId } : { ...clone(x.ref), id: undefined });

export async function askSite() {
  const v = await question({ title: 'Add a website', fields: [{ key: 'url', label: 'Address', hint: 'youtube.com', need: true }, { key: 'name', label: 'Name', hint: 'Empty uses the address' }], ok: 'Add it' }); if (!v || !v.url) return null;
  const url = /^[a-z][a-z0-9+.-]*:/i.test(v.url) ? v.url : 'https://' + v.url; try { const h = new URL(url).hostname.replace(/^www\./, ''); return { kind: 'url', name: v.name || h || v.url, target: url, icon: favicon(url) }; } catch { toast('That is not a web address', 'bad'); return null; }
}
export async function askRoblox() {
  const v = await question({ title: 'Which Roblox game?', fields: [{ key: 'q', label: 'Name, link or place number', hint: 'Hypershot', need: true }], ok: 'Find it' }); if (!v || !v.q) return null;
  const m = await ask('robloxResolvePlace', { input: v.q }, { reply: 'robloxPlaceResolved', wait: 25000 }).catch((e) => ({ error: e.message })); if (m.error || !m.place) { toast(m.error || 'That game was not found', 'bad'); return null; }
  const p = m.place; return { kind: 'url', name: String(p.name || 'Roblox').replace(/^\[[^\]]*\]\s*/, '').trim() || p.name, target: `roblox://experiences/start?placeId=${p.placeId}`, icon: p.icon || '', placeId: p.placeId };
}

on('nexusEdit', (m) => {
  const l = bars.items(bars.of(m.bar)), i = l.findIndex((x) => x.id === m.id); if (i < 0) return;
  if (m.op === 'remove') { const [x] = l.splice(i, 1); toast(`${x.name} is off the bar`); } else if (m.op === 'move') { const j = i + (m.d > 0 ? 1 : -1); if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]]; }
  told();
});
on('barsChanged', (m) => { if (m.nexus) store.cfg.nexus = m.nexus; changed('bars'); });

// Pictures on the bars follow the game's own picture, unless you gave the bar one of its own.
function icons() {
  let fixed = false; const all = new Map(library.all().filter((x) => x.kind === 'game').map((x) => [x.key, x.icon || x.cover]));
  for (const b of bars.all()) for (const x of b.items || []) if (x.kind === 'game' && !x.customIcon && all.get(x.gameId) && all.get(x.gameId) !== x.icon) { x.icon = all.get(x.gameId); fixed = true; }
  if (fixed) told();
}
// Programs asked for by name by an older version are added once, if they are installed.
async function wanted() {
  const names = main().wantApps || []; if (!names.length) return; const m = await ask('startMenu', {}, { wait: 30000 }).catch(() => null); if (!m) return; const l = bars.items(main());
  for (const n of names) { const a = (m.apps || []).find((x) => (x.name || '').toLowerCase() === n.toLowerCase()); if (a && !l.some((x) => x.target && x.target.toLowerCase() === (a.path || '').toLowerCase())) l.push({ id: id(), kind: 'app', name: a.name, target: a.path, process: a.process || '', icon: a.icon || '' }); }
  main().wantApps = []; told();
}
export function ready() { icons(); watch('games', icons); setTimeout(wanted, 4000); }

// ---- the widgets
export const KINDS = { clock: ['Clock', 'clock'], date: ['Date', 'calendar'], calendar: ['Calendar', 'calendar'], perf: ['Performance', 'cpu'], net: ['Network', 'download'], music: ['Music', 'music'], apps: ['Grid of apps', 'layers'], icon: ['One icon', 'pin'], text: ['My own text', 'edit'], note: ['Note', 'file'], countdown: ['Countdown', 'flag'], picture: ['Picture', 'image'], scene: ['My own design', 'wand'], rainmeter: ['Rainmeter skin', 'widget'], custom: ['My own widget', 'wand'] };
// Everything that is "the look": replaced by a ready-made one, copied by "same look for all".
export const LOOK = ['style', 'bgColor', 'bgColor2', 'bgAngle', 'bgImage', 'bgAlpha', 'radius', 'border', 'borderColor', 'font', 'weight', 'textCase', 'textSize', 'textColor', 'subColor', 'accentColor', 'textShadow', 'align', 'numFont', 'labelFont', 'labelStyle', 'marker', 'markerColor', 'texture', 'textureStrength',
  'shadow', 'shadowColor', 'shadowX', 'shadowY', 'depth', 'depthAngle', 'depthColor', 'bevel', 'tiltX', 'tiltY', 'hoverTilt', 'glare', 'rotate', 'reflect', 'opacity'];
export const FONTS = ['Bahnschrift', 'Segoe UI', 'Arial', 'Verdana', 'Trebuchet MS', 'Century Gothic', 'Franklin Gothic Medium', 'Corbel', 'Candara', 'Georgia', 'Palatino Linotype', 'Cambria', 'Consolas', 'Cascadia Code', 'Lucida Console', 'Impact', 'Segoe Script', 'Ink Free'];
export const LOOKS = {
  aurora: ['Aurora', { style: 'none', textShadow: true, weight: 'light', labelStyle: 'plain', font: 'Segoe UI', numFont: 'Bahnschrift', textColor: '#e8eff7', subColor: '#8b98a9', accentColor: '#28c8ff', marker: 'none' }],
  studio: ['Studio', { style: 'studio', radius: 4 }], hud: ['HUD', { style: 'studio', radius: 0, marker: 'corners', texture: 'grid', bgAlpha: 0.8 }], clean: ['Clean', { style: 'none', textShadow: true, weight: 'light', labelStyle: 'caps', numFont: 'Bahnschrift' }],
  glass: ['Glass', { style: 'glass', radius: 18, shadow: 16, shadowY: 8, weight: 'light' }], solid: ['Solid', { style: 'custom', bgColor: '#1c1b1f', bgAlpha: 1, radius: 12, shadow: 10, shadowY: 4, marker: 'side' }], outline: ['Outline', { style: 'none', border: 1.5, radius: 2, weight: 'regular', labelStyle: 'caps' }],
  neon: ['Neon', { style: 'custom', bgColor: '#07070c', bgAlpha: 0.88, border: 2, borderColor: '#00e5ff', shadow: 22, shadowColor: '#00e5ff', shadowX: 0, shadowY: 0, textColor: '#c9fbff', accentColor: '#00e5ff', font: 'Bahnschrift', numFont: 'Bahnschrift', labelStyle: 'caps', radius: 12 }],
  lcd: ['Retro LCD', { style: 'custom', bgColor: '#0b1a0f', bgAlpha: 0.95, textColor: '#7dff9a', subColor: '#3f9a55', accentColor: '#7dff9a', font: 'Consolas', numFont: 'Consolas', labelStyle: 'caps', texture: 'lines', weight: 'regular', radius: 3, border: 1, borderColor: '#2e6b3a' }],
  paper: ['Paper', { style: 'custom', bgColor: '#f4efe6', bgAlpha: 0.97, textColor: '#1f1b16', subColor: '#6b6157', accentColor: '#c2410c', radius: 2, shadow: 14, shadowY: 6, font: 'Georgia', numFont: 'Georgia', labelStyle: 'caps', texture: 'grain', textShadow: false }],
  block: ['3D block', { style: 'gradient', bgAngle: 90, depth: 12, depthAngle: 60, bevel: true, radius: 14, shadow: 16, shadowY: 10 }], float: ['Floating', { style: 'glass', tiltX: 10, tiltY: -16, shadow: 26, shadowY: 16, glare: true, radius: 18 }], lean: ['Leans to the mouse', { hoverTilt: 14, glare: true, shadow: 14, shadowY: 8 }],
};
const W = () => (store.cfg.widgets ||= { items: [], locked: true });
const moved = () => { widgets.keep(); changed('widgets'); };
export const widgets = {
  root: W, told: moved, keep: () => { save(); showWidgets(); }, all: () => W().items, of: (k) => W().items.find((w) => w.id === k), name: (w) => (w.kind === 'rainmeter' ? w.skinName || 'Rainmeter skin' : w.kind === 'scene' && w.name ? w.name : w.kind === 'icon' && w.apps?.[0] ? w.apps[0].name : (KINDS[w.kind] || [w.kind])[0]),
  add(kind, more = {}) {
    const n = W().items.length, w = { id: id(), kind, enabled: true, visibility: kind === 'icon' ? 'always' : 'desktop', style: ['icon', 'rainmeter', 'scene'].includes(kind) ? 'none' : 'studio', scale: 1, opacity: 1, clock24: store.cfg.behavior.clock24 !== false, apps: [], radius: kind === 'icon' ? 16 : 4, iconSize: 64, showName: true, hover: 'glow',
      x: Math.round(screen.availWidth - 440 - (n % 3) * 30), y: 60 + (n % 6) * 150, ...more }; W().items.push(w); moved(); return w;
  },
  copy(w) { const c = { ...clone(w), id: id(), x: (w.x || 0) + 30, y: (w.y || 0) + 30 }; W().items.push(c); moved(); return c; },
  drop(w) { W().items = W().items.filter((x) => x !== w && x.id !== w.id); moved(); },
  dress(w, k) { for (const n of LOOK) if (n !== 'opacity') delete w[n]; Object.assign(w, clone(LOOKS[k][1])); const own = store.cfg.theme.accent || '#28c8ff'; if (k === 'block') w.bgColor = own; if (k === 'outline') w.borderColor = own; moved(); },
  same(w) { const look = {}; for (const k of LOOK) if (w[k] !== undefined) look[k] = w[k]; for (const x of W().items) if (x !== w) { for (const k of LOOK) delete x[k]; Object.assign(x, clone(look)); } moved(); },
  // All of them as one line of text, to keep or to send to someone.
  code: () => 'SVW1:' + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ items: W().items })))),
  read(text) { try { const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.trim().replace(/^SVW1:/, '')), (c) => c.charCodeAt(0)))); return Array.isArray(j.items) ? j.items.filter((x) => x && KINDS[x.kind]) : null; } catch { return null; } },
};
on('widgetEdit', (m) => {
  const w = widgets.of(m.id);
  if (m.op === 'moved' && w) { w.x = m.x; w.y = m.y; } else if (m.op === 'scaled' && w && m.scale) w.scale = +m.scale; else if (m.op === 'duplicate' && w) widgets.copy(w); else if (m.op === 'remove') W().items = W().items.filter((x) => x.id !== m.id); else if (m.op === 'lock') { W().locked = !W().locked; toast(W().locked ? 'Widgets are locked' : 'Widgets are unlocked: drag them anywhere, drag a corner to resize'); }
  moved();
});
on('widgetsChanged', (m) => { if (m.widgets) store.cfg.widgets = m.widgets; changed('widgets'); });
on('playSound', async (m) => { if (m.url) (await import('./sound.js')).sound.file(m.url); });
