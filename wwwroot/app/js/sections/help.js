// Help: a guide for each thing, with a picture of the real page and numbers where to look. "Show me" goes there and lights
// up the spot. The words and the places are in help-data.js; the pictures are taken from the page by tools/help_shots.py.
import { app } from '../main.js';
import { store, save } from '../store.js';
import { sound } from '../sound.js';
import { start as tour } from '../tour.js';
import { LINKS } from '../links.js';
import { send } from '../host.js';
import { TOPICS, KEYS, spot } from '../help-data.js';
import { $, $$, el, esc, icon, button, toast, debounce, layer } from '../ui.js';

let find = '';
export function helpView(body, header, args = {}) {
  const box = el('<div class="hp"><nav class="hp-l"><div class="hp-list scroll" role="tablist" aria-label="Guides"></div></nav><article class="hp-a scroll"></article></div>'), list = $('.hp-list', box), page = $('.hp-a', box);
  const field = el(`<label class="field hp-find">${icon('search')}<input placeholder="What do you need?" spellcheck="false" autocomplete="off"></label>`), inp = $('input', field); inp.value = find; $('.hp-l', box).prepend(field); body.append(box);
  let at = TOPICS.some((t) => t.id === args.topic) ? args.topic : args.topic === 'keys' ? 'keys' : store.own.extras.help || 'start';
  const all = [...TOPICS, { id: 'keys', name: 'Keys', ic: 'keyboard', sub: 'Every shortcut', words: KEYS.flat().join(' '), steps: [] }], text = (t) => [t.name, t.sub, t.words, t.more, ...t.steps.flat()].join(' ').toLowerCase();
  const rows = () => { const w = find.toLowerCase().split(/\s+/).filter(Boolean), l = all.filter((t) => w.every((x) => text(t).includes(x))); list.replaceChildren(...l.map((t) => { const b = el(`<button role="tab" aria-selected="${t.id === at}" class="${t.id === at ? 'on' : ''}">${icon(t.ic)}<span><b>${esc(t.name)}</b><small>${esc(t.sub)}</small></span></button>`); b.onclick = () => { at = t.id; store.own.extras.help = at; save(); sound.play('nav'); rows(); open(); $('.on', list)?.focus({ preventScroll: true }); }; return b; })); if (!l.length) { const n = el('<p class="empty"><b>No guide for that</b>Try another word, or ask in the Discord.<br></p>'); if (LINKS.discord) n.append(button('Open the Discord', () => send('openUrl', { url: LINKS.discord }), { quiet: true, ic: 'chat' })); list.append(n); } };
  const open = () => {
    const t = all.find((x) => x.id === at) || all[0]; page.scrollTop = 0;
    if (t.id === 'keys') { page.replaceChildren(el(`<header><h2>Keys</h2><p>${esc(t.sub)}</p></header>`), el(`<dl class="hp-keys">${KEYS.map(([k, v]) => `<div><dt>${k.split(/( \+ | and |, )/).map((p) => (/^( \+ | and |, )$/.test(p) ? `<i>${esc(p)}</i>` : `<kbd>${esc(p)}</kbd>`)).join('')}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`)); return; }
    const head = el(`<header><h2>${esc(t.name)}</h2><p>${esc(t.sub)}</p><div class="hp-acts"></div></header>`), pic = el(`<figure class="hp-pic"><img src="img/help/${t.shot}.jpg" alt="${esc(t.name)}: the page, with numbers where to look" width="1440" height="810"></figure>`), steps = el('<ol class="hp-steps"></ol>'); $('img', pic).onerror = () => pic.remove();
    $('.hp-acts', head).append(button(t.go.length ? 'Take me there' : 'Show me on the menu', () => show(t, 0), { main: true, ic: 'next' })); if (t.id === 'start') $('.hp-acts', head).append(button('Take the tour', () => tour(), { ic: 'play' }));
    steps.append(...t.steps.map(([, n, say], i) => { const li = el(`<li><i>${i + 1}</i><div><b>${esc(n)}</b><p>${esc(say)}</p></div></li>`); if (!t.quiet) li.append(button('Show me', () => show(t, i), { quiet: true, ic: 'eye' })); return li; }));
    $('img', pic).onclick = () => { const n = el(`<div class="veil hp-big"><img src="img/help/${t.shot}.jpg" alt=""></div>`), l = layer(n, { action: (a) => (a === 'back' ? (l.close(), true) : false) }); n.onclick = () => l.close(); sound.play('open'); };
    page.replaceChildren(head, pic, steps, ...(t.more ? [el(`<p class="note">${esc(t.more)}</p>`)] : []));
  };
  inp.oninput = debounce(() => { find = inp.value.trim(); rows(); }, 120); rows(); open();
}
// Goes to the page a guide is about and lights up one spot on it for a few seconds, or until you press something.
async function show(t, i) {
  sound.play('confirm'); if (t.go.length) await app.go(...t.go); else await app.home(); let n = null; for (let k = 0; k < 24 && !n; k++) { await new Promise((ok) => setTimeout(ok, 150)); if (k > 5) n = spot(t.steps[i][0]); }
  if (!n) return t.quiet ? undefined : toast(`${t.steps[i][1]} is not on the page right now`); n.scrollIntoView({ block: 'nearest' }); await new Promise((ok) => setTimeout(ok, 120)); const r = n.getBoundingClientRect(), under = r.bottom + 130 < innerHeight;
  const m = el(`<div class="hp-spot" aria-live="polite"><i style="left:${r.left - 8}px;top:${r.top - 8}px;width:${r.width + 16}px;height:${r.height + 16}px"></i><p style="left:${Math.max(16, Math.min(innerWidth - 400, r.left - 8))}px;${under ? `top:${r.bottom + 22}px` : `bottom:${Math.max(20, innerHeight - r.top + 22)}px`}"><b>${esc(t.steps[i][1])}</b>${esc(t.steps[i][2])}</p></div>`);
  document.body.append(m); const off = () => { removeEventListener('pointerdown', off, true); removeEventListener('keydown', off, true); m.classList.add('out'); setTimeout(() => m.remove(), 300); }; setTimeout(() => { addEventListener('pointerdown', off, true); addEventListener('keydown', off, true); }, 200); setTimeout(off, 9000);
}
