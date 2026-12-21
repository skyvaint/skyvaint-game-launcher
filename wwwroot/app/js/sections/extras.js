// Extras: what keeps skyvaint working (going back to another version, repairs, backups), and the things around the
// games: clips, the desktop wallpaper, the lights, what friends see on Discord, and tools. The sky, the bars and the
// widgets have their one home in Settings; this place links there and repeats nothing.
// Layout: the views as a calm list on the left (icon, name, one line), the chosen one on the right with a short header,
// its main action, a menu for the rest, then its settings in groups.
import { app } from '../main.js';
import { send, ask, on } from '../host.js';
import { store, save, changed } from '../store.js';
import { frame, foot } from '../frame.js';
import { sound } from '../sound.js';
import { library } from '../library.js';
import { $, $$, el, esc, fmt, icon, menu, question, confirm, sheet, toast, row, button, iconButton, debounce, choice } from '../ui.js';
import { cap } from '../input.js';
import { order, NAMES } from '../menu.js';
import { LINKS, PEOPLE } from '../links.js';
import { of, flip, pick, range, colour, words, go, own, file, sections } from '../settings-parts.js';

let f = null, root = null, offs = [];
// What the shell last said, kept while skyvaint runs so going back and forth does not ask again.
let rel = null, fix = null, clipList = null, medal = false, leds = null, discordState = '', rm = null, setup = null, screens = [], filter = 'all', busy = '';
// How the next drawing behaves: still (a redraw after news from the shell), and where the focus goes.
let still = false, navFocus = false, first = true, lastView = '', more = null;
const VIEWS = [['fix', 'Fix'], ['clips', 'Clips'], ['desktop', 'Desktop'], ['lights', 'Lights'], ['discord', 'Discord'], ['tools', 'Tools'], ['guide', 'Guide'], ['credits', 'Credits']];
const INFO = {
  fix: ['shield', 'Fix application', 'Versions, repairs and backups'],
  clips: ['film', 'Clips', 'Your recordings, newest first'],
  desktop: ['image', 'Desktop', 'A live wallpaper behind your icons'],
  lights: ['bulb', 'Lights', 'Keyboard, mouse and case colours'],
  discord: ['chat', 'Discord', 'What friends see while you play'],
  tools: ['widget', 'Tools', 'Skins, programs, the classic launcher'],
  guide: ['info', 'Guide', 'The tour, every place, every key'],
  credits: ['heart', 'Credits', 'Who makes this'],
};

on('releases', (m) => { rel = m; busy = ''; redraw('fix'); });
on('fixState', (m) => { fix = m; if (m.error) { toast(m.error, 'bad'); busy = ''; } paintFix(); });
on('clips', (m) => { clipList = m.clips || []; medal = !!m.medal; redraw('clips'); });
on('clipDeleted', (m) => { clipList = (clipList || []).filter((c) => c.id !== m.id); redraw('clips'); });
on('clipFailed', (m) => toast(m.error || 'That clip could not be removed', 'bad'));
on('ledStatus', (m) => { leds = m; redraw('lights'); });
on('discordStatus', (m) => { discordState = m.status || ''; const s = $('.xs-dstate', root || document); if (s) s.textContent = discordWords(); });
on('rmList', (m) => { rm = m; redraw('tools'); });
on('setupCheck', (m) => { setup = m.items || []; redraw('tools'); });
on('screens', (m) => { screens = m.screens || []; redraw('desktop'); });

// Draw the view again in place: same scroll, same focus, no entrance.
const redraw = (v) => {
  if (!f || f.view !== v || $('.veil')) return; const s = $('.xs', root), y = s?.scrollTop || 0, at = document.activeElement, key = at?.dataset?.k || at?.closest?.('.row')?.dataset?.t || '';
  still = true; f.show(v); const n = $('.xs', root); if (n) n.scrollTop = y;
  if (key) ($(`[data-k="${CSS.escape(key)}"]`, root) || $(`.row[data-t="${CSS.escape(key)}"] button, .row[data-t="${CSS.escape(key)}"] input, .row[data-t="${CSS.escape(key)}"] select`, root))?.focus({ preventScroll: true });
};

const part = {
  get frame() { return f; },
  open(place, { view, ...args } = {}) {
    root = place; first = true; lastView = ''; f = frame(root, { title: 'Extras', views: VIEWS, home: () => app.home(), onView: paint });
    f.show(VIEWS.some((v) => v[0] === view) ? view : store.own.extras.view || 'fix', args);
  },
  close() { offs.forEach((o) => o()); offs = []; f = null; root = null; more = null; },
  goto(view, args) { f.show(view || f.view, args); },
  wake() { if (f?.view === 'fix') send('releases', { op: 'list' }); },
  action(a) {
    if (!f) return false;
    if (a === 'menu' && more) { more(); return true; }
    return false;
  },
  hints: () => [['move', 'Choose'], ['ok', 'Do it'], more ? ['menu', 'More'] : null, ['back', 'Menu']],
  side: () => [['prev', ''], ['next', 'Views']],
};
export default part;

function paint(view, body, _f, args = {}) {
  store.own.extras.view = view; save(); root.dataset.view = view; more = null;
  const i = VIEWS.findIndex((v) => v[0] === view), j = VIEWS.findIndex((v) => v[0] === lastView);
  body.classList.toggle('xs-still', still); body.style.setProperty('--dx', lastView && lastView !== view && !still ? (i > j ? 1 : -1) : 0);
  const nav = el(`<nav class="xs-nav ${first ? 'first' : ''}" role="tablist" aria-label="Extras"></nav>`);
  for (const [id] of VIEWS) {
    const [ic, name, sub] = INFO[id], b = el(`<button class="xs-v ${id === view ? 'on' : ''}" role="tab" aria-selected="${id === view}" data-k="v-${id}" style="--i:${VIEWS.findIndex((v) => v[0] === id)}">${icon(ic)}<span><b>${esc(name)}</b><small>${esc(sub)}</small></span></button>`);
    b.onclick = () => { if (f.view === id) return; sound.play('toggle'); navFocus = true; f.show(id); }; nav.append(b);
  }
  const box = el('<div class="scroll xs"></div>'), inner = el('<div class="xs-in"></div>'); box.append(inner); body.append(nav, box);
  const again = () => redraw(view);
  ({ fix: fixView, clips: clipsView, desktop: desktopView, lights: lightsView, discord: discordView, tools: toolsView, guide: guideView, credits: creditsView })[view](inner, again, args);
  if (!still) [...inner.children].forEach((c, k) => { c.classList.add('xs-arrive'); c.style.setProperty('--i', Math.min(k, 12)); });
  if (navFocus) { $(`.xs-v[data-k="v-${view}"]`, nav)?.focus({ preventScroll: true }); navFocus = false; }
  still = false; first = false; lastView = view; foot();
}

// The top of a view: what it is, one line of how it stands, its main action, and a menu for the rest.
function header(box, view, { state = '', big = '', main = null, items = [] } = {}) {
  const [, name, sub] = INFO[view], h = el(`<header class="xs-head"><div class="xs-hl">${big ? `<b class="xs-big num">${esc(big)}</b>` : ''}<div><h2>${esc(name)}</h2><p class="xs-state">${state}</p></div></div><div class="xs-acts"></div></header>`), acts = $('.xs-acts', h);
  if (!state) $('.xs-state', h).textContent = sub;
  if (main) { main.dataset.k = 'main'; acts.append(main); }
  const list = items.filter(Boolean);
  if (list.length) { const b = iconButton('dots', 'More', () => menu(b, list, { side: 'left' })); b.dataset.k = 'more'; acts.append(b); more = () => menu(b, list, { side: 'left' }); }
  box.append(h); return h;
}
const onOff = (on, set, what) => button(on ? 'Turn off' : 'Turn on', () => { set(!on); sound.play(on ? 'back' : 'star'); }, { main: !on, quiet: on, ic: 'power', tip: on ? `Turn ${what} off` : `Turn ${what} on` });

// ---------------------------------------------------------------- Fix
// The published versions, the ones kept on this PC, and the repairs. Works the same from the tray and with --fix when
// this page does not start at all.
function fixView(box, again) {
  const cur = rel?.current || store.version || '';
  header(box, 'fix', { big: cur, state: rel ? `The version you are using.${rel.error ? ` ${esc(rel.error)}` : ''}` : 'Looking at the published versions…', main: button('Look for versions', () => { rel = null; send('releases', { op: 'list' }); again(); }, { quiet: true, ic: 'reload' }) });
  box.append(el('<div class="xs-progress" hidden></div>'));
  if (!rel) { box.append(el('<p class="empty">Asking GitHub which versions there are…</p>')); send('releases', { op: 'list' }); return; }
  const kept = new Map((rel.kept || []).map((k) => [k.tag, k]));
  const items = (rel.items || []).map((r) => {
    const v = r.tag.replace(/^v/i, ''), here = v === cur, newer = cmp(v, cur) > 0, k = kept.get(r.tag);
    const text = [r.date ? fmt.day(r.date.slice(0, 10)) : '', r.size ? fmt.size(r.size) : '', k ? 'kept on this PC' : '', (r.notes || '').split('\n').find((l) => l.trim()) || ''].filter(Boolean).join(', ');
    const b = here ? el('<span class="dim">In use</span>') : button(newer ? `Update to ${v}` : `Go back to ${v}`, () => change(r, v, newer, !!k), { main: newer, quiet: !newer });
    const r2 = row({ title: `${v}${r.name && r.name !== r.tag ? ` · ${r.name}` : ''}`, text, control: [r.notes ? iconButton('info', 'What changed', () => notes(r, v)) : null, b].filter(Boolean), cls: here ? 'xs-here' : '' });
    if (busy === r.tag) r2.classList.add('xs-busy'); return r2;
  });
  sections([
    ['Versions', items.length ? items : [el('<p class="note">No published versions were found on GitHub.</p>')], 'The version you leave stays on this PC until the new one has started properly three times. Your settings stay as they are.'],
    ['Repair', [
      go('Repair skyvaint', 'Checks the program files and puts back any that are missing or damaged. Your data is not touched.', 'Repair', () => fixOp('repair', 'Repairing')),
      go('Clear the caches', 'Pictures, thumbnails and the page engine\'s cache. They come back by themselves. Sign-ins stay.', 'Clear', () => fixOp('cache', 'Clearing the caches')),
      flip({ get: () => !!rel.safe, set: (on) => { rel.safe = on; send('fix', { op: 'safe', on }); toast(on ? 'Safe graphics from the next start' : 'Normal graphics from the next start'); }, std: false }, 'Safe graphics', 'Draws without the graphics card\'s help. For a black or flickering window. From the next start.'),
      go('Open the log', 'What skyvaint wrote down while it ran, for when something went wrong.', 'Open', () => send('fix', { op: 'log' }), { ic: 'file' }),
    ], 'If skyvaint does not start at all: the same versions and repairs are in the tray menu, and start Skyvaint.exe with --fix.'],
    ['Backups', [go('Put a backup back', rel.backups?.length ? `${fmt.plural(rel.backups.length, 'backup')}, the newest ${fmt.ago(rel.backups[0].at)}. You see what is in one before anything changes.` : 'No backups yet. One is made each time skyvaint closes.', 'Choose', backups)]],
  ], box, again);
  paintFix();
}
const cmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
function notes(r, v) { const b = el(`<div class="xs-notes">${esc(r.notes || '').replace(/\n/g, '<br>')}</div>`); sheet(`What changed in ${v}`, b, { wide: false, acts: [{ label: 'Close', main: true }] }); }
async function change(r, v, newer, kept) {
  const text = newer ? `skyvaint ${v} is ${kept ? 'already on this PC' : `downloaded from GitHub${r.size ? ` (${fmt.size(r.size)})` : ''}`}, checked, and started with your settings. The version you use now stays on this PC.`
    : `skyvaint ${v} is ${kept ? 'already on this PC' : `downloaded from GitHub${r.size ? ` (${fmt.size(r.size)})` : ''}`}, checked, and started with your settings. ${cmp(v, '4.0.0') < 0 ? 'Versions before 4 keep their settings in AppData: they start on the copy that was left there, as it was before skyvaint 4. ' : ''}The version you use now stays on this PC, so you can come back.`;
  if (!(await confirm(newer ? `Update to ${v}?` : `Go back to ${v}?`, text, newer ? `Update to ${v}` : `Go back to ${v}`, false))) return;
  busy = r.tag; fix = { stage: 'start', text: 'Starting' }; send('releases', { op: 'install', tag: r.tag }); paintFix();
}
function paintFix() {
  const p = root && $('.xs-progress', root); if (!p) return; const s = fix && fix.stage && fix.stage !== 'done' && fix.stage !== 'idle' && !fix.error;
  p.hidden = !s; if (!s) return; const pct = fix.total ? Math.round((fix.done / fix.total) * 100) : null;
  p.replaceChildren(el(`<div class="xs-bar"><i style="scale:${(pct ?? 0) / 100} 1"></i></div>`), el(`<span>${esc(fix.text || '')}${pct !== null ? ` <b class="num">${pct}%</b>` : ''}</span>`), button('Stop', () => { send('releases', { op: 'cancel' }); busy = ''; }, { quiet: true }));
}
function fixOp(op, say) { toast(say); send('fix', { op }); }
async function backups() {
  const l = rel?.backups || []; if (!l.length) return toast('No backups yet. One is made each time skyvaint closes.');
  const box = el('<div class="list"></div>');
  for (const b of l) box.append(row({ title: `${fmt.day(b.at)}, ${fmt.time(b.at, store.cfg.behavior.clock24 !== false)}`, text: [fmt.plural(b.games || 0, 'game'), b.accounts ? fmt.plural(b.accounts, 'Roblox account') : '', b.bars ? fmt.plural(b.bars, 'bar') : '', b.why || ''].filter(Boolean).join(', '),
    control: button('Put this one back', async () => { s.close(); if (await confirm('Put this backup back?', `Your settings go back to ${fmt.ago(b.at)}: ${fmt.plural(b.games || 0, 'game')}${b.accounts ? `, ${fmt.plural(b.accounts, 'Roblox account')}` : ''}. What you have now is kept as a backup first, so this can be undone.`, 'Put it back', false)) send('fix', { op: 'restore', file: b.file }); }, { quiet: true }) }));
  const s = sheet('Backups', box, { text: 'Each one holds your settings and playtime as they were then. Sign-ins are not part of them.', acts: [{ label: 'Close', quiet: true }] });
}

// ---------------------------------------------------------------- Clips
const KEYS = { gamebar: 'Win+Alt+G', gamebarRec: 'Win+Alt+R', nvidia: 'Alt+F10', amd: 'Ctrl+Shift+S', medal: 'F8', obs: 'Ctrl+Alt+R' };
const RECORDERS = [['gamebar', 'Xbox Game Bar (last 30 seconds)'], ['gamebarRec', 'Xbox Game Bar (start or stop recording)'], ['nvidia', 'NVIDIA'], ['amd', 'AMD'], ['medal', 'Medal'], ['obs', 'OBS (replay buffer)'], ['custom', 'My own keys']];
const C = () => (store.cfg.clips ||= { favorites: [], categories: [], tagged: {}, folders: [] });
const recorder = () => { const c = C(), rec = c.recorder || (medal ? 'medal' : 'gamebar'); return { rec, keys: rec === 'custom' ? c.recordKeys || '' : KEYS[rec], name: (RECORDERS.find((x) => x[0] === rec) || ['', 'My own keys'])[1] }; };
function clipsView(box, again) {
  const c = C(), { keys, name } = recorder(), fav = new Set(c.favorites || []);
  const look = () => { clipList = null; send('clipsScan', { fresh: true }); again(); };
  header(box, 'clips', {
    state: clipList ? `${fmt.plural(clipList.length, 'clip')}${fav.size ? `, ${fav.size} marked` : ''}. Recorder: ${esc(name)}${keys ? `, ${esc(keys)}` : ''}.` : 'Looking for clips…',
    main: button('Save a clip now', () => { if (!keys) { toast('Choose the keys first, under Recorder and folders.'); return recorderSheet(again); } send('recordClip', { keys }); toast(`Pressed ${keys}`); }, { main: true, ic: 'film', tip: keys ? `Presses ${keys}` : '' }),
    items: [{ icon: 'gear', label: 'Recorder and folders', sub: 'What records, and where to look', run: () => recorderSheet(again) }, { icon: 'reload', label: 'Look again', run: look }],
  });
  if (!clipList) { box.append(el('<p class="empty">Looking for clips…</p>')); send('clipsScan', {}); return; }
  const bar = el('<div class="xs-tools"></div>'); bar.append(choice(filter, [['all', 'All'], ['fav', 'Marked']], (v) => { filter = v; again(); }, 'Which clips'), button('Recorder and folders', () => recorderSheet(again), { quiet: true, ic: 'gear' })); box.append(bar);
  const l = [...clipList].sort((a, b) => b.time - a.time).filter((x) => filter !== 'fav' || fav.has(x.id));
  if (!l.length) { const e = el(`<p class="empty"><b>${filter === 'fav' ? 'Nothing marked yet' : 'No clips found'}</b>${filter === 'fav' ? 'Mark a clip with its star to keep it here.' : 'skyvaint looks in the folders you choose, and in Medal when it is installed.'}</p>`); if (filter !== 'fav') e.append(button('Choose folders', () => recorderSheet(again), { quiet: true, ic: 'folder' })); box.append(e); return; }
  const list = el('<div class="list xs-clips"></div>');
  for (const x of l) {
    const lead = x.thumb ? `<img class="xs-thumb" src="${esc(x.thumb)}" alt="" loading="lazy">` : `<span class="xs-thumb none">${icon('film')}</span>`;
    const r = row({ title: x.name || x.title || 'Clip', lead, text: [x.game, x.duration ? fmt.clock(x.duration).replace(/^0:/, '') : '', fmt.size(x.size), fmt.ago(x.time)].filter(Boolean).join(', '),
      control: [iconButton(fav.has(x.id) ? 'starOn' : 'star', fav.has(x.id) ? 'Unmark' : 'Mark', () => { const s = new Set(C().favorites || []); const was = s.has(x.id); was ? s.delete(x.id) : s.add(x.id); C().favorites = [...s]; save(); sound.play(was ? 'back' : 'star'); again(); }, fav.has(x.id) ? 'on' : ''), iconButton('play', 'Play', () => send('clipOpen', { id: x.id }))] });
    r.dataset.t = 'clip-' + x.id; const more0 = (at) => menu(at, [{ icon: 'play', label: 'Play', run: () => send('clipOpen', { id: x.id }) }, { icon: 'folder', label: 'Show the file', run: () => send('clipReveal', { id: x.id }) }, { icon: 'copy', label: 'Copy where it is', run: () => send('clipCopyPath', { id: x.id }) }, ...(x.link ? [{ icon: 'link', label: 'Open on Medal', run: () => send('openUrl', { url: x.link }) }] : []), '-', { icon: 'trash', label: 'Move to the Recycle Bin', danger: true, run: async () => { if (await confirm('Move this clip to the Recycle Bin?', `${x.name || x.title || 'The clip'}. You can still put it back from there.`, 'Move it')) send('clipDelete', { id: x.id }); } }]);
    $('.ctl', r).append(iconButton('dots', 'More', (b) => more0(b)));
    r.oncontextmenu = (e) => { e.preventDefault(); more0({ x: e.clientX, y: e.clientY }); }; for (const b of $$('button', r)) b.oncontextmenu = r.oncontextmenu;
    list.append(r);
  }
  box.append(list);
}
// Where clips come from: the recorder whose keys "Save a clip now" presses, and the folders to look in.
function recorderSheet(again) {
  const c = C(), box = el('<div class="xs-sheet"></div>');
  const fill = () => {
    const { rec } = recorder(); box.replaceChildren();
    sections([['Recorder', [
      pick(of(c, 'recorder', rec, () => save()), 'What records your clips', 'Save a clip now presses its keys.', RECORDERS, { re: true }),
      ...(rec === 'custom' ? [words(of(c, 'recordKeys', '', () => save()), 'The keys', 'For example Ctrl+Alt+R.', 'Ctrl+Alt+R')] : []),
      flip(of(c, 'videos', c.videos !== false, () => save()), 'Play them in skyvaint', 'Off opens them in the program Windows uses for videos.'),
    ]], ['Folders', [
      ...(c.folders || []).map((p) => own(p, '', () => iconButton('x', 'Stop looking here', () => { c.folders = c.folders.filter((x) => x !== p); save(); clipList = null; fill(); }))),
      go('Add a folder', 'Videos in it and in its folders appear in Clips.', 'Add', async () => { const p = await ask('pickFile', { kind: 'folder' }, { reply: 'filePicked', wait: 0 }); if (!p.path) return; if (!(c.folders ||= []).includes(p.path)) c.folders.push(p.path); save(); clipList = null; fill(); }, { ic: 'plus' }),
    ], 'Medal\'s clips are found by themselves when Medal is installed.']], box, fill);
  };
  fill(); sheet('Recorder and folders', box, { wide: false, acts: [{ label: 'Done', main: true }], onClose: () => { if (!clipList) send('clipsScan', { fresh: true }); again(); } });
}

// ---------------------------------------------------------------- Desktop
const D = () => (store.cfg.desktop ||= { enabled: false, sameOnAll: true, all: { kind: 'vfx', vfx: 'aurora' }, screens: {} });
function desktopView(box, again) {
  const d = D(), keep = () => { save(); changed('desktop'); }; if (!screens.length) send('screens');
  const look = (o, name) => {
    const kind = o.kind || 'vfx';
    return [
      pick(of(o, 'kind', 'vfx', keep), name ? `What ${name} shows` : 'What it shows', '', [['vfx', 'Moving light'], ['image', 'A picture'], ['video', 'A video'], ['color', 'One colour'], ['none', 'Nothing']], { re: true }),
      ...(kind === 'vfx' ? [pick(of(o, 'vfx', 'aurora', keep), 'Which light', '', [['aurora', 'Aurora'], ['stars', 'Stars'], ['grid', 'Grid'], ['lines', 'Lines'], ['waves', 'Waves']]), colour(of(o, 'colorA', '', keep), 'First colour', 'Empty follows the theme.'), colour(of(o, 'colorB', '', keep), 'Second colour'), range(of(o, 'speed', 1, keep), 'Speed', '', [0.1, 3, 0.05], (v) => `${v.toFixed(2)}×`), pick(of(o, 'fps', 30, keep), 'Frames a second', 'Fewer cost less.', [[15, '15'], [20, '20'], [30, '30'], [60, '60']])] : []),
      ...(kind === 'image' || kind === 'video' ? [file(of(o, 'src', '', keep), kind === 'video' ? 'The video' : 'The picture', '', kind === 'video' ? 'video' : 'image'), pick(of(o, 'fit', 'cover', keep), 'Fit', '', [['cover', 'Fill the screen'], ['contain', 'Whole picture'], ['fill', 'Stretch']])] : []),
      ...(kind === 'color' ? [colour(of(o, 'color', '#020307', keep), 'The colour')] : []),
      ...(kind !== 'none' ? [range(of(o, 'dim', 0, keep), 'Darker', '', [0, 0.9, 0.05], (v) => `${Math.round(v * 100)}%`), range(of(o, 'blur', 0, keep), 'Blur', '', [0, 30, 1], (v) => (v ? `${v} px` : 'None'))] : []),
    ];
  };
  const windowsWall = async () => { const p = await ask('pickFile', { kind: 'image' }, { reply: 'filePicked', wait: 0 }); if (p.url) { send('setWindowsWallpaperFrom', { src: p.url }); toast('Windows uses that picture now', 'good'); } };
  header(box, 'desktop', {
    state: d.enabled ? `On${screens.length > 1 ? (d.sameOnAll ? `, the same on all ${screens.length} screens` : `, one look for each of ${screens.length} screens`) : ''}. Each screen with a wallpaper runs a small page engine, which counts in Settings, Memory.` : 'Off. Windows shows its own wallpaper.',
    main: onOff(d.enabled, (v) => { d.enabled = v; keep(); again(); }, 'the live wallpaper'),
    items: [{ icon: 'image', label: 'Set the Windows wallpaper', sub: 'A picture Windows keeps when skyvaint is closed', run: windowsWall }],
  });
  if (!d.enabled) { box.append(el('<p class="empty"><b>Your desktop, alive</b>skyvaint can draw moving light, a picture, a video or a colour behind your desktop icons, and stand still while you play.</p>')); return; }
  const per = !d.sameOnAll && screens.length > 1;
  sections([
    ['Screens', [flip(of(d, 'sameOnAll', true, keep), 'The same on every screen', screens.length > 1 ? `${screens.length} screens.` : 'One screen found.', { re: true }), flip(of(d, 'gameAuroras', true, keep), 'Stand still while a game runs', 'Leaves the graphics card to the game.')]],
    ...(per ? screens.map((s) => [s.label || s.name, look((d.screens ||= {})[s.name] ||= { ...structuredClone(d.all || {}) }, s.label || s.name)]) : [['How it looks', look(d.all ||= { kind: 'vfx', vfx: 'aurora' })]]),
  ], box, again);
}

// ---------------------------------------------------------------- Lights
const L = () => (store.cfg.leds ||= { enabled: false, mode: 'theme', followTheme: true, brightness: 1, speed: 1, whilePlaying: 'keep', host: '127.0.0.1', port: 6742, devices: {} });
const tellLights = debounce(() => send('ledApply', { leds: L(), accent: store.cfg.theme.accent, accent2: store.cfg.theme.accent2 }), 120);
function lightsView(box, again) {
  const o = L(), keep = () => { save(); tellLights(); }; if (!leds) send('ledStatus', { leds: o });
  const state = !leds ? 'Looking for OpenRGB…' : leds.connected ? `Connected to OpenRGB: ${fmt.plural((leds.devices || []).length, 'device')}.` : esc(leds.error || 'OpenRGB is not answering.');
  header(box, 'lights', {
    state: `<span class="xs-dot ${leds?.connected ? 'ok' : ''}"></span>${o.enabled ? '' : 'Off. '}${state}`,
    main: onOff(o.enabled, (v) => { o.enabled = v; keep(); again(); }, 'the lights'),
    items: [{ icon: 'bulb', label: 'Flash them', sub: 'To see which lights answer', off: !leds?.connected, run: () => send('ledFlash') }, { icon: 'reload', label: 'Look again', run: () => { leds = null; again(); } }],
  });
  if (leds && !leds.connected) box.append(el('<p class="note xs-warn">Lights go through OpenRGB, which has to be running with its SDK server on (port 6742). skyvaint does not include it: Tools lists where to get it.</p>'));
  if (!o.enabled) { box.append(el('<p class="empty"><b>Colours that follow you</b>Turn the lights on and your keyboard, mouse, case and strips take the theme\'s colours, and change while you play if you want.</p>')); return; }
  const devs = (leds?.devices || []).map((d) => flip(of(o.devices ||= {}, d.name, true, keep), d.name, `${fmt.plural(d.leds || 0, 'light')}${d.direct ? '' : ', only whole-device colours'}`));
  sections([
    ['Look', [
      pick(of(o, 'mode', 'theme', keep), 'Effect', '', [['theme', 'Like the theme'], ['static', 'Still'], ['breathe', 'Breathing'], ['wave', 'Wave'], ['rainbow', 'Rainbow'], ['off', 'Off']], { re: true }),
      flip(of(o, 'followTheme', true, keep), 'Use the theme\'s colours', '', { re: true }),
      ...(!o.followTheme ? [colour(of(o, 'color', '#28c8ff', keep), 'First colour'), colour(of(o, 'color2', '#9b7bff', keep), 'Second colour')] : []),
      range(of(o, 'brightness', 1, keep), 'Brightness', '', [0.05, 1, 0.05], (v) => `${Math.round(v * 100)}%`),
      ...(['breathe', 'wave', 'rainbow'].includes(o.mode) ? [range(of(o, 'speed', 1, keep), 'Speed', '', [0.2, 4, 0.1], (v) => `${v.toFixed(1)}×`)] : []),
    ]],
    ['While you play', [
      pick(of(o, 'whilePlaying', 'keep', keep), 'The lights', '', [['keep', 'Stay as they are'], ['dim', 'Go dim'], ['color', 'Turn one colour'], ['off', 'Go off']], { re: true }),
      ...(o.whilePlaying === 'color' ? [colour(of(o, 'playColor', '#ff6b6b', keep), 'That colour')] : []),
      flip(of(o, 'launchFlash', true, keep), 'Flash when a game starts'),
    ]],
    ...(devs.length ? [['Devices', devs]] : []),
    ['OpenRGB', [words(of(o, 'host', '127.0.0.1', keep), 'Address', 'Where OpenRGB runs. This PC unless you changed it.', '127.0.0.1'), words(of(o, 'port', 6742, keep), 'Port', '', '6742', { number: true })]],
  ], box, again);
}

// ---------------------------------------------------------------- Discord
const DC = () => (store.cfg.discord ||= { enabled: false, activityType: 0, details: '{game}', state: 'on {platform}', elapsed: true, idle: true, idleDetails: 'In the menu', idleState: '', rotateEvery: 20, profiles: [], perGame: {} });
const discordWords = () => ({ connected: 'Connected to Discord.', connecting: 'Connecting to Discord…', 'not-running': 'Discord is not running.', off: 'Off.', error: 'Discord did not answer.' })[discordState] || (discordState ? `Discord: ${discordState}.` : 'Asking Discord…');
function discordView(box, again) {
  const o = DC(), keep = () => { save(); preview(); }; if (!discordState) send('discordState');
  const keepProfile = async () => { const v = await question({ title: 'Name of the profile', fields: [{ key: 'n', label: 'Name', need: true }] }); if (!v) return; const { profiles, perGame, enabled, ...lines } = o; (o.profiles ||= []).push({ name: v.n, ...structuredClone(lines) }); save(); sound.play('pick'); again(); };
  header(box, 'discord', {
    state: `<span class="xs-dstate">${esc(discordWords())}</span>`,
    main: onOff(o.enabled, (v) => { o.enabled = v; save(); again(); }, 'what friends see'),
    items: [{ icon: 'reload', label: 'Connect again', run: () => send('discordReconnect') }, ...(o.enabled ? [{ icon: 'plus', label: 'Keep these lines as a profile', run: keepProfile }] : [])],
  });
  const pv = el('<div class="xs-preview" aria-label="What friends see"></div>'), preview = () => {
    const g = library.all?.().find((x) => x.kind === 'game') || { name: 'Rocket League', platform: 'Epic' }, fill = (s) => String(s || '').split('|')[0].replace(/\{game\}/g, g.name).replace(/\{platform\}/g, g.platformName || g.platform || '').replace(/\{account\}/g, store.cfg.profile?.name || '').replace(/\{count\}/g, '1').replace(/\{profile\}/g, '').replace(/\{song\}/g, 'a song').replace(/\{artist\}/g, 'someone').replace(/\{time\}/g, fmt.time(Date.now()));
    const verb = { 0: 'Playing', 2: 'Listening to', 3: 'Watching', 5: 'Competing in' }[o.activityType] || 'Playing';
    pv.innerHTML = o.enabled ? `<small>${esc(verb)}</small><b>${esc(fill(o.details) || g.name)}</b><span>${esc(fill(o.state))}</span>${o.elapsed ? '<span class="faint">00:12 elapsed</span>' : ''}` : '<span class="faint">Friends see nothing from skyvaint.</span>';
  };
  preview(); box.append(pv);
  if (!o.enabled) return;
  const help = 'Words in braces are filled in: {game} {platform} {account} {count} {profile} {song} {artist} {time}. A | makes the parts take turns.';
  sections([
    ['While you play', [
      pick(of(o, 'activityType', 0, keep), 'It says', '', [[0, 'Playing'], [2, 'Listening to'], [3, 'Watching'], [5, 'Competing in']]),
      words(of(o, 'details', '{game}', keep), 'First line', help, '{game}'), words(of(o, 'state', 'on {platform}', keep), 'Second line', '', 'on {platform}'),
      flip(of(o, 'elapsed', true, keep), 'How long you have played'),
      range(of(o, 'rotateEvery', 20, keep), 'Lines with | change every', '', [6, 120, 1], (v) => `${v} s`),
    ]],
    ['In the menu', [flip(of(o, 'idle', true, keep), 'Show something while no game runs', '', { re: true }), ...(o.idle ? [words(of(o, 'idleDetails', 'In the menu', keep), 'First line', '', 'In the menu'), words(of(o, 'idleState', '', keep), 'Second line')] : [])]],
    ['More', [
      go('Pictures and buttons', [o.largeImage && 'a large picture', o.smallImage && 'a small picture', o.button1Label && o.button1Label, o.button2Label && o.button2Label].filter(Boolean).join(', ') || 'None yet. Pictures beside the lines, and up to two buttons.', 'Change', () => pictures(o, again)),
      go('Lines of their own for a game', Object.keys(o.perGame || {}).length ? fmt.plural(Object.keys(o.perGame).length, 'game') + ' with their own lines.' : 'Every game uses the lines above.', 'Choose a game', (b) => perGame(b, o, again)),
    ]],
    ...((o.profiles || []).length ? [['Profiles', (o.profiles || []).map((p, i) => own(p.name || `Profile ${i + 1}`, [p.details, p.state].filter(Boolean).join(' · '), () => [button('Use it', () => { const { name, ...rest } = p; Object.assign(o, structuredClone(rest)); save(); again(); toast(`Using ${p.name}`, 'good'); }, { quiet: true }), iconButton('x', 'Remove', () => { o.profiles.splice(i, 1); save(); sound.play('back'); again(); })])), 'Saved sets of lines. Keep the current ones from the menu at the top.']] : []),
  ], box, again);
}
function pictures(o, again) {
  const box = el('<div class="xs-sheet"></div>'), fill = () => { box.replaceChildren(); sections([
    ['Pictures', [words(of(o, 'largeImage', '', save), 'Large picture', 'A picture address, or the name of one uploaded to your Discord application.'), words(of(o, 'largeText', '', save), 'Its words', 'Shown when someone points at it.'), words(of(o, 'smallImage', '', save), 'Small picture'), words(of(o, 'smallText', '', save), 'Its words')]],
    ['Buttons', [words(of(o, 'button1Label', '', save), 'First button'), words(of(o, 'button1Url', '', save), 'It opens', '', 'https://'), words(of(o, 'button2Label', '', save), 'Second button'), words(of(o, 'button2Url', '', save), 'It opens', '', 'https://')]],
  ], box, fill); };
  fill(); sheet('Pictures and buttons', box, { wide: false, acts: [{ label: 'Done', main: true }], onClose: again });
}
function perGame(at, o, again) {
  const games = (library.all?.() || []).filter((x) => x.kind === 'game').slice(0, 40);
  if (!games.length) return toast('No games yet');
  menu(at, games.map((g) => ({ label: g.name, on: !!o.perGame?.[g.id], run: async () => { const p = (o.perGame ||= {})[g.id] || {}; const v = await question({ title: g.name, text: 'Empty lines use the ones for every game.', fields: [{ key: 'details', label: 'First line', value: p.details || '' }, { key: 'state', label: 'Second line', value: p.state || '' }, { key: 'largeImage', label: 'Large picture', value: p.largeImage || '' }], also: o.perGame[g.id] ? { label: 'Use the lines for every game', danger: true } : null }); if (!v) return; if (v.also) delete o.perGame[g.id]; else o.perGame[g.id] = v; save(); again(); } })), { width: '18rem', side: 'left' });
}

// ---------------------------------------------------------------- Tools
function toolsView(box, again) {
  if (!rm) send('rmList'); if (!setup) send('setupCheck');
  const addSkin = async () => { const p = await ask('pickFile', { kind: 'rmskin' }, { reply: 'filePicked', wait: 0 }); if (p.path) { send('rmImport', { path: p.path }); toast('Adding the skin'); } };
  const toggleSkin = (s, file, on) => { send('rmToggle', { config: s.config, file, on }); sound.play(on ? 'confirm' : 'back'); setTimeout(() => send('rmList'), 400); };
  header(box, 'tools', {
    state: rm ? `${fmt.plural((rm.skins || []).length, 'skin')}, ${(rm.skins || []).filter((s) => s.active).length} on the desktop.` : 'Looking for skins…',
    main: button('Add a skin package', addSkin, { main: true, ic: 'plus', tip: 'A .rmskin file' }),
    items: rm?.found ? [{ icon: 'out', label: 'Open Rainmeter', sub: 'Installed on this PC', run: () => send('rmOpen') }] : [],
  });
  const skins = (rm?.skins || []).map((s) => own(s.config, s.own ? 'Added to skyvaint' : 'From Rainmeter', () => [...((s.files || []).length > 1 ? [button(s.active || 'Choose', (b) => menu(b, s.files.map((x) => ({ label: x, on: x === s.active, run: () => toggleSkin(s, x, true) }))), { quiet: true })] : []), el(`<span class="dim">${s.active ? 'On' : 'Off'}</span>`), iconButton(s.active ? 'eye' : 'plus', s.active ? 'Take it off the desktop' : 'Put it on the desktop', () => toggleSkin(s, s.active || s.files?.[0] || '', !s.active))]));
  sections([
    ['Rainmeter skins', rm ? (skins.length ? skins : [el('<p class="note">No skins yet. Add a .rmskin package with the button at the top: skyvaint runs the skin itself, Rainmeter is not needed, and plug-ins inside packages are never run.</p>')]) : [el('<p class="note">Looking for skins…</p>')]],
    ['Programs worth having', setup ? setup.map((x) => own(x.name, x.why || '', () => (x.installed ? el('<span class="good xs-ok">Installed</span>') : button('Get it', () => { send('setupGet', { id: x.id }); toast(`Opening the official page for ${x.name}`); }, { quiet: !x.recommended, main: !!x.recommended })))) : [el('<p class="note">Looking at what is installed…</p>')], 'Each one opens its official download page. skyvaint downloads and installs nothing by itself.'],
    ['Elsewhere', [
      own('Desktop widgets', 'Clocks, meters and apps on your desktop.', () => button('Settings, Widgets', () => app.go('settings', 'widgets'), { quiet: true, ic: 'next' })),
      own('Desktop bars', 'Your NEXUS bars, exactly as you set them up.', () => button('Settings, Bars', () => app.go('settings', 'bars'), { quiet: true, ic: 'next' })),
      own('The sky', 'Which aurora, its colours and how it moves.', () => button('Settings, Sky', () => app.go('settings', 'sky'), { quiet: true, ic: 'next' })),
      go('The classic launcher', 'The launcher of version 3, for anything that has no home here yet. A button in its corner brings you back.', 'Open it', () => send('classic', {}), { ic: 'history' }),
    ], 'These have their one home somewhere else; this only takes you there.'],
  ], box, again);
}

// ---------------------------------------------------------------- Guide
const ABOUT = {
  browser: 'Tabs down the left, pinned sites above them. It brings bookmarks, history and open tabs over from your other browser. Tabs you are not looking at go to sleep to save memory.',
  games: 'Everything you can play on this PC. Choose one and press START. The picture on the button is the account that will play; the star keeps a favourite on top. Galaxy shows the same games as planets: near the middle is what you played lately, bigger means more hours. Drag one to move it.',
  roblox: 'What is popular right now, the servers and details of any game, sounds and models to hear and see before you use them, the whole Roblox API, and news from the developer forum.',
  media: 'Listen to the sounds, watch the videos and look at the pictures in your folders before you use them. The soundboard puts sixteen of them on keys.',
  lab: 'Small tools that do one thing each: easing curves, gradients, flipbooks, clean picture edges, luck and price tables, and tests for your reactions, mouse and controller.',
  stats: 'Players in your Roblox games, hours you played and worked, trophies for what you really did, and how busy this PC is right now.',
  work: 'Tasks, a timer, commissions and what they are worth. Also a code editor, your AI agents with their tools, and Roblox AI: questions for RoTerminal and jobs for Claude Code.',
  console: 'PlayStation 2, GameCube and Wii discs in the emulator you already have, their memory cards, and a real terminal.',
  extras: 'Go back to an earlier version, repair, clips, the live wallpaper, lights and what friends see on Discord.',
  settings: 'Every change applies at once and is saved by itself. A dot beside a setting puts the usual value back.',
};
function guideView(box, again) {
  header(box, 'guide', { state: 'New here? The tour shows you around while you use it. It takes about a minute.', main: button('Take the tour', () => import('../tour.js').then((t) => t.start()), { main: true, ic: 'play' }) });
  const key = (a, what) => el(`<div class="xs-key"><span>${a.map((x) => (x.length > 2 && /[A-Z+]/.test(x[0]) ? `<kbd>${esc(x)}</kbd>` : cap(x))).join('')}</span><p>${esc(what)}</p></div>`), b = store.cfg.behavior;
  const keys = el('<div class="xs-keys"></div>'); keys.append(key(['move'], 'Move'), key(['ok'], 'Open, start, do it'), key(['back'], 'One step back; on the menu, leave'), key(['find'], 'Find anything, from anywhere'), key(['prev', 'next'], 'The view before, the next view'), key(['menu'], 'Options for what is chosen'), key(['alt'], 'Change the account of a game'), key(['F11'], 'Full screen or window'));
  if (b.hotkeyShow) keys.append(key([b.hotkeyShow.toUpperCase()], 'Bring skyvaint back from anywhere in Windows'));
  sections([
    ['The places', order().map((p) => own(NAMES[p], ABOUT[p], () => button('Take me there', () => (p === 'extras' ? f.show('fix') : app.go(p)), { quiet: true, ic: 'next' })))],
    ['Keys and buttons', [keys], 'They change to your controller\u2019s buttons as soon as you use one.'],
    ['When something is wrong', [
      own('skyvaint does not look right', 'Turn on safe graphics, or go back to the version before. Your settings stay.', () => button('Fix application', () => f.show('fix'), { quiet: true, ic: 'next' })),
      own('It does not start at all', 'Right-click the tray icon and choose Fix skyvaint utility, or start Skyvaint.exe with --fix.', () => el('<span></span>')),
      own('It is too much, or too heavy', 'Settings, Look has softer effects, less movement and the menu as a list.', () => button('Settings, Look', () => app.go('settings', 'look'), { quiet: true, ic: 'next' })),
    ]],
  ], box, again);
}

// ---------------------------------------------------------------- Credits
function creditsView(box, again) {
  const open = (url) => { sound.play('confirm'); send('openUrl', { url }); };
  const hero = el(`<section class="xs-cred"><p class="xs-by">Designed and built by</p>${PEOPLE.map((p, k) => `${k ? '<p class="xs-by and">and</p>' : ''}<h2 aria-label="${esc(p.name)}">${[...p.name.toUpperCase()].map((c, i) => `<span style="--i:${i + k * 6}">${esc(c)}</span>`).join('')}</h2>`).join('')}<p class="xs-ver">skyvaint utility ${esc(store.version || '')}</p><div class="xs-links"></div></section>`), links = $('.xs-links', hero);
  if (LINKS.discord) links.append(button('Join the Discord', () => open(LINKS.discord), { main: true, ic: 'chat' }));
  for (const p of PEOPLE) if (p.portfolio) links.append(button(`${p.name}\u2019s portfolio`, () => open(p.portfolio), { ic: 'globe' }));
  box.append(hero);
  sections([
    ['Made with', [
      own('Everything you see', 'The planet, the skies, the startup and the launch are drawn live, never a video. The startup sounds are played note by note.', () => el('<span></span>')),
      own('Underneath', '.NET 9 and SQLite, with Microsoft Edge WebView2 for the page and the browser.', () => el('<span></span>')),
      own('With thanks to', 'The PlayStation 2, for making a menu worth staying in. skyvaint is not connected to Sony, Valve, Epic Games or Roblox; their names belong to them.', () => el('<span></span>')),
    ]],
  ], box, again);
}
