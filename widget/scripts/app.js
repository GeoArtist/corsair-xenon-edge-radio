(function () {
  "use strict";

  const STORAGE_KEY = "xeneon_radio_v3_state";

  const OFF_STATION = {
    id: "off",
    name: "Off",
    meta: "OFF",
    logo: "resources/logo-off.svg",
    streams: []
  };

  // Spectrum color stops (low -> high): green -> yellow -> orange -> red -> purple
  const EQ_STOPS = [
    { pos: 0.00, r: 34,  g: 232, b: 130 }, // #22e882 Green
    { pos: 0.28, r: 245, g: 198, b: 36  }, // #f5c624 Yellow
    { pos: 0.54, r: 248, g: 140, b: 56  }, // #f88c38 Orange
    { pos: 0.78, r: 235, g: 68,  b: 74  }, // #eb444a Red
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
          streams: s.streams.map(String),
          nowPlaying: s.nowPlaying && typeof s.nowPlaying === "object" ? s.nowPlaying : { type: "icy" }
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

  const nowPlayingEl = document.getElementById("nowPlaying");
  const nowPlayingTitle = document.getElementById("nowPlayingTitle");
  const nowPlayingArtist = document.getElementById("nowPlayingArtist");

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
  let nowPlayingTimer = null;
  let nowPlayingAbort = null;
  let nowPlayingToken = 0;

  // Plugin volume state
  let volumePercent = 70;
  let isMuted = false;

  // Web Audio Equalizer state
  let audioCtx = null;
  let analyser = null;
  let sourceNode = null;
  let freqData = null;
  let barValues = [];
  let trailValues = [];
  let peakValues = [];
  let reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const supportsPopover = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, "popover");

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

  // ================= NOW PLAYING METADATA =================
  const AD_PLACEHOLDER_RE = /^(reklama|reklamy|stop_ad_break|ad_break|advert|commercial|wiadomo[sś]ci|fakty|serwis|eska|rmf\s*fm|radio\s*zet)$/i;

  function formatDisplayText(raw) {
    const s = String(raw || "").replace(/\s+/g, " ").trim();
    if (!s) return "";
    // Convert ALL-CAPS station RDS strings (e.g. "ALL OF MY LOVE") to clean Title Case
    const letters = s.replace(/[^a-zA-ZąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, "");
    if (letters.length >= 4 && letters === letters.toUpperCase()) {
      return s.toLowerCase().replace(/(^|[\s/(\-])([a-zA-Ząćęłńóśźż])/g, function (m, sep, ch) {
        return sep + ch.toUpperCase();
      });
    }
    return s;
  }

  function renderNowPlaying(title, artist) {
    const cleanTitle = formatDisplayText(title);
    const cleanArtist = formatDisplayText(artist);

    if (!cleanTitle || AD_PLACEHOLDER_RE.test(cleanTitle)) {
      nowPlayingTitle.textContent = "";
      nowPlayingArtist.textContent = "";
      nowPlayingEl.classList.add("hidden");
      return;
    }

    nowPlayingTitle.textContent = cleanTitle;
    if (cleanArtist && !AD_PLACEHOLDER_RE.test(cleanArtist)) {
      nowPlayingArtist.textContent = cleanArtist;
      nowPlayingArtist.classList.remove("hidden");
    } else {
      nowPlayingArtist.textContent = "";
      nowPlayingArtist.classList.add("hidden");
    }
    nowPlayingEl.classList.remove("hidden");
  }

  function stopNowPlayingPolling() {
    nowPlayingToken += 1;
    if (nowPlayingTimer !== null) {
      clearInterval(nowPlayingTimer);
      nowPlayingTimer = null;
    }
    if (nowPlayingAbort) {
      try { nowPlayingAbort.abort(); } catch (_) {}
      nowPlayingAbort = null;
    }
    renderNowPlaying("", "");
  }

  async function fetchIcyMetadata(streamUrl, signal) {
    const resp = await fetch(streamUrl, {
      method: "GET",
      headers: { "Icy-MetaData": "1" },
      cache: "no-store",
      signal: signal
    });
    if (!resp.ok || !resp.body || !resp.body.getReader) return null;

    const reader = resp.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: false });
    let collected = "";
    let totalBytes = 0;

    try {
      while (totalBytes < 65536) {
        const chunk = await reader.read();
        if (chunk.done || !chunk.value) break;
        totalBytes += chunk.value.byteLength;
        collected += decoder.decode(chunk.value, { stream: true });

        const match = collected.match(/StreamTitle='([^']*)'/);
        if (match) {
          const rawTitle = match[1].trim();
          if (!rawTitle || AD_PLACEHOLDER_RE.test(rawTitle)) {
            return { title: "", artist: "" };
          }
          const sepIdx = rawTitle.indexOf(" - ");
          if (sepIdx > 0) {
            return {
              artist: rawTitle.slice(0, sepIdx).trim(),
              title: rawTitle.slice(sepIdx + 3).trim()
            };
          }
          return { title: rawTitle, artist: "" };
        }
      }
    } finally {
      try { await reader.cancel(); } catch (_) {}
    }
    return null;
  }

  function pickCurrentEskaTrack(list) {
    if (!Array.isArray(list) || list.length === 0) return null;
    const now = Date.now();
    let best = null;
    let bestStart = -Infinity;

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || !item.name) continue;
      const startMs = item.start_time ? Date.parse(item.start_time) : NaN;
      const endMs = item.end_time ? Date.parse(item.end_time) : NaN;
      if (!Number.isNaN(startMs) && startMs <= now + 5000) {
        if (!Number.isNaN(endMs) && endMs < now - 15000) continue;
        if (startMs > bestStart) {
          bestStart = startMs;
          best = item;
        }
      }
    }

    if (!best) {
      best = list[list.length - 1];
    }
    if (!best) return null;

    const artists = Array.isArray(best.artists)
      ? best.artists.map(function (a) { return a && a.name ? String(a.name).trim() : ""; }).filter(Boolean).join(", ")
      : "";
    return { title: best.name || "", artist: artists };
  }

  async function fetchJsonWithFallback(primaryUrl, fallbackUrl, signal) {
    const urls = [];
    if (primaryUrl) urls.push(primaryUrl);
    if (fallbackUrl) {
      const sep = fallbackUrl.indexOf("?") >= 0 ? "&" : "?";
      urls.push(fallbackUrl + sep + "_t=" + Math.floor(Date.now() / 15000));
    }

    for (let i = 0; i < urls.length; i++) {
      try {
        const resp = await fetch(urls[i], { cache: "no-store", signal: signal });
        if (resp.ok) {
          return await resp.json();
        }
      } catch (_) {
        // Try next URL (e.g. CORS fallback)
      }
    }
    return null;
  }

  async function pollNowPlayingOnce(station, token) {
    if (!station || station.id === "off" || token !== nowPlayingToken) return;
    const cfg = station.nowPlaying || { type: "icy" };

    if (nowPlayingAbort) {
      try { nowPlayingAbort.abort(); } catch (_) {}
    }
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    nowPlayingAbort = ctrl;
    const timeoutId = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 6000) : null;

    try {
      let track = null;

      if (cfg.type === "eska" && (cfg.url || cfg.fallbackUrl)) {
        const list = await fetchJsonWithFallback(cfg.url, cfg.fallbackUrl, ctrl ? ctrl.signal : undefined);
        track = pickCurrentEskaTrack(list);
      } else if (cfg.type === "rmfon" && cfg.url) {
        const resp = await fetch(cfg.url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
        if (resp.ok) {
          const list = await resp.json();
          if (Array.isArray(list)) {
            const current = list.find(function (item) { return item && item.order === 0; });
            if (current) {
              track = { title: current.title || "", artist: current.author || "" };
            }
          }
        }
      } else if (cfg.type === "eurozet" && cfg.url) {
        const resp = await fetch(cfg.url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
        if (resp.ok) {
          const text = (await resp.text()).trim();
          const cleaned = text.replace(/^[a-zA-Z_$][\w$]*\s*\(/, "").replace(/\)\s*;?\s*$/, "");
          const data = JSON.parse(cleaned);
          if (data && data.now) {
            track = { title: data.now.title || "", artist: data.now.artist || "" };
          }
        }
      } else if (cfg.type === "icy") {
        const streamUrl = station.streams[currentStreamIndex] || station.streams[0];
        if (streamUrl) {
          track = await fetchIcyMetadata(streamUrl, ctrl ? ctrl.signal : undefined);
        }
      }

      if (token !== nowPlayingToken) return;
      if (track) {
        renderNowPlaying(track.title, track.artist);
      }
    } catch (_) {
      // Metadata lookup is best-effort; never interrupt audio playback
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
      if (nowPlayingAbort === ctrl) nowPlayingAbort = null;
    }
  }

  function startNowPlayingPolling(station) {
    stopNowPlayingPolling();
    if (!station || station.id === "off") return;
    const token = nowPlayingToken;
    pollNowPlayingOnce(station, token);
    nowPlayingTimer = setInterval(function () {
      pollNowPlayingOnce(station, token);
    }, 15000);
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

  // ================= POPOVER MENU ALIGNMENT =================
  function positionMenuAtTrigger(trigger, menu) {
    // Measure the untransformed .picker-wrap container so :hover translate / :active scale never shift alignment
    const anchorEl = trigger.parentElement || trigger;
    const rect = anchorEl.getBoundingClientRect();
    const maxLeft = Math.max(4, window.innerWidth - 350);
    const left = Math.max(4, Math.min(rect.left, maxLeft));
    const top = Math.max(4, rect.top);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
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
          positionMenuAtTrigger(trigger, menu);
        }
      });
      menu.addEventListener("toggle", function (ev) {
        trigger.setAttribute("aria-expanded", ev.newState === "open" ? "true" : "false");
      });
    } else {
      trigger.addEventListener("click", function (ev) {
        ev.stopPropagation();
        const opening = !menu.classList.contains("is-open");
        if (opening) {
          if (onBeforeOpen) onBeforeOpen();
          positionMenuAtTrigger(trigger, menu);
          menu.classList.add("is-open");
          trigger.setAttribute("aria-expanded", "true");
        } else {
          closePopover(menu, trigger);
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
    stationTrigger.classList.toggle("is-off", !isOn);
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

  // ================= PLUGIN VOLUME =================
  function applyVolumeUI() {
    const shown = isMuted ? 0 : volumePercent;
    volumeSlider.value = String(volumePercent);
    volumeSlider.style.setProperty("--vol-pct", shown + "%");
    volumeValue.textContent = shown + "%";

    const mutedVisual = isMuted || volumePercent === 0;
    volIconOn.classList.toggle("hidden", mutedVisual);
    volIconOff.classList.toggle("hidden", !mutedVisual);
    muteBtn.classList.toggle("is-muted", mutedVisual);
    volumeValue.classList.toggle("is-muted", mutedVisual);

    [audioCors, audioFallback].forEach(function (el) {
      el.volume = isMuted ? 0 : volumePercent / 100;
      el.muted = isMuted;
    });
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
      trailValues = new Array(barCount).fill(0);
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

    // Full-spectrum vertical gradient starting from green: green -> yellow -> orange -> red -> purple
    const barGrad = eqCtx.createLinearGradient(0, h - padBottom, 0, padTop);
    barGrad.addColorStop(0.00, "rgba(34, 232, 130, 0.76)");
    barGrad.addColorStop(0.28, "rgba(245, 198, 36, 0.76)");
    barGrad.addColorStop(0.54, "rgba(248, 140, 56, 0.76)");
    barGrad.addColorStop(0.78, "rgba(235, 68, 74, 0.78)");
    barGrad.addColorStop(1.00, "rgba(168, 85, 247, 0.80)");

    // Translucent trailing ghost shadow gradient ("afterimage" behind falling bars)
    const trailGrad = eqCtx.createLinearGradient(0, h - padBottom, 0, padTop);
    trailGrad.addColorStop(0.00, "rgba(34, 232, 130, 0.22)");
    trailGrad.addColorStop(0.28, "rgba(245, 198, 36, 0.22)");
    trailGrad.addColorStop(0.54, "rgba(248, 140, 56, 0.23)");
    trailGrad.addColorStop(0.78, "rgba(235, 68, 74, 0.24)");
    trailGrad.addColorStop(1.00, "rgba(168, 85, 247, 0.25)");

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

      // Snappy main bar attack & brisk decay so the trailing ghost shadow clearly separates
      const rise = reducedMotion ? 0.14 : 0.50;
      const fall = reducedMotion ? 0.08 : 0.28;
      barValues[i] += (target - barValues[i]) * (target > barValues[i] ? rise : fall);

      // Ghost trail: immediately pushed up by the main bar, then glides slowly down when the bar falls
      if (barValues[i] >= trailValues[i]) {
        trailValues[i] = barValues[i];
      } else {
        const decayFactor = reducedMotion ? 0.985 : 0.966;
        const decayStep = reducedMotion ? 0.001 : 0.0022;
        trailValues[i] = Math.max(barValues[i], trailValues[i] * decayFactor - decayStep);
      }

      // Thin peak-hold cap gliding slightly slower than the trail
      if (barValues[i] > peakValues[i]) {
        peakValues[i] = barValues[i];
      } else {
        peakValues[i] = Math.max(trailValues[i], peakValues[i] - (reducedMotion ? 0.003 : 0.009));
      }

      const x = padX + i * (barW + gap);
      const r = Math.min(5, barW / 2);

      // 1. Draw subtle ghost shadow smear behind the main bar when falling
      if (trailValues[i] > barValues[i] + 0.008 && trailValues[i] > 0.04) {
        const trailH = Math.max(4, trailValues[i] * usableH);
        const trailY = h - padBottom - trailH;
        eqCtx.fillStyle = trailGrad;
        drawRoundedRect(eqCtx, x, trailY, barW, trailH, r);
        eqCtx.fill();
      }

      // 2. Draw main live bar on top (covers the trail when rising back up)
      const barH = Math.max(4, barValues[i] * usableH);
      const y = h - padBottom - barH;

      eqCtx.save();
      if (barValues[i] > 0.04) {
        const topRgb = sampleSpectrumRgb(barValues[i]);
        eqCtx.shadowColor = "rgba(" + topRgb.r + ", " + topRgb.g + ", " + topRgb.b + ", 0.28)";
        eqCtx.shadowBlur = 7;
        eqCtx.fillStyle = barGrad;
      } else {
        eqCtx.fillStyle = "rgba(34, 232, 130, 0.14)";
      }
      drawRoundedRect(eqCtx, x, y, barW, barH, r);
      eqCtx.fill();
      eqCtx.restore();

      // 3. Subtle peak cap colored to match its height on the spectrum scale
      if (peakValues[i] > 0.06) {
        const peakRgb = sampleSpectrumRgb(peakValues[i]);
        const capY = h - padBottom - peakValues[i] * usableH - 4;
        eqCtx.fillStyle = "rgba(" + peakRgb.r + ", " + peakRgb.g + ", " + peakRgb.b + ", 0.65)";
        drawRoundedRect(eqCtx, x, Math.max(padTop, capY), barW, 2.5, 1.25);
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
    stopNowPlayingPolling();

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
    stopNowPlayingPolling();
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
      startNowPlayingPolling(findStationById(activeStationId));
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

  volumeSlider.addEventListener("input", function () {
    volumePercent = clamp(Number(volumeSlider.value), 0, 100);
    if (volumePercent > 0 && isMuted) {
      isMuted = false;
    }
    applyVolumeUI();
    saveState();
  });

  muteBtn.addEventListener("click", function () {
    isMuted = !isMuted;
    applyVolumeUI();
  });

  setupPopover(stationTrigger, stationMenu, renderStationUI);

  // ================= OPTIONAL DEMO PREVIEW (?demo=playing | ?demo=menu) =================
  function applyDemoModeIfRequested() {
    let params;
    try {
      params = new URLSearchParams(window.location.search);
    } catch (_) {
      return;
    }
    const demo = params.get("demo");
    if (!demo) return;

    const demoStation = params.get("station") || (STATIONS[1] ? STATIONS[1].id : "off");
    activeStationId = findStationById(demoStation).id;
    isPlayingAudio = activeStationId !== "off";
    volumePercent = 72;
    isMuted = false;
    applyVolumeUI();
    renderStationUI();
    if (isPlayingAudio) {
      renderNowPlaying("Blinding Lights", "The Weeknd");
    } else {
      renderNowPlaying("", "");
    }

    // Seed realistic spectrum & trailing ghost shadow bars for static preview captures
    const count = clamp(Math.floor(eqStage.clientWidth / 24), 16, 40);
    barValues = new Array(count).fill(0);
    trailValues = new Array(count).fill(0);
    peakValues = new Array(count).fill(0);
    for (let i = 0; i < count; i++) {
      const n = i / Math.max(1, count - 1);
      const env = Math.pow(1 - n, 0.72);
      const val = clamp(env * (0.58 + 0.36 * Math.sin(i * 0.62 + 0.5) + 0.14 * Math.cos(i * 1.35)), 0.05, 0.94);
      const trailBoost = i % 3 === 0 ? 0.16 : i % 2 === 0 ? 0.09 : 0.04;
      barValues[i] = val;
      trailValues[i] = clamp(val + trailBoost, val, 0.96);
      peakValues[i] = clamp(trailValues[i] + 0.03, trailValues[i], 0.98);
    }

    if (demo === "menu") {
      positionMenuAtTrigger(stationTrigger, stationMenu);
      stationMenu.style.transition = "none";
      stationMenu.style.opacity = "1";
      stationMenu.style.scale = "1";
      if (supportsPopover) {
        try { stationMenu.showPopover(); } catch (_) {}
      } else {
        stationMenu.classList.add("is-open");
      }
      stationTrigger.setAttribute("aria-expanded", "true");
    }
  }

  // ================= BOOT =================
  loadSavedState();
  applyVolumeUI();
  renderStationUI();
  applyDemoModeIfRequested();
  drawEqualizer(0);
})();
