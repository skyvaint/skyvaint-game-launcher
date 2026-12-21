// Starting something: the sky rushes forward, the name appears, and one quiet line says what is happening. The shell does
// the real work and answers with steps; when the game's window is there it puts Skyvaint away and frees its memory.
import { on, send } from './host.js';
import { store, save, changed } from './store.js';
import { accounts, art, installed, thumb, library } from './library.js';
import { sky } from './sky.js';
import { sound } from './sound.js';
import { $, el, esc, layer, toast } from './ui.js';
import { rumble } from './input.js';
import { asks, choose, dress } from './who.js';

let view = null, timer = 0;
export const launching = () => !!view;

let picking = false;
export async function start(item, { account, go, picked } = {}) {
  if (view || picking) return;
  // Who plays it, asked first (Settings → Games → Ask which account).
  if (!picked && !account && asks(item)) {
    picking = true; let r = null; try { r = await choose(item); } finally { picking = false; }
    if (!r) return; return start(item, { account: r.account, go, picked: r });
  }
  if (item.kind === 'site') { go ? go('browser', 'web', { url: item.ref.target }) : send('openUrl', { url: item.ref.target }); return; }
  if (item.kind === 'app') { item.ref.lastUsed = Date.now(); save(); sound.play('launch'); send('openItem', { item: item.ref }); toast('Opening ' + item.name); return; }
  if (item.kind === 'place') return play(item, picked);
  // The Roblox app with a place picked in "Who plays?": that place, with those accounts.
  if (item.platform === 'roblox' && picked && picked.place && picked.place.placeId) { const p = picked.place; return play({ key: 'p' + p.placeId, kind: 'place', ref: p, name: p.name || 'Roblox', platform: 'roblox', wide: p.thumb || p.icon || '' }, picked); }
  const g = item.ref;
  if (g.target === 'sv:budokai') return go && go('console', 'discs');
  if (!g.target) { toast('This game has no file to start yet. Choose one in its options.', 'bad'); return; }
  let who = null;
  if (item.platform === 'epic') { who = accounts.epic().find((a) => a.id === (account || (accounts.of(item) || {}).id)) || null; if (who) { store.cfg.epic.last[g.id] = who.id; who.lastUsed = Date.now(); save(); } }
  else if (item.platform === 'steam') { const l = accounts.steam(), a = account && l.find((x) => x.id === account); who = a ? { id: a.id, name: a.name || a.login } : accounts.of(item); if (a) { a.lastUsed = Date.now(); save(); } }
  show(item, who ? 'as ' + who.name : '');
  setTimeout(() => send('launch', { id: g.id, account: (item.platform === 'epic' || (item.platform === 'steam' && account)) && who ? who.id : undefined, wait: installed(g) }), 900);
  arm((store.cfg.behavior.launchWait || 120) + 45);
}

// A Roblox place, with every account that is ticked.
async function play(item, picked) {
  const r = store.cfg.roblox, ids = ((picked && picked.ids) || r.selected || []).filter((x) => accounts.roblox().some((a) => a.id === x));
  const server = (picked ? picked.server : item.ref.server) || null;
  item.ref.lastPlayed = Date.now(); accounts.roblox().forEach((a) => { if (ids.includes(a.id)) a.lastPlayed = item.ref.lastPlayed; }); save(); changed('games');
  const first = accounts.roblox().find((a) => a.id === ids[0]);
  show(item, (ids.length > 1 ? `with ${ids.length} accounts` : first ? 'as ' + (first.displayName || first.username) : '') + (server ? ', private server' : ''));
  if (!ids.length) { send('openUrl', { url: `roblox://experiences/start?placeId=${item.ref.placeId}` }); setTimeout(end, 5000); return; }
  arm(90 + ids.length * 40);
  await new Promise((ok) => setTimeout(ok, 700));
  await dress(ids, (t) => line(t));          // each picked avatar goes on first
  if (!view) return;
  send('robloxPlay', { ids, placeId: item.ref.placeId, server, game: item.name, delay: r.launchDelay });
  arm(90 + ids.length * 45);
}

function show(item, sub) {
  const pic = item.kind === 'game' ? art(item.ref, 'hero') : item.wide;
  const node = el(`<div class="send" role="status"><div class="send-pic" ${pic ? `style="background-image:url('${esc(thumb(pic, 1600))}')"` : ''}></div><div class="send-in"><h2>${esc(item.name)}</h2><p class="dim">${esc(sub)}</p><p class="send-line">Starting</p><div class="send-acts"><button class="btn quiet" data-hide>Leave it in the background</button></div></div></div>`);
  document.body.classList.add('sending'); sky.place('send'); sound.hold(true); sound.play('launch'); rumble(0.8, 260);
  view = layer(node, { action: (a) => { if (a === 'back') { hide(); return true; } return a !== 'ok'; }, onClose: () => {} });
  $('[data-hide]', node).onclick = hide;
  requestAnimationFrame(() => node.classList.add('in'));
}
const line = (t, cls = '') => { const n = view && $('.send-line', view.el); if (n) { n.textContent = t; n.className = 'send-line ' + cls; } };
const arm = (s) => { clearTimeout(timer); timer = setTimeout(end, s * 1000); };
function hide() { send('launchSkip'); end(); }
export function end() {
  if (!view) return; clearTimeout(timer); const v = view; view = null; v.el.classList.remove('in'); document.body.classList.remove('sending'); sound.hold(false);
  setTimeout(() => v.close(), 420); dispatchEvent(new Event('launched'));
}

on('launchStep', (m) => line(m.text));
on('launchWaiting', (m) => { line('Waiting for its window'); arm((m.seconds || 120) + 20); });
on('launchReady', () => { line('Here it is', 'good'); setTimeout(end, 1800); });
on('launchFailed', (m) => { end(); toast(m.error || "It didn't start.", 'bad'); });
on('mode', (m) => { if (m.mode !== 'home') end(); });
on('robloxPlayStatus', (m) => { const a = accounts.roblox().find((x) => x.id === m.id); line(`${(a && (a.displayName || a.username)) || 'Account'}: ${m.status === 'launched' ? 'started' : m.status === 'failed' ? m.error || "didn't start" : 'starting'}`); });
on('robloxPlayDone', (m) => { if (m.ok === false) { end(); toast(m.error || "Roblox didn't start.", 'bad'); } else { line('Here it is', 'good'); setTimeout(end, 1500); } });

// The desktop bars, the tray and shortcuts can ask for a game while Skyvaint is asleep.
on('requestLaunch', (m) => { const it = library.all().find((x) => x.key === m.id); if (it) setTimeout(() => start(it), 300); });
