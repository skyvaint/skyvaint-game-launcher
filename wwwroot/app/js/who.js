// Before a game starts: who plays it. Epic and Steam take one account (picking it starts the game). Roblox takes as many
// as you like, each with its own avatar, plus the private server link for that place. Settings → Games → "Ask which
// account" turns it off, or makes it ask only when there is more than one account.
import { on, send, ask } from './host.js';
import { store, save, changed } from './store.js';
import { accounts, PLATFORM } from './library.js';
import { add as addAccount, about } from './accounts.js';
import { $, $$, el, esc, face, icon, layer, toast } from './ui.js';
import { sound } from './sound.js';

const STORES = ['epic', 'steam', 'roblox'];
const raw = (p) => accounts[p]();

// Is there anything to ask about this one?
export function asks(item) {
  const b = store.cfg.behavior || {};
  if (b.promptAccount === false || document.visibilityState !== 'visible') return false;
  if (!STORES.includes(item.platform) || !(item.kind === 'game' || item.kind === 'place')) return false;
  if (item.platform === 'roblox' && item.kind === 'game' && item.ref.target !== 'sv:roblox') return false; // Studio signs in by itself
  const n = raw(item.platform).length;
  return n >= (b.promptOne === false ? 2 : 1);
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
function readOutfits(id, fresh) {
  const c = outfits[id]; if (c && !fresh && Date.now() - c.at < 5 * 60e3) return Promise.resolve({ ok: true, outfits: c.list, current: c.current });
  return new Promise((ok) => { (waiting[id] ||= []).push(ok); if (waiting[id].length === 1) send('robloxOutfits', { id }); setTimeout(() => { if (waiting[id]) { waiting[id].forEach((f) => f({ ok: false, error: 'Roblox took too long' })); delete waiting[id]; } }, 30000); });
}

// Puts each picked outfit on, one account at a time. A failed one keeps that account's avatar and says so.
export async function dress(ids, line) {
  for (const a of accounts.roblox().filter((x) => ids.includes(x.id) && x.outfit && x.outfit.id)) {
    line && line(`${a.displayName || a.username}: putting on ${a.outfit.name}`);
    const r = await ask('robloxWear', { id: a.id, outfitId: a.outfit.id }, { reply: 'robloxWorn', wait: 40000 }).catch((e) => ({ ok: false, error: e.message }));
    if (!r.ok) toast(`${a.displayName || a.username}: avatar not changed (${r.error === 'signed-out' ? 'needs signing in again' : r.error || 'failed'})`, 'bad');
  }
}

// Shows the choice. Resolves to { account } for Epic and Steam, { ids, server } for Roblox, or null when cancelled.
export function choose(item) {
  return new Promise((done) => {
    const p = item.platform, many = p === 'roblox', app0 = many && item.kind === 'game', places = app0 ? [...(store.cfg.roblox.places || [])].filter((x) => !x.hidden).sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0)) : [];
    let where = app0 ? (places.find((x) => String(x.placeId) === String(store.cfg.roblox.lastWhere)) || null) : null, g = app0 ? (where || {}) : item.ref;
    const node = el(`<div class="veil who-veil"><div class="ask wide who-pick" role="dialog" aria-label="Who plays ${esc(item.name)}">
      <p class="who-tag">${esc(PLATFORM[p] || '')}</p><h2>Who plays ${esc(item.name)}?</h2>
      <p>${many ? 'Pick one or more. Each one opens its own Roblox.' : p === 'steam' ? 'Steam signs in to that account first if it has to.' : 'The game starts with that Epic account.'}</p>
      <div class="who-cards" role="${many ? 'group' : 'listbox'}"></div>
      ${app0 ? `<label class="who-where"><span>Where</span><span class="field"><select name="where"><option value="">Just open Roblox</option>${places.map((x) => `<option value="${esc(x.placeId)}" ${where === x ? 'selected' : ''}>${esc(x.name || 'Place ' + x.placeId)}</option>`).join('')}</select>${icon('down')}</span></label>` : ''}
      ${many ? `<div class="who-dress"></div>
      <label class="who-server"><span>Private server link</span><span class="field">${icon('link')}<input name="server" spellcheck="false" placeholder="Empty joins any server" value="${esc(serverText(g.server, g.placeId))}"></span><small>Paste a private server or share link from roblox.com. It is kept for this place.</small></label>` : ''}
      <div class="acts">${many ? `<button class="btn main" data-go>${icon('play')}Play</button>` : ''}<button class="btn quiet" data-add>${icon('plus')}Add an account</button><button class="btn quiet" data-never>Stop asking</button><span class="grow"></span><button class="btn quiet" data-x>Cancel</button></div>
    </div></div>`);
    const cards = $('.who-cards', node), dressBox = $('.who-dress', node);
    let picked = many ? [...(store.cfg.roblox.selected || [])].filter((x) => raw('roblox').some((a) => a.id === x)) : [];
    if (many && !picked.length && raw('roblox')[0]) picked = [raw('roblox')[0].id];
    const finish = (v) => { l.onClose = null; l.close(); done(v); };

    const draw = (redress = true) => {
      const list = accounts.list(item), now = (accounts.of(item) || {}).id;
      cards.replaceChildren(...list.map((a, i) => {
        const r = raw(p).find((x) => x.id === a.id) || {}, on0 = many ? picked.includes(a.id) : a.id === now;
        const fit = many && r.outfit ? `<em class="who-fit">${r.outfit.thumb ? `<img src="${esc(r.outfit.thumb)}" alt="">` : ''}${esc(r.outfit.name)}</em>` : '';
        const b = el(`<button class="who-card ${on0 ? 'on' : ''}" ${many ? `aria-pressed="${on0}"` : `role="option" aria-selected="${on0}"`} style="--i:${i}">
          <span class="who-face">${face(a)}</span><b>${esc(a.name)}</b><small>${esc((about[p] && about[p](r)) || a.sub || '')}</small>${fit}${on0 ? `<i class="who-tick">${icon('check')}</i>` : ''}</button>`);
        b.onclick = () => {
          if (!many) { sound.play('confirm'); finish({ account: a.id }); return; }
          const k = picked.indexOf(a.id); if (k < 0) picked.push(a.id); else picked.splice(k, 1);
          sound.play('toggle'); draw(); $$('.who-card', cards)[i]?.focus({ preventScroll: true });
        };
        return b;
      }));
      if (many && redress) dressing();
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
    $('[data-add]', node).onclick = () => { finish(null); ({ epic: () => addAccount.epic($('[data-add]', node)), steam: () => addAccount.steam(), roblox: () => addAccount.roblox() })[p](); };
    $('[data-never]', node).onclick = () => { store.cfg.behavior.promptAccount = false; save(); changed('behavior'); toast('It won\'t ask again. Settings → Games turns it back on.'); sound.play('toggle'); finish(many ? { ids: picked, server: (g.server && typeof g.server === 'object') ? g.server : null, place: app0 ? where : item.ref } : { account: (accounts.of(item) || {}).id }); };
    const input = $('input[name=server]', node), sel = $('select[name=where]', node);
    if (sel) {
      const sync = () => { where = places.find((x) => String(x.placeId) === sel.value) || null; g = where || {}; input.value = serverText(g.server, g.placeId); input.placeholder = where ? 'Empty joins any server' : 'Empty, or a private server link'; };
      sel.onchange = () => { sync(); sound.play('toggle'); }; sync();
    }
    const go = $('[data-go]', node);
    if (go) go.onclick = () => {
      if (!picked.length) { toast('Pick at least one account.', 'bad'); return; }
      const text = input.value.trim(), server = parseServer(text);
      if (server === undefined) { toast("That doesn't look like a private server link.", 'bad'); input.focus(); return; }
      let place = app0 ? where : item.ref;
      // A private server link names its place, so "Just open Roblox" plus a link still works.
      if (app0 && !place && server && server.placeId) place = places.find((x) => String(x.placeId) === String(server.placeId)) || { placeId: server.placeId, name: 'Private server' };
      if (place && place.placeId && (!app0 || place === where)) { if (server) place.server = server.share ? { share: server.share } : { code: server.code }; else delete place.server; }
      if (app0) store.cfg.roblox.lastWhere = where ? where.placeId : '';
      store.cfg.roblox.selected = picked.slice(); save(); changed('accounts');
      sound.play('confirm'); finish({ ids: picked.slice(), server: server ? (server.share ? { share: server.share } : { code: server.code }) : null, place });
    };
    node.addEventListener('pointerdown', (e) => { if (e.target === node) finish(null); });
    const l = layer(node, { focus: false, action: (a) => { if (a !== 'back') return false; sound.play('back'); finish(null); return true; }, onClose: () => done(null) });
    draw(); sound.play('open');
    requestAnimationFrame(() => ($('.who-card.on', cards) || $('.who-card', cards))?.focus({ preventScroll: true }));
  });
}
