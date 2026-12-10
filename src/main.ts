import './styles/main.css';
import { RadioPlayer } from './audio/player';
import { applyDemoModeIfRequested } from './demo';
import { AudioEqualizer } from './equalizer';
import { NowPlayingController } from './metadata';
import { buildStationList, findStationById } from './stations';
import { loadPersistedState, savePersistedState } from './storage';
import { ThemeController } from './theme';
import { queryWidgetElements } from './ui/dom';
import { StatusView } from './ui/now-playing-view';
import { setupPopover } from './ui/popover';
import { StationMenuView } from './ui/station-menu';
import { VolumeBarView } from './ui/volume-bar';

function bootstrap(): void {
  const stations = buildStationList(window.RADIO_STATIONS);
  const persisted = loadPersistedState(stations);
  const els = queryWidgetElements();

  let activeStationId = 'off';
  let lastPlayedStationId = persisted.lastPlayedStationId;
  let needsUserTap = false;
  let demoPlaying = false;

  const theme = new ThemeController();
  const statusView = new StatusView({
    nowPlaying: els.nowPlaying,
    nowPlayingTitle: els.nowPlayingTitle,
    nowPlayingArtist: els.nowPlayingArtist,
    errorBanner: els.errorBanner,
    errorText: els.errorText,
  });
  const nowPlaying = new NowPlayingController((track) => statusView.renderNowPlaying(track));

  const renderHeader = (): void => {
    stationMenu.render(findStationById(stations, activeStationId), needsUserTap);
  };

  const stationMenu = new StationMenuView(
    {
      trigger: els.stationTrigger,
      offBrandContent: els.offBrandContent,
      activeLogoImg: els.activeLogoImg,
      menu: els.stationMenu,
      menuList: els.stationMenuList,
      powerBtn: els.powerBtn,
      powerLabel: els.powerLabel,
    },
    stations,
    {
      onSelectStation: (stationId) => selectStation(stationId, true),
      onStop: () => stopRadio(),
    },
  );

  const player = new RadioPlayer(els.audioCors, els.audioFallback, {
    onBeforeCorsPlay: () => equalizer.ensureAudioGraph(),
    onPlaying: () => {
      needsUserTap = false;
      statusView.clearError();
      renderHeader();
    },
    onStopped: () => {
      needsUserTap = false;
      statusView.clearError();
      renderHeader();
    },
    onAutoplayBlocked: () => {
      needsUserTap = true;
      renderHeader();
      statusView.showError('Autoplay blocked — tap START on screen.');
    },
    onError: (msg) => statusView.showError(msg),
  });

  const volumeBar = new VolumeBarView(
    {
      muteBtn: els.muteBtn,
      volIconOn: els.volIconOn,
      volIconOff: els.volIconOff,
      slider: els.volumeSlider,
      valueLabel: els.volumeValue,
    },
    persisted.volumePercent,
    {
      onVolumeChange: (volumePercent, muted, persist) => {
        player.setVolume(volumePercent, muted);
        if (persist) {
          savePersistedState({ volumePercent, lastPlayedStationId });
        }
      },
    },
  );

  const equalizer = new AudioEqualizer(els.eqStage, els.eqCanvas, els.audioCors, {
    isPlaying: () => demoPlaying || player.isPlaying(),
    isCorsEnabled: () => player.isCorsEnabled(),
    getVolumeScale: () => volumeBar.getVisualScale(),
    getPalette: () => theme.getPalette(),
  });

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
    statusView.clearError();
    savePersistedState({ volumePercent: volumeBar.getVolumePercent(), lastPlayedStationId });
    renderHeader();

    volumeBar.render(false);
    nowPlaying.start(station, station.streams[0]);
    player.play(station);
  }

  els.powerBtn.addEventListener('click', () => {
    stationMenu.close();
    if (activeStationId === 'off') {
      if (lastPlayedStationId !== 'off') {
        selectStation(lastPlayedStationId, true);
      } else {
        statusView.showError('No stations configured in stations.json.');
      }
    } else if (needsUserTap) {
      selectStation(activeStationId, true);
    } else {
      stopRadio();
    }
  });

  setupPopover(els.stationTrigger, els.stationMenu, renderHeader);
  theme.mount();
  volumeBar.render(false);
  renderHeader();

  applyDemoModeIfRequested({
    stations,
    stationTrigger: els.stationTrigger,
    stationMenu: els.stationMenu,
    setEqualizerStyle: (style) => theme.setEqualizerStyle(style),
    setVolume: (percent, muted) => volumeBar.setState(percent, muted),
    setActiveStation: (stationId, playing) => {
      activeStationId = stationId;
      demoPlaying = playing;
      renderHeader();
    },
    renderNowPlaying: (track) => statusView.renderNowPlaying(track),
    seedDemoBars: () => equalizer.seedDemoBars(),
  });

  equalizer.start();
}

bootstrap();
