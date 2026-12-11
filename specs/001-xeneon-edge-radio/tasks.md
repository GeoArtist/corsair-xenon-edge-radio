---
description: "Complete reproducible task breakdown for the Corsair XENEON EDGE Internet Radio Widget (v5.0.0 baseline)"
---

# Tasks: Corsair XENEON EDGE Internet Radio Widget

**Input**: Design documents from `/specs/001-xeneon-edge-radio/`
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/stations-schema.md](./contracts/stations-schema.md), [contracts/icue-widget-contract.md](./contracts/icue-widget-contract.md)

**Status Note**: All tasks below are marked `[X]` to reflect the verified v5.0.0 implementation currently in the repository. Uncheck and execute in order to reproduce the entire project from scratch.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: User story traceability label (`US1`–`US5`)

---

## Phase 1: Setup (Project & Toolchain Initialization)

**Purpose**: Establish strict TypeScript, Vite+ (`vp`), Oxlint/Oxfmt, Fallow, and repository hygiene.

- [X] T001 Initialize repository configuration with `package.json` (`vite-plus`, `typescript`, `fallow`, `@types/node`) and scripts (`build`, `package`, `check`, `lint`, `fmt`, `typecheck`, `fallow`, `fallow:check`, `verify`) in `package.json`
- [X] T002 [P] Configure strict TypeScript compiler flags (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`, `noEmit`) in `tsconfig.json`
- [X] T003 [P] Configure Vite+ IIFE library build (`formats: ['iife']`, `scripts/app.js`), Oxlint, and Oxfmt (excluding strict-XML `src/template/index.html` from formatting) in `vite.config.ts`
- [X] T004 [P] Configure Fallow dead-code, unused exports/types, unused dependencies, and circular dependency rules in `.fallowrc.json`
- [X] T005 [P] Configure Git ignore rules (`dist/`, `node_modules/`, `.fallow/`, `.agents/`) in `.gitignore`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core types, station catalog, SVG assets, strict-XML widget template, and zero-dependency `.icuewidget` ZIP packager.

- [X] T006 Define single-source-of-truth station catalog (ESKA Olsztyn, RMF FM, Radio ZET primary/backup HTTPS MP3 streams and CORS metadata URLs) in `stations.json`
- [X] T007 [P] Author shared TypeScript domain interfaces (`Station`, `StationConfigInput`, `NowPlayingTrack`, `PersistedState`, `ThemePalette`, `EqualizerStyle`) and ambient iCUE global declarations in `src/types.ts`
- [X] T008 [P] Implement station list normalization, clamping, and lookup helpers in `src/stations.ts`
- [X] T009 [P] Create widget icon and station badge SVG assets (`icon.svg`, `logo-eska.svg`, `logo-rmf.svg`, `logo-zet.svg`, white `logo-off.svg`) in `src/resources/`
- [X] T010 [P] Create Corsair iCUE widget manifest template (`version: "5.0.0"`, `dashboard_lcd`, `interactive: true`) in `src/template/manifest.json`
- [X] T011 [P] Create strict-XML `<head>` HTML template with 6 `Appearance` `x-icue-property` declarations, top bar, equalizer canvas, error banner, volume bar, and dual `<audio>` elements in `src/template/index.html`
- [X] T012 Implement zero-dependency Node.js packager (strict-XML `<head>` validator, `stations-config.js` generator, base-domain `manifest.json` permission sync, CRC32 + Deflate POSIX ZIP builder) in `scripts/package-widget.mjs`
- [X] T013 [P] Create PowerShell convenience wrapper invoking `vp run package` in `build.ps1`

**Checkpoint**: Foundation ready — `vp build` and `scripts/package-widget.mjs` produce a valid `.icuewidget` archive.

---

## Phase 3: User Story 1 — Play, Switch, and Turn Off Internet Radio Stations (Priority: P1) 🎯 MVP

**Goal**: Enable 1–2 tap playback, borderless station logo switching via a top-layer popover, resilient stream failover, and clean power-off.

**Independent Test**: Tap `ON`, switch across ESKA Olsztyn / RMF FM / Radio ZET via the top-left logo dropdown, and tap `OFF` / "Turn off radio" to close all streams.

- [X] T014 [P] [US1] Implement dual-`<audio>` stream player (`RadioPlayer`) with CORS-first playback, non-CORS fallback, ordered backup-URL failover, 8 s connection timeout, monotonic playback tokens, and autoplay recovery callback in `src/audio/player.ts`
- [X] T015 [P] [US1] Implement top-layer station menu positioning (`positionMenuAtTrigger` measured from untransformed `.picker-wrap`), native Popover API wiring, light-dismiss, and Escape/outside-click fallback in `src/ui/popover.ts`
- [X] T016 [US1] Wire station trigger UI (`src/ui/station-menu.ts`), typed DOM lookup (`src/ui/dom.ts`), power button (`ON` / `OFF` / `START`), and error-only banner (`src/ui/now-playing-view.ts`) in `src/main.ts`

**Checkpoint**: User Story 1 delivers a fully functional standalone internet radio player MVP.

---

## Phase 4: User Story 2 — Real-Time Audio Equalizer with Ghost Trails (Priority: P2)

**Goal**: Render a smooth 60 fps Web Audio FFT frequency visualizer in the central hero stage with trailing ghost shadows, floating peak caps, and dual color modes.

**Independent Test**: Stream any CORS-enabled station and verify live FFT bar animation in both `Green to Red` and `Liquid Green` modes, organic fallback on non-CORS streams, and calm idle collapse when off.

- [X] T017 [US2] Implement `AudioEqualizer` facade (`src/equalizer/index.ts`), `AudioContext` + `AnalyserNode` graph (`src/equalizer/audio-graph.ts`), pure bar/trail/peak physics (`src/equalizer/physics.ts`), and Canvas 2D renderer with cached gradients (`src/equalizer/renderer.ts`)
- [X] T018 [US2] Connect `AudioEqualizer` lifecycle (`ensureAudioGraph` on user gesture, `start()`, playback/volume/palette state provider) in `src/main.ts`

**Checkpoint**: Live frequency visualization runs smoothly alongside audio playback.

---

## Phase 5: User Story 3 — Live "Now Playing" Song Title & Artist Display (Priority: P3)

**Goal**: Show live song title and artist centered in the top bar for all configured stations with instant cache restore on station switch and ad-break filtering.

**Independent Test**: Play ESKA Olsztyn, RMF FM, and Radio ZET; verify live song title/artist rendering, clean hiding during commercials, and immediate cache restore when toggling back within 25 seconds.

- [X] T019 [US3] Implement `NowPlayingController` (`src/metadata/index.ts`), Strategy provider registry with `zpr`, `rmfon`, `eurozet` (safe JSONP stripping), and `icy` (`StreamTitle`) adapters (`src/metadata/providers.ts`), and Polish-aware Title Case / ad-placeholder filter (`src/metadata/text.ts`)
- [X] T020 [US3] Integrate `NowPlayingController` start/stop hooks and centered top-bar DOM rendering (`#nowPlayingTitle`, `#nowPlayingArtist`) in `src/main.ts`

**Checkpoint**: Live song metadata updates reliably without ever interrupting audio playback.

---

## Phase 6: User Story 4 — Self-Contained Volume Slider & Mute Control (Priority: P4)

**Goal**: Provide smooth `0–100%` touchscreen volume control, mute toggle, crisp color-coded percentage readout, and `localStorage` persistence.

**Independent Test**: Adjust volume, mute/unmute, reload the widget, and confirm volume gain, slider fill, red/green visual state, and persisted `xeneon_radio_v5_state` match.

- [X] T021 [US4] Implement `loadPersistedState` / `savePersistedState` (`xeneon_radio_v5_state` in `src/storage.ts`) and volume slider, mute toggle, and readout view (`src/ui/volume-bar.ts`) wired in `src/main.ts`
- [X] T022 [P] [US4] Style volume bar, green gradient range track, mute red state (`#ff453a`), and crisp blur-free percentage readout in `src/styles/volume.css`

**Checkpoint**: Self-contained volume and mute controls persist across widget reloads.

---

## Phase 7: User Story 5 — Liquid Glass Visual Cohesion & iCUE Appearance Settings (Priority: P5)

**Goal**: Match neighboring Corsair iCUE Liquid Glass dashboard cards and reflect all 6 iCUE Appearance properties live.

**Independent Test**: Adjust `Background Color`, `Card Color`, `Card Opacity (%)`, `Title Color`, `Liquid Glass Effect`, and `Equalizer Style` in iCUE and inspect both playing and idle states.

- [X] T023 [US5] Implement `ThemeController` (`src/theme/index.ts`) and pure iCUE property parsers (`src/theme/parsers.ts`) syncing all 6 iCUE Appearance properties via `window.icueEvents` + 500 ms polling, reading both `window` and bare top-level lexical globals, and normalizing `#RRGGBB`, Qt `#AARRGGBB`, boolean/string switches, and combobox indices
- [X] T024 [US5] Implement complete Liquid Glass dashboard CSS (`#000000` / `#22262b` @ `40%` / `#5ddd32` / `#30d158` / `#ff9f2e` / `#ff453a` / `#ffffff`, `5px` body inset, borderless active station logo, symmetric white→green idle `RADIO` and `ON` buttons, enlarged Now Playing typography, top-layer popover animations) across `src/styles/{main,tokens,base,layout,buttons,popover,volume}.css`
- [X] T025 [US5] Mount `ThemeController` during application bootstrap in `src/main.ts`

**Checkpoint**: All 5 user stories are complete, cohesive, and independently verifiable.

---

## Phase 8: Polish, Visual Verification & Documentation

**Purpose**: Deterministic visual regression captures, open-source documentation, and full automated verification gate.

- [X] T026 Implement isolated `?demo=playing|menu|off&station=<id>&eq=<style>` visual preview mode in `src/demo.ts`
- [X] T027 [P] Add unit tests for theme parsers, metadata formatting/selection, station normalization, and equalizer physics (`tests/*.test.ts`) and run via `vp test run`
- [X] T028 [P] Modularize CSS into `src/styles/{main,tokens,base,layout,buttons,popover,volume}.css` bundled by Vite+ Lightning CSS and split ZIP generation into `scripts/lib/zip.mjs`
- [X] T029 [P] Capture high-DPI (`900×360 @ 2x`) headless Edge preview screenshots (`preview-playing.png`, `preview-dropdown.png`, `preview-off.png`) in `docs/`
- [X] T030 [P] Document Vite+, TypeScript, Vitest, Fallow workflow, modular architecture, and station customization in `README.md`
- [X] T031 Run full automated verification gate (`vp run verify` — Oxfmt, Oxlint, `tsc --noEmit`, `vp test run`, `fallow dead-code`, `fallow dupes --threshold 1`, Vite+ IIFE & CSS build, `.icuewidget` packaging) and confirm 7/7 pass

---

## Dependencies & Execution Order

- **Phase 1 (Setup)** → unlocks **Phase 2 (Foundational)**
- **Phase 2 (Foundational)** → blocks all User Stories (**Phases 3–7**)
- **User Stories (Phases 3–7)** can proceed sequentially by priority (`P1 → P2 → P3 → P4 → P5`) or in parallel on separate domain modules (`src/audio/`, `src/equalizer/`, `src/metadata/`, `src/theme/`, `src/ui/`, `src/styles/`) before integrating in `src/main.ts`
- **Phase 8 (Polish)** runs after all User Stories are complete and validates the entire artifact suite via `vp run verify`
