// Timers, alarms and a stopwatch. They live in the settings file, so the shell can ring them while a game is in front or
// this page is asleep; while the page is here it shows a card as well.
import { store, save, changed, id } from './store.js';
import { on, send } from './host.js';
import { sound } from './sound.js';
import { el, esc, icon, fmt, toast } from './ui.js';

const L = () => store.own.alarms.list, MIN = 60000;
export const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
// The next time an alarm rings, or 0.
export function nextOf(a, from = Date.now()) {
  if (a.kind === 'timer') return a.at || 0; if (!a.on) return 0; const [h, m] = a.time.split(':').map(Number);
  for (let i = 0; i < 8; i++) { const d = new Date(from); d.setDate(d.getDate() + i); d.setHours(h, m, 0, 0); if (d.getTime() > from && (!a.days?.length || a.days.includes(d.getDay()))) return d.getTime(); } return 0;
}
const tell = () => { save(); changed('alarms'); plan(); };
// The shell gets the times that are coming, nothing else.
// Alarms on chosen days are sent two weeks ahead: the shell goes on while this page is asleep.
export function plan() { const times = (a) => { const l = []; let t = nextOf(a); while (t && l.length < (a.kind === 'alarm' && a.days?.length ? 14 : 1)) { l.push(t); t = nextOf(a, t); } return l; }; send('alarms', { list: L().flatMap((a) => times(a).map((at) => ({ id: a.id, name: a.name || (a.kind === 'timer' ? 'Timer' : 'Alarm'), at, kind: a.kind }))), sound: store.own.alarms.sound !== false }); }
export function timer(minutes, name = '') { const a = { id: id(), kind: 'timer', name, len: minutes * MIN, at: Date.now() + minutes * MIN }; L().push(a); tell(); return a; }
export function alarm(time, name = '', days = []) { const a = { id: id(), kind: 'alarm', name, time, days, on: true }; a.due = nextOf(a); L().push(a); tell(); return a; }
export function pause(a) { if (a.left) { a.at = Date.now() + a.left; a.left = 0; } else { a.left = Math.max(0, a.at - Date.now()); a.at = 0; } tell(); }
export function more(a, minutes) { if (a.left) a.left += minutes * MIN; else a.at = Math.max(Date.now(), a.at) + minutes * MIN; tell(); }
export function again(a) { a.at = Date.now() + a.len; a.left = 0; tell(); }
export function remove(a) { const i = L().indexOf(a); if (i >= 0) L().splice(i, 1); tell(); }
export function put(a, d) { Object.assign(a, d); if (a.kind === 'alarm') a.due = nextOf(a); tell(); }
export const soon = () => L().map((a) => ({ a, at: nextOf(a) })).filter((x) => x.at).sort((x, y) => x.at - y.at);

function ring(m) {
  const a = L().find((x) => x.id === m.id); if (a?.kind === 'timer') { a.at = 0; a.left = 0; a.done = Date.now(); } else if (a && !a.days?.length) a.on = false; tell(); if (document.hidden) return; // the tray says it then
  let n = 0; const beep = store.own.alarms.sound === false ? 0 : setInterval(() => { sound.play('star'); if (++n > 7) clearInterval(beep); }, 1100); if (beep) sound.play('star');
  const card = el(`<div class="ring" role="alertdialog" aria-label="${esc(m.name || 'Timer')}"><i>${icon('clock')}</i><span class="grow"><b>${esc(m.name || (a?.kind === 'alarm' ? 'Alarm' : 'Timer'))}</b><small>${a?.kind === 'alarm' ? esc(a.time) : a?.len ? `${a.len < MIN ? fmt.plural(Math.round(a.len / 1000), 'second') : fmt.plural(Math.round(a.len / MIN), 'minute')}, time is up` : 'Time is up'}</small></span></div>`), gone = () => { clearInterval(beep); card.classList.add('out'); setTimeout(() => card.remove(), 300); };
  for (const [t, fn] of [['5 more minutes', () => (a?.kind === 'timer' ? (more(a, 5), (a.done = 0)) : timer(5, m.name || 'Alarm'))], ['Stop', () => { if (a?.kind === 'timer') remove(a); }]]) { const b = el(`<button class="btn ${t === 'Stop' ? 'main' : ''}">${t}</button>`); b.onclick = () => { fn(); gone(); }; card.append(b); }
  document.body.append(card); setTimeout(gone, 60000);
}
on('alarm', ring);
export function init() { const now = Date.now(); for (const a of L()) if (a.kind === 'alarm' && a.on && !a.days?.length && a.due && a.due < now) a.on = false; store.own.alarms.list = L().filter((a) => !(a.kind === 'timer' && ((a.at && a.at < now) || (!a.at && !a.left)))); plan(); }
// "10", "1h 20m", "90s", "18:30"
export function parse(s) { s = s.trim().toLowerCase(); const c = /^(\d{1,2}):(\d{2})\s*(am|pm)?$/.exec(s); if (c) { let h = +c[1]; if (c[3]) h = (h % 12) + (c[3] === 'pm' ? 12 : 0); return h < 24 && +c[2] < 60 ? { time: `${String(h).padStart(2, '0')}:${c[2]}` } : null; } if (/^\d+(\.\d+)?$/.test(s)) return +s > 0 ? { minutes: +s } : null; let t = 0, ok = false; const r = s.replace(/(\d+(?:\.\d+)?)\s*(h|m|s)[a-z]*/g, (_, n, u) => { ok = true; t += n * { h: 60, m: 1, s: 1 / 60 }[u]; return ''; }); return ok && !r.trim() && t > 0 ? { minutes: t } : null; }
export { toast };
