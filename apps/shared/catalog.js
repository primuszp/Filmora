// Bundled inside each client's private scope. The server never stores viewing history.
const fold = (text) =>
  String(text || '')
    .toLocaleLowerCase(ui.code)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
const clean = (text) =>
  String(text || '')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]*>/g, '')
    .trim();
const catalog = (() => {
  const localArt = window.filmoraArtwork;
  const memory = new Map();
  let prefix = 'filmora.v1.';
  const genres = (title) =>
    String(title.genre || '')
      .split(/[,;|]/)
      .map((g) => g.trim())
      .filter(Boolean);
  return {
    load(data) {
      const library = data.library || 'legacy';
      if (!/^[\w-]{1,64}$/.test(library) || !Array.isArray(data.titles))
        throw Error(ui.text('invalidCatalog'));
      prefix = library === 'legacy' ? 'filmora.v1.' : 'filmora.v2.' + library + '.';
      return data.titles
        .filter((t) => t.playable !== 0 && Number.isSafeInteger(t.id) && t.id > 0)
        .map((t) => ({ ...t, type: String(t.type), title: clean(t.title) }));
    },
    artwork(id) {
      return prefix === 'filmora.v1.' ? localArt[id] : undefined;
    },
    videos(x) {
      return x.videos.filter((v) => v.available && Number.isSafeInteger(v.id) && v.id > 0);
    },
    genres(items) {
      const unique = new Map();
      for (const item of items) for (const name of genres(item)) unique.set(ui.genre(name).toLowerCase(), name);
      return Array.from(unique.values()).sort((a, b) => ui.genre(a).localeCompare(ui.genre(b), ui.code));
    },
    favorite(id) {
      return this.read('fav.' + id) === 'yes';
    },
    order() {
      const key = this.read('sort');
      return key === 'year' || key === 'rating' ? key : 'title';
    },
    sorted(items) {
      const key = this.order();
      // The NMJ catalog already supplies title order. Keep it as the tie-breaker.
      if (key === 'title') return items;
      return items.slice().sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0));
    },
    resumeKey(title, v) {
      return 'ms.' + this.watchKey(title, v);
    },
    resume(title, v, duration = Infinity) {
      const ms = Number(this.read(this.resumeKey(title, v)));
      return Number.isSafeInteger(ms) && ms >= 5000 && ms <= duration - 3000 ? ms : 0;
    },
    saveProgress(save, title, v, ms, duration) {
      if (!Number.isFinite(ms) || ms < 5000 || !Number.isFinite(duration) || duration <= 0) return;
      save(this.resumeKey(title, v), String(ms <= duration - 3000 ? Math.floor(ms) : 0));
    },
    resumeLabel(title, v) {
      const seconds = Math.floor(this.resume(title, v) / 1000);
      if (!seconds) return '';
      const two = (n) => String(n).padStart(2, '0');
      return (
        ui.text('resume') + ' ' +
        Math.floor(seconds / 3600) +
        ':' +
        two(Math.floor(seconds / 60) % 60) +
        ':' +
        two(seconds % 60)
      );
    },
    filter(items, type, genre, query) {
      const needle = fold(query);
      return items.filter(
        (t) =>
          (type === 'fav' ? this.favorite(t.id) : !type || type === 'all' || t.type === String(type)) &&
          (!genre || genres(t).some((g) => ui.genre(g).toLowerCase() === ui.genre(genre).toLowerCase())) &&
          (!needle || fold([t.title, t.genre, ui.genres(t.genre), t.year].join(' ')).includes(needle)),
      );
    },
    read(key) {
      const k = prefix + key;
      if (memory.has(k)) return memory.get(k);
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    save(key, value) {
      const k = prefix + key;
      memory.set(k, value);
      try {
        localStorage.setItem(k, value);
        return true;
      } catch {
        return false;
      }
    },
    watchKey(title, v) {
      return ['seen', title, v.season, v.episode, v.id].join('.');
    },
  };
})();
