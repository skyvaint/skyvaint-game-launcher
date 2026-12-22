// The top of every place: its name, its views, and room for a few controls. And the line along the bottom.
import { $, $$, el, esc, icon, menu } from './ui.js';
import { cap, act, input } from './input.js';
import { sound } from './sound.js';

// views: [[id, 'Label'], …]. Returns { bar, body, right, show(view), badge(view, n) }; call show() once you hold it.
export function frame(root, { title, views = [], onView, home }) {
  const bar = el(`<header class="bar"><button class="title" title="Back to the menu">${esc(title)}</button><div class="views" role="tablist"></div><div class="right"></div></header>`), body = el('<div class="body"></div>');
  $('.title', bar).onclick = () => { sound.play('back'); home(); };
  const tabs = $('.views', bar);
  for (const [id, label] of views) { const b = el(`<button class="view" role="tab" data-v="${id}">${esc(label)}<sup hidden></sup></button>`); b.onclick = () => { if (f.view !== id) { sound.play('toggle'); f.show(id); } }; tabs.append(b); }
  // Views that have no room beside the buttons on the right go under "More"; the one you are in always stays.
  const more = el(`<button class="view more" aria-haspopup="menu" hidden>More${icon('down')}</button>`); tabs.append(more);
  const own = () => $$('.view[data-v]', tabs), away = () => own().filter((t) => t.hidden);
  more.onclick = () => menu(more, away().map((t) => ({ label: t.firstChild.textContent, sub: $('sup', t).hidden ? '' : $('sup', t).textContent, run: () => f.show(t.dataset.v) })));
  const fit = () => {
    if (!tabs.isConnected || !bar.clientWidth) return; const l = own(); l.forEach((t) => (t.hidden = false)); more.hidden = true;
    const room = tabs.clientWidth, gap = parseFloat(getComputedStyle(tabs).columnGap) || 0, w = l.map((t) => t.getBoundingClientRect().width + gap); if (w.reduce((a, b) => a + b, 0) - gap <= room + 1) return;
    more.hidden = false; const on = l.findIndex((t) => t.classList.contains('on')); let left = room - more.offsetWidth - (w[on] || 0), full = false;
    l.forEach((t, i) => { if (i === on) return; if (!full && w[i] <= left) left -= w[i]; else { full = true; t.hidden = true; } });
  };
  const f = {
    bar, body, right: $('.right', bar), view: null, views: views.map((v) => v[0]),
    show(v, ...args) {
      if (!f.views.includes(v)) v = f.views[0]; f.view = v;
      for (const t of own()) { t.classList.toggle('on', t.dataset.v === v); t.setAttribute('aria-selected', t.dataset.v === v); }
      f.right.replaceChildren(); body.replaceChildren(); onView(v, body, f, ...args); foot(); fit();
    },
    step(d) { if (f.views.length < 2) return false; const i = f.views.indexOf(f.view); f.show(f.views[(i + d + f.views.length) % f.views.length]); sound.play('toggle'); return true; },
    badge(v, n) { const s = $(`.view[data-v="${v}"] sup`, tabs); if (s) { s.hidden = !n; s.textContent = n || ''; fit(); } },
  };
  root.replaceChildren(bar, body); const eye = new ResizeObserver(fit); eye.observe(bar); eye.observe(f.right); return f;
}

// Key hints: [action, words, what a click does (default: the same as the key)]
export function foot() {
  const s = input.screen, l = (s && s.hints && s.hints()) || [], r = (s && s.side && s.side()) || [], make = ([a, t, fn]) => { const b = el(`<button class="hint" tabindex="-1">${cap(a)}${esc(t)}</button>`); b.onclick = (e) => (fn ? fn(e) : act(a, e)); return b; };
  $('#hints').replaceChildren(...l.filter(Boolean).map(make)); const st = $('#status'); $$('.hint', st).forEach((n) => n.remove()); st.append(...r.map(make));
}
addEventListener('device', foot);
export { icon };
