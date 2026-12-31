// Pairing authorizes one browser profile. Only the server sees its HttpOnly cookie.
const devices = (() => {
  const panel = $('device-panel'), content = $('device-content'), message = $('device-note');
  let timer, sequence = 0, pending = false, finish = null;
  const type = ['iPhone','iPad','Android','Windows','Mac'].find(n => navigator.userAgent.includes(n)) || 'Browser';
  const kind = type === 'Mac' && navigator.maxTouchPoints > 1 ? 'iPad' : type;
  const labels = {Browser:'Böngésző',Windows:'Windows',Mac:'Mac',Android:'Android',iPad:'iPad',iPhone:'iPhone'};
  const label = d => labels[d.kind] || labels.Browser;
  const number = d => d.code.slice(0,4) + ' ' + d.code.slice(4);
  async function send(operation) {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(),12000);
    try {
      const r = await fetch('/api/remove/browser',{
        method:'POST', credentials:'same-origin', cache:'no-store', redirect:'error',
        signal:abort.signal, headers:{'X-Filmora-Pair':operation},
      });
      if (!r.ok) throw Error('pairing');
      return await r.json();
    } finally { clearTimeout(timeout); }
  }
  function action(parent, text, op, cls = '') {
    const b = make('button','action ' + cls,text);
    b.type = 'button';
    b.onclick = () => update(op);
    parent.appendChild(b);
    return b;
  }
  function row(d, request) {
    const card = make('div','device-row');
    card.appendChild(make('strong','',label(d) + ' · ' + number(d)));
    if (request) {
      action(card,'Elutasítás','deny-' + d.code);
      action(card,'Engedélyezés','approve-' + d.code,'device-ok');
    } else action(card,'Visszavonás','revoke-' + d.code,'device-warn');
    content.appendChild(card);
  }
  function paint(data, op) {
    content.replaceChildren();
    if (data.state === 'admin') {
      message.textContent = 'Csak akkor engedélyezd a törlést, ha a két képernyőn ugyanazt a számot látod.';
      content.appendChild(make('h3','','Párosítási kérelmek'));
      if (!data.pending.length) content.appendChild(make('p','','Nincs új kérés. A másik böngészőben indíts párosítást, majd frissítsd ezt a listát.'));
      data.pending.forEach(d => row(d,true));
      action(content,'Lista frissítése','status');
      content.appendChild(make('h3','','Párosított böngészők'));
      if (!data.devices.length) content.appendChild(make('p','','Még nincs párosított böngésző.'));
      data.devices.forEach(d => row(d,false));
    } else if (data.state === 'fixed') {
      message.textContent = 'Ezen az eszközön a törlés már engedélyezett.';
    } else if (data.state === 'paired') {
      message.textContent = 'A törlés engedélyezett ebben a böngészőben. Azonosító · ' + number(data);
      action(content,'Engedély visszavonása','forget','device-warn');
      if (finish) {
        const callback = finish;
        finish = null;
        panel.close();
        callback();
      }
    } else if (data.state === 'waiting') {
      message.textContent = 'A jóváhagyáshoz nyisd meg a Filmorát a kezelőgépen. A Beállítások → Törlési jogosultság menüben engedélyezd az alábbi számot. A kérés öt percig érvényes.';
      content.appendChild(make('strong','pair-number',number(data)));
      content.appendChild(make('p','','Jóváhagyásra vár…'));
      action(content,'Kérés visszavonása','cancel');
      timer = setTimeout(() => update('status'),3500);
    } else if (data.state === 'unpaired') {
      message.textContent = op === 'request-' + kind ?
        'A böngésző nem jegyezte meg a párosítást. Engedélyezd a sütiket, és próbáld újra.' :
        'A párosítás után bárki, aki ezt a böngészőt használja, végleg törölhet filmeket a Popcornról. Csak saját készüléken engedélyezd.';
      action(content,'Párosítás kérése','request-' + kind,'device-ok');
    } else message.textContent = 'A böngészők párosítása nincs bekapcsolva ezen a kiszolgálón.';
  }
  async function update(op) {
    if (pending || !panel.open) return;
    clearTimeout(timer);
    const id = ++sequence;
    pending = true;
    content.querySelectorAll('button').forEach(b => b.disabled = true);
    try {
      let data = await send(op);
      if (op !== 'status') {
        if (data.state === 'full') throw Error('full');
        if (!['updated','removed','requested'].includes(data.state)) throw Error('pairing');
        data = await send('status');
      }
      if (panel.open && sequence === id) paint(data,op);
    } catch (e) {
      if (!panel.open || sequence !== id) return;
      content.replaceChildren();
      message.textContent = e.message === 'full' ? 'A lista megtelt. Várj öt percet, vagy vonj vissza egy régi engedélyt.' :
        'A jogosultság nem ellenőrizhető. Frissítsd a listát.';
      action(content,'Frissítés','status');
    } finally { if (sequence === id) pending = false; }
  }
  function open(callback) {
    if (panel.open) return;
    finish = callback || null;
    message.textContent = 'Ellenőrzés…';
    content.replaceChildren();
    panel.showModal();
    update('status');
  }
  $('device-close').onclick = () => panel.close();
  panel.onclose = () => { clearTimeout(timer); sequence++; pending = false; finish = null; };
  $('device-settings').onclick = () => open();
  return {open};
})();
