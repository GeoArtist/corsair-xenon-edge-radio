import { findStationById } from './stations';
import type { PersistedState, Station } from './types';
import { clamp } from './utils/math';

const STORAGE_KEY = 'xeneon_radio_v5_state';
const DEFAULT_VOLUME_PERCENT = 70;

export function loadPersistedState(stations: readonly Station[]): PersistedState {
  const fallbackStation = stations[1]?.id ?? 'off';
  const defaults: PersistedState = {
    volumePercent: DEFAULT_VOLUME_PERCENT,
    lastPlayedStationId: fallbackStation,
  };

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw) as Partial<PersistedState>;
    const volumePercent =
      typeof saved.volumePercent === 'number'
        ? clamp(Math.round(saved.volumePercent), 0, 100)
        : defaults.volumePercent;
    const lastPlayedStationId =
      typeof saved.lastPlayedStationId === 'string' &&
      findStationById(stations, saved.lastPlayedStationId).id !== 'off'
        ? saved.lastPlayedStationId
        : defaults.lastPlayedStationId;
    return { volumePercent, lastPlayedStationId };
  } catch {
    return defaults;
  }
}

export function savePersistedState(state: PersistedState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage may be unavailable in restricted hosts
  }
}
