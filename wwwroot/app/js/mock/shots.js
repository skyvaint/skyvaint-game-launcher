// Only for tools/help_shots.py: ?shot=<guide> opens the page that guide is about and puts its numbers on it.
import { TOPICS, spot } from '../help-data.js';
const W = (n) => new Promise((ok) => setTimeout(ok, n)), id = new URLSearchParams(location.search).get('shot'), t = TOPICS.find((x) => x.shot === id);
const PREP = {
  who: async () => { const L = await import('../launch.js'), B = await import('../library.js'); L.start(B.library.all().find((x) => x.kind === 'place'), { must: true }); },
  servers: async (M) => { await M.app.go('roblox', 'game', { u: 994732206 }); await W(5500); document.querySelector('.rb-game').scrollTop = 240; },
  home: async () => { await W(7000); }, // the planet needs a moment
  lab: async () => { document.querySelector('.lb-nav').scrollTop = 0; },
  time: async () => { const A = await import('../alarms.js'); A.timer(12, 'Pizza'); A.alarm('18:30', 'Stream', [1, 3, 5]); await W(700); document.querySelector('.xs').scrollTop = 190; },
  creator: async () => { const S = await import('../scene.js'); S.newScene('orbit'); },
};
(await import('../input.js')).input.deaf('shots', true); // a controller in somebody's hands must not steer it
await W(1500); const M = await import('../main.js'); if (t.go.length) { await M.app.go(...t.go); await W(1500); } await PREP[id]?.(M); await W(2800);
if (id === 'who') { document.querySelector('.who-keep').scrollIntoView({ block: 'end' }); await W(300); }
// Pictures and words that belong to other people's games stay out.
document.querySelectorAll('img').forEach((n) => { if (n.src.includes('rbxcdn')) n.style.visibility = 'hidden'; }); const say = document.querySelector('.rb-text'); if (say) say.textContent = 'What the makers of the game say about it.';
if (id !== 'home') document.getAnimations().forEach((a) => { if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish(); }); await W(200); // measured where things end up, not on their way there
t.steps.forEach(([w], i) => {
  const n = spot(w); if (!n) { document.title += ` missing:${i + 1}`; return; } const r = n.getBoundingClientRect(), big = r.width > 420 && r.height > 160, put = (css, words = '') => { const d = document.createElement('div'); d.textContent = words; d.style.cssText = 'position:fixed;' + css; document.body.append(d); };
  const L = Math.max(3, r.left - 5), T = Math.max(3, r.top - 5), R = Math.min(innerWidth - 3, r.right + 5), B = Math.min(innerHeight - 3, r.bottom + 5);
  put(`z-index:9998;left:${L}px;top:${T}px;width:${R - L}px;height:${B - T}px;border:2px solid #ff3d8b;border-radius:9px;box-sizing:border-box`);
  put(`z-index:9999;left:${big ? L + 10 : Math.max(3, Math.min(innerWidth - 32, L - 15))}px;top:${big ? T + 10 : Math.max(3, T - 21)}px;width:29px;height:29px;border-radius:50%;background:#ff3d8b;color:#fff;font:700 16px/29px Segoe UI;text-align:center;box-shadow:0 0 0 2px #fff,0 3px 14px #000`, i + 1);
});
await W(400); const q = new URLSearchParams(location.search); fetch(`/__ready?s=${q.get('s')}`); fetch(`/__missing?${encodeURIComponent(id + ': ' + document.title)}`).catch(() => {});
