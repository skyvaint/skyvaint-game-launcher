// The little 3D things on a PlayStation 2 memory card, read from the save itself and drawn turning slowly, the way the
// console did. One canvas draws all of them.

// A save's icon file: shapes (poses) of one mesh, a 128 × 128 picture, and how to move between the poses.
export function parseIcon(buf) {
  const d = new DataView(buf), u = (o) => d.getUint32(o, true), s = (o) => d.getInt16(o, true); if (d.byteLength < 24 || u(0) !== 0x00010000) return null; const shapes = u(4), tex = u(8), n = u(16); if (!shapes || shapes > 64 || !n || n > 60000) return null; let o = 20; const size = n * (shapes * 8 + 16); if (o + size > d.byteLength) return null;
  const pos = Array.from({ length: shapes }, () => new Float32Array(n * 3)), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { for (let k = 0; k < shapes; k++, o += 8) { pos[k][i * 3] = s(o) / 4096; pos[k][i * 3 + 1] = -s(o + 2) / 4096; pos[k][i * 3 + 2] = -s(o + 4) / 4096; } nor[i * 3] = s(o) / 4096; nor[i * 3 + 1] = -s(o + 2) / 4096; nor[i * 3 + 2] = -s(o + 4) / 4096; o += 8; uv[i * 2] = s(o) / 4096; uv[i * 2 + 1] = s(o + 2) / 4096; o += 4; for (let k = 0; k < 4; k++) col[i * 4 + k] = d.getUint8(o + k); o += 4; }
  let speed = 1; if (o + 20 <= d.byteLength && u(o) === 1) speed = d.getFloat32(o + 8, true) || 1;
  return { n, pos, nor, uv, col, speed, pic: picture(d, o, tex) };
}
// The picture sits at the end: either plain, or as runs of equal pixels after its own length.
function picture(d, from, kind) {
  if (!(kind & 4)) return null; const N = 128 * 128, px = new Uint16Array(N), end = d.byteLength, out = new Uint8Array(N * 4);
  if (!(kind & 8)) { const o = end - N * 2; if (o < from) return null; for (let i = 0; i < N; i++) px[i] = d.getUint16(o + i * 2, true); }
  else { let at = -1; for (let o = from; o + 4 < end; o += 4) { const len = d.getUint32(o, true); if (len > 4 && len <= N * 2 + 4096 && o + 4 + len <= end && end - (o + 4 + len) < 16) { at = o + 4; break; } } if (at < 0) return null; let i = 0, o = at; while (o + 2 <= end && i < N) { const c = d.getUint16(o, true); o += 2; if (c & 0x8000) { for (let k = 0x10000 - c; k > 0 && i < N && o + 2 <= end; k--, o += 2) px[i++] = d.getUint16(o, true); } else { if (o + 2 > end) break; const v = d.getUint16(o, true); o += 2; for (let k = c; k > 0 && i < N; k--) px[i++] = v; } } }
  for (let i = 0; i < N; i++) { const v = px[i]; out[i * 4] = (v & 31) * 8.226; out[i * 4 + 1] = ((v >> 5) & 31) * 8.226; out[i * 4 + 2] = ((v >> 10) & 31) * 8.226; out[i * 4 + 3] = 255; } return out;
}
// For a save without a readable icon: a small glass cube.
function cube() { const f = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]], p = [], q = [], uv = []; for (const [x, y, z] of f) { const a = [y || z ? 1 : 0, x ? 1 : 0, 0], n = [x, y, z], b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]], c = (i, j) => n.map((v, k) => (v + a[k] * i + b[k] * j) * 1.25 + (k === 1 ? 2.2 : 0)); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { p.push(...c(i, j)); q.push(...n); uv.push(0, 0); } } const n = 36, col = new Uint8Array(n * 4); for (let i = 0; i < n; i++) col.set([120, 160, 205, 128], i * 4); return { n, pos: [new Float32Array(p)], nor: new Float32Array(q), uv: new Float32Array(uv), col, speed: 1, pic: null }; }

const VS = `#version 300 es
in vec3 a, b, n; in vec2 t; in vec4 c; uniform float k, ang, asp, lift; out vec3 N; out vec2 T; out vec4 C; out float F;
void main() { vec3 p = mix(a, b, k) * .34; p.y -= .78; float s = sin(ang), o = cos(ang); p = vec3(p.x * o + p.z * s, p.y + lift, p.z * o - p.x * s); N = vec3(n.x * o + n.z * s, n.y, n.z * o - n.x * s); float e = .16; p = vec3(p.x, p.y * cos(e) - p.z * sin(e), p.y * sin(e) + p.z * cos(e)); p.z -= 4.2; F = clamp((-p.z - 3.) / 3.2, 0., 1.); T = t; C = c; gl_Position = vec4(p.x * 2.9 / asp, p.y * 2.9, (-p.z - 4.2) * .12 * -p.z, -p.z); }`;
const FS = `#version 300 es
precision highp float; in vec3 N; in vec2 T; in vec4 C; in float F; uniform sampler2D tex; uniform float has, lit, dim; out vec4 o;
void main() { vec3 n = normalize(N); float l = .46 + .62 * max(0., dot(n, normalize(vec3(.4, .8, .7)))) + .22 * max(0., dot(n, normalize(vec3(-.8, .1, .3)))); vec3 b = min(C.rgb * (has > .5 ? 1.95 : 1.), vec3(1.6)); if (has > .5) b *= texture(tex, T).rgb; float r = pow(1. - abs(n.z), 2.5); vec3 c = b * l * vec3(.93, .98, 1.06) + vec3(.10, .34, .5) * r * (.35 + lit); c = mix(c, vec3(.10, .15, .22), F * .22); o = vec4(c * dim, 1.) * dim; }`;

// saves: [{ el, icon: ArrayBuffer | null }]. Draws each one inside its element, only while visible.
export class Icons {
  constructor(canvas) {
    this.c = canvas; const g = (this.g = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' })); if (!g) return; const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(g.getShaderInfoLog(x)); return x; }; const p = (this.p = g.createProgram()); g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FS)); ['a', 'b', 'n', 't', 'c'].forEach((k, i) => g.bindAttribLocation(p, i, k)); g.linkProgram(p); g.useProgram(p); this.u = Object.fromEntries(['k', 'ang', 'asp', 'lift', 'has', 'lit', 'dim'].map((k) => [k, g.getUniformLocation(p, k)])); g.enable(g.DEPTH_TEST); g.enable(g.SCISSOR_TEST); this.list = []; this.t0 = performance.now();
  }
  set(saves) { const g = this.g; if (!g) return; this.drop(); const gem = cube(); this.list = saves.map((s, i) => { let m = null; try { m = s.icon && parseIcon(s.icon); } catch { /* not an icon after all */ } m ||= gem; const buf = (v, l, n, t = g.FLOAT, norm = false) => { const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, v, g.STATIC_DRAW); return { b, l, n, t, norm }; }, x = { el: s.el, n: m.n, speed: m.speed, off: i * 0.7, lit: 0, pos: m.pos.map((p) => buf(p, 0, 3)), rest: [buf(m.nor, 2, 3), buf(m.uv, 3, 2), buf(m.col, 4, 4, g.UNSIGNED_BYTE, true)], tex: null }; if (m.pic) { x.tex = g.createTexture(); g.bindTexture(g.TEXTURE_2D, x.tex); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 128, 128, 0, g.RGBA, g.UNSIGNED_BYTE, m.pic); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); } return x; }); this.run(); }
  run() { if (this.raf || !this.g) return; const f = (t) => { this.raf = requestAnimationFrame(f); if (!document.hidden) this.draw(t); }; this.raf = requestAnimationFrame(f); }
  draw(now) {
    const g = this.g, c = this.c, r0 = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio), W = Math.round(r0.width * dpr), H = Math.round(r0.height * dpr); if (!W || !H) return; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } g.scissor(0, 0, W, H); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); const t = Math.max(0, now - this.t0) / 1000, still = document.body.classList.contains('calm');
    for (const x of this.list) {
      const r = x.el.getBoundingClientRect(); if (r.bottom < r0.top || r.top > r0.bottom) continue; const X = (r.left - r0.left) * dpr, Y = H - (r.bottom - r0.top) * dpr, w = r.width * dpr, h = r.height * dpr, on = x.el.parentElement.matches(':hover, :focus, .on'); x.lit += ((on ? 1 : 0) - x.lit) * 0.12; g.viewport(X, Y, w, h); g.scissor(Math.max(0, X), Math.max(0, Y), w, h);
      const n = x.pos.length, p = (t * 2.4 * Math.min(3, Math.max(0.3, x.speed))) % n, i = Math.floor(p), put = (b, l) => { g.bindBuffer(g.ARRAY_BUFFER, b.b); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, b.n, b.t, b.norm, 0, 0); }; put(x.pos[i], 0); put(x.pos[(i + 1) % n], 1); x.rest.forEach((b) => put(b, b.l)); if (x.tex) g.bindTexture(g.TEXTURE_2D, x.tex);
      const q = this.u; g.uniform1f(q.k, n > 1 ? p - i : 0); g.uniform1f(q.ang, still ? 0.5 : t * (0.55 + x.lit * 0.9) + x.off); g.uniform1f(q.asp, w / h); g.uniform1f(q.lift, (still ? 0 : Math.sin(t * 1.1 + x.off) * 0.035) + x.lit * 0.08); g.uniform1f(q.has, x.tex ? 1 : 0); g.uniform1f(q.lit, x.lit); g.uniform1f(q.dim, Math.min(1, t * 1.6 - x.off * 0.1 + 0.2)); g.drawArrays(g.TRIANGLES, 0, x.n);
    }
  }
  drop() { const g = this.g; for (const x of this.list || []) { [...x.pos, ...x.rest].forEach((b) => g.deleteBuffer(b.b)); if (x.tex) g.deleteTexture(x.tex); } this.list = []; }
  close() { cancelAnimationFrame(this.raf); this.raf = 0; if (this.g) { this.drop(); this.g.getExtension('WEBGL_lose_context')?.loseContext(); } this.g = null; }
}
export const bytes = (b64) => { if (!b64) return null; const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; };
