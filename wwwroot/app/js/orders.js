// What the finder understands besides names: orders like "timer 10", "mode focus", "theme neon", "alarm 18:30", a colour, a
// dice roll, or a number with a unit.
import { store, set } from './store.js';
import { toast } from './ui.js';
import * as looks from './looks.js';
import { allThemes, themeOf } from './themes.js';
import * as modes from './modes.js';
import * as mix from './mix.js';
import * as alarms from './alarms.js';
import { SCENES } from './backdrop.js';
import { grow } from './colour.js';

const UNIT = { km: ['length', 1000], m: ['length', 1], cm: ['length', 0.01], mm: ['length', 0.001], mi: ['length', 1609.344], mile: ['length', 1609.344], miles: ['length', 1609.344], ft: ['length', 0.3048], feet: ['length', 0.3048], in: ['length', 0.0254], inch: ['length', 0.0254], yd: ['length', 0.9144], stud: ['length', 0.28], studs: ['length', 0.28], kg: ['mass', 1], g: ['mass', 0.001], lb: ['mass', 0.45359237], lbs: ['mass', 0.45359237], oz: ['mass', 0.028349523], l: ['volume', 1], ml: ['volume', 0.001], gal: ['volume', 3.785411784], kb: ['data', 1], mb: ['data', 1024], gb: ['data', 1048576], tb: ['data', 1073741824], s: ['time', 1], sec: ['time', 1], min: ['time', 60], h: ['time', 3600], hour: ['time', 3600], hours: ['time', 3600], day: ['time', 86400], days: ['time', 86400], c: ['heat', 1], f: ['heat', 1], k: ['heat', 1] };
export function convert(s) {
  const m = /^(-?\d+(?:[.,]\d+)?)\s*\u00b0?([a-z]+)\s+(?:to|in|=)\s+\u00b0?([a-z]+)$/i.exec(s.trim()); if (!m) return null; const v = +m[1].replace(',', '.'), a = UNIT[m[2].toLowerCase()], b = UNIT[m[3].toLowerCase()]; if (!a || !b || a[0] !== b[0]) return null;
  if (a[0] !== 'heat') return `${+((v * a[1]) / b[1]).toPrecision(8)} ${m[3]}`; const f = m[2].toLowerCase(), t = m[3].toLowerCase(), c = f === 'c' ? v : f === 'f' ? ((v - 32) * 5) / 9 : v - 273.15; return `${+(t === 'c' ? c : t === 'f' ? (c * 9) / 5 + 32 : c + 273.15).toFixed(2)} \u00b0${t.toUpperCase()}`;
}
const copy = (t) => navigator.clipboard.writeText(t).then(() => toast(`${t} copied`, 'good')).catch(() => {});
// The lines that belong to what was typed, best first.
export function typed(raw) {
  const s = raw.trim(), q = s.toLowerCase(), out = [], [first, ...rest] = q.split(/\s+/), more = rest.join(' '); if (!q) return out; const line = (name, kind, ic, run) => out.push({ name, kind, ic, run });
  const u = convert(s); if (u) line(`${s} is ${u}`, 'Enter copies it', 'swap', () => copy(u));
  if (/^#?[0-9a-f]{6}$/i.test(s) && /[a-f#]/i.test(s)) { const h = '#' + s.replace('#', '').toLowerCase(); line(`Colour the page ${h}`, 'A theme from one colour', 'palette', () => { const g = grow(h), k = looks.keep({ name: h, c: g.c, sky: g.sky }); looks.useTheme(k); }); line(`Copy ${h} for Luau`, 'Color3.fromHex', 'copy', () => copy(`Color3.fromHex("${h}")`)); }
  if (first === 'timer' && more) { const t = alarms.parse(more); if (t?.minutes) line(`Start a timer of ${more}${/^\d+$/.test(more) ? ' min' : ''}`, 'Timer', 'clock', () => { alarms.timer(t.minutes); toast('The timer runs', 'good'); }); }
  if (first === 'alarm' && more) { const t = alarms.parse(more); if (t?.time) line(`Ring at ${t.time}`, 'Alarm', 'clock', () => { alarms.alarm(t.time); toast(`Rings at ${t.time}`, 'good'); }); }
  if (first === 'theme' && more) for (const [k, t] of allThemes().filter(([, x]) => x.name.toLowerCase().includes(more)).slice(0, 6)) line(t.name, 'Theme', 'palette', () => looks.useTheme(k));
  if (first === 'mode' && more) for (const m of modes.all().filter((x) => x.name.toLowerCase().includes(more)).slice(0, 5)) line(m.name, m.text, m.ic, () => modes.use(m.k));
  if (first === 'scene' && more) for (const [k, n] of SCENES.filter((x) => x[1].toLowerCase().includes(more)).slice(0, 5)) line(n, 'Scene', 'image', () => set('skyvaint.back.kind', k));
  const d = /^(?:roll|dice)(?:\s+(\d{0,2})d?(\d{1,4}))?$/.exec(q); if (d) { const n = Math.min(20, +(d[1] || 1) || 1), f = +(d[2] || 6), l = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * f)), sum = l.reduce((a, b) => a + b, 0); line(`${sum}${n > 1 ? `  (${l.join(' + ')})` : ''}`, `${n} dice with ${f} sides`, 'dice', () => copy(String(sum))); }
  if (q === 'coin' || q === 'flip a coin') line(Math.random() < 0.5 ? 'Heads' : 'Tails', 'A coin', 'dice', () => {});
  return out;
}
// Always there to be found.
export const extra = (app) => [
  { name: 'Quick panel', more: 'modes themes sliders notes', kind: 'Ctrl+J', ic: 'side', w: 5, top: true, run: () => app.quick() }, { name: 'Pick a game for me', more: 'random choose bored', kind: 'Do it', ic: 'dice', w: 5, run: () => app.pickOne() }, { name: 'Another theme', more: 'random surprise colours', kind: 'Do it', ic: 'palette', w: 3, run: () => app.keys.theme() }, { name: 'Next scene', more: 'background', kind: 'Do it', ic: 'image', w: 2, run: () => app.keys.scene() },
  { name: 'Streamer mode', more: 'hide names privacy blur obs', kind: store.own.stream.on ? 'On now' : 'Do it', ic: 'eyeoff', w: 3, run: () => app.keys.stream() }, { name: 'Timers, alarms and clocks', more: 'stopwatch world clock time', kind: 'Extras', ic: 'clock', w: 3, run: () => app.go('extras', 'time') }, { name: 'Play the last game again', kind: 'Do it', ic: 'play', w: 3, run: () => app.keys.last() },
  { name: store.own.mix.on ? 'Ambience off' : 'Ambience on', more: 'rain fire sea noise', kind: 'Do it', ic: 'music', w: 2, run: () => app.keys.ambience() }, { name: 'Notes', more: 'write quick panel', kind: 'Do it', ic: 'edit', w: 2, run: () => app.quick('notes') }, ...modes.all().map((m) => ({ name: `Mode: ${m.name}`, more: m.text, kind: 'Mode', ic: m.ic, w: 1, run: () => modes.use(m.k) })),
];
export { themeOf, mix };
