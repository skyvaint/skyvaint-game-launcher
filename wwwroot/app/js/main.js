// Skyvaint's page. It opens the settings, the sky and the startup, then moves between the menu and the six places. Each
// place is its own file, read the first time you go there.
import { on, send, native } from './host.js';
import { gateHover } from './hover.js';
import { store, load, watch, flush, has } from './store.js';
import { sky, PALETTES } from './sky.js';
import { THEMES, paint } from './themes.js';
import { sound } from './sound.js';
import { library } from './library.js';
import { input, act } from './input.js';
import { menu, NAMES, order, pick, leave } from './menu.js';
import { frame, foot } from './frame.js';
import { boot } from './boot.js';
import { ready as deskReady } from './desk.js';
import { $, el, layers, closeLayers, toast, still, icon } from './ui.js';
import './launch.js';
import './accounts.js';

const PLACES = {
  browser: () => import('./sections/browser.js'), games: () => import('./sections/games.js'), work: () => import('./sections/work.js'),
  console: () => import('./sections/console.js'), extras: () => import('./sections/extras.js'), settings: () => import('./sections/settings.js'),
};
const root = $('#place'), sheets = new Map();
let here = null, part = null, moving = false, mode = 'home';

// ---- how it looks, from the settings
export function look() {
  const o = store.own, c = store.cfg, pal = PALETTES[o.sky.palette] || PALETTES.boreal, mine = o.sky.mine || [c.theme.accent, c.theme.accent2, c.theme.accent2];
  const calm = o.look.motion === 'off' || (o.look.motion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.body.classList.toggle('calm', calm); document.body.classList.toggle('tube', !!o.look.tube);
  const st = document.documentElement.style; st.setProperty('--scale', o.look.scale || 1);
  // Before themes there was only the sky's colour: start from the theme that has the same sky.
  if (!o.look.theme) o.look.theme = (Object.entries(THEMES).find(([, t]) => t.sky === o.sky.palette) || ['aurora'])[0];
  paint(o.look); document.body.dataset.vfx = o.look.vfx || 'full'; document.body.dataset.hover = o.look.hover || 'full'; gateHover(); sides();
  const s = { sky: o.sky.kind, colors: pal.colors || mine, intensity: o.sky.intensity, speed: calm ? 0.15 : o.sky.speed, stars: o.sky.stars, vignette: o.sky.vignette, glow: o.sky.glow, quality: lighter ? 'low' : o.sky.quality, fps: o.sky.fps, sharp: o.sky.sharp, react: o.sky.react, reduce: calm };
  if (sky.worker) sky.configure(s); return s;
}

// Light along the left and right edges: rising sparks, twinkling stars, soft drifting orbs, shooting stars, slow rings
// and a scan line. The middle stays clear. Only
// movement and fading, so the graphics card hardly notices; it stops with the rest when Movement is off.
let sidesDone = false;
function sides() {
  if (sidesDone || store.own.look.vfx === 'off') return; sidesDone = true; const r = (a, b) => (a + Math.random() * (b - a)).toFixed(2);
  for (const s of document.querySelectorAll('#vfx .side')) {
    const out = s.classList.contains('l') ? -1 : 1; // shooting stars fly toward the outer edge
    for (let i = 0; i < 4; i++) s.append(el(`<i class="orb" style="--x:${r(-20, 70)}%;--y:${r(0, 85)}%;--z:${r(8, 16)}rem;--d:${r(18, 30)}s;--t:-${r(0, 30)}s;--mx:${r(-4, 4)}rem;--my:${r(-6, 6)}rem;--c:var(${i % 2 ? '--violet' : '--ice'})"></i>`));
    for (let i = 0; i < 20; i++) s.append(el(`<i class="twinkle" style="--x:${r(0, 100)}%;--y:${r(0, 100)}%;--z:${r(2, 4)}px;--d:${r(2, 5)}s;--t:-${r(0, 5)}s"></i>`));
    for (let i = 0; i < 3; i++) s.append(el(`<i class="shoot" style="--x:${r(20, 90)}%;--y:${r(0, 55)}%;--d:${r(6, 13)}s;--t:-${r(0, 13)}s;--dir:${out}"></i>`));
    for (let i = 0; i < 30; i++) s.append(el(`<i class="spark" style="--x:${r(0, 100)}%;--z:${r(0.15, 0.5)}rem;--d:${r(6, 16)}s;--t:-${r(0, 16)}s;--dx:${r(-3, 3)}rem;--o:${r(0.4, 1)}"></i>`));
    for (let i = 0; i < 2; i++) s.append(el(`<i class="ring" style="--y:${r(15, 75)}%;--d:${r(9, 14)}s;--t:-${r(0, 12)}s"></i>`));
    s.append(el('<i class="scan"></i>'));
  }
}

// ---- moving around
const css = (name) => { if (!sheets.has(name)) sheets.set(name, new Promise((ok) => { const l = el(`<link rel="stylesheet" href="css/${name}.css">`); l.onload = () => { gateHover(); ok(); }; l.onerror = ok; document.head.append(l); })); return sheets.get(name); };

// The page changes in place. View transitions are not used: inside Skyvaint the page captures the sky (drawn by
// its own worker on the graphics card) for them, and the page then stopped drawing frames altogether, which froze the
// screen on the menu. Places come in with their own short fade (.body > * in base.css).
async function change(update) { update(); }

export async function go(name, view, args = {}) {
  if (!PLACES[name] || !has(name) || moving) return; closeLayers();
  if (here === name) { if (part && part.goto) part.goto(view, args); send('where', { place: name, view: view || '' }); return; }
  moving = true;
  try {
    const [m] = await Promise.all([PLACES[name](), css(name)]), word = here ? null : $(`.word[data-p="${name}"]`);
    if (word) word.style.viewTransitionName = 'word';
    const done = change(() => {
      if (word) word.style.viewTransitionName = ''; if (part) part.close?.(); menu.hide();
      here = name; part = m.default; document.body.dataset.place = name; document.body.classList.toggle('bare', !!part.bare); root.hidden = false; root.className = 'in-' + name;
      input.screen = part; input.raw = part.raw || null; part.open(root, { view, ...args }); const t = $('.title', root); if (t) t.style.viewTransitionName = 'word'; foot();
    }, 'in');
    if (!m.default.ownSky) sky.place(name); sound.play('open'); send('where', { place: name, view: view || '' }); await done;
    const t = $('.title', root); if (t) t.style.viewTransitionName = '';
  } catch (e) { toast(`${NAMES[name]} didn't open: ${e.message}`, 'bad'); throw e; } finally { moving = false; }
}

export async function home(enter = false) {
  if (moving) return; closeLayers(); const was = here, t = $('.title', root); if (!was) return menu.show(enter);
  if (t) t.style.viewTransitionName = 'word';
  await change(() => {
    if (t) t.style.viewTransitionName = ''; part?.close?.(); here = null; part = null; root.hidden = true; root.replaceChildren(); document.body.classList.remove('bare'); delete document.body.dataset.place;
    input.screen = menu; input.raw = null; pick(was, true); menu.show(false); send('where', {}); const w = $(`.word[data-p="${was}"]`); if (w) { w.style.viewTransitionName = 'word'; setTimeout(() => (w.style.viewTransitionName = ''), 620); } foot();
  }, 'out');
}
export const app = { go, home, look, get place() { return here; }, finder };

async function finder() { if (document.querySelector('.finder')) return; const m = await import('./finder.js'); m.open(app); }

// What keys do when the place in front has no use for them.
input.global = (a) => {
  if (a === 'find' || a === 'search') { finder(); return true; }
  if (/^place\d$/.test(a)) { const p = order()[a.slice(5) - 1]; if (p) go(p); return !!p; }
  if (a === 'prevPlace' || a === 'nextPlace') { const l = order(), i = l.indexOf(here); if (i >= 0) go(l[(i + (a === 'nextPlace' ? 1 : -1) + l.length) % l.length]); return true; }
  if (!here) return false;
  if (a === 'prev' || a === 'next') return !!(part.frame && part.frame.step(a === 'next' ? 1 : -1));
  if (a === 'back' || a === 'home') { sound.play('back'); home(); return true; }
  return false;
};
addEventListener('keydown', (e) => { if (e.code === 'F11') { e.preventDefault(); send('window', { op: 'full' }); } });
addEventListener('contextmenu', (e) => { if (!e.target.closest('input, textarea, .sel')) e.preventDefault(); });
addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => e.preventDefault());

// ---- the window's own buttons
for (const b of document.querySelectorAll('#chrome button')) { b.innerHTML = icon(b.dataset.i); b.onclick = () => (b.dataset.op === 'close' ? (store.cfg.behavior.closeAction === 'quit' ? send('quit') : store.cfg.behavior.closeAction === 'ask' ? leave({ x: innerWidth - 300, y: 44 }) : send('setMode', { mode: 'hidden' })) : send('window', { op: b.dataset.op })); }
on('window', (m) => { document.body.classList.toggle('full', !!m.full); document.body.classList.toggle('max', !!m.max); });

// ---- memory, told honestly, every few seconds while the window is in front
let memTimer = 0, lighter = false;
function vitals() { clearInterval(memTimer); if (!store.own.look.memory || mode !== 'home') { $('#mem')?.remove(); return; } const ask = () => { if (!document.hidden) send('memoryNow'); }; memTimer = setInterval(ask, 5000); ask(); }
on('memory', (m) => { if (!store.own.look.memory) return; let n = $('#mem'); if (!n) { n = el('<span class="stat" id="mem"><b class="num"></b></span>'); $('#status').prepend(n); } $('b', n).textContent = `${m.mb} MB`; n.title = `Skyvaint, everything included: ${m.mb} MB. Your limit is ${m.limit || store.own.mem.limit} MB.`; n.classList.toggle('warn', m.mb > (m.limit || store.own.mem.limit)); });

// ---- starting
on('init', (m) => {
  load(m); library.ready(); deskReady(); const s = look(); if (store.cfg.leds?.enabled) send('ledApply', { leds: store.cfg.leds, accent: store.cfg.theme.accent, accent2: store.cfg.theme.accent2 }); if (!sky.init($('#sky'), s)) document.body.classList.add('nosky');
  sky.on('none', () => document.body.classList.add('nosky')); sky.on('error', (e) => send('clientError', { text: e.text }));
  sky.hold('hidden', document.hidden); menu.init(go); input.screen = menu; document.body.dataset.native = native; vitals(); meter();
  const enter = () => { document.body.classList.remove('cold'); menu.show(!m.wake); foot(); send('menuShown'); sound.ready().then(() => sound.ambient(true)); if (m.open) go(m.open.place, m.open.view, m.open.args || {}); if (library.added) toast(library.added === 1 ? 'One new game found on this PC' : `${library.added} new games found on this PC`); };
  const kind = document.body.classList.contains('calm') || m.wake ? 'off' : store.own.boot.kind; if (m.mode === 'hidden') { enter(); return; } boot(kind, enter);
});
on('mode', (m) => { mode = m.mode; sky.hold('away', mode === 'hidden'); sound.ambient(mode === 'home'); vitals(); meter(); if (mode === 'home' && here) part?.wake?.(); });
document.addEventListener('visibilitychange', () => meter());
on('focus', (m) => { document.body.classList.toggle('behind', !m.on); sky.hold('behind', false); });
on('open', (m) => go(m.place, m.view, m.args || {}));
on('notice', (m) => toast(m.text, m.ok === false ? 'bad' : m.ok ? 'good' : ''));
on('flush', () => { flush(); send('flushed'); });
// Loudness for the sky, sent by the shell only while the meter is on: while the sky follows the music and the menu
// or a place is in front.
on('level', (m) => sky.level(m.v));
let metering = false;
function meter() { const want = !!(store.own.sky.react > 0) && mode === 'home' && !document.hidden; if (want !== metering) { metering = want; send('audio', { op: 'meter', on: want }); } }
on('memoryPressure', (m) => { if (m.step === 'sky' && !lighter) { lighter = true; look(); toast('Skyvaint used more memory than you allowed, so the sky is drawn lighter until the next start.'); } });
on('leave', () => { document.body.classList.add('going'); }); on('mode', () => document.body.classList.remove('going'));
on('openNexus', (m) => go('settings', 'bars', { bar: m.bar })); on('openMenu', () => home()); on('openWidgets', (m) => go('settings', 'widgets', { widget: m.id }));
for (const k of ['sky', 'look', 'theme']) watch(k, () => { look(); vitals(); meter(); });
// Lights: the shell draws the effect on your RGB devices through OpenRGB; the page only tells it the settings.
const lights = () => { const l = store.cfg.leds; if (l) send('ledApply', { leds: l, accent: store.cfg.theme.accent, accent2: store.cfg.theme.accent2 }); };
watch('leds', lights); watch('theme', lights); watch('sound', () => sound.apply());
addEventListener('launched', () => sky.place(here || 'menu')); addEventListener('layers', () => { if (!layers.length) foot(); });
send('ready'); export { frame, act };
