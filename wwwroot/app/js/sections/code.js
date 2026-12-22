// Code: an editor for the folders you work in. Folders on the left, files in tabs, the shape of the file on the right.
// The text is a plain textarea (so typing, selecting, IME and the clipboard are the browser's own) with the colours
// drawn underneath it, only for the lines in view, so a file of any length costs as much as one screen.
// It writes through the shell (MainForm.Code.cs), only inside the folders listed in Work, and deletes to the Recycle Bin.
import { send, ask, on } from '../host.js';
import { tokens, langOf, langName, outline, commentOf } from '../highlight.js';
import * as M from '../work-model.js';
import { store, save } from '../store.js';
import { sound } from '../sound.js';
import * as ai from './code-ai.js';
import { $, $$, el, esc, fmt, icon, menu, toast, iconButton, button, debounce, layer, rem, question, confirm } from '../ui.js';

// ---------------------------------------------------------------------------------------------------------------
// State. Tabs live in the module, so leaving Code and coming back (or another Work view) keeps them, edits included.
let box = null, f = null, ui = {}, cur = null, poll = 0, focusOff = null;
const tabs = [], tree = new Map(), PADT = 8, PADL = 14, MAXTABS = 14;
let lh = 21, cw = 8, names = null, sel = '', fresh = '', restored = false, outlineOn = true;
const find = { open: false, q: '', rep: '', case: false, re: false, word: false, hits: [], at: -1, ver: -1, err: '' };
const st = () => ((store.own.work ||= {}).code ||= { tabs: [], cur: '', open: [], outline: true });

const SEP = '\\';
const base = (p) => p.split(/[\\/]/).filter(Boolean).pop() || p;
const parent = (p) => { const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')); return i > 0 ? p.slice(0, i) : p; };
const join = (d, n) => d.replace(/[\\/]+$/, '') + SEP + n.replace(/^[\\/]+/, '').replace(/\//g, SEP);
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const under = (p, dir) => same(p, dir) || p.toLowerCase().startsWith(dir.toLowerCase().replace(/[\\/]+$/, '') + SEP);
export const roots = () => { const w = M.W() || {}, l = [...(w.folders || []), ...(w.projects || []).map((p) => p.folder).filter(Boolean)]; return [...new Map(l.map((x) => [x.replace(/[\\/]+$/, '').toLowerCase(), x.replace(/[\\/]+$/, '')])).values()]; };
const rootOf = (p) => roots().filter((r) => under(p, r)).sort((a, b) => b.length - a.length)[0] || '';
const rel = (p) => { const r = rootOf(p); return r ? base(r) + p.slice(r.length) : p; };
const dirty = (x) => x.gone || x.ta.value !== x.saved || x.eol !== x.savedEol || x.enc !== x.savedEnc;
const kindOf = (p) => { const n = base(p).toLowerCase(); if (/\.server\.luau?$/.test(n)) return 'server'; if (/\.client\.luau?$/.test(n)) return 'client'; if (/\.luau?$/.test(n)) return 'module'; return ''; };
const BADGE = { server: 'S', client: 'C', module: 'M', js: 'JS', json: '{}', jsonc: '{}', cs: 'C#', py: 'PY', md: 'MD', toml: 'TM', yaml: 'YM', ini: 'IN', css: '#', html: '<>', sh: '$', sql: 'SQ', c: 'C', text: '·' };
const badge = (p) => { const k = kindOf(p), l = langOf(p), ts = /\.tsx?$/i.test(p); return `<i class="ce-ft ${k || l}${ts ? ' ts' : ''}" aria-hidden="true">${ts ? 'TS' : BADGE[k || l] || '·'}</i>`; };
const ENC = { utf8: 'UTF-8', utf8bom: 'UTF-8 with BOM', utf16le: 'UTF-16 LE', utf16be: 'UTF-16 BE' };

// ---------------------------------------------------------------------------------------------------------------
// The view. work.js calls open(body, frame, args), close(), raw(e), action(a), hints().
const code = {
  async open(body, frame, { path, line, panel } = {}) {
    if (!$('link[href="css/code.css"]')) document.head.append(el('<link rel="stylesheet" href="css/code.css">'));
    f = frame; outlineOn = st().outline !== false;
    box = el(`<div class="ce">
      <aside class="ce-side" aria-label="Files"><div class="ce-sh"><span class="grow">Explorer</span></div><div class="ce-tree" role="tree"></div></aside>
      <section class="ce-main">
        <div class="ce-tabs" role="tablist"></div>
        <div class="ce-find" hidden></div>
        <div class="ce-pane">
          <div class="ce-gut" aria-hidden="true"><div class="ce-gl"></div></div>
          <div class="ce-view"><div class="ce-curl"></div><div class="ce-hl" aria-hidden="true"></div><div class="ce-tas"></div></div>
          <div class="ce-welcome" hidden></div>
        </div>
        <div class="ce-status"></div>
      </section>
      <aside class="ce-out" aria-label="Outline"></aside><aside class="ce-ai" aria-label="MCP and prompts" hidden></aside></div>`);
    body.append(box);
    ui = { side: $('.ce-side', box), sh: $('.ce-sh', box), tree: $('.ce-tree', box), tabs: $('.ce-tabs', box), find: $('.ce-find', box), pane: $('.ce-pane', box), gut: $('.ce-gut', box), gl: $('.ce-gl', box), view: $('.ce-view', box), curl: $('.ce-curl', box), hl: $('.ce-hl', box), tas: $('.ce-tas', box), welcome: $('.ce-welcome', box), status: $('.ce-status', box), out: $('.ce-out', box), ai: $('.ce-ai', box) };
    ui.sh.append(
      iconButton('plus', 'New file (Ctrl+N)', (b) => newMenu(b)),
      iconButton('folder', 'New folder', () => create(where(), 'folder')),
      iconButton('reload', 'Read the folders again', () => refresh()),
      iconButton('minus', 'Collapse all', () => { st().open = []; save(); drawTree(); }),
    );
    f.right.append(
      button('New', (b) => newMenu(b), { quiet: true, ic: 'plus', tip: 'Ctrl+N' }),
      iconButton('search', 'Go to a file (Ctrl+P)', () => quickOpen()),
      iconButton('list', 'Search every file (Ctrl+Shift+F)', inFiles),
      iconButton('out', 'Open in VS Code (Ctrl+E)', inCode),
      button('Add folder', addFolder, { quiet: true, ic: 'folder' }),
      button('MCP and prompts', togglePanel, { ic: 'plug', tip: 'Ctrl+Shift+M' }),
    );
    measure(); new ResizeObserver(() => { if (box?.isConnected) { measure(); paint(true); } }).observe(ui.pane);
    ui.gut.addEventListener('wheel', (e) => { if (cur) { cur.ta.scrollTop += e.deltaY; cur.ta.scrollLeft += e.deltaX; } }, { passive: true });
    ui.gut.addEventListener('pointerdown', gutterDown);
    for (const x of tabs) ui.tas.append(x.ta);
    for (const r of roots()) if (!st().open.includes(r.toLowerCase()) && !st().seen?.includes(r.toLowerCase())) { st().open.push(r.toLowerCase()); (st().seen ||= []).push(r.toLowerCase()); }
    drawTabs(); drawTree();
    if (!restored) { restored = true; await restore(); }
    if (!box) return;
    if (path) await openFile(path, line || 0); else if (cur && tabs.includes(cur)) show(cur); else if (tabs.length) show(tabs.find((x) => same(x.path, st().cur || '')) || tabs[0]); else welcome();
    if (st().ai?.open || panel) { st().ai ||= {}; st().ai.open = false; togglePanel(true); }
    poll = setInterval(() => { if (!document.hidden && cur) checkDisk([cur]); }, 4000);
    const back = () => { if (box && tabs.length) checkDisk(tabs); }; addEventListener('focus', back); focusOff = () => removeEventListener('focus', back);
  },
  close() {
    clearInterval(poll); focusOff?.(); focusOff = null; ai.close(); if (cur) keepView(cur); keepDrafts();
    const n = tabs.filter(dirty).length; if (n) toast(`${fmt.plural(n, 'file')} not saved yet. ${n > 1 ? 'They stay' : 'It stays'} open in Code until you save.`);
    box = null; ui = {};
  },
  raw(e) {
    if (!box) return false; const k = e.ctrlKey || e.metaKey, c = e.code, go = (fn) => { e.preventDefault(); fn(); return true; };
    if (k && c === 'KeyS') return go(() => (e.shiftKey ? saveAll() : cur && saveFile(cur)));
    if (k && c === 'KeyN') return go(() => (e.shiftKey ? create(where(), 'folder') : create(where(), 'file')));
    if (k && e.shiftKey && c === 'KeyF') return go(inFiles);
    if (k && e.shiftKey && c === 'KeyM') return go(togglePanel);
    if (k && c === 'KeyF') return go(() => openFind(false));
    if (k && c === 'KeyH') return go(() => openFind(true));
    if (k && c === 'KeyP') return go(() => quickOpen());
    if (k && c === 'KeyG') return go(() => quickOpen(':'));
    if (k && c === 'KeyE') return go(inCode);
    if (k && c === 'KeyW') return go(() => cur && closeTab(cur));
    if (k && c === 'Tab' && tabs.length > 1) return go(() => show(tabs[(tabs.indexOf(cur) + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length]));
    if (c === 'F3') return go(() => step(e.shiftKey ? -1 : 1));
    if (k && c === 'KeyB' && e.altKey) return go(toggleOutline);
    const n = document.activeElement?.closest?.('.ce-node');
    if (n && !k) { if (c === 'F2') return go(() => renameAt(n.dataset.p)); if (c === 'Delete') return go(() => removeAt(n.dataset.p)); }
    return false;
  },
  action(a) {
    if (!box) return false;
    if (a === 'back' && find.open) { closeFind(); return true; }
    if (a === 'back' && tabs.some(dirty)) { leave(); return true; }
    const n = document.activeElement?.closest?.('.ce-node');
    if (n && (a === 'left' || a === 'right')) {
      const p = n.dataset.p, isDir = n.classList.contains('dir'), on = isOpen(p);
      if (a === 'right' && isDir && !on) { toggle(p); return true; }
      if (a === 'left' && isDir && on) { toggle(p); return true; }
      if (a === 'left') { const up = $(`.ce-node[data-p="${CSS.escape(parent(p))}"]`, ui.tree); if (up && up !== n) up.focus(); return true; }
      return a === 'right';
    }
    return false;
  },
  hints: () => [['CTRL S', 'Save', () => cur && saveFile(cur)], ['CTRL N', 'New file', () => create(where(), 'file')], ['CTRL P', 'Go to file', () => quickOpen()], ['CTRL F', 'Find', () => openFind(false)], ['back', 'Menu']],
};
export default code;
export { store };

function measure() {
  if (!box) return; lh = Math.round(rem() * 1.42); box.style.setProperty('--lh', lh + 'px'); box.style.setProperty('--padt', PADT + 'px'); box.style.setProperty('--padl', PADL + 'px');
  const m = el('<div class="ce-line" style="position:absolute;visibility:hidden">' + 'x'.repeat(100) + '</div>'); ui.hl.append(m); cw = m.getBoundingClientRect().width / 100 || 8; m.remove();
}

// ---------------------------------------------------------------------------------------------------------------
// The tree. A folder is read when it is opened; what was read is kept until something changes it.
const isOpen = (p) => st().open.includes(p.toLowerCase());
function toggle(p) { const o = st().open, k = p.toLowerCase(), i = o.indexOf(k); if (i >= 0) o.splice(i, 1); else { o.push(k); fresh = k; } save(); sound.play('nav'); drawTree(); }
async function list(path) {
  const k = path.toLowerCase();
  if (!tree.has(k)) { const m = await ask('files', { op: 'list', path }, { wait: 15000 }).catch((e) => ({ error: e.message })); tree.set(k, m.error ? { error: m.error, items: [] } : { items: (m.items || []).sort((a, b) => !!b.dir - !!a.dir || a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })) }); }
  return tree.get(k);
}
const forget = (p) => { const k = p.toLowerCase(); for (const key of [...tree.keys()]) if (key === k || key.startsWith(k + SEP)) tree.delete(key); names = null; };
async function drawTree() {
  if (!box) return; const rs = roots();
  if (!rs.length) { ui.tree.replaceChildren(el(`<div class="ce-none"><b>No folders yet</b><p>Add the folder of a game (a Rojo project, for example). skyvaint utility reads and writes only inside the folders you add.</p></div>`), button('Add a folder', addFolder, { main: true, ic: 'folder' })); return; }
  const out = [], had = document.activeElement?.closest?.('.ce-node')?.dataset.p, grow = fresh; fresh = '';
  const walk = async (path, deep, anim) => {
    const r = await list(path); if (r.error) { out.push(el(`<div class="ce-err" style="--d:${deep}">${esc(r.error)}</div>`)); return; }
    if (!r.items.length) out.push(el(`<div class="ce-err faint ${anim ? 'ce-in' : ''}" style="--d:${deep}">Empty</div>`));
    for (const it of r.items) { const p = join(path, it.name); out.push(node(p, it.name, deep, it.dir, false, anim)); if (it.dir && isOpen(p)) await walk(p, deep + 1, anim || grow === p.toLowerCase()); }
  };
  for (const r of rs) { out.push(node(r, base(r), 0, true, true)); if (isOpen(r)) await walk(r, 1, grow === r.toLowerCase()); }
  if (!box) return; ui.tree.replaceChildren(...out);
  if (had) $(`.ce-node[data-p="${CSS.escape(had)}"]`, ui.tree)?.focus({ preventScroll: true });
}
function node(p, name, deep, dir, top, anim) {
  const x = tabs.find((t) => same(t.path, p)), on = cur && same(cur.path, p), o = dir && isOpen(p);
  const n = el(`<button class="ce-node ${dir ? 'dir' : ''} ${o ? 'open' : ''} ${top ? 'top' : ''} ${on ? 'on' : ''} ${same(sel, p) ? 'sel' : ''} ${x ? 'is-open' : ''} ${anim ? 'ce-in' : ''}" role="treeitem" ${dir ? `aria-expanded="${o}"` : ''} style="--d:${deep}" data-p="${esc(p)}" title="${esc(p)}">${dir ? `<span class="ce-tw">${icon('next')}</span>` : badge(p)}<span class="cut grow">${esc(name)}</span>${x && dirty(x) ? '<i class="ce-dd" title="Not saved"></i>' : ''}</button>`);
  n.onclick = () => { sel = p; for (const m of $$('.ce-node.sel', ui.tree)) m.classList.remove('sel'); n.classList.add('sel'); if (dir) toggle(p); else openFile(p); };
  n.oncontextmenu = (e) => { e.preventDefault(); sel = p; n.classList.add('sel'); nodeMenu(e, p, dir, top); };
  n.draggable = !top; n.ondragstart = (e) => { e.dataTransfer.setData('text/x-skyvaint-path', p); e.dataTransfer.effectAllowed = 'move'; };
  if (dir) { n.ondragover = (e) => { if (e.dataTransfer.types.includes('text/x-skyvaint-path')) { e.preventDefault(); n.classList.add('drop'); } }; n.ondragleave = () => n.classList.remove('drop'); n.ondrop = (e) => { e.preventDefault(); n.classList.remove('drop'); const from = e.dataTransfer.getData('text/x-skyvaint-path'); if (from && !same(parent(from), p) && !under(p, from)) moveTo(from, join(p, base(from))); }; }
  return n;
}
function nodeMenu(e, p, dir, top) {
  const d = dir ? p : parent(p);
  menu({ x: e.clientX, y: e.clientY }, [
    !dir && { icon: 'file', label: 'Open', run: () => openFile(p) },
    { head: 'New in ' + base(d) },
    { icon: 'roblox', label: 'Script', sub: 'Runs on the server (.server.luau)', run: () => create(d, 'server') },
    { icon: 'roblox', label: 'LocalScript', sub: 'Runs for each player (.client.luau)', run: () => create(d, 'client') },
    { icon: 'roblox', label: 'ModuleScript', sub: 'Required by others (.luau)', run: () => create(d, 'module') },
    { icon: 'plus', label: 'File…', key: 'Ctrl+N', run: () => create(d, 'file') },
    { icon: 'folder', label: 'Folder…', key: 'Ctrl+Shift+N', run: () => create(d, 'folder') },
    '-',
    !top && { icon: 'edit', label: 'Rename…', key: 'F2', run: () => renameAt(p) },
    !top && { icon: 'trash', label: 'Delete', key: 'Del', danger: true, run: () => removeAt(p) },
    !top && '-',
    { icon: 'out', label: 'Open in VS Code', run: () => send('openPath', { path: p, with: 'code' }) },
    { icon: 'folder', label: 'Show in Explorer', run: () => send('openPath', { path: p, with: 'explorer' }) },
    dir && { icon: 'term', label: 'Terminal here', run: () => import('../main.js').then((m) => m.app.go('console', 'terminal', { folder: p })) },
    { icon: 'copy', label: 'Copy the path', run: () => { send('copyText', { text: p }); toast('Path copied'); } },
    { icon: 'copy', label: 'Copy the relative path', run: () => { send('copyText', { text: rel(p) }); toast('Path copied'); } },
    dir && { icon: 'reload', label: 'Read again', run: () => { forget(p); drawTree(); } },
    top && '-', top && { icon: 'x', label: 'Remove from this list', sub: 'The folder itself stays as it is', run: () => removeRoot(p) },
  ]);
}
function removeRoot(p) { const w = M.W(); w.folders = (w.folders || []).filter((x) => !same(x.replace(/[\\/]+$/, ''), p)); M.saveWork(); forget(p); drawTree(); if (!roots().length) welcome(); toast(`${base(p)} is no longer in the list`); }
function refresh() { tree.clear(); names = null; drawTree(); if (tabs.length) checkDisk(tabs); sound.play('toggle'); }
function reveal(p) { const rs = rootOf(p); if (!rs) return; let d = parent(p); const o = st().open; while (d && under(d, rs)) { if (!o.includes(d.toLowerCase())) o.push(d.toLowerCase()); if (same(d, rs)) break; d = parent(d); } save(); }

// Where a new file goes: the folder chosen in the tree, else the open file's folder, else the first folder.
function where() {
  if (sel) { const n = $(`.ce-node[data-p="${CSS.escape(sel)}"]`, ui.tree); if (n) return n.classList.contains('dir') ? sel : parent(sel); }
  if (cur) return parent(cur.path); return roots()[0] || '';
}

async function addFolder() {
  const m = await ask('code', { op: 'pickFolder', start: roots()[0] || '' }, { reply: 'codeDone', wait: 0 }).catch((e) => ({ error: e.message }));
  if (m.error) return toast(m.error, 'bad'); if (!m.path) return;
  if (roots().some((r) => same(r, m.path))) return toast(`${base(m.path)} is already in the list`);
  await useFolder(m.path); if (!cur) welcome();
}
async function useFolder(path) {
  const m = { path }, w = M.W(); (w.folders ||= []).push(m.path); M.saveWork(); send('workSave', { work: store.work });
  st().open.push(m.path.toLowerCase()); (st().seen ||= []).push(m.path.toLowerCase()); save(); fresh = m.path.toLowerCase();
  sound.play('confirm'); await drawTree();
}
// Nothing set up, just write: the shell makes an empty page in Documents, skyvaint code.
async function startWriting() {
  const m = await ask('code', { op: 'scratch' }, { reply: 'codeDone', wait: 15000 }).catch((e) => ({ error: e.message })); if (m.error) return toast(m.error, 'bad');
  if (!roots().some((r) => under(m.file, r))) await useFolder(m.path); else { forget(m.path); reveal(m.file); await drawTree(); } await openFile(m.file); cur?.ta.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------------------------------------------
// Making, renaming and deleting.
const TEMPL = {
  server: { suffix: '.server.luau', title: 'New Script', say: 'Runs on the server. Rojo makes it a Script.', text: (n) => `--!strict\n-- ${n}: runs on the server.\nlocal Players = game:GetService("Players")\nlocal ReplicatedStorage = game:GetService("ReplicatedStorage")\n\nlocal function onPlayerAdded(player: Player)\n\t\nend\n\nPlayers.PlayerAdded:Connect(onPlayerAdded)\nfor _, player in Players:GetPlayers() do\n\ttask.spawn(onPlayerAdded, player)\nend\n` },
  client: { suffix: '.client.luau', title: 'New LocalScript', say: 'Runs for each player. Rojo makes it a LocalScript.', text: (n) => `--!strict\n-- ${n}: runs for each player.\nlocal Players = game:GetService("Players")\nlocal ReplicatedStorage = game:GetService("ReplicatedStorage")\nlocal UserInputService = game:GetService("UserInputService")\n\nlocal player = Players.LocalPlayer\n\n` },
  module: { suffix: '.luau', title: 'New ModuleScript', say: 'Required by other scripts. Rojo makes it a ModuleScript.', text: (n) => { const id = n.replace(/[^\w]/g, '') .replace(/^\d/, '_$&') || 'Module'; return `--!strict\nlocal ${id} = {}\n\nfunction ${id}.new()\n\tlocal self = setmetatable({}, { __index = ${id} })\n\treturn self\nend\n\nreturn ${id}\n`; } },
  file: { suffix: '', title: 'New file', say: 'Any name, with its ending: Shop.luau, notes.md, src/shared/Config.luau…', text: () => '' },
  folder: { suffix: '', title: 'New folder', say: 'A path like src/server makes every folder on the way.', text: () => '' },
};
function newMenu(at) {
  const d = where(); if (!d) return addFolder();
  menu(at instanceof Element ? at : ui.sh, [{ head: 'In ' + rel(d) }, { icon: 'roblox', label: 'Script', sub: '.server.luau', run: () => create(d, 'server') }, { icon: 'roblox', label: 'LocalScript', sub: '.client.luau', run: () => create(d, 'client') }, { icon: 'roblox', label: 'ModuleScript', sub: '.luau', run: () => create(d, 'module') }, '-', { icon: 'plus', label: 'File…', key: 'Ctrl+N', run: () => create(d, 'file') }, { icon: 'folder', label: 'Folder…', key: 'Ctrl+Shift+N', run: () => create(d, 'folder') }]);
}
async function create(dir, kind) {
  if (!dir) return addFolder(); const t = TEMPL[kind];
  const v = await question({ title: t.title, text: 'In ' + rel(dir), fields: [{ key: 'name', label: 'Name', value: kind === 'file' ? '' : '', hint: kind === 'folder' ? 'Folder name' : kind === 'file' ? 'Name.luau' : 'Name', say: t.say, need: true }], ok: 'Create' });
  if (!v || !v.name) return; let name = v.name.trim().replace(/[\\/]+$/, '');
  if (t.suffix && !/\.\w+$/.test(name)) name += t.suffix;
  if (/(^|[\\/])\.\.?([\\/]|$)/.test(name)) return toast('A name cannot be . or ..', 'bad');
  const path = join(dir, name), title = base(name).replace(/\.(server|client)?\.?luau?$/i, '').replace(/\.\w+$/, '');
  const m = await ask('code', { op: 'create', path, dir: kind === 'folder', text: t.text(title), eol: 'lf' }, { reply: 'codeDone', wait: 15000 }).catch((e) => ({ error: e.message }));
  if (m.error) return toast(m.error, 'bad');
  forget(parent(m.path || path)); forget(dir); reveal(m.path || path); sel = m.path || path; fresh = '';
  if (kind === 'folder') { st().open.push((m.path || path).toLowerCase()); save(); }
  sound.play('confirm'); await drawTree();
  if (kind !== 'folder') { await openFile(m.path || path); const x = cur; if (x && t.text(title)) { const i = x.ta.value.indexOf('\t\n'); if (i >= 0) { x.ta.setSelectionRange(i + 1, i + 1); caret(x); } } }
  toast(`${base(m.path || path)} created`);
}
async function renameAt(p) {
  if (!p || roots().some((r) => same(r, p))) return; const name = base(p);
  const v = await question({ title: 'Rename', text: rel(p), fields: [{ key: 'name', label: 'New name', value: name, need: true }], ok: 'Rename' });
  if (!v || !v.name || v.name === name) return;
  if (/[\\/]/.test(v.name)) return toast('Only the name changes here. Drag it onto a folder to move it.', 'bad');
  await moveTo(p, join(parent(p), v.name.trim()));
}
async function moveTo(from, to) {
  const open = tabs.filter((x) => under(x.path, from) && dirty(x)); if (open.length && !(await saveSome(open, 'Save before moving?'))) return;
  const m = await ask('code', { op: 'rename', from, to }, { reply: 'codeDone', wait: 15000 }).catch((e) => ({ error: e.message }));
  if (m.error) return toast(m.error, 'bad');
  const nto = m.to || to;
  for (const x of tabs) if (under(x.path, from)) { const was = x.path; x.path = nto + x.path.slice(from.length); x.lang = x.langSet || langOf(x.path); x.states = [0]; x.ver++; dropDraft(was); }
  st().open = st().open.map((k) => (under(k, from.toLowerCase()) ? (nto + k.slice(from.length)).toLowerCase() : k));
  if (sel && under(sel, from)) sel = nto + sel.slice(from.length);
  forget(parent(from)); forget(parent(nto)); reveal(nto); save(); sound.play('confirm'); drawTabs(); await drawTree(); if (cur) { status(); paint(true); shape(); }
  toast(`Renamed to ${base(nto)}`);
}
async function removeAt(p) {
  if (!p || roots().some((r) => same(r, p))) return;
  const isDir = !!$(`.ce-node.dir[data-p="${CSS.escape(p)}"]`, ui.tree), open = tabs.filter((x) => under(x.path, p)), un = open.filter(dirty);
  const ok = await confirm(`Delete ${base(p)}?`, `${isDir ? 'The folder and everything in it go' : 'It goes'} to the Recycle Bin, so you can bring ${isDir ? 'them' : 'it'} back from there.${un.length ? ` ${fmt.plural(un.length, 'open file')} with changes that are not saved will be closed.` : ''}`, 'Delete');
  if (!ok) return;
  const m = await ask('code', { op: 'delete', path: p }, { reply: 'codeDone', wait: 0 }).catch((e) => ({ error: e.message }));
  if (m.cancelled) return; if (m.error) return toast(m.error, 'bad');
  for (const x of open) dropTab(x);
  forget(parent(p)); if (sel && under(sel, p)) sel = ''; sound.play('back'); drawTabs(); await drawTree(); if (!cur) welcome();
  toast(`${base(p)} is in the Recycle Bin`);
}

// ---------------------------------------------------------------------------------------------------------------
// Files and tabs.
function makeTab(path, m) {
  const ta = el('<textarea class="ce-ta off" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off" translate="no" aria-label="Text"></textarea>');
  const text = String(m.text ?? '').replace(/\r\n?/g, '\n');
  const x = { path, ta, lang: langOf(path), saved: text, savedEol: m.eol || 'lf', eol: m.eol || 'lf', savedEnc: m.enc || 'utf8', enc: m.enc || 'utf8', mtime: m.mtime || 0, size: m.size || 0, readonly: !!m.readonly, cut: !!m.truncated, lines: [], starts: null, states: [0], ver: 0, a: -1, b: -1, pv: -1, top: 0, left: 0, line: 0, col: 0, undo: [], redo: [], val: text, gone: false, changed: false };
  ta.value = text; ta.setSelectionRange(0, 0); ta.readOnly = x.readonly; x.lines = text.split('\n'); x.unit = indentOf(x);
  ta.addEventListener('scroll', () => { if (x === cur) paint(); }, { passive: true });
  ta.addEventListener('beforeinput', (e) => { if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); e.inputType === 'historyUndo' ? undo(x) : redo(x); return; } x.before = [ta.selectionStart, ta.selectionEnd]; });
  ta.addEventListener('input', () => typed(x));
  ta.addEventListener('keydown', (e) => keys(e, x));
  for (const t of ['selectionchange', 'select', 'keyup', 'pointerup', 'focus']) ta.addEventListener(t, () => x === cur && caret(x));
  ta.addEventListener('pointerdown', () => { if (x === cur) requestAnimationFrame(() => caret(x)); });
  return x;
}
export async function openFile(path, line = 0, col = 0) {
  let x = tabs.find((y) => same(y.path, path));
  if (!x) {
    const m = await ask('code', { op: 'read', path }, { reply: 'codeDone', wait: 30000 }).catch((e) => ({ error: e.message }));
    if (m.error) return toast(m.error, 'bad');
    x = tabs.find((y) => same(y.path, path)); if (!x) { x = makeTab(path, m); tabs.splice(cur ? tabs.indexOf(cur) + 1 : tabs.length, 0, x); if (ui.tas) ui.tas.append(x.ta); trim(); }
    if (m.truncated) toast(`Only the first ${fmt.size(m.text.length)} are shown, so this file is read-only here`);
    else if (m.readonly) toast(`${base(path)} is read-only`);
  }
  if (!box) return; show(x, true); if (line) goLine(x, line - 1, col); sound.play('nav');
}
function trim() { while (tabs.length > MAXTABS) { const old = tabs.find((x) => x !== cur && !dirty(x)); if (!old) break; dropTab(old); } }
function show(x, opened) {
  if (!box || !x) return; if (cur && cur !== x) { keepView(cur); cur.ta.classList.add('off'); }
  const was = cur; cur = x; x.ta.classList.remove('off'); ui.welcome.hidden = true; ui.view.hidden = ui.gut.hidden = false;
  x.ta.scrollTop = x.top; x.ta.scrollLeft = x.left; x.a = -1; st().cur = x.path; st().tabs = tabs.map((t) => t.path); save();
  if (was !== x) { ui.view.classList.remove('swap'); void ui.view.offsetWidth; ui.view.classList.add('swap'); }
  drawTabs(); paint(true); caret(x); shape(); status(); if (find.open) search();
  for (const n of $$('.ce-node', ui.tree)) n.classList.toggle('on', same(n.dataset.p, x.path));
  requestAnimationFrame(() => { if (cur === x && !document.activeElement?.closest?.('.ce-find')) x.ta.focus({ preventScroll: true }); });
  if (opened || was !== x) checkDisk([x]);
}
const keepView = (x) => { x.top = x.ta.scrollTop; x.left = x.ta.scrollLeft; };
function dropTab(x) {
  const i = tabs.indexOf(x); if (i < 0) return; tabs.splice(i, 1); x.ta.remove(); dropDraft(x.path);
  st().tabs = tabs.map((t) => t.path); save();
  if (cur === x) { cur = null; if (tabs.length) show(tabs[Math.min(i, tabs.length - 1)]); else { drawTabs(); welcome(); } } else drawTabs();
}
async function closeTab(x) {
  if (dirty(x)) {
    const v = await question({ title: `Save the changes to ${base(x.path)}?`, text: 'They are lost if you close it without saving.', ok: 'Save', also: { label: "Don't save", danger: true } });
    if (!v) return; if (v === true && !(await saveFile(x))) return;
  }
  sound.play('back'); dropTab(x); drawTree();
}
function drawTabs() {
  if (!box) return; const dup = new Map(); for (const x of tabs) dup.set(base(x.path).toLowerCase(), (dup.get(base(x.path).toLowerCase()) || 0) + 1);
  ui.tabs.replaceChildren(...tabs.map((x) => {
    const d = dirty(x), b = el(`<button class="ce-tab ${x === cur ? 'on' : ''} ${d ? 'dirty' : ''} ${x.changed ? 'warn' : ''}" role="tab" aria-selected="${x === cur}" title="${esc(x.path)}${d ? ' (not saved)' : ''}">${badge(x.path)}<span class="cut">${esc(base(x.path))}</span>${dup.get(base(x.path).toLowerCase()) > 1 ? `<small class="cut">${esc(base(parent(x.path)))}</small>` : ''}<span class="ce-x" title="Close (Ctrl+W)">${icon('x')}<i class="ce-dd"></i></span></button>`);
    b.onclick = (e) => (e.target.closest('.ce-x') ? closeTab(x) : (sound.play('toggle'), show(x)));
    b.onauxclick = (e) => { if (e.button === 1) { e.preventDefault(); closeTab(x); } };
    b.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'x', label: 'Close', key: 'Ctrl+W', run: () => closeTab(x) }, { icon: 'x', label: 'Close the others', run: () => closeMany(tabs.filter((t) => t !== x)) }, { icon: 'x', label: 'Close the saved ones', run: () => closeMany(tabs.filter((t) => !dirty(t))) }, '-', { icon: 'check', label: 'Save', key: 'Ctrl+S', off: !dirty(x), run: () => saveFile(x) }, { icon: 'folder', label: 'Show in the tree', run: () => { reveal(x.path); sel = x.path; drawTree(); } }, { icon: 'copy', label: 'Copy the path', run: () => send('copyText', { text: x.path }) }, { icon: 'out', label: 'Open in VS Code', run: () => send('openPath', { path: x.path, with: 'code', line: x.line + 1 }) }]); };
    return b;
  }));
  $('.ce-tab.on', ui.tabs)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
async function closeMany(list) { const un = list.filter(dirty); if (un.length && !(await saveSome(un, 'Save before closing?'))) return; for (const x of list) dropTab(x); drawTree(); }

function welcome() {
  if (!box) return; cur = null; told(); ui.view.hidden = ui.gut.hidden = true; ui.welcome.hidden = false; ui.out.replaceChildren(); ui.out.hidden = true; status();
  if (!roots().length) { ui.welcome.replaceChildren(el(`<div class="ce-wel"><h2>Code</h2><p>Open the folder of a game and write it here: Luau, JSON, TOML, Markdown, JavaScript, C# and Python, with colours, tabs, find and replace. Saving writes the file where it is, so Rojo picks it up at once.</p><div class="acts2"></div><p class="faint ce-tip">No project yet? Start writing makes a folder called skyvaint code in your Documents, with an empty page in it.</p></div>`)); $('.acts2', ui.welcome).append(button('Start writing', startWriting, { main: true, ic: 'plus' }), button('Add a folder', addFolder, { ic: 'folder' })); return; }
  const d = where(), act = (ic, t, sub, k, run) => { const b = el(`<button class="ce-act">${icon(ic)}<span class="grow"><b>${esc(t)}</b><small>${esc(sub)}</small></span>${k ? `<kbd>${esc(k)}</kbd>` : ''}</button>`); b.onclick = run; return b; };
  const w = el(`<div class="ce-wel"><h2>Code</h2><p class="dim">In ${esc(rel(d))}</p><div class="ce-acts"></div><p class="faint ce-tip">Ctrl+S saves, Ctrl+F finds, Ctrl+H replaces, Ctrl+G goes to a line, Ctrl+/ comments lines, Alt+Up and Down move them.</p></div>`);
  $('.ce-acts', w).append(act('edit', 'Start writing', 'An empty page, in Documents, skyvaint code', '', startWriting), act('roblox', 'New Script', 'Server code, .server.luau', '', () => create(d, 'server')), act('roblox', 'New LocalScript', 'Player code, .client.luau', '', () => create(d, 'client')), act('roblox', 'New ModuleScript', 'Shared code, .luau', '', () => create(d, 'module')), act('plus', 'New file', 'Any kind', 'Ctrl+N', () => create(d, 'file')), act('search', 'Go to file', 'By its name', 'Ctrl+P', () => quickOpen()), act('list', 'Search every file', 'In all your folders', 'Ctrl+Shift+F', inFiles));
  ui.welcome.replaceChildren(w);
}

// ---------------------------------------------------------------------------------------------------------------
// Saving. Unsaved text is also kept as a draft in the page's own storage, so the page going to sleep never loses it.
async function saveFile(x, force = false) {
  if (!x) return false; if (x.readonly) { toast(`${base(x.path)} is read-only here`, 'bad'); return false; }
  if (!dirty(x) && !force && !x.gone) { flash(x); return true; }
  const text = x.ta.value;
  const m = await ask('code', { op: 'write', path: x.path, text, eol: x.eol, enc: x.enc, mtime: x.gone ? 0 : x.mtime, force }, { reply: 'codeDone', wait: 30000 }).catch((e) => ({ error: e.message }));
  if (m.conflict) {
    const v = await question({ title: m.gone ? `${base(x.path)} was moved or deleted` : `${base(x.path)} changed on disk`, text: m.gone ? 'Save it again where it was?' : 'Something else (Studio, Rojo, git or another editor) wrote it after you opened it here.', ok: m.gone ? 'Save it again' : 'Keep mine', also: m.gone ? null : { label: 'Load theirs' } });
    if (!v) return false; if (v === true) return saveFile(x, true); await reload(x); return false;
  }
  if (m.error) { toast('Not saved: ' + m.error, 'bad'); return false; }
  x.saved = text; x.savedEol = x.eol; x.savedEnc = m.enc || x.enc; x.enc = x.savedEnc; x.mtime = m.mtime || x.mtime; x.size = m.size ?? x.size; x.changed = x.gone = false;
  dropDraft(x.path); sound.play('confirm'); drawTabs(); status(); flash(x); dotTree(x); forget(parent(x.path)); names = null; return true;
}
function flash(x) { if (x !== cur || !box) return; const t = $('.ce-tab.on', ui.tabs); t?.classList.remove('saved'); void t?.offsetWidth; t?.classList.add('saved'); const s = $('.ce-st-save', ui.status); if (s) { s.textContent = 'Saved'; s.classList.add('lit'); setTimeout(() => s.classList.remove('lit'), 1400); } }
async function saveAll() { let n = 0; for (const x of tabs.filter(dirty)) if (await saveFile(x)) n++; if (n) toast(`${fmt.plural(n, 'file')} saved`); }
async function saveSome(list, title) {
  const v = await question({ title, text: list.map((x) => base(x.path)).join(', ') + (list.length > 1 ? ' have' : ' has') + ' changes that are not saved.', ok: 'Save', also: { label: "Don't save", danger: true } });
  if (!v) return false; if (v === true) for (const x of list) if (!(await saveFile(x))) return false; return true;
}
async function leave() {
  const un = tabs.filter(dirty);
  const v = await question({ title: 'Save before you go?', text: `${un.map((x) => base(x.path)).join(', ')} ${un.length > 1 ? 'have' : 'has'} changes that are not saved. If you leave without saving, they stay open here and come back when you return.`, ok: 'Save all', also: { label: 'Leave without saving' } });
  if (!v) return; if (v === true) { for (const x of un) if (!(await saveFile(x))) return; }
  keepDrafts(); import('../main.js').then((m) => m.app.home());
}

const DRAFTS = 'skyvaint.code.drafts';
const drafts = () => { try { return JSON.parse(localStorage.getItem(DRAFTS) || '{}'); } catch { return {}; } };
function keepDrafts() {
  const d = {}; let size = 0;
  for (const x of tabs) if (dirty(x) && x.ta.value.length < 3e6 && (size += x.ta.value.length) < 4e6) d[x.path] = { text: x.ta.value, mtime: x.mtime, eol: x.eol, enc: x.enc, at: Date.now() };
  try { if (Object.keys(d).length) localStorage.setItem(DRAFTS, JSON.stringify(d)); else localStorage.removeItem(DRAFTS); } catch { /* full: the tabs still hold it */ }
}
const draftSoon = debounce(keepDrafts, 900);
function dropDraft(path) { const d = drafts(); for (const k of Object.keys(d)) if (same(k, path)) { delete d[k]; try { Object.keys(d).length ? localStorage.setItem(DRAFTS, JSON.stringify(d)) : localStorage.removeItem(DRAFTS); } catch {} } }
on('flush', keepDrafts); addEventListener('pagehide', keepDrafts);

// After the page slept or skyvaint utility started again: the tabs you had, and text you had not saved.
async function restore() {
  const d = drafts(), want = [...new Set([...(st().tabs || []), ...Object.keys(d)])].filter((p) => rootOf(p)).slice(0, MAXTABS); let back = 0;
  await Promise.all(want.map(async (path) => {
    const m = await ask('code', { op: 'read', path }, { reply: 'codeDone', wait: 20000 }).catch((e) => ({ error: e.message }));
    const dr = Object.entries(d).find(([k]) => same(k, path))?.[1], there = !m.error;
    if (!there && !dr) return; if (tabs.some((y) => same(y.path, path))) return;
    const x = makeTab(path, there ? m : { text: '', eol: dr.eol, enc: dr.enc });
    if (!there) { x.gone = true; x.saved = ''; }
    if (dr && dr.text !== x.saved) {
      x.ta.value = x.val = dr.text; x.lines = dr.text.split('\n'); x.eol = dr.eol || x.eol; x.enc = dr.enc || x.enc; x.wasDirty = true; back++;
      if (there && dr.mtime && Math.abs(dr.mtime - m.mtime) > 1) { x.mtime = dr.mtime; x.changed = true; }
    }
    tabs.push(x); if (ui.tas) ui.tas.append(x.ta);
  }));
  const order = st().tabs || [], at = (p) => { const i = order.findIndex((q) => same(q, p)); return i < 0 ? 999 : i; }; tabs.sort((a, b) => at(a.path) - at(b.path));
  if (back) toast(`Changes you had not saved in ${fmt.plural(back, 'file')} are back`);
}

// Files changed by something else: reloaded when you have no changes, flagged when you do.
let checking = false;
async function checkDisk(list) {
  if (checking || !list.length) return; checking = true;
  try {
    const m = await ask('code', { op: 'stat', paths: list.map((x) => x.path) }, { reply: 'codeDone', wait: 10000 }).catch(() => null); if (!m || !m.items) return;
    for (const it of m.items) {
      const x = tabs.find((y) => same(y.path, it.path)); if (!x) continue;
      if (!it.exists) { if (!x.gone) { x.gone = true; if (x === cur) toast(`${base(x.path)} is no longer on disk. Save it to put it back.`); drawTabs(); status(); dotTree(x); } continue; }
      if (x.gone) { x.gone = false; x.mtime = 0; }
      if (!x.mtime) { if (dirty(x)) { x.changed = true; x.mtime = it.mtime; drawTabs(); status(); } else await reload(x, true); continue; }
      if (it.mtime && x.mtime && Math.abs(it.mtime - x.mtime) > 1 && !x.changed) { if (dirty(x)) { x.changed = true; drawTabs(); status(); if (x === cur) toast(`${base(x.path)} changed on disk. Saving asks what to keep.`); } else await reload(x, true); }
    }
  } finally { checking = false; }
}
async function reload(x, quiet) {
  const m = await ask('code', { op: 'read', path: x.path }, { reply: 'codeDone', wait: 20000 }).catch((e) => ({ error: e.message })); if (m.error) return toast(m.error, 'bad');
  const text = String(m.text).replace(/\r\n?/g, '\n'), top = x.ta.scrollTop, left = x.ta.scrollLeft, s = x.ta.selectionStart, e = x.ta.selectionEnd;
  if (text !== x.ta.value) { record(x, 0, x.ta.value, text, [s, e], [Math.min(s, text.length), Math.min(e, text.length)]); x.ta.value = text; changedText(x, 0); x.ta.setSelectionRange(Math.min(s, text.length), Math.min(e, text.length)); x.ta.scrollTop = top; x.ta.scrollLeft = left; }
  Object.assign(x, { saved: text, eol: m.eol || x.eol, savedEol: m.eol || x.eol, enc: m.enc, savedEnc: m.enc, mtime: m.mtime, size: m.size, changed: false, gone: false });
  dropDraft(x.path); drawTabs(); status(); if (x === cur) paint(true); if (quiet && x === cur) toast(`${base(x.path)} changed on disk and was read again`);
}

// ---------------------------------------------------------------------------------------------------------------
// Editing. Every change goes through record(), which keeps Code's own undo per file (the browser's undo is shared by
// every text box on the page, so it cannot be trusted across tabs).
function record(x, at, del, ins, before, after) {
  if (del === ins) return; const last = x.undo.at(-1), now = Date.now();
  const typing = !del && ins.length === 1 && ins !== '\n' && last && !last.del && now - last.t < 900 && last.at + last.ins.length === at && /\w/.test(ins) === /\w/.test(last.ins.slice(-1));
  const erasing = !ins && del.length === 1 && last && !last.ins && now - last.t < 900 && at + 1 === last.at;
  if (typing) { last.ins += ins; last.after = after; last.t = now; }
  else if (erasing) { last.del = del + last.del; last.at = at; last.after = after; last.t = now; }
  else { x.undo.push({ at, del, ins, before, after, t: now }); if (x.undo.length > 3000) x.undo.splice(0, 500); }
  x.redo.length = 0;
}
function typed(x) {
  const v = x.ta.value, o = x.val; if (v === o) return;
  let a = 0; const n = Math.min(v.length, o.length); while (a < n && v.charCodeAt(a) === o.charCodeAt(a)) a++;
  let b = 0; while (b < n - a && v.charCodeAt(v.length - 1 - b) === o.charCodeAt(o.length - 1 - b)) b++;
  record(x, a, o.slice(a, o.length - b), v.slice(a, v.length - b), x.before || [a, a], [x.ta.selectionStart, x.ta.selectionEnd]); x.before = null;
  changedText(x, a);
}
// Replace [s, e) with text and put the selection at [a, b]. One undo step.
function edit(x, s, e, text, a = s + text.length, b = a) {
  if (x.readonly) return; const before = [x.ta.selectionStart, x.ta.selectionEnd], del = x.ta.value.slice(s, e);
  x.ta.setRangeText(text, s, e, 'end'); x.ta.setSelectionRange(a, b); record(x, s, del, text, before, [a, b]); changedText(x, s);
}
function undo(x) { const u = x.undo.pop(); if (!u) return; x.ta.setRangeText(u.del, u.at, u.at + u.ins.length, 'end'); x.ta.setSelectionRange(...u.before); x.redo.push(u); changedText(x, u.at); keepCaretInView(x); }
function redo(x) { const u = x.redo.pop(); if (!u) return; x.ta.setRangeText(u.ins, u.at, u.at + u.del.length, 'end'); x.ta.setSelectionRange(...u.after); x.undo.push({ ...u, t: 0 }); changedText(x, u.at); keepCaretInView(x); }
function changedText(x, at) {
  const v = x.ta.value, line = lineAt(x, Math.min(at, x.val.length)); x.val = v; x.lines = v.split('\n'); x.starts = null; x.states.length = Math.min(x.states.length, line + 1); x.ver++;
  if (x === cur) { paint(true); caret(x); status(); shapeSoon(); if (find.open) searchSoon(); }
  const d = dirty(x); if (d !== x.wasDirty) { x.wasDirty = d; drawTabs(); dotTree(x); } draftSoon();
}
const dotTree = (x) => { const n = ui.tree && $(`.ce-node[data-p="${CSS.escape(x.path)}"]`, ui.tree); if (!n) return; $('.ce-dd', n)?.remove(); if (dirty(x)) n.append(el('<i class="ce-dd" title="Not saved"></i>')); };
function starts(x) { if (!x.starts) { const s = new Array(x.lines.length); let p = 0; for (let i = 0; i < x.lines.length; i++) { s[i] = p; p += x.lines[i].length + 1; } x.starts = s; } return x.starts; }
function lineAt(x, pos) { const s = starts(x); let lo = 0, hi = s.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m] <= pos) lo = m; else hi = m - 1; } return lo; }
function indentOf(x) { let tabsN = 0, sp = 0, two = 0; for (const l of x.lines.slice(0, 600)) { if (l[0] === '\t') tabsN++; else if (l.startsWith('  ')) { sp++; const k = l.match(/^ +/)[0].length; if (k % 4 === 2) two++; } } if (tabsN >= sp) return tabsN || x.lang === 'luau' || x.lang === 'cs' || x.lang === 'text' ? '\t' : '  '; return two > sp / 3 ? '  ' : '    '; }

const PAIR = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' }, CLOSERS = ')]}';
function keys(e, x) {
  const ta = x.ta, k = e.ctrlKey || e.metaKey, s = ta.selectionStart, t = ta.selectionEnd, v = ta.value;
  if (k && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) { e.preventDefault(); e.code === 'KeyY' || e.shiftKey ? redo(x) : undo(x); return; }
  if (x.readonly || e.isComposing) return;
  if (e.key === 'Tab' && !k && !e.altKey) { e.preventDefault(); indent(x, e.shiftKey); return; }
  if ((e.key === 'Enter' || e.code === 'NumpadEnter') && !k && !e.altKey) { e.preventDefault(); newline(x); return; }
  if (k && (e.code === 'Slash' || e.key === '/')) { e.preventDefault(); comment(x); return; }
  if (e.altKey && !k && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) { e.preventDefault(); e.shiftKey ? copyLines(x, e.code === 'ArrowUp' ? -1 : 1) : moveLines(x, e.code === 'ArrowUp' ? -1 : 1); return; }
  if (k && e.shiftKey && e.code === 'KeyK') { e.preventDefault(); const [a, b] = block(x); edit(x, a, Math.min(v.length, b + 1), '', a); return; }
  if (k && e.code === 'KeyL') { e.preventDefault(); const [a, b] = block(x); ta.setSelectionRange(a, Math.min(v.length, b + 1)); caret(x); return; }
  if (k && (e.code === 'BracketRight' || e.code === 'BracketLeft')) { e.preventDefault(); indent(x, e.code === 'BracketLeft', true); return; }
  if (e.key === 'Backspace' && !k && !e.altKey && s === t && s > 0) {
    if (PAIR[v[s - 1]] && PAIR[v[s - 1]] === v[s]) { e.preventDefault(); edit(x, s - 1, s + 1, '', s - 1); return; }
    const ls = v.lastIndexOf('\n', s - 1) + 1, head = v.slice(ls, s); if (x.unit !== '\t' && head && /^ +$/.test(head)) { e.preventDefault(); const n = head.length % x.unit.length || x.unit.length; edit(x, s - n, s, '', s - n); return; }
  }
  if (k || e.altKey || e.key.length !== 1) return;
  const ch = e.key, quote = ch === '"' || ch === "'" || ch === '`';
  if ((CLOSERS.includes(ch) || quote) && s === t && v[s] === ch) { e.preventDefault(); ta.setSelectionRange(s + 1, s + 1); caret(x); return; }
  if (!PAIR[ch] || x.lang === 'text' || (x.lang === 'md' && quote)) return;
  if (s !== t && !v.slice(s, t).includes('\n') || (s !== t && !quote)) { e.preventDefault(); edit(x, s, t, ch + v.slice(s, t) + PAIR[ch], s + 1, t + 1); return; }
  const prev = v[s - 1] || '', next = v[s] || '';
  if (quote && (/[\w\\]/.test(prev) || prev === ch)) return;
  if (ch === '`' && x.lang !== 'js' && x.lang !== 'luau' && x.lang !== 'md') return;
  if (next && !/[\s)\]},;:]/.test(next)) return;
  e.preventDefault(); edit(x, s, t, ch + PAIR[ch], s + 1);
}
// The lines the selection touches: [start of the first, end of the last] (the end before its line break).
function block(x) { const v = x.ta.value, s = x.ta.selectionStart; let t = x.ta.selectionEnd; if (t > s && v[t - 1] === '\n') t--; const a = v.lastIndexOf('\n', s - 1) + 1; let b = v.indexOf('\n', t); if (b < 0) b = v.length; return [a, b]; }
function indent(x, out, always) {
  const v = x.ta.value, s = x.ta.selectionStart, t = x.ta.selectionEnd, u = x.unit;
  if (!out && !always && !v.slice(s, t).includes('\n')) { const ins = u === '\t' ? '\t' : ' '.repeat(u.length - ((s - v.lastIndexOf('\n', s - 1) - 1) % u.length)); edit(x, s, t, ins); return; }
  const [a, b] = block(x), lines = v.slice(a, b).split('\n');
  const next = lines.map((l) => (out ? l.replace(u === '\t' ? /^(\t| {1,4})/ : new RegExp(`^ {1,${u.length}}|^\\t`), '') : l ? u + l : l)).join('\n');
  const firstShift = next.split('\n')[0].length - lines[0].length;
  edit(x, a, b, next, Math.max(a, s + firstShift), Math.max(a, t + (next.length - (b - a))));
}
function newline(x) {
  const v = x.ta.value, s = x.ta.selectionStart, t = x.ta.selectionEnd, u = x.unit, ls = v.lastIndexOf('\n', s - 1) + 1, head = v.slice(ls, s), ind = head.match(/^[\t ]*/)[0];
  const le = v.indexOf('\n', t), tail = v.slice(t, le < 0 ? v.length : le), code = head.replace(/--.*$|\/\/.*$/, '').trimEnd();
  let more = false, close = '';
  if (/[{[(]$/.test(code)) { more = true; if (/^\s*[}\])]/.test(tail)) close = '\n' + ind; }
  else if (x.lang === 'py' && /:$/.test(code)) more = true;
  else if (x.lang === 'luau') {
    const opens = /\b(then|do|else)$/.test(code) || /\bfunction\b[^)]*\)(\s*:\s*[^=]+)?$/.test(code) || /\brepeat$/.test(code) || (/^\s*elseif\b.*\bthen$/.test(code));
    if (opens) {
      more = true; const nl = le < 0 ? '' : v.slice(le + 1, v.indexOf('\n', le + 1) < 0 ? v.length : v.indexOf('\n', le + 1)), nind = nl.match(/^[\t ]*/)[0];
      const closed = nl.trim() && (nind.length > ind.length || (nind === ind && /^\s*(end|until|else|elseif)\b/.test(nl)));
      if (!tail.trim() && !closed && !/\belse$/.test(code) && !/^\s*elseif\b/.test(code)) close = '\n' + ind + (/\brepeat$/.test(code) ? 'until ' : 'end');
    }
  }
  const first = '\n' + ind + (more ? u : '');
  edit(x, s, t, first + close, s + first.length); keepCaretInView(x);
}
function comment(x) {
  const c = commentOf(x.lang); if (!c) return; const v = x.ta.value, s = x.ta.selectionStart, t = x.ta.selectionEnd;
  if (Array.isArray(c)) { const [a, b] = block(x), body = v.slice(a, b), on = body.trimStart().startsWith(c[0]) && body.trimEnd().endsWith(c[1]); const next = on ? body.replace(c[0] + ' ', '').replace(c[0], '').replace(new RegExp(' ?' + c[1].replace(/[*]/g, '\\*') + '\\s*$'), '') : `${c[0]} ${body} ${c[1]}`; edit(x, a, b, next, a, a + next.length); return; }
  const [a, b] = block(x), lines = v.slice(a, b).split('\n'), full = lines.filter((l) => l.trim());
  const on = full.length && full.every((l) => l.trimStart().startsWith(c)), min = Math.min(...full.map((l) => l.match(/^[\t ]*/)[0].length));
  const next = lines.map((l) => (!l.trim() ? l : on ? l.replace(new RegExp('^([\\t ]*)' + c.replace(/[-/#;]/g, '\\$&') + ' ?'), '$1') : l.slice(0, min) + c + ' ' + l.slice(min))).join('\n');
  const d = next.length - (b - a); edit(x, a, b, next, s === t ? Math.max(a, s + (next.split('\n')[0].length - lines[0].length)) : a, s === t ? Math.max(a, s + (next.split('\n')[0].length - lines[0].length)) : b + d);
}
function moveLines(x, d) {
  const v = x.ta.value, [a, b] = block(x), s = x.ta.selectionStart, t = x.ta.selectionEnd, body = v.slice(a, b);
  if (d < 0) { if (a === 0) return; const pa = v.lastIndexOf('\n', a - 2) + 1, prev = v.slice(pa, a - 1); edit(x, pa, b, body + '\n' + prev, s - (a - pa), t - (a - pa)); }
  else { if (b >= v.length) return; let nb = v.indexOf('\n', b + 1); if (nb < 0) nb = v.length; const next = v.slice(b + 1, nb); edit(x, a, nb, next + '\n' + body, s + next.length + 1, t + next.length + 1); }
  keepCaretInView(x);
}
function copyLines(x, d) { const v = x.ta.value, [a, b] = block(x), s = x.ta.selectionStart, t = x.ta.selectionEnd, body = v.slice(a, b); if (d < 0) edit(x, a, a, body + '\n', s, t); else edit(x, b, b, '\n' + body, s + body.length + 1, t + body.length + 1); keepCaretInView(x); }

// ---------------------------------------------------------------------------------------------------------------
// Drawing: only the lines in view, beneath the textarea, moved with it.
const stateAt = (x, i) => { let k = Math.min(i, x.states.length - 1); while (k < i) { const l = x.lines[k]; x.states[k + 1] = l.length > 3000 ? x.states[k] : tokens(l, x.lang, x.states[k]).state; k++; } return x.states[i]; };
function lineHtml(x, i, marks) {
  const text = x.lines[i]; let parts;
  if (text.length > 3000) parts = [[text, '']]; else { const r = tokens(text, x.lang, stateAt(x, i)); parts = r.parts; if (x.states.length === i + 1) x.states[i + 1] = r.state; }
  if (!marks || !marks.length) return parts.map(([s, k]) => (k ? `<i class="t-${k}">${esc(s)}</i>` : esc(s))).join('');
  let out = '', pos = 0;
  for (const [s, k] of parts) {
    const end = pos + s.length; let a = pos;
    while (a < end) {
      const inside = marks.find((m) => m[0] <= a && m[1] > a), nextM = inside ? null : marks.filter((m) => m[0] > a).sort((p, q) => p[0] - q[0])[0];
      const b = Math.min(end, inside ? inside[1] : nextM ? nextM[0] : end), seg = esc(text.slice(a, b)), inner = k ? `<i class="t-${k}">${seg}</i>` : seg;
      out += inside ? `<mark class="${inside[2]}">${inner}</mark>` : inner; a = b;
    }
    pos = end;
  }
  return out;
}
function marksFor(x, a, b) {
  const by = new Map(), add = (line, c0, c1, cls) => { if (line < a || line >= b || c1 <= c0) return; (by.get(line) || by.set(line, []).get(line)).push([c0, c1, cls]); };
  if (find.open && find.hits.length && find.ver === x.ver) {
    const s = starts(x), from = s[a], to = b < s.length ? s[b] : Infinity; let lo = 0, hi = find.hits.length; while (lo < hi) { const m = (lo + hi) >> 1; if (find.hits[m][1] <= from) lo = m + 1; else hi = m; }
    for (let k = lo; k < find.hits.length && find.hits[k][0] < to; k++) { const [p, q] = find.hits[k], l = lineAt(x, p); add(l, p - s[l], Math.min(q, s[l] + x.lines[l].length) - s[l], k === find.at ? 'hit on' : 'hit'); }
  }
  if (x.brackets) for (const p of x.brackets) { const l = lineAt(x, p); add(l, p - starts(x)[l], p - starts(x)[l] + 1, 'br'); }
  return by;
}
function paint(force) {
  const x = cur; if (!x || !box) return; const ta = x.ta, top = ta.scrollTop, left = ta.scrollLeft, H = ta.clientHeight || ui.pane.clientHeight;
  const a = Math.max(0, Math.floor((top - PADT) / lh) - 6), b = Math.min(x.lines.length, Math.ceil((top + H) / lh) + 6);
  if (force || a !== x.a || b !== x.b || x.pv !== x.ver) {
    x.a = a; x.b = b; x.pv = x.ver; const mk = marksFor(x, a, b); let h = '', g = '';
    for (let i = a; i < b; i++) { h += `<div class="ce-line">${lineHtml(x, i, mk.get(i))}</div>`; g += `<div class="${i === x.line ? 'on' : ''}">${i + 1}</div>`; }
    ui.hl.innerHTML = h; ui.gl.innerHTML = g; box.style.setProperty('--gd', String(Math.max(3, String(x.lines.length).length)));
  }
  ui.hl.style.transform = `translate3d(${PADL - left}px, ${PADT + a * lh - top}px, 0)`;
  ui.gl.style.transform = `translate3d(0, ${PADT + a * lh - top}px, 0)`;
  ui.curl.style.transform = `translate3d(0, ${PADT + x.line * lh - top}px, 0)`;
  ui.curl.hidden = ta.selectionStart !== ta.selectionEnd;
}
function caret(x) {
  if (!x || x !== cur || !box) return; const ta = x.ta, p = ta.selectionDirection === 'backward' ? ta.selectionStart : ta.selectionEnd, line = lineAt(x, p), col = p - starts(x)[line];
  const br = brackets(x, ta.selectionStart === ta.selectionEnd ? p : -1), brKey = br ? br.join() : '', moved = line !== x.line;
  x.line = line; x.col = col; if (brKey !== (x.brackets || []).join()) { x.brackets = br; x.pv = -1; }
  if (moved && x.pv !== -1) { const k = line - x.a, kids = ui.gl.children; for (const c of $$('.on', ui.gl)) c.classList.remove('on'); kids[k]?.classList.add('on'); }
  paint(); status(); told();
}
// The panel beside the text follows the file and the selection.
const told = debounce(() => { if (!ui.ai?.hidden) ai.moved(); }, 160);
const API = {
  st, save, folder: () => (cur ? rootOf(cur.path) : where() && rootOf(where())) || roots()[0] || '', close: () => togglePanel(), go: (v, a) => import('../main.js').then((m) => m.app.go('work', v, a)),
  file() { const x = cur; if (!x) return null; const a = Math.min(x.ta.selectionStart, x.ta.selectionEnd), b = Math.max(x.ta.selectionStart, x.ta.selectionEnd), sel = x.ta.value.slice(a, b).trim() ? x.ta.value.slice(a, b) : ''; return { name: base(x.path), path: x.path, lang: x.lang === 'text' ? '' : x.lang, text: x.ta.value, sel, from: lineAt(x, a) + 1, to: lineAt(x, sel.endsWith('\n') ? b - 1 : b) + 1 }; },
  // Claude Code reads the files on disk, so what is not saved yet would be missing.
  async saved() { const l = tabs.filter(dirty); return !l.length || saveSome(l, 'Save before Claude starts?'); },
};
function togglePanel(quiet) {
  if (!box) return; const o = (st().ai ||= {}); o.open = !o.open; ui.ai.hidden = !o.open; box.classList.toggle('with-ai', o.open); if (o.open) ai.open(ui.ai, API); else ai.close(); shape(); save(); if (quiet !== true) sound.play(o.open ? 'open' : 'back');
}
// The bracket next to the caret and its partner (strings and comments are not skipped: a quick guide, not a parser).
function brackets(x, p) {
  if (p < 0) return null; const v = x.ta.value, O = '([{', C = ')]}';
  for (const at of [p - 1, p]) {
    const c = v[at]; if (!c) continue; let i = O.indexOf(c), d = 1;
    if (i >= 0) { for (let k = at + 1, n = Math.min(v.length, at + 20000); k < n; k++) { if (v[k] === c) d++; else if (v[k] === C[i] && !--d) return [at, k]; } return null; }
    i = C.indexOf(c); if (i >= 0) { for (let k = at - 1, n = Math.max(0, at - 20000); k >= n; k--) { if (v[k] === c) d++; else if (v[k] === O[i] && !--d) return [k, at]; } return null; }
  }
  return null;
}
function keepCaretInView(x) { const ta = x.ta, l = lineAt(x, ta.selectionEnd), y = PADT + l * lh; if (y < ta.scrollTop + lh) ta.scrollTop = y - lh; else if (y + lh * 2 > ta.scrollTop + ta.clientHeight) ta.scrollTop = y + lh * 2 - ta.clientHeight; }
function goLine(x, i, col = 0, end) {
  i = Math.max(0, Math.min(x.lines.length - 1, i)); const p = starts(x)[i] + Math.min(col, x.lines[i].length), ta = x.ta;
  ta.setSelectionRange(p, end ?? p); ta.scrollTop = Math.max(0, PADT + i * lh - ta.clientHeight * 0.38);
  const vis = visCol(x.lines[i], col) * cw; if (vis < ta.scrollLeft || vis > ta.scrollLeft + ta.clientWidth - 60) ta.scrollLeft = Math.max(0, vis - ta.clientWidth / 3);
  caret(x); paint(true);
}
const visCol = (line, col) => { let v = 0; for (let k = 0; k < col && k < line.length; k++) v = line[k] === '\t' ? (Math.floor(v / 4) + 1) * 4 : v + 1; return v; };
let gutDrag = null;
function gutterDown(e) {
  const x = cur; if (!x) return; e.preventDefault(); const r = ui.gut.getBoundingClientRect(), at = (ev) => Math.max(0, Math.min(x.lines.length - 1, Math.floor((ev.clientY - r.top + x.ta.scrollTop - PADT) / lh)));
  const s = starts(x), from = e.shiftKey ? lineAt(x, x.ta.selectionStart) : at(e), span = (l) => { const a = Math.min(from, l), b = Math.max(from, l), end = b + 1 < s.length ? s[b + 1] : x.ta.value.length; x.ta.setSelectionRange(s[a], end); x.ta.focus({ preventScroll: true }); caret(x); };
  span(at(e)); gutDrag = (ev) => span(at(ev)); ui.gut.setPointerCapture(e.pointerId); ui.gut.onpointermove = gutDrag; ui.gut.onpointerup = ui.gut.onpointercancel = () => { ui.gut.onpointermove = null; };
}

// ---------------------------------------------------------------------------------------------------------------
// The line along the bottom: where you are, and what the file is. The parts you can change are buttons.
function status() {
  if (!box) return; const x = cur;
  if (!x) { ui.status.replaceChildren(el(`<span class="faint">${roots().length ? fmt.plural(roots().length, 'folder') + ' · ' + fmt.plural(tabs.length, 'file') + ' open' : 'No folder yet'}</span>`)); return; }
  const ta = x.ta, n = Math.abs(ta.selectionEnd - ta.selectionStart), d = dirty(x);
  const b = (t, tip, run, cls = '') => { const e = el(`<button class="ce-sb ${cls}" title="${esc(tip)}">${t}</button>`); e.onclick = run; return e; };
  ui.status.replaceChildren(
    el(`<span class="ce-st-save ${d ? 'dirty' : ''} ${x.changed ? 'warn' : ''}">${x.readonly ? 'Read-only' : x.gone ? 'Not on disk' : x.changed ? 'Changed on disk' : d ? 'Not saved' : 'Saved'}</span>`),
    el(`<span class="cut grow faint" title="${esc(x.path)}">${esc(rel(x.path))}</span>`),
    b(`Ln ${x.line + 1}, Col ${x.col + 1}${n ? ` <span class="faint">(${n} selected)</span>` : ''}`, 'Go to line (Ctrl+G)', () => quickOpen(':')),
    b(x.unit === '\t' ? 'Tabs' : `Spaces: ${x.unit.length}`, 'How Tab indents', (e) => menu(e.currentTarget, [['\t', 'Tabs'], ['  ', 'Spaces: 2'], ['    ', 'Spaces: 4']].map(([u, l]) => ({ label: l, on: x.unit === u, run: () => { x.unit = u; status(); } })), { side: 'left' })),
    b(ENC[x.enc] || x.enc, 'Encoding', (e) => menu(e.currentTarget, Object.entries(ENC).map(([k, l]) => ({ label: l, on: x.enc === k, run: () => { x.enc = k; changedMeta(x); } })), { side: 'left' })),
    b(x.eol === 'crlf' ? 'CRLF' : 'LF', 'Line ends. Click to switch', () => { x.eol = x.eol === 'crlf' ? 'lf' : 'crlf'; changedMeta(x); }),
    b(langName(x.lang) + (kindOf(x.path) ? ` <span class="faint">${{ server: 'Script', client: 'LocalScript', module: 'ModuleScript' }[kindOf(x.path)]}</span>` : ''), 'Colours as', (e) => menu(e.currentTarget, ['luau', 'js', 'json', 'jsonc', 'cs', 'py', 'md', 'toml', 'yaml', 'ini', 'css', 'html', 'sh', 'sql', 'c', 'text'].map((l) => ({ label: langName(l) + (l === 'jsonc' ? ' with comments' : ''), on: x.lang === l, run: () => { x.lang = x.langSet = l; x.states = [0]; x.ver++; paint(true); shape(); status(); } })), { side: 'left' })),
    b(icon('side'), outlineOn ? 'Hide the outline (Ctrl+Alt+B)' : 'Show the outline (Ctrl+Alt+B)', toggleOutline, outlineOn ? 'on' : ''),
  );
}
function changedMeta(x) { const d = dirty(x); if (d !== x.wasDirty) { x.wasDirty = d; drawTabs(); dotTree(x); } status(); draftSoon(); }

// ---------------------------------------------------------------------------------------------------------------
// The outline: functions, types and headings, to jump to.
const shapeSoon = debounce(() => shape(), 500);
function toggleOutline() { outlineOn = !outlineOn; st().outline = outlineOn; save(); shape(); status(); sound.play('toggle'); }
function shape() {
  if (!box || !cur) return; const l = outlineOn ? outline(cur.lines, cur.lang) : []; ui.out.hidden = !l.length || !ui.ai.hidden;
  if (!l.length) { ui.out.replaceChildren(); return; }
  const head = el(`<div class="ce-sh"><span class="grow">Outline</span><span class="faint num">${l.length}</span></div>`), list = el('<div class="ce-ol"></div>');
  list.append(...l.slice(0, 1500).map((o) => { const b = el(`<button class="ce-o" style="--d:${o.deep}" data-l="${o.line}"><i class="t-${o.k}"></i><span class="cut">${esc(o.name)}</span></button>`); b.onclick = () => { goLine(cur, o.line, 0); cur.ta.focus({ preventScroll: true }); }; return b; }));
  ui.out.replaceChildren(head, list);
}

// ---------------------------------------------------------------------------------------------------------------
// Find and replace in this file.
const searchSoon = debounce(() => search(), 140);
function openFind(rep) {
  if (!cur) return; find.open = true; ui.find.hidden = false; ui.find.classList.toggle('rep', !!rep || ui.find.classList.contains('rep'));
  if (!ui.find.firstChild) {
    const t = (k, label, tip) => { const b = el(`<button class="ce-tg ${find[k] ? 'on' : ''}" title="${esc(tip)}" aria-pressed="${find[k]}">${label}</button>`); b.onclick = () => { find[k] = !find[k]; b.classList.toggle('on', find[k]); b.setAttribute('aria-pressed', find[k]); search(); }; return b; };
    const row1 = el(`<div class="ce-fr"><button class="ce-more" title="Replace (Ctrl+H)">${icon('next')}</button><label class="field">${icon('search')}<input class="q" placeholder="Find" spellcheck="false"></label></div>`), row2 = el(`<div class="ce-fr ce-rr"><span class="ce-more-sp"></span><label class="field">${icon('swap')}<input class="r" placeholder="Replace with" spellcheck="false"></label></div>`);
    row1.append(t('case', 'Aa', 'Match case'), t('word', 'ab', 'Whole word'), t('re', '.*', 'Regular expression'), el('<span class="num faint ce-cnt"></span>'), iconButton('up', 'Previous (Shift+F3)', () => step(-1)), iconButton('down', 'Next (F3, Enter)', () => step(1)), iconButton('x', 'Close (Esc)', closeFind));
    row2.append(button('Replace', () => replaceOne(), { quiet: true }), button('All', () => replaceAll(), { quiet: true, tip: 'Replace all' }));
    ui.find.append(row1, row2);
    $('.ce-more', row1).onclick = () => { ui.find.classList.toggle('rep'); if (ui.find.classList.contains('rep')) $('.r', ui.find).focus(); };
    const q = $('.q', ui.find), r = $('.r', ui.find);
    q.oninput = debounce(() => { find.q = q.value; search(true); }, 90);
    r.oninput = () => { find.rep = r.value; };
    q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); } };
    r.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.ctrlKey ? replaceAll() : replaceOne(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); } };
  }
  const q = $('.q', ui.find), ta = cur.ta, pick = ta.value.slice(ta.selectionStart, ta.selectionEnd);
  if (pick && pick.length < 200 && !pick.includes('\n')) q.value = find.q = pick;
  (rep && q.value ? $('.r', ui.find) : q).focus(); q.select(); search(true);
}
function closeFind() { find.open = false; ui.find.hidden = true; ui.find.classList.remove('rep'); find.hits = []; if (cur) { cur.pv = -1; paint(true); cur.ta.focus({ preventScroll: true }); } }
function pattern() {
  if (!find.q) return null; let src = find.re ? find.q : find.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (find.word) src = `\\b${src}\\b`;
  try { find.err = ''; return new RegExp(src, 'g' + (find.case ? '' : 'i') + 'm'); } catch (e) { find.err = 'Not a valid expression'; return null; }
}
function search(jump) {
  const x = cur; if (!x || !box) return; find.hits = []; find.ver = x.ver; const re = pattern(), v = x.ta.value;
  if (re) { let m; while ((m = re.exec(v)) && find.hits.length < 20000) { if (!m[0].length) { re.lastIndex++; continue; } find.hits.push([m.index, m.index + m[0].length]); } }
  const p = x.ta.selectionStart; find.at = find.hits.length ? Math.max(0, find.hits.findIndex((h) => h[0] >= p)) : -1; if (find.at < 0 && find.hits.length) find.at = 0;
  count(); x.pv = -1; paint(true); if (jump && find.at >= 0) select(find.at, false);
}
function count() { const n = $('.ce-cnt', ui.find); if (n) { n.textContent = find.err || (find.q ? (find.hits.length ? `${find.at + 1} of ${find.hits.length >= 20000 ? '20000+' : find.hits.length}` : 'No results') : ''); n.classList.toggle('bad', !!find.err || (!!find.q && !find.hits.length)); } }
function select(i, focus) { const x = cur, h = find.hits[i]; if (!x || !h) return; find.at = i; const l = lineAt(x, h[0]); goLine(x, l, h[0] - starts(x)[l], h[1]); if (focus) x.ta.focus({ preventScroll: true }); count(); }
function step(d) { if (!cur) return; if (!find.open) return openFind(false); if (find.ver !== cur.ver) search(); if (!find.hits.length) return; select((find.at + d + find.hits.length) % find.hits.length, false); sound.play('nav'); }
function replaceOne() {
  const x = cur; if (!x || x.readonly) return; if (find.ver !== x.ver) search(); const h = find.hits[find.at]; if (!h) return;
  const s = x.ta.selectionStart, e = x.ta.selectionEnd; if (s !== h[0] || e !== h[1]) return select(find.at, false);
  const re = pattern(), text = find.re && re ? x.ta.value.slice(h[0], h[1]).replace(new RegExp(re.source, re.flags.replace('g', '')), find.rep) : find.rep;
  edit(x, h[0], h[1], text); search(); const nxt = find.hits.findIndex((k) => k[0] >= h[0] + text.length); if (find.hits.length) select(nxt < 0 ? 0 : nxt, false);
}
function replaceAll() {
  const x = cur; if (!x || x.readonly) return; const re = pattern(); if (!re) return; const v = x.ta.value; let n = 0; const next = v.replace(re, (...m) => { n++; return find.re ? m[0].replace(new RegExp(re.source, re.flags.replace('g', '')), find.rep) : find.rep; });
  if (!n) return; edit(x, 0, v.length, next, Math.min(x.ta.selectionStart, next.length)); search(); toast(`${fmt.plural(n, 'match', 'matches')} replaced`);
}

// ---------------------------------------------------------------------------------------------------------------
// Go to file (Ctrl+P), go to line (Ctrl+G, or : in Go to file), and search in every file (Ctrl+Shift+F).
async function quickOpen(start = '') {
  const node = el(`<div class="veil"><div class="finder ce-finder"><label class="field">${icon('search')}<input placeholder="File name, or : and a line number" spellcheck="false" autofocus></label><div class="res"></div></div></div>`), i = $('input', node), res = $('.res', node); let at = 0, l = [];
  i.value = typeof start === 'string' ? start : '';
  const lay = layer(node, { action: (a) => { if (a === 'back') { lay.close(); return true; } if (a === 'up' || a === 'down') { at = (at + (a === 'up' ? -1 : 1) + l.length) % Math.max(1, l.length); draw(); return true; } return false; } }); node.onpointerdown = (e) => e.target === node && lay.close();
  const draw = () => { res.replaceChildren(...l.slice(0, 60).map((p, k) => { const b = el(`<button class="fi ${k === at ? 'on' : ''}">${badge(p)}<b>${esc(base(p))}</b><small class="cut">${esc(rel(parent(p)))}</small></button>`); b.onclick = () => { lay.close(); openFile(p); }; return b; })); $('.fi.on', res)?.scrollIntoView({ block: 'nearest' }); };
  const run = () => {
    const q = i.value.trim().toLowerCase(); at = 0;
    if (q[0] === ':') { l = []; res.replaceChildren(el(`<p class="dim" style="padding:.8rem">${cur ? `Enter goes to line ${esc(q.slice(1) || '…')} of ${cur.lines.length}` : 'Open a file first'}</p>`)); return; }
    const score = (p) => { const n = base(p).toLowerCase(); if (!q) return tabs.some((x) => same(x.path, p)) ? 0 : 5; if (n.startsWith(q)) return 1; if (n.includes(q)) return 2; if (p.toLowerCase().includes(q)) return 3; let k = 0; for (const c of n) if (c === q[k]) k++; return k === q.length ? 4 : 9; };
    l = (names || tabs.map((x) => x.path)).map((p) => [score(p), p]).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length).slice(0, 60).map((x) => x[1]); draw();
  };
  i.oninput = run; i.onkeydown = (e) => { if (e.key !== 'Enter') return; e.preventDefault(); if (i.value[0] === ':') { lay.close(); if (cur) { const [ln, c] = i.value.slice(1).split(/[:,]/).map((n) => +n || 0); goLine(cur, (ln || 1) - 1, Math.max(0, c - 1)); cur.ta.focus({ preventScroll: true }); } } else if (l[at]) { lay.close(); openFile(l[at]); } };
  run(); if (!names && roots().length) { const m = await ask('files', { op: 'names', paths: roots() }, { reply: 'fileNames', wait: 20000 }).catch(() => ({ items: [] })); names = m.items || []; setTimeout(() => (names = null), 60000); if (node.isConnected) run(); }
}
function inFiles() {
  if (!roots().length) return addFolder();
  const node = el(`<div class="veil"><div class="finder ce-finder wide"><label class="field">${icon('list')}<input placeholder="Search every file in your folders" spellcheck="false" autofocus></label><div class="res"></div></div></div>`), i = $('input', node), res = $('.res', node), lay = layer(node, { action: (a) => a === 'back' && (lay.close(), true) }); node.onpointerdown = (e) => e.target === node && lay.close(); let n = 0;
  const sel0 = cur ? cur.ta.value.slice(cur.ta.selectionStart, cur.ta.selectionEnd) : ''; if (sel0 && sel0.length < 120 && !sel0.includes('\n')) i.value = sel0;
  const go = async () => {
    const q = i.value, me = ++n; if (q.length < 2) return res.replaceChildren(); res.replaceChildren(el('<div class="spin" style="margin:1rem"></div>'));
    const m = await ask('files', { op: 'search', q, paths: roots() }, { reply: 'fileHits', wait: 30000 }).catch(() => ({ items: [] })); if (me !== n) return;
    const items = m.items || [], groups = new Map(); for (const h of items.slice(0, 400)) (groups.get(h.path) || groups.set(h.path, []).get(h.path)).push(h);
    const out = [el(`<p class="faint ce-hits">${items.length >= 2000 ? 'More than 2000 results; the first ones' : fmt.plural(items.length, 'result')} in ${fmt.plural(groups.size, 'file')}</p>`)];
    for (const [p, hs] of groups) {
      out.push(el(`<div class="ce-gh">${badge(p)}<b>${esc(base(p))}</b><small class="cut faint">${esc(rel(parent(p)))}</small></div>`));
      for (const h of hs) { const t = h.text.trim(), k = t.toLowerCase().indexOf(q.toLowerCase()), b = el(`<button class="fi hit"><span class="num faint ce-hl-n">${h.line}</span><span class="mono cut">${esc(t.slice(Math.max(0, k - 40), k))}<em>${esc(t.substr(k, q.length))}</em>${esc(t.slice(k + q.length, k + 160))}</span></button>`); b.onclick = async () => { lay.close(); await openFile(h.path, h.line, Math.max(0, h.text.toLowerCase().indexOf(q.toLowerCase()))); find.q = q; if (cur) { openFind(false); } }; out.push(b); }
    }
    if (!items.length) out.splice(0, 1, el('<p class="dim" style="padding:.8rem">Nothing found.</p>'));
    res.replaceChildren(...out);
  };
  i.oninput = debounce(go, 240); if (i.value) go();
}
function inCode() { if (cur) send('openPath', { path: cur.path, with: 'code', line: cur.line + 1 }); else if (roots()[0]) send('openPath', { path: where() || roots()[0], with: 'code' }); sound.play('confirm'); }
