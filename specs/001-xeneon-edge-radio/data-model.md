# Data Model: Corsair XENEON EDGE Internet Radio Widget

**Feature**: `001-xeneon-edge-radio` | **Date**: 2026-12-10

## 1. Core Domain Entities (`src/types.ts`)

### `StationConfigInput` (Raw JSON Input)
Loaded from `stations.json` → `window.RADIO_STATIONS` (`scripts/stations-config.js`).

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | Yes | Unique station slug (e.g., `"eska-olsztyn"`). Must not be `"off"`. |
| `name` | `string` | Yes | Human-readable station display name (e.g., `"ESKA Olsztyn"`). |
| `meta` | `string` | No | Short secondary badge shown in popover (e.g., `"89.9 FM"`, `"MP3 128k"`). Defaults to `"LIVE"`. |
| `logo` | `string` | No | Relative path to SVG/PNG station badge (`216×56` recommended). Defaults to `"resources/logo-off.svg"`. |
| `streams` | `string[]` | Yes | Ordered non-empty list of HTTPS stream URLs (index 0 = primary, 1..n = backups). |
| `nowPlaying` | `NowPlayingConfig` | No | Metadata source descriptor. Defaults to `{ type: "icy" }`. |

### `Station` (Normalized Runtime Entity)
Produced by `buildStationList()` in `src/stations.ts`, prepended with internal sentinel `OFF_STATION` (`id: "off"`).

- All optional fields resolved to concrete strings/objects.
- Validation rule: Entries missing `id`, `name`, or at least one entry in `streams` are filtered out cleanly without crashing startup.

### `NowPlayingConfig`
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `type` | `'onlineradiobox' \| 'rmfon' \| 'eurozet' \| 'eska' \| 'icy'` | Yes | Metadata parser strategy. |
| `url` | `string` | Conditional | Primary metadata endpoint URL (required for all types except `'icy'`). |
| `fallbackUrl` | `string` | No | Optional backup metadata URL (used by `'eska'` adapter). |

### `NowPlayingTrack` & `CachedTrack`
| Field | Type | Description |
|-------|------|-------------|
| `title` | `string` | Song title (whitespace-collapsed, ALL-CAPS converted to Title Case with Polish diacritics). |
| `artist` | `string` | Song artist(s), optional (hidden when empty or matching ad placeholder regex). |
| `fetchedAt` | `number` | Internal cache timestamp (`Date.now()` ms); cache entry considered fresh for `< 25_000 ms`. |

### `PersistedState` (`localStorage`)
- **Storage Key**: `xeneon_radio_v5_state`
- **Fields**:
  - `volumePercent`: integer clamped to `0..100` (default `70`)
  - `lastPlayedStationId`: valid non-`"off"` station ID (defaults to first configured station)

### `ThemePalette` & `RgbColor`
| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `equalizerStyle` | `'Green to Red' \| 'Liquid Green'` | `'Green to Red'` | Active Canvas bar color scheme. |
| `accentRgb` | `{ r: number; g: number; b: number }` | `{ r: 93, g: 221, b: 50 }` (`#5ddd32`) | Parsed from `accentColor` iCUE property. |
| `greenRgb` | `{ r: number; g: number; b: number }` | `{ r: 48, g: 209, b: 88 }` (`#30d158`) | Secondary green for Liquid Green equalizer stops. |

## 2. State Machines & Lifecycle Transitions

### Playback Lifecycle (`src/player.ts`)
```text
IDLE (activeStationId = 'off')
  ├── User taps ON / selects station ──► CONNECTING (streamIndex=0, useCors=true, 8s timer)
  │     ├── 'playing' event ──► PLAYING (CORS FFT active)
  │     ├── 'error' or 8s timeout (useCors=true) ──► CONNECTING (same streamIndex, useCors=false)
  │     │     ├── 'playing' event ──► PLAYING (non-CORS fallback, synthetic EQ)
  │     │     └── 'error' or 8s timeout ──► CONNECTING (streamIndex+1, useCors=true)
  │     ├── streamIndex exhausted ──► ERROR (banner displayed; user may retry)
  │     └── NotAllowedError ──► AUTOPLAY_BLOCKED (power button = 'START', error banner shown)
  └── User taps OFF / 'Turn off radio' ──► IDLE (all <audio> paused, src removed, load() called)
```

### Metadata Polling Lifecycle (`src/metadata.ts`)
```text
STOPPED
  └── start(station)
        ├── Token incremented; prior interval cleared; prior AbortController aborted
        ├── If cache[station.id] age < 25s ──► emit cached track immediately
        ├── Immediate pollOnce() (8s AbortController timeout)
        └── setInterval(pollOnce, 15_000)
              ├── Discard response if expectedToken !== currentToken
              ├── Store in cache[station.id] & emit track (filtered against AD_PLACEHOLDER_RE in UI)
              └── Swallow network/parse errors silently (never interrupt playback)
```
