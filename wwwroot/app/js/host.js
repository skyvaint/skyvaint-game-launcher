// The bridge to the shell (Skyvaint.exe). Messages are plain objects with a `type`. A question carries a `token`, and
// the answer brings it back. In an ordinary browser a small stand-in (mock.js) answers instead, for design work.
const wv = window.chrome && window.chrome.webview;
export const native = !!wv;
const handlers = new Map();
let mock = null, tokens = 0;

export function on(type, fn) {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type).add(fn);
  return () => handlers.get(type).delete(fn);
}

// One handler that fails is reported and does not stop the others.
function deliver(msg) {
  if (!msg || !msg.type) return;
  for (const fn of [...(handlers.get(msg.type) || [])]) {
    try { fn(msg); } catch (e) { report(`${msg.type}: ${e && e.stack ? e.stack : e}`); }
  }
}
if (wv) wv.addEventListener('message', (e) => deliver(e.data));

export function send(type, data = {}) {
  const msg = { type, ...data };
  if (wv) wv.postMessage(msg);
  else (mock ||= import('./mock.js')).then((m) => m.answer(msg, deliver));
}

// Asks and waits. `reply` is the name of the answer when it differs from the question's.
export function ask(type, data = {}, { reply = type, wait = 20000 } = {}) {
  return new Promise((done, fail) => {
    const token = 't' + (++tokens);
    const off = on(reply, (m) => { if (m.token !== undefined && m.token !== token) return; stop(); done(m); });
    const timer = wait ? setTimeout(() => { stop(); fail(new Error('No answer from skyvaint (' + type + ')')); }, wait) : 0;
    const stop = () => { off(); clearTimeout(timer); };
    send(type, { ...data, token });
  });
}

export function report(text) {
  console.error(text);
  (window.errs ||= []).push(String(text).slice(0, 600));
  if (wv) wv.postMessage({ type: 'clientError', text: String(text).slice(0, 4000) });
}
addEventListener('error', (e) => report(e.error && e.error.stack ? e.error.stack : `${e.message} (${e.filename}:${e.lineno})`));
addEventListener('unhandledrejection', (e) => report('Promise: ' + (e.reason && e.reason.stack ? e.reason.stack : e.reason)));
