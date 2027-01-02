const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  puppeteer = require('puppeteer');
const shots = path.join(__dirname, '../../dist/screenshots');
fs.mkdirSync(shots, { recursive: true });
const base = 'http://' + require('../../.local/settings.json').host + ':8095';
const out = path.join(__dirname, '../../dist');
const edge = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find(fs.existsSync);
(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: edge,
    args: ['--disable-gpu', '--no-first-run'],
  });
  try {
    const languages = process.argv.includes('--live') ? ['hu'] : ['hu', 'en'];
    for (const lang of languages) for (const width of [1440, 390, 320]) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage(),
        errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      page.setDefaultTimeout(12000);
      page.on('requestfailed', (r) => console.log(r.url().slice(0, 75), r.failure()?.errorText));
      page.on('console', (m) => {
        if (m.type() === 'error') console.log(m.text().slice(0, 120));
      });
      if (width < 720)
        await page.setUserAgent(
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
        );
      await page.setViewport({
        width,
        height: width >= 720 ? 900 : 844,
        isMobile: width < 720,
        hasTouch: width < 720,
      });
      if (!process.argv.includes('--live')) {
        await page.setRequestInterception(true);
        page.on('request', async (req) => {
          if (req.url() === base + '/')
            return req.respond({
              status: 200,
              body: fs.readFileSync(path.join(out, 'web/index.html')),
              contentType: 'text/html; charset=utf-8',
            });
          if (!req.url().startsWith(base + '/')) return req.continue();
          try {
            const r = await fetch(req.url());
            await req.respond({
              status: r.status,
              body: Buffer.from(await r.arrayBuffer()),
              contentType: r.headers.get('content-type'),
            });
          } catch (e) {
            await req.abort().catch(() => {});
          }
        });
      }
      await page.evaluateOnNewDocument(code => localStorage.setItem('filmora.ui.language', code), lang);
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.card[data-id="3606"]');
      const fits = () =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
      assert(await fits());
      assert.equal(await page.evaluate(()=>document.documentElement.lang), lang);
      await page.click('#settings-toggle');
      assert(await fits());
      assert.equal(await page.$eval('#ui-language', el=>el.value),lang);
      if (lang === 'hu') await page.screenshot({ path: path.join(shots, 'web-settings-' + width + '.jpg'), quality: 80 });
      await page.click('#prefs-back');
      assert.equal(await page.title(), 'Filmora');
      const tabs = await page.$$eval('.controls .tabs button',buttons=>buttons.map(b=>({
        id:b.id, y:b.offsetTop, height:b.offsetHeight, clipped:b.scrollWidth>b.clientWidth
      })));
      assert.equal(tabs.length,5);
      assert.equal(tabs[4].id,'music-open');
      assert(tabs.every(t=>t.y===tabs[0].y && t.height===44 && !t.clipped), JSON.stringify(tabs));
      const heights = await page.evaluate(() =>
        ['genres', 'sort', 'search', 'settings-toggle'].map(
          (id) => document.getElementById(id).offsetHeight,
        ),
      );
      console.log('Toolbar heights', width, heights);
      assert.deepEqual(heights, [44, 44, 44, 44]);
      const controls = await page.$$eval(
        '.controls > select:not([hidden]),.controls > input,.controls > button',
        (els) => els.map((e) => [e.offsetWidth, e.offsetTop]),
      );
      assert(
        controls.every(([w]) => w >= 105),
        JSON.stringify(controls),
      );
      assert.equal(new Set(controls.map(([, top]) => top)).size, width <= 720 ? 2 : 1);
      // The continue row can push the posters below the screen, where they are not loaded.
      await page.$eval('.card[data-id="3606"]', (card) => card.scrollIntoView({ block: 'center' }));
      await page.waitForFunction(
        () => document.querySelector('.card[data-id="3606"] img')?.naturalWidth >= 200,
      );
      await page.$eval('.card[data-id="910002"]', (card) => card.scrollIntoView({ block: 'center' }));
      await page.waitForFunction(
        () => document.querySelector('.card[data-id="910002"] img')?.naturalWidth >= 400,
      );
      await page.focus('.card[data-id="3606"]');
      assert(
        await page.$eval('.card[data-id="3606"]', (card) => {
          const ring = getComputedStyle(card.querySelector('.art'), '::before');
          return (
            ring.borderTopColor === 'rgb(255, 188, 97)' &&
            parseFloat(ring.borderTopWidth) >= 3 &&
            getComputedStyle(card).outlineStyle === 'none'
          );
        }),
        'single orange poster focus',
      );
      await page.screenshot({ path: path.join(shots, 'web-grid-' + width + '.jpg'), quality: 80 });
      await page.click('[data-id="3606"]');
      await page.waitForFunction(() => document.querySelector('img.panorama')?.naturalWidth >= 1000);
      await page.waitForSelector('.watch');
      assert(await fits());
      assert(await page.evaluate(() => {
        const back = document.getElementById('back'), style = getComputedStyle(back);
        back.focus({ focusVisible: false });
        const sum = (color) => color.match(/\d+/g).slice(0, 3).reduce((a, n) => a + +n, 0);
        return Math.abs(sum(style.color) - sum(style.backgroundColor)) > 300;
      }), 'readable back button');
      if (width < 720) assert((await page.$eval('.watch', (e) => e.href)).startsWith('vlc-x-callback:'));
      await page.screenshot({ path: path.join(shots, 'web-detail-' + width + '.jpg'), quality: 80 });
      await page.click('#back');
      await page.click('.tab[data-filter="2"]');
      await page.click('.card[data-id="910002"]');
      await page.waitForSelector('#episodes .episode');
      if (width < 720) {
        for (const [selector, label] of [['.browser-play', lang === 'hu' ? 'Böngésző' : 'Browser'], ['.hdmi-play', 'Popcorn HDMI']]) {
          const direct = await page.$$eval('#episodes ' + selector, (buttons, name) =>
            buttons.map((b) => b.textContent.includes(name) && b.offsetWidth >= b.scrollWidth && b.offsetHeight >= 44), label);
          assert.equal(direct.length, 6);
          assert(direct.every(Boolean), 'All episodes should have a readable ' + label + ' button');
        }
      }
      assert.equal(await page.$$eval('#episodes .episode', (els) => els.length), 6);
      await page.waitForFunction(() => document.querySelector('img.panorama')?.naturalWidth >= 400);
      assert(await fits());
      await page.click('#back');
      const openSeries = async () => {
        await page.waitForSelector('.card');
        const id = await page.$$eval(
          '.card',
          (cards) => cards.find((e) => e.textContent.includes('The Last of Us'))?.dataset.id,
        );
        assert(id, 'The Last of Us');
        await page.click('.card[data-id="' + id + '"]');
        await page.waitForSelector('#season-2');
      };
      await openSeries();
      const count = () => page.$$eval('#episode-list .episode', (els) => els.length);
      const marked = () => page.$eval('.mark', (e) => e.getAttribute('aria-pressed'));
      await page.click('#season-2');
      assert.equal(await page.$eval('#season-2',el=>el.innerText),lang === 'hu' ? '2. évad' : 'Season 2');
      assert.equal(await count(), 7);
      await page.click('.mark');
      assert.equal(await marked(), 'true');
      await page.click('#season-1');
      assert.equal(await count(), 9);
      assert.equal(await marked(), 'false');
      await page.click('#season-2');
      assert.match(await page.$eval('#ratio', (e) => e.textContent), /^1 \/ 7 /);
      assert(await fits());
      await page.focus('#episode-list .episode');
      await page.waitForFunction(() => {
        const s = getComputedStyle(document.querySelector('#episode-list .episode'));
        return (
          s.backgroundColor === 'rgb(255, 188, 97)' &&
          s.outlineStyle === 'none' &&
          s.boxShadow === 'none'
        );
      });
      await page.screenshot({ path: path.join(shots, 'web-seasons-' + width + '.jpg'), quality: 80 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await openSeries();
      assert.equal(await page.$eval('#season-2', (t) => t.getAttribute('aria-selected')), 'true');
      assert.equal(await marked(), 'true');
      await page.click('.mark');
      assert.equal(await marked(), 'false');
      assert.deepEqual(errs, []);
      console.log('Verified', width, await page.$eval('#total', (e) => e.innerText));
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
