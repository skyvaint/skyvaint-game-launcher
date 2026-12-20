// One setting, described once: where it is kept, its name, one sentence, and the control that changes it. The Settings
// page, its search and the finder all read the same descriptions, so nothing can be in one and not in the other.
import { on, ask } from './host.js';
import { get, set, standard } from './store.js';
import { $, el, esc, toggle, slider, choice, picker, row, button, iconButton, toast } from './ui.js';
import { sound } from './sound.js';

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), clone = (o) => (o && typeof o === 'object' ? JSON.parse(JSON.stringify(o)) : o);
// Where it lives: a path in the settings file (with the names to tell about it), or a key of some object.
export const at = (path, ...tell) => ({ get: () => get(path), set: (v) => set(path, v, ...tell), std: standard(path) });
export const of = (o, k, std, done = () => {}) => ({ get: () => o[k] ?? std, set: (v) => { o[k] = v; done(); }, std });

// The controls. `x`: { words, when, re (draw the page again after a change), then, std }.
const make = (a, title, text, x, control) => ({ a, title, text, ...x, control });
export const flip = (a, title, text = '', x = {}) => make(a, title, text, x, (done) => toggle(a.get(), (v) => { a.set(v); done(); }, title));
export const pick = (a, title, text, options, x = {}) => make(a, title, text, { options, ...x }, (done) => {
  const put = (v) => { a.set((options.find((o) => String(o[0]) === String(v)) || [v])[0]); done(); }, long = options.length > (x.many || 4) || options.reduce((n, o) => n + String(o[1]).length, 0) > 46;
  return (long ? picker : choice)(a.get(), options, put, title);
});
export const range = (a, title, text, [min, max, step], say, x = {}) => make(a, title, text, x, (done) => slider(a.get(), (v) => { a.set(v); done(); }, { min, max, step, say, label: title }));
export const colour = (a, title, text = '', x = {}) => make(a, title, text, x, (done) => {
  const c = el(`<label class="hue" style="--c:${esc(a.get() || '#28c8ff')}"><input type="color" value="${esc(hex(a.get()) || '#28c8ff')}" aria-label="${esc(title)}"><i></i><span class="num">${esc(a.get() || 'Like the theme')}</span></label>`), i = $('input', c);
  i.oninput = () => { c.style.setProperty('--c', i.value); $('span', c).textContent = i.value; a.set(i.value); done(); }; return c;
});
const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : '');
export const words = (a, title, text, hint = '', x = {}) => make(a, title, text, x, (done) => {
  const c = el(`<div class="field drop"><input type="${x.number ? 'number' : 'text'}" ${x.number ? 'step="any"' : ''} placeholder="${esc(hint)}" aria-label="${esc(title)}" spellcheck="false">${x.unit ? `<span class="faint">${esc(x.unit)}</span>` : ''}</div>`), i = $('input', c); i.value = a.get() ?? '';
  const keep = () => { const v = x.number ? +i.value || 0 : i.value.trim(); if (v === a.get()) return; a.set(v); done(); }; i.onchange = keep; i.onkeydown = (e) => { if (e.key === 'Enter') { keep(); i.blur(); } }; return c;
});
export const go = (title, text, label, run, x = {}) => make(null, title, text, x, () => button(label, run, { danger: x.danger, ic: x.ic }));
export const own = (title, text, control, x = {}) => make(null, title, text, x, control);

// A shortcut: click, then press the keys.
export const keys = (a, title, text, x = {}) => make(a, title, text, x, (done) => {
  const b = el('<button class="btn keycap"></button>'), show = () => { b.textContent = a.get() === 'off' ? 'None' : a.get(); b.classList.remove('hear'); }; show();
  const hear = (e) => {
    e.preventDefault(); e.stopImmediatePropagation(); if (/^(Control|Shift|Alt|Meta)$/.test(e.key)) return;
    const stop = () => { removeEventListener('keydown', hear, true); removeEventListener('pointerdown', off, true); }, name = { Home: 'Home', End: 'End', Insert: 'Insert', Delete: 'Delete', PageUp: 'PageUp', PageDown: 'PageDown', Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backquote: '`' }[e.code] || (/^F\d+$/.test(e.code) ? e.code : /^(Key|Digit)(.)$/.exec(e.code)?.[2]);
    if (e.code === 'Escape') { stop(); return show(); } if ((e.code === 'Backspace') && x.none) { stop(); a.set('off'); show(); return done(); }
    const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Win'].filter(Boolean); if (!name || (!mods.length && !/^F\d+$/.test(name))) { b.textContent = 'Use Ctrl, Alt, Shift or Win with a key'; return; }
    stop(); a.set([...mods, name].join('+')); show(); sound.play('confirm'); done();
  }, off = (e) => { if (!b.contains(e.target)) { removeEventListener('keydown', hear, true); removeEventListener('pointerdown', off, true); show(); } };
  b.onclick = () => { if (b.classList.contains('hear')) return; b.classList.add('hear'); b.textContent = x.none ? 'Press the keys. Backspace for none' : 'Press the keys'; addEventListener('keydown', hear, true); addEventListener('pointerdown', off, true); }; return b;
});

// A picture, a sound or a folder of your own.
export const file = (a, title, text, kind, x = {}) => make(a, title, text, { re: true, ...x }, (done) => {
  const v = a.get(), l = [button(v ? 'Change' : 'Choose', async () => { const f = await ask('pickFile', { kind }, { reply: 'filePicked', wait: 0 }); const u = kind === 'folder' || kind === 'exe' ? f.path : f.url || f.path; if (!u) return; a.set(u); done(); })];
  if (v && kind === 'image') l.unshift(el(`<img class="mini" src="${esc(v)}" alt="">`)); if (v && kind === 'audio') l.unshift(iconButton('play', 'Listen', () => sound.file(v))); if (v && x.clear !== false) l.push(iconButton('x', x.off || 'Use the built-in one', () => { a.set(''); done(); })); return l;
});

// The row itself. A gold dot marks a value that is not the standard one; clicking it puts the standard one back.
export function line(s, again) {
  const r = row({ title: s.title, text: typeof s.text === 'function' ? s.text() : s.text || '', lead: s.lead || '', cls: s.cls || '', control: s.control(() => { mark(); s.then?.(); if (s.re) again(); }) });
  const d = el(`<button class="put" title="You changed this. Click to put it back." aria-label="Put ${esc(s.title)} back"></button>`), mark = () => { d.hidden = !s.a || s.a.std === undefined || s.nodot || same(s.a.get(), s.a.std); };
  d.onclick = () => { s.a.set(clone(s.a.std)); s.then?.(); sound.play('back'); again(); }; r.prepend(d); mark(); r.dataset.t = s.title; return r;
}

// Headings with their rows: [heading, rows, note]. A row is a description, or a piece of page as it is.
export function sections(parts, into, again) {
  for (const [head, rows, note] of parts) { if (head) into.append(el(`<h3 class="group">${esc(head)}</h3>`)); if (note) into.append(el(`<p class="note">${esc(note)}</p>`)); for (const s of rows) { if (!s || s.jump) continue; if (s instanceof Node) into.append(s); else if (!s.when || s.when()) into.append(line(s, again)); } }
  return into;
}
// Listens for a message for as long as a part of the page is on screen.
export function live(node, type, fn) { let seen = false; const off = on(type, (m) => { if (node.isConnected) seen = true; else if (seen) { off(); return; } fn(m); }); return node; }
export const said = (p, ok) => p.then((r) => { if (r && r.error) toast(r.error, 'bad'); else if (ok) toast(ok, 'good'); return r; }).catch((e) => toast(e.message, 'bad'));
