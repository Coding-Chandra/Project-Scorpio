/**
 * Centralized settings state store for Notoz (main app, settings iframe, and subpages).
 * Synchronizes reads/writes across localStorage, same-tab CustomEvents, BroadcastChannel,
 * and parent/iframe postMessage boundaries.
 */
(function (global) {
    'use strict';

    const CHANNEL_NAME = 'notoz-settings-sync';
    const EVENT_NAME = 'notoz-settings-changed';
    let channel = null;

    try {
        if (typeof BroadcastChannel === 'function') {
            channel = new BroadcastChannel(CHANNEL_NAME);
        }
    } catch (_) {
        channel = null;
    }

    function dispatchLocal(key, value) {
        try {
            global.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { key, value } }));
        } catch (_) {}
    }

    const NotozSettingsStore = {
        get(key, fallback = null) {
            try {
                const raw = global.localStorage.getItem(key);
                return raw === null ? fallback : raw;
            } catch (_) {
                return fallback;
            }
        },

        getBool(key, defaultOn = false) {
            const raw = this.get(key, null);
            return defaultOn ? raw !== 'false' : raw === 'true';
        },

        set(key, value) {
            const str = String(value);
            try {
                global.localStorage.setItem(key, str);
            } catch (_) {}

            dispatchLocal(key, str);

            if (channel) {
                try {
                    channel.postMessage({ key, value: str });
                } catch (_) {}
            }

            if (global.parent && global.parent !== global) {
                try {
                    global.parent.postMessage(
                        { type: 'NOTOZ_SETTING_CHANGED', key, value: str },
                        global.location.origin
                    );
                } catch (_) {}
            }
            return str;
        },

        subscribe(keys, callback) {
            const keySet = Array.isArray(keys) ? new Set(keys) : keys ? new Set([keys]) : null;
            const matches = (k) => !keySet || !k || keySet.has(k);

            const onStorage = (e) => {
                if (matches(e.key)) callback(e.key, e.newValue);
            };
            const onCustom = (e) => {
                const detail = e.detail || {};
                if (matches(detail.key)) callback(detail.key, detail.value);
            };
            const onChannel = (e) => {
                const data = e.data || {};
                if (matches(data.key)) callback(data.key, data.value);
            };

            global.addEventListener('storage', onStorage);
            global.addEventListener(EVENT_NAME, onCustom);
            if (channel) channel.addEventListener('message', onChannel);

            return () => {
                global.removeEventListener('storage', onStorage);
                global.removeEventListener(EVENT_NAME, onCustom);
                if (channel) channel.removeEventListener('message', onChannel);
            };
        },
    };

    global.NotozSettingsStore = NotozSettingsStore;
})(window);
