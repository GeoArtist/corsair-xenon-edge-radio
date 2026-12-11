# Corsair XENEON EDGE Internet Radio Widget Constitution

## Core Principles

### I. 100% Standalone Widget Architecture (NON-NEGOTIABLE)
The widget MUST execute entirely inside Corsair iCUE's embedded QtWebEngine runtime without external background daemons, Windows companion services, localhost bridges, or OS-level audio drivers. Audio MUST play directly through the active Windows default output device with self-contained widget volume control. Any proposed feature requiring a persistent helper process MUST be rejected.

### II. Strict iCUE Runtime & Packaging Compatibility (NON-NEGOTIABLE)
Every `.icuewidget` artifact MUST conform strictly to Corsair iCUE's local `file://` packaging and parser rules:
- `index.html` MUST begin with uppercase `<!DOCTYPE html>` and maintain strict XML well-formedness through `</head>` (all `<meta />` and `<link />` tags self-closed).
- Compiled application JavaScript MUST be bundled as a single classic **IIFE** (`scripts/app.js`, non-module) because ES modules (`<script type="module">`) fail under `file://` CORS restrictions in QtWebEngine.
- The `.icuewidget` archive MUST be a valid ZIP with POSIX `/` path separators and `manifest.json` + `index.html` at the archive root.
- `manifest.json` MUST declare `"interactive": true`, `"supported_devices": [{ "type": "dashboard_lcd" }]`, `"speaker"` permission, and auto-synced `"url"` base-domain permissions derived exclusively from `stations.json`.
- All `<meta name="x-icue-property" />` Appearance properties MUST be read defensively from both `window` and bare top-level lexical bindings, handling string, number, boolean, `#RRGGBB`, and Qt `#AARRGGBB` formats.

### III. Single Source of Truth for Station Configuration
All radio stations, primary and backup HTTPS MP3 stream URLs, logos, and live "Now Playing" metadata endpoints MUST be defined solely in `stations.json` at the repository root. The build packaging script (`scripts/package-widget.mjs`) MUST automatically generate `dist/widget/scripts/stations-config.js` and synchronize allowed base domains into `dist/widget/manifest.json`. Station URLs or metadata domains MUST NOT be hardcoded in application source modules.

### IV. Strict TypeScript & Automated Quality Gates (NON-NEGOTIABLE)
All application source code under `src/` MUST be written in strict TypeScript (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noUncheckedIndexedAccess: true`) and built with **Vite+ (`vp`)**. Every commit MUST pass the complete `vp run verify` pipeline with zero errors and zero warnings:
- **Oxfmt** formatting compliance (`vp check`)
- **Oxlint** lint compliance (`vp check`)
- **TypeScript** compiler type checking (`tsc --noEmit`)
- **Unit Tests** verifying isolated pure domain logic (`vp test run`)
- **Fallow** static analysis: zero unused files, unused exports, unused types, unused dependencies, circular dependencies, or code duplication (`fallow dead-code && fallow dupes --threshold 1`)
- **Build & Packaging** validation (`vp build` + `scripts/package-widget.mjs`, including strict-XML `<head>` validation)

### V. Resilient Audio & Live Metadata Delivery
Stream playback MUST support ordered multi-URL failover and dual `<audio>` elements: a primary CORS-enabled element (`crossorigin="anonymous"`) wired to the Web Audio API `AnalyserNode` for real-time FFT visualization, and a non-CORS fallback element so non-CORS streams never play silently. Live "Now Playing" metadata MUST fetch directly from verified CORS-enabled broadcaster/scraper endpoints with per-station caching (preserving instant display when switching stations), stale-response guarding, and automatic fallback to ICY metadata parsing for custom Icecast streams.

### VI. Liquid Glass Visual Cohesion & Touch Ergonomics
The widget UI MUST be designed specifically for the Corsair XENEON EDGE 14.5" landscape touchscreen tile alongside dark Liquid Glass dashboard widgets:
- Default palette: `#000000` canvas, `#22262b` translucent card (`40%` default opacity), `#5ddd32` primary accent/title green, `#30d158` volume bar green, `#ff9f2e` amber OFF state (red `#ff453a` on hover), `#ff453a` mute/error red, and `#ffffff` secondary text.
- The inactive `RADIO` button and `ON` button MUST share identical Liquid Glass geometry, white default foreground, and `#5ddd32` hover state. Active station logos MUST render borderless; top-layer station menus MUST align pixel-for-pixel at the top-left corner of the trigger container.
- All UI surfaces MUST remain free of text blur/halo artifacts, fit cleanly inside the iCUE tile without clipped outer borders (`body { padding: 5px; }`), and surface runtime errors exclusively via a non-intrusive error banner hidden during normal operation.
- All frontend HTML/CSS/client-side JS design decisions SHOULD consult Modern Web Guidance baseline standards (e.g., native Popover API, top-layer transitions, `focusgroup`, CSS custom properties).

### VII. English-Only Open-Source Repository Hygiene
All repository files—source code, TypeScript types, comments, UI labels, configuration keys, specifications, commit messages, and documentation (`README.md`)—MUST be written in clear, idiomatic English so the widget remains universally maintainable and open-source ready.

### VIII. Modular Architecture, Single Responsibility & DRY (NON-NEGOTIABLE)
The codebase MUST remain cleanly structured, maintainable, and testable as features evolve:
- **Modularity & Single Responsibility (SRP)**: Code MUST be partitioned into small, cohesive modules and classes organized by domain responsibility. The application entry point MUST act as a slim composition root that wires controllers and views without embedding domain or rendering logic.
- **Pure Logic Isolation & Testability**: Deterministic domain logic (parsing, normalization, formatting, state calculations) MUST be isolated from DOM manipulation, browser APIs, and network I/O so it can be verified directly by automated unit tests.
- **Don't Repeat Yourself (DRY) & Extensible Composition**: Shared logic MUST be extracted into reusable helpers rather than duplicated across modules. Extensible behaviors (such as data adapters or visualization modes) SHOULD favor composable abstractions (e.g., Strategy registries, Facades) over monolithic conditionals.
- **Separation of Concerns Across Assets & Tooling**: Styles, markup templates, preview/demo helpers, and build/packaging utilities MUST be separated by responsibility rather than accumulated into monolithic files.

## Technical Stack & Platform Constraints

- **Toolchain**: Vite+ (`vp`), pnpm, Rolldown (IIFE library build), Oxlint, Oxfmt, TypeScript 5.8+, Fallow 3.x, Node.js 22+ (zero-dependency packaging script).
- **Runtime**: Corsair iCUE Dashboard LCD widget host (Windows, Chromium/QtWebEngine).
- **Audio & Web APIs**: HTMLMediaElement (`<audio>`), Web Audio API (`AudioContext` + `AnalyserNode`), Canvas 2D (`devicePixelRatio`-scaled), Native HTML Popover API (`popover="auto"`), `localStorage` state persistence.
- **Stream Standards**: HTTPS MP3 (`audio/mpeg`, 128 kbps) primary/backup streams; CORS-enabled endpoints preferred for real-time FFT analysis and metadata polling.
- **Visual Verification**: Headless Microsoft Edge captures at `900x360` (`2x` device scale factor) via `?demo=playing`, `?demo=menu`, and `?demo=off` URL modes into `docs/preview-*.png`.

## Development Workflow & Quality Gates

1. **Spec-Driven Changes**: New features or architectural changes MUST follow the Spec Kit workflow (`constitution` → `specify` → `plan` → `tasks` → `implement`).
2. **Configuration Sync**: Station additions or URL updates MUST be edited in `stations.json` and compiled via `vp run package` (or `.\build.ps1`), never patched directly in `dist/`.
3. **Mandatory Verification Gate**: Before committing or releasing, `vp run verify` MUST pass 100% (format, lint, typecheck, unit tests, Fallow dead-code & duplication checks, Vite+ build, and `.icuewidget` ZIP packaging).
4. **UI Regression Check**: Any CSS, layout, typography, or Canvas equalizer modification MUST be verified visually via headless Edge screenshots in all three states (`playing`, `menu`, `off`) and updated in `docs/` when user-visible appearance changes.

## Governance

This Constitution is the authoritative architectural and engineering baseline for `corsair-xenon-edge-radio` and supersedes ad-hoc conventions. Amendments MUST follow semantic versioning:
- **MAJOR**: Removal or backward-incompatible redefinition of a core non-negotiable principle (e.g., dropping standalone constraint or changing runtime host).
- **MINOR**: Addition of a new principle, platform constraint, or material expansion of quality gates.
- **PATCH**: Clarifications, wording refinements, or non-semantic formatting fixes.

Every feature specification (`spec.md`) and implementation plan (`plan.md`) MUST include a Constitution Check verifying alignment with Principles I–VIII before implementation begins.

**Version**: 1.1.0 | **Ratified**: 2026-12-10 | **Last Amended**: 2026-12-11
