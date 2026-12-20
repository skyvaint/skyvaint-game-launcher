// Agents: who does the work, and with which tools. A preset is an assistant, a model, how hard it thinks, a folder, tools
// and your standing instructions. An MCP server is a set of tools you can run yourself, from a form.
import { send, ask, on } from '../host.js';
import * as M from '../work-model.js';
import { $, $$, el, esc, fmt, icon, menu, question, confirm, toast, button, iconButton, picker, debounce, choice, toggle } from '../ui.js';
import { sound } from '../sound.js';

export const AGENTS = [['claude-code', 'Claude Code', 'In a terminal, in your folder'], ['claude-app', 'Claude app', 'Your brief is copied, ready to paste'], ['vscode', 'VS Code', 'Opens the folder, with the brief copied'], ['studio', 'Roblox Studio', 'Opens Studio, with the brief copied'], ['command', 'Another program', 'Any command you type']];
export const MODELS = [['', 'Its own choice'], ['claude-opus-5-5', 'Opus 5.5'], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-haiku-5-5', 'Haiku 5.5'], ['claude-fable-5-2', 'Fable 5.2']];
export const EFFORT = [['', 'Its own choice'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Very high'], ['max', 'Max']];
const label = (l, v) => (l.find((x) => x[0] === v) || [v, v])[1];
let box = null, servers = [], live = {}, sel = { kind: 'preset', id: '' }, task = '', tool = '', trust = new Set(), result = null, busy = false;

const agents = {
  async open(body, f, { server, preset, task: t } = {}) {
    box = el('<div class="ag"><aside class="scroll ag-l"></aside><section class="scroll ag-r"></section></div>'); body.append(box); f.right.append(button('New preset', () => edit(null), { ic: 'plus' }));
    if (preset) sel = { kind: 'preset', id: preset }; if (t) task = t; if (server !== undefined) sel = { kind: 'mcp', id: server }; if (sel.kind === 'preset' && !M.find('presets', sel.id)) sel.id = (M.W().presets[0] || {}).id || ''; left(); right();
    const m = await ask('mcp', { op: 'list' }, { wait: 15000 }).catch(() => ({ servers: [] })); servers = m.servers || []; if (!box) return; if (sel.kind === 'mcp' && !sel.id) sel.id = (servers.find((s) => /roblox|studio/i.test(s.name)) || servers[0] || {}).name || ''; left(); right(); if (server !== undefined && sel.id && !live[sel.id]) connect(sel.id);
  },
  close() { box = null; },
  action: () => false,
  hints: () => [['move', 'Choose'], ['ok', 'Open'], ['back', 'Menu']],
};
export default agents;
on('mcp', (m) => { if (m.servers) servers = m.servers; if (m.server) { live[m.server] = { ...(live[m.server] || {}), ...m }; const s = servers.find((x) => x.name === m.server); if (s) { s.state = m.state; if (m.tools) s.tools = m.tools.length; } if (box) { left(); if (sel.kind === 'mcp' && sel.id === m.server) right(); } } });

function left() {
  const L = $('.ag-l', box), w = M.W(), item = (kind, id, name, sub, ic, cls = '') => { const b = el(`<button class="row slim ${sel.kind === kind && sel.id === id ? 'now' : ''} ${cls}"><span class="lead">${icon(ic)}<span class="grow"><b class="cut">${esc(name)}</b><span class="sub cut">${esc(sub)}</span></span></span></button>`); b.onclick = () => { sel = { kind, id }; tool = ''; result = null; sound.play('nav'); left(); right(); }; return b; };
  L.replaceChildren(el('<h3 class="sec"><span>Presets</span></h3>'), ...w.presets.map((p) => item('preset', p.id, p.name, [label(AGENTS, p.agent), p.model && label(MODELS, p.model), p.effort && label(EFFORT, p.effort).toLowerCase()].filter(Boolean).join(', '), 'wand')), el('<h3 class="sec"><span>MCP servers</span></h3>'),
    ...(servers.length ? servers.map((s) => item('mcp', s.name, s.name, `${s.state === 'on' ? fmt.plural(s.tools || 0, 'tool') + ' ready' : s.state === 'starting' ? 'Starting…' : 'Off'}, from ${s.from}`, 'plug', s.state === 'on' ? 'lit' : '')) : [el('<p class="dim" style="padding:.7rem 0">None found. Skyvaint looks in the settings of Claude, VS Code and Cursor.</p>')]),
    ...(w.recipes.length ? [el('<h3 class="sec"><span>One click</span></h3>'), ...w.recipes.map((r) => { const b = item('recipe', r.id, r.name, `${r.tool} on ${r.server}`, 'bolt'); b.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'trash', label: 'Delete', danger: true, run: () => { w.recipes = w.recipes.filter((x) => x !== r); M.saveWork(); left(); } }]); }; return b; })] : []));
}
function right() { const R = $('.ag-r', box); R.replaceChildren(); if (sel.kind === 'preset') preset(R); else if (sel.kind === 'mcp') server(R); else recipe(R); }

// ---- a preset: what it is, the task, and exactly what will be handed over
function preset(R) {
  const p = M.find('presets', sel.id), w = M.W(); if (!p) return R.append(el('<p class="empty"><b>No presets yet</b>Make one for each kind of work: who does it, which model, how hard it should think, in which folder.</p>'));
  const open = w.tasks.filter((t) => t.status !== 'done' || t.id === task).sort(M.taskOrder), bits = [label(AGENTS, p.agent), p.model && label(MODELS, p.model), p.effort && label(EFFORT, p.effort).toLowerCase() + ' effort', p.folder, p.mcp?.length && 'with ' + p.mcp.join(', ')].filter(Boolean);
  const h = el(`<header class="ag-h"><div class="grow"><h2>${esc(p.name)}</h2><p class="dim">${esc(bits.join(', '))}</p></div></header>`); h.append(button('Edit', () => edit(p), { quiet: true, ic: 'edit' }), iconButton('dots', 'More', (b) => menu(b, [{ icon: 'copy', label: 'Duplicate', run: () => { const n = { ...p, id: M.id(), name: p.name + ' copy' }; w.presets.push(n); M.saveWork(); sel.id = n.id; left(); right(); } }, { icon: 'trash', label: 'Delete', danger: true, run: async () => { if (await confirm(`Delete ${p.name}?`, 'Tasks that use it simply stop using it.', 'Delete')) { w.presets = w.presets.filter((x) => x !== p); M.saveWork(); sel.id = (w.presets[0] || {}).id || ''; left(); right(); } } }], { side: 'left' })));
  const area = el('<div class="field tall brief"><textarea rows="16" spellcheck="true" aria-label="The brief"></textarea></div>'), t = $('textarea', area), fill = () => { t.value = compose(p, M.find('tasks', task)); }; fill();
  const pickTask = picker(task, [['', 'No task, just the instructions'], ...open.map((x) => [x.id, x.title])], (v) => { task = v; fill(); }, 'Task');
  const go = el('<div class="acts2"></div>'); go.append(button(p.agent === 'claude-code' || p.agent === 'command' ? 'Start it' : p.agent === 'studio' ? 'Open Studio' : 'Copy and open', () => start(p, t.value), { main: true, ic: 'play' }), button('Only copy', () => { send('copyText', { text: t.value }); toast('Copied', 'good'); }, { quiet: true, ic: 'copy' }));
  R.append(h, el('<h3 class="sec"><span>Task</span></h3>'), pickTask, el('<h3 class="sec"><span>What it will be told</span></h3>'), area, go, el('<p class="faint" style="margin-top:.8rem">This is everything that is handed over. Change it here for this once, or edit the preset for good.</p>'));
}
function compose(p, t) {
  const l = []; if (t) { l.push(`# ${t.title}`, ''); const c = M.nameOf('clients', t.client), pr = M.nameOf('projects', t.project); if (pr) l.push(`Project: ${pr}`); if (c) l.push(`For: ${c}`); if (t.why) l.push(`Why: ${t.why}`); if (t.due) l.push(`Due: ${fmt.day(t.due)}`); if (t.notes) l.push('', t.notes); const cm = t.commission && M.find('commissions', t.commission); if (cm?.notes) l.push('', `About the commission: ${cm.notes}`); l.push(''); }
  if (p.brief) l.push(t ? '## How to work' : '', p.brief); return l.join('\n').trim() + '\n';
}
async function start(p, text) {
  if (task) M.startTimer({ task }); const pr = task && M.find('projects', M.find('tasks', task)?.project), m = await ask('agentStart', { agent: p.agent, model: p.model, effort: p.effort, folder: p.folder || pr?.folder || '', mcp: p.mcp || [], command: p.command || '', brief: text, name: p.name }, { reply: 'agentStarted', wait: 20000 }).catch((e) => ({ ok: false, text: e.message }));
  toast(m.text || (m.ok ? 'Started' : "It didn't start"), m.ok ? 'good' : 'bad');
}
async function edit(p) {
  const v = await question({ title: p ? p.name : 'New preset', two: true, wide: true, fields: [{ key: 'name', label: 'Name', value: p?.name, need: true, hint: 'Roblox Luau' }, { key: 'agent', label: 'Who', type: 'select', options: AGENTS.map((a) => [a[0], a[1]]), value: p?.agent || 'claude-code' }, { key: 'model', label: 'Model', value: p?.model || '', list: MODELS.slice(1).map((m) => m[0]), hint: 'claude-opus-5-5' }, { key: 'effort', label: 'How hard it thinks', type: 'select', options: EFFORT, value: p?.effort || '' }, { key: 'folder', label: 'Folder', value: p?.folder, pick: async () => (await M.pick('folder')).path }, { key: 'mcp', label: 'Tools it may use (MCP servers, with commas)', value: (p?.mcp || []).join(', '), list: servers.map((s) => s.name) }, { key: 'command', label: 'Command, for another program', value: p?.command, full: true, hint: 'my-agent --file {brief}' }, { key: 'brief', label: 'Standing instructions', type: 'area', rows: 7, value: p?.brief, hint: 'What you would tell them every time' }] });
  if (!v) return; v.mcp = v.mcp.split(',').map((x) => x.trim()).filter(Boolean); if (p) Object.assign(p, v); else { p = { id: M.id(), ...v }; M.W().presets.push(p); } M.saveWork(); sel = { kind: 'preset', id: p.id }; left(); right();
}

// ---- an MCP server: switch it on, choose a tool, fill in the form, run it
function connect(name) { live[name] = { server: name, state: 'starting' }; const s = servers.find((x) => x.name === name); if (s) s.state = 'starting'; send('mcp', { op: 'open', name }); left(); if (sel.id === name) right(); }
function server(R) {
  const s = servers.find((x) => x.name === sel.id), l = live[sel.id] || {}; if (!s) return R.append(el('<p class="empty"><b>No MCP servers on this PC yet</b>They appear here when you set one up in Claude, VS Code or Cursor. Nothing has to be set up twice.</p>'));
  const on0 = s.state === 'on', h = el(`<header class="ag-h"><div class="grow"><h2>${esc(s.name)}</h2><p class="dim">${esc([l.info?.version && 'version ' + l.info.version, s.command || s.url, 'from ' + s.from].filter(Boolean).join(', '))}</p></div></header>`); h.append(s.state === 'starting' ? el('<div class="spin"></div>') : '', toggle(on0 || s.state === 'starting', (v) => (v ? connect(s.name) : (send('mcp', { op: 'close', name: s.name }), (s.state = 'off'), (l.state = 'off'), (l.tools = null), left(), right())), 'Running')); R.append(h);
  if (l.error) R.append(el(`<p class="bad sel" style="padding:.8rem 0">${esc(l.error)}</p>`)); if (!on0) return R.append(el(`<p class="empty">${s.state === 'starting' ? 'Starting it and asking for its tools…' : 'Switch it on to see its tools. It runs only while you use it, and stops when you leave Skyvaint.'}</p>`));
  if (!l.tools) { if (!l.asked) { (live[s.name] = l).asked = true; send('mcp', { op: 'open', name: s.name }); } return R.append(el('<p class="empty">Asking for its tools…</p>')); }
  const tools = l.tools, t = tools.find((x) => x.name === tool);
  if (!t) { const q = el(`<label class="field quick">${icon('search')}<input placeholder="Search ${tools.length} tools" spellcheck="false"></label>`), list = el('<div class="list"></div>'), i = $('input', q), draw = () => { const k = i.value.toLowerCase(); list.replaceChildren(...tools.filter((x) => (x.name + ' ' + (x.description || '')).toLowerCase().includes(k)).map((x) => { const b = el(`<button class="row"><span class="lead"><span class="grow"><b class="mono">${esc(x.name)}</b><span class="sub clamp2">${esc((x.description || '').split('\n')[0])}</span></span></span><span class="ctl">${x.annotations?.readOnlyHint ? '<span class="faint">only reads</span>' : ''}</span></button>`); b.onclick = () => { tool = x.name; result = null; right(); }; return b; })); }; i.oninput = debounce(draw, 60); draw(); R.append(q, list); return; }
  toolForm(R, s.name, t, {});
}
function toolForm(R, srv, t, values) {
  const back = button('All tools', () => { tool = ''; result = null; right(); }, { quiet: true, ic: 'back' }), F = el('<form class="ask-in"></form>'), props = Object.entries(t.inputSchema?.properties || {}), need = new Set(t.inputSchema?.required || []), get = {};
  R.append(back, el(`<h3 class="sec"><span class="mono">${esc(t.name)}</span></h3>`), el(`<p class="dim sel desc">${esc(t.description || '')}</p>`));
  for (const [k, sc] of props) { const type = [].concat(sc.type || (sc.enum ? 'string' : 'object')).find((x) => x !== 'null'), w = el(`<label><span>${esc(sc.title || k)}${need.has(k) ? '' : ' <i class="faint">optional</i>'}</span></label>`), v = values[k] ?? sc.default; let c;
    if (sc.enum) { c = picker(v ?? (need.has(k) ? sc.enum[0] : ''), [...(need.has(k) ? [] : [['', 'Not set']]), ...sc.enum.map((x) => [x, x])], () => {}); get[k] = () => $('select', c).value; } else if (type === 'boolean') { let b = !!v, set = v !== undefined; c = toggle(b, (x) => { b = x; set = true; }, k); get[k] = () => (set || need.has(k) ? b : undefined); }
    else if (type === 'object' || type === 'array' || /code|script|source|text|content|body|prompt|query/i.test(k)) { const js = type === 'object' || type === 'array'; c = el(`<div class="field tall"><textarea class="mono" rows="${js ? 3 : 5}" spellcheck="false" placeholder="${js ? (type === 'array' ? '[ ]' : '{ }') : ''}"></textarea></div>`); const i = $('textarea', c); i.value = v === undefined ? '' : js ? JSON.stringify(v, null, 2) : v; get[k] = () => { if (!i.value.trim()) return undefined; if (!js) return i.value; try { return JSON.parse(i.value); } catch { throw new Error(`${k} has to be valid JSON`); } }; }
    else { c = el(`<div class="field"><input type="${type === 'number' || type === 'integer' ? 'number' : 'text'}" step="${type === 'integer' ? 1 : 'any'}" spellcheck="false"></div>`); const i = $('input', c); i.value = v ?? ''; get[k] = () => (i.value === '' ? undefined : i.type === 'number' ? +i.value : i.value); }
    w.append(c); if (sc.description) w.append(el(`<small>${esc(sc.description)}</small>`)); F.append(w); }
  const read = () => { const o = {}; for (const k in get) { const v = get[k](); if (v !== undefined && v !== '') o[k] = v; else if (need.has(k)) throw new Error(`${k} is needed`); } return o; }, A = el('<div class="acts2"></div>'), out = el('<div class="out"></div>'), safe = (fn) => { try { fn(read()); } catch (e) { toast(e.message, 'bad'); } };
  A.append(button(busy ? 'Running…' : 'Run', () => safe((a) => call(srv, t, a)), { main: true, ic: 'play' }), button('Save as one click', () => safe(async (a) => { const v = await question({ title: 'Save this call', text: 'It appears on the left with everything filled in.', fields: [{ key: 'name', label: 'Name', need: true }] }); if (v) { M.W().recipes.push({ id: M.id(), name: v.name, server: srv, tool: t.name, args: a }); M.saveWork(); left(); toast('Saved', 'good'); } }), { quiet: true, ic: 'bolt' })); F.onsubmit = (e) => { e.preventDefault(); safe((a) => call(srv, t, a)); };
  R.append(F, A, out); if (result && result.tool === t.name) show(out);
}
// Tools that say they only read run at once. Any other asks the first time, with exactly what will be sent.
async function call(srv, t, args) {
  const key = srv + '/' + t.name; if (!t.annotations?.readOnlyHint && !trust.has(key)) { const yes = await question({ title: `Run ${t.name}?`, text: `It is a tool of ${srv} and may change things. ${Object.keys(args).length ? 'It is sent: ' + JSON.stringify(args).slice(0, 400) : 'Nothing is sent with it.'}`, ok: 'Run it', note: 'Asked once for each tool, until you close Skyvaint' }); if (!yes) return; trust.add(key); }
  if (busy) return; busy = true; result = { tool: t.name, wait: true }; right(); const m = await ask('mcp', { op: 'call', name: srv, tool: t.name, args }, { reply: 'mcpResult', wait: 180000 }).catch((e) => ({ ok: false, text: e.message })); busy = false; result = { tool: t.name, ...m, wait: false }; if (box) right(); sound.play(m.ok ? 'pick' : 'error');
}
function show(out) { const r = result; if (r.wait) return out.append(el('<div class="spin" style="margin:1rem 0"></div>')); out.append(el(`<h3 class="sec"><span>${r.ok ? 'Answer' : 'It failed'}</span></h3>`)); for (const i of r.images || []) out.append(el(`<img src="${esc(i)}" alt="Picture from the tool">`)); if (r.text) out.append(el(`<pre class="sel mono ${r.ok ? '' : 'bad'}">${esc(r.text)}</pre>`)); $('.sec', out).append(button('Copy', () => { send('copyText', { text: r.text || '' }); toast('Copied'); }, { quiet: true, ic: 'copy' })); }
function recipe(R) {
  const r = M.W().recipes.find((x) => x.id === sel.id); if (!r) return; const s = servers.find((x) => x.name === r.server), t = (live[r.server]?.tools || []).find((x) => x.name === r.tool);
  R.append(el(`<header class="ag-h"><div class="grow"><h2>${esc(r.name)}</h2><p class="dim">${esc(r.tool)} on ${esc(r.server)}</p></div></header>`)); if (t) return toolForm(R, r.server, t, r.args);
  R.append(el(`<p class="empty">${s ? (s.state === 'starting' ? 'Starting the server…' : 'Its server is off.') : 'Its server is no longer set up on this PC.'}</p>`)); if (s && s.state !== 'starting') R.append(button('Switch it on', () => { connect(r.server); const w = setInterval(() => { if (!box || live[r.server]?.state === 'on' || live[r.server]?.error) { clearInterval(w); if (box) right(); } }, 200); }, { main: true, ic: 'power' }));
}
export { $$, choice };
