// The second source on the web page and the TV app, with invented Plex answers. No network, account or library.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const root = path.join(__dirname, '../..');
const shots = path.join(root, 'dist/screenshots');
fs.mkdirSync(shots, { recursive: true });
const edge = ['C:\\Program Files (x86)', 'C:\\Program Files']
  .map((x) => x + '\\Microsoft\\Edge\\Application\\msedge.exe')
  .find(fs.existsSync);
// The page must work under the policy that the real server sends.
const source = fs.readFileSync(path.join(root, 'services/popcorn/jukebox.c'), 'utf8');
const ports = /#define PLEX "([^"]+)"/.exec(source)[1];
const policy = /"Content-Security-Policy: (.*?)\\r\\n/.exec(source)[1].replace(/" PLEX "/g, ports).replace('%s', 'fixture.test');
const box = 'http://192.168.5.5:32400', shift = 1e9;
const own = [
  { id: 1, type: '1', title: 'Dűne', year: '2021', genre: 'Drama', playable: 1 },
  { id: 2, type: '2', title: 'Sorozat', year: '2000', playable: 1, count: 1 },
  { id: 3, type: '1', title: 'Star Wars: The Last Jedi', year: '2017', playable: 1 },
];
const media = (id, more) => ({ container: 'mp4', videoCodec: 'h264', width: 1920, height: 800, duration: 7200000,
  Part: [{ id, key: '/library/parts/' + id + '/file.mp4', file: 'V:\\Film\\' + id + '.mp4', ...more }] });
const films = [
  { ratingKey: '5', type: 'movie', title: 'Dűne (2021)', year: 2021, thumb: '/t/5' },
  { ratingKey: '6', type: 'movie', title: 'Star Wars: Episode VIII - The Last Jedi', year: 2017 },
  { ratingKey: '7', type: 'movie', title: 'Csak a Plexen', year: 1999, rating: 8, thumb: '/t/7', art: '/a/7',
    Genre: [{ tag: 'Comedy' }], summary: 'Leírás', addedAt: 1700000000 },
  { ratingKey: '8', type: 'movie', title: 'Levált meghajtó', year: 2001 },
];
const show = { ratingKey: '9', type: 'show', title: 'Sorozat', year: 2000, leafCount: 2 };
const answers = {
  '/library/sections': { Directory: [{ key: '1', type: 'movie' }, { key: '2', type: 'show' }, { key: '3', type: 'photo' }] },
  '/library/sections/1/all': { Metadata: films },
  '/library/sections/2/all': { Metadata: [show] },
  '/library/metadata/7': { Metadata: [{ ...films[2], viewOffset: 9000, lastViewedAt: 1700000000, Role: [{ tag: 'Színész' }],
    Media: [media(70, { exists: true, accessible: true, Stream: [
      { id: 4, streamType: 3, codec: 'srt', key: '/library/streams/4', languageTag: 'hu', forced: true, displayTitle: 'Magyar' },
      { id: 5, streamType: 3, codec: 'pgs' }] })] }] },
  '/library/metadata/5': { Metadata: [{ ...films[0], viewCount: 1, lastViewedAt: 1700000000, Media: [media(50)] }] },
  '/library/metadata/8': { Metadata: [{ ...films[3], Media: [media(80, { exists: false })] }] },
  '/library/metadata/9': { Metadata: [show] },
  '/library/metadata/9/allLeaves': { Metadata: [1, 2].map((n) => ({ ratingKey: '9' + n, title: 'Rész ' + n, parentIndex: 1, index: n,
    ...(n === 1 ? { viewCount: 1, lastViewedAt: 1700000000 } : {}), Media: [media(90 + n), media(190 + n)] })) },
};
const part = (id, episode) => ({ id, season: episode ? 1 : 0, episode, title: 'Fájl', format: 'mp4', available: true });
const details = {
  1: { ...own[0], videos: [part(11, 0)] },
  2: { ...own[1], videos: [part(21, 1)] },
  3: { ...own[2], videos: [part(31, 0)] },
};
(async () => {
  const browser = await puppeteer.launch({ headless: true, executablePath: edge, args: ['--disable-gpu'] });
  async function run(tv) {
    const page = await (await browser.createBrowserContext()).newPage();
    await page.setViewport({ width: tv ? 1920 : 1280, height: tv ? 1080 : 800 });
    page.setDefaultTimeout(8000);
    const errors = [], calls = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => /Content Security/.test(m.text()) && errors.push(m.text()));
    let approved = false, awake = true, shelf = films, owned = own, gone = false;
    if (tv) await page.evaluateOnNewDocument(() => {
      window.opened = [];
      window.webapis = { avplay: {
        open(url) { opened.push(url); }, setDisplayRect() {}, play() {}, pause() {}, setListener(l) { window.events = l; },
        prepareAsync(ok) { ok(); }, getDuration: () => 7200000, getTotalTrackInfo: () => [], getCurrentStreamInfo: () => [],
        seekTo(ms, ok) { opened.push(ms); ok(); }, setSilentSubtitle() {}, setSelectTrack() {}, stop() {}, close() {},
      } };
    });
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const url = new URL(req.url()), file = url.pathname;
      const json = (body, status = 200) => req.respond({ status, contentType: 'application/json', body: JSON.stringify(body),
        headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
      if (url.protocol === 'data:') return req.continue();
      if (url.host === 'plex.tv') {
        if (req.method() !== 'OPTIONS') calls.push(req.method() + ' ' + file);
        if (file === '/api/v2/pins') return json({ id: 77, code: 'AB12', expiresIn: 900, authToken: null }, 201);
        if (file === '/api/v2/pins/77') return json({ id: 77, authToken: approved ? 'account-key' : null });
        if (file === '/api/v2/resources') return json([{ provides: 'client' }, { provides: 'server', owned: true, accessToken: 'server-key',
          connections: [{ address: '8.8.8.8', port: 32400, uri: 'https://8-8-8-8.x.plex.direct:32400' },
            { address: '192.168.5.5', port: 32400, uri: 'https://192-168-5-5.x.plex.direct:32400' }] }]);
        return json({});
      }
      if (url.origin === box) {
        if (!awake) return req.abort();
        if (req.method() === 'OPTIONS') return json({});
        const key = req.headers()['x-plex-token'] || url.searchParams.get('X-Plex-Token');
        assert.equal(key, 'server-key', file);
        if (file === '/library/streams/4') return req.respond({ body: '1\r\n00:00:01,000 --> 00:00:09,500\r\nSzia\r\n',
          headers: { 'Access-Control-Allow-Origin': '*' } });
        if (file.startsWith('/photo/')) return req.respond({ contentType: 'image/png', body: fs.readFileSync(path.join(root, 'assets/icon.png')) });
        if (file === '/library/sections/1/all') return json({ MediaContainer: { Metadata: shelf } });
        if (gone && file.endsWith('/8')) return json({}, 404);
        if (answers[file]) return json({ MediaContainer: answers[file] });
        return req.respond({ status: 404, body: '' });
      }
      if (url.hostname.endsWith('.plex.direct')) return awake ? assert.fail('plain address first') : req.abort();
      assert.equal(url.host, 'fixture.test:8095', req.url());
      if (file === '/api/catalog') return json({ library: 'plex-test', titles: owned });
      if (file.startsWith('/api/title/')) return json(details[file.split('/').pop()]);
      if (['/app.js', '/screen.css'].includes(file)) return req.respond({ contentType: file.endsWith('js') ? 'text/javascript' : 'text/css',
        body: fs.readFileSync(path.join(root, 'dist/Filmtar', file)).toString().replace(/http:\/\/[\d.]+:8095/g, 'http://fixture.test:8095') });
      if (file === '/') return req.respond({ contentType: 'text/html; charset=utf-8', headers: tv ? {} : { 'Content-Security-Policy': policy },
        body: fs.readFileSync(path.join(root, tv ? 'dist/Filmtar/index.html' : 'dist/web/index.html')) });
      return req.respond({ status: 404, body: '' });
    });
    const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
    const cards = () => page.$$eval(tv ? '.card .label' : '.card .card-title', (all) => all.map((n) => n.textContent));
    const text = (selector) => page.$eval(selector, (n) => n.textContent);
    const choose = async (name) => {
      if (!tv) return page.select('#source', name);
      await page.focus('#source');
      for (let i = 0; i < 3 && (await page.evaluate(() => document.querySelector('#source').textContent)) !== { all: 'Forrás', popcorn: 'Popcorn', plex: 'Plex' }[name]; i++)
        await page.$eval('#source', (b) => b.click());
    };
    const open = (title) => page.evaluate((t) => [...document.querySelectorAll('.card')].find((c) => c.textContent.includes(t)).click(), title);
    const back = () => (tv ? press('Escape') : page.click('#back'));
    await page.goto('http://fixture.test:8095/');
    await page.waitForSelector('.card');
    assert.equal((await cards()).length, 3);
    assert.equal(calls.length, 0, 'nothing is sent to plex.tv without asking for it');

    await page.$eval(tv ? '#language' : '#settings-toggle', (b) => b.click());
    await page.$eval('#plex-link', (b) => b.click());
    await page.waitForFunction(() => document.querySelector('.plex-code')?.textContent === 'AB12');
    await page.screenshot({ path: path.join(shots, (tv ? 'tv' : 'web') + '-plex-code.png') });
    approved = true;
    await page.waitForFunction(() => /Elérhető címek: 5/.test(document.querySelector('.remove-box')?.textContent));
    await press('Enter');
    if (!tv) await page.click('#prefs-back');
    await page.waitForFunction((t) => document.querySelectorAll('.card').length === 5 && (!t || document.querySelector('#source')), {}, tv);
    assert.deepEqual(await cards(), ['Csak a Plexen', 'Dűne', 'Levált meghajtó', 'Sorozat', 'Star Wars: The Last Jedi']);
    await page.screenshot({ path: path.join(shots, (tv ? 'tv' : 'web') + '-plex-all.png') });
    if (!tv) {
      await page.setViewport({ width: 390, height: 844 });
      await page.screenshot({ path: path.join(shots, 'phone-plex-all.png') });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone');
      await page.setViewport({ width: 1280, height: 800 });
    }
    await choose('plex');
    assert.equal((await cards()).length, 5);
    await choose('popcorn');
    assert.equal((await cards()).length, 3);
    await choose('plex');

    await open('Levált meghajtó');
    await page.waitForFunction((t) => document.querySelector(t)?.textContent.includes('meghajtójuk'), {}, tv ? '#notice' : '#detail-body');
    if (!tv) await back();

    await open('Csak a Plexen');
    await page.waitForSelector('.episode');
    assert.match(await text(tv ? '#details .meta' : '.detail-meta'), /Vígjáték.*Plex/);
    assert.match(await text('.episode'), /0:00:09/, 'the resume point of Plex');
    assert.equal(await page.$('.hdmi-play, .send-tv, .vlc-label'), null);
    await page.screenshot({ path: path.join(shots, (tv ? 'tv' : 'web') + '-plex-title.png') });
    const address = box + '/library/parts/70/file.mp4?X-Plex-Token=server-key';
    await page.$eval('.episode', (b) => b.click());
    if (tv) {
      await page.waitForFunction(() => opened.includes(9000));
      assert.equal(await page.evaluate(() => opened[0]), address);
      await page.waitForFunction(() => /1 Magyar/.test(document.querySelector('#actions').textContent));
      await page.evaluate(() => events.oncurrentplaytime(2000));
      assert.equal(await text('#caption'), 'Szia');
      await press('Escape');
    } else {
      assert.equal(await page.$eval('#video', (v) => v.getAttribute('src')), address);
      await page.waitForFunction(() => document.querySelector('#video track')?.track.cues?.length === 1);
      assert.equal(await page.$eval('#video track', (t) => t.track.cues[0].text), 'Szia');
      assert.equal(await page.$eval('#stream-url', (i) => i.value), '', 'the key is not shown as a link');
      assert(await page.$eval('#external-toggle', (b) => b.hidden));
      await page.$eval('#close-player', (b) => b.click());
    }
    await back();
    await page.waitForSelector('.card');
    await open('Sorozat');
    await page.waitForSelector('.episode-row.seen');
    assert.equal(await page.$$eval('.episode-row', (r) => r.length), 2, 'another version is not another episode');
    // A mark removed here is later than the one in Plex, so it stays removed.
    await page.$eval('.episode-row.seen .mark', (b) => b.click());
    await page.goto('http://fixture.test:8095/');
    await page.waitForFunction(() => document.querySelectorAll('.card').length === 5);
    await open('Sorozat');
    await page.waitForSelector('.episode-row');
    assert.equal(await page.$('.episode-row.seen'), null);

    // One title for both places. The heart, the mark and the resume point are the same on both sides.
    await back();
    await page.waitForSelector('.card');
    await choose('all');
    const side = async (name) => {
      if (tv) await page.$eval('#side', (b) => b.click());
      else await page.evaluate((n) => [...document.querySelectorAll('.sides button')].find((b) => b.textContent.startsWith(n)).click(), name);
      await page.waitForFunction((t, n) => t ? document.querySelector('#side')?.textContent.includes(': ' + n) :
        document.querySelector('.sides [aria-pressed=true]')?.textContent.startsWith(n), {}, tv, name);
    };
    await open('Dűne');
    await page.waitForSelector(tv ? '#side' : '.sides');
    assert.equal(await page.$('.episode-row.seen'), null);
    await page.$eval('#favorite', (b) => b.click());
    await side('Plex');
    await page.screenshot({ path: path.join(shots, (tv ? 'tv' : 'web') + '-plex-side.png') });
    assert(await page.$('.episode-row.seen'), 'the mark of Plex');
    assert.match(await page.$eval('#favorite', (b) => b.textContent), /[♥★]|Kedvenc/);
    assert.equal(await page.$eval('#favorite', (b) => b.getAttribute('aria-pressed')), 'true');
    await side('Popcorn');
    assert(await page.$('.episode-row.seen'), 'the same mark on the Popcorn');
    await back();
    await page.waitForSelector('.card');
    await open('Sorozat');
    await page.waitForSelector(tv ? '#side' : '.sides');
    assert.equal(await page.$$eval('.episode-row', (r) => r.length), 1);
    await side('Plex');
    assert.equal(await page.$$eval('.episode-row', (r) => r.length), 2);
    if (tv) {
      await press('Escape');
      if (await page.$eval('#shelf', (s) => s.hidden)) await press('Escape');
    } else await back();
    await page.waitForSelector('.card');

    // Changes of both libraries arrive by the button and when somebody comes back to the app.
    shelf = films.filter((f) => f.ratingKey !== '7').map((f) => f.ratingKey === '8' ? { ...f, title: 'Átnevezve' } : f);
    await page.$eval(tv ? '#language' : '#settings-toggle', (b) => b.click());
    await page.$eval('#refresh-list', (b) => b.click());
    await page.waitForFunction(() => /friss\. Címek száma: 4/.test((document.querySelector('#refresh-note') || document.querySelector('#refresh-list')).textContent));
    await page.screenshot({ path: path.join(shots, (tv ? 'tv' : 'web') + '-plex-settings.png') });
    if (tv) await press('Escape'); else await page.click('#prefs-back');
    await page.waitForFunction(() => document.querySelectorAll('.card').length === 4 && [...document.querySelectorAll('.card')].some((c) => c.offsetParent && /Átnevezve/.test(c.textContent)));
    owned = own.filter((t) => t.id !== 3);
    await page.evaluate(() => {
      const now = Date.now;
      Date.now = () => now() + 120000;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(() => [...document.querySelectorAll('.card')].some((c) => /Episode VIII/.test(c.textContent)));
    // Deleted from Plex a moment ago.
    gone = true;
    await open('Átnevezve');
    await page.waitForFunction((t) => document.querySelector(t).textContent.includes('már nincs a Plexben'), {}, tv ? '#notice' : '#detail-body');
    if (!tv) await back();

    awake = false;
    owned = own;
    await page.goto('http://fixture.test:8095/');
    await page.waitForFunction(() => document.querySelectorAll('.card').length === 3);
    await page.$eval(tv ? '#language' : '#settings-toggle', (b) => b.click());
    if (!tv) await page.waitForFunction(() => !document.querySelector('#plex-note').hidden);
    await page.$eval('#plex-link', (b) => b.click());
    await page.waitForFunction(() => !JSON.parse(localStorage.getItem('filmora.plex')).token);
    for (let i = 0; i < 30 && !calls.some((c) => c.startsWith('DELETE')); i++) await new Promise((ok) => setTimeout(ok, 50));
    assert(calls.includes('DELETE /api/v2/users/signout'));
    assert.deepEqual(errors, []);
    console.log('OK', tv ? 'TV' : 'web', 'Plex: code, sources, detail, playback, subtitles, history, both sides, refresh, missing drive, offline, sign-out');
  }
  try { await Promise.all([run(true), run(false)]); }
  finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
