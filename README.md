# Filmora

Saját, helyi hálózaton használható film- és sorozatkatalógus a Popcorn Hour A-210-hez. A Samsung tévé és a böngésző közvetlenül a lejátszóhoz kapcsolódik. A fejlesztői gép kikapcsolható.

## Windows asztali alkalmazás

Az [asztali Filmora](docs/Desktop.md) natív WPF-felületet használ. A korábbi Primusz.Jukebox borítófalát, filmadatlapját és a MyMediaBox kezdeményezések keresését és műfaji szűrését a közös, csak olvasó szerverre építettük át. A régi SQLite-írást és az online adatgyűjtőket nem használja. A .NET 10 SDK vagy újabb és a Windows Desktop célcsomag szükséges. A lejátszás a telepített VLC 3 x64 motorjára támaszkodik.

```powershell
powershell.exe -NoProfile -File tools/build_desktop.ps1
```

A `dist/Filmora-Desktop-win-x64.zip` a kiszolgálócímet első indításkor kéri. A `-Local` kapcsoló a fejlesztő gépéről külön bemásolja a helyi címet és a saját borítópótlásokat a `dist/desktop` mappába. Ezeket a fájlokat a ZIP nem tartalmazza. A `-Check` kapcsoló az élő tesztkatalógust és az FFmpeg-gel létrehozott néma, kéthangsávos próbaklipet is ellenőrzi. Az ellenőrzés külön tesztprofilt használ.

## Hordozható kiadás

A [telepítési útmutató](docs/A210.md) a saját NMJ-vel használható A-210 kiadásról szól. A ZIP-hez használd az alábbi két parancsot a beállított fejlesztői gépen.

```powershell
npm.cmd run build:portable
npm.cmd run test:portable
```

A `dist/Filmora-A210.zip` tartalmazza a hordozható szervert, a weboldalt, a Tizen-sablont és a helyi beállítóprogramot. Csak ezt add tovább. A személyes szerverprogram a helyi SQL-kiegészítéseket is tartalmazhatja. Az általános ZIP elkészítéséhez nem kell Tizen-aláírás. A felhasználó a saját készülékéhez írja alá a projektet.

## Használat

A tévén a borítók felső sorából a Fel nyíl a menübe visz. A Minden fülről egy balra lépés a Keresés, kettő a Műfajok. Az OK megnyitja a kiválasztott nézetet. A saját képernyő-billentyűzet ékezet nélkül is keres címre, műfajra és évre. A Találatok gomb érvényesíti a beírt szöveget. A webes változatban a Minden műfaj listából választhatsz. A műfaj, a szöveg és a típus szűrése együtt működik.

A tévén a többévados sorozat adatlapja az évadválasztóval nyílik meg. Balra és jobbra váltasz évadot, az OK vagy a le nyíl az epizódokra lép. A lista az első még nem látott részre áll. Egyetlen évadnál rögtön a részek között vagy. Az alkalmazás a tényleges évadszámot mutatja.

- **OK az epizódon** elindítja a lejátszást.
- **Jobbra, majd OK** átváltja a megnézett jelölést. Balra visszatérsz a részhez.
- **Vissza** a jelölőgombról a részre, több évadnál a listáról az évadfülekre, majd a katalógusba lép.
- **Lejátszás közben** a fel nyíl megnyitja a hangsávokat, a le nyíl a feliratokat. A listában a fel és le nyíl mozgat, az OK választ.
- A lejátszó végjelzésekor a tévé megjelöli a részt. A korai kilépés nem jelöl. Az évad és a jelölések a tévés alkalmazás helyi tárában maradnak. Az alkalmazás adatainak törlésével elveszhetnek. A webes változat és a VLC nem szinkronizálja ezt az állapotot.

A webes Filmorában a borítót narancssárga keret, a kiválasztott epizódot narancssárga háttér jelzi. A sorozat adatlapján az évadfülekkel válthatsz. A számláló az aktuális évadban megnézett részeket mutatja, a borítón lévő jelzés az egész sorozatra vonatkozik. A **Jelölés** gombbal egy filmet vagy epizódot megnézettnek jelölhetsz. A **Megnézve** gombbal ezt visszavonhatod.

A böngésző a lejátszás végén automatikusan bejelöli a videót. Az évadot és a jelöléseket az adott böngésző az oldal címéhez és portjához menti. iPhone-on a VLC és a böngészős lejátszás közül választhatsz. A VLC-ből visszatérve kézzel pipálhatod ki a részt. A hangsávok és a feliratok elérhetősége a lejátszótól és a fájltól függ.

## Mappák

| Mappa | Tartalom |
| --- | --- |
| `apps/desktop` | Windows x64, WPF, beépített VLC-lejátszó, saját helyi előzmények |
| `apps/tizen` | Samsung Tizen 6.5 kliens, AVPlay, távirányító, helyi előzmények |
| `apps/web` | Reszponzív HTML, CSS és JavaScript |
| `apps/shared` | Közös keresés, műfajok, képek és gyűjteményenként elkülönített helyi állapot |
| `assets` | Közös ikon és pótló illusztrációk |
| `services/popcorn` | A-210 kiszolgáló, indítóprogram és ideiglenes SQL-nézetek |
| `tools` | Összeállítás, csomagolás és telepítés |
| `tests` | Edge és Puppeteer integrációs tesztek |

A szerver csak olvassa az NMJ-t. A kiegészítő hozzárendelések ideiglenesek. A webes kliens és a tévé ugyanazt a katalógust kapja. A szerver a 8095-ös és lehetőség szerint a 80-as porton figyel, és csak a beállított helyi /24 hálózatot fogadja. Nincs felhasználói hitelesítés, ezért ne tedd közzé az interneten.

## Fejlesztés Windowson

A projekt gyökeréből futtasd a parancsokat. Szükséges a Python 3, Node.js, npm és Edge. A tévés csomaghoz Tizen Studio és Samsung Certificate Extension is kell.

1. Új gépen a `settings.example.json` alapján készíts `.local/settings.json` fájlt. A már beállított gépen ezt a fájlt őrizd meg.
2. A helyi `.local/catalog.sql` tartalmazza a külön azonosított média útvonalait. Ennek hiányában az alapértelmezett `services/popcorn/catalog.sql` csak az NMJ-katalógust használja. A helyi képpótlás opcionális. A `.local/artwork.json` egy objektum, amely az NMJ-címazonosítóhoz a scene-N.jpg fájl N sorszámát rendeli (0–5). A hordozható kiadás ezt figyelmen kívül hagyja.
3. A függőségek az alábbi parancsokkal telepíthetők és ellenőrizhetők.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd test
npm.cmd run test:live
```

A tests/portable.py külön Linuxon futtatható C-fordítóval és SQLite fejlesztői csomaggal. A tests/portable.cjs mesterséges katalógusokat használ. A többi böngészős teszt a helyi katalógus konkrét címeit és azonosítóit használja. A tévé AVPlay hívásait szimulálják. A böngészőben mobilnézetet és iPhone felhasználói azonosítót használnak. A test:live az éles weboldal elrendezését ellenőrzi. Az eredmények és a képernyőképek a dist mappába kerülnek.

### Web

```powershell
npm.cmd run build:web
python.exe -X utf8 tools/deploy_web.py
```

A kimenet a `dist/web/index.html`. A telepítő alaphelyzetben csak összehasonlít. A `--apply` kapcsoló telepít. Ehhez a helyi beállítások között az `ssh_alias` és az `ssh_config` értéke, valamint az előző, ellenőrzött oldal másolata szükséges a `.local/installed/web-current.html` fájlban. Eltérő eredetinél a telepítő megáll. A csere előtt ment, utána mindkét HTTP-portot ellenőrzi.

### Tizen

A fejlesztői csomagoláshoz a `vendor/sdk-web-cli-2.5.107.zip` archívum szükséges. A program a csomag ellenőrzőösszegét is ellenőrzi. A meglévő alkalmazásazonosító és a Filmtar aláíróprofil biztosítja a frissítések folytonosságát.

```powershell
python.exe -X utf8 tools/build_tv.py --profile Filmtar
```

A `dist/signed/Filmora.wgt` telepítéséhez és indításához ugyanennél a parancsnál használd a `--install --launch` kapcsolókat. A tanúsítványok a Tizen saját tárolójában maradnak. Őrizd meg a szerzői tanúsítvány biztonsági másolatát.

### Popcorn

Az `npm.cmd run build:server` a `dist/popcorn/pch-jukebox` állományt készíti el. A futó szerver cseréjét nem végzi el. A fordító Zig 0.15.2, a cél MIPS32r2, little-endian, soft-float, glibc 2.8. A fordító a `vendor/sqlite3.h` és a korábban ehhez a géphez fordított `vendor/sqlite3-mips.o` állományt használja. Az elvárt SHA-256 értékek a fordítószkriptben vannak.

A `.local`, `vendor` és `dist` tartalma kimarad a Gitből. Egy friss klónhoz a gépspecifikus beállításokat és a helyi SDK-, illetve SQLite-függőségeket külön kell biztosítani.
