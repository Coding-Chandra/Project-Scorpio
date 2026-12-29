/**
 * ============================================================================
 * NOTOZ – Ink Edition Splash Engine
 * ============================================================================
 * Animation-only cold-start splash screen for Android (or ?splash on web):
 *  1. Rounded-square icon card enters over ambient crimson halo & paper grain.
 *  2. Exact 5×7 dot-matrix "NOTOZ" wordmark pops in with staggered ink physics.
 *  3. Spacer dots sweep across beneath the wordmark.
 *  4. Three rounded ruled pills draw left-to-right.
 *  5. Zoom-through-"N" exit reveals the live app underneath.
 * ============================================================================
 */

(function () {
  'use strict';

  // Platform Gate: ONLY show on native Android (unless forced via ?splash or window.__FORCE_SPLASH)
  const isNative = typeof window.Capacitor !== 'undefined' &&
                   typeof window.Capacitor.isNativePlatform === 'function' &&
                   window.Capacitor.isNativePlatform();
  const isForced = new URLSearchParams(window.location.search).has('splash') || window.__FORCE_SPLASH;

  if (!isNative && !isForced) {
    const existing = document.getElementById('notoz-splash');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    return;
  }

  // Smart Session Guard: Cold-start only on Android, unless explicitly forced
  if (sessionStorage.getItem('notoz_splash_shown') === '1' && !isForced) {
    if (window.Capacitor?.Plugins?.SplashScreen) {
      window.Capacitor.Plugins.SplashScreen.hide({ fadeOutDuration: 150 }).catch(() => {});
    }
    const existing = document.getElementById('notoz-splash');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    return;
  }

  // Exact 5×7 dot-matrix glyphs
  const GLYPHS = {
    N: [
      '10001',
      '11001',
      '10101',
      '10011',
      '10001',
      '10001',
      '10001'
    ],
    O: [
      '01110',
      '10001',
      '10001',
      '10001',
      '10001',
      '10001',
      '01110'
    ],
    T: [
      '11111',
      '00100',
      '00100',
      '00100',
      '00100',
      '00100',
      '00100'
    ],
    Z: [
      '11111',
      '00001',
      '00010',
      '00100',
      '01000',
      '10000',
      '11111'
    ]
  };

  const WORD = 'NOTOZ';
  const AUTO_EXIT_MS = 1300;
  const EXIT_CLEANUP_MS = 760;

  let activeAutoTimer = null;

  function buildDotMatrixCircles() {
    const pitch = 10;
    const radius = 4.2;
    const letterGap = 16;
    const startX = 6;
    const startY = 6;

    let circles = '';
    let offsetX = startX;

    for (let l = 0; l < WORD.length; l++) {
      const glyph = GLYPHS[WORD[l]];
      for (let row = 0; row < glyph.length; row++) {
        for (let col = 0; col < glyph[row].length; col++) {
          if (glyph[row][col] === '1') {
            const cx = offsetX + col * pitch;
            const cy = startY + row * pitch;
            const delay = (0.15 + l * 0.085 + col * 0.015 + row * 0.01).toFixed(3);
            circles += `<circle class="notoz-ink-dot" cx="${cx}" cy="${cy}" r="${radius}" style="animation-delay:${delay}s" />`;
          }
        }
      }
      offsetX += 5 * pitch + letterGap;
    }

    return circles;
  }

  function buildSpacerDots() {
    const count = 13;
    let html = '';
    for (let i = 0; i < count; i++) {
      const delay = (0.50 + i * 0.022).toFixed(3);
      html += `<span class="notoz-ink-spacer-dot" style="animation-delay:${delay}s"></span>`;
    }
    return html;
  }

  function createSplashDOM() {
    const existing = document.getElementById('notoz-splash');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    const splash = document.createElement('div');
    splash.id = 'notoz-splash';
    splash.setAttribute('role', 'dialog');
    splash.setAttribute('aria-label', 'Notoz Launch Screen');

    splash.innerHTML = `
      <div class="notoz-ink-grain" aria-hidden="true"></div>
      <div class="notoz-ink-halo" aria-hidden="true"></div>

      <div class="notoz-ink-stage" aria-hidden="true">
        <svg class="notoz-ink-wordmark" viewBox="0 0 326 72" fill="none" xmlns="http://www.w3.org/2000/svg">
          ${buildDotMatrixCircles()}
        </svg>

        <div class="notoz-ink-spacers">
          ${buildSpacerDots()}
        </div>

        <div class="notoz-ink-pills">
          <div class="notoz-ink-pill"></div>
          <div class="notoz-ink-pill"></div>
          <div class="notoz-ink-pill"></div>
        </div>
      </div>

      <div class="notoz-ink-hint">Tap to continue</div>
    `;

    document.body.appendChild(splash);
    return splash;
  }

  function startSplash() {
    if (activeAutoTimer) {
      clearTimeout(activeAutoTimer);
      activeAutoTimer = null;
    }

    const splash = createSplashDOM();

    // Subtle light haptic pulse on cold launch
    setTimeout(() => {
      if (window.__NOTOZ_HAPTICS?.impact) {
        window.__NOTOZ_HAPTICS.impact('LIGHT');
      }
    }, 150);

    // Hide native Capacitor splash immediately to reveal the animated web splash
    if (window.Capacitor?.Plugins?.SplashScreen) {
      window.Capacitor.Plugins.SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => {});
    }

    let dismissed = false;

    function dismiss() {
      if (dismissed) return;
      dismissed = true;

      if (activeAutoTimer) {
        clearTimeout(activeAutoTimer);
        activeAutoTimer = null;
      }

      sessionStorage.setItem('notoz_splash_shown', '1');
      splash.classList.add('is-zooming-out');

      setTimeout(() => {
        if (splash.parentNode) {
          splash.parentNode.removeChild(splash);
        }
        window.dispatchEvent(new CustomEvent('notoz-splash-complete'));
      }, EXIT_CLEANUP_MS);
    }

    // Automatically zoom through the "N" into the app right after the draw completes
    activeAutoTimer = setTimeout(dismiss, AUTO_EXIT_MS);

    // Instant tap-to-skip
    splash.addEventListener('click', dismiss);
    splash.addEventListener('touchstart', dismiss, { passive: true });
  }

  // Global manual replay helper
  window.playNotozSplash = function () {
    sessionStorage.removeItem('notoz_splash_shown');
    window.__FORCE_SPLASH = true;
    startSplash();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startSplash, { once: true });
  } else {
    startSplash();
  }
})();
