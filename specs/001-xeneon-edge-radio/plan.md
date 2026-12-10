# Implementation Plan: Corsair XENEON EDGE Internet Radio Widget

**Branch**: `001-xeneon-edge-radio` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-xeneon-edge-radio/spec.md`

## Summary

Deliver a 100% standalone, zero-runtime-dependency Corsair iCUE Dashboard LCD widget (`.icuewidget`) written in strict TypeScript, bundled via **Vite+ (`vp`)** into a single classic IIFE (`scripts/app.js`), verified by **Oxlint**, **Oxfmt**, **tsc**, and **Fallow**, and packaged by a zero-dependency Node.js ZIP builder (`scripts/package-widget.mjs`). The widget streams Polish internet radio stations defined in `stations.json` using dual `<audio>` elements (CORS Web Audio FFT + non-CORS fallback), renders a real-time 60 fps Canvas equalizer with ghost trails and peak caps, displays live "Now Playing" metadata with 25-second per-station caching, and integrates live Corsair iCUE Liquid Glass Appearance properties.

## Technical Context

**Language/Version**: TypeScript 5.8 (`target: ES2022`, `strict: true`, `noUncheckedIndexedAccess: true`), CSS3, HTML5 (strict XML `<head>`), Node.js 22+ ES Modules (`scripts/package-widget.mjs`)

**Primary Dependencies**: Zero runtime npm dependencies. Dev toolchain: `vite-plus` (Rolldown bundler, Oxlint, Oxfmt), `typescript`, `fallow`, `@types/node`

**Storage**: Browser `localStorage` (`xeneon_radio_v5_state`) for volume & last played station; in-memory `Map` (25 s TTL) for Now Playing track cache; static `stations.json` for station catalog

**Testing**: Automated static & build verification gate (`vp run verify`: Oxfmt, Oxlint, `tsc --noEmit`, `fallow dead-code`, `fallow dupes --threshold 1`, Vite+ IIFE build, strict-XML head check, `.icuewidget` ZIP verification) + deterministic visual verification in headless Edge (`?demo=playing|menu|off`) + live hardware validation on Corsair XENEON EDGE

**Target Platform**: Windows — Corsair iCUE Dashboard LCD widget host (Chromium/QtWebEngine, `dashboard_lcd`, `file://` origin)

**Project Type**: Standalone desktop dashboard widget (single-project TypeScript frontend + Node.js packager)

**Performance Goals**: 60 fps Canvas FFT equalizer (`requestAnimationFrame`), < 50 ms cached Now Playing restore on station switch, ≤ 500 ms iCUE theme property reflection, < 30 KB uncompressed JS bundle, < 5 s full verify + package build

**Constraints**: No external background services/daemons; classic IIFE bundle only (ESM breaks on `file://` CORS in QtWebEngine); strict XML `<head>` in `index.html`; POSIX `/` ZIP archive entries; HTTPS MP3 streams for universal codec support

**Scale/Scope**: 8 modular TypeScript source files (`src/*.ts`), 1 CSS stylesheet, 1 HTML template, 1 manifest template, 5 SVG assets, 1 packaging script, 3 default stations (extensible via `stations.json`)

## Constitution Check

*GATE: Evaluated before Phase 0 research and re-verified after Phase 1 design.*

| Principle | Status | Verification Evidence |
|-----------|--------|-----------------------|
| **I. 100% Standalone Architecture** | PASS | Zero companion apps, zero localhost bridges; audio plays directly via `<audio>` to Windows default device with widget volume control. |
| **II. Strict iCUE Runtime & Packaging** | PASS | `scripts/package-widget.mjs` validates uppercase `<!DOCTYPE html>` and self-closed `<meta />`/`<link />`; `vite.config.ts` emits classic IIFE `scripts/app.js`; POSIX ZIP entries; `src/theme.ts` reads both `window` and bare lexical iCUE globals. |
| **III. Single Source of Truth (`stations.json`)** | PASS | `stations.json` drives both generated `scripts/stations-config.js` and auto-synced `manifest.json` URL permissions. |
| **IV. Strict TypeScript & Quality Gates** | PASS | `tsconfig.json` strict flags enabled; `vp run verify` enforces Oxfmt, Oxlint, `tsc`, Fallow (`0` dead code, `0%` dupes), Vite+ build, and packaging. |
| **V. Resilient Audio & Live Metadata** | PASS | Dual `<audio>` CORS/non-CORS failover (`src/player.ts`) with 8 s timeout; 5 metadata adapters (`src/metadata.ts`) with `AbortController`, monotonic tokens, 25 s cache, and ad filtering. |
| **VI. Liquid Glass Cohesion & Ergonomics** | PASS | Matches `#000000` / `#22262b` @ `40%` / `#5ddd32` / `#30d158` / `#ff9f2e` / `#ff453a` / `#ffffff`; symmetric white→green `RADIO` & `ON` buttons; borderless active logos; `5px` tile padding; Modern Web Guidance popover & top-layer patterns. |
| **VII. English-Only Open-Source Hygiene** | PASS | All code, comments, UI copy, specs, and `README.md` are written in English. |

**Gate Result**: ALL 7 GATES PASSED — no violations requiring complexity exemptions.

## Project Structure

### Documentation (this feature)

```text
specs/001-xeneon-edge-radio/
├── plan.md                          # Technical implementation plan (this file)
├── research.md                      # Broadcaster stream, CORS, iCUE & toolchain research
├── data-model.md                    # TypeScript entities, state transitions & storage schemas
├── quickstart.md                    # Developer setup, build, verification & iCUE import guide
├── checklists/
│   └── requirements.md              # Specification quality review checklist
├── contracts/
│   ├── stations-schema.md           # stations.json & generated stations-config.js contract
│   └── icue-widget-contract.md      # iCUE manifest.json, x-icue-property & .icuewidget ZIP contract
└── tasks.md                         # Ordered, story-grouped implementation task breakdown
```

### Source Code (repository root)

```text
├── stations.json                    # Single source of truth for stations, streams & metadata URLs
├── package.json                     # Vite+, TypeScript & Fallow scripts (`vp run verify`)
├── vite.config.ts                   # Vite+ IIFE library build, Oxlint & Oxfmt config
├── tsconfig.json                    # Strict TypeScript compiler configuration
├── .fallowrc.json                   # Fallow dead-code, unused types/exports & dupes rules
├── build.ps1                        # PowerShell convenience wrapper calling `vp run package`
├── scripts/
│   └── package-widget.mjs           # Strict-XML validator, permission sync & POSIX ZIP packager
├── src/
│   ├── main.ts                      # App bootstrap, DOM wiring, volume persistence & demo mode
│   ├── player.ts                    # Dual-<audio> stream player with CORS/URL failover
│   ├── equalizer.ts                 # Web Audio FFT visualizer with ghost trails & peak caps
│   ├── metadata.ts                  # Live Now Playing fetcher, parser, ad filter & 25 s cache
│   ├── popover.ts                   # Native Popover API positioning & keyboard/click fallback
│   ├── theme.ts                     # Corsair iCUE Appearance sync (events + 500 ms poll)
│   ├── stations.ts                  # Station normalization, clamping & lookup helpers
│   ├── types.ts                     # Shared TypeScript interfaces & ambient iCUE globals
│   ├── styles/
│   │   └── style.css                # Liquid Glass dashboard styling & responsive typography
│   ├── template/
│   │   ├── index.html               # Strict-XML <head> + widget markup + x-icue-property tags
│   │   └── manifest.json            # Widget metadata template (permissions auto-synced)
│   └── resources/                   # Widget icon & station logo SVGs (icon, eska, rmf, zet, off)
├── docs/
│   ├── preview-playing.png          # Headless Edge 900x360@2x screenshot (playing)
│   ├── preview-dropdown.png         # Headless Edge 900x360@2x screenshot (station popover)
│   └── preview-off.png              # Headless Edge 900x360@2x screenshot (idle/off)
└── dist/                            # Build output (gitignored): dist/widget/ & dist/*.icuewidget
```

**Structure Decision**: Single-project modular layout under `src/` with separated template assets (`src/template/`, `src/styles/`, `src/resources/`) and an independent zero-dependency Node.js packaging script (`scripts/package-widget.mjs`). This cleanly separates authored TypeScript from generated `dist/widget/` artifacts and enables Fallow to analyze every `.ts`/`.mjs` module accurately without false positives from compiled output.

## Complexity Tracking

No Constitution violations exist; no complexity exceptions required.
