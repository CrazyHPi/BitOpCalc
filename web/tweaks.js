/* ============================================================
   BitOpCalc — Tweaks
   Three display parameters, applied as data attributes on <html>:
   surface (paper / ink), density, and the bench grid.
   ============================================================ */

(() => {
  "use strict";

  const KEY = "bitopcalc.tweaks.v1";
  const DEFAULTS = {
    theme: "paper",
    density: "comfortable",
    grid: "on",
    binary: "off",
    signed: "off",
  };
  const VALID = {
    theme: ["paper", "ink"],
    density: ["comfortable", "compact"],
    grid: ["on", "off"],
    binary: ["on", "off"],
    signed: ["on", "off"],
  };

  /* The readout starts lean: hex and unsigned only. The other two values are
     opt-in, and stay opt-in across reloads. */
  const CELLS = {
    binary: document.querySelector(".readout-binary"),
    signed: document.querySelector(".readout-signed"),
  };

  const root = document.documentElement;
  const panel = document.getElementById("tweaks-panel");
  const toggle = document.getElementById("tweaks-toggle");
  if (!panel || !toggle) return;

  const groups = Array.from(panel.querySelectorAll("[data-tweak]"));

  const state = Object.assign({}, DEFAULTS, readStored());

  function readStored() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      const out = {};
      for (const key of Object.keys(DEFAULTS)) {
        if (parsed && VALID[key] && VALID[key].includes(parsed[key])) out[key] = parsed[key];
      }
      return out;
    } catch (_) {
      return {};
    }
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (_) {
      /* storage is optional — the page still works without it */
    }
  }

  function apply() {
    root.dataset.theme = state.theme;
    root.dataset.density = state.density;
    root.dataset.grid = state.grid;

    for (const group of groups) {
      const key = group.dataset.tweak;
      for (const btn of group.querySelectorAll("button")) {
        const active = btn.dataset.value === state[key];
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      }
    }

    for (const key of Object.keys(CELLS)) {
      if (CELLS[key]) CELLS[key].hidden = state[key] !== "on";
    }
  }

  function set(key, value) {
    if (!VALID[key] || !VALID[key].includes(value)) return;
    state[key] = value;
    apply();
    persist();
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }

  for (const group of groups) {
    group.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-value]");
      if (!btn) return;
      set(group.dataset.tweak, btn.dataset.value);
    });
  }

  toggle.addEventListener("click", () => {
    setOpen(panel.hidden);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) {
      e.stopPropagation();
      setOpen(false);
    }
  }, true);

  document.addEventListener("click", (e) => {
    if (panel.hidden) return;
    if (e.target.closest("#tweaks")) return;
    setOpen(false);
  });

  apply();
})();
