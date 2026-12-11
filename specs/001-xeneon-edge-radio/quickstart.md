# Quickstart: Corsair XENEON EDGE Internet Radio Widget

**Feature**: `001-xeneon-edge-radio` | **Date**: 2026-12-10

## 1. Prerequisites

- Windows 10/11 with **Corsair iCUE** (and Corsair XENEON EDGE)
- [Vite+ (`vp`)](https://viteplus.dev/) installed globally (manages Node.js 22+, pnpm, Rolldown, Oxlint, Oxfmt)
- Optional: Microsoft Edge for automated headless visual screenshot capture

## 2. Install Dependencies

```powershell
vp install
```

## 3. Run Full Quality Gate & Package Build

```powershell
vp run verify
```

Expected passing stages (7/7):
1. `vp check` — Oxfmt formatting + Oxlint linting (0 warnings, 0 errors)
2. `tsc --noEmit` — strict TypeScript type check
3. `vp test run` — Vitest unit tests for pure parsers, metadata, stations & equalizer physics
4. `fallow dead-code` — 0 unused files, exports, types, dependencies, or cycles
5. `fallow dupes --threshold 1` — 0% code duplication
6. `vp build` — compiles `src/main.ts` → `dist/widget/scripts/app.js` (classic IIFE) and bundles `src/styles/main.css` via Lightning CSS
7. `node scripts/package-widget.mjs` — validates strict XML `<head>`, syncs `stations.json`, and creates `dist/xeneon-edge-radio.icuewidget`

Shortcut for build + package only:

```powershell
.\build.ps1
```

## 4. Import into Corsair iCUE

1. Open **Corsair iCUE** → **XENEON EDGE** → **Widgets**.
2. Click **`+` (Import Widget)** and select `dist/xeneon-edge-radio.icuewidget`.
3. Approve requested permissions (`speaker` + base domains auto-synced from `stations.json`).
4. Place **Internet Radio** on your XENEON EDGE layout and adjust **Appearance** settings (`Card Opacity (%)`, colors, `Liquid Glass Effect`, `Equalizer Style`) if desired.

## 5. Add or Modify Radio Stations

1. Edit `stations.json` at the repository root (prefer HTTPS MP3 streams with CORS headers).
2. Place any new `216×56` station logo SVG/PNG inside `src/resources/`.
3. Run `vp run verify` and re-import `dist/xeneon-edge-radio.icuewidget`.

## 6. Capture Visual Previews (Headless Edge)

After `vp run package`, render deterministic `900×360 @ 2x` screenshots directly from `dist/widget/index.html`:
- `?demo=playing&station=eska-olsztyn` → `docs/preview-playing.png`
- `?demo=menu&station=radio-zet` → `docs/preview-dropdown.png`
- `?demo=off&station=off` → `docs/preview-off.png`
