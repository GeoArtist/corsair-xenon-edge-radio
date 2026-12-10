# Corsair XENEON EDGE — Internet Radio Widget

A standalone **Corsair iCUE widget (`.icuewidget`)** for the **Corsair XENEON EDGE** touchscreen display featuring a real-time FFT audio equalizer with trailing ghost shadows, a seamless station logo switcher, live "Now Playing" track info, and Liquid Glass appearance controls — no background services or companion apps required.

Built with **TypeScript**, **Vite+ (`vp`)** (Rolldown bundler + Oxlint + Oxfmt), and **Fallow** static analysis.

## Preview

### Playing (Live Equalizer & Now Playing)
![Internet Radio widget playing ESKA Olsztyn](docs/preview-playing.png)

### Station Picker Dropdown
![Station selector dropdown](docs/preview-dropdown.png)

### Idle / Off State
![Internet Radio widget off state](docs/preview-off.png)

## Features

- **100% Standalone (Zero Background Processes)** — Compiles to a single classic IIFE bundle that runs natively inside Corsair iCUE and plays audio directly through your active Windows playback device.
- **Liquid Glass Dashboard Aesthetic & iCUE Appearance Settings** — Designed to match modern dark Liquid Glass iCUE widgets (`#000000` canvas, `#22262b` translucent card surface, `#5ddd32` / `#30d158` green accents, `#ff9f2e` amber OFF state, `#ff453a` mute/error red, `#ffffff` secondary text). Customize **Background Color**, **Card Color**, **Card Opacity (%)**, **Title Color**, **Liquid Glass Effect**, and **Equalizer Style** directly inside iCUE.
- **Seamless Station Logo Dropdown** — Tap the active station logo in the top-left corner directly to switch stations or turn the radio off. Displays borderless when a station is active and as a clean white-to-green `RADIO` Liquid Glass button matching `ON` when idle.
- **Live "Now Playing" Display** — Shows the current song title and artist centered in the top bar (ESKA Olsztyn via official Grupa ZPR Media API, RMF FM via RMFon, Radio ZET via Eurozet RDS, plus automatic ICY metadata fallback for custom Icecast streams).
- **Dual-Mode Live Audio Equalizer (Web Audio FFT)** — Switch between **Green to Red** (`#5ddd32` → `#facc15` → `#fb923c` → `#ff453a`) and **Liquid Green** (translucent area-chart style green fill) with subtle trailing ghost shadows and floating peak caps.
- **Configurable Streams (`stations.json`)** — Add, edit, or replace radio stations in a single JSON config file. Packaging automatically syncs `stations-config.js` and `manifest.json` URL permissions.

## Development & Build

### Prerequisites

- [Vite+ (`vp`)](https://viteplus.dev/) (manages Node.js, pnpm, Rolldown builds, Oxlint, and Oxfmt)

### 1. Install Dependencies

```powershell
vp install
```

### 2. Verify Code Quality & Build the `.icuewidget` Package

```powershell
vp run verify
```

This runs the full pipeline:
1. `vp check` — formatting (**Oxfmt**) and linting (**Oxlint**)
2. `tsc --noEmit` — strict **TypeScript** type checking
3. `vp test run` — unit tests (**Vitest** via Vite+)
4. `fallow dead-code` & `fallow dupes` — unused code, unused types/exports, circular dependency, and duplication checks (**Fallow**)
5. `vp build` + `scripts/package-widget.mjs` — bundles modular `src/` TypeScript (IIFE) and `src/styles/` CSS (Lightning CSS) and packages `dist/xeneon-edge-radio.icuewidget`

You can also run individual commands:

```powershell
vp check              # Format & lint check (Oxfmt + Oxlint)
vp check --fix        # Auto-format and auto-fix lint issues
vp run typecheck      # Strict TypeScript check
vp run test           # Run unit tests (vp test run)
vp run fallow         # Full Fallow health, dead-code & duplication summary
vp run package        # Build & package dist/xeneon-edge-radio.icuewidget
.\build.ps1           # PowerShell shortcut for `vp run package`
```

### 3. Import into Corsair iCUE

1. Open **Corsair iCUE** → **XENEON EDGE** → **Widgets**.
2. Click **`+` (Import Widget)** and select `dist/xeneon-edge-radio.icuewidget` (or double-click it).
3. Approve the permissions (`speaker` and your configured radio stream/metadata domains).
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
- Drop custom SVG/PNG logos (`216x56` aspect ratio recommended) into `src/resources/` and reference them in `stations.json`.
- Re-run `vp run package` (or `.\build.ps1`) and re-import `dist/xeneon-edge-radio.icuewidget` — allowed stream and metadata domains in `manifest.json` update automatically.

## Project Structure

```text
├── stations.json                # Single source of truth for stations, streams & metadata URLs
├── package.json                 # Vite+, TypeScript & Fallow scripts
├── vite.config.ts               # Vite+ IIFE build, Oxlint & Oxfmt configuration
├── tsconfig.json                # Strict TypeScript compiler configuration
├── .fallowrc.json               # Fallow dead-code & architecture rules
├── build.ps1                    # Convenience wrapper calling `vp run package`
├── scripts/
│   ├── package-widget.mjs       # Strict-XML validator, permission sync & widget packager
│   └── lib/zip.mjs              # Zero-dependency CRC32 & POSIX Deflate ZIP builder
├── src/
│   ├── main.ts                  # Slim composition root wiring domain & UI controllers
│   ├── demo.ts                  # Deterministic ?demo= visual preview mode
│   ├── storage.ts               # PersistedState localStorage reader/writer
│   ├── stations.ts              # Station list normalization & lookup
│   ├── types.ts                 # Strict TypeScript domain & ambient iCUE global types
│   ├── utils/math.ts            # Shared math utilities
│   ├── audio/player.ts          # Dual-<audio> stream player with CORS & URL failover
│   ├── equalizer/               # AudioFrequencyGraph, bar physics, cached-gradient renderer & facade
│   ├── metadata/                # NowPlayingController, Strategy providers & text/ad filters
│   ├── theme/                   # ThemeController & pure iCUE color/switch/combobox parsers
│   ├── ui/                      # DOM lookup, Popover API, station menu, status & volume views
│   ├── styles/                  # Modular native CSS (tokens, base, layout, buttons, popover, volume)
│   ├── template/
│   │   ├── index.html           # Strict-XML iCUE header + widget markup
│   │   └── manifest.json        # Widget metadata template (permissions auto-synced at build)
│   └── resources/               # Widget icon & station logo SVGs
├── tests/                       # Unit tests for pure parsers, metadata, stations & EQ physics
├── docs/                        # Widget preview screenshots for README
├── .specify/                    # GitHub Spec Kit constitution, templates & scripts
├── specs/                       # Spec-Driven Development specs, plan, data model, contracts & tasks
└── README.md
```
