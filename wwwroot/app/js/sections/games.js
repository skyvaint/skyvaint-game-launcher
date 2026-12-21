// Games: Home, Library, Roblox, Dev & AI and Stats. Every game is a square: its logo, its cover cut square, or its
// initials. One control per game: who plays, START, and everything else behind the dots.
import { app } from '../main.js';
import { send, ask } from '../host.js';
import { store, save, set, watch, changed, id, has, loadWork, saveWork } from '../store.js';
import { library, accounts, thumb, isVideo, hue, art, scanOf, PLATFORM } from '../library.js';
import { start } from '../launch.js';
import { hoverLevel } from '../hover.js';
import { add as addAccount } from '../accounts.js';
import { remembers, forget, rememberedName, upgradeAsk } from '../who.js';
import { galaxy as spiral } from '../galaxy.js';
import { frame, foot } from '../frame.js';
import { sound } from '../sound.js';
import { $, $$, el, esc, fmt, face, icon, menu, question, confirm, sheet, toast, iconButton, button, debounce, rem, still } from '../ui.js';

const VIEWS = [['home', 'Home'], ['library', 'Library'], ['galaxy', 'Galaxy'], ['roblox', 'Roblox'], ['dev', 'Dev & AI'], ['stats', 'Stats']];
// 4.0 opened Games on a store or "fav"; those are filters inside Library now.
const OLD = new Set(['all', 'fav', 'apps', 'hidden', ...Object.keys(PLATFORM)].filter((v) => v !== 'roblox'));
const FRAMES = [['clean', 'Clean', 'A soft shadow and nothing else'], ['glow', 'Glow ring', 'A ring of light around the chosen one'], ['holo', 'Holo edge', 'A slowly turning rainbow rim'], ['chrome', 'Chrome bevel', 'A polished metal rim']];
const SORTS = { mine: 'My order', recent: 'Last played', time: 'Most played', name: 'A to Z' };

let f = null, root = null, sel = '', text = '', offs = [], moving = false, was = '', dir = 1, fill = null, rs = null, rsWait = null, sky3 = null;
const items = new Map();
const own = () => store.own.games;
const cur = () => items.get(sel) || null;
const go = (p, v, a) => (has(p) ? app.go(p, v, a) : p === 'browser' && a && a.url ? send('openUrl', { url: a.url }) : null);
const site = (url) => go('browser', 'web', { url });
const run = (x) => { if (!x) return; if (x.dev) return runDev(x.dev); if (x.studio) { sound.play('confirm'); toast('Opening Roblox Studio'); send('openStudio', { placeId: x.ref.placeId, universeId: x.ref.universeId }); return; } start(x, { go }); };

const games = {
  get frame() { return f; },
  open(place, { view, key } = {}) {
    root = place; text = ''; moving = false; if (key) sel = key; upgradeAsk();
    let v = view || own().tab || 'home'; if (OLD.has(v)) { own().filter = v; v = 'library'; }
    f = frame(root, { title: 'Games', views: VIEWS, home: () => app.home(), onView: paint });
    f.show(v);
    const later = debounce(repaint, 90);
    offs = [watch('games', later), watch('accounts', later), watch('running', later), watch('work', () => { if (f && (f.view === 'roblox' || f.view === 'dev')) later(); })];
    addEventListener('keydown', typed);
  },
  close() { offs.forEach((o) => o()); offs = []; removeEventListener('keydown', typed); f = null; fill = null; sky3?.stop(); sky3 = null; items.clear(); },
  goto(view, { key } = {}) { if (key) sel = key; if (view && OLD.has(view)) { own().filter = view; view = 'library'; } if (view) f.show(view); else repaint(); },
  wake() { repaint(); },

  action(a) {
    if (!f) return false; const focus = document.activeElement, inBar = focus && f.bar.contains(focus), t = focus && focus.closest && focus.closest('.gs-t');
    if (f.view === 'galaxy' && !inBar && sky3?.action(a)) { foot(); return true; }
    if (moving) { if (a === 'left' || a === 'right') { shift(a === 'left' ? -1 : 1); return true; } if (a === 'ok' || a === 'back') { moving = false; $('.gs-grid', root)?.classList.remove('moving'); sound.play('confirm'); foot(); return true; } return true; }
    if (a === 'search') { if (f.view !== 'library') f.show('library'); $('.g-find input', root)?.focus(); return true; }
    if (a === 'menu') { const x = t ? items.get(t.dataset.key) : cur(); if (!x) return false; (x.dev ? devMenu : options)(x, t || $('.start .more', root) || { x: innerWidth / 2, y: innerHeight / 2 }); return true; }
    if (a === 'alt') { const x = t ? items.get(t.dataset.key) : cur(); if (!x || x.dev) return false; who(x, $('.start .as', root) || t || $('.start', root)); return true; }
    if (inBar) return false;
    if (a === 'back' && text) { text = ''; const b = $('.g-find input', root); if (b) b.value = ''; fill && fill(); return true; }
    if (a === 'ok' && t) { run(items.get(t.dataset.key)); return true; }
    return false; // arrows move to the nearest square
  },
  hints() {
    const x = cur(), v = f && f.view;
    if (moving) return [['side', 'Move it'], ['ok', 'Leave it here']];
    if (v === 'dev') return [['ok', 'Open'], ['menu', 'Options'], ['back', 'Menu']];
    if (v === 'galaxy') return [['move', 'Fly'], ['ok', x && x.on ? 'Return' : 'Start'], ['menu', 'Options'], ['back', 'Back']];
    if (v === 'stats') return [['move', 'Choose'], ['back', 'Menu']];
    return [['ok', x && x.on ? 'Return' : x && (x.kind === 'app' || x.kind === 'site') ? 'Open' : 'Start'], ['alt', 'Account'], ['menu', 'Options'], v === 'library' || v === 'home' ? ['search', 'Search'] : null, ['back', 'Menu']];
  },
  side: () => [['prev', ''], ['next', 'Views']],
};
export default games;

// ---- one view at a time; each comes in from the side it lies on
function paint(view, body, _f, quiet = false) {
  if (!quiet) { const a = VIEWS.findIndex((v) => v[0] === was), b = VIEWS.findIndex((v) => v[0] === view); dir = a < 0 || b >= a ? 1 : -1; was = view; if (own().tab !== view) { own().tab = view; save(); } }
  sky3?.stop(); sky3 = null; items.clear(); fill = null; root.dataset.view = view; root.dataset.frame = own().frame || 'glow';
  root.classList.toggle('still', own().motion === 'off'); root.classList.toggle('no-info', own().info === false); root.style.setProperty('--size', own().size || 1);
  const box = el(`<div class="gs-view gs-${view} ${quiet ? 'quiet' : ''}" style="--dir:${dir}"></div>`); body.append(box);
  ({ home, library: lib, galaxy, roblox, dev, stats })[view](box, quiet);
}
// The same shelf as a galaxy (galaxy.js).
function galaxy(box) {
  const l = library.all().filter((x) => !x.hidden && (x.kind === 'game' || x.kind === 'place')); if (!l.length) { box.append(el('<p class="empty"><b>No stars yet</b>Add a game in Library, or let skyvaint look for them. Each one becomes a body in your galaxy.</p>')); return; }
  l.forEach((x) => items.set(x.key, x)); sky3 = spiral(box, l, { start: run, more: options, chosen: (x) => { sel = x.key; foot(); } }); if (!f.bar.contains(document.activeElement)) sky3.focus();
}
// Again, in place: no entrance, same scroll, same focus.
function repaint() {
  if (!f || moving || !root.isConnected) return; const body = f.body, a = document.activeElement, k = a && a.closest && a.closest('.gs-t') && a.closest('.gs-t').dataset.key, inBody = body.contains(a);
  const scrolls = $$('[data-keep]', body).map((n) => [n.dataset.keep, n.scrollTop, n.scrollLeft]);
  body.replaceChildren(); paint(f.view, body, f, true);
  for (const [key, t, l] of scrolls) { const n = $(`[data-keep="${CSS.escape(key)}"]`, body); if (n) { n.scrollTop = t; n.scrollLeft = l; } }
  if (inBody && k) $(`.gs-t[data-key="${CSS.escape(k)}"]`, body)?.focus({ preventScroll: true });
  foot();
}

// ---- the square: yours first, then the store's square art, the cover cut square, the program's own icon, the initials
const steamId = (x) => (x && x.kind === 'game' && x.platform === 'steam' ? String(x.ref.scanId || x.ref.id || '').replace(/\D/g, '') : '');
const steam = (sid, file) => (sid && own().store !== false ? [`https://cdn.akamai.steamstatic.com/steam/apps/${sid}/${file}`, `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${sid}/${file}`] : []);
const pictureless = (u) => !u || isVideo(u);
function sources(x) {
  if (x.kind === 'app' || x.kind === 'site') return { list: [], icon: x.icon };
  if (x.kind === 'place') return { list: [x.icon, x.cover, x.wide].filter((u) => !pictureless(u)).map((u) => ({ u })), icon: '' };
  const g = x.ref, mine = ((store.cfg.art || {})[g.id] || {}).icon || '', sid = steamId(x), l = [];
  if (!pictureless(mine)) l.push({ u: mine });
  // A store's icon is often 32 pixels: only used here when it is big enough to fill a square.
  if (!pictureless(x.icon) && x.icon !== mine) l.push({ u: x.icon, min: 160 });
  for (const u of [art(g, 'cover'), ...steam(sid, 'library_600x900.jpg'), ...steam(sid, 'header.jpg'), art(g, 'hero')]) if (!pictureless(u)) l.push({ u });
  return { list: [...new Map(l.map((c) => [c.u, c])).values()], icon: x.icon };
}
const initials = (n) => String(n || '').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
function square(pic, x, px) {
  const { list, icon: ic } = sources(x), w = Math.max(128, Math.round(px / 64) * 64);
  const mono = () => { pic.className = 'gs-pic bare'; pic.replaceChildren(el(x.glyph ? `<span class="gs-gl">${icon(x.glyph)}</span>` : `<span class="gs-mono">${esc(initials(x.name))}</span>`)); };
  const small = () => { if (!ic || isVideo(ic)) return mono(); pic.className = 'gs-pic ico'; const b = el('<span class="gs-blur"></span>'), i = el('<img class="gs-ic" alt="" draggable="false" decoding="async">'); i.onload = () => { b.style.backgroundImage = `url("${i.src.replace(/"/g, '%22')}")`; i.classList.add('in'); }; i.onerror = mono; pic.replaceChildren(b, i); i.src = thumb(ic, 128); };
  if (!list.length) return small();
  const img = el('<img class="gs-art" alt="" draggable="false" decoding="async">'); let k = 0;
  const next = () => (++k < list.length ? (img.src = thumb(list[k].u, w)) : small());
  img.onerror = next; img.onload = () => { const c = list[k]; if (c.min && img.naturalWidth < c.min) return next(); img.onload = null; img.classList.add('in'); };
  pic.className = 'gs-pic'; pic.replaceChildren(img); img.src = thumb(list[0].u, w);
}

// One square with its name under it. `direct` starts on the first click (launchers); games are chosen first, then started.
function tile(x, i, { sub, direct = false, size = '', name = true } = {}) {
  items.set(x.key, x);
  const from = x.kind === 'place' ? 'Roblox' : x.kind === 'site' ? 'Website' : x.kind === 'app' ? 'Program' : PLATFORM[x.platform] || '';
  const line = sub ?? [x.on ? 'Running' : x.seconds ? fmt.hours(x.seconds) : x.kind === 'game' && !x.installed ? 'Not installed' : '', from].filter(Boolean).join('  ·  ');
  const b = el(`<button class="gs-t ${size} ${x.on ? 'live' : ''} ${x.kind === 'game' && !x.installed ? 'away' : ''} ${sel === x.key ? 'on' : ''} enter" data-key="${esc(x.key)}" style="--h:${hue(x.name)};--i:${Math.min(i, 24)}" draggable="false" aria-label="${esc(x.name)}${line ? ', ' + esc(line) : ''}">
    <span class="gs-sq"><span class="gs-pic"></span><span class="gs-edge" aria-hidden="true"></span><span class="gs-sheen" aria-hidden="true"></span>${x.fav ? `<span class="gs-fav">${icon('starOn')}</span>` : ''}${x.on ? '<i class="gs-live" aria-hidden="true"></i>' : ''}<span class="gs-go" aria-hidden="true">${icon('play')}</span></span>
    ${name ? `<span class="gs-n">${esc(x.name)}</span>${line ? `<small class="gs-s">${esc(line)}</small>` : ''}` : ''}</button>`);
  square($('.gs-pic', b), x, (size === 'sm' ? 5.5 : size === 'lg' ? 11 : 9.2) * (own().size || 1) * rem() * devicePixelRatio);
  let pre = false;
  b.onpointerdown = () => { pre = sel === x.key; };
  b.onfocus = () => select(x.key);
  b.onclick = (e) => { if (b.dataset.dragged) return; if (direct || pre || e.detail === 0) { pre = false; run(items.get(x.key) || x); return; } pre = true; select(x.key); sound.play('nav'); };
  b.ondblclick = () => { if (!direct) run(items.get(x.key) || x); };
  b.oncontextmenu = (e) => { e.preventDefault(); select(x.key); (x.dev ? devMenu : options)(items.get(x.key) || x, { x: e.clientX, y: e.clientY }); };
  // Leans toward the mouse.
  b.onpointermove = (e) => { if (own().tilt === false || hoverLevel() !== 'full' || own().motion === 'off' || still() || b.classList.contains('drag')) return; const r = b.getBoundingClientRect(); b.style.setProperty('--rx', `${(((e.clientY - r.top) / r.height) - 0.5) * -10}deg`); b.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width) - 0.5) * 12}deg`); };
  b.onpointerleave = () => { b.style.removeProperty('--rx'); b.style.removeProperty('--ry'); };
  b.addEventListener('animationend', () => b.classList.remove('enter'), { once: true });
  return b;
}
const mark = () => { for (const t of $$('.gs-t', root)) t.classList.toggle('on', t.dataset.key === sel); };
const tileOf = (key) => { const a = document.activeElement; return a && a.dataset && a.dataset.key === key ? a : $(`.gs-t[data-key="${CSS.escape(key)}"]`, root); };
function select(key, focus) {
  if (!items.has(key)) return;
  if (sel !== key) { sel = key; mark(); feature(true); foot(); }
  if (focus) tileOf(key)?.focus({ preventScroll: true });
}

// A row that scrolls sideways; the wheel moves it too.
function strip(title, list, { sub, see, keep, n = 0, size = '' } = {}) {
  const s = el(`<section class="gs-row"><header class="gs-h"><b>${esc(title)}</b><span>${esc(sub ?? fmt.plural(list.length, 'game'))}</span>${see ? '<button class="gs-see">See all</button>' : ''}</header><div class="gs-strip" data-keep="${esc(keep || title)}"></div></section>`), row = $('.gs-strip', s);
  if (see) $('.gs-see', s).onclick = () => { own().filter = see; save(); sound.play('toggle'); f.show('library'); };
  row.append(...list.map((x, i) => tile(x, n + i, { size })));
  row.addEventListener('wheel', (e) => { if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) && row.scrollWidth > row.clientWidth + 4) { const max = row.scrollWidth - row.clientWidth; if ((e.deltaY < 0 && row.scrollLeft <= 0) || (e.deltaY > 0 && row.scrollLeft >= max - 1)) return; row.scrollBy({ left: e.deltaY * 1.3 }); e.preventDefault(); } }, { passive: false });
  const ends = () => { s.classList.toggle('at-start', row.scrollLeft < 6); s.classList.toggle('at-end', row.scrollLeft > row.scrollWidth - row.clientWidth - 6); };
  row.addEventListener('scroll', ends, { passive: true }); requestAnimationFrame(ends);
  return s;
}

// ---- the chosen game, big: its square, its name, the control, its numbers
function featPanel(kind) {
  return el(`<section class="gs-feat ${kind}"><div class="gs-big"><i class="gs-orbit" aria-hidden="true"></i><span class="gs-halo" aria-hidden="true"></span><span class="gs-sq"><span class="gs-pic"></span><span class="gs-edge" aria-hidden="true"></span><span class="gs-sheen" aria-hidden="true"></span></span></div>
    <div class="gs-info"><span class="g-from"></span><h2></h2><span class="streak" aria-hidden="true"></span><p class="gs-line"></p><div class="go-row"></div></div><dl class="g-facts"></dl></section>`);
}
function feature(animate) {
  const box = root && $('.gs-feat', root); if (!box) return; const x = cur();
  box.classList.toggle('none', !x); if (!x) return;
  if (box.dataset.key !== x.key) {
    box.dataset.key = x.key; const pic = $('.gs-pic', box); square(pic, x, (box.classList.contains('side') ? 15 : 17) * rem() * devicePixelRatio);
    const halo = $('.gs-halo', box), u = sources(x).list[0]; halo.style.backgroundImage = u ? `url("${thumb(u.u, 128).replace(/"/g, '%22')}")` : ''; halo.style.setProperty('--h', hue(x.name));
    if (animate) { box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap'); }
  }
  $('.g-from', box).textContent = x.kind === 'place' ? 'Roblox place' : x.kind === 'site' ? 'Website' : x.kind === 'app' ? 'Program' : PLATFORM[x.platform] || '';
  $('h2', box).textContent = x.name;
  const bits = []; if (x.on) bits.push('<span class="good live-dot">Running now</span>'); else if (x.kind === 'game' && !x.installed) bits.push('Not installed');
  if (!bits.length && !x.seconds && !x.last) bits.push(x.kind === 'site' ? esc(x.ref.target || '') : x.kind === 'app' ? 'A program on this PC' : 'Never started from here');
  const kept = rememberedName(x); if (kept) bits.push(`Starts as <b>${esc(kept)}</b>`);
  $('.gs-line', box).innerHTML = bits.join('  ·  ') + ((x.ref.tagline && !x.on) ? `<span class="faint">  ${esc(x.ref.tagline)}</span>` : '');
  $('.go-row', box).replaceChildren(control(x), quick(x));
  const a = accounts.of(x), facts = [['Played', x.seconds ? fmt.hours(x.seconds) : x.kind === 'app' || x.kind === 'site' ? '' : 'Not yet'], ['Last time', x.last ? fmt.ago(x.last) : ''], ['Account', a ? a.name + (a.more ? ` +${a.more}` : '') : ''], ['Store', x.kind === 'game' ? PLATFORM[x.platform] || '' : x.kind === 'place' ? 'Roblox' : '']].filter((p) => p[1]);
  $('.g-facts', box).innerHTML = facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
}
function control(x) {
  const a = accounts.of(x), s = el(`<div class="start ${x.on ? 'live' : ''}"><i class="st-halo" aria-hidden="true"></i><i class="st-edge" aria-hidden="true"></i><i class="st-core" aria-hidden="true"></i></div>`), say = x.on ? 'RETURN' : x.kind === 'game' && !x.installed ? 'INSTALL' : x.kind === 'site' || x.kind === 'app' ? 'OPEN' : 'START';
  if (a) { const b = el(`<button class="as" title="${esc(a.name)}${a.more ? ` and ${a.more} more` : ''}. Click to change." aria-label="Account: ${esc(a.name)}">${face(a)}${a.more ? `<sup>+${a.more}</sup>` : ''}</button>`); b.onclick = () => who(x, b); s.append(b); }
  const g = el(`<button class="go" aria-label="${say}"><svg class="st-sat" viewBox="0 0 40 32" aria-hidden="true"><g transform="rotate(-14 20 16)"><path class="b" d="M3 16a17 5 0 0 1 34 0"/><circle cx="20" cy="16" r="8.6"/><path class="f" d="M3 16a17 5 0 0 0 34 0"/></g></svg><span class="st-say" aria-hidden="true">${[...say].map((c, i) => `<b style="--i:${i - (say.length - 1) / 2}">${c}</b>`).join('')}</span></button>`); g.onclick = () => run(x); s.append(g);
  if (x.on) { const h = el(`<button class="halt" title="Stop the game">${icon('stop')}</button>`); h.onclick = () => stop(x); s.append(h); }
  const m = el(`<button class="more" title="Everything else" aria-label="Options">${icon('dots')}</button>`); m.onclick = () => options(x, m); s.append(m); return s;
}
function quick(x) {
  const q = el('<div class="gs-quick"></div>');
  q.append(iconButton(x.fav ? 'starOn' : 'star', x.fav ? 'Remove from favourites' : 'Favourite', () => fav(x)));
  if (x.kind === 'game' || x.kind === 'place') q.append(iconButton('info', 'Details', () => details(x)));
  if (!x.studio) q.append(iconButton('image', 'Pictures', () => pictures(x)));
  return q;
}
const fav = (x) => { sound.play('star'); library.favourite(x.key, !x.fav); };
async function stop(x) { if (await confirm(`Stop ${x.name}?`, 'Anything it has not saved is lost.', 'Stop it')) send('stopGame', { id: x.ref.id }); }

// ---- Home: the chosen game big, then rows
const visible = () => library.all().filter((x) => !x.hidden);
function home(box, quiet) {
  if (!quiet) f.right.append(iconButton('search', 'Search your games', () => { f.show('library'); $('.g-find input', root)?.focus(); }), frameButton(), iconButton('plus', 'Add a game', (b) => adding(b)));
  const all = visible(), play = all.filter((x) => x.kind === 'game' || x.kind === 'place');
  if (!all.length) { box.append(emptyLibrary()); return; }
  const running = all.filter((x) => x.on), recent = [...running, ...library.recent(14).filter((x) => !x.on && !x.hidden)];
  const favs = library.sorted(all.filter((x) => x.fav)), places = all.filter((x) => x.kind === 'place').sort((a, b) => b.last - a.last || a.name.localeCompare(b.name));
  const added = store.cfg.games.slice(-14).reverse().map((g) => all.find((x) => x.key === g.id)).filter(Boolean);
  const most = play.filter((x) => x.seconds).sort((a, b) => b.seconds - a.seconds).slice(0, 12), apps = all.filter((x) => x.kind === 'app' || x.kind === 'site');
  const rows = el('<div class="gs-rows scroll" data-keep="home"></div>'); let n = 0;
  const add = (title, list, o = {}) => { if (!list.length) return; rows.append(strip(title, list, { ...o, n })); n += Math.min(list.length, 8); };
  add('Continue', recent, { sub: running.length ? `${running.length} running now` : 'Where you left off', see: 'all' });
  add('Favourites', favs, { see: 'fav' });
  add('Roblox places', places, { sub: fmt.plural(places.length, 'place'), see: 'roblox' });
  add('Most played', most, { sub: 'By hours played here' });
  add('Last added', added, { sub: 'Newest on your shelf', see: 'all' });
  add('Apps and sites', apps, { sub: fmt.plural(apps.length, 'shortcut'), see: 'apps' });
  if (!rows.children.length) add('Everything', library.sorted(play));
  if (!items.has(sel)) sel = (recent[0] || favs[0] || play[0] || all[0]).key;
  box.append(featPanel('wide'), rows); mark(); feature(false);
}
function emptyLibrary() {
  const e = el('<div class="empty gs-empty"><b>Nothing here yet</b>skyvaint utility looks in Steam, Epic and Roblox by itself. Anything else can be added by hand.<div class="gs-empty-acts"></div></div>');
  $('.gs-empty-acts', e).append(button('Look on this PC', () => { send('rescan'); setTimeout(found, 1400); }, { main: true, ic: 'search' }), button('Add a Roblox game', addPlace, { quiet: true, ic: 'roblox' }), button('Add a program', addProgram, { quiet: true, ic: 'file' }));
  return e;
}

// ---- Library: every game, filtered by store, with the chosen one beside the grid
function filters() {
  const all = library.all().filter((x) => !x.hidden), hasP = (p) => all.some((x) => x.kind === 'game' && x.platform === p), v = [['all', 'All']];
  if (all.some((x) => x.fav)) v.push(['fav', 'Favourites']);
  for (const p of Object.keys(PLATFORM)) if (p !== 'roblox' && hasP(p)) v.push([p, PLATFORM[p]]);
  if (library.places().length || hasP('roblox')) v.push(['roblox', 'Roblox']);
  if (all.some((x) => x.kind === 'app' || x.kind === 'site')) v.push(['apps', 'Apps']);
  if (library.all().some((x) => x.hidden)) v.push(['hidden', 'Hidden']);
  return v;
}
function listOf(view) {
  const q = text.toLowerCase(); let l = library.all();
  l = view === 'hidden' ? l.filter((x) => x.hidden) : l.filter((x) => !x.hidden);
  if (view === 'fav') l = l.filter((x) => x.fav); else if (view === 'apps') l = l.filter((x) => x.kind === 'app' || x.kind === 'site'); else if (view === 'roblox') l = l.filter((x) => x.platform === 'roblox');
  else if (PLATFORM[view]) l = l.filter((x) => x.kind === 'game' && x.platform === view); else if (view === 'all' && !q) l = l.filter((x) => x.kind === 'game' || x.kind === 'place');
  if (q) l = l.filter((x) => x.name.toLowerCase().includes(q));
  return library.sorted(l);
}
function lib(box, quiet) {
  if (!quiet) {
    const find = el(`<label class="field g-find">${icon('search')}<input placeholder="Search" aria-label="Search your games" spellcheck="false"></label>`), input = $('input', find); input.value = text;
    input.oninput = debounce(() => { text = input.value.trim(); fill && fill(); }, 80);
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); $('.gs-grid .gs-t', root)?.focus(); } };
    f.right.append(find, iconButton('sort', 'Order, size and look', (b) => arrange(b)), frameButton(), iconButton('plus', 'Add a game', (b) => adding(b)));
  }
  const v = filters(); if (!v.some((c) => c[0] === own().filter)) own().filter = 'all';
  const main = el('<div class="gs-main"><div class="gs-chips" role="tablist" aria-label="Show"></div><div class="gs-head"><b class="gs-label"></b><span class="gs-sub"></span></div><div class="gs-grid scroll" data-keep="grid" role="listbox" aria-label="Games"></div></div>');
  const chips = $('.gs-chips', main), grid = $('.gs-grid', main), wrap = el('<div class="gs-lib"></div>');
  for (const [k, label] of v) {
    const c = el(`<button class="chip ${k === own().filter ? 'on' : ''}" role="tab" aria-selected="${k === own().filter}" data-f="${k}">${esc(label)}<sup>${listOf(k).length || ''}</sup></button>`);
    c.onclick = () => { if (own().filter === k) return; own().filter = k; save(); sound.play('toggle'); for (const n of $$('.chip', chips)) { n.classList.toggle('on', n.dataset.f === k); n.setAttribute('aria-selected', n.dataset.f === k); } fill(true); };
    chips.append(c);
  }
  fill = (anim = false) => {
    if (!grid.isConnected) return; const l = listOf(text ? 'all' : own().filter), apps = l.length && l.every((x) => x.kind === 'app' || x.kind === 'site');
    for (const k of [...items.keys()]) if (!l.some((x) => x.key === k)) items.delete(k);
    $('.gs-label', main).textContent = text ? `Search: “${text}”` : (v.find((c) => c[0] === own().filter) || [, 'All'])[1];
    $('.gs-sub', main).textContent = l.length ? `${fmt.plural(l.length, apps ? 'app' : 'game')}  ·  ${SORTS[own().sort] || SORTS.mine}` : '';
    if (!l.length) { grid.replaceChildren(el(text ? `<p class="empty"><b>Nothing called “${esc(text)}”</b>Escape clears the search.</p>` : '<p class="empty"><b>Nothing here</b>Choose another store above, or add a game with the plus.</p>')); feature(false); return; }
    grid.replaceChildren(...l.map((x, i) => { const t = tile(x, i); if (!anim) t.classList.remove('enter'); return t; }));
    if (!items.has(sel)) sel = l[0].key; mark(); feature(anim);
  };
  wrap.append(main, featPanel('side')); box.append(wrap); drag(grid); fill(!quiet);
}

// ---- Roblox: the games you made, with their live numbers; the places you play; who plays
function work() { return store.work ? Promise.resolve(store.work) : Promise.race([loadWork(), new Promise((ok) => setTimeout(() => ok(null), 4000))]); }
function robloxStats(force) {
  const w = store.work, ids = [...new Set([...((w && w.games) || []).map((g) => g.universeId), ...library.places().map((p) => p.universeId)].filter(Boolean).map(Number))];
  if (!ids.length || rsWait) return; if (!force && rs && Date.now() - rs.at < 5 * 60e3 && ids.every((i) => rs.ids.includes(i))) return;
  rsWait = ask('robloxStats', { universeIds: ids }, { wait: 20000 })
    .then((m) => { rs = { items: m.items || [], history: m.history || {}, at: Date.now(), ids, error: '' }; })
    .catch(() => { rs = { items: [], history: {}, at: Date.now(), ids, error: 'Roblox did not answer' }; if (force) sound.play('error'); })
    .finally(() => { rsWait = null; if (f && f.view === 'roblox') repaint(); });
}
const statOf = (u) => (rs && rs.items.find((s) => +s.universeId === +u)) || null;
const hub = (u) => `https://create.roblox.com/dashboard/creations/experiences/${u}/overview`;
function placeItem(g) {
  const have = library.all().find((x) => x.kind === 'place' && +x.ref.placeId === +g.placeId); if (have) return have;
  const s = statOf(g.universeId), ref = { placeId: g.placeId, universeId: g.universeId, name: g.name, icon: (s && s.icon) || '' };
  return { key: 'p' + g.placeId, kind: 'place', ref, name: (s && s.name) || g.name, platform: 'roblox', cover: ref.icon, wide: '', icon: ref.icon, last: 0, seconds: 0, on: false, installed: true, hidden: false, fav: false };
}
function spark(h) {
  if (!h || h.length < 2) return ''; const v = h.map((p) => +p.playing || 0), lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const d = v.map((y, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * 100).toFixed(1)} ${(28 - ((y - lo) / span) * 24).toFixed(1)}`).join('');
  return `<svg class="gs-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-label="Players per day, last ${v.length} days"><path class="w" d="${d}L100 30L0 30Z"/><path class="l" d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
}
function roblox(box, quiet) {
  if (!quiet) f.right.append(button('Ask Roblox now', () => { robloxStats(true); toast('Asking Roblox'); }, { quiet: true, ic: 'reload' }), iconButton('plus', 'Add', (b) => menu(b, [
    { icon: 'roblox', label: 'One of your games', sub: 'See its players, visits and likes', run: addMine },
    { icon: 'pad', label: 'A place to play', sub: 'By link, number or name', run: addPlace },
    { icon: 'user', label: 'A Roblox account', run: () => addAccount.roblox() }], { side: 'left' })));
  const s = el('<div class="scroll gs-rb" data-keep="roblox"></div>'); box.append(s);
  // who plays: the ticked accounts start together
  const acc = el('<section class="gs-acc"><header class="gs-h"><b>Who plays</b><span>Ticked accounts start together. Starting a place still asks, unless you turned that off.</span></header><div class="gs-faces"></div></section>'), faces = $('.gs-faces', acc), chosen = store.cfg.roblox.selected || [];
  for (const a of accounts.roblox()) {
    const on = chosen.includes(a.id), b = el(`<button class="gs-face ${on ? 'on' : ''}" aria-pressed="${on}" title="${esc('@' + a.username)}">${face({ name: a.displayName || a.username, img: a.head || '' })}<b>${esc(a.displayName || a.username)}</b>${on ? `<i>${icon('check')}</i>` : ''}</button>`);
    b.onclick = () => { const l = (store.cfg.roblox.selected ||= []), i = l.indexOf(a.id); if (i < 0) l.push(a.id); else l.splice(i, 1); save(); sound.play('toggle'); changed('accounts'); };
    faces.append(b);
  }
  const plus = el(`<button class="gs-face add">${`<span class="face">${icon('plus')}</span>`}<b>Add</b></button>`); plus.onclick = () => addAccount.roblox(); faces.append(plus);
  s.append(acc);
  const mine = el('<section class="gs-mine"><header class="gs-h"><b>Made by you</b><span class="gs-tot"></span></header><div class="gs-exps"></div></section>'), exps = $('.gs-exps', mine); s.append(mine);
  const places = library.places().filter((p) => !p.hidden).map((p) => library.all().find((x) => x.key === 'p' + p.placeId)).filter(Boolean).sort((a, b) => b.last - a.last || a.name.localeCompare(b.name));
  const paintMine = (w) => {
    const l = (w && w.games) || [];
    if (!w) { exps.replaceChildren(el('<p class="faint">Your Work file did not open, so your own games cannot be listed right now.</p>')); return; }
    if (!l.length) { const e = el('<div class="empty"><b>Which games are yours?</b>Add one by its link and see who is playing, its visits, favourites and likes. Roblox publishes these numbers, so no sign-in is needed.<div class="gs-empty-acts"></div></div>'); $('.gs-empty-acts', e).append(button('Add one of your games', addMine, { main: true, ic: 'plus' })); exps.replaceChildren(e); return; }
    let playing = 0, visits = 0, known = 0;
    exps.replaceChildren(...l.map((g, i) => {
      const x = placeItem(g), st = statOf(g.universeId), votes = st ? (st.up || 0) + (st.down || 0) : 0; if (st) { playing += +st.playing || 0; visits += +st.visits || 0; known++; }
      const why = rs ? rs.error || 'Roblox has no numbers for this one' : 'Asking Roblox…', num = (v) => (st && v !== undefined && v !== null ? fmt.num(v) : '–');
      const r = el(`<article class="gs-exp" style="--i:${i}"><div class="gs-exp-t"></div><div class="gs-exp-m"><b>${esc(x.name)}</b><small>${st && st.updated ? `Updated ${esc(fmt.ago(Date.parse(st.updated)))}` : esc(why)}</small>${spark(rs && rs.history && rs.history[g.universeId])}</div>
        <dl class="gs-nums" ${st ? '' : `title="${esc(why)}"`}><div><dt>Playing now</dt><dd class="${st && st.playing ? 'hot' : ''}">${num(st && st.playing)}</dd></div><div><dt>Visits</dt><dd>${num(st && st.visits)}</dd></div><div><dt>Favourites</dt><dd>${num(st && st.favorites)}</dd></div><div><dt>Liked by</dt><dd>${votes ? Math.round(((st.up || 0) / votes) * 100) + '%' : '–'}</dd></div></dl><div class="gs-exp-a"></div></article>`);
      $('.gs-exp-t', r).append(tile(x, i, { size: 'sm', name: false }));
      $('.gs-exp-a', r).append(button('Play', () => run(x), { main: true, ic: 'play' }), button('Studio', () => { sound.play('confirm'); toast('Opening Roblox Studio'); send('openStudio', { placeId: g.placeId, universeId: g.universeId }); }, { quiet: true, ic: 'roblox' }),
        iconButton('chart', 'Creator Hub', () => site(hub(g.universeId))), iconButton('dots', 'Options', (b) => menu(b, [
          { icon: 'globe', label: 'Page on Roblox', run: () => site('https://www.roblox.com/games/' + g.placeId) },
          { icon: 'chart', label: 'Creator Hub', run: () => site(hub(g.universeId)) },
          { icon: 'copy', label: 'Copy the link', run: () => { send('copyText', { text: 'https://www.roblox.com/games/' + g.placeId }); toast('Link copied', 'good'); } },
          !library.places().some((p) => +p.placeId === +g.placeId) && { icon: 'pad', label: 'Also with the places I play', run: () => { (store.cfg.roblox.places ||= []).push({ placeId: g.placeId, universeId: g.universeId, name: g.name, icon: (st && st.icon) || '' }); save(); changed('games'); toast(`${g.name} is with your places`, 'good'); } }, '-',
          { icon: 'trash', label: 'Take it off this list', danger: true, run: async () => { if (await confirm(`Take ${g.name} off this list?`, 'Only the list changes. The game on Roblox is not touched.', 'Take it off')) { w.games = w.games.filter((y) => y !== g); saveWork(); } } }], { side: 'left' })));
      return r;
    }));
    $('.gs-tot', mine).textContent = known ? `${fmt.num(playing)} playing now  ·  ${fmt.num(visits)} visits in all` : fmt.plural(l.length, 'game');
    robloxStats(false); mark();
  };
  if (store.work) paintMine(store.work); else { exps.replaceChildren(el('<p class="faint">Opening your Work file…</p>')); work().then((w) => { if (box.isConnected) paintMine(w); }); }
  if (places.length) s.append(strip('Places you play', places, { sub: fmt.plural(places.length, 'place'), keep: 'rb-places', n: 6 }));
  else s.append(el('<section class="gs-row"><header class="gs-h"><b>Places you play</b><span>None yet. The plus at the top adds one.</span></header></section>'));
  if (!items.has(sel)) sel = (places[0] || {}).key || ''; mark();
}

// ---- Dev & AI: the programs and sites you make games with, one press each
const GROUPS = [['make', 'Make'], ['ai', 'AI'], ['web', 'On the web']];
const favicon = (host) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`;
const WANT = [[/^claude$/i, 'Claude', 'ai'], [/^chatgpt$/i, 'ChatGPT', 'ai'], [/^(visual studio code|vs ?code)$/i, 'VS Code', 'make'], [/^cursor$/i, 'Cursor', 'make'], [/^blender\b/i, 'Blender', 'make'], [/^github desktop$/i, 'GitHub Desktop', 'make'], [/^figma$/i, 'Figma', 'make'], [/^windows terminal$|^terminal$/i, 'Terminal', 'make']];
function devList() {
  const o = own(); if (Array.isArray(o.dev)) return o.dev;
  const s = (name, url, group) => ({ id: id(), kind: 'url', group, name, target: url, icon: favicon(new URL(url).hostname) });
  o.dev = [{ id: id(), kind: 'studio', group: 'make', name: 'Roblox Studio' }, s('Claude', 'https://claude.ai', 'ai'), s('ChatGPT', 'https://chatgpt.com', 'ai'), s('Creator Hub', 'https://create.roblox.com/dashboard/creations', 'web'), s('Roblox docs', 'https://create.roblox.com/docs', 'web'), s('DevForum', 'https://devforum.roblox.com', 'web')];
  save(); setTimeout(() => lookOnPc(true), 400); return o.dev;
}
// Programs from the Start menu that belong here: Claude's and ChatGPT's desktop apps take the place of their websites.
async function lookOnPc(quiet) {
  const m = await ask('startMenu', {}, { wait: 15000 }).catch(() => null); if (!m) { if (!quiet) { sound.play('error'); toast('The Start menu did not answer', 'bad'); } return; }
  const l = devList(); let n = 0;
  for (const a of m.apps || []) {
    const w = WANT.find(([re]) => re.test(a.name)); if (!w) continue; const [, name, group] = w;
    const have = l.find((d) => d.name.toLowerCase() === name.toLowerCase());
    if (have && have.kind === 'app') continue;
    const item = { kind: 'app', group, name, target: a.path, process: a.process || '', icon: a.icon || '' };
    if (have) Object.assign(have, item); else l.push({ id: id(), ...item }); n++;
  }
  save(); if (n) { toast(`${fmt.plural(n, 'program')} found on this PC`, 'good'); changed('games'); } else if (!quiet) toast('Nothing new in the Start menu');
}
const devItem = (d) => ({ key: 'd:' + d.id, kind: d.kind === 'url' ? 'site' : 'app', ref: d, dev: d, name: d.name, platform: 'app', icon: d.icon || '', cover: '', wide: '', glyph: d.kind === 'studio' ? 'roblox' : '', last: d.lastUsed || 0, seconds: 0, on: false, installed: true, hidden: false, fav: false });
function runDev(d) {
  d.lastUsed = Date.now(); save();
  if (d.kind === 'studio') { sound.play('confirm'); toast('Opening Roblox Studio'); send('openStudio', { placeId: 0, universeId: 0, path: d.target || '' }); return; }
  if (d.kind === 'url') { sound.play('confirm'); site(d.target); return; }
  start(devItem(d), { go });
}
function dev(box, quiet) {
  if (!quiet) f.right.append(button('Look on this PC', () => lookOnPc(false), { quiet: true, ic: 'search' }), iconButton('plus', 'Add', (b) => devAdd(b, 'make')));
  const s = el('<div class="scroll gs-dv" data-keep="dev"></div>'), l = devList(); let n = 0; box.append(s);
  for (const [g, label] of GROUPS) {
    const mine = l.filter((d) => (d.group || 'make') === g);
    const sec = el(`<section class="gs-row gs-grp"><header class="gs-h"><b>${label}</b><span>${mine.length ? fmt.plural(mine.length, 'shortcut') : 'Nothing yet'}</span></header><div class="gs-strip wrap" data-keep="dev-${g}"></div></section>`), row = $('.gs-strip', sec);
    row.append(...mine.map((d) => tile(devItem(d), n++, { direct: true, sub: d.kind === 'studio' ? 'Opens Studio' : d.kind === 'url' ? new URL(d.target).hostname.replace(/^www\./, '') : 'Program' })));
    const add = el(`<button class="gs-add" aria-label="Add to ${esc(label)}"><span class="gs-sq">${icon('plus')}</span><span class="gs-n">Add</span></button>`); add.onclick = () => devAdd(add, g); row.append(add);
    s.append(sec);
  }
  // Your own Roblox games, straight into Studio.
  const studio = (w) => { const g = (w && w.games) || []; if (!g.length || !box.isConnected) return; const list = g.map((x) => ({ ...placeItem(x), key: 'st:' + x.placeId, studio: true, fav: false })); s.append(strip('Open in Studio', list, { sub: 'Your games, straight into Roblox Studio', keep: 'dev-studio', n })); for (const t of $$('[data-keep="dev-studio"] .gs-t', s)) { const x = items.get(t.dataset.key); t.onclick = () => run(x); $('.gs-s', t) && ($('.gs-s', t).textContent = 'Opens in Studio'); } };
  if (store.work) studio(store.work); else work().then(studio);
}
async function devAdd(at0, group) {
  const put = (d) => { devList().push({ id: id(), group, ...d }); save(); sound.play('confirm'); changed('games'); toast(`${d.name} added`, 'good'); };
  menu(at0, [{ head: `Add to ${(GROUPS.find((g) => g[0] === group) || [, ''])[1]}` },
    { icon: 'list', label: 'A program from the Start menu', run: () => startMenu(put) },
    { icon: 'file', label: 'A program file', sub: 'Any .exe or shortcut', run: async () => { const p = await ask('pickFile', { kind: 'exe' }, { reply: 'filePicked', wait: 0 }); if (p.path) put({ kind: 'app', name: p.title || p.name, target: p.path, process: p.process || '', icon: p.icon || '' }); } },
    { icon: 'globe', label: 'A website', run: async () => { const v = await question({ title: 'Add a website', fields: [{ key: 'url', label: 'Address', hint: 'https://', need: true }, { key: 'name', label: 'Name (optional)' }] }); if (!v) return; const u = /^[a-z]+:\/\//i.test(v.url) ? v.url : 'https://' + v.url; let h = ''; try { h = new URL(u).hostname; } catch { sound.play('error'); return toast("That isn't a web address.", 'bad'); } put({ kind: 'url', name: v.name || h.replace(/^www\./, ''), target: u, icon: favicon(h) }); } },
    !devList().some((d) => d.kind === 'studio') && { icon: 'roblox', label: 'Roblox Studio', run: () => put({ kind: 'studio', name: 'Roblox Studio' }) },
  ], { side: 'left' });
}
async function startMenu(put) {
  const box = el('<div></div>'), find0 = el(`<label class="field">${icon('search')}<input placeholder="Search your programs" spellcheck="false"></label>`), list = el('<div class="list" style="margin-top:.6rem"></div>'), i = $('input', find0); box.append(find0, list);
  const s = sheet('From the Start menu', box, { wide: false, acts: [{ label: 'Close', quiet: true }] }); list.append(el('<p class="faint">Reading the Start menu…</p>'));
  const m = await ask('startMenu', {}, { wait: 15000 }).catch(() => ({ apps: [] })), apps = m.apps || [];
  const draw = () => { const q = i.value.toLowerCase(); list.replaceChildren(...apps.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 80).map((a) => { const r = el(`<button class="row"><span class="lead">${a.icon ? `<img class="face" style="border-radius:.2rem" src="${esc(a.icon)}" alt="">` : face({ name: a.name })}<span><b>${esc(a.name)}</b></span></span><span class="ctl ice">Add</span></button>`); r.onclick = () => { put({ kind: 'app', name: a.name, target: a.path, process: a.process || '', icon: a.icon || '' }); s.close(); }; return r; })); if (!list.children.length) list.append(el('<p class="faint">Nothing by that name.</p>')); };
  i.oninput = debounce(draw, 60); draw(); i.focus();
}
function devMenu(x, at0) {
  const d = x.dev, l = devList();
  menu(at0, [{ icon: d.kind === 'url' ? 'globe' : 'play', label: 'Open', run: () => runDev(d) },
    { icon: 'edit', label: 'Rename', run: async () => { const v = await question({ title: 'Name', fields: [{ key: 'n', label: 'Name', value: d.name, need: true }, ...(d.kind !== 'studio' ? [{ key: 't', label: d.kind === 'url' ? 'Address' : 'What it starts', value: d.target || '' }] : [])] }); if (v) { d.name = v.n; if (v.t) d.target = v.t; save(); changed('games'); } } },
    { icon: 'image', label: 'Choose a picture', run: async () => { const p = await ask('pickFile', { kind: 'image' }, { reply: 'filePicked', wait: 0 }); if (p.url) { d.icon = p.url; save(); changed('games'); } } }, '-',
    { head: 'Belongs in' }, ...GROUPS.map(([g, label]) => ({ label, on: (d.group || 'make') === g, run: () => { d.group = g; save(); sound.play('pick'); changed('games'); } })), '-',
    { icon: 'back', label: 'Earlier', off: l.indexOf(d) <= 0, run: () => { const i = l.indexOf(d); l.splice(i, 1); l.splice(i - 1, 0, d); save(); changed('games'); } },
    { icon: 'next', label: 'Later', off: l.indexOf(d) >= l.length - 1, run: () => { const i = l.indexOf(d); l.splice(i, 1); l.splice(i + 1, 0, d); save(); changed('games'); } },
    { icon: 'trash', label: 'Remove', danger: true, run: () => { l.splice(l.indexOf(d), 1); save(); changed('games'); toast(`${d.name} removed`, '', { label: 'Undo', run: () => { l.push(d); save(); changed('games'); } }); } }], { side: at0 instanceof Element ? 'left' : 'down' });
}

// ---- Stats: hours played here, true to what was measured
function stats(box) {
  const s = el('<div class="scroll gs-st" data-keep="stats"></div>'); box.append(s);
  const all = library.all().filter((x) => x.kind === 'game' || x.kind === 'place'), played = all.filter((x) => x.seconds > 0).sort((a, b) => b.seconds - a.seconds);
  const total = played.reduce((t, x) => t + x.seconds, 0), sessions = store.cfg.games.reduce((t, g) => t + (+(store.stats[g.id] || {}).count || 0), 0), last = all.filter((x) => x.last).sort((a, b) => b.last - a.last);
  if (!played.length && !last.length) { s.append(el('<p class="empty"><b>No hours yet</b>skyvaint utility counts the time of every game it starts. Play something and the numbers appear here.</p>')); return; }
  const big = [['Hours played', fmt.hours(total)], ['Games played', String(played.length)], sessions ? ['Times started', fmt.num(sessions)] : null, ['Most played', played[0] ? played[0].name : '–'], ['Last played', last[0] ? `${last[0].name}, ${fmt.ago(last[0].last)}` : '–']].filter(Boolean);
  s.append(el(`<dl class="gs-bignums">${big.map(([k, v], i) => `<div style="--i:${i}"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`));
  const cols = el('<div class="gs-cols"><section class="gs-top"><header class="gs-h"><b>Most played</b><span>Hours counted by skyvaint utility</span></header><ol class="gs-rank"></ol></section><div class="gs-side"><section><header class="gs-h"><b>By store</b></header><div class="gs-by"></div></section><section><header class="gs-h"><b>Recently played</b></header><ol class="gs-recent"></ol></section></div></div>');
  const top = played[0] ? played[0].seconds : 1, rank = $('.gs-rank', cols);
  played.slice(0, 12).forEach((x, i) => { const li = el(`<li style="--i:${i}"><span class="gs-no num">${i + 1}</span><span class="gs-mini"></span><span class="gs-nm"><b>${esc(x.name)}</b><span class="gs-bar"><i style="--k:${(x.seconds / top).toFixed(3)}"></i></span></span><span class="gs-hr num">${fmt.hours(x.seconds)}<small>${Math.round((x.seconds / total) * 100)}%</small></span></li>`); li.querySelector('.gs-mini').append(tile(x, i, { size: 'xs', name: false })); rank.append(li); });
  const by = new Map(); for (const x of played) { const k = x.kind === 'place' ? 'Roblox places' : PLATFORM[x.platform] || 'Other'; by.set(k, (by.get(k) || 0) + x.seconds); }
  const byTop = Math.max(1, ...by.values());
  $('.gs-by', cols).append(...[...by].sort((a, b) => b[1] - a[1]).map(([k, v], i) => el(`<div class="gs-byr" style="--i:${i}"><span>${esc(k)}</span><span class="gs-bar"><i style="--k:${(v / byTop).toFixed(3)}"></i></span><b class="num">${fmt.hours(v)}</b></div>`)));
  const rec = $('.gs-recent', cols); last.slice(0, 8).forEach((x, i) => { const li = el(`<li style="--i:${i}"><span class="gs-mini"></span><span class="gs-nm"><b>${esc(x.name)}</b><small>${esc(fmt.ago(x.last))}${x.seconds ? `  ·  ${esc(fmt.hours(x.seconds))} in all` : ''}</small></span></li>`); li.querySelector('.gs-mini').append(tile(x, i + 12, { size: 'xs', name: false })); rec.append(li); });
  s.append(cols);
}

// ---- the menus
function frameButton() { return iconButton('layers', 'Frame of the squares', (b) => menu(b, [{ head: 'Frame of the squares' }, ...FRAMES.map(([v, l, sub]) => ({ label: l, sub, on: (own().frame || 'glow') === v, run: () => { root.dataset.frame = v; sound.play('pick'); set('skyvaint.games.frame', v); } }))], { side: 'left' })); }
function who(x, at0) {
  if (!x) return; const l = accounts.list(x); if (!l.length && x.platform !== 'roblox' && x.platform !== 'epic' && x.platform !== 'steam') return;
  const add = { epic: ['Add an Epic account', () => addAccount.epic(at0)], steam: ['Add a Steam account', () => addAccount.steam()], roblox: ['Add a Roblox account', () => addAccount.roblox()] }[x.platform];
  sound.play('open');
  menu(at0, [{ head: x.platform === 'roblox' ? 'Who plays? More than one is fine.' : 'Who plays?' }, ...l.map((a) => ({ img: a.img, label: a.name, sub: a.sub, on: a.on, run: () => { accounts.choose(x, a.id); sound.play('toggle'); if (x.platform === 'roblox') setTimeout(() => who(x, $('.start .as', root) || at0), 30); } })), '-', { icon: 'plus', label: add[0], run: add[1] },
    remembers(x) && { icon: 'x', label: `Forget “${rememberedName(x)}” for this game`, sub: 'Asks again next time', run: () => { forget(x); sound.play('toggle'); } }]);
}
function options(x, at0) {
  if (!x) return; const g = x.ref, game = x.kind === 'game', place = x.kind === 'place', appId = game && x.platform === 'steam' ? String(g.scanId || '').replace(/\D/g, '') : '';
  const mineGame = place && store.work && (store.work.games || []).find((y) => +y.placeId === +g.placeId);
  sound.play('open');
  menu(at0, [
    { icon: x.fav ? 'starOn' : 'star', label: x.fav ? 'Remove from favourites' : 'Favourite', run: () => fav(x) },
    (game || place) && { icon: 'info', label: 'Details', run: () => details(x) },
    { icon: 'image', label: 'Pictures', run: () => pictures(x) },
    { icon: 'edit', label: 'Name and options', run: () => edit(x) },
    remembers(x) && { icon: 'user', label: `Forget “${rememberedName(x)}”`, sub: 'Asks which account again', run: () => { forget(x); sound.play('toggle'); } }, '-',
    game && g.target && !/^sv:/.test(g.target) && { icon: 'folder', label: 'Open its folder', run: () => send('revealFile', { path: g.dir || g.target, id: g.id }) },
    place && { icon: 'roblox', label: 'Open in Studio', run: () => { toast('Opening Roblox Studio'); send('openStudio', { placeId: g.placeId, universeId: g.universeId || (mineGame && mineGame.universeId) || 0 }); } },
    place && (g.universeId || mineGame) && { icon: 'chart', label: 'Creator Hub', run: () => site(hub(g.universeId || mineGame.universeId)) },
    (appId || place) && { icon: 'globe', label: place ? 'Page on Roblox' : 'Page on Steam', run: () => site(place ? `https://www.roblox.com/games/${g.placeId}` : `https://store.steampowered.com/app/${appId}`) },
    { icon: 'pin', label: 'Put it on a bar', run: () => toBar(x) },
    f && f.view === 'library' && { icon: 'swap', label: 'Move it', off: !!text || own().sort !== 'mine', run: () => { moving = true; $('.gs-grid', root)?.classList.add('moving'); tileOf(x.key)?.focus(); foot(); } },
    x.on && { icon: 'stop', label: 'Stop the game', danger: true, run: () => stop(x) }, '-',
    { icon: 'eye', label: x.hidden ? 'Show it again' : 'Hide it', run: () => { g.hidden = !x.hidden; save(); changed('games'); if (!x.hidden) toast(`${x.name} is hidden`, '', { label: 'Undo', run: () => { g.hidden = false; save(); changed('games'); } }); } },
    { icon: 'trash', label: 'Take it off the shelf', danger: true, run: async () => { if (await confirm(`Take ${x.name} off the shelf?`, 'The game itself stays installed, and its hours are kept.', 'Take it off')) library.remove(x); } },
  ], { side: at0 instanceof Element ? 'left' : 'down' });
}
function toBar(x) {
  const nx = store.cfg.nexus, bars = [nx, ...(nx.bars || [])], put = (b) => { const l = (b.items ||= []), it = x.kind === 'game' ? { kind: 'game', gameId: x.ref.id, name: x.name, icon: x.icon || x.cover } : x.kind === 'place' ? { kind: 'url', name: x.name, target: `roblox://experiences/start?placeId=${x.ref.placeId}`, icon: x.icon } : { ...x.ref, id: undefined };
    if (l.some((y) => (it.gameId ? y.gameId === it.gameId : y.target === it.target))) return toast('It is already on that bar'); l.push({ ...it, id: id() }); b.enabled = true; save(); changed('bars'); toast(`${x.name} is on ${b.name || 'the bar'}`, 'good'); };
  if (bars.length === 1) return put(nx); menu($('.start .more', root) || { x: innerWidth / 2, y: innerHeight / 2 }, [{ head: 'Which bar?' }, ...bars.map((b) => ({ icon: 'side', label: b.name || 'Main bar', run: () => put(b) }))]);
}
function arrange(b) {
  const o = own(), beh = store.cfg.behavior, flip = (k, v) => () => { o[k] = v; save(); sound.play('toggle'); changed('games'); };
  menu(b, [{ head: 'Order' }, ...Object.entries(SORTS).map(([v, l]) => ({ label: l, on: (o.sort || 'mine') === v, run: () => { sound.play('pick'); set('skyvaint.games.sort', v); } })), '-', { head: 'Squares' },
    ...[[0.8, 'Small'], [1, 'Medium'], [1.25, 'Large']].map(([v, l]) => ({ label: l, on: (o.size || 1) === v, run: () => { sound.play('pick'); set('skyvaint.games.size', v); } })),
    ...FRAMES.map(([v, l]) => ({ label: `Frame: ${l}`, on: (o.frame || 'glow') === v, run: () => { root.dataset.frame = v; sound.play('pick'); set('skyvaint.games.frame', v); } })),
    { label: 'Pictures from Steam when you have none', on: o.store !== false, run: flip('store', o.store === false) }, '-', { head: 'Starting' },
    { label: 'Ask which account before starting', sub: 'Epic, Steam and Roblox', on: beh.promptAccount !== false, run: () => { beh.promptAccount = beh.promptAccount === false; save(); sound.play('toggle'); changed('behavior', 'games'); } },
    { label: 'Ask even with only one account', on: beh.promptOne !== false, off: beh.promptAccount === false, run: () => { beh.promptOne = beh.promptOne === false; save(); sound.play('toggle'); changed('behavior'); } }, '-', { head: 'Movement' },
    ...[['full', 'Light on the sides'], ['soft', 'A little light on the sides'], ['off', 'No light on the sides']].map(([v, l]) => ({ label: l, on: (store.own.look.vfx || 'full') === v, run: () => set('skyvaint.look.vfx', v) })),
    { label: 'Squares lean toward the mouse', on: o.tilt !== false, run: flip('tilt', o.tilt === false) }, { label: 'Everything moves', on: o.motion !== 'off', run: flip('motion', o.motion === 'off' ? 'full' : 'off') }, { label: 'Numbers beside the name', on: o.info !== false, run: flip('info', o.info === false) }], { side: 'left' });
}
async function addProgram() { const p = await ask('pickFile', { kind: 'exe' }, { reply: 'filePicked', wait: 0 }); if (p.path) { const g = library.add({ name: p.title || p.name, target: p.path, process: p.process || '', icon: p.icon || '' }); sel = g.id; own().filter = 'all'; f.show('library'); pictures(library.all().find((x) => x.key === g.id)); } }
function adding(b) {
  const fresh = library.unseen(); menu(b, [
    { icon: 'search', label: 'Look on this PC again', sub: fresh.length ? `${fresh.length} found that are not on the shelf` : 'Steam, Epic, Roblox and more', run: () => { send('rescan'); setTimeout(found, 1400); } },
    { icon: 'file', label: 'A program', sub: 'Any .exe or shortcut', run: addProgram },
    { icon: 'roblox', label: 'A Roblox game', sub: 'By link, number or name', run: addPlace },
    { icon: 'globe', label: 'A website', run: async () => { const v = await question({ title: 'Add a website', fields: [{ key: 'url', label: 'Address', hint: 'https://', need: true }, { key: 'name', label: 'Name (optional)' }] }); if (!v) return; const u = /^[a-z]+:\/\//i.test(v.url) ? v.url : 'https://' + v.url; let h = ''; try { h = new URL(u).hostname; } catch { sound.play('error'); return toast("That isn't a web address.", 'bad'); } (own().apps ||= []).push({ id: id(), kind: 'url', name: v.name || h.replace(/^www\./, ''), target: u, icon: favicon(h) }); save(); own().filter = 'apps'; changed('games'); f.show('library'); } },
  ], { side: 'left' });
}
function found() {
  const l = library.unseen(); if (!l.length) return toast('Everything found on this PC is already on the shelf'); const box = el('<div class="list"></div>');
  const s = sheet('Found on this PC', box, { wide: false, text: 'Choose what belongs on the shelf.', acts: l.length > 1 ? [{ label: `Add all ${l.length}`, main: true, run: () => library.addFound(l) }, { label: 'Close', quiet: true }] : [{ label: 'Close', quiet: true }] });
  for (const g of l) { const r = el(`<button class="row"><span class="lead">${g.icon || g.cover ? `<img class="face" style="border-radius:.2rem" src="${esc(thumb(g.icon || g.cover, 96))}" alt="">` : face({ name: g.name })}<span><b>${esc(g.name)}</b><span class="sub">${esc(PLATFORM[g.platform] || '')}${g.installed === false ? ', not installed' : ''}</span></span></span><span class="ctl ice">Add</span></button>`); r.onclick = () => { library.addFound([g]); r.remove(); if (!box.children.length) s.close(); }; box.append(r); }
}
async function resolve(title) {
  const v = await question({ title, fields: [{ key: 'q', label: 'Link, number or name', hint: 'https://www.roblox.com/games/…', need: true }], ok: 'Find it' }); if (!v) return null;
  const m = await ask('robloxResolvePlace', { input: v.q }, { reply: 'robloxPlaceResolved' }).catch((e) => ({ error: e.message })); if (m.error || !m.place) { sound.play('error'); toast(m.error || 'Roblox did not answer.', 'bad'); return null; }
  return m.place;
}
async function addPlace() {
  const p = await resolve('Add a Roblox game'); if (!p) return;
  const l = (store.cfg.roblox.places ||= []); if (!l.some((x) => +x.placeId === +p.placeId)) l.push(p); save(); sel = 'p' + p.placeId; changed('games'); sound.play('confirm'); toast(`${p.name} added`, 'good'); if (f && f.view !== 'roblox' && f.view !== 'home') { own().filter = 'roblox'; f.show('library'); }
}
async function addMine() {
  const p = await resolve('Add one of your games'); if (!p) return;
  let u = p.universeId; if (!u) { const d = await ask('gameDetails', { kind: 'roblox', placeId: p.placeId }, { wait: 20000 }).catch(() => ({})); u = d.details && d.details.universeId; }
  if (!u) { sound.play('error'); return toast('Roblox has no game with that number.', 'bad'); }
  const w = await work(); if (!w) { sound.play('error'); return toast('Your Work file did not open.', 'bad'); }
  if (!w.games.some((g) => +g.universeId === +u)) w.games.push({ id: id(), name: p.name, placeId: p.placeId, universeId: u }); rs = null; saveWork(); sound.play('confirm'); toast(`${p.name} is with your games`, 'good');
}
async function edit(x) {
  const g = x.ref, game = x.kind === 'game', place = x.kind === 'place';
  const v = await question({ title: x.name, fields: [{ key: 'name', label: 'Name', value: g.name, need: true }, ...(place ? [{ key: 'server', label: 'Private server link', value: g.server || '', hint: 'Empty joins any server' }] : []),
    ...(game || x.kind === 'app' || x.kind === 'site' ? [{ key: 'target', label: x.kind === 'site' ? 'Address' : 'What it starts', value: g.target, pick: x.kind === 'site' ? null : async () => (await ask('pickFile', { kind: 'exe' }, { reply: 'filePicked', wait: 0 })).path }] : []),
    ...(game || x.kind === 'app' ? [{ key: 'args', label: 'Extra words for the program', value: g.args || '', hint: '-windowed', say: 'Passed to it as they are. Leave empty if you are not sure.' }] : []), ...(game ? [{ key: 'tagline', label: 'A line of your own', value: g.tagline || '' }] : [])] });
  if (v) { Object.assign(g, v); save(); changed('games'); }
}
// The square logo first: that is what Games shows. The cover is the fallback, cut square.
function pictures(x) {
  if (!x) return; const g = x.ref, game = x.kind === 'game', box = el('<div class="pics two"></div>');
  const part = (key, label, say) => {
    const now = () => (game ? art(g, key) : g.icon || ''), fig = el(`<figure><b>${label}</b><small class="faint">${say}</small><div class="p ${key}"></div><div class="acts2"></div></figure>`), paint0 = () => { $('.p', fig).style.backgroundImage = now() ? `url("${thumb(now(), 480)}")` : ''; };
    const put = (u) => { if (game) library.setArt(g, key, u); else { g.icon = u; save(); changed('games'); } paint0(); };
    const b = (t, fn) => { const n = el(`<button class="btn quiet">${t}</button>`); n.onclick = fn; return n; };
    $('.acts2', fig).append(b('Choose', async () => { const p = await ask('pickFile', { kind: 'image' }, { reply: 'filePicked', wait: 0 }); if (p.url) put(p.url); }), ...(game ? [b('Reset', () => put(''))] : [])); paint0();
    fig.ondragover = (e) => { e.preventDefault(); fig.classList.add('drop'); }; fig.ondrop = async (e) => { e.preventDefault(); const u = await dropped(e); if (u) put(u); }; return fig;
  };
  box.append(part('icon', 'Square logo', 'Shown on every square. Best at 512 × 512 or more.'), ...(game ? [part('cover', 'Cover', 'Used, cut square, when there is no logo.')] : []));
  sheet(x.name, box, { text: 'You can also drop a picture straight onto a square in the Library.', acts: [...(game ? [{ label: 'Find pictures online', icon: 'search', run: () => { toast('Looking for pictures'); ask('findArt', { name: g.name }, { reply: 'artFound', wait: 40000 }).then((m) => { let n = 0; for (const k of ['cover', 'hero', 'icon']) if (m[k]) { library.setArt(g, k, m[k]); n++; } toast(n ? `${fmt.plural(n, 'picture')} found for ${g.name}` : `Nothing found for ${g.name}`, n ? 'good' : ''); }).catch(() => toast('No answer from the picture search', 'bad')); } }] : []), { label: 'Done', main: !game, quiet: game }] });
}
async function dropped(e) {
  const file = [...(e.dataTransfer.files || [])].find((x) => /^image\//.test(x.type)); if (!file) return ''; if (file.size > 60e6) { toast('That file is over 60 MB.', 'bad'); return ''; }
  const data = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(file); }); const m = await ask('saveDrop', { name: file.name, data }, { reply: 'dropSaved', wait: 60000 }).catch(() => null); if (!m || !m.url) toast("That picture couldn't be saved.", 'bad'); return (m && m.url) || '';
}
async function details(x) {
  const g = x.ref, scan = scanOf(g) || {}, box = el('<div class="det"><p class="sel dim">Asking the store…</p><div class="facts"></div><div class="shots" hidden></div></div>');
  const facts = [['Played', x.seconds ? fmt.hours(x.seconds) : 'not yet'], ['Last time', fmt.ago(x.last)], ['From', x.kind === 'place' ? 'Roblox' : PLATFORM[x.platform] || 'This PC'], scan.size && ['On disk', fmt.size(scan.size)]].filter(Boolean), paint0 = () => { $('.facts', box).innerHTML = facts.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join(''); };
  paint0(); sound.play('open'); sheet(x.name, box, { acts: [{ label: 'Start', main: true, run: () => setTimeout(() => run(x), 60) }, { label: 'Close', quiet: true }] });
  const q = x.kind === 'place' ? { kind: 'roblox', placeId: g.placeId, universeId: g.universeId } : x.platform === 'steam' ? { kind: 'steam', appId: String(g.scanId || '').replace(/\D/g, '') } : { kind: 'name', name: x.name };
  const a = await ask('gameDetails', q, { wait: 25000 }).catch(() => ({})), m = a.details || {}, up = m.upVotes, votes = up + m.downVotes; if (!box.isConnected) return; $('p', box).textContent = m.description || (a.error ? 'The store has nothing more to say about it.' : 'No description.'); $('p', box).classList.remove('dim');
  const add = (k, v) => { if (v !== undefined && v !== null && v !== '') facts.push([k, typeof v === 'number' ? fmt.num(v) : v]); }; add('Playing now', m.playing); add('Visits', m.visits); add('Favourites', m.favorites); add('Liked by', votes ? Math.round((up / votes) * 100) + '%' : ''); add('Made by', m.creator || m.developers); add('Kind', m.genres || m.genre); add('Released', m.released); add('Updated', m.updated ? fmt.ago(Date.parse(m.updated)) : ''); add('Critics', m.metacritic); paint0();
  if ((m.shots || []).length) { const s = $('.shots', box); s.hidden = false; s.innerHTML = m.shots.slice(0, 10).map((u) => `<img src="${esc(u)}" alt="" loading="lazy">`).join(''); }
}

// ---- arranging the Library, by hand or by keys
function shift(d) {
  const l = listOf(text ? 'all' : own().filter), i = l.findIndex((x) => x.key === sel), j = Math.min(l.length - 1, Math.max(0, i + d)); if (i < 0 || i === j) return;
  const k = l.map((x) => x.key); k.splice(j, 0, k.splice(i, 1)[0]); keep(k); sound.play('nav'); tileOf(sel)?.focus({ preventScroll: true });
}
function keep(keys) { const rest = own().order.filter((k) => !keys.includes(k)); own().order = [...keys, ...rest]; own().sort = 'mine'; save(); fill && fill(); }
function drag(grid) {
  let d = null;
  grid.addEventListener('pointerdown', (e) => { const c = e.target.closest('.gs-t'); if (!c || e.button || text || own().sort !== 'mine') return; d = { c, x: e.clientX, y: e.clientY, on: false, id: e.pointerId }; });
  grid.addEventListener('pointermove', (e) => {
    if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.on) { if (Math.hypot(dx, dy) < 9) return; d.on = true; d.c.classList.add('drag'); grid.setPointerCapture(d.id); }
    const r = grid.getBoundingClientRect(); if (e.clientY > r.bottom - 60) grid.scrollTop += 12; else if (e.clientY < r.top + 60) grid.scrollTop -= 12;
    const over = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest && n.closest('.gs-t')).find((n) => n && n !== d.c && grid.contains(n));
    if (over) { const b = over.getBoundingClientRect(); over[e.clientX < b.left + b.width / 2 ? 'before' : 'after'](d.c); d.x = e.clientX; d.y = e.clientY; d.c.style.translate = ''; } else d.c.style.translate = `${dx}px ${dy}px`;
  });
  const up = () => { if (!d) return; if (d.on) { const c = d.c; c.classList.remove('drag'); c.style.translate = ''; c.dataset.dragged = 1; setTimeout(() => c.removeAttribute('data-dragged'), 60); sound.play('confirm'); keep($$('.gs-t', grid).map((n) => n.dataset.key)); } d = null; };
  grid.addEventListener('pointerup', up); grid.addEventListener('pointercancel', up);
  grid.addEventListener('dragover', (e) => { const c = e.target.closest('.gs-t'); $$('.gs-t.drop', grid).forEach((n) => n !== c && n.classList.remove('drop')); if (c) { e.preventDefault(); c.classList.add('drop'); } }); grid.addEventListener('dragleave', (e) => e.target.closest?.('.gs-t')?.classList.remove('drop'));
  grid.addEventListener('drop', async (e) => { e.preventDefault(); const c = e.target.closest('.gs-t'); if (!c) return; c.classList.remove('drop'); const x = items.get(c.dataset.key), u = x && (await dropped(e)); if (!u) return; if (x.kind === 'game') library.setArt(x.ref, 'icon', u); else { x.ref.icon = u; save(); changed('games'); } toast('New logo for ' + x.name, 'good'); });
}
// Typing a letter searches the Library.
function typed(e) {
  if (!f || e.ctrlKey || e.altKey || e.metaKey || e.key.length !== 1 || document.querySelector('#layers > *') || e.target.matches?.('input, textarea, select')) return;
  if (f.view !== 'home' && f.view !== 'library') return;
  if (/[a-z]/i.test(e.key) && !/^[mxqe]$/i.test(e.key)) { if (f.view !== 'library') f.show('library'); const b = $('.g-find input', root); if (b) b.focus(); }
}
