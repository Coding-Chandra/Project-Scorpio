/**
 * On-Screen QA Toolkit
 * Floating, draggable, collapsible overlay on the main app AND settings.html
 * for testing views, navigation bars, themes, pop-ups, performance flags,
 * layout/overflow checks, and localStorage/cache state live.
 * Enabled via Settings -> Dev Tools -> On-Screen QA Toolkit (notozApp_onscreen_toolkit).
 */
(function () {
    'use strict';

    if (window.self !== window.top) return;

    const ENABLED_KEY = 'notozApp_onscreen_toolkit';
    const FAB_ID = 'notozQaToolkitFab';
    const PANEL_ID = 'notozQaToolkitPanel';
    const STYLE_ID = 'notozQaToolkitStyles';

    let activeTab = 'nav';
    let fpsRaf = null;
    let fpsFrames = 0;
    let fpsLast = performance.now();
    let currentFps = '--';
    let outlineMode = false;
    let inspectMode = false;
    let inspectCleanup = null;
    const fpsState = { fps: '--', worstMs: 0, drops: 0, memMb: '--' };
    let lastMemSampleAt = 0;
    let memSampling = false;

    function sampleUaMemory() {
        const now = Date.now();
        if (memSampling || now - lastMemSampleAt < 2500) return;
        lastMemSampleAt = now;
        if (typeof performance !== 'undefined' && typeof performance.measureUserAgentSpecificMemory === 'function' && window.crossOriginIsolated) {
            memSampling = true;
            performance.measureUserAgentSpecificMemory().then((res) => {
                if (typeof res?.bytes === 'number') {
                    fpsState.memMb = `${Math.round(res.bytes / (1024 * 1024))}MB`;
                }
            }).catch(() => {
                const used = performance?.memory?.usedJSHeapSize;
                if (typeof used === 'number') fpsState.memMb = `${Math.round(used / (1024 * 1024))}MB`;
            }).finally(() => {
                memSampling = false;
            });
        } else if (typeof performance !== 'undefined' && performance.memory?.usedJSHeapSize != null) {
            fpsState.memMb = `${Math.round(performance.memory.usedJSHeapSize / (1024 * 1024))}MB`;
        } else {
            fpsState.memMb = 'N/A';
        }
    }
    let animSlowRate = 1;
    let animPaused = false;
    let layoutBoundsOn = false;
    const origElAnimate = Element.prototype.animate;

    function setGlobalAnimRate(rate) {
        animSlowRate = rate;
        if (typeof document.getAnimations === 'function') {
            document.getAnimations().forEach((a) => {
                try { a.playbackRate = rate; } catch (_) {}
            });
        }
        if (rate !== 1 && Element.prototype.animate === origElAnimate) {
            Element.prototype.animate = function (...args) {
                const anim = origElAnimate.apply(this, args);
                try { if (animSlowRate !== 1) anim.playbackRate = animSlowRate; } catch (_) {}
                return anim;
            };
        } else if (rate === 1 && Element.prototype.animate !== origElAnimate) {
            Element.prototype.animate = origElAnimate;
        }
    }

    const isSettingsPage = () => /\/settings\.html$/i.test(window.location.pathname);

    function isToolkitEnabled() {
        try {
            return localStorage.getItem(ENABLED_KEY) === 'true';
        } catch (_) {
            return false;
        }
    }

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            html.qa-layout-bounds * {
                outline: 1px solid rgba(255, 80, 80, 0.28) !important;
            }
            #${FAB_ID} {
                position: fixed;
                right: 14px;
                bottom: 136px;
                z-index: 10040;
                height: 32px;
                padding: 0 11px;
                border-radius: 999px;
                border: 1px solid var(--sep, rgba(128, 128, 128, 0.28));
                background: color-mix(in srgb, var(--bg-secondary, #1c1c1e) 86%, transparent);
                color: var(--text-main, #ffffff);
                font-size: 11px;
                font-weight: 700;
                letter-spacing: 0.03em;
                display: inline-flex;
                align-items: center;
                gap: 5px;
                box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
                backdrop-filter: blur(14px);
                -webkit-backdrop-filter: blur(14px);
                cursor: grab;
                user-select: none;
                touch-action: none;
                white-space: nowrap;
                font-family: inherit;
                transition: transform 0.24s cubic-bezier(0.22, 1.2, 0.36, 1), opacity 0.2s ease, box-shadow 0.22s ease;
            }
            #${FAB_ID}:hover { transform: scale(1.04); }
            #${FAB_ID}:active { cursor: grabbing; transform: scale(0.94); }
            #${PANEL_ID} {
                position: fixed;
                left: 50%;
                bottom: 80px;
                transform: translateX(-50%);
                width: min(326px, calc(100vw - 16px));
                max-height: 40svh;
                z-index: 10041;
                border-radius: 18px;
                background: color-mix(in srgb, var(--bg-secondary, #1c1c1e) 94%, transparent);
                color: var(--text-main, #ffffff);
                border: 1px solid var(--sep, rgba(128, 128, 128, 0.25));
                box-shadow:
                    inset 0 1px 0 rgba(255, 255, 255, 0.28),
                    0 20px 50px rgba(0, 0, 0, 0.42);
                backdrop-filter: blur(24px) saturate(165%);
                -webkit-backdrop-filter: blur(24px) saturate(165%);
                display: flex;
                flex-direction: column;
                overflow: hidden;
                opacity: 0;
                pointer-events: none;
                will-change: transform, opacity, border-radius;
                transform-origin: center center;
                font-family: inherit;
            }
            #${PANEL_ID}::before {
                content: '';
                position: absolute;
                inset: -30%;
                pointer-events: none;
                background: radial-gradient(circle at var(--qa-lx, 50%) var(--qa-ly, 25%), rgba(255, 255, 255, 0.14), transparent 55%);
                transition: opacity 0.2s ease;
                z-index: 0;
            }
            #${PANEL_ID} > * {
                position: relative;
                z-index: 1;
            }
            #${PANEL_ID}.open {
                opacity: 1;
                pointer-events: auto;
            }
            #${PANEL_ID}.qa-dragged {
                transform: none;
            }
            #${PANEL_ID}.qa-mini {
                width: calc(100vw - 16px);
                max-width: 440px;
                max-height: none;
                border-radius: 16px;
            }
            #${PANEL_ID}.qa-mini .qa-tabs,
            #${PANEL_ID}.qa-mini .qa-status {
                display: none;
            }
            #${PANEL_ID}.qa-mini .qa-body {
                display: flex;
                flex-wrap: nowrap;
                overflow-x: auto;
                overflow-y: hidden;
                gap: 6px;
                padding: 7px 9px;
                scrollbar-width: none;
            }
            #${PANEL_ID}.qa-mini .qa-body::-webkit-scrollbar { display: none; }
            #${PANEL_ID}.qa-mini .qa-btn {
                flex: 0 0 auto;
                padding: 6px 10px;
            }
            #${PANEL_ID}.qa-mini .qa-stat-box,
            #${PANEL_ID}.qa-mini .qa-input,
            #${PANEL_ID}.qa-mini .qa-ls-list {
                display: none;
            }
            #${PANEL_ID}[hidden], #${FAB_ID}[hidden] { display: none; }

            /* MD3E theme alignment */
            html[data-ui="md3e"] #${FAB_ID},
            html[data-ui="md3e"] #${PANEL_ID} {
                background: color-mix(in srgb, rgb(var(--md-seed, 103, 80, 164)) 14%, var(--bg-secondary, #1c1b1f));
                border-color: color-mix(in srgb, rgb(var(--md-seed, 103, 80, 164)) 28%, transparent);
                font-family: "Google Sans", "Inter", system-ui, sans-serif;
            }
            html[data-ui="md3e"] #${PANEL_ID} { border-radius: 28px; }

            /* Nothing OS theme alignment */
            html[data-ui="nothing"] #${FAB_ID},
            html[data-ui="nothing"] #${PANEL_ID} {
                border-style: dashed;
                border-color: var(--sep, rgba(128, 128, 128, 0.35));
            }
            html[data-ui="nothing"] .qa-head {
                font-family: "NType82", "Space Mono", ui-monospace, monospace;
                letter-spacing: 0.04em;
            }

            /* Glisse iOS alignment */
            html[data-ui="ios"][data-ios-glisse="true"] #${FAB_ID},
            html[data-ui="ios"][data-ios-glisse="true"] #${PANEL_ID} {
                background: color-mix(in srgb, var(--bg-secondary, #1c1c1e) 68%, transparent);
                backdrop-filter: blur(26px) saturate(180%);
                -webkit-backdrop-filter: blur(26px) saturate(180%);
                box-shadow:
                    inset 0 1px 0 rgba(255, 255, 255, 0.24),
                    0 24px 60px rgba(0, 0, 0, 0.38);
            }

            .qa-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 6px;
                padding: 8px 12px;
                border-bottom: 1px solid var(--sep, rgba(128, 128, 128, 0.18));
                font-size: 12px;
                font-weight: 700;
                cursor: grab;
                user-select: none;
                touch-action: none;
            }
            .qa-head:active { cursor: grabbing; }
            .qa-meta {
                font-size: 10.5px;
                font-weight: 600;
                color: var(--text-dim, #8e8e93);
                font-variant-numeric: slashed-zero;
                white-space: nowrap;
            }
            .qa-close {
                border: 0;
                background: color-mix(in srgb, var(--text-main, #ffffff) 12%, transparent);
                color: var(--text-main, #ffffff);
                border-radius: 999px;
                padding: 3px 9px;
                font-size: 11px;
                font-weight: 600;
                cursor: pointer;
                white-space: nowrap;
                font-family: inherit;
                transition: transform 0.22s cubic-bezier(0.22, 1.2, 0.36, 1), background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease;
            }
            .qa-tab:active { transform: scale(0.93); }
            .qa-tabs {
                display: flex;
                gap: 5px;
                padding: 6px 10px;
                border-bottom: 1px solid var(--sep, rgba(128, 128, 128, 0.14));
                overflow-x: auto;
                scrollbar-width: none;
            }
            .qa-tabs::-webkit-scrollbar { display: none; }
            .qa-tab {
                border: 1px solid var(--sep, rgba(128, 128, 128, 0.24));
                background: transparent;
                color: var(--text-dim, #8e8e93);
                border-radius: 999px;
                padding: 4px 9px;
                font-size: 11px;
                font-weight: 600;
                cursor: pointer;
                white-space: nowrap;
                font-family: inherit;
                transition: transform 0.22s cubic-bezier(0.22, 1.2, 0.36, 1), background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease;
            }
            .qa-tab:active { transform: scale(0.93); }
            .qa-tab.active {
                background: var(--accent, #0a84ff);
                border-color: var(--accent, #0a84ff);
                color: #ffffff;
            }
            html[data-ui="nothing"] .qa-tab.active {
                background: #d71921;
                border-color: #d71921;
            }
            .qa-body {
                padding: 7px 9px;
                overflow-y: auto;
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 5px;
            }
            .qa-span-2 { grid-column: 1 / -1; }
            .qa-btn {
                border: 1px solid var(--sep, rgba(128, 128, 128, 0.22));
                background: color-mix(in srgb, var(--text-main, #ffffff) 6%, transparent);
                color: var(--text-main, #ffffff);
                border-radius: 10px;
                padding: 6px 8px;
                font-size: 10.5px;
                font-weight: 600;
                text-align: left;
                cursor: pointer;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 6px;
                font-family: inherit;
                transition: transform 0.22s cubic-bezier(0.22, 1.2, 0.36, 1), background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease;
            }
            .qa-btn:active { transform: scale(0.95); }
            .qa-close { transition: transform 0.2s cubic-bezier(0.22, 1.2, 0.36, 1), background-color 0.18s ease; }
            .qa-close:active { transform: scale(0.92); }
            html[data-ui="md3e"] .qa-btn { border-radius: 999px; padding: 9px 13px; }
            .qa-btn.on {
                border-color: var(--accent, #30d158);
                background: color-mix(in srgb, var(--accent, #30d158) 18%, transparent);
                color: var(--accent, #30d158);
            }
            .qa-btn.warn {
                border-color: rgba(255, 159, 10, 0.55);
                color: #ff9f0a;
            }
            .qa-stat-box {
                padding: 8px 10px;
                border-radius: 12px;
                background: color-mix(in srgb, var(--text-main, #ffffff) 5%, transparent);
                border: 1px solid var(--sep, rgba(128, 128, 128, 0.18));
                font-size: 11.5px;
                line-height: 1.45;
                color: var(--text-main, #ffffff);
                font-variant-numeric: slashed-zero;
            }
            .qa-input {
                width: 100%;
                box-sizing: border-box;
                padding: 8px 10px;
                border-radius: 10px;
                border: 1px solid var(--sep, rgba(128, 128, 128, 0.24));
                background: color-mix(in srgb, var(--text-main, #ffffff) 7%, transparent);
                color: var(--text-main, #ffffff);
                font-size: 12px;
                font-family: inherit;
            }
            .qa-ls-list {
                display: flex;
                flex-direction: column;
                gap: 6px;
                max-height: 180px;
                overflow-y: auto;
            }
            .qa-ls-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                padding: 6px 8px;
                border-radius: 10px;
                background: color-mix(in srgb, var(--text-main, #ffffff) 5%, transparent);
                border: 1px solid var(--sep, rgba(128, 128, 128, 0.18));
                font-size: 11px;
                font-family: monospace;
            }
            .qa-ls-info { min-width: 0; flex: 1; }
            .qa-ls-k {
                font-weight: 700;
                color: var(--text-main, #ffffff);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .qa-ls-v {
                color: var(--text-dim, #8e8e93);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .qa-status {
                padding: 7px 14px;
                font-size: 11px;
                color: var(--text-dim, #8e8e93);
                border-top: 1px solid var(--sep, rgba(128, 128, 128, 0.14));
                font-variant-numeric: slashed-zero;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            html.qa-layout-outlines * {
                outline: 1px solid rgba(56, 189, 248, 0.32) !important;
            }
        `;
        document.head.appendChild(style);
    }

    function toggleBoolKey(key, defaultOn = false) {
        const cur = defaultOn ? localStorage.getItem(key) !== 'false' : localStorage.getItem(key) === 'true';
        const next = !cur;
        localStorage.setItem(key, String(next));
        window.dispatchEvent(new StorageEvent('storage', { key, newValue: String(next) }));
        return next;
    }

    function isBoolOn(key, defaultOn = false) {
        const raw = localStorage.getItem(key);
        return defaultOn ? raw !== 'false' : raw === 'true';
    }

    function setStatus(text) {
        const el = document.querySelector(`#${PANEL_ID} .qa-status`);
        if (el) el.textContent = text;
    }

    function syncThemeOnPage() {
        window.GlisseIOS?.sync?.();
        window.app?.syncUniNavBar?.();
        window.syncThemeToFrames?.();
        window.refreshDeveloperTools?.();
    }

    function renderBody() {
        const body = document.querySelector(`#${PANEL_ID} .qa-body`);
        const meta = document.querySelector(`#${PANEL_ID} .qa-meta`);
        if (!body) return;
        if (meta) {
            const ui = document.documentElement.getAttribute('data-ui') || 'ios';
            const th = document.documentElement.getAttribute('data-theme') || 'dark';
            meta.textContent = `${ui}/${th} · ${currentFps} fps · ${window.innerWidth}×${window.innerHeight}`;
        }

        const addBtn = (label, onClick, opts = {}) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `qa-btn${opts.active ? ' on' : ''}${opts.warn ? ' warn' : ''}${opts.span2 ? ' qa-span-2' : ''}`;
            b.textContent = label;
            b.addEventListener('click', () => {
                onClick();
                renderBody();
            });
            body.appendChild(b);
        };

        body.innerHTML = '';

        if (activeTab === 'nav') {
            if (isSettingsPage()) {
                addBtn('Back to Main App', () => { window.location.href = './index.html'; });
                addBtn('Open User Guide', () => { window.openPortal ? window.openPortal('./src/pages/guide.html') : (window.location.href = './src/pages/guide.html'); });
                addBtn('Sec: Navigation', () => { window.openMobileSettingsPage?.('navigation'); window.openDesktopSettingsSection?.('navigation'); setStatus('Opened Navigation & Motion'); });
                addBtn('Sec: Accessibility', () => { window.openMobileSettingsPage?.('accessibility'); window.openDesktopSettingsSection?.('accessibility'); setStatus('Opened Accessibility'); });
                addBtn('Sec: Dev Tools', () => { window.openMobileSettingsPage?.('developer-options'); window.openDesktopSettingsSection?.('developer-options'); setStatus('Opened Dev Tools'); });
                addBtn('Sec: Appearance', () => { window.openPortal ? window.openPortal('./src/pages/theme.html') : (window.location.href = './src/pages/theme.html'); });
            } else {
                addBtn('View: Folders', () => { window.app?.goToMobileView?.('folders'); setStatus('Switched to Folders'); });
                addBtn('View: Notes', () => { window.app?.goToMobileView?.('notes'); setStatus('Switched to Notes'); });
                addBtn('View: Editor', () => { window.app?.goToMobileView?.('editor'); setStatus('Switched to Editor'); });
                addBtn('Open Settings', () => { window.navigateToSettings ? window.navigateToSettings() : (window.location.href = './settings.html'); });
                addBtn('Open User Guide', () => { window.location.href = './src/pages/guide.html'; });
                addBtn('New Note', () => { window.app?.createNewNote?.(); setStatus('Created new note'); });
                addBtn('New Folder', () => { window.app?.createNewFolder?.(); setStatus('Opened New Folder flow'); });
                addBtn('Toggle Multi-Select', () => { window.app?.toggleMultiSelect?.(); setStatus('Toggled Multi-Select'); });
                addBtn('Toggle Uni Collapse', () => {
                    document.body.classList.toggle('exp-uni-nav-collapsed');
                    setStatus('Toggled Uni Nav collapsed state');
                });
            }
            addBtn(`Uni Nav: ${isBoolOn('notozApp_exp_uni_nav', true) ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_exp_uni_nav', true);
                window.app?.syncUniNavBar?.();
                setStatus(`Uni Nav ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_exp_uni_nav', true) });
            addBtn(`Quick Folder: ${isBoolOn('notozApp_exp_folder_switcher') ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_exp_folder_switcher');
                setStatus(`Quick Folder ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_exp_folder_switcher') });
            addBtn(`Quick-Jump: ${isBoolOn('notozApp_exp_quick_jump') ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_exp_quick_jump');
                setStatus(`Quick-Jump ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_exp_quick_jump') });
        } else if (activeTab === 'theme') {
            const curUi = document.documentElement.getAttribute('data-ui') || 'ios';
            const curTheme = document.documentElement.getAttribute('data-theme') || 'dark';
            const glisseOn = document.documentElement.getAttribute('data-ios-glisse') === 'true';
            ['ios', 'md3e', 'nothing'].forEach((ui) => {
                addBtn(`UI: ${ui.toUpperCase()}`, () => {
                    localStorage.setItem('ui-theme', ui);
                    document.documentElement.setAttribute('data-ui', ui);
                    syncThemeOnPage();
                    setStatus(`UI -> ${ui}`);
                }, { active: curUi === ui });
            });
            addBtn(`Mode: ${curTheme.toUpperCase()}`, () => {
                const next = curTheme === 'dark' ? 'light' : 'dark';
                localStorage.setItem('notozApp_theme', next);
                document.documentElement.setAttribute('data-theme', next);
                syncThemeOnPage();
                setStatus(`Theme -> ${next}`);
            }, { active: curTheme === 'dark' });
            addBtn(`Glisse: ${glisseOn ? 'ON' : 'OFF'}`, () => {
                const next = glisseOn ? 'og' : 'glisse';
                localStorage.setItem('notozApp_lg_engine', next);
                localStorage.setItem('notozApp_glisse_ios_enabled', 'true');
                syncThemeOnPage();
                setStatus(`Glass engine -> ${next}`);
            }, { active: glisseOn });
            addBtn(`Readability: ${isBoolOn('notozApp_glisse_readability_enabled') ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_glisse_readability_enabled');
                syncThemeOnPage();
                setStatus(`Glisse Readability ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_glisse_readability_enabled') });
            addBtn('Open Theme Page', () => {
                if (isSettingsPage() && window.openPortal) window.openPortal('./src/pages/theme.html');
                else window.location.href = './src/pages/theme.html';
            });
            addBtn('Open Wallpapers', () => {
                if (isSettingsPage() && window.openPortal) window.openPortal('./src/pages/wallpaper.html');
                else window.location.href = './src/pages/wallpaper.html';
            });
        } else if (activeTab === 'popups') {
            if (isSettingsPage()) {
                addBtn('OTA Changelog Modal', () => { window.showOtaChangelogModal?.(); setStatus('Opened OTA Changelog'); });
                addBtn('Check Updates', () => { window.openMobileSettingsPage?.('updates'); window.openDesktopSettingsSection?.('updates'); setStatus('Opened Updates section'); });
                addBtn('Test Notification', () => { window.showNotification?.('QA Toolkit', 'Settings notification test', 'info'); setStatus('Triggered Settings notification'); });
                addBtn('Refresh Dev Tools', () => { window.refreshDeveloperTools?.(); setStatus('Refreshed Dev Tools'); });
            } else {
                addBtn('Update Pop-up', () => {
                    window.NotozUpdatePrompt?.preview?.({ isStale: false, remoteVer: '2.7.17' });
                    setStatus('Opened Update Available pop-up');
                });
                addBtn('Stale Build Pop-up', () => {
                    window.NotozUpdatePrompt?.preview?.({ isStale: true, staleDays: 36, remoteVer: null });
                    setStatus('Opened Build Stale pop-up');
                }, { warn: true });
                addBtn('Alert Dialog', () => {
                    window.AppDialog?.open?.({ title: 'QA Alert', message: 'Testing standard alert dialog styling & contrast.', showCancel: false, confirmText: 'OK' });
                    setStatus('Opened Alert dialog');
                });
                addBtn('Confirm Dialog', () => {
                    window.AppDialog?.open?.({ title: 'QA Confirm', message: 'Confirm action layout & button wrapping test.', confirmText: 'Confirm', cancelText: 'Cancel' });
                    setStatus('Opened Confirm dialog');
                });
                addBtn('Prompt Dialog', () => {
                    window.AppDialog?.open?.({ title: 'QA Prompt', message: 'Enter sample folder or note name:', showInput: true, defaultValue: 'Test Input', confirmText: 'Save' });
                    setStatus('Opened Prompt dialog');
                });
                addBtn('Profile Sheet', () => {
                    if (window.app?.openUniAccountSheet) window.app.openUniAccountSheet();
                    else document.querySelector('#notozUniNavBar [data-uni-action="account"]')?.click();
                    setStatus('Opened Profile sheet');
                });
                addBtn('Quick-Jump Sheet', () => {
                    window.app?.openQuickJumpSheet?.();
                    setStatus('Opened Quick-Jump sheet');
                });
                addBtn('Folder Picker', () => {
                    if (window.app?.openFolderSwitcherSheet) window.app.openFolderSwitcherSheet();
                    else document.querySelector('.mobile-nav-title, #mobileFolderTitleBtn')?.click();
                    setStatus('Opened Folder picker');
                });
                addBtn('Account Dropdown', () => {
                    const btn = document.getElementById('accountBtn');
                    if (btn) window.app?.toggleDropdown?.(new MouseEvent('click'), 'accountDropdown', 'accountBtn');
                    setStatus('Toggled Account dropdown');
                });
                addBtn('Share Dropdown', () => {
                    const btn = document.getElementById('shareBtn') || document.getElementById('mobileShareBtn');
                    if (window.app?.toggleShareDropdownFromMobile) {
                        window.app.toggleShareDropdownFromMobile({ currentTarget: btn, stopPropagation() {} });
                    } else if (window.app?.toggleShareDropdown) {
                        window.app.toggleShareDropdown({ currentTarget: btn, stopPropagation() {} });
                    }
                    setStatus('Toggled Share dropdown');
                });
                addBtn('Image Source Sheet', () => {
                    if (window.app?.openImageSourceSheet) window.app.openImageSourceSheet();
                    else document.getElementById('imageSourceActionSheet')?.classList.add('active');
                    setStatus('Opened Image Source sheet');
                });
                addBtn('Locked Folder PIN', () => {
                    if (window.LockedFolderUI?.askPin) {
                        window.LockedFolderUI.askPin({ title: 'QA PIN Test', subtitle: 'Testing Locked Folder PIN keypad' });
                    } else {
                        window.LockedFolder?.promptUnlock?.();
                    }
                    setStatus('Opened Locked Folder PIN');
                });
                addBtn('Test Toast', () => {
                    window.showToast?.('QA Toolkit: Toast z-index & Uni Nav check');
                    setStatus('Triggered Toast');
                });
                addBtn('Image Action Toast', () => {
                    const t = document.getElementById('imageActionToast');
                    const m = document.getElementById('imageActionToastMessage');
                    if (t && m) {
                        m.textContent = 'QA: Image action toast check';
                        t.hidden = false;
                        t.setAttribute('aria-hidden', 'false');
                        setTimeout(() => { t.hidden = true; t.setAttribute('aria-hidden', 'true'); }, 2200);
                    }
                    setStatus('Triggered Image Action Toast');
                });
            }
        } else if (activeTab === 'perf') {
            const stat = document.createElement('div');
            stat.className = 'qa-stat-box qa-span-2';
            const animCount = typeof document.getAnimations === 'function' ? document.getAnimations().length : 0;
            sampleUaMemory();
            stat.textContent = `Smoothness · ${fpsState.fps || '--'} fps · worst ${fpsState.worstMs || 0}ms · drops ${fpsState.drops} · mem ${fpsState.memMb} · anims ${animCount} · speed ${animSlowRate}×`;
            body.appendChild(stat);

            addBtn(`Anim Speed: ${animSlowRate}×`, () => {
                const rates = [1, 0.5, 0.25, 0.1];
                const idx = rates.indexOf(animSlowRate);
                setGlobalAnimRate(rates[(idx + 1) % rates.length]);
                setStatus(`Animation Speed: ${animSlowRate}×`);
            }, { active: animSlowRate !== 1 });

            addBtn(animPaused ? 'Resume Anims' : 'Pause Anims', () => {
                animPaused = !animPaused;
                if (typeof document.getAnimations === 'function') {
                    document.getAnimations().forEach((a) => {
                        try { animPaused ? a.pause() : a.play(); } catch (_) {}
                    });
                }
                setStatus(animPaused ? 'Paused active animations' : 'Resumed animations');
            }, { active: animPaused });

            addBtn(`Transition Blur Pause: ${isBoolOn('notozApp_perf_exp_transition_blur_pause') ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_perf_exp_transition_blur_pause');
                setStatus(`Transition Blur Pause ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_perf_exp_transition_blur_pause') });

            addBtn(`Layout Bounds: ${layoutBoundsOn ? 'ON' : 'OFF'}`, () => {
                layoutBoundsOn = !layoutBoundsOn;
                document.documentElement.classList.toggle('qa-layout-bounds', layoutBoundsOn);
                setStatus(`Layout Bounds ${layoutBoundsOn ? 'ON' : 'OFF'}`);
            }, { active: layoutBoundsOn });

            addBtn('Reset Jank Counters', () => {
                fpsState.drops = 0;
                fpsState.worstMs = 0;
                setStatus('Reset smoothness counters');
            });

            addBtn(`Reduce Anim: ${isBoolOn('notozApp_perf_no_anim') ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_perf_no_anim');
                setStatus(`Reduce Animations ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_perf_no_anim') });
            addBtn(`Disable Blur: ${isBoolOn('notozApp_perf_no_blur') ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_perf_no_blur');
                setStatus(`Disable Blur ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_perf_no_blur') });
            addBtn(`Disable Shadows: ${isBoolOn('notozApp_perf_no_shadow') ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_perf_no_shadow');
                setStatus(`Disable Shadows ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_perf_no_shadow') });
            addBtn(`Mic Wave: ${isBoolOn('notozApp_mic_ani_enabled', true) ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_mic_ani_enabled', true);
                setStatus(`Mic Wave ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_mic_ani_enabled', true) });
            addBtn(`HFR HUD: ${isBoolOn('notozApp_hfr_hud_enabled') ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_hfr_hud_enabled');
                window.__NOTOZ_SYNC_HUD?.();
                setStatus(`HFR HUD ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_hfr_hud_enabled') });
            addBtn('Force Sync UI', () => {
                window.app?.updateAccountUI?.();
                syncThemeOnPage();
                setStatus('Re-synced UI & theme');
            });
            addBtn('Purge Caches & Reload', async () => {
                if ('caches' in window) {
                    const names = await caches.keys();
                    await Promise.all(names.map((n) => caches.delete(n)));
                }
                window.location.reload();
            }, { warn: true });
            addBtn('Hide QA Toolkit', () => {
                localStorage.setItem(ENABLED_KEY, 'false');
                syncToolkit();
            }, { warn: true });
        } else if (activeTab === 'state') {
            const notes = Array.isArray(window.app?.notes) ? window.app.notes : [];
            const folders = Array.isArray(window.app?.folders) ? window.app.folders : [];
            const pending = notes.filter((n) => n.synced === false || n.offline === true).length;
            let bytes = 0;
            for (let i = 0; i < localStorage.length; i += 1) {
                const k = localStorage.key(i) || '';
                bytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
            }
            const stat = document.createElement('div');
            stat.className = 'qa-stat-box qa-span-2';
            stat.textContent = isSettingsPage()
                ? `Settings Page · localStorage: ${localStorage.length} keys (${(bytes / 1024).toFixed(1)} KB) · online=${navigator.onLine}`
                : `Notes: ${notes.length} (${pending} pending) · Folders: ${folders.length} · localStorage: ${localStorage.length} keys (${(bytes / 1024).toFixed(1)} KB)`;
            body.appendChild(stat);

            const filter = document.createElement('input');
            filter.type = 'search';
            filter.className = 'qa-input qa-span-2';
            filter.placeholder = 'Filter localStorage keys...';
            body.appendChild(filter);

            const list = document.createElement('div');
            list.className = 'qa-ls-list qa-span-2';
            body.appendChild(list);

            const renderKeys = () => {
                const q = filter.value.trim().toLowerCase();
                list.innerHTML = '';
                const rows = [];
                for (let i = 0; i < localStorage.length; i += 1) {
                    const k = localStorage.key(i);
                    if (!k) continue;
                    const v = localStorage.getItem(k) || '';
                    if (!q || k.toLowerCase().includes(q) || v.toLowerCase().includes(q)) rows.push([k, v]);
                }
                rows.sort((a, b) => a[0].localeCompare(b[0])).slice(0, 40).forEach(([k, v]) => {
                    const r = document.createElement('div');
                    r.className = 'qa-ls-row';
                    r.innerHTML = `<div class="qa-ls-info"><div class="qa-ls-k"></div><div class="qa-ls-v"></div></div>`;
                    r.querySelector('.qa-ls-k').textContent = k;
                    r.querySelector('.qa-ls-v').textContent = v.slice(0, 80);
                    const del = document.createElement('button');
                    del.type = 'button';
                    del.className = 'qa-close';
                    del.textContent = 'Del';
                    del.addEventListener('click', () => {
                        localStorage.removeItem(k);
                        setStatus(`Removed ${k}`);
                        renderKeys();
                    });
                    r.appendChild(del);
                    list.appendChild(r);
                });
            };
            filter.addEventListener('input', renderKeys);
            renderKeys();

            addBtn('Reset Update Snooze', () => {
                localStorage.removeItem('notozApp_update_prompt_dismissed_ver');
                localStorage.removeItem('notozApp_stale_prompt_dismissed_at');
                setStatus('Cleared update/stale snooze');
            });
            addBtn('Copy Snapshot JSON', async () => {
                const snap = {
                    ts: new Date().toISOString(),
                    page: isSettingsPage() ? 'settings' : 'main',
                    ui: document.documentElement.getAttribute('data-ui'),
                    theme: document.documentElement.getAttribute('data-theme'),
                    glisse: document.documentElement.getAttribute('data-ios-glisse'),
                    viewport: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}x`,
                    online: navigator.onLine,
                };
                try {
                    await navigator.clipboard.writeText(JSON.stringify(snap, null, 2));
                    setStatus('Copied QA snapshot JSON');
                } catch (_) {
                    setStatus('Clipboard write blocked');
                }
            });
        } else if (activeTab === 'dom') {
            addBtn(`Tap Inspect: ${inspectMode ? 'ON' : 'OFF'}`, () => {
                inspectMode = !inspectMode;
                if (inspectCleanup) { inspectCleanup(); inspectCleanup = null; }
                if (inspectMode) {
                    const onTap = (ev) => {
                        if (ev.target.closest(`#${PANEL_ID}`) || ev.target.closest(`#${FAB_ID}`)) return;
                        ev.preventDefault();
                        ev.stopPropagation();
                        const el = ev.target;
                        const cs = getComputedStyle(el);
                        const r = el.getBoundingClientRect();
                        const id = el.id ? `#${el.id}` : '';
                        const cls = typeof el.className === 'string' && el.className.trim()
                            ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
                            : '';
                        setStatus(`${el.tagName.toLowerCase()}${id}${cls} · ${Math.round(r.width)}×${Math.round(r.height)} · z:${cs.zIndex} · ${cs.fontSize}/${cs.fontWeight}`);
                    };
                    document.addEventListener('click', onTap, true);
                    inspectCleanup = () => document.removeEventListener('click', onTap, true);
                    setStatus('Tap any element on screen to inspect');
                } else {
                    setStatus('Tap Inspect disabled');
                }
            }, { active: inspectMode });
            addBtn(`Outlines: ${outlineMode ? 'ON' : 'OFF'}`, () => {
                outlineMode = !outlineMode;
                document.documentElement.classList.toggle('qa-layout-outlines', outlineMode);
                setStatus(`Layout outlines ${outlineMode ? 'ON' : 'OFF'}`);
            }, { active: outlineMode });
            addBtn('Check Overflow', () => {
                const vw = window.innerWidth;
                const bad = [];
                document.querySelectorAll('body *').forEach((el) => {
                    if (el.closest(`#${PANEL_ID}`) || el.closest(`#${FAB_ID}`)) return;
                    const r = el.getBoundingClientRect();
                    if (r.width > 0 && r.right > vw + 2) bad.push(el.tagName.toLowerCase() + (el.id ? `#${el.id}` : ''));
                });
                setStatus(bad.length ? `Overflow (${bad.length}): ${bad.slice(0, 3).join(', ')}` : `No horizontal overflow (<= ${vw}px)`);
            });
            addBtn('Check Thin/Tiny Text', () => {
                let thin = 0, tiny = 0;
                document.querySelectorAll('body *').forEach((el) => {
                    if (el.closest(`#${PANEL_ID}`) || el.closest(`#${FAB_ID}`) || !el.children.length === false) return;
                    if (!el.textContent?.trim()) return;
                    const cs = getComputedStyle(el);
                    if (parseFloat(cs.fontSize) < 11) tiny += 1;
                    if (parseInt(cs.fontWeight, 10) < 400) thin += 1;
                });
                setStatus(`Tiny (<11px): ${tiny} · Thin (<400): ${thin}`);
            });
            addBtn('List High-Z Layers', () => {
                const layers = [];
                document.querySelectorAll('body *').forEach((el) => {
                    const cs = getComputedStyle(el);
                    const z = parseInt(cs.zIndex, 10);
                    if (!Number.isNaN(z) && z >= 100 && cs.display !== 'none' && cs.visibility !== 'hidden') {
                        layers.push([z, el.id ? `#${el.id}` : el.tagName.toLowerCase()]);
                    }
                });
                layers.sort((a, b) => b[0] - a[0]);
                setStatus(layers.length ? `Top Z: ${layers.slice(0, 4).map(([z, n]) => `${n}(${z})`).join(', ')}` : 'No high-z layers');
            });
            addBtn('Long-Text Stress', () => {
                const target = document.querySelector('.note-card .note-title, .folder-card-name, .settings-feature-label');
                if (!target) { setStatus('No target card found'); return; }
                if (!target.dataset.qaOrigText) {
                    target.dataset.qaOrigText = target.textContent;
                    target.textContent = 'Super-Long Stress Title For Truncation & Overflow QA Verification 2026';
                    setStatus('Applied long-text stress');
                } else {
                    target.textContent = target.dataset.qaOrigText;
                    delete target.dataset.qaOrigText;
                    setStatus('Restored original text');
                }
            });
            addBtn('Viewport Probe', () => {
                const vv = window.visualViewport ? `vv=${Math.round(window.visualViewport.height)}px` : 'no-vv';
                setStatus(`${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x · ${vv} · online=${navigator.onLine}`);
            });
            addBtn('Clear DOM Tweaks', () => {
                outlineMode = false;
                inspectMode = false;
                if (inspectCleanup) { inspectCleanup(); inspectCleanup = null; }
                document.documentElement.classList.remove('qa-layout-outlines');
                document.querySelectorAll('[data-qa-orig-text]').forEach((el) => {
                    el.textContent = el.dataset.qaOrigText;
                    delete el.dataset.qaOrigText;
                });
                setStatus('Cleared outlines, inspect & stress text');
            });
        }
    }

    function startFpsLoop(panel) {
        if (fpsRaf) cancelAnimationFrame(fpsRaf);
        fpsFrames = 0;
        fpsLast = performance.now();
        let prevTick = performance.now();
        const tick = (now) => {
            if (!panel.classList.contains('open')) {
                fpsRaf = null;
                return;
            }
            const dt = now - prevTick;
            prevTick = now;
            if (dt > 20 && dt < 500) {
                fpsState.drops += 1;
                fpsState.worstMs = Math.max(fpsState.worstMs, Math.round(dt));
            }
            fpsFrames += 1;
            if (now - fpsLast >= 600) {
                currentFps = String(Math.round((fpsFrames * 1000) / (now - fpsLast)));
                fpsState.fps = currentFps;
                fpsFrames = 0;
                fpsLast = now;
                const meta = panel.querySelector('.qa-meta');
                if (meta) {
                    const ui = document.documentElement.getAttribute('data-ui') || 'ios';
                    const th = document.documentElement.getAttribute('data-theme') || 'dark';
                    meta.textContent = `${ui}/${th} · ${currentFps} fps · ${window.innerWidth}×${window.innerHeight}`;
                }
                if (activeTab === 'perf') {
                    const statEl = panel.querySelector('.qa-stat-box');
                    if (statEl) {
                        sampleUaMemory();
                        const animCount = typeof document.getAnimations === 'function' ? document.getAnimations().length : 0;
                        statEl.textContent = `Smoothness · ${fpsState.fps} fps · worst ${fpsState.worstMs}ms · drops ${fpsState.drops} · mem ${fpsState.memMb} · anims ${animCount} · speed ${animSlowRate}×`;
                    }
                }
            }
            fpsRaf = requestAnimationFrame(tick);
        };
        fpsRaf = requestAnimationFrame(tick);
    }

    let panelAnim = null;

    function triggerWiggle(el, intensity = 1) {
        if (!el || typeof el.animate !== 'function') return;
        const k = Math.min(1.6, Math.max(0.6, intensity));
        el.animate([
            { transform: 'scale(1, 1) skew(0deg, 0deg)', borderRadius: '18px' },
            { transform: `scale(${1 + 0.045 * k}, ${1 - 0.04 * k}) skew(${-2.4 * k}deg, ${1.2 * k}deg)`, borderRadius: '26px 14px 24px 16px' },
            { transform: `scale(${1 - 0.032 * k}, ${1 + 0.034 * k}) skew(${1.8 * k}deg, ${-1.0 * k}deg)`, borderRadius: '15px 25px 16px 24px' },
            { transform: `scale(${1 + 0.016 * k}, ${1 - 0.016 * k}) skew(${-0.8 * k}deg, ${0.5 * k}deg)`, borderRadius: '21px 17px 20px 17px' },
            { transform: 'scale(1, 1) skew(0deg, 0deg)', borderRadius: '18px' },
        ], {
            duration: 560,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        });
    }

    function animateTabContent(body) {
        if (!body || typeof body.animate !== 'function') return;
        body.animate([
            { opacity: 0.45, transform: 'translate3d(0, 6px, 0) scale(0.985)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        ], {
            duration: 210,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        });
    }

    function openPanelWithMorph(fab, panel) {
        if (!panel) return;
        if (panelAnim) { try { panelAnim.cancel(); } catch (_) {} }
        const fabRect = fab?.getBoundingClientRect();
        panel.hidden = false;
        renderBody();

        const targetRect = panel.getBoundingClientRect();
        panel.classList.add('open');
        if (fab) {
            fab.style.opacity = '0';
            fab.style.pointerEvents = 'none';
        }

        if (fabRect && targetRect.width > 0 && targetRect.height > 0 && typeof panel.animate === 'function') {
            const dx = (fabRect.left + fabRect.width / 2) - (targetRect.left + targetRect.width / 2);
            const dy = (fabRect.top + fabRect.height / 2) - (targetRect.top + targetRect.height / 2);
            const sx = Math.max(0.18, fabRect.width / targetRect.width);
            const sy = Math.max(0.12, fabRect.height / targetRect.height);
            const baseTransform = panel.classList.contains('qa-dragged') ? '' : 'translateX(-50%)';

            panelAnim = panel.animate([
                {
                    opacity: 0.4,
                    borderRadius: '999px',
                    transform: `${baseTransform} translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy}) rotate(-2deg)`,
                },
                {
                    opacity: 1,
                    borderRadius: '20px',
                    transform: `${baseTransform} translate3d(0px, -3px, 0) scale(1.022, 0.982) rotate(1.1deg)`,
                    offset: 0.68,
                },
                {
                    opacity: 1,
                    borderRadius: '18px',
                    transform: `${baseTransform} translate3d(0px, 1px, 0) scale(0.994, 1.008) rotate(-0.45deg)`,
                    offset: 0.86,
                },
                {
                    opacity: 1,
                    borderRadius: '18px',
                    transform: `${baseTransform} translate3d(0px, 0px, 0) scale(1, 1) rotate(0deg)`,
                },
            ], {
                duration: 440,
                easing: 'cubic-bezier(0.2, 1.12, 0.32, 1)',
                fill: 'none',
            });
            panelAnim.onfinish = () => { panelAnim = null; };
        }
        startFpsLoop(panel);
    }

    function closePanelWithMorph(fab, panel) {
        if (!panel || panel.hidden) return;
        if (panelAnim) { try { panelAnim.cancel(); } catch (_) {} }
        const targetRect = panel.getBoundingClientRect();
        const fabRect = fab?.getBoundingClientRect();
        const baseTransform = panel.classList.contains('qa-dragged') ? '' : 'translateX(-50%)';

        if (fabRect && targetRect.width > 0 && targetRect.height > 0 && typeof panel.animate === 'function') {
            const dx = (fabRect.left + fabRect.width / 2) - (targetRect.left + targetRect.width / 2);
            const dy = (fabRect.top + fabRect.height / 2) - (targetRect.top + targetRect.height / 2);
            const sx = Math.max(0.18, fabRect.width / targetRect.width);
            const sy = Math.max(0.12, fabRect.height / targetRect.height);

            panelAnim = panel.animate([
                {
                    opacity: 1,
                    borderRadius: '18px',
                    transform: `${baseTransform} translate3d(0px, 0px, 0) scale(1, 1) rotate(0deg)`,
                },
                {
                    opacity: 0.25,
                    borderRadius: '999px',
                    transform: `${baseTransform} translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy}) rotate(2deg)`,
                },
            ], {
                duration: 240,
                easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
                fill: 'forwards',
            });
            panelAnim.onfinish = () => {
                panelAnim.cancel();
                panelAnim = null;
                panel.classList.remove('open');
                panel.hidden = true;
                if (fab) {
                    fab.style.opacity = '';
                    fab.style.pointerEvents = '';
                    triggerWiggle(fab, 0.9);
                }
            };
        } else {
            panel.classList.remove('open');
            panel.hidden = true;
            if (fab) {
                fab.style.opacity = '';
                fab.style.pointerEvents = '';
            }
        }
    }

    function makePanelDraggable(panel, handle) {
        if (!panel || !handle) return;
        let startX = 0, startY = 0, origLeft = 0, origTop = 0;
        let targetLeft = 0, targetTop = 0, curLeft = 0, curTop = 0;
        let vx = 0, vy = 0, wavePhase = 0, waveAmp = 0;
        let activePtr = null, dragRaf = null;

        const clampPos = (x, y) => {
            const maxLeft = Math.max(8, window.innerWidth - panel.offsetWidth - 8);
            const maxTop = Math.max(8, window.innerHeight - panel.offsetHeight - 8);
            return [Math.max(8, Math.min(maxLeft, x)), Math.max(8, Math.min(maxTop, y))];
        };

        const step = () => {
            if (activePtr !== null) {
                const dx = targetLeft - curLeft;
                const dy = targetTop - curTop;
                const prevX = curLeft;
                const prevY = curTop;
                curLeft += dx * 0.2;
                curTop += dy * 0.2;
                vx = (curLeft - prevX);
                vy = (curTop - prevY);
                waveAmp = Math.min(1, Math.hypot(vx, vy) * 0.055);
            } else {
                // Momentum glide after release
                curLeft += vx;
                curTop += vy;
                vx *= 0.88;
                vy *= 0.88;
                const [cx, cy] = clampPos(curLeft, curTop);
                if (cx !== curLeft) { vx = -vx * 0.45; curLeft = cx; waveAmp = Math.min(1, waveAmp + 0.35); }
                if (cy !== curTop) { vy = -vy * 0.45; curTop = cy; waveAmp = Math.min(1, waveAmp + 0.35); }
                waveAmp *= 0.91;
            }

            wavePhase += 0.28;
            const ripple = Math.sin(wavePhase) * waveAmp;
            const speed = Math.hypot(vx, vy);
            const stretch = Math.min(0.08, speed * 0.0045);
            const sx = 1 + (Math.abs(vx) >= Math.abs(vy) ? stretch : -stretch * 0.65) + ripple * 0.025;
            const sy = 1 + (Math.abs(vy) > Math.abs(vx) ? stretch : -stretch * 0.65) - ripple * 0.025;
            const skewX = Math.max(-7, Math.min(7, -vx * 0.42 + ripple * 2.2));
            const skewY = Math.max(-5, Math.min(5, -vy * 0.28 - ripple * 1.4));
            const rot = Math.max(-7, Math.min(7, vx * 0.34 + ripple * 1.8));

            // Liquid corner-radius curves morphing along drag direction
            const baseR = 18;
            const rX = Math.max(-9, Math.min(14, vx * 0.85));
            const rY = Math.max(-9, Math.min(14, vy * 0.85));
            const tl = Math.round(baseR - rX - rY + ripple * 5);
            const tr = Math.round(baseR + rX - rY - ripple * 5);
            const br = Math.round(baseR + rX + rY + ripple * 5);
            const bl = Math.round(baseR - rX + rY - ripple * 5);

            panel.style.left = `${curLeft.toFixed(1)}px`;
            panel.style.top = `${curTop.toFixed(1)}px`;
            panel.style.borderRadius = `${Math.max(10, tl)}px ${Math.max(10, tr)}px ${Math.max(10, br)}px ${Math.max(10, bl)}px`;
            panel.style.setProperty('--qa-lx', `${Math.max(15, Math.min(85, 50 - vx * 2.2)).toFixed(1)}%`);
            panel.style.setProperty('--qa-ly', `${Math.max(10, Math.min(85, 25 - vy * 2.2)).toFixed(1)}%`);
            panel.style.transform = `rotate(${rot.toFixed(2)}deg) skew(${skewX.toFixed(2)}deg, ${skewY.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;

            const moving = activePtr !== null || speed > 0.18 || waveAmp > 0.025;
            if (moving) {
                dragRaf = requestAnimationFrame(step);
            } else {
                dragRaf = null;
                panel.style.transform = '';
                panel.style.borderRadius = '';
            }
        };

        handle.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            const rect = panel.getBoundingClientRect();
            panel.classList.add('qa-dragged');
            origLeft = curLeft = targetLeft = rect.left;
            origTop = curTop = targetTop = rect.top;
            vx = 0; vy = 0; waveAmp = 0.25;
            panel.style.left = `${origLeft}px`;
            panel.style.top = `${origTop}px`;
            panel.style.bottom = 'auto';
            startX = e.clientX;
            startY = e.clientY;
            activePtr = e.pointerId;
            try { handle.setPointerCapture(e.pointerId); } catch (_) {}
            if (!dragRaf) dragRaf = requestAnimationFrame(step);
        });
        handle.addEventListener('pointermove', (e) => {
            if (e.pointerId !== activePtr) return;
            const [nx, ny] = clampPos(origLeft + (e.clientX - startX), origTop + (e.clientY - startY));
            targetLeft = nx;
            targetTop = ny;
        });
        const end = (e) => {
            if (e.pointerId !== activePtr) return;
            activePtr = null;
            try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
            waveAmp = Math.max(waveAmp, 0.55);
        };
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
    }

    function makeFabDraggable(fab, onTap) {
        let startX = 0, startY = 0, origLeft = 0, origTop = 0, moved = false, activePtr = null;
        let suppressNextClick = false;
        fab.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            const rect = fab.getBoundingClientRect();
            fab.style.left = `${rect.left}px`;
            fab.style.top = `${rect.top}px`;
            fab.style.right = 'auto';
            fab.style.bottom = 'auto';
            origLeft = rect.left;
            origTop = rect.top;
            startX = e.clientX;
            startY = e.clientY;
            moved = false;
            suppressNextClick = false;
            activePtr = e.pointerId;
            try { fab.setPointerCapture(e.pointerId); } catch (_) {}
        });
        fab.addEventListener('pointermove', (e) => {
            if (e.pointerId !== activePtr) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
            if (!moved) return;
            const maxLeft = Math.max(8, window.innerWidth - fab.offsetWidth - 8);
            const maxTop = Math.max(8, window.innerHeight - fab.offsetHeight - 8);
            fab.style.left = `${Math.max(8, Math.min(maxLeft, origLeft + dx))}px`;
            fab.style.top = `${Math.max(8, Math.min(maxTop, origTop + dy))}px`;
        });
        const end = (e) => {
            if (e.pointerId !== activePtr) return;
            activePtr = null;
            try { fab.releasePointerCapture(e.pointerId); } catch (_) {}
            if (moved) {
                suppressNextClick = true;
                setTimeout(() => { suppressNextClick = false; }, 300);
            }
        };
        fab.addEventListener('pointerup', end);
        fab.addEventListener('pointercancel', end);
        fab.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (suppressNextClick || moved) {
                suppressNextClick = false;
                moved = false;
                return;
            }
            onTap();
        });
    }

    function ensureElements() {
        injectStyles();
        let fab = document.getElementById(FAB_ID);
        let panel = document.getElementById(PANEL_ID);

        if (!panel) {
            panel = document.createElement('section');
            panel.id = PANEL_ID;
            panel.hidden = true;
            panel.setAttribute('aria-label', 'On-Screen QA Toolkit');
            panel.innerHTML = `
                <div class="qa-head">
                    <span>QA</span>
                    <span class="qa-meta"></span>
                    <div style="display:flex;align-items:center;gap:5px;">
                        <button type="button" class="qa-close qa-mini-btn" title="Toggle Mini Bar">Mini</button>
                        <button type="button" class="qa-close qa-close-btn">Close</button>
                    </div>
                </div>
                <div class="qa-tabs" role="tablist">
                    <button type="button" class="qa-tab active" data-qa-tab="nav">Nav</button>
                    <button type="button" class="qa-tab" data-qa-tab="theme">Themes</button>
                    <button type="button" class="qa-tab" data-qa-tab="popups">Pop-ups</button>
                    <button type="button" class="qa-tab" data-qa-tab="perf">Perf</button>
                    <button type="button" class="qa-tab" data-qa-tab="state">State</button>
                    <button type="button" class="qa-tab" data-qa-tab="dom">DOM</button>
                </div>
                <div class="qa-body"></div>
                <div class="qa-status">Ready to test</div>
            `;
            document.body.appendChild(panel);

            panel.querySelector('.qa-mini-btn')?.addEventListener('click', () => {
                const isMini = panel.classList.toggle('qa-mini');
                const btn = panel.querySelector('.qa-mini-btn');
                if (btn) btn.textContent = isMini ? 'Full' : 'Mini';
                triggerWiggle(panel, 0.65);
            });
            panel.querySelector('.qa-close-btn')?.addEventListener('click', () => {
                closePanelWithMorph(document.getElementById(FAB_ID), panel);
            });
            makePanelDraggable(panel, panel.querySelector('.qa-head'));
            panel.querySelectorAll('[data-qa-tab]').forEach((t) => {
                t.addEventListener('click', () => {
                    activeTab = t.dataset.qaTab;
                    panel.querySelectorAll('[data-qa-tab]').forEach((el) => el.classList.toggle('active', el === t));
                    renderBody();
                    animateTabContent(panel.querySelector('.qa-body'));
                });
            });
        }

        if (!fab) {
            fab = document.createElement('button');
            fab.id = FAB_ID;
            fab.type = 'button';
            fab.textContent = 'QA Toolkit';
            if (isSettingsPage()) {
                fab.style.bottom = '16px';
                fab.style.right = '16px';
            }
            document.body.appendChild(fab);
            makeFabDraggable(fab, () => {
                const isOpen = panel.classList.contains('open');
                if (isOpen) {
                    closePanelWithMorph(fab, panel);
                } else {
                    openPanelWithMorph(fab, panel);
                }
            });
        }
        return { fab, panel };
    }

    function syncToolkit() {
        const on = isToolkitEnabled();
        const fab = document.getElementById(FAB_ID);
        const panel = document.getElementById(PANEL_ID);
        if (!on) {
            if (fab) fab.hidden = true;
            if (panel) {
                panel.classList.remove('open');
                panel.hidden = true;
            }
            return;
        }
        const els = ensureElements();
        els.fab.hidden = false;
    }

    window.addEventListener('load', syncToolkit);
    window.addEventListener('storage', (e) => {
        if (!e.key || e.key === ENABLED_KEY) syncToolkit();
    });
    if (window.NotozSettingsStore) {
        window.NotozSettingsStore.subscribe([ENABLED_KEY], syncToolkit);
    }
})();
