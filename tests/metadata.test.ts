import { describe, expect, it } from 'vite-plus/test';
import { pickCurrentEskaTrack } from '../src/metadata/providers';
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

describe('metadata/providers pickCurrentEskaTrack', () => {
  it('picks the active song closest to nowMs', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const track = pickCurrentEskaTrack(
      [
        {
          name: 'Old Track',
          start_time: '2026-12-10T11:50:00Z',
          end_time: '2026-12-10T11:54:00Z',
          artists: [{ name: 'Artist A' }],
        },
        {
          name: 'Active Track',
          start_time: '2026-12-10T11:58:00Z',
          end_time: '2026-12-10T12:02:00Z',
          artists: [{ name: 'Artist B' }, { name: 'Feat C' }],
        },
      ],
      now,
    );
    expect(track).toEqual({ title: 'Active Track', artist: 'Artist B, Feat C' });
  });
});
