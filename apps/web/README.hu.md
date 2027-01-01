# Filmora · Web

[English](README.md) · **Magyar** · [Projekt](../../README.hu.md) · [Használat](../../docs/web/README.md) · [Tesztek](../../tests/web)

A telefonon és számítógépen használható felületet a Popcorn szolgálja ki. A Filmora a böngészőben tárolja a kedvenceket, a megnézettséget és a lejátszási listákat. A szerver címe és portja határozza meg, melyik helyi állapot töltődik be. Ha a Popcornon be van kapcsolva a közös állapot, a listák kivételével minden eszközön ugyanaz látszik.

## Forrásfájlok

| Fájl | Feladat |
| --- | --- |
| [index.html](index.html) | Fejléc, kategóriák, adatlap és lejátszósáv |
| [screen.css](screen.css) | Mobilos és asztali elrendezés |
| [app.js](app.js) | Keresés, állapotkezelés, videó és VLC-átadás |
| [mkv.js](mkv.js) | Matroska-feldolgozás a böngészőben |
| [avi.js](avi.js) | AVI és kiegészítő hangdekódolás |
| [message-id.js](message-id.js) | A helyi HTTP-s dekódoló üzenetazonosítói |
| [popcorn.js](popcorn.js) | A Popcorn HDMI-lejátszójának vezérlése |
| [samsung.js](samsung.js) | Lejátszás küldése a támogatott Samsung tévére |
| [devices.js](devices.js) | Böngészők párosítása és visszavonása |

## Fordítás és ellenőrzés

A parancsokat a repó gyökeréből futtasd. A [közös JavaScript és CSS](../shared) az összeállításkor kerül a kliensbe. Az első beállítást a [fejlesztői útmutató](../../CONTRIBUTING.md) ismerteti.

```powershell
npm.cmd run build:web
npm.cmd run test:web
npm.cmd run test:playback
```

A `tools/build_web.py` összeilleszti a HTML-, CSS- és JavaScript-forrásokat. A `dist/web` tartalmazza a kész oldalt és a dekódoláshoz szükséges fájlokat. A felületi teszt az élő fejlesztői katalógusra támaszkodik. A lejátszási próba helyben, FFmpeg segítségével készít rövid tesztvideókat.

## Gyors próba

320 és 390 képpontos szélességen egy sorban legyen az öt kategória. Nyiss meg egy albumot, válts számot mindkét irányban, majd állítsd meg és folytasd a lejátszást. Gombonként egy ikon maradjon látható.
