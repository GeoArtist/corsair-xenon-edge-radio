const SUPPORTS_POPOVER = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover');

export function supportsNativePopover(): boolean {
  return SUPPORTS_POPOVER;
}

export function positionMenuAtTrigger(trigger: HTMLElement, menu: HTMLElement): void {
  const anchorEl = trigger.parentElement ?? trigger;
  const rect = anchorEl.getBoundingClientRect();
  const maxLeft = Math.max(4, window.innerWidth - 350);
  const left = Math.max(4, Math.min(rect.left, maxLeft));
  const top = Math.max(4, rect.top);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

export function closePopover(menu: HTMLElement, trigger: HTMLElement): void {
  if (SUPPORTS_POPOVER) {
    try {
      if (menu.matches(':popover-open')) {
        menu.hidePopover();
      }
    } catch {
      // ignore if already hidden
    }
    return;
  }

  menu.classList.remove('is-open');
  trigger.setAttribute('aria-expanded', 'false');
}

function attachKeyboardFallback(trigger: HTMLElement, menu: HTMLElement): void {
  if ('focusGroup' in HTMLElement.prototype) return;

  const list = menu.querySelector<HTMLElement>('[focusgroup]');
  if (!list) return;

  list.setAttribute('role', 'menu');
  list.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape'].includes(ev.key)) return;
    if (ev.key === 'Escape') {
      closePopover(menu, trigger);
      trigger.focus();
      return;
    }

    const items = Array.from(list.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    if (items.length === 0) return;

    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIdx = 0;
    if (ev.key === 'Home') {
      nextIdx = 0;
    } else if (ev.key === 'End') {
      nextIdx = items.length - 1;
    } else if (currentIdx >= 0) {
      nextIdx = (currentIdx + (ev.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
    }

    ev.preventDefault();
    items[nextIdx]?.focus({ preventScroll: true });
  });
}

export function setupPopover(
  trigger: HTMLElement,
  menu: HTMLElement,
  onBeforeOpen: () => void,
): void {
  if (SUPPORTS_POPOVER) {
    menu.addEventListener('beforetoggle', (ev: Event) => {
      const toggleEv = ev as ToggleEvent;
      if (toggleEv.newState === 'open') {
        onBeforeOpen();
        positionMenuAtTrigger(trigger, menu);
      }
    });
    menu.addEventListener('toggle', (ev: Event) => {
      const toggleEv = ev as ToggleEvent;
      trigger.setAttribute('aria-expanded', toggleEv.newState === 'open' ? 'true' : 'false');
    });
  } else {
    trigger.addEventListener('click', (ev: MouseEvent) => {
      ev.stopPropagation();
      const opening = !menu.classList.contains('is-open');
      if (opening) {
        onBeforeOpen();
        positionMenuAtTrigger(trigger, menu);
        menu.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
      } else {
        closePopover(menu, trigger);
      }
    });

    document.addEventListener('click', (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (target && !menu.contains(target) && !trigger.contains(target)) {
        closePopover(menu, trigger);
      }
    });
  }

  attachKeyboardFallback(trigger, menu);
}
