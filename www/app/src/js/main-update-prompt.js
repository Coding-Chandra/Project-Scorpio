(function(){"use strict";if(window.self!==window.top)return;const z="https://github.com/Coding-Chandra/Project-Scorpio/releases/download/ota/latest.json",v="notozApp_stale_prompt_dismissed_at",S=30,k=10080*60*1e3,d="notozMainUpdateModal";function E(t,i){const o=String(t||"").replace(/^v/i,"").split(".").map(Number),n=String(i||"").replace(/^v/i,"").split(".").map(Number);for(let a=0;a<Math.max(o.length,n.length);a+=1){const r=o[a]||0,e=n[a]||0;if(r!==e)return r>e}return!1}async function L(){let t=window.__NOTOZ_VERSION||"2.7.07",i=null;try{const o=await fetch("../version.json",{cache:"no-store"});if(o.ok){const n=await o.json();n.version&&(t=n.version),n["date-last-build"]&&(i=n["date-last-build"])}}catch{}try{const o=window.Capacitor?.Plugins||{};if(o.CapacitorUpdater?.current){const n=await o.CapacitorUpdater.current();n?.bundle?.version&&n.bundle.version!=="builtin"&&(t=n.bundle.version)}}catch{}return{version:String(t).replace(/^v/i,""),buildDate:i}}function U(){if(document.getElementById("notozMainUpdateStyles"))return;const t=document.createElement("style");t.id="notozMainUpdateStyles",t.textContent=`
            #${d} {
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
            #${d}.open {
                opacity: 1;
                pointer-events: auto;
            }
            #${d}[hidden] {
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
            #${d}.open .notoz-upd-card {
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
            /* MD3E theme alignment */
            html[data-ui="md3e"] .notoz-upd-card {
                border-radius: 28px;
                border: none;
                background: color-mix(in srgb, rgb(var(--md-seed, 103, 80, 164)) 12%, var(--bg-main, #1c1b1f));
                font-family: "Google Sans", "Inter", system-ui, sans-serif;
            }
            html[data-ui="md3e"] .notoz-upd-btn {
                border-radius: 999px;
            }
            html[data-ui="md3e"] .notoz-upd-btn-primary {
                background: rgb(var(--md-seed, 103, 80, 164));
            }
            /* Nothing OS theme alignment */
            html[data-ui="nothing"] .notoz-upd-card {
                border-radius: 18px;
                border: 1px dashed var(--sep, rgba(128, 128, 128, 0.35));
            }
            html[data-ui="nothing"] .notoz-upd-title {
                font-family: "NType82", "Space Mono", ui-monospace, monospace;
            }
            html[data-ui="nothing"] .notoz-upd-btn-primary {
                background: #d71921;
            }
            /* Glisse iOS Liquid Glass alignment */
            html[data-ui="ios"][data-ios-glisse="true"] .notoz-upd-card {
                background: color-mix(in srgb, var(--bg-secondary, #1c1c1e) 68%, transparent);
                backdrop-filter: blur(28px) saturate(180%);
                -webkit-backdrop-filter: blur(28px) saturate(180%);
                box-shadow:
                    inset 0 1px 0 rgba(255, 255, 255, 0.24),
                    0 24px 60px rgba(0, 0, 0, 0.42);
            }
        `,document.head.appendChild(t)}function x({isStale:t,staleDays:i,currentVer:o,buildDate:n,remoteVer:a,changelog:r}){U();let e=document.getElementById(d);e&&e.remove(),e=document.createElement("div"),e.id=d,e.hidden=!0,e.setAttribute("role","dialog"),e.setAttribute("aria-modal","true"),e.setAttribute("aria-labelledby","notozUpdTitle");const l=!!a,b=t?"notoz-upd-badge stale":"notoz-upd-badge",m=t?`Build Stale \xB7 ${i}d old`:`Update Available \xB7 v${a}`,s=l&&t?`Update to v${a}`:l?`Notoz v${a} is ready`:"Your build is stale",p=l?`You're on v${o}${n?` (built ${n})`:""}. Update now for the latest improvements and fixes.`:`This build (v${o}, built ${n}) is over a month old. Check Updates in Settings for the latest release.`,u=Array.isArray(r)&&r.length?`<ul class="notoz-upd-notes">${r.slice(0,3).map(c=>`<li>${String(c).replace(/[<>&]/g,h=>({"<":"&lt;",">":"&gt;","&":"&amp;"})[h])}</li>`).join("")}</ul>`:"";e.innerHTML=`
            <div class="notoz-upd-card">
                <span class="${b}">${m}</span>
                <h2 id="notozUpdTitle" class="notoz-upd-title">${s}</h2>
                <p class="notoz-upd-meta">${p}</p>
                ${u}
                <div class="notoz-upd-actions">
                    <button type="button" class="notoz-upd-btn notoz-upd-btn-primary" id="notozUpdOpenBtn">
                        ${l?"Update Now":"Check for Updates"}
                    </button>
                    <button type="button" class="notoz-upd-btn notoz-upd-btn-secondary" id="notozUpdLaterBtn">
                        Remind Me Later
                    </button>
                </div>
            </div>
        `;const g=()=>{e.classList.remove("open");try{t&&!l&&localStorage.setItem(v,String(Date.now()))}catch{}setTimeout(()=>{e.classList.contains("open")||e.remove()},240)};e.addEventListener("click",c=>{c.target===e&&g()}),document.addEventListener("keydown",function c(h){h.key==="Escape"&&(document.removeEventListener("keydown",c),g())}),document.body.appendChild(e),e.querySelector("#notozUpdOpenBtn")?.addEventListener("click",()=>{g(),/\/settings\.html$/i.test(window.location.pathname)?(window.openMobileSettingsPage?.("updates"),window.openDesktopSettingsSection?.("updates"),setTimeout(()=>{document.getElementById("checkUpdateBtn")?.click(),document.getElementById("desktopCheckUpdateBtn")?.click()},120)):typeof window.navigateToSettings=="function"?window.navigateToSettings():window.location.href="./settings.html?section=updates"}),e.querySelector("#notozUpdLaterBtn")?.addEventListener("click",g),e.hidden=!1,requestAnimationFrame(()=>e.classList.add("open"))}async function y(){if(localStorage.getItem("app_notifications_disabled")==="true"||localStorage.getItem("notozApp_update_popups_enabled")==="false")return;const{version:t,buildDate:i}=await L();let o=!1,n=0;if(i){const s=Date.parse(i);Number.isNaN(s)||(n=Math.floor((Date.now()-s)/864e5),o=n>S)}let a=null,r=[];if(navigator.onLine)try{const s=await fetch(z,{cache:"no-store"});if(s.ok){const p=await s.json(),u=String(p.version||"").replace(/^v/i,"");u&&E(u,t)&&(a=u,Array.isArray(p.changelog)&&(r=p.changelog))}}catch{}const e=!!(a||o);document.documentElement.classList.toggle("has-update-available",e);const l=Number(localStorage.getItem(v)||0),b=o&&Date.now()-l>k,m=!!a;(m||b)&&!document.getElementById(d)&&x({isStale:o,staleDays:n,currentVer:t,buildDate:i,remoteVer:m?a:null,changelog:r})}let w=0;function f(){const t=Date.now();t-w<15e3||(w=t,y().catch(()=>{}))}window.NotozUpdatePrompt={preview(t={}){document.documentElement.classList.add("has-update-available"),x({isStale:!!t.isStale,staleDays:t.staleDays||34,currentVer:t.currentVer||"2.7.07",buildDate:t.buildDate||"2026-11-10",remoteVer:t.remoteVer!==void 0?t.remoteVer:"2.7.22",changelog:t.changelog||["Universal Bottom Nav Bar icon-only mode & live PFP","Dynamic User Guide carousels & offline Settings fix","On-Screen QA Toolkit for live testing"]})},runCheck:y},document.readyState==="loading"?document.addEventListener("DOMContentLoaded",f,{once:!0}):f(),window.addEventListener("online",f),document.addEventListener("visibilitychange",()=>{document.hidden||f()})})();
