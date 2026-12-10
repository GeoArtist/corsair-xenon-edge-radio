import { clamp } from '../utils/math';

export interface BarState {
  bar: number;
  trail: number;
  peak: number;
}

export function computeBarCount(width: number): number {
  return clamp(Math.floor(width / 24), 16, 40);
}

export function createEmptyBars(count: number): BarState[] {
  return Array.from({ length: count }, () => ({ bar: 0, trail: 0, peak: 0 }));
}

export function seedDemoBarStates(count: number): BarState[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i / Math.max(1, count - 1);
    const env = Math.pow(1 - n, 0.72);
    const bar = clamp(
      env * (0.58 + 0.36 * Math.sin(i * 0.62 + 0.5) + 0.14 * Math.cos(i * 1.35)),
      0.05,
      0.94,
    );
    const trailBoost = i % 3 === 0 ? 0.16 : i % 2 === 0 ? 0.09 : 0.04;
    const trail = clamp(bar + trailBoost, bar, 0.96);
    const peak = clamp(bar + trailBoost + 0.03, bar, 0.98);
    return { bar, trail, peak };
  });
}

export function sampleSyntheticTarget(
  index: number,
  timeSec: number,
  volScale: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion) {
    return 0.25 * volScale;
  }
  const wave =
    0.35 +
    0.25 * Math.sin(timeSec * 3.2 + index * 0.45) +
    0.2 * Math.sin(timeSec * 5.1 - index * 0.31) +
    0.15 * Math.cos(timeSec * 2.1 + index * 0.8);
  return clamp(wave * volScale, 0.06, 0.92);
}

export function stepBarState(prev: BarState, target: number, reducedMotion: boolean): BarState {
  const rise = reducedMotion ? 0.14 : 0.5;
  const fall = reducedMotion ? 0.08 : 0.28;
  const bar = prev.bar + (target - prev.bar) * (target > prev.bar ? rise : fall);

  const trailDecayFactor = reducedMotion ? 0.985 : 0.966;
  const trailDecayFloor = reducedMotion ? 0.001 : 0.0022;
  const trail =
    bar >= prev.trail ? bar : Math.max(bar, prev.trail * trailDecayFactor - trailDecayFloor);

  const peakDrop = reducedMotion ? 0.003 : 0.009;
  const peak = bar > prev.peak ? bar : Math.max(trail, prev.peak - peakDrop);

  return { bar, trail, peak };
}
