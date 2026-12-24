// Work: one place to run a small studio alone. Today answers what now, how long, and what it is worth, with the things
// you open every day one click away.
import { app } from '../main.js';
import { send, ask, on } from '../host.js';
import { store, watch, has, save } from '../store.js';
import { frame, foot } from '../frame.js';
import { sound } from '../sound.js';
import { bars, line } from '../charts.js';
import { tokens } from '../highlight.js';
import * as M from '../work-model.js';
import { $, $$, el, esc, fmt, icon, menu, question, confirm, sheet, toast, row, button, iconButton, toggle, debounce, choice, picker, timeSpan } from '../ui.js';

const { W, find, nameOf, cash } = M;
let f = null, root = null, offs = [], tick = 0, month = null, day = null, activity = {}, project = '', heavy = null, stats = null, calm = false, lastView = '';
const VIEWS = [['today', 'Today'], ['tasks', 'Tasks'], ['commissions', 'Commissions'], ['time', 'Time'], ['games', 'My games'], ['code', 'Code'], ['animating', 'Animating'], ['agents', 'Agents'], ['ai', 'Roblox AI'], ['kit', 'Toolkit'], ['library', 'Library'], ['board', 'Board'], ['links', 'Links']];
on('work', (m) => { if (m.activity) activity = m.activity; }); on('activity', (m) => { activity = m.days || activity; });

const work = {
  get frame() { return f; },
  async open(place, { view, ...args } = {}) {
    root = place; f = frame(root, { title: 'Work', views: VIEWS.filter(([v]) => !['games', 'code', 'animating', 'agents', 'ai'].includes(v) || has('work.' + v)), home: () => app.home(), onView: paint });
    const first = view || store.own.work.view || 'today'; f.body.append(el('<p class="empty">Opening your work…</p>')); await M.loadWork(); if (!f) return;
    badges(); f.show(first, args); offs = [watch('work', debounce(again, 30))]; tick = setInterval(clock, 1000);
  },
  close() { offs.forEach((o) => o()); offs = []; clearInterval(tick); heavy?.close?.(); heavy = null; f = null; },
  goto(view, args) { f.show(view || f.view, args); },
  action(a, e) {
    if (heavy?.action?.(a, e)) return true;
    if (a === 'space' && f.view !== 'code') { M.toggleTimer(); sound.play('confirm'); return true; }
    const q = $('.quick input', root) || $('.lib-find input', root); if (a === 'search' && q) { q.focus(); sound.play('open'); return true; }
    if (a === 'menu') { const n = document.activeElement; if (n && n.oncontextmenu) { const r = n.getBoundingClientRect(); n.oncontextmenu({ preventDefault() {}, clientX: r.left + 40, clientY: r.bottom }); return true; } }
    return false;
  },
  raw(e) { return heavy?.raw?.(e) || false; },
  hints: () => heavy?.hints?.() || [['space', W()?.timer ? 'Stop the timer' : 'Start the timer'], f?.view === 'today' || f?.view === 'tasks' ? ['search', 'New task'] : f?.view === 'board' ? ['search', { bugs: 'New bug', ship: 'New step' }[boardTab()] || 'New idea'] : f?.view === 'library' ? ['search', 'Find'] : null, ['menu', 'Options'], ['back', 'Menu']],
  side: () => [['prev', ''], ['next', 'Views']],
};
export default work;

function paint(view, body, _f, args = {}) {
  heavy?.close?.(); heavy = null; store.own.work.view = view; root.dataset.view = view;
  // A view you chose slides in from the side it sits on; a redraw after a change stays still.
  const i = VIEWS.findIndex((v) => v[0] === view), j = VIEWS.findIndex((v) => v[0] === lastView); body.style.setProperty('--dx', lastView && lastView !== view ? (i > j ? 1 : -1) : 0); body.classList.toggle('wk-still', calm); calm = false; lastView = view;
  if (['code', 'animating', 'agents', 'ai'].includes(view)) { import(`./${view}.js`).then((m) => { if (f && f.view === view) { heavy = m.default; heavy.open(body, f, args); foot(); } }); return; }
  ({ today, tasks, commissions, time, games, kit: toolkit, library, board, links }[view])(body, args);
}
// A change to the work file draws the view again, in place: same scroll, same focus, no entrance. While you type in a
// field the view is left alone, except for a quick line, which is drawn again and keeps its place.
const again = () => {
  if (!f || heavy) return; const a = document.activeElement, typing = !!a?.matches?.('input, textarea') && f.body.contains(a), qk = typing && a.closest('.quick'); badges(); if (typing && !qk) return;
  if (Date.now() - hush < 250) return;
  const tops = $$('.scroll', f.body).map((n) => n.scrollTop), at = a?.dataset?.id, q = qk ? a.value : '', key = qk ? qk.dataset.q || '' : '';
  calm = true; f.show(f.view); $$('.scroll', f.body).forEach((n, i) => { if (tops[i]) n.scrollTop = tops[i]; });
  if (qk) { const i = $(`.quick${key ? `[data-q="${key}"]` : ''} input`, f.body); if (i) { i.value = q; i.focus(); } } else if (at) $(`[data-id="${CSS.escape(at)}"]`, f.body)?.focus({ preventScroll: true }); foot();
};
function badges() { const w = W(); f.badge('tasks', w.tasks.filter((t) => t.status !== 'done' && t.due && fmt.until(t.due) <= 0).length); f.badge('commissions', w.commissions.filter((c) => !['paid', 'cancelled', 'asked'].includes(c.status)).length); f.badge('board', (w.bugs || []).filter((b) => b.status === 'open' && b.sev >= 3).length); }
function clock() {
  const w = W(), t = w?.timer, n = $('.run b', root); if (t && n) n.textContent = fmt.clock((Date.now() - t.start) / 1000);
  for (const z of $$('[data-tz]', root || document)) { const s = M.zoneSay(z.dataset.tz); z.textContent = s.time; }
  const fo = w?.focus, fl = $('.focus-left', root); if (fo && fo.end <= Date.now()) endFocus(false); else if (fo && fl) fl.textContent = `Focus: ${fmt.clock(Math.max(0, (fo.end - Date.now()) / 1000)).replace(/^0:/, '')} left`;
}
const head = (t, ...right) => { const h = el(`<h3 class="sec"><span>${esc(t)}</span></h3>`); h.append(...right); return h; };
const dot = (p) => { const x = find('projects', p); return x ? `<i class="pd" style="background:${esc(x.color || '#56616f')}"></i>` : ''; };

// ---- Today
function today(body) {
  const w = W(), t = w.timer, left = el('<div class="scroll wk-l"></div>'), right = el('<div class="scroll wk-r"></div>'), s = fmt.hours(M.dayHours(Date.now()) * 3600);
  const run = el(`<div class="run ${t ? 'on' : ''}"><b class="num">${t ? fmt.clock((Date.now() - t.start) / 1000) : '0:00:00'}</b><span class="grow"><strong>${t ? esc(M.timerName(t)) : 'Nothing is being counted'}</strong><small>${t ? esc(M.context(t) || 'Not linked to anything yet') : `${s} today`}</small></span></div>`);
  const fo = w.focus && w.focus.end > Date.now() ? w.focus : null;
  if (fo) run.querySelector('small').insertAdjacentHTML('beforeend', ` · <span class="focus-left num">Focus: ${fmt.clock(Math.max(0, (fo.end - Date.now()) / 1000)).replace(/^0:/, '')} left</span>`);
  run.append(...(t ? [button('What is it?', () => editTimer(t), { quiet: true }), button(fo ? 'End focus' : 'Focus', (b) => (fo ? endFocus(true) : focusMenu(b)), { quiet: true, ic: 'clock' }), button('Stop', () => M.stopTimer(), { main: true, ic: 'stop' })]
    : [button('Log time', () => logTime(), { quiet: true, ic: 'plus', tip: 'Say how long you worked, without the timer' }), button('Focus', (b) => focusMenu(b), { quiet: true, ic: 'clock' }), button('Start', () => M.toggleTimer(), { main: true, ic: 'play' })]));
  const list = w.tasks.filter((x) => x.status !== 'done' && (x.status === 'doing' || (x.due && fmt.until(x.due) <= 1))).sort(M.taskOrder), rest = w.tasks.filter((x) => x.status !== 'done' && !list.includes(x)).sort(M.taskOrder), plan = el('<div class="list"></div>');
  plan.append(...list.map((x) => taskRow(x))); if (!list.length) plan.append(el('<p class="empty">Nothing is due today. Type something above, or take one from below.</p>'));
  left.append(run, shortcutRow(), head('Plan for today'), quick(), plan, ...(rest.length ? [head('Next', button(`All ${rest.length + list.length}`, () => f.show('tasks'), { quiet: true })), wrap(rest.slice(0, 6).map((x) => taskRow(x)))] : []));
  const ws = M.weekStart(), days = Array.from({ length: 7 }, (_, i) => M.shiftDay(ws, i)), hours = days.map((d) => M.dayHours(d)), total = hours.reduce((a, b) => a + b, 0), value = M.entries(ws).reduce((a, e) => a + M.worth(e, ws), 0), m = M.money(), td = fmt.iso();
  right.append(head('This week', button('Time', () => f.show('time'), { quiet: true })),
    bars(days.map((d, i) => ({ label: new Date(d).toLocaleDateString('en', { weekday: 'short' }), value: hours[i], tip: 'on ' + fmt.day(d), on: fmt.iso(d) === td, muted: d > Date.now(), d })), { goal: w.goal ? { value: w.goal, label: `Goal ${w.goal} h` } : null, say: (v) => fmt.hours(v * 3600), name: 'Hours per day this week', pick: (d) => { month = null; day = fmt.iso(d.d); f.show('time'); } }),
    el(`<p class="sum"><b>${fmt.hours(total * 3600)}</b> this week${w.goal ? ` of ${w.goal * 7} h` : ''}${value ? `, about <b>${cash(value)}</b> by the hour` : ''}.</p>`),
    ...(streak() > 1 ? [el(`<p class="streak-line">${icon('star')}<b>${streak()} days</b> in a row at your goal</p>`)] : []),
    el('<div class="wk-acts"></div>'),
    notes(), head('Money', iconButton('info', 'How this is worked out', () => toast('Fixed prices as agreed, hours × rate, Robux × your DevEx rate. An estimate until it is paid.'))),
    el(`<div class="facts">${[['Owed to you', m.owed, 'delivered, not paid yet'], ['Expected', m.expected, 'accepted and in progress'], ['Paid this month', m.earned, '']].map(([k, v, n]) => `<div><span>${k}${n ? `<small>${n}</small>` : ''}</span><b class="num">${cash(v)}</b></div>`).join('')}</div>`), comingUp());
  $('.wk-acts', right).append(button('Copy the week', copyWeek, { quiet: true, ic: 'copy', tip: 'A short report you can paste anywhere' }), button('Set a day\'s total', () => setTotal(fmt.iso()), { quiet: true, ic: 'clock' }));
  body.append(left, right);
}

// ---- time by hand: "I worked 2 h 30 on this", or "today was 6 hours in all"
// Accepts 2h30, 2h 30m, 2:30, 2.5, 150m, 90 (minutes when over 12).
export function duration(text) {
  const s = String(text || '').trim().toLowerCase().replace(',', '.'); if (!s) return 0; let m;
  if ((m = s.match(/^(\d+):(\d{1,2})$/))) return (+m[1] * 60 + +m[2]) * 60;
  if ((m = s.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?$/)) && (m[1] || m[2])) return Math.round(((+m[1] || 0) * 60 + (+m[2] || 0)) * 60);
  if ((m = s.match(/^(\d+)\s*h\s*(\d+)$/))) return (+m[1] * 60 + +m[2]) * 60;
  if ((m = s.match(/^\d+(?:\.\d+)?$/))) { const v = +s; return Math.round((v > 12 ? v : v * 60) * 60); }
  return 0;
}
async function logTime(iso) {
  const w = W(), d0 = iso || fmt.iso(), today0 = d0 === fmt.iso(), endAt = today0 ? new Date() : new Date(d0 + 'T18:00');
  const v = await question({ title: 'Log time', text: 'How long you worked, without the timer. It is added to that day like any other hours.', two: true, ok: 'Add it', fields: [
    { key: 'len', label: 'How long', hint: '2h 30m, 1:45 or 1.5', need: true, auto: true },
    { key: 'day', label: 'Which day', type: 'date', value: d0 },
    { key: 'end', label: 'Finished at', type: 'time', value: `${String(endAt.getHours()).padStart(2, '0')}:${String(endAt.getMinutes()).padStart(2, '0')}` },
    { key: 'task', label: 'Task', type: 'select', options: [['', 'None'], ...w.tasks.filter((x) => x.status !== 'done').map((x) => [x.id, x.title])] },
    { key: 'project', label: 'Project', type: 'select', options: [['', 'None'], ...w.projects.map((x) => [x.id, x.name])] },
    { key: 'note', label: 'What for', full: true }] });
  if (!v) return; const s = duration(v.len); if (!s) return toast('Say how long, like 2h 30m or 1.5', 'bad'); if (s > 24 * 3600) return toast('That is more than a day.', 'bad');
  let end = new Date(`${v.day || d0}T${v.end || '18:00'}`).getTime(); if (!(end > 0)) end = Date.now(); end = Math.min(end, Date.now() + 60e3);
  const tk = find('tasks', v.task), e = { id: M.id(), start: end - s * 1000, end, task: v.task || '', project: v.project || tk?.project || '', client: tk?.client || '', commission: tk?.commission || '', note: v.note || (v.task ? '' : 'Added by hand'), hand: true };
  w.time.push(e); M.saveWork(); sound.play('confirm'); toast(`${fmt.hours(s)} added to ${fmt.day(fmt.iso(end))}`, 'good', { label: 'Undo', run: () => { w.time = w.time.filter((x) => x !== e); M.saveWork(); } });
}
// Makes a day add up to what you say: adds the missing time, or trims the latest hours of that day.
async function setTotal(iso) {
  const w = W(), a = new Date(iso + 'T00:00').getTime(), b = M.shiftDay(a, 1), now0 = M.seconds(M.entries(a, b), a, b);
  const v = await question({ title: `Hours on ${fmt.day(iso)}`, text: `Counted now: ${fmt.hours(now0)}. Say what it really was.`, ok: 'Set it', fields: [{ key: 'len', label: 'In all', hint: '6h, 5:30 or 7.5', value: now0 ? fmt.hours(now0) : '', need: true, auto: true }] });
  if (!v) return; const want = duration(v.len); if (!want && v.len.trim() !== '0') return toast('Say how long, like 6h or 5:30', 'bad'); if (want > 24 * 3600) return toast('That is more than a day.', 'bad');
  const before = w.time.map((x) => ({ ...x })), undo = () => { w.time = before; M.saveWork(); };
  if (want > now0) {
    const len = (want - now0) * 1000, start0 = Math.max(a, Math.min(b - 60e3, Date.now()) - len);
    w.time.push({ id: M.id(), start: start0, end: Math.min(b, start0 + len), task: '', project: '', client: '', commission: '', note: 'Added by hand', hand: true });
  } else {
    let cut = (now0 - want) * 1000; const l = w.time.filter((x) => x.end > a && x.start < b).sort((p, q) => q.end - p.end);
    for (const x of l) { if (cut <= 0) break; const inDay = Math.min(x.end, b) - Math.max(x.start, a); if (inDay <= cut) { if (x.start >= a && x.end <= b) w.time = w.time.filter((y) => y !== x); else x.end = Math.max(x.start, x.end - inDay); cut -= inDay; } else { x.end -= cut; cut = 0; } }
  }
  M.saveWork(); sound.play('confirm'); toast(`${fmt.day(iso)} is now ${fmt.hours(want)}`, 'good', { label: 'Undo', run: undo });
}

// ---- focus: a set length with the timer on, then a nudge to take a break (from the tray too, if the page is asleep)
function focusMenu(b) {
  const w = W(), len = w.focusLen || 25;
  menu(b, [{ head: 'Focus for' }, ...[...new Set([len, 25, 50, 90])].map((m) => ({ label: `${m} minutes`, run: () => startFocus(m) })), { label: 'Another length…', run: async () => { const v = await question({ title: 'Focus for how long?', fields: [{ key: 'm', label: 'Minutes', type: 'number', value: len }] }); if (v && +v.m > 0) startFocus(Math.min(600, +v.m)); } }]);
}
function startFocus(min) {
  const w = W(); if (!w.timer) M.startTimer(); w.focusLen = min; w.focus = { end: Date.now() + min * 60e3, len: min }; M.saveWork();
  send('focusAlarm', { at: w.focus.end, title: 'Focus done', text: `${min} minutes in. Take a ${w.breakLen || 5}-minute break.` }); sound.play('confirm'); toast(`Focus: ${min} minutes`, 'good');
}
function endFocus(early) {
  const w = W(); if (!w.focus) return; const len = w.focus.len; w.focus = null; send('focusAlarm', { at: 0 });
  if (!early) { w.focusDone = (w.focusDone || 0) + 1; toast(`${len} minutes of focus done. Take a ${w.breakLen || 5}-minute break.`, 'good'); sound.play('confirm'); if (w.focusStop) M.stopTimer(true); }
  M.saveWork();
}
on('focusDone', () => { const w = W(); if (w && w.focus) endFocus(false); });

// ---- days in a row at the daily goal (today counts once it is reached)
function streak() { const w = W(); if (!w.goal) return 0; let n = 0, d = Date.now(); if (M.dayHours(d) < w.goal) d = M.shiftDay(d, -1); while (M.dayHours(d) >= w.goal && n < 400) { n++; d = M.shiftDay(d, -1); } return n; }

// ---- a note for the day, kept with the day
function notes() {
  const w = W(), iso = fmt.iso(), box = el(`<div class="day-note"><textarea rows="3" placeholder="Notes for today: what you did, what's next…" spellcheck="true"></textarea></div>`), ta = $('textarea', box);
  ta.value = (w.notes || {})[iso] || ''; ta.oninput = debounce(() => { (w.notes ||= {})[iso] = ta.value; if (!ta.value) delete w.notes[iso]; M.saveWork(); }, 400);
  const wrap0 = el('<div></div>'); wrap0.append(head('Notes'), box); return wrap0;
}

// ---- the week as text
function copyWeek() {
  const w = W(), ws = M.weekStart(), we = M.shiftDay(ws, 7), l = M.entries(ws, we), days = Array.from({ length: 7 }, (_, i) => M.shiftDay(ws, i)), by = {};
  for (const e of l) { const k = nameOf('projects', e.project) || M.timerName(e); by[k] = (by[k] || 0) + M.seconds([e], ws, we); }
  const done = w.tasks.filter((x) => x.status === 'done' && x.done >= ws && x.done < we);
  const text = [`Week of ${fmt.day(fmt.iso(ws))}: ${fmt.hours(M.seconds(l, ws, we))}`, '', ...days.filter((d) => d <= Date.now()).map((d) => `${new Date(d).toLocaleDateString('en', { weekday: 'short' })}  ${fmt.hours(M.dayHours(d) * 3600)}`), '',
    ...Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, s]) => `• ${k}: ${fmt.hours(s)}`), ...(done.length ? ['', 'Done:', ...done.map((x) => `✓ ${x.title}`)] : []),
    ...((w.notes || {})[fmt.iso()] ? ['', 'Notes:', w.notes[fmt.iso()]] : [])].join('\n');
  send('copyText', { text }); toast('The week is copied', 'good');
}

function comingUp() {
  const w = W(), l = [...w.commissions.filter((c) => c.due && !['paid', 'cancelled', 'delivered'].includes(c.status)).map((c) => ({ due: c.due, title: c.title, sub: nameOf('clients', c.client), run: () => commission(c) })), ...w.tasks.filter((t) => t.due && t.status !== 'done').map((t) => ({ due: t.due, title: t.title, sub: nameOf('projects', t.project), run: () => M.editTask(t) }))].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 7), box = el('<div></div>'); if (!l.length) return box;
  box.append(head('Coming up'), wrap(l.map((x) => { const r = el(`<button class="row slim"><span class="lead"><span class="grow cut">${esc(x.title)}${x.sub ? `<i class="faint">  ${esc(x.sub)}</i>` : ''}</span></span><span class="ctl ${fmt.until(x.due) < 0 ? 'bad' : fmt.until(x.due) < 2 ? 'warn' : 'dim'}">${fmt.due(x.due)}</span></button>`); r.onclick = x.run; return r; }))); return box;
}
const wrap = (rows) => { const l = el('<div class="list"></div>'); l.append(...rows); return l; };

// The things you open every day. Drag-free: the order is the order you added them, and the menu moves them.
function shortcutRow() {
  const box = el('<div class="cuts" role="toolbar" aria-label="Shortcuts"></div>'), l = M.shortcuts();
  l.forEach((s, i) => {
    const pic = s.icon ? `<img src="${esc(s.icon)}" alt="">` : icon((M.SHORT[s.kind] || M.SHORT.app)[1]), b = el(`<button class="sc" title="${esc(s.target || s.name)}">${pic}<span>${esc(s.name)}</span></button>`);
    b.onclick = () => { sound.play('confirm'); M.runShortcut(s, app); };
    b.oncontextmenu = (e) => { e.preventDefault(); const mv = (d) => { l.splice(i + d, 0, l.splice(i, 1)[0]); M.saveWork(); }; menu({ x: e.clientX, y: e.clientY }, [{ icon: 'edit', label: 'Edit', run: () => editCut(s) }, { icon: 'back', label: 'Move left', off: !i, run: () => mv(-1) }, { icon: 'next', label: 'Move right', off: i === l.length - 1, run: () => mv(1) }, '-', { icon: 'trash', label: 'Remove', danger: true, run: () => { l.splice(i, 1); M.saveWork(); } }]); };
    box.append(b);
  });
  const add = el(`<button class="sc plus" title="Add a shortcut">${icon('plus')}<span>Add</span></button>`); add.onclick = () => addCut(add); box.append(add); return box;
}
function addCut(at) {
  const put = (s) => { if (s) { M.shortcuts().push({ id: M.id(), ...s }); M.saveWork(); } };
  menu(at, [{ head: 'What should it open?' },
    { icon: 'roblox', label: 'Roblox Studio', sub: 'Empty, or straight into one of your places', run: () => studioPlace(put) }, { icon: 'plug', label: 'An MCP server', sub: 'Its tools, ready to run', run: async () => { const m = await ask('mcp', { op: 'list' }).catch(() => ({ servers: [] })); if (!m.servers?.length) return toast('No MCP servers are set up on this PC yet', 'bad'); menu($('.sc.plus', root) || at, m.servers.map((s) => ({ icon: 'plug', label: s.name, sub: 'from ' + s.from, run: () => put({ kind: 'mcp', name: s.name, server: s.name }) }))); } },
    { icon: 'term', label: 'A terminal in a folder', run: async () => { const p = await M.pick('folder'); if (p.path) put({ kind: 'terminal', name: base(p.path), target: p.path }); } }, { icon: 'code', label: 'A folder in VS Code', run: async () => { const p = await M.pick('folder'); if (p.path) put({ kind: 'vscode', name: base(p.path), target: p.path }); } },
    { icon: 'file', label: 'A program', run: () => fromStart(put) }, { icon: 'folder', label: 'A folder', run: async () => { const p = await M.pick('folder'); if (p.path) put({ kind: 'folder', name: base(p.path), target: p.path }); } },
    { icon: 'globe', label: 'A website', run: async () => { const v = await question({ title: 'Website', fields: [{ key: 'target', label: 'Address', need: true, hint: 'https://' }, { key: 'name', label: 'Name' }] }); if (v) { const u = /^https?:/i.test(v.target) ? v.target : 'https://' + v.target; put({ kind: 'site', target: u, name: v.name || u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] }); } } },
    ...(W().presets.length ? [{ icon: 'wand', label: 'One of your presets', run: () => menu($('.sc.plus', root) || at, W().presets.map((p) => ({ icon: 'wand', label: p.name, run: () => put({ kind: 'preset', name: p.name, target: p.id }) }))) }] : [])]);
}
const base = (p) => p.split(/[\\/]/).filter(Boolean).pop() || p;
async function studioPlace(put) {
  const m = await ask('studioProjects', {}, { wait: 12000 }).catch(() => ({})), all = [...(m.cloud || []), ...(m.local || [])], box = el('<div class="list"></div>'), s = sheet('Roblox Studio', box, { wide: false, text: 'Which place should it open?', acts: [{ label: 'Cancel', quiet: true }] });
  const add = (label, sub, v) => { const r = row({ title: label, text: sub, run: () => { s.close(); put({ kind: 'studio', name: label, ...v }); } }); box.append(r); }; add('Roblox Studio', 'Its own start page', {});
  for (const p of all) add(p.name || base(p.path || ''), p.path ? 'A file on this PC' : 'Published place', { placeId: p.placeId || p.rootPlaceId || 0, universeId: p.universeId || p.id || 0, target: p.path || '' });
}
async function fromStart(put) {
  const m = await ask('startMenu', {}, { wait: 15000 }).catch(() => ({ apps: [] })), box = el('<div></div>'), find0 = el(`<label class="field">${icon('search')}<input placeholder="Search your programs" autofocus spellcheck="false"></label>`), list = el('<div class="list" style="margin-top:.6rem"></div>'), i = $('input', find0); box.append(find0, list);
  const s = sheet('Which program?', box, { wide: false, acts: [{ label: 'Choose a file instead', run: () => { M.pick('exe').then((p) => p.path && put({ kind: 'app', name: p.title || p.name, target: p.path, icon: p.icon || '', process: p.process || '' })); } }, { label: 'Cancel', quiet: true }] });
  const show = () => { const q = i.value.toLowerCase(); list.replaceChildren(...(m.apps || []).filter((a) => a.name.toLowerCase().includes(q)).slice(0, 40).map((a) => row({ title: a.name, lead: a.icon ? `<img class="face" style="border-radius:.2rem;background:none" src="${esc(a.icon)}" alt="">` : '', cls: 'slim', run: () => { s.close(); put({ kind: 'app', name: a.name, target: a.path, icon: a.icon || '', process: a.process || '' }); } }))); }; i.oninput = show; show();
}
async function editCut(s) { const v = await question({ title: s.name, fields: [{ key: 'name', label: 'Name', value: s.name, need: true }, ...(s.kind === 'mcp' ? [] : [{ key: 'target', label: s.kind === 'site' ? 'Address' : 'What it opens', value: s.target || '' }]), ...(s.kind === 'app' ? [{ key: 'args', label: 'Extra words for the program', value: s.args || '' }] : [])] }); if (v) { Object.assign(s, v); M.saveWork(); } }
async function editTimer(t) { const w = W(), v = await question({ title: 'What are you working on?', two: true, fields: [{ key: 'task', label: 'Task', type: 'select', value: t.task, full: true, options: [['', 'Something else'], ...w.tasks.filter((x) => x.status !== 'done' || x.id === t.task).map((x) => [x.id, x.title])] }, { key: 'note', label: 'Or in your own words', value: t.note, full: true }, { key: 'project', label: 'Project', type: 'select', options: [['', 'None'], ...w.projects.map((x) => [x.id, x.name])], value: t.project }, { key: 'client', label: 'For', type: 'select', options: [['', 'Myself'], ...w.clients.map((x) => [x.id, x.name])], value: t.client }, { key: 'start', label: 'Started at', type: 'datetime-local', value: M.local(t.start) }] }); if (!v) return; const x = find('tasks', v.task); Object.assign(t, v, { start: Math.min(Date.now(), Date.parse(v.start) || t.start), commission: (x && x.commission) || t.commission || '' }); if (x) { t.project ||= x.project; t.client ||= x.client; } M.saveWork(); }

// ---- Tasks
function quick() {
  const q = el(`<label class="field quick">${icon('plus')}<input placeholder="What needs doing?   #project  @client  tomorrow  2h  !" aria-label="New task" spellcheck="false" maxlength="300"></label>`), i = $('input', q);
  i.onkeydown = (e) => { if (e.key !== 'Enter' || !i.value.trim()) return; e.preventDefault(); const t = M.parse(i.value); if (!t.title) return; if (f.view === 'today' && !t.due) t.due = fmt.iso(); if (project && !t.project) t.project = project; i.value = ''; M.addTask(t); sound.play('pick'); }; return q;
}
function taskRow(t) {
  const s = M.spent('task', t.id), due = fmt.due(t.due), done = t.status === 'done', sub = [nameOf('projects', t.project), nameOf('clients', t.client) && 'for ' + nameOf('clients', t.client), t.why].filter(Boolean).join(', '), on0 = W().timer?.task === t.id;
  const r = el(`<div class="row task hot ${done ? 'done' : ''} ${on0 ? 'now' : ''}"><span class="lead"><button class="tick" role="checkbox" aria-checked="${done}" aria-label="Done">${icon('check')}</button><button class="grow ttl" data-id="${t.id}"><b>${t.prio ? `<i class="pr" title="${t.prio > 1 ? 'Very important' : 'Important'}">${'!'.repeat(Math.min(2, t.prio))}</i> ` : ''}${esc(t.title)}</b>${sub ? `<span class="sub cut">${dot(t.project)}${esc(sub)}</span>` : ''}</button></span><span class="ctl">${t.status === 'waiting' ? '<span class="dim">waiting</span>' : ''}${s || t.estimate ? `<span class="num dim">${s ? fmt.hours(s) : ''}${t.estimate ? `${s ? ' of ' : ''}${fmt.hours(t.estimate * 3600)}` : ''}</span>` : ''}${due && !done ? `<span class="${M.late(t) ? 'bad' : fmt.until(t.due) === 0 ? 'ice' : 'dim'}">${due}</span>` : ''}</span></div>`);
  const p = iconButton(on0 ? 'stop' : 'play', on0 ? 'Stop counting' : t.preset ? 'Start, with its preset' : 'Start counting', () => (on0 ? M.stopTimer() : begin(t)), on0 ? 'on' : ''); if (!done) $('.ctl', r).append(p);
  $('.tick', r).onclick = () => { sound.play(done ? 'back' : 'star'); if (!done) r.classList.add('done'); setTimeout(() => M.doneTask(t, !done), done || document.body.classList.contains('calm') ? 0 : 320); }; const b = $('.ttl', r); b.onclick = () => M.editTask(t);
  b.oncontextmenu = r.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation?.(); menu({ x: e.clientX, y: e.clientY }, [{ icon: on0 ? 'stop' : 'play', label: on0 ? 'Stop counting' : 'Start counting', run: () => (on0 ? M.stopTimer() : M.startTimer({ task: t.id })) }, ...(W().presets.length ? [{ icon: 'wand', label: 'Hand it to an assistant', run: () => app.go('work', 'agents', { preset: t.preset || W().presets[0].id, task: t.id }) }] : []), { icon: 'edit', label: 'Edit', run: () => M.editTask(t) }, { icon: 'calendar', label: 'Tomorrow', run: () => { t.due = fmt.iso(M.shiftDay(Date.now(), 1)); M.saveWork(); } }, { icon: 'copy', label: 'Duplicate', run: () => M.addTask({ ...t, id: M.id(), status: 'todo', done: 0, created: Date.now() }) }, '-', { icon: 'trash', label: 'Delete', danger: true, run: () => { const l = W().tasks, i = l.indexOf(t); l.splice(i, 1); M.saveWork(); toast('Task deleted', '', { label: 'Undo', run: () => { l.splice(i, 0, t); M.saveWork(); } }); } }]); };
  return r;
}
function begin(t) { M.startTimer({ task: t.id }); sound.play('confirm'); if (t.preset) app.go('work', 'agents', { preset: t.preset, task: t.id }); }
function tasks(body) {
  const w = W(), s = el('<div class="scroll wk-one"></div>'), board = store.own.work.board; f.right.append(choice(board ? 'board' : 'list', [['list', 'List'], ['board', 'Board']], (v) => { store.own.work.board = v === 'board'; store.cfg && import('../store.js').then((x) => x.save()); f.show('tasks'); }), button('Projects', () => projects(), { quiet: true, ic: 'layers' }), button('New task', () => M.editTask(project ? { project } : null), { ic: 'plus' }));
  if (w.projects.length) { const p = el('<div class="filters"></div>'); for (const x of [{ id: '', name: 'Everything' }, ...w.projects]) { const b = el(`<button class="view ${project === x.id ? 'on' : ''}">${x.id ? dot(x.id) : ''}${esc(x.name)}</button>`); b.onclick = () => { project = x.id; f.show('tasks'); }; p.append(b); } s.append(p); }
  const l = w.tasks.filter((t) => !project || t.project === project).sort(M.taskOrder); s.append(quick());
  if (board) {
    const g = el('<div class="board"></div>'); for (const [st, name] of M.TASK) { const mine = l.filter((t) => t.status === st).slice(0, st === 'done' ? 12 : 99), c = el(`<section><h3 class="sec"><span>${name}</span><i class="faint num">${mine.length || ''}</i></h3><div class="drop"></div></section>`), d = $('.drop', c); for (const t of mine) { const n = el(`<button class="slip" draggable="true" data-id="${t.id}"><b>${esc(t.title)}</b><span class="sub">${dot(t.project)}${esc([nameOf('projects', t.project), t.due && st !== 'done' ? fmt.due(t.due) : ''].filter(Boolean).join(', '))}</span></button>`); n.onclick = () => M.editTask(t); n.ondragstart = (e) => e.dataTransfer.setData('text/plain', t.id); d.append(n); } c.ondragover = (e) => { e.preventDefault(); c.classList.add('over'); }; c.ondragleave = () => c.classList.remove('over'); c.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); c.classList.remove('over'); const t = find('tasks', e.dataTransfer.getData('text/plain')); if (t && t.status !== st) { if (st === 'done') M.doneTask(t); else { t.status = st; t.done = 0; M.saveWork(); } sound.play('pick'); } }; g.append(c); } s.append(g);
  } else {
    const open = l.filter((t) => t.status !== 'done'), u = (t) => (t.due ? fmt.until(t.due) : 1e3), groups = [['Late', (t) => u(t) < 0], ['Today', (t) => u(t) === 0], ['This week', (t) => u(t) > 0 && u(t) < 8], ['Later', (t) => u(t) >= 8 && u(t) < 1e3], ['No date', (t) => u(t) === 1e3]];
    for (const [name, is] of groups) { const g = open.filter(is); if (g.length) s.append(head(name), wrap(g.map(taskRow))); } if (!open.length) s.append(el('<p class="empty"><b>Nothing to do</b>Type a line above and press Enter. Words like #project, @client, tomorrow, 2h and ! are understood.</p>'));
    const done = l.filter((t) => t.status === 'done').sort((a, b) => (b.done || 0) - (a.done || 0)); if (done.length) s.append(head('Done', el(`<i class="faint num">${done.length}</i>`)), wrap(done.slice(0, 15).map(taskRow)));
  }
  body.append(s);
}
function projects() {
  const w = W(), box = el('<div class="list"></div>'), edit = async (p) => { const v = await question({ title: p ? p.name : 'New project', two: true, also: p ? { label: 'Delete', danger: true } : null, fields: [{ key: 'name', label: 'Name', value: p?.name, need: true }, { key: 'client', label: 'For', type: 'select', options: [['', 'Myself'], ...w.clients.map((c) => [c.id, c.name])], value: p?.client }, { key: 'folder', label: 'Folder', value: p?.folder, full: true, pick: async () => (await M.pick('folder')).path }, { key: 'color', label: 'Colour', type: 'color', value: p?.color || ['#46f0a8', '#28c8ff', '#9b7bff', '#ffbf5c', '#ff7ab8'][w.projects.length % 5] }] }); if (!v) return; if (v.also) { if (await confirm(`Delete ${p.name}?`, 'Its tasks and hours stay, without a project.', 'Delete')) w.projects = w.projects.filter((x) => x !== p); } else if (p) Object.assign(p, v); else w.projects.push({ id: M.id(), ...v }); M.saveWork(); fill(); };
  const fill = () => box.replaceChildren(...w.projects.map((p) => row({ title: p.name, text: [nameOf('clients', p.client) && 'for ' + nameOf('clients', p.client), fmt.hours(M.spent('project', p.id)), p.folder].filter(Boolean).join(', '), lead: dot(p.id), run: () => edit(p) })), button('New project', () => edit(null), { quiet: true, ic: 'plus' })); fill(); sheet('Projects', box, { wide: false, acts: [{ label: 'Done', main: true }] });
}

// ---- Commissions
function commissions(body) {
  const w = W(), s = el('<div class="scroll wk-one"></div>'), m = M.money(); f.right.append(button('Clients', clients, { quiet: true, ic: 'users' }), button('New commission', () => M.editCommission().then((c) => c && commission(c)), { ic: 'plus' }));
  s.append(el(`<p class="sum big"><b>${cash(m.owed)}</b> owed to you, <b>${cash(m.expected)}</b> expected, <b>${cash(m.earned)}</b> paid this month. <span class="faint">Estimates until they are paid.</span></p>`));
  for (const [name, st] of [['Waiting for your answer', ['asked']], ['In progress', ['accepted', 'doing', 'review']], ['Delivered, not paid', ['delivered']], ['Finished', ['paid', 'cancelled']]]) {
    const l = w.commissions.filter((c) => st.includes(c.status)).sort((a, b) => (st[0] === 'paid' ? (b.paidAt || b.created) - (a.paidAt || a.created) : (a.due || '9').localeCompare(b.due || '9'))); if (!l.length) continue;
    s.append(head(name), wrap(l.map((c) => {
      const h = M.spent('commission', c.id), next = M.nextStep(c), open = !['paid', 'cancelled'].includes(c.status), r = el(`<div class="row hot com ${open ? '' : 'done'}"><span class="lead"><button class="grow ttl" data-id="${c.id}"><b>${esc(c.title)}</b><span class="sub cut">${esc([nameOf('clients', c.client) && 'for ' + nameOf('clients', c.client), c.why].filter(Boolean).join(', '))}</span></button></span><span class="ctl">${(c.proofs || []).length ? `<span class="dim" title="Proofs">${icon('image')} ${c.proofs.length}</span>` : ''}${h ? `<span class="num dim">${fmt.hours(h)}</span>` : ''}${c.due && open ? `<span class="${fmt.until(c.due) < 0 ? 'bad' : fmt.until(c.due) < 3 ? 'warn' : 'dim'}">${fmt.due(c.due)}</span>` : ''}<span class="num pr2" title="${esc(M.priceText(c))}">${cash(M.price(c))}</span></span></div>`);
      const b = el(`<button class="btn quiet st" title="${next ? 'Next: ' + M.statusName(next) : ''}">${M.statusName(c.status)}${next ? icon('next') : ''}</button>`); b.onclick = () => next && (M.move(c, next), sound.play('pick'), toast(`${c.title}: ${M.statusName(next).toLowerCase()}`, 'good')); $('.ctl', r).append(b); $('.ttl', r).onclick = () => commission(c); r.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ head: 'Where it stands' }, ...M.STATUS.map(([v, l2]) => ({ label: l2, on: c.status === v, run: () => M.move(c, v) })), '-', { icon: 'play', label: 'Count time on it', run: () => M.startTimer({ commission: c.id, client: c.client, note: c.title }) }, { icon: 'trash', label: 'Delete', danger: true, run: () => dropCom(c) }]); }; return r;
    })));
  }
  if (!w.commissions.length) s.append(el('<p class="empty"><b>No commissions yet</b>Add one with what they asked for, for whom and the price. Hours, proofs and what you are owed follow from there.</p>')); body.append(s);
}
async function dropCom(c) { if (await confirm(`Delete “${c.title}”?`, 'Its proofs are removed from the list. Hours on it stay in Time.', 'Delete')) { W().commissions = W().commissions.filter((x) => x !== c); M.saveWork(); return true; } return false; }
function commission(c) {
  const box = el('<div class="com-one"><div class="l"></div><div class="r"></div></div>'), L = $('.l', box), R = $('.r', box), tasks0 = () => W().tasks.filter((t) => t.commission === c.id);
  const fill = () => {
    const h = M.spent('commission', c.id), ts = tasks0(), p = el('<div class="proofs"></div>');
    for (const x of c.proofs || []) { const pic = x.url && !/\.(mp4|webm|mov)/i.test(x.url) && x.kind !== 'link', n = el(`<figure>${pic ? `<img src="${esc(x.url)}" alt="" loading="lazy">` : x.url && x.kind !== 'link' ? `<video src="${esc(x.url)}" muted controls preload="metadata"></video>` : `<span class="lnk">${icon('link')}</span>`}<figcaption>${esc(x.title || 'Proof')}<small>${fmt.ago(x.at)}</small></figcaption></figure>`); n.onclick = () => (x.kind === 'link' ? app.go('browser', 'web', { url: x.url }) : send('openUrl', { url: x.url })); n.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'edit', label: 'Rename', run: async () => { const v = await question({ title: 'Name this proof', fields: [{ key: 't', label: 'Name', value: x.title }] }); if (v) { x.title = v.t; M.saveWork(); fill(); } } }, { icon: 'trash', label: 'Remove', danger: true, run: () => { c.proofs = c.proofs.filter((y) => y !== x); M.saveWork(); fill(); } }]); }; p.append(n); }
    const add = async (kind) => { if (kind === 'link') { const v = await question({ title: 'Add a link', fields: [{ key: 'url', label: 'Address', need: true }, { key: 'title', label: 'Name' }] }); if (v) proof({ kind: 'link', url: v.url, title: v.title || v.url }); } else { const x = await M.pick('media'); if (x.url) proof({ kind: 'file', url: x.url, title: x.title || x.name || 'Proof' }); } };
    const proof = (x) => { (c.proofs ||= []).push({ id: M.id(), at: Date.now(), ...x }); c.log.push({ at: Date.now(), text: 'Proof added: ' + x.title }); M.saveWork(); fill(); };
    L.replaceChildren(...(c.why ? [el(`<p class="why">${esc(c.why)}</p>`)] : []), ...(c.notes ? [el(`<p class="sel dim" style="white-space:pre-wrap">${esc(c.notes)}</p>`)] : []), head('Proofs', button('Picture or clip', () => add('file'), { quiet: true, ic: 'plus' }), button('Link', () => add('link'), { quiet: true, ic: 'link' })), (c.proofs || []).length ? p : el('<p class="dim">Nothing yet. Pictures, clips and links you add here keep their date.</p>'), head('Tasks', button('Add', async () => { await M.editTask({ commission: c.id, client: c.client }); fill(); }, { quiet: true, ic: 'plus' })), ts.length ? wrap(ts.map((t) => row({ title: t.title, cls: 'slim', control: el(`<span class="dim">${M.statusName(t.status)}</span>`), run: () => M.editTask(t).then(fill) }))) : el('<p class="dim">Break it into tasks to see it in your plan.</p>'));
    R.innerHTML = `<div class="facts">${[['For', nameOf('clients', c.client) || 'Nobody named'], ['Stands at', M.statusName(c.status)], ['Due', c.due ? fmt.day(c.due) : 'No date'], ['Price', M.priceText(c)], ['Hours', fmt.hours(h)], ['Comes to', cash(M.price(c))], ...(h && c.kind !== 'hourly' ? [['Per hour so far', cash(M.price(c) / (h / 3600))]] : [])].map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div><h3 class="sec"><span>What happened</span></h3><div class="log">${(c.log || []).slice().reverse().slice(0, 12).map((x) => `<div><span>${esc(x.text)}</span><small>${fmt.ago(x.at)}</small></div>`).join('') || '<p class="dim">Nothing yet.</p>'}</div>`;
  };
  const next = M.nextStep(c); fill();
  const s = sheet(c.title, box, { acts: [...(next ? [{ label: next === 'doing' ? 'Start it' : M.statusName(next), main: true, icon: 'next', run: () => { M.move(c, next); } }] : []), { label: 'Edit', icon: 'edit', run: () => { M.editCommission(c).then((x) => x && commission(x)); } }, { label: 'Count time', icon: 'play', run: () => { M.startTimer({ commission: c.id, client: c.client, note: c.title }); } }, { label: 'Copy an update for them', icon: 'copy', run: () => { send('copyText', { text: update(c) }); toast('Copied. Paste it where you talk.', 'good'); return false; } }, { label: 'Save as a page', icon: 'out', run: () => { send('exportPage', { name: c.title, html: page(c) }); return false; } }, ...(c.link ? [{ label: 'Open the conversation', quiet: true, run: () => app.go('browser', 'web', { url: c.link }) }] : []), { label: 'Delete', quiet: true, danger: true, run: () => { dropCom(c).then((y) => y && s.close()); return false; } }] });
}
const update = (c) => [`**${c.title}**: ${M.statusName(c.status).toLowerCase()}`, ...W().tasks.filter((t) => t.commission === c.id).map((t) => `${t.status === 'done' ? '✓' : '•'} ${t.title}`), c.due && !['delivered', 'paid'].includes(c.status) ? `Due ${fmt.day(c.due)}` : '', ...(c.proofs || []).filter((p) => p.kind === 'link').map((p) => p.url)].filter(Boolean).join('\n');
function page(c) {
  const t = W().tasks.filter((x) => x.commission === c.id), from = store.cfg.profile.name; return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(c.title)}</title><style>body{margin:0;background:#05070c;color:#e8eff7;font:16px/1.6 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}main{max-width:880px;margin:0 auto;padding:72px 28px}h1{font:300 46px/1.1 Bahnschrift,"Segoe UI",sans-serif;margin:0 0 8px}h2{font:400 18px Bahnschrift,"Segoe UI",sans-serif;color:#dddd55;margin:44px 0 10px;border-bottom:1px solid #1d2938;padding-bottom:8px}p{margin:6px 0}small,.d{color:#8b98a9}li{margin:4px 0}img,video{max-width:100%;border-radius:6px;margin:14px 0 4px;display:block}a{color:#28c8ff}</style><main><h1>${esc(c.title)}</h1><p class="d">For ${esc(nameOf('clients', c.client) || 'you')}, from ${esc(from)}. ${esc(M.statusName(c.status))}${c.due && c.status !== 'paid' ? `, due ${esc(fmt.day(c.due))}` : ''}.</p>${c.why ? `<p>${esc(c.why)}</p>` : ''}${t.length ? `<h2>Work</h2><ul>${t.map((x) => `<li>${esc(x.title)} <span class="d">${esc(M.statusName(x.status).toLowerCase())}</span></li>`).join('')}</ul>` : ''}${(c.proofs || []).length ? `<h2>Proofs</h2>${c.proofs.map((p) => (p.kind === 'link' ? `<p><a href="${esc(p.url)}">${esc(p.title)}</a></p>` : /\.(mp4|webm|mov)/i.test(p.url) ? `<video controls src="${esc(p.url)}"></video><small>${esc(p.title)}, ${esc(fmt.day(p.at))}</small>` : `<img src="${esc(p.url)}" alt="${esc(p.title)}"><small>${esc(p.title)}, ${esc(fmt.day(p.at))}</small>`)).join('')}` : ''}</main></html>`;
}
function clients() {
  const w = W(), box = el('<div class="list"></div>'), edit = async (c) => { const v = await question({ title: c ? c.name : 'New client', two: true, also: c ? { label: 'Delete', danger: true } : null, fields: [{ key: 'name', label: 'Name', value: c?.name, need: true }, { key: 'contact', label: 'Where to reach them', value: c?.contact, hint: 'Discord, mail…' }, { key: 'rate', label: 'Rate per hour', type: 'number', unit: w.currency, value: c?.rate || '', say: `Empty uses your own rate, ${cash(w.rate)}.` }, { key: 'note', label: 'Note', value: c?.note }] }); if (!v) return; if (v.also) { if (await confirm(`Delete ${c.name}?`, 'Commissions and hours stay, without a name.', 'Delete')) w.clients = w.clients.filter((x) => x !== c); } else if (c) Object.assign(c, v); else w.clients.push({ id: M.id(), ...v }); M.saveWork(); fill(); };
  const fill = () => box.replaceChildren(...w.clients.map((c) => row({ title: c.name, text: [c.contact, fmt.plural(w.commissions.filter((x) => x.client === c.id).length, 'commission'), fmt.hours(M.spent('client', c.id))].filter(Boolean).join(', '), run: () => edit(c) })), button('New client', () => edit(null), { quiet: true, ic: 'plus' })); fill(); sheet('Clients', box, { wide: false, acts: [{ label: 'Done', main: true }] });
}

// ---- Time: a month of days, and the entries of the one you chose
function time(body) {
  const w = W(), now = new Date(); day ||= fmt.iso(); month ||= day.slice(0, 7); const [y, mo] = month.split('-').map(Number), first = new Date(y, mo - 1, 1), n = new Date(y, mo, 0).getDate(), lead = (first.getDay() - (w.week ?? 1) + 7) % 7, hrs = Array.from({ length: n }, (_, i) => M.dayHours(new Date(y, mo - 1, i + 1))), total = hrs.reduce((a, b) => a + b, 0), top = Math.max(w.goal || 4, ...hrs);
  const a = first.getTime(), b = new Date(y, mo, 1).getTime(), value = M.entries(a, b).reduce((s, e) => s + M.worth(e, a, b), 0), L = el('<div class="scroll wk-cal"></div>'), R = el('<div class="scroll wk-r"></div>'), go = (d) => { const x = new Date(y, mo - 1 + d, 1); month = fmt.iso(x).slice(0, 7); f.show('time'); };
  f.right.append(button('Export', exportCsv, { quiet: true, ic: 'out', tip: 'A CSV file any spreadsheet opens' }), button('Log time', () => logTime(day), { quiet: true, ic: 'clock', tip: 'Say how long, without a start and an end' }), button('Add hours', () => editEntry(null), { ic: 'plus' }));
  const h = el(`<div class="cal-h"><h2>${first.toLocaleDateString('en', { month: 'long', year: first.getFullYear() === now.getFullYear() ? undefined : 'numeric' })}</h2><p class="sum"><b>${fmt.hours(total * 3600)}</b>${value ? `, about <b>${cash(value)}</b> by the hour` : ''}</p></div>`); h.prepend(iconButton('back', 'Earlier', () => go(-1)), iconButton('next', 'Later', () => go(1))); const g = el('<div class="cal" role="grid"></div>');
  for (let i = 0; i < 7; i++) g.append(el(`<small>${new Date(2024, 0, 7 + (((w.week ?? 1) + i) % 7)).toLocaleDateString('en', { weekday: 'short' })}</small>`)); for (let i = 0; i < lead; i++) g.append(el('<span></span>'));
  for (let d = 1; d <= n; d++) {
    const iso = `${month}-${String(d).padStart(2, '0')}`, due = [...w.commissions.filter((c) => c.due === iso && !['paid', 'cancelled'].includes(c.status)), ...w.tasks.filter((t) => t.due === iso && t.status !== 'done')], v = hrs[d - 1];
    const c = el(`<button class="day ${iso === day ? 'on' : ''} ${iso === fmt.iso() ? 'now' : ''}" aria-label="${esc(fmt.day(iso))}: ${fmt.hours(v * 3600)}"><b>${d}</b><span class="num">${v ? fmt.hours(v * 3600).replace(" h", "h").replace(" min", "m") : ''}</span>${due.length ? `<em title="${esc(due.map((x) => x.title).join(', '))}">${esc(due[0].title)}${due.length > 1 ? ` +${due.length - 1}` : ''}</em>` : ''}<i style="scale:${Math.min(1, v / top)} 1"></i></button>`); c.onclick = () => { day = iso; f.show('time'); }; g.append(c);
  }
  L.append(h, g); const d0 = new Date(day + 'T00:00').getTime(), d1 = M.shiftDay(d0, 1), l = M.entries(d0, d1).sort((p, q) => p.start - q.start); R.append(head(fmt.day(day), el(`<i class="dim num">${fmt.hours(M.seconds(l, d0, d1))}</i>`), button('Set total', () => setTotal(day), { quiet: true, tip: 'Make this day add up to what you really worked' })));
  R.append(l.length ? wrap(l.map((e) => { const r = el(`<button class="row slim ${e.running ? 'now' : ''}"><span class="lead"><span class="grow"><b class="cut">${esc(M.timerName(e))}</b><span class="sub cut">${dot(e.project)}${esc([M.context(e), `${fmt.time(e.start)} to ${e.running ? 'now' : fmt.time(e.end)}`].filter(Boolean).join(', '))}</span></span></span><span class="ctl num">${fmt.hours((e.end - e.start) / 1000)}</span></button>`); r.onclick = () => (e.running ? editTimer(w.timer) : editEntry(e)); return r; })) : el('<p class="dim" style="padding:.8rem 0">No hours on this day.</p>')); seen(R, day); body.append(L, R);
}
// What the PC saw: the programs you chose, counted only while you were using them.
function seen(R, iso) {
  const w = W(), apps = Object.entries((activity[iso] || {}).apps || activity[iso] || {}).filter(([k, v]) => typeof v === 'number' && v > 59).sort((a, b) => b[1] - a[1]), NAME = { RobloxStudioBeta: 'Roblox Studio', Code: 'VS Code', blender: 'Blender', claude: 'Claude', devenv: 'Visual Studio', Photoshop: 'Photoshop' };
  R.append(head('Counted by itself', iconButton('gear', 'Which programs count', chooseApps), toggle(w.auto.on, (v) => { w.auto.on = v; M.saveWork(); send('autoTrack', w.auto); }, 'Count chosen programs'))); if (!w.auto.on) { R.append(el('<p class="dim" style="padding:.6rem 0">Off. Turn it on and skyvaint notes how long your chosen programs were in front, on this PC only. It never notes what was in them.</p>')); return; }
  if (!apps.length) return R.append(el('<p class="dim" style="padding:.6rem 0">Nothing on this day.</p>')); const top = apps[0][1];
  for (const [k, v] of apps.slice(0, 8)) { const r = el(`<div class="seen"><span>${esc(NAME[k] || k)}</span><span class="num dim">${fmt.hours(v)}</span><div class="bar-fill" style="--v:${v / top}"><i></i></div></div>`); R.append(r); } R.append(button('Add it as hours', async () => { const s = apps.reduce((x, y) => x + y[1], 0); editEntry({ start: new Date(iso + 'T10:00').getTime(), end: new Date(iso + 'T10:00').getTime() + s * 1000, note: apps.map(([k]) => NAME[k] || k).slice(0, 3).join(', ') }); }, { quiet: true, ic: 'plus' }));
}
async function chooseApps() { const w = W(), v = await question({ title: 'Which programs count as work?', text: 'Program names as Windows calls them, with commas. Time counts while one of them is in front and you are using the PC.', fields: [{ key: 'a', label: 'Programs', value: w.auto.apps.join(', ') }] }); if (v) { w.auto.apps = v.a.split(',').map((x) => x.trim().replace(/\.exe$/i, '')).filter(Boolean); M.saveWork(); send('autoTrack', w.auto); } }
async function editEntry(e) {
  const w = W(), is = e && e.id, s = e?.start || new Date(day + 'T10:00').getTime(), when = timeSpan({ start: s, end: e?.end || s + 36e5 }), v = await question({ title: is ? 'Hours' : 'Add hours', two: true, top: when.node, also: is ? { label: 'Delete', danger: true } : null, fields: [{ key: 'task', label: 'Task', type: 'select', full: true, options: [['', 'None'], ...w.tasks.map((t) => [t.id, t.title])], value: e?.task }, { key: 'project', label: 'Project', type: 'select', options: [['', 'None'], ...w.projects.map((x) => [x.id, x.name])], value: e?.project }, { key: 'client', label: 'For', type: 'select', options: [['', 'Myself'], ...w.clients.map((x) => [x.id, x.name])], value: e?.client }, { key: 'commission', label: 'Commission', type: 'select', full: true, options: [['', 'None'], ...w.commissions.map((x) => [x.id, x.title])], value: e?.commission }, { key: 'note', label: 'What for', value: e?.note, full: true }] });
  if (!v) return; if (v.also) { w.time = w.time.filter((x) => x.id !== e.id); M.saveWork(); toast('Hours deleted', '', { label: 'Undo', run: () => { w.time.push(e); M.saveWork(); } }); return; }
  const { start: a, end: b } = when.get(); if (!(b > a)) return toast('The end has to be after the start.', 'bad'); const t = find('tasks', v.task), x = { ...v, start: a, end: b, project: v.project || t?.project || '', client: v.client || t?.client || '', commission: v.commission || t?.commission || '' }; if (is) Object.assign(w.time.find((q) => q.id === e.id), x); else w.time.push({ id: M.id(), ...x }); M.saveWork();
}
function exportCsv() {
  const c = (x) => `"${String(x ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`, l = M.entries(0).filter((e) => !e.running).sort((a, b) => a.start - b.start); if (!l.length) return toast('There are no hours to export yet');
  send('exportText', { name: `Hours ${fmt.iso()}.csv`, text: '\ufeff' + [['Date', 'From', 'To', 'Hours', 'What', 'Project', 'Client', 'Commission', 'Rate', 'Worth'].map(c).join(','), ...l.map((e) => [fmt.iso(e.start), fmt.time(e.start), fmt.time(e.end), ((e.end - e.start) / 36e5).toFixed(2), M.timerName(e), nameOf('projects', e.project), nameOf('clients', e.client), (find('commissions', e.commission) || {}).title || '', M.rate(e), M.worth(e).toFixed(2)].map(c).join(','))].join('\r\n') });
}

// ---- My games: what Roblox says in public, kept once a day so there is a line to look back on
function games(body) {
  const w = W(), s = el('<div class="scroll wk-one"></div>'); f.right.append(button('Ask Roblox now', load, { quiet: true, ic: 'reload' }), button('Add a game', addGame, { ic: 'plus' }));
  if (!w.games.length) { s.append(el('<p class="empty"><b>Which games are yours?</b>Add a game by its link and see who is playing, its visits, favourites and likes. Roblox publishes these numbers, so no sign-in is needed.</p>')); body.append(s); return; }
  for (const g of w.games) {
    const now = stats?.items?.find((x) => +x.universeId === +g.universeId), hist = stats?.history?.[g.universeId] || [], pts = hist.map((h) => ({ at: Date.parse(h.d + 'T12:00'), value: h.playing })), v7 = hist.length > 1 ? hist.at(-1).visits - hist[Math.max(0, hist.length - 8)].visits : 0, votes = now ? now.up + now.down : 0;
    const r = el(`<article class="gm"><div class="gm-h">${now?.icon ? `<img src="${esc(now.icon)}" alt="">` : ''}<span class="grow"><h2>${esc(now?.name || g.name)}</h2><p class="dim">${now ? `Updated ${fmt.ago(Date.parse(now.updated))}` : stats ? 'Roblox did not answer for this one' : 'Asking Roblox…'}</p></span></div><div class="gm-b"><div class="facts">${[['Playing now', now && fmt.num(now.playing)], ['Visits', now && fmt.num(now.visits)], ['In the last 7 days', v7 > 0 && '+' + fmt.num(v7)], ['Favourites', now && fmt.num(now.favorites)], ['Liked by', votes && Math.round((now.up / votes) * 100) + '%']].filter((x) => x[1]).map(([k, v]) => `<div><span>${k}</span><b class="num">${v}</b></div>`).join('')}</div><div class="gm-l"><p class="faint">Players at the daily check</p></div></div></article>`);
    $('.gm-l', r).append(line(pts, { say: (v) => fmt.num(v) + ' playing', name: 'Players per day', height: 7 })); $('.gm-h', r).append(button('Studio', () => send('openStudio', { placeId: g.placeId, universeId: g.universeId }), { ic: 'roblox' }), button('Page', () => app.go('browser', 'web', { url: 'https://www.roblox.com/games/' + g.placeId }), { quiet: true, ic: 'globe' }), iconButton('dots', 'Options', (b) => menu(b, [{ icon: 'trash', label: 'Remove from this list', danger: true, run: () => { w.games = w.games.filter((x) => x !== g); M.saveWork(); } }], { side: 'left' }))); s.append(r);
  }
  body.append(s); if (!stats || Date.now() - stats.at > 6e5) load();
}
async function load() { const m = await ask('robloxStats', { universeIds: W().games.map((g) => g.universeId) }, { wait: 20000 }).catch(() => null); stats = { items: m?.items || [], history: m?.history || {}, at: Date.now() }; if (f?.view === 'games') f.show('games'); }
// ======================================================================= shared by the views below
// keep(): save without drawing again (the view already shows the change). commit(): save and draw again in place.
let hush = 0;
const keep = () => { hush = Date.now(); M.saveWork(); };
const redo = () => { if (!f || heavy) return; const a = document.activeElement, tops = $$('.scroll', f.body).map((n) => n.scrollTop), at = a?.dataset?.id; calm = true; f.show(f.view); $$('.scroll', f.body).forEach((n, i) => { if (tops[i]) n.scrollTop = tops[i]; }); if (at) $(`[data-id="${CSS.escape(at)}"]`, f.body)?.focus({ preventScroll: true }); foot(); };
const commit = () => { keep(); redo(); };
const copy = (text, say = 'Copied') => { send('copyText', { text }); sound.play('confirm'); toast(say, 'good'); };
const site = (url) => (has('browser') ? app.go('browser', 'web', { url }) : send('openUrl', { url }));
const int = (n) => new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(Math.round(+n || 0));
const usd = (n) => fmt.money(n, 'USD');
// Children arrive one after another (only transform and opacity move).
const stagger = (n) => { n.classList.add('wk-st'); [...n.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 14))); return n; };
const mv = (l, i, d) => { l.splice(i + d, 0, l.splice(i, 1)[0]); sound.play('pick'); commit(); };
const drop = (l, x, say) => { const i = l.indexOf(x); if (i < 0) return; l.splice(i, 1); sound.play('back'); commit(); toast(say, '', { label: 'Undo', run: () => { l.splice(i, 0, x); commit(); } }); };
const ctx = (n, items) => { n.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation?.(); menu({ x: e.clientX, y: e.clientY }, items()); }; return n; };
const intro = (title, text) => el(`<header class="wk-h"><h2>${esc(title)}</h2><p>${esc(text)}</p></header>`);
function num(label, v, set, { unit = '', step = 'any', say = '', hint = '' } = {}) {
  const n = el(`<label class="kn"><span>${esc(label)}</span><span class="field"><input type="number" step="${step}" min="0" placeholder="${esc(hint)}" spellcheck="false">${unit ? `<i class="faint">${esc(unit)}</i>` : ''}</span>${say ? `<small>${esc(say)}</small>` : ''}</label>`), i = $('input', n);
  i.value = v || v === 0 ? v : ''; i.oninput = () => set(i.value === '' ? 0 : +i.value); return n;
}
const out = (label, value, say = '', big = false) => el(`<div class="kout ${big ? 'big' : ''}"><small>${esc(label)}</small><b class="num">${esc(value)}</b>${say ? `<span>${esc(say)}</span>` : ''}</div>`);

// ======================================================================= Toolkit: the sums of a Roblox developer
const TOOLS = [['devex', 'money', 'DevEx', 'Robux to dollars, and back'], ['market', 'chart', 'Marketplace fee', 'What a sale leaves you'], ['quote', 'edit', 'Commission quote', 'Hours, rate and extras'], ['ladder', 'layers', 'Price ladder', 'Upgrade prices that grow'], ['zones', 'globe', 'Client time', 'Their clock next to yours']];
function toolkit(body) {
  const k = M.kit(), nav = el('<nav class="kit-nav" role="tablist" aria-label="Tools"></nav>'), pane = el('<div class="scroll kit-pane"></div>');
  const show = () => { const box = el('<div class="kit-in"></div>'); pane.replaceChildren(box); pane.scrollTop = 0; ({ devex: kDevex, market: kMarket, quote: kQuote, ladder: kLadder, zones: kZones }[k.tool] || kDevex)(box, k); stagger(box); };
  for (const [id, ic, name, sub] of TOOLS) {
    const b = el(`<button class="kit-t ${k.tool === id ? 'on' : ''}" role="tab" aria-selected="${k.tool === id}" data-id="kit-${id}">${icon(ic)}<span><b>${esc(name)}</b><small>${esc(sub)}</small></span></button>`);
    b.onclick = () => { if (k.tool === id) return; k.tool = id; sound.play('toggle'); $$('.kit-t', nav).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); show(); keep(); }; nav.append(b);
  }
  show(); body.append(stagger(nav), pane);
}
function kDevex(box, k) {
  const w = W(), res = el('<div class="kouts"></div>'), table = el('<div class="ktable"></div>');
  const calc = () => {
    res.replaceChildren(out(`${int(k.robux)} Robux`, usd(M.toUsd(k.robux)), 'paid out by DevEx', true), out(`To get ${usd(k.usd)}`, `${int(M.toRobux(k.usd))} Robux`, 'earned Robux you need', true));
    table.innerHTML = `<div class="kr kh"><span>Robux</span><span>Dollars</span></div>${[10000, 30000, 100000, 250000, 500000, 1000000].map((r) => `<div class="kr"><span class="num">${int(r)}</span><b class="num">${usd(M.toUsd(r))}</b></div>`).join('')}`;
  };
  const known = M.DEVEX.some(([v]) => v === w.devex), rate = num('Another rate', known ? '' : w.devex, (v) => { if (v > 0) { w.devex = v; seg.set(v); keep(); calc(); } }, { unit: '$ per Robux', step: '0.0001', hint: '0.0038' });
  const seg = choice(w.devex, M.DEVEX.map(([v, l]) => [v, `$${v}`, l]), (v) => { w.devex = v; $('input', rate).value = ''; keep(); calc(); }, 'DevEx rate');
  box.append(intro('DevEx', 'What Roblox pays for Robux you earned, at the rate you choose. Robux commissions use the same rate.'),
    el(`<div class="kline"><span class="kl">Rate</span></div>`), el('<p class="note">$0.0038 is the usual rate, $0.0035 is for Robux earned before 5 September 2025, $0.0054 is for eligible players in the U.S. Check the DevEx page for yours.</p>'),
    el('<div class="kins"></div>'), res, el('<h3 class="sec"><span>At a glance</span></h3>'), table);
  $('.kline', box).append(seg, rate); $('.kins', box).append(num('Robux', k.robux, (v) => { k.robux = v; keep(); calc(); }, { unit: 'Robux', step: '1000' }), num('Dollars you want', k.usd, (v) => { k.usd = v; keep(); calc(); }, { unit: 'USD', step: '10' }));
  calc();
}
function kMarket(box, k) {
  const res = el('<div class="kouts"></div>'), table = el('<div class="ktable"></div>');
  const calc = () => {
    const got = M.afterFee(k.price, k.fee), list = M.priceFor(k.want, k.fee);
    res.replaceChildren(out(`A sale at ${int(k.price)} Robux`, `${int(got)} Robux`, `to you, about ${usd(M.toUsd(got))} through DevEx`, true), out(`To receive ${int(k.want)} Robux`, `${int(list)} Robux`, 'is the price to ask', true));
    table.innerHTML = `<div class="kr kh"><span>Price</span><span>You get</span><span>Dollars</span></div>${[25, 49, 99, 199, 399, 799, 1499, 2999].map((p) => { const g = M.afterFee(p, k.fee); return `<div class="kr"><span class="num">${int(p)}</span><span class="num">${int(g)}</span><b class="num">${usd(M.toUsd(g))}</b></div>`; }).join('')}`;
  };
  box.append(intro('Marketplace fee', 'Game passes, developer products and items: Roblox keeps a share of each sale. Change the share if it is different for what you sell.'), el('<div class="kins"></div>'), res, el('<h3 class="sec"><span>Common prices</span></h3>'), table);
  $('.kins', box).append(num('Roblox keeps', k.fee, (v) => { k.fee = Math.min(99, v); keep(); calc(); }, { unit: '%', step: '1' }), num('Price', k.price, (v) => { k.price = v; keep(); calc(); }, { unit: 'Robux', step: '1' }), num('You want to receive', k.want, (v) => { k.want = v; keep(); calc(); }, { unit: 'Robux', step: '10' }));
  calc();
}
function kQuote(box, k) {
  const w = W(), res = el('<div class="kouts"></div>'), cur = w.currency || 'USD', m = (n) => fmt.money(n, cur);
  const text = () => { const q = M.quote(k); return [`Quote`, `${k.hours} h × ${m(q.rate)} an hour = ${m(q.work)}`, ...(k.extra ? [`Extras: ${m(k.extra)}`] : []), ...(k.buffer ? [`Buffer for changes (${k.buffer}%): ${m(q.total - q.sub)}`] : []), `Total: ${m(q.total)}`, ...(cur === 'USD' ? [`In Robux: ${int(q.payout)} by group payout, or a ${int(q.pass)} Robux game pass`] : [])].join('\n'); };
  const calc = () => { const q = M.quote(k); res.replaceChildren(out('Total', m(q.total), `${m(q.work)} of work${k.extra ? `, ${m(k.extra)} extras` : ''}${k.buffer ? `, ${k.buffer}% buffer` : ''}`, true), ...(cur === 'USD' ? [out('In Robux, by group payout', `${int(q.payout)} Robux`, `what you need at $${w.devex} a Robux`, true), out('As a game pass', `${int(q.pass)} Robux`, `after the ${k.fee}% fee`, true)] : [])); };
  box.append(intro('Commission quote', 'Hours times your rate, plus anything fixed, plus room for changes. Copy it for the client, or start the commission from it.'), el('<div class="kins"></div>'), res, el('<div class="lib-acts"></div>'));
  $('.kins', box).append(num('Hours', k.hours, (v) => { k.hours = v; keep(); calc(); }, { unit: 'h', step: '0.5' }), num('Rate', k.rate || '', (v) => { k.rate = v; keep(); calc(); }, { unit: `${cur} an hour`, step: '1', hint: String(w.rate || 0), say: 'Empty uses your own rate.' }), num('Extras', k.extra, (v) => { k.extra = v; keep(); calc(); }, { unit: cur, step: '5', say: 'Assets, music, anything fixed.' }), num('Buffer', k.buffer, (v) => { k.buffer = v; keep(); calc(); }, { unit: '%', step: '5', say: 'For changes they ask for later.' }));
  $('.lib-acts', box).append(button('Copy the quote', () => copy(text(), 'The quote is copied'), { main: true, ic: 'copy' }), button('Start a commission from it', async () => { const c = await M.editCommission({ kind: 'fixed', amount: Math.round(M.quote(k).total), status: 'asked', notes: text() }); if (c) { sound.play('star'); f.show('commissions'); } }, { quiet: true, ic: 'plus' }));
  calc();
}
function kLadder(box, k) {
  const L = k.ladder, sum = el('<div class="kouts"></div>'), table = el('<div class="ktable lad"></div>');
  const calc = () => {
    const l = M.ladder(L), top = l.at(-1)?.price || 1, low = l[0]?.price || 1, wait = (s) => (s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : fmt.hours(s));
    sum.replaceChildren(out(`Level ${l.length}`, int(top), 'the last price', true), out('All of them', int(l.at(-1)?.total || 0), 'to buy every level', true), ...(L.income > 0 ? [out('Time to buy them all', wait((l.at(-1)?.total || 0) / L.income), `at ${int(L.income)} a second`, true)] : []));
    table.style.setProperty('--c', L.income > 0 ? 3 : 2); table.innerHTML = `<div class="kr kh"><span>Level</span><span>Price</span><span>All so far</span>${L.income > 0 ? '<span>Time</span>' : ''}<span></span></div>${l.map((x) => `<div class="kr"><span class="num faint">${x.level}</span><b class="num">${int(x.price)}</b><span class="num">${int(x.total)}</span>${L.income > 0 ? `<span class="num dim">${wait(x.wait)}</span>` : ''}<div class="bar-fill" style="--v:${top > low ? Math.log(x.price / low + 1) / Math.log(top / low + 1) : 1}"><i></i></div></div>`).join('')}`;
  };
  const roundSeg = choice(L.round, M.ROUND, (v) => { L.round = v; keep(); calc(); }, 'Rounding');
  box.append(intro('Price ladder', 'Each level costs the base times the growth, once more for every level. Try a growth between 1.15 and 1.6 and see how far the last level is.'), el('<div class="kins"></div>'), el('<div class="kline"><span class="kl">Rounding</span></div>'), sum, el('<div class="lib-acts"></div>'), table);
  $('.kins', box).append(num('Base price', L.base, (v) => { L.base = v; keep(); calc(); }, { step: '10' }), num('Growth a level', L.growth, (v) => { L.growth = v || 1; keep(); calc(); }, { unit: '×', step: '0.05' }), num('Levels', L.n, (v) => { L.n = Math.min(200, Math.max(1, Math.round(v))); keep(); calc(); }, { step: '1' }), num('Income a second', L.income, (v) => { L.income = v; keep(); calc(); }, { step: '1', say: 'Optional: how long each level takes to afford.' }));
  $('.kline', box).append(roundSeg);
  $('.lib-acts', box).append(button('Copy as a Luau table', () => copy(M.luauTable(M.ladder(L), L), 'The Luau table is copied'), { main: true, ic: 'code' }), button('Copy as lines', () => copy(M.ladder(L).map((x) => `${x.level}\t${x.price}`).join('\n'), 'The prices are copied'), { quiet: true, ic: 'copy' }));
  calc();
}
function kZones(box, k) {
  const list = el('<div class="list zl"></div>'), chips = el('<div class="kchips"></div>');
  const when = () => { if (!k.at) return Date.now(); const [h, m] = k.at.split(':').map(Number), d = new Date(); d.setHours(h, m, 0, 0); return d.getTime(); };
  const calc = () => {
    const t = when(), live = !k.at, me = new Date(t);
    list.replaceChildren(el(`<div class="row slim zr me"><span class="lead"><span class="grow"><b>You</b><span class="sub">this PC</span></span></span><span class="ctl"><b class="num zt" ${live ? 'data-tz="' + esc(Intl.DateTimeFormat().resolvedOptions().timeZone) + '"' : ''}>${fmt.time(me.getTime())}</b></span></div>`),
      ...k.zones.map((z, i) => { const s = M.zoneSay(z.tz, t), work = s.hour >= 9 && s.hour < 19, r = el(`<div class="row slim zr" data-id="z-${i}" tabindex="0"><span class="lead"><i class="zd ${work ? 'on' : ''}" title="${work ? 'Working hours there' : 'Outside working hours there'}"></i><span class="grow"><b>${esc(z.name)}</b><span class="sub">${esc(s.shift)}${s.day ? `, ${s.day}` : ''} · ${esc(z.tz)}</span></span></span><span class="ctl"><b class="num zt" ${live ? `data-tz="${esc(z.tz)}"` : ''}>${s.time}</b></span></div>`); $('.ctl', r).append(iconButton('x', 'Remove', () => { k.zones.splice(i, 1); sound.play('back'); keep(); calc(); })); return r; }));
    chips.replaceChildren(...M.ZONES.filter(([tz]) => !k.zones.some((z) => z.tz === tz)).map(([tz, name]) => { const b = el(`<button class="chip">${icon('plus')}${esc(name)}</button>`); b.onclick = () => { k.zones.push({ tz, name }); sound.play('pick'); keep(); calc(); }; return b; }), button('Another place…', addZone, { quiet: true }));
  };
  const addZone = async () => { const v = await question({ title: 'Add a time zone', text: 'A name you know it by, and its zone, like Europe/Lisbon.', fields: [{ key: 'name', label: 'Name', hint: 'Nova Studios', need: true }, { key: 'tz', label: 'Time zone', list: M.allZones(), need: true, hint: 'America/New_York' }] }); if (!v) return; if (!M.zoneOk(v.tz)) return toast('That is not a time zone this PC knows.', 'bad'); k.zones.push({ tz: v.tz, name: v.name }); sound.play('pick'); keep(); calc(); };
  const at = el('<label class="kn"><span>When it is</span><span class="field"><input type="time" aria-label="A time here"></span><small>Here. Empty means now.</small></label>'), ti = $('input', at); ti.value = k.at || '';
  ti.oninput = () => { k.at = ti.value; keep(); calc(); };
  box.append(intro('Client time', 'Where your clients and players are, next to your own clock. A green dot means it is working hours there.'), el('<div class="kins"></div>'), list, el('<h3 class="sec"><span>Add</span></h3>'), chips);
  $('.kins', box).append(at, button('Now', () => { ti.value = ''; k.at = ''; keep(); calc(); }, { quiet: true, ic: 'clock' })); calc();
}

// ======================================================================= Library: prompts and Luau snippets
const libTab = () => store.own.work.lib || 'prompts';
let selP = '', selS = '', libQ = '', snipTag = '', editing = '';
function library(body) {
  const tab = libTab();
  f.right.append(choice(tab, [['prompts', 'Prompts'], ['snippets', 'Snippets']], (v) => { store.own.work.lib = v; save(); libQ = ''; f.show('library'); }, 'Library'), button(tab === 'prompts' ? 'New prompt' : 'New snippet', () => (tab === 'prompts' ? newPrompt() : newSnip()), { ic: 'plus' }));
  (tab === 'prompts' ? promptsView : snipsView)(body);
}
// A list on the left (search, then items), what you chose on the right.
function split(body, { items, sel, kind, say, row: make, pane, filters, more }) {
  const left = el('<div class="lib-l"></div>'), list = el(`<div class="scroll lib-list" role="listbox" aria-label="${esc(say)}"></div>`), right = el('<div class="scroll lib-r"></div>');
  const find0 = el(`<label class="field lib-find">${icon('search')}<input placeholder="Find ${esc(say.toLowerCase())}" spellcheck="false" aria-label="Find ${esc(say.toLowerCase())}"></label>`), q = $('input', find0); q.value = libQ;
  const draw = () => {
    const s = libQ.toLowerCase(), shown = items().filter((x) => !s || JSON.stringify([x.name, x.text, x.code, x.tags]).toLowerCase().includes(s));
    list.replaceChildren(...shown.map((x) => { const b = make(x); b.classList.toggle('on', x.id === sel()); b.dataset.id = `${kind}-${x.id}`; b.setAttribute('role', 'option'); if (more) ctx(b, () => more(x)); b.onclick = () => { pane.pick(x.id); sound.play('pick'); $$('.lib-it', list).forEach((n) => n.classList.toggle('on', n === b)); detail(); }; return b; }));
    if (!shown.length) list.append(el(`<p class="dim lib-none">${libQ ? 'Nothing matches.' : 'Nothing here yet.'}</p>`));
  };
  const detail = () => { const x = items().find((y) => y.id === sel()); right.replaceChildren(); if (!x) { right.append(el(`<p class="empty"><b>Nothing chosen</b>Choose one on the left, or make a new one.</p>`)); return; } const n = pane.make(x, draw); right.append(n); stagger(n); };
  q.oninput = () => { libQ = q.value; draw(); };
  if (!items().some((x) => x.id === sel())) pane.pick(items()[0]?.id || '');
  left.append(find0, ...(filters ? [filters] : []), list); draw(); detail(); body.append(left, right);
}
function promptsView(body) {
  const l = M.prompts();
  split(body, { items: () => l, sel: () => selP, kind: 'p', say: 'Prompts', row: (p) => el(`<button class="lib-it"><b class="cut">${esc(p.name)}</b><small class="cut">${esc(p.text.split('\n')[0])}</small><i class="tag t-${esc(p.tool)}">${esc((M.TOOLS.find((t) => t[0] === p.tool) || M.TOOLS[2])[1])}</i></button>`), more: promptMenu, pane: { pick: (id) => (selP = id), make: promptPane } });
}
function promptMenu(p) {
  const l = W().prompts, i = l.indexOf(p); if (!p) return [];
  return [{ icon: 'up', label: 'Move up', off: !i, run: () => mv(l, i, -1) }, { icon: 'down', label: 'Move down', off: i === l.length - 1, run: () => mv(l, i, 1) }, { icon: 'copy', label: 'Duplicate', run: () => { const x = { ...structuredClone(p), id: M.id(), name: p.name + ' (copy)', used: 0 }; l.splice(i + 1, 0, x); selP = x.id; sound.play('pick'); commit(); } }, '-', { icon: 'trash', label: 'Delete', danger: true, run: () => drop(l, p, 'Prompt deleted') }];
}
function newPrompt() { const p = { id: M.id(), name: 'New prompt', tool: 'claude', text: 'Write the prompt here. Words in braces, like {game} or {task}, are asked for each time you use it.', preset: '', used: 0, at: Date.now() }; M.prompts().unshift(p); selP = p.id; libQ = ''; sound.play('pick'); commit(); const n = $('.lib-name', root); n?.focus(); n?.select(); }
const LONG = new Set(['code', 'error', 'changes', 'problem', 'prices', 'sources', 'sinks']);
function promptPane(p, redrawList) {
  const w = W(), v = w.promptVars, box = el('<div class="lib-in"></div>'), firstGame = w.games[0]?.name || w.projects[0]?.name || '', tk = find('tasks', w.timer?.task);
  const auto = { game: firstGame, task: tk?.title || '', client: nameOf('clients', tk?.client) || w.clients[0]?.name || '', today: fmt.day(Date.now()) };
  const vals = () => { const o = {}; for (const k of M.varsOf(p.text)) o[k] = v[k] ?? auto[k] ?? ''; return o; };
  const name = el(`<input class="lib-name" aria-label="Name of the prompt" spellcheck="false" maxlength="80">`); name.value = p.name; name.oninput = () => { p.name = name.value || 'Prompt'; keep(); redrawList(); };
  const meta = el('<div class="lib-meta"></div>'), acts = el('<div class="lib-acts"></div>'), ta = el('<div class="field tall lib-text"><textarea rows="10" spellcheck="false" aria-label="The prompt"></textarea></div>'), t = $('textarea', ta), vars = el('<div class="lib-vars"></div>'), pre = el('<pre class="lib-pre sel"></pre>'), left0 = el('<p class="note"></p>');
  meta.append(choice(p.tool || 'any', M.TOOLS.map(([id, n]) => [id, n === 'Either' ? 'Either one' : n]), (x) => { p.tool = x; keep(); redrawList(); drawActs(); }, 'For which assistant'), picker(p.preset || '', [['', 'No preset'], ...w.presets.map((x) => [x.id, x.name])], (x) => { p.preset = x; keep(); drawActs(); }, 'Preset'));
  const use = (url) => { const text = M.fill(p.text, vals()); send('copyText', { text }); p.used = (p.used || 0) + 1; p.last = Date.now(); keep(); sound.play('confirm'); if (url) { send('openUrl', { url }); toast('Copied. Paste it into the chat that opens.', 'good'); } else toast('The prompt is copied', 'good'); };
  const drawActs = () => acts.replaceChildren(button('Copy', () => use(), { main: true, ic: 'copy' }), ...(p.tool !== 'chatgpt' ? [button('Copy and open Claude', () => use('https://claude.ai/new'), { quiet: true, ic: 'out' })] : []), ...(p.tool !== 'claude' ? [button('Copy and open ChatGPT', () => use('https://chatgpt.com/'), { quiet: true, ic: 'out' })] : []), ...(p.preset && find('presets', p.preset) ? [button('Open its preset', () => app.go('work', 'agents', { preset: p.preset }), { quiet: true, ic: 'wand' })] : []), iconButton('dots', 'More', (b) => menu(b, promptMenu(p), { side: 'left' })));
  const preview = () => { const text = M.fill(p.text, vals()), open = M.varsOf(text).length; pre.textContent = text; left0.textContent = open ? `${fmt.plural(open, 'word')} in braces still to fill in.` : p.used ? `Used ${fmt.plural(p.used, 'time')}, last ${fmt.ago(p.last)}.` : 'Ready to copy.'; };
  let names = '';
  const drawVars = () => {
    const l = M.varsOf(p.text); if (l.join() === names) return preview(); names = l.join();
    const sugg = { game: [...w.games.map((g) => g.name), ...w.projects.map((x) => x.name)], client: w.clients.map((c) => c.name), task: w.tasks.filter((x) => x.status !== 'done').map((x) => x.title) };
    vars.replaceChildren(...(l.length ? [el('<h3 class="sec"><span>Fill in</span></h3>')] : []), ...l.map((k) => {
      const long = LONG.has(k.toLowerCase()), n = el(`<label class="kn ${long ? 'wide' : ''}"><span>${esc(k)}</span><span class="field ${long ? 'tall' : ''}">${long ? '<textarea rows="3" spellcheck="false"></textarea>' : `<input spellcheck="false" ${sugg[k] ? `list="pv-${esc(k)}"` : ''}>${sugg[k] ? `<datalist id="pv-${esc(k)}">${sugg[k].map((x) => `<option>${esc(x)}</option>`).join('')}</datalist>` : ''}`}</span></label>`), i = $('input, textarea', n);
      i.value = v[k] ?? auto[k] ?? ''; i.oninput = () => { v[k] = i.value; keep(); preview(); }; return n;
    }));
    preview();
  };
  t.value = p.text; t.oninput = () => { p.text = t.value; keep(); drawVars(); redrawList(); };
  box.append(name, meta, acts, ta, vars, el('<h3 class="sec"><span>What gets copied</span></h3>'), left0, pre); drawActs(); drawVars(); return box;
}
function snipsView(body) {
  const l = M.snippets(), tags = [...new Set(l.flatMap((s) => s.tags || []))].sort(), items = () => l.filter((s) => !snipTag || (s.tags || []).includes(snipTag));
  const filters = tags.length ? el('<div class="kchips lib-tags"></div>') : null;
  if (filters) for (const t of ['', ...tags]) { const b = el(`<button class="chip ${snipTag === t ? 'on' : ''}" data-id="tag-${esc(t)}">${esc(t || 'All')}</button>`); b.onclick = () => { snipTag = t; sound.play('toggle'); redo(); }; filters.append(b); }
  split(body, { items, sel: () => selS, kind: 's', say: 'Snippets', filters, more: snipMenu, row: (s) => el(`<button class="lib-it"><b class="cut">${esc(s.name)}</b><small class="cut mono">${esc((s.code || '').split('\n').find((x) => x.trim() && !x.trim().startsWith('--')) || '')}</small><span class="tags">${(s.tags || []).slice(0, 2).map((t) => `<i class="tag">${esc(t)}</i>`).join('')}</span></button>`), pane: { pick: (id) => { if (selS !== id) editing = ''; selS = id; }, make: snipPane } });
}
function snipMenu(s) { const l = W().snippets, i = l.indexOf(s); if (!s) return []; return [{ icon: 'copy', label: 'Copy the code', run: () => copy(s.code, 'The code is copied') }, { icon: 'edit', label: 'Edit', run: () => { selS = s.id; editing = s.id; redo(); } }, { icon: 'up', label: 'Move up', off: !i, run: () => mv(l, i, -1) }, { icon: 'down', label: 'Move down', off: i === l.length - 1, run: () => mv(l, i, 1) }, { icon: 'layers', label: 'Duplicate', run: () => { const x = { ...structuredClone(s), id: M.id(), name: s.name + ' (copy)', used: 0 }; l.splice(i + 1, 0, x); selS = x.id; commit(); } }, '-', { icon: 'trash', label: 'Delete', danger: true, run: () => drop(l, s, 'Snippet deleted') }]; }
function newSnip() { const s = { id: M.id(), name: 'New snippet', tags: [], lang: 'luau', code: '-- Paste or write Luau here\n', used: 0, at: Date.now() }; M.snippets().unshift(s); selS = s.id; editing = s.id; libQ = ''; snipTag = ''; sound.play('pick'); commit(); $('.lib-code textarea', root)?.focus(); }
const codeHtml = (text, lang = 'luau') => { let st = 0; return String(text || '').split('\n').map((ln, i) => { const r = tokens(ln, lang, st); st = r.state; return `<span class="cl"><i>${i + 1}</i>${r.parts.map(([t, k]) => (k ? `<span class="t-${k}">${esc(t)}</span>` : esc(t))).join('')}</span>`; }).join('\n'); };
function snipPane(s, redrawList) {
  const box = el('<div class="lib-in"></div>'), name = el('<input class="lib-name" aria-label="Name of the snippet" spellcheck="false" maxlength="80">'), tags = el('<label class="field lib-tagin"><span class="faint">Tags</span><input spellcheck="false" placeholder="data, ui, money" aria-label="Tags, with commas"></label>'), ti = $('input', tags), acts = el('<div class="lib-acts"></div>'), code = el('<div class="lib-code"></div>');
  name.value = s.name; name.oninput = () => { s.name = name.value || 'Snippet'; keep(); redrawList(); };
  ti.value = (s.tags || []).join(', '); ti.onchange = () => { s.tags = ti.value.split(',').map((x) => x.trim()).filter(Boolean); keep(); redrawList(); };
  const show = () => {
    const on = editing === s.id;
    acts.replaceChildren(button('Copy', () => { s.used = (s.used || 0) + 1; keep(); copy(s.code, 'The code is copied'); }, { main: true, ic: 'copy' }), button(on ? 'Done editing' : 'Edit', () => { editing = on ? '' : s.id; sound.play('toggle'); show(); if (!on) $('textarea', code)?.focus(); }, { quiet: true, ic: on ? 'check' : 'edit' }), iconButton('dots', 'More', (b) => menu(b, snipMenu(s), { side: 'left' })));
    if (on) { code.innerHTML = '<div class="field tall"><textarea spellcheck="false" wrap="off" aria-label="The code"></textarea></div>'; const t = $('textarea', code); t.value = s.code; t.rows = Math.min(28, Math.max(8, s.code.split('\n').length + 1)); t.onkeydown = (e) => { if (e.key === 'Tab') { e.preventDefault(); t.setRangeText('\t', t.selectionStart, t.selectionEnd, 'end'); t.oninput(); } }; t.oninput = () => { s.code = t.value; keep(); }; }
    else code.innerHTML = `<pre class="snip sel">${codeHtml(s.code, s.lang)}</pre>`;
  };
  show(); box.append(name, tags, acts, code); return box;
}

// ======================================================================= Board: game ideas, bugs, release checklists
const boardTab = () => store.own.work.boardTab || 'ideas';
let bugWhere = '', shipSel = '';
function board(body) {
  const tab = boardTab();
  f.right.append(choice(tab, [['ideas', 'Ideas'], ['bugs', 'Bugs'], ['ship', 'Releases']], (v) => { store.own.work.boardTab = v; save(); f.show('board'); }, 'Board'));
  ({ ideas: ideasView, bugs: bugsView, ship: shipView }[tab] || ideasView)(body);
}
const tagLine = (tags = [], place = '') => [M.placeName(place), ...(tags || []).map((t) => '#' + t)].filter(Boolean).join('  ');
function ideasView(body) {
  const l = M.ideas(), s = el('<div class="scroll wk-one"></div>'), q = el(`<label class="field quick" data-q="idea">${icon('bulb')}<input placeholder="A game idea, a feature, anything.   #tag  #project  !" aria-label="New idea" spellcheck="false" maxlength="200"></label>`), i = $('input', q);
  i.onkeydown = (e) => { if (e.key !== 'Enter' || !i.value.trim()) return; e.preventDefault(); const t = M.quickLine(i.value, { places: M.places() }); if (!t.title) return; l.unshift({ id: M.id(), title: t.title, note: '', tags: t.tags, place: t.place, prio: t.prio, stage: 'idea', at: Date.now() }); i.value = ''; sound.play('pick'); M.saveWork(); };
  const g = el('<div class="board ideas"></div>');
  for (const [st, nm] of M.STAGES) {
    const mine = l.filter((x) => (x.stage || 'idea') === st).sort((a, b) => (b.prio || 0) - (a.prio || 0) || (st === 'done' ? (b.doneAt || 0) - (a.doneAt || 0) : 0)), c = el(`<section><h3 class="sec"><span>${nm}</span><i class="faint num">${mine.length || ''}</i></h3><div class="drop"></div></section>`), d = $('.drop', c);
    for (const x of mine.slice(0, st === 'done' ? 20 : 200)) { const n = el(`<button class="slip idea" draggable="true" data-id="i-${x.id}"><b>${x.prio ? `<i class="pr">${'!'.repeat(Math.min(3, x.prio))}</i> ` : ''}${esc(x.title)}</b>${x.note ? `<span class="sub clamp2">${esc(x.note)}</span>` : ''}${tagLine(x.tags, x.place) ? `<span class="sub faint">${esc(tagLine(x.tags, x.place))}</span>` : ''}</button>`); n.onclick = () => editIdea(x); n.ondragstart = (e) => e.dataTransfer.setData('text/plain', x.id); ctx(n, () => ideaMenu(x)); d.append(n); }
    if (st === 'idea' && !l.length) d.append(el('<p class="dim">Type an idea above and press Enter. Move it along as it grows: worth trying, building, shipped.</p>'));
    c.ondragover = (e) => { e.preventDefault(); c.classList.add('over'); }; c.ondragleave = () => c.classList.remove('over');
    c.ondrop = (e) => { e.preventDefault(); c.classList.remove('over'); const x = l.find((y) => y.id === e.dataTransfer.getData('text/plain')); if (x && x.stage !== st) stage(x, st); };
    g.append(c);
  }
  s.append(q, stagger(g)); body.append(s);
}
function stage(x, st) { x.stage = st; if (st === 'done') { x.doneAt = Date.now(); sound.play('star'); toast(`Shipped: ${x.title}`, 'good'); } else sound.play('pick'); commit(); }
function ideaMenu(x) {
  return [{ head: 'Move to' }, ...M.STAGES.map(([v, n]) => ({ label: n, on: (x.stage || 'idea') === v, run: () => stage(x, v) })), '-',
    { icon: 'check', label: 'Make it a task', run: () => { M.addTask({ title: x.title, notes: x.note || '', project: x.place?.startsWith('p:') ? x.place.slice(2) : '' }); toast('Added to your tasks', 'good'); } },
    { icon: 'chat', label: 'Ask Claude to shape it', run: () => { copy(`Help me turn this Roblox game idea into something I can build.\n\nIdea: ${x.title}${x.note ? `\n${x.note}` : ''}\n\nGive me: the core loop in one sentence, what a player does in the first minute, what keeps them coming back, how it earns without being pay-to-win, and the smallest version I can test this week.`, 'Copied. Paste it into Claude.'); send('openUrl', { url: 'https://claude.ai/new' }); } },
    { icon: 'edit', label: 'Edit', run: () => editIdea(x) }, '-', { icon: 'trash', label: 'Delete', danger: true, run: () => drop(M.ideas(), x, 'Idea deleted') }];
}
async function editIdea(x) {
  const v = await question({ title: x.title, two: true, also: { label: 'Delete', danger: true }, fields: [{ key: 'title', label: 'Idea', value: x.title, need: true, full: true }, { key: 'note', label: 'More about it', type: 'area', value: x.note }, { key: 'stage', label: 'Where it is', type: 'select', options: M.STAGES, value: x.stage || 'idea' }, { key: 'place', label: 'For', type: 'select', options: [['', 'Nothing yet'], ...M.places().map((p) => [p.id, p.name])], value: x.place }, { key: 'tags', label: 'Tags', value: (x.tags || []).join(', '), hint: 'simulator, pvp' }, { key: 'prio', label: 'How much you like it', type: 'select', options: [[0, 'Normal'], [1, 'A lot'], [2, 'Very much'], [3, 'Do it next']], value: x.prio || 0 }] });
  if (!v) return; if (v.also) return drop(M.ideas(), x, 'Idea deleted'); const was = x.stage; Object.assign(x, { title: v.title, note: v.note, place: v.place, prio: +v.prio, tags: v.tags.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean) }); if (v.stage !== was) stage(x, v.stage); else commit();
}
function bugsView(body) {
  const l = M.bugs(), pl = M.places(), s = el('<div class="scroll wk-one"></div>'), mine = l.filter((b) => !bugWhere || b.place === bugWhere), wk = Date.now() - 7 * 864e5;
  if (pl.length) { const p = el('<div class="filters"></div>'); for (const x of [{ id: '', name: 'Everything' }, ...pl]) { const b = el(`<button class="view ${bugWhere === x.id ? 'on' : ''}" data-id="bw-${esc(x.id)}">${x.color ? `<i class="pd" style="background:${esc(x.color)}"></i>` : ''}${esc(x.name)}</button>`); b.onclick = () => { bugWhere = x.id; sound.play('toggle'); redo(); }; p.append(b); } s.append(p); }
  const q = el(`<label class="field quick" data-q="bug">${icon('alert')}<input placeholder="What broke?   #project or #game   ! bad   !! breaks the game" aria-label="New bug" spellcheck="false" maxlength="240"></label>`), i = $('input', q);
  i.onkeydown = (e) => { if (e.key !== 'Enter' || !i.value.trim()) return; e.preventDefault(); const t = M.quickLine(i.value, { places: pl }); if (!t.title) return; l.unshift({ id: M.id(), title: t.title, place: t.place || bugWhere, sev: t.prio ? Math.min(3, t.prio + 1) : 1, status: 'open', steps: '', where: '', version: '', tags: t.tags, at: Date.now() }); i.value = ''; sound.play('pick'); M.saveWork(); };
  const open = mine.filter((b) => b.status === 'open'), fixing = mine.filter((b) => b.status === 'fixing'), fixed = mine.filter((b) => b.status === 'fixed').sort((a, b) => (b.fixedAt || 0) - (a.fixedAt || 0)), wont = mine.filter((b) => b.status === 'wont');
  s.append(el(`<p class="sum big"><b>${open.length}</b> open${open.filter((b) => b.sev >= 3).length ? `, <b class="bad">${open.filter((b) => b.sev >= 3).length}</b> breaking the game` : ''}, <b>${fixing.length}</b> being fixed, <b>${fixed.filter((b) => b.fixedAt > wk).length}</b> fixed this week.</p>`), q);
  const bySev = (a, b) => (b.sev || 0) - (a.sev || 0) || b.at - a.at;
  for (const [nm, g] of [['Open', open.sort(bySev)], ['Fixing', fixing.sort(bySev)], ['Fixed', fixed.slice(0, 15)], ['Won\'t fix', wont.slice(0, 8)]]) if (g.length) s.append(head(nm, el(`<i class="faint num">${g.length}</i>`)), stagger(wrap(g.map(bugRow))));
  if (!mine.length) s.append(el('<p class="empty"><b>No bugs written down</b>Type what broke above and press Enter. Say where with #project or #game, and how bad with ! or !!.</p>'));
  body.append(s);
}
const SEVW = Object.fromEntries(M.SEV);
function bugRow(b) {
  const done = b.status === 'fixed' || b.status === 'wont', r = el(`<div class="row task hot bug ${done ? 'done' : ''}"><span class="lead"><button class="tick" role="checkbox" aria-checked="${b.status === 'fixed'}" aria-label="Fixed">${icon('check')}</button><button class="grow ttl" data-id="b-${b.id}"><b>${esc(b.title)}</b><span class="sub cut">${esc([M.placeName(b.place), b.where, b.version && 'in ' + b.version, fmt.ago(b.at)].filter(Boolean).join(', '))}</span></button></span><span class="ctl"><span class="sv sv${b.sev || 0}">${esc(SEVW[b.sev || 0] || '')}</span></span></div>`);
  const next = { open: 'fixing', fixing: 'fixed', fixed: 'open', wont: 'open' }[b.status] || 'open', st = el(`<button class="btn quiet st" title="Next: ${esc(M.BUG.find((x) => x[0] === next)[1])}">${esc(M.BUG.find((x) => x[0] === b.status)?.[1] || 'Open')}${icon('next')}</button>`);
  st.onclick = () => bugStatus(b, next); $('.ctl', r).append(st);
  $('.tick', r).onclick = () => bugStatus(b, b.status === 'fixed' ? 'open' : 'fixed'); $('.ttl', r).onclick = () => editBug(b); ctx(r, () => bugMenu(b)); $('.ttl', r).oncontextmenu = r.oncontextmenu; return r;
}
function bugStatus(b, st) { b.status = st; b.fixedAt = st === 'fixed' ? Date.now() : 0; sound.play(st === 'fixed' ? 'star' : st === 'open' ? 'back' : 'pick'); commit(); }
const bugText = (b) => `Bug in my Roblox game${M.placeName(b.place) ? ` ${M.placeName(b.place)}` : ''}: ${b.title}\nHow bad: ${SEVW[b.sev || 0]}${b.steps ? `\nHow to make it happen:\n${b.steps}` : ''}${b.where ? `\nWhere in the code: ${b.where}` : ''}${b.version ? `\nSeen in: ${b.version}` : ''}\n\nFind the cause before changing anything. Explain it in two sentences, then give the smallest fix and how to check it in Studio.`;
function bugMenu(b) {
  return [{ head: 'Where it stands' }, ...M.BUG.map(([v, n]) => ({ label: n, on: b.status === v, run: () => bugStatus(b, v) })), '-', { icon: 'chat', label: 'Copy for Claude', run: () => copy(bugText(b), 'Copied. Paste it into Claude or Claude Code.') }, { icon: 'check', label: 'Make it a task', run: () => { M.addTask({ title: 'Fix: ' + b.title, notes: b.steps || '', prio: b.sev >= 3 ? 2 : b.sev >= 2 ? 1 : 0, project: b.place?.startsWith('p:') ? b.place.slice(2) : '' }); toast('Added to your tasks', 'good'); } }, { icon: 'edit', label: 'Edit', run: () => editBug(b) }, '-', { icon: 'trash', label: 'Delete', danger: true, run: () => drop(M.bugs(), b, 'Bug deleted') }];
}
async function editBug(b) {
  const v = await question({ title: b.title, two: true, also: { label: 'Delete', danger: true }, fields: [{ key: 'title', label: 'What broke', value: b.title, need: true, full: true }, { key: 'place', label: 'In', type: 'select', options: [['', 'Not said'], ...M.places().map((p) => [p.id, p.name])], value: b.place }, { key: 'sev', label: 'How bad', type: 'select', options: M.SEV, value: b.sev || 0 }, { key: 'status', label: 'Where it stands', type: 'select', options: M.BUG, value: b.status }, { key: 'version', label: 'Seen in', value: b.version, hint: 'v1.4, the live game…' }, { key: 'where', label: 'Where in the code', value: b.where, hint: 'ServerScriptService.Shop', full: true }, { key: 'steps', label: 'How to make it happen', type: 'area', value: b.steps }] });
  if (!v) return; if (v.also) return drop(M.bugs(), b, 'Bug deleted'); const was = b.status; Object.assign(b, { ...v, sev: +v.sev }); if (v.status !== was) bugStatus(b, v.status); else commit();
}
function shipView(body) {
  const l = M.checklists(), left = el('<div class="scroll ship-l"></div>'), right = el('<div class="scroll ship-r"></div>');
  f.right.append(button('New checklist', newCheck, { ic: 'plus' }));
  if (!l.some((c) => c.id === shipSel)) shipSel = (l.find((c) => !c.shipped) || l[0])?.id || '';
  if (!l.length) { body.append(el('<div class="scroll wk-one"><p class="empty"><b>Nothing to ship yet</b>A checklist for each release: an update, a first launch, a money check. Start from one of those, tick as you go, and keep your own as templates.</p></div>')); $('.empty', body).append(button('New checklist', newCheck, { main: true, ic: 'plus' })); return; }
  for (const c of l) { const d = c.items.filter((x) => x.done).length, n = c.items.length, b = el(`<button class="lib-it ship-it ${c.id === shipSel ? 'on' : ''}" data-id="c-${c.id}"><b class="cut">${esc(c.name)}</b><small class="cut">${esc([M.placeName(c.place), c.shipped ? `shipped ${fmt.ago(c.shipped)}` : `${d} of ${n}`].filter(Boolean).join(', '))}</small><span class="bar-fill" style="--v:${n ? d / n : 0}"><i></i></span></button>`); b.onclick = () => { shipSel = c.id; sound.play('pick'); redo(); }; ctx(b, () => checkMenu(c)); left.append(b); }
  const c = l.find((x) => x.id === shipSel); if (c) right.append(stagger(checkPane(c))); body.append(stagger(left), right);
}
function checkPane(c) {
  const d = c.items.filter((x) => x.done).length, n = c.items.length, box = el(`<div class="lib-in"><div class="ship-h"><h2>${esc(c.name)}</h2><p class="dim">${esc([M.placeName(c.place), c.shipped ? `Shipped ${fmt.day(c.shipped)}` : `Started ${fmt.ago(c.at)}`].filter(Boolean).join(' · '))}</p><div class="ship-prog"><b class="num">${d} of ${n}</b><div class="bar-fill" style="--v:${n ? d / n : 0}"><i></i></div></div></div><div class="lib-acts"></div></div>`);
  $('.lib-acts', box).append(c.shipped ? button('Not shipped yet', () => { c.shipped = 0; sound.play('back'); commit(); }, { quiet: true, ic: 'back' }) : button('Mark as shipped', async () => { if (d < n && !(await confirm(`${n - d} ${n - d === 1 ? 'step is' : 'steps are'} not ticked`, 'Mark it as shipped anyway?', 'Shipped', false))) return; c.shipped = Date.now(); sound.play('star'); toast(`${c.name} shipped`, 'good'); commit(); }, { main: true, ic: 'flag' }), button('Copy as text', () => copy([c.name, ...c.items.map((x) => `${x.done ? '[x]' : '[ ]'} ${x.text}`)].join('\n'), 'The checklist is copied'), { quiet: true, ic: 'copy' }), iconButton('dots', 'More', (b) => menu(b, checkMenu(c), { side: 'left' })));
  const groups = [...new Set(c.items.map((x) => x.group || ''))];
  for (const g of groups) {
    if (g) box.append(head(g, el(`<i class="faint num">${c.items.filter((x) => (x.group || '') === g && x.done).length}/${c.items.filter((x) => (x.group || '') === g).length}</i>`)));
    const l = wrap(c.items.filter((x) => (x.group || '') === g).map((x) => { const r = el(`<button class="row slim chk ${x.done ? 'done' : ''}" role="checkbox" aria-checked="${!!x.done}" data-id="ci-${x.id}"><span class="lead"><span class="tick">${icon('check')}</span><span class="grow">${esc(x.text)}</span></span></button>`); r.onclick = () => { x.done = !x.done; const all = c.items.every((y) => y.done); sound.play(x.done ? (all ? 'star' : 'pick') : 'back'); if (x.done && all && !c.shipped) toast('Everything is ticked. Ready to ship.', 'good'); commit(); }; ctx(r, () => [{ icon: 'edit', label: 'Rename', run: async () => { const v = await question({ title: 'Step', fields: [{ key: 't', label: 'Step', value: x.text, need: true }, { key: 'g', label: 'Group', value: x.group || '', list: groups.filter(Boolean) }] }); if (v) { x.text = v.t; x.group = v.g; commit(); } } }, { icon: 'trash', label: 'Remove', danger: true, run: () => drop(c.items, x, 'Step removed') }]); return r; }));
    box.append(l);
  }
  const q = el(`<label class="field quick" data-q="step">${icon('plus')}<input placeholder="Add a step   #group" aria-label="New step" spellcheck="false" maxlength="200"></label>`), i = $('input', q);
  i.onkeydown = (e) => { if (e.key !== 'Enter' || !i.value.trim()) return; e.preventDefault(); const t = M.quickLine(i.value); if (!t.title) return; c.items.push({ id: M.id(), text: t.title, group: t.tags[0] || groups.at(-1) || '', done: false }); i.value = ''; sound.play('pick'); M.saveWork(); };
  box.append(q); return box;
}
function checkMenu(c) {
  const l = M.checklists();
  return [{ icon: 'edit', label: 'Rename', run: async () => { const v = await question({ title: 'Rename', fields: [{ key: 'n', label: 'Name', value: c.name, need: true }, { key: 'p', label: 'For', type: 'select', options: [['', 'Nothing in particular'], ...M.places().map((p) => [p.id, p.name])], value: c.place }] }); if (v) { c.name = v.n; c.place = v.p; commit(); } } },
    { icon: 'layers', label: 'Keep as a template', run: async () => { const v = await question({ title: 'Keep as a template', text: 'New checklists can start from it.', fields: [{ key: 'n', label: 'Name', value: c.name, need: true }] }); if (!v) return; (W().checkTemplates ||= []).push({ id: M.id(), name: v.n, items: c.items.map(({ group, text }) => ({ group, text })) }); keep(); toast('Kept as a template', 'good'); } },
    { icon: 'reload', label: 'Untick everything', run: () => { c.items.forEach((x) => (x.done = false)); c.shipped = 0; sound.play('back'); commit(); } },
    ...((W().checkTemplates || []).length ? [{ icon: 'x', label: 'Forget a template…', run: () => menu($('.ship-r .lib-acts', root) || { x: innerWidth / 2, y: innerHeight / 3 }, W().checkTemplates.map((t) => ({ label: t.name, run: () => { W().checkTemplates = W().checkTemplates.filter((y) => y !== t); keep(); toast(`${t.name} is no longer a template`); } }))) }] : []),
    '-', { icon: 'trash', label: 'Delete', danger: true, run: () => drop(l, c, 'Checklist deleted') }];
}
async function newCheck() {
  const pl = M.places(), v = await question({ title: 'New checklist', two: true, ok: 'Make it', fields: [{ key: 'p', label: 'For', type: 'select', options: [['', 'Nothing in particular'], ...pl.map((p) => [p.id, p.name])], value: pl.find((p) => p.id.startsWith('g:'))?.id || '' }, { key: 't', label: 'Start from', type: 'select', options: [...M.templates().map((t) => [t.id, t.name]), ['', 'An empty list']], value: 'update' }, { key: 'n', label: 'Name', hint: 'Winter update', full: true }] });
  if (!v) return; const t = M.templates().find((x) => x.id === v.t), name = v.n || [M.placeName(v.p), t ? t.name.replace(/^(A|An) /, '').toLowerCase() : 'checklist'].filter(Boolean).join(', ') || 'Checklist';
  const c = { id: M.id(), name: name[0].toUpperCase() + name.slice(1), place: v.p, at: Date.now(), shipped: 0, items: (t?.items || []).map((x) => ({ id: M.id(), group: x.group || '', text: x.text, done: false })) };
  M.checklists().unshift(c); shipSel = c.id; sound.play('pick'); if (f.view !== 'board' || boardTab() !== 'ship') { store.own.work.boardTab = 'ship'; save(); keep(); f.show('board'); } else commit();
}

// ======================================================================= Links: the pages you open while working
const linkIcon = (u) => { const h = M.host(u); return /roblox/.test(h) ? 'roblox' : /claude|chatgpt|openai/.test(h) ? 'chat' : /github|rojo|luau/.test(h) ? 'code' : /discord/.test(h) ? 'users' : 'globe'; };
function links(body) {
  const w = W(), l = M.links(), s = el('<div class="scroll wk-one"></div>'), grid = el('<div class="lk-grid"></div>');
  f.right.append(iconButton('dots', 'More', (b) => menu(b, [{ icon: 'reload', label: 'Put back the standard links', sub: 'Adds the ones you removed', run: () => { const have = new Set(l.map((x) => x.url)), add = M.standardLinks().filter((x) => !have.has(x.url)); if (!add.length) return toast('Every standard link is here'); l.push(...add.map((x) => ({ id: M.id(), ...x }))); sound.play('pick'); commit(); } }], { side: 'left' })), button('Add a link', () => editLink(null), { ic: 'plus' }));
  if (w.games.length) {
    const sec = el('<section class="lk-g lk-games"><h3 class="sec"><span>Your games</span></h3></section>');
    for (const g of w.games) { const r = el(`<div class="row slim lk-game"><span class="lead">${icon('roblox')}<span class="grow"><b class="cut">${esc(g.name)}</b><span class="sub">${g.universeId ? `Universe ${esc(g.universeId)}` : ''}</span></span></span><span class="ctl"></span></div>`); $('.ctl', r).append(...M.gameLinks(g).map(([n, u]) => button(n, () => site(u), { quiet: true, tip: u })), button('Studio', () => { send('openStudio', { placeId: g.placeId, universeId: g.universeId }); toast('Opening Roblox Studio'); }, { quiet: true, ic: 'roblox' })); sec.append(r); }
    grid.append(sec);
  }
  const groups = [...new Set(l.map((x) => x.group || 'Mine'))];
  for (const g of groups) {
    const sec = el(`<section class="lk-g"><h3 class="sec"><span>${esc(g)}</span></h3></section>`);
    for (const x of l.filter((y) => (y.group || 'Mine') === g)) { const b = el(`<button class="lk" data-id="l-${x.id}" title="${esc(x.url)}">${icon(linkIcon(x.url))}<span class="grow"><b class="cut">${esc(x.name)}</b><small class="cut">${esc(M.host(x.url))}</small></span>${icon('out', 'lk-go')}</button>`); b.onclick = () => { sound.play('confirm'); site(x.url); }; ctx(b, () => { const i = l.indexOf(x); return [{ icon: 'out', label: 'Open', run: () => site(x.url) }, { icon: 'copy', label: 'Copy the address', run: () => copy(x.url, 'The address is copied') }, { icon: 'edit', label: 'Edit', run: () => editLink(x) }, { icon: 'up', label: 'Move up', off: !i, run: () => mv(l, i, -1) }, { icon: 'down', label: 'Move down', off: i === l.length - 1, run: () => mv(l, i, 1) }, '-', { icon: 'trash', label: 'Remove', danger: true, run: () => drop(l, x, 'Link removed') }]; }); sec.append(b); }
    grid.append(sec);
  }
  if (!l.length && !w.games.length) s.append(el('<p class="empty"><b>No links</b>Add the pages you open every day, or put the standard ones back from the menu.</p>'));
  s.append(stagger(grid)); body.append(s);
}
async function editLink(x) {
  const l = M.links(), v = await question({ title: x ? x.name : 'Add a link', two: true, also: x ? { label: 'Remove', danger: true } : null, fields: [{ key: 'url', label: 'Address', value: x?.url, need: true, hint: 'https://', full: true }, { key: 'name', label: 'Name', value: x?.name }, { key: 'group', label: 'Group', value: x?.group || 'Mine', list: [...new Set(l.map((y) => y.group).filter(Boolean))] }] });
  if (!v) return; if (v.also) return drop(l, x, 'Link removed'); const url = /^[a-z][\w+.-]*:/i.test(v.url) ? v.url : 'https://' + v.url, y = { url, name: v.name || M.host(url), group: v.group || 'Mine' };
  if (x) Object.assign(x, y); else l.push({ id: M.id(), ...y }); sound.play('pick'); commit();
}

async function addGame() { const v = await question({ title: 'Add one of your games', fields: [{ key: 'q', label: 'Link, number or name', need: true }], ok: 'Find it' }); if (!v) return; const m = await ask('robloxResolvePlace', { input: v.q }, { reply: 'robloxPlaceResolved' }).catch((e) => ({ error: e.message })); if (!m.place) return toast(m.error || 'Roblox did not answer.', 'bad'); const d = await ask('gameDetails', { kind: 'roblox', placeId: m.place.placeId }).catch(() => ({})), u = m.place.universeId || d.details?.universeId; if (!u) return toast('Roblox has no game with that number.', 'bad'); if (!W().games.some((g) => +g.universeId === +u)) W().games.push({ id: M.id(), name: m.place.name, placeId: m.place.placeId, universeId: u }); stats = null; M.saveWork(); }
export { $$ };
