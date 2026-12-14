import { StreamClient } from './stream.js';
import { KioskManager } from './kiosk.js';
import { Views } from './views/index.js';
import { showToast, executeAction, confirmAction } from './components/toast.js';

class NexusApp {
  constructor() {
    this.currentViewKey = 'executive';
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
    const navButtons = document.querySelectorAll('.nav-tab-btn[data-view]');
    navButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const viewKey = btn.dataset.view;
        this.navigate(viewKey);
      });
    });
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
    if (!Views[viewKey]) return;
    this.currentViewKey = viewKey;

    // Update active nav button
    document.querySelectorAll('.nav-tab-btn[data-view]').forEach(btn => {
      if (btn.dataset.view === viewKey) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Update header title
    const titleEl = document.getElementById('current-view-title');
    if (titleEl) {
      titleEl.textContent = Views[viewKey].title;
    }

    // Render view
    const stage = document.getElementById('nexus-stage');
    if (stage) {
      stage.innerHTML = '<div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--text-dim);">Loading view...</div>';
      try {
        await Views[viewKey].render(stage, this.api, this.kiosk);
      } catch (err) {
        stage.innerHTML = `<div style="padding:20px; color:var(--red);">Error rendering view: ${err.message}</div>`;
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
