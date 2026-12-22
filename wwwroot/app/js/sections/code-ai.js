// The side of Code that talks to Claude: the MCP servers on this PC (connect, sign in, tick the ones to use) and a prompt
// that is written to fit: the job, the open file, what is selected, and the tools the ticked servers really have.
// Nothing is sent from here. Claude Code is started with the text, or you copy it.
import { on, send, ask } from '../host.js';
import * as M from '../work-model.js';
import * as mcp from '../mcp.js';
import { need, codexNeed, connectClaude } from '../wizard.js';
import { sound } from '../sound.js';
import { $, el, esc, fmt, icon, menu, toast, iconButton, button, question } from '../ui.js';

if (!document.querySelector('link[data-agents-css]')) document.head.append(el(`<link rel="stylesheet" data-agents-css href="${new URL('../../css/agents.css', import.meta.url).href}">`)); // the dots of the servers
const KINDS = [
  ['change', 'Change', 'What should be different?', 'Change this:', /edit|write|insert|create|read|search/i, 'Read what is there first, and keep its style. Change only what this needs.'],
  ['fix', 'Fix', 'What goes wrong, and when? Paste the error here.', 'Find out why this goes wrong and fix the cause, not only the line that breaks:', /console|output|log|error|read|search|grep/i, 'Show from the code or the output why it happens before you change anything. Look for the same mistake elsewhere.'],
  ['write', 'Write new', 'What should it do?', 'Write this:', /create|insert|write|edit|search/i, 'Look at how the code around it is written, and fit in with that. Say where the new code goes and why.'],
  ['explain', 'Explain', 'What do you want to understand?', 'Explain this to me in plain words. Change nothing:', /read|get|list|search|tree|grep/i, 'Start with what it is for, then go through it in the order it runs. Point out what would surprise me.'],
  ['check', 'Check', 'What worries you?', 'Go through this carefully and tell me what is wrong with it. Change nothing yet:', /read|search|grep|list|console/i, 'Look for bugs, for what a cheater could send, for connections that are never closed, and for what is slow. Worst first, each with the line and how it would go wrong.'],
  ['test', 'Test', 'What should work?', 'Test this and tell me what really happened:', /run|execute|play|start|console|output|capture|screen|input/i, 'Really run it. Do not say it works because the code looks right.'],
];
const STUDIO = /roblox|studio/i;
let host = null, api = null, list = [], live = {}, seen = false, off = null, edited = null, rojo = {};
const S = () => { const o = (api.st().ai ||= {}); o.use ||= []; o.kind ||= 'change'; o.tools ||= {}; if (o.file === undefined) o.file = true; if (o.pick === undefined) o.pick = true; return o; };
const srv = (n) => list.find((x) => x.name === n), stateOf = (n) => live[n]?.state || srv(n)?.state || 'off', toolsOf = (n) => (stateOf(n) === 'on' ? live[n]?.tools || [] : []);
const knows = (s) => /Claude Code/.test(s?.from || '');

export function open(node, a) {
  host = node; api = a; edited = null;
  host.replaceChildren(el('<div class="ce-sh"><span class="grow">MCP and prompts</span></div>'), el('<div class="ca scroll"><section class="ca-s"></section><section class="ca-w"></section><section class="ca-p"></section></div>'));
  $('.ce-sh', host).append(iconButton('x', 'Close (Ctrl+Shift+M)', () => api.close()));
  off = on('mcp', heard); servers(); form(); prompt(); read();
}
export function close() { off?.(); off = null; host?.replaceChildren(); host = null; }
// The open file or the selection changed.
export function moved() { if (!host) return; chips(); prompt(); look(); }

async function read() {
  try { list = await mcp.servers(); } catch { /* the shell is busy: the button below asks again */ } if (!host) return;
  if (!seen && !S().use.length && !S().chosen) S().use = list.filter((s) => STUDIO.test(s.name) && !s.problem).slice(0, 1).map((s) => s.name);
  seen = true; for (const s of list) if (s.state === 'on' && !live[s.name]?.tools) send('mcp', { op: 'open', name: s.name }); servers(); prompt(); look();
}
function heard(m) {
  if (m.servers) list = m.servers; if (m.server) { const was = live[m.server]?.state; live[m.server] = m; if (was === 'starting' && m.state === 'on') sound.play('pick'); if (was === 'starting' && m.state === 'off' && m.error) sound.play('error'); }
  if (host) { servers(); prompt(); }
}
// Is this folder one that Rojo sends to Studio? Then the files are what to change, not the scripts in Studio.
async function look() {
  const r = api.folder(); if (!r || rojo[r] !== undefined) return; rojo[r] = false;
  const m = await ask('code', { op: 'stat', paths: [r + '\\default.project.json'] }, { reply: 'codeDone', wait: 8000 }).catch(() => null); rojo[r] = !!m?.items?.[0]?.exists; if (rojo[r] && host) prompt();
}

// ---------------------------------------------------------------- the servers
const connect = (n) => { live[n] = { state: 'starting' }; send('mcp', { op: 'open', name: n }); servers(); };
function tick(s) { const o = S(), at = o.use.indexOf(s.name); o.chosen = true; if (at >= 0) o.use.splice(at, 1); else { o.use.push(s.name); if (stateOf(s.name) === 'off' && !s.problem) connect(s.name); } api.save(); sound.play('toggle'); servers(); prompt(); }
async function sign(s) { toast('Its own page opens. Sign in there, then come back.'); const m = await mcp.signIn(s.name).catch((e) => ({ ok: false, text: e.message })); toast(m.text || 'Signed in', m.ok ? 'good' : 'bad'); if (m.ok) { s.signedIn = true; connect(s.name); } }
async function give(s, who = 'claude') { const m = await mcp.query('claudeSetup', { op: 'give', name: s.name, who }, 'claudeSetup', 40000).catch((e) => ({ ok: false, text: e.message })); toast(m.text || (m.ok ? `${who === 'codex' ? 'Codex' : 'Claude Code'} can use it now` : 'That did not work'), m.ok ? 'good' : 'bad', m.ok || m.installed !== false ? undefined : who === 'codex' ? { label: 'Install Codex', run: () => codexNeed(() => give(s, 'codex')) } : { label: 'Connect Claude', run: () => connectClaude() }); if (m.ok) read(); }
function more(s, at) {
  const on = stateOf(s.name) !== 'off', web = s.kind !== 'stdio';
  menu(at, [{ icon: on ? 'x' : 'plug', label: on ? 'Disconnect' : 'Connect', off: !!s.problem && !on, run: () => (on ? send('mcp', { op: 'close', name: s.name }) : connect(s.name)) }, ...(web ? [{ icon: 'user', label: s.signedIn ? 'Sign in again' : 'Sign in', run: () => sign(s) }] : []), ...(knows(s) ? [] : [{ icon: 'bolt', label: 'Give it to Claude Code', sub: 'So Claude Code can use it too', run: () => give(s) }]), { icon: 'bolt', label: 'Give it to Codex', sub: 'So Codex can use it too', run: () => give(s, 'codex') }, '-', { icon: 'list', label: 'Try its tools', sub: 'In Agents', run: () => api.go('agents', { server: s.name }) }], { side: 'left' });
}
function servers() {
  const o = S(), box = $('.ca-s', host), rows = list.map((s) => {
    const st = stateOf(s.name), err = live[s.name]?.error || (st === 'off' && s.error) || s.problem || '', used = o.use.includes(s.name), n = toolsOf(s.name).length || s.tools;
    const say = st === 'starting' ? 'Connecting…' : st === 'on' ? `${fmt.plural(n || 0, 'tool')}${knows(s) ? '' : ', not in Claude Code yet'}` : err || (knows(s) ? 'Claude Code has it' : `From ${s.from}`);
    const r = el(`<div class="ca-r ${used ? 'on' : ''}"><button class="ca-t" role="checkbox" aria-checked="${used}" title="${esc(err || s.name)}"><i class="ca-c">${icon('check')}</i><i class="mc-dot" data-s="${st === 'off' && err ? 'bad' : st}"></i><span class="grow"><b class="cut">${esc(s.name)}</b><small class="${err && st === 'off' ? 'bad' : ''}">${esc(say)}</small></span></button></div>`);
    $('.ca-t', r).onclick = () => tick(s); if (st === 'off' && (live[s.name]?.signIn || /sign in/i.test(err))) r.append(button('Sign in', () => sign(s), { quiet: true })); r.append(iconButton('dots', 'Connect, sign in, give to Claude Code', (b) => more(s, b))); return r;
  });
  const acts = el('<div class="ca-a"></div>'); acts.append(button('Add a server', add, { quiet: true, ic: 'plus' }), button('Look again', read, { quiet: true, ic: 'reload' }));
  const top = $('.ca', host).scrollTop; box.replaceChildren(el('<h4>Tools it may use</h4>'), ...(rows.length ? rows : [el(`<p class="ca-n">${seen ? 'No MCP server on this PC yet. In Roblox Studio you switch one on under Assistant, in its MCP settings. Others you add here.' : 'Looking for MCP servers…'}</p>`)]), acts); $('.ca', host).scrollTop = top;
}
async function add() { const m = await import('./agents.js'), n = await m.editServer(null); if (n && host) { S().use.push(n); api.save(); await read(); connect(n); } }

// ---------------------------------------------------------------- what you want
function form() {
  const o = S(), box = $('.ca-w', host), k = () => KINDS.find((x) => x[0] === o.kind) || KINDS[0];
  box.replaceChildren(el('<h4>What should it do?</h4>'), el(`<div class="ca-k" role="radiogroup">${KINDS.map((x) => `<button role="radio" data-k="${x[0]}">${x[1]}</button>`).join('')}</div>`), el('<label class="field tall ca-x"><textarea rows="4" spellcheck="true" aria-label="What you want"></textarea></label>'), el('<div class="ca-ch"></div>'));
  const t = $('textarea', box), mark = () => { for (const b of box.querySelectorAll('[data-k]')) { b.classList.toggle('on', b.dataset.k === o.kind); b.setAttribute('aria-checked', b.dataset.k === o.kind); } t.placeholder = k()[2]; };
  for (const b of box.querySelectorAll('[data-k]')) b.onclick = () => { o.kind = b.dataset.k; api.save(); sound.play('pick'); mark(); prompt(); }; t.value = o.text || ''; t.oninput = () => { o.text = t.value; api.save(); prompt(); }; mark(); chips();
}
function chips() {
  const o = S(), box = $('.ca-ch', host), x = api.file(); if (!box) return;
  const c = (on, label, tip, run) => { const b = el(`<button class="ca-chip ${on ? 'on' : ''}" role="checkbox" aria-checked="${!!on}" title="${esc(tip)}">${esc(label)}</button>`); b.onclick = () => { run(); api.save(); sound.play('toggle'); chips(); prompt(); }; return b; };
  box.replaceChildren(...(x ? [c(o.file, x.name, 'Say which file this is about', () => { o.file = !o.file; }), ...(x.sel ? [c(o.pick, x.from === x.to ? `Line ${x.from}` : `Lines ${x.from} to ${x.to}`, 'Put the selected code in', () => { o.pick = !o.pick; })] : []), c(o.all, 'Its whole text', 'For an assistant that cannot read your folder', () => { o.all = !o.all; })] : [el('<span class="ca-n">Open a file, or select a few lines, and the prompt is about those.</span>')]));
}

// ---------------------------------------------------------------- the prompt
const line = (s, n = 130) => { const t = String(s || '').replace(/\s+/g, ' ').trim(), i = t.search(/[.!?](\s|$)/), a = i > 0 ? t.slice(0, i) : t; return a.length > n ? a.slice(0, n - 1).trimEnd() + '…' : a; };
// The tools worth naming: the ones you ticked, or else those that suit the job and the words you used.
function best(name) {
  const o = S(), all = toolsOf(name), own = all.filter((t) => o.tools[name]?.includes(t.name)); if (own.length) return own;
  const k = KINDS.find((x) => x[0] === o.kind) || KINDS[0], words = (o.text || '').toLowerCase().match(/[a-z]{4,}/g) || [], still = o.kind === 'explain' || o.kind === 'check';
  return all.map((t) => { const s = (t.name + ' ' + (t.title || '')).toLowerCase(), d = (t.description || '').toLowerCase(); return [t, (k[4].test(s) ? 3 : 0) + (k[4].test(d) ? 1 : 0) + Math.min(3, words.filter((w) => s.includes(w) || d.includes(w)).length) - (still && t.annotations?.destructiveHint ? 9 : 0)]; }).filter((x) => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x[0]);
}
function fence(text, lang) { let f = '```'; while (text.includes(f)) f += '`'; return `${f}${lang}\n${text.replace(/\n+$/, '')}\n${f}`; }
function compose() {
  const o = S(), k = KINDS.find((x) => x[0] === o.kind) || KINDS[0], x = api.file(), out = [], want = (o.text || '').trim(), r = api.folder(), used = o.use.filter((n) => srv(n)), studio = used.find((n) => STUDIO.test(n));
  out.push(want ? `${k[3]}\n${want}` : `${k[3]} ${x ? 'the code named below.' : '…'}`);
  const at = []; if (r) at.push(`The project is in ${r}.`); if (x && o.file) at.push(`This is about ${x.path}${x.sel && o.pick ? `, ${x.from === x.to ? `line ${x.from}` : `lines ${x.from} to ${x.to}`}` : ''}.`); if (at.length) out.push(at.join(' '));
  if (x && x.sel && o.pick) out.push(`The selected code:\n${fence(x.sel, x.lang)}`); if (x && o.all) out.push(`All of ${x.name}:\n${fence(x.text, x.lang)}`);
  if (used.length) out.push(`You have ${used.length === 1 ? 'this MCP server' : 'these MCP servers'}. Use ${used.length === 1 ? 'it' : 'them'} where it helps instead of guessing:\n` + used.map((n) => { const t = best(n); return `- ${n}${t.length ? `. Useful here: ${t.map((y) => `${y.name}${y.description ? ` (${line(y.description)})` : ''}`).join('; ')}.` : ': look at which tools it has first.'}`; }).join('\n'));
  if (studio && rojo[r]) out.push(`Rojo sends the files of this folder into Studio. So change the files, not the scripts inside Studio, and use ${studio} to look at the place${o.kind === 'explain' ? '.' : ' and to check the result.'}`);
  out.push([k[5], used.length ? 'If a server does not answer, say so; do not make up what it would have said.' : '', o.kind === 'explain' || o.kind === 'check' ? '' : 'At the end, say which files you changed and how you checked them.'].filter(Boolean).join(' ')); return out.join('\n\n');
}
function prompt() {
  if (!host) return; const o = S(), box = $('.ca-p', host);
  if (!box.firstChild) {
    box.append(el('<div class="ca-tl"></div>'), el('<h4>The prompt</h4>'), el('<label class="field tall ca-x ca-out"><textarea rows="13" spellcheck="false" aria-label="The prompt"></textarea></label>'), el('<div class="ca-a ca-go"></div>'));
    const t = $('textarea', box); t.oninput = () => { edited = t.value; back.hidden = false; };
    const back = button('Write it again', () => { edited = null; prompt(); }, { quiet: true, ic: 'reload', tip: 'Forget what you changed in the text' }); back.classList.add('ca-back');
    $('.ca-go', box).append(button('Start Claude Code', start, { main: true, ic: 'term', tip: 'In this folder, with this prompt' }), button('Start Codex', async () => { if (ready() && (await api.saved())) codexNeed(() => hand('codex')); }, { ic: 'term', tip: 'OpenAI\u2019s agent, in this folder, with this prompt' }), button('Open in Claude', () => hand('claude-app'), { quiet: true, ic: 'out' }), button('Copy', () => { if (!ready()) return; send('copyText', { text: text() }); toast('Copied', 'good'); }, { quiet: true, ic: 'copy' }), back);
  }
  const t = $('textarea', box); if (edited === null) { const top = t.scrollTop; t.value = compose(); t.scrollTop = top; } $('.ca-back', box).hidden = edited === null; extras(o, $('.ca-tl', box));
}
// Tools of the ticked servers, to insist on one, and the prompts a server brings along itself.
const wide = new Set();
function extras(o, box) {
  const parts = []; for (const n of o.use) {
    const all = toolsOf(n), ps = live[n]?.state === 'on' ? live[n].prompts || [] : []; if (!all.length && !ps.length) continue; const own = (o.tools[n] || []).filter((x) => all.some((t) => t.name === x)), auto = best(n).map((t) => t.name), show = wide.has(n) ? all : all.filter((t) => auto.includes(t.name));
    const d = el(`<div class="ca-g"><h4>${esc(n)}<small>${own.length ? 'your choice' : 'chosen for this job'}</small></h4><div class="ca-ch"></div></div>`), c = $('.ca-ch', d);
    for (const t of show) { const b = el(`<button class="ca-chip mono ${auto.includes(t.name) ? 'on' : ''}" title="${esc(line(t.description, 200))}">${esc(t.name)}</button>`); b.onclick = () => { const l = own.length ? own : [...auto]; o.tools[n] = l.includes(t.name) ? l.filter((x) => x !== t.name) : [...l, t.name]; api.save(); sound.play('toggle'); prompt(); }; c.append(b); }
    if (all.length > auto.length || wide.has(n)) { const b = el(`<button class="ca-chip more">${wide.has(n) ? 'Fewer' : `All ${all.length}`}</button>`); b.onclick = () => { wide.has(n) ? wide.delete(n) : wide.add(n); prompt(); }; c.append(b); }
    if (own.length) { const b = el('<button class="ca-chip more">Choose for me</button>'); b.onclick = () => { delete o.tools[n]; api.save(); prompt(); }; c.append(b); }
    for (const p of ps) { const b = el(`<button class="ca-chip pr" title="${esc(line(p.description, 200) || 'A prompt this server brings along')}">${icon('chat')}${esc(p.title || p.name)}</button>`); b.onclick = () => ready1(n, p); c.append(b); } parts.push(d);
  } box.replaceChildren(...parts);
}
async function ready1(n, p) {
  let args = {}; if (p.arguments?.length) { const v = await question({ title: p.title || p.name, text: p.description || '', ok: 'Put it in', fields: p.arguments.map((a) => ({ key: a.name, label: a.title || a.name, hint: a.description || '', need: !!a.required })) }); if (!v) return; for (const a of p.arguments) if (v[a.name]) args[a.name] = v[a.name]; }
  const m = await mcp.query('mcp', { op: 'prompt', name: n, prompt: p.name, args }, 'mcpResult', 60000).catch((e) => ({ ok: false, text: e.message })); if (!m.ok || !m.text) return toast(m.text || 'It sent nothing', 'bad'); edited = m.text; if (host) { $('.ca-out textarea', host).value = edited; prompt(); $('.ca-out', host).scrollIntoView({ block: 'nearest' }); }
}

// ---------------------------------------------------------------- handing it over
const text = () => $('.ca-out textarea', host).value;
function ready() { if (edited !== null ? edited.trim() : (S().text || '').trim() || api.file()) return true; toast('Write what you want first.', 'bad'); sound.play('error'); $('.ca-w textarea', host).focus(); return false; }
async function hand(agent) {
  if (!ready()) return; const m = await mcp.query('agentStart', { agent, model: '', effort: '', folder: api.folder() || '', mcp: S().use, command: '', brief: text(), name: 'Code' }, 'agentStarted').catch((e) => ({ ok: false, text: e.message }));
  sound.play(m.ok ? 'open' : 'error'); toast(m.text || (m.ok ? 'Started' : 'It didn’t start'), m.ok ? 'good' : 'bad', m.get ? { label: 'Connect Claude', run: () => connectClaude() } : undefined);
}
async function start() {
  if (!ready()) return; if (!(await api.saved())) return;
  const lacks = S().use.map(srv).filter((s) => s && !knows(s));
  if (lacks.length) { const v = await question({ title: lacks.length === 1 ? `Claude Code does not have ${lacks[0].name}` : 'Claude Code does not have all of these', text: `${lacks.map((s) => s.name).join(', ')} ${lacks.length === 1 ? 'is' : 'are'} set up for another program. Claude Code can only use its own servers.`, ok: 'Give it to Claude Code', also: { label: 'Start without' } }); if (!v) return; if (v === true) for (const s of lacks) await give(s); }
  need('Anthropic.ClaudeCode', 'Claude Code takes your prompt and works in this folder. The Claude app can open it too, in its Code tab.', () => hand('claude-code'), { done: 'Start Claude Code', instead: ['Use the Claude app', () => hand('claude-app')] });
}
