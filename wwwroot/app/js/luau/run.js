// Runs Luau for the lessons: the language, its libraries, coroutines and the task scheduler, written from scratch and
// small enough to read. It runs in a worker (worker.js). The pretend Roblox game is in game.js. Types are read, not checked.
import { noise } from './noise.js';
import { parse, toBytes, fromBytes, SyntaxErr } from './parse.js';
import { gameFor } from './game.js';

export class LuaErr extends Error { constructor(v, extra) { super(typeof v === 'string' ? v : 'error'); this.v = v; this.extra = extra; } }
class Stop extends Error {}
export class T { // a table: a list part, and everything else
  constructor(a = []) { this.a = a; this.h = new Map(); this.mt = null; this.ro = false; this.id = 0; }
  get(k) { if (typeof k === 'number' && k >= 1 && k <= this.a.length && Number.isInteger(k)) return this.a[k - 1]; return this.h.get(k); }
  set(k, v) {
    if (this.ro) throw new LuaErr('attempt to modify a readonly table'); if (k === undefined) throw new LuaErr('table index is nil'); if (k !== k) throw new LuaErr('table index is NaN');
    const a = this.a, n = a.length; if (typeof k === 'number' && Number.isInteger(k) && k >= 1) { if (k <= n) { if (v === undefined && k === n) { a.pop(); while (a.length && a[a.length - 1] === undefined) a.pop(); } else a[k - 1] = v; return; } if (k === n + 1) { if (v === undefined) { this.h.delete(k); return; } a.push(v); this.h.delete(k); if (this.h.size) while (this.h.has(a.length + 1)) { const q = a.length + 1; a.push(this.h.get(q)); this.h.delete(q); } return; } }
    if (v === undefined) this.h.delete(k); else this.h.set(k, v);
  }
  next(k) {
    const a = this.a; let i = 0; if (k !== undefined) { if (typeof k === 'number' && Number.isInteger(k) && k >= 1 && k <= a.length) i = k; else i = a.length; } for (; i < a.length; i++) if (a[i] !== undefined) return [i + 1, a[i]];
    if (k !== undefined && this.it && this.it.k === k) { const r = this.it.g.next(); if (r.done) return [undefined]; this.it.k = r.value[0]; return r.value; }
    const g = this.h.entries(); if (k !== undefined && !(typeof k === 'number' && Number.isInteger(k) && k >= 1 && k <= a.length)) { let r; do r = g.next(); while (!r.done && r.value[0] !== k); if (r.done) return [undefined]; } const r = g.next(); if (r.done) return [undefined]; this.it = { k: r.value[0], g }; return r.value;
  }
}
class F { constructor(d, s) { this.d = d; this.s = s; this.id = 0; } }
class Scope { constructor(p) { this.v = new Map(); this.p = p; } }
class Thread { constructor(g, client) { this.g = g; this.st = 'suspended'; this.stack = []; this.client = client; this.id = 0; } }
export const num = (n) => { if (n !== n) return 'nan'; if (n === Infinity) return 'inf'; if (n === -Infinity) return '-inf'; if (Object.is(n, -0)) return '-0'; const s = String(n); return s.replace(/e([+-])(\d)$/, 'e$10$2'); };
const BRK = { b: 1 }, CNT = { c: 1 }, OPN = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '//': 'idiv', '%': 'mod', '^': 'pow' };

export function make({ print, files, fast = false, limit = 2500, total = 30, paint = null } = {}) {
  const R = { line: 0, ops: 0, t0: 0, th: null, now: 0, ids: 1, G: new T(), queue: [], lib: {}, unknown: new Set(), print, fast };
  const E = (msg, line = R.line, extra) => new LuaErr(`${R.chunk || 'Script'}:${line}: ${msg}`, extra), clock = () => performance.now();
  R.err = (msg, extra) => E(msg, R.line, extra);
  const tick = () => { if (((++R.ops) & 1023) === 0 && clock() - R.t0 > limit) throw new Stop('Script timeout: exhausted allowed execution time'); };
  const type = (v) => (v === undefined ? 'nil' : typeof v === 'number' ? 'number' : typeof v === 'string' ? 'string' : typeof v === 'boolean' ? 'boolean' : v instanceof T ? 'table' : v instanceof F || typeof v === 'function' ? 'function' : v instanceof Thread ? 'thread' : 'userdata');
  const typeOf = (v) => { const t = type(v); return t === 'userdata' ? v.type : t; }, truthy = (v) => v !== undefined && v !== false; R.type = type; R.typeOf = typeOf;
  const mm = (v, n) => { const m = v instanceof T ? v.mt : typeof v === 'string' ? null : v && v.mt; return m ? m.get(n) : undefined; };
  function sync(fn, args) { const g = call(fn, args, R.line), r = g.next(); if (!r.done) throw E('attempt to yield across metamethod/C-call boundary'); return r.value; } R.sync = sync;

  function index(o, k, line, what) {
    if (o instanceof T) { const v = o.get(k); if (v !== undefined || !o.mt) return v; const m = o.mt.get('__index'); if (m === undefined) return undefined; if (m instanceof T) return index(m, k, line); return sync(m, [o, k])[0]; }
    if (typeof o === 'string') { const v = R.lib.string.get(k); if (v === undefined) throw E(`attempt to index string with '${str(k)}'`, line); return v; }
    if (o !== undefined && o !== null && typeof o === 'object' && o.idx) { R.line = line; return o.idx(k, R); }
    throw E(`attempt to index ${typeOf(o)} with ${typeof k === 'string' ? `'${k}'` : typeOf(k)}`, line, { what });
  }
  function setIndex(o, k, v, line, what) {
    R.line = line; if (o instanceof T) { if (o.mt && o.get(k) === undefined) { const m = o.mt.get('__newindex'); if (m !== undefined) { if (m instanceof T) setIndex(m, k, v, line); else sync(m, [o, k, v]); return; } } try { o.set(k, v); } catch (e) { throw E(e.v || e.message, line); } return; }
    if (o !== undefined && typeof o === 'object' && o.nidx) { o.nidx(k, v, R); return; } throw E(`attempt to index ${typeOf(o)} with ${typeof k === 'string' ? `'${k}'` : typeOf(k)}`, line, { what });
  }
  R.index = index; R.setIndex = setIndex;
  function str(v) { switch (typeof v) { case 'string': return v; case 'number': return num(v); case 'boolean': return String(v); case 'undefined': return 'nil'; } const m = mm(v, '__tostring'); if (m !== undefined) { const s = sync(m, [v])[0]; if (typeof s !== 'string') throw E("'__tostring' must return a string"); return s; } if (v.str) return v.str(); return `${typeOf(v)}: 0x${(v.id ||= (R.ids++ * 0x40) + 0x1a2b3c0040).toString(16).padStart(16, '0')}`; }
  R.str = str; const toNum = (v) => { if (typeof v === 'number') return v; if (typeof v === 'string') { const s = v.trim(); if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return Number(s); if (/^[+-]?0x[\da-f]+$/i.test(s)) return s[0] === '-' ? -parseInt(s.slice(1), 16) : parseInt(s, 16); } return undefined; }; R.toNum = toNum;
  const ARITH = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '//': (a, b) => Math.floor(a / b), '%': (a, b) => { if (b === Infinity && a >= 0) return a; const m = a % b; return m && (m < 0) !== (b < 0) ? m + b : m; }, '^': (a, b) => a ** b };
  function bin(op, a, b, line, names) {
    if (op in ARITH) {
      if (typeof a === 'number' && typeof b === 'number') return ARITH[op](a, b); R.line = line; const n = OPN[op], m = mm(a, '__' + n) ?? mm(b, '__' + n); if (m !== undefined) return sync(m, [a, b])[0]; const u = (a && a.op) || (b && b.op); if (u) { const r = u(op, a, b); if (r !== undefined) return r; }
      const x = toNum(a), y = toNum(b); if (x !== undefined && y !== undefined) return ARITH[op](x, y); throw E(`attempt to perform arithmetic (${n}) on ${typeOf(a) === typeOf(b) ? typeOf(a) : `${typeOf(a)} and ${typeOf(b)}`}`, line, { names, vals: [a, b] });
    }
    if (op === '..') { const ok = (v) => typeof v === 'string' || typeof v === 'number'; if (ok(a) && ok(b)) return str(a) + str(b); R.line = line; const m = mm(a, '__concat') ?? mm(b, '__concat'); if (m !== undefined) return sync(m, [a, b])[0]; throw E(`attempt to concatenate ${typeOf(a)} with ${typeOf(b)}`, line, { names, vals: [a, b] }); }
    if (op === '==' || op === '~=') { let e = a === b; if (!e && a instanceof T && b instanceof T) { const m = mm(a, '__eq'); if (m !== undefined && m === mm(b, '__eq')) e = truthy(sync(m, [a, b])[0]); } else if (!e && a && b && a.eq) e = a.eq(b); return op === '==' ? e : !e; }
    if (op === '>') return less(b, a, '<', line, a, b); if (op === '>=') return less(b, a, '<=', line, a, b); return less(a, b, op, line, a, b);
  }
  function less(a, b, op, line) { if (typeof a === typeof b && (typeof a === 'number' || typeof a === 'string')) return op === '<' ? a < b : a <= b; const m = mm(a, op === '<' ? '__lt' : '__le'); if (m !== undefined && a instanceof T && b instanceof T) return truthy(sync(m, [a, b])[0]); throw E(`attempt to compare ${typeOf(a)} ${op} ${typeOf(b)}`, line); }
  function len(v, line) { if (typeof v === 'string') return v.length; if (v instanceof T) { const m = mm(v, '__len'); return m !== undefined ? sync(m, [v])[0] : v.a.length; } throw E(`attempt to get length of a ${typeOf(v)} value`, line); }
  R.len = len; R.bin = bin;

  function* call(fn, args, line, what) {
    R.line = line; tick();
    if (fn instanceof F) {
      const d = fn.d, s = new Scope(fn.s), ps = d.ps, st = R.th.stack; for (let i = 0; i < ps.length; i++) s.v.set(ps[i], args[i]); if (d.va) s.va = args.slice(ps.length);
      if (st.length > 900) throw E('stack overflow', line); st.push(line); const was = R.chunk, th = R.th; R.chunk = d.chunk; try { const r = d.b.g ? yield* d.b.f(s) : d.b.f(s); return r && r.r ? r.r : []; } finally { th.stack.pop(); R.chunk = was; }
    }
    if (typeof fn === 'function') { const r = fn(args, R); return r === undefined ? [] : Array.isArray(r) ? r : typeof r.next === 'function' && !(r instanceof T) ? (yield* r) || [] : r; }
    const m = mm(fn, '__call'); if (m !== undefined) return yield* call(m, [fn, ...args], line); throw E(`attempt to call a ${typeOf(fn)} value`, line, { what });
  }
  R.call = call;

  // ---- the tree becomes small functions: { g: may wait, f }. Only those with a call in them pay for being able to wait.
  const said = (n) => (!n ? '' : n.k === 'name' ? n.n : n.k === 'index' && n.dot ? `${said(n.o)}.${n.i.v}` : n.k === 'method' ? `${said(n.o)}:${n.m}` : n.k === 'call' ? said(n.f) + '()' : '');
  const one = (n) => {
    const line = n.line;
    switch (n.k) {
      case 'nil': return { f: () => undefined }; case 'num': case 'str': case 'bool': { const v = n.v; return { f: () => v }; }
      case 'dots': return { f: (s) => va(s, line)[0] }; case 'paren': return one(n.e);
      case 'name': { const nm = n.n; return { f: (s) => { for (let x = s; x; x = x.p) if (x.v.has(nm)) return x.v.get(nm); const v = R.G.get(nm); if (v === undefined && R.unknown.has(nm)) throw E(`${nm} isn't part of this practice runner. It works in Roblox Studio.`, line); return v; } }; }
      case 'func': { const d = { ps: n.ps, va: n.va, nm: n.nm, line, chunk: R.chunk, b: null }; d.b = block(n.b); return { f: (s) => new F(d, s) }; }
      case 'index': { const o = one(n.o), i = one(n.i), w = said(n.o); if (o.g || i.g) return { g: true, *f(s) { const a = o.g ? yield* o.f(s) : o.f(s), b = i.g ? yield* i.f(s) : i.f(s); return index(a, b, line, w); } }; return { f: (s) => index(o.f(s), i.f(s), line, w) }; }
      case 'un': { const e = one(n.e), w = [said(n.e)], go = (v) => { if (n.op === 'not') return !truthy(v); if (n.op === '#') return len(v, line); if (typeof v === 'number') return -v; R.line = line; const m = mm(v, '__unm'); if (m !== undefined) return sync(m, [v])[0]; if (v && v.op) { const r = v.op('*', v, -1); if (r !== undefined) return r; } const x = toNum(v); if (x !== undefined) return -x; throw E(`attempt to perform arithmetic (unm) on ${typeOf(v)}`, line, { names: w, vals: [v] }); }; return e.g ? { g: true, *f(s) { return go(yield* e.f(s)); } } : { f: (s) => go(e.f(s)) }; }
      case 'bin': {
        const a = one(n.l), b = one(n.r), op = n.op, w = [said(n.l), said(n.r)], g = a.g || b.g; if (op === 'and' || op === 'or') { const and = op === 'and'; if (!g) return { f: (s) => { const x = a.f(s); return truthy(x) === and ? b.f(s) : x; } }; return { g: true, *f(s) { const x = a.g ? yield* a.f(s) : a.f(s); return truthy(x) === and ? (b.g ? yield* b.f(s) : b.f(s)) : x; } }; }
        if (!g) return { f: (s) => bin(op, a.f(s), b.f(s), line, w) }; return { g: true, *f(s) { const x = a.g ? yield* a.f(s) : a.f(s), y = b.g ? yield* b.f(s) : b.f(s); return bin(op, x, y, line, w); } };
      }
      case 'ifx': { const c = one(n.c), a = one(n.a), b = one(n.b); if (!c.g && !a.g && !b.g) return { f: (s) => (truthy(c.f(s)) ? a.f(s) : b.f(s)) }; return { g: true, *f(s) { const x = truthy(c.g ? yield* c.f(s) : c.f(s)) ? a : b; return x.g ? yield* x.f(s) : x.f(s); } }; }
      case 'interp': { const ps = n.parts.map((x) => (typeof x === 'string' ? x : one(x))), g = ps.some((x) => x.g); if (!g) return { f: (s) => { let o = ''; for (const x of ps) o += typeof x === 'string' ? x : str(x.f(s)); return o; } }; return { g: true, *f(s) { let o = ''; for (const x of ps) o += typeof x === 'string' ? x : str(x.g ? yield* x.f(s) : x.f(s)); return o; } }; }
      case 'table': {
        const it = n.items.map(([k, v], i) => [k && one(k), !k && i === n.items.length - 1 && open(v) ? { m: many([v]) } : one(v)]), g = it.some(([k, v]) => (k && k.g) || v.g || v.m?.g);
        const put = (t, k, v) => { if (k === undefined) throw E('table index is nil', line); t.set(k, v); };
        if (!g) return { f: (s) => { const t = new T(); let i = 1; for (const [k, v] of it) { if (k) put(t, k.f(s), v.f(s)); else if (v.m) for (const x of v.m.f(s)) t.set(i++, x); else t.set(i++, v.f(s)); } return t; } };
        return { g: true, *f(s) { const t = new T(); let i = 1; for (const [k, v] of it) { if (k) { const kk = k.g ? yield* k.f(s) : k.f(s); put(t, kk, v.g ? yield* v.f(s) : v.f(s)); } else if (v.m) for (const x of v.m.g ? yield* v.m.f(s) : v.m.f(s)) t.set(i++, x); else t.set(i++, v.g ? yield* v.f(s) : v.f(s)); } return t; } };
      }
      case 'call': case 'method': { const m = multi(n); return { g: true, *f(s) { return (yield* m.f(s))[0]; } }; }
    } throw new Error('expression ' + n.k);
  };
  const va = (s, line) => { for (let x = s; x; x = x.p) if (x.va) return x.va; return []; };
  const open = (n) => n.k === 'call' || n.k === 'method' || n.k === 'dots';
  function multi(n) {
    const line = n.line; if (n.k === 'dots') return { f: (s) => va(s, line) };
    if (n.k === 'call') { const fn = one(n.f), a = many(n.a), w = said(n.f); return { g: true, *f(s) { const f = fn.g ? yield* fn.f(s) : fn.f(s), args = a.g ? yield* a.f(s) : a.f(s); return yield* call(f, args, line, w); } }; }
    const o = one(n.o), a = many(n.a), w = said(n.o), m = n.m; return { g: true, *f(s) { const self = o.g ? yield* o.f(s) : o.f(s); const f = index(self, m, line, w); if (f === undefined) throw E(`attempt to call missing method '${m}' of ${typeOf(self)}`, line, { what: `${w}:${m}` }); const args = a.g ? yield* a.f(s) : a.f(s); return yield* call(f, [self, ...args], line, `${w}:${m}`); } };
  }
  function many(l) { // a list of values; the last one may give several
    if (!l.length) return { f: () => [] }; const z = l[l.length - 1], tail = open(z) ? multi(z) : null, hs = (tail ? l.slice(0, -1) : l).map(one), g = hs.some((x) => x.g) || tail?.g;
    if (!g) return { f: (s) => { const o = []; for (const x of hs) o.push(x.f(s)); if (tail) for (const v of tail.f(s)) o.push(v); return o; } }; return { g: true, *f(s) { const o = []; for (const x of hs) o.push(x.g ? yield* x.f(s) : x.f(s)); if (tail) for (const v of tail.g ? yield* tail.f(s) : tail.f(s)) o.push(v); return o; } };
  }
  function block(l) { const c = l.map(stat).filter(Boolean), g = c.some((x) => x.g); if (!g) return { f: (s) => { for (const x of c) { const r = x.f(s); if (r) return r; } } }; return { g: true, *f(s) { for (const x of c) { const r = x.g ? yield* x.f(s) : x.f(s); if (r) return r; } } }; }
  function target(t) {
    if (t.k === 'name') { const n = t.n; return { get: one(t), set: (s, v) => { for (let x = s; x; x = x.p) if (x.v.has(n)) { x.v.set(n, v); return; } R.G.set(n, v); } }; }
    const o = one(t.o), i = one(t.i), line = t.line, w = said(t.o); return { ref: { g: o.g || i.g, f: o.g || i.g ? function* (s) { return [o.g ? yield* o.f(s) : o.f(s), i.g ? yield* i.f(s) : i.f(s)]; } : (s) => [o.f(s), i.f(s)] }, put: (r, v) => setIndex(r[0], r[1], v, line, w), read: (r) => index(r[0], r[1], line, w) };
  }
  function stat(n) {
    const line = n.line;
    switch (n.k) {
      case 'type': return null; case 'break': return { f: () => BRK }; case 'continue': return { f: () => CNT };
      case 'local': { const v = many(n.v), ns = n.ns, put = (s, l) => { for (let i = 0; i < ns.length; i++) s.v.set(ns[i], l[i]); }; return v.g ? { g: true, *f(s) { put(s, yield* v.f(s)); } } : { f: (s) => put(s, v.f(s)) }; }
      case 'localfn': { const e = one(n.f); return { f: (s) => { s.v.set(n.n, undefined); s.v.set(n.n, e.f(s)); } }; }
      case 'assign': {
        const ts = n.t.map(target), v = many(n.v), g = v.g || ts.some((t) => t.ref?.g), done = (s, rs, l) => { for (let i = 0; i < ts.length; i++) ts[i].put ? ts[i].put(rs[i], l[i]) : ts[i].set(s, l[i]); };
        if (!g) return { f: (s) => { const rs = ts.map((t) => t.ref && t.ref.f(s)); done(s, rs, v.f(s)); } }; return { g: true, *f(s) { const rs = []; for (const t of ts) rs.push(t.ref ? (t.ref.g ? yield* t.ref.f(s) : t.ref.f(s)) : null); done(s, rs, v.g ? yield* v.f(s) : v.f(s)); } };
      }
      case 'comp': { const t = target(n.t), v = one(n.v), w = [said(n.t), said(n.v)]; return { g: true, *f(s) { const r = t.ref ? (t.ref.g ? yield* t.ref.f(s) : t.ref.f(s)) : null, a = r ? t.read(r) : t.get.f(s), x = bin(n.op, a, v.g ? yield* v.f(s) : v.f(s), line, w); if (r) t.put(r, x); else t.set(s, x); } }; }
      case 'call': { const m = multi(n.e); return { g: true, *f(s) { yield* m.f(s); } }; }
      case 'do': { const b = block(n.b); return b.g ? { g: true, *f(s) { return yield* b.f(new Scope(s)); } } : { f: (s) => b.f(new Scope(s)) }; }
      case 'return': { const v = many(n.l); return v.g ? { g: true, *f(s) { return { r: yield* v.f(s) }; } } : { f: (s) => ({ r: v.f(s) }) }; }
      case 'if': { const arms = n.arms.map(([c, b]) => [one(c), block(b)]), other = n.other && block(n.other), g = arms.some(([c, b]) => c.g || b.g) || other?.g; if (!g) return { f: (s) => { for (const [c, b] of arms) if (truthy(c.f(s))) return b.f(new Scope(s)); return other ? other.f(new Scope(s)) : undefined; } }; return { g: true, *f(s) { for (const [c, b] of arms) if (truthy(c.g ? yield* c.f(s) : c.f(s))) return b.g ? yield* b.f(new Scope(s)) : b.f(new Scope(s)); if (other) return other.g ? yield* other.f(new Scope(s)) : other.f(new Scope(s)); } }; }
      case 'while': { const c = one(n.c), b = block(n.b); return { g: true, *f(s) { while (truthy(c.g ? yield* c.f(s) : c.f(s))) { R.line = line; tick(); const x = new Scope(s), r = b.g ? yield* b.f(x) : b.f(x); if (r) { if (r === BRK) break; if (r !== CNT) return r; } } } }; }
      case 'repeat': { const c = one(n.c), b = block(n.b); return { g: true, *f(s) { for (;;) { R.line = line; tick(); const x = new Scope(s), r = b.g ? yield* b.f(x) : b.f(x); if (r) { if (r === BRK) break; if (r !== CNT) return r; } if (truthy(c.g ? yield* c.f(x) : c.f(x))) break; } } }; }
      case 'fornum': {
        const l = many([n.a, n.z, ...(n.s ? [n.s] : [])].map((x) => ({ k: 'paren', e: x, line: x.line }))), b = block(n.b), nm = n.n; return { g: true, *f(s) { const [a0, z0, s0 = 1] = l.g ? yield* l.f(s) : l.f(s), [a, z, st] = [[a0, 'initial'], [z0, 'limit'], [s0, 'step']].map(([v, w]) => { const x = toNum(v); if (x === undefined) throw E(`invalid 'for' ${w === 'initial' ? 'initial value' : w} (number expected, got ${typeOf(v)})`, line); return x; });
          for (let i = a; st > 0 ? i <= z : i >= z; i += st) { R.line = line; tick(); const x = new Scope(s); x.v.set(nm, i); const r = b.g ? yield* b.f(x) : b.f(x); if (r) { if (r === BRK) break; if (r !== CNT) return r; } if (st === 0) throw new Stop('Script timeout: exhausted allowed execution time'); } } };
      }
      case 'forin': {
        const l = many(n.l), b = block(n.b), ns = n.ns, w = said(n.l[0]); return { g: true, *f(s) {
          let [f, st, c] = l.g ? yield* l.f(s) : l.f(s); R.line = line; const it = mm(f, '__iter'); if (it !== undefined) [f, st, c] = yield* call(it, [f], line); if (f instanceof T && mm(f, '__call') === undefined) { st = f; f = R.next; c = undefined; } else if (!(f instanceof F) && typeof f !== 'function' && !(f instanceof T)) throw E(`attempt to iterate over a ${typeOf(f)} value`, line, { what: w });
          for (;;) { R.line = line; tick(); const v = f === R.next ? st.next(c) : yield* call(f, [st, c], line); if (v[0] === undefined) return; c = v[0]; const x = new Scope(s); for (let i = 0; i < ns.length; i++) x.v.set(ns[i], v[i]); const r = b.g ? yield* b.f(x) : b.f(x); if (r) { if (r === BRK) return; if (r !== CNT) return r; } }
        } };
      }
    } throw new Error('statement ' + n.k);
  }

  // ---- threads and time. A thread stops with { wait } or, inside a coroutine, with { yield }.
  R.thread = (g, client = R.th?.client) => new Thread(g, client);
  R.step = (th, v, bad) => { const was = R.th, chunk = R.chunk; R.th = th; if (th.chunk) R.chunk = th.chunk; th.st = 'running'; if (was) was.st = 'normal'; try { const r = bad ? th.g.throw(bad) : th.g.next(v); th.st = r.done ? 'dead' : 'suspended'; return r; } catch (e) { th.st = 'dead'; if (e instanceof RangeError) throw E('stack overflow'); throw e; } finally { th.chunk = R.chunk; R.th = was; R.chunk = chunk; if (was) was.st = 'running'; } };
  R.at = (t, th, v) => { const x = { t: R.now + Math.max(0, t), n: R.ids++, th, v, from: R.now }; const q = R.queue; let i = q.length; while (i && (q[i - 1].t > x.t || (q[i - 1].t === x.t && q[i - 1].n > x.n))) i--; q.splice(i, 0, x); return x; };
  R.go = (th, v) => { if (th.st === 'dead') return; let r; try { r = R.step(th, v); } catch (e) { if (e instanceof Stop) { print('err', `${R.chunk || 'Script'}:${R.line}: ${e.message}`, R.line, { stop: true }); R.halted = true; return; } if (!(e instanceof LuaErr)) throw e; fail(e); return; } if (!r.done) hold(th, r.value); };
  const hold = (th, y) => { if (y && y.wait !== undefined) R.at(y.wait, th, y.give); /* a plain yield: somebody else holds on to it */ };
  R.fast = fast; R.hold = hold; const fail = (e) => { const m = typeof e.v === 'string' ? e.v : e.v === undefined ? 'nil' : str(e.v), l = /^[^:\n]*:(\d+): /.exec(m); print('err', m, l ? +l[1] : R.line, e.extra); }; R.fail = fail;
  R.spawn = (fn, args, client) => { const th = fn instanceof Thread ? fn : R.thread(null, client); if (!(fn instanceof Thread)) th.g = call(fn, args, R.line); return th; };
  R.Thread = Thread; R.F = F; R.Stop = Stop; R.isFn = (v) => v instanceof F || typeof v === 'function';
  libs(R, { E, call, str, toNum, truthy, mm, typeOf, type, len, bin });
  const game = gameFor(R);

  // A source may hold several scripts, each behind a line such as "-- FILE: Shop (ModuleScript)". Line numbers stay as you see them.
  R.load = (src, chunk, line = 1) => { const was = R.chunk; R.chunk = chunk; try { return block(parse(src, line)); } catch (e) { if (e instanceof SyntaxErr) throw new LuaErr(`${chunk}:${e.line}: ${fromBytes(e.message)}`, { syntax: true }); if (e instanceof RangeError) throw new LuaErr(`${chunk}:1: The code is nested too deeply`); throw e; } finally { R.chunk = was; } };
  R.scope = () => new Scope(null);
  const main = (b, s, chunk) => (function* () { const was = R.chunk; R.chunk = chunk; const r = b.g ? yield* b.f(s) : b.f(s); R.chunk = was; return r && r.r ? r.r : []; })(); R.main = main;
  // The screen, when it changed: often enough to look smooth, and always at the end.
  let drew = -1, drawn = 0; const draw = (now) => { if (!paint || drew === game.changes() || (!now && (fast || clock() - drawn < 28)) || !(game.screens().length || drew >= 0)) return; drew = game.changes(); drawn = clock(); paint(game.shot()); };
  async function idle(until = Infinity) { let shown = clock(); while (R.queue.length && !R.halted) { const x = R.queue[0]; if (x.t > until) break; if (x.t > total) { print('note', `Stopped after ${total} seconds. In a real game it would go on.`); R.halted = true; break; } if (x.t > R.now) { if (!fast) { const left = (x.t - R.now) * 1000 - (clock() - shown); if (left > 1) await new Promise((ok) => setTimeout(ok, left)); } R.now = x.t; shown = clock(); } R.queue.shift(); if (x.off || x.th.st === 'dead') continue; R.t0 = clock(); R.go(x.th, typeof x.v === 'function' ? x.v(R.now - x.from) : x.v); draw(); } if (until !== Infinity && until > R.now && !R.halted) { const left = (until - R.now) * 1000 - (clock() - shown); if (!fast && left > 1) await new Promise((ok) => setTimeout(ok, left)); R.now = until; } }
  return { R, game, idle, async run(source, { after = '', check = '', auto = true } = {}) {
    const src = toBytes(source.replace(/\r\n?/g, '\n')), parts = split(src), out = { ok: true }, scopes = []; let first = null;
    try { for (const p of parts) p.b = p.kind === 'ModuleScript' ? null : R.load(p.src, p.name, p.line); for (const p of parts) if (p.kind === 'ModuleScript') game.module(p.name, p.src, p.line); } catch (e) { if (!(e instanceof LuaErr)) throw e; fail(e); return { ok: false, tree: [] }; }
    if (parts.length === 1 && !/^--\s*FILE:/m.test(src) && /LocalPlayer|PlayerGui/.test(src)) parts[0].kind = 'LocalScript'; if (parts.some((p) => p.kind === 'LocalScript')) game.local(); game.scripts(parts);
    for (const p of [...parts.filter((x) => x.kind === 'Script'), ...parts.filter((x) => x.kind === 'LocalScript')]) { const s = new Scope(null); s.v.set('script', game.scriptOf(p)); first ||= s; scopes.push(s); R.at(0, R.thread(main(p.b, s, p.name), p.kind === 'LocalScript')); }
    await idle(0); if (after && !R.halted) R.at(0, R.thread(main(R.load(toBytes(after), 'Game'), new Scope(first), 'Game'), false)); else if (auto && !R.halted) await game.live(idle);
    // Somebody is looking at a screen: it stays, and can be used, until it is stopped.
    while (!fast && !after && !R.halted && (R.queue.length || game.screens().length)) { if (game.screens().length) total = 1200; draw(); await idle(R.now + 0.02); }
    await idle(); if (!R.halted) { game.bye(); await idle(); }
    if (check) { R.halted = false; R.queue = []; R.t0 = clock(); const s = new Scope(first); s.v.set('OUT', toBytes(out.text = R.said.join('\n'))); s.v.set('SRC', src); try { const th = R.thread(main(R.load(toBytes(check), 'Check'), s, 'Check'), false); let r = R.step(th), n = 0; while (!r.done && n++ < 100) r = R.step(th); out.pass = true; } catch (e) { if (e instanceof Stop) { out.pass = false; out.why = 'It never finishes.'; } else if (e instanceof LuaErr) { out.pass = false; out.why = fromBytes(typeof e.v === 'string' ? e.v.replace(/^Check:\d+: /, '') : 'Not yet.'); } else throw e; } }
    draw(true); out.tree = game.tree(); return out;
  } };
}
export function split(src) { const l = src.split('\n'), out = []; let c = { name: 'Script', kind: 'Script', line: 1, l: [] }; l.forEach((x, i) => { const m = /^--\s*FILE:\s*([\w ]+?)\s*(?:\((ModuleScript|Script|LocalScript)\))?\s*$/.exec(x); if (m) { if (c.l.some((y) => y.trim())) out.push(c); c = { name: m[1], kind: m[2] || 'Script', line: i + 2, l: [] }; } else c.l.push(x); }); if (c.l.some((y) => y.trim()) || !out.length) out.push(c); return out.map((x) => ({ ...x, src: x.l.join('\n') })); }

// ================================================================ libraries
function libs(R, { E, call, str, toNum, truthy, mm, typeOf, type, len, bin }) {
  const G = R.G, bad = (i, fn, want, v) => { throw E(v === undefined && want !== 'nil' && i > R.argc ? `missing argument #${i} to '${fn}' (${want} expected)` : `invalid argument #${i} to '${fn}' (${want} expected, got ${typeOf(v)})`); };
  const N = (a, i, fn, std) => { const v = a[i]; if (v === undefined && std !== undefined) return std; const n = toNum(v); if (n === undefined) { R.argc = a.length; bad(i + 1, fn, 'number', v); } return n; }, S = (a, i, fn, std) => { const v = a[i]; if (typeof v === 'string') return v; if (typeof v === 'number') return str(v); if (v === undefined && std !== undefined) return std; R.argc = a.length; bad(i + 1, fn, 'string', v); }, TB = (a, i, fn) => { const v = a[i]; if (v instanceof T) return v; R.argc = a.length; bad(i + 1, fn, 'table', v); }, FN = (a, i, fn) => { const v = a[i]; if (R.isFn(v)) return v; R.argc = a.length; bad(i + 1, fn, 'function', v); };
  R.arg = { N, S, TB, FN, bad };
  const lib = (name, o) => { const t = new T(); for (const [k, v] of Object.entries(o)) t.h.set(k, v); t.ro = true; R.lib[name] = t; G.set(name, t); }, glob = (o) => { for (const [k, v] of Object.entries(o)) G.set(k, v); }; R.reg = { lib, glob };
  R.said = [];
  const show = (v, deep = 0, seen = new Set()) => { // the way Studio's Output writes a table
    if (!(v instanceof T) || mm(v, '__tostring') !== undefined) return typeof v === 'string' && deep ? `"${v}"` : str(v); if (seen.has(v)) return '*** cycle table reference detected ***'; if (deep > 5) return '{...}'; seen.add(v); const pad = '   '.repeat(deep + 1), l = []; let k, r = v.next(); while (r[0] !== undefined && l.length < 120) { [k] = r; l.push(`${pad}[${typeof k === 'string' ? `"${k}"` : str(k)}] = ${show(r[1], deep + 1, seen)}`); r = v.next(k); } seen.delete(v); return l.length ? `{\n${l.join(',\n')}\n${'   '.repeat(deep)}}` : '{}';
  }; R.show = show;
  const say = (k) => (a) => { const t = a.map((v) => show(v)).join(' '); R.said.push(t); if (R.said.length > 2000) throw new R.Stop('Too much output'); R.print(k, t, R.line); };
  R.next = (a) => TB(a, 0, 'next').next(a[1]); const inext = (a) => { const i = a[1] + 1, v = R.index(a[0], i, R.line); return v === undefined ? [undefined] : [i, v]; };
  const lift = (e) => { if (e instanceof LuaErr) return e.v; if (e instanceof RangeError) return 'stack overflow'; throw e; };
  glob({
    print: say('out'), warn: say('warn'), type: (a) => [type(a[0])], typeof: (a) => [typeOf(a[0])], tostring: (a) => [str(a[0])], tonumber: (a) => { if (a[1] !== undefined && a[1] !== 10) { const v = parseInt(S(a, 0, 'tonumber'), a[1]); return [v !== v ? undefined : v]; } return [toNum(a[0])]; },
    error: (a) => { const lv = a[1] ?? 1; let v = a[0]; if (typeof v === 'string' && lv > 0) { const st = R.th.stack; v = `${R.chunk || 'Script'}:${lv === 1 ? R.line : st[st.length + 1 - lv] ?? R.line}: ${v}`; } throw new LuaErr(v, { own: true }); },
    assert: (a) => { if (truthy(a[0])) return a; throw a.length < 1 ? E("missing argument #1 to 'assert'") : new LuaErr(a[1] === undefined ? 'assertion failed!' : a[1], { own: true }); },
    select: (a) => { if (a[0] === '#') return [a.length - 1]; const n = N(a, 0, 'select'); return n < 0 ? a.slice(1).slice(n) : a.slice(n); }, next: R.next, pairs: (a) => { const m = mm(a[0], '__iter'); if (m !== undefined) return call(m, [a[0]], R.line); return [R.next, TB(a, 0, 'pairs'), undefined]; }, ipairs: (a) => [inext, TB(a, 0, 'ipairs'), 0],
    *pcall(a) { const th = R.th, n = th.stack.length, ch = R.chunk; try { return [true, ...(yield* call(a[0], a.slice(1), R.line))]; } catch (e) { if (e instanceof R.Stop) throw e; const v = lift(e); th.stack.length = n; R.chunk = ch; return [false, v]; } },
    *xpcall(a) { const th = R.th, n = th.stack.length, ch = R.chunk; try { return [true, ...(yield* call(a[0], a.slice(2), R.line))]; } catch (e) { if (e instanceof R.Stop) throw e; const v = lift(e); th.stack.length = n; R.chunk = ch; return [false, ...(yield* call(a[1], [v], R.line))]; } },
    setmetatable: (a) => { const t = TB(a, 0, 'setmetatable'); if (a[1] !== undefined && !(a[1] instanceof T)) bad(2, 'setmetatable', 'nil or table', a[1]); if (t.mt && t.mt.get('__metatable') !== undefined) throw E('cannot change a protected metatable'); t.mt = a[1] ?? null; return [t]; }, getmetatable: (a) => { const m = a[0] instanceof T ? a[0].mt : null; return [m ? m.get('__metatable') ?? m : undefined]; },
    rawget: (a) => [TB(a, 0, 'rawget').get(a[1])], rawset: (a) => { TB(a, 0, 'rawset').set(a[1], a[2]); return [a[0]]; }, rawequal: (a) => [a[0] === a[1]], rawlen: (a) => [a[0] instanceof T ? a[0].a.length : a[0].length], unpack: (a) => unpack(a), tick: () => [Date.now() / 1000], time: () => [R.now], _VERSION: 'Luau',
  });
  const unpack = (a) => { const t = TB(a, 0, 'unpack'), i = N(a, 1, 'unpack', 1), j = N(a, 2, 'unpack', t.a.length), o = []; if (j - i > 8000) throw E('too many results to unpack'); for (let k = i; k <= j; k++) o.push(t.get(k)); return o; };
  // coroutine and task
  const TH = (a, i, fn) => (a[i] instanceof R.Thread ? a[i] : bad(i + 1, fn, 'thread', a[i])), wake = (th, args) => { if (th.st === 'dead') return [false, 'cannot resume dead coroutine']; if (th.st !== 'suspended') return [false, `cannot resume ${th.st === 'normal' ? 'non-suspended' : 'running'} coroutine`]; try { const first = !th.on; th.on = true; const r = R.step(th, first ? undefined : args); if (r.done) return [true, ...r.value]; if (r.value && r.value.yield) return [true, ...r.value.yield]; R.hold(th, r.value); return [true]; } catch (e) { if (e instanceof R.Stop) throw e; return [false, lift(e)]; } };
  const begin = (fn) => { const th = R.thread(null); th.g = (function* () { return yield* call(fn, th.args || [], R.line); })(); return th; }, resume = (th, args) => { if (!th.on) th.args = args; return wake(th, args); };
  lib('coroutine', { create: (a) => [begin(FN(a, 0, 'create'))], resume: (a) => resume(TH(a, 0, 'resume'), a.slice(1)), *yield(a) { return (yield { yield: a }) || []; }, status: (a) => [TH(a, 0, 'status').st], running: () => [R.th], isyieldable: () => [true], wrap: (a) => { const th = begin(FN(a, 0, 'wrap')); return [(b) => { const r = resume(th, b); if (!r[0]) throw new LuaErr(r[1]); return r.slice(1); }]; }, close: (a) => { TH(a, 0, 'close').st = 'dead'; return [true]; } });
  const later = (t, fn, args) => { const th = fn instanceof R.Thread ? fn : R.spawn(fn, args); th.args ||= args; if (th.on && fn instanceof R.Thread) return [R.at(t, th, args).th]; th.on = true; R.at(t, th, args); return [th]; };
  const wait = function* (a) { const t = a[0] === undefined ? 0 : N(a, 0, 'wait'); return yield { wait: Math.max(t, 1 / 60), give: (dt) => [dt] }; };
  const FT = (a, i, fn) => (R.isFn(a[i]) || a[i] instanceof R.Thread ? a[i] : bad(i + 1, fn, 'function or thread', a[i]));
  lib('task', { wait, spawn: (a) => { const f = FT(a, 0, 'spawn'), th = f instanceof R.Thread ? f : R.spawn(f, a.slice(1)); if (!th.on) th.args = a.slice(1); th.on = true; R.go(th, a.slice(1)); return [th]; }, defer: (a) => later(0, FT(a, 0, 'defer'), a.slice(1)), delay: (a) => later(N(a, 0, 'delay'), FT(a, 1, 'delay'), a.slice(2)), cancel: (a) => { const th = TH(a, 0, 'cancel'); th.st = 'dead'; R.queue.forEach((x) => { if (x.th === th) x.off = true; }); } });
  G.set('wait', wait); G.set('spawn', (a) => { later(0, a[0], []); }); G.set('delay', (a) => { later(N(a, 0, 'delay'), a[1], []); });

  // math
  let seed = (Math.random() * 2 ** 32) >>> 0; const rnd = (st) => () => { st.s = (st.s + 0x6d2b79f5) | 0; let t = Math.imul(st.s ^ (st.s >>> 15), 1 | st.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, main = { s: seed }, rand = rnd(main); R.rnd = rnd;
  const M = {}; for (const k of ['abs', 'ceil', 'floor', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'exp', 'log10', 'sinh', 'cosh', 'tanh']) M[k] = (a) => [Math[k](N(a, 0, k))];
  lib('math', { ...M, pi: Math.PI, huge: Infinity, max: (a) => { N(a, 0, 'max'); return [Math.max(...a.map((_, i) => N(a, i, 'max')))]; }, min: (a) => { N(a, 0, 'min'); return [Math.min(...a.map((_, i) => N(a, i, 'min')))]; }, atan2: (a) => [Math.atan2(N(a, 0, 'atan2'), N(a, 1, 'atan2'))], pow: (a) => [N(a, 0, 'pow') ** N(a, 1, 'pow')], log: (a) => [a[1] === undefined ? Math.log(N(a, 0, 'log')) : a[1] === 2 ? Math.log2(N(a, 0, 'log')) : a[1] === 10 ? Math.log10(N(a, 0, 'log')) : Math.log(N(a, 0, 'log')) / Math.log(N(a, 1, 'log'))], fmod: (a) => [N(a, 0, 'fmod') % N(a, 1, 'fmod')], modf: (a) => { const x = N(a, 0, 'modf'); return [Math.trunc(x), x - Math.trunc(x)]; }, rad: (a) => [(N(a, 0, 'rad') * Math.PI) / 180], deg: (a) => [(N(a, 0, 'deg') * 180) / Math.PI], sign: (a) => [Math.sign(N(a, 0, 'sign'))], round: (a) => { const x = N(a, 0, 'round'); return [Math.sign(x) * Math.round(Math.abs(x))]; }, clamp: (a) => { const x = N(a, 0, 'clamp'), lo = N(a, 1, 'clamp'), hi = N(a, 2, 'clamp'); if (lo > hi) throw E("invalid argument #3 to 'clamp' (max must be greater than or equal to min)"); return [Math.min(hi, Math.max(lo, x))]; }, lerp: (a) => { const x = N(a, 0, 'lerp'), y = N(a, 1, 'lerp'), t = N(a, 2, 'lerp'); return [t === 1 ? y : x + (y - x) * t]; }, map: (a) => { const [x, b, c, d, e] = [0, 1, 2, 3, 4].map((i) => N(a, i, 'map')); return [d + ((x - b) * (e - d)) / (c - b)]; }, noise: (a) => [noise(N(a, 0, 'noise'), N(a, 1, 'noise', 0), N(a, 2, 'noise', 0))], randomseed: (a) => { main.s = N(a, 0, 'randomseed') | 0; }, random: (a) => { if (!a.length) return [rand()]; const lo = a.length > 1 ? N(a, 0, 'random') : 1, hi = N(a, a.length > 1 ? 1 : 0, 'random'); if (lo > hi) throw E(`invalid argument #${a.length > 1 ? 2 : 1} to 'random' (interval is empty)`); return [Math.floor(lo) + Math.floor(rand() * (Math.floor(hi) - Math.floor(lo) + 1))]; } });
  // table
  const eq = (a, b) => bin('==', a, b, R.line), ro = (t) => { if (t.ro) throw E('attempt to modify a readonly table'); return t; };
  lib('table', {
    insert: (a) => { const t = ro(TB(a, 0, 'insert')); if (a.length < 2) throw E("wrong number of arguments to 'insert'"); if (a.length === 2) t.set(t.a.length + 1, a[1]); else { const i = N(a, 1, 'insert'); if (i >= 1 && i <= t.a.length) t.a.splice(i - 1, 0, a[2]); else t.set(i, a[2]); } }, remove: (a) => { const t = ro(TB(a, 0, 'remove')), n = t.a.length, i = N(a, 1, 'remove', n); if (i < 1 || i > n) return [undefined]; const v = t.a.splice(i - 1, 1); while (t.a.length && t.a[t.a.length - 1] === undefined) t.a.pop(); return v; },
    concat: (a) => { const t = TB(a, 0, 'concat'), sep = S(a, 1, 'concat', ''), o = []; for (let i = N(a, 2, 'concat', 1); i <= N(a, 3, 'concat', t.a.length); i++) { const v = t.get(i); if (typeof v !== 'string' && typeof v !== 'number') throw E(`invalid value (${typeOf(v)}) at index ${i} in table for 'concat'`); o.push(str(v)); } return [o.join(sep)]; },
    sort: function* (a) { const t = ro(TB(a, 0, 'sort')), f = a[1]; const before = function* (x, y) { return f === undefined ? bin('<', x, y, R.line) : truthy((yield* call(f, [x, y], R.line))[0]); }; const ms = function* (l) { if (l.length < 2) return l; const m = l.length >> 1, x = yield* ms(l.slice(0, m)), y = yield* ms(l.slice(m)), o = []; let i = 0, j = 0; while (i < x.length && j < y.length) o.push((yield* before(y[j], x[i])) ? y[j++] : x[i++]); return o.concat(x.slice(i), y.slice(j)); }; t.a = yield* ms(t.a); return []; },
    unpack, pack: (a) => { const t = new T(); a.forEach((v, i) => t.set(i + 1, v)); t.set('n', a.length); return [t]; }, find: (a) => { const t = TB(a, 0, 'find'); for (let i = N(a, 2, 'find', 1); i <= t.a.length; i++) if (eq(t.a[i - 1], a[1])) return [i]; return [undefined]; }, clear: (a) => { const t = ro(TB(a, 0, 'clear')); t.a = []; t.h.clear(); }, clone: (a) => { const t = TB(a, 0, 'clone'), c = new T([...t.a]); c.h = new Map(t.h); c.mt = t.mt; return [c]; }, freeze: (a) => { TB(a, 0, 'freeze').ro = true; return [a[0]]; }, isfrozen: (a) => [TB(a, 0, 'isfrozen').ro], create: (a) => [new T(a[1] === undefined ? [] : Array(N(a, 0, 'create')).fill(a[1]))], maxn: (a) => { const t = TB(a, 0, 'maxn'); let m = t.a.length; for (const k of t.h.keys()) if (typeof k === 'number' && k > m) m = k; return [m]; }, move: (a) => { const t = TB(a, 0, 'move'), f = N(a, 1, 'move'), e = N(a, 2, 'move'), to = N(a, 3, 'move'), d = a[4] ?? t, l = []; for (let i = f; i <= e; i++) l.push(t.get(i)); l.forEach((v, i) => d.set(to + i, v)); return [d]; },
  });
  // string
  const at = (i, n) => (i < 0 ? Math.max(n + i + 1, 1) : i || 1), sub = (s, i, j) => { const n = s.length; i = i < 0 ? Math.max(n + i + 1, 1) : Math.max(i, 1); j = j < 0 ? n + j + 1 : Math.min(j, n); return i > j ? '' : s.slice(i - 1, j); }, cap = (m, i, s) => { const c = m.c[i]; return c === undefined ? s.slice(m.s, m.e) : c.p ? c.s + 1 : s.slice(c.s, c.e); }, caps = (m, s, whole) => (m.c.length ? m.c.map((_, i) => cap(m, i, s)) : whole ? [s.slice(m.s, m.e)] : []);
  function match(s, p, from) {
    const c = [], cls = (ch, k) => { const l = k.toLowerCase(), r = { a: /[A-Za-z]/, d: /\d/, l: /[a-z]/, s: /[ \t\n\r\f\v]/, u: /[A-Z]/, w: /[A-Za-z0-9]/, x: /[A-Fa-f0-9]/, p: /[!-\/:-@[-`{-~]/, c: /[\x00-\x1f\x7f]/, g: /[!-~]/ }[l]; if (!r) return ch === k; return r.test(ch) === (l === k); }, end = (i) => { if (p[i] === '%') { if (i + 1 >= p.length) throw E("malformed pattern (ends with '%')"); return i + 2; } if (p[i] === '[') { let j = i + 1; if (p[j] === '^') j++; do { if (j >= p.length) throw E("malformed pattern (missing ']')"); if (p[j] === '%') j++; j++; } while (p[j] !== ']' || j >= p.length); return j + 1; } return i + 1; };
    const one = (si, i, e) => { if (si >= s.length) return false; const ch = s[si]; if (p[i] === '.') return true; if (p[i] === '%') return cls(ch, p[i + 1]); if (p[i] === '[') { let j = i + 1, no = false, hit = false; if (p[j] === '^') { no = true; j++; } while (j < e - 1) { if (p[j] === '%') { if (cls(ch, p[j + 1])) hit = true; j += 2; } else if (p[j + 1] === '-' && j + 2 < e - 1) { if (ch >= p[j] && ch <= p[j + 2]) hit = true; j += 3; } else { if (p[j] === ch) hit = true; j++; } } return hit !== no; } return p[i] === ch; };
    let steps = 0; const go = (si, i) => {
      if (++steps > 200000) throw E('pattern too complex'); for (;;) {
        if (i >= p.length) return si; const ch = p[i]; if (ch === '(') { const pos = p[i + 1] === ')'; c.push({ s: si, e: pos ? si : -1, p: pos }); const r = go(si, i + (pos ? 2 : 1)); if (r < 0) c.pop(); return r; } if (ch === ')') { const k = c.findLastIndex((x) => x.e === -1 && !x.p); if (k < 0) throw E('invalid pattern capture'); c[k].e = si; const r = go(si, i + 1); if (r < 0) c[k].e = -1; return r; } if (ch === '$' && i === p.length - 1) return si === s.length ? si : -1;
        if (ch === '%' && p[i + 1] === 'b') { const a = p[i + 2], b = p[i + 3]; if (s[si] !== a) return -1; let d = 1, k = si + 1; for (; k < s.length && d; k++) if (s[k] === b) d--; else if (s[k] === a) d++; if (d) return -1; si = k; i += 4; continue; } if (ch === '%' && p[i + 1] === 'f') { const e = end(i + 2); const prev = si ? s[si - 1] : '\0', nx = si < s.length ? s[si] : '\0', test = (x) => { const keep = s; s = x; const r = one(0, i + 2, e); s = keep; return r; }; if (!test(prev) && test(nx)) { i = e; continue; } return -1; }
        if (ch === '%' && /\d/.test(p[i + 1] || '')) { const m = c[+p[i + 1] - 1]; if (!m) throw E(`invalid capture index %${p[i + 1]}`); const w = s.slice(m.s, m.e); if (!s.startsWith(w, si)) return -1; si += w.length; i += 2; continue; }
        const e = end(i), q = p[e]; if (q === '?') { if (one(si, i, e)) { const r = go(si + 1, e + 1); if (r >= 0) return r; } i = e + 1; continue; } if (q === '*' || q === '+') { let k = 0; while (one(si + k, i, e)) k++; for (const lo = q === '+' ? 1 : 0; k >= lo; k--) { const r = go(si + k, e + 1); if (r >= 0) return r; } return -1; } if (q === '-') { for (let k = si; ; k++) { const r = go(k, e + 1); if (r >= 0) return r; if (!one(k, i, e)) return -1; } } if (!one(si, i, e)) return -1; si++; i = e;
      }
    };
    const fix = p[0] === '^'; for (let i = from; i <= s.length; i++) { c.length = 0; const e = go(i, fix ? 1 : 0); if (e >= 0) return { s: i, e, c: [...c] }; if (fix) break; } return null;
  }
  const format = (a) => { const f = S(a, 0, 'format'); let i = 0; return f.replace(/%([-+ #0]*)(\d*)(?:\.(\d*))?([a-zA-Z%*])/g, (_, fl, w, pr, c) => {
    if (c === '%') return '%'; i++; if (i >= a.length) throw E(`missing argument #${i + 1} to 'format'`); let o; const p = pr === undefined ? undefined : +pr || 0;
    if (c === 'd' || c === 'i' || c === 'u') { const n = Math.trunc(N(a, i, 'format')); o = String(Math.abs(n)); if (Math.abs(n) >= 1e21) o = BigInt(Math.abs(n)).toString(); if (p !== undefined) o = o.padStart(p, '0'); o = (n < 0 ? '-' : fl.includes('+') ? '+' : fl.includes(' ') ? ' ' : '') + o; } else if (c === 'f' || c === 'F') { const n = N(a, i, 'format'); o = Number.isFinite(n) ? (Math.abs(n) < 1e21 ? n.toFixed(Math.min(100, p ?? 6)) : String(BigInt(n)) + '.' + '0'.repeat(p ?? 6)) : num(n); if (n >= 0 && fl.includes('+')) o = '+' + o; } else if (c === 'e' || c === 'E') { o = N(a, i, 'format').toExponential(p ?? 6).replace(/e([+-])(\d)$/, 'e$10$2'); if (c === 'E') o = o.toUpperCase(); } else if (c === 'g' || c === 'G') { const n = N(a, i, 'format'), P = p === 0 ? 1 : p ?? 6, x = n ? Math.floor(Math.log10(Math.abs(n))) : 0; o = !Number.isFinite(n) ? num(n) : x < -4 || x >= P ? n.toExponential(P - 1).replace(/\.?0+e/, 'e').replace(/e([+-])(\d)$/, 'e$10$2') : String(+n.toPrecision(P)); }
    else if (c === 'x' || c === 'X') { o = Math.trunc(N(a, i, 'format')).toString(16); if (c === 'X') o = o.toUpperCase(); if (p !== undefined) o = o.padStart(p, '0'); } else if (c === 'o') o = Math.trunc(N(a, i, 'format')).toString(8); else if (c === 'c') o = String.fromCharCode(N(a, i, 'format')); else if (c === 's') { o = typeof a[i] === 'string' ? a[i] : S(a, i, 'format'); if (p !== undefined) o = o.slice(0, p); } else if (c === '*') return str(a[i]); else if (c === 'q') o = `"${S(a, i, 'format').replace(/[\\"\n]/g, '\\$&')}"`; else throw E(`invalid option '%${c}' to 'format'`);
    w = +w || 0; if (o.length < w) { if (fl.includes('-')) o = o.padEnd(w); else if (fl.includes('0') && !'scq'.includes(c)) { const m = /^[+-]?/.exec(o)[0]; o = m + o.slice(m.length).padStart(w - m.length, '0'); } else o = o.padStart(w); } return o; }); };
  lib('string', {
    len: (a) => [S(a, 0, 'len').length], sub: (a) => [sub(S(a, 0, 'sub'), N(a, 1, 'sub'), N(a, 2, 'sub', -1))], upper: (a) => [S(a, 0, 'upper').replace(/[a-z]+/g, (x) => x.toUpperCase())], lower: (a) => [S(a, 0, 'lower').replace(/[A-Z]+/g, (x) => x.toLowerCase())], rep: (a) => { const s = S(a, 0, 'rep'), n = Math.max(0, N(a, 1, 'rep')), p = S(a, 2, 'rep', ''); if ((s.length + p.length) * n > 5e6) throw E('resulting string too large'); return [n ? (s + p).repeat(n - 1) + s : '']; }, reverse: (a) => [[...S(a, 0, 'reverse')].reverse().join('')],
    byte: (a) => { const s = S(a, 0, 'byte'), i = N(a, 1, 'byte', 1); return [...sub(s, i, N(a, 2, 'byte', i))].map((c) => c.charCodeAt(0)); }, char: (a) => [String.fromCharCode(...a.map((_, i) => N(a, i, 'char')))], format: (a) => [format(a)], split: (a) => [new T(S(a, 0, 'split') === '' ? [''] : a[0].split(S(a, 1, 'split', ',')))],
    find: (a) => { const s = S(a, 0, 'find'), p = S(a, 1, 'find'), i = at(N(a, 2, 'find', 1), s.length) - 1; if (i > s.length) return [undefined]; if (truthy(a[3]) || !/[\^$*+?.()[\]%-]/.test(p)) { const k = s.indexOf(p, i); return k < 0 ? [undefined] : [k + 1, k + p.length]; } const m = match(s, p, i); return m ? [m.s + 1, m.e, ...caps(m, s)] : [undefined]; }, match: (a) => { const s = S(a, 0, 'match'), m = match(s, S(a, 1, 'match'), at(N(a, 2, 'match', 1), s.length) - 1); return m ? caps(m, s, true) : [undefined]; },
    gmatch: (a) => { const s = S(a, 0, 'gmatch'), p = S(a, 1, 'gmatch'); let i = 0, last = -1; return [() => { while (i <= s.length) { const m = match(s, p, i); if (!m) { i = s.length + 1; break; } if (m.e === last && m.e === m.s) { i = m.e + 1; continue; } i = m.e > m.s ? m.e : m.e + 1; last = m.e; return caps(m, s, true); } return [undefined]; }]; },
    *gsub(a) { const s = S(a, 0, 'gsub'), p = S(a, 1, 'gsub'), r = a[2], max = N(a, 3, 'gsub', Infinity); if (!(typeof r === 'string' || typeof r === 'number' || r instanceof T || R.isFn(r))) bad(3, 'gsub', 'string/function/table', r); let o = '', i = 0, n = 0; const fix = p[0] === '^'; while (n < max && i <= s.length) { const m = match(s, fix ? p : '^' + p, i); if (!m || m.s !== i) { if (i < s.length) o += s[i]; i++; if (fix) { o += s.slice(i); i = s.length + 1; } continue; } n++; const all = s.slice(m.s, m.e), c0 = caps(m, s, true); let v; if (typeof r === 'string' || typeof r === 'number') v = str(r).replace(/%(.)/g, (_, d) => (d === '0' ? all : /\d/.test(d) ? str(c0[+d - 1] ?? '') : d)); else v = r instanceof T ? R.index(r, c0[0], R.line) : (yield* call(r, c0, R.line))[0]; o += truthy(v) ? str(v) : all; if (m.e > i) i = m.e; else { if (i < s.length) o += s[i]; i++; } if (fix) { o += s.slice(i); break; } } if (n >= max && i <= s.length) o += s.slice(i); return [o, n]; },
  });
  lib('utf8', { len: (a) => [[...fromBytes(S(a, 0, 'len'))].length], char: (a) => [toBytes(String.fromCodePoint(...a))], codepoint: (a) => [fromBytes(S(a, 0, 'codepoint')).codePointAt(0)], charpattern: '[\0-\x7F\xC2-\xF4][\x80-\xBF]*' });
  lib('bit32', { band: (a) => [a.reduce((x, y) => x & y, -1) >>> 0], bor: (a) => [a.reduce((x, y) => x | y, 0) >>> 0], bxor: (a) => [a.reduce((x, y) => x ^ y, 0) >>> 0], bnot: (a) => [~N(a, 0, 'bnot') >>> 0], lshift: (a) => [N(a, 1, 'lshift') > 31 ? 0 : (N(a, 0, 'lshift') << a[1]) >>> 0], rshift: (a) => [N(a, 1, 'rshift') > 31 ? 0 : (N(a, 0, 'rshift') >>> 0) >>> a[1]], btest: (a) => [a.reduce((x, y) => x & y, -1) !== 0] });
  lib('os', { time: () => [Math.floor(Date.now() / 1000)], clock: () => [performance.now() / 1000], date: (a) => [new Date((a[1] ?? Date.now() / 1000) * 1000).toString().slice(0, 24)] });
  G.set('_G', new T()); G.set('shared', new T());
}
