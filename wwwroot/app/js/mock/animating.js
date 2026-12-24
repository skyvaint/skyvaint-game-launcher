// Sample answers for the test browser (Animating). ?noblender: as if Blender were not installed.
const dir = 'C:\\Users\\you\\Documents\\skyvaint animations\\', H = 3600e3;
const items = [{ name: 'sword swing', ago: 2 * H, sent: 2 * H }, { name: 'idle', ago: 26 * H, sent: 27 * H }, { name: 'my first animation', ago: 50 * H }];
const list = () => items.map((i) => ({ name: i.name, path: dir + i.name + '.blend', at: Date.now() - i.ago, sent: i.sent ? dir + i.name + '.rbxmx' : '', sentAt: i.sent ? Math.floor(Date.now() / 6e4) * 6e4 - i.sent : 0 }));
export default function answer(m, r) {
  if (m.type !== 'animating') return false;
  const done = (d = {}, ms) => r('animatingDone', { op: m.op, ok: !d.error, ...d }, ms), q = new URLSearchParams(location.search);
  if (m.op === 'state') done({ blender: !q.has('noblender'), version: '5.1.2', folder: dir, items: q.has('empty') ? [] : list() });
  else if (m.op === 'pick') done({ path: 'C:\\Users\\you\\Downloads\\StarterCharacter.rbxm', name: 'StarterCharacter' }, 200);
  else if (m.op === 'start') { window.animatingStart = m; items.unshift({ name: m.name, ago: 0 }); done(); setTimeout(() => { items[0].sent = 1; }, 5000); }
  else done();
  return true;
}
