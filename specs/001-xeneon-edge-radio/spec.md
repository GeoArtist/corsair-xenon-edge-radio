# Feature Specification: Corsair XENEON EDGE Internet Radio Widget

**Feature Branch**: `001-xeneon-edge-radio`

**Created**: 2026-12-10

**Status**: Implemented (Baseline v5.0.0)

**Input**: User description: "Standalone Corsair iCUE widget (.icuewidget) for the Corsair XENEON EDGE 14.5-inch touchscreen display that plays Polish internet radio stations (ESKA Olsztyn, RMF FM, Radio ZET) from a single JSON configuration file, featuring a borderless station logo dropdown switcher, a real-time FFT audio equalizer with ghost trails and peak caps, live Now Playing song metadata, built-in volume/mute control, and Liquid Glass appearance customization inside iCUE."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Play, Switch, and Turn Off Internet Radio Stations (Priority: P1)

A Corsair XENEON EDGE owner wants to turn on internet radio with a single tap, switch smoothly between configured stations (ESKA Olsztyn, RMF FM, Radio ZET) via a station logo dropdown, and completely stop playback (closing the stream connection) whenever desired—all directly from the touchscreen tile with zero background companion software.

**Why this priority**: Reliable audio playback, station selection, and full power-off are the core value proposition of the widget. Without P1, no other visual or metadata feature delivers value.

**Independent Test**: Load the widget inside Corsair iCUE (or Chromium) with `stations.json` compiled. Tap `ON` to resume the last played station, tap the active station logo to open the station popover and switch to another station, and tap `OFF` (or "Turn off radio" in the popover) to terminate playback cleanly.

**Acceptance Scenarios**:

1. **Given** the radio is in the idle `OFF` state, **When** the user taps the top-right `ON` button, **Then** the widget resumes the last played station (defaulting to the first configured station, ESKA Olsztyn), updates the top-left trigger to display the borderless station logo, switches the power button to amber `OFF`, and begins audible playback.
2. **Given** the radio is idle or playing, **When** the user taps the top-left `RADIO` button or active station logo, **Then** a top-layer popover menu opens aligned flush with the top-left corner of the trigger container, listing all configured stations with their SVG logos and bitrate/frequency metadata, plus a "Turn off radio" action when active.
3. **Given** the station popover is open, **When** the user selects a different station, **Then** the popover closes immediately, the previous stream disconnects cleanly, the new station connects with automatic backup-stream failover if the primary URL fails, and the selected station is persisted as the last played station.
4. **Given** a station is playing, **When** the user taps the top-right `OFF` button or selects "Turn off radio" from the popover, **Then** audio stops immediately, all `<audio>` elements release their stream sources, the top-left button returns to the white Liquid Glass `RADIO` button, and the power button returns to white `ON`.
5. **Given** a primary stream URL fails or stalls for 8 seconds, **When** playback is requested, **Then** the player automatically fails over from CORS mode to non-CORS mode on the same URL, then proceeds through backup stream URLs in order, showing a red error banner only if all configured streams fail.

---

### User Story 2 - Real-Time Audio Equalizer with Ghost Trails (Priority: P2)

While listening to a radio station, the user wants the central hero area of the widget to display a smooth, responsive real-time frequency equalizer that reacts to the live music with vibrant color scaling, subtle glow, trailing ghost shadows, and floating peak caps.

**Why this priority**: The equalizer occupies the primary visual space of the XENEON EDGE tile and provides immediate visual feedback that audio is streaming, elevating the dashboard aesthetic.

**Independent Test**: Start any CORS-enabled station and observe the central canvas animating in real time in response to audio frequencies, falling back gracefully to an organic volume-scaled animation if a custom non-CORS stream is used, and collapsing to a minimal dim baseline when turned off.

**Acceptance Scenarios**:

1. **Given** a CORS-enabled station is playing, **When** audio frames arrive, **Then** the canvas renders 16–40 dynamically sized frequency bars scaled to `devicePixelRatio` with Web Audio API FFT data, smooth attack/decay, trailing ghost bars, and floating peak caps.
2. **Given** the default `Green to Red` equalizer style is active, **When** bar amplitude rises from low to high, **Then** bar colors transition smoothly from bright green (`#5ddd32`) through yellow (`#facc15`) and orange (`#fb923c`) to red (`#ff453a`).
3. **Given** the user switches Equalizer Style to `Liquid Green` in iCUE settings, **When** audio is playing, **Then** the bars render with a translucent green area-chart gradient topped with a crisp green accent cap matching neighboring financial chart widgets.
4. **Given** the radio is turned `OFF`, **When** the user views the widget, **Then** the bars decay smoothly down to a flat, dim idle baseline with no error text displayed.

---

### User Story 3 - Live "Now Playing" Song Title & Artist Display (Priority: P3)

While a station is playing, the user wants to see the currently playing song title and artist centered in the top bar between the station logo and the power button, updating automatically when tracks change and appearing immediately when switching back to a recently visited station.

**Why this priority**: Knowing what track is on air adds major day-to-day utility without complicating playback controls.

**Independent Test**: Play ESKA Olsztyn, RMF FM, and Radio ZET in turn and confirm each displays a clean, legible song title (green accent) and artist (white) in the top bar without overflowing, hides automatically during commercial breaks, and restores immediately from cache when toggling back within 25 seconds.

**Acceptance Scenarios**:

1. **Given** ESKA Olsztyn, RMF FM, or Radio ZET is playing music, **When** the widget polls the station's configured metadata endpoint (immediately on start and every 15 seconds thereafter), **Then** the top bar displays the formatted song title in the accent color and artist name in white below it, with single-line ellipsis truncation if a title is unusually long.
2. **Given** the user switches away from a station and switches back within 25 seconds, **When** the station resumes, **Then** the cached track info renders immediately while a fresh background poll runs without blocking audio.
3. **Given** the metadata endpoint returns an ad/news placeholder (`REKLAMA`, `WIADOMOŚCI`, station name, etc.) or fails to respond within 8 seconds, **When** the poll completes, **Then** the Now Playing block hides cleanly and audio playback continues uninterrupted.
4. **Given** a user adds a custom Icecast station with `"nowPlaying": { "type": "icy" }`, **When** that station plays, **Then** the widget attempts best-effort ICY `StreamTitle` extraction from the stream headers without disrupting playback.

---

### User Story 4 - Self-Contained Volume Slider & Mute Control (Priority: P4)

The user wants to adjust radio volume smoothly from `0%` to `100%` or quickly mute/unmute via the bottom bar, with clear visual color feedback and persistent volume across sessions.

**Why this priority**: Quick volume adjustment on the touchscreen is essential for balancing background radio against games, calls, or media without opening Windows Sound Mixer.

**Independent Test**: Drag the volume slider, tap the mute button, reload the widget, and verify the audio gain, slider track fill, percentage label color (green when audible, red at `0%`/muted), speaker icon state, and persisted volume value match accurately.

**Acceptance Scenarios**:

1. **Given** the widget is loaded, **When** the user drags the volume slider between `0%` and `100%`, **Then** both `<audio>` elements update gain immediately, the green slider fill tracks the thumb position, the crisp percentage readout updates in green (no text blur), and the volume is persisted in `localStorage`.
2. **Given** the radio is audible, **When** the user taps the mute button (or drags volume to `0%`), **Then** audio mutes immediately, the speaker icon switches to the muted variant, and both icon and `0%` readout turn red (`#ff453a`).
3. **Given** the widget is muted, **When** the user drags the volume slider above `0%` or taps the mute button again, **Then** audio unmutes and restores the green active styling.

---

### User Story 5 - Liquid Glass Visual Cohesion & iCUE Appearance Settings (Priority: P5)

The user wants the widget to blend seamlessly with dark Liquid Glass Corsair iCUE dashboard widgets (crypto/stock charts, flip clock) and expose clean Appearance settings in iCUE—without cluttering the sidebar with redundant station or volume selectors.

**Why this priority**: Visual cohesion and customizable card opacity/colors ensure the widget feels native to any XENEON EDGE layout.

**Independent Test**: Open the widget's Appearance panel in Corsair iCUE and modify `Background Color`, `Card Color`, `Card Opacity (%)`, `Title Color`, `Liquid Glass Effect`, and `Equalizer Style`; confirm live updates reflect immediately on the XENEON EDGE tile.

**Acceptance Scenarios**:

1. **Given** the user installs the widget in Corsair iCUE, **When** they open its settings panel, **Then** only one group named `Appearance` is shown containing: `Background Color` (`#000000`), `Card Color` (`#22262b`), `Card Opacity (%)` (`40`, range `0–100`, step `5`), `Title Color` (`#5ddd32`), `Liquid Glass Effect` (`true`), and `Equalizer Style` (`Green to Red` / `Liquid Green`).
2. **Given** the user changes `Card Opacity (%)` or any color/toggle in iCUE, **When** iCUE updates the bound property (via event callbacks or global variable injection), **Then** the widget applies the updated CSS custom properties and canvas palette within 500 ms.
3. **Given** the radio is in the idle `OFF` state, **When** the user views or hovers over the top-left `RADIO` button and top-right `ON` button, **Then** both buttons share identical Liquid Glass geometry, white foreground by default, and bright green (`#5ddd32`) border/foreground on hover.

---

### Edge Cases

- **Autoplay restriction (`NotAllowedError`)**: If the browser/QtWebEngine blocks automatic playback without a fresh gesture, the power button displays `START` and the error banner instructs the user to tap `START`; tapping `START` retries playback with a valid user gesture and clears the error.
- **Non-CORS custom stream**: If a stream rejects `crossorigin="anonymous"`, the player automatically falls back to the unattached `<audio>` element so audio plays audibly (never silenced by Web Audio CORS tainting) while the equalizer smoothly switches to synthetic volume-scaled animation.
- **Rapid station switching**: Stale audio connection timers and in-flight metadata `fetch` requests are invalidated via monotonic tokens and `AbortController`, ensuring a slow response from a previous station never overwrites the newly selected station's audio or track title.
- **Qt `#AARRGGBB` color strings and numeric combobox indices**: Some iCUE versions pass 8-digit hex colors (`#AARRGGBB`) or numeric combobox indices (`0`/`1`) instead of `#RRGGBB` / string labels, and inject properties as top-level lexical globals rather than `window` properties; the theme parser normalizes all variants safely.
- **Empty or corrupted `localStorage` / `stations.json`**: Missing or invalid persisted state gracefully falls back to `70%` volume and the first configured station; empty station config surfaces a clear error message when `ON` is tapped.
- **Tile border clipping**: A `5px` outer body inset ensures right and bottom widget borders remain fully visible inside iCUE's Dashboard LCD frame.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The widget MUST operate 100% standalone inside Corsair iCUE without any external daemon, local HTTP server, or companion application.
- **FR-002**: The widget MUST load its station catalog dynamically from `stations.json` via the build-generated `scripts/stations-config.js` (`window.RADIO_STATIONS`).
- **FR-003**: Default `stations.json` MUST ship with three verified Polish HTTPS MP3 stations with primary and backup stream URLs: **ESKA Olsztyn** (`89.9 FM`), **RMF FM** (`95.3 FM`), and **Radio ZET** (`105.7 FM`).
- **FR-004**: The packaging script MUST automatically derive unique base domains from every stream URL and Now Playing URL in `stations.json` and populate `manifest.json` `permissions` alongside `{ "type": "speaker" }`.
- **FR-005**: The top-left control MUST render as a single unified station trigger: a framed white Liquid Glass `RADIO` button (green on hover) when off, and a borderless station SVG logo when playing.
- **FR-006**: Clicking the station trigger MUST open a top-layer popover menu (`popover="auto"` with fallback) positioned flush with the top-left corner of the untransformed trigger wrapper (`.picker-wrap`).
- **FR-007**: The station popover MUST display each configured station's logo and metadata tag, highlight the currently active station, and include a separator plus a `Turn off radio` option whenever playback is active.
- **FR-008**: The top-right power button MUST toggle radio power: displaying white `ON` (green on hover) when off, amber `OFF` (`#ff9f2e`, red `#ff453a` on hover) when playing, and `START` if autoplay recovery is required.
- **FR-009**: Audio playback MUST attempt each station stream URL in CORS mode first (enabling Web Audio FFT), automatically failing over to non-CORS mode on error or 8-second connection timeout, and then advancing to the next backup URL.
- **FR-010**: Stopping the radio MUST pause both `<audio>` elements, remove their `src` attributes, call `.load()` to close network connections, stop metadata polling, and clear any active error banner.
- **FR-011**: The central canvas MUST render a real-time FFT audio equalizer (`AnalyserNode`, `fftSize = 256`) at native `devicePixelRatio` with responsive bar count (`16–40`), trailing ghost shadows, floating peak caps, and subtle glow.
- **FR-012**: The equalizer MUST support two styles selectable via iCUE Appearance settings: `Green to Red` (default) and `Liquid Green`.
- **FR-013**: The top bar MUST display live "Now Playing" song title (accent color, `clamp(23px, 5.8vmin, 31px)`) and artist (white, `clamp(18px, 4.4vmin, 23px)`) centered between the station logo and power button when playing.
- **FR-014**: Metadata polling MUST support `zpr` (official Grupa ZPR Media API for ESKA Olsztyn), `rmfon` (RMF FM), `eurozet` (Radio ZET JSONP), and `icy` (Icecast `StreamTitle`) adapters, polling immediately on play and every 15 seconds with an 8-second request timeout.
- **FR-015**: Metadata display MUST filter out commercial/news/station-name placeholders, title-case ALL-CAPS strings (including Polish diacritics), cache the latest track per station for 25 seconds for instant station switching, and never interrupt audio on failure.
- **FR-016**: The bottom volume bar MUST provide a `0–100%` range slider, a mute toggle button, and a crisp percentage readout (no text-shadow blur) that turns green (`#30d158`) when audible and red (`#ff453a`) when muted or at `0%`.
- **FR-017**: The widget MUST persist `volumePercent` and `lastPlayedStationId` in `localStorage` under key `xeneon_radio_v5_state`.
- **FR-018**: The widget MUST hide status text during normal operation and render an error alert banner inside the equalizer stage ONLY when a playback or configuration error occurs.
- **FR-019**: `index.html` MUST expose exactly six `x-icue-property` controls under one `Appearance` group: `backgroundColor`, `cardColor`, `cardOpacity`, `accentColor`, `liquidGlass`, and `equalizerStyle`—with no station or volume iCUE sidebar properties.
- **FR-020**: Theme synchronization MUST listen to `window.icueEvents` (`onICUEInitialized`, `onDataUpdated`) AND poll every 500 ms reading both `window` and bare top-level lexical bindings so live iCUE property changes always apply.
- **FR-021**: The widget MUST support URL query demo parameters (`?demo=playing|menu|off&station=<id>&eq=<style>`) for deterministic visual regression captures in headless Edge.
- **FR-022**: The build pipeline MUST enforce strict XML `<head>` validation on `index.html`, compile TypeScript to an IIFE bundle (`scripts/app.js`), and output a valid `.icuewidget` ZIP archive with POSIX `/` paths.
- **FR-023**: The entire codebase, configuration, specifications, and documentation MUST pass `vp run verify` (Oxfmt, Oxlint, `tsc --noEmit`, `vp test run`, `fallow dead-code`, `fallow dupes --threshold 1`, Vite+ build, and `.icuewidget` packaging).

### Key Entities

- **Station**: A playable radio channel identified by unique `id`, display `name`, short `meta` label (e.g., `89.9 FM`, `95.3 FM`, `105.7 FM`), relative `logo` asset path, ordered list of HTTPS `streams`, and a `nowPlaying` metadata adapter configuration.
- **NowPlayingTrack**: The currently broadcast song consisting of formatted `title` and optional `artist`, cached temporarily per station ID with a `fetchedAt` timestamp.
- **PersistedState**: Client-side user preferences stored in `localStorage`, containing `volumePercent` (`0–100`) and `lastPlayedStationId`.
- **ThemePalette**: Active runtime appearance state synchronized from Corsair iCUE properties (`equalizerStyle`, `accentRgb`, `greenRgb`, plus CSS custom properties `--bg-base`, `--card-bg`, `--card-surface`, `--accent`, and `body.liquid-glass`).
- **WidgetPackage (`.icuewidget`)**: Self-contained ZIP archive combining strict-XML `index.html`, auto-synced `manifest.json`, `styles/style.css`, compiled IIFE `scripts/app.js`, generated `scripts/stations-config.js`, and `resources/*.svg`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Users can start playback, switch stations, or completely stop the radio in **1–2 taps** directly on the XENEON EDGE touchscreen without leaving iCUE.
- **SC-002**: All 3 default stations (ESKA Olsztyn, RMF FM, Radio ZET) connect and start audible playback with live FFT equalizer animation and live Now Playing track info on real Corsair XENEON EDGE hardware.
- **SC-003**: Switching back to a recently played station displays its cached Now Playing track in **< 50 ms** while refreshing live metadata in the background.
- **SC-004**: Modifying any of the 6 Appearance settings in Corsair iCUE updates the rendered widget within **≤ 500 ms**.
- **SC-005**: The complete verification and build pipeline (`vp run verify`) completes in **< 5 seconds** with **0 lint warnings**, **0 TypeScript errors**, **0 Fallow dead-code findings**, and **0% code duplication**.
- **SC-006**: The compiled IIFE bundle (`scripts/app.js`) remains compact (**< 30 KB** uncompressed) with zero runtime third-party npm dependencies.
- **SC-007**: Headless Edge visual captures at `900×360 @ 2x` confirm zero border clipping, zero text overlap in the top bar, pixel-accurate popover alignment, and identical white-to-green symmetry between idle `RADIO` and `ON` buttons.

## Assumptions

- Target host is **Corsair iCUE on Windows** displaying the widget on a **Corsair XENEON EDGE** (`dashboard_lcd`) touchscreen with active internet access.
- Broadcaster HTTPS MP3 streams and metadata endpoints remain publicly accessible over HTTPS without requiring user login or API keys.
- Audio plays through the active Windows default audio output device managed by the OS; per-device Windows mixer switching is intentionally out of scope to preserve the zero-background-process standalone architecture.
- Visual regression screenshots are captured via locally installed Microsoft Edge in headless mode (`msedge.exe --headless=new`).
