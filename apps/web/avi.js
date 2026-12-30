  // Legacy AVI video is decoded by a local worker. The audio element's clock drives the canvas.
  let avi = null;
  function canUseAvi(v) {
    return v.format?.toLowerCase() === 'avi' && window.Worker && window.WebAssembly &&
      !!(window.ManagedMediaSource || window.MediaSource);
  }

  function drawAviFrame(ctx, f, image) {
    if (f.bitDepth !== 8 || f.chromaSubsampling !== '420') throw Error('Unsupported AVI pixels');
    if (!image || image.width !== f.width || image.height !== f.height) {
      ctx.canvas.width = f.width;
      ctx.canvas.height = f.height;
      image = ctx.createImageData(f.width, f.height);
      const ratio = f.sarNum && f.sarDen ? f.sarNum / f.sarDen : 1;
      ctx.canvas.style.setProperty('--ratio', f.width * ratio / f.height);
    }
    const pixels = image.data, full = f.colorRange === 'full';
    const scale = full ? 1 : 255 / 219, color = full ? 1 : 255 / 224;
    const hd = f.colorMatrix === 'bt709';
    let j = 0;
    for (let y = 0; y < f.height; y++) {
      const row = y * f.yStride, uRow = (y >> 1) * f.uStride, vRow = (y >> 1) * f.vStride;
      for (let x = 0; x < f.width; x++) {
        const l = (f.y[row+x] - (full ? 0 : 16)) * scale;
        const u = (f.u[uRow+(x>>1)] - 128) * color, v = (f.v[vRow+(x>>1)] - 128) * color;
        pixels[j++] = l + (hd ? 1.5748 : 1.402) * v;
        pixels[j++] = l - (hd ? 0.1873 : 0.3441) * u - (hd ? 0.4681 : 0.7141) * v;
        pixels[j++] = l + (hd ? 1.8556 : 1.772) * u;
        pixels[j++] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return image;
  }

  function startAvi(video, token) {
    const software = video.format.toLowerCase() === 'avi';
    const subtitles = new Map();
    const el = playerVideo, canvas = $('avi-canvas'), caption = $('avi-caption');
    const ctx = canvas.getContext('2d', {alpha:false});
    const controller = new AbortController(), {signal} = controller;
    const source = new (window.ManagedMediaSource || window.MediaSource)();
    const url = URL.createObjectURL(source), endpoint = mediaUrl(video);
    let decoder, buffer, image, raf, frames = [], audioEnd = 0, audioDone = false, videoDone = false;
    let seek = null, epoch = 0, failed = false, duration = 0, displayed = -1;
    const alive = () => token === playToken && !signal.aborted;
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    const reset = () => {
      for (const {track, cues} of subtitles.values()) {
        for (const cue of cues) track.removeCue(cue);
        cues.length = 0;
      }
      epoch++;
      seek = el.currentTime;
      frames = [];
      displayed = -1;
    };
    function close() {
      if (signal.aborted) return;
      controller.abort();
      cancelAnimationFrame(raf);
      el.removeEventListener('seeking', reset);
      if (decoder) decoder.destroy().catch(() => {});
      frames = [];
      URL.revokeObjectURL(url);
      canvas.width = canvas.height = 1;
      caption.textContent = '';
      $('player').classList.remove('avi');
      $('native-player').hidden = !iosDevice || !el.webkitEnterFullscreen;
      el.disableRemotePlayback = false;
    }
    function fail(err) {
      if (!alive() || failed) return;
      failed = true;
      console.warn('AVI', err?.message);
      el.pause();
      clearTimeout(streamTimer);
      close();
      streamHelp('A videó nem játszható le ezen az eszközön. Próbáld meg VLC-ben.');
    }
    avi = {close, tracks: [], selected: null, change(track) {
      if (!track || !alive()) return;
      avi.selected = track;
      reset();
    }};
    $('player').classList.toggle('avi', software);
    $('native-player').hidden = true;
    $('playstatus').textContent = software ? 'AVI megnyitása a Popcornról…' : 'A hangsáv előkészítése…';
    $('avi-screen').onclick = () => el.click();
    function paint() {
      if (!alive()) return;
      const ms = el.currentTime * 1000;
      let frame;
      while (frames.length && frames[0].ptsMs <= ms + 18) frame = frames.shift();
      if (frame) {
        image = drawAviFrame(ctx, frame, image);
        displayed = frame.ptsMs;
      }
      const sub = Array.from(el.textTracks).find(t => t.mode === 'showing');
      const line = Array.from(sub?.activeCues || [], c => c.getCueAsHTML?.().textContent || c.text).join('\n');
      if (caption.textContent !== line) caption.textContent = line;
      raf = requestAnimationFrame(() => { try { paint(); } catch (e) { fail(e); } });
    }
    async function update(fn) {
      if (!alive()) return;
      await new Promise((resolve,reject) => {
        const done = () => {
          signal.removeEventListener('abort', done);
          buffer.removeEventListener('updateend', done);
          resolve();
        };
        buffer.addEventListener('updateend', done);
        signal.addEventListener('abort', done, {once:true});
        try { fn(); } catch (e) { done(); reject(e); }
      });
    }
    function addSubtitles(list) {
      for (const row of list || []) {
        if (row.type === 'header' && !subtitles.has(row.streamIndex)) {
          const node = make('track');
          node.kind = 'subtitles';
          node.label = (row.title || row.language || 'Felirat') + (row.flags?.forced ? ' · forced' : '');
          node.srclang = row.language || 'und';
          node.src = 'data:text/vtt,WEBVTT%0A%0A';
          el.appendChild(node);
          subtitles.set(row.streamIndex,{track:node.track,cues:[]});
        }
        const sub = subtitles.get(row.streamIndex);
        if (!sub || row.type !== 'dialogue' || row.end <= row.start) continue;
        const text = row.content.replace(/^(?:[^,]*,){8}/, '').replace(/\{\\[^}]*\}/g,'').replace(/\\[Nn]/g,'\n');
        const cue = new VTTCue(row.start/1000, row.end/1000, text);
        sub.track.addCue(cue);
        sub.cues.push(cue);
        while (sub.cues.length && sub.cues[0].endTime < el.currentTime-60)
          sub.track.removeCue(sub.cues.shift());
      }
    }
    async function append(chunk) {
      addSubtitles(chunk.subtitles);
      if (chunk.data?.byteLength) await update(() => buffer.appendBuffer(chunk.data));
      audioDone = chunk.finished;
      audioEnd = Math.max(audioEnd, chunk.pts + chunk.duration);
    }
    async function pump() {
      while (alive()) {
        const now = el.currentTime, serial = epoch;
        if (seek !== null) {
          const target = seek;
          seek = null;
          if (buffer.buffered.length) await update(() => buffer.remove(0, duration+1));
          if (!alive() || serial !== epoch) continue;
          await decoder.setAudioStreamIndex(avi.selected.streamIndex);
          if (!alive() || serial !== epoch) continue;
          const chunk = await decoder.seek(target);
          if (!alive() || serial !== epoch) continue;
          videoDone = audioDone = false;
          audioEnd = 0;
          await append(chunk);
          continue;
        }
        if (!audioDone && audioEnd < now + 4) {
          const chunk = await decoder.read();
          if (!alive() || serial !== epoch) continue;
          await append(chunk);
          if (!chunk.backpressure) continue;
        }
        if (software && !videoDone && frames.length < 8 && (!el.paused || displayed < 0 || !frames.length)) {
          const batch = await decoder.readVideo({maxFrames: 5, fromMs: now*1000});
          if (!alive() || serial !== epoch) continue;
          frames.push(...batch.frames);
          videoDone = batch.finished;
          if (displayed < 0 && frames.length && el.paused) {
            image = drawAviFrame(ctx, frames[0], image);
            displayed = frames[0].ptsMs;
          }
          if (batch.frames.length) continue;
        }
        if ((!software || videoDone) && audioDone && source.readyState === 'open' && !buffer.updating)
          source.endOfStream();
        if (!audioDone && buffer.buffered.length && now > buffer.buffered.start(0) + 32)
          await update(() => buffer.remove(0,now-12));
        await delay(el.paused ? 90 : 16);
      }
    }
    async function open() {
      const root = location.origin + '/avi-0822/';
      const [lib, head] = await Promise.all([import('/avi-0822/index.js?v=2'),
        fetch(endpoint,{method:'HEAD',signal})]);
      if (!alive()) return;
      const length = Number(head.headers.get('Content-Length'));
      if (!head.ok || !Number.isSafeInteger(length) || length < 1) throw Error('AVI size');
      const read = async (offset,size) => {
        if (offset >= length || !size) return new ArrayBuffer(0);
        const end = Math.min(length,offset+size)-1;
        const response = await fetch(endpoint,{signal,headers:{Range:'bytes='+offset+'-'+end}});
        if (response.status !== 206) throw Error('AVI byte range');
        return response.arrayBuffer();
      };
      decoder = await lib.makeRemuxer({publicPath:root,workerUrl:root+'worker.js?v=2',
        workerOptions:{type:'module'}, length, read, bufferSize:1048576, video: software ? 'software' : 'passthrough', lateAttachments:true, audioCodecs:[]});
      if (!alive()) return decoder.destroy();
      const init = await decoder.init();
      if (!alive()) return;
      duration = init.info.input.duration;
      if (!init.hasAudio || !duration || !ctx) throw Error('AVI tracks');
      avi.tracks = init.audioStreams;
      avi.selected = avi.tracks.find(t => lang(t) === pref.audio) || avi.tracks[0];
      const codecs = [init.info.output.videoMimeType,init.info.output.audioMimeType].filter(Boolean).join(',');
      buffer = source.addSourceBuffer((software ? 'audio' : 'video')+'/mp4; codecs="'+codecs+'"');
      addSubtitles(init.subtitles);
      buffer.timestampOffset = init.timestampOffset;
      source.duration = duration;
      await update(() => buffer.appendBuffer(init.data));
      if (!alive()) return;
      renderTracks();
      if (software) paint();
      el.addEventListener('seeking', reset);
      const start = catalog.resume(activeTitleId, video, duration*1000)/1000;
      if (start) el.currentTime = start;
      else if (avi.selected.streamIndex !== init.audioStreamIndex) reset();
      await pump();
    }
    source.addEventListener('sourceopen', () => open().catch(fail), {once:true,signal});
    el.disableRemotePlayback = true;
    el.src = url;
    el.load();
    return el.play();
  }
