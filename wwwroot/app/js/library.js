// One list of everything that can be started: your games, apps and sites, and Roblox places. It reads the settings file
// (the same shape 3.x uses, so both versions stay in step) and what the scan found on this PC.
import { on, send, native } from './host.js';
import { store, save, changed, watch, id } from './store.js';
import { fmt, esc } from './ui.js';

export const PLATFORM = { steam: 'Steam', epic: 'Epic', riot: 'Riot', roblox: 'Roblox', emu: 'Emulator', ubisoft: 'Ubisoft', ea: 'EA', gog: 'GOG', custom: 'Added by you' };
const MEDIA = 'https://media.skyvaint.example/', THUMB = 'https://thumb.skyvaint.example/';
// Small copies of big pictures: the app makes them once, so a shelf of covers costs little memory.
export const thumb = (u, w) => (native && u && u.startsWith(MEDIA) && !/\.(mp4|webm|gif|svg)(\?|$)/i.test(u) ? `${THUMB}${w}/${u.slice(MEDIA.length).split('?')[0]}` : u || '');
export const isVideo = (u) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(u || '');

let byScan = new Map();
const reindex = () => { byScan = new Map(store.scan.map((s) => [s.scanId, s])); };
export const scanOf = (g) => byScan.get(g.scanId);
export const installed = (g) => { const s = scanOf(g); return s ? s.installed !== false : true; };
export const art = (g, key) => ((store.cfg.art || {})[g.id] || {})[key] || g[key] || (scanOf(g) || {})[key] || '';
export const playtime = (gid) => (store.stats[gid] || {}).seconds || 0;
// The playtime of a running game counts on by itself, every second, wherever it is on screen (<span data-pt="id">).
// Pointing at a game asks the shell for the exact number, so what you see is never minutes old.
export const playedNow = (gid) => playtime(gid) + (store.running.has(gid) ? Math.min(150, Math.max(0, (Date.now() - store.statsAt) / 1000)) : 0);
export const timeOf = (x) => (x.on && x.kind === 'game' ? `<span class="pt" data-pt="${esc(x.key)}">${fmt.live(playedNow(x.key))}</span>` : esc(fmt.hours(x.seconds)));
const count = () => { if (document.hidden || !store.running.size) return; for (const n of document.querySelectorAll('[data-pt]')) { const t = fmt.live(playedNow(n.dataset.pt)); if (n.textContent !== t) n.textContent = t; } };
setInterval(count, 1000); on('stats', count);
let asked = 0; const fresh = (e) => { if (store.running.size && Date.now() - asked > 2000 && e.target.closest?.('[data-pt], [data-key], [data-k], .gs-det, .sheet')) { asked = Date.now(); send('statsNow'); } };
addEventListener('pointerover', fresh, { passive: true }); addEventListener('focusin', fresh);

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const hue = (s) => hash(s) % 360;

const known = (s) => store.cfg.games.some((g) => g.scanId === s.scanId || (s.target && g.target === s.target && (g.args || '') === (s.args || '')));
function fromScan(s) { const { installed: _i, owners, ...rest } = s; return { id: s.scanId, args: '', tagline: '', cover: '', hero: '', icon: '', ...rest }; }

// Each store's games come in once, the first time the scan sees any, and once more for each new Steam account: games you
// take off the shelf stay off.
function bringIn() {
  const c = store.cfg, done = (c.imported.steamAccounts ||= []); let n = 0;
  const take = (l) => { for (const s of [...l.filter((x) => x.installed !== false), ...l.filter((x) => x.installed === false)]) if (!known(s)) { c.games.push(fromScan(s)); n++; } };
  for (const k of ['roblox', 'epic', 'steam', 'riot', 'emu']) { const f = store.scan.filter((s) => s.platform === k); if (c.imported[k] || !f.length) continue; take(f); c.imported[k] = true; }
  for (const o of new Set(store.scan.flatMap((s) => (s.platform === 'steam' && s.owners) || []))) if (!done.includes(o)) { take(store.scan.filter((s) => s.platform === 'steam' && (s.owners || []).includes(o))); done.push(o); }
  if (n) save(); return n;
}

export const library = {
  added: 0,
  ready() { reindex(); this.added = bringIn(); },

  games: () => store.cfg.games,
  game: (gid) => store.cfg.games.find((g) => g.id === gid),
  places: () => store.cfg.roblox.places || [],
  apps: () => ((store.cfg.nexus && store.cfg.nexus.items) || []).filter((i) => i.kind !== 'home' && i.kind !== 'game').concat(store.cfg.skyvaint.games.apps || []),
  unseen: () => store.scan.filter((s) => !known(s)),

  // Everything in one shape. `ref` is the entry in the settings file it came from.
  all() {
    const fav = new Set(store.own.games.fav), out = [];
    for (const g of store.cfg.games) {
      const st = store.stats[g.id] || {};
      out.push({ key: g.id, kind: 'game', ref: g, name: g.name, platform: g.platform || 'custom', cover: art(g, 'cover') || art(g, 'hero'), wide: art(g, 'hero') || art(g, 'cover'), icon: art(g, 'icon'), last: st.lastPlayed || 0, seconds: st.seconds || 0, on: store.running.has(g.id), installed: installed(g), hidden: !!g.hidden, fav: fav.has(g.id) });
    }
    for (const p of this.places()) out.push({ key: 'p' + p.placeId, kind: 'place', ref: p, name: p.name || 'Roblox place', platform: 'roblox', cover: p.icon || '', wide: p.thumb || p.icon || '', icon: p.icon || '', last: p.lastPlayed || 0, seconds: p.seconds || 0, on: false, installed: true, hidden: !!p.hidden, fav: fav.has('p' + p.placeId) });
    for (const a of this.apps()) out.push({ key: a.id, kind: a.kind === 'url' ? 'site' : 'app', ref: a, name: a.name, platform: a.kind === 'url' ? 'site' : 'app', cover: a.icon || '', wide: '', icon: a.icon || '', last: a.lastUsed || 0, seconds: 0, on: false, installed: true, hidden: !!a.hidden, fav: fav.has(a.id) });
    return out;
  },

  recent(n = 6) { return this.all().filter((x) => x.last && !x.hidden && (x.kind === 'game' || x.kind === 'place')).sort((a, b) => b.last - a.last).slice(0, n); },

  // The order on the shelf: what is running, then yours, then by the chosen way of sorting.
  sorted(list, how = store.own.games.sort) {
    const pos = new Map(store.own.games.order.map((k, i) => [k, i])), at = (x) => pos.get(x.key) ?? 1e6;
    const by = { mine: (a, b) => b.fav - a.fav || at(a) - at(b) || b.last - a.last || a.name.localeCompare(b.name), recent: (a, b) => b.last - a.last || a.name.localeCompare(b.name), time: (a, b) => b.seconds - a.seconds || b.last - a.last, name: (a, b) => a.name.localeCompare(b.name) };
    return [...list].sort((a, b) => b.on - a.on || (by[how] || by.mine)(a, b));
  },

  setArt(g, key, url) { const all = (store.cfg.art ||= {}), mine = (all[g.id] ||= {}); if (url) mine[key] = url; else delete mine[key]; if (!Object.keys(mine).length) delete all[g.id]; save(); changed('games'); },
  favourite(key, yes) { const f = store.own.games.fav, i = f.indexOf(key); if (yes && i < 0) f.push(key); else if (!yes && i >= 0) f.splice(i, 1); save(); changed('games'); },
  addFound(list) { for (const s of list) store.cfg.games.push(fromScan(s)); save(); changed('games'); },
  add(game) { const g = { id: 'my_' + id(), scanId: '-', platform: 'custom', args: '', cover: '', hero: '', icon: '', ...game }; store.cfg.games.push(g); save(); changed('games'); return g; },
  remove(item) {
    const c = store.cfg, drop = (l) => { const i = l.indexOf(item.ref); if (i >= 0) l.splice(i, 1); };
    if (item.kind === 'game') drop(c.games); else if (item.kind === 'place') drop(c.roblox.places); else { drop(c.nexus?.items || []); drop(store.own.games.apps || []); }
    save(); changed('games');
  },
  // Hours per game, 0..1, for the towers of the startup.
  towers() { const l = store.cfg.games.map((g) => playtime(g.id)).sort((a, b) => b - a).slice(0, 24), top = l[0] || 1; return Array.from({ length: 24 }, (_, i) => Math.sqrt((l[i] || 0) / top)); },
};

on('scan', () => { reindex(); const n = bringIn(); if (n) library.added = n; changed('games'); });
watch('stats', () => changed('games')); watch('running', () => changed('games'));

// ---- who is signed in where
export const accounts = {
  // The shell calls the id steamId and the shown name persona; everything on the page says id and name.
  steam: () => ((store.steam && store.steam.accounts) || []).map((a) => { if (!a.id && a.steamId) { a.id = a.steamId; a.login = a.name; a.name = a.persona || a.name; } return a; }),
  epic: () => store.cfg.epic.accounts || [],
  riot: () => store.cfg.riot.accounts || [],
  roblox: () => store.cfg.roblox.accounts || [],
  // The account a game will start with, in one shape, or null when there is nothing to choose from.
  of(item) {
    const g = item.ref;
    if (item.platform === 'steam') { const l = this.steam(), a = l.find((x) => x.id === store.steam.active || x.id === store.steam.signedIn) || l[0]; return a ? { id: a.id, name: a.name || a.login, img: a.avatar || '' } : null; }
    if (item.platform === 'epic' || item.platform === 'riot') { const k = item.platform, l = this[k](), a = l.find((x) => x.id === (store.cfg[k].last || {})[g.id]) || l.find((x) => x.id === (store[k] || {}).active) || l[0]; return a ? { id: a.id, name: a.name, img: a.avatar || '' } : null; }
    if (item.platform === 'roblox' && item.kind !== 'app') { const l = this.roblox(), sel = store.cfg.roblox.selected || [], a = l.find((x) => sel.includes(x.id)) || l[0]; return a ? { id: a.id, name: a.displayName || a.username, img: a.head || '', more: Math.max(0, sel.length - 1) } : null; }
    return null;
  },
  list(item) {
    if (item.platform === 'steam') return this.steam().map((a) => ({ id: a.id, name: a.name || a.login, img: a.avatar || '', on: a.id === (store.steam.active || store.steam.signedIn) }));
    if (item.platform === 'epic' || item.platform === 'riot') return this[item.platform]().map((a) => ({ id: a.id, name: a.name, img: a.avatar || '', on: a.id === (this.of(item) || {}).id }));
    if (item.platform === 'roblox') return this.roblox().map((a) => ({ id: a.id, name: a.displayName || a.username, sub: '@' + a.username, img: a.head || '', on: (store.cfg.roblox.selected || []).includes(a.id) }));
    return [];
  },
  choose(item, aid) {
    if (item.platform === 'epic' || item.platform === 'riot') { store.cfg[item.platform].last[item.ref.id] = aid; save(); changed('accounts'); }
    else if (item.platform === 'steam') send('steamSwitch', { id: aid });
    else if (item.platform === 'roblox') { const s = (store.cfg.roblox.selected ||= []), i = s.indexOf(aid); if (i < 0) s.push(aid); else if (s.length > 1) s.splice(i, 1); save(); changed('accounts'); }
  },
};
