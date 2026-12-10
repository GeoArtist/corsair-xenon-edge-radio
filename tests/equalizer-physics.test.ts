import { describe, expect, it } from 'vite-plus/test';
import {
  computeBarCount,
  sampleSyntheticTarget,
  seedDemoBarStates,
  stepBarState,
} from '../src/equalizer/physics';
import { sampleSpectrumRgb } from '../src/equalizer/renderer';
import { clamp } from '../src/utils/math';

describe('equalizer/physics & math', () => {
  it('clamps numeric values within bounds', () => {
    expect(clamp(150, 0, 100)).toBe(100);
    expect(clamp(-5, 0, 100)).toBe(0);
    expect(clamp(42, 0, 100)).toBe(42);
  });

  it('computes responsive bar count between 16 and 40', () => {
    expect(computeBarCount(200)).toBe(16);
    expect(computeBarCount(800)).toBe(33);
    expect(computeBarCount(1400)).toBe(40);
  });

  it('rises faster than trail decays and keeps peak >= trail >= bar on drop', () => {
    const risen = stepBarState({ bar: 0, trail: 0, peak: 0 }, 0.8, false);
    expect(risen.bar).toBeCloseTo(0.4);
    expect(risen.trail).toBeCloseTo(0.4);
    expect(risen.peak).toBeCloseTo(0.4);

    const dropped = stepBarState(risen, 0, false);
    expect(dropped.bar).toBeLessThan(risen.bar);
    expect(dropped.trail).toBeGreaterThan(dropped.bar);
    expect(dropped.peak).toBeGreaterThanOrEqual(dropped.trail);
  });

  it('seeds demo bars with valid trail and peak hierarchy', () => {
    const seeded = seedDemoBarStates(24);
    expect(seeded).toHaveLength(24);
    for (const bar of seeded) {
      expect(bar.trail).toBeGreaterThanOrEqual(bar.bar);
      expect(bar.peak).toBeGreaterThanOrEqual(bar.trail);
    }
  });

  it('returns reduced motion synthetic target deterministically', () => {
    expect(sampleSyntheticTarget(0, 1.5, 0.8, true)).toBeCloseTo(0.2);
  });

  it('interpolates Green to Red spectrum endpoints cleanly', () => {
    expect(sampleSpectrumRgb(0)).toEqual({ r: 93, g: 221, b: 50 });
    expect(sampleSpectrumRgb(1)).toEqual({ r: 255, g: 69, b: 58 });
  });
});
