(() => {
  "use strict";
  if (globalThis.__vidSpeed) return;

  const ext = globalThis.browser || globalThis.chrome;
  const host = /^https?:$/.test(location.protocol) ? location.hostname : "";
  const watched = new WeakSet();

  let targetRate = null;
  let manualSet = false;
  let internalWrite = false;
  let loadUntil = 0;
  let reenforces = 0;

  const clamp = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(Math.min(16, Math.max(0.1, n)) * 100) / 100 : 1;
  };
  const same = (a, b) => Math.abs(a - b) < 0.005;

  function getVideos(root = document) {
    const out = [...root.querySelectorAll("video")];
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) out.push(...getVideos(el.shadowRoot));
    }
    return out;
  }

  function applyTo(video, rate) {
    if (same(video.playbackRate, rate) && same(video.defaultPlaybackRate, rate)) return;
    internalWrite = true;
    try {
      video.defaultPlaybackRate = rate;
      video.playbackRate = rate;
    } catch {
    } finally {
      internalWrite = false;
    }
  }

  function watch(video) {
    if (watched.has(video)) return;
    watched.add(video);

    const onLoad = () => {
      loadUntil = Date.now() + 2000;
      reenforces = 0;
      if (targetRate !== null) applyTo(video, targetRate);
    };
    for (const ev of ["loadstart", "emptied", "loadedmetadata"]) {
      video.addEventListener(ev, onLoad);
    }

    video.addEventListener("ratechange", () => {
      if (internalWrite || targetRate === null) return;
      if (Date.now() <= loadUntil && !same(video.playbackRate, targetRate) && reenforces < 6) {
        reenforces++;
        applyTo(video, targetRate);
      } else if (Date.now() > loadUntil && !same(video.playbackRate, targetRate)) {
        targetRate = clamp(video.playbackRate);
      }
    });
  }

  function sync() {
    const videos = getVideos();
    for (const video of videos) {
      watch(video);
      if (targetRate !== null) applyTo(video, targetRate);
    }
    return videos;
  }

  function getState() {
    const videos = sync();
    const primary =
      videos.find((v) => !v.paused && !v.ended && v.readyState > 0) ||
      videos.find((v) => v.readyState > 0 || v.currentSrc) ||
      videos[0];
    return {
      count: videos.length,
      playing: Boolean(primary && !primary.paused && !primary.ended),
      rate: primary ? clamp(primary.playbackRate) : (targetRate ?? 1),
      targetRate,
      host,
    };
  }

  function setRate(nextRate, fromSaved = false) {
    if (!fromSaved) manualSet = true;
    targetRate = clamp(nextRate);
    loadUntil = Date.now() + 2000;
    reenforces = 0;
    return getState();
  }

  globalThis.__vidSpeed = { getState, setRate };

  sync();
  new MutationObserver((muts) => {
    if (muts.some((m) => m.addedNodes.length)) sync();
  }).observe(document.documentElement || document, { childList: true, subtree: true });

  const onNav = () => {
    loadUntil = Date.now() + 2000;
    reenforces = 0;
    sync();
  };
  for (const ev of ["yt-navigate-finish", "yt-page-data-updated", "popstate"]) {
    addEventListener(ev, onNav);
  }

  if (host && ext?.storage?.local) {
    ext.storage.local
      .get("siteRates")
      .then((res) => {
        const saved = Number(res?.siteRates?.[host]);
        if (!manualSet && Number.isFinite(saved) && saved > 0) setRate(saved, true);
      })
      .catch(() => {});
  }
})();
