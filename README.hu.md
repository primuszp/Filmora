<img src="assets/icon.png" width="72" alt="Filmora">

# Filmora

[English](README.md) · **Magyar**

**Alkalmazások** · [Tizen](apps/tizen/README.hu.md) · [WPF](apps/wpf/README.hu.md) · [Web](apps/web/README.hu.md) · [Dokumentáció](docs/README.md)

**Otthoni film- és zenetár a Popcorn Hour A-210-hez.** A Filmora a lejátszó meglévő Networked Media Jukebox (NMJ) adatbázisából épít borítófalat böngészőben, Samsung tévén és Windowson. Az adatlapról kiválaszthatsz egy évadot, elindíthatsz egy epizódot, majd ugyanazon az eszközön később folytathatod. A felület magyarul és angolul használható. Ha van otthon Plex Media Servered, [második forrásként azt is csatlakoztathatod](#plex).

**Nyelvváltás** a weben és Windowson a Beállítások → Felület nyelve menüben, Samsung tévén a felső menü fogaskerekével. A választás eszközönként megmarad. A hangsáv és a filmfelirat beállításait külön kezeli az alkalmazás. [Új nyelv hozzáadása](docs/Localization.md).

Az A-210 szolgálja ki a katalógust és továbbítja az eredeti videófájlt a telefonnak, tévének vagy számítógépnek. A **Popcorn HDMI** módban maga az A-210 dekódolja a videót a hozzá csatlakoztatott tévé számára. A fejlesztői számítógépet mindkét esetben kikapcsolhatod.

## Képernyőképek

| Samsung TV | Windows |
| --- | --- |
| [![Samsung TV](docs/images/hu/tv.jpg)](docs/images/hu/tv.jpg) | [![Windows](docs/images/hu/windows.jpg)](docs/images/hu/windows.jpg) |
| **Böngésző** | **Zene** |
| [![Böngésző](docs/images/hu/web.jpg)](docs/images/hu/web.jpg) | [![Zene](docs/images/hu/music.jpg)](docs/images/hu/music.jpg) |
| **Sorozat a tévén** | **Telefon** |
| [![Sorozat a tévén](docs/images/hu/tv-series.jpg)](docs/images/hu/tv-series.jpg) | <img src="docs/images/hu/phone.jpg" width="48%" alt="Filmtár telefonon"> <img src="docs/images/hu/phone-series.jpg" width="48%" alt="Epizódok telefonon"> |

*A címek és a képek kitaláltak, csak a bemutatóhoz készültek.*

[Első lépések](#start) · [Telepítés](#install) · [Használat](#play) · [Plex](#plex) · [Architektúra](#architecture) · [HTTP API](#api) · [Fordítás és tesztelés](#build) · [Nyilvános kiadás](#public) · [Hibaelhárítás](#help)

<a id="start"></a>
## Melyik csomagra van szükségem?

| Kiindulási helyzet | Teendő |
| --- | --- |
| A Filmora már fut a Popcornon | Nyisd meg az azonos hálózaton lévő böngészőben a `http://192.168.1.40:8095/` címet. A példákban szereplő IP-címet mindenhol cseréld a saját lejátszód címére. |
| Van egy A-210-em működő NMJ-adatbázissal | A `Filmora-A210.zip` tartalmazza a kiszolgálót, a weboldalt, a beállítóprogramot és az aláíratlan tévés sablont. Kövesd a [telepítési útmutatót](#install). |
| Samsung tévén szeretném használni | A beállítás után létrejövő `Filmora/tizen` projektet helyben írd alá a saját tévédhez. |
| Windows x64 gépen néznék filmet | Csomagold ki a teljes `Filmora-Desktop-win-x64.zip` fájlt, majd indítsd el a `Filmora.exe` programot. Az előfeltételeket a [használat](#play) ismerteti. |
| A Git-tárolót vagy a forráscsomagot töltöttem le | Kezdd a [fordítással](#build). A forrásból hiányzik a kész MIPS-program és az aláírt tévés alkalmazás. |

> **Csak megbízható otthoni hálózaton használd.** A kiszolgáló az azonos IPv4 /24 alhálózatból fogad HTTP-kéréseket, jelszó és TLS-titkosítás nélkül. Ebből a tartományból minden olyan eszköz lekérheti a médiát, amely eléri a kiszolgálót. A vendéghálózatot különítsd el, és ne továbbítsd a portokat az internet felé.

<a id="install"></a>
## A kiszolgáló telepítése az A-210-re

### 1. A filmtár előkészítése

A telepítéshez a gyári Linux-környezettel kompatibilis A-210, meglévő `nmj_database/media.db` és ugyanazon a meghajtón tárolt videók szükségesek. A Filmora az NMJ katalógusát olvassa. Az új filmeket először az NMJ-ben indexeld. Várd meg a frissítés végét, az aktív adatbázis-naplókat hagyd érintetlenül. Érdemes állandó helyi IP-címet fenntartani a Popcornnak, mert a tévés projekt egy adott kiszolgáló elérését engedélyezi.

A beállítást végző számítógépen legalább Python 3.10 szükséges. A megosztás ellenőrzéséhez elég az SMB-hozzáférés. A kiszolgáló telepítéséhez a saját lejátszódon rendszergazdai parancssorra is szükséged lesz.

### 2. A helyi beállítás létrehozása

Csomagold ki a teljes A-210 ZIP-et. A kicsomagolt mappában futtasd PowerShellből az alábbi parancsot.

```powershell
python -X utf8 setup.py --share "\\192.168.1.40\share"
```

A segédprogram a megosztás címéből kiolvassa az IP-címet, ellenőrzi az adatbázis szerkezetét és a relatív útvonalakat, például a `Video/Filmek/Pelda.mkv` bejegyzést. Több felső szintű mappa esetén a `--video "Video"` kapcsolóval válassz egyet. Egy kiszolgálópéldány egy videómappát és annak almappáit kezeli. A beállítás helyben új `Filmora` könyvtárat készít. A megosztás tartalma változatlan marad.

SMB nélkül futtasd a `python -X utf8 setup.py` parancsot, és add meg az IP-címet. Az alapértelmezett mappa a `Video`. Ilyenkor az adatbázist a lejátszó ellenőrzi. Az automatikus felismeréshez pontosan egy megfelelő meghajtó kell. Több találat esetén a tényleges csatolási pont megadásával külön beállítást készíthetsz.

```powershell
python -X utf8 setup.py --host 192.168.1.40 --root /opt/sybhttpd/localhost.drives/SATA_DISK --video Video --output Filmora2
```

A `server/filmora.conf` négy, LF sorvéggel lezárt sora rendre az IP-címet, a meghajtó gyökerét vagy az `auto` értéket, a videómappa nevét és a gyűjtemény azonosítóját tárolja. Ugyanazon filmtár frissítésekor őrizd meg a negyedik sort. Új gyűjteményhez használj új azonosítót, hogy az előzmények elkülönüljenek.

### 3. A szolgáltatás indítása

Első telepítéskor a `Filmora/server` összes fájlját bináris módban másold át a lejátszón létrehozott, üres, rendszergazdai tulajdonú `/persistfs/pch-jukebox` könyvtárba. Őrizd meg az LF sorvégeket. Frissítés előtt állítsd le a régi szolgáltatást, és mentsd el a könyvtárat a konfigurációval együtt. Futó programot ne írj felül.

A következő parancsokat **az A-210 parancssorában** futtasd. Az engedélyezés előtt ellenőrizd, hogy a verzió lekérdezése sikerült-e.

```sh
cd /persistfs/pch-jukebox || exit 1
chmod 755 . pch-jukebox start.sh
chmod 644 index.html avi-0822-*
chmod 600 filmora.conf
./pch-jukebox --version
touch enabled
./start.sh start
```

A `STARTED` üzenet után keresd meg a `server.log` fájlban a `READY` bejegyzést, majd végezd el az [API ellenőrzését](#api). Az elsődleges port a 8095, a 80-as opcionális. A leállításhoz ugyanebben a könyvtárban futtasd a `./start.sh stop` parancsot. A csomag nem állít be automatikus rendszerindítást. Ha nincs külön indítószkripted, újraindítás után indítsd el ismét a szolgáltatást.

<a id="play"></a>
## Böngészés és lejátszás

**Mindhárom kliensben** a Minden, Filmek, Sorozatok és Kedvencek nézetet műfajjal és ékezetfüggetlen kereséssel kombinálhatod. A kereső címre, műfajra és évre keres. Rendezhetsz cím szerint ábécérendben, hozzáadás, év vagy értékelés szerint csökkenő sorrendben. A szív a teljes címet jelöli kedvencnek. Sorozatnál válassz évadot, majd részt. A megnézettség az adott videóra vonatkozik. A végigjátszott részt az alkalmazás megnézettnek jelöli. Korábbi kilépéskor elmenti a folytatási pontot, ha már elég messze jársz a videó elejétől és végétől.

### A lejátszó vezérlése

A folytatás automatikus. Az **Elölről** a lejátszást szünetből is a videó elejéről indítja, és csak ennek a videónak a korábbi folytatási pontját törli. Weben és Windowson a középső gombbal vagy a szóközzel szüneteltethetsz. A videón állva a Home az elejére ugrik. Az ugrógombok tíz másodpercet lépnek. Az idősávon közvetlenül kiválaszthatod a kívánt pontot.

- **Weben és Windowson** a választható sebesség a lejátszó támogatásától függően 0,75×, 1×, 1,25×, 1,5×, 1,75× vagy 2×. Az új videók 1× sebességgel indulnak.
- **Samsung tévén** induláskor a szünetgomb van kijelölve. Innen a Balra → Balra → OK elölről indít. A Jobbra → Jobbra → OK a sebességet váltja 1× → 2× → 4× → 1× sorrendben. A szomszédos gombok 30 másodpercet ugranak. Az AVPlay HTTP-n ismételt ugrásokkal gyorsít, ezért ilyenkor kimaradhat a hang. Ugráskor és újrakezdéskor visszaáll az 1× sebesség. Ha eltűnt a vezérlősáv, előbb nyomj OK-t.
- **A külső VLC és az iOS rendszerlejátszója** saját vezérlőket használ. A Filmora kezelősávját a beépített webes lejátszóban találod. Ha az iOS böngészője nem jelez AVI- vagy MKV-támogatást, a Filmora azonnal felkínálja a VLC-t. A böngészős próba ilyenkor is választható. A kompatibilis MP4 közvetlenül indul.

### Böngésző és iPhone

Mentsd könyvjelzőként a kiszolgáló címét. A **Böngésző** gomb a böngészőben indítja el az eredeti HTTP-adatfolyamot. A **Beállítások** alatt választhatsz elsődleges hangot és feliratot. A Filmora a magyar hangot és a kényszerített magyar feliratot részesíti előnyben, ha a sávok azonosíthatók és kiválaszthatók. Lejátszás közben sávot válthatsz vagy kikapcsolhatod a feliratot. Az elérhető lehetőségek a böngészőtől, a fájlformátumtól és a kodekektől függnek.

iPhone-on és iPaden a **VLC** ugyanazt a hálózati címet adja át a telepített VLC alkalmazásnak. Nem támogatott formátumnál vagy ha 12 másodperc után sincs lejátszható képkocka, a Filmora felajánlja a VLC-t. A külső lejátszó saját vezérlőket használ, és nem küldi vissza a pozíciót vagy a lejátszás végét. Visszatéréskor kézzel jelöld megnézettnek az epizódot.

### MKV-lejátszás a weboldalon

Az A-210-en a weboldalt és a kiszolgálót együtt frissítsd legalább a 0.8.0 verzióra. Nyisd meg az oldalt a helyi hálózaton. iPhone-on a film vagy epizód melletti **Böngésző** gombot válaszd. Ha a Safari engedélyt vár a hangos lejátszáshoz, érintsd meg a ▶ gombot. A fejlesztői gép kikapcsolva maradhat. HDMI-kábelre és internetre sincs szükség.

A böngésző az MKV szükséges részeit olvassa a Popcornról. Az eredeti fájl érintetlen marad. A lejátszóban választhatsz az elérhető hangsávok és feliratok közül. Az alapbeállítás a magyar hang és az azonosítható kényszerített magyar felirat. A folytatási pont ebben a böngészőben marad.

A csomag helyben tartalmazza a [Shaka Player](https://github.com/shaka-project/shaka-player) 5.4.0 kísérleti MKV-modulját és az Apache 2.0 licencet. iPhone-on legalább Safari 17.1 és Managed Media Source szükséges. A fájlhoz keresési index, a hanghoz és képhez megfelelő böngészőtámogatás kell. A telefonos MKV-módban az AirPlay korlátozott lehet. Ha nincs kép vagy hang, nyisd meg a filmet a külön **VLC** gombbal.

### AVI és DTS-hang a weben

A **Böngésző** gombbal régi XviD-, DivX 3- és DivX 5-videókat is megnyithatsz. A 0.9.0-s verziótól a weboldal a Popcornról tölti be a [libav-wasm](https://github.com/banou26/libav-wasm) 0.8.22 modulját, amikor szükség van rá. Ez első indításkor néhány másodpercet igényelhet. A böngésző a videóhoz tartozó indexet és csak a szükséges fájlrészleteket kéri. A lemezre nem készül új film.

A régi AVI-k képét a telefon vagy a számítógép szoftveresen dekódolja, ami jobban terhelheti az akkumulátort. A hang AAC formátumban kerül a böngésző lejátszójába. Ha az MKV lejátszásakor a Shaka egyetlen használható hangsávot sem talál, a Filmora megpróbálja így megszólaltatni például a DTS-hangot is. A kép ilyenkor az eredeti kódolásban marad. A nagy felbontású HEVC lejátszása továbbra is eszközfüggő.

A Filmora saját teljes képernyős nézetét használd. Az AVI képe külön rajzfelületen jelenik meg, így a rendszer videólejátszója és az AirPlay nem kapja meg. Ha a böngésző túl lassú vagy hiányzik a Media Source, a WebAssembly vagy a Worker támogatása, iPhone-on választhatod a VLC-t.

A nyilvános GitHub-csomag alapból offline települ. Régi AVI-videókhoz és DTS-hanghoz a beállításkor használd a `--with-decoder` kapcsolót. A számítógép egyszer letölti az npm-ről a libav-wasm 0.8.22 csomagot, és ellenőrzi a csomagot és a négy futtatófájlt. Másold át az elkészült szervermappa teljes tartalmát. A lejátszás offline működik. A helyben épített teljes ZIP már tartalmazza a dekódert.

### Küldés Samsung tévére a weboldalról

A film vagy epizód mellett válaszd a **Tévére** gombot, majd a kívánt készüléknél az **Indítás** lehetőséget. Lejátszás közben a felső sáv tévéikonja is megnyitja a listát. A lista megnyitása önmagában nem kapcsolja át a tévét. Az első indításkor a Samsung engedélyt kérhet.

A tévé az elejétől, közvetlenül a Popcornról olvassa az eredeti videót DLNA-n. A telefon és a PC nem továbbítja a filmet. Az ablak bezárásával a tévén folytatódik a lejátszás. Ugyanannál a résznél újra megnyitva elérhető a **Szünet**, a **Folytatás** és a **Leállítás**. Másik aktív hálózati videót a Filmora nem cserél le. Más tévéforrás képe indításkor átválthat.

A tévé saját kodekjei, hangsávjai és feliratai használhatók. A böngésző időpontja és sávválasztása nem kerül át. Ha a fájl csak a böngészőben működik, iPhone-on próbáld a **Böngésző** gombot és a **Vezérlőközpont → Képernyőtükrözés** lehetőséget egy AirPlay-képes tévével. A tükrözéshez a telefonon futnia kell a lejátszásnak.

A 0.10.0-s vagy újabb szerver és weboldal mellé a Popcornon, a `pch-jukebox` program könyvtárába tehetsz egy opcionális `samsung.conf` fájlt. Egy sor egy készülék, például `192.168.1.50 Nappali`. Az IP-cím helyett a készülék MAC-címét is megadhatod, például `AA:BB:CC:12:34:56 Nappali`. Így a Filmora új IP-cím után is megtalálja. A MAC-cím a tévé hálózati állapotlapján olvasható. Kábelről Wi-Fire váltáskor más lehet. Legfeljebb négy, a lejátszóval azonos /24 hálózaton lévő készüléket adj meg. A fájl UTF-8 kódolású legyen BOM nélkül, az olvasását engedélyezd a kiszolgálónak, írását csak a rendszergazdának. A változás a lista következő megnyitásakor érvényes. A fájlt hagyd ki a forráscsomagból.

A Samsung hálózati médialejátszójának válaszolnia kell a 9197-es TCP-porton. A tévének el kell érnie a Popcorn 8095-ös portját. Csak megbízható otthoni hálózaton használd. A vezérléshez nincs felhasználói azonosítás.

### Film végleges törlése

A weben, a Samsung tévén és Windowson nyisd meg a film adatlapját, és válaszd a **Törlés** gombot. A tévén a lejátszás sorából a fel nyíllal lépj a kedvencekhez, majd a bal nyíllal a törléshez. A fel és le nyíl görgeti a fájllistát. Alapból a **Mégsem** van kijelölve. A jobb nyíl után az **OK** végleg törli a felsorolt elemeket a Popcorn merevlemezéről és a filmhez tartozó bejegyzéseket az NMJ-ből. A többi eszközön frissítsd a katalógust.

A művelet kizárólag filmhez érhető el. Ellenőrizd a felsorolt útvonalakat, köztük a feliratokat, képeket és almappákat. A megosztott könyvtár, másik film, más rekord által használt kép és az ismeretlen fájltípus megmarad. Egy gyűjteményben egy címhez több videó is tartozhat. A megerősítés két percig érvényes. Megváltozott lista esetén kérj új előnézetet. Nincs lomtár.

A törlés alapból ki van kapcsolva. A 0.11.0-s kiszolgáló mellett a `delete.allow` fájlban soronként egy megbízható eszköz helyi IPv4-címét adhatod meg, legfeljebb tizenkettőt azonos /24 hálózatról. MAC-cím is megadható, ekkor az engedély a készülékkel marad, ha a router új IP-címet ad neki. Tulajdonosa root legyen, jogosultsága 600. A beállítás a Filmora szolgáltatás indításakor lép életbe. Az NMJ 2.0.0-s adatbázishoz és a médiához az 1001-es azonosítójú nmt felhasználónak írási jog kell. A beállítást tartsd a repón kívül.

A szolgáltatás helyi HTTP-t használ. Az IP-cím az eszközt korlátozza, a felhasználó személyét nem ellenőrzi. Az engedélyezett készülék bármely használója törölhet. Csak megbízható hálózaton engedélyezd, MAC-címmel vagy lefoglalt IP-címmel. Mindkettő hamisítható a helyi hálózaton. Ne tedd ki az internetre. A törlés előtt állítsd le az adott film lejátszását és várd meg az NMJ vizsgálatának végét.

### Böngésző párosítása

1. A saját telefonodon nyisd meg a Filmorát normál böngészőlapon. Válaszd a **Beállítások → Törlési és leállítási jogosultság → Párosítás kérése** lehetőséget. Ugyanez a panel nyílik meg, amikor először választod a **Törlés** gombot egy film adatlapján.
2. A kezelőgépen nyisd meg a webes Filmora **Beállítások → Törlési és leállítási jogosultság** menüjét. Ha már nyitva van, frissítsd a listát. Egyeztesd a nyolcjegyű számot a telefonon láthatóval, majd válaszd az **Engedélyezés** gombot. A kérelem öt perc után lejár.
3. A telefon néhány másodpercen belül átveszi a jóváhagyást. A párosítás önmagában semmit sem töröl. Törléshez mindig ellenőrizd az előnézetet és válaszd az **OK** gombot.

A párosítás a böngésző adott profiljához és a Popcorn címéhez kötődik. A telefon IP-címe megváltozhat. A kezelőgép ezután kikapcsolható. Az engedély az adott böngészőben vagy a kezelőgépen visszavonható. A süti legfeljebb egy évre szól. Ha törlöd a webhely adatait, másik böngészőt használsz vagy a süti lejár, párosíts újra, majd a kezelőgépen vond vissza a régi bejegyzést.

A 0.12.0-s verziótól a böngészőpárosítás külön bekapcsolható. A `delete.allow` első érvényes sora a kezelőgép címe. Ezt a gépet MAC-címmel add meg, vagy foglalj le neki állandó IP-címet. A szerverprogram mellé hozz létre egy üres `paired` könyvtárat az 1001-es nmt felhasználó tulajdonában, 700-as jogosultsággal, majd indítsd újra a Filmora szolgáltatást. A `paired/devices` privát adatokat tartalmaz. A mappát hagyd ki a forrásból és a megosztásokból. A párosított böngésző nem hagyhat jóvá új kérelmet. A helyi HTTP-forgalom nincs titkosítva, ezért csak saját, megbízható hálózaton használd.

### Popcorn újraindítása és kikapcsolása

A **Beállítások** menüben válaszd a **Popcorn újraindítása** vagy a **Popcorn kikapcsolása** gombot, majd erősítsd meg. A tévén a menü a fogaskerék ikonról nyílik. Minden eszközön leáll a lejátszás. A kikapcsolt Popcorn a Filmorából nem kapcsolható be újra.

<a id="plex"></a>
### Plex mint második forrás

A Filmora a Popcorn mellett egy otthoni Plex Media Server filmjeit és sorozatait is megmutatja és lejátssza. A 0.16.1-es kiadásban ez még nincs benne, addig [a forrásból fordítsd le](#build).

#### Mi kell hozzá?

- Működő Plex Media Server és a hozzá tartozó Plex-fiók. A kiszolgálót futtató gép legyen bekapcsolva, a filmeket tartalmazó meghajtó pedig csatlakoztatva.
- A Filmorát futtató eszköz legyen ugyanazon az otthoni hálózaton. A csatlakoztatáshoz internet is kell.
- A webes klienshez a Popcorn kiszolgálóját és weboldalát együtt frissítsd.

#### Csatlakoztatás

1. Nyisd meg a beállításokat: weben a **Beállítások** gombbal, Windowson a jobb felső, tévén a felső menü fogaskerekével.
2. Válaszd a **Plex csatlakoztatása** gombot. Megjelenik egy kód, amely körülbelül 15 percig érvényes.
3. Telefonon vagy számítógépen nyisd meg a [plex.tv/link](https://plex.tv/link) oldalt, lépj be a Plex-fiókodba, és írd be a kódot. A jelszavadat a Filmora nem kéri és nem látja.
4. Várd meg, amíg a Filmora kiírja az elérhető címek számát, majd zárd be az ablakot.

Ezt minden tévén, böngészőben és Windows-gépen egyszer végezd el.

#### Használat

- **Forrás választása:** weben és Windowson a lista fölötti menüben válaszd a *Minden forrás*, a *Popcorn* vagy a *Plex* lehetőséget. Tévén a felső menü **Forrás** gombján az OK vált közöttük. A Plexes borítók alatt a *Plex* felirat áll.
- **Lejátszás:** nyisd meg a cím adatlapját, és indítsd el, ahogy a Popcorn filmjeit. A Filmora az eredeti fájlt játssza le átkódolás nélkül, ezért az eszköznek támogatnia kell a formátumát.
- **Közös címek:** ami mindkét helyen megvan, egyszer szerepel a listában, és alapesetben a Popcornról indul. Az adatlapján a **Popcorn** és a **Plex** gomb közül választhatsz, sorozatnál a részek számát is látod. Tévén az adatlap felső **Forrás** gombja vált. A kedvenc, a megnézettség és a folytatási pont közös.
- **Frissítés:** a Plexben törölt, új vagy módosított címeket a Filmora magától átveszi: amikor visszatérsz az alkalmazáshoz vagy a listához, és nyitott lista mellett ötpercenként. Azonnali frissítéshez a beállításokban válaszd a **Lista frissítése** gombot, Windowson nyomd meg az F5 billentyűt.
- **Megnézettség:** az adatlap megnyitásakor a Filmora átveszi a Plexben tárolt megnézettséget és folytatási pontot. A Plexbe nem ír vissza.
- **Korlátok:** a Plexes címek nem törölhetők a Filmorából, és a Popcorn HDMI, a külső VLC és a tévére küldés sem választható hozzájuk. A Plex zenéi nem jelennek meg.

#### Leválasztás

A beállításokban válaszd a **Plex leválasztása** gombot. Ez csak az adott eszközt érinti, a Plex filmjeit és a Popcorn listáját nem. Ha az eszköz már nincs nálad, a Plex-fiókod engedélyezett eszközei között távolítsd el a *Filmora* bejegyzést. A hozzáférési kulcsot minden eszköz helyben tárolja, ezért közös gépen ne csatlakoztasd a Plexet.

#### Ha nem működik

| Jelenség | Teendő |
| --- | --- |
| Lejárt a kód | Nyisd meg újra a **Plex csatlakoztatása** ablakot, és írd be az új kódot. |
| A Plex most nem érhető el | Kapcsold be a Plexet futtató gépet, és ellenőrizd, hogy azonos hálózaton van-e. Ezután frissítsd a listát. |
| A Plex nem éri el a cím fájljait | Csatlakoztasd a filmeket tartalmazó meghajtót, majd nyisd meg újra az adatlapot. |
| A fiókhoz nem tartozik kiszolgáló | Azzal a Plex-fiókkal lépj be, amelyikhez a kiszolgálót hozzárendelted. |
| A lista megjelenik, de a film nem indul | Próbáld ki a címet másik eszközön vagy a Windows-kliensben. Az eszköz valószínűleg nem támogatja a fájl formátumát. |

### Téma és a Popcorn állapota

A **Beállítások** menüben *Sötétkék*, *Fekete* és *Világos* téma közül választhatsz. A váltás azonnal érvényes, és azon az eszközön marad meg. Ugyanitt látod a szabad helyet és a bekapcsolás óta eltelt időt. A lemez állapota és hőmérséklete akkor jelenik meg, ha a Popcornon van [friss lemezjelentés](docs/A210.md#a-popcorn-állapota).

A gombok a törléssel azonos jogosultsághoz kötöttek: a `delete.allow` címein és a párosított böngészőkben működnek. Párosítatlan böngészőben a gomb a párosítást nyitja meg.

### ReadyMedia frissítése törlés után

A webes, a Tizen- és a Windows-kliens ugyanazt a törlési folyamatot használja. Az NMJ módosításának véglegesítése után a Filmora jelzi a ReadyMediának, hogy a DLNA-lista frissítésre vár. A percenkénti ellenőrzés összevonja a gyors egymásutánban érkező kéréseket. A frissítés röviden újraindítja a ReadyMediát, ezért aktív kapcsolatra vagy beolvasásra várva késhet. A kliens gyorsítótára miatt néha újra meg kell nyitni a mappát.

A külön telepíthető összekötő beállításait az [A-210 útmutatója](docs/A210.md) ismerteti. A törlés és a frissítés külön engedélyezhető.

### Popcorn HDMI

Csatlakoztasd az A-210-et HDMI-kábellel a tévéhez, és válaszd ki a megfelelő bemenetet. Nyisd meg a Filmorát a telefon böngészőjében a Popcorn helyi IPv4-címén. A film vagy epizód mellett érintsd meg a **Popcorn HDMI** gombot. A gyári lejátszó közvetlenül a lemezről olvas. A telefon távirányítóként működik. Ezzel a móddal nem küldhetsz képet Wi-Fi-n másik tévére vagy a telefonra.

- A **Szünet**, **Folytatás**, **Elölről**, ±30 másodperc és a csúszka az A-210 lejátszását vezérli. A sebesség, a hangsáv és a felirat a készülék által jelzett lehetőségektől függ. A sávok számozása a gyári lejátszót követi.
- A bezárás után a film tovább fut. Ugyanannál a résznél a **Popcorn HDMI** újra megnyitja a távirányítót. A **Leállítás** befejezi a lejátszást. Ha másik tartalom fut, a Filmora nem szakítja meg. A megnézettséget kézzel jelöld.
- A módhoz a 0.7.0-s vagy újabb webes felület és kiszolgáló, valamint az A-210 gyári HTTP-vezérlése szükséges a 8008-as porton. Csak megbízható helyi hálózaton használd. A vezérlést ne tedd elérhetővé az internet felől.

### Samsung Tizen

A projekt Tizen 6.5-öt és Samsung AVPlay-t támogató tévére készült. Az Apps felületén kapcsold be a fejlesztői módot. A **Host PC IP** mezőbe a fejlesztői számítógép címét írd. Indítsd újra a tévét, majd csatlakozz hozzá a Tizen Studióban. A `Filmora/tizen` mappát tévés webprojektként importáld. A Samsung Certificate Extension segítségével készíts helyi szerzői tanúsítványt és a tévé DUID azonosítóját tartalmazó terjesztői tanúsítványt. Írd alá és telepítsd az alkalmazást a fejlesztőkörnyezetből. Második tévénél annak DUID-ját is vedd fel, és írd alá újra a csomagot. Frissítéskor őrizd meg a szerzői tanúsítványt és az alkalmazásazonosítót.

| Művelet | Távirányító |
| --- | --- |
| Keresés a Minden nézet első borítójáról | Fel → Balra → OK. Írd be a keresést, majd válaszd a Találatok gombot. |
| Műfaj kiválasztása ugyaninnen | Fel → Balra → Balra → OK. |
| Rendezés | A felső menüben a Cím A–Z gombon az OK a legutóbb hozzáadott, az év, az értékelés, majd ismét a cím szerinti sorrendre vált. A Le nyíllal térhetsz vissza a borítókhoz. |
| Évad kiválasztása | Az évadfüleken Balra vagy Jobbra, majd OK vagy Le az epizódokhoz. |
| Kedvencek és megnézettség | Az első lejátszógombról felfelé, szükség esetén az évadfülön át jutsz a szívhez. A részen a Jobbra → OK váltja a megnézettséget. |
| Lejátszás | A Fel a hangsávokat, a Le a feliratokat nyitja. A nyilakkal és az OK-val válassz. A Vissza bezárja a választót vagy kilép a lejátszásból. |

### Windows asztali alkalmazás

Telepítsd a **.NET 10 Desktop Runtime x64** és a **VLC 3 x64** programot az alapértelmezett helyre. A kicsomagolt fájlokat tartsd együtt. Első indításkor add meg a kiszolgáló címét, például `192.168.1.40:8095`. Az alapértelmezett port 8095. A WPF-alkalmazás a LibVLCSharp könyvtárral saját ablakában játszik le. A Ctrl+F a keresőre ugrik, az F5 frissít, a szóköz szüneteltet, az F vagy F11 teljes képernyőre vált, a Balra és Jobbra tíz másodpercet ugrik, az Esc visszalép.

## Zenék és hangoskönyvek

A **Zenék** gombot mindhárom alkalmazásban a **Kedvencek** után találod. A tévén a borítófal első sorából a felfelé nyíllal éred el a menüt. Az OK megnyitja a kiválasztott albumot. A tévén a nyilakkal 12 borítós és 8 számos oldalakon lépkedhetsz. A Vissza gomb visszavisz a kijelölt albumhoz. A Vissza gombbal visszatérhetsz a borítókhoz, miközben szól a zene. A filmtárba való visszalépés leállítja a zenét.

- Az **Albumok** és a **Hangoskönyvek** külön böngészhetők. A kereső az adott gyűjteményben előadóra, albumra, számcímre, műfajra és évre is keres, ékezet nélkül is.
- A hangoskönyveknél a **Minden kategória** gomb szűr. A kategória a könyv első fejezetének első műfaja, a vesszővel utána írt második műfaj egy gyűjtemény azon belül, például `Nyelvtanulás, Oxford Bookworms 1`. Az `Audiobook` nem számít kategóriának.
- Az album adatlapján a számok és időtartamuk mellett a rendelkezésre álló címkék és az első szám hangformátuma is látható. Indíthatod a teljes albumot, választhatsz kezdőszámot vagy kérhetsz véletlen sorrendet. A lejátszósávon szüneteltethetsz, számot válthatsz és beletekerhetsz a felvételbe.
- A **＋** gomb egy számot, a **Listához** gomb egy egész albumot ad a saját listádhoz. A **Listáim** nézetben új listát hozhatsz létre, átnevezheted, a nyilakkal átrendezheted, a mínusz gombbal pedig kivehetsz belőle számokat. A lista törlése érintetlenül hagyja a hangfájlokat.
- A listákat minden készülék helyben tárolja. Böngészőben ugyanazt a címet és portot használd. A webhely adatainak törlése a helyi listákat is eltávolítja. A fájlok áthelyezése vagy átnevezése után újra add hozzá őket a listákhoz.

A zenetárhoz külön beállított ReadyMedia 1.3.3 szükséges, amely az NMJ-köteten található `Music` könyvtárat indexeli. A `Music/Audiobooks/` alatti fájlok és az `Audiobook` műfajú számok hangoskönyvként jelennek meg. A szerver először a külön mentett nagy felbontású képet keresi, majd az NMJ albumborítóját, a mappa képét és a ReadyMedia borítóját. Hiányzó képnél hangjegyet látsz. Új fájlok indexelése után nyisd meg újra a Zenék nézetet. MP3, FLAC, M4A, Ogg és WAV fájlokat kínál a szerver. A lejátszhatóság a böngésző, a tévé vagy a Windows alatti VLC képességeitől függ.

<a id="architecture"></a>
## Architektúra

```mermaid
flowchart TB
  B["Böngésző · HTML-videó / VLC"] -->|HTTP| S["A-210 · pch-jukebox"]
  B -->|HTTP 8008| P["A-210 gyári lejátszó · HDMI"]
  T["Samsung · AVPlay"] -->|HTTP| S
  W["Windows · WPF / LibVLC"] -->|HTTP| S
  S -->|SQLite| N["NMJ · media.db"]
  S -->|Olvasás| M["Videók, képek és feliratok"]
```

### A borítófaltól az első képkockáig

1. A [start.sh](services/popcorn/start.sh) kiválasztja a beállított vagy az egyértelműen azonosítható meghajtót. A [C nyelvű kiszolgáló](services/popcorn/jukebox.c) rendszergazdai indítás után a 99-es felhasználó és csoport jogosultságaival fut tovább. Egyszerre legfeljebb tíz kiszolgálófolyamatot enged. A további kérések sorban várnak, nem kapnak elutasítást. A 99-es felhasználónak olvasnia kell a filmtárat.
2. Az SQLite a `nmj_database/media.db` fájlt `SQLITE_OPEN_READONLY` módban nyitja meg. A [catalog.sql](services/popcorn/catalog.sql) ideiglenes, memóriában tárolt táblákkal és nézetekkel kapcsolja össze a címeket, videókat, epizódokat és metaadatokat. A nézetek elkészítése után a kiszolgáló bekapcsolja a `query_only` módot. Ha egy bejegyzéshez nincs olvasható, nem üres videó, az kimarad a kínálatból. Az NMJ eredeti rekordja megmarad.
3. A kliens letölti a címlistát, és helyben szűri. Az adatlapot és az elérhető videókat a cím kiválasztásakor kéri le. A **címazonosító** egy filmet vagy teljes sorozatot jelöl. A **videóazonosító** egy lejátszható fájlt, például egy epizódot azonosít. Ez utóbbihoz tartozik a lejátszás, a felirat és a folytatási pont.
4. A kliens azonosítót küld. A kiszolgáló az `openat` és az `O_NOFOLLOW` segítségével a megengedett könyvtárfán belül keresi meg a fájlt. A lejátszó tekeréskor bájttartományokat kérhet. A Popcorn nem végez átkódolást, ezért egy olvasható videóhoz is szükség lehet másik lejátszóra.

### Hol tárolódnak az előzmények?

A rendezés a gyűjteményhez, a kedvenc és a kiválasztott évad a címhez, a megnézettség és a pozíció a videóhoz tartozik. Ha a Popcornon be van kapcsolva a közös állapot, a megnézettség, a folytatási pontok, a kedvencek és a hangoskönyv-könyvjelzők minden eszközön azonosak. Ütközéskor a legutóbbi változás érvényes. Ha a Popcorn nem érhető el, az eszköz helyben jegyez, és később küldi el. A lejátszási listák, a kiválasztott évad, a rendezés és a téma eszközönként külön él. Az NMJ-be a Filmora nem ír megtekintéseket. A bekapcsolást a [készülék leírása](docs/A210.md#közös-állapot-bekapcsolása) mutatja.

- A web és a Tizen saját `localStorage` tárat használ. A kulcsok előtagja `filmora.v2.<library>.`, régi katalógusnál `filmora.v1.`. A böngésző a protokoll, a gépnév és a port alapján különíti el az adatokat. Használd ugyanazt a könyvjelzőt. Ha a tár nem írható, az állapot csak a munkamenet végéig marad meg.
- Windowson a `%LOCALAPPDATA%\Filmora\history.json` fájl kiszolgálónként és gyűjteményenként külön profilt tárol. Egyszerre egy példány futhat, így a fájlt mindig csak egy program írja.
- A folytatáshoz ismert időtartamú, tekerhető videó kell. Körülbelül öt másodperc lejátszása után, az utolsó három másodperc előtt érdemes kilépni. A végigjátszás vagy a megnézettség kézi módosítása törli a mentett pozíciót.

### A forráskód felépítése

| Hely | Feladat |
| --- | --- |
| [services/popcorn](services/popcorn) | Linuxos indítás, HTTP-kiszolgálás, SQLite-lekérdezések és fájlkezelés |
| [apps/shared/catalog.js](apps/shared/catalog.js) | A JavaScript-kliensek közös adatfeldolgozása, szűrése, rendezése és tárolókulcsai |
| [apps/shared/net.js](apps/shared/net.js) | A JavaScript-kliensek közös lekérése egy ismétléssel, és a borítók sora |
| [apps/shared/theme.css](apps/shared/theme.css) · [theme.js](apps/shared/theme.js) | A témák színei és váltása, a Popcorn állapotjelzője. A WPF ugyanezeket a színeket a [Theme.cs](apps/wpf/Theme.cs) fájlban tartja. |
| [apps/web](apps/web) · [apps/tizen](apps/tizen) | Böngészős vezérlés és átadás a VLC-nek, tévés fókuszkezelés és AVPlay |
| [apps/wpf](apps/wpf) · [Filmora.slnx](Filmora.slnx) | WPF-nézetek, C#-os katalógusmodell, profilok és LibVLC-lejátszás |
| [tools](tools) · [assets](assets) | Csomagolás, beállítás, telepítés, ikon és képek. A [common.py](tools/common.py) összeállításkor mindkét JavaScript-kliensbe beilleszti a közös modult. |
| [tests/tizen](tests/tizen) · [tests/web](tests/web) · [tests/wpf](tests/wpf) · [tests/shared](tests/shared) · [tests/server](tests/server) | Böngészős próbák, asztali ellenőrzések és kiszolgálói integrációs tesztek |

<a id="api"></a>
## HTTP API

A zenetár végpontjai · `GET /api/music`, `GET /audio/<id>`, `GET /album-art/<id>`

A `GET` a tartalmat, a `HEAD` a fejléceket kéri le. Az alábbi PowerShell-példa ellenőrzi a folyamatot, majd videó letöltése nélkül lekéri az első cím adatlapját.

```powershell
$baseUrl = 'http://192.168.1.40:8095'
Invoke-RestMethod "$baseUrl/health"
$catalog = Invoke-RestMethod "$baseUrl/api/catalog"
$first = $catalog.titles | Select-Object -First 1
if ($first) {
    $detail = Invoke-RestMethod "$baseUrl/api/title/$($first.id)"
    $detail.videos | Select-Object id, season, episode, format, codec
}
```

| Útvonal | Válasz |
| --- | --- |
| `/` vagy `/index.html` | Webes felület és MKV-lejátszó egyetlen HTML-fájlban |
| `/avi-0822/{file}` | Négy igény szerint betöltött JS- és WebAssembly-fájl |
| `/health` | A folyamat elérhetősége. Az adatbázist a katalógus lekérésével ellenőrizd. |
| `/api/catalog` | `library` és `titles`. Az 1-es típus film, a 2-es sorozat. Az `added` a legújabb videó NMJ-dátuma. |
| `/api/title/{titleId}` | Tartalomismertető, közreműködők és a `videos` lista az azonosítóval, évaddal, epizóddal, formátummal, kodekkel, játékidővel (`seconds`), felbontással (`resolution`) és elérhetőséggel |
| `/api/status` | A kiszolgáló `version` értéke, a `free` és `total` bájtban, az `uptime` másodpercben. A `healthy` és a `celsius` csak hét napnál frissebb lemezjelentésnél szerepel. |
| `/api/state?since={sorszám}` | A `since` utáni közös megtekintési állapot. Az `X-Filmora-State: 1` fejléccel küldött `POST` változást ment. Kikapcsolt közös állapotnál `404`. |
| `/api/sync` | Az utolsó **Új videók keresése** kérés eredménye |
| `/poster/{titleId}` · `/wallpaper/{titleId}` | Borító és háttérkép |
| `/video/{videoId}` | Eredeti videó. Érvényes bájttartománynál `206 Partial Content` érkezik. |
| `/api/popcorn/{videoId}` | A helyi fájl ellenőrzött útvonala a `path` mezőben. Az `X-Filmora-Player: hdmi` fejléc nélkül `403`. A fejléc nem hitelesít. |
| `/api/subtitles/{videoId}` | Külső feliratok azonosítóval, megnevezéssel, nyelvvel és a kényszerített felirat jelzésével |
| `/subtitle/{videoId}/{index}` | A kiválasztott külső SRT vagy VTT felirat WebVTT formátumban. Az előző válaszban kapott feliratazonosítót használd. |

Hiányzó erőforrásnál `404`, tiltott metódusnál `405`, hibás bájttartománynál `416`, adatbázishibánál `503` érkezhet. A weboldal és a képek `ETag` jelölést kapnak, így a változatlan példányra csak egy rövid `304` válasz jön. A kliensek az elveszett `GET` kérést egyszer megismétlik, parancsot soha.

<a id="build"></a>
## Fordítás és tesztelés forrásból

A parancsokat a tároló gyökeréből, PowerShellben futtasd. A kezdéshez Python 3.10+, Node.js 22.12+, npm és a Puppeteerhez telepített Edge szükséges. A következő parancsok megőrzik a meglévő beállításokat. Készülék használata előtt szerkeszd a [settings.example.json](settings.example.json) helyi másolatát. A `host` a Popcorn címe, a `tv` a Samsungé, az `sdk` a Tizen Studio könyvtára, a `zig` a fordító neve vagy útvonala.

```powershell
if (!(Test-Path .local)) { New-Item -ItemType Directory .local }
if (!(Test-Path .local/settings.json)) { Copy-Item settings.example.json .local/settings.json }
npm.cmd ci --ignore-scripts
npm.cmd run build:web
npm.cmd run stage:tv
node tests/shared/portable.cjs
```

Az utolsó parancs mintakatalógust használ, lejátszó és aláíróprofil nélkül is fut. A forrást az `apps` és a `services` alatt módosítsd. A `dist` tartalma újra előállítható.

| Cél | Fordítás és telepítés |
| --- | --- |
| Web | Az `npm.cmd run build:web` a `dist/web/index.html` fájlt készíti el. Az API-val azonos címről és portról szolgáld ki. A `file://` megnyitásból hiányzik a katalógus. |
| Tévé | Az `npm.cmd run stage:tv` előkészíti a `dist/Filmtar` projektet. A belső alkalmazásazonosító `PchFilmTV1.Filmtar`. A `python -X utf8 tools/build_tv.py --profile MySamsungTV` parancsban a saját profilod nevét használd. Szükséges a Tizen Studio és az ellenőrzött `vendor/sdk-web-cli-2.5.107.zip`. A `--install --launch` kapcsolókat csak a beállított tévére történő telepítéshez add meg. |
| Windows | Telepítsd a .NET 10 SDK-t. A `dotnet build Filmora.slnx -c Release` lefordítja a megoldást, az `npm.cmd run build:desktop` elkészíti a külön asztali ZIP-et. A fordítószkript `-Local` kapcsolója csak a helyi mappába másol személyes alapbeállításokat. |
| A-210 | Az `npm.cmd run build:server` helyi használatra elkészíti a `dist/popcorn/pch-jukebox` fájlt. A programba bekerülhet a helyi cím és SQL. A fordítás a futó szolgáltatást változatlanul hagyja. |
| Hordozható kiadás | Az `npm.cmd run build:portable` általános beállításokkal és aláíratlan tévés sablonnal elkészíti a `dist/Filmora-A210.zip` csomagot. Az `npm.cmd run test:portable` ezt a ZIP-et ellenőrzi. |

**Keresztfordítás.** Mindkét kiszolgálóváltozathoz Zig 0.15.2 szükséges. A célrendszer MIPS32r2, little-endian, soft-float, glibc 2.8. A `vendor/sqlite3.h` fejlécet és a hozzá tartozó előre fordított `vendor/sqlite3-mips.o` fájlt külön kell biztosítani. A [build_server.py](tools/build_server.py) ellenőrzi az SHA-256 értéküket. Egy friss klón önmagában kevés a kiszolgáló fordításához. A tévés CLI archívuma szintén külső függőség.

**Helyi kiegészítések.** Az opcionális `.local/catalog.sql` a helyi szerverváltozat lekérdezéseit módosítja. A `.local/artwork.json` címazonosítókhoz rendel képsorszámot 0 és 5 között. Ezeket hagyd ki a hordozható kiadásból. A [deploy_web.py](tools/deploy_web.py) alaphelyzetben csak összehasonlít. A `--apply` kapcsolóhoz helyi `ssh_alias` és `ssh_config` beállítás, valamint a korábbi oldal ellenőrzött másolata kell a `.local/installed/web-current.html` fájlban. A telepítő ellenőrzi az eredetit, mentést készít, majd ellenőrzi a cserét. Az SSH-kulcsokat a tárolón kívül őrizd.

| Ellenőrzés | Mit vizsgál? |
| --- | --- |
| `npm.cmd run test:desktop` | .NET 10 SDK-val a keresést, évadokat, mentést és a profilok elkülönítését |
| `npm.cmd run test:playback` | Edge és FFmpeg libvpx, libx264, AAC, MPEG-4 és libmp3lame támogatással. Helyben előállított WebM-, AVI- és MKV-videók folytatása és befejezése |
| `npm run test:server` | Teljes linuxos szerverteszt ideiglenes fájlokkal, visszagörgetéssel és a ReadyMedia-sor próbájával. Nem igényel hálózati lejátszót. |
| `python3 tests/server/portable.py` | Linuxon normál felhasználóként, C-fordítóval és SQLite fejlesztői csomaggal a HTTP-kéréseket, útvonalakat, bájttartományokat és feliratokat |
| `npm.cmd run test:portable` | A friss A-210 ZIP-et, a beállítást és két mesterséges gyűjteményt |
| `npm.cmd test` · `npm.cmd run test:live` | Konkrét azonosítókat tartalmazó fejlesztői filmtárat, illetve a telepített oldal elrendezését különböző szélességeken. Élő környezet kell hozzájuk. |

A böngészős próbák szimulálják a tévés API-t és a mobilnézetet. A dekódolást, a sávváltást, a visszalépést és a folytatást a célkészüléken is próbáld ki.

<a id="public"></a>
## Felkészülés a nyilvános forráskiadásra

Az aláírókulcsokat, tanúsítványokat, jelszavakat, Samsung-profilokat, eszközazonosítókat és aláírt `.wgt` csomagokat tartsd a verziókezelésen kívül. A szerzői tanúsítványt és kulcsát külön, biztonságos helyen mentsd el. A teljes munkakönyvtárat ne oszd meg. A `.local`, `vendor` és `dist` személyes beállításokat, binárisokat vagy naplókat tartalmazhat. A [kizárási szabályok](.gitignore) a véletlen hozzáadás ellen védenek. A már követett fájlokat és a korábbi verziókat nem távolítják el.

Kiadás előtt nézd át a hozzáadásra kijelölt módosításokat, a követett fájlokat és a teljes előzményt, benne a szerzői e-mail-címekkel. Az alábbi harmadik parancsnak üres eredményt kell adnia. Az ellenőrzött módosítások véglegesítése után a negyedik paranccsal **új** ZIP-fájlba exportálhatod a legutóbbi állapotot. Megosztás előtt ellenőrizd a csomag tartalmát, valamint a képek és függőségek terjesztési jogait.

```powershell
git status --short
git diff --cached --check
git ls-files -ci --exclude-standard
git archive --format=zip --prefix=Filmora/ --output=../Filmora-source.zip 'HEAD^{tree}'
```

A forrásarchívumból kimaradnak a Git-előzmények és a nem követett fájlok. A meglévő ág feltöltésével a korábbi commitok is megjelennek. Ha a szerzők adatainak védelme ezt igényli, külön, tiszta előzményekkel induló tárolót használj.

<a id="help"></a>
## Hibaelhárítás

| Jelenség | Mit ellenőrizz először? |
| --- | --- |
| A kiszolgáló nem érhető el | IP-cím, kifejezetten `http://` kezdetű cím, 8095-ös port, alhálózat és `server.log`. Áramkimaradás után ellenőrizd az indítást. |
| A folyamat válaszol, de hiányoznak a címek | Az `/api/catalog` válasza, kiválasztott meghajtó, kis- és nagybetűk a mappanévben, relatív NMJ-útvonalak, a 99-es felhasználó olvasási jogai. Várd meg az NMJ-frissítés végét. |
| Nincs kép vagy csak hang van | iOS-en próbáld meg a VLC-t. A kiválasztott lejátszónak támogatnia kell az eredeti fájlformátumot és a kodekeket. |
| Eltűntek az előzmények | Ellenőrizd a böngészőben a címet és a portot, a helyi tárat, valamint a frissítéskor megtartott gyűjteményazonosítót. |
| A Plex nem csatlakozik, vagy a Plexes cím nem indul | A [Plex hibaelhárítása](#plex). |
| A tévé elutasítja a telepítést | Ellenőrizd a fejlesztői gép címét, a tévé kapcsolatát, a DUID-t, a szerzői tanúsítványt és a terjesztői profilt. |

További útmutatók · [A-210](docs/A210.md) · [Windows](docs/wpf/README.md) · [Használat](docs/Usage.md) · [Architektúra](docs/Architecture.md) · [Az NMJ választása](docs/decisions/001-portable-nmj.md) · [Fejlesztés](CONTRIBUTING.md) · [Változásnapló](CHANGELOG.md)

## Licenc

A Filmora az [MIT licenc](LICENSE) szerint használható. A külső összetevőkre a saját licencük érvényes.
