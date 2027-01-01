"""Movie removal integration test. Only disposable local fixtures are used."""
from pathlib import Path
import http.client
import json
import sqlite3
import subprocess
import tempfile
import time

src = Path(__file__).resolve().parents[2] / 'services/popcorn'

def call(path, token=None, status=200, origin='http://127.0.0.1:8095'):
    c = http.client.HTTPConnection('127.0.0.1',8095,timeout=5,source_address=('127.0.0.2',0))
    headers = {'Origin':origin}
    if token:
        headers['X-Filmora-Remove']=token
    c.request('POST' if token else 'GET',path,headers=headers)
    r = c.getresponse()
    content = r.read()
    c.close()
    assert r.status==status,(path,r.status,content[:120])
    if status==200:
        return json.loads(content)

def browser(address, op, cookie='', status=200, origin='http://127.0.0.1:8095', movie=False):
    c = http.client.HTTPConnection('127.0.0.1',8095,timeout=5,source_address=('127.0.0.'+str(address),0))
    headers = {'Origin':origin,'Cookie':cookie,'X-Filmora-Remove' if movie else 'X-Filmora-Pair':op}
    c.request('POST','/api/remove/'+('1' if movie else 'browser'),headers=headers)
    r = c.getresponse()
    content = r.read()
    c.close()
    assert r.status==status,(r.status,status)
    if status==200:
        if op.startswith('request-'):
            header=r.getheader('Set-Cookie')
            assert 'Path=/api/remove/' in header and 'HttpOnly' in header and 'SameSite=Strict' in header
            return header.split(';')[0]
        return json.loads(content)

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    (root/'delete.allow').write_text('127.0.0.2\nAA:BB:CC:00:00:04\nAA:BB:CC\n')
    # The third device moved, and its old entry is still in the table.
    (root/'arp').write_text('IP address HW type Flags HW address Mask Device\n'
        '127.0.0.9 0x1 0x2 aa:bb:cc:00:00:04 * eth0\n127.0.0.4 0x1 0x2 aa:bb:cc:00:00:04 * eth0\n'
        '127.0.0.5 0x1 0x2 aa:bb:cc:00:00:05 * eth0\n127.0.0.6 0x1 0x0 aa:bb:cc:00:00:04 * eth0\n')
    (root/'delete.allow').chmod(0o600)
    (root/'paired').mkdir(mode=0o700)
    queue = root/'readymedia'
    queue.mkdir()
    pending = queue/'pending'
    (root/'filmora-config.h').write_text('#define FILMORA_CATALOG '+json.dumps((src/'catalog.sql').read_text())+'\n')
    subprocess.run(['cc','-DFILMORA_TEST','-I',tmp,str(src/'jukebox.c'),'-lsqlite3','-o',str(root/'server')],check=True)
    (root/'nmj_database/media/video/thumbnail').mkdir(parents=True)
    db = root/'nmj_database/media.db'
    art = 'nmj_database/media/video/thumbnail/cover.jpg'
    (root/art).write_bytes(b'picture')
    conn = sqlite3.connect(db)
    conn.executescript("""
    CREATE TABLE DB_VERSION(VERSION);
    INSERT INTO DB_VERSION VALUES('2.0.0');
    CREATE TABLE SHOWS(ID, TITLE, YEAR, RATING, TITLE_TYPE, POSTERS_ID);
    CREATE TABLE SHOWS_VIDEOS(SHOWS_ID, VIDEOS_ID);
    CREATE TABLE VIDEOS(ID, PATH, CREATE_TIME);
    CREATE TABLE EPISODES(SERIES_ID, EPISODE_ID, SEASON_ID, SEASON, EPISODE);
    CREATE TABLE SHOWS_GENRES(SHOWS_ID,GENRES_ID);
    CREATE TABLE VIDEO_GENRES(ID,NAME);
    CREATE TABLE VIDEO_POSTERS(ID,POSTER,THUMBNAIL,WALLPAPER);
    CREATE TABLE VIDEO_PROPERTIES(ID,VIDEO_CODEC,RUNTIME,RESOLUTION);
    CREATE TABLE VIDEO_BOOKMARKS(VIDEOS_ID,THUMBNAIL);
    CREATE TABLE VIDEO_SUBTITLES(VIDEOS_ID,FILE_NAME,LANGUAGE);
    CREATE TABLE MOVIE_LAST_OPEN(VIDEOS_ID);
    CREATE TABLE TV_LAST_OPEN(VIDEOS_ID);
    CREATE TABLE SYNOPSISES(ID,SUMMARY);
    CREATE TABLE FAVOURITES(MEDIA_ID);
    CREATE TABLE SHOWS_PERSONS(SHOWS_ID);
    CREATE TABLE SHOW_GROUPS_SHOWS(SHOWS_ID);
    CREATE TABLE SHOWS_KEYWORDS(SHOWS_ID);
    CREATE TABLE PHOTOS(PATH);
    CREATE TABLE SONGS(PATH);
    INSERT INTO SHOWS VALUES(1,'Film',2000,5,'1',NULL),(2,'Left',2002,5,'1',NULL),(3,'Right',2000,5,'1',NULL),(4,'Series',2004,5,'2',NULL);
    INSERT INTO SHOWS_VIDEOS VALUES(1,11),(2,12),(3,13);
    INSERT INTO VIDEOS(ID,PATH) VALUES(11,'Video/Movies/Film/Film.mkv'),(12,'Video/Movies/Pair/Left.mp4'),(13,'Video/Movies/Pair/Right.mp4');
    INSERT INTO SYNOPSISES VALUES(1,'film');
    INSERT INTO VIDEO_PROPERTIES(ID,VIDEO_CODEC) VALUES(11,'AVC');
    INSERT INTO VIDEO_SUBTITLES VALUES(11,'Film.srt','hu');
    INSERT INTO SHOWS_GENRES VALUES(1,20);
    INSERT INTO VIDEO_GENRES VALUES(20,'Adventure');
    """)
    conn.execute("INSERT INTO VIDEO_POSTERS VALUES(1,NULL,?,NULL)",(art,))
    conn.commit()
    folder = root/'Video/Movies/Film'
    pair = folder.parent/'Pair'
    (folder/'Extras').mkdir(parents=True)
    pair.mkdir()
    for path in [folder/'Film.mkv',folder/'Extras/Film.srt',pair/'Left.mp4',pair/'Right.mp4',pair/'Left.hu.srt',pair/'Left.II.mkv',pair/'Left.II.srt']:
        path.write_bytes(b'fixture')
    target='/api/remove/1'
    for attempt in range(2):
      with subprocess.Popen([str(root/'server'),'127.0.0.1',tmp,'Video','test'],cwd=tmp,stderr=subprocess.PIPE, text=True) as server:
        try:
            assert server.stderr.readline().startswith('READY')
            if attempt==0:
                browser(3,'request-iPhone',status=403,origin='http://foreign.test')
                cookie=browser(3,'request-iPhone')
                code=browser(3,'status',cookie)['code']
                assert browser(2,'status')['pending']==[{'code':code,'kind':'iPhone'}]
                browser(3,'approve-'+code,cookie,403)
                browser(3,'preview',cookie,403,movie=True)
                assert browser(2,'approve-'+code)['state']=='updated'
                assert browser(4,'status',cookie)['state']=='paired'
                browser(4,'preview','',403,movie=True)
                browser(4,'preview',cookie,403,'null',movie=True)
                assert browser(4,'preview',cookie,movie=True)['state']=='preview'
                assert cookie.partition('=')[2] not in json.dumps(browser(2,'status'))
                print('PASS pairing, no self-approval, different IP, isolation, origin')
            else:
                assert browser(4,'status',cookie)['state']=='paired'
                token=browser(4,'preview',cookie,movie=True)['token']
                assert browser(2,'revoke-'+code)['state']=='updated'
                browser(4,token,cookie,403,movie=True)
                assert browser(4,'status',cookie)['state']=='unpaired'
                assert not (root/'paired/devices').read_bytes()
                print('PASS restart and revocation during preview')
            if attempt==0:
                power = root/'power.test'
                browser(5,'reboot',status=403)
                browser(5,'reboot',cookie,403,'http://foreign.test')
                browser(2,'reboot',status=403,origin='http://foreign.test')
                browser(2,'halt',status=403)
                assert not power.exists()
                assert browser(5,'reboot',cookie)['state']=='accepted'
                # The desktop and TV clients have no local Origin.
                assert browser(2,'poweroff',origin='null')['state']=='accepted'
                for _ in range(50):
                    if power.exists() and len(power.read_bytes())==2: break
                    time.sleep(.05)
                assert power.read_bytes()==b'rp'
                print('PASS power commands need an owner or a paired browser')
                assert browser(2,'scan',origin='null')['state']=='unavailable'
                box = root/'.filmora-sync'
                box.mkdir()
                wanted = browser(2,'scan',origin='null')
                assert wanted['state']=='accepted' and (box/'request').read_text()=='scan '+wanted['id']+'\n',wanted
                print('PASS search for new videos is handed to the computer')
                continue
            browser(4,'reboot',cookie,403)
            call(target,status=403)
            call(target,'preview',403,'http://other.test')
            call('/api/remove/../1','preview',403)
            assert call('/api/remove/4','preview')['state']=='blocked'
            assert call(target,'0'*32)['state']=='expired'
            assert call('/api/title/1')['canDelete']
            for address,listed in [(4,True),(5,False),(6,False),(7,False)]:
                c = http.client.HTTPConnection('127.0.0.1',8095,timeout=5,source_address=('127.0.0.'+str(address),0))
                c.request('GET','/api/title/1')
                assert json.loads(c.getresponse().read()).get('canDelete',False)==listed,address
                c.close()
            link=folder/'link'
            link.symlink_to(pair)
            assert call(target,'preview')['state']=='blocked'
            link.unlink()
            p=call(target,'preview')
            assert p['state']=='preview' and len(p['paths'])==5,p
            (folder/'new.jpg').write_bytes(b'new')
            assert call(target,p['token'])['state']=='changed'
            assert call(target,p['token'])['state']=='expired'
            assert (folder/'Film.mkv').exists()
            assert not pending.exists()
            # A missing relation forces rollback after staging.
            conn.execute('ALTER TABLE SHOWS_KEYWORDS RENAME TO OLD')
            conn.commit()
            assert call(target,call(target,'preview')['token'])['state']=='blocked'
            assert (folder/'Film.mkv').read_bytes()==b'fixture' and (root/art).exists()
            assert conn.execute("SELECT COUNT(*) FROM VIDEO_PROPERTIES").fetchone()==(1,)
            assert not pending.exists()
            conn.execute('ALTER TABLE OLD RENAME TO SHOWS_KEYWORDS')
            conn.commit()
            assert call(target,call(target,'preview')['token'])['state']=='deleted'
            assert pending.is_dir() and not list(pending.iterdir())
            assert not folder.exists() and not (root/art).exists()
            for table in ('VIDEO_PROPERTIES','VIDEO_SUBTITLES','SHOWS_GENRES','SYNOPSISES','VIDEO_POSTERS'):
                assert not conn.execute('SELECT * FROM '+table).fetchall()
            assert conn.execute("SELECT count(*) FROM VIDEO_GENRES").fetchone()==(1,)
            assert conn.execute("SELECT ID FROM SHOWS ORDER BY ID").fetchall()==[(2,),(3,),(4,)]
            target='/api/remove/2'
            p=call(target,'preview')
            assert p['shared'] and len(p['paths'])==2,p
            assert call(target,p['token'])['state']=='deleted'
            assert list(queue.iterdir()) == [pending]
            print('PASS ReadyMedia post-commit only, coalesced requests')
            assert [x.name for x in pair.iterdir()]==['Right.mp4']
            assert conn.execute("PRAGMA integrity_check").fetchone()==('ok',)
            assert not list(root.glob('.filmora-pending-*'))
            print('PASS preview, origin, series, symlink, stale, replay, rollback, NMJ, sidecars and shared folder')
        finally:
            server.terminate()
    conn.close()
