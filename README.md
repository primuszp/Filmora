<img src="assets/icon.png" width="72" alt="Filmora">

# Filmora

**Otthoni filmtár Windowsra, Samsung tévére és böngészőbe.** A Filmora a Popcorn Hour A-210 meglévő NMJ-adatbázisából olvassa a filmeket és a sorozatokat. A borítófalról nyithatod meg az adatlapot, választhatsz évadot, és ott folytathatod a filmet, ahol az adott eszközön abbahagytad.

A kiszolgáló a Popcornon fut. Ha a tévén vagy telefonon nézel filmet, a számítógépet kikapcsolhatod. A filmek és az előzmények a saját hálózatodon maradnak.

[Popcorn telepítése](docs/A210.md) · [Windows](docs/Desktop.md) · [Használat](docs/Usage.md) · [Architektúra](docs/Architecture.md) · [Fejlesztés](CONTRIBUTING.md) · [Változások](CHANGELOG.md)

## Első indítás

Ha a Filmora szervere már fut, válassz egy klienst. Az alábbi példában a Popcorn címe `192.168.1.40`. Helyettesítsd a saját készüléked címével.

| Eszköz | Indítás | Lejátszás |
| --- | --- | --- |
| Böngésző, telefon | Nyisd meg a `http://192.168.1.40:8095/` címet, majd mentsd könyvjelzőként. | A böngésző videólejátszója. iPhone-on a külső VLC is választható. |
| Samsung TV | A saját tévédhez aláírt Tizen-alkalmazást telepítsd az [útmutató](docs/A210.md) szerint. | Samsung AVPlay, távirányítós vezérlés |
| Windows x64 | Csomagold ki a `Filmora-Desktop-win-x64.zip` fájlt. Indítsd el a `Filmora.exe` programot, majd add meg a kiszolgáló címét. | WPF és a telepített VLC 3 x64 motorja. A .NET 10 Desktop Runtime szükséges. |

Új A-210 esetén a [telepítési útmutató](docs/A210.md) végigvezet a `Filmora-A210.zip` beállításán. Ehhez működő NMJ, a készülékhez illő rendszer és helyi rendszergazdai hozzáférés kell. A forrásból készíthető csomagokat a [fejlesztői útmutató](CONTRIBUTING.md) ismerteti.

## Mit tud mindhárom kliens?

- Az ékezet nélkül is használható kereső címre, műfajra és évre keres. A találatokat tovább szűrheted típus vagy műfaj alapján.
- A **Kedvencek** közé filmeket és teljes sorozatokat vehetsz fel. A sorrend lehet cím szerinti, legújabb elöl vagy legjobb értékelés elöl.
- Az évadok külön füleken jelennek meg. Minden epizódhoz külön megnézettség és folytatási pont tartozik. A pipát kézzel is módosíthatod.
- A lejátszó a magyar hangot és a kényszerített magyar feliratot részesíti előnyben, ha ezek felismerhetők. A választható sávok a fájltól és a lejátszótól függenek.

**Egy közös katalógus, külön előzmények.** A kedvencek, a rendezés, az évad, a jelölések és a folytatási pontok az adott eszközön maradnak. A szerver csak olvassa az NMJ-t. A külső VLC lejátszási helyét a weboldal nem látja.

## A projekt felépítése

| Hely | Feladat |
| --- | --- |
| [apps/desktop](apps/desktop) és [Filmora.slnx](Filmora.slnx) | Windows-kliens és a .NET-projektek közös megoldása |
| [apps/tizen](apps/tizen) · [apps/web](apps/web) | Távirányítós tévés és reszponzív webes felület |
| [apps/shared](apps/shared) · [assets](assets) | Közös JavaScript-kód, ikon és helyettesítő képek |
| [services/popcorn](services/popcorn) | C nyelvű HTTP-szerver, SQLite-nézetek, indítás |
| [tools](tools) | Fordítás, helyi konfigurálás, csomagolás és telepítés |
| [tests/clients](tests/clients) · [tests/desktop](tests/desktop) · [tests/server](tests/server) | Felület, lejátszás, adatkezelés és telepítés tesztjei |
| [docs](docs) | Használati és telepítési útmutatók, rendszerterv és döntések |

## Üzemeltetési korlátok

A kiszolgáló jelszó nélküli HTTP-t használ, és az azonos helyi `/24` alhálózatra korlátozza az elérést. Csak megbízható otthoni hálózaton használd. Ne állíts be internetes porttovábbítást. A videók eredeti formátumban érkeznek. A támogatott konténereket, kodekeket és hangsávokat a lejátszó határozza meg.

Ha üres a borítófal vagy nem indul egy film, a [hibaelhárítás](docs/Usage.md) segít elkülöníteni a hálózati, katalógus- és lejátszási hibákat.
