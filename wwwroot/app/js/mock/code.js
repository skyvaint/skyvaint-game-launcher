// Sample answers for the test browser (code). Return true when the message was answered.
// r(type, data, ms) answers with the question's token; say(msg) sends anything.
// Keeps a small file system in memory, so Code can open, edit, save, create, rename and delete as it would for real.
// window.codeMock.touch(path, text) changes a file "on disk" behind the editor's back, to try what happens then.
const fs = new Map(); // lower-case path -> { path, dir, text, mtime }
const now = () => Date.now();
const k = (p) => p.replace(/[\\/]+$/, '').toLowerCase();
const parent = (p) => p.slice(0, p.lastIndexOf('\\'));
const put = (path, text, dir = false) => { let d = parent(path); while (d.length > 3 && !fs.has(k(d))) { fs.set(k(d), { path: d, dir: true, mtime: now() }); d = parent(d); } fs.set(k(path), { path, dir, text: dir ? undefined : text, mtime: now() - Math.round(Math.random() * 9e7) }); };
const kids = (p) => [...fs.values()].filter((e) => k(parent(e.path)) === k(p));
const roots = ['C:\\Code\\island', 'C:\\Code\\skyvaint'];
const inside = (p) => roots.some((r) => k(p) === k(r) || k(p).startsWith(k(r) + '\\'));

const big = ['--!strict', '-- A long generated table, to see that Code stays quick on big files.', 'local Items = {}', ''];
for (let i = 1; i <= 6000; i++) big.push(`Items[${i}] = { id = ${i}, name = "Item ${i}", price = ${(i * 37) % 900 + 10}, rare = ${i % 17 === 0} } -- row ${i}`);
big.push('', 'return Items', '');

put('C:\\Code\\island\\default.project.json', JSON.stringify({ name: 'island', tree: { $className: 'DataModel', ReplicatedStorage: { Shared: { $path: 'src/shared' } }, ServerScriptService: { Server: { $path: 'src/server' } }, StarterPlayer: { StarterPlayerScripts: { Client: { $path: 'src/client' } } } } }, null, 2) + '\n');
put('C:\\Code\\island\\README.md', '# Island Tycoon\n\nBuild with **Rojo**: `rojo serve`, then connect from Studio.\n\n- Server code is in `src/server`\n- Player code is in `src/client`\n- [Rojo docs](https://rojo.space)\n');
put('C:\\Code\\island\\aftman.toml', '# Tools for this project\n[tools]\nrojo = "rojo-rbx/rojo@7.4.4"\nselene = "Kampfkarren/selene@0.27.1"\nstylua = "JohnnyMorganz/StyLua@0.20.0"\n');
put('C:\\Code\\island\\selene.toml', 'std = "roblox"\n\n[lints]\nshadowing = "allow"\n');
put('C:\\Code\\island\\src\\shared\\Shop.luau', `--!strict\n-- Prices of the island shop. One place to change them.\nlocal Shop = {}\n\nlocal BASE = 120\nlocal GROWTH = 1.4\n\nexport type Tier = number\n\nfunction Shop.price(tier: Tier): number\n\tassert(tier >= 1, "tiers start at 1")\n\treturn math.floor(BASE * GROWTH ^ (tier - 1) + 0.5)\nend\n\nfunction Shop.buy(player: Player, tier: Tier): boolean\n\tlocal stats = player:FindFirstChild("leaderstats")\n\tlocal coins = stats and stats:FindFirstChild("Coins") :: IntValue?\n\tif not coins or coins.Value < Shop.price(tier) then\n\t\treturn false\n\tend\n\tcoins.Value -= Shop.price(tier)\n\treturn true\nend\n\n--[[\n\tA long comment\n\tover lines\n]]\nreturn Shop\n`);
put('C:\\Code\\island\\src\\shared\\Items.luau', big.join('\n'));
put('C:\\Code\\island\\src\\server\\Rounds.server.luau', `--!strict\nlocal Players = game:GetService("Players")\nlocal ReplicatedStorage = game:GetService("ReplicatedStorage")\nlocal Shop = require(ReplicatedStorage.Shared.Shop)\n\nlocal ROUND = 90\n\nlocal function startRound()\n\tfor _, player in Players:GetPlayers() do\n\t\tprint(\`{player.Name} joins round\`)\n\tend\n\ttask.wait(ROUND)\nend\n\nwhile true do\n\tstartRound()\nend\n`);
put('C:\\Code\\island\\src\\server\\init.server.luau', '-- Server entry\nprint("Server up")\n');
put('C:\\Code\\island\\src\\client\\Hud.client.luau', `--!strict\nlocal Players = game:GetService("Players")\nlocal player = Players.LocalPlayer\nlocal gui = player:WaitForChild("PlayerGui")\n\nlocal label = Instance.new("TextLabel")\nlabel.Size = UDim2.fromScale(0.2, 0.05)\nlabel.Text = "Coins: 0"\nlabel.Parent = gui\n`);
put('C:\\Code\\island\\assets', '', true);
put('C:\\Code\\skyvaint\\Program.cs', 'using System;\n\nnamespace Demo;\n\npublic static class Program\n{\n    // The start.\n    public static void Main(string[] args)\n    {\n        var name = args.Length > 0 ? args[0] : "world";\n        Console.WriteLine($"Hello, {name}!");\n    }\n}\n');
put('C:\\Code\\skyvaint\\tools\\stats.py', 'import json\n\n\ndef load(path: str) -> dict:\n    """Reads the stats file."""\n    with open(path) as f:\n        return json.load(f)\n\n\nif __name__ == "__main__":\n    print(load("stats.json"))\n');
put('C:\\Code\\skyvaint\\web\\app.ts', 'interface Game { id: number; name: string }\n\nexport async function games(): Promise<Game[]> {\n  const r = await fetch(`/api/games`);\n  return r.json();\n}\n');
put('C:\\Code\\skyvaint\\.github\\ci.yml', 'name: build\non: [push]\njobs:\n  build:\n    runs-on: windows-latest\n');

const eolOf = (t) => (t.includes('\r\n') ? 'crlf' : t.includes('\n') ? 'lf' : '');
const err = (r, m, text, extra = {}) => r('codeDone', { op: m.op, ok: false, error: text, ...extra });
const okk = (r, m, d = {}, ms = 40) => r('codeDone', { op: m.op, ok: true, ...d }, ms);

window.codeMock = { fs, touch(path, text) { const e = fs.get(k(path)); if (e) { e.text = text ?? e.text + '\n-- changed by someone else\n'; e.mtime = now(); } }, remove(path) { fs.delete(k(path)); } };

export default function answer(m, r, say) {
  if (m.type === 'files') {
    if (m.op === 'list') { if (!inside(m.path)) { r('files', { error: `${m.path} is not in a folder Work may read.` }); return true; } r('files', { path: m.path, items: kids(m.path).sort((a, b) => b.dir - a.dir || a.path.localeCompare(b.path)).map((e) => ({ name: e.path.split('\\').pop(), dir: !!e.dir, size: e.text?.length })) }, 60); return true; }
    if (m.op === 'read') { const e = fs.get(k(m.path)); r('fileText', e && !e.dir ? { path: m.path, text: e.text, size: e.text.length } : { error: 'Not there' }); return true; }
    if (m.op === 'names') { r('fileNames', { items: [...fs.values()].filter((e) => !e.dir && (m.paths || []).some((p) => k(e.path).startsWith(k(p) + '\\'))).map((e) => e.path) }, 80); return true; }
    if (m.op === 'search') { const items = []; const q = String(m.q).toLowerCase(); for (const e of fs.values()) { if (e.dir) continue; e.text.split('\n').forEach((l, i) => { if (items.length < 2000 && l.toLowerCase().includes(q)) items.push({ path: e.path, line: i + 1, text: l.slice(0, 400) }); }); } r('fileHits', { q: m.q, items }, 200); return true; }
    return false;
  }
  if (m.type !== 'code') return false;
  const e = m.path ? fs.get(k(m.path)) : null;
  switch (m.op) {
    case 'pickFolder': { const p = 'C:\\Code\\tools'; roots.push(p); if (!fs.has(k(p))) put(p + '\\notes.md', '# Notes\n\nA folder added with Add folder.\n'); okk(r, m, { path: p }, 400); return true; }
    case 'scratch': { const d = 'C:\\Users\\you\\Documents\\skyvaint code'; if (!roots.includes(d)) roots.push(d); let i = 1; while (fs.has(k(`${d}\\page ${i}.luau`))) i++; put(`${d}\\page ${i}.luau`, ''); okk(r, m, { path: d, file: `${d}\\page ${i}.luau` }); return true; }
    case 'read': if (!inside(m.path)) return err(r, m, `${m.path} is not in a folder Work may use.`), true; if (!e || e.dir) return err(r, m, 'It is not there any more.'), true; okk(r, m, { path: m.path, text: e.text.replace(/\r\n/g, '\n'), size: e.text.length, mtime: e.mtime, enc: 'utf8', eol: eolOf(e.text), truncated: false, readonly: false }); return true;
    case 'write': {
      if (!inside(m.path)) return err(r, m, 'Not in a folder Work may use.'), true;
      if (e && !m.force && m.mtime && e.mtime !== m.mtime) return err(r, m, 'It changed on disk after it was opened.', { conflict: true, mtime: e.mtime }), true;
      if (!e && !m.force && m.mtime) return err(r, m, 'It was deleted or moved after it was opened.', { conflict: true, gone: true }), true;
      const text = m.eol === 'crlf' ? m.text.replace(/\n/g, '\r\n') : m.text; if (e) { e.text = text; e.mtime = now(); } else put(m.path, text); const n = fs.get(k(m.path)); n.mtime = now();
      okk(r, m, { path: m.path, mtime: n.mtime, size: text.length, enc: m.enc || 'utf8' }, 120); return true;
    }
    case 'create': if (!inside(m.path)) return err(r, m, 'Not in a folder Work may use.'), true; if (e) return err(r, m, m.path.split('\\').pop() + ' is already there.'), true; put(m.path, m.dir ? undefined : m.text || '', !!m.dir); fs.get(k(m.path)).mtime = now(); okk(r, m, { path: m.path, dir: !!m.dir, mtime: fs.get(k(m.path)).mtime }); return true;
    case 'rename': {
      const from = fs.get(k(m.from)); if (!from) return err(r, m, 'It is not there any more.'), true; if (fs.has(k(m.to)) && k(m.to) !== k(m.from)) return err(r, m, m.to.split('\\').pop() + ' is already there.'), true;
      for (const [key, x] of [...fs]) if (key === k(m.from) || key.startsWith(k(m.from) + '\\')) { fs.delete(key); x.path = m.to + x.path.slice(m.from.length); fs.set(k(x.path), x); }
      okk(r, m, { from: m.from, to: m.to, dir: !!from.dir }); return true;
    }
    case 'delete': if (!e) return err(r, m, 'It is not there any more.'), true; for (const key of [...fs.keys()]) if (key === k(m.path) || key.startsWith(k(m.path) + '\\')) fs.delete(key); okk(r, m, { path: m.path, dir: !!e.dir, recycled: true }, 150); return true;
    case 'stat': { const items = [...(m.path ? [m.path] : []), ...(m.paths || [])].map((p) => { const x = fs.get(k(p)); return x ? { path: p, exists: true, dir: !!x.dir, size: x.text?.length || 0, mtime: x.mtime } : { path: p, exists: false }; }); okk(r, m, { ...(items[0] || {}), items }); return true; }
  }
  err(r, m, 'Unknown request: ' + m.op); return true;
}
