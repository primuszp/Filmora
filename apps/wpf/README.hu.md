# Filmora · Windows · WPF

[English](README.md) · **Magyar** · [Projekt](../../README.hu.md) · [Használat](../../docs/wpf/README.md) · [Tesztek](../../tests/wpf)

A natív Windows-kliens a közös HTTP API-ról tölti be a filmeket és a zenéket. A lejátszáshoz a helyben telepített VLC-t használja. A felhasználói profil a `%LOCALAPPDATA%\Filmora` könyvtárban marad.

## Forrásfájlok

| Fájl | Feladat |
| --- | --- |
| [Filmora.csproj](Filmora.csproj) | A .NET 10-es alkalmazás és a LibVLCSharp függőségei |
| [App.xaml](App.xaml) | Sablonok, gombok és fókusz |
| [Theme.cs](Theme.cs) | A három paletta, a [theme.css](../shared/theme.css) színeivel |
| [App.xaml.cs](App.xaml.cs) | Egyetlen futó példány |
| [Catalog.cs](Catalog.cs) | HTTP-kliens egy ismétléssel, katalógus, helyi előzmények és közös állapot |
| [MainWindow.xaml](MainWindow.xaml) | A filmtár, az adatlap és a beállítások |
| [PlayerWindow.xaml.cs](PlayerWindow.xaml.cs) | LibVLC, hangsávok, feliratok és folytatás |
| [MusicView.xaml.cs](MusicView.xaml.cs) | Albumok, hangoskönyvek, listák és lejátszósáv |

## Fordítás és ellenőrzés

A parancsokat a repó gyökeréből futtasd.

```powershell
dotnet build Filmora.slnx -c Release
npm.cmd run test:desktop
npm.cmd run build:desktop
```

A [megoldás](../../Filmora.slnx) a klienst és az ellenőrző projektet is betölti. A fordításhoz Windows x64 és .NET 10 SDK kell. A lejátszáshoz telepítsd a VLC 3 x64-et. A `tools/build_desktop.ps1` készíti a `dist/desktop/Filmora.exe` programot és a `dist/Filmora-Desktop-win-x64.zip` csomagot.

## Gyors próba

A Ctrl+F billentyűkkel keress ékezet nélkül, majd nyiss meg egy sorozatot. Ellenőrizd az évadváltást és a visszatérést. A Zenék nézetben a lejátszósáv az ablak alján maradjon görgetés közben.
