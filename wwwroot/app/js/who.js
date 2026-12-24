// Before a game starts: who plays it. Epic, Steam and Riot take one account (picking it starts the game). Roblox takes as
// many as you like, each with its own avatar, plus the server: any, one you choose from the list, or a private one. It asks every time by default;
// Settings → Games → "Ask which account" turns it off, and "Remember for this game" skips the question for one game.
import { on, send, ask } from './host.js';
import { store, save, changed } from './store.js';
import { accounts, PLATFORM, thumb, hue } from './library.js';
import { add as addAccount, about } from './accounts.js';
import { cap } from './input.js';
import { $, $$, el, esc, face, icon, layer, toast, toggle } from './ui.js';
import { sound } from './sound.js';
import { serverSheet, serverSay, readPrivate, privateSay } from './servers.js';

const STORES = ['epic', 'steam', 'riot', 'roblox'];
const raw = (p) => accounts[p]();
const mem = () => (store.own.games.remember ||= {});

// Version 4.1 asks every time. Someone who said "stop asking" in an older version is asked again once; the switch in
// Settings → Games still turns it off for good.
export function upgradeAsk() {
  const g = store.own.games, b = (store.cfg.behavior ||= {}); if (g.askV === 1) return;
  g.askV = 1; b.promptAccount = true; b.promptOne = true; save();
}

// The account kept for this game with "Remember for this game", in the shape choose() resolves to, or null.
function remembered(item) {
  const m = mem()[item.key]; if (!m) return null; const l = raw(item.platform);
  if (item.platform !== 'roblox') return l.some((a) => a.id === m.account) ? { account: m.account, remembered: true } : null;
  const ids = (m.ids || []).filter((x) => l.some((a) => a.id === x)); if (!ids.length) return null;
  if (item.kind === 'place') return { ids, server: item.ref.server || null, place: item.ref, remembered: true };
  const place = (store.cfg.roblox.places || []).find((p) => String(p.placeId) === String(m.where)) || null;
  return { ids, server: (place && place.server) || null, place, remembered: true };
}
export const remembers = (item) => !!(item && remembered(item));
export function forget(item) { if (mem()[item.key]) { delete mem()[item.key]; save(); changed('accounts'); } }
// Who a remembered game starts as, in words.
export function rememberedName(item) {
  const r = item && remembered(item); if (!r) return '';
  const name = (a) => (a ? a.displayName || a.username || a.name || a.login || '' : '');
  if (r.ids) { const first = raw('roblox').find((a) => a.id === r.ids[0]); return r.ids.length > 1 ? `${name(first)} +${r.ids.length - 1}` : name(first); }
  return name(raw(item.platform).find((a) => a.id === r.account));
}

// Is there anything to ask about this one?
export function asks(item) {
  if (!STORES.includes(item.platform) || !(item.kind === 'game' || item.kind === 'place')) return false;
  if (item.platform === 'roblox' && item.kind === 'game' && item.ref.target !== 'sv:roblox') return false; // Studio signs in by itself
  upgradeAsk();
  if (remembered(item)) return true;
  const b = store.cfg.behavior || {};
  if (b.promptAccount === false || document.visibilityState !== 'visible') return false;
  return raw(item.platform).length >= (b.promptOne === false ? 2 : 1);
}

// A private server is kept the way 3.x kept it: { code } or { share }. Text in, that out; undefined = not a link.
export function parseServer(text) {
  const t = String(text || '').trim(); if (!t) return null;
  const link = t.match(/privateServerLinkCode=([\w-]+)/i); if (link) return { code: link[1], placeId: +(t.match(/games\/(\d+)/) || [])[1] || 0 };
  if (/^https:\/\/(www\.)?roblox\.com\/share/i.test(t)) return { share: t };
  if (/^[\w-]{6,128}$/.test(t)) return { code: t };
  return undefined;
}
const serverText = (s, placeId) => (!s ? '' : typeof s === 'string' ? s : s.share || (s.code ? `https://www.roblox.com/games/${placeId || 0}?privateServerLinkCode=${s.code}` : ''));

// The outfits of each Roblox account, read once every few minutes.
const outfits = {}, waiting = {};
on('robloxOutfits', (m) => { if (m.ok) outfits[m.id] = { list: m.outfits || [], current: m.current || '', at: Date.now() }; (waiting[m.id] || []).forEach((f) => f(m)); delete waiting[m.id]; });
export function readOutfits(id, fresh) {
  const c = outfits[id]; if (c && !fresh && Date.now() - c.at < 5 * 60e3) return Promise.resolve({ ok: true, outfits: c.list, current: c.current });
  return new Promise((ok) => { (waiting[id] ||= []).push(ok); if (waiting[id].length === 1) send('robloxOutfits', { id }); setTimeout(() => { if (waiting[id]) { waiting[id].forEach((f) => f({ ok: false, error: 'Roblox took too long' })); delete waiting[id]; } }, 50000); });
}

// Puts each picked outfit on, one account at a time. A failed one keeps that account's avatar and says so.
export async function dress(ids, line) {
  for (const a of accounts.roblox().filter((x) => ids.includes(x.id) && x.outfit && x.outfit.id)) {
    line && line(`${a.displayName || a.username}: putting on ${a.outfit.name}`);
    const r = await ask('robloxWear', { id: a.id, outfitId: a.outfit.id }, { reply: 'robloxWorn', wait: 40000 }).catch((e) => ({ ok: false, error: e.message }));
    if (!r.ok) toast(`${a.displayName || a.username}: avatar not changed (${r.error === 'signed-out' ? 'needs signing in again' : r.error || 'failed'})`, 'bad');
  }
}

// The picker's own look lives in css/games.css, which may not be loaded yet when a game starts from somewhere else.
function styles() { if (!document.querySelector('link[href$="css/games.css"]')) document.head.append(el('<link rel="stylesheet" href="css/games.css">')); }
const initials = (n) => (String(n || '').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?');

// Shows the choice. Resolves to { account } for Epic, Steam and Riot, { ids, server, place, job } for Roblox (job is the public
// server to join, asked for or chosen here), or null when cancelled.
// A game kept with "Remember for this game" resolves at once, without showing anything.
export function choose(item, { job = null, own = null, must = false, follow = 0 } = {}) {
  const kept = !must && remembered(item);
  if (kept) { const n = rememberedName(item); if (n) toast(`${item.name}: as ${n}`, '', { label: 'Ask instead', run: () => forget(item) }); return Promise.resolve(job ? { ...kept, job, server: null } : kept); }
  styles();
  return new Promise((done) => {
    const p = item.platform, many = p === 'roblox', app0 = many && item.kind === 'game', places = app0 ? [...(store.cfg.roblox.places || [])].filter((x) => !x.hidden).sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0)) : [];
    let where = app0 ? (places.find((x) => String(x.placeId) === String(store.cfg.roblox.lastWhere)) || null) : null, g = app0 ? (where || {}) : item.ref, keep = false;
    const logo = item.icon || item.cover || '';
    const node = el(`<div class="veil who-veil gs-who"><div class="ask wide who-pick" role="dialog" aria-label="Who plays ${esc(item.name)}">
      <div class="who-top"><span class="who-logo" style="--h:${hue(item.name)}" aria-hidden="true">${logo ? `<img src="${esc(thumb(logo, 256))}" alt="" draggable="false">` : `<b>${esc(initials(item.name))}</b>`}</span>
        <div class="who-head"><p class="who-tag">${esc(PLATFORM[p] || '')}</p><h2>Who plays ${esc(item.name)}?</h2>
        <p>${many ? 'Pick one or more. Each one opens its own Roblox.' : p === 'steam' ? 'Steam signs in to that account first if it has to.' : `The game starts with that ${PLATFORM[p]} account.`}</p></div></div>
      <i class="who-beam" aria-hidden="true"></i>
      <div class="who-cards" role="${many ? 'group' : 'listbox'}"></div>
      ${app0 ? `<label class="who-where"><span>Where</span><span class="field"><select name="where"><option value="">Just open Roblox</option>${places.map((x) => `<option value="${esc(x.placeId)}" ${where === x ? 'selected' : ''}>${esc(x.name || 'Place ' + x.placeId)}</option>`).join('')}</select>${icon('down')}</span></label>` : ''}
      ${many ? `<div class="who-dress"></div>
      <div class="who-sv"><span>Server</span><div class="field"><b></b><span class="grow"></span><button class="btn quiet" data-sv-any>Any server</button><button class="btn quiet" data-sv>${icon('globe')}Choose a server</button></div></div>
      <div class="who-ps" hidden><span>Your private servers</span><div class="scroll who-pl" role="listbox" aria-label="Your private servers"></div></div>
      <label class="who-server"><span>Private server link</span><span class="field">${icon('link')}<input name="server" spellcheck="false" placeholder="Empty joins any server" value="${esc(serverText(g.server, g.placeId))}"></span><small>Paste a private server or share link from roblox.com. ${app0 || (store.cfg.roblox.places || []).includes(item.ref) ? 'It is kept for this place.' : ''}</small></label>` : ''}
      <div class="who-keep"><span><b>Remember for this game</b><small>Next time it starts with ${many ? 'these accounts' : 'this account'} without asking. Its options can forget it again.</small></span></div>
      <div class="acts">${many ? `<button class="btn main" data-go>${icon('play')}Play</button>` : ''}<button class="btn quiet" data-add>${icon('plus')}Add an account</button><button class="btn quiet" data-never>Stop asking</button><span class="grow"></span><button class="btn quiet" data-x>Cancel</button></div>
      <p class="who-keys"></p>
    </div></div>`);
    if (follow) node.classList.add('who-follow');
    const cards = $('.who-cards', node), dressBox = $('.who-dress', node), sw = toggle(false, (v) => { keep = v; }, 'Remember for this game');
    $('.who-keep', node).append(sw);
    const keys = () => { $('.who-keys', node).innerHTML = `<span>${cap('ok')}${many ? 'Tick' : 'Play as'}</span>${many ? `<span>${cap('menu')}Play</span>` : ''}<span>${cap('alt')}Remember</span><span>${cap('back')}Cancel</span>${raw(p).length > 1 ? '<span><kbd>1</kbd>…<kbd>9</kbd>Quick pick</span>' : ''}`; };
    let picked = many ? [...(store.cfg.roblox.selected || [])].filter((x) => raw('roblox').some((a) => a.id === x)) : [];
    if (many && !picked.length && raw('roblox')[0]) picked = [raw('roblox').reduce((a, b) => ((b.lastPlayed || 0) > (a.lastPlayed || 0) ? b : a)).id];
    const remember = (v) => {
      if (!keep || !v) return;
      mem()[item.key] = many ? { ids: v.ids.slice(), ...(app0 ? { where: where ? where.placeId : '' } : {}) } : { account: v.account }; save(); changed('accounts');
      toast(`${item.name} starts as ${rememberedName(item) || 'that account'} from now on`, 'good');
    };
    const finish = (v) => { l.onClose = null; remember(v); node.classList.add('out'); removeEventListener('device', keys); setTimeout(() => { l.close(); done(v); }, v ? 0 : 160); };

    // The one used last is marked, so the usual choice is one press away.
    const when = (r) => Math.max(r.lastUsed || 0, r.lastPlayed || 0, (p === 'epic' || p === 'riot') && (store.cfg[p].last || {})[item.ref.id] === r.id ? 1 : 0);
    const lastId = () => { let best = null, t = 0; for (const r of raw(p)) { const w = when(r); if (w > t) { t = w; best = r.id; } } return best; };

    const draw = (redress = true) => {
      const list = accounts.list(item), now = (accounts.of(item) || {}).id, last = lastId();
      cards.replaceChildren(...list.map((a, i) => {
        const r = raw(p).find((x) => x.id === a.id) || {}, on0 = many ? picked.includes(a.id) : a.id === now;
        const fit = many && r.outfit ? `<em class="who-fit">${r.outfit.thumb ? `<img src="${esc(r.outfit.thumb)}" alt="">` : ''}${esc(r.outfit.name)}</em>` : '';
        const b = el(`<button class="who-card ${on0 ? 'on' : ''} ${a.id === last ? 'last' : ''}" ${many ? `aria-pressed="${on0}"` : `role="option" aria-selected="${on0}"`} data-id="${esc(a.id)}" style="--i:${i}">
          ${i < 9 && list.length > 1 ? `<kbd class="who-n">${i + 1}</kbd>` : ''}${a.id === last ? '<em class="who-last">Last used</em>' : ''}
          <span class="who-face"><i class="who-ring" aria-hidden="true"></i>${face(a)}</span><b>${esc(a.name)}</b><small>${esc((!many && a.sub) || (about[p] && about[p](r)) || a.sub || '')}</small>${fit}${on0 ? `<i class="who-tick">${icon('check')}</i>` : ''}</button>`);
        b.onclick = () => {
          if (!many) { sound.play('confirm'); finish({ account: a.id }); return; }
          const k = picked.indexOf(a.id); if (k < 0) picked.push(a.id); else picked.splice(k, 1);
          sound.play('toggle'); draw(); $$('.who-card', cards)[i]?.focus({ preventScroll: true });
        };
        return b;
      }));
      if (!list.length) cards.append(el(`<p class="who-none">No ${esc(PLATFORM[p] || '')} account yet. Add one below${many ? ', or press Play to use the one Roblox itself is signed in to' : ''}.</p>`));
      if (many && redress) { dressing(); mine(); }
    };

    // One row of outfits under each ticked Roblox account. "As you are" keeps the avatar it wears now.
    const dressing = () => {
      const ids = picked.slice();
      dressBox.replaceChildren(...ids.map((id) => {
        const a = raw('roblox').find((x) => x.id === id); if (!a) return document.createTextNode('');
        const row = el(`<div class="who-row"><p class="who-row-head">${icon('user')}<b>${esc(a.displayName || a.username)}</b><span>Avatar</span><button class="who-re" title="Read the outfits again">${icon('reload')}</button></p><div class="who-fits"><span class="dim">Reading the outfits…</span></div></div>`);
        const box = $('.who-fits', row);
        const fill = (m) => {
          if (!m.ok) { box.innerHTML = `<span class="dim">${esc(m.error === 'signed-out' ? 'This account needs signing in again.' : 'Could not read the outfits: ' + (m.error || 'failed'))}</span>`; return; }
          const isOn = (o) => !!(a.outfit && String(a.outfit.id) === String(o.id));
          const tile = (o) => { const yes = o ? isOn(o) : !a.outfit, src = o ? o.thumb : m.current;
            const b = el(`<button class="who-outfit ${yes ? 'on' : ''}" aria-pressed="${yes}"><span class="who-body">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : face({ name: o ? o.name : 'A', img: '' })}</span><small>${esc(o ? o.name : 'As you are')}</small></button>`);
            b.onclick = () => { if (o) a.outfit = { id: o.id, name: o.name, thumb: o.thumb || '' }; else delete a.outfit; save(); sound.play('toggle'); fill(m); draw(false); };
            return b; };
          box.replaceChildren(tile(null), ...(m.outfits || []).map(tile));
          if (!(m.outfits || []).length) box.append(el('<span class="dim">No saved outfits. Make some on roblox.com: Avatar, then Create outfit.</span>'));
        };
        readOutfits(id).then(fill);
        $('.who-re', row).onclick = () => { box.innerHTML = '<span class="dim">Reading the outfits…</span>'; readOutfits(id, true).then(fill); };
        return row;
      }));
    };

    $('[data-x]', node).onclick = () => { sound.play('back'); finish(null); };
    $('[data-add]', node).onclick = () => { finish(null); ({ epic: () => addAccount.epic($('[data-add]', node)), riot: () => addAccount.riot($('[data-add]', node)), steam: () => addAccount.steam(), roblox: () => addAccount.roblox() })[p](); };
    $('[data-never]', node).onclick = () => { store.cfg.behavior.promptAccount = false; save(); changed('behavior'); toast('It won\'t ask again. Settings → Games turns it back on.'); sound.play('toggle'); finish(many ? { ids: picked, server: own ? { own: own.own } : !job && g.server && typeof g.server === 'object' ? g.server : null, place: app0 ? where : item.ref, job } : { account: (accounts.of(item) || {}).id }); };
    const input = $('input[name=server]', node), sel = $('select[name=where]', node);
    // Which server: any, or one picked from the list with its city. A private link and a public server rule each other out.
    const svRow = $('.who-sv', node), sv = () => {
      if (!svRow) return; svRow.hidden = !g.placeId; $('.who-server', node).hidden = !!job || !!own; $$('.who-p', node).forEach((n) => { const on = own?.own === n.dataset.id; n.classList.toggle('on', on); n.setAttribute('aria-selected', on); });
      $('b', svRow).textContent = job ? serverSay(job) : own ? `${own.name}, private` : input.value.trim() ? 'The private server below' : 'Any server'; $('[data-sv-any]', svRow).hidden = !job && !own;
    };
    // The private servers the ticked accounts may enter here, in a small list that scrolls. Pressing the chosen one lets it go.
    let askedFor = '', turn = 0;
    function mine() {
      const psBox = $('.who-ps', node), list = $('.who-pl', node); if (!psBox) return; const key = g.placeId ? `${g.placeId}|${picked.join()}` : ''; if (key === askedFor) return; askedFor = key; const now = ++turn;
      psBox.hidden = !g.placeId || !picked.length; if (psBox.hidden) { own = null; sv(); return; }
      list.innerHTML = '<p class="who-pw"><i class="spin"></i>Looking for them</p>';
      readPrivate(g.placeId, picked.slice(), (items, { done, wrong }) => {
        if (now !== turn || !node.isConnected) return false; if (done && own && !items.some((s) => s.own === own.own)) own = null;
        list.replaceChildren(...items.map((s, i) => { const b = el(`<button class="who-p" role="option" data-id="${esc(s.own)}" style="--i:${Math.min(i, 10)}">${icon('lock')}<span class="grow"><b class="cut">${esc(s.name)}</b><small class="cut">${esc(privateSay(s))}</small></span>${icon('check')}</button>`);
          b.onclick = () => { const off = own?.own === s.own; own = off ? null : s; if (own) { job = null; input.value = ''; } sound.play(off ? 'toggle' : 'pick'); sv(); const out = own ? picked.filter((x) => !s.who.includes(x)) : []; if (out.length) toast(`${out.length === 1 ? 'One ticked account' : `${out.length} ticked accounts`} may not be allowed into ${s.name}.`); }; return b; }));
        if (!done) list.append(el('<p class="who-pw"><i class="spin"></i>Looking at the next account</p>')); else if (!items.length && !wrong.length) list.append(el('<p class="who-pw">None in this game. Private servers you own or were let into show up here.</p>'));
        if (wrong.length) list.append(el(`<p class="who-pw bad">${esc(wrong.join('. '))}</p>`)); sv();
      });
    }
    if (svRow) {
      $('[data-sv]', svRow).onclick = () => { sound.play('confirm'); serverSheet(g.name || item.name, g.placeId, (s) => { job = s; own = null; sound.play('pick'); sv(); $('[data-go]', node).focus({ preventScroll: true }); }, { verb: 'Choose', text: 'Every account you ticked joins the server you choose.' }); };
      $('[data-sv-any]', svRow).onclick = () => { job = null; own = null; sound.play('toggle'); sv(); $('[data-sv]', svRow).focus({ preventScroll: true }); }; input.addEventListener('input', sv);
    }
    if (sel) {
      const sync = () => { where = places.find((x) => String(x.placeId) === sel.value) || null; g = where || {}; input.value = serverText(g.server, g.placeId); input.placeholder = where ? 'Empty joins any server' : 'Empty, or a private server link'; };
      sel.onchange = () => { job = null; own = null; sync(); sv(); mine(); sound.play('toggle'); }; sync();
    }
    sv();
    const go = $('[data-go]', node);
    if (go) go.onclick = () => {
      if (!picked.length && raw('roblox').length) { sound.play('error'); toast('Pick at least one account.', 'bad'); return; }
      const text = job || own ? '' : input.value.trim(), server = parseServer(text);
      if (server === undefined) { sound.play('error'); toast("That doesn't look like a private server link.", 'bad'); input.focus(); return; }
      let place = app0 ? where : item.ref;
      // A private server link names its place, so "Just open Roblox" plus a link still works.
      if (app0 && !place && server && server.placeId) place = places.find((x) => String(x.placeId) === String(server.placeId)) || { placeId: server.placeId, name: 'Private server' };
      if (!job && !own && place && place.placeId && (!app0 || place === where)) { if (server) place.server = server.share ? { share: server.share } : { code: server.code }; else delete place.server; }
      if (app0) store.cfg.roblox.lastWhere = where ? where.placeId : '';
      store.cfg.roblox.selected = picked.slice(); save(); changed('accounts');
      sound.play('confirm'); finish({ ids: picked.slice(), server: own ? { own: own.own } : server ? (server.share ? { share: server.share } : { code: server.code }) : null, place, job });
    };
    // 1 to 9 pick an account straight away (Roblox: tick it).
    node.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.target.matches('input, select, textarea')) return;
      const m = e.code.match(/^(?:Digit|Numpad)([1-9])$/); if (!m) return; const b = $$('.who-card', cards)[+m[1] - 1]; if (!b) return;
      e.preventDefault(); b.focus({ preventScroll: true }); b.click();
    });
    node.addEventListener('pointerdown', (e) => { if (e.target === node) { sound.play('back'); finish(null); } });
    const l = layer(node, { focus: false, action: (a) => {
      if (a === 'back') { sound.play('back'); finish(null); return true; }
      if (a === 'alt') { sw.click(); return true; }
      if (a === 'menu' && go) { go.click(); return true; }
      return false;
    }, onClose: () => done(null) });
    draw(); keys(); addEventListener('device', keys); sound.play('open');
    requestAnimationFrame(() => { node.classList.add('in'); ($('.who-card.last', cards) || $('.who-card.on', cards) || $('.who-card', cards) || go || $('[data-add]', node))?.focus({ preventScroll: true }); });
  });
}
