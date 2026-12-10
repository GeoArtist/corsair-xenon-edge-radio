function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element #${id}`);
  }
  return el as T;
}

interface WidgetElements {
  audioCors: HTMLAudioElement;
  audioFallback: HTMLAudioElement;
  stationTrigger: HTMLButtonElement;
  offBrandContent: HTMLElement;
  activeLogoImg: HTMLImageElement;
  stationMenu: HTMLElement;
  stationMenuList: HTMLElement;
  nowPlaying: HTMLElement;
  nowPlayingTitle: HTMLElement;
  nowPlayingArtist: HTMLElement;
  powerBtn: HTMLButtonElement;
  powerLabel: HTMLElement;
  eqStage: HTMLElement;
  eqCanvas: HTMLCanvasElement;
  errorBanner: HTMLElement;
  errorText: HTMLElement;
  muteBtn: HTMLButtonElement;
  volIconOn: HTMLElement;
  volIconOff: HTMLElement;
  volumeSlider: HTMLInputElement;
  volumeValue: HTMLElement;
}

export function queryWidgetElements(): WidgetElements {
  return {
    audioCors: requireElement<HTMLAudioElement>('radioAudio'),
    audioFallback: requireElement<HTMLAudioElement>('radioAudioFallback'),
    stationTrigger: requireElement<HTMLButtonElement>('stationTrigger'),
    offBrandContent: requireElement<HTMLElement>('offBrandContent'),
    activeLogoImg: requireElement<HTMLImageElement>('activeLogoImg'),
    stationMenu: requireElement<HTMLElement>('stationMenu'),
    stationMenuList: requireElement<HTMLElement>('stationMenuList'),
    nowPlaying: requireElement<HTMLElement>('nowPlaying'),
    nowPlayingTitle: requireElement<HTMLElement>('nowPlayingTitle'),
    nowPlayingArtist: requireElement<HTMLElement>('nowPlayingArtist'),
    powerBtn: requireElement<HTMLButtonElement>('powerBtn'),
    powerLabel: requireElement<HTMLElement>('powerLabel'),
    eqStage: requireElement<HTMLElement>('eqStage'),
    eqCanvas: requireElement<HTMLCanvasElement>('eqCanvas'),
    errorBanner: requireElement<HTMLElement>('errorBanner'),
    errorText: requireElement<HTMLElement>('errorText'),
    muteBtn: requireElement<HTMLButtonElement>('muteBtn'),
    volIconOn: requireElement<HTMLElement>('volIconOn'),
    volIconOff: requireElement<HTMLElement>('volIconOff'),
    volumeSlider: requireElement<HTMLInputElement>('volumeSlider'),
    volumeValue: requireElement<HTMLElement>('volumeValue'),
  };
}
