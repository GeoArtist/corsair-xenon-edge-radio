(function () {
  "use strict";

  const STORAGE_KEY = "xeneon_radio_v4_state";

  const OFF_STATION = {
    id: "off",
    name: "Off",
    meta: "OFF",
    logo: "resources/logo-off.svg",
    streams: []
  };

  // Bright Green -> Yellow -> Orange -> Red spectrum color stops (low -> high)
  const SPECTRUM_STOPS = [
    { pos: 0.00, r: 93,  g: 221, b: 50  }, // #5ddd32 Bright Green
    { pos: 0.36, r: 250, g: 204, b: 21  }, // #facc15 Yellow
    { pos: 0.68, r: 251, g: 146, b: 60  }, // #fb923c Orange
    { pos: 1.00, r: 255, g: 69,  b: 58  }  // #ff453a Red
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
  const rootEl = document.documentElement;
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

  // Playback & metadata state
  let activeStationId = "off";
  let lastPlayedStationId = STATIONS.length > 1 ? STATIONS[1].id : "off";
  let currentStreamIndex = 0;
  let playbackToken = 0;
  let connectTimeout = null;
  let needsUserTap = false;
  let isPlayingAudio = false;
  let corsEnabledForCurrent = true;

  let nowPlayingTimer = null;
  let nowPlayingTickTimer = null;
  let nowPlayingAbort = null;
  let nowPlayingToken = 0;
  const eskaScheduleCache = {}; // { [stationId]: { list: Array, fetchedAt: number } }
  const lastTrackCache = {};    // { [stationId]: { title, artist, fetchedAt } }

  // Theme state (configurable via iCUE Appearance settings)
  let eqStyleMode = "Green to Red";
  let accentRgb = { r: 93, g: 221, b: 50 }; // #5ddd32
  let greenRgb = { r: 48, g: 209, b: 88 };  // #30d158
  let lastThemeSig = "";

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

  // ================= PERSISTENCE & HELPERS =================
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

  function parseHexColor(hex, fallback) {
    if (typeof hex !== "string") return fallback;
    const clean = hex.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
      return {
        r: parseInt(clean.slice(0, 2), 16),
        g: parseInt(clean.slice(2, 4), 16),
        b: parseInt(clean.slice(4, 6), 16)
      };
    }
    if (/^[0-9a-fA-F]{3}$/.test(clean)) {
      return {
        r: parseInt(clean[0] + clean[0], 16),
        g: parseInt(clean[1] + clean[1], 16),
        b: parseInt(clean[2] + clean[2], 16)
      };
    }
    return fallback;
  }

  function sampleSpectrumRgb(level) {
    const t = clamp(level, 0, 1);
    for (let i = 0; i < SPECTRUM_STOPS.length - 1; i++) {
      const a = SPECTRUM_STOPS[i];
      const b = SPECTRUM_STOPS[i + 1];
      if (t >= a.pos && t <= b.pos) {
        const f = (t - a.pos) / (b.pos - a.pos || 1);
        return {
          r: Math.round(a.r + (b.r - a.r) * f),
          g: Math.round(a.g + (b.g - a.g) * f),
          b: Math.round(a.b + (b.b - a.b) * f)
        };
      }
    }
    const last = SPECTRUM_STOPS[SPECTRUM_STOPS.length - 1];
    return { r: last.r, g: last.g, b: last.b };
  }

  function normalizeIcueColor(val) {
    if (typeof val !== "string") return "";
    const s = val.trim();
    if (!s) return "";
    // Handle Qt 8-digit #AARRGGBB if encountered (e.g. #ff16191d -> #16191d)
    if (/^#[0-9a-fA-F]{8}$/.test(s)) {
      const aa = parseInt(s.slice(1, 3), 16);
      const r = parseInt(s.slice(3, 5), 16);
      const g = parseInt(s.slice(5, 7), 16);
      const b = parseInt(s.slice(7, 9), 16);
      return "rgba(" + r + ", " + g + ", " + b + ", " + (aa / 255).toFixed(3) + ")";
    }
    return s;
  }

  // ================= iCUE APPEARANCE SETTINGS =================
  function readIcueGlobal(name) {
    try {
      if (typeof window[name] !== "undefined") return window[name];
    } catch (_) {}
    try {
      if (name === "backgroundColor" && typeof backgroundColor !== "undefined") return backgroundColor;
      if (name === "cardColor" && typeof cardColor !== "undefined") return cardColor;
      if (name === "cardOpacity" && typeof cardOpacity !== "undefined") return cardOpacity;
      if (name === "accentColor" && typeof accentColor !== "undefined") return accentColor;
      if (name === "liquidGlass" && typeof liquidGlass !== "undefined") return liquidGlass;
      if (name === "equalizerStyle" && typeof equalizerStyle !== "undefined") return equalizerStyle;
    } catch (_) {}
    return undefined;
  }

  function parseIcueBool(val) {
    if (typeof val === "boolean") return val;
    if (typeof val === "number") return val !== 0;
    if (typeof val === "string") {
      const s = val.trim().toLowerCase();
      if (s === "true" || s === "1" || s === "on" || s === "yes") return true;
      if (s === "false" || s === "0" || s === "off" || s === "no") return false;
    }
    return undefined;
  }

  function parseEqStyle(val) {
    if (typeof val === "number") {
      return val === 1 ? "Liquid Green" : "Green to Red";
    }
    if (typeof val === "string" && val.trim()) {
      const s = val.trim().toLowerCase();
      if (s === "1" || s.indexOf("liquid") >= 0) return "Liquid Green";
      return "Green to Red";
    }
    return undefined;
  }

  function applyThemeFromICUE() {
    const bgRaw = readIcueGlobal("backgroundColor");
    const cardRaw = readIcueGlobal("cardColor");
    const cardOpRaw = readIcueGlobal("cardOpacity");
    const accRaw = readIcueGlobal("accentColor");
    const glassRaw = readIcueGlobal("liquidGlass");
    const eqRaw = readIcueGlobal("equalizerStyle");

    const sig = [bgRaw, cardRaw, cardOpRaw, accRaw, glassRaw, eqRaw].map(String).join("|");
    if (sig === lastThemeSig) return;
    lastThemeSig = sig;

    const bg = normalizeIcueColor(bgRaw);
    if (bg) {
      rootEl.style.setProperty("--bg-base", bg);
      document.documentElement.style.background = bg;
      document.body.style.background = bg;
    }

    const cardHex = typeof cardRaw === "string" && cardRaw.trim() ? cardRaw.trim() : "#22262b";
    const cardRgb = parseHexColor(cardHex.replace(/^#[0-9a-fA-F]{2}([0-9a-fA-F]{6})$/, "#$1"), { r: 34, g: 38, b: 43 });
    const parsedOp = Number(cardOpRaw);
    const opPct = Number.isFinite(parsedOp) ? clamp(parsedOp, 0, 100) : 40;
    rootEl.style.setProperty("--card-bg", normalizeIcueColor(cardHex) || "#22262b");
    rootEl.style.setProperty(
      "--card-surface",
      "rgba(" + cardRgb.r + ", " + cardRgb.g + ", " + cardRgb.b + ", " + (opPct / 100).toFixed(2) + ")"
    );

    const acc = normalizeIcueColor(accRaw);
    if (acc) {
      rootEl.style.setProperty("--accent", acc);
      accentRgb = parseHexColor(accRaw, { r: 93, g: 221, b: 50 });
    }

    const glass = parseIcueBool(glassRaw);
    if (typeof glass === "boolean") {
      document.body.classList.toggle("liquid-glass", glass);
    }

    const eqMode = parseEqStyle(eqRaw);
    if (eqMode) {
      eqStyleMode = eqMode;
    }
  }

  window.icueEvents = {
    onICUEInitialized: applyThemeFromICUE,
    onDataUpdated: applyThemeFromICUE
  };

  // ================= NOW PLAYING METADATA =================
  const AD_PLACEHOLDER_RE = /^(reklama|reklamy|stop_ad_break|ad_break|advert|commercial|wiadomo[sś]ci|fakty|serwis|eska|rmf\s*fm|radio\s*zet)$/i;

  function formatDisplayText(raw) {
    const s = String(raw || "").replace(/\s+/g, " ").trim();
    if (!s) return "";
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
    if (nowPlayingTickTimer !== null) {
      clearInterval(nowPlayingTickTimer);
      nowPlayingTickTimer = null;
    }
    if (nowPlayingAbort) {
      try { nowPlayingAbort.abort(); } catch (_) {}
      nowPlayingAbort = null;
    }
    renderNowPlaying("", "");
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
        if (!Number.isNaN(endMs) && endMs < now - 20000) continue;
        if (startMs > bestStart) {
          bestStart = startMs;
          best = item;
        }
      }
    }

    if (!best) {
      // Fallback: pick earliest upcoming or most recent item if clocks slightly drift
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
    if (fallbackUrl) urls.push(fallbackUrl);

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

  async function pollNowPlayingOnce(station, token) {
    if (!station || station.id === "off" || token !== nowPlayingToken) return;
    const cfg = station.nowPlaying || { type: "icy" };

    if (nowPlayingAbort) {
      try { nowPlayingAbort.abort(); } catch (_) {}
    }
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    nowPlayingAbort = ctrl;
    // Generous 12s timeout so slower CORS fallbacks (e.g. allorigins) complete reliably
    const timeoutId = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 12000) : null;

    try {
      let track = null;

      if (cfg.type === "onlineradiobox" && cfg.url) {
        const resp = await fetch(cfg.url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
        if (resp.ok) {
          const data = await resp.json();
          if (data && (data.iName || data.title)) {
            if (data.iName) {
              track = { title: data.iName, artist: data.iArtist || "" };
            } else {
              const rawTitle = String(data.title || "").trim();
              const sepIdx = rawTitle.indexOf(" - ");
              if (sepIdx > 0) {
                track = {
                  artist: rawTitle.slice(0, sepIdx).trim(),
                  title: rawTitle.slice(sepIdx + 3).trim()
                };
              } else {
                track = { title: rawTitle, artist: "" };
              }
            }
          }
        }
      } else if (cfg.type === "eska" && (cfg.url || cfg.fallbackUrl)) {
        const list = await fetchJsonWithFallback(cfg.url, cfg.fallbackUrl, ctrl ? ctrl.signal : undefined);
        if (Array.isArray(list) && list.length > 0) {
          eskaScheduleCache[station.id] = { list: list, fetchedAt: Date.now() };
          track = pickCurrentEskaTrack(list);
        }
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
        lastTrackCache[station.id] = { title: track.title, artist: track.artist, fetchedAt: Date.now() };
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
    const cfg = station.nowPlaying || { type: "icy" };

    // Immediately show cached track if fresh so switching back and forth feels instant
    if (cfg.type === "eska" && eskaScheduleCache[station.id]) {
      const cached = eskaScheduleCache[station.id];
      const instant = pickCurrentEskaTrack(cached.list);
      if (instant) {
        renderNowPlaying(instant.title, instant.artist);
      }
      // Advance locally every 5s against cached schedule (which covers ~10 minutes ahead)
      nowPlayingTickTimer = setInterval(function () {
        if (token !== nowPlayingToken) return;
        const entry = eskaScheduleCache[station.id];
        if (!entry) return;
        const cur = pickCurrentEskaTrack(entry.list);
        if (cur) renderNowPlaying(cur.title, cur.artist);
      }, 5000);

      // Refresh schedule from network if older than 45s, then every 60s
      if (Date.now() - cached.fetchedAt > 45000) {
        pollNowPlayingOnce(station, token);
      }
      nowPlayingTimer = setInterval(function () {
        pollNowPlayingOnce(station, token);
      }, 60000);
      return;
    }

    if (lastTrackCache[station.id] && Date.now() - lastTrackCache[station.id].fetchedAt < 30000) {
      const c = lastTrackCache[station.id];
      renderNowPlaying(c.title, c.artist);
    }

    pollNowPlayingOnce(station, token);
    const intervalMs = cfg.type === "eska" ? 60000 : 15000;
    nowPlayingTimer = setInterval(function () {
      pollNowPlayingOnce(station, token);
    }, intervalMs);

    if (cfg.type === "eska") {
      nowPlayingTickTimer = setInterval(function () {
        if (token !== nowPlayingToken) return;
        const entry = eskaScheduleCache[station.id];
        if (!entry) return;
        const cur = pickCurrentEskaTrack(entry.list);
        if (cur) renderNowPlaying(cur.title, cur.artist);
      }, 5000);
    }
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

  // ================= WEB AUDIO EQUALIZER (LIQUID GREEN AREA-CHART + RAINBOW OPTION) =================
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
    eqCtx.strokeStyle = "rgba(255, 255, 255, 0.045)";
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

    const isLiquidGreen = eqStyleMode === "Liquid Green";

    let barGrad;
    let trailGrad;

    if (!isLiquidGreen) {
      // Default: Bright Green (#5ddd32) -> Yellow (#facc15) -> Orange (#fb923c) -> Red (#ff453a)
      barGrad = eqCtx.createLinearGradient(0, h - padBottom, 0, padTop);
      barGrad.addColorStop(0.00, "rgba(93, 221, 50, 0.72)");
      barGrad.addColorStop(0.36, "rgba(250, 204, 21, 0.76)");
      barGrad.addColorStop(0.68, "rgba(251, 146, 60, 0.78)");
      barGrad.addColorStop(1.00, "rgba(255, 69, 58, 0.82)");

      trailGrad = eqCtx.createLinearGradient(0, h - padBottom, 0, padTop);
      trailGrad.addColorStop(0.00, "rgba(93, 221, 50, 0.20)");
      trailGrad.addColorStop(0.36, "rgba(250, 204, 21, 0.21)");
      trailGrad.addColorStop(0.68, "rgba(251, 146, 60, 0.22)");
      trailGrad.addColorStop(1.00, "rgba(255, 69, 58, 0.24)");
    } else {
      // Optional Liquid Green mode: bright green area-chart fill
      const gR = greenRgb.r, gG = greenRgb.g, gB = greenRgb.b;
      const aR = accentRgb.r, aG = accentRgb.g, aB = accentRgb.b;

      barGrad = eqCtx.createLinearGradient(0, h - padBottom, 0, padTop);
      barGrad.addColorStop(0.00, "rgba(" + gR + ", " + gG + ", " + gB + ", 0.14)");
      barGrad.addColorStop(0.55, "rgba(" + gR + ", " + gG + ", " + gB + ", 0.42)");
      barGrad.addColorStop(1.00, "rgba(" + aR + ", " + aG + ", " + aB + ", 0.72)");

      trailGrad = eqCtx.createLinearGradient(0, h - padBottom, 0, padTop);
      trailGrad.addColorStop(0.00, "rgba(" + gR + ", " + gG + ", " + gB + ", 0.05)");
      trailGrad.addColorStop(1.00, "rgba(" + aR + ", " + aG + ", " + aB + ", 0.20)");
    }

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

      const rise = reducedMotion ? 0.14 : 0.50;
      const fall = reducedMotion ? 0.08 : 0.28;
      barValues[i] += (target - barValues[i]) * (target > barValues[i] ? rise : fall);

      if (barValues[i] >= trailValues[i]) {
        trailValues[i] = barValues[i];
      } else {
        const decayFactor = reducedMotion ? 0.985 : 0.966;
        const decayStep = reducedMotion ? 0.001 : 0.0022;
        trailValues[i] = Math.max(barValues[i], trailValues[i] * decayFactor - decayStep);
      }

      if (barValues[i] > peakValues[i]) {
        peakValues[i] = barValues[i];
      } else {
        peakValues[i] = Math.max(trailValues[i], peakValues[i] - (reducedMotion ? 0.003 : 0.009));
      }

      const x = padX + i * (barW + gap);
      const r = Math.min(4, barW / 2);

      // 1. Subtle trailing ghost shadow behind falling bar
      if (trailValues[i] > barValues[i] + 0.008 && trailValues[i] > 0.04) {
        const trailH = Math.max(4, trailValues[i] * usableH);
        const trailY = h - padBottom - trailH;
        eqCtx.fillStyle = trailGrad;
        drawRoundedRect(eqCtx, x, trailY, barW, trailH, r);
        eqCtx.fill();
      }

      // 2. Main live bar (translucent fill + crisp bright top line in Liquid Green mode)
      const barH = Math.max(4, barValues[i] * usableH);
      const y = h - padBottom - barH;

      eqCtx.save();
      if (barValues[i] > 0.04) {
        if (!isLiquidGreen) {
          const topRgb = sampleSpectrumRgb(barValues[i]);
          eqCtx.shadowColor = "rgba(" + topRgb.r + ", " + topRgb.g + ", " + topRgb.b + ", 0.26)";
          eqCtx.shadowBlur = 6;
        } else {
          eqCtx.shadowColor = "rgba(" + greenRgb.r + ", " + greenRgb.g + ", " + greenRgb.b + ", 0.20)";
          eqCtx.shadowBlur = 5;
        }
        eqCtx.fillStyle = barGrad;
      } else {
        eqCtx.fillStyle = "rgba(93, 221, 50, 0.14)";
      }
      drawRoundedRect(eqCtx, x, y, barW, barH, r);
      eqCtx.fill();
      eqCtx.restore();

      // In Liquid Green mode, draw a crisp bright top stroke on each active bar
      if (isLiquidGreen && barValues[i] > 0.04) {
        eqCtx.fillStyle = "rgba(" + accentRgb.r + ", " + accentRgb.g + ", " + accentRgb.b + ", 0.92)";
        drawRoundedRect(eqCtx, x, y, barW, 2.5, 1.25);
        eqCtx.fill();
      }

      // 3. Subtle floating peak cap
      if (peakValues[i] > 0.06) {
        const capY = h - padBottom - peakValues[i] * usableH - 4;
        if (!isLiquidGreen) {
          const peakRgb = sampleSpectrumRgb(peakValues[i]);
          eqCtx.fillStyle = "rgba(" + peakRgb.r + ", " + peakRgb.g + ", " + peakRgb.b + ", 0.68)";
        } else {
          eqCtx.fillStyle = "rgba(" + accentRgb.r + ", " + accentRgb.g + ", " + accentRgb.b + ", 0.60)";
        }
        drawRoundedRect(eqCtx, x, Math.max(padTop, capY), barW, 2.2, 1.1);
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

    // Start Now Playing lookup immediately on station switch (shows cached title in 0ms if available!)
    startNowPlayingPolling(station);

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

  // ================= OPTIONAL DEMO PREVIEW (?demo=playing | ?demo=menu | ?demo=off) =================
  function applyDemoModeIfRequested() {
    let params;
    try {
      params = new URLSearchParams(window.location.search);
    } catch (_) {
      return;
    }
    const demo = params.get("demo");
    if (!demo) return;

    const eqParam = params.get("eq");
    if (eqParam) eqStyleMode = eqParam;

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
  applyThemeFromICUE();
  applyVolumeUI();
  renderStationUI();
  applyDemoModeIfRequested();
  drawEqualizer(0);

  // Poll iCUE appearance globals periodically as a safety net in case iCUE updates values without firing onDataUpdated
  setInterval(applyThemeFromICUE, 500);

  if (typeof window.iCUE_initialized !== "undefined" && window.iCUE_initialized) {
    applyThemeFromICUE();
  }
})();
