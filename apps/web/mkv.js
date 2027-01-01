  // A-210 sends byte ranges. Shaka demuxes MKV locally using Media Source.
  let mkv = null, releasing = null, mediaReady = false;

  function useMkv(v) {
    return String(v.format).toLowerCase() === 'mkv' && !!window.shaka &&
      !!(window.ManagedMediaSource || window.MediaSource) && shaka.Player.isBrowserSupported();
  }

  function closeMkv() {
    if (!mkv) return;
    const session = mkv;
    mkv = null;
    playerVideo.autoplay = false;
    releasing = session.player.destroy().catch(() => {}).finally(() => {
      playerVideo.disableRemotePlayback = false;
      releasing = null;
    });
  }

  function mkvMenus() {
    const audio = $('audio-track'), subs = $('subtitle-track');
    audio.replaceChildren();
    subs.replaceChildren();
    option(subs, 'off', ui.text('disabled'));
    audio.disabled = subs.disabled = true;
    if (!mkv.ready) {
      $('track-note').textContent = ui.text('lookingForMkvTracks');
      return;
    }
    const p = mkv.player;
    const variants = p.getVariantTracks(), texts = p.getTextTracks();
    variants.forEach((v, i) => {
      option(audio, String(v.id), trackLabel(v, i, false) + (v.audioCodec ? ' · ' + v.audioCodec.toUpperCase() : ''));
      if (v.active) audio.value = String(v.id);
    });
    texts.forEach((t, i) => {
      option(subs, String(t.id), trackLabel(t, i, true));
      if (t.active) subs.value = String(t.id);
    });
    audio.disabled = variants.length < 2;
    subs.disabled = !texts.length;
    $('track-note').textContent = mkv.note || ui.text('mkvTrackHelp');
  }

  function chooseMkvSub(value) {
    const p = mkv.player, texts = p.getTextTracks();
    const pick = value !== undefined ? texts.find(t => String(t.id) === value) :
      pref.sub === 'forced' ? texts.find(t => forced(t) && lang(t) === 'hu') :
      texts.find(t => lang(t) === pref.sub && !forced(t)) || texts.find(t => lang(t) === pref.sub);
    p.selectTextTrack(pick || null);
    mkv.note = value === undefined && pref.sub === 'forced' && !pick ?
      ui.text('mkvForcedMissing') : '';
    $('subtitle-track').value = pick ? String(pick.id) : 'off';
  }

  function chooseMkvAudio(value) {
    const p = mkv.player, variants = p.getVariantTracks();
    const pick = value === undefined ? variants.find(t => lang(t) === pref.audio) :
      variants.find(t => String(t.id) === value);
    if (pick && !pick.active) p.selectVariantTrack(pick, true);
    if (pick) $('audio-track').value = String(pick.id);
  }

  async function startMkv(video, token) {
    const alive = () => token === playToken && activeVideo === video;
    function failure() {
      if (!alive()) return;
      clearTimeout(streamTimer);
      streamHelp(ui.text('mkvPlaybackError'));
    }
    try {
      if (!mediaReady) {
        shaka.polyfill.installAll();
        mediaReady = true;
      }
      const p = new shaka.Player();
      mkv = { player: p, ready: false, note: '' };
      const sidecars = getJson('/api/subtitles/' + video.id).catch(() => ({}));
      p.configure({
        preferredAudioLanguage: pref.audio === 'auto' ? '' : pref.audio,
        abr: { enabled: false },
        streaming: { bufferingGoal: 18, rebufferingGoal: 1.5, bufferBehind: 15 },
      });
      p.addEventListener('error', e => {
        if (e.detail.severity === shaka.util.Error.Severity.CRITICAL) failure();
      });
      if (window.ManagedMediaSource) playerVideo.disableRemotePlayback = true;
      playerVideo.autoplay = true;
      await p.attach(playerVideo);
      if (!alive()) return;
      const start = catalog.resume(activeTitleId, video) / 1000;
      await p.load(mediaUrl(video), start, 'video/x-matroska');
      if (!alive()) return;
      // If the MKV parser finds no browser audio (for example DTS), preserve
      // the picture and let the local decoder provide an AAC track.
      if (window.WebAssembly && window.Worker && !p.getVariantTracks().some(t => t.audioCodec)) {
        closeMkv();
        await releasing;
        if (alive()) beginStream(video, token, playerVideo, '/video/' + video.id, true);
        return;
      }
      mkv.ready = true;
      chooseMkvAudio();
      renderTracks();
      chooseMkvSub();
      const playback = playerVideo.play();
      if (playback) playback.catch(e => {
        if (!alive() || !playerVideo.paused) return;
        if (e.name !== 'NotAllowedError') return failure();
        $('playstatus').textContent = ui.text('tapToPlay');
        revealChrome();
      });
      for (const s of (await sidecars).subtitles || []) {
        if (!alive()) return;
        const url = location.origin + '/subtitle/' + video.id + '/' + s.id;
        try {
          await p.addTextTrackAsync(url, s.lang || 'und', 'subtitles', 'text/vtt', '', s.label, !!s.forced);
        } catch { if (alive()) mkv.note = ui.text('externalTrackError'); }
      }
      if (!alive()) return;
      if (!manualSub) chooseMkvSub();
      renderTracks();
    } catch { failure(); }
  }
