// Agents: who does the work, and with which tools. A preset is an assistant, a model, how hard it thinks, a folder, tools
// and your standing instructions. An MCP server is a set of tools you can run yourself, from a form built from each
// tool's own description. Servers come from Claude, Claude Code, VS Code and Cursor, or are added here by hand.
import { setup, missing, connectClaude } from '../wizard.js';
import { send, on } from '../host.js';
import * as M from '../work-model.js';
import { $, $$, el, esc, fmt, icon, menu, question, confirm, toast, button, iconButton, picker, debounce, choice, toggle } from '../ui.js';
import { tokens } from '../highlight.js';
import { sound } from '../sound.js';

if (!document.querySelector('link[data-agents-css]')) document.head.append(el(`<link rel="stylesheet" data-agents-css href="${new URL('../../css/agents.css', import.meta.url).href}">`));

export const AGENTS = [['claude-code', 'Claude Code', 'In a terminal, in your folder'], ['codex', 'Codex', 'OpenAI\u2019s agent, in a terminal, in your folder'], ['claude-app', 'Claude app', 'Your brief is copied, ready to paste'], ['vscode', 'VS Code', 'Opens the folder, with the brief copied'], ['studio', 'Roblox Studio', 'Opens Studio, with the brief copied'], ['command', 'Another program', 'Any command you type']];
export const MODELS = [['', 'Its own choice'], ['claude-opus-5-6', 'Opus 5.6'], ['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-haiku-5-5', 'Haiku 5.5'], ['claude-fable-5-2', 'Fable 5.2']];
export const EFFORT = [['', 'Its own choice'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Very high'], ['max', 'Max']];
const label = (l, v) => (l.find((x) => x[0] === v) || [v, v])[1];
const STATE = { on: 'Running', starting: 'Starting…', off: 'Off' };
const HISTORY = 60;

let box = null, servers = [], listed = false, live = {}, sel = { kind: 'preset', id: '' }, task = '', tool = '', tab = 'tools', asJson = false, logText = null, seq = 0;
const trust = new Set(), drafts = {}, results = {}, busy = new Set(), waiting = {};

// A question whose answer must carry our own token: the shell also sends mcp messages by itself.
function query(type, data, reply = type, wait = 20000) {
  return new Promise((done, fail) => {
    const token = 'ag' + ++seq, off = on(reply, (m) => { if (m.token !== token) return; stop(); done(m); });
    const timer = wait ? setTimeout(() => { stop(); fail(new Error('skyvaint utility did not answer')); }, wait) : 0, stop = () => { off(); clearTimeout(timer); };
    send(type, { ...data, token });
  });
}
const M_servers = async () => (await query('mcp', { op: 'list', mine: mine() }, 'mcp').catch(() => ({}))).servers || servers;
const mine = () => (M.W().mcpServers ||= []);
const history = () => (M.W().mcpHistory ||= []);
const srv = (name) => servers.find((x) => x.name === name);
const stateOf = (name) => live[name]?.state || srv(name)?.state || 'off';
const errorOf = (name) => live[name]?.error || srv(name)?.error || '';

const agents = {
  async open(body, f, { server, preset, task: t } = {}) {
    box = el('<div class="ag mc"><aside class="scroll ag-l"></aside><section class="scroll ag-r"></section></div>'); body.append(box);
    f.right.append(button('Connect Claude', () => connectClaude(), { quiet: true, ic: 'bolt', tip: 'Install it, sign in, give it tools' }), button('Add a server', () => editServer(null), { quiet: true, ic: 'plug' }), button('New preset', () => edit(null), { ic: 'plus' }));
    if (preset) sel = { kind: 'preset', id: preset }; if (t) task = t; if (server !== undefined) sel = { kind: 'mcp', id: server };
    if (sel.kind === 'preset' && !M.find('presets', sel.id)) sel.id = (M.W().presets[0] || {}).id || '';
    left(); right();
    await refresh(); if (!box) return;
    if (sel.kind === 'mcp' && !sel.id) sel.id = (servers.find((s) => /roblox|studio/i.test(s.name)) || servers[0] || {}).name || '';
    left(); right(); if (server !== undefined && sel.id && stateOf(sel.id) === 'off' && !errorOf(sel.id)) connect(sel.id);
  },
  close() { box = null; },
  action(a) {
    if (a === 'search') { const i = $('.mc-find input', box || document); if (i) { i.focus(); return true; } }
    return false;
  },
  hints: () => [['move', 'Choose'], ['ok', 'Open'], sel.kind === 'mcp' && !tool && tab === 'tools' && stateOf(sel.id) === 'on' ? ['search', 'Find a tool'] : null, ['back', 'Menu']],
};
export default agents;

// What the shell says by itself: a server started, stopped, failed or changed its tools.
on('mcp', (m) => {
  if (m.servers && (!m.token || String(m.token).startsWith('ag'))) { servers = m.servers; listed = true; }
  if (!m.server) return;
  const was = live[m.server]?.state; live[m.server] = { ...(live[m.server] || {}), ...m, tools: m.state === 'on' ? m.tools || [] : null };
  if (m.state !== 'on') Object.assign(live[m.server], { resources: [], prompts: [] });
  if (m.state === 'on' && !m.error) delete live[m.server].error;
  const lack = m.state === 'off' && was && was !== 'off' && missing(m.error); if (lack && box && !offered.has(lack.id)) { offered.add(lack.id); install(lack, m.server); }
  const s = srv(m.server); if (s) { s.state = m.state; s.tools = (m.tools || []).length; s.error = m.error || ''; }
  if (was !== m.state) { if (m.state === 'on') sound.play('pick'); else if (m.error && was) sound.play('error'); }
  if (m.state === 'on' && waiting[m.server]) { const w = waiting[m.server]; delete waiting[m.server]; w(); }
  if (m.state === 'off' && waiting[m.server] && m.error) delete waiting[m.server];
  if (box) { left(); if ((sel.kind === 'mcp' && sel.id === m.server) || (sel.kind === 'recipe' && M.W().recipes.find((r) => r.id === sel.id)?.server === m.server)) right(); }
});

async function refresh() {
  const m = await query('mcp', { op: 'list', mine: mine() }, 'mcp', 20000).catch(() => null);
  if (m?.servers) { servers = m.servers; listed = true; for (const s of servers) { const l = live[s.name]; if (l && l.state !== s.state) live[s.name] = { ...l, state: s.state, tools: s.state === 'on' ? l.tools : null, asked: false, error: s.error || '' }; } }
  else listed = true;
}

// ---------- the column on the left
function left() {
  const L = $('.ag-l', box), w = M.W(), top = L.scrollTop;
  const item = (kind, id, name, sub, lead, cls = '') => {
    const b = el(`<button class="row slim ${sel.kind === kind && sel.id === id ? 'now' : ''} ${cls}"><span class="lead">${lead}<span class="grow"><b class="cut">${esc(name)}</b><span class="sub cut">${esc(sub)}</span></span></span></button>`);
    b.onclick = () => { if (sel.kind === kind && sel.id === id && kind !== 'mcp') return; sel = { kind, id }; tool = ''; tab = 'tools'; logText = null; sound.play('nav'); left(); right(); }; return b;
  };
  const head = (t, ...more) => { const h = el(`<h3 class="sec"><span>${esc(t)}</span></h3>`); h.append(...more); return h; };
  const dot = (s) => `<i class="mc-dot" data-s="${errorOf(s.name) && stateOf(s.name) === 'off' ? 'bad' : stateOf(s.name)}"></i>`;
  const serverRows = servers.map((s) => {
    const st = stateOf(s.name), n = live[s.name]?.tools?.length ?? s.tools ?? 0;
    const sub = st === 'on' ? `${fmt.plural(n, 'tool')} ready` : st === 'starting' ? 'Starting…' : errorOf(s.name) ? 'Stopped with a problem' : s.problem ? 'Needs a change in its settings' : 'Off';
    const b = item('mcp', s.name, s.name, `${sub} · ${s.mine ? 'added by you' : 'from ' + s.from}`, dot(s), st === 'on' ? 'lit' : '');
    b.oncontextmenu = (e) => { e.preventDefault(); serverMenu(s, { x: e.clientX, y: e.clientY }); }; return b;
  });
  L.replaceChildren(
    head('Presets'), ...w.presets.map((p) => item('preset', p.id, p.name, [label(AGENTS, p.agent), p.model && label(MODELS, p.model), p.effort && label(EFFORT, p.effort).toLowerCase()].filter(Boolean).join(', '), icon('wand'))),
    head('MCP servers', iconButton('reload', 'Look for servers again', async (b) => { b.classList.add('mc-turn'); await refresh(); if (box) { left(); right(); toast(`${fmt.plural(servers.length, 'server')} found`); } }), iconButton('plus', 'Add a server', () => editServer(null))),
    ...(servers.length ? serverRows : [el(`<p class="dim mc-none">${listed ? 'None found. skyvaint utility looks in the settings of Claude, Claude Code, VS Code and Cursor, or add one with +.' : 'Looking…'}</p>`)]),
    ...(w.recipes.length ? [head('One click'), ...w.recipes.map((r) => { const b = item('recipe', r.id, r.name, `${r.tool} on ${r.server}`, icon('bolt')); b.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'play', label: 'Run it', run: () => runRecipe(r) }, { icon: 'edit', label: 'Rename', run: () => renameRecipe(r) }, { icon: 'trash', label: 'Delete', danger: true, run: () => deleteRecipe(r) }]); }; return b; })] : []),
    head('Calls'), item('history', 'all', 'History', history().length ? `${fmt.plural(history().length, 'call')}, the last ${fmt.ago(history()[0].at)}` : 'Every tool you run is listed here', icon('history')));
  L.scrollTop = top;
}
function right() {
  const R = $('.ag-r', box); if (!R) return; const top = R.scrollTop, same = R.dataset.at === sel.kind + sel.id + tool + tab; R.dataset.at = sel.kind + sel.id + tool + tab;
  R.replaceChildren(); R.classList.toggle('mc-in', !same);
  if (sel.kind === 'preset') preset(R); else if (sel.kind === 'mcp') server(R); else if (sel.kind === 'recipe') recipe(R); else historyView(R);
  if (same) R.scrollTop = top; else { R.scrollTop = 0; void R.offsetWidth; }
  import('../frame.js').then((x) => x.foot());
}

// ---------- a preset: what it is, the task, and exactly what will be handed over
function preset(R) {
  const p = M.find('presets', sel.id), w = M.W(); if (!p) return R.append(el('<p class="empty"><b>No presets yet</b>Make one for each kind of work: who does it, which model, how hard it should think, in which folder.</p>'));
  const open = w.tasks.filter((t) => t.status !== 'done' || t.id === task).sort(M.taskOrder), bits = [label(AGENTS, p.agent), p.model && label(MODELS, p.model), p.effort && label(EFFORT, p.effort).toLowerCase() + ' effort', p.folder, p.mcp?.length && 'with ' + p.mcp.join(', ')].filter(Boolean);
  const h = el(`<header class="ag-h"><div class="grow"><h2>${esc(p.name)}</h2><p class="dim">${esc(bits.join(', '))}</p></div></header>`); h.append(button('Edit', () => edit(p), { quiet: true, ic: 'edit' }), iconButton('dots', 'More', (b) => menu(b, [{ icon: 'copy', label: 'Duplicate', run: () => { const n = { ...p, id: M.id(), name: p.name + ' copy' }; w.presets.push(n); M.saveWork(); sel.id = n.id; left(); right(); } }, { icon: 'trash', label: 'Delete', danger: true, run: async () => { if (await confirm(`Delete ${p.name}?`, 'Tasks that use it simply stop using it.', 'Delete')) { w.presets = w.presets.filter((x) => x !== p); M.saveWork(); sel.id = (w.presets[0] || {}).id || ''; left(); right(); } } }], { side: 'left' })));
  const area = el('<div class="field tall brief"><textarea rows="16" spellcheck="true" aria-label="The brief"></textarea></div>'), t = $('textarea', area), fill = () => { t.value = compose(p, M.find('tasks', task)); }; fill();
  const pickTask = picker(task, [['', 'No task, just the instructions'], ...open.map((x) => [x.id, x.title])], (v) => { task = v; fill(); }, 'Task');
  const go = el('<div class="acts2"></div>'); go.append(button(p.agent === 'claude-code' || p.agent === 'codex' || p.agent === 'command' ? 'Start it' : p.agent === 'studio' ? 'Open Studio' : 'Copy and open', () => start(p, t.value), { main: true, ic: 'play' }), button('Only copy', () => { send('copyText', { text: t.value }); toast('Copied', 'good'); }, { quiet: true, ic: 'copy' }));
  const tools = (p.mcp || []).map((n) => { const s = srv(n); return `<span class="mc-chip" data-s="${s ? stateOf(n) : 'bad'}"><i class="mc-dot" data-s="${s ? stateOf(n) : 'bad'}"></i>${esc(n)}${s ? '' : ' <i class="faint">not on this PC</i>'}</span>`; }).join('');
  R.append(h, el('<h3 class="sec"><span>Task</span></h3>'), pickTask, el('<h3 class="sec"><span>What it will be told</span></h3>'), area, go, ...(tools ? [el(`<div class="mc-chips"><span class="faint">Its MCP servers:</span>${tools}</div>`)] : []), el('<p class="faint" style="margin-top:.8rem">This is everything that is handed over. Change it here for this once, or edit the preset for good.</p>'));
}
function compose(p, t) {
  const l = []; if (t) { l.push(`# ${t.title}`, ''); const c = M.nameOf('clients', t.client), pr = M.nameOf('projects', t.project); if (pr) l.push(`Project: ${pr}`); if (c) l.push(`For: ${c}`); if (t.why) l.push(`Why: ${t.why}`); if (t.due) l.push(`Due: ${fmt.day(t.due)}`); if (t.notes) l.push('', t.notes); const cm = t.commission && M.find('commissions', t.commission); if (cm?.notes) l.push('', `About the commission: ${cm.notes}`); l.push(''); }
  if (p.brief) l.push(t ? '## How to work' : '', p.brief); return l.join('\n').trim() + '\n';
}
async function start(p, text) {
  if (task) M.startTimer({ task }); const pr = task && M.find('projects', M.find('tasks', task)?.project), m = await query('agentStart', { agent: p.agent, model: p.model, effort: p.effort, folder: p.folder || pr?.folder || '', mcp: p.mcp || [], command: p.command || '', brief: text, name: p.name }, 'agentStarted', 20000).catch((e) => ({ ok: false, text: e.message }));
  toast(m.text || (m.ok ? 'Started' : "It didn't start"), m.ok ? 'good' : 'bad', m.get ? { label: 'Connect Claude', run: () => connectClaude() } : undefined);
}
async function edit(p) {
  const v = await question({ title: p ? p.name : 'New preset', two: true, wide: true, fields: [{ key: 'name', label: 'Name', value: p?.name, need: true, hint: 'Roblox Luau' }, { key: 'agent', label: 'Who', type: 'select', options: AGENTS.map((a) => [a[0], a[1]]), value: p?.agent || 'claude-code' }, { key: 'model', label: 'Model', value: p?.model || '', list: MODELS.slice(1).map((m) => m[0]), hint: 'claude-opus-5-5' }, { key: 'effort', label: 'How hard it thinks', type: 'select', options: EFFORT, value: p?.effort || '' }, { key: 'folder', label: 'Folder', value: p?.folder, pick: async () => (await M.pick('folder')).path }, { key: 'mcp', label: 'Tools it may use (MCP servers, with commas)', value: (p?.mcp || []).join(', '), list: servers.map((s) => s.name) }, { key: 'command', label: 'Command, for another program', value: p?.command, full: true, hint: 'my-agent --file {brief}' }, { key: 'brief', label: 'Standing instructions', type: 'area', rows: 7, value: p?.brief, hint: 'What you would tell them every time' }] });
  if (!v) return; v.mcp = v.mcp.split(',').map((x) => x.trim()).filter(Boolean); if (p) Object.assign(p, v); else { p = { id: M.id(), ...v }; M.W().presets.push(p); } M.saveWork(); sel = { kind: 'preset', id: p.id }; left(); right();
}

// ---------- an MCP server: switch it on, choose a tool, fill in the form, run it
function connect(name, restart = false) {
  live[name] = { ...(live[name] || {}), server: name, state: 'starting', error: '' }; const s = srv(name); if (s) { s.state = 'starting'; s.error = ''; }
  send('mcp', { op: restart ? 'restart' : 'open', name }); if (box) { left(); right(); }
}
function disconnect(name) { send('mcp', { op: 'close', name }); live[name] = { ...(live[name] || {}), state: 'off', tools: null, error: '' }; const s = srv(name); if (s) { s.state = 'off'; s.error = ''; } if (box) { left(); right(); } }
async function sign(name, yes) {
  if (yes) toast('Say yes in your browser. Made an account first? Then ask again.', '', { label: 'Ask me now', run: () => send('mcp', { op: 'signInAgain' }) }); const m = await query('mcp', { op: yes ? 'signIn' : 'signOut', name }, 'mcpAuth', yes ? 3630000 : 60000).catch((e) => ({ ok: false, text: e.message })); if (m.cancelled) return;
  const s = srv(name); if (s) s.signedIn = !!m.signedIn; if (m.ok) { if (live[name]) live[name].signIn = false; for (const [k, r] of Object.entries(results)) if (k.startsWith(name + '/') && r.signIn) delete results[k]; } toast(m.text, m.ok ? 'good' : 'bad'); sound.play(m.ok ? 'confirm' : 'error');
  if (yes && m.ok && stateOf(name) === 'off') connect(name); else if (box) { left(); right(); }
}
function serverMenu(s, at) {
  const st = stateOf(s.name);
  menu(at, [st === 'off' ? { icon: 'power', label: 'Switch on', run: () => connect(s.name) } : { icon: 'stop', label: 'Switch off', run: () => disconnect(s.name) }, { icon: 'reload', label: 'Start again', run: () => connect(s.name, true) }, { icon: 'list', label: 'Its log', run: () => { sel = { kind: 'mcp', id: s.name }; tab = 'about'; tool = ''; showLog(s.name); } }, ...(s.mine ? ['-', { icon: 'edit', label: 'Edit', run: () => editServer(s.name) }, { icon: 'trash', label: 'Remove', danger: true, run: () => removeServer(s.name) }] : [])]);
}
// A server that needs a program this PC does not have: the installer comes up, and the server starts after it.
const offered = new Set(), install = (g, name) => setup([g.id], { title: `${g.name} is missing`, why: `${name} runs on it. After installing, ${name} starts by itself.`, done: `Start ${name}`, then: () => connect(name, true) });
function server(R) {
  const s = srv(sel.id), l = live[sel.id] || {}, st = stateOf(sel.id), err = errorOf(sel.id);
  if (!s) return R.append(el(`<p class="empty"><b>${listed ? 'No MCP servers on this PC yet' : 'Looking for MCP servers…'}</b>They appear here when you set one up in Claude, Claude Code, VS Code or Cursor. Nothing has to be set up twice. You can also add one here.</p>`), button('Add a server', () => editServer(null), { main: true, ic: 'plug' }));
  const where = s.kind === 'stdio' ? s.command : s.url, info = [l.info?.version && 'version ' + l.info.version, l.protocol && 'protocol ' + l.protocol, s.mine ? 'added by you' : 'from ' + s.from].filter(Boolean).join(' · ');
  const h = el(`<header class="ag-h mc-h"><i class="mc-dot big" data-s="${err && st === 'off' ? 'bad' : st}"></i><div class="grow"><h2>${esc(l.info?.title || s.name)}</h2><p class="dim cut">${esc(info)}</p><p class="faint mono cut" title="${esc(where)}">${esc(where)}</p></div></header>`);
  h.append(st === 'starting' ? el('<div class="spin"></div>') : '', toggle(st !== 'off', (v) => (v ? connect(s.name) : disconnect(s.name)), 'Running'), iconButton('dots', 'More', (b) => serverMenu(s, b)));
  R.append(h);
  if (s.problem) R.append(el(`<p class="mc-note warn">${icon('alert')}<span>${esc(s.problem)} Change it where it was set up (${esc(s.from)}).</span></p>`));
  const web = s.kind !== 'stdio' && !(s.headers || []).some((x) => /^authorization$/i.test(x)), want = l.signIn || Object.entries(results).some(([k, r]) => k.startsWith(s.name + '/') && r.signIn);
  if (web && (want || s.signedIn)) { const n = el(`<div class="mc-note ${want ? 'warn' : ''}">${icon(want ? 'lock' : 'user')}<span class="grow">${want ? 'This server wants to know who you are. Your browser opens its own sign-in page.' : 'You are signed in to this server.'}</span></div>`); n.append(want ? button('Sign in', () => sign(s.name, true), { ic: 'user' }) : button('Sign out', () => sign(s.name, false), { quiet: true })); R.append(n); }
  if (err && st === 'off') { const n = el(`<div class="mc-note bad">${icon('alert')}<span class="grow sel">${esc(err)}</span></div>`), get = missing(err); if (get) n.append(button('Install ' + get.name, () => install(get, s.name), { ic: 'download' })); n.append(button('Start again', () => connect(s.name, true), { quiet: true, ic: 'reload' }), button('Its log', () => { tab = 'about'; showLog(s.name); }, { quiet: true, ic: 'list' })); R.append(n); }
  if (st !== 'on') {
    if (tab === 'about') return about(R, s, l);
    return R.append(el(`<div class="mc-wait">${st === 'starting' ? '<div class="mc-orbit"><i></i><i></i><i></i></div><p>Starting it and asking for its tools…</p><small class="faint">The first start of a server can take a minute while it gets ready.</small>' : `<p class="dim">${err ? 'It is not running.' : 'Switch it on to see its tools. It runs only while you use it, and stops when you leave skyvaint utility.'}</p>`}</div>`), ...(st === 'off' ? [button('Switch on', () => connect(s.name), { main: true, ic: 'power' }), button('About it', () => { tab = 'about'; right(); }, { quiet: true, ic: 'info' })] : []));
  }
  // Running since before this page opened: ask for its tools once.
  if (!l.tools) { if (!l.asked) { live[s.name] = { ...l, state: 'on', asked: true }; send('mcp', { op: 'open', name: s.name }); } return R.append(el('<div class="mc-wait"><div class="mc-orbit"><i></i><i></i><i></i></div><p>Asking for its tools…</p></div>')); }
  const tools = l.tools || [], res = l.resources || [], prm = l.prompts || [];
  if (tool && tools.find((x) => x.name === tool)) return toolForm(R, s.name, tools.find((x) => x.name === tool), null);
  const tabs = [['tools', `Tools ${tools.length}`], ...(res.length ? [['resources', `Resources ${res.length}`]] : []), ...(prm.length ? [['prompts', `Prompts ${prm.length}`]] : []), ['about', 'About']];
  if (!tabs.find((t) => t[0] === tab)) tab = 'tools';
  R.append(el('<div class="mc-tabs"></div>')); $('.mc-tabs', R).append(choice(tab, tabs, (v) => { tab = v; right(); }, 'What to show'));
  if (tab === 'tools') toolList(R, s.name, tools); else if (tab === 'resources') resourceList(R, s.name, res); else if (tab === 'prompts') promptList(R, s.name, prm); else about(R, s, l);
}
function toolList(R, name, tools) {
  if (!tools.length) return R.append(el('<p class="empty">It is running, but it offers no tools.</p>'));
  const q = el(`<label class="field quick mc-find">${icon('search')}<input placeholder="Search ${tools.length} tools" spellcheck="false" aria-label="Search the tools"></label>`), list = el('<div class="list mc-tools"></div>'), i = $('input', q);
  i.value = drafts['find:' + name] || '';
  const draw = () => {
    const k = i.value.toLowerCase().trim(); drafts['find:' + name] = i.value;
    const hit = tools.filter((x) => (x.name + ' ' + (x.title || '') + ' ' + (x.description || '')).toLowerCase().includes(k));
    list.replaceChildren(...hit.map((x, n) => {
      const a = x.annotations || {}, tag = a.readOnlyHint ? '<span class="mc-tag">only reads</span>' : a.destructiveHint ? '<span class="mc-tag bad">may delete</span>' : '<span class="mc-tag warn">may change things</span>';
      const b = el(`<button class="row mc-tool" style="--n:${Math.min(n, 14)}"><span class="lead"><span class="grow"><b class="mono">${esc(x.name)}</b><span class="sub clamp2">${esc((x.title ? x.title + '. ' : '') + (x.description || '').split('\n')[0])}</span></span></span><span class="ctl">${tag}${icon('next')}</span></button>`);
      b.onclick = () => { tool = x.name; sound.play('nav'); right(); }; return b;
    }), ...(hit.length ? [] : [el('<p class="dim mc-none">No tool matches.</p>')]));
  };
  i.oninput = debounce(draw, 50); draw(); R.append(q, list);
}

// ---- the form: built from the tool's inputSchema
const typeOf = (sc = {}) => { if (sc.enum) return 'enum'; let t = sc.type; if (!t && (sc.anyOf || sc.oneOf)) { const o = (sc.anyOf || sc.oneOf).find((x) => x.type && x.type !== 'null'); t = o?.type; if (o?.enum) return 'enum'; } t = [].concat(t || 'json').find((x) => x !== 'null') || 'json'; return t; };
const enumOf = (sc) => sc.enum || (sc.anyOf || sc.oneOf || []).find((x) => x.enum)?.enum || [];
const longText = (k, sc) => sc.format === 'textarea' || (sc.maxLength || 0) > 200 || /code|script|source|text|content|body|prompt|query|message|markdown|html|json|luau|lua|sql|description|instructions|notes?$/i.test(k);
function field(k, sc, need, raw) {
  const t = typeOf(sc), ttl = sc.title || k, w = el(`<label class="mc-f"><span class="mc-k"><b class="mono">${esc(ttl)}</b>${need ? '' : '<i class="faint">optional</i>'}<em class="faint">${esc(t === 'json' ? 'JSON' : t === 'enum' ? 'choice' : t === 'array' ? 'list' : t)}</em></span></label>`);
  let c, get, val;
  if (t === 'enum') {
    const opts = enumOf(sc); c = picker(raw ?? (need ? String(opts[0]) : ''), [...(need ? [] : [['', 'Not set']]), ...opts.map((x) => [String(x), String(x)])], () => {}, ttl);
    get = () => $('select', c).value; val = () => { const v = get(); if (v === '') return undefined; const o = opts.find((x) => String(x) === v); return o === undefined ? v : o; };
  } else if (t === 'boolean') {
    if (need) { let b = raw === true || raw === 'true'; c = toggle(b, (x) => { b = x; c.dispatchEvent(new Event('input', { bubbles: true })); }, ttl); get = () => b; val = () => b; }
    else { c = picker(raw === true || raw === 'true' ? 'true' : raw === false || raw === 'false' ? 'false' : '', [['', 'Not set'], ['true', 'Yes'], ['false', 'No']], () => {}, ttl); get = () => $('select', c).value; val = () => (get() === '' ? undefined : get() === 'true'); }
  } else if (t === 'number' || t === 'integer') {
    c = el(`<div class="field"><input type="number" step="${t === 'integer' ? 1 : 'any'}" ${sc.minimum !== undefined ? `min="${sc.minimum}"` : ''} ${sc.maximum !== undefined ? `max="${sc.maximum}"` : ''} spellcheck="false"></div>`); const i = $('input', c); i.value = raw ?? '';
    get = () => i.value; val = () => { if (i.value === '') return undefined; const n = +i.value; if (!Number.isFinite(n)) throw new Error(`${k} has to be a number`); if (t === 'integer' && !Number.isInteger(n)) throw new Error(`${k} has to be a whole number`); return n; };
  } else if (t === 'array' && ['string', 'number', 'integer'].includes(typeOf(sc.items || {}))) {
    const it = typeOf(sc.items); c = el('<div class="field tall"><textarea class="mono" rows="3" spellcheck="false" placeholder="One on each line"></textarea></div>'); const i = $('textarea', c); i.value = raw ?? '';
    get = () => i.value; val = () => { const l = i.value.split('\n').map((x) => x.trim()).filter(Boolean); if (!l.length) return undefined; return it === 'string' ? l : l.map((x) => { const n = +x; if (!Number.isFinite(n)) throw new Error(`${k}: “${x}” is not a number`); return n; }); };
  } else if (t === 'string') {
    const big = longText(k, sc), kind = { uri: 'url', email: 'email', date: 'date', 'date-time': 'datetime-local' }[sc.format] || 'text';
    c = big ? el(`<div class="field tall"><textarea class="mono" rows="${/code|script|source|luau|lua|sql|html|json/i.test(k) ? 8 : 4}" spellcheck="false"></textarea></div>`) : el(`<div class="field"><input type="${kind}" spellcheck="false" ${sc.maxLength ? `maxlength="${sc.maxLength}"` : ''}></div>`);
    const i = $('input, textarea', c); i.value = raw ?? ''; if (sc.examples?.[0] !== undefined) i.placeholder = String(sc.examples[0]);
    if (big) i.addEventListener('keydown', (e) => { if (e.key === 'Tab' && !e.shiftKey && /code|script|source|luau|lua/i.test(k)) { e.preventDefault(); i.setRangeText('\t', i.selectionStart, i.selectionEnd, 'end'); } });
    get = () => i.value; val = () => (i.value === '' ? undefined : i.value);
  } else {
    c = el(`<div class="field tall"><textarea class="mono" rows="${t === 'array' ? 3 : 4}" spellcheck="false" placeholder="${t === 'array' ? '[ ]' : '{ }'}"></textarea></div>`); const i = $('textarea', c); i.value = raw ?? '';
    get = () => i.value; val = () => { if (!i.value.trim()) return undefined; try { return JSON.parse(i.value); } catch { throw new Error(`${k} has to be valid JSON`); } };
  }
  w.append(c); if (sc.description) w.append(el(`<small>${esc(sc.description)}</small>`));
  return { k, w, get, val, need };
}
// A value as the form shows it (the raw text of a field).
const rawOf = (v, sc = {}) => { if (v === undefined || v === null) return undefined; const t = typeOf(sc); if (t === 'boolean') return !!v; if (t === 'array' && ['string', 'number', 'integer'].includes(typeOf(sc.items || {})) && Array.isArray(v)) return v.join('\n'); if (t === 'json' || t === 'object' || t === 'array') return JSON.stringify(v, null, 2); return String(v); };

function toolForm(R, name, t, preset) {
  const key = name + '/' + t.name, props = Object.entries(t.inputSchema?.properties || {}), need = new Set(t.inputSchema?.required || []), a = t.annotations || {};
  const d = (drafts[key] ||= { raw: {}, json: '' }); if (preset) { d.raw = Object.fromEntries(props.map(([k, sc]) => [k, rawOf(preset[k], sc)])); d.json = JSON.stringify(preset, null, 2); }
  const head = el(`<div class="mc-th"><div class="grow"><h3 class="mono">${esc(t.name)}</h3>${t.title ? `<p>${esc(t.title)}</p>` : ''}</div></div>`);
  head.prepend(iconButton('back', 'All tools', () => { tool = ''; sound.play('back'); right(); }));
  head.append(el(`<span class="mc-tag ${a.readOnlyHint ? '' : a.destructiveHint ? 'bad' : 'warn'}">${a.readOnlyHint ? 'only reads' : a.destructiveHint ? 'may delete' : 'may change things'}</span>`));
  R.append(head); if (t.description) R.append(el(`<p class="dim sel mc-desc">${esc(t.description)}</p>`));
  const F = el('<form class="mc-form" autocomplete="off"></form>'), fields = [];
  if (asJson || !props.length && t.inputSchema && Object.keys(t.inputSchema).some((x) => !['type', 'properties', 'required', '$schema', 'additionalProperties'].includes(x))) {
    const c = el('<div class="field tall"><textarea class="mono" rows="10" spellcheck="false" aria-label="Arguments as JSON"></textarea></div>'), i = $('textarea', c); i.value = d.json || '{\n  \n}';
    i.oninput = () => { d.json = i.value; }; F.append(el('<span class="mc-k"><b>Arguments as JSON</b></span>'), c);
    fields.read = () => { const v = i.value.trim() ? JSON.parse(i.value) : {}; if (typeof v !== 'object' || Array.isArray(v) || v === null) throw new Error('The arguments have to be a JSON object { }'); for (const k of need) if (v[k] === undefined) throw new Error(`${k} is needed`); return v; };
  } else {
    for (const [k, sc] of props) { const f = field(k, sc, need.has(k), d.raw[k] !== undefined ? d.raw[k] : rawOf(sc.default, sc)); fields.push(f); F.append(f.w); }
    if (!props.length) F.append(el('<p class="faint">It needs nothing: just run it.</p>'));
    const save = () => { for (const f of fields) d.raw[f.k] = f.get(); }; F.addEventListener('input', save); F.addEventListener('change', save);
    fields.read = () => { const o = {}; for (const f of fields) { const v = f.val(); if (v !== undefined) o[f.k] = v; else if (f.need) throw new Error(`${f.k} is needed`); } return o; };
  }
  const running = busy.has(key), A = el('<div class="acts2 mc-acts"></div>'), out = el('<div class="mc-out"></div>');
  const safe = (fn) => { try { fn(fields.read()); } catch (e) { toast(e.message, 'bad'); } };
  A.append(running ? button('Cancel', () => send('mcp', { op: 'cancel', name }), { danger: true, ic: 'stop' }) : button('Run', () => safe((v) => call(name, t, v)), { main: true, ic: 'play' }),
    button('Save as one click', () => safe((v) => saveRecipe(name, t.name, v)), { quiet: true, ic: 'bolt' }),
    button(asJson ? 'Edit as a form' : 'Edit as JSON', () => { try { const v = fields.read(); d.json = JSON.stringify(v, null, 2); if (asJson) d.raw = Object.fromEntries(props.map(([k, sc]) => [k, rawOf(v[k], sc)])); } catch { if (!asJson) d.json = JSON.stringify(Object.fromEntries(Object.entries(d.raw).filter(([, x]) => x !== '' && x !== undefined)), null, 2); } asJson = !asJson; right(); }, { quiet: true, ic: 'code' }),
    iconButton('copy', 'Copy the call as JSON', () => safe((v) => { send('copyText', { text: JSON.stringify({ tool: t.name, arguments: v }, null, 2) }); toast('Copied'); })));
  F.onsubmit = (e) => { e.preventDefault(); safe((v) => call(name, t, v)); };
  F.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); safe((v) => call(name, t, v)); } });
  R.append(F, A, out); showResult(out, key);
}

// Tools that say they only read run at once. Any other asks the first time, with exactly what will be sent.
async function call(name, t, args, { quiet = false } = {}) {
  const key = name + '/' + t.name, a = t.annotations || {};
  if (busy.has(key)) return;
  if (!a.readOnlyHint && !trust.has(key)) {
    const sent = Object.keys(args).length ? JSON.stringify(args, null, 1).slice(0, 600) : '';
    const yes = await question({ title: `Run ${t.name}?`, text: `It is a tool of ${name} and ${a.destructiveHint ? 'may delete or overwrite things' : 'may change things'}. ${sent ? 'It is sent: ' + sent : 'Nothing is sent with it.'}`, ok: 'Run it', danger: !!a.destructiveHint, note: 'Asked once for each tool, until you close skyvaint utility' });
    if (!yes) return; trust.add(key);
  }
  busy.add(key); results[key] = { wait: true, at: Date.now() }; if (box) right(); sound.play('open');
  const m = await query('mcp', { op: 'call', name, tool: t.name, args }, 'mcpResult', 200000).catch((e) => ({ ok: false, text: e.message }));
  busy.delete(key); results[key] = { ...m, wait: false, at: Date.now() };
  remember({ kind: 'call', server: name, tool: t.name, args, ok: !!m.ok, ms: m.ms, summary: (m.text || '').replace(/\s+/g, ' ').slice(0, 140) });
  sound.play(m.ok ? 'pick' : 'error'); if (box) { left(); right(); } else if (!quiet) toast(`${t.name}: ${m.ok ? 'done' : 'it failed'}`, m.ok ? 'good' : 'bad');
  return m;
}
function remember(e) {
  let args = e.args; try { if (JSON.stringify(args || {}).length > 20000) args = null; } catch { args = null; }
  const h = history(); h.unshift({ id: M.id(), at: Date.now(), ...e, args }); h.length = Math.min(h.length, HISTORY); M.saveWork();
}

// ---- answers: text (JSON made readable), pictures, structured content
function pretty(text) { const s = (text || '').trim(); if (!/^[[{]/.test(s) || s.length > 400000) return null; try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return null; } }
function jsonBlock(text) {
  const pre = el('<pre class="sel mono mc-pre mc-j"></pre>'), lines = text.split('\n'), shown = lines.slice(0, 4000);
  pre.innerHTML = shown.map((l) => tokens(l, 'json').parts.map(([s, k]) => (k ? `<span class="${k}">${esc(s)}</span>` : esc(s))).join('')).join('\n') + (lines.length > shown.length ? `\n… ${fmt.plural(lines.length - shown.length, 'more line')}` : '');
  return pre;
}
function showResult(out, key) {
  const r = results[key]; if (!r) return;
  if (r.wait) return out.append(el(`<div class="mc-running"><div class="mc-orbit"><i></i><i></i><i></i></div><span>Running… <span class="faint num" data-since="${r.at}"></span></span></div>`)), tickSince(out);
  const as = r.json !== undefined ? ['text', 'json'] : ['text'], text = r.text || '', pj = pretty(text);
  const h = el(`<h3 class="sec mc-res ${r.ok ? '' : 'bad'}"><span>${r.ok ? 'Answer' : r.isError ? 'The tool said it failed' : 'It failed'}${r.ms !== undefined ? ` <i class="faint num">${r.ms < 1000 ? r.ms + ' ms' : (r.ms / 1000).toFixed(1) + ' s'}</i>` : ''}</span></h3>`);
  h.append(button('Copy', () => { send('copyText', { text: r.view === 'json' ? JSON.stringify(r.json, null, 2) : text }); toast('Copied'); }, { quiet: true, ic: 'copy' }), iconButton('x', 'Clear the answer', () => { delete results[key]; right(); }));
  const body = el('<div class="mc-rb"></div>');
  const paint = () => {
    body.replaceChildren();
    if (r.view === 'json') return body.append(jsonBlock(JSON.stringify(r.json, null, 2)));
    if (r.images?.length) body.append(el(`<div class="mc-pics">${r.images.map((i) => `<a href="${esc(i)}" target="_blank" rel="noopener"><img src="${esc(i)}" alt="A picture from the tool"></a>`).join('')}</div>`));
    if (pj) body.append(jsonBlock(pj)); else if (text) { const p = el(`<pre class="sel mono mc-pre ${r.ok ? '' : 'bad'}"></pre>`); p.textContent = text.length > 200000 ? text.slice(0, 200000) + `\n… cut here; Copy takes all ${fmt.plural(text.length, 'character')}` : text; body.append(p); }
    else if (!r.images?.length) body.append(el('<p class="faint">It answered with nothing.</p>'));
  };
  if (as.length > 1) { r.view ||= 'text'; h.querySelector('span').after(choice(r.view, [['text', 'Text'], ['json', 'Structured']], (v) => { r.view = v; paint(); }, 'Show as')); }
  paint(); out.append(h, body);
}
let sinceTimer = 0;
function tickSince(out) { clearInterval(sinceTimer); sinceTimer = setInterval(() => { const n = $('[data-since]', out); if (!n || !n.isConnected) return clearInterval(sinceTimer); n.textContent = Math.round((Date.now() - +n.dataset.since) / 1000) + ' s'; }, 500); }

// ---- resources and prompts
function resourceList(R, name, res) {
  const out = el('<div class="mc-out"></div>'), key = name + '#res';
  R.append(el('<p class="faint mc-desc">Things the server can hand over to read: files, pages, records. Choose one to see it.</p>'), el('<div class="list"></div>'));
  $('.list', R).append(...res.map((x) => { const b = el(`<button class="row mc-tool"><span class="lead"><span class="grow"><b>${esc(x.title || x.name || x.uri)}</b><span class="sub cut mono">${esc(x.uri)}${x.mimeType ? ' · ' + esc(x.mimeType) : ''}</span>${x.description ? `<span class="sub clamp2">${esc(x.description)}</span>` : ''}</span></span><span class="ctl">${icon('eye')}</span></button>`); b.onclick = () => readResource(name, x); return b; }));
  R.append(out); showResult(out, key);
}
async function readResource(name, x) {
  const key = name + '#res'; if (busy.has(key)) return; busy.add(key); results[key] = { wait: true, at: Date.now() }; right();
  const m = await query('mcp', { op: 'read', name, uri: x.uri }, 'mcpResult', 200000).catch((e) => ({ ok: false, text: e.message }));
  busy.delete(key); results[key] = { ...m, wait: false }; remember({ kind: 'read', server: name, tool: x.uri, args: null, ok: !!m.ok, ms: m.ms, summary: (m.text || '').replace(/\s+/g, ' ').slice(0, 140) }); if (box) { left(); right(); }
}
function promptList(R, name, prm) {
  R.append(el('<p class="faint mc-desc">Ready-made instructions the server offers. Fill in what it asks for, then copy the result into any assistant.</p>'));
  for (const p of prm) {
    const key = name + '!' + p.name, d = (drafts[key] ||= { raw: {} }), w = el(`<details class="mc-prompt" ${d.open ? 'open' : ''}><summary class="row"><span class="lead"><span class="grow"><b class="mono">${esc(p.name)}</b><span class="sub clamp2">${esc(p.title || p.description || '')}</span></span></span><span class="ctl">${icon('down')}</span></summary></details>`);
    w.ontoggle = () => { d.open = w.open; };
    const F = el('<form class="mc-form" autocomplete="off"></form>'), fs = (p.arguments || []).map((a) => field(a.name, { type: 'string', description: a.description, title: a.title }, !!a.required, d.raw[a.name]));
    fs.forEach((f) => F.append(f.w)); F.addEventListener('input', () => fs.forEach((f) => (d.raw[f.k] = f.get())));
    const out = el('<div class="mc-out"></div>'), go = async () => { const args = {}; try { for (const f of fs) { const v = f.val(); if (v !== undefined) args[f.k] = v; else if (f.need) throw new Error(`${f.k} is needed`); } } catch (e) { return toast(e.message, 'bad'); } if (busy.has(key)) return; busy.add(key); results[key] = { wait: true, at: Date.now() }; right(); const m = await query('mcp', { op: 'prompt', name, prompt: p.name, args }, 'mcpResult', 200000).catch((e) => ({ ok: false, text: e.message })); busy.delete(key); results[key] = { ...m, wait: false }; if (box) right(); };
    F.onsubmit = (e) => { e.preventDefault(); go(); };
    const A = el('<div class="acts2"></div>'); A.append(button('Get it', go, { main: true, ic: 'play' }));
    w.append(F, A, out); showResult(out, key); R.append(w);
  }
}

// ---- about: what it said about itself, where it comes from, and its log
function about(R, s, l) {
  const rows = [['Name', s.name], ['Where it is set up', s.mine ? 'Added by you, in skyvaint utility' : s.from], ['Runs as', s.kind === 'stdio' ? 'A program on this PC' : s.kind === 'sse' ? 'A web address (older event-stream way)' : 'A web address'], [s.kind === 'stdio' ? 'Command' : 'Address', s.kind === 'stdio' ? s.command : s.url], ['Its own name', l.info ? `${l.info.name || ''} ${l.info.version || ''}`.trim() : ''], ['Protocol', l.protocol || ''], ['Settings it gets', [...(s.env || []).map((x) => x + ' (environment)'), ...(s.headers || []).map((x) => x + ' (header)')].join(', ') || 'None']].filter((r) => r[1]);
  R.append(el(`<dl class="mc-dl">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd class="sel ${k === 'Command' || k === 'Address' ? 'mono' : ''}">${esc(v)}</dd>`).join('')}</dl>`), el('<p class="faint mc-desc">Values of environment settings and headers stay in the shell: only their names are shown here.</p>'));
  if (l.instructions) { R.append(el('<h3 class="sec"><span>What it says about itself</span></h3>')); const p = el('<pre class="sel mc-pre mc-say"></pre>'); p.textContent = l.instructions; R.append(p); }
  const h = el('<h3 class="sec"><span>Log</span></h3>'); h.append(button(logText === null ? 'Show' : 'Again', () => showLog(s.name), { quiet: true, ic: 'reload' })); R.append(h);
  if (logText !== null) { const p = el('<pre class="sel mono mc-pre mc-log"></pre>'); p.textContent = logText || 'Nothing written yet.'; R.append(p); requestAnimationFrame(() => (p.scrollTop = p.scrollHeight)); }
  else R.append(el('<p class="faint">What the server wrote while it ran (its error output), with its secrets hidden.</p>'));
  if (s.mine) { const a = el('<div class="acts2"></div>'); a.append(button('Edit', () => editServer(s.name), { quiet: true, ic: 'edit' }), button('Remove', () => removeServer(s.name), { quiet: true, danger: true, ic: 'trash' })); R.append(a); }
}
async function showLog(name) { tab = 'about'; const m = await query('mcp', { op: 'log', name }, 'mcpLog', 10000).catch(() => ({ lines: [] })); logText = (m.lines || []).join('\n'); if (box) { left(); right(); } }

// ---- servers you add by hand (kept in Work; the shell gets them with every list)
export async function editServer(name) {
  if (!box) servers = await M_servers();
  const old = name && mine().find((x) => x.name === name), mask = '••••';
  const pairs = (o, sep) => Object.keys(o || {}).map((k) => `${k}${sep}${mask}`).join('\n');
  const v = await question({ title: old ? `Edit ${old.name}` : 'Add an MCP server', text: 'A program on this PC (like npx, uvx, node or python with its arguments), or a web address. Secrets you put in its settings stay in skyvaint utility and are never shown again.', two: true, wide: true, ok: old ? 'Save' : 'Add it', fields: [
    { key: 'name', label: 'Name', value: old?.name, need: true, hint: 'roblox-docs' },
    { key: 'kind', label: 'How it runs', type: 'select', value: old?.type || 'stdio', options: [['stdio', 'A program on this PC'], ['http', 'A web address'], ['sse', 'A web address, older event-stream way']] },
    { key: 'command', label: 'Program', value: old?.command, hint: 'npx', pick: async () => (await M.pick('file')).path },
    { key: 'args', label: 'Its arguments', value: old?.args, hint: '-y @scope/server --flag "a b"' },
    { key: 'cwd', label: 'Folder it runs in (optional)', value: old?.cwd, pick: async () => (await M.pick('folder')).path },
    { key: 'url', label: 'Web address', value: old?.url, hint: 'https://example.com/mcp' },
    { key: 'env', label: 'Environment settings, one NAME=value a line', type: 'area', rows: 3, value: pairs(old?.env, '='), hint: 'API_KEY=…' },
    { key: 'headers', label: 'Headers for a web address, one Name: value a line', type: 'area', rows: 3, value: pairs(old?.headers, ': '), hint: 'Authorization: Bearer …' }] });
  if (!v) return;
  const n = v.name.trim(); if (!n) return toast('It needs a name', 'bad');
  if (servers.find((s) => s.name.toLowerCase() === n.toLowerCase() && s.name !== old?.name && !s.mine)) toast(`${n} also comes from another app; yours is used`, '');
  if (mine().find((x) => x.name.toLowerCase() === n.toLowerCase() && x !== old)) return toast(`You already added one called ${n}`, 'bad');
  if (v.kind === 'stdio' && !v.command.trim()) return toast('A program is needed', 'bad');
  if (v.kind !== 'stdio' && !/^https?:\/\//i.test(v.url.trim())) return toast('The web address has to start with http:// or https://', 'bad');
  const parse = (text, sep, before) => { const o = {}; for (const line of text.split('\n')) { const i = line.indexOf(sep); if (i < 1) continue; const k = line.slice(0, i).trim(), x = line.slice(i + sep.length).trim(); o[k] = x === mask && before?.[k] !== undefined ? before[k] : x; } return o; };
  const def = { name: n, type: v.kind, command: v.kind === 'stdio' ? v.command.trim() : '', args: v.kind === 'stdio' ? v.args.trim() : '', cwd: v.cwd.trim(), url: v.kind === 'stdio' ? '' : v.url.trim(), env: parse(v.env, '=', old?.env), headers: parse(v.headers, ':', old?.headers) };
  if (old) { if (stateOf(old.name) !== 'off') send('mcp', { op: 'close', name: old.name }); Object.keys(old).forEach((k) => delete old[k]); Object.assign(old, def); if (name !== n) send('mcp', { op: 'remove', name }); } else mine().push(def);
  M.saveWork(); const m = await query('mcp', { op: 'add', server: def }, 'mcp', 15000).catch(() => null); if (m?.servers) servers = m.servers;
  sel = { kind: 'mcp', id: n }; tool = ''; tab = 'tools'; delete live[n]; if (box) { left(); right(); } toast(old ? 'Saved' : box ? `${n} added. Switch it on to see its tools.` : `${n} added`, 'good'); return n;
}
async function removeServer(name) {
  if (!(await confirm(`Remove ${name}?`, 'Only from skyvaint utility. One-click calls that use it stay, but cannot run until it is back.', 'Remove'))) return;
  const w = M.W(); w.mcpServers = mine().filter((x) => x.name !== name); M.saveWork(); delete live[name];
  const m = await query('mcp', { op: 'remove', name }, 'mcp', 15000).catch(() => null); if (m?.servers) servers = m.servers; else servers = servers.filter((s) => s.name !== name);
  sel = { kind: 'mcp', id: (servers[0] || {}).name || '' }; if (box) { left(); right(); }
}

// ---- one-click calls (Work's recipes: {id, name, server, tool, args})
async function saveRecipe(server, toolName, args) {
  const v = await question({ title: 'Save this call', text: 'It appears on the left with everything filled in, and runs with one click.', fields: [{ key: 'name', label: 'Name', need: true, value: toolName.replace(/_/g, ' ') }] });
  if (!v) return; const r = { id: M.id(), name: v.name, server, tool: toolName, args }; M.W().recipes.push(r); M.saveWork(); left(); toast('Saved', 'good');
}
async function renameRecipe(r) { const v = await question({ title: 'Rename', fields: [{ key: 'name', label: 'Name', need: true, value: r.name }] }); if (v) { r.name = v.name; M.saveWork(); left(); right(); } }
async function deleteRecipe(r) { const w = M.W(); w.recipes = w.recipes.filter((x) => x !== r); M.saveWork(); if (sel.id === r.id) sel = { kind: 'history', id: 'all' }; left(); right(); toast('Deleted', '', { label: 'Undo', run: () => { w.recipes.push(r); M.saveWork(); if (box) left(); } }); }
// Runs it, switching its server on first when needed.
function runRecipe(r) {
  const s = srv(r.server); if (!s) return toast(`${r.server} is not set up on this PC`, 'bad');
  const go = () => { const t = (live[r.server]?.tools || []).find((x) => x.name === r.tool); if (!t) return toast(`${r.server} has no tool called ${r.tool} any more`, 'bad'); drafts[r.server + '/' + r.tool] = null; call(r.server, t, r.args || {}); };
  if (stateOf(r.server) === 'on') return go(); waiting[r.server] = go; if (stateOf(r.server) === 'off') connect(r.server); toast(`Starting ${r.server} first`);
}
function recipe(R) {
  const r = M.W().recipes.find((x) => x.id === sel.id); if (!r) return R.append(el('<p class="empty">This one-click call is gone.</p>'));
  const s = srv(r.server), st = stateOf(r.server), t = (live[r.server]?.tools || []).find((x) => x.name === r.tool), key = r.server + '/' + r.tool;
  const h = el(`<header class="ag-h mc-h"><i class="mc-dot big" data-s="${s ? st : 'bad'}"></i><div class="grow"><h2>${esc(r.name)}</h2><p class="dim"><span class="mono">${esc(r.tool)}</span> on ${esc(r.server)}${s ? ' · ' + STATE[st] : ' · not on this PC'}</p></div></header>`);
  h.append(iconButton('dots', 'More', (b) => menu(b, [{ icon: 'edit', label: 'Rename', run: () => renameRecipe(r) }, ...(t ? [{ icon: 'code', label: 'Change what it sends', run: () => { sel = { kind: 'mcp', id: r.server }; tool = r.tool; drafts[key] = null; left(); R.replaceChildren(); toolForm(R, r.server, t, r.args || {}); } }] : []), { icon: 'trash', label: 'Delete', danger: true, run: () => deleteRecipe(r) }], { side: 'left' })));
  const args = r.args || {}, A = el('<div class="acts2"></div>'), out = el('<div class="mc-out"></div>');
  if (s) A.append(busy.has(key) ? button('Cancel', () => send('mcp', { op: 'cancel', name: r.server }), { danger: true, ic: 'stop' }) : button(st === 'on' ? 'Run it' : st === 'starting' ? 'Starting…' : 'Switch on and run', () => runRecipe(r), { main: true, ic: 'play' }));
  R.append(h, el('<h3 class="sec"><span>What it sends</span></h3>'), Object.keys(args).length ? jsonBlock(JSON.stringify(args, null, 2)) : el('<p class="faint">Nothing: the tool runs as it is.</p>'), A, out);
  if (!s) R.append(el('<p class="mc-note warn">' + icon('alert') + '<span>Its server is no longer set up on this PC. Add it again, with the same name, and this works again.</span></p>'));
  showResult(out, key);
}

// ---- history of calls
function historyView(R) {
  const h = history(), head = el('<header class="ag-h"><div class="grow"><h2>History</h2><p class="dim">The last calls, newest first. Choose one to run it again with the same values.</p></div></header>');
  if (h.length) head.append(button('Clear', async () => { if (await confirm('Clear the history?', 'Only this list goes. One-click calls stay.', 'Clear')) { M.W().mcpHistory = []; M.saveWork(); left(); right(); } }, { quiet: true, ic: 'trash' }));
  R.append(head); if (!h.length) return R.append(el('<p class="empty">Nothing run yet. Switch a server on, choose a tool and run it.</p>'));
  const day = (t) => new Date(t).toDateString(); let last = '';
  for (const e of h) {
    if (day(e.at) !== last) { last = day(e.at); R.append(el(`<h3 class="sec"><span>${esc(new Date(e.at).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }))}</span></h3>`)); }
    const b = el(`<button class="row mc-tool"><span class="lead"><i class="mc-dot" data-s="${e.ok ? 'on' : 'bad'}"></i><span class="grow"><b><span class="mono">${esc(e.tool)}</span> <span class="faint">on ${esc(e.server)}</span></b><span class="sub cut">${esc(e.summary || (e.ok ? 'Done' : 'It failed'))}</span></span></span><span class="ctl"><span class="faint num">${new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${e.ms !== undefined ? ' · ' + (e.ms < 1000 ? e.ms + ' ms' : (e.ms / 1000).toFixed(1) + ' s') : ''}</span></span></button>`);
    b.onclick = () => again(e); b.oncontextmenu = (ev) => { ev.preventDefault(); menu({ x: ev.clientX, y: ev.clientY }, [{ icon: 'play', label: 'Open it again', run: () => again(e) }, ...(e.kind === 'call' && e.args ? [{ icon: 'bolt', label: 'Save as one click', run: () => saveRecipe(e.server, e.tool, e.args) }] : []), { icon: 'copy', label: 'Copy what it sent', run: () => { send('copyText', { text: JSON.stringify(e.args || {}, null, 2) }); toast('Copied'); } }]); };
    R.append(b);
  }
}
function again(e) {
  const go = () => { sel = { kind: 'mcp', id: e.server }; logText = null; if (e.kind === 'read') { tab = 'resources'; tool = ''; left(); right(); return; } const t = (live[e.server]?.tools || []).find((x) => x.name === e.tool); tab = 'tools'; tool = t ? e.tool : ''; left(); if (t) { const R = $('.ag-r', box); R.replaceChildren(); R.dataset.at = 'mcp' + e.server + tool + tab; toolForm(R, e.server, t, e.args || {}); } else right(); };
  if (!srv(e.server)) return toast(`${e.server} is not set up on this PC any more`, 'bad');
  if (stateOf(e.server) === 'on') return go(); waiting[e.server] = go; if (stateOf(e.server) === 'off') connect(e.server); sel = { kind: 'mcp', id: e.server }; left(); right();
}
export { $$, choice };
