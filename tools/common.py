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

def artwork(portable):
    file = LOCAL / 'artwork.json'
    if portable or not file.exists():
        return {}
    mapping = json.loads(file.read_text(encoding='utf-8-sig'))
    if any(not key.isdecimal() or type(n) is not int or not 0 <= n < 6 for key,n in mapping.items()):
        raise ValueError('Invalid artwork.json')
    return mapping

def translations():
    languages = {}
    for path in sorted((ROOT/'locales').glob('*.json')):
        messages = json.loads(path.read_text(encoding='utf-8'))
        if not messages.get('languageName'):
            raise ValueError(f'Missing languageName in {path.name}')
        languages[path.stem] = messages
    if 'hu' not in languages:
        raise ValueError('Missing default locale')
    # The web build embeds this script directly inside HTML.
    return json.dumps(languages, ensure_ascii=False).replace('<', r'\u003c')

def client_js(name, mapping):
    language = (ROOT / 'apps/shared/i18n.js').read_text(encoding='utf-8')
    shared = language.replace('/* FILMORA_LOCALES */ {}', translations())
    shared += '\n' + (ROOT / 'apps/shared/theme.js').read_text(encoding='utf-8')
    shared += '\n' + (ROOT / 'apps/shared/catalog.js').read_text(encoding='utf-8')
    shared += '\n' + (ROOT / 'apps/shared/remove.js').read_text(encoding='utf-8')
    shared += '\n' + (ROOT / 'apps/shared/music.js').read_text(encoding='utf-8')
    js = (ROOT / 'apps' / name / 'app.js').read_text(encoding='utf-8')
    return js.replace('/* FILMORA_SHARED */',shared.replace('window.filmoraArtwork',json.dumps(mapping)))

def client_css(name):
    files = ('shared/theme.css', name + '/screen.css', 'shared/remove.css', 'shared/music.css')
    return '\n'.join((ROOT / 'apps' / file).read_text(encoding='utf-8') for file in files)

def stage_tv(portable=False):
    base = '{{JUKEBOX_URL}}' if portable else 'http://' + settings()['host'] + ':8095'
    out = DIST / ('portable/tizen' if portable else 'Filmtar')
    mapping = artwork(portable)
    out.mkdir(exist_ok=True, parents=True)
    for name in ('app.js','screen.css','index.html','config.xml'):
        if name == 'app.js':
            data = client_js('tizen', mapping)
        elif name == 'screen.css':
            data = client_css('tizen')
        else:
            data = (ROOT / 'apps/tizen' / name).read_text(encoding='utf-8')
        data = data.replace('{{JUKEBOX_URL}}', base)
        (out / name).write_bytes(data.encode('utf-8'))
    for old in out.glob('scene-*.jpg'):
        if old.name not in {f'scene-{i}.jpg' for i in mapping.values()}:
            old.unlink()
    for name in ['icon.png' , *(f'scene-{i}.jpg' for i in set(mapping.values()))]:
        shutil.copyfile(ASSETS/name, out/name)
    return out

if __name__ == '__main__':
    print(stage_tv())
