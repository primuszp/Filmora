# Filmora · Windows

A Filmora a helyi Popcorn Hour filmtárat böngészi. A tévével és a webes változattal azonos katalógust kap. A kedvenceket, az évadot, a megnézettséget és a folytatási pontokat a Windows-fiók saját `%LOCALAPPDATA%\Filmora\history.json` fájljában őrzi. Az NMJ-t a Windows-kliens közvetlenül nem írja.

### Film végleges törlése

A weben, a Samsung tévén és Windowson nyisd meg a film adatlapját, és válaszd a **Törlés** gombot. A tévén a lejátszás sorából a fel nyíllal lépj a kedvencekhez, majd a bal nyíllal a törléshez. A fel és le nyíl görgeti a fájllistát. Alapból a **Mégsem** van kijelölve. A jobb nyíl után az **OK** végleg törli a felsorolt elemeket a Popcorn merevlemezéről és a filmhez tartozó bejegyzéseket az NMJ-ből. A többi eszközön frissítsd a katalógust.

A művelet kizárólag filmhez érhető el. Ellenőrizd a felsorolt útvonalakat, köztük a feliratokat, képeket és almappákat. A megosztott könyvtár, másik film, más rekord által használt kép és az ismeretlen fájltípus megmarad. Egy gyűjteményben egy címhez több videó is tartozhat. A megerősítés két percig érvényes. Megváltozott lista esetén kérj új előnézetet. Nincs lomtár.

## Indítás

1. Windows x64 gépen telepítsd a .NET 10 Desktop Runtime x64-et és a VLC 3 x64 asztali kiadását az alapértelmezett Program Files mappába. A filmek lejátszását a VLC motorja végzi a Filmora saját lejátszóablakában.
2. Csomagold ki a teljes ZIP-et egy könyvtárba. A DLL-ek maradjanak a Filmora.exe mellett.
3. Indítsd el a Filmora.exe fájlt. Add meg a Filmora-kiszolgáló helyi IPv4-címét. A szokásos port 8095, például `192.168.1.40:8095`. A fogaskerékkel később módosíthatod a címet. A gép a saját otthoni hálózatodon érje el a kiszolgálót.

## Használat

A **Ctrl+F** a keresőbe lép. Ékezet nélkül is kereshetsz cím, műfaj vagy év alapján. A szívvel jelölt filmeket és sorozatokat a Kedvencek lapon találod. A rendezésnél választhatsz cím, értékelés vagy megjelenési év szerint. A program filmtáranként megjegyzi a sorrendet. Az **F5** újraolvassa a katalógust. Az **Esc** visszalép az adatlapról, vagy törli az aktuális keresést.

A sorozat adatlapján a valóban elérhető évadokat választhatod ki. A Jelölés gomb átváltja a megnézettséget. A teljesen lejátszott videók automatikusan pipát kapnak. Az öt másodpercnél hosszabb lejátszást a program bezáráskor megjegyzi. A lejátszó a magyar hangot és a kényszerített magyar feliratot részesíti előnyben, amennyiben a sávok jelölése alapján felismerhetők. A Hang és a Felirat menüvel módosíthatod a választást.

| Billentyű | Lejátszás alatt |
|---|---|
| Home | Lejátszás elölről, a korábbi folytatási pont törlésével |
| Szóköz | Szünet vagy folytatás |
| Balra, jobbra | 10 másodperces ugrás |
| F vagy F11 | Teljes képernyő vagy ablak |
| Esc | Vissza az adatlapra vagy a katalógusba |

A Sebesség menüben 0,75×, 1×, 1,25×, 1,5×, 1,75× és 2× közül választhatsz. A következő videó ismét normál sebességgel indul.

## Összetevők

A program a LibVLCSharp és a LibVLCSharp.WPF 3.10.2 különálló könyvtárakat használja. Licencük LGPL-2.1-or-later. [Forráskód](https://code.videolan.org/videolan/LibVLCSharp/-/tree/3082c09ca955131c705fc4767fde03e9c4a14999) és [licenc](https://licenses.nuget.org/LGPL-2.1-or-later). A VLC külön telepítendő.

## Zenék és hangoskönyvek

A **♫ Zenék** gomb a böngészőben a Filmora felirat mellett, a Samsung és Windows alkalmazásban a Kedvencek után található. A tévén a borítófal első sorából a felfelé nyíllal éred el a menüt. Az OK megnyitja a kiválasztott albumot. A tévén a nyilakkal 12 borítós és 8 számos oldalakon lépkedhetsz. A Vissza gomb visszavisz a kijelölt albumhoz. A Vissza gombbal visszatérhetsz a borítókhoz, miközben szól a zene. A filmtárba való visszalépés leállítja a zenét.

- Az **Albumok** és a **Hangoskönyvek** külön böngészhetők. A kereső az adott gyűjteményben előadóra, albumra, számcímre, műfajra és évre is keres, ékezet nélkül is.
- Az album adatlapján a számok és időtartamuk mellett a rendelkezésre álló címkék és az első szám hangformátuma is látható. Indíthatod a teljes albumot, választhatsz kezdőszámot vagy kérhetsz véletlen sorrendet. A lejátszósávon szüneteltethetsz, számot válthatsz és beletekerhetsz a felvételbe.
- A **＋** gomb egy számot, a **Listához** gomb egy egész albumot ad a saját listádhoz. A **Listáim** nézetben új listát hozhatsz létre, átnevezheted, a nyilakkal átrendezheted, a mínusz gombbal pedig kivehetsz belőle számokat. A lista törlése érintetlenül hagyja a hangfájlokat.
- A listákat minden készülék helyben tárolja. Böngészőben ugyanazt a címet és portot használd. A webhely adatainak törlése a helyi listákat is eltávolítja. A fájlok áthelyezése vagy átnevezése után újra add hozzá őket a listákhoz.

A zenetárhoz külön beállított ReadyMedia 1.3.3 szükséges, amely az NMJ-köteten található `Music` könyvtárat indexeli. A `Music/Audiobooks/` alatti fájlok és az `Audiobook` műfajú számok hangoskönyvként jelennek meg. A szerver először a külön mentett nagy felbontású képet keresi, majd az NMJ albumborítóját, a mappa képét és a ReadyMedia borítóját. Hiányzó képnél hangjegyet látsz. Új fájlok indexelése után nyisd meg újra a Zenék nézetet. MP3, FLAC, M4A, Ogg és WAV fájlokat kínál a szerver. A lejátszhatóság a böngésző, a tévé vagy a Windows alatti VLC képességeitől függ.
