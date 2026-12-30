"""Bundle the page for the Popcorn server, which serves one HTML entry point."""
import json
import base64
import subprocess
from common import ROOT, ASSETS, DIST, artwork, client_js

def data_uri(filename, mime):
    return 'data:image/' + mime + ';base64,' + base64.b64encode((ASSETS / filename).read_bytes()).decode()

def build(portable=False):
    source = ROOT / 'apps/web'
    out = DIST / ('portable/server' if portable else 'web')
    out.mkdir(parents=True, exist_ok=True)
    html = (source / 'index.html').read_text(encoding='utf-8')
    css = (source / 'screen.css').read_text(encoding='utf-8')
    mapping = artwork(portable)
    js = client_js('web', mapping)
    controller = (source / 'popcorn.js').read_text(encoding='utf-8')
    js = js.replace('/* FILMORA_POPCORN */', controller)
    js = js.replace('/* FILMORA_MKV */', (source / 'mkv.js').read_text(encoding='utf-8'))
    images = {i:data_uri(f'scene-{i}.jpg','jpeg') for i in set(mapping.values())}
    js = js.replace('window.filmoraScenes', json.dumps(images))
    subprocess.run(['node', '--check', '-'], input=js.encode('utf-8'), check=True)
    html = html.replace('<!-- FILMORA_CSS -->','<style>\n'+css+'\n</style>')
    # Ship the experimental MKV parser and its licence offline in the web build only.
    shaka = ROOT / 'node_modules/shaka-player'
    library = (shaka / 'dist/shaka-player.experimental-es2021.js').read_text(encoding='utf-8')
    license_text = (shaka / 'LICENSE').read_text(encoding='utf-8')
    assert '</script' not in (library + license_text).lower()
    scripts = '<script type="text/plain" id="shaka-license">' + license_text + '</script>\n'
    scripts += '<script>\n' + library + '\n</script>\n<script>\n' + js + '\n</script>'
    html = html.replace('<!-- FILMORA_JS -->', scripts)
    html = html.replace('icon.png',data_uri('icon.png','png'))
    assert '<script>' in html and '<style>' in html and 'Filmora' in html and 'data:image/png' in html
    name = out / 'index.html'
    name.write_bytes(html.encode('utf-8'))
    print(name, name.stat().st_size)

if __name__ == '__main__':
    build()
