/**
 * NEXUS AURA — Signature Edition Application Shell & Orchestrator
 * Preserves 100% of HttpOnly Cookie Auth, CSRF, RBAC, SSE Revocation & Real Telemetry Integrity.
 */
import { StreamClient } from './stream.js';
import { KioskManager } from './kiosk.js';
import { AuraChartManager } from './aura/charts.js';
import { AmbientDisplayController } from './aura/ambient.js';
import { LivingInterfaceEngine } from './aura/living-engine.js';
import { AuraViews, MODULE_CATALOG } from './aura/views.js';
import { icon } from './aura/icons.js';

class NexusAuraApp {
  constructor() {
    const params = new URLSearchParams(window.location.search);
    this.currentViewKey = params.get('view') && AuraViews[params.get('view')] ? params.get('view') : 'executive';
    this.currentUser = null;
    this.serverMode = 'PRODUCTION';
    this.refreshTimer = null;
    this.clockTimer = null;
    this.gamingPollTimer = null;
    this._navSeq = 0;
    this._navController = null;
    this._activeViewController = null;
    this._activeViewRoot = null;
    this._activeViewKey = null;
    this._activeViewDisposers = [];
    this._inPlaceBusy = false;
    this.viewState = {}; // Persistent per-view filter/range/mode state across updates
    this.isIpadWebKit = this._detectIpadWebKit();
    this.perfProfile = this._loadPref('nexus_aura_perf', this.isIpadWebKit ? 'balanced' : 'balanced');
    this.ipadTurbo = this._loadPref('nexus_aura_ipad_turbo', this.isIpadWebKit ? 'true' : 'false') === 'true';
    this.density = this._loadPref('nexus_aura_density', 'comfortable');

    // Clear any legacy localStorage auth tokens (strictly HttpOnly cookie sessions)
    try {
      localStorage.removeItem('nexus_auth_token');
      localStorage.removeItem('nexus_token');
    } catch {}

    this.charts = new AuraChartManager();
    this.stream = new StreamClient('/api/v1/stream');
    this.living = new LivingInterfaceEngine({ app: this });
    this.kiosk = new KioskManager({
      onLockChange: () => {},
      onMaskChange: (masked) => this._updateMaskIcon(masked),
      onAuthenticated: (user) => this.handleAuthenticated(user)
    });

    this.api = {
      request: async (endpoint, opts = {}) => {
        const headers = { ...(opts.headers || {}) };
        if (opts.body && !headers['Content-Type']) {
          headers['Content-Type'] = 'application/json';
        }
        const res = await fetch(`/api/v1${endpoint}`, {
          credentials: 'same-origin',
          ...opts,
          headers
        });
        if (res.status === 401) {
          this.handleSessionExpired();
          throw new Error('HTTP 401');
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok && opts.throwOnError) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        return data;
      },
      get: async (endpoint, { signal } = {}) => {
        const res = await fetch(`/api/v1${endpoint}`, { credentials: 'same-origin', signal });
        if (res.status === 401) {
          this.handleSessionExpired();
          throw new Error('HTTP 401');
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      },
      post: async (endpoint, payload = {}, { signal } = {}) => {
        const res = await fetch(`/api/v1${endpoint}`, {
          method: 'POST',
          credentials: 'same-origin',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.status === 401) {
          this.handleSessionExpired();
          throw new Error('HTTP 401');
        }
        return res.json();
      },
      put: async (endpoint, payload = {}, { signal } = {}) => {
        const res = await fetch(`/api/v1${endpoint}`, {
          method: 'PUT',
          credentials: 'same-origin',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.status === 401) {
          this.handleSessionExpired();
          throw new Error('HTTP 401');
        }
        return res.json();
      },
      patch: async (endpoint, payload = {}, { signal } = {}) => {
        const res = await fetch(`/api/v1${endpoint}`, {
          method: 'PATCH',
          credentials: 'same-origin',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.status === 401) {
          this.handleSessionExpired();
          throw new Error('HTTP 401');
        }
        return res.json();
      },
      del: async (endpoint, { signal } = {}) => {
        const res = await fetch(`/api/v1${endpoint}`, {
          method: 'DELETE',
          credentials: 'same-origin',
          signal
        });
        if (res.status === 401) {
          this.handleSessionExpired();
          throw new Error('HTTP 401');
        }
        return res.json();
      },
      executeAction: async (actionKey, params = {}) => {
        const res = await fetch('/api/v1/actions/execute', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ actionKey, params })
        });
        if (res.status === 401) this.handleSessionExpired();
        return res.json();
      }
    };

    this.ambient = new AmbientDisplayController({
      api: this.api,
      charts: this.charts,
      living: this.living,
      onNavigate: (viewKey) => this.navigate(viewKey),
      onExit: () => this.refreshCurrentViewInPlace()
    });
  }

  _detectIpadWebKit() {
    try {
      const ua = navigator.userAgent || '';
      const isIpad = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
      const isWebKit = /AppleWebKit/i.test(ua) && !/Chrome|CriOS|Edg/i.test(ua);
      return Boolean(isIpad || (isWebKit && (navigator.maxTouchPoints || 0) > 1));
    } catch {
      return false;
    }
  }

  _loadPref(k, fallback) {
    try { return localStorage.getItem(k) || fallback; } catch { return fallback; }
  }

  setIpadTurbo(enabled) {
    this.ipadTurbo = Boolean(enabled);
    document.body.dataset.ipadTurbo = this.ipadTurbo ? 'true' : 'false';
    try { localStorage.setItem('nexus_aura_ipad_turbo', this.ipadTurbo ? 'true' : 'false'); } catch {}
    this.living?.applyMotionAttributes();
  }

  setPerfProfile(profile) {
    if (!['high', 'balanced', 'eco'].includes(profile)) return;
    this.perfProfile = profile;
    document.body.dataset.perf = profile;
    document.body.dataset.ipadTurbo = this.ipadTurbo ? 'true' : 'false';
    try { localStorage.setItem('nexus_aura_perf', profile); } catch {}
    this.living?.applyMotionAttributes();
  }

  setDensity(density) {
    this.density = density === 'compact' ? 'compact' : 'comfortable';
    document.body.classList.toggle('aura-compact', this.density === 'compact');
    try { localStorage.setItem('nexus_aura_density', this.density); } catch {}
  }

  async init() {
    this.setPerfProfile(this.perfProfile);
    this.setDensity(this.density);
    this._setupIconsAndControls();
    this._buildDock();
    this._setupPalette();
    this._setupSheet();
    this._setupClock();
    this._setupServiceWorker();
    this.kiosk.init();
    this.living.init();

    // Keyboard shortcut Ctrl+K / Cmd+K for Command Palette, Escape to close modals
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.togglePalette();
      } else if (e.key === 'Escape') {
        this.closeSheet();
        this.closePalette();
      }
    });

    this.stream.onStatusChange = (connected, label) => {
      const pulse = document.getElementById('live-stream-pulse');
      const text = document.getElementById('live-stream-text');
      if (pulse && text) {
        pulse.className = connected ? 'live-pulse' : 'live-pulse offline';
        text.textContent = label || (connected ? 'LIVE' : 'RECONN...');
      }
    };

    this.stream.onAuthRequired = () => this.handleSessionExpired();

    // 24/7 iPadOS PWA stability: recover SSE immediately when network returns or PWA resumes from background
    window.addEventListener('online', () => {
      if (this.currentUser && !this.kiosk.isLocked && !this.stream.isConnected) {
        this.stream.connect();
        this.refreshCurrentViewInPlace();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.currentUser && !this.kiosk.isLocked) {
        if (!this.stream.isConnected) this.stream.connect();
        this.refreshCurrentViewInPlace();
      }
    });

    // Strictly separate SSE telemetry arrival from full navigation — updates active view IN PLACE
    // preserving scroll, filters, ECharts instances, tooltips, and open Detail Sheets!
    this.stream.on('telemetry_tick', () => {
      if (this.currentUser && !this.kiosk.isLocked && !this.ambient.active && !document.hidden) {
        this.refreshCurrentViewInPlace();
      }
    });

    // Check existing HttpOnly session BEFORE opening SSE (zero RECONN loop)
    try {
      const meRes = await fetch('/api/v1/auth/me', { credentials: 'same-origin' });
      if (meRes.ok) {
        const me = await meRes.json();
        this.serverMode = me.mode || 'PRODUCTION';
        if (me.authenticated && me.user) {
          this.handleAuthenticated(me.user);
          return;
        }
        if (me.mode && me.mode !== 'PRODUCTION') {
          this.stream.connect();
          await this.navigate(this.currentViewKey);
          return;
        }
      }
    } catch {}

    this.stream.disconnect('AUTH');
    this.kiosk.showLockScreen({ reason: 'Autentique-se via PIN KIOSK (6 dígitos) ou Admin Login' });
  }

  _setupIconsAndControls() {
    const setBtn = (id, ic, handler) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.innerHTML = icon(ic, 18);
      if (handler) el.addEventListener('click', handler);
    };
    setBtn('btn-command-palette', 'search', () => this.togglePalette());
    setBtn('btn-ambient-mode', 'ambient', () => this.ambient.open());
    setBtn('btn-night-mode', 'moon', () => {
      const on = this.kiosk.toggleNightMode();
      document.getElementById('btn-night-mode')?.classList.toggle('active', on);
    });
    setBtn('btn-toggle-mask', 'eye', () => this.kiosk.toggleFinancialMask());
    setBtn('btn-lock-kiosk', 'lock', () => this.logoutAndLock());
    setBtn('aura-sheet-close', 'close', () => this.closeSheet());
    setBtn('aura-palette-close', 'close', () => this.closePalette());
    const sIcon = document.getElementById('aura-palette-search-icon');
    if (sIcon) sIcon.innerHTML = icon('search', 17);
  }

  _updateMaskIcon(masked) {
    document.getElementById('btn-toggle-mask')?.classList.toggle('active', !masked);
  }

  _buildDock() {
    const dock = document.getElementById('aura-dock');
    if (!dock) return;
    const dockItems = MODULE_CATALOG.filter(m => m.dock);
    for (const m of dockItems) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'aura-dock-btn';
      btn.dataset.view = m.key;
      btn.innerHTML = `${icon(m.icon, 17)}<span class="dock-lbl">${m.label}</span>`;
      btn.addEventListener('click', () => this.navigate(m.key));
      dock.appendChild(btn);
    }
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'aura-dock-btn';
    moreBtn.id = 'aura-dock-more';
    moreBtn.innerHTML = `${icon('more', 17)}<span class="dock-lbl">Módulos</span>`;
    moreBtn.addEventListener('click', () => this.togglePalette());
    dock.appendChild(moreBtn);

    window.addEventListener('resize', () => this._positionDockIndicator());
  }

  _positionDockIndicator() {
    const dock = document.getElementById('aura-dock');
    const ind = document.getElementById('aura-dock-indicator');
    if (!dock || !ind) return;
    const activeBtn = dock.querySelector(`.aura-dock-btn[data-view="${this.currentViewKey}"]`) || document.getElementById('aura-dock-more');
    if (!activeBtn) { ind.style.opacity = '0'; return; }
    const x = activeBtn.offsetLeft - 6;
    ind.style.opacity = '1';
    ind.style.width = `${activeBtn.offsetWidth}px`;
    ind.style.transform = `translateX(${x}px)`;
  }

  _setupPalette() {
    const input = document.getElementById('aura-palette-input');
    let searchSeq = 0;
    const renderGrid = async (query = '') => {
      const grid = document.getElementById('aura-palette-grid');
      if (!grid) return;
      const q = query.trim().toLowerCase();
      const seq = ++searchSeq;
      const list = MODULE_CATALOG.filter(m => !q || m.label.toLowerCase().includes(q) || m.key.includes(q));
      const renderTiles = (extra = []) => {
        const modHtml = list.map(m => `
          <button type="button" class="aura-module-tile ${m.key === this.currentViewKey ? 'active' : ''}" data-pal-view="${m.key}">
            <span style="color:var(--aura-glacier); display:inline-flex;">${icon(m.icon, 18)}</span>
            <span>${m.label}</span>
          </button>
        `).join('');
        const extraHtml = extra.map(item => `
          <button type="button" class="aura-module-tile" data-pal-view="${item.view}" style="border-color:rgba(128,117,245,0.35);">
            <span class="aura-pill iris" style="font-size:9px;">${item.type}</span>
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${item.title}</span>
          </button>
        `).join('');
        grid.innerHTML = modHtml + extraHtml;
        grid.querySelectorAll('[data-pal-view]').forEach(btn => {
          btn.addEventListener('click', () => {
            this.closePalette();
            this.navigate(btn.dataset.palView);
          });
        });
      };
      renderTiles([]);
      if (q.length >= 2) {
        try {
          const res = await this.api.get(`/search?q=${encodeURIComponent(q)}`);
          if (seq === searchSeq && Array.isArray(res?.results) && res.results.length > 0) {
            renderTiles(res.results.slice(0, 8));
          }
        } catch {}
      }
    };
    this._renderPaletteGrid = renderGrid;
    input?.addEventListener('input', (e) => renderGrid(e.target.value));
    document.getElementById('aura-backdrop')?.addEventListener('click', () => {
      this.closeSheet();
      this.closePalette();
    });
  }

  togglePalette() {
    const pal = document.getElementById('aura-palette');
    if (!pal) return;
    if (pal.classList.contains('open')) this.closePalette();
    else {
      this.closeSheet();
      this._renderPaletteGrid('');
      const inp = document.getElementById('aura-palette-input');
      if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 60); }
      document.getElementById('aura-backdrop')?.classList.add('open');
      pal.classList.add('open');
    }
  }

  closePalette() {
    document.getElementById('aura-palette')?.classList.remove('open');
    if (!document.getElementById('aura-sheet')?.classList.contains('open')) {
      document.getElementById('aura-backdrop')?.classList.remove('open');
    }
  }

  _setupSheet() {}

  openSheet({ title, subtitle = '', badgeHtml = '', bodyHtml = '' }) {
    this.closePalette();
    const sheet = document.getElementById('aura-sheet');
    if (!sheet) return;
    document.getElementById('aura-sheet-title').textContent = title || 'Detalhes';
    document.getElementById('aura-sheet-subtitle').textContent = subtitle || '';
    document.getElementById('aura-sheet-badge').innerHTML = badgeHtml || '';
    document.getElementById('aura-sheet-body').innerHTML = bodyHtml || '';
    document.getElementById('aura-backdrop')?.classList.add('open');
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
  }

  closeSheet() {
    const sheet = document.getElementById('aura-sheet');
    if (!sheet) return;
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    if (!document.getElementById('aura-palette')?.classList.contains('open')) {
      document.getElementById('aura-backdrop')?.classList.remove('open');
    }
  }

  _setupClock() {
    const tick = () => {
      const heroClock = document.getElementById('aura-hero-clock');
      if (heroClock) {
        this.living.updateClockElement(heroClock, new Date());
      }
    };
    this.clockTimer = setInterval(tick, 1000);
  }

  handleAuthenticated(user) {
    this.currentUser = user;
    this.scheduleSessionRefresh();
    this.stream.connect();
    if (this.ambient.prefs.autoRotate) this.ambient.startModuleRotation();
    this.navigate(this.currentViewKey);
  }

  handleSessionExpired() {
    this.currentUser = null;
    try { window.dispatchEvent(new CustomEvent('nexus:session-ended')); } catch {}
    this._clearTimers();
    this.ambient.stopModuleRotation();
    if (this.ambient.active) this.ambient.close();
    this.stream.disconnect('AUTH');
    if (!this.kiosk.isLocked) {
      this.kiosk.showLockScreen({ reason: 'Sessão expirada ou revogada. Faça login novamente.' });
    }
  }

  _clearTimers() {
    if (this.refreshTimer) { clearInterval(this.refreshTimer); this.refreshTimer = null; }
    if (this.gamingPollTimer) { clearInterval(this.gamingPollTimer); this.gamingPollTimer = null; }
  }

  scheduleSessionRefresh() {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.refreshTimer = setInterval(async () => {
      if (!this.currentUser) return;
      try {
        const res = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'same-origin' });
        if (res.status === 401) this.handleSessionExpired();
        else if (res.ok) this.stream.connect();
      } catch {}
    }, 6 * 3600 * 1000);
  }

  async logoutAndLock() {
    try { window.dispatchEvent(new CustomEvent('nexus:session-ended')); } catch {}
    try { await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch {}
    this.currentUser = null;
    this._unmountActiveView();
    this.charts.disposeAll();
    this._clearTimers();
    this.ambient.stopModuleRotation();
    if (this.ambient.active) this.ambient.close();
    this.stream.disconnect('AUTH');
    this.kiosk.showLockScreen({ reason: 'Sessão encerrada com segurança.' });
  }

  registerViewDisposer(fn) {
    if (typeof fn === 'function') this._activeViewDisposers.push(fn);
  }

  _unmountActiveView() {
    if (this.gamingPollTimer) { clearInterval(this.gamingPollTimer); this.gamingPollTimer = null; }
    if (this._activeViewController) {
      try { this._activeViewController.abort(); } catch {}
      this._activeViewController = null;
    }
    const prevKey = this._activeViewKey;
    const prevRoot = this._activeViewRoot;
    const prevView = prevKey ? AuraViews[prevKey] : null;
    if (prevView && typeof prevView.unmount === 'function' && prevRoot) {
      try { prevView.unmount(prevRoot, { app: this, charts: this.charts }); } catch {}
    }
    for (const fn of this._activeViewDisposers) {
      try { fn(); } catch {}
    }
    this._activeViewDisposers = [];
    this._activeViewRoot = null;
    this._activeViewKey = null;
  }

  async refreshCurrentViewInPlace() {
    if (this._inPlaceBusy) return;
    const view = AuraViews[this.currentViewKey];
    const root = this._activeViewRoot;
    if (!view || !root || !root.isConnected || typeof view.updateInPlace !== 'function') return;

    this._inPlaceBusy = true;
    const expectedView = this.currentViewKey;
    const expectedRoot = root;
    const signal = this._activeViewController?.signal;
    try {
      await view.updateInPlace(root, {
        api: this.api,
        charts: this.charts,
        kiosk: this.kiosk,
        app: this,
        living: this.living,
        signal,
        isCurrent: () => this._activeViewRoot === expectedRoot && expectedRoot.isConnected
      });
    } catch (err) {
      if (err?.name !== 'AbortError' && err?.message !== 'HTTP 401') {
        // Silent resilience on transient tick failure — keep previous real values + freshness age
      }
    } finally {
      if (this.currentViewKey === expectedView) {
        this._inPlaceBusy = false;
      } else {
        this._inPlaceBusy = false;
      }
    }
  }

  async navigate(viewKey) {
    const view = AuraViews[viewKey] || AuraViews.executive;
    const resolvedKey = AuraViews[viewKey] ? viewKey : 'executive';

    // 1. PREPARE — cancel any obsolete in-flight navigation requests (zero race conditions!)
    if (this._navController) {
      try { this._navController.abort(); } catch {}
    }
    this._navController = new AbortController();
    const navSignal = this._navController.signal;
    const viewController = new AbortController();
    const seq = ++this._navSeq;

    this.currentViewKey = resolvedKey;

    document.querySelectorAll('#aura-dock .aura-dock-btn[data-view]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === resolvedKey);
    });
    const inDock = Boolean(document.querySelector(`#aura-dock .aura-dock-btn[data-view="${resolvedKey}"]`));
    document.getElementById('aura-dock-more')?.classList.toggle('active', !inDock);
    requestAnimationFrame(() => this._positionDockIndicator());

    const titleEl = document.getElementById('current-view-title');
    if (titleEl) titleEl.textContent = view.title;

    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const url = new URL(window.location);
      url.searchParams.set('view', resolvedKey);
      url.searchParams.delete('proposal');
      window.history.replaceState(null, '', url.toString());
    }

    const stage = document.getElementById('nexus-stage');
    if (!stage) return;

    // Keep previous rendered view visible (gentle dim) instead of wiping to an empty loading screen
    const hasExistingContent = stage.children.length > 0 && !stage.textContent.includes('Inicializando NEXUS AURA');
    if (hasExistingContent) {
      stage.classList.add('aura-stage-loading');
    } else {
      stage.innerHTML = `<div style="display:flex; align-items:center; justify-content:center; height:60%; color:var(--aura-muted); font-size:13px;">Carregando ${view.title}...</div>`;
    }

    // Create persistent view root element — this EXACT element is mounted into #nexus-stage
    // so all view closures, paint() calls, event listeners & ECharts refs remain connected to the live DOM!
    const viewRoot = document.createElement('div');
    viewRoot.className = 'aura-view-root';
    viewRoot.dataset.view = resolvedKey;

    const scopedApi = {
      ...this.api,
      get: (endpoint, opts = {}) => this.api.get(endpoint, { ...opts, signal: opts.signal || (viewRoot.isConnected ? viewController.signal : navSignal) }),
      post: (endpoint, payload = {}, opts = {}) => this.api.post(endpoint, payload, { ...opts, signal: opts.signal || viewController.signal }),
      put: (endpoint, payload = {}, opts = {}) => this.api.put(endpoint, payload, { ...opts, signal: opts.signal || viewController.signal }),
      patch: (endpoint, payload = {}, opts = {}) => this.api.patch(endpoint, payload, { ...opts, signal: opts.signal || viewController.signal }),
      del: (endpoint, opts = {}) => this.api.del(endpoint, { ...opts, signal: opts.signal || viewController.signal }),
      request: (endpoint, opts = {}) => this.api.request(endpoint, { ...opts, signal: opts.signal || viewController.signal })
    };

    const viewCtx = {
      api: scopedApi,
      charts: this.charts,
      kiosk: this.kiosk,
      app: this,
      living: this.living,
      signal: navSignal,
      viewSignal: viewController.signal,
      isCurrent: () => seq === this._navSeq && !viewController.signal.aborted,
      onDispose: (fn) => this.registerViewDisposer(fn)
    };

    try {
      // 2. RENDER INTO PERSISTENT VIEW ROOT (while keeping previous view visible until ready)
      await view.render(viewRoot, viewCtx);

      // Discard stale navigation if user already clicked another tab while awaiting
      if (seq !== this._navSeq || navSignal.aborted) {
        viewController.abort();
        return;
      }

      // 3. UNMOUNT PREVIOUS VIEW & DISPOSE OLD CHARTS/TIMERS/LISTENERS
      const pending = [...this.charts._pendingMounts];
      this._unmountActiveView();
      this.charts.disposeAll();
      this.charts._pendingMounts = pending;

      // 4. MOUNT THE EXACT viewRoot ELEMENT ITSELF INTO #nexus-stage (ZERO DETACHED CLOSURES!)
      stage.replaceChildren(viewRoot);
      this._activeViewRoot = viewRoot;
      this._activeViewKey = resolvedKey;
      this._activeViewController = viewController;
      stage.classList.remove('aura-stage-loading');
      stage.scrollTop = 0;

      // 5. FLUSH ECHARTS MOUNTS ONTO LIVE CONNECTED DOM & DECORATE LIVING ORBITS
      this.charts.flushPendingMounts();
      this.living.decorateLivingStage(viewRoot);

      if (typeof view.afterMount === 'function') {
        await view.afterMount(viewRoot, viewCtx);
      }

      // Live incremental refresh every 4s on Cockpit Gamer & Control Deck (strictly in-place, never resets interactions)
      if (resolvedKey === 'gaming' || resolvedKey === 'deck') {
        this.gamingPollTimer = setInterval(() => {
          if (!document.hidden && this.currentViewKey === resolvedKey && this.currentUser && !this.kiosk.isLocked) {
            this.refreshCurrentViewInPlace();
          }
        }, 4000);
      }
    } catch (err) {
      viewController.abort();
      if (err?.name === 'AbortError' || seq !== this._navSeq) return;
      stage.classList.remove('aura-stage-loading');
      if (err.message !== 'HTTP 401') {
        stage.innerHTML = `<div class="aura-card" style="max-width:520px; margin:40px auto;"><div style="font-weight:700; color:var(--aura-crimson);">Erro ao carregar ${view.title}</div><div class="aura-sub" style="margin-top:6px;">${err.message}</div></div>`;
      }
    }
  }

  _setupServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
        reg.update().catch(() => {});
      }).catch(() => {});
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.nexus = new NexusAuraApp();
  window.nexus.init();
});
