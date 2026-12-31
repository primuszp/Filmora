"""Create a portable release without personal configuration, overlays, keys or media."""
import subprocess
import sys
import zipfile
import build_web
from common import DIST, ROOT, stage_tv

subprocess.run([sys.executable, '-X', 'utf8', ROOT/'tools/build_server.py', '--portable'],check=True)
build_web.build(portable=True)
tv = stage_tv(portable=True)
server = DIST/'portable/server'
out = DIST/'Filmora-A210.zip'
with zipfile.ZipFile(out.with_suffix('.tmp'), 'w', compression=zipfile.ZIP_DEFLATED) as z:
    for name in ['config.xml','app.js','screen.css','index.html','icon.png']:
        z.write(tv/name, 'tizen/'+name)
    for name in ['pch-jukebox','index.html']:
        z.write(server/name,'server/'+name)
    for file in build_web.DECODER_FILES:
        z.write(server/('avi-0822-'+file),'server/avi-0822-'+file)
    z.write(ROOT/'services/popcorn/start.sh','server/start.sh')
    z.write(ROOT/'services/popcorn/readymedia.sh','server/readymedia.sh')
    z.write(ROOT/'tools/setup.py','setup.py')
    z.write(ROOT/'docs/A210.md','README.md')
with zipfile.ZipFile(out.with_suffix('.tmp')) as z:
    if z.testzip():
        raise ValueError('Invalid release archive')
out.with_suffix('.tmp').replace(out)
print('Portable release:',out)
