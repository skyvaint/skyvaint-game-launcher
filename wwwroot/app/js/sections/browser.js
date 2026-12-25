// Browser. Tabs across the top (or down the left), the address line under them, your bookmarks under that, and a slim rail
// with the Browser's sections and your sites. Every page is an engine view of its own that the shell lays over the stage,
// so nothing here may be drawn on top of it: when a menu or the suggestions need that room, the shell swaps the page for a
// still picture first. How all of it looks is yours: the Customise section (own().look).
// Besides the live page the stage holds the Browser's own sections (new tab, tabs, bookmarks, history, downloads, sites,
// bringing things over, extensions, customise). While one of them is in front the shell hides the live page (op show).
import { app } from '../main.js';
import { send, ask, on } from '../host.js';
import { store, save, watch } from '../store.js';
import { sky } from '../sky.js';
import { widgets, KINDS } from '../desk.js';
import { sound } from '../sound.js';
import { foot } from '../frame.js';
import { $, $$, el, esc, fmt, icon, menu, question, confirm, sheet, toast, row, button, iconButton, toggle, slider, choice, debounce, layers, still } from '../ui.js';

export const ENGINES = { google: ['Google', 'https://www.google.com/search?q=%s'], duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/?q=%s'], bing: ['Bing', 'https://www.bing.com/search?q=%s'], brave: ['Brave Search', 'https://search.brave.com/search?q=%s'], startpage: ['Startpage', 'https://www.startpage.com/sp/search?query=%s'], ecosia: ['Ecosia', 'https://www.ecosia.org/search?q=%s'] };
const WORDS = { yt: ['YouTube', 'https://www.youtube.com/results?search_query=%s'], gh: ['GitHub', 'https://github.com/search?q=%s'], wiki: ['Wikipedia', 'https://en.wikipedia.org/w/index.php?search=%s'], rb: ['Roblox', 'https://www.roblox.com/discover/?Keyword=%s'], df: ['DevForum', 'https://devforum.roblox.com/search?q=%s'], maps: ['Maps', 'https://www.google.com/maps/search/%s'] };
const own = () => store.own.browser;
// How the Browser looks. A key that is not there has the value it has here.
const LOOK = { tabs: 'top', marks: 'on', side: true, shape: 'round', dense: 'normal', bars: 'dark', colour: '', back: 'sky', picture: '', dim: 0.45, tile: 'round', size: 1, clock: true, make: true, lists: true };
const look = () => ({ ...LOOK, ...(own().look || {}) });
const engine = () => ENGINES[own().search] || (String(own().search).includes('%s') ? ['your search engine', own().search] : ENGINES.google);
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const origin = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : ''; } catch { return ''; } };
const isAddress = (t) => /^(https?|file|view-source|edge):/i.test(t) || /^localhost(:\d+)?(\/|$)/i.test(t) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(t) || (/^[^\s/?#]+\.[a-z]{2,}(:\d+)?([/?#]|$)/i.test(t) && !/\s/.test(t));
export function toUrl(text) {
  const t = text.trim(); if (!t) return ''; if (isAddress(t)) return /^[a-z-]+:/i.test(t) && !/^localhost:/i.test(t) ? t : (/^(localhost|\d{1,3}\.)/i.test(t) ? 'http://' : 'https://') + t;
  const m = t.match(/^(\S+)\s+(.+)$/), w = m && WORDS[m[1].toLowerCase()]; return (w ? w[1] : engine()[1]).replace('%s', encodeURIComponent(w ? m[2] : t));
}

// The sections of the Browser. "web" is the live page, or the new tab page when the tab in front has no address.
const VIEWS = [['web', 'Browsing', 'globe'], ['tabs', 'Tabs', 'tabs'], ['bookmarks', 'Bookmarks', 'bookmark'], ['history', 'History', 'history'], ['downloads', 'Downloads', 'download'], ['sites', 'Sites', 'shield'], ['import', 'Bring over', 'swap'], ['extensions', 'Extensions', 'plug'], ['look', 'Customise', 'wand']];
// Places a Roblox developer goes every day, on the new tab page. Their own icons come from the sites themselves.
const MAKE = [['Creator Hub', 'https://create.roblox.com/', 'wand'], ['Creations', 'https://create.roblox.com/dashboard/creations', 'board'], ['Creator docs', 'https://create.roblox.com/docs', 'file'], ['DevForum', 'https://devforum.roblox.com/', 'chat'], ['Luau', 'https://luau.org/', 'code'], ['GitHub', 'https://github.com/', 'branch'], ['Claude', 'https://claude.ai/', 'bulb'], ['ChatGPT', 'https://chatgpt.com/', 'chat']];

let S = { tabs: [], active: '', bookmarks: [], downloads: [], closed: 0 }, box = null, ui = {}, page = 'web', offs = [], asks = [], box0 = '', covered = false, coverSent = false, cutSig = '', full = false, often = [], dropped = false;
let recent = [], today = null, recentAt = 0, extOk = null, exts = [], refresh = null, ticker = 0, bmFolder = null, siteSel = '';
const favs = new Map(), counted = new Map();
const cur = () => S.tabs.find((t) => t.id === S.active), web = (op, d) => send('web', { op, ...d });
const views = () => VIEWS.filter((v) => v[0] !== 'extensions' || extOk);
const learn = (l) => { for (const x of l || []) if (x && x.icon && x.url) favs.set(host(x.url), x.icon); };
on('web', (m) => { for (const k of ['tabs', 'active', 'bookmarks', 'downloads', 'closed']) if (m[k] !== undefined) S[k] = m[k]; learn(S.tabs); learn(S.bookmarks); if (box) draw(); });
on('webDownloads', (m) => { const was = S.downloads.length; S.downloads = m.items || []; if (box) { if (page === 'downloads') again(); nav(); if (S.downloads.length > was) flash(); } });
on('webAsk', (m) => { asks = asks.filter((a) => a.id !== m.id); asks.push(m); if (box) questions(); else toast(`${host(m.origin)} is asking for something in the Browser`); }); on('webAskGone', (m) => { asks = asks.filter((a) => a.id !== m.id); if (box) questions(); });
// The still picture lies pixel on pixel where the page was: stretched by even half a pixel, all its text goes soft.
on('webCover', async (m) => {
  if (!ui.stage || !covered) return; const n = ui.stage; if (!m.img) { n.style.backgroundImage = ''; return; }
  const i = new Image(), s = spot(), d = devicePixelRatio, off = (v) => `${Math.round(v * d) / d - v}px`; i.src = m.img; await i.decode().catch(() => {}); if (!covered || ui.stage !== n) return;
  if (i.naturalWidth) { n.style.backgroundSize = `${i.naturalWidth / d}px ${i.naturalHeight / d}px`; n.style.backgroundPosition = `${off(s.left)} ${off(s.top)}`; } n.style.backgroundImage = `url("${m.img}")`;
});
on('webFull', (m) => { full = !!m.on; box?.classList.toggle('whole', full); document.body.classList.toggle('webfull', full); place(); setTimeout(cover, 60); });
const out = () => { sound.play('back'); app.home(); };
on('webKey', (m) => { if (box && m.run) { if (m.run === 'back') { if (full) web('unfull'); else out(); } else app.keys[m.run]?.(); } else if (box) key(m.key); });
on('webZoom', (m) => { if (box) toast(`${Math.round(m.value * 100)}%`); });
on('webExtension', (m) => { const was = extOk; extOk = true; if (m.items) exts = m.items; if (!box) return; nav(); if (m.error && page === 'extensions') toast(m.error, 'bad'); if (!was) { low(); $$('.bx-vs', ui.stage).forEach((n) => n.replaceChildren(...viewTabs(page, true))); } if (page === 'extensions') again(); });

const browser = {
  bare: true, frame: null,
  async open(root, { view, url, ...args } = {}) {
    box = el(`<div class="br"><div class="br-tabs"><button class="br-menu" title="Exit the Browser" aria-label="Exit the Browser"><svg viewBox="0 0 40 32" aria-hidden="true"><g transform="rotate(-14 20 16)"><path d="M3 16a17 5 0 0 1 34 0"/><circle cx="20" cy="16" r="8.6"/><path d="M3 16a17 5 0 0 0 34 0"/></g></svg><b>Exit</b></button><div class="br-list" role="tablist"></div><button class="ib br-add" title="New tab (Ctrl+T)" aria-label="New tab">${icon('plus')}</button><span class="br-gap"></span></div><div class="br-bar"><div class="br-nav"></div><label class="addr"><span class="lead0"></span><input spellcheck="false" autocomplete="off" aria-label="Address and search"><span class="br-star"></span></label><div class="br-tools"></div></div><div class="br-marks"></div><aside class="br-side"><div class="br-low"></div><div class="br-pins"></div><div class="br-foot"></div></aside><div class="br-ask"></div><section class="br-stage"></section><div class="br-drop" hidden></div><button class="br-out" title="Exit the Browser">${icon('x')}<b>Exit</b></button></div>`); root.replaceChildren(box);
    ui = { nav: $('.br-nav', box), addr: $('.addr input', box), lead: $('.lead0', box), star: $('.br-star', box), tools: $('.br-tools', box), marks: $('.br-marks', box), pins: $('.br-pins', box), list: $('.br-list', box), ask: $('.br-ask', box), low: $('.br-low', box), foot: $('.br-foot', box), stage: $('.br-stage', box), drop: $('.br-drop', box), out: $('.br-out', box) }; ui.out.onclick = out;
    $('.br-menu', box).onclick = () => { sound.play('back'); app.home(); }; $('.br-add', box).onclick = () => { sound.play('confirm'); key('ctrl+t'); }; ui.list.onwheel = (e) => { if (look().tabs === 'top' && !e.shiftKey) ui.list.scrollLeft += e.deltaY; };
    address(); dress(); box0 = ''; page = 'web'; box.dataset.page = 'web';
    new ResizeObserver(() => place()).observe(ui.stage); for (const ms of [850, 1600]) setTimeout(() => place(), ms); // once it has settled, to the fraction of a pixel
    new ResizeObserver(() => marks()).observe(ui.marks);
    offs = [watch('browser', () => { dress(); draw(); stage(true); })]; addEventListener('layers', cover); addEventListener('resize', place); addEventListener('blur', unfocus);
    ticker = setInterval(tick, 5000);
    if (extOk === null) ask('webExtension', { op: 'list' }, { wait: 3000 }).then((m) => { extOk = true; exts = m.items || []; if (box) nav(); }).catch(() => { if (extOk === null) extOk = false; });
    draw(); web('open0', { url: url ? toUrl(url) : '', restore: own().restore }); if (args.q) web('open', { url: toUrl(args.q) }); if (view && view !== 'web' && VIEWS.some((v) => v[0] === view)) show(view, true);
    loadRecent(); for (const [, u] of MAKE) if (!favs.has(host(u))) web('icon', { url: u });
    if (!url) often = (await ask('web', { op: 'suggest', q: '' }, { reply: 'webSuggest', wait: 2500 }).catch(() => ({ items: [] }))).items || []; learn(often); if (box && !(cur() || {}).url) stage(true);
  },
  close() { if (full) { web('unfull'); full = false; } offs.forEach((f) => f()); offs = []; clearInterval(ticker); removeEventListener('layers', cover); removeEventListener('resize', place); web('show', { on: false }); document.body.classList.remove('webon', 'webfull'); sky.hold('web', false); box = null; ui = {}; removeEventListener('blur', unfocus); if (cutSig) web('cut', { holes: [] }); cutSig = ''; covered = false; coverSent = false; dropped = false; shown = null; refresh = null; page = 'web'; },
  goto(view, { url, q } = {}) { if (url || q) { web('open', { url: toUrl(url || q) }); if (page !== 'web') show('web', true); } else if (view && VIEWS.some((v) => v[0] === view)) show(view); },
  wake() { place(true); },
  raw(e) {
    const k = (e.ctrlKey || e.metaKey ? 'ctrl+' : '') + (e.altKey ? 'alt+' : '') + (e.shiftKey ? 'shift+' : '') + ({ Equal: '+', NumpadAdd: '+', Minus: '-', NumpadSubtract: '-', Comma: ',' }[e.code] || e.code.replace(/^(Key|Digit|Numpad)/, '')).toLowerCase();
    if (!/^(ctrl|alt|f\d)/.test(k) || /^ctrl\+[acvxz]$/.test(k)) return false; if (!key(k)) return false; e.preventDefault(); return true;
  },
  action(a) {
    const on0 = document.activeElement === ui.addr; if (a === 'back') { if (on0) { ui.addr.blur(); return true; } if (page !== 'web') { sound.play('back'); show('web', true); return true; } return false; }
    if (a === 'search') { focusAddr(); return true; } if (a === 'prev' || a === 'next') { if (page === 'web') step(a === 'next' ? 1 : -1); else stepView(a === 'next' ? 1 : -1); return true; } if (a === 'menu') { more($('.br-more', box)); return true; }
    if (a === 'alt') { const n = document.activeElement?.closest?.('.alt0'); if (n && n._alt) { n._alt(); return true; } if (page === 'web' && S.active) web('close', { id: S.active }); return true; } return false;
  },
  hints: () => (page === 'web' ? [['search', 'Address'], ['prev', ''], ['next', 'Tabs'], ['back', 'Menu']] : [['move', 'Choose'], ['alt', 'Remove'], ['prev', ''], ['next', 'Sections'], ['back', 'Browsing']]), side: () => [],
};
export default browser;

// ---- where the page goes. The shell is told the place once it stops changing.
let shown = null;
const liveNow = () => { const t = cur(); return !!(t && t.url) && page === 'web'; };
// While the place zooms in or out its boxes read as larger than they are: then the place the stage has in the layout is
// told, or the web page would lie over the column until something else moved it.
function spot() {
  const n = ui.stage, move = n.closest('#place')?.matches('.arrive, .going'); if (!move) return n.getBoundingClientRect(); let left = 0, top = 0;
  for (let e = n; e; e = e.offsetParent) { left += e.offsetLeft; top += e.offsetTop; } return { left, top, width: n.offsetWidth, height: n.offsetHeight };
}
function place(force) {
  if (!box || !ui.stage) return; const r = spot(), live = liveNow() && !covered, k = [r.left, r.top, r.width, r.height, devicePixelRatio].map((v) => Math.round(v * 10) / 10).join();
  if (k !== box0 || force === true) { box0 = k; web('bounds', { x: r.left, y: r.top, w: r.width, h: r.height }); } if (live !== shown || force === true) { shown = live; web('show', { on: live }); }
}
// Something of skyvaint's own over a live page. A menu or the address list: the shell cuts its shape out of the page,
// which goes on playing round it. A whole-screen question: its box is cut out first, and once a still picture of the page
// is there, that takes the page's place behind it. Over the Browser's own sections nothing is sent.
const cover = () => queueMicrotask(cover0); // a menu gets its place right after it opens
const small = (l) => l.el.classList.contains('menu');
function hole(n) {
  const s = spot(); let left = 0, top = 0; // the place it will rest in: a rect would give the middle of its opening move
  for (let e = n; e; e = e.offsetParent) { left += e.offsetLeft; top += e.offsetTop; }
  return { x: left - s.left, y: top - s.top, w: n.offsetWidth, h: n.offsetHeight, r: parseFloat(getComputedStyle(n).borderTopLeftRadius) || 0 };
}
function unfocus() { if (cutSig && !covered) for (const l of [...layers].reverse()) if (small(l)) l.close(); } // a click into the page itself closes a menu
function cover0() {
  if (!box) return; const big = layers.some((l) => !small(l)), n = [...layers.map((l) => (small(l) ? l.el : l.el.querySelector('.ask, .finder') || l.el)), ...(dropped ? [ui.drop] : []), ...(full && ui.out ? [ui.out] : [])], holes = liveNow() || covered ? n.map(hole) : [], sig = holes.map((h) => Object.values(h).map(Math.round).join()).join(';');
  if (big === covered) { if (sig !== cutSig) { cutSig = sig; web('cut', { holes, keep: !layers.length && !dropped }); } return; }
  covered = big; cutSig = sig; if (big) { if (liveNow()) { coverSent = true; web('cover', { on: true, still: !document.body.classList.contains('sending'), holes }); shown = false; } return; }
  web('cut', { holes });
  if (coverSent) { coverSent = false; web('cover', { on: false, holes }); } shown = null; place(); setTimeout(() => { if (!covered && ui.stage) ui.stage.style.backgroundImage = ''; }, 260);
}
// Puts the chosen look on. Everything is an attribute or a colour on .br; css/browser.css does the rest.
function dress() {
  if (!box) return; const o = look(), d = box.dataset; d.tabs = o.tabs; d.side = o.side ? 'on' : 'off'; d.shape = o.shape; d.dense = o.dense; d.bars = o.bars; d.tile = o.tile; box.style.setProperty('--size', o.size); if (o.colour) box.style.setProperty('--ice', o.colour); else box.style.removeProperty('--ice');
  const newOne = page === 'web' && !(cur() || {}).url; d.marks = o.marks === 'on' || (o.marks === 'new' && newOne) ? 'on' : 'off'; requestAnimationFrame(() => place());
}
function restyle(part, quiet) { own().look = { ...(own().look || {}), ...part }; save(); dress(); marks(); if (!quiet) sound.play('toggle'); }

// ---- everything in the column
const again = debounce(() => { if (box && refresh) refresh(); }, 90);
function draw() { const live = liveNow(); document.body.classList.toggle('webon', live); sky.hold('web', live); dress(); nav(); pins(); marks(); tabs(); low(); questions(); if (document.activeElement !== ui.addr) showUrl(); stage(); place(); if (page !== 'web') again(); }
function showUrl() { const t = cur(), u = t ? t.url : ''; ui.addr.value = u ? u.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '') : ''; ui.addr.placeholder = `Search ${engine()[0]} or type an address`; ui.lead.innerHTML = !u ? icon('search') : t.secure === false ? icon('unlock', 'bad') : icon('lock'); ui.lead.title = !u ? '' : t.secure === false ? 'This connection is not private' : `${host(u)}: private connection`; ui.lead.onclick = (e) => { e.preventDefault(); if (u) siteMenu(ui.lead, t); }; }
function nav() {
  const t = cur() || {}, saved = S.bookmarks.find((b) => b.url === t.url), b = [iconButton('back', 'Back (Alt+Left)', () => web('back', { id: t.id })), iconButton('next', 'Forward (Alt+Right)', () => web('forward', { id: t.id })), t.loading ? iconButton('x', 'Stop (Esc)', () => web('stop', { id: t.id })) : iconButton('reload', 'Reload (Ctrl+R)', () => web('reload', { id: t.id }))];
  b[0].disabled = !t.canBack; b[1].disabled = !t.canForward; b[2].disabled = !t.url; ui.nav.replaceChildren(...b); $('.addr', box).classList.toggle('busy', !!t.loading);
  const s = iconButton(saved ? 'bookmarkOn' : 'bookmark', saved ? 'Edit the bookmark' : 'Bookmark this page (Ctrl+D)', (n, e) => { e.preventDefault(); star(); }, saved ? 'on' : ''); s.hidden = !t.url; ui.star.replaceChildren(s);
  const run = S.downloads.filter((d) => d.state === 'running'), dl = iconButton('download', 'Downloads (Ctrl+J)', () => show(page === 'downloads' ? 'web' : 'downloads'), page === 'downloads' ? 'on' : ''); dl.dataset.v = 'downloads'; if (run.length) dl.append(el(`<i class="prog" style="--v:${run.reduce((a, d) => a + (d.total ? d.done / d.total : 0), 0) / run.length}"></i>`));
  const mine = exts.filter((x) => x.on !== false && !x.error).slice(0, 5).map((x) => { const b = iconButton('plug', x.name, (n) => extMenu(n, x), 'br-xt'); if (x.icon) b.innerHTML = `<img src="${esc(x.icon)}" alt="">`; return b; });
  ui.tools.replaceChildren(...mine, ...(extOk ? [iconButton('plug', 'Extensions', extsMenu, 'br-ext')] : []), iconButton('widget', 'Widgets', widgetsMenu, 'br-wdg'), dl, iconButton('wand', 'Customise the Browser', () => show(page === 'look' ? 'web' : 'look'), page === 'look' ? 'on' : ''), iconButton('dots', 'More', (n) => more(n), 'br-more'));
}
// The top right: your extensions, each with its own picture, the list of them all, and the widgets on your desktop.
const addExt = async () => { const f = await ask('pickFile', { kind: 'folder' }, { reply: 'filePicked', wait: 0 }).catch(() => ({})); if (f.path) { send('webExtension', { op: 'add', path: f.path }); sound.play('confirm'); } };
const extOn = (x, v) => { x.on = v; send('webExtension', { op: 'on', id: x.id, on: v }); sound.play('toggle'); nav(); };
const extMenu = (at, x) => menu(at, [{ head: x.name }, x.popup && { icon: 'out', label: 'Open it', sub: 'Its own page, in a tab', run: () => { web('ext', { ext: x.id }); toWeb(); } }, { icon: 'eyeoff', label: 'Switch it off', run: () => extOn(x, false) }, { icon: 'gear', label: 'All extensions', run: () => show('extensions') }], { side: 'left' });
const extsMenu = (at) => menu(at, [{ head: 'Extensions' }, ...exts.map((x) => ({ img: x.icon || undefined, icon: 'plug', label: x.name || x.id, on: x.on !== false, run: () => extOn(x, x.on === false) })), exts.length && '-', { icon: 'plus', label: 'Add from a folder', sub: 'An unpacked extension', run: addExt }, { icon: 'gear', label: 'All extensions', run: () => show('extensions') }], { side: 'left' });
const widgetsMenu = (at) => menu(at, [{ head: 'Widgets on the desktop' }, ...widgets.all().map((x) => ({ icon: (KINDS[x.kind] || KINDS.custom)[1], label: widgets.name(x), on: x.enabled !== false, run: () => { x.enabled = x.enabled === false; widgets.keep(); sound.play('toggle'); } })), widgets.all().length && '-', { icon: 'plus', label: 'Add one', run: () => setTimeout(() => menu(at, [{ head: 'Add a widget' }, ...['clock', 'date', 'calendar', 'perf', 'net', 'music', 'note', 'countdown'].map((k) => ({ icon: KINDS[k][1], label: KINDS[k][0], run: () => { widgets.add(k); sound.play('pick'); toast(`${KINDS[k][0]} is on your desktop`, 'good'); } }))], { side: 'left' }), 0) }, { icon: 'gear', label: 'All widgets', run: () => app.go('settings', 'widgets') }], { side: 'left' });
const iconOf = (x) => x.icon || favs.get(host(x.url)) || '';
const pic = (x, cls = '') => { const ic = iconOf(x); return ic ? `<img class="fav ${cls}" src="${esc(ic)}" alt="" draggable="false">` : `<span class="fav ph ${cls}">${esc((host(x.url) || x.title || '·')[0] || '·').toUpperCase()}</span>`; };
const openAt = (url, e) => web('open', { url, background: !!(e && (e.ctrlKey || e.button === 1)) });
const toWeb = () => { if (page !== 'web') show('web', true); };
// Opens an address from one of the sections: in the empty tab in front if there is one, else in a new tab.
function visit(url, e) { const bg = !!(e && (e.ctrlKey || e.button === 1)), t = cur(); sound.play('confirm'); if (bg) return web('open', { url, background: true }); if (t && !t.url) web('go', { id: t.id, url }); else web('open', { url }); toWeb(); }
function pins() {
  const l = own().pins || []; ui.pins.hidden = !l.length; ui.pins.replaceChildren(...l.map((p, i) => { const t = S.tabs.find((x) => host(x.url) === host(p.url)), b = el(`<button class="pin0 ${t ? 'open' : ''} ${t && t.id === S.active ? 'on' : ''}" title="${esc(p.title || host(p.url))}">${pic({ ...p, icon: p.icon || (t && t.icon) })}</button>`); b.onclick = (e) => { if (t && !e.ctrlKey) { web('activate', { id: t.id }); toWeb(); } else openAt(p.url, e); }; b.onauxclick = (e) => e.button === 1 && openAt(p.url, e); b.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'edit', label: 'Edit', run: () => editPin(p) }, { icon: 'back', label: 'Move left', off: !i, run: () => shiftPin(i, -1) }, { icon: 'next', label: 'Move right', off: i === l.length - 1, run: () => shiftPin(i, 1) }, '-', { icon: 'x', label: 'Remove', danger: true, run: () => { l.splice(i, 1); save(); pins(); stage(true); } }]); }; return b; }));
}
function shiftPin(i, d) { const l = own().pins; l.splice(i + d, 0, l.splice(i, 1)[0]); save(); pins(); stage(true); }
async function editPin(p, seed) { const v = await question({ title: p ? 'Edit this site' : 'Pin a site', fields: [{ key: 'url', label: 'Address', value: p ? p.url : seed ? seed.url : (cur() || {}).url, need: true, hint: 'youtube.com' }, { key: 'title', label: 'Name', value: p ? p.title : seed ? seed.title : (cur() || {}).title }] }); if (!v) return; const u = toUrl(v.url), n = { url: u, title: v.title || host(u), icon: (S.tabs.find((t) => host(t.url) === host(u)) || p || {}).icon || favs.get(host(u)) || '' }; if (p) Object.assign(p, n); else (own().pins ||= []).push(n); save(); sound.play('star'); web('icon', { url: u }); pins(); stage(true); }
const pinIt = (x) => { (own().pins ||= []).push({ url: x.url, title: x.title || host(x.url), icon: iconOf(x) }); save(); sound.play('star'); toast('Kept with your sites', 'good'); pins(); stage(true); };
on('webIcon', (m) => { if (!m.icon) return; const h = host(m.url), had = favs.get(h); favs.set(h, m.icon); for (const p of own()?.pins || []) if (host(p.url) === h && p.icon !== m.icon) { p.icon = m.icon; save(); if (box) pins(); } if (box && had !== m.icon && page === 'web' && !(cur() || {}).url) stage(); });

// The bookmarks bar: loose bookmarks in their own order, then the folders. What does not fit goes behind the arrow.
const markMenu = (at, b) => menu(at, [{ icon: 'plus', label: 'Open in a new tab', run: () => web('open', { url: b.url, background: true }) }, { icon: 'edit', label: 'Edit', run: () => editMark(b) }, { icon: 'link', label: 'Copy the address', run: () => { send('copyText', { text: b.url }); toast('Copied'); } }, '-', { icon: 'trash', label: 'Delete', danger: true, run: () => dropMark(b) }]);
const asRow = (b) => ({ img: iconOf(b) || undefined, icon: 'globe', label: b.title || host(b.url), run: () => visit(b.url) });
let marked = '';
function marks() {
  if (!box || box.dataset.marks !== 'on') { marked = ''; return; } const w = ui.marks.clientWidth, k = [w, page, S.bookmarks.map((b) => b.id + b.title + b.url + (b.folder || '') + (iconOf(b) ? 1 : 0)).join()].join('|'); if (k === marked) return; marked = k;
  const loose = S.bookmarks.filter((b) => !b.folder), folders = [...new Set(S.bookmarks.map((b) => b.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  if (!S.bookmarks.length) { const n = el('<span class="br-none">Your bookmarks go here. Ctrl+D keeps the page you are on.</span>'); ui.marks.replaceChildren(n, button('Bring them from another browser', () => show('import'), { quiet: true, ic: 'swap' })); return; }
  const one = (b) => { const n = el(`<button class="bm" title="${esc(`${b.title || ''}\n${b.url}`)}">${pic(b)}<span class="cut">${esc(b.title || host(b.url))}</span></button>`); n.onclick = (e) => { if (e.ctrlKey) return visit(b.url, e); sound.play('confirm'); navigate(b.url); }; n.onauxclick = (e) => e.button === 1 && visit(b.url, e); n.oncontextmenu = (e) => { e.preventDefault(); markMenu({ x: e.clientX, y: e.clientY }, b); }; return n; };
  const dir = (f) => { const l = S.bookmarks.filter((b) => b.folder === f), n = el(`<button class="bm dir">${icon('folder', 'fav')}<span class="cut">${esc(f)}</span></button>`); n.onclick = () => { sound.play('open'); menu(n, [...l.slice(0, 40).map(asRow), '-', ...(l.length <= 30 ? [{ icon: 'out', label: `Open all ${l.length}`, run: () => l.forEach((b) => web('open', { url: b.url, background: true })) }] : []), { icon: 'bookmark', label: 'See the folder', run: () => { bmFolder = f; show('bookmarks'); } }]); }; return n; };
  const all = [...loose.slice(0, 60).map((b) => [one(b), asRow(b)]), ...folders.map((f) => [dir(f), { icon: 'folder', label: f, run: () => { bmFolder = f; show('bookmarks'); } }])]; ui.marks.replaceChildren(...all.map((x) => x[0]));
  const end = ui.marks.getBoundingClientRect().right - 44, over = all.filter(([n]) => n.getBoundingClientRect().right > end); if (!over.length) return; over.forEach(([n]) => n.remove());
  const m = iconButton('next', `${over.length} more`, (n) => menu(n, over.slice(0, 40).map((x) => x[1])), 'bm-more'); ui.marks.append(m);
}
let front = '';
function tabs() {
  const list = ui.list, keep = [list.scrollLeft, list.scrollTop], kids = []; let drag = null;
  for (const t of S.tabs) {
    const b = el(`<div class="tab0 ${t.id === S.active ? 'on' : ''} ${t.sleeping ? 'zz' : ''}" role="tab" tabindex="0" draggable="true" title="${esc(t.title || t.url || 'New tab')}${t.sleeping ? '\nAsleep, so it uses no memory' : ''}">${t.loading ? '<i class="spin"></i>' : t.url ? pic(t) : icon('aurora', 'fav')}<span class="cut grow">${esc(t.title || host(t.url) || 'New tab')}</span></div>`);
    if (t.audible || t.muted) b.append(iconButton(t.muted ? 'mute' : 'sound', t.muted ? 'Let it play' : 'Mute this tab', (n, e) => { e.stopPropagation(); web('mute', { id: t.id, on: !t.muted }); })); b.append(iconButton('x', 'Close (Ctrl+W)', (n, e) => { e.stopPropagation(); web('close', { id: t.id }); }, 'shut'));
    b.onclick = () => { sound.play('nav'); web('activate', { id: t.id }); toWeb(); }; b.onkeydown = (e) => { if (e.key === 'Enter') b.click(); if (e.key === 'Delete') web('close', { id: t.id }); }; b.onauxclick = (e) => e.button === 1 && web('close', { id: t.id }); b.oncontextmenu = (e) => { e.preventDefault(); tabMenu({ x: e.clientX, y: e.clientY }, t); };
    b.ondragstart = (e) => { drag = t.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.url); b.classList.add('drag'); }; b.ondragend = () => { drag = null; b.classList.remove('drag'); $$('.over', list).forEach((n) => n.classList.remove('over')); };
    b.ondragover = (e) => { if (drag && drag !== t.id) { e.preventDefault(); $$('.over', list).forEach((n) => n.classList.remove('over')); b.classList.add('over'); } }; b.ondrop = (e) => { e.preventDefault(); if (drag && drag !== t.id) web('move', { id: drag, index: S.tabs.indexOf(t) }); }; kids.push(b);
  }
  list.replaceChildren(...kids); [list.scrollLeft, list.scrollTop] = keep; if (front !== S.active) { front = S.active; $('.tab0.on', list)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}
function tabMenu(at, t) {
  const i = S.tabs.indexOf(t); menu(at, [{ icon: 'reload', label: 'Reload', off: !t.url, run: () => web('reload', { id: t.id }) }, { icon: 'copy', label: 'Duplicate', off: !t.url, run: () => web('open', { url: t.url }) }, { icon: 'pin', label: 'Keep it with my sites', off: !t.url, run: () => pinIt({ url: new URL(t.url).origin, title: host(t.url), icon: t.icon }) }, { icon: t.muted ? 'sound' : 'mute', label: t.muted ? 'Let it play' : 'Mute', run: () => web('mute', { id: t.id, on: !t.muted }) }, { icon: 'moon', label: 'Put it to sleep', sub: 'Frees its memory until you come back', off: t.sleeping || !t.url || t.id === S.active, run: () => web('sleep', { id: t.id }) }, { icon: 'link', label: 'Copy the address', off: !t.url, run: () => { send('copyText', { text: t.url }); toast('Copied'); } }, '-',
    { icon: 'x', label: 'Close', key: 'Ctrl+W', run: () => web('close', { id: t.id }) }, { label: 'Close the others', off: S.tabs.length < 2, run: () => web('closeMany', { ids: S.tabs.filter((x) => x !== t).map((x) => x.id) }) }, { label: look().tabs === 'top' ? 'Close the ones to the right' : 'Close the ones below', off: i === S.tabs.length - 1, run: () => web('closeMany', { ids: S.tabs.slice(i + 1).map((x) => x.id) }) }, { icon: 'history', label: 'Open the last closed tab', key: 'Ctrl+Shift+T', off: !S.closed, run: () => web('reopen') }]);
}
// The rail opens the sections; the one in front is lit. Your sites are under them.
const LOW = [['tabs', 'tabs', 'All tabs (Ctrl+Shift+A)'], ['bookmarks', 'bookmark', 'Bookmarks (Ctrl+Shift+O)'], ['history', 'history', 'History (Ctrl+H)'], ['downloads', 'download', 'Downloads (Ctrl+J)'], ['sites', 'shield', 'Sites and what they may use']];
function low() {
  const one = ([v, ic, l]) => { const n = iconButton(ic, l, () => show(page === v ? 'web' : v), page === v ? 'on' : ''); n.dataset.v = v; return n; };
  ui.low.replaceChildren(...LOW.map(one), ...(extOk ? [one(['extensions', 'plug', 'Extensions'])] : [])); ui.foot.replaceChildren(one(['look', 'wand', 'Customise the Browser']), iconButton('gear', 'Browser settings', () => app.go('settings', 'browser')));
}
const flash = () => { const n = $('.ib[data-v=downloads]', ui.tools); n?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 700, easing: 'ease-out' }); };

async function editMark(b) { const v = await question({ title: b.id ? 'Bookmark' : 'New bookmark', also: b.id ? { label: 'Delete', danger: true } : null, fields: [{ key: 'title', label: 'Name', value: b.title, need: true }, { key: 'url', label: 'Address', value: b.url, need: true }, { key: 'folder', label: 'Folder', value: b.folder || '', list: [...new Set(S.bookmarks.map((x) => x.folder).filter(Boolean))], hint: 'None, or a new name' }] }); if (!v) return; if (v.also) dropMark(b); else { web('bookmark', { id: b.id || '', title: v.title, url: toUrl(v.url), folder: v.folder }); sound.play('star'); } }
function dropMark(b) { web('bookmarkDelete', { id: b.id }); sound.play('back'); toast(`Deleted ${b.title || host(b.url)}`, '', { label: 'Undo', run: () => web('bookmark', { id: '', title: b.title, url: b.url, folder: b.folder || '' }) }); }
function star() { const t = cur(); if (!t || !t.url) return; const b = S.bookmarks.find((x) => x.url === t.url); if (b) return editMark(b); web('bookmark', { title: t.title, url: t.url, folder: '' }); sound.play('star'); toast('Bookmarked', 'good', { label: 'Edit', run: () => { const n = S.bookmarks.find((x) => x.url === t.url); if (n) editMark(n); } }); }
export async function clear() {
  const v = await question({ title: 'Clear browsing data', text: 'Signing out of sites happens only if you clear cookies.', ok: 'Clear it', danger: true, two: true, fields: [{ key: 'since', label: 'From', type: 'select', full: true, options: [['3600', 'The last hour'], ['86400', 'The last day'], ['604800', 'The last week'], ['0', 'The beginning']], value: '86400' }, { key: 'history', label: 'History', type: 'switch', value: true }, { key: 'cache', label: 'Pictures and files kept for speed', type: 'switch', value: true }, { key: 'cookies', label: 'Cookies and site data (signs you out)', type: 'switch', value: false }, { key: 'downloads', label: 'The list of downloads', type: 'switch', value: false }] });
  if (v) { web('clear', { since: +v.since, history: v.history, cache: v.cache, cookies: v.cookies, downloads: v.downloads }); toast('Cleared', 'good'); recentAt = 0; if (box && page === 'history') show('history', true); }
}

// ---- a site asks for something: the answer is given in a bar above the page
const KIND = { microphone: ['mic', 'use your microphone'], camera: ['film', 'use your camera'], both: ['film', 'use your camera and microphone'], location: ['globe', 'know where you are'], notifications: ['alert', 'send you notifications'], clipboard: ['copy', 'read what you copied'], downloads: ['download', 'download several files'], midi: ['music', 'use your music devices'], sensors: ['cpu', 'read this device’s sensors'], window: ['full', 'arrange windows on your screens'], fonts: ['edit', 'see your fonts'], external: ['out', 'open a program on this PC'] };
const KNAME = { microphone: 'Microphone', camera: 'Camera', both: 'Camera and microphone', location: 'Location', notifications: 'Notifications', clipboard: 'Clipboard', downloads: 'Several downloads', midi: 'Music devices', sensors: 'Sensors', window: 'Window placement', fonts: 'Fonts', external: 'Programs on this PC' };
function questions() { ui.ask.replaceChildren(...asks.slice(0, 3).map((a) => { const [ic, t] = KIND[a.kind] || ['info', 'do something that needs your permission'], n = el(`<div class="pq">${icon(ic)}<p><b>${esc(host(a.origin) || a.origin)}</b> wants to ${t}${a.what ? `: ${esc(a.what)}` : ''}.</p><div></div></div>`), say = (allow, keep) => { web('answer', { id: a.id, allow, keep }); sound.play(allow ? 'confirm' : 'back'); asks = asks.filter((x) => x !== a); questions(); }; $('div', n).append(button('Allow', () => say(true, a.kind !== 'external'), { main: true }), button('Just once', () => say(true, false)), button('No', () => say(false, a.kind !== 'external'), { quiet: true })); return n; })); }
async function siteMenu(at, t) { const m = await ask('web', { op: 'site', url: t.url }, { reply: 'webSite', wait: 2500 }).catch(() => ({ items: [] })); menu(at, [{ head: `${host(t.url)}, ${t.secure === false ? 'not private' : 'private connection'}` }, ...(m.items || []).map((p) => ({ icon: (KIND[p.kind] || ['info'])[0], label: KNAME[p.kind] || p.kind, sub: p.allow ? 'Allowed. Choose to ask again' : 'Blocked. Choose to ask again', run: () => web('siteReset', { url: t.url, kind: p.kind }) })), { icon: 'shield', label: 'All about this site', run: () => { siteSel = origin(t.url); show('sites'); } }, { icon: 'link', label: 'Copy the address', run: () => { send('copyText', { text: t.url }); toast('Copied'); } }, { icon: 'trash', label: 'Clear what this site keeps', sub: 'Signs you out of it', danger: true, run: () => web('siteClear', { url: t.url }) }]); }

// ---- the address line, with suggestions under it
function suggest(i, put, done) {
  let items = [], at = -1, typed = '', n = 0; const draw0 = () => put(items.map((x, k) => { const b = el(`<button class="lnk0 ${k === at ? 'on' : ''}" tabindex="-1">${x.ic ? icon(x.ic, 'fav') : pic(x)}<span class="grow"><span class="cut">${esc(x.title)}</span>${x.sub ? `<small class="cut">${esc(x.sub)}</small>` : ''}</span></button>`); b.onpointerdown = (e) => { e.preventDefault(); go0(x, e); }; return b; }));
  const go0 = (x, e) => { i.blur(); done(); if (x.tab) { web('activate', { id: x.tab }); toWeb(); } else if (e && e.altKey) web('open', { url: x.url }); else navigate(x.url, e && (e.ctrlKey || e.button === 1)); };
  const first = (q) => { const m = q.match(/^(\S+)\s+(.+)$/), w = m && WORDS[m[1].toLowerCase()]; return isAddress(q) ? { ic: 'globe', title: q, sub: 'Go to this address', url: toUrl(q) } : { ic: 'search', title: w ? m[2] : q, sub: `Search ${w ? w[0] : engine()[0]}`, url: toUrl(q) }; };
  i.oninput = async (e) => {
    typed = i.value; at = 0; const q = typed.trim(), me = ++n; if (!q) { items = []; at = -1; return put(null); } const ql = q.toLowerCase(), open0 = S.tabs.filter((t) => t.url && (t.title + ' ' + t.url).toLowerCase().includes(ql)).slice(0, 3).map((t) => ({ ...t, tab: t.id, sub: 'Open tab' })); items = [first(q), ...open0, ...items.filter((x) => !x.tab && x.keep && (x.title + x.url).toLowerCase().includes(ql))]; draw0();
    const m = await ask('web', { op: 'suggest', q, online: own().suggest !== false }, { reply: 'webSuggest', wait: 2500 }).catch(() => ({ items: [] })); if (me !== n || document.activeElement !== i) return; const seen = new Set(open0.map((x) => x.url)); items = [first(q), ...open0, ...(m.items || []).filter((x) => x.url && !seen.has(x.url)).slice(0, 8).map((x) => ({ ...x, sub: host(x.url), keep: true })), ...(m.words || []).filter((w) => w.toLowerCase() !== ql).slice(0, 5).map((w) => ({ ic: 'search', title: w, url: toUrl(w), sub: '' }))];
    const top = (m.items || [])[0], h = top && host(top.url); if (h && h.startsWith(ql) && /insert/.test(e.inputType || '') && i.selectionStart === typed.length) { i.value = typed + h.slice(ql.length); i.setSelectionRange(typed.length, i.value.length); items[0] = { ...top, sub: h, url: top.url, title: top.title || h }; } draw0();
  };
  i.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!items.length) return; e.preventDefault(); e.stopPropagation(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; i.value = at ? (items[at].ic ? items[at].title : items[at].url.replace(/^https:\/\/(www\.)?/, '')) : typed; draw0(); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const x = at > 0 || (at === 0 && items[0] && !items[0].ic) ? items[at] : { url: e.ctrlKey && /^[\w-]+$/.test(i.value.trim()) ? `https://www.${i.value.trim()}.com` : toUrl(i.value) }; if (x.url || x.tab) go0(x, { altKey: e.altKey, ctrlKey: false }); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); items = []; put(null); i.blur(); done(); }
  };
}
function navigate(url, background) { const t = cur(); if (!url) return; sound.play('confirm'); if (background || !t) web('open', { url, background: !!background }); else web('go', { id: t.id, url }); if (!background) toWeb(); }
function address() {
  const i = ui.addr, drop = (rows) => { ui.drop.hidden = !rows; ui.drop.replaceChildren(...(rows || [])); if (rows) { const a = $('.addr', box).getBoundingClientRect(), b = box.getBoundingClientRect(); Object.assign(ui.drop.style, { left: a.left - b.left + 'px', top: a.bottom - b.top + 4 + 'px', width: a.width + 'px' }); } dropped = !!rows; cover(); }, shut = () => { drop(null); showUrl(); };
  suggest(i, drop, shut); i.onfocus = () => { const t = cur(); if (t && t.url) i.value = t.url; setTimeout(() => i.select(), 0); }; i.onblur = () => setTimeout(() => { if (box && document.activeElement !== i) shut(); }, 60);
}
function focusAddr() { ui.addr.focus(); ui.addr.select(); }

// ---- effects shared by every section
const GLYPHS = '░▒▓▚▞▖▗▘▝<>/\\|=+*#01';
// Text that decodes into place, letter by letter.
function scramble(n, text, ms = 720) {
  n.textContent = text; if (still() || !text || document.body.dataset.vfx === 'off') return; const t0 = performance.now(), L = [...text];
  const tick = (now) => { const p = Math.min(1, (now - t0) / ms); n.textContent = L.map((c, i) => { const a = (i / L.length) * 0.6; return c === ' ' || p >= a + 0.4 ? c : p >= a ? GLYPHS[(Math.random() * GLYPHS.length) | 0] : '\u2007'; }).join(''); if (p < 1) requestAnimationFrame(tick); else n.textContent = text; };
  requestAnimationFrame(tick);
}
// A number that counts up to its value (from where it was last time, so a redraw does not count from zero again).
function count(b, to, f = fmt.num, k) {
  const key = k || b.dataset.k; if (to === null || to === undefined || Number.isNaN(to)) { b.textContent = '—'; return; } const from = counted.has(key) ? counted.get(key) : 0; counted.set(key, to); const show0 = (v) => { b.textContent = f(v); };
  if (still() || from === to || typeof to !== 'number') return show0(to); const t0 = performance.now(), ms = 900;
  const tick = (now) => { const p = Math.min(1, (now - t0) / ms), e = 1 - (1 - p) ** 3; show0(p < 1 ? (f === fmt.size ? from + (to - from) * e : Math.round(from + (to - from) * e)) : to); if (p < 1 && b.isConnected) requestAnimationFrame(tick); else show0(to); };
  requestAnimationFrame(tick);
}
// The dot matrix behind a section: a field of faint dots, lit where the pointer is. Only the light moves.
function glow(n) { const i = $('.hx i', n); if (!i) return; let raf = 0, x = 0, y = 0; n.addEventListener('pointermove', (e) => { const r = n.getBoundingClientRect(); x = e.clientX - r.left; y = e.clientY - r.top; if (!raf) raf = requestAnimationFrame(() => { raf = 0; i.style.transform = `translate(${x}px, ${y}px)`; }); }, { passive: true }); n.addEventListener('pointerleave', () => { i.style.transform = ''; }); }
const hover = (n) => { n.addEventListener('pointerenter', () => { if (store.cfg.sound.hover) sound.play('hover'); }); return n; };
const empty = (t) => el(`<p class="bx-empty">${esc(t)}</p>`);
function field(hint, run, enter) { const f = el(`<label class="field bx-f">${icon('search')}<input placeholder="${esc(hint)}" spellcheck="false" autocomplete="off" aria-label="${esc(hint)}"></label>`), i = $('input', f); i.oninput = debounce(() => run(i.value.trim().toLowerCase()), 110); if (enter) i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); enter(i.value.trim()); } }; return f; }
// Keeps the focus on the same thing when a list is drawn again.
function keepFocus(list, fill) { const a = document.activeElement, k = a && list.contains(a) ? a.closest('[data-k]')?.dataset.k : null; fill(); if (k) $(`[data-k="${CSS.escape(k)}"]`, list)?.focus({ preventScroll: true }); }

// Old section out, new one in; the direction follows the order of the sections.
function swap(n, dir = 0, quiet) {
  for (const o of [...ui.stage.children]) { if (o.classList.contains('gone')) continue; o.classList.add('gone'); if (still() || quiet || !n) { o.remove(); continue; } o.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-dir * 2}rem)` }], { duration: 110, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished.then(() => o.remove(), () => o.remove()); }
  if (!n) return; if (quiet) n.classList.add('nofade'); ui.stage.append(n);
  if (!still() && !quiet) n.animate([{ opacity: 0, transform: `translateX(${dir * 3}rem)` }, { opacity: 1, transform: 'none' }], { delay: 100, fill: 'backwards', duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
function show(v, quiet) {
  if (!box) return; if (!VIEWS.some((x) => x[0] === v) || (v === 'extensions' && !extOk)) v = 'web'; const vs = views().map((x) => x[0]), was = page, dir = Math.sign(vs.indexOf(v) - vs.indexOf(was)) || 1;
  if (!quiet && v !== was) sound.play(v === 'web' ? 'back' : was === 'web' ? 'open' : 'toggle'); page = v; refresh = null; box.dataset.page = v;
  if (v === 'web') { drawn = ''; if (liveNow()) swap(null, -dir); else newTab(true, dir); }
  else { const n = PAGES[v](); swap(n, dir, v === was); requestAnimationFrame(() => { if (page === v && !layers.length && document.activeElement !== ui.addr && !n.contains(document.activeElement)) $('.bx-v.on', n)?.focus({ preventScroll: true }); }); }
  draw(); foot();
}
function stepView(d) { const vs = views().map((x) => x[0]), i = vs.indexOf(page); show(vs[(i + d + vs.length) % vs.length]); }
function viewTabs(v, quiet) { return views().map(([id, label, ic], i) => { const b = el(`<button class="bx-v ${id === v ? 'on' : ''} ${quiet ? 'nofade' : ''}" role="tab" aria-selected="${id === v}" style="--i:${i}">${icon(ic)}<span>${esc(id === 'web' && !(cur() || {}).url ? 'New tab' : label)}</span></button>`); b.onclick = () => { if (page !== id) show(id); }; return hover(b); }); }

// The frame of a section: the sections, a heading that decodes, numbers that count, and the section's own buttons.
function pageOf(v, { title, sub = '', stats = [], acts = [] }) {
  const n = el(`<div class="bx-p" data-v="${v}"><div class="hx" aria-hidden="true"><i></i></div><div class="bx-in"><nav class="bx-vs" role="tablist" aria-label="Browser sections"></nav><header class="bx-h"><h1 class="bx-t"></h1>${sub ? `<p class="bx-sub">${esc(sub)}</p>` : ''}<div class="bx-bar"><div class="bx-stats"></div><span class="grow"></span><div class="bx-acts"></div></div></header><div class="bx-b"></div></div></div>`);
  $('.bx-vs', n).append(...viewTabs(v)); scramble($('.bx-t', n), title); $('.bx-acts', n).append(...acts.filter(Boolean)); glow(n);
  const P = { n, b: $('.bx-b', n), scroller: $('.bx-in', n), st: [], add(to, label, f) { const s = el(`<span class="bx-st" style="--i:${P.st.length}"><b class="num" data-k="${v}:${esc(label)}">0</b><small>${esc(label)}</small></span>`); $('.bx-stats', n).append(s); const b = $('b', s); count(b, to, f); P.st.push([b, f]); return b; }, set(i, to) { const [b, f] = P.st[i] || []; if (b) count(b, to, f); } };
  for (const [to, label, f] of stats) P.add(to, label, f); return P;
}
const PAGES = { tabs: pTabs, bookmarks: pBookmarks, history: pHistory, downloads: pDownloads, sites: pSites, import: pImport, extensions: pExtensions, look: pLook };
function tick() { if (!box) return; const c = page === 'web' && $('.bx-clock b', ui.stage), t = fmt.time(Date.now(), store.cfg.behavior.clock24 !== false); if (c && c.textContent !== t && !c.dataset.busy) c.textContent = t; }

// ---- the launcher's own page for a new tab
let drawn = '';
async function loadRecent() {
  const m = await ask('web', { op: 'history', q: '', before: 0 }, { reply: 'webHistory', wait: 6000 }).catch(() => null); if (!m) return; const l = m.items || [], seen = new Set(), d = fmt.iso(); learn(l); recentAt = Date.now();
  recent = l.filter((x) => !seen.has(x.url) && seen.add(x.url)).slice(0, 8); const n = l.filter((x) => fmt.iso(x.at) === d).length; today = l.length < 100 || n < l.length ? n : `${n}+`; if (box && page === 'web' && !liveNow()) stage();
}
function stage(force) { if (!box || page !== 'web') return; if (liveNow()) { drawn = ''; if ([...ui.stage.children].some((c) => !c.classList.contains('gone'))) swap(null); return; } newTab(force); }
function newTab(force, dir = 0) {
  const t = cur() || {}, pl = own().pins || [], k = [S.active, pl.map((p) => p.url + iconOf(p)).join(), S.tabs.filter((x) => x.url).map((x) => x.id + x.title + (x.sleeping ? 1 : 0)).join(), S.closed, S.bookmarks.length, recent.length, today, often.length, MAKE.map(([, u]) => favs.has(host(u)) ? 1 : 0).join(''), extOk, JSON.stringify(own().look || 0)].join('|');
  const had = $('.nt-q input', ui.stage), typing = had && document.activeElement === had && had.value; if (typing && force !== true) return; if (!force && drawn === k && $('.nt:not(.gone)', ui.stage)) return; const first = !$('.nt:not(.gone)', ui.stage); drawn = k; if (Date.now() - recentAt > 60000) loadRecent(); const o = look();
  const hr = new Date().getHours(), hello = hr < 5 ? 'Up late' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const n = el(`<div class="nt bx-p" data-v="web" data-back="${o.back === 'picture' && !o.picture ? 'sky' : o.back}"><div class="nt-back" aria-hidden="true"></div><div class="nt-in"><div class="bx-clock" ${o.clock ? '' : 'hidden'}><b class="num"></b><span>${esc(hello)}, ${esc(new Date().toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }))}</span></div><label class="nt-q">${icon('search')}<input placeholder="Search ${esc(engine()[0])} or type an address" spellcheck="false" autocomplete="off" aria-label="Search or address"></label><div class="nt-s" hidden></div><div class="nt-sites" role="list"></div><div class="nt-low"></div></div></div>`), i = $('input', n), sg = $('.nt-s', n), sites = $('.nt-sites', n), lowr = $('.nt-low', n), clock = $('.bx-clock b', n);
  if (o.back === 'picture' && o.picture) { const bk = $('.nt-back', n); bk.style.backgroundImage = `url("${o.picture.replace(/"/g, '%22')}")`; n.style.setProperty('--dim', o.dim); } const now = fmt.time(Date.now(), store.cfg.behavior.clock24 !== false); if (first) { clock.dataset.busy = 1; scramble(clock, now, 900); setTimeout(() => delete clock.dataset.busy, 950); } else clock.textContent = now;
  suggest(i, (rows) => { sg.hidden = !rows; n.classList.toggle('typing', !!rows); sg.replaceChildren(...(rows || [])); }, () => { sg.hidden = true; n.classList.remove('typing'); i.value = ''; });
  pl.forEach((p, k0) => { const b = hover(el(`<button class="site" role="listitem" style="--i:${k0}" title="${esc(p.url)}"><span class="bx-orb">${pic(p, 'big')}</span><span class="cut">${esc(p.title || host(p.url))}</span></button>`)); b.onclick = (e) => navigate(p.url, e.ctrlKey); b.onauxclick = (e) => e.button === 1 && navigate(p.url, true); b.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'plus', label: 'Open in a new tab', run: () => navigate(p.url, true) }, { icon: 'edit', label: 'Edit', run: () => editPin(p) }, { icon: 'back', label: 'Move left', off: !k0, run: () => shiftPin(k0, -1) }, { icon: 'next', label: 'Move right', off: k0 === pl.length - 1, run: () => shiftPin(k0, 1) }, '-', { icon: 'x', label: 'Remove', danger: true, run: () => { pl.splice(k0, 1); save(); pins(); stage(true); } }]); }; sites.append(b); });
  const plus = hover(el(`<button class="site add" role="listitem" style="--i:${pl.length}"><span class="bx-orb">${icon('plus', 'fav big')}</span><span>Pin a site</span></button>`)); plus.onclick = () => editPin(null, (cur() || {}).url ? null : { url: '', title: '' }); sites.append(plus);
  const sec = (title, ic) => { const c = el(`<section><h3 class="br-h">${icon(ic)}<span class="grow">${esc(title)}</span></h3><div class="bx-ls"></div></section>`); lowr.append(c); return $('.bx-ls', c); };
  const line = (x, sub, run, i0, items = []) => { const b = hover(el(`<button class="lnk0" style="--i:${i0}" title="${esc(x.url)}">${pic(x)}<span class="grow"><span class="cut">${esc(x.title || host(x.url))}</span><small class="cut">${esc(sub)}</small></span></button>`)); b.onclick = run; b.onauxclick = (e) => e.button === 1 && navigate(x.url, true); b.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'plus', label: 'Open in a new tab', run: () => navigate(x.url, true) }, { icon: 'pin', label: 'Keep it with my sites', run: () => pinIt({ url: origin(x.url) || x.url, title: host(x.url), icon: iconOf(x) }) }, { icon: 'link', label: 'Copy the address', run: () => { send('copyText', { text: x.url }); toast('Copied'); } }, ...items]); }; return b; };
  // carry on: the other tabs, asleep or awake, and the one closed last
  const others = S.tabs.filter((x) => x.url && x.id !== t.id).slice(-5).reverse();
  if (o.lists && (others.length || S.closed)) { const l = sec('Carry on where you left', 'play'); l.append(...others.map((x, k1) => line(x, `${x.sleeping ? 'Asleep, ' : x.audible && !x.muted ? 'Playing, ' : ''}${host(x.url)}`, () => { sound.play('nav'); web('activate', { id: x.id }); }, k1))); if (S.closed) { const b = button('Open the last closed tab', () => web('reopen'), { quiet: true, ic: 'history' }); b.style.setProperty('--i', others.length); l.append(b); } }
  if (o.lists && recent.length) { const l = sec('Recently visited', 'history'); l.append(...recent.slice(0, 5).map((x, k1) => line(x, `${fmt.ago(x.at)}, ${host(x.url)}`, (e) => navigate(x.url, e.ctrlKey), k1, [{ icon: 'trash', label: 'Forget this page', danger: true, run: () => { web('forget', { url: x.url }); recent = recent.filter((y) => y.url !== x.url); stage(true); } }]))); const all = button('All of history', () => show('history'), { quiet: true, ic: 'next' }); all.style.setProperty('--i', 5); l.append(all); }
  const of = !o.lists ? [] : often.filter((x) => !pl.some((p) => host(p.url) === host(x.url)) && !recent.slice(0, 5).some((y) => y.url === x.url)).slice(0, 5); if (of.length) { const l = sec('Often visited', 'star'); l.append(...of.map((x, k1) => line(x, host(x.url), (e) => navigate(x.url, e.ctrlKey), k1, [{ icon: 'trash', label: 'Forget this page', danger: true, run: () => { web('forget', { url: x.url }); often = often.filter((y) => y !== x); stage(true); } }]))); }
  // make: the developer's own places
  const mk = el('<section class="nt-make"><h3 class="br-h"><span class="grow">For making games</span></h3><div class="nt-mk" role="list"></div></section>'), ml = $('.nt-mk', mk); MAKE.forEach(([name, url, ic], k1) => { const ico = favs.get(host(url)), b = hover(el(`<button class="mk" role="listitem" style="--i:${k1}" title="${esc(url)}"><span class="bx-orb sm">${ico ? `<img class="fav" src="${esc(ico)}" alt="" draggable="false">` : icon(ic, 'fav')}</span><span class="cut">${esc(name)}</span></button>`)); b.onclick = (e) => navigate(url, e.ctrlKey); b.onauxclick = (e) => e.button === 1 && navigate(url, true); b.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'plus', label: 'Open in a new tab', run: () => navigate(url, true) }, { icon: 'pin', label: 'Keep it with my sites', run: () => pinIt({ url, title: name }) }]); }; ml.append(b); }); if (o.make) lowr.before(mk);
  if (!S.bookmarks.length && !own().brought) { const c = el('<section><h3 class="br-h"><span class="grow">New here?</span></h3><p class="dim">Bring your bookmarks, history and open tabs from the browser you use now.</p></section>'); c.append(button('Bring them over', () => show('import'), { ic: 'swap' })); lowr.append(c); }
  swap(n, dir, !first); if (!layers.length && document.activeElement !== ui.addr && first) i.focus({ preventScroll: true });
}

// ---- Tabs: every open tab at a glance
function pTabs() {
  let q = ''; const N = () => [S.tabs.length, S.tabs.filter((t) => t.sleeping).length, S.tabs.filter((t) => t.audible && !t.muted).length];
  const dups = () => { const seen = new Set(), out = []; for (const t of S.tabs) { if (!t.url) continue; if (seen.has(t.url)) out.push(t.id); else seen.add(t.url); } return out; };
  const P = pageOf('tabs', { title: 'Tabs', sub: 'Everything that is open. A tab that sleeps keeps its place and uses no memory until you come back.', stats: N().map((v, i) => [v, ['open', 'asleep', 'playing sound'][i]]), acts: [
    button('New tab', () => key('ctrl+t'), { ic: 'plus', main: true }),
    button('Sleep the hidden ones', () => { const l = S.tabs.filter((t) => t.id !== S.active && t.url && !t.sleeping); l.forEach((t) => web('sleep', { id: t.id })); toast(l.length ? `${fmt.plural(l.length, 'tab')} going to sleep` : 'They already sleep'); }, { ic: 'moon', quiet: true }),
    button('Close duplicates', () => { const d = dups(); if (!d.length) return toast('No page is open twice'); web('closeMany', { ids: d }); toast(`Closed ${fmt.plural(d.length, 'duplicate')}`, 'good'); }, { ic: 'copy', quiet: true }),
    button('Close the sleeping ones', async () => { const l = S.tabs.filter((t) => t.sleeping && t.id !== S.active); if (!l.length) return toast('No tab is asleep'); if (await confirm(`Close ${fmt.plural(l.length, 'sleeping tab')}?`, 'Ctrl+Shift+T opens them again, one by one.', 'Close them')) web('closeMany', { ids: l.map((t) => t.id) }); }, { ic: 'x', quiet: true }),
  ] });
  const grid = el('<div class="bx-tg" role="list"></div>');
  const fill = (hush) => keepFocus(grid, () => { const l = S.tabs.filter((t) => !q || (t.title + ' ' + t.url).toLowerCase().includes(q)); grid.classList.toggle('nofade', !!hush); grid.replaceChildren(...l.map(tile)); if (!l.length) grid.append(empty(q ? 'No open tab matches.' : 'No tabs are open.')); N().forEach((v, i) => P.set(i, v)); });
  const tile = (t, i) => {
    const n = hover(el(`<div class="bx-tt alt0 ${t.id === S.active ? 'on' : ''} ${t.sleeping ? 'zz' : ''}" role="listitem" tabindex="0" data-k="${esc(t.id)}" style="--i:${Math.min(i, 18)}" title="${esc(t.url || 'New tab')}"><span class="bx-orb">${t.loading ? '<i class="spin"></i>' : t.url ? pic(t, 'big') : icon('aurora', 'fav big')}</span><span class="bx-tx"><b class="cut">${esc(t.title || host(t.url) || 'New tab')}</b><small class="cut">${esc([host(t.url) || 'New tab', t.id === S.active && 'in front', t.sleeping && 'asleep', t.audible && !t.muted && 'playing', t.muted && 'muted', t.zoom && t.zoom !== 1 && `${Math.round(t.zoom * 100)}%`].filter(Boolean).join(' · '))}</small></span><span class="bx-ta"></span></div>`));
    const sl = iconButton('moon', 'Put it to sleep', (b, e) => { e.stopPropagation(); web('sleep', { id: t.id }); sound.play('toggle'); }); sl.disabled = t.sleeping || !t.url || t.id === S.active;
    $('.bx-ta', n).append(sl, iconButton(t.muted ? 'sound' : 'mute', t.muted ? 'Let it play' : 'Mute', (b, e) => { e.stopPropagation(); web('mute', { id: t.id, on: !t.muted }); sound.play('toggle'); }), iconButton('x', 'Close (Delete)', (b, e) => { e.stopPropagation(); web('close', { id: t.id }); sound.play('back'); }));
    n.onclick = (e) => { if (e.target.closest('.ib')) return; sound.play('nav'); web('activate', { id: t.id }); show('web', true); }; n.onkeydown = (e) => { if (e.target !== n) return; if (e.key === 'Enter') { e.preventDefault(); n.click(); } if (e.key === 'Delete') web('close', { id: t.id }); }; n.onauxclick = (e) => e.button === 1 && web('close', { id: t.id }); n.oncontextmenu = (e) => { e.preventDefault(); tabMenu({ x: e.clientX, y: e.clientY }, t); }; n._alt = () => { web('close', { id: t.id }); sound.play('back'); }; return n;
  };
  P.b.append(field('Find a tab', (v) => { q = v; fill(true); }), grid); fill(); refresh = () => fill(true); return P.n;
}

// ---- Bookmarks: folders on the left, the bookmarks of one on the right
function pBookmarks() {
  let q = ''; const folders = () => [...new Set(S.bookmarks.map((b) => b.folder || ''))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const P = pageOf('bookmarks', { title: 'Bookmarks', sub: 'Ctrl+D keeps the page you are on. A new folder name in Edit makes the folder.', stats: [[S.bookmarks.length, 'bookmarks'], [folders().length, 'folders']], acts: [button('Add a bookmark', () => editMark({ title: (cur() || {}).title || '', url: (cur() || {}).url || '', folder: bmFolder || '' }), { ic: 'plus', main: true }), button('Bring them from another browser', () => show('import'), { ic: 'swap', quiet: true })] });
  const wrap = el('<div class="bx-two"><aside class="bx-fl" role="tablist" aria-label="Folders"></aside><section><div class="bx-bt"></div><div class="bx-ls" role="list"></div></section></div>'), side = $('aside', wrap), top = $('.bx-bt', wrap), list = $('.bx-ls', wrap), facts = el('<div class="bx-facts"></div>');
  top.append(field('Search bookmarks', (v) => { q = v; fill(true); }), facts);
  const fill = (hush) => {
    const fs = folders(); if (bmFolder && !fs.includes(bmFolder)) bmFolder = null; const none = S.bookmarks.filter((b) => !b.folder).length; wrap.classList.toggle('nofade', !!hush);
    const fb = (k, label, n, ic) => { const b = hover(el(`<button class="bx-fo ${bmFolder === k ? 'on' : ''}" role="tab" aria-selected="${bmFolder === k}" data-k="f:${esc(k ?? '*')}">${icon(ic)}<span class="cut grow">${esc(label)}</span><small class="num">${n}</small></button>`)); b.onclick = () => { if (bmFolder === k) return; bmFolder = k; sound.play('nav'); fill(true); }; return b; };
    keepFocus(side, () => side.replaceChildren(fb(null, 'All bookmarks', S.bookmarks.length, 'bookmark'), ...fs.map((f) => fb(f, f, S.bookmarks.filter((b) => b.folder === f).length, 'folder')), ...(none && fs.length ? [fb('', 'Not in a folder', none, 'list')] : [])));
    const l = S.bookmarks.filter((b) => (bmFolder === null || (b.folder || '') === bmFolder) && (!q || (b.title + ' ' + b.url + ' ' + (b.folder || '')).toLowerCase().includes(q)));
    facts.replaceChildren(...(l.length > 1 && l.length <= 30 ? [button(`Open all ${l.length}`, () => { l.forEach((b) => web('open', { url: b.url, background: true })); toast(`${fmt.plural(l.length, 'tab')} opened behind this one`); }, { quiet: true, ic: 'out' })] : []), ...(bmFolder ? [button('Rename the folder', () => renameFolder(bmFolder), { quiet: true, ic: 'edit' }), button('Remove the folder', () => dropFolder(bmFolder), { quiet: true, ic: 'trash', danger: true })] : []));
    keepFocus(list, () => { list.replaceChildren(...l.map(markRow)); if (!l.length) list.append(empty(q ? 'Nothing found.' : S.bookmarks.length ? 'This folder is empty.' : 'No bookmarks yet. Ctrl+D keeps the page you are on, or bring them over from your old browser.')); });
    P.set(0, S.bookmarks.length); P.set(1, fs.length);
  };
  const markRow = (b, i) => {
    const r = hover(el(`<div class="bx-r alt0" role="listitem" tabindex="0" data-k="${esc(b.id)}" style="--i:${Math.min(i, 18)}" title="${esc(b.url)}">${pic(b)}<span class="bx-tx"><b class="cut">${esc(b.title || host(b.url))}</b><small class="cut">${esc(b.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</small></span>${b.folder && bmFolder === null ? `<em class="bx-tag">${icon('folder')}${esc(b.folder)}</em>` : ''}<span class="bx-ta"></span></div>`));
    $('.bx-ta', r).append(iconButton('pin', 'Keep it with my sites', (n, e) => { e.stopPropagation(); pinIt(b); }), iconButton('edit', 'Edit', (n, e) => { e.stopPropagation(); editMark(b); }), iconButton('trash', 'Delete (Delete)', (n, e) => { e.stopPropagation(); dropMark(b); }));
    r.onclick = (e) => { if (!e.target.closest('.ib')) visit(b.url, e); }; r.onauxclick = (e) => e.button === 1 && visit(b.url, e); r.onkeydown = (e) => { if (e.target !== r) return; if (e.key === 'Enter') { e.preventDefault(); visit(b.url, e); } if (e.key === 'Delete') dropMark(b); }; r._alt = () => dropMark(b);
    r.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'plus', label: 'Open in a new tab', run: () => web('open', { url: b.url, background: true }) }, { icon: 'link', label: 'Copy the address', run: () => { send('copyText', { text: b.url }); toast('Copied'); } }, { icon: 'edit', label: 'Edit', run: () => editMark(b) }, '-', { icon: 'trash', label: 'Delete', danger: true, run: () => dropMark(b) }]); }; return r;
  };
  P.b.append(wrap); fill(); refresh = () => fill(true); return P.n;
}
async function renameFolder(f) { const v = await question({ title: 'Rename the folder', fields: [{ key: 'n', label: 'Name', value: f, need: true }] }); if (!v || !v.n.trim() || v.n === f) return; for (const b of S.bookmarks.filter((x) => x.folder === f)) web('bookmark', { id: b.id, title: b.title, url: b.url, folder: v.n.trim() }); bmFolder = v.n.trim(); }
async function dropFolder(f) { const l = S.bookmarks.filter((x) => x.folder === f); const v = await question({ title: `Remove ${f}?`, text: `${fmt.plural(l.length, 'bookmark')} in it. They can stay, outside any folder, or go with it.`, ok: 'Keep the bookmarks', also: { label: `Delete all ${l.length}`, danger: true } }); if (!v) return; if (v.also) { for (const b of l) web('bookmarkDelete', { id: b.id }); toast(`Deleted ${fmt.plural(l.length, 'bookmark')}`); } else for (const b of l) web('bookmark', { id: b.id, title: b.title, url: b.url, folder: '' }); bmFolder = null; sound.play('back'); }

// ---- History: day by day, a hundred at a time as you scroll
function pHistory() {
  let q = '', last = 0, end = false, busy = false, day = '', idx = 0, seq = 0, n0 = 0; const h24 = store.cfg.behavior.clock24 !== false;
  const P = pageOf('history', { title: 'History', sub: 'Every page you opened, kept on this PC only. Delete forgets one; X on a controller too.', stats: [[null, 'pages today'], [null, 'shown']], acts: [button('Clear browsing data', clear, { ic: 'trash', quiet: true })] });
  const list = el('<div class="bx-hl" role="list"></div>'), tail = el('<div class="bx-tail"><i class="spin"></i></div>');
  const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) load(); }, { root: P.scroller, rootMargin: '700px 0px' });
  const dayHead = (k) => el(`<h3 class="bx-day"><span>${k === fmt.iso() ? 'Today' : k === fmt.iso(Date.now() - 864e5) ? 'Yesterday' : esc(fmt.day(k))}</span></h3>`);
  const tidy = () => { for (const d of $$('.bx-day', list)) { const nx = d.nextElementSibling; if (!nx || nx.classList.contains('bx-day')) d.remove(); } };
  const forget = (x) => { web('forget', { url: x.url }); sound.play('back'); const gone = $$('.bx-hr', list).filter((r) => r.dataset.u === x.url); n0 -= gone.length; P.set(1, n0); for (const r of gone) { if (still()) { r.remove(); continue; } r.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-2rem)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.then(() => { r.remove(); tidy(); }); } tidy(); recentAt = 0; };
  const rowOf = (x, i) => {
    const r = hover(el(`<div class="bx-r bx-hr alt0" role="listitem" tabindex="0" data-k="${esc(x.url + x.at)}" style="--i:${Math.min(i, 14)}" title="${esc(x.url)}"><time class="num">${fmt.time(x.at, h24)}</time>${pic(x)}<span class="bx-tx"><b class="cut">${esc(x.title || host(x.url))}</b><small class="cut">${esc(host(x.url))}</small></span><span class="bx-ta"></span></div>`)); r.dataset.u = x.url;
    $('.bx-ta', r).append(iconButton('pin', 'Keep it with my sites', (n, e) => { e.stopPropagation(); pinIt({ url: origin(x.url) || x.url, title: host(x.url), icon: iconOf(x) }); }), iconButton('trash', 'Forget this page (Delete)', (n, e) => { e.stopPropagation(); forget(x); }));
    r.onclick = (e) => { if (!e.target.closest('.ib')) visit(x.url, e); }; r.onauxclick = (e) => e.button === 1 && visit(x.url, e); r.onkeydown = (e) => { if (e.target !== r) return; if (e.key === 'Enter') { e.preventDefault(); visit(x.url, e); } if (e.key === 'Delete') { const nx = r.nextElementSibling?.matches('.bx-hr') ? r.nextElementSibling : r.previousElementSibling; forget(x); nx?.focus?.({ preventScroll: true }); } }; r._alt = () => forget(x);
    r.oncontextmenu = (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ icon: 'plus', label: 'Open in a new tab', run: () => web('open', { url: x.url, background: true }) }, { icon: 'link', label: 'Copy the address', run: () => { send('copyText', { text: x.url }); toast('Copied'); } }, { icon: 'search', label: `Everything from ${host(x.url)}`, run: () => { const i = $('.bx-f input', P.n); i.value = host(x.url); q = i.value.toLowerCase(); load(true); } }, '-', { icon: 'trash', label: 'Forget this page', danger: true, run: () => forget(x) }]); }; return r;
  };
  async function load(fresh) {
    if (!fresh && (busy || end)) return; const me = ++seq; busy = true; tail.hidden = false;
    const m = await ask('web', { op: 'history', q, before: fresh ? 0 : last }, { reply: 'webHistory', wait: 6000 }).catch(() => ({ items: [], failed: true })); if (me !== seq || !P.n.isConnected) return;
    if (fresh) { list.replaceChildren(); day = ''; last = 0; idx = 0; n0 = 0; } const items = m.items || []; learn(items); let k0 = 0;
    for (const x of items) { const k = fmt.iso(x.at); if (k !== day) { day = k; const h = dayHead(k); h.style.setProperty('--i', Math.min(k0, 14)); list.append(h); } list.append(rowOf(x, k0++)); last = x.at; idx++; }
    n0 += items.length; end = items.length < 100; busy = false; tail.hidden = end; if (!list.children.length) list.append(empty(m.failed ? 'History did not answer. Try again in a moment.' : q ? 'Nothing found.' : 'Pages you open are listed here, on this PC only.'));
    P.set(1, n0); if (!q) { const d = fmt.iso(), n = $$('.bx-hr', list).filter((r) => r.querySelector('time') && fmt.iso(+r.dataset.k.slice(r.dataset.u.length)) === d).length, exact = end || day !== d; const b = P.st[0][0]; if (exact) P.set(0, n); else { b.textContent = `${n}+`; counted.set(b.dataset.k, n); } }
    if (!end) requestAnimationFrame(() => { const r = tail.getBoundingClientRect(), s = P.scroller.getBoundingClientRect(); if (r.top < s.bottom + 700) load(); });
  }
  P.b.append(field('Search history', (v) => { q = v; load(true); }), list, tail); io.observe(tail); load(true); return P.n;
}

// ---- Downloads: rows that update in place while files arrive
function pDownloads() {
  const N = () => { const d = S.downloads; return [d.filter((x) => x.state === 'running' || x.state === 'paused').length, d.filter((x) => x.state === 'done').length, d.filter((x) => x.state === 'done').reduce((a, x) => a + (x.total || x.done || 0), 0)]; };
  const P = pageOf('downloads', { title: 'Downloads', sub: 'Finished files open with one click. Files stay where they are when you take them off this list.', stats: N().map((v, i) => [v, ['arriving', 'finished', 'downloaded'][i], i === 2 ? fmt.size : undefined]), acts: [button('Open the folder', () => web('download', { act: 'folder' }), { ic: 'folder', main: true }), button('Clear the finished ones', () => web('download', { act: 'clear' }), { ic: 'check', quiet: true })] });
  const list = el('<div class="bx-ls bx-dl" role="list"></div>'), rows = new Map();
  const say = (d) => d.state === 'running' ? `${fmt.size(d.done)}${d.total ? ` of ${fmt.size(d.total)}` : ''}${d.speed ? `, ${fmt.size(d.speed)}/s` : ''}${d.speed && d.total > d.done ? `, ${fmt.hours((d.total - d.done) / d.speed)} left` : ''}` : d.state === 'done' ? `${fmt.size(d.total || d.done)}, ${host(d.url)}` : d.state === 'paused' ? `Paused at ${fmt.size(d.done)}${d.total ? ` of ${fmt.size(d.total)}` : ''}` : d.why || 'Stopped';
  const acts = (d) => { const run = d.state === 'running', mid0 = run || d.state === 'paused'; return [d.state === 'done' ? iconButton('out', 'Open it', () => web('download', { act: 'open', id: d.id })) : null, run ? iconButton('pause', 'Pause', () => { web('download', { act: 'pause', id: d.id }); sound.play('toggle'); }) : d.state === 'paused' ? iconButton('play', 'Go on', () => { web('download', { act: 'resume', id: d.id }); sound.play('toggle'); }) : iconButton('folder', 'Show it in its folder', () => web('download', { act: 'show', id: d.id })), iconButton('x', mid0 ? 'Cancel' : 'Take it off the list', () => { web('download', { act: mid0 ? 'cancel' : 'remove', id: d.id }); sound.play('back'); })].filter(Boolean); };
  const make = (d, i) => { const r = hover(el(`<div class="bx-r bx-dr alt0" role="listitem" tabindex="0" data-k="${esc(d.id)}" style="--i:${Math.min(i, 14)}"><span class="bx-orb sm">${icon('file', 'fav')}</span><span class="bx-tx"><b class="cut"></b><small class="cut"></small><span class="bx-pg"><i></i></span></span><span class="bx-ta"></span></div>`)); r.addEventListener('animationend', () => { r.style.animation = 'none'; }, { once: true }); r.onclick = (e) => { if (!e.target.closest('.ib') && r._d.state === 'done') web('download', { act: 'open', id: d.id }); }; r.onkeydown = (e) => { if (e.target === r && e.key === 'Enter' && r._d.state === 'done') web('download', { act: 'open', id: d.id }); }; r._alt = () => { const x = r._d, m0 = x.state === 'running' || x.state === 'paused'; web('download', { act: m0 ? 'cancel' : 'remove', id: x.id }); }; return r; };
  const upd = (r, d) => { r._d = d; $('b', r).textContent = d.name; const s = $('small', r); s.textContent = say(d); s.className = `cut ${d.state === 'failed' ? 'bad' : ''}`; r.dataset.s = d.state; const pg = $('.bx-pg', r); pg.hidden = !(d.state === 'running' || d.state === 'paused'); $('i', pg).style.transform = `scaleX(${d.total ? Math.min(1, d.done / d.total) : 0.04})`; pg.classList.toggle('vague', !d.total); if (r.dataset.a !== d.state) { r.dataset.a = d.state; $('.bx-ta', r).replaceChildren(...acts(d)); } };
  const fill = () => { const ids = new Set(S.downloads.map((d) => d.id)); for (const [id, r] of rows) if (!ids.has(id)) { r.remove(); rows.delete(id); } $('.bx-empty', list)?.remove(); S.downloads.forEach((d, i) => { let r = rows.get(d.id); if (!r) { r = make(d, i); rows.set(d.id, r); } upd(r, d); if (list.children[i] !== r) list.insertBefore(r, list.children[i] || null); }); if (!S.downloads.length) list.append(empty('Files you download appear here while they arrive.')); N().forEach((v, i) => P.set(i, v)); };
  P.b.append(list); fill(); refresh = fill; return P.n;
}

// ---- Sites: what each one may use, and what it keeps
function pSites() {
  let q = '', all = null; const known = new Map(), add = (u, x = {}) => { const o = origin(u); if (!o) return; const k = known.get(o) || { url: o, title: host(o), perms: null }; if (x.icon && !k.icon) k.icon = x.icon; if (x.perm) (k.perms ||= []).push(x.perm); known.set(o, k); };
  const P = pageOf('sites', { title: 'Sites', sub: 'What each site may use, and what it keeps on this PC. Choose one, or type an address.', stats: [], acts: [button('Clear browsing data', clear, { ic: 'trash', quiet: true })] });
  const wrap = el('<div class="bx-two bx-si"><aside class="bx-fl" aria-label="Sites"><div class="bx-sl" role="list"></div></aside><section class="bx-sd" aria-live="polite"></section></div>'), side = $('.bx-sl', wrap), det = $('.bx-sd', wrap);
  const gather = () => { for (const t of S.tabs) add(t.url, t); for (const p of own().pins || []) add(p.url, p); for (const b of S.bookmarks) add(b.url, b); for (const x of recent) add(x.url, x); };
  const sum = (k) => (k.perms && k.perms.length ? k.perms.map((p) => `${KNAME[p.kind] || p.kind} ${p.allow ? 'allowed' : 'blocked'}`).join(', ') : host(k.url));
  const fillSide = () => keepFocus(side, () => { const l = [...known.values()].filter((k) => !q || k.url.toLowerCase().includes(q)).sort((a, b) => (b.perms?.length || 0) - (a.perms?.length || 0) || a.title.localeCompare(b.title)); side.replaceChildren(...l.map((k, i) => { const b = hover(el(`<button class="bx-fo bx-so ${siteSel === k.url ? 'on' : ''}" role="listitem" data-k="${esc(k.url)}" style="--i:${Math.min(i, 16)}">${pic(k)}<span class="grow"><span class="cut">${esc(k.title)}</span><small class="cut">${esc(sum(k))}</small></span></button>`)); b.onclick = () => choose(k.url); return b; })); if (!l.length) side.append(empty(q ? 'Press Enter to look at this address.' : 'Sites you visit appear here.')); });
  async function choose(u, quiet) {
    const o = origin(u); if (!o) return toast('That is not a web address', 'bad'); siteSel = o; add(o); if (!quiet) sound.play('nav'); fillSide(); const k = known.get(o);
    const d = el(`<div class="bx-sx"><div class="bx-sh"><span class="bx-orb">${pic(k, 'big')}</span><div class="grow"><h2 class="bx-t2"></h2><small>${esc(o)}</small></div></div><div class="bx-ls bx-pm" role="list"><div class="bx-tail"><i class="spin"></i></div></div><div class="bx-sa"></div></div>`); det.replaceChildren(d); scramble($('h2', d), k.title, 500);
    $('.bx-sa', d).append(button('Open it', (b, e) => visit(o, e), { ic: 'out' }), button('Keep it with my sites', () => pinIt(k), { ic: 'pin', quiet: true }), button('Clear what it keeps', async () => { if (await confirm(`Clear what ${k.title} keeps?`, 'Cookies, saved data and caches of this site are removed. It signs you out of it.', 'Clear it')) { web('siteClear', { url: o }); sound.play('back'); } }, { ic: 'trash', quiet: true, danger: true }));
    const m = await ask('web', { op: 'site', url: o }, { reply: 'webSite', wait: 3000 }).catch(() => null); if (siteSel !== o || !d.isConnected) return; const pl = $('.bx-pm', d), items = m ? m.items || [] : []; k.perms = items.length ? items : k.perms && m ? [] : k.perms;
    pl.replaceChildren(...items.map((p, i) => { const r = el(`<div class="bx-r" role="listitem" style="--i:${i}">${icon((KIND[p.kind] || ['info'])[0], 'fav')}<span class="bx-tx"><b>${esc(KNAME[p.kind] || p.kind)}</b><small class="${p.allow ? 'good' : 'bad'}">${p.allow ? 'Allowed' : 'Blocked'}</small></span></div>`); r.append(button('Ask again', () => { web('siteReset', { url: o, kind: p.kind }); setTimeout(() => choose(o, true), 350); }, { quiet: true, ic: 'reload' })); return r; }));
    if (!m) pl.append(empty('The Browser did not answer. Open a tab and try again.')); else if (!items.length) pl.append(empty('Nothing allowed or blocked here yet. A site asks the first time it needs your camera, microphone, location or notifications.')); fillSide();
  }
  const look = field('Find or type a site', (v) => { q = v; fillSide(); }, (v) => { if (v) choose(toUrl(v)); });
  $('aside', wrap).prepend(look); gather(); P.b.append(wrap); fillSide();
  if (siteSel) choose(siteSel, true); else det.append(empty('Choose a site on the left.'));
  // every choice ever made, when the shell can list them (op sites); otherwise only the sites above are known
  ask('web', { op: 'sites' }, { reply: 'webSites', wait: 2500 }).then((m) => { all = m.items || []; for (const x of all) add(x.origin || x.url, { perm: { kind: x.kind, allow: x.allow } }); if (!P.n.isConnected) return; P.add(new Set(all.map((x) => origin(x.origin || x.url))).size, 'sites with a choice made'); P.add(all.filter((x) => !x.allow).length, 'things blocked'); fillSide(); }).catch(() => {});
  refresh = () => { gather(); fillSide(); }; return P.n;
}

// Cookies: the shell puts them straight into the browser engine. The page only hears how many.
async function cookies(id, name) {
  if (id && !(await confirm(`Bring the cookies from ${name}?`, 'You are then signed in here where you are signed in there. Cookies you already have for the same sites are replaced.', 'Bring them'))) return;
  const r = await ask('webImport', { op: 'cookies', id }, { wait: 0 }).catch((e) => ({ error: e.message })); if (r.cancelled) return; if (r.error) return toast(r.error, 'bad');
  sound.play('star'); toast(`${fmt.num(r.cookies)} cookies from ${fmt.num(r.sites)} sites are here. Reload a page to be signed in.`, 'good');
}
// Your email addresses. One is put in where you choose it, and by itself on that site from then on.
export async function addMail() {
  const v = await question({ title: 'Add an email address', text: 'Kept on this PC. It is only given to sites where you choose it.', fields: [{ key: 'mail', label: 'Email', hint: 'you@example.com', need: true }], ok: 'Keep it' }); if (!v) return ''; const m = v.mail.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) { toast('That is not an email address', 'bad'); return ''; } const l = (own().mails ||= []); if (!l.includes(m)) l.push(m); if (l.length === 1) own().stay = true; save(); return m;
}
function mails(at, t) {
  const put = (m) => { (own().mailSites ||= {})[new URL(t.url).host.toLowerCase()] = m; save(); web('mail', { id: t.id, mail: m }); sound.play('confirm'); toast(`${m} goes in on ${host(t.url)} from now on`, 'good'); }, k = new URL(t.url).host.toLowerCase(), now = (own().mailSites || {})[k];
  menu(at, [{ head: `Sign in to ${host(t.url)} with` }, ...(own().mails || []).map((m) => ({ icon: 'user', label: m, on: m === now, run: () => put(m) })), { icon: 'plus', label: 'Add an email address', run: async () => { const m = await addMail(); if (m) put(m); } }, now && { icon: 'x', label: 'Stop filling it in here', run: () => { delete own().mailSites[k]; save(); } }]);
}

// ---- Bring over: from Opera GX, Chrome, Edge, Brave, Vivaldi or Firefox
function pImport() {
  const P = pageOf('import', { title: 'Bring your things over', sub: 'Bookmarks, history, open tabs and your search engine are copied. Nothing changes in the other browser, and passwords are never read. Cookies, which keep you signed in, only come when you press their own button.', stats: [], acts: [] });
  const list = el('<div class="bx-im" role="list"><div class="bx-tail"><i class="spin"></i></div></div>'); if (own().brought) P.b.append(el(`<p class="bx-note">${icon('check')}Last brought over ${esc(fmt.ago(own().brought))}.</p>`)); P.b.append(row({ title: 'Cookies from a file', text: 'For Opera, Chrome, Edge and Brave, which lock their cookies to themselves: export them there with a cookie extension (cookies.txt or JSON), then choose the file. It holds your sign-ins, so delete it afterwards.', control: button('Choose the file', () => cookies(''), { quiet: true, ic: 'file' }) }), list);
  ask('webImport', { op: 'sources' }, { wait: 20000 }).then((m) => {
    if (!list.isConnected) return; const l = m.sources || []; if (!l.length) return list.replaceChildren(empty(m.error || 'No other browser was found on this PC.')); P.add(l.length, l.length === 1 ? 'browser found' : 'browsers found'); P.add(l.reduce((a, x) => a + (x.bookmarks || 0), 0), 'bookmarks in them');
    list.replaceChildren(...l.map((x, i) => {
      const r = hover(el(`<div class="bx-src" role="listitem" style="--i:${i}"><div class="bx-sr"><span class="bx-orb">${icon('globe', 'fav big')}</span><span class="bx-tx"><b class="cut">${esc(x.name + (x.profile && x.profile !== 'Default' ? `, ${x.profile}` : ''))}</b><span class="bx-nums"></span></span></div><div class="bx-sf" hidden></div></div>`)), nums = $('.bx-nums', r), form = $('.bx-sf', r);
      for (const [v, label] of [[x.bookmarks, 'bookmarks'], [x.history, 'pages of history'], [x.tabs, 'open tabs']]) { const s = el(`<span><b class="num" data-k="im:${esc(x.id)}:${label}">0</b> ${label}</span>`); nums.append(s); count($('b', s), v || 0); }
      const pick = button('Choose', () => { const open0 = form.hidden; $$('.bx-sf', list).forEach((f) => { f.hidden = true; }); form.hidden = !open0; if (open0) { sound.play('open'); $('input, button', form)?.focus({ preventScroll: true }); } }, { quiet: true, ic: 'next' }); $('.bx-sr', r).append(pick);
      const want = { bookmarks: !!x.bookmarks, history: !!x.history, tabs: false, search: true };
      for (const [k, label] of [['bookmarks', `Bookmarks (${x.bookmarks || 0})`], ['history', `History (${fmt.num(x.history || 0)} pages)`], ['tabs', `Open tabs (${x.tabs || 0})`], ['search', 'Search engine and start page']]) form.append(row({ title: label, cls: 'slim', control: toggle(want[k], (v) => { want[k] = v; }, label) }));
      const go = button(`Copy from ${x.name}`, async () => {
        go.disabled = true; const prog = el('<p class="bx-note"><i class="spin"></i>Copying. Big histories take a moment.</p>'); form.append(prog);
        const res = await ask('webImport', { op: 'run', id: x.id, ...want }, { wait: 120000 }).catch((e) => ({ error: e.message })); go.disabled = false; prog.remove(); if (res.error) return toast(res.error, 'bad');
        own().brought = Date.now(); if (res.search && ENGINES[res.search]) own().search = res.search; if (res.home) own().home = res.home; save(); sound.play('star');
        const done0 = el('<p class="bx-done"></p>'); for (const [v, label] of [[res.bookmarks, 'bookmarks'], [res.history, 'pages'], [res.tabs, 'tabs']]) if (v) { const s = el(`<span><b class="num" data-k="imd:${esc(x.id)}:${label}">0</b> ${label}</span>`); done0.append(s); count($('b', s), v); } if (!done0.children.length) done0.textContent = 'Your settings were copied.'; form.append(done0); toast('Copied', 'good'); recentAt = 0; if (box) draw();
      }, { main: true, ic: 'swap' }); form.append(go); if (x.cookies) form.append(button('Bring its cookies', () => cookies(x.id, x.name), { quiet: true, ic: 'lock' })); return r;
    }));
  }).catch((e) => { if (list.isConnected) list.replaceChildren(empty(e.message)); });
  return P.n;
}

// ---- Extensions: unpacked ones, from a folder on this PC
function pExtensions() {
  const P = pageOf('extensions', { title: 'Extensions', sub: 'Unpacked extensions from a folder on this PC. They work in every tab. Only add ones you trust.', stats: [[exts.length, 'added'], [exts.filter((x) => x.on !== false).length, 'on']], acts: [button('Add from a folder', async () => { const f = await ask('pickFile', { kind: 'folder' }, { reply: 'filePicked', wait: 0 }).catch(() => ({})); if (f.path) { send('webExtension', { op: 'add', path: f.path }); sound.play('confirm'); } }, { ic: 'plus', main: true })] });
  const list = el('<div class="bx-ls" role="list"></div>');
  const fill = (hush) => keepFocus(list, () => { list.classList.toggle('nofade', !!hush); list.replaceChildren(...exts.map((x, i) => { const r = hover(el(`<div class="bx-r" role="listitem" data-k="${esc(x.id)}" style="--i:${Math.min(i, 14)}"><span class="bx-orb sm">${icon('plug', 'fav')}</span><span class="bx-tx"><b class="cut">${esc(x.name || x.id)}</b><small class="cut ${x.error ? 'bad' : ''}">${esc(x.error || x.path || '')}</small></span><span class="bx-ta"></span></div>`)); $('.bx-ta', r).append(toggle(x.on !== false, (v) => send('webExtension', { op: 'on', id: x.id, on: v }), x.name), iconButton('trash', 'Remove', async () => { if (await confirm(`Remove ${x.name}?`, 'Its folder stays on this PC.', 'Remove it')) { send('webExtension', { op: 'remove', id: x.id }); sound.play('back'); } })); return r; })); if (!exts.length) list.append(empty('No extensions yet. Unpack one into a folder (it has a manifest.json) and add that folder.')); P.set(0, exts.length); P.set(1, exts.filter((x) => x.on !== false).length); });
  P.b.append(list); fill(); send('webExtension', { op: 'list' }); refresh = () => fill(true); return P.n;
}

// ---- Customise: every change is put on the bars around you at once
const LOOKS = [['skyvaint', 'Dark bars, your own colour', {}], ['Midnight', 'Tinted deep blue', { colour: '#6f8cff', bars: 'tint', shape: 'pill', back: 'glow' }], ['Neon', 'Hot, square and tight', { colour: '#ff2e63', bars: 'tint', shape: 'square', dense: 'small', back: 'glow', tile: 'square' }], ['Glass', 'The sky shows through', { bars: 'glass', shape: 'pill', back: 'sky', tile: 'circle' }], ['Emerald', 'Calm green, roomy', { colour: '#34e0a1', bars: 'tint', shape: 'round', dense: 'big', back: 'glow' }], ['Side', 'Tabs down the left', { tabs: 'left', shape: 'round' }]];
const INKS = ['', '#28c8ff', '#6f8cff', '#9b7bff', '#ff5fb7', '#ff2e63', '#ff8a3d', '#ffc94d', '#34e0a1'];
function pLook() {
  const P = pageOf('look', { title: 'Customise', sub: 'Everything changes as you choose it. The bars around this page are the preview.', acts: [button('Put it all back', () => { const was = own().look; own().look = {}; save(); dress(); show('look', true); toast('The Browser looks as it did at first', '', { label: 'Undo', run: () => { own().look = was; save(); if (box) { dress(); if (page === 'look') show('look', true); } } }); }, { ic: 'history', quiet: true })] });
  const o = look(), redo = () => { const y = P.scroller.scrollTop; show('look', true); const s = $('.bx-p:not(.gone) .bx-in', ui.stage); if (s) s.scrollTop = y; }, sec = (name, ...kids) => { const s = el(`<section class="lk-s"><h3 class="br-h">${esc(name)}</h3></section>`); s.append(...kids.filter(Boolean)); P.b.append(s); };
  const pick = (k, title, text, opts) => row({ title, text, control: choice(String(o[k]), opts, (v) => { restyle({ [k]: v }, true); redo0(k); }, title) }), flip0 = (k, title, text) => row({ title, text, control: toggle(o[k], (v) => restyle({ [k]: v }, true), title) }), redo0 = (k) => { if (k === 'back') redo(); };
  const cards = el('<div class="lk-cards" role="list"></div>'); LOOKS.forEach(([name, sub, set], i) => {
    const l = { ...LOOK, ...set }, same = ['tabs', 'shape', 'bars', 'colour', 'dense', 'back', 'tile'].every((k) => o[k] === l[k]);
    const b = hover(el(`<button class="lk-card ${same ? 'on' : ''}" role="listitem" style="--i:${i};${l.colour ? `--c:${l.colour}` : ''}"><span class="lk-pic" data-tabs="${l.tabs}" data-bars="${l.bars}" data-shape="${l.shape}" data-back="${l.back}" aria-hidden="true"><i class="t"><u></u><u></u><u></u></i><i class="a"></i><i class="s"></i><i class="d"><u></u><u></u><u></u><u></u></i></span><b>${esc(name)}</b><small>${esc(sub)}</small></button>`));
    b.onclick = () => { const { marks: m, side, picture, dim, size, clock, make, lists } = look(); own().look = { marks: m, side, picture, dim, size, clock, make, lists, ...set }; save(); sound.play('star'); dress(); redo(); }; cards.append(b); });
  const inks = el('<div class="lk-inks" role="radiogroup" aria-label="Colour"></div>'); for (const c of INKS) { const b = el(`<button class="lk-ink ${o.colour === c ? 'on' : ''}" role="radio" aria-checked="${o.colour === c}" title="${c ? c : 'The colour of skyvaint utility'}" ${c ? `style="--c:${c}"` : ''}></button>`); b.onclick = () => { restyle({ colour: c }); redo(); }; inks.append(b); }
  const own0 = el(`<label class="lk-ink own ${o.colour && !INKS.includes(o.colour) ? 'on' : ''}" title="Any colour" style="--c:${esc(o.colour || '#28c8ff')}"><input type="color" value="${esc(o.colour || '#28c8ff')}" aria-label="Any colour"></label>`); $('input', own0).oninput = (e) => { own0.style.setProperty('--c', e.target.value); restyle({ colour: e.target.value }, true); }; inks.append(own0);
  sec('One press', cards);
  sec('Bars', pick('tabs', 'Tabs', '', [['top', 'Across the top'], ['left', 'Down the left']]), pick('marks', 'Bookmarks bar', 'Ctrl+Shift+B', [['on', 'Always'], ['new', 'On a new tab'], ['off', 'Never']]), flip0('side', 'The rail on the left', 'The Browser\u2019s sections and your sites, one press away.'), pick('bars', 'What the bars are made of', '', [['dark', 'Dark'], ['tint', 'Your colour'], ['glass', 'Glass']]), pick('shape', 'Shape of the tabs', '', [['round', 'Rounded'], ['pill', 'Pills'], ['square', 'Square']]), pick('dense', 'Room', '', [['small', 'Tight'], ['normal', 'Normal'], ['big', 'Roomy']]));
  sec('Colour', inks);
  const file = o.back === 'picture' && row({ title: 'The picture', text: o.picture ? 'Chosen' : 'None chosen yet, so the sky shows', control: button(o.picture ? 'Choose another' : 'Choose a picture', async () => { const f = await ask('pickFile', { kind: 'image' }, { reply: 'filePicked', wait: 0 }).catch(() => ({})); if (f.url && box) { restyle({ picture: f.url, back: 'picture' }); if (page === 'look') redo(); } }, { ic: 'image' }) });
  sec('New tab page', pick('back', 'Behind it', '', [['sky', 'The sky'], ['glow', 'Your colour'], ['plain', 'Nothing'], ['picture', 'A picture']]), file, o.back === 'picture' && row({ title: 'Darken the picture', control: slider(o.dim, (v) => restyle({ dim: v }, true), { min: 0, max: 0.9, step: 0.05, label: 'Darken the picture' }) }), pick('tile', 'Shape of your sites', '', [['round', 'Rounded'], ['circle', 'Circles'], ['square', 'Square']]), row({ title: 'Size of your sites', control: slider(o.size, (v) => restyle({ size: v }, true), { min: 0.75, max: 1.5, step: 0.05, label: 'Size of your sites' }) }), flip0('clock', 'The clock'), flip0('make', 'Places for making games', 'Creator Hub, docs, DevForum and the rest.'), flip0('lists', 'Where you left off, lately and often visited'));
  const go = button('See the new tab', () => key('ctrl+t'), { ic: 'next' }); P.b.append(go); return P.n;
}

// ---- from another browser, as a sheet (Settings → Browser uses this one)
export async function bring() {
  if (box) return show('import');
  const list = el('<div class="list"><div class="spin" style="margin:1rem 0"></div></div>'), s = sheet('Bring your things over', list, { wide: false, text: 'Bookmarks, history, open tabs and your search engine are copied. Nothing is changed in the other browser, and passwords are never read. Cookies, which keep you signed in, only come when you press their own button.', acts: [{ label: 'Close', quiet: true }] });
  const m = await ask('webImport', { op: 'sources' }, { wait: 20000 }).catch((e) => ({ error: e.message })); if (!(m.sources || []).length) return list.replaceChildren(el(`<p class="dim">${esc(m.error || 'No other browser was found on this PC.')}</p>`));
  list.replaceChildren(...m.sources.map((x) => row({ title: x.name + (x.profile && x.profile !== 'Default' ? `, ${x.profile}` : ''), text: [x.bookmarks && fmt.plural(x.bookmarks, 'bookmark'), x.history && `${fmt.num(x.history)} pages of history`, x.tabs && fmt.plural(x.tabs, 'open tab')].filter(Boolean).join(', ') || 'Nothing to copy', lead: icon('globe'), run: async () => {
    s.close(); const v = await question({ title: `From ${x.name}`, ok: 'Copy', two: true, fields: [{ key: 'bookmarks', label: `Bookmarks (${x.bookmarks || 0})`, type: 'switch', value: !!x.bookmarks }, { key: 'history', label: `History (${fmt.num(x.history || 0)})`, type: 'switch', value: !!x.history }, { key: 'tabs', label: `Open tabs (${x.tabs || 0})`, type: 'switch', value: false }, { key: 'search', label: 'Search engine and start page', type: 'switch', value: true }] }); if (!v) return; toast('Copying…');
    const r = await ask('webImport', { op: 'run', id: x.id, ...v }, { wait: 120000 }).catch((e) => ({ error: e.message })); if (r.error) return toast(r.error, 'bad'); own().brought = Date.now(); if (r.search && ENGINES[r.search]) own().search = r.search; if (r.home) own().home = r.home; save(); toast(`Copied ${[r.bookmarks && fmt.plural(r.bookmarks, 'bookmark'), r.history && `${fmt.num(r.history)} pages`, r.tabs && fmt.plural(r.tabs, 'tab')].filter(Boolean).join(', ') || 'your settings'}`, 'good'); if (box) draw();
  } })));
}

// ---- keys, the same whether the page or the column has the keyboard
function step(d) { const i = S.tabs.findIndex((t) => t.id === S.active), n = S.tabs.length; if (n > 1) { sound.play('nav'); web('activate', { id: S.tabs[(i + d + n) % n].id }); } }
const flip = (v) => () => show(page === v ? 'web' : v);
function key(k) {
  const t = cur() || {}, id = t.id; k = k.replace('control', 'ctrl');
  const K = { 'ctrl+t': () => { web('open', { url: own().home && own().newTab === 'home' ? own().home : '' }); toWeb(); setTimeout(() => $('.nt:not(.gone) .nt-q input', ui.stage)?.focus(), 160); }, 'ctrl+w': () => id && web('close', { id }), 'ctrl+f4': () => id && web('close', { id }), 'ctrl+shift+t': () => web('reopen'), 'ctrl+l': focusAddr, 'alt+d': focusAddr, f6: focusAddr, 'ctrl+tab': () => step(1), 'ctrl+shift+tab': () => step(-1), 'ctrl+pagedown': () => step(1), 'ctrl+pageup': () => step(-1), 'ctrl+r': () => web('reload', { id }), f5: () => web('reload', { id }), 'ctrl+shift+r': () => web('reload', { id, hard: true }), 'ctrl+f5': () => web('reload', { id, hard: true }), 'alt+arrowleft': () => web('back', { id }), 'alt+arrowright': () => web('forward', { id }), 'alt+home': () => web('go', { id, url: '' }), 'ctrl+d': star, 'ctrl+h': flip('history'), 'ctrl+j': flip('downloads'), 'ctrl+shift+o': flip('bookmarks'), 'ctrl+shift+a': flip('tabs'), 'ctrl+shift+b': () => restyle({ marks: look().marks === 'on' ? 'off' : 'on' }), 'ctrl+f': () => (page === 'web' ? web('find', { id }) : $('.bx-f input', ui.stage)?.focus()), 'ctrl+p': () => web('print', { id }), 'ctrl++': () => web('zoom', { id, by: 1 }), 'ctrl+shift++': () => web('zoom', { id, by: 1 }), 'ctrl+-': () => web('zoom', { id, by: -1 }), 'ctrl+0': () => web('zoom', { id, value: 1 }), f12: () => web('tools', { id }), 'ctrl+shift+i': () => web('tools', { id }), f11: () => send('window', { op: 'full' }), 'ctrl+,': () => app.go('settings', 'browser'), 'ctrl+k': () => app.finder(), 'ctrl+shift+delete': clear };
  const m = k.match(/^ctrl\+([1-9])$/); if (m) { const x = m[1] === '9' ? S.tabs.at(-1) : S.tabs[m[1] - 1]; if (x) { web('activate', { id: x.id }); toWeb(); } return true; } if (!K[k]) return false; K[k](); return true;
}
function more(at) {
  const t = cur() || {}, id = t.id, no = !t.url || page !== 'web'; menu(at, [{ icon: 'plus', label: 'New tab', key: 'Ctrl+T', run: () => key('ctrl+t') }, { icon: 'history', label: 'Open the last closed tab', key: 'Ctrl+Shift+T', off: !S.closed, run: () => web('reopen') }, '-', { icon: 'search', label: 'Find in this page', key: 'Ctrl+F', off: no, run: () => web('find', { id }) }, { icon: 'user', label: 'Fill in my email', sub: 'And by itself on this site from then on', off: no || !/^https:/.test(t.url || ''), run: () => setTimeout(() => mails(at, t), 0) }, { icon: 'zoom', label: `Size: ${Math.round((t.zoom || 1) * 100)}%`, sub: 'Ctrl and + or −, remembered for each site', off: no, run: () => zoom(t) }, { icon: 'pip', label: 'Video in a small window', off: no, run: () => web('pip', { id }) }, { icon: 'image', label: 'Picture of this page', off: no, run: () => web('shot', { id }) }, { icon: 'print', label: 'Print or save as PDF', key: 'Ctrl+P', off: no, run: () => web('print', { id }) }, { icon: 'out', label: 'Open in my other browser', off: !t.url, run: () => send('openUrl', { url: t.url, outside: true }) }, { icon: 'code', label: 'Developer tools', key: 'F12', off: no, run: () => web('tools', { id }) }, '-',
    { icon: 'tabs', label: 'All tabs', key: 'Ctrl+Shift+A', run: () => show('tabs') }, { icon: 'bookmark', label: 'Bookmarks', key: 'Ctrl+Shift+O', run: () => show('bookmarks') }, { icon: 'history', label: 'History', key: 'Ctrl+H', run: () => show('history') }, { icon: 'download', label: 'Downloads', key: 'Ctrl+J', run: () => show('downloads') }, { icon: 'shield', label: 'Sites and permissions', run: () => show('sites') }, ...(extOk ? [{ icon: 'plug', label: 'Extensions', run: () => show('extensions') }] : []), { icon: 'swap', label: 'Bring things from another browser', run: () => show('import') }, '-',
    { icon: 'wand', label: 'Customise the Browser', sub: 'Tabs, bars, colours, the new tab page', run: () => show('look') }, { icon: 'bookmark', label: 'Bookmarks bar', key: 'Ctrl+Shift+B', on: look().marks === 'on', run: () => key('ctrl+shift+b') }, { icon: 'full', label: 'Full screen', key: 'F11', run: () => send('window', { op: 'full' }) }, { icon: 'trash', label: 'Clear browsing data', run: clear }, { icon: 'gear', label: 'Browser settings', run: () => app.go('settings', 'browser') }]);
}
async function zoom(t) { const v = await question({ title: `Size of ${host(t.url)}`, fields: [{ key: 'z', label: 'Percent', type: 'number', value: Math.round((t.zoom || 1) * 100), unit: '%' }] }); if (v) web('zoom', { id: t.id, value: Math.min(5, Math.max(0.25, v.z / 100 || 1)) }); }
export { confirm };
