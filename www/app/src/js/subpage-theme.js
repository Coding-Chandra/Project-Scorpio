(function () {
  const root = document.documentElement;
  const UI_KEY = "ui-theme";
  const MODE_KEY = "notozApp_theme";
  const SEED_KEY = "md3e-seed";

  function resolveMode(rawMode) {
    const mode = rawMode || localStorage.getItem(MODE_KEY) || "system";
    if (mode === "system") {
      return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
    return mode === "light" ? "light" : "dark";
  }

  function applySeed(rawHex) {
    const hex = String(rawHex || localStorage.getItem(SEED_KEY) || "#6750A4").trim();
    const clean = hex.replace("#", "");
    if (/^[0-9a-f]{6}$/i.test(clean)) {
      const rgb = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16)).join(",");
      root.style.setProperty("--md-seed", rgb);
    }
  }

  function applySubpageTheme({ ui, theme, seed } = {}) {
    const nextUi = ui || localStorage.getItem(UI_KEY) || "ios";
    const nextTheme = resolveMode(theme);
    root.setAttribute("data-ui", nextUi);
    root.setAttribute("data-theme", nextTheme);
    applySeed(seed);
  }

  applySubpageTheme();

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data || {};
    if (data.type === "INIT_THEME") {
      applySubpageTheme({ ui: data.ui, theme: data.theme, seed: data.seed });
    } else if (data.type === "SET_UI_THEME") {
      applySubpageTheme({ ui: data.theme });
    } else if (data.type === "SET_THEME" || data.type === "SYSTEM_THEME_CHANGED") {
      applySubpageTheme({ theme: data.theme });
    } else if (data.type === "SET_MD3E_COLOR") {
      applySubpageTheme({ ui: "md3e", seed: data.seed || data.color });
    }
  });

  window.addEventListener("storage", (event) => {
    if ([UI_KEY, MODE_KEY, SEED_KEY].includes(event.key)) {
      applySubpageTheme();
    }
  });

  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      if ((localStorage.getItem(MODE_KEY) || "system") === "system") {
        applySubpageTheme();
      }
    };
    if (mq.addEventListener) mq.addEventListener("change", onSystemChange);
    else if (mq.addListener) mq.addListener(onSystemChange);
  }
})();
