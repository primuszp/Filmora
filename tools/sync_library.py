"""Add new videos to the NMJ database. Lists only, unless --write is given."""
import argparse
import hashlib
import html
import json
import os
from datetime import datetime
from pathlib import Path
import re
import sqlite3
import sys
import tempfile
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from common import LOCAL, settings

VIDEO = {'.mkv', '.mp4', '.m4v', '.avi', '.mov', '.mpg', '.mpeg', '.ts', '.m2ts', '.webm'}
IGNORE = {'.no_all.nmj', '.no_video.nmj', '.mjbignore'}
EXTRAS = {'extras', 'featurettes', 'sample', 'samples', 'trailers', 'video_ts', 'bdmv'}
SETTLE = 10
TAG = re.compile(r'\{tmdb-(\d+)\}', re.I)
YEAR = re.compile(r'^(.+?)[ ._]*[ ._\-(\[]((?:19|20)\d\d)(?![\dpx])(?!.*[ ._\-(\[](?:19|20)\d\d(?![\dpx]))', re.I)
NOISE = re.compile(r'[ ._\-(\[](?:\d{3,4}p|bdrip|b[dr]rip|blu-?ray|web-?dl|web-?rip|web|dvdrip|hdtv|x26[45]|h\.?26[45]|xvid|hun)\b.*', re.I)
EPISODE = re.compile(r'(?<![a-z0-9])(?:s(\d{1,2})[ ._-]*e(\d{1,3})|(\d{1,2})x(\d{2,3})|e(\d{2,3}))(?![a-z0-9]|[ ._-]?e\d|-\d{2}\b)', re.I)
SEVERAL = re.compile(r'(?<![a-z0-9])s\d{1,2}[ ._-]*e\d{1,3}(?:[ ._-]?e\d|-\d{2}\b)', re.I)
SEASON = re.compile(r'(?:season|évad)[ ._-]*(\d{1,2})|(\d{1,2})\.? *évad', re.I)
PART = re.compile(r'[ ._\-(\[]+(?:cd|part|dis[ck])[ ._]?(\d)[)\]]?$', re.I)
GENRES = {'Action & Adventure': 'Action and Adventure', 'Sci-Fi & Fantasy': 'Science Fiction',
          'Kids': 'Children', 'War & Politics': 'War'}


class Unsure(Exception):
    """The file is reported and never written."""


def norm(text):
    text = unicodedata.normalize('NFKD', html.unescape(text or '').casefold())
    return ''.join(c for c in text if c.isalnum())


def name_year(text):
    text = PART.sub('', TAG.sub('', text)).strip()
    m = YEAR.match(text)
    name, year = (m[1], int(m[2])) if m else (NOISE.sub('', text), None)
    name = re.sub(r'\[.*?\]', '', name)
    return re.sub(r'[ ._]+', ' ', name).strip(' -(['), year


def parse(path):
    """Video/<category>/<title folder>/... : the title folder wins for series."""
    parts = path.split('/')
    stem = parts[-1].rpartition('.')[0]
    folder = parts[2] if len(parts) > 3 else ''
    tag = TAG.search(path)
    out = {'path': path, 'tmdb': int(tag[1]) if tag else None}
    if SEVERAL.search(stem):
        raise Unsure('egy fájlban több epizód van')
    m = EPISODE.search(stem)
    if m:
        season = m[1] or m[3]
        if season is None:
            s = SEASON.search('/'.join(parts[2:-1]))
            season = (s[1] or s[2]) if s else 1
        name, year = name_year(folder or stem[:m.start()])
        out.update(season=int(season), episode=int(m[2] or m[4] or m[5]))
    else:
        part = PART.search(stem)
        name, year = name_year(stem)
        if not year and folder:
            name, year = name_year(folder)
        out.update(part=int(part[1]) if part else 0)
    if not name:
        raise Unsure('a névből nem derül ki a cím')
    return {**out, 'name': name, 'year': year}


class Tmdb:
    def __init__(self, key):
        self.key, self.cache = key, {}

    def get(self, path, **query):
        url = 'https://api.themoviedb.org/3' + path
        full = url + '?' + urllib.parse.urlencode(query)
        if full in self.cache:
            return self.cache[full]
        headers = {'Accept': 'application/json'}
        if len(self.key) > 40:
            headers['Authorization'] = 'Bearer ' + self.key
        else:
            query['api_key'] = self.key
        request = urllib.request.Request(url + '?' + urllib.parse.urlencode(query), headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=20) as r:
                data = json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 401:
                raise SystemExit('A TMDB elutasította a kulcsot. Ellenőrizd a .local/tmdb.key fájlt.') from None
            if e.code != 404:
                raise SystemExit(f'A TMDB most nem elérhető (HTTP {e.code}). Nem írtam semmit.') from None
            data = {}
        self.cache[full] = data
        return data

    def image(self, size, path):
        with urllib.request.urlopen(f'https://image.tmdb.org/t/p/{size}{path}', timeout=30) as r:
            data = r.read(8 << 20)
        if not data.startswith(b'\xff\xd8'):
            raise SystemExit('A TMDB hibás képet küldött. Nem írtam semmit.')
        return data


def find(api, kind, item):
    """Only one exact title within a year of the name counts as a match."""
    if item['tmdb'] is not None:
        return item['tmdb']
    hits = {}
    for language in ('en-US', 'hu-HU'):
        for r in api.get('/search/' + kind, query=item['name'], language=language).get('results', []):
            titles = [r.get(k) for k in ('title', 'original_title', 'name', 'original_name')]
            date = r.get('release_date') or r.get('first_air_date') or ''
            if norm(item['name']) in map(norm, titles):
                hits[r['id']] = int(date[:4] or 0)
    if item['year']:
        near = {i: abs(y - item['year']) for i, y in hits.items() if abs(y - item['year']) < 2}
        hits = [i for i, gap in near.items() if gap == min(near.values())]
    if len(hits) != 1:
        raise Unsure('nincs pontos TMDB-találat' if not hits else 'több egyforma TMDB-találat van')
    return next(iter(hits))


def details(api, kind, item):
    number = find(api, kind, item)
    if not number:  # {tmdb-0}: a private video that TMDB cannot know
        return {'tmdb': 0, 'title': item['name'], 'date': '', 'year': str(item['year'] or '')}
    path = f'/{kind}/{number}'
    en = api.get(path, language='en-US', append_to_response='credits,external_ids')
    if not en:
        raise Unsure('nincs ilyen TMDB-azonosító')
    hu = api.get(path, language='hu-HU')
    title = hu if en.get('original_language') == 'hu' else en
    crew = en.get('credits', {}).get('crew', [])
    date = en.get('release_date') or en.get('first_air_date') or ''
    return {'tmdb': number, 'title': title.get('title') or title.get('name'), 'date': date, 'year': date[:4],
            'summary': hu.get('overview') or en.get('overview'), 'rating': en.get('vote_average') or 0,
            'runtime': (en.get('runtime') or 0) * 60, 'imdb': en.get('external_ids', {}).get('imdb_id'),
            'genres': [g['name'] for g in en.get('genres', [])],
            'cast': [p['name'] for p in en.get('credits', {}).get('cast', [])[:15]],
            'directors': [p['name'] for p in crew if p.get('job') == 'Director'],
            'poster': hu.get('poster_path') or en.get('poster_path'), 'wallpaper': en.get('backdrop_path')}


def episode(api, number, item):
    s, e = item['season'], item['episode']
    if not number:
        return {'title': f'{e}. rész'}
    both = []
    for language in ('hu-HU', 'en-US'):
        rows = api.get(f'/tv/{number}/season/{s}', language=language).get('episodes', [])
        both.append(next((r for r in rows if r['episode_number'] == e), {}))
    hu, en = both
    if not en:
        raise Unsure(f'a TMDB nem ismeri ezt a részt: S{s:02}E{e:02}')
    date = en.get('air_date') or ''
    return {'title': en.get('name') or f'{e}. rész', 'date': date, 'year': date[:4],
            'summary': hu.get('overview') or en.get('overview'), 'rating': en.get('vote_average') or 0,
            'runtime': (en.get('runtime') or 0) * 60}


class Library:
    def __init__(self, db):
        self.db, self.images = db, []
        self.now = datetime.now().strftime('%Y-%m-%d %H:%M:%S')

    def one(self, sql, *args):
        row = self.db.execute(sql, args).fetchone()
        return row[0] if row else None

    def insert(self, table, **row):
        self.db.execute(f"INSERT OR IGNORE INTO {table}({','.join(row)}) VALUES({','.join('?' * len(row))})",
                        list(row.values()))

    def named(self, table, name):
        found = self.one(f'SELECT ID FROM {table} WHERE NAME=?', name)
        if found is None:
            found = self.db.execute(f'INSERT INTO {table}(NAME) VALUES(?)', (name,)).lastrowid
        return found

    def existing(self, kind, info):
        for i, title, year, imdb, content in self.db.execute(
                'SELECT ID,TITLE,YEAR,TTID,CONTENT_TTID FROM SHOWS WHERE TITLE_TYPE=?', (kind,)):
            if info['tmdb'] and content == f"tmdb{info['tmdb']}" or info.get('imdb') and imdb == info['imdb']:
                return i
            years = [int(y) for y in (year, info['year']) if str(y or '').isdecimal() and y != '9999']
            if norm(title) == norm(info['title']) and (len(years) < 2 or abs(years[0] - years[1]) < 2):
                return i
        return None

    def group(self, title):
        """The factory A-Z view skips articles and folds accents."""
        letter = norm(re.sub(r'^(?:the|an?)\s+(?=\w)', '', title, flags=re.I))[:1].upper() or '_'
        names = dict(self.db.execute('SELECT NAME,ID FROM SHOW_GROUPS'))
        for name, i in names.items():
            low, _, high = (name or '').partition('-')
            if len(low) == 1 and low <= letter <= (high or low):
                return i
        return names.get('_OTHERS')

    def show(self, kind, info):
        i = self.one('SELECT max(ID) FROM SHOWS') or 0
        i += 1
        self.insert('SHOWS', ID=i, TITLE=info['title'], SEARCH_TITLE=info['title'], TOTAL_ITEM=1,
                    YEAR=info.get('year', ''), RELEASE_DATE=info.get('date') or '9999-01-01',
                    RATING=info.get('rating', 0), RUNTIME=info.get('runtime', 0), CREATE_TIME=self.now,
                    TTID=info.get('imdb'), UPDATE_STATE='6', TITLE_TYPE=kind,
                    CONTENT_TTID=f"tmdb{info['tmdb']}" if info.get('tmdb') else None)
        self.insert('SYNOPSISES', ID=i, SUMMARY=info.get('summary'))
        art = {}
        safe = re.sub(r'[^\w .-]', '', info['title'])[:80]
        for column, folder, source, size in (('POSTER', 'poster', 'poster', 'w342'),
                                             ('THUMBNAIL', 'thumbnail', 'poster', 'w154'),
                                             ('WALLPAPER', 'poster', 'wallpaper', 'w1280')):
            if info.get(source):
                art[column] = f'nmj_database/media/video/{folder}/{column.lower()}_{i}_{safe}.jpg'
                self.images.append((art[column], size, info[source]))
        self.insert('VIDEO_POSTERS', ID=i, CREATE_TIME=self.now, **art)
        for name in info.get('genres', []):
            name = GENRES.get(name, name)
            genre = self.one('SELECT ID FROM VIDEO_GENRES WHERE NAME=?', name) or self.named('VIDEO_GENRES', 'Others')
            self.insert('SHOWS_GENRES', GENRES_ID=genre, SHOWS_ID=i)
        for role, people in (('CAST', info.get('cast', [])), ('DIRECTOR', info.get('directors', []))):
            for name in people:
                self.insert('SHOWS_PERSONS', PERSONS_ID=self.named('VIDEO_PERSONS', name), SHOWS_ID=i, PERSON_TYPE=role)
        if kind != '3':
            self.insert('SHOW_GROUPS_SHOWS', GROUPS_ID=self.group(info['title']), SHOWS_ID=i, TITLE_TYPE=kind)
        return i

    def video(self, show, path, size, runtime):
        i = (self.one('SELECT max(ID) FROM VIDEOS') or 0) + 1
        self.insert('VIDEOS', ID=i, PATH=path, FILE_TYPE='43', SCAN_DIRS_ID=self.one('SELECT min(ID) FROM SCAN_DIRS'),
                    CREATE_TIME=self.now, UPDATE_STATE='6', SIZE=size)
        self.insert('VIDEO_PROPERTIES', ID=i, RUNTIME=runtime)
        self.insert('SHOWS_VIDEOS', SHOWS_ID=show, VIDEOS_ID=i)

    def add(self, api, item, size):
        if 'season' not in item:
            info = details(api, 'movie', item)
            old = self.existing('1', info)
            if old is None:
                old = self.show('1', info)
            elif not (item['part'] and self.one(
                    "SELECT 1 FROM SHOWS_VIDEOS x JOIN VIDEOS v ON v.ID=x.VIDEOS_ID WHERE x.SHOWS_ID=? AND rtrim(v.PATH,replace(v.PATH,'/',''))=?",
                    old, item['path'].rpartition('/')[0] + '/')):
                raise Unsure(f"már van ilyen film: {info['title']}")
            self.video(old, item['path'], size, info.get('runtime', 0))
            return f"{info['title']} ({info['year'] or '?'})"
        s, e = item['season'], item['episode']
        info = details(api, 'tv', item)
        one = episode(api, info['tmdb'], item)
        series = self.existing('2', info)
        if series is None:
            series = self.show('2', info)
        elif self.one('SELECT 1 FROM EPISODES WHERE SERIES_ID=? AND SEASON=? AND EPISODE=?', series, s, e):
            raise Unsure(f"már van ilyen rész: {info['title']} S{s:02}E{e:02}")
        season = self.one('SELECT SEASON_ID FROM EPISODES WHERE SERIES_ID=? AND SEASON=?', series, s)
        if season is None:
            season = self.show('5', {**info, 'title': f"{info['title']} Season {s}"})
        own = self.show('3', one)
        self.insert('EPISODES', EPISODE_ID=own, SERIES_ID=series, SEASON_ID=season, SEASON=s, EPISODE=e)
        self.video(own, item['path'], size, one.get('runtime', 0))
        for column, i in (('SERIES_ID', series), ('SEASON_ID', season)):
            self.db.execute(f'UPDATE SHOWS SET TOTAL_ITEM=(SELECT count(*) FROM EPISODES WHERE {column}=?) WHERE ID=?', (i, i))
        return f"{info['title']} S{s:02}E{e:02} · {one['title']}"

    def broken(self):
        return self.one('PRAGMA integrity_check') != 'ok', [self.one(sql) for sql in (
            'SELECT count(*) FROM SHOWS_VIDEOS WHERE SHOWS_ID NOT IN(SELECT ID FROM SHOWS) OR VIDEOS_ID NOT IN(SELECT ID FROM VIDEOS)',
            'SELECT count(*) FROM EPISODES WHERE EPISODE_ID NOT IN(SELECT ID FROM SHOWS) OR SERIES_ID NOT IN(SELECT ID FROM SHOWS) OR SEASON_ID NOT IN(SELECT ID FROM SHOWS)',
            'SELECT count(*) FROM VIDEOS WHERE ID NOT IN(SELECT VIDEOS_ID FROM SHOWS_VIDEOS)',
            'SELECT count(*)-count(DISTINCT PATH) FROM VIDEOS')]


def scan(share, folder):
    """Every playable file. An unreadable folder stops the run instead of looking empty."""
    def stop(error):
        raise error
    found = {}
    for d, dirs, files in os.walk(share / folder, onerror=stop):
        if IGNORE & {f.lower() for f in files}:
            dirs[:] = []
            continue
        dirs[:] = [x for x in dirs if x.lower() not in EXTRAS and not x.startswith('.')]
        for f in files:
            if (os.path.splitext(f)[1].lower() in VIDEO and not f.startswith('.')
                    and not re.search(r'(?<![a-z])(?:sample|trailer)(?![a-z])', f, re.I)):
                file = Path(d, f)
                found[file.relative_to(share).as_posix()] = file
    return found


def settled(files):
    """Explorer sets the full size first, so also require that nobody is writing."""
    def state(f):
        try:
            with open(f, 'rb') as h:
                h.read(1)
                s = os.fstat(h.fileno())
            return s.st_size, s.st_mtime_ns
        except OSError:
            return None
    first = {p: state(f) for p, f in files.items()}
    if files:
        time.sleep(SETTLE)
    return {p: first[p][0] for p, f in files.items() if first[p] and first[p][0] and state(f) == first[p]}


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def publish(share, work, before, images, api):
    live = share / 'nmj_database/media.db'
    fresh = live.with_name('media.db.filmora-new')
    for name, size, source in images:
        target = share / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(api.image(size, source))
    try:
        out = open(fresh, 'xb')
    except FileExistsError:
        raise SystemExit(f'Másik frissítés fut, vagy félbemaradt. Ha biztosan nem fut, töröld: {fresh}') from None
    try:
        with out:
            out.write(work.read_bytes())
        if digest(fresh) != digest(work):
            raise SystemExit('A feltöltött adatbázis hibás. Az eredeti megmaradt.')
        backup = live.with_name(f'media.db.filmora-{datetime.now():%Y%m%d-%H%M%S}')
        with open(backup, 'xb') as b:
            b.write(live.read_bytes())
        # shortcut: a write in the instant between this check and the replace is lost, take an NMJ lock if that ever happens
        if live.with_name('media.db-journal').exists() or digest(live) != before or digest(backup) != before:
            raise SystemExit('Az adatbázis közben megváltozott. Nem írtam felül, próbáld újra.')
        os.replace(fresh, live)
    finally:
        fresh.unlink(missing_ok=True)
    return backup


def run(share, folder='Video', write=False, api=None):
    live = share / 'nmj_database/media.db'
    if live.with_name('media.db-journal').exists():
        raise SystemExit('Az NMJ éppen dolgozik. Próbáld újra később.')
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp, 'media.db')
        work.write_bytes(live.read_bytes())
        before = digest(work)
        db = sqlite3.connect(work, isolation_level=None)
        try:
            library = Library(db)
            health = library.broken()
            if health[0]:
                raise SystemExit('Az adatbázis sérült. Nem írtam semmit.')
            known = {p: (i, size) for i, p, size in db.execute('SELECT ID,PATH,SIZE FROM VIDEOS')}
            disk = scan(share, folder)
            missing = {p for p in known if p not in disk and not (share / p).exists()}
            new = {p: f for p, f in disk.items() if p not in known}
            sizes = settled(new)
            done, unsure = [], [(p, 'a másolása még tart, vagy nem olvasható') for p in new if p not in sizes]
            db.execute('BEGIN')
            same = lambda p, size: (p.rpartition('/')[2], size)
            for p in sorted(missing):
                key = same(p, known[p][1])
                targets = [q for q, size in sizes.items() if same(q, size) == key]
                if len(targets) == 1 and sum(same(m, known[m][1]) == key for m in missing) == 1:
                    db.execute('UPDATE VIDEOS SET PATH=? WHERE ID=?', (targets[0], known[p][0]))
                    done.append((targets[0], 'áthelyezve innen: ' + p))
                    missing.remove(p)
                    del sizes[targets[0]]
            # Numbered parts first, then the largest file, so an extra never takes the film's place.
            def order(p):
                part = PART.search(p.rpartition('.')[0])
                return p.rpartition('/')[0], int(part[1]) if part else 10, -sizes[p]
            for p in sorted(sizes, key=order):
                images = len(library.images)
                db.execute('SAVEPOINT item')
                try:
                    item = parse(p)
                    if api is None and item['tmdb'] != 0:
                        se = f" S{item['season']:02}E{item['episode']:02}" if 'season' in item else ''
                        raise Unsure(f"TMDB-kulcs nélkül csak a név: {item['name']}{se} ({item['year'] or '?'})")
                    done.append((p, library.add(api, item, sizes[p])))
                except Unsure as reason:
                    db.execute('ROLLBACK TO item')
                    del library.images[images:]
                    unsure.append((p, str(reason)))
                db.execute('RELEASE item')
            db.execute('COMMIT')
            if library.broken() != health:
                raise SystemExit('Az új adatbázis ellenőrzése hibát talált. Nem írtam semmit.')
        finally:
            db.close()
        backup = publish(share, work, before, library.images, api) if write and done else None
    return done, unsure, sorted(missing), backup


def watch(share, folder, api, beat=3, rounds=None):
    """Runs the requests of the apps: scan only lists, add writes. The server leaves them in .filmora-sync."""
    box = share / '.filmora-sync'
    request, result = box / 'request', box / 'result.json'
    def answer(number, state, **more):
        fresh = box / 'result.new'
        fresh.write_text(json.dumps({'id': number, 'state': state, 'done': [], 'unsure': [], 'text': '', **more}, ensure_ascii=False), encoding='utf-8')
        os.replace(fresh, result)
    while rounds is None or rounds > 0:
        rounds = rounds and rounds - 1
        try:
            box.mkdir(exist_ok=True)
            asked = request.stat().st_mtime
            action, number = request.read_text(encoding='ascii').split()
            request.unlink()
            answer(number, 'working')
            # Both times come from the Popcorn. A request left from before the computer slept is not wanted any more.
            if action not in ('scan', 'add') or not re.fullmatch('[0-9a-f]{32}', number) or result.stat().st_mtime - asked > 60:
                continue
            print(f'{datetime.now():%H:%M:%S} {action}', flush=True)
            if api and action == 'scan':
                api.cache.clear()  # Next week's episode is not in last week's answer.
            try:
                done, unsure, _, _ = run(share, folder, action == 'add', api)
                answer(number, 'done', done=[text for _, text in done], unsure=[f"{p.rpartition('/')[2]}: {text}" for p, text in unsure])
            except SystemExit as e:
                answer(number, 'error', text=str(e))
            except Exception as e:  # A cut or damaged answer must not stop the watcher.
                print(type(e).__name__, flush=True)
                answer(number, 'error', text='Hálózati hiba. Az adatbázis nem változott.')
            time.sleep(beat * 2)  # The app reads the result every two seconds. The next request would overwrite it.
        except FileNotFoundError:
            time.sleep(beat)
        except (OSError, ValueError) as e:
            # The Popcorn is off, the share refuses us or a request is damaged. Try again later.
            print(f'{datetime.now():%H:%M:%S} {e}', flush=True)
            time.sleep(beat * 5)


def main():
    parser = argparse.ArgumentParser(description='Új videók felvétele a Popcorn NMJ-adatbázisába')
    parser.add_argument('--share', type=Path, help=r'A megosztás gyökere, alapból \\<host>\share')
    parser.add_argument('--video', default='Video', help='A videómappa neve')
    parser.add_argument('--write', action='store_true', help='Beírás. Nélküle csak lista készül.')
    parser.add_argument('--watch', action='store_true', help='Folyamatosan fut, és az alkalmazásokból indított keresést végzi.')
    opt = parser.parse_args()
    share = opt.share or Path(rf"\\{settings()['host']}\share")
    file = LOCAL / 'tmdb.key'
    key = file.read_text(encoding='utf-8-sig').strip() if file.exists() else ''
    if not key:
        print('Nincs .local/tmdb.key, ezért új cím csak {tmdb-0} jelöléssel vehető fel.')
    if opt.watch:
        print('Várom az alkalmazások kéréseit. Leállítás: Ctrl+C')
        try:
            return watch(share, opt.video, Tmdb(key) if key else None)
        except KeyboardInterrupt:
            return
    try:
        done, unsure, missing, backup = run(share, opt.video, opt.write, Tmdb(key) if key else None)
    except (OSError, sqlite3.Error) as e:
        # A URL may hold the key, so name only the kind of a network error.
        sys.exit('Hálózati hiba. Az adatbázis nem változott.' if isinstance(e, urllib.error.URLError) else f'Hiba: {e}')
    for title, rows in (('Felvéve' if backup else 'Felvehető', done), ('Kézi döntés kell', unsure)):
        print(f'\n{title}: {len(rows)}')
        for path, text in rows:
            print(f'  {path}\n    {text}')
    print(f'\nHiányzó fájl, a bejegyzése megmaradt: {len(missing)}')
    for path in missing:
        print('  ' + path)
    if backup:
        print(f'\nBiztonsági mentés: {backup}')
    elif done:
        print('\nNem írtam semmit. A beíráshoz add hozzá a --write kapcsolót.')


if __name__ == '__main__':
    main()
