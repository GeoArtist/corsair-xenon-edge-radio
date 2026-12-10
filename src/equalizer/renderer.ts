import type { RgbColor, ThemePalette } from '../types';
import { clamp } from '../utils/math';
import type { BarState } from './physics';

interface ColorStop extends RgbColor {
  pos: number;
}

interface CachedGradients {
  key: string;
  barGrad: CanvasGradient;
  trailGrad: CanvasGradient;
  isLiquidGreen: boolean;
}

interface FrameGeometry {
  width: number;
  height: number;
  padX: number;
  padTop: number;
  padBottom: number;
  usableH: number;
  gap: number;
  barW: number;
}

const SPECTRUM_STOPS: readonly ColorStop[] = [
  { pos: 0.0, r: 93, g: 221, b: 50 },
  { pos: 0.36, r: 250, g: 204, b: 21 },
  { pos: 0.68, r: 251, g: 146, b: 60 },
  { pos: 1.0, r: 255, g: 69, b: 58 },
];

export function sampleSpectrumRgb(level: number): RgbColor {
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

function buildGeometry(width: number, height: number, barCount: number): FrameGeometry {
  const padX = 16;
  const padTop = 14;
  const padBottom = 14;
  const usableW = width - padX * 2;
  const usableH = Math.max(16, height - padTop - padBottom);
  const gap = Math.max(4, Math.floor(usableW * 0.012));
  const barW = Math.max(4, (usableW - gap * (barCount - 1)) / barCount);
  return { width, height, padX, padTop, padBottom, usableH, gap, barW };
}

export class EqualizerRenderer {
  private gradientCache: CachedGradients | null = null;

  public constructor(private readonly ctx: CanvasRenderingContext2D) {}

  public render(
    width: number,
    height: number,
    bars: readonly BarState[],
    palette: ThemePalette,
  ): void {
    this.ctx.clearRect(0, 0, width, height);
    this.drawGrid(width, height);

    const geom = buildGeometry(width, height, bars.length);
    const grads = this.getGradients(geom.height, geom.padTop, geom.padBottom, palette);

    for (let i = 0; i < bars.length; i++) {
      const state = bars[i];
      if (!state) continue;
      this.drawBarColumn(i, state, geom, grads, palette);
    }
  }

  private drawGrid(width: number, height: number): void {
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    this.ctx.lineWidth = 1;
    const gridLines = 4;
    for (let g = 1; g <= gridLines; g++) {
      const gy = Math.round((height / (gridLines + 1)) * g) + 0.5;
      this.ctx.beginPath();
      this.ctx.moveTo(10, gy);
      this.ctx.lineTo(width - 10, gy);
      this.ctx.stroke();
    }
  }

  private getGradients(
    height: number,
    padTop: number,
    padBottom: number,
    palette: ThemePalette,
  ): CachedGradients {
    const { accentRgb: a, greenRgb: g } = palette;
    const key = `${height}|${palette.equalizerStyle}|${a.r},${a.g},${a.b}|${g.r},${g.g},${g.b}`;
    if (this.gradientCache?.key === key) {
      return this.gradientCache;
    }

    const isLiquidGreen = palette.equalizerStyle === 'Liquid Green';
    const barGrad = this.ctx.createLinearGradient(0, height - padBottom, 0, padTop);
    const trailGrad = this.ctx.createLinearGradient(0, height - padBottom, 0, padTop);

    if (isLiquidGreen) {
      barGrad.addColorStop(0.0, `rgba(${g.r}, ${g.g}, ${g.b}, 0.14)`);
      barGrad.addColorStop(0.55, `rgba(${g.r}, ${g.g}, ${g.b}, 0.42)`);
      barGrad.addColorStop(1.0, `rgba(${a.r}, ${a.g}, ${a.b}, 0.72)`);
      trailGrad.addColorStop(0.0, `rgba(${g.r}, ${g.g}, ${g.b}, 0.05)`);
      trailGrad.addColorStop(1.0, `rgba(${a.r}, ${a.g}, ${a.b}, 0.20)`);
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

    this.gradientCache = { key, barGrad, trailGrad, isLiquidGreen };
    return this.gradientCache;
  }

  private drawBarColumn(
    index: number,
    state: BarState,
    geom: FrameGeometry,
    grads: CachedGradients,
    palette: ThemePalette,
  ): void {
    const x = geom.padX + index * (geom.barW + geom.gap);
    const radius = Math.min(4, geom.barW / 2);

    if (state.trail > state.bar + 0.008 && state.trail > 0.04) {
      const trailH = Math.max(4, state.trail * geom.usableH);
      this.ctx.fillStyle = grads.trailGrad;
      drawRoundedRect(
        this.ctx,
        x,
        geom.height - geom.padBottom - trailH,
        geom.barW,
        trailH,
        radius,
      );
      this.ctx.fill();
    }

    const barH = Math.max(4, state.bar * geom.usableH);
    const y = geom.height - geom.padBottom - barH;
    this.drawBarBody(x, y, geom.barW, barH, radius, state.bar, grads, palette);

    if (grads.isLiquidGreen && state.bar > 0.04) {
      const { r, g, b } = palette.accentRgb;
      this.ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.92)`;
      drawRoundedRect(this.ctx, x, y, geom.barW, 2.5, 1.25);
      this.ctx.fill();
    }

    if (state.peak > 0.06) {
      const capY = Math.max(
        geom.padTop,
        geom.height - geom.padBottom - state.peak * geom.usableH - 4,
      );
      const capRgb = grads.isLiquidGreen ? palette.accentRgb : sampleSpectrumRgb(state.peak);
      const alpha = grads.isLiquidGreen ? 0.6 : 0.68;
      this.ctx.fillStyle = `rgba(${capRgb.r}, ${capRgb.g}, ${capRgb.b}, ${alpha})`;
      drawRoundedRect(this.ctx, x, capY, geom.barW, 2.2, 1.1);
      this.ctx.fill();
    }
  }

  private drawBarBody(
    x: number,
    y: number,
    barW: number,
    barH: number,
    radius: number,
    barLevel: number,
    grads: CachedGradients,
    palette: ThemePalette,
  ): void {
    this.ctx.save();
    if (barLevel > 0.04) {
      const glowRgb = grads.isLiquidGreen ? palette.greenRgb : sampleSpectrumRgb(barLevel);
      const alpha = grads.isLiquidGreen ? 0.2 : 0.26;
      this.ctx.shadowColor = `rgba(${glowRgb.r}, ${glowRgb.g}, ${glowRgb.b}, ${alpha})`;
      this.ctx.shadowBlur = grads.isLiquidGreen ? 5 : 6;
      this.ctx.fillStyle = grads.barGrad;
    } else {
      this.ctx.fillStyle = 'rgba(93, 221, 50, 0.14)';
    }
    drawRoundedRect(this.ctx, x, y, barW, barH, radius);
    this.ctx.fill();
    this.ctx.restore();
  }
}
