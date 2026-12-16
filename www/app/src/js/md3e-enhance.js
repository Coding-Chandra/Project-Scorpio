window.addEventListener("message",i=>{if(!i.data||i.data.type!=="SET_MD3E_COLOR")return;const n=i.data.color;if(!n)return;const t=n.replace("#","");document.documentElement.style.setProperty("--md-seed",`${parseInt(t.slice(0,2),16)},${parseInt(t.slice(2,4),16)},${parseInt(t.slice(4,6),16)}`)}),(function(){if(document.documentElement.getAttribute("data-ui")==="md3e"&&localStorage.getItem("md3e-monet-enabled")!=="false"&&window.NotozNativeBridge&&typeof window.NotozNativeBridge.getMonetColorsJson=="function")try{const n=window.NotozNativeBridge.getMonetColorsJson();if(n){const t=JSON.parse(n);if(t&&t.supported&&t.seedHex){const s=t.seedHex.replace("#","");document.documentElement.style.setProperty("--md-seed",`${parseInt(s.slice(0,2),16)},${parseInt(s.slice(2,4),16)},${parseInt(s.slice(4,6),16)}`),localStorage.setItem("md3e-seed",t.seedHex),localStorage.setItem("md3e-monet-enabled","true")}}}catch{}})(),(()=>{if(document.documentElement.getAttribute("data-ui")!=="md3e"&&document.documentElement.getAttribute("data-ui")!=="nothing")return;const i="md3e-ripple",n="md3e-active",t=document.createElement("style");t.textContent=`
    .md3e-ripple {
      position: absolute;
      border-radius: 50%;
      pointer-events: none;
      transform: scale(0);
      opacity: 0.35;
      background-image: url("../assets/icons/noise.png");
      background: currentColor;
      background-repeat: repeat;
      background-blend-mode: overlay;
      animation: md3e-ripple 620ms cubic-bezier(0,0,0,1);
    }

    @keyframes md3e-ripple {
      to {
        transform: scale(1);
        opacity: 0;
      }
    }

    .md3e-active::before {
      background-color: rgba(var(--md-seed), 0.18) !important;
    }
  `,document.head.appendChild(t);function s(o,e){const a=e.getBoundingClientRect(),d=Math.max(a.width,a.height),r=document.createElement("span");r.className=i,r.style.width=r.style.height=d+"px",r.style.left=o.clientX-a.left-d/2+"px",r.style.top=o.clientY-a.top-d/2+"px",r.style.color=getComputedStyle(e).getPropertyValue("--accent-color"),e.appendChild(r),r.addEventListener("animationend",()=>{r.remove()})}document.addEventListener("pointerdown",o=>{const e=o.target.closest(".folder-item, .note-item, .icon-btn, button");e&&(getComputedStyle(e).position==="static"&&(e.style.position="relative"),e.style.overflow="hidden",e.classList.add(n),s(o,e))},!0),document.addEventListener("pointerup",o=>{const e=o.target.closest(".folder-item, .note-item, .icon-btn, button");e&&e.classList.remove(n)},!0),document.addEventListener("pointercancel",o=>{const e=o.target.closest(".folder-item, .note-item, .icon-btn, button");e&&e.classList.remove(n)},!0)})();
