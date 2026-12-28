/* =====================================================
   LABELS MODULE (HERO FEATURE)
   File: labels.js
   Clean, low-clutter Labels for Folders & Notes.
   - Persists locally per user (notozApp_labels_<uid>,
     notozApp_itemLabels_<uid>) so it works offline & online
     without requiring a Supabase schema change first.
   - Auto-detects if Supabase `notes`/`folders` rows include
     a `labels` jsonb column and syncs automatically when present.
   ===================================================== */

(function () {
    'use strict';

    const MAX_LABELS_PER_ITEM = 2;
    const PALETTE = [
        { id: 'blue', hex: '#0A84FF', name: 'Blue' },
        { id: 'purple', hex: '#BF5AF2', name: 'Purple' },
        { id: 'pink', hex: '#FF375F', name: 'Pink' },
        { id: 'red', hex: '#FF453A', name: 'Red' },
        { id: 'orange', hex: '#FF9F0A', name: 'Orange' },
        { id: 'yellow', hex: '#FFD60A', name: 'Yellow' },
        { id: 'green', hex: '#30D158', name: 'Green' },
        { id: 'teal', hex: '#64D2FF', name: 'Teal' },
    ];

    const state = {
        labels: [],
        assignments: { notes: {}, folders: {} },
        activeFolderFilterLabelId: null,
        activeNoteFilterLabelId: null,
        pickerTarget: null, // { type: 'note'|'folder', id: string }
        selectedColor: PALETTE[0].hex,
        loadedUserId: null,
    };

    function getUserId() {
        if (typeof CURRENT_USER_ID !== 'undefined' && CURRENT_USER_ID) return String(CURRENT_USER_ID);
        return 'anon';
    }

    function labelsStorageKey() {
        return `notozApp_labels_${getUserId()}`;
    }

    function assignmentsStorageKey() {
        return `notozApp_itemLabels_${getUserId()}`;
    }

    function ensureLoaded() {
        const uid = getUserId();
        if (state.loadedUserId === uid) return;
        state.loadedUserId = uid;

        try {
            const rawLabels = localStorage.getItem(labelsStorageKey());
            const parsedLabels = rawLabels ? JSON.parse(rawLabels) : [];
            state.labels = Array.isArray(parsedLabels) ? parsedLabels.filter(l => l && l.id && l.name) : [];
        } catch (_) {
            state.labels = [];
        }

        try {
            const rawMap = localStorage.getItem(assignmentsStorageKey());
            const parsedMap = rawMap ? JSON.parse(rawMap) : {};
            state.assignments = {
                notes: parsedMap?.notes && typeof parsedMap.notes === 'object' ? parsedMap.notes : {},
                folders: parsedMap?.folders && typeof parsedMap.folders === 'object' ? parsedMap.folders : {},
            };
        } catch (_) {
            state.assignments = { notes: {}, folders: {} };
        }

        if (uid !== 'anon' && typeof supabaseClient !== 'undefined' && supabaseClient?.auth?.getUser) {
            supabaseClient.auth.getUser().then(({ data }) => {
                const remote = data?.user?.user_metadata?.notoz_labels;
                if (Array.isArray(remote) && remote.length && getUserId() === uid) {
                    const existingIds = new Set(state.labels.map(l => l.id));
                    let merged = false;
                    remote.forEach((lbl) => {
                        if (lbl && lbl.id && lbl.name && !existingIds.has(lbl.id)) {
                            state.labels.push(lbl);
                            existingIds.add(lbl.id);
                            merged = true;
                        }
                    });
                    if (merged) {
                        persist();
                        refreshAllUI();
                    }
                }
            }).catch(() => {});
        }
    }

    function persist() {
        try {
            localStorage.setItem(labelsStorageKey(), JSON.stringify(state.labels));
            localStorage.setItem(assignmentsStorageKey(), JSON.stringify(state.assignments));
        } catch (err) {
            console.warn('[Labels] Failed to persist:', err);
        }
    }

    function escapeHtml(text) {
        if (typeof Utils !== 'undefined' && typeof Utils.escapeHtml === 'function') {
            return Utils.escapeHtml(text);
        }
        return String(text || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function getMapBucket(type) {
        ensureLoaded();
        return type === 'folder' ? state.assignments.folders : state.assignments.notes;
    }

    function getAllLabels() {
        ensureLoaded();
        return state.labels;
    }

    function getItemLabelIds(type, id) {
        if (!id) return [];
        const bucket = getMapBucket(type);
        const list = bucket[String(id)];
        if (!Array.isArray(list)) return [];
        const validIds = new Set(state.labels.map(l => l.id));
        return list.filter(lid => validIds.has(lid)).slice(0, MAX_LABELS_PER_ITEM);
    }

    function getItemLabels(type, id) {
        const ids = getItemLabelIds(type, id);
        if (!ids.length) return [];
        const byId = new Map(state.labels.map(l => [l.id, l]));
        return ids.map(lid => byId.get(lid)).filter(Boolean);
    }

    function getLabelCount(labelId, scope = 'all') {
        ensureLoaded();
        let count = 0;
        if (scope === 'all' || scope === 'note') {
            Object.values(state.assignments.notes || {}).forEach((ids) => {
                if (Array.isArray(ids) && ids.includes(labelId)) count += 1;
            });
        }
        if (scope === 'all' || scope === 'folder') {
            Object.values(state.assignments.folders || {}).forEach((ids) => {
                if (Array.isArray(ids) && ids.includes(labelId)) count += 1;
            });
        }
        return count;
    }

    function renameLabel(labelId, newName) {
        ensureLoaded();
        const trimmed = String(newName || '').trim().slice(0, 24);
        if (!trimmed) return false;
        const target = state.labels.find(l => l.id === labelId);
        if (!target) return false;
        const duplicate = state.labels.some(l => l.id !== labelId && l.name.toLowerCase() === trimmed.toLowerCase());
        if (duplicate) return false;
        target.name = trimmed;
        persist();
        syncLabelDefinitionsToAuthMetadata();
        refreshAllUI();
        return true;
    }

    function clearTargetLabels(target) {
        if (!target) return;
        ensureLoaded();
        if (target.mode === 'bulk' && Array.isArray(target.ids)) {
            const bucket = getMapBucket('note');
            target.ids.forEach((nid) => {
                delete bucket[String(nid)];
                syncItemLabelsToSupabaseIfSupported('note', nid, []);
            });
        } else if (target.id) {
            const bucket = getMapBucket(target.type);
            delete bucket[String(target.id)];
            syncItemLabelsToSupabaseIfSupported(target.type, target.id, []);
        }
        persist();
        refreshAllUI();
    }

    function syncLabelDefinitionsToAuthMetadata() {
        try {
            if (typeof isOnline === 'function' && !isOnline()) return;
            if (typeof supabaseClient === 'undefined' || !supabaseClient?.auth?.updateUser) return;
            supabaseClient.auth.updateUser({ data: { notoz_labels: state.labels } }).catch(() => {});
        } catch (_) {}
    }

    function createLabel(name, colorHex) {
        ensureLoaded();
        const trimmed = String(name || '').trim().slice(0, 24);
        if (!trimmed) return null;

        const existing = state.labels.find(l => l.name.toLowerCase() === trimmed.toLowerCase());
        if (existing) return existing;

        const label = {
            id: `lbl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            name: trimmed,
            color: colorHex || state.selectedColor || PALETTE[0].hex,
        };
        state.labels.push(label);
        persist();
        syncLabelDefinitionsToAuthMetadata();
        return label;
    }

    function deleteLabel(labelId) {
        ensureLoaded();
        state.labels = state.labels.filter(l => l.id !== labelId);
        ['notes', 'folders'].forEach((bucketName) => {
            const bucket = state.assignments[bucketName];
            Object.keys(bucket).forEach((itemId) => {
                bucket[itemId] = (bucket[itemId] || []).filter(id => id !== labelId);
                if (!bucket[itemId].length) delete bucket[itemId];
            });
        });
        if (state.activeFolderFilterLabelId === labelId) {
            state.activeFolderFilterLabelId = null;
        }
        if (state.activeNoteFilterLabelId === labelId) {
            state.activeNoteFilterLabelId = null;
        }
        persist();
        syncLabelDefinitionsToAuthMetadata();
        refreshAllUI();
    }

    async function syncItemLabelsToSupabaseIfSupported(type, id, labelIds) {
        try {
            if (typeof isOnline === 'function' && !isOnline()) return;
            if (typeof supabaseClient === 'undefined' || typeof CURRENT_USER_ID === 'undefined') return;
            if (typeof app === 'undefined') return;

            const list = type === 'folder' ? app.folders : app.notes;
            const item = (list || []).find(entry => String(entry.id) === String(id));
            if (!item || !Object.prototype.hasOwnProperty.call(item, 'labels')) return;

            item.labels = [...labelIds];
            const table = type === 'folder'
                ? (typeof FOLDERS_TABLE !== 'undefined' ? FOLDERS_TABLE : 'folders')
                : (typeof NOTES_TABLE !== 'undefined' ? NOTES_TABLE : 'notes');

            await supabaseClient
                .from(table)
                .update({ labels: item.labels })
                .eq('id', id)
                .eq('user_id', CURRENT_USER_ID);
        } catch (err) {
            console.warn('[Labels] Optional Supabase sync skipped:', err);
        }
    }

    function hydrateFromServerRows(type, rows) {
        if (!Array.isArray(rows) || !rows.length) return;
        if (!Object.prototype.hasOwnProperty.call(rows[0], 'labels')) return;
        ensureLoaded();
        const bucket = getMapBucket(type);
        let changed = false;
        rows.forEach((row) => {
            if (Array.isArray(row.labels)) {
                const normalized = row.labels.filter(Boolean).map(String);
                if (normalized.length) {
                    bucket[String(row.id)] = normalized;
                } else {
                    delete bucket[String(row.id)];
                }
                changed = true;
            }
        });
        if (changed) persist();
    }

    function toggleItemLabel(type, id, labelId) {
        ensureLoaded();
        const key = String(id);
        const bucket = getMapBucket(type);
        const current = Array.isArray(bucket[key]) ? [...bucket[key]].slice(0, MAX_LABELS_PER_ITEM) : [];
        const idx = current.indexOf(labelId);
        if (idx >= 0) {
            current.splice(idx, 1);
        } else {
            if (current.length >= MAX_LABELS_PER_ITEM) {
                return false;
            }
            current.push(labelId);
        }
        if (current.length) {
            bucket[key] = current;
        } else {
            delete bucket[key];
        }
        persist();
        syncItemLabelsToSupabaseIfSupported(type, id, current);
        refreshAllUI();
        return true;
    }

    function setFilterLabel(labelId, scope = 'note') {
        ensureLoaded();
        if (scope === 'folder') {
            state.activeFolderFilterLabelId = state.activeFolderFilterLabelId === labelId ? null : labelId;
        } else {
            state.activeNoteFilterLabelId = state.activeNoteFilterLabelId === labelId ? null : labelId;
        }
        refreshAllUI();
    }

    function getActiveFilterLabelId(scope = 'note') {
        ensureLoaded();
        return scope === 'folder' ? state.activeFolderFilterLabelId : state.activeNoteFilterLabelId;
    }

    function renderItemChipsHtml(type, id, maxVisible = 2) {
        const labels = getItemLabels(type, id);
        if (!labels.length) return '';

        const scope = type === 'folder' ? 'folder' : 'note';
        const visible = labels.slice(0, maxVisible);
        const extra = labels.length - visible.length;
        const chips = visible.map(lbl => (
            `<button type="button" class="label-chip" style="--label-color:${escapeHtml(lbl.color)}" title="Filter by ${escapeHtml(lbl.name)}" onclick="event.stopPropagation(); window.NotozLabels?.setFilterLabel('${escapeHtml(lbl.id)}', '${scope}')">` +
                `<span class="label-dot"></span>` +
                `<span class="label-text">${escapeHtml(lbl.name)}</span>` +
            `</button>`
        )).join('');
        const overflow = extra > 0 ? `<span class="label-chip label-chip-more">+${extra}</span>` : '';
        return `<div class="${type}-labels-row label-chips-row">${chips}${overflow}</div>`;
    }

    function renderFilterBar(containerId) {
        const bar = document.getElementById(containerId);
        if (!bar) return;

        const scope = containerId === 'foldersLabelFilterBar' ? 'folder' : 'note';
        const scopedLabels = getAllLabels()
            .map(lbl => ({ lbl, cnt: getLabelCount(lbl.id, scope) }))
            .filter(entry => entry.cnt > 0);

        if (!scopedLabels.length) {
            if (scope === 'folder') state.activeFolderFilterLabelId = null;
            else state.activeNoteFilterLabelId = null;
            bar.hidden = true;
            bar.innerHTML = '';
            return;
        }

        bar.hidden = false;
        const activeId = getActiveFilterLabelId(scope);
        const allBtn = `<button type="button" class="label-filter-chip ${!activeId ? 'active' : ''}" data-label-filter="">All</button>`;
        const labelBtns = scopedLabels.map(({ lbl, cnt }) => {
            const isActive = activeId === lbl.id;
            return (
                `<button type="button" class="label-filter-chip ${isActive ? 'active' : ''}" ` +
                `style="--label-color:${escapeHtml(lbl.color)}" data-label-filter="${escapeHtml(lbl.id)}">` +
                    `<span class="label-dot"></span>` +
                    `<span>${escapeHtml(lbl.name)}</span>` +
                    `<span class="label-filter-count">${cnt}</span>` +
                `</button>`
            );
        }).join('');

        bar.innerHTML = allBtn + labelBtns;
        bar.querySelectorAll('.label-filter-chip').forEach((btn) => {
            btn.addEventListener('click', () => {
                const lid = btn.getAttribute('data-label-filter');
                if (!lid) {
                    if (scope === 'folder') state.activeFolderFilterLabelId = null;
                    else state.activeNoteFilterLabelId = null;
                    refreshAllUI();
                } else {
                    setFilterLabel(lid, scope);
                }
            });
        });
    }

    function renderPickerBody() {
        const menu = document.getElementById('labelPickerMenu');
        const body = document.getElementById('labelPickerBody');
        if (!menu || !body || !state.pickerTarget) return;

        const target = state.pickerTarget;
        const isBulk = target.mode === 'bulk' && Array.isArray(target.ids);
        const scope = isBulk ? 'note' : (target.type === 'folder' ? 'folder' : 'note');
        const labels = getAllLabels();
        const assignedCount = isBulk ? 0 : getItemLabelIds(target.type, target.id).length;
        const atLimit = !isBulk && assignedCount >= MAX_LABELS_PER_ITEM;

        let hasAnyAssigned = false;
        const getBulkState = (labelId) => {
            if (!isBulk) {
                const assigned = getItemLabelIds(target.type, target.id).includes(labelId);
                if (assigned) hasAnyAssigned = true;
                return assigned ? 'all' : 'none';
            }
            let hits = 0;
            target.ids.forEach((nid) => {
                if (getItemLabelIds('note', nid).includes(labelId)) hits += 1;
            });
            if (hits > 0) hasAnyAssigned = true;
            if (hits === target.ids.length && hits > 0) return 'all';
            if (hits > 0) return 'some';
            return 'none';
        };

        const listHtml = labels.length
            ? labels.map((lbl) => {
                const st = getBulkState(lbl.id);
                const cnt = getLabelCount(lbl.id, scope);
                const mark = st === 'all' ? '✓' : (st === 'some' ? '–' : '');
                const isBlocked = atLimit && st === 'none';
                return (
                    `<div class="label-picker-item-row">` +
                        `<button type="button" class="btn label-picker-item ${st !== 'none' ? 'is-assigned' : ''} ${isBlocked ? 'is-limit-locked' : ''}" ` +
                            `style="--label-color:${escapeHtml(lbl.color)}" data-toggle-label="${escapeHtml(lbl.id)}" ${isBlocked ? 'aria-disabled="true"' : ''}>` +
                            `<span class="label-dot"></span>` +
                            `<span class="label-picker-name">${escapeHtml(lbl.name)}</span>` +
                            (cnt > 0 ? `<span class="label-picker-count">${cnt}</span>` : '') +
                            `<span class="label-picker-check ${st !== 'none' ? 'is-checked' : ''}">${mark}</span>` +
                        `</button>` +
                        `<button type="button" class="label-rename-btn" title="Rename label" aria-label="Rename ${escapeHtml(lbl.name)}" data-rename-label="${escapeHtml(lbl.id)}">✎</button>` +
                        `<button type="button" class="label-delete-btn" title="Delete label" aria-label="Delete ${escapeHtml(lbl.name)}" data-delete-label="${escapeHtml(lbl.id)}">×</button>` +
                    `</div>`
                );
            }).join('')
            : `<div class="label-picker-empty">No labels yet — create one below</div>`;

        const paletteHtml = PALETTE.map((c) => (
            `<button type="button" class="label-color-swatch ${state.selectedColor === c.hex ? 'selected' : ''}" ` +
            `style="--swatch-color:${c.hex};background:${c.hex}" title="${c.name}" aria-label="${c.name}" data-color="${c.hex}"></button>`
        )).join('');

        const headerTitle = isBulk
            ? `${target.ids.length} Selected`
            : (target.type === 'folder' ? 'Folder Labels' : 'Note Labels');
        const limitBadge = isBulk
            ? `<span class="label-limit-badge">max ${MAX_LABELS_PER_ITEM}</span>`
            : `<span class="label-limit-badge ${atLimit ? 'is-full' : ''}">${assignedCount}/${MAX_LABELS_PER_ITEM}</span>`;
        const limitHint = atLimit
            ? `<div class="label-limit-hint">Max ${MAX_LABELS_PER_ITEM} labels reached — uncheck one to swap</div>`
            : '';

        body.innerHTML = `
            <div class="label-picker-header-row">
                <div class="label-picker-title-group">
                    <div class="label-picker-header">${escapeHtml(headerTitle)}</div>
                    ${limitBadge}
                </div>
                ${hasAnyAssigned ? '<button type="button" class="label-picker-clear" id="clearTargetLabelsBtn">Clear</button>' : ''}
            </div>
            ${limitHint}
            <div class="label-picker-list">${listHtml}</div>
            <div class="label-creator">
                <div class="label-creator-row">
                    <div class="label-creator-input-wrap">
                        <span class="label-dot" id="newLabelColorDot" style="--label-color:${escapeHtml(state.selectedColor)}"></span>
                        <input type="text" id="newLabelInput" class="label-creator-input" placeholder="Create new label…" maxlength="24" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" inputmode="text" enterkeyhint="done">
                    </div>
                    <button type="button" id="createLabelBtn" class="label-creator-add">Add</button>
                </div>
                <div class="label-color-palette">${paletteHtml}</div>
            </div>
        `;

        body.querySelector('#clearTargetLabelsBtn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            clearTargetLabels(target);
            renderPickerBody();
        });

        body.querySelectorAll('[data-toggle-label]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const lid = btn.getAttribute('data-toggle-label');
                if (isBulk) {
                    const allHave = target.ids.every(nid => getItemLabelIds('note', nid).includes(lid));
                    const bucket = getMapBucket('note');
                    target.ids.forEach((nid) => {
                        const key = String(nid);
                        const cur = Array.isArray(bucket[key]) ? [...bucket[key]].slice(0, MAX_LABELS_PER_ITEM) : [];
                        const idx = cur.indexOf(lid);
                        if (allHave && idx >= 0) cur.splice(idx, 1);
                        else if (!allHave && idx < 0 && cur.length < MAX_LABELS_PER_ITEM) cur.push(lid);
                        if (cur.length) bucket[key] = cur;
                        else delete bucket[key];
                        syncItemLabelsToSupabaseIfSupported('note', nid, cur);
                    });
                    persist();
                    refreshAllUI();
                } else {
                    toggleItemLabel(target.type, target.id, lid);
                }
                renderPickerBody();
            });
        });

        body.querySelectorAll('[data-rename-label]').forEach((btn) => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const lid = btn.getAttribute('data-rename-label');
                const existing = state.labels.find(l => l.id === lid);
                if (!existing) return;
                if (typeof AppDialog?.open === 'function') {
                    const nextName = await new Promise((resolve) => {
                        AppDialog.open({
                            title: 'Rename label',
                            message: 'Enter a new label name:',
                            showInput: true,
                            defaultValue: existing.name,
                            placeholder: 'Label name',
                            confirmLabel: 'Rename',
                            trigger: btn,
                            onConfirm: (val) => resolve(val),
                            onCancel: () => resolve(null),
                        });
                    });
                    if (nextName && nextName.trim()) {
                        renameLabel(lid, nextName);
                        renderPickerBody();
                    }
                    return;
                }
                const nextName = window.prompt('Rename label', existing.name);
                if (nextName && nextName.trim()) {
                    renameLabel(lid, nextName);
                    renderPickerBody();
                }
            });
        });

        body.querySelectorAll('[data-delete-label]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                deleteLabel(btn.getAttribute('data-delete-label'));
                renderPickerBody();
            });
        });

        body.querySelectorAll('[data-color]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                state.selectedColor = btn.getAttribute('data-color');
                body.querySelectorAll('[data-color]').forEach(s => s.classList.toggle('selected', s === btn));
                const dot = body.querySelector('#newLabelColorDot');
                if (dot) dot.style.setProperty('--label-color', state.selectedColor);
            });
        });

        const inputWrap = body.querySelector('.label-creator-input-wrap');
        const input = body.querySelector('#newLabelInput');
        const addBtn = body.querySelector('#createLabelBtn');

        ['click', 'touchstart', 'pointerdown'].forEach((evtName) => {
            inputWrap?.addEventListener(evtName, (e) => {
                e.stopPropagation();
                if (evtName === 'click' && e.target !== input) {
                    input?.focus();
                }
            }, evtName !== 'click' ? { passive: true } : false);
            input?.addEventListener(evtName, (e) => {
                e.stopPropagation();
            }, evtName !== 'click' ? { passive: true } : false);
        });

        input?.addEventListener('focus', () => {
            setTimeout(keepPickerAboveKeyboard, 80);
            setTimeout(keepPickerAboveKeyboard, 260);
        });

        const submitNew = (e) => {
            e?.stopPropagation?.();
            const created = createLabel(input?.value, state.selectedColor);
            if (!created) return;
            if (isBulk) {
                const bucket = getMapBucket('note');
                target.ids.forEach((nid) => {
                    const key = String(nid);
                    const cur = Array.isArray(bucket[key]) ? [...bucket[key]] : [];
                    if (!cur.includes(created.id)) cur.push(created.id);
                    bucket[key] = cur;
                    syncItemLabelsToSupabaseIfSupported('note', nid, cur);
                });
                persist();
                refreshAllUI();
            } else {
                toggleItemLabel(target.type, target.id, created.id);
            }
            renderPickerBody();
        };
        addBtn?.addEventListener('click', submitNew);
        input?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.keyCode === 13) {
                e.preventDefault();
                submitNew(e);
            }
        });
    }

    function keepPickerAboveKeyboard() {
        const menu = document.getElementById('labelPickerMenu');
        if (!menu || !menu.classList.contains('open')) return;
        const vv = window.visualViewport;
        const top = vv?.offsetTop || 0;
        const height = vv?.height || window.innerHeight;
        const margin = 10;
        const rect = menu.getBoundingClientRect();
        const maxBottom = top + height - margin;
        if (rect.bottom > maxBottom || rect.top < top + margin) {
            const avail = Math.max(120, height - margin * 2);
            menu.style.maxHeight = `${avail}px`;
            menu.style.overflowY = menu.scrollHeight > avail ? 'auto' : '';
            const nextTop = Math.max(top + margin, maxBottom - Math.min(rect.height, avail));
            menu.style.top = `${Math.round(nextTop)}px`;
        }
    }

    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', keepPickerAboveKeyboard);
    }

    function openBulkPicker(ev, noteIds) {
        ev?.stopPropagation?.();
        const ids = Array.isArray(noteIds) ? noteIds.map(String).filter(Boolean) : [];
        if (!ids.length) return;
        const menu = document.getElementById('labelPickerMenu');
        if (!menu) return;
        const trigger = ev?.currentTarget || ev?.target;
        if (
            menu.classList.contains('open') &&
            state.pickerTarget?.mode === 'bulk' &&
            menu._triggerEl === trigger
        ) {
            app.closeDropdown('labelPickerMenu');
            return;
        }
        state.pickerTarget = { mode: 'bulk', type: 'note', ids };
        renderPickerBody();
        const triggerRect = trigger?.getBoundingClientRect?.();
        const x = triggerRect ? triggerRect.left + triggerRect.width / 2 : window.innerWidth / 2;
        const y = triggerRect ? triggerRect.top : window.innerHeight - 100;
        menu._triggerEl = trigger || null;
        app.positionMenuByDirection(menu, x, y, triggerRect ? triggerRect.top : y);
        void menu.offsetWidth;
        menu.classList.add('open', 'is-open');
        menu.setAttribute('aria-expanded', 'true');
        menu.setAttribute('aria-hidden', 'false');
    }

    function openPicker(ev, type, id) {
        ev?.stopPropagation?.();
        const menu = document.getElementById('labelPickerMenu');
        if (!menu || !id) return;

        const trigger = ev?.currentTarget || ev?.target;
        if (
            menu.classList.contains('open') &&
            state.pickerTarget?.type === type &&
            String(state.pickerTarget?.id) === String(id) &&
            menu._triggerEl === trigger
        ) {
            app.closeDropdown('labelPickerMenu');
            return;
        }

        state.pickerTarget = { type, id: String(id) };
        renderPickerBody();

        const triggerRect = trigger?.getBoundingClientRect?.();
        const x = triggerRect ? triggerRect.left + triggerRect.width / 2
            : (ev?.clientX || ev?.touches?.[0]?.clientX || window.innerWidth / 2);
        const y = triggerRect ? triggerRect.bottom
            : (ev?.clientY || ev?.touches?.[0]?.clientY || 120);

        menu._triggerEl = trigger || null;
        app.positionMenuByDirection(menu, x, y, triggerRect ? triggerRect.top : y);
        void menu.offsetWidth;
        menu.classList.add('open', 'is-open');
        menu.setAttribute('aria-expanded', 'true');
        menu.setAttribute('aria-hidden', 'false');
    }

    function refreshAllUI() {
        renderFilterBar('notesLabelFilterBar');
        renderFilterBar('foldersLabelFilterBar');
        if (typeof app !== 'undefined') {
            app.renderFolders?.();
            app.renderNotesList?.(false);
            app.updateNotesCount?.();
        }
    }

    window.NotozLabels = {
        PALETTE,
        getAllLabels,
        getItemLabels,
        getItemLabelIds,
        createLabel,
        renameLabel,
        deleteLabel,
        toggleItemLabel,
        setFilterLabel,
        getActiveFilterLabelId,
        renderItemChipsHtml,
        renderFilterBar,
        openPicker,
        openBulkPicker,
        hydrateFromServerRows,
        refreshAllUI,
    };
})();
