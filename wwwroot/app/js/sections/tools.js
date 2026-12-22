// Extras, Install tools: every program skyvaint, Claude and the MCP servers work with, one press each. winget (Windows'
// own app installer) gets them from their makers; the shell runs it (MainForm.Install.cs), one at a time. Nothing is
// installed until you press, and the long way (all that is missing) shows the list first.
import { app } from '../main.js';
import { send, on } from '../host.js';
import { sound } from '../sound.js';
import { $, $$, el, esc, fmt, icon, toast, button } from '../ui.js';

// winget id, name, what it is for, who makes it, the command that proves it is there (when it has one), and `star` for the
// ones "Install what's missing" takes along.
export const TOOLS = [
  ['For Claude and its tools', 'What Claude Code and the MCP servers in Work, Agents run on.', [
    ['OpenJS.NodeJS.LTS', 'Node.js', 'Most MCP servers start with it, Discord\u2019s too.', 'OpenJS', 'node', 1],
    ['astral-sh.uv', 'uv', 'Starts the MCP servers written in Python, like Blender\u2019s.', 'Astral', 'uv', 1],
    ['Docker.DockerDesktop', 'Docker Desktop', 'For the few MCP servers that come in a container.', 'Docker', 'docker', 0],
    ['Oven-sh.Bun', 'Bun', 'Another way to run JavaScript; some servers ask for it.', 'Oven', 'bun', 0],
    ['DenoLand.Deno', 'Deno', 'The same, from the maker of Node.js.', 'Deno', 'deno', 0],
    ['Python.Python.3.13', 'Python', 'For scripts, and tools that need it.', 'Python Software Foundation', 'python', 0],
    ['Anthropic.ClaudeCode', 'Claude Code', 'Claude in a terminal, working in your folder. \u201cStart Claude Code\u201d uses it.', 'Anthropic', 'claude', 1],
    ['OpenAI.Codex', 'Codex', 'OpenAI\u2019s coding agent in a terminal, working in your folder.', 'OpenAI', 'codex', 0],
    ['Anthropic.Claude', 'Claude', 'The Claude app, with chat and a Code tab.', 'Anthropic', 'claudeapp', 1],
  ]],
  ['Making Roblox games', 'Your place, your code, and keeping both safe.', [
    ['Roblox.RobloxStudio', 'Roblox Studio', 'Where places are built. Its MCP server lets Claude work in the open place.', 'Roblox', '', 1],
    ['Microsoft.VisualStudioCode', 'VS Code', 'The code editor skyvaint opens folders in.', 'Microsoft', 'code', 1],
    ['Rojo.Rojo', 'Rojo', 'Puts files from your editor into Studio while you type.', 'Rojo', 'rojo', 1],
    ['JohnnyMorganz.StyLua', 'StyLua', 'Tidies Luau code the same way every time.', 'JohnnyMorganz', 'stylua', 0],
    ['Git.Git', 'Git', 'Every version of your code, kept.', 'The Git community', 'git', 1],
    ['GitHub.cli', 'GitHub CLI', 'GitHub from a terminal. Claude Code uses it for pull requests.', 'GitHub', 'gh', 0],
    ['GitHub.GitHubDesktop', 'GitHub Desktop', 'The same with buttons.', 'GitHub', '', 0],
  ]],
  ['Pictures, sound and video', 'For icons, thumbnails, models and trailers.', [
    ['BlenderFoundation.Blender', 'Blender', '3D models and animation. Its MCP server needs it open.', 'Blender Foundation', 'blender', 0],
    ['GIMP.GIMP.3', 'GIMP', 'Edits pictures.', 'The GIMP team', '', 0],
    ['Figma.Figma', 'Figma', 'Designs screens before you build them.', 'Figma', '', 0],
    ['Audacity.Audacity', 'Audacity', 'Cuts and cleans sounds.', 'Audacity', '', 0],
    ['OBSProject.OBSStudio', 'OBS Studio', 'Records your screen and streams.', 'OBS Project', '', 0],
    ['Gyan.FFmpeg', 'FFmpeg', 'Turns any video or sound file into another kind.', 'Gyan', 'ffmpeg', 0],
  ]],
  ['Playing', 'What the Games and Console pages start.', [
    ['Roblox.Roblox', 'Roblox', 'The player itself.', 'Roblox', '', 0],
    ['Valve.Steam', 'Steam', 'Its games show up in Games by themselves.', 'Valve', '', 0],
    ['EpicGames.EpicGamesLauncher', 'Epic Games', 'The same for Epic.', 'Epic Games', '', 0],
    ['Discord.Discord', 'Discord', 'Shows friends what you play (Extras, Discord).', 'Discord', '', 0],
    ['PCSX2Team.PCSX2', 'PCSX2', 'Plays PlayStation 2 discs you own in Console. It needs the BIOS of your own console.', 'PCSX2 team', '', 0],
    ['DolphinEmulator.Dolphin', 'Dolphin', 'Plays GameCube and Wii discs you own.', 'Dolphin team', '', 0],
    ['Parsec.Parsec', 'Parsec', 'Lets a friend see your screen and play along (Console, With friends).', 'Parsec', '', 0],
    ['OpenRGB.OpenRGB', 'OpenRGB', 'Lets Extras, Lights colour your keyboard, mouse and case.', 'OpenRGB', '', 0],
  ]],
];
export const ALL = TOOLS.flatMap((g) => g[2]);

let ids = null, have = new Set(), error = '', asked = 0;
const state = new Map(); // id: { s: 'waiting' | 'busy' | 'done' | 'failed', note }
let redraw = () => {};
const watchers = new Set(), tell = () => { redraw(); for (const w of [...watchers]) w(); };
export const watchTools = (f) => { watchers.add(f); return () => watchers.delete(f); }, known = () => ids !== null, stateOf = (id) => state.get(id);
export const there = (t) => state.get(t[0])?.s === 'done' || (ids || []).some((i) => i.toLowerCase() === t[0].toLowerCase()) || (t[4] && have.has(t[4]));
const working = () => [...state.values()].filter((x) => x.s === 'busy' || x.s === 'waiting').length;

on('installHave', (m) => { have = new Set(m.have || []); tell(); });
on('installList', (m) => { ids = m.ids || []; error = m.error || ''; for (const b of m.busy || []) if (!state.has(b)) state.set(b, { s: 'busy' }); tell(); });
on('installState', (m) => {
  state.set(m.id, { s: m.state, note: m.note || '' }); const t = ALL.find((x) => x[0] === m.id); if (!t) return;
  if (m.state === 'done') { sound.play('star'); toast(`${t[1]} is installed`, 'good'); if (!working()) look(); }
  if (m.state === 'failed') toast(`${t[1]} was not installed`, 'bad'); tell();
});
export function look() { asked = Date.now(); send('installList', { look: ALL.map((t) => t[4]).filter(Boolean) }); }
export function get(t) { state.set(t[0], { s: 'waiting' }); send('installApp', { id: t[0] }); }

export function installView(box, header, again) {
  redraw = () => { if (box.isConnected) again(); };
  if (Date.now() - asked > 60e3 && !working()) look();
  const known = ids !== null, missing = ALL.filter((t) => t[5] && !there(t) && !['busy', 'waiting'].includes(state.get(t[0])?.s)), n = ALL.filter(there).length, w = working();
  header(box, 'install', {
    state: w ? `Installing. ${fmt.plural(w, 'program')} to go. Windows may ask for your permission.` : known ? `${n} of ${ALL.length} are on this PC.` : 'Looking at what this PC has\u2026',
    main: missing.length && known ? button(`Install the ${missing.length} you need`, () => import('../wizard.js').then((w) => w.setup(missing.map((t) => t[0]), { title: 'Install what you need' })), { main: true, ic: 'download', tip: 'The ones Claude, the MCP servers and Roblox work need' }) : null,
    items: [{ icon: 'reload', label: 'Look again', run: () => { ids = null; look(); again(); } }],
  });
  if (error) box.append(el(`<p class="tl-err">${icon('alert')}<span>${esc(error)}</span></p>`));
  let k = 0;
  for (const [head, sub, list] of TOOLS) {
    const s = el(`<section class="tl"><h3 class="group">${esc(head)}</h3><p class="note">${esc(sub)}</p><div class="tl-l"></div></section>`), l = $('.tl-l', s);
    for (const t of list) {
      const [id, name, why, by] = t, st = state.get(id), on = there(t), r = el(`<div class="tl-r ${on ? 'on' : ''} ${st?.s || ''}" style="--i:${Math.min(k++, 14)}"><i class="tl-dot" aria-hidden="true">${on ? icon('check') : ''}</i><span class="grow"><b>${esc(name)}</b><small>${esc(why)}</small>${st?.s === 'failed' && !on ? `<small class="bad sel">${esc(st.note || 'winget could not install it.')}</small>` : ''}</span><span class="tl-by">${esc(by)}</span><span class="tl-c"></span></div>`), c = $('.tl-c', r);
      if (on) c.append(el('<span class="good">Installed</span>')); else if (st?.s === 'busy') c.append(el('<span class="dim">Installing\u2026</span>')); else if (st?.s === 'waiting') c.append(el('<span class="dim">Next in line</span>'));
      else { const b = button(st?.s === 'failed' ? 'Try again' : 'Install', () => { get(t); again(); }, { ic: 'download', quiet: !t[5] }); b.dataset.k = 'get-' + id; b.setAttribute('aria-label', 'Install ' + name); c.append(b); }
      l.append(r);
    }
    box.append(s);
  }
  box.append(el('<h3 class="group">After installing</h3>'), el('<p class="note">A new program is found right away; only terminals that are open already have to be opened again.</p>'));
  const next = el('<div class="tl-next"></div>'); next.append(button('Switch on MCP servers', () => app.go('work', 'agents'), { quiet: true, ic: 'plug' }), button('Work with Claude', () => app.go('work', 'ai'), { quiet: true, ic: 'wand' })); box.append(next);
}
