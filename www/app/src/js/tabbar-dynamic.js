/**
 * ============================================================================
 * NOTOZ DYNAMIC AUDIO-REACTIVE TAB BAR (Gemini Live-inspired Fluid Motion)
 * ============================================================================
 * Normal state: preserves the native `.toolbar` layout without altering scroll
 * or button positions.
 *
 * Active Mic state (`.tabbar-voice-active`):
 *   - Smoothly tucks away other toolbar buttons in place while the real
 *     `#voiceDictateBtn` glides from its exact position to the horizontal center.
 *   - 3+1 fluid SVG ribbon waves flank the centered mic, reacting in real time
 *     to voice amplitude and pitch.
 *   - On stop, `#voiceDictateBtn` glides smoothly back to its original slot.
 *
 * Privacy & Permissions:
 *   - Never requests microphone permission on load or when idle.
 *   - Processes audio strictly locally via Web Audio API AnalyserNode only
 *     while voice dictation is actively running, and never records/persists.
 * ============================================================================
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'notozApp_tabbar_appearance';
  const MODE_AI = 'ai-dynamic';
  const MODE_THEME = 'theme-reactive';
  const WAVE_POINTS = 18;
  const WAVE_W = 200;
  const WAVE_H = 40;
  const WAVE_MID = WAVE_H / 2;

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  function getSavedMode() {
    try {
      const val = localStorage.getItem(STORAGE_KEY);
      return val === MODE_THEME ? MODE_THEME : MODE_AI;
    } catch (_) {
      return MODE_AI;
    }
  }

  function prefersReducedMotion() {
    return !!(
      global.matchMedia &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  // ── 1. LOCAL PRIVACY-SAFE AUDIO PITCH & AMPLITUDE ANALYZER ─────────────────
  class LocalVoiceAnalyzer {
    constructor() {
      this.ctx = null;
      this.analyser = null;
      this.source = null;
      this.stream = null;
      this.buf = null;
      this.active = false;
      this.starting = false;
      this.aborted = false;

      this.amplitude = 0;
      this.pitch = 0.35;
      this.voiceActive = false;
      this._wasVoiceActive = false;
      this._speechStartedEdge = false;
      this._fallbackPulse = 0;
      this._fallbackPitch = 0.45;
    }

    async start() {
      if (this.active || this.starting) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;

      this.starting = true;
      this.aborted = false;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          },
          video: false
        });

        if (this.aborted || !global.app?.isVoiceDictating) {
          stream.getTracks().forEach((t) => t.stop());
          this.starting = false;
          return;
        }

        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) {
          stream.getTracks().forEach((t) => t.stop());
          this.starting = false;
          return;
        }

        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.25;

        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);

        this.stream = stream;
        this.ctx = ctx;
        this.analyser = analyser;
        this.source = source;
        this.buf = new Float32Array(analyser.fftSize);
        this.active = true;
      } catch (_) {
        // Graceful fallback to speech-event pulses
      } finally {
        this.starting = false;
      }
    }

    stop() {
      this.aborted = true;
      this.active = false;
      this.voiceActive = false;
      this._wasVoiceActive = false;
      this._speechStartedEdge = false;
      this._fallbackPulse = 0;

      if (this.source) {
        try { this.source.disconnect(); } catch (_) {}
        this.source = null;
      }
      if (this.analyser) {
        try { this.analyser.disconnect(); } catch (_) {}
        this.analyser = null;
      }
      if (this.stream) {
        try {
          this.stream.getTracks().forEach((t) => t.stop());
        } catch (_) {}
        this.stream = null;
      }
      if (this.ctx) {
        try {
          if (this.ctx.state !== 'closed') this.ctx.close();
        } catch (_) {}
        this.ctx = null;
      }
      this.buf = null;
    }

    triggerFallbackPulse(intensity = 0.55, pitchHint = 0.5) {
      this._fallbackPulse = Math.max(this._fallbackPulse, clamp(intensity, 0.1, 1));
      this._fallbackPitch = clamp(pitchHint, 0, 1);
      if (!this._wasVoiceActive) {
        this._speechStartedEdge = true;
      }
      this.voiceActive = true;
    }

    sample() {
      this._speechStartedEdge = false;

      if (this.active && this.analyser && this.buf && this.ctx) {
        this.analyser.getFloatTimeDomainData(this.buf);
        const n = this.buf.length;
        let sumSq = 0;
        for (let i = 0; i < n; i++) {
          const s = this.buf[i];
          sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / n);
        const gate = 0.015;

        if (rms > gate) {
          const targetAmp = clamp((rms - gate) / 0.14, 0.08, 1);
          this.amplitude = lerp(this.amplitude, targetAmp, 0.34);
          this.voiceActive = true;

          if (!this._wasVoiceActive) {
            this._speechStartedEdge = true;
          }

          const freq = this._estimatePitch(this.buf, this.ctx.sampleRate);
          if (freq > 0) {
            const normPitch = clamp((freq - 85) / 235, 0, 1);
            this.pitch = lerp(this.pitch, normPitch, 0.25);
          }
        } else {
          this.voiceActive = false;
          this.amplitude = lerp(this.amplitude, 0, 0.10);
          this.pitch = lerp(this.pitch, 0.32, 0.05);
        }
      } else if (this._fallbackPulse > 0.01) {
        this.amplitude = lerp(this.amplitude, this._fallbackPulse, 0.35);
        this.pitch = lerp(this.pitch, this._fallbackPitch, 0.25);
        this._fallbackPulse *= 0.91;
        this.voiceActive = this._fallbackPulse > 0.06;
      } else {
        this.voiceActive = false;
        this.amplitude = lerp(this.amplitude, 0, 0.10);
        this.pitch = lerp(this.pitch, 0.32, 0.05);
      }

      this._wasVoiceActive = this.voiceActive;
      return {
        amplitude: this.amplitude,
        pitch: this.pitch,
        voiceActive: this.voiceActive,
        speechStarted: this._speechStartedEdge
      };
    }

    _estimatePitch(buf, sampleRate) {
      const n = buf.length;
      const minLag = Math.max(16, Math.floor(sampleRate / 380));
      const maxLag = Math.min(Math.floor(n / 2), Math.floor(sampleRate / 75));
      if (maxLag <= minLag) return 0;

      let bestLag = 0;
      let bestCorr = 0;

      for (let lag = minLag; lag <= maxLag; lag++) {
        let num = 0;
        let denA = 0;
        let denB = 0;
        const limit = n - lag;
        for (let i = 0; i < limit; i += 2) {
          const a = buf[i];
          const b = buf[i + lag];
          num += a * b;
          denA += a * a;
          denB += b * b;
        }
        const denom = Math.sqrt(denA * denB);
        if (denom > 1e-6) {
          const corr = num / denom;
          if (corr > bestCorr) {
            bestCorr = corr;
            bestLag = lag;
          }
        }
      }

      if (bestCorr < 0.38 || bestLag === 0) return 0;
      return sampleRate / bestLag;
    }
  }

  // ── 2. GEMINI-LIVE-INSPIRED FLUID TAB BAR CONTROLLER ───────────────────────
  class DynamicTabBar {
    constructor() {
      this.toolbar = null;
      this.glassLayer = null;
      this.scrollEl = null;
      this.voiceBtn = null;
      this.stageEl = null;
      this.auroraEl = null;
      this.micHaloEl = null;
      this.micRippleEl = null;
      this.leftWavePrimary = null;
      this.leftWaveSecondary = null;
      this.leftWaveTertiary = null;
      this.leftWaveOvertone = null;
      this.rightWavePrimary = null;
      this.rightWaveSecondary = null;
      this.rightWaveTertiary = null;
      this.rightWaveOvertone = null;

      this.mode = getSavedMode();
      this.reducedMotion = prefersReducedMotion();
      this.analyzer = new LocalVoiceAnalyzer();

      // Pre-allocated point buffers for zero-GC SVG wave generation
      this._xs = new Float32Array(WAVE_POINTS);
      this._ys = new Float32Array(WAVE_POINTS);
      for (let i = 0; i < WAVE_POINTS; i++) {
        this._xs[i] = (i / (WAVE_POINTS - 1)) * WAVE_W;
      }

      // Spring states: { val, vel, target }
      this.springs = {
        barScaleX: { val: 1, vel: 0, target: 1 },
        barScaleY: { val: 1, vel: 0, target: 1 },
        micOffsetX: { val: 0, vel: 0, target: 0 },
        micScaleX: { val: 1, vel: 0, target: 1 },
        micScaleY: { val: 1, vel: 0, target: 1 },
        haloScale: { val: 1, vel: 0, target: 1 },
        waveAmp: { val: 0.14, vel: 0, target: 0.14 },
        rippleProgress: { val: 1, vel: 0, target: 1 },
        colorIntensity: { val: 0, vel: 0, target: 0 },
        pitchEnergy: { val: 0.32, vel: 0, target: 0.32 }
      };

      this.centerDeltaX = 0;
      this.wavePhase = 0;
      this.huePhase = 0;
      this.auroraPhase = 0;
      this.rafId = 0;
      this.lastTime = 0;
      this.needsRender = false;
      this.attrObserver = null;
    }

    init() {
      this.toolbar = document.querySelector('.toolbar');
      if (!this.toolbar) return;

      this.glassLayer = document.querySelector('.editor-toolbar-glass-layer');
      this.scrollEl = this.toolbar.querySelector('.toolbar-scroll');
      this.voiceBtn = document.getElementById('voiceDictateBtn');
      if (!this.scrollEl) return;

      this.toolbar.classList.add('tabbar-dynamic');
      if (this.glassLayer) this.glassLayer.classList.add('tabbar-glass-dynamic');

      this._ensureVoiceStage();
      this._applyModeAttribute();
      this._syncThemeColors();
      this._bindEvents();
    }

    _ensureVoiceStage() {
      let stage = this.toolbar.querySelector('.tabbar-voice-stage');
      if (!stage) {
        stage = document.createElement('div');
        stage.className = 'tabbar-voice-stage';
        stage.setAttribute('aria-hidden', 'true');

        const aurora = document.createElement('div');
        aurora.className = 'tabbar-aurora';
        aurora.setAttribute('aria-hidden', 'true');

        const leftWave = this._buildWaveSvg('tabbar-wave tabbar-wave-left', true);
        const rightWave = this._buildWaveSvg('tabbar-wave tabbar-wave-right', false);

        // Center aura anchor (real #voiceDictateBtn glides right into this spot)
        const micAnchor = document.createElement('div');
        micAnchor.className = 'tabbar-mic-anchor';
        micAnchor.setAttribute('aria-hidden', 'true');
        const closeFromStage = (e) => {
          if (!this.toolbar?.classList.contains('tabbar-voice-active')) return;
          e.preventDefault();
          e.stopPropagation();
          this._forceStopDictation();
        };
        micAnchor.addEventListener('pointerup', closeFromStage);
        micAnchor.addEventListener('click', closeFromStage);

        const halo = document.createElement('div');
        halo.className = 'tabbar-mic-halo';
        halo.setAttribute('aria-hidden', 'true');

        const ripple = document.createElement('div');
        ripple.className = 'tabbar-mic-ripple';
        ripple.setAttribute('aria-hidden', 'true');

        micAnchor.appendChild(halo);
        micAnchor.appendChild(ripple);

        stage.appendChild(aurora);
        stage.appendChild(leftWave);
        stage.appendChild(micAnchor);
        stage.appendChild(rightWave);
        this.toolbar.insertBefore(stage, this.toolbar.firstChild);
      }

      this.stageEl = stage;
      this.auroraEl = stage.querySelector('.tabbar-aurora');
      this.micHaloEl = stage.querySelector('.tabbar-mic-halo');
      this.micRippleEl = stage.querySelector('.tabbar-mic-ripple');
      this.leftWavePrimary = stage.querySelector('.tabbar-wave-left .tabbar-wave-path-primary');
      this.leftWaveSecondary = stage.querySelector('.tabbar-wave-left .tabbar-wave-path-secondary');
      this.leftWaveTertiary = stage.querySelector('.tabbar-wave-left .tabbar-wave-path-tertiary');
      this.leftWaveOvertone = stage.querySelector('.tabbar-wave-left .tabbar-wave-path-overtone');
      this.rightWavePrimary = stage.querySelector('.tabbar-wave-right .tabbar-wave-path-primary');
      this.rightWaveSecondary = stage.querySelector('.tabbar-wave-right .tabbar-wave-path-secondary');
      this.rightWaveTertiary = stage.querySelector('.tabbar-wave-right .tabbar-wave-path-tertiary');
      this.rightWaveOvertone = stage.querySelector('.tabbar-wave-right .tabbar-wave-path-overtone');
    }

    _buildWaveSvg(className, isLeft) {
      const ns = 'http://www.w3.org/2000/svg';
      const make = (tag) =>
        document.createElementNS ? document.createElementNS(ns, tag) : document.createElement(tag);

      const svg = make('svg');
      svg.setAttribute('class', className);
      svg.setAttribute('viewBox', `0 0 ${WAVE_W} ${WAVE_H}`);
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('aria-hidden', 'true');
      if (isLeft) {
        svg.style.transform = 'scaleX(-1)';
      }

      const layers = [
        'tabbar-wave-path tabbar-wave-path-overtone',
        'tabbar-wave-path tabbar-wave-path-tertiary',
        'tabbar-wave-path tabbar-wave-path-secondary',
        'tabbar-wave-path tabbar-wave-path-primary'
      ];
      for (const cls of layers) {
        const p = make('path');
        p.setAttribute('class', cls);
        p.setAttribute('d', `M 0 ${WAVE_MID} L ${WAVE_W} ${WAVE_MID}`);
        svg.appendChild(p);
      }

      return svg;
    }

    _measureMicCenterDelta() {
      const btn = this.voiceBtn || document.getElementById('voiceDictateBtn');
      if (!btn || !this.toolbar || typeof btn.getBoundingClientRect !== 'function') return 0;

      // Measure resting slot by subtracting any current micOffsetX translation
      const br = btn.getBoundingClientRect();
      const tr = this.toolbar.getBoundingClientRect();
      if (!tr.width || !br.width) return 0;

      const restingCenter = br.left + br.width * 0.5 - this.springs.micOffsetX.val;
      const barCenter = tr.left + tr.width * 0.5;
      return barCenter - restingCenter;
    }

    _buildSmoothWavePath(amp, phase, freqScale, harmonicOffset) {
      const xs = this._xs;
      const ys = this._ys;
      const maxAmp = 14.5;

      for (let i = 0; i < WAVE_POINTS; i++) {
        const t = i / (WAVE_POINTS - 1);
        const envelope = Math.sin(Math.PI * t) * (1 - t * 0.35);
        const w1 = Math.sin(t * Math.PI * (3.2 * freqScale) - phase + harmonicOffset);
        const w2 = 0.45 * Math.sin(t * Math.PI * (5.8 * freqScale) - phase * 1.45 - harmonicOffset);
        const w3 = 0.22 * Math.cos(t * Math.PI * (2.1 * freqScale) + phase * 0.7);
        ys[i] = WAVE_MID + (w1 + w2 + w3) * amp * maxAmp * envelope;
      }

      let d = `M ${xs[0].toFixed(1)} ${ys[0].toFixed(2)}`;
      for (let i = 1; i < WAVE_POINTS - 1; i++) {
        const mx = ((xs[i] + xs[i + 1]) * 0.5).toFixed(1);
        const my = ((ys[i] + ys[i + 1]) * 0.5).toFixed(2);
        d += ` Q ${xs[i].toFixed(1)} ${ys[i].toFixed(2)} ${mx} ${my}`;
      }
      d += ` L ${xs[WAVE_POINTS - 1].toFixed(1)} ${ys[WAVE_POINTS - 1].toFixed(2)}`;
      return d;
    }

    _triggerMicRipple() {
      this.springs.rippleProgress.val = 0;
      this.springs.rippleProgress.vel = 0;
      this.springs.rippleProgress.target = 1;
    }

    setMode(mode) {
      const next = mode === MODE_THEME ? MODE_THEME : MODE_AI;
      if (this.mode === next) return;
      this.mode = next;
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch (_) {}
      this._applyModeAttribute();
      this._syncThemeColors();
      this.needsRender = true;
      this._startLoop();
    }

    _applyModeAttribute() {
      document.documentElement.setAttribute('data-tabbar-mode', this.mode);
      if (this.toolbar) this.toolbar.setAttribute('data-tabbar-mode', this.mode);
    }

    _syncThemeColors() {
      if (!this.toolbar) return;
      const root = document.documentElement;
      const cs = getComputedStyle(root);
      const ui = root.getAttribute('data-ui') || 'ios';
      const theme = root.getAttribute('data-theme') || 'light';

      const mdSeed = cs.getPropertyValue('--md-seed').trim();
      const accent = cs.getPropertyValue('--accent-color').trim() || cs.getPropertyValue('--accent').trim();

      if (ui === 'nothing') {
        const rgb = accent && accent.startsWith('#') ? this._hexToRgbString(accent) : null;
        this.toolbar.style.setProperty('--tb-theme-rgb', rgb || '215, 25, 33');
      } else if (ui === 'md3e' && mdSeed && /^\d+\s*,\s*\d+\s*,\s*\d+$/.test(mdSeed)) {
        this.toolbar.style.setProperty('--tb-theme-rgb', mdSeed);
      } else if (accent && accent.startsWith('#')) {
        const rgb = this._hexToRgbString(accent);
        if (rgb) {
          this.toolbar.style.setProperty('--tb-theme-rgb', rgb);
        } else {
          this.toolbar.style.setProperty('--tb-theme-rgb', theme === 'dark' ? '10, 132, 255' : '0, 122, 255');
        }
      } else {
        this.toolbar.style.setProperty('--tb-theme-rgb', theme === 'dark' ? '10, 132, 255' : '0, 122, 255');
      }
    }

    _hexToRgbString(hex) {
      const h = hex.replace('#', '').trim();
      if (!/^[0-9a-f]{6}$/i.test(h)) return null;
      return `${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}`;
    }

    _bindEvents() {
      this.toolbar.addEventListener('pointerdown', (e) => {
        const btn = e.target.closest('button');
        if (!btn || this.reducedMotion) return;
        this.springs.barScaleX.vel += 0.22;
        this.springs.barScaleY.vel -= 0.11;
        this._startLoop();
      }, { passive: true });

      // Guarantee closing even if #voiceDictateBtn moved slightly between down & up,
      // without blocking window-level pointerup listeners (e.g. glisse-ios attachPress).
      if (this.voiceBtn) {
        this.voiceBtn.addEventListener('pointerup', (e) => {
          if (!this.toolbar?.classList.contains('tabbar-voice-active')) return;
          e.preventDefault();
          this._forceStopDictation();
        });
      }

      global.addEventListener('resize', () => {
        if (global.app?.isVoiceDictating || this.analyzer.active) {
          this.centerDeltaX = this._measureMicCenterDelta();
          this.springs.micOffsetX.target = this.centerDeltaX;
          this.needsRender = true;
        }
      }, { passive: true });

      if (global.matchMedia) {
        const mq = global.matchMedia('(prefers-reduced-motion: reduce)');
        const onChange = () => {
          this.reducedMotion = mq.matches;
          this.needsRender = true;
        };
        mq.addEventListener?.('change', onChange);
      }

      global.addEventListener('message', (e) => {
        if (e.origin !== global.location.origin || !e.data) return;
        if (e.data.type === 'SET_TABBAR_APPEARANCE') {
          this.setMode(e.data.mode);
        } else if (
          e.data.type === 'SET_UI_THEME' ||
          e.data.type === 'SET_THEME' ||
          e.data.type === 'SET_MD3E_COLOR' ||
          e.data.type === 'WALLPAPER_CHANGED'
        ) {
          requestAnimationFrame(() => this._syncThemeColors());
        }
      });

      global.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY) {
          this.setMode(e.newValue);
        } else if (
          e.key === 'ui-theme' ||
          e.key === 'notozApp_theme' ||
          e.key === 'md3e-seed' ||
          e.key === 'notozApp_wallpaper'
        ) {
          this._syncThemeColors();
        }
      });

      this.attrObserver = new MutationObserver(() => {
        this._syncThemeColors();
      });
      this.attrObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-ui', 'data-theme', 'style']
      });

      this._hookVoiceDictation();

      global.addEventListener('pagehide', () => this.analyzer.stop());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.analyzer.active) {
          this.analyzer.stop();
        }
      });
    }

    _forceStopDictation() {
      const now = Date.now();
      if (this._lastForceStopAt && now - this._lastForceStopAt < 350) return;
      this._lastForceStopAt = now;
      this._justStoppedAt = now;

      this.springs.micOffsetX.target = 0;
      this.analyzer.stop();
      if (this.voiceBtn && typeof this.voiceBtn.blur === 'function') {
        this.voiceBtn.blur();
      }
      if (global.app) {
        global.app.isVoiceDictating = false;
        if (typeof global.app.stopVoiceDictation === 'function') {
          global.app.stopVoiceDictation();
        }
      }
      this._startLoop();
    }

    _hookVoiceDictation() {
      const appObj = global.app;
      if (!appObj) return;

      const origToggle = appObj.toggleVoiceDictation;
      if (typeof origToggle === 'function' && !origToggle.__tabBarWrapped) {
        const self = this;
        appObj.toggleVoiceDictation = function (e, ...rest) {
          if (e) e.preventDefault?.();
          const now = Date.now();
          const stageOpen =
            this.isVoiceDictating ||
            self.analyzer.active ||
            self.toolbar?.classList.contains('tabbar-voice-active');
          if (stageOpen) {
            self._forceStopDictation();
            return;
          }
          // Ignore synthesized click right after pointerup already stopped the mic
          if (self._justStoppedAt && now - self._justStoppedAt < 450) {
            return;
          }
          return origToggle.apply(this, [e, ...rest]);
        };
        appObj.toggleVoiceDictation.__tabBarWrapped = true;
      }

      const origStart = appObj.startVoiceDictation;
      if (typeof origStart === 'function' && !origStart.__tabBarWrapped) {
        const self = this;
        appObj.startVoiceDictation = function (...args) {
          self.voiceBtn = document.getElementById('voiceDictateBtn') || self.voiceBtn;
          const delta = self._measureMicCenterDelta();
          self.centerDeltaX = delta;

          const res = origStart.apply(this, args);

          const speechSupported = !!(
            (global.NotozNativeBridge && typeof global.NotozNativeBridge.startSpeechRecognition === 'function') ||
            global.SpeechRecognition ||
            global.webkitSpeechRecognition
          );
          if (!speechSupported && !this.isVoiceDictating) {
            return res;
          }

          if (self.reducedMotion) {
            self.springs.micOffsetX.val = delta;
            self.springs.micOffsetX.target = delta;
          } else {
            // Real #voiceDictateBtn glides smoothly from its slot (0) to center (delta)
            self.springs.micOffsetX.target = delta;
          }
          self.analyzer.start();
          self._startLoop();
          return res;
        };
        appObj.startVoiceDictation.__tabBarWrapped = true;
      }

      const origStop = appObj.stopVoiceDictation;
      if (typeof origStop === 'function' && !origStop.__tabBarWrapped) {
        const self = this;
        appObj.stopVoiceDictation = function (...args) {
          const res = origStop.apply(this, args);
          // Glide real #voiceDictateBtn smoothly back to its original slot
          self.springs.micOffsetX.target = 0;
          self.analyzer.stop();
          self._startLoop();
          return res;
        };
        appObj.stopVoiceDictation.__tabBarWrapped = true;
      }

      const origSpeechEvent = global.onSpeechEvent;
      if (typeof origSpeechEvent === 'function' && !origSpeechEvent.__tabBarWrapped) {
        const self = this;
        global.onSpeechEvent = function (event, payload) {
          const res = origSpeechEvent.call(this, event, payload);
          if (event === 'speaking' || event === 'listening') {
            const pitchHint = typeof payload?.pitch === 'number' ? payload.pitch : 0.55;
            const ampHint = typeof payload?.rms === 'number' ? payload.rms : 0.6;
            self.analyzer.triggerFallbackPulse(ampHint, pitchHint);
            self._startLoop();
          } else if (event === 'end' || event === 'stopped' || event === 'permission_denied') {
            self.springs.micOffsetX.target = 0;
            self.analyzer.stop();
            self._startLoop();
          }
          return res;
        };
        global.onSpeechEvent.__tabBarWrapped = true;
      }
    }

    _stepSpring(spring, stiffness, damping, dt) {
      const force = (spring.target - spring.val) * stiffness;
      spring.vel += force * dt;
      spring.vel *= Math.exp(-damping * dt);
      spring.val += spring.vel * dt;
      return Math.abs(spring.target - spring.val) > 0.0008 || Math.abs(spring.vel) > 0.0008;
    }

    _startLoop() {
      if (this.rafId) return;
      this.lastTime = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.032, Math.max(0.004, (now - this.lastTime) / 1000));
        this.lastTime = now;

        const isDictating = !!(global.app?.isVoiceDictating || this.analyzer.active);
        const audio = this.analyzer.sample();

        if (isDictating) {
          this.springs.micOffsetX.target = this.centerDeltaX;
        } else {
          this.springs.micOffsetX.target = 0;
        }

        if (audio.speechStarted && !this.reducedMotion) {
          const strength = 0.30 + audio.pitch * 0.70;
          this.springs.barScaleX.vel += 0.45 * strength;
          this.springs.barScaleY.vel -= 0.20 * strength;
          this.springs.micScaleX.vel += 1.5 * strength;
          this.springs.micScaleY.vel += 1.2 * strength;
          this.springs.haloScale.vel += 2.6 * strength;
          this.springs.waveAmp.vel += 2.2 * strength;
          this._triggerMicRipple();
        }

        if (isDictating && audio.voiceActive && !this.reducedMotion) {
          const pitchBoost = 0.50 + audio.pitch * 0.95;
          const stretch = audio.amplitude * 0.020 * pitchBoost;
          this.springs.barScaleX.target = 1 + stretch;
          this.springs.barScaleY.target = 1 - stretch * 0.45;
          this.springs.micScaleX.target = 1.08 + audio.amplitude * 0.22 * pitchBoost;
          this.springs.micScaleY.target = 1.06 + audio.amplitude * 0.16 * pitchBoost;
          this.springs.haloScale.target = 1.18 + audio.amplitude * 0.65 * pitchBoost;
          this.springs.waveAmp.target = clamp(0.28 + audio.amplitude * 0.78 * pitchBoost, 0.24, 1.15);
        } else if (isDictating && !this.reducedMotion) {
          const breath = 0.5 + 0.5 * Math.sin(now * 0.0032);
          this.springs.barScaleX.target = 1;
          this.springs.barScaleY.target = 1;
          this.springs.micScaleX.target = 1.04 + breath * 0.05;
          this.springs.micScaleY.target = 1.04 + breath * 0.05;
          this.springs.haloScale.target = 1.04 + breath * 0.16;
          this.springs.waveAmp.target = 0.16 + breath * 0.08;
        } else {
          this.springs.barScaleX.target = 1;
          this.springs.barScaleY.target = 1;
          this.springs.micScaleX.target = 1;
          this.springs.micScaleY.target = 1;
          this.springs.haloScale.target = 1;
          this.springs.waveAmp.target = 0.06;
        }

        this.springs.colorIntensity.target = audio.voiceActive
          ? clamp(0.36 + audio.amplitude * 0.58 + audio.pitch * 0.22, 0.26, 1)
          : isDictating
            ? 0.24
            : 0;
        this.springs.pitchEnergy.target = audio.voiceActive ? audio.pitch : 0.32;

        if (isDictating && !this.reducedMotion) {
          const waveSpeed = 3.4 + audio.pitch * 6.8 + audio.amplitude * 4.2;
          this.wavePhase = (this.wavePhase + dt * waveSpeed) % (Math.PI * 200);
          this.auroraPhase = (this.auroraPhase + dt * (0.9 + audio.amplitude * 2.2)) % (Math.PI * 2);
          if (this.mode === MODE_AI) {
            this.huePhase = (this.huePhase + dt * (14 + this.springs.colorIntensity.val * 38)) % 360;
          }
        }

        let moving = false;
        moving = this._stepSpring(this.springs.barScaleX, 200, 14, dt) || moving;
        moving = this._stepSpring(this.springs.barScaleY, 200, 14, dt) || moving;
        // Critically-damped smooth glide for the real mic button
        moving = this._stepSpring(this.springs.micOffsetX, 175, 25, dt) || moving;
        moving = this._stepSpring(this.springs.micScaleX, 210, 16, dt) || moving;
        moving = this._stepSpring(this.springs.micScaleY, 200, 16, dt) || moving;
        moving = this._stepSpring(this.springs.haloScale, 160, 12, dt) || moving;
        moving = this._stepSpring(this.springs.waveAmp, 190, 13, dt) || moving;
        moving = this._stepSpring(this.springs.rippleProgress, 45, 9, dt) || moving;
        moving = this._stepSpring(this.springs.colorIntensity, 85, 13, dt) || moving;
        moving = this._stepSpring(this.springs.pitchEnergy, 70, 12, dt) || moving;

        this._renderFrame(isDictating, audio.voiceActive);

        if (
          moving ||
          isDictating ||
          this.springs.colorIntensity.val > 0.005 ||
          Math.abs(this.springs.micOffsetX.val) > 0.25 ||
          this.needsRender
        ) {
          this.needsRender = false;
          this.rafId = requestAnimationFrame(tick);
        } else {
          // Cleanly clear inline transform once settled back at resting slot
          if (this.voiceBtn && !isDictating) {
            this.voiceBtn.style.transform = '';
          }
          this.rafId = 0;
        }
      };
      this.rafId = requestAnimationFrame(tick);
    }

    _renderFrame(isDictating, voiceActive) {
      if (!this.toolbar) return;

      const s = this.springs;
      let micAniEnabled = true;
      try {
        micAniEnabled = localStorage.getItem('notozApp_mic_ani_enabled') !== 'false';
      } catch (_) {}
      const activeVoice = micAniEnabled && (isDictating || voiceActive);

      this.toolbar.classList.toggle('tabbar-voice-active', activeVoice);
      if (this.stageEl) {
        this.stageEl.setAttribute('aria-hidden', String(!activeVoice));
      }

      if (!this.reducedMotion && micAniEnabled) {
        const barTransform = `translate3d(0, 0, 0) scale3d(${s.barScaleX.val.toFixed(4)}, ${s.barScaleY.val.toFixed(4)}, 1)`;
        this.toolbar.style.transform = barTransform;
        if (this.glassLayer) this.glassLayer.style.transform = barTransform;

        if (this.voiceBtn) {
          this.voiceBtn.style.transform = `translate3d(${s.micOffsetX.val.toFixed(2)}px, 0, 0) scale3d(${s.micScaleX.val.toFixed(4)}, ${s.micScaleY.val.toFixed(4)}, 1)`;
        }
        if (this.micHaloEl) {
          this.micHaloEl.style.transform = `scale3d(${s.haloScale.val.toFixed(3)}, ${s.haloScale.val.toFixed(3)}, 1)`;
        }
        if (this.micRippleEl) {
          const rp = clamp(s.rippleProgress.val, 0, 1);
          const rScale = 1 + rp * 1.45;
          const rAlpha = rp < 0.96 ? (1 - rp) * 0.65 : 0;
          this.micRippleEl.style.transform = `scale3d(${rScale.toFixed(3)}, ${rScale.toFixed(3)}, 1)`;
          this.micRippleEl.style.opacity = rAlpha.toFixed(3);
        }
        if (this.auroraEl) {
          const ax = Math.sin(this.auroraPhase) * 18;
          this.auroraEl.style.transform = `translate3d(${ax.toFixed(2)}%, 0, 0)`;
        }

        const amp = Math.max(0.05, s.waveAmp.val);
        const freqScale = 0.85 + s.pitchEnergy.val * 0.65;
        const dPri = this._buildSmoothWavePath(amp, this.wavePhase, freqScale, 0);
        const dSec = this._buildSmoothWavePath(amp * 0.78, this.wavePhase * 0.86, freqScale * 1.14, 1.35);
        const dTer = this._buildSmoothWavePath(amp * 0.56, this.wavePhase * 0.72, freqScale * 1.32, 2.75);
        const dOvr = this._buildSmoothWavePath(amp * (0.45 + s.colorIntensity.val * 0.65), this.wavePhase * 1.25, freqScale * 1.65, 4.1);

        if (this.leftWavePrimary) this.leftWavePrimary.setAttribute('d', dPri);
        if (this.rightWavePrimary) this.rightWavePrimary.setAttribute('d', dPri);
        if (this.leftWaveSecondary) this.leftWaveSecondary.setAttribute('d', dSec);
        if (this.rightWaveSecondary) this.rightWaveSecondary.setAttribute('d', dSec);
        if (this.leftWaveTertiary) this.leftWaveTertiary.setAttribute('d', dTer);
        if (this.rightWaveTertiary) this.rightWaveTertiary.setAttribute('d', dTer);
        if (this.leftWaveOvertone) this.leftWaveOvertone.setAttribute('d', dOvr);
        if (this.rightWaveOvertone) this.rightWaveOvertone.setAttribute('d', dOvr);
      } else {
        this.toolbar.style.transform = '';
        if (this.glassLayer) this.glassLayer.style.transform = '';
        if (this.voiceBtn) {
          this.voiceBtn.style.transform = activeVoice
            ? `translate3d(${s.micOffsetX.target.toFixed(2)}px, 0, 0)`
            : '';
        }
      }

      const intensity = clamp(s.colorIntensity.val, 0, 1);
      const pitch = clamp(s.pitchEnergy.val, 0, 1);
      const hueBase = (212 + this.huePhase + pitch * 48) % 360;
      const hueComp1 = (hueBase + 46) % 360;
      const hueComp2 = (hueBase + 102) % 360;

      this.toolbar.style.setProperty('--tb-intensity', intensity.toFixed(3));
      this.toolbar.style.setProperty('--tb-pitch', pitch.toFixed(3));
      this.toolbar.style.setProperty('--tb-hue-1', hueBase.toFixed(1));
      this.toolbar.style.setProperty('--tb-hue-2', hueComp1.toFixed(1));
      this.toolbar.style.setProperty('--tb-hue-3', hueComp2.toFixed(1));
    }
  }

  const instance = new DynamicTabBar();
  global.NotozTabBar = instance;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => instance.init());
  } else {
    instance.init();
  }
})(window);
