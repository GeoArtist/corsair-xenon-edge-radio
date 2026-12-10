import type { Station } from '../types';
import { closePopover } from './popover';

interface StationMenuElements {
  trigger: HTMLButtonElement;
  offBrandContent: HTMLElement;
  activeLogoImg: HTMLImageElement;
  menu: HTMLElement;
  menuList: HTMLElement;
  powerBtn: HTMLButtonElement;
  powerLabel: HTMLElement;
}

interface StationMenuCallbacks {
  onSelectStation: (stationId: string) => void;
  onStop: () => void;
}

export class StationMenuView {
  public constructor(
    private readonly els: StationMenuElements,
    private readonly stations: readonly Station[],
    private readonly callbacks: StationMenuCallbacks,
  ) {}

  public close(): void {
    closePopover(this.els.menu, this.els.trigger);
  }

  public render(active: Station, needsUserTap: boolean): void {
    const isOn = active.id !== 'off';

    this.els.trigger.classList.toggle('is-off', !isOn);
    this.els.offBrandContent.classList.toggle('hidden', isOn);
    this.els.activeLogoImg.classList.toggle('hidden', !isOn);
    if (isOn) {
      this.els.activeLogoImg.src = active.logo;
      this.els.activeLogoImg.alt = active.name;
    }

    this.els.powerBtn.classList.toggle('is-on', isOn && !needsUserTap);
    this.els.powerLabel.textContent = needsUserTap && isOn ? 'START' : isOn ? 'OFF' : 'ON';

    this.renderMenuItems(active.id, isOn);
  }

  private renderMenuItems(activeId: string, isOn: boolean): void {
    const fragment = document.createDocumentFragment();
    for (const station of this.stations) {
      if (station.id !== 'off') {
        fragment.appendChild(this.buildStationItem(station, station.id === activeId));
      }
    }

    if (isOn) {
      const sep = document.createElement('hr');
      sep.className = 'menu-sep';
      sep.setAttribute('aria-hidden', 'true');
      fragment.appendChild(sep);
      fragment.appendChild(this.buildOffItem());
    }

    this.els.menuList.replaceChildren(fragment);
  }

  private buildStationItem(station: Station, isActive: boolean): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `menu-item${isActive ? ' active' : ''}`;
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
    btn.append(left, meta);
    btn.addEventListener('click', () => {
      this.close();
      this.callbacks.onSelectStation(station.id);
    });
    return btn;
  }

  private buildOffItem(): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'menu-item';
    if (!('focusGroup' in HTMLElement.prototype)) {
      btn.setAttribute('role', 'menuitem');
    }

    const label = document.createElement('span');
    label.className = 'menu-item-name';
    label.textContent = 'Turn off radio';

    const meta = document.createElement('span');
    meta.className = 'menu-item-meta';
    meta.textContent = 'OFF';

    btn.append(label, meta);
    btn.addEventListener('click', () => {
      this.close();
      this.callbacks.onStop();
    });
    return btn;
  }
}
