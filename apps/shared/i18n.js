// Compiled into both clients. No network request or server-side preference.
const ui = (() => {
  const dictionaries = /* FILMORA_LOCALES */ {};
  const codes = Object.keys(dictionaries);
  const preference = 'filmora.ui.language';
  let saved;
  try { saved = localStorage.getItem(preference); } catch {}
  if (location.hash.startsWith('#lang=')) saved = location.hash.slice(6);
  const code = codes.includes(saved) ? saved : 'hu';
  const languages = codes.map(id => ({ id, name: dictionaries[id].languageName }));
  const strings = dictionaries[code];
  function text(key, ...values) {
    const template = strings[key] || dictionaries.hu[key] || key;
    return template.replace(/\{(\d+)\}/g, (_, i) => String(values[i]));
  }
  function select(id) {
    if (id === code || !codes.includes(id)) return;
    try {
      localStorage.setItem(preference, id);
      if (location.hash.startsWith('#lang=')) location.hash = '';
    } catch {
      // A file-based TV browser may have disabled storage. Keep this session usable.
      location.hash = 'lang=' + id;
      location.reload();
      return;
    }
    location.reload();
  }
  function number(value, digits) {
    return Number(value).toLocaleString(code, {
      minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false,
    });
  }
  function count(unit, value) {
    return text('count.' + unit + (Number(value) === 1 ? '.one' : '.other'), value);
  }

  function duration(seconds) {
    const minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
    if (hours >= 48) return text('durationDays', Math.floor(hours / 24), hours % 24);
    return hours ? text('durationHours', hours, minutes % 60) : text('durationMinutes', minutes);
  }

  // Match known genre aliases in either language without rewriting NMJ records.
  const genreKeys = new Map();
  for (const dict of Object.values(dictionaries)) {
    for (const key of Object.keys(dict)) {
      if (key.startsWith('genre.')) genreKeys.set(dict[key].toLowerCase(), key);
    }
  }
  for (const alias of ['science fiction', 'science-fiction']) genreKeys.set(alias, 'genre.Scifi');
  function genre(name) {
    const key = genreKeys.get(name.toLowerCase());
    return key ? text(key) : name;
  }
  function genres(names) {
    return String(names || '').split(/[,;|]/).map(g => genre(g.trim())).filter(Boolean).join(', ');
  }

  document.documentElement.lang = code;
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = text(node.dataset.i18n);
  for (const attr of ['aria-label', 'title', 'placeholder']) {
    const source = 'data-i18n-' + attr;
    for (const node of document.querySelectorAll('[' + source + ']')) {
      node.setAttribute(attr, text(node.getAttribute(source)));
    }
  }
  return { code, languages, text, count, number, duration, select, genre, genres };
})();
