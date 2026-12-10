(function () {
  "use strict";

  const BRIDGE_ENDPOINTS = [
    "http://127.0.0.1:47821",
    "http://localhost:47821"
  ];
  const STORAGE_KEY = "xeneon_radio_v3_state";

  const OFF_STATION = {
    id: "off",
    name: "Off",
    meta: "OFF",
    logo: "resources/logo-off.svg",
    streams: []
  };

  // Spectrum color stops (low -> high): light blue -> green -> yellow -> orange -> red -> purple
  const EQ_STOPS = [
    { pos: 0.00, r: 56,  g: 189, b: 248 }, // #38bdf8 Light Blue
    { pos: 0.22, r: 34,  g: 255, b: 136 }, // #22ff88 Green
    { pos: 0.44, r: 250, g: 204, b: 21  }, // #facc15 Yellow
    { pos: 0.64, r: 251, g: 146, b: 60  }, // #fb923c Orange
    { pos: 0.82, r: 239, g: 68,  b: 68  }, // #ef4444 Red
    { pos: 1.00, r: 168, g: 85,  b: 247 }  // #a855f7 Purple
  ];

  function buildStationList() {
    const configured = Array.isArray(window.RADIO_STATIONS) ? window.RADIO_STATIONS : [];
    const normalized = configured
      .filter(function (s) { return s && s.id && s.name && Array.isArray(s.streams) && s.streams.length > 0; })
      .map(function (s) {
        return {
          id: String(s.id),
          name: String(s.name),
          meta: s.meta ? String(s.meta) : "LIVE",
          logo: s.logo ? String(s.logo) : "resources/logo-off.svg",
          streams: s.streams.map(String)
        };
      });
    return [OFF_STATION].concat(normalized);
  }

  const STATIONS = buildStationList();

  // DOM refs
  const audioCors = document.getElementById("radioAudio");
  const audioFallback = document.getElementById("radioAudioFallback");
  let activeAudio = audioCors;

  const stationTrigger = document.getElementById("stationTrigger");
  const activeLogoImg = document.getElementById("activeLogoImg");
  const stationMenu = document.getElementById("stationMenu");
  const stationMenuList = document.getElementById("stationMenuList");

  const deviceTrigger = document.getElementById("deviceTrigger");
  const deviceLabel = document.getElementById("deviceLabel");
  const winSyncBadge = document.getElementById("winSyncBadge");
  const deviceMenu = document.getElementById("deviceMenu");
  const deviceMenuList = document.getElementById("deviceMenuList");

  const powerBtn = document.getElementById("powerBtn");
  const powerLabel = document.getElementById("powerLabel");

  const eqStage = document.getElementById("eqStage");
  const eqCanvas = document.getElementById("eqCanvas");
  const eqCtx = eqCanvas.getContext("2d");

  const errorBanner = document.getElementById("errorBanner");
  const errorText = document.getElementById("errorText");

  const muteBtn = document.getElementById("muteBtn");
  const volIconOn = document.getElementById("volIconOn");
  const volIconOff = document.getElementById("volIconOff");
  const volumeSlider = document.getElementById("volumeSlider");
  const volumeValue = document.getElementById("volumeValue");

  // Playback state
  let activeStationId = "off";
  let lastPlayedStationId = STATIONS.length > 1 ? STATIONS[1].id : "off";
  let currentStreamIndex = 0;
  let playbackToken = 0;
  let connectTimeout = null;
  let needsUserTap = false;
  let isPlayingAudio = false;
  let corsEnabledForCurrent = true;

  // Volume & Windows Bridge state
  let volumePercent = 70;
  let isMuted = false;
  let activeBridgeUrl = null;
  let bridgeAvailable = false;
  let winDevices = [];
  let activeWinDeviceId = null;
  let isDraggingSlider = false;
  let lastLocalVolumeWriteAt = 0;
  let lastLocalDeviceSwitchAt = 0;
  let bridgeVolumeTimer = null;

  // Web Audio Equalizer state
  let audioCtx = null;
  let analyser = null;
  let sourceNode = null;
  let freqData = null;
  let barValues = [];
  let peakValues = [];
  let reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const supportsPopover = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, "popover");
  const supportsAnchor = typeof CSS !== "undefined" && CSS.supports && CSS.supports("position-area: block-end");

  // ================= PERSISTENCE =================
  function loadSavedState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (typeof saved.volumePercent === "number") {
        volumePercent = clamp(Math.round(saved.volumePercent), 0, 100);
      }
      if (typeof saved.lastPlayedStationId === "string" && findStationById(saved.lastPlayedStationId).id !== "off") {
        lastPlayedStationId = saved.lastPlayedStationId;
      }
    } catch (_) {}
  }

  function saveState() {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          volumePercent: volumePercent,
          lastPlayedStationId: lastPlayedStationId
        })
      );
    } catch (_) {}
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function findStationById(id) {
    return STATIONS.find(function (s) { return s.id === id; }) || OFF_STATION;
  }

  function sampleSpectrumRgb(level) {
    const t = clamp(level, 0, 1);
    for (let i = 0; i < EQ_STOPS.length - 1; i++) {
      const a = EQ_STOPS[i];
      const b = EQ_STOPS[i + 1];
      if (t >= a.pos && t <= b.pos) {
        const f = (t - a.pos) / (b.pos - a.pos || 1);
        return {
          r: Math.round(a.r + (b.r - a.r) * f),
          g: Math.round(a.g + (b.g - a.g) * f),
          b: Math.round(a.b + (b.b - a.b) * f)
        };
      }
    }
    const last = EQ_STOPS[EQ_STOPS.length - 1];
    return { r: last.r, g: last.g, b: last.b };
  }

  // ================= ERROR DISPLAY (ERROR-ONLY) =================
  function showError(msg) {
    errorText.textContent = msg;
    errorBanner.classList.remove("hidden");
  }

  function clearError() {
    errorText.textContent = "";
    errorBanner.classList.add("hidden");
  }

  // ================= POPOVER MENUS + FALLBACKS =================
  function positionMenuFallback(trigger, menu) {
    if (supportsAnchor) return;
    const rect = trigger.getBoundingClientRect();
    const margin = 8;
    menu.style.left = Math.max(margin, Math.min(rect.left, window.innerWidth - 280)) + "px";
    menu.style.top = (rect.bottom + 8) + "px";
  }

  function closePopover(menu, trigger) {
    if (supportsPopover) {
      try {
        if (menu.matches(":popover-open")) menu.hidePopover();
      } catch (_) {}
    } else {
      menu.classList.remove("is-open");
      trigger.setAttribute("aria-expanded", "false");
    }
  }

  function setupPopover(trigger, menu, onBeforeOpen) {
    if (supportsPopover) {
      menu.addEventListener("beforetoggle", function (ev) {
        if (ev.newState === "open") {
          if (onBeforeOpen) onBeforeOpen();
          positionMenuFallback(trigger, menu);
        }
      });
      menu.addEventListener("toggle", function (ev) {
        trigger.setAttribute("aria-expanded", ev.newState === "open" ? "true" : "false");
      });
    } else {
      trigger.addEventListener("click", function (ev) {
        ev.stopPropagation();
        const opening = !menu.classList.contains("is-open");
        closePopover(stationMenu, stationTrigger);
        closePopover(deviceMenu, deviceTrigger);
        if (opening) {
          if (onBeforeOpen) onBeforeOpen();
          positionMenuFallback(trigger, menu);
          menu.classList.add("is-open");
          trigger.setAttribute("aria-expanded", "true");
        }
      });
      document.addEventListener("click", function (ev) {
        if (!menu.contains(ev.target) && !trigger.contains(ev.target)) {
          closePopover(menu, trigger);
        }
      });
    }

    if (!("focusGroup" in HTMLElement.prototype)) {
      const list = menu.querySelector("[focusgroup]");
      if (list) {
        list.setAttribute("role", "menu");
        list.addEventListener("keydown", function (ev) {
          if (!["ArrowDown", "ArrowUp", "Home", "End", "Escape"].includes(ev.key)) return;
          if (ev.key === "Escape") {
            closePopover(menu, trigger);
            trigger.focus();
            return;
          }
          const items = Array.prototype.slice.call(list.querySelectorAll("button:not(:disabled)"));
          if (!items.length) return;
          const idx = items.indexOf(document.activeElement);
          let next = 0;
          if (ev.key === "Home") next = 0;
          else if (ev.key === "End") next = items.length - 1;
          else if (idx < 0) next = 0;
          else next = (idx + (ev.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
          ev.preventDefault();
          items[next].focus({ preventScroll: true });
        });
      }
    }
  }

  // ================= STATION UI =================
  function renderStationUI() {
    const active = findStationById(activeStationId);
    activeLogoImg.src = active.logo;
    activeLogoImg.alt = active.name;

    const isOn = activeStationId !== "off";
    powerBtn.classList.toggle("is-on", isOn && !needsUserTap);
    if (needsUserTap && isOn) {
      powerLabel.textContent = "START";
    } else {
      powerLabel.textContent = isOn ? "OFF" : "ON";
    }

    stationMenuList.innerHTML = "";
    const playable = STATIONS.filter(function (s) { return s.id !== "off"; });

    playable.forEach(function (station) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "menu-item" + (station.id === activeStationId ? " active" : "");
      if (!("focusGroup" in HTMLElement.prototype)) btn.setAttribute("role", "menuitem");

      const left = document.createElement("span");
      left.className = "menu-item-left";

      const img = document.createElement("img");
      img.className = "menu-station-logo";
      img.src = station.logo;
      img.alt = "";

      const meta = document.createElement("span");
      meta.className = "menu-item-meta";
      meta.textContent = station.meta;

      left.appendChild(img);
      btn.appendChild(left);
      btn.appendChild(meta);

      btn.addEventListener("click", function () {
        closePopover(stationMenu, stationTrigger);
        selectStation(station.id, true);
      });

      stationMenuList.appendChild(btn);
    });

    if (activeStationId !== "off") {
      const sep = document.createElement("hr");
      sep.className = "menu-sep";
      sep.setAttribute("aria-hidden", "true");
      stationMenuList.appendChild(sep);

      const offBtn = document.createElement("button");
      offBtn.type = "button";
      offBtn.className = "menu-item";
      if (!("focusGroup" in HTMLElement.prototype)) offBtn.setAttribute("role", "menuitem");

      const offLabel = document.createElement("span");
      offLabel.className = "menu-item-name";
      offLabel.textContent = "Turn off radio";

      const offMeta = document.createElement("span");
      offMeta.className = "menu-item-meta";
      offMeta.textContent = "OFF";

      offBtn.appendChild(offLabel);
      offBtn.appendChild(offMeta);

      offBtn.addEventListener("click", function () {
        closePopover(stationMenu, stationTrigger);
        stopRadio();
      });

      stationMenuList.appendChild(offBtn);
    }
  }

  // ================= WINDOWS AUDIO BRIDGE & VOLUME SYNC =================
  function applyVolumeUI() {
    const shown = isMuted ? 0 : volumePercent;
    volumeSlider.value = String(volumePercent);
    volumeSlider.style.setProperty("--vol-pct", shown + "%");
    volumeValue.textContent = shown + "%";

    const mutedVisual = isMuted || volumePercent === 0;
    volIconOn.classList.toggle("hidden", mutedVisual);
    volIconOff.classList.toggle("hidden", !mutedVisual);
    muteBtn.classList.toggle("is-muted", mutedVisual);

    // When synced with Windows Core Audio, let Windows control output gain & mute (no double attenuation)
    [audioCors, audioFallback].forEach(function (el) {
      if (bridgeAvailable) {
        el.volume = 1.0;
        el.muted = false;
      } else {
        el.volume = isMuted ? 0 : volumePercent / 100;
        el.muted = isMuted;
      }
    });
  }

  async function bridgeFetch(path, options) {
    const candidates = activeBridgeUrl
      ? [activeBridgeUrl].concat(BRIDGE_ENDPOINTS.filter(function (u) { return u !== activeBridgeUrl; }))
      : BRIDGE_ENDPOINTS;

    let lastErr = null;
    for (let i = 0; i < candidates.length; i++) {
      const base = candidates[i];
      try {
        const resp = await fetch(base + path, options || { cache: "no-store" });
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        const data = await resp.json();
        activeBridgeUrl = base;
        return data;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("Bridge unreachable");
  }

  function setBridgeStatus(online) {
    if (bridgeAvailable === online) return;
    bridgeAvailable = online;
    winSyncBadge.classList.toggle("hidden", !online);
    if (!online) {
      deviceLabel.textContent = "Windows Audio (Bridge Off)";
      activeWinDeviceId = null;
    }
    applyVolumeUI();
    renderDeviceUI();
  }

  function pushVolumeToBridge(immediate) {
    if (!bridgeAvailable) return;
    lastLocalVolumeWriteAt = Date.now();

    const send = function () {
      const payload = {
        deviceId: activeWinDeviceId || "default",
        volume: volumePercent,
        muted: isMuted
      };
      bridgeFetch("/volume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).catch(function () {
        setBridgeStatus(false);
      });
    };

    if (immediate) {
      if (bridgeVolumeTimer) {
        clearTimeout(bridgeVolumeTimer);
        bridgeVolumeTimer = null;
      }
      send();
      return;
    }

    if (bridgeVolumeTimer) return;
    bridgeVolumeTimer = setTimeout(function () {
      bridgeVolumeTimer = null;
      send();
    }, 50);
  }

  async function switchWindowsDefaultDevice(device) {
    if (!bridgeAvailable || !device || !device.id) return;
    lastLocalDeviceSwitchAt = Date.now();
    activeWinDeviceId = device.id;
    deviceLabel.textContent = device.name;
    if (typeof device.volume === "number") {
      volumePercent = clamp(Math.round(device.volume), 0, 100);
    }
    if (typeof device.muted === "boolean") {
      isMuted = device.muted;
    }
    applyVolumeUI();
    clearError();

    try {
      const res = await bridgeFetch("/default-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: device.id })
      });
      if (res && Array.isArray(res.devices)) {
        winDevices = res.devices;
      }
      // Re-bind web audio sinks to "" (system default) so QtWebEngine follows the newly active Windows device
      if (typeof audioCors.setSinkId === "function") {
        audioCors.setSinkId("").catch(function () {});
      }
      if (typeof audioFallback.setSinkId === "function") {
        audioFallback.setSinkId("").catch(function () {});
      }
      if (audioCtx && typeof audioCtx.setSinkId === "function") {
        audioCtx.setSinkId("").catch(function () {});
      }
      renderDeviceUI();
    } catch (err) {
      showError("Failed to switch Windows audio device: " + (err && err.message ? err.message : "bridge error"));
    }
  }

  async function pollWindowsBridge() {
    try {
      const data = await bridgeFetch("/devices", { cache: "no-store" });
      if (!data || !data.ok || !Array.isArray(data.devices)) throw new Error("Invalid payload");

      winDevices = data.devices;
      setBridgeStatus(true);

      const recentlySwitched = Date.now() - lastLocalDeviceSwitchAt < 900;
      const defaultDev = winDevices.find(function (d) { return d.isDefault; }) || winDevices[0];

      let activeDev = defaultDev;
      if (recentlySwitched && activeWinDeviceId) {
        const pending = winDevices.find(function (d) { return d.id === activeWinDeviceId; });
        if (pending) activeDev = pending;
      }

      if (activeDev) {
        activeWinDeviceId = activeDev.id;
        deviceLabel.textContent = activeDev.name;

        const recentlyWritten = Date.now() - lastLocalVolumeWriteAt < 750;
        if (!isDraggingSlider && !recentlyWritten) {
          let changed = false;
          if (typeof activeDev.volume === "number" && activeDev.volume !== volumePercent) {
            volumePercent = clamp(Math.round(activeDev.volume), 0, 100);
            changed = true;
          }
          if (typeof activeDev.muted === "boolean" && activeDev.muted !== isMuted) {
            isMuted = activeDev.muted;
            changed = true;
          }
          if (changed) {
            applyVolumeUI();
          }
        }
      }

      const menuOpen = (supportsPopover && deviceMenu.matches(":popover-open")) || deviceMenu.classList.contains("is-open");
      if (menuOpen) {
        renderDeviceUI();
      }
    } catch (_) {
      setBridgeStatus(false);
    }
  }

  function renderDeviceUI() {
    deviceMenuList.innerHTML = "";

    if (bridgeAvailable && winDevices.length > 0) {
      winDevices.forEach(function (dev) {
        const isActive = dev.id === activeWinDeviceId || (!activeWinDeviceId && dev.isDefault);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "menu-item" + (isActive ? " active" : "");
        if (!("focusGroup" in HTMLElement.prototype)) btn.setAttribute("role", "menuitem");

        const nameEl = document.createElement("span");
        nameEl.className = "menu-item-name";
        nameEl.textContent = dev.name;

        const metaEl = document.createElement("span");
        metaEl.className = "menu-item-meta";
        metaEl.textContent = dev.muted ? "MUTE" : dev.volume + "%";

        btn.appendChild(nameEl);
        btn.appendChild(metaEl);

        btn.addEventListener("click", function () {
          closePopover(deviceMenu, deviceTrigger);
          switchWindowsDefaultDevice(dev);
        });

        deviceMenuList.appendChild(btn);
      });
      return;
    }

    const hint = document.createElement("div");
    hint.className = "menu-hint";
    hint.textContent = "Windows Audio Bridge is not running. Start companion\\start-audio-bridge.bat (or install-autostart.ps1) to list Windows playback devices and sync Windows volume.";
    deviceMenuList.appendChild(hint);
  }

  // ================= WEB AUDIO FULL-SPECTRUM EQUALIZER =================
  function ensureAudioGraph() {
    if (audioCtx) {
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(function () {});
      }
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      audioCtx = new Ctx();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      analyser.minDecibels = -88;
      analyser.maxDecibels = -18;

      sourceNode = audioCtx.createMediaElementSource(audioCors);
      sourceNode.connect(analyser);
      analyser.connect(audioCtx.destination);

      freqData = new Uint8Array(analyser.frequencyBinCount);
    } catch (_) {
      audioCtx = null;
      analyser = null;
    }
  }

  function resizeCanvas() {
    const rect = eqStage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (eqCanvas.width !== Math.floor(w * dpr) || eqCanvas.height !== Math.floor(h * dpr)) {
      eqCanvas.width = Math.floor(w * dpr);
      eqCanvas.height = Math.floor(h * dpr);
      eqCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function drawEqualizer(now) {
    requestAnimationFrame(drawEqualizer);
    resizeCanvas();

    const w = eqStage.clientWidth;
    const h = eqStage.clientHeight;
    if (w <= 0 || h <= 0) return;

    eqCtx.clearRect(0, 0, w, h);

    // Subtle dark horizontal grid lines
    eqCtx.strokeStyle = "rgba(255, 255, 255, 0.05)";
    eqCtx.lineWidth = 1;
    const gridLines = 4;
    for (let g = 1; g <= gridLines; g++) {
      const gy = Math.round((h / (gridLines + 1)) * g) + 0.5;
      eqCtx.beginPath();
      eqCtx.moveTo(10, gy);
      eqCtx.lineTo(w - 10, gy);
      eqCtx.stroke();
    }

    const barCount = clamp(Math.floor(w / 24), 16, 40);
    if (barValues.length !== barCount) {
      barValues = new Array(barCount).fill(0);
      peakValues = new Array(barCount).fill(0);
    }

    let hasRealSignal = false;
    if (isPlayingAudio && analyser && freqData && corsEnabledForCurrent) {
      analyser.getByteFrequencyData(freqData);
      for (let i = 0; i < freqData.length; i++) {
        if (freqData[i] > 2) {
          hasRealSignal = true;
          break;
        }
      }
    }

    const padX = 16;
    const padTop = 14;
    const padBottom = 14;
    const usableW = w - padX * 2;
    const usableH = Math.max(16, h - padTop - padBottom);
    const gap = Math.max(4, Math.floor(usableW * 0.012));
    const barW = Math.max(4, (usableW - gap * (barCount - 1)) / barCount);

    // Full-spectrum vertical gradient: light blue -> green -> yellow -> orange -> red -> purple
    const grad = eqCtx.createLinearGradient(0, h - padBottom, 0, padTop);
    grad.addColorStop(0.00, "#38bdf8");
    grad.addColorStop(0.22, "#22ff88");
    grad.addColorStop(0.44, "#facc15");
    grad.addColorStop(0.64, "#fb923c");
    grad.addColorStop(0.82, "#ef4444");
    grad.addColorStop(1.00, "#a855f7");

    const t = (now || 0) * 0.001;
    const volScale = isMuted ? 0.06 : Math.max(0.2, volumePercent / 100);

    for (let i = 0; i < barCount; i++) {
      let target = 0;

      if (isPlayingAudio) {
        if (hasRealSignal) {
          const ratio0 = i / barCount;
          const ratio1 = (i + 1) / barCount;
          const maxBin = Math.min(freqData.length - 1, 96);
          const b0 = Math.max(1, Math.floor(Math.pow(ratio0, 1.45) * maxBin));
          const b1 = Math.max(b0 + 1, Math.floor(Math.pow(ratio1, 1.45) * maxBin));

          let sum = 0;
          let count = 0;
          for (let b = b0; b < b1 && b < freqData.length; b++) {
            sum += freqData[b];
            count++;
          }
          const avg = count > 0 ? sum / count / 255 : 0;
          const tilt = 0.94 + (i / barCount) * 0.44;
          target = clamp(avg * tilt, 0.04, 1);
        } else if (!reducedMotion) {
          const wave =
            0.35 +
            0.25 * Math.sin(t * 3.2 + i * 0.45) +
            0.2 * Math.sin(t * 5.1 - i * 0.31) +
            0.15 * Math.cos(t * 2.1 + i * 0.8);
          target = clamp(wave * volScale, 0.06, 0.92);
        } else {
          target = 0.25 * volScale;
        }
      }

      const rise = reducedMotion ? 0.14 : 0.42;
      const fall = reducedMotion ? 0.08 : 0.18;
      barValues[i] += (target - barValues[i]) * (target > barValues[i] ? rise : fall);

      if (barValues[i] > peakValues[i]) {
        peakValues[i] = barValues[i];
      } else {
        peakValues[i] = Math.max(barValues[i], peakValues[i] - (reducedMotion ? 0.004 : 0.011));
      }

      const x = padX + i * (barW + gap);
      const barH = Math.max(4, barValues[i] * usableH);
      const y = h - padBottom - barH;
      const r = Math.min(5, barW / 2);

      eqCtx.save();
      if (barValues[i] > 0.04) {
        const topRgb = sampleSpectrumRgb(barValues[i]);
        eqCtx.shadowColor = "rgba(" + topRgb.r + ", " + topRgb.g + ", " + topRgb.b + ", 0.26)";
        eqCtx.shadowBlur = 5;
        eqCtx.fillStyle = grad;
      } else {
        eqCtx.fillStyle = "rgba(56, 189, 248, 0.14)";
      }
      drawRoundedRect(eqCtx, x, y, barW, barH, r);
      eqCtx.fill();
      eqCtx.restore();

      // Peak hold cap colored to match its height on the spectrum scale
      if (peakValues[i] > 0.06) {
        const peakRgb = sampleSpectrumRgb(peakValues[i]);
        const capY = h - padBottom - peakValues[i] * usableH - 4;
        eqCtx.fillStyle = "rgba(" + peakRgb.r + ", " + peakRgb.g + ", " + peakRgb.b + ", 0.95)";
        drawRoundedRect(eqCtx, x, Math.max(padTop, capY), barW, 3, 1.5);
        eqCtx.fill();
      }
    }
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  // ================= RADIO STREAM ENGINE =================
  function clearConnectTimeout() {
    if (connectTimeout !== null) {
      clearTimeout(connectTimeout);
      connectTimeout = null;
    }
  }

  function stopAllAudioElements() {
    [audioCors, audioFallback].forEach(function (el) {
      el.pause();
      el.removeAttribute("src");
      el.load();
    });
  }

  function stopRadio() {
    playbackToken += 1;
    needsUserTap = false;
    isPlayingAudio = false;
    clearConnectTimeout();
    activeStationId = "off";

    stopAllAudioElements();

    clearError();
    renderStationUI();
  }

  function failover(station, failedIndex, token, wasCors) {
    if (token !== playbackToken) return;
    if (failedIndex !== currentStreamIndex) return;
    clearConnectTimeout();

    if (wasCors) {
      tryStreamUrl(station, failedIndex, token, false);
      return;
    }
    tryStreamUrl(station, failedIndex + 1, token, true);
  }

  function tryStreamUrl(station, streamIndex, token, useCors) {
    if (token !== playbackToken) return;

    if (streamIndex >= station.streams.length) {
      isPlayingAudio = false;
      showError("Failed to connect to " + station.name + ". Check network or iCUE permissions.");
      return;
    }

    currentStreamIndex = streamIndex;
    corsEnabledForCurrent = useCors;
    const url = station.streams[streamIndex];

    clearConnectTimeout();
    stopAllAudioElements();

    activeAudio = useCors ? audioCors : audioFallback;
    if (useCors) {
      ensureAudioGraph();
    }
    applyVolumeUI();
    activeAudio.src = url;
    activeAudio.load();

    connectTimeout = setTimeout(function () {
      if (token !== playbackToken) return;
      if (activeAudio.readyState < 2 || activeAudio.paused) {
        failover(station, streamIndex, token, useCors);
      }
    }, 8000);

    const playPromise = activeAudio.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise.catch(function (err) {
        if (token !== playbackToken) return;
        if (err && err.name === "AbortError") return;
        clearConnectTimeout();
        if (err && err.name === "NotAllowedError") {
          needsUserTap = true;
          isPlayingAudio = false;
          renderStationUI();
          showError("Autoplay blocked — tap START on screen.");
          return;
        }
        failover(station, streamIndex, token, useCors);
      });
    }
  }

  function selectStation(stationId, fromUserGesture) {
    const station = findStationById(stationId);
    if (!station || station.id === "off") {
      stopRadio();
      return;
    }

    if (fromUserGesture) {
      ensureAudioGraph();
    }

    activeStationId = station.id;
    lastPlayedStationId = station.id;
    needsUserTap = false;
    isPlayingAudio = false;
    clearError();
    saveState();
    renderStationUI();

    playbackToken += 1;
    const token = playbackToken;
    applyVolumeUI();
    tryStreamUrl(station, 0, token, true);
  }

  [audioCors, audioFallback].forEach(function (el) {
    el.addEventListener("playing", function () {
      if (el !== activeAudio) return;
      clearConnectTimeout();
      if (activeStationId === "off") return;
      isPlayingAudio = true;
      needsUserTap = false;
      clearError();
      renderStationUI();
    });

    el.addEventListener("pause", function () {
      if (el !== activeAudio) return;
      if (activeStationId === "off") {
        isPlayingAudio = false;
      }
    });

    el.addEventListener("error", function () {
      if (el !== activeAudio) return;
      if (activeStationId === "off") return;
      isPlayingAudio = false;
      const station = findStationById(activeStationId);
      failover(station, currentStreamIndex, playbackToken, corsEnabledForCurrent);
    });
  });

  // ================= EVENT HANDLERS =================
  powerBtn.addEventListener("click", function () {
    closePopover(stationMenu, stationTrigger);
    closePopover(deviceMenu, deviceTrigger);
    if (activeStationId === "off") {
      if (lastPlayedStationId !== "off") {
        selectStation(lastPlayedStationId, true);
      } else {
        showError("No stations configured in stations.json.");
      }
    } else if (needsUserTap) {
      selectStation(activeStationId, true);
    } else {
      stopRadio();
    }
  });

  volumeSlider.addEventListener("pointerdown", function () {
    isDraggingSlider = true;
  });

  window.addEventListener("pointerup", function () {
    if (isDraggingSlider) {
      isDraggingSlider = false;
      pushVolumeToBridge(true);
    }
  });

  volumeSlider.addEventListener("input", function () {
    volumePercent = clamp(Number(volumeSlider.value), 0, 100);
    if (volumePercent > 0 && isMuted) {
      isMuted = false;
    }
    applyVolumeUI();
    saveState();
    pushVolumeToBridge(false);
  });

  volumeSlider.addEventListener("change", function () {
    isDraggingSlider = false;
    pushVolumeToBridge(true);
  });

  muteBtn.addEventListener("click", function () {
    isMuted = !isMuted;
    applyVolumeUI();
    pushVolumeToBridge(true);
  });

  setupPopover(stationTrigger, stationMenu, renderStationUI);
  setupPopover(deviceTrigger, deviceMenu, function () {
    pollWindowsBridge().then(renderDeviceUI);
  });

  // ================= BOOT =================
  loadSavedState();
  applyVolumeUI();
  renderStationUI();
  renderDeviceUI();
  pollWindowsBridge();
  setInterval(pollWindowsBridge, 600);
  drawEqualizer(0);
})();
