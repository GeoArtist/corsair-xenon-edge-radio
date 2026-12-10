import type { ThemePalette } from '../types';
import { AudioFrequencyGraph } from './audio-graph';
import {
  type BarState,
  computeBarCount,
  createEmptyBars,
  sampleSyntheticTarget,
  seedDemoBarStates,
  stepBarState,
} from './physics';
import { EqualizerRenderer } from './renderer';

interface EqualizerStateProvider {
  isPlaying: () => boolean;
  isCorsEnabled: () => boolean;
  getVolumeScale: () => number;
  getPalette: () => ThemePalette;
}

export class AudioEqualizer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly graph: AudioFrequencyGraph;
  private readonly renderer: EqualizerRenderer;
  private readonly reducedMotion: boolean;
  private bars: BarState[] = [];
  private stageWidth = 0;
  private stageHeight = 0;

  public constructor(
    private readonly stage: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    audioElement: HTMLAudioElement,
    private readonly state: EqualizerStateProvider,
  ) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.graph = new AudioFrequencyGraph(audioElement);
    this.renderer = new EqualizerRenderer(context);
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.syncCanvasSize();
    this.observeStageResize();
  }

  public ensureAudioGraph(): void {
    this.graph.ensureConnected();
  }

  public seedDemoBars(): void {
    this.syncCanvasSize();
    this.bars = seedDemoBarStates(computeBarCount(this.stageWidth || this.stage.clientWidth));
  }

  public start(): void {
    const frame = (now: number): void => {
      window.requestAnimationFrame(frame);
      this.drawFrame(now);
    };
    window.requestAnimationFrame(frame);
  }

  private observeStageResize(): void {
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => this.syncCanvasSize());
      observer.observe(this.stage);
    } else {
      window.addEventListener('resize', () => this.syncCanvasSize());
    }
  }

  private syncCanvasSize(): void {
    const rect = this.stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    this.stageWidth = w;
    this.stageHeight = h;

    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  private drawFrame(now: number): void {
    if (this.stageWidth <= 0 || this.stageHeight <= 0) {
      this.syncCanvasSize();
      if (this.stageWidth <= 0 || this.stageHeight <= 0) return;
    }

    const barCount = computeBarCount(this.stageWidth);
    if (this.bars.length !== barCount) {
      this.bars = createEmptyBars(barCount);
    }

    const playing = this.state.isPlaying();
    const hasRealSignal = playing && this.state.isCorsEnabled() && this.graph.captureSpectrum();
    const timeSec = now * 0.001;
    const volScale = this.state.getVolumeScale();

    for (let i = 0; i < barCount; i++) {
      const prev = this.bars[i] ?? { bar: 0, trail: 0, peak: 0 };
      const target = !playing
        ? 0
        : hasRealSignal
          ? this.graph.sampleBar(i, barCount)
          : sampleSyntheticTarget(i, timeSec, volScale, this.reducedMotion);
      this.bars[i] = stepBarState(prev, target, this.reducedMotion);
    }

    this.renderer.render(this.stageWidth, this.stageHeight, this.bars, this.state.getPalette());
  }
}
