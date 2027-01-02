// Bundled inside each client's private scope. Viewing state is kept here and shared through the Popcorn.
const fold = (text) =>
  String(text || '')
    .toLocaleLowerCase(ui.code)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
const clean = (text) =>
  String(text || '')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]*>/g, '')
    .trim();
const catalog = (() => {
  const localArt = window.filmoraArtwork;
  const memory = new Map();
  let prefix = 'filmora.v1.',
    opened = false;
  // Shared keys: watched marks, resume points, favourites and audiobook bookmarks.
  // at: server time of each key. dirty: local time of the changes the Popcorn has not received yet.
  let box = null,
    changed,
    timer,
    due = 0,
    busy = false,
    again = false,
    sync = { rev: 0, offset: 0, at: {}, dirty: {} };
  const isShared = (key) => /^(seen|ms|fav|book)\./.test(key);
  function write(key, value) {
    memory.set(prefix + key, value);
    try {
      localStorage.setItem(prefix + key, value);
      return true;
    } catch {
      return false;
    }
  }
  // History from before sharing has no time. It may only fill gaps, so it is sent as very old.
  function restoreSync() {
    let stored = null;
    try {
      stored = JSON.parse(localStorage.getItem(prefix + 'sync'));
    } catch {}
    sync = { rev: 0, offset: 0, at: {}, dirty: {}, ...stored };
    if (stored) return;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const name = localStorage.key(i), key = name.slice(prefix.length);
        if (!name.startsWith(prefix) || !isShared(key) || ['no', '0'].includes(localStorage.getItem(name))) continue;
        sync.at[key] = 1;
        sync.dirty[key] = -1e13;
      }
    } catch {}
  }
  function keepSync() {
    write('sync', JSON.stringify(sync));
  }
  function plan(wait) {
    if (box === null || (timer && due <= Date.now() + wait)) return;
    clearTimeout(timer);
    due = Date.now() + wait;
    timer = setTimeout(exchange, wait);
  }
  function bodyOf(keys) {
    const now = Date.now();
    return keys.map((k) => Math.max(0, now - sync.dirty[k]) + ' ' + k + ' ' + catalog.read(k) + '\n').join('');
  }
  function receive(reply, sent) {
    for (const key in sent) if (sync.dirty[key] === sent[key]) delete sync.dirty[key];
    sync.offset = reply.now - Date.now();
    // A replaced Popcorn disk starts empty. Give everything back with its own time, then read everything again.
    const lost = reply.rev < sync.rev;
    if (lost) for (const key in sync.at) if (!(key in sync.dirty)) sync.dirty[key] = sync.at[key] - sync.offset;
    sync.rev = lost ? 0 : reply.rev;
    let news = false;
    for (const [key, value, at] of reply.entries) {
      if (!isShared(key)) continue;
      // The later change wins, as on the Popcorn. A key that has just been sent comes back as an echo.
      if (key in sync.dirty && (key in sent || at <= sync.dirty[key] + sync.offset)) continue;
      delete sync.dirty[key];
      if (catalog.read(key) !== value) {
        news = true;
        write(key, value);
      }
      sync.at[key] = at;
    }
    keepSync();
    if (news) changed();
  }
  function exchange() {
    clearTimeout(timer);
    timer = null;
    if (box === null) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    again = false;
    const keys = Object.keys(sync.dirty).slice(0, 500), sent = {}, origin = prefix;
    for (const key of keys) sent[key] = sync.dirty[key];
    const r = new XMLHttpRequest();
    r.open(keys.length ? 'POST' : 'GET', box + '/api/state?since=' + sync.rev);
    if (keys.length) r.setRequestHeader('X-Filmora-State', '1');
    r.timeout = 9500;
    r.onloadend = () => {
      busy = false;
      if (origin !== prefix) return;
      // An older or unprepared server has no shared state. Everything stays on this device then.
      if (r.status === 404 || r.status === 400) {
        box = null;
        return;
      }
      if (r.status !== 200) return;
      try {
        receive(JSON.parse(r.responseText), sent);
      } catch {
        return;
      }
      if (again || Object.keys(sync.dirty).length > 0) plan(again ? 0 : 1500);
    };
    r.send(keys.length ? bodyOf(keys) : null);
  }
  const genres = (title) =>
    String(title.genre || '')
      .split(/[,;|]/)
      .map((g) => g.trim())
      .filter(Boolean);
  return {
    load(data) {
      const library = data.library || 'legacy';
      if (!/^[\w-]{1,64}$/.test(library) || !Array.isArray(data.titles))
        throw Error(ui.text('invalidCatalog'));
      const next = library === 'legacy' ? 'filmora.v1.' : 'filmora.v2.' + library + '.';
      // A refreshed list of the same library keeps the history that is in use.
      if (!opened || next !== prefix) {
        prefix = next;
        opened = true;
        restoreSync();
      }
      return data.titles
        .filter((t) => t.playable !== 0 && Number.isSafeInteger(t.id) && t.id > 0)
        .map((t) => ({ ...t, type: String(t.type), title: clean(t.title) }));
    },
    // Starts sharing. The callback runs when another device has changed something.
    share(address, callback) {
      changed = callback;
      box = address;
      exchange();
      if (this.sharing) return;
      this.sharing = true;
      setInterval(() => document.hidden || exchange(), 60000);
      document.addEventListener('visibilitychange', () => document.hidden || exchange());
      window.addEventListener('online', exchange);
      window.addEventListener('pagehide', () => {
        const keys = Object.keys(sync.dirty).slice(0, 500);
        if (box === null || !keys.length || !window.fetch) return;
        fetch(box + '/api/state?since=' + sync.rev, {
          method: 'POST', keepalive: true, headers: { 'X-Filmora-State': '1' }, body: bodyOf(keys),
        }).catch(() => {});
      });
    },
    exchange,
    time(key) {
      return sync.at[key] || 0;
    },
    // What has been watched of each title, from the shared keys alone.
    progress() {
      const all = new Map();
      for (const key in sync.at) {
        const m = /^(ms\.)?seen\.(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(key);
        if (!m) continue;
        const value = this.read(key), ms = m[1] ? Number(value) : 0;
        if (m[1] ? !(ms >= 5000) : value !== 'yes') continue;
        const id = Number(m[2]), at = sync.at[key];
        const p = all.get(id) || { seen: 0, at: 0, ms: 0 };
        if (!m[1]) p.seen++;
        if (at >= p.at) Object.assign(p, { at, ms, season: Number(m[3]), episode: Number(m[4]) });
        all.set(id, p);
      }
      return all;
    },
    // Films stopped half-way and series with an episode left, the latest first.
    continuing(items) {
      const all = this.progress();
      return items
        .map((title) => ({ title, ...all.get(title.id) }))
        .filter((p) => p.ms > 0 || (p.title.type === '2' && p.seen > 0 && p.seen < p.title.playable))
        .sort((a, b) => b.at - a.at)
        .slice(0, 6);
    },
    continueLabel(p) {
      if (p.title.type !== '2') return ui.text('resume') + ' ' + this.clock(p.ms);
      return p.ms > 0 ? ui.text('resume') + ' · ' + this.code(p) : ui.text('nextEpisode');
    },
    code(v) {
      const two = (n) => String(n || 0).padStart(2, '0');
      return 'S' + two(v.season) + ' E' + two(v.episode);
    },
    // The episode to go on with: the one stopped last, or the one after the last watched.
    next(title, videos) {
      let last = -1, at = 0;
      videos.forEach((v, i) => {
        const key = this.resume(title, v) ? this.resumeKey(title, v) :
          this.read(this.watchKey(title, v)) === 'yes' ? this.watchKey(title, v) : '';
        const time = sync.at[key] || 1;
        if (key && time >= at) [last, at] = [i, time];
      });
      if (last < 0 || this.resume(title, videos[last])) return videos[last];
      // After the last episode go back to the ones skipped earlier.
      return [...videos.slice(last + 1), ...videos].find((v) => this.read(this.watchKey(title, v)) !== 'yes');
    },
    artwork(id) {
      return prefix === 'filmora.v1.' ? localArt[id] : undefined;
    },
    videos(x) {
      return x.videos.filter((v) => v.available && Number.isSafeInteger(v.id) && v.id > 0);
    },
    runtime(v) {
      return v.seconds >= 60 ? ui.duration(v.seconds) : '';
    },
    specs(v) {
      // Wide films have fewer lines and old ones fewer columns, so either side is enough.
      const [w, h] = String(v.resolution || '').split('x').map(Number);
      const size = !(w > 0 && h > 0) ? '' :
        w >= 3200 || h >= 1800 ? '4K' : w >= 1800 || h >= 1000 ? '1080p' : w >= 1200 || h >= 700 ? '720p' : 'SD';
      return [String(v.format || '').toUpperCase(), v.codec, size].filter(Boolean);
    },
    genres(items) {
      const unique = new Map();
      for (const item of items) for (const name of genres(item)) unique.set(ui.genre(name).toLowerCase(), name);
      return Array.from(unique.values()).sort((a, b) => ui.genre(a).localeCompare(ui.genre(b), ui.code));
    },
    favorite(id) {
      return this.read('fav.' + id) === 'yes';
    },
    order() {
      const key = this.read('sort');
      return ['added', 'year', 'rating'].includes(key) ? key : 'title';
    },
    sorted(items) {
      const key = this.order();
      // The NMJ catalog already supplies title order. Keep it as the tie-breaker.
      if (key === 'title') return items;
      if (key === 'added')
        return items.slice().sort((a, b) => String(b.added || '').localeCompare(String(a.added || '')));
      return items.slice().sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0));
    },
    resumeKey(title, v) {
      return 'ms.' + this.watchKey(title, v);
    },
    resume(title, v, duration = Infinity) {
      const ms = Number(this.read(this.resumeKey(title, v)));
      return Number.isSafeInteger(ms) && ms >= 5000 && ms <= duration - 3000 ? ms : 0;
    },
    saveProgress(save, title, v, ms, duration) {
      if (!Number.isFinite(ms) || ms < 5000 || !Number.isFinite(duration) || duration <= 0) return;
      save(this.resumeKey(title, v), String(ms <= duration - 3000 ? Math.floor(ms) : 0));
    },
    resumeLabel(title, v) {
      const ms = this.resume(title, v);
      return ms ? ui.text('resume') + ' ' + this.clock(ms) : '';
    },
    clock(ms) {
      const seconds = Math.floor(ms / 1000), two = (n) => String(n).padStart(2, '0');
      return Math.floor(seconds / 3600) + ':' + two(Math.floor(seconds / 60) % 60) + ':' + two(seconds % 60);
    },
    filter(items, type, genre, query) {
      const needle = fold(query);
      return items.filter(
        (t) =>
          (type === 'fav' ? this.favorite(t.id) : !type || type === 'all' || t.type === String(type)) &&
          (!genre || genres(t).some((g) => ui.genre(g).toLowerCase() === ui.genre(genre).toLowerCase())) &&
          (!needle || fold([t.title, t.genre, ui.genres(t.genre), t.year].join(' ')).includes(needle)),
      );
    },
    read(key) {
      const k = prefix + key;
      if (memory.has(k)) return memory.get(k);
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    save(key, value) {
      const ok = write(key, value);
      if (isShared(key)) {
        sync.dirty[key] = Date.now();
        sync.at[key] = Date.now() + sync.offset;
        keepSync();
        // Positions change all the time during playback. Closing the player sends them at once.
        plan(/^(ms|book)\./.test(key) ? 30000 : 1500);
      }
      return ok;
    },
    // Viewing history from Plex: [key, value, time]. The later change wins, as between the devices.
    adopt(entries) {
      let news = false;
      for (const [key, value, time] of entries) {
        const at = Math.min(time, Date.now() + sync.offset);
        if (at <= (sync.at[key] || 0)) continue;
        write(key, value);
        sync.at[key] = at;
        sync.dirty[key] = at - sync.offset;
        news = true;
      }
      if (!news) return;
      keepSync();
      plan(1500);
    },
    watchKey(title, v) {
      return ['seen', title, v.season, v.episode, v.id].join('.');
    },
  };
})();
