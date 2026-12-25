// The tour: you learn skyvaint by doing it. Each step waits for you to really turn the ring, open a place or find
// something, and only then goes on; steps that only explain have a Next. Offered once on a fresh install, and always there
// in Extras, Help. It never takes the page over: everything stays usable, and Skip ends it at any step.
import { menuStyle } from './creator.js';
import { app } from './main.js';
import { store, save, has } from './store.js';
import { send } from './host.js';
import { menu } from './menu.js';
import { input, cap } from './input.js';
import { sound } from './sound.js';
import { fx } from './fx.js';
import { LINKS } from './links.js';
import { $, el, icon, confirm } from './ui.js';

const orbit = () => !['list', 'row', 'words'].includes(menuStyle());
const viewOn = () => $('#place .view.on')?.dataset.v || '';

// title, text (may hold key caps), at: what to light up, before: set the scene, start + done: what you have to do.
const STEPS = [
  { title: () => (orbit() ? 'Turn the ring' : 'Choose a place'), text: () => (orbit() ? `Every place in skyvaint circles the planet. Turn it with ${cap('side')} or the mouse wheel. A click on any word opens it straight away.` : `Move through the places with ${cap('move')} or the mouse.`),
    todo: 'Bring another place to the front', before: () => (app.place ? app.home() : null), start: () => menu.chosen, done: (was) => !app.place && menu.chosen !== was },
  { title: () => 'Dive in', text: () => `The word in front is the chosen one: ${cap('ok')} opens it. Or click the word you want. Open <b>Games</b> now.`, todo: 'Open Games', done: () => app.place === 'games' },
  { title: () => ($('.start') ? 'One button to play' : 'Your games'), at: () => $('.start') || $('#place .bar .right'), before: () => (app.place !== 'games' ? app.go('games') : null),
    text: () => ($('.start') ? '<b>START</b> plays the chosen game. The picture on its left is who will play: click it to change the account. The dots hold everything else, from pictures to options.' : 'skyvaint looks for what Steam, Epic, Roblox and others have installed. The plus adds anything it did not find.') },
  { title: () => 'Look around a place', at: () => $('#place .views'), text: () => `Every place has its views along the top. ${cap('next')} goes to the next one, ${cap('prev')} to the one before.`, todo: 'Go to another view', before: () => (app.place ? null : app.go('games')), start: viewOn, done: (was) => !!app.place && viewOn() !== was },
  { title: () => 'Way back', text: () => `${cap('back')} always goes one step back, and from a place back to the planet. You can't get lost.`, todo: 'Go back to the planet', done: () => !app.place && !$('#layers > *') },
  { title: () => 'Find anything', text: () => `${cap('find')} works everywhere: games, tabs, tasks, settings, even sums.`, todo: 'Open the finder', done: () => !!$('.finder') },
  { title: () => 'Try it', text: () => `Type a game, or something like <b>theme</b>. ${cap('ok')} opens the first result, ${cap('back')} closes the finder.`, todo: 'Pick something, or close it', done: () => !$('.finder') },
  { title: () => 'Make it yours', at: () => $('#place .gin .words') || $('#place .gmain'), before: async () => { await app.go('settings', 'look'); $('#place .gin .words')?.scrollIntoView({ block: 'center' }); }, text: () => 'Themes change every colour, the planet included. Everything here applies at once and is saved by itself; a dot beside a setting puts the usual value back.' },
  { title: () => 'And for making games', text: () => '<b>Roblox</b> has charts, servers and the API, <b>Media</b> plays your sounds and videos before you use them, and the <b>Lab</b> holds twenty-two small tools. Work has a page for <b>Roblox AI</b>.', before: () => (app.place ? app.home() : null) },
  { title: () => 'That is all you need', text: () => `skyvaint waits in the tray when you close it: <b>${store.cfg.behavior.hotkeyShow || 'the tray icon'}</b> brings it back. This tour and tutorials for everything are in Extras, Help.`, before: () => (app.place ? app.home() : null), last: true },
];

let now = null;
export async function start() {
  if (now) return; store.own.tour = { done: true }; save();
  const box = el(`<div id="tour" role="dialog" aria-live="polite" aria-label="Tour"><div class="tr-spot"></div><div class="tr-card"><div class="tr-dots">${STEPS.map(() => '<i></i>').join('')}</div><h3></h3><p class="tr-text"></p><p class="tr-todo"></p><div class="tr-acts"></div></div></div>`);
  document.body.append(box); now = { box, i: -1, timer: 0, was: null, busy: false }; input.first = keys; addEventListener('keydown', enter, true); step(0);
}
export function stop() {
  if (!now) return; clearInterval(now.timer); removeEventListener('keydown', enter, true); input.first = null; const b = now.box; now = null; b.classList.add('out'); setTimeout(() => b.remove(), 350);
}
// Asked once, on a fresh install.
export async function invite() {
  if (store.own.tour?.done) return; store.own.tour = { done: true }; save();
  if (await confirm('Welcome to skyvaint utility', 'Want a quick look around? It takes about a minute, and you learn it by using it. You can also start it later from Extras, Help.', 'Show me around', false)) start();
}

const waits = () => now && now.i >= 0 && !!STEPS[now.i].done;
function next() { if (!now || now.busy) return; if (now.i >= STEPS.length - 1) { sound.play('confirm'); return stop(); } step(now.i + 1); }
// A step that only explains goes on with the same button that opens things; the others leave every key to the page.
function keys(a) { if (now && !waits() && a === 'ok' && !$('#layers > *')) { next(); return true; } return false; }
function enter(e) { if ((e.code === 'Enter' || e.code === 'NumpadEnter') && now && !waits() && !$('#layers > *') && !e.target.closest?.('.tr-acts')) { e.preventDefault(); e.stopImmediatePropagation(); next(); } }

async function step(i) {
  const me = now, s = STEPS[i], card = $('.tr-card', me.box); me.i = i; me.busy = true; clearInterval(me.timer); card.classList.remove('in');
  try { await s.before?.(); } catch { /* the place says itself why it did not open */ }
  await new Promise((ok) => setTimeout(ok, i ? 260 : 60)); if (now !== me || me.i !== i) return;
  $('h3', card).textContent = s.title(); $('.tr-text', card).innerHTML = s.text(); const todo = $('.tr-todo', card); todo.hidden = !s.done; todo.innerHTML = s.done ? `${icon('next')}<span>${s.todo}</span>` : ''; todo.classList.remove('ok');
  [...$('.tr-dots', card).children].forEach((d, k) => { d.classList.toggle('was', k < i); d.classList.toggle('on', k === i); });
  const acts = $('.tr-acts', card); acts.replaceChildren(); const b = (label, run, cls) => { const x = el(`<button class="btn ${cls}">${label}</button>`); x.onclick = run; acts.append(x); return x; };
  if (s.last) { b('Done', next, 'main'); b('Open the help', () => { stop(); app.go('extras', 'help'); }, 'quiet'); if (LINKS.discord) b('Join the Discord', () => send('openUrl', { url: LINKS.discord }), 'quiet'); }
  else { if (!s.done) b('Next', next, 'main'); else b('Skip this step', next, 'quiet'); b('End the tour', stop, 'quiet'); }
  me.was = s.start?.(); me.busy = false; place(); card.classList.add('in'); sound.play('toggle');
  me.timer = setInterval(() => {
    if (now !== me) return; place(); if (!s.done || me.busy || !s.done(me.was)) return;
    me.busy = true; clearInterval(me.timer); todo.classList.add('ok'); todo.innerHTML = `${icon('check')}<span>${s.todo}</span>`; sound.play('confirm'); const r = todo.getBoundingClientRect(); fx.spark(r.left + 12, r.top + r.height / 2);
    setTimeout(() => { if (now === me) { me.busy = false; next(); } }, 700);
  }, 120);
}

// The light falls on what the step is about, and the card stands beside it; without anything to point at it stands
// where it covers nothing you need.
function place() {
  const s = STEPS[now.i], spot = $('.tr-spot', now.box), card = $('.tr-card', now.box), t = s.at?.(), r = t?.getBoundingClientRect(), W = innerWidth, H = innerHeight, w = card.offsetWidth, h = card.offsetHeight;
  if (!r || !r.width || $('#layers > *')) { spot.classList.remove('on'); const menuOn = !app.place && !$('.finder'); card.style.transform = menuOn ? `translate3d(${Math.round(Math.max(20, W * 0.034))}px, ${Math.round(H * 0.115)}px, 0)` : `translate3d(${Math.round((W - w) / 2)}px, ${Math.round(H - h - 76)}px, 0)`; return; } // on the menu: the corner under the clock, which no word passes
  const g = 10, b = Math.min(r.height, H * 0.6); spot.classList.add('on'); Object.assign(spot.style, { left: r.left - g + 'px', top: r.top - g + 'px', width: Math.min(r.width, W - r.left - 8) + g * 2 + 'px', height: b + g * 2 + 'px' });
  const below = r.top + b + g + 18, y = below + h < H - 70 ? below : r.top - h - g - 18 > 10 ? r.top - h - g - 18 : H - h - 84, x = Math.max(20, Math.min(W - w - 20, r.left)); card.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
}
