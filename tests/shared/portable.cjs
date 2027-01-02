// Isolated browser test. No network access or real library is needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const shots = path.join(__dirname, '../../dist/screenshots');
fs.mkdirSync(shots, { recursive: true });
const dir = path.join(__dirname, '../../dist');
const installed = process.argv[2];
const edge = ['C:\\Program Files (x86)', 'C:\\Program Files']
  .map((x) => x + '\\Microsoft\\Edge\\Application\\msedge.exe')
  .find(fs.existsSync);
const titles = [
  { id: 910003, type: '1', title: 'Álom', genre: 'Dráma, Science Fiction', year: '2000', added: '2026-12-31 10:00:00' },
  { id: 32, type: '2', title: 'Második<br>', genre: 'Sci-Fi', year: '2021' },
  { id: 33, type: '1', title: 'Alma', genre: 'Kaland', year: '1999', rating: 9, added: '2027-01-01 09:00:00' },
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
      let access = 'unpaired', largeMusic = false;
      const device = {code:'00001234',kind:'iPhone'};
      let library = 'alpha', removed = false, previews = 0, powerAllowed = true;
      const power = [];
      let oldServer = true;
      if (tv) await page.evaluateOnNewDocument(() => {
        window.ops = [];
        window.webapis = { avplay: {
          open() {}, setDisplayRect() {}, play() { ops.push('play'); }, pause() { ops.push('pause'); },
          setListener(events) { window.events = events; }, prepareAsync(done) { done(); },
          getDuration: () => 180000, getTotalTrackInfo: () => [], getCurrentStreamInfo: () => [],
          seekTo(ms, done) { ops.push(ms); done(); },
          setSpeed(n) { if (n === 4) throw Error('unsupported'); ops.push('x' + n); },
          stop() {}, close() {},
        }};
      });
      const sample = '/opt/sybhttpd/localhost.drives/SATA_DISK/Video/Űr + Hold.mkv';
      let playing = '', paused = false, fault = false;
      const commands = [], tvActions = [];
      let renderer = 'stopped';
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const file = new URL(req.url()).pathname.slice(1);
        if (file === 'album-art/1000') return; // never arrives
        if (file === 'album-art/1001') return req.respond({contentType:'image/png', body:fs.readFileSync(path.join(dir, '../assets/icon.png'))});
        let obj;
        if (file === 'api/music') {
          obj = {library, tracks:['Árnyék','Hold','Fejezet'].map((title,i)=>({
            id:500+i,key:'song-'+i,title,album:i===2?'Mesék':'Próba',artist:'Teszt',creator:'Teszt',
            genre:'Pop',date:'2020',duration:'0:03:00',format:'mp3',number:i+1,book:i===2
          }))};
        }
        if (file === 'api/music') {
          // The category comes from the first chapter, whatever a later one says.
          const shelf=['Hit és vallás, A hit filozófiája','Nyelvtanulás, Oxford Bookworms 1','Nyelvtanulás, Oxford Bookworms 2','Audiobook'];
          shelf.forEach((genre,a)=>obj.tracks.push(...[1,2].map(n=>({...obj.tracks[2],id:600+a*2+n,key:'shelf-'+a+n,
            number:n,album:'Könyv '+a,genre:n===1?genre:'Podcast'}))));
          obj.tracks[2].genre='audiobook';
        }
        if (file === 'api/music' && largeMusic) {
          const tracks=[];
          for (let a=0;a<25;a++) for (let n=0;n<11;n++) {
            tracks.push({...obj.tracks[0],id:1000+tracks.length,key:'t-'+tracks.length,number:n+1,
              album:'Album '+String(a).padStart(2,'0'), title:'Dal '+(n+1),genre:'Rock &amp;amp; Pop'});
          }
          obj.tracks=tracks;
        }
        if (file === 'api/tv' || file.startsWith('api/tv/')) {
          assert.equal(req.headers()['x-filmora-player'], 'tv');
          if (file === 'api/tv') obj = [{id:1, name:'Studio'}, {id:2, name:'Hall'}];
          else {
            const [, , screen, op, id] = file.split('/');
            assert.equal(id, '930007');
            assert.equal(req.method(), op === 'status' ? 'GET' : 'POST');
            if (op !== 'status') {
              assert.equal(screen, '1');
              tvActions.push(op);
              renderer = {play:'playing', pause:'paused', stop:'stopped'}[op];
            }
            obj = {state:screen === '2' ? 'offline' : renderer};
          }
        }
        if (file === 'api/popcorn/930007') {
          assert.equal(req.headers()['x-filmora-player'], 'hdmi');
          obj = { path: sample };
        }
        if (file === 'playback') {
          const url = new URL(req.url());
          assert.equal(url.host, 'fixture.test:8008');
          const q = url.searchParams, op = q.get('arg0');
          commands.push(op);
          if (fault) return req.respond({ contentType: 'text/xml', body: 'invalid',
            headers: { 'Access-Control-Allow-Origin': '*' } });
          let status = 0, info = '';
          if (op === 'start_vod') {
            assert.equal(q.get('arg2'), 'file://' + sample);
            assert.equal(q.get('arg3'), 'show');
            assert.equal(q.get('arg4'), '');
            playing = sample;
          }
          if (op === 'pause_vod') paused = true;
          if (op === 'resume_vod') paused = false;
          if (op === 'stop_vod') playing = '';
          if (op.startsWith('get_current_')) {
            if (op !== 'get_current_vod_info' || !playing) status = 1;
            else info = '<currentStatus>' + (paused ? 'pause' : 'play') +
              '</currentStatus><currentTime>12</currentTime><totalTime>800</totalTime>' +
              '<seekEnable>true</seekEnable><fullPath>' + playing + '</fullPath>';
          }
          if (op === 'list_audio_vod') info = '<audio>1</audio><audio>2</audio><currentAudio>1</currentAudio>';
          if (op === 'list_playback_speed_vod') info = '<speed>1x</speed><speed>2x</speed>';
          return req.respond({ contentType: 'text/xml', headers: { 'Access-Control-Allow-Origin': '*' },
            body: '<theDavidBox><request><arg0>' + op + '</arg0></request><response>' + info + '</response><returnValue>' +
              status + '</returnValue></theDavidBox>' });
        }
        if (file === 'api/remove/browser' && req.method() === 'OPTIONS' && tv)
          return req.respond({status:204, headers: {
            'Access-Control-Allow-Origin':'http://fixture.test',
            'Access-Control-Allow-Methods':'POST',
            'Access-Control-Allow-Headers':'X-Filmora-Pair'
          }});
        if (file === 'api/remove/browser' && ['reboot','poweroff'].includes(req.headers()['x-filmora-pair'])) {
          assert.equal(req.method(),'POST');
          if (!powerAllowed) return req.respond({status:403});
          power.push(req.headers()['x-filmora-pair']);
          obj = {state:'accepted'};
        } else if (file === 'api/remove/browser') {
          assert.equal(req.method(),'POST');
          const op = req.headers()['x-filmora-pair'];
          if (op.startsWith('request-')) {
            access = 'waiting';
            obj = {state:'requested'};
          } else if (op === 'approve-00001234') {
            assert.equal(access,'admin');
            access='approved';
            obj={state:'updated'};
          } else if (op === 'revoke-00001234') {
            assert.equal(access,'approved');
            access='revoked';
            obj={state:'updated'};
          } else {
            assert.equal(op,'status');
            obj = ['admin','approved','revoked'].includes(access) ?
              {state:'admin', pending:access==='admin'?[device]:[],devices:access==='approved'?[device]:[]} :
              {state:access,...device};
          }
        }
        if (file === 'api/status') {
          if (oldServer) return req.respond({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
          obj = { version: '1', free: 1.5e12, total: 2e12, uptime: 93600, healthy: false, celsius: 41 };
        }
        if (file === 'api/catalog') obj = { library, canPair:!tv, canPower:tv, titles: removed ? titles.slice(1) : titles };
        if (file === 'api/remove/910003') {
          // Simulate the packaged TV app's permission for its configured host.
          if (req.method() === 'OPTIONS' && tv)
            return req.respond({status:204, headers: {
              'Access-Control-Allow-Origin':'http://fixture.test',
              'Access-Control-Allow-Methods':'POST',
              'Access-Control-Allow-Headers':'X-Filmora-Remove'
            }});
          assert.equal(req.method(), 'POST');
          const action = req.headers()['x-filmora-remove'];
          if (action === 'preview') {
            previews++;
            obj = {state:'preview', id:910003, title:titles[0].title, paths:['Video/A/Álom.mkv'], bytes:123456, token:'b'.repeat(32)};
          } else {
            assert.equal(action, 'b'.repeat(32));
            assert(!removed);
            removed = true;
            obj = {state:'deleted'};
          }
        }
        if (file === 'api/title/910003')
          obj = { ...titles[0], canDelete:tv, videos: [{ id: 930007, available: true, season: 0, episode: 0,
            format: 'mkv', codec: 'AVC', seconds: 5543, resolution: '1920x804' }] };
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
          body: fs.readFileSync(
            installed
              ? path.join(installed, tv ? 'tizen' : 'server', file)
              : path.join(dir, tv ? 'Filmtar' : 'web', file),
          ),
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
        await page.waitForSelector('.mark', { visible: true });
        return page.$eval('.mark', (e) => e.getAttribute('aria-pressed'));
      };
      // Switch from the actual settings controls and confirm persistence on reload.
      await page.goto('http://fixture.test/index.html', {waitUntil:'domcontentloaded'});
      await page.waitForSelector('.card');
      const changeLanguage = async (id) => {
        if (tv) {
          await key('ArrowUp');
          for (let i=0; i<4; i++) await key('ArrowLeft');
          assert.equal(await page.evaluate(() => document.activeElement.id), 'language');
          await key('Enter');
          await page.waitForSelector('#pad button[lang="'+id+'"]');
          await key('ArrowRight');
          if (await page.evaluate(() => document.activeElement.lang) !== id) {
            await page.focus('#pad button[lang="'+id+'"]');
          }
          await key('Enter');
        } else {
          await page.click('#settings-toggle');
          await page.select('#ui-language', id);
        }
        await page.waitForSelector('html[lang="'+id+'"] .card');
      };
      if (!tv) {
        // Back closes the open view and only leaves the page from the catalog.
        const shown = (id) => page.$eval(id, (el) => !!el.offsetParent);
        const isBack = (id) => page.waitForFunction((s) => document.querySelector(s).offsetParent && !history.state, {}, id);
        for (const close of [() => page.click('#prefs-back'), () => key('Escape'), () => page.goBack()]) {
          await page.click('#settings-toggle');
          assert(!await shown('.card') && !await shown('#search') && await shown('#prefs-back'), 'settings are alone on the screen');
          await close();
          await isBack('.card');
          assert(!await shown('#prefs'));
        }
        for (const close of [() => page.click('#back'), () => page.goBack()]) {
          await page.click('.card');
          await page.waitForSelector('.episode');
          await close();
          await isBack('.card');
        }
        await page.click('.card');
        await page.waitForSelector('.episode');
        await page.click('.episode');
        await page.waitForSelector('#player:not([hidden])');
        await page.goBack();
        await page.waitForFunction(() => document.querySelector('#player').hidden && !document.querySelector('#detail').hidden && history.state);
        await page.goBack();
        await isBack('.card');
        await page.click('#music-open');
        await page.waitForSelector('.mu-card');
        await page.click('.mu-card');
        await page.waitForSelector('.mu-song');
        await page.goBack();
        await page.waitForSelector('.mu-card');
        await page.goBack();
        await isBack('.card');
        console.log('Back button OK: settings, title, player and music');
      }
      await changeLanguage('en');
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('html[lang=en] .card');
      assert.match(await page.$eval('#music-open', el=>el.innerText),/Music/);
      assert.match(await page.$eval('.card', el=>el.innerText), /Álom/);
      if (tv) {
        assert.match(await page.$eval('#count', el=>el.innerText), /3 titles/);
        assert.equal(await page.$eval('#find', el=>el.innerText.trim()), 'Search');
        assert(await page.evaluate(()=>document.querySelector('#filters').getBoundingClientRect().right <= document.querySelector('#count').getBoundingClientRect().left+1));
      } else {
        assert.equal(await page.$eval('#total', el=>el.innerText),'2 movies · 1 series');
        assert.equal(await page.$eval('#pref-audio', el=>el.value),'hu');
        assert.equal(await page.$eval('#pref-sub', el=>el.value),'forced');
        assert.equal(await page.$eval('#search', el=>el.getAttribute('aria-label')), 'Search by title, genre or year');
        assert(await page.$eval('#genres', el=>el.textContent.includes('Adventure')));
      }
      await page.click('#music-open');
      await page.waitForSelector('.mu-card');
      assert.match(await page.$eval('.mu-body', el=>el.innerText), /Albums/i);
      if (!tv) {
        // Going back with a pointer must leave neither the opened nor the covered item highlighted.
        const shadow = () => page.$$eval('.mu-card .mu-cover', els => new Set(els.map(e => getComputedStyle(e).boxShadow)).size);
        await page.click('.mu-card');
        await page.waitForSelector('.mu-song');
        await page.click('.mu-back');
        await page.waitForSelector('.mu-card');
        assert.equal(await shadow(), 1, 'pointer return is not highlighted');
        await key('Tab');
        assert.equal(await page.$eval('#music-room', e => e.classList.contains('mu-keys')), true);
      }
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('.card');
      await changeLanguage('hu');
      console.log('Language switch and persistence OK', tv?'Tizen':'Web');
      if (tv) {
        await key('ArrowUp');
        await page.focus('#language');
        await key('Enter');
        await key('ArrowDown');
      } else await page.click('#settings-toggle');
      // A server without /api/status leaves no empty block behind.
      await page.waitForFunction(() => document.querySelector('.box-state').hidden);
      oldServer = false;
      if (tv) { await key('Escape'); await key('Enter'); } else {
        await page.click('#prefs-back');
        await page.click('#settings-toggle');
      }
      await page.waitForSelector('.box-state:not([hidden])');
      const state = await page.$eval('.box-state', (el) => el.innerText);
      assert.match(state, /1,50 TB \/ 2,00 TB/);
      assert.match(state, /hibát jelez[^]*41 °C[^]*26 óra 0 perc/);
      assert.equal(await page.$eval('.box-state .meter div', (el) => el.style.width), '25%');
      const background = () => page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--bg').trim());
      for (const [name, colour] of [['light', '#f2f4f7'], ['oled', '#000'], ['dark', '#0a111c'], ['light', '#f2f4f7']]) {
        if (tv) {
          await key('ArrowDown');
          for (let i = 0; i < 3 && await page.evaluate(() => document.activeElement.dataset.themeName) !== name; i++)
            await key('ArrowRight');
          await key('Enter');
          assert.equal(await page.$eval('[data-theme-name=' + name + ']', (b) => b.getAttribute('aria-pressed')), 'true');
          await key('ArrowUp');
          assert(await page.evaluate(() => !!document.activeElement.lang), 'up returns to the languages');
        } else await page.select('#ui-theme', name);
        assert.equal(await background(), colour);
      }
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.card');
      assert.equal(await background(), '#f2f4f7', 'theme survives a reload');
      if (tv) { await key('ArrowUp'); await page.focus('#language'); await key('Enter'); } else await page.click('#settings-toggle');
      console.log('Themes and Popcorn status OK', tv ? 'Tizen' : 'Web');
      const active = () => page.evaluate(() => document.activeElement.id || document.activeElement.textContent);
      const ask = async (id) => {
        if (tv) { await page.focus('#' + id); await key('Enter'); }
        else await page.click('#' + id);
        await page.waitForSelector('#remove-layer');
        assert.equal(await active(), 'Mégsem', 'power dialog starts on Cancel');
        if (process.env.FILMORA_SHOTS)
          await page.screenshot({path: process.env.FILMORA_SHOTS + '/' + (tv?'tv-':'web-') + id + '.png'});
      };
      if (tv && process.env.FILMORA_SHOTS) await page.screenshot({path: process.env.FILMORA_SHOTS + '/tv-settings.png'});
      await ask('power-off');
      await key('Enter');
      assert.equal(await page.$('#remove-layer'), null);
      assert.equal(await active(), 'power-off');
      assert.deepEqual(power, [], 'cancel sends nothing');
      if (!tv) {
        powerAllowed = false;
        await ask('power-reboot');
        await key('ArrowRight');
        await key('Enter');
        await page.waitForSelector('#device-panel[open]');
        assert.deepEqual(power, []);
        powerAllowed = true;
        await page.click('#device-close');
      }
      for (const id of ['power-reboot','power-off']) {
        await ask(id);
        await key('ArrowRight');
        await key('Enter');
        await page.waitForFunction(() => document.querySelector('#remove-layer button:last-child').hidden);
        await key('Enter');
      }
      assert.deepEqual(power, ['reboot','poweroff']);
      if (tv) await key('Escape');
      console.log('Restart and power off OK', tv?'Tizen':'Web');
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('.card');
      assert.equal(await open(), 'false');
      const details = await page.$eval('#' + (tv ? 'details' : 'detail-body'), (el) => el.textContent);
      assert.match(details, /1 óra 32 perc[^]*MKV[^]*AVC[^]*1080p/);
      assert.equal(await page.$eval(tv ? '#library' : 'body', (el) => getComputedStyle(el).getPropertyValue('--stage').trim()),
        '#080f19', 'title pages stay dark in the light theme');
      if (tv) {
        await page.click('.episode');
        await page.waitForSelector('#hud:not([hidden])');
        await page.evaluate(() => events.oncurrentplaytime(68000));
        await key('Escape');
        await key('Enter');
        assert(await page.evaluate(() => ops.includes(68000)));
        const action = (id) => page.click('#actions [data-action="' + id + '"]');
        await action('speed');
        await action('speed');
        assert.match(await page.$eval('[data-action=speed]', el => el.innerText), /2×/);
        await action('pause');
        await action('restart');
        const ops = await page.evaluate(() => window.ops);
        assert(ops.includes('x2') && ops.includes('x1') && ops.includes(0) && ops.includes('pause'));
        assert.equal(ops.at(-1), 'play');
        await key('Escape');
        assert.doesNotMatch(await page.$eval('.episode', el => el.innerText), /Folytatás/);
      }
      if (!tv) {
        assert.equal(commands.length, 0);
        const tvState = s => page.waitForSelector('.tv-target[data-state="' + s + '"] [data-tv="1"]');
        await page.click('.send-tv');
        await tvState('stopped');
        await page.waitForSelector('.tv-target[data-state="offline"] [data-tv="2"]');
        assert.deepEqual(tvActions, []);
        await page.click('[data-tv="1"]');
        await tvState('playing');
        await page.click('[data-tv="1"]');
        await tvState('paused');
        await page.click('#tv-close');
        await page.click('.send-tv');
        await tvState('paused');
        await page.click('[data-tv="1"]');
        await tvState('playing');
        await page.click('[data-stop="1"]');
        await tvState('stopped');
        await page.click('#tv-close');
        renderer = 'busy';
        await page.click('.send-tv');
        await tvState('busy');
        await page.click('[data-tv="1"]');
        await page.click('#tv-close');
        assert.deepEqual(tvActions, ['play','pause','play','stop']);
        console.log('Samsung UI OK: select, start, pause, reattach, resume, stop, busy, offline');
        const press = async (selector) => {
          await page.waitForSelector(selector + ':not(:disabled)', { visible: true });
          await page.click(selector);
        };
        await press('.hdmi-play');
        await press('#pch-toggle');
        await page.waitForFunction(() => document.getElementById('pch-toggle').textContent.includes('Folytatás'));
        await press('#pch-toggle');
        await press('#pch-start');
        await press('#pch-close');
        assert.equal(playing, sample, 'closing the controller must leave playback running');
        await press('.hdmi-play');
        await press('#pch-stop');
        await page.waitForFunction(() => document.getElementById('pch-status').textContent.includes('Leállítva'));
        assert.equal(playing, '');
        assert(commands.includes('resume_vod') && commands.includes('set_time_seek_vod'));
        await press('#pch-close');
        playing = '/other.mp4';
        await press('.hdmi-play');
        await page.waitForFunction(() => document.getElementById('pch-status').textContent.includes('másik'));
        await press('#pch-close');
        fault = true;
        await press('.hdmi-play');
        await page.waitForSelector('#pch-retry', { visible: true });
        await press('#pch-close');
        assert.equal(commands.filter(x => x === 'start_vod').length, 1);
        assert.equal(commands.filter(x => x === 'stop_vod').length, 1);
        fault = false;
        console.log('HDMI controller OK: local file, pause/resume, seek, reattach, busy, offline');
      }
      await page.click('.mark');
      assert.equal(await open(), 'true');
      const pressed = () => page.$eval('#favorite', (b) => b.getAttribute('aria-pressed'));
      assert.equal(await pressed(), 'false');
      if (tv) {
        await key('ArrowUp');
        await key('Enter');
      } else await page.click('#favorite');
      assert.equal(await pressed(), 'true');
      await open();
      assert.equal(await pressed(), 'true');
      await key('Escape');
      await page.click(tv ? '#filters button:nth-child(4)' : '.tab[data-filter="fav"]');
      assert.equal(await count(), 1);
      await page.click('.card');
      await page.waitForSelector('.mark', { visible: true });
      await page.click('#favorite');
      await key('Escape');
      assert.equal(await count(), 0, 'removing the only favorite empties the favorites list');
      await page.click(tv ? '#filters button:first-child' : '.tab[data-filter="all"]');
      const first = () => page.$eval('.card', (c) => c.textContent);
      const sort = async (value) => (tv ? page.click('#sort') : page.select('#sort', value));
      await sort('added');
      assert.match(await first(), /Alma/);
      await sort('year');
      assert.match(await first(), /Második/);
      await sort('rating');
      assert.match(await first(), /Alma/);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.card');
      assert.match(await first(), /Alma/);
      assert.doesNotMatch(await page.$eval('body', (b) => b.innerText), /<br>/);
      await page.click(tv ? '#filters button:nth-child(4)' : '.tab[data-filter="fav"]');
      assert.equal(await count(), 0);
      await page.click(tv ? '#filters button:first-child' : '.tab[data-filter="all"]');
      await sort('title');
      await page.click('.card');
      await page.waitForSelector('.mark', { visible: true });
      await page.click('#favorite');
      assert.equal(await pressed(), 'true');
      library = 'beta';
      assert.equal(await open(), 'false');
      assert.equal(await pressed(), 'false');
      await key('Escape');
      if (tv) {
        for (const k of ['ArrowUp', 'ArrowLeft', 'Enter']) await key(k);
        await page.waitForSelector('#browse:not([hidden])');
        await key('Enter'); // A
        await page.screenshot({ path: path.join(shots, 'tv-search.jpg'), quality: 80 });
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
        await page.screenshot({ path: path.join(shots, 'tv-genres.jpg'), quality: 80 });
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
      await open();
      if (tv) {
        await key('ArrowUp');
        await key('ArrowLeft');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'remove-film');
        await key('Enter');
      } else {
        await page.click('#remove-film');
        await page.waitForSelector('#device-panel .device-ok');
        await page.click('#device-panel .device-ok');
        await page.waitForSelector('.pair-number');
        assert.equal(await page.$eval('.pair-number',el=>el.textContent),'0000 1234');
        assert.equal(previews,0);
        await page.click('#device-close');
        await key('Escape');
        access = 'admin';
        await page.click('#settings-toggle');
        await page.click('#device-settings');
        await page.waitForSelector('.device-row .device-ok');
        await page.click('.device-row .device-ok');
        await page.waitForSelector('.device-warn');
        await page.click('.device-warn');
        await page.waitForFunction(()=>!document.querySelector('.device-row'));
        assert.equal(access,'revoked');
        await page.click('#device-close');
        access = 'paired';
        await open();
        await page.click('#remove-film');
        console.log('Browser pairing OK: request, admin approval, revocation and paired return');
      }
      const confirm = '.remove-actions button:last-child:not(:disabled)';
      await page.waitForSelector(confirm);
      assert.equal(await page.evaluate(() => document.activeElement.innerText), 'Mégsem');
      await key('Enter');
      assert(!removed && previews === 1);
      await page.click('#remove-film');
      await page.waitForSelector(confirm);
      assert(await page.$eval('.remove-files', el => el.textContent.includes('Álom.mkv')));
      await key('ArrowRight');
      await key('Enter');
      await page.waitForFunction(() => document.querySelectorAll('.card').length === 2);
      assert(removed && previews === 2);
      console.log('Mock movie deletion OK: cancel, preview, confirm, refreshed catalog');
      await page.click('#music-open');
      await page.waitForSelector('.mu-card');
      assert.equal(await page.$$eval('.mu-card',els=>els.length),1);
      assert.deepEqual(await page.$$eval('.mu-transport button',buttons=>buttons.map(b=>[
        b.getAttribute('aria-label'), b.querySelectorAll('svg').length, b.querySelectorAll('path').length, b.textContent
      ])),[['Előző',1,1,''],['Lejátszás',1,1,''],['Következő',1,1,'']]);
      await page.type('.mu-heading input','arnyek');
      assert.equal(await page.$eval('.mu-song strong',el=>el.textContent),'Árnyék');
      await key('Escape');
      await page.click('.mu-card');
      await page.click('.mu-actions button:last-child');
      await page.click('.mu-box .mu-primary');
      await page.type('.mu-box input','Nyár');
      await page.click('.mu-box .mu-primary');
      await key('Escape');
      await page.click('.mu-tab:nth-child(4)');
      await page.click('.mu-card');
      await page.click('[aria-label="Lejjebb"]');
      await key('Escape'); await key('Escape');
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('.card');
      await page.click('#music-open');
      await page.waitForSelector('.mu-card');
      await page.click('.mu-tab:nth-child(3)');
      const cards = () => page.$$eval('.mu-card strong',els=>els.map(e=>e.textContent));
      const pick = async (n) => {
        await page.click('.mu-category');
        await page.click('.mu-box [aria-pressed]:nth-of-type('+n+')');
      };
      assert.equal((await cards()).length,5);
      await page.click('.mu-category');
      assert.deepEqual(await page.$$eval('.mu-box [aria-pressed]',els=>els.map(e=>e.textContent.replace(/\s+/g,' '))),
        ['Minden kategória','Hit és vallás · 1','A hit filozófiája · 1','Nyelvtanulás · 2','Oxford Bookworms 1 · 1','Oxford Bookworms 2 · 1']);
      await key('Escape');
      await pick(4);
      assert.deepEqual(await cards(),['Könyv 1','Könyv 2']);
      assert.equal(await page.$eval('.mu-intro h1',e=>e.textContent),'Nyelvtanulás');
      await pick(6);
      assert.deepEqual(await cards(),['Könyv 2']);
      await key('Escape');
      assert.equal((await cards()).length,5);
      assert((await cards()).includes('Mesék'));
      await page.click('.mu-tab:nth-child(4)');
      assert.equal(await page.$eval('.mu-card strong',el=>el.textContent),'Nyár');
      await page.click('.mu-card');
      assert.equal(await page.$eval('.mu-song strong',el=>el.textContent),'Hold');
      await page.click('[aria-label="Levétel a listáról"]');
      assert.equal(await page.$$eval('.mu-song',els=>els.length),1);
      await page.click('.mu-actions button:last-child');
      await page.click('.mu-box button:last-child');
      assert.equal(await page.$$eval('.mu-card',els=>els.length),0);
      await key('Escape');
      assert.equal(await count(),2);
      if(tv){
        largeMusic=true;
        const heights = sel=>page.$$eval(sel,nodes=>nodes.map(n=>n.offsetHeight));
        const active = ()=>page.evaluate(()=>document.activeElement.closest('[data-index]')?.dataset.index);
        assert.deepEqual(await heights('#filters button'),Array(9).fill(60));
        await page.click('#music-open');
        await page.waitForSelector('.mu-card');
        assert.deepEqual(await heights('.mu-heading button,.mu-heading input'),Array(5).fill(60));
        assert.equal(await page.$$eval('.mu-card',els=>els.length),12);
        // A cover still on its way must not hide the placeholder.
        assert.deepEqual(await page.$eval('.mu-cover',e=>[getComputedStyle(e.querySelector('img')).visibility, /svg/.test(getComputedStyle(e).backgroundImage)]),['hidden',true]);
        await key('ArrowDown');await key('ArrowDown');
        assert.equal(await active(),'12');
        await key('ArrowLeft');assert.equal(await active(),'11');
        await key('ArrowRight');await key('ArrowDown');await key('ArrowDown');
        assert.equal(await active(),'24');
        await key('Enter');
        assert.equal(await page.$$eval('.mu-song',els=>els.length),8);
        assert.match(await page.$eval('.mu-about p',e=>e.textContent),/Rock & Pop/);
        for(let i=0;i<9;i++)await key('ArrowDown');
        assert.equal(await active(),'8');
        assert(await page.$eval('.mu-body',e=>e.scrollHeight===e.clientHeight && e.scrollWidth===e.clientWidth));
        await key('Escape');assert.equal(await active(),'24');
        await key('Escape');
        console.log('TV menu heights, album and track pagination, return focus OK');
      }
      console.log('Music OK: search, books, playlists, ordering, reload, removal and return');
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
