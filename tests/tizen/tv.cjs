const fs = require('fs'),
  path = require('path'),
  assert = require('node:assert/strict'),
  puppeteer = require('puppeteer');
const shots = path.join(__dirname, '../../dist/screenshots');
fs.mkdirSync(shots, { recursive: true });
const root = path.join(__dirname, '../../dist/Filmtar'),
  base = 'http://' + require('../../.local/settings.json').host + ':8095';
(async () => {
  const edge = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].find(fs.existsSync);
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: edge,
    args: ['--disable-gpu', '--no-first-run'],
  });
  try {
    let catalog;
    const page = await browser.newPage(),
      errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.setViewport({ width: 1920, height: 1080 });
    page.setDefaultTimeout(12000);
    await page.setRequestInterception(true);
    page.on('request', async (req) => {
      let uri = new URL(req.url()),
        p = uri.pathname;
      try {
        if (
          uri.origin === base &&
          /^\/(api\/catalog|api\/title\/\d+|poster\/\d+|wallpaper\/\d+|api\/subtitles\/\d+|subtitle\/\d+\/\d+)$/.test(
            p,
          )
        ) {
          let r = await fetch(req.url(), { signal: AbortSignal.timeout(6000) });
          if (p === '/api/catalog') catalog = (await r.clone().json()).titles.filter(t => t.playable !== 0 && t.id > 0);
          await req.respond({
            status: r.status,
            body: Buffer.from(await r.arrayBuffer()),
            contentType: r.headers.get('content-type') || 'application/octet-stream',
          });
          return;
        }
        if (/^\/scene-\d.jpg$/.test(p)) {
          await req.respond({
            status: 200,
            body: fs.readFileSync(path.join(root, p.slice(1))),
            contentType: 'image/jpeg',
          });
          return;
        }
        if (p === '/icon.png') {
          await req.respond({
            status: 200,
            body: fs.readFileSync(path.join(root, 'icon.png')),
            contentType: 'image/png',
          });
          return;
        }
        if (['/index.html', '/screen.css', '/app.js'].includes(p)) {
          await req.respond({
            status: 200,
            body: fs.readFileSync(path.join(root, p.slice(1))),
            contentType: p.endsWith('html')
              ? 'text/html; charset=utf-8'
              : p.endsWith('js')
                ? 'application/javascript; charset=utf-8'
                : 'text/css',
          });
          return;
        }
        if (p.includes('webapis.js')) {
          await req.respond({
            status: 200,
            contentType: 'application/javascript',
            body: '/* Samsung API stub supplied by test */',
          });
          return;
        }
        await req.respond({ status: 404, body: '' });
      } catch (e) {
        console.log('fetch fail', p, e.message);
        await req.abort().catch(() => {});
      }
    });
    await page.evaluateOnNewDocument(() => {
      window.calls = [];
      window.tizen = {
        application: { getCurrentApplication: () => ({ exit: () => calls.push('exit') }) },
      };
      window.webapis = {
        avplay: {
          open: (s) => calls.push(s),
          setDisplayRect: (...a) => calls.push(a),
          setDisplayMethod: () => {},
          setListener: (l) => (window.listener = l),
          prepareAsync: (ok) => ok(),
          play: () => calls.push('play'),
          pause: () => calls.push('pause'),
          stop: () => calls.push('stop'),
          close: () => calls.push('close'),
          getDuration: () => 5000000,
          getTotalTrackInfo: () =>
            [
              ['AUDIO', 1, { language: 'eng' }],
              ['AUDIO', 3, { language: 'hun' }],
              ['TEXT', 5, { track_lang: 'hu', title: 'forced' }],
              ['TEXT', 6, { track_lang: 'eng' }],
            ].map(([type, index, data]) => ({ type, index, extra_info: JSON.stringify(data) })),
          getCurrentStreamInfo: () => [{ type: 'AUDIO', index: 1 }],
          setSelectTrack: (type, index) => calls.push(type + index),
          setSilentSubtitle: (b) => calls.push('silent' + b),
          seekTo: (ms, ok) => {
            calls.push('seek' + ms);
            ok();
          },
        },
      };
    });
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 200));
    });
    await page.goto(base + '/index.html', { waitUntil: 'domcontentloaded' });
    assert.equal(await page.title(), 'Filmora');
    assert.equal(await page.$eval('.brand', (n) => n.textContent.trim()), 'Filmora');
    const key = (k) => page.keyboard.press(k);
    const focused = () => page.evaluate(() => document.activeElement.innerText);
    await page.waitForSelector('.card');
    console.log('catalog', await page.$eval('#count', (n) => n.textContent));

    const snap = async (n) => {
      await page.screenshot({ path: path.join(shots, n + '.jpg'), quality: 83 });
    };
    const keys = async (...aa) => {
      for (let k of aa) await key(k);
    };
    const ready = async () => {
      await page.waitForSelector('#details:not([hidden]) .episode');
      console.log('detail', await page.$eval('#details h1', (n) => n.innerText));
      await page.waitForFunction(() => document.querySelector('#details img')?.naturalWidth > 0);
      await new Promise((r) => setTimeout(r, 400));
    };
    await page.waitForFunction(
      () =>
        document.querySelectorAll('.cover img').length === 12 &&
        Array.from(document.querySelectorAll('.cover img')).every((x) => x.naturalWidth > 0),
    );
    await snap('preview');
    await keys('ArrowUp', 'ArrowLeft', 'ArrowLeft', 'Enter');
    await page.waitForSelector('#pad.genres');
    const genres = await page.$$eval('[data-genre]', (items) => items.map((e) => e.dataset.genre));
    assert(genres.length > 1);
    console.log('NMJ genres', genres.length - 1);
    await snap('tv-genres-live');
    await keys('Escape', 'ArrowRight', 'Enter');
    await page.keyboard.type('westw');
    await snap('tv-search-live');
    await page.click('#apply-search');
    assert((await focused()).includes('Westworld'));
    await key('Escape');
    await page.waitForSelector('.card');
    console.log('TV menu, NMJ genres, Westworld search and reset OK');
    assert(
      await page.evaluate(
        () =>
          document.querySelector('#shelf').getBoundingClientRect().bottom <
          document.querySelector('footer').getBoundingClientRect().top,
      ),
    );
    await key('Escape');
    assert.equal(await focused(), 'Mégse');
    await snap('exit');
    await keys('ArrowRight', 'Enter');
    assert(await page.evaluate(() => calls.includes('exit')));
    await key('Escape');
    await key('Enter');
    await ready();
    await snap('detail');
    await key('Enter');
    await page.waitForSelector('#hud:not([hidden])');
    await keys('Enter', 'Enter', 'ArrowRight', 'Enter', 'ArrowUp');
    assert((await focused()).includes('Magyar'));
    await keys('ArrowUp', 'Enter', 'ArrowDown');
    assert((await focused()).includes('kényszerített'));
    await snap('picker');
    await keys('ArrowDown', 'Enter', 'ArrowDown', 'ArrowDown', 'Enter', 'Escape');
    const calls = await page.evaluate(() => window.calls);
    console.log('AVPlay simulated', calls);
    for (const s of [
      'play',
      'pause',
      'AUDIO3',
      'AUDIO1',
      'TEXT5',
      'TEXT6',
      'silenttrue',
      'seek30000',
      'close',
    ])
      assert(calls.includes(s), s);
    await key('Enter');
    await page.waitForSelector('#hud:not([hidden])');
    await page.evaluate(() => listener.oncurrentplaytime(72000));
    await key('Escape');
    assert.match(await page.$eval('.episode', (b) => b.textContent), /0:01:12/);
    await key('Enter');
    await page.waitForFunction(() => window.calls.includes('seek72000'));
    await page.evaluate(() => listener.onstreamcompleted());
    assert.doesNotMatch(await page.$eval('.episode', (b) => b.textContent), /Folytatás/);
    await keys('Escape', 'ArrowUp', 'ArrowRight', 'Enter');
    assert((await page.$eval('#count', (n) => n.textContent)).startsWith(catalog.filter(t => Number(t.type) === 1).length + ' cím'));
    await keys('ArrowDown', 'ArrowDown');
    assert((await page.$eval('#count', (n) => n.textContent)).includes('2 / '));
    await keys('ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowRight', 'Enter');
    assert((await page.$eval('#count', (n) => n.textContent)).startsWith(catalog.filter(t => Number(t.type) === 2).length + ' cím'));
    await keys('ArrowRight', 'ArrowRight', 'Enter');
    console.log('opening', await focused());
    await ready();
    assert.equal(await page.$eval('#details h1', (n) => n.innerText), 'Caprica');
    await snap('series');
    await keys(...Array(7).fill('ArrowDown'));
    assert((await page.$eval('#hint', (n) => n.textContent)).includes('8 / 18'));
    await keys(...Array(6).fill('ArrowUp'), 'Enter');
    await page.waitForSelector('#hud:not([hidden])');
    await key('ArrowDown');
    await page.waitForFunction(() => document.querySelector('#choices').innerText.includes('külső'));
    await keys('ArrowUp', 'ArrowUp', 'Enter');
    await page.waitForFunction(() => document.querySelector('#actions').innerText.includes('külső'));
    let ok = await page.evaluate(() => {
      for (let pos = 0; pos < 1800000; pos += 100) {
        listener.oncurrentplaytime(pos);
        if (!document.querySelector('#caption').hidden) return true;
      }
      return false;
    });
    assert(ok);
    await page.evaluate(() => listener.oncurrentplaytime(840100));
    assert(await page.$eval('#caption', (el) => !el.hidden));
    await page.evaluate(() => listener.oncurrentplaytime(0));
    assert(await page.$eval('#caption', (el) => el.hidden));
    await page.evaluate(() => listener.oncurrentplaytime(840100));
    await keys('ArrowDown', 'ArrowDown', 'Enter');
    assert(await page.$eval('#caption', (el) => el.hidden));
    await page.evaluate(() => window.listener.onstreamcompleted());
    await page.waitForSelector('#details:not([hidden])');
    console.log('External subtitles OK');
    assert.equal(
      await page.$eval('.episode-row:nth-child(2) .mark', (b) => b.getAttribute('aria-pressed')),
      'true',
    );
    assert.equal(await focused(), 'Lejátszás', 'the next episode is offered');
    await keys('ArrowLeft', 'Enter');
    assert(await page.$eval('.episode-row:nth-child(3) .episode', (b) => b === document.activeElement));
    await keys('ArrowUp', 'ArrowRight', 'Enter');
    assert.equal(await page.$eval('.mark:focus', (b) => b.getAttribute('aria-pressed')), 'false');
    await keys('ArrowLeft', 'Escape');
    async function showSeries(name) {
      await page.waitForSelector('.card');
      await page.evaluate(
        (n) =>
          Array.from(document.querySelectorAll('.card'))
            .find((el) => el.querySelector('.label').textContent === n)
            .click(),
        name,
      );
      await ready();
    }
    await showSeries('The Last of Us');
    const sel = () => page.$eval('#seasons .current', (e) => e.innerText);
    assert.equal(await sel(), '1. évad');
    await key('ArrowRight');
    assert.equal(await sel(), '2. évad');
    await key('Enter');
    assert((await page.$eval('#hint', (n) => n.textContent)).includes('1 / 7'));
    await keys('ArrowRight', 'Enter');
    assert.equal(await page.$eval('.mark:focus', (b) => b.getAttribute('aria-pressed')), 'true');
    await keys('ArrowLeft', 'ArrowUp', 'ArrowLeft');
    assert.equal(await sel(), '1. évad');
    assert.equal(await page.$eval('.mark', (e) => e.getAttribute('aria-pressed')), 'false');
    await keys('ArrowRight', 'ArrowDown');
    await snap('seasons');
    assert((await page.$eval('#hint', (n) => n.textContent)).includes('2 / 7'));
    await keys('Enter');
    await page.waitForSelector('#hud:not([hidden])');
    await key('Escape');
    assert.equal(
      await page.$eval('.episode-row:nth-child(2) .mark', (e) => e.getAttribute('aria-pressed')),
      'false',
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.card');
    await keys('ArrowUp', 'ArrowRight', 'ArrowRight', 'Enter');
    await showSeries('The Last of Us');
    assert.equal(await sel(), '2. évad');
    assert.equal(await page.$eval('.mark', (e) => e.getAttribute('aria-pressed')), 'true');
    await key('Escape');
    await showSeries('Westworld');
    assert.equal(await sel(), '4. évad');
    await key('Escape');
    await showSeries('Stargate SG-1');
    for (let i = 0; i < 12; i++) await key('ArrowRight');
    await snap('long-series');
    assert(
      await page.evaluate(
        () =>
          document.querySelector('#seasons .current') === document.activeElement &&
          document.querySelector('#details h1').getBoundingClientRect().top > 108 &&
          document.querySelector('#eps').getBoundingClientRect().bottom <
            document.querySelector('#hint').getBoundingClientRect().top,
      ),
    );
    console.log('Seasons, completion, manual mark, reload, partial playback OK');
    assert.deepEqual(errors, []);
    console.log('PASS');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
