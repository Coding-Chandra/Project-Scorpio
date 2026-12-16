(function(){"use strict";const S="notozApp_onscreen_toolkit",f="notozQaToolkitFab",p="notozQaToolkitPanel",N="notozQaToolkitStyles";let h="nav",_=null,q=0,O=performance.now(),$="--",x=!1;function z(){try{return localStorage.getItem(S)==="true"}catch{return!1}}function T(){if(document.getElementById(N))return;const o=document.createElement("style");o.id=N,o.textContent=`
            #${f} {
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
            #${f}:active { cursor: grabbing; }
            #${p} {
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
            #${p}.open {
                opacity: 1;
                pointer-events: auto;
                transform: translateX(-50%) translateY(0);
            }
            #${p}[hidden], #${f}[hidden] { display: none; }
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
        `,document.head.appendChild(o)}function u(o,a=!1){const t=!(a?localStorage.getItem(o)!=="false":localStorage.getItem(o)==="true");return localStorage.setItem(o,String(t)),window.dispatchEvent(new StorageEvent("storage",{key:o,newValue:String(t)})),t}function l(o,a=!1){const e=localStorage.getItem(o);return a?e!=="false":e==="true"}function n(o){const a=document.querySelector(`#${p} .qa-status`);a&&(a.textContent=o)}function k(){const o=document.querySelector(`#${p} .qa-body`),a=document.querySelector(`#${p} .qa-meta`);if(!o)return;if(a){const t=document.documentElement.getAttribute("data-ui")||"ios",r=document.documentElement.getAttribute("data-theme")||"dark";a.textContent=`${t}/${r} \xB7 ${$} fps \xB7 ${window.innerWidth}\xD7${window.innerHeight}`}const e=(t,r,s={})=>{const i=document.createElement("button");i.type="button",i.className=`qa-btn${s.active?" on":""}${s.warn?" warn":""}${s.span2?" qa-span-2":""}`,i.textContent=t,i.addEventListener("click",()=>{r(),k()}),o.appendChild(i)};if(o.innerHTML="",h==="nav")e("View: Folders",()=>{window.app?.goToMobileView?.("folders"),n("Switched to Folders")}),e("View: Notes",()=>{window.app?.goToMobileView?.("notes"),n("Switched to Notes")}),e("View: Editor",()=>{window.app?.goToMobileView?.("editor"),n("Switched to Editor")}),e("Open Settings",()=>{window.navigateToSettings?window.navigateToSettings():window.location.href="./settings.html"}),e("Open User Guide",()=>{window.location.href="./src/pages/guide.html"}),e("New Note",()=>{window.app?.createNewNote?.(),n("Created new note")}),e("New Folder",()=>{window.app?.createNewFolder?.(),n("Opened New Folder flow")}),e("Toggle Multi-Select",()=>{window.app?.toggleMultiSelect?.(),n("Toggled Multi-Select")}),e(`Uni Nav: ${l("notozApp_exp_uni_nav",!0)?"ON":"OFF"}`,()=>{const t=u("notozApp_exp_uni_nav",!0);window.app?.syncUniNavBar?.(),n(`Uni Nav ${t?"ON":"OFF"}`)},{active:l("notozApp_exp_uni_nav",!0)}),e(`Quick Folder: ${l("notozApp_exp_folder_switcher")?"ON":"OFF"}`,()=>{const t=u("notozApp_exp_folder_switcher");n(`Quick Folder ${t?"ON":"OFF"}`)},{active:l("notozApp_exp_folder_switcher")}),e(`Quick-Jump: ${l("notozApp_exp_quick_jump")?"ON":"OFF"}`,()=>{const t=u("notozApp_exp_quick_jump");n(`Quick-Jump ${t?"ON":"OFF"}`)},{active:l("notozApp_exp_quick_jump")}),e("Toggle Uni Collapse",()=>{document.body.classList.toggle("exp-uni-nav-collapsed"),n("Toggled Uni Nav collapsed state")});else if(h==="theme"){const t=document.documentElement.getAttribute("data-ui")||"ios",r=document.documentElement.getAttribute("data-theme")||"dark",s=document.documentElement.getAttribute("data-ios-glisse")==="true";["ios","md3e","nothing"].forEach(i=>{e(`UI: ${i.toUpperCase()}`,()=>{localStorage.setItem("ui-theme",i),document.documentElement.setAttribute("data-ui",i),window.GlisseIOS?.sync?.(),window.app?.syncUniNavBar?.(),n(`UI -> ${i}`)},{active:t===i})}),e(`Mode: ${r.toUpperCase()}`,()=>{const i=r==="dark"?"light":"dark";localStorage.setItem("notozApp_theme",i),document.documentElement.setAttribute("data-theme",i),window.GlisseIOS?.sync?.(),n(`Theme -> ${i}`)},{active:r==="dark"}),e(`Glisse: ${s?"ON":"OFF"}`,()=>{const i=s?"og":"glisse";localStorage.setItem("notozApp_lg_engine",i),localStorage.setItem("notozApp_glisse_ios_enabled","true"),window.GlisseIOS?.sync?.(),n(`Glass engine -> ${i}`)},{active:s}),e(`Readability: ${l("notozApp_glisse_readability_enabled")?"ON":"OFF"}`,()=>{const i=u("notozApp_glisse_readability_enabled");window.GlisseIOS?.sync?.(),n(`Glisse Readability ${i?"ON":"OFF"}`)},{active:l("notozApp_glisse_readability_enabled")}),e("Open Theme Page",()=>{window.location.href="./src/pages/theme.html"}),e("Open Wallpapers",()=>{window.location.href="./src/pages/wallpaper.html"})}else if(h==="popups")e("Update Pop-up",()=>{window.NotozUpdatePrompt?.preview?.({isStale:!1,remoteVer:"2.7.08"}),n("Opened Update Available pop-up")}),e("Stale Build Pop-up",()=>{window.NotozUpdatePrompt?.preview?.({isStale:!0,staleDays:36,remoteVer:null}),n("Opened Build Stale pop-up")},{warn:!0}),e("Alert Dialog",()=>{window.app?.showAlert?.("QA Alert","Testing standard alert dialog styling & contrast."),n("Opened Alert dialog")}),e("Confirm Dialog",()=>{window.app?.showConfirm?.("QA Confirm","Confirm action layout & button wrapping test."),n("Opened Confirm dialog")}),e("Prompt Dialog",()=>{window.app?.showPrompt?.("QA Prompt","Enter sample folder or note name:","Test Input"),n("Opened Prompt dialog")}),e("Profile Sheet",()=>{document.querySelector('#notozUniNavBar [data-uni-action="account"]')?.click(),n("Opened Profile sheet")}),e("Quick-Jump Sheet",()=>{const t=document.getElementById("notozUniNavBar");t&&t.dispatchEvent(new CustomEvent("contextmenu",{bubbles:!0,cancelable:!0})),n("Triggered Quick-Jump sheet")}),e("Folder Picker",()=>{document.querySelector(".folder-title-switcher, #mobileFolderTitleBtn")?.click(),n("Opened Folder picker")}),e("Account Dropdown",()=>{document.getElementById("accountBtn")&&window.app?.toggleDropdown?.(new MouseEvent("click"),"accountDropdown","accountBtn"),n("Toggled Account dropdown")}),e("Share Dropdown",()=>{window.app?.toggleShareDropdownFromMobile?.(new MouseEvent("click")),n("Toggled Share dropdown")}),e("Image Source Sheet",()=>{document.getElementById("imageSourceActionSheet")?.classList.add("active"),n("Opened Image Source sheet")}),e("Locked Folder PIN",()=>{window.LFEngine?.promptUnlock?.(),n("Triggered Locked Folder PIN prompt")}),e("Test Toast",()=>{window.showToast?.("QA Toolkit: Toast z-index & Uni Nav check"),n("Triggered Toast")}),e("Image Action Toast",()=>{const t=document.getElementById("imageActionToast"),r=document.getElementById("imageActionToastMessage");t&&r&&(r.textContent="QA: Image action toast check",t.hidden=!1,t.setAttribute("aria-hidden","false"),setTimeout(()=>{t.hidden=!0,t.setAttribute("aria-hidden","true")},2200)),n("Triggered Image Action Toast")});else if(h==="perf")e(`Reduce Anim: ${l("notozApp_perf_no_anim")?"ON":"OFF"}`,()=>{const t=u("notozApp_perf_no_anim");n(`Reduce Animations ${t?"ON":"OFF"}`)},{active:l("notozApp_perf_no_anim")}),e(`Disable Blur: ${l("notozApp_perf_no_blur")?"ON":"OFF"}`,()=>{const t=u("notozApp_perf_no_blur");n(`Disable Blur ${t?"ON":"OFF"}`)},{active:l("notozApp_perf_no_blur")}),e(`Disable Shadows: ${l("notozApp_perf_no_shadow")?"ON":"OFF"}`,()=>{const t=u("notozApp_perf_no_shadow");n(`Disable Shadows ${t?"ON":"OFF"}`)},{active:l("notozApp_perf_no_shadow")}),e(`Mic Wave: ${l("notozApp_mic_ani_enabled",!0)?"ON":"OFF"}`,()=>{const t=u("notozApp_mic_ani_enabled",!0);n(`Mic Wave ${t?"ON":"OFF"}`)},{active:l("notozApp_mic_ani_enabled",!0)}),e(`HFR HUD: ${l("notozApp_hfr_hud_enabled")?"ON":"OFF"}`,()=>{const t=u("notozApp_hfr_hud_enabled");window.__NOTOZ_SYNC_HUD?.(),n(`HFR HUD ${t?"ON":"OFF"}`)},{active:l("notozApp_hfr_hud_enabled")}),e("Force Sync UI",()=>{window.app?.updateAccountUI?.(),window.app?.syncUniNavBar?.(),window.GlisseIOS?.sync?.(),n("Re-synced Account, Uni Nav & Glisse")}),e("Purge Caches & Reload",async()=>{if("caches"in window){const t=await caches.keys();await Promise.all(t.map(r=>caches.delete(r)))}window.location.reload()},{warn:!0}),e("Hide QA Toolkit",()=>{localStorage.setItem(S,"false"),F()},{warn:!0});else if(h==="state"){const t=Array.isArray(window.app?.notes)?window.app.notes:[],r=Array.isArray(window.app?.folders)?window.app.folders:[],s=t.filter(c=>c.synced===!1||c.offline===!0).length;let i=0;for(let c=0;c<localStorage.length;c+=1){const y=localStorage.key(c)||"";i+=(y.length+(localStorage.getItem(y)||"").length)*2}const d=document.createElement("div");d.className="qa-stat-box qa-span-2",d.textContent=`Notes: ${t.length} (${s} pending) \xB7 Folders: ${r.length} \xB7 localStorage: ${localStorage.length} keys (${(i/1024).toFixed(1)} KB)`,o.appendChild(d);const m=document.createElement("input");m.type="search",m.className="qa-input qa-span-2",m.placeholder="Filter localStorage keys...",o.appendChild(m);const v=document.createElement("div");v.className="qa-ls-list qa-span-2",o.appendChild(v);const E=()=>{const c=m.value.trim().toLowerCase();v.innerHTML="";const y=[];for(let g=0;g<localStorage.length;g+=1){const b=localStorage.key(g);if(!b)continue;const w=localStorage.getItem(b)||"";(!c||b.toLowerCase().includes(c)||w.toLowerCase().includes(c))&&y.push([b,w])}y.sort((g,b)=>g[0].localeCompare(b[0])).slice(0,40).forEach(([g,b])=>{const w=document.createElement("div");w.className="qa-ls-row",w.innerHTML='<div class="qa-ls-info"><div class="qa-ls-k"></div><div class="qa-ls-v"></div></div>',w.querySelector(".qa-ls-k").textContent=g,w.querySelector(".qa-ls-v").textContent=b.slice(0,80);const A=document.createElement("button");A.type="button",A.className="qa-close",A.textContent="Del",A.addEventListener("click",()=>{localStorage.removeItem(g),n(`Removed ${g}`),E()}),w.appendChild(A),v.appendChild(w)})};m.addEventListener("input",E),E(),e("Reset Update Snooze",()=>{localStorage.removeItem("notozApp_update_prompt_dismissed_ver"),localStorage.removeItem("notozApp_stale_prompt_dismissed_at"),n("Cleared update/stale snooze")}),e("Copy Snapshot JSON",async()=>{const c={ts:new Date().toISOString(),ui:document.documentElement.getAttribute("data-ui"),theme:document.documentElement.getAttribute("data-theme"),glisse:document.documentElement.getAttribute("data-ios-glisse"),viewport:`${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}x`,notes:t.length,folders:r.length,pending:s,online:navigator.onLine};try{await navigator.clipboard.writeText(JSON.stringify(c,null,2)),n("Copied QA snapshot JSON")}catch{n("Clipboard write blocked")}})}else h==="dom"&&(e(`Outlines: ${x?"ON":"OFF"}`,()=>{x=!x,document.documentElement.classList.toggle("qa-layout-outlines",x),n(`Layout outlines ${x?"ON":"OFF"}`)},{active:x}),e("Check Overflow",()=>{const t=window.innerWidth,r=[];document.querySelectorAll("body *").forEach(s=>{if(s.closest(`#${p}`)||s.closest(`#${f}`))return;const i=s.getBoundingClientRect();i.width>0&&i.right>t+2&&r.push(s.tagName.toLowerCase()+(s.id?`#${s.id}`:""))}),n(r.length?`Overflow (${r.length}): ${r.slice(0,3).join(", ")}`:`No horizontal overflow (<= ${t}px)`)}),e("Viewport Probe",()=>{const t=window.visualViewport?`vv=${Math.round(window.visualViewport.height)}px`:"no-vv";n(`${window.innerWidth}\xD7${window.innerHeight} @${window.devicePixelRatio}x \xB7 ${t} \xB7 online=${navigator.onLine}`)}),e("Clear Outlines",()=>{x=!1,document.documentElement.classList.remove("qa-layout-outlines"),n("Cleared layout outlines")}))}function C(o){_&&cancelAnimationFrame(_),q=0,O=performance.now();const a=e=>{if(!o.classList.contains("open")){_=null;return}if(q+=1,e-O>=600){$=String(Math.round(q*1e3/(e-O))),q=0,O=e;const t=o.querySelector(".qa-meta");if(t){const r=document.documentElement.getAttribute("data-ui")||"ios",s=document.documentElement.getAttribute("data-theme")||"dark";t.textContent=`${r}/${s} \xB7 ${$} fps \xB7 ${window.innerWidth}\xD7${window.innerHeight}`}}_=requestAnimationFrame(a)};_=requestAnimationFrame(a)}function I(o,a){let e=0,t=0,r=14,s=136,i=!1;o.addEventListener("pointerdown",d=>{o.setPointerCapture(d.pointerId),e=d.clientX,t=d.clientY,r=parseFloat(o.style.right||"14"),s=parseFloat(o.style.bottom||"136"),i=!1}),o.addEventListener("pointermove",d=>{if(!o.hasPointerCapture(d.pointerId))return;const m=d.clientX-e,v=d.clientY-t;(Math.abs(m)>5||Math.abs(v)>5)&&(i=!0),i&&(o.style.right=`${Math.max(8,Math.min(window.innerWidth-70,r-m))}px`,o.style.bottom=`${Math.max(16,Math.min(window.innerHeight-60,s-v))}px`)}),o.addEventListener("pointerup",d=>{o.hasPointerCapture(d.pointerId)&&o.releasePointerCapture(d.pointerId),i||a()})}function L(){T();let o=document.getElementById(f),a=document.getElementById(p);return a||(a=document.createElement("section"),a.id=p,a.hidden=!0,a.setAttribute("aria-label","On-Screen QA Toolkit"),a.innerHTML=`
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
            `,document.body.appendChild(a),a.querySelector(".qa-close")?.addEventListener("click",()=>{a.classList.remove("open"),setTimeout(()=>{a.classList.contains("open")||(a.hidden=!0)},200)}),a.querySelectorAll("[data-qa-tab]").forEach(e=>{e.addEventListener("click",()=>{h=e.dataset.qaTab,a.querySelectorAll("[data-qa-tab]").forEach(t=>t.classList.toggle("active",t===e)),k()})})),o||(o=document.createElement("button"),o.id=f,o.type="button",o.textContent="QA Toolkit",document.body.appendChild(o),I(o,()=>{a.classList.contains("open")?(a.classList.remove("open"),setTimeout(()=>{a.classList.contains("open")||(a.hidden=!0)},200)):(a.hidden=!1,k(),requestAnimationFrame(()=>{a.classList.add("open"),C(a)}))})),{fab:o,panel:a}}function F(){const o=z(),a=document.getElementById(f),e=document.getElementById(p);if(!o){a&&(a.hidden=!0),e&&(e.classList.remove("open"),e.hidden=!0);return}const t=L();t.fab.hidden=!1}window.addEventListener("load",F),window.addEventListener("storage",o=>{(!o.key||o.key===S)&&F()}),window.NotozSettingsStore&&window.NotozSettingsStore.subscribe([S],F)})();
