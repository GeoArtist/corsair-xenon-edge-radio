# Contract: Corsair iCUE Widget Runtime & `.icuewidget` Package

**Feature**: `001-xeneon-edge-radio` | **Date**: 2026-12-10

## 1. Archive Layout (`dist/xeneon-edge-radio.icuewidget`)

Standard Deflate ZIP archive with UTF-8 flag (`0x0800`) and **POSIX `/` path separators**:

```text
index.html
manifest.json
resources/icon.svg
resources/logo-eska.svg
resources/logo-off.svg
resources/logo-rmf.svg
resources/logo-zet.svg
scripts/app.js
scripts/stations-config.js
styles/style.css
```

## 2. Manifest Contract (`manifest.json`)

| Key | Value / Rule |
|-----|--------------|
| `id` | `"com.local.xeneonradio"` |
| `name` | `"Internet Radio"` |
| `version` | SemVer string (current baseline `"5.0.0"`) |
| `preview_icon` | `"resources/icon.svg"` |
| `min_framework_version` | `"1.0.0"` |
| `os` | `[{ "platform": "windows" }]` |
| `supported_devices` | `[{ "type": "dashboard_lcd" }]` |
| `interactive` | `true` |
| `required_plugins` | `[]` |
| `permissions` | `[{ "type": "speaker" }, ...auto-synced { "type": "url", "domain": "<base>" }]` |

## 3. Strict XML `<head>` & iCUE Appearance Property Contract (`index.html`)

- MUST begin on byte 0 with uppercase `<!DOCTYPE html>`.
- Every `<meta />` and `<link />` inside `<head>...</head>` MUST be self-closed (`/>`).
- Exposes exactly one iCUE property group (`#x-icue-groups`) titled `"Appearance"` with 6 properties:

| Property (`content`) | Label | Type | Default | Constraints / Values |
|----------------------|-------|------|---------|----------------------|
| `backgroundColor` | `Background Color` | `color` | `'#000000'` | `#RRGGBB` or Qt `#AARRGGBB` |
| `cardColor` | `Card Color` | `color` | `'#22262b'` | `#RRGGBB` or Qt `#AARRGGBB` |
| `cardOpacity` | `Card Opacity (%)` | `slider` | `40` | `min: 0`, `max: 100`, `step: 5` |
| `accentColor` | `Title Color` | `color` | `'#5ddd32'` | `#RRGGBB` or Qt `#AARRGGBB` |
| `liquidGlass` | `Liquid Glass Effect` | `switch` | `true` | boolean, `'true'/'false'`, `1/0` |
| `equalizerStyle` | `Equalizer Style` | `combobox` | `'Green to Red'` | `['Green to Red', 'Liquid Green']` or index `0`/`1` |

- **Prohibited**: Station selection and volume controls MUST NOT be exposed as `x-icue-property` sidebar settings; they live exclusively on the interactive touchscreen canvas.

## 4. Runtime Event & Global Synchronization Contract

- Widget registers `window.icueEvents = { onICUEInitialized, onDataUpdated }`.
- Widget ALSO polls `syncFromIcue()` every `500 ms` and checks `window[prop]` plus bare lexical identifiers (`typeof backgroundColor !== 'undefined'`) to stay resilient across Corsair iCUE versions.
- Signature diffing avoids redundant DOM/CSS variable mutations when values have not changed.

## 5. Deterministic Visual Demo Mode Contract

Query parameters supported on `dist/widget/index.html` for automated headless Edge captures:
- `?demo=playing&station=eska-olsztyn` — active playing layout with seeded equalizer bars and sample Now Playing (`Blinding Lights` / `The Weeknd`)
- `?demo=menu&station=radio-zet` — active playing layout with fully opaque top-layer station dropdown opened flush with `.picker-wrap`
- `?demo=off&station=off` — idle state with symmetric white Liquid Glass `RADIO` and `ON` buttons
- Optional `&eq=Liquid%20Green` or `&eq=Green%20to%20Red` to preview equalizer color modes
