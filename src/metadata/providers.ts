import type { NowPlayingTrack, NowPlayingType, Station } from '../types';
import { isAdPlaceholder, splitArtistTitle } from './text';

interface ZprNowPlayingPayload {
  current?: {
    name?: string;
    artists?: string[];
  } | null;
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

type MetadataProvider = (
  station: Station,
  activeStreamUrl: string | undefined,
  signal: AbortSignal,
) => Promise<NowPlayingTrack | null>;

async function fetchJson<T>(url: string | undefined, signal: AbortSignal): Promise<T | null> {
  if (!url) return null;
  const resp = await fetch(url, { cache: 'no-store', signal });
  if (!resp.ok) return null;
  return (await resp.json()) as T;
}

export function parseZprNowPlaying(payload: ZprNowPlayingPayload): NowPlayingTrack {
  const current = payload.current;
  if (!current?.name) {
    return { title: '', artist: '' };
  }
  const artist = Array.isArray(current.artists)
    ? current.artists
        .map((a) => a.trim())
        .filter(Boolean)
        .join(', ')
    : '';
  return { title: current.name, artist };
}

async function fetchZpr(
  station: Station,
  _activeStreamUrl: string | undefined,
  signal: AbortSignal,
): Promise<NowPlayingTrack | null> {
  const data = await fetchJson<ZprNowPlayingPayload>(station.nowPlaying.url, signal);
  return data ? parseZprNowPlaying(data) : null;
}

async function fetchRmfOn(
  station: Station,
  _activeStreamUrl: string | undefined,
  signal: AbortSignal,
): Promise<NowPlayingTrack | null> {
  const list = await fetchJson<RmfOnTrackItem[]>(station.nowPlaying.url, signal);
  if (!Array.isArray(list)) return null;
  const current = list.find((item) => item.order === 0);
  return current
    ? { title: current.title ?? '', artist: current.author ?? '' }
    : { title: '', artist: '' };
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
  return data.now
    ? { title: data.now.title ?? '', artist: data.now.artist ?? '' }
    : { title: '', artist: '' };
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
  zpr: fetchZpr,
  rmfon: fetchRmfOn,
  eurozet: fetchEurozet,
  icy: fetchIcyMetadata,
};
