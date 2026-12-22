// The lessons, read from course-*.md: the basics, screens, advanced and elite. How they are written:
//   # Unit | what it is about        ## id | Name | what you learn        plain lines: text, with `code` in it
//   1. a step, | a table | of two or three columns |, ```figma a design to look into, built by this Luau
//   ```lua  an example to run        ```error  one that is meant to fail  ! something to watch out for
//   ? question, then - wrong, + right, = why
//   > the task, then ```start, ```check (Luau that asserts), ```answer, ```after (what happens in the game), ~ a hint
let all = null;
export const TRACKS = [['basics', 'Basics', 'From the first line to an inventory of your own'], ['ui', 'UI', 'Screens, buttons, menus and shops, seen as you write them'], ['advanced', 'Advanced', 'How experienced people build things that last'], ['elite', 'Elite', 'Speed, big systems, and games with many players']];
const FILES = [['1', 'basics'], ['2', 'basics'], ['ui', 'ui'], ['advanced', 'advanced'], ['elite', 'elite']];
export async function course() {
  if (all) return all; const l = await Promise.all(FILES.map(([n, track]) => fetch(new URL(`course-${n}.md`, import.meta.url)).then((r) => { if (!r.ok) throw new Error('The lessons could not be read.'); return r.text(); }).then((t) => read(t).map((u) => ({ ...u, track })))));
  return (all = l.flat());
}
export function read(text) {
  const units = []; let u = null, l = null, fence = null, code = []; const plain = (s) => s.replace(/\\"/g, '"'), bits = (s) => s.split('|').map((x) => x.trim());
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (fence) { if (line === '```') { const c = code.join('\n'); if (fence === 'figma') l.body.push({ k: 'design', code: c }); else if (fence === 'lua' || fence === 'error') l.body.push({ k: 'code', code: c, fails: fence === 'error' }); else l.ex[fence] = c; fence = null; } else code.push(line); continue; }
    const f = /^```(\w+)$/.exec(line); if (f) { fence = f[1]; code = []; continue; } if (!line.trim()) continue;
    if (line.startsWith('# ')) { const [name, sub] = bits(line.slice(2)); units.push((u = { name, sub, lessons: [] })); continue; } if (line.startsWith('## ')) { const [id, name, sub] = bits(line.slice(3)); u.lessons.push((l = { id, name, sub, unit: u.name, body: [], quiz: null, ex: { do: '', hint: '' } })); continue; }
    const rest = plain(line.slice(2)); if (line.startsWith('! ')) l.body.push({ k: 'warn', t: rest }); else if (line.startsWith('? ')) l.quiz = { q: rest, a: [], why: '' }; else if (/^[-+] /.test(line) && l.quiz && !l.quiz.why) { if (line[0] === '+') l.quiz.right = l.quiz.a.length; l.quiz.a.push(rest); } else if (line.startsWith('= ')) l.quiz.why = rest; else if (line.startsWith('> ')) l.ex.do = rest; else if (line.startsWith('~ ')) l.ex.hint = rest; else if (/^\d+\. /.test(line)) { const t = plain(line.replace(/^\d+\. /, '')), b = l.body.at(-1); if (b?.k === 'steps') b.l.push(t); else l.body.push({ k: 'steps', l: [t] }); } else if (line.startsWith('| ')) { const t = plain(line).split('|').map((x) => x.trim()).filter(Boolean), b = l.body.at(-1); if (b?.k === 'table') b.l.push(t); else l.body.push({ k: 'table', l: [t] }); } else l.body.push({ k: 'text', t: plain(line) });
  } return units;
}
// Runs a script in its own worker. Gives { stop, done }; say(list) gets the output as it comes.
export function run(src, { say = () => {}, ui = null, screen = null, fast = false, after = '', check = '' } = {}) {
  const w = new Worker(new URL('worker.js', import.meta.url), { type: 'module' }); let end; const done = new Promise((ok) => { end = (r) => { w.terminate(); ok(r); }; }); w.onmessage = ({ data }) => { if (data.out) say(data.out); if (data.ui) ui?.(data.ui); if (data.done) end(data.done); }; w.onerror = (e) => { say([{ k: 'err', t: `The practice runner itself failed: ${e.message}` }]); end({ ok: false, tree: [] }); }; w.postMessage({ src, fast, after, check, screen });
  return { done, send: (m) => w.postMessage(m), stop: () => end({ stopped: true, tree: [] }) };
}
