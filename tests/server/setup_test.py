"""Build a second installation without touching any device or real media."""
from pathlib import Path
import tempfile
import sqlite3
import subprocess
import sys
import zipfile
import xml.etree.ElementTree as ET

project = Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    with zipfile.ZipFile(project / 'dist/Filmora-A210.zip') as archive:
        assert not any(n.endswith(('.db','.wgt','.sql','.json','.jpg','.p12')) for n in archive.namelist())
        assert archive.read('server/pch-jukebox').startswith(b'\x7fELF')
        for name in ('index.js','worker.js','libav.wasm','libav-jspi.wasm'):
            runtime = archive.read('server/avi-0822-'+name)
            if name.endswith('.js'):
                assert b'filmoraMessageId()' in runtime and b'globalThis.crypto.randomUUID()' not in runtime
            else:
                assert runtime == (project/'node_modules/libav-wasm/build'/name).read_bytes()
        assert b'910003' not in archive.read('server/index.html')
        assert b'910003' not in archive.read('tizen/app.js')
        archive.extractall(folder)
    share = folder / 'share'
    (share / 'nmj_database').mkdir(parents=True)
    (share / 'Filmjeim').mkdir()
    db = share / 'nmj_database/media.db'
    con = sqlite3.connect(db)
    con.executescript("""
        CREATE TABLE VIDEOS(ID, PATH);
        INSERT INTO VIDEOS VALUES (930007,'Filmjeim/Űr.mkv');
        CREATE TABLE SHOWS(ID, TITLE, TITLE_TYPE);
        CREATE TABLE SHOWS_VIDEOS(SHOWS_ID, VIDEOS_ID);
        CREATE TABLE EPISODES(SERIES_ID, EPISODE_ID, SEASON, EPISODE);
    """)
    con.close()
    before = db.read_bytes()
    def setup(host, *extra):
        return subprocess.run([sys.executable,'setup.py','--host',host,'--share',str(share),*extra],
                              cwd=folder,capture_output=True,timeout=10)
    for bad in ['127.0.0.1','0.0.0.0','8.8.8.8','192.168.10.255','::1']:
        assert setup(bad).returncode
    ip = '10.15.6.27'
    assert setup(ip,'--video','../wrong').returncode
    assert setup(ip,'--root','/tmp').returncode
    result = setup(ip)
    assert result.returncode==0,result.stderr
    out = folder / 'Filmora'
    assert (out/'server/readymedia.sh').read_bytes() == (project/'services/popcorn/readymedia.sh').read_bytes()
    assert not (out/'server/readymedia').exists()
    config = out/'server/filmora.conf'
    lines = config.read_text().splitlines()
    assert lines[:3] == [ip,'auto','Filmjeim'] and len(lines[3])>=16
    xml = ET.parse(out/'tizen/config.xml')
    origin = 'http://'+ip+':8095'
    assert xml.find('{*}access').get('origin')==origin
    assert origin in (out/'tizen/app.js').read_text(encoding='utf-8')
    assert db.read_bytes()==before
    assert setup(ip).returncode and config.read_text().splitlines()==lines
    subprocess.run(['node', project/'tests/clients/portable.cjs', out], check=True)
    print('OK: clean ZIP, read-only NMJ, custom video folder, private LAN, TV origin, no overwrite')
