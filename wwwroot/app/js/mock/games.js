// Sample answers for the test browser (games). Return true when the message was answered.
// r(type, data, ms) answers with the question's token; say(msg) sends anything.
const D = 864e5, now = Date.now();
const pic = (a, b, w = 512, h = 512) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.7}" cy="${h * 0.3}" r="${w * 0.22}" fill="#fff" fill-opacity=".25"/><path d="M0 ${h * 0.75}Q${w * 0.4} ${h * 0.55} ${w} ${h * 0.72}V${h}H0z" fill="#000" fill-opacity=".35"/></svg>`);
const day = (n) => new Date(now + n * D).toISOString().slice(0, 10);
const EXP = { 1: ['Island Tycoon', '#46f0a8', '#1a6a8a', 312, 1840000, 22400, 8120, 910], 2: ['Hypershot', '#ff6a3d', '#5a0a2a', 1280, 9200000, 88000, 41000, 5200], 3: ['Obby Rush', '#ffd45a', '#8a3a0a', 0, 41000, 900, 310, 40] };
const PLACES = { island: [4483381587, 1, 'Island Tycoon'], hypershot: [6872265039, 2, 'Hypershot'], obby: [1818, 3, 'Obby Rush'] };

export default function answer(m, r) {
  switch (m.type) {
    case 'robloxStats': {
      const ids = (m.universeIds || []).map(Number).filter((u) => EXP[u]);
      r('robloxStats', {
        items: ids.map((u) => { const [name, a, b, playing, visits, favorites, up, down] = EXP[u]; return { universeId: u, name, playing, visits, favorites, up, down, updated: new Date(now - u * 1.5 * D).toISOString(), icon: pic(a, b) }; }),
        history: Object.fromEntries(ids.map((u) => [u, Array.from({ length: 30 }, (_, i) => ({ d: day(i - 29), playing: Math.max(0, Math.round(EXP[u][3] * (0.6 + 0.3 * Math.sin(i / 3 + u)) + i * 2)), visits: EXP[u][4] - (29 - i) * 4000 }))])),
      }, 350);
      return true;
    }
    case 'robloxResolvePlace': {
      const q = String(m.input || '').toLowerCase(), hit = Object.entries(PLACES).find(([k, v]) => q.includes(k) || q.includes(String(v[0])));
      if (!hit) { r('robloxPlaceResolved', { error: 'Roblox has no game by that name.' }, 300); return true; }
      const [placeId, universeId, name] = hit[1]; r('robloxPlaceResolved', { place: { placeId, universeId, name, icon: pic(EXP[universeId][1], EXP[universeId][2]) } }, 300); return true;
    }
    case 'gameDetails': r('gameDetails', { details: m.kind === 'roblox' ? { description: 'A sample Roblox experience for the test browser.', playing: 312, visits: 1840000, favorites: 22400, upVotes: 8120, downVotes: 910, creator: 'Sky', universeId: 1 } : { description: 'A sample description for the test browser.', developers: 'Sample Studio', genres: 'Action', released: '2024' } }, 400); return true;
    case 'startMenu': r('startMenu', { apps: [['Claude', '#d97757', '#5a2a1a'], ['ChatGPT', '#10a37f', '#0a3a2a'], ['Visual Studio Code', '#2b8fff', '#0a2a5a'], ['Blender', '#ff8a2a', '#3a1a0a'], ['Discord', '#5865f2', '#1a1f5a'], ['Figma', '#a259ff', '#2a0a4a'], ['Notepad', '#8aa0b8', '#1a2430'], ['OBS Studio', '#4a4a5a', '#101018'], ['Spotify', '#1ed760', '#0a3a1a']].map(([name, a, b]) => ({ name, path: `C:\\Start\\${name}.lnk`, process: name.split(' ')[0], icon: pic(a, b, 64, 64) })) }, 200); return true;
    case 'openStudio': console.info('[mock] openStudio', m); return true;
    case 'openItem': console.info('[mock] openItem', m.item && m.item.name); return true;
    case 'openUrl': console.info('[mock] openUrl', m.url); return true;
    default: return false;
  }
}
