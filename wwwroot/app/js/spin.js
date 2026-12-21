// Keep turning the ring one way (hold a key or the stick, or keep the wheel going) and it runs by itself, faster the longer
// you hold, for as long as you like. Let go and it settles on the nearest word.
import { planet } from './planet.js';
import { fx } from './fx.js';
import { sound } from './sound.js';
import { rumble } from './input.js';
import { $, still } from './ui.js';

const WAIT = 900, LONG = 5000; // ms of turning before it runs by itself, and until it is at its fastest
let dir = 0, from = 0, at = 0, n = 0, raf = 0, last = 0, settle = null, beat = 0;

// One more turn the same way. True: the ring is running by itself, so the menu leaves the words alone.
export function turning(d, done) {
  if (still() || !planet.on) return false;
  const now = performance.now(); if (d !== dir || now - at > (n < 3 ? 720 : 330)) { dir = d; from = now; n = 0; }
  at = now; n++; settle = done; if (raf) return true;
  if (now - from < WAIT) return false;
  last = now; raf = requestAnimationFrame(run); return true;
}
function run(now) {
  raf = 0; const p = Math.min(1, Math.max(0, (now - from - WAIT) / LONG)), dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (now - at > 360 || !planet.on) { fx.charge(0); $('#words').style.opacity = ''; n = 0; dir = 0; const i = planet.rest(); if (planet.on && settle) settle(i); return; }
  planet.spin(dir * dt * (3 + p * p * 30)); fx.charge(p); $('#words').style.opacity = String(1 - p * 0.6);
  if (now - beat > 520 - 380 * p) { beat = now; sound.play('nav', 0.35 + p * 0.3); rumble(0.1 + p * 0.3, 50); }
  raf = requestAnimationFrame(run);
}
