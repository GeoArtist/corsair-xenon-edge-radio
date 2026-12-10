(function () {
  "use strict";

  const BRIDGE_URL = "http://127.0.0.1:47821";
  const STORAGE_KEY = "xeneon_radio_v2_state";

  const STATIONS = [
    {
      id: "off",
      name: "Wyłączone",
      meta: "OFF",
      logo: "resources/logo-off.svg",
      streams: []
    },
    {
      id: "eska-olsztyn",
      name: "ESKA Olsztyn",
      meta: "89.9 FM",
      logo: "resources/logo-eska.svg",
      streams: [
        "https://ic1.smcdn.pl/2110-1.mp3",
        "https://ic2.smcdn.pl/2110-1.mp3",
        "https://waw.ic.smcdn.pl/2110-1.mp3"
      ]
    },
    {
      id: "rmf-fm",
      name: "RMF FM",
      meta: "MP3 128k",
      logo: "resources/logo-rmf.svg",
      streams: [
        "https://rs6-krk2.rmfstream.pl/rmf_fm",
        "https://rs201-krk-cyfronet.rmfstream.pl/rmf_fm",
        "https://rs202-krk-cyfronet.rmfstream.pl/rmf_fm"
      ]
    },
    {
      id: "radio-zet",
      name: "Radio ZET",
      meta: "MP3 128k",
      logo: "resources/logo-zet.svg",
      streams: [
        "https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO_ZET.mp3",
        "https://zt01.cdn.eurozet.pl/zet-net.mp3",
        "https://zt02.cdn.eurozet.pl/zet-net.mp3"
      ]
    }
  ];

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

  // State
  let activeStationId = "off";
  let lastPlayedStationId = "eska-olsztyn";
  let currentStreamIndex = 0;
  let playbackToken = 0;
  let connectTimeout = null;
  let needsUserTap = false;
  let isPlayingAudio = false;
  let corsEnabledForCurrent = true;

  let volumePercent = 70;
  let isMuted = false;

  // Audio device & Windows Bridge state
  let bridgeAvailable = false;
  let winDevices = [];
  let webDevices = [];
  let selectedDeviceId = "default"; // Windows device ID, Web sinkId, or "default"
  let selectedDeviceName = "Domyślne (Windows)";
  let activeWebSinkId = "";
  let isDraggingSlider = false;
  let lastLocalVolumeWriteAt = 0;
  let bridgeVolumeTimer = null;

  // Web Audio Equalizer state
  let audioCtx = null;
  let analyser = null;
  let sourceNode = null;
  let freqData = null;
  let barValues = [];
  let peakValues = [];
  let eqRafId = null;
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
      if (typeof saved.selectedDeviceId === "string") {
        selectedDeviceId = saved.selectedDeviceId;
      }
      if (typeof saved.selectedDeviceName === "string") {
        selectedDeviceName = saved.selectedDeviceName;
      }
    } catch (_) {}
  }

  function saveState() {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          volumePercent: volumePercent,
          lastPlayedStationId: lastPlayedStationId,
          selectedDeviceId: selectedDeviceId,
          selectedDeviceName: selectedDeviceName
        })
      );
    } catch (_) {}
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function findStationById(id) {
    return STATIONS.find(function (s) { return s.id === id; }) || STATIONS[0];
  }

  function findStationByName(name) {
    return STATIONS.find(function (s) { return s.name === name; }) || null;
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

    // Keyboard navigation fallback when focusgroup is not supported natively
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
      powerLabel.textContent = "URUCHOM";
    } else {
      powerLabel.textContent = isOn ? "WYŁĄCZ" : "WŁĄCZ";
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
      offLabel.textContent = "Wyłącz radio";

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

  // ================= VOLUME & WINDOWS AUDIO BRIDGE =================
  function applyVolumeUI() {
    const shown = isMuted ? 0 : volumePercent;
    volumeSlider.value = String(volumePercent);
    volumeSlider.style.setProperty("--vol-pct", shown + "%");
    volumeValue.textContent = shown + "%";

    const mutedVisual = isMuted || volumePercent === 0;
    volIconOn.classList.toggle("hidden", mutedVisual);
    volIconOff.classList.toggle("hidden", !mutedVisual);
    muteBtn.classList.toggle("is-muted", mutedVisual);

    // When synced with Windows Core Audio, let Windows scale the device volume (avoid double-attenuation)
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

  function pushVolumeToBridge(immediate) {
    if (!bridgeAvailable) return;
    lastLocalVolumeWriteAt = Date.now();

    const send = function () {
      const payload = {
        deviceId: selectedDeviceId || "default",
        volume: volumePercent,
        muted: isMuted
      };
      fetch(BRIDGE_URL + "/volume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).catch(function () {
        // Bridge stopped — gracefully fall back to internal audio volume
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
    }, 55);
  }

  function setBridgeStatus(online) {
    if (bridgeAvailable === online) return;
    bridgeAvailable = online;
    winSyncBadge.classList.toggle("hidden", !online);
    applyVolumeUI();
    renderDeviceUI();
  }

  function normalizeDevName(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/^default\s*-\s*/i, "")
      .replace(/^domyślne\s*-\s*/i, "")
      .replace(/^communications\s*-\s*/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  async function refreshWebAudioOutputs() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      webDevices = [];
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      webDevices = list.filter(function (d) { return d.kind === "audiooutput"; });
    } catch (_) {
      webDevices = [];
    }
  }

  async function applySinkToElements(sinkId) {
    activeWebSinkId = sinkId || "";
    if (typeof audioCors.setSinkId === "function") {
      await audioCors.setSinkId(activeWebSinkId);
    }
    if (typeof audioFallback.setSinkId === "function") {
      await audioFallback.setSinkId(activeWebSinkId);
    }
    if (audioCtx && typeof audioCtx.setSinkId === "function") {
      await audioCtx.setSinkId(activeWebSinkId);
    }
  }

  async function applyAudioSink(targetId, targetName) {
    if (typeof audioCors.setSinkId !== "function" && (!audioCtx || typeof audioCtx.setSinkId !== "function")) return;
    try {
      if (!targetId || targetId === "default") {
        await applySinkToElements("");
        return;
      }

      await refreshWebAudioOutputs();

      // 1. Direct web sinkId match (standalone mode)
      const direct = webDevices.find(function (d) { return d.deviceId === targetId; });
      if (direct) {
        await applySinkToElements(direct.deviceId);
        return;
      }

      // 2. Match Windows friendly name -> Chromium audiooutput label
      const needle = normalizeDevName(targetName);
      if (needle) {
        let match = webDevices.find(function (d) {
          return normalizeDevName(d.label) === needle;
        });
        if (!match) {
          match = webDevices.find(function (d) {
            const lbl = normalizeDevName(d.label);
            return lbl && (lbl.includes(needle) || needle.includes(lbl));
          });
        }
        if (match) {
          await applySinkToElements(match.deviceId);
          return;
        }
      }
    } catch (err) {
      showError("Nie udało się przełączyć wyjścia audio: " + (err && err.message ? err.message : "brak uprawnień"));
    }
  }

  async function pollWindowsBridge() {
    try {
      const resp = await fetch(BRIDGE_URL + "/devices", { cache: "no-store" });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const data = await resp.json();
      if (!data || !data.ok || !Array.isArray(data.devices)) throw new Error("Invalid payload");

      winDevices = data.devices;
      setBridgeStatus(true);

      const defaultDev = winDevices.find(function (d) { return d.isDefault; }) || winDevices[0];
      let activeDev = defaultDev;
      if (selectedDeviceId && selectedDeviceId !== "default") {
        const found = winDevices.find(function (d) { return d.id === selectedDeviceId; });
        if (found) {
          activeDev = found;
        } else {
          selectedDeviceId = "default";
        }
      }

      if (activeDev) {
        selectedDeviceName = selectedDeviceId === "default" ? "Domyślne: " + activeDev.name : activeDev.name;
        deviceLabel.textContent = selectedDeviceName;

        // Sync volume from Windows unless user is currently dragging or just changed slider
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

      if (deviceMenu.matches && ((supportsPopover && deviceMenu.matches(":popover-open")) || deviceMenu.classList.contains("is-open"))) {
        renderDeviceUI();
      }
    } catch (_) {
      setBridgeStatus(false);
    }
  }

  function renderDeviceUI() {
    deviceMenuList.innerHTML = "";

    const options = [];
    if (bridgeAvailable && winDevices.length > 0) {
      const def = winDevices.find(function (d) { return d.isDefault; }) || winDevices[0];
      options.push({
        id: "default",
        name: "Domyślne Windows (" + (def ? def.name : "Aktywne") + ")",
        meta: def ? def.volume + "%" : "WIN",
        volume: def ? def.volume : null,
        muted: def ? def.muted : null
      });
      winDevices.forEach(function (d) {
        options.push({
          id: d.id,
          name: d.name,
          meta: d.muted ? "MUTE" : d.volume + "%",
          volume: d.volume,
          muted: d.muted
        });
      });
    } else {
      options.push({
        id: "default",
        name: "Domyślne (Windows)",
        meta: "AUTO"
      });
      webDevices.forEach(function (d, idx) {
        if (!d.deviceId || d.deviceId === "default" || d.deviceId === "communications") return;
        options.push({
          id: d.deviceId,
          name: d.label || "Urządzenie audio #" + (idx + 1),
          meta: "WEB"
        });
      });
    }

    const activeOpt = options.find(function (o) { return o.id === selectedDeviceId; }) || options[0];
    if (activeOpt) {
      deviceLabel.textContent = activeOpt.name;
    }

    options.forEach(function (opt) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "menu-item" + (opt.id === selectedDeviceId ? " active" : "");
      if (!("focusGroup" in HTMLElement.prototype)) btn.setAttribute("role", "menuitem");

      const nameEl = document.createElement("span");
      nameEl.className = "menu-item-name";
      nameEl.textContent = opt.name;

      const metaEl = document.createElement("span");
      metaEl.className = "menu-item-meta";
      metaEl.textContent = opt.meta;

      btn.appendChild(nameEl);
      btn.appendChild(metaEl);

      btn.addEventListener("click", function () {
        closePopover(deviceMenu, deviceTrigger);
        selectedDeviceId = opt.id;
        selectedDeviceName = opt.name;
        deviceLabel.textContent = opt.name;
        if (typeof opt.volume === "number") {
          volumePercent = clamp(Math.round(opt.volume), 0, 100);
        }
        if (typeof opt.muted === "boolean") {
          isMuted = opt.muted;
        }
        applyVolumeUI();
        saveState();
        clearError();
        applyAudioSink(opt.id, opt.name);
        renderDeviceUI();
      });

      deviceMenuList.appendChild(btn);
    });
  }

  // ================= WEB AUDIO FFT EQUALIZER =================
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

      if (activeWebSinkId && typeof audioCtx.setSinkId === "function") {
        audioCtx.setSinkId(activeWebSinkId).catch(function () {});
      }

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
    eqRafId = requestAnimationFrame(drawEqualizer);
    resizeCanvas();

    const w = eqStage.clientWidth;
    const h = eqStage.clientHeight;
    if (w <= 0 || h <= 0) return;

    eqCtx.clearRect(0, 0, w, h);

    // Subtle dark horizontal grid lines
    eqCtx.strokeStyle = "rgba(45, 255, 138, 0.07)";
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

    const grad = eqCtx.createLinearGradient(0, h - padBottom, 0, padTop);
    grad.addColorStop(0, "#059669");
    grad.addColorStop(0.55, "#19e67a");
    grad.addColorStop(0.88, "#4dff9e");
    grad.addColorStop(1, "#caffdf");

    const t = (now || 0) * 0.001;
    const volScale = isMuted ? 0.06 : Math.max(0.2, volumePercent / 100);

    for (let i = 0; i < barCount; i++) {
      let target = 0;

      if (isPlayingAudio) {
        if (hasRealSignal) {
          // Logarithmic frequency bin mapping across audible radio spectrum (bins 1..92)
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
          // Gentle boost on upper frequencies so full spectrum dances nicely
          const tilt = 0.92 + (i / barCount) * 0.42;
          target = clamp(avg * tilt, 0.04, 1);
        } else if (!reducedMotion) {
          // Smooth fallback pulse when playing a non-CORS backup stream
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

      // Bar glow + fill
      eqCtx.save();
      if (barValues[i] > 0.04) {
        eqCtx.shadowColor = "rgba(45, 255, 138, 0.55)";
        eqCtx.shadowBlur = 10;
        eqCtx.fillStyle = grad;
      } else {
        eqCtx.fillStyle = "rgba(45, 255, 138, 0.16)";
      }
      drawRoundedRect(eqCtx, x, y, barW, barH, r);
      eqCtx.fill();
      eqCtx.restore();

      // Peak hold cap
      if (peakValues[i] > 0.06) {
        const capY = h - padBottom - peakValues[i] * usableH - 4;
        eqCtx.fillStyle = "#b8ffd4";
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

    // If CORS failed on this URL, retry same URL without CORS before moving to next server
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
      showError("Błąd połączenia ze stacją " + station.name + ". Sprawdź sieć lub uprawnienia w iCUE.");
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
          showError("Autoplay zablokowany — dotknij przycisku URUCHOM.");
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
    applyAudioSink(selectedDeviceId, selectedDeviceName);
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
      selectStation(lastPlayedStationId, true);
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
    refreshWebAudioOutputs().then(renderDeviceUI);
    pollWindowsBridge();
  });

  // ================= iCUE INTEGRATION =================
  function readIcueGlobal(name) {
    try {
      if (typeof window[name] !== "undefined") return window[name];
    } catch (_) {}
    try {
      if (name === "icueVolume" && typeof icueVolume !== "undefined") return icueVolume;
      if (name === "icueStation" && typeof icueStation !== "undefined") return icueStation;
    } catch (_) {}
    return undefined;
  }

  function syncFromICUE() {
    const vol = readIcueGlobal("icueVolume");
    if (!bridgeAvailable && typeof vol === "number" && !Number.isNaN(vol)) {
      volumePercent = clamp(Math.round(vol), 0, 100);
      applyVolumeUI();
    }
    const st = readIcueGlobal("icueStation");
    if (typeof st === "string") {
      const target = findStationByName(st);
      if (target && target.id !== activeStationId) {
        selectStation(target.id, false);
      }
    }
  }

  window.icueEvents = {
    onICUEInitialized: syncFromICUE,
    onDataUpdated: syncFromICUE
  };

  // ================= BOOT =================
  loadSavedState();
  applyVolumeUI();
  renderStationUI();
  refreshWebAudioOutputs().then(renderDeviceUI);
  pollWindowsBridge();
  setInterval(pollWindowsBridge, 700);
  drawEqualizer(0);

  if (typeof window.iCUE_initialized !== "undefined" && window.iCUE_initialized) {
    syncFromICUE();
  }
})();
