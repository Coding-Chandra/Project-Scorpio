(function(){"use strict";if(window.Capacitor&&typeof window.Capacitor.isNativePlatform=="function"&&window.Capacitor.isNativePlatform()||location.pathname.includes("android.html"))return;const s="switch-to-android-notif",c="notoz_android_notif_dismissed";function r(){return/android/i.test(navigator.userAgent||"")}function l(){return location.pathname.includes("/app/")?"./src/pages/android.html":"./app/src/pages/android.html"}function u(){const t=localStorage.getItem(c);return!(t&&(Date.now()-Number(t))/36e5<24)}function m(){const t=r(),i=t?"Switch to Notoz Android":"Notoz for Android",e=t?"Get 120Hz speed, biometric folder locks, and full offline sync.":"Official native app with biometric security and AMOLED optimization.",o=t?"Get APK":"Download",n=document.createElement("div");return n.id=s,n.setAttribute("role","status"),n.setAttribute("aria-live","polite"),n.innerHTML=`
      <div class="stan-icon-wrap" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9997.9993-.9997c.551 0 .9992.4486.9992.9997s-.4482.9997-.9992.9997m-11.046 0c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9997.9993-.9997c.5511 0 .9993.4486.9993.9997s-.4482.9997-.9993.9997m11.4045-6.02l1.9973-3.4592a.416.416 0 00-.1523-.5676.416.416 0 00-.5676.1524l-2.0223 3.503C15.5902 8.4116 13.8533 8.125 12 8.125c-1.8533 0-3.5902.2866-5.1366.825L4.8411 5.447a.416.416 0 00-.5676-.1524.416.416 0 00-.1523.5676l1.9973 3.4592C2.6889 10.9867 0 14.8091 0 19.3409h24c0-4.5318-2.6889-8.3542-6.1185-10.0195"/>
        </svg>
      </div>
      <div class="stan-content">
        <div class="stan-title">
          <span>${i}</span>
          <span class="stan-badge">APK</span>
        </div>
        <div class="stan-msg">${e}</div>
      </div>
      <div class="stan-actions">
        <button class="stan-btn-action" id="switchToAndroidActionBtn" type="button">${o}</button>
        <button class="stan-btn-close" id="switchToAndroidCloseBtn" type="button" aria-label="Dismiss">&times;</button>
      </div>
    `,n}function a(t){t&&(t.classList.remove("show"),t.classList.add("hide"),localStorage.setItem(c,String(Date.now())),setTimeout(()=>{try{t.remove()}catch{}},450))}function f(){if(document.getElementById(s))return;const i=m();document.body.appendChild(i),setTimeout(()=>{requestAnimationFrame(()=>{i.classList.add("show")})},1200);const e=i.querySelector("#switchToAndroidActionBtn");e&&e.addEventListener("click",()=>{a(i),window.location.href=l()});const o=i.querySelector("#switchToAndroidCloseBtn");o&&o.addEventListener("click",n=>{n.stopPropagation(),a(i)}),setTimeout(()=>{document.getElementById(s)&&a(i)},13200)}function d(){u()&&f()}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",d):d()})();
