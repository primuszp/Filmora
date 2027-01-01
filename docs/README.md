# Filmora · Dokumentáció

[Magyar áttekintés](../README.hu.md) · [English overview](../README.md) · [Fejlesztés](../CONTRIBUTING.md)

A használati útmutatóban a kezelés és a hibakeresés, a kliens README-jében a forrásfájlok, a fordítás és a tesztek leírása található.

| Kliens | Használat | Fejlesztés magyarul | Development in English | Tesztek |
| --- | --- | --- | --- | --- |
| Samsung Tizen | [Távirányító és lejátszás](tizen/README.md) | [Tizen](../apps/tizen/README.hu.md) | [Tizen](../apps/tizen/README.md) | [TV](../tests/tizen) |
| Windows WPF | [Telepítés és gyorsbillentyűk](wpf/README.md) | [WPF](../apps/wpf/README.hu.md) | [WPF](../apps/wpf/README.md) | [Windows](../tests/wpf) |
| Web | [Telefon és böngésző](web/README.md) | [Web](../apps/web/README.hu.md) | [Web](../apps/web/README.md) | [Böngésző](../tests/web) |

## Közös rendszer

- [Nyelvek és fordítások](Localization.md) – nyelvválasztás és új nyelv hozzáadása.
- [Popcorn Hour A-210](A210.md) – szervertelepítés, meghajtó, jogosultságok és ReadyMedia.
- [Használat](Usage.md) – lejátszási lehetőségek, párosítás, törlés és zene.
- [Architektúra](Architecture.md) – az NMJ és a ReadyMedia adatútja, HTTP API, fájlkezelés.
- [Tervezési döntés](decisions/001-portable-nmj.md) – az eredeti NMJ-adatbázis használata.
- [Közös klienspróbák](../tests/shared) és [szervertesztek](../tests/server) – ellenőrzés elkülönített tesztadatokkal.
- [Változásnapló](../CHANGELOG.md) – a kiadások közötti különbségek.

A három kliens egy helyi kiszolgálót olvas. A kedvencek és a nézési előzmények a közös állapot bekapcsolásával minden eszközön azonosak, a lejátszási listák eszközönként külön élnek. A jóváhagyott filmtörlés a közös állományokat érinti, ezért minden készüléken hatással van a kínálatra.
