(function(){"use strict";if(window.self!==window.top)return;const I="notozApp_onscreen_toolkit",x="notozQaToolkitFab",p="notozQaToolkitPanel",G="notozQaToolkitStyles";let M="nav",C=null,P=0,R=performance.now(),B="--",O=!1,E=!1,T=null;const w={fps:"--",worstMs:0,drops:0,memMb:"--"};let K=0,X=!1;function Z(){const t=Date.now();X||t-K<2500||(K=t,typeof performance<"u"&&typeof performance.measureUserAgentSpecificMemory=="function"&&window.crossOriginIsolated?(X=!0,performance.measureUserAgentSpecificMemory().then(n=>{typeof n?.bytes=="number"&&(w.memMb=`${Math.round(n.bytes/(1024*1024))}MB`)}).catch(()=>{const n=performance?.memory?.usedJSHeapSize;typeof n=="number"&&(w.memMb=`${Math.round(n/(1024*1024))}MB`)}).finally(()=>{X=!1})):typeof performance<"u"&&performance.memory?.usedJSHeapSize!=null?w.memMb=`${Math.round(performance.memory.usedJSHeapSize/(1024*1024))}MB`:w.memMb="N/A")}let _=1,N=!1,z=!1;const D=Element.prototype.animate;function ae(t){_=t,typeof document.getAnimations=="function"&&document.getAnimations().forEach(n=>{try{n.playbackRate=t}catch{}}),t!==1&&Element.prototype.animate===D?Element.prototype.animate=function(...n){const e=D.apply(this,n);try{_!==1&&(e.playbackRate=_)}catch{}return e}:t===1&&Element.prototype.animate!==D&&(Element.prototype.animate=D)}const F=()=>/\/settings\.html$/i.test(window.location.pathname);function ie(){try{return localStorage.getItem(I)==="true"}catch{return!1}}function re(){if(document.getElementById(G))return;const t=document.createElement("style");t.id=G,t.textContent=`
            html.qa-layout-bounds * {
                outline: 1px solid rgba(255, 80, 80, 0.28) !important;
            }
            #${x} {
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
            #${x}:hover { transform: scale(1.04); }
            #${x}:active { cursor: grabbing; transform: scale(0.94); }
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
            #${p}[hidden], #${x}[hidden] { display: none; }

            /* MD3E theme alignment */
            html[data-ui="md3e"] #${x},
            html[data-ui="md3e"] #${p} {
                background: color-mix(in srgb, rgb(var(--md-seed, 103, 80, 164)) 14%, var(--bg-secondary, #1c1b1f));
                border-color: color-mix(in srgb, rgb(var(--md-seed, 103, 80, 164)) 28%, transparent);
                font-family: "Google Sans", "Inter", system-ui, sans-serif;
            }
            html[data-ui="md3e"] #${p} { border-radius: 28px; }

            /* Nothing OS theme alignment */
            html[data-ui="nothing"] #${x},
            html[data-ui="nothing"] #${p} {
                border-style: dashed;
                border-color: var(--sep, rgba(128, 128, 128, 0.35));
            }
            html[data-ui="nothing"] .qa-head {
                font-family: "NType82", "Space Mono", ui-monospace, monospace;
                letter-spacing: 0.04em;
            }

            /* Glisse iOS alignment */
            html[data-ui="ios"][data-ios-glisse="true"] #${x},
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
        `,document.head.appendChild(t)}function S(t,n=!1){const o=!(n?localStorage.getItem(t)!=="false":localStorage.getItem(t)==="true");return localStorage.setItem(t,String(o)),window.dispatchEvent(new StorageEvent("storage",{key:t,newValue:String(o)})),o}function g(t,n=!1){const e=localStorage.getItem(t);return n?e!=="false":e==="true"}function r(t){const n=document.querySelector(`#${p} .qa-status`);n&&(n.textContent=t)}function L(){window.GlisseIOS?.sync?.(),window.app?.syncUniNavBar?.(),window.syncThemeToFrames?.(),window.refreshDeveloperTools?.()}function Y(){const t=document.querySelector(`#${p} .qa-body`),n=document.querySelector(`#${p} .qa-meta`);if(!t)return;if(n){const o=document.documentElement.getAttribute("data-ui")||"ios",s=document.documentElement.getAttribute("data-theme")||"dark";n.textContent=`${o}/${s} \xB7 ${B} fps \xB7 ${window.innerWidth}\xD7${window.innerHeight}`}const e=(o,s,a={})=>{const i=document.createElement("button");i.type="button",i.className=`qa-btn${a.active?" on":""}${a.warn?" warn":""}${a.span2?" qa-span-2":""}`,i.textContent=o,i.addEventListener("click",()=>{s(),Y()}),t.appendChild(i)};if(t.innerHTML="",M==="nav")F()?(e("Back to Main App",()=>{window.location.href="./index.html"}),e("Open User Guide",()=>{window.openPortal?window.openPortal("./src/pages/guide.html"):window.location.href="./src/pages/guide.html"}),e("Sec: Navigation",()=>{window.openMobileSettingsPage?.("navigation"),window.openDesktopSettingsSection?.("navigation"),r("Opened Navigation & Motion")}),e("Sec: Accessibility",()=>{window.openMobileSettingsPage?.("accessibility"),window.openDesktopSettingsSection?.("accessibility"),r("Opened Accessibility")}),e("Sec: Dev Tools",()=>{window.openMobileSettingsPage?.("developer-options"),window.openDesktopSettingsSection?.("developer-options"),r("Opened Dev Tools")}),e("Sec: Appearance",()=>{window.openPortal?window.openPortal("./src/pages/theme.html"):window.location.href="./src/pages/theme.html"})):(e("View: Folders",()=>{window.app?.goToMobileView?.("folders"),r("Switched to Folders")}),e("View: Notes",()=>{window.app?.goToMobileView?.("notes"),r("Switched to Notes")}),e("View: Editor",()=>{window.app?.goToMobileView?.("editor"),r("Switched to Editor")}),e("Open Settings",()=>{window.navigateToSettings?window.navigateToSettings():window.location.href="./settings.html"}),e("Open User Guide",()=>{window.location.href="./src/pages/guide.html"}),e("New Note",()=>{window.app?.createNewNote?.(),r("Created new note")}),e("New Folder",()=>{window.app?.createNewFolder?.(),r("Opened New Folder flow")}),e("Toggle Multi-Select",()=>{window.app?.toggleMultiSelect?.(),r("Toggled Multi-Select")}),e("Toggle Uni Collapse",()=>{document.body.classList.toggle("exp-uni-nav-collapsed"),r("Toggled Uni Nav collapsed state")})),e(`Uni Nav: ${g("notozApp_exp_uni_nav",!0)?"ON":"OFF"}`,()=>{const o=S("notozApp_exp_uni_nav",!0);window.app?.syncUniNavBar?.(),r(`Uni Nav ${o?"ON":"OFF"}`)},{active:g("notozApp_exp_uni_nav",!0)}),e(`Quick Folder: ${g("notozApp_exp_folder_switcher")?"ON":"OFF"}`,()=>{const o=S("notozApp_exp_folder_switcher");r(`Quick Folder ${o?"ON":"OFF"}`)},{active:g("notozApp_exp_folder_switcher")}),e(`Quick-Jump: ${g("notozApp_exp_quick_jump")?"ON":"OFF"}`,()=>{const o=S("notozApp_exp_quick_jump");r(`Quick-Jump ${o?"ON":"OFF"}`)},{active:g("notozApp_exp_quick_jump")});else if(M==="theme"){const o=document.documentElement.getAttribute("data-ui")||"ios",s=document.documentElement.getAttribute("data-theme")||"dark",a=document.documentElement.getAttribute("data-ios-glisse")==="true";["ios","md3e","nothing"].forEach(i=>{e(`UI: ${i.toUpperCase()}`,()=>{localStorage.setItem("ui-theme",i),document.documentElement.setAttribute("data-ui",i),L(),r(`UI -> ${i}`)},{active:o===i})}),e(`Mode: ${s.toUpperCase()}`,()=>{const i=s==="dark"?"light":"dark";localStorage.setItem("notozApp_theme",i),document.documentElement.setAttribute("data-theme",i),L(),r(`Theme -> ${i}`)},{active:s==="dark"}),e(`Glisse: ${a?"ON":"OFF"}`,()=>{const i=a?"og":"glisse";localStorage.setItem("notozApp_lg_engine",i),localStorage.setItem("notozApp_glisse_ios_enabled","true"),L(),r(`Glass engine -> ${i}`)},{active:a}),e(`Readability: ${g("notozApp_glisse_readability_enabled")?"ON":"OFF"}`,()=>{const i=S("notozApp_glisse_readability_enabled");L(),r(`Glisse Readability ${i?"ON":"OFF"}`)},{active:g("notozApp_glisse_readability_enabled")}),e("Open Theme Page",()=>{F()&&window.openPortal?window.openPortal("./src/pages/theme.html"):window.location.href="./src/pages/theme.html"}),e("Open Wallpapers",()=>{F()&&window.openPortal?window.openPortal("./src/pages/wallpaper.html"):window.location.href="./src/pages/wallpaper.html"})}else if(M==="popups")F()?(e("OTA Changelog Modal",()=>{window.showOtaChangelogModal?.(),r("Opened OTA Changelog")}),e("Check Updates",()=>{window.openMobileSettingsPage?.("updates"),window.openDesktopSettingsSection?.("updates"),r("Opened Updates section")}),e("Test Notification",()=>{window.showNotification?.("QA Toolkit","Settings notification test","info"),r("Triggered Settings notification")}),e("Refresh Dev Tools",()=>{window.refreshDeveloperTools?.(),r("Refreshed Dev Tools")})):(e("Update Pop-up",()=>{window.NotozUpdatePrompt?.preview?.({isStale:!1,remoteVer:"2.7.17"}),r("Opened Update Available pop-up")}),e("Stale Build Pop-up",()=>{window.NotozUpdatePrompt?.preview?.({isStale:!0,staleDays:36,remoteVer:null}),r("Opened Build Stale pop-up")},{warn:!0}),e("Alert Dialog",()=>{window.AppDialog?.open?.({title:"QA Alert",message:"Testing standard alert dialog styling & contrast.",showCancel:!1,confirmText:"OK"}),r("Opened Alert dialog")}),e("Confirm Dialog",()=>{window.AppDialog?.open?.({title:"QA Confirm",message:"Confirm action layout & button wrapping test.",confirmText:"Confirm",cancelText:"Cancel"}),r("Opened Confirm dialog")}),e("Prompt Dialog",()=>{window.AppDialog?.open?.({title:"QA Prompt",message:"Enter sample folder or note name:",showInput:!0,defaultValue:"Test Input",confirmText:"Save"}),r("Opened Prompt dialog")}),e("Profile Sheet",()=>{window.app?.openUniAccountSheet?window.app.openUniAccountSheet():document.querySelector('#notozUniNavBar [data-uni-action="account"]')?.click(),r("Opened Profile sheet")}),e("Quick-Jump Sheet",()=>{window.app?.openQuickJumpSheet?.(),r("Opened Quick-Jump sheet")}),e("Folder Picker",()=>{window.app?.openFolderSwitcherSheet?window.app.openFolderSwitcherSheet():document.querySelector(".mobile-nav-title, #mobileFolderTitleBtn")?.click(),r("Opened Folder picker")}),e("Account Dropdown",()=>{document.getElementById("accountBtn")&&window.app?.toggleDropdown?.(new MouseEvent("click"),"accountDropdown","accountBtn"),r("Toggled Account dropdown")}),e("Share Dropdown",()=>{const o=document.getElementById("shareBtn")||document.getElementById("mobileShareBtn");window.app?.toggleShareDropdownFromMobile?window.app.toggleShareDropdownFromMobile({currentTarget:o,stopPropagation(){}}):window.app?.toggleShareDropdown&&window.app.toggleShareDropdown({currentTarget:o,stopPropagation(){}}),r("Toggled Share dropdown")}),e("Image Source Sheet",()=>{window.app?.openImageSourceSheet?window.app.openImageSourceSheet():document.getElementById("imageSourceActionSheet")?.classList.add("active"),r("Opened Image Source sheet")}),e("Locked Folder PIN",()=>{window.LockedFolderUI?.askPin?window.LockedFolderUI.askPin({title:"QA PIN Test",subtitle:"Testing Locked Folder PIN keypad"}):window.LockedFolder?.promptUnlock?.(),r("Opened Locked Folder PIN")}),e("Test Toast",()=>{window.showToast?.("QA Toolkit: Toast z-index & Uni Nav check"),r("Triggered Toast")}),e("Image Action Toast",()=>{const o=document.getElementById("imageActionToast"),s=document.getElementById("imageActionToastMessage");o&&s&&(s.textContent="QA: Image action toast check",o.hidden=!1,o.setAttribute("aria-hidden","false"),setTimeout(()=>{o.hidden=!0,o.setAttribute("aria-hidden","true")},2200)),r("Triggered Image Action Toast")}));else if(M==="perf"){const o=document.createElement("div");o.className="qa-stat-box qa-span-2";const s=typeof document.getAnimations=="function"?document.getAnimations().length:0;Z(),o.textContent=`Smoothness \xB7 ${w.fps||"--"} fps \xB7 worst ${w.worstMs||0}ms \xB7 drops ${w.drops} \xB7 mem ${w.memMb} \xB7 anims ${s} \xB7 speed ${_}\xD7`,t.appendChild(o),e(`Anim Speed: ${_}\xD7`,()=>{const a=[1,.5,.25,.1],i=a.indexOf(_);ae(a[(i+1)%a.length]),r(`Animation Speed: ${_}\xD7`)},{active:_!==1}),e(N?"Resume Anims":"Pause Anims",()=>{N=!N,typeof document.getAnimations=="function"&&document.getAnimations().forEach(a=>{try{N?a.pause():a.play()}catch{}}),r(N?"Paused active animations":"Resumed animations")},{active:N}),e(`Transition Blur Pause: ${g("notozApp_perf_exp_transition_blur_pause")?"ON":"OFF"}`,()=>{const a=S("notozApp_perf_exp_transition_blur_pause");r(`Transition Blur Pause ${a?"ON":"OFF"}`)},{active:g("notozApp_perf_exp_transition_blur_pause")}),e(`Layout Bounds: ${z?"ON":"OFF"}`,()=>{z=!z,document.documentElement.classList.toggle("qa-layout-bounds",z),r(`Layout Bounds ${z?"ON":"OFF"}`)},{active:z}),e("Reset Jank Counters",()=>{w.drops=0,w.worstMs=0,r("Reset smoothness counters")}),e(`Reduce Anim: ${g("notozApp_perf_no_anim")?"ON":"OFF"}`,()=>{const a=S("notozApp_perf_no_anim");r(`Reduce Animations ${a?"ON":"OFF"}`)},{active:g("notozApp_perf_no_anim")}),e(`Disable Blur: ${g("notozApp_perf_no_blur")?"ON":"OFF"}`,()=>{const a=S("notozApp_perf_no_blur");r(`Disable Blur ${a?"ON":"OFF"}`)},{active:g("notozApp_perf_no_blur")}),e(`Disable Shadows: ${g("notozApp_perf_no_shadow")?"ON":"OFF"}`,()=>{const a=S("notozApp_perf_no_shadow");r(`Disable Shadows ${a?"ON":"OFF"}`)},{active:g("notozApp_perf_no_shadow")}),e(`Mic Wave: ${g("notozApp_mic_ani_enabled",!0)?"ON":"OFF"}`,()=>{const a=S("notozApp_mic_ani_enabled",!0);r(`Mic Wave ${a?"ON":"OFF"}`)},{active:g("notozApp_mic_ani_enabled",!0)}),e(`HFR HUD: ${g("notozApp_hfr_hud_enabled")?"ON":"OFF"}`,()=>{const a=S("notozApp_hfr_hud_enabled");window.__NOTOZ_SYNC_HUD?.(),r(`HFR HUD ${a?"ON":"OFF"}`)},{active:g("notozApp_hfr_hud_enabled")}),e("Force Sync UI",()=>{window.app?.updateAccountUI?.(),L(),r("Re-synced UI & theme")}),e("Purge Caches & Reload",async()=>{if("caches"in window){const a=await caches.keys();await Promise.all(a.map(i=>caches.delete(i)))}window.location.reload()},{warn:!0}),e("Hide QA Toolkit",()=>{localStorage.setItem(I,"false"),U()},{warn:!0})}else if(M==="state"){const o=Array.isArray(window.app?.notes)?window.app.notes:[],s=Array.isArray(window.app?.folders)?window.app.folders:[],a=o.filter(d=>d.synced===!1||d.offline===!0).length;let i=0;for(let d=0;d<localStorage.length;d+=1){const v=localStorage.key(d)||"";i+=(v.length+(localStorage.getItem(v)||"").length)*2}const m=document.createElement("div");m.className="qa-stat-box qa-span-2",m.textContent=F()?`Settings Page \xB7 localStorage: ${localStorage.length} keys (${(i/1024).toFixed(1)} KB) \xB7 online=${navigator.onLine}`:`Notes: ${o.length} (${a} pending) \xB7 Folders: ${s.length} \xB7 localStorage: ${localStorage.length} keys (${(i/1024).toFixed(1)} KB)`,t.appendChild(m);const c=document.createElement("input");c.type="search",c.className="qa-input qa-span-2",c.placeholder="Filter localStorage keys...",t.appendChild(c);const h=document.createElement("div");h.className="qa-ls-list qa-span-2",t.appendChild(h);const l=()=>{const d=c.value.trim().toLowerCase();h.innerHTML="";const v=[];for(let f=0;f<localStorage.length;f+=1){const b=localStorage.key(f);if(!b)continue;const y=localStorage.getItem(b)||"";(!d||b.toLowerCase().includes(d)||y.toLowerCase().includes(d))&&v.push([b,y])}v.sort((f,b)=>f[0].localeCompare(b[0])).slice(0,40).forEach(([f,b])=>{const y=document.createElement("div");y.className="qa-ls-row",y.innerHTML='<div class="qa-ls-info"><div class="qa-ls-k"></div><div class="qa-ls-v"></div></div>',y.querySelector(".qa-ls-k").textContent=f,y.querySelector(".qa-ls-v").textContent=b.slice(0,80);const k=document.createElement("button");k.type="button",k.className="qa-close",k.textContent="Del",k.addEventListener("click",()=>{localStorage.removeItem(f),r(`Removed ${f}`),l()}),y.appendChild(k),h.appendChild(y)})};c.addEventListener("input",l),l(),e("Reset Update Snooze",()=>{localStorage.removeItem("notozApp_update_prompt_dismissed_ver"),localStorage.removeItem("notozApp_stale_prompt_dismissed_at"),r("Cleared update/stale snooze")}),e("Copy Snapshot JSON",async()=>{const d={ts:new Date().toISOString(),page:F()?"settings":"main",ui:document.documentElement.getAttribute("data-ui"),theme:document.documentElement.getAttribute("data-theme"),glisse:document.documentElement.getAttribute("data-ios-glisse"),viewport:`${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}x`,online:navigator.onLine};try{await navigator.clipboard.writeText(JSON.stringify(d,null,2)),r("Copied QA snapshot JSON")}catch{r("Clipboard write blocked")}})}else M==="dom"&&(e(`Tap Inspect: ${E?"ON":"OFF"}`,()=>{if(E=!E,T&&(T(),T=null),E){const o=s=>{if(s.target.closest(`#${p}`)||s.target.closest(`#${x}`))return;s.preventDefault(),s.stopPropagation();const a=s.target,i=getComputedStyle(a),m=a.getBoundingClientRect(),c=a.id?`#${a.id}`:"",h=typeof a.className=="string"&&a.className.trim()?"."+a.className.trim().split(/\s+/).slice(0,2).join("."):"";r(`${a.tagName.toLowerCase()}${c}${h} \xB7 ${Math.round(m.width)}\xD7${Math.round(m.height)} \xB7 z:${i.zIndex} \xB7 ${i.fontSize}/${i.fontWeight}`)};document.addEventListener("click",o,!0),T=()=>document.removeEventListener("click",o,!0),r("Tap any element on screen to inspect")}else r("Tap Inspect disabled")},{active:E}),e(`Outlines: ${O?"ON":"OFF"}`,()=>{O=!O,document.documentElement.classList.toggle("qa-layout-outlines",O),r(`Layout outlines ${O?"ON":"OFF"}`)},{active:O}),e("Check Overflow",()=>{const o=window.innerWidth,s=[];document.querySelectorAll("body *").forEach(a=>{if(a.closest(`#${p}`)||a.closest(`#${x}`))return;const i=a.getBoundingClientRect();i.width>0&&i.right>o+2&&s.push(a.tagName.toLowerCase()+(a.id?`#${a.id}`:""))}),r(s.length?`Overflow (${s.length}): ${s.slice(0,3).join(", ")}`:`No horizontal overflow (<= ${o}px)`)}),e("Check Thin/Tiny Text",()=>{let o=0,s=0;document.querySelectorAll("body *").forEach(a=>{if(a.closest(`#${p}`)||a.closest(`#${x}`)||a.children.length||!a.textContent?.trim())return;const i=getComputedStyle(a);parseFloat(i.fontSize)<11&&(s+=1),parseInt(i.fontWeight,10)<400&&(o+=1)}),r(`Tiny (<11px): ${s} \xB7 Thin (<400): ${o}`)}),e("List High-Z Layers",()=>{const o=[];document.querySelectorAll("body *").forEach(s=>{const a=getComputedStyle(s),i=parseInt(a.zIndex,10);!Number.isNaN(i)&&i>=100&&a.display!=="none"&&a.visibility!=="hidden"&&o.push([i,s.id?`#${s.id}`:s.tagName.toLowerCase()])}),o.sort((s,a)=>a[0]-s[0]),r(o.length?`Top Z: ${o.slice(0,4).map(([s,a])=>`${a}(${s})`).join(", ")}`:"No high-z layers")}),e("Long-Text Stress",()=>{const o=document.querySelector(".note-card .note-title, .folder-card-name, .settings-feature-label");if(!o){r("No target card found");return}o.dataset.qaOrigText?(o.textContent=o.dataset.qaOrigText,delete o.dataset.qaOrigText,r("Restored original text")):(o.dataset.qaOrigText=o.textContent,o.textContent="Super-Long Stress Title For Truncation & Overflow QA Verification 2026",r("Applied long-text stress"))}),e("Viewport Probe",()=>{const o=window.visualViewport?`vv=${Math.round(window.visualViewport.height)}px`:"no-vv";r(`${window.innerWidth}\xD7${window.innerHeight} @${window.devicePixelRatio}x \xB7 ${o} \xB7 online=${navigator.onLine}`)}),e("Clear DOM Tweaks",()=>{O=!1,E=!1,T&&(T(),T=null),document.documentElement.classList.remove("qa-layout-outlines"),document.querySelectorAll("[data-qa-orig-text]").forEach(o=>{o.textContent=o.dataset.qaOrigText,delete o.dataset.qaOrigText}),r("Cleared outlines, inspect & stress text")}))}function se(t){C&&cancelAnimationFrame(C),P=0,R=performance.now();let n=performance.now();const e=o=>{if(!t.classList.contains("open")){C=null;return}const s=o-n;if(n=o,s>20&&s<500&&(w.drops+=1,w.worstMs=Math.max(w.worstMs,Math.round(s))),P+=1,o-R>=600){B=String(Math.round(P*1e3/(o-R))),w.fps=B,P=0,R=o;const a=t.querySelector(".qa-meta");if(a){const i=document.documentElement.getAttribute("data-ui")||"ios",m=document.documentElement.getAttribute("data-theme")||"dark";a.textContent=`${i}/${m} \xB7 ${B} fps \xB7 ${window.innerWidth}\xD7${window.innerHeight}`}if(M==="perf"){const i=t.querySelector(".qa-stat-box");if(i){Z();const m=typeof document.getAnimations=="function"?document.getAnimations().length:0;i.textContent=`Smoothness \xB7 ${w.fps} fps \xB7 worst ${w.worstMs}ms \xB7 drops ${w.drops} \xB7 mem ${w.memMb} \xB7 anims ${m} \xB7 speed ${_}\xD7`}}}C=requestAnimationFrame(e)};C=requestAnimationFrame(e)}let $=null;function ee(t,n=1){if(!t||typeof t.animate!="function")return;const e=Math.min(1.6,Math.max(.6,n));t.animate([{transform:"scale(1, 1) skew(0deg, 0deg)",borderRadius:"18px"},{transform:`scale(${1+.045*e}, ${1-.04*e}) skew(${-2.4*e}deg, ${1.2*e}deg)`,borderRadius:"26px 14px 24px 16px"},{transform:`scale(${1-.032*e}, ${1+.034*e}) skew(${1.8*e}deg, ${-1*e}deg)`,borderRadius:"15px 25px 16px 24px"},{transform:`scale(${1+.016*e}, ${1-.016*e}) skew(${-.8*e}deg, ${.5*e}deg)`,borderRadius:"21px 17px 20px 17px"},{transform:"scale(1, 1) skew(0deg, 0deg)",borderRadius:"18px"}],{duration:560,easing:"cubic-bezier(0.22, 1, 0.36, 1)"})}function le(t){!t||typeof t.animate!="function"||t.animate([{opacity:.45,transform:"translate3d(0, 6px, 0) scale(0.985)"},{opacity:1,transform:"translate3d(0, 0, 0) scale(1)"}],{duration:210,easing:"cubic-bezier(0.22, 1, 0.36, 1)"})}function de(t,n){if(!n)return;if($)try{$.cancel()}catch{}const e=t?.getBoundingClientRect();n.hidden=!1,Y();const o=n.getBoundingClientRect();if(n.classList.add("open"),t&&(t.style.opacity="0",t.style.pointerEvents="none"),e&&o.width>0&&o.height>0&&typeof n.animate=="function"){const s=e.left+e.width/2-(o.left+o.width/2),a=e.top+e.height/2-(o.top+o.height/2),i=Math.max(.18,e.width/o.width),m=Math.max(.12,e.height/o.height),c=n.classList.contains("qa-dragged")?"":"translateX(-50%)";$=n.animate([{opacity:.4,borderRadius:"999px",transform:`${c} translate3d(${s}px, ${a}px, 0) scale(${i}, ${m}) rotate(-2deg)`},{opacity:1,borderRadius:"20px",transform:`${c} translate3d(0px, -3px, 0) scale(1.022, 0.982) rotate(1.1deg)`,offset:.68},{opacity:1,borderRadius:"18px",transform:`${c} translate3d(0px, 1px, 0) scale(0.994, 1.008) rotate(-0.45deg)`,offset:.86},{opacity:1,borderRadius:"18px",transform:`${c} translate3d(0px, 0px, 0) scale(1, 1) rotate(0deg)`}],{duration:440,easing:"cubic-bezier(0.2, 1.12, 0.32, 1)",fill:"none"}),$.onfinish=()=>{$=null}}se(n)}function te(t,n){if(!n||n.hidden)return;if($)try{$.cancel()}catch{}const e=n.getBoundingClientRect(),o=t?.getBoundingClientRect(),s=n.classList.contains("qa-dragged")?"":"translateX(-50%)";if(o&&e.width>0&&e.height>0&&typeof n.animate=="function"){const a=o.left+o.width/2-(e.left+e.width/2),i=o.top+o.height/2-(e.top+e.height/2),m=Math.max(.18,o.width/e.width),c=Math.max(.12,o.height/e.height);$=n.animate([{opacity:1,borderRadius:"18px",transform:`${s} translate3d(0px, 0px, 0) scale(1, 1) rotate(0deg)`},{opacity:.25,borderRadius:"999px",transform:`${s} translate3d(${a}px, ${i}px, 0) scale(${m}, ${c}) rotate(2deg)`}],{duration:240,easing:"cubic-bezier(0.32, 0.72, 0, 1)",fill:"forwards"}),$.onfinish=()=>{$.cancel(),$=null,n.classList.remove("open"),n.hidden=!0,t&&(t.style.opacity="",t.style.pointerEvents="",ee(t,.9))}}else n.classList.remove("open"),n.hidden=!0,t&&(t.style.opacity="",t.style.pointerEvents="")}function ce(t,n){if(!t||!n)return;let e=0,o=0,s=0,a=0,i=0,m=0,c=0,h=0,l=0,d=0,v=0,f=0,b=null,y=null;const k=(u,q)=>{const A=Math.max(8,window.innerWidth-t.offsetWidth-8),j=Math.max(8,window.innerHeight-t.offsetHeight-8);return[Math.max(8,Math.min(A,u)),Math.max(8,Math.min(j,q))]},oe=()=>{if(b!==null){const V=i-c,J=m-h,ve=c,$e=h;c+=V*.2,h+=J*.2,l=c-ve,d=h-$e,f=Math.min(1,Math.hypot(l,d)*.055)}else{c+=l,h+=d,l*=.88,d*=.88;const[V,J]=k(c,h);V!==c&&(l=-l*.45,c=V,f=Math.min(1,f+.35)),J!==h&&(d=-d*.45,h=J,f=Math.min(1,f+.35)),f*=.91}v+=.28;const u=Math.sin(v)*f,q=Math.hypot(l,d),A=Math.min(.08,q*.0045),j=1+(Math.abs(l)>=Math.abs(d)?A:-A*.65)+u*.025,me=1+(Math.abs(d)>Math.abs(l)?A:-A*.65)-u*.025,fe=Math.max(-7,Math.min(7,-l*.42+u*2.2)),ge=Math.max(-5,Math.min(5,-d*.28-u*1.4)),he=Math.max(-7,Math.min(7,l*.34+u*1.8)),Q=18,H=Math.max(-9,Math.min(14,l*.85)),W=Math.max(-9,Math.min(14,d*.85)),we=Math.round(Q-H-W+u*5),be=Math.round(Q+H-W-u*5),xe=Math.round(Q+H+W+u*5),ye=Math.round(Q-H+W-u*5);t.style.left=`${c.toFixed(1)}px`,t.style.top=`${h.toFixed(1)}px`,t.style.borderRadius=`${Math.max(10,we)}px ${Math.max(10,be)}px ${Math.max(10,xe)}px ${Math.max(10,ye)}px`,t.style.setProperty("--qa-lx",`${Math.max(15,Math.min(85,50-l*2.2)).toFixed(1)}%`),t.style.setProperty("--qa-ly",`${Math.max(10,Math.min(85,25-d*2.2)).toFixed(1)}%`),t.style.transform=`rotate(${he.toFixed(2)}deg) skew(${fe.toFixed(2)}deg, ${ge.toFixed(2)}deg) scale(${j.toFixed(3)}, ${me.toFixed(3)})`,b!==null||q>.18||f>.025?y=requestAnimationFrame(oe):(y=null,t.style.transform="",t.style.borderRadius="")};n.addEventListener("pointerdown",u=>{if(u.target.closest("button")||u.pointerType==="mouse"&&u.button!==0)return;const q=t.getBoundingClientRect();t.classList.add("qa-dragged"),s=c=i=q.left,a=h=m=q.top,l=0,d=0,f=.25,t.style.left=`${s}px`,t.style.top=`${a}px`,t.style.bottom="auto",e=u.clientX,o=u.clientY,b=u.pointerId;try{n.setPointerCapture(u.pointerId)}catch{}y||(y=requestAnimationFrame(oe))}),n.addEventListener("pointermove",u=>{if(u.pointerId!==b)return;const[q,A]=k(s+(u.clientX-e),a+(u.clientY-o));i=q,m=A});const ne=u=>{if(u.pointerId===b){b=null;try{n.releasePointerCapture(u.pointerId)}catch{}f=Math.max(f,.55)}};n.addEventListener("pointerup",ne),n.addEventListener("pointercancel",ne)}function pe(t,n){let e=0,o=0,s=0,a=0,i=!1,m=null,c=!1;t.addEventListener("pointerdown",l=>{if(l.pointerType==="mouse"&&l.button!==0)return;const d=t.getBoundingClientRect();t.style.left=`${d.left}px`,t.style.top=`${d.top}px`,t.style.right="auto",t.style.bottom="auto",s=d.left,a=d.top,e=l.clientX,o=l.clientY,i=!1,c=!1,m=l.pointerId;try{t.setPointerCapture(l.pointerId)}catch{}}),t.addEventListener("pointermove",l=>{if(l.pointerId!==m)return;const d=l.clientX-e,v=l.clientY-o;if((Math.abs(d)>4||Math.abs(v)>4)&&(i=!0),!i)return;const f=Math.max(8,window.innerWidth-t.offsetWidth-8),b=Math.max(8,window.innerHeight-t.offsetHeight-8);t.style.left=`${Math.max(8,Math.min(f,s+d))}px`,t.style.top=`${Math.max(8,Math.min(b,a+v))}px`});const h=l=>{if(l.pointerId===m){m=null;try{t.releasePointerCapture(l.pointerId)}catch{}i&&(c=!0,setTimeout(()=>{c=!1},300))}};t.addEventListener("pointerup",h),t.addEventListener("pointercancel",h),t.addEventListener("click",l=>{if(l.preventDefault(),l.stopPropagation(),c||i){c=!1,i=!1;return}n()})}function ue(){re();let t=document.getElementById(x),n=document.getElementById(p);return n||(n=document.createElement("section"),n.id=p,n.hidden=!0,n.setAttribute("aria-label","On-Screen QA Toolkit"),n.innerHTML=`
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
            `,document.body.appendChild(n),n.querySelector(".qa-mini-btn")?.addEventListener("click",()=>{const e=n.classList.toggle("qa-mini"),o=n.querySelector(".qa-mini-btn");o&&(o.textContent=e?"Full":"Mini"),ee(n,.65)}),n.querySelector(".qa-close-btn")?.addEventListener("click",()=>{te(document.getElementById(x),n)}),ce(n,n.querySelector(".qa-head")),n.querySelectorAll("[data-qa-tab]").forEach(e=>{e.addEventListener("click",()=>{M=e.dataset.qaTab,n.querySelectorAll("[data-qa-tab]").forEach(o=>o.classList.toggle("active",o===e)),Y(),le(n.querySelector(".qa-body"))})})),t||(t=document.createElement("button"),t.id=x,t.type="button",t.textContent="QA Toolkit",F()&&(t.style.bottom="16px",t.style.right="16px"),document.body.appendChild(t),pe(t,()=>{n.classList.contains("open")?te(t,n):de(t,n)})),{fab:t,panel:n}}function U(){const t=ie(),n=document.getElementById(x),e=document.getElementById(p);if(!t){n&&(n.hidden=!0),e&&(e.classList.remove("open"),e.hidden=!0);return}const o=ue();o.fab.hidden=!1}window.addEventListener("load",U),window.addEventListener("storage",t=>{(!t.key||t.key===I)&&U()}),window.NotozSettingsStore&&window.NotozSettingsStore.subscribe([I],U)})();
