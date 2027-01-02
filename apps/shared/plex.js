// The second source: the user's own Plex Media Server on the same network. Signing in happens on Plex's
// code page, so no password is seen here. The key stays on this device and goes only to plex.tv and that server.
const plex = (() => {
  const store = 'filmora.plex', cloud = 'https://plex.tv/api/v2';
  // Above every NMJ number, so favourites, marks and resume points work as for any other title.
  // shortcut: one Plex server. Another server would reuse these numbers; then the server must be part of the key.
  const shift = 1e9;
  let session = {}, titles = null;
  try { session = JSON.parse(localStorage.getItem(store)) || {}; } catch {}
  function keep() {
    try { localStorage.setItem(store, JSON.stringify(session)); } catch {}
  }
  if (!session.client) {
    session.client = Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, '0')).join('');
    keep();
  }
  const problem = (key, status) => Object.assign(Error(ui.text(key)), { plex: true, status });
  function ask(url, token, { method = 'GET', wait = 20000, text = false } = {}) {
    return new Promise((resolve, reject) => {
      const r = new XMLHttpRequest();
      r.open(method, url);
      r.timeout = wait;
      r.setRequestHeader('Accept', text ? '*/*' : 'application/json');
      r.setRequestHeader('X-Plex-Client-Identifier', session.client);
      r.setRequestHeader('X-Plex-Product', 'Filmora');
      r.setRequestHeader('X-Plex-Device-Name', 'Filmora');
      if (token) r.setRequestHeader('X-Plex-Token', token);
      r.onerror = r.ontimeout = () => reject(problem('plexOffline'));
      r.onload = () => {
        if (r.status < 200 || r.status > 299) return reject(problem('plexOffline', r.status));
        try { resolve(text ? r.responseText : JSON.parse(r.responseText || '{}')); }
        catch { reject(problem('plexOffline')); }
      };
      r.send();
    });
  }
  const list = (reply) => (reply.MediaContainer || {}).Metadata || [];
  const get = (path) => ask(session.uri + path, session.access);
  const address = (path, query = '') =>
    session.uri + path + '?' + query + 'X-Plex-Token=' + encodeURIComponent(session.access);
  const picture = (path, width, height) => path ?
    address('/photo/:/transcode', `width=${width}&height=${height}&minSize=1&upscale=0&url=${encodeURIComponent(path)}&`) : '';
  const quickest = (jobs) => new Promise((resolve, reject) => {
    let left = jobs.length;
    if (!left) reject(problem('plexOffline'));
    jobs.forEach((job) => job.then(resolve, (e) => --left || reject(e)));
  });
  const sections = (uri, access) =>
    ask(uri + '/library/sections', access, { wait: 6000 }).then((reply) => ({ uri, access, reply }));
  const isLan = (ip) => /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(ip);
  // The last address first. If the server has moved, plex.tv knows where it is now.
  async function reach() {
    if (session.uri) {
      try { return (await sections(session.uri, session.access)).reply; } catch {}
    }
    const servers = (await ask(cloud + '/resources?includeHttps=1', session.token))
      .filter((d) => String(d.provides).split(',').includes('server') && d.accessToken)
      .sort((a, b) => Number(b.owned) - Number(a.owned));
    if (!servers.length) throw problem('plexNoServer');
    for (const server of servers) {
      const near = (server.connections || []).filter((c) => !c.relay && isLan(c.address));
      // Plain HTTP as for the Popcorn. A server that insists on encryption is reached by its own name.
      for (const uris of [near.map((c) => `http://${c.address}:${c.port}`), near.map((c) => c.uri).filter((u) => /^https:/.test(u))]) {
        try {
          const found = await quickest(Array.from(new Set(uris), (uri) => sections(uri, server.accessToken)));
          Object.assign(session, { uri: found.uri, access: found.access });
          keep();
          return found.reply;
        } catch {}
      }
    }
    throw problem('plexOffline');
  }
  function toTitle(m, type) {
    const added = m.addedAt ? new Date(m.addedAt * 1000).toISOString().slice(0, 19).replace('T', ' ') : '';
    return {
      id: shift + Number(m.ratingKey), type, title: clean(m.title), year: String(m.year || ''), added,
      rating: Number(m.rating || m.audienceRating) || 0, genre: (m.Genre || []).map((g) => g.tag).join(', '),
      playable: type === '2' ? Number(m.leafCount) || 0 : 1, plex: true,
      poster: !!m.thumb, posterUrl: picture(m.thumb, 480, 720), wallpaper: !!m.art, wallpaperUrl: picture(m.art, 1920, 1080),
    };
  }
  async function load() {
    titles = null;
    if (!session.token) return;
    try {
      const shelves = ((await reach()).MediaContainer.Directory || []).filter((d) => ['movie', 'show'].includes(d.type));
      const found = await Promise.all(shelves.map(async (d) => {
        const type = d.type === 'show' ? '2' : '1';
        return list(await get(`/library/sections/${d.key}/all?type=${type}`)).map((m) => toTitle(m, type));
      }));
      titles = [].concat(...found).filter((t) => Number.isSafeInteger(t.id) && t.playable > 0);
    } catch (e) {
      // The permission was withdrawn on the Plex site, so it has to be asked for again.
      if (e.status === 401) forget();
      throw e;
    }
  }
  const missing = (flag) => [false, 0, '0'].includes(flag);
  function toVideos(m, show) {
    const parts = [].concat(...(m.Media || []).map((media) => (media.Part || []).map((part) => ({ media, part }))));
    // Another version of an episode would look like one more episode.
    return (show ? parts.slice(0, 1) : parts).map(({ media, part }) => ({
      id: shift + Number(part.id), plex: String(m.ratingKey), url: address(part.key),
      season: show ? Number(m.parentIndex) || 0 : 0, episode: show ? Number(m.index) || 0 : 0,
      title: !show && parts.length > 1 ? String(part.file || m.title).split(/[\\/]/).pop() : clean(m.title),
      format: String(part.container || media.container || ''), codec: String(media.videoCodec || '').toUpperCase(),
      seconds: Math.round((part.duration || media.duration || 0) / 1000),
      resolution: media.width ? media.width + 'x' + media.height : '',
      available: !missing(part.exists) && !missing(part.accessible),
    }));
  }
  async function title(id) {
    const path = '/library/metadata/' + (id - shift);
    const m = list(await get(path + '?checkFiles=1'))[0];
    if (!m) throw problem('plexOffline');
    const show = m.type === 'show';
    const rows = show ? list(await get(path + '/allLeaves?checkFiles=1')) : [m];
    const videos = [], history = [];
    for (const row of rows) {
      const own = toVideos(row, show), at = (row.lastViewedAt || 0) * 1000 || 1;
      videos.push(...own);
      // Plex keeps one state for all files of a film. It belongs to the first one here.
      if (!own.length || !(row.viewOffset || row.viewCount)) continue;
      history.push([catalog.resumeKey(id, own[0]), String(row.viewOffset || 0), at]);
      if (row.viewCount) history.push([catalog.watchKey(id, own[0]), 'yes', at]);
    }
    if (!videos.some((v) => v.available)) throw problem('plexFilesMissing');
    catalog.adopt(history);
    return { ...toTitle(m, show ? '2' : '1'), summary: m.summary || '', people: (m.Role || []).map((r) => r.tag), videos };
  }
  // The same answer as from the Popcorn, with an address for each file.
  async function subtitles(v) {
    const m = list(await get('/library/metadata/' + v.plex))[0] || {};
    const parts = [].concat(...(m.Media || []).map((x) => x.Part || []));
    const part = parts.find((p) => shift + Number(p.id) === v.id) || {};
    return {
      subtitles: (part.Stream || [])
        .filter((s) => s.streamType === 3 && s.key && ['srt', 'vtt', 'webvtt'].includes(s.codec))
        .map((s) => ({
          id: Number(s.id), lang: s.languageTag || s.languageCode || '', forced: !!s.forced,
          label: s.displayTitle || s.language || '', url: address(s.key, 'encoding=utf-8&'),
        })),
    };
  }
  // Browsers read WebVTT only.
  async function vtt(url) {
    const text = (await ask(url, '', { text: true })).replace(/^\uFEFF/, '').replace(/\r/g, '');
    return 'data:text/vtt;charset=utf-8,' + encodeURIComponent(/^WEBVTT/.test(text) ? text :
      'WEBVTT\n\n' + text.replace(/(\d\d:\d\d:\d\d),(\d{3})/g, '$1.$2'));
  }
  // "Star Wars: Episode VIII - The Last Jedi" and "Star Wars: The Last Jedi" end with the same name.
  const word = (text) => fold(text).replace(/\(\d{4}\)$/, '').replace(/[^\p{L}\p{N}]/gu, '');
  const names = (t) => [word(t.title), word(t.title.split(/: | [-–] /).pop())];
  function same(a, b) {
    if (a.type !== b.type || (a.year && b.year && Math.abs(a.year - b.year) > 1)) return false;
    const [one, two] = [names(a), names(b)];
    return one[0] === two[0] || (!!a.year && !!b.year && one[1].length > 5 && one[1] === two[1]);
  }
  // What the Popcorn has is played from there, because the computer with Plex may be off.
  const merge = (own) => own.concat(titles.filter((t) => !own.some((x) => same(x, t) && (t.type === '1' || x.playable >= t.playable))));
  const sources = ['all', 'popcorn', 'plex'];
  function source() {
    const value = catalog.read('source');
    return titles && sources.includes(value) ? value : 'all';
  }
  function choose(own) {
    if (!titles || source() === 'popcorn') return own;
    return (source() === 'plex' ? titles.slice() : merge(own)).sort((a, b) => a.title.localeCompare(b.title, ui.code));
  }
  function forget() {
    session = { client: session.client };
    titles = null;
    keep();
  }
  function connect(trigger, done) {
    if ($('remove-layer')) return;
    const info = make('p', '', ui.text('plexPreparing')), code = make('strong', 'plex-code', '');
    info.setAttribute('aria-live', 'polite');
    const dialog = confirmBox(ui.text('plexConnect'), trigger, done, info, code);
    const open = () => dialog.layer.isConnected;
    const say = (text) => {
      code.textContent = '';
      dialog.message('Plex', info, text);
    };
    dialog.yes.hidden = true;
    dialog.layer.classList.add('safe');
    (async () => {
      const pin = await ask(cloud + '/pins', '', { method: 'POST' });
      if (!open()) return;
      info.textContent = ui.text('plexLinkHelp');
      code.textContent = pin.code;
      for (const until = Date.now() + (pin.expiresIn || 900) * 1000; Date.now() < until;) {
        await new Promise((ok) => setTimeout(ok, 2500));
        if (!open()) return;
        const { authToken } = await ask(cloud + '/pins/' + pin.id, '').catch(() => ({}));
        if (!open()) return;
        if (!authToken) continue;
        code.textContent = '';
        info.textContent = ui.text('plexLoading');
        session.token = authToken;
        keep();
        await load();
        dialog.finished = true;
        return open() ? say(ui.text('plexConnected', titles.length)) : done();
      }
      throw problem('plexExpired');
    })().catch((e) => {
      if (open()) say(e.plex ? e.message : ui.text('plexOffline'));
    });
  }
  function disconnect() {
    ask(cloud + '/users/signout', session.token, { method: 'DELETE' }).catch(() => {});
    forget();
  }
  return {
    load, title, subtitles, vtt, choose, connect, disconnect, source, sources,
    owns: (id) => id >= shift,
    get linked() { return !!session.token; },
    get ready() { return !!titles; },
    name: (id) => ui.text({ all: 'sourceAll', popcorn: 'sourcePopcorn', plex: 'sourcePlex' }[id]),
  };
})();
