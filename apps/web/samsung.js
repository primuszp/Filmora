  // TV playback uses the original file. Never send the browser's blob URL.
  async function showTV(title, video) {
    const modal = $('tv-picker'), list = $('tv-list'), note = $('tv-note');
    if (modal.open || !video?.available) return;
    const session = new AbortController();
    const messages = {
      offline: 'Nem érhető el', busy: 'Másik videó fut', playing: 'Lejátszás a tévén',
      paused: 'Szünet', loading: 'Kapcsolódás…', stopped: 'Indítás a tévén',
      rejected: 'A tévé elutasította a kérést', error: 'Kapcsolati hiba',
    };
    async function request(url, method='GET') {
      const r = await fetch(url,{method,signal:session.signal,cache:'no-store',redirect:'error',
        headers:{'X-Filmora-Player':'tv'}});
      if (!r.ok) throw Error('TV request');
      return r.json();
    }
    function addScreen(tv) {
      const row = make('div','tv-target'), block = make('div','');
      const info = make('small','','Ellenőrzés…');
      const main = make('button','action','…'), stop = make('button','action','Leállítás');
      main.disabled = stop.hidden = true;
      main.dataset.tv = tv.id;
      stop.dataset.stop = tv.id;
      block.append(make('strong','',tv.name),info);
      row.append(block,main,stop);
      list.append(row);
      let state, timer, pending=false, attempts=0;
      async function send(op) {
        if (pending || session.signal.aborted) return;
        pending = main.disabled = stop.disabled = true;
        clearTimeout(timer);
        if (op !== 'status') info.textContent = 'Kapcsolódás…';
        try {
          const result = await request('/api/tv/'+tv.id+'/'+op+'/'+video.id,op==='status'?'GET':'POST');
          if (session.signal.aborted) return;
          state = result.state;
        } catch { state='error'; }
        if (session.signal.aborted) return;
        if (op==='play' && state==='loading') attempts=8;
        if (op==='stop' || state==='playing' || state==='paused') attempts=0;
        if (state==='stopped' && attempts>0) state='loading';
        if (state==='loading' && attempts>0 && --attempts===0) state='rejected';
        if (state==='playing' && activeVideo?.id===video.id && !playerVideo.paused) playerVideo.pause();
        row.dataset.state = state;
        info.textContent = messages[state] || messages.error;
        const connected = state==='playing'||state==='paused';
        main.textContent = state==='playing'?'Szünet':state==='paused'?'Folytatás':
          state==='stopped'?'Indítás':state==='loading'?'…':'Frissítés';
        stop.hidden = !connected;
        main.disabled = state==='loading';
        pending = stop.disabled = false;
        if (state==='loading' || connected)
          timer=setTimeout(()=>send('status'),connected?3500:1100);
      }
      main.onclick = () => send(state==='playing'?'pause':state==='paused'||state==='stopped'?'play':'status');
      stop.onclick = () => send('stop');
      session.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
      send('status');
    }
    $('tv-name').textContent = title.title + (video.episode ? ' · '+video.season+'. évad, '+video.episode+'. rész' : '');
    list.replaceChildren();
    note.textContent = 'A tévé közvetlenül a Popcornról, az elejétől nyitja meg a filmet. Az indítás átválthatja a tévé képét.';
    const air = $('tv-airplay');
    air.hidden = activeVideo?.id !== video.id || !playerVideo.webkitShowPlaybackTargetPicker ||
      !playerVideo.currentSrc.startsWith(location.origin+'/video/');
    air.onclick = () => {modal.close();playerVideo.webkitShowPlaybackTargetPicker();};
    $('tv-hint').textContent = 'Ha a tévé nem támogatja a fájlt, indítsd el a Böngésző gombbal. iPhone-on a Vezérlőközpont → Képernyőtükrözés menüben válassz tévét.';
    $('tv-close').onclick=()=>modal.close();
    modal.onclose=()=>session.abort();
    modal.showModal();
    try {
      const screens=await request('/api/tv');
      if (session.signal.aborted) return;
      if (!screens.length) note.textContent='Nincs beállított Samsung tévé. A kiszolgálón a samsung.conf fájlban adhatsz meg készülékeket.';
      screens.forEach(addScreen);
    } catch { if(!session.signal.aborted) note.textContent='A tévélista nem érhető el. Ellenőrizd a Filmora kiszolgálót.'; }
  }
