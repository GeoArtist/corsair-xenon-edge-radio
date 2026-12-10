import { clamp } from './stations';
import type { RgbColor, ThemePalette } from './types';

interface ColorStop extends RgbColor {
  pos: number;
}

const SPECTRUM_STOPS: readonly ColorStop[] = [
  { pos: 0.0, r: 93, g: 221, b: 50 }, // #5ddd32 Bright Green
  { pos: 0.36, r: 250, g: 204, b: 21 }, // #facc15 Yellow
  { pos: 0.68, r: 251, g: 146, b: 60 }, // #fb923c Orange
  { pos: 1.0, r: 255, g: 69, b: 58 }, // #ff453a Red
];

function sampleSpectrumRgb(level: number): RgbColor {
  const t = clamp(level, 0, 1);
  for (let i = 0; i < SPECTRUM_STOPS.length - 1; i++) {
    const a = SPECTRUM_STOPS[i];
    const b = SPECTRUM_STOPS[i + 1];
    if (a && b && t >= a.pos && t <= b.pos) {
      const f = (t - a.pos) / (b.pos - a.pos || 1);
      return {
        r: Math.round(a.r + (b.r - a.r) * f),
        g: Math.round(a.g + (b.g - a.g) * f),
        b: Math.round(a.b + (b.b - a.b) * f),
      };
    }
  }
  const last = SPECTRUM_STOPS.at(-1) ?? { r: 255, g: 69, b: 58 };
  return { r: last.r, g: last.g, b: last.b };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

interface EqualizerStateProvider {
  isPlaying: () => boolean;
  isCorsEnabled: () => boolean;
  getVolumeScale: () => number;
  getPalette: () => ThemePalette;
}

export class AudioEqualizer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly reducedMotion: boolean;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private barValues: number[] = [];
  private trailValues: number[] = [];
  private peakValues: number[] = [];

  public constructor(
    private readonly stage: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly audioElement: HTMLAudioElement,
    private readonly state: EqualizerStateProvider,
  ) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  public ensureAudioGraph(): void {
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

  public seedDemoBars(): void {
    const count = clamp(Math.floor(this.stage.clientWidth / 24), 16, 40);
    this.barValues = Array.from({ length: count }, () => 0);
    this.trailValues = Array.from({ length: count }, () => 0);
    this.peakValues = Array.from({ length: count }, () => 0);

    for (let i = 0; i < count; i++) {
      const n = i / Math.max(1, count - 1);
      const env = Math.pow(1 - n, 0.72);
      const val = clamp(
        env * (0.58 + 0.36 * Math.sin(i * 0.62 + 0.5) + 0.14 * Math.cos(i * 1.35)),
        0.05,
        0.94,
      );
      const trailBoost = i % 3 === 0 ? 0.16 : i % 2 === 0 ? 0.09 : 0.04;
      this.barValues[i] = val;
      this.trailValues[i] = clamp(val + trailBoost, val, 0.96);
      this.peakValues[i] = clamp(val + trailBoost + 0.03, val, 0.98);
    }
  }

  public start(): void {
    const frame = (now: number): void => {
      window.requestAnimationFrame(frame);
      this.drawFrame(now);
    };
    window.requestAnimationFrame(frame);
  }

  private resizeCanvas(): void {
    const rect = this.stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  private createGradients(
    h: number,
    padTop: number,
    padBottom: number,
    palette: ThemePalette,
  ): { barGrad: CanvasGradient; trailGrad: CanvasGradient; isLiquidGreen: boolean } {
    const isLiquidGreen = palette.equalizerStyle === 'Liquid Green';
    const barGrad = this.ctx.createLinearGradient(0, h - padBottom, 0, padTop);
    const trailGrad = this.ctx.createLinearGradient(0, h - padBottom, 0, padTop);

    if (isLiquidGreen) {
      const { r: gR, g: gG, b: gB } = palette.greenRgb;
      const { r: aR, g: aG, b: aB } = palette.accentRgb;
      barGrad.addColorStop(0.0, `rgba(${gR}, ${gG}, ${gB}, 0.14)`);
      barGrad.addColorStop(0.55, `rgba(${gR}, ${gG}, ${gB}, 0.42)`);
      barGrad.addColorStop(1.0, `rgba(${aR}, ${aG}, ${aB}, 0.72)`);

      trailGrad.addColorStop(0.0, `rgba(${gR}, ${gG}, ${gB}, 0.05)`);
      trailGrad.addColorStop(1.0, `rgba(${aR}, ${aG}, ${aB}, 0.20)`);
    } else {
      barGrad.addColorStop(0.0, 'rgba(93, 221, 50, 0.72)');
      barGrad.addColorStop(0.36, 'rgba(250, 204, 21, 0.76)');
      barGrad.addColorStop(0.68, 'rgba(251, 146, 60, 0.78)');
      barGrad.addColorStop(1.0, 'rgba(255, 69, 58, 0.82)');

      trailGrad.addColorStop(0.0, 'rgba(93, 221, 50, 0.20)');
      trailGrad.addColorStop(0.36, 'rgba(250, 204, 21, 0.21)');
      trailGrad.addColorStop(0.68, 'rgba(251, 146, 60, 0.22)');
      trailGrad.addColorStop(1.0, 'rgba(255, 69, 58, 0.24)');
    }

    return { barGrad, trailGrad, isLiquidGreen };
  }

  private sampleBarTarget(
    index: number,
    barCount: number,
    hasRealSignal: boolean,
    timeSec: number,
    volScale: number,
  ): number {
    if (!this.state.isPlaying()) return 0;

    if (hasRealSignal && this.freqData) {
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
      return clamp(avg * (0.94 + (index / barCount) * 0.44), 0.04, 1);
    }

    if (this.reducedMotion) {
      return 0.25 * volScale;
    }

    const wave =
      0.35 +
      0.25 * Math.sin(timeSec * 3.2 + index * 0.45) +
      0.2 * Math.sin(timeSec * 5.1 - index * 0.31) +
      0.15 * Math.cos(timeSec * 2.1 + index * 0.8);
    return clamp(wave * volScale, 0.06, 0.92);
  }

  private drawGrid(w: number, h: number): void {
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    this.ctx.lineWidth = 1;
    const gridLines = 4;
    for (let g = 1; g <= gridLines; g++) {
      const gy = Math.round((h / (gridLines + 1)) * g) + 0.5;
      this.ctx.beginPath();
      this.ctx.moveTo(10, gy);
      this.ctx.lineTo(w - 10, gy);
      this.ctx.stroke();
    }
  }

  private drawFrame(now: number): void {
    this.resizeCanvas();
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    if (w <= 0 || h <= 0) return;

    this.ctx.clearRect(0, 0, w, h);
    this.drawGrid(w, h);

    const barCount = clamp(Math.floor(w / 24), 16, 40);
    if (this.barValues.length !== barCount) {
      this.barValues = Array.from({ length: barCount }, () => 0);
      this.trailValues = Array.from({ length: barCount }, () => 0);
      this.peakValues = Array.from({ length: barCount }, () => 0);
    }

    let hasRealSignal = false;
    if (this.state.isPlaying() && this.analyser && this.freqData && this.state.isCorsEnabled()) {
      this.analyser.getByteFrequencyData(this.freqData);
      hasRealSignal = this.freqData.some((v) => v > 2);
    }

    const padX = 16;
    const padTop = 14;
    const padBottom = 14;
    const usableW = w - padX * 2;
    const usableH = Math.max(16, h - padTop - padBottom);
    const gap = Math.max(4, Math.floor(usableW * 0.012));
    const barW = Math.max(4, (usableW - gap * (barCount - 1)) / barCount);

    const palette = this.state.getPalette();
    const { barGrad, trailGrad, isLiquidGreen } = this.createGradients(
      h,
      padTop,
      padBottom,
      palette,
    );
    const timeSec = now * 0.001;
    const volScale = this.state.getVolumeScale();

    for (let i = 0; i < barCount; i++) {
      const target = this.sampleBarTarget(i, barCount, hasRealSignal, timeSec, volScale);
      const prevBar = this.barValues[i] ?? 0;
      const rise = this.reducedMotion ? 0.14 : 0.5;
      const fall = this.reducedMotion ? 0.08 : 0.28;
      const barVal = prevBar + (target - prevBar) * (target > prevBar ? rise : fall);
      this.barValues[i] = barVal;

      const prevTrail = this.trailValues[i] ?? 0;
      const trailVal =
        barVal >= prevTrail
          ? barVal
          : Math.max(
              barVal,
              prevTrail * (this.reducedMotion ? 0.985 : 0.966) -
                (this.reducedMotion ? 0.001 : 0.0022),
            );
      this.trailValues[i] = trailVal;

      const prevPeak = this.peakValues[i] ?? 0;
      const peakVal =
        barVal > prevPeak
          ? barVal
          : Math.max(trailVal, prevPeak - (this.reducedMotion ? 0.003 : 0.009));
      this.peakValues[i] = peakVal;

      const x = padX + i * (barW + gap);
      const r = Math.min(4, barW / 2);

      if (trailVal > barVal + 0.008 && trailVal > 0.04) {
        const trailH = Math.max(4, trailVal * usableH);
        this.ctx.fillStyle = trailGrad;
        drawRoundedRect(this.ctx, x, h - padBottom - trailH, barW, trailH, r);
        this.ctx.fill();
      }

      const barH = Math.max(4, barVal * usableH);
      const y = h - padBottom - barH;
      this.ctx.save();
      if (barVal > 0.04) {
        const glowRgb = isLiquidGreen ? palette.greenRgb : sampleSpectrumRgb(barVal);
        this.ctx.shadowColor = `rgba(${glowRgb.r}, ${glowRgb.g}, ${glowRgb.b}, ${isLiquidGreen ? 0.2 : 0.26})`;
        this.ctx.shadowBlur = isLiquidGreen ? 5 : 6;
        this.ctx.fillStyle = barGrad;
      } else {
        this.ctx.fillStyle = 'rgba(93, 221, 50, 0.14)';
      }
      drawRoundedRect(this.ctx, x, y, barW, barH, r);
      this.ctx.fill();
      this.ctx.restore();

      if (isLiquidGreen && barVal > 0.04) {
        const { r: aR, g: aG, b: aB } = palette.accentRgb;
        this.ctx.fillStyle = `rgba(${aR}, ${aG}, ${aB}, 0.92)`;
        drawRoundedRect(this.ctx, x, y, barW, 2.5, 1.25);
        this.ctx.fill();
      }

      if (peakVal > 0.06) {
        const capY = h - padBottom - peakVal * usableH - 4;
        const capRgb = isLiquidGreen ? palette.accentRgb : sampleSpectrumRgb(peakVal);
        this.ctx.fillStyle = `rgba(${capRgb.r}, ${capRgb.g}, ${capRgb.b}, ${isLiquidGreen ? 0.6 : 0.68})`;
        drawRoundedRect(this.ctx, x, Math.max(padTop, capY), barW, 2.2, 1.1);
        this.ctx.fill();
      }
    }
  }
}
