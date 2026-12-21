// Ctrl+K: one line that finds anything: games, programs, tabs, tasks, settings, and things to do.
import { store, loadWork, has } from './store.js';
import { send, ask } from './host.js';
import { library } from './library.js';
import { sound } from './sound.js';
import { start } from './launch.js';
import * as M from './work-model.js';
import { NAMES, leave } from './menu.js';
import { $, $$, el, esc, fmt, icon, layer, debounce } from './ui.js';

const fits = (t, q) => { t = t.toLowerCase(); if (t === q) return 100; if (t.startsWith(q)) return 80; const i = t.indexOf(q); if (i > 0) return /[\s\-_./:]/.test(t[i - 1]) ? 66 : 48; let k = 0; for (const c of t) if (c === q[k]) k++; return k === q.length && q.length > 2 ? 18 : 0; };

export async function open(app) {
  const node = el(`<div class="veil"><div class="finder"><label class="field">${icon('search')}<input placeholder="Find a game, a tab, a task, a setting" spellcheck="false" autocomplete="off" autofocus></label><div class="res" role="listbox"></div></div></div>`), i = $('input', node), res = $('.res', node); let all = [], shown = [], at = 0;
  const l = layer(node, { action: (a) => { if (a === 'back') { sound.play('back'); l.close(); return true; } if (a === 'up' || a === 'down') { at = (at + (a === 'up' ? -1 : 1) + shown.length) % Math.max(1, shown.length); paint(); sound.play('nav'); return true; } if (a === 'ok') { run(shown[at]); return true; } return false; } }); node.onpointerdown = (e) => e.target === node && l.close();
  const run = (x) => { if (!x) return; l.close(); sound.play('confirm'); x.run(); };
  const paint = () => { $$('.fi', res).forEach((n, k) => { n.classList.toggle('on', k === at); if (k === at) n.scrollIntoView({ block: 'nearest' }); }); };
  const draw = () => {
    const q = i.value.trim().toLowerCase(); at = 0; const sum = calc(i.value);
    shown = !q ? all.filter((x) => x.top) : all.map((x) => [Math.max(fits(x.name, q), x.more ? fits(x.more, q) * 0.6 : 0) + (x.w || 0), x]).filter(([s, x]) => s > (x.w || 0)).sort((a, b) => b[0] - a[0]).slice(0, 14).map((x) => x[1]);
    if (q) shown.push({ name: i.value.trim(), kind: 'Search the web', ic: 'globe', run: () => app.go('browser', 'web', { q: i.value.trim() }) }); if (sum !== null) shown.unshift({ name: String(sum), kind: 'Copy', ic: 'copy', run: () => send('copyText', { text: String(sum) }) });
    res.replaceChildren(...shown.map((x) => { const b = el(`<button class="fi" role="option" tabindex="-1">${x.img ? `<img src="${esc(x.img)}" alt="">` : `<span class="ph">${icon(x.ic || 'next')}</span>`}<b class="cut">${esc(x.name)}</b><small class="cut">${esc(x.kind)}</small></button>`); b.onclick = () => run(x); b.onpointermove = () => { const k = shown.indexOf(x); if (k !== at) { at = k; paint(); } }; return b; })); paint();
  };
  i.oninput = debounce(draw, 30); i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); run(shown[at]); } };
  all = base(app); draw(); sound.play('open'); await loadWork(); all = base(app); draw();
  if (has('lab')) import('./sections/lab.js').then((m) => { if (!node.isConnected) return; all.push(...m.TOOL_LIST.map((t) => ({ name: t.name, more: t.sub, kind: 'Lab', ic: t.ic, w: 3, run: () => app.go('lab', t.id) }))); draw(); }).catch(() => {});
  if (has('work.ai')) import('./sections/ai.js').then((m) => { if (!node.isConnected) return; all.push(...m.LIST.map((t) => ({ name: t.name, more: t.sub, kind: 'Roblox AI', ic: t.ic, w: 1, run: () => app.go('work', 'ai', { job: t.id }) }))); draw(); }).catch(() => {});
  Promise.all([import('./sections/settings.js').then((m) => m.index()).catch(() => []), (has('browser') ? ask('web', { op: 'state' }, { reply: 'web', wait: 1500 }).catch(() => ({})) : Promise.resolve({}))]).then(([s, w]) => { if (!node.isConnected) return; all.push(...(w.tabs || []).filter((t) => t.url).map((t) => ({ name: t.title || t.url, more: t.url, kind: 'Open tab', img: t.icon, ic: 'globe', w: 6, run: () => { app.go('browser'); send('web', { op: 'activate', id: t.id }); } })), ...(w.bookmarks || []).map((b) => ({ name: b.title || b.url, more: b.url, kind: 'Bookmark', img: b.icon, ic: 'bookmark', run: () => app.go('browser', 'web', { url: b.url }) })), ...s.map((x) => ({ name: x.title, more: x.text + ' ' + (x.words || ''), kind: 'Settings, ' + x.group, ic: 'gear', run: () => app.go('settings', x.id, { find: x.title }) }))); const k = at; draw(); at = Math.min(k, shown.length - 1); paint(); });
}

function base(app) {
  const w = store.work, games = library.all().filter((g) => !g.hidden), recent = library.recent(5).map((g) => g.key), go = (p, v, a) => () => app.go(p, v, a);
  return [
    ...games.map((g) => ({ name: g.name, more: g.platform, kind: g.on ? 'Running' : g.kind === 'app' ? 'Program' : g.last ? `Played ${fmt.ago(g.last)}` : 'Game', img: g.icon || g.cover, ic: 'pad', w: 14 + (recent.includes(g.key) ? 6 : 0), top: recent.includes(g.key), run: () => start(g, { go: app.go }) })),
    ...Object.entries(NAMES).filter(([p]) => has(p)).map(([p, n]) => ({ name: n, kind: 'Go to', ic: { browser: 'globe', games: 'pad', roblox: 'roblox', media: 'film', lab: 'wand', stats: 'chart', work: 'clock', console: 'disc', extras: 'wand', settings: 'gear' }[p], w: 10, top: true, run: go(p) })),
    ...[['Today', 'work', 'today'], ['Tasks', 'work', 'tasks'], ['Commissions', 'work', 'commissions'], ['Time', 'work', 'time'], ['My games', 'work', 'games'], ['Code', 'work', 'code'], ['Agents and MCP tools', 'work', 'agents'], ['Roblox AI', 'work', 'ai'], ['Galaxy of your games', 'games', 'galaxy'], ['Trophies', 'stats', 'trophies'], ['Roblox charts', 'roblox', 'charts'], ['Look up a Roblox game', 'roblox', 'game'], ['Roblox API', 'roblox', 'api'], ['Roblox news', 'roblox', 'news'], ['Sounds', 'media', 'sounds'], ['Videos', 'media', 'videos'], ['Pictures', 'media', 'pictures'], ['Soundboard', 'media', 'board'], ['Now playing', 'media', 'playing'], ['Discs', 'console', 'discs'], ['Memory cards', 'console', 'cards'], ['Terminal', 'console', 'terminal'], ['Fix application', 'extras', 'fix'], ['Clips', 'extras', 'clips'], ['Tools', 'extras', 'tools'], ['Guide and tour', 'extras', 'guide'], ['Credits', 'extras', 'credits'], ['History', 'browser', 'history'], ['Downloads', 'browser', 'downloads'], ['Bookmarks', 'browser', 'bookmarks']].filter(([, p, v]) => has(p) && (p !== 'work' || !['games', 'code', 'agents', 'ai'].includes(v) || has('work.' + v))).map(([n, p, v]) => ({ name: n, more: NAMES[p], kind: 'Go to ' + NAMES[p], ic: 'next', w: 4, run: go(p, v) })),
    ...(w ? [...M.shortcuts().map((s) => ({ name: s.name, kind: 'Shortcut', img: s.icon, ic: (M.SHORT[s.kind] || M.SHORT.app)[1], w: 8, run: () => M.runShortcut(s, app) })), ...w.tasks.filter((t) => t.status !== 'done').map((t) => ({ name: t.title, more: M.context(t), kind: t.due ? `Task, ${fmt.due(t.due)}` : 'Task', ic: 'check', run: () => { app.go('work', 'tasks'); M.editTask(t); } })), ...w.commissions.filter((c) => c.status !== 'cancelled').map((c) => ({ name: c.title, more: M.nameOf('clients', c.client), kind: `Commission, ${M.statusName(c.status).toLowerCase()}`, ic: 'money', run: go('work', 'commissions', { id: c.id }) })),
      { name: w.timer ? 'Stop the timer' : 'Start the timer', more: 'time work hours', kind: 'Do it', ic: w.timer ? 'stop' : 'play', w: 6, top: true, run: () => M.toggleTimer() }, { name: 'New task', kind: 'Do it', ic: 'plus', w: 4, run: () => { app.go('work', 'tasks'); M.editTask(null); } }, { name: 'New commission', kind: 'Do it', ic: 'plus', w: 4, run: () => { app.go('work', 'commissions'); M.editCommission(null); } }] : []),
    ...(has('browser') ? [{ name: 'New tab', kind: 'Do it', ic: 'plus', w: 2, run: () => { app.go('browser'); send('web', { op: 'open', url: '' }); } }] : []), { name: 'Look for new games', more: 'scan library', kind: 'Do it', ic: 'reload', run: () => { app.go('games'); send('rescan'); } }, { name: 'Full screen', kind: 'Do it', ic: 'full', run: () => send('window', { op: 'full' }) }, { name: 'Go back to an older version', more: 'fix application revert update', kind: 'Extras', ic: 'history', run: go('extras', 'fix') },
    { name: 'Rest', more: 'clock screensaver crystal idle', kind: 'Do it', ic: 'clock', run: () => app.rest() }, { name: 'Hide to the tray', kind: 'Do it', ic: 'moon', run: () => send('setMode', { mode: 'hidden' }) }, { name: 'Leave skyvaint utility', more: 'quit exit close', kind: 'Do it', ic: 'power', run: () => leave() },
  ];
}

// A line that is only numbers and signs is worked out. Read by hand, never run as code.
function calc(s) {
  const t = s.replace(/,/g, '.').replace(/[x×]/gi, '*').replace(/÷/g, '/').replace(/\s+/g, ''); if (!/^[-+*/^%().\d]+$/.test(t) || !/\d[-+*/^%]/.test(t)) return null; let p = 0;
  const sum = () => { let v = mul(); while (t[p] === '+' || t[p] === '-') { const o = t[p++], b = mul(); v = o === '+' ? v + b : v - b; } return v; }, mul = () => { let v = pow(); while (t[p] === '*' || t[p] === '/' || (t[p] === '%' && /[\d(]/.test(t[p + 1] || ''))) { const o = t[p++], b = pow(); v = o === '*' ? v * b : o === '/' ? v / b : v % b; } return v; }, pow = () => { const v = one(); if (t[p] === '^') { p++; return v ** pow(); } return v; };
  const one = () => { if (t[p] === '-') { p++; return -one(); } if (t[p] === '+') { p++; return one(); } if (t[p] === '(') { p++; const v = sum(); if (t[p] !== ')') return NaN; p++; return t[p] === '%' && !/[\d(]/.test(t[p + 1] || '') ? (p++, v / 100) : v; } const m = /^\d*\.?\d+/.exec(t.slice(p)); if (!m) return NaN; p += m[0].length; const v = parseFloat(m[0]); return t[p] === '%' && !/[\d(]/.test(t[p + 1] || '') ? (p++, v / 100) : v; };
  const v = sum(); return p === t.length && Number.isFinite(v) ? +v.toPrecision(12) : null;
}
