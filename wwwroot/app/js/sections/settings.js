// Settings. One page: search on top, the groups on the left, and on the right one line for each setting with its name, one
// sentence and the control. No pages inside pages. Everything applies at once.
import { app } from '../main.js';
import { send, ask, on } from '../host.js';
import { store, save, changed, set, watch, loadWork, saveWork, has } from '../store.js';
import { sky, PALETTES, SKIES } from '../sky.js';
import { sound } from '../sound.js';
import { accounts, library } from '../library.js';
import { add as addAccount, manage, nameOf, picOf, about } from '../accounts.js';
import { NAMES, order } from '../menu.js';
import { creator } from '../creator.js';
import { frame, foot } from '../frame.js';
import { bars, widgets } from '../desk.js';
import { $, $$, el, esc, fmt, icon, face, row, button, iconButton, menu, slider, picker, toggle, question, confirm, sheet, toast, debounce, layers } from '../ui.js';
import { at, of, flip, pick, range, colour, words, go, own, keys, file, line, live, sections } from '../settings-parts.js';
import * as desk from './settings-desk.js';
import { THEMES, COLOURS, colours, themeOf } from '../themes.js';
import { followSky } from '../looks.js';
import * as lk from './settings-look.js';

const S = (p) => 'skyvaint.' + p, pct = (v) => Math.round(v * 100) + '%', mins = (v) => (v ? `${v} min` : 'Never');
let root = null, list = null, main = null, find = null, now = 'look', offs = [], q = '', leave = null, quiet = false;
const say = (type, d) => { if (!quiet) send(type, d); };              // asks only when a group is really opened
const found = (title, text, words = '') => ({ title, text, words, jump: true }); // only for the search: the real control is drawn another way

// [id, name, what is in it]. An empty entry is a little space.
const GROUPS = [
  ['look', 'Themes', 'Every theme, and one for the time of day', lk.themeRows], ['maker', 'Theme maker', 'Your own colours', lk.makerRows], ['modes', 'Modes', 'A whole set of settings at once', lk.modeRows], ['scene', 'Scene', 'What moves behind everything', lk.sceneRows], ['planet', 'Planet', 'The world on the menu', lk.planetRows], ['sky', 'Sky', 'The auroras behind everything', skyGroup], [],
  ['page', 'Page', 'Size, movement and the menu', look], ['type', 'Text and shape', 'Fonts, corners and light', lk.typeRows], ['mouse', 'Mouse', 'Pointer, trail and clicks', lk.mouseRows], ['keys', 'Keys', 'Your own shortcuts', lk.keyRows], [],
  ['start', 'Start and launch', 'What happens when it opens, and when a game does', startup], ['sound', 'Sound', 'This PC, each program, and skyvaint utility itself', soundGroup], ['mix', 'Ambience', 'Rain, fire, sea and more', lk.mixRows], [],
  ['games', 'Games', 'Starting, playing and coming back', games], ['accounts', 'Accounts', 'Epic, Steam and Roblox', accountGroup], ['browser', 'Browser', 'Search, tabs, privacy and your old browser', browser], ['work', 'Work', 'Rates, goals, folders and the terminal', work], [],
  ['bars', 'Bars', 'The bars on your desktop', desk.barSections], ['widgets', 'Widgets', 'Clocks, meters and apps on your desktop', desk.widgetSections], [],
  ['stream', 'Streamer mode', 'Hides names and amounts', lk.streamRows], ['lights', 'Lights', 'Keyboard, mouse and LED strips', lightsGroup], ['memory', 'Memory', 'How much skyvaint utility may use', memory], ['system', 'System', 'You, shortcuts, updates and your data', system],
];
const shown = (g) => !g.length || g[0] !== 'browser' || has('browser'), real = GROUPS.filter((g) => g.length && shown(g)), group = (k) => real.find((g) => g[0] === k) || real[0];

// ---------------------------------------------------------------- the groups: [heading, rows, note]
function look() {
  return [
    ['Size and movement', [
      pick(at(S('look.scale')), 'Size', 'Text, lists and pictures together.', [[0.85, 'Smaller'], [1, 'Normal'], [1.15, 'Larger'], [1.3, 'Largest']], { words: 'scale zoom text' }),
      pick(at(S('look.motion')), 'Movement', 'Off keeps the sky almost still and skips every transition.', [['full', 'All of it'], ['auto', 'Like Windows'], ['off', 'Off']], { words: 'animation reduce motion effects' }),
      pick({ get: () => (creator.now ? 'mine' : store.own.look.menu), set: (v) => { if (v === 'mine') { const l = creator.all(); if (l.length) creator.use(l[0].id); else app.go('extras', 'creator'); } else { if (creator.now) creator.use(''); set(S('look.menu'), v); } }, std: 'planet' }, 'Main menu', 'My own: made in Extras, Custom creator, with your pictures and an aura. Planet: the words orbit a black planet and form from points of light. Console: a row of tiles, with the games you played last below. List: the words in a column.', [['planet', 'Planet'], ['row', 'Console'], ['list', 'List'], ['mine', 'My own']], { words: 'menu saturn orbit ring words row tiles ps4' }),
      pick(at(S('look.rest')), 'Rest', 'When nobody touches the main menu, the planet turns into a crystal clock. Any key brings the menu back.', [[0, 'Never'], [3, '3 min'], [10, '10 min'], [30, '30 min']], { words: 'screensaver clock idle crystal' }),
      pick(at(S('look.face')), 'Its clock', '', [['crystal', 'Crystals'], ['digits', 'Big numbers'], ['hands', 'Hands'], ['words', 'In words'], ['dots', 'Sixty lights'], ['binary', 'Binary']], { words: 'clock face rest' }), go('See the clock', '', 'Rest now', () => app.rest(), { ic: 'clock' }),
      pick(at(S('look.vfx')), 'Effects', 'The planet and the light around it, the warp between places, waves where you click and the marks around buttons. Soft is lighter on the graphics card.', [['full', 'Full'], ['soft', 'Soft'], ['off', 'Off']], { words: 'vfx effects particles animation corners mesh sparks' }),
      flip(at(S('look.tube')), 'Old television', 'Fine lines and darker corners over the whole window, like a tube screen.', { words: 'crt scanlines' }),
    ]],
    ['Every colour', [...COLOURS.map(([k, n, say]) => colour(tint(k), n, say, { words: 'colour color text ' + k })),
      go('Put every colour back', 'Back to the theme as it comes.', 'Put back', () => { store.own.look.colors = {}; save(); changed('look'); again(); }, { ic: 'reload' })], 'A dot beside a colour means you changed it. Click the dot to put the theme\'s colour back. Each theme keeps its own changes.'],
    ['The menu', [menuOrder(), found('Order of the menu', 'Move the six words, or hide the ones you do not use.', 'sort reorder hide')]],
    ['Bars, widgets and lights', [
      colour(at('theme.accent'), 'First colour', 'For the bars, the widgets and your lights.', { words: 'accent theme' }), colour(at('theme.accent2'), 'Second colour', 'For anything with two colours.', { words: 'accent theme' }),
      flip(at(S('look.follow')), 'Take them from the sky', 'They change with the colours you pick for the sky.', { then: followSky, re: true }),
    ]],
    ['Small things', [flip(at('behavior.clock24'), '24-hour clock'), flip(at(S('look.memory')), 'Show the memory', 'A small number at the bottom: everything skyvaint utility uses right now.')]],
  ];
}
function menuOrder() {
  const box = el('<div class="list"></div>'), o = store.own.look, put = () => { save(); changed('look'); draw(); };
  const draw = () => { const l = [...o.order.filter((p) => NAMES[p]), ...Object.keys(NAMES).filter((p) => !o.order.includes(p))]; o.order = l; box.replaceChildren(...l.map((p, i) => { const off = o.hidden.includes(p); return row({ title: NAMES[p], text: off ? 'Not in the menu. Ctrl+K still opens it.' : '', cls: off ? 'slim dimmed' : 'slim', control: [iconButton('up', 'Higher', () => { if (i) { [l[i - 1], l[i]] = [l[i], l[i - 1]]; put(); } }), iconButton('down', 'Lower', () => { if (i < l.length - 1) { [l[i + 1], l[i]] = [l[i], l[i + 1]]; put(); } }), p === 'settings' ? el('<span class="gapper"></span>') : toggle(!off, (v) => { o.hidden = v ? o.hidden.filter((x) => x !== p) : [...o.hidden, p]; put(); }, `Show ${NAMES[p]}`)] }); })); };
  draw(); return box;
}
// One colour of the page: the theme's, or yours on top of it.
function tint(k) {
  const o = store.own.look, theme = () => (themeOf(o.theme) || THEMES.aurora).c[k];
  return { get: () => colours(o)[k], std: theme(), set: (v) => { const l = (o.colors ||= {}); if (!v || v === theme()) delete l[k]; else l[k] = v; save(); changed('look'); } };
}

function skyGroup() {
  const o = store.own.sky, pal = () => PALETTES[o.palette] || PALETTES.boreal, mine = () => (o.mine ||= [store.cfg.theme.accent, store.cfg.theme.accent2, store.cfg.theme.accent2]);
  const kinds = el('<div class="words" role="radiogroup" aria-label="Kind of sky"></div>'), draw = () => { for (const b of $$('button', kinds)) b.setAttribute('aria-checked', b.dataset.v === o.kind); for (const b of $$('button', tints)) b.setAttribute('aria-checked', b.dataset.v === o.palette); };
  for (const [k, n, say] of SKIES) { const b = el(`<button role="radio" data-v="${k}"><b>${esc(n)}</b><small>${esc(say)}</small></button>`); b.onclick = () => { set(S('sky.kind'), k); sound.play('toggle'); draw(); }; kinds.append(b); }
  const tints = el('<div class="words tints" role="radiogroup" aria-label="Colours"></div>');
  for (const [k, p] of Object.entries(PALETTES)) { const c = p.colors || mine(), b = el(`<button role="radio" data-v="${k}"><i style="background:linear-gradient(90deg,${c.map(esc).join(',')})"></i><b>${esc(k === 'theme' ? 'My own' : p.name)}</b></button>`); b.onclick = () => { set(S('sky.palette'), k); followSky(); sound.play('toggle'); again(); }; tints.append(b); } draw();
  const part = (i) => ({ get: () => mine()[i], set: (v) => { mine()[i] = v; save(); changed('sky'); followSky(); } });
  return [
    ['Aurora', [flip(at(S('look.aurora')), 'Show the aurora', 'Off: the background is pure black, and only the planet, its field and the stars move. On: the kind of sky chosen below.', { words: 'aurora background black sky' })]],
    ['Kind', [kinds, found('Kind of sky', SKIES.map((s) => s[1]).join(', '), 'aurora background wallpaper')]], ['Colours', [tints, found('Colours of the sky', Object.values(PALETTES).map((p) => p.name).join(', '), 'palette theme'), ...(o.palette === 'theme' ? [colour(part(0), 'First'), colour(part(1), 'Second'), colour(part(2), 'Third')] : [])]],
    ['How it moves', [
      range(at(S('sky.intensity')), 'Light', 'How bright the auroras are.', [0.3, 1.8, 0.05], pct), range(at(S('sky.speed')), 'Speed', '', [0.2, 2.5, 0.05], pct), range(at(S('sky.stars')), 'Stars', '', [0, 2, 0.05], pct), range(at(S('sky.glow')), 'Glow', 'Soft light around the brightest parts.', [0, 2, 0.05], pct),
      range(at(S('sky.vignette')), 'Darker corners', '', [0, 1.6, 0.05], pct), range(at(S('sky.react')), 'Moves with your music', 'Follows how loud this PC is playing. It never records anything.', [0, 1.5, 0.05], (v) => (v ? pct(v) : 'Off'), { words: 'audio reactive visualizer' }), flip(at(S('sky.form')), 'A shape for each word', 'The lights on the main menu gather into a globe, a controller, a clock and so on.'),
    ]],
    ['Quality', [
      pick(at(S('sky.quality')), 'Detail', 'Automatic lowers it by itself when frames come late.', [['auto', 'Automatic'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], { words: 'graphics performance lag' }),
      pick(at(S('sky.fps')), 'Frames', 'Fewer frames use less of the graphics card.', [[0, 'By itself, up to 120'], [999, 'Like the screen'], [60, '60'], [30, '30']], { words: 'fps hertz refresh' }), flip(at(S('sky.sharp')), 'Full sharpness', 'Draws every pixel of a 4K screen. Needs a strong graphics card.'),
    ]],
    ['See it', [go('Only the sky', 'Hides everything else until you press a key or click.', 'Show it', alone, { ic: 'eye' })]],
  ];
}
function alone() { document.body.classList.add('alone'); const back = (e) => { e.preventDefault(); e.stopImmediatePropagation(); document.body.classList.remove('alone'); for (const t of ['keydown', 'pointerdown']) removeEventListener(t, back, true); }; setTimeout(() => { for (const t of ['keydown', 'pointerdown']) addEventListener(t, back, true); }, 250); }

// ---- lights: everything OpenRGB can reach, with an effect, colours, and what happens while you play
let ledSeen = null; on('ledStatus', (m) => { ledSeen = m; if (root && now === 'lights' && !q) again(); });
const EFFECTS = [['theme', 'Theme colour'], ['static', 'One colour'], ['breathe', 'Breathing'], ['wave', 'Wave of two colours'], ['rainbow', 'Rainbow wave'], ['spectrum', 'Colour cycle'], ['comet', 'Comet'], ['fire', 'Fire'], ['stars', 'Starlight'], ['music', 'With the music'], ['police', 'Police'], ['off', 'Off']];
function lightsGroup() {
  const l = store.cfg.leds, A = (k) => at('leds.' + k, 'leds'); if (!ledSeen) say('ledStatus', { leds: l });
  const devs = (ledSeen && ledSeen.devices) || [], status = el('<div class="list"></div>');
  status.append(row({ title: !ledSeen ? 'Looking for OpenRGB…' : ledSeen.connected ? `OpenRGB found ${fmt.plural(devs.length, 'device')}` : 'OpenRGB is not answering',
    text: !ledSeen ? '' : ledSeen.connected ? (devs.length ? devs.map((d) => d.name).join(', ') : 'It runs, but it found nothing it can light. Plug the device in and click Look again.') : 'Open OpenRGB, go to the SDK Server tab and click Start Server. Tick "Start at login" in its settings so it is always there.',
    control: [button('Look again', () => { ledSeen = null; send('ledStatus', { leds: l }); again(); }, { quiet: true, ic: 'reload' })] }));
  const mode = l.mode || 'theme', two = ['wave', 'comet', 'stars', 'music'].includes(mode), one = ['static', 'breathe', 'fire'].includes(mode) || two;
  return [
    ['Your lights', [flip(A('enabled'), 'Lights follow skyvaint utility', 'Anything OpenRGB can reach: many keyboards, mice, headsets, fans, memory and LED strips with a USB controller.', { words: 'rgb led openrgb keyboard mouse strip' }), status]],
    ['Effect', [
      pick(A('mode'), 'Effect', '', EFFECTS, { re: true, words: 'rgb effect rainbow breathe music' }),
      ...(one && mode !== 'fire' ? [flip(A('followTheme'), 'Use your colours from Look', 'The first and second colours under Page → Bars, widgets and lights.', { re: true })] : []),
      ...(one && mode !== 'fire' && !l.followTheme ? [colour(A('color'), two ? 'First colour' : 'Colour'), ...(two ? [colour(A('color2'), 'Second colour')] : [])] : []),
      range(A('brightness'), 'Brightness', '', [0.05, 1, 0.05], pct), range(A('speed'), 'Speed', 'For the effects that move.', [0.1, 4, 0.1], pct),
      ...(mode === 'music' ? [range(A('sensitivity'), 'Sensitivity', 'Higher lights up more at the same volume. It only measures how loud the PC plays, nothing is recorded.', [0.3, 4, 0.1], (v) => v.toFixed(1) + '×')] : []),
      go('Flash them now', 'To see which devices answer.', 'Flash', () => send('ledFlash'), { ic: 'bulb' }),
    ]],
    ['While you play', [
      pick(A('whilePlaying'), 'While a game runs', '', [['keep', 'Keep the effect'], ['dim', 'Dimmer'], ['color', 'One colour'], ['off', 'Off']], { re: true }),
      ...(l.whilePlaying === 'color' ? [colour(A('playColor'), 'That colour')] : []), flip(A('launchFlash'), 'Flash when a game starts'),
    ]],
    ...(devs.length ? [['Each device', devs.map((d) => own(d.name, `${fmt.plural(d.leds, 'light')}${d.direct ? '' : ', may not take colours from other programs'}`, (done) => toggle((l.devices || {})[d.name] !== false, (v) => { (l.devices ||= {})[d.name] = v; save(); changed('leds'); done(); }, d.name), { cls: 'slim' }))]] : []),
    ['Connection', [words(A('host'), 'OpenRGB address', 'Only change it if OpenRGB runs on another PC.', '127.0.0.1'), words(A('port'), 'Port', '', '6742', { number: true })]],
  ];
}

let screens = []; on('screens', (m) => { screens = m.screens || []; if (root && now === 'start') again(); });
function startup() {
  if (!screens.length) say('screens'); const o = store.own.boot;
  return [
    ['The opening', [
      pick(at(S('boot.kind'), 'boot'), 'Opening', 'Any key skips it. It never plays when skyvaint utility wakes up after a game.', [['full', 'Full'], ['short', 'Short'], ['off', 'None']], { words: 'intro boot animation ps2' }),
      pick(at(S('boot.sound'), 'boot'), 'Its sound', 'Written for skyvaint utility and played live, or a file of yours.', [['built', 'skyvaint utility'], ['mine', 'My own'], ['off', 'None']], { re: true }),
      ...(o.sound === 'mine' ? [file(at('fx.introSound', 'boot'), 'Your sound file', 'Fades out as the menu settles.', 'audio', { off: 'Use the one from 3.x' })] : []), range(at(S('boot.volume'), 'boot'), 'Its volume', '', [0, 1, 0.05], pct),
      go('Play it now', '', 'Play', async () => { const { boot } = await import('../boot.js'); app.home(); setTimeout(() => { $('#home').hidden = true; document.body.classList.add('cold'); boot(o.kind === 'off' ? 'full' : o.kind, () => { document.body.classList.remove('cold'); import('../menu.js').then((m) => m.menu.show(true)); foot(); }); }, 650); }, { ic: 'play' }),
    ]],
    ['Its words', [
      words(at(S('boot.words'), 'boot'), 'The word', 'Shown as the auroras come up.', 'SKYVAINT'), words(at(S('boot.sub'), 'boot'), 'Under it', 'A minus sign alone leaves it out.', 'UTILITY'),
      pick(at(S('boot.style'), 'boot'), 'How it comes', '', [['mist', 'Out of mist'], ['rise', 'Rising'], ['type', 'Typed'], ['drop', 'Falling'], ['turn', 'Turning'], ['glitch', 'Broken signal']], { words: 'boot text animation' }),
    ]],
    ['When a game starts', [
      pick(at(S('launch.kind'), 'launch'), 'The way in', 'Full: Saturn, the dive, and lights around the game. Quick: the same, faster. Plain: only the name.', [['full', 'Full'], ['short', 'Quick'], ['plain', 'Plain']], { words: 'launch transition saturn orbs' }),
      flip(at(S('launch.ending'), 'launch'), 'The ending', 'When the game is ready more lights come in, everything goes black, the word shows and it fades into the game. Off goes straight to the game.', { words: 'launch transition black fade name orbs' }), words(at(S('launch.sign'), 'launch'), 'The word at the end', 'Empty shows none.', 'skyvaint'),
      flip(at(S('launch.streaks'), 'launch'), 'Streaks of light in the dive', ''), flip(at(S('launch.picture'), 'launch'), 'The game\'s banner behind it', ''),
      go('See it', 'Plays with no game behind it.', 'Play', () => import('../launch.js').then((m) => m.rehearse()), { ic: 'play' }),
    ]],
    ['With Windows', [
      pick({ get: () => (store.autostart ? (store.cfg.behavior.autostartMode === 'home' ? 'home' : 'hidden') : 'off'), set: (v) => { store.autostart = v !== 'off'; if (v !== 'off') set('behavior.autostartMode', v); send('setAutostart', { on: store.autostart }); } }, 'Start with Windows', 'In the tray it only keeps the bars, widgets and shortcuts running, with the page closed.', [['off', 'No'], ['hidden', 'In the tray'], ['home', 'Open']], { words: 'autostart boot login' }),
    ]],
    ['The window', [
      pick(at(S('start.window')), 'Opens', '', [['full', 'Full screen'], ['max', 'Maximised'], ['last', 'As I left it']]),
      pick(at('behavior.screen'), 'On which screen', screens.length > 1 ? `${screens.length} screens found.` : 'One screen found.', [['cursor', 'Where the mouse is'], ['primary', 'The main one'], ['last', 'The last one'], ...screens.map((s) => [s.name, s.label])], { many: 3, then: () => { const v = store.cfg.behavior.screen; if (v !== 'cursor' && v !== 'last') send('moveScreen', { to: v }); } }),
    ]],
  ];
}

// ---- sound: the real volume of this PC, the device it comes out of, and every program by itself
const EVENTS = { nav: ['Moving', 'nav'], confirm: ['Choosing', 'confirm'], back: ['Going back', 'back'], toggle: ['Switching', 'toggle'], open: ['Opening', 'open'], pick: ['Picking', 'pick'], star: ['Something is ready', 'star'], error: ['Something went wrong', 'error'], launch: ['Starting a game', 'launch'] };
let heard = null; on('audio', (m) => { heard = m; });
// Your own microphone, back in your headphones (HearMe.cs). Off at every start; only the volume and the microphone are kept.
let hear = { on: false, error: '' }; on('hear', (m) => { const was = `${hear.on}|${hear.error}`; hear = m; if (root && now === 'sound' && was !== `${m.on}|${m.error}`) again(); });
function hearRow() {
  const o = (store.cfg.sound.hear ||= { level: 1, mic: '' }), go = (yes) => { send('audio', { op: 'hear', on: yes, id: o.mic, level: o.level }); if (yes) for (const ms of [900, 3000, 8000]) setTimeout(() => send('audio', { op: 'hear' }), ms); };
  return own('Hear yourself', hear.error || (hear.on ? 'You hear your microphone now, also while you play. Nothing is recorded or sent.' : 'Plays your microphone back to you, live. Use headphones, or it echoes.'), () => {
    const mics = heard?.mic?.devices || [], l = [toggle(!!hear.on, (v) => { hear = { on: v, error: '' }; go(v); again(); }, 'Hear yourself')]; if (hear.on) l.unshift(slider(o.level, (v) => { o.level = v; save(); send('audio', { op: 'hear', level: v }); }, { min: 0, max: 2, step: 0.05, label: 'How loud you hear yourself' }), picker(o.mic, [['', 'The microphone Windows uses'], ...mics.map((x) => [x.id, x.name])], (v) => { o.mic = v; save(); go(true); }, 'Which microphone')); return l;
  }, { words: 'monitor sidetone microphone mic listen echo loopback headset' });
}
function soundGroup() {
  if (!quiet) send('audio', { op: 'hear' });
  const tell = (op, d) => send('audio', { op, ...d }); if (!quiet) { tell('watch', { on: true }); leave = () => tell('watch', { on: false }); }
  const pack = sound.engine ? Object.entries(sound.engine.PACKS).map(([k, p]) => [k, p.name]) : [[store.cfg.sound.pack, 'Loading']]; if (!sound.engine) sound.ready().then(() => root && now === 'sound' && !q && again());
  return [
    ['This PC', [pcSound(tell), hearRow(), found('Volume of this PC', 'The same one as in the taskbar.', 'sound louder quieter mute'), found('What sound plays through', 'Headphones, speakers or a screen.', 'output device'), found('Microphone', 'Its volume, mute and device.', 'input device')]],
    ['Each program', [mixer(tell), found('Volume of one program', 'A mixer with everything that is playing.', 'mixer app game spotify discord')], 'Only programs that are playing, or have played since they opened.'],
    ['skyvaint utility itself', [
      range(at('sound.master'), 'Volume', 'skyvaint Utility\'s own sounds. The PC volume above is separate.', [0, 1, 0.05], pct), pick(at('sound.pack'), 'Set of sounds', '', pack, { many: 2, then: () => { sound.apply(); sound.play('confirm'); } }),
      flip(at('sound.hover'), 'A tick when the mouse passes over things'), range(at('sound.echo'), 'Echo', '', [0, 1, 0.05], (v) => (v ? pct(v) : 'Off')), range(at('sound.pitch'), 'Higher or lower', '', [-12, 12, 1], (v) => (v > 0 ? '+' : '') + v), flip(at('sound.haptics'), 'Controller vibration'),
    ]],
    ['In the background', [
      range(at('sound.ambient'), 'Ambience', 'Starts as the startup ends and plays under the menu, like a console waiting for you. Stops when a game starts.', [0, 1, 0.05], (v) => (v ? pct(v) : 'Off'), { words: 'ambience music background' }),
      pick(at('sound.ambientKind'), 'What plays', 'Used when no file of yours is chosen below.', [['heaven', 'Heavenly'], ['console', 'Pads'], ['hum', 'Low hum']], { then: () => sound.apply() }),
      file(at('sound.ambientFile'), 'My own ambience', 'Any audio file you have the rights to. It fades in after the startup and loops while skyvaint utility is open.', 'audio', { words: 'custom music mp3 loop' }),
      range(at('sound.ambientFade'), 'Fade in', 'How slowly the ambience comes in.', [0, 12, 0.5], (v) => (v ? v + ' s' : 'At once')),
      own('The swell', 'A rising, shimmering chord when you move between places, longer when a game starts.', (done) => { const e = (store.cfg.sound.events ||= {}); return [iconButton('play', 'Listen', () => sound.swell(1)), toggle(e.swell !== false, (v) => { e.swell = v; save(); changed('sound'); done(); }, 'The swell')]; }, { words: 'transition whoosh launch' }),
    ]],
    ['One by one', Object.entries(EVENTS).map(([k, [n, ev]]) => own(n, '', (done) => { const s = store.cfg.sound, mine = (s.custom || {})[k], l = [iconButton('play', 'Listen', () => sound.play(ev)), button(mine ? 'Yours' : 'Built in', async () => { if (mine) { s.custom[k] = ''; save(); changed('sound'); return again(); } const f = await ask('pickFile', { kind: 'audio' }, { reply: 'filePicked', wait: 0 }); if (f.url) { (s.custom ||= {})[k] = f.url; save(); changed('sound'); again(); } }, { quiet: true, tip: mine ? 'Click to use the built-in one' : 'Click to use a file of yours' }), toggle((s.events || {})[k] !== false, (v) => { (s.events ||= {})[k] = v; save(); changed('sound'); done(); }, n)]; return l; }, { words: 'sound effect click', cls: 'slim' }))],
  ];
}
function pcSound(tell) {
  const box = el('<div class="list"></div>'), vol = slider(0, (value) => tell('level', { value }), { label: 'Volume of this PC', end: () => sound.play('nav') }), mic = slider(0, (value) => tell('micLevel', { value }), { label: 'Microphone' });
  const quiet = iconButton('sound', 'Mute', () => tell('mute', { on: !heard?.mute })), hush = iconButton('mic', 'Mute the microphone', () => tell('micMute', { on: !heard?.mic?.mute })), outs = el('<span></span>'), ins = el('<span></span>'), wait = el('<p class="empty">Asking Windows…</p>'); let was = '';
  const a = row({ title: 'Volume', text: 'The same one as in the taskbar.', control: [quiet, vol] }), b = row({ title: 'Plays through', control: outs }), c = row({ title: 'Microphone', control: [hush, mic] }), d = row({ title: 'Listens through', control: ins }); for (const n of [a, b, c, d]) n.hidden = true; box.append(wait, a, b, c, d);
  const paint = (m) => {
    if (!m) return; wait.hidden = true; a.hidden = b.hidden = !(m.outputs || []).length; c.hidden = d.hidden = !(m.mic && (m.mic.devices || []).length); if (a.hidden && c.hidden) { wait.hidden = false; wait.textContent = 'Windows has no sound device right now.'; }
    vol.set(m.level || 0); quiet.innerHTML = icon(m.mute ? 'mute' : 'sound'); quiet.classList.toggle('on', !!m.mute); if (m.mic) { mic.set(m.mic.level || 0); hush.classList.toggle('on', !!m.mic.mute); hush.title = m.mic.mute ? 'The microphone is off' : 'Mute the microphone'; }
    const sig = JSON.stringify([m.device, m.outputs, m.mic?.device, m.mic?.devices]); if (sig === was) return; was = sig;
    outs.replaceChildren(picker(m.device, (m.outputs || []).map((x) => [x.id, x.name]), (id) => tell('device', { id }), 'Plays through')); ins.replaceChildren(picker(m.mic?.device, (m.mic?.devices || []).map((x) => [x.id, x.name]), (id) => tell('micDevice', { id }), 'Listens through'));
  };
  paint(heard); return live(box, 'audio', paint);
}
function mixer(tell) {
  const box = el('<div class="list"><p class="empty">Nothing is playing.</p></div>'), rows = new Map();
  const paint = (m) => {
    if (!m) return; const l = m.apps || []; $('.empty', box).hidden = !!l.length; $('.empty', box).textContent = m.appsWhy || 'Nothing is playing.'; for (const [k, r] of rows) if (!l.some((x) => x.key === k)) { r.node.remove(); rows.delete(k); }
    for (const x of l) {
      let r = rows.get(x.key); if (!r) { r = { s: slider(x.level, (level) => tell('app', { key: x.key, level }), { label: x.name }) }; r.b = iconButton('sound', 'Mute', () => tell('app', { key: x.key, mute: !r.mute })); r.node = row({ title: x.name, cls: 'slim', lead: x.icon ? `<img class="mini" src="${esc(x.icon)}" alt="">` : '', control: [r.b, r.s] }); rows.set(x.key, r); box.append(r.node); }
      r.mute = x.mute; r.s.set(x.level); r.b.innerHTML = icon(x.mute ? 'mute' : 'sound'); r.b.classList.toggle('on', !!x.mute);
    }
  };
  paint(heard); return live(box, 'audio', paint);
}

function games() {
  const r = store.cfg.roblox.accounts || [], gone = library.all().filter((x) => x.hidden);
  return [
    ['When a game starts', [
      pick({ get: () => (store.cfg.behavior.afterLaunch === 'stay' ? 'stay' : 'hidden'), set: (v) => set('behavior.afterLaunch', v), std: 'hidden' }, 'skyvaint utility', 'Closing the page gives its memory back to the game.', [['hidden', 'Closes to the tray'], ['stay', 'Stays open']], { words: 'minimise hide after launch' }),
      flip(at('behavior.waitForGame'), 'Wait for the game\'s window', 'The starting screen stays until the game is really there.', { re: true }), ...(store.cfg.behavior.waitForGame ? [range(at('behavior.launchWait'), 'Wait at most', '', [15, 300, 15], (v) => v + ' s'), range(at('behavior.launchSettle'), 'Then stay for', 'While the game settles behind it.', [0, 8, 0.5], (v) => v + ' s')] : []),
      flip(at('behavior.holdFront'), 'Keep the game in front', 'Brings it back if another window pops up over it in the first seconds.'), flip(at('behavior.promptAccount'), 'Ask which account', 'Before every Epic, Steam and Roblox game. Roblox also asks for the avatar and the private server link. Off uses the last ones.', { re: true, words: 'prompt choose account avatar outfit private server' }),
      ...(store.cfg.behavior.promptAccount !== false ? [flip({ get: () => store.cfg.behavior.promptOne !== false, set: (v) => set('behavior.promptOne', v), std: true }, 'Even with only one account', 'Off asks only when there is more than one to choose from.')] : []),
    ]],
    ['When it closes', [pick(at('behavior.onGameExit'), 'Come back', 'Only for games started from here.', [['home', 'Open skyvaint utility'], ['none', 'Stay in the tray']])]],
    ['The shelf', [
      flip(at(S('games.hero'), 'games'), 'The game\'s art behind the shelf'), range(at(S('games.size'), 'games'), 'Size of the covers', '', [0.7, 1.5, 0.05], pct),
      go('Look for new games', 'Steam, Epic, GOG, EA, Ubisoft, Battle.net, Roblox and your emulators.', 'Look now', () => { send('rescan'); toast('Looking for new games'); }, { ic: 'reload', words: 'scan library' }),
      ...(gone.length ? [go('Hidden games', gone.map((x) => x.name).join(', '), 'Show them again', () => { for (const x of gone) x.ref.hidden = false; save(); changed('games'); again(); })] : []),
    ]],
    ['Roblox', [
      flip(at('roblox.multiInstance'), 'More than one at a time', 'Lets several accounts play at once.', { words: 'multi instance' }), range(at('roblox.launchDelay'), 'Between two accounts', 'Roblox needs a moment before the next one opens.', [2, 20, 1], (v) => v + ' s', { when: () => r.length > 1 || true }),
      flip(at('updates.roblox'), 'Keep Roblox up to date', 'In the background, never while it is open.'),
    ]],
  ];
}
function accountGroup() {
  const part = (kind, name, hint) => {
    const box = el('<div class="list"></div>'), l = accounts[kind](); box.append(...(l.length ? l.map((a) => { const b = iconButton('dots', 'Options', (n) => manage(kind, a, n)), r = row({ title: nameOf[kind](a), text: about[kind](a), cls: 'slim', lead: face({ name: nameOf[kind](a), img: picOf[kind](a) }), control: b }); r.oncontextmenu = () => manage(kind, a, b); return r; }) : [el(`<p class="empty">${esc(hint)}</p>`)]));
    const what = `Add ${/^[AE]/.test(name) ? 'an' : 'a'} ${name} account`; box.append(button(what, (n) => addAccount[kind](n), { ic: 'plus', quiet: true })); return [name, [box, found(what, hint, 'sign in login switch')]];
  };
  return [part('epic', 'Epic', 'Save each Epic account once. After that a game starts as whoever you choose.'), part('riot', 'Riot', 'Save each Riot account once, signed in with "Stay signed in" ticked. After that VALORANT or League starts as whoever you choose.'), part('steam', 'Steam', 'Steam remembers these itself. Sign in once with "Remember me" ticked.'), part('roblox', 'Roblox', 'Each account keeps its own sign-in, so switching never signs you out.')];
}

// skyvaint as the browser Windows uses. What it says is what Windows says, asked again whenever you come back to this window.
const links = { m: null, bad: false };
function everyLink() {
  const say = () => { const m = links.m; return !m ? (links.bad ? 'Windows did not answer.' : 'A link you click in another program opens skyvaint utility on the whole screen, in its Browser.') : m.mine ? 'A link you click in any program opens here, on the whole screen, in the Browser.' : `A link you click in another program opens skyvaint utility on the whole screen, in its Browser.${m.now ? ` Now they go to ${m.now}.` : ''}`; };
  return own('Open every link here', say, () => {
    const b = button('Choose it in Windows', () => run('set'), { ic: 'globe' }), more = iconButton('dots', 'More', (n) => menu(n, [{ icon: 'gear', label: 'All default apps', sub: 'To give links to another browser', run: () => run('other') }, { icon: 'x', label: 'Take skyvaint off Windows\u2019 list', off: !links.m?.listed || links.m?.mine, run: () => run('remove') }], { side: 'left' }));
    const draw = () => { const m = links.m, r = b.closest('.row'), t = [...(r?.querySelectorAll('.sub') || [])][0]; if (t) t.textContent = say(); b.innerHTML = m?.mine ? `${icon('check')}<span>Links open here</span>` : `${icon('globe')}<span>Choose it in Windows</span>`; };
    const run = async (op) => { const m = await ask('webDefault', { op }, { wait: 8000 }).catch(() => null); links.bad = !m; if (op !== 'state' && m && !m.ok) toast(m.error, 'bad'); else if (op === 'remove' && m) toast('Off the list', 'good'); if (m) { if (links.m && !links.m.mine && m.mine) { sound.play('star'); toast('Links open in skyvaint utility now', 'good'); } links.m = m; } draw(); };
    if (!quiet) { setTimeout(() => run('state')); const back = () => { if (!b.isConnected) return removeEventListener('focus', back); run('state'); }; setTimeout(() => addEventListener('focus', back), 500); } return [b, more];
  }, { words: 'default browser standard main windows http links chrome edge opera' });
}
function browser() {
  const o = store.own.browser, B = (k) => at(S('browser.' + k), 'browser'), m = () => import('./browser.js');
  const engines = { google: 'Google', duckduckgo: 'DuckDuckGo', bing: 'Bing', brave: 'Brave Search', startpage: 'Startpage', ecosia: 'Ecosia' };
  return [
    ['Links from other programs', [everyLink()], 'Windows lets only you choose this, on its own page: press Set default at the top there. Changing back works the same way.'],
    ['Coming from another browser', [go('Bring your things over', 'Bookmarks, history, open tabs and the search engine from Opera, Chrome, Edge, Brave, Vivaldi or Firefox. Your old browser stays as it is.', 'Choose', async () => (await m()).bring(), { ic: 'import', words: 'import opera chrome edge firefox passwords bookmarks' })]],
    ['Searching', [
      pick({ get: () => (engines[o.search] ? o.search : 'own'), set: (v) => set(S('browser.search'), v === 'own' ? (String(o.search).includes('%s') ? o.search : 'https://example.com/search?q=%s') : v, 'browser'), std: 'google' }, 'Search with', '', [...Object.entries(engines), ['own', 'Another one']], { re: true }),
      ...(engines[o.search] ? [] : [words(B('search'), 'Its address', 'Put %s where the words go.', 'https://…?q=%s')]), flip(B('suggest'), 'Ideas while you type', 'What you type goes to the search engine as you type it. Off only looks in your own history and bookmarks.'),
    ]],
    ['Tabs', [
      pick(B('newTab'), 'A new tab shows', '', [['sky', 'Your pins, over the sky'], ['home', 'A page of mine']], { re: true }), ...(o.newTab === 'home' ? [words(B('home'), 'That page', '', 'https://')] : []),
      flip(B('restore'), 'Open last time\'s tabs', 'They only load when you go to them.'), go('How it looks', 'Tabs on top or at the side, the bookmarks bar, colours, and the new tab page.', 'Customise', () => app.go('browser', 'look'), { ic: 'wand', words: 'theme colour color bookmarks bar tabs top left opera background' }), pick(B('sleepAfter'), 'Let unused tabs sleep after', 'A sleeping tab uses almost no memory and wakes where you left it.', [[10, '10 minutes'], [30, '30 minutes'], [60, 'An hour'], [180, '3 hours'], [0, 'Never']], { words: 'memory ram suspend' }),
    ]],
    ['Pages', [
      pick(B('dark'), 'Dark pages', 'Asks every site for its dark version.', [['site', 'Like Windows'], ['dark', 'Always'], ['light', 'Never']]), range(B('scale'), 'Size of pages', 'For sites where you never changed it.', [0.5, 2, 0.1], pct, { words: 'zoom' }),
      flip(B('autoplay'), 'Videos may start by themselves'), pick(B('popups'), 'Windows a page opens', '', [['tab', 'As a tab'], ['ask', 'Ask'], ['no', 'Never']], { words: 'popup pop-up' }),
    ]],
    ['Signing in', [
      ...(o.mails || []).map((x) => row({ title: x, text: Object.entries(o.mailSites || {}).filter((e) => e[1] === x).map((e) => e[0]).join(', ') || 'Not used on a site yet', cls: 'slim', control: iconButton('trash', 'Remove', () => { o.mails = o.mails.filter((y) => y !== x); for (const k in o.mailSites) if (o.mailSites[k] === x) delete o.mailSites[k]; save(); again(); }) })),
      go('Add an email address', 'Choose it once on a site (More, Fill in my email) and it goes in by itself there.', 'Add', async () => { if (await (await m()).addMail()) again(); }, { ic: 'plus', words: 'mail login account' }),
      flip(B('stay'), 'Stay signed in', 'Sign-ins that would end when the window closes last 30 days. Leave it off on a PC you share.', { words: 'cookies logged in remember' }),
    ]],
    ['Privacy', [
      pick(B('tracking'), 'Block trackers', 'Strict blocks the most, and now and then breaks a site.', [['off', 'No'], ['basic', 'Basic'], ['balanced', 'Balanced'], ['strict', 'Strict']], { words: 'ads tracking prevention' }), flip(B('passwords'), 'Offer to keep passwords', 'Kept by the engine on this PC, locked to your Windows sign-in.'), flip(B('autofill'), 'Fill in forms', 'Names and addresses you typed before.'),
      go('Clear what it remembers', 'Choose between history, cookies, files kept for speed and downloads.', 'Clear', async () => (await m()).clear(), { words: 'cache cookies history delete' }),
    ]],
    ['Downloads', [file(B('downloads'), 'Where they go', o.downloads || 'Your Downloads folder.', 'folder', { off: 'Use the Downloads folder' }), flip(B('askWhere'), 'Ask every time')]],
    ['Extensions', [extensions(), found('Extensions', 'Add one from a folder.', 'addon ublock adblock')], 'For extensions unpacked in a folder, such as uBlock Origin Lite. The store itself does not work in an embedded browser.'],
  ];
}
function extensions() {
  const box = el('<div class="list"></div>'), draw = (m = {}) => {
    const l = m.items || []; box.replaceChildren(...l.map((x) => row({ title: x.name, text: x.error || x.path || '', cls: 'slim', control: [toggle(x.on !== false, (v) => send('webExtension', { op: 'on', id: x.id, on: v }), x.name), iconButton('trash', 'Remove', async () => { if (await confirm(`Remove ${x.name}?`, 'Its folder stays where it is.', 'Remove it')) send('webExtension', { op: 'remove', id: x.id }); })] })),
      button('Add from a folder', async () => { const f = await ask('pickFile', { kind: 'folder' }, { reply: 'filePicked', wait: 0 }); if (f.path) send('webExtension', { op: 'add', path: f.path }); }, { ic: 'plus', quiet: true }));
  }; draw(); say('webExtension', { op: 'list' }); return live(box, 'webExtension', (m) => { if (m.error) toast(m.error, 'bad'); draw(m); });
}

function work() {
  const w = store.work; if (!w) { loadWork().then(() => root && now === 'work' && again()); return [['Work', [el('<p class="empty">Opening your work…</p>')]]]; }
  const W = (k, std) => of(w, k, std, saveWork), coins = ['USD', 'EUR', 'GBP', 'BRL', 'CAD', 'AUD', 'MXN', 'PLN', 'TRY', 'JPY'], folders = el('<div class="list"></div>');
  const draw = () => folders.replaceChildren(...w.folders.map((p, i) => row({ title: p.split(/[\\/]/).filter(Boolean).pop(), text: p, cls: 'slim', control: iconButton('x', 'Take it off the list', () => { w.folders.splice(i, 1); saveWork(); draw(); }) })), button('Add a folder', async () => { const f = await ask('pickFile', { kind: 'folder' }, { reply: 'filePicked', wait: 0 }); if (f.path && !w.folders.includes(f.path)) { w.folders.push(f.path); saveWork(); draw(); } }, { ic: 'plus', quiet: true })); draw();
  return [
    ['Money', [
      words(W('rate', 25), 'Your hour costs', 'Used when a client or a project has no price of its own.', '25', { number: true, unit: w.currency }), pick(W('currency', 'USD'), 'Money in', '', coins.map((c) => [c, c]), { re: true }),
      pick(W('devex', 0.0038), 'Robux are worth', 'What Roblox pays when you cash out.', [[0.0038, '$0.0038 each, the usual rate'], [0.0035, '$0.0035, earned before 5 September 2025'], [0.0054, '$0.0054, players in the U.S. over 18']], { words: 'devex developer exchange' }),
    ]],
    ['Time', [
      range(W('goal', 4), 'Hours a day you aim for', 'Drawn as a line over your week.', [0, 12, 0.5], (v) => (v ? `${v} h` : 'None')), pick(W('week', 1), 'The week starts on', '', [[1, 'Monday'], [0, 'Sunday']]),
      range(W('focusLen', 25), 'A focus session lasts', 'Work → Focus. The tray tells you when it is over, even with skyvaint utility hidden.', [5, 120, 5], (v) => `${v} min`, { words: 'pomodoro focus' }),
      range(W('breakLen', 5), 'The break after it', '', [1, 30, 1], (v) => `${v} min`, { words: 'pomodoro break' }),
      flip(W('focusStop', false), 'Stop the timer when a focus session ends', 'Otherwise the timer keeps counting through the break.', { words: 'pomodoro' }),
      flip(of(w.auto, 'on', false, () => { saveWork(); send('autoTrack', { on: w.auto.on, apps: w.auto.apps }); }), 'Count programs by itself', 'Adds up the time Studio, VS Code and the ones you name are in front. Only the program\'s name and the minutes are kept.', { re: true, words: 'automatic tracking' }),
      ...(w.auto.on ? [words({ get: () => w.auto.apps.join(', '), set: (v) => { w.auto.apps = v.split(',').map((x) => x.trim()).filter(Boolean); saveWork(); send('autoTrack', { on: true, apps: w.auto.apps }); } }, 'Which programs', 'Their names without .exe, with commas between.', 'RobloxStudioBeta, Code')] : []),
    ]],
    ['Folders to read code from', [folders, found('Folders to read code from', 'What Work, Code may open.', 'project')], 'Only these, and your projects\' own folders, can be opened in Work, Code.'],
    ['Terminal', [
      pick(at(S('console.shell'), 'console'), 'A new one opens', '', [['powershell', 'PowerShell'], ['cmd', 'Command Prompt'], ['bash', 'Git Bash'], ['wsl', 'Linux (WSL)']], { many: 3, words: 'terminal console shell' }), range(at(S('console.size'), 'console'), 'Size of its text', '', [0.75, 1.4, 0.05], pct),
    ]],
  ];
}

function memory() {
  const M = (k) => at(S('mem.' + k), 'mem'), box = el('<div class="parts"><b class="big num">…</b><div class="stack"></div><div class="facts"></div></div>'); if (!quiet) { send('memoryNow', { detail: true }); const t = setInterval(() => { if (!document.hidden) send('memoryNow', { detail: true }); }, 3000); leave = () => clearInterval(t); }
  live(box, 'memory', (m) => {
    const lim = m.limit || store.own.mem.limit, l = (m.parts || []).filter((x) => x.mb > 0), top = Math.max(lim, m.mb); $('.big', box).innerHTML = `${m.mb} MB<small>of ${lim} MB</small>`; $('.big', box).classList.toggle('warn', m.mb > lim);
    $('.stack', box).innerHTML = l.map((x, i) => `<i style="flex:${x.mb / top};opacity:${1 - i * 0.14}" title="${esc(x.name)}: ${x.mb} MB"></i>`).join('') + `<u style="flex:${Math.max(0, top - m.mb) / top}"></u>`; $('.facts', box).innerHTML = l.map((x) => `<div><span>${esc(x.name)}</span><b class="num">${x.mb} MB</b></div>`).join('');
  });
  return [
    ['Right now', [box, found('What uses the memory', 'Every part of skyvaint utility, with its number.', 'ram usage')], 'Everything skyvaint utility runs is counted: this page, the browser\'s tabs, the bars and the widgets. Programs it started are not.'],
    ['Keeping it low', [
      range(M('limit'), 'Try to stay under', 'Above it, tabs you are not using go to sleep first, then pictures are let go.', [250, 2000, 50], (v) => v + ' MB', { words: 'ram limit' }), flip(M('auto'), 'Do it by itself', 'Off only shows the number.'),
      pick(M('onPlay'), 'While you play', 'Closing the page leaves only the tray, the bars and the widgets.', [['close', 'Close the page'], ['sleep', 'Let it sleep'], ['keep', 'Change nothing']]), pick(M('tray'), 'In the tray', 'How long the page stays ready after you hide it.', [[0, 'Close at once'], [20, '20 seconds'], [300, '5 minutes'], [-1, 'Keep it']]),
      go('Let go of what it can, now', '', 'Free it up', () => { send('trimMemory'); setTimeout(() => send('memoryNow', { detail: true }), 900); }, { words: 'trim clean' }),
    ]],
    ['Graphics', [
      pick(M('gpu'), 'Which graphics card', 'The one in the processor leaves the other free for games. Changes when skyvaint utility opens again.', [['auto', 'Windows decides'], ['saving', 'The one in the processor'], ['fast', 'The fast one']], { many: 3, words: 'gpu dgpu nvidia amd' }),
      go('Something looks wrong', 'Opens skyvaint utility without the graphics card until you turn it off again.', 'Safe graphics', async () => { if (await confirm('Open with safe graphics?', 'skyvaint utility closes and opens again. The sky will be slower, but black or flickering windows go away.', 'Do it', false)) send('safeGraphics', { on: true }); }, { words: 'black screen flicker' }),
    ]],
  ];
}

// Every size Windows asks an .ico for, drawn here because the page reads any picture (SVG and WebP too). Each size is
// scaled down in halves from the largest, and the small ones get a light sharpening, where scaling makes edges soft.
const ICO = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
async function iconFrames(url) {
  if (!url) throw new Error('no picture');
  const img = new Image(); img.crossOrigin = 'anonymous'; img.src = url; await img.decode();
  const big = Math.max(img.naturalWidth || 256, img.naturalHeight || 256, 256), k = 256 / big;
  let src = document.createElement('canvas'); src.width = src.height = 512;
  const w = (img.naturalWidth || 256) * k * 2, h = (img.naturalHeight || 256) * k * 2, g0 = src.getContext('2d');
  g0.imageSmoothingQuality = 'high'; g0.drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h);
  const frames = [];
  for (const size of [...ICO].reverse()) {
    while (src.width / 2 >= size * 2) { const half = document.createElement('canvas'); half.width = half.height = src.width / 2; const g = half.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, half.width, half.height); src = half; }
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: size <= 32 });
    g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, size, size);
    if (size <= 32) sharpen(g, size, size <= 20 ? 0.5 : 0.35);
    frames.push({ size, png: c.toDataURL('image/png') });
  }
  return { frames, url };
}
function sharpen(g, n, amount) {
  const d = g.getImageData(0, 0, n, n), a = d.data, o = new Uint8ClampedArray(a);
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = (y * n + x) * 4; if (!a[i + 3]) continue;
    for (let c = 0; c < 3; c++) { const blur = (a[i - 4 + c] + a[i + 4 + c] + a[i - n * 4 + c] + a[i + n * 4 + c]) / 4; o[i + c] = a[i + c] + amount * (a[i + c] - blur); }
  }
  g.putImageData(new ImageData(o, n, n), 0, 0);
}
let news = null, info = null; on('updates', (m) => { news = m; if (root && now === 'system') again(); }); on('aboutInfo', (m) => { info = m; if (root && now === 'system') again(); }); let iconUrl = ''; on('appIcon', (m) => { iconUrl = m.url || ''; if (m.error) toast(m.error, 'bad'); if (m.set) { Object.assign((store.cfg.appIcon ||= {}), m.set); save(); } if (root && now === 'system') again(); });
function system() {
  if (!news) say('updatesState'); if (!info) say('aboutInfo'); if (!iconUrl) say('appIcon'); const L = news?.latest, i = info || {}, ic = (store.cfg.appIcon ||= {});
  return [
    ['You', [words(at('profile.name'), 'Your name', '', 'Player', { then: () => changed('look') }), file(at('profile.avatar'), 'Your picture', '', 'image', { off: 'Use the first letter', then: () => changed('look') })]],
    ['skyvaint Utility\'s icon', [
      own('Icon', 'Any picture. skyvaint utility turns it into a real .ico with every size Windows uses, for the window, the taskbar, the tray and the bars.', () => [iconUrl ? el(`<img class="mini big" src="${esc(iconUrl)}" alt="">`) : el('<span></span>'), button('Choose a picture', async () => { const f = await ask('pickFile', { kind: 'image' }, { reply: 'filePicked', wait: 0 }); if (f.url || f.path) { toast('Making the icon'); send('iconFrom', await iconFrames(f.url).catch(() => ({ url: f.url, path: f.path }))); } }), ...(ic.style === 'ico' || ic.style === 'image' ? [iconButton('x', 'Use the built-in one', () => { ic.style = 'bolt'; save(); send('appIcon'); })] : [])], { words: 'png ico logo' }),
      go('Use it on my shortcuts', 'On the desktop, in the Start menu and on the taskbar.', 'Apply', () => send('applyIconToShortcuts')),
    ]],
    ['Keys that work anywhere', [keys(at('behavior.hotkeyShow'), 'Show or hide skyvaint utility', '', { words: 'hotkey shortcut' }), keys(at('behavior.hotkeyMenu'), 'Open the main menu', '', { none: true, words: 'hotkey shortcut' })]],
    ['Getting around', [flip(at(S('look.rail'), 'look'), 'The orbit down the side', 'Back, Menu, Quit and a moon for every place. Move the mouse to it to see the names.', { words: 'side rail lateral sidebar exit back' })], 'Keys: F7 goes one step back, F9 to the main menu, F10 hides, Ctrl+Q quits. They work inside web pages too, where Escape twice also leaves. On a controller, hold \u25cb or B. Change the keys under Keys.'],
    ['Closing', [pick(at('behavior.closeAction'), 'The X button', 'In the tray, bars, widgets and shortcuts keep working.', [['hidden', 'Goes to the tray'], ['ask', 'Asks'], ['quit', 'Quits']]), pick(at('behavior.escape'), 'Escape on the main menu', 'Everywhere else Escape goes one step back first. M on the main menu always shows Rest, Start again and Quit.', [['hidden', 'Goes to the tray'], ['ask', 'Asks']])]],
    ['New versions', [
      own('This is version ' + (store.version || news?.current || '?'), () => (!news ? 'Looking…' : news.checking ? 'Looking for a newer one…' : news.error ? news.error : L ? (L.newer ? `Version ${L.version} is out.` : 'The newest one.') + (news.checkedAt ? ` Looked ${fmt.ago(news.checkedAt)}.` : '') : 'Not looked yet.'), () => [button('Look now', () => send('checkUpdates')), button(L?.newer ? 'Install it' : 'All versions', () => app.go('extras', 'fix'), { main: !!L?.newer, quiet: !L?.newer })], { words: 'update' }),
      flip(at('updates.auto'), 'Look by itself', 'Every few hours, on GitHub.'), flip(at('updates.notify'), 'Tell me when there is one'), flip(at('updates.beta'), 'Also early versions', 'They may have rough edges.', { words: 'beta prerelease' }),
    ]],
    ['Your data', [
      own('Everything is in one folder', i.folder || 'Beside the program.', () => button('Open it', () => send('openBackups', { what: 'data' }), { ic: 'folder' }), { words: 'data folder settings file' }),
      go('Back up now', i.backup ? `The last one is from ${fmt.ago(i.backup)}. One is kept for every day you change something.` : 'A copy of your settings, work and accounts.', 'Back up', () => { send('backupNow'); setTimeout(() => send('aboutInfo'), 800); }), go('Put a backup back', 'See what is inside each one first.', 'Choose', () => app.go('extras', 'fix')),
      ...((i.old || []).length ? [go('Bring in my 3.x data again', 'Copies your games, accounts, bars, playtime and pictures from 3.x once more, for when you kept using 3.x after skyvaint utility copied them. Your skyvaint utility themes, colours and Work stay. What it replaces is kept in backups.', 'Copy again', async () => { if (await confirm('Copy your 3.x data in again?', 'skyvaint utility restarts and copies it. Games, accounts, bars, playtime and pictures come from 3.x; themes, colours, lights and Work stay as they are now. The files it replaces go to the backups folder, nothing is deleted.', 'Copy and restart', false)) send('importAgain'); }, { words: 'import old settings again 3.x' })] : []),
      ...((i.old || []).length ? [go('Old copies from 3.x', `${fmt.size(i.old.reduce((n, x) => n + x.size, 0))} in AppData. skyvaint utility copied what it needed and does not use them any more.`, 'Move to the Recycle Bin', async () => { if (await confirm('Move the old copies to the Recycle Bin?', i.old.map((x) => x.path).join('\n') + '\n\nVersion 3.x would start empty after this. You can still put them back from the Recycle Bin.', 'Move them')) send('dropOld'); }, { danger: true })] : []),
    ]],
    ['About', [el(`<div class="facts about"><div><span>skyvaint utility</span><b>${esc(store.version || '')}</b></div>${i.engine ? `<div><span>Page engine</span><b>WebView2 ${esc(i.engine)}</b></div>` : ''}${i.dotnet ? `<div><span>.NET</span><b>${esc(i.dotnet)}</b></div>` : ''}${(i.gpus || []).map((g) => `<div><span>Graphics</span><b>${esc(g)}</b></div>`).join('')}${i.os ? `<div><span>Windows</span><b>${esc(i.os)}</b></div>` : ''}</div>`)]],
  ];
}

// ---------------------------------------------------------------- the page
const settings = {
  frame: null,
  open(place, { view, ...args } = {}) {
    root = place; this.frame = frame(root, { title: 'Settings', home: () => app.home(), views: [['all', '']], onView: () => {} }); $('.views', root).remove(); const f = this.frame;
    f.body.classList.add('set'); f.body.append(el(`<nav class="groups"><label class="field">${icon('search')}<input type="search" placeholder="Find a setting" spellcheck="false" aria-label="Find a setting"></label><div class="glist" role="tablist"></div></nav>`), el('<div class="scroll gmain"></div>'));
    list = $('.glist', root); main = $('.gmain', root); find = $('input', root); q = '';
    for (const g of GROUPS.filter(shown)) { if (!g.length) { list.append(el('<i class="gap"></i>')); continue; } const b = el(`<button role="tab" data-g="${g[0]}">${esc(g[1])}</button>`); b.onclick = () => { if (q) { q = find.value = ''; } if (now !== g[0]) sound.play('toggle'); show(g[0]); }; list.append(b); }
    find.oninput = debounce(() => { q = find.value.trim(); q ? search() : show(now); }, 60); offs = [watch('accounts', () => now === 'accounts' && !q && again()), watch('bars', () => now === 'bars' && !q && !busy() && again()), watch('widgets', () => now === 'widgets' && !q && !busy() && again())];
    show(real.some((g) => g[0] === view) ? view : store.own.settings.group || 'look', args);
  },
  close() { leave?.(); leave = null; offs.forEach((x) => x()); offs = []; root = main = list = null; delete document.body.dataset.view; save(); },
  goto(view, args = {}) { if (!root) return; q = find.value = ''; show(real.some((g) => g[0] === view) ? view : now, args); },
  action(a) {
    if (a === 'back' && q) { q = find.value = ''; show(now); return true; } if (a === 'back' && desk.back(now)) { again(); return true; } if (a === 'search' || a === 'alt') { find.focus(); find.select(); return true; }
    if (a === 'prev' || a === 'next') { const i = real.findIndex((g) => g[0] === now); sound.play('toggle'); show(real[(i + (a === 'next' ? 1 : -1) + real.length) % real.length][0]); return true; } return false;
  },
  hints: () => [['search', 'Find'], ['prev', ''], ['next', 'Group'], ['back', q ? 'Clear' : 'Menu']],
};
export default settings;
// While a slider or a colour is being dragged the page must stay as it is.
const busy = () => main && (main.querySelector('input[type=range]:active, input[type=color]:focus') || layers.length);

function show(k, args = {}) {
  lk.leaveMaker(); leave?.(); leave = null; const same = now === k; now = k; store.own.settings.group = k; document.body.dataset.view = k; for (const b of $$('button', list)) { const yes = b.dataset.g === k; b.classList.toggle('on', yes); b.setAttribute('aria-selected', yes); }
  const g = group(k); desk.opened(args); const box = el('<div class="gin"></div>'); sections(g[3](again), box, again); main.replaceChildren(box); if (!same) main.scrollTop = 0; foot();
  if (args.find) setTimeout(() => { const r = $$('.row', main).find((n) => n.dataset.t === args.find); if (r) { r.scrollIntoView({ block: 'center' }); r.classList.add('look'); (r.querySelector('.ctl button, .ctl input, .ctl select') || r).focus?.(); setTimeout(() => r.classList.remove('look'), 2400); } }, 80);
}
// Draws the open group again, without moving it under your hand.
function again() {
  if (!main) return; if (q) return search(); const y = main.scrollTop, f = document.activeElement?.closest?.('.row')?.dataset?.t; show(now); main.scrollTop = y; if (f) $$('.row', main).find((n) => n.dataset.t === f)?.querySelector('.ctl button, .ctl input, .ctl select')?.focus({ preventScroll: true });
}
const icon2 = (n) => el(`<span class="dim">${icon(n)}</span>`);
function everything() { quiet = true; try { return real.map((g) => [g, g[3](again)]); } finally { quiet = false; } }
function search() {
  const ask = q.toLowerCase().split(/\s+/), fits = (s, head, g) => { const t = `${s.title} ${typeof s.text === 'function' ? '' : s.text || ''} ${s.words || ''} ${(s.options || []).map((o) => o[1]).join(' ')} ${head} ${g[1]}`.toLowerCase(); return ask.every((w) => t.includes(w)); };
  const good = (s) => { const t = s.title.toLowerCase(); return (t.startsWith(ask[0]) ? 4 : t.includes(ask[0]) ? 3 : (s.words || '').includes(ask[0]) ? 2 : 1) + (s.jump ? 0.5 : 0); }, box = el('<div class="gin"></div>'), hits = []; for (const b of $$('button', list)) b.classList.remove('on');
  for (const [g, parts] of everything()) for (const [head, rows] of parts) { const l = rows.filter((s) => s && !(s instanceof Node) && s.title && fits(s, head, g)).sort((a, b) => good(b) - good(a)); if (l.length) hits.push([good(l[0]), g, head, l]); }
  const n = hits.length; for (const [, g, head, l] of hits.sort((a, b) => b[0] - a[0])) { const h = el(`<h3 class="group"><button>${esc(g[1])}</button><small>${esc(head)}</small></h3>`); $('button', h).onclick = () => { q = find.value = ''; show(g[0]); }; box.append(h, ...l.map((s) => (s.jump ? row({ title: s.title, text: s.text, control: icon2('next'), run: () => { q = find.value = ''; show(g[0]); } }) : line(s, again)))); }
  if (!n) box.append(el(`<p class="empty"><b>Nothing called "${esc(q)}"</b>Try another word, or look through the groups.</p>`)); main.replaceChildren(box); main.scrollTop = 0; foot();
}
// For the finder: every setting there is, without drawing any.
export async function index() { await Promise.all([loadWork(), sound.ready()]); return everything().flatMap(([g, parts]) => parts.flatMap(([head, rows]) => rows.filter((s) => s && !(s instanceof Node) && s.title).map((s) => ({ title: s.title, text: typeof s.text === 'function' ? '' : s.text || '', words: `${s.words || ''} ${head}`, group: g[1], id: g[0] })))); }
