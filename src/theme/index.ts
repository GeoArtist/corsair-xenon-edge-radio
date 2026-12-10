import type { EqualizerStyle, ThemePalette } from '../types';
import {
  DEFAULT_ACCENT,
  DEFAULT_GREEN,
  formatCardSurface,
  normalizeIcueColor,
  parseEqStyle,
  parseHexColor,
  parseIcueBool,
} from './parsers';

type IcuePropertyName =
  | 'backgroundColor'
  | 'cardColor'
  | 'cardOpacity'
  | 'accentColor'
  | 'liquidGlass'
  | 'equalizerStyle';

const LEXICAL_READERS: Record<IcuePropertyName, () => unknown> = {
  backgroundColor: () => (typeof backgroundColor !== 'undefined' ? backgroundColor : undefined),
  cardColor: () => (typeof cardColor !== 'undefined' ? cardColor : undefined),
  cardOpacity: () => (typeof cardOpacity !== 'undefined' ? cardOpacity : undefined),
  accentColor: () => (typeof accentColor !== 'undefined' ? accentColor : undefined),
  liquidGlass: () => (typeof liquidGlass !== 'undefined' ? liquidGlass : undefined),
  equalizerStyle: () => (typeof equalizerStyle !== 'undefined' ? equalizerStyle : undefined),
};

function readIcueProperty(name: IcuePropertyName): unknown {
  return typeof window[name] !== 'undefined' ? window[name] : LEXICAL_READERS[name]();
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
    const bgRaw = readIcueProperty('backgroundColor');
    const cardRaw = readIcueProperty('cardColor');
    const cardOpRaw = readIcueProperty('cardOpacity');
    const accRaw = readIcueProperty('accentColor');
    const glassRaw = readIcueProperty('liquidGlass');
    const eqRaw = readIcueProperty('equalizerStyle');

    const sig = [bgRaw, cardRaw, cardOpRaw, accRaw, glassRaw, eqRaw].map(String).join('|');
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    this.applyProperties({ bgRaw, cardRaw, cardOpRaw, accRaw, glassRaw, eqRaw });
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

  private applyProperties(raw: {
    bgRaw: unknown;
    cardRaw: unknown;
    cardOpRaw: unknown;
    accRaw: unknown;
    glassRaw: unknown;
    eqRaw: unknown;
  }): void {
    const rootEl = document.documentElement;
    const bg = normalizeIcueColor(raw.bgRaw);
    if (bg) {
      rootEl.style.setProperty('--bg-base', bg);
      rootEl.style.background = bg;
      document.body.style.background = bg;
    }

    const { cardBg, cardSurface } = formatCardSurface(raw.cardRaw, raw.cardOpRaw);
    rootEl.style.setProperty('--card-bg', cardBg);
    rootEl.style.setProperty('--card-surface', cardSurface);

    const acc = normalizeIcueColor(raw.accRaw);
    if (acc) {
      rootEl.style.setProperty('--accent', acc);
      this.palette.accentRgb = parseHexColor(raw.accRaw, DEFAULT_ACCENT);
    }

    const glass = parseIcueBool(raw.glassRaw);
    if (typeof glass === 'boolean') {
      document.body.classList.toggle('liquid-glass', glass);
    }

    const eqMode = parseEqStyle(raw.eqRaw);
    if (eqMode) {
      this.palette.equalizerStyle = eqMode;
    }
  }
}
