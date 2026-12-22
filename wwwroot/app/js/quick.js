// The quick panel: what you change most, at the side of whatever you are looking at. Ctrl+J, or the button at the top.
import { store, save, changed, set as put } from './store.js';
import { send, on } from './host.js';
import { sound } from './sound.js';
import { $, el, esc, icon, layer, layers, slider, toggle, iconButton, button, debounce, toast } from './ui.js';
import { allThemes, themeOf } from './themes.js';
import * as looks from './looks.js';
import * as modes from './modes.js';
import * as mix from './mix.js';
import * as alarms from './alarms.js';
import { SCENES } from './backdrop.js';

let l = null;
export function open(app, at) {
  if (l) { l.close(); return; } if (layers.length || document.querySelector('.sending, #tour, .lx')) return;
  const node = el('<div class="qp-veil"><aside class="qp" aria-label="Quick panel"><header><b>Quick panel</b></header><div class="qp-in scroll"></div></aside></div>'), box = $('.qp-in', node), offs = [];
  $('header', node).append(iconButton('gear', 'All settings', () => { l.close(); app.go('settings'); }), iconButton('x', 'Close', () => l.close()));
  const part = (name, ...n) => { const s = el(`<section><h3>${esc(name)}</h3></section>`); s.append(...n); box.append(s); return s; };
  // Modes
  const m = el('<div class="q-modes"></div>'), drawModes = () => { const now = modes.now(); m.replaceChildren(...modes.all().map((x) => { const b = el(`<button class="q-mode ${now?.k === x.k ? 'on' : ''}" title="${esc(x.text)}" aria-pressed="${now?.k === x.k}">${icon(x.ic)}<span>${esc(x.name)}</span></button>`); b.onclick = () => { modes.use(x.k); all(); }; return b; })); }; part('Modes', m);
  // Themes: your favourites, then a few more
  const t = el('<div class="q-themes"></div>'), drawThemes = () => { const o = store.own, first = [o.look.theme, ...o.themes.fav], l2 = [...new Set([...first, ...allThemes().map(([k]) => k)])].filter(themeOf).slice(0, 16); t.replaceChildren(...l2.map((k) => { const x = themeOf(k), b = el(`<button class="${k === o.look.theme ? 'on' : ''}" title="${esc(x.name)}" aria-label="${esc(x.name)}" style="--a:${x.c.accent};--b:${x.c.extra};--p:${x.c.panel}"></button>`); b.onpointerenter = () => looks.show(k); b.onpointerleave = () => looks.show(null); b.onclick = () => { looks.show(null); looks.useTheme(k); all(); }; return b; })); };
  part('Theme', t, el('<div class="q-row"></div>')).lastChild.append(button('Surprise me', () => { looks.surprise(); all(); }, { quiet: true, ic: 'dice' }), button('All themes', () => { l.close(); app.go('settings', 'look'); }, { quiet: true, ic: 'palette' }));
  // Scene
  const sc = el('<div class="q-chips"></div>'), drawScene = () => sc.replaceChildren(...SCENES.filter((s) => s[0] !== 'mine' || store.own.back.file).map(([k, n]) => { const b = el(`<button class="chip ${store.own.back.kind === k ? 'on' : ''}">${esc(n)}</button>`); b.onclick = () => { sound.play('toggle'); put('skyvaint.back.kind', k); drawScene(); }; return b; })); part('Behind everything', sc);
  // Levels
  const lv = el('<div class="q-levels"></div>'), level = (name, ic, get, fn, o = {}) => { const s = slider(get(), fn, { label: name, ...o }), r = el(`<label>${icon(ic)}<span>${esc(name)}</span></label>`); r.append(s); r.get = () => s.set(get()); lv.append(r); return s; }, S = (k, d) => (v) => { store.cfg.sound[k] = v; save(); changed('sound'); mix.apply(); };
  const pc = level('This PC', 'speaker', () => 0, (value) => send('audio', { op: 'level', value })); pc.parentElement.hidden = true; level('skyvaint', 'sound', () => store.cfg.sound.master, S('master')); level('Music', 'music', () => store.cfg.sound.ambient, S('ambient'));
  const e = (k) => (v) => { store.own.eyes[k] = v; save(); looks.eyes(); }; level('Darker', 'moon', () => store.own.eyes.dim, e('dim')); level('Warmer', 'sun', () => store.own.eyes.warm, e('warm')); level('Colour', 'palette', () => store.own.eyes.color, e('color')); part('Levels', lv);
  offs.push(on('audio', (a) => { if (!(a.outputs || []).length) return; pc.parentElement.hidden = false; pc.set(a.level || 0); })); send('audio', { op: 'watch', on: true }); offs.push(() => send('audio', { op: 'watch', on: false }));
  // Ambience
  const b = el('<div class="q-chips"></div>'), drawMix = () => { const x = store.own.mix, sig = JSON.stringify(x.sounds); b.replaceChildren(...[['Off', null], ...mix.BLENDS].map(([n, s]) => { const yes = s ? x.on && JSON.stringify(s) === sig : !x.on, c = el(`<button class="chip ${yes ? 'on' : ''}">${esc(n)}</button>`); c.onclick = () => { s ? mix.blend(s) : mix.power(false); drawMix(); }; return c; })); }; part('Ambience', b);
  // Switches
  const sw = el('<div class="q-sw"></div>'), drawSw = () => sw.replaceChildren(...[['Streamer mode', () => store.own.stream.on, (v) => put('skyvaint.stream.on', v)], ['Aurora', () => store.own.look.aurora, (v) => put('skyvaint.look.aurora', v)], ['Old television', () => store.own.look.tube, (v) => put('skyvaint.look.tube', v)], ['Controller while a game runs', () => store.cfg.behavior.padInGame, (v) => put('behavior.padInGame', v)]].map(([n, g, s]) => { const r = el(`<label><span>${esc(n)}</span></label>`); r.append(toggle(g(), s, n)); return r; })); part('Switches', sw);
  // Timers
  const tm = el('<div class="q-timers"></div>'), drawT = () => { const s = alarms.soon().slice(0, 4); tm.replaceChildren(...s.map(({ a, at: when }) => { const left = Math.max(0, when - Date.now()) / 1000, r = el(`<p><b class="num">${a.kind === 'alarm' ? esc(a.time) : `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`}</b><span class="grow cut">${esc(a.name || (a.kind === 'alarm' ? 'Alarm' : 'Timer'))}</span></p>`); r.append(iconButton('x', 'Remove', () => { alarms.remove(a); drawT(); })); return r; })); }, clock = setInterval(drawT, 1000), tc = el('<div class="q-chips"></div>');
  for (const n of [5, 10, 25, 45, 60]) { const c = el(`<button class="chip">${n} min</button>`); c.onclick = () => { alarms.timer(n); sound.play('confirm'); drawT(); }; tc.append(c); } part('Timers', tc, tm, button('Alarms and clocks', () => { l.close(); app.go('extras', 'time'); }, { quiet: true, ic: 'clock' }));
  // Notes
  const n = el('<textarea rows="6" placeholder="Anything you want to keep" spellcheck="false" aria-label="Notes"></textarea>'), keep = debounce(() => { store.own.notes = n.value; save(); }, 300); n.value = store.own.notes || ''; n.oninput = keep; part('Notes', n);
  const all = () => { drawModes(); drawThemes(); drawScene(); drawMix(); drawSw(); lv.querySelectorAll('label').forEach((r, i) => i && r.get()); }; all(); drawT();
  l = layer(node, { action: (a) => { if (a !== 'back') return false; sound.play('back'); l.close(); return true; }, onClose: () => { l = null; looks.show(null); store.own.notes = n.value; save(); clearInterval(clock); offs.forEach((f) => f()); } }); node.onpointerdown = (ev) => { if (ev.target === node) l.close(); };
  sound.play('open'); if (at === 'notes') { n.scrollIntoView(); n.focus(); }
}
export { toast };
