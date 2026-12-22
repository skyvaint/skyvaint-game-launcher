"""Takes the pictures in Extras, Help from the page itself, with the made-up data of js/mock.js.

  python tools/help_shots.py [guide ...]      (tools/dev_server.py must be running on port 5510)

Uses Edge without a window, in a throw-away profile. Pictures of other people's games are kept out: their address is blocked.
"""
from concurrent import futures
import pathlib, re, shutil, subprocess, sys, tempfile, time
from PIL import Image
root = pathlib.Path(__file__).resolve().parent.parent
ids = sys.argv[1:] or re.findall(r"shot: '(\w+)'", (root / 'wwwroot/app/js/help-data.js').read_text('utf8'))
out = root / 'wwwroot/app/img/help'; out.mkdir(parents=True, exist_ok=True)
edge = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
tmp = tempfile.mkdtemp(prefix='sv-shots-')
try:
    def shoot(i):
        png = pathlib.Path(tmp) / f'{i}.png'
        subprocess.run([edge, '--headless=new', '--no-first-run', '--hide-scrollbars', '--mute-audio', '--use-angle=d3d11', '--window-size=1440,960', f'--user-data-dir={tmp}/{i}',
                        '--host-resolver-rules=MAP *.rbxcdn.com 127.0.0.1:9', f'--screenshot={png}', f'http://localhost:5510/__frame?boot=off&shot={i}&s={time.time_ns()}'], timeout=90, capture_output=True)
        if not png.exists(): print(i, 'no picture'); return
        Image.open(png).convert('RGB').crop((0, 0, 1440, 810)).save(out / f'{i}.jpg', quality=82, optimize=True); print(i, (out / f'{i}.jpg').stat().st_size // 1024, 'KB', Image.open(png).size)
    with futures.ThreadPoolExecutor(3) as pool: list(pool.map(shoot, ids))
finally:
    shutil.rmtree(tmp, ignore_errors=True)
