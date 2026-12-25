// Friends: who is on and what they are playing, on Roblox and Steam, with a way into their game. A person opens on the right:
// what their profile says, the name you gave them, your note. Nicknames, notes and pins stay on this PC. Discord is its own
// web version, laid over this page by the shell (MainForm.People.cs); it sleeps when you look away.
import { app } from '../main.js';
import { send, ask, on } from '../host.js';
import { store, save, has } from '../store.js';
import { frame, foot } from '../frame.js';
import { sound } from '../sound.js';
import { accounts } from '../library.js';
import { start } from '../launch.js';
import { nameOf } from '../accounts.js';
import * as R from '../rbx.js';
import * as phone from './phone.js';
import { $, $$, el, esc, fmt, face, icon, menu, question, sheet, toast, button, iconButton, choice, debounce, layers } from '../ui.js';

const VIEWS = [['all', 'Everyone'], ['roblox', 'Roblox'], ['steam', 'Steam'], ['riot', 'Riot'], ['discord', 'Discord'], ['phone', 'Phone']];
const NAME = { roblox: 'Roblox', steam: 'Steam', riot: 'Riot' };
const kindsOf = (v) => (v !== 'all' ? [v] : ['roblox', 'steam', ...(store.riot.installed ? ['riot'] : [])]);
const mine = () => { const o = (store.own.friends ||= {}); o.nick ||= {}; o.note ||= {}; o.pin ||= []; o.whose ||= {}; return o; };
const big = (n) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(+n || 0);
const web = (url) => (has('browser') ? app.go('browser', 'web', { url }) : send('openUrl', { url }));
const called = (x) => mine().nick[x.key] || x.name;

let f = null, root = null, offs = [], seq = 0, chosen = '', want = '', whole = false, timer = 0;
const got = new Map();   // 'roblox|account id' -> { at, list, error }

// Whose friends are shown: the accounts you ticked, or the first one of each kind.
function whose(p) {
  if (p === 'riot') return store.riot.installed === false ? [] : ['now']; // the Riot Client knows one: the account it is signed in to
  const l = accounts[p](), kept = (mine().whose[p] || []).filter((id) => l.some((a) => a.id === id)); if (kept.length) return kept;
  const r = store.cfg.roblox, first = p === 'roblox' ? l.find((a) => a.id === r.friendsAccount) || l.find((a) => (r.selected || []).includes(a.id)) || l[0] : l.find((a) => a.id === store.steam.active) || l[0]; return first ? [first.id] : [];
}

// ---- reading. One account at a time; Roblox answers without a token, by the account's id.
const asked = {};
on('robloxFriends', (m) => { asked[m.id]?.(m); delete asked[m.id]; });
const robloxOf = (id) => new Promise((ok) => { asked[id] = ok; send('robloxFriends', { id }); setTimeout(() => { if (asked[id]) { delete asked[id]; ok({ ok: false, error: 'Roblox took too long.' }); } }, 45000); });
let reading = null;
// Roblox friends of yours who are in a game now, for the game's own page. Asked at most every 45 seconds.
export async function friendsIn(u) {
  for (const id of whose('roblox')) { const k = `roblox|${id}`, was = got.get(k); if (was && Date.now() - was.at < 45e3) continue; const m = await robloxOf(id); if (m.ok) got.set(k, { at: Date.now(), list: (m.friends || []).map(ofRoblox) }); }
  const by = new Map(); for (const id of whose('roblox')) for (const x of got.get(`roblox|${id}`)?.list || []) if (x.state === 3 && +x.universeId === +u) by.set(x.key, { ...x, via: [id], say: called(x) }); return [...by.values()];
}
// Who was on an account's list the last time and is not now. Roblox does not say who ended it, or whether the account is gone.
function missing(id, list) {
  const o = mine(), was = (o.had ||= {})[id], now = Object.fromEntries(list.map((x) => [x.id, x.name])); if (!list.length) return; o.gone ||= [];
  if (was) { const l = Object.keys(was).filter((k) => !now[k]); if (l.length <= Math.max(5, list.length / 4)) for (const k of l) if (!o.gone.some((g) => g.id === +k && g.via === id)) o.gone.unshift({ id: +k, name: was[k], via: id, at: Date.now() }); } o.gone = o.gone.filter((g) => !(g.via === id && now[g.id])).slice(0, 50); o.had[id] = now; save();
}
const people0 = () => (mine().riot ||= { list: [], at: 0, who: '' }); // the last Riot list, for when its client is closed
function read(fresh, open) {
  return (reading ||= (async () => {
    try {
      const p = kindsOf(f?.view || 'all');
      await Promise.all(p.map(async (k) => {
        for (const id of whose(k)) {
          const key = `${k}|${id}`, was = got.get(key); if (!fresh && was && Date.now() - was.at < 45e3) continue;
          if (k === 'riot') { await readRiot(key, open); if (f && f.view !== 'discord') draw(); continue; }
          const m = k === 'roblox' ? await robloxOf(id) : await ask('steamFriends', { id, signed: !!mine().steamSigned }, { wait: 60000 }).catch((e) => ({ ok: false, error: e.message }));
          got.set(key, m.ok ? { at: Date.now(), list: (m.friends || []).map((x) => (k === 'roblox' ? ofRoblox(x) : ofSteam(x))), hidden: m.hidden } : { at: Date.now(), list: was?.list || [], error: m.error === 'signed-out' ? 'needs signing in again' : m.error }); if (m.ok && k === 'roblox') missing(id, got.get(key).list); if (f && f.view !== 'discord') draw();
        }
      }));
    } finally { reading = null; }
  })());
}
async function readRiot(key, open) {
  const m = await ask('riotFriends', open ? { open: true } : {}, { wait: open ? 75000 : 25000 }).catch((e) => ({ ok: false, error: e.message })), k = people0();
  if (m.ok) { Object.assign(k, { at: Date.now(), who: m.who || '', list: (m.friends || []).map((x) => ({ id: x.id, name: x.name, tag: x.tag, seen: x.seen || 0 })) }); save(); got.set(key, { at: Date.now(), list: (m.friends || []).map(ofRiot), asks: m.requests || [] }); return; }
  got.set(key, { at: Date.now(), list: k.list.map((x) => ofRiot({ ...x, state: 0 })), closed: m.closed, missing: m.missing, error: m.error || '' });
}
const ofRiot = (x) => ({ key: 'l' + x.id, p: 'riot', id: x.id, name: x.name || 'Someone', user: '', tag: x.tag || '', head: '', state: x.state || 0, where: [x.game, x.detail].filter(Boolean).join(', '), art: '', seen: x.seen ? `Last online ${fmt.ago(x.seen)}` : '', on: x.says || '' });
const ofRoblox = (x) => ({ key: 'r' + x.id, p: 'roblox', id: x.id, name: x.displayName || x.name || 'Someone', user: x.name || '', head: x.head || '', state: x.state === 2 ? 3 : x.state === 3 ? 2 : x.state === 1 ? 1 : 0, where: x.where || '', art: x.gameIcon || '', placeId: x.placeId || 0, rootPlaceId: x.rootPlaceId || 0, universeId: x.universeId || 0, gameId: x.gameId || '', seen: x.lastOnline || '' });
const ofSteam = (x) => ({ key: 's' + x.id, p: 'steam', id: x.id, name: x.name || 'Someone', user: '', head: x.head || '', state: x.state === 2 ? 3 : x.state, where: x.game || '', art: '', seen: x.seen || '' });

function people() {
  const by = new Map(), kinds = kindsOf(f.view);
  for (const p of kinds) for (const id of whose(p)) for (const x of got.get(`${p}|${id}`)?.list || []) { const o = by.get(x.key); if (o) o.via.push(id); else by.set(x.key, { ...x, via: [id] }); }
  const q = want.toLowerCase(); return [...by.values()].filter((x) => !q || [called(x), x.name, x.user, x.where].some((t) => t.toLowerCase().includes(q))).sort((a, b) => b.state - a.state || called(a).localeCompare(called(b)));
}
const says = (x) => (x.state === 3 ? x.where || 'In a game' : x.state === 2 ? (x.where ? `Studio: ${x.where}` : 'In Roblox Studio') : x.state === 1 ? x.on || 'Online' : x.p !== 'roblox' ? x.seen || 'Offline' : 'Offline');
const canJoin = (x) => x.p === 'roblox' && x.state === 3;

// Into their game: who plays is asked first, then their server when Roblox names it, or after them when it does not.
export function joinRoblox(x) {
  sound.play('confirm'); const n = called(x), place = +(x.placeId || x.rootPlaceId || 0);
  start({ key: 'p' + place, kind: 'place', platform: 'roblox', name: x.where || `the game ${n} is in`, icon: x.art, cover: x.art, wide: x.art, ref: { placeId: place, universeId: x.universeId, name: x.where || 'Roblox', icon: x.art } }, { must: true, follow: x.id, server: x.gameId && place ? { id: x.gameId, where: { city: `with ${n}` } } : null });
}

// ================================================================ the page
const part = {
  get frame() { return f; },
  open(place, { view, phone: to } = {}) { root = place; if (to) phone.aim(to); f = frame(root, { title: 'Friends', views: VIEWS, home: () => app.home(), onView: paint }); f.show(VIEWS.some((v) => v[0] === view) ? view : mine().view || 'all'); },
  close() { leave(); f = null; root = null; }, goto(view, a) { if (a?.phone) { phone.aim(a.phone); if (f.view === 'phone') return; } f.show(view || f.view); }, wake() { if (f && !['discord', 'phone'].includes(f.view)) read(); },
  action(a) { if (a === 'search') { const i = $('.fr-find input', root); if (i) { i.focus(); i.select(); return true; } } return false; },
  hints: () => (['discord', 'phone'].includes(f?.view) ? [['back', 'Menu']] : [['ok', 'Open'], ['search', 'Search'], ['back', 'Menu']]), side: () => [['prev', ''], ['next', 'Views']],
};
export default part;
const leave = () => { phone.close(); offs.forEach((o) => o()); offs = []; seq++; clearInterval(timer); };
let list = null, stage = null;

function paint(view, body) {
  leave(); mine().view = view; save(); root.dataset.view = view; foot(); if (view === 'discord') return discord(body); if (view === 'phone') return phone.open(body, f);
  const box = el('<div class="fr"><div class="scroll fr-l"></div><section class="scroll fr-p" aria-live="polite"></section></div>'); body.append(box); list = $('.fr-l', box); stage = $('.fr-p', box); whole = false;
  const find = el(`<label class="field fr-find">${icon('search')}<input placeholder="Find a friend" spellcheck="false" autocomplete="off"></label>`), i = $('input', find); i.value = want; i.oninput = debounce(() => { want = i.value.trim(); draw(); }, 140);
  f.right.append(find, button('Add a friend', () => addFriend(), { ic: 'plus' }), iconButton('users', 'Whose friends', (b) => pickWhose(b)), iconButton('reload', 'Look again', () => { sound.play('toggle'); read(true); }));
  draw(); read(); timer = setInterval(() => { if (!document.hidden && !document.body.classList.contains('behind')) read(); }, 30e3);
}
function pickWhose(b) {
  const o = mine(), item = (p) => (a) => { const l = whose(p), yes = l.includes(a.id); return { label: nameOf[p](a), sub: NAME[p], on: yes, run: () => { const n = yes ? l.filter((x) => x !== a.id) : [...l, a.id]; o.whose[p] = n.length ? n : [a.id]; save(); draw(); read(); } }; };
  const l = [...(f.view === 'all' || f.view === 'roblox' ? accounts.roblox().map(item('roblox')) : []), ...(f.view === 'all' || f.view === 'steam' ? accounts.steam().map(item('steam')) : [])];
  if (f.view === 'riot') return menu(b, [{ label: people0().who || 'The account in the Riot Client', sub: 'Riot shows the friends of whoever is signed in there', on: true, run: () => {} }, { icon: 'swap', label: 'Switch Riot accounts', run: () => app.go('settings', 'accounts') }]);
  menu(b, l.length ? l : [{ label: 'No accounts yet', sub: 'Add one in Settings, Accounts', run: () => app.go('settings', 'accounts') }]);
}

function draw() {
  if (!f || !list?.isConnected) return; const l = people(), focus = document.activeElement?.closest?.('.fr-r')?.dataset.k, top = list.scrollTop, pin = mine().pin, kinds = kindsOf(f.view), out = [];
  const keys = kinds.flatMap((p) => whose(p).map((id) => [p, id, got.get(`${p}|${id}`)])), waits = keys.some((k) => !k[2]);
  const section = (name, items, cls = '') => { if (!items.length) return; out.push(el(`<h3 class="fr-h">${name}<em class="num">${items.length}</em></h3>`)); const g = el(`<div class="${cls}"></div>`); g.append(...items.map(row)); out.push(g); };
  if (!want) out.push(...asking(kinds, keys));
  const pinned = l.filter((x) => pin.includes(x.key)), rest = l.filter((x) => !pin.includes(x.key)); section('Pinned', pinned); section('Playing now', rest.filter((x) => x.state === 3)); section('In Studio', rest.filter((x) => x.state === 2)); section('Online', rest.filter((x) => x.state === 1));
  const off = rest.filter((x) => !x.state); section('Offline', whole || want ? off : off.slice(0, 30)); if (!whole && !want && off.length > 30) out.push(button(`Show all ${off.length}`, () => { whole = true; draw(); }, { quiet: true, ic: 'down' }));
  const gone = !kinds.includes('roblox') || want ? [] : (mine().gone || []).filter((g) => whose('roblox').includes(g.via)); if (gone.length) { const h = el(`<h3 class="fr-h">No longer on your list<em class="num">${gone.length}</em></h3>`); h.append(iconButton('x', 'Clear this', () => { mine().gone = mine().gone.filter((g) => !gone.includes(g)); save(); draw(); })); out.push(h, el(`<p class="fr-gone">${gone.slice(0, 12).map((g) => `<span>${esc(g.name)}<small>noticed ${esc(fmt.ago(g.at))}</small></span>`).join('')}</p>`)); }
  if (l.length && keys.some((k) => k[0] === 'steam' && k[2]?.hidden)) out.push(steamShut());
  if (l.length || f.view === 'all') for (const [p, , g] of keys) if (p === 'riot' && g?.closed) out.push(riotShut(!!l.length));
  if (waits) out.push(el('<p class="fr-w"><i class="spin"></i>Asking who is on</p>')); else if (!l.length) out.push(nobody(kinds, keys));
  for (const [p, id, g] of keys) if (g?.error) { const a = accounts[p]().find((x) => x.id === id); out.push(el(`<p class="note warn">${esc(a ? nameOf[p](a) : NAME[p])} on ${NAME[p]}: ${esc(g.error)}</p>`)); }
  list.replaceChildren(...out); list.scrollTop = top; if (focus) $(`.fr-r[data-k="${focus}"]`, list)?.focus({ preventScroll: true });
  const x = l.find((y) => y.key === chosen); if (!x && l.length && !want) profile(l[0]); else if (x) line(x); else if (!l.length) stage.replaceChildren();
}
function nobody(kinds, keys) {
  if (want) return el(`<p class="empty"><b>Nobody called \u201c${esc(want)}\u201d</b>Names, nicknames and games are searched.</p>`);
  if (!keys.length) { const n = el(`<div class="empty"><b>No ${kinds.length > 1 ? '' : NAME[kinds[0]] + ' '}account yet</b>Save a ${kinds.map((k) => NAME[k]).join(' or ')} account and its friends show up here.<br></div>`); n.append(button('Open Accounts', () => app.go('settings', 'accounts'), { ic: 'user' })); return n; }
  if (kinds[0] === 'riot') { const g = keys[0][2]; return g?.missing ? el('<p class="empty"><b>The Riot Client is not on this PC</b>It comes with VALORANT and League of Legends.</p>') : g?.closed ? riotShut() : el('<p class="empty"><b>Nobody here</b>Add someone by their Riot ID, or sign in in the Riot Client.</p>'); }
  if (keys.some((k) => k[0] === 'steam' && k[2]?.hidden)) return steamShut();
  return el('<p class="empty"><b>Nobody here</b>This account has no friends to show.</p>');
}
function riotShut(some) { const n = el(`<div class="empty"><b>The Riot Client is closed</b>${some ? 'These are the friends from last time. ' : ''}Who is on can only be read while it runs.<br></div>`), b = button('Open the Riot Client', async () => { b.disabled = true; b.lastChild.textContent = 'Opening it'; await reading; read(true, true); }, { ic: 'power' }); n.append(b); return n; }
function steamShut() {
    const n = el(`<div class="empty"><b>Steam keeps this friends list private</b>${mine().steamSigned ? 'The Browser is not signed in to steamcommunity.com as this account yet. Sign in there, then look again.' : 'Two ways: make the list public in Steam (Edit profile, Privacy settings), or sign in to steamcommunity.com in skyvaint\u2019s own Browser and let this page use that sign-in.'}<br></div>`);
    n.append(button('Sign in in the Browser', () => { mine().steamSigned = true; save(); got.clear(); web('https://steamcommunity.com/login/home/'); }, { ic: 'globe' }), button('Look again', () => { mine().steamSigned = true; save(); read(true); }, { quiet: true, ic: 'reload' })); return n;
}
function row(x, i) {
  const n = el(`<div class="fr-r s${x.state} ${chosen === x.key ? 'on' : ''}" role="button" tabindex="0" data-k="${x.key}" style="--i:${Math.min(i, 14)}"><span class="fr-f">${face({ name: x.name, img: x.head })}<i></i></span><span class="grow"><b class="cut">${esc(called(x))}</b><small class="cut">${esc(says(x))}</small></span>${x.art && x.state === 3 ? `<img class="fr-g" src="${esc(x.art)}" alt="" loading="lazy">` : ''}${f.view === 'all' ? `<span class="fr-t">${NAME[x.p]}</span>` : ''}</div>`);
  if (canJoin(x)) n.append(button('Join', (_, e) => { e?.stopPropagation?.(); joinRoblox(x); }, { quiet: true, ic: 'play' })); $('button', n)?.addEventListener('click', (e) => e.stopPropagation());
  n.onclick = () => { sound.play('nav'); profile(x); }; n.onkeydown = (e) => { if (e.key === 'Enter' && e.target === n) { e.preventDefault(); e.stopPropagation(); profile(x); } }; n.oncontextmenu = (e) => { e.preventDefault(); menu(n, more(x)); }; return n;
}
const more = (x) => [
  { icon: 'edit', label: mine().nick[x.key] ? 'Change the nickname' : 'Give a nickname', sub: 'Only here, only for you', run: () => nick(x) }, { icon: 'file', label: 'Note', sub: mine().note[x.key] ? mine().note[x.key].slice(0, 50) : 'Something to remember', run: () => note(x) },
  { icon: mine().pin.includes(x.key) ? 'starOn' : 'star', label: mine().pin.includes(x.key) ? 'Unpin' : 'Pin to the top', run: () => { const l = mine().pin, i = l.indexOf(x.key); if (i < 0) l.push(x.key); else l.splice(i, 1); save(); sound.play('star'); draw(); profile(x); } }, '-',
  ...(x.p === 'riot' ? [{ icon: 'copy', label: 'Copy the Riot ID', sub: `${x.name}#${x.tag}`, run: () => { send('copyText', { text: `${x.name}#${x.tag}` }); toast('Copied'); } }] : [{ icon: 'globe', label: `Open on ${x.p === 'steam' ? 'steamcommunity.com' : 'roblox.com'}`, run: () => web(page(x)) }, { icon: 'copy', label: 'Copy the id', sub: String(x.id), run: () => { send('copyText', { text: String(x.id) }); toast('Copied'); } }]), ...(x.p === 'steam' ? [{ icon: 'chat', label: 'Chat in Steam', run: () => send('openUrl', { url: `steam://friends/message/${x.id}` }) }] : []),
];
const page = (x) => (x.p === 'steam' ? `https://steamcommunity.com/profiles/${x.id}` : `https://www.roblox.com/users/${x.id}/profile`);
async function nick(x) { const v = await question({ title: `A nickname for ${x.name}`, text: 'Shown instead of their name, only in skyvaint. Leave it empty to use their own name.', fields: [{ key: 'name', label: 'Nickname', value: mine().nick[x.key] || '' }] }); if (!v) return; if (v.name) mine().nick[x.key] = v.name.slice(0, 60); else delete mine().nick[x.key]; save(); draw(); profile(x); }
async function note(x) { const v = await question({ title: `Note about ${called(x)}`, fields: [{ key: 'text', label: 'Note', value: mine().note[x.key] || '', long: true }] }); if (!v) return; if (v.text) mine().note[x.key] = v.text.slice(0, 2000); else delete mine().note[x.key]; save(); profile(x); }

// ---- one person
function line(x) { const n = $('.fr-now', stage); if (n && stage.dataset.k === x.key) { n.className = `fr-now s${x.state}`; $('b', n).textContent = says(x); const j = $('.fr-join', stage); if (j) j.hidden = !canJoin(x); } }
async function profile(x) {
  chosen = x.key; const me = ++seq, here = () => me === seq && stage?.isConnected; $$('.fr-r', list).forEach((n) => n.classList.toggle('on', n.dataset.k === x.key)); stage.dataset.k = x.key;
  const head = el(`<header class="fr-top"><span class="fr-big">${face({ name: x.name, img: x.head })}</span><div class="grow"><p class="fr-k">${NAME[x.p]}</p><h2 class="fr-n">${esc(called(x))}</h2><p class="dim fr-real">${esc(mine().nick[x.key] ? x.name : '')}${x.user ? ` @${esc(x.user)}` : x.tag ? ` #${esc(x.tag)}` : ''}</p><p class="fr-now s${x.state}"><i></i><b>${esc(says(x))}</b></p><div class="fr-acts"></div></div></header>`), acts = $('.fr-acts', head);
  const join = button('Join', () => joinRoblox(people().find((y) => y.key === x.key) || x), { main: true, ic: 'play' }); join.classList.add('fr-join'); join.hidden = !canJoin(x); acts.append(join, button(mine().nick[x.key] ? 'Nickname' : 'Give a nickname', () => nick(x), { ic: 'edit' }), button('Note', () => note(x), { quiet: true, ic: 'file' }), iconButton('dots', 'More', (b) => menu(b, more(x))));
  const rest = el('<div class="fr-rest"><p class="fr-w"><i class="spin"></i>Reading the profile</p></div>'); stage.replaceChildren(head, ...(mine().note[x.key] ? [el(`<p class="fr-note">${esc(mine().note[x.key])}</p>`)] : []), rest); stage.scrollTop = 0;
  if (x.p === 'riot') return rest.replaceChildren(el(`<p class="note">${x.state ? 'Join and invite from inside the game: Riot has no way in from outside.' : esc(x.seen || 'Offline')}</p>`));
  try { x.p === 'roblox' ? await ofRobloxProfile(x, head, rest, here) : await ofSteamProfile(x, head, rest, here); } catch (e) { if (here()) { const n = el(`<div class="empty"><b>The profile could not be read</b>${esc(e.message || e)}<br></div>`); n.append(button('Try again', () => profile(x), { ic: 'reload' })); rest.replaceChildren(n); } }
}
const figs = (l) => el(`<section class="fr-figs">${l.filter((x) => x[0] !== '' && x[0] !== null && x[0] !== undefined).map(([v, k]) => `<div><b class="num">${esc(v)}</b><small>${esc(k)}</small></div>`).join('')}</section>`);
const block = (name, ...n) => { const s = el(`<section class="fr-b"><h3 class="fr-h">${esc(name)}</h3></section>`); s.append(...n); return s; };
const tiles = (l) => { const g = el('<div class="fr-tiles"></div>'); g.append(...l.map((t) => { const b = el(`<button class="fr-tile" title="${esc(t.name)}"><span>${t.pic ? `<img src="${esc(t.pic)}" alt="" loading="lazy">` : face({ name: t.name })}</span><b class="cut">${esc(t.name)}</b><small class="cut">${esc(t.sub || '')}</small></button>`); b.onclick = t.run; return b; })); return g; };
async function ofRobloxProfile(x, head, rest, here) {
  const m = await ask('robloxProfile', { id: x.via[0], user: x.id }, { wait: 45000 }); if (!here()) return; if (!m.ok) throw new Error(m.error === 'signed-out' ? 'Your Roblox account needs signing in again.' : m.error); const d = m.person || {}, all = [...got].filter(([k]) => k.startsWith('roblox|')).flatMap(([, v]) => v.list || []);
  if (d.body) { const n = el(`<img class="fr-body" src="${esc(d.body)}" alt="">`); $('.fr-big', head).replaceChildren(n); }
  const n = (v) => (v === null || v === undefined ? '\u2014' : big(v)), both = [...new Map(all.filter((y) => (d.friendIds || []).includes(y.id)).map((y) => [y.id, y])).values()];
  const ics = await R.icons([...(d.games || []), ...(d.favs || [])].map((g) => g.u)).catch(() => () => ''), bp = await R.badgePics((d.badges || []).map((b) => b.id)).catch(() => () => ''); if (!here()) return; const game = (g) => ({ name: g.name, sub: g.visits ? `${big(g.visits)} visits` : '', pic: ics(g.u), run: () => app.go('roblox', 'game', { u: g.u }) });
  rest.replaceChildren(figs([[n(d.friends), 'friends'], [n(d.followers), 'followers'], [n(d.following), 'following'], [d.created ? new Date(d.created).toLocaleDateString('en', { month: 'short', year: 'numeric' }) : '\u2014', 'joined'], [d.rap ? big(d.rap) + ' R$' : null, 'in limiteds']]),
    ...(d.about ? [block('About', el(`<p class="fr-text">${esc(d.about)}</p>`))] : []),
    ...(both.length ? [block(`${fmt.plural(both.length, 'friend')} you both have`, tiles(both.slice(0, 18).map((y) => ({ name: called(y), sub: says(y), pic: y.head, run: () => profile({ ...y, via: x.via }) }))))] : []),
    ...(d.games?.length ? [block('Games they made', tiles(d.games.map(game)))] : []), ...(d.favs?.length ? [block('Favourite games', tiles(d.favs.map(game)))] : []),
    ...(d.badges?.length ? [block('Latest badges', tiles(d.badges.map((b) => ({ name: b.name, pic: bp(b.id), run: () => web(`https://www.roblox.com/badges/${b.id}`) }))))] : []),
    ...(d.groups?.length ? [block('Communities', el(`<p class="fr-text">${d.groups.slice(0, 14).map((g) => `${esc(g.name)} <span class="faint">${esc(g.role)}</span>`).join('<br>')}</p>`))] : []),
    ...(d.names?.length ? [block('Names before', el(`<p class="fr-text">${d.names.map(esc).join(', ')}</p>`))] : []));
}
async function ofSteamProfile(x, head, rest, here) {
  const d = await ask('steamProfile', { id: x.id, signed: !!mine().steamSigned }, { wait: 45000 }); if (!here()) return; if (!d.ok) throw new Error(d.error); if (d.head) $('.fr-big', head).innerHTML = face({ name: x.name, img: d.head });
  // Steam only gives a way in when their game has an open lobby and they let you see it.
  if (d.join) $('.fr-acts', head).prepend(button('Join', () => { sound.play('confirm'); send('openUrl', { url: d.join }); toast(`Asking Steam to join ${called(x)}`); }, { main: true, ic: 'play' })); $('.fr-acts', head).append(button('Chat in Steam', () => send('openUrl', { url: `steam://friends/message/${x.id}` }), { quiet: true, ic: 'chat' }));
  rest.replaceChildren(figs([[d.level || '\u2014', 'Steam level'], [d.since || '\u2014', 'member since'], [d.hours ? `${d.hours} h` : '\u2014', 'played in two weeks'], [d.where || null, 'from']]),
    ...(x.state === 3 && !d.join ? [el('<p class="note">Steam offers no way into this game: it has no open lobby, or only friends signed in to Steam may see it. Chat opens Steam\u2019s own window, where they can invite you.</p>')] : []), ...(!d.open ? [el('<p class="note">Most of this profile is private.</p>')] : []),
    ...(d.about ? [block('About', el(`<p class="fr-text">${esc(d.about)}</p>`))] : []), ...(d.games?.length ? [block('Played lately', tiles(d.games.map((g) => ({ name: g.name, sub: g.hours ? `${g.hours} h lately` : '', pic: g.pic, run: () => web(`https://store.steampowered.com/app/${g.app}`) }))))] : []));
}

// ================================================================ adding someone
const signed = (m) => (m.error === 'signed-out' ? 'This account needs signing in again, in Settings, Accounts.' : m.error || 'That did not work.');
const add = (p, op, d = {}) => ask('friendAdd', { p, op, ...d }, { wait: 60000 }).catch((e) => ({ ok: false, error: e.message }));
const asks = new Map(); // Roblox account id -> { at, list }, who asked to be your friend
async function readAsks(id, fresh) { const w = asks.get(id); if (w && !fresh && Date.now() - w.at < 600e3) return; asks.set(id, { at: Date.now(), list: w?.list || [] }); const m = await add('roblox', 'requests', { id }); if (m.ok) { asks.set(id, { at: Date.now(), list: m.people || [], more: m.more }); if (f && f.view !== 'discord') draw(); } }
function asking(kinds, keys) {
  const l = []; if (kinds.includes('roblox')) for (const id of whose('roblox')) { readAsks(id); for (const x of asks.get(id)?.list || []) l.push({ p: 'roblox', via: id, id: x.id, name: x.displayName || x.name, sub: `@${x.name}`, head: x.head || '' }); }
  for (const [p, , g] of keys) if (p === 'riot') for (const x of g?.asks || []) l.push({ p, id: x.id, name: x.name, sub: `#${x.tag}`, head: '', q: `${x.name}#${x.tag}` }); if (!l.length) return [];
  const box = el('<div></div>'), out = [el(`<h3 class="fr-h">Want to be your friend<em class="num">${l.length}</em></h3>`), box];
  for (const x of l) { const n = el(`<div class="fr-r s1"><span class="fr-f">${face({ name: x.name, img: x.head })}<i></i></span><span class="grow"><b class="cut">${esc(x.name)}</b><small class="cut">${esc(x.sub)}, ${NAME[x.p]}</small></span></div>`), go = async (op) => { $$('button', n).forEach((b) => { b.disabled = true; }); const m = await add(x.p, op, { id: x.via, user: x.id, q: x.q || '' }); if (!m.ok) { $$('button', n).forEach((b) => { b.disabled = false; }); return toast(signed(m), 'bad'); } if (x.p === 'roblox') { const a = asks.get(x.via); a.list = a.list.filter((y) => y.id !== x.id); } else for (const [, , g] of keys) if (g?.asks) g.asks = g.asks.filter((y) => y.id !== x.id); if (op === 'accept') { sound.play('star'); toast(`You and ${x.name} are friends`, 'good'); read(true); } draw(); }; n.append(iconButton('check', 'Accept', () => go('accept')), iconButton('x', 'Decline', () => go('decline'))); box.append(n); } return out;
}
export function addFriend(p = f && ['steam', 'riot'].includes(f.view) ? f.view : 'roblox') {
  const box = el('<div class="fr-add"><div class="fr-how"></div><div class="fr-ask"></div><div class="fr-found"></div></div>'), found = $('.fr-found', box), HOW = { roblox: ['Their username or profile link', 'Search'], steam: ['Their friend code, profile link or profile name', 'Find'], riot: ['Their Riot ID, like Name#TAG', 'Send the request'] };
  let who = whose('roblox')[0] || '', turn = 0; sheet('Add a friend', box, { wide: false, acts: [{ label: 'Done', main: true }] });
  const status = (x) => ({ Friends: 'Friends already', RequestSent: 'You asked them', RequestReceived: 'They asked you' }[x.status] || '');
  const line = (x, act) => { const n = el(`<div class="fr-r s1"><span class="fr-f">${face({ name: x.displayName || x.name, img: x.head })}<i></i></span><span class="grow"><b class="cut">${esc(x.displayName || x.name)}</b><small class="cut">${esc(x.says || (p === 'roblox' ? '@' + x.name : ''))}</small></span></div>`); n.append(act); return n; };
  const look = async (q) => {
    const me = ++turn; if (!q) return; found.replaceChildren(el(`<p class="fr-w"><i class="spin"></i>${p === 'riot' ? 'Asking Riot' : 'Looking'}</p>`)); const m = await add(p, p === 'riot' ? 'add' : 'find', { q, id: who }); if (me !== turn || !box.isConnected) return;
    if (!m.ok) return found.replaceChildren(el(`<p class="note warn">${esc(signed(m))}</p>`)); if (p === 'riot') { sound.play('confirm'); return found.replaceChildren(el(`<p class="note">${esc(q)} has your request now.</p>`)); }
    const l = m.people || []; if (!l.length) return found.replaceChildren(el(`<p class="empty"><b>Nobody found</b>${p === 'steam' ? 'A friend code or their profile link always works.' : 'Check how it is written.'}</p>`));
    found.replaceChildren(...l.map((x) => {
      if (p === 'steam') return line(x, button('Add in Steam', () => { sound.play('confirm'); send('openUrl', { url: `steam://friends/add/${x.id}` }); toast('Steam asks you to confirm it'); }, { ic: 'plus' }));
      const s = status(x); if (s && x.status !== 'RequestReceived') return line(x, el(`<span class="dim">${s}</span>`));
      const b = button(s ? 'Accept' : 'Add', async () => { b.disabled = true; const r = await add('roblox', s ? 'accept' : 'add', { id: who, user: x.id }); if (r.ok) { sound.play('star'); b.replaceWith(el(`<span class="dim">${s ? 'Friends now' : 'Asked'}</span>`)); if (s) read(true); return; } b.disabled = false; if (r.check) { b.replaceWith(button('Add on roblox.com', () => web(page({ p: 'roblox', id: x.id })), { ic: 'globe' })); return toast('Roblox wants to check that it is you. Add them on their page.', 'bad'); } toast(signed(r), 'bad'); }, { ic: 'plus' }); return line(x, b);
    }));
  };
  const draw = () => {
    turn++; found.replaceChildren(); $('.fr-how', box).replaceChildren(choice(p, [['roblox', 'Roblox'], ['steam', 'Steam'], ['riot', 'Riot']], (v) => { p = v; draw(); }, 'Where'));
    const l = accounts.roblox(); if (p === 'roblox' && !l.length) return $('.fr-ask', box).replaceChildren(el('<p class="empty"><b>No Roblox account saved</b>Add one in Settings, Accounts first.</p>'));
    const at = el(`<label class="field">${icon('search')}<input placeholder="${HOW[p][0]}" spellcheck="false" autocomplete="off"></label>`), i = $('input', at), go = button(HOW[p][1], () => look(i.value.trim()), { main: true }); i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); look(i.value.trim()); } };
    const as = p === 'roblox' && l.length > 1 ? button(`As ${nameOf.roblox(l.find((a) => a.id === who) || l[0])}`, (b) => menu(b, l.map((a) => ({ label: nameOf.roblox(a), on: a.id === who, run: () => { who = a.id; draw(); } }))), { quiet: true, ic: 'user' }) : ''; $('.fr-ask', box).replaceChildren(at, go, ...(as ? [as] : [])); setTimeout(() => i.isConnected && i.focus(), 60);
  }; draw();
}

// ================================================================ Discord
function discord(body) {
  const box = el(`<div class="fr-dc"><div class="fr-stage"><div class="empty"><b>Opening Discord</b>This is Discord\u2019s own site. You sign in there yourself, and skyvaint does not read it.</div></div></div>`), at = $('.fr-stage', box), say = el('<span class="fr-mb num"></span>'), dc = (op, d) => send('discord', { op, ...d }); body.append(box);
  let key = '', shown = null, state = ''; const minutes = () => mine().dcClose || 5;
  const place = () => {
    const moving = at.closest('#place')?.matches('.arrive, .going'); let r = at.getBoundingClientRect(); if (moving) { let l = 0, t = 0; for (let e = at; e; e = e.offsetParent) { l += e.offsetLeft; t += e.offsetTop; } r = { left: l, top: t, width: at.offsetWidth, height: at.offsetHeight }; }
    const k = [r.left, r.top, r.width, r.height, devicePixelRatio].map(Math.round).join(); if (k !== key) { key = k; dc('bounds', { x: r.left, y: r.top, w: r.width, h: r.height }); } if (shown !== true && state !== 'put') { shown = true; dc('show', { on: true, closeAfter: minutes() }); }
  };
  const cover = () => dc('cover', { on: layers.length > 0 }), eye = new ResizeObserver(place); eye.observe(at); for (const ms of [60, 850, 1600]) setTimeout(() => at.isConnected && place(), ms); addEventListener('layers', cover); addEventListener('resize', place);
  offs.push(() => { eye.disconnect(); removeEventListener('layers', cover); removeEventListener('resize', place); dc('show', { on: false }); }, on('discord', (m) => { say.textContent = m.state === 'open' && m.mb ? `${m.mb} MB` : ''; say.title = 'What Discord\u2019s own process uses now'; }));
  f.right.append(say, button(`Closes ${minutes()} min after you leave`, (b) => menu(b, [1, 5, 15, 60].map((n) => ({ label: `After ${n === 1 ? 'a minute' : n + ' minutes'}`, sub: n === 1 ? 'Uses the least memory' : n === 60 ? 'Opens fastest' : '', on: minutes() === n, run: () => { mine().dcClose = n; save(); b.lastChild.textContent = `Closes ${n} min after you leave`; dc('show', { on: true, closeAfter: n }); } }))), { quiet: true, ic: 'clock' }), iconButton('reload', 'Load Discord again', () => dc('reload')),
    iconButton('power', 'Close Discord now and free its memory', () => { state = 'put'; dc('close'); const n = el('<div class="empty"><b>Discord is closed</b>It uses no memory now.<br></div>'); n.append(button('Open it', () => { state = ''; shown = null; place(); }, { ic: 'chat' })); at.replaceChildren(n); }));
}
