// Code: a reader in the manner of VS Code. Folders on the left, files in tabs, the shape of the file on the right. It never
// writes: one key opens the same line in VS Code, where the editing happens.
import { send, ask } from '../host.js';
import { tokens, langOf, langName, outline } from '../highlight.js';
import * as M from '../work-model.js';
import { store } from '../store.js';
import { sound } from '../sound.js';
import { $, $$, el, esc, fmt, icon, menu, toast, iconButton, button, debounce, layer, rem } from '../ui.js';

const LH = 1.46; // rem per line
let box = null, f = null, ui = {}, files = [], cur = null, open = new Set(), tree = new Map(), chars = 8, finds = [], findAt = 0, query = '';
const base = (p) => p.split(/[\\/]/).filter(Boolean).pop() || p, sep = (p) => (p.includes('/') && !p.includes('\\') ? '/' : '\\');
export const roots = () => { const w = M.W(), l = [...(w.folders || []), ...w.projects.map((p) => p.folder).filter(Boolean)]; return [...new Map(l.map((x) => [x.replace(/[\\/]+$/, '').toLowerCase(), x.replace(/[\\/]+$/, '')])).values()]; };

const code = {
  async open(body, frame, { path, line } = {}) {
    f = frame; box = el(`<div class="code"><aside class="tree scroll" aria-label="Files"></aside><section class="ed"><div class="ctabs" role="tablist"></div><div class="find" hidden></div><div class="pane"><div class="txt" tabindex="0"><div class="long"></div></div><canvas class="map" aria-hidden="true"></canvas></div><div class="where"><span class="path cut grow"></span><span class="pos num"></span><span class="lang"></span></div></section><aside class="outl scroll" aria-label="Outline"></aside></div>`); body.append(box);
    ui = { tree: $('.tree', box), tabs: $('.ctabs', box), txt: $('.txt', box), long: $('.long', box), map: $('.map', box), find: $('.find', box), path: $('.path', box), pos: $('.pos', box), lang: $('.lang', box), out: $('.outl', box) };
    f.right.append(button('Go to file', quickOpen, { quiet: true, ic: 'search', tip: 'Ctrl+P' }), button('Find in files', inFiles, { quiet: true, ic: 'list', tip: 'Ctrl+Shift+F' }), button('Edit in VS Code', inCode, { ic: 'out', tip: 'Ctrl+E' }), button('Folder', addFolder, { quiet: true, ic: 'plus' }));
    const m = el('<span class="ln" style="position:absolute;visibility:hidden">0000000000</span>'); ui.long.append(m); chars = m.getBoundingClientRect().width / 10 || 8; m.remove();
    ui.txt.addEventListener('scroll', () => paint(), { passive: true }); new ResizeObserver(() => { if (box?.isConnected) paint(true); }).observe(ui.txt); ui.txt.addEventListener('pointerdown', pickLine); mapDrag();
    for (const r of roots()) open.add(r); await drawTree(); tabs(); if (path) await openFile(path, line || 0); else if (cur) show(cur); else blank();
  },
  close() { box = null; CSS.highlights?.delete('find'); },
  raw(e) {
    const k = e.ctrlKey || e.metaKey, c = e.code, go = (fn) => { e.preventDefault(); fn(); return true; }; if (!box) return false;
    if (k && e.shiftKey && c === 'KeyF') return go(inFiles); if (k && c === 'KeyF') return go(finder); if (k && c === 'KeyP') return go(quickOpen); if (k && c === 'KeyG') return go(() => quickOpen(':')); if (k && c === 'KeyE') return go(inCode); if (k && c === 'KeyW' && cur) return go(() => shut(cur));
    if (k && c === 'Tab' && files.length > 1) return go(() => show(files[(files.indexOf(cur) + (e.shiftKey ? -1 : 1) + files.length) % files.length])); if (c === 'F3') return go(() => step(e.shiftKey ? -1 : 1));
    if (k && c === 'KeyC' && cur && !String(getSelection())) return go(() => { const [a, b] = cur.sel || [cur.line, cur.line]; send('copyText', { text: cur.lines.slice(Math.min(a, b), Math.max(a, b) + 1).join('\n') }); toast(a === b ? 'Line copied' : `${Math.abs(b - a) + 1} lines copied`); });
    if (k && c === 'KeyA' && document.activeElement === ui.txt && cur) return go(() => { cur.sel = [0, cur.lines.length - 1]; paint(true); }); return false;
  },
  action(a) {
    if (document.activeElement !== ui.txt || !cur) return false; const p = Math.floor(ui.txt.clientHeight / (LH * rem())) - 2, d = { up: -1, down: 1, prev: -p, next: p }[a];
    if (d) { cur.line = Math.max(0, Math.min(cur.lines.length - 1, cur.line + d)); cur.sel = null; reveal(cur.line); paint(true); return true; } if (a === 'ok') { inCode(); return true; } return a === 'left' || a === 'right' ? ((ui.txt.scrollLeft += a === 'left' ? -90 : 90), true) : false;
  },
  hints: () => [['CTRL P', 'Go to file', () => quickOpen()], ['CTRL F', 'Find', () => finder()], ['CTRL E', 'Edit in VS Code', () => inCode()], ['back', 'Menu']],
};
export default code;

const blank = () => { ui.long.replaceChildren(el(`<p class="empty" style="padding:3rem">${roots().length ? '<b>Choose a file</b>On the left, or with Ctrl+P.' : '<b>Which folder is your code in?</b>Add it at the top right. Skyvaint only reads inside the folders you add, and never changes a file.'}</p>`)); ui.long.style.cssText = ''; ui.out.replaceChildren(); ui.path.textContent = ui.pos.textContent = ui.lang.textContent = ''; ui.map.width = 0; };
async function addFolder() { const p = await M.pick('folder'); if (!p.path) return; const w = M.W(); (w.folders ||= []).push(p.path); M.saveWork(); await M.loadWork(); open.add(p.path); drawTree(); if (!cur) blank(); }

// ---- the tree: folders are read when they are opened
async function list(path) { if (!tree.has(path)) { const m = await ask('files', { op: 'list', path }, { wait: 15000 }).catch(() => ({ items: [] })); tree.set(path, (m.items || []).sort((a, b) => !!b.dir - !!a.dir || a.name.localeCompare(b.name, 'en', { numeric: true }))); } return tree.get(path); }
async function drawTree() {
  const out = []; const walk = async (path, deep) => { for (const it of await list(path)) { const p = path + sep(path) + it.name; out.push(node(p, it.name, deep, it.dir)); if (it.dir && open.has(p)) await walk(p, deep + 1); } };
  for (const r of roots()) { out.push(node(r, base(r), 0, true, true)); if (open.has(r)) await walk(r, 1); } if (box) ui.tree.replaceChildren(...out);
}
function node(p, name, deep, dir, top) {
  const n = el(`<button class="tn ${top ? 'top' : ''} ${cur && cur.path === p ? 'on' : ''}" style="--d:${deep}" title="${esc(p)}">${dir ? icon('next', open.has(p) ? 'op' : '') : `<i class="ft ${langOf(p)}"></i>`}<span class="cut">${esc(name)}</span></button>`);
  n.onclick = () => { if (!dir) return openFile(p); open.has(p) ? open.delete(p) : open.add(p); drawTree(); };
  n.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'out', label: 'Open in VS Code', run: () => send('openPath', { path: p, with: 'code' }) }, { icon: 'folder', label: 'Show in Explorer', run: () => send('openPath', { path: p, with: 'explorer' }) }, dir && { icon: 'term', label: 'Terminal here', run: () => import('../main.js').then((m) => m.app.go('console', 'terminal', { folder: p })) }, dir && { icon: 'reload', label: 'Read again', run: () => { for (const k of [...tree.keys()]) if (k.startsWith(p)) tree.delete(k); drawTree(); } }, { icon: 'copy', label: 'Copy the path', run: () => send('copyText', { text: p }) }, top && '-', top && { icon: 'x', label: 'Remove from this list', run: () => { const w = M.W(); w.folders = (w.folders || []).filter((x) => x.replace(/[\\/]+$/, '') !== p); M.saveWork(); drawTree(); } }]); }; return n;
}

// ---- files and tabs
export async function openFile(path, line = 0) {
  let x = files.find((y) => y.path === path);
  if (!x) { const m = await ask('files', { op: 'read', path }, { reply: 'fileText', wait: 30000 }).catch((e) => ({ error: e.message })); if (m.error) return toast(m.error, 'bad'); const lang = langOf(path); x = { path, lang, lines: String(m.text).replace(/\r\n?/g, '\n').split('\n'), size: m.size, cut: m.truncated, states: [0], top: 0, left: 0, line: 0 }; x.wide = x.lines.reduce((a, l) => Math.max(a, l.length + (l.match(/\t/g) || []).length * 3), 0); files.push(x); if (files.length > 12) files.shift(); if (m.truncated) toast(`Only the first ${fmt.size(m.text.length)} are shown`); }
  show(x); if (line) { x.line = line - 1; reveal(x.line, true); paint(true); } ui.txt.focus({ preventScroll: true });
}
function show(x) { if (cur) { cur.top = ui.txt.scrollTop; cur.left = ui.txt.scrollLeft; } cur = x; const h = LH * rem(); ui.long.style.cssText = `height:${x.lines.length * h + ui.txt.clientHeight * 0.4}px;width:${Math.ceil((x.wide + 10) * chars)}px`; tabs(); ui.txt.scrollTop = x.top; ui.txt.scrollLeft = x.left; first = -1; paint(true); ui.path.textContent = x.path; ui.lang.textContent = `${langName(x.lang)}, ${fmt.plural(x.lines.length, 'line')}, ${fmt.size(x.size)}`; shape(); for (const n of $$('.tn', ui.tree)) n.classList.toggle('on', n.title === x.path); search(query); }
function shut(x) { const i = files.indexOf(x); files.splice(i, 1); if (cur === x) { cur = null; files.length ? show(files[Math.min(i, files.length - 1)]) : (tabs(), blank()); } else tabs(); }
function tabs() { ui.tabs.replaceChildren(...files.map((x) => { const b = el(`<button class="ctab ${x === cur ? 'on' : ''}" role="tab" title="${esc(x.path)}"><i class="ft ${x.lang}"></i>${esc(base(x.path))}<span class="cx" title="Close">${icon('x')}</span></button>`); b.onclick = (e) => (e.target.closest('.cx') ? shut(x) : show(x)); b.onauxclick = (e) => e.button === 1 && shut(x); return b; })); }
function shape() { const l = outline(cur.lines, cur.lang); ui.out.hidden = !l.length; ui.out.replaceChildren(...l.map((o) => { const b = el(`<button class="on0" style="--d:${o.deep}"><i class="t-${o.k}"></i><span class="cut">${esc(o.name)}</span></button>`); b.onclick = () => { cur.line = o.line; reveal(o.line, true); paint(true); ui.txt.focus({ preventScroll: true }); }; return b; })); }

// ---- the text: only the lines in view exist
let first = -1, last = -1;
const stateAt = (x, i) => { let k = Math.min(i, x.states.length - 1); while (k < i) { x.states[k + 1] = tokens(x.lines[k], x.lang, x.states[k]).state; k++; } return x.states[i]; };
const html = (x, i) => { const t = x.lines[i].length > 4000 ? x.lines[i].slice(0, 4000) + '…' : x.lines[i], r = tokens(t, x.lang, stateAt(x, i)); if (x.states.length === i + 1) x.states[i + 1] = r.state; return r.parts.map(([s, k]) => (k ? `<i class="t-${k}">${esc(s)}</i>` : esc(s))).join(''); };
function paint(force) {
  if (!cur || !box) return; const h = LH * rem(), a = Math.max(0, Math.floor(ui.txt.scrollTop / h) - 8), b = Math.min(cur.lines.length, Math.ceil((ui.txt.scrollTop + ui.txt.clientHeight) / h) + 8); ui.pos.textContent = `Line ${cur.line + 1}`; map();
  if (!force && a === first && b === last) return; first = a; last = b; const [s0, s1] = cur.sel ? [Math.min(...cur.sel), Math.max(...cur.sel)] : [-1, -1]; let out = '';
  for (let i = a; i < b; i++) out += `<div class="ln ${i === cur.line ? 'cur' : ''} ${i >= s0 && i <= s1 ? 'sel-l' : ''}" style="top:${(i * h).toFixed(2)}px" data-i="${i}"><b>${i + 1}</b><span>${html(cur, i) || ' '}</span></div>`;
  ui.long.innerHTML = out; marks();
}
function reveal(i, centre) { const h = LH * rem(), t = i * h, v = ui.txt.clientHeight; if (centre) ui.txt.scrollTop = Math.max(0, t - v * 0.35); else if (t < ui.txt.scrollTop + h) ui.txt.scrollTop = t - h; else if (t + h * 2 > ui.txt.scrollTop + v) ui.txt.scrollTop = t + h * 2 - v; }
function pickLine(e) { const n = e.target.closest('.ln'); if (!n || !cur) return; const i = +n.dataset.i, num = !!e.target.closest('b'); if (num || e.shiftKey) { e.preventDefault(); cur.sel = e.shiftKey ? [cur.sel ? cur.sel[0] : cur.line, i] : [i, i]; } else cur.sel = null; cur.line = i; for (const l of $$('.ln', ui.long)) { const k = +l.dataset.i; l.classList.toggle('cur', k === i); l.classList.toggle('sel-l', !!cur.sel && k >= Math.min(...cur.sel) && k <= Math.max(...cur.sel)); } ui.pos.textContent = `Line ${i + 1}`; }
function inCode() { if (cur) send('openPath', { path: cur.path, with: 'code', line: cur.line + 1 }); else if (roots()[0]) send('openPath', { path: roots()[0], with: 'code' }); sound.play('confirm'); }

// ---- the small picture of the whole file
const INK = { k: '#9b7bff', s: '#8fe0b0', c: '#4b5a6b', n: '#ffbf5c', l: '#ffbf5c', f: '#28c8ff', t: '#7fd7e8', p: '#b9c9dc', a: '#28c8ff', h: '#dddd55', '': '#7d8b9c' };
function map() {
  const c = ui.map, dpr = devicePixelRatio, w = 92, H = ui.txt.clientHeight; if (c.width !== Math.round(w * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(H * dpr); c.style.height = H + 'px'; }
  const g = c.getContext('2d'), n = cur.lines.length, lh = 2.5, h = LH * rem(), all = n * lh, max = Math.max(1, n * h - H * 0.6), off = all > H ? Math.min(1, ui.txt.scrollTop / max) * (all - H) : 0, a = Math.floor(off / lh), b = Math.min(n, a + Math.ceil(H / lh) + 1); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, H); cur.off = off;
  const vy = (ui.txt.scrollTop / h) * lh - off; g.fillStyle = 'rgb(150 185 220 / .10)'; g.fillRect(0, vy, w, (H / h) * lh); if (b - a > 900) return;
  for (let i = a; i < b; i++) { let x = 4; const y = i * lh - off; for (const [t, k] of tokens(cur.lines[i].slice(0, 120), cur.lang, i < cur.states.length ? cur.states[i] : 0).parts) { const lead = t.length - t.trimStart().length, len = t.replace(/\t/g, '    ').length; if (t.trim()) { g.fillStyle = INK[k]; g.globalAlpha = 0.62; g.fillRect(x + lead * 0.8, y, Math.max(0.8, (len - lead) * 0.8), 1.5); } x += len * 0.8; if (x > w) break; } } g.globalAlpha = 1; if (finds.length) { g.fillStyle = '#ffbf5c'; for (const m of finds.slice(0, 3000)) { const y = m.line * lh - off; if (y >= 0 && y < H) g.fillRect(w - 5, y, 5, 2); } }
}
function mapDrag() { const go = (e) => { if (!cur) return; const r = ui.map.getBoundingClientRect(), i = (e.clientY - r.top + (cur.off || 0)) / 2.5; ui.txt.scrollTop = i * LH * rem() - ui.txt.clientHeight / 2; }; ui.map.onpointerdown = (e) => { ui.map.setPointerCapture(e.pointerId); go(e); ui.map.onpointermove = go; }; ui.map.onpointerup = ui.map.onpointercancel = () => { ui.map.onpointermove = null; }; }

// ---- finding: in this file, by name, in every file
function finder() { ui.find.hidden = false; if (!ui.find.firstChild) { const l = el(`<label class="field">${icon('search')}<input placeholder="Find in this file" spellcheck="false"><span class="num faint"></span></label>`); ui.find.append(l, iconButton('up', 'Before (Shift+F3)', () => step(-1)), iconButton('down', 'Next (F3)', () => step(1)), iconButton('x', 'Close', () => { ui.find.hidden = true; search(''); ui.txt.focus(); })); const i = $('input', l); i.oninput = debounce(() => search(i.value), 70); i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ui.find.hidden = true; search(''); ui.txt.focus(); } }; } const i = $('input', ui.find), s = String(getSelection()); if (s && s.length < 80 && !s.includes('\n')) i.value = s; i.focus(); i.select(); search(i.value); }
function search(q) { query = q; finds = []; if (q && cur) { const low = q.toLowerCase(); for (let i = 0; i < cur.lines.length && finds.length < 5000; i++) { const l = cur.lines[i].toLowerCase(); let k = l.indexOf(low); while (k >= 0) { finds.push({ line: i, at: k }); k = l.indexOf(low, k + low.length); } } findAt = Math.max(0, finds.findIndex((m) => m.line >= cur.line)); } const n = $('.num', ui.find); if (n) n.textContent = q ? (finds.length ? `${findAt + 1} of ${finds.length}` : 'Nothing') : ''; if (cur) { marks(); map(); } }
function step(d) { if (!finds.length) return; findAt = (findAt + d + finds.length) % finds.length; cur.line = finds[findAt].line; reveal(cur.line, true); paint(true); const n = $('.num', ui.find); if (n) n.textContent = `${findAt + 1} of ${finds.length}`; }
function marks() { if (!CSS.highlights) return; const rs = []; if (query) { const q = query.toLowerCase(); for (const l of $$('.ln > span', ui.long)) { const nodes = []; const w = document.createTreeWalker(l, NodeFilter.SHOW_TEXT); let all = ''; while (w.nextNode()) { nodes.push([all.length, w.currentNode]); all += w.currentNode.data; } const t = all.toLowerCase(); let k = t.indexOf(q); while (k >= 0) { const r = new Range(), p = (o, end) => { for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i][0] < o || (!end && nodes[i][0] === o) || !i) return [nodes[i][1], Math.min(nodes[i][1].length, o - nodes[i][0])]; }; r.setStart(...p(k)); r.setEnd(...p(k + q.length, true)); rs.push(r); k = t.indexOf(q, k + q.length); } } } CSS.highlights.set('find', new Highlight(...rs)); }

let names = null;
async function quickOpen(start = '') {
  const node = el(`<div class="veil"><div class="finder"><label class="field">${icon('search')}<input placeholder="File name, or : and a line number" spellcheck="false" autofocus></label><div class="res"></div></div></div>`), i = $('input', node), res = $('.res', node); let at = 0, l = []; i.value = typeof start === 'string' ? start : '';
  const lay = layer(node, { action: (a) => { if (a === 'back') { lay.close(); return true; } if (a === 'up' || a === 'down') { at = (at + (a === 'up' ? -1 : 1) + l.length) % Math.max(1, l.length); draw(); return true; } return false; } }); node.onpointerdown = (e) => e.target === node && lay.close();
  const draw = () => { res.replaceChildren(...l.slice(0, 60).map((p, k) => { const b = el(`<button class="fi ${k === at ? 'on' : ''}"><i class="ft ${langOf(p)}"></i><b>${esc(base(p))}</b><small class="cut">${esc(p.slice(0, -base(p).length - 1))}</small></button>`); b.onclick = () => { lay.close(); openFile(p); }; return b; })); $('.fi.on', res)?.scrollIntoView({ block: 'nearest' }); };
  const run = () => { const q = i.value.trim().toLowerCase(); at = 0; if (q[0] === ':') { l = []; res.replaceChildren(el(`<p class="dim" style="padding:.8rem">Enter goes to line ${esc(q.slice(1) || '…')}</p>`)); return; } const score = (p) => { const n = base(p).toLowerCase(); if (!q) return files.some((x) => x.path === p) ? 0 : 5; if (n.startsWith(q)) return 1; if (n.includes(q)) return 2; if (p.toLowerCase().includes(q)) return 3; let k = 0; for (const c of n) if (c === q[k]) k++; return k === q.length ? 4 : 9; }; l = (names || []).map((p) => [score(p), p]).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length).slice(0, 60).map((x) => x[1]); draw(); };
  i.oninput = run; i.onkeydown = (e) => { if (e.key !== 'Enter') return; e.preventDefault(); if (i.value[0] === ':') { lay.close(); if (cur) { cur.line = Math.max(0, Math.min(cur.lines.length, +i.value.slice(1) || 1) - 1); reveal(cur.line, true); paint(true); ui.txt.focus(); } } else if (l[at]) { lay.close(); openFile(l[at]); } };
  run(); if (!names) { const m = await ask('files', { op: 'names', paths: roots() }, { reply: 'fileNames', wait: 20000 }).catch(() => ({ items: [] })); names = m.items || []; setTimeout(() => (names = null), 60000); run(); }
}
function inFiles() {
  const node = el(`<div class="veil"><div class="finder"><label class="field">${icon('list')}<input placeholder="Find in every file" spellcheck="false" autofocus></label><div class="res"></div></div></div>`), i = $('input', node), res = $('.res', node), lay = layer(node, { action: (a) => a === 'back' && (lay.close(), true) }); node.onpointerdown = (e) => e.target === node && lay.close(); let n = 0;
  i.oninput = debounce(async () => { const q = i.value, me = ++n; if (q.length < 2) return res.replaceChildren(); res.replaceChildren(el('<div class="spin" style="margin:1rem"></div>')); const m = await ask('files', { op: 'search', q, paths: roots() }, { reply: 'fileHits', wait: 30000 }).catch(() => ({ items: [] })); if (me !== n) return; res.replaceChildren(...(m.items || []).slice(0, 300).map((h) => { const t = h.text.trim(), k = t.toLowerCase().indexOf(q.toLowerCase()), b = el(`<button class="fi hit"><span class="mono cut">${esc(t.slice(Math.max(0, k - 40), k))}<em>${esc(t.substr(k, q.length))}</em>${esc(t.slice(k + q.length, k + 160))}</span><small>${esc(base(h.path))}, ${h.line}</small></button>`); b.onclick = () => { lay.close(); query = q; openFile(h.path, h.line); }; return b; })); if (!(m.items || []).length) res.replaceChildren(el('<p class="dim" style="padding:.8rem">Nothing found.</p>')); }, 220);
}
export { store };
