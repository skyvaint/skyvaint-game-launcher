// The wallpaper studio (Extras, Desktop): the wallpaper you are making in the middle, ready looks on the left, everything about
// it on the right. The picture in the middle is drawn by the same file as the desktop itself (../../js/wallart.js), so what you
// see here is what the desktop shows. Every change is kept at once; Undo goes back.
import { send, ask } from '../host.js';
import { store, save, changed } from '../store.js';
import { sound } from '../sound.js';
import { SCENES, hold } from '../backdrop.js';
import { FONTS } from '../desk.js';
import { $, $$, el, esc, icon, menu, question, confirm, toast, button, iconButton, slider, picker, toggle, choice, clamp, layer, layers } from '../ui.js';

const clone = (o) => JSON.parse(JSON.stringify(o)), theme = () => ({ accent: store.cfg.theme.accent || '#28c8ff', accent2: store.cfg.theme.accent2 || '#8f5bff' });
export const desk = () => (store.cfg.desktop ||= { enabled: false, sameOnAll: true, all: { kind: 'vfx', vfx: 'aurora' }, screens: {} });

// Ready looks. No colours in one means it follows the theme.
const LOOKS = [
  ['Ringed world', { kind: 'gradient', stops: ['#000104', '#04101f', '#01030a'], fx: 'hyper', fxAmount: 0.35, fxSpeed: 0.35, planet: { on: true, x: 50, y: 50, size: 0.44, ring: 1, tilt: -16, spin: 1 }, vig: 0.4 }],
  ['Horizon', { kind: 'gradient', stops: ['#000205', '#03101e'], fx: 'meteors', fxAmount: 0.8, planet: { on: true, x: 50, y: 118, size: 1.25, ring: 0, tilt: 0, spin: 1 }, text: { clock: true, date: true, x: 50, y: 30, size: 17, weight: 200 } }],
  ['Orrery', { kind: 'color', color: '#010207', fx: 'orbits', fxAmount: 1.3, planet: { on: true, x: 50, y: 48.5, size: 0.16, ring: 0.8, tilt: 12, spin: 1.4 }, vig: 0.5 }],
  ['Aurora', { kind: 'vfx', vfx: 'aurora', fx: 'fireflies', fxAmount: 0.8, vig: 0.35 }],
  ['Constellations', { kind: 'gradient', stops: ['#01030a', '#071229', '#02040c'], fx: 'net', fxAmount: 1.1, vig: 0.4 }],
  ['Neon road', { kind: 'gradient', stops: ['#05010f', '#1a0533', '#05010f'], fx: 'grid', colorA: '#19e3ff', colorB: '#ff2fa8', vig: 0.4 }],
  ['Star flight', { kind: 'color', color: '#000000', fx: 'hyper', fxSpeed: 0.8 }],
  ['Dot sea', { kind: 'gradient', stops: ['#010409', '#04172b'], fx: 'cloth', vig: 0.4 }],
  ['Winter night', { kind: 'gradient', stops: ['#050b1c', '#12294d', '#0a1730'], fx: 'snow', colorA: '#bfe2ff', colorB: '#7fb0ff', vig: 0.4 }],
  ['Rainy window', { kind: 'gradient', stops: ['#05080d', '#152231', '#070b11'], fx: 'rain', colorA: '#9fc4e8', colorB: '#5f86b0', vig: 0.6, grain: 0.3 }],
  ['Embers', { kind: 'gradient', stops: ['#050100', '#1e0702', '#380f03'], fx: 'embers', colorA: '#ff8a2b', colorB: '#ff4a1f', colorC: '#ffd28a', vig: 0.5 }],
  ['Blossom', { kind: 'gradient', stops: ['#1b0f2b', '#5a2a55', '#a4566f'], fx: 'petals', colorA: '#ffc0d9', colorB: '#ff8fb8', vig: 0.4 }],
  ['Plasma', { kind: 'color', color: '#000000', fx: 'plasma', grain: 0.4 }],
  ['Circuits', { kind: 'color', color: '#010605', fx: 'circuit', colorA: '#3dffb0', colorB: '#19c4ff', vig: 0.5 }],
  ['Falling code', { kind: 'color', color: '#000400', fx: 'code', colorA: '#38ff7a', colorB: '#12b84c', vig: 0.5 }],
  ['Hexagons', { kind: 'color', color: '#020308', fx: 'hex', vig: 0.4 }],
  ['Soft lights', { kind: 'gradient', stops: ['#0a0410', '#1a0b22'], fx: 'bokeh', colorA: '#ff9d5c', colorB: '#ff4f8b', grain: 0.2 }],
  ['Only the time', { kind: 'color', color: '#000000', fx: '', text: { clock: true, date: true, x: 50, y: 50, size: 24, weight: 200 } }],
];
const PAIRS = [['', ''], ['#28c8ff', '#8f5bff'], ['#19e3ff', '#ff2fa8'], ['#3dffb0', '#19c4ff'], ['#ff8a2b', '#ff3d5a'], ['#ffd36b', '#ff8a2b'], ['#ff8fb8', '#a06bff'], ['#ffffff', '#8fa8c8'], ['#ff3b3b', '#7a0f1f'], ['#b6ff5c', '#1fd18a']];
const LIGHTS = [['aurora', 'Aurora'], ['stars', 'Stars'], ['grid', 'Grid'], ['lines', 'Lines'], ['waves', 'Waves'], ['storm', 'Aurora storm']];
const per = (v) => `${Math.round(v * 100)}%`, times = (v) => `${(+v).toFixed(2)}×`, px = (v) => (v ? `${v} px` : 'None');

// The drawing file and the sheets, loaded the first time.
let art = null;
const tools = () => (art ||= Promise.all([new Promise((ok, no) => { if (window.SVArt) return ok(); const s = document.createElement('script'); s.src = '../js/wallart.js'; s.onload = ok; s.onerror = () => { art = null; no(new Error('The drawing part is missing')); }; document.head.append(s); }), ...['scene', 'wall'].map((n) => new Promise((ok) => { const l = el(`<link rel="stylesheet" href="css/${n}.css">`); l.onload = l.onerror = ok; document.head.append(l); }))]));
// A small moving picture of the wallpaper, for the Desktop page. Stops by itself when it leaves the page.
export async function mini(box, look) { await tools(); const a = window.SVArt.mount(box); a.set({ ...look, fps: 24 }, theme()); const t = setInterval(() => { if (!box.isConnected || layers.length && !box.closest('.sc')) { if (!box.isConnected) { clearInterval(t); a.stop(); } else a.pause(true); } else a.pause(document.hidden); }, 700); return a; }

const files = async () => { const r = await ask('pickFile', { kind: 'medias' }, { reply: 'filePicked', wait: 0 }); return r.urls || (r.url ? [r.url] : []); }, film = (u) => /\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(u);

export async function studio(screens, done) {
  try { await tools(); } catch (e) { return toast(e.message, 'bad'); }
  const d = desk(); let at = d.sameOnAll === false && screens.length > 1 ? screens[0].name : '', past = [], next = [], bare = false, thumbs = [], gone = false;
  const w = () => (at ? ((d.screens ||= {})[at] ||= clone(d.all || {})) : (d.all ||= { kind: 'vfx', vfx: 'aurora' })), put = (o) => { if (at) d.screens[at] = o; else d.all = o; };
  const node = el(`<div class="veil sc-veil"><section class="sc wl" role="dialog" aria-label="Wallpaper studio"><header><h2>Wallpaper</h2><span class="wl-where"></span><span class="grow"></span><span class="sc-tools"></span></header>
    <aside class="sc-left"><div class="sc-add"></div><div class="wl-looks scroll"></div></aside><div class="sc-mid"><div class="wl-stage"><div class="wl-screen"><div class="wl-art"></div><div class="wl-icons" hidden></div><i class="wl-g x" hidden></i><i class="wl-g y" hidden></i></div></div><p class="sc-tip">Drag the planet or the words to move them, turn the wheel over them for their size. They catch the middle; Alt lets them go anywhere.</p></div><aside class="sc-right scroll"></aside></section></div>`);
  const right = $('.sc-right', node), screen = $('.wl-screen', node), looks = $('.wl-looks', node), l0 = layer(node, { action: (a) => a === 'back' && (bare ? full(false) : l0.close(), sound.play('back'), true), onClose: () => { gone = true; hold('studio', false); view.stop(); thumbs.forEach((t) => t.stop()); removeEventListener('keydown', keys, true); ro.disconnect(); save(); done?.(); } });
  hold('studio', true); let last = JSON.stringify(w()); const view = window.SVArt.mount($('.wl-art', node));

  // ---- keeping, and going back
  const keep = () => { save(); changed('desktop'); }, draw = () => view.set(w(), theme());
  let marking = 0; const mark = () => { clearTimeout(marking); const s = JSON.stringify(w()); if (s === last) return; past.push(last); if (past.length > 60) past.shift(); next = []; last = s; head(); };
  const change = (now) => { draw(); keep(); clearTimeout(marking); if (now) mark(); else marking = setTimeout(mark, 450); };
  const back = (from, to) => { mark(); if (!from.length) return; to.push(last); last = from.pop(); put(JSON.parse(last)); draw(); keep(); head(); props(); sound.play('toggle'); };
  const wear = (o) => { mark(); const { fps } = w(); put({ ...clone(o), ...(fps ? { fps } : {}) }); change(true); props(); sound.play('pick'); };
  const swap = (to) => { mark(); clearTimeout(marking); past = []; next = []; at = to; if (to && d.sameOnAll !== false) { d.sameOnAll = false; for (const s of screens) (d.screens ||= {})[s.name] ||= clone(d.all || {}); keep(); } last = JSON.stringify(w()); fit(); draw(); head(); props(); };

  // ---- the top line
  function head() {
    const where = $('.wl-where', node); where.replaceChildren(); if (screens.length > 1) where.append(choice(at, [['', 'Every screen'], ...screens.map((s, i) => [s.name, `Screen ${i + 1}`])], (v) => { if (v) return swap(v); d.sameOnAll = true; d.all = clone(w()); keep(); swap(''); }, 'Which screen'));
    const u = iconButton('undo', 'Undo (Ctrl+Z)', () => back(past, next)), r = iconButton('redo', 'Redo (Ctrl+Y)', () => back(next, past)); u.disabled = !past.length; r.disabled = !next.length;
    $('.sc-tools', node).replaceChildren(u, r, iconButton('dice', 'Surprise me', chance), iconButton('grip', 'Show desktop icons over it', () => { const n = $('.wl-icons', node); n.hidden = !n.hidden; }), iconButton('full', 'See it big', () => full(true)), button('Keep this look', keepLook, { quiet: true, ic: 'star' }), button(d.enabled ? 'On your desktop' : 'Put it on my desktop', () => { d.enabled = !d.enabled; keep(); head(); sound.play(d.enabled ? 'star' : 'back'); toast(d.enabled ? 'It is on your desktop' : 'Windows shows its own wallpaper again', 'good'); }, { main: !d.enabled, ic: d.enabled ? 'check' : 'power', tip: d.enabled ? 'Every change shows there at once. Click to turn it off' : '' }), iconButton('x', 'Close', () => l0.close()));
  }
  const full = (on) => { bare = on; node.classList.toggle('bare', on); if (on) toast('Esc or a click brings the tools back'); requestAnimationFrame(fit); };
  const chance = () => { const [, o] = LOOKS[Math.floor(Math.random() * LOOKS.length)], [a, b] = PAIRS[Math.floor(Math.random() * PAIRS.length)], x = clone(o); if (Math.random() < 0.6 && !x.colorA) { x.colorA = a; x.colorB = b; } if (Math.random() < 0.3) x.planet = { on: true, x: 20 + Math.random() * 60, y: 30 + Math.random() * 50, size: 0.15 + Math.random() * 0.5, ring: Math.random() < 0.7 ? 1 : 0, tilt: Math.round(Math.random() * 50 - 25), spin: 1 }; wear(x); };

  // ---- ready looks, and your own
  const mine = () => (store.own.walls ||= []);
  async function keepLook() { const v = await question({ title: 'Keep this look', fields: [{ key: 'n', label: 'Its name', need: true }], ok: 'Keep it' }); if (!v || gone) return; mine().unshift({ id: Date.now().toString(36), name: v.n.trim().slice(0, 40), look: clone(w()) }); save(); list(); toast('Kept, on the left', 'good'); }
  function list() {
    thumbs.forEach((t) => t.stop()); thumbs = []; const queue = [], top = looks.scrollTop;
    const card = (name, o, own) => { const b = el(`<button class="wl-c" title="${esc(name)}"><span class="wl-m"></span><span class="cut">${esc(name)}</span></button>`); b.onclick = () => wear(o); queue.push([$('.wl-m', b), o]); if (own) b.oncontextmenu = (e) => { e.preventDefault(); menu(b, [{ icon: 'edit', label: 'Another name', run: async () => { const v = await question({ title: 'Its name', fields: [{ key: 'n', label: 'Name', value: own.name, need: true }] }); if (v) { own.name = v.n.trim().slice(0, 40); save(); list(); } } }, { icon: 'reload', label: 'Replace it with what I see', run: () => { own.look = clone(w()); save(); list(); } }, { icon: 'trash', label: 'Take it away', run: async () => { if (await confirm(`Take ${own.name} away?`, 'Your desktop stays as it is.', 'Take it away')) { store.own.walls = mine().filter((x) => x !== own); save(); list(); } } }]); }; return b; };
    const group = (n, cards) => { const g = el(`<div class="wl-set"></div>`); g.append(...cards); return [el(`<h3>${n}</h3>`), g]; };
    looks.replaceChildren(...(mine().length ? group('Yours', mine().map((m) => card(m.name, m.look, m))) : []), ...group('Ready-made', LOOKS.map(([n, o]) => card(n, o)))); looks.scrollTop = top;
    // One small picture after another, only for those in view; each stands still once it is drawn.
    const seen = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); line.push(queue.find((q) => q[0] === e.target)); run(); } }, { root: looks, rootMargin: '80px' }), line = []; let busy = false; queue.forEach((q) => seen.observe(q[0]));
    const run = async () => { if (busy) return; busy = true; while (line.length && !gone) { const [box, o] = line.shift(); if (!box.isConnected) continue; const t = window.SVArt.mount(box); thumbs.push(t); t.set({ ...o, fps: 30, ...(o.kind === 'slides' ? { kind: 'image', src: o.list?.find((u) => !film(u)) || '' } : {}) }, theme()); await new Promise((r) => setTimeout(r, 420)); if (!gone) t.freeze(); } busy = false; };
  }
  $('.sc-add', node).append(...[['image', 'Picture', (u) => ({ kind: 'image', src: u[0] })], ['film', 'Video', (u) => ({ kind: 'video', src: u[0] })], ['layers', 'Slides', (u) => ({ kind: 'slides', list: u, every: 10 })]].map(([ic, n, make], i) => {
    const b = el(`<button>${icon(ic)}<span>${n}</span></button>`); b.onclick = async () => { const u = i === 2 ? await files() : [(await ask('pickFile', { kind: i ? 'video' : 'image' }, { reply: 'filePicked', wait: 0 })).url].filter(Boolean); if (!u.length || gone) return; const o = { ...w(), ...make(u) }; if (w().kind !== o.kind && !w().src && !w().list) { o.fx = ''; o.planet = { ...o.planet, on: false }; } wear(o); }; return b;
  }));

  // ---- the screen in the middle: its own shape, and things you can drag
  const shape = () => { const s = screens.find((x) => x.name === at) || screens[0], m = /(\d{3,5})\s*[×x]\s*(\d{3,5})/.exec(s?.label || ''); return m ? m[1] / m[2] : innerWidth / innerHeight; };
  function fit() { const b = $('.wl-stage', node).getBoundingClientRect(), r = shape(), W = Math.min(b.width, b.height * r); screen.style.width = `${Math.floor(W)}px`; screen.style.height = `${Math.floor(W / r)}px`; }
  const ro = new ResizeObserver(fit); ro.observe($('.wl-stage', node));
  $('.wl-icons', node).innerHTML = Array.from({ length: 9 }, () => '<span><i></i><b></b></span>').join('');
  const hit = (e) => { const r = screen.getBoundingClientRect(), o = w(), t = view.text.getBoundingClientRect(); if (!view.text.hidden && e.clientX > t.left - 8 && e.clientX < t.right + 8 && e.clientY > t.top - 8 && e.clientY < t.bottom + 8) return o.text; const p = o.planet; if (p?.on) { const R = Math.max(16, r.height * 0.5 * (p.size ?? 0.42)); if (Math.hypot(e.clientX - r.left - (r.width * (p.x ?? 50)) / 100, e.clientY - r.top - (r.height * (p.y ?? 50)) / 100) < R) return p; } return null; };
  let drag = null; const gx = $('.wl-g.x', node), gy = $('.wl-g.y', node);
  screen.onpointerdown = (e) => { if (e.button) return; if (bare) { full(false); return; } const o = hit(e); if (!o) return; mark(); drag = { o, x: e.clientX, y: e.clientY, sx: o.x ?? 50, sy: o.y ?? 50 }; screen.setPointerCapture(e.pointerId); e.preventDefault(); };
  screen.onpointermove = (e) => {
    if (!drag) { screen.style.cursor = !bare && hit(e) ? 'move' : ''; return; } const r = screen.getBoundingClientRect(), one = (v) => Math.round(v * 10) / 10, near = (v) => (!e.altKey && Math.abs(v - 50) < 1.4 ? 50 : one(v));
    drag.o.x = near(clamp(drag.sx + ((e.clientX - drag.x) / r.width) * 100, -40, 140)); drag.o.y = near(clamp(drag.sy + ((e.clientY - drag.y) / r.height) * 100, -80, 180)); gx.hidden = drag.o.x !== 50; gy.hidden = drag.o.y !== 50; change();
  };
  screen.onpointerup = screen.onpointercancel = () => { if (!drag) return; drag = null; gx.hidden = gy.hidden = true; mark(); };
  screen.addEventListener('wheel', (e) => { const o = !bare && hit(e); if (!o) return; e.preventDefault(); const up = e.deltaY < 0 ? 1.06 : 1 / 1.06; if (o === w().text) o.size = Math.round(clamp((o.size ?? 14) * up, 2, 60) * 10) / 10; else o.size = Math.round(clamp((o.size ?? 0.42) * up, 0.05, 2.4) * 100) / 100; change(); clearTimeout(drag0); drag0 = setTimeout(props, 300); }, { passive: false }); let drag0 = 0;
  const keys = (e) => { if (layers.at(-1) !== l0 || e.target.matches?.('input, textarea, select') || !(e.ctrlKey || e.metaKey)) return; const f = e.code === 'KeyZ' ? () => (e.shiftKey ? back(next, past) : back(past, next)) : e.code === 'KeyY' ? () => back(next, past) : null; if (f) { e.preventDefault(); e.stopImmediatePropagation(); f(); } }; addEventListener('keydown', keys, true);

  // ---- everything about it
  const closed = new Set();
  function props() {
    if (gone) return; const o = w(), top = right.scrollTop, [ta, tb] = [theme().accent, theme().accent2]; right.replaceChildren();
    const sec = (n) => { const s = el(`<details ${closed.has(n) ? '' : 'open'}><summary>${n}</summary></details>`); s.ontoggle = () => (s.open ? closed.delete(n) : closed.add(n)); right.append(s); return s; }, on = (b, k, v, again) => { b[k] = v; change(again); if (again) props(); };
    const line = (s, n, c) => { const r = el(`<div class="sc-p"><span>${n}</span></div>`); r.append(c); s.append(r); }, rng = (s, b, n, k, min, max, step, std, say = per) => line(s, n, slider(b[k] ?? std, (v) => on(b, k, v), { min, max, step, say, label: n })), pck = (s, b, n, k, l, std, again) => line(s, n, picker(b[k] ?? std, l, (v) => on(b, k, v, again), n)), flp = (s, b, n, k, again, std = false) => line(s, n, toggle(b[k] ?? std, (v) => on(b, k, v, again), n));
    const col = (s, b, n, k, std, none = 'Like the theme') => { const c = el(`<span class="sc-col"><label class="hue" style="--c:${esc(b[k] || std)}"><input type="color" value="${esc((b[k] || std).slice(0, 7))}" aria-label="${esc(n)}"><i></i></label></span>`), i = $('input', c); i.oninput = () => { on(b, k, i.value); $('.hue', c).style.setProperty('--c', i.value); }; i.onchange = () => props(); if (none && b[k]) { const x = el(`<button class="sc-x">${none}</button>`); x.onclick = () => on(b, k, '', true); c.append(x); } line(s, n, c); };
    let s = sec('Behind everything');
    pck(s, o, 'It is', 'kind', [['gradient', 'Flowing colours'], ['vfx', 'Moving light'], ['image', 'A picture or GIF'], ['video', 'A video'], ['slides', 'Slides'], ['color', 'One colour'], ['none', 'Nothing']], 'none', true); const k = o.kind;
    if (k === 'gradient') {
      const st = (o.stops ||= ['#02040a', '#0b1f3a']), row = el('<span class="sc-col wl-stops"></span>'); st.forEach((c, i) => { const h = el(`<label class="hue" style="--c:${esc(c)}"><input type="color" value="${esc(c)}" aria-label="Colour ${i + 1}"><i></i></label>`), n = $('input', h); n.oninput = () => { st[i] = n.value; h.style.setProperty('--c', n.value); change(); }; if (st.length > 2) h.oncontextmenu = (e) => { e.preventDefault(); st.splice(i, 1); change(true); props(); }; h.title = st.length > 2 ? 'Right-click takes it away' : ''; row.append(h); });
      if (st.length < 5) row.append(iconButton('plus', 'One more colour', () => { st.push(st.at(-1)); change(true); props(); })); line(s, 'Colours', row); pck(s, o, 'Shape', 'shape', [['line', 'Across'], ['round', 'From the middle']], 'line', true); if (o.shape !== 'round') rng(s, o, 'Direction', 'angle', 0, 360, 5, 160, (v) => `${v}°`); line(s, 'It flows', toggle(!o.still, (v) => on(o, 'still', !v, true), 'It flows')); if (!o.still) rng(s, o, 'Speed', 'speed', 0.1, 4, 0.05, 1, times);
    } else if (k === 'vfx') { pck(s, o, 'Which light', 'vfx', LIGHTS, 'aurora'); rng(s, o, 'Speed', 'speed', 0.1, 3, 0.05, 1, times); }
    else if (k === 'image' || k === 'video') {
      s.append(button(o.src ? 'Another one' : 'Choose from this PC', async () => { const u = (await ask('pickFile', { kind: k }, { reply: 'filePicked', wait: 0 })).url; if (u && !gone) on(o, 'src', u, true); }, { ic: 'folder' })); if (k === 'image') s.append(button('From the web', async () => { const v = await question({ title: 'A picture from the web', text: 'The address of the picture itself, starting with https. The desktop reads it from that site each time it starts.', fields: [{ key: 'u', label: 'Address', value: /^https:\/\/(?!media\.skyvaint)/.test(o.src || '') ? o.src : '', hint: 'https://…/picture.jpg', need: true }] }); if (!v || gone) return; if (!/^https:\/\/\S+$/i.test(v.u.trim())) return toast('It has to start with https://', 'bad'); on(o, 'src', v.u.trim(), true); }, { quiet: true, ic: 'globe' }));
      if (o.src) { pck(s, o, 'Fit', 'fit', [['cover', 'Fill the screen'], ['contain', 'All of it'], ['fill', 'Stretch']], 'cover'); flp(s, o, 'Moves closer, slowly', 'zoom'); if (k === 'video') rng(s, o, 'Speed', 'speed', 0.25, 3, 0.05, 1, times); if (k === 'image' && /^https:\/\/media\.skyvaint/.test(o.src)) s.append(button('Also use it in Windows', () => send('setWindowsWallpaperFrom', { src: o.src }), { quiet: true, ic: 'image', tip: 'Windows keeps this picture when skyvaint utility is closed' })); }
    } else if (k === 'slides') {
      const l = (o.list ||= []), g = el('<div class="wl-slides"></div>'); l.forEach((u, i) => { const b = el(`<button title="Take it away" aria-label="Take picture ${i + 1} away">${film(u) ? icon('film') : `<img src="${esc(u)}" alt="">`}${icon('x')}</button>`); b.onclick = () => { l.splice(i, 1); change(true); props(); }; g.append(b); }); s.append(g, button('Add pictures or videos', async () => { const u = await files(); if (u.length && !gone) { l.push(...u); change(true); props(); } }, { ic: 'plus' }));
      pck(s, o, 'Next one after', 'every', [[0.5, 'Half a minute'], [1, 'A minute'], [5, '5 minutes'], [10, '10 minutes'], [30, 'Half an hour'], [60, 'An hour'], [1440, 'A day']], 10); flp(s, o, 'In any order', 'mix'); pck(s, o, 'Fit', 'fit', [['cover', 'Fill the screen'], ['contain', 'All of it'], ['fill', 'Stretch']], 'cover'); flp(s, o, 'Move closer, slowly', 'zoom');
    } else if (k === 'color') col(s, o, 'The colour', 'color', '#000000', '');

    s = sec('Moving scene'); pck(s, o, 'Scene', 'fx', SCENES.filter(([x]) => x !== 'mine').map(([x, n]) => [x === 'off' ? '' : x, n]), '', true);
    if (o.fx) { rng(s, o, 'How much', 'fxAmount', 0.2, 2.5, 0.05, 1); rng(s, o, 'Speed', 'fxSpeed', 0, 3, 0.05, 1, times); rng(s, o, 'Size', 'fxSize', 0.4, 3, 0.05, 1); rng(s, o, 'Brightness', 'fxLight', 0.1, 1.6, 0.05, 1); }

    s = sec('Colours'); const pals = el('<div class="wl-pals"></div>'); for (const [a, b] of PAIRS) { const p = el(`<button class="${(o.colorA || '') === a && (o.colorB || '') === b ? 'on' : ''}" style="--a:${a || ta};--b:${b || tb}" title="${a ? '' : 'Like the theme'}" aria-label="${a ? `${a} and ${b}` : 'Like the theme'}"></button>`); p.onclick = () => { o.colorA = a; o.colorB = b; change(true); props(); }; pals.append(p); } s.append(pals); col(s, o, 'First', 'colorA', ta); col(s, o, 'Second', 'colorB', tb); col(s, o, 'Third', 'colorC', '#ffffff', 'White');

    s = sec('Planet'); const p = (o.planet ||= { on: false }); flp(s, p, 'Show a planet', 'on', true); if (p.on) { rng(s, p, 'Size', 'size', 0.05, 2.4, 0.01, 0.42); rng(s, p, 'Ring', 'ring', 0, 1.5, 0.05, 1, (v) => (v ? per(v) : 'None')); rng(s, p, 'Tilt', 'tilt', -90, 90, 1, -14, (v) => `${v}°`); rng(s, p, 'Turns', 'spin', 0, 6, 0.1, 1, (v) => (v ? times(v) : 'Stands still')); col(s, p, 'Its light', 'a', o.colorA || ta, 'Like the rest'); col(s, p, 'Second light', 'b', o.colorB || tb, 'Like the rest'); }

    s = sec('Clock and words'); const t = (o.text ||= {}); flp(s, t, 'The time', 'clock', true); if (t.clock) { flp(s, t, 'With seconds', 'seconds'); flp(s, t, '12 hours', 'h12'); } flp(s, t, 'The date', 'date', true); const say = el('<div class="field tall"><textarea rows="2" spellcheck="false" placeholder="Your own words" aria-label="Your own words"></textarea></div>'), ti = $('textarea', say); ti.value = t.say || ''; const had = !!(t.clock || t.date || t.say); ti.oninput = () => on(t, 'say', ti.value.slice(0, 200)); ti.onchange = () => { if (!!(t.clock || t.date || t.say) !== had) props(); }; s.append(say);
    if (had) { pck(s, t, 'Font', 'font', [['', 'Segoe UI'], ...FONTS.map((f) => [f, f])], ''); pck(s, t, 'Thickness', 'weight', [[200, 'Thin'], [300, 'Light'], [400, 'Regular'], [600, 'Semibold'], [800, 'Black']], 300); rng(s, t, 'Size', 'size', 2, 60, 0.5, 14, (v) => `${v}%`); rng(s, t, 'How visible', 'light', 0.1, 1, 0.05, 1); col(s, t, 'Colour', 'color', '#ffffff', 'White'); flp(s, t, 'Glow', 'glow', true, true); if (t.glow !== false) col(s, t, 'Its glow', 'glowColor', o.colorA || ta, 'Like the rest'); }

    s = sec('Finish'); rng(s, o, 'Darker', 'dim', 0, 0.9, 0.05, 0); rng(s, o, 'Dark corners', 'vig', 0, 1, 0.05, 0); rng(s, o, 'Film grain', 'grain', 0, 1, 0.05, 0); rng(s, o, 'Blur', 'blur', 0, 40, 1, 0, px); rng(s, o, 'Colour strength', 'sat', 0, 2, 0.05, 1); rng(s, o, 'Contrast', 'con', 0.5, 1.6, 0.05, 1); rng(s, o, 'Shift the colours', 'hue', 0, 360, 5, 0, (v) => `${v}°`); s.append(el('<p class="faint">The last four change what is behind everything, not the scene, the planet or the words.</p>'));
    s = sec('Cost'); pck(s, o, 'Pictures a second', 'fps', [[15, '15, lightest'], [24, '24'], [30, '30'], [60, '60, smoothest']], 30); right.scrollTop = top;
  }
  head(); list(); props(); fit(); draw(); sound.play('open'); return l0;
}
