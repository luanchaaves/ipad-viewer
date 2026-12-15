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

    this.token = localStorage.getItem('nexus_auth_token') || localStorage.getItem('nexus_token') || null;
    const streamUrl = this.token ? `/api/v1/stream?token=${encodeURIComponent(this.token)}` : '/api/v1/stream';
    this.stream = new StreamClient(streamUrl);
    this.kiosk = new KioskManager({
      pin: '1337',
      onLockChange: (locked) => this.handleLockState(locked),
      onMaskChange: (masked) => this.handleMaskState(masked)
    });

    this.api = {
      get: async (endpoint) => {
        const headers = {};
        if (this.token) {
          headers['Authorization'] = `Bearer ${this.token}`;
        }
        const res = await fetch(`/api/v1${endpoint}`, { headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      },
      executeAction: async (actionKey, params = {}) => {
        const headers = { 'Content-Type': 'application/json' };
        if (this.token) {
          headers['Authorization'] = `Bearer ${this.token}`;
        }
        const res = await fetch('/api/v1/actions/execute', {
          method: 'POST',
          headers,
          body: JSON.stringify({ actionKey, params })
        });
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

    // Auto-authenticate kiosk if no token stored yet
    if (!this.token) {
      try {
        const authRes = await fetch('/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kioskPin: '1337' })
        });
        if (authRes.ok) {
          const authData = await authRes.json();
          if (authData.token) {
            this.token = authData.token;
            localStorage.setItem('nexus_auth_token', this.token);
            this.stream.endpoint = `/api/v1/stream?token=${encodeURIComponent(this.token)}`;
          }
        }
      } catch (err) {
        console.warn('[NexusApp] Auto-kiosk login deferred:', err.message);
      }
    }
    
    // Initialize Kiosk locks
    this.kiosk.init();

    // Setup live stream
    this.stream.onStatusChange = (connected) => {
      const pulse = document.getElementById('live-stream-pulse');
      const text = document.getElementById('live-stream-text');
      if (pulse && text) {
        if (connected) {
          pulse.className = 'live-pulse';
          text.textContent = 'LIVE';
        } else {
          pulse.className = 'live-pulse offline';
          text.textContent = 'RECONN...';
        }
      }
    };
    this.stream.connect();

    // Render initial view
    await this.navigate(this.currentViewKey);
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
    // Nav Rail buttons
    const navButtons = document.querySelectorAll('.nav-tab-btn[data-view]');
    navButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const viewKey = btn.dataset.view;
        this.navigate(viewKey);
      });
    });

    // Global Bottom Dock buttons (Tablet / iPad)
    const dockButtons = document.querySelectorAll('#global-bottom-dock .d-dock-btn[data-view]');
    dockButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const viewKey = btn.dataset.view;
        this.navigate(viewKey);
      });
    });

    // Global Modules Popover items
    const popoverButtons = document.querySelectorAll('#global-modules-popover .d-popover-item[data-view]');
    popoverButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const viewKey = btn.dataset.view;
        const popover = document.getElementById('global-modules-popover');
        if (popover) popover.classList.remove('open');
        this.navigate(viewKey);
      });
    });

    // Toggle button for Modules Popover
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

    // Settings button in Top Bar
    const settingsBtn = document.getElementById('btn-settings');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', (e) => {
        e.preventDefault();
        this.navigate('settings');
      });
    }
  }

  setupProposalControls() {
    // Proposal selector buttons (A, B, C)
    const propButtons = document.querySelectorAll('.proposal-btn[data-proposal]');
    propButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const propKey = btn.dataset.proposal;
        this.switchProposal(propKey);
      });
    });

    // View subnav buttons (Executive, Gaming)
    const viewButtons = document.querySelectorAll('.view-subnav-btn[data-prop-view]');
    viewButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const viewKey = btn.dataset.propView;
        this.navigate(viewKey);
      });
    });

    // Dynamic viewport indicator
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
    // Update proposal buttons
    document.querySelectorAll('.proposal-btn[data-proposal]').forEach(btn => {
      if (btn.dataset.proposal === this.activeProposal) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Update view subnav buttons
    document.querySelectorAll('.view-subnav-btn[data-prop-view]').forEach(btn => {
      if (btn.dataset.propView === this.currentViewKey) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Keep URL in sync for bookmarking and evaluation links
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
      lockBtn.addEventListener('click', () => this.kiosk.showLockScreen());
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

  async navigate(viewKey) {
    this.currentViewKey = viewKey;

    // Update active nav button
    document.querySelectorAll('.nav-tab-btn[data-view]').forEach(btn => {
      if (btn.dataset.view === viewKey) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Update active bottom dock button
    document.querySelectorAll('#global-bottom-dock .d-dock-btn[data-view]').forEach(btn => {
      if (btn.dataset.view === viewKey) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Update active popover item
    document.querySelectorAll('#global-modules-popover .d-popover-item[data-view]').forEach(item => {
      if (item.dataset.view === viewKey) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });

    this.updateProposalUI();

    // Update header title
    const titleEl = document.getElementById('current-view-title');
    const stage = document.getElementById('nexus-stage');
    if (!stage) return;

    // Proposal-specific views for Executive and Gaming
    if (viewKey === 'executive') {
      const propLetter = this.activeProposal.toUpperCase();
      if (titleEl) {
        titleEl.textContent = this.activeProposal === 'd' 
          ? 'NEXUS Executive Overview (Signature)' 
          : `Executive Overview (Proposta ${propLetter})`;
      }
      stage.innerHTML = '<div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--text-dim);">Carregando painel executivo...</div>';
      try {
        if (this.activeProposal === 'a') {
          await ProposalA.renderExecutive(stage, this.api, this.kiosk);
        } else if (this.activeProposal === 'b') {
          await ProposalB.renderExecutive(stage, this.api, this.kiosk);
        } else if (this.activeProposal === 'c') {
          await ProposalC.renderExecutive(stage, this.api, this.kiosk);
        } else {
          await ProposalD.renderExecutive(stage, this.api, this.kiosk);
        }
      } catch (err) {
        stage.innerHTML = `<div style="padding:20px; color:var(--red);">Erro ao renderizar Proposta ${propLetter}: ${err.message}</div>`;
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
      stage.innerHTML = '<div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--text-dim);">Carregando cockpit gamer...</div>';
      try {
        if (this.activeProposal === 'a') {
          await ProposalA.renderGaming(stage, this.api, this.kiosk);
        } else if (this.activeProposal === 'b') {
          await ProposalB.renderGaming(stage, this.api, this.kiosk);
        } else if (this.activeProposal === 'c') {
          await ProposalC.renderGaming(stage, this.api, this.kiosk);
        } else {
          await ProposalD.renderGaming(stage, this.api, this.kiosk);
        }
      } catch (err) {
        stage.innerHTML = `<div style="padding:20px; color:var(--red);">Erro ao renderizar Proposta ${propLetter}: ${err.message}</div>`;
      }
      return;
    }

    // Default fallback for remaining 14 modules + Settings
    if (Views[viewKey]) {
      if (titleEl) titleEl.textContent = Views[viewKey].title;
      stage.innerHTML = '<div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--text-dim);">Carregando módulo...</div>';
      try {
        await Views[viewKey].render(stage, this.api, this.kiosk);
      } catch (err) {
        stage.innerHTML = `<div style="padding:20px; color:var(--red);">Erro ao renderizar módulo: ${err.message}</div>`;
      }
    }
  }

  handleLockState(locked) {
    // Lock screen callback
  }

  handleMaskState(masked) {
    const maskIcon = document.getElementById('mask-icon-state');
    if (maskIcon) {
      maskIcon.textContent = masked ? '👁️' : '🔒';
    }
  }

  setupServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('/sw.js').catch(err => {
        console.warn('[SW] Registration warning:', err);
      });
    }
  }
}

// Bootstrap on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  window.nexus = new NexusApp();
  window.nexus.init();
});
