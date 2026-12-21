// Starting something: Saturn builds itself out of the black, lights sweep in on their orbits and fall into it, and out of
// that point come the game's picture and name while everything rushes past. One quiet line says what is happening. The shell
// does the real work and answers with steps; when the game's window is there it puts skyvaint away and frees its memory.
import { on, send } from './host.js';
import { store, save, changed } from './store.js';
import { accounts, art, installed, thumb, library } from './library.js';
import { sky } from './sky.js';
import { sound } from './sound.js';
import { $, el, esc, layer, toast, still } from './ui.js';
import { rumble } from './input.js';
import { asks, choose, dress } from './who.js';
import { gather, squarePoints } from './orbs.js';
import { fx, scramble } from './fx.js';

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

// The intro (the picture is drawn by fx.worker.js; MERGE there is the same moment). Without the graphics card's part the
// light gathers into the game's square straight away. The shell starts the game meanwhile, and stays in front until the
// name has shown, unless the game covers the whole screen.
const MERGE = 3400, SHOWN = 5600; let since = 0, stage = 0;
function show(item, sub) {
  const g = item.ref || {}, pic = item.kind === 'game' ? art(g, 'icon') || art(g, 'cover') || art(g, 'hero') : g.icon || item.wide || '';
  const letters = [...String(item.name)].map((c, i) => `<span style="--i:${i}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('');
  const mono = esc(String(item.name).split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase());
  const node = el(`<div class="send lx" role="status">
    <div class="send-pic" ${pic ? `style="background-image:url('${esc(thumb(pic, 512))}')"` : ''}></div>
    <div class="lx-rays" aria-hidden="true"></div><div class="lx-rings" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="send-in"><div class="lx-logo">${pic ? `<img src="${esc(thumb(pic, 512))}" alt="">` : `<b>${mono}</b>`}</div>
      <h2 class="lx-name" aria-label="${esc(item.name)}">${letters}</h2><p class="dim lx-sub">${esc(sub)}</p><p class="send-line">Starting</p>
      <div class="send-acts"><button class="btn quiet" data-hide>Leave it in the background</button></div></div></div>`);
  document.body.classList.add('sending'); const full = fx.gpu && !still(); since = performance.now(); clearTimeout(stage); if (full) node.classList.add('saturn'); sky.place(full ? 'sky' : 'send'); sound.hold(true); if (!full) sound.play('launch'); sound.swell(1); rumble(0.8, 260); fx.place('send');
  if (full) send('launchSequence', { start: Date.now(), textAt: MERGE + 700, hold: SHOWN - MERGE - 700, fade: 700, screens: false });
  view = layer(node, { action: (a) => { if (a === 'back') { hide(); return true; } return a !== 'ok'; }, onClose: () => {} });
  $('[data-hide]', node).onclick = hide;
  requestAnimationFrame(() => {
    node.classList.add('in'); const logo = $('.lx-logo', node), r = logo.getBoundingClientRect(), side = r.width || 160;
    const at = () => { const b = logo.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, s: 1 }; };
    const c = at(); if (full) fx.launch(c.x, c.y, innerHeight * 0.15);
    const form = () => { if (!view || view.el !== node) return; if (full) { sound.play('launch'); rumble(1, 320); }
    gather([{ pts: squarePoints(side), at, arrive: () => { node.classList.add('formed'); const sl = $('.lx-sub', node); if (sl && sl.textContent) scramble(sl, sl.textContent, { speed: 1.2 }); } }], full ? { from: c, dur: 620, hold: 160, fade: 500 } : { from: 'edges', dur: 1350, hold: 200, fade: 600 }); };
    if (full) stage = setTimeout(form, MERGE); else form();
  });
}
const line = (t, cls = '') => { const n = view && $('.send-line', view.el); if (n) { n.textContent = t; n.className = 'send-line ' + cls; } };
const left = (ms) => Math.max(ms, view && view.el.classList.contains('saturn') ? SHOWN + 400 - (performance.now() - since) : 0); // never cut the picture short
const arm = (s) => { clearTimeout(timer); timer = setTimeout(end, s * 1000); };
function hide() { send('launchSkip'); end(); }
export function end() {
  if (!view) return; clearTimeout(timer); clearTimeout(stage); fx.launchEnd(); send('launchSequenceEnd'); const v = view; view = null; v.el.classList.remove('in'); document.body.classList.remove('sending'); sound.hold(false);
  setTimeout(() => v.close(), 420); dispatchEvent(new Event('launched'));
}

on('launchStep', (m) => line(m.text));
on('launchWaiting', (m) => { line('Waiting for its window'); arm((m.seconds || 120) + 20); });
on('launchReady', () => { line('Here it is', 'good'); setTimeout(end, left(1800)); });
on('launchFailed', (m) => { end(); toast(m.error || "It didn't start.", 'bad'); });
on('mode', (m) => { if (m.mode !== 'home') end(); });
on('robloxPlayStatus', (m) => { const a = accounts.roblox().find((x) => x.id === m.id); line(`${(a && (a.displayName || a.username)) || 'Account'}: ${m.status === 'launched' ? 'started' : m.status === 'failed' ? m.error || "didn't start" : 'starting'}`); });
on('robloxPlayDone', (m) => { if (m.ok === false) { end(); toast(m.error || "Roblox didn't start.", 'bad'); } else { line('Here it is', 'good'); setTimeout(end, left(1500)); } });

// The desktop bars, the tray and shortcuts can ask for a game while skyvaint is asleep.
on('requestLaunch', (m) => { const it = library.all().find((x) => x.key === m.id); if (it) setTimeout(() => start(it), 300); });
