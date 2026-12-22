// Trophies for what you really did: every one is worked out from playtimes, the Work file and the Lab. Nothing is counted
// twice, nothing can be bought, and nothing leaves this PC. What you had earned before 4.2 is yours from the start.
import { store, save, watch } from './store.js';
import { library } from './library.js';
import { sound } from './sound.js';
import { $, el, esc, icon } from './ui.js';

export const RANK = { comet: ['Comet', '#c98a5a'], moon: ['Moon', '#c9d3de'], sun: ['Sun', '#ffcf5c'], saturn: ['Saturn', '#28c8ff'] };
const games = () => library.all().filter((x) => x.kind === 'game' || x.kind === 'place'), played = () => games().filter((x) => x.seconds > 60), hours = () => games().reduce((s, x) => s + x.seconds, 0) / 3600, most = () => Math.max(0, ...games().map((x) => x.seconds)) / 3600, stores = () => new Set(games().filter((x) => x.platform !== 'custom').map((x) => x.platform)).size;
const w = () => store.work || {}, tasks = () => (w().tasks || []).filter((t) => t.status === 'done').length, worked = () => (w().time || []).reduce((s, e) => s + Math.max(0, e.end - e.start), 0) / 3.6e6, paid = () => (w().commissions || []).filter((c) => c.status === 'paid').length;
const lab = () => store.own.lab || {}, tools = () => Object.keys(lab().used || {}).length, react = () => lab().is?.react?.best || 0, clicks = () => lab().is?.clicks?.best || 0, classes = () => Object.keys(store.own.classes?.done || {}).filter((k) => !k.startsWith('my-')).length, level = (re, not) => () => Object.keys(store.own.classes?.done || {}).filter((k) => !k.startsWith('my-') && re.test(k) !== !!not).length;
// id, group, rank, icon, name, what for, how far you are, how far to go, unit
export const LIST = [
  ['play1', 'Playing', 'comet', 'play', 'Lift-off', 'Play a first game from here', () => played().length, 1], ['play5', 'Playing', 'comet', 'pad', 'Short orbit', 'Play five different games', () => played().length, 5], ['play20', 'Playing', 'moon', 'pad', 'Long orbit', 'Play twenty different games', () => played().length, 20], ['play50', 'Playing', 'sun', 'pad', 'Deep space', 'Play fifty different games', () => played().length, 50],
  ['h10', 'Playing', 'comet', 'clock', 'Ten hours up', 'Ten hours of play, all games together', hours, 10, 'h'], ['h100', 'Playing', 'moon', 'clock', 'A hundred hours up', 'A hundred hours of play', hours, 100, 'h'], ['h1000', 'Playing', 'sun', 'clock', 'Light years', 'A thousand hours of play', hours, 1000, 'h'], ['one50', 'Playing', 'moon', 'heart', 'Home planet', 'Fifty hours in one game', most, 50, 'h'], ['one250', 'Playing', 'sun', 'heart', 'Never left', 'Two hundred and fifty hours in one game', most, 250, 'h'],
  ['shelf25', 'Collecting', 'comet', 'layers', 'Asteroid belt', 'Twenty-five games on your shelf', () => games().length, 25], ['shelf100', 'Collecting', 'moon', 'layers', 'Star cluster', 'A hundred games on your shelf', () => games().length, 100], ['stores3', 'Collecting', 'moon', 'globe', 'Three suns', 'Games from three different stores', stores, 3], ['fav5', 'Collecting', 'comet', 'star', 'Constellation', 'Give five games a star', () => store.own.games.fav.length, 5],
  ['task1', 'Working', 'comet', 'check', 'First step', 'Finish a task', tasks, 1], ['task50', 'Working', 'moon', 'check', 'Fifty small steps', 'Finish fifty tasks', tasks, 50], ['work10', 'Working', 'comet', 'clock', 'Clocked in', 'Ten hours on the timer', worked, 10, 'h'], ['work100', 'Working', 'moon', 'clock', 'Night shift', 'A hundred hours on the timer', worked, 100, 'h'], ['work500', 'Working', 'sun', 'clock', 'Studio of one', 'Five hundred hours on the timer', worked, 500, 'h'], ['paid1', 'Working', 'moon', 'money', 'First light', 'A commission, paid', paid, 1], ['paid10', 'Working', 'sun', 'money', 'Steady star', 'Ten commissions, paid', paid, 10],
  ['class1', 'Making', 'comet', 'cap', 'First line', 'Finish a lesson in Classes', classes, 1], ['class20', 'Making', 'moon', 'cap', 'Getting serious', 'Finish twenty lessons', classes, 20], ['class47', 'Making', 'sun', 'cap', 'Speaks Luau', 'Finish all the Basics in Classes', level(/^(ui|fig|adv|el)-/, true), 47], ['classUi', 'Making', 'moon', 'cap', 'Every pixel', 'Finish all the UI classes', level(/^(ui|fig)-/), 20], ['classAdv', 'Making', 'sun', 'cap', 'Built to last', 'Finish all the Advanced classes', level(/^adv-/), 13], ['classElite', 'Making', 'sun', 'cap', 'Elite', 'Finish all the Elite classes', level(/^el-/), 14],
  ['lab5', 'Making', 'comet', 'wand', 'Curious', 'Open five tools in the Lab', tools, 5], ['lab22', 'Making', 'sun', 'wand', 'Mad scientist', 'Open every tool in the Lab', tools, 36], ['quick', 'Making', 'moon', 'bolt', 'Quicker than light', 'Average under 220 ms in Reaction time', react, 220, 'less'], ['fast', 'Making', 'moon', 'up', 'Meteor shower', 'Eight clicks a second in the Lab', clicks, 8], ['tour', 'Making', 'comet', 'pin', 'Star chart', 'Take the tour, or skip it bravely', () => (store.own.tour?.done ? 1 : 0), 1],
];
const mine = () => store.own.trophies;
const done = ([, , , , , , at, goal, unit]) => { const v = at(); return unit === 'less' ? v > 0 && v < goal : v >= goal; };
export const state = () => { const got = mine() || {}, l = LIST.map((x) => { const [id, group, rank, ic, name, what, at, goal, unit] = x, v = at(); return { id, group, rank, ic, name, what, value: v, goal, unit, got: id in got, when: got[id] || 0, part: unit === 'less' ? (v ? Math.min(1, goal / v) : 0) : Math.min(1, v / goal) }; }); return { list: l, got: l.filter((x) => x.got).length, all: 'saturn' in got, when: got.saturn || 0 }; };

let timer = 0;
export function check(quiet = false) {
  if (!store.cfg.games) return; const first = !mine(), got = mine() || (store.own.trophies = {}), fresh = LIST.filter((x) => !(x[0] in got) && done(x)); if (!first && !fresh.length) return;
  for (const x of fresh) got[x[0]] = first || quiet ? 0 : Date.now(); if (!('saturn' in got) && LIST.every((x) => x[0] in got)) { got.saturn = first ? 0 : Date.now(); if (!first) fresh.push(['saturn', '', 'saturn', 'star', 'The whole system', 'Every trophy there is']); } save(); if (first || quiet) return;
  fresh.forEach(pop);
}
// Work is read from its file when first needed: what it already holds is not news.
let sawWork = false;
export function init() { check(); const soon = () => { clearTimeout(timer); timer = setTimeout(() => { if (store.work && !sawWork) { sawWork = true; if (!store.own.trophiesWork) { store.own.trophiesWork = true; check(true); return; } } check(); }, 900); }; for (const k of ['stats', 'work', 'games', 'lab', 'classes']) watch(k, soon); }

export const medal = (rank, ic, got = true) => `<span class="tro-m ${got ? '' : 'dark'}" style="--m:${RANK[rank][1]}"><i class="tro-r"></i><i class="tro-b">${icon(ic)}</i><i class="tro-f"></i></span>`;
let line = Promise.resolve(); // one at a time: two on the same spot cannot be read
const pop = (t) => { line = line.then(() => show(t)); };
function show([, , rank, ic, name, what]) { if (document.hidden) return; const n = el(`<div class="tro-pop" role="status">${medal(rank, ic)}<span><small>Trophy earned</small><b>${esc(name)}</b><i>${esc(what)}</i></span></div>`); document.body.append(n); sound.play('star'); sound.swell?.(0.25); return new Promise((ok) => { setTimeout(() => { n.classList.add('out'); setTimeout(() => { n.remove(); ok(); }, 500); }, 5200); }); }
