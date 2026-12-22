// Classes: learn Luau from the first line on. A course with code that runs right here (luau/run.js, in a worker of its own),
// a place to try things, a teacher (your own AI, with a prompt written from your answers), and a word list.
import { app } from '../main.js';
import { send } from '../host.js';
import { store, save, changed } from '../store.js';
import { frame, foot } from '../frame.js';
import { sound } from '../sound.js';
import { fx } from '../fx.js';
import { editor, paintCode } from '../editor.js';
import { course, read, run, TRACKS } from '../luau/course.js';
import { explain } from '../luau/explain.js';
import { lint } from '../luau/lint.js';
import { WORDS } from '../luau/words.js';
import { handButtons } from '../hand.js';
import { screen, screenSize } from '../screen.js';
import { design } from '../design.js';
import { resources } from './classes-more.js';
import { $, $$, el, esc, fmt, icon, menu, confirm, toast, button, iconButton, choice, toggle, debounce, still } from '../ui.js';

const VIEWS = [['map', 'Course'], ['lesson', 'Lesson'], ['play', 'Playground'], ['teacher', 'Teacher'], ['words', 'Word list'], ['resources', 'Resources']];
export const own = () => { const o = (store.own.classes ||= {}); o.done ||= {}; o.quiz ||= {}; o.code ||= {}; o.mine ||= []; o.ask ||= {}; return o; };
let f = null, root = null, units = [], seq = 0, runs = new Set();
const keep = debounce(save, 700), copy = (text, say = 'Copied') => { send('copyText', { text }); sound.play('pick'); toast(say); };
// Your own lessons stand behind the course, as a unit of their own.
const mine = () => own().mine.map((m) => { const l = read('# x | y\n' + m.text)[0]?.lessons[0]; return l && { ...l, id: m.id, unit: 'Made for you', mine: true }; }).filter(Boolean);
const all = () => { const m = mine(); return m.length ? [...units, { name: 'Made for you', sub: 'Lessons your teacher wrote', lessons: m }] : units; }, list = () => all().flatMap((u) => u.lessons), find = (id) => list().find((l) => l.id === id), next = () => list().find((l) => !own().done[l.id]) || null;
const track = (l) => units.find((u) => u.lessons.includes(l))?.track || 'mine';
const text = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');

const part = {
  get frame() { return f; },
  async open(place, { view, ...args } = {}) {
    root = place; f = frame(root, { title: 'Classes', views: VIEWS, home: () => app.home(), onView: paint }); f.body.append(el('<p class="cl-wait"><i class="spin"></i>Opening the course</p>')); const me = ++seq;
    try { units = await course(); } catch (e) { if (me === seq) f.body.replaceChildren(el(`<div class="empty"><b>The lessons did not open</b>${esc(e.message)}</div>`)); return; } if (me !== seq || !f) return; this.goto(view, args);
  },
  close() { leave(); f = null; root = null; },
  goto(view, args = {}) { if (!units.length) return; if (view && !VIEWS.some((v) => v[0] === view)) { args = { id: view }; view = 'lesson'; } f.show(view || (own().at && !Object.keys(own().done).length ? 'lesson' : 'map'), args); },
  action(a) { if (a === 'back' && f?.view === 'lesson') { sound.play('back'); f.show('map'); return true; } if (a === 'search') { const i = $('.cl-find input', root); if (i) { i.focus(); return true; } } return false; },
  hints: () => [['ok', f?.view === 'map' ? 'Open the lesson' : 'Choose'], f?.view === 'words' ? ['search', 'Search'] : null, ['back', f?.view === 'lesson' ? 'Course' : 'Menu']], side: () => [['prev', ''], ['next', 'Views']],
};
export default part;
const leave = () => { seq++; runs.forEach((r) => r.stop()); runs.clear(); };
function paint(view, body, _f, args = {}) { leave(); root.dataset.view = view; ({ map, lesson, play, teacher, words, resources: (b, a) => resources(b, a, { frame: f, show: (v, x) => f.show(v, x), copy }) })[view](body, args); foot(); }

// ================================================================ The course: every unit a constellation, every lesson a star
function map(body, { track: want } = {}) {
  const o = own(), us0 = all(), total = list().length, got = list().filter((l) => o.done[l.id]).length, now = next(), T = [...TRACKS, ...(us0.some((u) => !u.track) ? [['mine', 'Made for you', 'Lessons your teacher wrote']] : [])]; if (want) o.track = want; if (!T.some((t) => t[0] === o.track)) o.track = now ? track(now) : 'basics';
  const box = el('<div class="scroll cl-map"></div>'), head = el(`<header class="cl-top"><div class="grow"><h2 class="cl-name">${got === total ? 'You finished every class' : got ? 'Your way through Luau' : 'Luau, UI and big systems'}</h2><p class="dim">${got ? `${got} of ${total} lessons done.` : `${total} short lessons for Roblox developers, with code that runs right here.`} ${now && got ? `Next is ${esc(now.name)}.` : 'Start at any level: nothing is locked.'}</p></div></header>`);
  if (now) head.append(button(got ? 'Go on' : 'Start with the first one', () => f.show('lesson', { id: now.id }), { main: true, ic: 'play' })); head.append(button('Ask a teacher', () => f.show('teacher'), { ic: 'chat' }));
  const tabs = el('<nav class="cl-lv" role="tablist" aria-label="Level"></nav>'), sky = el('<div class="cl-skies"></div>'); box.append(head, tabs, sky);
  const draw = () => {
    tabs.replaceChildren(...T.map(([id, name, sub]) => { const L = us0.filter((u) => (u.track || 'mine') === id).flatMap((u) => u.lessons), d = L.filter((l) => o.done[l.id]).length, b = el(`<button role="tab" aria-selected="${id === o.track}" class="${id === o.track ? 'on' : ''}" style="--p:${L.length ? d / L.length : 0}"><b>${esc(name)}</b><small>${esc(sub)}</small><span class="num">${d} of ${L.length}</span></button>`); b.onclick = () => { if (o.track === id) return; sound.play('toggle'); o.track = id; keep(); draw(); }; return b; }));
    const us = us0.filter((u) => (u.track || 'mine') === o.track), wide = Math.max(7, ...us.map((u) => u.lessons.length)); let k = 0;
    sky.replaceChildren(...us.map((u, ui) => {
      const n = u.lessons.length, at = (i) => [((i + 0.5) / wide) * 100, 50 + Math.sin(i * 1.9 + ui * 2.3) * 24], d = u.lessons.filter((l) => o.done[l.id]).length;
      const r = el(`<section class="cl-u ${d === n ? 'all' : ''}" style="--i:${ui}"><div class="cl-un"><b>${esc(u.name)}</b><small>${esc(u.sub)}</small><span class="num">${d} of ${n}</span></div><div class="cl-sky"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${u.lessons.slice(1).map((l, i) => { const [a, b] = at(i), [x, y] = at(i + 1); return `<path class="${o.done[l.id] && o.done[u.lessons[i].id] ? 'on' : ''}" vector-effect="non-scaling-stroke" d="M${a} ${b}L${x} ${y}"/>`; }).join('')}</svg></div></section>`), sk = $('.cl-sky', r);
      u.lessons.forEach((l, i) => { const [x, y] = at(i), b = el(`<button class="cl-star ${o.done[l.id] ? 'done' : ''} ${now?.id === l.id ? 'now' : ''}" style="left:${x}%;--y:${(y / 100).toFixed(3)};--k:${k++}" title="${esc(l.sub)}"><i></i><span>${esc(l.name)}</span></button>`); b.onclick = () => { sound.play('confirm'); f.show('lesson', { id: l.id }); }; sk.append(b); }); return r;
    }));
  }; draw(); body.append(box);
}

// ================================================================ Code that runs: an editor, its buttons, and what it wrote
function outcome(o, { goto, ask } = {}) {
  const box = el('<div class="cl-out" hidden><div class="cl-lines mono sel" role="log"></div><div class="cl-tree"></div></div>'), lines = $('.cl-lines', box), tree = $('.cl-tree', box), scr = screen((m) => box.tell?.(m)); box.scr = scr; box.prepend(scr);
  box.clear = () => { lines.replaceChildren(); tree.replaceChildren(); scr.clear(); box.hidden = false; };
  box.say = (l) => { for (const x of l) {
    const n = el(`<p class="${x.k}">${esc(x.t) || ' '}</p>`); if (x.k === 'err') { const why = explain(x.t, x.x); if (why) n.append(el(`<small>${esc(why)}</small>`)); const a = el('<span class="cl-ea"></span>'); if (x.line && goto) { const b = button(`Go to line ${x.line}`, () => goto(x.line), { quiet: true }); a.append(b); } if (ask) a.append(button('Ask a teacher', () => ask(x.t), { quiet: true, ic: 'chat' })); if (a.childElementCount) n.append(a); }
    lines.append(n); } lines.scrollTop = lines.scrollHeight; };
  // What stands in the pretend game now: only what the script put there.
  box.show = (t) => { const row = (x, d) => [`<div style="--d:${d}"><b>${esc(x.n)}</b><small>${esc(x.c)}</small>${x.p.map(([a, b]) => `<span>${esc(a)} <i>${esc(b)}</i></span>`).join('')}</div>`, ...(x.ch || []).flatMap((c) => row(c, d + 1))]; if (t?.length) tree.append(el('<p class="cl-k">In the game now</p>'), el(`<div class="cl-tr">${t.flatMap((x) => row(x, 0)).slice(0, 80).join('')}</div>`)); };
  return box;
}
// One bench: write, run, read. extra: more buttons. check: the task's own test.
function bench(src, { start = src, save: put, rows = 3, max = 24, after = '', check = null, live = false, name = 'Code', big = false, more = [], ask } = {}) {
  const n = el(`<div class="cl-b ${big ? 'big' : ''}"></div>`), acts = el('<div class="cl-acts"></div>'), fixed = !!after && !live; let now = null;
  const ed = editor(src, { rows, max, label: name, run: () => go(), change: (v) => { put?.(v); reset.hidden = v === start; } }), out = outcome(n, { goto: ed.goto, ask: ask && ((err) => ask(ed.value, err)) });
  const label = (b, ic, t) => { b.innerHTML = icon(ic) + esc(t); }, stop = () => { now?.stop(); };
  const go = async (test) => {
    if (now) { stop(); if (!test) return; } const me = seq; out.clear(); n.classList.add('runs'); label(play, 'stop', 'Stop'); let any = false, wrong = false;
    const r = run(ed.value, { fast: !!test, screen: screenSize(), ui: (l) => { if (now !== r) return; any ||= l.length > 0; out.scr.live(!test && !fixed); out.scr.draw(l); }, after: fixed || test ? after : '', check: test ? check : '', say: (l) => { if (now !== r) return; any ||= l.length > 0; wrong ||= l.some((x) => x.k === 'err'); out.say(l); ed.mark(l.filter((x) => x.k === 'err' && x.line).map((x) => ({ line: x.line, kind: 'bad', say: x.t }))); } }); now = r; out.tell = (m) => r.send(m); runs.add(r);
    const d = await r.done; runs.delete(r); out.scr.live(false); if (now === r) now = null; else return d; if (me !== seq) return d; n.classList.remove('runs'); label(play, 'play', 'Run');
    if (d.stopped && !out.scr.hidden) { /* the screen says it */ } else if (d.stopped) out.say([{ k: 'note', t: 'Stopped.' }]); else if (!any && !test) out.say([{ k: 'note', t: d.tree?.length ? 'It ran, and wrote nothing.' : 'It ran, and wrote nothing. Use print to see something.' }]); if (!test) out.show(d.tree); n.last = { ...d, wrong }; return n.last;
  };
  const play = button('Run', () => go(), { main: !check, ic: 'play', tip: 'Ctrl+Enter' }), reset = button('Start over', () => { ed.set(start); put?.(start); reset.hidden = true; out.hidden = true; }, { quiet: true, ic: 'undo' }); reset.hidden = src === start;
  acts.append(play, ...more, reset); n.append(ed, acts, out); n.ed = ed; n.go = go; n.out = out; n.acts = acts; n.stop = stop; return n;
}

// ================================================================ One lesson
function lesson(body, { id } = {}) {
  const o = own(), l = find(id) || find(o.at) || next() || list()[0], L = list(), i = L.findIndex((x) => x.id === l.id), u = all().find((x) => x.lessons.some((y) => y.id === l.id)); o.at = l.id; save();
  const box = el('<div class="cl-l"><nav class="scroll cl-nav" aria-label="Lessons"></nav><article class="scroll cl-on"><div></div></article></div>'), nav = $('.cl-nav', box), on = $('.cl-on > div', box); body.append(box);
  const side = () => nav.replaceChildren(...all().filter((x) => (x.track || 'mine') === track(l)).flatMap((x) => [el(`<p class="cl-g">${esc(x.name)}</p>`), ...x.lessons.map((y) => { const b = el(`<button class="cl-t ${y.id === l.id ? 'on' : ''} ${o.done[y.id] ? 'done' : ''}"><i></i><span class="cut">${esc(y.name)}</span></button>`); b.onclick = () => { sound.play('toggle'); f.show('lesson', { id: y.id }); }; return b; })])); side(); $('.cl-t.on', nav)?.scrollIntoView({ block: 'center' });
  const head = el(`<header class="cl-h"><div class="grow"><p class="cl-k">${esc(u.name)}, ${u.lessons.findIndex((x) => x.id === l.id) + 1} of ${u.lessons.length}</p><h2 class="cl-name">${esc(l.name)}</h2><p class="dim">${esc(l.sub)}</p></div></header>`); head.append(button('Ask about this', () => toTeacher({ kind: 'explain', topic: `${l.name}: ${l.sub}` }), { quiet: true, ic: 'chat' }));
  if (l.mine) head.append(iconButton('trash', 'Delete this lesson', async () => { if (!(await confirm('Delete this lesson?', `\u201c${l.name}\u201d was written for you and is only kept here.`, 'Delete'))) return; o.mine = o.mine.filter((m) => m.id !== l.id); delete o.done[l.id]; delete o.code[l.id]; o.at = ''; save(); f.show('map'); })); on.append(head);
  for (const b of l.body) { if (b.k === 'text') on.append(el(`<p class="cl-p">${text(b.t)}</p>`)); else if (b.k === 'steps') on.append(el(`<ol class="cl-steps">${b.l.map((t) => `<li>${text(t)}</li>`).join('')}</ol>`)); else if (b.k === 'table') on.append(el(`<table class="cl-tab"><thead><tr>${b.l[0].map((t) => `<th>${text(t)}</th>`).join('')}</tr></thead><tbody>${b.l.slice(1).map((r) => `<tr>${r.map((t) => `<td>${text(t)}</td>`).join('')}</tr>`).join('')}</tbody></table>`)); else if (b.k === 'design') on.append(design(b.code, { play: (code) => f.show('play', { code }) })); else if (b.k === 'warn') on.append(el(`<p class="cl-w">${icon('alert')}<span>${text(b.t)}</span></p>`)); else on.append(bench(b.code, { name: 'Example', ask: (c, e) => toTeacher({ kind: 'fix', code: c, topic: e }) })); }
  if (l.quiz) on.append(el('<h3 class="cl-s">A question</h3>'), quiz(l)); on.append(el('<h3 class="cl-s">Your turn</h3>'), task(l, side));
  const p = L[i - 1], q = L[i + 1], end = el('<footer class="cl-end"></footer>'); if (p) end.append(button(p.name, () => f.show('lesson', { id: p.id }), { quiet: true, ic: 'back' })); end.append(el('<span class="grow"></span>')); end.append(q ? button(`Next: ${q.name}`, () => f.show('lesson', { id: q.id }), { ic: 'next' }) : button('Back to the course', () => f.show('map'), { ic: 'cap' })); on.append(end);
}
function quiz(l) {
  const { q, a, right, why } = l.quiz, o = own(), n = el(`<div class="cl-q"><p class="cl-p">${text(q)}</p><div role="radiogroup" aria-label="Answers"></div><p class="cl-why" hidden></p></div>`), w = $('.cl-why', n), box = $('[role=radiogroup]', n);
  a.forEach((x, i) => { const b = el(`<button role="radio" aria-checked="false"><i></i><span>${text(x)}</span></button>`); b.onclick = () => { const yes = i === right; $$('button', box).forEach((c) => { c.setAttribute('aria-checked', c === b); c.classList.remove('good', 'bad'); }); b.classList.add(yes ? 'good' : 'bad'); sound.play(yes ? 'pick' : 'error'); w.hidden = false; w.textContent = yes ? `Right. ${why}` : 'Not that one. Try another.'; w.classList.toggle('good', yes); if (yes) { o.quiz[l.id] = 1; keep(); } }; box.append(b); });
  return n;
}
function task(l, side) {
  const o = own(), x = l.ex, n = el(`<div class="cl-task ${o.done[l.id] ? 'done' : ''}"><p class="cl-p">${text(x.do)}</p></div>`), say = el('<p class="cl-verdict" role="status" hidden></p>'), tip = el(`<p class="cl-hint" hidden>${icon('bulb')}<span>${text(x.hint)}</span></p>`), sol = el(`<div class="cl-sol mc-j" hidden><p class="cl-k">One way to do it</p><pre class="mono sel">${paintCode(x.answer).join('\n')}</pre></div>`);
  const check = button('Check it', async (b) => {
    say.hidden = true; b.disabled = true; const me = seq, d = await w.go(true); b.disabled = false; if (me !== seq || !d || d.stopped) return; say.hidden = false; const pass = !!d.pass; say.className = `cl-verdict ${pass ? 'good' : 'bad'}`;
    say.innerHTML = pass ? `${icon('check')}<span><b>That works.</b> ${o.done[l.id] ? '' : `Lesson ${Object.keys(o.done).filter((k) => find(k)).length + 1} of ${list().length} is done.`}</span>` : `${icon('alert')}<span><b>Not yet.</b> ${esc(d.why || (d.wrong ? 'There is an error in the code. Read what it says above.' : 'Something is still missing.'))}</span>`;
    if (!pass) { sound.play('error'); return; } sound.play('star'); if (!still()) { const r = check.getBoundingClientRect(); fx.warp(r.left + r.width / 2, r.top, 0.45); } n.classList.add('done'); if (!o.done[l.id]) { o.done[l.id] = Date.now(); save(); changed('classes'); side(); }
  }, { main: true, ic: 'check' });
  const w = bench(o.code[l.id] ?? x.start, { start: x.start, rows: 5, after: x.after || '', check: x.check, live: track(l) === 'ui', name: 'Your code', save: (v) => { if (v === x.start) delete o.code[l.id]; else o.code[l.id] = v.slice(0, 20000); keep(); }, ask: (c, e) => toTeacher({ kind: 'fix', code: c, topic: `Task: ${x.do}\nThe error: ${e}` }), more: [check, button('Hint', () => { tip.hidden = !tip.hidden; }, { quiet: true, ic: 'bulb' }), button('Show a solution', async (b) => { if (sol.hidden && !o.done[l.id] && !(await confirm('Look at the solution?', 'Trying a little longer teaches more than reading it. The hint may be enough.', 'Show it'))) return; sol.hidden = !sol.hidden; b.lastChild.textContent = sol.hidden ? 'Show a solution' : 'Hide the solution'; }, { quiet: true, ic: 'eye' })] });
  w.out.after(say); n.append(w, tip, sol); return n;
}

// ================================================================ Playground: anything you like
const PAD = '-- Try anything here. Ctrl+Enter runs it.\nfor i = 1, 5 do\n\tprint(`Hello number {i}`)\nend\n';
const READY = [
  ['A lava floor', 'local lava = Instance.new("Part")\nlava.Name = "Lava"\nlava.Size = Vector3.new(20, 1, 20)\nlava.Color = Color3.fromRGB(255, 90, 0)\nlava.Anchored = true\nlava.Parent = workspace\n\nlava.Touched:Connect(function(hit)\n\tlocal humanoid = hit.Parent:FindFirstChildOfClass("Humanoid")\n\tif humanoid then\n\t\thumanoid.Health = 0\n\t\tprint(hit.Parent.Name, "is toast")\n\tend\nend)\n'],
  ['A shop with a RemoteEvent', '-- FILE: Shop (Script)\nlocal PRICES = { Sword = 100, Bow = 80 }\nlocal coins = {}\n\nlocal buy = Instance.new("RemoteEvent")\nbuy.Name = "Buy"\nbuy.Parent = game:GetService("ReplicatedStorage")\n\nbuy.OnServerEvent:Connect(function(player, item)\n\tlocal have = coins[player] or 150\n\tlocal price = typeof(item) == "string" and PRICES[item]\n\tif not price or have < price then\n\t\tbuy:FireClient(player, false)\n\t\treturn\n\tend\n\tcoins[player] = have - price\n\tbuy:FireClient(player, true, item, coins[player])\nend)\n\n-- FILE: Button (LocalScript)\nlocal buy = game:GetService("ReplicatedStorage"):WaitForChild("Buy")\n\nbuy.OnClientEvent:Connect(function(ok, item, left)\n\tprint(if ok then `Got a {item}, {left} coins left` else "That did not work")\nend)\n\nbuy:FireServer("Sword")\nbuy:FireServer("Bow")\n'],
  ['A class', 'local Pet = {}\nPet.__index = Pet\n\nfunction Pet.new(name)\n\treturn setmetatable({ name = name, xp = 0, level = 1 }, Pet)\nend\n\nfunction Pet:feed(amount)\n\tself.xp += amount\n\twhile self.xp >= self.level * 10 do\n\t\tself.xp -= self.level * 10\n\t\tself.level += 1\n\t\tprint(`{self.name} is level {self.level} now`)\n\tend\nend\n\nlocal fox = Pet.new("Fox")\nfox:feed(45)\n'],
  ['A round timer', 'for round = 1, 2 do\n\tprint("Round", round)\n\tfor left = 3, 1, -1 do\n\t\tprint(left)\n\t\ttask.wait(0.5)\n\tend\nend\nprint("Over")\n'],
  ['Players and coins', 'local Players = game:GetService("Players")\n\nPlayers.PlayerAdded:Connect(function(player)\n\tlocal stats = Instance.new("Folder")\n\tstats.Name = "leaderstats"\n\tlocal coins = Instance.new("IntValue")\n\tcoins.Name = "Coins"\n\tcoins.Parent = stats\n\tstats.Parent = player\n\n\twhile player.Parent do\n\t\ttask.wait(0.5)\n\t\tcoins.Value += 5\n\t\tprint(player.Name, coins.Value)\n\tend\nend)\n'],
];
function play(body, { code } = {}) {
  const o = own(); if (code !== undefined) { if (o.pad && o.pad !== PAD && o.pad !== code) o.padBefore = o.pad; o.pad = code; save(); }
  const box = el('<div class="scroll cl-play"><div></div></div>'), found = el('<div class="cl-found"></div>'), src = o.pad ?? PAD, put = (v) => { w.ed.set(v); o.pad = v; save(); found.replaceChildren(); w.out.hidden = true; };
  const w = bench(src, { start: src, big: true, rows: 14, max: 26, name: 'Your script', save: (v) => { o.pad = v.slice(0, 60000); keep(); }, ask: (c, e) => toTeacher({ kind: 'fix', code: c, topic: e }), more: [
    button('Look for mistakes', () => { const r = lint(w.ed.value); w.ed.mark(r.found); found.replaceChildren(...(r.found.length ? r.found.map((x) => { const b = el(`<button class="cl-f ${x.kind}"><i></i><span class="num">Line ${x.line}</span><span>${esc(x.say)}</span></button>`); b.onclick = () => w.ed.goto(x.line); return b; }) : [el('<p class="dim">Nothing to complain about.</p>')])); sound.play(r.found.length ? 'nav' : 'pick'); }, { ic: 'eye' }),
    button('Examples', (b) => menu(b, [...READY.map(([n, s]) => ({ label: n, icon: 'code', run: () => { if (o.pad && o.pad !== PAD && !READY.some((r) => r[1] === o.pad)) o.padBefore = o.pad; put(s); } })), ...(o.padBefore ? ['-', { label: 'What I had before', icon: 'undo', run: () => { const v = o.padBefore; o.padBefore = w.ed.value; put(v); } }] : [])]), { quiet: true, ic: 'code' }),
    button('Add a script', (b) => menu(b, [['ModuleScript', 'Shared code, for require', 'Module', 'local Module = {}\n\nreturn Module\n'], ['Script', 'Runs on the server', 'Server', 'print("server")\n'], ['LocalScript', 'Runs on the player\u2019s screen', 'Client', 'print("client")\n']].map(([k, sub, n, s]) => ({ label: k, sub, icon: 'file', run: () => { let v = w.ed.value.trimEnd(); if (v && !/^-- FILE:/m.test(v)) v = `-- FILE: Main (Script)\n${v}`; let nm = n, i = 2; while (new RegExp(`^-- FILE: ${nm} `, 'm').test(v)) nm = n + i++; const p = `-- FILE: ${nm} (${k})\n${s}`; put(k === 'ModuleScript' ? `${p}\n${v}\n` : `${v}\n\n${p}`); } }))), { quiet: true, ic: 'plus' }),
    iconButton('copy', 'Copy the script', () => copy(w.ed.value)),
  ] });
  $('div', box).append(el('<header class="cl-h"><div class="grow"><h2 class="cl-name">Playground</h2><p class="dim">Luau with a small pretend game around it: parts, players, remotes and saving. Make a ScreenGui and it stands here, ready to click. CFrame, raycasts and sounds only work in Studio.</p></div></header>'), w); w.acts.after(found); body.append(box);
}

// ================================================================ The teacher: a prompt from your answers, for the AI you use
const KINDS = [['explain', 'Explain something'], ['practice', 'Give me tasks'], ['fix', 'Look at my code'], ['build', 'Build it with me'], ['plan', 'Make me a plan'], ['lesson', 'A lesson for here']];
const LEVELS = [['new', 'I never coded'], ['some', 'Variables, ifs, loops'], ['fine', 'I write whole scripts'], ['other', 'I know another language']];
const HOWS = [['steps', 'Small steps, with questions'], ['task', 'Explain, then a task'], ['hints', 'Only hints'], ['short', 'Short and direct']];
const IDEAS = ['Variables', 'Abstraction', 'Tables', 'Classes and metatables', 'RemoteEvents without cheaters', 'Saving player data', 'A sword that does damage', 'A pet that follows you', 'A shop with a menu', 'Rounds and a lobby'];
const toTeacher = (a) => { const o = own(); o.ask = { ...o.ask, code: '', ...a }; delete o.ask.edited; save(); f.show('teacher'); };
const FORMAT = `Write one lesson for the lesson player in my app. It reads exactly the format below, so keep every sign at the start of the lines. Give me the whole lesson inside one code block that is fenced with four backticks, and nothing else.

## short-id | Title | What it teaches, in a few words
Plain sentences explain it. One paragraph is one line. Names of code go between single backticks.
\`\`\`lua
-- an example that runs by itself and prints something
\`\`\`
More text and up to three more examples.
! One thing that often goes wrong.
? A question about it
- A wrong answer
+ The right answer
- Another wrong answer
= Why it is right, in one sentence.
> The task, in one or two sentences.
\`\`\`start
-- what I start with; it must not solve the task yet
\`\`\`
\`\`\`check
-- Luau that runs after my code, in the same scope. It sees my local variables and functions.
-- OUT is everything I printed, as one text. SRC is my code.
assert(OUT == "5", "A friendly sentence about what is still missing.")
\`\`\`
\`\`\`answer
-- a solution that passes the check
\`\`\`
~ A hint that does not give it away.

The app runs Luau with a small pretend game: string, table, math, task, coroutine, Instance.new with parts, folders, value objects, attributes and tags, Players, RemoteEvents, ModuleScripts and data stores in memory. It shows user interface: ScreenGui, frames, labels, buttons, text boxes, scrolling frames, layouts, corners, strokes, gradients and tweens. It has no CFrame, raycasts, sounds or physics. A line "-- FILE: Name (ModuleScript)", "(Script)" or "(LocalScript)" starts another script; modules are in ReplicatedStorage.`;
const levelOf = (a) => a.level || (Object.keys(own().done).length > 11 ? 'some' : 'new');
export function prompt(a = own().ask) {
  const L = [], kind = a.kind || 'explain', topic = (a.topic || '').trim(), code = (a.code || '').trim(), goal = (a.goal || '').trim(), level = levelOf(a), how = a.how || 'steps', lang = (a.lang || '').trim(), done = a.tell === false ? [] : units.flatMap((u) => u.lessons).filter((l) => own().done[l.id]);
  L.push({ explain: `You are my patient teacher for Luau, the language of Roblox. Teach me this: ${topic}`, practice: `You are my teacher for Luau, the language of Roblox. Let me practise this: ${topic}`, fix: 'You are my teacher for Luau, the language of Roblox. My code does not do what I want. Help me find out why, so that I learn it and don\u2019t need you the next time.', build: `You are my teacher for Luau and Roblox. I want to build this myself, with your help: ${topic}`, plan: `You are my teacher for Luau and Roblox. Make me a learning plan for this goal: ${topic}`, lesson: `You are a teacher for Luau, the language of Roblox. I want to learn this: ${topic}` }[kind]);
  if (kind === 'fix' && topic) L.push(`What happens, or what I want:\n${topic}`); if (code) L.push(`My code:\n\`\`\`lua\n${code}\n\`\`\``); if (goal) L.push(`The game I want to make: ${goal}. Take your examples from it where that fits.`);
  L.push(`Where I am: ${{ new: 'I have never written code. Explain every word that a beginner can\u2019t know, the first time you use it.', some: 'I know variables, ifs, loops and simple functions. I am unsure about everything after that.', fine: 'I write whole scripts by myself. Skip the basics, and tell me how experienced people do it and why.', other: 'I can code in another language, but Luau and Roblox are new to me. Show me what is different here, such as counting from 1, ~=, local, metatables, and server and client.' }[level]}${done.length ? ` I have already finished lessons about: ${done.map((l) => l.name.toLowerCase()).join(', ')}.` : ''}`);
  if (kind === 'lesson') { L.push(FORMAT); } else {
    L.push(`How to teach me:\n${[...{ steps: ['Go in small steps. After each step ask me one question, and wait for my answer before you go on.', 'If my answer is wrong, don\u2019t correct it at once. Ask something that lets me see it myself.'], task: ['Explain it with one short example, then give me a task I can do in five to ten minutes.', 'Wait for my solution, look at it, and only then go on. Make the next task a little harder.'], hints: ['Don\u2019t write the solution. Give me one hint at a time, from vague to clear.', 'Only when I say \u201cshow me\u201d may you write the code, and then explain each line.'], short: ['Keep it short: the idea, one example, the most common mistake.', 'End with one small task for me.'] }[how],
      kind === 'fix' && 'First tell me in one sentence what the code really does now. Then lead me to the place where it goes wrong.', kind === 'practice' && 'Give me one task at a time, never a list. Tell me what the output should be, so that I can check it myself.', kind === 'build' && 'Begin with a list of the parts it needs, from easy to hard. Then we make one part at a time, and each one has to work in Studio before the next.', kind === 'plan' && 'Give me steps of one to two hours. For each: what I learn, what I build with it, and how I know that I can do it. Put something playable in the first week.', 'Everything in Luau for Roblox, never Lua from elsewhere. Use the present ways: local, task.wait, :Connect, GetService.', 'Say for each script whether it is a Script, a LocalScript or a ModuleScript, and where it belongs in Studio.', 'When something could be used by cheaters or lose a player\u2019s data, say so.', 'If you are not sure that a Roblox function exists, say so and tell me to look it up at create.roblox.com/docs.'].filter(Boolean).map((x) => `- ${x}`).join('\n')}`);
  }
  if (lang && !/^english$/i.test(lang)) L.push(kind === 'lesson' ? `Write the text of the lesson in ${lang}. Leave the code and the signs as they are.` : `Talk to me in ${lang}. Leave the names in the code in English.`); return L.join('\n\n') + '\n';
}
function teacher(body, args = {}) {
  const o = own(), a = o.ask; Object.assign(a, args); a.kind ||= 'explain'; a.how ||= 'steps';
  const box = el('<div class="scroll cl-ask"><section class="cl-form"></section><section class="cl-pr"><p class="cl-k">What your teacher will be told</p><div class="cl-brief"><textarea spellcheck="true" aria-label="The prompt"></textarea></div><div class="cl-acts"></div><div class="cl-in"></div></section></div>'), F = $('.cl-form', box), t = $('.cl-brief textarea', box), acts = $('.cl-acts', box); body.append(box);
  const again = button('Write it from my answers again', () => { delete a.edited; save(); fill(); }, { quiet: true, ic: 'reload' }), fill = () => { t.value = a.edited ?? prompt(a); again.hidden = a.edited === undefined; }, set = (k, v) => { a[k] = v; delete a.edited; fill(); keep(); }; t.oninput = () => { a.edited = t.value; again.hidden = false; keep(); };
  const lab = (l, n, sub = '') => { const w = el(`<div class="cl-fl"><span>${l}${sub ? ` <i>${sub}</i>` : ''}</span></div>`); w.append(n); return w; }, long = (k, hint, rows = 2, cls = '') => { const n = el(`<div class="cl-ta ${cls}"><textarea rows="${rows}" spellcheck="${cls !== 'mono'}" placeholder="${esc(hint)}"></textarea></div>`), i = $('textarea', n); i.value = a[k] || ''; i.oninput = () => set(k, i.value); n.input = i; return n; };
  const form = () => {
    const TOPIC = { explain: ['What do you want to understand?', 'For example: why does my variable become nil?'], practice: ['What do you want to practise?', 'For example: loops and tables'], fix: ['What happens, or what do you want?', 'Paste the red error text, or say what should happen'], build: ['What do you want to build?', 'For example: a door that opens for 50 coins'], plan: ['What do you want to be able to do?', 'For example: make my own simulator with a friend by spring'], lesson: ['What should the lesson teach?', 'For example: string.format for money'] }[a.kind], topic = long('topic', TOPIC[1], 3);
    const chips = el('<div class="cl-chips"></div>'); if (!['fix', 'plan'].includes(a.kind)) for (const x of IDEAS) { const b = el(`<button>${esc(x)}</button>`); b.onclick = () => { sound.play('toggle'); topic.input.value = x; set('topic', x); }; chips.append(b); }
    const lang = el('<label class="field"><input spellcheck="false" placeholder="English"></label>'), li = $('input', lang); li.value = a.lang || ''; li.oninput = () => set('lang', li.value); const n = Object.keys(o.done).filter((k) => !k.startsWith('my-')).length;
    F.replaceChildren(el('<h2 class="cl-name">Ask a teacher</h2>'), el('<p class="dim">Fill this in, and it becomes a good prompt for an AI: one that teaches you instead of doing it for you. It goes nowhere until you hand it over.</p>'), lab('What do you need?', choice(a.kind, KINDS, (v) => { set('kind', v); form(); $('.cl-in', box).replaceChildren(...(v === 'lesson' ? [paste()] : [])); }, 'Kind of help')), lab(TOPIC[0], topic), ...(chips.childElementCount ? [chips] : []),
      ...(['fix', 'explain'].includes(a.kind) ? [lab('Your code', long('code', 'Paste it here', a.kind === 'fix' ? 8 : 3, 'mono'), a.kind === 'fix' ? '' : 'if you like')] : []), lab('Your game', long('goal', 'For example: a fishing simulator on an island', 1), 'if you like'), lab('What you know already', choice(levelOf(a), LEVELS, (v) => set('level', v), 'Level')), ...(a.kind === 'lesson' ? [] : [lab('How you learn best', choice(a.how, HOWS, (v) => set('how', v), 'How'))]), lab('Language of the explanations', lang), ...(n ? [lab(`Tell it which ${n === 1 ? 'lesson' : `${n} lessons`} you finished`, toggle(a.tell !== false, (v) => set('tell', v), 'Tell it what I finished'))] : [])); fill();
  };
  const ready = () => { if (a.edited === undefined && !(a.topic || '').trim() && !(a.kind === 'fix' && (a.code || '').trim())) { toast('Say what it is about first.', 'bad'); $('.cl-ta textarea', F)?.focus(); return null; } return t.value; };
  form(); acts.append(...handButtons(ready, 'Luau teacher'), again); if (a.kind === 'lesson') $('.cl-in', box).append(paste());
}
// A lesson written by an AI: read, tried out, and only kept when it really works.
export async function trial(raw) {
  let src = raw.replace(/\r/g, ''); const from = src.search(/^## /m), stop = from < 0 ? -1 : src.slice(from).search(/^\s*(`{4,}|~{4,})\s*$/m); if (stop > 0) src = src.slice(0, from + stop); const i = src.search(/^## /m); if (i < 0) return { bad: ['There is no line that starts with ## and names the lesson.'] }; let l; try { l = read('# x | y\n' + src.slice(i))[0].lessons[0]; } catch (e) { return { bad: ['The lesson could not be read: ' + e.message] }; }
  const bad = [], x = l.ex; if (!l.name) bad.push('The first line needs three parts: ## id | Title | What it teaches.'); if (!l.body.some((b) => b.k === 'code')) bad.push('There is no example in a ```lua block.'); if (!l.quiz || l.quiz.right === undefined || l.quiz.a.length < 2) bad.push('The question needs at least two answers, and one of them has to start with +.'); if (!x.do) bad.push('There is no task. It starts with >.'); for (const k of ['start', 'check', 'answer']) if (x[k] === undefined) bad.push(`The block \`\`\`${k} is missing.`); if (bad.length) return { bad };
  const go = async (s, o = {}) => { const out = []; const r = await run(s, { fast: true, say: (m) => out.push(...m), ...o }).done; return { ...r, err: out.find((m) => m.k === 'err')?.t }; }, o = { check: x.check, after: x.after || '' };
  const [ans, st, ...exs] = await Promise.all([go(x.answer, o), go(x.start, o), ...l.body.filter((b) => b.k === 'code').map((b) => go(b.code))]); if (!ans.pass) bad.push(`The solution does not pass its own check: ${ans.why || ans.err || 'it did not finish.'}`); if (st.pass) bad.push('What I start with already passes the check, so there is nothing to do.'); exs.forEach((r, k) => { if (r.err && !l.body.filter((b) => b.k === 'code')[k].fails) bad.push(`Example ${k + 1} stops with an error: ${r.err}`); });
  return { bad, lesson: l, text: src.slice(i) };
}
function paste() {
  const n = el('<div class="cl-paste"><h3 class="cl-s">Bring the lesson back</h3><p class="dim">When the AI has written it, paste its whole answer here. It is tried out first, and then it stands in your course.</p><div class="cl-ta mono"><textarea rows="5" spellcheck="false" placeholder="## my-lesson | Title | What it teaches"></textarea></div><div class="cl-acts"></div><div class="cl-bad"></div></div>'), t = $('textarea', n), bad = $('.cl-bad', n);
  $('.cl-acts', n).append(button('Try it and keep it', async (b) => { if (!t.value.trim()) return toast('Paste the lesson first.', 'bad'); b.disabled = true; const r = await trial(t.value).catch((e) => ({ bad: [e.message] })); b.disabled = false; bad.replaceChildren(); if (r.bad.length) { sound.play('error'); bad.append(...r.bad.map((x) => el(`<p class="cl-verdict bad">${icon('alert')}<span>${esc(x)}</span></p>`)), button('Copy this for the AI', () => copy(`The lesson does not work in the app yet:\n${r.bad.map((x) => '- ' + x).join('\n')}\n\nPlease correct it and give me the whole lesson again, in the same format.`), { ic: 'copy' })); return; } const id = 'my-' + Date.now().toString(36); own().mine.push({ id, text: r.text }); save(); sound.play('star'); toast(`\u201c${r.lesson.name}\u201d is in your course now`, 'good'); f.show('lesson', { id }); }, { main: true, ic: 'check' }));
  return n;
}

// ================================================================ Word list
let wq = '';
function words(body) {
  const box = el('<div class="scroll cl-words"></div>'), find0 = el(`<label class="field cl-find">${icon('search')}<input placeholder="Find a word" spellcheck="false"></label>`), i = $('input', find0); f.right.append(find0); body.append(box);
  const draw = () => { const q = wq.toLowerCase(); box.replaceChildren(...WORDS.map(([g, l]) => { const hit = l.filter(([n, what, ex]) => !q || (n + ' ' + what + ' ' + ex).toLowerCase().includes(q)); if (!hit.length) return null; const s = el(`<section><h3 class="cl-s">${g}</h3><div class="cl-wl"></div></section>`); $('.cl-wl', s).append(...hit.map(([n, what, ex, les]) => { const r = el(`<div class="cl-wd"><b class="mono">${esc(n)}</b><p>${esc(what)}</p><pre class="mono mc-j sel">${paintCode(ex).join('\n')}</pre><div class="cl-wa"></div></div>`); $('.cl-wa', r).append(button('Try it', () => f.show('play', { code: ex + '\n' }), { quiet: true, ic: 'play' }), button('Lesson', () => f.show('lesson', { id: les }), { quiet: true, ic: 'cap' })); return r; })); return s; }).filter(Boolean)); if (!box.childElementCount) box.append(el(`<div class="empty"><b>Nothing for \u201c${esc(wq)}\u201d</b>Your teacher may know it.</div>`)); };
  i.value = wq; i.oninput = () => { wq = i.value.trim(); draw(); }; draw();
}
export const LESSONS = async () => { units = units.length ? units : await course(); return list().map((l) => ({ id: l.id, name: l.name, sub: l.sub, unit: l.unit })); };
