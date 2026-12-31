// Real browser decoding and seeking without reading a user's video files.
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require('puppeteer');

const edge = ['C:\\Program Files (x86)', 'C:\\Program Files']
  .map((x) => x + '\\Microsoft\\Edge\\Application\\msedge.exe')
  .find(fs.existsSync);
const html = fs.readFileSync(path.resolve(__dirname, '../../dist/web/index.html'));
// A seekable file includes duration and cues, unlike ffmpeg's stdout stream.
const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'filmora-'));
const mkv = process.argv.includes('--mkv');
const avi = process.argv.includes('--avi');
const format = avi ? 'avi' : mkv ? 'mkv' : 'webm';
const mime = avi ? 'video/x-msvideo' : mkv ? 'video/x-matroska' : 'video/webm';
const filename = path.join(tmp, 'sample.' + format);
let clip;
try {
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=navy:s=160x90:r=10:d=18',
    ...(mkv || avi ? ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=18', '-c:a', avi ? 'libmp3lame' : 'aac',
               '-metadata:s:a:0', 'language=hun', '-pix_fmt', 'yuv420p'] : []),
    '-c:v',
    avi ? 'mpeg4' : mkv ? 'libx264' : 'libvpx',
    '-g',
    '10',
    '-f',
    avi ? 'avi' : mkv ? 'matroska' : 'webm',
    filename,
  ]);
  clip = fs.readFileSync(filename);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
const movie = { id: 1, title: 'Próba', type: '1', playable: 1 };
const server = http.createServer((req, res) => {
  function send(type, data, code = 200, headers = {}) {
    res.writeHead(code, { 'Content-Type': type, 'Content-Length': data.length, ...headers });
    res.end(data);
  }
  if (/^\/avi-0822\/(index\.js|worker\.js|libav(-jspi)?\.wasm)$/.test(req.url.split('?')[0])) {
    const bytes = fs.readFileSync(path.join(__dirname,'../../dist/web/avi-0822-'+path.basename(req.url.split('?')[0])));
    return send(req.url.split('?')[0].endsWith('.js') ? 'application/javascript' : 'application/wasm', bytes);
  }
  switch (req.url) {
    case '/':
      return send('text/html; charset=utf-8', html);
    case '/api/catalog':
      return send('application/json', Buffer.from(JSON.stringify({ library: 'test', titles: [movie] })));
    case '/api/title/1':
      return send(
        'application/json',
        Buffer.from(
          JSON.stringify({ ...movie, videos: [2, 3].map((id) => ({ id, format, available: true, title: movie.title + id })) }),
        ),
      );
    case '/api/subtitles/2':
      return send('application/json', '{"subtitles":[]}');
    case '/video/2': {
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (!range) return send(mime, clip);
      const start = Number(range[1]),
        end = Math.min(Number(range[2] || clip.length - 1), clip.length - 1);
      if (start > end) {
        res.writeHead(416);
        return res.end();
      }
      return send(mime, clip.subarray(start, end + 1), 206, {
        'Content-Range': 'bytes ' + start + '-' + end + '/' + clip.length,
        'Accept-Ranges': 'bytes',
      });
    }
    default:
      res.writeHead(404);
      res.end();
  }
});
(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await puppeteer.launch({ headless: true, executablePath: edge });
  try {
    const page = await browser.newPage();
    if (avi) await page.evaluateOnNewDocument(() => Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined }));
    page.setDefaultTimeout(11000);
    page.on('pageerror', (err) => console.error(err.message));
    const open = async (position = 0) => {
      await page.goto('http://127.0.0.1:' + server.address().port + '/');
      await page.waitForSelector('.card');
      await page.click('.card');
      await page.waitForSelector('.episode');
      await page.click('.episode');
      // A restored playhead can be nonzero before the first frame is ready.
      // Wait for playback to advance past Shaka's first 100 ms resume check.
      await page.waitForFunction(start => {
        const v = document.querySelector('#video');
        return !v.paused && !v.seeking && v.readyState >= 3 && v.currentTime > start + 0.2;
      }, {}, position);
    };
    await open();
    if (avi) {
      await page.waitForFunction(() => document.getElementById('avi-canvas').width === 160);
      assert(await page.$eval('#avi-canvas', c => c.getContext('2d').getImageData(20,20,1,1).data[2] > 80));
      assert(await page.$eval('#video',v => v.webkitAudioDecodedByteCount > 0));
    }
    if (mkv) {
      assert(await page.$eval('#video', v => v.currentSrc.startsWith('blob:') && v.videoWidth === 160));
      assert.match(await page.$eval('#audio-track', el => el.textContent), /Magyar/);
    }
    await page.$eval('#video', (v) => {
      v.pause();
      v.currentTime = 8;
    });
    await page.waitForFunction(() => !document.querySelector('#video').seeking);
    await page.$eval('#close-player', (b) => b.click());
    assert.match(await page.$eval('.episode', (b) => b.textContent), /0:00:08/);
    await open(8);
    const t = await page.$eval('#video', (v) => v.currentTime);
    assert(t >= 7.8 && t < 10, 'resume at ' + t);
    const click = (id) => page.$eval('#' + id, (el) => el.click());
    await click('toggle-play');
    assert(await page.$eval('#video', (v) => v.paused));
    await page.select('#rate', '1.5');
    assert.equal(await page.$eval('#video', (v) => v.playbackRate), 1.5);
    await click('jump-back');
    await page.waitForFunction(() => {
      const v = document.querySelector('#video');
      return !v.seeking && v.currentTime < 1;
    });
    await click('jump-forward');
    await page.waitForFunction(() => {
      const v = document.querySelector('#video');
      return !v.seeking && v.currentTime >= 10;
    });
    await click('restart');
    await page.waitForFunction(() => {
      const v = document.querySelector('#video');
      return !v.paused && !v.seeking && v.currentTime < 2;
    });
    // The focused seek bar keeps the player shortcuts.
    await page.focus('#seek');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => {
      const v = document.querySelector('#video');
      return !v.seeking && v.currentTime >= 10;
    });
    await page.keyboard.press('Home');
    await page.waitForFunction(() => {
      const v = document.querySelector('#video');
      return !v.seeking && v.currentTime < 2;
    });
    await page.keyboard.press('m');
    assert(await page.$eval('#video', (v) => v.muted));
    await page.$eval('#volume', (el) => {
      el.value = '0.4';
      el.dispatchEvent(new Event('input'));
      el.dispatchEvent(new Event('change'));
    });
    await page.keyboard.press('Escape');
    assert(await page.$eval('#player', (el) => el.hidden));
    assert.doesNotMatch(await page.$eval('.episode', (el) => el.textContent), /Folytatás/);
    await open();
    assert.equal(await page.$eval('#video', (v) => v.playbackRate), 1);
    assert.deepEqual(await page.$eval('#video', (v) => [v.volume, v.muted]), [0.4, false]);
    for (const [width, height] of [[320, 568], [844, 390], [1280, 720]]) {
      await page.setViewport({ width, height });
      assert(await page.$eval('#transport', (el) => el.scrollWidth <= el.clientWidth + 1));
    }
    await page.$eval('#video', (v) => {
      v.currentTime = 17;
    });
    await page.waitForSelector('.mark[aria-pressed=true]');
    assert.doesNotMatch(await page.$eval('.episode', (b) => b.textContent), /Folytatás/);
    await page.waitForFunction(() => document.activeElement === document.querySelectorAll('.episode')[1]);
    console.log('PASS', format, 'real HTML video, reload, resume at', t, 'seconds, completion');
  } finally {
    await browser.close();
  }
})()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => server.close());
