"""Deploy a bundled web page on an already configured Popcorn. No restart required."""
import argparse
import hashlib
import json
import secrets
import subprocess
import urllib.request
from common import settings, DIST, LOCAL
from build_web import DECODER_FILES

parser = argparse.ArgumentParser()
parser.add_argument('--apply', action='store_true',help='Install after confirming the current page matches the local baseline')
args=parser.parse_args()
cfg=settings()
folder='/persistfs/pch-jukebox'
url='http://'+cfg['host']
new=(DIST/'web/index.html').read_bytes()

def fetch(path):
    with urllib.request.urlopen(url+path,timeout=12) as res:
        return res.read()

def sha(b):
    return hashlib.sha256(b).hexdigest()

before=fetch(':8095/')
print('Live',sha(before),'Built',sha(new),flush=True)
if not args.apply:
    raise SystemExit(0)

baseline=LOCAL/'installed/web-current.html'
if not baseline.is_file() or baseline.read_bytes()!=before:
    raise SystemExit('Remote content differs from .local/installed/web-current.html. Review it before updating.')

def remote(command,data=None):
    cmd=['ssh','-F',cfg['ssh_config'],'-o','BatchMode=yes','-o','ConnectTimeout=6',cfg['ssh_alias']]
    return subprocess.run(cmd+['set -e; cd '+folder+'; '+command],input=data,stdout=subprocess.PIPE,timeout=35,check=True).stdout

# BusyBox on this model provides md5sum for checking accidental file changes.
oldsum=hashlib.md5(before).hexdigest()
newsum=hashlib.md5(new).hexdigest()
tag=secrets.token_hex(5)
# Versioned decoder files stay separate. Never replace different files under a cached URL.
for name in DECODER_FILES:
    filename = 'avi-0822-' + name
    body = (DIST/'web'/filename).read_bytes()
    temp = filename+'.pending-'+tag
    if remote('if test -e '+filename+'; then echo exists; fi').strip() != b'exists':
        remote(f'''test ! -e {temp}
umask 022
set -C
cat > {temp}
test "$(md5sum {temp} | cut -d ' ' -f1)" = "{hashlib.md5(body).hexdigest()}"
ln {temp} {filename}
rm {temp}''',body)
    if sha(fetch(':8095/avi-0822/'+name)) != sha(body):
        raise SystemExit('Decoder mismatch: '+name)
    print('Verified',filename,len(body),flush=True)
if new == before:
    raise SystemExit(0)
backup='index.html.before-'+tag
pending='index.html.pending-'+tag
remote(f'''test ! -e {pending}
test ! -e {backup}
umask 022
cat > {pending}
test "$(md5sum {pending} | cut -d ' ' -f1)" = "{newsum}"
test "$(md5sum index.html | cut -d ' ' -f1)" = "{oldsum}"
cp -p index.html {backup}
test "$(md5sum {backup} | cut -d ' ' -f1)" = "{oldsum}"
mv {pending} index.html''',new)
try:
    for port in (':8095',':80'):
        if fetch(port+'/')!=new or not json.loads(fetch(port+'/api/catalog'))['titles']:
            raise RuntimeError('Unexpected HTTP response on '+port)
except Exception:
    remote(f'''test "$(md5sum index.html | cut -d ' ' -f1)" = "{newsum}"
cp -p {backup} {pending}
mv {pending} index.html''')
    raise
baseline.write_bytes(new)
print('Verified ports 8095 and 80. Backup:',backup)
