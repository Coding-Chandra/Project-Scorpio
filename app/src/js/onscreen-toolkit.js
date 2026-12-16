/**
 * On-Screen QA Toolkit (Extensive)
 * Floating, draggable, collapsible overlay on the main app for testing
 * views, navigation bars, themes, all pop-ups/sheets/dialogs, performance flags,
 * layout/overflow checks, and localStorage/cache state live.
 * Enabled via Settings -> Dev Tools -> On-Screen QA Toolkit (notozApp_onscreen_toolkit).
 */
(function () {
    'use strict';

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
            #${FAB_ID} {
                position: fixed;
                right: 14px;
                bottom: 136px;
                z-index: 10040;
                height: 38px;
                padding: 0 13px;
                border-radius: 999px;
                border: 1px solid rgba(255, 255, 255, 0.22);
                background: rgba(18, 20, 28, 0.88);
                color: #ffffff;
                font-size: 12px;
                font-weight: 700;
                letter-spacing: 0.03em;
                display: inline-flex;
                align-items: center;
                gap: 6px;
                box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38);
                backdrop-filter: blur(12px);
                -webkit-backdrop-filter: blur(12px);
                cursor: grab;
                user-select: none;
                touch-action: none;
                white-space: nowrap;
            }
            #${FAB_ID}:active { cursor: grabbing; }
            #${PANEL_ID} {
                position: fixed;
                left: 50%;
                bottom: 84px;
                transform: translateX(-50%) translateY(10px);
                width: min(410px, calc(100vw - 18px));
                max-height: 68svh;
                z-index: 10041;
                border-radius: 20px;
                background: rgba(16, 18, 25, 0.95);
                color: #f5f7fa;
                border: 1px solid rgba(255, 255, 255, 0.16);
                box-shadow: 0 24px 60px rgba(0, 0, 0, 0.56);
                backdrop-filter: blur(18px);
                -webkit-backdrop-filter: blur(18px);
                display: flex;
                flex-direction: column;
                overflow: hidden;
                opacity: 0;
                pointer-events: none;
                transition: opacity 0.18s ease, transform 0.2s ease;
                font-family: system-ui, -apple-system, sans-serif;
            }
            #${PANEL_ID}.open {
                opacity: 1;
                pointer-events: auto;
                transform: translateX(-50%) translateY(0);
            }
            #${PANEL_ID}[hidden], #${FAB_ID}[hidden] { display: none; }
            .qa-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                padding: 10px 14px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.1);
                font-size: 13px;
                font-weight: 700;
            }
            .qa-meta {
                font-size: 11px;
                font-weight: 600;
                color: #9ba3b5;
                font-variant-numeric: slashed-zero;
                white-space: nowrap;
            }
            .qa-close {
                border: 0;
                background: rgba(255, 255, 255, 0.12);
                color: #fff;
                border-radius: 999px;
                padding: 4px 10px;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                white-space: nowrap;
            }
            .qa-tabs {
                display: flex;
                gap: 6px;
                padding: 8px 12px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.08);
                overflow-x: auto;
                scrollbar-width: none;
            }
            .qa-tabs::-webkit-scrollbar { display: none; }
            .qa-tab {
                border: 1px solid rgba(255, 255, 255, 0.14);
                background: transparent;
                color: #b4bccd;
                border-radius: 999px;
                padding: 5px 11px;
                font-size: 11.5px;
                font-weight: 600;
                cursor: pointer;
                white-space: nowrap;
            }
            .qa-tab.active {
                background: #0a84ff;
                border-color: #0a84ff;
                color: #fff;
            }
            .qa-body {
                padding: 12px;
                overflow-y: auto;
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 8px;
            }
            .qa-span-2 {
                grid-column: 1 / -1;
            }
            .qa-btn {
                border: 1px solid rgba(255, 255, 255, 0.14);
                background: rgba(255, 255, 255, 0.07);
                color: #f5f7fa;
                border-radius: 12px;
                padding: 9px 10px;
                font-size: 12px;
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
            }
            .qa-btn.on {
                border-color: #30d158;
                background: rgba(48, 209, 88, 0.16);
                color: #86efac;
            }
            .qa-btn.warn {
                border-color: rgba(255, 159, 10, 0.5);
                color: #ffd080;
            }
            .qa-stat-box {
                padding: 8px 10px;
                border-radius: 12px;
                background: rgba(255, 255, 255, 0.05);
                border: 1px solid rgba(255, 255, 255, 0.1);
                font-size: 11.5px;
                line-height: 1.45;
                color: #cbd5e1;
                font-variant-numeric: slashed-zero;
            }
            .qa-input {
                width: 100%;
                box-sizing: border-box;
                padding: 8px 10px;
                border-radius: 10px;
                border: 1px solid rgba(255, 255, 255, 0.16);
                background: rgba(255, 255, 255, 0.08);
                color: #fff;
                font-size: 12px;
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
                background: rgba(255, 255, 255, 0.05);
                border: 1px solid rgba(255, 255, 255, 0.1);
                font-size: 11px;
                font-family: monospace;
            }
            .qa-ls-info {
                min-width: 0;
                flex: 1;
            }
            .qa-ls-k {
                font-weight: 700;
                color: #f8fafc;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .qa-ls-v {
                color: #94a3b8;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .qa-status {
                padding: 7px 14px;
                font-size: 11px;
                color: #9ba3b5;
                border-top: 1px solid rgba(255, 255, 255, 0.08);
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
            addBtn('View: Folders', () => { window.app?.goToMobileView?.('folders'); setStatus('Switched to Folders'); });
            addBtn('View: Notes', () => { window.app?.goToMobileView?.('notes'); setStatus('Switched to Notes'); });
            addBtn('View: Editor', () => { window.app?.goToMobileView?.('editor'); setStatus('Switched to Editor'); });
            addBtn('Open Settings', () => { window.navigateToSettings ? window.navigateToSettings() : (window.location.href = './settings.html'); });
            addBtn('Open User Guide', () => { window.location.href = './src/pages/guide.html'; });
            addBtn('New Note', () => { window.app?.createNewNote?.(); setStatus('Created new note'); });
            addBtn('New Folder', () => { window.app?.createNewFolder?.(); setStatus('Opened New Folder flow'); });
            addBtn('Toggle Multi-Select', () => { window.app?.toggleMultiSelect?.(); setStatus('Toggled Multi-Select'); });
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
            addBtn('Toggle Uni Collapse', () => {
                document.body.classList.toggle('exp-uni-nav-collapsed');
                setStatus('Toggled Uni Nav collapsed state');
            });
        } else if (activeTab === 'theme') {
            const curUi = document.documentElement.getAttribute('data-ui') || 'ios';
            const curTheme = document.documentElement.getAttribute('data-theme') || 'dark';
            const glisseOn = document.documentElement.getAttribute('data-ios-glisse') === 'true';
            ['ios', 'md3e', 'nothing'].forEach((ui) => {
                addBtn(`UI: ${ui.toUpperCase()}`, () => {
                    localStorage.setItem('ui-theme', ui);
                    document.documentElement.setAttribute('data-ui', ui);
                    window.GlisseIOS?.sync?.();
                    window.app?.syncUniNavBar?.();
                    setStatus(`UI -> ${ui}`);
                }, { active: curUi === ui });
            });
            addBtn(`Mode: ${curTheme.toUpperCase()}`, () => {
                const next = curTheme === 'dark' ? 'light' : 'dark';
                localStorage.setItem('notozApp_theme', next);
                document.documentElement.setAttribute('data-theme', next);
                window.GlisseIOS?.sync?.();
                setStatus(`Theme -> ${next}`);
            }, { active: curTheme === 'dark' });
            addBtn(`Glisse: ${glisseOn ? 'ON' : 'OFF'}`, () => {
                const next = glisseOn ? 'og' : 'glisse';
                localStorage.setItem('notozApp_lg_engine', next);
                localStorage.setItem('notozApp_glisse_ios_enabled', 'true');
                window.GlisseIOS?.sync?.();
                setStatus(`Glass engine -> ${next}`);
            }, { active: glisseOn });
            addBtn(`Readability: ${isBoolOn('notozApp_glisse_readability_enabled') ? 'ON' : 'OFF'}`, () => {
                const n = toggleBoolKey('notozApp_glisse_readability_enabled');
                window.GlisseIOS?.sync?.();
                setStatus(`Glisse Readability ${n ? 'ON' : 'OFF'}`);
            }, { active: isBoolOn('notozApp_glisse_readability_enabled') });
            addBtn('Open Theme Page', () => { window.location.href = './src/pages/theme.html'; });
            addBtn('Open Wallpapers', () => { window.location.href = './src/pages/wallpaper.html'; });
        } else if (activeTab === 'popups') {
            addBtn('Update Pop-up', () => {
                window.NotozUpdatePrompt?.preview?.({ isStale: false, remoteVer: '2.7.08' });
                setStatus('Opened Update Available pop-up');
            });
            addBtn('Stale Build Pop-up', () => {
                window.NotozUpdatePrompt?.preview?.({ isStale: true, staleDays: 36, remoteVer: null });
                setStatus('Opened Build Stale pop-up');
            }, { warn: true });
            addBtn('Alert Dialog', () => {
                window.app?.showAlert?.('QA Alert', 'Testing standard alert dialog styling & contrast.');
                setStatus('Opened Alert dialog');
            });
            addBtn('Confirm Dialog', () => {
                window.app?.showConfirm?.('QA Confirm', 'Confirm action layout & button wrapping test.');
                setStatus('Opened Confirm dialog');
            });
            addBtn('Prompt Dialog', () => {
                window.app?.showPrompt?.('QA Prompt', 'Enter sample folder or note name:', 'Test Input');
                setStatus('Opened Prompt dialog');
            });
            addBtn('Profile Sheet', () => {
                document.querySelector('#notozUniNavBar [data-uni-action="account"]')?.click();
                setStatus('Opened Profile sheet');
            });
            addBtn('Quick-Jump Sheet', () => {
                const bar = document.getElementById('notozUniNavBar');
                if (bar) {
                    bar.dispatchEvent(new CustomEvent('contextmenu', { bubbles: true, cancelable: true }));
                }
                setStatus('Triggered Quick-Jump sheet');
            });
            addBtn('Folder Picker', () => {
                document.querySelector('.folder-title-switcher, #mobileFolderTitleBtn')?.click();
                setStatus('Opened Folder picker');
            });
            addBtn('Account Dropdown', () => {
                const btn = document.getElementById('accountBtn');
                if (btn) window.app?.toggleDropdown?.(new MouseEvent('click'), 'accountDropdown', 'accountBtn');
                setStatus('Toggled Account dropdown');
            });
            addBtn('Share Dropdown', () => {
                window.app?.toggleShareDropdownFromMobile?.(new MouseEvent('click'));
                setStatus('Toggled Share dropdown');
            });
            addBtn('Image Source Sheet', () => {
                document.getElementById('imageSourceActionSheet')?.classList.add('active');
                setStatus('Opened Image Source sheet');
            });
            addBtn('Locked Folder PIN', () => {
                window.LFEngine?.promptUnlock?.();
                setStatus('Triggered Locked Folder PIN prompt');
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
        } else if (activeTab === 'perf') {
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
                window.app?.syncUniNavBar?.();
                window.GlisseIOS?.sync?.();
                setStatus('Re-synced Account, Uni Nav & Glisse');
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
            stat.textContent = `Notes: ${notes.length} (${pending} pending) · Folders: ${folders.length} · localStorage: ${localStorage.length} keys (${(bytes / 1024).toFixed(1)} KB)`;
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
                    ui: document.documentElement.getAttribute('data-ui'),
                    theme: document.documentElement.getAttribute('data-theme'),
                    glisse: document.documentElement.getAttribute('data-ios-glisse'),
                    viewport: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}x`,
                    notes: notes.length,
                    folders: folders.length,
                    pending,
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
            addBtn('Viewport Probe', () => {
                const vv = window.visualViewport ? `vv=${Math.round(window.visualViewport.height)}px` : 'no-vv';
                setStatus(`${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x · ${vv} · online=${navigator.onLine}`);
            });
            addBtn('Clear Outlines', () => {
                outlineMode = false;
                document.documentElement.classList.remove('qa-layout-outlines');
                setStatus('Cleared layout outlines');
            });
        }
    }

    function startFpsLoop(panel) {
        if (fpsRaf) cancelAnimationFrame(fpsRaf);
        fpsFrames = 0;
        fpsLast = performance.now();
        const tick = (now) => {
            if (!panel.classList.contains('open')) {
                fpsRaf = null;
                return;
            }
            fpsFrames += 1;
            if (now - fpsLast >= 600) {
                currentFps = String(Math.round((fpsFrames * 1000) / (now - fpsLast)));
                fpsFrames = 0;
                fpsLast = now;
                const meta = panel.querySelector('.qa-meta');
                if (meta) {
                    const ui = document.documentElement.getAttribute('data-ui') || 'ios';
                    const th = document.documentElement.getAttribute('data-theme') || 'dark';
                    meta.textContent = `${ui}/${th} · ${currentFps} fps · ${window.innerWidth}×${window.innerHeight}`;
                }
            }
            fpsRaf = requestAnimationFrame(tick);
        };
        fpsRaf = requestAnimationFrame(tick);
    }

    function makeFabDraggable(fab, onTap) {
        let startX = 0, startY = 0, origRight = 14, origBottom = 136, moved = false;
        fab.addEventListener('pointerdown', (e) => {
            fab.setPointerCapture(e.pointerId);
            startX = e.clientX;
            startY = e.clientY;
            origRight = parseFloat(fab.style.right || '14');
            origBottom = parseFloat(fab.style.bottom || '136');
            moved = false;
        });
        fab.addEventListener('pointermove', (e) => {
            if (!fab.hasPointerCapture(e.pointerId)) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
            if (!moved) return;
            fab.style.right = `${Math.max(8, Math.min(window.innerWidth - 70, origRight - dx))}px`;
            fab.style.bottom = `${Math.max(16, Math.min(window.innerHeight - 60, origBottom - dy))}px`;
        });
        fab.addEventListener('pointerup', (e) => {
            if (fab.hasPointerCapture(e.pointerId)) fab.releasePointerCapture(e.pointerId);
            if (!moved) onTap();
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
                    <span>QA Toolkit</span>
                    <span class="qa-meta"></span>
                    <button type="button" class="qa-close">Close</button>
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

            panel.querySelector('.qa-close')?.addEventListener('click', () => {
                panel.classList.remove('open');
                setTimeout(() => { if (!panel.classList.contains('open')) panel.hidden = true; }, 200);
            });
            panel.querySelectorAll('[data-qa-tab]').forEach((t) => {
                t.addEventListener('click', () => {
                    activeTab = t.dataset.qaTab;
                    panel.querySelectorAll('[data-qa-tab]').forEach((el) => el.classList.toggle('active', el === t));
                    renderBody();
                });
            });
        }

        if (!fab) {
            fab = document.createElement('button');
            fab.id = FAB_ID;
            fab.type = 'button';
            fab.textContent = 'QA Toolkit';
            document.body.appendChild(fab);
            makeFabDraggable(fab, () => {
                const isOpen = panel.classList.contains('open');
                if (isOpen) {
                    panel.classList.remove('open');
                    setTimeout(() => { if (!panel.classList.contains('open')) panel.hidden = true; }, 200);
                } else {
                    panel.hidden = false;
                    renderBody();
                    requestAnimationFrame(() => {
                        panel.classList.add('open');
                        startFpsLoop(panel);
                    });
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
