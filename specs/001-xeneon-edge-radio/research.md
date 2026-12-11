# Research & Architectural Decisions: Corsair XENEON EDGE Internet Radio Widget

**Feature**: `001-xeneon-edge-radio` | **Date**: 2026-12-10

## 1. Radio Stream Sources (Direct Broadcaster CDNs vs. Aggregator Pages)

- **Decision**: Use direct HTTPS MP3 (`audio/mpeg`, 128 kbps) broadcaster CDN streams configured in `stations.json`, with ordered multi-URL failover per station.
- **Rationale**:
  - `radio-polska.pl` cannot be embedded or scraped cleanly: it sets `X-Frame-Options: SAMEORIGIN`, encrypts stream lists (`streams-json` cipher/IV), and injects Google AdSense vignettes.
  - Direct HTTPS MP3 streams play natively inside QtWebEngine/Chromium without codec licensing issues and support CORS headers (`Access-Control-Allow-Origin`) required by Web Audio `AnalyserNode`.
- **Verified Station Endpoints**:
  - **ESKA Olsztyn (89.9 FM)**: `https://ic1.smcdn.pl/2110-1.mp3`, `ic2.smcdn.pl/2110-1.mp3`, `waw.ic.smcdn.pl/2110-1.mp3` (confirmed `2110-1.mp3` = Olsztyn `89.9 FM`, `128 kbps`, `48 kHz`; `2050-1.mp3` was rejected as wrong regional feed).
  - **RMF FM (95.3 FM)**: `https://rs6-krk2.rmfstream.pl/rmf_fm`, `rs201-krk-cyfronet.rmfstream.pl/rmf_fm`, `rs202-krk-cyfronet.rmfstream.pl/rmf_fm`.
  - **Radio ZET (105.7 FM)**: `https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO_ZET.mp3`, `zt01.cdn.eurozet.pl/zet-net.mp3`, `zt02.cdn.eurozet.pl/zet-net.mp3`.

## 2. Live "Now Playing" Metadata Sources

- **Decision**: Poll verified CORS-enabled per-station metadata endpoints every 15 seconds with an 8-second `AbortController` timeout, 25-second per-station cache, and automatic ICY fallback for custom Icecast stations.
- **Rationale & Rejected Alternatives**:
  - **ESKA Olsztyn**:
    - *Rejected*: Icecast ICY `StreamTitle` on `ic1.smcdn.pl/2110-1.mp3` returns empty `''` during songs (only sends `REKLAMA` during ads).
    - *Rejected*: `www.eska.pl/api/mobile/station/2110/now_playing/` restricts `Access-Control-Allow-Origin` to `https://player.eska.pl` (blocked in browser/QtWebEngine).
    - *Rejected*: Public CORS proxies (`api.allorigins.win`) suffered frequent > 10 s timeouts and HTTP 408/502 errors.
    - *Rejected*: `scraper2.onlineradiobox.com/pl.radioeska` lagged 10–15 minutes behind broadcast and skipped songs.
    - *Selected*: Official Grupa ZPR Media endpoint discovered in `radioPlayer.js`: `https://front-api.grupazprmedia.pl/music/v2/now_playing/2110/` (~35 ms latency, HTTP 200, `Access-Control-Allow-Origin: *`, live `current.name` + `current.artists[]`, returns `current: null` during commercial breaks).
  - **RMF FM**: `https://www.rmfon.pl/stacje/playlista_5.json.txt` (`Access-Control-Allow-Origin: *`, active song entry has `order === 0` with `title` and `author`).
  - **Radio ZET**: `https://rds.eurozet.pl/reader/var/radiozet.json` (`Access-Control-Allow-Origin: *`, JSONP `rdsData({...})` parsed safely without `eval`, yielding `now.title` and `now.artist`).

## 3. Standalone Audio vs. Windows OS Device/Volume Bridge

- **Decision**: Keep the widget 100% standalone with self-contained HTMLMediaElement volume (`0–100%`) and mute control playing through Windows' active default output device.
- **Rationale**:
  - Browsers and QtWebEngine cannot enumerate or switch the OS-wide Windows default audio endpoint or synchronize the Windows Master Volume mixer without an external elevated/background native process.
  - A PowerShell `TcpListener` localhost bridge was prototyped and explicitly rejected by the user to avoid running extra background processes alongside iCUE.

## 4. Dual `<audio>` Strategy for Web Audio API FFT

- **Decision**: Maintain two `<audio>` elements: `#radioAudio` (`crossorigin="anonymous"`, permanently attached to `AudioContext` → `MediaElementAudioSourceNode` → `AnalyserNode` → `destination`) and `#radioAudioFallback` (unattached, no `crossorigin` attribute).
- **Rationale**:
  - In Chromium/QtWebEngine, if an `<audio>` element connected to `AudioContext` loads a stream lacking CORS headers, Web Audio outputs **complete silence** (security tainting).
  - By attempting `#radioAudio` first and failing over to `#radioAudioFallback` on CORS error/timeout, CORS streams deliver true FFT visualization while non-CORS custom streams remain 100% audible with graceful synthetic equalizer animation.

## 5. Corsair iCUE Widget Host Quirks & Workarounds

- **Strict XML `<head>`**: iCUE parses `index.html` up to `</head>` as strict XML; `scripts/package-widget.mjs` enforces uppercase `<!DOCTYPE html>` and self-closed `<meta />` / `<link />`, and `vite.config.ts` excludes `src/template/index.html` from Oxfmt so self-closing slashes are never stripped.
- **Local `file://` Origin & Classic IIFE**: ES Modules (`<script type="module">`) fail CORS checks on local disk in QtWebEngine; `vite.config.ts` builds `src/main.ts` as an IIFE (`formats: ['iife']`, `fileName: () => 'scripts/app.js'`).
- **iCUE Property Injection (`x-icue-property`)**: iCUE may emit `window.icueEvents`, attach properties to `window`, or inject top-level lexical bindings (`let`/`var`), and may pass Qt `#AARRGGBB` hex colors or numeric combobox indices (`0`/`1`). `ThemeController` binds `icueEvents`, polls every 500 ms, reads both `window[name]` and bare `typeof <ident>`, and normalizes all value formats.
- **Popover Alignment Under `:active` Scale**: Measuring `trigger.getBoundingClientRect()` during a click captured a ~3–4 px horizontal shift caused by `.logo-trigger:active { scale: 0.97 }`. Measuring the untransformed `.picker-wrap` parent fixes alignment to pixel precision.
- **Outer Border Clipping**: Adding `body { padding: 5px; }` prevents iCUE's Dashboard LCD viewport mask from clipping the right and bottom 2 px widget card borders.

## 6. Build Toolchain & Static Analysis (Vite+ + TypeScript + Fallow)

- **Decision**: Adopt **Vite+ (`vp`)** (Rolldown bundler + Oxlint + Oxfmt), strict **TypeScript 5.8**, and **Fallow 3.x** (`dead-code` + `dupes` + `health`).
- **Rationale**:
  - Single fast toolchain (`vp run verify` completes all 6 stages in ~1 second).
  - Oxlint + Oxfmt cover syntax, style, and formatting (`0` warnings); `tsc --noEmit` enforces strict type safety; Fallow catches unused files, unused exports/types, unused dependencies, circular imports, and code duplication (`0` issues, `0%` dupes, MI `90.3`).
  - Zero-dependency Node.js packager (`scripts/package-widget.mjs`) uses `node:zlib` (`deflateRawSync`) + CRC32 to generate spec-compliant POSIX-slash `.icuewidget` ZIP archives identically on Windows, macOS, and Linux.
