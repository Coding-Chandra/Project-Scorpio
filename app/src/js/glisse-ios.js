/**
 * ============================================================================
 * GLISSE iOS 26 LIQUID GLASS RUNTIME (Vanilla JS Port of 0kzh/glisse)
 * ============================================================================
 * Experimental iOS 26 Liquid Glass engine gated behind Dev Tools
 * (`notozApp_glisse_ios_enabled` === "true" && `data-ui` === "ios").
 *
 * Implements:
 * - Analytical damped harmonic springs (`spring.ts`)
 * - Superellipse SDF rim lighting: standard & along-rim (`refraction.ts`, `lens.ts`)
 * - Snell's law squircle bezel SVG displacement + RGB dispersion (`lens.ts`)
 * - Pointer/touch squash-and-stretch press physics (`press.ts`)
 * - Sliding menu highlight plate + scrub/hover tracking (`menu-rows.tsx`)
 * - Interactive swipe-to-dismiss sheets with rubber-banding (`sheet.tsx`)
 * - Lifted clear-glass lens switches with drag gestures (`switch.tsx`)
 * - SearchField clear button & focus ring (`search-field.tsx`, `input.tsx`)
 * ============================================================================
 */
(function (global) {
    "use strict";

    const DEV_MODE_KEY = "notozApp_developer_mode";
    const GLISSE_KEY = "notozApp_glisse_ios_enabled";
    const GLISSE_READABLE_KEY = "notozApp_glisse_readability_enabled";
    const UI_KEY = "ui-theme";
    const LG_FILTER_KEY = "notozApp_lg_filter_enabled";
    const LG_ENGINE_KEY = "notozApp_lg_engine";

    const SVG_NS = "http://www.w3.org/2000/svg";
    const VAST = 80000;
    const RIM_WIDTH = 1.22;
    const EDGE_WIDTH = 0.5;
    const GLOW = 0.31;
    const GLOW_FALL = 2.1;
    const GLOW_REACH = 7;
    const PAST = 3;
    const BETWEEN = 2;

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const unit = (value) => clamp(value, 0, 1);

    function isGlisseActive() {
        const root = document.documentElement;
        return (
            root.getAttribute("data-ui") === "ios" &&
            root.getAttribute("data-ios-glisse") === "true"
        );
    }

    function readStorageGlisseEnabled() {
        try {
            return (
                localStorage.getItem(GLISSE_KEY) !== "false" &&
                localStorage.getItem(LG_FILTER_KEY) !== "false" &&
                localStorage.getItem(LG_ENGINE_KEY) !== "og"
            );
        } catch {
            return false;
        }
    }

    function readStorageGlisseReadable() {
        try {
            return localStorage.getItem(GLISSE_READABLE_KEY) === "true";
        } catch {
            return false;
        }
    }

    function syncPerformanceAttributes() {
        if (typeof window.syncPerformanceAttrs === "function") {
            window.syncPerformanceAttrs();
            return;
        }
        const root = document.documentElement;
        if (!root) return;
        try {
            const flags = [
                ["notozApp_perf_no_animations", "data-perf-no-animations"],
                ["notozApp_perf_reduce_blur", "data-perf-reduce-blur"],
                ["notozApp_perf_reduce_shadows", "data-perf-reduce-shadows"],
                ["notozApp_perf_exp_static_blur", "data-perf-exp-static-blur"],
                ["notozApp_perf_exp_transition_blur_pause", "data-perf-exp-transition-blur-pause"],
                ["notozApp_perf_exp_lazy_render", "data-perf-exp-lazy-render"],
                ["notozApp_perf_exp_gboard_fix", "data-perf-exp-gboard-fix"],
            ];
            for (const [k, attr] of flags) {
                const raw = localStorage.getItem(k);
                if (raw === "true") root.setAttribute(attr, "true");
                else if (raw === "false") root.removeAttribute(attr);
            }
        } catch {}
    }

    function syncRootAttribute() {
        syncPerformanceAttributes();
        const root = document.documentElement;
        const ui = root.getAttribute("data-ui") || localStorage.getItem(UI_KEY) || "ios";
        const active = ui === "ios" && readStorageGlisseEnabled();
        const readable = active && readStorageGlisseReadable();
        if (active) {
            if (root.getAttribute("data-ios-glisse") !== "true") {
                root.setAttribute("data-ios-glisse", "true");
            }
            if (readable) {
                if (root.getAttribute("data-ios-glisse-readable") !== "true") {
                    root.setAttribute("data-ios-glisse-readable", "true");
                }
            } else if (root.hasAttribute("data-ios-glisse-readable")) {
                root.removeAttribute("data-ios-glisse-readable");
            }
            if (root.hasAttribute("data-lg-filter")) {
                root.removeAttribute("data-lg-filter");
            }
            if (root.style.getPropertyValue("--lg-filter-url")) {
                root.style.setProperty("--lg-filter-url", "");
            }
        } else {
            if (root.hasAttribute("data-ios-glisse")) {
                root.removeAttribute("data-ios-glisse");
            }
            if (root.hasAttribute("data-ios-glisse-readable")) {
                root.removeAttribute("data-ios-glisse-readable");
            }
            if (typeof global.updateLGFilterReference === "function") {
                // Avoid recursion if updateLGFilterReference calls syncRootAttribute
                if (!syncRootAttribute._inUpdate) {
                    syncRootAttribute._inUpdate = true;
                    try {
                        global.updateLGFilterReference();
                    } finally {
                        syncRootAttribute._inUpdate = false;
                    }
                }
            }
        }
        return active;
    }

    // ------------------------------------------------------------------------
    // 1. ANALYTICAL SPRING ENGINE (from glisse/src/internal/spring.ts)
    // ------------------------------------------------------------------------
    const movingSprings = new Set();
    let springRaf = 0;
    let springLastTime = 0;

    function prefersReducedMotion() {
        return (
            document.documentElement.getAttribute("data-perf-no-animations") === "true" ||
            !!global.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        );
    }

    function prefersReducedTransparency() {
        return (
            document.documentElement.getAttribute("data-perf-reduce-blur") === "true" ||
            !!global.matchMedia?.("(prefers-reduced-transparency: reduce), (prefers-contrast: more)").matches
        );
    }

    function advanceSpring(s, dt) {
        const x = s.value - s.target;
        const v = s.velocity;
        const half = s.damping / 2;
        const discriminant = half * half - s.stiffness;

        if (Math.abs(discriminant) < 1e-4) {
            const decay = Math.exp(-half * dt);
            const b = v + half * x;
            s.value = s.target + decay * (x + b * dt);
            s.velocity = decay * (v - half * b * dt);
        } else if (discriminant > 0) {
            const root = Math.sqrt(discriminant);
            const r1 = -half + root;
            const r2 = -half - root;
            const a = (v - r2 * x) / (r1 - r2);
            const b = x - a;
            s.value = s.target + a * Math.exp(r1 * dt) + b * Math.exp(r2 * dt);
            s.velocity = a * r1 * Math.exp(r1 * dt) + b * r2 * Math.exp(r2 * dt);
        } else {
            const omega = Math.sqrt(-discriminant);
            const decay = Math.exp(-half * dt);
            const cos = Math.cos(omega * dt);
            const sin = Math.sin(omega * dt);
            s.value = s.target + decay * (x * cos + ((v + half * x) / omega) * sin);
            s.velocity = decay * (v * cos - ((half * v + s.stiffness * x) / omega) * sin);
        }
    }

    function springTick(time) {
        springRaf = 0;
        const dt = Math.min(0.1, Math.max(0, (time - springLastTime) / 1000));
        springLastTime = time;
        for (const s of movingSprings) {
            advanceSpring(s, dt);
            if (Math.abs(s.value - s.target) < 1e-4 && Math.abs(s.velocity) < 1e-3) {
                s.value = s.target;
                s.velocity = 0;
                movingSprings.delete(s);
            }
            s.paint(s.value);
        }
        if (movingSprings.size) {
            springRaf = requestAnimationFrame(springTick);
        }
    }

    function createSpring(value, stiffness, damping, paint) {
        const s = { value, target: value, velocity: 0, stiffness, damping, paint };
        return {
            paint: () => paint(s.value),
            set(target, instant = false, velocity) {
                s.target = target;
                if (velocity !== undefined) s.velocity = velocity;
                if (instant || document.hidden || prefersReducedMotion()) {
                    s.value = target;
                    s.velocity = 0;
                    movingSprings.delete(s);
                    paint(target);
                    return;
                }
                movingSprings.add(s);
                if (!springRaf) {
                    springLastTime = Number(document.timeline?.currentTime ?? performance.now());
                    springRaf = requestAnimationFrame(springTick);
                }
            },
            tune(nextStiffness, nextDamping) {
                s.stiffness = nextStiffness;
                s.damping = nextDamping;
            },
            stop() {
                movingSprings.delete(s);
            },
        };
    }

    // ------------------------------------------------------------------------
    // 2. SUPERELLIPSE SDF & SNELL'S LAW BEZEL OPTICS (lens.ts / refraction.ts)
    // ------------------------------------------------------------------------
    let svgDefs = null;
    function svgEl(name, attrs) {
        const el = document.createElementNS(SVG_NS, name);
        for (const [k, v] of Object.entries(attrs)) {
            el.setAttribute(k, String(v));
        }
        return el;
    }

    function getSvgContainer() {
        if (svgDefs && svgDefs.isConnected) return svgDefs;
        const root = svgEl("svg", { width: 0, height: 0, "aria-hidden": "true" });
        root.id = "glisse-svg-defs";
        root.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
        svgDefs = svgEl("defs", {});
        root.appendChild(svgDefs);
        (document.body || document.documentElement).appendChild(root);
        return svgDefs;
    }

    function ensureMorphFilter() {
        const defs = getSvgContainer();
        const existing = document.getElementById("glisse-morph-glass");
        if (existing) return "glisse-morph-glass";
        const filter = svgEl("filter", {
            id: "glisse-morph-glass",
            x: "0%",
            y: "0%",
            width: "100%",
            height: "100%",
            filterUnits: "objectBoundingBox",
            "color-interpolation-filters": "sRGB",
        });
        filter.append(
            svgEl("feTurbulence", { type: "fractalNoise", baseFrequency: "0.012 0.012", numOctaves: 1, seed: 42, result: "noise" }),
            svgEl("feDisplacementMap", { in: "SourceGraphic", in2: "noise", scale: 28, xChannelSelector: "R", yChannelSelector: "G", result: "disp" }),
            svgEl("feColorMatrix", { in: "disp", type: "matrix", values: "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0", result: "r" }),
            svgEl("feColorMatrix", { in: "disp", type: "matrix", values: "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0", result: "g" }),
            svgEl("feColorMatrix", { in: "disp", type: "matrix", values: "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0", result: "b" }),
            svgEl("feOffset", { in: "r", dx: -1.5, dy: 0, result: "rShift" }),
            svgEl("feOffset", { in: "b", dx: 1.5, dy: 0, result: "bShift" }),
            svgEl("feComposite", { in: "rShift", in2: "g", operator: "arithmetic", k2: 1, k3: 1, result: "rg" }),
            svgEl("feComposite", { in: "rg", in2: "bShift", operator: "arithmetic", k2: 1, k3: 1, result: "rgb" }),
            svgEl("feComposite", { in: "rgb", in2: "disp", operator: "arithmetic", k2: 0.72, k3: 0.28 }),
        );
        defs.appendChild(filter);
        return "glisse-morph-glass";
    }

    // Glisse Dynamic Color & Luminance Adaptation for crisp readability over vivid/mixed wallpapers
    let dynLastKey = "";
    function applyDynamicThemeVars(r, g, b, isDark) {
        const root = document.documentElement;
        if (isDark) {
            const tintR = Math.round(14 + r * 0.14);
            const tintG = Math.round(14 + g * 0.14);
            const tintB = Math.round(18 + b * 0.16);
            root.style.setProperty("--lg-dyn-overlay", `rgba(${tintR}, ${tintG}, ${tintB}, 0.62)`);
            root.style.setProperty("--lg-dyn-pill", `rgba(${tintR}, ${tintG}, ${tintB}, 0.34)`);
            root.style.setProperty("--lg-dyn-fg", "#ffffff");
            root.style.setProperty("--lg-dyn-muted", "rgba(245, 245, 250, 0.80)");
            root.style.setProperty("--lg-dyn-danger", "#ff6961");
            root.style.setProperty("--lg-dyn-blue", "#5ac8fa");
            root.style.setProperty("--lg-dyn-text-shadow", "0 1px 2px rgba(0, 0, 0, 0.68)");
        } else {
            const tintR = Math.round(244 + (r - 244) * 0.08);
            const tintG = Math.round(245 + (g - 245) * 0.08);
            const tintB = Math.round(250 + (b - 250) * 0.08);
            root.style.setProperty("--lg-dyn-overlay", `rgba(${tintR}, ${tintG}, ${tintB}, 0.66)`);
            root.style.setProperty("--lg-dyn-pill", `rgba(${tintR}, ${tintG}, ${tintB}, 0.40)`);
            root.style.setProperty("--lg-dyn-fg", "#0d0d12");
            root.style.setProperty("--lg-dyn-muted", "rgba(28, 28, 34, 0.78)");
            root.style.setProperty("--lg-dyn-danger", "#c91d14");
            root.style.setProperty("--lg-dyn-blue", "#0051d5");
            root.style.setProperty("--lg-dyn-text-shadow", "0 1px 1px rgba(255, 255, 255, 0.55)");
        }
    }

    function clearDynamicThemeVars() {
        dynLastKey = "";
        const rootStyle = document.documentElement.style;
        [
            "--lg-dyn-overlay",
            "--lg-dyn-pill",
            "--lg-dyn-fg",
            "--lg-dyn-muted",
            "--lg-dyn-danger",
            "--lg-dyn-blue",
            "--lg-dyn-text-shadow",
        ].forEach((p) => rootStyle.removeProperty(p));
    }

    function updateDynamicColors() {
        const root = document.documentElement;
        if (!isGlisseActive() || root.getAttribute("data-ios-glisse-readable") !== "true") {
            clearDynamicThemeVars();
            return;
        }
        const theme = root.getAttribute("data-theme") || "dark";
        const isDark = theme !== "light";
        const cs = getComputedStyle(root);
        const wpVal = (cs.getPropertyValue("--wallpaper-image") || "").trim();
        const wpActive = cs.getPropertyValue("--wallpaper-active").trim() === "1";
        const key = `${theme}|${wpActive ? wpVal : "none"}`;
        if (key === dynLastKey) return;
        dynLastKey = key;

        // Baseline immediate theme adaptation
        applyDynamicThemeVars(isDark ? 18 : 244, isDark ? 18 : 245, isDark ? 24 : 250, isDark);

        if (wpActive && wpVal && wpVal !== "none") {
            const match = /url\(['"]?([^'")]+)['"]?\)/.exec(wpVal);
            if (match?.[1]) {
                const img = new Image();
                img.crossOrigin = "anonymous";
                img.onload = () => {
                    try {
                        const c = document.createElement("canvas");
                        c.width = 16;
                        c.height = 16;
                        const ctx = c.getContext("2d", { willReadFrequently: true });
                        if (!ctx) return;
                        ctx.drawImage(img, 0, 0, 16, 16);
                        const px = ctx.getImageData(0, 0, 16, 16).data;
                        let sr = 0, sg = 0, sb = 0;
                        const n = px.length / 4;
                        for (let i = 0; i < px.length; i += 4) {
                            sr += px[i];
                            sg += px[i + 1];
                            sb += px[i + 2];
                        }
                        if (n > 0 && isGlisseActive()) {
                            applyDynamicThemeVars(sr / n, sg / n, sb / n, isDark);
                        }
                    } catch {
                        // Cross-origin wallpaper fallback keeps baseline dynamic tint
                    }
                };
                img.src = match[1];
            }
        }
    }

    // Per-Element Backdrop-Aware Dynamic Contrast Engine (works across all themes & wallpapers)
    const imgSamplerCache = new Map();
    let contrastSweepRaf = 0;
    const EL_CONTRAST_PROPS = [
        "--lg-el-fg",
        "--lg-el-muted",
        "--lg-el-accent",
        "--lg-el-danger",
        "--lg-el-shadow",
        "--lg-el-tint",
        "--lg-el-hover",
    ];

    function clamp01(v) {
        return v < 0 ? 0 : v > 1 ? 1 : v;
    }

    function parseCssColor(str) {
        if (!str || str === "transparent" || str === "none") return null;
        const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i.exec(str);
        if (m) {
            const a = m[4] === undefined ? 1 : parseFloat(m[4]);
            if (a <= 0.01) return null;
            return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), clamp01(a)];
        }
        const hex = /^#([0-9a-f]{3,8})$/i.exec(str.trim());
        if (hex) {
            const h = hex[1];
            if (h.length === 3 || h.length === 4) {
                const a = h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1;
                if (a <= 0.01) return null;
                return [
                    parseInt(h[0] + h[0], 16),
                    parseInt(h[1] + h[1], 16),
                    parseInt(h[2] + h[2], 16),
                    a,
                ];
            }
            if (h.length === 6 || h.length === 8) {
                const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
                if (a <= 0.01) return null;
                return [
                    parseInt(h.slice(0, 2), 16),
                    parseInt(h.slice(2, 4), 16),
                    parseInt(h.slice(4, 6), 16),
                    a,
                ];
            }
        }
        return null;
    }

    function sampleGradientAvg(bgImg) {
        if (!bgImg || bgImg === "none" || !bgImg.includes("gradient")) return null;
        const matches = bgImg.match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}/gi);
        if (!matches || !matches.length) return null;
        let sr = 0, sg = 0, sb = 0, sa = 0, n = 0;
        for (const tok of matches) {
            const c = parseCssColor(tok);
            if (!c) continue;
            sr += c[0] * c[3];
            sg += c[1] * c[3];
            sb += c[2] * c[3];
            sa += c[3];
            n++;
        }
        if (!n || sa <= 0.01) return null;
        return [sr / sa, sg / sa, sb / sa, clamp01(sa / n)];
    }

    function populateImgSampler(entry, imgEl) {
        try {
            const s = entry.size;
            const c = document.createElement("canvas");
            c.width = s;
            c.height = s;
            const ctx = c.getContext("2d", { willReadFrequently: true });
            if (!ctx) return;
            ctx.drawImage(imgEl, 0, 0, s, s);
            entry.data = ctx.getImageData(0, 0, s, s).data;
            entry.w = imgEl.naturalWidth || s;
            entry.h = imgEl.naturalHeight || s;
            entry.ready = true;
        } catch {
            entry.ready = false;
        }
    }

    function getImgSampler(src, existingImgEl) {
        if (!src) return null;
        const cached = imgSamplerCache.get(src);
        if (cached) {
            if (!cached.ready && existingImgEl?.complete && existingImgEl.naturalWidth > 0) {
                populateImgSampler(cached, existingImgEl);
            }
            return cached;
        }
        const entry = { ready: false, data: null, size: 24, w: 0, h: 0 };
        imgSamplerCache.set(src, entry);
        if (existingImgEl?.complete && existingImgEl.naturalWidth > 0) {
            populateImgSampler(entry, existingImgEl);
            return entry;
        }
        const loader = existingImgEl && existingImgEl.tagName === "IMG" ? null : new Image();
        const targetImg = loader || existingImgEl;
        if (loader) {
            loader.crossOrigin = "anonymous";
        }
        targetImg.addEventListener(
            "load",
            () => {
                populateImgSampler(entry, targetImg);
                if (isGlisseActive()) scheduleContrastSweep();
            },
            { once: true },
        );
        if (loader) loader.src = src;
        return entry;
    }

    function sampleImgPixelAt(entry, box, x, y, fit = "cover") {
        if (!entry?.ready || !entry.data) return null;
        let u = 0.5;
        let v = 0.5;
        if (box && box.width > 0 && box.height > 0) {
            const nw = entry.w || box.width;
            const nh = entry.h || box.height;
            if (fit === "cover" && nw > 0 && nh > 0) {
                const sc = Math.max(box.width / nw, box.height / nh);
                const dw = nw * sc;
                const dh = nh * sc;
                const ox = (box.width - dw) * 0.5;
                const oy = (box.height - dh) * 0.5;
                u = clamp01((x - box.left - ox) / dw);
                v = clamp01((y - box.top - oy) / dh);
            } else {
                u = clamp01((x - box.left) / box.width);
                v = clamp01((y - box.top) / box.height);
            }
        }
        const s = entry.size;
        const px = Math.min(s - 1, Math.max(0, Math.floor(u * s)));
        const py = Math.min(s - 1, Math.max(0, Math.floor(v * s)));
        const idx = (py * s + px) * 4;
        return [entry.data[idx], entry.data[idx + 1], entry.data[idx + 2], entry.data[idx + 3] / 255];
    }

    function extractBgUrl(bgImage) {
        if (!bgImage || bgImage === "none") return null;
        const m = /url\(['"]?([^'")]+)['"]?\)/.exec(bgImage);
        return m?.[1] || null;
    }

    function compositeLayer(layers, rootThemeIsDark) {
        let r = rootThemeIsDark ? 24 : 244;
        let g = rootThemeIsDark ? 24 : 245;
        let b = rootThemeIsDark ? 28 : 250;
        for (let i = layers.length - 1; i >= 0; i--) {
            const [lr, lg, lb, la] = layers[i];
            const inv = 1 - la;
            r = lr * la + r * inv;
            g = lg * la + g * inv;
            b = lb * la + b * inv;
        }
        return [r, g, b];
    }

    function samplePointBackdrop(x, y, skipEl) {
        const root = document.documentElement;
        const rootDark = root.getAttribute("data-theme") !== "light";
        const skipMenu = skipEl.closest?.(".ui-picker-menu, .dropdown-menu, .context-menu, #imageContextMenu, #accountDropdown");
        const stack = document.elementsFromPoint(x, y);
        const layers = [];
        let cov = 0;

        for (let i = 0; i < stack.length && cov < 0.96; i++) {
            const node = stack[i];
            if (!node || node === skipEl || skipEl.contains(node)) continue;
            if (skipMenu && (node === skipMenu || (skipMenu !== skipEl && skipMenu.contains(node)))) continue;
            if (node.id === "glisse-svg-defs" || node.closest?.("#glisse-svg-defs")) continue;
            if (node.classList?.contains("lg-menu-plate")) continue;

            if (node.tagName === "IMG") {
                const opacity = parseFloat(getComputedStyle(node).opacity || "1");
                if (opacity > 0.05) {
                    const entry = getImgSampler(node.currentSrc || node.src, node);
                    const fit = getComputedStyle(node).objectFit || "cover";
                    const px = sampleImgPixelAt(entry, node.getBoundingClientRect(), x, y, fit);
                    if (px && px[3] > 0.05) {
                        const a = clamp01(px[3] * opacity);
                        layers.push([px[0], px[1], px[2], a]);
                        cov += (1 - cov) * a;
                    }
                }
                continue;
            }

            const cs = getComputedStyle(node);
            if (cs.visibility === "hidden" || parseFloat(cs.opacity || "1") <= 0.04) continue;
            const nodeOpacity = clamp01(parseFloat(cs.opacity || "1"));

            const bgUrl = extractBgUrl(cs.backgroundImage);
            if (bgUrl) {
                const entry = getImgSampler(bgUrl, null);
                const box = node === root || node === document.body
                    ? { left: 0, top: 0, width: global.innerWidth, height: global.innerHeight }
                    : node.getBoundingClientRect();
                const px = sampleImgPixelAt(entry, box, x, y, "cover");
                if (px && px[3] > 0.05) {
                    const a = clamp01(px[3] * nodeOpacity);
                    layers.push([px[0], px[1], px[2], a]);
                    cov += (1 - cov) * a;
                }
            } else if (cs.backgroundImage && cs.backgroundImage.includes("gradient")) {
                const grad = sampleGradientAvg(cs.backgroundImage);
                if (grad) {
                    const a = clamp01(grad[3] * nodeOpacity);
                    layers.push([grad[0], grad[1], grad[2], a]);
                    cov += (1 - cov) * a;
                }
            }

            const bgCol = parseCssColor(cs.backgroundColor);
            if (bgCol) {
                const a = clamp01(bgCol[3] * nodeOpacity);
                layers.push([bgCol[0], bgCol[1], bgCol[2], a]);
                cov += (1 - cov) * a;
            }
        }

        if (cov < 0.94) {
            const rootCs = getComputedStyle(root);
            const wpActive = rootCs.getPropertyValue("--wallpaper-active").trim() === "1";
            const wpUrl = wpActive ? extractBgUrl(rootCs.getPropertyValue("--wallpaper-image")) : null;
            if (wpUrl) {
                const entry = getImgSampler(wpUrl, null);
                const px = sampleImgPixelAt(entry, { left: 0, top: 0, width: global.innerWidth, height: global.innerHeight }, x, y, "cover");
                if (px) layers.push([px[0], px[1], px[2], px[3]]);
            }
        }

        return compositeLayer(layers, rootDark);
    }

    function applyDynamicContrast(el) {
        if (!el || !el.isConnected || !isGlisseActive()) return;
        const rect = el.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) return;
        if (rect.bottom < 0 || rect.top > global.innerHeight || rect.right < 0 || rect.left > global.innerWidth) {
            return;
        }

        const cx = Math.min(global.innerWidth - 2, Math.max(2, rect.left + rect.width * 0.5));
        const ySamples =
            rect.height > 72
                ? [rect.top + rect.height * 0.25, rect.top + rect.height * 0.5, rect.top + rect.height * 0.75]
                : [rect.top + rect.height * 0.5];

        let sr = 0, sg = 0, sb = 0, count = 0;
        for (const sy of ySamples) {
            const cy = Math.min(global.innerHeight - 2, Math.max(2, sy));
            const [r, g, b] = samplePointBackdrop(cx, cy, el);
            sr += r;
            sg += g;
            sb += b;
            count++;
        }
        const r = sr / count;
        const g = sg / count;
        const b = sb / count;
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        const isDarkBg = lum < 0.48;
        const nextTone = isDarkBg ? "dark" : "light";

        const blurOff = prefersReducedTransparency();
        const blurFlag = blurOff ? "1" : "0";
        if (el.getAttribute("data-lg-tone") === nextTone && el.dataset.lgBlurOff === blurFlag) return;
        el.setAttribute("data-lg-tone", nextTone);
        el.dataset.lgBlurOff = blurFlag;
        if (isDarkBg) {
            el.style.setProperty("--lg-el-fg", "#ffffff");
            el.style.setProperty("--lg-el-muted", "rgba(245, 245, 250, 0.80)");
            el.style.setProperty("--lg-el-accent", "#5ac8fa");
            el.style.setProperty("--lg-el-danger", "#ff6961");
            el.style.setProperty("--lg-el-shadow", "0 1px 2px rgba(0, 0, 0, 0.56)");
            el.style.setProperty("--lg-el-tint", blurOff ? "rgba(30, 30, 34, 0.88)" : "rgba(26, 26, 32, 0.36)");
            el.style.setProperty("--lg-el-hover", "rgba(255, 255, 255, 0.14)");
        } else {
            el.style.setProperty("--lg-el-fg", "#0b0b0f");
            el.style.setProperty("--lg-el-muted", "rgba(28, 28, 34, 0.74)");
            el.style.setProperty("--lg-el-accent", "#0066eb");
            el.style.setProperty("--lg-el-danger", "#c91d14");
            el.style.setProperty("--lg-el-shadow", "0 1px 1px rgba(255, 255, 255, 0.45)");
            el.style.setProperty("--lg-el-tint", blurOff ? "rgba(252, 252, 255, 0.88)" : "rgba(255, 255, 255, 0.24)");
            el.style.setProperty("--lg-el-hover", "rgba(0, 0, 0, 0.08)");
        }
    }

    function clearElementContrast(el) {
        if (!el) return;
        el.removeAttribute("data-lg-tone");
        EL_CONTRAST_PROPS.forEach((p) => el.style.removeProperty(p));
    }

    function sweepVisibleContrast() {
        contrastSweepRaf = 0;
        if (!isGlisseActive()) return;
        for (const el of trackedGlass.keys()) {
            applyDynamicContrast(el);
        }
        document
            .querySelectorAll(
                ".ui-picker-menu.open .ui-picker-option, .dropdown-menu.open .btn, .dropdown-menu.show .btn, #imageContextMenu.open [role='menuitem'], .context-menu.open [role='menuitem'], #accountDropdown.account-expanded .account-dropdown-item, .lf-ui-overlay .lf-ui-key, .lf-ui-overlay .lf-ui-action, .lf-ui-overlay .lf-ui-length-choice, .lf-ui-overlay .lf-ui-card, .emoji-btn, .gradient-btn",
            )
            .forEach((item) => applyDynamicContrast(item));
    }

    function scheduleContrastSweep() {
        if (contrastSweepRaf || !isGlisseActive()) return;
        contrastSweepRaf = requestAnimationFrame(sweepVisibleContrast);
    }

    function squarer(x, y, radius, exponent, edge) {
        const most = Math.max(x, y);
        const across = x / most;
        const down = y / most;
        const level = most * (across ** exponent + down ** exponent) ** (1 / exponent);
        const nx = across ** (exponent - 1);
        const ny = down ** (exponent - 1);
        const length = Math.hypot(nx, ny);
        const slope = length / (level / most) ** (exponent - 1);
        const depth = radius - level;
        const eased = depth > 0 ? slope + ((1 - slope) * depth) / radius : slope;
        edge.distance = -Math.min(radius, depth / eased);
        edge.x = nx / length;
        edge.y = ny / length;
    }

    function edgeOf(x, y, halfWidth, halfHeight, radius, exponent, edge) {
        const qx = Math.abs(x) - halfWidth + radius;
        const qy = Math.abs(y) - halfHeight + radius;
        if (qx > 0 && qy > 0) {
            if (exponent === 2 || radius <= 0) {
                const length = Math.hypot(qx, qy);
                edge.distance = length - radius;
                edge.x = qx / length;
                edge.y = qy / length;
            } else {
                squarer(qx, qy, radius, exponent, edge);
            }
        } else if (qx > qy) {
            edge.distance = qx - radius;
            edge.x = 1;
            edge.y = 0;
        } else {
            edge.distance = qy - radius;
            edge.x = 0;
            edge.y = 1;
        }
    }

    const measuredEdge = { distance: 0, x: 0, y: 0 };
    function sdfDistance(x, y, halfWidth, halfHeight, radius, exponent = 2) {
        if (exponent !== 2) {
            edgeOf(x, y, halfWidth, halfHeight, radius, exponent, measuredEdge);
            return measuredEdge.distance;
        }
        const qx = Math.abs(x) - halfWidth + radius;
        const qy = Math.abs(y) - halfHeight + radius;
        return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
    }

    const SHAPES_MAP = new Map([
        ["round", 1],
        ["squircle", 2],
        ["square", Infinity],
        ["bevel", 0],
        ["scoop", -1],
        ["notch", -Infinity],
    ]);

    function squareness(style) {
        const shape = (style.getPropertyValue("corner-top-left-shape") || "").trim();
        const named = SHAPES_MAP.get(shape);
        if (named !== undefined) return named;
        const k = /^superellipse\(\s*(.+?)\s*\)$/.exec(shape)?.[1];
        if (!k) return 1;
        if (k.endsWith("infinity")) return k.startsWith("-") ? -Infinity : Infinity;
        const value = parseFloat(k);
        return Number.isFinite(value) ? value : 1;
    }

    function shapeOf(glass, style = getComputedStyle(glass)) {
        const width = glass.offsetWidth;
        const height = glass.offsetHeight;
        if (!width || !height) return null;
        const corner = style.borderTopLeftRadius || "0px";
        const k = squareness(style);
        const radius =
            k >= 10
                ? 0
                : Math.min(
                      width / 2,
                      height / 2,
                      corner.endsWith("%")
                          ? (Math.min(width, height) * parseFloat(corner)) / 100
                          : parseFloat(corner) || 0,
                  );
        return k > 1 && radius > 0 ? { width, height, radius, exponent: 2 ** k } : { width, height, radius };
    }

    // Snell's law bezel refraction profile (n = 1.5)
    const BEZEL_LUT = (() => {
        const samples = new Float32Array(256);
        let most = 0;
        for (let i = 0; i < samples.length; i++) {
            const t = Math.max(0.004, i / (samples.length - 1));
            const surface = (1 - (1 - t) ** 4) ** 0.25;
            const incident = Math.atan((1 - t) ** 3 / surface ** 3);
            const refracted = Math.asin(Math.sin(incident) / 1.5);
            samples[i] = Math.tan(incident - refracted) * (0.6 + surface);
            most = Math.max(most, samples[i]);
        }
        return samples.map((sample) => sample / most);
    })();

    function bezelSample(t) {
        const at = unit(t) * (BEZEL_LUT.length - 1);
        const lower = Math.floor(at);
        const a = BEZEL_LUT[lower];
        return a + (BEZEL_LUT[Math.min(lower + 1, BEZEL_LUT.length - 1)] - a) * (at - lower);
    }

    // ------------------------------------------------------------------------
    // 3. PROCEDURAL RIM LIGHT MAPS (from glisse/src/internal/refraction.ts)
    // ------------------------------------------------------------------------
    let paletteCtx = null;
    function parseColour(colour) {
        if (!paletteCtx) {
            const c = document.createElement("canvas");
            c.width = c.height = 1;
            paletteCtx = c.getContext("2d", { willReadFrequently: true });
        }
        if (!paletteCtx) return [0, 0, 0, 0];
        paletteCtx.fillStyle = "#0000";
        paletteCtx.fillStyle = colour || "transparent";
        const value = String(paletteCtx.fillStyle);
        if (value.startsWith("#")) {
            const r = parseInt(value.slice(1, 3), 16);
            const g = parseInt(value.slice(3, 5), 16);
            const b = parseInt(value.slice(5, 7), 16);
            return [r, g, b, 1];
        }
        const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/g) || []).map(Number);
        return [r, g, b, a];
    }

    function rimMap({ width, height, radius, exponent = 2 }, shine, density, edge) {
        const columns = Math.max(1, Math.round(width * density));
        const rows = Math.max(1, Math.round(height * density));
        const data = new Uint8ClampedArray(columns * rows * 4);
        const halfWidth = width / 2;
        const halfHeight = height / 2;
        const corner = clamp(radius, 0, Math.min(halfWidth, halfHeight));
        const half = 0.5 / density;
        const at = { distance: 0, x: 0, y: 0 };
        const band = 2 * RIM_WIDTH + 2 / density;

        for (let row = 0; row < rows; row++) {
            const y = ((row + 0.5) / rows) * height - halfHeight;
            const down = halfHeight - Math.abs(y);
            const inner = down > band ? halfWidth - Math.max(band, down < corner ? corner : 0) : 0;
            const from = inner > 0 ? Math.ceil(((halfWidth - inner) / width) * columns) : columns;
            const to = columns - from;
            for (let column = 0; column < columns; column++) {
                if (column === from && to > from) column = to;
                const x = ((column + 0.5) / columns) * width - halfWidth;
                edgeOf(x, y, halfWidth, halfHeight, corner, exponent, at);
                const depth = -at.distance;
                if (depth < -half || depth > 2 * RIM_WIDTH) continue;
                const nx = Math.sign(x) * at.x;
                const ny = Math.sign(y) * at.y;
                const facing = Math.abs(nx + ny);
                const along = Math.max(0, depth) / (RIM_WIDTH * Math.sqrt(Math.max(1, facing)));
                const cover = clamp((depth + half) * density, 0, 1);
                const lined = clamp((Math.min(EDGE_WIDTH, depth + half) - Math.max(0, depth - half)) * density, 0, 1);
                const light = along < 1 ? shine * Math.min(1, facing) ** 1.5 * (1 - along ** 1.5) * cover : 0;
                const line = edge[3] * lined * (1 - light);
                const alpha = light + line;
                if (alpha <= 0) continue;
                const i = (row * columns + column) * 4;
                for (let ch = 0; ch < 3; ch++) {
                    data[i + ch] = Math.round((255 * light + edge[ch] * line) / alpha);
                }
                data[i + 3] = Math.round(255 * alpha);
            }
        }
        return { columns, rows, data };
    }

    function alongRimMap({ width, height, radius, exponent = 2 }, shine, density) {
        const columns = Math.max(1, Math.round(width * density));
        const rows = Math.max(1, Math.round(height * density));
        const data = new Uint8ClampedArray(columns * rows * 4);
        const halfWidth = width / 2;
        const halfHeight = height / 2;
        const corner = clamp(radius, 0, Math.min(halfWidth, halfHeight));
        const half = 0.5 / density;
        const at = { distance: 0, x: 0, y: 0 };
        const band = GLOW_REACH + 2 / density;

        for (let row = 0; row < rows; row++) {
            const y = ((row + 0.5) / rows) * height - halfHeight;
            if (halfHeight - Math.abs(y) > band) continue;
            for (let column = 0; column < columns; column++) {
                const x = ((column + 0.5) / columns) * width - halfWidth;
                edgeOf(x, y, halfWidth, halfHeight, corner, exponent, at);
                const depth = -at.distance;
                if (depth < -half || depth > GLOW_REACH) continue;
                const facing = at.y;
                if (facing <= 0) continue;
                const inside = Math.max(0, depth);
                const along = inside / RIM_WIDTH;
                const line = along < 1 ? 1 - along ** 1.5 : 0;
                const glow = GLOW * Math.exp(-inside / GLOW_FALL) * (1 - inside / GLOW_REACH);
                const alpha = shine * facing ** 3 * Math.max(line, glow) * clamp((depth + half) * density, 0, 1);
                if (alpha <= 0) continue;
                const i = (row * columns + column) * 4;
                data[i] = data[i + 1] = data[i + 2] = 255;
                data[i + 3] = Math.round(255 * alpha);
            }
        }
        return { columns, rows, data };
    }

    const rimCache = new Map();
    function rimPicture(shape, shine, edge, density) {
        const key = [
            Math.round(shape.width),
            Math.round(shape.height),
            Math.round(shape.radius * 10) / 10,
            shape.exponent ?? 2,
            shine.toFixed(2),
            edge ? edge.join(",") : "along",
            density,
        ].join("|");
        let url = rimCache.get(key);
        if (url) return url;

        const { columns, rows, data } = edge
            ? rimMap(shape, shine, density, edge)
            : alongRimMap(shape, shine, density);
        const canvas = document.createElement("canvas");
        canvas.width = columns;
        canvas.height = rows;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return undefined;
        const image = ctx.createImageData(columns, rows);
        image.data.set(data);
        ctx.putImageData(image, 0, 0);
        url = canvas.toDataURL();
        if (rimCache.size > 160) rimCache.clear();
        rimCache.set(key, url);
        return url;
    }

    function slicedRim(shape, shine, edge, density) {
        const corner = clamp(shape.radius, 0, Math.min(shape.width, shape.height) / 2);
        const past = edge ? PAST : GLOW_REACH;
        const most = 2 * (corner + past) + BETWEEN;
        const wide = shape.width > most;
        const tall = shape.height > most;
        if (!wide && !tall) return rimPicture(shape, shine, edge, density);

        const tile = {
            ...shape,
            width: wide ? Math.ceil(most) : shape.width,
            height: tall ? Math.ceil(most) : shape.height,
            radius: corner,
        };
        const picture = rimPicture(tile, shine, edge, density);
        if (!picture) return undefined;

        const along = (size, tiled, stretched) => {
            const end = stretched ? (tiled - BETWEEN) / 2 : size / 2;
            const pieces = [
                [0, end, 0, end],
                [size - end, end, tiled - end, end],
            ];
            if (stretched) pieces.push([end, size - 2 * end, end, BETWEEN]);
            return pieces;
        };
        let pieces = "";
        for (const [x, width, fromX, ofX] of along(shape.width, tile.width, wide)) {
            for (const [y, height, fromY, ofY] of along(shape.height, tile.height, tall)) {
                pieces += `<svg x='${x}' y='${y}' width='${width}' height='${height}' viewBox='${fromX} ${fromY} ${ofX} ${ofY}' preserveAspectRatio='none'><use href='#tile'/></svg>`;
            }
        }
        return (
            "data:image/svg+xml," +
            encodeURIComponent(
                `<svg xmlns='http://www.w3.org/2000/svg' width='${shape.width}' height='${shape.height}'>` +
                    `<defs><image id='tile' width='${tile.width}' height='${tile.height}' preserveAspectRatio='none' href='${picture}'/></defs>${pieces}</svg>`,
            )
        );
    }

    function paintRim(element, moving = false) {
        if (!element || !element.isConnected) return;
        if (element.classList?.contains("account-measuring") || element.hasAttribute("data-glisse-morphing")) return;
        const style = getComputedStyle(element);
        const shape = shapeOf(element, style);
        if (!shape) return;
        const tuned = parseFloat(style.getPropertyValue("--lg-rim-shine"));
        const shine = Number.isFinite(tuned) ? clamp(tuned, 0, 1) : 0.13;
        const isAlong = style.getPropertyValue("--lg-rim-lit").trim() === "along";
        const edge = isAlong
            ? null
            : parseColour(style.getPropertyValue("--lg-edge").trim() || "transparent");
        const density = shape.width * shape.height > 80000 ? 1 : Math.min(global.devicePixelRatio || 1, 2);
        // Always emit direct PNG data URI (SVG-wrapped PNG data URIs fail in Android WebView CSS)
        const url = rimPicture(shape, shine, edge, density);
        if (!url) return;
        element.style.setProperty("--lg-rim", `url("${url}")`);
        element.setAttribute("data-rim", "");
    }

    // ------------------------------------------------------------------------
    // 4. BACKDROP BEZEL REFRACTION FILTER (Chromium SVG feDisplacementMap)
    // ------------------------------------------------------------------------
    // Supports Chromium / Edge desktop, Android WebView, and DevTools iOS/mobile emulation while skipping real WebKit/Safari
    const refractsBackdrop = () =>
        /Chrom(?:e|ium)|Edg\//.test(navigator.userAgent) ||
        !!global.chrome ||
        /Google Inc\./i.test(navigator.vendor || "");
    const isFlat = (el) => el.closest('[data-glisse-refraction]')?.getAttribute("data-glisse-refraction") === "off";

    const GLASS_OPTS = {
        strength: 2.5,
        dispersion: 0.8,
        depth: 0.34,
        maxDepth: 38,
    };
    const MAX_REFRACT_AREA = 240000;

    const MAX_GLISSE_CACHE = 32;
    const backdropFilterCache = new Map();
    const mapEncodeCache = new Map();

    function setBoundedCache(map, key, val, onEvict) {
        if (map.has(key)) map.delete(key);
        map.set(key, val);
        while (map.size > MAX_GLISSE_CACHE) {
            const oldestKey = map.keys().next().value;
            const oldestVal = map.get(oldestKey);
            map.delete(oldestKey);
            if (onEvict) onEvict(oldestVal, oldestKey);
        }
    }

    function buildBezelMaps(shape, density) {
        const { width, height } = shape;
        const key = `${Math.round(width)}|${Math.round(height)}|${Math.round(shape.radius * 10)}|${shape.exponent ?? 2}|${density}`;
        const cached = mapEncodeCache.get(key);
        if (cached) return cached;

        const halfWidth = width / 2;
        const halfHeight = height / 2;
        const radius = clamp(shape.radius, 0, Math.min(halfWidth, halfHeight));
        const exponent = shape.exponent ?? 2;
        const depth = Math.min(GLASS_OPTS.depth * Math.min(width, height), GLASS_OPTS.maxDepth);
        const round = clamp(Math.max(radius, depth), 0, Math.min(halfWidth, halfHeight));

        const columns = Math.max(1, Math.round(width * density));
        const rows = Math.max(1, Math.round(height * density));
        const pullAcross = new Uint8ClampedArray(columns * rows * 4);
        const pullDown = new Uint8ClampedArray(columns * rows * 4);
        const alphaMask = new Uint8ClampedArray(columns * rows * 4);

        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                const i = (row * columns + column) * 4;
                const x = ((column + 0.5) / columns) * width - halfWidth;
                const y = ((row + 0.5) / rows) * height - halfHeight;
                const edge = sdfDistance(x, y, halfWidth, halfHeight, radius, exponent);

                if (edge >= 0 || depth <= 0 || -edge >= depth) {
                    pullAcross[i] = pullAcross[i + 1] = pullAcross[i + 2] = 128;
                    pullAcross[i + 3] = 255;
                    pullDown[i] = pullDown[i + 1] = pullDown[i + 2] = 128;
                    pullDown[i + 3] = 255;
                    alphaMask[i] = alphaMask[i + 1] = alphaMask[i + 2] = 128;
                    alphaMask[i + 3] = 0;
                    continue;
                }

                const qx = Math.abs(x) - halfWidth + round;
                const qy = Math.abs(y) - halfHeight + round;
                let px = 0;
                let py = 0;
                if (qx > 0 && qy > 0) {
                    const most = Math.max(qx, qy);
                    const tx = exponent === 2 ? qx : (qx / most) ** (exponent - 1);
                    const ty = exponent === 2 ? qy : (qy / most) ** (exponent - 1);
                    const len = Math.hypot(tx, ty) || 1;
                    px = (Math.sign(x) * tx) / len;
                    py = (Math.sign(y) * ty) / len;
                } else if (qx > qy) {
                    px = Math.sign(x);
                } else {
                    py = Math.sign(y);
                }

                const falloff = bezelSample(-edge / depth);
                const gx = Math.round((0.5 - 0.5 * px * falloff) * 255);
                const gy = Math.round((0.5 - 0.5 * py * falloff) * 255);
                const bnd = Math.round(255 * Math.min(1, falloff * 20, -edge));

                pullAcross[i] = pullAcross[i + 1] = pullAcross[i + 2] = gx;
                pullAcross[i + 3] = 255;
                pullDown[i] = pullDown[i + 1] = pullDown[i + 2] = gy;
                pullDown[i + 3] = 255;
                alphaMask[i] = alphaMask[i + 1] = alphaMask[i + 2] = 128;
                alphaMask[i + 3] = bnd;
            }
        }

        const canvas = document.createElement("canvas");
        canvas.width = columns;
        canvas.height = rows;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return null;
        const img = ctx.createImageData(columns, rows);
        const toPng = (arr) => {
            img.data.set(arr);
            ctx.putImageData(img, 0, 0);
            return canvas.toDataURL();
        };
        const result = {
            across: toPng(pullAcross),
            down: toPng(pullDown),
            mask: toPng(alphaMask),
            depth,
        };
        setBoundedCache(mapEncodeCache, key, result);
        return result;
    }

    const CHANNELS = [
        "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0",
        "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0",
        "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0",
    ];

    function fitBackdropLens(element) {
        if (!refractsBackdrop() || isFlat(element) || prefersReducedTransparency() || element.classList?.contains("account-measuring")) {
            element.style.removeProperty("--lg-filter");
            return;
        }
        if (element.hasAttribute("data-glisse-morphing")) {
            element.style.setProperty("--lg-filter", `url("#${ensureMorphFilter()}") var(--lg-finish, saturate(1.9))`);
            return;
        }
        const style = getComputedStyle(element);
        const shape = shapeOf(element, style);
        if (!shape) return;
        if (shape.width * shape.height > MAX_REFRACT_AREA) {
            element.style.removeProperty("--lg-filter");
            return;
        }

        const customBend = parseFloat(style.getPropertyValue("--lg-glass-bend"));
        const strength = Number.isFinite(customBend) ? customBend : GLASS_OPTS.strength;
        const customDisp = parseFloat(style.getPropertyValue("--lg-glass-dispersion"));
        const dispersion = Number.isFinite(customDisp) ? Math.max(0, customDisp) : GLASS_OPTS.dispersion;

        const density = 1;
        const maps = buildBezelMaps(shape, density);
        if (!maps) return;
        const reach = strength * maps.depth;
        if (reach === 0) {
            element.style.removeProperty("--lg-filter");
            return;
        }

        const idKey = `${Math.round(shape.width)}|${Math.round(shape.height)}|${Math.round(shape.radius * 10)}|${shape.exponent ?? 2}|${reach.toFixed(1)}|${dispersion.toFixed(2)}`;
        let filterId = backdropFilterCache.get(idKey);
        if (!filterId) {
            filterId = `glisse-bd-${backdropFilterCache.size}`;
            const { width, height } = shape;
            const filter = svgEl("filter", {
                id: filterId,
                x: 0,
                y: 0,
                width,
                height,
                filterUnits: "userSpaceOnUse",
                primitiveUnits: "userSpaceOnUse",
                "color-interpolation-filters": "sRGB",
            });
            const rect = { x: 0, y: 0, width, height };
            filter.append(
                svgEl("feImage", { href: maps.across, ...rect, preserveAspectRatio: "none", result: "across" }),
                svgEl("feImage", { href: maps.down, ...rect, preserveAspectRatio: "none", result: "down" }),
                svgEl("feImage", { href: maps.mask, ...rect, preserveAspectRatio: "none", result: "raw" }),
                svgEl("feFlood", { "flood-color": "rgb(128,128,128)", result: "neutral" }),
            );
            for (const pull of ["across", "down"]) {
                const half = svgEl("feComponentTransfer", { in: `${pull}-grey`, result: `${pull}-pull` });
                half.append(svgEl("feFuncA", { type: "linear", slope: 0, intercept: 0.5 }));
                filter.append(
                    svgEl("feComposite", { in: pull, in2: "neutral", operator: "over", result: `${pull}-grey` }),
                    half,
                );
            }
            const spectrum = [1 + 0.2 * dispersion, 1 + 0.1 * dispersion, 1];
            CHANNELS.forEach((ch, idx) => {
                const scale = reach * spectrum[idx];
                filter.append(
                    svgEl("feDisplacementMap", {
                        in: "SourceGraphic",
                        in2: "across-pull",
                        scale,
                        xChannelSelector: "R",
                        yChannelSelector: "A",
                        result: `ax-${idx}`,
                    }),
                    svgEl("feDisplacementMap", {
                        in: `ax-${idx}`,
                        in2: "down-pull",
                        scale,
                        xChannelSelector: "A",
                        yChannelSelector: "R",
                        result: `ray-${idx}`,
                    }),
                    svgEl("feColorMatrix", {
                        in: `ray-${idx}`,
                        type: "matrix",
                        values: `${ch}  0 0 0 0.3333 0`,
                        result: `lit-${idx}`,
                    }),
                );
            });
            filter.append(
                svgEl("feComposite", { in: "lit-0", in2: "lit-1", operator: "arithmetic", k2: 1, k3: 1, result: "lit-01" }),
                svgEl("feComposite", { in: "lit-01", in2: "lit-2", operator: "arithmetic", k2: 1, k3: 1, result: "spread" }),
                svgEl("feColorMatrix", {
                    in: "spread",
                    type: "matrix",
                    values: "3 0 0 0 0  0 3 0 0 0  0 0 3 0 0  0 0 0 1 0",
                    result: "bent",
                }),
                svgEl("feComposite", { in: "bent", in2: "raw", operator: "in", result: "inside" }),
                svgEl("feComposite", { in: "SourceGraphic", in2: "raw", operator: "out", result: "outside" }),
                svgEl("feComposite", { in: "inside", in2: "outside", operator: "arithmetic", k2: 1, k3: 1 }),
            );
            getSvgContainer().appendChild(filter);
            setBoundedCache(backdropFilterCache, idKey, filterId, (evictedId) => {
                document.getElementById(evictedId)?.remove();
            });
        }
        element.style.setProperty("--lg-filter", `url("#${filterId}") var(--lg-finish, saturate(1.5))`);
    }

    // ------------------------------------------------------------------------
    // 5. GLASS OBSERVER & REFRACTION TRACKING
    // ------------------------------------------------------------------------
    const trackedGlass = new Map();

    function observeGlass(el, { refract = true } = {}) {
        if (!el || trackedGlass.has(el)) return;
        let idleId = 0;
        let settleTimer = 0;
        let roRaf = 0;
        let lastSize = "";
        const update = (moving = false) => {
            const isMorph = el.hasAttribute("data-glisse-morphing");
            const nowExpanded = el.classList.contains("account-expanded");
            if (refractsBackdrop() && isMorph) {
                el.style.setProperty("--lg-filter", `url("#${ensureMorphFilter()}") var(--lg-finish, saturate(1.9))`);
                return;
            }
            if (!isGlisseActive() || !el.isConnected) return;
            paintRim(el, moving);
            if (!moving) applyDynamicContrast(el);
            if (refract && !moving) fitBackdropLens(el);
        };
        const scheduleFull = () => {
            if (idleId) cancelTimeoutOrIdle(idleId);
            idleId = scheduleIdle(() => {
                idleId = 0;
                update(false);
            });
        };
        const ro = new ResizeObserver(() => {
            if (!isGlisseActive()) return;
            if (!el.offsetWidth || !el.offsetHeight) return;
            if (el.classList?.contains("account-measuring") || el.hasAttribute("data-glisse-morphing")) return;
            const sz = `${el.offsetWidth}x${el.offsetHeight}`;
            const firstPaint = !lastSize || !el.hasAttribute("data-rim");
            if (sz === lastSize && !firstPaint) return;
            lastSize = sz;
            if (firstPaint) {
                update(false);
                return;
            }
            if (roRaf) return;
            roRaf = requestAnimationFrame(() => {
                roRaf = 0;
                if (el.classList?.contains("account-measuring") || el.hasAttribute("data-glisse-morphing")) return;
                if (settleTimer) clearTimeout(settleTimer);
                settleTimer = setTimeout(() => {
                    settleTimer = 0;
                    if (!el.hasAttribute("data-glisse-morphing")) update(false);
                }, 120);
            });
        });
        ro.observe(el);

        // Wait cleanly for accountDropdown's WAAPI expand/collapse morph so sized SVG filters & rims never clip or stretch mid-flight
        let acctObs = null;
        let morphTimer = 0;
        let onShellTransStart = null;
        let onShellTransEnd = null;
        let transTarget = null;
        const finishMorph = () => {
            if (morphTimer) {
                clearTimeout(morphTimer);
                morphTimer = 0;
            }
            el.removeAttribute("data-glisse-morphing");
            lastSize = "";
            update(false);
        };
        if (el.id === "accountDropdown") {
            let wasExpanded = el.classList.contains("account-expanded");
            let wasClosing = el.classList.contains("account-closing");
            acctObs = new MutationObserver(() => {
                if (!isGlisseActive() || el.classList.contains("account-measuring")) return;
                const nowExpanded = el.classList.contains("account-expanded");
                const nowClosing = el.classList.contains("account-closing");
                if (nowExpanded === wasExpanded && nowClosing === wasClosing) return;
                wasExpanded = nowExpanded;
                wasClosing = nowClosing;

                el.setAttribute("data-glisse-morphing", "");
                if (refractsBackdrop()) {
                    el.style.setProperty("--lg-filter", `url("#${ensureMorphFilter()}") var(--lg-finish, saturate(1.9))`);
                } else {
                    el.style.removeProperty("--lg-filter");
                }
                if (morphTimer) clearTimeout(morphTimer);
                requestAnimationFrame(() => {
                    const anims = typeof el.getAnimations === "function" ? el.getAnimations() : [];
                    if (anims.length) {
                        Promise.allSettled(anims.map((a) => a.finished)).then(() => {
                            requestAnimationFrame(finishMorph);
                        });
                    }
                });
                morphTimer = setTimeout(finishMorph, 820);
            });
            acctObs.observe(el, { attributes: true, attributeFilter: ["class"] });
        } else if (
            el.classList.contains("mobile-search-shell") ||
            el.classList.contains("exp-uni-nav-bg") ||
            el.classList.contains("exp-uni-folder-new-note")
        ) {
            const isUniBg = el.classList.contains("exp-uni-nav-bg");
            transTarget = isUniBg ? el.parentElement : el;
            const watchProps = isUniBg || el.classList.contains("exp-uni-folder-new-note")
                ? ["width", "height"]
                : ["max-width"];
            if (transTarget) {
                onShellTransStart = (e) => {
                    if (e.target !== transTarget || !watchProps.includes(e.propertyName) || !isGlisseActive()) return;
                    el.setAttribute("data-glisse-morphing", "");
                    if (refractsBackdrop()) {
                        el.style.setProperty("--lg-filter", `url("#${ensureMorphFilter()}") var(--lg-finish, saturate(1.9))`);
                    } else {
                        el.style.removeProperty("--lg-filter");
                    }
                    if (morphTimer) clearTimeout(morphTimer);
                    morphTimer = setTimeout(finishMorph, 500);
                };
                onShellTransEnd = (e) => {
                    if (e.target !== transTarget || !watchProps.includes(e.propertyName)) return;
                    finishMorph();
                };
                transTarget.addEventListener("transitionstart", onShellTransStart);
                transTarget.addEventListener("transitionend", onShellTransEnd);
                transTarget.addEventListener("transitioncancel", onShellTransEnd);
            }
        }

        paintRim(el, false);
        applyDynamicContrast(el);
        if (refract) scheduleFull();

        trackedGlass.set(el, {
            update: () => update(false),
            destroy() {
                ro.disconnect();
                acctObs?.disconnect();
                if (onShellTransStart && transTarget) transTarget.removeEventListener("transitionstart", onShellTransStart);
                if (onShellTransEnd && transTarget) {
                    transTarget.removeEventListener("transitionend", onShellTransEnd);
                    transTarget.removeEventListener("transitioncancel", onShellTransEnd);
                }
                if (roRaf) cancelAnimationFrame(roRaf);
                if (settleTimer) clearTimeout(settleTimer);
                if (morphTimer) clearTimeout(morphTimer);
                if (idleId) cancelTimeoutOrIdle(idleId);
                el.removeAttribute("data-glisse-morphing");
                el.style.removeProperty("--lg-rim");
                el.style.removeProperty("--lg-filter");
                el.removeAttribute("data-rim");
                clearElementContrast(el);
            },
        });
    }

    function scheduleIdle(fn) {
        if (typeof global.requestIdleCallback === "function") {
            return { type: "idle", id: global.requestIdleCallback(fn, { timeout: 300 }) };
        }
        return { type: "timeout", id: setTimeout(fn, 16) };
    }

    function cancelTimeoutOrIdle(handle) {
        if (!handle) return;
        if (handle.type === "idle" && typeof global.cancelIdleCallback === "function") {
            global.cancelIdleCallback(handle.id);
        } else {
            clearTimeout(handle.id);
        }
    }

    // ------------------------------------------------------------------------
    // 6. POINTER PRESS SQUASH & STRETCH (from glisse/src/internal/press.ts)
    // ------------------------------------------------------------------------
    const POINTER_FEEL = { grow: 6, press: [417.6, 29.2], release: [230, 23.7] };
    const TOUCH_FEEL = { grow: 15, press: [515, 27.3], release: [250, 11.8] };
    const trackedPress = new Map();

    function stretches(el) {
        return getComputedStyle(el).getPropertyValue("--lg-press-stretch").trim() !== "none";
    }

    function attachPress(el) {
        if (!el || trackedPress.has(el)) return;
        const value = [1, 1, 0, 0];
        const paint = () => {
            el.style.scale = value[0] === 1 && value[1] === 1 ? "" : `${value[0]} ${value[1]}`;
            el.style.translate = value[2] === 0 && value[3] === 0 ? "" : `${value[2]}px ${value[3]}px`;
        };
        const springs = value.map((initial, i) =>
            createSpring(initial, ...POINTER_FEEL.release, (next) => {
                value[i] = next;
                paint();
            }),
        );
        let pointer = null;

        const target = (next, [stiffness, damping]) => {
            springs.forEach((sp, i) => {
                sp.tune(stiffness, damping);
                sp.set(next[i] ?? 0);
            });
        };

        const track = (event) => {
            if (!pointer) return;
            const { box, feel } = pointer;
            const width = Math.max(box.width, 1);
            const height = Math.max(box.height, 1);
            el.style.setProperty("--lg-x", `${((event.clientX - box.left) / width) * 100}%`);
            el.style.setProperty("--lg-y", `${((event.clientY - box.top) / height) * 100}%`);

            const base = 1 + feel.grow / Math.max(width, height);
            const aspect = width / height;
            const dx = (event.clientX - pointer.x) / aspect;
            const dy = event.clientY - pointer.y;
            const length = Math.hypot(dx, dy);
            if (!length || !pointer.stretches) return target([base, base, 0, 0], feel.press);

            const nx = dx / length;
            const ny = dy / length;
            const rubber = 1 - 1 / (1 + length / height / (5 * aspect));
            const stretch = 1 + (6 / height) * rubber * Math.abs(Math.abs(nx) - Math.abs(ny));
            const horizontal = Math.abs(nx) > Math.abs(ny);
            target(
                [
                    base * (horizontal ? stretch : 1 / stretch),
                    base * (horizontal ? 1 / stretch : stretch),
                    nx * 8 * rubber,
                    ny * 8 * rubber,
                ],
                feel.press,
            );
        };

        const move = (event) => {
            if (event.pointerId === pointer?.id) track(event);
        };

        const end = (event) => {
            if (event && event.pointerId !== pointer?.id) return;
            const feel = pointer?.feel ?? POINTER_FEEL;
            pointer = null;
            delete el.dataset.pressed;
            global.removeEventListener("pointermove", move);
            global.removeEventListener("pointerup", end);
            global.removeEventListener("pointercancel", end);
            target([1, 1, 0, 0], feel.release);
        };

        const down = (event) => {
            if (!isGlisseActive()) return;
            if (!event.isPrimary || event.button !== 0 || pointer || el.matches(":disabled, [aria-disabled='true']")) return;
            pointer = {
                id: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                box: el.getBoundingClientRect(),
                feel: event.pointerType === "mouse" ? POINTER_FEEL : TOUCH_FEEL,
                stretches: stretches(el),
            };
            el.dataset.pressed = "";
            global.addEventListener("pointermove", move);
            global.addEventListener("pointerup", end);
            global.addEventListener("pointercancel", end);
            track(event);
        };

        el.addEventListener("pointerdown", down);
        trackedPress.set(el, {
            destroy() {
                end();
                springs.forEach((s) => s.stop());
                el.removeEventListener("pointerdown", down);
                el.style.removeProperty("scale");
                el.style.removeProperty("translate");
                el.style.removeProperty("--lg-x");
                el.style.removeProperty("--lg-y");
                delete el.dataset.pressed;
            },
        });
    }

    // ------------------------------------------------------------------------
    // 7. SEARCH FIELD ENHANCEMENT (SearchField: magnifier + clear button)
    // ------------------------------------------------------------------------
    const trackedSearch = new Map();
    const CLEAR_SVG = `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm2.85 4.15a.6.6 0 0 1 0 .85L8.7 8.15l2.15 2.15a.6.6 0 1 1-.85.85L7.85 9l-2.15 2.15a.6.6 0 1 1-.85-.85L7 8.15 4.85 6a.6.6 0 1 1 .85-.85l2.15 2.15L10 5.15a.6.6 0 0 1 .85 0z"/></svg>`;
    const MAGNIFIER_SVG = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7.25" r="4.6"/><path d="m10.4 10.65 3.1 3.1"/></svg>`;

    function attachSearchField(shell, input) {
        if (!shell || !input || trackedSearch.has(shell)) return;

        let iconEl = shell.querySelector(".lg-search-icon-injected");
        if (!iconEl) {
            iconEl = document.createElement("span");
            iconEl.className = "lg-input-icon lg-search-icon-injected";
            iconEl.setAttribute("aria-hidden", "true");
            iconEl.innerHTML = MAGNIFIER_SVG;
            shell.insertBefore(iconEl, input);
        }

        let clearBtn = shell.querySelector(".lg-input-clear");
        if (!clearBtn) {
            clearBtn = document.createElement("button");
            clearBtn.type = "button";
            clearBtn.className = "lg-input-clear";
            clearBtn.setAttribute("aria-label", "Clear");
            clearBtn.innerHTML = CLEAR_SVG;
            shell.appendChild(clearBtn);
        }

        const syncClear = () => {
            const show = isGlisseActive() && input.value.length > 0 && !input.disabled;
            clearBtn.hidden = !show;
        };

        const onInput = () => syncClear();
        const onClear = (e) => {
            e.preventDefault();
            e.stopPropagation();
            input.value = "";
            syncClear();
            input.dispatchEvent(new Event("input", { bubbles: true }));
            input.focus();
        };
        const onFocusIn = () => {
            if (isGlisseActive() && input.matches(":focus-visible")) {
                shell.setAttribute("data-focus-ring", "");
            }
        };
        const onFocusOut = () => shell.removeAttribute("data-focus-ring");

        input.addEventListener("input", onInput);
        input.addEventListener("focusin", onFocusIn);
        input.addEventListener("focusout", onFocusOut);
        clearBtn.addEventListener("click", onClear);
        syncClear();

        trackedSearch.set(shell, {
            syncClear,
            destroy() {
                input.removeEventListener("input", onInput);
                input.removeEventListener("focusin", onFocusIn);
                input.removeEventListener("focusout", onFocusOut);
                clearBtn.removeEventListener("click", onClear);
                iconEl.remove();
                clearBtn.remove();
                shell.removeAttribute("data-focus-ring");
            },
        });
    }

    // ------------------------------------------------------------------------
    // 8. POP-UP MENU & CONTEXT MENU ENHANCEMENT (sliding highlight plate)
    // ------------------------------------------------------------------------
    const trackedMenus = new Map();

    function attachMenu(menu) {
        if (!menu || trackedMenus.has(menu)) return;
        const isContext = menu.classList.contains("context-menu");
        const container = isContext ? menu : menu.querySelector(".row") || menu;

        let plate = container.querySelector(".lg-menu-plate");
        if (!plate) {
            plate = document.createElement("span");
            plate.className = "lg-menu-plate";
            plate.setAttribute("aria-hidden", "true");
            container.prepend(plate);
        }

        let current = null;
        const itemSelector = isContext
            ? '[role="menuitem"]'
            : menu.classList.contains("ui-picker-menu")
                ? ".ui-picker-option, [role='menuitem']"
                : ".btn, [role='menuitem']";

        const highlight = (row) => {
            if (!isGlisseActive()) return;
            if (current === row) return;
            const first = !current;
            current = row;
            if (!row) {
                delete menu.dataset.scrubbing;
                plate.style.opacity = "0";
                return;
            }
            menu.dataset.scrubbing = "";
            plate.style.width = `${row.offsetWidth}px`;
            plate.style.height = `${row.offsetHeight}px`;
            if (first) plate.style.transition = "none";
            plate.style.transform = `translate(${row.offsetLeft}px, ${row.offsetTop}px)`;
            plate.style.opacity = "1";
            if (first) {
                void plate.offsetWidth;
                plate.style.transition = "";
            }
        };

        const rowAt = (clientX, clientY) => {
            const row = document.elementFromPoint(clientX, clientY)?.closest(itemSelector);
            return row && !row.disabled && container.contains(row) ? row : null;
        };

        let gesture = null;
        const offset = { scale: 1, x: 0, y: 0 };
        const paintCard = () => {
            menu.style.scale = offset.scale === 1 ? "" : String(offset.scale);
            menu.style.translate = offset.x === 0 && offset.y === 0 ? "" : `${offset.x}px ${offset.y}px`;
        };
        const scaleSpring = createSpring(1, 650, 36, (v) => {
            offset.scale = v;
            paintCard();
        });
        const xSpring = createSpring(0, 600, 30, (v) => {
            offset.x = v;
            paintCard();
        });
        const ySpring = createSpring(0, 600, 30, (v) => {
            offset.y = v;
            paintCard();
        });
        const resistance = (v) => Math.sign(v) * 7 * (1 - Math.exp((-Math.abs(v) * 0.12) / 7));

        const onDown = (e) => {
            if (!isGlisseActive() || !e.isPrimary || e.button !== 0) return;
            gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, stretches: stretches(menu) };
            menu.dataset.pressed = "";
            scaleSpring.set(1 + 5 / Math.max(menu.offsetWidth, menu.offsetHeight, 200));
            highlight(rowAt(e.clientX, e.clientY));
        };
        const onMove = (e) => {
            if (!isGlisseActive()) return;
            if (!gesture) {
                if (e.pointerType === "mouse") {
                    const row = rowAt(e.clientX, e.clientY);
                    if (row) highlight(row);
                }
                return;
            }
            if (e.pointerId !== gesture.id) return;
            highlight(rowAt(e.clientX, e.clientY));
            if (!gesture.stretches) return;
            xSpring.set(resistance(e.clientX - gesture.x), true);
            ySpring.set(resistance(e.clientY - gesture.y), true);
        };
        const onEnd = (e) => {
            if (!gesture || (e && e.pointerId !== gesture.id)) return;
            highlight(null);
            gesture = null;
            delete menu.dataset.pressed;
            scaleSpring.set(1);
            xSpring.set(0);
            ySpring.set(0);
        };
        const onLeave = (e) => {
            if (!gesture && e.pointerType === "mouse") highlight(null);
        };

        // Re-paint rim, dynamic contrast & backdrop lens whenever the menu opens
        const updateMenuContrast = () => {
            applyDynamicContrast(menu);
            container.querySelectorAll(itemSelector).forEach((item) => applyDynamicContrast(item));
        };
        let openSettleTimer = 0;
        const attrObs = new MutationObserver(() => {
            if (!isGlisseActive()) return;
            if (menu.classList.contains("open") || menu.classList.contains("is-open") || menu.classList.contains("show")) {
                highlight(null);
                requestAnimationFrame(() => {
                    paintRim(menu, false);
                    fitBackdropLens(menu);
                    updateMenuContrast();
                });
                clearTimeout(openSettleTimer);
                openSettleTimer = setTimeout(updateMenuContrast, 210);
            } else {
                highlight(null);
                clearTimeout(openSettleTimer);
            }
        });
        attrObs.observe(menu, { attributes: true, attributeFilter: ["class", "hidden"] });

        menu.addEventListener("pointerdown", onDown);
        menu.addEventListener("pointermove", onMove);
        menu.addEventListener("pointerleave", onLeave);
        global.addEventListener("pointerup", onEnd);
        global.addEventListener("pointercancel", onEnd);

        trackedMenus.set(menu, {
            destroy() {
                attrObs.disconnect();
                clearTimeout(openSettleTimer);
                [scaleSpring, xSpring, ySpring].forEach((s) => s.stop());
                menu.removeEventListener("pointerdown", onDown);
                menu.removeEventListener("pointermove", onMove);
                menu.removeEventListener("pointerleave", onLeave);
                global.removeEventListener("pointerup", onEnd);
                global.removeEventListener("pointercancel", onEnd);
                plate.remove();
                menu.style.removeProperty("scale");
                menu.style.removeProperty("translate");
                delete menu.dataset.scrubbing;
                delete menu.dataset.pressed;
                clearElementContrast(menu);
                container.querySelectorAll(itemSelector).forEach((item) => clearElementContrast(item));
            },
        });
    }

    // ------------------------------------------------------------------------
    // 9. SHEET ENHANCEMENT (grabber handle + swipe-to-dismiss spring physics)
    // ------------------------------------------------------------------------
    const trackedSheets = new Map();
    const SETTLE_SPRING = [380, 39];
    const THROWN_SPRING = [380, 31];
    const band = (past, room) => (1 - 1 / ((past * 0.55) / room + 1)) * room;

    function attachSheet(overlay, panel, onClose) {
        if (!overlay || !panel || trackedSheets.has(overlay)) return;

        const card = panel.querySelector(".image-action-sheet-card") || panel;
        let handle = card.querySelector(".lg-sheet-handle");
        if (!handle) {
            handle = document.createElement("div");
            handle.className = "lg-sheet-handle";
            handle.setAttribute("aria-hidden", "true");
            card.prepend(handle);
        }

        let y = 0;
        let drag = null;
        const spring = createSpring(0, ...SETTLE_SPRING, (val) => {
            y = val;
            panel.style.transform = val === 0 ? "" : `translateY(${val}px)`;
            const height = Math.max(1, panel.offsetHeight || 260);
            overlay.style.setProperty("--lg-sheet-progress", String(unit(1 - val / height)));
        });

        const openWatch = new MutationObserver(() => {
            if (!isGlisseActive()) return;
            if (overlay.classList.contains("show")) {
                const startY = Math.max(240, panel.offsetHeight || 280);
                spring.set(startY, true);
                spring.tune(...SETTLE_SPRING);
                spring.set(0, false);
                requestAnimationFrame(() => paintRim(card, false));
            }
        });
        openWatch.observe(overlay, { attributes: true, attributeFilter: ["class"] });

        const onDown = (e) => {
            if (!isGlisseActive() || !e.isPrimary || e.button !== 0) return;
            if (!overlay.classList.contains("show")) return;
            if (e.target.closest("input, textarea, select, [contenteditable]")) return;
            drag = { id: e.pointerId, start: e.clientY, from: y, held: false, trail: [] };
            global.addEventListener("pointermove", onMove);
            global.addEventListener("pointerup", onEnd);
            global.addEventListener("pointercancel", onEnd);
        };

        const onMove = (e) => {
            if (!drag || e.pointerId !== drag.id) return;
            const dy = e.clientY - drag.start;
            if (!drag.held) {
                if (Math.abs(dy) < 6) return;
                // Only initiate sheet drag on downward drag or on the grabber/header
                if (dy < 0 && !e.target.closest(".lg-sheet-handle, .image-action-sheet-header")) {
                    drag = null;
                    cleanupListeners();
                    return;
                }
                drag.held = true;
                drag.start += Math.sign(dy) * 6;
                drag.from = y;
                spring.stop();
                panel.dataset.dragging = "";
            }
            const room = Math.max(1, panel.offsetHeight || 280);
            let next = drag.from + (e.clientY - drag.start);
            if (next < 0) next = -band(-next, room);
            drag.trail.push([e.timeStamp, e.clientY]);
            if (drag.trail.length > 6) drag.trail.shift();
            spring.set(next, true);
        };

        const cleanupListeners = () => {
            global.removeEventListener("pointermove", onMove);
            global.removeEventListener("pointerup", onEnd);
            global.removeEventListener("pointercancel", onEnd);
        };

        const onEnd = (e) => {
            if (!drag || e.pointerId !== drag.id) return;
            const { held, trail } = drag;
            drag = null;
            cleanupListeners();
            if (!held) return;
            delete panel.dataset.dragging;

            // Prevent click on button after dragging
            const swallow = (click) => click.stopPropagation();
            panel.addEventListener("click", swallow, { capture: true, once: true });
            setTimeout(() => panel.removeEventListener("click", swallow, { capture: true }), 50);

            const recent = trail.filter(([t]) => e.timeStamp - t <= 100);
            const first = recent[0];
            const last = recent[recent.length - 1];
            const speed = first && last && last[0] > first[0] ? (last[1] - first[1]) / (last[0] - first[0]) : 0;
            const height = Math.max(1, panel.offsetHeight || 280);

            if (speed > 0.4 || y > height * 0.25) {
                spring.tune(...THROWN_SPRING);
                spring.set(height + 48, false, speed * 1000);
                setTimeout(() => {
                    onClose();
                    spring.set(0, true);
                }, 140);
            } else {
                spring.tune(...SETTLE_SPRING);
                spring.set(0, false, speed * 1000);
            }
        };

        panel.addEventListener("pointerdown", onDown);
        trackedSheets.set(overlay, {
            destroy() {
                openWatch.disconnect();
                cleanupListeners();
                spring.stop();
                panel.removeEventListener("pointerdown", onDown);
                handle.remove();
                panel.style.removeProperty("transform");
                delete panel.dataset.dragging;
            },
        });
    }

    // ------------------------------------------------------------------------
    // 10. SWITCH ENHANCEMENT (Lifted Clear-Glass Lens Thumb from switch.tsx)
    // ------------------------------------------------------------------------
    const trackedSwitches = new Map();

    function attachSwitch(el) {
        if (!el || trackedSwitches.has(el)) return;

        const thumb = el.querySelector(".notifThumb") || el;
        const isFilterSwitch = el.classList.contains("filter-option-switch");

        let face = null;
        if (!isFilterSwitch && thumb && thumb !== el) {
            face = thumb.querySelector(".lg-thumb-face");
            if (!face) {
                face = document.createElement("span");
                face.className = "lg-thumb-face";
                face.setAttribute("aria-hidden", "true");
                thumb.appendChild(face);
            }
        }

        let gesture = null;
        const liftSpring = createSpring(0, 2000, 80, (val) => {
            const v = unit(val);
            el.style.setProperty("--lg-lift", v.toFixed(3));
            if (face) face.style.opacity = String(1 - 0.85 * v);
        });

        const onDown = (e) => {
            if (!isGlisseActive() || !e.isPrimary || e.button !== 0) return;
            if (el.disabled || el.getAttribute("aria-disabled") === "true") return;
            gesture = { id: e.pointerId, x: e.clientX };
            el.dataset.lgLifted = "true";
            liftSpring.set(1);
            global.addEventListener("pointerup", onUp);
            global.addEventListener("pointercancel", onUp);
        };

        const onUp = (e) => {
            if (!gesture || (e && e.pointerId !== gesture.id)) return;
            gesture = null;
            delete el.dataset.lgLifted;
            liftSpring.set(0);
            global.removeEventListener("pointerup", onUp);
            global.removeEventListener("pointercancel", onUp);
        };

        el.addEventListener("pointerdown", onDown);
        trackedSwitches.set(el, {
            destroy() {
                onUp();
                liftSpring.stop();
                el.removeEventListener("pointerdown", onDown);
                el.style.removeProperty("--lg-lift");
                delete el.dataset.lgLifted;
                if (face) face.remove();
            },
        });
    }

    // ------------------------------------------------------------------------
    // 11. SEGMENTED CONTROL ENHANCEMENT (profile.html avatar-mode-toggle)
    // ------------------------------------------------------------------------
    const trackedSegmented = new Map();

    function attachSegmented(container) {
        if (!container || trackedSegmented.has(container)) return;
        let thumb = container.querySelector(".lg-segmented-thumb-el");
        if (!thumb) {
            thumb = document.createElement("span");
            thumb.className = "lg-segmented-thumb-el";
            thumb.setAttribute("aria-hidden", "true");
            container.prepend(thumb);
        }
        observeGlass(thumb, { refract: true });

        const updateThumb = () => {
            if (!isGlisseActive() || container.hasAttribute("data-lg-dragging")) return;
            const buttons = [...container.querySelectorAll("button")].filter((b) => !b.hidden);
            const activeIdx = Math.max(0, buttons.findIndex((b) => b.classList.contains("active") || b.getAttribute("aria-checked") === "true"));
            const target = buttons[activeIdx];
            if (!target || target.offsetWidth <= 0 || target.offsetHeight <= 0) return;
            thumb.style.width = `${target.offsetWidth}px`;
            thumb.style.height = `${target.offsetHeight}px`;
            thumb.style.transform = `translateX(${target.offsetLeft - container.clientLeft - (parseFloat(getComputedStyle(container).paddingLeft) || 0)}px)`;
        };

        const obs = new MutationObserver(updateThumb);
        obs.observe(container, { subtree: true, attributes: true, attributeFilter: ["class", "aria-checked", "hidden"] });
        const ro = new ResizeObserver(updateThumb);
        ro.observe(container);
        requestAnimationFrame(updateThumb);

        trackedSegmented.set(container, {
            destroy() {
                obs.disconnect();
                ro.disconnect();
                trackedGlass.get(thumb)?.destroy();
                trackedGlass.delete(thumb);
                thumb.remove();
            },
        });
    }

    // ------------------------------------------------------------------------
    // 12. DOM SCANNER & LIFECYCLE MANAGEMENT
    // ------------------------------------------------------------------------
    let domObserver = null;
    let scanRaf = 0;

    function applyBackdrops() {
        const active = isGlisseActive();
        const targets = [
            document.getElementById("folderListContainer"),
            document.getElementById("notesListContainer"),
            document.getElementById("editorInputArea"),
        ];
        targets.forEach((el) => {
            if (!el) return;
            if (active) el.setAttribute("data-glisse-backdrop", "");
            else el.removeAttribute("data-glisse-backdrop");
        });
    }

    function scanAndEnhance() {
        scanRaf = 0;
        if (!isGlisseActive()) return;

        applyBackdrops();

        // Glass surfaces (with rim lighting + optical bezel refraction when small enough)
        const glassSelectors = [
            "#mobileNavBar .mobile-nav-left",
            "#mobileNavBar .mobile-nav-title",
            "#mobileNavBar .mobile-nav-right",
            "#notes-list-pane .mobile-search-shell",
            ".mobile-nav-new-note",
            "#notesViewBtn",
            "#folderViewBtn",
            ".exp-uni-nav-bg",
            ".exp-uni-folder-new-note",
            ".exp-uni-nav-indicator-pill",
            ".sidebar-actions",
            "#multiSelectBar",
            ".multi-select-done-btn",
            ".multi-select-download-btn",
            ".multi-select-delete-btn",
            "#selectionToolbar",
            "#accountDropdown",
            ".dialog-panel",
            "#custom-modal-overlay .modal-box",
            ".desktop-response-dialog",
            ".desktop-settings-search",
            ".notif",
            "#imageActionToast",
            "#dev-log-toast",
            "#switch-to-android-notif",
            "#modalCloseBtn",
            ".modal-caption",
            ".modal-btn",
            ".dev-log-button",
            ".dev-log-filter",
            ".image-action-sheet-cancel",
            ".lf-ui-key",
            ".lf-ui-modal",
            ".lf-ui-length-card",
            ".lf-ui-length-choice",
            ".lf-ui-action",
            ".lf-ui-btn",
            ".ui-picker-trigger",
            ".gradient-picker-content",
            ".gradient-picker-close",
            ".emoji-picker-content",
            ".emoji-picker-close",
            ".change-emoji-btn",
            ".change-gradient-btn",
            ".change-initials-btn",
            ".payment-sheet",
            ".hfr-telemetry-hud",
            "#toast",
        ];

        document.querySelectorAll(glassSelectors.join(",")).forEach((el) => {
            observeGlass(el, { refract: true });
        });

        // Desktop grouped toolbar capsules vs mobile floating glass toolbar + individual button rims
        if (global.innerWidth <= 1024) {
            document.querySelectorAll(".toolbar").forEach((tb) => {
                observeGlass(tb, { refract: true });
            });
            document.querySelectorAll(".toolbar .btn, .toolbar button, #selectionToolbar .selection-btn").forEach((btn) => {
                observeGlass(btn, { refract: false });
                attachPress(btn);
            });
        } else {
            document.querySelectorAll(".toolbar-group").forEach((grp) => {
                observeGlass(grp, { refract: true });
                attachPress(grp);
            });
            document.querySelectorAll(".toolbar .btn, .toolbar button").forEach((btn) => {
                attachPress(btn);
            });
        }

        // Interactive press squash & stretch
        const pressSelectors = [
            "#mobileNavBar .mobile-nav-left",
            "#mobileNavBar .mobile-nav-title",
            "#mobileNavBar .mobile-nav-right",
            "#mobileNavBar button",
            ".mobile-nav-left",
            ".mobile-nav-right",
            ".mobile-nav-new-note",
            "#notesViewBtn",
            "#folderViewBtn",
            ".exp-uni-folder-new-note",
            ".exp-uni-nav-indicator-pill",
            ".new-folder-btn",
            ".multi-select-done-btn",
            ".multi-select-download-btn",
            ".multi-select-delete-btn",
            ".selection-toolbar button",
            ".dialog-btn",
            ".modal-btn",
            ".image-action-sheet-cancel",
            ".desktop-response-save",
            ".desktop-response-cancel",
            ".desktop-response-close",
            "#modalCloseBtn",
            ".dev-log-button",
            ".dev-log-filter",
            ".edit-btn-float",
            ".change-emoji-btn",
            ".change-gradient-btn",
            ".change-initials-btn",
            ".lf-ui-key",
            ".lf-ui-length-choice",
            ".lf-ui-action",
            ".lf-ui-btn",
            ".stan-btn-action",
            ".ui-picker-trigger",
            ".gradient-picker-close",
            ".emoji-picker-close",
            ".emoji-btn",
            ".gradient-btn",
            ".sheet-close",
        ];
        document.querySelectorAll(pressSelectors.join(",")).forEach((el) => attachPress(el));

        // Search fields
        const notesSearchShell = document.querySelector("#notes-list-pane .mobile-search-shell");
        const notesSearchInput = document.getElementById("searchInput");
        if (notesSearchShell && notesSearchInput) attachSearchField(notesSearchShell, notesSearchInput);

        const settingsSearchShell = document.querySelector(".desktop-settings-search");
        const settingsSearchInput = document.getElementById("desktop-settings-search-input");
        if (settingsSearchShell && settingsSearchInput) attachSearchField(settingsSearchShell, settingsSearchInput);

        // Pop-up menus & context menus (clear liquid glass + high reflection + bezel refraction everywhere)
        document.querySelectorAll(".dropdown-menu, #imageContextMenu, .context-menu, .ui-picker-menu").forEach((menu) => {
            observeGlass(menu, { refract: true });
            attachMenu(menu);
        });

        // Action sheets (app image picker + donate payment sheet)
        const imgSheetOverlay = document.getElementById("imageSourceActionSheet");
        const imgSheetPanel = imgSheetOverlay?.querySelector(".image-action-sheet");
        if (imgSheetOverlay && imgSheetPanel) {
            attachSheet(imgSheetOverlay, imgSheetPanel, () => global.app?.closeImageSourceSheet?.());
            const card = imgSheetPanel.querySelector(".image-action-sheet-card");
            if (card) observeGlass(card, { refract: true });
        }

        // Switches
        document.querySelectorAll(".notifToggle, .filter-option-switch").forEach((sw) => attachSwitch(sw));

        // Segmented controls
        document.querySelectorAll(".avatar-mode-toggle, .lf-setup-pin-options").forEach((seg) => attachSegmented(seg));

        scheduleContrastSweep();
    }

    let scanTimer = 0;
    function scheduleScan() {
        if (scanRaf || scanTimer) return;
        scanTimer = setTimeout(() => {
            scanTimer = 0;
            if (!scanRaf) scanRaf = requestAnimationFrame(scanAndEnhance);
        }, 60);
    }

    function teardownAll() {
        if (scanTimer) {
            clearTimeout(scanTimer);
            scanTimer = 0;
        }
        if (scanRaf) {
            cancelAnimationFrame(scanRaf);
            scanRaf = 0;
        }
        if (domObserver) {
            domObserver.disconnect();
            domObserver = null;
        }
        for (const item of trackedGlass.values()) item.destroy();
        trackedGlass.clear();
        for (const item of trackedPress.values()) item.destroy();
        trackedPress.clear();
        for (const item of trackedSearch.values()) item.destroy();
        trackedSearch.clear();
        for (const item of trackedMenus.values()) item.destroy();
        trackedMenus.clear();
        for (const item of trackedSheets.values()) item.destroy();
        trackedSheets.clear();
        for (const item of trackedSwitches.values()) item.destroy();
        trackedSwitches.clear();
        for (const item of trackedSegmented.values()) item.destroy();
        trackedSegmented.clear();
        if (contrastSweepRaf) {
            cancelAnimationFrame(contrastSweepRaf);
            contrastSweepRaf = 0;
        }
        document.querySelectorAll("[data-lg-tone]").forEach((el) => clearElementContrast(el));
        clearDynamicThemeVars();
        applyBackdrops();
    }

    function refreshAllRims() {
        if (!isGlisseActive()) return;
        dynLastKey = "";
        updateDynamicColors();
        for (const [el, item] of trackedGlass.entries()) {
            if (!el.isConnected) {
                item.destroy();
                trackedGlass.delete(el);
            } else {
                item.update();
            }
        }
    }

    function activate() {
        if (!isGlisseActive()) {
            teardownAll();
            return;
        }
        updateDynamicColors();
        scanAndEnhance();
        if (!domObserver && document.body) {
            const watchTargets =
                ".mobile-nav-left, .mobile-nav-title, .mobile-nav-right, .editor-toolbar-glass-layer, .toolbar, .toolbar-group, #selectionToolbar, #multiSelectBar, .notif, .modal-box, .dialog-panel, .dropdown-menu, .context-menu, .ui-picker-menu, .payment-sheet, .gradient-picker-modal, .emoji-picker-modal, .lf-ui-overlay, .lf-ui-length-card, .lf-ui-modal, .notifToggle, .avatar-mode-toggle, .lf-setup-pin-options, .image-action-toast, #dev-log-toast, #switch-to-android-notif, #toast, .toast, .hfr-telemetry-hud, .change-emoji-btn, .change-gradient-btn, .change-initials-btn";
            domObserver = new MutationObserver((records) => {
                for (const r of records) {
                    if (r.target && (r.target.id === "glisse-svg-defs" || r.target.closest?.("#glisse-svg-defs, #notesListContainer, #folderListContainer, #noteContentInput"))) continue;
                    if (
                        r.target &&
                        (r.target.id === "mobileNavBar" ||
                            r.target.closest?.("#mobileNavBar, .editor-toolbar-glass-layer, .toolbar, #selectionToolbar"))
                    ) {
                        scheduleScan();
                        return;
                    }
                    if (!r.addedNodes.length) continue;
                    for (const node of r.addedNodes) {
                        if (node.nodeType !== 1) continue;
                        const cl = node.classList;
                        if (
                            cl &&
                            (cl.contains("lg-menu-plate") ||
                                cl.contains("lg-sheet-handle") ||
                                cl.contains("lg-thumb-face") ||
                                cl.contains("lg-search-icon-injected") ||
                                cl.contains("lg-input-clear") ||
                                cl.contains("lg-segmented-thumb-el"))
                        ) {
                            continue;
                        }
                        if (node.matches?.(watchTargets) || node.querySelector?.(watchTargets)) {
                            scheduleScan();
                            return;
                        }
                    }
                }
            });
            domObserver.observe(document.body, { childList: true, subtree: true });
        }
    }

    function syncGlisseIosState() {
        const active = syncRootAttribute();
        if (active) {
            if (document.readyState === "loading") {
                document.addEventListener("DOMContentLoaded", activate, { once: true });
            } else {
                activate();
            }
        } else {
            teardownAll();
        }
        return active;
    }

    // Watch data-ui, data-theme, and data-ios-glisse changes on <html>
    const rootObserver = new MutationObserver((records) => {
        let needsSync = false;
        let needsRimRefresh = false;
        for (const r of records) {
            const currentVal = document.documentElement.getAttribute(r.attributeName);
            if (currentVal === r.oldValue) continue;
            if (r.attributeName === "data-ui" || r.attributeName === "data-ios-glisse") {
                needsSync = true;
            } else if (r.attributeName === "data-ios-glisse-readable") {
                needsRimRefresh = true;
            } else if (r.attributeName === "data-theme") {
                needsRimRefresh = true;
            }
        }
        if (needsSync) syncGlisseIosState();
        else if (needsRimRefresh) requestAnimationFrame(refreshAllRims);
    });
    rootObserver.observe(document.documentElement, {
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ["data-ui", "data-theme", "data-ios-glisse", "data-ios-glisse-readable"],
    });

    // Listen for cross-window / iframe / Dev Tools events
    global.addEventListener("glisse-ios-changed", () => syncGlisseIosState());
    global.addEventListener("glisse-readability-changed", () => syncGlisseIosState());
    global.addEventListener("lg-engine-changed", () => syncGlisseIosState());
    global.addEventListener("developer-options-changed", () => syncGlisseIosState());
    global.addEventListener("perf-options-changed", () => syncGlisseIosState());
    global.addEventListener("storage", (e) => {
        if ([DEV_MODE_KEY, GLISSE_KEY, GLISSE_READABLE_KEY, UI_KEY, "notozApp_theme", LG_FILTER_KEY, LG_ENGINE_KEY, "notozApp_perf_no_animations", "notozApp_perf_reduce_blur", "notozApp_perf_reduce_shadows"].includes(e.key)) {
            syncGlisseIosState();
        }
    });
    global.addEventListener("message", (e) => {
        if (e.origin !== global.location.origin) return;
        const data = e.data || {};
        if (
            data.type === "SET_IOS_GLISSE" ||
            data.type === "SET_GLISSE_READABILITY" ||
            data.type === "SET_LG_FILTER" ||
            data.type === "SET_LG_ENGINE" ||
            data.type === "SET_UI_THEME" ||
            data.type === "SET_THEME" ||
            data.type === "SET_PERF_OPTIONS" ||
            data.type === "INIT_THEME"
        ) {
            requestAnimationFrame(() => {
                syncGlisseIosState();
                if (isGlisseActive()) updateDynamicColors();
            });
        }
    });
    global.addEventListener("resize", () => {
        if (isGlisseActive()) {
            scheduleScan();
            scheduleContrastSweep();
        }
    }, { passive: true });
    global.addEventListener("scroll", () => {
        if (isGlisseActive()) scheduleContrastSweep();
    }, { passive: true, capture: true });

    if (global.matchMedia) {
        const scheme = global.matchMedia("(prefers-color-scheme: dark)");
        scheme.addEventListener?.("change", () => requestAnimationFrame(refreshAllRims));
    }

    global.GlisseIOS = {
        sync: syncGlisseIosState,
        isActive: isGlisseActive,
        refresh: scheduleScan,
        createSpring,
        paintRim,
        attachPress,
    };

    // Initial boot
    syncGlisseIosState();
})(window);
