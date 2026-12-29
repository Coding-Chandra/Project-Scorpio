(function () {
    "use strict";

    const DB_NAME = "notozApp";
    const GITHUB_REPO = "Coding-Chandra/Project-Scorpio";
    const GITHUB_API_BASE = `https://api.github.com/repos/${GITHUB_REPO}`;
    const views = new Map();
    let appVersion = "Unknown";
    let nativeApkVersion = null;

    function isNativeRuntime() {
        if (window.Capacitor?.isNativePlatform?.()) return true;
        if (typeof window.isNativePlatform === "function") {
            return Boolean(window.isNativePlatform());
        }
        return Boolean(window.isNativePlatform);
    }

    function formatVersionLabel(ver) {
        if (!ver || ver === "Unknown") return "Unknown";
        const s = String(ver).trim();
        return s.startsWith("v") ? s : `v${s}`;
    }

    function assertEnabled() {
        if (!window.isDeveloperOptionsEnabled?.()) {
            throw new Error("Enable Dev Tools to use this diagnostic.");
        }
    }

    function requestResult(request) {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    function transactionResult(transaction) {
        return new Promise((resolve, reject) => {
            transaction.oncomplete = resolve;
            transaction.onerror = () => reject(transaction.error);
            transaction.onabort = () =>
                reject(transaction.error || new Error("IndexedDB transaction aborted."));
        });
    }

    function openDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(new Error("IndexedDB is blocked by another tab."));
        });
    }

    async function getCurrentUser() {
        if (typeof window.getDeveloperToolsUser !== "function") return null;
        return window.getDeveloperToolsUser();
    }

    async function getStorageEstimate() {
        try {
            return await navigator.storage?.estimate?.() || null;
        } catch {
            return null;
        }
    }

    async function readStorage(userId) {
        const database = await openDatabase();
        try {
            const names = ["notes", "syncQueue", "metadata"].filter((name) =>
                database.objectStoreNames.contains(name),
            );
            if (!names.length) {
                return { notes: [], queue: [], lastAttempt: null, lastSuccess: null };
            }

            const transaction = database.transaction(names, "readonly");
            const done = transactionResult(transaction);
            const notesRequest = names.includes("notes")
                ? requestResult(transaction.objectStore("notes").getAll())
                : Promise.resolve([]);
            const queueRequest = names.includes("syncQueue")
                ? requestResult(transaction.objectStore("syncQueue").getAll())
                : Promise.resolve([]);
            const attemptRequest = names.includes("metadata")
                ? requestResult(transaction.objectStore("metadata").get("lastSyncTime"))
                : Promise.resolve(null);
            const successRequest = names.includes("metadata")
                ? requestResult(transaction.objectStore("metadata").get("lastSyncSuccessAt"))
                : Promise.resolve(null);
            const [allNotes, allQueue, attempt, success] = await Promise.all([
                notesRequest,
                queueRequest,
                attemptRequest,
                successRequest,
                done,
            ]);

            return {
                notes: allNotes.filter((note) => note.user_id === userId),
                queue: allQueue.filter(
                    (item) => (item.user_id || item.data?.user_id) === userId,
                ),
                lastAttempt: attempt?.value || null,
                lastSuccess: success?.value || null,
            };
        } finally {
            database.close();
        }
    }

    async function clearSyncedCache(userId) {
        const database = await openDatabase();
        try {
            if (
                !database.objectStoreNames.contains("notes") ||
                !database.objectStoreNames.contains("syncQueue")
            ) {
                return 0;
            }

            const transaction = database.transaction(["notes", "syncQueue"], "readwrite");
            const done = transactionResult(transaction);
            const noteStore = transaction.objectStore("notes");
            const [notes, queue] = await Promise.all([
                requestResult(noteStore.index("user_id").getAll(userId)),
                requestResult(transaction.objectStore("syncQueue").getAll()),
            ]);
            const queuedIds = new Set(
                queue
                    .filter((item) => (item.user_id || item.data?.user_id) === userId)
                    .map((item) => item.noteId),
            );
            let removed = 0;
            for (const note of notes) {
                if (note.synced === true && note.offline !== true && !queuedIds.has(note.id)) {
                    noteStore.delete(note.id);
                    removed += 1;
                }
            }
            await done;
            return removed;
        } finally {
            database.close();
        }
    }

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function button(label, action, className) {
        const node = element("button", className || "dev-log-button", label);
        node.type = "button";
        node.addEventListener("click", action);
        return node;
    }

    function metric(container, label, initialValue = "Checking…") {
        const row = element("div", "dev-tools-metric");
        row.append(
            element("span", "dev-tools-metric-label", label),
            element("strong", "dev-tools-metric-value", initialValue),
        );
        container.appendChild(row);
        return row.lastElementChild;
    }

    function card(target, title, description) {
        const panel = element("section", "settings-group dev-tools-card");
        panel.append(
            element("h2", "dev-tools-card-title", title),
            element("p", "dev-tools-card-description", description),
        );
        target.replaceChildren(panel);
        return panel;
    }

    function formatDate(value) {
        if (!value) return "Never";
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString();
    }

    function showError(error, status) {
        const message = error?.message || String(error);
        if (status) {
            status.textContent = message;
        } else {
            views.forEach((view) => {
                if (view.status) view.status.textContent = message;
                if (view.category === "environment") view.auth.textContent = "Check failed";
            });
        }
        console.error("[Dev Tools] Diagnostic failed:", error);
    }

    function createSyncPage(target) {
        const panel = card(target, "Sync diagnostics", "Inspect this account's pending sync work.");
        const metrics = element("div", "dev-tools-metrics");
        const connection = metric(metrics, "Connection");
        const queued = metric(metrics, "Queued operations");
        const failed = metric(metrics, "At retry limit");
        const pending = metric(metrics, "Unsynced notes");
        const lastAttempt = metric(metrics, "Last sync attempt");
        const lastSuccess = metric(metrics, "Last successful sync");
        const status = element("p", "developer-options-status");
        const actions = element("div", "dev-tools-actions");
        actions.append(
            button("Refresh diagnostics", () => refresh().catch((error) => showError(error, status))),
            button("Open app to retry sync", () => {
                window.location.href = "./index.html";
            }),
        );
        panel.append(metrics, status, actions);
        return { category: "sync", connection, queued, failed, pending, lastAttempt, lastSuccess, status };
    }

    function createStoragePage(target) {
        const panel = card(
            target,
            "Storage health",
            "This account's counts only. Cleanup removes synced local copies; queued or unsynced notes are preserved.",
        );
        const metrics = element("div", "dev-tools-metrics");
        const notes = metric(metrics, "Local notes");
        const pending = metric(metrics, "Pending local notes");
        const queue = metric(metrics, "Queued actions");
        const usage = metric(metrics, "Site storage usage");
        const status = element("p", "developer-options-status");
        const clearButton = button("Clear synced local cache", () => {
            if (typeof window.openModal !== "function") {
                showError(new Error("Confirmation dialog is unavailable."), status);
                return;
            }
            window.openModal(
                "Clear synced local cache?",
                "This removes only cloud-synced copies for the signed-in account. Unsynced notes and anything referenced by the sync queue are kept. You may need an internet connection to view the removed copies again.",
                "Clear cache",
                "var(--accent1)",
                async () => {
                    try {
                        assertEnabled();
                        const user = await getCurrentUser();
                        if (!user?.id) throw new Error("A signed-in account is required.");
                        const removed = await clearSyncedCache(user.id);
                        status.textContent = `Removed ${removed} synced local note${removed === 1 ? "" : "s"}.`;
                        await refresh();
                        window.closeCustomModal?.();
                    } catch (error) {
                        showError(error, status);
                    }
                },
            );
        });
        panel.append(
            metrics,
            status,
            button("Refresh storage status", () => refresh().catch((error) => showError(error, status))),
            clearButton,
        );
        return { category: "storage", notes, pending, queue, usage, status };
    }

    function createEnvironmentPage(target) {
        const panel = card(
            target,
            "Environment & connectivity",
            "Runtime details and authentication health. Account identifiers and note content are not shown.",
        );
        const metrics = element("div", "dev-tools-metrics");
        const isNative = isNativeRuntime();
        const version = metric(
            metrics,
            isNative ? "OTA app version" : "App version",
            formatVersionLabel(appVersion),
        );
        const apkVersion = isNative
            ? metric(metrics, "APK version", nativeApkVersion || "Checking…")
            : null;
        const platform = metric(metrics, "Platform", navigator.platform || "Unknown");
        const browser = isNative
            ? null
            : metric(metrics, "Browser", navigator.userAgent || "Unknown");
        const network = metric(metrics, "Network", navigator.onLine ? "Online" : "Offline");
        const auth = metric(metrics, "Authentication");
        const serviceWorker = metric(metrics, "Service worker");
        const status = element("p", "developer-options-status");
        panel.append(
            metrics,
            status,
            button("Refresh environment", () => refresh().catch((error) => showError(error, status))),
        );
        return {
            category: "environment",
            version,
            apkVersion,
            platform,
            browser,
            network,
            auth,
            serviceWorker,
            status,
        };
    }

    function createPerformancePage(target) {
        const panel = card(
            target,
            "Performance",
            "Tune rendering speed, animations, glass effects, and compositor overhead.",
        );
        const isMobile = target.id.startsWith("mobile-");
        [
            isMobile ? "mobile-perf-no-animations-entry" : "desktop-perf-no-animations-entry",
            isMobile ? "mobile-perf-reduce-blur-entry" : "desktop-perf-reduce-blur-entry",
            isMobile ? "mobile-perf-reduce-shadows-entry" : "desktop-perf-reduce-shadows-entry",
        ].forEach((id) => {
            const row = document.getElementById(id);
            if (row) {
                row.hidden = false;
                panel.appendChild(row);
            }
        });
        const expRows = [
            isMobile ? "mobile-perf-exp-static-blur-entry" : "desktop-perf-exp-static-blur-entry",
            isMobile ? "mobile-perf-exp-transition-blur-pause-entry" : "desktop-perf-exp-transition-blur-pause-entry",
            isMobile ? "mobile-perf-exp-lazy-render-entry" : "desktop-perf-exp-lazy-render-entry",
            isMobile ? "mobile-perf-exp-gboard-fix-entry" : "desktop-perf-exp-gboard-fix-entry",
        ].map((id) => document.getElementById(id)).filter(Boolean);
        if (expRows.length) {
            const tier = window.getNotozDeviceTier?.();
            const tierText = tier
                ? (tier.isMidOrLowEnd
                    ? `Mid/Low-end mobile (${tier.reason}) — FPS fixes auto-enabled`
                    : (tier.isMobile
                        ? `High-end mobile (${tier.reason}) — manual override only`
                        : `Desktop/Tablet — manual override only`))
                : "Auto-enabled on mid/low-end mobiles";
            const heading = element("p", "developer-setting-hint", `Experimental (FPS & Keyboard) · ${tierText}`);
            heading.style.cssText = "margin:14px 14px 4px;font-weight:600;font-size:12px;letter-spacing:0.04em;text-transform:uppercase;opacity:0.72;";
            panel.appendChild(heading);
            expRows.forEach((row) => {
                row.hidden = false;
                panel.appendChild(row);
            });
        }
        return { category: "performance" };
    }

    function createExperimentalPage(target) {
        const panel = card(
            target,
            "Experimental",
            "Preview unreleased UI and telemetry experiments in Notoz. Changes take effect immediately.",
        );
        const isMobile = target.id.startsWith("mobile-");
        const hudRow = document.getElementById(
            isMobile ? "mobile-hfr-hud-entry" : "desktop-hfr-hud-entry",
        );
        if (hudRow) {
            hudRow.hidden = false;
            panel.appendChild(hudRow);

            const hudMetricsBox = element("div", "hfr-hud-metrics-config");
            hudMetricsBox.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;padding:6px 14px 12px 14px;";
            const HUD_METRIC_DEFS = [
                { key: "dropped", label: "Dropped frames" },
                { key: "minmax", label: "Highest / Lowest" },
                { key: "onePctLow", label: "1% low" },
                { key: "avgFps", label: "Average frames" },
                { key: "latency", label: "Latency" },
                { key: "heap", label: "Heap usage" },
            ];
            const readMetrics = () => {
                if (typeof window.getHfrHudMetrics === "function") return window.getHfrHudMetrics();
                const defaults = { dropped: false, minmax: false, onePctLow: false, avgFps: false, latency: true, heap: false };
                try {
                    const raw = localStorage.getItem("notozApp_hfr_hud_metrics");
                    return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
                } catch (_) {
                    return defaults;
                }
            };
            const writeMetric = (key, val) => {
                if (typeof window.setHfrHudMetric === "function") return window.setHfrHudMetric(key, val);
                const next = { ...readMetrics(), [key]: Boolean(val) };
                try { localStorage.setItem("notozApp_hfr_hud_metrics", JSON.stringify(next)); } catch (_) {}
                window.dispatchEvent(new CustomEvent("hfr-hud-metrics-changed", { detail: next }));
                return next;
            };
            const renderChips = () => {
                const state = readMetrics();
                hudMetricsBox.innerHTML = "";
                HUD_METRIC_DEFS.forEach(({ key, label }) => {
                    const chip = document.createElement("button");
                    chip.type = "button";
                    const active = Boolean(state[key]);
                    chip.textContent = (active ? "✓ " : "") + label;
                    chip.style.cssText = active
                        ? "padding:5px 10px;border-radius:999px;border:1px solid var(--accent);background:var(--accent);color:#fff;font-size:12px;font-weight:600;cursor:pointer;"
                        : "padding:5px 10px;border-radius:999px;border:1px solid var(--sep);background:var(--bg-input);color:var(--text-main);font-size:12px;font-weight:500;cursor:pointer;";
                    chip.addEventListener("click", () => {
                        writeMetric(key, !active);
                        renderChips();
                    });
                    hudMetricsBox.appendChild(chip);
                });
            };
            renderChips();
            panel.appendChild(hudMetricsBox);
        }
        const row = document.getElementById(
            isMobile ? "mobile-glisse-ios-entry" : "desktop-glisse-ios-entry",
        );
        if (row) {
            row.hidden = false;
            panel.appendChild(row);
        }
        const readRow = document.getElementById(
            isMobile ? "mobile-glisse-readable-entry" : "desktop-glisse-readable-entry",
        );
        if (readRow) {
            readRow.hidden = !Boolean(window.isGlisseIosEnabled?.());
            panel.appendChild(readRow);
        }
        const avatarRow = document.getElementById(
            isMobile ? "mobile-exp-avatars-entry" : "desktop-exp-avatars-entry",
        );
        if (avatarRow) {
            avatarRow.hidden = false;
            panel.appendChild(avatarRow);
        }
        const status = element("p", "developer-options-status");
        const actions = element("div", "dev-tools-actions");
        const switchBtn = button("Switch UI theme to iOS", () => {
            try {
                localStorage.setItem("ui-theme", "ios");
                document.documentElement.setAttribute("data-ui", "ios");
                window.syncThemeToFrames?.();
                window.GlisseIOS?.sync?.();
                window.refreshDeveloperTools?.();
            } catch (error) {
                showError(error, status);
            }
        });
        actions.appendChild(switchBtn);
        panel.append(status, actions);
        return { category: "experimental", status, switchBtn };
    }

    function isAllowedGitHubUrl(rawUrl) {
        try {
            const url = new URL(String(rawUrl || "").trim());
            if (url.protocol !== "https:") return false;
            const host = url.hostname.toLowerCase();
            if (host === "github.com") {
                return url.pathname.startsWith(`/${GITHUB_REPO}/`);
            }
            if (host === "api.github.com") {
                return url.pathname.startsWith(`/repos/${GITHUB_REPO}/`);
            }
            return host.endsWith(".githubusercontent.com");
        } catch {
            return false;
        }
    }

    function inferVersionFromNameOrUrl(text) {
        const s = String(text || "");
        const zipMatch = s.match(/notoz-([0-9]+(?:\.[0-9]+)*)\.zip/i);
        if (zipMatch) return zipMatch[1];
        const tagMatch = s.match(/\/v?([0-9]+\.[0-9]+(?:\.[0-9]+)*)\//i);
        if (tagMatch) return tagMatch[1];
        const anyMatch = s.match(/v?([0-9]+\.[0-9]+\.[0-9]+)/i);
        if (anyMatch) return anyMatch[1];
        return "";
    }

    function compareVersionsDesc(a, b) {
        const pa = String(a || "").replace(/^v/i, "").split(".").map((n) => Number(n) || 0);
        const pb = String(b || "").replace(/^v/i, "").split(".").map((n) => Number(n) || 0);
        const len = Math.max(pa.length, pb.length);
        for (let i = 0; i < len; i += 1) {
            const diff = (pb[i] || 0) - (pa[i] || 0);
            if (diff !== 0) return diff;
        }
        return String(b || "").localeCompare(String(a || ""));
    }

    async function fetchJsonFromGitHub(url) {
        if (!isAllowedGitHubUrl(url)) {
            throw new Error("Only Coding-Chandra/Project-Scorpio GitHub URLs are allowed.");
        }
        const http = window.Capacitor?.Plugins?.CapacitorHttp;
        if (http && typeof http.get === "function") {
            const res = await Promise.race([
                http.get({
                    url,
                    headers: {
                        Accept: "application/vnd.github.v3+json",
                        "User-Agent": "Project-Scorpio",
                        "Cache-Control": "no-cache",
                    },
                    connectTimeout: 7000,
                    readTimeout: 7000,
                }),
                new Promise((_, reject) =>
                    setTimeout(() => reject(new Error("GitHub request timed out.")), 8000),
                ),
            ]);
            if (res && res.status >= 200 && res.status < 300) {
                return typeof res.data === "string" ? JSON.parse(res.data) : res.data;
            }
            throw new Error(`GitHub returned HTTP ${res?.status || 0}.`);
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const res = await fetch(url, {
                headers: {
                    Accept: "application/vnd.github.v3+json",
                    "Cache-Control": "no-cache",
                },
                cache: "no-store",
                signal: controller.signal,
            });
            if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status}.`);
            return await res.json();
        } finally {
            clearTimeout(timer);
        }
    }

    function parseSha256Digest(raw) {
        const match = String(raw || "").trim().match(/^(?:sha256:)?([0-9a-f]{64})$/i);
        return match ? match[1].toLowerCase() : "";
    }

    async function sha256HexFromBuffer(buffer) {
        if (!window.crypto?.subtle) {
            throw new Error("SHA-256 hashing is unavailable on this WebView. Paste the SHA-256 checksum manually.");
        }
        const hashBuffer = await window.crypto.subtle.digest("SHA-256", buffer);
        const bytes = new Uint8Array(hashBuffer);
        let hex = "";
        for (let i = 0; i < bytes.length; i += 1) {
            hex += bytes[i].toString(16).padStart(2, "0");
        }
        return hex;
    }

    function base64ToArrayBuffer(b64) {
        const clean = String(b64 || "").replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
        const binary = atob(clean);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes.buffer;
    }

    async function resolveChecksumForUrl(url, version, status) {
        // 1. Try GitHub API asset.digest (instant, no zip download)
        try {
            const filename = String(url || "").split("?")[0].split("/").pop().toLowerCase();
            const otaData = await fetchJsonFromGitHub(`${GITHUB_API_BASE}/releases/tags/ota?t=${Date.now()}`);
            const assets = Array.isArray(otaData?.assets) ? otaData.assets : [];
            const match = assets.find(
                (a) => a?.browser_download_url === url || (a?.name || "").toLowerCase() === filename,
            );
            const digest = parseSha256Digest(match?.digest);
            if (digest) return digest;
        } catch (_) {}

        // 2. Fallback: download zip bytes once and compute SHA-256 locally
        if (status) status.textContent = `Computing SHA-256 checksum for v${version}…`;
        const http = window.Capacitor?.Plugins?.CapacitorHttp;
        if (http && typeof http.get === "function") {
            let res = await Promise.race([
                http.get({
                    url,
                    responseType: "arraybuffer",
                    headers: { "User-Agent": "Project-Scorpio" },
                    connectTimeout: 10000,
                    readTimeout: 30000,
                }),
                new Promise((_, reject) =>
                    setTimeout(() => reject(new Error("Checksum download timed out.")), 35000),
                ),
            ]);
            if (res && (res.status === 301 || res.status === 302 || res.status === 307 || res.status === 308)) {
                const loc = res.headers?.Location || res.headers?.location;
                if (loc && isAllowedGitHubUrl(loc)) {
                    res = await Promise.race([
                        http.get({
                            url: loc,
                            responseType: "arraybuffer",
                            headers: { "User-Agent": "Project-Scorpio" },
                            connectTimeout: 10000,
                            readTimeout: 30000,
                        }),
                        new Promise((_, reject) =>
                            setTimeout(() => reject(new Error("Checksum download timed out.")), 35000),
                        ),
                    ]);
                }
            }
            if (res && res.status >= 200 && res.status < 300 && res.data) {
                const buffer = typeof res.data === "string"
                    ? base64ToArrayBuffer(res.data)
                    : res.data;
                return await sha256HexFromBuffer(buffer);
            }
        }

        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error(`Could not download bundle to verify checksum (HTTP ${res.status}).`);
        const buffer = await res.arrayBuffer();
        return await sha256HexFromBuffer(buffer);
    }

    async function fetchGitHubBuildList() {
        const otaData = await fetchJsonFromGitHub(`${GITHUB_API_BASE}/releases/tags/ota?t=${Date.now()}`);
        const otaBuilds = [];

        if (Array.isArray(otaData?.assets)) {
            otaData.assets.forEach((asset) => {
                if (!asset?.name || !/\.zip$/i.test(asset.name) || !asset.browser_download_url) return;
                const version = inferVersionFromNameOrUrl(asset.name) || asset.name.replace(/\.zip$/i, "");
                otaBuilds.push({
                    type: "ota",
                    name: asset.name,
                    version,
                    size: asset.size || 0,
                    updatedAt: asset.updated_at || asset.created_at || "",
                    url: asset.browser_download_url,
                    checksum: parseSha256Digest(asset.digest),
                });
            });
            otaBuilds.sort((a, b) => compareVersionsDesc(a.version, b.version));
        }

        return otaBuilds;
    }

    async function resolveGitHubLink(rawUrl) {
        const trimmed = String(rawUrl || "").trim();
        if (!trimmed) throw new Error("Paste a GitHub OTA .zip or release tag URL.");
        if (!isAllowedGitHubUrl(trimmed)) {
            throw new Error("URL must be an HTTPS link from Coding-Chandra/Project-Scorpio on GitHub.");
        }
        const lower = trimmed.split("?")[0].toLowerCase();
        if (lower.endsWith(".zip")) {
            return {
                type: "ota",
                url: trimmed,
                version: inferVersionFromNameOrUrl(trimmed),
                name: trimmed.split("/").pop().split("?")[0],
                checksum: "",
            };
        }

        const tagMatch = trimmed.match(/\/releases\/tag\/([^/?#]+)/i);
        if (tagMatch) {
            const tag = decodeURIComponent(tagMatch[1]);
            const rel = await fetchJsonFromGitHub(`${GITHUB_API_BASE}/releases/tags/${encodeURIComponent(tag)}?t=${Date.now()}`);
            const assets = Array.isArray(rel?.assets) ? rel.assets : [];
            const zipAsset = assets.find((a) => /\.zip$/i.test(a?.name || "") && a.browser_download_url);
            if (zipAsset) {
                return {
                    type: "ota",
                    url: zipAsset.browser_download_url,
                    version: inferVersionFromNameOrUrl(zipAsset.name) || tag.replace(/^v/i, ""),
                    name: zipAsset.name,
                    checksum: parseSha256Digest(zipAsset.digest),
                };
            }
            throw new Error(`No OTA .zip asset found in release "${tag}".`);
        }

        throw new Error("Only OTA .zip links or GitHub /releases/tag/<tag> links containing a .zip are supported.");
    }

    async function installOtaBundleFromUrl({ url, version, checksum, status }) {
        assertEnabled();
        if (!isNativeRuntime()) {
            window.open(url, "_blank", "noopener");
            if (status) status.textContent = "Opened OTA zip download link in browser (in-app install is Android only).";
            return;
        }
        const updater = window.Capacitor?.Plugins?.CapacitorUpdater;
        if (!updater || typeof updater.download !== "function" || typeof updater.set !== "function") {
            throw new Error("CapacitorUpdater plugin is unavailable on this build.");
        }
        if (!isAllowedGitHubUrl(url)) {
            throw new Error("Blocked untrusted bundle URL.");
        }
        const cleanVer = String(version || inferVersionFromNameOrUrl(url) || `manual-${Date.now()}`).replace(/^v/i, "").trim();
        let resolvedChecksum = parseSha256Digest(checksum);
        if (!resolvedChecksum) {
            if (status) status.textContent = `Resolving SHA-256 checksum for v${cleanVer}…`;
            resolvedChecksum = await resolveChecksumForUrl(url, cleanVer, status);
        }
        if (!resolvedChecksum) {
            throw new Error("Could not determine SHA-256 checksum. Enter it manually in the checksum field.");
        }

        let listener = null;
        try {
            if (status) status.textContent = `Downloading v${cleanVer} (0%)…`;
            if (typeof updater.addListener === "function") {
                listener = await updater.addListener("download", (e) => {
                    const pct = Math.round(Number(e?.percent) || 0);
                    if (status) status.textContent = `Downloading v${cleanVer} (${pct}%)…`;
                });
            }
            const bundle = await updater.download({
                url,
                version: cleanVer,
                checksum: resolvedChecksum,
            });
            if (status) status.textContent = `Applying v${cleanVer} and restarting…`;

            const bridge = window.NotozNativeBridge;
            if (bridge && typeof bridge.scheduleAppRestart === "function") {
                bridge.scheduleAppRestart(500);
                try {
                    await updater.set(bundle);
                } catch (err) {
                    bridge.cancelScheduledRestart?.();
                    throw err;
                }
            } else {
                await updater.set(bundle);
            }
        } catch (err) {
            const msg = err?.message || err?.errorMessage || String(err || "OTA install failed.");
            throw new Error(msg && msg !== "[object Object]" ? msg : "OTA install failed.");
        } finally {
            if (listener && typeof listener.remove === "function") {
                listener.remove();
            }
        }
    }

    function confirmAndInstallBuild(item, status, checksumOverride = "") {
        const verLabel = item.version ? formatVersionLabel(item.version) : item.name;
        const effectiveChecksum = parseSha256Digest(checksumOverride) || parseSha256Digest(item.checksum);
        const rollbackNote = item.version && compareVersionsDesc(item.version, "2.8.22") > 0
            ? "\n\nNote: Builds older than v2.8.22 need Settings opened within 10s after restart or Capgo will auto-rollback."
            : "";
        const msg = `Download and switch to OTA bundle ${verLabel}?\n\nSource: ${item.name || item.url}\nThe app will restart immediately after download.${rollbackNote}`;

        const runInstall = () => {
            window.closeCustomModal?.();
            installOtaBundleFromUrl({
                url: item.url,
                version: item.version,
                checksum: effectiveChecksum,
                status,
            }).catch((err) => showError(err, status));
        };

        if (typeof window.openModal === "function") {
            window.openModal(
                `Install OTA ${verLabel}?`,
                msg,
                isNativeRuntime() ? "Install & Restart" : "Download",
                "var(--accent)",
                runInstall,
            );
        } else {
            runInstall();
        }
    }

    function createBuildsPage(target) {
        const panel = card(
            target,
            "Install previous OTA build",
            isNativeRuntime()
                ? "Install an earlier OTA (.zip) bundle directly from Coding-Chandra/Project-Scorpio on GitHub, or switch to an already-downloaded bundle on this device."
                : "Browse GitHub OTA bundles or paste a .zip release link to download earlier builds. In-app OTA switching is available on Android.",
        );

        const status = element("p", "developer-options-status");
        const form = element("div", "dev-builds-form");
        const urlInput = element("input", "dev-builds-input");
        urlInput.type = "url";
        urlInput.placeholder = "https://github.com/Coding-Chandra/Project-Scorpio/releases/...";
        urlInput.autocomplete = "off";
        urlInput.spellcheck = false;

        const metaRow = element("div", "dev-builds-meta-row");
        const verInput = element("input", "dev-builds-input");
        verInput.type = "text";
        verInput.placeholder = "Version (auto-detected)";
        verInput.autocomplete = "off";
        const checksumInput = element("input", "dev-builds-input");
        checksumInput.type = "text";
        checksumInput.placeholder = "SHA-256 checksum (optional)";
        checksumInput.autocomplete = "off";
        metaRow.append(verInput, checksumInput);

        const urlActions = element("div", "dev-tools-actions");
        const installLinkBtn = button("Install from GitHub link", async () => {
            try {
                assertEnabled();
                status.textContent = "Resolving GitHub link…";
                const resolved = await resolveGitHubLink(urlInput.value);
                if (verInput.value.trim()) resolved.version = verInput.value.trim();
                status.textContent = "";
                confirmAndInstallBuild(resolved, status, checksumInput.value);
            } catch (error) {
                showError(error, status);
            }
        });
        const loadBtn = button("Load GitHub builds", () => loadRemoteBuilds());
        urlActions.append(installLinkBtn, loadBtn);
        form.append(urlInput, metaRow, urlActions);

        const localHeader = element("h3", "dev-builds-section-title", "Downloaded on this device");
        const localList = element("div", "dev-builds-list");
        localHeader.hidden = !isNativeRuntime();
        localList.hidden = !isNativeRuntime();

        const remoteHeader = element("h3", "dev-builds-section-title", "GitHub builds");
        const remoteList = element("div", "dev-builds-list");

        async function loadLocalBundles() {
            if (!isNativeRuntime()) return;
            const updater = window.Capacitor?.Plugins?.CapacitorUpdater;
            if (!updater || typeof updater.list !== "function") {
                localList.replaceChildren(element("p", "dev-builds-empty", "Bundle listing unavailable on this APK."));
                return;
            }
            try {
                const [curRes, listRes] = await Promise.all([
                    updater.current?.().catch(() => null),
                    updater.list(),
                ]);
                const currentId = curRes?.bundle?.id || "";
                const bundles = Array.isArray(listRes?.bundles) ? listRes.bundles : [];
                if (!bundles.length) {
                    localList.replaceChildren(element("p", "dev-builds-empty", "No downloaded OTA bundles on this device."));
                    return;
                }
                const nodes = bundles.map((b) => {
                    const row = element("div", "dev-builds-row");
                    const info = element("div", "dev-builds-row-info");
                    const isCurrent = b.id === currentId;
                    info.append(
                        element("strong", "dev-builds-row-title", `${formatVersionLabel(b.version || b.id)}${isCurrent ? " (active)" : ""}`),
                        element("span", "dev-builds-row-meta", `Status: ${b.status || "unknown"} · ID: ${b.id || "-"}`),
                    );
                    row.append(info);
                    if (!isCurrent && b.id) {
                        row.append(button("Switch", () => {
                            const run = async () => {
                                window.closeCustomModal?.();
                                status.textContent = `Switching to ${formatVersionLabel(b.version || b.id)}…`;
                                const bridge = window.NotozNativeBridge;
                                if (bridge && typeof bridge.scheduleAppRestart === "function") {
                                    bridge.scheduleAppRestart(500);
                                    try {
                                        await updater.set({ id: b.id });
                                    } catch (err) {
                                        bridge.cancelScheduledRestart?.();
                                        showError(err, status);
                                    }
                                } else {
                                    await updater.set({ id: b.id });
                                }
                            };
                            if (typeof window.openModal === "function") {
                                window.openModal(
                                    `Switch to ${formatVersionLabel(b.version || b.id)}?`,
                                    "The app will restart using this stored bundle.",
                                    "Switch & Restart",
                                    "var(--accent)",
                                    () => run().catch((err) => showError(err, status)),
                                );
                            } else {
                                run().catch((err) => showError(err, status));
                            }
                        }));
                    }
                    return row;
                });
                localList.replaceChildren(...nodes);
            } catch (err) {
                localList.replaceChildren(element("p", "dev-builds-empty", err?.message || "Failed to list local bundles."));
            }
        }

        function createBuildRow(item) {
            const row = element("div", "dev-builds-row");
            const info = element("div", "dev-builds-row-info");
            const sizeText = item.size ? formatBytes(item.size) : "";
            const dateText = item.updatedAt ? formatDate(item.updatedAt) : "";
            const meta = [item.name, sizeText, dateText].filter(Boolean).join(" · ");
            info.append(
                element("strong", "dev-builds-row-title", `${item.type.toUpperCase()} · ${formatVersionLabel(item.version)}`),
                element("span", "dev-builds-row-meta", meta),
            );
            const actionLabel = isNativeRuntime() ? "Install" : "Download";
            row.append(info, button(actionLabel, () => confirmAndInstallBuild(item, status)));
            return row;
        }

        function appendGroupedBuilds(container, items) {
            if (!items.length) return;
            const yearMap = new Map();

            items.forEach((item) => {
                const parsed = item.updatedAt ? new Date(item.updatedAt) : null;
                const validDate = parsed && !Number.isNaN(parsed.getTime());
                const yearKey = validDate ? parsed.getFullYear() : -1;
                const yearLabel = validDate ? String(yearKey) : "Unknown Year";
                const monthKey = validDate ? parsed.getMonth() : -1;
                const monthLabel = validDate
                    ? parsed.toLocaleString("en-US", { month: "long" })
                    : "Unknown Month";

                if (!yearMap.has(yearKey)) {
                    yearMap.set(yearKey, { yearKey, yearLabel, count: 0, months: new Map() });
                }
                const yearGroup = yearMap.get(yearKey);
                yearGroup.count += 1;

                if (!yearGroup.months.has(monthKey)) {
                    yearGroup.months.set(monthKey, { monthKey, monthLabel, items: [] });
                }
                yearGroup.months.get(monthKey).items.push(item);
            });

            // Sort years ascending if user wants chronological, or descending (newest first) for quick rollback.
            // Newest year & newest month appear first and open by default.
            const sortedYears = Array.from(yearMap.values()).sort((a, b) => b.yearKey - a.yearKey);

            sortedYears.forEach((yearGroup, yearIdx) => {
                const yearDetails = document.createElement("details");
                yearDetails.className = "dev-builds-year";
                if (yearIdx === 0) yearDetails.open = true;

                const yearSummary = document.createElement("summary");
                yearSummary.className = "dev-builds-year-summary";
                const yearTitle = element("span", "dev-builds-accordion-title", yearGroup.yearLabel);
                const yearMeta = element("span", "dev-builds-accordion-meta", `${yearGroup.count} build${yearGroup.count === 1 ? "" : "s"}`);
                yearSummary.append(yearTitle, yearMeta);
                yearDetails.append(yearSummary);

                const monthsWrap = element("div", "dev-builds-months");
                const sortedMonths = Array.from(yearGroup.months.values()).sort((a, b) => b.monthKey - a.monthKey);

                sortedMonths.forEach((monthGroup, monthIdx) => {
                    const monthDetails = document.createElement("details");
                    monthDetails.className = "dev-builds-month";
                    if (yearIdx === 0 && monthIdx === 0) monthDetails.open = true;

                    const monthSummary = document.createElement("summary");
                    monthSummary.className = "dev-builds-month-summary";
                    const monthTitle = element("span", "dev-builds-accordion-title", monthGroup.monthLabel);
                    const monthMeta = element("span", "dev-builds-accordion-meta", String(monthGroup.items.length));
                    monthSummary.append(monthTitle, monthMeta);
                    monthDetails.append(monthSummary);

                    const rowsWrap = element("div", "dev-builds-month-rows");
                    monthGroup.items
                        .slice()
                        .sort((a, b) => compareVersionsDesc(a.version, b.version))
                        .forEach((item) => rowsWrap.append(createBuildRow(item)));

                    monthDetails.append(rowsWrap);
                    monthsWrap.append(monthDetails);
                });

                yearDetails.append(monthsWrap);
                container.append(yearDetails);
            });
        }

        async function loadRemoteBuilds() {
            try {
                assertEnabled();
                status.textContent = "Fetching OTA bundles from GitHub…";
                remoteList.replaceChildren();
                const otaBuilds = await fetchGitHubBuildList();
                if (!otaBuilds.length) {
                    remoteList.replaceChildren(element("p", "dev-builds-empty", "No OTA .zip bundles found on GitHub."));
                    status.textContent = "";
                    return;
                }
                appendGroupedBuilds(remoteList, otaBuilds);
                status.textContent = `Loaded ${otaBuilds.length} OTA bundle${otaBuilds.length === 1 ? "" : "s"}.`;
            } catch (error) {
                showError(error, status);
            }
        }

        panel.append(form, status, localHeader, localList, remoteHeader, remoteList);
        loadLocalBundles();
        return { category: "builds", status, loadLocalBundles, loadRemoteBuilds };
    }

    function createExportPage(target) {
        const isNative = isNativeRuntime();
        const panel = card(
            target,
            "Diagnostic report",
            isNative
                ? "Export environment, sync and storage status with recent logs to Downloads/Notoz and mail it to webgdev25@gmail.com. Review the report before sending; log messages may contain sensitive text."
                : "Export environment, sync and storage status with recent logs. Review the report before sharing; log messages may contain sensitive text.",
        );
        const status = element("p", "developer-options-status");
        panel.append(
            status,
            button(
                isNative ? "Export & mail diagnostic report" : "Export diagnostic report",
                () => exportReport(status),
            ),
        );
        return { category: "export", status };
    }

    function categoryFor(pageName) {
        return pageName.replace(/^(developer-|dev-)/, "");
    }

    function createView(pageName, target) {
        switch (categoryFor(pageName)) {
            case "sync":
                return createSyncPage(target);
            case "storage":
                return createStoragePage(target);
            case "environment":
                return createEnvironmentPage(target);
            case "performance":
                return createPerformancePage(target);
            case "experimental":
                return createExperimentalPage(target);
            case "builds":
                return createBuildsPage(target);
            case "export":
                return createExportPage(target);
            default:
                throw new Error(`Unknown Dev Tools page: ${pageName}`);
        }
    }

    async function getEnvironmentStatus() {
        let auth = "Unavailable";
        if (typeof window.checkDeveloperToolsAuth === "function") {
            auth = await window.checkDeveloperToolsAuth();
        }
        let serviceWorker = "Not supported";
        if ("serviceWorker" in navigator) {
            try {
                const registration = await navigator.serviceWorker.getRegistration();
                serviceWorker = !registration
                    ? "Not registered"
                    : navigator.serviceWorker.controller
                      ? "Registered & controlling"
                      : "Registered, not controlling";
            } catch {
                serviceWorker = "Check failed";
            }
        }
        return { auth, serviceWorker };
    }

    async function refresh() {
        assertEnabled();
        if (appVersion === "Unknown" || (isNativeRuntime() && !nativeApkVersion)) {
            await loadVersion();
        }
        const user = await getCurrentUser();
        const storage = user?.id
            ? await readStorage(user.id)
            : { notes: [], queue: [], lastAttempt: null, lastSuccess: null };
        const [estimate, environment] = await Promise.all([
            getStorageEstimate(),
            getEnvironmentStatus(),
        ]);
        const pendingCount = storage.notes.filter(
            (note) => note.synced === false || note.offline === true,
        ).length;
        const failedCount = storage.queue.filter(
            (item) => (item.retries || 0) >= (item.maxRetries || 3),
        ).length;

        views.forEach((view) => {
            if (view.category === "sync") {
                view.connection.textContent = navigator.onLine ? "Online" : "Offline";
                view.queued.textContent = String(storage.queue.length);
                view.failed.textContent = String(failedCount);
                view.pending.textContent = String(pendingCount);
                view.lastAttempt.textContent = formatDate(storage.lastAttempt);
                view.lastSuccess.textContent = formatDate(storage.lastSuccess);
                view.status.textContent = user?.id ? "" : "Sign in to inspect this account's sync queue.";
            } else if (view.category === "storage") {
                view.notes.textContent = String(storage.notes.length);
                view.pending.textContent = String(pendingCount);
                view.queue.textContent = String(storage.queue.length);
                view.usage.textContent = estimate?.usage != null
                    ? `${(estimate.usage / 1024 / 1024).toFixed(1)} MB used`
                    : "Not available";
                view.status.textContent = user?.id ? "" : "Sign in to inspect this account's local notes.";
            } else if (view.category === "environment") {
                const isNative = isNativeRuntime();
                const versionLabelEl = view.version.previousElementSibling;
                if (versionLabelEl) {
                    versionLabelEl.textContent = isNative ? "OTA app version" : "App version";
                }
                view.version.textContent = formatVersionLabel(appVersion);
                if (view.apkVersion) {
                    const apkRow = view.apkVersion.closest(".dev-tools-metric");
                    if (apkRow) apkRow.hidden = !isNative;
                    view.apkVersion.textContent = nativeApkVersion || "Unavailable";
                } else if (isNative) {
                    const apkEl = metric(view.version.closest(".dev-tools-metrics"), "APK version", nativeApkVersion || "Unavailable");
                    const versionRow = view.version.closest(".dev-tools-metric");
                    if (versionRow?.parentElement && apkEl?.parentElement) {
                        versionRow.after(apkEl.parentElement);
                    }
                    view.apkVersion = apkEl;
                }
                if (view.browser) {
                    const browserRow = view.browser.closest(".dev-tools-metric");
                    if (browserRow) browserRow.hidden = isNative;
                    if (!isNative) view.browser.textContent = navigator.userAgent || "Unknown";
                }
                view.platform.textContent = navigator.platform || "Unknown";
                view.network.textContent = navigator.onLine ? "Online" : "Offline";
                view.auth.textContent = environment.auth;
                view.serviceWorker.textContent = environment.serviceWorker;
                view.status.textContent = "";
            } else if (view.category === "experimental") {
                const ui = document.documentElement.getAttribute("data-ui") || "ios";
                const unlocked = Boolean(window.isGlisseIosEnabled?.());
                const engine = window.getLiquidGlassEngine ? window.getLiquidGlassEngine() : "og";
                if (ui !== "ios") {
                    view.status.textContent = `Current UI theme is "${ui}". Switch UI theme to iOS to preview Glisse iOS 26 Liquid Glass.`;
                    if (view.switchBtn) view.switchBtn.hidden = false;
                } else if (!unlocked) {
                    view.status.textContent = "iOS theme is active (Classic mode). Enable the toggle above to unlock Glisse in Theme → Liquid Glass.";
                    if (view.switchBtn) view.switchBtn.hidden = true;
                } else {
                    view.status.textContent = engine === "og"
                        ? "Glisse unlocked in Theme → Liquid Glass. Currently using OG Notoz (In-house researched, Light)."
                        : "Glisse iOS 26 Liquid Glass is active across iOS buttons, search bars, menus, sheets, and dialogs.";
                    if (view.switchBtn) view.switchBtn.hidden = true;
                }
            }
        });
    }

    function redactReportText(value) {
        return String(value)
            .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [redacted]")
            .replace(
                /((?:password|token|secret|authorization|api[_-]?key|master[_-]?key)\s*[:=]\s*)["']?[^,\s}"']+/gi,
                "$1[redacted]",
            );
    }

    function formatBytes(bytes) {
        const n = Number(bytes);
        if (!Number.isFinite(n) || n < 0) return "Unknown";
        if (n < 1024) return `${n} B`;
        const units = ["KB", "MB", "GB"];
        let val = n / 1024;
        let idx = 0;
        while (val >= 1024 && idx < units.length - 1) {
            val /= 1024;
            idx++;
        }
        return `${val.toFixed(1)} ${units[idx]}`;
    }

    async function exportReport(status) {
        try {
            assertEnabled();
            await refresh();
            const user = await getCurrentUser();
            const storage = user?.id
                ? await readStorage(user.id)
                : { notes: [], queue: [], lastAttempt: null, lastSuccess: null };
            const estimate = await getStorageEstimate();
            const report = {
                generatedAt: new Date().toISOString(),
                appVersion,
                ...(nativeApkVersion ? { apkVersion: nativeApkVersion } : {}),
                environment: {
                    native: isNativeRuntime(),
                    platform: navigator.platform || "Unknown",
                    ...(isNativeRuntime() ? {} : { userAgent: navigator.userAgent || "Unknown" }),
                    language: navigator.language || "Unknown",
                    online: navigator.onLine,
                    serviceWorkerSupported: "serviceWorker" in navigator,
                },
                sync: {
                    queuedOperations: storage.queue.length,
                    failedOperations: storage.queue.filter(
                        (item) => (item.retries || 0) >= (item.maxRetries || 3),
                    ).length,
                    unsyncedNotes: storage.notes.filter(
                        (note) => note.synced === false || note.offline === true,
                    ).length,
                    lastAttempt: storage.lastAttempt,
                    lastSuccess: storage.lastSuccess,
                },
                storage: {
                    localNotes: storage.notes.length,
                    estimatedBytes: estimate?.usage ?? null,
                    quotaBytes: estimate?.quota ?? null,
                },
                logs: (window.getDeveloperLogEntries?.() || []).slice(-100).map((entry) => ({
                    timestamp: entry.timestamp,
                    level: entry.level,
                    page: entry.page,
                    source: entry.source,
                    message: redactReportText(entry.message),
                })),
            };
            const jsonText = JSON.stringify(report, null, 2);
            const filename = `notoz-diagnostic-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;

            if (isNativeRuntime() && typeof window.NotozNativeBridge?.sendDiagnosticEmail === "function") {
                const uiMode = document.documentElement.getAttribute("data-ui") || "default";
                const themeMode = document.documentElement.getAttribute("data-theme") || "auto";
                const glisseEnabled = document.documentElement.getAttribute("data-ios-glisse") === "true";
                const subject = `[Notoz Android Diagnostic] v${appVersion}${nativeApkVersion ? ` (APK ${nativeApkVersion})` : ""} - ${report.generatedAt.slice(0, 10)}`;
                const body = [
                    "Notoz Android Diagnostic Report",
                    "===============================",
                    `Generated: ${report.generatedAt}`,
                    `App Version: v${appVersion}`,
                    ...(nativeApkVersion ? [`APK Version: ${nativeApkVersion}`] : []),
                    `Platform: ${report.environment.platform}`,
                    `Language: ${report.environment.language}`,
                    `Network: ${report.environment.online ? "Online" : "Offline"}`,
                    `UI / Theme: ${uiMode} / ${themeMode}${uiMode === "ios" ? ` (Glisse: ${glisseEnabled ? "On" : "Off"})` : ""}`,
                    "",
                    "Sync & Storage Summary:",
                    `- Local Notes: ${report.storage.localNotes}`,
                    `- Unsynced Notes: ${report.sync.unsyncedNotes}`,
                    `- Queued Ops: ${report.sync.queuedOperations} (Failed: ${report.sync.failedOperations})`,
                    `- Last Sync Attempt: ${report.sync.lastAttempt || "Never"}`,
                    `- Last Sync Success: ${report.sync.lastSuccess || "Never"}`,
                    `- Storage Usage: ${report.storage.estimatedBytes != null ? formatBytes(report.storage.estimatedBytes) : "Unknown"}`,
                    `- Log Entries Attached: ${report.logs.length}`,
                    "",
                    `Attached File: ${filename} (also saved to Downloads/Notoz/${filename})`,
                    "",
                    "Issue Description (optional):",
                    "(Write any steps to reproduce here)",
                ].join("\n");

                const ok = window.NotozNativeBridge.sendDiagnosticEmail(
                    "webgdev25@gmail.com",
                    subject,
                    body,
                    filename,
                    jsonText,
                );
                if (!ok) {
                    throw new Error("Could not export or open email composer for diagnostic report.");
                }
                if (status) status.textContent = "Diagnostic report exported and mail composer opened for webgdev25@gmail.com.";
                return;
            }

            const blob = new Blob([jsonText], {
                type: "application/json",
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = filename;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            if (status) status.textContent = "Diagnostic report exported.";
        } catch (error) {
            showError(error, status);
        }
    }

    async function loadVersion() {
        try {
            const response = await fetch("../version.json", { cache: "no-store" });
            if (!response.ok) throw new Error(`Version file returned HTTP ${response.status}`);
            const data = await response.json();
            appVersion = data.version || "Unknown";
        } catch (error) {
            console.warn("[Dev Tools] Could not read app version:", error);
        }

        const plugins = window.Capacitor?.Plugins || {};
        if (isNativeRuntime()) {
            try {
                const updater = plugins.CapacitorUpdater;
                if (updater && typeof updater.current === "function") {
                    const current = await updater.current();
                    const otaVer = current?.bundle?.version;
                    if (otaVer && otaVer !== "builtin") {
                        appVersion = otaVer;
                    }
                }
            } catch (_) {}

            try {
                const appPlugin = plugins.App;
                if (appPlugin && typeof appPlugin.getInfo === "function") {
                    const info = await appPlugin.getInfo();
                    if (info?.version) {
                        const baseVer = formatVersionLabel(info.version);
                        nativeApkVersion = info.build ? `${baseVer} (build ${info.build})` : baseVer;
                    }
                }
            } catch (error) {
                console.warn("[Dev Tools] Could not read native APK version:", error);
            }
        }
    }

    window.refreshDeveloperTools = function () {
        return refresh().catch((error) => {
            showError(error);
            throw error;
        });
    };

    window.mountDeveloperTools = function (pageName, target) {
        if (!target) throw new Error("Dev Tools page target was not found.");
        if (!views.has(target)) {
            views.set(target, createView(pageName, target));
        }
        loadVersion().then(refresh).catch((error) => showError(error));
    };
})();
