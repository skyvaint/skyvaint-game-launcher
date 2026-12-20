// Extras: what keeps Skyvaint working (going back to another version, repairs, backups), and the things around the
// games: clips, the desktop wallpaper, the lights, what friends see on Discord, and tools. The sky, the bars and the
// widgets have their one home in Settings; this place links there and repeats nothing.
import { app } from '../main.js';
import { send, ask, on } from '../host.js';
import { store, save, changed } from '../store.js';
import { frame, foot } from '../frame.js';
import { sound } from '../sound.js';
import { library } from '../library.js';
import { $, $$, el, esc, fmt, icon, menu, question, confirm, sheet, toast, row, button, iconButton, debounce } from '../ui.js';
import { of, flip, pick, range, colour, words, go, own, file, sections, live } from '../settings-parts.js';

let f = null, root = null, offs = [];
// What the shell last said, kept while Skyvaint runs so going back and forth does not ask again.
let rel = null, fix = null, clipList = null, medal = false, leds = null, discordState = '', rm = null, setup = null, screens = [], filter = 'all', busy = '';
const VIEWS = [['fix', 'Fix'], ['clips', 'Clips'], ['desktop', 'Desktop'], ['lights', 'Lights'], ['discord', 'Discord'], ['tools', 'Tools']];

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

const redraw = (v) => { if (f && f.view === v && !$('.veil')) { const y = $('.scroll', root)?.scrollTop || 0; f.show(v); const s = $('.scroll', root); if (s) s.scrollTop = y; } };

const part = {
  get frame() { return f; },
  open(place, { view, ...args } = {}) {
    root = place; f = frame(root, { title: 'Extras', views: VIEWS, home: () => app.home(), onView: paint });
    f.show(VIEWS.some((v) => v[0] === view) ? view : store.own.extras.view || 'fix', args);
  },
  close() { offs.forEach((o) => o()); offs = []; f = null; root = null; },
  goto(view, args) { f.show(view || f.view, args); },
  wake() { if (f?.view === 'fix') send('releases', { op: 'list' }); },
  action(a) { if (!f) return false; if (a === 'search' && f.view === 'clips') { $('.xs-find input', root)?.focus(); return true; } return false; },
  hints: () => [['move', 'Choose'], ['ok', 'Do it'], ['back', 'Menu']],
  side: () => [['prev', ''], ['next', 'Views']],
};
export default part;

function paint(view, body, _f, args = {}) {
  store.own.extras.view = view; save(); root.dataset.view = view;
  const box = el('<div class="scroll xs"></div>'), inner = el('<div class="xs-in"></div>'); box.append(inner); body.append(box);
  const again = () => redraw(view);
  ({ fix: fixView, clips: clipsView, desktop: desktopView, lights: lightsView, discord: discordView, tools: toolsView })[view](inner, again, args);
  foot();
}

// ---------------------------------------------------------------- Fix
// The published versions, the ones kept on this PC, and the repairs. Works the same from the tray and with --fix when
// this page does not start at all.
function fixView(box, again) {
  if (!rel) { box.append(el('<p class="empty">Looking at the published versions…</p>')); send('releases', { op: 'list' }); return; }
  f.right.append(button('Look again', () => { rel = null; send('releases', { op: 'list' }); again(); }, { quiet: true, ic: 'reload' }));
  const cur = rel.current || store.version || '';
  box.append(el(`<div class="xs-now"><b class="num">${esc(cur)}</b><span>This is the version you are using.${rel.error ? ` ${esc(rel.error)}` : ''}</span></div>`), el('<div class="xs-progress" hidden></div>'));
  const kept = new Map((rel.kept || []).map((k) => [k.tag, k]));
  const items = (rel.items || []).map((r) => {
    const v = r.tag.replace(/^v/i, ''), here = v === cur, newer = cmp(v, cur) > 0, k = kept.get(r.tag);
    const text = [r.date ? fmt.day(r.date.slice(0, 10)) : '', r.size ? fmt.size(r.size) : '', k ? 'kept on this PC' : '', (r.notes || '').split('\n').find((l) => l.trim()) || ''].filter(Boolean).join(', ');
    const label = here ? 'In use' : newer ? `Update to ${v}` : `Go back to ${v}`;
    const b = here ? el('<span class="dim">In use</span>') : button(label, () => change(r, v, newer, !!k), { main: newer, quiet: !newer });
    const r2 = row({ title: `${v}${r.name && r.name !== r.tag ? ` · ${r.name}` : ''}`, text, control: [r.notes ? iconButton('info', 'What changed', () => notes(r, v)) : null, b].filter(Boolean), cls: here ? 'xs-here' : '' });
    if (busy === r.tag) r2.classList.add('xs-busy'); return r2;
  });
  sections([
    ['Versions', items.length ? items : [el('<p class="note">No published versions were found on GitHub.</p>')], 'The version you leave stays on this PC until the new one has started properly three times. Your settings stay as they are.'],
    ['Repair', [
      go('Repair Skyvaint', 'Checks the program files and puts back any that are missing or damaged. Your data is not touched.', 'Repair', () => fixOp('repair', 'Repairing')),
      go('Clear the caches', 'Pictures, thumbnails and the page engine\'s cache. They come back by themselves. Sign-ins stay.', 'Clear', () => fixOp('cache', 'Clearing the caches')),
      go('Put a backup back', rel.backups?.length ? `${fmt.plural(rel.backups.length, 'backup')}, the newest ${fmt.ago(rel.backups[0].at)}. You see what is in one before anything changes.` : 'No backups yet. One is made each time Skyvaint closes.', 'Choose', backups, { when: () => true }),
      flip({ get: () => !!rel.safe, set: (on) => { rel.safe = on; send('fix', { op: 'safe', on }); toast(on ? 'Safe graphics from the next start' : 'Normal graphics from the next start'); }, std: false }, 'Safe graphics', 'Draws without the graphics card\'s help. For a black or flickering window. From the next start.'),
      go('Open the log', 'What Skyvaint wrote down while it ran, for when something went wrong.', 'Open', () => send('fix', { op: 'log' }), { ic: 'file' }),
    ], 'If Skyvaint does not start at all: the same versions and repairs are in the tray menu, and start Skyvaint.exe with --fix.'],
  ], box, again);
  paintFix();
}
const cmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
function notes(r, v) { const b = el(`<div class="xs-notes">${esc(r.notes || '').replace(/\n/g, '<br>')}</div>`); sheet(`What changed in ${v}`, b, { wide: false, acts: [{ label: 'Close', main: true }] }); }
async function change(r, v, newer, kept) {
  const text = newer ? `Skyvaint ${v} is ${kept ? 'already on this PC' : `downloaded from GitHub${r.size ? ` (${fmt.size(r.size)})` : ''}`}, checked, and started with your settings. The version you use now stays on this PC.`
    : `Skyvaint ${v} is ${kept ? 'already on this PC' : `downloaded from GitHub${r.size ? ` (${fmt.size(r.size)})` : ''}`}, checked, and started with your settings. ${cmp(v, '4.0.0') < 0 ? 'Versions before 4 keep their settings in AppData: they start on the copy that was left there, as it was before Skyvaint 4. ' : ''}The version you use now stays on this PC, so you can come back.`;
  if (!(await confirm(newer ? `Update to ${v}?` : `Go back to ${v}?`, text, newer ? `Update to ${v}` : `Go back to ${v}`, false))) return;
  busy = r.tag; fix = { stage: 'start', text: 'Starting' }; send('releases', { op: 'install', tag: r.tag }); paintFix();
}
function paintFix() {
  const p = root && $('.xs-progress', root); if (!p) return; const s = fix && fix.stage && fix.stage !== 'done' && fix.stage !== 'idle' && !fix.error;
  p.hidden = !s; if (!s) return; const pct = fix.total ? Math.round((fix.done / fix.total) * 100) : null;
  p.replaceChildren(el(`<div class="xs-bar"><i style="width:${pct ?? 0}%"></i></div>`), el(`<span>${esc(fix.text || '')}${pct !== null ? ` <b class="num">${pct}%</b>` : ''}</span>`), button('Stop', () => { send('releases', { op: 'cancel' }); busy = ''; }, { quiet: true }));
}
function fixOp(op, say) { toast(say); send('fix', { op }); }
async function backups() {
  const l = rel.backups || []; if (!l.length) return toast('No backups yet. One is made each time Skyvaint closes.');
  const box = el('<div class="list"></div>');
  for (const b of l) box.append(row({ title: `${fmt.day(b.at)}, ${fmt.time(b.at, store.cfg.behavior.clock24 !== false)}`, text: [fmt.plural(b.games || 0, 'game'), b.accounts ? fmt.plural(b.accounts, 'Roblox account') : '', b.bars ? fmt.plural(b.bars, 'bar') : '', b.why || ''].filter(Boolean).join(', '),
    control: button('Put this one back', async () => { s.close(); if (await confirm('Put this backup back?', `Your settings go back to ${fmt.ago(b.at)}: ${fmt.plural(b.games || 0, 'game')}${b.accounts ? `, ${fmt.plural(b.accounts, 'Roblox account')}` : ''}. What you have now is kept as a backup first, so this can be undone.`, 'Put it back', false)) send('fix', { op: 'restore', file: b.file }); }, { quiet: true }) }));
  const s = sheet('Backups', box, { text: 'Each one holds your settings and playtime as they were then. Sign-ins are not part of them.', acts: [{ label: 'Close', quiet: true }] });
}

// ---------------------------------------------------------------- Clips
const KEYS = { gamebar: 'Win+Alt+G', gamebarRec: 'Win+Alt+R', nvidia: 'Alt+F10', amd: 'Ctrl+Shift+S', medal: 'F8', obs: 'Ctrl+Alt+R' };
const RECORDERS = [['gamebar', 'Xbox Game Bar (last 30 seconds)'], ['gamebarRec', 'Xbox Game Bar (start or stop recording)'], ['nvidia', 'NVIDIA'], ['amd', 'AMD'], ['medal', 'Medal'], ['obs', 'OBS (replay buffer)'], ['custom', 'My own keys']];
const C = () => (store.cfg.clips ||= { favorites: [], categories: [], tagged: {}, folders: [] });
function clipsView(box, again) {
  const c = C(), rec = c.recorder || (medal ? 'medal' : 'gamebar'), keys = rec === 'custom' ? c.recordKeys || '' : KEYS[rec];
  f.right.append(button('Save a clip now', () => { if (!keys) return toast('Choose the keys first, under Recorder.'); send('recordClip', { keys }); toast(`Pressed ${keys}`); }, { ic: 'film', tip: keys ? `Presses ${keys}` : '' }), button('Look again', () => { clipList = null; send('clipsScan', { fresh: true }); again(); }, { quiet: true, ic: 'reload' }));
  if (!clipList) { box.append(el('<p class="empty">Looking for clips…</p>')); send('clipsScan', {}); return; }
  const fav = new Set(c.favorites || []), head = el('<div class="xs-filters" role="tablist"></div>');
  for (const [k, n] of [['all', 'All'], ['fav', 'Favourites']]) { const b = el(`<button role="tab" class="${filter === k ? 'on' : ''}">${n}</button>`); b.onclick = () => { filter = k; sound.play('toggle'); again(); }; head.append(b); }
  const l = [...clipList].sort((a, b) => b.time - a.time).filter((x) => filter !== 'fav' || fav.has(x.id));
  box.append(head);
  if (!l.length) box.append(el(`<p class="empty"><b>${filter === 'fav' ? 'No favourites yet' : 'No clips found'}</b>${filter === 'fav' ? 'Mark a clip with the star.' : 'Skyvaint looks in the folders below, and in Medal when it is installed.'}</p>`));
  const list = el('<div class="list xs-clips"></div>');
  for (const x of l) {
    const lead = x.thumb ? `<img class="xs-thumb" src="${esc(x.thumb)}" alt="" loading="lazy">` : `<span class="xs-thumb none">${icon('film')}</span>`;
    const r = row({ title: x.name || x.title || 'Clip', lead, text: [x.game, x.duration ? fmt.clock(x.duration).replace(/^0:/, '') : '', fmt.size(x.size), fmt.ago(x.time)].filter(Boolean).join(', '),
      control: [iconButton(fav.has(x.id) ? 'starOn' : 'star', fav.has(x.id) ? 'Not a favourite' : 'Favourite', () => { const s = new Set(C().favorites || []); s.has(x.id) ? s.delete(x.id) : s.add(x.id); C().favorites = [...s]; save(); again(); }), iconButton('folder', 'Show the file', () => send('clipReveal', { id: x.id })), iconButton('play', 'Play', () => send('clipOpen', { id: x.id }))] });
    r.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'play', label: 'Play', run: () => send('clipOpen', { id: x.id }) }, { icon: 'folder', label: 'Show the file', run: () => send('clipReveal', { id: x.id }) }, { icon: 'copy', label: 'Copy where it is', run: () => send('clipCopyPath', { id: x.id }) }, ...(x.link ? [{ icon: 'link', label: 'Open on Medal', run: () => send('openUrl', { url: x.link }) }] : []), '-', { icon: 'trash', label: 'Move to the Recycle Bin', danger: true, run: async () => { if (await confirm('Move this clip to the Recycle Bin?', `${x.name || x.title || 'The clip'}. You can still put it back from there.`, 'Move it')) send('clipDelete', { id: x.id }); } }]); };
    list.append(r);
  }
  box.append(list);
  sections([['Recorder', [
    pick(of(c, 'recorder', rec, () => { save(); }), 'What records your clips', 'Save a clip now presses its keys.', RECORDERS, { re: true }),
    ...(rec === 'custom' ? [words(of(c, 'recordKeys', '', () => save()), 'The keys', 'For example Ctrl+Alt+R.', 'Ctrl+Alt+R')] : []),
    flip(of(c, 'videos', c.videos !== false, () => save()), 'Play them in Skyvaint', 'Off opens them in the program Windows uses for videos.'),
  ]], ['Folders', [
    ...(c.folders || []).map((p) => own(p, '', () => iconButton('x', 'Stop looking here', () => { c.folders = c.folders.filter((x) => x !== p); save(); clipList = null; again(); }))),
    go('Add a folder', 'Videos in it and in its folders appear here.', 'Add', async () => { const p = await ask('pickFile', { kind: 'folder' }, { reply: 'filePicked', wait: 0 }); if (!p.path) return; if (!(c.folders ||= []).includes(p.path)) c.folders.push(p.path); save(); clipList = null; send('clipsScan', { fresh: true }); again(); }, { ic: 'plus' }),
  ]]], box, again);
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
  const per = !d.sameOnAll && screens.length > 1;
  sections([
    ['Live wallpaper', [
      flip(of(d, 'enabled', false, keep), 'Skyvaint draws the wallpaper', 'Behind your desktop icons. Each screen with a wallpaper runs a small page engine of its own, which costs memory: the figure in Settings, Memory includes it.', { re: true }),
      ...(d.enabled ? [flip(of(d, 'sameOnAll', true, keep), 'The same on every screen', screens.length > 1 ? `${screens.length} screens.` : 'One screen found.', { re: true }), flip(of(d, 'gameAuroras', true, keep), 'Stand still while a game runs', 'Leaves the graphics card to the game.')] : []),
    ]],
    ...(d.enabled ? (per ? screens.map((s) => [s.label || s.name, look((d.screens ||= {})[s.name] ||= { ...structuredClone(d.all || {}) }, s.label || s.name)]) : [['How it looks', look(d.all ||= { kind: 'vfx', vfx: 'aurora' })]]) : []),
    ['Windows\' own wallpaper', [go('Use a picture as the Windows wallpaper', 'For when Skyvaint is closed. Windows keeps it.', 'Choose', async () => { const p = await ask('pickFile', { kind: 'image' }, { reply: 'filePicked', wait: 0 }); if (p.url) { send('setWindowsWallpaperFrom', { src: p.url }); toast('Windows uses that picture now', 'good'); } })]],
  ], box, again);
}

// ---------------------------------------------------------------- Lights
const L = () => (store.cfg.leds ||= { enabled: false, mode: 'theme', followTheme: true, brightness: 1, speed: 1, whilePlaying: 'keep', host: '127.0.0.1', port: 6742, devices: {} });
const tellLights = debounce(() => send('ledApply', { leds: L(), accent: store.cfg.theme.accent, accent2: store.cfg.theme.accent2 }), 120);
function lightsView(box, again) {
  const o = L(), keep = () => { save(); tellLights(); }; if (!leds) send('ledStatus', { leds: o });
  f.right.append(button('Flash them', () => send('ledFlash'), { quiet: true, ic: 'bulb' }), button('Look again', () => { leds = null; again(); }, { quiet: true, ic: 'reload' }));
  const state = !leds ? 'Looking for OpenRGB…' : leds.connected ? `Connected to OpenRGB: ${fmt.plural((leds.devices || []).length, 'device')}.` : leds.error || 'OpenRGB is not answering.';
  box.append(el(`<div class="xs-now"><span class="xs-dot ${leds?.connected ? 'ok' : ''}"></span><span>${esc(state)}</span></div>`));
  if (leds && !leds.connected) box.append(el('<p class="note">Lights go through OpenRGB, which has to be running with its SDK server on (port 6742). Skyvaint does not include it. Tools lists where to get it.</p>'));
  const devs = (leds?.devices || []).map((d) => flip(of(o.devices ||= {}, d.name, true, keep), d.name, `${fmt.plural(d.leds || 0, 'light')}${d.direct ? '' : ', only whole-device colours'}`));
  sections([
    ['Your lights', [
      flip(of(o, 'enabled', false, keep), 'Skyvaint sets the colours', 'Keyboard, mouse, case and strips.', { re: true }),
      ...(o.enabled ? [
        pick(of(o, 'mode', 'theme', keep), 'Effect', '', [['theme', 'Like the theme'], ['static', 'Still'], ['breathe', 'Breathing'], ['wave', 'Wave'], ['rainbow', 'Rainbow'], ['off', 'Off']], { re: true }),
        flip(of(o, 'followTheme', true, keep), 'Use the theme\'s colours', '', { re: true }),
        ...(!o.followTheme ? [colour(of(o, 'color', '#28c8ff', keep), 'First colour'), colour(of(o, 'color2', '#9b7bff', keep), 'Second colour')] : []),
        range(of(o, 'brightness', 1, keep), 'Brightness', '', [0.05, 1, 0.05], (v) => `${Math.round(v * 100)}%`),
        ...(['breathe', 'wave', 'rainbow'].includes(o.mode) ? [range(of(o, 'speed', 1, keep), 'Speed', '', [0.2, 4, 0.1], (v) => `${v.toFixed(1)}×`)] : []),
      ] : []),
    ]],
    ...(o.enabled ? [['While you play', [
      pick(of(o, 'whilePlaying', 'keep', keep), 'The lights', '', [['keep', 'Stay as they are'], ['dim', 'Go dim'], ['color', 'Turn one colour'], ['off', 'Go off']], { re: true }),
      ...(o.whilePlaying === 'color' ? [colour(of(o, 'playColor', '#ff6b6b', keep), 'That colour')] : []),
      flip(of(o, 'launchFlash', true, keep), 'Flash when a game starts'),
    ]], ...(devs.length ? [['Devices', devs]] : []), ['OpenRGB', [words(of(o, 'host', '127.0.0.1', keep), 'Address', 'Where OpenRGB runs. This PC unless you changed it.', '127.0.0.1'), words(of(o, 'port', 6742, keep), 'Port', '', '6742', { number: true })]]] : []),
  ], box, again);
}

// ---------------------------------------------------------------- Discord
const DC = () => (store.cfg.discord ||= { enabled: false, activityType: 0, details: '{game}', state: 'on {platform}', elapsed: true, idle: true, idleDetails: 'In the menu', idleState: '', rotateEvery: 20, profiles: [], perGame: {} });
const discordWords = () => ({ connected: 'Connected to Discord.', connecting: 'Connecting to Discord…', 'not-running': 'Discord is not running.', off: 'Off.', error: 'Discord did not answer.' })[discordState] || (discordState ? `Discord: ${discordState}.` : 'Asking Discord…');
function discordView(box, again) {
  const o = DC(), keep = () => { save(); preview(); }; if (!discordState) send('discordState');
  f.right.append(button('Connect again', () => send('discordReconnect'), { quiet: true, ic: 'reload' }));
  box.append(el(`<div class="xs-now"><span class="xs-dstate">${esc(discordWords())}</span></div>`));
  const pv = el('<div class="xs-preview" aria-label="What friends see"></div>'), preview = () => {
    const g = library.all?.().find((x) => x.kind === 'game') || { name: 'Rocket League', platform: 'Epic' }, fill = (s) => String(s || '').split('|')[0].replace(/\{game\}/g, g.name).replace(/\{platform\}/g, g.platformName || g.platform || '').replace(/\{account\}/g, store.cfg.profile?.name || '').replace(/\{count\}/g, '1').replace(/\{profile\}/g, '').replace(/\{song\}/g, 'a song').replace(/\{artist\}/g, 'someone').replace(/\{time\}/g, fmt.time(Date.now()));
    const verb = { 0: 'Playing', 2: 'Listening to', 3: 'Watching', 5: 'Competing in' }[o.activityType] || 'Playing';
    pv.innerHTML = o.enabled ? `<small>${esc(verb)}</small><b>${esc(fill(o.details) || g.name)}</b><span>${esc(fill(o.state))}</span>${o.elapsed ? `<span class="faint">${esc('00:12 elapsed')}</span>` : ''}` : '<span class="faint">Friends see nothing from Skyvaint.</span>';
  };
  preview(); box.append(pv);
  const help = 'Words in braces are filled in: {game} {platform} {account} {count} {profile} {song} {artist} {time}. A | makes the parts take turns.';
  sections([
    ['What friends see', [
      flip(of(o, 'enabled', false, keep), 'Show it on Discord', 'Needs the Discord app running on this PC.', { re: true }),
      ...(o.enabled ? [
        pick(of(o, 'activityType', 0, keep), 'It says', '', [[0, 'Playing'], [2, 'Listening to'], [3, 'Watching'], [5, 'Competing in']]),
        words(of(o, 'details', '{game}', keep), 'First line', help, '{game}'), words(of(o, 'state', 'on {platform}', keep), 'Second line', '', 'on {platform}'),
        flip(of(o, 'elapsed', true, keep), 'How long you have played'),
        range(of(o, 'rotateEvery', 20, keep), 'Lines with | change every', '', [6, 120, 1], (v) => `${v} s`),
      ] : []),
    ]],
    ...(o.enabled ? [
      ['In the menu', [flip(of(o, 'idle', true, keep), 'Show something while no game runs', '', { re: true }), ...(o.idle ? [words(of(o, 'idleDetails', 'In the menu', keep), 'First line', '', 'In the menu'), words(of(o, 'idleState', '', keep), 'Second line')] : [])]],
      ['Pictures and buttons', [
        words(of(o, 'largeImage', '', keep), 'Large picture', 'A picture address, or the name of one uploaded to your Discord application.'), words(of(o, 'largeText', '', keep), 'Its words', 'Shown when someone points at it.'),
        words(of(o, 'smallImage', '', keep), 'Small picture'), words(of(o, 'smallText', '', keep), 'Its words'),
        words(of(o, 'button1Label', '', keep), 'First button'), words(of(o, 'button1Url', '', keep), 'It opens', '', 'https://'),
        words(of(o, 'button2Label', '', keep), 'Second button'), words(of(o, 'button2Url', '', keep), 'It opens', '', 'https://'),
      ]],
      ['Per game', [own('Lines of their own for a game', Object.keys(o.perGame || {}).length ? fmt.plural(Object.keys(o.perGame).length, 'game') + ' with their own lines.' : 'Every game uses the lines above.', () => button('Choose a game', (b) => perGame(b, o, again), { quiet: true }))]],
      ['Profiles', [
        ...(o.profiles || []).map((p, i) => own(p.name || `Profile ${i + 1}`, [p.details, p.state].filter(Boolean).join(' · '), () => [button('Use it', () => { const { name, ...rest } = p; Object.assign(o, structuredClone(rest)); keep(); again(); toast(`Using ${p.name}`, 'good'); }, { quiet: true }), iconButton('x', 'Remove', () => { o.profiles.splice(i, 1); keep(); again(); })])),
        go('Keep these lines as a profile', 'To switch between them later.', 'Keep', async () => { const v = await question({ title: 'Name of the profile', fields: [{ key: 'n', label: 'Name', need: true }] }); if (!v) return; const { profiles, perGame, enabled, ...lines } = o; (o.profiles ||= []).push({ name: v.n, ...structuredClone(lines) }); keep(); again(); }),
      ]],
    ] : []),
  ], box, again);
}
function perGame(at, o, again) {
  const games = (library.all?.() || []).filter((x) => x.kind === 'game').slice(0, 40);
  menu(at, games.map((g) => ({ label: g.name, on: !!o.perGame?.[g.id], run: async () => { const p = (o.perGame ||= {})[g.id] || {}; const v = await question({ title: g.name, text: 'Empty lines use the ones for every game.', fields: [{ key: 'details', label: 'First line', value: p.details || '' }, { key: 'state', label: 'Second line', value: p.state || '' }, { key: 'largeImage', label: 'Large picture', value: p.largeImage || '' }], also: o.perGame[g.id] ? { label: 'Use the lines for every game', danger: true } : null }); if (!v) return; if (v.also) delete o.perGame[g.id]; else o.perGame[g.id] = v; save(); again(); } })), { width: '18rem' });
}

// ---------------------------------------------------------------- Tools
function toolsView(box, again) {
  if (!rm) send('rmList'); if (!setup) send('setupCheck');
  const skins = (rm?.skins || []).map((s) => own(s.config, s.own ? 'Added to Skyvaint' : 'From Rainmeter', () => [...(s.files || []).length > 1 ? [button(s.active || 'Choose', (b) => menu(b, s.files.map((x) => ({ label: x, on: x === s.active, run: () => { send('rmToggle', { config: s.config, file: x, on: true }); setTimeout(() => send('rmList'), 400); } }))), { quiet: true })] : [], el(`<span class="dim">${s.active ? 'On' : 'Off'}</span>`), iconButton(s.active ? 'eye' : 'plus', s.active ? 'Take it off the desktop' : 'Put it on the desktop', () => { send('rmToggle', { config: s.config, file: s.active || s.files?.[0] || '', on: !s.active }); setTimeout(() => send('rmList'), 400); })]));
  sections([
    ['Rainmeter skins', [
      ...(rm ? [] : [el('<p class="note">Looking for skins…</p>')]), ...skins,
      go('Add a skin package', 'A .rmskin file. Skyvaint runs the skin itself: Rainmeter is not needed, and plug-ins inside packages are never run.', 'Choose', async () => { const p = await ask('pickFile', { kind: 'rmskin' }, { reply: 'filePicked', wait: 0 }); if (p.path) { send('rmImport', { path: p.path }); toast('Adding the skin'); } }),
      ...(rm?.found ? [go('Open Rainmeter', 'Rainmeter is installed on this PC.', 'Open', () => send('rmOpen'))] : []),
      own('Desktop widgets', 'Clocks, meters and apps on your desktop have their place in Settings.', () => button('Settings, Widgets', () => app.go('settings', 'widgets'), { quiet: true, ic: 'next' })),
      own('Desktop bars', 'Your NEXUS bars, exactly as you set them up.', () => button('Settings, Bars', () => app.go('settings', 'bars'), { quiet: true, ic: 'next' })),
      own('The sky', 'Which aurora, its colours and how it moves.', () => button('Settings, Sky', () => app.go('settings', 'sky'), { quiet: true, ic: 'next' })),
    ]],
    ['Programs worth having', setup ? setup.map((x) => own(x.name, x.why || '', () => (x.installed ? el('<span class="dim">Installed</span>') : button('Get it', () => { send('setupGet', { id: x.id }); toast(`Opening the official page for ${x.name}`); }, { quiet: !x.recommended, main: !!x.recommended })))) : [el('<p class="note">Looking at what is installed…</p>')], 'Each one opens its official download page. Skyvaint downloads and installs nothing by itself.'],
    ['The classic launcher', [go('Open the launcher of version 3', 'Everything that has no home here yet. A button in its corner brings you back.', 'Open it', () => send('classic', {}), { ic: 'history' })]],
  ], box, again);
}
