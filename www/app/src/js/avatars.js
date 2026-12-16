/**
 * Advanced Avatar Generator
 * Supports: Emoji Mode, Initials Mode, Meaningful Presets, Custom Gradients
 */

const AdvancedAvatarGenerator = {
    // Meaningful emoji categories
    emojiCategories: {
    nature: {
        name: 'Nature',
        emojis: [
            '🌿', '🍃', '🌱', '🌵', '🌻', '🌸',
            '🌹', '🌷', '🍀', '🍁', '🌲', '🌴'
        ]
    },

    animals: {
        name: 'Animals',
        emojis: [
            '🐶', '🐱', '🐻', '🐼', '🦊', '🐨',
            '🐰', '🐯', '🦁', '🐸', '🐵', '🐺'
        ]
    },

    celestial: {
        name: 'Celestial',
        emojis: [
            '🌙', '☀️', '⭐', '🌟', '✨', '💫',
            '🌌', '🌈', '🪐', '☄️', '🌠', '🔮'
        ]
    },

    energy: {
        name: 'Energy',
        emojis: [
            '🔥', '⚡', '💥', '🚀', '💎', '🎯',
            '🏆', '👑', '💪', '🦾', '🔋', '🌪️'
        ]
    },

    creativity: {
        name: 'Creative',
        emojis: [
            '🎨', '🖌️', '🎭', '🎬', '🎸', '🎹',
            '🎧', '📷', '🎤', '✏️', '🧩', '🎵'
        ]
    },

    technology: {
        name: 'Tech',
        emojis: [
            '💻', '🖥️', '📱', '⌨️', '🖱️', '🤖',
            '⚙️', '🔧', '🛠️', '💡', '🔌', '💾'
        ]
    },

    learning: {
        name: 'Learning',
        emojis: [
            '📚', '📖', '🧠', '🎓', '🔬', '🔭',
            '💡', '📝', '✍️', '📐', '🧮', '📊'
        ]
    },

    vibes: {
        name: 'Vibes',
        emojis: [
            '😎', '🤓', '🤩', '🥳', '😊', '😌',
            '🤗', '😈', '🫶', '🙌', '✌️', '❤️'
        ]
    },

    lifestyle: {
        name: 'Lifestyle',
        emojis: [
            '☕', '🍕', '🎮', '🏋️', '⚽', '🏀',
            '🎧', '✈️', '🚗', '🏠', '🛹', '🎒'
        ]
    }
},

    // Color palettes for initials/gradients
    colorPalettes: [
    // ☀️ Light-friendly
    { name: 'Coral', start: '#FF8A80', end: '#FFB199' },
    { name: 'Mint', start: '#7DDCC8', end: '#A8E6CF' },
    { name: 'Powder Blue', start: '#82B1FF', end: '#A7D8FF' },
    { name: 'Lavender', start: '#B39DDB', end: '#D1C4E9' },
    { name: 'Peach', start: '#FFB07C', end: '#FFD3A5' },
    // ◐ Universal — Light & Dark
    { name: 'Ocean', start: '#4DB6AC', end: '#64B5F6' },
    { name: 'Rose', start: '#EC7090', end: '#B58CFF' },
    { name: 'Teal', start: '#26A69A', end: '#80CBC4' },
    { name: 'Indigo', start: '#667EEA', end: '#8B9CF6' },
    { name: 'Amber', start: '#F6A65B', end: '#FFD166' },
    // 🌙 Dark-friendly
    { name: 'Midnight', start: '#315C9B', end: '#182848' },
    { name: 'Deep Teal', start: '#167D78', end: '#123F3B' },
    { name: 'Plum', start: '#6B4FA1', end: '#2E1B47' },
    { name: 'Burgundy', start: '#963F58', end: '#401C2A' },
    { name: 'Deep Amber', start: '#B86B32', end: '#4A2A18' }
],

    /**
     * Get all emojis flattened for easy access
     */
    getAllEmojis() {
        const all = [];
        Object.values(this.emojiCategories).forEach(category => {
            all.push(...category.emojis);
        });
        return all;
    },

    /**
     * Get color palette based on user ID (deterministic)
     */
    getColorPaletteForUser(userId) {
        if (!userId) return this.colorPalettes[0];
        const hash = userId.split('').reduce((acc, char) => {
            return acc + char.charCodeAt(0);
        }, 0);
        const index = hash % this.colorPalettes.length;
        return this.colorPalettes[index];
    },

    /**
     * Extract initials from name
     */
    getInitials(name) {
        if (!name || typeof name !== 'string') return 'U';
        const trimmed = name.trim();
        if (!trimmed) return 'U';
        const parts = trimmed.split(/[\s._-]+/).filter(p => p.length > 0);
        if (parts.length === 0) return 'U';
        if (parts.length === 1) {
            return parts[0].slice(0, 2).toUpperCase();
        }
        return (parts[0][0] + parts[1][0]).toUpperCase();
    },

    /**
     * Create SVG avatar with initials - PROPERLY CENTERED
     */
    createInitialsSvg(initials, userId, customGradient = null) {
        const palette = customGradient || this.getColorPaletteForUser(userId);
        const gradId = `grad-${userId}-${Math.random().toString(36).substr(2, 9)}`;
        const svg = `
            <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
                <defs>
                    <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" style="stop-color:${palette.start};stop-opacity:1" />
                        <stop offset="100%" style="stop-color:${palette.end};stop-opacity:1" />
                    </linearGradient>
                </defs>
                <circle cx="100" cy="100" r="100" fill="url(#${gradId})"/>
                <text x="100" y="110" font-size="80" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="white"
                    font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif">
                    ${initials}
                </text>
            </svg>
        `;
        return svg;
    },

    /**
     * Create SVG avatar with emoji - PROPERLY CENTERED with gradient background
     */
    createEmojiSvg(emoji, customGradient = null) {
        const bgGradient = customGradient || { start: '#f0f0f0', end: '#e8e8e8' };
        const gradId = `grad-emoji-${Math.random().toString(36).substr(2, 9)}`;
        const svg = `
            <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
                <defs>
                    <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" style="stop-color:${bgGradient.start};stop-opacity:1" />
                        <stop offset="100%" style="stop-color:${bgGradient.end};stop-opacity:1" />
                    </linearGradient>
                </defs>
                <circle cx="100" cy="100" r="100" fill="url(#${gradId})"/>
                <text x="100" y="105" font-size="100" text-anchor="middle" dominant-baseline="middle">
                    ${emoji}
                </text>
            </svg>
        `;
        return svg;
    },

    /**
     * Get base64 data URL for avatar
     */
    getAvatarBase64(initials, userId, emoji = null, customGradient = null) {
        const svg = emoji 
            ? this.createEmojiSvg(emoji, customGradient)
            : this.createInitialsSvg(initials, userId, customGradient);
        const base64 = btoa(unescape(encodeURIComponent(svg)));
        return `data:image/svg+xml;base64,${base64}`;
    },

    /**
     * Update an HTML element with avatar
     */
    updateAvatarElement(element, initials, userId, emoji = null, customGradient = null) {
        if (!element) return;
        const base64Url = this.getAvatarBase64(initials, userId, emoji, customGradient);
        if (element.tagName === 'IMG') {
            element.src = base64Url;
            element.alt = emoji || initials;
        } else {
            element.style.backgroundImage = `url('${base64Url}')`;
            element.style.backgroundSize = 'cover';
            element.style.backgroundPosition = 'center';
        }
    },

    /**
     * Create gradient picker HTML
     */
    createGradientPickerHTML() {
        let html = '<div class="gradient-picker">';
        
        this.colorPalettes.forEach((palette, index) => {
            html += `
                <button type="button" 
                    class="gradient-btn" 
                    onclick="window.AdvancedAvatarGenerator.selectGradient(${index})"
                    title="${palette.name}"
                    style="background: linear-gradient(135deg, ${palette.start}, ${palette.end});">
                    <span class="gradient-name">${palette.name}</span>
                </button>
            `;
        });
        
        html += '</div>';
        return html;
    },

    /**
     * Open gradient picker modal
     */
    openGradientPicker(onSelect) {
        const modal = document.createElement('div');
        modal.id = 'gradientPickerModal';
        modal.className = 'gradient-picker-modal';
        modal.innerHTML = `
            <div class="gradient-picker-overlay">
                <div class="gradient-picker-content">
                    <div class="gradient-picker-header">
                        <h2>Choose Avatar Gradient</h2>
                        <button type="button" class="gradient-picker-close" onclick="window.AdvancedAvatarGenerator.closeGradientPickerModal()">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
                        </button>
                    </div>
                    ${this.createGradientPickerHTML()}
                </div>
            </div>
        `;
        
        // Store callback name for later use
        modal.dataset.onSelect = onSelect;
        
        // Close on backdrop click
        modal.addEventListener('click', (e) => {
            if (e.target.id === 'gradientPickerModal' || e.target.classList.contains('gradient-picker-overlay')) {
                AvatarPickerDialog.closeGradientPicker();
            }
        });
        
        document.body.appendChild(modal);
        
        // Trigger animation
        const content = modal.querySelector('.gradient-picker-content');
        if (content) {
            AvatarPickerDialog.animatePickerOpen(content);
        }
    },

    /**
     * Close gradient picker modal (for button click)
     */
    closeGradientPickerModal() {
        AvatarPickerDialog.closeGradientPicker();
    },
    selectGradient(index) {
        const modal = document.getElementById('gradientPickerModal');
        if (modal) {
            AvatarPickerDialog.closeGradientPicker();
        }
        // Dispatch custom event that profile page can listen to
        window.dispatchEvent(new CustomEvent('gradientSelected', { detail: { index, gradient: this.colorPalettes[index] } }));
    },

    /**
     * Create emoji picker HTML
     */
    createEmojiPickerHTML() {
        let html = '<div class="emoji-picker">';
        
        Object.entries(this.emojiCategories).forEach(([key, category]) => {
            html += `
                <div class="emoji-category">
                    <h4>${category.name}</h4>
                    <div class="emoji-grid">
            `;
            
            category.emojis.forEach(emoji => {
                html += `
                    <button type="button" class="emoji-btn" onclick="window.AdvancedAvatarGenerator.selectEmoji('${emoji}')">
                        ${emoji}
                    </button>
                `;
            });
            
            html += `
                    </div>
                </div>
            `;
        });
        
        html += '</div>';
        return html;
    },

    /**
     * Open emoji picker modal
     */
    openEmojiPicker(onSelect) {
        const modal = document.createElement('div');
        modal.id = 'emojiPickerModal';
        modal.className = 'emoji-picker-modal';
        modal.innerHTML = `
            <div class="emoji-picker-overlay">
                <div class="emoji-picker-content">
                    <div class="emoji-picker-header">
                        <h2>Choose Avatar Emoji</h2>
                        <button type="button" class="emoji-picker-close" onclick="window.AdvancedAvatarGenerator.closeEmojiPicker()">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
                        </button>
                    </div>
                    ${this.createEmojiPickerHTML()}
                </div>
            </div>
        `;
        
        // Store callback name for later use
        modal.dataset.onSelect = onSelect;
        
        // Close on backdrop click
        modal.addEventListener('click', (e) => {
            if (e.target.id === 'emojiPickerModal' || e.target.classList.contains('emoji-picker-overlay')) {
                this.closeEmojiPicker();
            }
        });
        
        document.body.appendChild(modal);
        
        // Trigger animation
        const content = modal.querySelector('.emoji-picker-content');
        if (content) {
            AvatarPickerDialog.animatePickerOpen(content);
        }
    },

    /**
     * Close emoji picker with animation
     */
    closeEmojiPicker() {
        const modal = document.getElementById('emojiPickerModal');
        if (modal) {
            AvatarPickerDialog.closeEmojiPicker();
        }
    },

    /**
     * Select emoji (called from picker)
     */
    selectEmoji(emoji) {
        const modal = document.getElementById('emojiPickerModal');
        if (modal) {
            AvatarPickerDialog.closeEmojiPicker();
        }
        // Dispatch custom event that profile page can listen to
        window.dispatchEvent(new CustomEvent('emojiSelected', { detail: { emoji } }));
    }
};

// Avatar Picker Dialog Controller (for smooth animations)
const AvatarPickerDialog = {
    activeAnimation: null,

    cancelActiveAnimation(element) {
        if (!element) return;
        const animations = element.getAnimations ? element.getAnimations() : [];
        animations.forEach((animation) => {
            try {
                animation.cancel();
            } catch (error) {
                // Ignore cancel errors
            }
        });
        this.activeAnimation = null;
    },

    isNoAnim() {
        return (
            document.documentElement.getAttribute('data-perf-no-animations') === 'true' ||
            Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        );
    },

    playAnimation(element, keyframes, duration, easing) {
        if (!element) return;
        this.cancelActiveAnimation(element);

        if (this.isNoAnim()) {
            element.style.willChange = 'auto';
            const last = keyframes && keyframes.length ? keyframes[keyframes.length - 1] : null;
            if (last?.opacity !== undefined) element.style.opacity = last.opacity;
            if (last?.transform !== undefined) element.style.transform = last.transform;
            return;
        }

        element.style.willChange = 'transform, opacity';

        const animation = element.animate(keyframes, {
            duration,
            easing,
            fill: 'forwards'
        });

        this.activeAnimation = animation;

        animation.onfinish = () => {
            element.style.willChange = 'auto';
            this.activeAnimation = null;
        };
        animation.oncancel = () => {
            element.style.willChange = 'auto';
            this.activeAnimation = null;
        };
    },

    animatePickerOpen(content) {
        if (!content) return;
        if (this.isNoAnim()) {
            content.style.opacity = '1';
            content.style.transform = 'none';
            return;
        }
        content.style.opacity = '0';
        content.style.transform = 'scale(0.85) translateY(20px)';
        
        requestAnimationFrame(() => {
            this.playAnimation(content, [
                { opacity: '0', transform: 'scale(0.85) translateY(20px)' },
                { opacity: '1', transform: 'scale(1) translateY(0)' }
            ], 300, 'cubic-bezier(.22, 1.12, .28, 1)');
        });
    },

    closePicker(modalId, contentSelector) {
        const modal = document.getElementById(modalId);
        if (!modal) return;

        const content = modal.querySelector(contentSelector);
        if (content && !this.isNoAnim()) {
            this.playAnimation(content, [
                { opacity: '1', transform: 'scale(1) translateY(0)' },
                { opacity: '0', transform: 'scale(0.85) translateY(20px)' }
            ], 250, 'cubic-bezier(.22, 1.12, .28, 1)');

            setTimeout(() => {
                modal.remove();
            }, 250);
        } else {
            modal.remove();
        }
    },

    closeGradientPicker() {
        this.closePicker('gradientPickerModal', '.gradient-picker-content');
    },

    closeEmojiPicker() {
        this.closePicker('emojiPickerModal', '.emoji-picker-content');
    }
};

// Plain IndexedDB store for custom Photo & Notoz Memoji avatars (local-first; Supabase cloud sync layer can plug in later)
const NotozAvatarStore = {
    DB_NAME: 'notoz_avatars',
    STORE_NAME: 'avatars',
    PING_KEY: 'notoz_avatar_updated_at',
    DEV_MODE_KEY: 'notozApp_developer_mode',
    EXP_FLAG_KEY: 'notozApp_exp_avatars_enabled',
    _dbPromise: null,
    _channel: null,

    isExperimentalEnabled() {
        try {
            return (
                localStorage.getItem(this.DEV_MODE_KEY) === 'true' &&
                localStorage.getItem(this.EXP_FLAG_KEY) === 'true'
            );
        } catch {
            return false;
        }
    },

    open() {
        if (this._dbPromise) return this._dbPromise;
        this._dbPromise = new Promise((resolve, reject) => {
            if (typeof indexedDB === 'undefined') {
                reject(new Error('IndexedDB is unavailable'));
                return;
            }
            const req = indexedDB.open(this.DB_NAME, 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(this.STORE_NAME)) {
                    db.createObjectStore(this.STORE_NAME, { keyPath: 'id' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => {
                this._dbPromise = null;
                reject(req.error);
            };
        });
        return this._dbPromise;
    },

    async _getById(id) {
        const db = await this.open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE_NAME, 'readonly');
            const req = tx.objectStore(this.STORE_NAME).get(id);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => reject(req.error);
        });
    },

    async get(userId) {
        try {
            const key = userId ? String(userId) : 'active';
            const rec = await this._getById(key);
            if (rec) return rec;
            return key !== 'active' ? await this._getById('active') : null;
        } catch (err) {
            console.warn('[NotozAvatarStore] Read failed:', err);
            return null;
        }
    },

    async save(userId, patch = {}) {
        const key = userId ? String(userId) : 'active';
        const existing = (await this.get(key)) || {
            id: key,
            userId: key,
            mode: 'initials',
            photoDataUri: null,
            memojiSvg: null,
            memojiDataUri: null,
            memojiMeta: null
        };
        const record = {
            ...existing,
            ...patch,
            id: key,
            userId: key,
            updatedAt: Date.now()
        };
        const db = await this.open();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE_NAME, 'readwrite');
            const store = tx.objectStore(this.STORE_NAME);
            store.put(record);
            if (key !== 'active') {
                store.put({ ...record, id: 'active' });
            }
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
        });
        this.broadcast(record);
        return record;
    },

    getActiveDataUri(record, modeOverride = null) {
        if (!record || !this.isExperimentalEnabled()) return null;
        const mode = modeOverride || record.mode;
        if (mode === 'memoji') return record.memojiDataUri || null;
        if (mode === 'photo') return record.photoDataUri || null;
        return null;
    },

    svgToDataUri(svg) {
        if (!svg) return null;
        const b64 = btoa(unescape(encodeURIComponent(svg)));
        return `data:image/svg+xml;base64,${b64}`;
    },

    processPhotoFile(file, size = 256) {
        return new Promise((resolve, reject) => {
            if (!file) {
                reject(new Error('No photo selected'));
                return;
            }
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = size;
                    canvas.height = size;
                    const ctx = canvas.getContext('2d');
                    const side = Math.min(img.naturalWidth, img.naturalHeight);
                    const sx = (img.naturalWidth - side) / 2;
                    const sy = (img.naturalHeight - side) / 2;
                    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
                    let dataUri = canvas.toDataURL('image/webp', 0.86);
                    if (!dataUri.startsWith('data:image/webp')) {
                        dataUri = canvas.toDataURL('image/jpeg', 0.86);
                    }
                    URL.revokeObjectURL(url);
                    resolve(dataUri);
                } catch (err) {
                    URL.revokeObjectURL(url);
                    reject(err);
                }
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('Could not decode selected image'));
            };
            img.src = url;
        });
    },

    broadcast(record) {
        try {
            localStorage.setItem(this.PING_KEY, String(Date.now()));
        } catch {}
        try {
            if (!this._channel && typeof BroadcastChannel !== 'undefined') {
                this._channel = new BroadcastChannel('notoz_avatars');
            }
            this._channel?.postMessage({ type: 'NOTOZ_AVATAR_UPDATED', record });
        } catch {}
        try {
            if (window.parent && window.parent !== window) {
                window.parent.postMessage(
                    { type: 'NOTOZ_AVATAR_UPDATED', record },
                    window.location.origin
                );
            }
        } catch {}
    },

    applyCustomAvatar(element, dataUri, spanToHide = null, altText = 'Avatar') {
        if (!element || !dataUri) return false;
        if (element.tagName === 'IMG') {
            element.src = dataUri;
            element.alt = altText;
        } else {
            element.style.backgroundImage = `url("${dataUri}")`;
            element.style.backgroundSize = 'cover';
            element.style.backgroundPosition = 'center';
            element.style.backgroundRepeat = 'no-repeat';
        }
        if (spanToHide) {
            spanToHide.style.display = 'none';
        }
        return true;
    },

    clearCustomAvatar(element, spanToShow = null) {
        if (!element) return;
        if (element.tagName !== 'IMG') {
            element.style.backgroundImage = '';
            element.style.backgroundSize = '';
            element.style.backgroundPosition = '';
            element.style.backgroundRepeat = '';
        }
        if (spanToShow) {
            spanToShow.style.display = '';
        }
    }
};

// Export for use
if (typeof window !== 'undefined') {
    window.AdvancedAvatarGenerator = AdvancedAvatarGenerator;
    window.AvatarPickerDialog = AvatarPickerDialog;
    window.NotozAvatarStore = NotozAvatarStore;
}