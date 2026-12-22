// "Pick a game for me": the covers run past and one stays. Which games may come up is yours to choose.
import { store, save } from './store.js';
import { library, thumb, isVideo, hue } from './library.js';
import { start } from './launch.js';
import { sound } from './sound.js';
import { $, el, esc, sheet, button, fmt, choice, still } from './ui.js';

let from = 'all';
const POOLS = () => [['all', 'Any game'], ['fav', 'Favourites'], ['new', 'Never played'], ['old', 'Not for a month'], ...(store.own.games.sets || []).map((s) => ['s:' + s.id, s.name])];
const list = () => library.all().filter((x) => !x.hidden && (x.kind === 'game' || x.kind === 'place')).filter((x) => (from === 'fav' ? x.fav : from === 'new' ? !x.last : from === 'old' ? x.last && Date.now() - x.last > 30 * 864e5 : from.startsWith('s:') ? (store.own.games.sets.find((s) => 's:' + s.id === from)?.keys || []).includes(x.key) : true));
export function open(app) {
  if (document.querySelector('.po')) return; const body = el('<div class="po"><div class="po-w"><div class="po-s"></div></div><p class="po-n"></p><div class="po-f"></div><div class="acts"></div></div>'), strip = $('.po-s', body), name = $('.po-n', body), acts = $('.acts', body); let won = null, timer = 0, run = 0;
  const l = sheet('Pick a game for me', body, { onClose: () => { clearInterval(timer); run++; } });
  const pic = (x) => { const u = [x.cover, x.icon, x.wide].find((p) => p && !isVideo(p)); return `<i style="--h:${hue(x.name)}">${u ? `<img src="${esc(thumb(u, 300))}" alt="">` : `<b>${esc(x.name)}</b>`}</i>`; };
  const spin = () => {
    const all = list(), me = ++run; clearInterval(timer); acts.replaceChildren(); if (!all.length) { strip.replaceChildren(); name.textContent = 'No game fits. Choose another group.'; return; }
    won = all[Math.floor(Math.random() * all.length)]; const n = still() ? 1 : 26, row = Array.from({ length: n + 2 }, (_, i) => (i === n - 1 ? won : all[Math.floor(Math.random() * all.length)])); strip.style.transition = 'none'; strip.style.transform = 'none'; strip.innerHTML = row.map(pic).join(''); name.textContent = '';
    const w = strip.children[0].getBoundingClientRect().width + parseFloat(getComputedStyle(strip).columnGap || 0); void strip.offsetWidth; strip.style.transition = ''; strip.style.transform = `translateX(${-(n - 1) * w}px)`; let k = 0; timer = setInterval(() => { if (++k > 13) clearInterval(timer); else sound.play('nav'); }, 150);
    setTimeout(() => { if (me !== run) return; clearInterval(timer); strip.children[n - 1]?.classList.add('won'); name.innerHTML = `<b>${esc(won.name)}</b><span>${won.last ? `Last played ${fmt.ago(won.last)}` : 'Not played here yet'}</span>`; sound.play('star'); const go = button('Play it', () => { l.close(); start(won, { go: app.go }); }, { main: true, ic: 'play' }); acts.replaceChildren(go, button('Another one', spin, { ic: 'dice' })); go.focus({ preventScroll: true }); }, still() ? 0 : 2600);
  };
  const o = POOLS(); if (!o.some((x) => x[0] === from)) from = 'all'; $('.po-f', body).append(choice(from, o, (v) => { from = v; spin(); }, 'Which games')); spin();
}
export { save };
