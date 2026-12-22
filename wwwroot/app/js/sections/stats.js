// Stats: what skyvaint utility can measure, in one place. Your Roblox games as Roblox reports them, what you played, the
// hours you worked and what they are worth, and the PC right now. Every figure is measured, or worked out from data you
// can check; what cannot be known shows a dash and says why. Nothing here is smoothed or made up.
import { app } from '../main.js';
import { send, ask, on } from '../host.js';
import { store, save, watch, loadWork, has } from '../store.js';
import { frame } from '../frame.js';
import { sound } from '../sound.js';
import { sky } from '../sky.js';
import { library, PLATFORM, thumb, hue, timeOf } from '../library.js';
import { start as launch } from '../launch.js';
import * as M from '../work-model.js';
import * as T from '../trophies.js';
import { $, el, esc, fmt, button, menu, still } from '../ui.js';

const VIEWS = [['overview', 'Overview'], ['roblox', 'Roblox games'], ['play', 'Play'], ['trophies', 'Trophies'], ['work', 'Work'], ['pc', 'PC']];
// Roblox numbers need the shell's robloxStats (work.games); live PC figures need its pcNow (stats.pc).
const shown = () => VIEWS.filter(([v]) => (v !== 'roblox' || has('work.games')) && (v !== 'pc' || has('stats.pc')));
const DAY = 864e5, WIN = 60e3, DASH = '—';
const midnight = (t = Date.now()) => new Date(t).setHours(0, 0, 0, 0);
const monthStart = (n = 0, t = Date.now()) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); };
const sum = (l, fn = (x) => x) => l.reduce((s, x) => s + (+fn(x) || 0), 0);
const signed = (n, say = fmt.num) => (n > 0 ? '+' : n < 0 ? '−' : '±') + say(Math.abs(n));
const dayName = (t) => new Date(t).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' });
const h1 = (s) => (s / 3600 >= 100 ? Math.round(s / 3600) + '' : (s / 3600).toFixed(1));
const own = () => (store.own.statsPage ||= { view: 'overview', log: {} });

let f = null, root = null, offs = [], timers = [], quiet = false, activity = null, rbx = null, rbxWait = null;
on('work', (m) => { if (m.activity) activity = m.activity; });
on('activity', (m) => { activity = m.days || activity; });
on('stats', () => { if (store.cfg) snap(); });

const part = {
  ownSky: true,
  get frame() { return f; },
  open(place, { view, ...args } = {}) {
    root = place; f = frame(root, { title: 'Stats', views: shown(), home: () => app.home(), onView: paint });
    sky.place('work'); // the dot cloth, calm and dim behind figures
    root.addEventListener('pointermove', glow, { passive: true }); root.addEventListener('focusin', glowFocus);
    document.addEventListener('visibilitychange', vis);
    offs = [watch('running', soon), watch('stats', soon), watch('work', soon)];
    f.show(view || own().view || 'overview', args);
  },
  close() {
    clean(); offs.forEach((o) => o()); offs = [];
    root?.removeEventListener('pointermove', glow); root?.removeEventListener('focusin', glowFocus); document.removeEventListener('visibilitychange', vis);
    root?.classList.remove('st-hold'); f = null; root = null;
  },
  goto(view, args) { f?.show(view || f.view, args); },
  wake() { if (f) repaint(); },
  action(a) {
    if (!f) return false;
    if (a === 'alt' && f.view === 'roblox') { refresh(); return true; }
    return false;
  },
  hints: () => [['move', 'Choose'], ...(f?.view === 'pc' ? [] : [['ok', f?.view === 'play' ? 'Play' : 'Open']]), ...(f?.view === 'roblox' ? [['alt', 'Ask Roblox again']] : []), ['back', 'Menu']],
  side: () => [['prev', ''], ['next', 'Views']],
};
export default part;

// ---- painting a view. A quiet repaint (new numbers arrived) keeps the scroll, the focus and skips the entrances.
function clean() { stopPc(); stopRuns(); timers.forEach(clearInterval); timers = []; }
function paint(view, body) {
  clean(); own().view = view; root.dataset.view = view;
  const s = el(`<div class="scroll st ${quiet ? 'st-still' : ''}"></div>`); body.append(s);
  if (!store.work) { s.append(el('<p class="empty">Reading your work file…</p>')); loadWork().then(() => { if (f?.view === view && s.isConnected) f.show(view); }); return; }
  snap(); if (!activity) wantActivity();
  ({ overview, roblox, play, trophies, work, pc })[view](s);
}
// What you earned, and how far the rest is (trophies.js).
function trophies(s) {
  T.check(!store.own.trophiesWork); const t = T.state(), left = t.list.filter((x) => !x.got).sort((a, b) => b.part - a.part), say = (x) => (x.unit === 'less' ? (x.value ? `${Math.round(x.value)} ms so far` : 'Not tried yet') : `${x.unit === 'h' ? Math.floor(x.value * 10) / 10 : Math.floor(x.value)} of ${x.goal.toLocaleString('en')}${x.unit === 'h' ? ' hours' : ''}`);
  s.append(el(`<header class="tro-h">${T.medal('saturn', 'star', t.all)}<div><h2><b class="num">${t.got}</b> of ${t.list.length}</h2><p>${t.all ? 'Every trophy there is. The ring is yours.' : left[0] ? `Next up: <b>${esc(left[0].name)}</b>. ${esc(left[0].what)}, ${esc(say(left[0]))}.` : ''}</p><div class="tro-bar"><i style="--v:${t.got / t.list.length}"></i></div></div><div class="tro-k">${['comet', 'moon', 'sun'].map((r) => `<span style="--m:${T.RANK[r][1]}"><b class="num">${t.list.filter((x) => x.rank === r && x.got).length}</b>${T.RANK[r][0]}</span>`).join('')}</div></header>`));
  for (const g of [...new Set(t.list.map((x) => x.group))]) { s.append(el(`<h3 class="sec"><span>${g}</span></h3>`)); const l = el('<div class="tro-l"></div>'); t.list.filter((x) => x.group === g).forEach((x, i) => l.append(el(`<div class="tro ${x.got ? 'got' : ''}" style="--i:${i};--m:${T.RANK[x.rank][1]}">${T.medal(x.rank, x.ic, x.got)}<span class="grow"><b>${esc(x.name)}</b><small>${esc(x.what)}</small>${x.got ? `<small class="when">${x.when ? new Date(x.when).toLocaleDateString('en', { dateStyle: 'medium' }) : 'Earned'}</small>` : `<span class="tro-bar"><i style="--v:${x.part}"></i></span><small class="when num">${esc(say(x))}</small>`}</span></div>`))); s.append(l); }
}
function repaint() {
  if (!f || !root) return; const s = $('.st', root), top = s ? s.scrollTop : 0, k = document.activeElement?.closest?.('[data-k]')?.dataset.k;
  quiet = true; try { f.show(f.view); } finally { quiet = false; }
  const n = $('.st', root); if (n) n.scrollTop = top; if (k) $(`[data-k="${CSS.escape(k)}"]`, root)?.focus({ preventScroll: true });
}
let soonT = 0;
function soon() { clearTimeout(soonT); soonT = setTimeout(() => { if (f && f.view !== 'pc') repaint(); }, 400); }
function vis() { root?.classList.toggle('st-hold', document.hidden); if (!document.hidden && f && (f.view === 'pc' || f.view === 'overview')) repaint(); else if (document.hidden) stopPc(); }

// The hours Windows saw you in your work programs (automatic tracking). The page only gets them with the Work file.
function wantActivity() { activity = activity || {}; ask('workLoad', {}, { reply: 'work', wait: 8000 }).then((m) => { activity = m.activity || {}; if (f && (f.view === 'work' || f.view === 'overview')) repaint(); }).catch(() => {}); }
const tracked = (iso) => { const d = (activity || {})[iso], o = d && (d.apps || d); return o ? sum(Object.values(o), (v) => (typeof v === 'number' ? v : 0)) : 0; };

// ================================================================== small machines: numbers, words, glow, charts
// One frame loop for everything that moves here. It stops by itself when nothing moves, and the browser stops it
// while the window is hidden.
const runs = new Set(); let raf = 0;
function frameLoop(now) { raf = 0; for (const r of [...runs]) if (r(now) === false) runs.delete(r); if (runs.size) raf = requestAnimationFrame(frameLoop); }
function run(fn) { runs.add(fn); if (!raf) raf = requestAnimationFrame(frameLoop); }
function stopRuns() { runs.clear(); cancelAnimationFrame(raf); raf = 0; }
const calm = () => quiet || still();

// A figure that counts up to its value. The last frame always shows the exact value.
function count(node, v, say, delay = 0) {
  if (calm()) { node.textContent = say(v); return; }
  const t0 = performance.now() + delay, d = 1300; node.textContent = say(0);
  run((now) => { if (!node.isConnected) return false; const k = Math.min(1, Math.max(0, (now - t0) / d)); node.textContent = k >= 1 ? say(v) : say(v * (1 - 2 ** (-10 * k))); return k < 1; });
}
// Words that decode into place, left to right.
const GLYPHS = '01<>/\\[]{}#*+=-_:;';
function decode(node, text, delay = 0) {
  node.setAttribute('aria-label', text);
  if (calm()) { node.textContent = text; return; }
  const t0 = performance.now() + delay; node.textContent = '';
  run((now) => {
    if (!node.isConnected) return false; const k = now - t0; if (k < 0) return true; const done = Math.floor(k / 24);
    if (done >= text.length) { node.textContent = text; return false; }
    let s = text.slice(0, done); for (let i = done; i < Math.min(text.length, done + 5); i++) s += text[i] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0]; node.textContent = s; return true;
  });
}
// The light under the pointer (and under the keyboard focus): moved with transform only.
const fx = (dots) => `<span class="st-fx" aria-hidden="true"><i class="st-gl"></i>${dots ? '<span class="st-ht"><i></i></span>' : ''}</span>`;
function glow(e) { const n = e.target.closest?.('.st-glow'); if (!n || (document.body.dataset.hover || 'full') !== 'full') return; const r = n.getBoundingClientRect(); n.style.setProperty('--gx', `${e.clientX - r.left}px`); n.style.setProperty('--gy', `${e.clientY - r.top}px`); }
function glowFocus(e) { const n = e.target.closest?.('.st-glow'); if (!n) return; n.style.setProperty('--gx', `${n.offsetWidth * 0.3}px`); n.style.setProperty('--gy', `${n.offsetHeight / 2}px`); }

// A tip above a chart: the value and what it is.
function tip(host, x, html) { let t = $(':scope > .st-tip', host); if (!t) { t = el('<span class="st-tip" role="status"></span>'); host.append(t); } t.innerHTML = html; t.classList.add('on'); const w = t.offsetWidth; t.style.left = Math.max(0, Math.min(host.clientWidth - w, x - w / 2)) + 'px'; }
const untip = (host) => $(':scope > .st-tip', host)?.classList.remove('on');

// A line that draws itself in, left to right (a moving window over a still drawing, so only transforms move).
// pts: [{ at, value, tip }] oldest first.
let gid = 0;
function spark(pts, { say = fmt.num, name = '', h = 3.2, delay = 0, tone = '' } = {}) {
  if (pts.length < 2) return el(`<span class="st-none">${pts.length ? 'One reading so far. The line starts with the next one.' : 'No readings yet.'}</span>`);
  const t0 = pts[0].at, t1 = pts.at(-1).at, v = pts.map((p) => p.value), lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * 0.14 || 1;
  const X = (p) => (t1 === t0 ? 100 : ((p.at - t0) / (t1 - t0)) * 100), Y = (p) => 100 - ((p.value - lo + pad) / (hi - lo + pad * 2)) * 100;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p).toFixed(2)} ${Y(p).toFixed(2)}`).join(''), last = pts.at(-1), id = 'stg' + ++gid;
  const box = el(`<span class="st-sp ${tone}" style="height:${h}rem;--d:${delay}ms" role="img" aria-label="${esc(name)}: from ${esc(say(pts[0].value))} to ${esc(say(last.value))}"><span class="st-rv"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".32"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path class="w" fill="url(#${id})" d="${d}L100 100L0 100Z"/><path class="l" d="${d}" vector-effect="non-scaling-stroke"/></svg></span><i class="st-end" style="left:${X(last)}%;top:${Y(last)}%"></i><i class="st-cx" hidden></i></span>`);
  const cx = $('.st-cx', box);
  box.onpointermove = (e) => { const r = box.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 100; let b = 0; pts.forEach((p, i) => { if (Math.abs(X(p) - x) < Math.abs(X(pts[b]) - x)) b = i; }); const p = pts[b]; cx.hidden = false; cx.style.left = X(p) + '%'; tip(box, (X(p) / 100) * r.width, `<b>${esc(say(p.value))}</b> ${esc(p.tip || dayName(p.at))}`); };
  box.onpointerleave = () => { cx.hidden = true; untip(box); };
  return box;
}
// Columns that grow from the floor. data: [{ label, value, value2, tip, on }]; value2 is a thinner second column.
function cols(data, { say = (v) => v.toFixed(1) + ' h', say2 = say, h = 8, name = '', two = '' } = {}) {
  const top = Math.max(0.001, ...data.map((d) => Math.max(d.value || 0, d.value2 || 0))) * 1.1, box = el(`<div class="st-cols" style="--h:${h}rem" role="group" aria-label="${esc(name)}"></div>`);
  data.forEach((d, i) => {
    const c = el(`<span class="st-c ${d.on ? 'on' : ''}" tabindex="0" style="--i:${i}" aria-label="${esc(d.tip || d.label)}: ${esc(say(d.value))}${two ? `, ${esc(two)} ${esc(say2(d.value2 || 0))}` : ''}"><span class="st-tr"><i style="--v:${(d.value || 0) / top}"></i>${two ? `<i class="b" style="--v:${(d.value2 || 0) / top}"></i>` : ''}${d.on && d.value ? `<em style="--v:${d.value / top}">${esc(say(d.value))}</em>` : ''}</span><small>${esc(d.label)}</small></span>`);
    const show = () => tip(box, c.offsetLeft + c.offsetWidth / 2, `<b>${esc(say(d.value))}</b> ${esc(d.tip || d.label)}${two ? `<br><span class="b">${esc(say2(d.value2 || 0))}</span> ${esc(two)}` : ''}`);
    c.onpointerenter = show; c.onfocus = show; c.onpointerleave = c.onblur = () => untip(box); box.append(c);
  });
  return box;
}
// A thin meter from the left.
const meter = (v, tone = '', i = 0) => `<span class="st-m ${tone}" style="--i:${i}"><i style="--v:${Math.max(0, Math.min(1, +v || 0))}"></i></span>`;

// One big figure: a label that decodes, a number that counts up, a unit, and one true line under it. A value of null
// shows a dash, and the line says why.
function fig({ label, value, say = fmt.num, unit = '', sub = '', why = '', go, cls = '', delay = 0, key, dots = true }) {
  const tag = go ? 'button' : 'div', n = el(`<${tag} class="st-f st-glow ${cls}" ${go ? '' : 'tabindex="0"'} ${key ? `data-k="${esc(key)}"` : ''} style="--i:${delay / 90}">${fx(dots)}<small class="st-k"></small><span class="st-v"><b class="st-big num"></b><em class="st-u">${esc(unit)}</em></span><span class="st-s"></span></${tag}>`);
  const big = $('.st-big', n), line = $('.st-s', n); decode($('.st-k', n), label, delay);
  if (value === undefined) { big.textContent = '…'; n.classList.add('wait'); line.innerHTML = sub; }
  else if (value === null || !Number.isFinite(+value)) { big.textContent = DASH; n.classList.add('none'); line.innerHTML = esc(why); $('.st-u', n).textContent = ''; }
  else { count(big, +value, say, delay); line.innerHTML = sub; }
  n.setAttribute('aria-label', `${label}: ${value == null ? why || 'not known' : say(+value) + ' ' + unit}`);
  if (go) n.onclick = () => { sound.play('toggle'); typeof go === 'function' ? go() : f.show(go); };
  return n;
}
const head = (text, extra = '') => { const n = el(`<h3 class="st-h"><span></span>${extra}</h3>`); decode($('span', n), text); return n; };
const logo = (x, size = 96) => { const u = x.icon || x.cover; return u ? `<span class="st-lg"><img src="${esc(thumb(u, size))}" alt="" loading="lazy" decoding="async" draggable="false"></span>` : `<span class="st-lg none" style="--hue:${hue(x.name)}">${esc((x.name || '?').trim()[0] || '?')}</span>`; };

// ================================================================== the data behind each view
// ---- play. skyvaint utility keeps a total and the last start per game, not each session. For "this week", it keeps
// the totals it saw on the first look of each day (in the settings, 120 days at most), so the week is measured from
// the first look this week and says so. If the shell ever keeps seconds per day (stats[id].days), those are used.
const played = () => library.all().filter((x) => (x.kind === 'game' || x.kind === 'place') && !x.hidden);
function snap() {
  const o = own(), log = (o.log ||= {}), d = fmt.iso(); if (log[d]) return; const s = {};
  for (const x of played()) if (x.seconds) s[x.key] = Math.round(x.seconds);
  log[d] = { at: Date.now(), s }; const old = fmt.iso(Date.now() - 120 * DAY); for (const k of Object.keys(log)) if (k < old) delete log[k]; save();
}
function weekPlay() {
  const from = M.weekStart(), iso = fmt.iso(from), l = played();
  if (l.some((x) => store.stats[x.key]?.days)) { const by = new Map(l.map((x) => [x.key, sum(Object.entries(store.stats[x.key]?.days || {}).filter(([k]) => k >= iso), (e) => e[1])])); return { total: sum([...by.values()]), by, since: from, exact: true }; }
  const log = own().log || {}, day = Object.keys(log).filter((k) => k >= iso).sort()[0]; if (!day) return null;
  const s = log[day], by = new Map(l.map((x) => [x.key, Math.max(0, x.seconds - (s.s[x.key] || 0))]));
  return { total: sum([...by.values()]), by, since: s.at, exact: false };
}
const sinceText = (w) => (w.exact ? 'since the week began' : `since ${fmt.iso(w.since) === fmt.iso() ? 'today' : new Date(w.since).toLocaleDateString('en', { weekday: 'long' })} ${fmt.time(w.since)}, when skyvaint utility first looked this week`);

// ---- work: plain arithmetic from the Work file, the same that Work shows.
const hoursIn = (a, b) => M.seconds(M.entries(a, b), a, b) / 3600;
const worthIn = (a, b) => sum(M.entries(a, b), (e) => M.worth(e, a, b));
function streak() {
  const worked = (t) => M.dayHours(t) > 0 || tracked(fmt.iso(t)) >= 300; let t = midnight(), n = 0; const today = worked(t); if (!today) t = M.shiftDay(t, -1);
  while (n < 3660 && worked(t)) { n++; t = M.shiftDay(t, -1); } return { n, today };
}
const worthLine = (hours, worth) => (worth > 0 ? `About <b>${esc(M.cash(worth))}</b> at your rates, an estimate` : hours > 0 ? 'No hourly rate applies to these hours' : 'Nothing logged yet');

// ---- Roblox: public numbers, read again after five minutes or when you ask. History is one point a day.
const myGames = () => (M.W().games || []).filter((g) => +g.universeId);
function loadRbx(force) {
  const ids = myGames().map((g) => +g.universeId), same = rbx && rbx.ids === ids.join();
  if (!ids.length) return Promise.resolve((rbx = { ids: '', items: [], history: {}, at: Date.now(), error: '' }));
  if (!force && same && Date.now() - rbx.at < 5 * 6e4) return Promise.resolve(rbx);
  return (rbxWait ||= ask('robloxStats', { universeIds: ids }, { wait: 20000 }).then((m) => (rbx = { ids: ids.join(), items: m.items || [], history: m.history || {}, at: Date.now(), error: m.error || '' }))
    .catch(() => (rbx = { ids: ids.join(), items: [], history: {}, at: Date.now(), error: 'Roblox did not answer within 20 seconds.' })).finally(() => { rbxWait = null; }));
}
// Numbers older than five minutes are shown at once and read again behind them.
function fresh() { if (rbx && !rbxWait && myGames().length && Date.now() - rbx.at > 5 * 6e4) loadRbx(true).then(() => { if (f?.view === 'roblox' || f?.view === 'overview') repaint(); }); }
function refresh() { if (rbxWait) return; sound.play('confirm'); rbx = null; if (f?.view === 'roblox' || f?.view === 'overview') repaint(); }
const hist = (g) => rbx?.history?.[g.universeId] || rbx?.history?.[String(g.universeId)] || [];
const itemOf = (g) => rbx?.items?.find((x) => +x.universeId === +g.universeId);
const at = (d) => Date.parse(d + 'T12:00');
// The daily point of yesterday, and the one nearest a week ago (6 to 10 days back), or nothing.
const yesterday = (h) => h.find((p) => p.d === fmt.iso(Date.now() - DAY));
const weekAgo = (h) => { const a = fmt.iso(Date.now() - 10 * DAY), b = fmt.iso(Date.now() - 6 * DAY); return h.filter((p) => p.d >= a && p.d <= b).sort((x, y) => Math.abs(at(x.d) - (Date.now() - 7 * DAY)) - Math.abs(at(y.d) - (Date.now() - 7 * DAY)))[0]; };
function delta(now, then, key, when) { if (!now || !then || now[key] == null || then[key] == null) return `<span class="st-dl none" title="No reading from ${esc(when)} yet">${DASH} ${esc(when)}</span>`; const d = now[key] - then[key]; return `<span class="st-dl ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${signed(d)} ${esc(when)}</span>`; }

// ---- the PC: the shell's one sampler (Sampler.cs), read once a second while the PC view is in front, every two
// seconds on the overview. Nothing is read while the window is hidden or another view is open.
let pcT = 0, memT = 0, pcBusy = false, samples = [], pcErr = '', mem = null;
let memHook = null;
on('memory', (m) => { mem = { ...m, parts: m.parts || mem?.parts || null, at: Date.now() }; if (memHook && f && !document.hidden) memHook(); });
function startPc(paintPc, every = 1000) {
  stopPc(); memHook = paintPc; if (samples.length && Date.now() - samples.at(-1).at > 3000) samples = []; // a gap is not joined up
  const tick = async () => {
    if (document.hidden || !f || pcBusy) return; pcBusy = true;
    try { const m = await ask('pcNow', {}, { reply: 'pc', wait: 3000 }); pcErr = ''; samples.push({ ...m, at: Date.now() }); while (samples.length && samples[0].at < Date.now() - WIN - 2000) samples.shift(); }
    catch { pcErr = 'skyvaint utility did not send a reading. This version may not measure the PC for this page yet.'; }
    finally { pcBusy = false; } if (f && !document.hidden) paintPc();
  };
  const memTick = () => { if (!document.hidden) send('memoryNow', { detail: true }); };
  if (has('stats.pc')) { tick(); pcT = setInterval(tick, every); } memTick(); memT = setInterval(memTick, 5000);
}
function stopPc() { clearInterval(pcT); clearInterval(memT); pcT = memT = 0; memHook = null; }
const ramPct = (s) => (s && s.ramTotal ? (s.ramUsed / s.ramTotal) * 100 : null);
function bits(b) { if (b == null) return [DASH, '']; const u = ['bps', 'Kbps', 'Mbps', 'Gbps']; let i = 0; while (b >= 1000 && i < 3) { b /= 1000; i++; } return [b < 10 && i ? b.toFixed(1) : String(Math.round(b)), u[i]]; }
// A chart that rolls left as readings arrive: the last minute, drawn by time, gaps left open.
function roll({ max = 100, tone = '' } = {}) {
  const box = el(`<span class="st-roll ${tone}" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="w"/><path class="l" vector-effect="non-scaling-stroke"/></svg></span>`), svg = $('svg', box);
  let lastAt = 0;
  box.draw = (key, pick = (s) => s[key]) => {
    if (!samples.length) return; const end = samples.at(-1).at, top = typeof max === 'function' ? max() : max, Y = (v) => 100 - Math.max(0, Math.min(1, v / (top || 1))) * 96;
    let d = '', w = '', seg = [];
    const close = () => { if (seg.length > 1) { const s = seg.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(''); d += s; w += `${s}L${seg.at(-1)[0].toFixed(2)} 100L${seg[0][0].toFixed(2)} 100Z`; } seg = []; };
    for (const s of samples) { const v = pick(s), x = 100 - ((end - s.at) / WIN) * 100; if (v == null) close(); else seg.push([x, Y(v)]); } close();
    $('.l', svg).setAttribute('d', d); $('.w', svg).setAttribute('d', w);
    if (lastAt && end > lastAt && !calm()) svg.animate([{ transform: `translateX(${((end - lastAt) / WIN) * 100}%)` }, { transform: 'none' }], { duration: Math.min(1000, end - lastAt), easing: 'linear' }); lastAt = end;
  };
  return box;
}

// ================================================================== Overview
function overview(s) {
  const w = M.W(), now = Date.now(), ws = M.weekStart(), wk = weekPlay(), hrs = hoursIn(ws, now), worth = worthIn(ws, now);
  const hero = el('<section class="st-hero"></section>'); s.append(hero);
  // Roblox: everyone in your games right now
  const rb = () => {
    if (!has('work.games')) return fig({ label: 'Playing your games now', value: null, why: 'Roblox numbers are not read by this version of skyvaint utility.', key: 'o-rb' });
    if (!myGames().length) return fig({ label: 'Playing your games now', value: null, why: 'Add your Roblox games in Work, Games to see them here.', go: () => app.go('work', 'games'), key: 'o-rb' });
    if (!rbx || rbxWait) return fig({ label: 'Playing your games now', value: undefined, sub: 'Asking Roblox…', key: 'o-rb' });
    const g = myGames(), its = g.map(itemOf).filter(Boolean); if (!its.length) return fig({ label: 'Playing your games now', value: null, why: rbx.error || 'Roblox sent nothing for your games.', go: 'roblox', key: 'o-rb' });
    const ys = g.map((x) => [itemOf(x), yesterday(hist(x))]).filter(([a, b]) => a && b), dv = sum(ys, ([a, b]) => a.visits - b.visits);
    const n = fig({ label: 'Playing your games now', value: sum(its, (x) => x.playing), unit: 'players', go: 'roblox', key: 'o-rb', sub: `<b>${esc(fmt.num(sum(its, (x) => x.visits)))}</b> visits in all${ys.length ? `, ${esc(signed(dv))} since yesterday${ys.length < its.length ? ` (${ys.length} of ${its.length} games)` : ''}` : ''}` });
    // players per day, added up over the games, on days every game has a point
    const days = new Map(); for (const x of g) for (const p of hist(x)) days.set(p.d, [...(days.get(p.d) || []), p.playing]);
    const pts = [...days].filter(([, l]) => l.length === g.filter((x) => hist(x).length).length).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-30).map(([d, l]) => ({ at: at(d), value: sum(l), tip: `players at the daily check, ${dayName(at(d))}` }));
    n.append(spark(pts, { name: 'Players at the daily check', delay: 300 })); return n;
  };
  const rbEl = rb(); hero.append(rbEl); fresh();
  if (has('work.games') && myGames().length && (!rbx || rbxWait)) loadRbx().then(() => { if (f?.view === 'overview' && rbEl.isConnected) { const n = rb(); rbEl.replaceWith(n); } });
  // Work this week
  const wf = fig({ label: 'Worked this week', value: hrs, say: (v) => v.toFixed(1), unit: 'h', go: 'work', key: 'o-wk', delay: 90, sub: worthLine(hrs, worth) });
  wf.append(cols(Array.from({ length: 7 }, (_, i) => { const t = M.shiftDay(ws, i); return { label: new Date(t).toLocaleDateString('en', { weekday: 'narrow' }), value: t > now ? 0 : M.dayHours(t), tip: dayName(t), on: fmt.iso(t) === fmt.iso() }; }), { h: 3.4, name: 'Hours worked each day this week' }));
  hero.append(wf);
  // Play this week
  const pf = fig({ label: 'Played this week', value: wk ? wk.total / 3600 : null, say: (v) => v.toFixed(1), unit: 'h', go: 'play', key: 'o-pl', delay: 180, why: 'skyvaint utility has not looked at your playtime this week yet.', sub: wk ? esc(sinceText(wk)) : '' });
  const top = played().filter((x) => x.seconds).sort((a, b) => (wk?.by.get(b.key) || 0) - (wk?.by.get(a.key) || 0) || b.seconds - a.seconds).slice(0, 4);
  if (top.length) pf.append(el(`<span class="st-logos">${top.map((x) => logo(x, 64)).join('')}</span>`));
  hero.append(pf);
  // The PC now
  const pcf = fig({ label: 'This PC now', value: has('stats.pc') ? undefined : null, unit: '% processor', go: has('stats.pc') ? 'pc' : undefined, key: 'o-pc', delay: 270, why: 'Live PC figures are not sent to this page by this version of skyvaint utility.', sub: has('stats.pc') ? 'Reading…' : '' });
  const trio = el(`<span class="st-trio"><span><small>Graphics</small><b class="num" data-x="gpu">${DASH}</b></span><span><small>Memory</small><b class="num" data-x="ram">${DASH}</b></span><span><small>skyvaint utility</small><b class="num" data-x="mb">${DASH}</b></span></span>`); pcf.append(trio); hero.append(pcf);
  const paintPc = () => {
    const x = samples.at(-1), big = $('.st-big', pcf), line = $('.st-s', pcf);
    if (has('stats.pc')) { pcf.classList.toggle('none', !!pcErr && !x); pcf.classList.remove('wait'); big.textContent = x?.cpu != null ? Math.round(x.cpu) : DASH; line.textContent = pcErr && !x ? pcErr : x?.gpuName ? `Busiest card: ${x.gpuName}` : x ? '' : 'Reading…'; }
    $('[data-x=gpu]', trio).textContent = x?.gpu != null ? Math.round(x.gpu) + '%' : DASH; $('[data-x=ram]', trio).textContent = ramPct(x) != null ? Math.round(ramPct(x)) + '%' : DASH;
    $('[data-x=mb]', trio).textContent = mem?.mb != null ? `${mem.mb} MB` : DASH; $('[data-x=mb]', trio).title = mem?.mb != null ? `Everything skyvaint utility runs, added up. Your limit is ${mem.limit || store.own.mem?.limit || 500} MB.` : mem?.why || 'Waiting for the figure';
  };
  paintPc(); startPc(paintPc, 2000);

  // Below: what is going on, the last two weeks of work, and what you play most
  const band = el('<section class="st-band"></section>'); s.append(band);
  const live = el('<div class="st-col"></div>'); live.append(head('Right now')); band.append(live);
  const running = played().filter((x) => x.on), t = w.timer, st = streak();
  for (const x of running) { const r = el(`<button class="st-r st-glow" data-k="run-${esc(x.key)}">${fx()}${logo(x)}<span class="grow"><b class="cut">${esc(x.name)}</b><small>Running now, ${timeOf(x)} in all</small></span><i class="st-live"></i></button>`); r.onclick = () => app.go('games'); live.append(r); }
  if (t) { const r = el(`<button class="st-r st-glow" data-k="timer">${fx()}<span class="st-lg tm">◷</span><span class="grow"><b class="cut">${esc(M.timerName(t))}</b><small>The timer is running${M.context(t) ? ', ' + esc(M.context(t)) : ''}</small></span><b class="num st-clock">${fmt.clock((Date.now() - t.start) / 1000)}</b></button>`); r.onclick = () => app.go('work'); live.append(r); const c = $('.st-clock', r); timers.push(setInterval(() => { if (!document.hidden && c.isConnected) c.textContent = fmt.clock((Date.now() - t.start) / 1000); }, 1000)); }
  if (!running.length && !t) live.append(el('<p class="st-none">No game is running and the work timer is off.</p>'));
  live.append(el(`<div class="st-pair"><span><small>Work streak</small><b class="num">${st.n}</b> ${st.n === 1 ? 'day' : 'days'}</span><span><small>Today</small><b class="num">${esc(fmt.hours(hoursIn(midnight(), now) * 3600))}</b> worked</span></div>`), el(`<p class="st-note">${st.n ? (st.today ? 'Today counts already.' : 'Nothing logged today yet. Yesterday kept the streak.') : 'A streak is the days in a row with logged hours or five minutes in your work programs.'}</p>`));

  const wc = el('<div class="st-col wide"></div>'); wc.append(head('The last 14 days at work'));
  wc.append(cols(Array.from({ length: 14 }, (_, i) => { const d = M.shiftDay(midnight(), i - 13), iso = fmt.iso(d); return { label: String(new Date(d).getDate()), value: M.dayHours(d), value2: tracked(iso) / 3600, tip: dayName(d), on: i === 13 }; }), { h: 8, name: 'Hours each day, the last 14 days', two: 'in your work programs' }), el('<p class="st-key"><i></i>Logged hours <i class="b"></i>Time Windows saw in your work programs</p>'));
  band.append(wc);

  const mp = el('<div class="st-col"></div>'); mp.append(head('Most played')); band.append(mp);
  const most = played().filter((x) => x.seconds).sort((a, b) => b.seconds - a.seconds).slice(0, 5), mx = most[0]?.seconds || 1;
  if (!most.length) mp.append(el('<p class="st-none">No playtime yet. It is counted while a game started from skyvaint utility runs.</p>'));
  most.forEach((x, i) => { const r = el(`<button class="st-r st-glow" data-k="mp-${esc(x.key)}">${fx()}${logo(x)}<span class="grow"><b class="cut">${esc(x.name)}</b>${meter(x.seconds / mx, '', i)}</span><b class="num">${x.on ? timeOf(x) : `${h1(x.seconds)}<em> h</em>`}</b></button>`); r.onclick = () => launch(x, { go: app.go }); mp.append(r); });
}

// ================================================================== Roblox games
function roblox(s) {
  f.right.append(button('Ask Roblox now', () => refresh(), { quiet: true, ic: 'reload' }));
  const g = myGames(), all = M.W().games || [];
  if (!all.length) { const e = el('<p class="empty"><b>Which games are yours?</b>Add your Roblox games in Work, Games. skyvaint utility then reads who is playing, visits, favourites and likes from Roblox\'s public numbers, once a day for the history.</p>'); e.append(el('<br>'), button('Add a game in Work', () => app.go('work', 'games'), { main: true, ic: 'plus' })); s.append(e); return; }
  if (!rbx || rbxWait) { s.append(el('<p class="empty">Asking Roblox…</p>')); loadRbx().then(() => { if (f?.view === 'roblox' && s.isConnected) repaint(); }); return; }
  fresh(); const its = g.map(itemOf).filter(Boolean);
  const hero = el('<section class="st-hero three"></section>'); s.append(hero);
  if (!its.length) hero.append(fig({ label: 'Playing now', value: null, why: rbx.error || 'Roblox sent nothing for your games.' }));
  else {
    const fav = sum(its, (x) => x.favorites), votes = its.filter((x) => x.up != null && x.down != null), up = sum(votes, (x) => x.up), all2 = up + sum(votes, (x) => x.down);
    hero.append(fig({ label: 'Playing now', value: sum(its, (x) => x.playing), unit: 'players', sub: `In ${fmt.plural(its.length, 'game')}, asked ${esc(fmt.ago(rbx.at))}` }),
      fig({ label: 'Visits in all', value: sum(its, (x) => x.visits), delay: 90, sub: `${esc(fmt.num(fav))} favourites` }),
      fig({ label: 'Liked', value: all2 ? (up / all2) * 100 : null, say: (v) => Math.round(v) + '', unit: '%', delay: 180, why: 'Roblox did not send the votes.', sub: all2 ? `${esc(fmt.num(up))} of ${esc(fmt.num(all2))} votes` : '' }));
  }
  if (rbx.error) s.append(el(`<p class="st-note bad">${esc(rbx.error)}</p>`));
  const list = el('<section class="st-games"></section>'); s.append(list);
  all.forEach((x, i) => {
    const it = itemOf(x), h = hist(x), y = yesterday(h), wa = weekAgo(h), votes = it && it.up != null && it.down != null ? it.up + it.down : 0, waWhen = wa ? `since ${new Date(at(wa.d)).toLocaleDateString('en', { day: 'numeric', month: 'short' })}` : 'since a week ago';
    const r = el(`<div class="st-g st-glow" role="button" tabindex="0" data-k="g-${esc(x.id)}" style="--i:${i}" aria-label="${esc(it?.name || x.name)}">${fx(true)}
      <span class="st-ic">${it?.icon ? `<img src="${esc(it.icon)}" alt="" loading="lazy" draggable="false">` : `<span style="--hue:${hue(x.name)}">${esc((x.name || '?')[0])}</span>`}</span>
      <span class="st-gn"><b class="cut">${esc(it?.name || x.name)}</b><small>${it ? `Updated ${esc(fmt.ago(Date.parse(it.updated)))}` : !+x.universeId ? 'No universe id: open it in Work, Games once' : esc(rbx.error || 'Roblox sent nothing for this game')}</small>
        ${it ? (votes ? `<span class="st-like">${meter(it.up / votes, 'good', i)}<small>${Math.round((it.up / votes) * 100)}% liked, ${esc(fmt.num(votes))} votes</small></span>` : `<small class="faint">${DASH} Roblox did not send the votes</small>`) : ''}</span>
      <span class="st-gc" data-x="pl"><small>Playing now</small><b class="num">${it ? esc(fmt.num(it.playing)) : DASH}</b><span class="st-ds">${delta(it, y, 'playing', "since yesterday's check")}${delta(it, wa, 'playing', waWhen)}</span></span>
      <span class="st-gc" data-x="vi"><small>Visits</small><b class="num">${it ? esc(fmt.num(it.visits)) : DASH}</b><span class="st-ds">${delta(it, y, 'visits', 'since yesterday')}${delta(it, wa, 'visits', waWhen)}</span></span>
      <span class="st-gc"><small>Favourites</small><b class="num">${it ? esc(fmt.num(it.favorites)) : DASH}</b><span class="st-ds"><span class="st-dl faint">${h.length ? `${fmt.plural(h.length, 'daily point')} kept` : 'No history yet'}</span></span></span></div>`);
    if (it) { count($('[data-x=pl] b', r), it.playing, fmt.num, 120 + i * 80); count($('[data-x=vi] b', r), it.visits, fmt.num, 160 + i * 80); }
    const pts = (k) => h.slice(-60).map((p) => ({ at: at(p.d), value: p[k], tip: `${k === 'playing' ? 'players at the daily check' : 'visits'}, ${dayName(at(p.d))}` }));
    $('[data-x=pl]', r).append(spark(pts('playing'), { name: 'Players at the daily check', delay: 200 + i * 80 })); $('[data-x=vi]', r).append(spark(pts('visits'), { name: 'Visits', tone: 'violet', delay: 260 + i * 80 }));
    r.onclick = () => { sound.play('pick'); const links = M.gameLinks(x); const b = r.getBoundingClientRect(); menu({ x: b.left + 120, y: b.bottom - 8 }, [{ head: it?.name || x.name }, ...links.map(([label, url]) => ({ icon: label === 'Game page' ? 'globe' : 'roblox', label: `Open the ${label.toLowerCase()}`, run: () => openUrl(url) })), ...(x.placeId ? [{ icon: 'code', label: 'Open in Roblox Studio', run: () => send('openStudio', { placeId: x.placeId, universeId: x.universeId }) }] : []), { icon: 'board', label: 'Show it in Work', run: () => app.go('work', 'games') }]); };
    list.append(r);
  });
  s.append(el(`<p class="st-note">From Roblox's public numbers. skyvaint utility keeps one point a day, the last reading of that day, so the lines start on the first day you looked.</p>`));
}
const openUrl = (url) => (has('browser') ? app.go('browser', 'web', { url }) : send('openUrl', { url }));

// ================================================================== Play
function play(s) {
  f.right.append(button('Open Games', () => app.go('games'), { quiet: true, ic: 'pad' }));
  const l = played(), withTime = l.filter((x) => x.seconds), total = sum(withTime, (x) => x.seconds), wk = weekPlay();
  const hero = el('<section class="st-hero"></section>'); s.append(hero);
  hero.append(fig({ label: 'Played in all', value: total / 3600, say: (v) => Math.round(v) + '', unit: 'h', sub: `Across ${fmt.plural(withTime.length, 'game')}` }),
    fig({ label: 'This week', value: wk ? wk.total / 3600 : null, say: (v) => v.toFixed(1), unit: 'h', delay: 90, why: 'skyvaint utility has not looked at your playtime this week yet.', sub: wk ? esc(sinceText(wk)) : '' }));
  const fav = withTime.slice().sort((a, b) => b.seconds - a.seconds)[0], last = library.recent(1)[0];
  hero.append(fig({ label: 'Most played', value: fav ? fav.seconds / 3600 : null, say: (v) => Math.round(v) + '', unit: 'h', delay: 180, why: 'No playtime yet.', sub: fav ? esc(fav.name) : '' }),
    fig({ label: 'Last played', value: last ? Math.max(0, (Date.now() - last.last) / 864e5) : null, say: (v) => (v < 1 ? (v * 24).toFixed(0) : v.toFixed(0)), unit: last && Date.now() - last.last < DAY ? 'hours ago' : 'days ago', delay: 270, why: 'Nothing started from skyvaint utility yet.', sub: last ? esc(last.name) : '' }));
  if (!withTime.length) { s.append(el('<p class="empty"><b>No playtime yet</b>skyvaint utility counts the time while a game it started is running, and keeps a total per game.</p>')); return; }

  const band = el('<section class="st-band two"></section>'); s.append(band);
  const left = el('<div class="st-col wide"></div>'); left.append(head('Most played', wk ? `<em>${wk.exact ? 'this week' : 'since the first look this week'} on the right</em>` : '')); band.append(left);
  const most = withTime.slice().sort((a, b) => b.seconds - a.seconds).slice(0, 14), mx = most[0].seconds;
  most.forEach((x, i) => { const w = wk?.by.get(x.key) || 0, r = el(`<button class="st-r st-glow big" data-k="p-${esc(x.key)}" style="--i:${i}" aria-label="${esc(x.name)}, ${esc(fmt.hours(x.seconds))} in all. Press to play.">${fx()}<span class="st-rk num">${i + 1}</span>${logo(x)}<span class="grow"><b class="cut">${esc(x.name)}</b><small>${esc(x.kind === 'place' ? 'Roblox place' : PLATFORM[x.platform] || x.platform)}, ${x.last ? 'last played ' + esc(fmt.ago(x.last)) : 'not started from here yet'}</small>${meter(x.seconds / mx, '', i)}</span><span class="st-hh"><b class="num">${x.on ? timeOf(x) : `${h1(x.seconds)}<em> h</em>`}</b><small class="${w ? 'good' : 'faint'}">${wk ? (w ? '+' + esc(fmt.hours(w)) : 'none') : DASH}</small></span></button>`); r.onclick = () => launch(x, { go: app.go }); left.append(r); });

  const right = el('<div class="st-col"></div>'); band.append(right);
  right.append(head('Where you play'));
  const by = new Map(); for (const x of withTime) { const k = x.kind === 'place' ? 'roblox' : x.platform || 'custom'; by.set(k, (by.get(k) || 0) + x.seconds); }
  const plats = [...by].sort((a, b) => b[1] - a[1]), tones = ['', 'violet', 'good', 'amber', 'ember', 'mist'];
  right.append(el(`<span class="st-split" role="img" aria-label="${esc(plats.map(([k, v]) => `${PLATFORM[k] || k} ${Math.round((v / total) * 100)}%`).join(', '))}">${plats.map(([k, v], i) => `<i class="${tones[i % tones.length]}" style="flex:${v}"></i>`).join('')}</span>`));
  for (const [k, v] of plats) { const i = plats.findIndex((p) => p[0] === k); right.append(el(`<div class="st-leg"><i class="${tones[i % tones.length]}"></i><span class="grow">${esc(PLATFORM[k] || k)}</span><b class="num">${h1(v)}<em> h</em></b><small class="num">${Math.round((v / total) * 100)}%</small></div>`)); }
  right.append(head('Last played'));
  for (const x of library.recent(8)) { const r = el(`<button class="st-r st-glow" data-k="lp-${esc(x.key)}">${fx()}${logo(x, 64)}<span class="grow"><b class="cut">${esc(x.name)}</b><small>${esc(fmt.ago(x.last))}${x.seconds ? `, ${esc(fmt.hours(x.seconds))} in all` : ''}</small></span></button>`); r.onclick = () => launch(x, { go: app.go }); right.append(r); }
  right.append(el('<p class="st-note">skyvaint utility keeps a total and the last start for each game, not each session.</p>'));
}

// ================================================================== Work
function work(s) {
  f.right.append(button('Open Work', () => app.go('work'), { quiet: true, ic: 'board' }));
  const w = M.W(), now = Date.now(), d0 = midnight(), ws = M.weekStart(), ms = monthStart(), st = streak();
  const today = hoursIn(d0, now), week = hoursIn(ws, now), month = hoursIn(ms, now);
  const hero = el('<section class="st-hero"></section>'); s.append(hero);
  hero.append(fig({ label: 'Today', value: today, say: (v) => v.toFixed(1), unit: 'h', sub: worthLine(today, worthIn(d0, now)) + (tracked(fmt.iso()) ? `<br>${esc(fmt.hours(tracked(fmt.iso())))} in your work programs` : '') }),
    fig({ label: 'This week', value: week, say: (v) => v.toFixed(1), unit: 'h', delay: 90, sub: worthLine(week, worthIn(ws, now)) }),
    fig({ label: 'This month', value: month, say: (v) => v.toFixed(1), unit: 'h', delay: 180, sub: worthLine(month, worthIn(ms, now)) }),
    fig({ label: 'Streak', value: st.n, say: (v) => Math.round(v) + '', unit: st.n === 1 ? 'day' : 'days', delay: 270, sub: st.n ? (st.today ? 'Today counts already' : 'Nothing logged today yet') : 'Days in a row with logged hours or five minutes in your work programs' }));

  const band = el('<section class="st-band two"></section>'); s.append(band);
  const left = el('<div class="st-col wide"></div>'); band.append(left);
  left.append(head('Hours each day'), cols(Array.from({ length: 21 }, (_, i) => { const d = M.shiftDay(d0, i - 20); return { label: String(new Date(d).getDate()), value: M.dayHours(d), value2: tracked(fmt.iso(d)) / 3600, tip: dayName(d), on: i === 20 }; }), { h: 9, name: 'Hours each day, the last three weeks', two: 'in your work programs' }), el('<p class="st-key"><i></i>Logged hours <i class="b"></i>Time Windows saw in your work programs</p>'));
  left.append(head('Hours each month'), cols(Array.from({ length: 6 }, (_, i) => { const a = monthStart(i - 5), b = Math.min(now, monthStart(i - 4)); return { label: new Date(a).toLocaleDateString('en', { month: 'short' }), value: hoursIn(a, b), tip: new Date(a).toLocaleDateString('en', { month: 'long', year: 'numeric' }) + ', worth about ' + M.cash(worthIn(a, b)), on: i === 5 }; }), { h: 7, name: 'Hours each month' }));

  const right = el('<div class="st-col"></div>'); band.append(right);
  right.append(head('Who you worked for this month'));
  const by = new Map(); for (const e of M.entries(ms, now)) { const k = e.client || ''; const o = by.get(k) || { s: 0, v: 0 }; o.s += M.seconds([e], ms, now); o.v += M.worth(e, ms, now); by.set(k, o); }
  const cl = [...by].sort((a, b) => b[1].s - a[1].s), top = cl[0]?.[1].s || 1;
  if (!cl.length) right.append(el('<p class="st-none">No hours logged this month yet.</p>'));
  cl.forEach(([k, o], i) => right.append(el(`<div class="st-leg tall"><span class="grow"><b class="cut">${esc(k ? M.nameOf('clients', k) || 'A client' : 'Myself')}</b>${meter(o.s / top, '', i)}</span><span class="st-hh"><b class="num">${(o.s / 3600).toFixed(1)}<em> h</em></b><small>${o.v ? esc(M.cash(o.v)) : DASH}</small></span></div>`)));

  const money = M.money(); right.append(head('Commissions'));
  right.append(el(`<div class="st-quad">${[['Paid this month', money.earned, 'good'], ['Owed to you', money.owed, 'amber'], ['In progress', money.expected, ''], ['Asked', money.asked, 'faint']].map(([k, v, c]) => `<span><small>${k}</small><b class="num ${c}">${esc(M.cash(v))}</b></span>`).join('')}</div>`));
  const open = (w.commissions || []).filter((c) => !['paid', 'cancelled'].includes(c.status)).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 6);
  for (const c of open) { const r = el(`<button class="st-r st-glow" data-k="c-${esc(c.id)}">${fx()}<span class="grow"><b class="cut">${esc(c.title)}</b><small>${esc(M.nameOf('clients', c.client) || 'No client')}, ${esc(M.statusName(c.status))}${c.due ? ', due ' + esc(fmt.due(c.due)) : ''}</small></span><span class="st-hh"><b class="num">${esc(M.cash(M.price(c)))}</b><small>${esc(M.priceText(c))}</small></span></button>`); r.onclick = () => app.go('work', 'commissions'); right.append(r); }
  right.append(el(`<p class="st-note">Every sum is an estimate until a commission is paid: hours × the rate, a fixed price, or Robux × the DevEx rate of $${esc(String(w.devex || 0.0038))} you set in Work.</p>`));
}

// ================================================================== PC
function pc(s) {
  const hero = el('<section class="st-hero"></section>'), F = {};
  const mk = (k, label, unit, tone, max) => { const n = fig({ label, value: undefined, unit, sub: 'Reading…', delay: Object.keys(F).length * 90, key: 'pc-' + k }); const r = roll({ max, tone }); n.append(r); F[k] = { n, r }; hero.append(n); };
  mk('cpu', 'Processor', '%', '', 100); mk('gpu', 'Graphics', '%', 'violet', 100); mk('ram', 'Memory', '%', 'good', 100);
  mk('net', 'Network down', '', 'amber', () => Math.max(1e6, ...samples.map((x) => Math.max(x.netInBits || 0, x.netOutBits || 0))) * 1.1);
  s.append(hero);
  const band = el('<section class="st-band two"></section>'), left = el('<div class="st-col wide"></div>'), right = el('<div class="st-col"></div>'); band.append(left, right); s.append(band);
  const cards = el('<div class="st-still"></div>'), drives = el('<div class="st-still"></div>'), own2 = el('<div class="st-still"></div>'), net = el('<div class="st-still"></div>');
  left.append(head('Graphics cards'), cards, head('Drives'), drives); right.append(head('skyvaint utility'), own2, head('Network'), net);
  const set = (k, v, line, unit) => { const { n } = F[k]; n.classList.remove('wait'); n.classList.toggle('none', v == null); $('.st-big', n).textContent = v == null ? DASH : v; if (unit !== undefined) $('.st-u', n).textContent = unit; $('.st-s', n).textContent = line; };
  const paintPc = () => {
    const x = samples.at(-1);
    if (!x) { for (const k in F) set(k, null, pcErr || 'Reading…'); }
    else {
      set('cpu', x.cpu != null ? Math.round(x.cpu) : null, x.cpu != null ? 'All cores, as Task Manager counts it' : 'Windows did not report the processor'); F.cpu.r.draw('cpu');
      set('gpu', x.gpu != null ? Math.round(x.gpu) : null, x.gpuName ? `${x.gpuName}, its busiest engine` : 'Windows did not report the graphics card'); F.gpu.r.draw('gpu');
      const rp = ramPct(x); set('ram', rp != null ? Math.round(rp) : null, x.ramTotal ? `${fmt.size(x.ramUsed)} of ${fmt.size(x.ramTotal)} in use` : 'Windows did not report the memory'); F.ram.r.draw('ram', ramPct);
      const [n, u] = bits(x.netInBits), [o, ou] = bits(x.netOutBits); set('net', x.netInBits != null ? n : null, x.net ? `${x.net}, up ${o} ${ou}` : 'No adapter carries the default route', x.netInBits != null ? u : ''); F.net.r.draw('netInBits');
      cards.replaceChildren(...(x.gpus || []).map((g) => el(`<div class="st-leg tall"><span class="grow"><b class="cut">${esc(g.name)}</b><small>${g.integrated ? 'Built into the processor' : 'Graphics card'}${g.vramTotal ? `, ${g.vramUsed != null ? esc(fmt.size(g.vramUsed)) : DASH} of ${esc(fmt.size(g.vramTotal))} video memory` : ''}</small>${meter((g.busy || 0) / 100, 'violet')}</span><b class="num">${g.busy != null ? Math.round(g.busy) + '<em>%</em>' : DASH}</b></div>`)));
      if (!(x.gpus || []).length) cards.replaceChildren(el('<p class="st-none">Windows did not list a graphics card.</p>'));
      drives.replaceChildren(...(x.drives || []).map((d) => el(`<div class="st-leg tall"><span class="grow"><b class="cut">${esc(d.label ? `${d.label} (${d.name.replace(/\\$/, '')})` : d.name)}</b><small>${esc(fmt.size(d.total - d.free))} of ${esc(fmt.size(d.total))} used, ${esc(fmt.size(d.free))} free</small>${meter(d.total ? (d.total - d.free) / d.total : 0, d.total && d.free / d.total < 0.1 ? 'ember' : 'good')}</span><span class="st-hh"><b class="num">${d.busy != null ? Math.round(d.busy) + '<em>%</em>' : DASH}</b><small>busy</small></span></div>`)));
      net.replaceChildren(el(`<div class="st-quad">${[['Down', x.netInBits], ['Up', x.netOutBits]].map(([k, v]) => { const [a, b] = bits(v); return `<span><small>${k}</small><b class="num">${a}<em> ${b}</em></b></span>`; }).join('')}</div>`), el(`<p class="st-note">${x.net ? `Only ${esc(x.net)}, the adapter that carries the default route.` : 'No adapter carries the default route.'}</p>`));
    }
    const lim = mem?.limit || store.own.mem?.limit || 500;
    if (!mem) own2.replaceChildren(el('<p class="st-none">Waiting for the figure…</p>'));
    else if (mem.mb == null) own2.replaceChildren(el(`<p class="st-none">${DASH} ${esc(mem.why || 'Windows did not report the memory in use.')}</p>`));
    else {
      const parts = (mem.parts || []).slice().sort((a, b) => b.mb - a.mb);
      own2.replaceChildren(el(`<div class="st-memo"><b class="num ${mem.mb > lim ? 'warn' : ''}">${mem.mb}</b><span>MB of your ${lim} MB limit</span></div>`), el(`<span class="st-m wide ${mem.mb > lim ? 'ember' : ''}"><i style="--v:${Math.min(1, mem.mb / lim)}"></i></span>`),
        ...parts.map((p) => el(`<div class="st-leg"><span class="grow">${esc(p.name)}</span><b class="num">${p.mb}<em> MB</em></b></div>`)),
        el(`<p class="st-note">Private working set of every process skyvaint utility runs, the figure Task Manager shows.${parts.length ? '' : ' The split by part comes with the next reading.'}</p>`));
    }
  };
  paintPc(); startPc(paintPc, 1000);
}
