// Sample answers for the test browser (mcp). Return true when the message was answered.
// r(type, data, ms) answers with the question's token; say(msg) sends anything.
// Acts like the shell's MainForm.Mcp.cs: servers found in other apps plus yours, starting takes a moment, one fails.
const waiting = { t: 0, done: null };
const png = (hue) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${hue} 80% 60%)"/><stop offset="1" stop-color="#071120"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><circle cx="230" cy="70" r="34" fill="#fff" fill-opacity=".25"/></svg>`);
const found = [
  { name: 'Roblox_Studio', from: 'Claude Code, VS Code', kind: 'stdio', command: 'C:\\Users\\you\\AppData\\Local\\Roblox\\mcp.bat', env: [], headers: [] },
  { name: 'blender', from: 'Claude Code', kind: 'stdio', command: 'uvx blender-mcp', env: ['BLENDER_HOST'], headers: [] },
  { name: 'github', from: 'Cursor', kind: 'http', url: 'https://api.githubcopilot.com/mcp/', env: [], headers: ['Authorization'] },
  { name: 'broken-server', from: 'Claude', kind: 'stdio', command: 'npx -y @nobody/missing-server', env: ['API_KEY'], headers: [] },
  { name: 'docs-helper', from: 'VS Code', kind: 'stdio', command: 'npx -y docs-mcp --token ••••', env: [], headers: [], problem: 'Cannot start as set up: it needs a value that VS Code asks you for (docs-token).' },
];
const TOOLS = {
  Roblox_Studio: [
    { name: 'get_console_output', description: 'Reads the Output window of Roblox Studio.', inputSchema: { type: 'object', properties: { lines: { type: 'integer', description: 'How many lines, newest last', minimum: 1, maximum: 1000, default: 50 } } }, annotations: { readOnlyHint: true } },
    { name: 'execute_luau', title: 'Run Luau', description: 'Runs Luau code in the open place, in edit mode.\nReturns what it printed.', inputSchema: { type: 'object', properties: { code: { type: 'string', description: 'The code to run' }, context: { type: 'string', enum: ['edit', 'server', 'client'], description: 'Where it runs' } }, required: ['code'] } },
    { name: 'search_game_tree', description: 'Finds instances by name or class.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, classes: { type: 'array', items: { type: 'string' }, description: 'Only these classes' }, limit: { type: 'number' }, caseSensitive: { type: 'boolean' } }, required: ['query'] }, annotations: { readOnlyHint: true } },
    { name: 'multi_edit', description: 'Changes properties of many instances at once.', inputSchema: { type: 'object', properties: { edits: { type: 'array', items: { type: 'object' }, description: 'A list of {path, property, value}' }, dryRun: { type: 'boolean', description: 'Only say what would change' } }, required: ['edits', 'dryRun'] }, annotations: { destructiveHint: true } },
    { name: 'screen_capture', description: 'Takes a picture of the viewport.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
    { name: 'list_place', description: 'Lists the scripts of the place as structured data.', inputSchema: { type: 'object', properties: { root: { type: 'string', default: 'game' } } }, annotations: { readOnlyHint: true } },
  ],
  blender: [{ name: 'get_scene_info', description: 'What is in the scene.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } }, { name: 'execute_blender_code', description: 'Runs Python in Blender.', inputSchema: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] } }],
  github: [{ name: 'search_repositories', description: 'Searches repositories.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, page: { type: 'integer' } }, required: ['query'] }, annotations: { readOnlyHint: true } }],
};
const RES = { Roblox_Studio: [{ uri: 'studio://place/scripts', name: 'Scripts of the place', mimeType: 'application/json', description: 'Every script with its path.' }, { uri: 'studio://output', name: 'Output window', mimeType: 'text/plain' }] };
const PROMPTS = { Roblox_Studio: [{ name: 'review_script', description: 'Ask for a careful review of one script.', arguments: [{ name: 'path', description: 'Where the script is, like ServerScriptService.Shop', required: true }, { name: 'focus', description: 'What to look at most' }] }] };
let mine = [];
const state = {}, logs = {};
const all = () => [...mine.map((d) => ({ name: d.name, from: 'You', kind: d.type || 'stdio', command: d.type === 'stdio' || !d.type ? `${d.command} ${d.args || ''}`.trim() : '', url: d.url || '', env: Object.keys(d.env || {}), headers: Object.keys(d.headers || {}), mine: true })), ...found.filter((f) => !mine.some((d) => d.name === f.name))];
const list = () => all().map((s) => ({ ...s, state: state[s.name]?.state || 'off', tools: state[s.name]?.state === 'on' ? (TOOLS[s.name] || TOOLS.blender).length : 0, ...(state[s.name]?.error ? { error: state[s.name].error } : {}) }));
const full = (name) => ({ type: 'mcp', server: name, state: 'on', info: { name: name.toLowerCase(), version: '1.4.2' }, protocol: name === 'github' ? '2026-07-28' : '2025-11-25', tools: TOOLS[name] || TOOLS.blender, resources: RES[name] || [], prompts: PROMPTS[name] || [], instructions: name === 'Roblox_Studio' ? 'Tools for the open Roblox Studio place. Call get_console_output after running code to see what it printed.' : '' });

let signed = false;
const wave = (n, a, b) => Array.from({ length: n }, (_, i) => Math.round(a + b * Math.sin(i / 3) + b * 0.4 * Math.sin(i * 1.7)));
const roterm = (t, a) => t === 'access' ? { signed_in: signed, calls_today: 12, calls_a_day: 500, calls_remaining: 488, plan: 'Free' }
  : t === 'game' ? { name: String(a.game), players_now: 48210, rank: 14, change_1h_pct: -1.2, change_24h_pct: 8.4, high_24h: 61200, high_all_time: 402000, genre: 'Simulation', updated_at: '2026-12-20T17:00:00Z', about: 'A long line of words that says what this sample game is, longer than thirty-four characters.', spark_7d: wave(48, 46000, 9000), developer: { name: 'Sample Studio', members: 41200, verified: true }, updates: [{ title: 'Winter event', at: '2026-12-20T17:00:00Z', change_pct: 12.4 }, { title: 'Bug fixes', at: '2026-12-13T17:00:00Z', change_pct: -2.1 }], rivals: [{ id: 1, name: 'Another game', players: 31200, spark_7d: wave(30, 30000, 4000) }, { id: 2, name: 'A third one <b>x</b>', players: 12800, spark_7d: wave(30, 12000, 3000) }] }
  : { items: Array.from({ length: 8 }, (_, i) => ({ universe_id: i, name: `Sample game ${i + 1}`, genre: 'Tycoon', players: 9000 - i * 700, change_24h: 1200 - i * 260, change_pct: 14 - i * 3, spark: wave(24, 9000 - i * 700, 900) })) };

export default function answer(m, r, say) {
  if (m.type !== 'mcp') return false;
  const n = m.name, log = (t) => (logs[n] ||= []).push(new Date().toTimeString().slice(0, 8) + '  ' + t);
  switch (m.op) {
    case 'list': if (m.mine) mine = m.mine; r('mcp', { servers: list() }, 120); return true;
    case 'add': mine = [...mine.filter((d) => d.name !== m.server.name), m.server]; r('mcp', { servers: list() }); return true;
    case 'remove': mine = mine.filter((d) => d.name !== n); delete state[n]; r('mcp', { servers: list() }); return true;
    case 'open': case 'restart': {
      if (state[n]?.state === 'on' && m.op === 'open') { say(full(n)); return true; }
      const s = all().find((x) => x.name === n); state[n] = { state: 'starting' }; say({ type: 'mcp', server: n, state: 'starting' }); log('Started ' + (s?.command || s?.url));
      setTimeout(() => {
        if (state[n]?.state !== 'starting') return;
        if (n === 'broken-server' || s?.problem) { const error = s?.problem || 'The server stopped (exit code 1). Its log may say why.'; log('npm ERR! 404 Not Found - GET https://registry.npmjs.org/@nobody%2fmissing-server'); state[n] = { state: 'off', error }; say({ type: 'mcp', server: n, state: 'off', error }); return; }
        state[n] = { state: 'on' }; log('Connected, protocol 2025-11-25.'); say(full(n));
      }, n === 'broken-server' ? 1400 : 1100);
      return true;
    }
    case 'signIn': { const go = (o) => { clearTimeout(waiting.t); waiting.done = null; r('mcpAuth', { name: n, ...o }); }; waiting.done?.({ ok: false, cancelled: true, text: 'The sign-in was not finished in the browser.' }); waiting.done = go; waiting.t = setTimeout(() => { signed = true; go({ ok: true, signedIn: true, text: 'Signed in' }); }, 2500); return true; }
    case 'signInAgain': return true;
    case 'signInStop': waiting.done?.({ ok: false, cancelled: true, signedIn: false, text: 'The sign-in was not finished in the browser.' }); return true;
    case 'signOut': signed = false; r('mcpAuth', { name: n, ok: true, signedIn: false, text: 'Signed out' }); return true;
    case 'close': state[n] = { state: 'off' }; say({ type: 'mcp', server: n, state: 'off' }); return true;
    case 'cancel': return true;
    case 'log': r('mcpLog', { name: n, lines: logs[n] || [] }); return true;
    case 'read': r('mcpResult', { ok: true, text: m.uri.endsWith('scripts') ? JSON.stringify({ scripts: [{ path: 'ServerScriptService.Shop', lines: 120 }, { path: 'StarterPlayerScripts.Camera', lines: 48 }] }) : '[12:01:22] Server started\n[12:01:23] Round 1 begins', ms: 64 }, 300); return true;
    case 'prompt': r('mcpResult', { ok: true, text: `Ask for a careful review of one script.\n\n— user —\nReview ${m.args.path} line by line${m.args.focus ? ', mostly for ' + m.args.focus : ''}. Say what could break on the server, what trusts the client, and what is slow.`, ms: 21 }, 200); return true;
    case 'call': {
      const t = m.tool, a = m.args || {};
      if (n === 'RoTerminal') { if (t !== 'access' && !signed) { r('mcpResult', { ok: false, signIn: true, text: 'The server wants you to sign in first.', ms: 90 }, 300); return true; } const j = { status: 'ok', tool: t, as_of: 'Sample data', data: roterm(t, a), link: 'https://roterminal.co/ai' }; r('mcpResult', { ok: true, text: JSON.stringify(j), json: j, ms: 300 }, 500); return true; }
      const ans = t === 'screen_capture' ? { ok: true, text: 'The viewport, 1280 × 720.', images: [png(200), png(280)] }
        : t === 'list_place' ? { ok: true, text: '{"scripts":[{"path":"ServerScriptService.Shop","kind":"Script"},{"path":"ReplicatedStorage.Prices","kind":"ModuleScript","lines":31}],"count":2,"ok":true,"root":null}', json: { scripts: [{ path: 'ServerScriptService.Shop', kind: 'Script' }, { path: 'ReplicatedStorage.Prices', kind: 'ModuleScript', lines: 31 }], count: 2 } }
        : t === 'execute_luau' && /error\(/.test(a.code || '') ? { ok: false, isError: true, text: 'Workspace.Script:1: ' + ((a.code || '').match(/error\(["'](.*?)["']/)?.[1] || 'error') }
        : t === 'execute_luau' ? { ok: true, text: (a.code || '').split('\n').filter((l) => /print\(/.test(l)).map((l) => l.replace(/.*print\((["']?)(.*?)\1\).*/, '$2')).join('\n') || 'It ran. Nothing was printed.' }
        : t === 'get_console_output' ? { ok: true, text: Array.from({ length: Math.min(a.lines || 50, 12) }, (_, i) => `[12:0${Math.floor(i / 6)}:${String(10 + i * 4).slice(-2)}] ${['Server started', 'Round 1 begins', 'Player1 joined', 'Shop: bought tier 3', 'DataStore saved', 'Round 1 ends'][i % 6]}`).join('\n') }
        : { ok: true, text: `${t} ran with ${JSON.stringify(a)}` };
      r('mcpResult', { ms: 180 + Math.round(Math.random() * 600), images: [], ...ans }, t === 'screen_capture' ? 900 : 450); return true;
    }
  }
  return false;
}
