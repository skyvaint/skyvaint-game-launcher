// One run, away from the page: a loop that never ends can be ended by closing this worker.
import { make } from './run.js';
import { fromBytes } from './parse.js';
let now = null;
onmessage = async ({ data: m }) => {
  if (m.ev) { now?.game.input(m); return; } // somebody clicks or writes on the screen
  let n = 0, l = [], timer = 0; const flush = () => { clearTimeout(timer); timer = 0; if (l.length) postMessage({ out: l }); l = []; };
  const print = (k, t, line, extra) => { if (n++ > 1500) { if (n === 1502) l.push({ k: 'note', t: 'There is more, but this is where it stops being shown.' }); return; } l.push({ k, t: fromBytes(String(t)), line, x: extra && { what: extra.what, names: extra.names, vals: extra.vals?.map((v) => (v === undefined ? 'nil' : typeof v)), member: extra.member, of: extra.of, own: extra.own, syntax: extra.syntax, stop: extra.stop } }); if (l.length > 60) flush(); else timer ||= setTimeout(flush, 16); };
  try { now = make({ print, fast: m.fast, paint: (ui) => postMessage({ ui }) }); if (m.screen) now.game.input({ ev: 'screen', size: m.screen }); const r = await now.run(m.src, m); flush(); postMessage({ done: { ok: r.ok, pass: r.pass, why: r.why, tree: r.tree } }); } catch (e) { flush(); postMessage({ out: [{ k: 'err', t: `The practice runner itself failed: ${e.message}` }] }); postMessage({ done: { ok: false, tree: [] } }); throw e; }
};
