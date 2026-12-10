import type { NowPlayingTrack, NowPlayingType, Station } from '../types';
import { isAdPlaceholder, splitArtistTitle } from './text';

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

type MetadataProvider = (
  station: Station,
  activeStreamUrl: string | undefined,
  signal: AbortSignal,
) => Promise<NowPlayingTrack | null>;

export function pickCurrentEskaTrack(
  list: EskaTrackItem[],
  nowMs: number = Date.now(),
): NowPlayingTrack | null {
  if (list.length === 0) return null;
  let best: EskaTrackItem | null = null;
  let bestStart = Number.NEGATIVE_INFINITY;

  for (const item of list) {
    if (!item.name) continue;
    const startMs = item.start_time ? Date.parse(item.start_time) : Number.NaN;
    const endMs = item.end_time ? Date.parse(item.end_time) : Number.NaN;
    if (!Number.isNaN(startMs) && startMs <= nowMs + 5000) {
      if (!Number.isNaN(endMs) && endMs < nowMs - 20_000) continue;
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

async function fetchJson<T>(url: string | undefined, signal: AbortSignal): Promise<T | null> {
  if (!url) return null;
  const resp = await fetch(url, { cache: 'no-store', signal });
  if (!resp.ok) return null;
  return (await resp.json()) as T;
}

async function fetchOnlineRadioBox(
  station: Station,
  _activeStreamUrl: string | undefined,
  signal: AbortSignal,
): Promise<NowPlayingTrack | null> {
  const data = await fetchJson<OnlineRadioBoxPayload>(station.nowPlaying.url, signal);
  if (!data) return null;
  if (data.iName) {
    return { title: data.iName, artist: data.iArtist ?? '' };
  }
  return data.title ? splitArtistTitle(data.title) : null;
}

async function fetchRmfOn(
  station: Station,
  _activeStreamUrl: string | undefined,
  signal: AbortSignal,
): Promise<NowPlayingTrack | null> {
  const list = await fetchJson<RmfOnTrackItem[]>(station.nowPlaying.url, signal);
  if (!Array.isArray(list)) return null;
  const current = list.find((item) => item.order === 0);
  return current ? { title: current.title ?? '', artist: current.author ?? '' } : null;
}

async function fetchEurozet(
  station: Station,
  _activeStreamUrl: string | undefined,
  signal: AbortSignal,
): Promise<NowPlayingTrack | null> {
  const url = station.nowPlaying.url;
  if (!url) return null;
  const resp = await fetch(url, { cache: 'no-store', signal });
  if (!resp.ok) return null;
  const text = (await resp.text()).trim();
  const cleaned = text.replace(/^[a-zA-Z_$][\w$]*\s*\(/, '').replace(/\)\s*;?\s*$/, '');
  const data = JSON.parse(cleaned) as EurozetPayload;
  return data.now ? { title: data.now.title ?? '', artist: data.now.artist ?? '' } : null;
}

async function fetchEska(
  station: Station,
  _activeStreamUrl: string | undefined,
  signal: AbortSignal,
): Promise<NowPlayingTrack | null> {
  for (const url of [station.nowPlaying.url, station.nowPlaying.fallbackUrl]) {
    try {
      const list = await fetchJson<EskaTrackItem[]>(url, signal);
      if (list) return pickCurrentEskaTrack(list);
    } catch {
      // try next URL
    }
  }
  return null;
}

async function fetchIcyMetadata(
  station: Station,
  activeStreamUrl: string | undefined,
  signal: AbortSignal,
): Promise<NowPlayingTrack | null> {
  const streamUrl = activeStreamUrl ?? station.streams[0];
  if (!streamUrl) return null;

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

export const METADATA_PROVIDERS: Record<NowPlayingType, MetadataProvider> = {
  onlineradiobox: fetchOnlineRadioBox,
  rmfon: fetchRmfOn,
  eurozet: fetchEurozet,
  eska: fetchEska,
  icy: fetchIcyMetadata,
};
