# A Filmora architektúrája

[Áttekintés](../README.hu.md) · [Fejlesztés](../CONTRIBUTING.md) · [Döntés az NMJ használatáról](decisions/001-portable-nmj.md)

## Felelősségek

A Popcorn Hour tárolja az adatbázist, a képeket és a videókat. A Filmora-kiszolgáló feloldja az azonosítókat, ellenőrzi a fájlokat, majd kiszolgálja a kért adatot. Mindhárom kliens közvetlenül hozzá kapcsolódik. A megtekintési állapotot az adott kliens kezeli.

```mermaid
flowchart TB
  W["Windows · WPF"] -->|HTTP| S["A-210 · pch-jukebox"]
  T["Samsung · Tizen"] -->|HTTP| S
  B["Böngésző"] -->|HTTP| S
  S -->|SQLite olvasás| N["NMJ · media.db"]
  S -->|Fájlolvasás| M["Videók, képek, feliratok"]
  W --> H["Windows-profil"]
  T --> L["Tévé helyi tára"]
  B --> P["Böngészőprofil"]
```

A nyilak a hozzáférés irányát jelölik. A lejátszás a kliensen történik. Sem a böngésző, sem a tévé nem igényli a Windows-kliens futását.

## Az adatbázistól a lejátszásig

1. A [start.sh](../services/popcorn/start.sh) a beállított vagy egyértelműen azonosítható NMJ-meghajtót használja. Több lehetséges gyökér esetén explicit választást vár.
2. A [jukebox.c](../services/popcorn/jukebox.c) `SQLITE_OPEN_READONLY` módban nyitja meg a `media.db` fájlt. A [catalog.sql](../services/popcorn/catalog.sql) memóriabeli táblákkal és ideiglenes nézetekkel egyesíti a címeket és a fájlokat. A `query_only` beállítás a nézetek létrehozása után lép életbe.
3. A katalógus a játszható címeket adja vissza. A kliens a kapott listán keres, szűr és rendez. Az adatlapot a cím kiválasztásakor kéri le. A sorozat évadfülei az elérhető videókból épülnek fel.
4. A lejátszónak videóazonosító kell. Egy címhez több videó tartozhat. A kliens fájlrendszerbeli útvonalat nem ad át. A kiszolgáló az NMJ útvonalát ellenőrzött könyvtárakon keresztül, `openat` és `O_NOFOLLOW` használatával oldja fel.
5. A lejátszó bájttartományokat kérhet. A pozíciót a kliens időben menti. Folytatáskor a lejátszó fordítja le a kívánt időpontot a fájl megfelelő részére.

## HTTP-felület

A szerver `GET` és `HEAD` kéréseket fogad. A JSON-válaszokban a cím azonosítója és a videó azonosítója két külön fogalom.

| Útvonal | Eredmény |
| --- | --- |
| `/` vagy `/index.html` | Egyetlen HTML-fájlba csomagolt webalkalmazás |
| `/health` | A folyamat állapotjelzése. Az adatbázis elérhetőségét az `/api/catalog` mutatja. |
| `/api/catalog` | `library` és `titles`. A típus `1` film, `2` sorozat. Régebbi szerveren a gyűjteményazonosító hiányozhat. |
| `/api/title/{titleId}` | Adatlap és a `videos` lista, évad, epizód és elérhetőség |
| `/poster/{titleId}` · `/wallpaper/{titleId}` | Borító és háttérkép |
| `/video/{videoId}` | Eredeti videó. Érvényes bájttartománynál `206 Partial Content` |
| `/api/subtitles/{videoId}` | Külső feliratok listája |
| `/subtitle/{videoId}/{index}` | A kiválasztott felirat WebVTT formátumban |

Hiányzó erőforrásnál `404`, tiltott metódusnál `405`, hibás bájttartománynál `416`, adatbázis- vagy terhelési problémánál `503` érkezhet. A kiszolgáló egyszerre legfeljebb tíz kiszolgálófolyamatot enged. A helyi HTTP-végpontokhoz nem tartozik felhasználói hitelesítés. A `/24` hálózati szűrés csak megbízható otthoni hálózaton megfelelő.

## Közös viselkedés és helyi állapot

A [közös JavaScript-modult](../apps/shared/catalog.js) a [common.py](../tools/common.py) illeszti be a webes és a tévés csomagba. Itt történik a katalógus normalizálása, a szűrés, a rendezés és a helyi tár kulcsainak képzése. A WPF-kliens ugyanazokat az adatokat a [Catalog.cs](../apps/desktop/Catalog.cs) típusaival olvassa. A három kezelőfelület külön kezeli a fókuszt és a lejátszást.

| Állapot | Hatókör | Élettartam |
| --- | --- | --- |
| Rendezés | Gyűjtemény | A következő indításra megmarad |
| Kedvenc, kiválasztott évad | Cím | A kedvenc egy teljes sorozatra is vonatkozhat |
| Megnézettség, pozíció | Videó | A végigjátszás vagy kézi jelölés törli a pozíciót |
| Keresés, aktuális fókusz | Kliensnézet | Az aktuális munkamenethez tartozik |

A web és a Tizen a `localStorage` tárat használja. A `filmora.v2.<library>.` előtag különíti el az új gyűjteményeket. A `legacy` katalógus megtartja a korábbi `filmora.v1.` kulcsokat. Ha a tár nem írható, az állapot a memóriában marad. A WPF-kliens a `%LOCALAPPDATA%\Filmora\history.json` fájlban a kiszolgáló címe és a gyűjtemény szerint választ profilt.

A JavaScript-kliensek ezredmásodperceket mentenek, nagyjából tíz másodpercnyi elmozduláskor és a lejátszó bezárásakor. Az AVPlay ezredmásodperccel, a HTML videó másodperccel dolgozik. Az asztali kliens kilépéskor a LibVLC idejét olvassa. A külső VLC nem ad vissza lejátszási eseményeket a webalkalmazásnak.

## Kiadások határa

A helyi összeállítás felhasználhatja a `.local` könyvtár saját cím-, kép- és SQL-beállításait. A hordozható csomag külön munkakönyvtárban készül, a [release.py](../tools/release.py) tételes fájllistájából. A [setup.py](../tools/setup.py) a célhálózat címével készíti elő a Tizen-projektet és a szerver konfigurációját. A tévés aláírás a telepítő saját környezetében történik.
