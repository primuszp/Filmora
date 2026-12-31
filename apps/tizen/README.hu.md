# Filmora · Samsung Tizen

[English](README.md) · **Magyar** · [Projekt](../../README.hu.md) · [Használat](../../docs/tizen/README.md) · [Tesztek](../../tests/tizen)

A tévére települő alkalmazás a távirányítóval irányítható. A videókat a Samsung AVPlay motorja játssza le. A zenelejátszó és a helyi listák kezelését a webes klienssel közös modul adja.

## Forrásfájlok

| Fájl | Feladat |
| --- | --- |
| [app.js](app.js) | Távirányító, fókusz, évadok és AVPlay |
| [index.html](index.html) | A képernyők, a kereső és a lejátszó elemei |
| [screen.css](screen.css) | 1920 × 1080 képpontos felület, kijelölés és lapozás |
| [config.xml](config.xml) | Alkalmazásazonosító, jogosultságok és a szerver helyőrzője |

## Fordítás és ellenőrzés

A parancsokat a repó gyökeréből futtasd. A [közös JavaScript és CSS](../shared) az összeállításkor kerül a kliensbe. Az első beállítást a [fejlesztői útmutató](../../CONTRIBUTING.md) ismerteti.

```powershell
npm.cmd run stage:tv
npm.cmd run test:tv
npm.cmd run build:tv
```

Az előkészítés a `dist/Filmtar` könyvtárat állítja elő. A teszt Edge-ben szimulálja az AVPlay hívásait és a fejlesztői katalógust használja. A fordításhoz szükséges a Tizen Studio és a projektben megadott Web CLI. Az aláírás külön lépés. A profilnevet tartalmazó példa a [fejlesztői útmutatóban](../../CONTRIBUTING.md) található.

## Gyors próba

Indulj a legfelső borítósorból. A fel, bal, OK gombok nyissák meg a keresést. A Zenék nézetben lapozz a második oldalra, nyiss meg egy albumot, majd lépj vissza. A kijelölés ugyanazon a borítón maradjon.
