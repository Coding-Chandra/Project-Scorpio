/**
 * Main-app Update & Stale-Build Pop-up Notification Menu
 * Checks build age (> 30 days = stale) and remote OTA/APK availability silently after launch,
 * then presents a theme-aware pop-up menu when an update is available or the build is stale.
 */
(function () {
    'use strict';

    const MANIFEST_URL = 'https://github.com/Coding-Chandra/Project-Scorpio/releases/download/ota/latest.json';
    const DISMISS_VER_KEY = 'notozApp_update_prompt_dismissed_ver';
    const DISMISS_STALE_KEY = 'notozApp_stale_prompt_dismissed_at';
    const STALE_DAYS = 30;
    const STALE_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
    const MODAL_ID = 'notozMainUpdateModal';

    function isNewer(a, b) {
        const pa = String(a || '').replace(/^v/i, '').split('.').map(Number);
        const pb = String(b || '').replace(/^v/i, '').split('.').map(Number);
        for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
            const x = pa[i] || 0;
            const y = pb[i] || 0;
            if (x !== y) return x > y;
        }
        return false;
    }

    async function readLocalBuildInfo() {
        let version = window.__NOTOZ_VERSION || '2.7.07';
        let buildDate = null;
        try {
            const res = await fetch('../version.json', { cache: 'no-store' });
            if (res.ok) {
                const data = await res.json();
                if (data.version) version = data.version;
                if (data['date-last-build']) buildDate = data['date-last-build'];
            }
        } catch (_) {}

        try {
            const plugins = window.Capacitor?.Plugins || {};
            if (plugins.CapacitorUpdater?.current) {
                const cur = await plugins.CapacitorUpdater.current();
                if (cur?.bundle?.version && cur.bundle.version !== 'builtin') {
                    version = cur.bundle.version;
                }
            }
        } catch (_) {}

        return { version: String(version).replace(/^v/i, ''), buildDate };
    }

    function injectStyles() {
        if (document.getElementById('notozMainUpdateStyles')) return;
        const style = document.createElement('style');
        style.id = 'notozMainUpdateStyles';
        style.textContent = `
            #${MODAL_ID} {
                position: fixed;
                inset: 0;
                z-index: 10050;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 20px;
                background: rgba(8, 10, 14, 0.56);
                backdrop-filter: blur(12px);
                -webkit-backdrop-filter: blur(12px);
                opacity: 0;
                pointer-events: none;
                transition: opacity 0.22s ease;
            }
            #${MODAL_ID}.open {
                opacity: 1;
                pointer-events: auto;
            }
            #${MODAL_ID}[hidden] {
                display: none;
            }
            .notoz-upd-card {
                width: min(380px, 100%);
                border-radius: 22px;
                padding: 20px;
                background: var(--bg-secondary, #1c1c1e);
                color: var(--text-main, #ffffff);
                border: 1px solid var(--sep, rgba(128, 128, 128, 0.24));
                box-shadow: 0 24px 60px rgba(0, 0, 0, 0.42);
                transform: translateY(10px) scale(0.97);
                transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
                font-family: inherit;
            }
            #${MODAL_ID}.open .notoz-upd-card {
                transform: translateY(0) scale(1);
            }
            .notoz-upd-badge {
                display: inline-flex;
                align-items: center;
                padding: 3px 10px;
                border-radius: 999px;
                font-size: 11px;
                font-weight: 700;
                letter-spacing: 0.03em;
                margin-bottom: 10px;
                background: color-mix(in srgb, var(--accent, #0a84ff) 18%, transparent);
                color: var(--accent, #0a84ff);
            }
            .notoz-upd-badge.stale {
                background: rgba(255, 159, 10, 0.18);
                color: #ff9f0a;
            }
            .notoz-upd-title {
                margin: 0 0 6px;
                font-size: 19px;
                font-weight: 700;
                line-height: 1.25;
            }
            .notoz-upd-meta {
                margin: 0 0 12px;
                font-size: 13px;
                line-height: 1.45;
                color: var(--text-dim, #8e8e93);
                font-variant-numeric: slashed-zero;
            }
            .notoz-upd-notes {
                margin: 0 0 16px;
                padding-left: 18px;
                font-size: 13px;
                line-height: 1.45;
                color: var(--text-main, #ffffff);
            }
            .notoz-upd-notes li + li {
                margin-top: 4px;
            }
            .notoz-upd-actions {
                display: flex;
                flex-direction: column;
                gap: 8px;
            }
            .notoz-upd-btn {
                width: 100%;
                border: 0;
                border-radius: 14px;
                padding: 12px 16px;
                font-size: 15px;
                font-weight: 600;
                white-space: nowrap;
                cursor: pointer;
                font-family: inherit;
                transition: transform 0.14s ease, opacity 0.14s ease;
            }
            .notoz-upd-btn:active {
                transform: scale(0.98);
            }
            .notoz-upd-btn-primary {
                background: var(--accent, #0a84ff);
                color: #ffffff;
            }
            .notoz-upd-btn-secondary {
                background: color-mix(in srgb, var(--text-main, #ffffff) 10%, transparent);
                color: var(--text-main, #ffffff);
            }
        `;
        document.head.appendChild(style);
    }

    function showUpdateModal({ isStale, staleDays, currentVer, buildDate, remoteVer, changelog }) {
        injectStyles();
        let modal = document.getElementById(MODAL_ID);
        if (modal) modal.remove();

        modal = document.createElement('div');
        modal.id = MODAL_ID;
        modal.hidden = true;
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'notozUpdTitle');

        const hasNewer = Boolean(remoteVer);
        const badgeClass = isStale ? 'notoz-upd-badge stale' : 'notoz-upd-badge';
        const badgeText = isStale
            ? `Build Stale · ${staleDays}d old`
            : `Update Available · v${remoteVer}`;

        const titleText = hasNewer && isStale
            ? `Update to v${remoteVer}`
            : hasNewer
              ? `Notoz v${remoteVer} is ready`
              : 'Your build is stale';

        const descText = hasNewer
            ? `You're on v${currentVer}${buildDate ? ` (built ${buildDate})` : ''}. Update now for the latest improvements and fixes.`
            : `This build (v${currentVer}, built ${buildDate}) is over a month old. Check Updates in Settings for the latest release.`;

        const notesHtml = Array.isArray(changelog) && changelog.length
            ? `<ul class="notoz-upd-notes">${changelog.slice(0, 3).map((item) => `<li>${String(item).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</li>`).join('')}</ul>`
            : '';

        modal.innerHTML = `
            <div class="notoz-upd-card">
                <span class="${badgeClass}">${badgeText}</span>
                <h2 id="notozUpdTitle" class="notoz-upd-title">${titleText}</h2>
                <p class="notoz-upd-meta">${descText}</p>
                ${notesHtml}
                <div class="notoz-upd-actions">
                    <button type="button" class="notoz-upd-btn notoz-upd-btn-primary" id="notozUpdOpenBtn">
                        ${hasNewer ? 'Update Now' : 'Check for Updates'}
                    </button>
                    <button type="button" class="notoz-upd-btn notoz-upd-btn-secondary" id="notozUpdLaterBtn">
                        Remind Me Later
                    </button>
                </div>
            </div>
        `;

        const closeModal = () => {
            modal.classList.remove('open');
            try {
                if (hasNewer) localStorage.setItem(DISMISS_VER_KEY, remoteVer);
                if (isStale) localStorage.setItem(DISMISS_STALE_KEY, String(Date.now()));
            } catch (_) {}
            setTimeout(() => {
                if (!modal.classList.contains('open')) modal.remove();
            }, 240);
        };

        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });
        document.addEventListener('keydown', function onEsc(e) {
            if (e.key === 'Escape') {
                document.removeEventListener('keydown', onEsc);
                closeModal();
            }
        });

        document.body.appendChild(modal);
        modal.querySelector('#notozUpdOpenBtn')?.addEventListener('click', () => {
            closeModal();
            if (typeof window.navigateToSettings === 'function') {
                window.navigateToSettings();
            } else {
                window.location.href = './settings.html';
            }
        });
        modal.querySelector('#notozUpdLaterBtn')?.addEventListener('click', closeModal);

        modal.hidden = false;
        requestAnimationFrame(() => modal.classList.add('open'));
    }

    async function runCheck() {
        if (localStorage.getItem('app_notifications_disabled') === 'true') return;

        const { version: currentVer, buildDate } = await readLocalBuildInfo();

        let isStale = false;
        let staleDays = 0;
        if (buildDate) {
            const parsed = Date.parse(buildDate);
            if (!Number.isNaN(parsed)) {
                staleDays = Math.floor((Date.now() - parsed) / 86400000);
                isStale = staleDays > STALE_DAYS;
            }
        }

        let remoteVer = null;
        let changelog = [];
        if (navigator.onLine) {
            try {
                const res = await fetch(MANIFEST_URL, { cache: 'no-store' });
                if (res.ok) {
                    const manifest = await res.json();
                    const cand = String(manifest.version || '').replace(/^v/i, '');
                    if (cand && isNewer(cand, currentVer)) {
                        remoteVer = cand;
                        if (Array.isArray(manifest.changelog)) changelog = manifest.changelog;
                    }
                }
            } catch (_) {}
        }

        const dismissedVer = localStorage.getItem(DISMISS_VER_KEY);
        const dismissedStaleAt = Number(localStorage.getItem(DISMISS_STALE_KEY) || 0);
        const staleDue = isStale && (Date.now() - dismissedStaleAt > STALE_SNOOZE_MS);
        const updateDue = Boolean(remoteVer && remoteVer !== dismissedVer);

        if (updateDue || staleDue) {
            showUpdateModal({
                isStale,
                staleDays,
                currentVer,
                buildDate,
                remoteVer: updateDue ? remoteVer : null,
                changelog,
            });
        }
    }

    window.NotozUpdatePrompt = {
        preview(opts = {}) {
            showUpdateModal({
                isStale: Boolean(opts.isStale),
                staleDays: opts.staleDays || 34,
                currentVer: opts.currentVer || '2.7.07',
                buildDate: opts.buildDate || '2026-11-10',
                remoteVer: opts.remoteVer !== undefined ? opts.remoteVer : '2.7.08',
                changelog: opts.changelog || [
                    'Universal Bottom Nav Bar icon-only mode & live PFP',
                    'Dynamic User Guide carousels & offline Settings fix',
                    'On-Screen QA Toolkit for live testing',
                ],
            });
        },
        runCheck,
    };

    window.addEventListener('load', () => {
        setTimeout(() => {
            runCheck().catch(() => {});
        }, 2500);
    });
})();
