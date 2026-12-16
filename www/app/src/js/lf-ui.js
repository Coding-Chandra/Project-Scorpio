(()=>{"use strict";const p={};let c=null,d=null;const x=new Set;function _(){return document.documentElement}function te(){return _().getAttribute("data-ui")||"ios"}function ne(){return _().getAttribute("data-theme")||"dark"}function ie(){const e=localStorage.getItem("md3e-seed")||localStorage.getItem("md3eSeed")||"";return ae(e)?e:""}function ae(e){if(!e||typeof e!="string")return!1;const t=document.createElement("span");return t.style.color="",t.style.color=e,!!t.style.color}function B(e){if(!e)return;e.dataset.ui=te(),e.dataset.theme=ne();const t=ie();t?e.style.setProperty("--lf-md3e-seed",t):e.style.removeProperty("--lf-md3e-seed")}function re(){const e=document.querySelector(".account-avatar.account-avatar-lg")||document.querySelector(".account-avatar-lg")||document.querySelector(".account-avatar-pill");if(!e)return null;const t=e.cloneNode(!0);return t.removeAttribute("id"),t.querySelectorAll("[id]").forEach(i=>{i.removeAttribute("id")}),t.querySelectorAll("[onclick]").forEach(i=>{i.removeAttribute("onclick")}),t.classList.add("lf-ui-avatar-source"),t}function le(){const e=document.getElementById("accountDisplayName")?.textContent?.trim(),t=document.getElementById("accountEmail")?.textContent?.trim();return{display:e||"",email:t||""}}function oe(){const e=document.createElement("div");e.className="lf-ui-avatar";const t=re();if(t)return e.appendChild(t),e;const i=le(),s=(document.getElementById("accountInitialsLg")?.textContent?.trim()||i.display||i.email||"N").split(/\s+/).filter(Boolean).slice(0,2).map(h=>h.charAt(0).toUpperCase()).join("");return e.textContent=s||"N",e}const $=["circle","pill","squircle","soft","blob","cookie","flower","diamond"];function se(e){if(!e||e.dataset.empty==="true")return;const t=e.dataset.shape;let i=t;for(;i===t;)i=$[Math.floor(Math.random()*$.length)];e.dataset.shape=i}function L(e,t){if(!e)return;const i=t||"";e.textContent=i,e.classList.toggle("has-error",!!i)}function ce({title:e="Enter PIN",length:t=4,bio:i=null,autoBio:o=!1,check:s=async()=>null}={}){return new Promise(h=>{c&&(c.remove(),c=null);const a=document.createElement("div");a.className="lf-ui-overlay",a.setAttribute("role","presentation"),B(a),a.innerHTML=`
                <section
                    class="lf-ui-card"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="lf-ui-title"
                >
                    <div class="lf-ui-avatar-wrap"></div>

                    <h2 class="lf-ui-title" id="lf-ui-title"></h2>

                    <p class="lf-ui-subtitle">Locked Folder</p>

                    <div
                        class="lf-ui-dots"
                        aria-hidden="true"
                    ></div>

                    <div class="lf-ui-pin-wrap">
                        <input
                            class="lf-ui-input lf-ui-pin"
                            type="text"
                            inputmode="numeric"
                            autocomplete="off"
                            autocapitalize="off"
                            spellcheck="false"
                            name="locked-folder-pin"
                            placeholder="Enter PIN"
                            maxlength="${Number(t)||4}"
                            aria-label="PIN"
                            tabindex="-1"
                        >
                        <span class="lf-ui-pin-mask" aria-hidden="true"></span>
                    </div>

                    <div
                        class="lf-ui-error"
                        aria-live="polite"
                    ></div>

                    <div
                        class="lf-ui-pad"
                        id="lf-ui-pad"
                        aria-label="PIN keypad"
                    ></div>

                    <div class="lf-ui-actions">
                        <button
                            class="lf-ui-action lf-ui-cancel"
                            type="button"
                        >
                            Cancel
                        </button>

                        <button
                            class="lf-ui-action lf-ui-keypad-toggle"
                            type="button"
                            aria-label="Show on-screen keypad"
                            title="Show on-screen keypad"
                            aria-controls="lf-ui-pad"
                            aria-expanded="false"
                        >
                            <svg
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                                focusable="false"
                            >
                                <rect x="3" y="5" width="18" height="14" rx="2.5"></rect>
                                <path d="M7 9h.01M10.5 9h.01M14 9h.01M17.5 9h.01M7 12h.01M10.5 12h.01M14 12h.01M17.5 12h.01M9 15h6"></path>
                            </svg>
                        </button>

                        <button
                            class="lf-ui-action lf-ui-bio"
                            type="button"
                            hidden
                        >
                            Use biometrics
                        </button>
                    </div>
                </section>
            `;const y=a.querySelector(".lf-ui-card"),de=a.querySelector(".lf-ui-avatar-wrap"),fe=a.querySelector(".lf-ui-title"),pe=a.querySelector(".lf-ui-subtitle"),Y=a.querySelector(".lf-ui-dots"),u=a.querySelector(".lf-ui-input"),he=a.querySelector(".lf-ui-pin-mask"),E=a.querySelector(".lf-ui-error"),f=a.querySelector(".lf-ui-pad"),me=a.querySelector(".lf-ui-cancel"),P=a.querySelector(".lf-ui-keypad-toggle"),V=a.querySelector(".lf-ui-bio");de.appendChild(oe()),fe.textContent=e;let l="",b=!1,m=!1,g=!1,v=!1;function A(){return window.matchMedia("(max-width: 699px)").matches}function ge(){if(A()){if(typeof window.NotozNativeBridge?.haptic=="function")try{window.NotozNativeBridge.haptic("tick");return}catch{}if(typeof navigator.vibrate=="function")try{navigator.vibrate(8)}catch{}}}function Se(){return a.dataset.ui||"ios"}function F(){return!A()}function ye(){return A()}const z=()=>document.documentElement.getAttribute("data-perf-no-animations")==="true"||window.matchMedia("(prefers-reduced-motion: reduce)").matches;function W(n){return z()||typeof f.animate!="function"?null:f.animate(n?[{opacity:0,transform:"translateY(-7px) scale(.985)"},{opacity:1,transform:"translateY(0) scale(1)"}]:[{opacity:1,transform:"translateY(0) scale(1)"},{opacity:0,transform:"translateY(-7px) scale(.985)"}],{duration:180,easing:"cubic-bezier(.2, .8, .2, 1)"})}function M(n=!1){const r=A(),q=F(),ve=ye();y.classList.toggle("has-desktop-keypad",!r&&v),u.hidden=!q,u.tabIndex=q?0:-1,Y.hidden=!ve;const U=r||v;if(n&&!r&&U)f.hidden=!1,W(!0);else if(n&&!r&&!U&&!f.hidden){const ee=W(!1);ee?ee.onfinish=()=>{!v&&!A()&&(f.hidden=!0)}:f.hidden=!0}else f.hidden=!U;P.hidden=r;const Z=v?"Hide on-screen keypad":"Show on-screen keypad";P.setAttribute("aria-expanded",String(v)),P.setAttribute("aria-label",Z),P.title=Z,pe.hidden=!1}function k(){Y.innerHTML=Array.from({length:t},(n,r)=>`<span class="lf-ui-dot${r<l.length?" on":""}"></span>`).join("")}function N(){u.value=l,he.textContent="\u2022".repeat(l.length)}function j(){F()&&requestAnimationFrame(()=>{try{u.focus({preventScroll:!0}),u.setSelectionRange(u.value.length,u.value.length)}catch{}})}function S(n){m||(m=!0,document.removeEventListener("keydown",Q,!0),u.removeEventListener("input",G),D&&D.disconnect(),d===S&&(d=null),c===a&&(c=null),a.remove(),h(n))}function be(n){if(!(m||g)){if(g=!0,z()){S(n);return}a.classList.add("lf-ui-success"),setTimeout(()=>S(n),220)}}function R(){z()||(y.classList.remove("lf-ui-shake"),y.offsetWidth,y.classList.add("lf-ui-shake"))}async function I(n){if(!(m||b||g)){if(n==="delete")l=l.slice(0,-1);else if(/^\d$/.test(n)&&l.length<t)l+=n;else return;if(L(E,""),N(),k(),l.length===t){b=!0;try{const r=await s(l);if(!r){be(l);return}L(E,r),l="",N(),k(),R()}catch(r){L(E,r?.message||"Authentication failed."),l="",N(),k(),R()}finally{b=!1,m||j()}}}}function G(){if(m||b||g)return;if(l=String(u.value||"").replace(/\D/g,"").slice(0,t),N(),k(),L(E,""),l.length===t){const r=l.charAt(l.length-1);l=l.slice(0,-1),N(),k(),I(r)}}function J(n){a.dataset.ui==="md3e"&&(se(n),n.classList.remove("lf-ui-key-pressed"),n.offsetWidth,n.classList.add("lf-ui-key-pressed"))}["1","2","3","4","5","6","7","8","9","","0","delete"].forEach(n=>{const r=document.createElement("button");r.type="button",r.className="lf-ui-key",n?(r.textContent=n==="delete"?"\u232B":n,r.dataset.action=n==="delete"?"delete":"digit",r.setAttribute("aria-label",n==="delete"?"Delete":`Digit ${n}`),a.dataset.ui==="md3e"&&(r.dataset.shape="circle"),r.addEventListener("pointerenter",q=>{(q.pointerType==="mouse"||q.pointerType==="pen")&&J(r)},{passive:!0}),r.addEventListener("pointerdown",()=>{J(r)},{passive:!0}),r.addEventListener("pointerleave",()=>{a.dataset.ui==="md3e"&&(r.dataset.shape="circle")},{passive:!0}),r.addEventListener("click",()=>{ge(),I(n)})):(r.dataset.empty="true",r.tabIndex=-1,r.setAttribute("aria-hidden","true")),f.appendChild(r)});function Q(n){if(!(m||g)){if(/^\d$/.test(n.key)){I(n.key),n.preventDefault(),n.stopPropagation();return}if(n.key==="Backspace"){I("delete"),n.preventDefault(),n.stopPropagation();return}n.key==="Escape"&&(S(null),n.preventDefault(),n.stopPropagation()),n.key==="Enter"&&(l.length===t&&I(l.charAt(l.length-1)),n.preventDefault(),n.stopPropagation())}}document.addEventListener("keydown",Q,!0),u.addEventListener("input",G),me.addEventListener("click",()=>{g||S(null)}),P.addEventListener("click",()=>{g||(v=!v,M(!0))});const X=async()=>{if(!(m||b||g||typeof i!="function")){b=!0;try{await i()&&S("__bio__")}catch{L(E,"Biometric authentication was cancelled or unavailable.")}finally{b=!1}}};typeof i=="function"&&(V.hidden=!1,V.addEventListener("click",X),o&&setTimeout(X,220)),k(),M(),document.body.appendChild(a),c=a,d=S;let D=null;D=new MutationObserver(()=>{B(a),M(),a.dataset.ui!=="md3e"&&f.querySelectorAll(".lf-ui-key").forEach(n=>{n.removeAttribute("data-shape")})}),D.observe(_(),{attributes:!0,attributeFilter:["data-ui","data-theme"]}),window.addEventListener("resize",M,{passive:!0,once:!1}),F()&&j(),(a.dataset.ui==="nothing"||a.dataset.ui==="md3e")&&document.body.setAttribute("data-lf-keyboard-lock","true"),setTimeout(()=>{document.body.getAttribute("data-lf-keyboard-lock")==="true"&&document.body.removeAttribute("data-lf-keyboard-lock")},50)})}p.askPin=ce;function ue({current:e=4}={}){return new Promise(t=>{d?d(null):c&&c.remove();const i=document.createElement("div");i.className="lf-ui-overlay lf-ui-length-overlay",i.setAttribute("role","presentation"),B(i),i.innerHTML=`
                <section
                    class="lf-ui-card lf-ui-length-card"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="lf-ui-length-title"
                >
                    <h2 class="lf-ui-title" id="lf-ui-length-title">Change PIN</h2>
                    <p class="lf-ui-subtitle">Choose the new PIN length</p>
                    <div class="lf-ui-length-options" role="group" aria-label="PIN length">
                        <button class="lf-ui-length-choice" type="button" data-length="4">
                            <strong>4</strong><span>digits</span>
                        </button>
                        <button class="lf-ui-length-choice" type="button" data-length="6">
                            <strong>6</strong><span>digits</span>
                        </button>
                    </div>
                    <div class="lf-ui-actions">
                        <button class="lf-ui-action lf-ui-cancel" type="button">Cancel</button>
                    </div>
                </section>
            `;let o=!1;function s(a=null){o||(o=!0,document.removeEventListener("keydown",h,!0),c===i&&(c=null,d=null),i.remove(),t(a))}function h(a){a.key==="Escape"&&(s(),a.preventDefault(),a.stopPropagation())}i.querySelectorAll("[data-length]").forEach(a=>{const y=Number(a.dataset.length);a.setAttribute("aria-pressed",String(y===Number(e))),a.addEventListener("click",()=>s(y))}),i.querySelector(".lf-ui-cancel").addEventListener("click",()=>s()),document.addEventListener("keydown",h,!0),document.body.appendChild(i),c=i,d=s,i.querySelector(`[data-length="${Number(e)===6?6:4}"]`).focus({preventScroll:!0})})}p.choosePinLength=ue,p.close=()=>{d?d(null):c&&(c.remove(),c=null)};function H(){return Number(localStorage.getItem("locked-folder-pin-length"))===6?6:4}function K(){try{return window.LockedFolder?.getConfig?.()||null}catch{return null}}function C(e,t){e.querySelectorAll("[data-length]").forEach(o=>{const s=Number(o.dataset.length)===Number(t);o.setAttribute("aria-checked",s?"true":"false"),o.classList.toggle("selected",s)})}function T(e){x.forEach(t=>{if(!document.contains(t)){x.delete(t);return}C(t,e)})}async function w(e){if(!e)return;const t=K();if(t?.enabled){C(e,Number(t.pinLength)===6?6:4),localStorage.setItem("locked-folder-pin-length",String(Number(t.pinLength)===6?6:4));return}C(e,H())}p.initPinLengthPicker=e=>{if(!e)return;if(x.has(e)){w(e);return}x.add(e),e.setAttribute("role","radiogroup"),e.querySelectorAll("[data-length]").forEach(i=>{i.setAttribute("role","radio"),i.addEventListener("click",async()=>{const o=Number(i.dataset.length)===6?6:4,s=K();if(s?.enabled&&Number(s.pinLength)===o){C(e,o);return}if(s?.enabled){i.disabled=!0;try{if(await window.LockedFolder?.ui?.changePin?.({length:o})){localStorage.setItem("locked-folder-pin-length",String(o)),T(o);return}await w(e)}catch{await w(e)}finally{i.disabled=!1}return}localStorage.setItem("locked-folder-pin-length",String(o)),T(o)})}),w(e);const t=e.closest(".lf-settings-pin-length")||e.parentElement;if(t){const i=new MutationObserver(()=>{getComputedStyle(t).display!=="none"&&w(e)});i.observe(t,{attributes:!0,attributeFilter:["style","class"]}),e.__lfPinLengthObserver=i}},p.getPreferredPinLength=H,p.setPreferredPinLength=e=>{const t=Number(e)===6?6:4;localStorage.setItem("locked-folder-pin-length",String(t)),T(t)};function O(){const e=document.getElementById("lfPinLengthPicker");e&&p.initPinLengthPicker(e)}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",O,{once:!0}):O(),window.LockedFolderUI=p})();
