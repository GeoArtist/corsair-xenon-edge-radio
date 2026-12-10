# Corsair XENEON EDGE — Internet Radio Widget

A standalone, zero-dependency **Corsair iCUE widget (`.icuewidget`)** for the **Corsair XENEON EDGE** touchscreen display featuring a full-spectrum real-time FFT audio equalizer with ghost trails, a seamless station logo switcher, and built-in volume control — no background services or companion apps required.

## Preview

### Playing (Live Full-Spectrum Equalizer)
![Internet Radio widget playing ESKA Olsztyn](docs/preview-playing.png)

### Station Picker Dropdown
![Station selector dropdown](docs/preview-dropdown.png)

### Idle / Off State
![Internet Radio widget off state](docs/preview-off.png)

## Features

- **100% Standalone (Zero Background Processes)** — Runs natively inside Corsair iCUE and plays audio directly through your active Windows playback device.
- **Liquid Glass Dashboard Aesthetic & iCUE Appearance Settings** — Designed to match modern dark Liquid Glass iCUE widgets (`#16191d` / `#22262b` surfaces, `#5ddd32` / `#30d158` green accents, `#ff453a` danger red, `#ffffff` secondary text). Customize Background Color, Card Color, Accent Color, Liquid Glass toggle, and Equalizer Style directly in iCUE's widget settings panel.
- **Seamless Station Logo Dropdown** — Tap the active station logo in the top-left corner directly to switch stations or turn the radio off. The station logo displays borderless when playing and framed cleanly when off.
- **Live "Now Playing" Display** — Shows the currently playing song title and artist centered in the top bar (using official APIs for ESKA Olsztyn, RMF FM, and Radio ZET, with schedule caching for instant station switching and automatic ICY fallback for custom Icecast streams).
- **Dual-Mode Live Audio Equalizer (Web Audio FFT)** — Choose between **Liquid Green** (translucent area-chart style green fill with a crisp bright top edge and trailing ghost shadow) or **Rainbow Spectrum** (green → yellow → orange → red → purple) right in iCUE settings.
- **Configurable Streams (`stations.json`)** — Add, edit, or replace radio stations in a single JSON config file. Running `build.ps1` automatically syncs the widget bundle and `manifest.json` URL permissions.

## Quick Start

### 1. Build the `.icuewidget` Package

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1
```

Outputs `dist/xeneon-edge-radio.icuewidget`.

### 2. Import into Corsair iCUE

1. Open **Corsair iCUE** → **XENEON EDGE** → **Widgets**.
2. Click **`+` (Import Widget)** and select `dist/xeneon-edge-radio.icuewidget` (or double-click it).
3. Approve the permissions (`speaker` and your configured radio stream domains).
4. Add **Internet Radio** to your XENEON EDGE layout.

## Customizing Stations (`stations.json`)

Edit `stations.json` at the repository root:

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
      ],
      "nowPlaying": {
        "type": "icy"
      }
    }
  ]
}
```

- Prefer **HTTPS MP3 (`audio/mpeg`)** streams for universal QtWebEngine codec support and **CORS-enabled** streams for real-time FFT visualization.
- Drop custom SVG/PNG logos (`216x56` aspect ratio recommended) into `widget/resources/` and reference them in `stations.json`.
- Re-run `.\build.ps1` and re-import `dist/xeneon-edge-radio.icuewidget` — allowed stream domains in `manifest.json` update automatically.

## Project Structure

```text
├── stations.json                # Single source of truth for stations & stream URLs
├── build.ps1                    # Syncs stations.json & packs dist/xeneon-edge-radio.icuewidget
├── docs/                        # Widget preview screenshots for README
├── widget/                      # Standalone iCUE widget source
│   ├── manifest.json            # Widget metadata & auto-synced permissions
│   ├── index.html               # Strict-XML header + widget markup
│   ├── styles/style.css         # Dark neon-green theme & responsive layout
│   ├── scripts/
│   │   ├── stations-config.js   # Auto-generated from stations.json by build.ps1
│   │   └── app.js               # Stream player, full-spectrum FFT equalizer & volume control
│   └── resources/               # Widget icon & station logo SVGs
└── README.md
```
