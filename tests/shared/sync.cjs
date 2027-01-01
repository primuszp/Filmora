// Two clients and one in-memory Popcorn: shared state, next episode, bookmarks and new videos.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const dist = path.join(__dirname, '../../dist'), shots = path.join(dist, 'screenshots');
fs.mkdirSync(shots, { recursive: true });
const edge = ['C:\\Program Files (x86)', 'C:\\Program Files']
  .map((x) => x + '\\Microsoft\\Edge\\Application\\msedge.exe').find(fs.existsSync);
const video = (id, season, episode) => ({ id, season, episode, available: true, format: 'mp4', codec: 'AVC', seconds: 40, title: 'Rész ' + id });
const titles = [
  { id: 1, type: '1', title: 'Alma', genre: 'Dráma', year: '2000', poster: true, playable: 1, videos: [video(11, 0, 0)] },
  { id: 2, type: '2', title: 'Sorozat', genre: 'Sci-Fi', year: '2021', playable: 3, videos: [video(21, 1, 1), video(22, 1, 2), video(23, 2, 1)] },
  { id: 3, type: '1', title: 'Zebra', genre: 'Kaland', year: '1999', playable: 1, videos: [video(31, 0, 0)] },
];
const tracks = [1, 2, 3].map((n) => ({ id: 500 + n, key: 'b'.repeat(15) + n, title: 'Fejezet ' + n, album: 'Mesék', artist: 'Író', creator: 'Író',
  genre: '', date: '2020', duration: '0:00:40', format: 'mp3', number: n, book: true }));
// Forty seconds of silence serves as every film and chapter.
const wav = Buffer.alloc(44 + 320000, 128);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + 320000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(320000, 40);
// The rules of services/popcorn/state.h.
const state = new Map();
let rev = 0, online = true, sync = null;
const value = (key) => state.get(key)?.value;
function exchange(since, body) {
  const now = Date.now();
  for (const line of (body || '').split('\n').filter(Boolean)) {
    const m = /^(\d+) ([\w.-]{1,80}) ([\w.-]{1,80})$/.exec(line);
    assert(m, 'invalid line ' + line);
    const at = Number(m[1]) < now ? now - m[1] : 1, old = state.get(m[2]);
    if (!old || at > old.at) state.set(m[2], { value: m[3], at, rev: ++rev });
  }
  return { now, rev, entries: Array.from(state).filter(([, e]) => e.rev > since).map(([k, e]) => [k, e.value, e.at]) };
}
async function client(browser, tv) {
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport(tv ? { width: 1920, height: 1080 } : { width: 1280, height: 800 });
  page.setDefaultTimeout(6000);
  page.errors = [];
  page.lost = new Set();
  page.on('pageerror', (e) => page.errors.push(e.message));
  if (tv) await page.evaluateOnNewDocument(() => {
    window.webapis = { avplay: { open() {}, setDisplayRect() {}, play() {}, pause() {}, stop() {}, close() {},
      setListener(e) { window.events = e; }, prepareAsync(done) { done(); }, getDuration: () => 40000,
      getTotalTrackInfo: () => [], getCurrentStreamInfo: () => [], seekTo(ms, done) { window.sought = ms; done(); } } };
  });
  await page.setRequestInterception(true);
  page.on('request', async (req) => {
    const url = new URL(req.url()), file = url.pathname.slice(1);
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'X-Filmora-State, X-Filmora-Pair' };
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers });
    // Every client loses its first catalogue and cover request and has to ask again.
    if (/^(api\/catalog|poster\/1)$/.test(file) && !page.lost.has(file)) {
      page.lost.add(file);
      return tv ? req.abort() : req.respond({ status: 503, headers, body: 'Server busy' });
    }
    if (file === 'poster/1') return req.respond({ headers, contentType: 'image/png', body: fs.readFileSync(path.join(__dirname, '../../assets/icon.png')) });
    let obj;
    if (file === 'api/catalog') obj = { library: 'alpha', canPower: true, titles: titles.map(({ videos, ...t }) => t) };
    if (file.startsWith('api/title/')) obj = titles.find((t) => t.id === Number(file.slice(10)));
    if (file.startsWith('api/subtitles/')) obj = { subtitles: [] };
    if (file === 'api/music') obj = { library: 'alpha', tracks };
    if (file === 'api/state') {
      if (!online) return req.abort();
      if (req.method() === 'POST') assert.equal(req.headers()['x-filmora-state'], '1');
      obj = exchange(Number(url.searchParams.get('since')), req.method() === 'POST' ? await req.fetchPostData() : '');
    }
    if (file === 'api/remove/browser') {
      const op = req.headers()['x-filmora-pair'];
      assert(['scan', 'add'].includes(op));
      sync = { id: op, state: 'done', done: ['Új film (2026)'], unsure: [], text: '' };
      obj = { state: 'accepted', id: op };
    }
    if (file === 'api/sync') obj = sync;
    if (obj) return req.respond({ headers, contentType: 'application/json', body: JSON.stringify(obj) });
    if (/^(audio|video)\//.test(file)) {
      const from = Number(/bytes=(\d+)/.exec(req.headers().range || '')?.[1] || 0);
      return req.respond({ status: 206, contentType: 'audio/wav', body: wav.subarray(from),
        headers: { ...headers, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${from}-${wav.length - 1}/${wav.length}` } });
    }
    const type = { 'index.html': 'text/html; charset=utf-8', 'app.js': 'text/javascript; charset=utf-8', 'screen.css': 'text/css' }[file];
    if (!type || (!tv && file !== 'index.html')) return req.abort();
    return req.respond({ contentType: type, body: fs.readFileSync(path.join(dist, tv ? 'Filmtar' : 'web', file)) });
  });
  page.start = async () => {
    await page.goto('http://fixture.test/index.html', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.card');
  };
  return page;
}
const until = async (test, what) => {
  for (let i = 0; i < 60; i++) {
    if (test()) return;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  assert.fail(what);
};
const text = (page, selector) => page.$eval(selector, (n) => n.textContent);
const shown = (page, selector, words) => page.waitForFunction((s, w) =>
  Array.from(document.querySelectorAll(s)).some((n) => n.textContent.includes(w)), {}, selector, words);
const wake = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
(async () => {
  const browser = await puppeteer.launch({ headless: true, executablePath: edge, args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const tv = await client(browser, true), web = await client(browser, false);
    // A browser with history from before sharing. It may fill gaps only.
    state.set('fav.3', { value: 'no', at: 5, rev: ++rev });
    await web.evaluateOnNewDocument(() => {
      if (localStorage.getItem('filmora.v2.alpha.sync')) return;
      localStorage.setItem('filmora.v2.alpha.fav.1', 'yes');
      localStorage.setItem('filmora.v2.alpha.fav.2', 'no');
      localStorage.setItem('filmora.v2.alpha.fav.3', 'yes');
    });
    await web.start();
    await until(() => value('fav.1') === 'yes', 'old history is uploaded');
    assert.equal(value('fav.2'), undefined);
    assert.equal(value('fav.3'), 'no', 'old history never overwrites');
    await web.waitForFunction(() => localStorage.getItem('filmora.v2.alpha.fav.3') === 'no');
    await tv.start();
    await shown(tv, '.card .label', '♥ Alma');
    for (const page of [tv, web]) await page.waitForFunction(() => [...document.querySelectorAll('.cover img, .art img')].some((i) => i.complete && i.naturalWidth > 0));

    // A film stopped on the TV goes on in the browser.
    await tv.keyboard.press('ArrowRight');
    await tv.keyboard.press('ArrowRight');
    await tv.keyboard.press('Enter');
    await tv.waitForSelector('.episode');
    await tv.keyboard.press('Enter');
    await tv.waitForSelector('#hud:not([hidden])');
    await tv.evaluate(() => events.oncurrentplaytime(20000));
    await tv.keyboard.press('Escape');
    await until(() => value('ms.seen.3.0.0.31') === '20000', 'position is sent when the player closes');
    await tv.keyboard.press('Escape');
    assert.match(await text(tv, '.card'), /Zebra.*▶ Folytatás 0:00:20/, 'the started film leads');
    assert.match(await tv.evaluate(() => document.activeElement.textContent), /Zebra/, 'the selected title keeps the focus');
    await wake(web);
    await shown(web, '.card-meta.going', 'Folytatás 0:00:20');
    assert.deepEqual(await web.$$eval('.grid-title', (n) => n.map((x) => x.textContent)), ['Folytatás', 'Minden cím']);
    assert.equal(await web.$$eval('.card', (n) => n.length), 3, 'no duplicates');

    // Next episode on the TV: cancel first, then across the season border.
    await tv.$$eval('.card', (n) => n.find((c) => c.textContent.includes('Sorozat')).click());
    await tv.waitForSelector('.episode-row');
    const finish = async () => {
      await tv.waitForSelector('#hud:not([hidden])');
      await tv.evaluate(() => events.onstreamcompleted());
      await tv.waitForSelector('.countdown');
    };
    await tv.keyboard.press('ArrowDown');
    await tv.keyboard.press('Enter');
    await finish();
    assert.match(await text(tv, '.countdown'), /S01 E02.*10 másodperc/);
    await tv.screenshot({ path: path.join(shots, 'tv-next.png') });
    await tv.keyboard.press('Escape');
    assert.equal(await tv.$('.countdown'), null);
    assert.match(await tv.evaluate(() => document.activeElement.textContent), /2\. rész/);
    await tv.keyboard.press('Enter');
    await finish();
    assert.match(await text(tv, '.countdown'), /S02 E01/);
    await tv.keyboard.press('Enter');
    await tv.waitForSelector('#hud:not([hidden])');
    await tv.keyboard.press('Escape');
    assert.equal(await text(tv, '#seasons .current'), '2. évad');

    // The browser opens the series at the same place, then counts down inside the player.
    await until(() => value('seen.2.1.2.22') === 'yes', 'watched marks are sent');
    await wake(web);
    await shown(web, '.card-meta.going', 'Következő rész');
    await web.screenshot({ path: path.join(shots, 'web-continue.png') });
    await web.click('.card[data-id="2"]');
    await web.waitForSelector('#season-2[aria-selected=true]');
    await web.click('#season-1');
    await web.click('#episode-list .episode');
    await web.waitForFunction(() => document.getElementById('video').duration > 39);
    await web.evaluate(() => { const v = document.getElementById('video'); v.currentTime = v.duration - 0.3; });
    await web.waitForSelector('#player .countdown');
    await web.screenshot({ path: path.join(shots, 'web-next.png') });
    await web.click('.countdown button:last-child');
    await web.waitForFunction(() => document.getElementById('playing').textContent === 'Rész 22' && !document.getElementById('player').hidden);
    await web.click('#close-player');
    await web.keyboard.press('Escape');

    // Offline changes wait for the Popcorn.
    online = false;
    await web.click('.card[data-id="1"]');
    await web.waitForSelector('.mark');
    await web.click('#favorite');
    await new Promise((ok) => setTimeout(ok, 1700));
    online = true;
    await web.click('.mark');
    await until(() => value('fav.1') === 'no' && value('seen.1.0.0.11') === 'yes', 'offline changes arrive later');
    await web.keyboard.press('Escape');

    // Audiobook: bookmark, speed and sleep at the end of the chapter.
    await web.click('#music-open');
    await web.waitForSelector('.mu-tab');
    await web.click('.mu-tab:nth-child(3)');
    await web.click('.mu-card');
    await web.click('.mu-song[type=button]');
    const audio = (code) => web.evaluate('(() => { const a = document.querySelector("audio"); return ' + code + '; })()');
    await web.waitForFunction(() => document.querySelector('audio').duration > 39 && document.querySelector('audio').currentTime > 0);
    await web.click('.mu-extra button:first-child');
    assert.equal(await audio('a.playbackRate'), 1.25);
    await audio('a.currentTime = 15');
    await web.click('.mu-transport .mu-primary');
    await until(() => /1\.1[5-7]$/.test(value('book.' + tracks[0].key) || ''), 'the bookmark is sent on pause');
    await web.click('.mu-transport .mu-primary');
    for (let i = 0; i < 5; i++) await web.click('.mu-extra button:last-child');
    assert.match(await text(web, '.mu-extra button:last-child'), /fejezet vége/);
    await web.screenshot({ path: path.join(shots, 'web-book.png') });
    await web.setViewport({ width: 360, height: 740 });
    assert(await web.evaluate(() => [...document.querySelectorAll('.mu-extra button, .mu-transport button')].every((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    })), 'the audio bar fits a phone');
    await web.screenshot({ path: path.join(shots, 'phone-book.png') });
    await web.setViewport({ width: 1280, height: 800 });
    await audio('a.currentTime = 39.7');
    await until(() => value('book.' + tracks[0].key) === tracks[1].key + '.0', 'sleep keeps the next chapter');
    assert(await audio('a.paused || a.ended'));
    await web.keyboard.press('Escape');
    assert.match(await text(web, '.mu-card .mu-going'), /2 \/ 3 · 0:00/);
    await wake(tv);
    while (!(await tv.$('#shelf:not([hidden]) .card'))) await tv.keyboard.press('Escape');
    await tv.click('#music-open');
    await tv.waitForSelector('.mu-tab');
    await tv.click('.mu-tab:nth-child(3)');
    await tv.click('.mu-card');
    assert.match(await text(tv, '.mu-actions .mu-primary'), /Folytatás · 2 \/ 3/);
    await tv.click('.mu-actions .mu-primary');
    await tv.waitForFunction(() => document.querySelector('audio').src.endsWith('/502'));
    await tv.screenshot({ path: path.join(shots, 'tv-book.png') });
    while (await tv.$('#music-room')) await tv.keyboard.press('Escape');

    // New videos: the list first, the writing only after the second press.
    await tv.click('#language');
    await tv.click('#find-videos');
    await shown(tv, '.remove-files', 'Új film (2026)');
    assert.equal(sync.id, 'scan');
    await tv.screenshot({ path: path.join(shots, 'tv-sync.png') });
    assert.equal(await tv.evaluate(() => document.activeElement.textContent), 'Felvétel');
    await tv.keyboard.press('Enter');
    await shown(tv, '.remove-box', '1 videó felkerült');
    assert.equal(sync.id, 'add');
    await tv.keyboard.press('Enter');
    await tv.waitForSelector('#shelf .card');

    // A replaced Popcorn disk, already filled again by another device: both sides end up complete.
    state.clear();
    rev = 1;
    state.set('fav.2', { value: 'yes', at: Date.now(), rev });
    await wake(web);
    await until(() => value('fav.1') === 'no', 'the device gives its history back');
    await web.waitForFunction(() => localStorage.getItem('filmora.v2.alpha.fav.2') === 'yes');
    assert.deepEqual([...tv.errors, ...web.errors], []);
    console.log('Shared state, continue row, next episode, bookmarks and new videos OK');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
