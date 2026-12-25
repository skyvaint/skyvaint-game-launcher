// Extras, Custom creator: make your own main menu out of your own pictures. The list of the ones you made, and the editor: the
// real thing over the whole screen, with everything about it at the side. What you drag there stays where you let it go.
import { ask } from '../host.js';
import { store, save, changed } from '../store.js';
import { sound } from '../sound.js';
import { hold } from '../backdrop.js';
import { fx } from '../fx.js';
import { FONTS } from '../desk.js';
import { order, NAMES, GLYPH } from '../menu.js';
import { creator, READY, BASE, whole, dressWords, wordParts, placeWords } from '../creator.js';
import { panels, stage, usable } from '../panels.js';
import { of, flip, pick, range, colour, words, own, file, sections } from '../settings-parts.js';
import { $, $$, el, esc, icon, menu, question, confirm, toast, button, iconButton, row, clamp, layer, choice, slider } from '../ui.js';

const pct = (v) => Math.round(v * 100) + '%', times = (v) => (+v).toFixed(2) + '×';
const pictures = async () => { const r = await ask('pickFile', { kind: 'medias' }, { reply: 'filePicked', wait: 0 }), l = r.urls || (r.url ? [r.url] : []), ok = l.filter(usable); if (ok.length < l.length) toast('Videos do not work here yet. Pictures do.', 'bad'); return ok; };
const wash = (t) => `linear-gradient(120deg, ${t.aura.a}, ${t.aura.b})`;

// ---- the list in Extras
export function creatorView(box, header, again) {
  const l = creator.all(), now = creator.now;
  const fresh = (n) => menu(n, [{ head: 'Begin with' }, ...READY.map((r) => ({ icon: r[2].menu === 'planet' ? 'planet' : r[2].layout ? 'layers' : 'flame', label: r[0], sub: r[1], run: async () => { const t = await creator.make(r); sound.play('star'); edit(t, again); } })), '-', { icon: 'plus', label: 'Something of my own', sub: 'Choose the pictures first', run: async () => { const p = await pictures(); if (p.length) edit(await creator.make(null, p), again); } }], { side: 'left' });
  header(box, 'creator', { state: now ? `<b>${esc(now.name)}</b> is your main menu now.` : 'Manga panels, drawings and an aura of your own, instead of Saturn.', main: button('Make one', fresh, { main: true, ic: 'plus' }), items: [now && { icon: 'planet', label: 'Back to Saturn', sub: 'Your menus stay here', run: () => { creator.use(''); sound.play('back'); again(); } }] });
  if (!l.length) box.append(el('<p class="empty"><b>Nothing made yet</b>Begin with a ready one, or with your own pictures. Panels, cut-out drawings, photos: anything works.</p>'));
  for (const t of l) {
    const w = whole(t), on = now?.id === t.id, d = iconButton('dots', 'More', (n) => menu(n, [{ icon: 'edit', label: 'Rename', run: async () => { const v = await question({ title: 'Name', fields: [{ key: 'name', label: 'Name', value: t.name, need: true }] }); if (v?.name) { t.name = v.name.slice(0, 40); save(); again(); } } }, { icon: 'copy', label: 'Make a copy', run: () => { creator.copy(t); again(); } }, '-', { icon: 'trash', label: 'Delete', danger: true, run: async () => { if (await confirm(`Delete ${t.name}?`, 'Its pictures stay on this PC.', 'Delete it')) { creator.drop(t); again(); } } }], { side: 'left' }));
    const r = row({ title: t.name, text: `${w.art.length} ${w.art.length === 1 ? 'picture' : 'pictures'}${on ? ', in use' : ''}`, cls: on ? 'xs-here' : '', lead: `<span class="mk-pics" style="--w:${wash(w)}">${w.art.slice(0, 4).map((a) => `<img src="${esc(a.u)}" alt="">`).join('') || icon('image')}</span>`, control: [button(on ? 'Stop using it' : 'Use it', () => { creator.use(on ? '' : t.id); sound.play(on ? 'back' : 'star'); again(); }, { main: !on, quiet: on }), button('Edit', () => edit(t, again), { quiet: true, ic: 'wand' }), d] }); box.append(r);
  }
}

// ---- the editor
const TABS = [['art', 'Pictures', 'image'], ['aura', 'Aura', 'flame'], ['ink', 'Ink', 'drop'], ['back', 'Behind', 'layers'], ['words', 'Words', 'edit'], ['change', 'Changes', 'swap'], ['launch', 'Game start', 'play'], ['where', 'Where', 'pin']];
let tab = 'art';
export function edit(theme, done) {
  const node = el(`<div class="mk" role="dialog" aria-label="Custom creator"><div class="mk-side" aria-hidden="true"></div><nav class="mk-words"></nav><div class="mk-pick" hidden></div><header class="mk-top"><input class="mk-name" aria-label="Name" spellcheck="false"><span class="mk-tools"></span></header><aside class="mk-panel"><nav class="mk-tabs" role="tablist"></nav><div class="mk-in scroll"></div></aside><p class="mk-tip">Drag the picture or the words. Turn the wheel over them for their size. Click to try the click.</p></div>`);
  Object.assign(theme, whole(theme)); let t = theme, past = [], next = [], last = JSON.stringify(t), gone = false, marking = 0;
  hold('studio', true); panels.hold('studio', true); fx.hold('creator', true); document.body.classList.add('making');
  const l0 = layer(node, { focus: false, action: (a) => { if (a !== 'back') return false; close(); return true; }, onClose: () => { gone = true; view.stop(); hold('studio', false); panels.hold('studio', false); fx.hold('creator', false); document.body.classList.remove('making'); removeEventListener('keydown', keys, true); save(); changed('look'); done?.(); } });
  let chosen = 0;
  const view = stage(node, { cls: 'mk-stage', before: node.firstChild }), wordsBox = $('.mk-words', node), inner = $('.mk-in', node), name = $('.mk-name', node); view.failed = () => toast('The graphics card could not draw this', 'bad');
  const close = () => { sound.play('back'); l0.close(); };
  name.value = t.name; name.onchange = () => { t.name = name.value.trim().slice(0, 40) || 'My menu'; change(); };

  // ---- keeping, and going back
  const show = () => { view.set({ ...t, back: { ...t.back, kind: 'solid' } }); wordsBox.hidden = t.menu !== 'words'; dressWords(wordsBox, t); placeWords(wordsBox, t, chosen, { pick: (i) => { if (d?.on) return; chosen = i; view.word(i); sound.play('nav'); }, free: () => !d?.on }); node.dataset.side = t.words.x < 0.4 ? 'left' : t.words.x > 0.6 ? 'right' : 'center'; };
  const mark = () => { clearTimeout(marking); const s = JSON.stringify(t); if (s === last) return; past.push(last); if (past.length > 80) past.shift(); next = []; last = s; top(); };
  const change = () => { show(); save(); clearTimeout(marking); marking = setTimeout(mark, 400); };
  const undo = (from, to) => { mark(); if (!from.length) return; to.push(last); last = from.pop(); const o = JSON.parse(last); for (const k of Object.keys(t)) delete t[k]; Object.assign(t, o); name.value = t.name; show(); save(); top(); paint(); sound.play('toggle'); };
  const top = () => {
    const on = creator.now?.id === t.id, a = iconButton('undo', 'Undo', () => undo(past, next)), b = iconButton('redo', 'Do it again', () => undo(next, past)); a.disabled = !past.length; b.disabled = !next.length;
    $('.mk-tools', node).replaceChildren(a, b, button('Try a game start', rehearse, { quiet: true, ic: 'play' }), button(on ? 'In use' : 'Use it', () => { creator.use(on ? '' : t.id); sound.play(on ? 'back' : 'star'); toast(on ? 'Saturn is back' : `${t.name} is your main menu`, on ? '' : 'good'); top(); }, { main: !on, quiet: on, ic: on ? 'check' : 'star' }), button('Done', close, { quiet: true }));
  };
  async function rehearse() { mark(); const m = await import('../launch.js'); m.rehearse(t); }
  const keys = (e) => { if ((e.ctrlKey || e.metaKey) && /^Key[ZY]$/.test(e.code) && !e.target.matches('input, textarea')) { e.preventDefault(); e.stopPropagation(); (e.code === 'KeyY' || e.shiftKey) ? undo(next, past) : undo(past, next); } }; addEventListener('keydown', keys, true);

  // ---- the hand on the picture
  let d = null; const free = (e) => !e.target.closest('.mk-panel, .mk-top');
  node.addEventListener('pointerdown', (e) => { if (!free(e) || e.button) return; const w = e.target.closest('.mk-words'), o = w ? t.words : t; d = { w, o, x: e.clientX, y: e.clientY, ox: o.x, oy: o.y, on: false }; node.setPointerCapture(e.pointerId); });
  node.addEventListener('pointermove', (e) => {
    view.pointer(e.clientX, e.clientY); if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.on && Math.hypot(dx, dy) < 5) return; d.on = true; node.classList.add('drag');
    const snap = (v) => (e.altKey ? v : [0.5].find((s) => Math.abs(s - v) < 0.012) ?? v); d.o.x = clamp(snap(d.ox + dx / innerWidth), -0.2, 1.2); d.o.y = clamp(snap(d.oy + dy / innerHeight), -0.2, 1.2); show();
  });
  const drop = (e) => { if (!d) return; const was = d; d = null; node.classList.remove('drag'); if (was.on) { change(); return; } if (!was.w) { view.click(e.clientX, e.clientY); hit(t); } }; node.addEventListener('pointerup', drop); node.addEventListener('pointercancel', () => { d = null; node.classList.remove('drag'); });
  node.addEventListener('wheel', (e) => { if (!free(e)) return; e.preventDefault(); const o = e.target.closest('.mk-words') ? t.words : t; o.size = clamp(+(o.size * (e.deltaY < 0 ? 1.04 : 1 / 1.04)).toFixed(3), 0.3, 2.5); change(); }, { passive: false });
  node.addEventListener('dragover', (e) => e.preventDefault());

  // ---- the words, as they stand on the menu
  const list = order();
  wordsBox.replaceChildren(...list.map((p, i) => { const b = el(`<span class="word ${i ? '' : 'on'}">${esc(NAMES[p])}${wordParts(p, i, icon(GLYPH[p]))}</span>`); const take = () => { if (d?.on || chosen === i) return; chosen = i; $$('.word', wordsBox).forEach((x, k) => { x.classList.toggle('on', k === i); x.classList.toggle('cut', k === i); }); placeWords(wordsBox, t, i); view.word(i); sound.play('nav'); }; b.onpointerenter = () => { if (!['fan', 'stack', 'holo'].includes(t.words.style)) take(); }; b.onpointerup = () => { if (t.words.style !== 'holo') take(); }; return b; })); wordsBox.classList.add('mw');

  // ---- everything about it
  const A = (o, k) => of(o, k, undefined, change), B = (group, k) => ({ get: () => t[group][k], set: (v) => { t[group][k] = v; change(); }, std: BASE[group][k] }), R = (k) => ({ get: () => t[k], set: (v) => { t[k] = v; change(); }, std: BASE[k] });
  const PARTS = {
    art: () => [
      ['', [artList()]],
      ['How they stand', [pick(R('layout'), 'Shape', '', [['hero', 'One figure'], ['page', 'Manga page'], ['strips', 'Tall strips'], ['duo', 'Two halves'], ['wall', 'Wall of six'], ['full', 'Whole screen']], { re: true }), ...(t.layout === 'strips' ? [range(R('count'), 'Strips', '', [2, 7, 1], (v) => v)] : []), range(R('size'), 'Size', '', [0.3, 2, 0.01], pct),
        ...(t.layout !== 'hero' && t.layout !== 'full' ? [range(B('ink', 'border'), 'Frame', '', [0, 16, 1], (v) => (v ? v + ' px' : 'None')), colour(B('ink', 'borderColor'), 'Colour of the frame')] : [])]],
      ['Movement', [range(B('motion', 'float'), 'It breathes', '', [0, 2.5, 0.05], times), range(B('motion', 'parallax'), 'Follows the mouse', '', [0, 3, 0.05], times), range(B('motion', 'edge'), 'Edges burn away', 'Only for cut-out drawings.', [0, 1, 0.05], pct)]],
    ],
    aura: () => [['', [flip(B('aura', 'on'), 'Aura', '', { re: true })]], ...(t.aura.on ? [['', [pick(B('aura', 'style'), 'Kind', '', [['fire', 'Fire'], ['storm', 'Storm'], ['smoke', 'Smoke'], ['outline', 'Outline']]), pairs(), colour(B('aura', 'a'), 'First colour'), colour(B('aura', 'b'), 'Second colour'),
      range(B('aura', 'power'), 'Power', '', [0.1, 2.5, 0.05], times), range(B('aura', 'reach'), 'How far it reaches', '', [0.2, 2.5, 0.05], times), range(B('aura', 'speed'), 'Speed', '', [0.1, 2.5, 0.05], times), flip(B('aura', 'blast'), 'Launches when you point', 'At a word of the menu, or at the picture.'), range(B('aura', 'arcs'), 'Lightning', '', [0, 1.5, 0.05], pct), range(B('aura', 'rim'), 'Light on the drawing', '', [0, 2, 0.05], pct), range(B('aura', 'dark'), 'Darkness inside it', '', [0, 1, 0.05], pct)]]] : [])],
    ink: () => [['', [pick(B('ink', 'tone'), 'Colours', '', [['orig', 'As they are'], ['ink', 'Black and white'], ['night', 'White on black'], ['duo', 'Two of mine']], { re: true }), ...(t.ink.tone === 'duo' ? [colour(B('ink', 'dark'), 'Instead of black'), colour(B('ink', 'light'), 'Instead of white')] : []), range(B('ink', 'contrast'), 'Contrast', '', [0.4, 2.5, 0.05], times), range(B('ink', 'dots'), 'Printed dots', '', [0, 1, 0.05], pct)]]],
    back: () => [['', [colour(B('back', 'a'), 'Outside'), colour(B('back', 'b'), 'Behind the picture'), range(B('back', 'lines'), 'Speed lines', '', [0, 1, 0.05], pct), colour(B('back', 'linesColor'), 'Colour of the lines'), range(B('back', 'embers'), 'Sparks', '', [0, 1, 0.05], pct), range(B('back', 'dots'), 'Printed dots', '', [0, 1, 0.05], pct), pick(B('back', 'kind'), 'What is behind', 'See-through keeps the scene from Settings.', [['solid', 'These colours'], ['clear', 'See-through']])]]],
    words: () => [['', [pick(R('menu'), 'The menu', '', [['words', 'My words'], ['planet', 'Saturn'], ['row', 'Console tiles'], ['list', 'List']], { re: true })]], ...(t.menu === 'words' ? [['', [pick(B('words', 'style'), 'Effect', 'Turn the wheel or use the arrows on the menu to go through them.', [['stack', 'Stacked panels'], ['holo', 'Hologram ring'], ['fan', 'Fan and ink slash'], ['panels', 'Slices of my pictures'], ['list', 'Plain list']], { re: true, many: 9 }), flip(B('words', 'jp'), 'Japanese beside it'), pick(B('words', 'font'), 'Letters', '', [['', 'Like the theme'], ...FONTS.map((f) => [f, f])], { many: 1 }), range(B('words', 'size'), 'Size', '', [0.4, 2.2, 0.02], pct), range(B('words', 'gap'), 'Room between', '', [0.6, 2, 0.02], times), range(B('words', 'slant'), 'Slant', '', [-20, 20, 1], (v) => v + '°'), pick(B('words', 'align'), 'Lined up', '', [['left', 'Left'], ['center', 'Middle'], ['right', 'Right']]), flip(B('words', 'upper'), 'Capitals'),
      colour(B('words', 'on'), 'The chosen one', '', {}), colour(B('words', 'idle'), 'The others'), range(B('words', 'stroke'), 'Outline', 'The others become hollow.', [0, 4, 0.5], (v) => (v ? v + ' px' : 'None')), flip(B('words', 'line'), 'A cut under the chosen one')]]] : [])],
    change: () => [['', [pick(R('change'), 'Pictures change', '', [['off', 'Only by hand'], ['timer', 'By themselves'], ['word', 'With the word']], { re: true }), ...(t.change === 'timer' ? [range(R('every'), 'Every', '', [2, 120, 1], (v) => v + ' s')] : []), pick(R('trans'), 'How', '', [['burn', 'Burns away'], ['slash', 'Cut in half'], ['shatter', 'Shatters'], ['flash', 'Flash'], ['fade', 'Fades']]), own('See it', '', () => button('Next picture', () => { if (t.art.length < 2) toast('Add a second picture first'); view.next(); }, { ic: 'next', quiet: true }))], t.change === 'word' ? 'The first word shows the first picture, and so on.' : ''],
      ['A click on it', [pick(R('click'), 'Does', '', [['next', 'Next picture'], ['shock', 'Shock wave'], ['burn', 'Burns a hole'], ['none', 'Nothing']])]]],
    launch: () => [['', [flip(B('launch', 'on'), 'My own game start', 'Off keeps Saturn.', { re: true })]], ...(t.launch.on ? [['', [pick(B('launch', 'kind'), 'What happens', '', [['blast', 'Charge and blast'], ['slash', 'Three cuts'], ['burn', 'Burns away'], ['panels', 'Panels slam in']]), pick(B('launch', 'pic'), 'Picture', '', [['menu', 'The same ones'], ['game', "The game's own"], ['own', 'Another one']], { re: true }), ...(t.launch.pic === 'own' ? [file(B('launch', 'u'), 'That picture', '', 'image', { off: 'Take it away' })] : []), colour({ ...B('launch', 'a'), get: () => t.launch.a || t.aura.a }, 'First colour'), colour({ ...B('launch', 'b'), get: () => t.launch.b || t.aura.b }, 'The blast'), words(B('launch', 'say'), 'Big letters', 'Shown while it charges.', 'ゴゴゴゴ'), file(B('launch', 'sound'), 'Sound', 'Played as it begins.', 'audio', { off: 'Use the built-in one' }), own('See it', '', () => button('Try a game start', rehearse, { ic: 'play', main: true }))]]] : [])],
    where: () => [['', [range(R('places'), 'Behind the other screens', 'Games, Settings and the rest. The Browser stays black.', [0, 1, 0.05], (v) => (v ? pct(v) : 'Off'))], 'On the main menu it always shows fully.']],
  };
  const DUOS = [['#8b3dff', '#ff3fa4'], ['#2b59ff', '#1fd6ff'], ['#ff8a00', '#ffe45c'], ['#c1121f', '#ff5a36'], ['#00a884', '#7dffd8'], ['#5b6bff', '#c9d4ff'], ['#3a0a5e', '#b388ff'], ['#d9d9e6', '#ffffff']];
  const pairs = () => { const p = el('<div class="mk-duos" role="group" aria-label="Ready colours"></div>'); for (const [a, b] of DUOS) { const n = el(`<button style="--a:${a};--b:${b}" aria-label="${a} and ${b}"></button>`); n.onclick = () => { t.aura.a = a; t.aura.b = b; change(); paint(); sound.play('pick'); }; p.append(n); } return p; };
  function artList() {
    const w = el('<div class="mk-art"></div>');
    t.art.forEach((a, i) => {
      const n = el(`<div class="mk-a" draggable="true"><img src="${esc(a.u)}" alt="" draggable="false"><span></span></div>`), shift = (to) => { const [x] = t.art.splice(i, 1); t.art.splice(to, 0, x); change(); paint(); };
      const zoom = slider(a.zoom || 1, (v) => { a.zoom = v; change(); }, { min: 0.4, max: 3, step: 0.02, say: pct, label: 'Zoom' }), across = slider(a.x ?? 0.5, (v) => { a.x = v; change(); }, { say: pct, label: 'Across' }), up = slider(a.y ?? 0.5, (v) => { a.y = v; change(); }, { say: pct, label: 'Up and down' });
      const cut = choice(a.cut || 'auto', [['auto', 'Cut out by itself'], ['paper', 'Cut the white'], ['none', 'Whole']], (v) => { a.cut = v; change(); }, 'Cut out'), more = el('<div class="mk-am" hidden></div>'); more.append(cut, el('<label>Zoom</label>'), zoom, el('<label>Across</label>'), across, el('<label>Up and down</label>'), up);
      $('span', n).append(iconButton('sort', 'Place and cut-out', () => { const o = more.hidden; $$('.mk-am', w).forEach((x) => (x.hidden = true)); more.hidden = !o; }), iconButton('swap', 'Mirror it', () => { a.flip = !a.flip; change(); }), iconButton('up', 'Earlier', () => i && shift(i - 1)), iconButton('trash', 'Take it away', () => { t.art.splice(i, 1); change(); paint(); }));
      n.ondragstart = (e) => e.dataTransfer.setData('text/mk', i); n.ondragover = (e) => { e.preventDefault(); n.classList.add('over'); }; n.ondragleave = () => n.classList.remove('over'); n.ondrop = (e) => { e.preventDefault(); const from = +e.dataTransfer.getData('text/mk'); n.classList.remove('over'); if (Number.isInteger(from) && from !== i && t.art[from]) { const [x] = t.art.splice(from, 1); t.art.splice(i, 0, x); change(); paint(); } }; w.append(n, more);
    });
    const plus = button(t.art.length ? 'Add more pictures' : 'Add your pictures', async () => { const p = await pictures(); if (gone || !p.length) return; t.art.push(...p.map((u) => ({ u }))); change(); paint(); sound.play('star'); }, { main: !t.art.length, ic: 'plus' }); w.append(plus); if (!t.art.length) w.append(el('<p class="note">Manga panels, drawings, photos. White paper round a drawing is cut away by itself, so the aura can follow its outline.</p>')); return w;
  }
  function paint() {
    const y = inner.scrollTop; $('.mk-tabs', node).replaceChildren(...TABS.map(([k, n, ic]) => { const b = el(`<button role="tab" class="${k === tab ? 'on' : ''}" aria-selected="${k === tab}">${icon(ic)}<span>${n}</span></button>`); b.onclick = () => { if (tab === k) return; tab = k; sound.play('toggle'); inner.scrollTop = 0; paint(); }; return b; }));
    inner.replaceChildren(); sections(PARTS[tab](), inner, () => paint()); inner.scrollTop = y;
  }
  show(); top(); paint(); return l0;
}
// A click on the picture also shakes the screen a little and sounds.
export function hit(t) { if (t.click === 'none') return; sound.play(t.click === 'next' ? 'toggle' : 'confirm'); }
