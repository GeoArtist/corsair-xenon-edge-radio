import { clamp } from '../utils/math';

export class AudioFrequencyGraph {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;

  public constructor(private readonly audioElement: HTMLAudioElement) {}

  public ensureConnected(): void {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => undefined);
      }
      return;
    }

    const AudioCtxCtor = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioCtxCtor) return;

    try {
      const ctx = new AudioCtxCtor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      analyser.minDecibels = -88;
      analyser.maxDecibels = -18;

      const source = ctx.createMediaElementSource(this.audioElement);
      source.connect(analyser);
      analyser.connect(ctx.destination);

      this.audioCtx = ctx;
      this.analyser = analyser;
      this.freqData = new Uint8Array(analyser.frequencyBinCount);
    } catch {
      this.audioCtx = null;
      this.analyser = null;
    }
  }

  public captureSpectrum(): boolean {
    if (!this.analyser || !this.freqData) return false;
    this.analyser.getByteFrequencyData(this.freqData);
    return this.freqData.some((v) => v > 2);
  }

  public sampleBar(index: number, barCount: number): number {
    if (!this.freqData) return 0;
    const ratio0 = index / barCount;
    const ratio1 = (index + 1) / barCount;
    const maxBin = Math.min(this.freqData.length - 1, 96);
    const b0 = Math.max(1, Math.floor(Math.pow(ratio0, 1.45) * maxBin));
    const b1 = Math.max(b0 + 1, Math.floor(Math.pow(ratio1, 1.45) * maxBin));

    let sum = 0;
    let count = 0;
    for (let b = b0; b < b1 && b < this.freqData.length; b++) {
      sum += this.freqData[b] ?? 0;
      count += 1;
    }
    const avg = count > 0 ? sum / count / 255 : 0;
    return clamp(avg * (0.94 + ratio0 * 0.44), 0.04, 1);
  }
}
