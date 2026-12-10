import type { Station, StationConfigInput } from './types';

const OFF_STATION: Station = {
  id: 'off',
  name: 'Off',
  meta: 'OFF',
  logo: 'resources/logo-off.svg',
  streams: [],
  nowPlaying: { type: 'icy' },
};

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function buildStationList(configured: StationConfigInput[] | undefined): Station[] {
  const source = Array.isArray(configured) ? configured : [];
  const normalized: Station[] = source
    .filter((s): s is StationConfigInput =>
      Boolean(s && s.id && s.name && Array.isArray(s.streams) && s.streams.length > 0),
    )
    .map((s) => ({
      id: String(s.id),
      name: String(s.name),
      meta: s.meta ? String(s.meta) : 'LIVE',
      logo: s.logo ? String(s.logo) : 'resources/logo-off.svg',
      streams: s.streams.map(String),
      nowPlaying: s.nowPlaying && typeof s.nowPlaying === 'object' ? s.nowPlaying : { type: 'icy' },
    }));

  return [OFF_STATION, ...normalized];
}

export function findStationById(stations: readonly Station[], id: string): Station {
  return stations.find((s) => s.id === id) ?? OFF_STATION;
}
