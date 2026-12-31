"""Create a portable release without personal configuration, overlays, keys or media."""
import argparse
import hashlib
import json
import subprocess
import sys
import zipfile
import build_web
from common import DIST, ROOT, stage_tv

parser = argparse.ArgumentParser()
parser.add_argument('--public', action='store_true', help='Offer the optional decoder separately')
public = parser.parse_args().public
subprocess.run([sys.executable, '-X', 'utf8', ROOT/'tools/build_server.py', '--portable'],check=True)
build_web.build(portable=True)
tv = stage_tv(portable=True)
server = DIST/'portable/server'
out = DIST / ('public' if public else '.') / 'Filmora-A210.zip'
out.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(out.with_suffix('.tmp'), 'w', compression=zipfile.ZIP_DEFLATED) as z:
    for name in ['config.xml','app.js','screen.css','index.html','icon.png']:
        z.write(tv/name, 'tizen/'+name)
    for name in ['pch-jukebox','index.html']:
        z.write(server/name,'server/'+name)
    if public:
        lock = json.loads((ROOT/'package-lock.json').read_text(encoding='utf-8'))
        decoder = lock['packages']['node_modules/libav-wasm']
        if decoder['version'] != '0.8.22':
            raise ValueError('Update the decoder installer before packaging')
        hashes = {f: hashlib.sha256((server/('avi-0822-'+f)).read_bytes()).hexdigest()
                  for f in build_web.DECODER_FILES}
        z.writestr('decoder.json', json.dumps({'integrity': decoder['integrity'], 'sha256': hashes}))
        z.write(ROOT/'tools/decoder.py', 'decoder.py')
        z.write(ROOT/'apps/web/message-id.js', 'message-id.js')
    else:
        for file in build_web.DECODER_FILES:
            z.write(server/('avi-0822-'+file),'server/avi-0822-'+file)
    z.write(ROOT/'services/popcorn/start.sh','server/start.sh')
    z.write(ROOT/'services/popcorn/readymedia.sh','server/readymedia.sh')
    z.write(ROOT/'tools/setup.py','setup.py')
    z.write(ROOT/'docs/A210.md','README.md')
    z.write(ROOT/'LICENSE', 'LICENSE')
with zipfile.ZipFile(out.with_suffix('.tmp')) as z:
    if z.testzip():
        raise ValueError('Invalid release archive')
out.with_suffix('.tmp').replace(out)
print('Portable release:',out)
