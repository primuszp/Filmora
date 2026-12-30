// Isolated browser test. No network access or real library is needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const dir = path.join(__dirname, '../dist');
const installed = process.argv[2];
const edge = ['C:\\Program Files (x86)', 'C:\\Program Files']
  .map((x) => x + '\\Microsoft\\Edge\\Application\\msedge.exe')
  .find(fs.existsSync);
const titles = [
  { id: 910003, type: '1', title: 'Álom', genre: 'Dráma, Sci-Fi', year: '2000' },
  { id: 32, type: '2', title: 'Második', genre: 'Sci-Fi', year: '2021' },
  { id: 33, type: '1', title: 'Alma', genre: 'Kaland', year: '1999' },
];
(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: edge,
    args: ['--disable-gpu'],
  });
  try {
    for (const tv of [true, false]) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width: tv ? 1920 : 390, height: tv ? 1080 : 844 });
      page.setDefaultTimeout(4000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      let library = 'alpha';
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const file = new URL(req.url()).pathname.slice(1);
        let obj;
        if (file === 'api/catalog') obj = { library, titles };
        if (file === 'api/title/910003')
          obj = { ...titles[0], videos: [{ id: 930007, available: true, season: 0, episode: 0 }] };
        if (obj)
          return req.respond({
            headers: { 'Access-Control-Allow-Origin': 'http://fixture.test' },
            contentType: 'application/json',
            body: JSON.stringify(obj),
          });
        const type = {
          'index.html': 'text/html; charset=utf-8',
          'app.js': 'text/javascript; charset=utf-8',
          'screen.css': 'text/css',
          'icon.png': 'image/png',
        }[file];
        if (!type || (!tv && file !== 'index.html')) return req.abort();
        return req.respond({
          contentType: type,
          body: fs.readFileSync(installed ? path.join(installed, tv ? 'tizen' : 'server', file) : path.join(dir, tv ? 'Filmtar' : 'web', file)),
        });
      });
      const key = (k) => page.keyboard.press(k);
      const count = () => page.$$eval('.card', (els) => els.length);
      const open = async () => {
        await page.goto('http://fixture.test/index.html', { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.card');
        assert.equal(await count(), 3);
        assert.equal(
          await page.$$eval('.card .custom, .card .original', (els) => els.length),
          0,
          'no private fallback',
        );
        await page.click('.card');
        await page.waitForSelector('.mark');
        return page.$eval('.mark', (e) => e.getAttribute('aria-pressed'));
      };
      assert.equal(await open(), 'false');
      await page.click('.mark');
      assert.equal(await open(), 'true');
      library = 'beta';
      assert.equal(await open(), 'false');
      await key('Escape');
      if (tv) {
        for (const k of ['ArrowUp', 'ArrowLeft', 'Enter']) await key(k);
        await page.waitForSelector('#browse:not([hidden])');
        await key('Enter'); // A
        await page.screenshot({ path: path.join(dir, 'tv-search.jpg'), quality: 80 });
        await key('ArrowUp'); // first column of last row
        await key('ArrowLeft'); // apply
        await key('Enter');
        assert.equal(await count(), 3);
        await page.click('#find');
        await page.keyboard.type('lom');
        await page.click('#apply-search');
        assert.equal(await count(), 1);
        await page.click('#find');
        await page.click('#clear-search');
        await page.click('#apply-search');
        await page.click('#genres');
        await page.screenshot({ path: path.join(dir, 'tv-genres.jpg'), quality: 80 });
        await page.click('[data-genre="Sci-Fi"]');
      } else {
        await page.type('#search', 'alom');
        assert.equal(await count(), 1);
        await page.$eval('#search', (e) => {
          e.value = '';
          e.dispatchEvent(new Event('input'));
        });
        await page.select('#genres', 'Sci-Fi');
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      assert.equal(await count(), 2);
      await page.click(tv ? '#filters button:nth-child(3)' : '.tab[data-filter="2"]');
      assert.equal(await count(), 1);
      assert.deepEqual(errors, []);
      console.log(tv ? 'TV' : 'Web', 'OK: local state, artwork, search, combined genre/type');
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
