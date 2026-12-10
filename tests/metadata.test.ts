import { describe, expect, it } from 'vite-plus/test';
import { parseZprNowPlaying } from '../src/metadata/providers';
import { formatDisplayText, isAdPlaceholder, splitArtistTitle } from '../src/metadata/text';

describe('metadata/text', () => {
  it('splits Artist - Title strings cleanly', () => {
    expect(splitArtistTitle('The Weeknd - Blinding Lights')).toEqual({
      artist: 'The Weeknd',
      title: 'Blinding Lights',
    });
    expect(splitArtistTitle('Solo Track')).toEqual({
      artist: '',
      title: 'Solo Track',
    });
  });

  it('converts ALL-CAPS including Polish diacritics to Title Case', () => {
    expect(formatDisplayText('SANAH - KRÓLOWA DRAM')).toBe('Sanah - Królowa Dram');
    expect(formatDisplayText('Blinding Lights')).toBe('Blinding Lights');
    expect(formatDisplayText('  extra   spaces  ')).toBe('extra spaces');
  });

  it('detects commercial and station-name placeholders', () => {
    expect(isAdPlaceholder('REKLAMA')).toBe(true);
    expect(isAdPlaceholder('Wiadomości')).toBe(true);
    expect(isAdPlaceholder('RMF FM')).toBe(true);
    expect(isAdPlaceholder('Blinding Lights')).toBe(false);
  });
});

describe('metadata/providers parseZprNowPlaying', () => {
  it('extracts live title and joined artists from Grupa ZPR Media payload', () => {
    expect(
      parseZprNowPlaying({
        current: { name: 'Dangerous', artists: ['Kardinal Offishall', 'Akon'] },
      }),
    ).toEqual({ title: 'Dangerous', artist: 'Kardinal Offishall, Akon' });
  });

  it('returns empty track during commercial breaks when current is null', () => {
    expect(parseZprNowPlaying({ current: null })).toEqual({ title: '', artist: '' });
  });
});
