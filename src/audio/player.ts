import type { Station } from '../types';

interface PlayerCallbacks {
  onBeforeCorsPlay: () => void;
  onPlaying: (station: Station, streamUrl: string) => void;
  onStopped: () => void;
  onAutoplayBlocked: () => void;
  onError: (message: string) => void;
}

const CONNECT_TIMEOUT_MS = 8000;

export class RadioPlayer {
  private activeAudio: HTMLAudioElement;
  private activeStation: Station | null = null;
  private currentStreamIndex = 0;
  private playbackToken = 0;
  private connectTimeout: number | null = null;
  private playing = false;
  private corsEnabled = true;

  public constructor(
    private readonly audioCors: HTMLAudioElement,
    private readonly audioFallback: HTMLAudioElement,
    private readonly callbacks: PlayerCallbacks,
  ) {
    this.activeAudio = audioCors;
    this.bindAudioEvents(audioCors);
    this.bindAudioEvents(audioFallback);
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public isCorsEnabled(): boolean {
    return this.corsEnabled;
  }

  public getCurrentStreamUrl(): string | undefined {
    if (!this.activeStation) return undefined;
    return this.activeStation.streams[this.currentStreamIndex] ?? this.activeStation.streams[0];
  }

  public setVolume(volumePercent: number, muted: boolean): void {
    const level = muted ? 0 : volumePercent / 100;
    for (const el of [this.audioCors, this.audioFallback]) {
      el.volume = level;
      el.muted = muted;
    }
  }

  public play(station: Station): void {
    this.playbackToken += 1;
    this.activeStation = station;
    this.playing = false;
    this.tryStreamUrl(station, 0, this.playbackToken, true);
  }

  public stop(): void {
    this.playbackToken += 1;
    this.activeStation = null;
    this.playing = false;
    this.clearConnectTimeout();
    this.stopAllAudioElements();
    this.callbacks.onStopped();
  }

  private bindAudioEvents(el: HTMLAudioElement): void {
    el.addEventListener('playing', () => {
      if (el !== this.activeAudio || !this.activeStation) return;
      this.clearConnectTimeout();
      this.playing = true;
      this.callbacks.onPlaying(this.activeStation, this.getCurrentStreamUrl() ?? '');
    });

    el.addEventListener('pause', () => {
      if (el === this.activeAudio && !this.activeStation) {
        this.playing = false;
      }
    });

    el.addEventListener('error', () => {
      if (el !== this.activeAudio || !this.activeStation) return;
      this.playing = false;
      this.failover(
        this.activeStation,
        this.currentStreamIndex,
        this.playbackToken,
        this.corsEnabled,
      );
    });
  }

  private clearConnectTimeout(): void {
    if (this.connectTimeout !== null) {
      window.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
  }

  private stopAllAudioElements(): void {
    for (const el of [this.audioCors, this.audioFallback]) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
  }

  private failover(station: Station, failedIndex: number, token: number, wasCors: boolean): void {
    if (token !== this.playbackToken || failedIndex !== this.currentStreamIndex) return;
    this.clearConnectTimeout();
    if (wasCors) {
      this.tryStreamUrl(station, failedIndex, token, false);
      return;
    }
    this.tryStreamUrl(station, failedIndex + 1, token, true);
  }

  private tryStreamUrl(
    station: Station,
    streamIndex: number,
    token: number,
    useCors: boolean,
  ): void {
    if (token !== this.playbackToken) return;

    const url = station.streams[streamIndex];
    if (!url) {
      this.playing = false;
      this.callbacks.onError(
        `Failed to connect to ${station.name}. Check network or iCUE permissions.`,
      );
      return;
    }

    this.currentStreamIndex = streamIndex;
    this.corsEnabled = useCors;
    this.clearConnectTimeout();
    this.stopAllAudioElements();

    this.activeAudio = useCors ? this.audioCors : this.audioFallback;
    if (useCors) {
      this.callbacks.onBeforeCorsPlay();
    }

    this.activeAudio.src = url;
    this.activeAudio.load();

    this.connectTimeout = window.setTimeout(() => {
      if (token !== this.playbackToken) return;
      if (this.activeAudio.readyState < 2 || this.activeAudio.paused) {
        this.failover(station, streamIndex, token, useCors);
      }
    }, CONNECT_TIMEOUT_MS);

    void this.activeAudio.play().catch((err: unknown) => {
      this.handlePlayError(err, station, streamIndex, token, useCors);
    });
  }

  private handlePlayError(
    err: unknown,
    station: Station,
    streamIndex: number,
    token: number,
    useCors: boolean,
  ): void {
    if (token !== this.playbackToken) return;
    const errName = err instanceof DOMException ? err.name : '';
    if (errName === 'AbortError') return;
    this.clearConnectTimeout();
    if (errName === 'NotAllowedError') {
      this.playing = false;
      this.callbacks.onAutoplayBlocked();
      return;
    }
    this.failover(station, streamIndex, token, useCors);
  }
}
