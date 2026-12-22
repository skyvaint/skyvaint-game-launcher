// One wallpaper, drawn into any box: the desktop (desktop.js) and the live preview in Extras, Desktop
// (app/js/sections/wall.js) both use this file, so what you design is what you get.
//   const art = SVArt.mount(box);  art.set(look, theme);  art.pause(true);  art.stop();
// Layers from back to front: the background (colour, gradient, picture, video, slides, moving light), a scene with
// particles (app/js/back.worker.js), a planet with a ring, a shade for the corners, and a clock or your own words.
// It takes no input, reads nothing and sends nothing.
(() => {
  const here = document.currentScript.src, FILM = /\.(mp4|webm|mov|m4v|ogv)(\?|$)/i;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, d) => (Number.isFinite(+v) && v !== '' && v != null ? +v : d);
  const make = (tag, cls, into) => { const n = document.createElement(tag); n.className = cls; into.append(n); return n; };
  if (!document.getElementById('sv-art')) {
    const st = document.createElement('style'); st.id = 'sv-art';
    st.textContent = `.wa{position:absolute;inset:0;overflow:hidden;container-type:size;background:#000}.wa>*,.wa-b>*{position:absolute;inset:0;width:100%;height:100%}.wa-b{overflow:hidden}.wa-b>img,.wa-b>video{transition:opacity 1.6s ease}
.wa canvas{display:block}.wa .wa-g{inset:-35%;width:170%;height:170%}.wa-g.go{animation:wa-g calc(46s/var(--v,1)) ease-in-out infinite alternate}@keyframes wa-g{0%{transform:translate(-12%,-8%) rotate(0)}50%{transform:translate(9%,6%) rotate(24deg)}100%{transform:translate(-4%,12%) rotate(-18deg)}}
.wa .zoom{animation:wa-z 50s ease-in-out infinite alternate}@keyframes wa-z{to{transform:scale(1.14) translate(1.6%,-1.2%)}}.wa.halt .wa-g,.wa.halt .zoom{animation-play-state:paused}
.wa-v,.wa-n,.wa-d{pointer-events:none}.wa-n{opacity:0;background-size:180px 180px}.wa>.wa-t{inset:auto;width:max-content;height:auto;max-width:96%;text-align:center;line-height:1.06;white-space:pre-line;color:#fff;transform:translate(-50%,-50%)}.wa-t b{display:block;font-weight:inherit;font-variant-numeric:tabular-nums;letter-spacing:-.01em}.wa-t span{display:block;font-size:.27em;letter-spacing:.06em;opacity:.82;margin-top:.5em}.wa-t i{display:block;font-style:normal;font-size:.34em;margin-top:.55em}`;
    document.head.append(st);
  }

  // Live effects: plain 2D canvas, capped frame rate, drawn at a lower resolution and scaled up (they're soft anyway).
  function startFx(canvas, name, a, b, speed, fps) {
    const g = canvas.getContext('2d');
    // Any CSS colour → #rrggbb, so an alpha can be added to it ('#ff1f1f' + '88').
    const hex = (c) => { g.fillStyle = '#000'; g.fillStyle = c; const v = g.fillStyle; if (/^#[0-9a-f]{6}$/i.test(v)) return v; const m = v.match(/\d+(\.\d+)?/g) || [0, 0, 0]; return '#' + m.slice(0, 3).map((n) => (+n | 0).toString(16).padStart(2, '0')).join(''); };
    a = hex(a); b = hex(b);
    const k = name === 'lines' || name === 'grid' ? 1 : 0.5; // sharp effects at full size, soft ones at half
    let W = 0, H = 0, raf = 0, last = 0, t = 0, dead = false;
    const size = () => { W = canvas.width = Math.max(2, Math.round((canvas.clientWidth || innerWidth) * k)); H = canvas.height = Math.max(2, Math.round((canvas.clientHeight || innerHeight) * k)); };
    size();
    const rnd = (n) => Math.random() * n;
    const stars = Array.from({ length: 220 }, () => ({ x: rnd(1), y: rnd(1), z: rnd(1) }));
    const lines = Array.from({ length: 14 }, (_, i) => ({ y: rnd(1), sp: 0.3 + rnd(1), w: 1 + rnd(2), hue: i % 2 }));
    let seen = performance.now(), on = true;
    const step = (now) => {
      if (dead || !on) return;
      seen = performance.now();
      raf = requestAnimationFrame(step);
      if (now - last < 1000 / fps) return;
      const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
      last = now; t += dt * speed;
      if (name === 'aurora' || name === 'storm') {
        g.fillStyle = '#05040a'; g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < (name === 'storm' ? 9 : 4); i++) {
          const x = W * (0.5 + 0.4 * Math.sin(t * 0.13 + i * 1.7)), y = H * (0.5 + 0.35 * Math.cos(t * 0.11 + i * 2.3));
          const r = Math.max(W, H) * (0.35 + 0.1 * Math.sin(t * 0.2 + i));
          const gr = g.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, (i % 2 ? a : b) + '88'); gr.addColorStop(1, '#0000');
          g.fillStyle = gr; g.fillRect(0, 0, W, H);
        }
        g.globalCompositeOperation = 'source-over';
      } else if (name === 'stars') {
        g.fillStyle = '#020205'; g.fillRect(0, 0, W, H);
        for (const s of stars) {
          s.z -= dt * 0.08 * speed; if (s.z <= 0.01) { s.z = 1; s.x = rnd(1); s.y = rnd(1); }
          const px = W / 2 + (s.x - 0.5) * W / s.z, py = H / 2 + (s.y - 0.5) * H / s.z;
          const r = Math.max(0.5, (1 - s.z) * 2.4);
          g.fillStyle = s.z < 0.3 ? a : '#ffffff'; g.globalAlpha = 1 - s.z;
          g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
        }
        g.globalAlpha = 1;
      } else if (name === 'grid') {
        g.fillStyle = '#04030a'; g.fillRect(0, 0, W, H);
        const hz = H * 0.55; g.strokeStyle = a; g.lineWidth = 1.2;
        const sky = g.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#000'); sky.addColorStop(1, b + '66');
        g.fillStyle = sky; g.fillRect(0, 0, W, hz);
        for (let i = -20; i <= 20; i++) { g.globalAlpha = 0.6; g.beginPath(); g.moveTo(W / 2 + i * 12, hz); g.lineTo(W / 2 + i * W / 6, H); g.stroke(); }
        for (let j = 0; j < 14; j++) { const p = ((j + (t * 0.6) % 1) / 14) ** 2; const y = hz + p * (H - hz); g.globalAlpha = p; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
        g.globalAlpha = 1;
      } else if (name === 'lines') {
        g.fillStyle = 'rgba(3,3,6,.35)'; g.fillRect(0, 0, W, H);
        for (const l of lines) {
          const x = ((t * 140 * l.sp + l.y * 9999) % (W + 600)) - 300;
          const gr = g.createLinearGradient(x - 300, 0, x, 0); gr.addColorStop(0, '#0000'); gr.addColorStop(1, l.hue ? a : b);
          g.strokeStyle = gr; g.lineWidth = l.w; g.beginPath(); g.moveTo(x - 300, l.y * H); g.lineTo(x, l.y * H); g.stroke();
        }
      } else { // waves
        g.fillStyle = '#04030a'; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 5; i++) {
          g.beginPath(); g.moveTo(0, H);
          for (let x = 0; x <= W; x += 8) g.lineTo(x, H * (0.55 + i * 0.07) + Math.sin(x / W * 6 + t * (0.6 + i * 0.2) + i) * H * 0.05);
          g.lineTo(W, H); g.closePath(); g.fillStyle = (i % 2 ? a : b) + '33'; g.fill();
        }
      }
    };
    raf = requestAnimationFrame(step);
    return { stop() { dead = true; cancelAnimationFrame(raf); }, size, run(v) { if (v === on) return; on = v; seen = performance.now(); if (v) raf = requestAnimationFrame(step); }, age: () => (on ? performance.now() - seen : 0) };
  }

  // ---- a planet with a ring of dust that really goes round it
  function planet(canvas, fps) {
    const g = canvas.getContext('2d'); let o = {}, W = 0, H = 0, raf = 0, last = 0, t = 0, dead = false, on = true, bits = [], ball = null;
    const size = () => { const r = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(canvas.clientWidth * r), h = Math.round(canvas.clientHeight * r); if (w && h && (w !== W || h !== H)) { W = canvas.width = w; H = canvas.height = h; ball = null; } };
    const rgb = (c) => { const n = parseInt(c.slice(1), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; }, css = (c, a) => `rgba(${rgb(c)},${a})`;
    const dust = () => { bits = Array.from({ length: 1500 }, (_, i) => { const k = Math.random(), gap = k > 0.62 && k < 0.69; return { r: 1.42 + (gap ? 0.62 : k) * 1.02, a: Math.random() * 7, s: 0.5 + Math.random() * 1.4, l: 0.45 + Math.random() * 0.55, c: i % 3 ? 0 : 1, y: (Math.random() - 0.5) * 0.02 }; }); };
    const sphere = (R) => {
      const c = document.createElement('canvas'), d = c.width = c.height = Math.ceil(R * 3.2), x = c.getContext('2d'), m = d / 2;
      let l = x.createRadialGradient(m, m, R * 0.9, m, m, R * 1.55); l.addColorStop(0, css(o.a, 0.42)); l.addColorStop(0.35, css(o.a, 0.12)); l.addColorStop(1, css(o.a, 0)); x.fillStyle = l; x.fillRect(0, 0, d, d);
      x.save(); x.beginPath(); x.arc(m, m, R, 0, 7); x.clip(); x.fillStyle = '#02040a'; x.fillRect(0, 0, d, d);
      l = x.createRadialGradient(m - R * 0.55, m - R * 0.62, R * 0.05, m - R * 0.2, m - R * 0.25, R * 1.35); l.addColorStop(0, css(o.b, 0.75)); l.addColorStop(0.35, css(o.a, 0.4)); l.addColorStop(0.75, css(o.a, 0.06)); l.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = l; x.fillRect(0, 0, d, d);
      x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 11; i++) { const y = m - R + ((i + 0.5) / 11) * R * 2, h = R * (0.05 + 0.05 * ((i * 7) % 5) / 5), k = x.createLinearGradient(0, y - h, 0, y + h); k.addColorStop(0, css(o.a, 0)); k.addColorStop(0.5, css(i % 2 ? o.a : o.b, 0.1)); k.addColorStop(1, css(o.a, 0)); x.fillStyle = k; x.fillRect(m - R, y - h, R * 2, h * 2); }
      l = x.createRadialGradient(m + R * 0.06, m + R * 0.07, R * 0.87, m, m, R); l.addColorStop(0, css(o.a, 0)); l.addColorStop(0.45, css(o.a, 0.14)); l.addColorStop(0.85, css(o.a, 0.55)); l.addColorStop(1, css(o.a, 0.95)); x.fillStyle = l; x.fillRect(0, 0, d, d); x.restore(); return c;
    };
    const draw = () => {
      size(); if (!W) return; const R = H * 0.5 * o.size, cx = W * o.x, cy = H * o.y, tilt = (o.tilt * Math.PI) / 180, sq = 0.26; g.clearRect(0, 0, W, H); if (!ball) ball = sphere(R);
      const half = (front) => { if (!o.ring) return; g.globalCompositeOperation = 'lighter'; const ct = Math.cos(tilt), sn = Math.sin(tilt), k = H / 1080; for (const p of bits) { const a = p.a + t * 0.24 / p.r ** 1.5, s = Math.sin(a); if (s > 0 !== front) continue; const x = Math.cos(a) * p.r * R, y = (s * p.r * sq + p.y) * R; g.globalAlpha = p.l * o.ring * (front ? 1 : 0.6); g.fillStyle = p.c ? o.b : o.a; const z = Math.max(0.7, p.s * k * (1.1 + o.size)); g.fillRect(cx + x * ct - y * sn, cy + x * sn + y * ct, z, z); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; };
      half(false); g.drawImage(ball, cx - ball.width / 2, cy - ball.height / 2); half(true);
    };
    const step = (now) => { raf = 0; if (dead || !on) return; if (o.spin) raf = requestAnimationFrame(step); if (now - last < 1000 / fps() - 2) return; const d = Math.min(0.1, (now - last) / 1000 || 0); last = now; t += d * o.spin; draw(); };
    const go = () => { if (!raf && on && !dead) raf = requestAnimationFrame(step); }; dust(); const ro = new ResizeObserver(() => { last = 0; draw(); }); ro.observe(canvas);
    return { set(n) { o = n; ball = null; draw(); go(); }, run(v) { on = v; if (v) go(); }, stop() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); } };
  }

  // ---- the whole thing
  const NOISE = () => { const c = document.createElement('canvas'); c.width = c.height = 180; const x = c.getContext('2d'), d = x.createImageData(180, 180); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return `url(${c.toDataURL()})`; };
  function mount(box) {
    const root = make('div', 'wa', box), B = make('div', 'wa-b', root), D = make('div', 'wa-d', root), P = {}, shade = make('div', 'wa-v', root), grain = make('div', 'wa-n', root), T = make('div', 'wa-t', root);
    let w = {}, look = {}, halt = false, dead = false, keys = {}, light = null, worker = null, scene = null, ball = null, beat = performance.now(), slide = 0, clock = 0, at = 0;
    const colours = () => [w.colorA || look.accent || '#28c8ff', w.colorB || look.accent2 || '#8f5bff', w.colorC || '#ffffff'], changed = (k, v) => { const s = JSON.stringify(v), yes = keys[k] !== s; keys[k] = s; return yes; };
    const flat = (c) => { const x = make.c ||= document.createElement('canvas').getContext('2d'); x.fillStyle = '#000'; x.fillStyle = c; return /^#[0-9a-f]{6}$/i.test(x.fillStyle) ? x.fillStyle : '#28c8ff'; };
    function base() {
      const kind = w.kind || 'none', [a, b] = colours();
      if (!changed('base', [kind, w.src, w.list, w.every, w.mix, w.zoom, kind === 'vfx' && [w.vfx, a, b, w.speed, w.fps], kind === 'gradient' && [w.stops, w.angle, w.shape], w.still])) { for (const v of B.querySelectorAll('video')) v.playbackRate = clamp(num(w.speed, 1), 0.25, 3); return; }
      if (light) { light.stop(); light = null; } clearInterval(slide); for (const v of B.querySelectorAll('video')) { v.pause(); v.removeAttribute('src'); v.load(); } B.replaceChildren(); const cls = w.zoom ? 'zoom' : '';
      if (kind === 'image' && w.src) { const i = make('img', cls, B); i.src = w.src; i.alt = ''; }
      else if (kind === 'video' && w.src) { const v = make('video', cls, B); v.muted = v.loop = v.playsInline = true; v.src = w.src; v.playbackRate = clamp(num(w.speed, 1), 0.25, 3); if (!halt) v.play().catch(() => {}); }
      else if (kind === 'slides' && (w.list || []).length) {
        const l = w.list; const next = () => { const u = l[w.mix ? Math.floor(Math.random() * l.length) : at++ % l.length], film = FILM.test(u), n = make(film ? 'video' : 'img', cls, B), old = [...B.children].slice(0, -1); n.style.opacity = 0; const show = () => { n.style.opacity = 1; setTimeout(() => old.forEach((o) => o.remove()), 1700); }; if (film) { n.muted = n.loop = n.playsInline = true; n.onloadeddata = show; n.src = u; n.play().catch(() => {}); } else { n.onload = show; n.onerror = () => n.remove(); n.src = u; } };
        next(); if (l.length > 1) slide = setInterval(() => { if (!halt) next(); }, clamp(num(w.every, 10), 0.1, 1440) * 60000);
      } else if (kind === 'gradient') { const n = make('div', 'wa-g ' + (w.still ? '' : 'go'), B), s = (w.stops || []).filter(Boolean); if (s.length < 2) s.push('#02040a', '#0b1f3a'); n.style.background = w.shape === 'round' ? `radial-gradient(circle at 50% 50%, ${[...s].reverse().join(', ')} 72%)` : `linear-gradient(${num(w.angle, 160)}deg, ${s.join(', ')})`; }
      else if (kind === 'vfx') { const c = make('canvas', '', B); light = startFx(c, w.vfx || 'aurora', flat(a), flat(b), num(w.speed, 1), num(w.fps, 30)); }
    }
    function particles() {
      const k = w.fx || ''; if (!k || k === 'off') { worker?.terminate(); worker = null; scene?.remove(); scene = null; keys.fx = ''; return; }
      if (!worker) {
        scene = document.createElement('canvas'); D.after(scene); const r = Math.min(devicePixelRatio || 1, 1.25), W = () => [Math.max(2, Math.round((root.clientWidth || innerWidth) * r)), Math.max(2, Math.round((root.clientHeight || innerHeight) * r))], [cw, ch] = W(), off = scene.transferControlToOffscreen();
        worker = new Worker(new URL('../app/js/back.worker.js', here)); worker.onmessage = () => { beat = performance.now(); }; worker.postMessage({ t: 'init', canvas: off, w: cw, h: ch }, [off]); worker.postMessage({ t: 'run', on: !halt }); keys.fx = ''; beat = performance.now(); let was = cw + '|' + ch; root.svSize = () => { const n = W(), s = n.join('|'); if (worker && s !== was) { was = s; worker.postMessage({ t: 'size', w: n[0], h: n[1] }); } };
      }
      const cfg = { kind: k, amount: num(w.fxAmount, 1), speed: num(w.fxSpeed, 1), size: num(w.fxSize, 1), light: num(w.fxLight, 1), colours: colours().map(flat), fps: num(w.fps, 30), beat: true }; if (changed('fx', cfg)) worker.postMessage({ t: 'cfg', cfg });
    }
    function saturn() {
      const p = w.planet || {}; if (!p.on) { ball?.stop(); ball = null; P.c?.remove(); P.c = null; keys.p = ''; return; }
      if (!ball) { P.c = document.createElement('canvas'); shade.before(P.c); ball = planet(P.c, () => num(w.fps, 30)); ball.run(!halt); keys.p = ''; } const [a, b] = colours();
      const o = { x: num(p.x, 50) / 100, y: num(p.y, 50) / 100, size: num(p.size, 0.42), ring: num(p.ring, 1), tilt: num(p.tilt, -14), spin: num(p.spin, 1), a: flat(p.a || a), b: flat(p.b || b) }; if (changed('p', o)) ball.set(o);
    }
    function words() {
      const t = w.text || {}, any = t.clock || t.date || (t.say || '').trim(); T.hidden = !any; if (!any) { T.replaceChildren(); return; } const now = new Date(), parts = [];
      if (t.clock) parts.push(['b', now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...(t.seconds ? { second: '2-digit' } : {}), hour12: t.h12 === true }).replace(/\s?[AP]M/i, (m) => (t.h12 ? m : ''))]); if (t.date) parts.push([t.clock ? 'span' : 'b', now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })]); if ((t.say || '').trim()) parts.push([t.clock || t.date ? 'i' : 'b', t.say]);
      if (changed('t', parts)) T.replaceChildren(...parts.map(([tag, s]) => { const n = document.createElement(tag); n.textContent = s; return n; }));
      const c = t.color || '#ffffff', s = num(t.size, 14); if (changed('ts', [t, c])) { T.style.cssText = `left:${num(t.x, 50)}%;top:${num(t.y, 50)}%;font:${t.weight || 300} ${s}cqh/1.06 "${String(t.font || 'Segoe UI Variable Display').replace(/["\\;]/g, '')}","Segoe UI",sans-serif;color:${flat(c)};opacity:${num(t.light, 1)};text-shadow:${t.glow === false ? 'none' : `0 0 ${s * 0.16}cqh ${flat(t.glowColor || colours()[0])}`}`; }
    }
    const tick = () => { if (!dead && !T.hidden) words(); }; clock = setInterval(tick, 1000);
    const ro = new ResizeObserver(() => { root.svSize?.(); light?.size?.(); }); ro.observe(root);
    return {
      root, text: T,
      set(n, l) {
        w = n || {}; look = l || look; root.style.background = w.color || '#000'; B.style.setProperty('--v', clamp(num(w.speed, 1), 0.1, 4)); base();
        for (const n2 of B.querySelectorAll('img, video')) n2.style.objectFit = w.fit || 'cover'; const f = [w.blur && `blur(${w.blur}px)`, w.sat != null && +w.sat !== 1 && `saturate(${w.sat})`, w.con != null && +w.con !== 1 && `contrast(${w.con})`, w.hue && `hue-rotate(${w.hue}deg)`].filter(Boolean).join(' '); B.style.filter = f; B.style.scale = w.blur ? String(1 + w.blur / 200) : '';
        D.style.cssText = `background:#000;opacity:${num(w.dim, 0)}`; particles(); saturn(); shade.style.background = w.vig ? `radial-gradient(ellipse at 50% 48%, transparent 42%, rgba(0,0,0,${clamp(num(w.vig, 0), 0, 1)}) 108%)` : 'none'; if (w.grain && !grain.style.backgroundImage) grain.style.backgroundImage = NOISE(); grain.style.opacity = num(w.grain, 0) * 0.22; words();
      },
      pause(v) { halt = v; root.classList.toggle('halt', v); light?.run(!v); worker?.postMessage({ t: 'run', on: !v }); ball?.run(!v); for (const x of B.querySelectorAll('video')) v ? x.pause() : x.play().catch(() => {}); beat = performance.now(); },
      // How long the moving parts have been without a picture, for the watch in desktop.js.
      age: () => Math.max(light ? light.age() : 0, worker && num(w.fxSpeed, 1) > 0 ? performance.now() - beat : 0),
      // The last picture stays, nothing runs any more (for the small pictures of the ready looks).
      freeze() { this.pause(true); clearInterval(clock); clearInterval(slide); ro.disconnect(); const n = worker; worker = null; setTimeout(() => n?.terminate(), 60); },
      stop() { dead = true; clearInterval(clock); clearInterval(slide); ro.disconnect(); light?.stop(); ball?.stop(); worker?.terminate(); for (const v of B.querySelectorAll('video')) { v.pause(); v.removeAttribute('src'); v.load(); } root.remove(); },
    };
  }
  window.SVArt = { mount };
})();
