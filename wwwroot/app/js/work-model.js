// The sums behind Work. Everything about money is arithmetic you can check: hours × rate, a fixed price, or
// Robux × the DevEx rate. It is always an estimate until a commission says paid.
import { store, saveWork, loadWork, id } from './store.js';
import { fmt, toast, question, confirm } from './ui.js';
import { ask, send, on } from './host.js';

export const STATUS = [['asked', 'Asked'], ['accepted', 'Accepted'], ['doing', 'In progress'], ['review', 'In review'], ['delivered', 'Delivered'], ['paid', 'Paid'], ['cancelled', 'Cancelled']];
export const TASK = [['todo', 'To do'], ['doing', 'Doing'], ['waiting', 'Waiting'], ['done', 'Done']];
export const statusName = (s) => (STATUS.find((x) => x[0] === s) || TASK.find((x) => x[0] === s) || [s, s])[1];
export const DEVEX = [[0.0038, '$0.0038, the usual rate'], [0.0035, '$0.0035, earned before 5 September 2025'], [0.0054, '$0.0054, eligible players in the U.S.']];
export const W = () => store.work;
export const find = (kind, x) => (W()[kind] || []).find((y) => y.id === x);
export const nameOf = (kind, x) => (find(kind, x) || {}).name || '';
const DAY = 864e5, midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
export const weekStart = (t = Date.now()) => { const d = new Date(midnight(t)), back = (d.getDay() - (W().week ?? 1) + 7) % 7; d.setDate(d.getDate() - back); return d.getTime(); };
export const shiftDay = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };

// ---- time. The running timer counts as an entry that ends now.
export const entries = (from = 0, to = Infinity) => { const w = W(), l = w.timer ? [...w.time, { id: 'now', ...w.timer, end: Date.now(), running: true }] : w.time; return l.filter((e) => e.end > from && e.start < to); };
export const seconds = (list, from = 0, to = Infinity) => list.reduce((s, e) => s + Math.max(0, Math.min(e.end, to) - Math.max(e.start, from)), 0) / 1000;
export const dayHours = (t) => { const a = midnight(t), b = shiftDay(a, 1); return seconds(entries(a, b), a, b) / 3600; };
export const spent = (key, x) => seconds(entries().filter((e) => e[key] === x));

export function rate(e) { const c = e.commission && find('commissions', e.commission), cl = find('clients', e.client); return c && c.kind === 'hourly' && c.rate ? c.rate : (cl && cl.rate) || W().rate || 0; }
// What an hour on this is worth. Fixed prices don't grow with the hours, so they count when the work is paid, not here.
export const worth = (e, from = 0, to = Infinity) => { const c = e.commission && find('commissions', e.commission); if (c ? c.kind !== 'hourly' : !e.client) return 0; return (seconds([e], from, to) / 3600) * rate(e); };
export function price(c) { if (c.kind === 'hourly') return (spent('commission', c.id) / 3600) * (c.rate || (find('clients', c.client) || {}).rate || W().rate || 0); if (c.kind === 'robux') return (c.amount || 0) * (W().devex || 0.0038); return c.amount || 0; }
export const priceText = (c) => (c.kind === 'hourly' ? `${fmt.money(c.rate || W().rate, W().currency)} an hour` : c.kind === 'robux' ? `${new Intl.NumberFormat('en').format(c.amount || 0)} Robux` : fmt.money(c.amount, W().currency));
export const cash = (n) => fmt.money(Math.abs(n) >= 100 ? Math.round(n) : n, W().currency);
export function money() {
  const w = W(), m = new Date(); m.setDate(1); const from = m.setHours(0, 0, 0, 0), sum = (l) => l.reduce((s, c) => s + price(c), 0), by = (...s) => w.commissions.filter((c) => s.includes(c.status));
  return { owed: sum(by('delivered')), expected: sum(by('accepted', 'doing', 'review')), earned: sum(by('paid').filter((c) => (c.paidAt || 0) >= from)), asked: sum(by('asked')) };
}

// ---- the timer
export async function startTimer(what = {}) {
  await loadWork(); const w = W(); if (w.timer) stopTimer(true); const t = what.task && find('tasks', what.task);
  w.timer = { start: Date.now(), task: '', project: '', client: '', commission: '', note: '', ...(t ? { task: t.id, project: t.project || '', client: t.client || (find('projects', t.project) || {}).client || '', commission: t.commission || '' } : {}), ...what };
  if (t && t.status === 'todo') t.status = 'doing'; saveWork(); send('timer', { on: true, start: w.timer.start, text: timerName(w.timer) });
}
export function stopTimer(quiet) {
  const w = W(), t = w && w.timer; if (!t) return null; const end = Date.now(), e = { id: id(), ...t, end }; w.timer = null; send('timer', { on: false });
  if (end - t.start < 2e4) { saveWork(); if (!quiet) toast('Under 20 seconds, so it was not kept'); return null; }
  w.time.push(e); saveWork(); const h = (end - t.start) / 36e5;
  if (h > 10 && !quiet) question({ title: `That timer ran for ${fmt.hours(h * 3600)}`, text: 'If you forgot it, say when you really stopped.', fields: [{ key: 'end', label: 'Stopped at', type: 'datetime-local', value: local(end) }], ok: 'Save', cancel: 'Keep all of it' }).then((v) => { const x = v && Date.parse(v.end); if (x > t.start) { e.end = x; saveWork(); } });
  else if (!quiet) toast(`${fmt.hours(h * 3600)} saved`, 'good', { label: 'Undo', run: () => { w.time = w.time.filter((x) => x !== e); w.timer = t; saveWork(); } });
  return e;
}
export const toggleTimer = () => (W() && W().timer ? stopTimer() : startTimer(lastWork()));
const lastWork = () => { const e = W().time.at(-1); return e && Date.now() - e.end < 14 * DAY ? { task: e.task || '', project: e.project || '', client: e.client || '', commission: e.commission || '', note: e.note || '' } : {}; };
export const timerName = (e) => (find('tasks', e.task) || {}).title || e.note || nameOf('projects', e.project) || (find('commissions', e.commission) || {}).title || 'Work';
export const context = (e) => [nameOf('projects', e.project), nameOf('clients', e.client) && 'for ' + nameOf('clients', e.client)].filter(Boolean).join(', ');
export const local = (t) => { const d = new Date(t); return `${fmt.iso(t)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
on('timerStop', () => loadWork().then(() => stopTimer(true)));

// ---- one line of text becomes a task: "Fix the lobby #Island @Nova tomorrow 2h !"
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export function parse(line) {
  const t = { title: '', project: '', client: '', due: '', estimate: 0, prio: 0 }, w = W(), words = line.trim().split(/\s+/), keep = [], match = (l, q) => l.find((x) => x.name.toLowerCase().replace(/\s+/g, '').startsWith(q.toLowerCase())) || l.find((x) => x.name.toLowerCase().replace(/\s+/g, '').includes(q.toLowerCase()));
  for (const x of words) {
    const l = x.toLowerCase(); let m;
    if (/^#./.test(x)) { const p = match(w.projects, x.slice(1)); if (p) { t.project = p.id; t.client ||= p.client || ''; continue; } }
    if (/^@./.test(x)) { const c = match(w.clients, x.slice(1)); if (c) { t.client = c.id; continue; } }
    if (/^!{1,3}$/.test(x)) { t.prio = x.length; continue; }
    if ((m = l.match(/^(\d+(?:[.,]\d+)?)(h|m|min)$/))) { t.estimate = +(parseFloat(m[1].replace(',', '.')) / (m[2] === 'h' ? 1 : 60)).toFixed(2); continue; }
    if (l === 'today' || l === 'tomorrow') { t.due = fmt.iso(shiftDay(Date.now(), l === 'today' ? 0 : 1)); continue; }
    if (/^\d{4}-\d\d-\d\d$/.test(l)) { t.due = l; continue; }
    const d = l.length >= 3 ? DAYS.findIndex((n) => n === l || n.slice(0, 3) === l) : -1; if (d >= 0) { const now = new Date(); t.due = fmt.iso(shiftDay(now, ((d - now.getDay() + 7) % 7) || 7)); continue; }
    keep.push(x);
  }
  t.title = keep.join(' '); return t;
}
export function addTask(t) { const x = { id: id(), title: '', project: '', commission: '', client: '', why: '', status: 'todo', due: '', prio: 0, estimate: 0, preset: '', notes: '', created: Date.now(), ...t }; W().tasks.push(x); saveWork(); return x; }
export function doneTask(t, yes = true) { t.status = yes ? 'done' : 'todo'; t.done = yes ? Date.now() : 0; if (yes && W().timer && W().timer.task === t.id) stopTimer(true); saveWork(); }
export const late = (t) => t.status !== 'done' && t.due && fmt.until(t.due) < 0;
export const taskOrder = (a, b) => (a.status === 'doing' ? 0 : 1) - (b.status === 'doing' ? 0 : 1) || (a.due || '9').localeCompare(b.due || '9') || (b.prio || 0) - (a.prio || 0) || a.created - b.created;

const opts = (kind, none = 'None') => [['', none], ...W()[kind].map((x) => [x.id, x.name || x.title])];
export async function editTask(t) {
  const is = !!(t && t.id), v = await question({
    title: is ? t.title : 'New task', two: true, also: is ? { label: 'Delete', danger: true } : null, fields: [
      { key: 'title', label: 'What', value: t?.title, need: true, full: true }, { key: 'why', label: 'Why', value: t?.why, full: true, hint: 'What it is for, in a few words' },
      { key: 'client', label: 'For', type: 'select', options: opts('clients', 'Myself'), value: t?.client }, { key: 'project', label: 'Project', type: 'select', options: opts('projects'), value: t?.project },
      { key: 'commission', label: 'Part of a commission', type: 'select', options: opts('commissions', 'No'), value: t?.commission }, { key: 'preset', label: 'Work with', type: 'select', options: opts('presets', 'Nothing in particular'), value: t?.preset },
      { key: 'due', label: 'Due', type: 'date', value: t?.due }, { key: 'estimate', label: 'Estimate', type: 'number', unit: 'hours', value: t?.estimate || '' },
      { key: 'status', label: 'Where it stands', type: 'select', options: TASK, value: t?.status || 'todo' }, { key: 'prio', label: 'Importance', type: 'select', options: [[0, 'Normal'], [1, 'High'], [2, 'Very high']], value: t?.prio || 0 }, { key: 'notes', label: 'Notes', type: 'area', value: t?.notes }] });
  if (!v) return null; if (v.also) { if (await confirm('Delete this task?', `“${t.title}” goes away. The hours on it stay in Time.`, 'Delete')) { W().tasks = W().tasks.filter((x) => x !== t); saveWork(); } return null; }
  v.prio = +v.prio; if (!is) return addTask({ ...t, ...v }); if (v.status === 'done' && t.status !== 'done') t.done = Date.now(); Object.assign(t, v); saveWork(); return t;
}
export async function editCommission(c) {
  const is = !!(c && c.id), v = await question({
    title: is ? c.title : 'New commission', two: true, fields: [
      { key: 'title', label: 'What they asked for', value: c?.title, need: true, full: true }, { key: 'clientName', label: 'For whom', value: nameOf('clients', c?.client), list: W().clients.map((x) => x.name), hint: 'A name is enough' }, { key: 'due', label: 'Due', type: 'date', value: c?.due },
      { key: 'why', label: 'Why they need it', value: c?.why, full: true }, { key: 'kind', label: 'Price', type: 'select', options: [['fixed', 'One amount'], ['hourly', 'By the hour'], ['robux', 'In Robux']], value: c?.kind || 'fixed' },
      { key: 'amount', label: 'Amount, Robux, or rate per hour', type: 'number', value: (c?.kind === 'hourly' ? c?.rate : c?.amount) || '' }, { key: 'status', label: 'Where it stands', type: 'select', options: STATUS, value: c?.status || 'asked' }, { key: 'link', label: 'Link to the conversation', value: c?.link, hint: 'https://' }, { key: 'notes', label: 'Notes', type: 'area', value: c?.notes }] });
  if (!v) return null; const w = W(); let cl = v.clientName && w.clients.find((x) => x.name.toLowerCase() === v.clientName.toLowerCase()); if (v.clientName && !cl) { cl = { id: id(), name: v.clientName, contact: '', rate: 0, note: '' }; w.clients.push(cl); }
  const x = c && c.id ? c : { id: id(), proofs: [], log: [], created: Date.now() }, was = x.status; Object.assign(x, { title: v.title, client: cl ? cl.id : '', due: v.due, why: v.why, kind: v.kind, link: v.link, notes: v.notes, amount: v.kind === 'hourly' ? 0 : v.amount, rate: v.kind === 'hourly' ? v.amount : 0 });
  if (!is) w.commissions.push(x); if (was !== v.status) move(x, v.status); else saveWork(); return x;
}
export function move(c, status) { c.status = status; (c.log ||= []).push({ at: Date.now(), text: statusName(status) }); if (status === 'paid') c.paidAt = Date.now(); saveWork(); }
export const nextStep = (c) => { const o = ['asked', 'accepted', 'doing', 'review', 'delivered', 'paid'], i = o.indexOf(c.status); return i >= 0 && i < 5 ? o[i + 1] : ''; };

// ---- the things you open while working: Studio, an MCP server, a terminal, a program, a folder, a site, a preset
export const SHORT = { studio: ['Roblox Studio', 'roblox'], mcp: ['MCP server', 'plug'], terminal: ['Terminal', 'term'], vscode: ['VS Code', 'code'], app: ['Program', 'file'], folder: ['Folder', 'folder'], site: ['Website', 'globe'], preset: ['Preset', 'wand'], timer: ['Timer', 'clock'] };
export function shortcuts() { const w = W(); if (!w.shortcuts) { w.shortcuts = [{ id: id(), kind: 'studio', name: 'Roblox Studio' }, { id: id(), kind: 'mcp', name: 'MCP tools' }, { id: id(), kind: 'terminal', name: 'Terminal' }, { id: id(), kind: 'vscode', name: 'VS Code' }, { id: id(), kind: 'site', name: 'Creator Hub', target: 'https://create.roblox.com' }]; saveWork(); } return w.shortcuts; }
export function runShortcut(s, app) {
  if (s.kind === 'studio') { send('openStudio', { placeId: s.placeId || 0, universeId: s.universeId || 0, path: s.target || '' }); toast('Opening Roblox Studio'); }
  else if (s.kind === 'mcp') app.go('work', 'agents', { server: s.server || '' }); else if (s.kind === 'terminal') app.go('console', 'terminal', { folder: s.target || '' });
  else if (s.kind === 'site') app.go('browser', 'web', { url: s.target }); else if (s.kind === 'folder' || s.kind === 'vscode') send('openPath', { path: s.target || '', with: s.kind === 'vscode' ? 'code' : '' });
  else if (s.kind === 'preset') app.go('work', 'agents', { preset: s.target }); else if (s.kind === 'timer') toggleTimer(); else send('openItem', { item: { kind: 'app', name: s.name, target: s.target, process: s.process || '', args: s.args || '' } });
}
export const pick = async (kind) => (await ask('pickFile', { kind }, { reply: 'filePicked', wait: 0 }));
export { saveWork, loadWork, id };
