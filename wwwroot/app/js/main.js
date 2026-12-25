// skyvaint's page. It opens the settings, the sky and the startup, then moves between the menu and the six places. Each
// place is its own file, read the first time you go there.
import { on, send, native } from './host.js';
import { gateHover } from './hover.js';
import { store, load, watch, flush, has, save, changed } from './store.js';
import { sky, PALETTES } from './sky.js';
import { THEMES, paint, themeOf } from './themes.js';
import { sound } from './sound.js';
import { library } from './library.js';
import { input, act } from './input.js';
import { menu, NAMES, order, pick, leave } from './menu.js';
import { frame, foot } from './frame.js';
import { boot } from './boot.js';
import { ready as deskReady } from './desk.js';
import { $, el, layers, closeLayers, toast, still, icon } from './ui.js';
import './launch.js';
import './feel.js';
import { fx, scramble } from './fx.js';
import './accounts.js';
import * as trophies from './trophies.js';
import * as rest from './rest.js';
import * as looks from './looks.js';
import * as backdrop from './backdrop.js';
import * as pointer from './pointer.js';
import * as mix from './mix.js';
import * as modes from './modes.js';
import * as alarms from './alarms.js';
import * as stream from './stream.js';
import * as keymap from './keymap.js';
import * as rail from './rail.js';
import * as taskbar from './taskbar.js';
import { creator, whole, dress as dressMenu, menuStyle } from './creator.js';
import { panels } from './panels.js';
import { start } from './launch.js';

const PLACES = {
  browser: () => import('./sections/browser.js'), games: () => import('./sections/games.js'), roblox: () => import('./sections/roblox.js'), friends: () => import('./sections/friends.js'), media: () => import('./sections/media.js'), lab: () => import('./sections/lab.js'), classes: () => import('./sections/classes.js'), stats: () => import('./sections/stats.js'), work: () => import('./sections/work.js'),
  console: () => import('./sections/console.js'), extras: () => import('./sections/extras.js'), settings: () => import('./sections/settings.js'),
};
export const KINDS = ['net', 'gas', 'molten', 'ice', 'moon', 'ocean', 'star', 'hole', 'wire', 'circuit'], RINGS = ['saturn', 'none', 'thin', 'rocks', 'double', 'arcs'];
const root = $('#place'), sheets = new Map();
let here = null, part = null, moving = false, mode = 'home';

// ---- how it looks, from the settings
// The live wallpaper is drawn by the shell's own windows: they follow the theme's colours too.
let told = ''; const toDesk = (a, b) => { if (told !== a + b) { told = a + b; send('desktopLook', { accent: a, accent2: b }); } };
export function look() {
  const o = store.own, c = store.cfg, pal = PALETTES[o.sky.palette] || PALETTES.boreal, mine = o.sky.mine || [c.theme.accent, c.theme.accent2, c.theme.accent2];
  const calm = o.look.motion === 'off' || (o.look.motion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.body.classList.toggle('calm', calm); document.body.classList.toggle('tube', !!o.look.tube);
  const st = document.documentElement.style; st.setProperty('--scale', o.look.scale || 1);
  // Before themes there was only the sky's colour: start from the theme that has the same sky.
  if (!o.look.theme) o.look.theme = (Object.entries(THEMES).find(([, t]) => t.sky === o.sky.palette) || ['aurora'])[0];
  const hues = paint(o.look), light = [hues.accent, hues.extra, '#ffffff'];
  // The two colours are also kept in the settings: the shell draws the very first picture with them, before this page is there (Curtain.cs).
  if (o.look.light?.[0] !== light[0] || o.look.light?.[1] !== light[1]) { o.look.light = light.slice(0, 2); save(); }
  document.body.dataset.vfx = o.look.vfx || 'full'; document.body.dataset.hover = o.look.hover || 'full'; gateHover();
  // 4.1: black behind everything unless you ask for the aurora back (Settings → Sky).
  const s = { sky: o.look.aurora ? o.sky.kind : 'void', colors: pal.colors || mine, intensity: o.sky.intensity, speed: calm ? 0.15 : o.sky.speed, stars: o.sky.stars, vignette: o.sky.vignette, glow: o.sky.glow, quality: lighter ? 'low' : o.sky.quality, fps: o.sky.fps, sharp: o.sky.sharp, react: o.sky.react, reduce: calm };
  if (sky.worker) sky.configure(s);
  toDesk(hues.accent, hues.extra);
  const w = o.planet; looks.shape(); looks.eyes(); pointer.dress(light); backdrop.dress(light, calm); dressMenu(calm); holdPanels(); stream.apply();
  fx.init(light); fx.configure({ colors: light, level: o.look.vfx || 'full', calm, world: { kind: Math.max(0, KINDS.indexOf(w.kind)), ring: Math.max(0, RINGS.indexOf(w.ring)), speed: w.speed, field: w.field, dust: w.dust, stars: w.stars, comets: w.comets, glow: w.glow, lens: w.lens } });
  return s;
}

// A menu of your own (Extras, Custom creator) covers the sky; behind the places it is only there if you want it.
function holdPanels() { const t = creator.now, p = t ? whole(t) : null; panels.hold('place', here === 'browser' || (!!here && !(p?.places > 0))); sky.hold('panels', !!p && p.back.kind !== 'clear' && panels.on); }
const fxAt = (n) => (n === 'menu' && menuStyle() === 'words' ? 'browser' : n);

// ---- moving around
const css = (name) => { if (!sheets.has(name)) sheets.set(name, new Promise((ok) => { const l = el(`<link rel="stylesheet" href="css/${name}.css">`); l.onload = () => { gateHover(); looks.sheetCame(); ok(); }; l.onerror = ok; document.head.append(l); })); return sheets.get(name); };

// The page changes in place. View transitions are not used: inside skyvaint the page captures the sky (drawn by
// its own worker on the graphics card) for them, and the page then stopped drawing frames altogether, which froze the
// screen on the menu. Places come in with their own short fade (.body > * in base.css).
// A warp out of where you chose while the camera dives to the planet (fx.worker.js; without it, two rings: css .warp),
// then the place settles in (css .arrive).
function flourish(from, light) {
  if (document.body.classList.contains('calm') || store.own.look.vfx === 'off') return;
  const at = from || { x: innerWidth / 2, y: innerHeight / 2 }; fx.warp(at.x, at.y, light ? 0.3 : 1);
  if (!fx.gpu && !light) for (const cls of ['warp', 'warp two']) { const n = el(`<div class="${cls}" aria-hidden="true" style="--x:${at.x}px;--y:${at.y}px"></div>`); document.body.append(n); setTimeout(() => n.remove(), 1400); }
}
const pause = (ms) => new Promise((ok) => setTimeout(ok, document.body.classList.contains('calm') ? 0 : ms));
async function change(update, way) {
  if (way === 'in' && !here && !$('#home').hidden) { $('#home').classList.add('leaving'); await pause(230); $('#home').classList.remove('leaving'); }
  if (way === 'out' && here) { root.classList.add('going'); await pause(220); }
  update();
  if (way === 'in') { root.classList.remove('arrive'); void root.offsetWidth; root.classList.add('arrive'); setTimeout(() => root.classList.remove('arrive'), 800); const t = $('.title', root); if (t && t.childElementCount === 0) scramble(t, t.textContent, { speed: 1.3 }); }
  if (way === 'out') root.classList.remove('going');
}

export async function go(name, view, args = {}) {
  if (!PLACES[name] || !has(name) || moving) return; closeLayers();
  if (here === name) { if (part && part.goto) part.goto(view, args); send('where', { place: name, view: view || '' }); return; }
  moving = true; app.came = here ? { place: here, view: part?.frame?.view || '' } : null;
  try {
    const [m] = await Promise.all([PLACES[name](), css(name)]), word = here ? null : $(`.word[data-p="${name}"]`);
    { const r = word && word.getBoundingClientRect(); flourish(r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 3 } : null, !!here); if (!here) sound.swell?.(0.55); }
    if (word) word.style.viewTransitionName = 'word';
    const done = change(() => {
      if (word) word.style.viewTransitionName = ''; if (part) part.close?.(); menu.hide();
      here = name; part = m.default; document.body.dataset.place = name; document.body.classList.toggle('bare', !!part.bare); root.hidden = false; root.className = 'in-' + name;
      input.screen = part; input.raw = part.raw || null; part.open(root, { view, ...args }); rail.draw(); taskbar.draw(); const t = $('.title', root); if (t) t.style.viewTransitionName = 'word'; foot();
    }, 'in');
    backdrop.hold('browser', name === 'browser'); holdPanels(); if (!m.default.ownSky) sky.place(name); fx.place(name); sound.play('open'); send('where', { place: name, view: view || '' }); await done;
    const t = $('.title', root); if (t) t.style.viewTransitionName = '';
  } catch (e) { toast(`${NAMES[name]} didn't open: ${e.message}`, 'bad'); throw e; } finally { moving = false; }
}

export async function home(enter = false) {
  if (moving) return; closeLayers(); const was = here, t = $('.title', root); if (!was) return menu.show(enter);
  if (t) t.style.viewTransitionName = 'word';
  await change(() => {
    if (t) t.style.viewTransitionName = ''; part?.close?.(); here = null; part = null; root.hidden = true; root.replaceChildren(); document.body.classList.remove('bare'); delete document.body.dataset.place;
    input.screen = menu; input.raw = null; rail.draw(); taskbar.draw(); pick(was, true); menu.show(false); fx.place(fxAt('menu')); backdrop.hold('browser', false); holdPanels(); send('where', {}); const w = $(`.word[data-p="${was}"]`); if (w) { w.style.viewTransitionName = 'word'; setTimeout(() => (w.style.viewTransitionName = ''), 620); } foot();
  }, 'out');
}
export const app = { go, home, look, get place() { return here; }, finder, async rest() { if (here) await home(); rest.rest(); } };

async function finder() { if (document.querySelector('.finder')) return; const m = await import('./finder.js'); m.open(app); }

// What keys do when the place in front has no use for them.
input.global = (a) => {
  if (a === 'find' || a === 'search') { finder(); return true; }
  if (/^place\d$/.test(a)) { const p = order()[a.slice(5) - 1]; if (p) go(p); return !!p; }
  if (a === 'prevPlace' || a === 'nextPlace') { const l = order(), i = l.indexOf(here); if (i >= 0) go(l[(i + (a === 'nextPlace' ? 1 : -1) + l.length) % l.length]); return true; }
  if (!here) return false;
  if (a === 'prev' || a === 'next') return !!(part.frame && part.frame.step(a === 'next' ? 1 : -1));
  if (a === 'back' || a === 'home' || a === 'exit') { sound.play('back'); home(); return true; }
  return false;
};
const quick = (at) => import('./quick.js').then((m) => m.open(app, at)), pickOne = () => import('./pickone.js').then((m) => m.open(app));
Object.assign(keymap.run, {
  back: () => rail.back(), home: () => rail.toMenu(), quit: () => leave(),
  quick: () => quick(), notes: () => quick('notes'), theme: () => { looks.surprise(); toast(`Theme: ${themeOf(store.own.look.theme).name}`); }, nextTheme: () => { looks.step(1); toast(`Theme: ${themeOf(store.own.look.theme).name}`); },
  scene: () => { const l = backdrop.SCENES.filter((s) => s[0] !== 'mine' || store.own.back.file), i = l.findIndex((s) => s[0] === store.own.back.kind), n = l[(i + 1) % l.length]; store.own.back.kind = n[0]; save(); look(); toast(`Scene: ${n[1]}`); },
  stream: () => { const s = store.own.stream; s.on = !s.on; save(); changed('stream'); toast(s.on ? 'Streamer mode is on' : 'Streamer mode is off'); }, ambience: () => { mix.power(!store.own.mix.on); toast(store.own.mix.on ? 'Ambience on' : 'Ambience off'); },
  mute: () => { const s = store.cfg.sound; if (s.master > 0) { s.before = s.master; s.master = 0; } else s.master = s.before || 0.6; save(); changed('sound'); mix.apply(); toast(s.master ? 'Sounds are on' : 'Sounds are off'); }, mode: () => { if (modes.now()) { modes.use(''); toast('Everything is back as it was'); } },
  rest: () => app.rest(), random: pickOne, last: () => { const x = library.recent(1)[0]; if (x) start(x, { go }); else toast('Nothing was played here yet'); }, timer: () => app.go('extras', 'time', { fresh: true }), hide: () => send('setMode', { mode: 'hidden' }), settings: () => app.go('settings'),
});
app.quick = quick; app.pickOne = pickOne; app.keys = keymap.run;
addEventListener('keydown', (e) => { if (e.code === 'F11') { e.preventDefault(); send('window', { op: 'full' }); } if (e.code === 'F1' && !document.querySelector('.send, .veil')) { e.preventDefault(); app.go('extras', 'help'); } });
addEventListener('contextmenu', (e) => { if (!e.target.closest('input, textarea, .sel')) e.preventDefault(); });
addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => e.preventDefault());

// ---- the window's own buttons
for (const b of document.querySelectorAll('#chrome button')) { b.innerHTML = icon(b.dataset.i); b.onclick = () => (b.dataset.op === 'quick' ? quick() : b.dataset.op === 'close' ? (store.cfg.behavior.closeAction === 'quit' ? send('quit') : store.cfg.behavior.closeAction === 'ask' ? leave({ x: innerWidth - 300, y: 44 }) : send('setMode', { mode: 'hidden' })) : send('window', { op: b.dataset.op })); }
on('window', (m) => { document.body.classList.toggle('full', !!m.full); document.body.classList.toggle('max', !!m.max); });

// ---- memory, told honestly, every few seconds while the window is in front
let memTimer = 0, lighter = false, again = 0;
function vitals() { clearInterval(memTimer); if (!store.own.look.memory || mode !== 'home') { $('#mem')?.remove(); return; } const ask = () => { if (!document.hidden) send('memoryNow'); }; memTimer = setInterval(ask, 5000); ask(); }
on('memory', (m) => { if (!store.own.look.memory) return; let n = $('#mem'); if (!n) { n = el('<span class="stat" id="mem"><b class="num"></b></span>'); $('#status').prepend(n); } $('b', n).textContent = `${m.mb} MB`; n.title = `skyvaint utility, everything included: ${m.mb} MB. Your limit is ${m.limit || store.own.mem.limit} MB.`; n.classList.toggle('warn', m.mb > (m.limit || store.own.mem.limit)); });

// ---- starting
on('init', (m) => {
  load(m); looks.tick(true); library.ready(); deskReady(); const s = look(); alarms.init(); send('streamWatch', { on: store.own.stream.auto !== false }); setInterval(() => looks.tick(), 20000); if (store.cfg.leds?.enabled) send('ledApply', { leds: store.cfg.leds, accent: store.cfg.theme.accent, accent2: store.cfg.theme.accent2 }); if (!sky.init($('#sky'), s)) document.body.classList.add('nosky');
  sky.on('none', () => document.body.classList.add('nosky')); sky.on('error', (e) => send('clientError', { text: e.text }));
  sky.hold('hidden', document.hidden); menu.init(go); rail.init(app); taskbar.init(app); input.screen = menu; document.body.dataset.native = native; vitals(); meter(); trophies.init(); rest.init(() => mode === 'home' && !here && !moving && !document.hidden && !layers.length && !$('#home').hidden && !document.querySelector('#tour, .sending'));
  const enter = () => { document.body.classList.remove('cold'); fx.place(fxAt('menu')); menu.show(!m.wake); foot(); send('menuShown'); sound.ready().then(() => { sound.ambient(true); mix.apply(); }); if (m.open) go(m.open.place, m.open.view, m.open.args || {}); if (library.added) toast(library.added === 1 ? 'One new game found on this PC' : `${library.added} new games found on this PC`); };
  const kind = document.body.classList.contains('calm') || m.wake || m.link ? 'off' : store.own.boot.kind; if (m.mode === 'hidden') { enter(); return; }
  const begin = () => boot(kind, () => { enter(); if (m.fresh && !m.wake && !m.link) setTimeout(() => import('./tour.js').then((t) => t.invite()), 2600); });
  if (!m.curtain) return begin();
  // The shell's black curtain is still in front: start as it lifts, or by ourselves if that word never comes.
  let begun = false; const lift = () => { if (!begun) { begun = true; off(); begin(); } }, off = on('curtain', lift); setTimeout(lift, 6000);
});
on('mode', (m) => { mode = m.mode; sky.hold('away', mode === 'hidden'); fx.hold('away', mode === 'hidden'); sound.ambient(mode === 'home'); vitals(); meter(); if (mode === 'home' && here) part?.wake?.(); });
document.addEventListener('visibilitychange', () => meter());
on('focus', (m) => { document.body.classList.toggle('behind', !m.on); sky.hold('behind', false); });
// A link clicked in another program; the shell has its tab ready. In the middle of a change of place it waits for that.
const toLink = () => { if (moving) return setTimeout(toLink, 120); closeLayers(); go('browser', 'web'); }; on('openLink', toLink);
on('open', (m) => go(m.place, m.view, m.args || {}));
on('notice', (m) => toast(m.text, m.ok === false ? 'bad' : m.ok ? 'good' : ''));
on('flush', () => { flush(); send('flushed'); });
// Loudness for the sky, sent by the shell only while the meter is on: while the sky follows the music and the menu
// or a place is in front.
on('level', (m) => { sky.level(m.v); fx.level(m.v); });
let metering = false;
function meter() { const want = !!(store.own.sky.react > 0) && mode === 'home' && !document.hidden; if (want !== metering) { metering = want; send('audio', { op: 'meter', on: want }); } }
on('memoryPressure', (m) => { if (m.step === 'sky' && !lighter) { lighter = true; look(); toast('skyvaint utility used more memory than you allowed, so the sky is drawn lighter until the next start.'); } });
on('leave', () => { document.body.classList.add('going'); }); on('mode', () => document.body.classList.remove('going'));
on('openNexus', (m) => go('settings', 'bars', { bar: m.bar })); on('openMenu', () => home()); on('openWidgets', (m) => go('settings', 'widgets', { widget: m.id }));
for (const k of ['sky', 'look', 'theme', 'back', 'planet', 'mouse', 'type', 'eyes', 'stream', 'streamAuto']) watch(k, () => { again ||= requestAnimationFrame(() => { again = 0; look(); rail.draw(); if (!here) fx.place(fxAt('menu')); vitals(); meter(); }); });
watch('streamAuto', () => send('streamWatch', { on: store.own.stream.auto !== false }));
// Lights: the shell draws the effect on your RGB devices through OpenRGB; the page only tells it the settings.
const lights = () => { const l = store.cfg.leds; if (l) send('ledApply', { leds: l, accent: store.cfg.theme.accent, accent2: store.cfg.theme.accent2 }); };
watch('leds', lights); watch('theme', lights); watch('sound', () => sound.apply());
addEventListener('launched', () => { sky.place(here || 'menu'); fx.place(fxAt(here || 'menu')); }); addEventListener('layers', () => { if (!layers.length) foot(); });
send('ready'); export { frame, act };
