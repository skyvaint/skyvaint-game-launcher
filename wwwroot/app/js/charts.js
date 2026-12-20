// Two small charts, drawn by hand: bars for hours, a line for players over time. One colour, one scale, the numbers on
// hover or focus, and always a list of the same numbers elsewhere on the screen.
import { $, $$, el, esc } from './ui.js';

const tipFor = (host) => { let t = $(':scope > .tip', host); if (!t) { t = el('<div class="tip" role="status"></div>'); host.append(t); } return t; };
function place(host, t, x, html) { t.innerHTML = html; t.classList.add('on'); const w = t.offsetWidth; t.style.left = Math.max(0, Math.min(host.clientWidth - w, x - w / 2)) + 'px'; }

// data: [{ label, value, tip, on, muted }]; goal: { value, label }; say(v) → text. Columns are buttons when `pick` is given.
export function bars(data, { goal, say = String, height = 9, pick, name = '' } = {}) {
  const top = Math.max(0.001, ...data.map((d) => d.value), goal ? goal.value : 0) * 1.08, box = el(`<div class="bars" style="--h:${height}rem" role="group" aria-label="${esc(name)}"></div>`);
  if (goal && goal.value) box.append(el(`<div class="goal" style="bottom:calc(1.7rem + (var(--h) - 2.8rem) * ${goal.value / top})"><span>${esc(goal.label)}</span></div>`));
  data.forEach((d, i) => {
    const b = el(`<button class="col ${d.on ? 'on' : ''} ${d.muted ? 'muted' : ''}" aria-label="${esc(d.label)}: ${esc(say(d.value))}" ${pick ? '' : 'tabindex="-1"'}><span class="trk"><i style="height:${d.value ? Math.max(1.5, (d.value / top) * 100) : 0}%">${d.on && d.value ? `<em>${esc(say(d.value))}</em>` : ''}</i></span><small>${esc(d.label)}</small></button>`);
    const show = () => place(box, tipFor(box), b.offsetLeft + b.offsetWidth / 2, `<b>${esc(say(d.value))}</b> ${esc(d.tip || d.label)}`);
    b.onpointerenter = show; b.onfocus = show; b.onpointerleave = b.onblur = () => tipFor(box).classList.remove('on'); if (pick) b.onclick = () => pick(d, i); box.append(b);
  });
  return box;
}

// points: [{ at, value, tip }], oldest first.
export function line(points, { say = String, height = 5, name = '', when = (t) => new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'short' }) } = {}) {
  if (points.length < 2) return el(`<p class="faint">${points.length ? 'One measurement so far. The line starts tomorrow.' : 'No measurements yet.'}</p>`);
  const t0 = points[0].at, t1 = points.at(-1).at, v = points.map((p) => p.value), lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * 0.12 || 1, X = (p) => ((p.at - t0) / (t1 - t0)) * 100, Y = (p) => 100 - ((p.value - lo + pad) / (hi - lo + pad * 2)) * 100;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(p).toFixed(2)} ${Y(p).toFixed(2)}`).join(''), last = points.at(-1);
  const box = el(`<div class="line" style="height:${height}rem" tabindex="0" role="img" aria-label="${esc(name)}: from ${esc(say(points[0].value))} to ${esc(say(last.value))}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="wash" d="${d}L100 100L0 100Z"/><path class="ln" d="${d}" vector-effect="non-scaling-stroke"/></svg><i class="end" style="left:${X(last)}%;top:${Y(last)}%"></i><i class="cross" hidden></i><i class="end at" hidden></i></div>`);
  const at = (i) => { const p = points[i], x = X(p); for (const [s, on] of [['.cross', 1], ['.at', 1]]) { const n = $(s, box); n.hidden = !on; n.style.left = x + '%'; } $('.at', box).style.top = Y(p) + '%'; box.dataset.i = i; place(box, tipFor(box), (x / 100) * box.clientWidth, `<b>${esc(say(p.value))}</b> ${esc(p.tip || when(p.at))}`); };
  const off = () => { tipFor(box).classList.remove('on'); $('.cross', box).hidden = $('.at', box).hidden = true; };
  box.onpointermove = (e) => { const r = box.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 100; let b = 0; points.forEach((p, i) => { if (Math.abs(X(p) - x) < Math.abs(X(points[b]) - x)) b = i; }); at(b); };
  box.onpointerleave = box.onblur = off; box.onfocus = () => at(points.length - 1); box.onkeydown = (e) => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!s) return; e.preventDefault(); e.stopPropagation(); at(Math.max(0, Math.min(points.length - 1, +(box.dataset.i ?? points.length - 1) + s))); };
  return box;
}
export { $$ };
