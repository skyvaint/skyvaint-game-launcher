// The main menu: six words, the chosen one lit, with one true line about that place underneath. The points of light on
// the left take a shape for each word.
import { store, save, watch, loadWork, has } from './store.js';
import { library, thumb, isVideo, hue } from './library.js';
import { start } from './launch.js';
import { sky } from './sky.js';
import { sound } from './sound.js';
import { $, $$, el, esc, fmt, face, icon, menu as popup, confirm } from './ui.js';
import { send, on } from './host.js';
import { planet } from './planet.js';
import { scramble } from './fx.js';
import { turning } from './spin.js';
import { menuStyle, creator, wordParts, wordsMove, placeWords } from './creator.js';
import { panels } from './panels.js';

export const NAMES = { browser: 'Browser', games: 'Games', friends: 'Friends', settings: 'Settings', roblox: 'Roblox', media: 'Media', lab: 'Lab', classes: 'Classes', stats: 'Stats', work: 'Work', console: 'Console', extras: 'Extras' };
const SHAPE = { browser: 1, games: 2, roblox: 4, friends: 2, media: 3, lab: 1, classes: 6, stats: 5, work: 3, console: 4, extras: 5, settings: 6 };
const orbit = () => !['list', 'row', 'words'].includes(menuStyle()), row = () => menuStyle() === 'row', mine = () => menuStyle() === 'words';
// Friends and Settings moved up, once; where you put them after that is yours.
function moveUp() { const l = store.own.look; if (l.orderV) return; l.orderV = 1; const rest = l.order.filter((p) => p !== 'friends' && p !== 'settings'), i = rest.indexOf('games'); rest.splice(i < 0 ? Math.min(2, rest.length) : i + 1, 0, 'friends', 'settings'); l.order = rest; save(); }
export const GLYPH = { browser: 'globe', games: 'pad', roblox: 'roblox', friends: 'users', media: 'film', lab: 'wand', classes: 'cap', stats: 'chart', work: 'board', console: 'disc', extras: 'layers', settings: 'gear' };
// Your own order; a place that is new since you arranged it stands behind the one it follows by default.
const DEFAULT = Object.keys(NAMES);
export const order = () => {
  const l = store.own.look, mine = l.order.filter((p) => NAMES[p]);
  for (const p of DEFAULT) if (!mine.includes(p)) { const before = DEFAULT.slice(0, DEFAULT.indexOf(p)).reverse().find((x) => mine.includes(x)); mine.splice(before ? mine.indexOf(before) + 1 : 0, 0, p); }
  return mine.filter((p) => has(p) && (p === 'settings' || !l.hidden.includes(p)));
};

// The second half of a double click must not land on whatever the new page has there.
let opening = 0;
function once() { clearTimeout(opening); const stop = (e) => { if (e.isTrusted && e.detail > 1) { e.preventDefault(); e.stopImmediatePropagation(); } }; addEventListener('click', stop, true); opening = setTimeout(() => { opening = 0; removeEventListener('click', stop, true); }, 600); }

let chosen = 'games', go = () => {}, clock = 0, web = null, update = '';
on('web', (m) => { if (m.tabs) web = m.tabs.length; paintLine(); });
on('updateAvailable', (m) => { update = m.version || ''; paintLine(); });

const LINES = {
  browser: () => (web ? `${fmt.plural(web, 'tab')} open` : 'Search, or type an address'),
  games: () => {
    const now = library.all().find((x) => x.on); if (now) return `${now.name} is running`;
    const r = library.recent(1)[0]; return r ? `${r.name}<i>${fmt.ago(r.last)}</i>` : store.cfg.games.length ? fmt.plural(store.cfg.games.length, 'game') : 'Nothing here yet';
  },
  work: () => {
    const w = store.work; if (!w) return 'Tasks, time and commissions';
    if (w.timer) { const t = w.tasks.find((x) => x.id === w.timer.task); return `<span class="num">${fmt.clock((Date.now() - w.timer.start) / 1000)}</span><i>${esc(t ? t.title : w.timer.note || 'working')}</i>`; }
    const open = w.tasks.filter((t) => t.status !== 'done'), due = open.filter((t) => t.due && fmt.until(t.due) <= 0).length;
    return due ? `${fmt.plural(due, 'task')} for today` : open.length ? `${fmt.plural(open.length, 'task')} open` : 'Nothing planned';
  },
  roblox: () => 'Charts, servers, sounds and the whole API',
  friends: () => 'Who is playing, and Discord',
  media: () => 'Sounds, videos and pictures, before you use them',
  lab: () => 'Small tools for making and playing',
  classes: () => { const n = Object.keys(store.own.classes?.done || {}).length; return n ? `${fmt.plural(n, 'lesson')} done` : 'Learn Luau, one small step at a time'; },
  stats: () => 'Your games, your play, your work and this PC',
  console: () => 'Discs, memory cards and a terminal',
  extras: () => (update ? `skyvaint utility ${esc(update)} is ready` : 'Fix, clean up, clips and tools'),
  settings: () => 'Look, sky, bars, sound and more',
};
function paintLine(fresh) { const n = $('.word.on small span'); if (n) { const t = LINES[chosen](); if (n.innerHTML === t) return; if (fresh && !/[<]/.test(t)) scramble(n, t, { speed: 1.6 }); else n.innerHTML = t; } }

export function pick(name, quiet, strong) {
  if (!NAMES[name]) return; const was = chosen; chosen = name;
  for (const w of $$('.word')) { const yes = w.dataset.p === name; w.classList.toggle('on', yes); w.tabIndex = yes ? 0 : -1; w.setAttribute('aria-current', yes); }
  if (mine()) { placeWords($('#words'), creator.now, order().indexOf(name), { pick: (i) => pick(order()[i]), free: () => !document.querySelector('#layers > *') }); if (was !== name) { const b = $('.word.on'); b?.classList.remove('cut'); void b?.offsetWidth; b?.classList.add('cut'); } }
  paintLine(was !== name); if (store.own.sky.form !== false) sky.form(SHAPE[name]);
  if (planet.on && was !== name) planet.pick(order().indexOf(name), strong); if (was !== name && !$('#home').hidden) panels.word(order().indexOf(name));
  if (!quiet && was !== name) sound.play('nav');
}

// The mouse wheel turns the ring, one word a notch.
let wheelAt = 0;
addEventListener('wheel', (e) => { if (!(planet.on || mine()) || $('#home').hidden || document.querySelector('#layers > *') || Math.abs(e.deltaY) < 4) return; const now = performance.now(); if (now - wheelAt < 140) return; wheelAt = now; if (turning(e.deltaY > 0 ? 1 : -1, settle)) return; const l = order(), i = l.indexOf(chosen); pick(l[(i + (e.deltaY > 0 ? 1 : -1) + l.length) % l.length]); }, { passive: true });

// The ring was let go after running by itself: the word it stopped at is the chosen one.
function settle(i) { const p = order()[i]; if (!p) return; if (p !== chosen) pick(p, true); $(`.word[data-p="${chosen}"]`)?.focus({ preventScroll: true }); }

export const menu = {
  init(open) { go = open; moveUp(); $('#home').addEventListener('click', (e) => { if (!panels.on || e.target.closest('button, a, input')) return; panels.click(e.clientX, e.clientY); sound.play('toggle'); }); watch('running', paintLine); watch('stats', paintLine); watch('work', () => { paintLine(); side(); }); watch('accounts', side); watch('look', () => { if (!$('#home').hidden) this.show(false); }); },
  get chosen() { return chosen; },

  show(enter = true) {
    const home = $('#home'), list = order(); if (!list.includes(chosen)) chosen = list[0];
    $('#words').replaceChildren(...list.map((p, i) => {
      const b = el(`<button class="word" data-p="${p}" style="--i:${i}">${row() ? `<i class="w-t">${icon(GLYPH[p])}</i>` : ''}${NAMES[p]}${mine() ? wordParts(p, i, icon(GLYPH[p])) : ''}<small><span></span></small></button>`);
      // Round the planet a word under the pointer would move away from it, so passing over one only lights it up.
      b.onpointermove = () => { if (!orbit() && !(mine() && wordsMove()) && chosen !== p && document.body.dataset.input === 'mouse') pick(p); };
      b.onfocus = () => { if (chosen !== p) pick(p); };
      b.onmousedown = (e) => { if (orbit()) e.preventDefault(); }; // or the focus alone would turn the ring away from under the pointer
      b.onclick = () => { if (opening) return; once(); pick(p, true); // one click opens the word that was clicked, wherever it stands on the ring
        sound.play('confirm'); if (planet.on) planet.burst(i); go(p); };
      return b;
    }));
    home.classList.toggle('tiles', row()); $('#lately')?.remove(); if (row()) lately(home);
    home.hidden = false; home.classList.toggle('enter', enter); if (enter) setTimeout(() => home.classList.remove('enter'), 1600);
    sky.bare(orbit() || row() || mine()); sky.place('menu'); pick(chosen, true); // bare first, or the sky's own shapes flash up
    // By the next frame the menu may have changed again: then this one no longer counts.
    if (orbit()) { const words = [...$('#words').children]; requestAnimationFrame(() => { if (orbit() && words[0]?.isConnected && !home.hidden) planet.show(home, words, list.indexOf(chosen), enter); }); } else { planet.off(home); if (row() || mine()) sky.bare(true); } tick(); side(); clearInterval(clock); clock = setInterval(tick, 1000);
    $(`.word[data-p="${chosen}"]`)?.focus({ preventScroll: true }); loadWork();
  },
  hide() { clearInterval(clock); planet.hide(); $('#home').hidden = true; },

  action(a, e) {
    const l = order(), i = l.indexOf(chosen);
    if (orbit() && (a === 'left' || a === 'right')) a = a === 'right' ? 'down' : 'up';
    if (orbit() && (a === 'up' || a === 'down') && turning(a === 'down' ? 1 : -1, settle)) return true;
    if (row()) { const n = document.activeElement, low = n?.closest?.('#lately'); if (a === 'down' || a === 'up') { const t = a === 'down' ? $('#lately button') : $(`.word[data-p="${chosen}"]`); if (t && !!low !== (a === 'down')) { t.focus({ preventScroll: true }); sound.play('nav'); } return true; } if (low) { if (a === 'left' || a === 'right') { const s = a === 'right' ? n.nextElementSibling : n.previousElementSibling; if (s) { s.focus({ preventScroll: true }); sound.play('nav'); } return true; } if (a === 'ok') { n.click(); return true; } if (a === 'back') { $(`.word[data-p="${chosen}"]`)?.focus({ preventScroll: true }); return true; } } if (a === 'left' || a === 'right') a = a === 'right' ? 'down' : 'up'; }
    if (a === 'up' || a === 'down') { pick(l[(i + (a === 'down' ? 1 : -1) + l.length) % l.length]); $(`.word[data-p="${chosen}"]`)?.focus({ preventScroll: true }); return true; }
    if (a === 'ok' || (a === 'right' && !orbit() && !row())) { $(`.word[data-p="${chosen}"]`)?.click(); return true; }
    // Escape puts it in the tray; opening it again comes back here. B on a controller still asks first.
    if (a === 'back') { if (e?.code === 'Escape' && store.cfg.behavior.escape !== 'ask') { sound.play('back'); send('setMode', { mode: 'hidden' }); } else leave(); return true; }
    if (a === 'menu') { leave(); return true; }
    return a === 'left';
  },
  hints: () => (document.body.dataset.input !== 'pad' ? [] : [['ok', 'Open'], ['find', 'Find'], ['back', store.cfg.behavior.escape === 'ask' ? 'Leave' : 'Hide'], ['menu', 'Leave']]),
  side: () => (document.body.dataset.input !== 'pad' ? [] : [['move', 'Navigate']]),
};

// The console menu's second row: what you played last, one press away.
function lately(home) {
  const l = library.recent(7); if (!l.length) return; const n = el('<div id="lately"><h3>Played lately</h3><div></div></div>'); for (const x of l) { const pic = [x.wide, x.cover, x.icon].find((u) => u && !isVideo(u)), b = el(`<button title="${esc(x.name)}"><span class="lt-p" style="--h:${hue(x.name)}">${pic ? `<img src="${esc(thumb(pic, 448))}" alt="" draggable="false">` : esc(x.name.slice(0, 1).toUpperCase())}</span><b class="cut">${esc(x.name)}</b><small>${x.on ? 'Running' : fmt.ago(x.last)}</small></button>`); b.onclick = () => { sound.play('confirm'); start(x, { go }); }; $('div', n).append(b); } home.append(n);
}

function tick() {
  const d = new Date(), c = store.cfg.behavior.clock24 !== false; $('#clock').textContent = fmt.time(d, c);
  $('#today').textContent = d.toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }); if (chosen === 'work') paintLine();
}
function side() {
  const box = $('#homeSide'); if (!box) return; const s = store.steam, a = ((s && s.accounts) || []).find((x) => x.id === (s.active || s.signedIn)), bits = [];
  if (store.cfg.profile && store.cfg.profile.name) bits.push(el(`<button class="who" title="Your profile">${esc(store.cfg.profile.name)}${face({ name: store.cfg.profile.name, img: store.cfg.profile.avatar || (a && a.avatar) })}</button>`));
  if (bits[0]) bits[0].onclick = () => go('settings', 'accounts');
  box.replaceChildren(...bits);
}

export function leave(at = { x: innerWidth / 2 - 140, y: innerHeight / 2 - 90 }) {
  popup(at, [
    { head: 'Leave skyvaint utility' },
    { icon: 'clock', label: 'Rest', sub: 'The planet becomes a clock', run: () => import('./main.js').then((m) => m.app.rest()) },
    { icon: 'moon', label: 'Keep it in the tray', sub: 'Opens again with ' + (store.cfg.behavior.hotkeyShow || 'the tray icon'), run: () => send('setMode', { mode: 'hidden' }) },
    { icon: 'reload', label: 'Start again', run: () => send('restart') },
    { icon: 'power', label: 'Quit', sub: 'Bars and widgets close too', danger: true, run: async () => { if (store.work?.timer && !(await confirm('A timer is running', 'It keeps counting while skyvaint utility is closed. Stop it in Work if you are done for today.', 'Quit anyway'))) return; send('quit'); } },
  ]);
}
