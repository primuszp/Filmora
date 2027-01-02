# A Filmora használata

[Áttekintés](../README.hu.md) · [Tizen](tizen/README.md) · [Web](web/README.md) · [Windows és billentyűparancsok](wpf/README.md) · [Telepítés](A210.md)

[Nyelvválasztás](Localization.md) – A felület nyelve a hangsávtól és a filmfelirattól független.

## A tévén

A borítók között a nyilakkal mozoghatsz. A felső sorból a **Fel** nyíl a menübe visz. A menü két vége összeér, így a Minden fülről gyorsan elérhető a kereső.

| Művelet | Távirányító |
| --- | --- |
| Keresés az első borítóról a Minden nézetben | Fel → Balra → OK. Írd be a keresett szöveget, majd válaszd a Találatok gombot. |
| Műfaj kiválasztása ugyaninnen | Fel → Balra → Balra → OK |
| Rendezés | A felső menüben válaszd a Cím A–Z gombot. Az OK a legutóbb hozzáadott, az év, az értékelés, majd újra a cím szerinti sorrendre vált. A Le nyíllal térhetsz vissza a borítókhoz. |
| Adatlap | A borítón nyomj OK-t. |
| Kedvencek | A film első lejátszógombjáról lépj felfelé. Sorozatnál az első epizódról az évadfülre, majd onnan még egyet felfelé. A szívnél az OK hozzáadja vagy eltávolítja a címet. |
| Évad és epizód | Az évadok között a bal és jobb nyíl vált. Az OK vagy a Le nyíl az epizódokra lép. Egy évad esetén rögtön a részeket látod. |
| Megnézettség | A részen Jobbra → OK. Balra visszalépsz a lejátszógombra. |
| Hangsáv és felirat | Lejátszás közben a Fel a hangsávokat, a Le a feliratokat nyitja. A nyilakkal válassz, majd nyomj OK-t. |
| Vissza | Bezárja a választót, leállítja a lejátszást vagy visszalép az előző nézetre. A szűrt katalógusban először a szöveg és a műfaj szerinti szűrést törli. |

## Böngészőben és telefonon

A Minden, Filmek, Sorozatok és Kedvencek fülek mellett a műfaj, a rendezés és a keresés együtt használható. Próbáld ki az `elo` vagy `tudomany` részletet. Ékezet nélkül is találatot kapsz, ha a katalógusban van megfelelő cím vagy műfaj.

Az adatlap jobb felső sarkában a szív a teljes címet jelöli. A rész mellett a **Jelölés** csak arra az epizódra vonatkozik. A számláló az aktuális évadot, a borítón látható jelzés az egész sorozatot összesíti.

A **Beállítások** alatt választhatsz elsődleges hangot és feliratot. A beépített lejátszóban azok a sávok kapcsolhatók, amelyeket a böngésző hozzáférhetővé tesz. iPhone-on a **▶ Böngésző** gomb közvetlenül a böngészőben indítja az eredeti videót. A **VLC** gomb ugyanazt a Popcornról érkező adatfolyamot nyitja meg a külső alkalmazásban. Ha a böngészőben 12 másodperc után sincs lejátszható képkocka, a Filmora felajánlja a VLC-t. A döntés a tiéd, a lassú betöltést tovább várhatod. Ha ott nézted végig a filmet, visszatéréskor kézzel jelöld megnézettnek.

### MKV-lejátszás a weboldalon

Az A-210-en a weboldalt és a kiszolgálót együtt frissítsd legalább a 0.8.0 verzióra. Nyisd meg az oldalt a helyi hálózaton. iPhone-on a film vagy epizód melletti **Böngésző** gombot válaszd. Ha a Safari engedélyt vár a hangos lejátszáshoz, érintsd meg a ▶ gombot. A fejlesztői gép kikapcsolva maradhat. HDMI-kábelre és internetre sincs szükség.

A böngésző az MKV szükséges részeit olvassa a Popcornról. Az eredeti fájl érintetlen marad. A lejátszóban választhatsz az elérhető hangsávok és feliratok közül. Az alapbeállítás a magyar hang és az azonosítható kényszerített magyar felirat. A folytatási pont ebben a böngészőben marad.

A csomag helyben tartalmazza a [Shaka Player](https://github.com/shaka-project/shaka-player) 5.4.0 kísérleti MKV-modulját és az Apache 2.0 licencet. iPhone-on legalább Safari 17.1 és Managed Media Source szükséges. A fájlhoz keresési index, a hanghoz és képhez megfelelő böngészőtámogatás kell. A telefonos MKV-módban az AirPlay korlátozott lehet. Ha nincs kép vagy hang, nyisd meg a filmet a külön **VLC** gombbal.

### AVI és DTS-hang a weben

A **Böngésző** gombbal régi XviD-, DivX 3- és DivX 5-videókat is megnyithatsz. A 0.9.0-s verziótól a weboldal a Popcornról tölti be a [libav-wasm](https://github.com/banou26/libav-wasm) 0.8.22 modulját, amikor szükség van rá. Ez első indításkor néhány másodpercet igényelhet. A böngésző a videóhoz tartozó indexet és csak a szükséges fájlrészleteket kéri. A lemezre nem készül új film.

A régi AVI-k képét a telefon vagy a számítógép szoftveresen dekódolja, ami jobban terhelheti az akkumulátort. A hang AAC formátumban kerül a böngésző lejátszójába. Ha az MKV lejátszásakor a Shaka egyetlen használható hangsávot sem talál, a Filmora megpróbálja így megszólaltatni például a DTS-hangot is. A kép ilyenkor az eredeti kódolásban marad. A nagy felbontású HEVC lejátszása továbbra is eszközfüggő.

A Filmora saját teljes képernyős nézetét használd. Az AVI képe külön rajzfelületen jelenik meg, így a rendszer videólejátszója és az AirPlay nem kapja meg. Ha a böngésző túl lassú vagy hiányzik a Media Source, a WebAssembly vagy a Worker támogatása, iPhone-on választhatod a VLC-t.

Frissítéskor az új kiszolgáló és HTML mellé másold át a négy `avi-0822-*` fájlt is. A készüléken nincs szükség Windowsra, npm-re vagy internetkapcsolatra. A helyi ZIP tartalmazza a külső futtatókódot. Nyilvános kiadás előtt ellenőrizd a függőségek terjesztési feltételeit. A forráscsomag csak a függőség hivatkozását és verzióját tartalmazza.

### Küldés Samsung tévére a weboldalról

A film vagy epizód mellett válaszd a **Tévére** gombot, majd a kívánt készüléknél az **Indítás** lehetőséget. Lejátszás közben a felső sáv tévéikonja is megnyitja a listát. A lista megnyitása önmagában nem kapcsolja át a tévét. Az első indításkor a Samsung engedélyt kérhet.

A tévé az elejétől, közvetlenül a Popcornról olvassa az eredeti videót DLNA-n. A telefon és a PC nem továbbítja a filmet. Az ablak bezárásával a tévén folytatódik a lejátszás. Ugyanannál a résznél újra megnyitva elérhető a **Szünet**, a **Folytatás** és a **Leállítás**. Másik aktív hálózati videót a Filmora nem cserél le. Más tévéforrás képe indításkor átválthat.

A tévé saját kodekjei, hangsávjai és feliratai használhatók. A böngésző időpontja és sávválasztása nem kerül át. Ha a fájl csak a böngészőben működik, iPhone-on próbáld a **Böngésző** gombot és a **Vezérlőközpont → Képernyőtükrözés** lehetőséget egy AirPlay-képes tévével. A tükrözéshez a telefonon futnia kell a lejátszásnak.

### Film végleges törlése

A weben, a Samsung tévén és Windowson nyisd meg a film adatlapját, és válaszd a **Törlés** gombot. A tévén a lejátszás sorából a fel nyíllal lépj a kedvencekhez, majd a bal nyíllal a törléshez. A fel és le nyíl görgeti a fájllistát. Alapból a **Mégsem** van kijelölve. A jobb nyíl után az **OK** végleg törli a felsorolt elemeket a Popcorn merevlemezéről és a filmhez tartozó bejegyzéseket az NMJ-ből. A többi eszközön frissítsd a katalógust.

A művelet kizárólag filmhez érhető el. Ellenőrizd a felsorolt útvonalakat, köztük a feliratokat, képeket és almappákat. A megosztott könyvtár, másik film, más rekord által használt kép és az ismeretlen fájltípus megmarad. Egy gyűjteményben egy címhez több videó is tartozhat. A megerősítés két percig érvényes. Megváltozott lista esetén kérj új előnézetet. Nincs lomtár.

### Böngésző párosítása

1. A saját telefonodon nyisd meg a Filmorát normál böngészőlapon. Válaszd a **Beállítások → Törlési és leállítási jogosultság → Párosítás kérése** lehetőséget. Ugyanez a panel nyílik meg, amikor először választod a **Törlés** gombot egy film adatlapján.
2. A kezelőgépen nyisd meg a webes Filmora **Beállítások → Törlési és leállítási jogosultság** menüjét. Ha már nyitva van, frissítsd a listát. Egyeztesd a nyolcjegyű számot a telefonon láthatóval, majd válaszd az **Engedélyezés** gombot. A kérelem öt perc után lejár.
3. A telefon néhány másodpercen belül átveszi a jóváhagyást. A párosítás önmagában semmit sem töröl. Törléshez mindig ellenőrizd az előnézetet és válaszd az **OK** gombot.

A párosítás a böngésző adott profiljához és a Popcorn címéhez kötődik. A telefon IP-címe megváltozhat. A kezelőgép ezután kikapcsolható. Az engedély az adott böngészőben vagy a kezelőgépen visszavonható. A süti legfeljebb egy évre szól. Ha törlöd a webhely adatait, másik böngészőt használsz vagy a süti lejár, párosíts újra, majd a kezelőgépen vond vissza a régi bejegyzést.

### Popcorn HDMI

Csatlakoztasd az A-210-et HDMI-kábellel a tévéhez, és válaszd ki a megfelelő bemenetet. Nyisd meg a Filmorát a telefon böngészőjében a Popcorn helyi IPv4-címén. A film vagy epizód mellett érintsd meg a **Popcorn HDMI** gombot. A gyári lejátszó közvetlenül a lemezről olvas. A telefon távirányítóként működik. Ezzel a móddal nem küldhetsz képet Wi-Fi-n másik tévére vagy a telefonra.

- A **Szünet**, **Folytatás**, **Elölről**, ±30 másodperc és a csúszka az A-210 lejátszását vezérli. A sebesség, a hangsáv és a felirat a készülék által jelzett lehetőségektől függ. A sávok számozása a gyári lejátszót követi.
- A bezárás után a film tovább fut. Ugyanannál a résznél a **Popcorn HDMI** újra megnyitja a távirányítót. A **Leállítás** befejezi a lejátszást. Ha másik tartalom fut, a Filmora nem szakítja meg. A megnézettséget kézzel jelöld.
- A módhoz a 0.7.0-s vagy újabb webes felület és kiszolgáló, valamint az A-210 gyári HTTP-vezérlése szükséges a 8008-as porton. Csak megbízható helyi hálózaton használd. A vezérlést ne tedd elérhetővé az internet felől.

## Újrakezdés, tekerés és sebesség

A lejátszósáv **Elölről** gombja a kiválasztott epizódot vagy filmet nulláról indítja. A megtekintési jelölést nem változtatja meg. A korábbi folytatási pont helyett a következő megállításkor már az új pozíció számít.

- Tévén az OK megjeleníti a rejtett vezérlőket. A középső lejátszógombról két Balra után az Elölről, két Jobbra után a sebesség érhető el. Az OK 1×, 2× és támogatott fájlnál 4× között vált. Gyorskereséskor kimaradhat a hang. A 30 másodperces ugrás visszaállítja a normál sebességet.
- Böngészőben és Windowson az idősáv mellett tíz másodperces ugrás, szünet és 0,75×–2× közötti sebességválasztó van. A videón állva Home-mal is újrakezdhetsz. Az M némít.
- iPhone-on a Filmora a beépített webes lejátszóhoz szükséges képességek hiányában az AVI- és MKV-fájlokhoz előre felajánlja a VLC-t. A **Próba mégis** az eredeti fájlt próbálja lejátszani. A formátumot a kiszolgáló nem változtatja meg.

## Folytatás

Ha a Popcornon be van kapcsolva a közös állapot, a megnézettség, a folytatási pontok, a kedvencek és a hangoskönyv-könyvjelzők minden eszközön azonosak. Ütközéskor a legutóbbi változás érvényes. Ha a Popcorn nem érhető el, az eszköz helyben jegyez, és később küldi el. A lejátszási listák, a kiválasztott évad, a rendezés és a téma eszközönként külön él. Az NMJ-be a Filmora nem ír megtekintéseket.

A félbehagyott filmek és a megkezdett sorozatok a kezdőlap tetején, a **Folytatás** sorban várnak. Egy rész végén tíz másodperc múlva indul a következő, a **Mégsem** leállítja. A beépített lejátszók körülbelül öt másodperc után tárolnak használható pozíciót. A videó utolsó három másodpercében már nem érdemes folytatást várni. Az automatikus ugrás feltétele, hogy a lejátszó ismerje az időtartamot és tudjon tekerni. A kézi jelölés és a végigjátszás törli a mentett pozíciót. A megszakadt kapcsolat nem számít végigjátszásnak. Ha egy sorozat utolsó részét megnézted, de korábban kihagytál egyet, a sor a kihagyott részt ajánlja.

A böngésző a protokoll, gépnév és port együttese alapján tárolja az adatokat. Maradj ugyanannál a könyvjelzőnél. Közös állapot nélkül a 80-as és a 8095-ös porton megnyitott oldal külön előzményeket láthat. Az alkalmazás adatainak vagy a böngésző helyi tárának törlése elveszítheti a jelöléseket. Közös állapotnál ezek a következő megnyitáskor visszatérnek.

A hangoskönyvek a fejezetet és a másodpercet jegyzik meg. A megkezdettek a lista elejére kerülnek, a **Folytatás** onnan indul, ahol abbahagytad. A lejátszósávban a sebesség 0,75 és 2 között váltható. Az elalváskapcsoló 15, 30, 45 vagy 60 perc múlva, hangoskönyvnél a fejezet végén is megállítja a lejátszást. A fejezet végi megállás után a lejátszás gomb a következő fejezetet indítja.

## Plex mint második forrás

A Filmora a Popcorn mellett egy otthoni Plex Media Server filmjeit és sorozatait is megmutatja és lejátssza. A 0.16.1-es kiadásban ez még nincs benne, addig [a forrásból fordítsd le](../README.hu.md#build).

### Mi kell hozzá?

- Működő Plex Media Server és a hozzá tartozó Plex-fiók. A kiszolgálót futtató gép legyen bekapcsolva, a filmeket tartalmazó meghajtó pedig csatlakoztatva.
- A Filmorát futtató eszköz legyen ugyanazon az otthoni hálózaton. A csatlakoztatáshoz internet is kell.
- A webes klienshez a Popcorn kiszolgálóját és weboldalát együtt frissítsd.

### Csatlakoztatás

1. Nyisd meg a beállításokat: weben a **Beállítások** gombbal, Windowson a jobb felső, tévén a felső menü fogaskerekével.
2. Válaszd a **Plex csatlakoztatása** gombot. Megjelenik egy kód, amely körülbelül 15 percig érvényes.
3. Telefonon vagy számítógépen nyisd meg a [plex.tv/link](https://plex.tv/link) oldalt, lépj be a Plex-fiókodba, és írd be a kódot. A jelszavadat a Filmora nem kéri és nem látja.
4. Várd meg, amíg a Filmora kiírja az elérhető címek számát, majd zárd be az ablakot.

Ezt minden tévén, böngészőben és Windows-gépen egyszer végezd el.

### Használat

- **Forrás választása:** weben és Windowson a lista fölötti menüben válaszd a *Minden forrás*, a *Popcorn* vagy a *Plex* lehetőséget. Tévén a felső menü **Forrás** gombján az OK vált közöttük. A Plexes borítók alatt a *Plex* felirat áll.
- **Lejátszás:** nyisd meg a cím adatlapját, és indítsd el, ahogy a Popcorn filmjeit. A Filmora az eredeti fájlt játssza le átkódolás nélkül, ezért az eszköznek támogatnia kell a formátumát.
- **Közös címek:** ami mindkét helyen megvan, egyszer szerepel a listában, és alapesetben a Popcornról indul. Az adatlapján a **Popcorn** és a **Plex** gomb közül választhatsz, sorozatnál a részek számát is látod. Tévén az adatlap felső **Forrás** gombja vált. A kedvenc, a megnézettség és a folytatási pont közös.
- **Frissítés:** a Plexben törölt, új vagy módosított címeket a Filmora magától átveszi: amikor visszatérsz az alkalmazáshoz vagy a listához, és nyitott lista mellett ötpercenként. Azonnali frissítéshez a beállításokban válaszd a **Lista frissítése** gombot, Windowson nyomd meg az F5 billentyűt.
- **Megnézettség:** az adatlap megnyitásakor a Filmora átveszi a Plexben tárolt megnézettséget és folytatási pontot. A Plexbe nem ír vissza.
- **Korlátok:** a Plexes címek nem törölhetők a Filmorából, és a Popcorn HDMI, a külső VLC és a tévére küldés sem választható hozzájuk. A Plex zenéi nem jelennek meg.

### Leválasztás

A beállításokban válaszd a **Plex leválasztása** gombot. Ez csak az adott eszközt érinti, a Plex filmjeit és a Popcorn listáját nem. Ha az eszköz már nincs nálad, a Plex-fiókod engedélyezett eszközei között távolítsd el a *Filmora* bejegyzést. A hozzáférési kulcsot minden eszköz helyben tárolja, ezért közös gépen ne csatlakoztasd a Plexet.

### Ha nem működik

| Jelenség | Teendő |
| --- | --- |
| Lejárt a kód | Nyisd meg újra a **Plex csatlakoztatása** ablakot, és írd be az új kódot. |
| A Plex most nem érhető el | Kapcsold be a Plexet futtató gépet, és ellenőrizd, hogy azonos hálózaton van-e. Ezután frissítsd a listát. |
| A Plex nem éri el a cím fájljait | Csatlakoztasd a filmeket tartalmazó meghajtót, majd nyisd meg újra az adatlapot. |
| A fiókhoz nem tartozik kiszolgáló | Azzal a Plex-fiókkal lépj be, amelyikhez a kiszolgálót hozzárendelted. |
| A lista megjelenik, de a film nem indul | Próbáld ki a címet másik eszközön vagy a Windows-kliensben. Az eszköz valószínűleg nem támogatja a fájl formátumát. |

## Új videók keresése

A beállításokban az **Új videók keresése** gomb a törléshez is jogosult eszközökön látszik. Először csak listáz, és a **Felvétel** gombra írja be a videókat. A munkát egy számítógép végzi, amelyen [fut a figyelő](../CONTRIBUTING.md#keresés-az-alkalmazásokból). Ha a számítógép ki van kapcsolva, a Filmora ezt jelzi. Felvétel közben az ablak bezárható, a számítógép befejezi a munkát. Az új címek ilyenkor a katalógus következő betöltésekor jelennek meg.

## Hibaelhárítás

| Jelenség | Első ellenőrzés |
| --- | --- |
| A szerver nem érhető el | Nyisd meg az adott Popcorn `http://<IP>:8095/health` címét a helyi hálózatról. Ha nincs válasz, ellenőrizd a címet, a szolgáltatást és az alhálózatot. |
| A szerver válaszol, mégis üres a lista | Ellenőrizd az `/api/catalog` választ. Ha vannak címek, töröld a keresést, válaszd a Minden műfaj és a Minden nézetet. Kiszolgálóhiba esetén ellenőrizd az NMJ-t és a videómappát. |
| Hiányzik egy film | Ellenőrizd a fájl tényleges helyét és NMJ-bejegyzését. A Filmora elrejti az elérhető videó nélküli címeket. |
| Van adatlap, de a böngésző nem játssza le a fájlt | Próbáld meg ugyanazt a címet a Windows-kliensben vagy mobilon VLC-vel. A kiszolgáló nem kódolja át a fájlt. |
| Eltűntek az előzmények | Ellenőrizd a böngészőprofilt, a címet, a portot és a gyűjtemény azonosítóját. Új telepítésnél a `filmora.conf` negyedik sora azonosítja a gyűjteményt. |

## Zenék és hangoskönyvek

A **Zenék** gombot mindhárom alkalmazásban a **Kedvencek** után találod. A tévén a borítófal első sorából a felfelé nyíllal éred el a menüt. Az OK megnyitja a kiválasztott albumot. A tévén a nyilakkal 12 borítós és 8 számos oldalakon lépkedhetsz. A Vissza gomb visszavisz a kijelölt albumhoz. A Vissza gombbal visszatérhetsz a borítókhoz, miközben szól a zene. A filmtárba való visszalépés leállítja a zenét.

- Az **Albumok** és a **Hangoskönyvek** külön böngészhetők. A kereső az adott gyűjteményben előadóra, albumra, számcímre, műfajra és évre is keres, ékezet nélkül is.
- A hangoskönyveknél a **Minden kategória** gomb szűr. A kategória a könyv első fejezetének első műfaja, a vesszővel utána írt második műfaj egy gyűjtemény azon belül, például `Nyelvtanulás, Oxford Bookworms 1`. Az `Audiobook` nem számít kategóriának.
- Az album adatlapján a számok és időtartamuk mellett a rendelkezésre álló címkék és az első szám hangformátuma is látható. Indíthatod a teljes albumot, választhatsz kezdőszámot vagy kérhetsz véletlen sorrendet. A lejátszósávon szüneteltethetsz, számot válthatsz és beletekerhetsz a felvételbe.
- A **＋** gomb egy számot, a **Listához** gomb egy egész albumot ad a saját listádhoz. A **Listáim** nézetben új listát hozhatsz létre, átnevezheted, a nyilakkal átrendezheted, a mínusz gombbal pedig kivehetsz belőle számokat. A lista törlése érintetlenül hagyja a hangfájlokat.
- A listákat minden készülék helyben tárolja. Böngészőben ugyanazt a címet és portot használd. A webhely adatainak törlése a helyi listákat is eltávolítja. A fájlok áthelyezése vagy átnevezése után újra add hozzá őket a listákhoz.

A zenetárhoz külön beállított ReadyMedia 1.3.3 szükséges, amely az NMJ-köteten található `Music` könyvtárat indexeli. A `Music/Audiobooks/` alatti fájlok és az `Audiobook` műfajú számok hangoskönyvként jelennek meg. A szerver először a külön mentett nagy felbontású képet keresi, majd az NMJ albumborítóját, a mappa képét és a ReadyMedia borítóját. Hiányzó képnél hangjegyet látsz. Új fájlok indexelése után nyisd meg újra a Zenék nézetet. MP3, FLAC, M4A, Ogg és WAV fájlokat kínál a szerver. A lejátszhatóság a böngésző, a tévé vagy a Windows alatti VLC képességeitől függ.
