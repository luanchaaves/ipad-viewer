import { StreamClient } from './stream.js';
import { KioskManager } from './kiosk.js';
import { Views } from './views/index.js';
import { ProposalA, ProposalB, ProposalC, ProposalD } from './views/proposals.js';
import { showToast, executeAction, confirmAction } from './components/toast.js';

class NexusApp {
  constructor() {
    const urlParams = new URLSearchParams(window.location.search);
    const designParam = urlParams.get('proposal') || urlParams.get('design')?.replace(/^proposal-?/, '') || 'd';
    this.activeProposal = ['a', 'b', 'c', 'd'].includes(designParam.toLowerCase()) ? designParam.toLowerCase() : 'd';
    this.currentViewKey = urlParams.get('view') || 'executive';
    this.currentUser = null;
    this.refreshTimer = null;

    // Clear any legacy localStorage tokens so sessions rely strictly on HttpOnly cookies
    try {
      localStorage.removeItem('nexus_auth_token');
      localStorage.removeItem('nexus_token');
    } catch {}

    this.stream = new StreamClient('/api/v1/stream');
    this.kiosk = new KioskManager({
      onLockChange: (locked) => this.handleLockState(locked),
      onMaskChange: (masked) => this.handleMaskState(masked),
      onAuthenticated: (user) => this.handleAuthenticated(user)
    });

    this.api = {
      get: async (endpoint) => {
        const res = await fetch(`/api/v1${endpoint}`, { credentials: 'same-origin' });
        if (res.status === 401) {
          this.handleSessionExpired();
          throw new Error('HTTP 401');
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      },
      post: async (endpoint, payload = {}) => {
        const res = await fetch(`/api/v1${endpoint}`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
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
        if (res.status === 401) {
          this.handleSessionExpired();
        }
        return res.json();
      }
    };
  }

  async init() {
    this.setupClock();
    this.setupNavigation();
    this.setupProposalControls();
    this.setupTopBarControls();
    this.setupServiceWorker();
    this.kiosk.init();

    this.stream.onStatusChange = (connected, label) => {
      const pulse = document.getElementById('live-stream-pulse');
      const text = document.getElementById('live-stream-text');
      if (pulse && text) {
        if (connected) {
          pulse.className = 'live-pulse';
          text.textContent = label || 'LIVE';
        } else {
          pulse.className = 'live-pulse offline';
          text.textContent = label || 'RECONN...';
        }
      }
    };

    this.stream.onAuthRequired = () => {
      this.handleSessionExpired();
    };

    this.stream.on('telemetry_tick', () => {
      if (this.currentUser && !this.kiosk.isLocked) {
        this.refreshNavBadges();
        if (this.currentViewKey === 'executive') {
          this.navigate('executive', { silent: true });
        }
      }
    });

    // Verify existing HttpOnly session before opening SSE or querying protected endpoints
    try {
      const meRes = await fetch('/api/v1/auth/me', { credentials: 'same-origin' });
      if (meRes.ok) {
        const me = await meRes.json();
        this.enforceProductionSignatureMode(me.mode);
        if (me.authenticated && me.user) {
          this.handleAuthenticated(me.user);
          return;
        }
        // In non-production DEMO mode, allow unauthenticated preview
        if (me.mode && me.mode !== 'PRODUCTION') {
          this.stream.connect();
          await this.navigate(this.currentViewKey);
          return;
        }
      } else if (meRes.status === 401) {
        this.enforceProductionSignatureMode('PRODUCTION');
      }
    } catch (err) {
      console.warn('[NexusApp] Session check failed:', err.message);
    }

    // Production unauthenticated state: do NOT loop RECONN; prompt real login immediately
    this.stream.disconnect('AUTH');
    this.kiosk.showLockScreen({ reason: 'Autentique-se via PIN KIOSK ou Admin Login' });
  }

  enforceProductionSignatureMode(mode) {
    this.serverMode = mode || 'PRODUCTION';
    if (this.serverMode === 'PRODUCTION') {
      this.activeProposal = 'd';
      // Restrict static demo proposals A/B/C strictly outside PRODUCTION
      document.querySelectorAll('.proposal-btn[data-proposal="a"], .proposal-btn[data-proposal="b"], .proposal-btn[data-proposal="c"]').forEach(el => {
        el.style.display = 'none';
      });
    }
  }

  handleAuthenticated(user) {
    this.currentUser = user;
    this.scheduleSessionRefresh();
    this.stream.connect();
    this.refreshNavBadges();
    this.navigate(this.currentViewKey);
  }

  handleSessionExpired() {
    this.currentUser = null;
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    this.stream.disconnect('AUTH');
    if (!this.kiosk.isLocked) {
      this.kiosk.showLockScreen({ reason: 'Sessão expirada ou revogada. Faça login novamente.' });
    }
  }

  scheduleSessionRefresh() {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    // Proactively rotate session cookie every 6 hours while active
    this.refreshTimer = setInterval(async () => {
      if (!this.currentUser) return;
      try {
        const res = await fetch('/api/v1/auth/refresh', {
          method: 'POST',
          credentials: 'same-origin'
        });
        if (res.status === 401) {
          this.handleSessionExpired();
        } else if (res.ok) {
          // Reconnect SSE smoothly with newly rotated HttpOnly session cookie
          this.stream.connect();
        }
      } catch {}
    }, 6 * 3600 * 1000);
  }

  async logoutAndLock() {
    try {
      await fetch('/api/v1/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });
    } catch {}
    this.currentUser = null;
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    this.stream.disconnect('AUTH');
    this.kiosk.showLockScreen({ reason: 'Sessão encerrada com segurança.' });
  }

  async refreshNavBadges() {
    try {
      const ov = await this.api.get('/overview');
      const badge = document.getElementById('nav-incidents-badge');
      if (badge) {
        const count = Number(ov?.activeIncidentsCount || 0);
        badge.textContent = String(count);
        badge.style.display = count > 0 ? 'inline-flex' : 'none';
      }
    } catch {}
  }

  setupClock() {
    const clockEl = document.getElementById('system-clock');
    const updateTime = () => {
      if (clockEl) {
        const now = new Date();
        clockEl.textContent = now.toLocaleTimeString('pt-BR', { hour12: false });
      }
    };
    updateTime();
    setInterval(updateTime, 1000);
  }

  setupNavigation() {
    const navButtons = document.querySelectorAll('.nav-tab-btn[data-view]');
    navButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        this.navigate(btn.dataset.view);
      });
    });

    const dockButtons = document.querySelectorAll('#global-bottom-dock .d-dock-btn[data-view]');
    dockButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        this.navigate(btn.dataset.view);
      });
    });

    const popoverButtons = document.querySelectorAll('#global-modules-popover .d-popover-item[data-view]');
    popoverButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const popover = document.getElementById('global-modules-popover');
        if (popover) popover.classList.remove('open');
        this.navigate(btn.dataset.view);
      });
    });

    const toggleBtn = document.getElementById('btn-global-modules-toggle');
    const popover = document.getElementById('global-modules-popover');
    if (toggleBtn && popover) {
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        popover.classList.toggle('open');
      });
      document.addEventListener('click', (e) => {
        if (!popover.contains(e.target) && e.target !== toggleBtn) {
          popover.classList.remove('open');
        }
      });
    }

    const settingsBtn = document.getElementById('btn-settings');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', (e) => {
        e.preventDefault();
        this.navigate('settings');
      });
    }
  }

  setupProposalControls() {
    const propButtons = document.querySelectorAll('.proposal-btn[data-proposal]');
    propButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        this.switchProposal(btn.dataset.proposal);
      });
    });

    const viewButtons = document.querySelectorAll('.view-subnav-btn[data-prop-view]');
    viewButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        this.navigate(btn.dataset.propView);
      });
    });

    const updateViewport = () => {
      const el = document.getElementById('viewport-indicator');
      if (el) {
        const isIpad = window.innerWidth <= 1024 && window.innerHeight <= 768;
        el.textContent = `${window.innerWidth} × ${window.innerHeight} ${isIpad ? '(iPad 5th Gen Active)' : '(Desktop Scale)'}`;
      }
    };
    window.addEventListener('resize', updateViewport);
    updateViewport();
  }

  switchProposal(proposalKey) {
    if (!['a', 'b', 'c', 'd'].includes(proposalKey)) return;
    this.activeProposal = proposalKey;
    this.updateProposalUI();
    this.navigate(this.currentViewKey);
  }

  updateProposalUI() {
    document.querySelectorAll('.proposal-btn[data-proposal]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.proposal === this.activeProposal);
    });

    document.querySelectorAll('.view-subnav-btn[data-prop-view]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.propView === this.currentViewKey);
    });

    if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
      const url = new URL(window.location);
      url.searchParams.set('proposal', this.activeProposal);
      url.searchParams.set('view', this.currentViewKey);
      window.history.replaceState(null, '', url.toString());
    }
  }

  setupTopBarControls() {
    const lockBtn = document.getElementById('btn-lock-kiosk');
    if (lockBtn) {
      lockBtn.addEventListener('click', () => this.logoutAndLock());
    }

    const nightBtn = document.getElementById('btn-night-mode');
    if (nightBtn) {
      nightBtn.addEventListener('click', () => this.kiosk.toggleNightMode());
    }

    const maskBtn = document.getElementById('btn-toggle-mask');
    if (maskBtn) {
      maskBtn.addEventListener('click', () => this.kiosk.toggleFinancialMask());
    }

    const fsBtn = document.getElementById('btn-fullscreen');
    if (fsBtn) {
      fsBtn.addEventListener('click', () => this.kiosk.toggleFullscreen());
    }
  }

  async navigate(viewKey, { silent = false } = {}) {
    this.currentViewKey = viewKey;

    document.querySelectorAll('.nav-tab-btn[data-view]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === viewKey);
    });

    document.querySelectorAll('#global-bottom-dock .d-dock-btn[data-view]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === viewKey);
    });

    document.querySelectorAll('#global-modules-popover .d-popover-item[data-view]').forEach(item => {
      item.classList.toggle('active', item.dataset.view === viewKey);
    });

    this.updateProposalUI();

    const titleEl = document.getElementById('current-view-title');
    const stage = document.getElementById('nexus-stage');
    if (!stage) return;

    if (viewKey === 'executive') {
      const propLetter = this.activeProposal.toUpperCase();
      if (titleEl) {
        titleEl.textContent = this.activeProposal === 'd'
          ? 'NEXUS Executive Overview (Signature)'
          : `Executive Overview (Proposta ${propLetter})`;
      }
      if (!silent) {
        stage.innerHTML = '<div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--text-dim);">Carregando painel executivo...</div>';
      }
      try {
        if (this.activeProposal === 'a') await ProposalA.renderExecutive(stage, this.api, this.kiosk);
        else if (this.activeProposal === 'b') await ProposalB.renderExecutive(stage, this.api, this.kiosk);
        else if (this.activeProposal === 'c') await ProposalC.renderExecutive(stage, this.api, this.kiosk);
        else await ProposalD.renderExecutive(stage, this.api, this.kiosk);
      } catch (err) {
        if (err.message !== 'HTTP 401') {
          stage.innerHTML = `<div style="padding:20px; color:var(--red);">Erro ao renderizar Proposta ${propLetter}: ${err.message}</div>`;
        }
      }
      return;
    }

    if (viewKey === 'gaming') {
      const propLetter = this.activeProposal.toUpperCase();
      if (titleEl) {
        titleEl.textContent = this.activeProposal === 'd'
          ? 'NEXUS Cockpit Gamer (Signature)'
          : `Gaming Center (Proposta ${propLetter})`;
      }
      if (!silent) {
        stage.innerHTML = '<div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--text-dim);">Carregando cockpit gamer...</div>';
      }
      try {
        if (this.activeProposal === 'a') await ProposalA.renderGaming(stage, this.api, this.kiosk);
        else if (this.activeProposal === 'b') await ProposalB.renderGaming(stage, this.api, this.kiosk);
        else if (this.activeProposal === 'c') await ProposalC.renderGaming(stage, this.api, this.kiosk);
        else await ProposalD.renderGaming(stage, this.api, this.kiosk);
      } catch (err) {
        if (err.message !== 'HTTP 401') {
          stage.innerHTML = `<div style="padding:20px; color:var(--red);">Erro ao renderizar Proposta ${propLetter}: ${err.message}</div>`;
        }
      }
      return;
    }

    if (Views[viewKey]) {
      if (titleEl) titleEl.textContent = Views[viewKey].title;
      if (!silent) {
        stage.innerHTML = '<div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--text-dim);">Carregando módulo...</div>';
      }
      try {
        await Views[viewKey].render(stage, this.api, this.kiosk);
      } catch (err) {
        if (err.message !== 'HTTP 401') {
          stage.innerHTML = `<div style="padding:20px; color:var(--red);">Erro ao renderizar módulo: ${err.message}</div>`;
        }
      }
    }
  }

  handleLockState(locked) {}

  handleMaskState(masked) {
    const maskIcon = document.getElementById('mask-icon-state');
    if (maskIcon) {
      maskIcon.textContent = masked ? '👁️' : '🔒';
    }
  }

  setupServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((reg) => {
        reg.update().catch(() => {});
      }).catch(err => {
        console.warn('[SW] Registration warning:', err);
      });
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.nexus = new NexusApp();
  window.nexus.init();
});
