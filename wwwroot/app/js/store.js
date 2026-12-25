// What skyvaint knows: the settings file (shared in shape with every older version), playtimes, what the scan found, and
// the Work file. Settings this version adds live under one key, `skyvaint`; everything else in the file is kept as it is.
import { on, send } from './host.js';

const DEFAULTS = {
  v: 16,
  profile: { name: 'Player', avatar: '' },
  theme: { accent: '#28c8ff', accent2: '#8f5bff', bg: '#020307' },
  sound: { master: 0.6, pack: 'console2k', events: {}, custom: {}, ambient: 0.35, ambientKind: 'heaven', ambientFile: '', ambientFade: 4, pitch: 0, echo: 0.15, hover: false, haptics: true },
  behavior: { bootAnim: true, afterLaunch: 'hidden', onGameExit: 'home', closeAction: 'hidden', escape: 'hidden', autostartMode: 'hidden', clock24: true, screen: 'cursor', promptAccount: true, promptOne: true, waitForGame: true, padInGame: false, launchWait: 120, launchSettle: 2,
    hotkeyShow: 'Ctrl+Alt+Home', hotkeyMenu: 'Ctrl+Alt+M', holdFront: true },
  games: [], art: {}, imported: { steam: false, epic: false, riot: false, roblox: false, robloxManager: false },
  epic: { accounts: [], last: {} }, riot: { accounts: [], last: {} }, roblox: { accounts: [], selected: [], places: [], placeIdx: 0, multiInstance: true, launchDelay: 5 },
  perf: { memorySaver: 'max', memoryLimit: 500, sleepHidden: true, uncapped: false, dgpu: false, smooth: true, meter: false },
  updates: { auto: true, notify: true, beta: false, skipped: '', lastSeen: '', roblox: true },
  leds: { enabled: false, mode: 'theme', color: '', color2: '', followTheme: false, brightness: 1, speed: 1, sensitivity: 1.4, whilePlaying: 'keep', playColor: '#ffffff', launchFlash: true, devices: {}, host: '127.0.0.1', port: 6742 },
  clips: { favorites: [], categories: [], tagged: {}, folders: [] }, dev: { enabled: false, commissions: [] }, widgets: { items: [], locked: true }, language: 'en',
};
// New in skyvaint.
const OWN = {
  v: 1,
  sky: { kind: 'boreal', palette: 'boreal', intensity: 1, speed: 1, stars: 1, glow: 1, vignette: 1, react: 0, form: true, quality: 'auto', fps: 0, sharp: false },
  look: { menu: 'planet', rail: true, aurora: false, scale: 1, tube: false, motion: 'full', follow: false, theme: '', colors: {}, themeSky: true, vfx: 'full', hover: 'full', parallax: true, rest: 10, face: 'crystal', order: ['browser', 'games', 'friends', 'settings', 'roblox', 'media', 'lab', 'classes', 'stats', 'work', 'console', 'extras'], hidden: [], memory: true },
  tour: { done: false },
  boot: { kind: 'full', sound: 'built', volume: 0.8, words: '', sub: '', style: 'mist' }, start: { window: 'full' },
  games: { filter: 'all', sort: 'mine', order: [], fav: [], hero: true, size: 1, behind: 'mine', motion: 'full', tilt: true, info: true, sets: [] },
  browser: { search: 'google', home: '', newTab: 'sky', suggest: true, look: {}, sleepAfter: 60, restore: true, pins: [], dark: 'site', scale: 1, autoplay: true, popups: 'tab', tracking: 'balanced', passwords: true, autofill: true, mails: [], mailSites: {}, stay: false, downloads: '', askWhere: false },
  work: { view: 'today' }, console: { view: 'discs', shell: 'powershell', size: 1 }, extras: { view: 'fix' }, settings: { group: 'look' },
  // 4.3: the looks, the scenes and the small helpers
  themes: { mine: [], fav: [], tints: {}, auto: 'off', day: 'glacier', night: 'midnight', dayAt: '07:00', nightAt: '19:00', pool: 'all', slot: '' },
  back: { kind: 'off', amount: 1, speed: 1, size: 1, light: 1, places: 0.35, file: '', blur: 0, dim: 0.45, fit: 'cover' },
  planet: { kind: 'net', ring: 'saturn', size: 1, tilt: -9, speed: 1, field: 1, dust: 1, stars: 1, comets: 1, glow: 1, lens: true },
  mouse: { cursor: 'windows', size: 1, trail: 'off', click: 'wave', amount: 1 },
  type: { menu: '', text: '', mono: '', weight: 'normal', space: 0, round: 1, glow: true, lines: 1, upper: false, dense: 'normal', contrast: false },
  eyes: { dim: 0, warm: 0, color: 1, warmAt: 'off', from: '20:00', to: '07:00' },
  launch: { kind: 'full', ending: true, sign: 'skyvaint', streaks: false, picture: false },
  mix: { on: false, level: 0.6, sounds: {}, stop: 0 },
  modes: { now: '', mine: [], before: null }, notes: '',
  stream: { on: false, auto: true, names: true, money: true, friends: true },
  alarms: { list: [], zones: ['America/New_York', 'Europe/Paris', 'Asia/Tokyo'], sound: true },
  keys: {},
  mem: { limit: 650, onPlay: 'close', auto: true, tray: 20, gpu: 'auto' },
};

function merge(base, extra) {
  for (const k in extra) {
    const v = extra[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) merge(base[k], v); else base[k] = v;
  }
  return base;
}
const clone = (o) => JSON.parse(JSON.stringify(o));

export const defaults = merge(clone(DEFAULTS), { skyvaint: clone(OWN) });
export const store = {
  features: null, // what the shell can do; null (the stand-in in a browser) means everything
  cfg: clone(defaults), stats: {}, scan: [], running: new Set(), epic: {}, riot: {}, steam: {}, autostart: false, version: '', fresh: false,
  work: null, // the Work file, loaded when first needed
  get own() { return this.cfg.skyvaint; },
};

// ---- listening for changes: watch('sky', fn) runs when anything under that name changed
const watchers = new Map();
export function watch(name, fn) { if (!watchers.has(name)) watchers.set(name, new Set()); watchers.get(name).add(fn); return () => watchers.get(name).delete(fn); }
export function changed(...names) { for (const n of names) for (const fn of [...(watchers.get(n) || [])]) fn(); }

let timer = 0, loaded = false;
// Saved a moment after the last change. Nothing is ever written before the file has been read, so a slow start can't
// replace your settings with empty ones.
export function save() { if (!loaded) return; clearTimeout(timer); timer = setTimeout(flush, 350); }
export function flush() { if (!loaded) return; clearTimeout(timer); timer = 0; send('saveConfig', { config: store.cfg }); }
addEventListener('pagehide', () => { if (timer) flush(); if (workTimer) flushWork(); });

export function get(path) { return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), store.cfg); }
export function set(path, value, ...tell) {
  const keys = path.split('.'), last = keys.pop(), obj = keys.reduce((o, k) => (o[k] ??= {}), store.cfg);
  obj[last] = value; save(); changed(...(tell.length ? tell : [keys[0] === 'skyvaint' ? keys[1] || last : keys[0] || last])); return value;
}
export const standard = (path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), defaults);

// A place or view whose shell side is not built yet is not shown at all: no dead buttons.
export const has = (k) => !store.features || store.features.includes(k);

export function load(m) {
  store.features = Array.isArray(m.features) ? m.features : null;
  store.fresh = !m.config; store.stats = m.stats || {}; store.scan = m.scan || []; store.epic = m.epic || {}; store.riot = m.riot || {}; store.steam = m.steam || {}; store.autostart = !!m.autostart; store.version = m.version || '';
  const cfg = merge(clone(defaults), m.config || {});
  if (m.config) for (const k of ['games']) if (Array.isArray(m.config[k])) cfg[k] = m.config[k];
  store.cfg = cfg; loaded = true;
  if (m.config && !m.config.skyvaint) adopt(cfg, m.config);
  if (m.config && !m.config.skyvaint) save();
}

// The first time a settings file from 3.x is opened: keep what the person had chosen where it still means something.
function adopt(cfg, old) {
  const o = cfg.skyvaint, t = old.theme || {};
  if (t.accent) o.sky.mine = [t.accent, t.accent2 || t.accent, t.accent2 || t.accent];
  if (old.home && old.home.gamesOrder && old.home.gamesOrder.games) o.games.order = old.home.gamesOrder.games;
  o.games.fav = (old.games || []).filter((g) => g.fav || g.favorite).map((g) => g.id);
  if (old.behavior && old.behavior.bootAnim === false) o.boot.kind = 'off';
  if (old.fx && old.fx.introSound) o.boot.sound = 'mine';
}

store.statsAt = Date.now(); // when the playtimes below were true: a running game counts on from there (library.js)
on('stats', (m) => { Object.assign(store.stats, m.stats || {}); store.statsAt = Date.now(); if (!m.quiet) changed('stats'); });
on('running', (m) => { store.running = new Set(m.ids || []); if (m.stats) { Object.assign(store.stats, m.stats); store.statsAt = Date.now(); } changed('running'); });
on('scan', (m) => { store.scan = m.scan || []; changed('scan'); });
on('riotState', (m) => { store.riot = m.riot || store.riot; changed('accounts'); });
on('epicState', (m) => { store.epic = m.epic || store.epic; changed('accounts'); });
on('steamState', (m) => { store.steam = m.steam || store.steam; changed('accounts'); });

// ---- the Work file (data\work.json): tasks, time, clients, commissions, presets
const WORK = { v: 1, rate: 25, currency: 'USD', devex: 0.0038, goal: 4, week: 1, clients: [], projects: [], tasks: [], commissions: [], time: [], timer: null, presets: [], recipes: [], games: [], auto: { on: false, apps: ['RobloxStudioBeta', 'Code', 'blender'] }, folders: [] };
let workTimer = 0, workWait = null;
export function loadWork() {
  if (store.work) return Promise.resolve(store.work);
  return (workWait ||= new Promise((done) => {
    const off = on('work', (m) => {
      off(); const fresh = !m.work; store.work = merge(clone(WORK), m.work || {});
      if (fresh) { bringWork(); saveWork(); }
      done(store.work); changed('work');
    });
    send('workLoad');
  }));
}
export function saveWork() { clearTimeout(workTimer); workTimer = setTimeout(flushWork, 300); changed('work'); }
function flushWork() { clearTimeout(workTimer); workTimer = 0; if (store.work) send('workSave', { work: store.work }); }

// Commissions, to-dos and notes kept by 3.x are copied in once; the originals stay where they are.
function bringWork() {
  const d = store.cfg.dev || {}, w = store.work, map = { REQUESTED: 'asked', ACCEPTED: 'accepted', 'IN PROGRESS': 'doing', REVIEW: 'review', DELIVERED: 'delivered', PAID: 'paid', CANCELLED: 'cancelled' };
  for (const c of d.commissions || []) {
    const m = String(c.price || '').replace(/,/g, '').match(/([\d.]+)\s*(k)?/i), robux = /robux|r\$|rbx/i.test(c.price || '');
    let client = w.clients.find((x) => x.name.toLowerCase() === String(c.client || '').toLowerCase());
    if (!client && c.client) { client = { id: id(), name: c.client, contact: '', rate: 0, note: '' }; w.clients.push(client); }
    w.commissions.push({ id: c.id || id(), title: c.title || 'Commission', client: client ? client.id : '', why: '', kind: robux ? 'robux' : 'fixed', amount: m ? parseFloat(m[1]) * (m[2] ? 1000 : 1) : 0, status: map[c.status] || 'asked', due: c.due || '', notes: c.notes || '', link: c.link || '', proofs: [], created: c.created || Date.now(), paidAt: c.paidAt || 0, log: [] });
  }
  for (const t of d.todos || []) w.tasks.push({ id: id(), title: t.text || t.title || String(t), status: t.done ? 'done' : 'todo', due: '', project: '', client: '', why: '', notes: '', estimate: 0, preset: '', created: Date.now() });
  w.presets.push(
    { id: id(), name: 'Roblox Luau', agent: 'claude-code', model: 'claude-opus-5-5', effort: 'medium', folder: '', mcp: [], brief: 'You are working on a Roblox game in Luau. Keep server and client code apart, never trust the client, use the task library, and say which script each piece belongs in.' },
    { id: id(), name: 'Hard problem', agent: 'claude-code', model: 'claude-opus-5-5', effort: 'high', folder: '', mcp: [], brief: 'Find the cause before changing anything. Explain it in two sentences, then fix it and show how you checked.' },
    { id: id(), name: 'Quick change', agent: 'claude-code', model: 'claude-haiku-5-5', effort: '', folder: '', mcp: [], brief: 'Make the smallest change that does the job.' });
}

export const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
