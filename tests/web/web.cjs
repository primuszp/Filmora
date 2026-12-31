const fs = require('fs'),
  path = require('path'),
  assert = require('assert');
const puppeteer = require('puppeteer');
const base = 'http://' + require('../../.local/settings.json').host + ':8095';
const file = fs.readFileSync(path.join(__dirname, '../../dist/web/index.html'), 'utf8');
const edge = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find(fs.existsSync);
(async () => {
  const fixtures = {};
  for (const endpoint of ['/api/catalog', '/api/title/3606', '/api/subtitles/3537']) {
    const res = await fetch(base + endpoint);
    assert(res.ok);
    fixtures[endpoint] = await res.text();
  }
  const browser = await puppeteer.launch({
    executablePath: edge,
    headless: true,
    args: ['--disable-gpu', '--no-first-run'],
  });
  try {
    for (const ios of [true, false]) {
      const page = await browser.newPage(),
        errs = [];
      page.on('pageerror', (e) => {
        errs.push(String(e));
        console.log('PAGE_ERROR', String(e));
      });
      page.on('console', (m) => {
        if (m.type() === 'error') console.log('CONSOLE', m.text());
      });
      page.on('requestfailed', (r) => {
        if (r.resourceType() !== 'image' && r.resourceType() !== 'media')
          console.log('REQ_FAIL', r.url(), r.failure());
      });
      // Preserve direct playback and the VLC fallback on browsers without MSE.
      await page.evaluateOnNewDocument(() => {
        window.ManagedMediaSource = undefined;
        window.MediaSource = undefined;
      });
      if (ios) {
        await page.evaluateOnNewDocument(() => {
          const canPlayType = HTMLMediaElement.prototype.canPlayType;
          HTMLMediaElement.prototype.canPlayType = function (type) {
            return type === 'video/x-matroska' ? '' : canPlayType.call(this, type);
          };
        });
        await page.setUserAgent(
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
        );
        await page.setViewport({
          width: 390,
          height: 844,
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 1,
        });
      } else {
        await page.setViewport({ width: 1280, height: 800 });
      }
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        if (req.url() === base + '/')
          req
            .respond({ status: 200, contentType: 'text/html; charset=utf-8', body: file })
            .catch(() => {});
        else if (fixtures[new URL(req.url()).pathname])
          req
            .respond({
              status: 200,
              contentType: 'application/json',
              body: fixtures[new URL(req.url()).pathname],
            })
            .catch(() => {});
        else if (req.resourceType() === 'image')
          req
            .respond({
              status: 200,
              contentType: 'image/png',
              body: fs.readFileSync(path.join(__dirname, '../../assets/icon.png')),
            })
            .catch(() => {});
        else if (req.resourceType() === 'media') req.respond({ status: 204, body: '' }).catch(() => {});
        else req.respond({ status: 404, body: '' }).catch(() => {});
      });
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      try {
        await page.waitForSelector('.card[data-id="3606"]', { timeout: 8000 });
      } catch (e) {
        console.log(
          'PAGE',
          page.url(),
          await page.evaluate(() => document.body.innerText.slice(0, 600)),
          errs,
        );
        throw e;
      }
      const count = await page.$$eval('.card', (els) => els.length);
      assert.equal(count, JSON.parse(fixtures['/api/catalog']).titles.length);
      await page.click('.card[data-id="3606"]');
      await page.waitForSelector('.episode');
      if (ios) {
        const link = await page.$eval('.ios-episode a.episode', (e) => e.getAttribute('href'));
        assert.equal(
          link,
          'vlc-x-callback://x-callback-url/stream?url=' + encodeURIComponent(base + '/video/3537'),
        );
        const viewportFits = await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 2,
        );
        assert(viewportFits, 'mobile horizontal overflow');
        await page.evaluate(() =>
          document
            .querySelector('.ios-episode a.episode')
            .addEventListener('click', (e) => e.preventDefault()),
        );
        await page.click('.ios-episode a.episode');
        assert.equal(await page.$eval('#ios-vlc-url', (e) => e.value), base + '/video/3537');
        assert.equal(await page.$eval('#ios-vlc-copy', (e) => e.hidden), false);
        assert.equal(await page.$eval('.mark', (b) => b.getAttribute('aria-pressed')), 'false');
        assert.match(await page.$eval('.browser-play', (b) => b.textContent), /Böngésző/);
        assert.match(await page.$eval('.browser-play', (b) => b.getAttribute('aria-label')), /böngésző/);
        assert.match(await page.$eval('.vlc-label', el => el.textContent), /VLC.*ajánlott/i);
        await page.click('.browser-play');
        await page.waitForSelector('.compatibility', { visible: true });
        assert.match(await page.$eval('.compatibility', el => el.textContent), /MKV/);
        assert.equal(await page.$eval('.compatibility a', el => el.href), link);
        assert.equal(await page.$eval('#video', el => el.getAttribute('src')), null);
        await page.click('.compatibility button');
        await page.waitForSelector('#player:not([hidden])');
        assert.equal(await page.$eval('#video', (v) => v.src), base + '/video/3537');
        assert.equal(await page.$eval('#stream-url', (e) => e.value), base + '/video/3537');
        await page.evaluate(() => document.querySelector('#video').dispatchEvent(new Event('error')));
        assert.match(await page.$eval('#playstatus', (e) => e.textContent), /VLC/);
        assert.equal(await page.$eval('#vlc-open', (e) => e.href), link);
        assert.equal(await page.$eval('#external-panel', (e) => e.hidden), false);
        console.log('IOS_UI_OK', count, 'direct link, copy fallback, browser error fallback');
      } else {
        assert.equal(await page.$$eval('.ios-episode', (e) => e.length), 0);
        assert.equal(await page.$eval('.episode', (e) => e.tagName), 'BUTTON');
        await page.click('.episode');
        await page.waitForSelector('#player:not([hidden])');
        assert.equal(await page.$eval('#video', (e) => e.getAttribute('src')), '/video/3537');
        assert.equal(await page.$eval('#vlc-open', (e) => e.hidden), true);
        await page.$eval('#video', (v) => {
          Object.defineProperties(v, {
            duration: { value: 3600 },
            currentTime: { value: 72, writable: true },
          });
          v.dispatchEvent(new Event('loadedmetadata'));
          v.dispatchEvent(new Event('timeupdate'));
        });
        await page.$eval('#close-player', (b) => b.click());
        assert.match(await page.$eval('.episode', (b) => b.textContent), /0:01:12/);
        await page.click('.episode');
        assert.equal(
          await page.$eval('#video', (v) => {
            v.currentTime = 0;
            v.dispatchEvent(new Event('loadedmetadata'));
            return v.currentTime;
          }),
          72,
        );
        await page.evaluate(() => document.querySelector('#video').dispatchEvent(new Event('ended')));
        assert.doesNotMatch(await page.$eval('.episode', (b) => b.textContent), /Folytatás/);
        assert.equal(await page.$eval('.mark', (b) => b.getAttribute('aria-pressed')), 'true');
        console.log('DESKTOP_UI_OK', count, 'browser player unchanged');
      }
      assert.deepEqual(errs, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
