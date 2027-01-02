(function () {
  'use strict';
  var all = [],
    filter = 'all',
    lastCard = null,
    requestId = 0,
    previousPlay = null,
    playToken = 0,
    activeVideo = null,
    manualAudio = null,
    manualSub = null,
    subtitleDone = false,
    loadingTracks = false,
    sidecarInfo = [],
    chromeTimer = null,
    streamTimer = null,
    nativeOwn = false,
    nativePending = false;
  var pref = { audio: 'hu', sub: 'forced', volume: 1 };
  try {
    var stored = JSON.parse(localStorage.getItem('pch-language-v1') || '{}');
    if (['hu', 'en', 'auto', 'de', 'fr'].indexOf(stored.audio) >= 0) pref.audio = stored.audio;
    if (['forced', 'off', 'hu', 'en', 'de', 'fr'].indexOf(stored.sub) >= 0) pref.sub = stored.sub;
    if (stored.volume >= 0 && stored.volume <= 1) pref.volume = Number(stored.volume);
  } catch (e) {}
  var $ = function (id) {
    return document.getElementById(id);
  };
  var iosDevice =
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  /* FILMORA_SHARED */
  /* FILMORA_POPCORN */
  /* FILMORA_MKV */
  /* FILMORA_AVI */
  /* FILMORA_TV */
  /* FILMORA_DEVICES */
  function mediaUrl(v) {
    return v.url || location.origin + '/video/' + v.id;
  }
  function vlcUrl(v) {
    return 'vlc-x-callback://x-callback-url/stream?url=' + encodeURIComponent(mediaUrl(v));
  }
  function makeIosHelp() {
    var panel = make('div', 'ios-vlc-note'),
      p = make(
        'p',
        '',
        ui.text('iosHelp'),
      );
    panel.appendChild(p);
    var app = make('a', '', ui.text('downloadVlc'));
    app.href = 'https://apps.apple.com/hu/app/vlc-media-player/id650377962';
    app.target = '_blank';
    app.rel = 'noopener noreferrer';
    panel.appendChild(app);
    var info = make('p');
    info.id = 'ios-vlc-status';
    info.setAttribute('aria-live', 'polite');
    panel.appendChild(info);
    var row = make('div', 'stream-row');
    row.id = 'ios-vlc-copy';
    row.hidden = true;
    var input = make('input');
    input.id = 'ios-vlc-url';
    input.readOnly = true;
    input.setAttribute('aria-label', ui.text('networkAddressOfTheSelectedMovie'));
    row.appendChild(input);
    var copy = make('button', 'action', ui.text('copyLink'));
    copy.type = 'button';
    copy.onclick = function () {
      input.focus();
      input.select();
      input.setSelectionRange(0, input.value.length);
      try {
        if (document.execCommand('copy')) {
          info.textContent = ui.text('vlcPasteHelp');
          return;
        }
      } catch (e) {}
      info.textContent = ui.text('manualCopyHelp');
    };
    row.appendChild(copy);
    panel.appendChild(row);
    return panel;
  }
  function prepareVlc(v) {
    stopPlayer();
    var input = $('ios-vlc-url'),
      info = $('ios-vlc-status'),
      row = $('ios-vlc-copy');
    if (input && info && row) {
      input.value = mediaUrl(v);
      row.hidden = false;
      info.textContent =
        ui.text('selected') + ' ' +
        v.title +
        ui.text('vlcFallback');
    }
  }
  var make = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  var scenes = window.filmoraScenes;
  $('music-open').onclick = musicRoom(location.origin, false);
  var observer = window.IntersectionObserver
    ? new IntersectionObserver(
        function (entries) {
          entries.forEach((entry) => {
            if (entry.isIntersecting && entry.target.dataset.src) {
              observer.unobserve(entry.target);
              const img = entry.target;
              pictures.add(img, img.dataset.src, img, (ok) => ok || img.remove());
              delete img.dataset.src;
            }
          });
        },
        { rootMargin: '160px' },
      )
    : null;
  function artwork(item) {
    var a = make('div', 'art', item.title),
      url = item.posterUrl || (item.poster ? '/poster/' + Number(item.id) + '?large=2' : scenes[catalog.artwork(item.id)]);
    if (!url) return a;
    var img = make('img');
    img.alt = '';
    img.decoding = 'async';
    if (observer && item.poster) {
      img.dataset.src = url;
      observer.observe(img);
    } else {
      img.src = url;
      img.onerror = function () {
        img.remove();
      };
    }
    a.appendChild(img);
    if (!item.poster) {
      a.classList.add('original');
      a.dataset.caption = item.title;
    }
    return a;
  }
  // A title found in both places: where to play it from.
  function sideSwitch(x) {
    const group = make('div', 'sides'), note = make('p', 'hint');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', ui.text('source'));
    note.setAttribute('role', 'status');
    for (const [side, label] of x.sides) {
      const b = make('button', 'action', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(side === x.side));
      b.onclick = () => {
        if (side === x.side) return;
        const token = ++requestId;
        note.textContent = ui.text('loading');
        plex.open(x.id, getOwn, side).then((y) => token === requestId && showTitle(y), (e) => {
          if (token === requestId) note.textContent = e.plex ? e.message : ui.text('couldNotLoadDataTryAgain');
        });
      };
      group.appendChild(b);
    }
    group.appendChild(note);
    return group;
  }
  function hero(x) {
    var main = make('div', 'detail-main');
    var url = x.wallpaperUrl || (x.wallpaper ? '/wallpaper/' + Number(x.id) : scenes[catalog.artwork(x.id)]);
    if (url) {
      var bg = make('img', 'panorama');
      bg.alt = '';
      bg.src = url;
      bg.onerror = function () {
        bg.remove();
      };
      main.appendChild(bg);
    }
    main.appendChild(artwork(x));
    var col = make('div', 'detail-copy');
    col.appendChild(make('h2', '', clean(x.title)));
    var m = [
      x.type === '2' ? ui.text('seriesKind') : ui.text('movie'),
      x.year,
      ui.genres(x.genre),
      x.type === '2' ? ui.count('episode', x.videos.length) : '',
      x.videos.length === 1 ? catalog.runtime(x.videos[0]) : '',
      x.rating > 0 ? '★ ' + Number(x.rating).toFixed(1) : '',
      x.plex ? 'Plex' : '',
    ];
    col.appendChild(make('p', 'detail-meta', m.filter(Boolean).join('  ·  ')));
    if (x.sides.length) col.appendChild(sideSwitch(x));
    if (x.summary) {
      var summary = make('p', 'summary short', clean(x.summary));
      col.appendChild(summary);
      var more = make('button', 'expand', ui.text('readMore'));
      more.type = 'button';
      more.setAttribute('aria-expanded', 'false');
      more.onclick = function () {
        var short = summary.classList.toggle('short');
        more.textContent = short ? ui.text('readMore') : ui.text('showLess');
        more.setAttribute('aria-expanded', String(!short));
      };
      col.appendChild(more);
      function fit() {
        if (summary.classList.contains('short'))
          more.hidden = summary.scrollHeight <= summary.clientHeight + 1;
      }
      if (window.ResizeObserver) {
        new ResizeObserver(fit).observe(summary);
      } else requestAnimationFrame(fit);
    }
    if (x.people && x.people.length)
      col.appendChild(make('p', 'people', x.people.slice(0, 4).map(clean).join('   ·   ')));
    col.appendChild($('episodes'));
    main.classList.toggle('series', x.type === '2');
    main.appendChild(col);
    return main;
  }
  function started(items) {
    const plain = filter === 'all' && !$('genres').value && !$('search').value;
    return plain ? catalog.continuing(items) : [];
  }
  let shownStart = '';
  const startState = () => JSON.stringify(started(all).map((p) => [p.title.id, catalog.continueLabel(p)]));
  function render() {
    if (observer) observer.disconnect();
    let f = catalog.sorted(catalog.filter(all, filter, $('genres').value, $('search').value));
    const going = new Map(started(f).map((p) => [p.title.id, p])), progress = catalog.progress();
    shownStart = startState();
    f = [...Array.from(going.values(), (p) => p.title), ...f.filter((x) => !going.has(x.id))];
    var grid = $('grid'),
      fragment = document.createDocumentFragment();
    grid.textContent = '';
    f.forEach(function (x, i) {
      if (going.size && (i === 0 || i === going.size))
        fragment.appendChild(make('h2', 'grid-title', ui.text(i ? 'allTitles' : 'continueRow')));
      var b = make('button', 'card');
      b.type = 'button';
      b.dataset.id = x.id;
      b.setAttribute('aria-label', x.title + (x.type === '2' ? ui.text('seriesSuffix') : ui.text('movieSuffix')));
      b.appendChild(artwork(x));
      const badge = make('span', 'watch-badge', watchBadge(progress.get(x.id), x.playable || x.count));
      badge.hidden = !badge.textContent;
      b.appendChild(badge);
      if (x.type === '2') b.appendChild(make('span', 'card-kind', ui.text('seriesKind')));
      const name = make('span', 'card-title', x.title);
      if (catalog.favorite(x.id)) name.prepend(make('span', 'heart', '♥ '));
      b.appendChild(name);
      var meta = x.type === '2' ? ui.count('episode', x.playable || x.count) : x.year || ui.text('movie');
      if (x.rating > 0) meta += ' · ★ ' + x.rating.toFixed(1);
      if (x.plex) meta += ' · Plex';
      const go = going.get(x.id);
      b.appendChild(make('span', go ? 'card-meta going' : 'card-meta', go ? '▶ ' + catalog.continueLabel(go) : meta));
      b.onclick = function () {
        openTitle(x.id);
      };
      fragment.appendChild(b);
    });
    grid.appendChild(fragment);
    const movies = all.filter(x => x.type === '1').length;
    $('total').textContent = ui.count('movie', movies) + ' · ' + ui.count('show', all.length - movies);
    $('status').textContent = f.length ? '' : ui.text('noResults');
    $('status').hidden = !!f.length;
  }
  // Everything below the chosen source: the titles, their genres and the source menu itself.
  let popcorn = [];
  function showSource() {
    all = plex.choose(popcorn);
    $('source').hidden = !plex.ready;
    $('source').value = plex.source();
    $('plex-link').textContent = plex.linked ? ui.text('plexDisconnect') : ui.text('plexConnect');
    $('plex-note').hidden = !plex.linked || plex.ready;
    const menu = $('genres'), chosen = menu.value;
    while (menu.length > 1) menu.remove(1);
    for (const genre of catalog.genres(all)) menu.add(new Option(ui.genre(genre), genre));
    menu.value = chosen;
    if (menu.selectedIndex < 0) menu.value = '';
    render();
  }
  // Plex answers later than the Popcorn. An open title stays open, and the focus stays on its card.
  function showPlex() {
    const id = document.activeElement.dataset.id;
    showSource();
    if ($('catalog').hidden) return;
    const same = id && $('grid').querySelector('[data-id="' + id + '"]');
    if (same) same.focus({ preventScroll: true });
  }
  let ownList = '';
  const fresh = plex.keepFresh(
    () => $('detail').hidden && $('prefs').hidden && !/music-open/.test(document.body.className) && !$('remove-layer') && !!ownList,
    () => getJson('/api/catalog').then((d) => {
      const text = JSON.stringify(d);
      // While the list is being rebuilt it may be empty for a moment.
      if (text === ownList || !d.titles.length) return false;
      popcorn = catalog.load(d);
      ownList = text;
      return true;
    }),
    showPlex,
  );
  $('refresh-list').onclick = () => {
    const note = $('refresh-note');
    note.hidden = false;
    note.textContent = ui.text('loading');
    fresh.now()
      .then(() => ui.text('listFresh', all.length), (e) => e.plex ? '' : ui.text('couldNotLoadDataTryAgain'))
      .then((text) => { note.textContent = text; note.hidden = !text; showPlex(); });
  };
  for (const id of plex.sources) $('source').add(new Option(plex.name(id), id));
  $('source').onchange = () => {
    saveLocal('source', $('source').value);
    showSource();
  };
  $('plex-link').onclick = () => {
    if (!plex.linked) return plex.connect($('plex-link'), () => { showSource(); $('plex-link').focus(); });
    plex.disconnect();
    showSource();
  };
  function watchBadge(p, total) {
    return !p || !p.seen ? '' : p.seen >= total ? '✓' : p.seen + ' / ' + total;
  }
  // Another device has watched something.
  function remoteChange() {
    if (!$('detail').hidden) {
      shownStart = ''; // The catalogue behind is repainted on the way back.
      if (!currentTitle || activeVideo || $('remove-layer')) return;
      if (untouched) renderEpisodes(currentTitle);
      else updateWatchUI();
      showFavorite(currentTitle.id);
      return;
    }
    const id = document.activeElement.dataset.id;
    render();
    const same = id && $('grid').querySelector('[data-id="' + id + '"]');
    if (same) same.focus({ preventScroll: true });
  }
  let untouched = false;
  for (const name of ['keydown', 'pointerdown']) $('detail').addEventListener(name, () => { untouched = false; });
  function nativeElement() {
    return (
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.webkitCurrentFullScreenElement ||
      null
    );
  }
  function optionsOpen(open) {
    $('player-drawer').hidden = !open;
    $('player-options').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) {
      $('external-panel').hidden = true;
      $('external-toggle').setAttribute('aria-expanded', 'false');
    }
    revealChrome();
  }
  function setCinema(on) {
    var p = $('player');
    p.classList.toggle('cinema', !!on);
    document.body.classList.toggle('cinema-open', !!on);
    $('fullscreen-toggle').textContent = on ? ui.text('exitFullscreen') : ui.text('fullscreen');
    p.classList.remove('chrome-hidden');
    revealChrome();
  }
  function leaveNative() {
    var e = nativeElement(),
      v = $('video');
    try {
      if (e && (e === $('player') || e === v)) {
        var exit =
          document.exitFullscreen || document.webkitExitFullscreen || document.webkitCancelFullScreen;
        if (exit) {
          var p = exit.call(document);
          if (p && p.catch) p.catch(function () {});
        }
      } else if (v.webkitDisplayingFullscreen && v.webkitExitFullscreen) v.webkitExitFullscreen();
    } catch (e) {}
  }
  function enterCinema() {
    setCinema(true);
    var p = $('player'),
      v = $('video'),
      request = p.requestFullscreen || p.webkitRequestFullscreen || p.webkitRequestFullScreen;
    if (nativeElement() === p) return;
    if (request) {
      try {
        nativePending = true;
        var token = playToken,
          r = request.call(p);
        if (r && r.then)
          r.then(function () {
            nativePending = false;
            if (token !== playToken || !activeVideo || !p.classList.contains('cinema')) leaveNative();
          }).catch(function () {
            nativePending = false;
          });
        else nativePending = false;
      } catch (e) {
        nativePending = false;
      }
    }
  }
  function nativeChange() {
    var e = nativeElement(),
      own = e === $('player') || e === $('video');
    if (own) {
      nativeOwn = true;
      if (activeVideo) setCinema(true);
      else leaveNative();
    } else if (nativeOwn) {
      nativeOwn = false;
      if (activeVideo) setCinema(false);
    }
  }
  document.addEventListener('fullscreenchange', nativeChange);
  document.addEventListener('webkitfullscreenchange', nativeChange);
  function revealChrome() {
    var p = $('player');
    if (chromeTimer) clearTimeout(chromeTimer);
    p.classList.remove('chrome-hidden');
    if (
      !activeVideo ||
      !p.classList.contains('cinema') ||
      !$('player-drawer').hidden ||
      $('video').paused ||
      $('playstatus').classList.contains('warning')
    )
      return;
    chromeTimer = setTimeout(function () {
      if (
        activeVideo &&
        p.classList.contains('cinema') &&
        $('player-drawer').hidden &&
        !$('video').paused &&
        !$('playerbar').contains(document.activeElement) &&
        !$('transport').matches(':focus-within') && !scrubbing
      )
        p.classList.add('chrome-hidden');
    }, 4500);
  }
  let lastSaved = 0;
  function checkpoint() {
    if (
      !activeVideo ||
      !currentTitle ||
      activeTitleId !== currentTitle.id ||
      playerVideo.ended ||
      playerVideo.seeking
    )
      return;
    const ms = playerVideo.currentTime * 1000;
    catalog.saveProgress(saveLocal, activeTitleId, activeVideo, ms, playerVideo.duration * 1000);
    lastSaved = ms;
  }
  function stopPlayer(keepScreen) {
    clearTimeout(streamTimer);
    if (activeVideo) {
      checkpoint();
      catalog.exchange();
      updateWatchUI();
    }
    lastSaved = 0;
    playToken++;
    closeMkv();
    if (avi) { avi.close(); avi = null; }
    activeVideo = null;
    manualAudio = null;
    manualSub = null;
    subtitleDone = false;
    sidecarInfo = [];
    var v = $('video');
    v.pause();
    if (!keepScreen) {
      leaveNative();
      setCinema(false);
    }
    optionsOpen(false);
    if (chromeTimer) clearTimeout(chromeTimer);
    Array.prototype.forEach.call(v.querySelectorAll('track'), function (t) {
      t.remove();
    });
    v.removeAttribute('src');
    v.load();
    $('player').hidden = true;
    $('playstatus').textContent = '';
    $('playstatus').classList.remove('warning');
    $('external-panel').hidden = true;
    $('external-toggle').setAttribute('aria-expanded', 'false');
    $('copy-status').textContent = '';
  }
  function closePlayer() {
    stopPlayer();
    if (previousPlay && document.body.contains(previousPlay)) previousPlay.focus();
  }
  function back() {
    requestId++;
    stopPlayer();
    document.body.classList.remove('in-detail');
    currentTitle = null;
    $('detail').hidden = true;
    $('catalog').hidden = false;
    if ((filter === 'fav' && !catalog.favorite(lastCard)) || startState() !== shownStart) render();
    var b = lastCard && $('grid').querySelector('[data-id="' + lastCard + '"]');
    if (b) {
      b.focus({ preventScroll: true });
      b.scrollIntoView({ block: 'nearest' });
    } else {
      var first = $('grid').querySelector('button');
      if (first) first.focus();
    }
    fresh.check();
  }
  let currentTitle = null,
    season = null,
    activeTitleId = null,
    storageFailed = false;
  const readLocal = catalog.read;
  function saveLocal(key, value) {
    if (!catalog.save(key, value)) {
      storageFailed = true;
      $('storage-note').hidden = false;
    }
  }
  function watchKey(x, v) {
    return catalog.watchKey(x.id, v);
  }
  function seen(x, v) {
    return readLocal(watchKey(x, v)) === 'yes';
  }
  function updateWatchUI() {
    const x = currentTitle;
    if (!x) return;
    const rows = visibleVideos(x);
    let total = 0;
    rows.forEach((v) => {
      const on = seen(x, v);
      if (on) total++;
      const b = $('mark-' + v.id);
      if (!b) return;
      const resume = $('resume-' + v.id);
      resume.textContent = catalog.resumeLabel(x.id, v);
      resume.hidden = !resume.textContent;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute(
        'aria-label',
        (v.episode ? ui.text('episode', v.episode) + ', ' : '') +
          (on ? ui.text('markUnwatched') : ui.text('markAsWatched')),
      );
      b.title = on ? ui.text('unmark') : ui.text('markAsWatched');
      b.textContent = on ? ui.text('marked') : ui.text('mark');
      b.closest('.episode-row').classList.toggle('seen', on);
    });
    if ($('ratio')) $('ratio').textContent = ui.text('watchedRatio', total, rows.length);
    const counter = $('grid').querySelector('[data-id="' + x.id + '"] .watch-badge');
    if (counter) {
      counter.textContent = watchBadge({ seen: x.videos.filter((v) => seen(x, v)).length }, x.videos.length);
      counter.hidden = !counter.textContent;
    }
  }
  function seasonOf(v) {
    return Number(v.season) || 0;
  }
  function visibleVideos(x) {
    return x.type === '2' ? x.videos.filter((v) => seasonOf(v) === season) : x.videos;
  }
  function seasonName(n) {
    return n ? ui.text('season', n) : ui.text('specials');
  }
  function firstUnseen() {
    const next = catalog.next(currentTitle.id, currentTitle.videos), mark = next && $('mark-' + next.id);
    return (
      (mark && mark.closest('.episode-row').querySelector('.episode')) ||
      $('episode-list').querySelector('.episode-row:not(.seen) .episode') ||
      $('episode-list').querySelector('.episode')
    );
  }
  function goToEpisode() {
    const b = firstUnseen();
    if (b) {
      b.focus({ preventScroll: true });
      b.scrollIntoView({ block: 'nearest' });
    }
  }
  function episodeRow(x, v) {
    // The address of a Plex file contains the user's key, so it is not handed to other players.
    const vlc = iosDevice && !x.plex;
    const unit = make('div', 'episode-row' + (vlc ? ' ios-episode' : ''));
    const ext = String(v.format || '').toLowerCase();
    const mime = { avi: 'video/x-msvideo', mkv: 'video/x-matroska' }[ext];
    const preferVlc = vlc && mime && !useMkv(v) && !canUseAvi(v) && !playerVideo.canPlayType(mime);
    const b = make(
      vlc ? 'a' : 'button',
      'episode' + (x.type !== '2' && x.videos.length === 1 ? ' watch' : ''),
    );
    const name = clean(v.title);
    const label =
      x.type === '2'
        ? (v.episode ? ui.text('episode', v.episode) : ui.text('special')) +
          (name && name !== x.title ? '   ·   ' + name : '')
        : x.videos.length === 1
          ? ui.text('play')
          : name;
    const text = make('span', 'ep-title', label);
    const resume = make('small', 'resume');
    resume.id = 'resume-' + v.id;
    text.appendChild(resume);
    b.appendChild(text);
    const fmt = [x.videos.length > 1 ? catalog.runtime(v) : '', ...catalog.specs(v)].filter(Boolean).join('  ·  ');
    b.appendChild(make('span', 'ep-meta', fmt));
    b.setAttribute('aria-label', label + (vlc ? ' ' + ui.text('playInVlc') : ' – ' + fmt));
    if (vlc) {
      b.href = vlcUrl(v);
      b.appendChild(make('span', 'vlc-label', preferVlc ? ui.text('vlcRecommended') : 'VLC'));
      b.onclick = () => prepareVlc(v);
    } else {
      b.title = x.plex ? ui.text('playFromPlex') : ui.text('playDirectlyFromThePopcorn');
      b.onclick = () => {
        previousPlay = b;
        play(v);
      };
    }
    unit.appendChild(b);
    if (vlc) {
      const browser = make('button', 'action browser-play', ui.text('browserPlay'));
      browser.title = ui.text('playDirectlyInTheBrowser');
      browser.setAttribute('aria-label', label + ' ' + ui.text('popcornDirectlyInTheBrowser'));
      const openBrowser = () => {
        previousPlay = browser;
        play(v);
      };
      browser.onclick = preferVlc ? () => {
        const previous = $('episode-list').querySelector('.compatibility');
        if (previous) previous.remove();
        const panel = make('div', 'compatibility');
        panel.setAttribute('role', 'status');
        panel.appendChild(make('p', '', ext.toUpperCase() +
          ' ' + ui.text('unsupportedFileHelp')));
        const link = make('a', 'action', ui.text('openVlc'));
        link.href = vlcUrl(v);
        link.onclick = () => prepareVlc(v);
        const attempt = make('button', 'action', ui.text('tryAnyway'));
        attempt.onclick = openBrowser;
        panel.append(link, attempt);
        unit.appendChild(panel);
        panel.scrollIntoView({ block: 'nearest' });
      } : openBrowser;
      unit.appendChild(browser);
    }
    if (!x.plex) unit.append(hdmiButton(x, v, label), castButton(x, v, label));
    const mark = make('button', 'mark');
    mark.id = 'mark-' + v.id;
    mark.onclick = () => {
      saveLocal(catalog.resumeKey(x.id, v), '0');
      saveLocal(watchKey(x, v), seen(x, v) ? 'no' : 'yes');
      updateWatchUI();
    };
    unit.appendChild(mark);
    return unit;
  }
  function hdmiButton(x, v, label) {
    const remote = make('button', 'hdmi-play', 'Popcorn HDMI');
    remote.prepend(make('span', 'tv-icon'));
    remote.title = ui.text('hdmiPlay');
    remote.setAttribute('aria-label', label + ' – ' + remote.title);
    remote.onclick = () => openPopcorn(x, v);
    return remote;
  }
  function castButton(x, v, label) {
    const cast = make('button', 'send-tv', ui.text('sendToTv'));
    cast.prepend(make('span', 'tv-icon'));
    cast.setAttribute('aria-label', label + ' ' + ui.text('sendToTvSuffix'));
    cast.onclick = () => showTV(x, v);
    return cast;
  }
  function drawSeason(x, n, focus) {
    season = n;
    if (x.type === '2') saveLocal('season.' + x.id, String(n));
    const root = $('episode-list');
    root.textContent = '';
    const buttons = $('episodes').querySelectorAll('[role=tab]');
    buttons.forEach((b) => {
      const selected = Number(b.dataset.season) === n;
      b.setAttribute('aria-selected', String(selected));
      b.tabIndex = selected ? 0 : -1;
      if (selected) {
        root.setAttribute('aria-labelledby', b.id);
        const strip = b.parentNode;
        strip.scrollLeft = b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2;
        if (focus) b.focus({ preventScroll: true });
      }
    });
    const rows = visibleVideos(x);
    rows.forEach((v) => root.appendChild(episodeRow(x, v)));
    updateWatchUI();
    const first = firstUnseen();
    root.scrollTop = first ? first.parentElement.offsetTop : 0;
    if ($('ios-vlc-copy')) {
      $('ios-vlc-copy').hidden = true;
      $('ios-vlc-status').textContent = '';
    }
  }
  function renderEpisodes(x) {
    currentTitle = x;
    const container = $('episodes');
    container.textContent = '';
    const series = x.type === '2';
    if (!x.videos.length) {
      container.appendChild(make('p', 'blank', ui.text('noVideoAvailable')));
      return;
    }
    const options = Array.from(new Set(x.videos.map(seasonOf))).sort((a, b) => a - b);
    if (series) {
      const line = make('div', 'season-line'),
        bar = make('div', 'season-tabs');
      bar.setAttribute('role', 'tablist');
      bar.setAttribute('aria-label', ui.text('seasons'));
      options.forEach((n, i) => {
        const b = make('button', 'season-tab', seasonName(n));
        b.id = 'season-' + n;
        b.dataset.season = n;
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-controls', 'episode-list');
        b.onclick = () => drawSeason(x, n, true);
        b.onkeydown = (e) => {
          let to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: options.length - 1 }[e.key];
          if (to === undefined && e.key !== 'ArrowDown' && e.key !== 'Enter') return;
          e.preventDefault();
          e.stopPropagation();
          if (to === undefined) goToEpisode();
          else drawSeason(x, options[Math.min(options.length - 1, Math.max(0, to))], true);
        };
        bar.appendChild(b);
      });
      const ratio = make('span', 'ratio');
      ratio.id = 'ratio';
      ratio.setAttribute('aria-live', 'polite');
      line.appendChild(bar);
      line.appendChild(ratio);
      container.appendChild(line);
    }
    const rows = make('div', 'episode-list');
    rows.id = 'episode-list';
    if (series) {
      rows.setAttribute('role', 'tabpanel');
      rows.onkeydown = (e) => {
        if (e.key === 'ArrowUp' && e.target.closest('.episode-row') === rows.firstElementChild) {
          e.preventDefault();
          e.stopPropagation();
          container.querySelector('[aria-selected=true]').focus();
        }
      };
    }
    container.appendChild(rows);
    if (iosDevice && !x.plex) container.appendChild(makeIosHelp());
    const next = catalog.next(x.id, x.videos);
    const remembered = next ? seasonOf(next) : readLocal('season.' + x.id);
    const chosen =
      remembered !== null && options.includes(Number(remembered))
        ? Number(remembered)
        : options.find((n) => n > 0) || options[0];
    drawSeason(x, chosen, false);
  }

  function showFavorite(id) {
    const on = catalog.favorite(id),
      button = $('favorite');
    button.hidden = false;
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? '♥' : '♡';
    button.title = on ? ui.text('removeFromFavorites') : ui.text('addToFavorites');
  }
  $('favorite').onclick = () => {
    if (!currentTitle) return;
    const id = currentTitle.id;
    saveLocal('fav.' + id, catalog.favorite(id) ? 'no' : 'yes');
    showFavorite(id);
    const name = $('grid').querySelector('[data-id="' + id + '"] .card-title');
    if (name) {
      name.textContent = currentTitle.title;
      if (catalog.favorite(id)) name.prepend(make('span', 'heart', '♥ '));
    }
  };
  function openTitle(id) {
    $('remove-film').hidden = true;
    $('favorite').hidden = true;
    $('detail').appendChild($('episodes'));
    document.body.classList.add('in-detail');
    $('storage-note').hidden = !storageFailed;
    lastCard = id;
    var token = ++requestId;
    $('catalog').hidden = true;
    $('detail').hidden = false;
    $('detail-body').textContent = ui.text('loading');
    $('episodes').textContent = '';
    stopPlayer();
    catalog.exchange();
    $('back').focus();
    window.scrollTo(0, 0);
    plex.open(id, getOwn)
      .then((x) => token === requestId && showTitle(x))
      .catch(function (e) {
        if (token !== requestId) return;
        fresh.stale();
        $('detail-body').replaceChildren(make('p', 'detail-error', e.plex ? e.message : ui.text('couldNotLoadDataTryAgain')));
      });
  }
  const getOwn = (id) => getJson('/api/title/' + id);
  function showTitle(x) {
    const token = requestId;
    $('detail').appendChild($('episodes'));
    x.title = clean(x.title);
    x.videos = catalog.videos(x);
    $('detail-body').textContent = '';
    $('detail-body').appendChild(hero(x));
    renderEpisodes(x);
    untouched = true;
    showFavorite(x.id);
    const remove = $('remove-film');
    remove.hidden = x.plex || (!x.canDelete && $('device-settings').hidden) || x.type !== '1';
    const preview = () => {
      if (token !== requestId || currentTitle?.id !== x.id) return;
      confirmRemoval({ ...x, canDelete:true }, '', remove, () => {
        popcorn = popcorn.filter(t => t.id !== x.id);
        back();
        showSource();
      });
    };
    remove.onclick = () => x.canDelete ? preview() : devices.open(preview);
    const first =
      x.type === '2' ? $('episodes').querySelector('[aria-selected=true]') : firstUnseen();
    if (first && !matchMedia('(pointer:coarse)').matches) first.focus({ preventScroll: true });
  }
  var langs = {
    hu: ui.text('hungarian'),
    en: ui.text('english'),
    de: ui.text('german'),
    fr: ui.text('french'),
    es: ui.text('spanish'),
    it: ui.text('italian'),
    ja: ui.text('japanese'),
    cs: ui.text('czech'),
    pl: ui.text('polish'),
    sk: ui.text('slovak'),
    ru: ui.text('russian'),
    ko: ui.text('korean'),
    zh: ui.text('chinese'),
  };
  function lang(t) {
    var side = sidecarInfo.find(function (s) {
      return s.track === t;
    });
    if (side) return side.lang;
    var x = (String(t.language || '') + ' ' + String(t.label || ''))
      .toLowerCase()
      .split(/[^a-záéíóöőúüű]+/);
    var codes = {
      hu: ['hu', 'hun', 'hungarian', 'magyar'],
      en: ['en', 'eng', 'english', 'angol'],
      de: ['de', 'deu', 'ger', 'german', 'német'],
      fr: ['fr', 'fra', 'fre', 'french', 'francia'],
      es: ['es', 'spa', 'spanish'],
      it: ['it', 'ita', 'italian'],
      ja: ['ja', 'jpn', 'japanese'],
      cs: ['cs', 'ces', 'cze'],
      pl: ['pl', 'pol'],
      sk: ['sk', 'slk', 'slo'],
      ru: ['ru', 'rus'],
      ko: ['ko', 'kor'],
      zh: ['zh', 'chi', 'zho'],
    };
    for (var k in codes)
      if (
        x.some(function (w) {
          return codes[k].indexOf(w) >= 0;
        })
      )
        return k;
    return '';
  }
  function forced(t) {
    var side = sidecarInfo.find(function (s) {
      return s.track === t;
    });
    if (side) return side.forced;
    return (
      /(^|[^a-z])(forced|forc|kényszerített|kenyszeritett)([^a-z]|$)/i.test(String(t.label || '')) ||
      t.forced || t.kind === 'forced'
    );
  }
  function arrayTracks(t) {
    var a = [];
    if (t) for (var i = 0; i < t.length; i++) a.push(t[i]);
    return a;
  }
  function trackLabel(t, i, sub) {
    var l = lang(t),
      f = forced(t),
      name = langs[l] || t.label || ui.text('unknownLanguage');
    if (sub && f) name += ' ' + ui.text('forcedSuffix');
    return (
      i +
      1 +
      '. ' +
      name +
      (t.label && langs[l] && t.label !== langs[l] && !forced(t) ? ' · ' + t.label : '')
    );
  }
  function option(s, value, label) {
    var o = make('option', '', label);
    o.value = value;
    s.appendChild(o);
  }
  function renderTracks() {
    if (!activeVideo || loadingTracks) return;
    if (mkv) return mkvMenus();
    loadingTracks = true;
    try {
      var v = $('video'),
        a = arrayTracks(v.audioTracks),
        t = arrayTracks(v.textTracks).filter(function (x) {
          return x.kind === 'subtitles' || x.kind === 'captions' || x.kind === 'forced';
        });
      var as = $('audio-track'),
        ss = $('subtitle-track'),
        aPick = null,
        subPick = null,
        notes = [];
      as.textContent = '';
      if (avi) {
        avi.tracks.forEach((t,i) => option(as,String(i), trackLabel(t,i,false)));
        if (!avi.tracks.length) option(as,'',ui.text('lookingForAudioTracks'));
        as.disabled = avi.tracks.length < 2;
        if (avi.selected) as.value = String(avi.tracks.indexOf(avi.selected));
      } else if (a.length) {
        a.forEach(function (x, i) {
          option(as, String(i), trackLabel(x, i, false));
        });
        if (manualAudio && a.indexOf(manualAudio) >= 0) aPick = manualAudio;
        else if (pref.audio !== 'auto')
          aPick = a.find(function (x) {
            return lang(x) === pref.audio;
          });
        if (!aPick)
          aPick =
            a.find(function (x) {
              return x.enabled;
            }) || a[0];
        try {
          a.forEach(function (x) {
            x.enabled = x === aPick;
          });
          as.value = String(a.indexOf(aPick));
        } catch (e) {
          notes.push(ui.text('browserAudioSwitchFailed'));
        }
        as.disabled = a.length < 2;
        if (
          pref.audio !== 'auto' &&
          !a.some(function (x) {
            return lang(x) === pref.audio;
          })
        )
          notes.push(ui.text('missingAudio'));
      } else {
        option(as, '', ui.text('browserDefault'));
        as.disabled = true;
        notes.push(
          v.audioTracks
            ? ui.text('audioTracksCouldNotBeIdentified')
            : ui.text('browserAudioUnavailable'),
        );
      }
      ss.textContent = '';
      option(ss, 'off', ui.text('disabled'));
      t.forEach(function (x, i) {
        option(ss, String(i), trackLabel(x, i, true));
      });
      if (manualSub === 'off') subPick = null;
      else if (manualSub && t.indexOf(manualSub) >= 0) subPick = manualSub;
      else if (pref.sub === 'forced') {
        subPick = t.find(function (x) {
          return forced(x) && lang(x) === 'hu';
        });
      } else if (pref.sub !== 'off')
        subPick =
          t.find(function (x) {
            return lang(x) === pref.sub && !forced(x);
          }) ||
          t.find(function (x) {
            return lang(x) === pref.sub;
          });
      t.forEach(function (x) {
        x.mode = x === subPick ? 'showing' : 'disabled';
      });
      ss.value = subPick ? String(t.indexOf(subPick)) : 'off';
      ss.disabled = false;
      if (!subtitleDone) notes.push(ui.text('lookingForSubtitles'));
      else if (!t.length) notes.push(ui.text('noBrowserSubtitles'));
      else if (!manualSub && pref.sub === 'forced' && !subPick)
        notes.push(ui.text('forcedMissing'));
      else if (!manualSub && pref.sub !== 'off' && pref.sub !== 'forced' && !subPick)
        notes.push(ui.text('missingSubtitles'));
      $('track-note').textContent = notes.join(' ');
    } finally {
      loadingTracks = false;
    }
  }
  function play(v, keepScreen) {
    if (!v.available) return;
    stopPlayer(keepScreen);
    activeVideo = v;
    activeTitleId = currentTitle && currentTitle.id;
    var token = playToken;
    $('player').hidden = false;
    $('playing').textContent = v.title;
    $('playstatus').textContent = v.plex ? ui.text('loadingFromPlex') : ui.text('loadingFromThePopcorn');
    if (iosDevice) {
      streamTimer = setTimeout(() => {
        if (token === playToken && activeVideo && playerVideo.readyState < 2)
          streamHelp(ui.text('slowVideo'));
      }, canUseAvi(v) ? 25000 : 12000);
    }
    var el = $('video'),
      uri = v.url || '/video/' + v.id;
    scrubbing = false;
    el.defaultPlaybackRate = 1;
    el.playbackRate = 1;
    $('rate').value = '1';
    paintTransport();
    $('send-tv').hidden = $('external-toggle').hidden = !!v.plex;
    $('stream-url').value = v.plex ? '' : mediaUrl(v);
    $('vlc-open').hidden = !iosDevice || !!v.plex;
    if (iosDevice && !v.plex) $('vlc-open').href = vlcUrl(v);
    enterCinema();
    if (releasing) {
      releasing.then(() => { if (token === playToken) beginStream(v, token, el, uri); });
    } else beginStream(v, token, el, uri);
  }
  // External subtitles with an address that the browser can read.
  async function sidecars(v) {
    const rows = (await (v.plex ? plex.subtitles(v) : getJson('/api/subtitles/' + v.id))).subtitles || [];
    const ready = await Promise.all(rows.map(async (s) => ({
      ...s, src: s.url ? await plex.vtt(s.url).catch(() => '') : location.origin + '/subtitle/' + v.id + '/' + s.id,
    })));
    return ready.filter((s) => s.src);
  }
  function beginStream(v, token, el, uri, convertAudio = false) {
    if (!convertAudio && useMkv(v)) {
      revealChrome();
      startMkv(v, token);
      return;
    }
    var p;
    if (convertAudio || canUseAvi(v)) {
      p = startAvi(v,token);
    } else {
      el.src = uri;
      el.load();
      p = el.play();
    }
    try {
      el.focus({ preventScroll: true });
    } catch (e) {
      el.focus();
    }
    renderTracks();
    revealChrome();
    if (p && p.catch)
      p.catch(function () {
        if (token === playToken && !$('playstatus').classList.contains('warning')) {
          $('playstatus').textContent = ui.text('pressPlayOnTheVideo');
          revealChrome();
        }
      });
    sidecars(v)
      .then(function (d) {
        if (token !== playToken) return;
        d.forEach(function (s) {
          var tr = make('track');
          tr.kind = 'subtitles';
          tr.srclang = s.lang || 'und';
          tr.label =
            (langs[s.lang] || s.label || ui.text('externalSubtitles')) +
            (s.forced ? ' · ' + ui.text('forced') : '') +
            (s.lang ? ' · ' + s.label : '');
          tr.src = s.src;
          tr.addEventListener('error', function () {
            if (token === playToken) {
              tr.remove();
              renderTracks();
              $('track-note').textContent += ' ' + ui.text('couldNotLoadASubtitleTrack');
            }
          });
          el.appendChild(tr);
          sidecarInfo.push({ track: tr.track, lang: s.lang || '', forced: !!s.forced });
        });
        subtitleDone = true;
        renderTracks();
      })
      .catch(function () {
        if (token === playToken) {
          subtitleDone = true;
          renderTracks();
          $('track-note').textContent += ' ' + ui.text('couldNotRetrieveExternalSubtitles');
        }
      });
  }
  var playerVideo = $('video');
  let scrubbing = false;
  function clock(seconds) {
    const n = Math.floor(seconds || 0);
    const two = (x) => String(x).padStart(2, '0');
    return (n >= 3600 ? Math.floor(n / 3600) + ':' : '') +
      two(Math.floor(n / 60) % 60) + ':' + two(n % 60);
  }
  function paintTransport() {
    const v = playerVideo, slider = $('seek');
    const duration = Number.isFinite(v.duration) ? v.duration : 0;
    slider.disabled = !duration;
    slider.max = duration || 1;
    if (!scrubbing) slider.value = v.currentTime || 0;
    const value = Number(slider.value);
    slider.style.setProperty('--progress', (duration ? value * 100 / duration : 0) + '%');
    $('elapsed').textContent = clock(value);
    $('duration').textContent = clock(duration);
    slider.setAttribute('aria-valuetext', clock(value) + ' / ' + clock(duration));
    const label = v.paused ? ui.text('resume') : ui.text('pause');
    $('toggle-play').setAttribute('aria-label', label);
    $('toggle-play').title = label + ' ' + ui.text('spaceHint');
    $('play-symbol').setAttribute('d', v.paused ? 'M6 3L21 12L6 21Z' : 'M5 4H10V20H5ZM14 4H19V20H14Z');
  }
  function resumePlayback() {
    const token = playToken;
    const result = playerVideo.play();
    if (result) result.catch(() => {
      if (token === playToken && playerVideo.paused && !playerVideo.error)
        $('playstatus').textContent = ui.text('pressPlayToResume');
    });
  }
  function togglePlay() {
    if (playerVideo.paused) resumePlayback();
    else playerVideo.pause();
    revealChrome();
  }
  function seekTo(seconds, restart = false) {
    const v = playerVideo;
    if (!activeVideo || !Number.isFinite(v.duration) || v.duration <= 0) return;
    try {
      v.currentTime = Math.max(0, Math.min(v.duration - 0.1, seconds));
      if (restart) {
        saveLocal(catalog.resumeKey(activeTitleId, activeVideo), '0');
        lastSaved = 0;
        resumePlayback();
      }
    } catch {
      $('playstatus').textContent = ui.text('seekingIsUnavailableForThisVideo');
    }
    revealChrome();
  }
  $('restart').onclick = () => seekTo(0, true);
  $('toggle-play').onclick = togglePlay;
  $('jump-back').onclick = () => seekTo(playerVideo.currentTime - 10);
  $('jump-forward').onclick = () => seekTo(playerVideo.currentTime + 10);
  $('seek').oninput = () => { scrubbing = true; paintTransport(); };
  $('seek').onchange = () => { scrubbing = false; seekTo(Number($('seek').value)); };
  $('seek').onpointercancel = () => { scrubbing = false; paintTransport(); };
  $('rate').onchange = () => {
    try { playerVideo.playbackRate = Number($('rate').value); }
    catch { $('playstatus').textContent = ui.text('unsupportedPlaybackSpeed'); }
    $('rate').value = String(playerVideo.playbackRate);
    playerVideo.focus({ preventScroll: true });
  };
  $('volume').oninput = () => {
    playerVideo.muted = false;
    playerVideo.volume = pref.volume = Number($('volume').value);
  };
  $('volume').onchange = () => {
    try { localStorage.setItem('pch-language-v1', JSON.stringify(pref)); } catch {}
  };
  playerVideo.volume = $('volume').value = pref.volume;
  if (iosDevice) {
    $('volume').parentElement.hidden = true;
    if (playerVideo.webkitEnterFullscreen) {
      $('native-player').hidden = false;
      $('native-player').onclick = () => {
        optionsOpen(false);
        try { playerVideo.webkitEnterFullscreen(); }
        catch { $('playstatus').textContent = ui.text('nativeUnavailable'); }
      };
    }
  }
  playerVideo.onclick = () => {
    playerVideo.focus({ preventScroll: true });
    if (!iosDevice) togglePlay();
    else revealChrome();
  };
  $('transport').addEventListener('click', (event) => {
    if (event.detail && event.target.closest('button')) playerVideo.focus({ preventScroll: true });
  });
  ['timeupdate', 'durationchange', 'play', 'pause', 'seeked'].forEach((name) =>
    playerVideo.addEventListener(name, paintTransport),
  );
  playerVideo.addEventListener('ended', function () {
    if (
      !currentTitle ||
      !activeVideo ||
      currentTitle.id !== activeTitleId ||
      (avi ? !playerVideo.ended : mkv ? !mkv.ready || !playerVideo.ended : playerVideo.getAttribute('src') !== (activeVideo.url || '/video/' + activeVideo.id))
    )
      return;
    saveLocal(catalog.resumeKey(activeTitleId, activeVideo), '0');
    saveLocal(watchKey(currentTitle, activeVideo), 'yes');
    const x = currentTitle, following = x.videos[x.videos.indexOf(activeVideo) + 1];
    activeVideo = null;
    updateWatchUI();
    if (!following) return closePlayer();
    if (seasonOf(following) !== season) drawSeason(x, seasonOf(following), false);
    previousPlay = $('mark-' + following.id).closest('.episode-row').querySelector('.episode');
    if (x.type !== '2') return closePlayer();
    if (playerVideo.webkitDisplayingFullscreen) leaveNative();
    countdown(catalog.code(following) + '   ·   ' + clean(following.title), $('player'),
      () => play(following, true), closePlayer);
  });
  document.addEventListener('fullscreenchange', () => {
    if ($('detail').hidden || !currentTitle || activeVideo) return;
    updateWatchUI();
    // The page behind a fullscreen player cannot take focus until the exit has finished.
    if (!$('remove-layer') && previousPlay && document.body.contains(previousPlay)) previousPlay.focus();
  });
  $('send-tv').onclick = () => showTV(currentTitle, activeVideo);
  $('player-options').onclick = function () {
    var open = $('player-drawer').hidden;
    optionsOpen(open);
    if (open) {
      var target = $('audio-track').disabled ? $('subtitle-track') : $('audio-track');
      target.focus();
    } else playerVideo.focus();
  };
  $('fullscreen-toggle').onclick = function () {
    if ($('player').classList.contains('cinema')) {
      setCinema(false);
      leaveNative();
      $('player').scrollIntoView({ block: 'start' });
    } else enterCinema();
  };
  playerVideo.addEventListener('webkitbeginfullscreen', function () {
    nativeOwn = true;
  });
  playerVideo.addEventListener('webkitendfullscreen', function () {
    nativeOwn = false;
    if (activeVideo) setCinema(false);
  });
  playerVideo.addEventListener('pause', revealChrome);
  ['pointermove', 'pointerdown', 'touchstart', 'focusin', 'mousemove'].forEach(function (ev) {
    $('player').addEventListener(ev, revealChrome);
  });
  playerVideo.addEventListener('loadedmetadata', () => {
    if (activeVideo && !avi && !mkv && Number.isFinite(playerVideo.duration)) {
      const ms = catalog.resume(activeTitleId, activeVideo, playerVideo.duration * 1000);
      if (ms) {
        try {
          playerVideo.currentTime = ms / 1000;
        } catch {
          $('playstatus').textContent = ui.text('restartOnly');
        }
      }
    }
    renderTracks();
  });
  playerVideo.addEventListener('timeupdate', () => {
    if (Math.abs(playerVideo.currentTime * 1000 - lastSaved) >= 10000) checkpoint();
  });
  playerVideo.addEventListener('pause', checkpoint);
  window.addEventListener('pagehide', checkpoint);
  if (playerVideo.audioTracks && playerVideo.audioTracks.addEventListener) {
    playerVideo.audioTracks.addEventListener('addtrack', renderTracks);
    playerVideo.audioTracks.addEventListener('removetrack', renderTracks);
  }
  if (playerVideo.textTracks && playerVideo.textTracks.addEventListener) {
    playerVideo.textTracks.addEventListener('addtrack', renderTracks);
    playerVideo.textTracks.addEventListener('removetrack', renderTracks);
  }
  $('audio-track').onchange = function () {
    if (avi) return avi.change(avi.tracks[Number(this.value)]);
    if (mkv) return chooseMkvAudio(this.value);
    var a = arrayTracks(playerVideo.audioTracks);
    manualAudio = a[Number(this.value)] || null;
    renderTracks();
  };
  $('subtitle-track').onchange = function () {
    if (mkv) { manualSub = this.value; return chooseMkvSub(this.value); }
    var t = arrayTracks(playerVideo.textTracks).filter(function (x) {
      return x.kind === 'subtitles' || x.kind === 'captions' || x.kind === 'forced';
    });
    manualSub = this.value === 'off' ? 'off' : t[Number(this.value)] || 'off';
    renderTracks();
  };
  function muteText() {
    $('mute').textContent = playerVideo.muted ? ui.text('unmute') : ui.text('mute');
    $('mute').setAttribute('aria-pressed', playerVideo.muted ? 'true' : 'false');
  }
  $('mute').onclick = function () {
    playerVideo.muted = !playerVideo.muted;
    muteText();
  };
  playerVideo.addEventListener('volumechange', muteText);
  const language = $('ui-language');
  for (const { id, name } of ui.languages) language.add(new Option(name, id));
  language.value = ui.code;
  language.onchange = () => ui.select(language.value);
  const look = $('ui-theme');
  for (const name of theme.names) look.add(new Option(ui.text('theme.' + name), name));
  look.value = theme.current;
  look.onchange = () => theme.select(look.value);
  for (const option of $('rate').options) {
    option.textContent = Number(option.value).toLocaleString(ui.code) + '×';
  }
  function showSettings(open) {
    $('refresh-note').hidden = true;
    $('prefs').hidden = $('prefs-tools').hidden = !open;
    document.body.classList.toggle('in-settings', open);
    window.scrollTo(0, 0);
    $(open ? 'prefs-back' : 'settings-toggle').focus();
    if (open) showBoxState($('box-state'), getJson('/api/status'));
  }
  $('settings-toggle').onclick = () => showSettings(true);
  $('prefs-back').onclick = () => showSettings(false);
  // The Back of the browser or phone closes what is open, as Escape does, and leaves the page only from the catalog.
  const away = () => /in-settings|in-detail|music-open/.test(document.body.className);
  let returning = false;
  function syncHistory() {
    if (returning) return;
    if (away() && !history.state?.away) history.pushState({ away: true }, '');
    else if (!away() && history.state?.away) {
      returning = true;
      history.back();
    }
  }
  history.scrollRestoration = 'manual';
  window.addEventListener('popstate', () => {
    const dialog = document.querySelector('dialog[open]');
    if (returning) returning = false;
    else if (dialog) dialog.close();
    else if (away()) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27 }));
    syncHistory();
  });
  new MutationObserver(syncHistory).observe(document.body, { attributeFilter: ['class'] });
  syncHistory();
  $('pref-audio').value = pref.audio;
  $('pref-sub').value = pref.sub;
  function savePrefs() {
    pref.audio = $('pref-audio').value;
    pref.sub = $('pref-sub').value;
    try {
      localStorage.setItem('pch-language-v1', JSON.stringify(pref));
      $('pref-note').textContent = ui.text('savedOnThisDevice');
    } catch (e) {
      $('pref-note').textContent = ui.text('setForThisSession');
    }
    manualAudio = null;
    manualSub = null;
    if (mkv && mkv.ready) { chooseMkvAudio(); chooseMkvSub(); }
    renderTracks();
  }
  for (const [id, action] of [['power-reboot', 'reboot'], ['power-off', 'poweroff']])
    $(id).onclick = e => confirmPower(action, '', e.currentTarget, devices.open);
  $('find-videos').onclick = e => findVideos('', e.currentTarget, devices.open, () => location.reload());
  $('pref-audio').onchange = savePrefs;
  $('pref-sub').onchange = savePrefs;
  $('external-toggle').onclick = function () {
    var open = $('external-panel').hidden;
    $('external-panel').hidden = !open;
    this.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) $('copy-stream').focus();
  };
  $('copy-stream').onclick = function () {
    var input = $('stream-url');
    input.focus();
    input.select();
    input.setSelectionRange(0, input.value.length);
    try {
      if (document.execCommand('copy')) {
        $('copy-status').textContent = ui.text('linkCopied');
        return;
      }
    } catch (e) {}
    $('copy-status').textContent = ui.text('manualCopyHelp');
  };
  function streamHelp(message) {
    $('playstatus').textContent = message;
    $('playstatus').classList.add('warning');
    optionsOpen(true);
    if (iosDevice && !(activeVideo && activeVideo.plex)) {
      leaveNative();
      setCinema(false);
      $('external-panel').hidden = false;
      $('external-toggle').setAttribute('aria-expanded', 'true');
      $('vlc-open').scrollIntoView({ block: 'center' });
    }
    revealChrome();
  }
  playerVideo.addEventListener('error', function () {
    if (!activeVideo || $('player').hidden) return;
    clearTimeout(streamTimer);
    const error = playerVideo.error;
    if (error && error.code === 2) {
      streamHelp(ui.text('connectionLost'));
      return;
    }
    streamHelp(
      iosDevice
        ? ui.text('browserPlaybackError')
        : ui.text('unsupportedVideoFormat'),
    );
  });
  playerVideo.addEventListener('playing', function () {
    clearTimeout(streamTimer);
    $('playstatus').classList.remove('warning');
    $('playstatus').textContent = '';
    renderTracks();
    revealChrome();
  });
  $('vlc-open').onclick = function () {
    clearTimeout(streamTimer);
    var v = $('video');
    v.pause();
    leaveNative();
    setCinema(false);
  };
  $('back').onclick = back;
  $('close-player').onclick = closePlayer;
  Array.prototype.forEach.call(document.querySelectorAll('.tab[data-filter]'), function (b) {
    b.onclick = function () {
      filter = b.dataset.filter;
      Array.prototype.forEach.call(document.querySelectorAll('.tab[data-filter]'), function (x) {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      render();
    };
  });
  $('search').addEventListener('input', render);
  $('sort').onchange = () => {
    saveLocal('sort', $('sort').value);
    render();
  };
  $('genres').addEventListener('change', render);
  function visible(e) {
    return !e.disabled && e.getClientRects().length && !e.closest('[hidden]');
  }
  function move(dir) {
    var cur = document.activeElement,
      scope = $('player').classList.contains('cinema') ? $('player') : document,
      items = Array.prototype.filter.call(
        scope.querySelectorAll('button,input,select,video[tabindex],a[href]'),
        visible,
      );
    if (!items.length) return;
    if (items.indexOf(cur) < 0) {
      items[0].focus();
      return;
    }
    var r = cur.getBoundingClientRect(),
      cx = r.left + r.width / 2,
      cy = r.top + r.height / 2,
      best = null,
      score = Infinity;
    items.forEach(function (e) {
      if (e === cur) return;
      var q = e.getBoundingClientRect(),
        dx = q.left + q.width / 2 - cx,
        dy = q.top + q.height / 2 - cy;
      var main = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy,
        side = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
      if (main < 8) return;
      var s = main + side * 2.7 + (side * side) / Math.max(30, main);
      if (s < score) {
        score = s;
        best = e;
      }
    });
    if (best) {
      best.focus();
      best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  document.addEventListener('keydown', function (e) {
    if ($('pch-remote').open || $('tv-picker').open || $('device-panel').open) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return; // Alt+← stays the browser's own Back.
    var key = e.key,
      code = e.keyCode,
      focused = document.activeElement,
      typing = focused.tagName === 'INPUT' && focused.type !== 'range';
    if (activeVideo) {
      revealChrome();
      const target = document.activeElement;
      if (target === playerVideo || target === document.body || target === $('seek')) {
        if ([' ', 'Home', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(key)) {
          e.preventDefault();
          if (key === 'Home') seekTo(0, true);
          else if (key === 'ArrowLeft' || key === 'ArrowRight')
            seekTo(playerVideo.currentTime + (key === 'ArrowLeft' ? -10 : 10));
          else if (!e.repeat) togglePlay();
          return;
        }
      }
      if (key.toLowerCase() === 'm' && !typing && target.tagName !== 'SELECT') {
        $('mute').click();
        return;
      }
      if (
        (key === 'Escape' || key === 'Backspace' || code === 10009) &&
        !typing
      ) {
        e.preventDefault();
        if (!$('player-drawer').hidden) {
          optionsOpen(false);
          playerVideo.focus();
        } else closePlayer();
        return;
      }
      if ($('player').classList.contains('cinema') && e.key === 'Tab') {
        var items = Array.prototype.filter.call(
          $('player').querySelectorAll('button,input,select,video[tabindex]'),
          visible,
        );
        if (
          items.length &&
          ((e.shiftKey && document.activeElement === items[0]) ||
            (!e.shiftKey && document.activeElement === items[items.length - 1]))
        ) {
          e.preventDefault();
          items[e.shiftKey ? items.length - 1 : 0].focus();
          return;
        }
      }
    }
    if (
      (key === 'Escape' || key === 'Backspace' || code === 10009) &&
      !typing &&
      (!$('detail').hidden || !$('prefs').hidden)
    ) {
      e.preventDefault();
      if ($('detail').hidden) showSettings(false);
      else back();
      return;
    }
    var dirs = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' },
      dir =
        dirs[code] || { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[key];
    if (!dir) return;
    var active = document.activeElement;
    if (active.tagName === 'VIDEO') {
      if (activeVideo && (dir === 'up' || dir === 'down')) {
        e.preventDefault();
        optionsOpen(true);
        const select =
          dir === 'up' && !$('audio-track').disabled ? $('audio-track') : $('subtitle-track');
        (select.disabled ? $('mute') : select).focus();
      }
      return;
    }
    if (
      (active.tagName === 'SELECT' && (dir === 'up' || dir === 'down')) ||
      (active.tagName === 'INPUT' && (dir === 'left' || dir === 'right'))
    )
      return;
    e.preventDefault();
    move(dir);
  });
  getJson('/api/catalog')
    .then(function (d) {
      ownList = JSON.stringify(d);
      popcorn = all = catalog.load(d);
      $('device-settings').hidden = !d.canPair;
      $('power').hidden = !d.canPair && !d.canPower;
      $('sort').value = catalog.order();
      showSource();
      if (plex.linked) plex.load().then(showPlex, showPlex);
      catalog.share('', remoteChange);
      var first = $('grid').querySelector('button');
      if (first && !matchMedia('(pointer:coarse)').matches) first.focus({ preventScroll: true });
    })
    .catch(function () {
      $('status').textContent = ui.text('popcornNmjDatabaseUnavailable') + ' ';
      const retry = make('button', 'action', ui.text('retry'));
      retry.onclick = () => location.reload();
      $('status').appendChild(retry);
    });
})();
