# Corsair XENEON EDGE — Internet Radio Widget

An interactive **Corsair iCUE widget (`.icuewidget`)** for the **Corsair XENEON EDGE** touchscreen display featuring a real-time FFT audio equalizer, station logo switcher, audio output device selector, and optional bidirectional Windows volume mixer synchronization.

## Features

- **Station Logo Dropdown** — Tap the active station logo in the top-left corner to switch between stations or turn the radio off.
- **Live Audio Equalizer (Web Audio FFT)** — Full-width spectrum analyzer with neon-green gradient bars, glow, and peak-hold indicators reacting in real time to the audio stream.
- **Configurable Streams (`stations.json`)** — Add, edit, or replace radio stations in a single JSON config file. Running `build.ps1` automatically syncs the widget bundle, iCUE settings dropdown, and `manifest.json` URL permissions.
- **Audio Output Device & Windows Volume Sync** — Defaults to your active Windows playback device. With the optional zero-dependency Windows Core Audio bridge running, you can pick any Windows playback device and keep the volume slider and mute button bidirectionally synced with Windows. Without the bridge, the widget works standalone out of the box.
- **Touch-Friendly Dark Neon UI** — Large, legible typography designed for desk-distance viewing on the 14.5" XENEON EDGE, smooth hover/press feedback, and an error-only alert banner (hidden during normal operation).

## Quick Start

### 1. Build the `.icuewidget` Package

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1
```

This syncs `stations.json` into the widget and builds:
`dist/xeneon-edge-radio.icuewidget`

### 2. Import into Corsair iCUE

1. Open **Corsair iCUE** → **XENEON EDGE** → **Widgets**.
2. Click **`+` (Import Widget)** and select `dist/xeneon-edge-radio.icuewidget` (or double-click the file).
3. Approve the requested permissions (`speaker`, `127.0.0.1:47821` for the optional Windows audio bridge, and the radio stream domains).
4. Add the **Internet Radio** widget to your XENEON EDGE layout.

### 3. Enable Windows Audio Device & Volume Sync (Optional)

Because iCUE widgets run inside a browser sandbox (QtWebEngine), they cannot directly access the Windows Core Audio mixer. To enable bidirectional Windows volume sync and full Windows playback device listing, start the included zero-dependency PowerShell bridge:

```powershell
.\companion\start-audio-bridge.bat
```

- Runs silently in the background on `http://127.0.0.1:47821`.
- Uses only built-in Windows PowerShell + .NET Core Audio COM interop (no Python, Node.js, or external packages required).
- When active, a neon **`WIN`** badge appears on the device selector and moving either the widget slider or Windows volume keeps both in sync.
- To start it automatically with Windows, place a shortcut to `companion\start-audio-bridge.bat` in `shell:startup`.

## Customizing Stations (`stations.json`)

Edit `stations.json` at the repository root to add or change stations:

```json
{
  "stations": [
    {
      "id": "my-station",
      "name": "My Radio Station",
      "meta": "MP3 128k",
      "logo": "resources/logo-off.svg",
      "streams": [
        "https://primary.example.com/live.mp3",
        "https://backup.example.com/live.mp3"
      ]
    }
  ]
}
```

- **Stream format:** Prefer **HTTPS MP3 (`audio/mpeg`)** streams for universal QtWebEngine/Chromium codec support and **CORS-enabled** endpoints for real-time FFT equalizer data (non-CORS streams still play safely via an automatic fallback).
- **Logos:** Drop custom SVG or PNG logos (recommended `180x56` aspect ratio) into `widget/resources/` and reference them in `stations.json`.
- After editing `stations.json`, re-run `.\build.ps1` and re-import `dist/xeneon-edge-radio.icuewidget` into iCUE — stream domains in `manifest.json` and dropdown options in `index.html` are updated automatically.

## Project Structure

```text
├── stations.json                # Single source of truth for stations & stream URLs
├── build.ps1                    # Syncs stations.json & packs dist/xeneon-edge-radio.icuewidget
├── widget/                      # iCUE widget source
│   ├── manifest.json            # Widget metadata & permissions (auto-synced domains)
│   ├── index.html               # Strict-XML header + widget markup
│   ├── styles/style.css         # Dark neon-green theme & responsive layout
│   ├── scripts/
│   │   ├── stations-config.js   # Auto-generated from stations.json by build.ps1
│   │   └── app.js               # Stream player, FFT equalizer & audio bridge client
│   └── resources/               # Widget icon & station logo SVGs
├── companion/                   # Optional Windows Core Audio bridge (127.0.0.1:47821)
│   ├── audio-bridge.ps1
│   └── start-audio-bridge.bat
└── README.md
```
