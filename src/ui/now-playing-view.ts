import { formatDisplayText, isAdPlaceholder } from '../metadata/text';
import type { NowPlayingTrack } from '../types';

interface StatusElements {
  nowPlaying: HTMLElement;
  nowPlayingTitle: HTMLElement;
  nowPlayingArtist: HTMLElement;
  errorBanner: HTMLElement;
  errorText: HTMLElement;
}

export class StatusView {
  public constructor(private readonly els: StatusElements) {}

  public showError(msg: string): void {
    this.els.errorText.textContent = msg;
    this.els.errorBanner.classList.remove('hidden');
  }

  public clearError(): void {
    this.els.errorText.textContent = '';
    this.els.errorBanner.classList.add('hidden');
  }

  public renderNowPlaying(track: NowPlayingTrack | null): void {
    const cleanTitle = track ? formatDisplayText(track.title) : '';
    const cleanArtist = track ? formatDisplayText(track.artist) : '';

    if (!cleanTitle || isAdPlaceholder(cleanTitle)) {
      this.els.nowPlayingTitle.textContent = '';
      this.els.nowPlayingArtist.textContent = '';
      this.els.nowPlaying.classList.add('hidden');
      return;
    }

    this.els.nowPlayingTitle.textContent = cleanTitle;
    if (cleanArtist && !isAdPlaceholder(cleanArtist)) {
      this.els.nowPlayingArtist.textContent = cleanArtist;
      this.els.nowPlayingArtist.classList.remove('hidden');
    } else {
      this.els.nowPlayingArtist.textContent = '';
      this.els.nowPlayingArtist.classList.add('hidden');
    }
    this.els.nowPlaying.classList.remove('hidden');
  }
}
