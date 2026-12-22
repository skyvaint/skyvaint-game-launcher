// Console, Controllers: every controller that is connected, live, and what its buttons do in skyvaint, PCSX2 and Dolphin.
// Console, With friends: a friend plays along over the internet through Parsec, on their own controller.
// The emulators' settings are read and written by the shell (MainForm.Pads.cs), only while they are closed.
import { app } from '../main.js';
import { ask, send, on } from '../host.js';
import { store, save } from '../store.js';
import { sound } from '../sound.js';
import { input, padMap, setPad, PADNAMES } from '../input.js';
import { need } from '../wizard.js';
import { $, $$, el, esc, icon, sheet, toast, button, iconButton, choice, picker } from '../ui.js';

let sheets = null; const css = () => (sheets ||= new Promise((ok) => { const l = el('<link rel="stylesheet" href="css/pads.css">'); l.onload = l.onerror = ok; document.head.append(l); }));
export const connected = () => [...(navigator.getGamepads?.() || [])].filter((p) => p?.connected);
const family = (p) => (/054c|dualsense|dualshock|wireless controller/i.test(p?.id || '') ? 'ps' : /057e|nintendo|pro controller/i.test(p?.id || '') ? 'nin' : 'xbox');
const called = (p) => (/xinput/i.test(p.id) ? 'Xbox controller' : p.id.replace(/\s*\((?:STANDARD GAMEPAD )?.*?Vendor.*\)/i, '').trim() || 'Controller');
// A button by its number in the browser: what PCSX2 calls it, what Dolphin calls it.
const SDL = ['FaceSouth', 'FaceEast', 'FaceWest', 'FaceNorth', 'LeftShoulder', 'RightShoulder', '+LeftTrigger', '+RightTrigger', 'Back', 'Start', 'LeftStick', 'RightStick', 'DPadUp', 'DPadDown', 'DPadLeft', 'DPadRight', 'Guide'];
const XIN = ['Button A', 'Button B', 'Button X', 'Button Y', 'Shoulder L', 'Shoulder R', 'Trigger L', 'Trigger R', 'Back', 'Start', 'Thumb L', 'Thumb R', 'Pad N', 'Pad S', 'Pad W', 'Pad E', 'Guide'];
const AX = [['LeftX', 'Left X', 0, 'Left stick', ['\u25c0', '\u25b6']], ['LeftY', 'Left Y', 1, 'Left stick', ['\u25b2', '\u25bc']], ['RightX', 'Right X', 0, 'Right stick', ['\u25c0', '\u25b6']], ['RightY', 'Right Y', 1, 'Right stick', ['\u25b2', '\u25bc']]];
const PS2 = [['Buttons', [['Cross', 'Cross'], ['Circle', 'Circle'], ['Square', 'Square'], ['Triangle', 'Triangle'], ['L1', 'L1'], ['R1', 'R1'], ['L2', 'L2'], ['R2', 'R2'], ['L3', 'L3'], ['R3', 'R3'], ['Start', 'Start'], ['Select', 'Select']]], ['Directions', [['Up', 'Up'], ['Down', 'Down'], ['Left', 'Left'], ['Right', 'Right']]], ['Sticks', [['LUp', 'Left stick up'], ['LDown', 'Left stick down'], ['LLeft', 'Left stick left'], ['LRight', 'Left stick right'], ['RUp', 'Right stick up'], ['RDown', 'Right stick down'], ['RLeft', 'Right stick left'], ['RRight', 'Right stick right']]]];
const GC = [['Buttons', [['Buttons/A', 'A'], ['Buttons/B', 'B'], ['Buttons/X', 'X'], ['Buttons/Y', 'Y'], ['Buttons/Z', 'Z'], ['Buttons/Start', 'Start'], ['Triggers/L', 'L'], ['Triggers/R', 'R']]], ['Directions', [['D-Pad/Up', 'Up'], ['D-Pad/Down', 'Down'], ['D-Pad/Left', 'Left'], ['D-Pad/Right', 'Right']]], ['Sticks', [['Main Stick/Up', 'Stick up'], ['Main Stick/Down', 'Stick down'], ['Main Stick/Left', 'Stick left'], ['Main Stick/Right', 'Stick right'], ['C-Stick/Up', 'C stick up'], ['C-Stick/Down', 'C stick down'], ['C-Stick/Left', 'C stick left'], ['C-Stick/Right', 'C stick right']]]];
const ACTS = [['ok', 'Choose'], ['back', 'Back'], ['menu', 'Options'], ['find', 'Search everything'], ['alt', 'Second action'], ['prev', 'View before'], ['next', 'Next view'], ['prevPlace', 'Place before'], ['nextPlace', 'Next place'], ['home', 'Menu']];
const btn = (i, fam) => PADNAMES[fam][i] || `Button ${i + 1}`;
// "SDL-0/+LeftTrigger" or "`Trigger L`" in words.
function words(v, fam) {
  const t = String(v).replace(/^`|`$/g, ''), sd = /^SDL-(\d+)\/(.+)$/.exec(t), k = sd ? sd[2] : t, i = sd ? SDL.indexOf(k) : XIN.indexOf(k); if (/^Keyboard\//.test(t)) return t.slice(9); if (i >= 0) return btn(i, fam);
  for (const [s, x, down, n, ar] of AX) { if (sd && k.slice(1) === s) return `${n} ${ar[k[0] === '+' ? 1 : 0]}`; if (!sd && k.slice(0, -1) === x) return `${n} ${ar[(k.at(-1) === '+') !== !!down ? 1 : 0]}`; } return t;
}

let st = null, where = 'skyvaint', player = 1, chosen = -1, number = null, stop = null;
const call = async (op, d = {}) => { const m = await ask('pads', { op, ...d }, { wait: 20000 }).catch((e) => ({ ok: false, error: e.message })); if (m.ok) st = m; else toast(m.error, 'bad'); return m.ok; };

// The next button, stick or key that is pressed. Whatever is held when it starts has to be let go first.
function listen({ sticks = false, keys = false } = {}) {
  stop?.(); return new Promise((done) => {
    let raf = 0, free = false; const t0 = performance.now(), end = (v) => { cancelAnimationFrame(raf); removeEventListener('keydown', key, true); removeEventListener('pointerdown', out, true); stop = null; setTimeout(() => input.deaf('bind', false), 250); done(v); };
    const key = (e) => { e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'Escape') return end(null); const n = /^Key(\w)$/.exec(e.code)?.[1] || /^Digit(\d)$/.exec(e.code)?.[1] || { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Enter: 'Return', Space: 'Space', Backspace: 'Backspace', Tab: 'Tab', ShiftLeft: 'Shift', ControlLeft: 'Control' }[e.code]; if (keys && n) end({ key: n }); };
    const out = () => end(null); stop = () => end(null); input.deaf('bind', true); addEventListener('keydown', key, true); setTimeout(() => stop && addEventListener('pointerdown', out, true), 50);
    const tick = () => { let hit = null; for (const [n, p] of connected().entries()) { p.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.6) hit ||= { pad: n, b: i }; }); if (sticks) p.axes.slice(0, 4).forEach((v, a) => { if (Math.abs(v) > 0.7) hit ||= { pad: n, a, up: v > 0 }; }); } if (!hit) free = true; else if (free) return end(hit); if (performance.now() - t0 > 12000) return end(null); raf = requestAnimationFrame(tick); }; tick();
  });
}

// ---- the picture: every part lights as it is pressed
function figure() {
  const c = (i, x, y, r = 17) => `<g data-b="${i}"><circle cx="${x}" cy="${y}" r="${r}"/><text x="${x}" y="${y + 5}"></text></g>`, bar = (i, x, y) => `<g data-b="${i}"><rect x="${x - 34}" y="${y - 11}" width="68" height="22" rx="8"/><text x="${x}" y="${y + 5}"></text></g>`;
  return el(`<svg class="pd-fig" viewBox="-345 -195 690 385" aria-hidden="true"><path class="pd-shell" d="M-150-120C-270-140-330 60-285 140C-255 180-205 120-160 75H160C205 120 255 180 285 140C330 60 270-140 150-120Z"/>${bar(6, -205, -172)}${bar(4, -205, -143)}${bar(7, 205, -172)}${bar(5, 205, -143)}${c(0, 205, 12)}${c(1, 243, -26)}${c(2, 167, -26)}${c(3, 205, -64)}${c(12, -205, -62, 15)}${c(13, -205, 10, 15)}${c(14, -241, -26, 15)}${c(15, -169, -26, 15)}${c(8, -52, -60, 12)}${c(9, 52, -60, 12)}${c(16, 0, -20, 15)}<circle class="pd-well" cx="-100" cy="38" r="42"/><circle class="pd-well" cx="100" cy="38" r="42"/><circle class="pd-st" cx="-100" cy="38" r="17"/><circle class="pd-st" cx="100" cy="38" r="17"/></svg>`);
}

export async function pads(body, { f, here }) {
  await css(); if (!here()) return; if (!st) await call('state'); if (!here()) return;
  const box = el('<div class="pd"><section class="pd-l"><div class="pd-who"></div><div class="pd-pic"></div><p class="pd-say dim"></p><div class="pd-acts"></div></section><section class="pd-r"><div class="pd-tabs"></div><div class="scroll pd-body"></div></section></div>'), fig = figure(), say = $('.pd-say', box), pane = $('.pd-body', box); $('.pd-pic', box).append(fig); body.append(box);
  f.right.append(iconButton('reload', 'Look again', async () => { sound.play('toggle'); await call('state'); if (here()) draw(); }));
  let sig = '', testing = false; const cur = () => { const l = connected(); return l.find((p) => p.index === chosen) || l[0]; }, ordinal = () => Math.max(0, connected().indexOf(cur()));
  const rumble = () => { const p = cur(); if (!p?.vibrationActuator) return toast('This controller does not say it can vibrate.', 'bad'); p.vibrationActuator.playEffect('dual-rumble', { duration: 500, strongMagnitude: 0.9, weakMagnitude: 0.6 }).catch(() => toast('It did not vibrate.', 'bad')); };
  const test = button('Test every button', () => { testing = !testing; input.deaf('padtest', testing); test.lastChild.textContent = testing ? 'Stop testing' : 'Test every button'; say.textContent = testing ? 'Press anything: only this picture reacts. Click Stop testing when you are done.' : ''; }, { ic: 'pad' });
  $('.pd-acts', box).append(test, button('Vibrate', rumble, { quiet: true, ic: 'swap' }));
  const live = () => {
    if (!box.isConnected || !here()) { if (testing) input.deaf('padtest', false); stop?.(); return; } requestAnimationFrame(live); const l = connected(), p = cur(), now = l.map((x) => x.index + x.id).join('|') + p?.index;
    if (now !== sig) { const first = sig === ''; sig = now; const fam = family(p); for (const g of $$('[data-b]', fig)) $('text', g).textContent = +g.dataset.b > 11 ? { 12: '\u25b2', 13: '\u25bc', 14: '\u25c0', 15: '\u25b6' }[g.dataset.b] || '' : [8, 9].includes(+g.dataset.b) ? '' : btn(+g.dataset.b, fam); box.classList.toggle('none', !p); $('.pd-who', box).replaceChildren(...(l.length ? l.map((x, i) => { const b = el(`<button class="pd-p ${x === p ? 'on' : ''}"><b class="num">${i + 1}</b><span class="cut">${esc(called(x))}</span></button>`); b.onclick = () => { chosen = x.index; number = null; sound.play('nav'); }; return b; }) : [el('<p class="empty"><b>No controller yet</b>Plug one in or pair it, then press any button on it.</p>')])); if (!first) draw(); }
    if (!p) return; for (const g of $$('[data-b]', fig)) g.style.setProperty('--v', (p.buttons[g.dataset.b]?.value || 0).toFixed(2)); const s = $$('.pd-st', fig); [0, 2].forEach((a, i) => { s[i].style.transform = `translate(${((p.axes[a] || 0) * 25).toFixed(1)}px, ${((p.axes[a + 1] || 0) * 25).toFixed(1)}px)`; s[i].classList.toggle('in', !!p.buttons[10 + i]?.pressed); });
  };
  const line = (name, value, run, clear) => { const n = el(`<div class="pd-k"><span>${esc(name)}</span><button class="${value ? '' : 'off'}">${esc(value || 'Nothing')}</button></div>`), b = $('button', n); b.onclick = async () => { if (n.classList.contains('wait')) return; sound.play('toggle'); n.classList.add('wait'); b.textContent = 'Press it now'; await run(); if (here() && box.isConnected) draw(); }; if (clear) b.oncontextmenu = (e) => { e.preventDefault(); clear(); }; return n; };
  const rows = (groups, make) => groups.flatMap(([t, l]) => { const g = el('<div class="pd-g"></div>'); g.append(...l.map(make)); return [el(`<h3 class="pd-h">${t}</h3>`), g]; });
  function draw() {
    const top = pane.scrollTop, fam = family(cur()); const out = [];
    if (where === 'skyvaint') {
      const m = padMap(); out.push(el('<p class="dim">What the buttons do in skyvaint itself. Click one, then press the button you want.</p>'), ...rows([['In skyvaint', ACTS]], ([a, n]) => line(n, Object.keys(m).filter((i) => m[i] === a).map((i) => btn(+i, fam)).join(', '), async () => { const h = await listen(); if (!h) return; if (h.b > 11 && h.b < 16) return toast('The directions stay as they are, so you can always get around.'); setPad(h.b, a); save(); sound.play('confirm'); })), button('Back to the usual buttons', () => { delete store.own.padMap; save(); sound.play('confirm'); draw(); }, { quiet: true, ic: 'undo' }), el('<p class="note">Games for Windows read the controller themselves, so their buttons are changed in the game, or in Steam for Steam games.</p>'));
    } else {
      const s = st?.[where], ps2 = where === 'pcsx2', label = ps2 ? 'PCSX2' : 'Dolphin'; if (!s?.found) { const e = el(`<div class="empty"><b>${label} was not found</b>Choose where it is under Discs, Folders and emulators.<br></div>`); e.append(button('Go to Discs', () => f.show('discs'), { ic: 'disc' })); return pane.replaceChildren(e); }
      const max = ps2 ? 2 : 4; player = Math.min(player, max); const me = s.players[player] || { keys: {} }, p = cur(), xin = /xinput/i.test(p?.id || ''), num = number ?? ordinal(), dev = me.keys.Device?.[0] || '', ready = ps2 || /^XInput\//.test(dev);
      const topl = el('<div class="pd-top"></div>'); topl.append(choice(player, Array.from({ length: max }, (_, i) => [i + 1, `Player ${i + 1}`]), (v) => { player = +v; draw(); }, 'Player'), picker(num, [0, 1, 2, 3].map((i) => [i, `Controller ${i + 1}`]), (v) => { number = +v; draw(); }, 'Which controller')); out.push(topl);
      if (s.runs) out.push(el(`<p class="note warn">${label} is open. Close it, then press Look again: it writes its old settings back when it ends.</p>`));
      const use = button(`Use controller ${num + 1} for player ${player}`, async () => { if (await call('use', { emu: where, player, device: num })) { sound.play('star'); toast(`Player ${player} has controller ${num + 1}`, 'good'); } draw(); }, { main: true, ic: 'pad' }), undo = button('Put it back', async () => { if (await call('undo', { emu: where, player })) toast('As it was', 'good'); draw(); }, { quiet: true, ic: 'undo' }), offb = button(ps2 && player === 1 ? 'Keyboard only' : 'Nobody', async () => { if (await call('off', { emu: where, player })) toast(player > 1 ? `Player ${player} is off` : 'The controller is off', 'good'); draw(); }, { quiet: true, ic: 'x' });
      const other = !ps2 && p && !xin; use.disabled = s.runs || other; undo.disabled = offb.disabled = s.runs; undo.hidden = !s.undo; offb.hidden = !me.on || (!ps2 && player === 1); const acts = el('<div class="pd-acts left"></div>'); acts.append(use, offb, undo); out.push(acts);
      if (other) out.push(el('<p class="note">skyvaint can set up Xbox controllers for Dolphin, and those that act like one. For this one use Dolphin\u2019s own Controllers window.</p>')); if (!me.on) out.push(el(`<p class="dim">Nobody is player ${player} yet.</p>`));
      if (me.on && ready) out.push(...rows(ps2 ? PS2 : GC, ([k, n]) => line(n, (me.keys[k] || []).map((v) => words(v, ps2 ? fam : 'xbox')).join(' or '), async () => {
        if (s.runs) return toast(`Close ${label} first.`, 'bad'); const h = await listen({ sticks: true, keys: ps2 }); if (!h) return; let value; if (h.key) value = 'Keyboard/' + h.key; else if (h.b !== undefined) value = (ps2 ? SDL : XIN)[h.b]; else { const [sd, x, down] = AX[h.a]; value = ps2 ? (h.up ? '+' : '-') + sd : x + (h.up !== !!down ? '+' : '-'); } if (!value) return toast('That button cannot be used here.', 'bad');
        if (await call('bind', { emu: where, player, device: num, key: k, value, keyboard: !!h.key })) sound.play('confirm');
      }, () => call('bind', { emu: where, player, device: num, key: k, value: '' }).then(draw))), el(`<p class="note">Click a button here, then press the one you want${ps2 ? ' on the controller or the keyboard' : ''}. Right-click takes the controller\u2019s button away. If another controller answers in the game, choose its number at the top.</p>`));
      else if (me.on) out.push(el('<p class="dim">This player uses the keyboard now. Press the button above to give them a controller; Put it back undoes it.</p>'));
    }
    pane.replaceChildren(...out); pane.scrollTop = top;
  }
  $('.pd-tabs', box).append(choice(where, [['skyvaint', 'skyvaint'], ['pcsx2', 'PCSX2'], ['dolphin', 'Dolphin']], (v) => { where = v; draw(); }, 'Where the buttons count')); draw(); live();
}

// ================================================================ With friends
// The same from any game: what hosting means, and the three things to press. play: starts the game.
export async function withFriends(x, play) {
  await css(); const box = el('<div class="tg-w"></div>'), parsec = (action, d = {}) => ask('budokaiParsec', { action, ...d }, { reply: 'budokaiParsecState', wait: 20000 }).catch((e) => ({ ok: false, error: e.message })), n = x.name || 'this game';
  const rob = x.platform === 'roblox', riot = x.platform === 'riot', note = rob ? 'Roblox gives everyone a screen of their own, so to be in the same server use Join in Friends. Through Parsec a friend can watch you, or take turns on your controller.' : riot ? 'Here everyone needs an account and a PC of their own. Let friends only watch: Riot\u2019s protection may not like somebody else\u2019s controls.' : 'Playing together works in games made for two or more on one PC: split screen, co-op on one sofa, fighting games. In any other game friends can watch, or take turns with you.';
  const m = await parsec('check'), has = !!m.found, step = (k, h, t, ...b) => { const s = el(`<section class="tg-s"><b class="tg-n num">${k}</b><div><h3>${esc(h)}</h3><p class="dim">${esc(t)}</p><div class="pd-acts left"></div></div></section>`); $('.pd-acts', s).append(...b); return s; };
  box.append(el(`<p>You are the host. ${esc(n)} runs on your PC, and your friends see your screen and play on their own controllers, as if they sat beside you. Only you need the game.</p>`), el(`<p class="note">${esc(note)}</p>`),
    step(1, has ? 'Open Parsec' : 'Get Parsec', has ? 'The free program that shares your screen. Your friends need it too.' : 'A free program that shares your screen. Your friends need it too.', has ? button('Open Parsec', async () => { const r = await parsec('open'); toast(r.ok ? 'Parsec is opening' : r.error, r.ok ? '' : 'bad'); }, { ic: 'out' }) : button('Install Parsec', () => { l.close(); need('Parsec.Parsec', 'Parsec shares your screen and takes your friends\u2019 controllers.', () => withFriends(x, play)); }, { ic: 'download' })),
    step(2, 'Send them the link', 'In Parsec, choose Share next to this computer. While they are connected they see your whole screen, so allow only the controller, not the mouse and keyboard.'),
    step(3, 'Start the game', 'Once they are connected. Windows sees their controller as one more after yours.', button(`Play ${n.length > 28 ? 'it' : n}`, () => { l.close(); play(); }, { main: true, ic: 'play' })));
  const l = sheet(`Play ${n} with friends`, box, { acts: [{ label: 'Close', quiet: true }, { label: 'Join a friend instead', quiet: true, icon: 'link', run: () => { setTimeout(() => app.go('console', 'together'), 0); } }] });
}

export async function together(body, { f, here }) {
  await css(); if (!here()) return; await call('state'); if (!here()) return; const o = (store.own.together ||= { emu: 'pcsx2', me: 'pad' }), has = st?.parsec?.found, box = el('<div class="tg scroll"></div>'); body.append(box);
  const parsec = (action, d = {}) => ask('budokaiParsec', { action, ...d }, { reply: 'budokaiParsecState', wait: 20000 }).catch((e) => ({ ok: false, error: e.message }));
  const step = (n, title, text, ...x) => { const s = el(`<section class="tg-s"><b class="tg-n num">${n}</b><div><h3>${esc(title)}</h3><p class="dim">${esc(text)}</p><div class="pd-acts left"></div></div></section>`); $('.pd-acts', s).append(...x); return s; };
  const open = async () => { const m = await parsec('open'); m.ok && m.found ? toast('Parsec is opening') : toast(m.error || 'Parsec was not found', 'bad'); }, again = () => here() && f.show('together');
  const link = el(`<label class="field tg-link">${icon('link')}<input placeholder="https://parsec.gg/\u2026" spellcheck="false" autocomplete="off"></label>`), li = $('input', link), join = async () => { const m = await parsec('join', { link: li.value.trim() }); if (!m.ok) return toast(m.error, 'bad'); if (!m.found) return toast('Install Parsec first.', 'bad'); toast('Parsec is opening their screen', 'good'); }; li.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); join(); } };
  const seat = button('Make my friend player 2', async () => { const s = st[o.emu]; if (!s?.found) return toast(`${o.emu === 'pcsx2' ? 'PCSX2' : 'Dolphin'} was not found.`, 'bad'); const dev = o.me === 'pad' ? 1 : 0; if (await call('use', { emu: o.emu, player: 2, device: dev })) { sound.play('star'); toast(`Player 2 has controller ${dev + 1}`, 'good'); } }, { main: true, ic: 'users' });
  box.append(el('<header class="tg-h"><h2>Play with friends</h2><p class="dim">Your friend sees your screen and plays on their own controller, as if they sat beside you. Only you need the game.</p></header>'),
    step(1, has ? 'Parsec is on this PC' : 'Get Parsec', has ? 'It is free and does the sharing. Sign in there once.' : 'A free program that shares your screen with a friend. Your friend needs it too.', has ? button('Open Parsec', open, { main: true, ic: 'out' }) : button('Install Parsec', () => need('Parsec.Parsec', 'Parsec shares your screen and takes your friend\u2019s controller.', again), { main: true, ic: 'download' })),
    step(2, 'Invite your friend', 'In Parsec, choose Share next to this computer and send your friend the link it gives you. They see everything on your screen while they are connected, so allow only the controller, not the mouse and keyboard.'),
    step(3, 'Give them player 2', 'Do this once, with the emulator closed. Parsec adds their controller after yours.', choice(o.emu, [['pcsx2', 'PlayStation 2'], ['dolphin', 'GameCube']], (v) => { o.emu = v; save(); }, 'Console'), choice(o.me, [['pad', 'I use a controller'], ['keys', 'I use the keyboard']], (v) => { o.me = v; save(); }, 'What you play on'), seat, button('Set up the buttons', () => { where = o.emu; player = 2; f.show('pads'); }, { quiet: true, ic: 'pad' })),
    step(4, 'Start the game', 'Wait until your friend is connected, then start the disc.', button('Choose a disc', () => f.show('discs'), { ic: 'disc' })),
    step('\u21c4', 'Or join theirs', 'Paste the link your friend sent you.', link, button('Join', join, { ic: 'play' })));
}
