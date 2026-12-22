// Talking to one MCP server from anywhere in the page: make sure it is set up and running, run a tool, sign in.
// Agents (sections/agents.js) is the full view of every server; this is the short way for places that know what they want.
import { send, on } from './host.js';
import { W, saveWork } from './work-model.js';

let seq = 0;
export function query(type, data, reply = type, wait = 20000) {
  return new Promise((done, fail) => {
    const token = 'mc' + ++seq, off = on(reply, (m) => { if (m.token !== token) return; stop(); done(m); });
    const timer = wait ? setTimeout(() => { stop(); fail(new Error('skyvaint utility did not answer')); }, wait) : 0, stop = () => { off(); clearTimeout(timer); };
    send(type, { ...data, token });
  });
}
export const servers = async () => (await query('mcp', { op: 'list', mine: (W().mcpServers ||= []) }, 'mcp')).servers || [];
// The server with this address, however it got here; set up under this name when there is none.
export async function ensure(name, url) {
  const l = await servers(), s = l.find((x) => x.kind !== 'stdio' && (x.url || '').replace(/\/$/, '') === url); if (s) return s;
  const def = { name, type: 'http', url }; W().mcpServers.push(def); saveWork(); return (await query('mcp', { op: 'add', server: def }, 'mcp')).servers.find((x) => x.name === name);
}
export function start(name) {
  return new Promise((done, fail) => {
    const off = on('mcp', (m) => { if (m.server !== name || m.state === 'starting') return; stop(); if (m.state === 'on') done(m); else fail(Object.assign(new Error(m.error || 'It did not start.'), { signIn: m.signIn })); });
    const t = setTimeout(() => { stop(); fail(new Error('It did not answer in time.')); }, 95000), stop = () => { off(); clearTimeout(t); }; send('mcp', { op: 'open', name });
  });
}
export const call = (name, tool, args, wait = 120000) => query('mcp', { op: 'call', name, tool, args }, 'mcpResult', wait);
export const signIn = (name) => query('mcp', { op: 'signIn', name }, 'mcpAuth', 3630000), signOut = (name) => query('mcp', { op: 'signOut', name }, 'mcpAuth', 60000);
// The browser did not come back (an account was made first, say): its page once more, or no more waiting.
export const signInAgain = () => send('mcp', { op: 'signInAgain' }), signInStop = () => send('mcp', { op: 'signInStop' });
