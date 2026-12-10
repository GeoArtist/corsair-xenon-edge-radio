export type EqualizerStyle = 'Green to Red' | 'Liquid Green';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export type NowPlayingType = 'onlineradiobox' | 'rmfon' | 'eurozet' | 'eska' | 'icy';

interface NowPlayingConfig {
  type: NowPlayingType;
  url?: string;
  fallbackUrl?: string;
}

export interface StationConfigInput {
  id: string;
  name: string;
  meta?: string;
  logo?: string;
  streams: string[];
  nowPlaying?: NowPlayingConfig;
}

export interface Station {
  id: string;
  name: string;
  meta: string;
  logo: string;
  streams: string[];
  nowPlaying: NowPlayingConfig;
}

export interface NowPlayingTrack {
  title: string;
  artist: string;
}

export interface PersistedState {
  volumePercent: number;
  lastPlayedStationId: string;
}

export interface ThemePalette {
  equalizerStyle: EqualizerStyle;
  accentRgb: RgbColor;
  greenRgb: RgbColor;
}

interface IcueEvents {
  onICUEInitialized: () => void;
  onDataUpdated: () => void;
}

declare global {
  var backgroundColor: string | undefined;
  var cardColor: string | undefined;
  var cardOpacity: number | string | undefined;
  var accentColor: string | undefined;
  var liquidGlass: boolean | string | number | undefined;
  var equalizerStyle: string | number | undefined;
  var iCUE_initialized: boolean | undefined;

  interface Window {
    RADIO_STATIONS?: StationConfigInput[];
    icueEvents?: IcueEvents;
    webkitAudioContext?: typeof AudioContext;
  }
}
