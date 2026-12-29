(function(){"use strict";const m=typeof window.Capacitor<"u"&&typeof window.Capacitor.isNativePlatform=="function"&&window.Capacitor.isNativePlatform(),d=new URLSearchParams(window.location.search).has("splash")||window.__FORCE_SPLASH;if(!m&&!d){const t=document.getElementById("notoz-splash");t&&t.parentNode&&t.parentNode.removeChild(t);return}if(sessionStorage.getItem("notoz_splash_shown")==="1"&&!d){window.Capacitor?.Plugins?.SplashScreen&&window.Capacitor.Plugins.SplashScreen.hide({fadeOutDuration:150}).catch(()=>{});const t=document.getElementById("notoz-splash");t&&t.parentNode&&t.parentNode.removeChild(t);return}const w={N:["10001","11001","10101","10011","10001","10001","10001"],O:["01110","10001","10001","10001","10001","10001","01110"],T:["11111","00100","00100","00100","00100","00100","00100"],Z:["11111","00001","00010","00100","01000","10000","11111"]},r="NOTOZ",v=1300,f=760;let n=null;function g(){let u="",h=6;for(let a=0;a<r.length;a++){const c=w[r[a]];for(let i=0;i<c.length;i++)for(let s=0;s<c[i].length;s++)if(c[i][s]==="1"){const _=h+s*10,C=6+i*10,N=(.15+a*.085+s*.015+i*.01).toFixed(3);u+=`<circle class="notoz-ink-dot" cx="${_}" cy="${C}" r="${4.2}" style="animation-delay:${N}s" />`}h+=66}return u}function S(){let e="";for(let o=0;o<13;o++){const p=(.5+o*.022).toFixed(3);e+=`<span class="notoz-ink-spacer-dot" style="animation-delay:${p}s"></span>`}return e}function z(){const t=document.getElementById("notoz-splash");t&&t.parentNode&&t.parentNode.removeChild(t);const e=document.createElement("div");return e.id="notoz-splash",e.setAttribute("role","dialog"),e.setAttribute("aria-label","Notoz Launch Screen"),e.innerHTML=`
      <div class="notoz-ink-grain" aria-hidden="true"></div>
      <div class="notoz-ink-halo" aria-hidden="true"></div>

      <div class="notoz-ink-stage" aria-hidden="true">
        <svg class="notoz-ink-wordmark" viewBox="0 0 326 72" fill="none" xmlns="http://www.w3.org/2000/svg">
          ${g()}
        </svg>

        <div class="notoz-ink-spacers">
          ${S()}
        </div>

        <div class="notoz-ink-pills">
          <div class="notoz-ink-pill"></div>
          <div class="notoz-ink-pill"></div>
          <div class="notoz-ink-pill"></div>
        </div>
      </div>

      <div class="notoz-ink-hint">Tap to continue</div>
    `,document.body.appendChild(e),e}function l(){n&&(clearTimeout(n),n=null);const t=z();setTimeout(()=>{window.__NOTOZ_HAPTICS?.impact&&window.__NOTOZ_HAPTICS.impact("LIGHT")},150),window.Capacitor?.Plugins?.SplashScreen&&window.Capacitor.Plugins.SplashScreen.hide({fadeOutDuration:200}).catch(()=>{});let e=!1;function o(){e||(e=!0,n&&(clearTimeout(n),n=null),sessionStorage.setItem("notoz_splash_shown","1"),t.classList.add("is-zooming-out"),setTimeout(()=>{t.parentNode&&t.parentNode.removeChild(t),window.dispatchEvent(new CustomEvent("notoz-splash-complete"))},f))}n=setTimeout(o,v),t.addEventListener("click",o),t.addEventListener("touchstart",o,{passive:!0})}window.playNotozSplash=function(){sessionStorage.removeItem("notoz_splash_shown"),window.__FORCE_SPLASH=!0,l()},document.readyState==="loading"?document.addEventListener("DOMContentLoaded",l,{once:!0}):l()})();
