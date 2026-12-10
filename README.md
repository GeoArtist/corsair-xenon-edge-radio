# Corsair XENEON EDGE — Internet Radio Widget (v3)

An interactive **Corsair iCUE widget (`.icuewidget`)** for the **Corsair XENEON EDGE** touchscreen display featuring a full-spectrum real-time FFT audio equalizer, seamless station logo switcher, and bidirectional Windows playback device & volume mixer synchronization.

## Features

- **Seamless Station Logo Dropdown** — Tap the active station logo in the top-left corner directly (single icon, no chevron or double border) to switch stations or turn the radio off.
- **Full-Spectrum Live Audio Equalizer (Web Audio FFT)** — Amplitude-colored spectrum bars transitioning from **light blue → green → yellow → orange → red → purple** as bar height rises, paired with subtle peak-matching glow and peak-hold caps.
- **Bidirectional Windows Audio Device & Volume Sync** — Powered by the zero-dependency local Windows Core Audio bridge (`companion/audio-bridge.ps1`):
  - Lists all active Windows playback devices and stays synced with your currently active Windows default device.
  - Selecting a device in the widget switches your **active Windows default playback device** (`IPolicyConfig`), automatically routing radio audio to it.
  - Moving the volume slider or mute button adjusts the **real Windows volume** of that device, and changing volume in Windows updates the widget slider immediately.
- **Configurable Streams (`stations.json`)** — Add, edit, or replace radio stations in a single JSON config file. Running `build.ps1` automatically syncs the widget bundle and `manifest.json` URL permissions.
- **Clean Touch-Friendly Dark Neon UI** — Large desk-readable typography, refined subtle glow accents, zero unused iCUE sidebar settings, and an error-only alert overlay.

## Quick Start

### 1. Build the `.icuewidget` Package

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1
```

Outputs `dist/xeneon-edge-radio.icuewidget`.

### 2. Start & Enable Windows Audio Bridge (Required for Windows Device & Volume Sync)

iCUE widgets run inside a sandboxed QtWebEngine browser that cannot directly control Windows Core Audio. Run the one-click startup installer (or start it manually):

```powershell
# Install to Windows Startup and start immediately in background:
powershell -NoProfile -ExecutionPolicy Bypass -File .\companion\install-autostart.ps1

# Or run once manually:
.\companion\start-audio-bridge.bat
```

- Uses only built-in Windows PowerShell + .NET Core Audio COM interop (no Python, Node.js, or external dependencies).
- Listens locally on `http://127.0.0.1:47821` and `http://localhost:47821`.
- When running, a **`WIN`** badge appears in the widget's device selector and all Windows playback devices + volumes synchronize bidirectionally.

### 3. Import into Corsair iCUE

1. Open **Corsair iCUE** → **XENEON EDGE** → **Widgets**.
2. Click **`+` (Import Widget)** and select `dist/xeneon-edge-radio.icuewidget` (or double-click it).
3. Approve the permissions (`speaker`, `127.0.0.1:47821` / `localhost:47821`, and your radio stream domains).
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
      ]
    }
  ]
}
```

- Prefer **HTTPS MP3 (`audio/mpeg`)** streams for universal QtWebEngine codec support and **CORS-enabled** streams for real-time FFT visualization.
- Drop custom SVG/PNG logos (`180x56` aspect ratio recommended) into `widget/resources/` and reference them in `stations.json`.
- Re-run `.\build.ps1` and re-import `dist/xeneon-edge-radio.icuewidget` — allowed stream domains in `manifest.json` update automatically.

## Project Structure

```text
├── stations.json                   # Single source of truth for stations & stream URLs
├── build.ps1                       # Syncs stations.json & packs dist/xeneon-edge-radio.icuewidget
├── widget/                         # iCUE widget source (v3.0.0)
│   ├── manifest.json               # Widget metadata & auto-synced permissions
│   ├── index.html                  # Strict-XML header + widget markup
│   ├── styles/style.css            # Dark neon-green theme with refined subtle glow
│   ├── scripts/
│   │   ├── stations-config.js      # Auto-generated from stations.json by build.ps1
│   │   └── app.js                  # Stream player, full-spectrum FFT EQ & bridge client
│   └── resources/                  # Widget icon & station logo SVGs
├── companion/                      # Zero-dependency Windows Core Audio bridge (port 47821)
│   ├── audio-bridge.ps1
│   ├── start-audio-bridge.bat
│   └── install-autostart.ps1
└── README.md
```
