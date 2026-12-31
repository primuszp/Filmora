# Filmora · Samsung Tizen

**English** · [Magyar](README.hu.md) · [Project](../../README.md) · [User guide (HU)](../../docs/tizen/README.md) · [Tests](../../tests/tizen)

The TV app maps remote keys to catalogue navigation and uses Samsung AVPlay for video. Music playback and local playlists share an implementation with the browser client.

## Source map

| File | Responsibility |
| --- | --- |
| [app.js](app.js) | Remote control, focus, seasons and AVPlay |
| [index.html](index.html) | Screens, search and player elements |
| [screen.css](screen.css) | 1920 × 1080 layout, selection and paging |
| [config.xml](config.xml) | App identity, privileges and server placeholder |

## Build and test

Run the commands from the repository root. The build includes [shared JavaScript and CSS](../shared). Follow the [setup instructions](../../CONTRIBUTING.md) before the first build.

```powershell
npm.cmd run stage:tv
npm.cmd run test:tv
npm.cmd run build:tv
```

Staging writes `dist/Filmtar`. Tests simulate AVPlay in Edge against the configured development library. Building requires Tizen Studio and the Web CLI specified by the project. Signing is a separate step. See [the build guide](../../CONTRIBUTING.md) for a profile example.

## Smoke test

From the first poster row press Up, Left and OK to open search. In Music, move to page two, open an album and return. The same cover should remain selected.
