// The browser talks directly to the factory player on the Filmora host.
  function openPopcorn(movie, video) {
    const dialog = $('pch-remote');
    if (dialog.open) return;
    const endpoint = 'http://' + location.hostname + ':8008/playback';
    const panel = $('pch-panel'), status = $('pch-status'), retry = $('pch-retry');
    const seek = $('pch-seek'), toggle = $('pch-toggle');
    const session = new AbortController();
    const closed = () => session.signal.aborted;
    let path, timer, pending, busy = false, settingsLoaded = false, dragging = false;
    const text = (xml, tag) => xml.querySelector(tag)?.textContent || '';
    const options = (xml, tag) => Array.from(xml.querySelectorAll(tag), (el) => el.textContent);
    const unavailable = ui.text('thePopcornPlayerIsNotResponding');
    const occupied = ui.text('hdmiBusy');

    async function request(url, headers = {}) {
      const controller = new AbortController();
      const cancel = () => controller.abort();
      if (closed()) throw Error(unavailable);
      session.signal.addEventListener('abort', cancel, { once: true });
      const timeout = setTimeout(cancel, 5500);
      try {
        const response = await fetch(url, {
          headers, signal: controller.signal, credentials: 'omit', cache: 'no-store',
          redirect: 'error', referrerPolicy: 'no-referrer',
        });
        if (!response.ok) throw Error(unavailable);
        return await response.text();
      } catch {
        throw Error(unavailable);
      } finally {
        clearTimeout(timeout);
        session.signal.removeEventListener('abort', cancel);
      }
    }
    async function command(name, ...args) {
      const query = [name, ...args].map((v, i) => 'arg' + i + '=' + encodeURIComponent(v)).join('&');
      const raw = await request(endpoint + '?' + query);
      const xml = new DOMParser().parseFromString(raw, 'text/xml');
      if (xml.documentElement.nodeName !== 'theDavidBox' || text(xml, 'request arg0') !== name)
        throw Error(unavailable);
      const result = text(xml, 'returnValue'), data = xml.querySelector('response');
      if (result === '1' && /^get_current_[vap]od_info$/.test(name) && data && !data.children.length)
        return null;
      if (result !== '0' || !data) throw Error(ui.text('hdmiActionFailed'));
      return data;
    }
    async function current() {
      const data = await command('get_current_vod_info');
      if (data && text(data, 'fullPath').replace(/^file:\/\//, '') !== path) throw Error(occupied);
      return data;
    }
    function finish(message, again = true) {
      clearTimeout(timer);
      panel.hidden = true;
      status.textContent = message;
      retry.hidden = !again;
    }
    function schedule(delay = 1600) {
      clearTimeout(timer);
      if (!closed()) timer = setTimeout(() => run(refresh), delay);
    }
    async function run(task) {
      if (busy || closed()) return;
      busy = true;
      clearTimeout(timer);
      try {
        await task();
      } catch (error) {
        if (!closed()) finish(error.message || unavailable);
      } finally {
        busy = false;
        if (pending && !panel.hidden && !closed()) {
          const next = pending;
          pending = null;
          operate(next);
        } else pending = null;
      }
    }
    function choices(id, values, active, label) {
      const select = $(id);
      select.replaceChildren();
      for (const value of values) select.add(new Option(label(value), value));
      select.value = active;
      select.parentElement.hidden = values.length < 2;
    }
    let subtitleSettings = [];
    async function loadSettings() {
      const optional = (name) => command(name).catch(() => null);
      const rates = await optional('list_playback_speed_vod');
      const speed = await optional('get_playback_speed_vod');
      const audio = await optional('list_audio_vod');
      const subs = await optional('list_subtitle_vod');
      if (closed()) return;
      if (rates) choices('pch-speed', options(rates, 'speed').filter(v => /^(1\/2|1|2|4)x$/.test(v)),
        speed ? text(speed, 'speed') : '1x', v => v === '1/2x' ? ui.number(0.5, 1) + '×' : v.replace('x', '×'));
      if (audio) choices('pch-audio', options(audio, 'audio'), text(audio, 'currentAudio'), v => ui.text('trackNumber', v));
      if (subs) {
        subtitleSettings = ['Color', 'Size', 'Position', 'Encoding', 'Offset'].map(k => text(subs, 'current' + k));
        const tracks = options(subs, 'track').filter(v => /^[1-9]\d*$/.test(v));
        if (subtitleSettings.every(Boolean))
          choices('pch-sub', ['0', ...tracks], text(subs, 'currentTrack'), v => v === '0' ? ui.text('off') : ui.text('trackNumber', v));
      }
    }
    async function refresh() {
      if (document.hidden) return schedule(4000);
      const data = await current();
      if (closed()) return;
      if (!data) return finish(ui.text('playbackEndedOrStopped'));
      const state = text(data, 'currentStatus');
      const now = Number(text(data, 'currentTime')), end = Number(text(data, 'totalTime'));
      const canSeek = text(data, 'seekEnable') === 'true' && end > 0;
      const paused = state === 'pause';
      status.textContent = paused ? ui.text('pause') : state === 'play' ? ui.text('playingOnThePopcorn') : ui.text('loading');
      toggle.textContent = paused ? ui.text('playIconResume') : ui.text('pauseButton');
      toggle.disabled = !paused && state !== 'play';
      $('pch-now').textContent = clock(now);
      $('pch-end').textContent = clock(end);
      if (!dragging) { seek.max = Math.max(1, end); seek.value = now; }
      for (const id of ['pch-seek', 'pch-back', 'pch-next', 'pch-start']) $(id).disabled = !canSeek;
      panel.hidden = false;
      if (!settingsLoaded && !toggle.disabled) {
        settingsLoaded = true;
        await loadSettings();
      }
      schedule();
    }
    async function start() {
      finish(ui.text('connecting'), false);
      settingsLoaded = dragging = false;
      for (const id of ['pch-speed', 'pch-sub', 'pch-audio']) $(id).parentElement.hidden = true;
      try {
        const raw = await request('/api/popcorn/' + video.id, { 'X-Filmora-Player': 'hdmi' });
        path = JSON.parse(raw).path;
        if (typeof path !== 'string' || !path.startsWith('/') || path.split('/').includes('..') ||
            /[\\\x00-\x1f]/.test(path)) throw Error();
      } catch {
        throw Error(ui.text('fileUnavailable'));
      }
      if (await current()) return refresh();
      if (await command('get_current_aod_info') || await command('get_current_pod_info')) throw Error(occupied);
      if (await current()) return refresh();
      status.textContent = ui.text('thePopcornIsOpeningTheFile');
      const name = 'Filmora-' + video.id + '.' + path.split('.').pop().replace(/[^a-z0-9]/gi, '');
      // The A-210 requires display mode and the initial offset argument even when empty.
      await command('start_vod', name, 'file://' + path, 'show', '');
      for (let i = 0; i < 10 && !closed(); i++) {
        await new Promise(resolve => setTimeout(resolve, 650));
        if (await current()) return refresh();
      }
      throw Error(ui.text('hdmiPlaybackError'));
    }
    function operate(action) {
      if (closed()) return;
      if (busy) { pending = action; return; }
      run(async () => {
        const data = await current();
        if (!data) return finish(ui.text('playbackHasAlreadyStopped'));
        await action(data);
        if (closed()) return;
        if (!panel.hidden) schedule(350);
      });
    }
    function jump(value, relative = false, restart = false) {
      operate(async data => {
        if (text(data, 'seekEnable') !== 'true') throw Error(ui.text('remoteSeekUnavailable'));
        const wanted = value + (relative ? Number(text(data, 'currentTime')) : 0);
        const t = Math.max(0, Math.min(Number(text(data, 'totalTime')) - 1, Math.floor(wanted)));
        const stamp = [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
          .map(x => String(x).padStart(2, '0')).join(':');
        await command('set_time_seek_vod', stamp);
        if (restart && text(data, 'currentStatus') === 'pause' && await current()) await command('resume_vod');
      });
    }
    toggle.onclick = () => operate(data => command(text(data, 'currentStatus') === 'pause' ? 'resume_vod' : 'pause_vod'));
    $('pch-start').onclick = () => jump(0, false, true);
    $('pch-back').onclick = () => jump(-30, true);
    $('pch-next').onclick = () => jump(30, true);
    seek.oninput = () => { dragging = true; $('pch-now').textContent = clock(Number(seek.value)); };
    seek.onchange = () => { dragging = false; jump(Number(seek.value)); };
    seek.onpointercancel = () => { dragging = false; };
    $('pch-stop').onclick = () => operate(async () => {
      await command('stop_vod');
      if (!closed()) finish(ui.text('stopped'));
    });
    $('pch-speed').onchange = e => operate(() => command('set_playback_speed_vod', e.target.value));
    $('pch-audio').onchange = e => operate(() => command('set_audio_vod', e.target.value));
    $('pch-sub').onchange = e => operate(() => command('set_subtitle_vod', e.target.value, ...subtitleSettings));
    retry.onclick = () => run(start);
    $('pch-close').onclick = () => dialog.close();
    dialog.onclose = () => { clearTimeout(timer); session.abort(); };
    $('pch-title').textContent = movie.title + (video.episode ? ' · ' + ui.text('seasonEpisode', video.season, video.episode) : '');
    dialog.showModal();
    run(start);
  }
