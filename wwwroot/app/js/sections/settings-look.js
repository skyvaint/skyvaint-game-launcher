// The part of Settings about how things look and feel: the theme gallery, the theme maker, the scene behind everything, the
// planet, the mouse, letters and shapes, ambience, modes, streamer mode and your own keys.
import { store, save, changed, set } from '../store.js';
import { ask } from '../host.js';
import { sound } from '../sound.js';
import { $, $$, el, esc, icon, row, button, iconButton, choice, slider, question, confirm, toast, menu, sheet, fmt } from '../ui.js';
import { at, flip, pick, range, colour, words, go, own, keys } from '../settings-parts.js';
import { THEMES, COLOURS, FAMILIES, familyOf, themeOf, allThemes, colours } from '../themes.js';
import { grow, HARMONY, contrast, strongest, toLch, fromLch, isHex } from '../colour.js';
import * as looks from '../looks.js';
import * as modes from '../modes.js';
import * as mix from '../mix.js';
import { SCENES } from '../backdrop.js';
import { CURSORS, TRAILS, CLICKS, cursorUrl, click } from '../pointer.js';
import { ACTIONS } from '../keymap.js';

const S = (p) => 'skyvaint.' + p, pct = (v) => Math.round(v * 100) + '%', found = (title, text, words = '') => ({ title, text, words, jump: true });
const swatch = (c) => `<span class="sw4">${[c.bg, c.panel, c.accent, c.heading, c.extra].map((x) => `<i style="background:${esc(x)}"></i>`).join('')}</span>`;

// ================================================================ the gallery
let fam = 'all', q = '';
export function gallery(again) {
  const box = el('<div class="gal"><div class="gal-top"><label class="field">' + icon('search') + '<input type="search" placeholder="Find a theme or a colour" spellcheck="false" aria-label="Find a theme"></label><span class="num dim"></span></div><div class="gal-f" role="tablist"></div><div class="words themes" role="radiogroup" aria-label="Theme"></div></div>'), i = $('input', box), chips = $('.gal-f', box), list = $('.themes', box); i.value = q;
  const HUE = [['red', 25], ['orange', 60], ['yellow', 100], ['green', 145], ['cyan', 200], ['blue', 255], ['purple', 300], ['pink', 350]], near = (h, a) => { const [, c, x] = toLch(h); return c > 0.05 && Math.abs(((x - a + 540) % 360) - 180) < 24; };
  const draw = () => {
    const s = q.toLowerCase().trim(), hue = HUE.find((h) => h[0] === s), T = store.own.themes; let l = allThemes().filter(([k, t]) => (fam === 'all' ? true : fam === 'fav' ? T.fav.includes(k) : fam === 'mine' ? k.startsWith('my:') : familyOf(k) === fam && !k.startsWith('my:')) && (!s || t.name.toLowerCase().includes(s) || (hue && near(t.c.accent, hue[1])) || familyOf(k) === s));
    chips.replaceChildren(...FAMILIES.map(([k, n]) => { const b = el(`<button class="chip ${fam === k ? 'on' : ''}" role="tab" aria-selected="${fam === k}">${esc(n)}</button>`); b.onclick = () => { fam = k; sound.play('toggle'); draw(); }; return b; })); $('.num', box).textContent = fmt.plural(l.length, 'theme');
    list.replaceChildren(...l.map(([k, t]) => {
      const c = t.c, b = el(`<div class="th" style="--a:${c.accent};--h:${c.heading};--p:${c.panel}"><button role="radio" aria-checked="${k === store.own.look.theme}">${swatch(c)}<b class="cut">${esc(t.name)}</b></button></div>`), one = $('button', b), star = iconButton(T.fav.includes(k) ? 'starOn' : 'star', 'Favourite', () => { const yes = looks.favourite(k); sound.play('star'); star.innerHTML = icon(yes ? 'starOn' : 'star'); star.classList.toggle('on', yes); }, T.fav.includes(k) ? 'on' : '');
      one.onclick = () => { looks.show(null); looks.useTheme(k); again(); }; one.onpointerenter = () => looks.show(k); one.onpointerleave = () => looks.show(null); one.onfocus = () => { if (document.body.dataset.input !== 'mouse') looks.show(k); }; one.onblur = () => looks.show(null); b.append(star);
      b.oncontextmenu = (e) => { e.preventDefault(); options(k, { x: e.clientX, y: e.clientY }, again); }; return b;
    })); if (!l.length) list.append(el(`<p class="empty">${fam === 'fav' && !s ? 'The star on a theme puts it here.' : fam === 'mine' && !s ? 'Themes you make under Theme maker are kept here.' : 'No theme by that name. A colour works too: blue, pink, green.'}</p>`));
  };
  i.oninput = () => { q = i.value; draw(); }; draw(); return box;
}
function options(k, at0, again) {
  const t = themeOf(k), my = k.startsWith('my:');
  menu(at0, [{ head: t.name }, { icon: 'check', label: 'Use it', run: () => { looks.useTheme(k); again(); } }, { icon: 'copy', label: 'Copy its code', sub: 'Anyone can paste it in their theme maker', run: () => copy(looks.codeOf(k)) }, { icon: 'edit', label: my ? 'Change it' : 'Make my own from it', run: () => { load(k); import('../main.js').then((m) => m.app.go('settings', 'maker')); } }, my && { icon: 'trash', label: 'Delete it', danger: true, run: () => bin(k, again) }]);
}
const copy = (text) => navigator.clipboard.writeText(text).then(() => toast('Copied', 'good')).catch(() => toast('Windows did not let the page copy', 'bad'));
function bin(k, again) { const t = looks.forget(k); again(); if (t) toast(`${t.name} is deleted`, '', { label: 'Undo', run: () => { looks.keep(t); again(); } }); }

export const themeRows = (again) => {
  const t = store.own.themes, names = allThemes().map(([k, x]) => [k, x.name]), pools = [['all', 'Any theme'], ['fav', 'My favourites'], ['mine', 'The ones I made'], ...FAMILIES.slice(3)];
  return [
    ['Theme', [gallery(again), found('Theme', Object.values(THEMES).map((x) => x.name).join(', '), 'theme colours colors palette skin dark gallery'), go('Surprise me', 'A theme picked at random. Ctrl+Shift+T does the same anywhere.', 'Pick one', () => { looks.surprise(); again(); }, { ic: 'dice' })], 'Pass over one to see it on the whole page. Right-click for more.'],
    ['By itself', [
      pick(at(S('themes.auto'), 'themes'), 'Change the theme', 'One for the day and one for the night, or another one each time.', [['off', 'Only by me'], ['day', 'Day and night'], ['hour', 'Every hour'], ['daily', 'Every day'], ['start', 'Every start']], { re: true, then: () => looks.tick(), words: 'automatic schedule rotate random' }),
      ...(t.auto === 'day' ? [pick(at(S('themes.day'), 'themes'), 'By day', '', names, { many: 0, then: () => { t.slot = ''; looks.tick(); } }), words(at(S('themes.dayAt'), 'themes'), 'Day begins', '', '07:00', { then: () => looks.tick() }), pick(at(S('themes.night'), 'themes'), 'By night', '', names, { many: 0, then: () => { t.slot = ''; looks.tick(); } }), words(at(S('themes.nightAt'), 'themes'), 'Night begins', '', '19:00', { then: () => looks.tick() })] : []),
      pick(at(S('themes.pool'), 'themes'), 'Which may be picked', 'For Surprise me and for the changes above.', pools, { many: 0, words: 'random pool' }),
      flip(at(S('look.themeSky')), 'The sky changes with it', 'Choosing a theme also gives the sky its colours. Off keeps the sky as it is.', { words: 'aurora palette' }),
    ]],
  ];
};

// ================================================================ the maker
let draft = null, seed = '#28c8ff', how = { harmony: 'near', depth: 0.4, soft: 0.5 };
const blank = () => { const l = store.own.look; return { id: '', name: 'My theme', c: { ...colours(l) }, sky: [...(themeOf(l.theme)?.colors || grow(colours(l).accent).sky)] }; };
function load(k) { const t = themeOf(k); if (!t) return; draft = { id: t.own?.id || '', name: t.own ? t.name : t.name + ', mine', c: { ...t.c }, sky: [...(t.colors || grow(t.c.accent).sky)] }; seed = t.c.accent; }
export function maker(again) {
  draft ||= blank(); const c = draft.c, box = el('<div class="mkr"></div>'), pre = el('<div class="mk-p" aria-hidden="true"></div>'), warn = el('<p class="note mk-w"></p>');
  const paint = () => {
    pre.style.cssText = COLOURS.map(([k, , , v]) => `${v}:${c[k]}`).join(';') + `;--s1:${draft.sky[0]};--s2:${draft.sky[1]};--s3:${draft.sky[2]}`; looks.show({ ...c });
    const bad = [['ink', 'Text', 4.5], ['mist', 'Quieter text', 4.5], ['accent', 'The accent', 3], ['heading', 'Titles', 3]].filter(([k, , n]) => contrast(c[k], c.panel) < n).map((x) => x[1]); warn.innerHTML = bad.length ? `${icon('alert')} ${esc(bad.join(' and '))} would be hard to read on the panels.` : `${icon('check')} Everything can be read well.`; warn.classList.toggle('warn', !!bad.length);
  };
  pre.innerHTML = '<div class="mk-s"></div><i></i><div class="mk-t"><b>Your theme</b><span>One</span><span class="on">Two</span><span>Three</span></div><div class="mk-r"><b>A line of text</b><small>And a quieter one under it</small></div><div class="mk-r"><u class="g">Good</u><u class="w">Careful</u><u class="b">Bad</u><kbd>ENTER</kbd><em>Button</em></div>';
  const regrow = () => { const g = grow(seed, how); Object.assign(c, g.c); draft.sky = g.sky; paint(); hues(); };
  const from = el('<div class="mk-seed"></div>'), sc = el(`<label class="mk-c" style="--c:${seed}"><input type="color" value="${seed}" aria-label="The colour it grows from"><i></i><span class="num">${seed}</span></label>`), si = $('input', sc); si.oninput = () => { seed = si.value; sc.style.setProperty('--c', seed); $('span', sc).textContent = seed; regrow(); };
  from.append(sc, el('<span class="grow"></span>'), button('From a picture', async () => {
    const f = await ask('pickFile', { kind: 'image' }, { reply: 'filePicked', wait: 0 }); if (!f.url) return; const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { try { const l = strongest(im, 3); seed = l[0]; const g = grow(seed, how); Object.assign(c, g.c); if (l[1]) c.extra = l[1]; draft.sky = [l[0], l[1] || g.sky[1], l[2] || g.sky[2]]; sound.play('confirm'); again(); } catch { toast('The colours of that picture could not be read', 'bad'); } }; im.onerror = () => toast('That picture could not be opened', 'bad'); im.src = f.url;
  }, { ic: 'image' }), button('Any colour', () => { seed = fromLch(0.78, 0.09 + Math.random() * 0.13, Math.random() * 360); how.harmony = HARMONY[Math.floor(Math.random() * 5)][0]; regrow(); again(); }, { ic: 'dice' }));
  const hues = () => $$('.mk-all label', box).forEach((l) => { const k = l.dataset.k, v = k[0] === '#' ? draft.sky[+k[1]] : c[k]; l.style.setProperty('--c', v); $('input', l).value = v; });
  const all = el('<div class="mk-all"></div>'); for (const [k, n] of [...COLOURS, ['#0', 'Sky, low'], ['#1', 'Sky, middle'], ['#2', 'Sky, top']]) { const v = k[0] === '#' ? draft.sky[+k[1]] : c[k], l = el(`<label data-k="${k}" style="--c:${v}"><input type="color" value="${v}"><i></i><span>${esc(n)}</span></label>`); $('input', l).oninput = (e) => { l.style.setProperty('--c', e.target.value); if (k[0] === '#') draft.sky[+k[1]] = e.target.value; else c[k] = e.target.value; paint(); }; all.append(l); }
  const acts = el('<div class="dock-acts"></div>'); acts.append(
    button(draft.id ? 'Save the changes' : 'Keep this theme', async () => { const v = await question({ title: 'Name it', fields: [{ key: 'name', label: 'Name', value: draft.name, need: true }], ok: 'Keep it' }); if (!v?.name) return; draft.name = v.name.slice(0, 40); const k = looks.keep({ id: draft.id, name: draft.name, c: { ...c }, sky: [...draft.sky] }); looks.show(null); delete store.own.themes.tints[k]; if (store.own.look.theme === k) store.own.look.colors = {}; looks.useTheme(k); draft = null; toast(`${v.name} is kept and in use`, 'good'); again(); }, { main: true, ic: 'check' }),
    button('Copy its code', () => copy(`skyvaint-${[...COLOURS.map((x) => c[x[0]]), ...draft.sky].map((h) => h.slice(1)).join('')}-${encodeURIComponent(draft.name)}`), { ic: 'copy' }), button('Paste a code', async () => { const v = await question({ title: 'Paste a theme code', text: 'It starts with skyvaint- and holds only colours and a name.', fields: [{ key: 'code', label: 'Code', type: 'area', rows: 3, need: true }], ok: 'Open it' }); if (!v) return; const t = looks.fromCode(v.code); if (!t) return toast('That is not a complete theme code', 'bad'); draft = { id: '', ...t }; seed = t.c.accent; again(); }, { ic: 'import' }), button('Start over', () => { draft = null; looks.show(null); again(); }, { quiet: true, ic: 'reload' }));
  box.append(pre, warn, el('<h3 class="group">Grow it from one colour</h3>'), from); const opts = el('<div class="list"></div>'); box.append(opts);
  opts.append(row({ title: 'Second colour', text: 'Where the other colours stand on the wheel.', control: choice(how.harmony, HARMONY.map((h) => [h[0], h[1]]), (v) => { how.harmony = v; regrow(); }, 'Second colour') }), row({ title: 'Tinted background', text: 'From pure black to clearly coloured.', control: slider(how.depth, (v) => { how.depth = v; regrow(); }, { label: 'Tinted background' }) }), row({ title: 'Tinted text', text: 'How much of the colour is in the words.', control: slider(how.soft, (v) => { how.soft = v; regrow(); }, { label: 'Tinted text' }) }));
  box.append(el('<h3 class="group">Or each one by hand</h3>'), all, acts); setTimeout(() => box.isConnected && paint(), 0); return box;
}
export const makerRows = (again) => [['', [maker(again), found('Theme maker', 'Make a theme from one colour, from a picture or by hand, and share it with a code.', 'create own custom theme colours import export code')]]];
export const leaveMaker = () => looks.show(null);

// ================================================================ the scene
const tiles = (list, now, use, draw = () => '') => { const b = el('<div class="words" role="radiogroup"></div>'); for (const [k, n, t] of list) { const x = el(`<button role="radio" aria-checked="${k === now()}">${draw(k)}<b>${esc(n)}</b>${t ? `<small>${esc(t)}</small>` : ''}</button>`); x.onclick = () => { use(k); sound.play('toggle'); $$('button', b).forEach((y) => y.setAttribute('aria-checked', y === x)); }; b.append(x); } return b; };
export function sceneRows(again) {
  const b = store.own.back, P = (k) => at(S('back.' + k), 'back');
  const file = async () => { const kind = await question({ title: 'Your own background', text: 'A picture, a GIF, or a video from this PC. Videos play without sound.', fields: [{ key: 'kind', label: 'What is it?', type: 'select', value: 'image', options: [['image', 'A picture or a GIF'], ['media', 'A video']] }], ok: 'Choose the file' }); if (!kind) return; const f = await ask('pickFile', { kind: kind.kind }, { reply: 'filePicked', wait: 0 }); if (!f.url) return; b.file = f.url; b.kind = 'mine'; save(); changed('back'); again(); };
  return [
    ['The scene', [tiles(SCENES, () => b.kind, (k) => { if (k === 'mine' && !b.file) return file(); set(S('back.kind'), k, 'back'); again(); }), found('Scene', SCENES.map((s) => s[1]).join(', '), 'live background wallpaper rain snow stars video gif picture')], 'It moves behind the planet, on the menu and in every place, and stops while you play.'],
    ...(b.kind === 'mine' ? [['Your background', [go('The file', 'A picture, a GIF or a video.', b.file ? 'Change' : 'Choose', file, { ic: 'image' }), pick(P('fit'), 'Fills the window', '', [['cover', 'All of it'], ['contain', 'Whole picture'], ['fill', 'Stretched']]), range(P('blur'), 'Blur', '', [0, 40, 1], (v) => (v ? v + ' px' : 'None')), range(P('dim'), 'Darker', '', [0, 0.9, 0.05], pct)]]] : b.kind !== 'off' ? [['How it is', [range(P('amount'), 'How much', '', [0.2, 2.5, 0.1], pct), range(P('speed'), 'Speed', '', [0.1, 3, 0.1], pct), range(P('size'), 'Size', '', [0.4, 2.5, 0.1], pct), range(P('light'), 'Light', '', [0.2, 1.6, 0.05], pct)]]] : []),
    ...(b.kind !== 'off' ? [['', [range(P('places'), 'Behind the pages', 'On the menu it always shows fully.', [0, 1, 0.05], (v) => (v ? pct(v) : 'Hidden'))]]] : []),
  ];
}

// ================================================================ the planet
const WORLDS = [['net', 'Network', 'Cities of light on black'], ['gas', 'Gas giant', 'Bands and a storm'], ['molten', 'Molten', 'Cracks that glow'], ['ice', 'Ice', 'White, with deep lines'], ['moon', 'Moon', 'Craters'], ['ocean', 'Ocean', 'Water, land and clouds'], ['star', 'Star', 'A small sun'], ['hole', 'Black hole', 'Light bent round nothing'], ['wire', 'Wire', 'Only the lines'], ['circuit', 'Machine', 'Built, not born']];
const RINGS = [['saturn', 'Saturn'], ['none', 'None'], ['thin', 'Two thin lines'], ['rocks', 'Rocks'], ['double', 'Two rings'], ['arcs', 'Broken arcs']];
export function planetRows() {
  const P = (k) => at(S('planet.' + k), 'planet');
  return [
    ['The world', [tiles(WORLDS, () => store.own.planet.kind, (k) => set(S('planet.kind'), k, 'planet')), found('Planet', WORLDS.map((w) => w[1]).join(', '), 'world saturn black hole moon sun')], 'It wears the colours of your theme.'],
    ['Its ring', [tiles(RINGS, () => store.own.planet.ring, (k) => set(S('planet.ring'), k, 'planet')), found('Ring', RINGS.map((w) => w[1]).join(', '), 'saturn ring')]],
    ['Shape and movement', [range(P('size'), 'Size', '', [0.6, 1.25, 0.05], pct), range(P('tilt'), 'Lean', '', [-30, 30, 1], (v) => v + '\u00b0', { words: 'tilt angle' }), range(P('speed'), 'Speed', 'Of the planet, its ring and the dust.', [0, 4, 0.1], pct)]],
    ['Around it', [range(P('field'), 'Field of dots', '', [0, 2, 0.1], pct), range(P('dust'), 'Dust', '', [0, 2, 0.1], pct), range(P('stars'), 'Stars', '', [0, 2, 0.1], pct), range(P('comets'), 'Comets', 'How often one passes.', [0, 5, 0.5], (v) => (v ? pct(v) : 'None')), range(P('glow'), 'Glow', '', [0, 2, 0.1], pct, { words: 'bloom' }), flip(P('lens'), 'Lens streaks', 'Wide, soft lines beside the brightest lights.')]],
  ];
}

// ================================================================ the mouse
export function mouseRows() {
  const P = (k) => at(S('mouse.' + k), 'mouse'), art = (k) => { const c = cursorUrl(k, 1); return c ? `<img class="curi" src="${esc(c[0])}" alt="">` : `<span class="curi">${icon('aim')}</span>`; }, m = store.own.mouse;
  const list = tiles(CURSORS, () => m.cursor, (k) => set(S('mouse.cursor'), k, 'mouse'), art); list.classList.add('curs');
  return [
    ['The pointer', [list, found('Pointer', CURSORS.map((w) => w[1]).join(', '), 'cursor mouse custom'), range(P('size'), 'Size', 'Of the pointer and of what it leaves behind.', [0.7, 2, 0.1], pct)], 'Only inside skyvaint utility. For a click effect on the whole desktop, see Widgets.'],
    ['What it leaves behind', [pick(P('trail'), 'Trail', '', TRAILS, { words: 'cursor trail sparks' }), pick({ ...P('click'), set: (v) => { P('click').set(v); setTimeout(() => click(innerWidth / 2, innerHeight / 2, v), 60); } }, 'A click makes', '', CLICKS, { words: 'click effect burst' }), range(P('amount'), 'How much', '', [0.3, 3, 0.1], pct)], 'Needs Effects switched on, under Page.'],
    ['Under the mouse', [
      pick(at(S('look.hover')), 'Hover effects', 'What happens under the mouse. Buttons that only show up under the mouse always do.', [['full', 'All of them'], ['soft', 'Colour only'], ['off', 'None']], { words: 'hover mouse glow lift highlight effects' }),
      flip({ get: () => store.own.games.tilt !== false, set: (v) => { store.own.games.tilt = v; save(); changed('games'); }, std: true }, 'Banners tilt toward the mouse', 'On the Games page. Needs Hover effects on All of them.', { words: 'tilt 3d hover' }),
      flip(at(S('look.parallax')), 'Pictures follow the mouse', 'The big picture behind a game leans away from the mouse a little.', { words: 'parallax mouse move' }),
    ]],
  ];
}

// ================================================================ letters and shapes
export function typeRows() {
  const P = (k) => at(S('type.' + k), 'type'), f = looks.fonts().map((x) => [x, x]), say = (std) => [['', `Standard (${std})`], ...f];
  return [
    ['Letters', [
      pick(P('menu'), 'Titles and the menu', 'Fonts found on this PC.', say('Bahnschrift'), { many: 0, words: 'font typeface' }), pick(P('text'), 'Everything else', '', say('Segoe UI'), { many: 0, words: 'font typeface' }), pick(P('mono'), 'Code and the terminal', '', say('Cascadia Mono'), { many: 0, words: 'font monospace' }),
      pick(P('weight'), 'Weight', '', [['light', 'Light'], ['normal', 'Normal'], ['strong', 'Strong']], { words: 'bold thin' }), range(P('space'), 'Space between letters', '', [-0.02, 0.12, 0.01], (v) => (v ? `${v > 0 ? '+' : ''}${Math.round(v * 100)}` : 'Normal')), flip(P('upper'), 'Menu in capitals'), flip(P('contrast'), 'Stronger contrast', 'Quiet text gets lighter, so it is easier to read.', { words: 'accessibility readable' }),
    ]],
    ['Shapes', [
      range(P('round'), 'Corners', '', [0, 2.5, 0.1], (v) => (v === 0 ? 'Square' : v === 1 ? 'Normal' : pct(v)), { words: 'round radius square' }), range(P('lines'), 'Lines between things', '', [0, 3, 0.1], (v) => (v ? pct(v) : 'None'), { words: 'border divider' }), pick(P('dense'), 'Room between lines', '', [['tight', 'Tight'], ['normal', 'Normal'], ['wide', 'Wide']], { words: 'density compact spacing' }), flip(P('glow'), 'Letters glow', 'The light round titles and the chosen word.'),
    ]],
    ['Easier on the eyes', [
      range(at(S('eyes.dim'), 'eyes'), 'Darker', '', [0, 0.9, 0.05], (v) => (v ? pct(v) : 'Off'), { words: 'dim brightness' }), range(at(S('eyes.warm'), 'eyes'), 'Warmer', 'Less blue light.', [0, 1, 0.05], (v) => (v ? pct(v) : 'Off'), { words: 'night light blue filter' }), pick(at(S('eyes.warmAt'), 'eyes'), 'When it is warm', '', [['off', 'Always'], ['time', 'Only at night']], { re: true }),
      ...(store.own.eyes.warmAt === 'time' ? [words(at(S('eyes.from'), 'eyes'), 'From', '', '20:00'), words(at(S('eyes.to'), 'eyes'), 'Until', '', '07:00')] : []), range(at(S('eyes.color'), 'eyes'), 'Colour', 'Down to black and white.', [0, 1, 0.05], pct, { words: 'saturation grey greyscale' }),
    ], 'Over skyvaint utility only, never over a game or the desktop.'],
  ];
}

// ================================================================ ambience
export function mixRows(again) {
  const x = store.own.mix, box = el('<div class="mix"></div>');
  const draw = () => box.replaceChildren(...mix.SOUNDS.map(([k, n, ic]) => { const v = x.sounds[k] || 0, r = el(`<div class="mix-s ${v ? 'on' : ''}"><button aria-pressed="${!!v}">${icon(ic)}<b>${esc(n)}</b></button></div>`), s = slider(v, (y) => { mix.set(k, y); r.classList.toggle('on', y > 0.01); }, { label: n }); $('button', r).onclick = () => { mix.set(k, x.sounds[k] ? 0 : 0.5); sound.play('toggle'); draw(); }; r.append(s); return r; })); draw();
  const b = el('<div class="gal-f"></div>'); for (const [n, s] of mix.BLENDS) { const c = el(`<button class="chip">${esc(n)}</button>`); c.onclick = () => { mix.blend(s); sound.play('confirm'); again(); }; b.append(c); }
  return [
    ['Ready to play', [b, own('Ambience', 'Fourteen sounds made on the spot, so they never repeat. They stop when a game starts and go on when you are back.', () => { const t = el(`<button class="sw" role="switch" aria-checked="${x.on}" aria-label="Ambience"></button>`); t.onclick = () => { mix.power(!x.on); again(); }; return t; }, { words: 'rain fire sea wind white noise sleep' }), range({ get: () => x.level, set: (v) => { x.level = v; save(); mix.apply(); }, std: 0.6 }, 'All of it', '', [0, 1, 0.05], pct),
      pick({ get: () => 0, set: (v) => { mix.sleep(+v); toast(+v ? `It stops in ${v} minutes` : 'It keeps playing'); } }, 'Stop after', 'To fall asleep by.', [[0, 'Never'], [15, '15 min'], [30, '30 min'], [60, 'An hour'], [120, 'Two hours']], { words: 'sleep timer', many: 0 })]],
    ['Your own mix', [box]],
  ];
}

// ================================================================ modes
export function modeRows(again) {
  const now = modes.now(), box = el('<div class="modes"></div>');
  for (const m of modes.all()) { const b = el(`<div class="mode ${now?.k === m.k ? 'on' : ''}"><button aria-pressed="${now?.k === m.k}">${icon(m.ic)}<span><b>${esc(m.name)}</b><small>${esc(m.text)}</small></span></button></div>`); $('button', b).onclick = () => { modes.use(m.k); again(); }; if (m.mine) b.append(iconButton('trash', 'Delete this mode', async () => { if (await confirm(`Delete ${m.name}?`, 'The mode goes. How things look now stays.', 'Delete')) { modes.forget(m.k); again(); } })); box.append(b); }
  return [['Modes', [box, found('Modes', modes.MODES.map((m) => m[1]).join(', '), 'profile preset focus gaming streaming night battery'),
    own('Keep how it is now as a mode', 'Theme, scene, planet, mouse, letters, sounds and movement together.', () => button('Keep it', async () => { const v = await question({ title: 'Name this mode', fields: [{ key: 'name', label: 'Name', need: true }], ok: 'Keep it' }); if (v?.name) { modes.keep(v.name.slice(0, 30)); toast(`${v.name} is kept`, 'good'); again(); } }, { ic: 'plus' }))], 'One press changes a whole set of settings. Press the same one again and everything is exactly as it was.']];
}

// ================================================================ streamer mode, and keys
export const streamRows = () => { const P = (k) => at(S('stream.' + k), 'stream'); return [
  ['Streamer mode', [flip(P('on'), 'Hide what is private', 'Ctrl+Shift+S does the same anywhere.', { words: 'stream privacy blur hide obs twitch youtube' }), flip(at(S('stream.auto'), 'streamAuto'), 'By itself while I stream', 'When OBS, Streamlabs, XSplit, PRISM or TikTok LIVE Studio is open.')]],
  ['What it hides', [flip(P('names'), 'My accounts', 'Names and pictures of your Roblox, Steam, Epic and Riot accounts, and your profile.'), flip(P('money'), 'Amounts', 'Robux, what you earned, rates and invoices.'), flip(P('friends'), 'Friends', 'Their names, pictures, and Discord.')], 'They are blurred, not removed. Pages in the Browser, and other programs, are not covered.'],
]; };
export const keyRows = () => { const a = (k, std) => ({ get: () => store.own.keys[k] || std, set: (v) => { if (v === std) delete store.own.keys[k]; else { const other = ACTIONS.find((x) => x[0] !== k && v !== 'off' && (store.own.keys[x[0]] || x[3]) === v); if (other) { store.own.keys[other[0]] = 'off'; toast(`${other[1]} had those keys and has none now`); } store.own.keys[k] = v; } save(); }, std }); return [['Keys', ACTIONS.map(([k, n, t, std]) => keys(a(k, std), n, t, { none: true, cls: 'slim', re: true, words: 'shortcut hotkey keyboard' })), 'They work while skyvaint utility is in front. Click one, then press the new keys.'],
  ['Controller', [flip(at('behavior.padInGame'), 'Listen to it while a game runs', 'Off: a controller moves only the game, until you use the mouse or a key in skyvaint utility.', { words: 'gamepad input joystick' })]]]; };
export { menu, sheet, isHex };
