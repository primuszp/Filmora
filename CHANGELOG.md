# Változásnapló

## Kiadatlan

- A hangoskönyvek kategória és azon belül gyűjtemény szerint szűrhetők a tévén, a weben és a Windows-kliensben. Az adat a könyv műfaja, új adatbázismező nem kell hozzá.
- A Plex második forrásként csatlakoztatható mindhárom kliensben, kódos belépéssel. A közös címek egyszer szerepelnek, a megnézettség és a folytatási pont átjön a Plexből.
- A Popcornon és a Plexen is meglévő cím adatlapján kiválasztható, honnan induljon. A kedvenc, a megnézettség és a folytatási pont közös.
- A lista magától követi a Plex és a Popcorn változásait, a weben és a tévén a beállításokból kézzel is frissíthető.
- A weben a Beállítások külön nézetben nyílik, saját vissza gombbal. A böngésző és a telefon Vissza gombja egy szintet lép vissza a beállításokból, az adatlapról, a lejátszóból és a zenékből.

## 0.16.1 · 2027. január 1.

- A kiszolgáló terheléskor nem utasít el kérést, hanem sorba állítja. A böngészők üres tartalék kapcsolatai nem foglalnak el feldolgozót.
- A weboldal és a borítók változatlan példányát a kiszolgáló nem küldi el újra (`ETag`, `304`).
- Mindhárom kliens egyszer megismétli az elveszett olvasási kérést. Parancsot, például törlést, soha nem ismétel.
- Adatbázishiba esetén az adatlap hibát jelez, nem üres részlistát mutat.
- A Windows-kliensben a megszakadt kapcsolat nem számít a film végének, ezért nem vész el a folytatási pont. Hangoskönyvnél a lejátszás hiba után a könyvjelzőtől megy tovább.
- Csere vagy hosszú leválasztás után minden eszköz ugyanarra a közös állapotra áll be. Hibás Popcorn-óra mellett sem vész el friss változás.
- Ha a tévé nem tud a mentett helyre ugrani, a mentés megmarad.
- A Folytatás sor az utolsó rész után a korábban kihagyott részt ajánlja.
- Többrészes film első része után újra a következő rész lesz kijelölve.
- A hangoskönyv könyvjelzője megmarad, ha keresésből egyetlen fejezetet hallgatsz végig. A fejezet végi elalvás után a következő fejezet indul.
- Az új videók felvétele közben az ablak bezárható. A figyelő hibás TMDB-válasz után is fut, és minden kereséskor friss adatot kér.
- Közös mappában a törlés nem viszi el a hasonló nevű másik film feliratát.
- A Windows-kliensből egyszerre egy példány fut, így a lejátszási listák nem íródnak felül.
- Érintéssel vagy egérrel megnyitott webes adatlapon újra olvasható a **Katalógus** gomb felirata.

## 0.16.0 · 2027. január 1.

- A megnézettség, a folytatási pontok és a kedvencek közösek a tévéken, a weben és a Windows-kliensben. Az adat a Popcornon, az NMJ-től külön fájlban van. A [bekapcsolásához](docs/A210.md#közös-állapot-bekapcsolása) egy mappa kell. Nélküle minden eszközönként marad.
- A kezdőlap tetején a **Folytatás** sor mutatja a félbehagyott filmeket és a megkezdett sorozatokat, legfeljebb hatot.
- Egy rész végén tíz másodperces visszaszámlálás után indul a következő, évadváltáskor is. A **Mégsem** leállítja.
- A hangoskönyvek megjegyzik a fejezetet és a helyet, és gyorsabban is hallgathatók. A zenelejátszó elalváskapcsolót kapott. Hangoskönyvnél nincs többé véletlen sorrend.
- A beállítások **Új videók keresése** gombja listázza, majd jóváhagyás után felveszi az új videókat. Ehhez egy számítógépen futnia kell az `npm run sync:watch` parancsnak.
- A tévén és a zenéknél a még be nem töltött vagy hiányzó borító helyén film-, zene- vagy hangoskönyvikon látszik, nem üres keret.
- A Filmora ikonja 512 képpontos lett, így 4K tévén is éles. A forrása az `assets/icon.svg`.
- A `samsung.conf` és a `delete.allow` MAC-címet is elfogad. Így a tévére küldés és a törlési jogosultság akkor is működik, ha a router új IP-címet ad a készüléknek.
- A zenei számlistában a vonalak nem futnak bele a lejátszott vagy kijelölt sor lekerekített hátterébe.
- Mindhárom kliens három témát kapott: sötétkék, fekete és világos. A beállításokban váltható, azonnal érvényes, és eszközönként megmarad. A web és a tévé adatlapja, valamint a videólejátszó minden témában sötét.
- Új rendezés: a legutóbb hozzáadott filmek és sorozatok kerülnek előre. Sorozatnál a legújabb rész dátuma számít.
- A beállítások mutatják a Popcorn szabad helyét, a bekapcsolás óta eltelt időt, és ha van friss lemezellenőrzés, a lemez állapotát és hőmérsékletét. Az adat az új `/api/status` végpontról jön.
- Az adatlapon látszik a játékidő, a lejátszás gombnál a képfelbontás is (SD, 720p, 1080p vagy 4K), ha az NMJ ismeri.
- A Popcorn mindhárom kliens beállításaiból újraindítható és kikapcsolható. A törlési jogosultság kell hozzá, a parancsot meg kell erősíteni. A tévén a beállítások a fogaskerék ikonról nyílnak.
- A zenéknél a Vissza gomb jól látható gombformát kapott. Egérrel vagy érintéssel visszalépve már nem marad kijelölve sem a megnyitott album, sem a mutató alá kerülő elem.
- A Windows-kliens nyelvválasztójában a nyelv neve olvasható.
- Az új `tools/sync_library.py` felveszi az új videókat az NMJ-adatbázisba, TMDB-adatokkal és borítóval. Alapból csak listáz, írás előtt biztonsági mentést készít. A használata a [fejlesztői leírásban](CONTRIBUTING.md#új-videók-felvétele) olvasható.

## 0.15.0 · 2026. december 31.

- A GitHubon elérhető A-210-csomag offline telepíthető. A régi AVI- és DTS-formátumok kiegészítő dekóderét a `--with-decoder` kapcsolóval kérheted a telepítéskor.
- A Tizen, a WPF és a webes kliens azonos elnevezésű almappákat kapott az `apps`, a `tests` és a `docs` alatt. A [dokumentáció tartalomjegyzéke](docs/README.md) összeköti a használati útmutatókat a magyar és angol fejlesztői leírásokkal.
- A Windows-kliens forrása átkerült az `apps/wpf` mappába. A futtatható program továbbra is a `dist/desktop` mappában készül el.
- A mobilos weboldalon a Zenék a többi kategória mellett jelenik meg. A lejátszósávban számléptetéskor is egyetlen ikon látszik gombonként.
- A weben az Esc, a nyilak, a szóköz és a Home a tekerősávon állva is vezérli a lejátszót. Az Alt+← a böngészőé marad. A lejátszó és a távirányítók gombjain látszik a billentyűzetfókusz.
- A weboldalon a betöltésre váró borítók helyén a cím olvasható. Az epizódoknál a Popcorn HDMI és a Tévére gomb visszafogottabb, a lista alja elhalványul.
- A tévén a borítók és az epizódsorok feliratai egy vonalba kerültek.
- A Windows-kliens zenelejátszója ugyanazokat az ikonokat és csúszkát használja, mint a videólejátszó. Az albumborítók legfeljebb hármasával töltődnek, így nagy zenetárnál sem maradnak ki.
- A Windows-kliens kapcsolódási ablakában a Mégse gombon nyomott Enter már nem indít kapcsolódást.
- Egy epizód végén mindhárom kliensben a következő rész lesz kijelölve. A weben a teljes képernyőből kilépve is visszakerül a fókusz az epizódra.
- A web és a Windows-kliens megjegyzi a hangerőt. Az M mindkettőben némít, Windowson a Fel és a Le nyíl a hangerőt állítja, és a némítás ikonja az előző videóról megmaradt némítást is mutatja.
- A Windows-kliens az utolsó három másodpercben bezárt videóhoz már nem ment folytatási pontot. A kiválasztott évad színe elkülönül a lejátszás gombtól, a jelölés és az évadváltás után megmarad a billentyűzetfókusz.
- Ha a webes katalógus nem tölthető be, az Újrapróbálás gombbal újra kérhető. A zenei címek vékonyabb betűvel jelennek meg.
- A szerver egy megszakadt kapcsolat vagy átmeneti erőforráshiány miatt már nem áll le.

## 0.14.2 · 2026. december 31.

- Tizen tévén a zenei kínálat 12 borítós lapokon jelenik meg. A teljes képernyős albumoldalon nyolc soronként lapozhatsz. A Vissza gomb visszaállítja a kijelölt albumot.
- Egységes menümagasságok és tipográfia, a képektől független távirányítós navigáció és az elakadt képkérések időkorlátja.
- A zenetár előnyben részesíti a helyi nagy felbontású borítókat és az NMJ eredeti albumképeit.

## 0.14.1 · 2026. december 31.

- A tévés kereső új, vektoros nagyítóikont kapott.

## 0.14.0 · 2026. december 31.

- Zenék és hangoskönyvek a webes, Samsung Tizen és Windows alkalmazásban. A ReadyMedia adja a címkéket és a mappaborítók mellett használható képeket.
- Új lejátszósáv, keresés, keverés és eszközönként tárolt, szerkeszthető lejátszási listák.
- A zenei HTTP-felület csak olvasást enged. A szerver a hangfájlokat átkódolás nélkül továbbítja.

## 0.13.0 · 2026. december 31.

- A Filmora a véglegesített filmtörlések után automatikus ReadyMedia-frissítést kérhet. A külön bekapcsolható segéd foglaltság esetén később próbálkozik.

## 0.12.0 · 2026. december 31.

- A webes Filmora párosítható a telefon böngészőjével. A törlési jog a telefon helyi IP-címének megváltozásakor is megmarad.
- A kezelőgép listázza és visszavonhatja a párosításokat. A szolgáltatás alapból kikapcsolt állapotban marad.

## 0.11.0 · 2026. december 31.

- A webes, a Tizen- és a Windows-kliensben engedélyezhető a film végleges törlése. A listát a Popcorn állítja össze és ellenőrzi jóváhagyáskor.
- A törlés külön folyamatban fut, saját eszközlistával. A hordozható kiadásban alapból kikapcsolt funkció.

## 0.10.0 · 2026. december 31.

- A webes Filmora a Popcornról közvetlenül Samsung tévére küldheti a kiválasztott filmet vagy epizódot. A készüléklista helyi és opcionális.
- A weboldal jelzi a lejátszást, a foglalt és az elérhetetlen készülékeket. A kiválasztott videó szüneteltethető, folytatható és leállítható.

## 0.9.0 · 2026. december 31.

- A webes változat helyben dekódolja az XviD, DivX 3 és DivX 5 AVI-filmek képét és hangját. A dekóder csak igény szerint töltődik be.
- MKV esetén a webes kliens AAC-átalakítást próbál, ha a Shaka nem talál használható hangot.
- A kiszolgáló, a weboldal és a négy dekóderfájl együtt frissítendő. A HDMI-vezérlés, a Tizen és a Windows kliens változatlan.

## 0.8.0 · 2026. december 31.

- A webes Filmora helyben, a böngészőben csomagolja át a támogatott MKV-videókat a Shaka Player 5.4.0 kísérleti moduljával.
- A beágyazott sávok kiválasztása, a folytatás és a megnézettség a webes kezelőfelületen érhető el.
- A weboldal és az A-210 kiszolgáló együtt frissítendő. A gyári HDMI-lejátszás, a Tizen és a Windows kliens változatlan.

## 0.7.0 · 2026. december 30.

- A webes **Popcorn HDMI** gomb a gyári A-210 lejátszót vezérli. A távirányító újra megnyitható a futó filmnél.
- Az iOS böngésző saját lejátszóját a **Böngésző** gomb indítja. A VLC külön elérhető.
- A weboldal és az A-210 kiszolgáló együtt frissítendő. A Samsung és Windows alkalmazás változatlan.

## 0.6.0 · 2026. december 30.

- Új lejátszósáv, Elölről gomb, szünet, időugrás és sebességváltás mindhárom kliensben.
- A webes és Windows-lejátszó 0,75×–2× sebességet, a Samsung 2× és 4× gyorskeresést kínál a támogatott videóknál.
- Az iOS kliens betöltés előtt jelzi az AVI és MKV várható lejátszási gondjait, és felkínálja a VLC-t.
- Az A-210 kiszolgálóprogramja és az NMJ-adatbázis változatlan. A webes felület frissítéséhez elég az új HTML-fájl.

## 0.5.0 · 2026. december 30.

### Felhasználói változások

- A böngészőben és Samsung tévén is elérhető a Kedvencek fül, a cím, év és értékelés szerinti rendezés és a megszakított filmek, epizódok folytatása.
- A rendezés, a kedvencek és a megtekintési állapot mindhárom kliensben helyben, gyűjteményenként külön maradnak. A meglévő NMJ-adatbázist nem kell átalakítani.
- A Windows-kereső egységes, lekerekített mezőt kapott. A kijelölt fülön sötét felirat látszik, a fókuszt a kereső külső szegélye mutatja.
- Telefonon a műfaj és a rendezés külön sorban kap helyet a keresés és a beállítások felett.

### Fejlesztés és frissítés

- A `Filmora.slnx` egy helyen nyitja meg a WPF-alkalmazást és a hozzá tartozó tesztprojektet. A tesztek a `tests/clients`, `tests/desktop` és `tests/server` könyvtárakban vannak.
- Új ellenőrzés vizsgálja a valódi böngészős videó folytatását újratöltés után. A kiadási próba a hordozható ZIP-ből beállított mindkét JavaScript-klienst futtatja.
- A 0.4.0-s szerverrel használhatók az új kliensek. Meglévő telepítésnél tartsd meg a gyűjteményazonosítót és a Samsung szerzői tanúsítványt. Külső VLC-lejátszás után továbbra is kézzel jelöld a látott részeket.
