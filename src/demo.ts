import { findStationById } from './stations';
import type { EqualizerStyle, NowPlayingTrack, Station } from './types';
import { positionMenuAtTrigger, supportsNativePopover } from './ui/popover';

interface DemoContext {
  stations: readonly Station[];
  stationTrigger: HTMLButtonElement;
  stationMenu: HTMLElement;
  setEqualizerStyle: (style: EqualizerStyle) => void;
  setVolume: (percent: number, muted: boolean) => void;
  setActiveStation: (stationId: string, playing: boolean) => void;
  renderNowPlaying: (track: NowPlayingTrack | null) => void;
  seedDemoBars: () => void;
}

export function applyDemoModeIfRequested(ctx: DemoContext): void {
  const params = new URLSearchParams(window.location.search);
  const demo = params.get('demo');
  if (!demo) return;

  const eqParam = params.get('eq');
  if (eqParam === 'Liquid Green' || eqParam === 'Green to Red') {
    ctx.setEqualizerStyle(eqParam);
  }

  const requestedStation = params.get('station') ?? ctx.stations[1]?.id ?? 'off';
  const resolved = findStationById(ctx.stations, requestedStation);
  const playing = resolved.id !== 'off';

  ctx.setVolume(72, false);
  ctx.setActiveStation(resolved.id, playing);
  ctx.renderNowPlaying(playing ? { title: 'Blinding Lights', artist: 'The Weeknd' } : null);
  if (playing) {
    ctx.seedDemoBars();
  }

  if (demo === 'menu') {
    openDemoPopover(ctx.stationTrigger, ctx.stationMenu);
  }
}

function openDemoPopover(trigger: HTMLElement, menu: HTMLElement): void {
  positionMenuAtTrigger(trigger, menu);
  menu.style.transition = 'none';
  menu.style.opacity = '1';
  menu.style.scale = '1';
  if (supportsNativePopover()) {
    try {
      menu.showPopover();
    } catch {
      // ignore if already open
    }
  } else {
    menu.classList.add('is-open');
  }
  trigger.setAttribute('aria-expanded', 'true');
}
