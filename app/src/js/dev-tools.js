(function () {
    "use strict";

    const DB_NAME = "notozApp";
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

        const otherPanel = element("section", "settings-group dev-tools-card");
        otherPanel.append(
            element("h2", "dev-tools-card-title", "Other"),
            element("p", "dev-tools-card-description", "Experimental mobile navigation & quick-jump gestures."),
        );
        target.appendChild(otherPanel);
        const EXP_NAV_OPTIONS = [
            {
                key: "notozApp_exp_folder_switcher",
                title: "Quick Folder Switcher",
                hint: "Tap the folder title pill on mobile to jump directly to any folder.",
            },
            {
                key: "notozApp_exp_quick_jump",
                title: "Quick-Jump Sheet",
                hint: "Long-press the Universal Bottom Nav Bar on mobile to open recent notes & folders.",
            },
            {
                key: "notozApp_exp_uni_nav",
                title: "Universal Bottom Nav Bar",
                hint: "Persistent bottom navigation bar for Folders, Notes, and Settings on mobile.",
            },
        ];
        const otherToggles = [];
        EXP_NAV_OPTIONS.forEach(({ key, title, hint }) => {
            const entryRow = element("div", "row developer-subpage-entry");
            const textWrap = element("div");
            const labelSpan = element("span", isMobile ? "" : "label", title);
            const hintP = element("p", "developer-setting-hint", hint);
            textWrap.append(labelSpan, hintP);

            const toggleBtn = document.createElement("button");
            toggleBtn.type = "button";
            toggleBtn.className = "notifToggle";
            toggleBtn.setAttribute("role", "switch");
            toggleBtn.setAttribute("aria-label", title);
            const thumb = element("span", "notifThumb");
            toggleBtn.appendChild(thumb);

            const syncToggle = () => {
                const on = localStorage.getItem(key) === "true";
                toggleBtn.setAttribute("aria-checked", String(on));
                toggleBtn.setAttribute("data-checked", String(on));
                toggleBtn.classList.toggle("active", on);
            };
            syncToggle();

            toggleBtn.addEventListener("click", (event) => {
                event.stopPropagation();
                const next = localStorage.getItem(key) !== "true";
                try {
                    localStorage.setItem(key, String(next));
                } catch (_) {}
                window.dispatchEvent(new CustomEvent("notoz-exp-nav-changed", { detail: { key, enabled: next } }));
                if (window.parent && window.parent !== window) {
                    try {
                        window.parent.postMessage({ type: "SET_EXP_MOBILE_NAV", key, enabled: next }, window.location.origin);
                    } catch (_) {}
                }
                window.refreshDeveloperTools?.();
            });

            entryRow.append(textWrap, toggleBtn);
            otherPanel.appendChild(entryRow);
            otherToggles.push(syncToggle);
        });

        return { category: "experimental", status, switchBtn, otherToggles };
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
                if (Array.isArray(view.otherToggles)) {
                    view.otherToggles.forEach((syncFn) => syncFn());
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
