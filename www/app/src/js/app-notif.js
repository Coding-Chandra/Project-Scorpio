function shouldShowNotifications(r="info"){return localStorage.getItem("app_notifications_disabled")!=="true"&&localStorage.getItem(`app_notification_${r}_disabled`)!=="true"}function showNotification(r,m,a="info"){if(!shouldShowNotifications(a))return;let o=document.getElementById("notification-container");o||(o=document.createElement("div"),o.id="notification-container",o.style.cssText=`
            position: fixed; top: max(16px, calc(var(--android-inset-top, env(safe-area-inset-top, 0px)) + 6px)); left: 20px; right: 20px;
            z-index: 10000; pointer-events: none; display: flex;
            flex-direction: column; gap: 12px;
        `,document.body.appendChild(o));const g=2,u=o.children;if(u.length>=g){const e=u[0];e._timeout&&clearTimeout(e._timeout),e.remove()}const t=document.createElement("div");t.className="notif";let l="var(--transparent)",c="var(--text-main)";a==="success"?(l="var(--notification-bg)",c="var(--text-main)"):a==="error"&&(l="var(--accent1)",c="var(--md-error-text, var(--text-main))"),t.style.cssText=`
        background: ${l};
        color: ${c};
    `,t.innerHTML=`
        <button class="notif-close" type="button" aria-label="Dismiss notification">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
            <line x1="6" y1="6" x2="18" y2="18"/>
            <line x1="18" y1="6" x2="6" y2="18"/>
            </svg>
        </button>
        <div style="font-weight: 600; margin-bottom: 2px; display: flex; align-items: center; gap: 8px;">
            ${a==="success"||a==="error"?`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <path d="M12 2a4 4 0 0 0-4 4c0 2.38-1.19 4.39-2.3 6.09C4.65 13.7 3.5 15.28 3.5 17.5a2.5 2.5 0 0 0 2.5 2.5h12a2.5 2.5 0 0 0 2.5-2.5c0-2.22-1.15-3.8-2.2-5.41C17.19 10.39 16 8.38 16 6a4 4 0 0 0-4-4zm-3 19a3 3 0 0 0 6 0z"/>
                </svg>`:"\u2139"}
            <span></span>
        </div>
        <div class="notif-message" style="opacity: 0.9; font-size: 13px; margin-left: 24px;"></div>
    `,t.querySelector('div[style*="font-weight"] span').textContent=String(r??""),t.querySelector(".notif-message").textContent=String(m??""),o.appendChild(t),AnimationUtils.toast(t,"in");const d=()=>{t._timeout&&clearTimeout(t._timeout),AnimationUtils.toast(t,"out",()=>t.remove())};t._timeout=setTimeout(d,4e3),t.addEventListener("click",()=>{if(t.dataset.suppressClick==="true"){delete t.dataset.suppressClick;return}d()});const p=t.querySelector(".notif-close");p&&(p.addEventListener("click",e=>{e.stopPropagation(),d()}),p.addEventListener("pointerdown",e=>e.stopPropagation()));const x=80,v=.5;let i=null;t.addEventListener("pointerdown",e=>{e.target.closest(".notif-close")||(i={pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,startTime:Date.now(),currentX:0,axis:null},t.setPointerCapture?.(e.pointerId))}),t.addEventListener("pointermove",e=>{if(!i||i.pointerId!==e.pointerId)return;const n=e.clientX-i.startX,s=e.clientY-i.startY;if(i.axis===null){if(Math.abs(n)<6&&Math.abs(s)<6)return;i.axis=Math.abs(n)>Math.abs(s)?"x":"y",i.axis==="x"&&t.classList.add("dragging")}i.axis==="x"&&(i.currentX=n,t.style.transform=`translateX(${n}px)`,t.style.opacity=String(Math.max(1-Math.abs(n)/250,.3)))});const f=e=>{if(!i||i.pointerId!==e.pointerId)return;const{currentX:n,startTime:s,axis:h}=i,w=Math.abs(n)/Math.max(Date.now()-s,1);i=null,t.classList.remove("dragging"),h==="x"&&(Math.abs(n)>6&&(t.dataset.suppressClick="true"),Math.abs(n)>x||w>v?(t._timeout&&clearTimeout(t._timeout),t.style.transform="",t.style.setProperty("--drag-x",`${n}px`),(n>0?AnimationUtils.swipeOutRight:AnimationUtils.swipeOutLeft)(t,250,()=>t.remove())):(t.style.transform="translateX(0)",t.style.opacity="1"))};t.addEventListener("pointerup",f),t.addEventListener("pointercancel",f)}window.showNotification=showNotification;
