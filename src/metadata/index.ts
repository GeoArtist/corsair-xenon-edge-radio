import type { NowPlayingTrack, Station } from '../types';
import { METADATA_PROVIDERS } from './providers';

interface CachedTrack extends NowPlayingTrack {
  fetchedAt: number;
}

const CACHE_TTL_MS = 25_000;
const POLL_INTERVAL_MS = 15_000;
const FETCH_TIMEOUT_MS = 8000;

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
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      this.onTrack({ title: cached.title, artist: cached.artist });
    }

    void this.pollOnce(station, activeStreamUrl, currentToken);
    this.pollTimer = window.setInterval(() => {
      void this.pollOnce(station, activeStreamUrl, currentToken);
    }, POLL_INTERVAL_MS);
  }

  private async pollOnce(
    station: Station,
    activeStreamUrl: string | undefined,
    expectedToken: number,
  ): Promise<void> {
    if (station.id === 'off' || expectedToken !== this.token) return;

    this.abortController?.abort();
    const ctrl = new AbortController();
    this.abortController = ctrl;
    const timeoutId = window.setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);

    try {
      const provider = METADATA_PROVIDERS[station.nowPlaying.type];
      const track = await provider(station, activeStreamUrl, ctrl.signal);
      if (expectedToken !== this.token || !track) return;

      this.cache.set(station.id, { ...track, fetchedAt: Date.now() });
      this.onTrack(track);
    } catch {
      // metadata lookup is best-effort
    } finally {
      window.clearTimeout(timeoutId);
      if (this.abortController === ctrl) {
        this.abortController = null;
      }
    }
  }
}
