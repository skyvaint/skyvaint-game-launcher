// Reads Luau and makes a tree of it. The lessons run it (run.js) and the Lab looks for mistakes in it (lint.js).
// Text is handled as bytes, the way Luau does it, so "#" and string.sub count what Roblox counts.
const enc = new TextEncoder(), dec = new TextDecoder();
export const toBytes = (s) => (/[^\x00-\x7f]/.test(s) ? Array.from(enc.encode(s), (b) => String.fromCharCode(b)).join('') : s);
export const fromBytes = (s) => (/[\x80-\xff]/.test(s) ? dec.decode(Uint8Array.from(s, (c) => c.charCodeAt(0) & 255)) : s);

export class SyntaxErr extends Error { constructor(line, msg) { super(msg); this.line = line; } }
const KW = new Set('and break do else elseif end false for function if in local nil not or repeat return then true until while'.split(' '));
const OPS = ['...', '..=', '//=', '..', '//', '==', '~=', '<=', '>=', '->', '::', '+=', '-=', '*=', '/=', '%=', '^=', '+', '-', '*', '/', '%', '^', '#', '<', '>', '=', '(', ')', '{', '}', '[', ']', ';', ':', ',', '.', '|', '&', '?', '@'];

function escapes(s, line) {
  let o = ''; for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\\') { o += s[i]; continue; } const c = s[++i]; const m = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', '\\': '\\', '"': '"', "'": "'", '`': '`', '{': '{', '\n': '\n' }[c];
    if (m !== undefined) o += m; else if (c === 'x') { const h = s.substr(i + 1, 2); if (!/^[\da-f]{2}$/i.test(h)) throw new SyntaxErr(line, 'String literal contains malformed escape sequence'); o += String.fromCharCode(parseInt(h, 16)); i += 2; }
    else if (c === 'z') { while (/\s/.test(s[i + 1] || '')) i++; } else if (c === 'u') { const h = /^\{([\da-f]+)\}/i.exec(s.slice(i + 1)); if (!h) throw new SyntaxErr(line, 'String literal contains malformed escape sequence'); o += toBytes(String.fromCodePoint(parseInt(h[1], 16))); i += h[0].length; }
    else if (/\d/.test(c || '')) { const d = /^\d{1,3}/.exec(s.slice(i))[0]; if (+d > 255) throw new SyntaxErr(line, 'String literal contains malformed escape sequence'); o += String.fromCharCode(+d); i += d.length - 1; } else o += c ?? '';
  } return o;
}

export function lex(src, line = 1) {
  const out = []; let i = 0; const n = src.length, put = (t, v, l = line) => out.push({ t, v, line: l }), long = (at) => { const m = /^\[(=*)\[/.exec(src.slice(at, at + 40)); if (!m) return null; const end = src.indexOf(`]${m[1]}]`, at); return { end: end < 0 ? n : end, open: at + m[0].length, len: m[1].length + 2, ok: end >= 0 }; };
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; } if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '-' && src[i + 1] === '-') { const l = src[i + 2] === '[' && long(i + 2); if (l) { if (!l.ok) throw new SyntaxErr(line, 'Unfinished comment'); for (let k = i; k < l.end; k++) if (src[k] === '\n') line++; i = l.end + l.len; } else { while (i < n && src[i] !== '\n') i++; } continue; }
    if (/[A-Za-z_]/.test(c)) { const w = /^\w+/.exec(src.slice(i, i + 200))[0]; put(KW.has(w) ? 'kw' : 'name', w); i += w.length; continue; }
    if (/\d/.test(c) || (c === '.' && /\d/.test(src[i + 1] || ''))) { const m = /^(?:0[xX][\da-fA-F_]+|0[bB][01_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)/.exec(src.slice(i, i + 80))[0], bad = /^\w+/.exec(src.slice(i + m.length, i + m.length + 20)); if (bad) throw new SyntaxErr(line, `Malformed number '${m}${bad[0]}'`); put('num', Number(m.replace(/_/g, ''))); i += m.length; continue; }
    if (c === '"' || c === "'") { let j = i + 1; const l0 = line; while (j < n && src[j] !== c) { if (src[j] === '\\') { if (src[j + 1] === '\n') line++; j += 2; continue; } if (src[j] === '\n') break; j++; } if (src[j] !== c) throw new SyntaxErr(l0, 'Malformed string; did you forget to finish it?'); put('str', escapes(src.slice(i + 1, j), l0), l0); i = j + 1; continue; }
    if (c === '[') { const l = long(i); if (l) { if (!l.ok) throw new SyntaxErr(line, 'Malformed string; did you forget to finish it?'); let s = src.slice(l.open, l.end); put('str', s.replace(/^\r?\n/, '')); for (const x of s) if (x === '\n') line++; i = l.end + l.len; continue; } }
    if (c === '`') {
      const l0 = line, parts = []; let j = i + 1, s = '';
      for (;;) {
        if (j >= n || src[j] === '\n') throw new SyntaxErr(l0, 'Malformed interpolated string; did you forget to add a \'`\'?'); if (src[j] === '\\') { s += src.substr(j, 2); j += 2; continue; } if (src[j] === '`') { j++; break; }
        if (src[j] === '{') { let k = j + 1, d = 1; while (k < n && d) { const x = src[k]; if (x === '"' || x === "'" || x === '`') { k++; while (k < n && src[k] !== x) k += src[k] === '\\' ? 2 : 1; } else if (x === '{') d++; else if (x === '}') d--; else if (x === '\n') break; k++; } if (d) throw new SyntaxErr(l0, "Malformed interpolated string; did you forget to add a '}'?"); const code = src.slice(j + 1, k - 1); if (!code.trim()) throw new SyntaxErr(l0, 'Malformed interpolated string, expected expression inside \'{}\''); parts.push(escapes(s, l0), lex(code, line)); s = ''; j = k; continue; }
        s += src[j++];
      } parts.push(escapes(s, l0)); put('interp', parts, l0); i = j; continue;
    }
    if (c === '!' && src[i + 1] === '=') throw new SyntaxErr(line, "Unexpected '!='; did you mean '~='?");
    const op = OPS.find((o) => src.startsWith(o, i)); if (!op) throw new SyntaxErr(line, `Expected identifier when parsing expression, got '${fromBytes(c)}'`); put('op', op); i += op.length;
  }
  put('eof', '<eof>'); return out;
}

const BIN = { or: [1, 1], and: [2, 2], '<': [3, 3], '>': [3, 3], '<=': [3, 3], '>=': [3, 3], '~=': [3, 3], '==': [3, 3], '..': [5, 4], '+': [6, 6], '-': [6, 6], '*': [7, 7], '/': [7, 7], '//': [7, 7], '%': [7, 7], '^': [10, 9] };
export function parse(src, first = 1) { return tree(lex(src, first)); }
function tree(T) {
  let p = 0; const cur = () => T[p], is = (v) => T[p].v === v && (T[p].t === 'op' || T[p].t === 'kw'), got = () => (T[p].t === 'eof' ? '<eof>' : T[p].t === 'str' ? 'string' : `'${typeof T[p].v === 'object' ? '`' : fromBytes(String(T[p].v))}'`), take = (v) => (is(v) ? (p++, true) : false);
  const need = (v, why = '') => { if (is(v)) return T[p++]; throw new SyntaxErr(cur().line, `Expected '${v}'${why}, got ${got()}`); }, name = (why = '') => { if (cur().t === 'name') return T[p++].v; throw new SyntaxErr(cur().line, `Expected identifier${why}, got ${got()}`); };
  const close = (what, line) => { if (take('end')) return; const at = cur(); throw new SyntaxErr(at.line, `Expected 'end' (to close '${what}' at line ${line}), got ${got()}`); };
  const ends = () => { const c = cur(); return c.t === 'eof' || (c.t === 'kw' && ['end', 'else', 'elseif', 'until'].includes(c.v)); };

  // ---- types: read so that code with them runs, and otherwise left alone
  function simpleType() {
    if (take('nil') || take('true') || take('false')) return; if (cur().t === 'str') { p++; return; } if (take('...')) return type(); if (is('<')) { generics(); return simpleType(); }
    if (take('(')) { while (!is(')')) { if (take('...')) type(); else { if (cur().t === 'name' && T[p + 1].v === ':') p += 2; type(); } if (!take(',')) break; } need(')'); if (take('->')) retType(); return; }
    if (take('{')) { while (!is('}')) { if (cur().t === 'name' && (cur().v === 'read' || cur().v === 'write') && (T[p + 1].t === 'name' || T[p + 1].v === '[')) p++; if (take('[')) { type(); need(']'); need(':'); type(); } else if (cur().t === 'name' && T[p + 1].v === ':') { p += 2; type(); } else type(); if (!take(',') && !take(';')) break; } need('}'); return; }
    const n = name(' when parsing type'); if (n === 'typeof' && take('(')) { expr(); need(')'); return; } while (take('.')) name(); if (take('<')) { while (!is('>')) { type(); if (!take(',')) break; } need('>'); }
  }
  function type() { take('|') || take('&'); simpleType(); for (;;) { if (take('?')) continue; if (take('|') || take('&')) { simpleType(); continue; } break; } }
  const retType = () => type(), generics = () => { need('<'); while (!is('>')) { name(); take('...'); if (take('=')) type(); if (!take(',')) break; } need('>'); };

  // ---- expressions
  function primary() {
    const t = cur(); let e;
    if (t.t === 'name') { p++; e = { k: 'name', n: t.v, line: t.line }; } else if (take('(')) { const x = expr(); if (!is(')')) throw new SyntaxErr(cur().line, `Expected ')' (to close '(' at line ${t.line}), got ${got()}`); p++; e = { k: 'paren', e: x, line: t.line }; } else throw new SyntaxErr(t.line, `Expected identifier when parsing expression, got ${got()}`);
    for (;;) {
      const c = cur(); if (take('.')) e = { k: 'index', o: e, i: { k: 'str', v: name(), line: c.line }, dot: true, line: c.line }; else if (take('[')) { const i = expr(); need(']'); e = { k: 'index', o: e, i, line: c.line }; }
      else if (is(':')) { p++; const m = name(' when parsing method name'); e = { k: 'method', o: e, m, a: args(), line: c.line }; } else if (is('(') || is('{') || c.t === 'str') e = { k: 'call', f: e, a: args(), line: c.line }; else return e;
    }
  }
  function args() { const t = cur(); if (t.t === 'str') { p++; return [{ k: 'str', v: t.v, line: t.line }]; } if (is('{')) return [table()]; if (!is('(')) throw new SyntaxErr(t.line, `Expected '(', '{' or <string> when parsing function call, got ${got()}`); p++; const l = is(')') ? [] : list(); if (!is(')')) throw new SyntaxErr(cur().line, `Expected ')' (to close '(' at line ${t.line}), got ${got()}`); p++; return l; }
  function table() { const t = need('{'), items = []; while (!is('}')) { if (take('[')) { const k = expr(); need(']'); need('='); items.push([k, expr()]); } else if (cur().t === 'name' && T[p + 1].t === 'op' && T[p + 1].v === '=') { const k = { k: 'str', v: name(), line: cur().line }; p++; items.push([k, expr()]); } else items.push([null, expr()]); if (!take(',') && !take(';')) break; } if (!is('}')) throw new SyntaxErr(cur().line, `Expected '}' (to close '{' at line ${t.line}), got ${got()}`); p++; return { k: 'table', items, line: t.line }; }
  function func(line, nm, self) {
    if (is('<')) generics(); need('('); const ps = self ? ['self'] : []; let va = false; while (!is(')')) { if (take('...')) { va = true; if (take(':')) type(); break; } ps.push(name(' when parsing function parameter')); if (take(':')) type(); if (!take(',')) break; } need(')'); if (take(':') || take('->')) retType(); const b = block(); close('function', line); return { k: 'func', ps, va, b, nm, line };
  }
  function simple() {
    const t = cur(); if (t.t === 'num' || t.t === 'str') { p++; return { k: t.t, v: t.v, line: t.line }; } if (t.t === 'interp') { p++; return { k: 'interp', parts: t.v.map((x) => (typeof x === 'string' ? x : tree.expr(x))), line: t.line }; }
    if (take('nil')) return { k: 'nil', line: t.line }; if (take('true')) return { k: 'bool', v: true, line: t.line }; if (take('false')) return { k: 'bool', v: false, line: t.line }; if (take('...')) return { k: 'dots', line: t.line }; if (is('{')) return table(); if (take('function')) return func(t.line, '');
    if (take('if')) { const c = expr(); need('then', ' when parsing if then else expression'); const a = expr(); let b; if (is('elseif')) { T[p] = { ...T[p], v: 'if' }; b = simple(); } else { need('else', ' when parsing if then else expression'); b = expr(); } return { k: 'ifx', c, a, b, line: t.line }; } return primary();
  }
  function expr(min = 0) {
    const t = cur(); let l; if (is('not') || is('-') || is('#')) { p++; l = { k: 'un', op: t.v, e: expr(8), line: t.line }; } else l = simple(); while (take('::')) { type(); l = { k: 'paren', e: l, cast: true, line: t.line }; }
    for (;;) { const o = cur(), b = (o.t === 'op' || o.t === 'kw') && BIN[o.v]; if (!b || b[0] <= min) return l; p++; const r = expr(b[1]); l = { k: 'bin', op: o.v, l, r, line: o.line }; }
  }
  const list = () => { const l = [expr()]; while (take(',')) l.push(expr()); return l; };

  // ---- statements
  function block() { const l = []; while (!ends()) { const line = cur().line; if (take(';')) continue; if (take('return')) { l.push({ k: 'return', l: ends() || is(';') ? [] : list(), line }); take(';'); if (!ends()) throw new SyntaxErr(cur().line, `Expected 'end' or <eof> after 'return', got ${got()}`); break; } l.push(stat()); } return l; }
  function stat() {
    const t = cur(), line = t.line;
    if (take('@')) { name(); return stat(); }
    if (take('if')) { const arms = []; let other = null; let c = expr(); need('then', ' when parsing if statement'); arms.push([c, block()]); for (;;) { if (take('elseif')) { c = expr(); need('then', ' when parsing if statement'); arms.push([c, block()]); } else if (take('else')) { other = block(); close('else', line); break; } else { close('then', line); break; } } return { k: 'if', arms, other, line }; }
    if (take('while')) { const c = expr(); need('do', ' when parsing while loop'); const b = block(); close('do', line); return { k: 'while', c, b, line }; }
    if (take('repeat')) { const b = block(); if (!take('until')) throw new SyntaxErr(cur().line, `Expected 'until' (to close 'repeat' at line ${line}), got ${got()}`); return { k: 'repeat', b, c: expr(), line }; }
    if (take('do')) { const b = block(); close('do', line); return { k: 'do', b, line }; }
    if (take('for')) {
      const ns = [name(' when parsing for loop')]; if (take(':')) type(); if (take('=')) { const a = expr(); need(',', ' when parsing index range'); const z = expr(), s = take(',') ? expr() : null; need('do', ' when parsing for loop'); const b = block(); close('do', line); return { k: 'fornum', n: ns[0], a, z, s, b, line }; }
      while (take(',')) { ns.push(name(' when parsing for loop')); if (take(':')) type(); } need('in', ' when parsing for loop'); const l = list(); need('do', ' when parsing for loop'); const b = block(); close('do', line); return { k: 'forin', ns, l, b, line };
    }
    if (take('function')) { let e = { k: 'name', n: name(' when parsing function name'), line }, full = e.n, self = false; while (is('.') || is(':')) { self = T[p++].v === ':'; const m = name(); full += (self ? ':' : '.') + m; e = { k: 'index', o: e, i: { k: 'str', v: m, line }, dot: true, line }; if (self) break; } return { k: 'assign', t: [e], v: [func(line, full, self)], fn: true, line }; }
    if (take('local')) { if (take('function')) { const n = name(' when parsing function name'); return { k: 'localfn', n, f: func(line, n), line }; } const ns = []; do { ns.push(name(' when parsing variable name')); if (take(':')) type(); if (take('<')) { name(); need('>'); } } while (take(',')); return { k: 'local', ns, v: take('=') ? list() : [], line }; }
    if (take('break')) return { k: 'break', line };
    if (t.t === 'name' && t.v === 'continue' && !(T[p + 1].t === 'op' && ['=', '.', '(', '[', ':', ',', '+=', '-='].includes(T[p + 1].v))) { p++; return { k: 'continue', line }; }
    if (t.t === 'name' && (t.v === 'type' || (t.v === 'export' && T[p + 1].v === 'type')) && T[p + (t.v === 'export' ? 2 : 1)].t === 'name') { p += t.v === 'export' ? 2 : 1; name(); if (is('<')) generics(); need('='); type(); return { k: 'type', line }; }
    const e = primary(); if (is('=') || is(',')) { const l = [e]; while (take(',')) l.push(primary()); if (l.some((x) => x.k !== 'name' && x.k !== 'index')) throw new SyntaxErr(line, 'Assigned expression must be a variable or a field'); need('='); return { k: 'assign', t: l, v: list(), line }; }
    const o = cur(); if (o.t === 'op' && /^(\+|-|\*|\/|\/\/|%|\^|\.\.)=$/.test(o.v)) { p++; if (e.k !== 'name' && e.k !== 'index') throw new SyntaxErr(line, 'Assigned expression must be a variable or a field'); return { k: 'comp', t: e, op: o.v.slice(0, -1), v: expr(), line }; }
    if (e.k !== 'call' && e.k !== 'method') throw new SyntaxErr(line, 'Incomplete statement: expected assignment or a function call'); return { k: 'call', e, line };
  }
  if (tree.only) { tree.only = false; const e = expr(); if (cur().t !== 'eof') throw new SyntaxErr(cur().line, `Malformed interpolated string, got ${got()}`); return e; }
  const b = block(); if (cur().t !== 'eof') throw new SyntaxErr(cur().line, `Expected <eof>, got ${got()}`); return b;
}
tree.only = false; tree.expr = (tokens) => { tree.only = true; return tree(tokens); };
