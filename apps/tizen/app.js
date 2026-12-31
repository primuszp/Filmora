'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const base = '{{JUKEBOX_URL}}';
  const api = window.webapis && window.webapis.avplay;
  let titles = [],
    list = [],
    videos = [],
    mode = 'loading',
    tab = 0,
    idx = 0,
    ep = 0,
    req = 0,
    playing = null;
  let noticeTimer,
    hudTimer,
    loadTimer,
    ready = false,
    paused = false,
    control = 0,
    speed = 1,
    maxSpeed = 4,
    position = 0,
    duration = 0;
  let audio = [],
    subs = [],
    ai = -1,
    si = -1,
    seekBusy = false;
  const make = (tag, cls, text) => {
    let n = document.createElement(tag);
    n.className = cls || '';
    if (text != null) n.textContent = text;
    return n;
  };
  function btn(cls, label, click) {
    let b = make('button', cls, label);
    b.onclick = click;
    return b;
  }
  function note(msg, ms = 3800) {
    clearTimeout(noticeTimer);
    $('notice').hidden = !msg;
    $('notice').textContent = msg;
    if (msg && ms) noticeTimer = setTimeout(() => note(''), ms);
  }
  function hint(msg) {
    $('hint').textContent = msg;
  }
  function json(path) {
    return new Promise((ok, fail) => {
      let r = new XMLHttpRequest();
      r.open('GET', base + path);
      r.timeout = 9500;
      r.onerror = r.ontimeout = () => fail(Error('A Popcorn nem válaszol.'));
      r.onload = () => {
        try {
          if (r.status !== 200) throw Error('HTTP ' + r.status);
          ok(JSON.parse(r.responseText));
        } catch (e) {
          fail(e);
        }
      };
      r.send();
    });
  }
  let queue = [],
    pending = 0;
  function pump() {
    while (pending < 3 && queue.length) {
      let { c, id } = queue.shift();
      if (!c.isConnected) continue;
      pending++;
      let im = make('img');
      im.alt = '';
      let done = false;
      function end(ok) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        pending--;
        if (c.isConnected && ok) c.appendChild(im);
        pump();
      }
      let timer = setTimeout(() => end(false), 11000);
      im.onload = () => end(true);
      im.onerror = () => end(false);
      im.src = base + '/poster/' + id + '?large=2';
    }
  }
  function clean(t) {
    return String(t || '')
      .replace(/&apos;|&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&nbsp;/g, ' ')
      .replace(/<[^>]*>/g, '')
      .trim();
  }
  /* FILMORA_SHARED */
  const openMusic = musicRoom(base, true);
  function scene(id) {
    return 'scene-' + catalog.artwork(id) + '.jpg';
  }
  function cover(x, detail = false) {
    let c = make('div', 'cover', x.title.slice(0, 1));
    if (detail && x.poster) {
      let im = make('img');
      im.alt = '';
      im.src = base + '/poster/' + Number(x.id) + '?large=2';
      c.appendChild(im);
    } else if (x.poster) {
      queue.push({ c, id: Number(x.id) });
      setTimeout(pump, 0);
    } else if (catalog.artwork(x.id) != null) {
      c.classList.add('custom');
      c.dataset.title = clean(x.title);
      let img = make('img');
      img.alt = '';
      img.src = scene(x.id);
      c.appendChild(img);
    }
    return c;
  }
  function showPage(x) {
    const hero = $('scenery'),
      lib = $('library');
    lib.classList.toggle('showing', !!x);
    hero.hidden = !x;
    hero.style.backgroundImage = '';
    if (!x) return;
    const path = x.wallpaper
      ? base + '/wallpaper/' + Number(x.id)
      : catalog.artwork(x.id) != null
        ? scene(x.id)
        : x.poster
          ? base + '/poster/' + Number(x.id) + '?large=2'
          : '';
    if (path) hero.style.backgroundImage = 'url("' + path + '")';
  }
  let genre = '',
    query = '',
    draft = '';
  const categories = ['Minden', 'Filmek', 'Sorozatok', 'Kedvencek'];
  function selection() {
    return tab === 3 ? 'fav' : tab;
  }
  function tabs() {
    const bar = $('filters');
    bar.textContent = '';
    categories.forEach((label, i) => {
      const b = btn(i === tab ? 'chosen' : '', label, () => filter(i));
      b.setAttribute('aria-pressed', String(i === tab));
      bar.appendChild(b);
    });
    function tool(id, text, active) {
      const b = btn(active ? 'chosen' : '', text, () => browse(id));
      b.id = id;
      if (id === 'find') b.prepend($('search-icon').content.firstElementChild.cloneNode(true));
      bar.appendChild(b);
    }
    const music = btn('music-entry','♫ Zenék', openMusic);
    music.id = 'music-open';
    bar.appendChild(music);
    const sortNames = { title: 'Cím A–Z', year: 'Év ↓', rating: 'Értékelés ↓' };
    const order = catalog.order();
    const sort = btn('', sortNames[order], () => {
      saveState('sort', { title: 'year', year: 'rating', rating: 'title' }[order]);
      filter(tab);
      focusTab();
      $('sort').focus();
      hint('OK  Rendezés váltása      •      ↓  Filmek');
    });
    sort.id = 'sort';
    bar.appendChild(sort);
    tool('genres', genre || 'Műfajok', genre);
    tool('find', query ? '„' + query + '”' : 'Keresés', query);
  }
  function filter(i) {
    tab = i;
    idx = 0;
    list = catalog.sorted(catalog.filter(titles, selection(), genre, query));
    tabs();
    grid();
  }
  function browse(id) {
    mode = id;
    draft = query;
    $('browse').hidden = false;
    $('browse-title').textContent = id === 'find' ? 'Keresés' : 'Műfajok';
    const pad = $('pad');
    pad.textContent = '';
    pad.className = id;
    $('query').hidden = id !== 'find';
    $('browse-info').textContent =
      categories[tab] +
      (id === 'find' ? (genre ? '  /  ' + genre : '') : query ? '  /  „' + query + '”' : '');
    function add(label, fn, name) {
      const b = btn('', label, fn);
      if (name) b.id = name;
      pad.appendChild(b);
      return b;
    }
    if (id === 'find') {
      for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890') add(ch, () => edit(draft + ch));
      add('Szóköz', () => edit(draft + ' '));
      add('⌫ Vissza', () => edit(draft.slice(0, -1)));
      add('Törlés', () => edit(''), 'clear-search');
      add(
        'Találatok',
        () => {
          query = draft.trim();
          applyBrowse();
        },
        'apply-search',
      );
      edit(draft);
    } else {
      const eligible = catalog.filter(titles, selection(), '', query);
      for (const name of ['', ...catalog.genres(eligible)]) {
        const n = catalog.filter(eligible, 0, name, '').length;
        const b = add(name || 'Minden műfaj', () => {
          genre = name;
          applyBrowse();
        });
        b.appendChild(make('small', '', n));
        b.dataset.genre = name;
        b.setAttribute('aria-pressed', String(genre === name));
      }
    }
    (pad.querySelector('[aria-pressed=true]') || pad.firstChild).focus();
  }
  function edit(value) {
    draft = value.slice(0, 48);
    $('query').textContent = draft || 'Cím, műfaj vagy évszám';
    $('query').classList.toggle('empty', !draft);
    $('apply-search').textContent =
      'Találatok (' + catalog.filter(titles, selection(), genre, draft).length + ')';
  }
  function applyBrowse() {
    $('browse').hidden = true;
    filter(tab);
  }
  function browseKey(e) {
    const k = e.keyCode;
    if ([27, 10009].includes(k) || (k === 8 && (mode !== 'find' || !draft))) {
      $('browse').hidden = true;
      $(mode).focus();
      mode = 'tabs';
      return;
    }
    if (mode === 'find') {
      if (k === 8) {
        edit(draft.slice(0, -1));
        return;
      }
      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        edit(draft + e.key.toLocaleUpperCase('hu'));
        return;
      }
    }
    const cells = Array.from($('pad').children);
    const i = cells.indexOf(document.activeElement);
    if (k === 13) {
      if (i >= 0) cells[i].click();
      return;
    }
    if (![37, 38, 39, 40].includes(k)) return;
    const cols = mode === 'find' ? 9 : 3;
    const row = Math.floor(Math.max(i, 0) / cols),
      col = Math.max(i, 0) % cols;
    const rows = Math.ceil(cells.length / cols);
    const next = (row + (k === 38 ? -1 : k === 40 ? 1 : 0) + rows) % rows;
    const width = Math.min(cols, cells.length - next * cols);
    const x = next === row ? (col + (k === 37 ? -1 : 1) + width) % width : Math.min(col, width - 1);
    const target = cells[next * cols + x];
    target.focus();
    target.scrollIntoView({ block: 'nearest' });
  }
  function grid() {
    queue = [];
    showPage(null);
    mode = 'grid';
    $('library').hidden = false;
    $('details').hidden = true;
    $('shelf').hidden = false;
    let start = Math.floor(idx / 12) * 12;
    let root = $('shelf');
    root.textContent = '';
    list.slice(start, start + 12).forEach((x, j) => {
      let b = btn('card', '', () => {
        idx = start + j;
        openTitle();
      });
      b.appendChild(cover(x));
      const label = make('div', 'label', x.title);
      if (catalog.favorite(x.id)) label.prepend(make('span', 'heart', '♥ '));
      b.appendChild(label);
      b.appendChild(
        make(
          'div',
          'meta',
          [x.type === '2' ? 'Sorozat' : x.year, x.rating ? '★ ' + Number(x.rating).toFixed(1) : '']
            .filter(Boolean)
            .join('   ·   '),
        ),
      );
      root.appendChild(b);
    });
    $('count').textContent =
      list.length +
      ' cím   ·   ' +
      (1 + Math.floor(idx / 12)) +
      ' / ' +
      Math.max(1, Math.ceil(list.length / 12));
    hint(
      'Nyilak  Mozgás      •      OK  Adatlap      •      ↑  Keresés és műfajok      •      Vissza  Kilépés',
    );
    if (list.length) root.children[idx - start].focus();
    else {
      root.appendChild(
        make(
          'div',
          'no-results',
          'Nincs találat. Módosítsd a szűrőket, vagy nyomd meg a Vissza gombot.',
        ),
      );
      focusTab();
    }
  }
  function focusTab() {
    mode = 'tabs';
    $('filters').children[tab].focus();
    hint(
      '← →  Kategória      •      OK  Kiválasztás      •      ↓  Filmek      •      Vissza  Szűrés törlése',
    );
  }
  function load() {
    mode = 'loading';
    let token = ++req;
    note('Filmek betöltése…', 0);
    json('/api/catalog')
      .then((data) => {
        if (token !== req) return;
        titles = catalog.load(data);
        if (!titles.length) throw Error('Üres katalógus.');
        note('');
        filter(0);
      })
      .catch((e) => {
        if (token !== req) return;
        mode = 'retry';
        note(e.message + '   OK  Újrapróbálás', 0);
        hint('Filmora   ·   ' + base + '      •      Vissza  Kilépés');
      });
  }
  function openTitle() {
    let token = ++req;
    mode = 'loading';
    note('Adatlap betöltése…', 0);
    json('/api/title/' + Number(list[idx].id))
      .then((x) => {
        if (token !== req) return;
        videos = catalog.videos(x);
        ep = 0;
        if (!videos.length) {
          showPage(null);
          load();
          return;
        }
        note('');
        mode = 'detail';
        $('shelf').hidden = true;
        queue = [];
        let d = $('details');
        d.hidden = false;
        d.textContent = '';
        showPage(x);
        x.title = clean(x.title);
        d.className = x.type === '2' || videos.length > 1 ? 'series' : 'single';
        d.appendChild(cover(x, true));
        let col = make('div');
        col.style.minWidth = '0';
        d.appendChild(col);
        col.appendChild(make('h1', x.title.length > 35 ? 'ell long' : 'ell', x.title));
        let meta = [
          x.type === '2' ? 'SOROZAT' : 'FILM',
          x.year,
          x.genre,
          Number(x.rating) > 0 ? '★ ' + Number(x.rating).toFixed(1) : '',
          videos.length > 1 ? videos.length + ' rész' : '',
        ];
        col.appendChild(make('div', 'meta', meta.filter(Boolean).join('   ·   ')));
        if (x.summary) col.appendChild(make('p', 'summary', clean(x.summary)));
        if (x.people && x.people.length)
          col.appendChild(make('div', 'cast ell', x.people.slice(0, 4).map(clean).join('   •   ')));
        const favorite = btn('', '', () => {
          const on = catalog.favorite(x.id);
          saveState('fav.' + x.id, on ? 'no' : 'yes');
          showFavorite();
        });
        function showFavorite() {
          const on = catalog.favorite(x.id);
          favorite.textContent = on ? '♥  Kedvenc' : '♡  Kedvencekhez';
          favorite.setAttribute('aria-pressed', String(on));
        }
        favorite.id = 'favorite';
        showFavorite();
        d.appendChild(favorite);
        if (x.type === '1' && x.canDelete) {
          const remove = btn('', 'Törlés', () => confirmRemoval(x, base, remove, () => {
            grid();
            load();
          }));
          remove.id = 'remove-film';
          d.appendChild(remove);
        }
        prepareList(x, col);
      })
      .catch(() => {
        if (token === req) {
          grid();
          note('Az adatlap nem tölthető be.');
        }
      });
  }
  let seasons = [],
    seasonIndex = 0,
    allEpisodes = [],
    part = 'row',
    titleId = 0,
    isSeries = false;
  const readState = catalog.read;
  let storageOk = true;
  function saveState(key, value) {
    if (!catalog.save(key, value) && storageOk) {
      storageOk = false;
      note('A jelölések csak ebben a munkamenetben maradnak meg.');
    }
  }
  function watchKey(v) {
    return catalog.watchKey(titleId, v);
  }
  function seen(v) {
    return readState(watchKey(v)) === 'yes';
  }
  function toggle(i) {
    ep = i;
    const v = videos[i];
    saveState(catalog.resumeKey(titleId, v), '0');
    saveState(watchKey(v), seen(v) ? 'no' : 'yes');
    part = 'mark';
    episodes();
  }
  function seasonLabel(n) {
    return n ? n + '. évad' : 'Különkiadások';
  }
  function chooseSeason(i, focus) {
    seasonIndex = i;
    part = focus;
    videos = isSeries ? allEpisodes.filter((v) => Number(v.season) === seasons[i]) : allEpisodes;
    ep = Math.max(
      0,
      videos.findIndex((v) => !seen(v)),
    );
    if (isSeries) saveState('season.' + titleId, String(seasons[i]));
    episodes();
  }
  function prepareList(x, col) {
    titleId = x.id;
    isSeries = x.type === '2';
    allEpisodes = videos;
    seasons = Array.from(new Set(videos.map((v) => Number(v.season) || 0))).sort((a, b) => a - b);
    if (isSeries) {
      const nav = make('div');
      nav.id = 'seasons';
      nav.setAttribute('role', 'tablist');
      nav.setAttribute('aria-label', 'Évadok');
      col.appendChild(nav);
    }
    const rows = make('div');
    rows.id = 'eps';
    col.appendChild(rows);
    let last = readState('season.' + titleId);
    let i = last === null ? -1 : seasons.indexOf(Number(last));
    if (i < 0) {
      i = seasons.findIndex((s) => s > 0);
      if (i < 0) i = 0;
    }
    chooseSeason(i, seasons.length > 1 && isSeries ? 'tab' : 'row');
  }
  function episodes() {
    let root = $('eps');
    root.textContent = '';
    const start = Math.floor(ep / 4) * 4;
    if (isSeries) {
      let nav = $('seasons');
      nav.textContent = '';
      const left = Math.max(0, Math.min(seasonIndex - 2, seasons.length - 5));
      if (left > 0) nav.appendChild(make('span', 'arrow', '‹'));
      seasons.slice(left, left + 5).forEach((n, j) => {
        const i = left + j,
          b = btn(i === seasonIndex ? 'current' : '', seasonLabel(n), () => chooseSeason(i, 'row'));
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(i === seasonIndex));
        nav.appendChild(b);
      });
      if (left + 5 < seasons.length) nav.appendChild(make('span', 'arrow', '›'));
      nav.appendChild(
        make('span', 'ratio', videos.filter(seen).length + ' / ' + videos.length + ' megnézve'),
      );
    }
    videos.slice(start, start + 4).forEach((v, j) => {
      let i = start + j,
        watched = seen(v),
        row = make('div', 'episode-row' + (watched ? ' seen' : ''));
      let name = clean(v.title),
        same = name === clean(list[idx].title);
      let label = isSeries
        ? (v.episode ? v.episode + '. rész' : 'Különkiadás') + (same ? '' : '   ·   ' + name)
        : videos.length === 1
          ? 'Lejátszás'
          : name;
      let b = btn('episode', '', () => {
        ep = i;
        part = 'row';
        play();
      });
      b.appendChild(make('span', 'ell', '▶   ' + label));
      b.appendChild(
        make(
          'small',
          '',
          catalog.resumeLabel(titleId, v) ||
            [(v.format || '').toUpperCase(), v.codec].filter(Boolean).join('   '),
        ),
      );
      row.appendChild(b);
      let w = btn('mark', watched ? '✓  Megnézve' : '○  Jelölés', () => toggle(i));
      w.setAttribute('aria-pressed', String(watched));
      w.setAttribute('aria-label', watched ? 'Megnézett jelölés törlése' : 'Megjelölés megnézettként');
      row.appendChild(w);
      root.appendChild(row);
    });
    if (part === 'tab') $('seasons').querySelector('.current').focus();
    else root.children[ep - start].children[part === 'mark' ? 1 : 0].focus();
    let head = isSeries
      ? seasonLabel(seasons[seasonIndex]) +
        '   ·   ' +
        (ep + 1) +
        ' / ' +
        videos.length +
        '      •      '
      : '';
    if (part === 'tab')
      hint(
        '↑  Kedvencek      •      ← →  Évad      •      OK vagy ↓  Epizódok      •      Vissza  Katalógus',
      );
    else if (part === 'mark')
      hint(
        head +
          'OK  ' +
          (seen(videos[ep]) ? 'Jelölés törlése' : 'Megjelölés megnézettként') +
          '      •      ←  Lejátszás',
      );
    else
      hint(
        head +
          (isSeries ? '↑ ↓  Epizódok      •      ' : '↑  Kedvencek      •      ') +
          'OK  Lejátszás      •      →  Jelölés      •      Vissza  ' +
          (isSeries && seasons.length > 1 ? 'Évadok' : 'Katalógus'),
      );
  }
  function detailKey(k) {
    if (part === 'favorite' || part === 'remove') {
      if (k === 37 && $('remove-film')) {
        part = 'remove';
        $('remove-film').focus();
        hint('OK  Törlés ellenőrzése      •      →  Kedvencek      •      ↓  Vissza');
      }
      if (k === 39) {
        part = 'favorite';
        $('favorite').focus();
      }
      if (k === 13) $(part === 'remove' ? 'remove-film' : 'favorite').click();
      if (k === 40) {
        part = isSeries ? 'tab' : 'row';
        episodes();
      }
      return;
    }
    if (k === 38 && (part === 'tab' || (!isSeries && ep === 0))) {
      part = 'favorite';
      $('favorite').focus();
      hint(($('remove-film') ? '←  Film törlése      •      ' : '') + 'OK  Kedvenc jelölése vagy törlése      •      ↓  Vissza a listához');
      return;
    }
    if (part === 'tab') {
      if (k === 37 || k === 39)
        chooseSeason(
          Math.max(0, Math.min(seasons.length - 1, seasonIndex + (k === 37 ? -1 : 1))),
          'tab',
        );
      if (k === 13 || k === 40) {
        part = 'row';
        episodes();
      }
      return;
    }
    if (k === 13) {
      if (part === 'mark') toggle(ep);
      else play();
      return;
    }
    if (k === 39) part = 'mark';
    else if (k === 37) part = 'row';
    else if (k === 38 && ep === 0 && isSeries) part = 'tab';
    else if (k === 38 || k === 40)
      ep = Math.min(videos.length - 1, Math.max(0, ep + (k === 38 ? -1 : 1)));
    else if (k === 412 || k === 417)
      ep = Math.min(videos.length - 1, Math.max(0, ep + (k === 412 ? -4 : 4)));
    else return;
    episodes();
  }
  let picker = '',
    cursor = 0,
    cues = [],
    subToken = 0,
    subManual = false,
    extLoaded = false;
  function info(t) {
    let x = t.extra_info || {};
    try {
      if (typeof x === 'string') x = JSON.parse(x);
    } catch (e) {
      x = {};
    }
    x = x || {};
    let code = String(x.language || x.track_lang || x.lang || '')
      .trim()
      .toLowerCase()
      .split(/[-_]/)[0];
    let lang =
      {
        hun: 'Magyar',
        hu: 'Magyar',
        magyar: 'Magyar',
        hungarian: 'Magyar',
        eng: 'Angol',
        en: 'Angol',
        ger: 'Német',
        deu: 'Német',
        de: 'Német',
        fra: 'Francia',
        fre: 'Francia',
        fr: 'Francia',
        esp: 'Spanyol',
        spa: 'Spanyol',
        es: 'Spanyol',
        ita: 'Olasz',
        it: 'Olasz',
        rus: 'Orosz',
        ru: 'Orosz',
        jpn: 'Japán',
        ja: 'Japán',
        und: 'Ismeretlen',
      }[code] ||
      code.toUpperCase() ||
      'Ismeretlen';
    let forced =
      [true, 1, '1', 'true'].includes(x.forced) ||
      [true, 1, '1', 'true'].includes(x.is_forced) ||
      /\bforced\b|kényszerített/i.test((x.title || '') + ' ' + (x.label || ''));
    return {
      i: t.index,
      hu: lang === 'Magyar',
      forced,
      label: [lang, forced ? 'kényszerített' : '', x.fourCC || ''].filter(Boolean).join(' · '),
    };
  }
  function selectAudio(n) {
    if (!audio[n]) return;
    try {
      api.setSelectTrack('AUDIO', audio[n].i);
      ai = n;
    } catch (e) {
      note('Ezt a hangsávot a tévé nem tudja kiválasztani.');
    }
  }
  function cueTime(s) {
    return (
      s
        .replace(',', '.')
        .split(':')
        .reduce((n, x) => 60 * n + Number(x), 0) * 1000
    );
  }
  function parseVtt(text) {
    let rows = [];
    text
      .replace(/\r/g, '')
      .split(/\n[ \t]*\n+/)
      .forEach((block) => {
        let lines = block.split('\n'),
          j = lines.findIndex((x) => x.includes('-->'));
        if (j < 0) return;
        let m = lines[j].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/);
        if (!m) return;
        let a = cueTime(m[1]),
          b = cueTime(m[2]),
          s = clean(lines.slice(j + 1).join('\n')).replace(/\{\\[^}]*\}/g, '');
        if (b > a && s) rows.push({ a, b, s });
      });
    return rows.sort((a, b) => a.a - b.a);
  }
  function caption() {
    let l = 0,
      r = cues.length;
    while (l < r) {
      let m = (l + r) >> 1;
      if (cues[m].a <= position) l = m + 1;
      else r = m;
    }
    let c = cues[l - 1],
      s = c && position < c.b ? c.s : '',
      el = $('caption');
    if (el.textContent !== s) el.textContent = s;
    el.hidden = !s;
  }
  function selectSub(n, manual = true) {
    if (manual) subManual = true;
    const token = ++subToken,
      track = subs[n];
    if (track && track.url) {
      let r = new XMLHttpRequest();
      r.open('GET', track.url);
      r.timeout = 7500;
      r.onerror = r.ontimeout = () => {
        if (token === subToken) note('A külső felirat betöltése nem sikerült.');
      };
      r.onload = () => {
        if (token !== subToken || !ready) return;
        const parsed = r.status === 200 ? parseVtt(r.responseText) : [];
        if (!parsed.length) {
          r.onerror();
          return;
        }
        try {
          api.setSilentSubtitle(true);
        } catch (e) {
          if (subs.some((x) => !x.url)) {
            note('A beágyazott felirat kikapcsolása nem sikerült.');
            return;
          }
        }
        cues = parsed;
        si = n;
        caption();
        if (!picker) hud();
      };
      r.send();
      return;
    }
    try {
      if (track) api.setSelectTrack('TEXT', track.i);
      api.setSilentSubtitle(!track);
      si = track ? n : -1;
      cues = [];
      caption();
    } catch (e) {
      if (!track) {
        cues = [];
        caption();
        if (si >= 0 && subs[si].url) si = -1;
      }
      if (manual) note('A tévé ezen a fájlon nem engedi a feliratváltást.');
    }
  }
  function tracks() {
    let all = api.getTotalTrackInfo();
    audio = all.filter((t) => t.type === 'AUDIO').map(info);
    subs = all.filter((t) => t.type === 'TEXT').map(info);
    let current = [];
    try {
      current = api.getCurrentStreamInfo();
    } catch (e) {}
    ai = audio.findIndex((a) => current.some((t) => t.type === 'AUDIO' && t.index === a.i));
    let hu = audio.findIndex((a) => a.hu);
    if (hu !== -1 && hu !== ai) selectAudio(hu);
    selectSub(
      subs.findIndex((s) => s.hu && s.forced),
      false,
    );
  }
  function externalTracks(token) {
    const id = playing.id;
    json('/api/subtitles/' + id)
      .then((x) => {
        if (token !== req || !ready) return;
        for (let f of x.subtitles || []) {
          if (!Number.isInteger(f.id) || f.id < 0) continue;
          let t = info({ extra_info: { language: f.lang, forced: f.forced, label: f.label } });
          t.url = base + '/subtitle/' + id + '/' + f.id;
          t.label += ' · külső';
          subs.push(t);
        }
        if (!subManual && si === -1) {
          let n = subs.findIndex((s) => s.hu && s.forced && s.url);
          if (n >= 0) selectSub(n, false);
        }
      })
      .catch(() => {})
      .then(() => {
        if (token === req) {
          extLoaded = true;
          if (picker === 'sub') renderPicker();
        }
      });
  }
  function hideHud() {
    $('hud').hidden = true;
    document.body.classList.remove('controls');
  }
  function renderPicker() {
    let isAudio = picker === 'audio',
      options = isAudio ? audio : subs,
      active = isAudio ? ai : si;
    let labels = options.map((a, i) => i + 1 + '.  ' + a.label);
    if (!isAudio) labels.unshift('Felirat kikapcsolva');
    if (!labels.length) labels.push('Alapértelmezett hangsáv');
    $('pickTitle').textContent = isAudio ? 'Hangsáv' : 'Felirat';
    let box = $('choices');
    box.textContent = '';
    box.setAttribute('role', 'radiogroup');
    let first = Math.floor(cursor / 7) * 7;
    labels.slice(first, first + 7).forEach((label, j) => {
      let i = first + j,
        b = btn('', '', () => choose(i));
      b.appendChild(make('span', 'ell', label));
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(i === (isAudio ? Math.max(active, 0) : active + 1)));
      box.appendChild(b);
    });
    if (!isAudio && !subs.length)
      box.appendChild(
        make('p', 'meta', extLoaded ? 'Nincs választható felirat.' : 'Feliratok keresése…'),
      );
    $('chooser').hidden = false;
    box.children[cursor - first].focus();
  }
  function choose(i) {
    if (picker === 'audio') {
      if (audio[i] && i !== ai) selectAudio(i);
    } else selectSub(i - 1);
    dismiss();
  }
  function dismiss() {
    picker = '';
    $('chooser').hidden = true;
    if (ready) hud();
  }
  function pick(type) {
    picker = type;
    cursor = type === 'audio' ? Math.max(0, ai) : si + 1;
    clearTimeout(hudTimer);
    hideHud();
    renderPicker();
  }
  function pickerKey(k) {
    let count = picker === 'audio' ? Math.max(1, audio.length) : subs.length + 1;
    if (k === 13) {
      choose(cursor);
      return;
    }
    if (k === 37 || k === 39) {
      pick(picker === 'audio' ? 'sub' : 'audio');
      return;
    }
    if (k === 38 || k === 40) {
      cursor = (cursor + count + (k === 38 ? -1 : 1)) % count;
      renderPicker();
    }
  }
  function time(ms) {
    let n = Math.floor((ms || 0) / 1000);
    return (
      Math.floor(n / 3600) +
      ':' +
      String(Math.floor(n / 60) % 60).padStart(2, '0') +
      ':' +
      String(n % 60).padStart(2, '0')
    );
  }
  function progress() {
    $('bar').style.width = (duration ? Math.min(100, (position * 100) / duration) : 0) + '%';
    $('now').textContent = playing.title || list[idx].title;
    $('clock').textContent = time(position) + '  /  ' + time(duration);
  }
  function hud() {
    if (!ready || picker) return;
    document.body.classList.add('controls');
    clearTimeout(hudTimer);
    $('hud').hidden = false;
    progress();
    let a = $('actions');
    a.textContent = '';
    const items = [
      ['restart', 'Elölről'],
      ['back', '−30 mp'],
      ['pause', paused ? 'Folytatás' : 'Szünet'],
      ['forward', '+30 mp'],
      ['speed', speed + '×'],
      ['audio', 'Hangsáv · ' + (ai < 0 ? 'Alapértelmezett' : ai + 1 + ' ' + audio[ai].label)],
      ['sub', 'Felirat · ' + (si < 0 ? 'Ki' : si + 1 + ' ' + subs[si].label)],
      ['close', 'Bezárás'],
    ];
    items.forEach(([action, label], i) => {
      const button = btn('', label, () => act(i));
      button.dataset.action = action;
      if (action === 'pause') button.className = paused ? 'start' : 'pause';
      if (action === 'speed') {
        button.setAttribute('aria-label', 'Sebesség ' + label);
        button.classList.toggle('fast', speed !== 1);
      }
      a.appendChild(button);
    });
    a.children[control].focus();
    if (!paused && speed === 1) hudTimer = setTimeout(hideHud, 5500);
  }
  function changeSpeed(next) {
    if (speed === next) return true;
    try {
      api.setSpeed(next);
      speed = next;
      return true;
    } catch {
      if (next === 4) maxSpeed = 2;
      note('Ez a sebesség ennél a videónál nem érhető el.');
      return false;
    }
  }
  function jump(target, restart) {
    if (seekBusy || duration <= 0) return;
    if (!changeSpeed(1)) return;
    const token = req;
    seekBusy = true;
    const failed = () => {
      if (token !== req) return;
      seekBusy = false;
      note('A tekerés nem sikerült.');
    };
    try {
      api.seekTo(target, () => {
        if (token !== req || !playing) return;
        seekBusy = false;
        position = target;
        if (restart) {
          lastSaved = 0;
          saveState(catalog.resumeKey(titleId, playing), '0');
          if (paused) {
            try { api.play(); paused = false; }
            catch { note('Nyomd meg a Folytatás gombot.'); }
          }
          control = 2;
        }
        caption();
        hud();
      }, failed);
    } catch { failed(); }
  }
  function act(i) {
    if (!ready) return;
    control = i;
    const action = $('actions').children[i].dataset.action;
    try {
      if (action === 'close') return close();
      if (action === 'audio' || action === 'sub') return pick(action);
      if (action === 'pause') {
        if (paused) api.play();
        else api.pause();
        paused = !paused;
      } else if (action === 'speed' && !seekBusy) {
        changeSpeed(speed >= maxSpeed ? 1 : speed * 2);
      } else if (action === 'restart') {
        jump(0, true);
      } else if (action === 'back' || action === 'forward') {
        const next = position + (action === 'back' ? -30000 : 30000);
        jump(Math.max(0, Math.min(duration - 1000, next)), false);
      }
    } catch {
      note('A művelet nem érhető el.');
    }
    hud();
  }
  let lastSaved = 0;
  function checkpoint() {
    if (!playing || !ready || seekBusy) return;
    catalog.saveProgress(saveState, titleId, playing, position, duration);
    lastSaved = position;
  }
  function close(msg) {
    checkpoint();
    ++req;
    clearTimeout(loadTimer);
    clearTimeout(hudTimer);
    ready = false;
    playing = null;
    mode = 'detail';
    try {
      api.stop();
    } catch (e) {}
    try {
      api.close();
    } catch (e) {}
    ++subToken;
    picker = '';
    $('chooser').hidden = true;
    cues = [];
    caption();
    $('movie').hidden = true;
    hideHud();
    $('library').hidden = false;
    episodes();
    note(msg || '', 5500);
  }
  function play() {
    if (!videos[ep]) return;
    if (!api) {
      note('A Samsung AVPlay lejátszó csak a tévén érhető el.');
      return;
    }
    let token = ++req;
    subManual = extLoaded = false;
    mode = 'play';
    playing = videos[ep];
    control = 2;
    speed = 1;
    maxSpeed = 4;
    lastSaved = position = duration = 0;
    paused = ready = seekBusy = false;
    ai = si = -1;
    audio = [];
    subs = [];
    $('library').hidden = true;
    $('movie').hidden = false;
    note('Videó megnyitása…', 0);
    function fail(e) {
      if (token === req)
        close('Lejátszási hiba · ' + String((e && e.name) || e || 'ismeretlen formátum'));
    }
    loadTimer = setTimeout(() => fail('A tévé nem tudta megnyitni a videót.'), 25000);
    try {
      api.open(base + '/video/' + playing.id);
      api.setDisplayRect(0, 0, 1920, 1080);
      try {
        api.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
      } catch (e) {}
      api.setListener({
        onstreamcompleted: () => {
          if (token === req && playing) {
            ready = false;
            saveState(catalog.resumeKey(titleId, playing), '0');
            saveState(watchKey(playing), 'yes');
            close();
          }
        },
        onerror: fail,
        oncurrentplaytime: (t) => {
          if (token === req && ready) {
            position = t;
            if (Math.abs(position - lastSaved) >= 10000) checkpoint();
            if (cues.length) caption();
            if (!$('hud').hidden) progress();
          }
        },
        onbufferingstart: () => {
          if (token === req && ready) note('Pufferelés…', 0);
        },
        onbufferingcomplete: () => {
          if (token === req && ready) note('');
        },
      });
      api.prepareAsync(() => {
        if (token !== req) return;
        try {
          clearTimeout(loadTimer);
          duration = api.getDuration();
          api.play();
          ready = true;
          note('');
          const start = catalog.resume(titleId, playing, duration);
          if (start) {
            seekBusy = true;
            const failed = () => {
              if (token !== req) return;
              seekBusy = false;
              note('A folytatás nem sikerült. Lejátszás az elejétől.');
            };
            try {
              api.seekTo(
                start,
                () => {
                  if (token !== req) return;
                  position = lastSaved = start;
                  seekBusy = false;
                },
                failed,
              );
            } catch {
              failed();
            }
          }
          try {
            tracks();
          } catch (e) {
            note('A sávok adatai nem érhetők el.');
          }
          externalTracks(token);
          hud();
        } catch (e) {
          fail(e);
        }
      }, fail);
    } catch (e) {
      fail(e);
    }
  }
  function exit() {
    try {
      tizen.application.getCurrentApplication().exit();
    } catch (e) {
      note('Kilépés csak a tévén érhető el.');
    }
  }
  function stay() {
    $('leave').hidden = true;
    mode = 'grid';
    let card = $('shelf').children[idx % 12];
    if (card) card.focus();
    else focusTab();
  }
  $('cancel').onclick = stay;
  $('confirm').onclick = exit;
  function back() {
    if ((mode === 'grid' || mode === 'tabs') && (genre || query || !list.length)) {
      genre = query = '';
      filter(0);
      return;
    }
    if (picker) {
      dismiss();
      return;
    }
    if (mode === 'play') {
      close();
      return;
    }
    if (mode === 'detail' && part === 'mark') {
      part = 'row';
      episodes();
      return;
    }
    if (mode === 'detail' && isSeries && part === 'row' && seasons.length > 1) {
      part = 'tab';
      episodes();
      return;
    }
    if (mode === 'detail' || mode === 'tabs' || (mode === 'loading' && titles.length)) {
      ++req;
      note('');
      if (tab === 3) {
        list = list.filter((t) => catalog.favorite(t.id));
        idx = Math.min(idx, Math.max(0, list.length - 1));
      }
      grid();
      return;
    }
    if (mode === 'exit') {
      stay();
      return;
    }
    if (mode === 'grid') {
      mode = 'exit';
      note('');
      $('leave').hidden = false;
      $('cancel').focus();
      return;
    }
    exit();
  }
  document.addEventListener('keydown', (e) => {
    const k = e.keyCode;
    if (mode === 'find' || mode === 'genres') {
      e.preventDefault();
      browseKey(e);
      return;
    }
    if (![13, 27, 8, 10009, 37, 38, 39, 40, 415, 19, 413, 10252, 412, 417].includes(k)) return;
    e.preventDefault();
    if (e.repeat && ![37, 38, 39, 40].includes(k)) return;
    if ([27, 8, 10009].includes(k)) {
      back();
      return;
    }
    if (mode === 'retry' && k === 13) {
      load();
      return;
    }
    if (mode === 'exit') {
      if (k === 37 || k === 38) $('cancel').focus();
      if (k === 39 || k === 40) $('confirm').focus();
      if (k === 13) {
        if (document.activeElement === $('confirm')) exit();
        else stay();
      }
      return;
    }
    if (mode === 'play') {
      if (k === 413) {
        close();
        return;
      }
      if (!ready) return;
      if (k === 10252 || (k === 415 && paused) || (k === 19 && !paused)) {
        act(2);
        return;
      }
      if (k === 412 || k === 417) {
        act(k === 412 ? 1 : 3);
        return;
      }
      if (picker) {
        pickerKey(k);
        return;
      }
      if (k === 38 || k === 40) {
        control = k === 38 ? 5 : 6;
        act(control);
        return;
      }
      if ($('hud').hidden) {
        control = 2;
        hud();
        return;
      }
      if (k === 13) {
        act(control);
        return;
      }
      if (k === 37 || k === 39) {
        const count = $('actions').children.length;
        control = (control + count + (k === 37 ? -1 : 1)) % count;
      }
      hud();
      return;
    }
    if (mode === 'tabs') {
      let a = Array.from($('filters').children),
        i = a.indexOf(document.activeElement);
      if (k === 13) {
        if (i >= 0) a[i].click();
        return;
      }
      if (k === 40) {
        grid();
        return;
      }
      if (k === 37 || k === 39) a[(i + (k === 37 ? a.length - 1 : 1)) % a.length].focus();
      return;
    }
    if (mode === 'grid') {
      if (k === 13 && list.length) {
        openTitle();
        return;
      }
      if (k === 38 && idx < 6) {
        focusTab();
        return;
      }
      let to = idx + ({ 37: -1, 39: 1, 38: -6, 40: 6 }[k] || 0);
      if (k === 40 && to >= list.length && Math.floor(idx / 6) < Math.floor((list.length - 1) / 6))
        to = list.length - 1;
      if (to < 0 || to >= list.length) return;
      let changed = Math.floor(idx / 12) !== Math.floor(to / 12);
      idx = to;
      if (changed) grid();
      else $('shelf').children[idx % 12].focus();
    } else if (mode === 'detail' && videos.length) detailKey(k);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'play') close();
  });
  if (window.tizen && tizen.tvinputdevice)
    [
      'MediaPlay',
      'MediaPause',
      'MediaPlayPause',
      'MediaStop',
      'MediaRewind',
      'MediaFastForward',
    ].forEach((k) => {
      try {
        tizen.tvinputdevice.registerKey(k);
      } catch (e) {}
    });
  load();
})();
