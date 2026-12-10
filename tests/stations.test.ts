import { describe, expect, it } from 'vite-plus/test';
import { buildStationList, findStationById } from '../src/stations';

describe('stations', () => {
  it('prepends OFF sentinel and filters invalid configs', () => {
    const list = buildStationList([
      {
        id: 'eska',
        name: 'ESKA',
        streams: ['https://example.com/live.mp3'],
      },
      {
        id: 'broken',
        name: 'No Streams',
        streams: [],
      },
    ]);

    expect(list).toHaveLength(2);
    expect(list[0]?.id).toBe('off');
    expect(list[1]).toMatchObject({
      id: 'eska',
      name: 'ESKA',
      meta: 'LIVE',
      logo: 'resources/logo-off.svg',
      nowPlaying: { type: 'icy' },
    });
  });

  it('falls back to OFF sentinel when station id is unknown', () => {
    const list = buildStationList([]);
    expect(findStationById(list, 'missing').id).toBe('off');
  });
});
