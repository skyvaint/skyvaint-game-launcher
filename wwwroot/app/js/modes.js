// Modes: one press changes a whole set of settings at once (theme, scene, movement, sounds, what is hidden), and one press
// puts everything back exactly as it was.
import { store, save, changed, id, get } from './store.js';
import { useTheme } from './looks.js';
import * as mix from './mix.js';
import { sound } from './sound.js';

const O = 'skyvaint.', KEPT = ['creator.on', 'look.theme', 'look.colors', 'look.vfx', 'look.motion', 'look.menu', 'look.aurora', 'look.tube', 'look.hover', 'look.parallax', 'look.rest', 'look.face', 'sky', 'back', 'planet', 'mouse', 'type', 'eyes', 'mix.on', 'mix.sounds', 'mix.level', 'stream.on', 'themes.auto'].map((k) => O + k).concat('sound.master', 'sound.ambient', 'sound.ambientKind', 'sound.hover');
// [id, name, sentence, icon, theme, the settings]
export const MODES = [
  ['focus', 'Focus', 'Still, dark, and a deep even sound', 'aim', 'midnight', { 'look.vfx': 'soft', 'look.hover': 'soft', 'look.aurora': false, 'back.kind': 'off', 'planet.comets': 0, 'planet.dust': 0.5, 'mouse.trail': 'off', 'mix.on': true, 'mix.sounds': { brown: 0.55 }, 'sound:ambient': 0 }],
  ['gaming', 'Gaming', 'Everything on, neon and quick', 'pad', 'electric', { 'look.vfx': 'full', 'look.hover': 'full', 'back.kind': 'hex', 'back.light': 0.8, 'planet.kind': 'circuit', 'planet.ring': 'arcs', 'planet.speed': 1.6, 'mouse.click': 'burst', 'mix.on': false }],
  ['chill', 'Chill', 'Fireflies, a campfire and time', 'heart', 'forest', { 'back.kind': 'fireflies', 'planet.kind': 'ocean', 'planet.speed': 0.6, 'mix.on': true, 'mix.sounds': { fire: 0.6, crickets: 0.3 } }],
  ['night', 'Night', 'Darker, warmer and quieter', 'moon', 'candle', { 'look.vfx': 'soft', 'back.kind': 'off', 'eyes.warm': 0.55, 'eyes.dim': 0.25, 'planet.kind': 'moon', 'planet.ring': 'none', 'planet.glow': 0.6, 'sound:master': 0.25 }],
  ['streaming', 'Streaming', 'Names, amounts and friends are hidden', 'film', null, { 'stream.on': true, 'sound:hover': false, 'sound:ambient': 0, 'mix.on': false }],
  ['cinema', 'Cinema', 'Black, silent, nothing moves by itself', 'film', 'phantom', { 'look.vfx': 'soft', 'back.kind': 'off', 'look.aurora': false, 'planet.kind': 'hole', 'planet.ring': 'none', 'planet.comets': 0, 'mix.on': false, 'sound:ambient': 0 }],
  ['retro', 'Retro', 'An old amber screen', 'keyboard', 'amber', { 'look.tube': true, 'back.kind': 'code', 'back.light': 0.5, 'planet.kind': 'wire', 'planet.ring': 'thin', 'mouse.cursor': 'pixel', 'mouse.click': 'pixels', 'type.menu': 'Consolas', 'type.text': 'Consolas', 'type.round': 0, 'type.upper': true, 'mix.on': true, 'mix.sounds': { vinyl: 0.5 } }],
  ['arcade', 'Arcade', 'Loud colours and a neon road', 'starOn', 'arcade', { 'look.tube': true, 'back.kind': 'grid', 'planet.kind': 'star', 'planet.ring': 'double', 'planet.glow': 1.4, 'mouse.trail': 'pixels', 'mouse.click': 'pixels', 'type.upper': true }],
  ['space', 'Deep space', 'Star flight past a black hole', 'aurora', 'eventhorizon', { 'back.kind': 'hyper', 'planet.kind': 'hole', 'planet.ring': 'thin', 'planet.stars': 1.5, 'mix.on': true, 'mix.sounds': { space: 0.7 } }],
  ['winter', 'Winter', 'Snow, ice and wind', 'snow', 'europa', { 'back.kind': 'snow', 'planet.kind': 'ice', 'mix.on': true, 'mix.sounds': { wind: 0.5 } }],
  ['storm', 'Storm', 'Rain on the window', 'drop', 'storm', { 'back.kind': 'rain', 'planet.kind': 'gas', 'mix.on': true, 'mix.sounds': { rain: 0.7, thunder: 0.5 } }],
  ['saver', 'Saver', 'The least work for this PC', 'bulb', null, { 'look.vfx': 'off', 'look.motion': 'off', 'look.aurora': false, 'back.kind': 'off', 'look.hover': 'soft', 'look.parallax': false, 'mouse.trail': 'off', 'mix.on': false }],
];
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const put = (path, v) => { const k = path.split('.'), l = k.pop(), o = k.reduce((a, b) => (a[b] ??= {}), store.cfg); if (v === undefined) delete o[l]; else o[l] = clone(v); };
const snap = () => Object.fromEntries(KEPT.map((k) => [k, clone(get(k))]));
const back = (s) => { for (const k of KEPT) if (k in s) put(k, s[k]); };
const tell = () => { save(); changed('look', 'sky', 'theme', 'back', 'planet', 'mouse', 'type', 'eyes', 'stream', 'sound', 'modes'); mix.apply(); };
const M = () => store.own.modes;
export const all = () => [...MODES.map(([k, name, text, ic]) => ({ k, name, text, ic })), ...M().mine.map((m) => ({ k: m.id, name: m.name, text: 'Yours', ic: 'user', mine: true }))];
export const now = () => all().find((m) => m.k === M().now) || null;
export function use(k) {
  const o = M(); if (!k || k === o.now) { if (o.before) back(o.before); o.before = null; o.now = ''; tell(); sound.play('back'); return null; }
  const own = o.mine.find((m) => m.id === k), b = MODES.find((m) => m[0] === k); if (!own && !b) return null;
  if (o.before) back(o.before); else o.before = snap(); // never one mode on top of another
  o.now = k; if (own) back(own.set); else { if (b[4]) { put(O + 'themes.auto', 'off'); useTheme(b[4], true); } for (const [p, v] of Object.entries(b[5])) put(p.includes(':') ? p.replace(':', '.') : O + p, v); }
  tell(); sound.play('confirm'); return now();
}
export function keep(name) { const m = { id: 'm' + id(), name, set: snap() }; M().mine.push(m); M().now = m.id; M().before ||= clone(m.set); tell(); return m; }
export function forget(k) { const o = M(), i = o.mine.findIndex((m) => m.id === k); if (i < 0) return; if (o.now === k) use(''); o.mine.splice(i, 1); save(); changed('modes'); }
