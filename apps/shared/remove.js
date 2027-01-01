// One confirmation dialog on web and Tizen. Cancel has the initial focus.
function confirmBox(heading, trigger, done, ...body) {
  const layer = make('div', 'remove-layer'), box = make('section', 'remove-box');
  layer.id = 'remove-layer';
  box.setAttribute('role','alertdialog');
  box.setAttribute('aria-modal','true');
  box.setAttribute('aria-labelledby','remove-question');
  const question = make('h2', '', heading);
  question.id = 'remove-question';
  const controls = make('div', 'remove-actions');
  const cancel = make('button', '', ui.text('dismiss')), yes = make('button', '', 'OK');
  controls.append(cancel, yes);
  box.append(question, ...body, controls);
  layer.appendChild(box);
  document.body.appendChild(layer);
  const dialog = { layer, question, cancel, yes, busy: false, finished: false, close, message };
  function close() {
    if (dialog.busy) return;
    document.removeEventListener('keydown', keys, true);
    layer.remove();
    if (dialog.finished) done();
    else trigger.focus();
  }
  function keys(e) {
    e.stopImmediatePropagation();
    e.preventDefault();
    if (dialog.busy) return;
    const k = e.keyCode;
    if ([8,27,10009].includes(k)) close();
    else if (k === 37) cancel.focus();
    else if (k === 39 && !yes.disabled) yes.focus();
    else if (k === 9) (document.activeElement === cancel && !yes.disabled ? yes : cancel).focus();
    else if (k === 40 || k === 38) {
      const list = box.querySelector('.remove-files');
      if (list) list.scrollTop += (k === 40 ? 1 : -1) * list.clientHeight * 0.8;
    }
    else if (!e.repeat && (k === 13 || k === 32))
      (document.activeElement === yes ? yes : cancel).click();
  }
  function message(title, info, text) {
    question.textContent = title;
    info.textContent = text;
    yes.hidden = true;
    cancel.textContent = ui.text('close');
    cancel.disabled = dialog.busy = false;
    cancel.focus();
  }
  cancel.onclick = close;
  document.addEventListener('keydown',keys,true);
  cancel.focus();
  return dialog;
}
function confirmRequest(url, header, value) {
  return new Promise((resolve,reject) => {
    const r = new XMLHttpRequest();
    r.open('POST', url);
    r.setRequestHeader(header, value);
    r.timeout = 30000;
    r.onerror = r.ontimeout = () => reject(Error('network'));
    r.onload = () => {
      try {
        if (r.status !== 200) throw Error('HTTP ' + r.status);
        resolve(JSON.parse(r.responseText));
      } catch (e) { reject(e); }
    };
    r.send();
  });
}
// Starts the next episode after ten seconds, unless it is stopped. The player may be the parent.
function countdown(text, parent, go, stop) {
  const info = make('p', '', '');
  const dialog = confirmBox(ui.text('nextEpisode'), { focus: stop }, go, make('strong', '', text), info);
  let left = 10;
  const paint = () => { info.textContent = ui.text('startsIn', left); };
  const timer = setInterval(() => {
    if (!dialog.layer.isConnected) return clearInterval(timer);
    left--;
    if (document.hidden) dialog.close();
    else if (left > 0) paint();
    else dialog.yes.click();
  }, 1000);
  dialog.layer.classList.add('countdown', 'safe');
  dialog.yes.textContent = ui.text('play');
  dialog.yes.onclick = () => {
    dialog.finished = true;
    clearInterval(timer);
    dialog.close();
  };
  paint();
  parent.appendChild(dialog.layer);
  dialog.yes.focus();
}
// New videos: the computer with tools/sync_library.py --watch looks them up, then adds them on request.
function findVideos(address, trigger, pair, done) {
  if ($('remove-layer')) return;
  const info = make('p', '', ui.text('syncSearching'));
  info.setAttribute('aria-live', 'polite');
  const rows = make('div', 'remove-files');
  const dialog = confirmBox(ui.text('findVideos'), trigger, done, info, rows);
  const open = () => dialog.layer.isConnected;
  const say = (text) => dialog.message(ui.text('findVideos'), info, text);
  dialog.yes.hidden = true;
  dialog.layer.classList.add('safe');
  async function ask(action) {
    const sent = await confirmRequest(address + '/api/remove/browser', 'X-Filmora-Pair', action);
    if (sent.state !== 'accepted') throw Error(sent.state);
    // The computer answers within seconds. Looking up many titles can take minutes.
    for (let until = Date.now() + 30000, working = false; open() && Date.now() < until;) {
      await new Promise((ok) => setTimeout(ok, 2000));
      const r = await getJson(address + '/api/sync').catch(() => null);
      if (!r || r.id !== sent.id) continue;
      if (r.state !== 'working') return r;
      if (!working) until = Date.now() + 900000;
      working = true;
    }
    throw Error('unavailable');
  }
  function list(r) {
    rows.textContent = '';
    r.done.forEach((text) => rows.appendChild(make('div', '', text)));
    r.unsure.forEach((text) => rows.appendChild(make('div', '', ui.text('syncUnsure') + ' ' + text)));
  }
  async function run(action) {
    try {
      const r = await ask(action);
      if (!open()) return;
      if (r.state !== 'done') return say(r.text);
      list(r);
      if (action === 'add') {
        dialog.finished = r.done.length > 0;
        return say(ui.text('syncAdded', r.done.length));
      }
      if (!r.done.length) return say(ui.text('syncNothing'));
      info.textContent = ui.text('syncFound', r.done.length);
      dialog.yes.textContent = ui.text('syncAdd');
      dialog.yes.hidden = false;
      dialog.yes.focus();
    } catch (e) {
      if (!open()) return;
      if (e.message === 'HTTP 403' && pair) {
        dialog.close();
        pair(() => findVideos(address, trigger, null, done));
      } else say(ui.text('syncUnavailable'));
    }
  }
  dialog.yes.onclick = () => {
    // The computer goes on even when nobody waits for it, so the dialog can be closed.
    dialog.yes.hidden = true;
    dialog.cancel.focus();
    info.textContent = ui.text('syncAdding');
    run('add');
  };
  run('scan');
}
// action: reboot or poweroff. A browser without permission is sent to pairing first.
function confirmPower(action, address, trigger, pair) {
  if ($('remove-layer')) return;
  const off = action === 'poweroff';
  const heading = off ? ui.text('powerOff') : ui.text('powerReboot');
  const info = make('p', '', off ? ui.text('powerOffHelp') : ui.text('powerRebootHelp'));
  info.setAttribute('aria-live','polite');
  const dialog = confirmBox(heading, trigger, null, info);
  dialog.yes.onclick = async () => {
    if (dialog.busy) return;
    dialog.busy = dialog.cancel.disabled = dialog.yes.disabled = true;
    info.textContent = ui.text('powerSending');
    try {
      const result = await confirmRequest(address + '/api/remove/browser', 'X-Filmora-Pair', action);
      dialog.message(heading, info, result.state !== 'accepted' ? ui.text('powerFailed') :
        off ? ui.text('powerOffSent') : ui.text('powerRebootSent'));
    } catch (e) {
      if (e.message === 'HTTP 403' && pair) {
        dialog.busy = false;
        dialog.close();
        pair(() => confirmPower(action, address, trigger));
      } else dialog.message(heading, info, e.message === 'network' ? ui.text('powerUnknown') : ui.text('powerFailed'));
    }
  };
}
// Movie removal needs a preview first. No paths leave the client.
function confirmRemoval(movie, address, trigger, done) {
  if (!movie.canDelete || movie.type !== '1' || $('remove-layer')) return;
  const title = make('strong', '', movie.title);
  const info = make('p', '', ui.text('checkingFiles'));
  info.setAttribute('aria-live','polite');
  const paths = make('div', 'remove-files');
  const dialog = confirmBox(ui.text('deleteThisMovie'), trigger, done, title, info, paths);
  const { layer, cancel, yes, close } = dialog;
  let token = '';
  yes.disabled = true;
  const request = value =>
    confirmRequest(address + '/api/remove/' + Number(movie.id), 'X-Filmora-Remove', value);
  const message = text => dialog.message(
    dialog.finished ? ui.text('movieRemovedFromTheCatalog') : ui.text('delete'), info, text);
  request('preview').then(p => {
    if (!layer.isConnected) return;
    if (p.state !== 'preview' || p.id !== movie.id || clean(p.title) !== movie.title ||
        !p.paths.length || !/^[0-9a-f]{32}$/.test(p.token)) {
      message(ui.text('deleteUnsafe'));
      return;
    }
    info.textContent = ui.text('deleteWarning') + ' ' +
      ui.count('item', p.paths.length) + ' · ' + ui.number(p.bytes / 1e9, 2) + ' GB.' +
      (p.shared ? ' ' + ui.text('sharedFolderSafe') : '');
    p.paths.forEach(path => paths.appendChild(make('div','',path)));
    token = p.token;
    yes.disabled = false;
  }).catch(() => { if (layer.isConnected) message(ui.text('deleteCheckFailed')); });
  yes.onclick = async () => {
    if (dialog.busy || !token) return;
    dialog.busy = cancel.disabled = yes.disabled = true;
    info.textContent = ui.text('deleting');
    try {
      const result = await request(token);
      dialog.busy = false;
      dialog.finished = ['deleted','cleanup'].includes(result.state);
      if (dialog.finished) {
        catalog.save('fav.' + movie.id,'no');
        movie.videos.forEach(v => {
          catalog.save(catalog.watchKey(movie.id,v),'no');
          catalog.save(catalog.resumeKey(movie.id,v),'0');
        });
        if (result.state === 'deleted') return close();
        message(ui.text('deleteIncomplete'));
      } else if (result.state === 'recovery') {
        message(ui.text('recoveryFailed'));
      } else {
        message(ui.text('nothingWasDeletedRefreshTheDetails'));
      }
    } catch { message(ui.text('deleteStatusUnknown')); }
  };
}
