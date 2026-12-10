import type { NowPlayingTrack, Station } from './types';

const AD_PLACEHOLDER_RE =
  /^(reklama|reklamy|stop_ad_break|ad_break|advert|commercial|wiadomo[sś]ci|fakty|serwis|eska|rmf\s*fm|radio\s*zet)$/i;

interface OnlineRadioBoxPayload {
  iName?: string;
  iArtist?: string;
  title?: string;
}

interface RmfOnTrackItem {
  order?: number;
  title?: string;
  author?: string;
}

interface EurozetPayload {
  now?: {
    title?: string;
    artist?: string;
  };
}

interface EskaTrackItem {
  name?: string;
  start_time?: string;
  end_time?: string | null;
  artists?: Array<{ name?: string }>;
}

interface CachedTrack extends NowPlayingTrack {
  fetchedAt: number;
}

function splitArtistTitle(raw: string): NowPlayingTrack {
  const trimmed = raw.trim();
  const sepIdx = trimmed.indexOf(' - ');
  if (sepIdx > 0) {
    return {
      artist: trimmed.slice(0, sepIdx).trim(),
      title: trimmed.slice(sepIdx + 3).trim(),
    };
  }
  return { title: trimmed, artist: '' };
}

export function formatDisplayText(raw: string): string {
  const s = raw.replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const letters = s.replace(/[^a-zA-ZąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, '');
  if (letters.length >= 4 && letters === letters.toUpperCase()) {
    return s
      .toLowerCase()
      .replace(
        /(^|[\s/(-])([a-zA-Ząćęłńóśźż])/g,
        (_m, sep: string, ch: string) => sep + ch.toUpperCase(),
      );
  }
  return s;
}

export function isAdPlaceholder(text: string): boolean {
  return AD_PLACEHOLDER_RE.test(text);
}

function pickCurrentEskaTrack(list: EskaTrackItem[]): NowPlayingTrack | null {
  if (list.length === 0) return null;
  const now = Date.now();
  let best: EskaTrackItem | null = null;
  let bestStart = Number.NEGATIVE_INFINITY;

  for (const item of list) {
    if (!item.name) continue;
    const startMs = item.start_time ? Date.parse(item.start_time) : Number.NaN;
    const endMs = item.end_time ? Date.parse(item.end_time) : Number.NaN;
    if (!Number.isNaN(startMs) && startMs <= now + 5000) {
      if (!Number.isNaN(endMs) && endMs < now - 20_000) continue;
      if (startMs > bestStart) {
        bestStart = startMs;
        best = item;
      }
    }
  }

  const chosen = best ?? list.at(-1);
  if (!chosen?.name) return null;

  const artists = Array.isArray(chosen.artists)
    ? chosen.artists
        .map((a) => (a.name ? a.name.trim() : ''))
        .filter(Boolean)
        .join(', ')
    : '';
  return { title: chosen.name, artist: artists };
}

async function fetchOnlineRadioBox(
  url: string,
  signal?: AbortSignal,
): Promise<NowPlayingTrack | null> {
  const resp = await fetch(url, { cache: 'no-store', signal });
  if (!resp.ok) return null;
  const data = (await resp.json()) as OnlineRadioBoxPayload;
  if (data.iName) {
    return { title: data.iName, artist: data.iArtist ?? '' };
  }
  if (data.title) {
    return splitArtistTitle(data.title);
  }
  return null;
}

async function fetchRmfOn(url: string, signal?: AbortSignal): Promise<NowPlayingTrack | null> {
  const resp = await fetch(url, { cache: 'no-store', signal });
  if (!resp.ok) return null;
  const list = (await resp.json()) as RmfOnTrackItem[];
  if (!Array.isArray(list)) return null;
  const current = list.find((item) => item.order === 0);
  if (!current) return null;
  return { title: current.title ?? '', artist: current.author ?? '' };
}

async function fetchEurozet(url: string, signal?: AbortSignal): Promise<NowPlayingTrack | null> {
  const resp = await fetch(url, { cache: 'no-store', signal });
  if (!resp.ok) return null;
  const text = (await resp.text()).trim();
  const cleaned = text.replace(/^[a-zA-Z_$][\w$]*\s*\(/, '').replace(/\)\s*;?\s*$/, '');
  const data = JSON.parse(cleaned) as EurozetPayload;
  if (!data.now) return null;
  return { title: data.now.title ?? '', artist: data.now.artist ?? '' };
}

async function fetchEska(
  primaryUrl: string | undefined,
  fallbackUrl: string | undefined,
  signal?: AbortSignal,
): Promise<NowPlayingTrack | null> {
  const urls = [primaryUrl, fallbackUrl].filter((u): u is string => Boolean(u));
  for (const u of urls) {
    try {
      const resp = await fetch(u, { cache: 'no-store', signal });
      if (resp.ok) {
        const list = (await resp.json()) as EskaTrackItem[];
        return pickCurrentEskaTrack(list);
      }
    } catch {
      // try fallback
    }
  }
  return null;
}

async function fetchIcyMetadata(
  streamUrl: string,
  signal?: AbortSignal,
): Promise<NowPlayingTrack | null> {
  const resp = await fetch(streamUrl, {
    method: 'GET',
    headers: { 'Icy-MetaData': '1' },
    cache: 'no-store',
    signal,
  });
  if (!resp.ok || !resp.body) return null;

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let collected = '';
  let totalBytes = 0;

  try {
    while (totalBytes < 65_536) {
      const chunk = await reader.read();
      if (chunk.done || !chunk.value) break;
      totalBytes += chunk.value.byteLength;
      collected += decoder.decode(chunk.value, { stream: true });

      const match = /StreamTitle='([^']*)'/.exec(collected);
      if (match) {
        const rawTitle = (match[1] ?? '').trim();
        if (!rawTitle || isAdPlaceholder(rawTitle)) {
          return { title: '', artist: '' };
        }
        return splitArtistTitle(rawTitle);
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore cancel errors
    }
  }

  return null;
}

export class NowPlayingController {
  private pollTimer: number | null = null;
  private abortController: AbortController | null = null;
  private token = 0;
  private readonly cache = new Map<string, CachedTrack>();

  public constructor(private readonly onTrack: (track: NowPlayingTrack | null) => void) {}

  public stop(): void {
    this.token += 1;
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.onTrack(null);
  }

  public start(station: Station, activeStreamUrl: string | undefined): void {
    this.stop();
    if (station.id === 'off') return;

    const currentToken = this.token;
    const cached = this.cache.get(station.id);
    if (cached && Date.now() - cached.fetchedAt < 25_000) {
      this.onTrack({ title: cached.title, artist: cached.artist });
    }

    void this.pollOnce(station, activeStreamUrl, currentToken);
    this.pollTimer = window.setInterval(() => {
      void this.pollOnce(station, activeStreamUrl, currentToken);
    }, 15_000);
  }

  private async pollOnce(
    station: Station,
    activeStreamUrl: string | undefined,
    expectedToken: number,
  ): Promise<void> {
    if (station.id === 'off' || expectedToken !== this.token) return;

    if (this.abortController) {
      this.abortController.abort();
    }

    const ctrl = new AbortController();
    this.abortController = ctrl;
    const timeoutId = window.setTimeout(() => ctrl.abort(), 8000);

    try {
      const track = await this.resolveTrack(station, activeStreamUrl, ctrl.signal);
      if (expectedToken !== this.token || !track) return;

      this.cache.set(station.id, { ...track, fetchedAt: Date.now() });
      this.onTrack(track);
    } catch {
      // Best-effort metadata lookup; never interrupt audio playback
    } finally {
      window.clearTimeout(timeoutId);
      if (this.abortController === ctrl) {
        this.abortController = null;
      }
    }
  }

  private async resolveTrack(
    station: Station,
    activeStreamUrl: string | undefined,
    signal: AbortSignal,
  ): Promise<NowPlayingTrack | null> {
    const cfg = station.nowPlaying;
    switch (cfg.type) {
      case 'onlineradiobox': {
        return cfg.url ? fetchOnlineRadioBox(cfg.url, signal) : null;
      }
      case 'rmfon': {
        return cfg.url ? fetchRmfOn(cfg.url, signal) : null;
      }
      case 'eurozet': {
        return cfg.url ? fetchEurozet(cfg.url, signal) : null;
      }
      case 'eska': {
        return fetchEska(cfg.url, cfg.fallbackUrl, signal);
      }
      case 'icy': {
        const streamUrl = activeStreamUrl ?? station.streams[0];
        return streamUrl ? fetchIcyMetadata(streamUrl, signal) : null;
      }
    }
  }
}
