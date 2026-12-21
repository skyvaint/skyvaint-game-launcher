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

// ======================================================================= the Toolkit, Library, Board and Links views
// Each list below is made the first time it is needed, so an older work file only gains keys and never loses any.
// New keys: kit, prompts, promptVars, snippets, ideas, bugs, checklists, checkTemplates, links.
const KIT = { tool: 'devex', robux: 100000, usd: 500, fee: 30, price: 399, want: 1000, hours: 10, rate: 0, extra: 0, buffer: 10, ladder: { base: 100, growth: 1.35, n: 15, round: 'nice', income: 0 }, zones: [], at: '' };
export function kit() { const w = W(), k = (w.kit ||= {}); for (const [a, b] of Object.entries(KIT)) if (k[a] === undefined) k[a] = structuredClone(b); for (const [a, b] of Object.entries(KIT.ladder)) if (k.ladder[a] === undefined) k.ladder[a] = b; return k; }

// ---- money a Roblox developer works out every week. Plain arithmetic, shown with its inputs.
export const toUsd = (robux, rate = W().devex || 0.0038) => (+robux || 0) * rate;
export const toRobux = (usd, rate = W().devex || 0.0038) => (rate ? (+usd || 0) / rate : 0);
export const afterFee = (price, fee) => Math.floor((+price || 0) * (1 - (+fee || 0) / 100));
export const priceFor = (want, fee) => (fee >= 100 ? 0 : Math.ceil((+want || 0) / (1 - (+fee || 0) / 100)));
export function quote(k = kit()) { const rate = +k.rate || W().rate || 0, work = (+k.hours || 0) * rate, sub = work + (+k.extra || 0), total = sub * (1 + (+k.buffer || 0) / 100); return { rate, work, sub, total, payout: Math.ceil(toRobux(total)), pass: priceFor(Math.ceil(toRobux(total)), k.fee) }; }

// ---- upgrade prices: base × growth^(level-1), rounded the way you choose
export const ROUND = [['none', 'Exact'], ['1', 'Whole'], ['5', 'To 5'], ['10', 'To 10'], ['nice', 'Two figures']];
export function round(v, how) { if (how === 'none') return Math.round(v * 100) / 100; if (how === 'nice') { if (v < 100) return Math.round(v); const p = 10 ** (Math.floor(Math.log10(v)) - 1); return Math.round(v / p) * p; } const s = +how || 1; return Math.max(s, Math.round(v / s) * s); }
export function ladder({ base = 100, growth = 1.35, n = 15, round: how = 'nice', income = 0 } = {}) {
  const l = []; let total = 0; n = Math.max(1, Math.min(200, Math.round(+n) || 1));
  for (let i = 1; i <= n; i++) { const price = round((+base || 0) * (+growth || 1) ** (i - 1), how); if (!Number.isFinite(price)) break; total += price; l.push({ level: i, price, total, wait: income > 0 ? price / income : 0 }); }
  return l;
}
export const luauTable = (l, k) => `-- Price ladder: base ${k.base}, ×${k.growth} a level, ${l.length} levels\nlocal Prices = {\n${l.map((x) => `\t${x.price}, -- level ${x.level}`).join('\n')}\n}\n\nreturn Prices\n`;

// ---- time where your clients are
export const ZONES = [['America/Los_Angeles', 'Los Angeles'], ['America/Chicago', 'Chicago'], ['America/New_York', 'New York'], ['America/Sao_Paulo', 'São Paulo'], ['Europe/London', 'London'], ['Europe/Paris', 'Paris'], ['Europe/Berlin', 'Berlin'], ['Europe/Istanbul', 'Istanbul'], ['Asia/Dubai', 'Dubai'], ['Asia/Kolkata', 'India'], ['Asia/Manila', 'Manila'], ['Asia/Singapore', 'Singapore'], ['Asia/Tokyo', 'Tokyo'], ['Australia/Sydney', 'Sydney']];
export const allZones = () => { try { return Intl.supportedValuesOf('timeZone'); } catch { return ZONES.map((z) => z[0]); } };
export const zoneOk = (tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
// Minutes the zone is ahead of this PC at that moment.
export function zoneShift(tz, t = Date.now()) {
  try { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map((x) => [x.type, x.value])); const there = Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute), d = new Date(t), here = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()); return Math.round((there - here) / 6e4); } catch { return 0; }
}
export function zoneSay(tz, t = Date.now()) {
  const s = zoneShift(tz, t), there = new Date(t + s * 6e4), dd = Math.round((new Date(there).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5), h = Math.abs(s) / 60;
  return { time: fmt.time(there.getTime()), day: dd === 0 ? '' : dd > 0 ? 'tomorrow' : 'yesterday', shift: s === 0 ? 'same time as you' : `${Number.isInteger(h) ? h : h.toFixed(1)} h ${s > 0 ? 'ahead' : 'behind'}`, hour: there.getHours() };
}

// ---- prompts for Claude and ChatGPT. Words in braces are asked for, and remembered.
export const varsOf = (text) => [...new Set([...String(text || '').matchAll(/\{([a-z][\w ]{0,30}?)\}/gi)].map((m) => m[1]))];
export const fill = (text, v = {}) => String(text || '').replace(/\{([a-z][\w ]{0,30}?)\}/gi, (all, k) => (v[k] ?? '') !== '' ? v[k] : all);
const PROMPTS = [
  ['Luau system', 'claude', 'You are an expert Roblox Luau engineer. Build {feature} for my game {game}.\n\nRules:\n- The server decides everything that matters; the client only asks and shows.\n- Check every RemoteEvent argument on the server and rate-limit them.\n- Use task.wait, task.spawn and typed Luau (--!strict).\n- Say where each script goes (ServerScriptService, ReplicatedStorage, StarterPlayerScripts) and why.\n\nReturn every script complete, then a short list of how to test it in Studio.'],
  ['Find the bug', 'claude', 'This Roblox script breaks in {game}.\n\nWhat happens: {problem}\nWhat should happen: {expected}\nOutput window:\n{error}\n\nScript ({script}):\n{code}\n\nFind the cause before changing anything. Explain it in two sentences, then give the smallest fix and how to check it.'],
  ['Exploit review', 'claude', 'Review this Roblox code for exploits: anything a cheater can send from the client, missing checks, trust in client values, and DataStore abuse. For each problem give the line, what a cheater does, and the fix.\n\n{code}'],
  ['Economy check', 'claude', 'My Roblox game {game} has this economy:\nCurrency: {currency}\nHow players earn it: {sources}\nWhat they spend it on: {sinks}\nUpgrade prices: {prices}\n\nFind where it inflates, where players get stuck, and what a paying player skips. Suggest changes with numbers.'],
  ['Game pass ideas', 'any', 'Give me 10 game pass and developer product ideas for {game}, a {genre} game on Roblox. For each: name, price in Robux, what the player gets, and why it is fair to free players. Nothing pay-to-win.'],
  ['Reply to a client', 'chatgpt', 'Write a short, friendly reply to {client} about their Roblox commission "{task}". Status: {status}. Price: {price}. Next step: {next}. Keep it under 80 words, no emojis.'],
  ['Update log', 'chatgpt', 'Turn these changes into an update log for {game} that players will read in the game and on Discord. Short lines, the best change first, no hype words.\n\n{changes}'],
  ['Explain this code', 'any', 'Explain what this Luau code does, line by line where it matters, for someone who knows Lua but not this codebase. Point out anything risky.\n\n{code}'],
];
export function prompts() { const w = W(); if (!w.prompts) { w.prompts = PROMPTS.map(([name, tool, text]) => ({ id: id(), name, tool, text, preset: '', used: 0, at: Date.now() })); saveWork(); } w.promptVars ||= {}; return w.prompts; }
export const TOOLS = [['claude', 'Claude', 'https://claude.ai/new'], ['chatgpt', 'ChatGPT', 'https://chatgpt.com/'], ['any', 'Either', '']];

// ---- Luau snippets
const SNIPS = [
  ['Leaderstats on join', 'data, start', `local Players = game:GetService("Players")\n\nPlayers.PlayerAdded:Connect(function(player)\n\tlocal stats = Instance.new("Folder")\n\tstats.Name = "leaderstats"\n\tstats.Parent = player\n\n\tlocal coins = Instance.new("IntValue")\n\tcoins.Name = "Coins"\n\tcoins.Value = 0\n\tcoins.Parent = stats\nend)`],
  ['Save with UpdateAsync', 'data, datastore', `local DataStoreService = game:GetService("DataStoreService")\nlocal store = DataStoreService:GetDataStore("PlayerData_v1")\n\nlocal function save(userId: number, data: {[string]: any}): boolean\n\tfor attempt = 1, 3 do\n\t\tlocal ok, err = pcall(function()\n\t\t\tstore:UpdateAsync("u_" .. userId, function(old)\n\t\t\t\treturn data\n\t\t\tend)\n\t\tend)\n\t\tif ok then\n\t\t\treturn true\n\t\tend\n\t\twarn("Save failed (" .. attempt .. "): " .. tostring(err))\n\t\ttask.wait(attempt * 2)\n\tend\n\treturn false\nend`],
  ['Remote with a rate limit', 'remotes, security', `local ReplicatedStorage = game:GetService("ReplicatedStorage")\nlocal remote = ReplicatedStorage:WaitForChild("Buy")\n\nlocal last: {[Player]: number} = {}\nlocal GAP = 0.25 -- seconds between calls\n\nremote.OnServerEvent:Connect(function(player, itemId)\n\tif typeof(itemId) ~= "string" or #itemId > 40 then\n\t\treturn\n\tend\n\tlocal now = os.clock()\n\tif last[player] and now - last[player] < GAP then\n\t\treturn\n\tend\n\tlast[player] = now\n\t-- the server checks the price and the player's money here\nend)\n\ngame:GetService("Players").PlayerRemoving:Connect(function(player)\n\tlast[player] = nil\nend)`],
  ['Touch with a cooldown', 'parts, start', `local part = script.Parent\nlocal Players = game:GetService("Players")\nlocal cooling: {[Player]: boolean} = {}\n\npart.Touched:Connect(function(hit)\n\tlocal player = Players:GetPlayerFromCharacter(hit.Parent)\n\tif not player or cooling[player] then\n\t\treturn\n\tend\n\tcooling[player] = true\n\t-- do the thing once\n\ttask.delay(1, function()\n\t\tcooling[player] = nil\n\tend)\nend)`],
  ['Tween a part', 'ui, motion', `local TweenService = game:GetService("TweenService")\n\nlocal function move(part: BasePart, goal: CFrame, seconds: number)\n\tlocal info = TweenInfo.new(seconds, Enum.EasingStyle.Quint, Enum.EasingDirection.Out)\n\tlocal tween = TweenService:Create(part, info, { CFrame = goal })\n\ttween:Play()\n\treturn tween\nend`],
  ['Developer product receipt', 'money, security', `local MarketplaceService = game:GetService("MarketplaceService")\nlocal Players = game:GetService("Players")\n\nlocal handlers: {[number]: (Player) -> boolean} = {\n\t-- [productId] = function(player) give it; return true when saved end,\n}\n\nMarketplaceService.ProcessReceipt = function(info)\n\tlocal player = Players:GetPlayerByUserId(info.PlayerId)\n\tlocal give = handlers[info.ProductId]\n\tif not player or not give then\n\t\treturn Enum.ProductPurchaseDecision.NotProcessedYet\n\tend\n\tlocal ok, done = pcall(give, player)\n\tif ok and done then\n\t\treturn Enum.ProductPurchaseDecision.PurchaseGranted\n\tend\n\treturn Enum.ProductPurchaseDecision.NotProcessedYet\nend`],
  ['Game pass check', 'money', `local MarketplaceService = game:GetService("MarketplaceService")\nlocal PASS_ID = 0 -- your pass\n\nlocal function owns(player: Player): boolean\n\tlocal ok, has = pcall(MarketplaceService.UserOwnsGamePassAsync, MarketplaceService, player.UserId, PASS_ID)\n\treturn ok and has\nend\n\nMarketplaceService.PromptGamePassPurchaseFinished:Connect(function(player, passId, bought)\n\tif bought and passId == PASS_ID then\n\t\t-- give the perk now\n\tend\nend)`],
];
export function snippets() { const w = W(); if (!w.snippets) { w.snippets = SNIPS.map(([name, tags, code]) => ({ id: id(), name, tags: tags.split(',').map((x) => x.trim()), lang: 'luau', code, used: 0, at: Date.now() })); saveWork(); } return w.snippets; }

// ---- ideas, bugs and release checklists
export const STAGES = [['idea', 'Ideas'], ['try', 'Worth trying'], ['build', 'Building'], ['done', 'Shipped']];
export const BUG = [['open', 'Open'], ['fixing', 'Fixing'], ['fixed', 'Fixed'], ['wont', 'Won\'t fix']];
export const SEV = [[3, 'Breaks the game'], [2, 'Bad'], [1, 'Annoying'], [0, 'Looks wrong']];
export const ideas = () => (W().ideas ||= []);
export const bugs = () => (W().bugs ||= []);
export const checklists = () => (W().checklists ||= []);
// Words in a quick line: #tag or #project, ! to !!! for how much it matters.
export function quickLine(line, { places = [] } = {}) {
  const t = { title: '', tags: [], place: '', prio: 0 }, keep = [];
  for (const x of line.trim().split(/\s+/)) {
    if (/^!{1,3}$/.test(x)) { t.prio = x.length; continue; }
    if (/^#./.test(x)) { const q = x.slice(1).toLowerCase(), p = places.find((p) => p.name.toLowerCase().replace(/\s+/g, '').startsWith(q)); if (p && !t.place) t.place = p.id; else t.tags.push(x.slice(1)); continue; }
    keep.push(x);
  }
  t.title = keep.join(' '); return t;
}
// Where a bug or a checklist belongs: one of your projects or one of your games.
export const places = () => [...W().projects.map((p) => ({ id: 'p:' + p.id, name: p.name, color: p.color })), ...W().games.map((g) => ({ id: 'g:' + g.id, name: g.name }))];
export const placeName = (x) => (places().find((p) => p.id === x) || {}).name || '';
const T = (group, ...l) => l.map((text) => ({ group, text }));
export const TEMPLATES = [
  { id: 'update', name: 'An update', items: [...T('Before', 'Test with two or more players in Team Test', 'No errors in the output, server and client', 'Old saves still load; new keys have defaults', 'Every RemoteEvent checks its arguments on the server', 'Controls work on phone, console and PC', 'Save a copy of the place to a file'), ...T('Publish', 'Publish to Roblox', 'Restart servers, or migrate them to the new version', 'Update log and description written', 'Icon or thumbnails changed if it is an event'), ...T('After', 'Play ten minutes in a live server', 'Look at the error report in Creator Hub', 'Post the update on Discord and in the group', 'Check players and retention the next day')] },
  { id: 'launch', name: 'A first launch', items: [...T('Page', 'Name, description and genre', 'Icon and at least three thumbnails', 'Content maturity questionnaire answered', 'Social links: Discord, group'), ...T('Money', 'Game passes and developer products priced', 'Private servers priced, or off', 'Badges for joining and milestones'), ...T('Launch', 'Soft launch with friends first', 'Fix what they found', 'Plan the first ads or sponsors', 'Watch the first day: players, session length, errors')] },
  { id: 'money', name: 'A money check', items: T('Purchases', 'ProcessReceipt handles every product', 'PurchaseGranted only after the save worked', 'Game passes checked on join and after a purchase', 'Prices tried on a small group first', 'Nothing pay-to-win that spoils it for free players', 'Premium players have a reason to stay') },
];
export const templates = () => [...TEMPLATES, ...(W().checkTemplates || [])];

// ---- links you open while working. Your games add their own lines; everything else can be changed.
const LINKS = [
  ['Roblox', 'Creator Hub', 'https://create.roblox.com/dashboard/creations'], ['Roblox', 'Analytics', 'https://create.roblox.com/dashboard/analytics'], ['Roblox', 'Documentation', 'https://create.roblox.com/docs'], ['Roblox', 'Engine API', 'https://create.roblox.com/docs/reference/engine'], ['Roblox', 'DevForum', 'https://devforum.roblox.com'], ['Roblox', 'Talent Hub', 'https://create.roblox.com/talent'], ['Roblox', 'DevEx', 'https://create.roblox.com/docs/production/monetization/developer-exchange'], ['Roblox', 'Roblox status', 'https://status.roblox.com'],
  ['Assistants', 'Claude', 'https://claude.ai/new'], ['Assistants', 'ChatGPT', 'https://chatgpt.com/'], ['Assistants', 'Claude Code docs', 'https://code.claude.com/docs'],
  ['Code', 'GitHub', 'https://github.com'], ['Code', 'Luau', 'https://luau.org'], ['Code', 'Rojo', 'https://rojo.space'],
  ['People', 'Discord', 'https://discord.com/app'],
];
export const standardLinks = () => LINKS.map(([group, name, url]) => ({ group, name, url }));
export function links() { const w = W(); if (!w.links) { w.links = standardLinks().map((x) => ({ id: id(), ...x })); saveWork(); } return w.links; }
export const host = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return u; } };
export const gameLinks = (g) => [['Game page', `https://www.roblox.com/games/${g.placeId}`], ...(g.universeId ? [['Creator Hub', `https://create.roblox.com/dashboard/creations/experiences/${g.universeId}/overview`]] : [])];
