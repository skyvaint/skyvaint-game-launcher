"""The page in an ordinary browser, with live data: serves wwwroot like `python -m http.server`, and answers for the
shell what the page cannot reach by itself (js/mock/live.js asks here). For design work and checks only.

  /__net?u=<address>     Roblox's public data (the same addresses MainForm.Net.cs allows, reading only)
  /__sound?id=<id>       a Roblox sound that needs no sign-in
  /__api                 the engine's API list as RobloxDump.cs would make it (made once by the probe, see below)
  /__lib?kind=<kind>     files of a kind from Windows' own media folders and --media <folder>
  /__file?p=<path>       one of those files
  /__hold, /__ready      for help_shots.py: a page opened with ?shot= counts as loaded only once it says it is ready
"""
import http.server, json, os, sys, urllib.parse, urllib.request, functools, gzip, mimetypes, re, threading, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', 'wwwroot'); PORT = int(os.environ.get('PORT', 5510))
HOSTS = {'apis.roblox.com', 'games.roblox.com', 'thumbnails.roblox.com', 'badges.roblox.com', 'economy.roblox.com', 'users.roblox.com', 'groups.roblox.com', 'devforum.roblox.com', 'develop.roblox.com', '4277980205320394.hostedstatus.com', 'clientsettingscdn.roblox.com'}
MEDIA = [os.path.join(os.environ.get('WINDIR', 'C:\\Windows'), 'Media'), os.path.join(os.environ.get('WINDIR', 'C:\\Windows'), 'Web')] + [a for i, a in enumerate(sys.argv) if i and sys.argv[i - 1] == '--media']
KINDS = {'sound': ('.mp3', '.ogg', '.wav', '.flac', '.m4a'), 'video': ('.mp4', '.webm', '.mov', '.m4v'), 'picture': ('.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg')}
kept, lock, listed, ready = {}, threading.Lock(), set(), {}

def fetch(url, secs=60):
    with lock:
        if url in kept and time.time() - kept[url][0] < secs: return kept[url][1:]
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'Accept-Encoding': 'gzip', 'User-Agent': 'Mozilla/5.0'}), timeout=16) as r:
            b = r.read(); b = gzip.decompress(b) if r.headers.get('Content-Encoding') == 'gzip' else b; got = (r.status, b)
    except urllib.error.HTTPError as e: got = (e.code, e.read())
    with lock: kept[url] = (time.time(), *got)
    return got

class Page(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def out(self, code, body, kind='application/json'):
        self.send_response(code); self.send_header('Content-Type', kind); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        try:
            if u.path in ('/__hold', '/__ready'):
                e = ready.setdefault(q['s'], threading.Event())
                if u.path == '/__ready': e.set()
                else: e.wait(40)
                return self.out(200, b'', 'image/png')
            if u.path == '/__frame':
                return self.out(200, f'<body style="margin:0;background:#000"><iframe src="/app/?{u.query}" style="border:0;display:block;width:1440px;height:810px">'.encode(), 'text/html')
            if u.path == '/app/' and 'shot' in q and 's' in q:
                return self.out(200, open(os.path.join(ROOT, 'app', 'index.html'), 'rb').read().replace(b'</body>', f'<img src="/__hold?s={int(q["s"])}" style="display:none"></body>'.encode()), 'text/html; charset=utf-8')
            if u.path == '/__missing':
                open(os.path.join(HERE, '..', 'obj', 'help-shots.log'), 'a', encoding='utf8').write(urllib.parse.unquote(u.query) + '\n'); return self.out(200, b'{}')
            if u.path == '/__net':
                if urllib.parse.urlparse(q['u']).hostname not in HOSTS: return self.out(403, b'{}')
                return self.out(*fetch(q['u']))
            if u.path == '/__sound':
                code, b = fetch(f"https://assetdelivery.roblox.com/v2/assetId/{int(q['id'])}", 600); j = json.loads(b)
                if not j.get('locations'): return self.out(401, b'{}')
                return self.media(fetch(j['locations'][0]['location'], 600)[1], 'audio/ogg')
            if u.path == '/__api':
                p = os.path.join(HERE, 'api-sample.json')
                return self.out(200, open(p, 'rb').read()) if os.path.exists(p) else self.out(404, b'{}')
            if u.path == '/__lib':
                items = []
                for root in MEDIA:
                    for d, _, fs in os.walk(root):
                        for f in fs:
                            if f.lower().endswith(KINDS[q['kind']]) and len(items) < 400: p = os.path.join(d, f); listed.add(p); items.append({'k': p, 'name': f, 'dir': os.path.relpath(d, root).replace('.', '') , 'size': os.path.getsize(p), 'at': os.path.getmtime(p) * 1000})
                return self.out(200, json.dumps({'items': items}).encode())
            if u.path == '/__file':
                if q['p'] not in listed: return self.out(404, b'')
                return self.media(open(q['p'], 'rb').read(), mimetypes.guess_type(q['p'])[0] or 'application/octet-stream')
        except Exception as e: return self.out(502, json.dumps({'error': str(e)}).encode())
        super().do_GET()
    def media(self, b, kind):
        m = re.match(r'bytes=(\d+)-(\d*)', self.headers.get('Range', ''))
        if not m: self.send_response(200); a, z = 0, len(b) - 1
        else: a = int(m[1]); z = min(int(m[2] or len(b) - 1), len(b) - 1); self.send_response(206); self.send_header('Content-Range', f'bytes {a}-{z}/{len(b)}')
        self.send_header('Content-Type', kind); self.send_header('Accept-Ranges', 'bytes'); self.send_header('Content-Length', str(z - a + 1)); self.end_headers(); self.wfile.write(b[a:z + 1])

if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Page, directory=ROOT)).serve_forever()
