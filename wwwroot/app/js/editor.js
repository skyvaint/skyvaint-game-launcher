// A small code editor: a text field over the same text in colours. Tab, line breaks and "end" behave like in Studio.
import { tokens } from './highlight.js';
import { el, $, esc, clamp } from './ui.js';

export const paintCode = (src, lang = 'luau') => { let st = 0; return src.split('\n').map((l) => { const r = tokens(l, lang, st); st = r.state; return r.parts.map(([t, k]) => (k ? `<span class="${k}">${esc(t)}</span>` : esc(t))).join(''); }); };

// Returns the node with .value, .set(text), .mark([{line, kind, say}]), .goto(line). run: Ctrl+Enter.
export function editor(value, { change = () => {}, run = null, rows = 4, max = 26, label = 'Code' } = {}) {
  const n = el(`<div class="ed mc-j"><div class="ed-in"><div class="ed-no mono" aria-hidden="true"></div><pre class="mono" aria-hidden="true"></pre><textarea class="mono" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" aria-label="${esc(label)}"></textarea></div></div>`), t = $('textarea', n), pre = $('pre', n), no = $('.ed-no', n), box = $('.ed-in', n); let marks = new Map();
  const draw = () => {
    const l = paintCode(t.value); pre.innerHTML = l.join('\n') + '\n'; no.innerHTML = l.map((_, i) => { const m = marks.get(i + 1); return `<i class="${m ? m.kind : ''}" ${m ? `title="${esc(m.say)}"` : ''}>${i + 1}</i>`; }).join('');
    box.style.setProperty('--rows', Math.max(rows, l.length)); n.style.setProperty('--max', max);
  };
  const put = (text) => { document.execCommand('insertText', false, text); }, lineAt = (p) => { const a = t.value.lastIndexOf('\n', p - 1) + 1, b = t.value.indexOf('\n', p); return [a, b < 0 ? t.value.length : b]; };
  t.addEventListener('input', () => { if (marks.size) marks = new Map(); draw(); change(t.value); });
  t.addEventListener('keydown', (e) => {
    const { selectionStart: s, selectionEnd: z, value: v } = t, mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Enter' && mod) { e.preventDefault(); run?.(); return; }
    if (e.key === 'Tab') {
      e.preventDefault(); if (s === z && !e.shiftKey) return put('\t'); const a = lineAt(s)[0], b = lineAt(Math.max(s, z - (z > s ? 1 : 0)))[1], text = v.slice(a, b), out = text.split('\n').map((l) => (e.shiftKey ? l.replace(/^(\t| {1,4})/, '') : '\t' + l)).join('\n');
      if (out === text) return; t.setSelectionRange(a, b); put(out); if (s === z) { const c = Math.max(a, s - (text.length - out.length)); t.setSelectionRange(c, c); } else t.setSelectionRange(a, a + out.length); return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault(); const [a] = lineAt(s), line = v.slice(a, s), ind = /^[\t ]*/.exec(line)[0], code = line.replace(/--.*$/, '').trimEnd(), opens = /(\bthen|\bdo|\brepeat|\belse|\{|\(|\bfunction\b[^()]*\([^()]*\)(\s*:\s*[^=]+)?)$/.test(code); put('\n' + ind + (opens ? '\t' : ''));
      // A block that was just opened gets its "end", unless one stands there already.
      if (opens && s === z && !v.slice(s, lineAt(s)[1]).trim() && /(\bthen|\bdo|\bfunction\b[^()]*\([^()]*\)(\s*:\s*[^=]+)?)$/.test(code) && !/^\s*elseif\b/.test(line)) { const rest = v.slice(lineAt(s)[1]).split('\n').find((l) => l.trim()) || '', r = /^[\t ]*/.exec(rest)[0]; if (!(r.length > ind.length || (r.length === ind.length && /^\s*(end|else|elseif)\b/.test(rest)))) { const at = t.selectionStart; put('\n' + ind + 'end' + (/\([^()]*function\b[^()]*\([^()]*\)$/.test(code) ? ')' : '')); t.setSelectionRange(at, at); } } return;
    }
    if (e.key === '/' && mod) { e.preventDefault(); const a = lineAt(s)[0], b = lineAt(z)[1], l = v.slice(a, b).split('\n'), off = l.every((x) => !x.trim() || /^\s*--/.test(x)); t.setSelectionRange(a, b); put(l.map((x) => (!x.trim() ? x : off ? x.replace(/^(\s*)-- ?/, '$1') : x.replace(/^(\s*)/, '$1-- '))).join('\n')); return; }
    if (/^[ed]$/.test(e.key) && !mod && s === z) { const [a, b] = lineAt(s), w = v.slice(a, s) + e.key; if (/^\t+(end|else)$/.test(w) && s === b) { const prev = v.slice(0, a).trimEnd().split('\n').at(-1) || '', deep = /^\t*/.exec(prev)[0].length, mine = /^\t*/.exec(w)[0].length; if (mine === deep + (/(\bthen|\bdo|\belse|\))$/.test(prev.replace(/--.*$/, '').trimEnd()) ? 1 : 0)) { e.preventDefault(); t.setSelectionRange(a, s); put(w.slice(1)); } } }
  });
  n.set = (x) => { t.value = x; marks = new Map(); draw(); }; Object.defineProperty(n, 'value', { get: () => t.value });
  n.mark = (l) => { marks = new Map(); for (const m of l) if (!marks.has(m.line) || m.kind === 'bad') marks.set(m.line, m); draw(); };
  n.goto = (line) => { const l = t.value.split('\n'), k = clamp(line - 1, 0, l.length - 1), a = l.slice(0, k).join('\n').length + (k ? 1 : 0); t.focus(); t.setSelectionRange(a, a + l[k].length); n.scrollTop = Math.max(0, (k - 3) * 1.55 * parseFloat(getComputedStyle(t).fontSize)); };
  n.input = t; n.set(value); return n;
}
