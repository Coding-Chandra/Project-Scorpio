(function(){"use strict";if(window.self!==window.top)return;const N="notozApp_onscreen_toolkit",b="notozQaToolkitFab",p="notozQaToolkitPanel",W="notozQaToolkitStyles";let k="nav",M=null,E=0,C=performance.now(),U="--",A=!1,F=!1,T=null;const O=()=>/\/settings\.html$/i.test(window.location.pathname);function G(){try{return localStorage.getItem(N)==="true"}catch{return!1}}function J(){if(document.getElementById(W))return;const o=document.createElement("style");o.id=W,o.textContent=`
            #${b} {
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
            #${b}:hover { transform: scale(1.04); }
            #${b}:active { cursor: grabbing; transform: scale(0.94); }
            #${p} {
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
            #${p}::before {
                content: '';
                position: absolute;
                inset: -30%;
                pointer-events: none;
                background: radial-gradient(circle at var(--qa-lx, 50%) var(--qa-ly, 25%), rgba(255, 255, 255, 0.14), transparent 55%);
                transition: opacity 0.2s ease;
                z-index: 0;
            }
            #${p} > * {
                position: relative;
                z-index: 1;
            }
            #${p}.open {
                opacity: 1;
                pointer-events: auto;
            }
            #${p}.qa-dragged {
                transform: none;
            }
            #${p}.qa-mini {
                width: calc(100vw - 16px);
                max-width: 440px;
                max-height: none;
                border-radius: 16px;
            }
            #${p}.qa-mini .qa-tabs,
            #${p}.qa-mini .qa-status {
                display: none;
            }
            #${p}.qa-mini .qa-body {
                display: flex;
                flex-wrap: nowrap;
                overflow-x: auto;
                overflow-y: hidden;
                gap: 6px;
                padding: 7px 9px;
                scrollbar-width: none;
            }
            #${p}.qa-mini .qa-body::-webkit-scrollbar { display: none; }
            #${p}.qa-mini .qa-btn {
                flex: 0 0 auto;
                padding: 6px 10px;
            }
            #${p}.qa-mini .qa-stat-box,
            #${p}.qa-mini .qa-input,
            #${p}.qa-mini .qa-ls-list {
                display: none;
            }
            #${p}[hidden], #${b}[hidden] { display: none; }

            /* MD3E theme alignment */
            html[data-ui="md3e"] #${b},
            html[data-ui="md3e"] #${p} {
                background: color-mix(in srgb, rgb(var(--md-seed, 103, 80, 164)) 14%, var(--bg-secondary, #1c1b1f));
                border-color: color-mix(in srgb, rgb(var(--md-seed, 103, 80, 164)) 28%, transparent);
                font-family: "Google Sans", "Inter", system-ui, sans-serif;
            }
            html[data-ui="md3e"] #${p} { border-radius: 28px; }

            /* Nothing OS theme alignment */
            html[data-ui="nothing"] #${b},
            html[data-ui="nothing"] #${p} {
                border-style: dashed;
                border-color: var(--sep, rgba(128, 128, 128, 0.35));
            }
            html[data-ui="nothing"] .qa-head {
                font-family: "NType82", "Space Mono", ui-monospace, monospace;
                letter-spacing: 0.04em;
            }

            /* Glisse iOS alignment */
            html[data-ui="ios"][data-ios-glisse="true"] #${b},
            html[data-ui="ios"][data-ios-glisse="true"] #${p} {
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
        `,document.head.appendChild(o)}function q(o,n=!1){const t=!(n?localStorage.getItem(o)!=="false":localStorage.getItem(o)==="true");return localStorage.setItem(o,String(t)),window.dispatchEvent(new StorageEvent("storage",{key:o,newValue:String(t)})),t}function h(o,n=!1){const e=localStorage.getItem(o);return n?e!=="false":e==="true"}function a(o){const n=document.querySelector(`#${p} .qa-status`);n&&(n.textContent=o)}function z(){window.GlisseIOS?.sync?.(),window.app?.syncUniNavBar?.(),window.syncThemeToFrames?.(),window.refreshDeveloperTools?.()}function Q(){const o=document.querySelector(`#${p} .qa-body`),n=document.querySelector(`#${p} .qa-meta`);if(!o)return;if(n){const t=document.documentElement.getAttribute("data-ui")||"ios",r=document.documentElement.getAttribute("data-theme")||"dark";n.textContent=`${t}/${r} \xB7 ${U} fps \xB7 ${window.innerWidth}\xD7${window.innerHeight}`}const e=(t,r,i={})=>{const s=document.createElement("button");s.type="button",s.className=`qa-btn${i.active?" on":""}${i.warn?" warn":""}${i.span2?" qa-span-2":""}`,s.textContent=t,s.addEventListener("click",()=>{r(),Q()}),o.appendChild(s)};if(o.innerHTML="",k==="nav")O()?(e("Back to Main App",()=>{window.location.href="./index.html"}),e("Open User Guide",()=>{window.openPortal?window.openPortal("./src/pages/guide.html"):window.location.href="./src/pages/guide.html"}),e("Sec: Navigation",()=>{window.openMobileSettingsPage?.("navigation"),window.openDesktopSettingsSection?.("navigation"),a("Opened Navigation & Motion")}),e("Sec: Accessibility",()=>{window.openMobileSettingsPage?.("accessibility"),window.openDesktopSettingsSection?.("accessibility"),a("Opened Accessibility")}),e("Sec: Dev Tools",()=>{window.openMobileSettingsPage?.("developer-options"),window.openDesktopSettingsSection?.("developer-options"),a("Opened Dev Tools")}),e("Sec: Appearance",()=>{window.openPortal?window.openPortal("./src/pages/theme.html"):window.location.href="./src/pages/theme.html"})):(e("View: Folders",()=>{window.app?.goToMobileView?.("folders"),a("Switched to Folders")}),e("View: Notes",()=>{window.app?.goToMobileView?.("notes"),a("Switched to Notes")}),e("View: Editor",()=>{window.app?.goToMobileView?.("editor"),a("Switched to Editor")}),e("Open Settings",()=>{window.navigateToSettings?window.navigateToSettings():window.location.href="./settings.html"}),e("Open User Guide",()=>{window.location.href="./src/pages/guide.html"}),e("New Note",()=>{window.app?.createNewNote?.(),a("Created new note")}),e("New Folder",()=>{window.app?.createNewFolder?.(),a("Opened New Folder flow")}),e("Toggle Multi-Select",()=>{window.app?.toggleMultiSelect?.(),a("Toggled Multi-Select")}),e("Toggle Uni Collapse",()=>{document.body.classList.toggle("exp-uni-nav-collapsed"),a("Toggled Uni Nav collapsed state")})),e(`Uni Nav: ${h("notozApp_exp_uni_nav",!0)?"ON":"OFF"}`,()=>{const t=q("notozApp_exp_uni_nav",!0);window.app?.syncUniNavBar?.(),a(`Uni Nav ${t?"ON":"OFF"}`)},{active:h("notozApp_exp_uni_nav",!0)}),e(`Quick Folder: ${h("notozApp_exp_folder_switcher")?"ON":"OFF"}`,()=>{const t=q("notozApp_exp_folder_switcher");a(`Quick Folder ${t?"ON":"OFF"}`)},{active:h("notozApp_exp_folder_switcher")}),e(`Quick-Jump: ${h("notozApp_exp_quick_jump")?"ON":"OFF"}`,()=>{const t=q("notozApp_exp_quick_jump");a(`Quick-Jump ${t?"ON":"OFF"}`)},{active:h("notozApp_exp_quick_jump")});else if(k==="theme"){const t=document.documentElement.getAttribute("data-ui")||"ios",r=document.documentElement.getAttribute("data-theme")||"dark",i=document.documentElement.getAttribute("data-ios-glisse")==="true";["ios","md3e","nothing"].forEach(s=>{e(`UI: ${s.toUpperCase()}`,()=>{localStorage.setItem("ui-theme",s),document.documentElement.setAttribute("data-ui",s),z(),a(`UI -> ${s}`)},{active:t===s})}),e(`Mode: ${r.toUpperCase()}`,()=>{const s=r==="dark"?"light":"dark";localStorage.setItem("notozApp_theme",s),document.documentElement.setAttribute("data-theme",s),z(),a(`Theme -> ${s}`)},{active:r==="dark"}),e(`Glisse: ${i?"ON":"OFF"}`,()=>{const s=i?"og":"glisse";localStorage.setItem("notozApp_lg_engine",s),localStorage.setItem("notozApp_glisse_ios_enabled","true"),z(),a(`Glass engine -> ${s}`)},{active:i}),e(`Readability: ${h("notozApp_glisse_readability_enabled")?"ON":"OFF"}`,()=>{const s=q("notozApp_glisse_readability_enabled");z(),a(`Glisse Readability ${s?"ON":"OFF"}`)},{active:h("notozApp_glisse_readability_enabled")}),e("Open Theme Page",()=>{O()&&window.openPortal?window.openPortal("./src/pages/theme.html"):window.location.href="./src/pages/theme.html"}),e("Open Wallpapers",()=>{O()&&window.openPortal?window.openPortal("./src/pages/wallpaper.html"):window.location.href="./src/pages/wallpaper.html"})}else if(k==="popups")O()?(e("OTA Changelog Modal",()=>{window.showOtaChangelogModal?.(),a("Opened OTA Changelog")}),e("Check Updates",()=>{window.openMobileSettingsPage?.("updates"),window.openDesktopSettingsSection?.("updates"),a("Opened Updates section")}),e("Test Notification",()=>{window.showNotification?.("QA Toolkit","Settings notification test","info"),a("Triggered Settings notification")}),e("Refresh Dev Tools",()=>{window.refreshDeveloperTools?.(),a("Refreshed Dev Tools")})):(e("Update Pop-up",()=>{window.NotozUpdatePrompt?.preview?.({isStale:!1,remoteVer:"2.7.17"}),a("Opened Update Available pop-up")}),e("Stale Build Pop-up",()=>{window.NotozUpdatePrompt?.preview?.({isStale:!0,staleDays:36,remoteVer:null}),a("Opened Build Stale pop-up")},{warn:!0}),e("Alert Dialog",()=>{window.AppDialog?.open?.({title:"QA Alert",message:"Testing standard alert dialog styling & contrast.",showCancel:!1,confirmText:"OK"}),a("Opened Alert dialog")}),e("Confirm Dialog",()=>{window.AppDialog?.open?.({title:"QA Confirm",message:"Confirm action layout & button wrapping test.",confirmText:"Confirm",cancelText:"Cancel"}),a("Opened Confirm dialog")}),e("Prompt Dialog",()=>{window.AppDialog?.open?.({title:"QA Prompt",message:"Enter sample folder or note name:",showInput:!0,defaultValue:"Test Input",confirmText:"Save"}),a("Opened Prompt dialog")}),e("Profile Sheet",()=>{window.app?.openUniAccountSheet?window.app.openUniAccountSheet():document.querySelector('#notozUniNavBar [data-uni-action="account"]')?.click(),a("Opened Profile sheet")}),e("Quick-Jump Sheet",()=>{window.app?.openQuickJumpSheet?.(),a("Opened Quick-Jump sheet")}),e("Folder Picker",()=>{window.app?.openFolderSwitcherSheet?window.app.openFolderSwitcherSheet():document.querySelector(".mobile-nav-title, #mobileFolderTitleBtn")?.click(),a("Opened Folder picker")}),e("Account Dropdown",()=>{document.getElementById("accountBtn")&&window.app?.toggleDropdown?.(new MouseEvent("click"),"accountDropdown","accountBtn"),a("Toggled Account dropdown")}),e("Share Dropdown",()=>{const t=document.getElementById("shareBtn")||document.getElementById("mobileShareBtn");window.app?.toggleShareDropdownFromMobile?window.app.toggleShareDropdownFromMobile({currentTarget:t,stopPropagation(){}}):window.app?.toggleShareDropdown&&window.app.toggleShareDropdown({currentTarget:t,stopPropagation(){}}),a("Toggled Share dropdown")}),e("Image Source Sheet",()=>{window.app?.openImageSourceSheet?window.app.openImageSourceSheet():document.getElementById("imageSourceActionSheet")?.classList.add("active"),a("Opened Image Source sheet")}),e("Locked Folder PIN",()=>{window.LockedFolderUI?.askPin?window.LockedFolderUI.askPin({title:"QA PIN Test",subtitle:"Testing Locked Folder PIN keypad"}):window.LockedFolder?.promptUnlock?.(),a("Opened Locked Folder PIN")}),e("Test Toast",()=>{window.showToast?.("QA Toolkit: Toast z-index & Uni Nav check"),a("Triggered Toast")}),e("Image Action Toast",()=>{const t=document.getElementById("imageActionToast"),r=document.getElementById("imageActionToastMessage");t&&r&&(r.textContent="QA: Image action toast check",t.hidden=!1,t.setAttribute("aria-hidden","false"),setTimeout(()=>{t.hidden=!0,t.setAttribute("aria-hidden","true")},2200)),a("Triggered Image Action Toast")}));else if(k==="perf")e(`Reduce Anim: ${h("notozApp_perf_no_anim")?"ON":"OFF"}`,()=>{const t=q("notozApp_perf_no_anim");a(`Reduce Animations ${t?"ON":"OFF"}`)},{active:h("notozApp_perf_no_anim")}),e(`Disable Blur: ${h("notozApp_perf_no_blur")?"ON":"OFF"}`,()=>{const t=q("notozApp_perf_no_blur");a(`Disable Blur ${t?"ON":"OFF"}`)},{active:h("notozApp_perf_no_blur")}),e(`Disable Shadows: ${h("notozApp_perf_no_shadow")?"ON":"OFF"}`,()=>{const t=q("notozApp_perf_no_shadow");a(`Disable Shadows ${t?"ON":"OFF"}`)},{active:h("notozApp_perf_no_shadow")}),e(`Mic Wave: ${h("notozApp_mic_ani_enabled",!0)?"ON":"OFF"}`,()=>{const t=q("notozApp_mic_ani_enabled",!0);a(`Mic Wave ${t?"ON":"OFF"}`)},{active:h("notozApp_mic_ani_enabled",!0)}),e(`HFR HUD: ${h("notozApp_hfr_hud_enabled")?"ON":"OFF"}`,()=>{const t=q("notozApp_hfr_hud_enabled");window.__NOTOZ_SYNC_HUD?.(),a(`HFR HUD ${t?"ON":"OFF"}`)},{active:h("notozApp_hfr_hud_enabled")}),e("Force Sync UI",()=>{window.app?.updateAccountUI?.(),z(),a("Re-synced UI & theme")}),e("Purge Caches & Reload",async()=>{if("caches"in window){const t=await caches.keys();await Promise.all(t.map(r=>caches.delete(r)))}window.location.reload()},{warn:!0}),e("Hide QA Toolkit",()=>{localStorage.setItem(N,"false"),I()},{warn:!0});else if(k==="state"){const t=Array.isArray(window.app?.notes)?window.app.notes:[],r=Array.isArray(window.app?.folders)?window.app.folders:[],i=t.filter(d=>d.synced===!1||d.offline===!0).length;let s=0;for(let d=0;d<localStorage.length;d+=1){const v=localStorage.key(d)||"";s+=(v.length+(localStorage.getItem(v)||"").length)*2}const f=document.createElement("div");f.className="qa-stat-box qa-span-2",f.textContent=O()?`Settings Page \xB7 localStorage: ${localStorage.length} keys (${(s/1024).toFixed(1)} KB) \xB7 online=${navigator.onLine}`:`Notes: ${t.length} (${i} pending) \xB7 Folders: ${r.length} \xB7 localStorage: ${localStorage.length} keys (${(s/1024).toFixed(1)} KB)`,o.appendChild(f);const c=document.createElement("input");c.type="search",c.className="qa-input qa-span-2",c.placeholder="Filter localStorage keys...",o.appendChild(c);const l=document.createElement("div");l.className="qa-ls-list qa-span-2",o.appendChild(l);const u=()=>{const d=c.value.trim().toLowerCase();l.innerHTML="";const v=[];for(let g=0;g<localStorage.length;g+=1){const w=localStorage.key(g);if(!w)continue;const x=localStorage.getItem(w)||"";(!d||w.toLowerCase().includes(d)||x.toLowerCase().includes(d))&&v.push([w,x])}v.sort((g,w)=>g[0].localeCompare(w[0])).slice(0,40).forEach(([g,w])=>{const x=document.createElement("div");x.className="qa-ls-row",x.innerHTML='<div class="qa-ls-info"><div class="qa-ls-k"></div><div class="qa-ls-v"></div></div>',x.querySelector(".qa-ls-k").textContent=g,x.querySelector(".qa-ls-v").textContent=w.slice(0,80);const _=document.createElement("button");_.type="button",_.className="qa-close",_.textContent="Del",_.addEventListener("click",()=>{localStorage.removeItem(g),a(`Removed ${g}`),u()}),x.appendChild(_),l.appendChild(x)})};c.addEventListener("input",u),u(),e("Reset Update Snooze",()=>{localStorage.removeItem("notozApp_update_prompt_dismissed_ver"),localStorage.removeItem("notozApp_stale_prompt_dismissed_at"),a("Cleared update/stale snooze")}),e("Copy Snapshot JSON",async()=>{const d={ts:new Date().toISOString(),page:O()?"settings":"main",ui:document.documentElement.getAttribute("data-ui"),theme:document.documentElement.getAttribute("data-theme"),glisse:document.documentElement.getAttribute("data-ios-glisse"),viewport:`${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}x`,online:navigator.onLine};try{await navigator.clipboard.writeText(JSON.stringify(d,null,2)),a("Copied QA snapshot JSON")}catch{a("Clipboard write blocked")}})}else k==="dom"&&(e(`Tap Inspect: ${F?"ON":"OFF"}`,()=>{if(F=!F,T&&(T(),T=null),F){const t=r=>{if(r.target.closest(`#${p}`)||r.target.closest(`#${b}`))return;r.preventDefault(),r.stopPropagation();const i=r.target,s=getComputedStyle(i),f=i.getBoundingClientRect(),c=i.id?`#${i.id}`:"",l=typeof i.className=="string"&&i.className.trim()?"."+i.className.trim().split(/\s+/).slice(0,2).join("."):"";a(`${i.tagName.toLowerCase()}${c}${l} \xB7 ${Math.round(f.width)}\xD7${Math.round(f.height)} \xB7 z:${s.zIndex} \xB7 ${s.fontSize}/${s.fontWeight}`)};document.addEventListener("click",t,!0),T=()=>document.removeEventListener("click",t,!0),a("Tap any element on screen to inspect")}else a("Tap Inspect disabled")},{active:F}),e(`Outlines: ${A?"ON":"OFF"}`,()=>{A=!A,document.documentElement.classList.toggle("qa-layout-outlines",A),a(`Layout outlines ${A?"ON":"OFF"}`)},{active:A}),e("Check Overflow",()=>{const t=window.innerWidth,r=[];document.querySelectorAll("body *").forEach(i=>{if(i.closest(`#${p}`)||i.closest(`#${b}`))return;const s=i.getBoundingClientRect();s.width>0&&s.right>t+2&&r.push(i.tagName.toLowerCase()+(i.id?`#${i.id}`:""))}),a(r.length?`Overflow (${r.length}): ${r.slice(0,3).join(", ")}`:`No horizontal overflow (<= ${t}px)`)}),e("Check Thin/Tiny Text",()=>{let t=0,r=0;document.querySelectorAll("body *").forEach(i=>{if(i.closest(`#${p}`)||i.closest(`#${b}`)||i.children.length||!i.textContent?.trim())return;const s=getComputedStyle(i);parseFloat(s.fontSize)<11&&(r+=1),parseInt(s.fontWeight,10)<400&&(t+=1)}),a(`Tiny (<11px): ${r} \xB7 Thin (<400): ${t}`)}),e("List High-Z Layers",()=>{const t=[];document.querySelectorAll("body *").forEach(r=>{const i=getComputedStyle(r),s=parseInt(i.zIndex,10);!Number.isNaN(s)&&s>=100&&i.display!=="none"&&i.visibility!=="hidden"&&t.push([s,r.id?`#${r.id}`:r.tagName.toLowerCase()])}),t.sort((r,i)=>i[0]-r[0]),a(t.length?`Top Z: ${t.slice(0,4).map(([r,i])=>`${i}(${r})`).join(", ")}`:"No high-z layers")}),e("Long-Text Stress",()=>{const t=document.querySelector(".note-card .note-title, .folder-card-name, .settings-feature-label");if(!t){a("No target card found");return}t.dataset.qaOrigText?(t.textContent=t.dataset.qaOrigText,delete t.dataset.qaOrigText,a("Restored original text")):(t.dataset.qaOrigText=t.textContent,t.textContent="Super-Long Stress Title For Truncation & Overflow QA Verification 2026",a("Applied long-text stress"))}),e("Viewport Probe",()=>{const t=window.visualViewport?`vv=${Math.round(window.visualViewport.height)}px`:"no-vv";a(`${window.innerWidth}\xD7${window.innerHeight} @${window.devicePixelRatio}x \xB7 ${t} \xB7 online=${navigator.onLine}`)}),e("Clear DOM Tweaks",()=>{A=!1,F=!1,T&&(T(),T=null),document.documentElement.classList.remove("qa-layout-outlines"),document.querySelectorAll("[data-qa-orig-text]").forEach(t=>{t.textContent=t.dataset.qaOrigText,delete t.dataset.qaOrigText}),a("Cleared outlines, inspect & stress text")}))}function K(o){M&&cancelAnimationFrame(M),E=0,C=performance.now();const n=e=>{if(!o.classList.contains("open")){M=null;return}if(E+=1,e-C>=600){U=String(Math.round(E*1e3/(e-C))),E=0,C=e;const t=o.querySelector(".qa-meta");if(t){const r=document.documentElement.getAttribute("data-ui")||"ios",i=document.documentElement.getAttribute("data-theme")||"dark";t.textContent=`${r}/${i} \xB7 ${U} fps \xB7 ${window.innerWidth}\xD7${window.innerHeight}`}}M=requestAnimationFrame(n)};M=requestAnimationFrame(n)}let y=null;function V(o,n=1){if(!o||typeof o.animate!="function")return;const e=Math.min(1.6,Math.max(.6,n));o.animate([{transform:"scale(1, 1) skew(0deg, 0deg)",borderRadius:"18px"},{transform:`scale(${1+.045*e}, ${1-.04*e}) skew(${-2.4*e}deg, ${1.2*e}deg)`,borderRadius:"26px 14px 24px 16px"},{transform:`scale(${1-.032*e}, ${1+.034*e}) skew(${1.8*e}deg, ${-1*e}deg)`,borderRadius:"15px 25px 16px 24px"},{transform:`scale(${1+.016*e}, ${1-.016*e}) skew(${-.8*e}deg, ${.5*e}deg)`,borderRadius:"21px 17px 20px 17px"},{transform:"scale(1, 1) skew(0deg, 0deg)",borderRadius:"18px"}],{duration:560,easing:"cubic-bezier(0.22, 1, 0.36, 1)"})}function Z(o){!o||typeof o.animate!="function"||o.animate([{opacity:.45,transform:"translate3d(0, 6px, 0) scale(0.985)"},{opacity:1,transform:"translate3d(0, 0, 0) scale(1)"}],{duration:210,easing:"cubic-bezier(0.22, 1, 0.36, 1)"})}function ee(o,n){if(!n)return;if(y)try{y.cancel()}catch{}const e=o?.getBoundingClientRect();n.hidden=!1,Q();const t=n.getBoundingClientRect();if(n.classList.add("open"),o&&(o.style.opacity="0",o.style.pointerEvents="none"),e&&t.width>0&&t.height>0&&typeof n.animate=="function"){const r=e.left+e.width/2-(t.left+t.width/2),i=e.top+e.height/2-(t.top+t.height/2),s=Math.max(.18,e.width/t.width),f=Math.max(.12,e.height/t.height),c=n.classList.contains("qa-dragged")?"":"translateX(-50%)";y=n.animate([{opacity:.4,borderRadius:"999px",transform:`${c} translate3d(${r}px, ${i}px, 0) scale(${s}, ${f}) rotate(-2deg)`},{opacity:1,borderRadius:"20px",transform:`${c} translate3d(0px, -3px, 0) scale(1.022, 0.982) rotate(1.1deg)`,offset:.68},{opacity:1,borderRadius:"18px",transform:`${c} translate3d(0px, 1px, 0) scale(0.994, 1.008) rotate(-0.45deg)`,offset:.86},{opacity:1,borderRadius:"18px",transform:`${c} translate3d(0px, 0px, 0) scale(1, 1) rotate(0deg)`}],{duration:440,easing:"cubic-bezier(0.2, 1.12, 0.32, 1)",fill:"none"}),y.onfinish=()=>{y=null}}K(n)}function X(o,n){if(!n||n.hidden)return;if(y)try{y.cancel()}catch{}const e=n.getBoundingClientRect(),t=o?.getBoundingClientRect(),r=n.classList.contains("qa-dragged")?"":"translateX(-50%)";if(t&&e.width>0&&e.height>0&&typeof n.animate=="function"){const i=t.left+t.width/2-(e.left+e.width/2),s=t.top+t.height/2-(e.top+e.height/2),f=Math.max(.18,t.width/e.width),c=Math.max(.12,t.height/e.height);y=n.animate([{opacity:1,borderRadius:"18px",transform:`${r} translate3d(0px, 0px, 0) scale(1, 1) rotate(0deg)`},{opacity:.25,borderRadius:"999px",transform:`${r} translate3d(${i}px, ${s}px, 0) scale(${f}, ${c}) rotate(2deg)`}],{duration:240,easing:"cubic-bezier(0.32, 0.72, 0, 1)",fill:"forwards"}),y.onfinish=()=>{y.cancel(),y=null,n.classList.remove("open"),n.hidden=!0,o&&(o.style.opacity="",o.style.pointerEvents="",V(o,.9))}}else n.classList.remove("open"),n.hidden=!0,o&&(o.style.opacity="",o.style.pointerEvents="")}function te(o,n){if(!o||!n)return;let e=0,t=0,r=0,i=0,s=0,f=0,c=0,l=0,u=0,d=0,v=0,g=0,w=null,x=null;const _=(m,$)=>{const S=Math.max(8,window.innerWidth-o.offsetWidth-8),H=Math.max(8,window.innerHeight-o.offsetHeight-8);return[Math.max(8,Math.min(S,m)),Math.max(8,Math.min(H,$))]},Y=()=>{if(w!==null){const R=s-c,B=f-l,ue=c,me=l;c+=R*.2,l+=B*.2,u=c-ue,d=l-me,g=Math.min(1,Math.hypot(u,d)*.055)}else{c+=u,l+=d,u*=.88,d*=.88;const[R,B]=_(c,l);R!==c&&(u=-u*.45,c=R,g=Math.min(1,g+.35)),B!==l&&(d=-d*.45,l=B,g=Math.min(1,g+.35)),g*=.91}v+=.28;const m=Math.sin(v)*g,$=Math.hypot(u,d),S=Math.min(.08,$*.0045),H=1+(Math.abs(u)>=Math.abs(d)?S:-S*.65)+m*.025,ae=1+(Math.abs(d)>Math.abs(u)?S:-S*.65)-m*.025,ie=Math.max(-7,Math.min(7,-u*.42+m*2.2)),re=Math.max(-5,Math.min(5,-d*.28-m*1.4)),se=Math.max(-7,Math.min(7,u*.34+m*1.8)),L=18,P=Math.max(-9,Math.min(14,u*.85)),D=Math.max(-9,Math.min(14,d*.85)),le=Math.round(L-P-D+m*5),de=Math.round(L+P-D-m*5),ce=Math.round(L+P+D+m*5),pe=Math.round(L-P+D-m*5);o.style.left=`${c.toFixed(1)}px`,o.style.top=`${l.toFixed(1)}px`,o.style.borderRadius=`${Math.max(10,le)}px ${Math.max(10,de)}px ${Math.max(10,ce)}px ${Math.max(10,pe)}px`,o.style.setProperty("--qa-lx",`${Math.max(15,Math.min(85,50-u*2.2)).toFixed(1)}%`),o.style.setProperty("--qa-ly",`${Math.max(10,Math.min(85,25-d*2.2)).toFixed(1)}%`),o.style.transform=`rotate(${se.toFixed(2)}deg) skew(${ie.toFixed(2)}deg, ${re.toFixed(2)}deg) scale(${H.toFixed(3)}, ${ae.toFixed(3)})`,w!==null||$>.18||g>.025?x=requestAnimationFrame(Y):(x=null,o.style.transform="",o.style.borderRadius="")};n.addEventListener("pointerdown",m=>{if(m.target.closest("button")||m.pointerType==="mouse"&&m.button!==0)return;const $=o.getBoundingClientRect();o.classList.add("qa-dragged"),r=c=s=$.left,i=l=f=$.top,u=0,d=0,g=.25,o.style.left=`${r}px`,o.style.top=`${i}px`,o.style.bottom="auto",e=m.clientX,t=m.clientY,w=m.pointerId;try{n.setPointerCapture(m.pointerId)}catch{}x||(x=requestAnimationFrame(Y))}),n.addEventListener("pointermove",m=>{if(m.pointerId!==w)return;const[$,S]=_(r+(m.clientX-e),i+(m.clientY-t));s=$,f=S});const j=m=>{if(m.pointerId===w){w=null;try{n.releasePointerCapture(m.pointerId)}catch{}g=Math.max(g,.55)}};n.addEventListener("pointerup",j),n.addEventListener("pointercancel",j)}function oe(o,n){let e=0,t=0,r=0,i=0,s=!1,f=null;o.addEventListener("pointerdown",l=>{if(l.pointerType==="mouse"&&l.button!==0)return;const u=o.getBoundingClientRect();o.style.left=`${u.left}px`,o.style.top=`${u.top}px`,o.style.right="auto",o.style.bottom="auto",r=u.left,i=u.top,e=l.clientX,t=l.clientY,s=!1,f=l.pointerId;try{o.setPointerCapture(l.pointerId)}catch{}}),o.addEventListener("pointermove",l=>{if(l.pointerId!==f)return;const u=l.clientX-e,d=l.clientY-t;if((Math.abs(u)>4||Math.abs(d)>4)&&(s=!0),!s)return;const v=Math.max(8,window.innerWidth-o.offsetWidth-8),g=Math.max(8,window.innerHeight-o.offsetHeight-8);o.style.left=`${Math.max(8,Math.min(v,r+u))}px`,o.style.top=`${Math.max(8,Math.min(g,i+d))}px`});const c=l=>{if(l.pointerId===f){f=null;try{o.releasePointerCapture(l.pointerId)}catch{}s||n()}};o.addEventListener("pointerup",c),o.addEventListener("pointercancel",c)}function ne(){J();let o=document.getElementById(b),n=document.getElementById(p);return n||(n=document.createElement("section"),n.id=p,n.hidden=!0,n.setAttribute("aria-label","On-Screen QA Toolkit"),n.innerHTML=`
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
            `,document.body.appendChild(n),n.querySelector(".qa-mini-btn")?.addEventListener("click",()=>{const e=n.classList.toggle("qa-mini"),t=n.querySelector(".qa-mini-btn");t&&(t.textContent=e?"Full":"Mini"),V(n,.65)}),n.querySelector(".qa-close-btn")?.addEventListener("click",()=>{X(document.getElementById(b),n)}),te(n,n.querySelector(".qa-head")),n.querySelectorAll("[data-qa-tab]").forEach(e=>{e.addEventListener("click",()=>{k=e.dataset.qaTab,n.querySelectorAll("[data-qa-tab]").forEach(t=>t.classList.toggle("active",t===e)),Q(),Z(n.querySelector(".qa-body"))})})),o||(o=document.createElement("button"),o.id=b,o.type="button",o.textContent="QA Toolkit",O()&&(o.style.bottom="16px",o.style.right="16px"),document.body.appendChild(o),oe(o,()=>{n.classList.contains("open")?X(o,n):ee(o,n)})),{fab:o,panel:n}}function I(){const o=G(),n=document.getElementById(b),e=document.getElementById(p);if(!o){n&&(n.hidden=!0),e&&(e.classList.remove("open"),e.hidden=!0);return}const t=ne();t.fab.hidden=!1}window.addEventListener("load",I),window.addEventListener("storage",o=>{(!o.key||o.key===N)&&I()}),window.NotozSettingsStore&&window.NotozSettingsStore.subscribe([N],I)})();
