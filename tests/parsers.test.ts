import { describe, expect, it } from 'vite-plus/test';
import {
  DEFAULT_ACCENT,
  formatCardSurface,
  normalizeIcueColor,
  parseEqStyle,
  parseHexColor,
  parseIcueBool,
} from '../src/theme/parsers';

describe('theme/parsers', () => {
  it('parses 3-, 6-, and Qt 8-digit hex colors with fallback', () => {
    expect(parseHexColor('#5ddd32', DEFAULT_ACCENT)).toEqual({ r: 93, g: 221, b: 50 });
    expect(parseHexColor('#ff22262b', DEFAULT_ACCENT)).toEqual({ r: 34, g: 38, b: 43 });
    expect(parseHexColor('#0f8', DEFAULT_ACCENT)).toEqual({ r: 0, g: 255, b: 136 });
    expect(parseHexColor('invalid', DEFAULT_ACCENT)).toEqual(DEFAULT_ACCENT);
  });

  it('normalizes Qt #AARRGGBB colors to CSS rgba()', () => {
    expect(normalizeIcueColor('#8022262b')).toBe('rgba(34, 38, 43, 0.502)');
    expect(normalizeIcueColor('#000000')).toBe('#000000');
    expect(normalizeIcueColor('   ')).toBe('');
  });

  it('parses iCUE boolean switches across types', () => {
    expect(parseIcueBool(true)).toBe(true);
    expect(parseIcueBool(false)).toBe(false);
    expect(parseIcueBool(1)).toBe(true);
    expect(parseIcueBool(0)).toBe(false);
    expect(parseIcueBool('ON')).toBe(true);
    expect(parseIcueBool('off')).toBe(false);
    expect(parseIcueBool('unknown')).toBeUndefined();
  });

  it('parses equalizer combobox labels and numeric indices', () => {
    expect(parseEqStyle(0)).toBe('Green to Red');
    expect(parseEqStyle(1)).toBe('Liquid Green');
    expect(parseEqStyle('Liquid Green')).toBe('Liquid Green');
    expect(parseEqStyle('Green to Red')).toBe('Green to Red');
    expect(parseEqStyle('')).toBeUndefined();
  });

  it('formats translucent card surface with clamped opacity', () => {
    expect(formatCardSurface('#22262b', 40)).toEqual({
      cardBg: '#22262b',
      cardSurface: 'rgba(34, 38, 43, 0.40)',
    });
    expect(formatCardSurface('#22262b', 150).cardSurface).toBe('rgba(34, 38, 43, 1.00)');
    expect(formatCardSurface('#22262b', -10).cardSurface).toBe('rgba(34, 38, 43, 0.00)');
  });
});
