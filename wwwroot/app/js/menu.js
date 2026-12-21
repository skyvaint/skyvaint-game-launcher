// The main menu: six words, the chosen one lit, with one true line about that place underneath. The points of light on
// the left take a shape for each word.
import { store, watch, loadWork, has } from './store.js';
import { library } from './library.js';
import { sky } from './sky.js';
import { sound } from './sound.js';
import { $, $$, el, esc, fmt, face, menu as popup, confirm } from './ui.js';
import { send, on } from './host.js';
import { planet } from './planet.js';
import { scramble } from './fx.js';
import { turning } from './spin.js';

export const NAMES = { browser: 'Browser', games: 'Games', stats: 'Stats', work: 'Work', console: 'Console', extras: 'Extras', settings: 'Settings' };
const SHAPE = { browser: 1, games: 2, stats: 5, work: 3, console: 4, extras: 5, settings: 6 };
const orbit = () => store.own.look.menu !== 'list';
export const order = () => { const l = store.own.look, mine = l.order.includes('stats') ? l.order : l.order.flatMap((p) => (p === 'games' ? ['games', 'stats'] : [p])); return [...mine.filter((p) => NAMES[p]), ...Object.keys(NAMES).filter((p) => !mine.includes(p))].filter((p) => has(p) && (p === 'settings' || !l.hidden.includes(p))); };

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
  stats: () => 'Your games, your play, your work and this PC',
  console: () => 'Discs, memory cards and a terminal',
  extras: () => (update ? `skyvaint utility ${esc(update)} is ready` : 'Fix, clean up, clips and tools'),
  settings: () => 'Look, sky, bars, sound and more',
};
function paintLine(fresh) { const n = $('.word.on small span'); if (n) { const t = LINES[chosen](); if (n.innerHTML === t) return; if (fresh && !/[<]/.test(t)) scramble(n, t, { speed: 1.6 }); else n.innerHTML = t; } }

export function pick(name, quiet, strong) {
  if (!NAMES[name]) return; const was = chosen; chosen = name;
  for (const w of $$('.word')) { const yes = w.dataset.p === name; w.classList.toggle('on', yes); w.tabIndex = yes ? 0 : -1; w.setAttribute('aria-current', yes); }
  paintLine(was !== name); if (store.own.sky.form !== false) sky.form(SHAPE[name]);
  if (planet.on && was !== name) planet.pick(order().indexOf(name), strong);
  if (!quiet && was !== name) sound.play('nav');
}

// The mouse wheel turns the ring, one word a notch.
let wheelAt = 0;
addEventListener('wheel', (e) => { if (!planet.on || $('#home').hidden || document.querySelector('#layers > *') || Math.abs(e.deltaY) < 4) return; const now = performance.now(); if (now - wheelAt < 140) return; wheelAt = now; if (turning(e.deltaY > 0 ? 1 : -1, settle)) return; const l = order(), i = l.indexOf(chosen); pick(l[(i + (e.deltaY > 0 ? 1 : -1) + l.length) % l.length]); }, { passive: true });

// The ring was let go after running by itself: the word it stopped at is the chosen one.
function settle(i) { const p = order()[i]; if (!p) return; if (p !== chosen) pick(p, true); $(`.word[data-p="${chosen}"]`)?.focus({ preventScroll: true }); }

export const menu = {
  init(open) { go = open; watch('running', paintLine); watch('stats', paintLine); watch('work', () => { paintLine(); side(); }); watch('accounts', side); watch('look', () => { if (!$('#home').hidden) this.show(false); }); },
  get chosen() { return chosen; },

  show(enter = true) {
    const home = $('#home'), list = order(); if (!list.includes(chosen)) chosen = list[0];
    $('#words').replaceChildren(...list.map((p, i) => {
      const b = el(`<button class="word" data-p="${p}" style="--i:${i}">${NAMES[p]}<small><span></span></small></button>`);
      // Round the planet a word under the pointer would move away from it, so there a click turns it to the front.
      b.onpointermove = () => { if (!orbit() && chosen !== p && document.body.dataset.input === 'mouse') pick(p); };
      b.onfocus = () => { if (chosen !== p) pick(p); };
      b.onmousedown = (e) => { if (orbit()) e.preventDefault(); }; // or the focus alone would already choose it, and the click open it
      b.onclick = () => { if (orbit() && chosen !== p) { pick(p, false, true); b.focus({ preventScroll: true }); return; } pick(p, true); sound.play('confirm'); if (planet.on) planet.burst(i); go(p); };
      return b;
    }));
    home.hidden = false; home.classList.toggle('enter', enter); if (enter) setTimeout(() => home.classList.remove('enter'), 1600);
    sky.bare(orbit()); sky.place('menu'); pick(chosen, true); // bare first, or the sky's own shapes flash up
    // By the next frame the menu may have changed again: then this one no longer counts.
    if (orbit()) { const words = [...$('#words').children]; requestAnimationFrame(() => { if (orbit() && words[0]?.isConnected && !home.hidden) planet.show(home, words, list.indexOf(chosen), enter); }); } else planet.off(home); tick(); side(); clearInterval(clock); clock = setInterval(tick, 1000);
    $(`.word[data-p="${chosen}"]`)?.focus({ preventScroll: true }); loadWork();
  },
  hide() { clearInterval(clock); planet.hide(); $('#home').hidden = true; },

  action(a) {
    const l = order(), i = l.indexOf(chosen);
    if (orbit() && (a === 'left' || a === 'right')) a = a === 'right' ? 'down' : 'up';
    if (orbit() && (a === 'up' || a === 'down') && turning(a === 'down' ? 1 : -1, settle)) return true;
    if (a === 'up' || a === 'down') { pick(l[(i + (a === 'down' ? 1 : -1) + l.length) % l.length]); $(`.word[data-p="${chosen}"]`)?.focus({ preventScroll: true }); return true; }
    if (a === 'ok' || (a === 'right' && !orbit())) { $(`.word[data-p="${chosen}"]`)?.click(); return true; }
    if (a === 'back') { leave(); return true; }
    return a === 'left';
  },
  hints: () => [['ok', 'Open'], ['find', 'Find'], ['back', 'Leave']],
  side: () => [['move', 'Navigate']],
};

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
    { icon: 'moon', label: 'Keep it in the tray', sub: 'Opens again with ' + (store.cfg.behavior.hotkeyShow || 'the tray icon'), run: () => send('setMode', { mode: 'hidden' }) },
    { icon: 'reload', label: 'Start again', run: () => send('restart') },
    { icon: 'power', label: 'Quit', sub: 'Bars and widgets close too', danger: true, run: async () => { if (store.work?.timer && !(await confirm('A timer is running', 'It keeps counting while skyvaint utility is closed. Stop it in Work if you are done for today.', 'Quit anyway'))) return; send('quit'); } },
  ]);
}
