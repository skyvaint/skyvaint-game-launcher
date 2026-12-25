// Starting something: Saturn builds itself out of the black far off, lights settle on their orbits round it, and the camera
// dives through it. On the other side are the game's icon and name with the lights circling them, and one quiet line that
// says what is happening. When the game is there, more and more lights come in from every side, everything goes black, the
// name shows, and it fades into the game. The shell does the real work, answers with steps, and puts skyvaint away after it.
import { on, send, ask } from './host.js';
import { store, save, changed } from './store.js';
import { accounts, art, installed, thumb, library } from './library.js';
import { sky } from './sky.js';
import { sound } from './sound.js';
import { $, el, esc, layer, toast, still, confirm } from './ui.js';
import { rumble, input } from './input.js';
import * as mix from './mix.js';
import * as backdrop from './backdrop.js';
import { asks, choose, dress } from './who.js';
import { gather, squarePoints } from './orbs.js';
import { fx, scramble } from './fx.js';
import { creator, whole } from './creator.js';
import { panels, stage as openStage } from './panels.js';

let view = null, timer = 0;
export const launching = () => !!view;

let picking = false;
// server: the public Roblox server to join ({ id, playing, max, where }), when one was chosen already.
// follow: the Roblox id of a friend to join. own: one of your private servers. must: ask who plays, whatever Settings or "Remember for this game" say.
export async function start(item, { account, go, picked, server, own, must, follow } = {}) {
  if (view || picking) return;
  // Who plays it, asked first (Settings → Games → Ask which account).
  if (!picked && !account && (must || asks(item))) {
    picking = true; let r = null; try { r = await choose(item, { job: server || null, own: own || null, must, follow }); } finally { picking = false; }
    if (!r) return; return start(item, { account: r.account, go, picked: follow ? { ...r, follow } : r });
  }
  if (item.kind === 'site') { go ? go('browser', 'web', { url: item.ref.target }) : send('openUrl', { url: item.ref.target }); return; }
  if (item.kind === 'app') { item.ref.lastUsed = Date.now(); save(); sound.play('launch'); send('openItem', { item: item.ref }); toast('Opening ' + item.name); return; }
  if (item.kind === 'place') return play(item, picked || (server ? { server: null, job: server } : null));
  // The Roblox app with a place picked in "Who plays?": that place, with those accounts.
  if (item.platform === 'roblox' && picked && picked.place && picked.place.placeId) { const p = picked.place; return play({ key: 'p' + p.placeId, kind: 'place', ref: p, name: p.name || 'Roblox', platform: 'roblox', wide: p.thumb || p.icon || '' }, picked); }
  const g = item.ref;
  if (g.target === 'sv:budokai') return go && go('console', 'discs');
  if (!g.target) { toast('This game has no file to start yet. Choose one in its options.', 'bad'); return; }
  let who = null;
  if (item.platform === 'epic') { who = accounts.epic().find((a) => a.id === (account || (accounts.of(item) || {}).id)) || null; if (who) { store.cfg.epic.last[g.id] = who.id; who.lastUsed = Date.now(); save(); } }
  else if (item.platform === 'steam') { const l = accounts.steam(), a = account && l.find((x) => x.id === account); who = a ? { id: a.id, name: a.name || a.login } : accounts.of(item); if (a) { a.lastUsed = Date.now(); save(); } }
  else if (item.platform === 'riot') { who = accounts.riot().find((a) => a.id === (account || (accounts.of(item) || {}).id)) || null; if (who) { store.cfg.riot.last[g.id] = who.id; who.lastUsed = Date.now(); save(); } }
  show(item, who ? 'as ' + who.name : '');
  setTimeout(() => send('launch', { id: g.id, account: (item.platform === 'epic' || item.platform === 'riot' || (item.platform === 'steam' && account)) && who ? who.id : undefined, wait: installed(g) }), 900);
  arm((store.cfg.behavior.launchWait || 120) + 45);
}

let asked = null;   // what the shell was last asked to start on Roblox
// A Roblox place, with every account that is ticked.
async function play(item, picked) {
  const r = store.cfg.roblox, ids = ((picked && picked.ids) || r.selected || []).filter((x) => accounts.roblox().some((a) => a.id === x));
  const job = (picked && picked.job) || null, server = job ? null : (picked ? picked.server : item.ref.server) || null;
  item.ref.lastPlayed = Date.now(); accounts.roblox().forEach((a) => { if (ids.includes(a.id)) a.lastPlayed = item.ref.lastPlayed; }); save(); changed('games');
  const first = accounts.roblox().find((a) => a.id === ids[0]);
  show(item, (ids.length > 1 ? `with ${ids.length} accounts` : first ? 'as ' + (first.displayName || first.username) : '') + (server ? ', private server' : job ? `, ${job.where ? job.where.city : 'the server you chose'}` : ''));
  if (!ids.length) { send('openUrl', { url: picked?.follow && !job ? `roblox://userId=${picked.follow}` : `roblox://experiences/start?placeId=${item.ref.placeId}${job ? `&gameInstanceId=${job.id}` : ''}` }); setTimeout(ready, left(4000)); return; }
  arm(90 + ids.length * 40);
  await new Promise((ok) => setTimeout(ok, 700));
  await dress(ids, (t) => line(t));          // each picked avatar goes on first
  if (!view) return;
  send('robloxPlay', asked = { ids, placeId: item.ref.placeId, server, jobId: job ? job.id : '', followUserId: (picked && picked.follow) || 0, game: item.name, delay: r.launchDelay });
  arm(90 + ids.length * 45);
}

// A disc in Console, in the emulator it belongs to. Resolves when the emulator was started, or it could not be.
export async function disc(d, system) {
  if (view || picking) return;
  show({ kind: 'place', name: d.name, ref: { icon: d.cover || '' } }, system || ''); arm((store.cfg.behavior.launchWait || 120) + 45);
  await new Promise((ok) => setTimeout(ok, 900)); if (!view) return;
  const m = await ask('discs', { op: 'play', path: d.path, system: d.system }, { reply: 'discPlay', wait: 20000 }).catch((e) => ({ error: e.message }));
  if (m.error) { end(); toast(m.error, 'bad'); }
}

// The intro (the picture is drawn by fx.worker.js; MERGE there is the same moment). Without the graphics card's part the
// light gathers into the game's square straight away. The shell starts the game meanwhile, and stays in front until the
// name has shown, unless the game covers the whole screen.
let DIVE = 2500, MERGE = 3400, SHOWN = 5600; let since = 0, stage = 0, dive = 0, last = [];
const launchLook = () => (store.own.launch ||= {}), sign = () => (launchLook().sign ?? 'skyvaint').slice(0, 24);
// A game start of your own (Extras, Custom creator): the theme with its colours and its picture for this game, or null.
let own1 = null;
function ownStart(theme, world, pic) {
  const t = theme ? whole(theme) : creator.now && whole(creator.now), l = t?.launch; if (!l?.on || still()) return null;
  const art = l.pic === 'game' ? [world || pic].filter(Boolean).map((u) => ({ u, cut: 'none' })) : l.pic === 'own' && l.u ? [{ u: l.u }] : t.art, a = l.a || t.aura.a, b = l.b || t.aura.b;
  return { ...t, art, x: t.layout === 'hero' ? 0.5 + (t.x < 0.5 ? -0.17 : 0.17) : 0.5, y: 0.52, layout: l.kind === 'panels' && ['hero', 'full'].includes(t.layout) ? 'wall' : l.pic === 'game' && t.layout === 'hero' ? 'full' : t.layout, change: 'off', aura: { ...t.aura, on: true, a, b }, back: { ...t.back, kind: 'solid', lines: Math.max(0.3, t.back.lines), linesColor: b }, launch: { ...l, a, b } };
}
function show(item, sub, theme) {
  const own = launchLook(), rate = own.kind === 'short' ? 1.7 : 1; [DIVE, MERGE, SHOWN] = [2500 / rate, 3400 / rate, 5600 / rate];
  const g = item.ref || {}, pic = item.kind === 'game' ? art(g, 'icon') || art(g, 'cover') || art(g, 'hero') : g.icon || item.wide || '';
  const world = (item.kind === 'game' ? art(g, 'hero') || art(g, 'wide') : item.wide || g.thumb) || '';
  const mt = ownStart(theme, world && thumb(world, 1600), pic && thumb(pic, 512)); own1 = null;
  const letters = [...String(item.name)].map((c, i) => `<span style="--i:${i}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('');
  const mono = esc(String(item.name).split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase());
  const node = el(`<div class="send lx" role="status">
    <div class="send-pic" ${pic ? `style="background-image:url('${esc(thumb(pic, 512))}')"` : ''}></div>
    ${own.picture && (world || pic) ? `<div class="lx-world ${world ? '' : 'soft'}" aria-hidden="true"><i style="background-image:url('${esc(thumb(world || pic, 1600))}')"></i></div>` : ''}<p class="lx-hud" aria-hidden="true">Starting</p>${mt?.launch.say ? `<div class="lx-say ${mt.x < 0.5 ? '' : 'left'}" aria-hidden="true">${[...mt.launch.say.slice(0, 12)].map((c, i) => `<span style="--i:${i}">${esc(c)}</span>`).join('')}</div>` : ''}
    <div class="send-in"><div class="lx-logo">${pic ? `<img src="${esc(thumb(pic, 512))}" alt="">` : `<b>${mono}</b>`}</div>
      <h2 class="lx-name" aria-label="${esc(item.name)}">${letters}</h2><p class="dim lx-sub">${esc(sub)}</p><p class="send-line">Starting</p>
      <div class="send-acts"><button class="btn quiet" data-hide>Leave it in the background</button></div></div>
    <div class="lx-end" aria-hidden="true"><p>${[...sign()].map((c, i, l) => `<span style="--i:${i};--c:${(i - (l.length - 1) / 2).toFixed(1)}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('')}</p></div></div>`);
  document.body.classList.add('sending'); const full = mt ? true : fx.gpu && !still() && own.kind !== 'plain'; if (mt) { node.classList.add('mine-start'); node.style.setProperty('--say', mt.launch.b); node.style.setProperty('--ice', mt.launch.b); node.style.setProperty('--violet', mt.launch.a); } input.deaf('launch', true); since = performance.now(); clearTimeout(stage); clearTimeout(dive); if (full) node.classList.add('saturn'); sky.place(full ? 'sky' : 'send'); sound.hold(true); mix.quiet(true); backdrop.hold('send', true); if (!full) sound.play('launch'); if (mt?.launch.sound) sound.file(mt.launch.sound); else sound.swell(1); rumble(0.8, 260); fx.place(mt ? 'browser' : 'send'); panels.hold('send', true);
  send('launchSequence', { start: Date.now(), textAt: full ? MERGE + 700 : 400, hold: full ? SHOWN - MERGE - 700 : 900, fade: 700, screens: false, ending: own.ending !== false });
  view = layer(node, { action: (a) => { if (a === 'back') { if (!view?.ending) hide(); return true; } return a !== 'ok'; }, onClose: () => {} });
  $('[data-hide]', node).onclick = hide;
  if (mt) { own1 = openStage(node, { cls: 'pn-launch', before: $('.send-in', node) }); const st = own1, t0 = performance.now(); st.set(mt); Promise.race([st.loaded(), new Promise((ok) => setTimeout(ok, 700))]).then(() => { if (own1 === st) st.play({ how: mt.launch.kind, merge: Math.max(0.8, (MERGE - (performance.now() - t0)) / 1000), a: mt.launch.a, b: mt.launch.b }); }); }
  requestAnimationFrame(() => {
    node.classList.add('in'); const logo = $('.lx-logo', node), r = logo.getBoundingClientRect(), side = r.width || 160;
    const at = () => { const b = logo.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, s: 1 }; };
    const c = at(); if (full && !mt) fx.launch(c.x, c.y, innerHeight * 0.15, { streaks: own.streaks === true, rate });
    const form = () => { if (!view || view.el !== node) return; if (full) { if (!mt?.launch.sound) sound.play('launch'); rumble(1, 320); }
      const formed = () => { if (view?.el !== node) return; node.classList.add('formed'); const sl = $('.lx-sub', node); if (sl && sl.textContent) scramble(sl, sl.textContent, { speed: 1.2 }); };
      if (full) formed(); else gather([{ pts: squarePoints(side), at, arrive: formed }], { from: 'edges', dur: 1350, hold: 200, fade: 600 }); };
    if (full) { dive = setTimeout(() => { if (view?.el !== node) return; node.classList.add('dive'); sound.swell(0.2); rumble(0.5, 700); }, DIVE); stage = setTimeout(form, MERGE); } else form();
  });
}
const line = (t, cls = '') => { const n = view && $('.send-line', view.el); if (n) { n.textContent = t; n.className = 'send-line ' + cls; $('.lx-hud', view.el).textContent = t; } };
const left = (ms) => Math.max(ms, view && view.el.classList.contains('saturn') ? SHOWN + 400 - (performance.now() - since) : 0); // never cut the picture short
// The game is there: lights stream in, black, the name, then the shell fades the window away and the game is behind it.
function ending() {
  if (!view || view.ending) return; const v = view, n = v.el, big = n.classList.contains('saturn'); v.ending = true; clearTimeout(timer); input.deaf('ending', true);
  const at = (ms, fn) => last.push(setTimeout(() => { if (view === v) fn(); }, ms)), wait = Math.max(0, (big ? SHOWN : 1400) - (performance.now() - since)), t = big ? 1900 : 0;
  at(wait, () => { n.classList.add('swarm'); if (big) { if (own1) own1.out(); else fx.launchOut(); sound.swell(0.45); } });
  at(wait + t, () => { n.classList.add('black'); if (!big) sound.swell(0.3); });
  if (sign()) at(wait + t + 650, () => { n.classList.add('signed'); sound.play('star'); });
  const out = wait + t + (sign() ? 2500 : 800); at(out, () => { n.classList.add('gone'); send('launchEnded'); }); at(out + 2600, end);
}
const arm = (s) => { clearTimeout(timer); timer = setTimeout(end, s * 1000); };
function hide() { send('launchSkip'); end(); }
// The whole of it with no game behind it, from Settings.
export function rehearse(theme) { if (view) return; const x = library.recent(1)[0] || library.all().find((g) => g.kind === 'game'); show(x || { name: 'Your game', kind: 'app', ref: {} }, 'Only a look', theme?.launch ? theme : null); setTimeout(() => { if (view) { line('Here it is', 'good'); ready(); } }, 2600); }
export function end() {
  if (!view) return; last.forEach(clearTimeout); last = []; input.deaf('launch', false); input.deaf('ending', false); clearTimeout(timer); clearTimeout(stage); clearTimeout(dive); fx.launchEnd(); send('launchSequenceEnd'); const v = view; view = null; v.el.classList.remove('in'); document.body.classList.remove('sending'); sound.hold(false); mix.quiet(false); backdrop.hold('send', false); panels.hold('send', false); const st = own1; own1 = null;
  setTimeout(() => { v.close(); st?.stop(); }, 420); dispatchEvent(new Event('launched'));
}

on('launchStep', (m) => line(m.text));
on('launchWaiting', (m) => { line('Waiting for its window'); arm((m.seconds || 120) + 20); });
const ready = () => (launchLook().ending === false ? setTimeout(end, left(1500)) : ending());
on('launchReady', (m) => { if (!view) return; line('Here it is', 'good'); if (m.ending) ending(); else { clearTimeout(timer); setTimeout(end, left(1800)); } });
on('launchFailed', (m) => { end(); toast(m.error || "It didn't start.", 'bad'); });
on('mode', (m) => { if (m.mode !== 'home') end(); });
on('robloxPlayStatus', (m) => { const a = accounts.roblox().find((x) => x.id === m.id); line(`${(!document.body.classList.contains('s-names') && a && (a.displayName || a.username)) || 'Account'}: ${m.status === 'launched' ? 'started' : m.status === 'failed' ? m.error || "didn't start" : 'starting'}`); });
on('robloxPlayDone', async (m) => {
  if (m.blocked) {   // a Roblox from before skyvaint made room for several: the next one would close it
    end(); const again = asked; if (!again || !(await confirm('Roblox is already open', 'It was opened before skyvaint could make room for more than one, so another account would throw it out. Close it once, so they can be open together.', 'Close it and play', true))) return;
    toast('Closing Roblox, then starting'); send('robloxPlay', { ...again, closeOthers: true }); return;
  }
  if (m.ok === false) { end(); toast(m.error || "Roblox didn't start.", 'bad'); } else if (!view) return; else if (store.cfg.behavior.waitForGame === false) { line('Here it is', 'good'); ready(); }
  else { line('Roblox is opening'); arm((store.cfg.behavior.launchWait || 120) + 20); } // launchReady follows when it is in the game
});

// The desktop bars, the tray and shortcuts can ask for a game while skyvaint is asleep.
on('requestLaunch', (m) => { const it = library.all().find((x) => x.key === m.id); if (it) setTimeout(() => start(it), 300); });
