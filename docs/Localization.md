# Filmora · Nyelvi támogatás / Localization

[Magyar áttekintés](../README.hu.md) · [English overview](../README.md) · [Dokumentáció](README.md)

## Nyelvválasztás

A felület első indításkor magyarul jelenik meg. A nyelvet minden eszközön külön választhatod ki.

| Kliens | Hol válthatsz? | Hol marad meg? |
| --- | --- | --- |
| Samsung Tizen | A felső borítósorról nyomd meg a Fel gombot. A Zenék és a rendezés között válaszd a HU vagy EN gombot, majd a nyelvet és az OK-t. | A tévé alkalmazástárában |
| Web és mobil | Beállítások → Felület nyelve | A böngészőben, az adott szervercímhez és porthoz |
| Windows WPF | Fogaskerék → Felület nyelve. Az első kapcsolódás előtt is elérhető. | A Windows-fiók Filmora-profiljában |

A tévés és a webes kliens nyelvváltáskor újratölti a kezdőképernyőt. Windows alatt azonnal változnak a feliratok. A felület nyelve független a hangsávtól és a filmfelirattól. Az alkalmazás továbbra is a magyar hangsávot és a kényszerített magyar feliratot keresi, ha nincs más megadva.

A Filmora az ismert műfajokat lefordítja. A címek, a leírások, a zenei metaadatok és a saját lejátszási listák az eredeti nyelvükön maradnak. Sem a nyelvváltás, sem a fordítás nem ír az NMJ- vagy a ReadyMedia-adatbázisba.

## Adding a language

1. Copy [en.json](../locales/en.json) to a new UTF-8 file in the same folder. Use a language code such as `de.json` or `pt-BR.json`.
2. Set `languageName` to the language’s own name. Translate values and keep the keys. Preserve the placeholder numbers, which may change order. Use plain text. The clients do not interpret messages as HTML.
3. Translate both `.one` and `.other` counts. The current rule selects `.one` for exactly 1 and `.other` for everything else. Languages with additional plural forms or a right-to-left layout may require changes in both renderers.
4. Run `npm run test:locales`. This offline check requires Python 3.10+ and checks duplicate keys, missing and extra messages, format placeholders and static references in each client.
5. Rebuild the [web app](../apps/web/README.md), [Tizen widget](../apps/tizen/README.md) and [WPF app](../apps/wpf/README.md). Select the new language in each app. Check long labels, keyboard and remote navigation, playback, music, and the deletion preview. Cancel the preview.

For example, the same message can put the number before or after the noun.

| Key | [Magyar](../locales/hu.json) | [English](../locales/en.json) |
| --- | --- | --- |
| `season` | `{0}. évad` | `Season {0}` |
| `count.track.one` | `{0} szám` | `{0} track` |
| `count.track.other` | `{0} szám` | `{0} tracks` |

## Implementation

- [common.py](../tools/common.py) embeds the dictionaries into both JavaScript clients during packaging. [i18n.js](../apps/shared/i18n.js) reads `filmora.ui.language` from local storage, sets the document language and localizes text, tooltips, placeholders and accessible names. The browser’s audio and subtitle preferences use a separate key.
- Use `data-i18n="play"` on a text-only element, `data-i18n-aria-label="play"` on icon buttons, `ui.text('season', n)` for numbered strings and `ui.count('track', n)` for counts.
- [Ui.cs](../apps/wpf/Ui.cs) loads embedded dictionaries by file name. Use `{DynamicResource lang.play}`, `Ui.Text("season", n)` or `Ui.Count("track", n)`. The selected code is stored in the local history file independently of the library.
- Both runtimes fall back to Hungarian for unknown language codes and missing messages. No translation service or separate locale server is required. Keep database identifiers, track-language codes, API values and stored preference keys independent of display text.
