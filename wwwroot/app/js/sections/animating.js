// Animating (beta): R6 animations in Blender, made easy. You choose a character and a start, Blender opens with everything
// set up (blender/skyvaint_r6.py), and "Save for Roblox" there puts the file in the list here.
import { send, ask } from '../host.js';
import { sound } from '../sound.js';
import { need } from '../wizard.js';
import { $, $$, el, esc, fmt, icon, toast, button, choice } from '../ui.js';

const LOOK = [['blank', 'Standing', 'You make every pose yourself'], ['idle', 'Breathing', 'A calm idle to change'], ['walk', 'Walking', 'A walk that loops'], ['punch', 'Punch', 'Wind up, hit, back']];
const KIND = { blank: 'Action', idle: 'Idle', walk: 'Movement', punch: 'Action' };
const KINDS = [['Idle', 'Standing still'], ['Movement', 'Walking'], ['Action', 'An action']];
const STEPS = [
  ['Pick a part', 'The right arm is already picked. Click any other part to change.'],
  ['Turn it', 'Drag a coloured ring. Or press R and move the mouse. G moves it, Ctrl+Z goes back.'],
  ['Next pose', 'Press Next pose in the panel, then turn something else. Blender fills in what is between.'],
  ['Play', 'Press Play in the panel, or Space. Two or three strong poses beat ten small ones.'],
  ['Save for Roblox', 'The big button at the bottom of the panel. Your animation then shows up here.']];
const STUDIO = [
  ['Insert it', 'In Studio, right-click Workspace, choose Insert from File, and pick your .rbxmx.'],
  ['Publish it', 'Right-click the animation in the Explorer, choose Save to Roblox, and copy the ID.'],
  ['Play it', 'Copy the code here, put your ID in it, and paste it in a LocalScript in StarterCharacterScripts.']];
const LINKS = [
  ['RBXMonkey, by Cautioned', 'The best known Blender plugin. Also does R15, weapons and live sync. Asks for your Roblox sign-in.', 'https://github.com/Cautioned/Blender-Animations-Plugin'],
  ['R6 IK + FK rig, by Aeresei', 'A stronger R6 rig for when you know the basics. Its maker says it is not for a first animation.', 'https://devforum.roblox.com/t/r6-ik-fk-blender-rig-v222/3586405'],
  ['Roblox: using animations', 'How a published animation is played in a game.', 'https://create.roblox.com/docs/animation/using']];
const code = (name, loop) => `-- LocalScript in StarterPlayer > StarterCharacterScripts
local character = script.Parent
local animator = character:WaitForChild("Humanoid"):WaitForChild("Animator")

local animation = Instance.new("Animation")
animation.AnimationId = "rbxassetid://PUT_YOUR_ID_HERE" -- ${name}

local track = animator:LoadAnimation(animation)
${loop ? 'track.Looped = true\n' : ''}track:Play()
`;

let box = null, st = null, poll = 0, stopDoll = null, rig = null, start = 'blank', kind = 'Action', kindSet = false, seen = '', opened = 0;
const call = async (op, d = {}, wait = 20000) => { const r = await ask('animating', { op, ...d }, { reply: 'animatingDone', wait }); if (r.error) throw new Error(r.error); return r; };
const bad = (e) => { sound.play('error'); toast(e.message, 'bad'); };

const animating = {
  open(body) {
    if (!$('link[href="css/animating.css"]')) document.head.append(el('<link rel="stylesheet" href="css/animating.css">'));
    box = el(`<div class="an"><section class="an-new scroll">
      <div class="an-stage"><canvas aria-hidden="true"></canvas><p class="an-beta">Beta</p></div>
      <div class="an-form"><h3>New R6 animation</h3><p class="an-say">Blender opens with your character ready to pose. No plugin, no sign-in.</p>
        <div class="an-f"><span>Character</span><div class="an-rig"></div></div>
        <div class="an-f"><span>Start from</span><div class="an-start"></div></div>
        <div class="an-f"><span>It is for</span><div class="an-kind"></div></div>
        <div class="an-f"><span>Name</span><label class="field"><input maxlength="60" placeholder="My animation" aria-label="Name of the animation" spellcheck="false"></label></div>
        <div class="an-go"></div></div>
      </section><section class="an-side scroll"><div class="an-mine"></div><div class="an-how"></div></section></div>`);
    body.append(box); rigs(); kinds(); go(); how(); stopDoll = doll($('canvas', box), () => start);
    const starts = $('.an-start', box);
    for (const [v, l, tip] of LOOK) { const b = el(`<button class="an-pick" title="${esc(tip)}" aria-pressed="${v === start}">${esc(l)}</button>`); b.onclick = () => { start = v; if (!kindSet) { kind = KIND[v]; kinds(); } $$('button', starts).forEach((x) => x.setAttribute('aria-pressed', x === b)); sound.play('toggle'); }; starts.append(b); }
    look(); poll = setInterval(() => { if (!document.hidden) look(); }, 4000);
  },
  close() { clearInterval(poll); poll = 0; stopDoll?.(); stopDoll = null; box = null; seen = ''; },
  action(a) { if (a === 'search') { $('.an-form input', box)?.focus(); return true; } return false; },
  hints: () => [['search', 'Name it']],
};
export default animating;

function rigs() {
  const w = $('.an-rig', box), plain = el(`<button class="an-pick" aria-pressed="${!rig}">Plain R6</button>`), mine = el(`<button class="an-pick" aria-pressed="${!!rig}" title="In Studio: right-click your character, Save to File">${icon('folder')}${esc(rig ? rig.name : 'My character (.rbxm)')}</button>`);
  plain.onclick = () => { rig = null; sound.play('toggle'); rigs(); };
  mine.onclick = async () => { try { const r = await call('pick', {}, 0); if (r.path) { rig = r; sound.play('confirm'); } if (box) rigs(); } catch (e) { bad(e); } };
  w.replaceChildren(plain, mine, el(`<small>${rig ? 'If the file also has animations, you can open them from the panel in Blender.' : 'For your own: in Studio, right-click the character and choose Save to File.'}</small>`));
}
function kinds() { $('.an-kind', box).replaceChildren(choice(kind, KINDS, (v) => { kind = v; kindSet = true; }, 'What the animation is for')); }

function go() {
  $('.an-go', box).replaceChildren(button(st && !st.blender ? 'Get Blender and start' : 'Open in Blender', () => {
    const run = async () => {
      if (Date.now() - opened < 2500) return;
      opened = Date.now();
      try { await call('start', { rig: rig?.path || 'plain', name: $('.an-form input', box)?.value.trim() || 'My animation', kind, start }); sound.play('launch'); toast('Blender is opening. Look for the skyvaint panel on the right.', 'good'); } catch (e) { opened = 0; bad(e); }
    };
    if (st && !st.blender) need('BlenderFoundation.Blender', 'Blender is the free 3D program you animate in.', () => { look(); run(); }); else run();
  }, { main: true, ic: 'play' }), el(`<small>${st ? (st.blender ? `Blender ${esc((st.version || '').split(' ')[0])}` : 'Blender 4.2 or newer is needed. It is free.') : ''}</small>`));
}

async function look() {
  let r; try { r = await call('state'); } catch { return; }
  if (!box) return; const was = st; st = r; if (!was || was.blender !== r.blender || !$('.an-go small', box).textContent) go();
  const now = JSON.stringify(r.items); if (now === seen) return;
  const fresh = seen && r.items.find((i) => i.sentAt && !(was?.items || []).some((o) => o.path === i.path && o.sentAt === i.sentAt)); seen = now; mine();
  if (fresh) { sound.play('star'); toast(`${fresh.name} is ready for Roblox`, 'good', { label: 'Show the file', run: () => call('show', { path: fresh.sent }).catch(bad) }); }
}

function mine() {
  const w = $('.an-mine', box); w.replaceChildren(el('<h3 class="sec"><span>Your animations</span></h3>'));
  if (!st.items.length) { w.append(el('<p class="empty"><b>Nothing here yet</b>What you make shows up here by itself.</p>')); return; }
  for (const i of st.items) {
    const n = el(`<div class="an-i ${i.sent ? 'ready' : ''}"><i class="an-dot" aria-hidden="true"></i><span class="grow"><b>${esc(i.name)}</b><small>${i.sent ? 'Ready for Roblox, saved ' + esc(fmt.ago(i.sentAt)) : 'Not saved for Roblox yet'}</small></span></div>`);
    n.append(button('Carry on', () => call('open', { path: i.path }).then(() => toast('Blender is opening.', 'good')).catch(bad), { quiet: true }));
    if (i.sent) n.append(button('Show the file', () => call('show', { path: i.sent }).catch(bad), { quiet: true, ic: 'folder' }), button('Copy the code', () => { send('copyText', { text: code(i.name) }); toast('Copied. Put your animation ID in it.', 'good'); }, { quiet: true, ic: 'copy' }));
    w.append(n);
  }
}

function how() {
  const w = $('.an-how', box), list = (a) => `<ol class="an-steps">${a.map(([b, t]) => `<li><b>${esc(b)}</b><span>${esc(t)}</span></li>`).join('')}</ol>`;
  w.innerHTML = `<h3 class="sec"><span>In Blender</span></h3>${list(STEPS)}<h3 class="sec"><span>Then in Roblox Studio</span></h3>${list(STUDIO)}<h3 class="sec"><span>Other good tools</span></h3>`;
  for (const [t, d, url] of LINKS) { const b = el(`<button class="an-l"><span class="grow"><b>${esc(t)}</b><small>${esc(d)}</small></span>${icon('out')}</button>`); b.onclick = () => { sound.play('confirm'); send('openUrl', { url }); }; w.append(b); }
}

// ---- the little R6 on the left: it does what you chose, so you see it before Blender opens. Same poses as the script.
const PARTS = [['Torso', null, [0, 0, 0], [0, 0, 0], [2, 2, 1], [163, 162, 165]], ['Head', 'Torso', [0, 1, 0], [0, .6, 0], [1.25, 1.25, 1.25], [163, 162, 165]],
  ['Right Arm', 'Torso', [-1, .5, 0], [-.5, -.5, 0], [1, 2, 1], [163, 162, 165]], ['Left Arm', 'Torso', [1, .5, 0], [.5, -.5, 0], [1, 2, 1], [163, 162, 165]],
  ['Right Leg', 'Torso', [-1, -1, 0], [.5, -1, 0], [1, 2, 1], [163, 162, 165]], ['Left Leg', 'Torso', [1, -1, 0], [-.5, -1, 0], [1, 2, 1], [163, 162, 165]]];
const Z = {}, stepping = (s) => ({ Torso: [5, -6 * s, 0, -.22], Head: [-4, 5 * s], 'Right Leg': [34 * s], 'Left Leg': [-34 * s], 'Right Arm': [-30 * s, 0, -4], 'Left Arm': [30 * s, 0, 4] });
const passing = (s) => ({ Torso: [4, 0, 2 * s, .03], Head: [-3], 'Right Leg': [12 * s], 'Left Leg': [-12 * s], 'Right Arm': [-6, 0, -4], 'Left Arm': [-6, 0, 4] });
const MOVES = {
  blank: [30, [[0, Z]]], walk: [24, [[0, stepping(1)], [6, passing(-1)], [12, stepping(-1)], [18, passing(1)], [24, stepping(1)]]],
  idle: [60, [[0, { 'Right Arm': [2, 0, -5], 'Left Arm': [2, 0, 5] }], [30, { Torso: [2, 0, 0, -.07], Head: [3], 'Right Arm': [6, 0, -8], 'Left Arm': [6, 0, 8] }], [60, { 'Right Arm': [2, 0, -5], 'Left Arm': [2, 0, 5] }]]],
  punch: [44, [[0, Z], [6, { Torso: [4, -36, 0, -.14], Head: [-2, 34], 'Right Arm': [-42, -20, -10], 'Left Arm': [74, -30, 0], 'Right Leg': [-24, -30, -4], 'Left Leg': [24, -34, 2] }],
    [9, { Torso: [10, 22, 0, -.24], Head: [-8, -20], 'Right Arm': [92, 22, 0, .3], 'Left Arm': [-40, 14, 10], 'Right Leg': [-42, 20, -6], 'Left Leg': [34, 22, 4] }],
    [13, { Torso: [9, 18, 0, -.2], Head: [-7, -17], 'Right Arm': [82, 18, 0, .12], 'Left Arm': [-34, 12, 10], 'Right Leg': [-37, 16, -6], 'Left Leg': [30, 18, 4] }], [20, Z], [44, Z]]] };
const FACES = [[0, 1, 3, 2, 0, -1], [4, 6, 7, 5, 0, 1], [0, 4, 5, 1, 1, -1], [2, 3, 7, 6, 1, 1], [0, 2, 6, 4, 2, -1], [1, 5, 7, 3, 2, 1]];
const rot = (x, y, z) => { // x forward, y round, z sideways; the same order as in Blender
  const [a, b, c] = [x, y, z].map((v) => v * Math.PI / 180), [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca];
};
const ap = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const mul = (a, b) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[j + 3] + a[i * 3 + 2] * b[j + 6]); return o; };

function doll(cv, which) {
  const g = cv.getContext('2d'), now = Object.fromEntries(PARTS.map((p) => [p[0], [0, 0, 0, 0]])); let raf = 0, t0 = performance.now(), last = '', prev = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw(t) {
    raf = requestAnimationFrame(draw); if (document.hidden || t - prev < 15) return; const dt = Math.min(.05, (t - prev) / 1000); prev = t;
    const w = which(); if (w !== last) { last = w; t0 = t; } const [len, keys] = MOVES[w], f = still ? 0 : ((t - t0) * .03) % len, dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    let i = 0; while (i < keys.length - 2 && keys[i + 1][0] <= f) i++; const a = keys[i], b = keys[i + 1] || a, u = b === a ? 0 : (f - a[0]) / (b[0] - a[0]), e = u * u * (3 - 2 * u), soft = 1 - Math.exp(-dt * 26);
    for (const [n] of PARTS) for (let k = 0; k < 4; k++) { const p = a[1][n]?.[k] || 0, q = b[1][n]?.[k] || 0; now[n][k] += (p + (q - p) * e - now[n][k]) * soft; }
    const yaw = rot(0, still ? 32 : 32 + Math.sin(t * .00035) * 22, 0), tilt = rot(9, 0, 0), cam = mul(tilt, yaw), S = Math.min(W / 6.4, H / 7.4), cx = W / 2, cy = H * .5, at = { }, faces = [];
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    // the floor: rings that breathe out from under the feet
    for (let k = 0; k < 4; k++) { const r = ((still ? 0 : t * .00022) + k / 4) % 1, c = ap(cam, [0, -3, 0]); g.beginPath(); g.ellipse(cx + c[0] * S, cy - c[1] * S, S * (1 + r * 2.4), S * (1 + r * 2.4) * .19, 0, 0, 7); g.strokeStyle = `rgba(40,200,255,${(1 - r) * .42})`; g.lineWidth = 1.2; g.stroke(); }
    for (const [n, par, piv, off, size, col] of PARTS) {
      const [x, y, z, up] = now[n], leg = /Arm|Leg/.test(n), base = par ? at[par] : { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], o: [0, 0, 0] }; // limbs hang down, so round and sideways turn the other way there
      const m = mul(base.m, leg ? mul(rot(0, -y, 0), rot(-x, 0, z)) : mul(rot(0, y, z), rot(x, 0, 0))), pv = ap(base.m, [piv[0], piv[1] + (par ? 0 : up), piv[2]]), o = pv.map((v, k) => v + base.o[k]); at[n] = { m, o };
      const pts = []; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const v = ap(m, [off[0] + sx * size[0] / 2, off[1] + sy * size[1] / 2, off[2] + sz * size[2] / 2]); pts.push(ap(cam, [v[0] + o[0], v[1] + o[1], v[2] + o[2]])); }
      for (const [p0, p1, p2, p3, ax, s] of FACES) { const nn = [0, 0, 0]; nn[ax] = s; const v = ap(cam, ap(m, nn)); if (v[2] <= .001) continue; const q = [p0, p1, p2, p3].map((k) => pts[k]); faces.push({ q, d: q.reduce((k, r) => k + r[2], 0) / 4, l: .42 + .5 * Math.max(0, v[0] * -.35 + v[1] * .62 + v[2] * .7), col, face: n === 'Head' && ax === 2 && s === 1 }); }
    }
    faces.sort((p, q) => p.d - q.d); g.lineJoin = 'round';
    for (const { q, l, col, face } of faces) {
      const P = q.map((v) => [cx + v[0] * S, cy - v[1] * S]); g.beginPath(); P.forEach((v, k) => g[k ? 'lineTo' : 'moveTo'](v[0], v[1])); g.closePath(); g.fillStyle = `rgb(${col.map((c) => Math.round(c * l))})`; g.fill(); g.strokeStyle = 'rgba(150,230,255,.32)'; g.lineWidth = 1; g.stroke();
      if (face) { const pt = (x, y) => { const s = (x + 1) / 2, r = (y + 1) / 2, [p0, p1, p2, p3] = P; return [0, 1].map((k) => (p0[k] * (1 - s) + p1[k] * s) * (1 - r) + (p3[k] * (1 - s) + p2[k] * s) * r); }; g.fillStyle = g.strokeStyle = '#0b0d12'; for (const x of [-.32, .32]) { const [ex, ey] = pt(x, .22); g.beginPath(); g.ellipse(ex, ey, S * .055, S * .12, 0, 0, 7); g.fill(); } g.beginPath(); g.moveTo(...pt(-.42, -.2)); g.quadraticCurveTo(...pt(0, -.72), ...pt(.42, -.2)); g.lineWidth = S * .065; g.lineCap = 'round'; g.stroke(); }
    }
  }
  raf = requestAnimationFrame(draw); return () => cancelAnimationFrame(raf);
}
