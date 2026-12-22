// Roblox, Avatar: you as Roblox shows you, with everything you wear, your saved outfits, the things you own and how you are
// built. Every change is made on Roblox as the account at the top, the moment you press for it (MainForm.Avatar.cs), and the
// last one can be put back. Nothing can be bought here.
import { app } from '../main.js';
import { ask } from '../host.js';
import { store, save } from '../store.js';
import { sound } from '../sound.js';
import * as R from '../rbx.js';
import { readOutfits } from '../who.js';
import { $, $$, el, esc, icon, face, menu, question, toast, button, iconButton, choice, slider, debounce, picker } from '../ui.js';

// What can be put on: Roblox's number of the kind, its name, how many at once, and where it lies over other 3D clothes.
const KINDS = [[41, 'Hair', 5], [8, 'Hats', 3], [42, 'Face accessories', 1], [18, 'Faces', 1], [79, 'Heads', 1], [43, 'Neck', 1], [44, 'Shoulders', 1], [45, 'Front', 1], [46, 'Back', 1], [47, 'Waist', 1], [11, 'Shirts', 1], [12, 'Pants', 1], [2, 'T-shirts', 1], [65, '3D shirts', 1, 7], [64, '3D T-shirts', 1, 6], [68, '3D sweaters', 1, 9], [67, '3D jackets', 1, 10], [66, '3D pants', 1, 4], [69, '3D shorts', 1, 5], [72, 'Skirts and dresses', 1, 8], [70, 'Left shoes', 1, 3], [71, 'Right shoes', 1, 3]];
const BUILD = [['height', 'Height', 0.9, 1.05], ['width', 'Width', 0.7, 1], ['head', 'Head', 0.95, 1], ['bodyType', 'Body type', 0, 1], ['proportion', 'Proportions', 0, 1]];
const SKIN = ['#f2d3bd', '#eab892', '#d7a274', '#bc8a5f', '#a0724a', '#7c5c46', '#5a4c42', '#3b2a22', '#f8f8f8', '#a3a2a5', '#635f62', '#111111', '#c4281c', '#ff8a2b', '#f5cd30', '#4b974b', '#0d69ac', '#6b327c'];
let sheets = null, tab = 'fits', kind = 41;
const css = () => (sheets ||= new Promise((ok) => { const l = el('<link rel="stylesheet" href="css/avatar.css">'); l.onload = l.onerror = ok; document.head.append(l); }));
const nameOf = (a) => a.alias || a.displayName || a.username || 'An account', kept = {}; // account id -> what Roblox last said

export async function avatar(body, { f, here, web, waiting, wrong }) {
  await css(); if (!here()) return; const who = R.asWho();
  if (!who) { const n = el('<div class="empty"><b>No Roblox account saved</b>Save one and its avatar and outfits are here.<br></div>'); n.append(button('Open Accounts', () => app.go('settings', 'accounts'), { ic: 'user' })); return body.append(n); }
  const box = el(`<div class="av"><section class="av-s"><div class="av-fig"><i class="av-ring"></i><i class="av-ring two"></i><span class="av-orb"></span><span class="av-orb b"></span><span class="av-orb c"></span><div class="av-me"></div></div><h2 class="av-n">${esc(nameOf(who))}</h2><p class="av-say dim"></p><div class="av-acts"></div></section><section class="av-r"><div class="av-tabs"></div><div class="scroll av-body"></div></section></div>`), me = $('.av-me', box), say = $('.av-say', box), pane = $('.av-body', box);
  const l = store.cfg.roblox.accounts || []; f.right.append(button(nameOf(who), (b) => menu(b, l.map((a) => ({ label: nameOf(a), sub: a.username ? '@' + a.username : '', on: a.id === who.id, run: () => { R.mine().as = a.id; save(); f.show('avatar'); } }))), { quiet: true, ic: 'user' }), iconButton('reload', 'Read it again', () => { delete kept[who.id]; readOutfits(who.id, true); f.show('avatar'); }));
  body.append(box); let d = kept[who.id], last = null, busy = false;
  const call = async (op, x = {}) => { const m = await ask('robloxAvatar', { id: who.id, op, ...x }, { wait: 70000 }); if (!m.ok) throw new Error(m.error === 'signed-out' ? 'This account needs signing in again, in Settings, Accounts.' : m.error || 'Roblox did not answer.'); return m; };

  // ---- the figure
  const show = () => {
    const src = d?.pic || ''; if (src && $('img', me)?.getAttribute('src') !== src) { const n = el(`<img src="${esc(src)}" alt="${esc(nameOf(who))}" draggable="false">`); n.onload = () => { for (const o of [...me.children]) if (o !== n) o.remove(); n.classList.add('in'); }; me.append(n); } else if (!src) me.innerHTML = d ? face({ name: nameOf(who), img: who.head }) : '';
    say.textContent = busy ? 'Roblox is dressing you' : d ? `${d.assets.length} ${d.assets.length === 1 ? 'thing' : 'things'} on, ${d.rig || 'R15'} body` : 'Asking Roblox'; box.classList.toggle('busy', busy || !d);
    const b = button('Put back', () => { const w = last; last = null; change('wear', { assets: w }, 'As it was', false); }, { quiet: true, ic: 'undo' }); b.hidden = !last; b.disabled = busy; const s = button('Save as an outfit', keep, { ic: 'star' }); s.disabled = busy || !d; $('.av-acts', box).replaceChildren(b, s);
  };
  // One change at a time. What Roblox answers is what is shown, never what was hoped for.
  async function change(op, x, done, undo = true) {
    if (busy) return toast('One change at a time'); busy = true; const was = d?.assets.map(({ id, meta }) => ({ id, meta })); show();
    try { const m = await call(op, x); if (undo && op === 'wear') last = was; d = kept[who.id] = m; toast(m.warn || done, m.warn ? '' : 'good'); if (!m.warn) sound.play('confirm'); } catch (e) { toast(e.message, 'bad'); } finally { busy = false; } if (here()) { show(); draw(); }
  }
  async function keep() { const v = await question({ title: 'Save what you wear', text: 'It becomes an outfit in your Roblox account, on every device.', fields: [{ key: 'n', label: 'Its name', need: true }], ok: 'Save it' }); if (!v || !here()) return; try { await call('save', { name: v.n }); toast(`${v.n} is saved`, 'good'); sound.play('star'); await readOutfits(who.id, true); if (here() && tab === 'fits') draw(); } catch (e) { toast(e.message, 'bad'); } }

  // ---- the right side
  const card = (name, sub, src, run, cls = '') => { const b = el(`<button class="av-c ${cls}" title="${esc(name)}"><span>${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : icon('user')}</span><b class="cut">${esc(name)}</b><small class="cut">${esc(sub || '')}</small></button>`); b.onclick = run; return b; };
  const pics = async (grid, ids) => { const at = await R.assetPics(ids).catch(() => () => ''); if (!here()) return; for (const n of $$('[data-a]', grid)) { const s = at(+n.dataset.a); if (s) $('span', n).innerHTML = `<img src="${esc(s)}" alt="" loading="lazy">`; } };
  const views = {
    async fits(now) {
      pane.replaceChildren(waiting('Reading your outfits')); const m = await readOutfits(who.id); if (!now()) return; if (!m.ok) return pane.replaceChildren(wrong(m.error === 'signed-out' ? 'This account needs signing in again, in Settings, Accounts.' : m.error || 'Roblox did not answer.', draw));
      const g = el('<div class="av-g big"></div>'); for (const o of m.outfits || []) g.append(card(o.name, 'Put it on', o.thumb, () => fit(o))); pane.replaceChildren((m.outfits || []).length ? g : el('<p class="empty"><b>No outfits yet</b>Dress up, then press Save as an outfit.</p>'));
    },
    on() {
      if (!d) return pane.replaceChildren(waiting()); const by = new Map(); for (const a of d.assets) { const k = (KINDS.find((x) => x[0] === a.kindId) || [])[1] || (/Animation/.test(a.kind) ? 'Movement' : /Arm|Leg|Torso/.test(a.kind) ? 'Body' : a.kind || 'Other'); by.set(k, [...(by.get(k) || []), a]); }
      const out = []; for (const [k, l] of by) { const g = el('<div class="av-g"></div>'); for (const a of l) { const n = card(a.name, 'Take it off', '', () => change('wear', { assets: d.assets.filter((x) => x.id !== a.id).map(({ id, meta }) => ({ id, meta })) }, `${a.name} is off`)); n.dataset.a = a.id; n.oncontextmenu = (e) => { e.preventDefault(); menu(n, [{ icon: 'globe', label: 'Its page on Roblox', run: () => web(`https://www.roblox.com/catalog/${a.id}`) }]); }; g.append(n); } out.push(el(`<h3 class="rb-h">${esc(k)}</h3>`), g); }
      pane.replaceChildren(...(out.length ? out : [el('<p class="empty"><b>Nothing on</b>Pick something under Your things.</p>')])); pics(pane, d.assets.map((a) => a.id));
    },
    async things(now) {
      const k = KINDS.find((x) => x[0] === kind), g = el('<div class="av-g"></div>'), top = el('<div class="av-top"></div>'), foot = el('<div class="av-foot"></div>'); top.append(picker(kind, KINDS.map((x) => [x[0], x[1]]), (v) => { kind = +v; draw(); }, 'What to look through'), button('More on Roblox', () => web('https://www.roblox.com/catalog'), { quiet: true, ic: 'globe', tip: 'The Marketplace, in the Browser' })); pane.replaceChildren(top, g, foot);
      const more = async (cursor) => {
        foot.replaceChildren(waiting('Looking through your things')); try {
          const m = await call('items', { kind, cursor }); if (!now()) return; const on = new Set((d?.assets || []).map((a) => a.id));
          for (const a of m.items) { const yes = on.has(a.id), n = card(a.name, yes ? 'On you' : 'Put it on', '', () => (yes ? change('wear', { assets: d.assets.filter((x) => x.id !== a.id).map(({ id, meta }) => ({ id, meta })) }, `${a.name} is off`) : wear(a, k)), yes ? 'on' : ''); n.dataset.a = a.id; g.append(n); }
          foot.replaceChildren(...(m.next ? [button('Show more', () => more(m.next), { ic: 'down' })] : [])); if (!g.children.length) foot.replaceChildren(el(`<p class="empty"><b>No ${esc(k[1].toLowerCase())}</b>This account owns none.</p>`)); pics(g, m.items.map((a) => a.id));
        } catch (e) { if (now()) foot.replaceChildren(wrong(e, () => more(cursor))); }
      }; more('');
    },
    body() {
      if (!d) return pane.replaceChildren(waiting()); const s = { ...(d.scales || {}) }, send = debounce(() => change('scales', { scales: s }, 'Your build is changed'), 900), r15 = d.rig !== 'R6';
      const kinds = el('<div class="av-line"><span>Body</span></div>'); kinds.append(choice(d.rig || 'R15', [['R15', 'R15, bends everywhere'], ['R6', 'R6, classic']], (v) => change('type', { value: v }, `You are ${v} now`), 'Body')); const rows = r15 ? BUILD.map(([k, n, min, max]) => { const r = el(`<div class="av-line"><span>${n}</span></div>`); r.append(slider(s[k] ?? max, (v) => { s[k] = v; send(); }, { min, max, step: 0.01, say: (v) => `${Math.round(v * 100)}%`, label: n })); return r; }) : [el('<p class="note">A classic body has one shape. Its size is only used by R15.</p>')];
      const sk = el('<div class="av-skin"></div>'); for (const c of SKIN) { const b = el(`<button style="--c:${c}" class="${d.skin?.toLowerCase() === c ? 'on' : ''}" aria-label="Skin colour ${c}"></button>`); b.onclick = () => change('colour', { value: c }, 'Your skin is changed'); sk.append(b); } const own = el(`<label class="hue" style="--c:${esc(d.skin || '#888888')}" title="Any colour"><input type="color" value="${esc(d.skin || '#888888')}" aria-label="Any skin colour"><i></i></label>`); $('input', own).onchange = (e) => change('colour', { value: e.target.value }, 'Your skin is changed'); sk.append(own);
      pane.replaceChildren(el('<h3 class="rb-h">Build</h3>'), kinds, ...rows, el('<h3 class="rb-h">Skin</h3>'), sk, el('<p class="note">One colour for the whole body. For one part at a time, use Roblox\u2019s own editor.</p>'), button('Open Roblox\u2019s editor', () => web('https://www.roblox.com/my/avatar'), { quiet: true, ic: 'globe' }));
    },
  };
  // A new thing takes the place of the one of its kind; hair and hats can be several.
  function wear(a, [id, , most, order]) { if (!d) return; const same = d.assets.filter((x) => x.kindId === id), out = same.length >= most ? new Set(same.slice(0, same.length - most + 1).map((x) => x.id)) : new Set(); change('wear', { assets: [...d.assets.filter((x) => !out.has(x.id)).map(({ id: i, meta }) => ({ id: i, meta })), { id: a.id, ...(order ? { meta: { order, version: 1 } } : {}) }] }, `${a.name} is on`); }
  async function fit(o) {
    if (busy) return toast('One change at a time'); busy = true; const was = d?.assets.map(({ id, meta }) => ({ id, meta })); show(); let ok = false;
    try { const m = await ask('robloxWear', { id: who.id, outfitId: o.id }, { reply: 'robloxWorn', wait: 45000 }); if (!m.ok) throw new Error(m.error === 'signed-out' ? 'This account needs signing in again, in Settings, Accounts.' : m.error); ok = true; last = was || null; toast(`${o.name} is on`, 'good'); sound.play('star'); await new Promise((r) => setTimeout(r, 2500)); d = kept[who.id] = await call('now'); } catch (e) { toast(ok ? `Roblox has not sent the new picture yet: ${e.message}` : e.message, 'bad'); } finally { busy = false; } if (here()) show();
  }
  let turn = 0; const draw = () => { const t = ++turn; pane.scrollTop = 0; views[tab](() => t === turn && here()); };
  $('.av-tabs', box).append(choice(tab, [['fits', 'Outfits'], ['on', 'What you wear'], ['things', 'Your things'], ['body', 'Body']], (v) => { tab = v; draw(); }, 'Avatar')); show(); draw();
  try { const m = await call('now'); if (!here()) return; const fresh = !d; d = kept[who.id] = m; show(); if (fresh && tab !== 'fits' && tab !== 'things') draw(); } catch (e) { if (!here()) return; if (!d) { say.textContent = e.message; box.classList.remove('busy'); me.innerHTML = face({ name: nameOf(who), img: who.head }); } if (!d && (tab === 'on' || tab === 'body')) pane.replaceChildren(wrong(e, () => f.show('avatar'))); }
}
