// The public servers of a Roblox place: how full, how they run, and which city they are in. Used by Roblox, by your own
// places in Games, and by "Who plays?" when you want to choose the server first.
//
// Roblox's public list does not say where a server is. The address a signed-in account is given for joining does, so the
// shell asks for it as one of your saved accounts (MainForm.Places.cs). Only the servers you can see are looked up, and
// each one once. An address that is not in the list below shows a dash: no guess.
import { ask } from './host.js';
import { send } from './host.js';
import { store, save } from './store.js';
import { servers } from './rbx.js';
import { sound } from './sound.js';
import { $, el, esc, choice, button, iconButton, menu, sheet, toast } from './ui.js';

// Roblox's address blocks (128.116.x) and the nearest big city. From the developer forum (topic 3094401), December 2026
// checked against how long each block takes to answer; one that did not fit (33, "London") is left out.
const CITIES = [['Seattle', 'US', 115], ['Los Angeles', 'US', 116, 1, 63], ['San Jose', 'US', 117], ['Dallas', 'US', 95], ['Chicago', 'US', 101, 48], ['Atlanta', 'US', 22, 99], ['Miami', 'US', 45, 127], ['Ashburn', 'US', 102, 53, 56], ['New York', 'US', 32],
  ['London', 'GB', 119], ['Amsterdam', 'NL', 21], ['Paris', 'FR', 4, 122, 13], ['Frankfurt', 'DE', 5, 44, 123], ['Warsaw', 'PL', 31, 124], ['Mumbai', 'IN', 104], ['Tokyo', 'JP', 55, 120], ['Singapore', 'SG', 50, 97, 46, 54], ['Hong Kong', 'HK', 30, 118], ['Sydney', 'AU', 51]];
const BLOCK = new Map(CITIES.flatMap(([city, land, ...n]) => n.map((x) => [x, { city, land }])));
export const cityOf = (ip) => { const m = /^128\.116\.(\d{1,3})\.\d{1,3}$/.exec(ip || ''); return (m && BLOCK.get(+m[1])) || null; };

const facts = new Map();    // server id -> { up: when it started, v: the place version it runs }
const known = new Map();   // server id -> { city, land } or null when Roblox gave no address we know
export const placeOf = (id) => known.get(id) || null;
// The account that asks: the first ticked one, or the first saved one.
const asker = () => { const r = store.cfg.roblox, l = r.accounts || []; return (l.find((a) => (r.selected || []).includes(a.id)) || l[0] || {}).id || ''; };
async function locate(place, ids) {
  const m = await ask('serverPlaces', { id: asker(), placeId: place, servers: ids }, { wait: 50000 });
  if (!m.ok) throw new Error(m.error === 'signed-out' ? 'That Roblox account needs signing in again.' : m.error || 'Roblox did not answer.');
  for (const s of m.items || []) { known.set(s.id, cityOf(s.ip)); facts.set(s.id, { up: s.up || 0, v: s.v || 0 }); } for (const i of ids) if (!known.has(i)) known.set(i, null);
}

// "3 h 20 min" since a server started, and whether it runs the newest version seen in this list.
const upFor = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} days`; };
export const linkTo = (place, id) => `roblox://experiences/start?placeId=${place}&gameInstanceId=${id}`;
const keep = () => ((store.own.roblox ||= {}).went ||= []), liked = () => (store.own.roblox ||= {}).city || '';
export function went(g, s) { if (!s?.id) return; const l = keep().filter((x) => x.id !== s.id); l.unshift({ id: s.id, u: g.u, p: g.p, name: g.name, city: s.where?.city || '', at: Date.now() }); store.own.roblox.went = l.slice(0, 40); save(); }

let order = 'most', city = '';
// g: { p: place id }. join(server) is what a press does; here() says whether the list is still wanted.
export async function serverList(pane, g, { here = () => pane.isConnected, join, verb = 'Join' }) {
  let next = '', all = [], busy = false, halt = '', seen = null; const queue = new Set(), rows = new Map(), can = !!asker(); city = '';
  const head = el('<div class="sv-bar"></div>'), box = el('<div class="sv-box" role="list"></div>'), more = button('More servers', () => load().catch(bad), { quiet: true }), note = el('<p class="note"></p>');
  const bad = (e) => { more.disabled = false; toast(e.message, 'bad'); }, where = button('Anywhere', (n) => places(n), { quiet: true, ic: 'globe' });
  const sorted = () => all.filter((s) => !city || placeOf(s.id)?.city === city).sort(order === 'ping' ? (a, b) => (a.ping ?? 1e4) - (b.ping ?? 1e4) : order === 'least' ? (a, b) => a.playing - b.playing : (a, b) => b.playing - a.playing);

  const at = (s) => { const c = known.get(s.id); return !can || (halt && !known.has(s.id)) ? '<span class="faint">\u2014</span>' : !known.has(s.id) ? '<i class="sv-dots" aria-label="Looking it up"><i></i><i></i><i></i></i>' : c ? `<b>${esc(c.city)}</b><small>${c.land}</small>` : '<span class="faint" title="Roblox gave no address that is on the list">\u2014</span>'; };
  const says = () => {
    const n = all.filter((s) => known.has(s.id)).length;
    note.textContent = `Ping and frames are what Roblox reports for the server, not for your connection. Full servers are left out. ${!can ? 'To see where each server is, save a Roblox account in Settings, Accounts.' : halt ? `Locations stopped: ${halt}` : `The city is the nearest big one to the server\u2019s address. ${n} of ${all.length} looked up.`}`;
    if (halt) { const b = button('Try again', () => { halt = ''; draw(); }, { quiet: true, ic: 'reload' }); note.append(' ', b); }
    $('.sv-say', where) ? $('.sv-say', where).textContent = city || 'Anywhere' : 0;
  };
  const extra = (s) => { const x = facts.get(s.id), top = Math.max(0, ...all.map((y) => facts.get(y.id)?.v || 0)); return x ? [x.up && `up for ${upFor(x.up)}`, x.v && (x.v < top ? `older version ${x.v}` : `version ${x.v}`)].filter(Boolean).join(', ') : ''; };
  const copy = (text, say) => { send('copyText', { text }); sound.play('pick'); toast(say); };
  const row = (s, i) => {
    const r = el(`<div class="sv-r" role="listitem" data-id="${esc(s.id)}" style="--v:${(s.playing / (s.max || 1)).toFixed(3)};--i:${Math.min(i, 14)}"><span class="sv-at">${at(s)}</span><span class="sv-fill"><i></i></span><b class="num">${s.playing}<small> of ${s.max}</small></b><span class="num ${s.ping == null ? 'faint' : s.ping < 120 ? 'good' : s.ping < 220 ? 'warn' : 'bad'}">${s.ping != null ? s.ping + ' ms' : '\u2014'}</span><span class="num dim sv-fps">${s.fps ? Math.round(s.fps) + ' fps' : '\u2014'}</span><small class="sv-up">${esc(extra(s))}</small></div>`);
    r.append(button(verb, () => join({ ...s, where: placeOf(s.id) }), { quiet: true, ic: verb === 'Join' ? 'play' : 'check' }), iconButton('dots', 'More about this server', (b) => menu(b, [{ icon: 'link', label: 'Copy a link to this server', sub: 'Whoever opens it joins this one, if there is room', run: () => copy(linkTo(g.p, s.id), 'Link copied') }, { icon: 'copy', label: 'Copy the server id', sub: s.id, run: () => copy(s.id, 'Server id copied') }, ...(extra(s) ? [{ label: `It is ${extra(s)}`, off: true }] : [])]))); return r;
  };
  function draw() {
    const l = sorted(); rows.clear(); seen?.disconnect();
    box.replaceChildren(...l.map((s, i) => { const r = row(s, i); rows.set(s.id, r); return r; }));
    if (!all.length) box.append(el('<p class="empty"><b>No public servers</b>Nobody is playing it in public right now, or Roblox does not list its servers.</p>'));
    else if (!l.length) box.append(el(`<p class="empty"><b>None in ${esc(city)} so far</b>${busy || queue.size ? 'Still looking at the others.' : 'Read more servers, or choose another place.'}</p>`));
    more.hidden = !next; says(); if (!can || halt) return;
    // Only what you can see is looked up; with a city chosen, all of them.
    if (city) { all.forEach((s) => known.has(s.id) || queue.add(s.id)); work(); return; }
    seen = new IntersectionObserver((es) => { for (const e of es) { const id = e.target.dataset.id; if (known.has(id)) continue; if (e.isIntersecting) queue.add(id); else queue.delete(id); } if (queue.size) setTimeout(work, 200); });
    for (const [id, r] of rows) if (!known.has(id)) seen.observe(r);
  }
  async function work() {
    if (busy || halt) return; busy = true;
    try {
      while (queue.size && here()) {
        const ids = [...queue].slice(0, 6); await locate(g.p, ids); ids.forEach((i) => queue.delete(i)); if (!here()) return;
        if (city) { const was = document.activeElement?.closest?.('.sv-r')?.dataset.id; draw(); rows.get(was)?.querySelector('button')?.focus({ preventScroll: true }); } else for (const i of ids) { const r = rows.get(i), s = all.find((x) => x.id === i); if (r && s) { $('.sv-at', r).innerHTML = at(s); $('.sv-up', r).textContent = extra(s); } }
        says();
      }
    } catch (e) { halt = e.message; queue.clear(); if (here()) draw(); } finally { busy = false; if (!here()) seen?.disconnect(); }
    if (city && here() && !halt && !sorted().length) draw();
  }
  function places(n) {
    if (!can) return toast('Save a Roblox account first: the city comes from its sign-in.'); const by = new Map(); for (const s of all) { const c = placeOf(s.id); if (c) by.set(c.city, { ...c, n: (by.get(c.city)?.n || 0) + 1 }); }
    const left = all.filter((s) => !known.has(s.id)).length, pick = (v) => { city = v; if (v) { (store.own.roblox ||= {}).city = v; save(); } sound.play('toggle'); draw(); };
    menu(n, [{ label: 'Anywhere', on: !city, run: () => pick('') }, ...[...by.values()].sort((a, b) => b.n - a.n).map((c) => ({ label: c.city, sub: `${c.land}, ${c.n} ${c.n === 1 ? 'server' : 'servers'}`, on: city === c.city, run: () => pick(c.city) })),
      ...(left ? ['-', { icon: 'search', label: `Look up the other ${left}`, sub: 'Takes a moment', run: () => { halt = ''; all.forEach((s) => known.has(s.id) || queue.add(s.id)); says(); work(); } }] : [])]);
  }
  const load = async (again) => {
    more.disabled = true; const d = await servers(g.p, { cursor: again ? '' : next, least: order === 'least' }); if (!here()) return; if (again) { all = []; queue.clear(); }
    next = d.next; const ids = new Set(all.map((x) => x.id)); all.push(...d.items.filter((x) => !ids.has(x.id))); more.disabled = false; draw();
  };
  // One press: a server in the city you picked last with the best ping, or the best ping of all; the emptiest; any at all.
  const quick = async (how) => {
    const room = all.filter((s) => s.playing < s.max), by = (k) => [...room].sort((a, b) => k(a) - k(b)); if (!room.length) return toast('No server with room was found', 'bad'); const take = (s) => (s ? join({ ...s, where: placeOf(s.id) }) : toast('No server with room was found', 'bad'));
    if (how === 'empty') return take(by((s) => s.playing)[0]); if (how === 'any') return take(room[Math.floor(Math.random() * room.length)]); const l = by((s) => s.ping ?? 1e4); if (how === 'ping' || !can) return take(l[0]);
    toast(`Looking for a server in ${liked()}`); for (let i = 0; i < Math.min(l.length, 48); i += 6) { const part = l.slice(i, i + 6), ask1 = part.filter((s) => !known.has(s.id)).map((s) => s.id); if (ask1.length) await locate(g.p, ask1); if (!here()) return; const s = part.find((x) => placeOf(x.id)?.city === liked()); if (s) { draw(); return take(s); } } draw(); toast(`None of the ${Math.min(l.length, 48)} looked at is in ${liked()}`, 'bad');
  };
  const pickOne = button('Choose for me', (b) => { const l = keep().filter((x) => x.p === g.p || x.u === g.u).slice(0, 6), home = store.own.roblox?.city; menu(b, [...(home && can ? [{ icon: 'globe', label: `Best in ${home}`, sub: 'The place you chose last', run: () => quick('home').catch(bad) }] : []), { icon: 'bolt', label: 'Best ping', run: () => quick('ping') }, { icon: 'user', label: 'The emptiest', run: () => quick('empty') }, { icon: 'swap', label: 'Any of them', run: () => quick('any') }, ...(l.length ? ['-', ...l.map((x) => ({ icon: 'clock', label: `Back to the one in ${x.city || 'an unknown place'}`, sub: `${new Date(x.at).toLocaleString('en', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}. Works while it still runs`, run: () => join({ id: x.id, where: x.city ? { city: x.city } : null }) }))] : [])]); }, { ic: 'bolt' });
  const say = where.lastChild; if (say?.nodeType === 3) { const t = el('<span class="sv-say">Anywhere</span>'); say.replaceWith(t); }
  head.append(choice(order, [['most', 'Fullest'], ['least', 'Emptiest'], ['ping', 'Best ping']], (v) => { const flip = (v === 'least') !== (order === 'least'); order = v; if (flip) load(true).catch(bad); else draw(); }, 'Order'), where, pickOne, iconButton('reload', 'Read the servers again', () => load(true).catch(bad)));
  await load(true); if (here()) { pane.replaceChildren(head, box, more, note); draw(); }
}

// Your private servers in one place, read as each account in turn: the ones it owns and the ones it may enter. `part` is
// called with everything known so far after each account. Kept for two minutes, so opening the question again is instant.
const kept = new Map(), nameOf = (id) => { const a = (store.cfg.roblox.accounts || []).find((x) => x.id === id) || {}; return a.alias || a.displayName || a.username || 'An account'; };
export async function readPrivate(place, ids, part, fresh) {
  const by = new Map(), wrong = [];
  for (const id of ids) {
    const k = `${id}|${place}`; let c = kept.get(k);
    if (fresh || !c || Date.now() - c.at > 120e3) {
      const m = await ask('privateServers', { id, placeId: place }, { wait: 60000 }).catch((e) => ({ ok: false, error: e.message }));
      if (m.ok) kept.set(k, (c = { at: Date.now(), items: m.items || [] })); else { c = null; wrong.push(`${nameOf(id)}: ${m.error === 'signed-out' ? 'needs signing in again' : m.error || 'no answer'}`); }
    }
    for (const s of c?.items || []) { const x = by.get(s.id) || { ...s, own: s.id, who: [] }; x.mine ||= s.mine; x.who.push(id); by.set(s.id, x); }
    if (part([...by.values()].sort((a, b) => b.mine - a.mine || b.playing - a.playing || a.name.localeCompare(b.name)), { done: id === ids.at(-1), wrong }) === false) return;
  }
}
export const privateSay = (s) => `${s.mine ? 'Yours' : s.owner ? `From ${s.owner}` : 'Shared with you'}${s.max ? `, ${s.playing} of ${s.max} in it` : ''}`;
// The same as a list with a Join on each, for the Game page.
export async function privateList(pane, g, { here = () => pane.isConnected, join }) {
  const l = store.cfg.roblox.accounts || [], sel = store.cfg.roblox.selected || [], ids = [...l].sort((a, b) => sel.includes(b.id) - sel.includes(a.id)).map((a) => a.id);
  if (!ids.length) return pane.replaceChildren(el('<p class="empty"><b>No Roblox account saved</b>Roblox only shows private servers to their owner and the people allowed in. Save an account in Settings, Accounts.</p>'));
  const load = (fresh) => readPrivate(g.p, ids, (items, { done, wrong }) => {
    if (!here()) return false; const bar = el('<div class="sv-bar"><span class="grow"></span></div>'), box = el('<div class="sv-box" role="list"></div>'); bar.append(iconButton('reload', 'Read them again', () => { pane.replaceChildren(el('<p class="sv-wait"><i class="spin"></i>Asking Roblox</p>')); load(true); }));
    box.append(...items.map((s, i) => { const r = el(`<div class="sv-r ps" role="listitem" style="--i:${Math.min(i, 14)}"><span class="grow"><b class="cut">${esc(s.name)}</b><small class="cut">${esc(privateSay(s))}. ${esc(s.who.map(nameOf).join(', '))}</small></span></div>`); r.append(button('Join', () => join(s), { quiet: true, ic: 'play' })); return r; }));
    if (done && !items.length) box.append(el(`<p class="empty"><b>No private servers here</b>${wrong.length ? '' : 'None of your saved accounts has one in this game.'}</p>`)); pane.replaceChildren(bar, box);
    if (!done) pane.append(el('<p class="sv-wait"><i class="spin"></i>Looking at your other accounts</p>')); if (wrong.length) pane.append(el(`<p class="note warn">${esc(wrong.join('. '))}.</p>`));
  }, fresh);
  await load();
}

// The same list in a window of its own. It closes when a server is chosen.
export function serverSheet(name, placeId, join, { verb = 'Join', text = '' } = {}) {
  const box = el('<div class="sv-sheet"><p class="sv-wait"><i class="spin"></i>Asking Roblox</p></div>');
  const l = sheet(name, box, { text, acts: [{ label: 'Close', quiet: true }] });
  const go = () => serverList(box, { p: placeId }, { verb, join: (s) => { l.close(); join(s); } }).catch((e) => { if (!box.isConnected) return; const n = el(`<div class="empty"><b>That did not work</b>${esc(e.message)}<br></div>`); n.append(button('Try again', go, { ic: 'reload' })); box.replaceChildren(n); });
  go(); return l;
}
// "Frankfurt, 12 of 30 players"
export const serverSay = (s) => [s.where?.city, s.max ? `${s.playing} of ${s.max} players` : ''].filter(Boolean).join(', ') || 'The server you chose';
