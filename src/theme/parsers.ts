import type { EqualizerStyle, RgbColor } from '../types';
import { clamp } from '../utils/math';

export const DEFAULT_ACCENT: RgbColor = { r: 93, g: 221, b: 50 };
export const DEFAULT_GREEN: RgbColor = { r: 48, g: 209, b: 88 };
const DEFAULT_CARD: RgbColor = { r: 34, g: 38, b: 43 };

export function parseHexColor(hex: unknown, fallback: RgbColor): RgbColor {
  if (typeof hex !== 'string') return fallback;
  const clean = hex.trim().replace(/^#/, '');

  if (/^[0-9a-fA-F]{8}$/.test(clean)) {
    return {
      r: Number.parseInt(clean.slice(2, 4), 16),
      g: Number.parseInt(clean.slice(4, 6), 16),
      b: Number.parseInt(clean.slice(6, 8), 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: Number.parseInt(clean.slice(0, 2), 16),
      g: Number.parseInt(clean.slice(2, 4), 16),
      b: Number.parseInt(clean.slice(4, 6), 16),
    };
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const [r, g, b] = [clean.charAt(0), clean.charAt(1), clean.charAt(2)];
    return {
      r: Number.parseInt(r + r, 16),
      g: Number.parseInt(g + g, 16),
      b: Number.parseInt(b + b, 16),
    };
  }
  return fallback;
}

export function normalizeIcueColor(val: unknown): string {
  if (typeof val !== 'string') return '';
  const s = val.trim();
  if (!s) return '';
  if (/^#[0-9a-fA-F]{8}$/.test(s)) {
    const aa = Number.parseInt(s.slice(1, 3), 16);
    const r = Number.parseInt(s.slice(3, 5), 16);
    const g = Number.parseInt(s.slice(5, 7), 16);
    const b = Number.parseInt(s.slice(7, 9), 16);
    return `rgba(${r}, ${g}, ${b}, ${(aa / 255).toFixed(3)})`;
  }
  return s;
}

const TRUTHY_STRINGS = new Set(['true', '1', 'on', 'yes']);
const FALSY_STRINGS = new Set(['false', '0', 'off', 'no']);

export function parseIcueBool(val: unknown): boolean | undefined {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val !== 'string') return undefined;
  const s = val.trim().toLowerCase();
  if (TRUTHY_STRINGS.has(s)) return true;
  if (FALSY_STRINGS.has(s)) return false;
  return undefined;
}

export function parseEqStyle(val: unknown): EqualizerStyle | undefined {
  if (typeof val === 'number') {
    return val === 1 ? 'Liquid Green' : 'Green to Red';
  }
  if (typeof val === 'string' && val.trim()) {
    const s = val.trim().toLowerCase();
    return s === '1' || s.includes('liquid') ? 'Liquid Green' : 'Green to Red';
  }
  return undefined;
}

export function formatCardSurface(
  cardRaw: unknown,
  opacityRaw: unknown,
): {
  cardBg: string;
  cardSurface: string;
} {
  const cardHex = typeof cardRaw === 'string' && cardRaw.trim() ? cardRaw.trim() : '#22262b';
  const cardRgb = parseHexColor(cardHex, DEFAULT_CARD);
  const parsedOp = Number(opacityRaw);
  const opPct = Number.isFinite(parsedOp) ? clamp(parsedOp, 0, 100) : 40;
  return {
    cardBg: normalizeIcueColor(cardHex) || '#22262b',
    cardSurface: `rgba(${cardRgb.r}, ${cardRgb.g}, ${cardRgb.b}, ${(opPct / 100).toFixed(2)})`,
  };
}
