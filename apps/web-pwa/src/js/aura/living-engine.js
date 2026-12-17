/**
 * NEXUS AURA — Living Interface Engine
 * Centralizes all 3 motion disciplines strictly separated from operational semantics:
 *   1. Ambient Motion     — Long-cycle (28s-72s) GPU-composited atmospheric drift, hero sheen & minute transitions
 *   2. Data Motion        — Smooth numeric interpolation, threshold color shifts & real-telemetry arrival pulses
 *   3. Interaction Motion — Directional crossfade transitions, tactile springs & staggered editorial reveals
 *
 * Performance & iPad 5th Gen (Apple A9, 2 GB RAM, iPadOS 16) Safety:
 * - Zero permanent requestAnimationFrame loops (short self-terminating numeric tweens only)
 * - Auto-pauses decorative motion when document.hidden, prefers-reduced-motion, or data-perf="eco"
 * - Idle Experience never interrupts forms, modals, login, Detail Sheets, Command Palette, or Admin Studio
 */

const LIVING_PREF_KEY = 'nexus_aura_living_prefs';

export const DEFAULT_LIVING_PREFS = {
  motionIntensity: 'living', // 'minimal' | 'calm' | 'living'
  idleEnabled: true,
  idleTimeoutSec: 60,        // 30 | 60 | 120 | custom (15-600)
  idleAction: 'ambient',     // 'ambient' | 'rotate' | 'home'
  autoRotate: false,
  rotateSeconds: 45,
  favoriteModules: ['executive', 'infrastructure', 'gaming', 'applications'],
  nightScheduleEnabled: true,
  nightStartHour: 23,
  nightEndHour: 7,
  idlePrivacyMask: true,
  returnToHomeOnIdle: false
};

export class LivingInterfaceEngine {
  constructor({ app }) {
    this.app = app;
    this.prefs = this.loadPrefs();
    this.isIdle = false;
    this._idleTimer = null;
    this._sheenTimer = null;
    this._lastMinuteStr = '';
    this._activeTweens = new Set();
    this._boundActivity = () => this.recordUserActivity();
    this._boundVisibility = () => this._syncVisibilityState();
  }

  loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(LIVING_PREF_KEY) || '{}');
      return {
        ...DEFAULT_LIVING_PREFS,
        ...raw,
        idleTimeoutSec: Math.max(15, Math.min(600, Number(raw.idleTimeoutSec) || DEFAULT_LIVING_PREFS.idleTimeoutSec)),
        rotateSeconds: Math.max(15, Math.min(300, Number(raw.rotateSeconds) || DEFAULT_LIVING_PREFS.rotateSeconds)),
        favoriteModules: Array.isArray(raw.favoriteModules) && raw.favoriteModules.length > 0
          ? raw.favoriteModules
          : [...DEFAULT_LIVING_PREFS.favoriteModules]
      };
    } catch {
      return { ...DEFAULT_LIVING_PREFS };
    }
  }

  savePrefs(partial) {
    this.prefs = { ...this.prefs, ...partial };
    this.prefs.idleTimeoutSec = Math.max(15, Math.min(600, Number(this.prefs.idleTimeoutSec) || 60));
    this.prefs.rotateSeconds = Math.max(15, Math.min(300, Number(this.prefs.rotateSeconds) || 45));
    try { localStorage.setItem(LIVING_PREF_KEY, JSON.stringify(this.prefs)); } catch {}
    this.applyMotionAttributes();
    this.resetIdleTimer();
    if (this.app?.ambient) {
      this.app.ambient.savePrefs({
        autoRotate: Boolean(this.prefs.autoRotate),
        rotateSeconds: this.prefs.rotateSeconds,
        modules: this.prefs.favoriteModules
      });
    }
    return this.prefs;
  }

  init() {
    this.applyMotionAttributes();
    this._syncVisibilityState();

    // Passive global user-activity detection for Idle Experience & auto-rotation safety
    ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach(evt => {
      window.addEventListener(evt, this._boundActivity, { passive: true });
    });
    document.addEventListener('visibilitychange', this._boundVisibility);

    this.resetIdleTimer();
    this._startAlternatingSheen();
  }

  destroy() {
    ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach(evt => {
      window.removeEventListener(evt, this._boundActivity);
    });
    document.removeEventListener('visibilitychange', this._boundVisibility);
    clearTimeout(this._idleTimer);
    clearInterval(this._sheenTimer);
    for (const rafId of this._activeTweens) cancelAnimationFrame(rafId);
    this._activeTweens.clear();
  }

  isReducedMotion() {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
    const perf = document.body?.dataset?.perf || 'balanced';
    return perf === 'eco' || this.prefs.motionIntensity === 'minimal';
  }

  applyMotionAttributes() {
    if (!document.body) return;
    document.body.dataset.motion = this.prefs.motionIntensity || 'living';
    this._syncVisibilityState();
  }

  _syncVisibilityState() {
    if (!document.body) return;
    const shouldPause = Boolean(document.hidden || this.isReducedMotion());
    document.body.classList.toggle('aura-motion-paused', shouldPause);
  }

  /**
   * Determines whether the user is currently performing sensitive/interactive work
   * that MUST NEVER be interrupted by idle mode or module auto-rotation.
   */
  isUserBusy() {
    if (!this.app?.currentUser || this.app?.kiosk?.isLocked) return true;
    if (this.app.currentViewKey === 'settings') return true;
    if (document.getElementById('aura-sheet')?.classList.contains('open')) return true;
    if (document.getElementById('aura-palette')?.classList.contains('open')) return true;
    const active = document.activeElement;
    if (active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return true;
    return false;
  }

  recordUserActivity() {
    if (this.isIdle) {
      this.isIdle = false;
      document.body?.classList.remove('aura-idle-active');
    }
    this.app?.ambient?.pauseRotationOnInteraction?.();
    this.resetIdleTimer();
  }

  resetIdleTimer() {
    clearTimeout(this._idleTimer);
    if (!this.prefs.idleEnabled) return;
    this._idleTimer = setTimeout(() => this._onIdleTriggered(), this.prefs.idleTimeoutSec * 1000);
  }

  _onIdleTriggered() {
    if (document.hidden || this.isUserBusy()) {
      this.resetIdleTimer();
      return;
    }

    this.isIdle = true;
    document.body?.classList.add('aura-idle-active');

    // Enforce idle privacy mask if enabled
    if (this.prefs.idlePrivacyMask && this.app?.kiosk && !this.app.kiosk.isFinancialMasked) {
      this.app.kiosk.toggleFinancialMask();
    }

    // Optional return to overview or open Ambient Display / start favorite rotation
    if (this.prefs.idleAction === 'ambient' && this.app?.ambient && !this.app.ambient.active) {
      this.app.ambient.open();
    } else if (this.prefs.idleAction === 'home' && this.app.currentViewKey !== 'executive') {
      this.app.navigate('executive');
    } else if (this.prefs.autoRotate && this.app?.ambient && !this.app.ambient.active) {
      this.app.ambient.startModuleRotation();
    }
  }

  /**
   * Decorative alternating subtle sheen across hero/elevated cards (never moves text or buttons).
   * Long 26-second cadence; skipped entirely when paused, hidden, ECO, or minimal motion.
   */
  _startAlternatingSheen() {
    clearInterval(this._sheenTimer);
    let idx = 0;
    this._sheenTimer = setInterval(() => {
      if (document.hidden || this.isReducedMotion()) return;
      const cards = document.querySelectorAll('#nexus-stage .aura-card.hero-accent, #nexus-stage .aura-card.elevated');
      if (!cards.length) return;
      const target = cards[idx % cards.length];
      idx = (idx + 1) % cards.length;
      if (!target) return;
      target.classList.remove('aura-sheen-sweep');
      // Force single reflow only on this one target to re-trigger subtle CSS sheen
      void target.offsetWidth;
      target.classList.add('aura-sheen-sweep');
    }, 26000);
  }

  /**
   * Smooth minute transition on desk/hero clocks (animates ONLY when minute actually changes)
   */
  updateClockElement(el, now = new Date()) {
    if (!el) return;
    const str = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (el.textContent !== str) {
      el.textContent = str;
      if (!this.isReducedMotion() && this._lastMinuteStr) {
        el.classList.remove('aura-clock-flip');
        void el.offsetWidth;
        el.classList.add('aura-clock-flip');
      }
      this._lastMinuteStr = str;
    }
  }

  /**
   * Data Motion: Smooth short-lived numeric tween (380ms ease-out cubic, auto-terminates).
   * Preserves zero legitimately and displays 'N/D' cleanly for null/undefined.
   */
  animateNumber(el, targetVal, { decimals = 0, prefix = '', suffix = '', fallback = 'N/D', duration = 380 } = {}) {
    if (!el) return;
    if (targetVal === null || targetVal === undefined || !Number.isFinite(Number(targetVal))) {
      el.textContent = fallback;
      el.dataset.numVal = '';
      return;
    }
    const end = Number(targetVal);
    const prevRaw = el.dataset.numVal;
    const start = (prevRaw !== undefined && prevRaw !== '' && Number.isFinite(Number(prevRaw))) ? Number(prevRaw) : end;
    el.dataset.numVal = String(end);

    const fmt = (v) => `${prefix}${decimals > 0 ? v.toFixed(decimals) : Math.round(v)}${suffix}`;

    if (this.isReducedMotion() || Math.abs(end - start) < 0.05 || document.hidden) {
      el.textContent = fmt(end);
      return;
    }

    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(start + (end - start) * eased);
      if (p < 1) {
        const id = requestAnimationFrame(step);
        this._activeTweens.add(id);
      } else {
        el.textContent = fmt(end);
      }
    };
    const id = requestAnimationFrame(step);
    this._activeTweens.add(id);
  }

  /**
   * Data Motion: Brief luminous pulse on a card/badge ONLY when genuine telemetry changed
   */
  triggerDataPulse(el) {
    if (!el || this.isReducedMotion() || document.hidden) return;
    el.classList.remove('aura-data-pulse');
    void el.offsetWidth;
    el.classList.add('aura-data-pulse');
  }

  /**
   * Semantic threshold color helper (maps real load/temperature measurements to palette colors)
   */
  static thresholdColor(value, warnAt = 75, critAt = 90, baseColor = '#43C9EF') {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '#5C6582';
    const n = Number(value);
    if (n >= critAt) return '#F85A79'; // crimson
    if (n >= warnAt) return '#F4B86A'; // amber
    return baseColor;
  }

  /**
   * Human-readable freshness age string from ISO timestamp
   */
  static formatAge(isoTs) {
    if (!isoTs) return 'N/D';
    const diffSec = Math.max(0, Math.round((Date.now() - new Date(isoTs).getTime()) / 1000));
    if (diffSec < 5) return 'agora';
    if (diffSec < 60) return `há ${diffSec}s`;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `há ${mins}m`;
    return `há ${Math.floor(mins / 60)}h`;
  }
}
