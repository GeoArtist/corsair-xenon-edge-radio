import { AudioEqualizer } from './equalizer';
import { formatDisplayText, isAdPlaceholder, NowPlayingController } from './metadata';
import { RadioPlayer } from './player';
import {
  closePopover,
  positionMenuAtTrigger,
  setupPopover,
  supportsNativePopover,
} from './popover';
import { buildStationList, clamp, findStationById } from './stations';
import { ThemeController } from './theme';
import type { EqualizerStyle, NowPlayingTrack, PersistedState, Station } from './types';

const STORAGE_KEY = 'xeneon_radio_v5_state';

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element #${id}`);
  }
  return el as T;
}

function loadPersistedState(stations: readonly Station[]): PersistedState {
  const fallbackStation = stations[1]?.id ?? 'off';
  const defaults: PersistedState = {
    volumePercent: 70,
    lastPlayedStationId: fallbackStation,
  };

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw) as Partial<PersistedState>;
    const volumePercent =
      typeof saved.volumePercent === 'number'
        ? clamp(Math.round(saved.volumePercent), 0, 100)
        : defaults.volumePercent;
    const lastPlayedStationId =
      typeof saved.lastPlayedStationId === 'string' &&
      findStationById(stations, saved.lastPlayedStationId).id !== 'off'
        ? saved.lastPlayedStationId
        : defaults.lastPlayedStationId;
    return { volumePercent, lastPlayedStationId };
  } catch {
    return defaults;
  }
}

function savePersistedState(state: PersistedState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore restricted storage errors
  }
}

function bootstrap(): void {
  const stations = buildStationList(window.RADIO_STATIONS);
  const persisted = loadPersistedState(stations);

  const audioCors = requireElement<HTMLAudioElement>('radioAudio');
  const audioFallback = requireElement<HTMLAudioElement>('radioAudioFallback');
  const stationTrigger = requireElement<HTMLButtonElement>('stationTrigger');
  const offBrandContent = requireElement<HTMLElement>('offBrandContent');
  const activeLogoImg = requireElement<HTMLImageElement>('activeLogoImg');
  const stationMenu = requireElement<HTMLElement>('stationMenu');
  const stationMenuList = requireElement<HTMLElement>('stationMenuList');
  const nowPlayingEl = requireElement<HTMLElement>('nowPlaying');
  const nowPlayingTitle = requireElement<HTMLElement>('nowPlayingTitle');
  const nowPlayingArtist = requireElement<HTMLElement>('nowPlayingArtist');
  const powerBtn = requireElement<HTMLButtonElement>('powerBtn');
  const powerLabel = requireElement<HTMLElement>('powerLabel');
  const eqStage = requireElement<HTMLElement>('eqStage');
  const eqCanvas = requireElement<HTMLCanvasElement>('eqCanvas');
  const errorBanner = requireElement<HTMLElement>('errorBanner');
  const errorText = requireElement<HTMLElement>('errorText');
  const muteBtn = requireElement<HTMLButtonElement>('muteBtn');
  const volIconOn = requireElement<HTMLElement>('volIconOn');
  const volIconOff = requireElement<HTMLElement>('volIconOff');
  const volumeSlider = requireElement<HTMLInputElement>('volumeSlider');
  const volumeValue = requireElement<HTMLElement>('volumeValue');

  let activeStationId = 'off';
  let lastPlayedStationId = persisted.lastPlayedStationId;
  let volumePercent = persisted.volumePercent;
  let isMuted = false;
  let needsUserTap = false;
  let demoPlaying = false;

  const theme = new ThemeController();

  function showError(msg: string): void {
    errorText.textContent = msg;
    errorBanner.classList.remove('hidden');
  }

  function clearError(): void {
    errorText.textContent = '';
    errorBanner.classList.add('hidden');
  }

  function renderNowPlaying(track: NowPlayingTrack | null): void {
    const cleanTitle = track ? formatDisplayText(track.title) : '';
    const cleanArtist = track ? formatDisplayText(track.artist) : '';

    if (!cleanTitle || isAdPlaceholder(cleanTitle)) {
      nowPlayingTitle.textContent = '';
      nowPlayingArtist.textContent = '';
      nowPlayingEl.classList.add('hidden');
      return;
    }

    nowPlayingTitle.textContent = cleanTitle;
    if (cleanArtist && !isAdPlaceholder(cleanArtist)) {
      nowPlayingArtist.textContent = cleanArtist;
      nowPlayingArtist.classList.remove('hidden');
    } else {
      nowPlayingArtist.textContent = '';
      nowPlayingArtist.classList.add('hidden');
    }
    nowPlayingEl.classList.remove('hidden');
  }

  const nowPlaying = new NowPlayingController(renderNowPlaying);

  const player = new RadioPlayer(audioCors, audioFallback, {
    onBeforeCorsPlay: () => equalizer.ensureAudioGraph(),
    onPlaying: () => {
      needsUserTap = false;
      clearError();
      renderStationUI();
    },
    onStopped: () => {
      needsUserTap = false;
      clearError();
      renderStationUI();
    },
    onAutoplayBlocked: () => {
      needsUserTap = true;
      renderStationUI();
      showError('Autoplay blocked — tap START on screen.');
    },
    onError: (msg) => {
      showError(msg);
    },
  });

  const equalizer = new AudioEqualizer(eqStage, eqCanvas, audioCors, {
    isPlaying: () => demoPlaying || player.isPlaying(),
    isCorsEnabled: () => player.isCorsEnabled(),
    getVolumeScale: () => (isMuted ? 0.06 : Math.max(0.2, volumePercent / 100)),
    getPalette: () => theme.getPalette(),
  });

  function applyVolumeUI(): void {
    const shown = isMuted ? 0 : volumePercent;
    volumeSlider.value = String(volumePercent);
    volumeSlider.style.setProperty('--vol-pct', `${shown}%`);
    volumeValue.textContent = `${shown}%`;

    const mutedVisual = isMuted || volumePercent === 0;
    volIconOn.classList.toggle('hidden', mutedVisual);
    volIconOff.classList.toggle('hidden', !mutedVisual);
    muteBtn.classList.toggle('is-muted', mutedVisual);
    volumeValue.classList.toggle('is-muted', mutedVisual);

    player.setVolume(volumePercent, isMuted);
  }

  function stopRadio(): void {
    demoPlaying = false;
    activeStationId = 'off';
    nowPlaying.stop();
    player.stop();
  }

  function selectStation(stationId: string, fromUserGesture: boolean): void {
    const station = findStationById(stations, stationId);
    if (station.id === 'off') {
      stopRadio();
      return;
    }

    if (fromUserGesture) {
      equalizer.ensureAudioGraph();
    }

    demoPlaying = false;
    activeStationId = station.id;
    lastPlayedStationId = station.id;
    needsUserTap = false;
    clearError();
    savePersistedState({ volumePercent, lastPlayedStationId });
    renderStationUI();

    applyVolumeUI();
    nowPlaying.start(station, station.streams[0]);
    player.play(station);
  }

  function createMenuItem(station: Station): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `menu-item${station.id === activeStationId ? ' active' : ''}`;
    if (!('focusGroup' in HTMLElement.prototype)) {
      btn.setAttribute('role', 'menuitem');
    }

    const left = document.createElement('span');
    left.className = 'menu-item-left';

    const img = document.createElement('img');
    img.className = 'menu-station-logo';
    img.src = station.logo;
    img.alt = '';

    const meta = document.createElement('span');
    meta.className = 'menu-item-meta';
    meta.textContent = station.meta;

    left.appendChild(img);
    btn.appendChild(left);
    btn.appendChild(meta);

    btn.addEventListener('click', () => {
      closePopover(stationMenu, stationTrigger);
      selectStation(station.id, true);
    });

    return btn;
  }

  function renderStationUI(): void {
    const active = findStationById(stations, activeStationId);
    const isOn = active.id !== 'off';

    stationTrigger.classList.toggle('is-off', !isOn);
    offBrandContent.classList.toggle('hidden', isOn);
    activeLogoImg.classList.toggle('hidden', !isOn);
    if (isOn) {
      activeLogoImg.src = active.logo;
      activeLogoImg.alt = active.name;
    }

    powerBtn.classList.toggle('is-on', isOn && !needsUserTap);
    powerLabel.textContent = needsUserTap && isOn ? 'START' : isOn ? 'OFF' : 'ON';

    stationMenuList.innerHTML = '';
    const playable = stations.filter((s) => s.id !== 'off');
    for (const station of playable) {
      stationMenuList.appendChild(createMenuItem(station));
    }

    if (isOn) {
      const sep = document.createElement('hr');
      sep.className = 'menu-sep';
      sep.setAttribute('aria-hidden', 'true');
      stationMenuList.appendChild(sep);

      const offBtn = document.createElement('button');
      offBtn.type = 'button';
      offBtn.className = 'menu-item';
      if (!('focusGroup' in HTMLElement.prototype)) {
        offBtn.setAttribute('role', 'menuitem');
      }

      const offLabel = document.createElement('span');
      offLabel.className = 'menu-item-name';
      offLabel.textContent = 'Turn off radio';

      const offMeta = document.createElement('span');
      offMeta.className = 'menu-item-meta';
      offMeta.textContent = 'OFF';

      offBtn.appendChild(offLabel);
      offBtn.appendChild(offMeta);
      offBtn.addEventListener('click', () => {
        closePopover(stationMenu, stationTrigger);
        stopRadio();
      });

      stationMenuList.appendChild(offBtn);
    }
  }

  function applyDemoModeIfRequested(): void {
    const params = new URLSearchParams(window.location.search);
    const demo = params.get('demo');
    if (!demo) return;

    const eqParam = params.get('eq');
    if (eqParam === 'Liquid Green' || eqParam === 'Green to Red') {
      theme.setEqualizerStyle(eqParam as EqualizerStyle);
    }

    const demoStation = params.get('station') ?? stations[1]?.id ?? 'off';
    activeStationId = findStationById(stations, demoStation).id;
    demoPlaying = activeStationId !== 'off';
    volumePercent = 72;
    isMuted = false;

    applyVolumeUI();
    renderStationUI();
    renderNowPlaying(demoPlaying ? { title: 'Blinding Lights', artist: 'The Weeknd' } : null);
    if (demoPlaying) {
      equalizer.seedDemoBars();
    }

    if (demo === 'menu') {
      positionMenuAtTrigger(stationTrigger, stationMenu);
      stationMenu.style.transition = 'none';
      stationMenu.style.opacity = '1';
      stationMenu.style.scale = '1';
      if (supportsNativePopover()) {
        try {
          stationMenu.showPopover();
        } catch {
          // ignore
        }
      } else {
        stationMenu.classList.add('is-open');
      }
      stationTrigger.setAttribute('aria-expanded', 'true');
    }
  }

  powerBtn.addEventListener('click', () => {
    closePopover(stationMenu, stationTrigger);
    if (activeStationId === 'off') {
      if (lastPlayedStationId !== 'off') {
        selectStation(lastPlayedStationId, true);
      } else {
        showError('No stations configured in stations.json.');
      }
    } else if (needsUserTap) {
      selectStation(activeStationId, true);
    } else {
      stopRadio();
    }
  });

  volumeSlider.addEventListener('input', () => {
    volumePercent = clamp(Number(volumeSlider.value), 0, 100);
    if (volumePercent > 0 && isMuted) {
      isMuted = false;
    }
    applyVolumeUI();
    savePersistedState({ volumePercent, lastPlayedStationId });
  });

  muteBtn.addEventListener('click', () => {
    isMuted = !isMuted;
    applyVolumeUI();
  });

  setupPopover(stationTrigger, stationMenu, renderStationUI);

  theme.mount();
  applyVolumeUI();
  renderStationUI();
  applyDemoModeIfRequested();
  equalizer.start();
}

bootstrap();
