// Hover in three amounts (Settings → Look → Hover effects). Every :hover rule in the page's style sheets is rewritten
// once, so the body's data-hover can switch it off without each rule knowing about it:
//   rules that move, grow or glow   → only with data-hover=full
//   rules that change a colour      → with full or soft
//   rules that only show something  → always (opacity, visibility): those are buttons that appear under the mouse,
//                                     unless it is a ::before or ::after, which is a shine
const FX = /^(transform|scale|translate|rotate|box-shadow|filter|text-shadow|animation|--)/;
const SHOW = /^(opacity|visibility|pointer-events|transition|cursor|z-index)/;
const NOT = { fx: ':not([data-hover=soft]):not([data-hover=off])', tint: ':not([data-hover=off])' };
const done = new WeakSet();

// Splits a selector list at its top-level commas (not the ones inside :is() or :not()).
function split(s) { const out = []; let d = 0, b = ''; for (const c of s) { if (c === '(') d++; else if (c === ')') d--; if (c === ',' && !d) { out.push(b.trim()); b = ''; } else b += c; } out.push(b.trim()); return out; }
function gate(s, k) {
  if (!s.includes(':hover')) return s;
  if (/^body(?![\w-])/.test(s)) return s.replace(/^body/, 'body' + NOT[k]);
  if (/^(html|:root)(?![\w-])/.test(s)) return s;
  return `body${NOT[k]} ${s}`;
}
function walk(rules) {
  for (const r of rules) {
    if (!(r instanceof CSSStyleRule)) { if (r.cssRules) walk(r.cssRules); continue; }
    if (!r.selectorText.includes(':hover')) continue;
    const p = [...r.style], shine = /:hover[^,]*::(before|after)/.test(r.selectorText);   // a shine or sweep, not a button
    const k = p.some((x) => FX.test(x)) || shine ? 'fx' : p.every((x) => SHOW.test(x)) ? '' : 'tint';
    if (k) r.selectorText = split(r.selectorText).map((s) => gate(s, k)).join(', ');
  }
}
// Runs for every sheet once; a sheet loaded later (each place brings its own) is caught when it arrives.
export function gateHover() { for (const sh of document.styleSheets) { if (done.has(sh)) continue; try { walk(sh.cssRules); done.add(sh); } catch { /* not ready yet */ } } }
export const hoverLevel = () => document.body.dataset.hover || 'full';
