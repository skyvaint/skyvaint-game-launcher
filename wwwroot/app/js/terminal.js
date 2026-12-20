// A terminal screen. It reads what console programs write (text mixed with VT sequences), keeps it as rows of cells, and
// draws only the rows you can see, only when they changed. The program itself runs in the shell, behind a Windows
// pseudo-console.
import { esc, el } from './ui.js';

const BASE = ['#141b26', '#ff6b6b', '#46f0a8', '#dddd55', '#5a9bff', '#c58bff', '#28c8ff', '#c9d5e3', '#5d6a7a', '#ff9a9a', '#8affc8', '#fff08a', '#8fbcff', '#dcb4ff', '#86e6ff', '#ffffff'];
const rgb = (n) => { if (n < 16) return BASE[n]; if (n > 231) { const v = (n - 232) * 10 + 8; return `rgb(${v} ${v} ${v})`; } n -= 16; const f = (v) => (v ? v * 40 + 55 : 0); return `rgb(${f(Math.floor(n / 36))} ${f(Math.floor(n / 6) % 6)} ${f(n % 6)})`; };
const wide = (c) => (c >= 0x1100 && (c <= 0x115f || (c >= 0x2e80 && c <= 0x303e) || (c >= 0x3041 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe6f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1f64f) || (c >= 0x1f680 && c <= 0x1f6ff) || (c >= 0x1f900 && c <= 0x1f9ff) || (c >= 0x20000 && c <= 0x3fffd)));
const joins = (c) => (c >= 0x300 && c <= 0x36f) || (c >= 0x200b && c <= 0x200f) || (c >= 0xfe00 && c <= 0xfe0f) || (c >= 0x20d0 && c <= 0x20ff) || (c >= 0x1ab0 && c <= 0x1aff);
const LINE = { j: '┘', k: '┐', l: '┌', m: '└', n: '┼', q: '─', t: '├', u: '┤', v: '┴', w: '┬', x: '│', a: '▒', '`': '◆', f: '°', g: '±', o: '⎺', s: '⎽', '~': '·', y: '≤', z: '≥', '{': 'π', '|': '≠', '}': '£' };
const KEEP = 6000, B = 1, DIM = 2, I = 4, U = 8, INV = 16, STRIKE = 32, HIDE = 64;

export class Term {
  // out(text): what you type. size(cols, rows): told when the window changes. title(text), bell().
  constructor(host, { out, size, title = () => {}, bell = () => {} }) {
    this.out = out; this.onsize = size; this.ontitle = title; this.bell = bell; this.cols = 80; this.rows = 24; this.styles = [{ f: -1, b: -1, a: 0 }]; this.ids = new Map([['-1|-1|0', 0]]); this.css = [''];
    this.el = el('<div class="term"><div class="t-sc"><div class="t-all"><div class="t-rows"></div><i class="t-cur"></i></div></div><textarea class="t-in" aria-label="Terminal" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></div>'); host.append(this.el);
    this.sc = this.el.querySelector('.t-sc'); this.all = this.el.querySelector('.t-all'); this.box = this.el.querySelector('.t-rows'); this.cur = this.el.querySelector('.t-cur'); this.input = this.el.querySelector('.t-in'); this.stick = true;
    this.reset(); this.keys(); this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(this.el); this.sc.addEventListener('scroll', () => { this.stick = this.sc.scrollTop + this.sc.clientHeight > this.sc.scrollHeight - this.lh * 1.5; this.ask(); }, { passive: true });
  }
  // Settings, Work: the size of its text. The cell size is measured again and the program told the new rows and columns.
  scale(k) { this.el.style.setProperty('--tsize', k || 1); this.cw = 0; this.told = false; this.fit(); this.ask?.(); }
  close() { this.ro.disconnect(); cancelAnimationFrame(this.raf); this.raf = 0; this.el.remove(); this.dead = true; }
  focus() { this.input.focus({ preventScroll: true }); }

  // ---- the two screens
  line() { return { t: new Array(this.cols).fill(' '), s: new Uint16Array(this.cols).fill(this.blank || 0), v: 0 }; }
  reset() { this.main = { l: [], base: 0 }; this.b = this.main; this.alt = null; this.x = this.y = 0; this.st = 0; this.blank = 0; this.s = { f: -1, b: -1, a: 0 }; this.top = 0; this.end = this.rows - 1; this.pend = false; this.auto = true; this.show = true; this.appKeys = false; this.paste = false; this.mouse = 0; this.sgr = false; this.g = ['B', 'B']; this.gl = 0; this.state = 0; this.buf = ''; this.saved = null; for (let i = 0; i < this.rows; i++) this.main.l.push(this.line()); }
  row(y) { return this.b.l[this.b.base + y]; }
  fit() {
    if (this.dead || !this.el.clientWidth) return; if (!this.cw) { const p = el('<span class="t-probe">0000000000</span>'); this.box.append(p); const r = p.getBoundingClientRect(); this.cw = r.width / 10; this.lh = Math.round(r.height); p.remove(); this.el.style.setProperty('--lh', this.lh + 'px'); this.el.style.setProperty('--cw', this.cw + 'px'); }
    const c = Math.max(20, Math.floor((this.sc.clientWidth - 4) / this.cw)), r = Math.max(5, Math.floor(this.sc.clientHeight / this.lh)); if (c === this.cols && r === this.rows && this.told) return; this.resize(c, r); this.told = true; this.onsize(c, r);
  }
  resize(c, r) {
    const grow = (b) => { for (const l of b.l) if (l.t.length < c) { const n = l.t.length; for (let i = n; i < c; i++) l.t.push(' '); const s = new Uint16Array(c); s.set(l.s); l.s = s; l.v++; } }; this.cols = c; grow(this.main); if (this.alt) grow(this.alt);
    for (const b of [this.main, this.alt]) if (b) { const was = b.l.length - b.base, me = b === this.b; if (r > was) { let need = r - was; const back = b === this.main ? Math.min(need, b.base) : 0; b.base -= back; need -= back; if (me) this.y += back; while (need--) b.l.push(this.line()); } else if (r < was) { let cut = was - r; while (cut && me && this.y < b.l.length - b.base - 1 && b.l.length) { b.l.pop(); cut--; } if (b === this.main) { b.base += cut; if (me) this.y -= cut; } else b.l.length = r; } }
    this.rows = r; this.top = 0; this.end = r - 1; this.x = Math.min(this.x, c - 1); this.y = Math.max(0, Math.min(this.y, r - 1)); this.pend = false; this.ask();
  }
  up(n = 1) { const b = this.b; while (n--) { if (this.top === 0 && this.end === this.rows - 1 && b === this.main) { b.l.push(this.line()); b.base++; if (b.l.length > KEEP + this.rows + 500) { b.l.splice(0, 500); b.base -= 500; } } else { b.l.splice(b.base + this.top, 1); b.l.splice(b.base + this.end, 0, this.line()); } } }
  down(n = 1) { const b = this.b; while (n--) { b.l.splice(b.base + this.end, 1); b.l.splice(b.base + this.top, 0, this.line()); } }
  lf() { if (this.y === this.end) this.up(); else if (this.y < this.rows - 1) this.y++; }
  swap(on) { if (on === (this.b !== this.main)) return; if (on) { this.keep = [this.x, this.y]; this.alt = { l: [], base: 0 }; for (let i = 0; i < this.rows; i++) this.alt.l.push(this.line()); this.b = this.alt; } else { this.b = this.main; this.alt = null; if (this.keep) [this.x, this.y] = this.keep; this.y = Math.min(this.y, this.rows - 1); } this.top = 0; this.end = this.rows - 1; this.pend = false; this.el.classList.toggle('alt', on); this.stick = true; }

  // ---- reading what the program wrote
  write(text) {
    let s = this.buf ? this.buf + text : text, i = 0; this.buf = ''; const n = s.length;
    while (i < n) {
      const c = s.charCodeAt(i);
      if (c === 27) { const k = this.sequence(s, i); if (k < 0) { if (n - i > 65536) { i++; continue; } this.buf = s.slice(i); break; } i = k; continue; }
      if (c < 32 || c === 127) { this.control(c); i++; continue; }
      if (c < 127 && !(this.g[this.gl] === '0')) { let j = i + 1; while (j < n) { const d = s.charCodeAt(j); if (d < 32 || d > 126) break; j++; } this.ascii(s, i, j); i = j; continue; }
      const cp = s.codePointAt(i), ch = String.fromCodePoint(cp); if (cp > 0xffff && i + 1 >= n) { this.buf = s.slice(i); break; } i += ch.length; this.put(this.g[this.gl] === '0' && LINE[ch] ? LINE[ch] : ch, cp);
    }
    this.ask();
  }
  ascii(s, i, j) { while (i < j) { if (this.pend) { this.x = 0; this.lf(); this.pend = false; } const l = this.row(this.y), k = Math.min(j - i, this.cols - this.x); for (let q = 0; q < k; q++) { l.t[this.x + q] = s[i + q]; l.s[this.x + q] = this.st; } l.v++; this.x += k; i += k; if (this.x >= this.cols) { this.x = this.cols - 1; if (this.auto) this.pend = true; else i = j; } } this.last = s[j - 1]; }
  put(ch, cp) {
    if (joins(cp)) { const l = this.row(this.y), p = this.pend ? this.x : Math.max(0, this.x - 1); l.t[p] += ch; l.v++; return; } const w = wide(cp) ? 2 : 1; if (this.pend || this.x + w > this.cols) { if (this.auto) { this.x = 0; this.lf(); } else this.x = this.cols - w; this.pend = false; }
    const l = this.row(this.y); l.t[this.x] = ch; l.s[this.x] = this.st; if (w === 2) { l.t[this.x + 1] = ''; l.s[this.x + 1] = this.st; } l.v++; this.x += w; if (this.x >= this.cols) { this.x = this.cols - 1; this.pend = this.auto; } this.last = ch;
  }
  control(c) { if (c === 10 || c === 11 || c === 12) { this.lf(); this.pend = false; } else if (c === 13) { this.x = 0; this.pend = false; } else if (c === 8) { if (this.x > 0) this.x--; this.pend = false; } else if (c === 9) { this.x = Math.min(this.cols - 1, (Math.floor(this.x / 8) + 1) * 8); } else if (c === 7) this.bell(); else if (c === 14) this.gl = 1; else if (c === 15) this.gl = 0; }
  // Returns where the sequence ends, or -1 when the rest of it has not arrived yet.
  sequence(s, i) {
    const n = s.length, c = s[i + 1]; if (c === undefined) return -1;
    if (c === '[') { let j = i + 2; while (j < n) { const d = s.charCodeAt(j); if (d >= 64 && d <= 126) { this.csi(s.slice(i + 2, j), s[j]); return j + 1; } if (d < 32) { this.control(d); } j++; } return -1; }
    if (c === ']' || c === 'P' || c === '_' || c === '^' || c === 'X') { let j = i + 2; while (j < n) { const d = s.charCodeAt(j); if (d === 7 || d === 0x9c) { if (c === ']') this.osc(s.slice(i + 2, j)); return j + 1; } if (d === 27) { if (j + 1 >= n) return -1; if (s[j + 1] === '\\') { if (c === ']') this.osc(s.slice(i + 2, j)); return j + 2; } return j; } j++; } return -1; }
    if ('()*+'.includes(c)) { if (i + 2 >= n) return -1; if (c === '(') this.g[0] = s[i + 2]; if (c === ')') this.g[1] = s[i + 2]; return i + 3; } if ('#% '.includes(c)) return i + 2 >= n ? -1 : i + 3;
    if (c === '7') this.save(); else if (c === '8') this.load(); else if (c === 'D') this.lf(); else if (c === 'E') { this.x = 0; this.lf(); } else if (c === 'M') { if (this.y === this.top) this.down(); else if (this.y > 0) this.y--; } else if (c === 'c') { const [a, b] = [this.cols, this.rows]; this.reset(); this.cols = a; this.rows = b; this.box.replaceChildren(); } this.pend = false; return i + 2;
  }
  save() { this.saved = [this.x, this.y, { ...this.s }, this.st, [...this.g], this.gl]; } load() { if (!this.saved) { this.x = this.y = 0; return; } const [x, y, s, st, g, gl] = this.saved; this.x = Math.min(x, this.cols - 1); this.y = Math.min(y, this.rows - 1); this.s = { ...s }; this.st = st; this.g = [...g]; this.gl = gl; }
  osc(t) { const k = t.indexOf(';'), n = t.slice(0, k); if (n === '0' || n === '2') this.ontitle(t.slice(k + 1)); else if ((n === '10' || n === '11') && t.slice(k + 1) === '?') this.out(`\x1b]${n};rgb:${n === '10' ? 'c9c9/d5d5/e3e3' : '0202/0303/0707'}\x1b\\`); }
  csi(p, f) {
    const q = /^[?>=!<]/.test(p) ? p[0] : '', mid = p.match(/[ !"$']$/) ? p.at(-1) : '', a = p.replace(/^[?>=!<]|[ !"$']$/g, '').split(';').map((v) => (v === '' ? 0 : parseInt(v, 10) || 0)), n = a[0] || 1, cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v)); if (f !== 'm') this.pend = false;
    if (q === '?' && (f === 'h' || f === 'l')) { const on = f === 'h'; for (const m of a) { if (m === 1) this.appKeys = on; else if (m === 7) this.auto = on; else if (m === 25) this.show = on; else if (m === 47 || m === 1047 || m === 1049) this.swap(on); else if (m === 2004) this.paste = on; else if (m === 1000 || m === 1002 || m === 1003) this.mouse = on ? m : 0; else if (m === 1006) this.sgr = on; } return; } if (q === '!' && f === 'p') { this.s = { f: -1, b: -1, a: 0 }; this.st = 0; this.top = 0; this.end = this.rows - 1; this.show = this.auto = true; this.appKeys = false; return; } if (q && f !== 'J' && f !== 'K') { if (q === '>' && f === 'c') this.out('\x1b[>0;10;1c'); return; } if (mid) return;
    switch (f) {
      case 'm': this.look(p); break; case 'A': this.y = Math.max(this.y >= this.top ? this.top : 0, this.y - n); break; case 'B': case 'e': this.y = Math.min(this.y <= this.end ? this.end : this.rows - 1, this.y + n); break; case 'C': case 'a': this.x = Math.min(this.cols - 1, this.x + n); break; case 'D': this.x = Math.max(0, this.x - n); break; case 'E': this.x = 0; this.y = Math.min(this.end, this.y + n); break; case 'F': this.x = 0; this.y = Math.max(this.top, this.y - n); break;
      case 'G': case '`': this.x = cl(n - 1, 0, this.cols - 1); break; case 'd': this.y = cl(n - 1, 0, this.rows - 1); break; case 'H': case 'f': this.y = cl(n - 1, 0, this.rows - 1); this.x = cl((a[1] || 1) - 1, 0, this.cols - 1); break;
      case 'J': { const m = a[0]; if (m === 3) { if (this.b === this.main) { this.main.l.splice(0, this.main.base); this.main.base = 0; } break; } if (m !== 1) { this.wipe(this.y, this.x, this.cols); for (let y = this.y + 1; y < this.rows; y++) this.wipe(y, 0, this.cols); } if (m === 1 || m === 2) { for (let y = 0; y < this.y; y++) this.wipe(y, 0, this.cols); this.wipe(this.y, 0, m === 2 ? this.cols : this.x + 1); } break; }
      case 'K': this.wipe(this.y, a[0] ? 0 : this.x, a[0] === 1 ? this.x + 1 : this.cols); break; case 'X': this.wipe(this.y, this.x, Math.min(this.cols, this.x + n)); break;
      case 'P': case '@': { const l = this.row(this.y), k = Math.min(n, this.cols - this.x), e = new Array(k).fill(' '), s = [...l.s.slice(0, this.cols)]; if (f === 'P') { l.t.splice(this.x, k); l.t.splice(this.cols - k, 0, ...e); s.splice(this.x, k); s.splice(this.cols - k, 0, ...e.map(() => this.blank)); } else { l.t.splice(this.x, 0, ...e); l.t.length = this.cols; s.splice(this.x, 0, ...e.map(() => this.blank)); s.length = this.cols; } l.s = Uint16Array.from(s); l.v++; break; }
      case 'L': case 'M': { if (this.y < this.top || this.y > this.end) break; const t = this.top; this.top = this.y; const k = Math.min(n, this.end - this.y + 1), b = this.b; for (let i = 0; i < k; i++) { if (f === 'L') { b.l.splice(b.base + this.end, 1); b.l.splice(b.base + this.y, 0, this.line()); } else { b.l.splice(b.base + this.y, 1); b.l.splice(b.base + this.end, 0, this.line()); } } this.top = t; this.x = 0; break; }
      case 'S': this.up(Math.min(n, this.rows)); break; case 'T': this.down(Math.min(n, this.rows)); break; case 'r': this.top = cl(n - 1, 0, this.rows - 1); this.end = cl((a[1] || this.rows) - 1, this.top, this.rows - 1); this.x = this.y = 0; break; case 'b': if (this.last) for (let i = 0; i < Math.min(n, this.cols * this.rows); i++) this.put(this.last, this.last.codePointAt(0)); break;
      case 's': this.save(); break; case 'u': this.load(); break; case 'n': if (a[0] === 6) this.out(`\x1b[${this.y + 1};${this.x + 1}R`); else if (a[0] === 5) this.out('\x1b[0n'); break; case 'c': this.out('\x1b[?62;22c'); break; default:
    }
  }
  wipe(y, a, b) { const l = this.row(y); if (!l) return; for (let i = a; i < b; i++) { l.t[i] = ' '; l.s[i] = this.blank; } l.v++; }
  look(p) {
    const a = p.replace(/:/g, ';').split(';').map((v) => parseInt(v, 10) || 0), s = this.s;
    for (let i = 0; i < a.length; i++) { const n = a[i]; if (n === 0) { s.f = s.b = -1; s.a = 0; } else if (n === 1) s.a |= B; else if (n === 2) s.a |= DIM; else if (n === 3) s.a |= I; else if (n === 4) s.a |= U; else if (n === 7) s.a |= INV; else if (n === 8) s.a |= HIDE; else if (n === 9) s.a |= STRIKE; else if (n === 22) s.a &= ~(B | DIM); else if (n === 23) s.a &= ~I; else if (n === 24) s.a &= ~U; else if (n === 27) s.a &= ~INV; else if (n === 28) s.a &= ~HIDE; else if (n === 29) s.a &= ~STRIKE; else if (n >= 30 && n <= 37) s.f = n - 30; else if (n >= 90 && n <= 97) s.f = n - 82; else if (n === 39) s.f = -1; else if (n >= 40 && n <= 47) s.b = n - 40; else if (n >= 100 && n <= 107) s.b = n - 92; else if (n === 49) s.b = -1; else if (n === 38 || n === 48) { let v = -1; if (a[i + 1] === 5) { v = a[i + 2]; i += 2; } else if (a[i + 1] === 2) { v = `rgb(${a[i + 2]} ${a[i + 3]} ${a[i + 4]})`; i += 4; } if (n === 38) s.f = v; else s.b = v; } }
    this.st = this.style(s); this.blank = s.b === -1 ? 0 : this.style({ f: -1, b: s.b, a: 0 });
  }
  style(s) { const k = `${s.f}|${s.b}|${s.a}`; let i = this.ids.get(k); if (i === undefined) { if (this.styles.length > 60000) return 0; i = this.styles.length; this.styles.push({ ...s }); this.ids.set(k, i); let f = typeof s.f === 'string' ? s.f : s.f < 0 ? '' : rgb(s.a & B && s.f < 8 ? s.f + 8 : s.f), b = typeof s.b === 'string' ? s.b : s.b < 0 ? '' : rgb(s.b); if (s.a & INV) [f, b] = [b || '#05080e', f || '#c9d5e3']; this.css.push(`${f ? `color:${f};` : ''}${b ? `background:${b};` : ''}${s.a & B ? 'font-weight:700;' : ''}${s.a & DIM ? 'opacity:.6;' : ''}${s.a & I ? 'font-style:italic;' : ''}${s.a & (U | STRIKE) ? `text-decoration:${s.a & U ? 'underline ' : ''}${s.a & STRIKE ? 'line-through' : ''};` : ''}${s.a & HIDE ? 'visibility:hidden;' : ''}`); } return i; }

  // ---- drawing
  ask() { if (!this.raf && !this.dead) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }
  html(l) { let n = l.t.length; while (n && l.t[n - 1] === ' ' && !l.s[n - 1]) n--; let out = '', i = 0; while (i < n) { const s = l.s[i]; let j = i, t = '', w = false; while (j < n && l.s[j] === s) { const c = l.t[j]; if (c !== '' && c.charCodeAt(0) > 0x10ff && l.t[j + 1] === '') { t += `<u>${esc(c)}</u>`; w = true; } else t += c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c; j++; } out += s ? `<span style="${this.css[s]}">${t}</span>` : t; i = j; } return out || ' '; }
  draw() {
    if (!this.lh) return; const b = this.b, total = b.l.length, h = this.lh; this.all.style.height = total * h + 'px'; if (this.stick) this.sc.scrollTop = total * h; const a = Math.max(0, Math.floor(this.sc.scrollTop / h) - 4), z = Math.min(total, a + this.rows + 10); this.box.style.transform = `translateY(${a * h}px)`;
    while (this.box.children.length < z - a) this.box.append(document.createElement('div')); while (this.box.children.length > z - a) this.box.lastChild.remove(); const r = this.box.children; for (let i = a; i < z; i++) { const n = r[i - a], l = b.l[i]; if (n.l !== l || n.v !== l.v) { n.innerHTML = this.html(l); n.l = l; n.v = l.v; } }
    this.cur.hidden = !this.show; this.cur.style.transform = `translate(${this.x * this.cw}px, ${(b.base + this.y) * h}px)`;
  }
  text() { return this.b.l.slice(this.b.base).map((l) => l.t.join('').trimEnd()).join('\n').trimEnd(); }

  // ---- what you type, in the words programs expect
  keys() {
    const t = this.input, sel = () => { const s = getSelection(); return s && !s.isCollapsed && this.box.contains(s.anchorNode) ? String(s).replace(/[ \t]+$/gm, '') : ''; };
    t.addEventListener('keydown', (e) => {
      if (e.isComposing) return; const k = e.key, gr = e.ctrlKey && e.altKey && k.length === 1, mod = 1 + (e.shiftKey ? 1 : 0) + (e.altKey ? 2 : 0) + (e.ctrlKey ? 4 : 0), say = (s) => { e.preventDefault(); this.type(s); };
      if (e.ctrlKey && !e.altKey && (k === 'c' || k === 'C') && (e.shiftKey || sel())) { const s = sel(); if (s) { e.preventDefault(); navigator.clipboard.writeText(s).catch(() => {}); getSelection().removeAllRanges(); return; } if (e.shiftKey) return e.preventDefault(); } if (e.ctrlKey && !e.altKey && (k === 'v' || k === 'V')) return; if (e.shiftKey && k === 'Insert') return;
      if (e.shiftKey && (k === 'PageUp' || k === 'PageDown')) { e.preventDefault(); this.sc.scrollTop += (k === 'PageUp' ? -1 : 1) * this.sc.clientHeight * 0.9; return; }
      const arrow = { ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D', Home: 'H', End: 'F' }[k]; if (arrow) return say(mod > 1 ? `\x1b[1;${mod}${arrow}` : this.appKeys ? `\x1bO${arrow}` : `\x1b[${arrow}`); const til = { Insert: 2, Delete: 3, PageUp: 5, PageDown: 6, F5: 15, F6: 17, F7: 18, F8: 19, F9: 20, F10: 21, F11: 23, F12: 24 }[k]; if (til) return say(`\x1b[${til}${mod > 1 ? ';' + mod : ''}~`); const fn = { F1: 'P', F2: 'Q', F3: 'R', F4: 'S' }[k]; if (fn) return say(mod > 1 ? `\x1b[1;${mod}${fn}` : `\x1bO${fn}`);
      if (k === 'Enter') return say(e.altKey ? '\x1b\r' : '\r'); if (k === 'Backspace') return say(e.ctrlKey ? '\x17' : e.altKey ? '\x1b\x7f' : '\x7f'); if (k === 'Tab') return say(e.shiftKey ? '\x1b[Z' : '\t'); if (k === 'Escape') return say('\x1b');
      if (e.ctrlKey && !gr && k.length === 1) { const c = k.toLowerCase().charCodeAt(0); if (c >= 97 && c <= 122) return say((e.altKey ? '\x1b' : '') + String.fromCharCode(c - 96)); const x = { ' ': '\0', '[': '\x1b', '\\': '\x1c', ']': '\x1d', '/': '\x1f' }[k]; if (x) return say(x); return; } if (e.altKey && !gr && k.length === 1) return say('\x1b' + k);
    });
    t.addEventListener('input', (e) => { if (e.isComposing) return; const v = t.value; t.value = ''; if (v) this.type(v); }); t.addEventListener('compositionend', () => { const v = t.value; t.value = ''; if (v) this.type(v); }); t.addEventListener('paste', (e) => { e.preventDefault(); this.put2(e.clipboardData.getData('text')); });
    t.addEventListener('focus', () => this.el.classList.add('on')); t.addEventListener('blur', () => this.el.classList.remove('on'));
    this.sc.addEventListener('pointerup', (e) => { if (e.button === 2) { const s = sel(); if (s) { navigator.clipboard.writeText(s).catch(() => {}); getSelection().removeAllRanges(); } else navigator.clipboard.readText().then((x) => this.put2(x)).catch(() => {}); this.focus(); return; } if (!sel()) this.focus(); if (e.ctrlKey) { const u = this.link(e); if (u) this.onlink?.(u); } });
    this.sc.addEventListener('wheel', (e) => { if (this.mouse) { const r = this.box.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / this.cw) + 1, y = Math.floor((e.clientY - this.sc.getBoundingClientRect().top) / this.lh) + 1, b = e.deltaY < 0 ? 64 : 65; this.out(this.sgr ? `\x1b[<${b};${x};${y}M` : `\x1b[M${String.fromCharCode(32 + b, 32 + x, 32 + y)}`); } else if (this.b !== this.main) this.out((e.deltaY < 0 ? (this.appKeys ? '\x1bOA' : '\x1b[A') : this.appKeys ? '\x1bOB' : '\x1b[B').repeat(3)); }, { passive: true });
  }
  link(e) { const row = [...this.box.children].find((n) => { const r = n.getBoundingClientRect(); return e.clientY >= r.top && e.clientY < r.bottom; }); if (!row) return ''; const x = Math.floor((e.clientX - row.getBoundingClientRect().left) / this.cw); for (const m of row.textContent.matchAll(/https?:\/\/[^\s"'<>)\]]+/g)) if (x >= m.index && x < m.index + m[0].length) return m[0]; return ''; }
  type(s) { this.stick = true; this.out(s); this.ask(); }
  async put2(t) { if (!t) return; t = t.replace(/\r\n?|\n/g, '\r'); if (this.paste) return this.type(`\x1b[200~${t.replace(/\x1b/g, '')}\x1b[201~`); const n = t.replace(/\r+$/, '').split('\r').length; if (n > 1 && this.askPaste && !(await this.askPaste(n))) return; this.type(t); }
}
