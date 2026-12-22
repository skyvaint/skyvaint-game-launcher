// Roblox's public data, in plain shapes. The shell does the reading (MainForm.Net.cs) and only from Roblox; nothing here
// needs a sign-in. Everything asked for a moment ago is answered from memory.
import { ask } from './host.js';
import { store, save, changed } from './store.js';

async function get(url, keep = 60, fresh = false) {
  const m = await ask('net', { url, keep, fresh }, { wait: 26000 }); if (!m.ok) throw new Error(m.error || 'Roblox did not answer.'); return m.data;
}
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const uniq = (a) => [...new Set(a.filter(Boolean))];

// ---- pictures: asked for in batches, kept while the page lives. A picture Roblox is still making is asked for again.
const pics = new Map();
async function thumbs(kind, ids, make) {
  const want = uniq(ids).filter((i) => !pics.has(kind + i));
  await Promise.all(chunks(want, 100).map(async (part) => {
    for (let tries = 0, left = part; left.length && tries < 3; tries++) {
      if (tries) await new Promise((ok) => setTimeout(ok, 1100)); let rows = []; try { rows = (await get(make(left), tries ? 2 : 1800, tries > 0)).data || []; } catch { return; }
      for (const r of rows) { const url = r.imageUrl || r.thumbnails?.[0]?.imageUrl; if (url) pics.set(kind + (r.targetId ?? r.universeId), url); }
      left = rows.filter((r) => r.state === 'Pending').map((r) => r.targetId);
    }
  }));
  return (id) => pics.get(kind + id) || '';
}
const TH = 'https://thumbnails.roblox.com/v1/';
export const icons = (ids) => thumbs('i', ids, (l) => `${TH}games/icons?universeIds=${l.join(',')}&size=150x150&format=Png&isCircular=false`);
export const wides = (ids) => thumbs('w', ids, (l) => `${TH}games/multiget/thumbnails?universeIds=${l.join(',')}&countPerUniverse=1&defaults=true&size=768x432&format=Png&isCircular=false`);
export const assetPics = (ids) => thumbs('a', ids, (l) => `${TH}assets?assetIds=${l.join(',')}&size=420x420&format=Png&isCircular=false`);
export const badgePics = (ids) => thumbs('b', ids, (l) => `${TH}badges/icons?badgeIds=${l.join(',')}&size=150x150&format=Png&isCircular=false`);
export const passPics = (ids) => thumbs('p', ids, (l) => `${TH}game-passes?gamePassIds=${l.join(',')}&size=150x150&format=Png&isCircular=false`);
export const placePics = (ids) => thumbs('l', ids, (l) => `${TH}places/gameicons?placeIds=${l.join(',')}&returnPolicy=PlaceHolder&size=150x150&format=Png&isCircular=false`);

// ---- games
const likes = (up, down) => (up + down ? (up / (up + down)) * 100 : null);
const short = (g) => ({ u: g.universeId, p: g.rootPlaceId, name: g.name || '', playing: g.playerCount ?? 0, like: likes(g.totalUpVotes || 0, g.totalDownVotes || 0), votes: (g.totalUpVotes || 0) + (g.totalDownVotes || 0), genre: g.genreL1 || '', age: (g.ageRecommendationDisplayName || '').replace('Maturity: ', '') });
export async function charts(fresh) {
  const d = await get('https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=skyvaint&device=computer&country=all', 120, fresh);
  return (d.sorts || []).filter((s) => s.games?.length).map((s) => ({ id: s.sortId, name: s.sortDisplayName || s.sortId, games: s.games.filter((g) => !g.isSponsored).map(short) }));
}
export async function search(q) {
  const d = await get(`https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(q)}&pageType=all&sessionId=skyvaint`, 300);
  return (d.searchResults || []).flatMap((g) => g.contents || []).filter((g) => g.universeId && g.rootPlaceId && !g.isSponsored).map(short);
}
// A link, a place id or a name, to a universe id.
export async function resolve(text) {
  const t = String(text).trim(), id = (t.match(/(?:games|experiences)\/(?:start\?placeId=)?(\d{3,})/i) || t.match(/placeId=(\d{3,})/i) || t.match(/^(\d{5,})$/) || [])[1]; if (!id) return null;
  const u = (await get(`https://apis.roblox.com/universes/v1/places/${id}/universe`, 86400)).universeId; if (u) return u;
  throw new Error('Roblox has no game under that id.');
}
export async function game(u, fresh) {
  const [d, v, t] = await Promise.all([get(`https://games.roblox.com/v1/games?universeIds=${u}`, 45, fresh), get(`https://games.roblox.com/v1/games/votes?universeIds=${u}`, 120, fresh).catch(() => null), get(`${TH}games/multiget/thumbnails?universeIds=${u}&countPerUniverse=10&defaults=true&size=768x432&format=Png&isCircular=false`, 1800).catch(() => null)]);
  const g = d.data?.[0]; if (!g) throw new Error('Roblox has no game under that id.'); const w = v?.data?.[0] || {}; const icon = (await icons([u]))(u);
  return { u: g.id, p: g.rootPlaceId, name: g.name, about: g.description || '', by: g.creator?.name || '', byType: g.creator?.type || '', byId: g.creator?.id, verified: !!g.creator?.hasVerifiedBadge, playing: g.playing ?? 0, visits: g.visits ?? 0, favs: g.favoritedCount ?? 0, max: g.maxPlayers, made: Date.parse(g.created), updated: Date.parse(g.updated), genre: [g.genre_l1, g.genre_l2].filter(Boolean).join(', ') || g.genre || '', price: g.price, up: w.upVotes || 0, down: w.downVotes || 0, like: likes(w.upVotes || 0, w.downVotes || 0), icon, pics: (t?.data?.[0]?.thumbnails || []).map((x) => x.imageUrl).filter(Boolean), at: Date.now() };
}
export async function servers(place, { cursor = '', least = false, full = false } = {}) {
  const d = await get(`https://games.roblox.com/v1/games/${place}/servers/Public?sortOrder=${least ? 'Asc' : 'Desc'}&limit=100&excludeFullGames=${!full}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, 8);
  return { next: d.nextPageCursor || '', items: (d.data || []).map((s) => ({ id: s.id, playing: s.playing ?? 0, max: s.maxPlayers, fps: s.fps, ping: s.ping })) };
}
export async function passes(u) {
  const d = await get(`https://apis.roblox.com/game-passes/v1/universes/${u}/game-passes?passView=Full&pageSize=100`, 600);
  return (d.gamePasses || []).map((p) => ({ id: p.id, name: p.displayName || p.name, about: p.displayDescription || '', price: p.isForSale ? p.price : null, made: Date.parse(p.created) || 0 }));
}
export async function badges(u, cursor = '') {
  const d = await get(`https://badges.roblox.com/v1/universes/${u}/badges?limit=100&sortOrder=Asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, 600);
  return { next: d.nextPageCursor || '', items: (d.data || []).map((b) => ({ id: b.id, name: b.displayName || b.name, about: b.displayDescription || b.description || '', on: b.enabled, won: b.statistics?.awardedCount ?? 0, day: b.statistics?.pastDayAwardedCount ?? 0, rate: b.statistics?.winRatePercentage ?? null })) };
}

export async function products(u) {
  const out = []; let c = ''; for (let i = 0; i < 4; i++) { const d = await get(`https://apis.roblox.com/developer-products/v2/universes/${u}/developerproducts?limit=100${c ? `&cursor=${encodeURIComponent(c)}` : ''}`, 600); out.push(...(d.developerProducts || [])); c = d.nextPageCursor || d.nextPageToken || ''; if (!c) break; }
  return out.map((p) => ({ id: p.DeveloperProductId, name: p.displayName || p.Name, about: p.displayDescription || p.Description || '', price: p.IsForSale ? p.PriceInRobux : null, made: Date.parse(p.Created) || 0, img: p.displayIcon || p.IconImageAssetId || 0 }));
}
export async function parts(u) { const d = await get(`https://develop.roblox.com/v1/universes/${u}/places?limit=100&sortOrder=Asc`, 600); return (d.data || []).map((p) => ({ id: p.id, name: p.name, about: p.description || '' })); }
export async function events(u) {
  const d = await get(`https://apis.roblox.com/virtual-events/v1/universes/${u}/virtual-events`, 300);
  return (d.data || []).filter((e) => e.eventStatus !== 'cancelled').map((e) => ({ id: e.id, name: e.displayTitle || e.title, sub: e.displaySubtitle || e.subtitle || '', about: e.displayDescription || e.description || '', from: Date.parse(e.eventTime?.startUtc) || 0, to: Date.parse(e.eventTime?.endUtc) || 0, pic: e.thumbnails?.[0]?.mediaId || 0 })).sort((a, b) => b.from - a.from);
}
// What only a signed-in account may read about itself (MainForm.Mine.cs): figures, purchases, which badges it has.
export const asWho = () => { const r = store.cfg.roblox, l = r.accounts || []; return l.find((a) => a.id === mine().as) || l.find((a) => (r.selected || []).includes(a.id)) || l[0] || null; };
export async function own(what, more = {}) { const a = asWho(); if (!a) throw new Error('Save a Roblox account in Settings, Accounts first.'); const m = await ask('robloxMine', { id: a.id, what, ...more }, { wait: 80000 }); if (!m.ok) throw new Error(m.error === 'signed-out' ? 'That Roblox account needs signing in again.' : m.error || 'Roblox did not answer.'); return m; }

// ---- the Creator Store: sounds, music, pictures, models. Two makers' sounds play for everybody, without a sign-in.
export const KINDS = { sound: [3, 'Sounds'], music: [3, 'Music'], picture: [13, 'Pictures'], model: [10, 'Models'], mesh: [40, 'Meshes'], plugin: [38, 'Plugins'] };
const FREE = { sound: 7462895450, music: 7462718749 };
export async function storeSearch(kind, q, { cursor = '', open = false, min = 0, max = 0, size = 30 } = {}) {
  const [type] = KINDS[kind], p = new URLSearchParams({ limit: size, keyword: q || '' });
  if (cursor) p.set('cursor', cursor); if (kind === 'sound') p.set('audioTypes', 'SoundEffect'); if (kind === 'music') p.set('audioTypes', 'Music'); if (min) p.set('minDuration', min); if (max) p.set('maxDuration', max);
  if (open && FREE[kind]) { p.set('creatorType', 1); p.set('creatorTargetId', FREE[kind]); }
  const d = await get(`https://apis.roblox.com/toolbox-service/v1/marketplace/${type}?${p}`, 600), ids = (d.data || []).map((x) => x.id);
  return { total: d.totalResults || 0, next: d.nextPageCursor || '', items: await details(ids) };
}
export async function details(ids) {
  const out = new Map(); await Promise.all(chunks(uniq(ids), 30).map(async (part) => { const d = await get(`https://apis.roblox.com/toolbox-service/v1/items/details?assetIds=${part.join(',')}`, 3600); for (const x of d.data || []) out.set(x.asset.id, asset(x)); }));
  return ids.map((i) => out.get(i)).filter(Boolean);
}
const asset = ({ asset: a, creator: c, voting: v }) => ({ id: a.id, type: a.typeId, name: a.name, about: a.description || '', secs: a.duration || 0, artist: a.audioDetails?.artist || '', album: a.audioDetails?.musicAlbum || '', genre: a.audioDetails?.musicGenre || a.audioDetails?.soundEffectCategory || '', tags: (a.audioDetails?.tags || []).slice(0, 6), scripts: !!a.hasScripts, by: c?.name || '', byId: c?.id, sure: !!c?.isVerifiedCreator, free: c?.id === FREE.sound || c?.id === FREE.music, votes: v?.voteCount || 0, like: v?.upVotePercent ?? null, updated: Date.parse(a.updatedUtc) || 0 });
// The sound itself: an address the page can play. Tried without a sign-in first, then with the account you chose.
export async function soundUrl(id) {
  const acc = store.own.roblox?.listenAs || (store.cfg.roblox.selected || [])[0] || (store.cfg.roblox.accounts || [])[0]?.id || '';
  const m = await ask('sound', { id, account: acc }, { wait: 40000 }); if (!m.ok) { const e = new Error(m.error || 'That sound could not be played.'); e.need = m.need; throw e; } return m.url;
}

// ---- news and how Roblox is doing
export async function forum(which, fresh) {
  const path = { news: 'updates/announcements/36', notes: 'updates/release-notes/62' }[which], d = await get(`https://devforum.roblox.com/c/${path}.json`, 600, fresh);
  return (d.topic_list?.topics || []).filter((t) => !t.pinned && !/^About the /.test(t.title)).map((t) => ({ id: t.id, title: t.title, at: Date.parse(t.created_at), views: t.views, likes: t.like_count, url: `https://devforum.roblox.com/t/${t.slug}/${t.id}`, pic: t.image_url ? (t.image_url.startsWith('//') ? 'https:' + t.image_url : t.image_url) : '' }));
}
export async function status(fresh) {
  const r = (await get('https://4277980205320394.hostedstatus.com/1.0/status/59db90dbcdeb2f04dadcf16d', 60, fresh)).result || {};
  return { ok: r.status_overall?.status_code === 100, say: r.status_overall?.status || 'Unknown', at: Date.parse(r.status_overall?.updated), parts: (r.status || []).map((s) => ({ name: s.name, ok: s.status_code === 100, say: s.status, inside: (s.containers || []).map((c) => ({ name: c.name, ok: c.status_code === 100, say: c.status })) })), incidents: (r.incidents || []).map((i) => ({ name: i.name, at: Date.parse(i.datetime_open), say: i.messages?.at(-1)?.details || '' })) };
}
export async function versions() {
  const one = async (k) => (await get(`https://clientsettingscdn.roblox.com/v2/client-version/${k}`, 600)).version, [player, studio] = await Promise.all([one('WindowsPlayer'), one('WindowsStudio64')]); return { player, studio };
}
let engine = null;
export function api() { return (engine ||= ask('rbxApi', {}, { wait: 120000 }).then(async (m) => { if (!m.ok) throw new Error(m.error || 'The API list could not be read.'); return (await fetch(m.url)).json(); }).catch((e) => { engine = null; throw e; })); }

// ---- doing something with a game
export const mine = () => (store.own.roblox ||= {});
export const follows = () => (mine().follow ||= []);
export const isFollowed = (u) => follows().some((x) => x.u === u);
export function follow(g, yes) { const l = follows(), i = l.findIndex((x) => x.u === g.u); if (yes && i < 0) l.unshift({ u: g.u, p: g.p, name: g.name, at: Date.now() }); else if (!yes && i >= 0) l.splice(i, 1); save(); changed('roblox'); }
export const placed = (p) => (store.cfg.roblox.places || []).some((x) => +x.placeId === +p);
export function addPlace(g) { if (placed(g.p)) return; (store.cfg.roblox.places ||= []).push({ placeId: g.p, name: g.name, icon: g.icon || '', thumb: g.pics?.[0] || '' }); save(); changed('games'); }
// The game as something launch.js can start: your own entry when it is with your places, a passing one when it is not.
export async function item(g) {
  const ref = (store.cfg.roblox.places || []).find((x) => +x.placeId === +g.p) || { placeId: g.p, universeId: g.u, name: g.name, icon: g.icon || (await icons([g.u]).catch(() => () => ''))(g.u), thumb: g.pics?.[0] || '' };
  return { key: 'p' + g.p, kind: 'place', ref, name: g.name, platform: 'roblox', icon: ref.icon || '', cover: ref.icon || '', wide: ref.thumb || ref.icon || '' };
}
