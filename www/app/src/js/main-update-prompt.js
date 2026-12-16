(function(){"use strict";const z="https://github.com/Coding-Chandra/Project-Scorpio/releases/download/ota/latest.json",v="notozApp_update_prompt_dismissed_ver",h="notozApp_stale_prompt_dismissed_at",l="notozMainUpdateModal";function S(t,i){const o=String(t||"").replace(/^v/i,"").split(".").map(Number),n=String(i||"").replace(/^v/i,"").split(".").map(Number);for(let a=0;a<Math.max(o.length,n.length);a+=1){const r=o[a]||0,e=n[a]||0;if(r!==e)return r>e}return!1}async function w(){let t=window.__NOTOZ_VERSION||"2.7.07",i=null;try{const o=await fetch("../version.json",{cache:"no-store"});if(o.ok){const n=await o.json();n.version&&(t=n.version),n["date-last-build"]&&(i=n["date-last-build"])}}catch{}try{const o=window.Capacitor?.Plugins||{};if(o.CapacitorUpdater?.current){const n=await o.CapacitorUpdater.current();n?.bundle?.version&&n.bundle.version!=="builtin"&&(t=n.bundle.version)}}catch{}return{version:String(t).replace(/^v/i,""),buildDate:i}}function _(){if(document.getElementById("notozMainUpdateStyles"))return;const t=document.createElement("style");t.id="notozMainUpdateStyles",t.textContent=`
            #${l} {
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
            #${l}.open {
                opacity: 1;
                pointer-events: auto;
            }
            #${l}[hidden] {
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
            #${l}.open .notoz-upd-card {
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
        `,document.head.appendChild(t)}function x({isStale:t,staleDays:i,currentVer:o,buildDate:n,remoteVer:a,changelog:r}){_();let e=document.getElementById(l);e&&e.remove(),e=document.createElement("div"),e.id=l,e.hidden=!0,e.setAttribute("role","dialog"),e.setAttribute("aria-modal","true"),e.setAttribute("aria-labelledby","notozUpdTitle");const d=!!a,g=t?"notoz-upd-badge stale":"notoz-upd-badge",f=t?`Build Stale \xB7 ${i}d old`:`Update Available \xB7 v${a}`,s=d&&t?`Update to v${a}`:d?`Notoz v${a} is ready`:"Your build is stale",p=d?`You're on v${o}${n?` (built ${n})`:""}. Update now for the latest improvements and fixes.`:`This build (v${o}, built ${n}) is over a month old. Check Updates in Settings for the latest release.`,u=Array.isArray(r)&&r.length?`<ul class="notoz-upd-notes">${r.slice(0,3).map(c=>`<li>${String(c).replace(/[<>&]/g,b=>({"<":"&lt;",">":"&gt;","&":"&amp;"})[b])}</li>`).join("")}</ul>`:"";e.innerHTML=`
            <div class="notoz-upd-card">
                <span class="${g}">${f}</span>
                <h2 id="notozUpdTitle" class="notoz-upd-title">${s}</h2>
                <p class="notoz-upd-meta">${p}</p>
                ${u}
                <div class="notoz-upd-actions">
                    <button type="button" class="notoz-upd-btn notoz-upd-btn-primary" id="notozUpdOpenBtn">
                        ${d?"Update Now":"Check for Updates"}
                    </button>
                    <button type="button" class="notoz-upd-btn notoz-upd-btn-secondary" id="notozUpdLaterBtn">
                        Remind Me Later
                    </button>
                </div>
            </div>
        `;const m=()=>{e.classList.remove("open");try{d&&localStorage.setItem(v,a),t&&localStorage.setItem(h,String(Date.now()))}catch{}setTimeout(()=>{e.classList.contains("open")||e.remove()},240)};e.addEventListener("click",c=>{c.target===e&&m()}),document.addEventListener("keydown",function c(b){b.key==="Escape"&&(document.removeEventListener("keydown",c),m())}),document.body.appendChild(e),e.querySelector("#notozUpdOpenBtn")?.addEventListener("click",()=>{m(),typeof window.navigateToSettings=="function"?window.navigateToSettings():window.location.href="./settings.html"}),e.querySelector("#notozUpdLaterBtn")?.addEventListener("click",m),e.hidden=!1,requestAnimationFrame(()=>e.classList.add("open"))}async function y(){if(localStorage.getItem("app_notifications_disabled")==="true")return;const{version:t,buildDate:i}=await w();let o=!1,n=0;if(i){const s=Date.parse(i);Number.isNaN(s)||(n=Math.floor((Date.now()-s)/864e5),o=n>30)}let a=null,r=[];if(navigator.onLine)try{const s=await fetch(z,{cache:"no-store"});if(s.ok){const p=await s.json(),u=String(p.version||"").replace(/^v/i,"");u&&S(u,t)&&(a=u,Array.isArray(p.changelog)&&(r=p.changelog))}}catch{}const e=localStorage.getItem(v),d=Number(localStorage.getItem(h)||0),g=o&&Date.now()-d>6048e5,f=!!(a&&a!==e);(f||g)&&x({isStale:o,staleDays:n,currentVer:t,buildDate:i,remoteVer:f?a:null,changelog:r})}window.NotozUpdatePrompt={preview(t={}){x({isStale:!!t.isStale,staleDays:t.staleDays||34,currentVer:t.currentVer||"2.7.07",buildDate:t.buildDate||"2026-11-10",remoteVer:t.remoteVer!==void 0?t.remoteVer:"2.7.08",changelog:t.changelog||["Universal Bottom Nav Bar icon-only mode & live PFP","Dynamic User Guide carousels & offline Settings fix","On-Screen QA Toolkit for live testing"]})},runCheck:y},window.addEventListener("load",()=>{setTimeout(()=>{y().catch(()=>{})},2500)})})();
