"""Cross-compile for the A-210 using the existing MIPS SQLite build."""
import argparse
import hashlib
import ipaddress
import json
import subprocess
from common import ROOT, LOCAL, DIST, settings

parser = argparse.ArgumentParser()
parser.add_argument('--portable', action='store_true')
args = parser.parse_args()
config = settings() if not args.portable or (LOCAL/'settings.json').exists() else {'zig':'zig'}
source = ROOT / 'services/popcorn'
vendor = ROOT / 'vendor'
out = DIST / ('portable/server' if args.portable else 'popcorn')
out.mkdir(parents=True, exist_ok=True)
for name, digest in {
    'sqlite3.h':'40f64c4288bb9ec835d5f8926bfcbb610e715af625d4041a4d82beaaa3945ed6',
    'sqlite3-mips.o':'f29aea299f3d427914de53a0c8b4bfa40cd344df0267f7a4863c6f69552f12be',
}.items():
    if hashlib.sha256((vendor/name).read_bytes()).hexdigest()!=digest:
        raise ValueError(name+' differs from the verified dependency')
sql = source / 'catalog.sql'
header = []
if not args.portable:
    if (LOCAL/'catalog.sql').exists():
        sql = LOCAL/'catalog.sql'
    ip = ipaddress.IPv4Address(config['host'])
    tv = ipaddress.IPv4Address(config['tv'])
    if int(tv) >> 8 != int(ip) >> 8:
        raise ValueError('TV and server must share the same /24 network')
    header.extend([f'#define FILMORA_HOST "{ip}"', f'#define FILMORA_TV {int(tv)}U'])
header.append('#define FILMORA_CATALOG '+json.dumps(sql.read_text(encoding='utf-8-sig'),ensure_ascii=False))
(out/'filmora-config.h').write_bytes(('\n'.join(header)+'\n').encode())
subprocess.run([config['zig'],'cc','-target','mipsel-linux.2.6.22-gnueabi.2.8',
    '-mcpu=mips32r2','-msoft-float','-Os','-fno-sanitize=undefined','-fno-pie',
    '-fstack-protector-strong','-Wl,-z,now','-Wl,-z,relro','-no-pie','-s',
    '-I',str(vendor),'-I',str(out),str(source/'jukebox.c'),str(vendor/'sqlite3-mips.o'),
    '-lm','-lpthread','-ldl','-o',str(out/'pch-jukebox')],cwd=out,check=True)
print('Built', out/'pch-jukebox')
