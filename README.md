<img src="assets/icon.png" width="72" alt="Filmora">

# Filmora

**English** · [Magyar](README.hu.md)

**Applications** · [Tizen](apps/tizen/README.md) · [WPF](apps/wpf/README.md) · [Web](apps/web/README.md) · [Documentation](docs/README.md)

A home movie, TV and music library for the **Popcorn Hour A-210**. Filmora turns the existing Networked Media Jukebox (NMJ) database into a poster wall for browsers, Samsung TVs and Windows. Pick a season, play an episode and return to it later on the same device. Choose Hungarian or English on each device. The default is Hungarian. If you run a Plex Media Server at home, you can [connect it as a second source](#plex).

**Switch to English** in the web or Windows settings under *Felület nyelve*. On a Samsung TV, press Up from the top poster row, select the gear, choose **English** and press OK. This changes the interface independently of audio tracks and subtitles. See [localization](docs/Localization.md) for details and instructions for adding a language.

The A-210 serves the catalogue and streams original files to the phone, TV or PC for local decoding. In **Popcorn HDMI** mode the A-210 itself decodes the video for a directly connected TV. The development PC can stay off in either case.

## Screenshots

| Samsung TV | Windows |
| --- | --- |
| [![Samsung TV](docs/images/en/tv.jpg)](docs/images/en/tv.jpg) | [![Windows](docs/images/en/windows.jpg)](docs/images/en/windows.jpg) |
| **Browser** | **Music** |
| [![Browser](docs/images/en/web.jpg)](docs/images/en/web.jpg) | [![Music](docs/images/en/music.jpg)](docs/images/en/music.jpg) |
| **Series on the TV** | **Phone** |
| [![Series on the TV](docs/images/en/tv-series.jpg)](docs/images/en/tv-series.jpg) | <img src="docs/images/en/phone.jpg" width="48%" alt="Library on a phone"> <img src="docs/images/en/phone-series.jpg" width="48%" alt="Episodes on a phone"> |

*The titles and artwork are made up for these pictures.*

[Start here](#start) · [Install the server](#install) · [Playback](#play) · [Plex](#plex) · [Architecture](#architecture) · [HTTP API](#api) · [Build and test](#build) · [Public source](#public) · [Troubleshooting](#help)

<a id="start"></a>
## Which package do I need?

| Starting point | Next step |
| --- | --- |
| The A-210 already runs Filmora | Open `http://192.168.1.40:8095/` in a browser on the same network. Replace the sample address throughout this guide with your player's IPv4 address. |
| An A-210 with a working NMJ library | Use a built `Filmora-A210.zip`. It includes the server, web page, setup utility and unsigned TV template. Follow [installation](#install). |
| Samsung TV | Use the configured `Filmora/tizen` project and sign it locally for your TV. |
| Windows x64 | Extract all of `Filmora-Desktop-win-x64.zip` and run `Filmora.exe`. See [playback](#play) for prerequisites. |
| A Git checkout or source ZIP | Start with [building from source](#build). The source contains neither the MIPS executable nor a signed TV app. |

> **Trusted home networks only.** The server accepts HTTP requests from the same IPv4 /24 without passwords or TLS. Any device in that range that can reach it can request media. Keep it off guest networks and do not forward its ports to the Internet.

<a id="install"></a>
## Install the A-210 server

### 1. Prepare the library

Use a compatible A-210 with the original Linux environment, an existing `nmj_database/media.db` and media on the same drive. Filmora reads an NMJ index. Add or rescan films in NMJ first. Wait for indexing to finish and leave active database journals alone. Reserve a stable LAN address for the player because the TV project allows a specific host.

You need Python 3.10+ on the setup computer and administrator shell access on your own player for installation. An SMB share is enough for the initial library checks. It does not give you a shell.

### 2. Generate a local configuration

Extract the entire A-210 ZIP. Run this in the extracted directory in PowerShell.

```powershell
python -X utf8 setup.py --share "\\192.168.1.40\share"
```

The utility infers the IP from the share, checks the database schema and inspects relative paths such as `Video/Films/Example.mkv`. If several top-level folders appear, add `--video "Video"` to choose one. Each instance serves one video tree. Setup writes a new local `Filmora` directory and leaves the share unchanged.

Without SMB, run `python -X utf8 setup.py` and enter the IP. The default folder is `Video` and database validation is deferred to the player. Automatic discovery needs exactly one matching drive. To select a drive explicitly and write a separate configuration, use the actual mount point in place of this example.

```powershell
python -X utf8 setup.py --host 192.168.1.40 --root /opt/sybhttpd/localhost.drives/SATA_DISK --video Video --output Filmora2
```

The four LF-terminated lines of `server/filmora.conf` hold the host IP, drive root or `auto`, video folder and library ID. Keep the fourth line when upgrading the same library. Generate a different ID for a different collection to keep history separate.

### 3. Start the service

For a fresh install, copy all files from `Filmora/server` in binary mode into a new, administrator-owned `/persistfs/pch-jukebox` directory on the player. Preserve LF line endings. For an upgrade, stop the old service and back up the directory and configuration first. Never overwrite a running executable.

Run these commands in the **A-210 shell**. Check that the version command succeeds before enabling the service.

```sh
cd /persistfs/pch-jukebox || exit 1
chmod 755 . pch-jukebox start.sh
chmod 644 index.html avi-0822-*
chmod 600 filmora.conf
./pch-jukebox --version
touch enabled
./start.sh start
```

Look for `STARTED`, then check `server.log` for `READY` and try [the API checks](#api). The primary port is 8095. Port 80 is optional. Run `./start.sh stop` in that directory to stop the service. Setup does not install a boot task. Start it again after a reboot unless you already have a startup hook.

<a id="play"></a>
## Browse and play

**All clients.** Choose *All*, *Movies*, *Series* or *Favorites*. Combine a genre with an accent-insensitive title, genre or year search. Sort by title A–Z, recently added, newest year or highest rating. The heart applies to a whole title. On a series page, choose a season and then an episode. The watched control applies to that video. Reaching the end marks it watched. Closing early saves a resume point when sufficiently far from either end.

### Playback controls

Resume is automatic. **Start over** jumps to zero and plays, even from pause. It clears the previous resume point for that video only. Use the orange play/pause button or Space in the web and Windows players. Home starts over with focus on the video. The skip buttons move ten seconds and the timeline seeks to a specific point.

- **Web and Windows** support 0.75×, 1×, 1.25×, 1.5×, 1.75× and 2× when the decoder permits. New videos start at 1×.
- **Samsung** starts with play/pause selected. Press Left twice and OK for *Start over*, or Right twice and OK to cycle 1× → 2× → 4× → 1×. The adjacent buttons skip 30 seconds. AVPlay uses repeated seeks for fast playback over HTTP. Sound may drop out. A jump or restart restores 1×. If controls are hidden, press OK to reveal them first.
- **External VLC and the iOS system player** use their own controls. In Safari, use Filmora’s built-in player for the Filmora controls. If iOS reports no support for AVI or MKV, Filmora offers VLC immediately. You can still try playback in Safari. A compatible MP4 opens directly.

### Browser and iPhone

Bookmark the server URL. **Browser** plays the original HTTP stream in the browser. Under *Settings*, choose your audio and subtitle preferences. Filmora prefers Hungarian audio and forced Hungarian subtitles when the tracks can be identified and selected. You can change tracks or turn subtitles off. Browser support varies by container, codec and exposed tracks.

On iPhone or iPad, **VLC** passes the same network URL to the installed VLC app. Try it if the browser reports an unsupported format or offers VLC after 12 seconds without a playable frame. External playback has its own controls and does not report completion or position to Filmora. Mark the episode manually when finished.

### MKV playback on the web

Upgrade both the A-210 service and web page to 0.8.0 or later. Open Filmora on your LAN. On iPhone, tap **Browser** beside the film or episode. If Safari requires another gesture to start playback with sound, tap ▶. The development PC can stay off. No internet or HDMI connection is required.

The browser reads the necessary parts of the MKV from the Popcorn. The original remains intact. Choose from supported audio and subtitle tracks. The default is Hungarian audio and identifiable forced Hungarian subtitles. Resume positions stay in this browser.

The web bundle includes the experimental MKV module from [Shaka Player](https://github.com/shaka-project/shaka-player) 5.4.0 and its Apache 2.0 license. On iPhone this requires Safari 17.1 or later with Managed Media Source. Files need a Cues index and browser support for the encoded audio and video. AirPlay may be unavailable in this mode. If picture or sound is missing, use the separate **VLC** button.

### AVI and DTS audio on the web

Choose **Browser** to play legacy XviD, DivX 3 and DivX 5 videos. From version 0.9.0, Filmora loads [libav-wasm](https://github.com/banou26/libav-wasm) 0.8.22 from the Popcorn on demand. The first launch may take a few seconds. The browser requests the file index and the byte ranges needed for playback. It leaves the movie on disk unchanged.

The browser decodes AVI frames in software, which can increase battery use. It converts the soundtrack to AAC. When Shaka reports no usable MKV audio, Filmora also tries this conversion for tracks such as DTS while preserving the original video codec. High-resolution HEVC playback still depends on device support.

Use Filmora’s own fullscreen view. AVI frames are drawn on a canvas and cannot be sent through the system video player or AirPlay. On iPhone, use VLC if playback is slow or the browser lacks Media Source, WebAssembly or Worker support.

The public GitHub package installs offline by default. For legacy AVI and DTS playback, add `--with-decoder` to the setup command. The setup PC downloads libav-wasm 0.8.22 from npm once and verifies the archive and all four runtime files. Copy the entire generated server directory. Playback works offline. Locally built full ZIPs already include the decoder.

### Send video to a Samsung TV from the web app

Choose **Send to TV** next to a film or episode, then **Start** on the desired TV. The TV icon in the player also opens the list. Opening the list does not switch inputs. Starting playback may switch the TV input or trigger a permission prompt.

The TV requests the original file directly from the Popcorn over DLNA and starts at the beginning. No PC or phone relay is needed. Closing the panel leaves playback running. Open it again for the same video to pause (**Pause**), resume (**Resume**) or stop (**Stop**). Filmora will not replace another active DLNA video.

The TV handles codecs, audio tracks and subtitles. Browser position and track settings stay in the browser. If the file plays only in the browser, try **Browser** on an iPhone and use **Control Center → Screen Mirroring** with an AirPlay receiver. Keep the phone playing in this mode.

With both server and page at 0.10.0 or later, put an optional `samsung.conf` beside `pch-jukebox` on the A-210. Use UTF-8 without a BOM and one IPv4 address and name per line, for example `192.168.1.50 Living room`. A hardware (MAC) address also works in place of the IPv4 address, for example `AA:BB:CC:12:34:56 Living room`, and keeps working when the router assigns a new IP. The TV shows it on its network status page. Wired and Wi-Fi connections may differ. Configure up to four TVs in the same /24 as the player. Make the file readable by the service and writable only by the administrator. Reopen the picker to reload it. Keep this file out of source control.

The Samsung renderer must respond on TCP port 9197 and reach the Popcorn on port 8095. Use only on a trusted LAN. The controller does not authenticate users.

### Permanently delete a movie

On web, Samsung TV or Windows, open a movie and choose **Delete**. On TV press Up from the playback row, then Left from favourites. Scroll the preview with Up and Down. **Cancel** (cancel) has initial focus. Right and **OK** permanently remove the listed files and directories from the Popcorn and the corresponding movie records from NMJ. Refresh the catalogue on other devices.

Review the paths, including subtitles, artwork and nested folders. A movie can have several videos. Shared folders, other movies, shared artwork and unknown file types are retained. The preview expires after two minutes. Request a fresh preview if the list changed. There is no recycle bin. Series are excluded.

Deletion is off by default. For server 0.11.0, place a root-owned, mode 600 `delete.allow` next to the executable. List up to twelve trusted IPv4 addresses on the same /24, one per line. A MAC address also works, so the permission stays with the device when its IP changes. Restart the Filmora service to load changes. The nmt account (UID 1001) needs write access to the NMJ 2.0.0 database and media. Keep the file out of Git.

Local HTTP and IP filtering do not authenticate individuals. Anyone using an allowed device can delete movies. Use MAC or reserved IP addresses on a trusted LAN only. Both can be forged on the local network. Never expose the service to the internet. Stop playing the movie and let NMJ finish any scans before deleting.

### Pair a browser

1. Open Filmora in a regular browser tab on the phone. Choose **Settings → Delete and power permission → Request pairing**. Choosing **Delete** for the first time also opens this panel.
2. On the management computer open **Settings → Delete and power permission** in Filmora Web. Refresh the list if already open. Match the eight digits shown on both screens before pressing **Allow**. Requests expire after five minutes.
3. The phone picks up approval within seconds. Pairing never deletes a film. Check the preview and select **OK** to confirm each removal.

Pairing applies to one browser profile and the Popcorn host. The phone may change IP addresses and the management computer may stay off after approval. Revoke access on the management computer or in the paired browser. The cookie has a maximum age of one year. Clearing site data, switching browsers or losing the cookie requires pairing again. Revoke old entries on the management computer.

To enable this feature on 0.12.0 or later, put the management computer first in `delete.allow`, by MAC address or reserved IP. Create an empty `paired` directory beside the server executable owned by nmt (UID 1001) with mode 700 and restart the Filmora service. Keep the private `paired/devices` file out of Git and network shares. Paired browsers cannot approve other devices. Local HTTP traffic is unencrypted. Use only on a trusted LAN.

### Restart or turn off the Popcorn

Open **Settings**, choose **Restart Popcorn** or **Turn off Popcorn**, then confirm. On TV the gear icon opens the menu. Playback stops on every device. Filmora cannot turn the Popcorn on again.

<a id="plex"></a>
### Plex as a second source

Filmora can also list and play the movies and series of a Plex Media Server at home. Release 0.16.1 does not include this yet. Until the next release, [build from source](#build).

#### What you need

- A working Plex Media Server and its Plex account. The computer running it must be on, with the drive holding the files connected.
- The device running Filmora on the same home network. Connecting also needs Internet access.
- For the web client, update the Popcorn server and web page together.

#### Connect

1. Open the settings: the **Settings** button on the web, the gear at the top right on Windows, or the gear in the top menu on the TV.
2. Choose **Connect Plex**. A code appears and stays valid for about 15 minutes.
3. On a phone or computer, open [plex.tv/link](https://plex.tv/link), sign in to your Plex account and enter the code. Filmora never asks for or sees your password.
4. Wait until Filmora shows the number of available titles, then close the window.

Do this once on every TV, browser and Windows PC.

#### Use

- **Choose a source:** on the web and Windows, pick *All sources*, *Popcorn* or *Plex* in the menu above the list. On the TV, press OK on **Source** in the top menu to switch. Titles from Plex carry the word *Plex* below the poster.
- **Play:** open a title and start it as you would a Popcorn title. Filmora plays the original file without transcoding, so the device must support its format.
- **Titles in both places:** they are listed once and play from the Popcorn by default. Choose **Popcorn** or **Plex** on the title page. For a series, the buttons also show the number of episodes. On the TV, use the **Source** button at the top of the title page. Favorites, watched marks and resume points are shared.
- **Refreshing:** Filmora picks up titles that were added, changed or deleted in Plex when you return to the app or the list, and every five minutes while the list is open. To refresh at once, choose **Refresh list** in the settings, or press F5 on Windows.
- **Watched marks:** opening a title imports its watched marks and resume point from Plex. Filmora does not write back to Plex.
- **Limits:** Plex titles cannot be deleted from Filmora. Popcorn HDMI, external VLC and sending to a TV are not offered for them. Music in Plex is not shown.

#### Disconnect

Choose **Disconnect Plex** in the settings. This affects only that device, not the files in Plex or the Popcorn library. If you no longer have the device, remove the *Filmora* entry from the authorized devices of your Plex account. Each device stores its access key locally, so do not connect Plex on a shared computer.

#### If it does not work

| Symptom | What to do |
| --- | --- |
| The code has expired | Open **Connect Plex** again and enter the new code. |
| Plex is not available now | Turn on the computer running Plex and check that it is on the same network. Then refresh the list. |
| Plex cannot reach the files of the title | Connect the drive holding the files, then open the title again. |
| The account has no server | Sign in with the Plex account that owns the server. |
| The list appears but the movie does not start | Try the title on another device or in the Windows client. The device probably does not support the file format. |

### Theme and Popcorn status

**Settings** offers *Dark blue*, *Black* and *Light* themes. The choice applies at once and stays on that device. The same menu shows free disk space and uptime. Disk health and temperature appear when the Popcorn has a [recent disk report](docs/A210.md#a-popcorn-állapota).

These buttons use the same permission as deletion: addresses in `delete.allow` and paired browsers. In an unpaired browser the button opens pairing.

### Refresh ReadyMedia after a deletion

Web, Tizen and Windows share one removal worker. Once the NMJ transaction commits, the worker signals a pending DLNA refresh. The optional helper checks once per minute and batches requests. A refresh briefly restarts ReadyMedia, so the helper defers it while clients are connected or a scan is in progress. Reopen the folder if a player caches its listing.

This integration is disabled by default. It requires the custom A-210 controller described in [the installation guide](docs/A210.md). Enabling refresh grants no deletion rights.

### Popcorn HDMI

Connect the A-210 to a TV by HDMI and select that input. Open Filmora on your phone using the Popcorn's local IPv4 address. Tap **Popcorn HDMI** beside a film or episode. The factory player reads from disk and sends picture and sound to its own output. The phone acts as a remote. This mode cannot cast to a wireless TV or send decoded video to the phone.

- Pause, resume, restart, skip ±30 seconds or drag the timeline. Speed, audio and subtitle choices depend on what the player reports. Track numbers follow the device.
- Closing the remote leaves playback running. Tap **Popcorn HDMI** on the same episode to reconnect. Use **Stop** to stop. Filmora leaves other content playing and won't replace it. Mark watched items manually.
- Use web and server builds 0.7.0 or later. The browser needs access to the factory HTTP controls on port 8008. Keep this on a trusted LAN and never forward the port to the internet.

### Samsung Tizen

Use a Samsung TV compatible with the project's Tizen 6.5 target and AVPlay. Enable Developer Mode in Apps, set **Host PC IP** to the development computer's address, restart the TV and connect it in Tizen Studio. Import `Filmora/tizen` as a TV web project. Use Samsung Certificate Extension to create a local author certificate and a distributor certificate covering the TV's DUID. Sign and install from the IDE. When adding a second TV, include its DUID and sign again. Keep the same author identity and application ID for upgrades.

| Action | Remote control |
| --- | --- |
| Search from the first poster under *All* | Up → Left → OK, enter text and select *Results*. |
| Choose a genre from the same poster | Up → Left → Left → OK. |
| Change sort order | Select *Title A–Z* in the top menu. OK cycles through recently added, year, rating and title. Down returns to posters. |
| Select a season | Left or Right on the season tabs, then OK or Down for episodes. |
| Favourite or mark watched | Move up from the first play button, via the season tab if present, to the heart. On an episode, Right → OK toggles watched. |
| During playback | Up opens audio, Down opens subtitles. Select with arrows and OK. Back closes the menu or leaves playback. |

### Windows desktop

Install the **.NET 10 Desktop Runtime x64** and **VLC 3 x64** in its standard Windows location. Keep the extracted files together. Enter `192.168.1.40:8095` at first launch. The default port is 8095. WPF uses LibVLCSharp to play inside the application. Ctrl+F focuses search, F5 refreshes, Space pauses, F or F11 toggles full screen, Left/Right seeks ten seconds and Esc backs out.

## Music and audiobooks

Open **Music** after **Favorites** in the browser, on Samsung TVs or on Windows. On the TV, press Up from the first row of posters to reach the menu. Select an album with OK. On TV, use the arrows to navigate 12 covers or 8 tracks per page. Back restores your selection. Back returns to the album grid while music continues. Leaving the music section stops playback.

- Browse **Albums** and **Audiobooks** separately. Search the current collection by artist, album, track, genre or year. Accents are optional.
- Filter audiobooks with **All categories**. The category is the first genre of the first chapter. A second genre after a comma names a collection within it, such as `Language Learning, Oxford Bookworms 1`. `Audiobook` itself is not a category.
- Album details show available tags, track durations and the first track’s audio format. Play in order, shuffle or start at a track. The player bar supports pause, previous, next and seeking.
- Use **＋** beside a track or **Add to playlist** for an album. Open **My playlists** to create, rename or delete playlists. Use the arrows to reorder tracks and minus to remove an entry. Deleting a playlist leaves the original audio files intact.
- Each device stores its own lists. Use the same address and port in the browser. Clearing site data removes local playlists. Add tracks again if you move or rename their files.

Music requires a separately configured ReadyMedia 1.3.3 index for the `Music` directory on the NMJ drive. Files in `Music/Audiobooks/` or tagged with the genre `Audiobook` appear as audiobooks. Filmora checks for an optional local high-resolution cover, the original NMJ album poster, folder artwork and ReadyMedia artwork in that order. A music note appears if none is available. Reopen Music after indexing new files. The server offers MP3, FLAC, M4A, Ogg and WAV. Codec support depends on the browser, TV or VLC on Windows.

<a id="architecture"></a>
## Architecture

```mermaid
flowchart TB
  B["Browser · HTML video / VLC"] -->|HTTP| S["A-210 · pch-jukebox"]
  B -->|HTTP 8008| P["A-210 factory player · HDMI"]
  T["Samsung · AVPlay"] -->|HTTP| S
  W["Windows · WPF / LibVLC"] -->|HTTP| S
  S -->|SQLite| N["NMJ · media.db"]
  S -->|Read| M["Video, artwork and subtitles"]
```

### From the poster wall to the first frame

1. [start.sh](services/popcorn/start.sh) selects the configured drive or resolves a unique match. The [C service](services/popcorn/jukebox.c) drops root privileges to UID/GID 99 and limits concurrency to ten workers. Further requests wait for a free worker instead of being refused. This account needs read access to the library.
2. SQLite opens `nmj_database/media.db` with `SQLITE_OPEN_READONLY`. [catalog.sql](services/popcorn/catalog.sql) joins shows, videos, episodes and metadata using temporary in-memory structures. The service enables `query_only` after preparing the views. Stale entries without a readable, non-empty video are filtered out without deleting NMJ records.
3. Each client downloads a title list and filters it locally. Opening a title fetches details and available videos. A **title ID** identifies a movie or series. A **video ID** identifies the playable file, often one episode. Use the latter for playback, subtitles and resume state.
4. The service resolves IDs to paths under the allowed media tree using `openat` and `O_NOFOLLOW`. Clients send IDs to request specific files. Players can request byte ranges for seeking. No server-side transcoding takes place, so a readable file may still require a different player.

### Where state lives

Sort order belongs to a library, favourites and season selection to a title, watched state and position to a video. With [shared state](docs/A210.md#közös-állapot-bekapcsolása) enabled on the Popcorn, watched marks, resume points, favourites and audiobook bookmarks are the same on every device. The latest change wins. When the Popcorn is unreachable, a client records changes locally and sends them later. Playlists, selected season, sort order and theme stay on each device. Filmora never writes viewing history to NMJ.

- Web and Tizen use separate `localStorage` stores. Keys start with `filmora.v2.<library>.` or `filmora.v1.` for legacy catalogues. A browser also separates origins by protocol, host and port. Use the same bookmark. If storage is unavailable, state lasts only for the session.
- Windows keeps profiles by server and library in `%LOCALAPPDATA%\Filmora\history.json`. Only one copy of the app runs at a time, so this file has a single writer.
- Resume needs a seekable video with a known duration. Watch at least about five seconds and stop before the last three seconds. Finishing or manually changing watched status clears the saved position.

### Source map

| Location | Responsibility |
| --- | --- |
| [services/popcorn](services/popcorn) | Linux startup, HTTP worker processes, SQLite queries and file access |
| [apps/shared/catalog.js](apps/shared/catalog.js) | Normalisation, filtering, sorting and storage keys shared by JS clients |
| [apps/shared/net.js](apps/shared/net.js) | Requests of the JS clients with one retry, and the cover queue |
| [apps/shared/theme.css](apps/shared/theme.css) · [theme.js](apps/shared/theme.js) | Theme colours and switching, Popcorn status block. WPF keeps the same palette in [Theme.cs](apps/wpf/Theme.cs). |
| [apps/web](apps/web) · [apps/tizen](apps/tizen) | Browser controls and VLC handoff, TV focus navigation and AVPlay |
| [apps/wpf](apps/wpf) · [Filmora.slnx](Filmora.slnx) | WPF views, C# catalogue model, profiles and LibVLC playback |
| [tools](tools) · [assets](assets) | Packaging, setup, deployment, icon and artwork. [common.py](tools/common.py) embeds shared JS in both clients at build time. |
| [tests/tizen](tests/tizen) · [tests/web](tests/web) · [tests/wpf](tests/wpf) · [tests/shared](tests/shared) · [tests/server](tests/server) | Browser fixtures, desktop checks and server integration tests |

<a id="api"></a>
## HTTP API

Music endpoints · `GET /api/music`, `GET /audio/<id>`, `GET /album-art/<id>`

Use `GET` for content or `HEAD` for headers. The following PowerShell example checks the process and looks up a title without downloading video.

```powershell
$baseUrl = 'http://192.168.1.40:8095'
Invoke-RestMethod "$baseUrl/health"
$catalog = Invoke-RestMethod "$baseUrl/api/catalog"
$first = $catalog.titles | Select-Object -First 1
if ($first) {
    $detail = Invoke-RestMethod "$baseUrl/api/title/$($first.id)"
    $detail.videos | Select-Object id, season, episode, format, codec
}
```

| Path | Response |
| --- | --- |
| `/` or `/index.html` | Web interface and MKV player in one HTML document |
| `/avi-0822/{file}` | Four versioned JS and WebAssembly assets, loaded on demand |
| `/health` | Process liveness. Use the catalogue endpoint to check the database. |
| `/api/catalog` | `library` and `titles`. Type 1 is a movie, type 2 a series. `added` is the newest video's NMJ date. |
| `/api/title/{titleId}` | Synopsis, people and `videos` with IDs, season, episode, format, codec, `seconds`, `resolution` and availability |
| `/api/status` | Server `version`, `free` and `total` bytes, `uptime` in seconds. `healthy` and `celsius` appear with a disk report from the last seven days. |
| `/api/state?since={revision}` | Shared viewing state newer than `since`. `POST` with `X-Filmora-State: 1` stores changes. Returns `404` while shared state is off. |
| `/api/sync` | Result of the last **Find new videos** request |
| `/poster/{titleId}` · `/wallpaper/{titleId}` | Poster and background artwork |
| `/video/{videoId}` | Original file. Valid byte ranges receive `206 Partial Content`. |
| `/api/popcorn/{videoId}` | Validated local `path`. Requires `X-Filmora-Player: hdmi` or returns `403`. The header does not authenticate callers. |
| `/api/subtitles/{videoId}` | External subtitle options with ID, label, language and forced flag |
| `/subtitle/{videoId}/{index}` | Selected SRT or VTT sidecar delivered as WebVTT. Use the returned subtitle ID. |

Missing resources return `404`, unsupported methods `405`, invalid byte ranges `416` and database issues `503`. The page and artwork carry an `ETag`, so an unchanged copy costs only a `304`. Clients repeat a lost `GET` once and never repeat a command.

<a id="build"></a>
## Build and test from source

Run commands in PowerShell from the repository root. Start with Python 3.10+, Node.js 22.12+ with npm and an installed Edge browser for Puppeteer. The following setup preserves existing settings. Edit your local copy of [settings.example.json](settings.example.json) before targeting a device. `host` is the Popcorn, `tv` is the Samsung, `sdk` is the Tizen Studio directory and `zig` is the compiler command or path.

```powershell
if (!(Test-Path .local)) { New-Item -ItemType Directory .local }
if (!(Test-Path .local/settings.json)) { Copy-Item settings.example.json .local/settings.json }
npm.cmd ci --ignore-scripts
npm.cmd run build:web
npm.cmd run stage:tv
node tests/shared/portable.cjs
```

The last command uses a simulated catalogue. It requires no player or signing identity. Edit source files under `apps` and `services`. Generated files under `dist` are replaceable.

| Target | Build and deployment |
| --- | --- |
| Web | `npm.cmd run build:web` bundles `dist/web/index.html`. Serve it from the API origin. Opening it via `file://` will not provide a catalogue. |
| TV | `npm.cmd run stage:tv` prepares `dist/Filmtar`. The internal application ID is `PchFilmTV1.Filmtar`. Signing locally with `python -X utf8 tools/build_tv.py --profile MySamsungTV` requires your own profile, Tizen Studio and the checksum-verified `vendor/sdk-web-cli-2.5.107.zip`. Append `--install --launch` only to deploy to the configured TV. |
| Windows | Install .NET 10 SDK. Run `dotnet build Filmora.slnx -c Release` and `npm.cmd run build:desktop` for the separate desktop ZIP. The build script's `-Local` option adds private defaults to the local folder only. |
| A-210 | `npm.cmd run build:server` creates `dist/popcorn/pch-jukebox` for local use. It can embed the host and local SQL. It does not replace a running service. |
| Portable | `npm.cmd run build:portable` builds `dist/Filmora-A210.zip` with generic settings and an unsigned TV template. Run `npm.cmd run test:portable` on that ZIP. |

**Cross-compilation requirements.** Both server builds use Zig 0.15.2 for little-endian MIPS32r2, soft-float, glibc 2.8. Supply `vendor/sqlite3.h` and the matching precompiled `vendor/sqlite3-mips.o` separately. [build_server.py](tools/build_server.py) checks their SHA-256 values. A fresh clone alone cannot build these targets. The TV CLI archive is also external.

**Local overrides.** Optional `.local/catalog.sql` customises a local server build. `.local/artwork.json` maps title IDs to scene numbers 0–5. Keep these out of portable builds. [deploy_web.py](tools/deploy_web.py) compares by default. Applying a change with `--apply` requires local `ssh_alias` and `ssh_config` settings and a known copy in `.local/installed/web-current.html`. It checks the original, backs it up and verifies the replacement. Keep SSH private keys outside the repository.

| Check | Scope |
| --- | --- |
| `npm.cmd run test:desktop` | .NET 10 SDK, search, seasons, persistence and profile isolation |
| `npm.cmd run test:playback` | Edge and FFmpeg with libvpx, libx264, AAC, MPEG-4 and libmp3lame. Generated WebM, AVI and MKV clips, resume and completion |
| `npm run test:server` | Linux server suite, including isolated removal, rollback and ReadyMedia queue tests. No network player required. |
| `python3 tests/server/portable.py` | Linux as a regular user with a C compiler and SQLite development headers, HTTP, paths, ranges and subtitles |
| `npm.cmd run test:portable` | A freshly built A-210 ZIP, setup and two synthetic libraries |
| `npm.cmd test` · `npm.cmd run test:live` | Development library with specific IDs, or the deployed site's responsive layout. These require a live environment. |

Browser tests simulate TV APIs and mobile views. Verify real device decoding, track changes, Back and resume on the target hardware.

<a id="public"></a>
## Preparing a public source release

Keep private signing keys, certificates, passwords, Samsung profiles, device IDs and signed `.wgt` files outside version control. Back up the author identity securely and separately. Never publish the entire working directory. `.local`, `vendor` and `dist` may contain private configuration, binaries or logs. [The ignore rules](.gitignore) protect against ordinary accidental additions. They cannot remove already tracked files or previous revisions.

Before releasing, review the staged diff, tracked paths and full history, including author emails. The third command below should print nothing. After committing reviewed changes, export the committed tree into a **new** ZIP path. Inspect the archive before sharing and check redistribution rights for artwork and dependencies.

```powershell
git status --short
git diff --cached --check
git ls-files -ci --exclude-standard
git archive --format=zip --prefix=Filmora/ --output=../Filmora-source.zip 'HEAD^{tree}'
```

A tree archive omits Git history and untracked files. A push of the existing branch includes earlier commits. Use a separate, clean history if preserving contributor privacy requires it.

<a id="help"></a>
## Troubleshooting

| Symptom | First checks |
| --- | --- |
| Server unreachable | Check the IP, the explicit `http://` scheme, port 8095, subnet and `server.log`. Check startup after power loss. |
| Health responds but titles are missing | Check `/api/catalog`, the selected drive, the folder's spelling and case, relative NMJ paths and read permissions for UID 99. Wait for any NMJ update to finish. |
| Picture missing or only audio plays | Try VLC on iOS. The original container and codecs must be supported by the selected player. |
| History disappeared | Check browser origin, local storage, server address and the library ID retained on upgrade. |
| TV installation rejected | Verify the developer computer's address, TV connection, DUID, author identity and distributor profile. |

Further guides in Hungarian cover [installation](docs/A210.md), [desktop](docs/wpf/README.md), [controls](docs/Usage.md), [architecture](docs/Architecture.md), [the NMJ decision](docs/decisions/001-portable-nmj.md), [contributing](CONTRIBUTING.md) and [changes](CHANGELOG.md).

## License

Filmora is available under the [MIT License](LICENSE). Third-party components keep their own licenses.
