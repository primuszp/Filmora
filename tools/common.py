"""Local build configuration. Never include credentials in a client."""
import json
import ipaddress
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets'
DIST = ROOT / 'dist'
LOCAL = ROOT / '.local'

def settings():
    file = LOCAL / 'settings.json'
    if not file.exists():
        raise SystemExit('Copy settings.example.json to .local/settings.json and edit host and tv.')
    values = json.loads(file.read_text(encoding='utf-8-sig'))
    for k in ('host', 'tv'):
        ip = ipaddress.IPv4Address(values[k])
        if not ip.is_private or ip.is_loopback or ip.is_unspecified:
            raise ValueError(f'{k} must be a private LAN address')
    return values

def stage_tv():
    host = settings()['host']
    out = DIST / 'Filmtar'
    out.mkdir(exist_ok=True, parents=True)
    for name in ('app.js','screen.css','index.html','config.xml'):
        data = (ROOT / 'apps/tizen' / name).read_text(encoding='utf-8')
        data = data.replace('{{JUKEBOX_URL}}', f'http://{host}:8095')
        (out / name).write_bytes(data.encode('utf-8'))
    for name in ['icon.png', *(f'scene-{i}.jpg' for i in range(6))]:
        shutil.copyfile(ASSETS/name, out/name)
    return out

if __name__ == '__main__':
    print(stage_tv())
