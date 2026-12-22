// The pictures of the lessons, drawn here, under asset ids that stand for your own uploads. Tinted as ImageColor3 does it: multiplied.
const P = {
  1001: [64, 64, '<rect x="2" y="2" width="60" height="60" rx="16" fill="#1d2440" stroke="#8fb4ff" stroke-width="4"/><path d="M10 22V18a8 8 0 0 1 8-8h4M54 42v4a8 8 0 0 1-8 8h-4" fill="none" stroke="#ffd873" stroke-width="4" stroke-linecap="round"/>'], // a panel, for 9-slice
  1002: [64, 64, '<circle cx="32" cy="32" r="28" fill="#f4b52e"/><circle cx="32" cy="32" r="20" fill="#ffd45e"/><path d="M32 20l4 8 8 1-6 6 2 9-8-5-8 5 2-9-6-6 8-1z" fill="#f4a91e"/>'], // a coin
  1003: [64, 64, '<path d="M50 6l8 0 0 8L30 42l-8-8z" fill="#dfe8f5"/><path d="M50 6h4L26 38l-4-4z" fill="#fff"/><path d="M16 30l18 18-5 5-18-18z" fill="#c78a3b"/><path d="M18 40l6 6-12 12-6-6z" fill="#7a4a22"/>'], // a sword
  1004: [64, 64, '<path d="M18 8h28l12 16-26 34L6 24z" fill="#5ee0c8"/><path d="M18 8l14 16L46 8zM6 24h52L32 58z" fill="#2fb6a4"/><path d="M22 24h20L32 58z" fill="#8ff2e0"/>'], // a gem
  1005: [64, 64, '<path d="M32 56S6 40 6 22a13 13 0 0 1 26-4 13 13 0 0 1 26 4c0 18-26 34-26 34z" fill="#ff5f74"/><path d="M14 22a7 7 0 0 1 7-7" fill="none" stroke="#ffc2ca" stroke-width="4" stroke-linecap="round"/>'], // a heart
  1006: [64, 64, '<path d="M32 5l22 8v16c0 15-10 25-22 30C20 54 10 44 10 29V13z" fill="#6b7dff"/><path d="M32 5v54C20 54 10 44 10 29V13z" fill="#8d9bff"/>'], // a shield
};
export const PICS = Object.entries(P).map(([id, p]) => [+id, p[0], p[1]]), made = new Map();
export function picture(content, tint = '#ffffff') {
  const id = /(\d+)\D*$/.exec(content || '')?.[1], p = P[id]; if (!p) return null; const key = id + tint; if (!made.has(key)) { const [r, g, b] = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16) / 255); if (made.size > 200) made.clear(); made.set(key, `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${p[0]}" height="${p[1]}" viewBox="0 0 ${p[0]} ${p[1]}"><filter id="t" color-interpolation-filters="sRGB" x="0" y="0" width="1" height="1"><feColorMatrix values="${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0"/></filter><g filter="url(#t)">${p[2]}</g></svg>`)}")`); } return { w: p[0], h: p[1], url: made.get(key) };
}
