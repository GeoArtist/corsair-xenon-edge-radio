# Contract: Station Configuration (`stations.json`) & Generated Config

**Feature**: `001-xeneon-edge-radio` | **Date**: 2026-12-10

## 1. Authoring Contract (`stations.json`)

Location: `<repo-root>/stations.json`

```json
{
  "stations": [
    {
      "id": "eska-olsztyn",
      "name": "ESKA Olsztyn",
      "meta": "89.9 FM",
      "logo": "resources/logo-eska.svg",
      "streams": [
        "https://ic1.smcdn.pl/2110-1.mp3",
        "https://ic2.smcdn.pl/2110-1.mp3",
        "https://waw.ic.smcdn.pl/2110-1.mp3"
      ],
      "nowPlaying": {
        "type": "onlineradiobox",
        "url": "https://scraper2.onlineradiobox.com/pl.radioeska"
      }
    }
  ]
}
```

### Validation Rules
1. Top-level object MUST contain a non-empty `"stations"` array (`scripts/package-widget.mjs` exits non-zero if empty or missing).
2. Every station MUST provide a unique `id` (never `"off"`), a non-empty `name`, and a non-empty `streams` array of valid `https://` URLs.
3. Every `logo` path MUST reference an existing file under `src/resources/` (recommended `216×56` SVG or PNG).
4. `nowPlaying.type` MUST be one of:
   - `"onlineradiobox"` — expects JSON `{ iName?: string, iArtist?: string, title?: string }`
   - `"rmfon"` — expects JSON array where current track has `order === 0` (`title`, `author`)
   - `"eurozet"` — expects JSONP `rdsData({ now?: { title?: string, artist?: string } })`
   - `"eska"` — expects JSON array of schedule items (`name`, `start_time`, `end_time`, `artists[]`)
   - `"icy"` — reads first `≤ 64 KB` of stream with `Icy-MetaData: 1` for `StreamTitle='...'`

## 2. Build Output Contract (`dist/widget/scripts/stations-config.js`)

Generated automatically by `scripts/package-widget.mjs` and loaded via classic `<script src="scripts/stations-config.js"></script>` **before** `scripts/app.js`:

```js
// Auto-generated from stations.json by scripts/package-widget.mjs
window.RADIO_STATIONS = [ /* serialized stations array */ ];
```

## 3. Domain Permission Extraction Contract

`scripts/package-widget.mjs` extracts `URL.hostname` from:
- every entry in `station.streams[]`
- `station.nowPlaying.url` (when present)
- `station.nowPlaying.fallbackUrl` (when present)

Each hostname is normalized to its registrable base domain (handling two-part TLDs like `co.uk`, `com.pl`, `org.pl`, etc.) and written deduplicated into `dist/widget/manifest.json` `permissions`.

Default 3-station configuration produces 6 URL permissions:
`smcdn.pl`, `onlineradiobox.com`, `rmfstream.pl`, `rmfon.pl`, `streamtheworld.com`, `eurozet.pl`.
