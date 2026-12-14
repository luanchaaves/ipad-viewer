/**
 * NEXUS Kiosk & Guided Access Controller
 * Specialized for Apple iPad 5th gen running 24/7.
 */
export class KioskManager {
  constructor(options = {}) {
    this.pin = options.pin || '1337';
    this.isLocked = false;
    this.isFinancialMasked = true;
    this.isNightMode = false;
    this.wakeLockSentinel = null;
    this.enteredPin = '';
    this.overlayEl = null;
    this.onLockChange = options.onLockChange || null;
    this.onMaskChange = options.onMaskChange || null;
  }

  init() {
    this.setupWakeLock();
    this.checkNightProtocolSchedule();
    // Check schedule every 5 minutes
    setInterval(() => this.checkNightProtocolSchedule(), 5 * 60 * 1000);
  }

  async setupWakeLock() {
    if ('wakeLock' in navigator) {
      try {
        this.wakeLockSentinel = await navigator.wakeLock.request('screen');
        this.wakeLockSentinel.addEventListener('release', () => {
          // Re-acquire if released unexpectedly (e.g. tab minimized/restored)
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
    if (this.isNightMode) {
      document.body.classList.add('kiosk-night-mode');
    } else {
      document.body.classList.remove('kiosk-night-mode');
    }
    return this.isNightMode;
  }

  checkNightProtocolSchedule() {
    const hour = new Date().getHours();
    // Auto-dim between 23:00 and 07:00
    const shouldDim = hour >= 23 || hour < 7;
    if (shouldDim && !this.isNightMode) {
      this.isNightMode = true;
      document.body.classList.add('kiosk-night-mode');
    }
  }

  toggleFullscreen() {
    const docEl = document.documentElement;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (docEl.requestFullscreen) {
        docEl.requestFullscreen();
      } else if (docEl.webkitRequestFullscreen) {
        docEl.webkitRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    }
  }

  showLockScreen() {
    this.isLocked = true;
    this.enteredPin = '';
    
    // Auto-mask financial data on lock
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

    this.renderPinModal(overlay);
    overlay.classList.add('active');

    if (this.onLockChange) this.onLockChange(true);
  }

  renderPinModal(container) {
    container.innerHTML = `
      <div class="pin-pad-container">
        <div style="font-size: 16px; font-weight: 700; color: var(--cyan); letter-spacing: 1px;">
          NEXUS SECURE KIOSK
        </div>
        <div style="font-size: 12px; color: var(--text-dim);">Enter Security PIN to unlock console</div>
        
        <div class="pin-display">
          <div class="pin-dot" id="pdot-0"></div>
          <div class="pin-dot" id="pdot-1"></div>
          <div class="pin-dot" id="pdot-2"></div>
          <div class="pin-dot" id="pdot-3"></div>
        </div>

        <div class="pin-grid">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button class="pin-btn" data-num="${n}">${n}</button>`).join('')}
          <button class="pin-btn" id="pin-clear" style="font-size: 14px; color: var(--red);">CLR</button>
          <button class="pin-btn" data-num="0">0</button>
          <button class="pin-btn" id="pin-del" style="font-size: 14px; color: var(--amber);">⌫</button>
        </div>
      </div>
    `;

    // Attach keypad events
    container.querySelectorAll('.pin-btn[data-num]').forEach(btn => {
      btn.addEventListener('click', () => this.handlePinDigit(btn.dataset.num));
    });

    const clrBtn = container.querySelector('#pin-clear');
    if (clrBtn) clrBtn.addEventListener('click', () => this.clearPin());

    const delBtn = container.querySelector('#pin-del');
    if (delBtn) delBtn.addEventListener('click', () => this.deletePinDigit());
  }

  handlePinDigit(digit) {
    if (this.enteredPin.length < 4) {
      this.enteredPin += digit;
      this.updatePinDots();
      if (this.enteredPin.length === 4) {
        setTimeout(() => this.verifyPin(), 100);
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
    this.updatePinDots();
  }

  updatePinDots() {
    for (let i = 0; i < 4; i++) {
      const dot = document.getElementById(`pdot-${i}`);
      if (dot) {
        if (i < this.enteredPin.length) {
          dot.classList.add('filled');
        } else {
          dot.classList.remove('filled');
        }
      }
    }
  }

  async verifyPin() {
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kioskPin: this.enteredPin })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.token) {
          localStorage.setItem('nexus_auth_token', data.token);
        }
        this.unlock();
        return;
      }
    } catch {}

    if (this.enteredPin === this.pin) {
      this.unlock();
    } else {
      // Shake animation
      const box = document.querySelector('.pin-pad-container');
      if (box) {
        box.style.border = '1px solid var(--red)';
        setTimeout(() => {
          box.style.border = '1px solid var(--border-color)';
          this.clearPin();
        }, 500);
      }
    }
  }

  unlock() {
    this.isLocked = false;
    this.enteredPin = '';
    const overlay = document.getElementById('kiosk-lock-overlay');
    if (overlay) {
      overlay.classList.remove('active');
    }
    if (this.onLockChange) this.onLockChange(false);
  }
}
