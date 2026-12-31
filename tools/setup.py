"""Offline A-210 setup. Work only in a new local directory, never write to the NMJ share."""
import argparse
import ipaddress
from pathlib import Path
import shutil
import sqlite3
import uuid

HERE = Path(__file__).resolve().parent
DRIVES = '/opt/sybhttpd/localhost.drives/'
LAN = [ipaddress.ip_network(cidr) for cidr in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')]

def folder_ok(name):
    return (0 < len(name.encode('utf-8')) <= 255 and name.isprintable()
            and name == name.strip() and not name.startswith('.')
            and name.lower() != 'nmj_database' and '/' not in name and '\\' not in name)

def video_folder(share, requested):
    if not share:
        return requested or 'Video'
    db = share / 'nmj_database/media.db'
    if not db.is_file():
        raise ValueError('A megosztásban nincs nmj_database/media.db.')
    if any(Path(str(db)+ext).exists() for ext in ('-wal','-journal')):
        raise ValueError('Az adatbázishoz napló tartozik. Próbáld újra az NMJ frissítése után.')
    # SQLite accepts a UNC path in the path component, without a URI authority.
    uri = db.resolve().as_uri()
    if uri.startswith('file://') and not uri.startswith('file:///'):
        uri = 'file:////' + uri[len('file://'):]
    conn = sqlite3.connect(uri+'?mode=ro&immutable=1',uri=True)
    try:
        conn.execute('PRAGMA trusted_schema=OFF')
        conn.execute('PRAGMA query_only=ON')
        conn.execute('SELECT ID,TITLE,TITLE_TYPE FROM SHOWS LIMIT 0')
        conn.execute('SELECT SHOWS_ID,VIDEOS_ID FROM SHOWS_VIDEOS LIMIT 0')
        conn.execute('SELECT SERIES_ID,EPISODE_ID,SEASON,EPISODE FROM EPISODES LIMIT 0')
        paths = conn.execute("SELECT DISTINCT substr(PATH,1,instr(PATH,'/')-1) FROM VIDEOS WHERE instr(PATH,'/')>1")
        choices = sorted({v for (v,) in paths if isinstance(v,str) and folder_ok(v)})
    finally:
        conn.close()
    if not requested and len(choices)==1:
        requested = choices[0]
    if requested not in choices:
        raise ValueError('Válassz videómappát a --video kapcsolóval. Elérhető mappák: '+', '.join(choices))
    if not (share / requested).is_dir():
        raise ValueError('Nem található a videómappa a megosztáson.')
    return requested

def main():
    parser = argparse.ArgumentParser(description='Filmora • Popcorn Hour A-210')
    parser.add_argument('--host',help='A Popcorn helyi IPv4-címe')
    parser.add_argument('--share',type=Path,help='A megosztás gyökere (csak olvasás)')
    parser.add_argument('--root',default='auto',help='A lejátszó helyi meghajtója, alapból automatikus')
    parser.add_argument('--video',help='Videómappa neve az NMJ-ben, alapból Video')
    parser.add_argument('--output',type=Path,default=HERE/'Filmora')
    parser.add_argument('--with-decoder',action='store_true',help='AVI/DTS dekóder letöltése az npm-ről')
    opt = parser.parse_args()
    address = opt.host
    if not address and opt.share and str(opt.share).startswith('\\\\'):
        address = str(opt.share).split('\\')[2]
    if not address:
        address = input('Popcorn helyi IP-címe: ').strip()
    try:
        ip = ipaddress.IPv4Address(address)
        if not any(ip in lan for lan in LAN) or ip.packed[-1] in (0,255):
            raise ValueError('Privát helyi IPv4-cím szükséges a /24 hálózaton.')
        if opt.root != 'auto' and not (opt.root.startswith(DRIVES) and folder_ok(opt.root[len(DRIVES):])):
            raise ValueError('Érvénytelen NMJ-gyökér.')
        name = video_folder(opt.share,opt.video)
        if not folder_ok(name):
            raise ValueError('A videómappa egyetlen könyvtárnév legyen.')
        if opt.share and opt.output.resolve().is_relative_to(opt.share.resolve()):
            raise ValueError('A kimenet a megosztáson kívül legyen.')
        if opt.output.exists():
            raise ValueError('A cél már létezik. Válassz új könyvtárat a --output kapcsolóval.')
        url = f'http://{ip}:8095'
        files = ['server/start.sh','server/readymedia.sh','server/index.html','server/pch-jukebox','tizen/app.js',
                 'tizen/index.html','tizen/screen.css','tizen/config.xml','tizen/icon.png']
        names = ('index.js','worker.js','libav.wasm','libav-jspi.wasm')
        extra = {}
        if not (HERE/'decoder.json').is_file():
            files.extend('server/avi-0822-'+name for name in names)
        elif opt.with_decoder:
            from decoder import download
            extra = download(names)
        else:
            print('Telepítés külön AVI/DTS dekóder nélkül. A letöltéshez használd a --with-decoder kapcsolót.')
        if not all((HERE/f).is_file() for f in files):
            raise ValueError('A kicsomagolt Filmora-A210 csomagból futtasd.')
        opt.output.mkdir(parents=True,exist_ok=False)
        for group in ('server','tizen'):
            (opt.output/group).mkdir()
        for f in files:
            src, dst = HERE/f, opt.output/f
            if f in ('tizen/app.js','tizen/config.xml'):
                raw = src.read_bytes()
                if raw.count(b'{{JUKEBOX_URL}}')!=1:
                    raise ValueError('Hiányos Tizen-sablon.')
                dst.write_bytes(raw.replace(b'{{JUKEBOX_URL}}',url.encode()))
            else:
                shutil.copyfile(src,dst)
        for f, data in extra.items():
            (opt.output/f).write_bytes(data)
        profile = '\n'.join([str(ip),opt.root,name,uuid.uuid4().hex,''])
        (opt.output/'server/filmora.conf').write_bytes(profile.encode())
        print('Kész:',opt.output,'\nWebcím telepítés után:',url,'\nVideómappa:',name)
    except (ValueError,sqlite3.Error,OSError) as exc:
        parser.error(str(exc))

if __name__=='__main__':
    main()
