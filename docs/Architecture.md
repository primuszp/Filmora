# A Filmora architektúrája

[Áttekintés](../README.hu.md) · [Fejlesztés](../CONTRIBUTING.md) · [Döntés az NMJ használatáról](decisions/001-portable-nmj.md)

## Felelősségek

A Popcorn Hour tárolja az adatbázist, a képeket és a videókat. A Filmora-kiszolgáló feloldja az azonosítókat, ellenőrzi a fájlokat, majd kiszolgálja a kért adatot. Mindhárom kliens közvetlenül hozzá kapcsolódik. A megtekintési állapotot a kliens kezeli, és bekapcsolt [közös állapotnál](#közös-viselkedés-és-helyi-állapot) a Popcornon keresztül egyezteti.

```mermaid
flowchart TB
  W["Windows · WPF"] -->|HTTP| S["A-210 · pch-jukebox"]
  T["Samsung · Tizen"] -->|HTTP| S
  B["Böngésző"] -->|HTTP| S
  S -->|SQLite olvasás| N["NMJ · media.db"]
  S -->|Fájlolvasás| M["Videók, képek, feliratok"]
  W --> H["Windows-profil"]
  T --> L["Tévé helyi tára"]
  B -->|HTTP 8008| D["Gyári lejátszó · HDMI"]
  D -->|Helyi olvasás| M
  B --> P["Böngészőprofil"]
```

A nyilak a hozzáférés irányát jelölik. A lejátszás alapesetben a kliensen történik. Popcorn HDMI módban a böngésző a gyári lejátszót vezérli. Sem a böngésző, sem a tévé nem igényli a Windows-kliens futását.

## Az adatbázistól a lejátszásig

1. A [start.sh](../services/popcorn/start.sh) a beállított vagy egyértelműen azonosítható NMJ-meghajtót használja. Több lehetséges gyökér esetén explicit választást vár.
2. A [jukebox.c](../services/popcorn/jukebox.c) `SQLITE_OPEN_READONLY` módban nyitja meg a `media.db` fájlt. A [catalog.sql](../services/popcorn/catalog.sql) memóriabeli táblákkal és ideiglenes nézetekkel egyesíti a címeket és a fájlokat. A `query_only` beállítás a nézetek létrehozása után lép életbe.
3. A katalógus a játszható címeket adja vissza. A kliens a kapott listán keres, szűr és rendez. Az adatlapot a cím kiválasztásakor kéri le. A sorozat évadfülei az elérhető videókból épülnek fel.
4. A lejátszónak videóazonosító kell. Egy címhez több videó tartozhat. A kliens a Filmora kiszolgálójának csak azonosítót ad át. A kiszolgáló az NMJ útvonalát ellenőrzött könyvtárakon keresztül, `openat` és `O_NOFOLLOW` használatával oldja fel.
5. A lejátszó bájttartományokat kérhet. A pozíciót a kliens időben menti. Folytatáskor a lejátszó fordítja le a kívánt időpontot a fájl megfelelő részére.

## Plex mint második forrás

A kliensek közvetlenül a Plexszel beszélnek, a Popcorn kiszolgálója nem közvetít. A [plex.js](../apps/shared/plex.js) a web és a tévé, a [Plex.cs](../apps/wpf/Plex.cs) a Windows-kliens része.

- A belépés kódos: a kliens a `plex.tv` címen kér kódot, majd a jóváhagyás után kap visszavonható kulcsot. A kiszolgálót helyi címen keresi.
- A Plexes cím azonosítója `1 000 000 000 + ratingKey`, a videóé `1 000 000 000 + part id`. Így a kedvenc, a megnézettség és a folytatás ugyanazon a kódon fut, a közös állapottal együtt.
- Két cím akkor azonos, ha a típusuk egyezik, az évük legfeljebb eggyel tér el, és a címük vagy a címük utolsó tagja megegyezik. Azonos évben az is elég, ha az egyik cím a másik első tagja. A két nyelven eltérő címeket nem párosítja.
- A videó címe tartalmazza a kulcsot, ezért a felület nem ajánlja fel másolásra vagy külső programnak.
- A közös cím és a közös fájl mindkét oldalon a Popcorn azonosítóját kapja, ezért egy kártyája, egy kedvenc jelölése és egy folytatási pontja van. Epizódnál az évad és a rész száma, filmnél az első fájl párosít.
- A kliens visszatéréskor mindkét listát, nyitott lista mellett ötpercenként csak a Plexét kéri le, hogy a Popcorn merevlemeze pihenhessen. Csak változás esetén rajzol újra.
- A weboldal tartalomvédelmi szabálya (`Content-Security-Policy`) a `plex.tv` mellett a 32400-as port helyi címeit engedi. Ezért a webes Plexhez a kiszolgálót és az oldalt együtt kell frissíteni.

## Webes MKV-lejátszás

A [webes modul](../apps/web/mkv.js) az MKV-fájlokat a böngésző Media Source vagy Managed Media Source felületén játssza le. A [csomagoló](../tools/build_web.py) a zárolt npm-függőségből beépíti a Shaka Player kísérleti kiadását és licencét a HTML-be. A készüléknek nincs szüksége npm-re vagy távoli szkriptletöltésre.

A lejátszó a meglévő `/video/{videoId}` végponton olvassa az MKV bájttartományait. A böngészőben különválasztja a sávokat és újracsomagolja az adatokat, a dekódolás a kliens feladata. A kiszolgáló a médiaforrások között a helyi `blob:` adatfolyamot és a feliratsávok `data:` kezdetű üres WebVTT-forrását is engedélyezi. A hálózati végpontok változatlanok.

A modul a mentett pozíciót másodpercben adja át a lejátszónak betöltéskor. A külső feliratokat az azonosítóhoz tartozó WebVTT-folyamból illeszti be. Bezáráskor a modul felszabadítja a lejátszót, és csak ezután használja újra a videóelemet. A böngésző natív MP4-lejátszása, a VLC, a gyári HDMI-vezérlés és a két telepített kliens ettől független.

## AVI és kiegészítő hangdekódolás

Az [avi.js](../apps/web/avi.js) a `/video/{videoId}` végponton kérdezi le a fájl hosszát, majd pontos bájttartományokat olvas. Az elkülönített Worker betölti a WebAssembly-modult. AVI esetén a modul YUV-képkockákat ad át, a felület az AAC-hang lejátszási idejéhez igazítva rajzolja őket a vászonra. A kliens korlátozza az előre olvasott képkockák számát. Ugráskor eldobja az előző pozícióhoz tartozó adatokat. Kilépéskor megszakítja a lekéréseket és felszabadítja a dekódert.

Ha az MKV-ban a Shaka nem tud hangsávot azonosítani, a kiegészítő modul megpróbálja a képet újrakódolás nélkül, a hangot AAC-ként átadni. A szöveges feliratok időzített WebVTT-bejegyzésekké alakulnak. A kiszolgáló a `/avi-0822/` alatt kizárólag az `index.js`, `worker.js`, `libav.wasm` és `libav-jspi.wasm` neveket szolgálja ki. A fájlok a webalkalmazással azonos eredetről érkeznek.

## Gyári lejátszás

A [távirányító](../apps/web/popcorn.js) a kiválasztott videó elérési útját a Filmora kiszolgálójától kéri. A böngésző az A-210 saját TheDavidBox felületén, a `/playback` útvonalon vezérli a lejátszást. A kiszolgáló a tartalombiztonsági szabályban csak a beállított IPv4-cím 8008-as portjának ezen útvonalát engedélyezi a saját eredetén kívül.

A `get_current_vod_info` válaszában a `fullPath` azonosítja a futó filmet. Egyezéskor a kezelő visszacsatlakozik. Indítás előtt ellenőrzi a zene- és képnézegető állapotát is. Az üres lejátszónak a `start_vod` parancsot a generált címmel, helyi fájl-URI-val, `show` móddal és üres kezdőpozícióval küldi el. Vezérlés előtt ismét összeveti az útvonalat. A bezárás megszünteti a lekérdezéseket, a `stop_vod` kizárólag a leállítás gombhoz tartozik. A HDMI-mód nem ment folytatási pontot a böngészőben.

## HTTP-felület

A katalógus és a média `GET` és `HEAD` kéréseket fogad. A JSON-válaszokban a cím azonosítója és a videó azonosítója két külön fogalom.

| Útvonal | Eredmény |
| --- | --- |
| `/` vagy `/index.html` | Egyetlen HTML-fájlba csomagolt webalkalmazás |
| `/health` | A folyamat állapotjelzése. Az adatbázis elérhetőségét az `/api/catalog` mutatja. |
| `/api/catalog` | `library` és `titles`. A típus `1` film, `2` sorozat. Az `added` a legújabb videó NMJ-dátuma. Régebbi szerveren a gyűjteményazonosító hiányozhat. |
| `/api/title/{titleId}` | Adatlap és a `videos` lista, évad, epizód, játékidő, felbontás és elérhetőség |
| `/api/status` | Verzió, szabad és teljes hely bájtban, működési idő másodpercben. A lemez állapota és hőmérséklete csak friss jelentésnél szerepel. Régebbi szerveren `404`, ekkor a kliens elrejti a blokkot. |
| `/api/state?since={sorszám}` | Közös megtekintési állapot. `GET` olvas, `POST` változást küld. Kikapcsolva `404`. |
| `/api/sync` | Az utolsó **Új videók keresése** kérés eredménye |
| `/poster/{titleId}` · `/wallpaper/{titleId}` | Borító és háttérkép |
| `/video/{videoId}` | Eredeti videó. Érvényes bájttartománynál `206 Partial Content` |
| `/api/popcorn/{videoId}` | A helyi fájl ellenőrzött útvonala a `path` mezőben. Az `X-Filmora-Player: hdmi` fejléc nélkül `403`. A fejléc nem hitelesít. |
| `/api/subtitles/{videoId}` | Külső feliratok listája |
| `/subtitle/{videoId}/{index}` | A kiválasztott felirat WebVTT formátumban |

Hiányzó erőforrásnál `404`, tiltott metódusnál `405`, hibás bájttartománynál `416`, adatbázishibánál `503` érkezhet. A helyi HTTP-végpontokhoz nem tartozik felhasználói hitelesítés. A `/24` hálózati szűrés csak megbízható otthoni hálózaton megfelelő.

### Terhelés és hálózati hibák

- A kiszolgáló egyszerre legfeljebb tíz kiszolgálófolyamatot enged. Ha mind foglalt, az új kapcsolat a rendszer várakozási sorában marad, amíg egy felszabadul.
- A böngészők tartalék kapcsolatokat is nyitnak. Az ilyen, még néma kapcsolat a `TCP_DEFER_ACCEPT` beállítás miatt néhány másodpercig nem foglal folyamatot.
- A weboldal és a képek `ETag` értéke a fájl módosítási idejéből és méretéből áll. Egyező `If-None-Match` esetén `304` a válasz. Az oldalt a böngésző minden megnyitáskor ellenőrizteti, a képeket egy óráig kérdés nélkül használja.
- A JavaScript-kliensek lekérése a [net.js](../apps/shared/net.js) `getJson` függvénye, a WPF-kliensben a [Catalog.cs](../apps/wpf/Catalog.cs) `Retry` osztálya. Megszakadt kapcsolatnál vagy `503` válasznál 0,7 másodperc múlva egyszer újra kérdeznek. Időtúllépésnél nem. `POST` kérést soha nem ismételnek, mert a parancs már végrehajtódhatott.
- A borítókból egyszerre három töltődik, így marad hely a lejátszásnak. A képernyőről lekerült borító nem tartja fel a láthatókat.

### Samsung DLNA-vezérlés

A webes kliens a `GET /api/tv` címen kapja a `samsung.conf` sorszámozott készülékeit. A MAC-címmel megadott készülék IP-jét a [neighbours.h](../services/popcorn/neighbours.h) a kernel ARP-táblájából keresi ki. Ha ott nem válaszol, legfeljebb félpercenként egyszer üres UDP-csomaggal szólítja végig a /24 hálózatot. A `GET /api/tv/{sorszám}/status/{videoId}` lekérdezi az állapotot. A `POST /api/tv/{sorszám}/{művelet}/{videoId}` művelete `play`, `pause` vagy `stop`. Mindegyikhez a helyi IP-címet tartalmazó Host és az `X-Filmora-Player: tv` fejléc kell. A POST esetén a szerver a Filmora helyi HTTP Origin értékét is ellenőrzi. Ez nem hitelesítés. Ne tedd ki a szolgáltatást az internetre.

A Popcorn ellenőrzi a Samsung leíróját, az AVTransport állapotát és aktív lejátszáskor a média címét. A kliens nem adhat tetszőleges hálózati címet. Új indításkor a szerver azonosító alapján ellenőrzi a médiafájlt, majd a saját `/video/{videoId}` címét adja át a tévének. A tévé közvetlenül olvas. Az NMJ és a videófájl változatlan. A böngészős átalakítások és az előzmények nem kerülnek át a tévére.

### Film törlése

A szerver indításkor ellenőrzi a `delete.allow` címlistát. A MAC-címes sorokat minden kérésnél az ARP-táblához méri. Enélkül kizárólag olvasásra nyitja meg a médiatárat. A 99-es felhasználóként működő HTTP-folyamat engedélyezett géphez és filmhez adja vissza a `canDelete` jelzőt. A 1001-es azonosítójú, külön folyamat a socketen átadott kliens címét újra ellenőrzi. A három kliens azonos protokollt használ.

1. A `POST /api/remove/{titleId}` kérés az `X-Filmora-Remove: preview` fejléccel listát és kétperces, egyszer használható azonosítót kér. A kiszolgáló csak a saját katalógusából olvas útvonalakat.
2. Jóváhagyáskor ugyanebben a fejlécben az azonosító érkezik. A kiszolgáló írási tranzakcióban újra ellenőrzi az adatbázist, a fájlokat és a mappákat. Szimbolikus link, közös videó vagy eltérés esetén leáll. Közös mappában a kiegészítő fájl ahhoz a videóhoz tartozik, amelynek a neve a leghosszabban egyezik, így a `Rocky` törlése nem viszi el a `Rocky.II.srt` feliratot.
3. A fájlok a meghajtó gyökerének új `.filmora-pending-*` könyvtárába kerülnek. A manifest fájl rögzíti az eredeti elérési utakat. Az NMJ-módosítás sikertelenségekor a program visszaállítja a fájlokat. Sikeres véglegesítés után eltávolítja az átmeneti fájlokat és az üres saját könyvtárakat.
4. Áramkimaradáskor a fájlrendszer és az SQLite állapota eltérhet. Helyreállítás előtt állítsd le az írásokat. A manifest első sorában lévő címazonosító és a további sorokban lévő fájlszámok alapján ellenőrizd az NMJ-t és az eredeti útvonalakat. Ne töröld automatikusan a megmaradt könyvtárat.

A közös műfajok, személyek, külön fotóként indexelt képek és más eszközök helyi előzményei megmaradnak. A csak helyi kiegészítő SQL-ben létező címhez nincs tartós NMJ-rekord. A videó eltávolítása után a lejátszhatósági szűrő kizárja a katalógusból.

### ReadyMedia

Az opcionális `readymedia.sh` szétválasztja a törlési jogosultságot és a szolgáltatás vezérlését. Az nmt felhasználó egyetlen üres `pending` könyvtár létrehozásával jelez az NMJ COMMIT után. A root által futtatott segéd nem vesz át fájlnevet, parancsot vagy azonosítót a kliensből. A jelzés elfogyasztása előtt eltárolja az előző folyamat azonosítóját. Új PID és a befejezést igazoló naplósor kell a visszaigazoláshoz. A beolvasás alatt érkező törlések a következő körre maradnak. Előnézet és visszagörgetés nem kér frissítést. Az indítási hiba nem változtatja meg a már lezárt NMJ-tranzakció eredményét.

### Böngészőengedélyek

A külön engedélyezhető párosítás a `POST /api/remove/browser` útvonalon működik. A helyi Host és Origin ellenőrzése mellett kötelező az `X-Filmora-Pair` műveleti fejléc. A kiszolgáló a tényleges hálózati kapcsolatból állapítja meg a kezelőgép címét. A `delete.allow` első érvényes címe kezelheti az engedélyeket. A többi felsorolt cím megtartja a korábbi törlési jogot.

Az öt percig érvényes, függő kérések a memóriában maradnak. Egyszerre nyolc kérelem és tizenkét párosított böngésző lehet. A nyolc számjegy a kérelem egyeztetésére szolgál. Az engedély a böngészőben egy véletlen azonosítót tartalmazó HttpOnly, SameSite=Strict sütin alapul, amelynek útvonala `/api/remove/`. Az azonosító nem kerül a katalógusba vagy a párosítási listába. A szerver a jóváhagyott eszközök privát listáját a `paired/devices` fájlban tárolja. Újraindításkor csak a jóváhagyott engedélyek maradnak meg. A visszavonás az eszköz korábbi törlési előnézetét is érvényteleníti.

### Újraindítás és kikapcsolás

Ugyanez az útvonal fogadja a `reboot` és a `poweroff` műveletet. A listázott címről helyi Origin nélkül is elfogadja, mert a Tizen- és a WPF-kliens nem küld ilyet. A jogosultságot az 1001-es folyamat ellenőrzi újra, és egyetlen bájtot ad át egy külön segédfolyamatnak. Csak ez marad root, és kizárólag a `/sbin/reboot` vagy a `/sbin/poweroff` programot indítja, paraméter nélkül. A segéd csak érvényes `delete.allow` mellett fut. A katalógus `canPower` jelzője jelzi a kliensnek a jogosultságot.

## Közös viselkedés és helyi állapot

A [közös JavaScript-modult](../apps/shared/catalog.js) a [common.py](../tools/common.py) illeszti be a webes és a tévés csomagba. Itt történik a katalógus normalizálása, a szűrés, a rendezés és a helyi tár kulcsainak képzése. A WPF-kliens ugyanazokat az adatokat a [Catalog.cs](../apps/wpf/Catalog.cs) típusaival olvassa. A témák színeit a [theme.css](../apps/shared/theme.css), a Windows-kliensben a [Theme.cs](../apps/wpf/Theme.cs) adja. Színt mindig mindkettőben módosíts. A három kezelőfelület külön kezeli a fókuszt és a lejátszást.

| Állapot | Hatókör | Élettartam |
| --- | --- | --- |
| Téma | Kliens | A következő indításra megmarad |
| Rendezés | Gyűjtemény | A következő indításra megmarad |
| Kedvenc, kiválasztott évad | Cím | A kedvenc egy teljes sorozatra is vonatkozhat |
| Megnézettség, pozíció | Videó | A végigjátszás vagy kézi jelölés törli a pozíciót |
| Keresés, aktuális fókusz | Kliensnézet | Az aktuális munkamenethez tartozik |

A web és a Tizen a `localStorage` tárat használja. A `filmora.v2.<library>.` előtag különíti el az új gyűjteményeket. A `legacy` katalógus megtartja a korábbi `filmora.v1.` kulcsokat. Ha a tár nem írható, az állapot a memóriában marad. A WPF-kliens a `%LOCALAPPDATA%\Filmora\history.json` fájlban a kiszolgáló címe és a gyűjtemény szerint választ profilt.

A közös állapot a Popcornon a `state/state.db` fájlban van, gyűjteményenként kulcs, érték, időpont és sorszám formában. A kliens a `/api/state?since=<sorszám>` címről csak az újabb sorokat kéri. Változáskor ugyanide küldi POST-kéréssel a változás korát, kulcsát és értékét. Azért a korát, mert az eszközök órája eltérhet. A később keletkezett érték marad meg, a kliens is így dönt egy még el nem küldött változásnál. Ha a kiszolgáló sorszáma kisebb a vártnál, a Popcorn lemeze kicserélődött. A kliens ekkor mindent visszaküld a saját idejével, és az elejéről olvas újra. Ha a Popcorn órája még nem állt be, a friss változás az utolsó mentett után kap időpontot. A `seen.`, `ms.seen.`, `fav.` és `book.` kezdetű kulcsok közösek. A megosztás előtti helyi előzmény időpont nélküli, ezért csak a hiányzó sorokat tölti ki.

Az **Új videók keresése** kérését a szerver a megosztás `.filmora-sync/request` fájljába írja. A számítógépen futó `sync_library.py --watch` elvégzi, az eredményt a `result.json` fájlban adja vissza, a kliens pedig a `/api/sync` címen olvassa. A kéréshez a törléssel azonos jogosultság kell. A Popcorn maga nem ír az NMJ-be.

A JavaScript-kliensek ezredmásodperceket mentenek, nagyjából tíz másodpercnyi elmozduláskor és a lejátszó bezárásakor. Az AVPlay ezredmásodperccel, a HTML videó másodperccel dolgozik. Az asztali kliens kilépéskor a LibVLC idejét olvassa. A LibVLC a megszakadt kapcsolatot is a fájl végének jelezheti. A videó ezért csak akkor számít megnézettnek, ha legfeljebb egy perc vagy a hossz öt százaléka volt hátra. A külső VLC nem ad vissza lejátszási eseményeket a webalkalmazásnak.

## Kiadások határa

A helyi összeállítás felhasználhatja a `.local` könyvtár saját cím-, kép- és SQL-beállításait. A hordozható csomag külön munkakönyvtárban készül, a [release.py](../tools/release.py) tételes fájllistájából. A [setup.py](../tools/setup.py) a célhálózat címével készíti elő a Tizen-projektet és a szerver konfigurációját. A tévés aláírás a telepítő saját környezetében történik.

## Zenei katalógus

A filmek forrása az NMJ. A zenei útvonalakat a `services/popcorn/music.h` kezeli a ReadyMedia külön, csak olvasásra megnyitott SQLite-adatbázisából (`/nmt/readymedia-1.3.3/catalog/files.db`). Az adatbázis és a képek olvasási jogosultsága a Filmora szolgáltatás felhasználójának szükséges. A hiányzó zenei adatbázis 503-as választ eredményez a zenei végpontokon. A filmes katalógus ettől függetlenül használható.

| GET vagy HEAD | Tartalom |
| --- | --- |
| `/api/music` | Könyvtárazonosító és a számok címkéi, lemez- és sorszám, időtartam és hangformátum |
| `/album-art/<id>` | Helyi nagy kép, NMJ-poszter, mappakép vagy ReadyMedia-borító |
| `/audio/<id>` | Eredeti hangfájl, HTTP Range támogatással |

A szerver a zeneszámhoz tartozó relatív útvonalból számítja a kulcsot. Az opcionális `album-art/<key>.jpg` fájl az alkalmazás könyvtárában kaphat helyet. Ide kézzel vagy előzetes feldolgozással elmenthető egy jobb minőségű beágyazott kép. A szolgáltatás futás közben nem ír ebbe a könyvtárba. Ha nincs ilyen fájl, a `SONGS.PATH` pontos egyezése alapján a `SONG_ALBUMS_SONGS` és a `SONG_ALBUM_POSTERS` táblából olvassa ki az eredeti képet. Csak az NMJ zenei poszterkönyvtárát fogadja el. Ha ez sem használható, megmarad a mappa képe és a ReadyMedia tartaléka.

A kliens számítja a csoportokat az album címe és a hangoskönyv-jelölés alapján. Azonos című albumok ezért összeolvadhatnak. A listákban a relatív útvonalból képzett kulcs szerepel. Ez az azonosító újraindexeléskor is használható, ha a fájl útvonala ugyanaz marad. A böngésző és a Tizen az `apps/shared/music.js` és `music.css` fájlokat használja, a WPF saját `MusicView` nézetet és LibVLC-t kapott. Egyik kliens sem ír a zenetárba.
