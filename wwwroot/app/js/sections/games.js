// Games: the shelf, the chosen game's picture, and one control: who plays, START, and everything else behind the dots.
import { app } from '../main.js';
import { send, ask, on } from '../host.js';
import { store, save, set, watch, changed, id } from '../store.js';
import { library, accounts, thumb, isVideo, hue, art, installed, scanOf, PLATFORM } from '../library.js';
import { start } from '../launch.js';
import { hoverLevel } from '../hover.js';
import { add as addAccount } from '../accounts.js';
import { frame, foot } from '../frame.js';
import { sound } from '../sound.js';
import { $, $$, el, esc, fmt, face, icon, menu, question, confirm, sheet, toast, iconButton, debounce, rem, choice, still } from '../ui.js';

let f = null, root = null, list = [], sel = '', text = '', offs = [], moving = false, layer2 = 0, heroTimer = 0;
const own = () => store.own.games;
const at = () => Math.max(0, list.findIndex((x) => x.key === sel)), cur = () => list[at()];

// ---- which words stand at the top: only stores that have something in them
function filters() {
  const all = library.all().filter((x) => !x.hidden), has = (p) => all.some((x) => x.kind === 'game' && x.platform === p), v = [['all', 'All']];
  if (all.some((x) => x.fav)) v.push(['fav', 'Favourites']);
  for (const p of Object.keys(PLATFORM)) if (p !== 'roblox' && has(p)) v.push([p, PLATFORM[p]]);
  if (library.places().length || has('roblox')) v.push(['roblox', 'Roblox']);
  v.push(['apps', 'Apps']); if (library.all().some((x) => x.hidden)) v.push(['hidden', 'Hidden']);
  return v;
}
function choose(view) {
  const q = text.toLowerCase(); let l = library.all();
  l = view === 'hidden' ? l.filter((x) => x.hidden) : l.filter((x) => !x.hidden);
  if (view === 'fav') l = l.filter((x) => x.fav); else if (view === 'apps') l = l.filter((x) => x.kind === 'app' || x.kind === 'site'); else if (view === 'roblox') l = l.filter((x) => x.platform === 'roblox');
  else if (PLATFORM[view]) l = l.filter((x) => x.kind === 'game' && x.platform === view); else if (view === 'all' && !q) l = l.filter((x) => x.kind === 'game' || (x.kind === 'place' && x.last));
  if (q) l = l.filter((x) => x.name.toLowerCase().includes(q));
  return library.sorted(l);
}

const games = {
  get frame() { return f; },
  open(place, { view, key } = {}) {
    root = place; text = ''; if (key) sel = key;
    f = frame(root, { title: 'Games', views: filters(), home: () => app.home(), onView: (v, body) => { if (text) text = ''; own().filter = v; save(); build(body); } });
    root.classList.toggle('grid', own().view === 'grid'); f.show(view || own().filter);
    offs = [watch('games', debounce(refresh, 60)), watch('accounts', hero), watch('running', hero)];
    addEventListener('keydown', typed);
  },
  close() { offs.forEach((o) => o()); removeEventListener('keydown', typed); dropArt(); clearTimeout(heroTimer); f = null; list = []; },
  goto(view, { key } = {}) { if (key) sel = key; if (view) f.show(view); else refresh(); },
  wake() { refresh(); },

  action(a) {
    const n = list.length, i = at(), grid = own().view === 'grid', focus = document.activeElement, inBar = focus && f.bar.contains(focus);
    if (moving) { if (a === 'left' || a === 'right') { shift(a === 'left' ? -1 : 1); return true; } if (a === 'ok' || a === 'back') { moving = false; $('.shelf', root).classList.remove('moving'); foot(); return true; } return true; }
    if (a === 'search') { $('.g-find input', root).focus(); return true; }
    if (a === 'menu') { options(cur(), $('.start .more', root)); return true; }
    if (a === 'alt') { who(cur(), $('.start .as', root) || $('.start', root)); return true; }
    if (inBar) return false;
    if (a === 'back' && text) { text = ''; $('.g-find input', root).value = ''; refresh(); return true; }
    if (focus && focus.closest?.('.start')) { if (a === 'down') { coverOf(i)?.focus({ preventScroll: true }); return true; } return a === 'up' ? (f.bar.querySelector('.view.on').focus(), true) : false; }
    if (!n) return false;
    if (grid && (a === 'up' || a === 'down' || a === 'left' || a === 'right')) return false;
    if (a === 'left' || a === 'right') { select(list[(i + (a === 'left' ? -1 : 1) + n) % n].key, true); return true; }
    if (a === 'ok') { start(cur(), { go: app.go }); return true; }
    if (a === 'up') { $('.start .go', root)?.focus(); return true; }
    return a === 'down';
  },
  hints: () => (moving ? [['side', 'Move it'], ['ok', 'Leave it here']] : [['ok', cur()?.on ? 'Return' : 'Start'], ['alt', 'Account'], ['menu', 'Options'], ['back', 'Menu']]),
  side: () => [['side', 'Choose']],
};
export default games;

// ---- the screen
// Pictures: yours first, then the store's, then the program's own icon, then its initials. Steam gives every game a
// banner and a wide picture, so a Steam game never shows an empty box.
const steamId = (x) => (x && x.kind === 'game' && x.platform === 'steam' ? String(x.ref.scanId || x.ref.id || '').replace(/\D/g, '') : '');
const steam = (id, f) => (id && own().store !== false ? [`https://cdn.akamai.steamstatic.com/steam/apps/${id}/${f}`, `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/${f}`] : []);
// A picture 3.x put behind the name of many games at once (the lightning one) is a background, not that game's own
// picture: it stays hidden unless the Games menu says to show shared backgrounds.
let sharedKey = '', sharedSet = new Set();
function shared() {
  const all = store.cfg.art || {}, key = JSON.stringify(all).length + ':' + store.cfg.games.length; if (key === sharedKey) return sharedSet;
  const n = new Map(); for (const g of store.cfg.games) { const u = art(g, 'hero'); if (u) n.set(u, (n.get(u) || 0) + 1); }
  sharedKey = key; sharedSet = new Set([...n].filter(([, c]) => c >= 3).map(([u]) => u)); return sharedSet;
}
const mine = (x, k) => { if (x.kind !== 'game') return ''; const u = art(x.ref, k); return k === 'hero' && u && own().shared !== true && shared().has(u) ? '' : u; };
function banners(x) { const w = Math.round(19 * rem() * (own().size || 1) * devicePixelRatio / 160) * 160, l = [mine(x, 'cover'), ...steam(steamId(x), 'header.jpg'), x.kind === 'place' ? x.wide : '', mine(x, 'hero')].filter(Boolean); return [...new Set(l)].map((u) => (isVideo(u) ? u : thumb(u, w))); }
function behind(x) {
  const how = own().behind || (own().hero === false ? 'none' : 'mine'); if (!x || how === 'none') return [];
  const store0 = [...steam(steamId(x), 'library_hero.jpg'), ...steam(steamId(x), 'header.jpg')], yours = [mine(x, 'hero'), mine(x, 'cover'), x.kind === 'place' ? x.wide : ''].filter(Boolean);
  return [...new Set(how === 'store' ? [...store0, ...yours] : [...yours, ...store0])];
}
// Tries each address in turn; `fail` when none of them loads.
function chain(img, urls, fail) { let i = 0; img.onerror = () => (++i < urls.length ? (img.src = urls[i]) : fail()); img.src = urls[0]; }

function build(body) {
  const art0 = el('<div class="g-art" aria-hidden="true"><i></i><i></i></div>');
  const hero0 = el('<div class="g-hero"><div class="g-main"><span class="g-from"></span><h2></h2><span class="streak" aria-hidden="true"></span><p></p><div class="go-row"></div></div><dl class="g-facts"></dl></div>');
  const shelf = el(`<div class="shelf" role="listbox" aria-label="Games" style="--cover:${own().size || 1}"></div>`);
  // Above the shelf: what you are looking at, how many, in which order, where you are, and the arrows.
  const head = el(`<div class="sh-head"><b class="sh-label"></b><span class="sh-sub"></span><span class="sh-count num"></span><button class="sh-nav prev" aria-label="Earlier games" title="Earlier games">${icon('back')}</button><button class="sh-nav next" aria-label="More games" title="More games">${icon('next')}</button></div>`);
  const wrap = el('<div class="shelf-w"></div>'), bar0 = el('<div class="sh-track" title="Click to jump"><i></i></div>'); wrap.append(head, shelf, bar0);
  $('.prev', head).onclick = () => page(-1); $('.next', head).onclick = () => page(1);
  bar0.onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(), k = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); if (own().view === 'grid') shelf.scrollTo({ top: k * (shelf.scrollHeight - shelf.clientHeight), behavior: 'smooth' }); else shelf.scrollTo({ left: k * (shelf.scrollWidth - shelf.clientWidth), behavior: 'smooth' }); };
  shelf.addEventListener('scroll', track, { passive: true }); new ResizeObserver(track).observe(shelf);
  dropArt(); document.getElementById('vfx').before(art0); art0.classList.toggle('dim', own().view === 'grid'); art0.classList.toggle('still', own().motion === 'off');
  body.replaceChildren(hero0, wrap); layer2 = 0; root.classList.toggle('still', own().motion === 'off'); root.classList.toggle('no-info', own().info === false);
  // The picture behind the name leans away from the mouse a little.
  let raf = 0; body.addEventListener('pointermove', (e) => { if (raf || own().motion === 'off' || still() || store.own.look.parallax === false) return; raf = requestAnimationFrame(() => { raf = 0; art0.style.setProperty('--px', (e.clientX / innerWidth - 0.5).toFixed(3)); art0.style.setProperty('--py', (e.clientY / innerHeight - 0.5).toFixed(3)); }); }, { passive: true });
  const find = el(`<label class="field g-find">${icon('search')}<input placeholder="Search" aria-label="Search your games" spellcheck="false"></label>`), box = $('input', find); box.value = text;
  box.oninput = debounce(() => { text = box.value.trim(); refresh(); }, 80); box.onkeydown = (e) => { if (e.key === 'Enter' && list.length) { e.preventDefault(); box.blur(); coverOf(at())?.focus(); } };
  f.right.append(find, iconButton(own().view === 'grid' ? 'board' : 'widget', own().view === 'grid' ? 'Back to the shelf' : 'See everything at once', () => { own().view = own().view === 'grid' ? 'shelf' : 'grid'; save(); root.classList.toggle('grid', own().view === 'grid'); f.show(f.view); }),
    iconButton('sort', 'Order, size and pictures', (b) => arrange(b)), iconButton('plus', 'Add a game', (b) => adding(b)));
  shelf.addEventListener('wheel', (e) => { if (own().view !== 'grid' && !e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { shelf.scrollBy({ left: e.deltaY * 1.4, behavior: 'auto' }); e.preventDefault(); } }, { passive: false });
  drag(shelf); fresh = true; refresh();
}
let fresh = false;

// Where the shelf stands: the arrows work only when there is more that way, the track and the count say where you are.
function track() {
  const shelf = root && $('.shelf', root); if (!shelf) return; const grid = own().view === 'grid', pos = grid ? shelf.scrollTop : shelf.scrollLeft, size = grid ? shelf.scrollHeight - shelf.clientHeight : shelf.scrollWidth - shelf.clientWidth, w = $('.shelf-w', root);
  w.classList.toggle('at-start', pos < 8); w.classList.toggle('at-end', pos > size - 8); w.classList.toggle('fits', size < 8);
  $('.prev', w).disabled = pos < 8; $('.next', w).disabled = pos > size - 8;
  const view = grid ? shelf.clientHeight / shelf.scrollHeight : shelf.clientWidth / shelf.scrollWidth, i = $('.sh-track i', w);
  i.style.width = `${Math.max(6, Math.min(100, view * 100))}%`; i.style.left = `${size > 0 ? (pos / size) * (100 - Math.min(100, view * 100)) : 0}%`;
  $('.sh-count', w).textContent = list.length ? `${at() + 1} / ${list.length}` : '';
}
// A page of banners to the side, or a screen up or down in the grid.
function page(d) { const shelf = $('.shelf', root); if (!shelf) return; sound.play('nav'); if (own().view === 'grid') shelf.scrollBy({ top: d * shelf.clientHeight * 0.85, behavior: 'smooth' }); else shelf.scrollBy({ left: d * shelf.clientWidth * 0.8, behavior: 'smooth' }); }
// How many each filter word holds, as a small number beside it.
function counts() { if (!f) return; for (const v of f.views) f.badge(v, v === f.view ? 0 : choose(v).length); }
const SORTS = { mine: 'My order', recent: 'Last played', time: 'Most played', name: 'A to Z' };
function heading() {
  const h = root && $('.sh-head', root); if (!h) return; const name = text ? `Search: “${text}”` : (filters().find((v) => v[0] === f.view) || [, 'All'])[1];
  const apps = list.length && list.every((x) => x.kind === 'app' || x.kind === 'site');
  $('.sh-label', h).textContent = name; $('.sh-sub', h).textContent = list.length ? `${fmt.plural(list.length, apps ? 'app' : 'game')}  ·  ${SORTS[own().sort] || SORTS.mine}` : '';
}

function refresh() {
  if (!f) return; const shelf = $('.shelf', root); if (!shelf) return;
  list = choose(text ? 'all' : f.view); if (!list.some((x) => x.key === sel)) sel = (list[0] || {}).key || ''; counts(); heading();
  if (!list.length) {
    shelf.replaceChildren(text ? el(`<p class="empty"><b>Nothing called “${esc(text)}”</b>Escape clears the search.</p>`) : el('<p class="empty"><b>Nothing here yet</b>Skyvaint looks in Steam, Epic and Roblox by itself. Anything else can be added by hand with the plus at the top.</p>'));
    hero(); track(); return;
  }
  const old = new Map($$('.cover', shelf).map((n) => [n.dataset.key, n]));
  shelf.replaceChildren(...list.map((x, i) => { const sig = [x.cover, x.wide, x.name, x.on, x.installed, x.fav, x.seconds, own().store].join('|'), n = old.get(x.key); if (n && n.dataset.sig === sig && !fresh) return n; const c = cover(x); c.dataset.sig = sig; if (fresh) { c.classList.add('enter'); c.style.setProperty('--i', Math.min(i, 14)); setTimeout(() => c.classList.remove('enter'), 1400); } return c; }));
  fresh = false; mark(false); hero(); requestAnimationFrame(track); setTimeout(track, 450); // again once the banners have their size
}

function cover(x) {
  const app2 = x.kind === 'app' || x.kind === 'site', from = x.kind === 'place' ? 'Roblox' : x.kind === 'site' ? 'Website' : x.kind === 'app' ? 'App' : PLATFORM[x.platform] || '', sub = [from, x.on ? 'Running' : x.seconds ? fmt.hours(x.seconds) : x.kind === 'game' && !x.installed ? 'Not installed' : ''].filter(Boolean).join('  ·  ');
  const c = el(`<button class="cover ${x.on ? 'live' : ''} ${x.installed ? '' : 'away'}" role="option" data-key="${esc(x.key)}" style="--h:${hue(x.name)}" tabindex="-1" draggable="false" aria-label="${esc(x.name)}"><span class="pic"></span><span class="meta"><b>${esc(x.name)}</b><small>${esc(sub)}</small></span>${x.fav ? `<span class="mark">${icon('starOn')}</span>` : ''}</button>`), pic = $('.pic', c);
  const initials = () => { c.classList.add('bare'); pic.replaceChildren(el(`<span class="mono">${esc(x.name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?')}</span>`)); };
  const iconOnly = (u) => { c.classList.add('app'); const b = el('<span class="blur"></span>'), i = el('<img class="ico" alt="" draggable="false" decoding="async">'); i.onload = () => { b.style.backgroundImage = `url("${u.replace(/"/g, '%22')}")`; }; pic.replaceChildren(b, i); chain(i, [u], initials); };
  const l = app2 ? [] : banners(x);
  if (l.length && isVideo(l[0])) pic.append(el(`<video src="${esc(l[0])}" muted loop playsinline preload="metadata"></video>`));
  else if (l.length) { const i = el('<img alt="" loading="lazy" decoding="async" draggable="false">'); chain(i, l, () => (x.icon ? iconOnly(x.icon) : initials())); pic.append(i); }
  else if (x.icon || x.cover) iconOnly(x.icon || x.cover); else initials();
  c.onfocus = () => { if (sel !== x.key) select(x.key); };
  c.onclick = () => { if (c.dataset.dragged) { delete c.dataset.dragged; return; } const was = sel === x.key; select(x.key); if (was && own().view === 'grid') start(cur(), { go: app.go }); };
  c.ondblclick = () => start(list.find((y) => y.key === x.key) || x, { go: app.go });
  c.oncontextmenu = (e) => { e.preventDefault(); select(x.key); options(cur(), { x: e.clientX, y: e.clientY }); };
  // Tilts toward the mouse.
  c.onpointermove = (e) => { if (own().tilt === false || hoverLevel() !== 'full' || own().motion === 'off' || still() || c.classList.contains('drag')) return; const r = c.getBoundingClientRect(); c.style.setProperty('--rx', `${(((e.clientY - r.top) / r.height) - 0.5) * -9}deg`); c.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width) - 0.5) * 11}deg`); c.style.setProperty('--gx', `${((e.clientX - r.left) / r.width) * 100}%`); };
  c.onpointerleave = () => { c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); };
  return c;
}
const coverOf = (i) => $$('.cover', root)[i];
// The picture behind the name lives under the side light, outside the place, so the light can pass over it.
const gart = () => document.querySelector('body > .g-art');
const dropArt = () => { for (const n of document.querySelectorAll('body > .g-art')) n.replaceWith(); };
function mark(scroll = true) {
  const shelf = $('.shelf', root); if (!shelf) return;
  for (const c of $$('.cover', shelf)) { const yes = c.dataset.key === sel; if (c.classList.contains('on') !== yes) { c.classList.toggle('on', yes); const v = $('video', c); if (v) yes ? v.play().catch(() => {}) : v.pause(); } c.tabIndex = yes ? 0 : -1; c.setAttribute('aria-selected', yes); }
  const c = coverOf(at()); if (c && scroll) c.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); track();
}
function select(key, focus) { if (sel !== key) { sel = key; sound.play('nav'); mark(); hero(); } if (focus) coverOf(at())?.focus({ preventScroll: true }); }

// ---- the name, the line, the control, and the numbers beside them
function hero() {
  const box = $('.g-hero', root); if (!box) return; const x = cur(); clearTimeout(heroTimer); heroTimer = setTimeout(() => backdrop(x), 130);
  if (!x) { $('h2', box).textContent = ''; $('p', box).textContent = ''; $('.g-from', box).textContent = ''; $('.go-row', box).replaceChildren(); $('.g-facts', box).replaceChildren(); return; }
  $('.g-from', box).textContent = x.kind === 'place' ? 'Roblox place' : x.kind === 'site' ? 'Website' : x.kind === 'app' ? 'Program' : PLATFORM[x.platform] || '';
  const h = $('h2', box); if (h.textContent !== x.name) { h.textContent = x.name; box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap'); }
  const bits = []; if (x.on) bits.push('<span class="good live-dot">Running now</span>'); else if (x.kind === 'game' && !x.installed) bits.push('Not installed');
  if (!bits.length && !x.seconds && !x.last) bits.push(x.kind === 'site' ? esc(x.ref.target || '') : x.kind === 'app' ? 'An app on this PC' : 'Never started from here');
  $('p', box).innerHTML = bits.join(', ') + ((x.ref.tagline && !x.on) ? `<span class="faint">  ${esc(x.ref.tagline)}</span>` : ''); $('.go-row', box).replaceChildren(control(x), quick(x));
  const a = accounts.of(x), facts = [['Played', x.seconds ? fmt.hours(x.seconds) : x.kind === 'app' || x.kind === 'site' ? '' : 'Not yet'], ['Last time', x.last ? fmt.ago(x.last) : ''], ['Account', a ? a.name + (a.more ? ` +${a.more}` : '') : ''], ['Store', x.kind === 'game' ? PLATFORM[x.platform] || '' : '']].filter((p) => p[1]);
  $('.g-facts', box).innerHTML = facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join(''); foot();
}
function control(x) {
  const a = accounts.of(x), s = el(`<div class="start ${x.on ? 'live' : ''}"></div>`);
  if (a) { const b = el(`<button class="as" title="${esc(a.name)}${a.more ? ` and ${a.more} more` : ''}. Click to change." aria-label="Account: ${esc(a.name)}">${face(a)}${a.more ? `<sup>+${a.more}</sup>` : ''}</button>`); b.onclick = () => who(x, b); s.append(b); }
  const g = el(`<button class="go">${x.on ? 'RETURN' : x.kind === 'game' && !x.installed ? 'INSTALL' : x.kind === 'site' || x.kind === 'app' ? 'OPEN' : 'START'}</button>`); g.onclick = () => start(x, { go: app.go }); s.append(g);
  if (x.on) { const h = el(`<button class="halt" title="Stop the game">${icon('stop')}</button>`); h.onclick = () => stop(x); s.append(h); }
  const m = el(`<button class="more" title="Everything else" aria-label="Options">${icon('dots')}</button>`); m.onclick = () => options(x, m); s.append(m); return s;
}
// The three things asked for most, one click each, beside START.
function quick(x) {
  const q = el('<div class="quick"></div>');
  q.append(iconButton(x.fav ? 'starOn' : 'star', x.fav ? 'Remove from favourites' : 'Favourite', () => library.favourite(x.key, !x.fav)));
  if (x.kind === 'game' || x.kind === 'place') q.append(iconButton('info', 'Details', () => details(x)));
  q.append(iconButton('image', 'Pictures', () => pictures(x)));
  return q;
}
async function stop(x) { if (await confirm(`Stop ${x.name}?`, 'Anything it has not saved is lost.', 'Stop it')) send('stopGame', { id: x.ref.id }); }

function backdrop(x) {
  const box = gart(); if (!box) return; const layers = $$('i', box), app2 = x && (x.kind === 'app' || x.kind === 'site'), urls = app2 ? (x.icon ? [x.icon] : []) : behind(x), key = urls.join(' ');
  if (box.dataset.url === key) return; box.dataset.url = key;
  const next = layers[layer2 ^= 1], prev = layers[layer2 ^ 1]; prev.classList.remove('in'); setTimeout(() => { if (!prev.classList.contains('in')) { prev.style.backgroundImage = ''; prev.replaceChildren(); prev.classList.remove('soft'); } }, 950);
  if (!urls.length) { next.classList.remove('in'); return; }
  if (isVideo(urls[0])) { next.style.backgroundImage = ''; const v = el(`<video muted loop playsinline autoplay src="${esc(urls[0])}"></video>`); next.replaceChildren(v); next.classList.add('in'); return; }
  const w = Math.min(1920, Math.round(innerWidth * Math.min(1.5, devicePixelRatio) / 320) * 320), img = new Image();
  img.onload = () => { if (box.dataset.url !== key) return; next.replaceChildren(); next.classList.toggle('soft', !!app2); next.style.backgroundImage = `url("${img.src}")`; void next.offsetWidth; next.classList.add('in'); };
  chain(img, urls.map((u) => thumb(u, w)), () => {});
}

// ---- the menus
function who(x, at0) {
  if (!x) return; const l = accounts.list(x); if (!l.length && x.platform !== 'roblox' && x.platform !== 'epic' && x.platform !== 'steam') return;
  const add = { epic: ['Add an Epic account', () => addAccount.epic(at0)], steam: ['Add a Steam account', () => addAccount.steam()], roblox: ['Add a Roblox account', () => addAccount.roblox()] }[x.platform];
  menu(at0, [{ head: x.platform === 'roblox' ? 'Who plays? More than one is fine.' : 'Who plays?' }, ...l.map((a) => ({ img: a.img, label: a.name, sub: a.sub, on: a.on, run: () => { accounts.choose(x, a.id); if (x.platform === 'roblox') setTimeout(() => who(x, $('.start .as', root) || at0), 30); } })), '-', { icon: 'plus', label: add[0], run: add[1] }]);
}
function options(x, at0) {
  if (!x) return; const g = x.ref, game = x.kind === 'game', place = x.kind === 'place', appId = game && x.platform === 'steam' ? String(g.scanId || '').replace(/\D/g, '') : '';
  menu(at0, [
    { icon: x.fav ? 'starOn' : 'star', label: x.fav ? 'Remove from favourites' : 'Favourite', run: () => library.favourite(x.key, !x.fav) },
    (game || place) && { icon: 'info', label: 'Details', run: () => details(x) },
    { icon: 'image', label: 'Pictures', run: () => pictures(x) },
    { icon: 'edit', label: 'Name and options', run: () => edit(x) }, '-',
    game && g.target && !/^sv:/.test(g.target) && { icon: 'folder', label: 'Open its folder', run: () => send('revealFile', { path: g.dir || g.target, id: g.id }) },
    (appId || place) && { icon: 'globe', label: place ? 'Page on Roblox' : 'Page on Steam', run: () => app.go('browser', 'web', { url: place ? `https://www.roblox.com/games/${g.placeId}` : `https://store.steampowered.com/app/${appId}` }) },
    { icon: 'pin', label: 'Put it on a bar', run: () => toBar(x) },
    { icon: 'swap', label: 'Move it', off: !!text || own().sort !== 'mine', run: () => { moving = true; $('.shelf', root).classList.add('moving'); coverOf(at())?.focus(); foot(); } },
    x.on && { icon: 'stop', label: 'Stop the game', danger: true, run: () => stop(x) }, '-',
    { icon: 'eye', label: x.hidden ? 'Show it again' : 'Hide it', run: () => { g.hidden = !x.hidden; save(); changed('games'); if (!x.hidden) toast(`${x.name} is hidden`, '', { label: 'Undo', run: () => { g.hidden = false; save(); changed('games'); } }); } },
    { icon: 'trash', label: 'Take it off the shelf', danger: true, run: async () => { if (await confirm(`Take ${x.name} off the shelf?`, 'The game itself stays installed, and its hours are kept.', 'Take it off')) library.remove(x); } },
  ], { side: at0 instanceof Element ? 'left' : 'down' });
}
function toBar(x) {
  const nx = store.cfg.nexus, bars = [nx, ...(nx.bars || [])], put = (b) => { const l = (b.items ||= []), it = x.kind === 'game' ? { kind: 'game', gameId: x.ref.id, name: x.name, icon: x.icon || x.cover } : x.kind === 'place' ? { kind: 'url', name: x.name, target: `roblox://experiences/start?placeId=${x.ref.placeId}`, icon: x.icon } : { ...x.ref, id: undefined };
    if (l.some((y) => (it.gameId ? y.gameId === it.gameId : y.target === it.target))) return toast('It is already on that bar'); l.push({ ...it, id: id() }); b.enabled = true; save(); changed('bars'); toast(`${x.name} is on ${b.name || 'the bar'}`, 'good'); };
  if (bars.length === 1) return put(nx); menu($('.start .more', root), [{ head: 'Which bar?' }, ...bars.map((b) => ({ icon: 'side', label: b.name || 'Main bar', run: () => put(b) }))]);
}
function arrange(b) {
  const o = own(), redo = () => { save(); f.show(f.view); }, pick0 = (k, v) => () => { o[k] = v; redo(); };
  menu(b, [{ head: 'Order' }, ...Object.entries(SORTS).map(([v, l]) => ({ label: l, on: (o.sort || 'mine') === v, run: () => { set('skyvaint.games.sort', v); heading(); } })), '-', { head: 'Banners' },
    ...[[0.8, 'Small'], [1, 'Medium'], [1.25, 'Large']].map(([v, l]) => ({ label: l, on: (o.size || 1) === v, run: () => { set('skyvaint.games.size', v); f.show(f.view); } })),
    { label: 'Pictures from Steam when you have none', on: o.store !== false, run: pick0('store', o.store === false) }, '-', { head: 'Behind the name' },
    { label: 'Show backgrounds shared by many games', sub: 'Like the lightning one from 3.x', on: o.shared === true, run: () => { o.shared = o.shared !== true; save(); gart().dataset.url = '-'; f.show(f.view); } },
    ...[['mine', 'My pictures first'], ['store', 'Store pictures first'], ['none', 'Only the sky']].map(([v, l]) => ({ label: l, on: (o.behind || (o.hero === false ? 'none' : 'mine')) === v, run: () => { o.behind = v; o.hero = v !== 'none'; save(); gart().dataset.url = '-'; hero(); } })), '-', { head: 'Movement' },
    ...[['full', 'Light on the sides'], ['soft', 'A little light on the sides'], ['off', 'No light on the sides']].map(([v, l]) => ({ label: l, on: (store.own.look.vfx || 'full') === v, run: () => set('skyvaint.look.vfx', v) })),
    { label: 'Banners tilt toward the mouse', on: o.tilt !== false, run: pick0('tilt', o.tilt === false) }, { label: 'Everything moves', on: o.motion !== 'off', run: pick0('motion', o.motion === 'off' ? 'full' : 'off') }, { label: 'Numbers beside the name', on: o.info !== false, run: pick0('info', o.info === false) }], { side: 'left' });
}
function adding(b) {
  const fresh = library.unseen(); menu(b, [
    { icon: 'search', label: 'Look on this PC again', sub: fresh.length ? `${fresh.length} found that are not on the shelf` : 'Steam, Epic, Roblox and more', run: () => { send('rescan'); setTimeout(found, 1400); } },
    { icon: 'file', label: 'A program', sub: 'Any .exe or shortcut', run: async () => { const p = await ask('pickFile', { kind: 'exe' }, { reply: 'filePicked', wait: 0 }); if (p.path) { const g = library.add({ name: p.title || p.name, target: p.path, process: p.process || '', icon: p.icon || '' }); sel = g.id; f.show('all'); pictures(library.all().find((x) => x.key === g.id)); } } },
    { icon: 'roblox', label: 'A Roblox game', sub: 'By link, number or name', run: addPlace },
    { icon: 'globe', label: 'A website', run: async () => { const v = await question({ title: 'Add a website', fields: [{ key: 'url', label: 'Address', hint: 'https://', need: true }, { key: 'name', label: 'Name (optional)' }] }); if (!v) return; const u = /^[a-z]+:\/\//i.test(v.url) ? v.url : 'https://' + v.url; let h = ''; try { h = new URL(u).hostname; } catch { return toast("That isn't a web address.", 'bad'); } (own().apps ||= []).push({ id: id(), kind: 'url', name: v.name || h.replace(/^www\./, ''), target: u, icon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(h)}&sz=128` }); save(); f.show('apps'); } },
  ], { side: 'left' });
}
function found() {
  const l = library.unseen(); if (!l.length) return toast('Everything found on this PC is already on the shelf'); const box = el('<div class="list"></div>');
  const s = sheet('Found on this PC', box, { wide: false, text: 'Choose what belongs on the shelf.', acts: l.length > 1 ? [{ label: `Add all ${l.length}`, main: true, run: () => library.addFound(l) }, { label: 'Close', quiet: true }] : [{ label: 'Close', quiet: true }] });
  for (const g of l) { const r = el(`<button class="row"><span class="lead">${g.icon || g.cover ? `<img class="face" style="border-radius:.2rem" src="${esc(thumb(g.icon || g.cover, 96))}" alt="">` : face({ name: g.name })}<span><b>${esc(g.name)}</b><span class="sub">${esc(PLATFORM[g.platform] || '')}${g.installed === false ? ', not installed' : ''}</span></span></span><span class="ctl ice">Add</span></button>`); r.onclick = () => { library.addFound([g]); r.remove(); if (!box.children.length) s.close(); }; box.append(r); }
}
async function addPlace() {
  const v = await question({ title: 'Add a Roblox game', fields: [{ key: 'q', label: 'Link, number or name', hint: 'https://www.roblox.com/games/…', need: true }], ok: 'Find it' }); if (!v) return;
  const m = await ask('robloxResolvePlace', { input: v.q }, { reply: 'robloxPlaceResolved' }).catch((e) => ({ error: e.message })); if (m.error || !m.place) return toast(m.error || 'Roblox did not answer.', 'bad');
  const l = (store.cfg.roblox.places ||= []); if (!l.some((p) => +p.placeId === +m.place.placeId)) l.push(m.place); save(); sel = 'p' + m.place.placeId; changed('games'); f.show('roblox'); toast(`${m.place.name} added`, 'good');
}
async function edit(x) {
  const g = x.ref, game = x.kind === 'game', place = x.kind === 'place';
  const v = await question({ title: x.name, fields: [{ key: 'name', label: 'Name', value: g.name, need: true }, ...(place ? [{ key: 'server', label: 'Private server link', value: g.server || '', hint: 'Empty joins any server' }] : []),
    ...(game || x.kind === 'app' || x.kind === 'site' ? [{ key: 'target', label: x.kind === 'site' ? 'Address' : 'What it starts', value: g.target, pick: x.kind === 'site' ? null : async () => (await ask('pickFile', { kind: 'exe' }, { reply: 'filePicked', wait: 0 })).path }] : []),
    ...(game || x.kind === 'app' ? [{ key: 'args', label: 'Extra words for the program', value: g.args || '', hint: '-windowed', say: 'Passed to it as they are. Leave empty if you are not sure.' }] : []), ...(game ? [{ key: 'tagline', label: 'A line of your own', value: g.tagline || '' }] : [])] });
  if (v) { Object.assign(g, v); save(); changed('games'); }
}
function pictures(x) {
  if (!x) return; const g = x.ref, game = x.kind === 'game', box = el('<div class="pics"></div>');
  const part = (key, label) => {
    const now = () => (game ? art(g, key) : g[key === 'cover' ? 'icon' : key === 'hero' ? 'thumb' : 'icon'] || ''), fig = el(`<figure><b>${label}</b><div class="p ${key}"></div><div class="acts2"></div></figure>`), paint = () => { $('.p', fig).style.backgroundImage = now() ? `url("${thumb(now(), 480)}")` : ''; };
    const put = (u) => { if (game) library.setArt(g, key, u); else { g[key === 'hero' ? 'thumb' : 'icon'] = u; save(); changed('games'); } paint(); };
    const b = (t, fn) => { const n = el(`<button class="btn quiet">${t}</button>`); n.onclick = fn; return n; };
    const every = () => { const u = now(); if (!u) return; let n = 0; for (const y of store.cfg.games) if (art(y, key) === u) { library.setArt(y, key, ''); if (y[key] === u) y[key] = ''; n++; } save(); changed('games'); paint(); toast(`Removed from ${fmt.plural(n, 'game')}`, 'good'); };
    if (game && key === 'hero' && shared().has(now())) $('.acts2', fig).append(b('Remove from every game', every));
    $('.acts2', fig).append(b('Choose', async () => { const p = await ask('pickFile', { kind: key === 'icon' ? 'image' : 'media' }, { reply: 'filePicked', wait: 0 }); if (p.url) put(p.url); }), ...(game ? [b('Reset', () => { put(''); })] : [])); paint();
    fig.ondragover = (e) => { e.preventDefault(); fig.classList.add('drop'); }; fig.ondrop = async (e) => { e.preventDefault(); const u = await dropped(e); if (u) put(u); }; return fig;
  };
  box.append(part('cover', 'Cover'), part('hero', 'Behind the name'), part('icon', 'Icon'));
  sheet(x.name, box, { text: 'Pictures and short videos both work. You can also drop a file straight onto a cover on the shelf.', acts: [...(game ? [{ label: 'Find pictures online', icon: 'search', run: () => { toast('Looking for pictures'); ask('findArt', { name: g.name }, { reply: 'artFound', wait: 40000 }).then((m) => { let n = 0; for (const k of ['cover', 'hero', 'icon']) if (m[k]) { library.setArt(g, k, m[k]); n++; } toast(n ? `${fmt.plural(n, 'picture')} found for ${g.name}` : `Nothing found for ${g.name}`, n ? 'good' : ''); }).catch(() => toast('No answer from the picture search', 'bad')); } }] : []), { label: 'Done', main: !game, quiet: game }] });
}
async function dropped(e) {
  const file = [...(e.dataTransfer.files || [])].find((x) => /^(image|video)\//.test(x.type)); if (!file) return ''; if (file.size > 60e6) { toast('That file is over 60 MB.', 'bad'); return ''; }
  const data = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(file); }); const m = await ask('saveDrop', { name: file.name, data }, { reply: 'dropSaved', wait: 60000 }).catch(() => null); if (!m || !m.url) toast("That picture couldn't be saved.", 'bad'); return (m && m.url) || '';
}

async function details(x) {
  const g = x.ref, scan = scanOf(g) || {}, box = el('<div class="det"><p class="sel dim">Asking the store…</p><div class="facts"></div><div class="shots" hidden></div></div>');
  const facts = [['Played', x.seconds ? fmt.hours(x.seconds) : 'not yet'], ['Last time', fmt.ago(x.last)], ['From', x.kind === 'place' ? 'Roblox' : PLATFORM[x.platform] || 'This PC'], scan.size && ['On disk', fmt.size(scan.size)]].filter(Boolean), paint = () => { $('.facts', box).innerHTML = facts.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join(''); };
  paint(); sheet(x.name, box, { acts: [{ label: 'Start', main: true, run: () => setTimeout(() => start(x, { go: app.go }), 60) }, { label: 'Close', quiet: true }] });
  const q = x.kind === 'place' ? { kind: 'roblox', placeId: g.placeId, universeId: g.universeId } : x.platform === 'steam' ? { kind: 'steam', appId: String(g.scanId || '').replace(/\D/g, '') } : { kind: 'name', name: x.name };
  const a = await ask('gameDetails', q, { wait: 25000 }).catch(() => ({})), m = a.details || {}, up = m.upVotes, votes = up + m.downVotes; if (!box.isConnected) return; $('p', box).textContent = m.description || (a.error ? 'The store has nothing more to say about it.' : 'No description.'); $('p', box).classList.remove('dim');
  const add = (k, v) => { if (v !== undefined && v !== null && v !== '') facts.push([k, typeof v === 'number' ? fmt.num(v) : v]); }; add('Playing now', m.playing); add('Visits', m.visits); add('Favourites', m.favorites); add('Liked by', votes ? Math.round((up / votes) * 100) + '%' : ''); add('Made by', m.creator || m.developers); add('Kind', m.genres || m.genre); add('Released', m.released); add('Updated', m.updated ? fmt.ago(Date.parse(m.updated)) : ''); add('Critics', m.metacritic); paint();
  if ((m.shots || []).length) { const s = $('.shots', box); s.hidden = false; s.innerHTML = m.shots.slice(0, 10).map((u) => `<img src="${esc(u)}" alt="" loading="lazy">`).join(''); }
}

// ---- arranging, by hand or by keys
function shift(d) { const i = at(), j = Math.min(list.length - 1, Math.max(0, i + d)); if (i === j) return; const k = list.map((x) => x.key); k.splice(j, 0, k.splice(i, 1)[0]); keep(k); sound.play('nav'); coverOf(at())?.focus({ preventScroll: true }); mark(); }
function keep(keys) { const rest = own().order.filter((k) => !keys.includes(k)); own().order = [...keys, ...rest]; own().sort = 'mine'; save(); refresh(); }
function drag(shelf) {
  let d = null;
  shelf.addEventListener('pointerdown', (e) => { const c = e.target.closest('.cover'); if (!c || e.button || text || own().sort !== 'mine') return; d = { c, x: e.clientX, y: e.clientY, on: false, id: e.pointerId }; });
  shelf.addEventListener('pointermove', (e) => {
    if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.on) { if (Math.hypot(dx, dy) < 9) return; d.on = true; d.c.classList.add('drag'); shelf.setPointerCapture(d.id); }
    const r = shelf.getBoundingClientRect(); if (own().view !== 'grid') { if (e.clientX > r.right - 90) shelf.scrollLeft += 14; else if (e.clientX < r.left + 90) shelf.scrollLeft -= 14; }
    const over = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n !== d.c && n.classList?.contains('cover')); if (over) { const b = over.getBoundingClientRect(); over[e.clientX < b.left + b.width / 2 ? 'before' : 'after'](d.c); d.x = e.clientX; d.y = e.clientY; d.c.style.translate = ''; } else d.c.style.translate = `${dx}px ${dy * 0.2}px`;
  });
  const up = () => { if (!d) return; if (d.on) { const c = d.c; c.classList.remove('drag'); c.style.translate = ''; c.dataset.dragged = 1; setTimeout(() => c.removeAttribute('data-dragged'), 60); keep($$('.cover', shelf).map((n) => n.dataset.key)); } d = null; };
  shelf.addEventListener('pointerup', up); shelf.addEventListener('pointercancel', up);
  shelf.addEventListener('dragover', (e) => { const c = e.target.closest('.cover'); $$('.cover.drop', shelf).forEach((n) => n !== c && n.classList.remove('drop')); if (c) { e.preventDefault(); c.classList.add('drop'); } }); shelf.addEventListener('dragleave', (e) => e.target.closest?.('.cover')?.classList.remove('drop'));
  shelf.addEventListener('drop', async (e) => { e.preventDefault(); const c = e.target.closest('.cover'); if (!c) return; c.classList.remove('drop'); const x = list.find((y) => y.key === c.dataset.key), u = x && (await dropped(e)); if (!u) return; if (x.kind === 'game') library.setArt(x.ref, 'cover', u); else { x.ref.icon = u; save(); changed('games'); } toast('New picture for ' + x.name, 'good'); });
}
function typed(e) { if (e.ctrlKey || e.altKey || e.metaKey || e.key.length !== 1 || document.querySelector('#layers > *') || e.target.matches?.('input, textarea, select')) return; if (/[a-z]/i.test(e.key) && !/^[mxqe]$/i.test(e.key)) { const b = $('.g-find input', root); if (b) b.focus(); } }
export { choice, installed };
