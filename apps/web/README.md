# Filmora · Web

**English** · [Magyar](README.hu.md) · [Project](../../README.md) · [User guide (HU)](../../docs/web/README.md) · [Tests](../../tests/web)

The Popcorn serves the interface to desktop and mobile browsers. Favorites, viewing history and playlists stay in browser storage, scoped to the site origin and library. With shared state enabled on the Popcorn, everything except playlists is the same on every device.

## Source map

| File | Responsibility |
| --- | --- |
| [index.html](index.html) | Header, categories, details and playback controls |
| [screen.css](screen.css) | Mobile and desktop layout |
| [app.js](app.js) | Search, local state, video and VLC handoff |
| [mkv.js](mkv.js) | Browser-side Matroska processing |
| [avi.js](avi.js) | AVI and supplemental audio decoding |
| [message-id.js](message-id.js) | Worker message identifiers for LAN HTTP |
| [popcorn.js](popcorn.js) | Popcorn HDMI playback controls |
| [samsung.js](samsung.js) | Playback handoff to a supported Samsung TV |
| [devices.js](devices.js) | Browser pairing and revocation |

## Build and test

Run the commands from the repository root. The build includes [shared JavaScript and CSS](../shared). Follow the [setup instructions](../../CONTRIBUTING.md) before the first build.

```powershell
npm.cmd run build:web
npm.cmd run test:web
npm.cmd run test:playback
```

`tools/build_web.py` bundles the HTML, CSS and JavaScript. `dist/web` contains the resulting page and decoder assets. UI tests use the configured development catalogue. Playback tests generate short local fixtures with FFmpeg.

## Smoke test

At widths of 320 and 390 pixels, check that all five categories fit on one row. Open an album, skip forward and back, pause and resume. Each button should show one icon.
