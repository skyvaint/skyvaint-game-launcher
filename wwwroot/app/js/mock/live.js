// Live data for the test browser, through tools/dev_server.py: Roblox's public data, sounds and Windows' own media
// folders. With an ordinary web server these simply say they are not there.
const off = 'Start the page with tools/dev_server.py to see live data here.';
let accounts = 0;
export default function answer(m, r) {
  if (m.type === 'net') { const t = Date.now(); fetch('/__net?u=' + encodeURIComponent(m.url)).then(async (x) => { let data = null; try { data = await x.json(); } catch {} r('net', { ok: x.ok, status: x.status, data, at: t, error: x.ok ? '' : x.status === 404 && !data ? off : `Roblox answered ${x.status}.` }, 0); }).catch(() => r('net', { ok: false, error: off })); return true; }
  if (m.type === 'sound') { fetch('/__sound?id=' + m.id).then((x) => r('sound', x.ok ? { ok: true, id: m.id, url: '/__sound?id=' + m.id } : { ok: false, id: m.id, need: 'account', error: 'Roblox plays this one only for someone signed in.' }, 0)); return true; }
  if (m.type === 'rbxApi') { r('rbxApi', { ok: true, url: '/__api' }, 60); return true; }
  if (m.type === 'lib') {
    if (m.op === 'places') r('lib', { places: [{ id: 'music', name: 'Music', path: 'C:\\Users\\you\\Music' }, { id: 'windows', name: 'Windows sounds', path: 'C:\\Windows\\Media' }] });
    if (m.op === 'list') fetch('/__lib?kind=' + m.kind).then((x) => x.json()).then((d) => r('lib', d, 0)).catch(() => r('lib', { items: [], error: off }));
    if (m.op === 'pick') r('lib', { path: 'C:\\Sounds', name: 'Sounds' });
    if (m.op === 'save') { const a = document.createElement('a'); window.lastSaved = { name: m.name, size: m.data.length, data: m.data }; a.remove(); r('lib', { ok: true, name: m.name, k: 'saved' }); }
    return true;
  }
  return false;
}
