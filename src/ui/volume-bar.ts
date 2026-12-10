import { clamp } from '../utils/math';

interface VolumeElements {
  muteBtn: HTMLButtonElement;
  volIconOn: HTMLElement;
  volIconOff: HTMLElement;
  slider: HTMLInputElement;
  valueLabel: HTMLElement;
}

interface VolumeCallbacks {
  onVolumeChange: (volumePercent: number, muted: boolean, persist: boolean) => void;
}

export class VolumeBarView {
  private volumePercent: number;
  private muted = false;

  public constructor(
    private readonly els: VolumeElements,
    initialVolumePercent: number,
    private readonly callbacks: VolumeCallbacks,
  ) {
    this.volumePercent = clamp(initialVolumePercent, 0, 100);
    this.bindEvents();
  }

  public getVolumePercent(): number {
    return this.volumePercent;
  }

  public getVisualScale(): number {
    return this.muted ? 0.06 : Math.max(0.2, this.volumePercent / 100);
  }

  public setState(volumePercent: number, muted: boolean): void {
    this.volumePercent = clamp(volumePercent, 0, 100);
    this.muted = muted;
    this.render(false);
  }

  public render(persist = false): void {
    const shown = this.muted ? 0 : this.volumePercent;
    this.els.slider.value = String(this.volumePercent);
    this.els.slider.style.setProperty('--vol-pct', `${shown}%`);
    this.els.valueLabel.textContent = `${shown}%`;

    const mutedVisual = this.muted || this.volumePercent === 0;
    this.els.volIconOn.classList.toggle('hidden', mutedVisual);
    this.els.volIconOff.classList.toggle('hidden', !mutedVisual);
    this.els.muteBtn.classList.toggle('is-muted', mutedVisual);
    this.els.valueLabel.classList.toggle('is-muted', mutedVisual);

    this.callbacks.onVolumeChange(this.volumePercent, this.muted, persist);
  }

  private bindEvents(): void {
    this.els.slider.addEventListener('input', () => {
      this.volumePercent = clamp(Number(this.els.slider.value), 0, 100);
      if (this.volumePercent > 0 && this.muted) {
        this.muted = false;
      }
      this.render(true);
    });

    this.els.muteBtn.addEventListener('click', () => {
      this.muted = !this.muted;
      this.render(false);
    });
  }
}
