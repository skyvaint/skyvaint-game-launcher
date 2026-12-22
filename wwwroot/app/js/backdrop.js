// The scene behind everything: weather, lights, grids, or a picture, GIF or video of your own. It is drawn by its own
// worker, stands still whenever nobody can see it, and is not there at all while it is off.
import { store } from './store.js';
import { $, el, esc } from './ui.js';
import { on } from './host.js';

export const SCENES = [['off', 'Nothing', 'Only the planet'], ['rain', 'Rain', 'Falling light, with a little wind'], ['snow', 'Snow', 'Slow and soft'], ['embers', 'Embers', 'Sparks going up'], ['fireflies', 'Fireflies', 'They blink and wander'], ['petals', 'Petals', 'Turning as they fall'], ['bubbles', 'Bubbles', 'Rising from below'],
  ['hyper', 'Star flight', 'Stars coming toward you'], ['meteors', 'Meteor shower', 'One after another'], ['orbits', 'Orbits', 'Small worlds on their paths'], ['net', 'Constellations', 'Points that find each other'], ['grid', 'Neon grid', 'A road to the horizon'], ['hex', 'Hexagons', 'Cells that light up'], ['circuit', 'Circuits', 'Signals on their way'],
  ['waves', 'Waves', 'Lines like water'], ['cloth', 'Dot sea', 'A sheet of points, rolling'], ['sonar', 'Sonar', 'Rings going out'], ['code', 'Falling code', 'Signs in columns'], ['bokeh', 'Soft lights', 'Big, slow and out of focus'], ['plasma', 'Plasma', 'Colours that flow into each other'], ['confetti', 'Confetti', 'For good days'], ['mine', 'My own', 'A picture, a GIF or a video']];
let worker = null, cv = null, wall = null, sig = '', colours = ['#28c8ff', '#8f5bff', '#ffffff']; const why = new Set();
const post = (m) => worker?.postMessage(m), run = () => { const go = why.size === 0; post({ t: 'run', on: go }); if (wall?.tagName === 'VIDEO') go ? wall.play().catch(() => {}) : wall.pause(); };
export const hold = (k, yes) => { if (yes) why.add(k); else why.delete(k); run(); };
function draw(kind) {
  if (kind === 'off' || kind === 'mine' || !('OffscreenCanvas' in window)) { worker?.terminate(); worker = null; cv?.remove(); cv = null; return; }
  if (!worker) {
    cv = el('<canvas id="back" aria-hidden="true"></canvas>'); $('#sky').after(cv); worker = new Worker(new URL('./back.worker.js', import.meta.url)); const off = cv.transferControlToOffscreen();
    worker.postMessage({ t: 'init', canvas: off, w: innerWidth, h: innerHeight }, [off]); run();
  }
}
const film = (u) => /\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(u);
function own(b) {
  const u = b.kind === 'mine' ? b.file : '', now = [u, b.fit].join('|'); if (now !== sig) { sig = now; if (wall) { wall.pause?.(); wall.removeAttribute('src'); wall.remove(); } wall = null; if (u) { wall = film(u) ? el(`<video id="wall" src="${esc(u)}" muted loop autoplay playsinline aria-hidden="true"></video>`) : el(`<img id="wall" src="${esc(u)}" alt="" aria-hidden="true">`); wall.muted = true; $('#sky').after(wall); run(); } }
  if (wall) wall.style.cssText = `object-fit:${b.fit};filter:${b.blur ? `blur(${b.blur}px) ` : ''}brightness(${(1 - b.dim).toFixed(2)});scale:${b.blur ? 1 + b.blur / 260 : 1}`;
}
export function dress(c, calm) {
  const b = store.own.back; if (c) colours = c; document.body.dataset.back = b.kind; document.documentElement.style.setProperty('--bp', b.places); draw(b.kind); own(b);
  post({ t: 'cfg', cfg: { kind: b.kind, amount: b.amount, speed: calm ? 0 : b.speed, size: b.size, light: b.light, colours } });
}
let timer = 0; addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => post({ t: 'size', w: innerWidth, h: innerHeight }), 90); });
let at = 0; addEventListener('pointermove', (e) => { const n = performance.now(); if (!worker || n - at < 33) return; at = n; post({ t: 'pointer', x: e.clientX, y: e.clientY }); }, { passive: true });
document.addEventListener('visibilitychange', () => hold('hidden', document.hidden)); on('mode', (m) => hold('away', m.mode === 'hidden'));
