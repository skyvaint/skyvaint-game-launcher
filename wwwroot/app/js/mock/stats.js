// Sample answers for the test browser (stats). Return true when the message was answered.
// r(type, data, ms) answers with the question's token; say(msg) sends anything.
// Made-up figures for design work only: the real ones come from the shell (Sampler.cs, Roblox's public data).
const D = 864e5, day = (n) => new Date(Date.now() + n * D).toISOString().slice(0, 10);
const pic = (a, b) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x2=".7" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><circle cx="44" cy="20" r="14" fill="#fff" opacity=".25"/></svg>`);
const GAMES = [['Island Tycoon', '#46f0a8', '#1a8a9a', 312, 1840000], ['Hypershot', '#ff6a3d', '#ff2f5e', 1284, 9420000], ['Backrooms Escape', '#ffd45a', '#6a4a1a', 46, 212000], ['Sky Obby', '#28c8ff', '#5a4bff', 8, 18400]];
const seed = (n) => { let x = Math.sin(n) * 1e4; return x - Math.floor(x); };

// The PC, wandering a little each second
const pc = { cpu: 12, gpu: 20, ram: 0.46, down: 4e6, up: 4e5, gb: 2 ** 30 };
const walk = (v, lo, hi, step) => Math.max(lo, Math.min(hi, v + (Math.random() - 0.5) * step));

export default function answer(m, r) {
  if (m.type === 'pcNow') {
    pc.cpu = walk(pc.cpu, 2, 96, 14); pc.gpu = walk(pc.gpu, 0, 99, 18); pc.ram = walk(pc.ram, 0.3, 0.9, 0.02); pc.down = walk(pc.down, 2e4, 9e7, 2e7); pc.up = walk(pc.up, 1e4, 2e7, 2e6);
    r('pc', { cpu: +pc.cpu.toFixed(1), ramTotal: 31.3 * pc.gb, ramUsed: Math.round(31.3 * pc.gb * pc.ram), gpu: +pc.gpu.toFixed(1), gpuName: 'NVIDIA GeForce RTX 5060',
      gpus: [{ name: 'NVIDIA GeForce RTX 5060', busy: +pc.gpu.toFixed(1), vramUsed: 2.1 * pc.gb, vramTotal: 8 * pc.gb, integrated: false }, { name: 'AMD Radeon 860M Graphics', busy: 3, vramUsed: null, vramTotal: 0.5 * pc.gb, integrated: true }],
      drives: [{ name: 'C:\\', label: 'Windows', total: 953 * pc.gb, free: 212 * pc.gb, busy: +walk(4, 0, 30, 8).toFixed(1) }, { name: 'D:\\', label: 'Games', total: 1863 * pc.gb, free: 120 * pc.gb, busy: null }],
      net: 'Ethernet', netIn: Math.round(pc.down / 8), netOut: Math.round(pc.up / 8), netInBits: Math.round(pc.down), netOutBits: Math.round(pc.up) }, 40);
    return true;
  }
  if (m.type === 'robloxStats') {
    const ids = (m.universeIds || []).map(Number), items = [], history = {};
    ids.forEach((id, i) => {
      const [name, a, b, playing, visits] = GAMES[(id - 1 + GAMES.length) % GAMES.length], days = i === 2 ? 3 : 40;
      items.push({ universeId: id, name, playing, visits, favorites: Math.round(visits / 82), up: Math.round(visits / 230), down: Math.round(visits / 2300), updated: new Date(Date.now() - (i + 1) * 2.3 * D).toISOString(), icon: pic(a, b) });
      history[id] = Array.from({ length: days }, (_, k) => ({ d: day(k - days + 1), playing: k === days - 1 ? playing : Math.round(playing * (0.6 + 0.5 * seed(id * 99 + k) + k / days * 0.3)), visits: Math.round(visits - (days - 1 - k) * visits * 0.004) }));
    });
    r('robloxStats', { items, history }, 500);
    return true;
  }
  return false;
}
