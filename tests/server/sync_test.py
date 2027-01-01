"""Library maintenance on a temporary NMJ. No network and no real device."""
from pathlib import Path
import http.client
import json
import os
import sqlite3
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools'))
import sync_library as sync

sync.SETTLE = 0
for path, want in {
    'Video/TV Shows/Westworld/fulcrum-westworld.s04e01.1080p.web.mkv': ('Westworld', None, 4, 1),
    'Video/Movies/Band of Brothers (2001)/Band.of.Brothers.E03.BDRip.x264.mkv': ('Band of Brothers', 2001, 1, 3),
    'Video/TV Shows/Fringe/Season 2/Fringe 2x07.avi': ('Fringe', None, 2, 7),
    'Video/TV Shows/Rejtő/3. évad/e05.mkv': ('Rejtő', None, 3, 5),
}.items():
    r = sync.parse(path)
    assert (r['name'], r['year'], r['season'], r['episode']) == want, r
for path, want in {
    'Video/Movies/Blade Runner 2049 (2017)/Blade Runner 2049 (2017).mkv': ('Blade Runner 2049', 2017, 0),
    'Video/Movies/Blade.Runner.2049.2017.1080p.BluRay.x264.mkv': ('Blade Runner 2049', 2017, 0),
    'Video/Movies/1917.2019.1080p.mkv': ('1917', 2019, 0),
    'Video/Movies/The Godfather Part 2 (1974)/godfather.mkv': ('The Godfather Part 2', 1974, 0),
    'Video/Movies/Long (1984)/Long (1984) - part2.mkv': ('Long', 1984, 2),
    'Video/Movies/E.T. the Extra-Terrestrial (1982).mkv': ('E T the Extra-Terrestrial', 1982, 0),
    'Video/Movies/Alma.1080p.WEB-DL.mkv': ('Alma', None, 0),
}.items():
    r = sync.parse(path)
    assert (r['name'], r['year'], r['part']) == want, r
try:
    sync.parse('Video/TV Shows/X/X S01E01E02.mkv')
    raise AssertionError('double episode accepted')
except sync.Unsure:
    pass

COLUMNS = {
    'VIDEOS': 'PATH,FILE_TYPE,SCAN_DIRS_ID,CREATE_TIME,UPDATE_STATE,SIZE', 'VIDEO_PROPERTIES': 'RUNTIME',
    'SHOWS': 'TITLE,SEARCH_TITLE,TOTAL_ITEM,YEAR,RELEASE_DATE,RATING,RUNTIME,CREATE_TIME,TTID,UPDATE_STATE,TITLE_TYPE,CONTENT_TTID',
    'SHOWS_VIDEOS': 'SHOWS_ID,VIDEOS_ID', 'EPISODES': 'EPISODE_ID,SERIES_ID,SEASON_ID,SEASON,EPISODE',
    'SYNOPSISES': 'SUMMARY', 'VIDEO_POSTERS': 'POSTER,THUMBNAIL,WALLPAPER,CREATE_TIME', 'VIDEO_GENRES': 'NAME',
    'SHOWS_GENRES': 'GENRES_ID,SHOWS_ID', 'VIDEO_PERSONS': 'NAME', 'SHOWS_PERSONS': 'PERSONS_ID,SHOWS_ID,PERSON_TYPE',
    'SHOW_GROUPS': 'NAME', 'SHOW_GROUPS_SHOWS': 'GROUPS_ID,SHOWS_ID,TITLE_TYPE', 'SCAN_DIRS': 'DIRECTORY'}


class Fake(sync.Tmdb):
    def __init__(self):
        super().__init__('')

    def get(self, path, **q):
        hu = q.get('language') == 'hu-HU'
        if path == '/search/movie':
            return {'results': {
                'New Film': [{'id': 7, 'title': 'Új film' if hu else 'New Film', 'release_date': '2020-02-01'},
                             {'id': 8, 'title': 'New Film', 'release_date': '1990-01-01'}],
                'Twins': [{'id': 1, 'title': 'Twins', 'release_date': '2001-01-01'}, {'id': 2, 'title': 'Twins', 'release_date': '2001-05-05'}],
            }.get(q['query'], [])}
        if path == '/search/tv':
            return {'results': [{'id': 9, 'name': q['query'], 'first_air_date': '2016-01-01'}]}
        if path == '/movie/7':
            return {'title': 'Új film' if hu else 'New Film', 'release_date': '2020-02-01', 'original_language': 'en',
                    'overview': 'Magyar leírás' if hu else 'English', 'runtime': 100, 'vote_average': 7.1, 'poster_path': '/p.jpg',
                    'genres': [{'name': 'Drama'}, {'name': 'Reality'}], 'external_ids': {'imdb_id': 'tt7'},
                    'credits': {'cast': [{'name': 'Ann'}], 'crew': [{'name': 'Ann', 'job': 'Director'}]}}
        if path == '/tv/9':
            return {'name': 'Westworld', 'first_air_date': '2016-10-02', 'overview': '' if hu else 'Park'}
        if path == '/tv/9/season/4':
            return {'episodes': [{'episode_number': 1, 'name': 'The Auguries', 'runtime': 50, 'overview': ''}]}
        return {}

    def image(self, size, path):
        return b'\xff\xd8' + size.encode()


with tempfile.TemporaryDirectory() as tmp:
    share = Path(tmp)
    (share / 'nmj_database').mkdir()
    live = share / 'nmj_database/media.db'
    db = sqlite3.connect(live)
    for table, columns in COLUMNS.items():
        db.execute(f'CREATE TABLE {table}(ID INTEGER PRIMARY KEY,{columns})')
    db.executescript("""
        INSERT INTO SCAN_DIRS VALUES(1,''); INSERT INTO VIDEO_GENRES(NAME) VALUES('Drama'),('Others');
        INSERT INTO SHOW_GROUPS(NAME) VALUES('0-9'),('N-O'),('W-X'),('_OTHERS');
        INSERT INTO SHOWS(ID,TITLE,YEAR,TITLE_TYPE) VALUES(10,'Moved','1984','1'),(11,'Lost','1999','1'),(20,'Westworld','2016','2'),(21,'Westworld Season 1','2016','5'),(22,'Pilot','2016','3');
        INSERT INTO VIDEOS(ID,PATH,SIZE) VALUES(5,'Video/Movies/Moved.mkv',5),(6,'Video/Movies/Lost.mkv',6),(7,'Video/TV Shows/Westworld/S01E01.mkv',1);
        INSERT INTO SHOWS_VIDEOS(SHOWS_ID,VIDEOS_ID) VALUES(10,5),(11,6),(22,7);
        INSERT INTO EPISODES(EPISODE_ID,SERIES_ID,SEASON_ID,SEASON,EPISODE) VALUES(22,20,21,1,1);""")
    db.close()
    for path, data in {
        'Movies/New Film (2020)/New Film (2020) - part1.mkv': b'abc', 'Movies/New Film (2020)/New Film (2020) - part2.mkv': b'ab',
        'Movies/New Film (2020)/New Film (2020) bonus.mkv': b'a', 'Movies/New Film (2020)/new-film-sample.mkv': b'a',
        'Documentary/Moved.mkv': b'12345', 'Movies/Twins (2001).mkv': b'x', 'Movies/Empty (2001).mkv': b'',
        'University/Saját előadás {tmdb-0}.mp4': b'x', 'Personal/.no_all.nmj': b'', 'Personal/secret/Home.mkv': b'x',
        'TV Shows/Westworld/S01E01.mkv': b'x', 'TV Shows/Westworld/ww.s04e01.mkv': b'x', 'TV Shows/Westworld/ww.s04e09.mkv': b'x',
    }.items():
        file = share / 'Video' / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(data)
    original = live.read_bytes()

    preview = sync.run(share, api=Fake())
    assert live.read_bytes() == original and preview[3] is None and len(list(live.parent.iterdir())) == 1
    # Without a key only moves and private videos can be added.
    assert len(sync.run(share)[0]) == 2

    done, unsure, missing, backup = sync.run(share, write=True, api=Fake())
    assert backup.read_bytes() == original and (done, unsure, missing) == preview[:3]
    assert len(done) == 5 and missing == ['Video/Movies/Lost.mkv'], (done, missing)
    assert {p.rpartition('/')[2] for p, _ in unsure} == {
        'New Film (2020) bonus.mkv', 'Twins (2001).mkv', 'Empty (2001).mkv', 'ww.s04e09.mkv'}, unsure
    db = sqlite3.connect(live)
    q = lambda sql: db.execute(sql).fetchall()
    assert q('SELECT PATH FROM VIDEOS WHERE ID=5') == [('Video/Documentary/Moved.mkv',)]
    film, = q("SELECT ID,YEAR,RUNTIME,TTID,CONTENT_TTID FROM SHOWS WHERE TITLE='New Film'")
    assert film[1:] == ('2020', 6000, 'tt7', 'tmdb7')
    assert len(q(f'SELECT 1 FROM SHOWS_VIDEOS WHERE SHOWS_ID={film[0]}')) == 2
    assert q(f'SELECT SUMMARY FROM SYNOPSISES WHERE ID={film[0]}') == [('Magyar leírás',)]
    assert q(f'SELECT NAME FROM SHOWS_GENRES x JOIN VIDEO_GENRES g ON g.ID=x.GENRES_ID WHERE SHOWS_ID={film[0]}') == [('Drama',), ('Others',)]
    assert q(f'SELECT NAME FROM SHOW_GROUPS_SHOWS x JOIN SHOW_GROUPS g ON g.ID=x.GROUPS_ID WHERE SHOWS_ID={film[0]}') == [('N-O',)]
    poster, = q(f'SELECT POSTER FROM VIDEO_POSTERS WHERE ID={film[0]}')
    assert (share / poster[0]).read_bytes() == b'\xff\xd8w342'
    assert q('SELECT SEASON,EPISODE FROM EPISODES WHERE SERIES_ID=20 ORDER BY 1') == [(1, 1), (4, 1)]
    assert q('SELECT TOTAL_ITEM FROM SHOWS WHERE ID=20') == [(2,)]
    assert q("SELECT TITLE_TYPE,CONTENT_TTID FROM SHOWS WHERE TITLE='Saját előadás'") == [('1', None)]
    db.close()

    # A second run has nothing to add and must not create another backup.
    after = live.read_bytes()
    assert sync.run(share, write=True, api=Fake())[0::3] == ([], None) and live.read_bytes() == after

    # Someone else changes the database while the new one is prepared.
    (share / 'Video/Movies/Late {tmdb-0}.mkv').write_bytes(b'x')
    time.sleep(1.1)  # backups are named by the second
    publish = sync.publish
    def race(*args):
        live.write_bytes(original)
        return publish(*args)
    sync.publish = race
    try:
        sync.run(share, write=True, api=Fake())
        raise AssertionError('concurrent change was overwritten')
    except SystemExit:
        pass
    assert live.read_bytes() == original and not live.with_name('media.db.filmora-new').exists()
    sync.publish = publish

    # Requests of the apps: a list, a stale one, a damaged one, then the writing.
    box = share / '.filmora-sync'
    def ask(text, age=0):
        box.mkdir(exist_ok=True)
        (box / 'request').write_text(text)
        os.utime(box / 'request', (time.time() - age,) * 2)
        (box / 'result.json').unlink(missing_ok=True)
        sync.watch(share, 'Video', Fake(), beat=0, rounds=1)
        file = box / 'result.json'
        return json.loads(file.read_text(encoding='utf-8')) if file.exists() else None
    seen = ask('scan ' + 'a' * 32)
    assert (seen['id'], seen['state'], len(seen['done'])) == ('a' * 32, 'done', 6) and live.read_bytes() == original, seen
    assert ask('add ' + 'b' * 32, 300)['state'] == 'working' and ask('format c:') ['state'] == 'working' and ask('x') is None
    assert live.read_bytes() == original
    class Cut(Fake):
        def get(self, path, **q):
            raise http.client.IncompleteRead(b'')
    (box / 'request').write_text('scan ' + 'd' * 32)
    sync.watch(share, 'Video', Cut(), beat=0, rounds=1)
    assert json.loads((box / 'result.json').read_text(encoding='utf-8'))['state'] == 'error' and live.read_bytes() == original
    time.sleep(1.1)
    assert len(ask('add ' + 'c' * 32)['done']) == 6 and live.read_bytes() != original and not (box / 'request').exists()
print('Library maintenance: parsing, matching, moves, backup, repeat run and concurrent change OK')
