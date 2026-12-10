import { clamp } from './stations';
import type { EqualizerStyle, RgbColor, ThemePalette } from './types';

const DEFAULT_ACCENT: RgbColor = { r: 93, g: 221, b: 50 };
const DEFAULT_GREEN: RgbColor = { r: 48, g: 209, b: 88 };
const DEFAULT_CARD: RgbColor = { r: 34, g: 38, b: 43 };

function parseHexColor(hex: unknown, fallback: RgbColor): RgbColor {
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
    const r = clean.charAt(0);
    const g = clean.charAt(1);
    const b = clean.charAt(2);
    return {
      r: Number.parseInt(r + r, 16),
      g: Number.parseInt(g + g, 16),
      b: Number.parseInt(b + b, 16),
    };
  }
  return fallback;
}

function normalizeIcueColor(val: unknown): string {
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

function parseIcueBool(val: unknown): boolean | undefined {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'on' || s === 'yes') return true;
    if (s === 'false' || s === '0' || s === 'off' || s === 'no') return false;
  }
  return undefined;
}

function parseEqStyle(val: unknown): EqualizerStyle | undefined {
  if (typeof val === 'number') {
    return val === 1 ? 'Liquid Green' : 'Green to Red';
  }
  if (typeof val === 'string' && val.trim()) {
    const s = val.trim().toLowerCase();
    return s === '1' || s.includes('liquid') ? 'Liquid Green' : 'Green to Red';
  }
  return undefined;
}

type IcuePropertyName =
  | 'backgroundColor'
  | 'cardColor'
  | 'cardOpacity'
  | 'accentColor'
  | 'liquidGlass'
  | 'equalizerStyle';

function readIcueGlobal(name: IcuePropertyName): unknown {
  if (typeof window[name] !== 'undefined') {
    return window[name];
  }
  // iCUE QtWebEngine can inject x-icue-property bindings as top-level lexical globals
  // that are not attached to `window`, so read bare identifiers safely with `typeof`.
  switch (name) {
    case 'backgroundColor':
      return typeof backgroundColor !== 'undefined' ? backgroundColor : undefined;
    case 'cardColor':
      return typeof cardColor !== 'undefined' ? cardColor : undefined;
    case 'cardOpacity':
      return typeof cardOpacity !== 'undefined' ? cardOpacity : undefined;
    case 'accentColor':
      return typeof accentColor !== 'undefined' ? accentColor : undefined;
    case 'liquidGlass':
      return typeof liquidGlass !== 'undefined' ? liquidGlass : undefined;
    case 'equalizerStyle':
      return typeof equalizerStyle !== 'undefined' ? equalizerStyle : undefined;
  }
}

export class ThemeController {
  private readonly palette: ThemePalette = {
    equalizerStyle: 'Green to Red',
    accentRgb: { ...DEFAULT_ACCENT },
    greenRgb: { ...DEFAULT_GREEN },
  };

  private lastSignature = '';

  public getPalette(): ThemePalette {
    return this.palette;
  }

  public setEqualizerStyle(style: EqualizerStyle): void {
    this.palette.equalizerStyle = style;
  }

  public syncFromIcue(): void {
    const bgRaw = readIcueGlobal('backgroundColor');
    const cardRaw = readIcueGlobal('cardColor');
    const cardOpRaw = readIcueGlobal('cardOpacity');
    const accRaw = readIcueGlobal('accentColor');
    const glassRaw = readIcueGlobal('liquidGlass');
    const eqRaw = readIcueGlobal('equalizerStyle');

    const sig = [bgRaw, cardRaw, cardOpRaw, accRaw, glassRaw, eqRaw].map(String).join('|');
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    const rootEl = document.documentElement;
    const bg = normalizeIcueColor(bgRaw);
    if (bg) {
      rootEl.style.setProperty('--bg-base', bg);
      rootEl.style.background = bg;
      document.body.style.background = bg;
    }

    const cardHex = typeof cardRaw === 'string' && cardRaw.trim() ? cardRaw.trim() : '#22262b';
    const cardRgb = parseHexColor(cardHex, DEFAULT_CARD);
    const parsedOp = Number(cardOpRaw);
    const opPct = Number.isFinite(parsedOp) ? clamp(parsedOp, 0, 100) : 40;
    rootEl.style.setProperty('--card-bg', normalizeIcueColor(cardHex) || '#22262b');
    rootEl.style.setProperty(
      '--card-surface',
      `rgba(${cardRgb.r}, ${cardRgb.g}, ${cardRgb.b}, ${(opPct / 100).toFixed(2)})`,
    );

    const acc = normalizeIcueColor(accRaw);
    if (acc) {
      rootEl.style.setProperty('--accent', acc);
      this.palette.accentRgb = parseHexColor(accRaw, DEFAULT_ACCENT);
    }

    const glass = parseIcueBool(glassRaw);
    if (typeof glass === 'boolean') {
      document.body.classList.toggle('liquid-glass', glass);
    }

    const eqMode = parseEqStyle(eqRaw);
    if (eqMode) {
      this.palette.equalizerStyle = eqMode;
    }
  }

  public mount(): void {
    const sync = (): void => this.syncFromIcue();
    window.icueEvents = {
      onICUEInitialized: sync,
      onDataUpdated: sync,
    };

    sync();
    window.setInterval(sync, 500);

    if ((typeof iCUE_initialized !== 'undefined' && iCUE_initialized) || window.iCUE_initialized) {
      sync();
    }
  }
}
