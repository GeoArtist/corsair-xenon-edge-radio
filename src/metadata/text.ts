import type { NowPlayingTrack } from '../types';

const AD_PLACEHOLDER_RE =
  /^(reklama|reklamy|stop_ad_break|ad_break|advert|commercial|wiadomo[sś]ci|fakty|serwis|eska|rmf\s*fm|radio\s*zet)$/i;

export function splitArtistTitle(raw: string): NowPlayingTrack {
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
