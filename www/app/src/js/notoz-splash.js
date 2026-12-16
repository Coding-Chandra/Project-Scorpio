(function(){"use strict";const z=typeof window.Capacitor<"u"&&typeof window.Capacitor.isNativePlatform=="function"&&window.Capacitor.isNativePlatform(),g=new URLSearchParams(window.location.search).has("splash")||window.__FORCE_SPLASH;if(!z&&!g){const t=document.getElementById("notoz-splash");t&&t.parentNode&&t.parentNode.removeChild(t);return}if(sessionStorage.getItem("notoz_splash_shown")==="1"&&!g){window.Capacitor?.Plugins?.SplashScreen&&window.Capacitor.Plugins.SplashScreen.hide({fadeOutDuration:150}).catch(()=>{});const t=document.getElementById("notoz-splash");t&&t.parentNode&&t.parentNode.removeChild(t);return}function T(){let t=document.getElementById("notoz-splash");return t||(t=document.createElement("div"),t.id="notoz-splash",t.setAttribute("role","dialog"),t.setAttribute("aria-label","Notoz Launch Screen"),t.innerHTML=`
      <div class="notoz-ambient-glow"></div>
      <canvas id="notoz-spark-canvas"></canvas>

      <div class="notoz-stage">
        <!-- 1. The Notepad Logo Card (Sketches ink lines, then morphs) -->
        <div class="notoz-card">
          <div class="notoz-card-header">
            <span class="notoz-card-badge">Notoz</span>
            <div class="notoz-card-dots">
              <div class="notoz-card-dot"></div>
              <div class="notoz-card-dot"></div>
              <div class="notoz-card-dot"></div>
            </div>
          </div>
          <div class="notoz-card-lines">
            <div class="notoz-card-line"></div>
            <div class="notoz-card-line"></div>
            <div class="notoz-card-line"></div>
          </div>
        </div>

        <!-- 2. The 3D Folded Ribbon "N" -->
        <div class="notoz-n-wrap">
          <!-- Backlight beam & radiant glow coming through behind the N -->
          <div class="notoz-backlight-burst"></div>
          <div class="notoz-backlight-core"></div>
          <div class="notoz-backlight-streak"></div>

          <svg class="notoz-n-svg" viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="notozNLeft" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#D71921"/>
                <stop offset="100%" stop-color="#A01018"/>
              </linearGradient>
              <linearGradient id="notozNRight" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#D71921"/>
                <stop offset="100%" stop-color="#A01018"/>
              </linearGradient>
              <linearGradient id="notozNDiag" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#FF2A34"/>
                <stop offset="40%" stop-color="#D71921"/>
                <stop offset="100%" stop-color="#8A0010"/>
              </linearGradient>
              <filter id="notozNShadow" x="-25%" y="-25%" width="155%" height="155%">
                <feDropShadow dx="-5" dy="6" stdDeviation="5" flood-color="#000000" flood-opacity="0.88"/>
              </filter>
            </defs>

            <!-- Left vertical ribbon with subtle arc bottom -->
            <path d="M42,50 L74,50 L74,250 C62,251 52,251.5 42,252 Z" fill="url(#notozNLeft)"/>

            <!-- Right vertical ribbon with subtle arc bottom -->
            <path d="M126,50 L158,50 L158,252 C148,251.5 138,251 126,250 Z" fill="url(#notozNRight)"/>

            <!-- Diagonal folded ribbon with 3D drop shadow -->
            <path d="M42,50 L74,50 L158,252 C146,251.5 136,250.5 126,249 L42,50 Z" fill="url(#notozNDiag)" filter="url(#notozNShadow)"/>
          </svg>
        </div>

        <!-- 3. The "NOTOZ" Wordmark & Subtitle -->
        <div class="notoz-wordmark-wrap">
          <span class="notoz-wordmark-title">NOTOZ</span>
          <span class="notoz-wordmark-sub">Notes &bull; Thoughts &bull; Focus</span>
        </div>
      </div>

      <div class="notoz-skip-hint">Tap to continue</div>
    `,document.body.appendChild(t),t)}function S(){try{const t=window.AudioContext||window.webkitAudioContext;if(!t)return;const o=new t;o.state==="suspended"&&o.resume().catch(()=>{});const a=o.currentTime,e=a+.05,n=o.createOscillator(),s=o.createGain();n.type="triangle",n.frequency.setValueAtTime(460,e),n.frequency.exponentialRampToValueAtTime(110,e+.06),s.gain.setValueAtTime(.42,e),s.gain.exponentialRampToValueAtTime(.001,e+.07),n.connect(s),s.connect(o.destination),n.start(e),n.stop(e+.07),setTimeout(()=>{window.__NOTOZ_HAPTICS?.impact&&window.__NOTOZ_HAPTICS.impact("LIGHT")},50);const d=a+.85,r=o.createOscillator(),c=o.createGain();r.type="sine",r.frequency.setValueAtTime(65,d),r.frequency.exponentialRampToValueAtTime(36,d+1.25),c.gain.setValueAtTime(.72,d),c.gain.exponentialRampToValueAtTime(1e-4,d+1.4),r.connect(c),c.connect(o.destination),r.start(d),r.stop(d+1.4);const f=a+1.38;[587.33,739.99,880,1174.66].forEach((v,i)=>{const p=f+i*.075,h=o.createOscillator(),m=o.createGain();h.type="sine",h.frequency.setValueAtTime(v,p),m.gain.setValueAtTime(.12,p),m.gain.exponentialRampToValueAtTime(1e-4,p+.65),h.connect(m),m.connect(o.destination),h.start(p),h.stop(p+.65)}),setTimeout(()=>{window.__NOTOZ_HAPTICS?.impact&&window.__NOTOZ_HAPTICS.impact("MEDIUM")},1380)}catch{}}let u=null;function y(t){if(!t)return;const o=t.getContext("2d");if(!o)return;let a=t.width=window.innerWidth,e=t.height=window.innerHeight;const n=()=>{a=t.width=window.innerWidth,e=t.height=window.innerHeight};window.addEventListener("resize",n);const s=[],d=32;for(let l=0;l<d;l++)s.push({x:a/2+(Math.random()-.5)*180,y:e/2+(Math.random()-.5)*90+20,vx:(Math.random()-.5)*2.8,vy:-(Math.random()*2.4+.6),size:Math.random()*2.4+.8,alpha:Math.random()*.85+.15,color:Math.random()>.4?"#FFFFFF":"#D71921"});let r=null;function c(l){r||(r=l);const v=l-r;o.clearRect(0,0,a,e);for(const i of s)i.x+=i.vx,i.y+=i.vy,i.alpha*=.965,o.beginPath(),o.arc(i.x,i.y,i.size,0,Math.PI*2),o.fillStyle=i.color,o.globalAlpha=Math.max(0,i.alpha),o.shadowBlur=6,o.shadowColor=i.color,o.fill();v<1150&&(u=requestAnimationFrame(c))}const f=setTimeout(()=>{u=requestAnimationFrame(c)},1350);return()=>{clearTimeout(f),u&&cancelAnimationFrame(u),window.removeEventListener("resize",n)}}function w(){console.log("[NotozSplash] Launching animated Android splash sequence\u2026");const t=T(),o=document.getElementById("notoz-spark-canvas"),a=y(o);S(),window.Capacitor?.Plugins?.SplashScreen&&window.Capacitor.Plugins.SplashScreen.hide({fadeOutDuration:200}).catch(()=>{});let e=!1;function n(){e||(e=!0,console.log("[NotozSplash] Splash sequence completed."),sessionStorage.setItem("notoz_splash_shown","1"),t.classList.add("notoz-fade-out"),a&&a(),setTimeout(()=>{t.parentNode&&t.parentNode.removeChild(t),window.dispatchEvent(new CustomEvent("notoz-splash-complete"))},450))}const s=setTimeout(n,2500);t.addEventListener("click",()=>{clearTimeout(s),n()}),t.addEventListener("touchstart",()=>{clearTimeout(s),n()},{passive:!0})}window.playNotozSplash=function(){sessionStorage.removeItem("notoz_splash_shown"),window.__FORCE_SPLASH=!0,w()},document.readyState==="loading"?document.addEventListener("DOMContentLoaded",w):w()})();
