// Streamer mode. Names and amounts turn up all over the page, so they are found by what they say, wherever they are drawn,
// and blurred before the next picture is on screen. Off costs nothing: nobody looks then. Friends are blurred as a page.
import { store } from './store.js';
import { on } from './host.js';
import { toast } from './ui.js';
import { accounts } from './library.js';

const MONEY = /(?:[$\u20ac\u00a3\u00a5\u20b9]|US\$|USD|EUR|GBP|R\$|Robux)\s?[-\u2212+]?\d|\d[\d.,\s]*\s?(?:[$\u20ac\u00a3\u00a5\u20b9](?![a-z])|R\$|Robux|USD|EUR|GBP)/i;
let live = false, eye = null, names = null, money = false;
const known = () => { const o = new Set(), add = (s) => { s = String(s || '').trim(); if (s.length > 2) o.add(s.toLowerCase()); }; for (const k of ['roblox', 'steam', 'epic', 'riot']) for (const a of accounts[k]?.() || []) [a.name, a.login, a.alias, a.displayName, a.username, a.gameName, a.email].forEach(add); return [...o].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); };
// "skyvaint" is also what this program is called: then only a text that is nothing but the name is one.
const secret = (s) => (names && names.test(s) && (!/skyvaint/i.test(s) || /^\s*@?\S+\s*$/.test(s) || names.test(s.replace(/\bskyvaint\b(?: utility)?/gi, '')))) || (money && MONEY.test(s));
function look(n) {
  if (n.nodeType === 3) { const p = n.parentElement; if (p && !p.closest('script, style, .hush') && secret(n.data)) hide(p); return; }
  if (n.nodeType !== 1) return; if (n.matches('input, textarea') && secret(n.value)) hide(n); for (const i of n.querySelectorAll?.('input, textarea') || []) if (secret(i.value)) hide(i);
  const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); while (w.nextNode()) look(w.currentNode);
}
// The text itself, and the face that stands beside a name.
function hide(p) { p.classList.add('hush'); if (p.title) p.removeAttribute('title'); if (names) p.closest('.row, .lead, button, .who, li, .mi')?.querySelectorAll('.face, img.face').forEach((x) => x.classList.add('hush')); }
export const streaming = () => store.own.stream.on || (store.own.stream.auto && live);
export function apply() {
  const s = store.own.stream, yes = streaming(), l = yes && s.names ? known() : []; for (const [k, v] of [['stream', yes], ['s-names', yes && s.names], ['s-money', yes && s.money], ['s-friends', yes && s.friends]]) document.body.classList.toggle(k, !!v);
  const n = l.length ? `(?<![\\p{L}\\p{N}])(?:${l.join('|')})(?![\\p{L}\\p{N}])` : '', same = eye && (names?.source || '') === n && money === (yes && s.money); if (same) return;
  eye?.disconnect(); eye = null; document.querySelectorAll('.hush').forEach((x) => x.classList.remove('hush')); names = n ? new RegExp(n, 'iu') : null; money = yes && s.money; if (!names && !money) return;
  look(document.body); eye = new MutationObserver((m) => { for (const r of m) if (r.type === 'characterData') look(r.target); else r.addedNodes.forEach(look); }); eye.observe(document.body, { childList: true, subtree: true, characterData: true });
}
on('streaming', (m) => { live = !!m.on; apply(); if (store.own.stream.auto && !store.own.stream.on) toast(live ? 'You are streaming, so names and amounts are hidden' : 'Names and amounts show again'); });
