(() => {
  "use strict";

  const ext = globalThis.browser || globalThis.chrome;
  const PRESETS = [0.5, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const $ = (id) => document.getElementById(id);

  const el = {
    reset: $("reset-btn"),
    error: $("error-banner"),
    panel: $("controls-panel"),
    status: $("video-status"),
    slider: $("speed-slider"),
    down: $("step-down-btn"),
    up: $("step-up-btn"),
    input: $("rate-input"),
    presets: $("presets-grid"),
    rememberRow: $("remember-row"),
    remember: $("remember-checkbox"),
    rememberLabel: $("remember-label"),
  };

  let tabId = null;
  let host = "";
  let rate = 1;
  let count = 0;
  let seq = 0;

  const clamp = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(Math.min(16, Math.max(0.1, n)) * 100) / 100 : 1;
  };
  const same = (a, b) => Math.abs(a - b) < 0.005;

  async function exec(details) {
    try {
      return await ext.scripting.executeScript({ target: { tabId, allFrames: true }, ...details });
    } catch {
      return await ext.scripting.executeScript({ target: { tabId }, ...details });
    }
  }

  async function runController(func, args = []) {
    let res = await exec({ func, args });
    if (!res?.length || res.some((r) => r && !r.error && !r.result)) {
      await exec({ files: ["src/content.js"] });
      res = await exec({ func, args });
    }
    const states = (res || []).map((r) => r?.result).filter(Boolean);
    const primary =
      states.find((s) => s.count > 0 && s.playing) ||
      states.find((s) => s.count > 0) ||
      states.find((s) => s.targetRate !== null) ||
      states[0];
    return {
      count: states.reduce((sum, s) => sum + (s.count || 0), 0),
      rate: primary ? clamp(primary.rate) : 1,
      host: primary?.host || "",
    };
  }

  async function saveSiteRate(remember, value) {
    if (!host) return;
    const stored = (await ext.storage.local.get("siteRates"))?.siteRates || {};
    const next = { ...stored };
    if (remember) next[host] = clamp(value);
    else delete next[host];
    await ext.storage.local.set({ siteRates: next });
  }

  function render() {
    el.slider.value = String(Math.min(4, Math.max(0.25, rate)));
    if (document.activeElement !== el.input) el.input.value = rate.toFixed(2);
    el.input.style.width = `${Math.max(3.2, (el.input.value.length || 1) * 0.88 + 0.2)}ch`;

    el.status.textContent = count === 0 ? "no video yet" : count === 1 ? "1 video" : `${count} videos`;
    el.reset.disabled = tabId === null || same(rate, 1);

    for (const btn of el.presets.children) {
      btn.classList.toggle("is-active", same(Number(btn.dataset.rate), rate));
    }

    el.remember.disabled = !host;
    el.rememberRow.classList.toggle("is-disabled", !host);
    el.rememberLabel.textContent = host ? `remember for ${host}` : "site memory unavailable";
    if (!host) el.remember.checked = false;
  }

  function fail(msg) {
    el.error.hidden = false;
    el.error.textContent = msg;
    el.panel.classList.add("is-disabled");
    el.reset.disabled = true;
  }

  async function apply(nextRate) {
    if (tabId === null) return;
    const id = ++seq;
    rate = clamp(nextRate);
    render();
    try {
      const state = await runController((v) => globalThis.__vidSpeed?.setRate(v) || null, [rate]);
      if (id !== seq) return;
      count = state.count;
      rate = state.rate;
      if (el.remember.checked) await saveSiteRate(true, rate);
      if (id === seq) render();
    } catch {
      if (id === seq) fail("unable to update speed");
    }
  }

  for (const p of PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-btn";
    btn.dataset.rate = String(p);
    btn.textContent = `${p}×`;
    btn.onclick = () => apply(p);
    el.presets.appendChild(btn);
  }

  el.reset.onclick = () => apply(1);
  el.slider.oninput = () => apply(el.slider.value);
  el.down.onclick = () => apply(rate - 0.1);
  el.up.onclick = () => apply(rate + 0.1);
  el.remember.onchange = () => saveSiteRate(el.remember.checked, rate);

  el.input.oninput = () => {
    const n = el.input.value.trim() ? Number(el.input.value) : NaN;
    if (Number.isFinite(n) && n >= 0.1 && n <= 16) apply(n);
    else render();
  };

  const commitInput = () => {
    const n = el.input.value.trim() ? Number(el.input.value) : NaN;
    const next = Number.isFinite(n) && n > 0 ? clamp(n) : rate;
    el.input.value = next.toFixed(2);
    if (Number.isFinite(n) && n > 0) apply(next);
    else render();
  };
  el.input.onchange = commitInput;
  el.input.onkeydown = (e) => {
    if (e.key === "Enter") {
      commitInput();
      el.input.blur();
    }
  };

  (async () => {
    try {
      const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
      if (!tab || typeof tab.id !== "number") return fail("no active tab found");
      tabId = tab.id;
      try {
        const u = new URL(tab.url || "");
        if (/^https?:$/.test(u.protocol)) host = u.hostname;
      } catch {}

      const [state, stored] = await Promise.all([
        runController(() => globalThis.__vidSpeed?.getState() || null),
        ext.storage.local.get("siteRates"),
      ]);
      count = state.count;
      rate = state.rate;
      if (!host && state.host) host = state.host;
      if (host && stored?.siteRates?.[host] > 0) el.remember.checked = true;
      render();
    } catch {
      tabId = null;
      fail("unavailable on browser system pages");
    }
  })();
})();
