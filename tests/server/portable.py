"""Linux integration check. Run as a normal user with cc and SQLite development headers."""
from pathlib import Path
import http.client
import http.server
import json
import os
import socket
import sqlite3
import subprocess
import tempfile
import threading

src = Path(__file__).resolve().parents[2] / 'services/popcorn'

def fixture(root):
    folder = root / 'My Films'
    folder.mkdir()
    (folder / 'Űr.mkv').write_bytes(b'0123456789')
    (folder / 'Űr.hu.forced.srt').write_text('1\n00:00:00,000 --> 00:00:01,000\nHello\n')
    (root / 'other.mp4').write_bytes(b'hidden')
    (folder / 'link.mp4').symlink_to(root / 'other.mp4')
    db = root / 'nmj_database/media.db'
    db.parent.mkdir()
    conn = sqlite3.connect(db)
    conn.executescript("""
        CREATE TABLE SONGS(ID,PATH);
        CREATE TABLE SONG_ALBUMS_SONGS(SONGS_ID,ALBUMS_ID);
        CREATE TABLE SONG_ALBUM_POSTERS(ID,POSTER);
        INSERT INTO SONGS VALUES(12,'Music/sample.mp3');
        INSERT INTO SONG_ALBUMS_SONGS VALUES(12,7);
        INSERT INTO SONG_ALBUM_POSTERS VALUES(7,'nmj_database/media/music/poster/full.jpg');
        CREATE TABLE SHOWS(ID, TITLE, YEAR, RATING, TITLE_TYPE);
        CREATE TABLE SHOWS_VIDEOS(SHOWS_ID, VIDEOS_ID);
        CREATE TABLE VIDEOS(ID, PATH, CREATE_TIME);
        CREATE TABLE EPISODES(SERIES_ID, EPISODE_ID, SEASON, EPISODE);
        CREATE TABLE SHOWS_GENRES(SHOWS_ID,GENRES_ID);
        CREATE TABLE VIDEO_GENRES(ID,NAME);
        CREATE TABLE VIDEO_POSTERS(ID,POSTER,THUMBNAIL,WALLPAPER);
        CREATE TABLE VIDEO_PROPERTIES(ID,VIDEO_CODEC,RUNTIME,RESOLUTION);
        INSERT INTO VIDEO_PROPERTIES VALUES(930007,'AVC',5400,'1920x804');
        INSERT INTO SHOWS VALUES (910003,'Űr',2020,7,'1'),(20,'Lost',2020,7,'1'),(21,'Test',2021,8,'2'),(22,'Part',2021,0,'3');
        INSERT INTO SHOWS_VIDEOS VALUES (910003,930007),(20,2),(20,3),(20,4),(22,930007);
        INSERT INTO VIDEOS VALUES (930007,'My Films/Űr.mkv','2026-12-31 12:00:00'),(2,'My Films/missing.mp4',NULL),(3,'My Films/link.mp4',NULL),(4,'My Films/../other.mp4',NULL);
        INSERT INTO EPISODES VALUES (21,22,4,8);
    """)
    conn.close()
    return db

def request(path, status=200, method='GET', body=None, **headers):
    c = http.client.HTTPConnection('127.0.0.1',8095,timeout=4)
    c.request(method,path,body,headers)
    r = c.getresponse()
    content = r.read()
    if path == '/':
        assert "media-src 'self' blob: data: http://*:32400 https://*.plex.direct:32400;" in r.getheader('Content-Security-Policy')
        assert "connect-src 'self' http://127.0.0.1:8008/playback https://plex.tv http://*:32400 https://*.plex.direct:32400;" in r.getheader('Content-Security-Policy')
    c.close()
    assert r.status==status,(path,r.status,content[:120])
    return content

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    db = fixture(root)
    original = db.read_bytes()
    config = '#define FILMORA_CATALOG '+json.dumps((src/'catalog.sql').read_text())+'\n'
    (root/'filmora-config.h').write_text(config)
    cmd = ['cc','-DFILMORA_TEST','-I',tmp,str(src/'jukebox.c'),'-lsqlite3','-o',str(root/'server')]
    subprocess.run(cmd,check=True)
    args = [str(root/'server'),'127.0.0.1',tmp,'My Films','sample']
    (root/'index.html').write_text('Filmora')
    (root/'avi-0822-index.js').write_bytes(b'decoder')
    (root/'avi-0822-libav.wasm').symlink_to(root/'other.mp4')
    with subprocess.Popen(args,cwd=tmp,stderr=subprocess.PIPE, text=True) as server:
        try:
            line = server.stderr.readline()
            assert line.startswith('READY'), (line,server.poll())
            request('/api/music',503)
            (root/'Music').mkdir()
            (root/'Music/sample.mp3').write_bytes(b'0123456789')
            (root/'Music/Folder.jpg').write_bytes(b'cover')
            (root/'Music/link.mp3').symlink_to(root/'other.mp4')
            (root/'ready').mkdir()
            with sqlite3.connect(root/'ready/files.db') as music:
                music.execute('CREATE TABLE DETAILS(ID,PATH,MIME,TITLE,ARTIST,ALBUM,CREATOR,GENRE,DATE,DURATION,TRACK,DISC,BITRATE,SAMPLERATE,ALBUM_ART)')
                music.execute('CREATE TABLE ALBUM_ART(ID,PATH)')
                for i,name in enumerate(['Music/sample.mp3','Music/link.mp3','Music/../outside.mp3','other.mp4'],1):
                    music.execute('INSERT INTO DETAILS(ID,PATH,MIME,TITLE) VALUES(?,?,?,?)',(i,tmp+'/'+name,'audio/mpeg','Árvíz'))
            song=json.loads(request('/api/music'))['tracks'][0]
            assert song['title']=='Árvíz' and len(song['key'])==16
            assert request('/audio/1',206,Range='bytes=2-5')==b'2345'
            assert request('/album-art/1')==b'cover'
            full=root/'nmj_database/media/music/poster/full.jpg'
            full.parent.mkdir(parents=True)
            full.write_bytes(b'NMJ')
            assert request('/album-art/1')==b'NMJ'
            tag = '"%x-%x"' % (int(full.stat().st_mtime), 3)
            assert request('/album-art/1',304,**{'If-None-Match':tag})==b''
            assert request('/album-art/1',200,**{'If-None-Match':'"1-3"'})==b'NMJ'
            # Silent connections, such as the spare ones of a browser, must not use up the workers.
            idle = [socket.create_connection(('127.0.0.1',8095)) for _ in range(12)]
            assert request('/health')
            for connection in idle: connection.close()
            override=root/'album-art'/(song['key']+'.jpg')
            override.parent.mkdir()
            override.write_bytes(b'embedded')
            assert request('/album-art/1')==b'embedded'
            override.unlink()
            override.symlink_to(root/'other.mp4')
            assert request('/album-art/1')==b'NMJ'
            full.unlink()
            full.symlink_to(root/'other.mp4')
            assert request('/album-art/1')==b'cover'
            for i in [2,3,4,99]: request('/audio/'+str(i),404)
            request('/audio/1',405,'POST')
            print('PASS music metadata, art, ranges, path boundaries and optional database')
            assert request('/') == b'Filmora'
            assert request('/avi-0822/index.js') == b'decoder'
            request('/avi-0822/libav.wasm',404)
            request('/avi-0822/../other.mp4',404)
            request('/avi-0822/settings.json',404)
            request('/api/tv',403)
            tv = {'X-Filmora-Player':'tv'}
            assert json.loads(request('/api/tv',**tv)) == []
            request('/api/tv/1/play/930007',403,'POST',**tv)
            request('/api/tv/1/play/930007',403,'POST',Origin='http://invalid.test',**tv)
            request('/api/tv/1/play/930007',404,'POST',Origin='http://127.0.0.1:8095',**tv)
            (root/'samsung.conf').write_text('127.0.0.2 TV Test\n10.0.1.1 Other\n')
            assert json.loads(request('/api/tv',**tv)) == [{'id':1,'name':'TV Test'}]
            request('/api/tv/1/play/930007',405,**tv)
            # Listed by hardware address: the lingering old entry is skipped.
            (root/'samsung.conf').write_text('AA:BB:CC:00:00:03 TV Test\n')
            (root/'arp').write_text('127.0.0.9 0x1 0x2 aa:bb:cc:00:00:03 * eth0\n127.0.0.3 0x1 0x2 aa:bb:cc:00:00:03 * eth0\n')
            class Renderer(http.server.BaseHTTPRequestHandler):
                def answer(self, body):
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(body)
                def do_GET(self):
                    self.answer(b'<root><manufacturer>Samsung</manufacturer>:device:MediaRenderer:'
                                b'<controlURL>/upnp/control/AVTransport1</controlURL></root>')
                def do_POST(self):
                    self.rfile.read(int(self.headers['Content-Length']))
                    self.answer(b'<s:Envelope><u:GetTransportInfoResponse><CurrentTransportState>STOPPED'
                                b'</CurrentTransportState></u:GetTransportInfoResponse></s:Envelope>')
                def log_message(self, *args): pass
            with http.server.HTTPServer(('127.0.0.3',19197),Renderer) as renderer:
                threading.Thread(target=renderer.serve_forever,daemon=True).start()
                assert json.loads(request('/api/tv/1/status/930007',**tv)) == {'state':'stopped'}
                renderer.shutdown()
            (root/'arp').unlink()
            assert json.loads(request('/api/tv/1/status/930007',**tv)) == {'state':'offline'}
            request('/api/tv/1/play/2',404,'POST',Origin='http://127.0.0.1:8095',**tv)
            index = json.loads(request('/api/catalog'))
            assert index['library']=='sample' and sorted(t['id'] for t in index['titles'])==[21,910003],index
            assert {t['added'] for t in index['titles']}=={'2026-12-31 12:00:00'},index
            part = json.loads(request('/api/title/21'))['videos'][0]
            assert (part['season'],part['seconds'],part['resolution'])==(4,5400,'1920x804'),part
            state = json.loads(request('/api/status'))
            assert 0<state['free']<=state['total'] and state['uptime']>0 and 'healthy' not in state,state
            report = root/'disk-status'
            report.write_text('STATUS=WARNING SMART_RC=0 CRC=9 TEMPERATURE_C=41\n')
            state = json.loads(request('/api/status'))
            assert (state['healthy'],state['celsius'])==(False,41),state
            os.utime(report,(1,1))
            assert 'celsius' not in json.loads(request('/api/status'))
            request('/api/status',405,'POST')
            # Shared viewing state: optional folder, last change wins, other origins and bad lines are refused.
            request('/api/state',404)
            (root/'state').mkdir()
            shared = {'X-Filmora-State':'1'}
            assert json.loads(request('/api/state'))['entries'] == []
            first = json.loads(request('/api/state?since=0',200,'POST','5000 seen.1.0.0.2 yes\n0 fav.1 yes\n',**shared))
            assert [e[:2] for e in first['entries']] == [['seen.1.0.0.2','yes'],['fav.1','yes']] and first['rev']==2,first
            old = json.loads(request('/api/state?since=2',200,'POST','99999999999999 fav.1 no\n60000 seen.1.0.0.2 no\n',**shared))
            assert old['entries'] == [],old
            assert json.loads(request('/api/state?since=2',200,'POST','0 fav.1 no\n',**shared))['entries'][0][:2] == ['fav.1','no']
            request('/api/state',403,'POST','0 fav.1 yes\n')
            request('/api/state',403,'POST','0 fav.1 yes\n',Origin='http://invalid.test',**shared)
            for bad in ('0 fav.1\n','x fav.1 yes\n','0 fav.1 yes no\n',"0 fav'1 yes\n",'0 '+'k'*81+' yes\n','0 a b\n0 bad\n'):
                request('/api/state',400,'POST',bad,**shared)
            request('/api/state',400,'POST','0 a '+'b'*70000,**shared)
            request('/api/state?since=-1',400)
            after = json.loads(request('/api/state'))
            assert {k:v for k,v,_ in after['entries']} == {'seen.1.0.0.2':'yes','fav.1':'no'},after
            path = '/api/popcorn/930007'
            request(path, 403)
            hdmi = {'X-Filmora-Player': 'hdmi'}
            assert json.loads(request(path, **hdmi)) == {'path': str(root/'My Films/Űr.mkv')}
            assert not request(path, 200, 'HEAD', **hdmi)
            for vid in (2,3,4,99999):
                request('/api/popcorn/'+str(vid), 404, **hdmi)
            assert request('/video/930007',206,Range='bytes=1-3')==b'123'
            assert json.loads(request('/api/subtitles/930007'))['subtitles'][0]['forced']
            assert b'WEBVTT' in request('/subtitle/930007/0')
            for vid in (2,3,4):
                request('/video/'+str(vid),404)
            request('/api/catalog',405,'POST')
        finally:
            server.terminate()
    assert original==db.read_bytes()
    print('OK: alternate NMJ, movie, season, high ID, range, subtitles, file boundaries, read-only')

    # Exercise the unmodified discovery logic with an isolated drive and process.
    service = root / 'app'
    service.mkdir()
    drive = root / 'drives' / 'SATA_DISK'
    drive.parent.mkdir()
    drive.symlink_to(root, target_is_directory=True)
    (root/'server').rename(service/'pch-jukebox')
    (service/'enabled').touch()
    (service/'filmora.conf').write_text('127.0.0.1\nauto\nMy Films\nsample\n')
    start = (src/'start.sh').read_text().replace('/persistfs/pch-jukebox',str(service))
    start = start.replace('/opt/sybhttpd/localhost.drives',str(drive.parent))
    script = service/'start.sh'
    script.write_text(start)
    run = ['sh',str(script)]
    second = drive.parent/'USB'
    second.symlink_to(root, target_is_directory=True)
    ambiguous = subprocess.run(run+['start'],text=True,capture_output=True)
    assert ambiguous.returncode==1 and 'Multiple NMJ' in ambiguous.stdout
    second.unlink()
    try:
        subprocess.run(run+['start'],check=True)
        assert json.loads(request('/api/catalog'))['library']=='sample'
        assert db.read_bytes()==original
    finally:
        subprocess.run(run+['stop'],check=True)
    print('OK: drive discovery, multiple drives rejected, original DB preserved')
