# Változásnapló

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
