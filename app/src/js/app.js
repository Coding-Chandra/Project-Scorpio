// ============================================================================
// PROJECT SCORPIO - NOTOZ (NOTES APP)
// Mobile Web Version 
// ============================================================================

// ============================================================================
// 1. CONFIGURATION & INITIALIZATION
// ============================================================================

const SUPABASE_URL = 'https://scorpio-native-app.webg.workers.dev';
const SUPABASE_ANON_KEY = 'sb_publishable_mAXfLlr54xCYHL4aXCnRmg_0BULcwxs';

const NOTES_TABLE = 'notes';
const FOLDERS_TABLE = 'folders';

let CURRENT_USER_ID = null;

// ============================================================================
// NOTE CONTENT SANITIZATION
// Every place decrypted/synced note HTML is written into the DOM must go
// through this first. Requires DOMPurify to be loaded on the page BEFORE
// this script (e.g. <script src="https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.1.6/purify.min.js"></script>).
// ============================================================================
const NOTE_HTML_ALLOWED_TAGS = [
    'div', 'br', 'p', 'h1', 'h2', 'h3',
    'span', 'b', 'strong', 'i', 'em', 'u', 'strike', 's', 'del', 'ins',
    'small', 'mark', 'sub', 'sup', 'a', 'img',
    'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'figure', 'figcaption'
];
const NOTE_HTML_ALLOWED_ATTR = [
    'style', 'class', 'contenteditable', 'href', 'target', 'rel',
    'src', 'alt', 'title', 'width', 'height', 'colspan', 'rowspan',
    'data-full-src'
];

function sanitizeNoteHtml(html) {
    if (!html) return '';
    if (typeof DOMPurify === 'undefined') {
        // Fail safe: if the sanitizer didn't load, strip ALL markup rather
        // than risk rendering unsanitized HTML. Degraded formatting is far
        // better than an XSS hole.
        console.error('[Security] DOMPurify not loaded — rendering note content as plain text.');
        return Utils.escapeHtml(Utils.stripHtml(html));
    }
    return DOMPurify.sanitize(html, {
        ALLOWED_TAGS: NOTE_HTML_ALLOWED_TAGS,
        ALLOWED_ATTR: NOTE_HTML_ALLOWED_ATTR
    });
}

// Supabase client (safe init)
const supabaseClient = (() => {
    if (window.supabase) {
        return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
    return {
        auth: {
            getSession: async () => ({ data: { session: null } }),
            signOut: async () => ({ error: null })
        }
    };
})();

// ============================================================================
// 2. UTILITY FUNCTIONS (general helpers, formatting, sanitization, etc.)
// ============================================================================

const Utils = {
    uuid: () => Date.now().toString(36) + Math.random().toString(36).substr(2),
    formatDateTime: (isoString) => {
        const date = new Date(isoString);
        return date.toLocaleDateString('en-US', {
            month: 'long', day: 'numeric', year: 'numeric'
        }) + ' at ' + date.toLocaleTimeString('en-US', {
            hour: 'numeric', minute: '2-digit'
        });
    },
    formatListDate: (isoString) => {
        const date = new Date(isoString);
        const now = new Date();
        const isToday = date.toDateString() === now.toDateString();
        if (isToday) return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        return date.toLocaleDateString();
    },
    stripHtml: (html) => {
        const tmp = document.createElement('DIV');
        tmp.innerHTML = html;
        return tmp.textContent || tmp.innerText || '';
    },
    sanitizeFilename: (name) => name.replace(/[^a-z0-9]/gi, '_').toLowerCase(),
    escapeHtml: (str) => (str || '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch] || ch))
};

// ============================================================================
// 3. CRYPTOGRAPHY & ENCRYPTION HELPERS
// ============================================================================

function _b64Encode(buf) {
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}

function _b64Decode(str) {
    const bin = atob(str || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
}

const OLD_STATIC_SALT = 'notesapp_v1_salt';
const OLD_ITERATIONS   = 200000;
const NEW_ITERATIONS   = 600000;

async function deriveKeyFromPassword(password, salt, iterations = NEW_ITERATIONS) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
        'raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']
    );
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: enc.encode(salt), iterations, hash: 'SHA-256' },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

function _genSaltB64(len = 16) {
    return _b64Encode(crypto.getRandomValues(new Uint8Array(len)));
}

// ---------------------------------------------------------
// 🔒 Session key storage — IndexedDB, non-extractable CryptoKey
// (mirrors login.js — reads the key that login.js already imported)
// ---------------------------------------------------------
const KEY_DB_NAME = 'notoz_session';
const KEY_STORE = 'keys';

function _openKeyDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(KEY_DB_NAME, 1);
        req.onupgradeneeded = () => {
            req.result.createObjectStore(KEY_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function getSessionMasterKey() {
    const db = await _openKeyDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(KEY_STORE, 'readonly');
        const req = tx.objectStore(KEY_STORE).get('masterKey');
        req.onsuccess = () => resolve(req.result || null); // CryptoKey object or null
        req.onerror = () => reject(req.error);
    });
}

async function clearSessionMasterKey() {
    const db = await _openKeyDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(KEY_STORE, 'readwrite');
        tx.objectStore(KEY_STORE).delete('masterKey');
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
    });
}

// Full sign-out: clears decrypt queue/cache, in-memory key cache, the
// IndexedDB-stored master key, AND ends the Supabase session. This is the
// one function anything on this page (including security-monitor.js)
// should call for a real, complete logout — mirrors settings.js's
// performFullSignOut() so the same global name works on every page.
async function performFullSignOut() {
    if (typeof DecryptQueue !== 'undefined') DecryptQueue.abort();
    if (typeof _decryptCache !== 'undefined') _decryptCache.clear();
    if (typeof clearCryptoKeyCache === 'function') clearCryptoKeyCache();
    await clearSessionMasterKey();

    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
}
window.performFullSignOut = performFullSignOut;

async function encryptWithMasterKey(plaintext) {
    if (!plaintext) return '';
    const key = await getSessionMasterKey();
    if (!key) throw new Error('Master key not available locally.');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext));
    return `enc:${_b64Encode(iv)}:${_b64Encode(ct)}`;
}

async function decryptWithMasterKey(stored) {
    if (!stored) return '';
    if (!stored.startsWith('enc:')) return stored;
    const key = await getSessionMasterKey();
    if (!key) throw new Error('Master key not available locally.');
    const [, ivB64, ctB64] = stored.split(':');
    const iv = _b64Decode(ivB64);
    const ct = _b64Decode(ctB64);
    const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return new TextDecoder().decode(dec);
}

// ============================================================================
// A. SESSION CRYPTO CACHE
// Import the master CryptoKey once. Every decrypt call reuses it.
// ============================================================================

let _cachedDecryptKey = null;   // CryptoKey object, lives for the session
let _cachedEncryptKey = null;

/**
 * Get (or import) the session decrypt key.
 * Falls back gracefully if master key bytes aren't in localStorage yet.
 */
async function _getDecryptKey() {
    if (_cachedDecryptKey) return _cachedDecryptKey;
    const key = await getSessionMasterKey();
    if (!key) return null;
    _cachedDecryptKey = key;
    return _cachedDecryptKey;
}

async function _getEncryptKey() {
    if (_cachedEncryptKey) return _cachedEncryptKey;
    const key = await getSessionMasterKey();
    if (!key) return null;
    _cachedEncryptKey = key;
    return _cachedEncryptKey;
}

/**
 * Fast decrypt — reuses cached CryptoKey, no localStorage read per call.
 * Drop-in replacement for decryptWithMasterKey() for internal queue use.
 */
async function _fastDecrypt(stored) {
    if (!stored || !stored.startsWith('enc:')) return stored || '';
    const key = await _getDecryptKey();
    if (!key) throw new Error('Master key not available locally.');
    const [, ivB64, ctB64] = stored.split(':');
    const iv = _b64Decode(ivB64);
    const ct = _b64Decode(ctB64);
    const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return new TextDecoder().decode(dec);
}

/**
 * Fast encrypt — reuses cached CryptoKey.
 */
async function _fastEncrypt(plaintext) {
    if (!plaintext) return '';
    const key = await _getEncryptKey();
    if (!key) throw new Error('Master key not available');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext)
    );
    return `enc:${_b64Encode(iv)}:${_b64Encode(ct)}`;
}

/** Call this on logout to clear the session key cache */
function clearCryptoKeyCache() {
    _cachedDecryptKey = null;
    _cachedEncryptKey = null;
}


// ============================================================================
// B. SESSION DECRYPT CACHE
// Once a note is fully decrypted, store title+content here.
// Reopening the same note = instant, zero re-decrypt.
// ============================================================================

const _decryptCache = new Map(); // noteId → { title, content, preview }


// ============================================================================
// C. PRIORITY DECRYPT QUEUE
// Two-lane queue:
//   lane 0 = urgent   (note the user just opened)
//   lane 1 = normal   (full content, background, newest→oldest)
// Max 2 concurrent AES-GCM ops. Urgent work starts immediately; background work
// waits for an idle callback when available.
// ============================================================================

const DecryptQueue = (() => {
    const _urgent  = [];   // { noteId, resolve, reject, type: 'full' }
    const _normal  = [];   // same shape
    let _running   = 0;
    const MAX_CONCURRENT = 2;
    let _scheduledRun = null;
    let _aborted = false;

    function _enqueue(lane, noteId, type) {
        // Deduplicate — don't add same note twice to same lane
        const list = lane === 0 ? _urgent : _normal;
        if (list.some(i => i.noteId === noteId && i.type === type)) return Promise.resolve(null);
        return new Promise((resolve, reject) => {
            list.push({ noteId, resolve, reject, type });
            _scheduleRun();
        });
    }

    function _scheduleRun() {
        if (_running >= MAX_CONCURRENT) return;
        const urgent = _urgent.length > 0;

        if (_scheduledRun) {
            if (!urgent || !_scheduledRun.isIdle) return;
            if (typeof cancelIdleCallback === 'function') {
                cancelIdleCallback(_scheduledRun.id);
            }
            _scheduledRun = null;
        }

        const scheduledRun = { id: null, isIdle: false };
        _scheduledRun = scheduledRun;

        if (urgent) {
            scheduledRun.id = setTimeout(() => _run(undefined, scheduledRun), 0);
        } else if (typeof requestIdleCallback !== 'undefined') {
            scheduledRun.isIdle = true;
            scheduledRun.id = requestIdleCallback(
                deadline => _run(deadline, scheduledRun),
                { timeout: 800 }
            );
        } else {
            scheduledRun.id = setTimeout(() => _run(undefined, scheduledRun), 0);
        }
    }

    async function _run(deadline, scheduledRun) {
        if (_scheduledRun !== scheduledRun) return;
        _scheduledRun = null;
        if (_aborted) return;

        // Drain as many as we can within the idle window (or just run if setTimeout)
        const hasTime = () => deadline?.timeRemaining
            ? deadline.timeRemaining() > 5
            : true;

        while (_running < MAX_CONCURRENT && (_urgent.length || _normal.length) && hasTime()) {
            const item = _urgent.shift() || _normal.shift();
            if (!item) break;
            _running++;
            _processItem(item).finally(() => {
                _running--;
                _scheduleRun();
            });
        }

        // If there's still work and we're over the time budget, reschedule
        if (_urgent.length || _normal.length) {
            _scheduleRun();
        }
    }

    async function _processItem(item) {
        if (_aborted) { item.resolve(null); return; }

        // Check session cache first
        const cached = _decryptCache.get(item.noteId);
        if (cached && (item.type === 'preview' ? cached.preview !== undefined : cached.content !== undefined)) {
            item.resolve(cached);
            return;
        }

        // Find note in app.notes
        const note = app._getNoteById(item.noteId);
        if (!note) { item.resolve(null); return; }

        try {
            let changed = false;

            if (item.type === 'preview') {
                // Decrypt title + first ~120 chars of content only
                let title = note.title;
                let preview = '';

                if (title?.startsWith('enc:')) {
                    title = await _fastDecrypt(title);
                    changed = true;
                }

                if (note.content?.startsWith('enc:')) {
                    // Decrypt just enough for a preview — we only need the first chunk.
                    // Full AES-GCM decrypts the whole ciphertext anyway, but we truncate
                    // the result so we're not holding the entire note in memory twice.
                    const full = await _fastDecrypt(note.content);
                    preview = full.substring(0, 120);
                    changed = true;
                } else {
                    preview = (note.content || '').substring(0, 120);
                }

                // Store preview separately, don't touch note.content yet
                note._preview = { title, preview };
                note._previewDecrypted = true;

                const entry = _decryptCache.get(item.noteId) || {};
                entry.title = title;
                entry.preview = preview;
                _decryptCache.set(item.noteId, entry);

                // Update the title on the note object (titles are always shown)
                if (changed) note.title = title;

                // Patch just the list item — no full re-render
                app.updateNoteItemInList(note.id);
                item.resolve({ title, preview });

            } else {
                // Full decrypt
                let title = note.title;
                let content = note.content;

                if (title?.startsWith('enc:'))   title   = await _fastDecrypt(title);
                if (content?.startsWith('enc:')) content = await _fastDecrypt(content);

                note.title   = title;
                note.content = content;
                note._decrypted = true;
                note._previewDecrypted = true;

                _decryptCache.set(item.noteId, {
                    title,
                    content,
                    preview: (content || '').substring(0, 120)
                });

                app.updateNoteItemInList(note.id);

                // If this note is currently open, refresh the editor content
                if (app.activeNoteId === note.id) {
                    const contentEl = document.getElementById('noteContentInput');
                    const titleEl   = document.getElementById('noteTitleInput');
                    if (contentEl && document.activeElement !== contentEl) {
                        contentEl.innerHTML = sanitizeNoteHtml(content);
                        if (typeof app.alignLinedEditor === 'function') app.alignLinedEditor();
                    }
                    if (titleEl && document.activeElement !== titleEl) {
                        titleEl.value = title;
                    }
                }

                item.resolve({ title, content });
            }
        } catch (e) {
            console.error('[DecryptQueue] Failed for note:', item.noteId, e);
            item.resolve(null);
        }
    }

    return {
        /**
         * Enqueue URGENT full decrypt (user opened the note).
         * Jumps to front of queue, awaitable.
         */
        priorityFull(noteId) {
            // Remove from normal queue if it's already there
            const idx = _normal.findIndex(i => i.noteId === noteId && i.type === 'full');
            if (idx !== -1) _normal.splice(idx, 1);
            return _enqueue(0, noteId, 'full');
        },

        /**
         * Enqueue background preview decrypt for list view.
         */
        queuePreview(noteId) {
            return _enqueue(1, noteId, 'preview');
        },

        /**
         * Enqueue background full decrypt (low priority).
         */
        queueFull(noteId) {
            return _enqueue(1, noteId, 'full');
        },

        /** Cancel all pending work (e.g. on logout) */
        abort() {
            _aborted = true;
            _urgent.length = 0;
            _normal.length = 0;
            if (_scheduledRun) {
                if (_scheduledRun.isIdle) {
                    if (typeof cancelIdleCallback === 'function') {
                        cancelIdleCallback(_scheduledRun.id);
                    }
                } else {
                    clearTimeout(_scheduledRun.id);
                }
                _scheduledRun = null;
            }
        },

        /** Reset after abort (e.g. re-login) */
        reset() {
            _aborted = false;
        },

        /** Check if a note is fully decrypted in cache */
        isCached(noteId) {
            const c = _decryptCache.get(noteId);
            return !!(c && c.content !== undefined);
        }
    };
})();


// ============================================================================
// 3.1 UNDO/REDO HISTORY MANAGER (Per Note, In-Memory, Session-Only)
// ============================================================================

class UndoRedoManager {
    constructor(maxHistorySize = 50) {
        this.history = [];
        this.currentIndex = -1;
        this.maxHistorySize = maxHistorySize;
        this.isApplyingHistory = false;
    }

    push(state) {
        if (this.isApplyingHistory) return;
        if (this.currentIndex < this.history.length - 1) {
            this.history = this.history.slice(0, this.currentIndex + 1);
        }
        this.history.push({
            title: state.title || '',
            content: state.content || '',
            timestamp: Date.now()
        });
        this.currentIndex++;
        if (this.history.length > this.maxHistorySize) {
            this.history.shift();
            this.currentIndex--;
        }
    }

    undo() {
        if (this.currentIndex > 0) {
            this.currentIndex--;
            return this.history[this.currentIndex];
        }
        return null;
    }

    redo() {
        if (this.currentIndex < this.history.length - 1) {
            this.currentIndex++;
            return this.history[this.currentIndex];
        }
        return null;
    }

    canUndo() { return this.currentIndex > 0; }
    canRedo() { return this.currentIndex < this.history.length - 1; }

    clear() {
        this.history = [];
        this.currentIndex = -1;
    }

    getCurrentState() {
        if (this.currentIndex >= 0 && this.currentIndex < this.history.length) {
            return this.history[this.currentIndex];
        }
        return null;
    }
}

// ============================================================================
// 4. DIALOG CONTROLLER (Reusable, Promise-Based, Supports Input & Custom Callbacks)
// ============================================================================

const AppDialog = {
    overlay: document.getElementById('appDialogOverlay'),
    panel: document.querySelector('#appDialogOverlay .dialog-panel'),
    titleEl: document.getElementById('dialogTitle'),
    msgEl: document.getElementById('dialogMessage'),
    inputEl: document.getElementById('dialogInput'),
    cancelBtn: document.getElementById('dialogCancelBtn'),
    confirmBtn: document.getElementById('dialogConfirmBtn'),
    currentOptions: null,
    currentSource: null,
    lastSourceEl: null,
    lastPointerSource: null,
    activeAnimation: null,

    resolveSource(trigger) {
        const element = trigger && typeof trigger === 'object' && 'getBoundingClientRect' in trigger
            ? trigger
            : null;

        const sourceEl = element || this.lastPointerSource || this.lastSourceEl;
        if (sourceEl && typeof sourceEl.getBoundingClientRect === 'function') {
            const rect = sourceEl.getBoundingClientRect();
            return {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
                width: rect.width,
                height: rect.height,
                element: sourceEl
            };
        }

        if (this.panel) {
            const rect = this.panel.getBoundingClientRect();
            return {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
                width: rect.width,
                height: rect.height,
                element: null
            };
        }

        return {
            x: window.innerWidth / 2,
            y: window.innerHeight / 2,
            width: 0,
            height: 0,
            element: null
        };
    },

    setSource(trigger) {
        const source = this.resolveSource(trigger);
        this.currentSource = source;
        if (source.element) {
            this.lastSourceEl = source.element;
        }
        return source;
    },

    getTransformFromSource(source, rect) {
        if (!rect) {
            rect = this.panel ? this.panel.getBoundingClientRect() : null;
        }
        if (!rect) return { originX: 50, originY: 50, start: 'translate(0px, 0px) scale(0.08, 0.06)' };

        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const deltaX = source.x - centerX;
        const deltaY = source.y - centerY;
        const originX = ((source.x - rect.left) / Math.max(rect.width, 1)) * 100;
        const originY = ((source.y - rect.top) / Math.max(rect.height, 1)) * 100;

        return {
            originX: Math.max(0, Math.min(100, originX)),
            originY: Math.max(0, Math.min(100, originY)),
            start: `translate(${deltaX}px, ${deltaY}px) scale(0.08, 0.06)`,
            end: 'translate(0px, 0px) scale(1, 1)',
            mid1: `translate(${deltaX * 0.18}px, ${deltaY * 0.18}px) scale(0.45, 0.30)`,
            mid2: `translate(${deltaX * 0.05}px, ${deltaY * 0.05}px) scale(0.92, 0.96)`,
            mid3: `translate(${deltaX * 0.02}px, ${deltaY * 0.02}px) scale(1.02, 1.01)`
        };
    },

    cancelActiveAnimation() {
        if (!this.panel) return;
        const animations = this.panel.getAnimations ? this.panel.getAnimations() : [];
        animations.forEach((animation) => {
            try {
                animation.cancel();
            } catch (error) {
                // Ignore cancel errors from older browsers.
            }
        });
        this.activeAnimation = null;
    },

    playAnimation(keyframes, duration, easing) {
        if (!this.panel) return;

        const noAnim = document.documentElement.getAttribute('data-perf-no-animations') === 'true';
        const reducedMotion = noAnim || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        const finalDuration = noAnim ? 1 : (reducedMotion ? Math.min(duration, 120) : duration);
        const finalEasing = reducedMotion ? 'ease-out' : easing;

        this.cancelActiveAnimation();
        this.panel.style.willChange = 'transform';
        this.panel.style.transformOrigin = 'center center';

        const animation = this.panel.animate(keyframes, {
            duration: finalDuration,
            easing: finalEasing,
            fill: 'forwards'
        });

        this.activeAnimation = animation;

        animation.onfinish = () => {
            try { animation.commitStyles?.(); } catch (_) {}
            try { animation.cancel(); } catch (_) {}
            this.panel.style.willChange = 'auto';
            this.activeAnimation = null;
        };
        animation.oncancel = () => {
            this.panel.style.willChange = 'auto';
            this.activeAnimation = null;
        };
    },

    open(opts = {}) {
        const options = opts || {};
        this.currentOptions = options;
        const trigger = options.trigger || options.sourceEl || this.lastPointerSource || null;
        const source = this.setSource(trigger);

        this.titleEl.textContent = options.title || '';

        if (options.message) {
            this.msgEl.textContent = options.message;
            this.msgEl.style.display = 'block';
        } else {
            this.msgEl.style.display = 'none';
        }

        if (options.showInput) {
            this.inputEl.style.display = 'block';
            this.inputEl.placeholder = options.placeholder || '';
            this.inputEl.value = options.defaultValue || '';
            setTimeout(() => this.inputEl.focus(), 10);
        } else {
            this.inputEl.style.display = 'none';
            this.inputEl.value = '';
        }

        this.confirmBtn.textContent = options.confirmLabel || 'OK';
        if (options.destructive) {
            this.confirmBtn.classList.add('destructive');
        } else {
            this.confirmBtn.classList.remove('destructive');
        }

        const rect = this.panel ? this.panel.getBoundingClientRect() : null;
        const motion = this.getTransformFromSource(source, rect);

        if (this.panel) {
            this.panel.style.transformOrigin = `${motion.originX}% ${motion.originY}%`;
            this.panel.style.transform = motion.start;
        }

        this.overlay.classList.add('show');

        requestAnimationFrame(() => {
            const rectAfterShow = this.panel ? this.panel.getBoundingClientRect() : null;
            const motionAfterShow = this.getTransformFromSource(source, rectAfterShow);
            if (this.panel) {
                this.panel.style.transformOrigin = `${motionAfterShow.originX}% ${motionAfterShow.originY}%`;
            }
            this.playAnimation([
                { transform: motionAfterShow.start },
                { transform: motionAfterShow.mid1 },
                { transform: motionAfterShow.mid2 },
                { transform: motionAfterShow.mid3 },
                { transform: motionAfterShow.end }
            ], 620, 'cubic-bezier(.22, 1.12, .28, 1)');
        });
    },

    close() {
        if (!this.overlay || !this.overlay.classList.contains('show')) return;

        const source = this.setSource(this.currentSource?.element || this.lastSourceEl || null);
        const rect = this.panel ? this.panel.getBoundingClientRect() : null;
        const motion = this.getTransformFromSource(source, rect);

        if (this.panel) {
            this.panel.style.transformOrigin = `${motion.originX}% ${motion.originY}%`;
            this.panel.style.transform = motion.end;
        }

        this.playAnimation([
            { transform: motion.end },
            { transform: motion.mid3 },
            { transform: motion.mid2 },
            { transform: motion.mid1 },
            { transform: `translate(${(source.x - (rect ? rect.left + rect.width / 2 : 0))}px, ${(source.y - (rect ? rect.top + rect.height / 2 : 0))}px) scale(0.08, 0.06)` }
        ], 520, 'cubic-bezier(.22, 1.12, .28, 1)');

        setTimeout(() => {
            this.overlay.classList.remove('show');
            this.currentOptions = null;
            this.currentSource = null;
            if (this.panel) {
                this.panel.style.transform = 'none';
                this.panel.style.transformOrigin = 'center center';
            }
        }, 520);
    },

    init() {
        if (!this.overlay) return;

        document.addEventListener('pointerdown', (event) => {
            const target = event.target;
            const sourceEl = target && typeof target.closest === 'function'
                ? target.closest('button, [role="button"], [data-dialog-trigger], .btn, .action-btn, .toolbar-button')
                : null;
            if (sourceEl) {
                this.lastPointerSource = sourceEl;
            }
        }, { passive: true });

        this.cancelBtn.addEventListener('click', () => {
            if (this.currentOptions?.onCancel) this.currentOptions.onCancel();
            this.close();
        });

        this.confirmBtn.addEventListener('click', () => {
            const value = this.inputEl.style.display === 'block' ? this.inputEl.value : null;
            if (this.currentOptions?.onConfirm) this.currentOptions.onConfirm(value);
            this.close();
        });

        this.overlay.addEventListener('click', (e) => {
            if (e.target === this.overlay) {
                if (this.currentOptions?.onCancel) this.currentOptions.onCancel();
                this.close();
            }
        });

        document.addEventListener('keydown', (e) => {
            if (!this.overlay.classList.contains('show')) return;
            if (e.key === 'Escape') {
                if (this.currentOptions?.onCancel) this.currentOptions.onCancel();
                this.close();
            }
            if (e.key === 'Enter' && (this.inputEl === document.activeElement || this.inputEl.style.display !== 'block')) {
                e.preventDefault();
                this.confirmBtn.click();
            }
        });
    }
};

AppDialog.init();

// ============================================================================
// 5. MAIN APP OBJECT - STATE & CORE (Initialization, Data Loading, CRUD Operations, UI Updates)
// ============================================================================

const app = {
    folders: [],
    notes: [],
    currentUser: { id: null, name: '', email: '' },

    activeFolderId: 'all',
    activeNoteId: null,
    searchQuery: '',
    pendingFolderId: null,
    _noteIndex: new Map(),
    _noteIndexSource: null,
    _folderCounts: null,
    _folderCountsSource: null,
    _folderCountsSourceLength: -1,
    ui: {
        isMobile: false,
        mobileView: 'folders',
        mobileViewDirection: 'right',
        theme: 'light',
        multiSelect: false,
        selectedNoteIds: new Set(),
        notesSortMode: 'updated-desc',
        undoRedoManager: null,
        lastSavedState: null,
        debounceTimer: null,
        debounceDelay: 500,
        searchDebounceTimer: null
    },

    // ========================================================================
    // 5.1 INITIALIZATION & AUTHENTICATION (Session Check, Load User Data, Set Theme, Setup Event Listeners)
    // ========================================================================

    async init() {
        // Show loading state
        this.loading.show();
        this.loading.startProgress();

        // Reset decrypt queue on init (handles re-login in same tab)
        DecryptQueue.reset();
        _decryptCache.clear();

        const { data: { session } } = await supabaseClient.auth.getSession();
        if (!session || !session.user) {
            console.warn('No active session found. Redirecting to login.');
            window.location.replace('../index.html');
            return;
        }

        CURRENT_USER_ID = session.user.id;
        console.log(`User ${CURRENT_USER_ID} authenticated. Loading app data...`);

        this.currentUser = {
            id: session.user.id,
            email: session.user.email || '',
            name: (session.user.user_metadata?.full_name || session.user.user_metadata?.name) ||
                (session.user.email ? session.user.email.split('@')[0] : '')
        };
        this.updateAccountUI();

        await this.loadFolders();
        await this.loadNotes();

        this.ui.isMobile = typeof app.resolveAppLayoutMode === 'function'
            ? app.resolveAppLayoutMode() !== 'desktop'
            : window.innerWidth <= 1024;
        const savedTheme = localStorage.getItem('notozApp_theme');
        const theme = savedTheme || 'light'; // Default to light
        this.applyTheme(theme);

        // Listen for system theme changes
        if (window.matchMedia) {
            window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
                if (this.ui.theme === 'system') {
                    this.applyTheme('system');
                }
            });
        }

        if (this.activeFolderId !== 'all' && !this.folders.some(f => f.id === this.activeFolderId)) {
            this.activeFolderId = 'all';
        }

        this.renderFolders();
        this.renderNotesList();
        this.renderEditor();
        this.updateNotesCount();
        this.updateLayout();
        this.ui.undoRedoManager = new UndoRedoManager();
        this.updateUndoRedoButtons();

        this._setupEventListeners();
        BackHandler.init();

        // Hide loading state immediately
        this.loading.stopProgress();
        this.loading.setProgress(100);
        this.loading.hide();
        document.getElementById('app')?.classList.add('content-fade-in');

        // Dismiss native splash screen immediately when local UI is mounted
        if (window.__NOTOZ_CAPACITOR && window.__NOTOZ_CAPACITOR.hideSplash) {
            window.__NOTOZ_CAPACITOR.hideSplash();
        } else if (typeof window.__NOTOZ_HIDE_SPLASH === 'function') {
            window.__NOTOZ_HIDE_SPLASH();
        }
    },

    async handleLogout() {
        try {
            await performFullSignOut();
        } catch (error) {
            console.error('Logout failed:', error);
            alert('Logout failed. Check console for details.');
            return;
        }
        window.location.href = '../index.html';
    },

    _setupEventListeners() {
        document.getElementById('noteContentInput')?.addEventListener('click', (e) => {
            if (e.target.classList.contains('custom-checkbox')) {
                e.target.classList.toggle('checked');
                this.updateCurrentNote();
            }
        });

        // Intercept ALL paste paths (native Ctrl+V, right-click paste) so
        // clipboard HTML is sanitized before it ever enters the editor —
        // never trust content that came from outside the app.
        document.getElementById('noteContentInput')?.addEventListener('paste', (e) => {
            e.preventDefault();
            const clipboard = e.clipboardData || window.clipboardData;
            const html = clipboard?.getData('text/html');
            const text = clipboard?.getData('text/plain') || '';

            if (html) {
                const clean = sanitizeNoteHtml(html);
                document.execCommand('insertHTML', false, clean);
            } else {
                document.execCommand('insertText', false, text);
            }
            this.updateCurrentNote();
            if (typeof this.alignLinedEditor === 'function') this.alignLinedEditor();
        });

        const closeMenusOutsideInteraction = (e) => {
            this.handleDropdownClose('shareDropdown', ['shareBtn', 'mobileShareBtn'], e);
            this.handleDropdownClose('textStyleDropdown', 'textStyleBtn', e);
            this.handleMenuCloseOnly('noteActionsMenu', e);
            this.handleMenuCloseOnly('noteMoveMenu', e);
            this.handleMenuCloseOnly('folderActionsMenu', e);
            this.handleMenuCloseOnly('labelPickerMenu', e);
            this.handleDropdownClose('accountDropdown', 'accountBtn', e);
        };
        ['click', 'touchstart', 'touchmove'].forEach((eventName) => {
            document.addEventListener(eventName, closeMenusOutsideInteraction, {
                capture: true,
                passive: eventName !== 'click'
            });
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeDropdown('shareDropdown');
                this.closeDropdown('textStyleDropdown');
                this.closeDropdown('noteActionsMenu');
                this.closeDropdown('folderActionsMenu');
                this.closeDropdown('noteMoveMenu');
                this.closeDropdown('labelPickerMenu');
                this.closeDropdown('accountDropdown');
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'z' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                if (e.shiftKey) {
                    this.performRedo();
                } else {
                    this.performUndo();
                }
            }
            if (e.key === 'y' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                this.performRedo();
            }
        });

        this._setupMobileSearchCollapse();
        window.addEventListener('resize', () => this.handleResize());
    },

    _setupMobileSearchCollapse() {
        const notesContainer = document.getElementById('notesListContainer');
        const notesPane = document.getElementById('notes-list-pane');
        const searchShell = notesPane?.querySelector('.mobile-search-shell');
        const searchInput = document.getElementById('searchInput');
        if (!notesContainer || !notesPane || !searchShell || !searchInput) return;

        let lastScrollTop = notesContainer.scrollTop;
        let scrollIntent = 0;
        const isMobile = () => window.matchMedia('(max-width: 1024px)').matches;
        const listHeader = notesPane.querySelector('.list-header');
        const newNoteBtn = notesPane.querySelector('.mobile-nav-new-note');
        const measureCanvas = document.createElement('canvas');
        const measureCtx = measureCanvas.getContext('2d');

        const getHeaderMetrics = () => {
            const headerW = listHeader?.clientWidth || Math.max(220, window.innerWidth - 28);
            const btnW = newNoteBtn?.offsetWidth || 42;
            return { headerW, btnW, maxAvail: Math.max(120, headerW - btnW - 8) };
        };

        const updateExpandedWidth = () => {
            const { maxAvail } = getHeaderMetrics();
            searchShell.style.setProperty('--search-expanded-width', `${maxAvail}px`);
        };

        const updateCollapsedWidth = () => {
            const query = searchInput.value.trim();
            if (!query) {
                searchShell.style.removeProperty('--search-collapsed-width');
                return;
            }
            const cs = getComputedStyle(searchInput);
            if (measureCtx) {
                measureCtx.font = cs.font || `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            }
            const textW = measureCtx ? Math.ceil(measureCtx.measureText(query).width) : query.length * 8;
            const isGlisse = document.documentElement.getAttribute('data-ios-glisse') === 'true';
            const chromeW = isGlisse ? 88 : 64;
            const { maxAvail } = getHeaderMetrics();
            const targetW = Math.min(maxAvail, Math.max(84, textW + chromeW));
            searchShell.style.setProperty('--search-collapsed-width', `${targetW}px`);
        };

        const setCollapsed = (collapsed) => {
            const next = collapsed && isMobile();
            if (next) {
                updateCollapsedWidth();
                if (document.activeElement === searchInput) {
                    searchInput.blur();
                }
            }
            notesPane.classList.toggle('search-collapsed', next);
        };
        const syncQueryState = () => {
            const hasQuery = searchInput.value.trim().length > 0;
            notesPane.classList.toggle('has-search-query', hasQuery);
            updateCollapsedWidth();
        };
        updateExpandedWidth();
        syncQueryState();
        searchInput.addEventListener('input', syncQueryState);
        window.addEventListener('glisse-ios-changed', () => {
            updateExpandedWidth();
            updateCollapsedWidth();
        });

        notesContainer.addEventListener('scroll', () => {
            const scrollTop = notesContainer.scrollTop;
            const delta = scrollTop - lastScrollTop;
            lastScrollTop = scrollTop;

            if (!isMobile()) {
                scrollIntent = 0;
                setCollapsed(false);
                return;
            }

            if (scrollTop <= 4) {
                scrollIntent = 0;
                setCollapsed(false);
                return;
            }

            scrollIntent += delta;
            if (scrollIntent >= 14) {
                setCollapsed(true);
                scrollIntent = 0;
            } else if (scrollIntent <= -14) {
                setCollapsed(false);
                scrollIntent = 0;
            }
        }, { passive: true });

        searchShell.addEventListener('click', () => {
            if (!notesPane.classList.contains('search-collapsed')) return;
            setCollapsed(false);
            searchInput.focus({ preventScroll: true });
        });
        searchInput.addEventListener('focus', () => setCollapsed(false));
        window.addEventListener('resize', () => {
            lastScrollTop = notesContainer.scrollTop;
            scrollIntent = 0;
            updateExpandedWidth();
            setCollapsed(false);
        });
    },

    // ========================================================================
    // 5.2 DATA LOADING (Folders & Notes with Offline Support, Caching, and Background Decryption)
    // (Offline Support: Only when app was previously opened online and data cached locally)
    // ========================================================================

    async _encryptFolderName(name) {
        const plain = String(name || '').trim();
        if (!plain || plain.startsWith('enc:')) return plain;
        try {
            return await _fastEncrypt(plain);
        } catch (e) {
            console.warn('[Folders] Master key unavailable, saving plaintext folder name:', e);
            return plain;
        }
    },

    async _decryptFolderList(folders) {
        if (!Array.isArray(folders)) return [];
        const out = [];
        for (const folder of folders) {
            if (!folder) continue;
            const copy = { ...folder };
            if (typeof copy.name === 'string' && copy.name.startsWith('enc:')) {
                try {
                    const dec = await _fastDecrypt(copy.name);
                    if (dec && !dec.startsWith('enc:')) {
                        copy.name = dec;
                    }
                } catch (e) {
                    console.warn('[Folders] Failed to decrypt folder name:', copy.id, e);
                }
            }
            out.push(copy);
        }
        return out;
    },

    async loadFolders() {
        // Fast Path: Always load cached folders immediately from localStorage
        try {
            const cached = localStorage.getItem('notozApp_folders_' + CURRENT_USER_ID);
            const parsed = cached ? JSON.parse(cached) : [];
            this.folders = await this._decryptFolderList(parsed);
            console.log('[Startup] Loaded cached folders from localStorage:', this.folders.length);
        } catch (e) {
            this.folders = [];
        }

        // Render immediately with cached folders
        if (this.folders.length > 0) {
            this.renderFolders();
        }

        // If online, revalidate in background without blocking startup
        if (isOnline()) {
            this.syncFoldersFromServer();
        }
    },

    async syncFoldersFromServer() {
        try {
            const { data, error } = await supabaseClient
                .from(FOLDERS_TABLE)
                .select('*')
                .eq('user_id', CURRENT_USER_ID)
                .order('created_at', { ascending: true });

            if (!error && data) {
                const decrypted = await this._decryptFolderList(data);
                const oldJson = JSON.stringify(this.folders);
                const newJson = JSON.stringify(decrypted);
                if (oldJson !== newJson) {
                    this.folders = decrypted;
                    window.NotozLabels?.hydrateFromServerRows?.('folder', this.folders);
                    try {
                        localStorage.setItem('notozApp_folders_' + CURRENT_USER_ID, newJson);
                    } catch (_) {}
                    this.renderFolders();
                }
            }
        } catch (e) {
            console.warn('[Folders] Background sync error:', e);
        }
    },

    async loadNotes() {
        // If offline, load straight from IndexedDB
        if (!isOnline()) {
            console.log('[Offline] Loading notes from IndexedDB...');
            try {
                this.notes = await getNotesOffline(CURRENT_USER_ID);
            } catch (e) {
                console.error('[Offline] Failed to load notes from IndexedDB:', e);
                this.notes = [];
            }
            // Render immediately — locally stored notes are already decrypted
            this.renderNotesList();
            this.renderEditor();
            return;
        }

        // Online: load from Supabase
        const { data, error } = await supabaseClient
            .from(NOTES_TABLE)
            .select('*')
            .eq('user_id', CURRENT_USER_ID)
            .order('updated_at', { ascending: false });

        if (error || !data) {
            console.error('Error loading notes from Supabase, falling back to IndexedDB:', error);
            try {
                this.notes = await getNotesOffline(CURRENT_USER_ID);
            } catch (e) {
                this.notes = [];
            }
            this.renderNotesList();
            this.renderEditor();
            return;
        }

        this.notes = data;
        window.NotozLabels?.hydrateFromServerRows?.('note', this.notes);

        // Render immediately with placeholder previews before decryption
        this.renderNotesList();
        this.renderEditor();

        // Decrypt in background batches
        await this.decryptNotesInBackground();

        // Mirror decrypted notes to IndexedDB for offline access
        // We store the raw (still-encrypted from server) versions so
        // decryption still works consistently offline
        this.mirrorNotesToIndexedDB(data);
    },

    // Mirror server notes to IndexedDB without adding to sync queue
    mirrorNotesToIndexedDB(notes) {
        if (!notes || !notes.length) return;
        // db and STORES come from offline-sync.js (loaded before app.js)
        try {
            if (typeof db === 'undefined' || !db) {
                // DB not ready yet — retry after a short delay
                setTimeout(() => this.mirrorNotesToIndexedDB(notes), 1000);
                return;
            }
            const transaction = db.transaction([STORES.notes], 'readwrite');
            const store = transaction.objectStore(STORES.notes);
            notes.forEach(note => {
                store.put({ ...note, synced: true, offline: false });
            });
            transaction.onerror = () => console.warn('[Offline] Failed to mirror some notes to IndexedDB');
        } catch (e) {
            console.warn('[Offline] mirrorNotesToIndexedDB error:', e);
        }
    },

    async decryptNotesInBackground(batchSize = 10) {
        const needsDecryption = this.notes.filter(n =>
            n.content?.startsWith('enc:') || n.title?.startsWith('enc:')
        );

        for (let i = 0; i < needsDecryption.length; i += batchSize) {
            const batch = needsDecryption.slice(i, i + batchSize);
            await Promise.all(batch.map(async (note) => {
                try {
                    if (note.title?.startsWith('enc:'))
                        note.title = await _fastDecrypt(note.title);
                    if (note.content?.startsWith('enc:'))
                        note.content = await _fastDecrypt(note.content);
                    note._decrypted = true;
                    this.updateNoteItemInList(note.id); // patch DOM
                } catch (e) {
                    console.error('[Decrypt] Failed for note:', note.id, e);
                }
            }));
            await new Promise(r => setTimeout(r, 0));
        }
    },

    // ========================================================================
    // 5.3 NOTES CRUD OPERATIONS (With Optimistic UI Updates, Background Sync, and Error Handling)
    // ========================================================================

    getActiveNote() {
        return this.activeNoteId ? this._getNoteById(this.activeNoteId) : null;
    },

    _ensureNoteCaches() {
        if (this._noteIndexSource !== this.notes || this._noteIndex.size !== this.notes.length) {
            this._noteIndex.clear();
            for (const note of this.notes) {
                this._noteIndex.set(String(note.id), note);
            }
            this._noteIndexSource = this.notes;
        }
    },

    _getNoteById(noteId) {
        if (noteId === null || noteId === undefined) return null;
        this._ensureNoteCaches();
        const key = String(noteId);
        let indexed = this._noteIndex.get(key);
        if (indexed && this.notes.includes(indexed)) return indexed;
        this._noteIndex.clear();
        for (const note of this.notes) {
            this._noteIndex.set(String(note.id), note);
        }
        this._noteIndexSource = this.notes;
        return this._noteIndex.get(key) || null;
    },

    _invalidateFolderCounts() {
        this._folderCounts = null;
        this._folderCountsSource = null;
        this._folderCountsSourceLength = -1;
    },

    _getFolderCounts() {
        if (
            this._folderCounts &&
            this._folderCountsSource === this.notes &&
            this._folderCountsSourceLength === this.notes.length
        ) {
            return this._folderCounts;
        }
        const counts = new Map();
        for (const note of this.notes) {
            if (note.folder_id === null || note.folder_id === undefined) continue;
            const key = String(note.folder_id);
            counts.set(key, (counts.get(key) || 0) + 1);
        }
        this._folderCounts = counts;
        this._folderCountsSource = this.notes;
        this._folderCountsSourceLength = this.notes.length;
        return counts;
    },

    getNotesToDisplay() {
        let notes = [...this.notes];

        if (this.activeFolderId !== 'all') {
            notes = notes.filter(n => n.folder_id === this.activeFolderId);
        }

        const activeLabelFilterId = window.NotozLabels?.getActiveFilterLabelId?.('note');
        if (activeLabelFilterId) {
            notes = notes.filter(n =>
                window.NotozLabels.getItemLabelIds('note', n.id).includes(activeLabelFilterId)
            );
        }

        if (this.searchQuery) {
            const q = this.searchQuery.toLowerCase();
            notes = notes.filter((n) => {
                const labelMatch = window.NotozLabels
                    ? window.NotozLabels.getItemLabels('note', n.id).some(l => l.name.toLowerCase().includes(q))
                    : false;
                return (
                    (n.title?.toLowerCase().includes(q)) ||
                    (n.content && Utils.stripHtml(n.content).toLowerCase().includes(q)) ||
                    labelMatch
                );
            });
        }

        const sortMode = this.ui.notesSortMode || 'updated-desc';
        const updatedAt = (note) => {
            const timestamp = new Date(note.updated_at || 0).getTime();
            return Number.isNaN(timestamp) ? 0 : timestamp;
        };

        return notes.sort((a, b) => {
            if (a.pinned && !b.pinned) return -1;
            if (!a.pinned && b.pinned) return 1;

            const byUpdated = updatedAt(b) - updatedAt(a);
            if (sortMode === 'updated-asc') return -byUpdated;
            if (sortMode === 'title-asc' || sortMode === 'title-desc') {
                const titleA = String(a.title || '');
                const titleB = String(b.title || '');
                const byTitle = titleA.localeCompare(titleB, undefined, { numeric: true, sensitivity: 'base' });
                return (sortMode === 'title-desc' ? -byTitle : byTitle) || byUpdated;
            }
            return byUpdated;
        });
    },

    async createNewNote(initialData = {}, sourceButton = null) {
        let targetFolderId = initialData.folder_id || (this.activeFolderId === 'all'
            ? (this.folders[0]?.id || null)
            : this.activeFolderId);

        let plainTitle = initialData.title;
        if (!plainTitle) {
            // Calculate next note number using only decrypted titles
            const noteNumberMatch = this.notes.map(n => {
                // Use decrypted title only; skip still-encrypted ones
                const titleToCheck = (!n.title?.startsWith('enc:')) ? (n.title || '') : '';
                const match = titleToCheck.match(/#(\d+)/);
                return match ? parseInt(match[1]) : 0;
            });
            const highestNumber = noteNumberMatch.length > 0 ? Math.max(...noteNumberMatch) : 0;
            const noteNumber = highestNumber + 1;
            plainTitle = `New Note #${noteNumber}`;
        }

        const initialContent = initialData.content || '';

        // Encrypt initial title & content before saving to Supabase
        let encryptedTitle = plainTitle;
        let encryptedContent = initialContent;
        try {
            encryptedTitle = await encryptWithMasterKey(plainTitle);
            if (initialContent) {
                encryptedContent = await encryptWithMasterKey(initialContent);
            }
        } catch (e) {
            console.error('[Encrypt] Could not encrypt initial note:', e);
            alert('Could not encrypt the new note. Please try again after your encryption key is available.');
            return;
        }

        const newNote = {
            title: encryptedTitle,
            content: encryptedContent,
            paper_style: 'blank',
            user_id: CURRENT_USER_ID,
            folder_id: targetFolderId,
            pinned: false
        };

        // Offline: save locally and queue for sync
        if (!isOnline()) {
            try {
                const savedNote = await saveNoteOffline(newNote);
                // Store plain title & content locally so UI renders correctly
                savedNote.title = plainTitle;
                savedNote.content = initialContent;
                savedNote._decrypted = true;
                savedNote._previewDecrypted = true;
                this.notes.unshift(savedNote);
                this.activeNoteId = savedNote.id;
                this.renderNotesList();
                this.renderEditor();
                if (this.ui.isMobile || window.innerWidth <= 1024) {
                    if (sourceButton) {
                        this.goToMobileView('editor', sourceButton);
                    } else {
                        this.ui.mobileView = 'editor';
                        this.updateLayout();
                    }
                }
                setTimeout(() => {
                    focusNoteEditorForEditing();
                }, 100);
            } catch (e) {
                console.error('[Offline] Failed to create note offline:', e);
                alert('Failed to create note.');
            }
            return;
        }

        // Online: save to Supabase
        const { data, error } = await supabaseClient
            .from(NOTES_TABLE)
            .insert([newNote])
            .select()
            .single();

        if (error) {
            console.error('Error creating new note:', error);
            alert('Failed to create new note. See console.');
            return;
        }

        // Store plain title & content in memory so the UI renders correctly immediately
        data.title = plainTitle;
        data.content = initialContent;
        data._decrypted = true;
        data._previewDecrypted = true;
        this.notes.unshift(data);
        this.activeNoteId = data.id;

        // Mirror the server-side record (with encrypted title & content) to IndexedDB
        this.mirrorNotesToIndexedDB([{ ...data, title: encryptedTitle, content: encryptedContent }]);

        if (this.activeFolderId !== 'all' && data.folder_id && this.activeFolderId !== data.folder_id) {
            this.activeFolderId = data.folder_id;
            const folderNameEl = document.getElementById('activeFolderName');
            if (folderNameEl) {
                folderNameEl.innerText = this.folders.find(f => f.id === data.folder_id)?.name || 'Notes';
            }
            this.renderFolders();
        }

        this.renderNotesList();
        this.renderEditor();

        setTimeout(() => {
            const newNoteElement = document.querySelector(`[data-note-id="${data.id}"]`);
            if (newNoteElement && window.AppAnimations) {
                AppAnimations.animateNoteCreate(newNoteElement, true);
            }
        }, 50);

        if (this.ui.isMobile || window.innerWidth <= 1024) {
            if (sourceButton) {
                this.goToMobileView('editor', sourceButton);
            } else {
                this.ui.mobileView = 'editor';
                this.updateLayout();
            }
        }

        setTimeout(() => {
            focusNoteEditorForEditing();
        }, 100);
    },

    async updateCurrentNote() {
        const note = this.getActiveNote();
        if (!note) return;

        const titleInput = document.getElementById('noteTitleInput');
        const contentInput = document.getElementById('noteContentInput');
        const now = new Date().toISOString();

        // Always keep decrypted values in memory (strip transient lined-paper snap props so DB stays clean)
        note.title = titleInput?.value || '';
        const rawHtml = contentInput?.innerHTML || '';
        note.content = typeof this.stripLinedSnapHtml === 'function' ? this.stripLinedSnapHtml(rawHtml) : rawHtml;
        note.updated_at = now;
        note._decrypted = true;
        const editorDateDisplay = document.getElementById('mobileEditorDateDisplay');
        if (editorDateDisplay) editorDateDisplay.textContent = Utils.formatDateTime(now);

        // Record history (debounced)
        this.debounceRecordHistory();

        // Update list preview immediately
        this.updateNoteItemInList(note.id);
        const editorWordCount = document.getElementById('editorWordCount');
        if (editorWordCount) {
            const wordCount = Utils.stripHtml(String(note.content || '')).trim().split(/\s+/).filter(Boolean).length;
            editorWordCount.textContent = `${wordCount} ${wordCount === 1 ? 'word' : 'words'}`;
        }
        if (this.ui.isMobile) this.renderMobileNav();

        // Offline: save locally and queue for sync (store decrypted — IndexedDB is local)
        if (!isOnline()) {
            try {
                await saveNoteOffline({
                    ...note,
                    user_id: CURRENT_USER_ID
                });
            } catch (e) {
                console.error('[Offline] Failed to save note offline:', e);
            }
            return;
        }

        // Online: encrypt both title AND content before sending to Supabase
        let encryptedContent, encryptedTitle;
        try {
            encryptedContent = await encryptWithMasterKey(note.content);
            encryptedTitle = await encryptWithMasterKey(note.title);
        } catch (e) {
            console.error('Encryption failed (master key missing).', e);
            try {
                await saveNoteOffline({ ...note, user_id: CURRENT_USER_ID });
                if (typeof showNotification === 'function') {
                    showNotification(
                        'Saved on this device',
                        'Encryption was unavailable, so your changes were saved locally and were not uploaded.',
                        'error',
                    );
                }
            } catch (offlineError) {
                console.error('[Offline] Could not preserve changes after encryption failed:', offlineError);
                alert('Could not encrypt or save this note. Please try again.');
            }
            return;
        }

        const { error } = await supabaseClient
            .from(NOTES_TABLE)
            .update({
                title: encryptedTitle,
                content: encryptedContent,
                updated_at: now
            })
            .eq('id', note.id)
            .eq('user_id', CURRENT_USER_ID);

        if (error) {
            console.error('Error updating note:', error);
            // Queue for retry with decrypted content (offline-sync.js will re-encrypt on push)
            try {
                await saveNoteOffline({ ...note, user_id: CURRENT_USER_ID });
            } catch (e2) {
                console.error('[Offline] Failed to queue failed update:', e2);
            }
            return;
        }

        // Mirror encrypted version to IndexedDB
        this.mirrorNotesToIndexedDB([{
            ...note,
            title: encryptedTitle,
            content: encryptedContent
        }]);
    },

    updateNoteItemInList(noteId) {
        const noteEl = document.querySelector(`[data-note-id="${noteId}"]`);
        if (!noteEl) return;

        const note = this._getNoteById(noteId);
        if (!note) return;

        const titleEl = noteEl.querySelector('.note-title');
        const previewEl = noteEl.querySelector('.note-preview');
        const dateEl = noteEl.querySelector('.note-meta span:first-child');

        if (titleEl) titleEl.textContent = note.title || 'New Note';

        if (previewEl) {
            const preview = note._decrypted
                ? Utils.stripHtml(String(note.content || '')).substring(0, 50) || 'No text'
                : note._previewDecrypted
                    ? Utils.stripHtml(String(note._preview?.preview || '')).substring(0, 50) || 'No text'
                    : '...';
            previewEl.textContent = preview;
        }

        if (dateEl) dateEl.textContent = Utils.formatListDate(note.updated_at);
    },

    async togglePin() {
        const note = this.getActiveNote();
        if (!note) return;

        note.pinned = !note.pinned;

        if (!isOnline()) {
            try {
                await saveNoteOffline(
                    { ...note, user_id: CURRENT_USER_ID },
                    { preserveUpdatedAt: true },
                );
            } catch (e) {
                console.error('[Offline] Failed to save pin state offline:', e);
            }
            this.renderNotesList();
            this.renderEditor();
            return;
        }

        const { error } = await supabaseClient
            .from(NOTES_TABLE)
            .update({ pinned: note.pinned })
            .eq('id', note.id)
            .eq('user_id', CURRENT_USER_ID);

        if (error) {
            console.error('Error pinning note:', error);
            return;
        }

        this.mirrorNotesToIndexedDB([note]);
        this.renderNotesList();
        this.renderEditor();
    },

    async deleteNote(noteId) {
        if (!noteId) return;

        const noteElement = document.querySelector(`[data-note-id="${noteId}"]`);

        // Offline: mark for deletion and remove locally
        if (!isOnline()) {
            try {
                await deleteNoteOffline(noteId);
            } catch (e) {
                console.error('[Offline] Failed to queue note deletion:', e);
            }

            this.notes = this.notes.filter(n => n.id !== noteId);
            if (this.activeNoteId === noteId) this.activeNoteId = null;

            if (noteElement && window.AppAnimations) {
                AppAnimations.animateNotesDelete(noteElement, () => {
                    this.renderNotesList();
                    this.renderEditor();
                });
            } else {
                this.renderNotesList();
                this.renderEditor();
            }
            return;
        }

        // Online: delete from Supabase
        const { error } = await supabaseClient
            .from(NOTES_TABLE)
            .delete()
            .eq('id', noteId)
            .eq('user_id', CURRENT_USER_ID);

        if (error) {
            console.error('Error deleting note:', error);
            if (noteElement && window.AppAnimations) {
                AppAnimations.animateError(noteElement);
            }
            alert('Failed to delete note. See console.');
            return;
        }

        // Also remove from IndexedDB
        try {
            await deleteNoteOffline(noteId);
            // Remove the just-added queue entry since it's already deleted server-side
            // The sync will find nothing to do, which is fine
        } catch (e) {
            console.warn('[Offline] Failed to remove deleted note from IndexedDB:', e);
        }

        if (noteElement && window.AppAnimations) {
            AppAnimations.animateNotesDelete(noteElement, () => {
                this.notes = this.notes.filter(n => n.id !== noteId);
                if (this.activeNoteId === noteId) this.activeNoteId = null;
                this.renderNotesList();
                this.renderEditor();
            });
        } else {
            this.notes = this.notes.filter(n => n.id !== noteId);
            if (this.activeNoteId === noteId) this.activeNoteId = null;
            this.renderNotesList();
            this.renderEditor();
        }
    },

    requestDeleteActiveNote() {
        const note = this.getActiveNote();
        if (!note) return;
        const title = note.title || 'this note';
        AppDialog.open({
            title: 'Delete Note',
            message: `Are you sure you want to delete "${title}"?`,
            showInput: false,
            confirmLabel: 'Delete',
            destructive: true,
            onConfirm: () => this.deleteNote(note.id)
        });
    },

    async deleteSelectedNotes() {
        const ids = Array.from(this.ui.selectedNoteIds);
        if (!ids.length) return;

        AppDialog.open({
            title: 'Delete Notes',
            message: `Delete ${ids.length} selected note${ids.length > 1 ? 's' : ''}?`,
            showInput: false,
            confirmLabel: 'Delete',
            destructive: true,
            onConfirm: async () => {
                if (!isOnline()) {
                    // Offline: queue each deletion
                    for (const noteId of ids) {
                        try {
                            await deleteNoteOffline(noteId);
                        } catch (e) {
                            console.error('[Offline] Failed to queue deletion for:', noteId, e);
                            alert('Failed to delete all selected notes offline. See console.');
                            return;
                        }
                    }
                } else {
                    const { error } = await supabaseClient
                        .from(NOTES_TABLE)
                        .delete()
                        .in('id', ids)
                        .eq('user_id', CURRENT_USER_ID);

                    if (error) {
                        console.error('Error deleting notes:', error);
                        alert('Failed to delete notes. See console.');
                        return;
                    }

                    try {
                        await Promise.all(ids.map(noteId => deleteNoteOffline(noteId, false)));
                    } catch (e) {
                        console.error('[Offline] Failed to remove deleted notes from IndexedDB:', e);
                        alert('Notes were deleted online, but local cache cleanup failed. See console.');
                    }
                }

                const selectedSet = new Set(ids);
                this.notes = this.notes.filter(n => !selectedSet.has(n.id));
                if (selectedSet.has(this.activeNoteId)) {
                    this.activeNoteId = null;
                }

                this.ui.selectedNoteIds = new Set();
                this.ui.multiSelect = false;

                if (window.AppAnimations) {
                    AppAnimations.animateMultiSelectExit();
                }

                this.renderNotesList();
                this.renderEditor();
                this.updateMultiSelectUI();
            }
        });
    },

    // ========================================================================
    // 5.4 FOLDER CRUD OPERATIONS (With Optimistic UI Updates, Background Sync, and Error Handling)
    // ========================================================================

    createNewFolder() {
        AppDialog.open({
            title: 'New Folder',
            message: '',
            showInput: true,
            placeholder: 'Folder name',
            defaultValue: '',
            confirmLabel: 'Create',
            destructive: false,
            onConfirm: async (value) => {
                if (value && value.trim()) {
                    if (!isOnline()) {
                        alert('You need to be online to create folders.');
                        return;
                    }

                    const plainName = value.trim();
                    const encryptedName = await this._encryptFolderName(plainName);
                    const newFolder = {
                        name: encryptedName,
                        user_id: CURRENT_USER_ID
                    };

                    const { data, error } = await supabaseClient
                        .from(FOLDERS_TABLE)
                        .insert([newFolder])
                        .select()
                        .single();

                    if (error) {
                        console.error('Error creating folder:', error);
                        alert('Failed to create folder.');
                        return;
                    }

                    data.name = plainName;
                    this.folders.push(data);
                    // Update local cache
                    try {
                        localStorage.setItem('notozApp_folders_' + CURRENT_USER_ID, JSON.stringify(this.folders));
                    } catch (e) { /* ignore */ }

                    this.renderFolders();
                    this.updateLayout();
                    this.setActiveFolder(data.id);

                    setTimeout(() => {
                        const newFolderElement = document.querySelector(`[data-folder-id="${data.id}"]`);
                        if (newFolderElement && window.AppAnimations) {
                            AppAnimations.animateFolderCreate(newFolderElement);
                        }
                    }, 50);
                }
            }
        });
    },

    async renameFolder(folderId) {
        if (folderId === 'all') return;
        const folder = this.folders.find(f => f.id === folderId);
        if (!folder) return;

        AppDialog.open({
            title: 'Rename Folder',
            message: '',
            showInput: true,
            placeholder: 'Folder name',
            defaultValue: folder.name,
            confirmLabel: 'Rename',
            destructive: false,
            onConfirm: async (value) => {
                if (value && value.trim()) {
                    if (!isOnline()) {
                        alert('You need to be online to rename folders.');
                        return;
                    }

                    const newName = value.trim();
                    const encryptedName = await this._encryptFolderName(newName);

                    const { error } = await supabaseClient
                        .from(FOLDERS_TABLE)
                        .update({ name: encryptedName })
                        .eq('id', folderId)
                        .eq('user_id', CURRENT_USER_ID);

                    if (error) {
                        console.error('Error renaming folder:', error);
                        alert('Failed to rename folder. See console.');
                        return;
                    }

                    folder.name = newName;
                    if (this.activeFolderId === folderId) {
                        document.getElementById('activeFolderName').innerText = newName;
                    }

                    // Update local cache
                    try {
                        localStorage.setItem('notozApp_folders_' + CURRENT_USER_ID, JSON.stringify(this.folders));
                    } catch (e) { /* ignore */ }

                    this.renderFolders();
                }
            }
        });
    },

    async deleteFolder(folderId) {
        if (folderId === 'all') return;
        const idx = this.folders.findIndex(f => f.id === folderId);
        if (idx === -1) return;

        if (!isOnline()) {
            alert('You need to be online to delete folders.');
            return;
        }

        const folder = this.folders[idx];
        const notesInFolder = this.notes.filter(n => n.folder_id === folderId).length;
        const message = notesInFolder > 0
            ? `Delete folder "${folder.name}" and all ${notesInFolder} note(s) inside? (This action cannot be undone.)`
            : `Delete empty folder "${folder.name}"?`;

        AppDialog.open({
            title: 'Delete Folder',
            message,
            showInput: false,
            confirmLabel: 'Delete',
            destructive: true,
            onConfirm: async () => {
                await supabaseClient.from(NOTES_TABLE).delete().eq('folder_id', folderId).eq('user_id', CURRENT_USER_ID);

                const { error } = await supabaseClient
                    .from(FOLDERS_TABLE)
                    .delete()
                    .eq('id', folderId)
                    .eq('user_id', CURRENT_USER_ID);

                if (error) {
                    console.error('Error deleting folder:', error);
                    alert('Failed to delete folder. See console.');
                    return;
                }

                this.folders.splice(idx, 1);
                this.notes = this.notes.filter(n => n.folder_id !== folderId);

                // Update local cache
                try {
                    localStorage.setItem('notozApp_folders_' + CURRENT_USER_ID, JSON.stringify(this.folders));
                } catch (e) { /* ignore */ }

                if (this.activeFolderId === folderId) {
                    this.activeFolderId = 'all';
                    this.activeNoteId = null;
                }

                this.renderFolders();
                this.renderNotesList();
                this.renderEditor();
            }
        });
    }
};
window.app = app;

// ============================================================================
// 6. RENDERING FUNCTIONS (Notes List, Folders, Editor, Mobile Navigation, and UI State)
// ============================================================================

// ========================================================================
// 6.1 RENDER NOTES & FOLDERS (With Placeholders for Encrypted Content, Decryption Status Indicators, and Optimized Updates)
// ========================================================================

app.renderNotesList = function (animate = true) {
    const container = document.getElementById('notesListContainer');
    container.innerHTML = '';
    const notes = this.getNotesToDisplay();

    notes.forEach(note => {
        const el = document.createElement('div');
        const isSelected = this.ui.selectedNoteIds.has(note.id);
        el.className = `note-item ${note.pinned ? 'pinned' : ''} ${this.activeNoteId === note.id ? 'active' : ''}`;
        el.setAttribute('data-note-id', note.id);

        const preview = note._decrypted
            ? (Utils.stripHtml(String(note.content || '')).substring(0, 50) || 'No text')
            : note._previewDecrypted
                ? (Utils.stripHtml(String(note._preview?.preview || '')).substring(0, 50) || 'No text')
                : '...';
        const hasImage = /<img/i.test(note.content || '');

        // Show decrypted title or placeholder
        const displayTitle = note._decrypted
            ? (note.title || 'New Note')
            : (note.title?.startsWith('enc:') ? '...' : note.title || 'New Note');

        const selectIndicator = this.ui.multiSelect
            ? `<div class="note-select-indicator ${isSelected ? 'selected' : ''}"></div>`
            : '';

        const offlineBadge = (note.offline && !note.synced)
            ? '<span class="note-offline-dot" title="Not synced yet"></span>'
            : '';

        const noteLabelsHtml = window.NotozLabels?.renderItemChipsHtml?.('note', note.id, 2) || '';

        el.innerHTML = `
            ${selectIndicator}
            <div class="note-main">
                <div class="note-title">${Utils.escapeHtml(displayTitle)}</div>
                <div class="note-preview">${Utils.escapeHtml(preview)}</div>
                ${noteLabelsHtml}
                <div class="note-meta">
                    <span>${Utils.formatListDate(note.updated_at)}</span>
                    <span class="note-meta-right">
                        ${offlineBadge}
                        ${hasImage ? '<span class="note-thumbnail-dot"></span>' : ''}
                        <svg class="pin-icon" viewBox="0 0 24 24">
                            <path d="M16 9V4l1 0c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1l1 0v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z"/>
                        </svg>
                    </span>
                </div>
            </div>
            <button class="note-more-btn" type="button" title="Note actions">
                <svg viewBox="0 0 24 24">
                    <circle cx="12" cy="5" r="1.3" />
                    <circle cx="12" cy="12" r="1.3" />
                    <circle cx="12" cy="19" r="1.3" />
                </svg>
            </button>
        `;

        if (this.ui.multiSelect) {
            el.onclick = () => this.toggleNoteSelection(note.id);
        } else {
            el.onclick = (ev) => {
                if (ev.target.closest('.note-more-btn')) return;
                const lazyRender = document.documentElement.getAttribute('data-perf-exp-lazy-render') === 'true';
                this.activeNoteId = note.id;
                if (lazyRender) {
                    container.querySelectorAll('.note-item.active').forEach((n) => n.classList.remove('active'));
                    el.classList.add('active');
                } else {
                    this.renderNotesList();
                }
                this.renderEditor();

                const editorPane = document.getElementById('editor-pane');
                if (editorPane && window.AppAnimations && !(lazyRender && this.ui.isMobile)) {
                    AppAnimations.animateEditorOpen(editorPane);
                }

                if (this.ui.isMobile) {
                    this.goToMobileView('editor', lazyRender ? el : undefined);
                }
            };
        }

        el.oncontextmenu = (ev) => {
            ev.preventDefault();
            this.openNoteActionsMenu(ev, note.id);
        };

        const moreBtn = el.querySelector('.note-more-btn');
        if (moreBtn) {
            moreBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                this.openNoteActionsMenu(ev, note.id);
            });
        }

        container.appendChild(el);
    });

    const lazyRender = document.documentElement.getAttribute('data-perf-exp-lazy-render') === 'true';
    if (animate && !AnimationUtils.prefersReducedMotion() && !(lazyRender && this.ui.isMobile)) {
        const items = document.querySelectorAll('.note-item');
        AnimationUtils.staggerAnimate(Array.from(items).slice(0, 30), 'listItemSlideIn', 0, 24);
    }
};

app.renderFolders = function () {
    const container = document.getElementById('folderListContainer');
    container.innerHTML = '';
    const folderCounts = this._getFolderCounts();
    window.NotozLabels?.renderFilterBar?.('foldersLabelFilterBar');
    window.NotozLabels?.renderFilterBar?.('notesLabelFilterBar');
    const activeLabelFilterId = window.NotozLabels?.getActiveFilterLabelId?.('folder');

    const allEl = document.createElement('div');
    allEl.className = `folder-item ${this.activeFolderId === 'all' ? 'active' : ''}`;
    allEl.onclick = () => this.setActiveFolder('all');
    allEl.innerHTML = `
        <div class="folder-main">
            <svg class="folder-icon" viewBox="0 0 24 24">
                <path d="M3.5 7.5h5.3c.5 0 .9.2 1.2.5l1 1c.3.3.7.5 1.2.5h7.3c.8 0 1.5.7 1.5 1.5v7.5c0 1.1-.9 2-2 2H4.5c-1.1 0-2-.9-2-2V9.5c0-1.1.9-2 2-2z"/>
                <path d="M4.5 4.5h5c.5 0 1 .2 1.3.5l1.2 1.2"></path>
            </svg>
            <span>All Notes</span>
        </div>
        <div class="folder-count">${this.notes.length}</div>
        <svg class="chevron" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"></path></svg>
    `;
    container.appendChild(allEl);

    this.folders.forEach(folder => {
        if (activeLabelFilterId) {
            const folderLabelIds = window.NotozLabels?.getItemLabelIds?.('folder', folder.id) || [];
            if (!folderLabelIds.includes(activeLabelFilterId)) return;
        }
        const el = document.createElement('div');
        el.className = `folder-item ${this.activeFolderId === folder.id ? 'active' : ''}${folder.is_locked ? ' is-locked' : ''}`;
        el.setAttribute('data-folder-id', folder.id);
        const folderLabelsHtml = window.NotozLabels?.renderItemChipsHtml?.('folder', folder.id, 2) || '';
        el.innerHTML = `
            <div class="folder-main">
                <svg class="folder-icon" viewBox="0 0 24 24">
                    <path d="M3.5 7.5h5.3c.5 0 .9.2 1.2.5l1 1c.3.3.7.5 1.2.5h7.3c.8 0 1.5.7 1.5 1.5v7.5c0 1.1-.9 2-2 2H4.5c-1.1 0-2-.9-2-2V9.5c0-1.1.9-2 2-2z"/>
                    <path d="M4.5 4.5h5c.5 0 1 .2 1.3.5l1.2 1.2"></path>
                    ${folder.is_locked ? '<path d="M14.5 12v-1.4a2 2 0 0 1 4 0V12"></path><rect x="13.5" y="12" width="6" height="5.5" rx="1"></rect><path d="M16.5 14v1.5"></path>' : ''}
                </svg>
                <div class="folder-name-stack">
                    <span>${Utils.escapeHtml(folder.name)}</span>
                    ${folderLabelsHtml}
                </div>
            </div>
            <div class="folder-count">${folderCounts.get(String(folder.id)) || 0}</div>
            <button class="folder-more-btn" type="button" title="Folder actions">
                <svg viewBox="0 0 24 24">
                    <circle cx="12" cy="5" r="1.3" />
                    <circle cx="12" cy="12" r="1.3" />
                    <circle cx="12" cy="19" r="1.3" />
                </svg>
            </button>
        `;

        el.onclick = (ev) => {
            if (ev.target.closest('.folder-more-btn')) return;
            this.setActiveFolder(folder.id);
        };

        el.oncontextmenu = (ev) => {
            ev.preventDefault();
            this.openFolderActionsMenu(ev, folder.id);
        };

        const moreBtn = el.querySelector('.folder-more-btn');
        if (moreBtn) {
            moreBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                this.openFolderActionsMenu(ev, folder.id);
            });
        }

        container.appendChild(el);
    });

    if (!AnimationUtils.prefersReducedMotion()) {
        const items = document.querySelectorAll('.folder-item');
        AnimationUtils.staggerAnimate(items, 'listItemSlideIn', 0, 50);
    }

    this.updateNotesCount();
};

// ========================================================================
// 6.2 RENDER EDITOR & MOBILE NAV (With Decryption on Demand, Dynamic Mobile Navigation Titles, and UI State Management)
// ========================================================================

app.renderEditor = function () {
    const emptyState = document.getElementById('editorEmptyState');
    const container = document.getElementById('editorContainer');
    const titleInput = document.getElementById('noteTitleInput');
    const contentInput = document.getElementById('noteContentInput');
    const inputArea = document.getElementById('editorInputArea');
    const editorPinBtn = document.getElementById('editorPinBtn');

    const note = this.getActiveNote();

    if (!note) {
        this.activeNoteId = null;
        emptyState.style.display = 'flex';
        container.classList.remove('visible');
        return;
    }

    emptyState.style.display = 'none';
    container.classList.add('visible');

    if (document.activeElement !== titleInput) {
        titleInput.value = note.title?.startsWith('enc:') ? '' : note.title || '';
    }
    const editorDateDisplay = document.getElementById('mobileEditorDateDisplay');
    if (editorDateDisplay) editorDateDisplay.textContent = Utils.formatDateTime(note.updated_at);

    // Handle encrypted content that hasn't been decrypted yet
    if (document.activeElement !== contentInput && !document.getElementById('imgUpload').value) {
        if (note.title?.startsWith('enc:') || note.content?.startsWith('enc:')) {
            contentInput.innerHTML = '';
            DecryptQueue.priorityFull(note.id);
        } else {
            contentInput.innerHTML = sanitizeNoteHtml(note.content || '');
        }
    }

    inputArea.className = 'editor-inputs';
    const paperStyle = ['blank', 'lined'].includes(note.paper_style) ? note.paper_style : 'blank';
    if (paperStyle !== 'blank') inputArea.classList.add(`style-${paperStyle}`);
    try { document.execCommand('defaultParagraphSeparator', false, 'div'); } catch (_) {}
    if (typeof this.alignLinedEditor === 'function') this.alignLinedEditor();

    const editorFolderDisplay = document.getElementById('editorFolderDisplay');
    if (editorFolderDisplay) {
        const folder = (this.folders || []).find(item => item.id === note.folder_id);
        editorFolderDisplay.textContent = folder?.name || (note.folder_id ? 'Folder' : 'All Notes');
    }
    const editorWordCount = document.getElementById('editorWordCount');
    if (editorWordCount) {
        const wordCount = Utils.stripHtml(String(note.content || '')).trim().split(/\s+/).filter(Boolean).length;
        editorWordCount.textContent = `${wordCount} ${wordCount === 1 ? 'word' : 'words'}`;
    }

    editorPinBtn.querySelector('svg').style.fill = note.pinned ? 'var(--accent-color)' : 'none';
    editorPinBtn.querySelector('svg').style.stroke = note.pinned ? 'var(--accent-color)' : '#666';

    this.animateEl(inputArea);

    if (this.ui.isMobile) {
        this.renderMobileNav();
    }
    this.initializeHistoryForNote();
};

app.renderMobileNav = function () {
    this.syncUniNavBar?.();
    const bar = document.getElementById('mobileNavBar');
    if (!bar || !this.ui.isMobile) return;

    const folderName = this.activeFolderId === 'all'
        ? 'All Notes'
        : (this.folders.find(f => f.id === this.activeFolderId)?.name || 'Notes');

    if (this.ui.mobileView === 'folders') {
        bar.style.display = 'none';
        return;
    } else if (this.ui.mobileView === 'notes') {
        bar.innerHTML = `
            <div class="mobile-nav-left">
                <button class="mobile-nav-back" onclick="app.goToMobileView('folders')">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M14 16l-4-4 4-4"/></svg>
                </button>
            </div>
            <div class="mobile-nav-title"><span class="mobile-nav-title-text">${Utils.escapeHtml(folderName)}</span></div>
            <div class="mobile-nav-right">
                <button id="editNotesBtn" class="edit-notes-btn" onclick="app.toggleMultiSelect()">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="5" cy="6" r="1.5" fill="currentColor" stroke="none"/>
                    <line x1="9" y1="6" x2="19" y2="6"/>
                    <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/>
                    <line x1="9" y1="12" x2="19" y2="12"/>
                    <circle cx="5" cy="18" r="1.5" fill="currentColor" stroke="none"/>
                    <line x1="9" y1="18" x2="19" y2="18"/>
                </svg>
                </button>
            </div>
        `;
    } else if (this.ui.mobileView === 'editor') {
        bar.innerHTML = `
            <div class="mobile-nav-left">
                <button class="mobile-nav-back edit-notes-btn" onclick="app.goToMobileView('notes')">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M14 16l-4-4 4-4"/></svg>
                </button>
            </div>
            <div class="mobile-nav-right">
                <button id="mobileShareBtn" class="mobile-nav-share" onclick="app.toggleShareDropdownFromMobile(event)" title="Share note" aria-label="Share note" aria-haspopup="dialog" aria-expanded="false">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0 4 4m-4-4L8 7"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>
                </button>
                <button class="mobile-nav-undo" onclick="app.performUndo()" title="Undo (Ctrl+Z)" aria-label="Undo">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 19q-.425 0-.712-.288T7 18t.288-.712T8 17h6.1q1.575 0 2.738-1T18 13.5 16.838 11 14.1 10H7.8l1.9 1.9q.275.275.275.7t-.275.7-.7.275-.7-.275L4.7 9.7q-.15-.15-.213-.325T4.426 9t.063-.375T4.7 8.3l3.6-3.6q.275-.275.7-.275t.7.275.275.7-.275.7L7.8 8h6.3q2.425 0 4.163 1.575T20 13.5t-1.737 3.925T14.1 19z"/></svg>
                </button>
                <button class="mobile-nav-redo" onclick="app.performRedo()" title="Redo (Ctrl+Y)" aria-label="Redo">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.2 10H9.9q-1.575 0-2.738 1T6 13.5 7.163 16 9.9 17H16q.425 0 .713.288T17 18t-.288.713T16 19H9.9q-2.425 0-4.163-1.575T4 13.5t1.738-3.925T9.9 8h6.3l-1.9-1.9q-.275-.275-.275-.7t.275-.7.7-.275.7.275l3.6 3.6q.15.15.213.325t.062.375-.062.375-.213.325l-3.6 3.6q-.275.275-.7.275t-.7-.275-.275-.7.275-.7z"/></svg>
                </button>
            </div>
        `;
    }

    if (typeof this.bindExperimentalMobileNavTitle === 'function') {
        this.bindExperimentalMobileNavTitle(bar);
    }

    const backWrap = bar.querySelector('.mobile-nav-left');
    if (backWrap && !backWrap.dataset.dragBackBound) {
        backWrap.dataset.dragBackBound = '1';
        const backTarget = this.ui.mobileView === 'editor' ? 'notes' : 'folders';
        const MAX_SHIFT = 10;
        const REST_CANCEL_SHIFT = MAX_SHIFT * 0.49; // Cancel if released within 49% of rest position
        let startX = 0;
        let startY = 0;
        let activeId = null;
        let wasDragGesture = false;
        let lastDx = 0;
        let currentShift = 0;

        backWrap.addEventListener('pointerdown', (e) => {
            if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
            activeId = e.pointerId;
            startX = e.clientX;
            startY = e.clientY;
            wasDragGesture = false;
            lastDx = 0;
            currentShift = 0;
            try { backWrap.setPointerCapture?.(e.pointerId); } catch (_) {}
        });

        backWrap.addEventListener('pointermove', (e) => {
            if (activeId !== e.pointerId) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (Math.hypot(dx, dy) > 6) {
                wasDragGesture = true;
            }
            if (Math.abs(dx) > 6 && Math.abs(dx) >= Math.abs(dy) * 0.8) {
                lastDx = dx;
                currentShift = Math.max(-3, Math.min(MAX_SHIFT, dx * 0.18));
                backWrap.style.transform = `translate3d(${currentShift}px, 0, 0)`;
            }
        });

        const finishDrag = (e) => {
            if (activeId !== e.pointerId) return;
            const isCancel = e.type === 'pointercancel';
            activeId = null;
            backWrap.style.transform = '';
            try { backWrap.releasePointerCapture?.(e.pointerId); } catch (_) {}
            if (wasDragGesture) {
                // Suppress trailing click so dragging back to rest never triggers an accidental back tap
                backWrap.dataset.suppressBackClick = '1';
                setTimeout(() => { delete backWrap.dataset.suppressBackClick; }, 260);
                const shouldGoBack = !isCancel && currentShift > REST_CANCEL_SHIFT && lastDx >= 22;
                wasDragGesture = false;
                lastDx = 0;
                currentShift = 0;
                if (shouldGoBack) {
                    this.goToMobileView(backTarget);
                }
            }
        };

        backWrap.addEventListener('pointerup', finishDrag);
        backWrap.addEventListener('pointercancel', finishDrag);
        backWrap.addEventListener('click', (e) => {
            if (backWrap.dataset.suppressBackClick === '1') {
                e.preventDefault();
                e.stopPropagation();
                delete backWrap.dataset.suppressBackClick;
            }
        }, true);
    }

};

// ============================================================================
// 7. EDITOR & FORMATTING FUNCTIONS 
// (With Custom Checkbox Insertion, Text Style Application, Paper Style Cycling, and Optimized Image Uploads with EXIF Stripping and WebP Conversion)
// ============================================================================

// ========================================================================
// 7.1 TEXT FORMATTING & CHECKBOXES 
// (With Custom Checkbox Insertion, Text Style Application, and Paper Style Cycling)
// ========================================================================

app.insertCheckbox = function () {
    const contentEl = document.getElementById('noteContentInput');
    if (!contentEl) return;

    const sel = window.getSelection();
    const checkboxHtml = '<span class="custom-checkbox" contenteditable="false"></span>&nbsp;';

    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        focusNoteEditorForEditing();
        document.execCommand('insertHTML', false, checkboxHtml);
        this.updateCurrentNote();
        return;
    }

    const range = sel.getRangeAt(0);
    let common = range.commonAncestorContainer;
    if (common.nodeType === 3) common = common.parentNode;

    if (!contentEl.contains(common)) {
        focusNoteEditorForEditing();
        document.execCommand('insertHTML', false, checkboxHtml);
        this.updateCurrentNote();
        return;
    }

    const selectedText = sel.toString();
    if (!selectedText.trim()) {
        focusNoteEditorForEditing();
        document.execCommand('insertHTML', false, checkboxHtml);
        this.updateCurrentNote();
        return;
    }

    const lines = selectedText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let html = '';
    for (const line of lines) {
        const safe = Utils.escapeHtml(line);
        html += `<div><span class="custom-checkbox" contenteditable="false"></span>&nbsp;${safe}</div>`;
    }

    focusNoteEditorForEditing();
    document.execCommand('insertHTML', false, html);
    this.updateCurrentNote();
};

app.applyTextStyle = function (kind) {
    const contentEl = document.getElementById('noteContentInput');
    if (!contentEl) return;
    focusNoteEditorForEditing();

    const blockTagMap = {
        'title': 'h1',
        'heading': 'h2',
        'subheading': 'h3',
        'body': 'p'
    };
    const blockTag = blockTagMap[kind] || 'p';

    document.execCommand('formatBlock', false, blockTag);
    if (kind === 'body') {
        document.execCommand('removeFormat', false, null);
    }
    this.closeDropdown('textStyleDropdown');
    this.updateCurrentNote();
};

app.toggleTextStyleDropdown = function (e) {
    this.toggleDropdown(e, 'textStyleDropdown', 'textStyleBtn');
};

async function cyclePaperStyle() {
    const note = app.getActiveNote();
    if (!note) return;

    const styles = ['blank', 'lined'];
    const currentStyle = note.paper_style || 'blank';
    const currentIndex = styles.indexOf(currentStyle);
    const nextIndex = (currentIndex + 1) % styles.length;
    const newStyle = styles[nextIndex];
    const updatedAt = new Date().toISOString();

    note.paper_style = newStyle;

    if (!isOnline()) {
        note.updated_at = updatedAt;
        try {
            await saveNoteOffline({ ...note, user_id: CURRENT_USER_ID });
        } catch (e) {
            console.error('[Offline] Failed to save paper style offline:', e);
        }
        app.renderEditor();
        return;
    }

    const { error } = await supabaseClient
        .from(NOTES_TABLE)
        .update({ paper_style: newStyle, updated_at: updatedAt })
        .eq('id', note.id)
        .eq('user_id', CURRENT_USER_ID);

    if (error) {
        console.error('Error cycling paper style:', error);
        return;
    }

    note.updated_at = updatedAt;
    try {
        await app.saveSingleNoteToIndexedDB({ ...note, user_id: CURRENT_USER_ID });
    } catch (e) {
        console.error('[Offline] Failed to cache paper style:', e);
    }
    app.updateNoteItemInList(note.id);
    app.renderEditor();
}
app.cyclePaperStyle = cyclePaperStyle;

app.stripLinedSnapHtml = function (html) {
    if (!html || !html.includes('--lined-snap-mb')) return html || '';
    return html
        .replace(/--lined-snap-mb:\s*[^;"]+;?\s*/gi, '')
        .replace(/\sstyle="\s*"/gi, '');
};

app.alignLinedEditor = function () {
    const inputArea = document.getElementById('editorInputArea');
    const contentEl = document.getElementById('noteContentInput');
    if (!inputArea || !contentEl) return;

    const isLined = inputArea.classList.contains('style-lined');
    const snapSelector = 'img, figure, table, pre';
    const blocks = contentEl.querySelectorAll(snapSelector);

    if (!isLined) {
        blocks.forEach((el) => {
            el.style.removeProperty('--lined-snap-mb');
            if (el.getAttribute('style') === '') el.removeAttribute('style');
        });
        return;
    }

    const lineH = parseFloat(getComputedStyle(inputArea).getPropertyValue('--paper-line-h')) || 32;

    if (!app._linedResizeObserver && typeof ResizeObserver === 'function') {
        let timer = null;
        let lastWidth = contentEl.offsetWidth;
        app._linedResizeObserver = new ResizeObserver(() => {
            if (!document.getElementById('editorInputArea')?.classList.contains('style-lined')) return;
            const curW = contentEl.offsetWidth;
            if (curW === lastWidth) return;
            lastWidth = curW;
            clearTimeout(timer);
            timer = setTimeout(() => app.alignLinedEditor(), 60);
        });
        app._linedResizeObserver.observe(contentEl);
    }

    blocks.forEach((el) => {
        // Avoid double-snapping an <img> already inside a snapped <figure>
        if (el.tagName === 'IMG' && el.closest('figure')) return;
        if (el.tagName === 'IMG' && !el.complete && !el.dataset.linedLoadBound) {
            el.dataset.linedLoadBound = '1';
            el.addEventListener('load', () => {
                delete el.dataset.linedLoadBound;
                app.alignLinedEditor();
            }, { once: true });
        }
        const h = el.getBoundingClientRect().height;
        if (!h || h <= 0) return;
        const remainder = h % lineH;
        const pad = remainder < 0.5 ? 0 : Math.round(lineH - remainder);
        const curVal = el.style.getPropertyValue('--lined-snap-mb').trim();
        const nextVal = pad > 0 ? `${pad}px` : '';
        if (curVal !== nextVal) {
            if (nextVal) el.style.setProperty('--lined-snap-mb', nextVal);
            else el.style.removeProperty('--lined-snap-mb');
        }
    });
};

// ========================================================================
// 7.2 IMAGE UPLOAD — OPTIMIZED
// Choice modal (Take Photo vs Upload a Pic) + Camera Permission Flow +
// Capacitor Camera Plugin Integration & Web Fallback + EXIF Strip + WebP
// ========================================================================

app.triggerImageUpload = function () {
    const sheet = document.getElementById("imageSourceActionSheet");
    if (sheet) {
        sheet.classList.add("show");
    } else {
        const galleryInput = document.getElementById("galleryUploadInput") || document.getElementById("imgUpload");
        if (galleryInput) galleryInput.click();
    }
};

app.closeImageSourceSheet = function (e) {
    if (e && e.target && e.target !== document.getElementById("imageSourceActionSheet") && !e.target.classList.contains("image-action-sheet-cancel")) {
        return;
    }
    const sheet = document.getElementById("imageSourceActionSheet");
    if (sheet) {
        sheet.classList.remove("show");
    }
};

app.chooseImageSource = async function (source) {
    app.closeImageSourceSheet();

    if (source === "scan") {
        await app.captureDocumentScan();
    } else if (source === "camera") {
        await app.capturePhotoFromCamera();
    } else {
        await app.pickPhotoFromGallery();
    }
};

function enhanceDocumentCanvas(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;

    // High-contrast document enhancement: whiten paper backgrounds and deepen ink
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        let enhanced;
        if (lum > 160) {
            enhanced = Math.min(255, lum * 1.25);
        } else if (lum < 115) {
            enhanced = Math.max(0, lum * 0.72);
        } else {
            const norm = (lum - 115) / (160 - 115);
            enhanced = 82 + norm * (200 - 82);
        }

        data[i] = enhanced;
        data[i + 1] = enhanced;
        data[i + 2] = enhanced;
    }
    ctx.putImageData(imgData, 0, 0);
}

app.captureDocumentScan = async function () {
    const Camera = window.Capacitor?.Plugins?.Camera;
    let imageBlob = null;

    if (Camera) {
        try {
            const permStatus = await Camera.checkPermissions();
            if (permStatus.camera !== "granted") {
                const requested = await Camera.requestPermissions({ permissions: ["camera"] });
                if (requested.camera !== "granted") {
                    alert("Camera permission is required to scan documents.");
                    return;
                }
            }

            const photo = await Camera.getPhoto({
                quality: 90,
                allowEditing: false,
                resultType: "uri",
                source: "CAMERA"
            });

            if (photo && photo.webPath) {
                const res = await fetch(photo.webPath);
                imageBlob = await res.blob();
            }
        } catch (err) {
            if (err && (err.message?.includes("cancelled") || err.message?.includes("User cancelled"))) {
                return;
            }
            console.error("[Scan] Error capturing document:", err);
            alert("Could not scan document: " + (err.message || err));
            return;
        }
    } else {
        const cameraInput = document.getElementById("cameraUploadInput");
        if (cameraInput) {
            cameraInput.dataset.isScan = "true";
            cameraInput.click();
            return;
        }
    }

    if (!imageBlob) return;

    try {
        const bitmap = await createImageBitmap(imageBlob);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        enhanceDocumentCanvas(canvas);

        canvas.toBlob(async (scannedBlob) => {
            if (!scannedBlob) return;
            const file = new File([scannedBlob], "scan_" + Date.now() + ".webp", { type: "image/webp" });
            await app.processAndInsertImage(file);
            if (typeof showToast === 'function') {
                showToast('Document scanned and enhanced!');
            }
        }, "image/webp", 0.90);
    } catch (e) {
        console.error('[Scan] Processing error:', e);
        const file = new File([imageBlob], "scan_" + Date.now() + ".jpg", { type: "image/jpeg" });
        await app.processAndInsertImage(file);
    }
};

app.capturePhotoFromCamera = async function () {
    const Camera = window.Capacitor?.Plugins?.Camera;

    if (Camera) {
        try {
            // ── Request Camera permission explicitly on Android ──
            const permStatus = await Camera.checkPermissions();
            if (permStatus.camera !== "granted") {
                const requested = await Camera.requestPermissions({ permissions: ["camera"] });
                if (requested.camera !== "granted") {
                    alert("Camera permission was denied. Please allow camera access in device Settings to take photos.");
                    return;
                }
            }

            const photo = await Camera.getPhoto({
                quality: 85,
                allowEditing: false,
                resultType: "uri",
                source: "CAMERA"
            });

            if (photo && photo.webPath) {
                const res = await fetch(photo.webPath);
                const blob = await res.blob();
                const ext = photo.format || "jpg";
                const mime = photo.format === "png" ? "image/png" : "image/jpeg";
                const file = new File([blob], "camera_" + Date.now() + "." + ext, { type: mime });
                await app.processAndInsertImage(file);
            }
        } catch (err) {
            if (err && (err.message?.includes("cancelled") || err.message?.includes("User cancelled"))) {
                return;
            }
            console.error("[Camera] Error taking photo:", err);
            alert("Could not capture photo: " + (err.message || err));
        }
    } else {
        // ── Web browser fallback ──
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ video: true });
                stream.getTracks().forEach(track => track.stop());
            } catch (err) {
                alert("Camera permission was denied. Please allow camera access in browser settings.");
                return;
            }
        }
        const cameraInput = document.getElementById("cameraUploadInput");
        if (cameraInput) {
            cameraInput.click();
        } else {
            const fallback = document.getElementById("imgUpload");
            if (fallback) fallback.click();
        }
    }
};

app.pickPhotoFromGallery = async function () {
    const Camera = window.Capacitor?.Plugins?.Camera;

    if (Camera) {
        try {
            const photo = await Camera.getPhoto({
                quality: 85,
                allowEditing: false,
                resultType: "uri",
                source: "PHOTOS"
            });

            if (photo && photo.webPath) {
                const res = await fetch(photo.webPath);
                const blob = await res.blob();
                const ext = photo.format || "jpg";
                const mime = photo.format === "png" ? "image/png" : "image/jpeg";
                const file = new File([blob], "gallery_" + Date.now() + "." + ext, { type: mime });
                await app.processAndInsertImage(file);
            }
        } catch (err) {
            if (err && (err.message?.includes("cancelled") || err.message?.includes("User cancelled"))) {
                return;
            }
            console.error("[Gallery] Native picker error, using file input:", err);
            const galleryInput = document.getElementById("galleryUploadInput") || document.getElementById("imgUpload");
            if (galleryInput) galleryInput.click();
        }
    } else {
        const galleryInput = document.getElementById("galleryUploadInput") || document.getElementById("imgUpload");
        if (galleryInput) galleryInput.click();
    }
};

// ── Step 1: Strip EXIF metadata from JPEG ───────────────────────────────
// Works by finding and removing the APP1 EXIF marker from raw bytes.
// No external library needed — pure ArrayBuffer manipulation.
function stripExif(arrayBuffer) {
    const data = new DataView(arrayBuffer);

    // Must start with JPEG SOI marker FF D8
    if (data.getUint16(0) !== 0xFFD8) return arrayBuffer;

    const result = [new Uint8Array([0xFF, 0xD8])];
    let offset = 2;

    while (offset < data.byteLength - 1) {
        if (data.getUint8(offset) !== 0xFF) break;

        const marker = data.getUint16(offset);
        const segmentLength = data.getUint16(offset + 2) + 2;

        // APP1 (0xFFE1) is where EXIF lives — skip it entirely
        if (marker === 0xFFE1) {
            offset += segmentLength;
            continue;
        }

        result.push(new Uint8Array(arrayBuffer, offset, segmentLength));
        offset += segmentLength;

        // SOS marker means image data starts — copy the rest raw
        if (marker === 0xFFDA) {
            result.push(new Uint8Array(arrayBuffer, offset));
            break;
        }
    }

    const totalLength = result.reduce((acc, chunk) => acc + chunk.byteLength, 0);
    const merged = new Uint8Array(totalLength);
    let pos = 0;
    for (const chunk of result) {
        merged.set(chunk, pos);
        pos += chunk.byteLength;
    }
    return merged.buffer;
}

// ── Steps 2 & 3: Resize (if > 2400px) + convert to WebP ────────────────
// quality: 1.0 = lossless-equivalent for WebP, visually identical to source
function processImageToWebP(blob, maxDimension = 2400, quality = 1.0) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        const img = new Image();

        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Image load failed'));
        };

        img.onload = () => {
            URL.revokeObjectURL(url);

            let { width, height } = img;

            // Only resize if either dimension exceeds the cap
            if (width > maxDimension || height > maxDimension) {
                if (width >= height) {
                    height = Math.round((height * maxDimension) / width);
                    width = maxDimension;
                } else {
                    width = Math.round((width * maxDimension) / height);
                    height = maxDimension;
                }
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;

            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);

            // Check WebP support — fall back to PNG if not supported
            const supportsWebP = canvas.toDataURL('image/webp').startsWith('data:image/webp');
            const mimeType = supportsWebP ? 'image/webp' : 'image/png';

            canvas.toBlob(
                (resultBlob) => {
                    if (!resultBlob) {
                        reject(new Error('Canvas toBlob failed'));
                        return;
                    }
                    resolve({ blob: resultBlob, mimeType });
                },
                mimeType,
                quality
            );
        };

        img.src = url;
    });
}

// ── Process & insert image into current note ─────────────────────────────
app.processAndInsertImage = async function (file) {
    if (!file) return;

    const MAX_RAW_SIZE = 5 * 1024 * 1024; // 5MB raw cap before any processing
    if (file.size > MAX_RAW_SIZE) {
        alert("File is too large. Maximum allowed is 5MB. Your file is " + (file.size / (1024 * 1024)).toFixed(2) + "MB.");
        return;
    }

    const contentEl = document.getElementById("noteContentInput");
    focusNoteEditorWithoutKeyboard();

    const placeholderId = "img-placeholder-" + Date.now();
    document.execCommand("insertHTML", false,
        '<span id="' + placeholderId + '" style="opacity:0.45;font-style:italic;font-size:13px;">⏳ Processing image…</span>'
    );

    try {
        // ── 1. Strip EXIF (JPEG only) ──
        let processedBlob = file;
        if (file.type === "image/jpeg" || file.type === "image/jpg") {
            const buffer = await file.arrayBuffer();
            const stripped = stripExif(buffer);
            processedBlob = new Blob([stripped], { type: "image/jpeg" });
        }

        // ── 2 & 3. Resize if huge + convert to WebP ──
        const { blob: finalBlob, mimeType } = await processImageToWebP(processedBlob);

        // ── 4. Encode as base64 so the image is saved inside the encrypted note ──
        const imageUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(reader.error || new Error("Image encoding failed."));
            reader.onload = () => {
                if (typeof reader.result !== "string") {
                    reject(new Error("Image encoding returned invalid data."));
                    return;
                }
                resolve(reader.result);
            };
            reader.readAsDataURL(finalBlob);
        });

        // ── Insert image into note ──
        const placeholder = document.getElementById(placeholderId);
        const imgHtml = '<img src="' + imageUrl + '" style="max-width:95%;border-radius:12px;" /><div><br></div>';

        if (placeholder) {
            placeholder.outerHTML = imgHtml;
        } else {
            focusNoteEditorWithoutKeyboard();
            document.execCommand("insertHTML", false, imgHtml);
        }

        if (app.updateCurrentNote) {
            app.updateCurrentNote();
        }

    } catch (err) {
        console.error("[ImageUpload] Failed:", err);
        const placeholder = document.getElementById(placeholderId);
        if (placeholder) placeholder.remove();
        alert("Image upload failed: " + (err.message || err));
    }
};

app.handleImageFile = async function (input) {
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    if (input.dataset.isScan === "true") {
        input.dataset.isScan = "";
        try {
            const bitmap = await createImageBitmap(file);
            const canvas = document.createElement("canvas");
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(bitmap, 0, 0);
            enhanceDocumentCanvas(canvas);
            canvas.toBlob(async (scannedBlob) => {
                if (scannedBlob) {
                    const enhancedFile = new File([scannedBlob], "scan_" + Date.now() + ".webp", { type: "image/webp" });
                    await app.processAndInsertImage(enhancedFile);
                } else {
                    await app.processAndInsertImage(file);
                }
            }, "image/webp", 0.90);
        } catch (e) {
            await app.processAndInsertImage(file);
        }
    } else {
        await app.processAndInsertImage(file);
    }
    input.value = "";
};

// ========================================================================
// 7.3 UNDO/REDO FUNCTIONALITY 
// (With Debounced History Recording, State Comparison to Prevent Redundant Entries, and Dynamic Button State Management)
// ========================================================================

app.initializeHistoryForNote = function () {
    if (!this.activeNoteId) return;

    const note = this.getActiveNote();
    if (!note) return;

    const contentInput = document.getElementById('noteContentInput');

    this.ui.undoRedoManager.clear();
    this.ui.undoRedoManager.push({
        title: note.title || '',
        content: contentInput?.innerHTML || ''
    });

    this.ui.lastSavedState = {
        title: note.title || '',
        content: contentInput?.innerHTML || ''
    };

    this.updateUndoRedoButtons();
};

app.recordHistory = function () {
    if (!this.activeNoteId) return;

    const titleInput = document.getElementById('noteTitleInput');
    const contentInput = document.getElementById('noteContentInput');

    const currentState = {
        title: titleInput?.value || '',
        content: contentInput?.innerHTML || ''
    };

    const lastState = this.ui.undoRedoManager.getCurrentState();
    if (lastState &&
        lastState.title === currentState.title &&
        lastState.content === currentState.content) {
        return;
    }

    this.ui.undoRedoManager.push(currentState);
    this.updateUndoRedoButtons();
};

app.debounceRecordHistory = function () {
    clearTimeout(this.ui.debounceTimer);
    this.ui.debounceTimer = setTimeout(() => {
        this.recordHistory();
    }, this.ui.debounceDelay);
};

app.performUndo = function () {
    const previousState = this.ui.undoRedoManager.undo();
    if (!previousState) return;

    const titleInput = document.getElementById('noteTitleInput');
    const contentInput = document.getElementById('noteContentInput');

    this.ui.undoRedoManager.isApplyingHistory = true;
    if (titleInput) titleInput.value = previousState.title;
    if (contentInput) contentInput.innerHTML = sanitizeNoteHtml(previousState.content);
    this.ui.undoRedoManager.isApplyingHistory = false;

    if (typeof this.alignLinedEditor === 'function') this.alignLinedEditor();
    this.updateCurrentNote();
    this.updateUndoRedoButtons();
};

app.performRedo = function () {
    const nextState = this.ui.undoRedoManager.redo();
    if (!nextState) return;

    const titleInput = document.getElementById('noteTitleInput');
    const contentInput = document.getElementById('noteContentInput');

    this.ui.undoRedoManager.isApplyingHistory = true;
    if (titleInput) titleInput.value = nextState.title;
    if (contentInput) contentInput.innerHTML = sanitizeNoteHtml(nextState.content);
    this.ui.undoRedoManager.isApplyingHistory = false;

    if (typeof this.alignLinedEditor === 'function') this.alignLinedEditor();
    this.updateCurrentNote();
    this.updateUndoRedoButtons();
};

app.updateUndoRedoButtons = function () {
    const undoBtn = document.getElementById('undoBtn');
    const redoBtn = document.getElementById('redoBtn');

    if (undoBtn) {
        undoBtn.disabled = !this.ui.undoRedoManager.canUndo();
        undoBtn.style.opacity = this.ui.undoRedoManager.canUndo() ? '1' : '0.5';
        undoBtn.style.cursor = this.ui.undoRedoManager.canUndo() ? 'pointer' : 'not-allowed';
    }

    if (redoBtn) {
        redoBtn.disabled = !this.ui.undoRedoManager.canRedo();
        redoBtn.style.opacity = this.ui.undoRedoManager.canRedo() ? '1' : '0.5';
        redoBtn.style.cursor = this.ui.undoRedoManager.canRedo() ? 'pointer' : 'not-allowed';
    }
};

// ============================================================================
// 8. DROPDOWN & MENU FUNCTIONS (With Click Outside Handling, Dynamic Positioning, and Mobile Compatibility)
// ============================================================================

app.toggleDropdown = function (e, dropdownId, triggerId) {
    e.stopPropagation();
    const dropdown = document.getElementById(dropdownId);
    const trigger = document.getElementById(triggerId);
    if (!dropdown || !trigger) return;

    if (dropdownId === 'accountDropdown') {
        const isClosing = dropdown.classList.contains('account-closing');
        const isOpen = dropdown.classList.contains('open') || dropdown.classList.contains('is-open');
        if (isOpen && !isClosing) {
            this.closeAccountDropdown(dropdown, trigger);
        } else {
            this.openAccountDropdown(dropdown, trigger);
        }
        return;
    }

    const isOpen = dropdown.classList.contains('open') || dropdown.classList.contains('is-open');
    if (isOpen) {
        this.closeDropdown(dropdownId);
        trigger.setAttribute('aria-expanded', 'false');
        return;
    }

    const rect = trigger.getBoundingClientRect();
    this.positionMenuByDirection(
        dropdown,
        rect.left + rect.width / 2,
        rect.bottom,
        rect.top,
    );

    dropdown.classList.add('open', 'is-open');
    dropdown.setAttribute('aria-expanded', 'true');
    dropdown.setAttribute('aria-hidden', 'false');
    trigger.setAttribute('aria-expanded', 'true');
};

app.positionAccountDropdown = function (dropdown, trigger) {
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft || 0;
    const viewportTop = viewport?.offsetTop || 0;
    const viewportRight = viewportLeft + (viewport?.width || window.innerWidth);
    const viewportBottom = viewportTop + (viewport?.height || window.innerHeight);
    const origin = dropdown.getBoundingClientRect();
    const margin = 8;
    const availableWidth = Math.max(1, viewportRight - origin.left - margin);
    const availableHeight = Math.max(1, viewportBottom - origin.top - margin);
    const width = Math.min(280, availableWidth);
    dropdown.accountPillLeft = origin.left;
    dropdown.accountPillTop = origin.top;
    dropdown.accountPillWidth = origin.width;
    dropdown.accountPillHeight = origin.height;
    dropdown.accountPillCornerRadius = Math.min(origin.width, origin.height) / 2;

    dropdown.accountCollapsedShadow = getComputedStyle(dropdown).boxShadow;
    dropdown.classList.add('account-expanded', 'account-measuring');
    Object.assign(dropdown.style, {
        position: 'fixed',
        left: `${origin.left}px`,
        top: `${origin.top}px`,
        width: `${width}px`,
        maxHeight: `${availableHeight}px`,
        height: 'auto',
    });
    if (!dropdown.accountSlot && dropdown.parentNode) {
        const parent = dropdown.parentNode;
        dropdown.accountSlot = {
            parent,
            minHeight: parent.style.minHeight,
        };
        parent.style.minHeight = `${origin.height}px`;
        document.body.appendChild(dropdown);
    }
    const expandedRect = dropdown.getBoundingClientRect();
    dropdown.accountExpandedShadow = getComputedStyle(dropdown).boxShadow;
    const height = Math.min(expandedRect.height, availableHeight);
    dropdown.accountExpandedWidth = width;
    dropdown.accountExpandedHeight = height;
    dropdown.accountOpenOvershootWidth = Math.min(width * 1.025, availableWidth);
    dropdown.accountOpenOvershootHeight = Math.min(height * 1.035, availableHeight);
    dropdown.accountOpenOvershootLeft = Math.max(viewportLeft + margin, origin.left - 2);
    dropdown.accountOpenOvershootTop = Math.max(viewportTop + margin, origin.top - 2);

    dropdown.classList.remove('account-measuring', 'account-expanded');
    Object.assign(dropdown.style, {
        position: 'fixed',
        left: `${origin.left}px`,
        top: `${origin.top}px`,
        width: `${origin.width}px`,
        height: `${origin.height}px`,
        maxHeight: `${availableHeight}px`,
        overflowY: 'hidden',
    });
    dropdown.getBoundingClientRect();
};

app.openAccountDropdown = function (dropdown, trigger) {
    const activeAnimation = dropdown.accountAnimation;
    const interruptedClose = dropdown.classList.contains('account-closing') && activeAnimation;
    let fromLeft;
    let fromTop;
    let fromWidth;
    let fromHeight;
    if (interruptedClose) {
        const currentRect = dropdown.getBoundingClientRect();
        fromLeft = currentRect.left;
        fromTop = currentRect.top;
        fromWidth = currentRect.width;
        fromHeight = currentRect.height;
        const currentRadius = getComputedStyle(dropdown).borderRadius;
        if (activeAnimation.commitStyles) {
            activeAnimation.commitStyles();
        } else {
            dropdown.style.borderRadius = currentRadius;
        }
    }
    activeAnimation?.cancel();
    dropdown.accountAnimation = null;

    if (interruptedClose) {
        dropdown.style.left = `${fromLeft}px`;
        dropdown.style.top = `${fromTop}px`;
        dropdown.style.width = `${fromWidth}px`;
        dropdown.style.height = `${fromHeight}px`;
    } else {
        this.positionAccountDropdown(dropdown, trigger);
        fromLeft = dropdown.accountPillLeft;
        fromTop = dropdown.accountPillTop;
        fromWidth = dropdown.accountPillWidth;
        fromHeight = dropdown.accountPillHeight;
    }
    const openingRadius = interruptedClose
        ? getComputedStyle(dropdown).borderRadius
        : `${dropdown.accountPillCornerRadius}px`;
    const expandedRadius = `${dropdown.accountPillCornerRadius}px`;
    const openingShadow = interruptedClose
        ? getComputedStyle(dropdown).boxShadow
        : dropdown.accountCollapsedShadow;
    dropdown.classList.remove('account-closing');
    dropdown.classList.add('account-expanded', 'open', 'is-open');
    const expandedShadow = dropdown.accountExpandedShadow || getComputedStyle(dropdown).boxShadow;
    const menuContent = dropdown.querySelector('.account-dropdown-inner');
    if (menuContent) {
        menuContent.inert = false;
        menuContent.setAttribute('aria-hidden', 'false');
    }
    dropdown.querySelector('.account-email')?.setAttribute('aria-hidden', 'false');
    const themeToggle = dropdown.querySelector('.account-theme-toggle');
    if (themeToggle) {
        themeToggle.inert = false;
        themeToggle.setAttribute('aria-hidden', 'false');
    }
    trigger.setAttribute('aria-expanded', 'true');

    if (typeof dropdown.animate !== 'function') {
        dropdown.style.left = `${dropdown.accountPillLeft}px`;
        dropdown.style.top = `${dropdown.accountPillTop}px`;
        dropdown.style.width = `${dropdown.accountExpandedWidth}px`;
        dropdown.style.height = `${dropdown.accountExpandedHeight}px`;
        return;
    }

    const noAnim = document.documentElement.getAttribute('data-perf-no-animations') === 'true';
    const reducedMotion = noAnim || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ui = document.documentElement.getAttribute('data-ui') || 'ios';
    const duration = ui === 'nothing' ? 560 : ui === 'md3e' ? 640 : 720;
    const easing = ui === 'ios'
        ? 'cubic-bezier(.32,.72,0,1)'
        : ui === 'nothing'
            ? 'cubic-bezier(.2,0,0,1)'
            : 'cubic-bezier(.2,.8,.2,1)';
    const animation = dropdown.animate([
        { left: `${fromLeft}px`, top: `${fromTop}px`, width: `${fromWidth}px`, height: `${fromHeight}px`, borderRadius: openingRadius, boxShadow: openingShadow, offset: 0 },
            {
                left: `${dropdown.accountOpenOvershootLeft}px`,
                top: `${dropdown.accountOpenOvershootTop}px`,
                width: `${dropdown.accountOpenOvershootWidth}px`,
                height: `${dropdown.accountOpenOvershootHeight}px`,
                borderRadius: expandedRadius,
                boxShadow: expandedShadow,
                offset: 0.84,
            },
            {
                left: `${dropdown.accountPillLeft}px`,
                top: `${dropdown.accountPillTop}px`,
                width: `${dropdown.accountExpandedWidth}px`,
                height: `${dropdown.accountExpandedHeight}px`,
                borderRadius: expandedRadius,
                boxShadow: expandedShadow,
                offset: 1,
            },
    ], {
            duration: reducedMotion ? 1 : duration,
            easing,
    });
    dropdown.accountAnimation = animation;
    animation.onfinish = () => {
        if (dropdown.accountAnimation !== animation) return;
        dropdown.accountAnimation = null;
        dropdown.style.left = `${dropdown.accountPillLeft}px`;
        dropdown.style.top = `${dropdown.accountPillTop}px`;
        dropdown.style.width = `${dropdown.accountExpandedWidth}px`;
        dropdown.style.height = `${dropdown.accountExpandedHeight}px`;
        dropdown.style.borderRadius = expandedRadius;
        dropdown.style.removeProperty('box-shadow');
        animation.cancel();
    };
};

app.closeAccountDropdown = function (dropdown, trigger) {
    const activeAnimation = dropdown.accountAnimation;
    const isOpen = dropdown.classList.contains('account-expanded');
    const isClosing = dropdown.classList.contains('account-closing');
    if (!isOpen && !isClosing && !activeAnimation) {
        trigger?.setAttribute('aria-expanded', 'false');
        return;
    }

    if (activeAnimation) {
        if (activeAnimation.commitStyles) {
            activeAnimation.commitStyles();
        }
    }
    const currentRect = dropdown.getBoundingClientRect();
    const fromWidth = currentRect.width;
    const fromHeight = currentRect.height;
    const fromRadius = getComputedStyle(dropdown).borderRadius;
    const fromShadow = getComputedStyle(dropdown).boxShadow;
    activeAnimation?.cancel();
    dropdown.accountAnimation = null;

    dropdown.classList.remove('open', 'is-open');
    dropdown.classList.add('account-closing');
    trigger?.setAttribute('aria-expanded', 'false');
    const menuContent = dropdown.querySelector('.account-dropdown-inner');
    if (menuContent) {
        menuContent.inert = true;
        menuContent.setAttribute('aria-hidden', 'true');
    }
    dropdown.querySelector('.account-email')?.setAttribute('aria-hidden', 'true');
    const themeToggle = dropdown.querySelector('.account-theme-toggle');
    if (themeToggle) {
        themeToggle.inert = true;
        themeToggle.setAttribute('aria-hidden', 'true');
    }

    const toWidth = dropdown.accountPillWidth || fromWidth;
    const toHeight = dropdown.accountPillHeight || fromHeight;
    const pillCornerRadius = dropdown.accountPillCornerRadius || Math.min(toWidth, toHeight) / 2;
    const collapsedRadius = `${pillCornerRadius}px`;

    dropdown.style.width = `${fromWidth}px`;
    dropdown.style.height = `${fromHeight}px`;
    const finishClose = () => {
        dropdown.classList.remove('account-expanded', 'account-closing');
        [
            'position', 'left', 'top', 'width', 'height', 'max-height',
            'overflow-y',
            'border-radius', 'box-shadow',
        ].forEach(property => dropdown.style.removeProperty(property));
        dropdown.accountCollapsedShadow = null;
        dropdown.accountExpandedShadow = null;
        dropdown.accountPillLeft = null;
        dropdown.accountPillTop = null;
        dropdown.accountPillWidth = null;
        dropdown.accountPillHeight = null;
        dropdown.accountPillCornerRadius = null;
        dropdown.accountExpandedWidth = null;
        dropdown.accountExpandedHeight = null;
        dropdown.accountOpenOvershootLeft = null;
        dropdown.accountOpenOvershootTop = null;
        dropdown.accountOpenOvershootWidth = null;
        dropdown.accountOpenOvershootHeight = null;
        if (dropdown.accountSlot?.parent) {
            const { parent, minHeight } = dropdown.accountSlot;
            parent.appendChild(dropdown);
            parent.style.minHeight = minHeight;
            dropdown.accountSlot = null;
        }
        trigger?.setAttribute('aria-expanded', 'false');
    };

    if (typeof dropdown.animate !== 'function') {
        finishClose();
        return;
    }

    const noAnim = document.documentElement.getAttribute('data-perf-no-animations') === 'true';
    const reducedMotion = noAnim || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ui = document.documentElement.getAttribute('data-ui') || 'ios';
    const duration = ui === 'nothing' ? 360 : ui === 'md3e' ? 420 : 460;
    const easing = ui === 'ios' ? 'cubic-bezier(.4,0,1,1)' : 'cubic-bezier(.2,0,0,1)';
    const animation = dropdown.animate([
        { width: `${fromWidth}px`, height: `${fromHeight}px`, borderRadius: fromRadius, boxShadow: fromShadow, offset: 0 },
        { width: `${toWidth}px`, height: `${toHeight}px`, borderRadius: collapsedRadius, boxShadow: dropdown.accountCollapsedShadow, offset: 1 },
    ], {
        duration: reducedMotion ? 1 : duration,
        easing,
    });
    dropdown.accountAnimation = animation;
    animation.onfinish = () => {
        if (dropdown.accountAnimation !== animation) return;
        dropdown.accountAnimation = null;
        dropdown.style.width = `${toWidth}px`;
        dropdown.style.height = `${toHeight}px`;
        dropdown.style.borderRadius = collapsedRadius;
        animation.cancel();
        finishClose();
    };
};

app.closeDropdown = function (dropdownId) {
    const dropdown = document.getElementById(dropdownId);
    if (dropdownId === 'accountDropdown' && dropdown) {
        this.closeAccountDropdown(dropdown, document.getElementById('accountBtn'));
        return;
    }
    if (dropdown) {
        dropdown.classList.remove('open', 'is-open');
        dropdown.setAttribute('aria-expanded', 'false');
        dropdown.setAttribute('aria-hidden', 'true');
        dropdown._triggerEl = null;
    }
    if (dropdownId === 'noteActionsMenu') {
        this.closeDropdown('noteMoveMenu');
    }
};

app.handleDropdownClose = function (dropdownId, triggerIds, e) {
    const dropdown = document.getElementById(dropdownId);
    const ids = Array.isArray(triggerIds) ? triggerIds : [triggerIds];
    const triggers = ids.map(id => document.getElementById(id)).filter(Boolean);
    if (!dropdown || !triggers.length) return;
    const hitTrigger = triggers.some(trigger => trigger.contains(e.target));
    if (!dropdown.contains(e.target) && !hitTrigger) {
        if (dropdownId === 'accountDropdown') {
            this.closeAccountDropdown(dropdown, triggers[0]);
            return;
        }
        dropdown.classList.remove('open', 'is-open');
        dropdown.setAttribute('aria-expanded', 'false');
        dropdown.setAttribute('aria-hidden', 'true');
        triggers.forEach(trigger => trigger.setAttribute('aria-expanded', 'false'));
    }
};

app.handleMenuCloseOnly = function (menuId, e) {
    const menu = document.getElementById(menuId);
    if (!menu) return;
    if (menu._triggerEl && menu._triggerEl.contains && menu._triggerEl.contains(e.target)) {
        return;
    }
    if (menuId === 'noteActionsMenu' && e.target?.closest?.('.note-more-btn')) {
        return;
    }
    if (menuId === 'folderActionsMenu' && e.target?.closest?.('.folder-more-btn')) {
        return;
    }
    if (!menu.contains(e.target)) {
        menu.classList.remove('open', 'is-open');
        menu.setAttribute('aria-expanded', 'false');
        menu.setAttribute('aria-hidden', 'true');
        menu._triggerEl = null;
    }
};

app.toggleShareDropdown = function (e) {
    this.toggleDropdown(e, 'shareDropdown', 'shareBtn');
};

app.toggleAccountDropdown = function (e) {
    this.toggleDropdown(e, 'accountDropdown', 'accountBtn');
};

app.toggleShareDropdownFromMobile = function (e) {
    this.toggleDropdown(e, 'shareDropdown', 'mobileShareBtn');
};

// ========================================================================
// 8.1 NOTE ACTIONS MENU (With Dynamic Pin/Unpin Text and Icon, and Context Menu Support)
// ========================================================================

app.positionMenuByDirection = function (menu, x, y, anchorTop = y) {
    if (!menu) return;

    const margin = 8;
    const gap = 8;
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft || 0;
    const viewportTop = viewport?.offsetTop || 0;
    const viewportRight = viewportLeft + (viewport?.width || window.innerWidth);
    const viewportBottom = viewportTop + (viewport?.height || window.innerHeight);
    menu.style.maxWidth = `${Math.max(150, viewportRight - viewportLeft - margin * 2)}px`;
    menu.style.maxHeight = '';
    menu.style.overflowY = '';
    const menuWidth = menu.offsetWidth || 180;
    const menuHeight = menu.offsetHeight || 160;
    const spaceBelow = viewportBottom - y - gap - margin;
    const spaceAbove = anchorTop - viewportTop - gap - margin;
    const fitsBelow = menuHeight <= spaceBelow;
    const fitsAbove = menuHeight <= spaceAbove;
    const openAbove = !fitsBelow && (fitsAbove || spaceAbove > spaceBelow);
    const availableHeight = Math.max(80, openAbove ? spaceAbove : spaceBelow);

    menu.classList.remove('direction-up', 'direction-down');
    menu.classList.add(openAbove ? 'direction-up' : 'direction-down');

    let left = x - menuWidth / 2;
    left = Math.max(viewportLeft + margin, Math.min(left, viewportRight - menuWidth - margin));

    if (openAbove) {
        menu.style.top = `${Math.max(viewportTop + margin, anchorTop - Math.min(menuHeight, availableHeight) - gap)}px`;
    } else {
        menu.style.top = `${y + gap}px`;
    }

    menu.style.left = `${left}px`;
    menu.style.maxHeight = `${availableHeight}px`;
    menu.style.overflowY = menuHeight > availableHeight ? 'auto' : '';
    menu.style.setProperty('--origin-x', `${Math.max(0, Math.min(100, ((x - left) / menuWidth) * 100))}%`);
    menu.style.setProperty('--origin-y', openAbove ? '100%' : '0%');
    menu.style.transformOrigin = 'var(--origin-x, 50%) var(--origin-y, 0%)';
};

app.openNoteActionsMenu = function (ev, noteId) {
    const menu = document.getElementById('noteActionsMenu');
    if (menu?.classList.contains('open') && menu.dataset.parentId === String(noteId)) {
        this.closeDropdown('noteActionsMenu');
        return;
    }

    this.activeNoteId = noteId;
    if (!menu) return;
    menu.dataset.parentId = String(noteId);
    this.closeDropdown('noteMoveMenu');

    const note = this.getActiveNote();
    const moveBtn = menu.querySelector('#moveNoteBtn');
    if (moveBtn) {
        moveBtn.style.display = '';
    }
    const pinBtn = menu.querySelector('#editorPinBtn') || menu.querySelector('#pinBtn');
    if (note && pinBtn) {
        const labelSpan = pinBtn.querySelector('.note-menu-label');
        if (labelSpan) {
            labelSpan.textContent = note.pinned ? 'Unpin' : 'Pin';
        } else {
            pinBtn.textContent = note.pinned ? 'Unpin' : 'Pin';
        }
    }
    const lockBtn = menu.querySelector('#lockNoteMenuBtn');
    if (lockBtn) {
        const lockedFolder = (this.folders || []).find(f => f.is_locked || /^locked$/i.test(String(f.name || '').trim()));
        const lfSupported = Boolean(window.LockedFolder && window.LockedFolder.isEnabled?.() && lockedFolder);
        const alreadyLocked = Boolean(lockedFolder && note && String(note.folder_id) === String(lockedFolder.id));
        lockBtn.hidden = !(lfSupported && note && !alreadyLocked);
    }

    const trigger = ev?.currentTarget || ev?.target;
    const triggerRect = trigger?.getBoundingClientRect?.();
    const x = triggerRect ? triggerRect.left + triggerRect.width / 2
        : (ev.clientX || (ev.touches?.[0]?.clientX) || 20);
    const y = triggerRect ? triggerRect.bottom
        : (ev.clientY || (ev.touches?.[0]?.clientY) || 20);

    menu._triggerEl = trigger || null;
    this.positionMenuByDirection(menu, x, y, triggerRect ? triggerRect.top : y);
    void menu.offsetWidth;
    menu.classList.add('open', 'is-open');
    menu.setAttribute('aria-expanded', 'true');
    menu.setAttribute('aria-hidden', 'false');
};

app.openLabelPickerForActiveNote = function (ev) {
    const note = this.getActiveNote();
    this.closeDropdown('noteActionsMenu');
    if (!note || !window.NotozLabels) return;
    window.NotozLabels.openPicker(ev, 'note', note.id);
};

app.openLabelPickerForPendingFolder = function (ev) {
    const folderId = this.pendingFolderId;
    this.closeDropdown('folderActionsMenu');
    if (!folderId || folderId === 'all' || !window.NotozLabels) return;
    window.NotozLabels.openPicker(ev, 'folder', folderId);
};

app.requestRenameActiveNoteFromMenu = async function () {
    const note = this.getActiveNote();
    this.closeDropdown('noteActionsMenu');
    if (!note) return;
    const res = await AppDialog.open({
        title: 'Rename Note',
        message: 'Enter a new title for this note:',
        showInput: true,
        defaultValue: note.title || '',
        confirmText: 'Rename',
    });
    if (!res || !res.confirmed) return;
    const nextTitle = (res.value || '').trim();
    if (!nextTitle || nextTitle === note.title) return;
    note.title = nextTitle;
    note.updated_at = new Date().toISOString();
    note._decrypted = true;
    await this.saveNote?.(note);
    this.renderNotesList();
    this.renderEditor();
};

app.duplicateActiveNoteFromMenu = async function () {
    const note = this.getActiveNote();
    this.closeDropdown('noteActionsMenu');
    if (!note) return;
    const baseTitle = (note.title || 'Untitled').trim();
    const newId = typeof crypto?.randomUUID === 'function'
        ? crypto.randomUUID()
        : `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date().toISOString();
    const copy = {
        ...note,
        id: newId,
        title: `${baseTitle} (Copy)`,
        pinned: false,
        created_at: now,
        updated_at: now,
        offline: true,
        synced: false,
        _decrypted: true,
    };
    this.notes.unshift(copy);
    this._invalidateFolderCounts?.();
    await this.saveNote?.(copy);
    this.renderFolders();
    this.renderNotesList();
    window.showToast?.('Note duplicated');
};

app.lockActiveNoteFromMenu = async function () {
    const note = this.getActiveNote();
    this.closeDropdown('noteActionsMenu');
    if (!note || !window.LockedFolder) return;
    const lockedFolder = (this.folders || []).find(f => f.is_locked || /^locked$/i.test(String(f.name || '').trim()));
    if (!lockedFolder) {
        window.showNotification?.('Locked Folder Unavailable', 'Enable Locked Folder in Settings first.', 'warning');
        return;
    }
    try {
        const moved = await this.moveNote(note.id, lockedFolder.id);
        if (moved && localStorage.getItem('locked_folder_notifications_disabled') !== 'true') {
            const noteTitle = (note.title || 'Untitled').trim() || 'Untitled';
            window.showNotification?.('Note Locked', `"${noteTitle}" moved to Locked Folder.`, 'success');
        }
    } catch (err) {
        console.warn('[Lock Note] error:', err);
        window.showNotification?.('Lock Failed', 'Could not move note to Locked Folder.', 'error');
    }
};

app.exportActiveNoteFromMenu = function () {
    const note = this.getActiveNote();
    this.closeDropdown('noteActionsMenu');
    if (!note) return;
    if (typeof this.exportTXT === 'function') {
        this.exportTXT();
        return;
    }
    const text = `${note.title || 'Untitled'}\n\n${Utils.stripHtml(note.content || '')}`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(note.title || 'note').replace(/[^\w.-]+/g, '_')}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

app._getMovableFolders = function () {
    return (this.folders || []).filter(
        folder => !folder.is_locked && !/^locked$/i.test(String(folder.name || '').trim())
    );
};

app._openMoveFolderMenu = function (ev, isCurrentFn, onSelectFn, toggleKey) {
    ev?.stopPropagation?.();
    const menu = document.getElementById('noteMoveMenu');
    const row = document.getElementById('noteMoveMenuRow');
    if (!menu || !row) return;

    const trigger = ev?.currentTarget || ev?.target;
    if (menu.classList.contains('open') && ((toggleKey && menu.dataset.moveContext === toggleKey) || (trigger && menu._triggerEl === trigger))) {
        this.closeDropdown('noteMoveMenu');
        return;
    }

    const movableFolders = this._getMovableFolders();
    row.innerHTML = '';
    if (!movableFolders.length) {
        const empty = document.createElement('span');
        empty.className = 'btn';
        empty.textContent = 'No folders available';
        row.appendChild(empty);
    } else {
        movableFolders.forEach((folder) => {
            const isCurrent = Boolean(isCurrentFn(folder));
            const button = document.createElement('button');
            button.className = 'btn';
            button.type = 'button';
            button.textContent = isCurrent ? `${folder.name} (Current)` : folder.name;
            button.disabled = isCurrent;
            button.addEventListener('click', () => onSelectFn(folder));
            row.appendChild(button);
        });
    }

    const triggerRect = trigger?.getBoundingClientRect?.();
    const x = triggerRect ? triggerRect.left + triggerRect.width / 2
        : (ev?.clientX || (ev?.touches?.[0]?.clientX) || 20);
    const y = triggerRect ? triggerRect.bottom
        : (ev?.clientY || (ev?.touches?.[0]?.clientY) || 20);
    menu._triggerEl = trigger || null;
    menu.dataset.moveContext = toggleKey || '';
    this.positionMenuByDirection(menu, x, y, triggerRect ? triggerRect.top : y);
    void menu.offsetWidth;
    menu.classList.add('open', 'is-open');
    menu.setAttribute('aria-expanded', 'true');
    menu.setAttribute('aria-hidden', 'false');
};

app.openMoveNoteMenu = function (ev) {
    const note = this.getActiveNote();
    if (!note) return;
    this._openMoveFolderMenu(
        ev,
        folder => String(folder.id) === String(note.folder_id),
        folder => this.moveNote(note.id, folder.id),
        `note:${note.id}`
    );
};

app.openMoveSelectedNotesMenu = function (ev) {
    ev?.stopPropagation?.();
    const ids = Array.from(this.ui.selectedNoteIds || []);
    if (!ids.length) {
        window.showNotification?.('No Notes Selected', 'Select at least one note to move.', 'warning');
        return;
    }

    const selectedNotes = this.notes.filter(n => ids.includes(n.id));
    this._openMoveFolderMenu(
        ev,
        folder => selectedNotes.length > 0 && selectedNotes.every(n => String(n.folder_id) === String(folder.id)),
        folder => this.moveSelectedNotes(folder.id),
        'multi-select'
    );
};

app.moveSelectedNotes = async function (folderId) {
    this.closeDropdown('noteMoveMenu');
    const targetFolder = (this.folders || []).find(f => String(f.id) === String(folderId));
    if (!targetFolder || targetFolder.is_locked || /^locked$/i.test(String(targetFolder.name || '').trim())) {
        return false;
    }

    const ids = Array.from(this.ui.selectedNoteIds || []);
    const notesToMove = this.notes.filter(n => ids.includes(n.id) && String(n.folder_id) !== String(folderId));
    if (!notesToMove.length) {
        return false;
    }

    const previousState = notesToMove.map(n => ({ note: n, folder_id: n.folder_id, updated_at: n.updated_at }));
    const updatedAt = new Date().toISOString();
    notesToMove.forEach((n) => {
        n.folder_id = folderId;
        n.updated_at = updatedAt;
    });

    const rollback = () => {
        previousState.forEach(({ note, folder_id, updated_at }) => {
            note.folder_id = folder_id;
            note.updated_at = updated_at;
        });
    };

    if (!isOnline()) {
        try {
            for (const note of notesToMove) {
                await saveNoteOffline({ ...note, user_id: CURRENT_USER_ID });
            }
        } catch (error) {
            rollback();
            console.error('[Offline] Failed to move selected notes:', error);
            window.showNotification?.('Move Failed', 'Could not move selected notes offline.', 'error');
            return false;
        }
    } else {
        const movedIds = notesToMove.map(n => n.id);
        const { error } = await supabaseClient
            .from(NOTES_TABLE)
            .update({ folder_id: folderId, updated_at: updatedAt })
            .in('id', movedIds)
            .eq('user_id', CURRENT_USER_ID);

        if (error) {
            rollback();
            console.error('Error moving selected notes:', error);
            window.showNotification?.('Move Failed', 'Could not move selected notes.', 'error');
            return false;
        }

        this.mirrorNotesToIndexedDB(notesToMove);
    }

    this._invalidateFolderCounts();
    if (this.ui.multiSelect) {
        this.toggleMultiSelect();
    } else {
        this.renderNotesList();
        this.updateMultiSelectUI();
    }
    this.renderFolders();
    this.renderEditor();
    this.updateNotesCount();

    window.showNotification?.(
        'Notes Moved',
        `Moved ${notesToMove.length} note${notesToMove.length === 1 ? '' : 's'} to ${targetFolder.name}.`,
        'success'
    );
    return true;
};

app.moveNote = async function (noteId, folderId) {
    const note = this._getNoteById(noteId);
    if (!note || String(note.folder_id) === String(folderId)) return false;

    this.closeDropdown('noteActionsMenu');
    this.closeDropdown('noteMoveMenu');

    const previousFolderId = note.folder_id;
    const updatedAt = new Date().toISOString();
    note.folder_id = folderId;
    note.updated_at = updatedAt;

    if (!isOnline()) {
        try {
            await saveNoteOffline({ ...note, user_id: CURRENT_USER_ID });
        } catch (error) {
            note.folder_id = previousFolderId;
            console.error('[Offline] Failed to move note:', error);
            alert('Failed to move note.');
            return false;
        }
    } else {
        const { error } = await supabaseClient
            .from(NOTES_TABLE)
            .update({ folder_id: folderId, updated_at: updatedAt })
            .eq('id', noteId)
            .eq('user_id', CURRENT_USER_ID);

        if (error) {
            note.folder_id = previousFolderId;
            console.error('Error moving note:', error);
            alert('Failed to move note. See console.');
            return false;
        }

        this.mirrorNotesToIndexedDB([note]);
    }

    this._invalidateFolderCounts();
    this.renderFolders();
    this.renderNotesList();
    this.renderEditor();
    this.updateNotesCount();
    return true;
};

app.requestDeleteActiveNoteFromMenu = function () {
    this.closeDropdown('noteActionsMenu');
    this.requestDeleteActiveNote();
};

// ========================================================================
// 8.2 FOLDER ACTIONS MENU (With Context Menu Support and Dynamic Option Availability Based on Folder State)
// ========================================================================

app.openFolderActionsMenu = function (ev, folderId) {
    if (folderId === 'all') return;
    const menu = document.getElementById('folderActionsMenu');
    if (menu?.classList.contains('open') && menu.dataset.parentId === String(folderId)) {
        this.closeDropdown('folderActionsMenu');
        return;
    }

    this.pendingFolderId = folderId;
    if (!menu) return;
    menu.dataset.parentId = String(folderId);

    const folder = (this.folders || []).find(
        item => String(item.id) === String(folderId)
    );
    const deleteAction = menu.querySelector('[data-folder-action="delete"]');
    if (deleteAction) deleteAction.hidden = !!folder?.is_locked;

    const trigger = ev?.currentTarget || ev?.target;
    const triggerRect = trigger?.getBoundingClientRect?.();
    const x = triggerRect ? triggerRect.left + triggerRect.width / 2
        : (ev.clientX || (ev.touches?.[0]?.clientX) || 20);
    const y = triggerRect ? triggerRect.bottom
        : (ev.clientY || (ev.touches?.[0]?.clientY) || 20);

    menu._triggerEl = trigger || null;
    this.positionMenuByDirection(menu, x, y, triggerRect ? triggerRect.top : y);
    void menu.offsetWidth;
    menu.classList.add('open', 'is-open');
    menu.setAttribute('aria-expanded', 'true');
    menu.setAttribute('aria-hidden', 'false');
};

app.createNewFolderAndCloseMenu = function () {
    this.closeDropdown('folderActionsMenu');
    this.createNewFolder();
};

app.promptRenamePendingFolder = function () {
    if (!this.pendingFolderId) return;
    this.renameFolder(this.pendingFolderId);
    this.closeDropdown('folderActionsMenu');
};

app.requestDeletePendingFolder = function () {
    if (!this.pendingFolderId) return;

    const folder = (this.folders || []).find(
        item => String(item.id) === String(this.pendingFolderId)
    );
    if (folder?.is_locked) {
        this.closeDropdown('folderActionsMenu');
        return;
    }

    this.deleteFolder(this.pendingFolderId);
    this.closeDropdown('folderActionsMenu');
};

// ============================================================================
// 9. UI STATE & LAYOUT FUNCTIONS 
// (With Theme Persistence, Responsive Layout Handling, and Mobile View Navigation)
// ============================================================================

// ========================================================================
// 9.1 THEME & APPEARANCE 
// (With Theme Persistence, Dynamic Toggle Icon, and Smooth Transition Effects)
// ========================================================================

app.applyTheme = function (theme) {
    this.ui.theme = theme;
    const actualTheme = theme === 'system' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
    document.documentElement.setAttribute('data-theme', actualTheme);
    localStorage.setItem('notozApp_theme', theme);
    window.updateLGFilterReference?.();
    window.updateThemeColor?.(document.documentElement.getAttribute('data-ui'), actualTheme);
    this.updateThemeToggleIcon();
};

app.toggleTheme = function () {
    const btn = document.getElementById('themeToggleBtn');

    if (btn) {
        btn.classList.remove('theme-icon-animating');
        void btn.offsetWidth;
        btn.classList.add('theme-icon-animating');
        setTimeout(() => btn.classList.remove('theme-icon-animating'), 320);
    }

    let newTheme;
    if (this.ui.theme === 'light') {
        newTheme = 'dark';
    } else if (this.ui.theme === 'dark') {
        newTheme = 'light';
    } else {
        newTheme = 'dark';
    }
    this.applyTheme(newTheme);
};

app.updateThemeToggleIcon = function () {
    const icon = document.getElementById('themeToggleIcon');
    if (!icon) return;

    if (this.ui.theme === 'system') {
        // System icon - monitor with sun/moon
        icon.innerHTML = `
            <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
            <line x1="8" y1="21" x2="16" y2="21"></line>
            <line x1="12" y1="17" x2="12" y2="21"></line>
        `;
    } else if (this.ui.theme === 'dark') {
        icon.innerHTML = `
            <circle cx="12" cy="12" r="4.2"></circle>
            <line x1="12" y1="3.2" x2="12" y2="1.4"></line>
            <line x1="12" y1="22.6" x2="12" y2="20.8"></line>
            <line x1="4.4" y1="4.4" x2="3.1" y2="3.1"></line>
            <line x1="20.9" y1="20.9" x2="19.6" y2="19.6"></line>
            <line x1="3.2" y1="12" x2="1.4" y2="12"></line>
            <line x1="22.6" y1="12" x2="20.8" y2="12"></line>
            <line x1="4.4" y1="19.6" x2="3.1" y2="20.9"></line>
            <line x1="20.9" y1="3.1" x2="19.6" y2="4.4"></line>
        `;
    } else {
        icon.innerHTML = `
            <path d="
                M 17.5 13.2
                A 6 6 0 0 1 11.0 6.3
                A 6.2 6.2 0 1 0 17.5 13.2
                Z
            "></path>
        `;
    }
};

// ========================================================================
// 9.2 LAYOUT & RESPONSIVE 
// (With Responsive Layout Handling, Mobile View State Management, and Smooth Pane Transition Animations)
// ========================================================================

app.getDeviceInfo = function () {
    try {
        if (typeof window.NotozNativeBridge?.getDeviceInfo === 'function') {
            const parsed = JSON.parse(window.NotozNativeBridge.getDeviceInfo() || '{}');
            return {
                isNativeApp: true,
                platform: parsed.platform || 'android',
                isTablet: Boolean(parsed.isTablet),
                isPhone: parsed.isPhone !== false,
                smallestScreenWidthDp: parsed.smallestScreenWidthDp || 0,
                manufacturer: parsed.manufacturer || '',
                model: parsed.model || '',
                sdkInt: parsed.sdkInt || 0
            };
        }
    } catch (_) {}

    const isNativeApp = Boolean(
        window.Capacitor?.isNativePlatform?.() ||
        window.NotozNativeBridge ||
        window.AndroidSystemUI
    );
    const ua = navigator.userAgent || '';
    const uaMobile = navigator.userAgentData?.mobile;
    const isCoarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    const hasTouch = (navigator.maxTouchPoints || 0) > 0;
    const minScreen = Math.min(window.screen?.width || 0, window.screen?.height || 0);
    const isTabletUA = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
    const isMobileUA = /Android.*Mobile|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const isPhone = isNativeApp
        ? (minScreen > 0 ? minScreen < 600 : window.innerWidth < 640)
        : (uaMobile === true || isMobileUA || (isCoarse && hasTouch && minScreen > 0 && minScreen < 600 && window.innerWidth < 640));
    const isTablet = !isPhone && (isTabletUA || (isNativeApp && minScreen >= 600) || (isCoarse && hasTouch && minScreen >= 600));
    return {
        isNativeApp,
        platform: isNativeApp ? 'android' : 'web',
        isTablet,
        isPhone,
        isCoarse,
        hasTouch
    };
};

app.resolveAppLayoutMode = function () {
    let pref = 'auto';
    try {
        pref = localStorage.getItem('notozApp_layout_mode') || 'auto';
    } catch (_) {}

    const dev = app.getDeviceInfo();
    let layout = 'desktop';
    if (dev.isNativeApp || dev.isPhone) {
        layout = dev.isTablet && window.innerWidth >= 640 ? 'tablet' : 'mobile';
    } else if (pref === 'tablet') {
        layout = window.innerWidth < 640 ? 'mobile' : 'tablet';
    } else if (pref === 'desktop') {
        layout = 'desktop';
    } else {
        const isCoarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
        if (window.innerWidth < 640) {
            layout = 'mobile';
        } else if (dev.isTablet || isCoarse || window.innerWidth <= 1024) {
            layout = 'tablet';
        } else {
            layout = 'desktop';
        }
    }

    document.documentElement.setAttribute('data-layout', layout);
    if (this.ui) {
        this.ui.layoutMode = layout;
        this.ui.deviceInfo = dev;
    }
    return layout;
};

app.handleResize = function () {
    const layout = this.resolveAppLayoutMode();
    const nowMobile = layout !== 'desktop';
    if (nowMobile !== this.ui.isMobile) {
        this.ui.isMobile = nowMobile;
        if (!nowMobile) {
            this.ui.mobileView = 'notes';
        } else {
            this.ui.mobileView = this.activeNoteId ? 'editor' : 'folders';
        }
    }
    this.updateLayout();
};

if (window.matchMedia) {
    try {
        window.matchMedia('(pointer: coarse)').addEventListener('change', () => {
            app.handleResize?.();
        });
    } catch (_) {}
}
window.addEventListener('storage', (e) => {
    if (!e.key || e.key === 'notozApp_layout_mode') {
        app.handleResize?.();
    }
});
if (window.NotozSettingsStore) {
    window.NotozSettingsStore.subscribe(['notozApp_layout_mode'], () => {
        app.handleResize?.();
    });
}

app.getMobileViewDirection = function (fromView, toView) {
    const map = {
        'folders->notes': 'right',
        'notes->folders': 'left',
        'notes->editor': 'up',
        'editor->notes': 'down',
        'folders->editor': 'up',
        'editor->folders': 'left'
    };

    return map[`${fromView}->${toView}`] || 'up';
};

app.updateLayout = function () {
    const sidebar = document.getElementById('sidebar');
    const notesPane = document.getElementById('notes-list-pane');
    const editorPane = document.getElementById('editor-pane');
    const mobileNav = document.getElementById('mobileNavBar');

    if (!this.ui.isMobile) {
        if (mobileNav) mobileNav.style.display = 'none';
        sidebar.style.display = 'flex';
        notesPane.style.display = 'flex';
        editorPane.style.display = 'flex';

        this.animateEl(sidebar, 'up');
        this.animateEl(notesPane, 'up');
        this.animateEl(editorPane, 'up');
    } else {
        if (mobileNav) mobileNav.style.display = 'flex';

        sidebar.style.display = (this.ui.mobileView === 'folders') ? 'flex' : 'none';
        notesPane.style.display = (this.ui.mobileView === 'notes') ? 'flex' : 'none';
        editorPane.style.display = (this.ui.mobileView === 'editor') ? 'flex' : 'none';

        if (this.ui.mobileView === 'folders') this.animateEl(sidebar, this.ui.mobileViewDirection);
        if (this.ui.mobileView === 'notes') this.animateEl(notesPane, this.ui.mobileViewDirection);
        if (this.ui.mobileView === 'editor') this.animateEl(editorPane, this.ui.mobileViewDirection);

        this.renderMobileNav();
    }

    this.updateMultiSelectUI();
};

app.animateEl = function (el, direction = 'up') {
    if (!el) return;
    el.classList.remove('pane-animated', 'pane-animate-from-top', 'pane-animate-from-bottom', 'pane-animate-from-left', 'pane-animate-from-right');
    void el.offsetWidth;
    el.classList.add('pane-animated', `pane-animate-from-${direction}`);
};

// ========================================================================
// 9.3 MOBILE & VIEW NAVIGATION 
// (With Mobile View State Management, Dynamic Mobile Navigation Rendering, and Smooth Transition Animations)
// ========================================================================

app.goToMobileView = function (view) {
    const previousView = this.ui.mobileView;
    if (previousView === view) return;

    if (previousView === 'editor' && view !== 'editor') {
        this.doneEditingMobile();
    }

    this.ui.mobileViewDirection = this.getMobileViewDirection(previousView, view);
    this.ui.mobileView = view;
    document.body.classList.remove('exp-uni-nav-collapsed');
    this.updateLayout();
};

app.doneEditingMobile = function () {
    if (!this.ui.isMobile) return;
    if (document.activeElement?.blur) {
        document.activeElement.blur();
    }
    hideSelectionToolbar();
};

function setActiveFolder(id) {
    const lazyRender = document.documentElement.getAttribute('data-perf-exp-lazy-render') === 'true';
    app.activeFolderId = id;
    app.activeNoteId = null;
    document.getElementById('activeFolderName').innerText =
        id === 'all' ? 'All Notes' : app.folders.find(f => f.id === id)?.name || 'Notes';
    if (lazyRender && app.ui.isMobile) {
        const fContainer = document.getElementById('folderListContainer');
        if (fContainer) {
            fContainer.querySelectorAll('.folder-item.active').forEach((f) => f.classList.remove('active'));
            const target = id === 'all'
                ? fContainer.querySelector('.folder-item:not([data-folder-id])')
                : fContainer.querySelector(`.folder-item[data-folder-id="${window.CSS?.escape ? CSS.escape(String(id)) : String(id)}"]`);
            if (target) target.classList.add('active');
        }
        window.NotozLabels?.renderFilterBar?.('notesLabelFilterBar');
        app.renderNotesList(false);
        app.updateNotesCount?.();
        app.renderMobileNav();
        app.goToMobileView('notes');
        return;
    }
    app.renderFolders();
    app.renderNotesList();
    app.renderEditor();
    if (app.ui.isMobile) {
        app.renderMobileNav();
        app.goToMobileView('notes');
    }
}
app.setActiveFolder = setActiveFolder;

// ========================================================================
// 9.4 MULTI-SELECT 
// (With Dynamic UI Updates, Selection Count Display, and Batch Action Support)
// ========================================================================

app.toggleMultiSelect = function () {
    this.ui.multiSelect = !this.ui.multiSelect;
    this.ui.selectedNoteIds = new Set();
    document.getElementById('editNotesBtn').innerHTML = this.ui.multiSelect ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>` : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: middle;"><circle cx="5" cy="6" r="1.5" fill="currentColor" stroke="none"/><line x1="9" y1="6" x2="19" y2="6"/><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><line x1="9" y1="12" x2="19" y2="12"/><circle cx="5" cy="18" r="1.5" fill="currentColor" stroke="none"/><line x1="9" y1="18" x2="19" y2="18"/></svg>`;
    this.updateMultiSelectUI();
    this.renderNotesList(false);

    if (this.ui.multiSelect && !AnimationUtils.prefersReducedMotion()) {
        document.querySelectorAll('#notesListContainer .note-select-indicator').forEach((indicator, index) => {
            indicator.style.animationDelay = `${Math.min(index * 18, 120)}ms`;
            indicator.classList.add('multi-select-indicator-enter');
        });
    }
};

app.toggleNoteSelection = function (noteId) {
    if (this.ui.selectedNoteIds.has(noteId)) {
        this.ui.selectedNoteIds.delete(noteId);
    } else {
        this.ui.selectedNoteIds.add(noteId);
    }
    this.updateMultiSelectUI();
    this.renderNotesList(false);

    if (!AnimationUtils.prefersReducedMotion()) {
        const selectedItem = Array.from(document.querySelectorAll('#notesListContainer .note-item'))
            .find(item => item.dataset.noteId === String(noteId));
        selectedItem?.querySelector('.note-select-indicator')?.classList.add('multi-select-indicator-change');
    }
};

app.updateMultiSelectUI = function () {
    document.body.classList.toggle('multi-select-active', Boolean(this.ui.multiSelect));
    const bar = document.getElementById('multiSelectBar');
    const label = document.getElementById('selectedCountLabel');
    if (!this.ui.multiSelect) {
        if (bar.classList.contains('show') && !AnimationUtils.prefersReducedMotion()) {
            bar.classList.remove('show');
            bar.classList.add('is-exiting');
            const finishExit = (event) => {
                if (event.target !== bar) return;
                bar.classList.remove('is-exiting');
                bar.removeEventListener('animationend', finishExit);
            };
            bar.addEventListener('animationend', finishExit);
        } else {
            bar.classList.remove('show', 'is-exiting');
        }
        label.innerText = '0 Selected';
        return;
    }
    const count = this.ui.selectedNoteIds.size;
    bar.classList.remove('is-exiting');
    bar.classList.add('show');
    label.innerText = `${count} Selected`;
};

// ========================================================================
// 9.5 UTILITIES 
// (With Notes Count Display, Search Handling, and Account UI Updates)
// ========================================================================

app.updateNotesCount = function () {
    const countEl = document.getElementById('notesCountDisplay');
    let count = 0;
    if (this.activeFolderId === 'all') {
        count = this.notes.length;
    } else {
        count = this._getFolderCounts().get(String(this.activeFolderId)) || 0;
    }
    countEl.innerText = `${count} Note${count !== 1 ? 's' : ''}`;
};

app.handleSearch = function (val) {
    clearTimeout(this.ui.searchDebounceTimer);
    this.ui.searchDebounceTimer = setTimeout(() => {
        this.searchQuery = val;
        this.renderNotesList(false);

        const results = document.querySelectorAll('.note-item');
        if (!AnimationUtils.prefersReducedMotion()) {
            results.forEach((el, index) => {
                el.style.animationDelay = `${Math.min(index * 14, 112)}ms`;
                el.classList.add('search-result-enter');
            });
        }
    }, 120);
};

async function updateAccountUI() {
    const user = app.currentUser;
    if (!user) return;

    const name = (user.name || '').trim() || (user.email || '');
    const email = (user.email || '').trim();

    const nameEl = document.getElementById('accountDisplayName');
    const emailEl = document.getElementById('accountEmail');
    const smallAvatarSpan = document.getElementById('accountAvatarInitials');
    const largeAvatarSpan = document.getElementById('accountInitialsLg') || smallAvatarSpan;
    const smallAvatarDiv = document.querySelector('.account-avatar-pill');
    const largeAvatarDiv = document.querySelector('.account-avatar-lg');

    if (nameEl) nameEl.textContent = name || 'User';
    if (emailEl) emailEl.textContent = email || '';

    const baseForInitials = (name || email || '').trim();
    let initials = 'U';
    if (baseForInitials) {
        initials = baseForInitials
            .split('@')[0]
            .split(/[ ._-]+/)
            .filter(Boolean)
            .slice(0, 2)
            .map(part => part.charAt(0).toUpperCase())
            .join('') || 'U';
    }

    const avatarContainer = largeAvatarDiv || smallAvatarDiv;

    try {
        const localRecord = window.NotozAvatarStore
            ? await window.NotozAvatarStore.get(user.id)
            : null;
        const customUri = window.NotozAvatarStore?.getActiveDataUri(localRecord);
        if (customUri && avatarContainer) {
            window.NotozAvatarStore.applyCustomAvatar(
                avatarContainer,
                customUri,
                smallAvatarSpan,
                localRecord?.mode === 'memoji' ? 'Notoji' : 'Profile Photo'
            );
            if (smallAvatarDiv && smallAvatarDiv !== avatarContainer) {
                window.NotozAvatarStore.applyCustomAvatar(smallAvatarDiv, customUri, smallAvatarSpan);
            }
            if (largeAvatarSpan && largeAvatarSpan !== smallAvatarSpan) {
                largeAvatarSpan.style.display = 'none';
            }
            app.syncUniNavAvatar?.();
            return;
        }
        window.NotozAvatarStore?.clearCustomAvatar(avatarContainer, smallAvatarSpan);
        if (largeAvatarSpan && largeAvatarSpan !== smallAvatarSpan) {
            largeAvatarSpan.style.display = '';
        }

        const { data: profile, error } = await supabaseClient
            .from('profiles')
            .select('avatar_mode, avatar_emoji, avatar_gradient_index')
            .eq('id', user.id)
            .single();

        if (!error && profile) {
            const mode = profile.avatar_mode || 'initials';
            const emoji = profile.avatar_emoji;
            const gradientIndex = profile.avatar_gradient_index;

            if (mode === 'emoji' && emoji) {
                if (smallAvatarSpan) smallAvatarSpan.textContent = emoji;
                if (largeAvatarSpan) largeAvatarSpan.textContent = emoji;
            } else {
                if (smallAvatarSpan) smallAvatarSpan.textContent = initials;
                if (largeAvatarSpan) largeAvatarSpan.textContent = initials;
            }

            if (gradientIndex !== null && gradientIndex !== undefined) {
                const gradient = window.AdvancedAvatarGenerator?.colorPalettes[gradientIndex];
                if (gradient) {
                    const gradientCSS = `linear-gradient(135deg, ${gradient.start}, ${gradient.end})`;
                    if (largeAvatarDiv) largeAvatarDiv.style.background = gradientCSS;
                }
            }
        } else {
            if (smallAvatarSpan) smallAvatarSpan.textContent = initials;
            if (largeAvatarSpan) largeAvatarSpan.textContent = initials;
        }
    } catch (err) {
        console.warn('Avatar update error:', err);
        window.NotozAvatarStore?.clearCustomAvatar(avatarContainer, smallAvatarSpan);
        if (smallAvatarSpan) smallAvatarSpan.textContent = initials;
        if (largeAvatarSpan) largeAvatarSpan.textContent = initials;
    }
    app.syncUniNavAvatar?.();
}

app.updateAccountUI = updateAccountUI;

window.addEventListener('storage', (e) => {
    if (
        (e.key === (window.NotozAvatarStore?.PING_KEY || 'notoz_avatar_updated_at') ||
            e.key === 'notozApp_developer_mode' ||
            e.key === 'notozApp_exp_avatars_enabled') &&
        app.currentUser
    ) {
        updateAccountUI();
    }
});
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && app.currentUser) {
        updateAccountUI();
    }
});
try {
    if (typeof BroadcastChannel !== 'undefined') {
        const avBc = new BroadcastChannel('notoz_avatars');
        avBc.addEventListener('message', (e) => {
            if (e.data?.type === 'NOTOZ_AVATAR_UPDATED' && app.currentUser) {
                updateAccountUI();
            }
        });
    }
} catch {}

// ============================================================================
// 10. SHARE & EXPORT FUNCTIONS 
// (With HTML to Text Conversion, Clipboard Copying, System Sharing Integration, and PDF Generation with jsPDF)
// ============================================================================

// Shared helper — call instead of Utils.stripHtml for sharing/export
Utils.formatNoteAsText = function (content) {
    const withBreaks = (content || '')
        .replace(/<\/p>/gi, '\n')
        .replace(/<\/div>/gi, '\n')
        .replace(/<\/li>/gi, '\n')
        .replace(/<\/h[1-6]>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n');

    const stripped = withBreaks.replace(/<[^>]+>/g, '');

    // Decode HTML entities (&times;, &amp;, etc.)
    const ta = document.createElement('textarea');
    ta.innerHTML = stripped;

    return ta.value
        .split('\n')
        .map(l => l.trim())
        .filter(l => l.length > 0)
        .join('\n');
};

Utils.formatNoteAsMarkdown = function (title, content) {
    let md = title ? `# ${title.trim()}\n\n` : '';
    if (!content) return md.trim();

    const div = document.createElement('div');
    div.innerHTML = content;

    function walk(node) {
        if (!node) return '';
        if (node.nodeType === Node.TEXT_NODE) {
            return node.textContent || '';
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return '';

        const tag = (node.tagName || '').toLowerCase();
        let inner = '';
        for (const child of node.childNodes) {
            inner += walk(child);
        }

        switch (tag) {
            case 'h1': return `\n# ${inner.trim()}\n\n`;
            case 'h2': return `\n## ${inner.trim()}\n\n`;
            case 'h3': return `\n### ${inner.trim()}\n\n`;
            case 'h4': return `\n#### ${inner.trim()}\n\n`;
            case 'h5': return `\n##### ${inner.trim()}\n\n`;
            case 'h6': return `\n###### ${inner.trim()}\n\n`;
            case 'strong':
            case 'b': return inner ? `**${inner}**` : '';
            case 'em':
            case 'i': return inner ? `*${inner}*` : '';
            case 'u': return inner ? `<u>${inner}</u>` : '';
            case 's':
            case 'strike':
            case 'del': return inner ? `~~${inner}~~` : '';
            case 'code': return inner ? `\`${inner}\`` : '';
            case 'pre': return `\n\`\`\`\n${inner.trim()}\n\`\`\`\n\n`;
            case 'blockquote': return `\n> ${inner.trim().replace(/\n/g, '\n> ')}\n\n`;
            case 'li': return `\n- ${inner.trim()}`;
            case 'ul':
            case 'ol': return `\n${inner.trim()}\n\n`;
            case 'p':
            case 'div': return inner.trim() ? `\n${inner.trim()}\n\n` : '\n';
            case 'br': return '\n';
            case 'hr': return '\n---\n\n';
            case 'a': {
                const href = node.getAttribute('href') || '';
                return `[${inner.trim() || href}](${href})`;
            }
            case 'img': {
                const src = node.getAttribute('src') || '';
                const alt = node.getAttribute('alt') || 'Note Image';
                return `\n![${alt}](${src})\n\n`;
            }
            default:
                return inner;
        }
    }

    md += walk(div);
    return md.replace(/\n{3,}/g, '\n\n').trim();
};

Utils.formatNoteAsHTML = function (title, content) {
    const cleanTitle = (title || 'Note').trim();
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${Utils.escapeHtml(cleanTitle)}</title>
<style>
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    line-height: 1.6;
    color: #1a1a1a;
    background: #ffffff;
    padding: 32px 24px;
    max-width: 760px;
    margin: 0 auto;
  }
  @media (prefers-color-scheme: dark) {
    body { color: #f0f0f0; background: #121212; }
    hr { border-color: #333; }
    code { background: #222; }
  }
  h1.note-title {
    font-size: 28px;
    margin-bottom: 8px;
    font-weight: 700;
  }
  hr.note-divider {
    border: none;
    border-top: 1px solid #e0e0e0;
    margin: 16px 0 24px 0;
  }
  .note-content {
    font-size: 16px;
    word-break: break-word;
  }
  .note-content img {
    max-width: 100%;
    height: auto;
    border-radius: 8px;
    margin: 12px 0;
  }
  .note-footer {
    margin-top: 48px;
    padding-top: 16px;
    border-top: 1px solid #eee;
    font-size: 12px;
    color: #888;
    text-align: center;
  }
  .note-footer a { color: #0071e3; text-decoration: none; }
</style>
</head>
<body>
  <h1 class="note-title">${Utils.escapeHtml(cleanTitle)}</h1>
  <hr class="note-divider">
  <div class="note-content">
    ${content || ''}
  </div>
  <div class="note-footer">
    Exported from <a href="https://notoz.netlify.app/">NOTOZ</a>
  </div>
</body>
</html>`;
};

app.shareCopy = function () {
    const note = this.getActiveNote();
    if (!note) return;
    const text = (note.title || '') + '\n\n' + Utils.formatNoteAsText(note.content);
    navigator.clipboard.writeText(text)
        .then(() => { alert('Note copied to clipboard'); })
        .catch(() => { alert('Copy failed'); });
    this.closeDropdown('shareDropdown');
};

app.systemShare = function () {
    const note = this.getActiveNote();
    if (!note) return;
    const text = (note.title || '') + '\n\n' + Utils.formatNoteAsText(note.content);
    if (navigator.share) {
        navigator.share({ title: note.title || '', text }).catch(() => { });
    } else {
        this.shareCopy();
    }
    this.closeDropdown('shareDropdown');
};

app.saveNoteFile = async function (filename, contentOrBlob, mimeType) {
    const cleanFilename = (filename || 'note.txt').trim();
    const cleanMime = mimeType || (contentOrBlob instanceof Blob ? contentOrBlob.type : 'text/plain');

    // 1. Android Native Bridge -> saves directly to Downloads/Notoz
    if (window.NotozNativeBridge && typeof window.NotozNativeBridge.saveNoteToDownloads === 'function') {
        try {
            if (contentOrBlob instanceof Blob) {
                const reader = new FileReader();
                const base64Data = await new Promise((resolve, reject) => {
                    reader.onload = () => resolve(reader.result.split(',')[1]);
                    reader.onerror = reject;
                    reader.readAsDataURL(contentOrBlob);
                });
                const ok = window.NotozNativeBridge.saveNoteToDownloads(cleanFilename, base64Data, cleanMime, true);
                if (ok) return true;
            } else {
                const text = typeof contentOrBlob === 'string' ? contentOrBlob : String(contentOrBlob);
                const ok = window.NotozNativeBridge.saveNoteToDownloads(cleanFilename, text, cleanMime, false);
                if (ok) return true;
            }
        } catch (nativeErr) {
            console.error('[NotozNativeBridge] Error saving note to Downloads/Notoz:', nativeErr);
        }
    }

    // 2. Median / Legacy Native Bridge fallback
    if (window.MedianJsBridge?.downloadFile || window.median?.nativebridge?.downloadFile || window.median?.nativebridge?.saveFile) {
        try {
            let base64Data = '';
            if (contentOrBlob instanceof Blob) {
                const reader = new FileReader();
                base64Data = await new Promise((resolve, reject) => {
                    reader.onload = () => resolve(reader.result.split(',')[1]);
                    reader.onerror = reject;
                    reader.readAsDataURL(contentOrBlob);
                });
            } else {
                base64Data = btoa(unescape(encodeURIComponent(contentOrBlob)));
            }
            const payload = {
                data: base64Data,
                filename: cleanFilename,
                mimeType: cleanMime
            };
            if (window.MedianJsBridge?.downloadFile) {
                window.MedianJsBridge.downloadFile(payload);
                return true;
            }
            if (window.median?.nativebridge?.downloadFile) {
                window.median.nativebridge.downloadFile(payload);
                return true;
            }
            if (window.median?.nativebridge?.saveFile) {
                window.median.nativebridge.saveFile(payload);
                return true;
            }
        } catch (bridgeErr) {
            console.warn('[MedianBridge] Fallback error:', bridgeErr);
        }
    }

    // 3. Web standard fallback
    try {
        const blob = contentOrBlob instanceof Blob 
            ? contentOrBlob 
            : new Blob([contentOrBlob], { type: cleanMime + ';charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = cleanFilename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
    } catch (e) {
        console.error('[saveNoteFile] Web download error:', e);
        return false;
    }
};

app.exportTXT = async function () {
    const note = this.getActiveNote();
    if (!note) return;
    const text = (note.title || '') + '\n\n' + Utils.formatNoteAsText(note.content);
    const filename = Utils.sanitizeFilename(note.title || 'note') + '.txt';
    await this.saveNoteFile(filename, text, 'text/plain');
    this.closeDropdown('shareDropdown');
};

app.exportPDF = async function () {
    const note = this.getActiveNote();
    if (!note) return;

    const title = note.title || 'Note';
    const filename = Utils.sanitizeFilename(title) + '.pdf';

    if (!window.jspdf || !window.jspdf.jsPDF) {
        try {
            await new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = '../vendor/jspdf.umd.min.js';
                s.onload = resolve;
                s.onerror = reject;
                document.head.appendChild(s);
            });
        } catch (e) {
            console.error('jsPDF is not loaded:', e);
            alert('PDF export is unavailable: the jsPDF library failed to load.');
            this.closeDropdown('shareDropdown');
            return;
        }
    }

    const fetchImageAsDataUrl = async (src) => {
        if (!src) return null;
        if (src.startsWith('data:')) return src;

        try {
            const response = await fetch(src, { mode: 'cors' });
            if (!response.ok) return null;
            const blob = await response.blob();
            return await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
            });
        } catch (err) {
            console.warn('[PDF Export] Unable to fetch image:', src, err);
            return null;
        }
    };

    // addImageToPdf will be declared inside the PDF generation `try` block
    // so it can access layout variables (`doc`, `maxWidth`, `pageHeight`, `margin`, `bottomEdge`, `y`).

    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ unit: 'pt', format: 'a4' });

        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 60;
        const footerText = 'Created on <a href="https://notoz.netlify.app/">NOTOZ</a>';
        const footerHeight = 15;
        const footerY = pageHeight - 12;
        const maxWidth = pageWidth - margin * 2;
        const bottomEdge = pageHeight - margin - footerHeight;
        let y = margin;

        const arrayBufferToBase64 = (buffer) => {
            let binary = '';
            const bytes = new Uint8Array(buffer);
            const chunkSize = 0x8000;
            for (let i = 0; i < bytes.length; i += chunkSize) {
                binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
            }
            return window.btoa(binary);
        };

        const footerFontName = 'NDot57';
        const footerFontFile = 'Ndot-57-Aligned.otf';
        const footerFontUrl = new URL('./src/assets/fonts/Ndot-57-Aligned.otf', window.location.href).href;
        const notozLink = 'https://notoz.netlify.app';

        const renderFooter = () => {
            const fullText = 'Created on NOTOZ';
            
            doc.setTextColor(0, 0, 0);
            doc.setFontSize(7);
            doc.setFont('helvetica', 'normal');
            
            // Render full footer text centered
            const textWidth = doc.getTextWidth(fullText);
            const textX = (pageWidth - textWidth) / 2;
            
            doc.text(fullText, textX, footerY);
            
            // Add clickable link area around "NOTOZ" part
            // Calculate position of "NOTOZ" within the full text
            const prefixText = 'Created on ';
            const prefixWidth = doc.getTextWidth(prefixText);
            const notozWidth = doc.getTextWidth('NOTOZ');
            const notozX = textX + prefixWidth;
            
            // Create clickable area for NOTOZ
            const linkHeight = 2.5;
            doc.link(notozX, footerY - linkHeight, notozWidth, linkHeight * 2, { url: notozLink });
        };

        const checkPage = (lineHeight) => {
            if (y + lineHeight > bottomEdge) {
                renderFooter();
                doc.addPage();
                y = margin;
            }
        };

        const addImageToPdf = async (src) => {
            const dataUrl = await fetchImageAsDataUrl(src);
            if (!dataUrl) return false;

            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.src = dataUrl;

            await new Promise((resolve, reject) => {
                img.onload = resolve;
                img.onerror = reject;
            });

            const imgMaxWidth = maxWidth;
            const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
            let displayWidth = Math.min(img.naturalWidth || imgMaxWidth, imgMaxWidth);
            let displayHeight = displayWidth / ratio;

            if (displayHeight > pageHeight - margin - y) {
                displayHeight = pageHeight - margin - y;
                displayWidth = displayHeight * ratio;
            }

            if (y + displayHeight > bottomEdge) {
                doc.addPage();
                y = margin;
            }

            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx2 = canvas.getContext('2d');
            ctx2.drawImage(img, 0, 0);
            const pngDataUrl = canvas.toDataURL('image/png');

            doc.addImage(pngDataUrl, 'PNG', margin, y, displayWidth, displayHeight);
            y += displayHeight + 8;
            return true;
        };

        const renderText = (text, { fontSize, bold, italic, indent = 0 }) => {
            const style = bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'normal';
            doc.setFont('helvetica', style);
            doc.setFontSize(fontSize);
            const lineHeight = fontSize * 1.4;
            const lines = doc.splitTextToSize(text.trim(), maxWidth - indent);
            lines.forEach(line => {
                checkPage(lineHeight);
                doc.text(line, margin + indent, y);
                y += lineHeight;
            });
        };

        const walkNode = async (node, ctx) => {
            if (node.nodeType === Node.TEXT_NODE) {
                const text = node.textContent.replace(/\s+/g, ' ');
                if (text.trim()) renderText(text, ctx);
                return;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) return;

            const tag = node.tagName.toLowerCase();
            let newCtx = { ...ctx };

            switch (tag) {
                case 'h1': newCtx = { ...ctx, fontSize: 18, bold: true }; break;
                case 'h2': newCtx = { ...ctx, fontSize: 16, bold: true }; break;
                case 'h3': newCtx = { ...ctx, fontSize: 14, bold: true }; break;
                case 'h4':
                case 'h5':
                case 'h6': newCtx = { ...ctx, fontSize: 12, bold: true }; break;
                case 'strong':
                case 'b': newCtx = { ...ctx, bold: true }; break;
                case 'em':
                case 'i': newCtx = { ...ctx, italic: true }; break;
                case 'li': newCtx = { ...ctx, indent: (ctx.indent || 0) + 16 }; break;
            }

            if (tag === 'img') {
                const src = node.getAttribute('src');
                if (!(await addImageToPdf(src))) {
                    renderText('[Image could not be loaded]', newCtx);
                }
                return;
            }

            const blockTags = new Set(['p','div','h1','h2','h3','h4','h5','h6','li','ul','ol','blockquote','pre']);
            if (blockTags.has(tag)) y += 4;

            if (tag === 'li') {
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(newCtx.fontSize);
                checkPage(newCtx.fontSize * 1.4);
                doc.text('•', margin + (ctx.indent || 0), y);
            }

            for (const child of node.childNodes) {
                await walkNode(child, newCtx);
            }

            if (blockTags.has(tag)) y += 4;
        };

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(20);
        doc.splitTextToSize(title, maxWidth).forEach(l => {
            checkPage(28);
            doc.text(l, margin, y);
            y += 28;
        });
        y += 8;
        doc.setDrawColor(180);
        doc.line(margin, y, pageWidth - margin, y);
        y += 20;

        const container = document.createElement('div');
        container.innerHTML = note.content || '';
        const baseCtx = { fontSize: 11, bold: false, italic: false, indent: 0 };

        for (const node of container.childNodes) {
            await walkNode(node, baseCtx);
        }

        renderFooter();
        const pdfBlob = doc.output('blob');
        await this.saveNoteFile(filename, pdfBlob, 'application/pdf');
    } catch (err) {
        console.error('Export PDF failed', err);
        alert('Export to PDF failed: ' + (err && err.message ? err.message : 'Unknown error'));
    }

    this.closeDropdown('shareDropdown');
    this.closeDropdown('noteActionsMenu');
};

app.saveFileToDownloads = app.saveNoteFile;

app.downloadSelectedNotes = async function () {
    const ids = Array.from(this.ui.selectedNoteIds || []);
    if (!ids.length) {
        if (window.showNotification) {
            window.showNotification('No Notes Selected', 'Select at least one note to download.', 'warning');
        } else {
            alert('Select at least one note to download.');
        }
        return;
    }

    const selectedNotes = this.notes.filter(n => ids.includes(n.id));
    if (!selectedNotes.length) return;

    if (window.showNotification) {
        window.showNotification('Downloading Notes', `Saving ${selectedNotes.length} note${selectedNotes.length > 1 ? 's' : ''} to Downloads/Notoz...`, 'info');
    }

    let successCount = 0;
    for (const note of selectedNotes) {
        try {
            const title = (note.title || 'Untitled Note').trim();
            const filename = (Utils.sanitizeFilename(title) || 'note') + '.txt';
            const text = title + '\n\n' + Utils.formatNoteAsText(note.content);
            const ok = await this.saveNoteFile(filename, text, 'text/plain');
            if (ok) successCount++;
        } catch (err) {
            console.error('[downloadSelectedNotes] Failed to download note:', note.id, err);
        }
    }

    if (window.showNotification) {
        window.showNotification('Download Complete', `Saved ${successCount} note${successCount > 1 ? 's' : ''} to Downloads/Notoz.`, 'success');
    }

    this.toggleMultiSelect();
};

// ============================================================================
// 11. SELECTION TOOLBAR & TEXT FORMATTING 
// (With Dynamic Toolbar Positioning, Text Formatting Commands, and Custom Highlighting Functionality)
// ============================================================================

const selectionToolbar = document.getElementById('selectionToolbar');
const noteContentEl = document.getElementById('noteContentInput');
const HIGHLIGHT_HEX = getComputedStyle(document.documentElement)
    .getPropertyValue('--highlight-color').trim() || '#fff3a0';
let editorTouchGesture = null;
let editorTapExpiresAt = 0;

function focusNoteEditorForEditing() {
    if (!noteContentEl) return;

    const selection = window.getSelection();
    const savedRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    const shouldRefocus = document.activeElement === noteContentEl;

    noteContentEl.setAttribute('inputmode', 'text');
    if (shouldRefocus) noteContentEl.blur();
    noteContentEl.focus({ preventScroll: true });

    if (savedRange && noteContentEl.contains(savedRange.commonAncestorContainer)) {
        selection.removeAllRanges();
        selection.addRange(savedRange);
    }
}

function focusNoteEditorWithoutKeyboard() {
    if (!noteContentEl) return;

    const selection = window.getSelection();
    const savedRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    const shouldRefocus = noteContentEl.getAttribute('inputmode') !== 'none' &&
        document.activeElement === noteContentEl;
    noteContentEl.setAttribute('inputmode', 'none');
    if (shouldRefocus) noteContentEl.blur();
    noteContentEl.focus({ preventScroll: true });

    if (savedRange && noteContentEl.contains(savedRange.commonAncestorContainer)) {
        selection.removeAllRanges();
        selection.addRange(savedRange);
    }
}

function beginEditorTouchGesture(x, y, id) {
    editorTapExpiresAt = 0;
    editorTouchGesture = { x, y, id, startedAt: Date.now(), moved: false };
}

function moveEditorTouchGesture(x, y, id) {
    if (!editorTouchGesture || editorTouchGesture.id !== id) return;
    if (Math.hypot(x - editorTouchGesture.x, y - editorTouchGesture.y) > 12) {
        editorTouchGesture.moved = true;
    }
}

function finishEditorTouchGesture(id, cancelled = false) {
    if (!editorTouchGesture || editorTouchGesture.id !== id) return;

    const gesture = editorTouchGesture;
    editorTouchGesture = null;
    editorTapExpiresAt = !cancelled && !gesture.moved && Date.now() - gesture.startedAt < 450
        ? Date.now() + 1000
        : 0;
}

if (noteContentEl && 'PointerEvent' in window) {
    noteContentEl.addEventListener('pointerdown', (event) => {
        if ((event.pointerType !== 'touch' && event.pointerType !== 'pen') || isImageTarget(event.target)) return;
        beginEditorTouchGesture(event.clientX, event.clientY, event.pointerId);
    }, { passive: true });

    document.addEventListener('pointermove', (event) => {
        moveEditorTouchGesture(event.clientX, event.clientY, event.pointerId);
    }, { passive: true });

    document.addEventListener('pointerup', (event) => {
        finishEditorTouchGesture(event.pointerId);
    }, { passive: true });

    document.addEventListener('pointercancel', (event) => {
        finishEditorTouchGesture(event.pointerId, true);
    }, { passive: true });
} else if (noteContentEl) {
    noteContentEl.addEventListener('touchstart', (event) => {
        if (isImageTarget(event.target)) return;
        const touch = event.changedTouches[0];
        if (touch) beginEditorTouchGesture(touch.clientX, touch.clientY, touch.identifier);
    }, { passive: true });

    document.addEventListener('touchmove', (event) => {
        if (!editorTouchGesture) return;
        const touch = Array.from(event.changedTouches).find(item => item.identifier === editorTouchGesture.id);
        if (touch) moveEditorTouchGesture(touch.clientX, touch.clientY, touch.identifier);
    }, { passive: true });

    document.addEventListener('touchend', (event) => {
        if (!editorTouchGesture) return;
        if (Array.from(event.changedTouches).some(item => item.identifier === editorTouchGesture.id)) {
            finishEditorTouchGesture(editorTouchGesture.id);
        }
    }, { passive: true });

    document.addEventListener('touchcancel', (event) => {
        if (!editorTouchGesture) return;
        if (Array.from(event.changedTouches).some(item => item.identifier === editorTouchGesture.id)) {
            finishEditorTouchGesture(editorTouchGesture.id, true);
        }
    }, { passive: true });
}

function hexToRgbString(hex) {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return null;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgb(${r}, ${g}, ${b})`;
}

function getSelectionRect() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    const rects = range.getClientRects();
    if (!rects || rects.length === 0) return null;
    return rects[0];
}

function hasTextSelection() {
    const sel = window.getSelection();
    return !!(
        sel &&
        !sel.isCollapsed &&
        sel.toString().trim() &&
        noteContentEl.contains(sel.anchorNode) &&
        noteContentEl.contains(sel.focusNode)
    );
}

function isImageTarget(target) {
    return target instanceof Element && !!target.closest('img');
}

function showSelectionToolbar() {
    if (!hasTextSelection()) { hideSelectionToolbar(); return; }
    const rect = getSelectionRect();
    if (!rect) { hideSelectionToolbar(); return; }
    selectionToolbar.style.display = 'flex';
    const toolbarRect = selectionToolbar.getBoundingClientRect();
    let top = rect.top - toolbarRect.height - 8;
    if (top < 8) top = rect.bottom + 8;
    let left = rect.left + (rect.width / 2) - (toolbarRect.width / 2);
    left = Math.max(8, Math.min(left, window.innerWidth - toolbarRect.width - 8));
    selectionToolbar.style.top = `${top + window.scrollY}px`;
    selectionToolbar.style.left = `${left + window.scrollX}px`;
}

function hideSelectionToolbar() {
    selectionToolbar.style.display = 'none';
}

function selectionCommand(cmd) {
    focusNoteEditorForEditing();
    document.execCommand(cmd, false, null);
    app.updateCurrentNote();
}

function selectionCopy() {
    const sel = window.getSelection();
    const text = sel ? sel.toString() : '';
    if (!text) return;
    if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => { document.execCommand('copy'); });
    } else {
        document.execCommand('copy');
    }
}

function selectionPaste() {
    focusNoteEditorForEditing();
    if (navigator.clipboard?.readText) {
        navigator.clipboard.readText()
            .then(text => {
                if (!text) return;
                document.execCommand('insertText', false, text);
                app.updateCurrentNote();
            })
            .catch(() => {
                document.execCommand('paste');
                app.updateCurrentNote();
            });
    } else {
        document.execCommand('paste');
        app.updateCurrentNote();
    }
    hideSelectionToolbar();
}

function hexToRgbString(hex) {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return null;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgb(${r}, ${g}, ${b})`;
}

function isSelectionHighlighted() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false;

    const range = sel.getRangeAt(0);
    const hlRgb = hexToRgbString(HIGHLIGHT_HEX);
    if (!hlRgb) return false;

    // Walk every text node in the selection and check its background
    const treeWalker = document.createTreeWalker(
        range.commonAncestorContainer.nodeType === Node.TEXT_NODE
            ? range.commonAncestorContainer.parentNode
            : range.commonAncestorContainer,
        NodeFilter.SHOW_TEXT,
        {
            acceptNode(node) {
                return range.intersectsNode(node)
                    ? NodeFilter.FILTER_ACCEPT
                    : NodeFilter.FILTER_REJECT;
            }
        }
    );

    let hasText = false;
    let node;
    while ((node = treeWalker.nextNode())) {
        if (!node.textContent.trim()) continue;
        hasText = true;
        const bg = window.getComputedStyle(node.parentElement).backgroundColor;
        // Normalize spaces before comparing
        if (bg.replace(/\s/g, '') !== hlRgb.replace(/\s/g, '')) return false;
    }

    return hasText;
}

function toggleHighlight() {
    const alreadyHighlighted = isSelectionHighlighted();
    focusNoteEditorForEditing();

    if (alreadyHighlighted) {
        document.execCommand('backColor', false, 'transparent');
        document.execCommand('hiliteColor', false, 'transparent');
    } else {
        document.execCommand('backColor', false, HIGHLIGHT_HEX);
        document.execCommand('hiliteColor', false, HIGHLIGHT_HEX);
    }

    app.updateCurrentNote();
}

function setSelectionColor(color) {
    focusNoteEditorForEditing();
    document.execCommand('foreColor', false, color);
    app.updateCurrentNote();
}

if (noteContentEl) {
    noteContentEl.addEventListener('click', (event) => {
        const touchTap = Date.now() <= editorTapExpiresAt;
        editorTapExpiresAt = 0;

        if (isImageTarget(event.target) || hasTextSelection()) return;
        if (touchTap || event.detail === 0 || (event.pointerType && event.pointerType !== 'touch')) {
            focusNoteEditorForEditing();
        }
    });

    noteContentEl.addEventListener('touchstart', (e) => {
        if (isImageTarget(e.target)) hideSelectionToolbar();
    }, { passive: true });

    noteContentEl.addEventListener('mouseup', (e) => {
        if (isImageTarget(e.target)) {
            hideSelectionToolbar();
            return;
        }
        setTimeout(() => {
            if (hasTextSelection()) {
                showSelectionToolbar();
            } else {
                hideSelectionToolbar();
            }
        }, 0);
    });

    noteContentEl.addEventListener('keyup', (e) => {
        if (e.key === 'Shift' || e.key.startsWith('Arrow')) {
            if (hasTextSelection()) {
                showSelectionToolbar();
            } else {
                hideSelectionToolbar();
            }
        } else {
            hideSelectionToolbar();
        }
    });

    noteContentEl.addEventListener('contextmenu', (e) => {
        if (isImageTarget(e.target)) {
            hideSelectionToolbar();
            return;
        }
        e.preventDefault();
        setTimeout(() => {
            if (hasTextSelection()) {
                showSelectionToolbar();
            }
        }, 0);
    });
}

function hideSelectionToolbarFromOutsideInteraction(event) {
    if (selectionToolbar?.style.display === 'flex' &&
        !selectionToolbar.contains(event.target)) {
        hideSelectionToolbar();
    }
}

const selectionToolbarOutsideEvents = ['pointerdown', 'touchstart', 'touchmove'];
if (!('PointerEvent' in window)) selectionToolbarOutsideEvents.push('mousedown');
selectionToolbarOutsideEvents.forEach((eventName) => {
    document.addEventListener(eventName, hideSelectionToolbarFromOutsideInteraction, {
        capture: true,
        passive: true
    });
});
document.addEventListener('click', (event) => {
    if (event.detail === 0) hideSelectionToolbarFromOutsideInteraction(event);
}, true);

// ============================================================================
// 12. NAVIGATION & INITIALIZATION 
// (With Android Back Button Handling, Mobile View State Management, and Responsive Layout Handling)
// ============================================================================

function navigateToSettings() {
    window.location.href = 'settings.html';
}

// Handle window resize / viewport height for mobile


// ============================================================================
// 13. ANDROID BACK BUTTON HANDLER 
// (With Priority-Ordered Interception of Back Presses, Mobile View Navigation Handling, and Fallbacks for Different Environments)
// ============================================================================

// ============================================================================
// LOADING STATE MANAGEMENT
// (Skeleton Screens, Progress Bars, and Smooth Transitions)
// ============================================================================

app.loading = {
    container: null,
    progress: null,

    init() {
        this.container = document.getElementById('loadingContainer');
        this.progress = document.getElementById('loadingProgress');
    },

    show() {
        if (this.container) {
            this.container.classList.remove('fade-out');
            this.container.style.display = 'flex';
        }
    },

    hide() {
        if (this.container) {
            this.container.classList.add('fade-out');
            setTimeout(() => {
                this.container.style.display = 'none';
            }, 300);
        }
    },

    setProgress(percent) {
        if (this.progress) {
            this.progress.style.width = percent + '%';
        }
    },

    startProgress() {
        if (this.progress) {
            this.progress.classList.add('animate');
        }
    },

    stopProgress() {
        if (this.progress) {
            this.progress.classList.remove('animate');
        }
    }
};

// Initialize loading on app start
app.loading.init();

const BackHandler = {
    intercept() {
        // ── Priority 1: Close any open dialog or action sheet first ──────
        const imageSheet = document.getElementById('imageSourceActionSheet');
        if (imageSheet?.classList.contains('show')) {
            app.closeImageSourceSheet();
            return true;
        }

        const dialog = document.getElementById('appDialogOverlay');
        if (dialog?.classList.contains('show')) {
            AppDialog.close();
            return true;
        }

        // ── Priority 2: Close any open dropdown or context menu ──────────
        const openMenus = [
            'shareDropdown',
            'textStyleDropdown',
            'noteActionsMenu',
            'folderActionsMenu',
            'accountDropdown',
            'viewOptionsMenu'
        ];
        for (const menuId of openMenus) {
            const el = document.getElementById(menuId);
            if (el?.classList.contains('open')) {
                app.closeDropdown(menuId);
                return true;
            }
        }

        // ── Priority 3: Hide selection toolbar if visible ────────────────
        const selToolbar = document.getElementById('selectionToolbar');
        if (selToolbar?.style.display === 'flex') {
            hideSelectionToolbar();
            return true;
        }

        // ── Priority 4: Exit multi-select mode ───────────────────────────
        if (app.ui.multiSelect) {
            app.toggleMultiSelect();
            return true;
        }

        // ── Priority 5: Mobile view navigation ───────────────────────────
        if (app.ui.isMobile) {
            if (app.ui.mobileView === 'editor') {
                app.goToMobileView('notes');   // editor → notes list
                return true;
            }
            if (app.ui.mobileView === 'notes') {
                app.goToMobileView('folders'); // notes list → folders
                return true;
            }
            // folders → exit app (falls through, OS handles)
            return false;
        }

        // ── Desktop: nothing to intercept ────────────────────────────────
        return false;
    },

    init() {
        // ── Method 1: Median.co gonative bridge ──────────────────────────
        // Median calls window.gonative_back_pressed() when back is pressed
        window.gonative_back_pressed = () => {
            const intercepted = this.intercept();
            if (!intercepted && window.median?.nativebridge) {
                // Tell Median to proceed with default back (exit app)
                median.nativebridge.exitApp?.();
            }
            // returning false tells Median we handled it
            return !intercepted;
        };

        // ── Method 2: Median newer API ───────────────────────────────────
        if (window.median?.onBackPressed !== undefined) {
            median.onBackPressed = () => {
                return this.intercept(); // true = we handled it, false = let OS handle
            };
        }

        // ── Method 3: History API fallback (popstate) ────────────────────
        // Push a dummy state so we have something to catch
        history.pushState({ notozApp: true }, '');

        window.addEventListener('popstate', (e) => {
            const intercepted = this.intercept();
            if (intercepted) {
                // Re-push the dummy state so next back press is also caught
                history.pushState({ notozApp: true }, '');
            }
            // If not intercepted, popstate fires naturally → browser/OS handles exit
        });

        // ── Method 4: Physical keyboard back key (some Android keyboards) ─
        document.addEventListener('keydown', (e) => {
            if (e.key === 'BrowserBack' || e.keyCode === 166) {
                const intercepted = this.intercept();
                if (intercepted) e.preventDefault();
            }
        });
    }
};
window.BackHandler = BackHandler;

// ============================================================================
// LOAD NOTES (OVERRIDE)
// ============================================================================

app.loadNotes = async function () {

console.log('[Startup] IndexedDB-first loading');

try {

    const localNotes = await getNotesOffline(CURRENT_USER_ID);

    if (localNotes && localNotes.length > 0) {

        this.notes = localNotes.sort((a, b) =>
            new Date(b.updated_at || 0) -
            new Date(a.updated_at || 0)
        );

        console.log(`[Startup] Loaded ${this.notes.length} local notes`);

        // Non-blocking fast path: decrypt active note & visible items first
        if (typeof this.decryptVisibleNotesOnly === 'function') {
            this.decryptVisibleNotesOnly();
        } else {
            this.decryptNotesInBackground();
        }

    } else {

        this.notes = [];
    }

} catch (err) {

    console.error('[IndexedDB] Failed:', err);
    this.notes = [];
}

if (isOnline()) {
    this.syncNotesFromServer().catch(err => {
        console.error('[Sync] Background sync failed:', err);
    });
}

};

// ============================================================================
// BACKGROUND SYNC
// ============================================================================

app.syncNotesFromServer = async function () {

console.log('[Sync] Starting background sync');

const { data, error } = await supabaseClient
    .from(NOTES_TABLE)
    .select('*')
    .eq('user_id', CURRENT_USER_ID)
    .order('updated_at', { ascending: false });

if (error || !data) {

    console.error('[Sync] Failed:', error);
    return;
}

await this.mergeServerNotes(data);

console.log('[Sync] Finished');

};

// ============================================================================
// MERGE SERVER NOTES
// ============================================================================

app.mergeServerNotes = async function (serverNotes) {

if (!serverNotes || !serverNotes.length) return;

const localMap = new Map(
    this.notes.map(note => [note.id, note])
);

let added = 0;
let updated = 0;

for (const serverNote of serverNotes) {

    const localNote = localMap.get(serverNote.id);

    // =====================================================
    // NEW NOTE
    // =====================================================

    if (!localNote) {

        this.notes.unshift(serverNote);

        await this.saveSingleNoteToIndexedDB(serverNote);

        this.insertSingleNoteIntoUI(serverNote);

        this.queueNoteDecrypt(serverNote);

        added++;
        continue;
    }

    // =====================================================
    // UPDATED NOTE
    // =====================================================

    const serverTime = new Date(serverNote.updated_at || 0).getTime();
    const localTime = new Date(localNote.updated_at || 0).getTime();

    if (serverTime > localTime) {
        _decryptCache.delete(serverNote.id);        // bust stale session cache
        const serverFields = Object.fromEntries(
            Object.entries(serverNote).filter(([, value]) => value !== undefined)
        );
        Object.assign(localNote, serverFields);
        localNote._decrypted = false;                // ciphertext just landed, flag it
        localNote._previewDecrypted = false;
        
        await this.saveSingleNoteToIndexedDB(localNote);
        this.updateNoteItemInList(serverNote.id);      // shows '...' placeholder correctly now

        if (this.activeNoteId === serverNote.id) {
            await DecryptQueue.priorityFull(serverNote.id); // full decrypt, not just preview
            this.renderEditor();
        } else {
            DecryptQueue.queuePreview(serverNote.id);
        }
        
        updated++;
    }
}

console.log(`[Sync] Added ${added}, Updated ${updated}`);

};

// ============================================================================
// SAVE SINGLE NOTE TO INDEXEDDB
// ============================================================================

app.saveSingleNoteToIndexedDB = async function (note) {

    const noteToStore = { ...note };

    if (note.title && !note.title.startsWith('enc:')) {
        noteToStore.title = await _fastEncrypt(note.title);
    }
    if (note.content && !note.content.startsWith('enc:')) {
        noteToStore.content = await _fastEncrypt(note.content);
    }

    return new Promise((resolve, reject) => {

        try {

            if (!db) {
                reject('IndexedDB unavailable');
                return;
            }

            const tx = db.transaction([STORES.notes], 'readwrite');
            const store = tx.objectStore(STORES.notes);

            store.put({
                ...noteToStore,
                synced: true,
                offline: false
            });

            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);

        } catch (err) {

            reject(err);
        }
    });

};

// ============================================================================
// DECRYPT NOTE PREVIEWS
// ============================================================================

app.decryptVisibleNotesOnly = async function () {

    // Wait for master key to be available before queuing
    const key = await getSessionMasterKey();
    if (!key) {
        console.warn('[Decrypt] Master key not ready, retrying in 300ms');
        setTimeout(() => this.decryptVisibleNotesOnly(), 300);
        return;
    }

    const notes = this.getNotesToDisplay();
    for (const note of notes) {
        if (!note._decrypted && !note._previewDecrypted) {
            DecryptQueue.queuePreview(note.id);
        }
    }

    if (this.activeNoteId) {
        await DecryptQueue.priorityFull(this.activeNoteId);
    }

};

// ============================================================================
// QUEUE NOTE DECRYPT
// ============================================================================

app.queueNoteDecrypt = function (note) {

if (!note) return;

const encrypted =
    note.title?.startsWith('enc:') ||
    note.content?.startsWith('enc:');

if (!encrypted) return;

DecryptQueue.queuePreview(note.id);

};

// ============================================================================
// INSERT SINGLE NOTE INTO UI
// ============================================================================

app.insertSingleNoteIntoUI = function (note) {

const container = document.getElementById('notesListContainer');

if (!container) return;

const existing = document.querySelector(
    `[data-note-id="${note.id}"]`
);

if (existing) return;

const el = document.createElement('div');

el.className = 'note-item';
el.setAttribute('data-note-id', note.id);

el.innerHTML = `
    <div class="note-main">
        <div class="note-title">...</div>
        <div class="note-preview">...</div>
    </div>
`;

el.onclick = () => {
    this.activeNoteId = note.id;
    this.renderNotesList();
    this.renderEditor();
};

container.prepend(el);

this.updateNoteItemInList(note.id);

};

// ============================================================================
// REMOVE NOTE FROM UI
// ============================================================================

app.removeNoteFromUI = function (noteId) {

this.notes = this.notes.filter(n => n.id !== noteId);

const el = document.querySelector(
    `[data-note-id="${noteId}"]`
);

if (el) {
    el.remove();
}

if (this.activeNoteId === noteId) {
    this.activeNoteId = null;
    this.renderEditor();
}

this.updateNotesCount();

};

// ============================================================================
// REALTIME PATCH SYSTEM
// ============================================================================

app.initializeRealtimeSync = function () {

if (!CURRENT_USER_ID) return;

supabaseClient
    .channel('notes-realtime')
    .on(
        'postgres_changes',
        {
            event: '*',
            schema: 'public',
            table: NOTES_TABLE,
            filter: `user_id=eq.${CURRENT_USER_ID}`
        },
        async (payload) => {

            console.log('[Realtime]', payload.eventType);

            switch (payload.eventType) {

                case 'INSERT':
                    await this.mergeServerNotes([
                        payload.new
                    ]);
                    break;

                case 'UPDATE':
                    await this.mergeServerNotes([
                        payload.new
                    ]);
                    break;

                case 'DELETE':
                    this.removeNoteFromUI(
                        payload.old.id
                    );
                    break;
            }
        }
    )
    .subscribe();

};

// ============================================================================
// PATCH updateCurrentNote
// ============================================================================

const _originalUpdateCurrentNote = app.updateCurrentNote;

app.updateCurrentNote = async function () {

const note = this.getActiveNote();

if (!note) return;

await this.saveSingleNoteToIndexedDB({
    ...note,
    user_id: CURRENT_USER_ID
});

return _originalUpdateCurrentNote.apply(this, arguments);

};

document.addEventListener('DOMContentLoaded', function() {
    // Check if running inside the Median wrapper
    if (navigator.userAgent.indexOf('median') > -1) {
        
        // 1. Force the Navigation Bar to be transparent
        median.android.navigationBar.set({
            'color': '00000000', // Hex with 00 alpha for transparency
            'style': 'dark'      // 'dark' for white icons, 'light' for black
        });

        // 2. Optional: Sync the Status Bar to be sure
        median.statusbar.set({
            'overlay': true,
            'color': '00000000'
        });
    }
});

// ============================================================================
// VOICE DICTATION & SPEECH-TO-TEXT
// ============================================================================

app.isVoiceDictating = false;
app.speechRecognitionInstance = null;

function updateVoiceDictationUI(isListening) {
    document.querySelectorAll('#voiceDictateBtn, #selectionVoiceBtn').forEach(b => {
        b.classList.toggle('listening', isListening);
    });
}

app.toggleVoiceDictation = function (e) {
    if (e) e.preventDefault();
    if (this.isVoiceDictating) {
        this.stopVoiceDictation();
    } else {
        this.startVoiceDictation();
    }
};

app.startVoiceDictation = function () {
    const editor = document.getElementById('noteContentInput');
    if (!editor) return;
    focusNoteEditorWithoutKeyboard();

    // 1. Android Native SpeechRecognizer Bridge
    if (window.NotozNativeBridge && typeof window.NotozNativeBridge.startSpeechRecognition === 'function') {
        this.isVoiceDictating = true;
        updateVoiceDictationUI(true);
        window.NotozNativeBridge.startSpeechRecognition("");
        if (typeof showToast === 'function') showToast('Listening... Speak now');
        return;
    }

    // 2. Web Speech API fallback
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
        try {
            const rec = new SpeechRec();
            rec.continuous = true;
            rec.interimResults = true;
            rec.lang = navigator.language || 'en-US';

            rec.onstart = () => {
                this.isVoiceDictating = true;
                updateVoiceDictationUI(true);
                if (typeof showToast === 'function') showToast('Listening... Speak now');
            };

            rec.onresult = (evt) => {
                let finalTrans = '';
                for (let i = evt.resultIndex; i < evt.results.length; ++i) {
                    if (evt.results[i].isFinal) {
                        finalTrans += evt.results[i][0].transcript;
                    }
                }
                if (finalTrans) {
                    document.execCommand('insertText', false, ' ' + finalTrans.trim());
                    this.onContentChange();
                }
            };

            rec.onerror = (err) => {
                console.warn('[WebSpeech] Dictation error:', err);
                this.stopVoiceDictation();
            };

            rec.onend = () => {
                this.stopVoiceDictation();
            };

            this.speechRecognitionInstance = rec;
            rec.start();
            return;
        } catch (e) {
            console.error('[WebSpeech] Initialization error:', e);
        }
    }

    alert('Speech recognition is not supported on this browser/device.');
};

app.stopVoiceDictation = function () {
    this.isVoiceDictating = false;
    updateVoiceDictationUI(false);

    if (window.NotozNativeBridge && typeof window.NotozNativeBridge.stopSpeechRecognition === 'function') {
        try { window.NotozNativeBridge.stopSpeechRecognition(); } catch (e) {}
    }

    if (this.speechRecognitionInstance) {
        try { this.speechRecognitionInstance.stop(); } catch (e) {}
        this.speechRecognitionInstance = null;
    }
};

window.onSpeechEvent = function (event, payload) {
    if (event === 'listening' || event === 'speaking') {
        app.isVoiceDictating = true;
        updateVoiceDictationUI(true);
    } else if (event === 'end' || event === 'stopped') {
        app.isVoiceDictating = false;
        updateVoiceDictationUI(false);
    } else if (event === 'permission_denied') {
        app.isVoiceDictating = false;
        updateVoiceDictationUI(false);
        alert('Microphone permission is required for voice dictation.');
    }
};

window.onSpeechTranscription = function (data) {
    if (!data || !data.text) return;
    if (data.isFinal) {
        const editor = document.getElementById('noteContentInput');
        if (editor) {
            focusNoteEditorWithoutKeyboard();
            document.execCommand('insertText', false, ' ' + data.text.trim());
            app.onContentChange();
        }
    }
};

// ============================================================================
// SHARE INTO NOTOZ (ANDROID SHARE TARGET & WEB INTENT)
// ============================================================================

app.isInitialized = false;
app.pendingSharePayload = null;

app.handleIncomingShare = async function (sharedData) {
    if (!sharedData || sharedData.action !== 'share') return;

    if (!this.isInitialized || !CURRENT_USER_ID) {
        console.log('[Share] App not fully initialized yet, saving to pending queue');
        this.pendingSharePayload = sharedData;
        try {
            sessionStorage.setItem('notoz_pending_share', JSON.stringify(sharedData));
        } catch (e) {}
        return;
    }

    let title = (sharedData.title || '').trim();
    let text = (sharedData.text || '').trim();
    let contentHtml = '';

    if (text) {
        contentHtml += Utils.escapeHtml(text).replace(/\n/g, '<br>');
    }

    if (sharedData.images && Array.isArray(sharedData.images) && sharedData.images.length > 0) {
        for (const imgData of sharedData.images) {
            contentHtml += `<p><img src="${imgData}" class="note-image" style="max-width:100%; border-radius:12px; margin: 8px 0;" /></p>`;
        }
    }

    if (!title && text) {
        const firstLine = text.split('\n')[0].slice(0, 40);
        title = firstLine || 'Shared Note';
    }

    await this.createNewNote({
        title: title || 'Shared Note',
        content: contentHtml || ''
    });

    if (this.ui.isMobile || window.innerWidth <= 1024) {
        this.ui.mobileView = 'editor';
        this.updateLayout();
    }

    setTimeout(() => {
        const editor = document.getElementById('noteContentInput');
        if (editor) {
            focusNoteEditorForEditing();
        }
    }, 150);

    if (typeof showToast === 'function') {
        showToast('New note created from shared content!');
    }
};

// ============================================================================
// PATCH INIT
// ============================================================================

const _originalInit = app.init;

app.init = async function () {
    await _originalInit.apply(this, arguments);

    this.isInitialized = true;
    this.initializeRealtimeSync();

    // Handle shortcut URL parameters (e.g., ?action=new-note)
    this.handleActionParams();

    // Check for pending shared intent from memory, sessionStorage, or Native Bridge
    let pendingShare = this.pendingSharePayload;
    if (!pendingShare) {
        try {
            const rawSession = sessionStorage.getItem('notoz_pending_share');
            if (rawSession) {
                sessionStorage.removeItem('notoz_pending_share');
                pendingShare = JSON.parse(rawSession);
            }
        } catch (e) {}
    }
    if (!pendingShare && window.NotozNativeBridge && typeof window.NotozNativeBridge.getPendingSharedData === 'function') {
        try {
            const raw = window.NotozNativeBridge.getPendingSharedData();
            if (raw) {
                pendingShare = JSON.parse(raw);
            }
        } catch (e) {
            console.warn('[Share] Error parsing pending share:', e);
        }
    }

    if (pendingShare) {
        setTimeout(() => {
            this.handleIncomingShare(pendingShare);
        }, 350);
    }

    // Handle runtime share while app is already running in memory
    window.onNotozNativeShare = (sharedData) => {
        this.handleIncomingShare(sharedData);
    };
};

/**
 * Handle URL action parameters from shortcuts.
 * Detects ?action=new-note and triggers creating a new note,
 * then cleans up the URL to prevent re-triggering on refresh.
 */
app.handleActionParams = function () {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');

    if (action === 'new-note') {
        // Small delay to ensure app is fully initialized
        setTimeout(() => {
            this.createNewNote();
        }, 500);

        // Clean up the URL without reloading the page
        const cleanUrl = window.location.origin + window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
    }
};

// Initialize app
app.init();

if (typeof window.__NOTOZ_SYNC_HUD === 'function') {
    window.__NOTOZ_SYNC_HUD();
}

// Expose on window for Capacitor native bridge & external integrations
window.app = app;
window.BackHandler = BackHandler;

// ============================================================================
// EXPERIMENTAL MOBILE NAVIGATION (Option 2: Folder Switcher, Option 4: Quick-Jump)
// ============================================================================
(function initExperimentalMobileNav() {
    const FOLDER_SWITCHER_KEY = 'notozApp_exp_folder_switcher';
    const QUICK_JUMP_KEY = 'notozApp_exp_quick_jump';
    const UNI_NAV_KEY = 'notozApp_exp_uni_nav';
    const PERF_NO_ANIM_KEY = 'notozApp_perf_no_anim';
    const PERF_NO_BLUR_KEY = 'notozApp_perf_no_blur';
    const PERF_NO_SHADOW_KEY = 'notozApp_perf_no_shadow';
    const SHEET_ID = 'notozExpNavSheet';
    const UNI_NAV_ID = 'notozUniNavBar';

    const isFolderSwitcherOn = () => localStorage.getItem(FOLDER_SWITCHER_KEY) === 'true';
    const isQuickJumpOn = () => localStorage.getItem(QUICK_JUMP_KEY) === 'true';
    const isUniNavOn = () => localStorage.getItem(UNI_NAV_KEY) !== 'false';
    const syncPerfModeAttr = () => {
        const root = document.documentElement;
        const toggleAttr = (key, attr) => {
            if (localStorage.getItem(key) === 'true') {
                root.setAttribute(attr, 'true');
            } else {
                root.removeAttribute(attr);
            }
        };
        toggleAttr(PERF_NO_ANIM_KEY, 'data-perf-no-anim');
        toggleAttr(PERF_NO_BLUR_KEY, 'data-perf-no-blur');
        toggleAttr(PERF_NO_SHADOW_KEY, 'data-perf-no-shadow');
    };

    function closeExpNavSheet() {
        const sheet = document.getElementById(SHEET_ID);
        document.body.classList.remove('exp-sheet-open');
        const bar = document.getElementById(UNI_NAV_ID);
        if (bar && !bar.hidden && !document.body.classList.contains('exp-uni-nav-collapsed')) {
            const btns = Array.from(bar.querySelectorAll('.exp-uni-nav-btn'));
            const currentView = app.ui?.mobileView || 'notes';
            const activeIdx = Math.max(0, btns.findIndex((b) => b.dataset.uniView === currentView));
            positionUniNavIndicator(bar, activeIdx, true);
        }
        if (!sheet) return;
        const panel = sheet.querySelector('.exp-nav-panel');
        if (panel) {
            panel.classList.remove('is-dragging');
            panel.style.transform = '';
        }
        sheet.classList.remove('open');
        sheet.setAttribute('aria-hidden', 'true');
        setTimeout(() => {
            if (!sheet.classList.contains('open')) {
                sheet.hidden = true;
            }
        }, 320);
    }

    function bindSheetDrag(sheet, panel) {
        if (!sheet || !panel || panel.dataset.dragBound === '1') return;
        panel.dataset.dragBound = '1';

        const bodyEl = panel.querySelector('.exp-nav-body');
        let dragging = false;
        let startY = 0;
        let currentOffset = 0;
        let lastY = 0;
        let lastTime = 0;
        let velocityY = 0;
        let activePointerId = null;

        panel.addEventListener('pointerdown', (e) => {
            if (!sheet.classList.contains('open')) return;
            if (e.target.closest('button, a, input')) return;

            const inHandleOrHeader = Boolean(e.target.closest('.exp-nav-handle, .exp-nav-header'));
            const atScrollTop = !bodyEl || bodyEl.scrollTop <= 0;
            if (!inHandleOrHeader && !atScrollTop) return;

            dragging = true;
            activePointerId = e.pointerId;
            startY = e.clientY;
            lastY = e.clientY;
            lastTime = performance.now();
            velocityY = 0;
            currentOffset = 0;
            panel.classList.add('is-dragging');
            try { panel.setPointerCapture(e.pointerId); } catch (_) {}
        });

        panel.addEventListener('pointermove', (e) => {
            if (!dragging || e.pointerId !== activePointerId) return;
            const dy = e.clientY - startY;

            // If inside scrollable body and user is scrolling down into content, release drag
            if (dy < -4 && !e.target.closest('.exp-nav-handle, .exp-nav-header') && bodyEl && bodyEl.scrollHeight > bodyEl.clientHeight) {
                dragging = false;
                panel.classList.remove('is-dragging');
                panel.style.transform = '';
                try { panel.releasePointerCapture(e.pointerId); } catch (_) {}
                return;
            }

            const now = performance.now();
            const dt = Math.max(1, now - lastTime);
            velocityY = (e.clientY - lastY) / dt;
            lastY = e.clientY;
            lastTime = now;

            let nextOffset = dy;
            if (nextOffset < 0) {
                // Subtle upward elastic resistance
                nextOffset = nextOffset * 0.22;
            }
            currentOffset = nextOffset;
            panel.style.transform = `translate3d(0, ${Math.round(nextOffset)}px, 0)`;
        });

        const finishDrag = (e) => {
            if (!dragging || (e && e.pointerId !== activePointerId)) return;
            dragging = false;
            panel.classList.remove('is-dragging');
            try { panel.releasePointerCapture(activePointerId); } catch (_) {}
            activePointerId = null;

            const panelHeight = Math.max(200, panel.getBoundingClientRect().height);
            const ratio = currentOffset / panelHeight;

            if (velocityY > 0.55 || ratio > 0.35) {
                closeExpNavSheet();
                return;
            }
            panel.style.transform = '';
        };

        panel.addEventListener('pointerup', finishDrag);
        panel.addEventListener('pointercancel', finishDrag);
    }

    function ensureSheet() {
        let sheet = document.getElementById(SHEET_ID);
        if (sheet) return sheet;

        sheet = document.createElement('div');
        sheet.id = SHEET_ID;
        sheet.className = 'exp-nav-sheet';
        sheet.hidden = true;
        sheet.setAttribute('aria-hidden', 'true');
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.innerHTML = `
            <div class="exp-nav-backdrop" data-exp-close="1"></div>
            <div class="exp-nav-panel">
                <div class="exp-nav-handle" aria-hidden="true"><span></span></div>
                <div class="exp-nav-header">
                    <h3 class="exp-nav-title" id="expNavSheetTitle">Switch Folder</h3>
                    <button type="button" class="exp-nav-close" data-exp-close="1" aria-label="Close">Done</button>
                </div>
                <div class="exp-nav-body" id="expNavSheetBody"></div>
            </div>
        `;
        sheet.addEventListener('click', (e) => {
            if (e.target.closest('[data-exp-close]')) {
                closeExpNavSheet();
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && sheet.classList.contains('open')) {
                closeExpNavSheet();
            }
        });
        document.body.appendChild(sheet);
        bindSheetDrag(sheet, sheet.querySelector('.exp-nav-panel'));
        return sheet;
    }

    const FOLDER_POPOVER_ID = 'notozExpFolderPopover';

    function closeFolderPopover() {
        const pop = document.getElementById(FOLDER_POPOVER_ID);
        const titleEl = document.querySelector('#mobileNavBar .mobile-nav-title');
        if (titleEl) {
            titleEl.classList.remove('is-open');
            titleEl.setAttribute('aria-expanded', 'false');
        }
        if (!pop) return;
        const panel = pop.querySelector('.exp-folder-popover-panel');
        if (panel) {
            panel.classList.remove('is-dragging');
            panel.style.transform = '';
        }
        pop.classList.remove('open');
        pop.setAttribute('aria-hidden', 'true');
        setTimeout(() => {
            if (!pop.classList.contains('open')) {
                pop.hidden = true;
            }
        }, 300);
    }

    function bindFolderPopoverDrag(pop, panel) {
        if (!pop || !panel || panel.dataset.dragBound === '1') return;
        panel.dataset.dragBound = '1';

        const listEl = panel.querySelector('.exp-folder-popover-list');
        let dragging = false;
        let startY = 0;
        let currentOffset = 0;
        let lastY = 0;
        let lastTime = 0;
        let velocityY = 0;
        let activePointerId = null;

        panel.addEventListener('pointerdown', (e) => {
            if (!pop.classList.contains('open')) return;
            if (e.target.closest('button, a, input')) return;

            const inHandleOrHeader = Boolean(e.target.closest('.exp-folder-handle, .exp-folder-popover-header'));
            const atScrollEnd = !listEl || (listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 2);
            if (!inHandleOrHeader && !atScrollEnd) return;

            dragging = true;
            activePointerId = e.pointerId;
            startY = e.clientY;
            lastY = e.clientY;
            lastTime = performance.now();
            velocityY = 0;
            currentOffset = 0;
            panel.classList.add('is-dragging');
            try { panel.setPointerCapture(e.pointerId); } catch (_) {}
        });

        panel.addEventListener('pointermove', (e) => {
            if (!dragging || e.pointerId !== activePointerId) return;
            const dy = e.clientY - startY;

            const now = performance.now();
            const dt = Math.max(1, now - lastTime);
            velocityY = (e.clientY - lastY) / dt;
            lastY = e.clientY;
            lastTime = now;

            let nextOffset = dy;
            if (nextOffset > 0) {
                // Subtle downward elastic rubber-band
                nextOffset = nextOffset * 0.22;
            }
            currentOffset = nextOffset;
            panel.style.transform = `translate3d(-50%, ${Math.round(nextOffset)}px, 0)`;
        });

        const finishDrag = (e) => {
            if (!dragging || (e && e.pointerId !== activePointerId)) return;
            dragging = false;
            panel.classList.remove('is-dragging');
            try { panel.releasePointerCapture(activePointerId); } catch (_) {}
            activePointerId = null;

            const panelHeight = Math.max(160, panel.getBoundingClientRect().height);
            const upRatio = -currentOffset / panelHeight;

            if (velocityY < -0.55 || upRatio > 0.35) {
                closeFolderPopover();
                return;
            }
            panel.style.transform = '';
        };

        panel.addEventListener('pointerup', finishDrag);
        panel.addEventListener('pointercancel', finishDrag);
    }

    function ensureFolderPopover() {
        let pop = document.getElementById(FOLDER_POPOVER_ID);
        if (pop) return pop;

        pop = document.createElement('div');
        pop.id = FOLDER_POPOVER_ID;
        pop.className = 'exp-folder-popover';
        pop.hidden = true;
        pop.setAttribute('aria-hidden', 'true');
        pop.setAttribute('role', 'dialog');
        pop.setAttribute('aria-label', 'Choose Folder');
        pop.innerHTML = `
            <div class="exp-folder-popover-panel" id="expFolderPopoverPanel">
                <div class="exp-folder-popover-header">Choose Folder</div>
                <div class="exp-nav-list exp-folder-popover-list" id="expFolderPopoverList"></div>
                <div class="exp-nav-handle exp-folder-handle" aria-hidden="true"><span></span></div>
            </div>
        `;
        document.addEventListener('pointerdown', (e) => {
            if (!pop.classList.contains('open')) return;
            if (e.target.closest('#expFolderPopoverPanel') || e.target.closest('#mobileNavBar .mobile-nav-title')) {
                return;
            }
            closeFolderPopover();
        }, true);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && pop.classList.contains('open')) {
                closeFolderPopover();
            }
        });
        document.body.appendChild(pop);
        bindFolderPopoverDrag(pop, pop.querySelector('.exp-folder-popover-panel'));
        return pop;
    }

    function openFolderSwitcherSheet(anchorEl) {
        const pop = ensureFolderPopover();
        if (pop.classList.contains('open')) {
            closeFolderPopover();
            return;
        }
        const panel = document.getElementById('expFolderPopoverPanel');
        const listEl = document.getElementById('expFolderPopoverList');
        if (!panel || !listEl) return;

        listEl.innerHTML = '';

        const allCount = Array.isArray(app.notes) ? app.notes.filter(n => !n.deleted).length : 0;
        const folderEntries = [
            { id: 'all', name: 'All Notes', count: allCount },
            ...(Array.isArray(app.folders) ? app.folders : []).map((f) => ({
                id: f.id,
                name: f.name || 'Untitled Folder',
                count: Array.isArray(app.notes)
                    ? app.notes.filter(n => !n.deleted && n.folder_id === f.id).length
                    : 0,
                locked: Boolean(f.is_locked),
            })),
        ];

        folderEntries.forEach((entry) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'exp-nav-item' + (app.activeFolderId === entry.id ? ' active' : '');
            btn.innerHTML = `
                <span class="exp-nav-item-label">${Utils.escapeHtml(entry.name)}${entry.locked ? ' 🔒' : ''}</span>
                <span class="exp-nav-item-meta">${entry.count}</span>
            `;
            btn.addEventListener('click', () => {
                closeFolderPopover();
                if (typeof app.setActiveFolder === 'function') {
                    app.setActiveFolder(entry.id);
                }
            });
            listEl.appendChild(btn);
        });

        const anchor = anchorEl || document.querySelector('#mobileNavBar .mobile-nav-title');
        if (anchor) {
            const rect = anchor.getBoundingClientRect();
            const topPx = Math.round(rect.bottom + 8);
            const centerX = Math.round(rect.left + rect.width / 2);
            panel.style.top = `${topPx}px`;
            panel.style.left = `${centerX}px`;
            anchor.classList.add('is-open');
            anchor.setAttribute('aria-expanded', 'true');
        }

        pop.hidden = false;
        pop.setAttribute('aria-hidden', 'false');
        requestAnimationFrame(() => pop.classList.add('open'));
    }

    function openQuickJumpSheet() {
        const sheet = ensureSheet();
        const titleEl = document.getElementById('expNavSheetTitle');
        const bodyEl = document.getElementById('expNavSheetBody');
        if (!titleEl || !bodyEl) return;

        titleEl.textContent = 'Quick Jump';
        bodyEl.innerHTML = '';

        // Quick Actions row
        const actionsRow = document.createElement('div');
        actionsRow.className = 'exp-nav-actions-row';

        const makeActionBtn = (label, onClick) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'exp-nav-chip';
            b.textContent = label;
            b.addEventListener('click', () => {
                closeExpNavSheet();
                onClick();
            });
            return b;
        };

        actionsRow.append(
            makeActionBtn('+ New Note', () => app.createNewNote?.()),
            makeActionBtn('Folders', () => app.goToMobileView?.('folders')),
            makeActionBtn('Settings', () => {
                if (typeof window.navigateToSettings === 'function') {
                    window.navigateToSettings();
                } else {
                    window.location.href = './settings.html';
                }
            }),
        );
        bodyEl.appendChild(actionsRow);

        // Recent Notes
        const recentNotes = (Array.isArray(app.notes) ? app.notes : [])
            .filter(n => !n.deleted)
            .slice()
            .sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0))
            .slice(0, 5);

        if (recentNotes.length > 0) {
            const sectionLabel = document.createElement('div');
            sectionLabel.className = 'exp-nav-section-label';
            sectionLabel.textContent = 'Recent Notes';
            bodyEl.appendChild(sectionLabel);

            const notesList = document.createElement('div');
            notesList.className = 'exp-nav-list';
            recentNotes.forEach((note) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'exp-nav-item' + (app.activeNoteId === note.id ? ' active' : '');
                const folderName = note.folder_id
                    ? (app.folders?.find(f => f.id === note.folder_id)?.name || 'Notes')
                    : 'All Notes';
                btn.innerHTML = `
                    <span class="exp-nav-item-label">${Utils.escapeHtml(note.title?.trim() || 'Untitled Note')}</span>
                    <span class="exp-nav-item-meta">${Utils.escapeHtml(folderName)}</span>
                `;
                btn.addEventListener('click', () => {
                    closeExpNavSheet();
                    if (note.folder_id && app.activeFolderId !== 'all' && app.activeFolderId !== note.folder_id) {
                        app.activeFolderId = note.folder_id;
                        app.renderFolders?.();
                    }
                    app.activeNoteId = note.id;
                    app.renderNotesList?.();
                    app.renderEditor?.();
                    if (app.ui?.isMobile) {
                        app.goToMobileView?.('editor');
                    }
                });
                notesList.appendChild(btn);
            });
            bodyEl.appendChild(notesList);
        }

        // Folders
        const folderLabel = document.createElement('div');
        folderLabel.className = 'exp-nav-section-label';
        folderLabel.textContent = 'Folders';
        bodyEl.appendChild(folderLabel);

        const foldersList = document.createElement('div');
        foldersList.className = 'exp-nav-list';
        const folderEntries = [
            { id: 'all', name: 'All Notes' },
            ...(Array.isArray(app.folders) ? app.folders : []).map(f => ({ id: f.id, name: f.name || 'Untitled Folder' })),
        ];
        folderEntries.forEach((entry) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'exp-nav-item' + (app.activeFolderId === entry.id ? ' active' : '');
            btn.innerHTML = `<span class="exp-nav-item-label">${Utils.escapeHtml(entry.name)}</span>`;
            btn.addEventListener('click', () => {
                closeExpNavSheet();
                app.setActiveFolder?.(entry.id);
            });
            foldersList.appendChild(btn);
        });
        bodyEl.appendChild(foldersList);

        sheet.hidden = false;
        sheet.setAttribute('aria-hidden', 'false');
        document.body.classList.add('exp-sheet-open');
        requestAnimationFrame(() => sheet.classList.add('open'));
    }

    function getUniNavAnchorMetrics(bar) {
        const btns = Array.from(bar.querySelectorAll('.exp-uni-nav-btn'));
        const indicator = bar.querySelector('.exp-uni-nav-indicator');
        if (!btns.length || !indicator) return null;
        const padLeft = parseFloat(getComputedStyle(bar).paddingLeft) || 5;
        const anchors = btns.map((btn) => ({
            btn,
            x: btn.offsetLeft - padLeft,
            w: btn.offsetWidth,
        }));
        return { btns, indicator, anchors };
    }

    function positionUniNavIndicator(bar, index, animate = true) {
        const m = getUniNavAnchorMetrics(bar);
        if (!m) return;
        const clamped = Math.max(0, Math.min(m.anchors.length - 1, index));
        const target = m.anchors[clamped];
        if (!target) return;
        if (!animate) {
            m.indicator.classList.add('is-dragging');
        } else {
            m.indicator.classList.remove('is-dragging');
        }
        m.indicator.style.width = `${Math.round(target.w)}px`;
        m.indicator.style.transform = `translate3d(${Math.round(target.x)}px, 0, 0)`;
        m.btns.forEach((b, i) => b.classList.toggle('active', i === clamped));
        if (!animate) {
            void m.indicator.offsetWidth;
            m.indicator.classList.remove('is-dragging');
        }
    }

    function navigateToUniAnchorAfterSnap(bar, index, onDone) {
        const m = getUniNavAnchorMetrics(bar);
        if (!m) {
            onDone?.();
            return;
        }
        const clamped = Math.max(0, Math.min(m.anchors.length - 1, index));
        const target = m.anchors[clamped];
        const currentTransform = getComputedStyle(m.indicator).transform;
        m.indicator.classList.add('is-pressed', 'is-morphing');
        positionUniNavIndicator(bar, clamped, true);

        let finished = false;
        const finish = () => {
            if (finished) return;
            finished = true;
            m.indicator.classList.remove('is-morphing', 'is-pressed');
            m.indicator.removeEventListener('transitionend', onEnd);
            clearTimeout(timer);
            onDone?.();
        };
        const onEnd = (ev) => {
            if (ev.target === m.indicator && ev.propertyName === 'transform') {
                finish();
            }
        };
        m.indicator.addEventListener('transitionend', onEnd);
        const timer = setTimeout(finish, 340);

        // If already resting at exact target transform, finish right after a short frame
        if (currentTransform && currentTransform !== 'none' && target) {
            const match = currentTransform.match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,\s*([^,]+),/);
            if (match && Math.abs(parseFloat(match[1]) - Math.round(target.x)) < 1) {
                clearTimeout(timer);
                setTimeout(finish, 60);
            }
        }
    }

    function executeUniAnchorAction(bar, btn) {
        if (!btn) return;
        const view = btn.dataset.uniView;
        if (view) {
            app.goToMobileView?.(view);
            syncUniNavBar();
            return;
        }
        if (btn.dataset.uniAction === 'account') {
            openUniAccountSheet();
            return;
        }
        if (btn.dataset.uniAction === 'settings') {
            if (typeof window.navigateToSettings === 'function') {
                window.navigateToSettings();
            } else {
                window.location.href = './settings.html';
            }
        }
    }

    function openUniAccountSheet() {
        const sheet = ensureSheet();
        const titleEl = document.getElementById('expNavSheetTitle');
        const bodyEl = document.getElementById('expNavSheetBody');
        if (!titleEl || !bodyEl) return;

        titleEl.textContent = 'Profile';
        bodyEl.innerHTML = '';

        const nameText = document.getElementById('accountDisplayName')?.textContent?.trim() || 'User';
        const emailText = document.getElementById('accountEmail')?.textContent?.trim() || '';
        const sourceAvatar = document.querySelector('#accountDropdown .account-avatar-pill');
        const activeNotes = (Array.isArray(app.notes) ? app.notes : []).filter(n => !n.deleted);
        const foldersCount = Array.isArray(app.folders) ? app.folders.length : 0;
        const pinnedCount = activeNotes.filter(n => n.pinned).length;
        const appVersion = window.__NOTOZ_VERSION || '2.7.07';

        const hero = document.createElement('div');
        hero.className = 'exp-account-hero';
        const avatarWrap = document.createElement('div');
        avatarWrap.className = 'exp-account-avatar';
        if (sourceAvatar) {
            avatarWrap.innerHTML = sourceAvatar.innerHTML;
            if (sourceAvatar.style.backgroundImage) {
                avatarWrap.style.backgroundImage = sourceAvatar.style.backgroundImage;
                avatarWrap.style.backgroundSize = 'cover';
                avatarWrap.style.backgroundPosition = 'center';
            }
        } else {
            avatarWrap.textContent = nameText.charAt(0).toUpperCase();
        }
        const meta = document.createElement('div');
        meta.className = 'exp-account-meta';
        meta.innerHTML = `
            <div class="exp-account-name">${Utils.escapeHtml(nameText)}</div>
            ${emailText ? `<div class="exp-account-email">${Utils.escapeHtml(emailText)}</div>` : ''}
        `;
        hero.append(avatarWrap, meta);

        const stats = document.createElement('div');
        stats.className = 'exp-account-stats';
        stats.innerHTML = `
            <div class="exp-account-stat-card">
                <span class="exp-account-stat-val">${activeNotes.length}</span>
                <span class="exp-account-stat-lbl">Notes</span>
            </div>
            <div class="exp-account-stat-card">
                <span class="exp-account-stat-val">${foldersCount}</span>
                <span class="exp-account-stat-lbl">Folders</span>
            </div>
            <div class="exp-account-stat-card">
                <span class="exp-account-stat-val">${pinnedCount}</span>
                <span class="exp-account-stat-lbl">Pinned</span>
            </div>
        `;

        const footer = document.createElement('div');
        footer.className = 'exp-account-footer';

        const settingsBtn = document.createElement('button');
        settingsBtn.type = 'button';
        settingsBtn.className = 'exp-account-settings-btn';
        settingsBtn.innerHTML = `
            <span>Settings</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>
        `;
        settingsBtn.addEventListener('click', () => {
            closeExpNavSheet();
            if (typeof window.navigateToSettings === 'function') {
                window.navigateToSettings();
            } else {
                window.location.href = './settings.html';
            }
        });

        const logoutBtn = document.createElement('button');
        logoutBtn.type = 'button';
        logoutBtn.className = 'exp-account-settings-btn exp-account-logout-btn';
        logoutBtn.innerHTML = `
            <span>Log Out</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
        `;
        logoutBtn.addEventListener('click', () => {
            closeExpNavSheet();
            if (typeof app.handleLogout === 'function') {
                app.handleLogout();
            } else {
                document.getElementById('logoutBtn')?.click();
            }
        });

        const versionEl = document.createElement('div');
        
        versionEl.className = 'exp-account-version';
        
        const logo = document.createElement('img');
        logo.src = './src/assets/icons/logo.png';
        logo.alt = '';
        logo.width = 22;
        logo.height = 22;
        logo.style.cssText = 'border-radius:6px;flex-shrink:0;';

        versionEl.append(logo, `Notoz`);

        footer.append(settingsBtn, logoutBtn, versionEl);
        bodyEl.append(hero, stats, footer);

        sheet.hidden = false;
        sheet.setAttribute('aria-hidden', 'false');
        document.body.classList.add('exp-sheet-open');
        requestAnimationFrame(() => sheet.classList.add('open'));
    }

    function bindUniNavSelectorDrag(bar) {
        if (!bar || bar.dataset.selectorDragBound === '1') return;
        bar.dataset.selectorDragBound = '1';

        let pointerId = null;
        let startX = 0;
        let startIndicatorX = 0;
        let currentX = 0;
        let dragged = false;
        let activeMetrics = null;

        const pickAnchorBy51Percent = (xPos, indicatorW, anchors) => {
            const selLeft = xPos;
            const selRight = xPos + indicatorW;
            let bestIdx = 0;
            let bestOverlap = -1;
            anchors.forEach((a, i) => {
                const overlap = Math.max(0, Math.min(selRight, a.x + a.w) - Math.max(selLeft, a.x));
                const ratio = indicatorW > 0 ? overlap / indicatorW : 0;
                if (ratio >= 0.51) {
                    bestIdx = i;
                    bestOverlap = overlap;
                } else if (overlap > bestOverlap) {
                    bestOverlap = overlap;
                    bestIdx = i;
                }
            });
            return bestIdx;
        };

        bar.addEventListener('pointerdown', (e) => {
            if (document.body.classList.contains('exp-uni-nav-collapsed')) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            const m = getUniNavAnchorMetrics(bar);
            if (!m) return;
            const activeIdx = Math.max(0, m.btns.findIndex(b => b.classList.contains('active')));
            const activeAnchor = m.anchors[activeIdx] || m.anchors[0];

            pointerId = e.pointerId;
            startX = e.clientX;
            startIndicatorX = activeAnchor.x;
            currentX = startIndicatorX;
            dragged = false;
            activeMetrics = m;
            m.indicator.classList.add('is-pressed');
        });

        bar.addEventListener('pointermove', (e) => {
            if (e.pointerId !== pointerId || !activeMetrics) return;
            const dx = e.clientX - startX;
            if (!dragged && Math.abs(dx) < 6) return;
            if (!dragged) {
                dragged = true;
                try { bar.setPointerCapture(e.pointerId); } catch (_) {}
            }

            const { indicator, anchors, btns } = activeMetrics;
            const minX = anchors[0].x;
            const maxX = anchors[anchors.length - 1].x;
            let nextX = startIndicatorX + dx;
            if (nextX < minX) nextX = minX + (nextX - minX) * 0.2;
            if (nextX > maxX) nextX = maxX + (nextX - maxX) * 0.2;
            currentX = nextX;

            const selW = anchors[0].w;
            indicator.classList.add('is-dragging');
            indicator.style.width = `${Math.round(selW)}px`;
            indicator.style.transform = `translate3d(${Math.round(nextX)}px, 0, 0)`;

            const hoverIdx = pickAnchorBy51Percent(nextX, selW, anchors);
            btns.forEach((b, i) => b.classList.toggle('active', i === hoverIdx));
        });

        const endDrag = (e) => {
            if (e.pointerId !== pointerId || !activeMetrics) return;
            const m = activeMetrics;
            const wasDragged = dragged;
            pointerId = null;
            dragged = false;
            activeMetrics = null;
            try { bar.releasePointerCapture(e.pointerId); } catch (_) {}
            m.indicator.classList.remove('is-dragging');

            if (!wasDragged) {
                m.indicator.classList.remove('is-pressed');
                return;
            }
            bar._expSuppressNextClick = true;
            setTimeout(() => { bar._expSuppressNextClick = false; }, 120);

            const targetIdx = pickAnchorBy51Percent(currentX, m.anchors[0].w, m.anchors);
            const targetBtn = m.btns[targetIdx];
            navigateToUniAnchorAfterSnap(bar, targetIdx, () => {
                executeUniAnchorAction(bar, targetBtn);
            });
        };

        bar.addEventListener('pointerup', endDrag);
        bar.addEventListener('pointercancel', endDrag);
    }

    function syncUniNavAvatar(bar) {
        if (!bar) return;
        const avatarEl = bar.querySelector('.exp-uni-nav-avatar');
        if (!avatarEl) return;

        const smallBtnAvatar = document.querySelector('.account-avatar-pill');
        const largePillAvatar = document.querySelector('.account-avatar-lg');
        const sourceAvatar = smallBtnAvatar || largePillAvatar;
        const avatarTextEl = document.getElementById('accountAvatarInitials') || document.getElementById('accountInitialsLg');
        const nameText = document.getElementById('accountDisplayName')?.textContent?.trim() || 'User';

        avatarEl.innerHTML = '';
        avatarEl.textContent = '';
        avatarEl.style.backgroundImage = '';
        avatarEl.style.background = '';

        const img = smallBtnAvatar?.querySelector('img') || largePillAvatar?.querySelector('img');
        const bgImage = smallBtnAvatar?.style.backgroundImage || largePillAvatar?.style.backgroundImage || '';
        const bgGradient = largePillAvatar?.style.background || smallBtnAvatar?.style.background || '';

        if (img && img.src) {
            const cloneImg = document.createElement('img');
            cloneImg.src = img.src;
            cloneImg.alt = '';
            avatarEl.appendChild(cloneImg);
        } else if (bgImage) {
            avatarEl.style.backgroundImage = bgImage;
            avatarEl.style.backgroundSize = 'cover';
            avatarEl.style.backgroundPosition = 'center';
        } else {
            if (bgGradient) {
                avatarEl.style.background = bgGradient;
            }
            const glyph = avatarTextEl?.textContent?.trim() || sourceAvatar?.textContent?.trim() || nameText.charAt(0).toUpperCase();
            avatarEl.textContent = glyph;
        }
    }

    app.syncUniNavAvatar = () => syncUniNavAvatar(document.getElementById(UNI_NAV_ID));

    function syncUniNavBar() {
        const enabled = isUniNavOn() && Boolean(app.ui?.isMobile);
        document.body.classList.toggle('exp-uni-nav-active', enabled);

        let bar = document.getElementById(UNI_NAV_ID);
        let folderNewNoteBtn = document.getElementById('expUniFolderNewNote');

        if (!enabled) {
            if (bar) bar.hidden = true;
            if (folderNewNoteBtn) folderNewNoteBtn.hidden = true;
            return;
        }

        if (!bar) {
            bar = document.createElement('nav');
            bar.id = UNI_NAV_ID;
            bar.className = 'exp-uni-nav';
            bar.setAttribute('aria-label', 'Universal mobile navigation');
            bar.innerHTML = `
                <div class="exp-uni-nav-bg" aria-hidden="true"></div>
                <div class="exp-uni-nav-indicator" aria-hidden="true"><span class="exp-uni-nav-indicator-pill"></span></div>
                <button type="button" class="exp-uni-nav-btn" data-uni-view="folders" aria-label="Folders" title="Folders">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
                    <span class="exp-uni-nav-label">Folders</span>
                </button>
                <button type="button" class="exp-uni-nav-btn" data-uni-view="notes" aria-label="Notes" title="Notes">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
                    <span class="exp-uni-nav-label">Notes</span>
                </button>
                <button type="button" class="exp-uni-nav-btn" data-uni-action="account" aria-label="Profile" title="Profile">
                    <span class="exp-uni-nav-avatar" aria-hidden="true"></span>
                    <span class="exp-uni-nav-label">Profile</span>
                </button>
            `;
            const syncIndicatorAfterExpand = () => {
                if (document.body.classList.contains('exp-uni-nav-collapsed')) return;
                const curIdx = Array.from(bar.querySelectorAll('.exp-uni-nav-btn')).findIndex(b => b.classList.contains('active'));
                positionUniNavIndicator(bar, Math.max(0, curIdx), false);
            };
            bar._syncIndicatorAfterExpand = syncIndicatorAfterExpand;
            bar.addEventListener('transitionend', (e) => {
                if (e.target === bar && e.propertyName === 'width') {
                    syncIndicatorAfterExpand();
                }
            });
            bar.addEventListener('click', (e) => {
                if (bar._expSuppressNextClick) return;
                if (document.body.classList.contains('exp-uni-nav-collapsed')) {
                    document.body.classList.remove('exp-uni-nav-collapsed');
                    clearTimeout(bar._expandSyncTimer);
                    bar._expandSyncTimer = setTimeout(syncIndicatorAfterExpand, 380);
                    requestAnimationFrame(syncIndicatorAfterExpand);
                    return;
                }
                const btn = e.target.closest('.exp-uni-nav-btn');
                if (!btn) return;
                const btns = Array.from(bar.querySelectorAll('.exp-uni-nav-btn'));
                const targetIdx = btns.indexOf(btn);
                if (targetIdx < 0) return;
                navigateToUniAnchorAfterSnap(bar, targetIdx, () => {
                    executeUniAnchorAction(bar, btn);
                });
            });
            document.body.appendChild(bar);
            bindLongPressQuickJump(bar);
            bindUniNavSelectorDrag(bar);
            window.GlisseIOS?.sync?.();
        }

        if (!folderNewNoteBtn) {
            folderNewNoteBtn = document.createElement('button');
            folderNewNoteBtn.id = 'expUniFolderNewNote';
            folderNewNoteBtn.type = 'button';
            folderNewNoteBtn.className = 'exp-uni-folder-new-note';
            folderNewNoteBtn.setAttribute('aria-label', 'New Folder');
            folderNewNoteBtn.innerHTML = `
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 11v6M9 14h6"/></svg>
                <span>New Folder</span>
            `;
            folderNewNoteBtn.addEventListener('click', () => app.createNewFolder?.());
            document.body.appendChild(folderNewNoteBtn);
            window.GlisseIOS?.sync?.();
        }

        const currentView = app.ui?.mobileView || 'notes';
        if (currentView === 'editor') {
            document.body.classList.remove('exp-uni-nav-active', 'exp-uni-nav-collapsed');
            bar.hidden = true;
            folderNewNoteBtn.hidden = true;
            return;
        }
        const wasHidden = bar.hidden;
        bar.hidden = false;
        syncUniNavAvatar(bar);
        const btns = Array.from(bar.querySelectorAll('.exp-uni-nav-btn'));
        const activeIdx = Math.max(0, btns.findIndex((b) => b.dataset.uniView === currentView));
        btns.forEach((btn, idx) => {
            btn.classList.toggle('active', idx === activeIdx);
        });
        folderNewNoteBtn.hidden = currentView !== 'folders';
        const shouldAnimate =
            !wasHidden &&
            typeof bar._lastUniAnchorIdx === 'number' &&
            bar._lastUniAnchorIdx !== activeIdx;
        bar._lastUniAnchorIdx = activeIdx;
        requestAnimationFrame(() => {
            if (!document.body.classList.contains('exp-uni-nav-collapsed')) {
                positionUniNavIndicator(bar, activeIdx, shouldAnimate);
            }
        });
    }

    app.syncUniNavBar = syncUniNavBar;
    app.openQuickJumpSheet = openQuickJumpSheet;
    app.openUniAccountSheet = openUniAccountSheet;
    app.openFolderSwitcherSheet = () => openFolderSwitcherSheet(document.querySelector('.mobile-nav-title') || document.body);
    window.AppDialog = AppDialog;

    function triggerEdgeBounce(el, edge) {
        if (!el) return;
        const cls = edge === 'top' ? 'exp-bounce-top' : 'exp-bounce-bottom';
        el.classList.remove('exp-bounce-top', 'exp-bounce-bottom');
        void el.offsetWidth;
        el.classList.add(cls);
        clearTimeout(el._expBounceTimer);
        el._expBounceTimer = setTimeout(() => {
            el.classList.remove('exp-bounce-top', 'exp-bounce-bottom');
        }, 360);
    }

    function bindUniNavScrollCollapse() {
        const bindScroller = (el) => {
            if (!el || el.dataset.uniNavScrollBound === '1') return;
            el.dataset.uniNavScrollBound = '1';
            let lastTop = el.scrollTop || 0;
            let hitTopArmed = false;
            let hitBottomArmed = false;

            el.addEventListener('scroll', () => {
                if (!isUniNavOn() || !app.ui?.isMobile) {
                    document.body.classList.remove('exp-uni-nav-collapsed');
                    return;
                }
                const top = el.scrollTop || 0;
                const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
                const delta = top - lastTop;
                lastTop = top;

                if (top > 18 && delta > 4) {
                    document.body.classList.add('exp-uni-nav-collapsed');
                    hitTopArmed = true;
                } else if (top <= 2) {
                    const wasCollapsed = document.body.classList.contains('exp-uni-nav-collapsed');
                    document.body.classList.remove('exp-uni-nav-collapsed');
                    if (wasCollapsed) {
                        const uniBar = document.getElementById(UNI_NAV_ID);
                        if (uniBar?._syncIndicatorAfterExpand) {
                            clearTimeout(uniBar._expandSyncTimer);
                            uniBar._expandSyncTimer = setTimeout(uniBar._syncIndicatorAfterExpand, 380);
                        }
                    }
                    if (hitTopArmed) {
                        hitTopArmed = false;
                        triggerEdgeBounce(el, 'top');
                        triggerEdgeBounce(document.getElementById(UNI_NAV_ID), 'top');
                    }
                }

                if (maxScroll > 16) {
                    if (top < maxScroll - 16) {
                        hitBottomArmed = true;
                    } else if (top >= maxScroll - 2 && hitBottomArmed && delta > 0) {
                        hitBottomArmed = false;
                        triggerEdgeBounce(el, 'bottom');
                        triggerEdgeBounce(document.getElementById(UNI_NAV_ID), 'bottom');
                    }
                }
            }, { passive: true });
        };

        bindScroller(document.getElementById('notesListContainer'));
        bindScroller(document.getElementById('folderListContainer'));
    }

    app.bindExperimentalMobileNavTitle = function (bar) {
        syncUniNavBar();
        if (!bar || app.ui?.mobileView !== 'notes') return;
        const titleEl = bar.querySelector('.mobile-nav-title');
        if (!titleEl) return;

        if (!isFolderSwitcherOn()) {
            titleEl.classList.remove('exp-folder-switcher-pill');
            titleEl.removeAttribute('role');
            titleEl.removeAttribute('tabindex');
            return;
        }

        titleEl.classList.add('exp-folder-switcher-pill');
        titleEl.setAttribute('role', 'button');
        titleEl.setAttribute('tabindex', '0');
        titleEl.setAttribute('aria-label', 'Choose folder');
        titleEl.setAttribute('aria-haspopup', 'dialog');
        titleEl.setAttribute('aria-expanded', 'false');

        if (!titleEl.querySelector('.exp-folder-caret')) {
            const caret = document.createElement('span');
            caret.className = 'exp-folder-caret';
            caret.setAttribute('aria-hidden', 'true');
            caret.textContent = '▾';
            titleEl.appendChild(caret);
        }

        titleEl.onclick = (e) => {
            e.stopPropagation();
            openFolderSwitcherSheet(titleEl);
        };
        titleEl.onkeydown = (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openFolderSwitcherSheet(titleEl);
            }
        };
    };

    function bindLongPressQuickJump(el) {
        if (!el || el.dataset.expQuickJumpBound === '1') return;
        el.dataset.expQuickJumpBound = '1';

        let timer = null;
        let startX = 0;
        let startY = 0;
        let triggered = false;

        const cancel = () => {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
        };

        el.addEventListener('pointerdown', (e) => {
            if (!isQuickJumpOn() || !app.ui?.isMobile) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            triggered = false;
            startX = e.clientX;
            startY = e.clientY;
            cancel();
            timer = setTimeout(() => {
                triggered = true;
                openQuickJumpSheet();
            }, 420);
        }, { passive: true });

        el.addEventListener('pointermove', (e) => {
            if (!timer) return;
            if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
                cancel();
            }
        }, { passive: true });

        ['pointerup', 'pointercancel', 'pointerleave'].forEach((evt) => {
            el.addEventListener(evt, cancel, { passive: true });
        });

        el.addEventListener('click', (e) => {
            if (triggered) {
                e.preventDefault();
                e.stopPropagation();
                triggered = false;
            }
        }, true);
    }

    function wireQuickJumpTargets() {
        const uniNav = document.getElementById(UNI_NAV_ID);
        if (uniNav) {
            bindLongPressQuickJump(uniNav);
        }
    }

    wireQuickJumpTargets();
    bindUniNavScrollCollapse();
    syncPerfModeAttr();
    syncUniNavBar();
    if (app.ui?.isMobile) {
        app.renderMobileNav?.();
    }

    // Mobile keyboard layout sync (pure adjustResize + focusin/focusout; native WebView handles caret scroll)
    (function bindMobileKeyboardLayout() {
        let baseHeight = Math.max(window.innerHeight || 0, window.visualViewport?.height || 0);
        let nativeKbOpen = false;

        const isEditableFocused = () => {
            const el = document.activeElement;
            if (!el) return false;
            return el.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]');
        };

        const updateKeyboardState = () => {
            const isMob = Boolean(app.ui?.isMobile || window.innerWidth <= 1024);
            if (!isMob) {
                document.body.classList.remove('keyboard-open');
                return;
            }
            const vv = window.visualViewport;
            const curH = vv ? vv.height : window.innerHeight;
            if (!isEditableFocused() && curH > baseHeight) {
                baseHeight = curH;
            }
            const heightDrop = Math.max(0, baseHeight - curH);
            const kbOpen = nativeKbOpen || (isEditableFocused() && heightDrop > 110);
            document.body.classList.toggle('keyboard-open', kbOpen);
        };

        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', updateKeyboardState);
        }
        window.addEventListener('resize', updateKeyboardState);
        document.addEventListener('focusin', () => setTimeout(updateKeyboardState, 40));
        document.addEventListener('focusout', () => setTimeout(updateKeyboardState, 120));

        const kbPlugin = window.Capacitor?.Plugins?.Keyboard;
        if (kbPlugin?.addListener) {
            try {
                kbPlugin.addListener('keyboardWillShow', () => { nativeKbOpen = true; updateKeyboardState(); });
                kbPlugin.addListener('keyboardDidShow', () => { nativeKbOpen = true; updateKeyboardState(); });
                kbPlugin.addListener('keyboardWillHide', () => { nativeKbOpen = false; updateKeyboardState(); });
                kbPlugin.addListener('keyboardDidHide', () => { nativeKbOpen = false; updateKeyboardState(); });
            } catch (_) {}
        }
    })();

    window.addEventListener('storage', (e) => {
        if (e.key === FOLDER_SWITCHER_KEY || e.key === QUICK_JUMP_KEY || e.key === UNI_NAV_KEY || e.key === PERF_NO_ANIM_KEY || e.key === PERF_NO_BLUR_KEY || e.key === PERF_NO_SHADOW_KEY) {
            syncPerfModeAttr();
            syncUniNavBar();
            app.renderMobileNav?.();
        }
    });
    window.addEventListener('message', (e) => {
        if (e.origin === window.location.origin && e.data?.type === 'SET_EXP_MOBILE_NAV') {
            syncPerfModeAttr();
            syncUniNavBar();
            app.renderMobileNav?.();
        }
    });
})();

// ============================================================================
// DONE
// ============================================================================