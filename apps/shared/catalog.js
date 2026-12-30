// Bundled inside each client's private scope. The server never stores viewing history.
const catalog = (() => {
  const localArt = window.filmoraArtwork;
  const memory = new Map();
  let prefix = 'filmora.v1.';
  const fold = (text) =>
    String(text || '')
      .toLocaleLowerCase('hu')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  const genres = (title) =>
    String(title.genre || '')
      .split(/[,;|]/)
      .map((g) => g.trim())
      .filter(Boolean);
  return {
    load(data) {
      const library = data.library || 'legacy';
      if (!/^[\w-]{1,64}$/.test(library) || !Array.isArray(data.titles))
        throw Error('Érvénytelen katalógus.');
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
      for (const item of items) for (const name of genres(item)) unique.set(name.toLowerCase(), name);
      return Array.from(unique.values()).sort((a, b) => a.localeCompare(b, 'hu'));
    },
    filter(items, type, genre, query) {
      const needle = fold(query);
      return items.filter(
        (t) =>
          (!type || type === 'all' || t.type === String(type)) &&
          (!genre || genres(t).some((g) => g.toLowerCase() === genre.toLowerCase())) &&
          (!needle || fold([t.title, t.genre, t.year].join(' ')).includes(needle)),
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
