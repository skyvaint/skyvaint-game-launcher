// Settings for what sits on your desktop: the bars and the widgets. Both change while you watch them.
import { app } from '../main.js';
import { send, ask, on } from '../host.js';
import { store, save, changed } from '../store.js';
import { library } from '../library.js';
import { sound } from '../sound.js';
import { BAR, STARTS, bars, asItem, askSite, askRoblox, widgets, KINDS, LOOKS, FONTS } from '../desk.js';
import { $, $$, el, esc, fmt, icon, menu, question, confirm, sheet, toast, row, button, iconButton, toggle } from '../ui.js';
import { FX, edit, newScene, topBar, tryFx } from '../scene.js';
import { of, flip, pick, range, colour, words, go, own, file } from '../settings-parts.js';

let bar = 'main', wid = '', redraw = () => {}, logo = ''; on('appIcon', (m) => { logo = m.url || logo; });
const px = (v) => `${v} px`, per = (v) => `${v}%`, pct = (v) => Math.round(v * 100) + '%', deg = (v) => `${v}°`, off = (f) => (v) => (v ? f(v) : 'Off');
export function opened(a = {}) { if (a.bar) bar = a.bar; if (a.widget) wid = a.widget; }
export function back(group) { if (group === 'widgets' && wid) { wid = ''; return true; } return false; }

// ---------------------------------------------------------------- the bars
export function barSections(again) {
  redraw = again; const b = bars.of(bar); bar = bars.id(b);
  for (const k in BAR) if (k !== 'enabled') b[k] ??= BAR[k]; const P = (k, std = BAR[k]) => of(b, k, std, bars.keep), tabs = el('<div class="words pickbar"></div>');
  for (const x of bars.all()) { const t = el(`<button role="radio" aria-checked="${x === b}"><b>${esc(bars.name(x))}</b><small>${x.enabled === false || (x === bars.main() && !x.enabled) ? 'Off' : `${spotName(x)}${{ desktop: ', only on the desktop', apps: ', not on the desktop' }[x.visibility] || ''}`}</small></button>`); t.onclick = () => { bar = bars.id(x); sound.play('toggle'); again(); }; tabs.append(t); }
  const plus = el(`<button class="plus"><b>${icon('plus')} Another bar</b><small>With its own apps and look</small></button>`); plus.onclick = () => menu(plus, Object.entries(STARTS).map(([k, [n, say]]) => ({ label: n, sub: say, run: () => { bar = bars.add(k).id; again(); } }))); tabs.append(plus);
  return [
    ['', [flip({ get: () => store.own.taskbar?.on !== false, set: (v) => { (store.own.taskbar ||= { on: true }).on = v; save(); changed('taskbar'); }, std: true }, 'Taskbar on the main menu', 'Your open windows, pinned apps, sound and clock inside skyvaint utility. Drag it anywhere; right-click it for more.', { words: 'windows taskbar nexus inside' })]],
    ['', [tabs, dock(b, again), { title: 'What is on the NEXUS bars', text: 'Add, arrange and change the icons.', words: 'nexus dock apps icons shortcuts', jump: true }]],
    ['Where and when', [
      flip({ get: () => !!b.enabled, set: (v) => { b.enabled = v; bars.keep(); }, std: undefined }, 'Show this bar', '', { re: true, words: 'nexus dock' }),
      own('Where it sits', 'Click a spot, or drag the bar in the little screen to put it anywhere. On the desktop a free bar can be dragged too.', () => spots(b, again), { words: 'edge corner top bottom left right free anywhere position monitor screen', wide: true }), pick(P('visibility'), 'Shows', 'Only on the desktop: it leaves as soon as a window is in front.', [['always', 'Always'], ['desktop', 'On the desktop'], ['apps', 'Over apps']], { re: true }),
      ...(free(b) ? [] : [flip(P('autohide'), 'Tuck itself away', 'Comes back when the pointer reaches that edge.')]), flip(P('hideFullscreen'), 'Step aside for games and videos', 'Hides while something covers the whole screen.'),
      ...(screens > 1 ? [pick(P('screen'), 'Which screen', '', [[0, 'Main'], ...Array.from({ length: screens - 1 }, (_, i) => [i + 1, `Screen ${i + 2}`])], { re: true })] : []), flip(P('group'), 'Share the edge', 'Bars on the same edge sit side by side, and shrink together when there is no room.'),
      range(P('length'), 'Length', '', [0, 100, 5], (v) => (v ? `${v}% of the edge` : 'As needed')), range(P('offset'), 'Away from the edge', '', [0, 120, 4], px),
    ]],
    ['Icons', [range(P('size'), 'Size of the icons', '', [32, 96, 4], px), range(P('gap'), 'Room between them', '', [0, 48, 2], px), range(P('radius'), 'Round corners', 'At 50% they are circles. Pictures with a clear background keep their shape.', [0, 50, 2], per), range(P('idleOpacity'), 'Programs that are not open', 'Dimmer, so the open ones stand out.', [20, 100, 5], per)]],
    ['Behind the icons', [pick(P('backing'), 'Backing', '', [['none', 'Nothing'], ['glass', 'Dark glass'], ['pill', 'Pill'], ['square', 'Square strip'], ['outline', 'Outline'], ['light', 'Light'], ['accent', 'My colour'], ['gradient', 'Both my colours']]), range(P('opacity'), 'How solid', '', [0, 100, 5], per)]],
    ['Under the pointer', [
      pick(P('hoverStyle'), 'The icon', '', [['magnify', 'Grows, with its neighbours'], ['scale', 'Grows alone'], ['lift', 'Lifts'], ['glow', 'Only glows'], ['none', 'Nothing']]), range(P('magnifyAmount'), 'How much it grows', '', [110, 220, 5], (v) => `${(v / 100).toFixed(2)}×`), range(P('glow'), 'Light behind it', '', [0, 250, 10], per), colour(P('hoverColor', ''), 'Colour of that light'),
      flip(P('names'), 'Show its name'), flip(P('alwaysNames'), 'Show every name, always'), pick(P('tagStyle'), 'Names are', '', [['dark', 'Dark'], ['accent', 'My colour'], ['light', 'Light']]),
    ]],
    ['Clicks', [
      pick(P('clickMode'), 'Opens with', '', [['single', 'One click'], ['double', 'Two clicks']]), pick(P('launchMode'), 'Programs open', 'One icon can have its own: click it above.', [['normal', 'Normally'], ['maximized', 'Maximised'], ['minimized', 'Minimised'], ['focus', 'Or come to the front']], { many: 3 }),
      flip(P('bounce'), 'The icon jumps when you click it'), pick(P('fx'), 'An effect when you click', '', FX, { re: true, words: 'gif burst galaxy saturn' }), ...(b.fx && b.fx !== 'none' ? [...(b.fx === 'gif' ? [file(P('fxGif', ''), 'The GIF', 'Played once, over the icon.', 'image')] : []), range(P('fxSize', 1), 'Size of the effect', '', [0.4, 3, 0.1], pct), go('See it', 'It plays where the pointer is.', 'Play', () => tryFx(b), { ic: 'play' })] : []), pick(P('indicator'), 'An open program has', '', [['dot', 'A dot'], ['bar', 'A line'], ['glow', 'A glow'], ['none', 'Nothing']]), colour(P('dotColor', ''), 'Colour of that mark'),
    ]],
    ['Coming and going', [pick(P('fadeStyle'), 'It', '', [['fade', 'Fades'], ['slide', 'Slides'], ['both', 'Does both'], ['none', 'Just appears']]), range(P('fadeMs'), 'In', '', [0, 1500, 50], (v) => `${v} ms`)]],
    ['This bar', [
      words({ get: () => bars.name(b), set: (v) => { b.name = v; bars.keep(); } }, 'Its name', '', 'Main bar', { re: true }), go('Make another one like it', '', 'Copy', () => { bar = bars.copy(b).id; again(); }, { ic: 'copy' }),
      ...(b === bars.main() ? [] : [go('Remove this bar', 'The programs on it are not touched.', 'Remove', async () => { if (await confirm(`Remove ${bars.name(b)}?`, 'Its icons and settings go with it.', 'Remove it')) { bars.drop(b); bar = 'main'; again(); } }, { danger: true })]),
    ]],
  ];
}

// Where the bar sits, on a small picture of the screen: twelve spots along the edges, or dragged anywhere.
let screens = 1; ask('screenList').then((m) => { screens = m.n || 1; }).catch(() => {});
const free = (b) => b.position === 'free' || b.position === 'freeV', AL = [['start', 'Start'], ['center', 'Middle'], ['end', 'End']];
const spotName = (b) => (free(b) ? 'Anywhere' : ({ top: { start: 'Top left', end: 'Top right' }, bottom: { start: 'Bottom left', end: 'Bottom right' }, left: { start: 'Left, up', end: 'Left, down' }, right: { start: 'Right, up', end: 'Right, down' } }[b.position] || {})[b.align] || { top: 'Top', bottom: 'Bottom', left: 'Left', right: 'Right' }[b.position] || 'Bottom');
function spots(b, again) {
  const box = el('<div class="spots"><div class="spots-s"><i class="spots-b"></i></div><div class="spots-a"></div></div>'), s = $('.spots-s', box), me = $('.spots-b', box), keep = () => { bars.keep(); draw(); };
  for (const p of ['top', 'bottom', 'left', 'right']) for (const [a] of AL) { const n = el(`<button class="spot ${p} ${a}" title="${esc(spotName({ position: p, align: a }))}" aria-label="${esc(spotName({ position: p, align: a }))}"></button>`); n.onclick = () => { b.position = p; b.align = a; sound.play('pick'); keep(); again(); }; s.append(n); }
  const draw = () => {
    const up = ['left', 'right', 'freeV'].includes(b.position), long = Math.max(16, Math.min(92, b.length || bars.items(b).length * 4 + 6)), w = up ? 5 : long, h = up ? long : 9, x = free(b) ? b.freeX / 1000 : up ? +(b.position === 'right') : { start: 0, end: 1 }[b.align] ?? 0.5, y = free(b) ? b.freeY / 1000 : up ? { start: 0, end: 1 }[b.align] ?? 0.5 : +(b.position !== 'top');
    me.style.cssText = `width:${w}%;height:${h}%;left:${3 + x * (94 - w)}%;top:${4 + y * (92 - h)}%`; box.classList.toggle('free', free(b)); $$('.spot', s).forEach((n) => n.classList.toggle('on', !free(b) && n.classList.contains(b.position) && n.classList.contains(b.align || 'center')));
  };
  let d = null; me.onpointerdown = (e) => { e.preventDefault(); me.setPointerCapture(e.pointerId); const r = s.getBoundingClientRect(), m = me.getBoundingClientRect(); d = { dx: e.clientX - m.left, dy: e.clientY - m.top, x: e.clientX, y: e.clientY, r, w: m.width, h: m.height, on: false }; };
  me.onpointermove = (e) => { if (!d) return; if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return; if (!d.on) { d.on = true; if (!free(b)) b.position = ['left', 'right'].includes(b.position) ? 'freeV' : 'free'; } const at = (v) => { v = Math.max(0, Math.min(1, v)); for (const k of [0, 0.5, 1]) if (Math.abs(v - k) < 0.025) v = k; return Math.round(v * 1000); }; b.freeX = at((e.clientX - d.dx - d.r.left) / (d.r.width - d.w)); b.freeY = at((e.clientY - d.dy - d.r.top) / (d.r.height - d.h)); keep(); };
  me.onpointerup = me.onpointercancel = () => { const moved = d?.on; d = null; if (moved) { sound.play('pick'); again(); } };
  const a = $('.spots-a', box), one = (label, v) => { const n = el(`<button class="${b.position === v ? 'on' : ''}">${label}</button>`); n.onclick = () => { b.position = v; sound.play('toggle'); keep(); again(); }; return n; }; a.append(el(`<span>${esc(spotName(b))}</span>`), one('Anywhere, lying', 'free'), one('Anywhere, standing', 'freeV')); draw(); return box;
}

// The bar itself, as it looks, to put things on it: click an icon to change it, drag to move it.
function dock(b, again) {
  const box = el('<div class="dockp"><div class="strip"></div><div class="dock-acts"></div></div>'), strip = $('.strip', box), items = bars.items(b), s = Math.min(1, 60 / b.size);
  strip.dataset.back = b.backing; strip.style.cssText = `--s:${b.size * s}px;--g:${b.gap * s}px;--r:${b.radius}%;--a:${b.opacity / 100}`;
  const draw = () => strip.replaceChildren(...items.map((x) => { const pic = x.kind === 'home' ? x.icon || logo : x.icon, n = el(`<button class="di" data-id="${esc(x.id)}" title="${esc(x.name)}">${pic ? `<img src="${esc(pic)}" alt="" draggable="false">` : `<span>${esc((x.name || '?')[0].toUpperCase())}</span>`}<small class="cut">${esc(x.name)}</small></button>`); const im = $('img', n); if (im) im.onerror = () => im.replaceWith(el(`<span>${esc((x.name || '?')[0].toUpperCase())}</span>`)); n.onclick = () => { if (!n.dataset.dragged) item(b, x, n, draw); }; n.oncontextmenu = n.onclick; return n; }), ...(items.length ? [] : [el('<p class="empty">Nothing on it yet.</p>')]));
  draw(); let d = null;
  strip.addEventListener('pointerdown', (e) => { const n = e.target.closest('.di'); if (n && e.button === 0) d = { n, x: e.clientX, on: false, id: e.pointerId }; });
  strip.addEventListener('pointermove', (e) => { if (!d) return; if (!d.on) { if (Math.abs(e.clientX - d.x) < 7) return; d.on = true; strip.setPointerCapture(d.id); d.n.classList.add('drag'); } const over = $$('.di', strip).find((n) => { const r = n.getBoundingClientRect(); return n !== d.n && e.clientX > r.left && e.clientX < r.right; }); if (over) { const r = over.getBoundingClientRect(); over[e.clientX < r.left + r.width / 2 ? 'before' : 'after'](d.n); } });
  const up = () => { if (!d) return; const { n, on: moved } = d; d = null; n.classList.remove('drag'); if (!moved) return; n.dataset.dragged = 1; const at = $$('.di', strip).map((y) => y.dataset.id); items.sort((x, y) => at.indexOf(x.id) - at.indexOf(y.id)); bars.keep(); sound.play('pick'); setTimeout(() => delete n.dataset.dragged, 60); }; strip.addEventListener('pointerup', up); strip.addEventListener('pointercancel', up);
  const plus = button('Add', (n) => adding(n, (x) => { if (x && bars.put(b, x)) { if (!b.enabled) b.enabled = true; sound.play('pick'); again(); } }), { ic: 'plus' });
  $('.dock-acts', box).append(plus, button('Fill it with what I use', () => bars.fill(b).then(again), { quiet: true }), el('<span class="grow faint">Click an icon to change it. Drag to move it.</span>')); return box;
}
function item(b, x, at, draw) {
  const l = bars.items(b), i = l.indexOf(x), keep = () => { bars.keep(); draw(); }, file1 = async (kind) => (await ask('pickFile', { kind }, { reply: 'filePicked', wait: 0 })).url, others = bars.all().filter((y) => y !== b);
  menu(at, [{ head: x.name }, { icon: 'edit', label: 'Rename', run: async () => { const v = await question({ title: 'Name', fields: [{ key: 'name', label: 'Name', value: x.name, need: true }] }); if (v?.name) { x.name = v.name; keep(); } } },
    { icon: 'image', label: 'Picture', sub: x.customIcon ? 'Yours' : '', run: async () => { const u = await file1('image'); if (u) { x.icon = u; x.customIcon = true; keep(); } } }, x.customIcon && { icon: 'history', label: 'Its own picture again', run: () => { x.customIcon = false; const g = x.kind === 'game' && library.all().find((y) => y.key === x.gameId); x.icon = g ? g.icon || g.cover : ''; keep(); } },
    { icon: 'sound', label: x.sound ? 'No sound when clicked' : 'A sound when clicked', run: async () => { if (x.sound) x.sound = ''; else { const u = await file1('audio'); if (!u) return; x.sound = u; } keep(); } }, x.kind === 'app' && { icon: 'full', label: 'How it opens', sub: { maximized: 'Maximised', minimized: 'Minimised', focus: 'Comes to the front if it is open', normal: 'Normally' }[x.launchMode] || 'Like the rest of the bar', run: () => setTimeout(() => menu(at, [['', 'Like the rest of the bar'], ['normal', 'Normally'], ['maximized', 'Maximised'], ['minimized', 'Minimised'], ['focus', 'Come to the front if it is open']].map(([v, n]) => ({ label: n, on: (x.launchMode || '') === v, run: () => { x.launchMode = v; keep(); } }))), 30) }, '-',
    i > 0 && { icon: 'back', label: 'Earlier', run: () => { bars.shift(b, i, -1); draw(); } }, i < l.length - 1 && { icon: 'next', label: 'Later', run: () => { bars.shift(b, i, 1); draw(); } }, ...others.map((o) => ({ icon: 'swap', label: `Move to ${bars.name(o)}`, run: () => { const { id: _, ...c } = x; if (bars.put(o, c)) { l.splice(l.indexOf(x), 1); keep(); } } })), '-',
    { icon: 'trash', label: 'Take it off', danger: true, run: () => { l.splice(l.indexOf(x), 1); keep(); } }].filter(Boolean));
}
// Where a thing for a bar or a widget can come from. Calls `done` with it.
export function adding(at, done) {
  menu(at, [
    { icon: 'search', label: 'From the Start menu', run: async () => { const x = await startMenu(); if (x) done(x); } }, { icon: 'file', label: 'A program', sub: 'Any .exe or shortcut', run: async () => { const f = await ask('pickFile', { kind: 'exe' }, { reply: 'filePicked', wait: 0 }); if (f.path) done({ kind: 'app', name: f.title || f.name, target: f.path, process: f.process || '', icon: f.icon || '' }); } },
    { icon: 'pad', label: 'One of my games', run: async () => { const x = await shelf(); if (x) done(asItem(x)); } }, { icon: 'roblox', label: 'A Roblox game', sub: 'By name or link', run: async () => { const x = await askRoblox(); if (x) done(x); } }, { icon: 'globe', label: 'A website', run: async () => { const x = await askSite(); if (x) done(x); } },
    { icon: 'folder', label: 'A folder', run: async () => { const f = await ask('pickFile', { kind: 'folder' }, { reply: 'filePicked', wait: 0 }); if (f.path) done({ kind: 'app', name: f.name || f.path.split('\\').pop(), target: f.path, icon: '' }); } }, { icon: 'home', label: 'skyvaint utility', run: () => done({ kind: 'home', name: 'skyvaint utility', icon: '' }) },
  ]);
}
const from = (title, list) => new Promise((done) => {
  const body = el(`<div><label class="field">${icon('search')}<input placeholder="Type a name" autofocus spellcheck="false"></label><div class="list tall"></div></div>`), i = $('input', body), box = $('.list', body); let out = null;
  const draw = () => { const t = i.value.trim().toLowerCase(); box.replaceChildren(...list.filter((x) => x.name.toLowerCase().includes(t)).slice(0, 120).map((x) => row({ title: x.name, text: x.sub || '', cls: 'slim', lead: x.icon ? `<img class="mini" src="${esc(x.icon)}" loading="lazy" alt="">` : `<span class="mini">${icon('file')}</span>`, run: () => { out = x.value; l.close(); } }))); }; i.oninput = draw; i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('button', box)?.click(); } }; draw(); const l = sheet(title, body, { wide: false, onClose: () => done(out) });
});
async function startMenu() { toast('Reading your Start menu'); const m = await ask('startMenu', {}, { wait: 30000 }).catch(() => ({ apps: [] })); return from('From the Start menu', (m.apps || []).map((a) => ({ name: a.name, sub: a.process ? a.process + '.exe' : '', icon: a.icon, value: { kind: 'app', name: a.name, target: a.path, process: a.process || '', icon: a.icon || '' } }))); }
const shelf = () => from('One of my games', library.sorted(library.all().filter((x) => !x.hidden)).map((x) => ({ name: x.name, sub: x.platform, icon: x.icon || x.cover, value: x })));

// ---------------------------------------------------------------- the widgets
let skins = null; const skinVars = {}; on('rmList', (m) => { skins = m; }); on('rmVars', (m) => { skinVars[m.path] = m; if (wid) redraw(); }); on('rmImported', (m) => { if (m.skins && m.skins.length) addSkin(m.skins[0]); });
export function widgetSections(again) {
  redraw = again; const w = wid && widgets.of(wid); if (w) return editor(w, again); wid = ''; const root = widgets.root(), all = widgets.all();
  const plus = button('Add a widget', (n) => menu(n, Object.entries(KINDS).filter(([k]) => k !== 'custom').map(([k, [name, ic]]) => ({ icon: ic, label: name, run: () => create(k) }))), { ic: 'plus' });
  const hero = el('<div class="sc-hero"><div class="grow"><h3>Make your own</h3><p>Words, pictures and GIFs from this PC or the web, your apps, shapes and meters. Put them where you like, colour them, make them move, and choose what bursts out when you click.</p></div></div>'); hero.append(button('Open the creator', () => newScene(), { main: true, ic: 'wand' }), button('Put my bar\u2019s apps on the desktop', () => loose(again), { ic: 'pin', tip: 'Each one becomes an icon you can drag anywhere' }));
  const list = el('<div class="list"></div>'); list.append(...all.map((x) => {
    const b = iconButton('dots', 'More', (n) => menu(n, [{ icon: 'copy', label: 'Make another one like it', run: () => { widgets.copy(x); } }, { icon: 'wand', label: 'Give every widget this look', run: () => { widgets.same(x); toast('They all look like this one now', 'good'); } }, '-', { icon: 'trash', label: 'Remove', danger: true, run: () => widgets.drop(x) }], { side: 'left' }));
    return row({ title: widgets.name(x), text: `${{ desktop: 'On the desktop', always: 'Always, under your windows', notfull: 'Except over games' }[x.visibility] || 'On the desktop'}${x.kind === 'apps' ? `, ${fmt.plural((x.apps || []).length, 'app')}` : ''}`, lead: icon((KINDS[x.kind] || KINDS.custom)[1]), control: [button('Change', () => { wid = x.id; again(); }, { quiet: true }), ...(x.kind === 'scene' ? [button('Design', () => edit(x, again), { ic: 'wand' })] : []), toggle(x.enabled !== false, (v) => { x.enabled = v; widgets.keep(); }, 'Show it'), b] });
  }), ...(all.length ? [] : [el('<p class="empty"><b>No widgets yet</b>A clock, how busy the PC is, what is playing, your apps as a grid. They sit on the desktop, under your windows.</p>')]), plus);
  return [
    ['', [hero]], ['Your widgets', [list]],
    ['On the desktop', [
      flip({ get: () => !root.locked, set: (v) => { root.locked = !v; widgets.keep(); }, std: false }, 'Move them around', 'Drag them anywhere, and drag a corner to resize. Switch it off again when they are right.', { words: 'unlock lock widgets drag' }), range(of(root, 'snap', 0, widgets.keep), 'Line up on a grid', '', [0, 80, 4], off(px)),
      go('Look at the desktop', '', 'Show it', () => send('window', { op: 'min' }), { ic: 'eye' }),
    ]],
    ['Keep or share', [own('All of them as a code', 'One line of text with every widget and its look.', () => [button('Copy', () => { send('copyText', { text: widgets.code() }); toast('Copied', 'good'); }, { ic: 'copy' }), button('Paste one', async () => { const v = await question({ title: 'Paste a code', fields: [{ key: 'c', label: 'Code', type: 'area', hint: 'SVW1:…' }], ok: 'Add them' }); if (!v) return; const l = widgets.read(v.c); if (!l) return toast('That is not a widget code', 'bad'); for (const { id: _, ...x } of l) widgets.add(x.kind, x); toast(`${fmt.plural(l.length, 'widget')} added`, 'good'); }, { quiet: true })])]],
  ];
}
// Everything on the bars as loose icons, in rows from the top left, ready to be dragged.
async function loose(again) {
  const on = new Set(widgets.all().filter((w) => w.kind === 'icon').map((w) => w.apps?.[0]?.target || w.apps?.[0]?.gameId || w.apps?.[0]?.kind)), a = topBar().filter((x) => !on.has(x.target || x.gameId || x.kind)); if (!a.length) return toast('All of them are on the desktop already'); if (!(await confirm(`Put ${fmt.plural(a.length, 'icon')} on the desktop?`, 'They appear in rows at the top left. Drag them where you want, then switch \u201cMove them around\u201d off again.', 'Put them there', false))) return;
  const down = Math.max(1, Math.floor((screen.availHeight - 80) / 120)); a.forEach((x, i) => widgets.root().items.push({ id: Date.now().toString(36) + i, kind: 'icon', enabled: true, visibility: 'desktop', style: 'none', scale: 1, opacity: 1, apps: [x], radius: 16, iconSize: 56, showName: true, hover: 'glow', fx: 'burst', x: 40 + Math.floor(i / down) * 110, y: 40 + (i % down) * 120 })); widgets.root().locked = false; widgets.told(); sound.play('pick'); toast('Drag them where you want them'); again();
}
async function create(k) {
  let more = {};
  if (k === 'rainmeter') return addSkin(); if (k === 'scene') return newScene();
  if (k === 'text') { const v = await question({ title: 'Your own text', text: 'Words in brackets are filled in: {time} {date} {day} {cpu} {ram} {song} {artist} {down} {up} {uptime} {battery}. A \\n starts a new line.', fields: [{ key: 't', label: 'Text', value: 'Good evening\\n{day}, {time}' }], ok: 'Add it' }); if (!v) return; more.template = v.t; }
  if (k === 'note') { const v = await question({ title: 'Note', fields: [{ key: 't', label: 'Text', type: 'area', hint: 'Ranked tonight' }], ok: 'Add it' }); if (!v) return; more.text = v.t; }
  if (k === 'countdown') { const v = await question({ title: 'Countdown', fields: [{ key: 'label', label: 'To what?', hint: 'Summer trip', need: true }, { key: 'date', label: 'When?', type: 'date', need: true, value: fmt.iso(Date.now() + 30 * 864e5) }], two: true, ok: 'Add it' }); if (!v) return; more = v; }
  if (k === 'picture') { const f = await ask('pickFile', { kind: 'image' }, { reply: 'filePicked', wait: 0 }); if (!f.url) return; more.image = f.url; }
  if (k === 'icon') return adding($('.gmain .btn'), (x) => { widgets.root().locked = false; wid = widgets.add('icon', { apps: [x] }).id; toast('Drag it where you want it, then switch moving off again'); redraw(); });
  const w = widgets.add(k, more); sound.play('pick'); toast(`${KINDS[k][0]} is on your desktop`, 'good'); wid = w.id; redraw();
}
async function addSkin(only) {
  if (!skins) skins = await ask('rmList', {}, { wait: 15000 }).catch(() => ({ skins: [] }));
  const l = []; for (const s of skins.skins || []) for (const f of s.files) if (!only || s.config.split('\\')[0].toLowerCase() === String(only).toLowerCase()) l.push({ name: s.config + (s.files.length > 1 ? `, ${f.replace(/\.ini$/i, '')}` : ''), sub: s.own ? 'In skyvaint utility' : 'From Rainmeter', value: { path: `${s.dir}\\${f}`, name: s.config } });
  const extra = [{ name: 'Bring in a .rmskin file', sub: 'No Rainmeter needed', value: 'import' }, { name: 'A skin file (.ini)', sub: 'Anywhere on this PC', value: 'ini' }], s = await from('Rainmeter skin', only ? l : [...extra, ...l]); if (!s) return;
  if (s === 'import') { const f = await ask('pickFile', { kind: 'rmskin' }, { reply: 'filePicked', wait: 0 }); if (f.path) { skins = null; send('rmImport', { path: f.path }); } return; }
  let use = s; if (s === 'ini') { const f = await ask('pickFile', { kind: 'rmini' }, { reply: 'filePicked', wait: 0 }); if (!f.path) return; use = { path: f.path, name: f.name.replace(/\.ini$/i, '') }; }
  wid = widgets.add('rainmeter', { skin: use.path, skinName: use.name }).id; send('rmVars', { path: use.path }); redraw();
}

function editor(w, again) {
  const K = (k, std) => of(w, k, std, widgets.keep), name = widgets.name(w), tint = store.cfg.theme.accent || '#28c8ff', head = el(`<div class="crumb"><button>${icon('back')} All widgets</button><b>${esc(name)}</b></div>`); $('button', head).onclick = () => { wid = ''; sound.play('back'); again(); };
  const looks = el('<div class="words tints"></div>'); for (const [k, [n]] of Object.entries(LOOKS)) { const b = el(`<button><b>${esc(n)}</b></button>`); b.onclick = () => { widgets.dress(w, k); sound.play('pick'); again(); }; looks.append(b); }
  const font = (k, title, text) => pick(K(k, ''), title, text, [['', k === 'font' ? 'Segoe UI Variable' : 'Like the text'], ...FONTS.map((f) => [f, f]), ...(w[k] && !FONTS.includes(w[k]) ? [[w[k], w[k]]] : [])], { many: 1 }), st = w.style || 'studio';
  return [
    ['', [head]], ...shows(w, K, again),
    ['Look', [
      looks, pick(K('style', 'studio'), 'Behind it', '', [['none', 'Nothing'], ['studio', 'Flat, with a fine edge'], ['glass', 'Dark glass'], ['custom', 'One colour'], ['gradient', 'Two colours'], ['accent', 'My colour'], ['image', 'A picture']], { re: true }),
      ...(['custom', 'gradient', 'glass', 'studio'].includes(st) ? [colour(K('bgColor', st === 'custom' || st === 'gradient' ? '#1c1b1f' : '#111012'), st === 'gradient' ? 'First colour behind it' : 'Colour behind it')] : []), ...(st === 'gradient' ? [colour(K('bgColor2', '#0c0b0d'), 'Second colour behind it'), range(K('bgAngle', 90), 'Direction', '', [0, 360, 5], deg)] : []), ...(st === 'image' ? [file(K('bgImage', ''), 'Picture behind it', '', 'image')] : []),
      ...(st !== 'none' ? [range(K('bgAlpha', -1), 'How solid', '', [-1, 1, 0.05], (v) => (v < 0 ? 'Automatic' : pct(v)))] : []), range(K('radius', 4), 'Round corners', '', [0, 120, 1], off(px)), range(K('border', 0), 'Border', '', [0, 12, 0.5], off(px)), colour(K('borderColor', tint), 'Colour of the border'), range(K('opacity', 1), 'How visible', 'The whole widget.', [0.1, 1, 0.05], pct),
    ]],
    ['Text', [
      font('font', 'Font', ''), font('numFont', 'Font of the numbers', ''), font('labelFont', 'Font of the small names', ''), pick(K('labelStyle', st === 'studio' ? 'tag' : 'plain'), 'Small names are written', '', [['plain', 'Normally'], ['caps', 'In spaced capitals'], ['tag', 'In brackets']]),
      pick(K('weight', ''), 'Thickness', '', [['', 'Automatic'], ['thin', 'Thin'], ['light', 'Light'], ['regular', 'Regular'], ['semibold', 'Semibold'], ['bold', 'Bold'], ['black', 'Black']]), pick(K('textCase', ''), 'Letters', '', [['', 'As written'], ['upper', 'CAPITALS'], ['lower', 'small'], ['title', 'First Letters']]), range(K('textSize', 1), 'Size of the text', '', [0.5, 2.5, 0.05], pct), pick(K('align', 'left'), 'To the', '', [['left', 'Left'], ['center', 'Middle'], ['right', 'Right']]),
      colour(K('textColor', '#f4f1ee'), 'Colour of the text'), colour(K('subColor', '#a8a19c'), 'Colour of the small text'), colour(K('accentColor', tint), 'Colour of graphs and marks'), flip(K('textShadow', st === 'none'), 'Shadow under the text', 'Keeps it readable over a bright wallpaper.'),
    ]],
    ['Details', [pick(K('marker', st === 'studio' ? 'tick' : 'none'), 'A small mark', '', [['none', 'None'], ['tick', 'On the top edge'], ['line', 'Along the top'], ['side', 'Down the left'], ['corners', 'At the corners']]), colour(K('markerColor', tint), 'Colour of the mark'), pick(K('texture', 'none'), 'Texture', '', [['none', 'None'], ['grain', 'Film grain'], ['lines', 'Lines'], ['dots', 'Dots'], ['grid', 'Grid']]), range(K('textureStrength', 1), 'How strong the texture is', '', [0.2, 3, 0.1], pct)]],
    ['Depth', [
      range(K('tiltY', 0), 'Turned left or right', '', [-60, 60, 1], off(deg)), range(K('tiltX', 0), 'Turned up or down', '', [-60, 60, 1], off(deg)), range(K('hoverTilt', 0), 'Leans to the mouse', '', [0, 30, 1], off(deg)), flip(K('glare', false), 'A light that follows the mouse'), range(K('rotate', 0), 'Rotated', '', [-180, 180, 1], off(deg)), range(K('depth', 0), 'Solid side', '', [0, 40, 1], off(px)), range(K('depthAngle', 60), 'Direction of the side', '', [0, 360, 5], deg), colour(K('depthColor', '#141010'), 'Colour of the side'),
      flip(K('bevel', false), 'Raised edge'), range(K('shadow', 0), 'Shadow', '', [0, 60, 1], off(px)), colour(K('shadowColor', '#000000'), 'Colour of the shadow'), range(K('shadowX', 0), 'Shadow to the side', '', [-40, 40, 1], px), range(K('shadowY', 6), 'Shadow downwards', '', [-40, 40, 1], px), range(K('reflect', 0), 'Reflection', '', [0, 1, 0.05], off(pct)),
    ]],
    ['Size and place', [
      range(K('scale', 1), 'Size of the widget', 'Or switch moving on and drag a corner.', [0.3, 4, 0.05], pct), pick(K('visibility', 'desktop'), 'Shows', '', [['desktop', 'On the desktop'], ['always', 'Always'], ['notfull', 'Except over games']]), flip(K('clickThrough', false), 'Clicks go through it', 'The mouse reaches what is underneath.'),
      go('It is off the screen', '', 'Bring it back', () => { delete w.x; delete w.y; widgets.keep(); }), go('Give every widget this look', '', 'Do it', () => { widgets.same(w); toast('They all look like this one now', 'good'); }), go('Remove it', '', 'Remove', () => { widgets.drop(w); wid = ''; again(); }, { danger: true }),
    ]],
  ];
}
// What a widget shows, by its kind.
function shows(w, K, again) {
  const when = { time: ['Time', 'Empty writes it like the rest of skyvaint utility. HH:mm, h:mm tt, HH:mm:ss'], date: ['Date', 'dddd is Monday, d is 7, MMMM is December, yyyy is 2026'] }, layout = (l) => pick(K('layout', ''), 'Layout', '', l, { many: 3 });
  switch (w.kind) {
    case 'clock': return [['What it shows', [layout([['', 'Digits'], ['stacked', 'Hours over minutes'], ['minimal', 'Only the time'], ['analog', 'With hands']]), flip(K('clock24', true), '24 hours'), flip(K('seconds', false), 'Seconds'), flip(K('showDate', true), 'The date'), words(K('dateFormat', ''), 'How the date is written', when.date[1], 'dddd, d MMMM'), words(K('timeFormat', ''), 'How the time is written', when.time[1], 'Automatic')]]];
    case 'music': return [['What it shows', [layout([['', 'Cover, song and buttons'], ['compact', 'One line'], ['cover', 'A big cover']])]]];
    case 'perf': { const parts = (w.parts ||= ['cpu', 'ram', 'drives']), part = (k, n, say) => flip({ get: () => parts.includes(k), set: (v) => { w.parts = ['cpu', 'ram', 'gpu', 'net', 'drives', 'uptime'].filter((x) => (x === k ? v : parts.includes(x))); widgets.keep(); again(); } }, n, say); return [['What it shows', [layout([['', 'Graphs'], ['bars', 'Bars'], ['rings', 'Rings'], ['text', 'Text']]), part('cpu', 'Processor', 'The same number as the Task Manager.'), part('ram', 'Memory of the PC'), part('gpu', 'Graphics card', 'The busiest one.'), part('net', 'Network', 'What comes in and goes out, on the connection in use.'), part('drives', 'Drives'), part('uptime', 'Time since the PC started')]]]; }
    case 'calendar': return [['What it shows', [pick(K('weekStart', 'mon'), 'The week starts on', '', [['mon', 'Monday'], ['sun', 'Sunday']])]]];
    case 'text': return [['What it shows', [words(K('template', ''), 'Text', '{time} {date} {day} {month} {cpu} {ram} {song} {artist} {down} {up} {uptime} {battery} {user}, and \\n for a new line', 'Good evening\\n{time}'), words(K('dateFormat', ''), 'How {date} is written', when.date[1], 'd MMMM yyyy'), flip(K('clock24', true), '24 hours')]]];
    case 'picture': return [['What it shows', [file(K('image', ''), 'Picture', '', 'image'), pick(K('fit', 'cover'), 'It', '', [['cover', 'Fills the frame'], ['contain', 'Shows all of itself']])]]];
    case 'date': return [['What it shows', [words(K('dateFormat', ''), 'How it is written', when.date[1], 'dddd d')]]];
    case 'note': return [['What it shows', [words(K('text', ''), 'Text', '', 'Your note'), words(K('label', ''), 'Small line above', '', 'Note')]]];
    case 'countdown': return [['What it shows', [words(K('label', ''), 'To what', '', 'Summer trip'), words(K('date', ''), 'Date', 'Year, month and day: 2026-12-25', '2026-12-25')]]];
    case 'icon': case 'apps': { const l = shows2(w, K, again); l.push(['When you click', [pick(K('fx', 'none'), 'Effect', '', FX, { re: true, words: 'gif burst galaxy saturn' }), ...(w.fx === 'gif' ? [file(K('fxGif', ''), 'The GIF', 'Played once, over the icon.', 'image')] : []), ...(w.fx && w.fx !== 'none' ? [range(K('fxSize', 1), 'Size of the effect', '', [0.4, 3, 0.1], pct), go('See it', '', 'Play', () => tryFx(w), { ic: 'play' })] : [])]]); return l; }
    default: return shows2(w, K, again);
  }
}
function shows2(w, K, again) {
  switch (w.kind) {
    case 'icon': { const a = (w.apps ||= [])[0]; return [['What it opens', [own(a ? a.name : 'Nothing yet', a ? a.target || 'A game of yours' : '', () => [...(a ? [button('Change it', () => one(w, a, again), { quiet: true })] : []), button(a ? 'Something else' : 'Choose', (n) => adding(n, (x) => { w.apps = [x]; widgets.keep(); again(); }))]), range(K('iconSize', 64), 'Size of the icon', '', [24, 256, 2], px), flip(K('showName', true), 'Name under it'), pick(K('hover', 'glow'), 'Under the pointer it', '', [['glow', 'Glows'], ['lift', 'Lifts'], ['grow', 'Grows'], ['tilt', 'Leans'], ['none', 'Stays']]), pick(K('appDepth', 'flat'), 'Depth of the icon', '', [['flat', 'Flat'], ['shadow', 'Shadow'], ['extrude', 'Solid'], ['reflect', 'Reflection']]), pick(K('tileShape', 'none'), 'Tile behind it', '', [['none', 'None'], ['rounded', 'Rounded'], ['circle', 'Circle'], ['square', 'Square']]), colour(K('tileColor', '#2a2626'), 'Colour of the tile')]]]; }
    case 'apps': return [['What is on it', [grid(w, again), range(K('cols', 6), 'In one line', '', [1, 16, 1], String), range(K('gridIcon', 44), 'Size of the icons', 'Each one can also have its own.', [16, 200, 2], px), range(K('gap', 0), 'Room between them', '', [0, 120, 2], px), flip(K('showName', true), 'Names under them'), colour(K('labelColor', '#f4f1ee'), 'Colour of the names'), pick(K('tileShape', 'none'), 'Tiles behind them', '', [['none', 'None'], ['rounded', 'Rounded'], ['circle', 'Circles'], ['square', 'Squares']]), colour(K('tileColor', '#2a2626'), 'Colour of the tiles'), range(K('tilePad', 8), 'Room inside a tile', '', [0, 60, 1], px), pick(K('appHover', 'grow'), 'Under the pointer they', '', [['grow', 'Grow'], ['lift', 'Lift'], ['glow', 'Glow'], ['tilt', 'Lean'], ['none', 'Stay']]), pick(K('appDepth', 'flat'), 'Depth of the icons', '', [['flat', 'Flat'], ['shadow', 'Shadow'], ['extrude', 'Solid'], ['reflect', 'Reflection']])]]];
    case 'scene': return [['What it shows', [go(`${fmt.plural((w.layers || []).length, 'layer')}`, 'Text, pictures, apps, shapes and meters, with their colours, motion and clicks.', 'Open the creator', () => edit(w, again), { ic: 'wand' })]]];
    case 'rainmeter': return [skin(w, again)];
    default: return [];
  }
}
function grid(w, again) {
  const l = (w.apps ||= []), box = el('<div class="dockp"><div class="strip wrap" style="--s:46px;--g:10px;--r:18%"></div><div class="dock-acts"></div></div>'); $('.strip', box).append(...l.map((a) => { const n = el(`<button class="di" title="${esc(a.name)}">${a.icon ? `<img src="${esc(a.icon)}" alt="">` : `<span>${esc((a.name || '?')[0].toUpperCase())}</span>`}<small class="cut">${esc(a.name || '')}</small></button>`); n.onclick = () => one(w, a, again); return n; }));
  $('.dock-acts', box).append(button('Add', (n) => adding(n, (x) => { l.push(x); widgets.keep(); again(); }), { ic: 'plus' }), button('Everything on my main bar', () => { for (const x of bars.items(bars.main())) if (x.kind !== 'home' && !l.some((y) => y.target === x.target && y.gameId === x.gameId)) l.push({ ...x }); widgets.keep(); again(); }, { quiet: true })); return box;
}
async function one(w, a, again) {
  const l = w.apps, i = l.indexOf(a), v = await question({ title: a.name || 'App', two: true, ok: 'Save', fields: [{ key: 'name', label: 'Name', value: a.name || '' }, { key: 'size', label: 'Size', type: 'number', value: Math.round((a.size || 1) * 100), unit: '%' }, { key: 'target', label: 'Opens', value: a.target || '', hint: a.kind === 'game' ? 'A game of yours' : 'A program, a folder or an address', full: true, pick: async () => (await ask('pickFile', { kind: 'exe' }, { reply: 'filePicked', wait: 0 })).path }, { key: 'args', label: 'With', value: a.args || '', hint: 'Only for programs' }, { key: 'icon', label: 'Picture', value: a.icon || '', hint: 'Automatic', pick: async () => (await ask('pickFile', { kind: 'image' }, { reply: 'filePicked', wait: 0 })).url }, { key: 'tile', label: 'Colour of its tile', value: a.tile || '', hint: 'Like the rest' }, { key: 'labelColor', label: 'Colour of its name', value: a.labelColor || '', hint: 'Like the rest' }, { key: 'place', label: 'Place in the row', type: 'number', value: i + 1 }, { key: 'sound', label: 'Sound when clicked', value: a.sound || '', hint: 'None', pick: async () => (await ask('pickFile', { kind: 'audio' }, { reply: 'filePicked', wait: 0 })).url }], also: { label: 'Take it off', danger: true } });
  if (!v) return; if (v.also) l.splice(i, 1); else { for (const k of ['name', 'target', 'args', 'icon', 'tile', 'labelColor', 'sound']) if (v[k]) a[k] = v[k]; else delete a[k]; if (v.size && v.size !== 100) a.size = Math.min(4, Math.max(0.3, v.size / 100)); else delete a.size; l.splice(i, 1); l.splice(Math.max(0, Math.min(l.length, (v.place || 1) - 1)), 0, a); } widgets.keep(); again();
}
// A Rainmeter skin has settings of its own, written by whoever made it.
function skin(w, again) {
  const m = skinVars[w.skin]; if (!m) send('rmVars', { path: w.skin }); const mine = (w.rmVars ||= {}), meta = m?.meta || {}, isColour = (v) => /^\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*\d{1,3})?\s*$/.test(v) || /^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(String(v).trim());
  const hex = (v) => { v = String(v).trim(); return v.includes(',') ? '#' + v.split(',').slice(0, 3).map((n) => Math.max(0, Math.min(255, +n || 0)).toString(16).padStart(2, '0')).join('') : '#' + v.slice(0, 6).toLowerCase(); }, unhex = (h, was) => { was = String(was).trim(); const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); if (was.includes(',')) { const p = was.split(','); return c.join(',') + (p.length > 3 ? ',' + p[3].trim() : ''); } return h.slice(1).toUpperCase() + (was.length === 8 ? was.slice(6) : ''); };
  return ['The skin', [
    own(w.skinName || 'Skin', [meta.Author && `By ${meta.Author}`, meta.Version && `version ${meta.Version}`].filter(Boolean).join(', ') || w.skin, () => [button('Edit its file', () => send('rmEdit', { path: w.skin }), { quiet: true }), button('Its folder', () => send('rmFolder', { path: w.skin }), { quiet: true }), button('Read it again', () => { delete skinVars[w.skin]; w.rev = (w.rev || 0) + 1; widgets.keep(); again(); })]),
    ...(m?.unsupported?.length ? [el(`<p class="note">Parts skyvaint utility does not run, so they stay empty: ${esc(m.unsupported.join(', '))}.</p>`)] : []), ...(m?.error ? [el(`<p class="note bad">${esc(m.error)}</p>`)] : []),
    ...(m?.vars || []).map((v) => { const now = () => mine[v.name] ?? v.value, put = (x) => { if (x === v.value) delete mine[v.name]; else mine[v.name] = x; widgets.keep(); }; return isColour(v.value) ? colour({ get: () => hex(now()), set: (h) => put(unhex(h, now())), std: hex(v.value) }, v.name) : words({ get: () => String(now()), set: put, std: v.value }, v.name, '', v.value); }),
  ]];
}
