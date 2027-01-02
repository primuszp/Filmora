# Filmora · Windows WPF

A Filmora a helyi Popcorn Hour filmtárat böngészi. A tévével és a webes változattal azonos katalógust kap. Egyszerre egy példány fut, a második indítás az elsőt hozza előre. A kedvenceket, az évadot, a megnézettséget és a folytatási pontokat a Windows-fiók saját `%LOCALAPPDATA%\Filmora\history.json` fájljában őrzi, és a Popcornon bekapcsolt közös állapottal percenként, valamint minden változáskor egyezteti. Az NMJ-t a Windows-kliens közvetlenül nem írja.

A fogaskerék alatt a **Felület nyelve** mezőben válthatsz magyar és angol között. A beállítás kapcsolódás előtt is elérhető, és a Windows-fiókodban megmarad. Mellette a **Megjelenés** mezőben sötétkék, fekete vagy világos témát választhatsz. Alul a Popcorn szabad helye és állapota látszik.

## Indítás

1. Windows x64 gépen telepítsd a .NET 10 Desktop Runtime x64-et és a VLC 3 x64 asztali kiadását az alapértelmezett Program Files mappába. A filmek lejátszását a VLC motorja végzi a Filmora saját lejátszóablakában.
2. Csomagold ki a teljes ZIP-et egy könyvtárba. A DLL-ek maradjanak a Filmora.exe mellett.
3. Indítsd el a Filmora.exe fájlt. Add meg a Filmora-kiszolgáló helyi IPv4-címét. A szokásos port 8095, például `192.168.1.40:8095`. A fogaskerékkel később módosíthatod a címet. A gép a saját otthoni hálózatodon érje el a kiszolgálót.

## Használat

A **Ctrl+F** a keresőbe lép. Ékezet nélkül is kereshetsz cím, műfaj vagy év alapján. A szívvel jelölt filmeket és sorozatokat a Kedvencek lapon találod. A rendezésnél választhatsz cím, értékelés, megjelenési év vagy hozzáadás szerint. A program filmtáranként megjegyzi a sorrendet. Az **F5** újraolvassa a katalógust. Az **Esc** visszalép az adatlapról, vagy törli az aktuális keresést.

A sorozat adatlapján a valóban elérhető évadokat választhatod ki. A Jelölés gomb átváltja a megnézettséget. A teljesen lejátszott videók automatikusan pipát kapnak. Az öt másodpercnél hosszabb lejátszást a program bezáráskor megjegyzi. A lejátszó a magyar hangot és a kényszerített magyar feliratot részesíti előnyben, amennyiben a sávok jelölése alapján felismerhetők. A Hang és a Felirat menüvel módosíthatod a választást.

| Billentyű | Lejátszás alatt |
|---|---|
| Home | Lejátszás elölről, a korábbi folytatási pont törlésével |
| Szóköz | Szünet vagy folytatás |
| Balra, jobbra | 10 másodperces ugrás |
| Fel, le | Hangerő |
| M | Némítás vagy a hang visszakapcsolása |
| F vagy F11 | Teljes képernyő vagy ablak |
| Esc | Vissza az adatlapra vagy a katalógusba |

A Sebesség menüben 0,75×, 1×, 1,25×, 1,5×, 1,75× és 2× közül választhatsz. A következő videó ismét normál sebességgel indul.

## Plex

A Plex csatlakoztatását a [használati útmutató](../Usage.md#plex-mint-második-forrás) írja le. A kulcsot a program a Windows-fiókodhoz kötve, titkosítva tárolja.

## Film végleges törlése

A film adatlapján a **Törlés** gomb csak akkor használható, ha a kiszolgáló engedélyezi a műveletet a számítógépnek. A megnyíló ablakban ellenőrizd az összes útvonalat, köztük a feliratokat, a képeket és az almappákat. A **Mégsem** gomb az alapértelmezett. Az **OK** végleg eltávolítja a felsorolt fájlokat a Popcorn merevlemezéről és a film bejegyzéseit az NMJ-ből. Nincs lomtár.

A művelet csak filmekhez érhető el. A másik rekord által használt képek, a megosztott könyvtárak és az ismeretlen fájltípusok megmaradnak. A megerősítés két percig érvényes. Ha a lista megváltozott, kérj új előnézetet. A többi eszközön frissítsd a katalógust.

## Összetevők

A program a LibVLCSharp és a LibVLCSharp.WPF 3.10.2 különálló könyvtárakat használja. Licencük LGPL-2.1-or-later. [Forráskód](https://code.videolan.org/videolan/LibVLCSharp/-/tree/3082c09ca955131c705fc4767fde03e9c4a14999) és [licenc](https://licenses.nuget.org/LGPL-2.1-or-later). A VLC külön telepítendő.

## Zenék és hangoskönyvek

A **Zenék** gombot a **Kedvencek** után találod. Kattints egy albumra, majd válassz egy számot. Az **Esc** visszavisz a borítókhoz, miközben szól a zene. A lejátszósávban hangoskönyvnél a sebesség, minden zenénél az elalváskapcsoló állítható. A hangoskönyv a **Folytatás** gombbal onnan megy tovább, ahol bármelyik eszközön abbahagytad. Ha visszalépsz a filmtárba, a zene leáll.

- Az **Albumok** és a **Hangoskönyvek** külön böngészhetők. A kereső az adott gyűjteményben előadóra, albumra, számcímre, műfajra és évre is keres, ékezet nélkül is.
- A hangoskönyveknél a **Minden kategória** gomb szűr. A kategória a könyv első fejezetének első műfaja, a vesszővel utána írt második műfaj egy gyűjtemény azon belül, például `Nyelvtanulás, Oxford Bookworms 1`. Az `Audiobook` nem számít kategóriának.
- Az album adatlapján a számok és időtartamuk mellett a rendelkezésre álló címkék és az első szám hangformátuma is látható. Indíthatod a teljes albumot, választhatsz kezdőszámot vagy kérhetsz véletlen sorrendet. A lejátszósávon szüneteltethetsz, számot válthatsz és beletekerhetsz a felvételbe.
- A **＋** gomb egy számot, a **Listához** gomb egy egész albumot ad a saját listádhoz. A **Listáim** nézetben új listát hozhatsz létre, átnevezheted, a nyilakkal átrendezheted, a mínusz gombbal pedig kivehetsz belőle számokat. A lista törlése érintetlenül hagyja a hangfájlokat.
- A lejátszási listák a Windows-fiók Filmora-előzményeiben maradnak. A fájlok áthelyezése vagy átnevezése után újra add hozzá őket a listákhoz.

A zenetárhoz külön beállított ReadyMedia 1.3.3 szükséges, amely az NMJ-köteten található `Music` könyvtárat indexeli. A `Music/Audiobooks/` alatti fájlok és az `Audiobook` műfajú számok hangoskönyvként jelennek meg. A szerver először a külön mentett nagy felbontású képet keresi, majd az NMJ albumborítóját, a mappa képét és a ReadyMedia borítóját. Hiányzó képnél hangjegyet látsz. Új fájlok indexelése után nyisd meg újra a Zenék nézetet. MP3, FLAC, M4A, Ogg és WAV fájlokat kínál a szerver. A formátumot a helyi VLC-nek kell támogatnia.
