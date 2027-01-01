# Filmora · Windows · WPF

**English** · [Magyar](README.hu.md) · [Project](../../README.md) · [User guide (HU)](../../docs/wpf/README.md) · [Tests](../../tests/wpf)

The native Windows client uses the shared HTTP API for films and music. Playback uses the local VLC installation. The user profile stays in `%LOCALAPPDATA%\Filmora`.

## Source map

| File | Responsibility |
| --- | --- |
| [Filmora.csproj](Filmora.csproj) | .NET 10 application and LibVLCSharp dependencies |
| [App.xaml](App.xaml) | Templates, buttons and focus |
| [Theme.cs](Theme.cs) | The three palettes, same colours as [theme.css](../shared/theme.css) |
| [App.xaml.cs](App.xaml.cs) | Single running copy |
| [Catalog.cs](Catalog.cs) | HTTP client with one retry, catalogue, local history and shared state |
| [MainWindow.xaml](MainWindow.xaml) | Library, details and settings |
| [PlayerWindow.xaml.cs](PlayerWindow.xaml.cs) | LibVLC, audio tracks, subtitles and resume |
| [MusicView.xaml.cs](MusicView.xaml.cs) | Albums, audiobooks, playlists and transport controls |

## Build and test

Run the commands from the repository root.

```powershell
dotnet build Filmora.slnx -c Release
npm.cmd run test:desktop
npm.cmd run build:desktop
```

The [solution](../../Filmora.slnx) includes both the app and its checks. Build with Windows x64 and the .NET 10 SDK. Playback requires VLC 3 x64. `tools/build_desktop.ps1` writes `dist/desktop/Filmora.exe` and `dist/Filmora-Desktop-win-x64.zip`.

## Smoke test

Use Ctrl+F to search without accents. Open a series and check season selection and return navigation. In Music the player bar should remain visible while scrolling.
