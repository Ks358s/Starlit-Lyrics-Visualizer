# ✦ Starlit

**Synced lyrics and audio-reactive visuals for whatever you're playing on Windows.**

Starlit watches the song playing in Apple Music, Spotify, your browser or any other app that shows up in
Windows' media controls, fetches time-synced lyrics for it, and animates them to the music: words light up
as they're sung and the visuals pulse with the bass.

## Install (Windows 10/11)

1. Go to the [**Releases**](../../releases/latest) page.
2. Download `Starlit_<version>_x64-setup.exe` and run it. No admin rights needed.
3. Play a song in any music app. Starlit picks it up automatically.

> **"Windows protected your PC"?** The app isn't code-signed yet, so SmartScreen warns about it.
> Click **More info → Run anyway**.

## Lyric styles

Switch styles with the **Effect** button in the bottom bar, the tray icon menu, or the customizer.

| Style        | What it looks like                                                       |
| ------------ | ------------------------------------------------------------------------ |
| **Starry**   | Each line becomes a constellation (real ones like Orion and the Big Dipper, or random new ones); a reticle jumps from word to word |
| **Fisheye**  | A 3D lens-distorted lyric scroll                                         |
| **Kinetic**  | Big bouncing words that light up as they're sung                         |
| **Halo**     | Album art in a ring that reacts to the spectrum                          |
| **Terminal** | Retro hacker console that types the lyrics out                           |
| **Karaoke**  | Classic word-by-word colour fill, with the previous and next lines dimmed |
| **Scroll**   | The full lyric sheet, scrolling so the current line stays centred        |
| **Poster**   | Words pop in one by one in mixed sizes and weights, like a type poster  |
| **Zoom**     | The current line fills the whole screen and zooms toward you; the old one flies past |

**Hindi and Punjabi lyrics** written in Devanagari or Gurmukhi are shown in Hinglish (Roman letters,
e.g. *"main tera dil"*) by default. To see the original script, open **⚙ Settings → Lyrics** and pick **Native**.
This works offline and is rule-based, so the occasional word may be spelled differently from how you'd type it.

The control bar has the everyday options: effect, background (black, white, cosmos, blurred album
art), font and accent colour. Everything else (alignment, glow, background stars, edge pulse, lyric
script, sync offset, version info) is in **⚙ Settings** (or press `S`). Your choices are remembered
between launches.

## Features

- Works with any media app Windows can see (Apple Music, Spotify, Chrome, Edge, VLC…)
- Live audio analysis (bass / mid / treble, beats and note onsets) from your speakers, no microphone
- Word-level timing: exact when the lyrics have it, estimated by syllables when they don't
  (the singing speed is measured per song, so rap and fast Hindi/Punjabi verses keep up)
- **Lyric offset** (−/+ 0.25 s) if lyrics run early or late
- **Wallpaper mode**: puts the visualizer behind your desktop icons
- **Lock view**: a big clock with the lyrics underneath, for a second screen
- Always on top, full screen (F11), tray icon
- **Start with Windows** (⚙ Settings → App, or the tray menu): opens quietly in the tray
- Closing the window keeps Starlit in the tray; right-click the tray icon → **Quit** to exit

## Keyboard

| Key           | Action                       |
| ------------- | ---------------------------- |
| `F11`         | Toggle full screen           |
| `S`           | Open settings                |
| `Esc`         | Close settings / leave full screen |
| Move the mouse | Show the controls (they auto-hide) |

## Build from source

You need:

- [Node.js](https://nodejs.org/) 20 or newer
- [Rust](https://rustup.rs/) (stable)
- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with the
  "Desktop development with C++" workload
- WebView2 (already on Windows 11; on Windows 10 get it from
  [Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/))

Then:

```powershell
git clone https://github.com/<your-username>/starlit.git
cd starlit
npm install
npm run app          # run the app in development mode
npm run app:build    # build the installer into src-tauri/target/release/bundle/
```

The first Rust build takes a few minutes; later ones are quick.

**Just want to tweak the visuals?** Run `npm run dev` and open <http://localhost:1420> in a browser.
Outside the app there's no real music, so a demo track with sample lyrics and a fake beat plays instead.

## How it works

```
Windows media session (SMTC) ──► title, artist, position ─┐
WASAPI loopback ─► FFT ─► bass/mid/treble, beats, onsets ─┤──► Tauri events ──► StarryEngine (Three.js + DOM/SVG)
LRCLIB API ─► synced LRC lyrics ──────────────────────────┘
```

- `src-tauri/src/media.rs` reads the current track from Windows media controls
- `src-tauri/src/audio.rs` captures system audio and runs the spectrum / beat / onset analysis
- `src-tauri/src/lyrics.rs` looks the song up on LRCLIB
- `src/main.js` keeps a smooth playback clock and picks the active line and word
- `src/visualizer/StarryEngine.js` draws every lyric style

## Releasing a new version

1. Bump the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.
2. Push a tag: `git tag v1.0.1` then `git push origin v1.0.1`.
3. GitHub Actions builds the installer and creates a **draft** release. Check it and press Publish.

## Credits

- Lyrics from [LRCLIB](https://lrclib.net), a free community lyrics database. Lyrics belong to their
  respective rights holders.
- Built with [Tauri](https://tauri.app), [Three.js](https://threejs.org) and [Vite](https://vitejs.dev).
