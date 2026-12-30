"""Build the TV app with the official Web CLI. Installation requires --install."""
from pathlib import Path
from common import ROOT, settings, stage_tv
import argparse, hashlib, subprocess, zipfile, xml.etree.ElementTree as ET

root = ROOT/'dist'
sdk = Path(settings()['sdk'])
app = stage_tv()
build = app/'.buildResult'
ide = sdk/'tools'/'ide'
vendor = ROOT/'vendor'
archive = vendor/'sdk-web-cli-2.5.107.zip'
web = vendor/'webcli'/'data'/'tools'/'ide'/'lib-ncli'
expected = '65f03c5a8ac8c527190fd82381ecc8435bba0bc975f7efe2bc199eccd8aae085'
parser = argparse.ArgumentParser()
parser.add_argument('--profile', help='Samsung TV certificate profile from Certificate Manager')
parser.add_argument('--install', action='store_true',help='Install the newly signed package on the configured TV')
parser.add_argument('--launch', action='store_true',help='Start Filmora after successful installation')
opt = parser.parse_args()
if opt.install and not opt.profile: parser.error('--install needs --profile')
if opt.launch and not opt.install: parser.error('--launch needs --install')
if hashlib.sha256(archive.read_bytes()).hexdigest()!=expected:
    raise ValueError('Web CLI archive checksum mismatch')
with zipfile.ZipFile(archive) as z:
    prefix = 'data/tools/ide/lib-ncli/'
    jars = {Path(n).name:z.read(n) for n in z.namelist() if n.startswith(prefix) and n.endswith('.jar')}
    web.mkdir(parents=True,exist_ok=True)
    for name,data in jars.items(): (web/name).write_bytes(data)
    if not jars or any((web/name).read_bytes()!=data for name,data in jars.items()):
        raise ValueError('Unexpected CLI files')
cp = ';'.join(map(str,[ide/'conf-ncli',ide/'lib-ncli'/'*',*[web/n for n in sorted(jars)],sdk/'library'/'sdk-utils-core.jar']))
def tizen(*args):
    subprocess.run([sdk/'jdk'/'bin'/'java.exe','-Dlog4j.configurationFile=log4j-progress.xml',
                    r'-Djava.library.path=..\lib-ncli\spawner','-cp',cp,'org.tizen.ncli.ide.shell.Main',
                    *args,'--current-workspace-path',root],cwd=ide/'bin',check=True)
subprocess.run(['node.exe','--check',app/'app.js'],check=True)
tizen('build-web','--',app)
files = {'app.js','config.xml','screen.css','index.html','icon.png'} | {f.name for f in app.glob('scene-*.jpg')}
if not all((build/f).read_bytes()==(app/f).read_bytes() for f in files):
    raise ValueError('Unexpected build output')
widget = ET.parse(build/'config.xml').getroot()
if widget.findtext('{http://www.w3.org/ns/widgets}name')!='Filmora':
    raise ValueError('Unexpected widget')
print('Build verified', widget.attrib['version'], flush=True)
if opt.profile:
    out=root/'signed'
    out.mkdir(exist_ok=True)
    old=out/'Filmora.wgt'
    if old.exists(): old.replace(root/'previous.wgt')
    tizen('package','-t','wgt','-s',opt.profile,'-o',out,'--',build)
    packages=list(out.glob('*.wgt'))
    if len(packages)!=1: raise ValueError('Check signed output directory')
    with zipfile.ZipFile(packages[0]) as z:
        if not files.union({'author-signature.xml','signature1.xml'}).issubset(z.namelist()) or z.testzip():
            raise ValueError('Missing signature files or archive error')
        if any(z.read(n)!=(build/n).read_bytes() for n in files):
            raise ValueError('Package content mismatch')
    print('Package contains both signature files:',packages[0])

    if opt.install:
        device = settings()['tv']+':26101'
        tizen('install','-s',device,'--name',packages[0].name,'--',out)
        if opt.launch:
            appid = widget.find('{http://tizen.org/ns/widgets}application').attrib['id']
            tizen('run','-s',device,'-p',appid)
