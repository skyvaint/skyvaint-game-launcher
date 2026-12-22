// The parts every screen is made of: elements, words for numbers, menus, questions, messages, and moving the focus.
import { icon } from './icons.js';
import { sound } from './sound.js';
export { icon };

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
export const debounce = (fn, ms = 150) => { let t = 0; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const still = () => document.body.classList.contains('calm');
export const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

// ---- words for numbers
const DAY = 864e5;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
// A day as the page keeps it ("2026-12-25"), a time in milliseconds, or a date in another form (older files):
// null when it is not a date, so nothing shows "Invalid Date".
const asDate = (d) => { if (d === null || d === undefined || d === '') return null; const x = typeof d === 'number' ? new Date(d) : /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T12:00') : new Date(d); return isNaN(x) ? null : x; };
export const fmt = {
  plural,
  num: (n) => new Intl.NumberFormat('en', { notation: Math.abs(n) >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(+n || 0),
  size: (b) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; b = +b || 0; while (b >= 1024 && i < 4) { b /= 1024; i++; } return `${b < 10 && i ? b.toFixed(1) : Math.round(b)} ${u[i]}`; },
  hours: (s) => { s = Math.round(+s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h >= 100 ? `${h} h` : h ? `${h} h${m ? ` ${m} min` : ''}` : m ? `${m} min` : s ? 'under a minute' : '0 min'; },
  // A time that is still running: with the seconds, so you see it count.
  live: (s) => { s = Math.max(0, Math.floor(+s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? h + ' h ' : ''}${h || m ? m + ' min ' : ''}${s % 60} s`; },
  clock: (s) => { s = Math.max(0, Math.floor(s)); const p = (n) => String(n).padStart(2, '0'); return `${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`; },
  ago: (t) => {
    if (!t) return 'never';
    const d = Date.now() - t; if (d < 6e4) return 'just now'; if (d < 36e5) return `${Math.floor(d / 6e4)} min ago`;
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / DAY);
    return days < 1 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? `${days} days ago` : new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) });
  },
  day: (d) => { const x = asDate(d); return x ? x.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' }) : ''; },
  until: (d) => { const x = asDate(d); return x ? Math.round((new Date(x).setHours(12, 0, 0, 0) - new Date().setHours(12, 0, 0, 0)) / DAY) : NaN; },
  due: (d) => { if (!d || !asDate(d)) return ''; const n = fmt.until(d); return n < -1 ? `${-n} days late` : n === -1 ? '1 day late' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 7 ? `in ${n} days` : fmt.day(d); },
  money: (n, c = 'USD') => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: c, maximumFractionDigits: Math.abs(n) >= 1000 || n % 1 === 0 ? 0 : 2 }).format(+n || 0); } catch { return `${Math.round(n)} ${c}`; } },
  time: (t, h24 = true) => new Date(t).toLocaleTimeString(h24 ? 'en-GB' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
  iso: (d = Date.now()) => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
};

// ---- things in front of the page. The top one gets the keys; closing it gives the focus back.
export const layers = [];
export function layer(node, { action = () => false, onClose, focus = true } = {}) {
  const l = { el: node, back: document.activeElement, action, onClose };
  l.close = (value) => {
    const i = layers.indexOf(l); if (i < 0) return;
    layers.splice(i, 1); node.remove(); if (l.onClose) l.onClose(value);
    if (l.back && l.back.isConnected && (!layers.length || layers.at(-1).el.contains(l.back))) l.back.focus({ preventScroll: true });
    dispatchEvent(new Event('layers'));
  };
  layers.push(l); $('#layers').append(node); dispatchEvent(new Event('layers'));
  if (focus) (node.querySelector('[autofocus]') || focusables(node)[0])?.focus({ preventScroll: true });
  return l;
}
export const closeLayers = () => { while (layers.length) layers.at(-1).close(); };

// A menu beside something (an element, or a point {x,y}).
// Items: { icon, img, label, sub, key, run, on, danger, off }, '-' for a line, { head } for a heading.
export function menu(at, items, { side = 'down', width } = {}) {
  const node = el('<div class="menu" role="menu"></div>');
  if (width) node.style.minWidth = width;
  for (const it of items.filter(Boolean)) {
    if (it === '-') { node.append(el('<hr>')); continue; }
    if (it.head) { node.append(el(`<div class="head">${esc(it.head)}</div>`)); continue; }
    const lead = it.img !== undefined ? face({ name: it.label, img: it.img }) : it.icon ? icon(it.icon) : '';
    const b = el(`<button class="mi ${it.on ? 'on' : ''} ${it.danger ? 'danger' : ''}" role="menuitem" ${it.off ? 'disabled' : ''}>${lead}<span class="grow">${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${it.on ? icon('check') : it.key ? `<span class="key">${esc(it.key)}</span>` : ''}</button>`);
    b.onclick = () => { l.close(); sound.play('confirm'); if (it.run) it.run(); };
    node.append(b);
  }
  const l = layer(node, {
    focus: false,
    action: (a) => {
      if (a === 'back' || a === 'left' || a === 'menu') { sound.play('back'); l.close(); return true; }
      if (a === 'up' || a === 'down') { step(node, a === 'up' ? -1 : 1); return true; }
      return a === 'right';
    },
  });
  const isEl = at instanceof Element, r = isEl ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
  const w = node.offsetWidth, h = node.offsetHeight, g = 8, gap = isEl ? 6 : 0;
  const x = clamp(side === 'left' ? r.right - w : r.left, g, Math.max(g, innerWidth - w - g));
  const up = r.bottom + h + g > innerHeight && r.top - h - g > 0;
  const y = up ? r.top - h - gap : clamp(r.bottom + gap, g, Math.max(g, innerHeight - h - g));
  node.style.cssText += `left:${x}px;top:${y}px;--ox:${clamp(r.left - x, 0, w)}px;--oy:${up ? h : 0}px`;
  (node.querySelector('.mi.on') || node.querySelector('.mi:not([disabled])'))?.focus({ preventScroll: true });
  const out = (e) => { if (!node.contains(e.target)) l.close(); };
  l.onClose = () => removeEventListener('pointerdown', out, true);
  setTimeout(() => { if (layers.includes(l)) addEventListener('pointerdown', out, true); }, 0);
  sound.play('open');
  return l;
}
function step(root, d) {
  const f = focusables(root); if (!f.length) return;
  const i = f.indexOf(document.activeElement);
  f[(i < 0 ? (d > 0 ? 0 : f.length - 1) : i + d + f.length) % f.length].focus(); sound.play('nav');
}

// One input of a question. Returns { node, get }.
function inputFor(f, node) {
  if (f.type === 'area') {
    const c = el(`<div class="field tall"><textarea rows="${f.rows || 4}" placeholder="${esc(f.hint || '')}"></textarea></div>`), i = $('textarea', c);
    i.value = f.value ?? ''; return { c, get: () => i.value.trim() };
  }
  if (f.type === 'select') {
    const c = el(`<div class="field"><select>${f.options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(f.value ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${icon('down')}</div>`), i = $('select', c);
    if (f.onchange) i.onchange = () => f.onchange(i.value, node); return { c, get: () => i.value };
  }
  if (f.type === 'switch') {
    const c = el(`<button type="button" class="sw" role="switch" aria-checked="${!!f.value}" style="margin-top:.7rem"></button>`);
    c.onclick = () => c.setAttribute('aria-checked', c.getAttribute('aria-checked') !== 'true'); return { c, get: () => c.getAttribute('aria-checked') === 'true' };
  }
  const c = el(`<div class="field"><input type="${f.type || 'text'}" ${f.type === 'number' ? 'step="any"' : ''} placeholder="${esc(f.hint || '')}" ${f.list ? `list="dl-${f.key}"` : ''} spellcheck="false">${f.list ? `<datalist id="dl-${f.key}">${f.list.map((x) => `<option>${esc(x)}</option>`).join('')}</datalist>` : ''}${f.pick ? `<button type="button" class="ib" title="Choose">${icon('folder')}</button>` : ''}${f.unit ? `<span class="faint">${esc(f.unit)}</span>` : ''}</div>`), i = $('input', c);
  i.value = f.value ?? ''; if (f.need) i.required = true;
  if (f.pick) $('.ib', c).onclick = async () => { const v = await f.pick(); if (v) i.value = v; };
  return { c, get: () => (f.type === 'number' ? (i.value === '' ? 0 : +i.value) : i.value.trim()) };
}

// A question that fills the screen's attention without a box: the rest goes dark. Resolves to the values, or null.
export function question({ title, text = '', fields = [], ok = 'Save', cancel = 'Cancel', danger = false, two = false, wide = false, note = '', extra, also, top }) {
  return new Promise((done) => {
    const node = el(`<div class="veil"><form class="ask ${wide ? 'wide' : ''}" autocomplete="off"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${fields.length ? `<div class="fields ${two ? 'two' : ''}"></div>` : ''}<div class="acts"><button class="btn main ${danger ? 'red' : ''}" type="submit" ${fields.length ? '' : 'autofocus'}>${esc(ok)}</button>${cancel ? `<button class="btn quiet" type="button" data-x>${esc(cancel)}</button>` : ''}<span class="grow">${esc(note)}</span></div></form></div>`);
    const box = $('.fields', node), got = {}, first = fields.find((x) => x.auto) || fields[0];
    for (const f of fields) {
      const w = el(`<label class="${f.full || f.type === 'area' ? 'full' : ''}"><span>${esc(f.label)}</span></label>`), { c, get } = inputFor(f, node);
      got[f.key] = get; if (f === first) (c.querySelector('input,textarea,select') || c).setAttribute('autofocus', '');
      w.append(c); if (f.say) w.append(el(`<small>${esc(f.say)}</small>`)); box.append(w);
    }
    const acts = $('.acts', node); if (extra) acts.before(extra); if (top) (box || acts).before(top);
    if (box) overflowCue(box);
    if (also) { const b = el(`<button type="button" class="btn quiet ${also.danger ? 'danger' : ''}">${esc(also.label)}</button>`); b.onclick = () => finish({ also: true }); acts.append(b); }
    const finish = (v) => { l.onClose = null; l.close(); done(v); };
    $('form', node).onsubmit = (e) => { e.preventDefault(); sound.play('confirm'); finish(fields.length ? Object.fromEntries(Object.entries(got).map(([k, g]) => [k, g()])) : true); };
    $('[data-x]', node)?.addEventListener('click', () => { sound.play('back'); finish(null); });
    node.addEventListener('pointerdown', (e) => { if (e.target === node) finish(null); });
    const l = layer(node, { action: (a) => { if (a !== 'back') return false; sound.play('back'); finish(null); return true; }, onClose: () => done(null) });
    $('input:not([type=date]):not([type=time]):not([type=datetime-local])', box || node)?.select?.(); sound.play('open');
  });
}
export const confirm = (title, text, ok, danger = true) => question({ title, text, ok, danger });

// A screen of your own in front of everything (details, pickers). Returns the layer; Esc closes it.
export function sheet(title, body, { wide = true, text = '', acts = [], onClose, action } = {}) {
  const node = el(`<div class="veil"><div class="ask ${wide ? 'wide' : ''}"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}</div></div>`), box = $('.ask', node);
  body.classList.add('sheet-body'); box.append(body);
  if (acts.length) {
    const a = el('<div class="acts"></div>');
    for (const x of acts) { const b = el(`<button class="btn ${x.main ? 'main' : x.quiet ? 'quiet' : ''} ${x.danger ? 'danger' : ''}">${x.icon ? icon(x.icon) : ''}${esc(x.label)}</button>`); b.onclick = () => { if (!x.run || x.run() !== false) l.close(); }; a.append(b); }
    box.append(a);
  }
  node.addEventListener('pointerdown', (e) => { if (e.target === node) l.close(); });
  const l = layer(node, { onClose, action: (a, e) => { if (action && action(a, e)) return true; if (a !== 'back') return false; sound.play('back'); l.close(); return true; } });
  sound.play('open'); return l;
}

export function toast(text, kind = '', act) {
  const t = el(`<div class="toast ${kind}">${kind === 'bad' ? icon('alert') : ''}<span>${esc(text)}</span></div>`);
  const gone = () => { t.classList.add('out'); setTimeout(() => t.remove(), 320); };
  if (act) { const b = el(`<button>${esc(act.label)}</button>`); b.onclick = () => { gone(); act.run(); }; t.append(b); }
  const box = $('#toasts'); box.append(t); while (box.children.length > 4) box.firstElementChild.remove();
  if (kind === 'bad') sound.play('error');
  setTimeout(gone, act ? 8000 : kind === 'bad' ? 6500 : 3600); return gone;
}

// ---- small controls used everywhere
export const face = (a, cls = '') => (a && a.img ? `<img class="face ${cls}" src="${esc(a.img)}" alt="" draggable="false">` : `<span class="face ${cls}" aria-hidden="true">${esc((((a && a.name) || '?').trim()[0] || '?').toUpperCase())}</span>`);
export function toggle(value, set, label = '') {
  const b = el(`<button class="sw" role="switch" aria-checked="${!!value}" ${label ? `aria-label="${esc(label)}"` : ''}></button>`);
  b.onclick = () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); sound.play('toggle'); set(v); };
  b.set = (v) => b.setAttribute('aria-checked', !!v);
  return b;
}
export function slider(value, set, { min = 0, max = 1, step = 0.01, say = (v) => Math.round(v * 100) + '%', label = '', end } = {}) {
  const w = el(`<div class="slide"><span class="num dim"></span><input class="rng" type="range" min="${min}" max="${max}" step="${step}" ${label ? `aria-label="${esc(label)}"` : ''}></div>`), i = $('input', w), n = $('span', w);
  const paint = () => { i.style.setProperty('--p', ((i.value - min) / (max - min)) * 100 + '%'); n.textContent = say(+i.value); };
  i.value = value; paint(); i.oninput = () => { paint(); set(+i.value); }; if (end) i.onchange = () => end(+i.value);
  w.set = (v) => { if (!i.matches(':active')) { i.value = v; paint(); } };
  return w;
}
export function choice(value, options, set, label = '') {
  const w = el(`<div class="seg" role="radiogroup" ${label ? `aria-label="${esc(label)}"` : ''}></div>`);
  w.set = (v) => $$('button', w).forEach((b) => b.setAttribute('aria-checked', b.dataset.v === String(v)));
  for (const [v, l, tip] of options) { const b = el(`<button role="radio" data-v="${esc(v)}" ${tip ? `title="${esc(tip)}"` : ''}>${esc(l)}</button>`); b.onclick = () => { w.set(v); sound.play('toggle'); set(v); }; w.append(b); }
  w.set(value); return w;
}
export function picker(value, options, set, label = '') {
  const c = el(`<div class="field drop"><select ${label ? `aria-label="${esc(label)}"` : ''}>${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${icon('down')}</div>`);
  $('select', c).onchange = (e) => { sound.play('toggle'); set(e.target.value); }; return c;
}
export function row({ title, text = '', control, lead = '', run, cls = '' }) {
  const tag = run ? 'button' : 'div', r = el(`<${tag} class="row ${run ? '' : 'hot'} ${cls}"><span class="lead">${lead}<span class="grow"><b>${esc(title)}</b>${text ? `<span class="sub">${esc(text)}</span>` : ''}</span></span><span class="ctl"></span></${tag}>`);
  if (control) $('.ctl', r).append(...[].concat(control)); if (run) r.onclick = run; return r;
}
export function button(label, run, { main = false, quiet = false, danger = false, ic = '', tip = '' } = {}) {
  const b = el(`<button class="btn ${main ? 'main' : ''} ${quiet ? 'quiet' : ''} ${danger ? 'danger' : ''}" ${tip ? `title="${esc(tip)}"` : ''}>${ic ? icon(ic) : ''}${esc(label)}</button>`);
  b.onclick = (e) => { sound.play('confirm'); run(b, e); }; return b;
}
export function iconButton(ic, tip, run, cls = '') {
  const b = el(`<button class="ib ${cls}" title="${esc(tip)}" aria-label="${esc(tip)}">${icon(ic)}</button>`); b.onclick = (e) => run(b, e); return b;
}

// ---- moving the focus with arrows or a controller: to whatever is nearest in that direction
const CAN = 'button:not([disabled]), a[href], input:not([disabled]):not([type=hidden]), select, textarea, [tabindex="0"]';
export const focusables = (root) => $$(CAN, root).filter((n) => n.offsetParent !== null && n.tabIndex >= 0 && !n.closest('[inert]'));
export function moveFocus(dir, root) {
  const list = focusables(root), from = document.activeElement; if (!list.length) return false;
  if (!from || from === document.body || !root.contains(from)) { (list.find((n) => n.matches('.on, [aria-selected=true]')) || list[0]).focus(); return true; }
  const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, flat = dir === 'left' || dir === 'right';
  let best = null, score = 1e9;
  for (const n of list) {
    if (n === from) continue; const b = n.getBoundingClientRect(); if (!b.width) continue;
    const gap = dir === 'left' ? a.left - b.right : dir === 'right' ? b.left - a.right : dir === 'up' ? a.top - b.bottom : b.top - a.bottom;
    if (gap < -Math.min(a.height, b.height, 24) * 0.6) continue;
    const off = flat ? Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom)) : Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
    const mid = flat ? Math.abs(b.top + b.height / 2 - ay) : Math.abs(b.left + b.width / 2 - ax);
    const s = Math.max(0, gap) + off * 2.6 + mid * 0.35; if (s < score) { score = s; best = n; }
  }
  if (!best) return false;
  best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: still() ? 'auto' : 'smooth' }); sound.play('nav'); return true;
}

// Long lists only build the rows you can see. Every row has the same height, in rem. make(i) returns one row.
export function longList(box, { count, height, make, over = 6 }) {
  const inner = el('<div class="long"></div>'); box.replaceChildren(inner);
  let first = -1, last = -1, n = 0;
  const px = () => height * rem();
  const paint = (force) => {
    const h = px(), a = Math.max(0, Math.floor(box.scrollTop / h) - over), b = Math.min(n, Math.ceil((box.scrollTop + box.clientHeight) / h) + over);
    if (!force && a === first && b === last) return;
    first = a; last = b; const f = document.createDocumentFragment();
    for (let i = a; i < b; i++) { const r = make(i); r.style.cssText += `position:absolute;left:0;right:0;top:${i * h}px;height:${h}px`; f.append(r); }
    inner.replaceChildren(f);
  };
  box.addEventListener('scroll', () => paint(false), { passive: true }); new ResizeObserver(() => paint(true)).observe(box);
  const api = {
    inner,
    refresh() { n = count(); inner.style.height = n * px() + 'px'; paint(true); },
    show(i) { const h = px(), t = i * h; if (t < box.scrollTop) box.scrollTop = t; else if (t + h > box.scrollTop + box.clientHeight) box.scrollTop = t + h - box.clientHeight; paint(false); },
  };
  api.refresh(); return api;
}

// A part that scrolls says so: a soft fade and "More below" while there is more under it, gone at the end.
export function overflowCue(box) {
  const cue = el(`<button type="button" class="more-cue" tabindex="-1" aria-hidden="true">${icon('down')}More below</button>`);
  cue.onclick = () => box.scrollBy({ top: box.clientHeight * 0.8, behavior: 'smooth' });
  const look = () => { const more = box.scrollHeight - box.scrollTop - box.clientHeight > 6; box.classList.toggle('has-more', more); cue.hidden = !more; };
  box.after(cue); box.addEventListener('scroll', look, { passive: true }); new ResizeObserver(look).observe(box); requestAnimationFrame(look);
  return cue;
}

// From and to, made plain: a day with arrows, two times with -15 and +15, ready-made lengths and the total.
// Every time can also be typed. Returns { node, get } where get() gives { start, end } in milliseconds.
export function timeSpan({ start, end }) {
  const pad = (n) => String(n).padStart(2, '0'), iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const s0 = new Date(start), st = { day: iso(s0), from: s0.getHours() * 60 + s0.getMinutes(), len: Math.max(5, Math.round((end - start) / 60000)) };
  const node = el(`<div class="span-w">
    <div class="sw-row"><span class="sw-k">Day</span><div class="sw-day"><button type="button" class="ib" data-d="-1" aria-label="The day before">${icon('back')}</button><label class="sw-date"><b></b><input type="date" aria-label="Day"></label><button type="button" class="ib" data-d="1" aria-label="The day after">${icon('next')}</button></div></div>
    <div class="sw-row"><span class="sw-k">From</span><div class="sw-t" data-k="from"><button type="button" class="btn quiet" data-m="-15">−15</button><input type="time" step="60" aria-label="From"><button type="button" class="btn quiet" data-m="15">+15</button></div></div>
    <div class="sw-row"><span class="sw-k">To</span><div class="sw-t" data-k="to"><button type="button" class="btn quiet" data-m="-15">−15</button><input type="time" step="60" aria-label="To"><button type="button" class="btn quiet" data-m="15">+15</button><button type="button" class="btn quiet sw-now">Ends now</button></div></div>
    <div class="sw-row"><span class="sw-k">Length</span><div class="sw-len"></div></div>
    <p class="sw-sum"></p></div>`);
  const [fromI, toI] = $$('input[type=time]', node), dateI = $('input[type=date]', node), lens = $('.sw-len', node);
  for (const [m, l] of [[15, '15 min'], [30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [180, '3 h'], [240, '4 h']]) { const b = el(`<button type="button" class="chip" data-len="${m}">${l}</button>`); b.onclick = () => { st.len = m; paint(); sound.play('toggle'); }; lens.append(b); }
  const hm = (m) => `${pad(Math.floor(((m % 1440) + 1440) % 1440 / 60))}:${pad(((m % 60) + 60) % 60)}`;
  const startMs = () => new Date(st.day + 'T00:00').getTime() + st.from * 60000;
  const paint = () => {
    fromI.value = hm(st.from); toI.value = hm(st.from + st.len); dateI.value = st.day;
    $('.sw-date b', node).textContent = new Date(st.day + 'T12:00').toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' });
    for (const b of $$('.chip', lens)) b.classList.toggle('on', +b.dataset.len === st.len);
    const over = st.from + st.len > 1440 ? ', ends the next day' : ''; $('.sw-sum', node).innerHTML = `<b>${fmt.hours(st.len * 60)}</b>, ${hm(st.from)} to ${hm(st.from + st.len)}${over}`;
  };
  for (const b of $$('[data-d]', node)) b.onclick = () => { const d = new Date(st.day + 'T12:00'); d.setDate(d.getDate() + +b.dataset.d); st.day = iso(d); paint(); sound.play('nav'); };
  dateI.onchange = () => { if (dateI.value) { st.day = dateI.value; paint(); } };
  $('.sw-date', node).onclick = (e) => { if (e.target !== dateI) dateI.showPicker?.(); };
  for (const b of $$('[data-m]', node)) b.onclick = () => { const k = b.closest('.sw-t').dataset.k, m = +b.dataset.m; if (k === 'from') st.from = Math.min(1439, Math.max(0, st.from + m)); else st.len = Math.max(5, st.len + m); paint(); sound.play('nav'); };
  const read = (v) => { const [h, m] = (v || '').split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null; };
  fromI.onchange = () => { const v = read(fromI.value); if (v !== null) { const end = st.from + st.len; st.from = v; st.len = Math.max(5, end - v > 0 ? end - v : end - v + 1440); } paint(); };
  toI.onchange = () => { const v = read(toI.value); if (v !== null) { let len = v - (st.from % 1440); if (len <= 0) len += 1440; st.len = len; } paint(); };
  $('.sw-now', node).onclick = () => { const now = Date.now(), len = Math.round((now - startMs()) / 60000); if (len < 5) return toast('Now is before the start. Move the start first.', 'bad'); st.len = len; paint(); };
  paint();
  return { node, get: () => ({ start: startMs(), end: startMs() + st.len * 60000 }) };
}

