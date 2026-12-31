// The same two-step confirmation on web and Tizen. No paths leave the client.
function confirmRemoval(movie, address, trigger, done) {
  if (!movie.canDelete || movie.type !== '1' || $('remove-layer')) return;
  const layer = make('div', 'remove-layer'), box = make('section', 'remove-box');
  layer.id = 'remove-layer';
  box.setAttribute('role','alertdialog');
  box.setAttribute('aria-modal','true');
  box.setAttribute('aria-labelledby','remove-question');
  const question = make('h2', '', 'Biztosan törlöd ezt a filmet?');
  question.id = 'remove-question';
  const title = make('strong', '', movie.title);
  const info = make('p', '', 'A fájlok ellenőrzése…');
  info.setAttribute('aria-live','polite');
  const paths = make('div', 'remove-files');
  const controls = make('div', 'remove-actions');
  const cancel = make('button', '', 'Mégsem'), yes = make('button', '', 'OK');
  yes.disabled = true;
  controls.append(cancel, yes);
  box.append(question, title, info, paths, controls);
  layer.appendChild(box);
  document.body.appendChild(layer);
  let busy = false, token = '', finished = false;
  function close() {
    if (busy) return;
    document.removeEventListener('keydown', keys, true);
    layer.remove();
    if (finished) done();
    else trigger.focus();
  }
  function keys(e) {
    e.stopImmediatePropagation();
    e.preventDefault();
    if (busy) return;
    const k = e.keyCode;
    if ([8,27,10009].includes(k)) close();
    else if (k === 37) cancel.focus();
    else if (k === 39 && !yes.disabled) yes.focus();
    else if (k === 9) (document.activeElement === cancel && !yes.disabled ? yes : cancel).focus();
    else if (k === 40 || k === 38) paths.scrollTop += (k === 40 ? 1 : -1) * paths.clientHeight * 0.8;
    else if (!e.repeat && (k === 13 || k === 32))
      (document.activeElement === yes ? yes : cancel).click();
  }
  function request(value) {
    return new Promise((resolve,reject) => {
      const r = new XMLHttpRequest();
      r.open('POST', address + '/api/remove/' + Number(movie.id));
      r.setRequestHeader('X-Filmora-Remove', value);
      r.timeout = 30000;
      r.onerror = r.ontimeout = () => reject(Error('network'));
      r.onload = () => {
        try {
          if (r.status !== 200) throw Error('HTTP');
          resolve(JSON.parse(r.responseText));
        } catch (e) { reject(e); }
      };
      r.send();
    });
  }
  function message(text) {
    question.textContent = finished ? 'A film kikerült a katalógusból' : 'Törlés';
    info.textContent = text;
    yes.hidden = true;
    cancel.textContent = 'Bezárás';
    cancel.disabled = busy = false;
    cancel.focus();
  }
  cancel.onclick = close;
  document.addEventListener('keydown',keys,true);
  cancel.focus();
  request('preview').then(p => {
    if (!layer.isConnected) return;
    if (p.state !== 'preview' || p.id !== movie.id || clean(p.title) !== movie.title ||
        !p.paths.length || !/^[0-9a-f]{32}$/.test(p.token)) {
      message('A film fájljai nem törölhetők biztonságosan. A tartalom változatlan.');
      return;
    }
    info.textContent = 'A film végleg törlődik a katalógusból és a Popcorn merevlemezéről. ' +
      p.paths.length + ' elem · ' + (p.bytes / 1e9).toFixed(2).replace('.',',') + ' GB.' +
      (p.shared ? ' A közös mappa és a többi fájl megmarad.' : '');
    p.paths.forEach(path => paths.appendChild(make('div','',path)));
    token = p.token;
    yes.disabled = false;
  }).catch(() => { if (layer.isConnected) message('Az ellenőrzés sikertelen. Törlés nem indult.'); });
  yes.onclick = async () => {
    if (busy || !token) return;
    busy = cancel.disabled = yes.disabled = true;
    info.textContent = 'Törlés folyamatban…';
    try {
      const result = await request(token);
      busy = false;
      finished = ['deleted','cleanup'].includes(result.state);
      if (finished) {
        catalog.save('fav.' + movie.id,'no');
        movie.videos.forEach(v => {
          catalog.save(catalog.watchKey(movie.id,v),'no');
          catalog.save(catalog.resumeKey(movie.id,v),'0');
        });
        if (result.state === 'deleted') return close();
        message('Néhány fájl vagy mappa megmaradt. Ellenőrizd a lemezt.');
      } else if (result.state === 'recovery') {
        message('A visszaállítás elakadt. Ellenőrizd a .filmora-pending mappát a Popcornon.');
      } else {
        message('A törlés elmaradt. Frissítsd az adatlapot, és ellenőrizd a fájlokat.');
      }
    } catch { message('A törlés eredménye ismeretlen. Frissítsd a katalógust az ellenőrzéshez.'); }
  };
}
