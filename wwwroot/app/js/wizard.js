// The installer that comes up when something is missing: pick, watch it install, done. And "Connect Claude": the program,
// your sign-in, and the tools it may use, one step after the other. The installing itself is the same as in Extras,
// Install tools (sections/tools.js); Claude Code's own command does the signing in (MainForm.People.cs, ClaudeSetup).
import { ask } from './host.js';
import { sound } from './sound.js';
import { $, $$, el, esc, fmt, icon, layer, toast, button } from './ui.js';
import { TOOLS, ALL, there, get, look, known, watchTools, stateOf } from './sections/tools.js';

const styles = () => { if (!$('link[href$="css/wizard.css"]')) document.head.append(el('<link rel="stylesheet" href="css/wizard.css">')); };
const find = (id) => ALL.find((t) => t[0] === id);

// A window with steps on the left, their orb filling as they are done.
function shell(title, steps, onClose) {
  styles(); const node = el(`<div class="veil wz-veil"><section class="wz" role="dialog" aria-label="${esc(title)}"><aside><div class="wz-orb" aria-hidden="true"><i></i><i></i><i></i><b></b></div><h2>${esc(title)}</h2><ol>${steps.map((s) => `<li><i></i>${esc(s)}</li>`).join('')}</ol></aside><div class="wz-main"><div class="wz-body scroll"></div><footer></footer></div></section></div>`);
  const l = layer(node, { onClose, action: (a) => { if (a !== 'back') return false; sound.play('back'); l.close(); return true; } }); sound.play('open');
  return { l, node, body: $('.wz-body', node), foot: $('footer', node), at(i, part = 0) { $$('li', node).forEach((n, k) => { n.classList.toggle('on', k === i); n.classList.toggle('done', k < i); }); $('.wz-orb', node).style.setProperty('--p', Math.min(1, (i + part) / Math.max(1, steps.length - 1))); }, busy(v) { node.classList.toggle('busy', !!v); } };
}

// ids: the programs wanted (ticked). why: one sentence about what asked for them. then: runs when all of them are there.
export function setup(ids = [], { title = 'Install tools', why = '', then, done = 'Done', instead } = {}) {
  let step = 0, all = !ids.length, off = () => {}, finished = false; const want = new Set(ids.filter((id) => find(id) && !there(find(id)))), picked = new Set();
  const w = shell(title, ['Choose', 'Install', 'Ready'], () => off()), rows = () => (all ? TOOLS : [['', '', ids.map(find).filter(Boolean)]]);
  if (!known()) look();
  const pick = () => {
    w.at(0); const top = w.body.scrollTop, k = document.activeElement?.dataset?.id; w.body.replaceChildren(el(`<header><h3>What should be installed?</h3><p>${esc(why || 'Windows gets each one from its maker. Nothing starts before you press Install.')}</p></header>`));
    for (const [head, , list] of rows()) {
      if (head) w.body.append(el(`<h4>${esc(head)}</h4>`));
      for (const t of list) {
        const has = there(t), b = el(`<button class="wz-r ${has ? 'has' : want.has(t[0]) ? 'on' : ''}" data-id="${esc(t[0])}" role="checkbox" aria-checked="${has || want.has(t[0])}" ${has ? 'disabled' : ''}><i>${icon('check')}</i><span><b>${esc(t[1])}</b><small>${esc(t[2])}</small></span><em>${has ? 'Installed' : esc(t[3])}</em></button>`);
        b.onclick = () => { want.has(t[0]) ? want.delete(t[0]) : want.add(t[0]); sound.play('pick'); pick(); }; w.body.append(b);
      }
    }
    w.body.scrollTop = top; if (k) $(`[data-id="${CSS.escape(k)}"]`, w.body)?.focus({ preventScroll: true });
    const n = [...want].filter((id) => !there(find(id))).length, go = button(n ? `Install ${fmt.plural(n, 'program')}` : 'Install', () => { picked.clear(); for (const id of want) if (!there(find(id))) { picked.add(id); get(find(id)); } step = 1; draw(); }, { main: true, ic: 'download' }); go.disabled = !n;
    w.foot.replaceChildren(go, ...(all ? [] : [button('Show everything', () => { all = true; pick(); }, { quiet: true })]), ...(instead ? [button(instead[0], () => { w.l.close(); instead[1](); }, { quiet: true })] : []), button('Not now', () => w.l.close(), { quiet: true })); if (n) w.foot.prepend(el('<p>By installing you accept each maker\u2019s terms. Windows may ask for your permission.</p>'));
  };
  const work = () => {
    const l = [...picked].map(find), over = l.filter((t) => there(t) || stateOf(t[0])?.s === 'failed').length; w.at(1, l.length ? over / l.length : 0); w.busy(over < l.length);
    if (over === l.length) { step = 2; return end(); }
    w.body.replaceChildren(el(`<header><h3>Installing</h3><p>${over} of ${l.length} done. You can close this window and carry on; it goes on by itself.</p></header>`), ...l.map((t) => { const s = stateOf(t[0]), on = there(t); return el(`<div class="wz-r still ${on ? 'has' : s?.s || ''}"><i>${on ? icon('check') : ''}</i><span><b>${esc(t[1])}</b><small>${on ? 'Installed' : s?.s === 'busy' ? 'Windows is downloading and installing it' : s?.s === 'failed' ? esc(s.note || 'It could not be installed') : 'Next in line'}</small></span></div>`); }));
    w.foot.replaceChildren(button('Carry on in the background', () => w.l.close(), { quiet: true }));
  };
  const end = () => {
    w.busy(false); w.at(2); const l = [...picked].map(find), bad = l.filter((t) => !there(t)), need = ids.map(find).filter((t) => t && !there(t));
    if (!finished) { finished = true; sound.play(bad.length ? 'error' : 'star'); }
    w.body.replaceChildren(el(`<header><h3>${bad.length ? (bad.length === l.length ? 'That did not work' : 'Almost everything is ready') : 'Everything is ready'}</h3><p>${bad.length ? 'Trying again often helps. Sometimes Windows wants you to say yes to its question, or a restart first.' : 'skyvaint found the new programs already. Terminals that were open need opening again.'}</p></header>`), ...l.map((t) => el(`<div class="wz-r still ${there(t) ? 'has' : 'failed'}"><i>${there(t) ? icon('check') : ''}</i><span><b>${esc(t[1])}</b><small class="sel">${there(t) ? 'Installed' : esc(stateOf(t[0])?.note || 'winget could not install it.')}</small></span></div>`)));
    w.foot.replaceChildren(...(bad.length ? [button('Try again', () => { finished = false; picked.clear(); bad.forEach((t) => { picked.add(t[0]); get(t); }); step = 1; draw(); }, { main: true, ic: 'reload' })] : []), button(need.length || !then ? 'Close' : done, () => { w.l.close(); if (!need.length) then?.(); }, { main: !bad.length }));
  };
  const draw = () => { if (!w.node.isConnected) return; step === 0 ? pick() : step === 1 ? work() : end(); }; off = watchTools(draw); draw(); return w.l;
}

// Runs `then` when the program is there; otherwise the installer comes up and `then` runs after it.
export async function need(id, why, then, extra = {}) {
  const t = find(id); if (!t) return then(); if (!there(t)) { look(); await new Promise((ok) => { const off = watchTools(() => { off(); ok(); }); setTimeout(() => { off(); ok(); }, 2500); }); }
  if (there(t)) return then(); setup([id], { title: `${t[1]} is missing`, why, then, ...extra });
}
export const codexNeed = (go) => need('OpenAI.Codex', 'Codex is OpenAI\u2019s coding agent. It runs in a terminal window and asks you to sign in with ChatGPT the first time.', go, { done: 'Start Codex' });
// The program an error message asks for ("… needs Node.js …"), as a winget id.
const ASKS = { 'Node.js': 'OpenJS.NodeJS.LTS', uv: 'astral-sh.uv', Python: 'Python.Python.3.13', 'Docker Desktop': 'Docker.DockerDesktop', Bun: 'Oven-sh.Bun', Deno: 'DenoLand.Deno' };
export const missing = (text) => { const k = Object.keys(ASKS).find((x) => String(text || '').includes('needs ' + x)); return k ? { name: k, id: ASKS[k] } : null; };

// ================================================================ Connect Claude
const RT = 'https://roterminal.co/mcp';
export function connectClaude(then) {
  let s = null, poll = 0, asking = 0; const w = shell('Connect Claude', ['Claude Code', 'Sign in', 'Its tools', 'Ready'], () => { clearInterval(poll); clearInterval(waiting); off(); });
  const claude = (op, d = {}, wait = 40000) => ask('claudeSetup', { op, ...d }, { wait }).catch((e) => ({ ok: false, text: e.message }));
  const read = async () => { const me = ++asking, m = await claude('state'); if (me !== asking || !w.node.isConnected) return; const was = s; s = m; if (!was || was.installed !== m.installed || was.signedIn !== m.signedIn) { if (m.signedIn && was && !was.signedIn) { sound.play('star'); toast('Claude Code is signed in', 'good'); clearInterval(poll); } draw(); } if (!m.installed && !waiting) waiting = setInterval(() => { if (!s?.installed) read(); else { clearInterval(waiting); waiting = 0; } }, 4000); };
  let waiting = 0, at = -1, skipped = 0; const t = find('Anthropic.ClaudeCode');
  const page = (h, p, ...x) => w.body.replaceChildren(el(`<header><h3>${esc(h)}</h3><p>${esc(p)}</p></header>`), ...x);
  const draw = () => {
    if (!w.node.isConnected) return; w.busy(false);
    if (!s) { w.at(0); page('Looking for Claude Code', 'One moment.'); w.foot.replaceChildren(); return; }
    if (!s.installed) {
      at = 0; const st = stateOf(t[0]); w.at(0, st?.s === 'busy' ? 0.5 : 0); w.busy(st?.s === 'busy' || st?.s === 'waiting');
      page(st?.s === 'busy' || st?.s === 'waiting' ? 'Installing Claude Code' : 'Claude Code is not on this PC', st?.s === 'failed' ? st.note || 'Windows could not install it. Try again.' : s.app ? 'You have the Claude app, and it can stay open. This is a separate part of Claude that skyvaint starts for you: it works in your folders and uses your MCP servers. This page notices by itself once it is there.' : 'It is the program that lets Claude work in your folders and use your MCP servers. Without it, Start Claude Code has nothing to start. It comes from Anthropic, through Windows\u2019 own installer.');
      w.foot.replaceChildren(...(st?.s === 'busy' || st?.s === 'waiting' ? [] : [button(st?.s === 'failed' ? 'Try again' : 'Install Claude Code', () => { get(t); draw(); }, { main: true, ic: 'download' })]), button('Look again', () => read(), { quiet: true, ic: 'reload' })); return;
    }
    if (!s.signedIn && !skipped) {
      if (at !== 1) at = 1; w.at(1); page('Sign in to Claude', 'A small black window opens and sends you to Claude\u2019s own page in your browser. Sign in there and say yes. skyvaint never sees your password; this step moves on by itself.', ...(s.version ? [el(`<p class="wz-say">Claude Code ${esc(s.version)} is installed.</p>`)] : []));
      w.foot.replaceChildren(button('Sign in', async () => { const m = await claude('login'); if (!m.ok) return toast(m.text, 'bad'); w.busy(true); clearInterval(poll); poll = setInterval(read, 4000); }, { main: true, ic: 'user' }), button('I am signed in already', () => { skipped = 1; draw(); }, { quiet: true })); return;
    }
    if (at < 3) {
      at = 2; w.at(2); const r = el(`<div class="wz-r still ${s.rt ? 'has' : ''}"><i>${s.rt ? icon('check') : ''}</i><span><b>RoTerminal</b><small>${s.rt ? 'Claude Code knows it' : 'Real numbers about Roblox games: players, history, charts.'}</small></span></div>`);
      if (!s.rt) r.append(button('Add', async () => { const m = await claude('add', { name: 'roterminal', url: RT }); toast(m.text, m.ok ? 'good' : 'bad'); if (m.ok) { s.rt = true; draw(); } }, { ic: 'plug' })); else r.append(button('Sign in to it', async () => { const m = await claude('mcpLogin', { name: 'roterminal' }); if (!m.ok) toast(m.text, 'bad'); }, { ic: 'user', quiet: true }));
      page('What Claude may use', 'Tools beside your files. Each one is yours to add, and to take away again.', r, el('<div class="wz-r still"><i></i><span><b>Roblox Studio</b><small>Switched on in Studio itself: Assistant, then its MCP settings. Claude Code finds it from there.</small></span></div>'));
      w.foot.replaceChildren(button('Next', () => { at = 3; draw(); }, { main: true })); return;
    }
    w.at(3); page('Claude is ready', 'Start Claude Code now opens it with your task, in the folder you choose.'); w.foot.replaceChildren(button(then ? 'Carry on' : 'Close', () => { w.l.close(); then?.(); }, { main: true }));
  };
  const off = watchTools(() => { if (s && !s.installed) { if (there(t)) read(); draw(); } }); draw(); read(); return w.l;
}
