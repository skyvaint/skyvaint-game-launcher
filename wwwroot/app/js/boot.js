// The startup: fog, towers (one for each of your games, taller the more you played), the name, then the auroras, whose
// lights gather into the menu. Everything is drawn and played live; any key skips it.
import { sky } from './sky.js';
import { sound } from './sound.js';
import { store } from './store.js';
import { library } from './library.js';
import { $ } from './ui.js';

// kind: full (8.6 s), short (from the name on, 3.9 s), off. Calls `enter` when the menu should come in.
export function boot(kind, enter) {
  const root = $('#boot'), word = $('.boot-word'), o = store.own.boot;
  document.body.classList.remove('cold');
  if (kind === 'off' || !sky.worker) { if (kind !== 'off') words(); return finish(kind === 'off' ? 0 : 1900); }
  const from = kind === 'short' ? 4.7 : 0, timers = [], offs = []; let over = false, hush = () => {};
  words(); root.hidden = false; sky.hours(library.towers()); sky.boot(from);
  if (o.sound !== 'off') hush = o.sound === 'mine' ? own(o.volume) : sound.boot(o.volume * Math.min(1, store.cfg.sound.master * 1.7), from);
  const late = (s, fn) => timers.push(setTimeout(fn, s * 1000));
  late(1.2, () => root.classList.add('late'));
  offs.push(sky.on('boot:word', () => { word.classList.add('in'); late(2.15, () => word.classList.add('away')); }));
  offs.push(sky.on('boot:aurora', () => late(2.25, () => end(false))));
  offs.push(sky.on('none', () => end(true)));
  late(14 - from, () => end(true)); // a sky that never answers must not keep you out

  const skip = (e) => { if (e.type === 'keydown' && /^(Shift|Control|Alt|Meta|Audio|Media|Volume)/.test(e.key)) return; e.preventDefault?.(); e.stopImmediatePropagation?.(); end(true); };
  for (const t of ['keydown', 'pointerdown']) addEventListener(t, skip, { capture: true });
  const pads = setInterval(() => { if ([...(navigator.getGamepads?.() || [])].some((p) => p && p.buttons.some((b) => b.pressed))) end(true); }, 60);

  function end(skipped) {
    if (over) return; over = true; clearInterval(pads); timers.forEach(clearTimeout); offs.forEach((f) => f && f());
    for (const t of ['keydown', 'pointerdown']) removeEventListener(t, skip, { capture: true });
    if (skipped) { sky.skip(); hush(0.9); word.classList.add('away'); }
    finish(skipped ? 420 : 0);
  }
  function finish(wait) { setTimeout(() => { enter(); setTimeout(() => { root.hidden = true; word.replaceChildren(); word.className = 'boot-word'; }, 900); }, wait); }
  function words() {
    word.className = 'boot-word';
    const said = (o.words || 'SKYVAINT').slice(0, 18), under = o.sub === '-' ? '' : (o.sub || 'UTILITY').slice(0, 30); word.style.setProperty('--mid', (said.length - 1) / 2); word.style.fontSize = said.length > 9 ? `${(8.6 * 9) / said.length}vw` : ''; if (o.style && o.style !== 'mist') word.dataset.style = o.style; else delete word.dataset.style; word.setAttribute('aria-label', `${said} ${under}`);
    word.replaceChildren(...[...said].map((c, i) => { const s = document.createElement('span'); s.textContent = c === ' ' ? '\u00a0' : c; s.style.setProperty('--i', i); return s; }));
    if (under) { const u = document.createElement('small'); u.className = 'boot-sub'; u.textContent = under; word.append(u); }
  }
}

// Your own file (the sound 3.x used, or one you picked), faded out as the menu settles.
function own(volume) {
  const a = new Audio(store.cfg.fx?.introSound || '../audio/intro.mp3'); a.volume = Math.min(1, volume); a.play().catch(() => {});
  let t = setTimeout(() => fade(3), 9000);
  function fade(s) { clearTimeout(t); const v = a.volume, t0 = performance.now(), id = setInterval(() => { const k = (performance.now() - t0) / (s * 1000); a.volume = Math.max(0, v * (1 - k)); if (k >= 1) { clearInterval(id); a.pause(); a.src = ''; } }, 40); }
  return fade;
}
