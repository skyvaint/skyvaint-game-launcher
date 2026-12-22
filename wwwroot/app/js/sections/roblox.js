// Roblox: what is being played now, everything about one game (and which of its servers to join), the Creator Store with
// sounds you can hear first, the engine's whole API, and the news. All of it is Roblox's public data (rbx.js).
import { app } from '../main.js';
import { NAMES } from '../menu.js';
import { send } from '../host.js';
import { store, save, has } from '../store.js';
import { frame, foot } from '../frame.js';
import { sound } from '../sound.js';
import { fx, countUp } from '../fx.js';
import * as R from '../rbx.js';
import { start as launch } from '../launch.js';
import { serverList, privateList, went } from '../servers.js';
import { avatar } from './avatar.js';
import { preview, wave, playButton, clock, bands } from '../preview.js';
import { $, $$, el, esc, fmt, icon, menu, question, toast, button, iconButton, choice, debounce, longList, still } from '../ui.js';

const VIEWS = [['charts', 'Charts'], ['game', 'Game'], ['library', 'Library'], ['api', 'API'], ['news', 'News'], ['avatar', 'Avatar'], ['me', 'My account']];
let f = null, root = null, offs = [], seq = 0;
const big = (n) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(+n || 0), full = (n) => (+n || 0).toLocaleString('en');
const copy = (text, what = 'Copied') => { send('copyText', { text }); sound.play('pick'); toast(what); };
const web = (url) => (has('browser') ? app.go('browser', 'web', { url }) : send('openUrl', { url }));
const wrong = (e, again) => { const n = el(`<div class="empty"><b>That did not work</b>${esc(e.message || e)}<br></div>`); n.append(button('Try again', again, { ic: 'reload' })); return n; };
const waiting = (t = 'Asking Roblox') => el(`<p class="rb-wait"><i class="spin"></i>${esc(t)}</p>`);
const pic = (src, cls = '') => `<span class="rb-ic ${cls}">${src ? `<img src="${esc(src)}" alt="" loading="lazy" draggable="false">` : ''}</span>`;
const search = (hint, run, value = '') => { const n = el(`<label class="field rb-find">${icon('search')}<input placeholder="${esc(hint)}" spellcheck="false" autocomplete="off"></label>`), i = $('input', n); i.value = value; i.oninput = debounce(() => run(i.value.trim()), 380); i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); run(i.value.trim(), true); } }; return n; };

const part = {
  get frame() { return f; },
  open(place, { view, ...args } = {}) { root = place; trail = args.u && app.came && NAMES[app.came.place] ? [app.came] : []; spot = null; f = frame(root, { title: 'Roblox', views: VIEWS, home: () => app.home(), onView: paint }); f.show(VIEWS.some((v) => v[0] === view) ? view : R.mine().view || 'charts', args); },
  close() { leave(); f = null; root = null; preview.stop(); },
  goto(view, args) { f.show(view || f.view, args); },
  action(a) {
    if (a === 'search') { const i = $('.rb-find input', root); if (i) { i.focus(); i.select(); return true; } }
    if (a === 'space' && preview.item) { preview.toggle(); return true; } if (a === 'back' && onGame()) { goBack(); return true; } return false;
  },
  hints: () => [['ok', f?.view === 'charts' ? 'Open' : 'Choose'], ['search', 'Search'], preview.item ? ['space', 'Play or pause'] : null, ['back', onGame() ? 'Back' : 'Menu']],
  side: () => [['prev', ''], ['next', 'Views']],
};
export default part;
const leave = () => { offs.forEach((o) => o()); offs = []; seq++; };
// Where you came from, so Back on a game leads there: the charts, all games, another game, or another place.
let trail = [], spot = null; const onGame = () => f?.view === 'game' && !!spot?.u;
const from = () => trail.at(-1), fromName = (x) => (!x ? 'All games' : x.place ? NAMES[x.place] : x.u ? x.name || 'the last game' : x.view === 'game' ? (shown ? 'the results' : 'All games') : VIEWS.find((v) => v[0] === x.view)[1]);
function goBack() { const x = trail.pop() || { view: 'game' }; sound.play('back'); if (x.place) return app.go(x.place, x.view); current = x.u || null; f.show(x.view, { u: x.u, back: x }); }
function step(view, args) { const u = view === 'game' ? args.u || current : null; if (!u) trail = []; else if (spot && !args.back && !(spot.view === view && spot.u === u)) trail = [...trail, spot].slice(-20); spot = args.back || { view, u }; }
function paint(view, body, _f, args = {}) { leave(); step(view, args); R.mine().view = view; save(); root.dataset.view = view; if (view !== 'library') preview.stop(); ({ charts, game, library, api, news, avatar: figure, me: account })[view](body, args); foot(); }

// ================================================================ Charts: a list, and the chosen game filling the rest
let sorts = null, sort = 'top-playing-now', found = null, foundQ = '', chosen = null;
async function charts(body, { back } = {}) {
  const me = seq, box = el('<div class="rb-ch"><div class="rb-l"><div class="rb-tabs"></div><div class="scroll rb-list"></div></div><section class="rb-stage" aria-live="polite"><div class="rb-pic"></div><div class="rb-on"></div></section></div>'), list = $('.rb-list', box), stage = $('.rb-stage', box);
  f.right.append(search('A game, a link or a place id', async (q) => {
    if (q === foundQ) return; foundQ = q; if (!q) { found = null; return show(); } list.replaceChildren(waiting('Searching'));
    try { const u = await R.resolve(q); if (u) return f.show('game', { u }); const l = await R.search(q); if (foundQ !== q || me !== seq) return; found = l; show(); } catch (e) { if (me === seq) list.replaceChildren(wrong(e, () => { foundQ = ''; })); }
  }, foundQ), iconButton('reload', 'Read the charts again', () => { sorts = null; load(true); }));
  body.append(box); let timer = 0;
  const pick = (g, soon) => { if (chosen?.u === g.u && $('.rb-name', stage)) return; chosen = g; $$('.rb-g', list).forEach((n) => n.classList.toggle('on', +n.dataset.u === g.u)); clearTimeout(timer); timer = setTimeout(() => stageOf(stage, g, me), soon ? 0 : 130); };
  const show = async () => {
    const l = found || sorts?.find((s) => s.id === sort)?.games || []; const tabs = $('.rb-tabs', box);
    tabs.replaceChildren(found ? el(`<p class="dim">${found.length ? `${fmt.plural(found.length, 'game')} for \u201c${esc(foundQ)}\u201d` : `Nothing for \u201c${esc(foundQ)}\u201d`}</p>`) : choice(sort, (sorts || []).map((s) => [s.id, s.name]), (v) => { sort = v; chosen = null; show(); }, 'Chart'));
    const top = Math.max(1, ...l.map((g) => g.playing)); list.replaceChildren(...l.map((g, i) => {
      const b = el(`<button class="rb-g" data-u="${g.u}" style="--v:${Math.sqrt(g.playing / top).toFixed(3)};--i:${Math.min(i, 16)}"><span class="num rb-n">${i + 1}</span>${pic('')}<span class="grow"><b class="cut">${esc(g.name)}</b><small>${esc([g.genre, g.like !== null ? Math.round(g.like) + '% like it' : ''].filter(Boolean).join(', '))}</small></span><span class="rb-p num">${big(g.playing)}</span></button>`);
      b.onpointerenter = () => { if (document.body.dataset.input === 'mouse') pick(g); }; b.onfocus = () => pick(g, true); b.onclick = () => { chosen = g; sound.play('confirm'); f.show('game', { u: g.u }); }; return b;
    })); list.scrollTop = 0; if (!l.length) return; pick(l.find((g) => g.u === chosen?.u) || l[0], true); if (back) { back = null; $('.rb-g.on', list)?.scrollIntoView({ block: 'center' }); }
    const at = await R.icons(l.map((g) => g.u)); if (me !== seq) return; for (const n of $$('.rb-g', list)) { const src = at(n.dataset.u); if (src) $('.rb-ic', n).innerHTML = `<img src="${esc(src)}" alt="" loading="lazy">`; } R.wides(l.slice(0, 12).map((g) => g.u));
  };
  const load = async (fresh) => { if (!sorts) list.replaceChildren(waiting('Reading the charts')); try { sorts ||= await R.charts(fresh); if (me !== seq) return; if (!sorts.some((s) => s.id === sort)) sort = sorts[0]?.id; show(); } catch (e) { if (me === seq) list.replaceChildren(wrong(e, () => load(true))); } };
  offs.push(() => clearTimeout(timer)); load();
}
async function stageOf(stage, g, me) {
  if (me !== seq) return; const on = $('.rb-on', stage), back = $('.rb-pic', stage), here = () => me === seq && chosen?.u === g.u;
  on.innerHTML = `<p class="rb-k">${esc(g.genre || 'Roblox')}</p><h2 class="rb-name">${esc(g.name)}</h2><div class="rb-figs"><div><b class="num" data-n></b><span>playing now</span></div><div><b class="num">${g.like !== null ? Math.round(g.like) + '%' : '\u2014'}</b><span>like it</span></div><div><b class="num" data-v>\u2014</b><span>visits</span></div></div><p class="rb-about"></p><div class="rb-acts"></div>`;
  countUp($('[data-n]', on), g.playing, { ms: 700 }); $('.rb-acts', on).append(button('Play', () => start(g), { main: true, ic: 'play' }), button('Servers and more', () => f.show('game', { u: g.u }), { ic: 'next' }), star(g));
  const src = (await R.wides([g.u]))(g.u); if (here() && src) { const n = el(`<div style="background-image:url('${esc(src)}')"></div>`); back.append(n); requestAnimationFrame(() => n.classList.add('in')); setTimeout(() => [...back.children].slice(0, -1).forEach((x) => x.remove()), 700); }
  await new Promise((ok) => setTimeout(ok, 260)); if (!here()) return; try { const d = await R.game(g.u); if (!here()) return; $('[data-v]', on).textContent = big(d.visits); $('.rb-about', on).innerHTML = `<span class="rb-by">by ${esc(d.by)}${d.verified ? icon('check') : ''}, updated ${esc(fmt.ago(d.updated))}</span>${esc(d.about.replace(/\s+/g, ' ').slice(0, 260))}${d.about.length > 260 ? '\u2026' : ''}`; } catch { /* the figures from the chart stay */ }
}
const star = (g) => { const b = iconButton(R.isFollowed(g.u) ? 'starOn' : 'star', 'Follow this game', () => { const yes = !R.isFollowed(g.u); R.follow(g, yes); b.innerHTML = icon(yes ? 'starOn' : 'star'); b.classList.toggle('on', yes); sound.play(yes ? 'star' : 'back'); toast(yes ? `Following ${g.name}. Its numbers are in Roblox, Game.` : `No longer following ${g.name}`); }, R.isFollowed(g.u) ? 'on' : ''); return b; };
// Who plays, with which avatar, and then the game: the same question Games asks (who.js).
async function start(g, server, own) { sound.play('confirm'); if (server) went(g, server); launch(await R.item(g), { server, own, must: true }); }

// ================================================================ Game: one game, all of it
let current = null, tab = 'servers';
async function game(body, { u, back } = {}) {
  if (u) current = u; const me = seq;
  f.right.append(lookup(me));
  if (!current) return followed(body, me, back?.top);
  if (fromName(from()) !== 'All games') f.right.append(button('All games', () => { current = null; f.show('game'); }, { quiet: true, ic: 'widget' })); const box = el('<div class="scroll rb-game"></div>'), ret = button(`Back to ${fromName(from())}`, goBack, { quiet: true, ic: 'back' }); ret.classList.add('rb-back'); body.append(box); box.append(ret, waiting());
  let g; try { g = await R.game(current); } catch (e) { if (me === seq) { box.replaceChildren(ret, wrong(e, () => f.show('game', { u: current, back: spot }))); } return; } if (me !== seq) return;
  const seen = (R.mine().seen ||= []).filter((x) => x.u !== g.u); seen.unshift({ u: g.u, p: g.p, name: g.name }); R.mine().seen = seen.slice(0, 12); save(); spot.name = g.name;
  box.replaceChildren(ret, el(`<header class="rb-top"><div class="rb-pic"><div class="in" style="background-image:url('${esc(g.pics[0] || '')}')"></div></div>${pic(g.icon, 'xl')}<div class="grow"><h2 class="rb-name">${esc(g.name)}</h2><p class="dim">by ${esc(g.by)}${g.verified ? icon('check') : ''}${g.genre ? `, ${esc(g.genre)}` : ''}, up to ${g.max} in a server</p><div class="rb-acts"></div></div></header>`));
  $('.rb-acts', box).append(button('Play', () => start(g), { main: true, ic: 'play' }), button(R.placed(g.p) ? 'In your games' : 'Add to your games', (b) => { R.addPlace(g); b.textContent = 'In your games'; b.disabled = true; }, { ic: 'plus' }), star(g), iconButton('users', 'Play with friends: you host, they join', () => import('./pads.js').then((p) => p.withFriends({ name: g.name, platform: 'roblox' }, () => start(g)))), iconButton('dots', 'More', (b) => menu(b, [
    { icon: 'copy', label: 'Copy the place id', sub: String(g.p), run: () => copy(String(g.p)) }, { icon: 'copy', label: 'Copy the universe id', sub: String(g.u), run: () => copy(String(g.u)) }, { icon: 'link', label: 'Copy its link', run: () => copy(`https://www.roblox.com/games/${g.p}`) }, '-',
    { icon: 'globe', label: 'Open on roblox.com', run: () => web(`https://www.roblox.com/games/${g.p}`) }, { icon: 'reload', label: 'Read the numbers again', run: async () => { await R.game(g.u, true).catch(() => {}); f.show('game'); } }]))); if (R.placed(g.p)) $$('.rb-acts .btn', box)[1].disabled = true;
  const figs = el('<section class="rb-hero"></section>'); for (const [n, k, s, fm] of [[g.playing, 'Playing now', '', full], [g.visits, 'Visits', `since ${new Date(g.made).toLocaleDateString('en', { month: 'long', year: 'numeric' })}`, big], [g.favs, 'Favourites', g.visits ? `${((g.favs / g.visits) * 100).toFixed(2)} for every 100 visits` : '', big], [g.like, 'Like it', `${big(g.up)} up, ${big(g.down)} down`, (v) => v.toFixed(1) + '%']]) { const x = el(`<div><span class="rb-k">${k}</span><b class="num"></b><small>${esc(s)}</small></div>`); if (n === null) $('b', x).textContent = '\u2014'; else countUp($('b', x), n, { format: fm }); figs.append(x); }
  const cols = el(`<div class="rb-cols"><section class="rb-left"><h3 class="rb-h">About</h3><p class="rb-text">${esc(g.about || 'No description.')}</p><p class="faint">Updated ${esc(fmt.ago(g.updated))}</p><div class="rb-shots"></div></section><section class="rb-right"><div class="rb-tabs"></div><div class="rb-tab"></div></section></div>`);
  $('.rb-shots', cols).append(...g.pics.slice(1, 9).map((s) => el(`<img src="${esc(s)}" alt="" loading="lazy">`))); box.append(figs, cols);
  withFriends(g, box, () => me === seq);
  const pane = $('.rb-tab', cols), show = (v) => { tab = v; pane.replaceChildren(waiting()); ({ servers: (p, x, still) => serverList(p, x, { here: still, join: (s) => start(x, s) }), mine: (p, x, still) => privateList(p, x, { here: still, join: (s) => start(x, null, s) }), passes: shopList, badges: badgeList, parts: partList, events: eventList })[v](pane, g, () => me === seq && tab === v && pane.isConnected).catch((e) => { if (me === seq) pane.replaceChildren(wrong(e, () => show(v))); }); };
  $('.rb-tabs', cols).append(choice(tab, [['servers', 'Servers'], ['mine', 'Private servers'], ['passes', 'Shop'], ['badges', 'Badges'], ['parts', 'Places'], ['events', 'Events']], show, 'About this game')); show(tab);
}
// The page before a game is chosen: what the last search found, the games you follow, the ones you looked at, and what is
// popular now. As pictures or as a list, whichever you picked last.
let shown = null; // { q, l }: a search opened as a whole page
const looks = () => (R.mine().look === 'list' ? 'list' : 'grid');
async function followed(body, me, top = 0) {
  const box = el('<div class="scroll rb-all"></div>'), l = R.follows(), seen = (R.mine().seen || []).filter((x) => !R.isFollowed(x.u)), grid = looks() === 'grid', here = () => me === seq; body.append(box); let went0 = !top; const here0 = spot; box.onscroll = () => { if (went0) here0.top = box.scrollTop; };
  f.right.append(choice(looks(), [['grid', 'Grid'], ['list', 'List']], (v) => { R.mine().look = v; save(); f.show('game'); }, 'How games are shown'));
  f.right.append(iconButton('swap', 'Surprise me: any game from the charts', async () => { try { const l = [...new Map((await R.charts()).flatMap((s) => s.games).map((g) => [g.u, g])).values()]; if (here() && l.length) { sound.play('confirm'); f.show('game', { u: l[Math.floor(Math.random() * l.length)].u }); } } catch (e) { toast(e.message, 'bad'); } }));
  const fig = (g) => [g.playing !== undefined && `${big(g.playing)} playing`, g.like !== null && g.like !== undefined && `${Math.round(g.like)}% like it`].filter(Boolean).join(', ');
  const card = (x, i) => {
    const b = grid ? el(`<button class="rb-card" data-u="${x.u}" style="--i:${Math.min(i, 14)}"><span class="rb-shot"></span><b class="cut">${esc(x.name)}</b><small class="cut">${esc(fig(x)) || '\u2014'}</small></button>`)
      : el(`<button class="rb-g" data-u="${x.u}" style="--i:${Math.min(i, 14)}">${pic('')}<span class="grow"><b class="cut">${esc(x.name)}</b><small class="cut">${esc([x.genre, x.like !== null && x.like !== undefined && `${Math.round(x.like)}% like it`].filter(Boolean).join(', ')) || '\u2014'}</small></span><span class="rb-p num">${x.playing !== undefined ? big(x.playing) : ''}</span></button>`);
    b.onclick = () => { sound.play('confirm'); f.show('game', { u: x.u }); }; return b;
  };
  const section = async (name, items, { ask: own, end } = {}) => {
    if (!items.length) return; const head = el(`<h3 class="rb-h">${esc(name)}</h3>`), g = el(`<div class="${grid ? 'rb-grid' : 'rb-two'}"></div>`), cards = items.map(card); if (end) head.append(end); g.append(...cards); box.append(head, g);
    if (own) for (const n of cards) R.game(+n.dataset.u).then((d) => { if (!here()) return; if (grid) $('small', n).textContent = fig(d); else { $('.rb-p', n).textContent = big(d.playing); $('small', n).textContent = `${big(d.visits)} visits, updated ${fmt.ago(d.updated)}`; } }).catch(() => {});
    const at = await (grid ? R.wides : R.icons)(items.map((x) => x.u)).catch(() => () => ''); if (!here()) return;
    for (const n of cards) { const s = at(n.dataset.u); if (s) $(grid ? '.rb-shot' : '.rb-ic', n).innerHTML = `<img src="${esc(s)}" alt="" loading="lazy" draggable="false">`; }
  };
  if (shown) section(`${fmt.plural(shown.l.length, 'game')} for \u201c${shown.q}\u201d`, shown.l, { end: iconButton('x', 'Close these results', () => { shown = null; f.show('game'); }) });
  section('Followed', l, { ask: true }); section('Looked at lately', seen, { ask: true });
  if (!l.length && !seen.length && !shown) box.append(el('<p class="rb-tip">Type a name, paste a link or give a place id at the top right. The star keeps a game here with its numbers.</p>'));
  const wait = waiting('Reading what is popular'); box.append(wait);
  try { const s = await R.charts(); if (!here()) return; wait.remove(); for (const c of s.slice(0, 4)) section(c.name, c.games.slice(0, grid ? 12 : 9)); if (!went0) { went0 = true; box.scrollTop = top; } } catch (e) { if (here()) wait.replaceWith(wrong(e, () => f.show('game'))); }
}

// Looking a game up: what Roblox finds, in a small frame under the search box that scrolls. Arrow keys walk through it.
function lookup(me) {
  let turn = 0, asked = ''; const w = el('<div class="rb-look"></div>'), drop = el('<div class="rb-drop" hidden><div class="scroll rb-dl" role="listbox" aria-label="Games found"></div></div>'), list = $('.rb-dl', drop), shut = () => { drop.hidden = true; }, open = (u) => { shut(); if (me === seq) f.show('game', { u }); };
  const rows = () => $$('button', drop), put = (...n) => { drop.hidden = false; $('.rb-dend', drop)?.remove(); list.replaceChildren(...n); list.scrollTop = 0; };
  const run = async (q, now) => {
    if (q.length < 2) { asked = ''; turn++; return shut(); }
    if (q === asked) { if (drop.hidden && list.childElementCount) drop.hidden = false; else if (now) rows()[0]?.click(); return; }
    asked = q; const mine = ++turn, here = () => me === seq && mine === turn; put(waiting('Searching'));
    try {
      const id = await R.resolve(q); if (!here()) return; if (id) return open(id);
      const l = [...new Map((await R.search(q)).map((g) => [g.u, g])).values()]; if (!here()) return; if (!l.length) return put(el(`<p class="rb-none"><b>Nothing for \u201c${esc(q)}\u201d</b>Try fewer words, or paste the game\u2019s link.</p>`));
      put(...l.map((g, i) => { const b = el(`<button class="rb-g" role="option" data-u="${g.u}" style="--i:${Math.min(i, 10)}">${pic('')}<span class="grow"><b class="cut">${esc(g.name)}</b><small class="cut">${esc([g.genre, g.like !== null ? `${Math.round(g.like)}% like it` : ''].filter(Boolean).join(', '))}</small></span><span class="rb-p num">${big(g.playing)}</span></button>`); b.onclick = () => { sound.play('confirm'); open(g.u); }; return b; }));
      const all = button(`Show all ${l.length} on the page`, () => { shown = { q, l }; current = null; shut(); f.show('game'); }, { quiet: true, ic: 'widget' }); all.classList.add('rb-dend'); drop.append(all);
      const at = await R.icons(l.map((g) => g.u)); if (!here()) return; for (const n of $$('.rb-g', list)) { const s = at(n.dataset.u); if (s) $('.rb-ic', n).innerHTML = `<img src="${esc(s)}" alt="">`; }
    } catch (e) { if (here()) { put(wrong(e, () => { asked = ''; run(q); })); } }
  };
  const field = search('Another game, a link or a place id', run), i = $('input', field); w.append(field, drop);
  i.addEventListener('focus', () => { if (asked && i.value.trim() === asked && list.childElementCount) drop.hidden = false; });
  w.addEventListener('keydown', (e) => {
    if (drop.hidden) return; const l = [i, ...rows()], k = l.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const n = l[Math.max(0, Math.min(l.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)))]; e.preventDefault(); e.stopPropagation(); if (n !== document.activeElement) { sound.play('nav'); n.focus(); n.scrollIntoView({ block: 'nearest' }); } }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); i.focus(); shut(); }
  });
  const away = (e) => { if (!w.contains(e.target)) shut(); }; addEventListener('pointerdown', away, true); offs.push(() => removeEventListener('pointerdown', away, true)); return w;
}

// Friends who are in this game now, under its name, with a way in.
async function withFriends(g, box, here) {
  try {
    const F = await import('./friends.js'), l = await F.friendsIn(g.u); if (!here() || !l.length) return; const n = el(`<p class="rb-fr"><b>${esc(l.slice(0, 3).map((x) => x.say).join(', '))}</b>${l.length > 3 ? ` and ${l.length - 3} more` : ''} ${l.length === 1 ? 'is' : 'are'} in it now</p>`);
    n.append(button('Join', (b) => (l.length === 1 ? F.joinRoblox(l[0]) : menu(b, l.map((x) => ({ icon: 'user', label: x.say, run: () => F.joinRoblox(x) })))), { quiet: true, ic: 'play' })); $('.rb-top .grow', box)?.append(n);
  } catch { /* no friends to show */ }
}
let shopOf = 'all', shopBy = 'high', bBy = 'rare';
const rowOf = (img, name, sub, end, i, cls = '') => el(`<div class="rb-r ${cls}" style="--i:${Math.min(i, 14)}">${img}<span class="grow"><b class="cut">${esc(name)}</b><small class="cut">${esc(String(sub || '').replace(/\s+/g, ' ') || ' ')}</small></span>${end}</div>`);
// Everything it sells: passes (kept for good) and products (bought again and again).
async function shopList(pane, g, here) {
  const [p, d] = await Promise.all([R.passes(g.u), R.products(g.u).catch(() => null)]); if (!here()) return; const all = [...p.map((x) => ({ ...x, k: 'pass' })), ...(d || []).map((x) => ({ ...x, k: 'product' }))];
  if (!all.length) return pane.replaceChildren(el('<p class="empty"><b>Nothing for sale</b>This game sells no passes or products, or keeps them to itself.</p>'));
  const [a1, a2] = await Promise.all([R.passPics(p.slice(0, 200).map((x) => x.id)), R.assetPics((d || []).slice(0, 200).map((x) => x.img))]); if (!here()) return; const bar = el('<div class="sv-bar"></div>'), box = el('<div></div>');
  const show = () => {
    const l = all.filter((x) => (shopOf === 'all' ? true : shopOf === 'sale' ? x.price : x.k === shopOf)).sort((a, b) => (shopBy === 'high' ? (b.price || 0) - (a.price || 0) : shopBy === 'low' ? (a.price || 1e9) - (b.price || 1e9) : b.made - a.made)), sale = p.filter((x) => x.price), sum = sale.reduce((n, x) => n + x.price, 0);
    box.replaceChildren(el(`<p class="rb-sum">${sale.length ? `<b class="num">${full(sum)} R$</b> for all ${sale.length} passes on sale. The middle price is <b class="num">${full([...sale].sort((a, b) => a.price - b.price)[sale.length >> 1].price)} R$</b>.` : 'No pass is on sale.'}${d === null ? ' Its products could not be read.' : ''}</p>`), ...l.map((x, i) => rowOf(pic(x.k === 'pass' ? a1(x.id) : a2(x.img)), x.name, [x.k === 'pass' ? 'Pass' : 'Product', x.about].filter(Boolean).join('. '), `<span class="num ${x.price ? '' : 'faint'}">${x.price ? full(x.price) + ' R$' : 'Off sale'}</span>`, i)));
  };
  bar.append(choice(shopOf, [['all', `All ${all.length}`], ['pass', 'Passes'], ['product', 'Products'], ['sale', 'On sale']], (v) => { shopOf = v; show(); }, 'What'), choice(shopBy, [['high', 'Dearest'], ['low', 'Cheapest'], ['new', 'Newest']], (v) => { shopBy = v; show(); }, 'Order')); pane.replaceChildren(bar, box); show();
}
// The badges, and which of them the chosen account has with the day it got them.
async function badgeList(pane, g, here) {
  const items = []; let c = ''; for (let i = 0; i < 4; i++) { const d = await R.badges(g.u, c); items.push(...d.items); c = d.next; if (!c) break; } if (!here()) return; if (!items.length) return pane.replaceChildren(el('<p class="empty"><b>No badges</b>This game has none.</p>'));
  const at = await R.badgePics(items.map((b) => b.id)); if (!here()) return; const bar = el('<div class="sv-bar"></div>'), say = el('<p class="rb-sum"></p>'), box = el('<div></div>'); let won = null; const who = R.asWho();
  const show = () => {
    const l = items.filter((b) => (bBy === 'have' ? won?.[b.id] : bBy === 'miss' ? won && !won[b.id] && b.on : true)).sort((a, b) => (bBy === 'have' ? Date.parse(won[b.id]) - Date.parse(won[a.id]) : bBy === 'many' ? b.won - a.won : a.won - b.won));
    box.replaceChildren(...l.map((b, i) => rowOf(pic(at(b.id), 'round'), b.name, b.about, `<span class="rb-hh">${won?.[b.id] ? `<b class="ok">${icon('check')}Yours</b><small>${esc(new Date(won[b.id]).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }))}</small>` : `<b class="num">${big(b.won)}</b><small>${b.day ? `${big(b.day)} yesterday` : 'won'}</small>`}</span>`, i, b.on ? '' : 'off'))); if (!l.length) box.append(el(`<p class="empty"><b>${bBy === 'have' ? 'None yet' : 'None missing'}</b></p>`));
  };
  const tabs = () => bar.replaceChildren(choice(bBy, [['rare', 'Rarest'], ['many', 'Most won'], ...(won ? [['have', 'Yours'], ['miss', 'Missing']] : [])], (v) => { bBy = v; show(); }, 'Order')); if (['have', 'miss'].includes(bBy)) bBy = 'rare'; tabs(); show(); pane.replaceChildren(bar, say, box);
  if (!who) { say.textContent = 'Save a Roblox account and the badges you have are marked.'; return; } say.innerHTML = '<i class="spin"></i> Looking at which ones you have';
  try { won = (await R.own('badges', { badges: items.map((b) => b.id) })).won || {}; if (!here()) return; const n = items.filter((b) => won[b.id]).length; say.innerHTML = `${esc(who.alias || who.displayName || who.username)} has <b class="num">${n}</b> of ${items.length}.`; tabs(); show(); } catch (e) { if (here()) say.textContent = `Which ones you have could not be read: ${e.message}`; }
}
async function partList(pane, g, here) {
  const l = await R.parts(g.u); if (!here()) return; const at = await R.placePics(l.map((x) => x.id)).catch(() => () => ''); if (!here()) return; pane.replaceChildren(el(`<p class="rb-sum">${l.length === 1 ? 'This game is one place.' : `This game is made of <b class="num">${l.length}</b> places. Some let you in only from inside the game.`}</p>`), ...l.map((x, i) => {
    const n = rowOf(pic(at(x.id)), x.name, x.id === g.p ? 'Where everyone starts' : String(x.id), '', i); n.append(button('Play', () => start({ ...g, p: x.id, name: x.name || g.name }), { quiet: true, ic: 'play' }), iconButton('copy', 'Copy the place id', () => copy(String(x.id)))); return n; }));
}
async function eventList(pane, g, here) {
  const l = await R.events(g.u); if (!here()) return; if (!l.length) return pane.replaceChildren(el('<p class="empty"><b>No events</b>The makers have not announced any on Roblox.</p>')); const at = await R.assetPics(l.map((x) => x.pic)), now = Date.now(); if (!here()) return; const day = (t) => new Date(t).toLocaleString('en', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  pane.replaceChildren(...l.map((x, i) => rowOf(pic(at(x.pic)), x.name, x.sub || x.about, `<span class="rb-hh"><b class="${x.from <= now && now < x.to ? 'ok' : x.from > now ? 'ice' : 'faint'}">${x.from <= now && now < x.to ? 'On now' : x.from > now ? 'Coming' : 'Over'}</b><small>${esc(day(x.from))}</small></span>`, i, x.to < now ? 'off' : '')));
}

// ================================================================ My account: what Roblox knows about one of yours
let span = 'month'; const SPANS = [['day', 'Today'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']];
const SAYS = { salesTotal: 'Sales of passes, products and items', premiumPayoutsTotal: 'Premium payouts', groupPremiumPayoutsTotal: 'Premium payouts from communities', groupPayoutsTotal: 'Paid out by communities', affiliateSalesTotal: 'Affiliate sales', individualToGroupTotal: 'Given to communities', currencyPurchasesTotal: 'Robux bought', premiumStipendsTotal: 'Robux with Premium', tradeSystemEarningsTotal: 'Earned in trades', tradeSystemCostsTotal: 'Paid in trades', purchasesTotal: 'Spent', adSpendTotal: 'Spent on ads', developerExchangeTotal: 'Cashed out', adsRevsharePayoutsTotal: 'Paid for ads in your games', engagementPayoutsTotal: 'Engagement payouts', pendingRobuxTotal: 'Pending' };
const figure = (body) => { const me = seq; avatar(body, { f, here: () => me === seq, web, waiting, wrong }); };
async function account(body) {
  const me = seq, here = () => me === seq, box = el('<div class="scroll rb-me"></div>'), who = R.asWho(); body.append(box);
  if (!who) { const n = el('<div class="empty"><b>No Roblox account saved</b>Save one and its Robux, limiteds, communities and what you spent in each game are shown here.<br></div>'); n.append(button('Open Accounts', () => app.go('settings', 'accounts'), { ic: 'user' })); return box.append(n); }
  const nameOf = (a) => a.alias || a.displayName || a.username || 'An account', l = store.cfg.roblox.accounts || []; f.right.append(button(nameOf(who), (b) => menu(b, l.map((a) => ({ label: nameOf(a), sub: a.username ? '@' + a.username : '', on: a.id === who.id, run: () => { R.mine().as = a.id; save(); f.show('me'); } }))), { quiet: true, ic: 'user' }), iconButton('reload', 'Read it again', () => f.show('me')));
  box.append(waiting('Asking Roblox about this account')); let d; try { d = (await R.own('me')).me; } catch (e) { if (here()) box.replaceChildren(wrong(e, () => f.show('me'))); return; } if (!here()) return;
  const lim = d.limiteds, figs = el('<section class="rb-hero"></section>'); for (const [n, k, s] of [[d.robux, 'Robux', 'to spend now'], [lim ? lim.rap : null, 'Limiteds', lim ? `${lim.n}${lim.more ? '+' : ''} items, by their recent average price` : 'this inventory could not be read'], [d.groups.filter((g) => g.own).reduce((a, g) => a + (g.funds || 0), 0), 'In your communities', `${fmt.plural(d.groups.filter((g) => g.own).length, 'community', 'communities')} you own`], [d.totals.year ? d.totals.year.pendingRobuxTotal ?? null : null, 'Pending', 'not paid out yet']]) { const x = el(`<div><span class="rb-k">${k}</span><b class="num"></b><small>${esc(s)}</small></div>`); if (n === null || n === undefined) $('b', x).textContent = '\u2014'; else countUp($('b', x), n, { format: full }); figs.append(x); }
  const cols = el('<div class="rb-cols"><section><h3 class="rb-h">In and out</h3><div data-t></div><h3 class="rb-h">Spent in each game</h3><div data-s></div></section><section><h3 class="rb-h">Your limiteds</h3><div data-l></div><h3 class="rb-h">Communities</h3><div data-g></div></section></div>'); box.replaceChildren(figs, cols);
  const totals = () => {
    const t = d.totals[span], at = $('[data-t]', cols), tabs = choice(span, SPANS, (v) => { span = v; totals(); }, 'How far back'); if (!t) return at.replaceChildren(tabs, el('<p class="empty"><b>Roblox gave no figures</b>It may ask for a pause. Read it again in a moment.</p>'));
    const rows = Object.entries(SAYS).filter(([k]) => t[k] && k !== 'pendingRobuxTotal').map(([k, n]) => [n, t[k]]).sort((a, b) => b[1] - a[1]), made = (t.salesTotal || 0) + (t.premiumPayoutsTotal || 0) + (t.groupPayoutsTotal || 0) + (t.engagementPayoutsTotal || 0);
    at.replaceChildren(tabs, ...(rows.length ? rows.map(([n, v]) => el(`<div class="rb-line"><span>${esc(n)}</span><b class="num ${v > 0 ? 'ok' : ''}">${v > 0 ? '+' : '\u2212'}${full(Math.abs(v))} R$</b></div>`)) : [el('<p class="rb-sum">Nothing came in or went out.</p>')]), ...(made > 0 ? [el(`<p class="note">What you earned here is about $${(made * 0.0038).toFixed(2)} at the standard cash-out rate of $0.0038 for each Robux. Roblox decides what may be cashed out.</p>`)] : []));
  }; totals();
  // Purchases are read a thousand at a time, only when you ask.
  const at = $('[data-s]', cols), sum = { n: 0, robux: 0, by: new Map(), first: '', next: '' }; let reading = false;
  const spent = async () => { if (reading) return; reading = true; const w = waiting('Adding up your purchases'); $('.btn', at)?.replaceWith(w); try { const m = await R.own('spent', { cursor: sum.next }); if (!here()) return; sum.n += m.n; sum.robux += m.robux; sum.first = m.first || sum.first; sum.next = m.next || ''; for (const g of m.games) { const o = sum.by.get(g.u) || { ...g, robux: 0, n: 0 }; o.robux += g.robux; o.n += g.n; o.name ||= g.name; sum.by.set(g.u, o); } list(m.slow); } catch (e) { if (here()) { w.replaceWith(wrong(e, () => { at.replaceChildren(button('Add it up', spent, { ic: 'play' })); spent(); })); } } finally { reading = false; } };
  const list = async (slow) => {
    const l = [...sum.by.values()].sort((a, b) => b.robux - a.robux), ic = await R.icons(l.map((g) => g.u)).catch(() => () => ''); if (!here()) return;
    at.replaceChildren(el(`<p class="rb-sum"><b class="num">${full(sum.robux)} R$</b> in ${fmt.plural(sum.n, 'purchase')}${sum.first ? ` since ${esc(new Date(sum.first).toLocaleDateString('en', { month: 'long', year: 'numeric' }))}` : ''}.${slow ? ' Roblox asked for a pause, so this is not all of it yet.' : ''}</p>`), ...l.slice(0, 40).map((g, i) => { const n = rowOf(pic(g.u ? ic(g.u) : ''), g.u ? g.name || 'A game' : 'Avatar items and everything else', fmt.plural(g.n, 'purchase'), `<b class="num">${full(g.robux)} R$</b>`, i); if (g.u) { n.classList.add('pick'); n.tabIndex = 0; n.setAttribute('role', 'button'); n.onclick = () => f.show('game', { u: g.u }); n.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); n.onclick(); } }; } return n; }));
    if (sum.next) at.append(button('Go further back', spent, { ic: 'down' }));
  }; at.append(el('<p class="rb-sum">Reads your purchases from Roblox and adds them up by game.</p>'), button('Add it up', spent, { ic: 'play' }));
  const la = $('[data-l]', cols); if (!lim) la.append(el('<p class="rb-sum">Roblox did not let this account\u2019s inventory be read.</p>')); else if (!lim.top.length) la.append(el('<p class="rb-sum">No limiteds.</p>')); else { const p = await R.assetPics(lim.top.map((x) => x.id)).catch(() => () => ''); if (!here()) return; la.append(...lim.top.map((x, i) => { const n = rowOf(pic(p(x.id)), x.name, x.serial ? `Number ${full(x.serial)}` : 'Limited', `<b class="num">${full(x.rap)} R$</b>`, i, 'pick'); n.onclick = () => web(`https://www.roblox.com/catalog/${x.id}`); return n; })); }
  $('[data-g]', cols).append(...(d.groups.length ? [...d.groups].sort((a, b) => b.own - a.own || b.members - a.members).slice(0, 30).map((g, i) => { const n = rowOf('', g.name, `${g.role}, ${big(g.members)} members`, g.own ? `<b class="num">${g.funds === null ? '\u2014' : full(g.funds) + ' R$'}</b>` : '', i, 'pick'); n.onclick = () => web(`https://www.roblox.com/communities/${g.id}`); return n; }) : [el('<p class="rb-sum">In none.</p>')]));
}

// ================================================================ Library: the Creator Store, heard and seen before you use it
let kind = 'sound', q = '', long = 'any', openOnly = true, results = [], after = '', total = 0, sel = null, mode = 'store';
const kit = () => (R.mine().kit ||= []), inKit = (id) => kit().some((x) => x.id === id), hears = (k) => k === 'sound' || k === 'music';
const heard = new Map(), playable = (x) => { let p = heard.get(x.id); if (!p) heard.set(x.id, (p = { key: 'rbx' + x.id, name: x.name, sub: x.artist || x.by, secs: x.secs, load: () => R.soundUrl(x.id) })); return p; };
const luauName = (s) => { const n = s.replace(/\(.*?\)/g, '').replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c || '').toUpperCase()).replace(/^[0-9]+/, ''); return (n[0] || 'A').toUpperCase() + n.slice(1, 40) || 'Asset'; };
async function library(body, args) {
  if (args.kind) { kind = args.kind; q = args.q || ''; results = []; } const me = seq, box = el('<div class="rb-lib"><div class="rb-l"><div class="rb-tabs"></div><div class="rb-bar"></div><div class="scroll rb-res"></div></div><section class="scroll rb-bench"></section></div>'), list = $('.rb-res', box), bench = $('.rb-bench', box); body.append(box);
  f.right.append(search('Search the Creator Store', (v, now) => { if (v === q && !now) return; q = v; load(true); }, q), choice(mode, [['store', 'Store'], ['kit', `My kit ${kit().length || ''}`.trim()]], (v) => { mode = v; f.show('library'); }, 'Where'));
  const go = () => { $('.rb-tabs', box).replaceChildren(choice(kind, Object.entries(R.KINDS).map(([k, [, n]]) => [k, n]), (v) => { kind = v; sel = null; preview.stop(); go(); load(true); }, 'Kind')); const bar = $('.rb-bar', box); bar.replaceChildren(); if (mode === 'kit') return; if (hears(kind)) bar.append(choice(openOnly ? 'open' : 'all', [['open', kind === 'sound' ? 'Pro Sound Effects' : 'APM Music', 'Plays for everyone, no Roblox sign-in needed'], ['all', 'Everyone\u2019s', 'Some need one of your saved Roblox accounts']], (v) => { openOnly = v === 'open'; load(true); }, 'Whose'), choice(long, kind === 'sound' ? [['any', 'Any length'], ['short', 'Under 2 s'], ['mid', '2 to 10 s'], ['long', 'Longer']] : [['any', 'Any length'], ['short', 'Under 1 min'], ['long', 'Over 2 min']], (v) => { long = v; load(true); }, 'Length')); };
  const row = (x, i) => {
    const n = el(`<div class="rb-r pick ${sel?.id === x.id ? 'on' : ''}" tabindex="0" role="button" style="--i:${Math.min(i % 30, 14)}"><span class="rb-lead"></span><span class="grow"><b class="cut">${esc(x.name)}</b><small class="cut">${esc([x.artist || x.by, x.genre].filter(Boolean).join(', '))}</small></span><span class="num dim">${x.secs ? clock(x.secs) : hears(x.k || kind) ? 'under 1 s' : ''}</span></div>`);
    if (hears(x.k || kind)) $('.rb-lead', n).append(playButton(playable(x))); else $('.rb-lead', n).innerHTML = pic(x.pic || ''); n.append(heart(x)); n.onclick = () => choose(x); n.onfocus = () => { if (document.body.dataset.input !== 'mouse') choose(x, true); }; n.onkeydown = (e) => { if (e.key === 'Enter' && e.target === n) { e.preventDefault(); e.stopPropagation(); choose(x); if (hears(x.k || kind)) preview.toggle(playable(x)); } }; n.dataset.id = x.id; return n;
  };
  const heart = (x) => { const b = iconButton(inKit(x.id) ? 'starOn' : 'star', 'Keep it in your kit', (_, e) => { e.stopPropagation(); const l = kit(), i = l.findIndex((y) => y.id === x.id); if (i < 0) l.unshift({ id: x.id, name: x.name, k: x.k || kind, artist: x.artist, by: x.by, secs: x.secs, genre: x.genre, key: luauName(x.name) }); else l.splice(i, 1); save(); b.innerHTML = icon(i < 0 ? 'starOn' : 'star'); b.classList.toggle('on', i < 0); sound.play(i < 0 ? 'star' : 'back'); }, inKit(x.id) ? 'on' : ''); return b; };
  const choose = (x) => { sel = x; $$('.rb-r', list).forEach((n) => n.classList.toggle('on', +n.dataset.id === x.id)); workbench(bench, x, x.k || kind, me); };
  const show = (add) => { if (!add) list.replaceChildren(); const from = $$('.rb-r', list).length; $('.rb-more', list)?.remove(); list.append(...results.slice(from).map((x, i) => row(x, i))); if (!results.length) list.append(el(mode === 'kit' ? '<div class="empty"><b>Your kit is empty</b>The star keeps a sound, a picture or a model here. Then copy all of it into your game as one Luau table.</div>' : '<p class="empty"><b>Nothing found</b>Try fewer words, or look in everyone\u2019s.</p>')); else if (after && mode === 'store') { const m = button('More', () => load(false), { quiet: true }); m.classList.add('rb-more'); list.append(m); } if (!sel || !results.some((x) => x.id === sel.id)) { if (results[0]) choose(results[0]); else bench.replaceChildren(); } else workbench(bench, sel, sel.k || kind, me); };
  const load = async (fresh) => {
    if (mode === 'kit') { results = [...kit()]; const p = results.filter((x) => !hears(x.k)); show(); const at = await R.assetPics(p.map((x) => x.id)); if (me !== seq) return; for (const x of p) x.pic = at(x.id); show(); return; }
    const key = [kind, q, long, openOnly].join(); load.key = key; if (fresh) { results = []; after = ''; list.replaceChildren(waiting(q ? 'Searching' : 'Looking at what is there')); }
    try { const span = hears(kind) ? { any: {}, short: { max: kind === 'sound' ? 2 : 60 }, mid: { min: 2, max: 10 }, long: { min: kind === 'sound' ? 10 : 120 } }[long] || {} : {}, d = await R.storeSearch(kind, q || (hears(kind) ? '' : 'space'), { cursor: after, open: openOnly, ...span }); if (me !== seq || load.key !== key) return; after = d.next; total = d.total; const at = hears(kind) ? null : await R.assetPics(d.items.map((x) => x.id)); if (me !== seq || load.key !== key) return; for (const x of d.items) { x.k = kind; if (at) x.pic = at(x.id); } results.push(...d.items.filter((x) => !results.some((y) => y.id === x.id))); show(!fresh); } catch (e) { if (me === seq) list.replaceChildren(wrong(e, () => load(true))); }
  };
  if (mode === 'kit' && kit().length) $('.rb-tabs', box).append(button('Copy all as Luau', () => copy(kitLuau(), 'Your kit is on the clipboard, as a table'), { ic: 'copy' })); else go();
  if (mode === 'store' && results.length && !args.kind) show(); else load(true); offs.push(preview.on(() => { if (preview.error && preview.need && !told) { told = true; toast(`${preview.error} Save one in Settings, Accounts.`, 'bad'); } }));
}
let told = false;
const kitLuau = () => { const by = {}, names = { sound: 'Sounds', music: 'Music', picture: 'Images', model: 'Models', mesh: 'Meshes', plugin: 'Plugins' }; for (const x of kit()) { const g = (by[names[x.k] || 'Other'] ||= {}); let n = x.key || luauName(x.name), i = 2; while (n in g) n = `${x.key}${i++}`; g[n] = x.id; } return `--!strict\nreturn {\n${Object.entries(by).map(([k, v]) => `\t${k} = {\n${Object.entries(v).map(([n, id]) => `\t\t${n} = "rbxassetid://${id}",`).join('\n')}\n\t},`).join('\n')}\n}\n`; };
function workbench(bench, x, k, me) {
  const h = hears(k), it = h ? playable(x) : null, id = `rbxassetid://${x.id}`; if (bench.dataset.id === String(x.id) && bench.childElementCount) return; bench.dataset.id = x.id;
  bench.replaceChildren(el(`<div class="rb-w"><p class="rb-k">${esc(R.KINDS[k]?.[1] || '')}${x.genre ? `, ${esc(x.genre)}` : ''}</p><h2 class="rb-name">${esc(x.name)}</h2><p class="dim">by ${esc(x.artist || x.by || 'unknown')}${x.sure ? icon('check') : ''}</p></div>`));
  if (h) {
    const w = wave(it, { big: true }), spec = el('<canvas class="rb-spec" aria-hidden="true"></canvas>'), time = el('<p class="rb-time num"><b>0.0 s</b><span></span></p>'), ctl = el('<div class="rb-ctl"></div>'), loop = iconButton('reload', 'Again and again', () => { preview.loop = !preview.loop; loop.classList.toggle('on', preview.loop); }), rate = choice('1', [['0.5', '\u00bd'], ['1', '1\u00d7'], ['1.5', '1\u00bd'], ['2', '2\u00d7']], (v) => { preview.rate = +v; }, 'Speed');
    ctl.append(playButton(it, { size: 'xl' }), time, loop, rate); loop.classList.toggle('on', preview.loop); rate.set(String(preview.rate)); bench.append(el('<div class="rb-scope"></div>'), ctl); $('.rb-scope', bench).append(spec, w); spectrum(spec, it, me);
    const tick = () => { if (!time.isConnected) return stop(); const on = preview.item?.key === it.key, d = on ? preview.length : x.secs; $('b', time).textContent = clock(on ? preview.at : 0); $('span', time).textContent = on && preview.error ? preview.error : d ? ` of ${clock(d)}` : ''; $('span', time).classList.toggle('bad', on && !!preview.error); }, stop = preview.on(tick); offs.push(stop); tick();
  } else bench.append(el(`<div class="rb-show">${x.pic ? `<img src="${esc(x.pic)}" alt="">` : icon(k === 'plugin' ? 'plug' : 'image')}</div>`));
  const acts = el('<div class="rb-acts"></div>'), code = h ? `local sound = Instance.new("Sound")\nsound.Name = "${luauName(x.name)}"\nsound.SoundId = "${id}"\nsound.Parent = game:GetService("SoundService")\nsound:Play()\n` : k === 'picture' ? `imageLabel.Image = "${id}"\n` : k === 'mesh' ? `mesh.MeshId = "${id}"\n` : '';
  acts.append(button('Copy the id', () => copy(id, `${id} copied`), { main: true, ic: 'copy' })); if (code) acts.append(button('Copy as Luau', () => copy(code, 'Luau copied'), { ic: 'code' })); acts.append(button('Creator Store', () => web(`https://create.roblox.com/store/asset/${x.id}`), { quiet: true, ic: 'out' })); bench.append(acts);
  if (code) bench.append(el(`<pre class="rb-code mono sel">${esc(code.trim())}</pre>`)); if (x.about && x.about.trim().length > 2) bench.append(el(`<p class="rb-text">${esc(x.about)}</p>`));
  if (x.tags?.length) bench.append(el(`<p class="rb-tags">${x.tags.map((t) => `<span>${esc(t.replace(/_/g, ' '))}</span>`).join('')}</p>`)); if (x.scripts) bench.append(el('<p class="note warn">This one has scripts inside. Read them before you publish anything with it.</p>'));
  if (inKit(x.id)) { const e = kit().find((y) => y.id === x.id); bench.append(button(`In your table as ${e.key}`, async (b) => { const v = await question({ title: 'Its name in the table', fields: [{ key: 'key', label: 'Name', value: e.key, need: true }] }); if (v && /^[A-Za-z_]\w*$/.test(v.key)) { e.key = v.key; save(); b.lastChild.textContent = `In your table as ${v.key}`; } else if (v) toast('Letters, numbers and _ only, not starting with a number.', 'bad'); }, { quiet: true, ic: 'edit' })); }
}
// Behind the waveform: each part of the sound as a line of light standing in a ring.
function spectrum(cv, it, me) {
  const g = cv.getContext('2d'); let t = 0; const draw = () => {
    if (me !== seq || !cv.isConnected) return; requestAnimationFrame(draw); const on = preview.item?.key === it.key && preview.playing; if (!on && t <= 0) return; t = on ? 1 : Math.max(0, t - 0.03);
    const r = cv.getBoundingClientRect(), d = Math.min(1.5, devicePixelRatio || 1); if (cv.width !== Math.round(r.width * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); } g.clearRect(0, 0, cv.width, cv.height); const W = cv.width, H = cv.height, cx = W / 2, cy = H / 2, R0 = H * 0.2, s = getComputedStyle(cv), n = bands.length; g.lineCap = 'round'; g.lineWidth = Math.max(1.5, H / 130);
    for (let k = 0; k < n * 2; k++) { const v = bands[k < n ? k : 2 * n - 1 - k], a = (k / (n * 2)) * Math.PI * 2 - Math.PI / 2, q0 = R0 * (1 + v * 0.25), q1 = q0 + v * H * 0.34 + 1; g.strokeStyle = k % 3 ? s.getPropertyValue('--ice') : s.getPropertyValue('--violet'); g.globalAlpha = (0.12 + v * 0.75) * t; g.beginPath(); g.moveTo(cx + Math.cos(a) * q0, cy + Math.sin(a) * q0); g.lineTo(cx + Math.cos(a) * q1, cy + Math.sin(a) * q1); g.stroke(); } g.globalAlpha = 1;
  }; if (!still()) requestAnimationFrame(draw);
}

// ================================================================ API: every class, member and enum of the engine
let index = null, dump = null, want = '', at = 0, openAt = 'TweenService', inherited = false;
const heirs = new Map(); // how many classes build on each one: the parent of many comes first
const KIND = { P: 'Property', F: 'Function', E: 'Event', C: 'Callback', K: 'Class', N: 'Enum', I: 'Enum value' };
function build(d) { const l = [], up = new Map(d.classes.map((c) => [c.n, c.s])); for (const c of d.classes) for (let s = c.s; s; s = up.get(s)) heirs.set(s, (heirs.get(s) || 0) + 1); for (const c of d.classes) { l.push({ k: 'K', n: c.n, c: c.n, low: c.n.toLowerCase(), old: c.t.includes('Deprecated') }); for (const m of c.m) l.push({ k: m[0], n: m[1], c: c.n, low: m[1].toLowerCase(), old: m[3].includes('Deprecated'), hid: !!m[4] && !m[4].startsWith('write') }); } for (const e of d.enums) { l.push({ k: 'N', n: e.n, c: 'Enum', low: e.n.toLowerCase() }); for (const i of e.i) l.push({ k: 'I', n: i[0], c: e.n, low: i[0].toLowerCase() }); } return l; }
function hits(text) {
  const t = text.toLowerCase().replace(/^game:getservice\(["']?/, '').replace(/^enum\./, ''); if (!t) return []; const [a, b] = /[.:]/.test(t) ? [t.split(/[.:]/)[0], t.split(/[.:]/).at(-1)] : ['', t], out = [];
  for (const x of index) { if (a && !x.c.toLowerCase().startsWith(a)) continue; let s = b === '' ? 30 : x.low === b ? 100 : x.low.startsWith(b) ? 72 - Math.min(20, x.low.length - b.length) : x.low.includes(b) ? 38 - Math.min(18, x.low.length - b.length) : 0; if (!s) continue; s += x.k === 'K' ? 14 : x.k === 'N' ? 8 : x.k === 'I' ? -8 : 0; if (x.old) s -= 26; if (x.hid) s -= 34; out.push([s, x]); }
  return out.sort((p, r) => r[0] - p[0] || (heirs.get(r[1].c) || 0) - (heirs.get(p[1].c) || 0) || p[1].n.localeCompare(r[1].n)).slice(0, 400).map((x) => x[1]);
}
async function api(body, args) {
  const me = seq, box = el('<div class="rb-api"><div class="rb-l"><div class="scroll rb-hits"></div></div><section class="scroll rb-doc"></section></div>'), list = $('.rb-hits', box), doc = $('.rb-doc', box); body.append(box); if (args.q !== undefined) want = args.q; doc.append(waiting('Reading the API list. The first time takes a moment'));
  try { dump ||= await R.api(); index ||= build(dump); } catch (e) { if (me === seq) doc.replaceChildren(wrong(e, () => f.show('api'))); return; } if (me !== seq) return;
  let l = [], ll = null; const open = (c, m) => { openAt = c; page(doc, c, m, (n, k) => open(n, k)); };
  const find = (v) => { want = v; at = 0; l = v ? hits(v) : (dump.news?.length ? [] : ['TweenService', 'DataStoreService', 'Players', 'Humanoid', 'BasePart', 'UserInputService', 'RunService', 'MarketplaceService', 'ParticleEmitter', 'Sound', 'GuiObject', 'ReplicatedStorage', 'CollectionService', 'PathfindingService', 'TeleportService', 'HttpService'].map((n) => index.find((x) => x.k === 'K' && x.n === n)).filter(Boolean)); if (ll) { ll.refresh(); list.scrollTop = 0; } if (v && l[0]) open(l[0].k === 'I' ? 'Enum.' + l[0].c : l[0].k === 'N' ? 'Enum.' + l[0].n : l[0].c, l[0].k === 'K' || l[0].k === 'N' ? '' : l[0].n); };
  ll = longList(list, { count: () => l.length, height: 3.1, make: (i) => { const x = l[i], b = el(`<button class="rb-hit ${i === at ? 'on' : ''} ${x.old ? 'old' : ''}"><i class="k${x.k}"></i><span class="grow"><b class="cut">${esc(x.n)}</b><small class="cut">${x.k === 'K' || x.k === 'N' ? KIND[x.k] : `${KIND[x.k]} of ${esc(x.c)}`}</small></span></button>`); b.onclick = () => { at = i; ll.refresh(); sound.play('nav'); open(x.k === 'I' ? 'Enum.' + x.c : x.k === 'N' ? 'Enum.' + x.n : x.c, x.k === 'K' || x.k === 'N' ? '' : x.n); }; return b; } });
  f.right.append(search('TweenService, Touched, Enum.Material', (v) => find(v), want)); find(want); if (!want) open(openAt); setTimeout(() => { if (me === seq && document.body.dataset.input !== 'pad') $('.rb-find input', root)?.focus(); }, 60);
}
function page(doc, name, member, open) {
  const isEnum = name.startsWith('Enum.'), n = isEnum ? name.slice(5) : name, c = isEnum ? dump.enums.find((e) => e.n === n) : dump.classes.find((x) => x.n === n); if (!c) return; const url = `https://create.roblox.com/docs/reference/engine/${isEnum ? 'enums' : 'classes'}/${n}`, chain = []; if (!isEnum) for (let x = c; x?.s; ) { chain.push(x.s); x = dump.classes.find((y) => y.n === x.s); }
  const head = el(`<header class="rb-dh"><p class="rb-k">${isEnum ? 'Enum' : c.t.includes('Service') ? 'Service' : 'Class'}${!isEnum && c.t.includes('NotCreatable') && !c.t.includes('Service') ? ', made by the engine only' : ''}${c.t?.includes('Deprecated') ? ', <span class="warn">deprecated</span>' : ''}</p><h2 class="rb-name">${esc(n)}</h2><p class="rb-chain"></p><div class="rb-acts"></div></header>`), links = $('.rb-chain', head); chain.forEach((s, i) => { const b = el(`<button>${esc(s)}</button>`); b.onclick = () => { sound.play('nav'); open(s); }; links.append(i ? ' \u203a ' : 'Inherits ', b); });
  if (!isEnum) { const kids = dump.classes.filter((x) => x.s === n); if (kids.length) { const b = el(`<button>${fmt.plural(kids.length, 'class', 'classes')} build on it</button>`); b.onclick = () => menu(b, kids.slice(0, 60).map((k) => ({ label: k.n, run: () => open(k.n) }))); links.append(chain.length ? ', ' : '', b); } }
  const use = isEnum ? `Enum.${n}` : c.t.includes('Service') ? `local ${n} = game:GetService("${n}")` : c.t.includes('NotCreatable') ? n : `Instance.new("${n}")`; $('.rb-acts', head).append(button('Copy', () => copy(use, `${use} copied`), { ic: 'copy', tip: use }), button('Full documentation', () => web(url), { quiet: true, ic: 'out' })); doc.replaceChildren(head); let target = null;
  if (isEnum) { doc.append(...c.i.map(([k, v]) => { const r = el(`<button class="rb-m ${k === member ? 'hot' : ''}"><i class="kI"></i><b>${esc(k)}</b><span class="mono dim">${v}</span></button>`); r.onclick = () => copy(`Enum.${n}.${k}`, `Enum.${n}.${k} copied`); if (k === member) target = r; return r; })); }
  else {
    const from = [[n, c.m]]; if (inherited) for (const s of chain) from.push([s, dump.classes.find((x) => x.n === s)?.m || []]);
    for (const k of ['P', 'F', 'E', 'C']) { const l = from.flatMap(([o, m]) => m.filter((x) => x[0] === k).map((x) => [o, x])); if (!l.length) continue; doc.append(el(`<h3 class="rb-h">${{ P: 'Properties', F: 'Functions', E: 'Events', C: 'Callbacks' }[k]}<em>${l.length}</em></h3>`));
      for (const [o, [, mn, what, tags, sec]] of l) { const old = tags.includes('Deprecated'), r = el(`<button class="rb-m ${mn === member && o === n ? 'hot' : ''} ${old ? 'old' : ''}"><i class="k${k}"></i><b>${esc(mn)}</b><span class="mono dim">${esc(k === 'P' ? what : what)}</span><em>${[o !== n ? o : '', old ? 'deprecated' : '', tags.includes('ReadOnly') ? 'read only' : '', tags.includes('Yields') || tags.includes('CanYield') ? 'yields' : '', sec ? sec.replace('Security', '') : ''].filter(Boolean).map(esc).join(', ')}</em></button>`), text = k === 'F' ? `:${mn}(` : k === 'E' ? `.${mn}:Connect(function${what} end)` : `.${mn}`; r.onclick = () => menu(r, [{ icon: 'copy', label: `Copy ${text.length > 40 ? text.slice(0, 40) + '\u2026' : text}`, run: () => copy(text) }, { icon: 'out', label: 'Its documentation', run: () => web(`${url.replace(/\/[^/]+$/, '/' + o)}#${mn}`) }]); if (mn === member && o === n) target = r; doc.append(r); } }
    if (chain.length) doc.append(button(inherited ? 'Hide what it inherits' : `Show what it inherits from ${chain[0]}`, () => { inherited = !inherited; page(doc, name, member, open); }, { quiet: true, ic: inherited ? 'up' : 'down' }));
  } if (dump.news?.length) { const b = button(`${fmt.plural(dump.news.length, 'change')} in this Studio version`, () => menu(b, dump.news.slice(0, 80).map(([s, x]) => ({ label: x, sub: s === '+' ? 'New' : 'Gone', run: () => { const p = x.split('.'); open(p[0] === 'Enum' ? `Enum.${p[1]}` : p[0], p[0] === 'Enum' ? p[2] : p[1]); } }))), { quiet: true, ic: 'bolt' }); doc.append(b); }
  doc.scrollTop = 0; target?.scrollIntoView({ block: 'center' });
}

// ================================================================ News: what changed, and whether everything works
async function news(body) {
  const me = seq, box = el('<div class="scroll rb-news"><section class="rb-st"></section><div class="rb-cols even"><section><h3 class="rb-h">Announcements</h3><div data-a></div></section><section><h3 class="rb-h">Studio release notes</h3><div data-b></div></section></div></div>'), st = $('.rb-st', box); body.append(box); st.append(waiting('Asking how Roblox is doing'));
  f.right.append(button('Read again', () => Promise.all([R.status(true), R.forum('news', true), R.forum('notes', true)]).catch(() => {}).then(() => me === seq && f.show('news')), { quiet: true, ic: 'reload' }));
  const list = (n, k) => { const at = $(n, box); at.append(waiting()); R.forum(k).then((l) => { if (me !== seq) return; at.replaceChildren(...l.slice(0, 24).map((t, i) => { const b = el(`<button class="rb-t" style="--i:${Math.min(i, 14)}"><span class="num">${esc(new Date(t.at).toLocaleDateString('en', { day: 'numeric' }))}<small>${esc(new Date(t.at).toLocaleDateString('en', { month: 'short' }))}</small></span><span class="grow"><b>${esc(t.title)}</b><small>${big(t.views)} views, ${big(t.likes)} likes${Date.now() - t.at < 2 * 864e5 ? ', <span class="ice">new</span>' : ''}</small></span></button>`); b.onclick = () => web(t.url); return b; })); }).catch((e) => { if (me === seq) at.replaceChildren(wrong(e, () => f.show('news'))); }); }; list('[data-a]', 'news'); list('[data-b]', 'notes');
  try { const [s, v] = await Promise.all([R.status(), R.versions().catch(() => null)]); if (me !== seq) return; const bad = s.parts.flatMap((p) => p.inside.filter((c) => !c.ok).map((c) => `${c.name} (${p.name}): ${c.say}`));
    st.replaceChildren(el(`<div class="rb-big ${s.ok ? 'ok' : 'no'}"><i></i><div><h2 class="rb-name">${s.ok ? 'Roblox is working' : esc(s.say)}</h2><p class="dim">${bad.length ? esc(bad.slice(0, 4).join('. ')) : `All ${s.parts.reduce((n, p) => n + p.inside.length, 0)} services answer as they should.`}</p></div></div>`), el(`<div class="rb-parts">${s.parts.map((p) => `<div><span class="rb-k">${esc(p.name)}</span><p>${p.inside.map((c) => `<span class="${c.ok ? 'ok' : 'no'}" title="${esc(c.say)}">${esc(c.name)}</span>`).join('')}</p></div>`).join('')}${v ? `<div><span class="rb-k">Versions live now</span><p class="num">Player ${esc(v.player)}<br>Studio ${esc(v.studio)}</p></div>` : ''}</div>`)); for (const i of s.incidents) st.append(el(`<p class="note warn">${esc(i.name)}. ${esc(i.say)}</p>`));
  } catch (e) { if (me === seq) st.replaceChildren(wrong(e, () => f.show('news'))); }
}
