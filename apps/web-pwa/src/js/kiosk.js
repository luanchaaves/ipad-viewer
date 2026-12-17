/**
 * NEXUS Kiosk & Secure Authentication Controller
 * Supports real server-verified 6-digit Kiosk PIN and Admin username/password login.
 * Zero hardcoded credentials, zero local unlock fallbacks.
 */
export class KioskManager {
  constructor(options = {}) {
    this.isLocked = false;
    this.isFinancialMasked = true;
    this.isNightMode = false;
    this.wakeLockSentinel = null;
    this.enteredPin = '';
    this.maxPinLength = options.maxPinLength || 8;
    this.activeTab = 'pin'; // 'pin' | 'admin'
    this.isSubmitting = false;
    this.onLockChange = options.onLockChange || null;
    this.onMaskChange = options.onMaskChange || null;
    this.onAuthenticated = options.onAuthenticated || null;
    this._keyHandler = null;
  }

  init() {
    this.setupWakeLock();
    this.checkNightProtocolSchedule();
    setInterval(() => this.checkNightProtocolSchedule(), 5 * 60 * 1000);
  }

  async setupWakeLock() {
    if ('wakeLock' in navigator) {
      try {
        this.wakeLockSentinel = await navigator.wakeLock.request('screen');
        this.wakeLockSentinel.addEventListener('release', () => {
          setTimeout(() => this.setupWakeLock(), 1000);
        });
      } catch (err) {
        console.warn('[Kiosk] Screen WakeLock not acquired:', err.message);
      }
    }
  }

  toggleFinancialMask() {
    this.isFinancialMasked = !this.isFinancialMasked;
    const elements = document.querySelectorAll('.financial-sensitive');
    elements.forEach(el => {
      if (this.isFinancialMasked) {
        el.classList.add('financial-mask');
        el.classList.remove('revealed');
      } else {
        el.classList.remove('financial-mask');
        el.classList.add('revealed');
      }
    });
    if (this.onMaskChange) this.onMaskChange(this.isFinancialMasked);
    return this.isFinancialMasked;
  }

  toggleNightMode() {
    this.isNightMode = !this.isNightMode;
    document.body.classList.toggle('kiosk-night-mode', this.isNightMode);
    return this.isNightMode;
  }

  checkNightProtocolSchedule() {
    const hour = new Date().getHours();
    const shouldDim = hour >= 23 || hour < 7;
    if (shouldDim && !this.isNightMode) {
      this.isNightMode = true;
      document.body.classList.add('kiosk-night-mode');
    }
  }

  toggleFullscreen() {
    const docEl = document.documentElement;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (docEl.requestFullscreen) docEl.requestFullscreen();
      else if (docEl.webkitRequestFullscreen) docEl.webkitRequestFullscreen();
    } else {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    }
  }

  showLockScreen({ reason = null, defaultTab = 'pin' } = {}) {
    this.isLocked = true;
    this.enteredPin = '';
    this.activeTab = defaultTab;

    if (!this.isFinancialMasked) {
      this.toggleFinancialMask();
    }

    let overlay = document.getElementById('kiosk-lock-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'kiosk-lock-overlay';
      overlay.className = 'kiosk-overlay';
      document.body.appendChild(overlay);
    }

    this.renderAuthModal(overlay, reason);
    overlay.classList.add('active');
    this._bindKeyboard();

    if (this.onLockChange) this.onLockChange(true);
  }

  _bindKeyboard() {
    this._unbindKeyboard();
    this._keyHandler = (e) => {
      if (!this.isLocked || this.activeTab !== 'pin') return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        this.handlePinDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        this.deletePinDigit();
      } else if (e.key === 'Enter' && this.enteredPin.length >= 4) {
        e.preventDefault();
        this.verifyPin();
      } else if (e.key === 'Escape') {
        this.clearPin();
      }
    };
    window.addEventListener('keydown', this._keyHandler);
  }

  _unbindKeyboard() {
    if (this._keyHandler) {
      window.removeEventListener('keydown', this._keyHandler);
      this._keyHandler = null;
    }
  }

  renderAuthModal(container, reason = null) {
    const isPin = this.activeTab === 'pin';
    container.innerHTML = `
      <div class="pin-pad-container" style="width: 348px; max-width: 92vw;">
        <div class="aura-logo-mark" style="width:40px; height:40px; border-radius:13px; font-size:18px; margin-bottom:2px;">N</div>
        <div style="font-size: 16px; font-weight: 700; color: var(--aura-pearl); letter-spacing: 0.08em;">
          NEXUS AURA
        </div>
        <div style="font-size: 12px; color: var(--text-dim); text-align:center;">
          ${reason || (isPin ? 'Informe o PIN KIOSK (6 dígitos) configurado no servidor' : 'Autenticação administrativa real')}
        </div>

        <div style="display:flex; gap:8px; width:100%; margin: 6px 0 4px;">
          <button type="button" id="auth-tab-pin" class="btn ${isPin ? 'btn-primary' : ''}" style="flex:1; min-height:38px; font-size:12px;">KIOSK PIN</button>
          <button type="button" id="auth-tab-admin" class="btn ${!isPin ? 'btn-primary' : ''}" style="flex:1; min-height:38px; font-size:12px;">ADMIN LOGIN</button>
        </div>

        <div id="auth-error-msg" style="min-height:18px; font-size:11px; color:var(--red); text-align:center; font-weight:600;"></div>

        ${isPin ? `
          <div class="pin-display" style="gap: 10px;">
            ${[0, 1, 2, 3, 4, 5].map(i => `<div class="pin-dot" id="pdot-${i}"></div>`).join('')}
          </div>
          <div id="pin-length-hint" style="font-size:10px; color:var(--text-dim); font-family:var(--font-mono); margin-bottom:4px;">0 / 6 dígitos</div>

          <div class="pin-grid">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" class="pin-btn" data-num="${n}">${n}</button>`).join('')}
            <button type="button" class="pin-btn" id="pin-clear" style="font-size: 13px; color: var(--red);">CLR</button>
            <button type="button" class="pin-btn" data-num="0">0</button>
            <button type="button" class="pin-btn" id="pin-del" style="font-size: 14px; color: var(--amber);">⌫</button>
          </div>
          <button type="button" id="pin-submit" class="btn btn-primary" style="width:100%; min-height:44px; margin-top:8px; font-weight:700;">DESBLOQUEAR KIOSK</button>
        ` : `
          <form id="admin-login-form" style="display:flex; flex-direction:column; gap:10px; width:100%; margin-top:4px;">
            <div style="display:flex; flex-direction:column; gap:4px; text-align:left;">
              <label for="nexus-login-user" style="font-size:11px; color:var(--text-dim); font-weight:600;">USUÁRIO</label>
              <input id="nexus-login-user" name="username" type="text" autocomplete="username" required
                placeholder="nexus-admin"
                style="padding:11px 12px; border-radius:8px; border:1px solid var(--border-color); background:#0c1220; color:#f8fafc; font-size:14px; outline:none;" />
            </div>
            <div style="display:flex; flex-direction:column; gap:4px; text-align:left;">
              <label for="nexus-login-pass" style="font-size:11px; color:var(--text-dim); font-weight:600;">SENHA</label>
              <input id="nexus-login-pass" name="password" type="password" autocomplete="current-password" required
                placeholder="••••••••••••"
                style="padding:11px 12px; border-radius:8px; border:1px solid var(--border-color); background:#0c1220; color:#f8fafc; font-size:14px; outline:none;" />
            </div>
            <button type="submit" id="admin-login-submit" class="btn btn-primary" style="width:100%; min-height:44px; margin-top:6px; font-weight:700;">ENTRAR COMO ADMIN</button>
          </form>
        `}
      </div>
    `;

    container.querySelector('#auth-tab-pin')?.addEventListener('click', () => {
      this.activeTab = 'pin';
      this.enteredPin = '';
      this.renderAuthModal(container);
    });
    container.querySelector('#auth-tab-admin')?.addEventListener('click', () => {
      this.activeTab = 'admin';
      this.renderAuthModal(container);
      setTimeout(() => container.querySelector('#nexus-login-user')?.focus(), 50);
    });

    if (isPin) {
      container.querySelectorAll('.pin-btn[data-num]').forEach(btn => {
        btn.addEventListener('click', () => this.handlePinDigit(btn.dataset.num));
      });
      container.querySelector('#pin-clear')?.addEventListener('click', () => this.clearPin());
      container.querySelector('#pin-del')?.addEventListener('click', () => this.deletePinDigit());
      container.querySelector('#pin-submit')?.addEventListener('click', () => this.verifyPin());
    } else {
      const form = container.querySelector('#admin-login-form');
      form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = container.querySelector('#nexus-login-user')?.value?.trim() || '';
        const password = container.querySelector('#nexus-login-pass')?.value || '';
        await this.verifyAdminCredentials(username, password);
      });
    }
  }

  _setError(msg) {
    const errEl = document.getElementById('auth-error-msg');
    if (errEl) errEl.textContent = msg || '';
  }

  handlePinDigit(digit) {
    if (this.isSubmitting) return;
    if (this.enteredPin.length < this.maxPinLength) {
      this.enteredPin += digit;
      this._setError('');
      this.updatePinDots();
      if (this.enteredPin.length === 6) {
        setTimeout(() => this.verifyPin(), 120);
      }
    }
  }

  deletePinDigit() {
    if (this.enteredPin.length > 0) {
      this.enteredPin = this.enteredPin.slice(0, -1);
      this.updatePinDots();
    }
  }

  clearPin() {
    this.enteredPin = '';
    this._setError('');
    this.updatePinDots();
  }

  updatePinDots() {
    for (let i = 0; i < 6; i++) {
      const dot = document.getElementById(`pdot-${i}`);
      if (dot) {
        dot.classList.toggle('filled', i < this.enteredPin.length);
      }
    }
    const hint = document.getElementById('pin-length-hint');
    if (hint) {
      hint.textContent = `${this.enteredPin.length} / 6 dígitos`;
    }
  }

  async verifyPin() {
    if (this.isSubmitting) return;
    if (this.enteredPin.length < 4) {
      this._setError('Informe o PIN KIOSK completo.');
      return;
    }
    this.isSubmitting = true;
    this._setError('');
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kioskPin: this.enteredPin })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.authenticated) {
        this.unlock(data.user || { username: 'kiosk-ipad', role: 'KIOSK' });
        return;
      }
      this._showFailure(res.status === 429 ? 'Muitas tentativas. Aguarde 1 minuto.' : (data.error || 'PIN KIOSK inválido.'));
    } catch {
      this._showFailure('Servidor NEXUS inacessível. Verifique a conexão.');
    } finally {
      this.isSubmitting = false;
    }
  }

  async verifyAdminCredentials(username, password) {
    if (this.isSubmitting) return;
    if (!username || !password) {
      this._setError('Informe usuário e senha.');
      return;
    }
    this.isSubmitting = true;
    this._setError('');
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.authenticated) {
        this.unlock(data.user);
        return;
      }
      this._showFailure(res.status === 429 ? 'Muitas tentativas. Aguarde 1 minuto.' : (data.error || 'Credenciais administrativas inválidas.'));
    } catch {
      this._showFailure('Servidor NEXUS inacessível. Verifique a conexão.');
    } finally {
      this.isSubmitting = false;
    }
  }

  _showFailure(message) {
    this._setError(message);
    const box = document.querySelector('.pin-pad-container');
    if (box) {
      box.style.border = '1px solid var(--red)';
      setTimeout(() => {
        box.style.border = '1px solid var(--border-color)';
        if (this.activeTab === 'pin') {
          this.enteredPin = '';
          this.updatePinDots();
        }
      }, 600);
    }
  }

  unlock(user = null) {
    this.isLocked = false;
    this.enteredPin = '';
    this._unbindKeyboard();
    const overlay = document.getElementById('kiosk-lock-overlay');
    if (overlay) {
      overlay.classList.remove('active');
    }
    if (this.onLockChange) this.onLockChange(false);
    if (user && this.onAuthenticated) this.onAuthenticated(user);
  }
}
