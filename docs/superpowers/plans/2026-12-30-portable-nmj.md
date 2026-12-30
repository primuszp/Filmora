# Hordozható Filmora az A-210-hez

**Cél** Egy új tulajdonos a saját NMJ-adatbázisával használhatja a webes és a Tizen klienst. A szerver kizárólag olvas, a nézettség külön marad az eszközökön. Egyetlen binárist kell terjeszteni, amely helyi IP-címet és médiagyökeret kap indításkor. Az eredeti telepítés egyedi bejegyzései és képei külön helyi összeállításban maradnak.

## Ellenőrzési sorrend

1. A tests/portable.py ideiglenes SQLite-adatbázisán a services/popcorn/jukebox.c natív változatát indítjuk. A nagy azonosítójú videót, feliratot, hiányzó fájlt, hatókörön kívüli útvonalat, olvasási tartományt és a változatlan adatbázist ellenőrizzük.
2. A tools/common.py a két kliensbe ugyanazt a katalógus- és állapotkezelést illeszti. A helyi képlista külön beállítás. A tests/portable.cjs tesztben azonos azonosítóval két külön gyűjtemény szerepel.
3. A tools/build_server.py külön elkészíti az általános binárist. A telepítő a kiválasztott saját hálózati címre készít Tizen-projektet és a lejátszóhoz indítóbeállítást. Több adatbázis esetén a felhasználó választ. A terjesztési csomag csak tételesen engedélyezett fájlokat tartalmazhat.
4. A kiadási próbában a csomagot új könyvtárban állítjuk be. Az otthoni összeállítás tesztjei továbbra is lefutnak az eredeti katalógussal. A készülékeken futó kiadás külön marad.
