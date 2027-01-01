# A Filmora fejlesztése

[Áttekintés](README.hu.md) · [Dokumentáció](docs/README.md) · [Tizen](apps/tizen/README.hu.md) · [WPF](apps/wpf/README.hu.md) · [Web](apps/web/README.hu.md) · [Architektúra](docs/Architecture.md) · [Használat](docs/Usage.md)

A parancsokat a tároló gyökeréből futtasd. A `dist` könyvtár a fordítás eredménye. A forrásfájlokat az `apps` és a `services` alatt módosítsd. A TV és a böngésző közös viselkedését az `apps/shared/catalog.js` tartalmazza.

## Fejlesztés Windowson

A projekt gyökeréből futtasd a parancsokat. Szükséges a Python 3.10+, a Puppeteerrel kompatibilis Node.js, npm és Edge. A tévés csomaghoz Tizen Studio és Samsung Certificate Extension is kell.

1. Új gépen a `settings.example.json` alapján készíts `.local/settings.json` fájlt. A már beállított gépen ezt a fájlt őrizd meg.
2. A helyi `.local/catalog.sql` tartalmazza a külön azonosított média útvonalait. Ennek hiányában az alapértelmezett `services/popcorn/catalog.sql` csak az NMJ-katalógust használja. A helyi képpótlás opcionális. A `.local/artwork.json` egy objektum, amely az NMJ-címazonosítóhoz a scene-N.jpg fájl N sorszámát rendeli (0–5). A hordozható kiadás ezt figyelmen kívül hagyja.
3. A függőségek az alábbi parancsokkal telepíthetők és ellenőrizhetők.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build:web
npm.cmd run stage:tv
node tests/shared/portable.cjs
```

Az utolsó parancs mintakatalógust használ, működő Popcorn nélkül is fut. A böngészőpróbákhoz telepített Edge-et keresünk. Ha más böngészőt használsz, gondoskodj a Puppeteerhez illő böngésző telepítéséről. A `.local`, `vendor` és `dist` mappák tartalmát tartsd a verziókezelésen kívül.

## Tesztek

| Parancs | Mit ellenőriz? | Függőség |
| --- | --- | --- |
| `npm.cmd run test:desktop` | Keresés, évadok, mentés, profilok elkülönítése | .NET 10 SDK |
| `npm.cmd run test:playback` | Rövid, helyben előállított videó leállítása, oldal újratöltése, ugrás és befejezés | FFmpeg libvpx, libx264, AAC, MPEG-4 és libmp3lame támogatással, Edge |
| `npm.cmd test` | Web és TV összeállítása, mesterséges és élő katalógus, távirányító, feliratok, nézetek | Beállított fejlesztői Popcorn, Edge |
| `npm.cmd run test:live` | A már telepített weboldal ellenőrzése 320, 390 és 1440 képponton | Élő fejlesztői katalógus |
| `npm.cmd run test:sync` | Fájlnevek felismerése, áthelyezés, bizonytalan találat, mentés és ütköző módosítás egy ideiglenes NMJ-adatbázison | Python |
| `npm.cmd run test:portable` | A kész ZIP kicsomagolása, beállítása és mindkét kliens futtatása két mintagyűjteménnyel | Friss A-210 ZIP, Edge |
| `python3 tests/server/portable.py` | Natív HTTP, SQLite, fájlhatárok, tartománykérések, feliratok, meghajtóválasztás | Linux, normál felhasználó, C-fordító és SQLite fejlesztői csomag |

Az élő tesztek a fejlesztői gyűjtemény konkrét címeit és azonosítóit várják. A tévés teszt AVPlay-hívásokat szimulál, az iPhone-próba mobilnézetet és böngészőazonosítót használ. Kiadás előtt a célkészüléken is próbáld ki a sávváltást, a visszalépést és a folytatást. A felület képei a `dist/screenshots`, a Windows-próba naplója és képei a `dist/desktop-probe` mappában vannak.

## Windows

Nyisd meg a [Filmora.slnx](Filmora.slnx) megoldást, vagy futtasd az alábbi parancsokat. A Windows Desktop célcsomag és a lejátszáshoz a VLC 3 x64 szükséges.

```powershell
dotnet build Filmora.slnx -c Release
npm.cmd run build:desktop
```

A `dist/Filmora-Desktop-win-x64.zip` a kiszolgálócímet első indításkor kéri. A `-Local` kapcsoló a fejlesztő gépéről külön bemásolja a helyi címet és a saját borítópótlásokat a `dist/desktop` mappába. Ezeket a fájlokat a ZIP nem tartalmazza. A `-Check` kapcsoló az élő tesztkatalógust és az FFmpeg-gel létrehozott néma, kéthangsávos próbaklipet is ellenőrzi. Az ellenőrzés külön tesztprofilt használ.

A kapcsolókat közvetlenül a `powershell.exe -NoProfile -File tools/build_desktop.ps1 -Local -Check` paranccsal adhatod meg. A tesztprogram csak a Debug összeállításba kerül. Közzététel előtt zárd be a célkönyvtárból futó példányt.

## Új videók felvétele

A `tools/sync_library.py` a számítógépen fut, és az SMB-megosztáson keresztül dolgozik. Megkeresi az NMJ-ből hiányzó videókat, és a TMDB-ről magyar leírást, szereplőket és borítót tölt le hozzájuk.

1. Kérj ingyenes kulcsot a themoviedb.org oldalon, a **Settings → API** menüben. Mentsd a `.local/tmdb.key` fájlba. API-kulcs és olvasási token is megfelel.
2. Nézd meg a listát. Ez a parancs semmit sem ír.

```powershell
npm.cmd run sync
```

3. Ha a lista jó, írd be az adatbázisba.

```powershell
python.exe -X utf8 tools/sync_library.py --write
```

**Elnevezés.** Filmnél `Filmcím (2020)/Filmcím (2020).mkv`, sorozatnál `Sorozatcím/Season 1/Sorozatcím S01E02.mkv` a biztos forma. A sorozat címe a kategória alatti mappa nevéből jön. Csak a pontosan egyező cím számít találatnak, filmnél legfeljebb egy év eltéréssel. A többit a program kilistázza. Ilyenkor írd a TMDB-számot a mappa vagy a fájl nevébe, például `Filmcím (2020) {tmdb-1234}`. A TMDB-n nem szereplő saját videóhoz a `{tmdb-0}` jelölés való.

**Amit a program kihagy.** A még másolás alatt álló fájlokat, a mintákat és előzeteseket, valamint a `.no_all.nmj`, `.no_video.nmj` vagy `.mjbignore` fájlt tartalmazó mappákat almappáikkal együtt. Az eltűnt fájlok bejegyzését csak jelzi. Ha ugyanaz a fájl azonos névvel és mérettel máshol megvan, az útvonalát javítja.

**Biztonság.** A program másolaton dolgozik, majd ellenőrzés után cseréli le a `media.db` fájlt. Az előző változat `media.db.filmora-<időpont>` néven ott marad mellette. Írás közben ne fusson NMJ-vizsgálat, NMJToolbox vagy törlés a Filmorából.

Napi futtatáshoz a gyökérmappából hozz létre ütemezett feladatot. A gépnek ilyenkor bejelentkezve kell lennie, az eredmény a `.local/sync.log` fájlba kerül.

```powershell
Register-ScheduledTask -TaskName "Filmora sync" -Trigger (New-ScheduledTaskTrigger -Daily -At 20:00) -Action (New-ScheduledTaskAction -Execute cmd.exe -Argument "/c python -X utf8 tools\sync_library.py --write > .local\sync.log 2>&1" -WorkingDirectory $PWD)
```

### Keresés az alkalmazásokból

A kliensek **Új videók keresése** gombja akkor működik, ha a számítógépen fut a figyelő:

```powershell
npm.cmd run sync:watch
```

A gomb először listáz, és csak külön jóváhagyásra ír. A figyelő a megosztás `.filmora-sync` mappáján keresztül kapja a kéréseket, a percnél régebbieket eldobja. Hálózati hiba vagy hibás TMDB-válasz után tovább fut, és a következő kérésre vár. A `tools/sync_library.py` módosítása után indítsd újra.

A zenéket a ReadyMedia saját ütemezett frissítése veszi fel, ehhez a program nem kell.

## Helyi összeállítás és telepítés

### Web

```powershell
npm.cmd run build:web
python.exe -X utf8 tools/deploy_web.py
```

A kimenet a `dist/web/index.html`. A telepítő alaphelyzetben csak összehasonlít. A `--apply` kapcsoló telepít. Ehhez a helyi beállítások között az `ssh_alias` és az `ssh_config` értéke, valamint az előző, ellenőrzött oldal másolata szükséges a `.local/installed/web-current.html` fájlban. Eltérő eredetinél a telepítő megáll. A csere előtt ment, utána mindkét HTTP-portot ellenőrzi.

### Tizen

A fejlesztői csomagoláshoz a `vendor/sdk-web-cli-2.5.107.zip` archívum szükséges. A program a csomag ellenőrzőösszegét is ellenőrzi. Frissítéskor őrizd meg a telepített alkalmazás azonosítóját és a szerzői tanúsítványt. A MySamsungTV helyére a saját helyi aláíróprofilod nevét írd.

```powershell
python.exe -X utf8 tools/build_tv.py --profile MySamsungTV
```

A `dist/signed/Filmora.wgt` telepítéséhez és indításához ugyanennél a parancsnál használd a `--install --launch` kapcsolókat. A tanúsítványok a Tizen saját tárolójában maradnak. Őrizd meg a szerzői tanúsítvány biztonsági másolatát.

### Popcorn

Az `npm.cmd run build:server` a `dist/popcorn/pch-jukebox` állományt készíti el. A futó szerver cseréjét nem végzi el. A fordító Zig 0.15.2, a cél MIPS32r2, little-endian, soft-float, glibc 2.8. A fordító a `vendor/sqlite3.h` és a korábban ehhez a géphez fordított `vendor/sqlite3-mips.o` állományt használja. Az elvárt SHA-256 értékek a fordítószkriptben vannak.

A `.local`, `vendor` és `dist` tartalma kimarad a Gitből. Egy friss klónhoz a gépspecifikus beállításokat és a helyi SDK-, illetve SQLite-függőségeket külön kell biztosítani.

## Hordozható kiadás

```powershell
npm.cmd run build:portable
npm.cmd run test:portable
```

A `dist/Filmora-A210.zip` és a `dist/Filmora-Desktop-win-x64.zip` külön csomag. Csak az adott célhoz készült ZIP-et oszd meg. A Tizen-sablon aláírásához a célkészülék saját tanúsítványa kell. A telepítés részletei a [Popcorn](docs/A210.md) és a [Windows](docs/wpf/README.md) útmutatójában vannak.

## Változtatás ellenőrzése

1. A hibát vagy az új viselkedést reprodukáld a megfelelő `tests` almappában. Közös változásnál mindkét JavaScript-klienssel és a WPF megfelelőjével ellenőrizd az eredményt.
2. A felületet ellenőrizd billentyűzettel és távirányítóval is. A kiválasztott gombon sötét felirat legyen a narancssárga háttéren. A borítón egyetlen fókuszkeret maradjon.
3. Frissítsd az érintett útmutatókat és a [változásnaplót](CHANGELOG.md). Ellenőrizd a `git diff --check` kimenetét. Tanúsítvány, valódi adatbázis, helyi konfiguráció és napló ne kerüljön a módosításba.


### Nyilvános kiadás

A GitHubra az alábbi parancsokkal készített `dist/public/Filmora-A210.zip` kerüljön. A helyi `dist/Filmora-A210.zip` a külső dekódert is tartalmazza. A második parancs ideiglenes mappában ellenőrzi az offline telepítést. Az opcionális harmadik parancs az npm-ről letöltött fájlokat is összeveti a helyi összeállítással.

```powershell
python -X utf8 tools/release.py --public
python -X utf8 tests/server/public_setup.py
python -X utf8 tests/server/public_setup.py --online
```

A Windows-csomag a `dist/Filmora-Desktop-win-x64.zip`. A tanúsítványok, a helyi konfiguráció és az aláírt WGT maradjanak a fejlesztői gépen.
