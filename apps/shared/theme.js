// Chosen on each device, like the interface language.
const theme = (() => {
  const names = ['dark', 'oled', 'light'];
  const preference = 'filmora.ui.theme';
  const root = document.documentElement;
  function apply(id) {
    root.dataset.theme = names.includes(id) ? id : 'dark';
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = getComputedStyle(root).getPropertyValue('--bg').trim();
  }
  let saved;
  try { saved = localStorage.getItem(preference); } catch {}
  apply(saved);
  return {
    names,
    get current() { return root.dataset.theme; },
    select(id) {
      apply(id);
      try { localStorage.setItem(preference, root.dataset.theme); } catch {}
    },
  };
})();
// Fills a settings block. An older server has no status address, so the block stays hidden.
function showBoxState(box, request) {
  return request.then((s) => {
    const tb = (n) => ui.number(n / 1e12, 2);
    const line = (text, cls) => box.appendChild(make('div', cls, text));
    box.textContent = '';
    box.appendChild(make('strong', '', ui.text('popcornStatus')));
    if (s.total > 0) {
      line(ui.text('diskSpace', tb(s.free), tb(s.total)));
      const used = make('div');
      used.style.width = Math.round(100 - (100 * s.free) / s.total) + '%';
      line('', 'meter').appendChild(used);
    }
    if (s.healthy === false) line(ui.text('diskWarning'), 'bad');
    line([
      s.healthy ? ui.text('diskHealthy') : '',
      s.celsius ? s.celsius + ' °C' : '',
      s.uptime ? ui.text('uptime', ui.duration(s.uptime)) : '',
    ].filter(Boolean).join('   ·   '));
    box.hidden = false;
  }).catch(() => { box.hidden = true; });
}
