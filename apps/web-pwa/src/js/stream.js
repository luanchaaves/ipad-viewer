/**
 * NEXUS Resilient Server-Sent Events (SSE) Client
 * Authenticates via HttpOnly same-origin session cookie (zero tokens in URLs/logs),
 * verifies HTTP 401 session expiration cleanly, and maintains heartbeat watchdog for iPadOS 16 WebKit.
 */
export class StreamClient {
  constructor(endpoint = '/api/v1/stream') {
    this.endpoint = endpoint;
    this.eventSource = null;
    this.listeners = new Map();
    this.reconnectAttempts = 0;
    this.maxReconnectDelay = 15000;
    this.watchdogTimer = null;
    this.reconnectTimer = null;
    this.heartbeatIntervalMs = 20000;
    this.isConnected = false;
    this.stopped = false;
    this.onStatusChange = null;
    this.onAuthRequired = null;
  }

  connect() {
    this.stopped = false;
    this._clearTimers();
    if (this.eventSource) {
      try { this.eventSource.close(); } catch {}
      this.eventSource = null;
    }

    try {
      this.eventSource = new EventSource(this.endpoint, { withCredentials: true });

      this.eventSource.onopen = () => {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.resetWatchdog();
        if (this.onStatusChange) this.onStatusChange(true, 'LIVE');
      };

      this.eventSource.onerror = async () => {
        this.isConnected = false;
        this._clearTimers();
        if (this.eventSource) {
          try { this.eventSource.close(); } catch {}
          this.eventSource = null;
        }
        if (this.stopped) return;

        // Distinguish HTTP 401 session expiration from transient network drops
        try {
          const authCheck = await fetch('/api/v1/auth/me', { credentials: 'same-origin' });
          if (authCheck.status === 401) {
            this.stopped = true;
            if (this.onStatusChange) this.onStatusChange(false, 'AUTH');
            if (this.onAuthRequired) this.onAuthRequired();
            return;
          }
        } catch {
          // Network unreachable — fall through to controlled exponential backoff
        }

        if (this.onStatusChange) this.onStatusChange(false, 'RECONN...');
        this.scheduleReconnect();
      };

      this.eventSource.addEventListener('connected', (e) => {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.resetWatchdog();
        if (this.onStatusChange) this.onStatusChange(true, 'LIVE');
        this.dispatch('connected', JSON.parse(e.data));
      });

      this.eventSource.addEventListener('heartbeat', (e) => {
        this.isConnected = true;
        this.resetWatchdog();
        this.dispatch('heartbeat', JSON.parse(e.data));
      });

      this.eventSource.addEventListener('telemetry_tick', (e) => {
        this.resetWatchdog();
        this.dispatch('telemetry_tick', JSON.parse(e.data));
      });

      this.eventSource.addEventListener('action_executed', (e) => {
        this.dispatch('action_executed', JSON.parse(e.data));
      });

      this.eventSource.addEventListener('incident_update', (e) => {
        this.dispatch('incident_update', JSON.parse(e.data));
      });

      this.eventSource.addEventListener('ai_event', (e) => {
        this.dispatch('ai_event', JSON.parse(e.data));
      });

      this.eventSource.addEventListener('session_revoked', () => {
        this.disconnect('AUTH');
        if (this.onAuthRequired) this.onAuthRequired();
      });
    } catch (err) {
      console.warn('[StreamClient] Connection init error:', err);
      this.scheduleReconnect();
    }
  }

  _clearTimers() {
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  resetWatchdog() {
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    this.watchdogTimer = setTimeout(() => {
      if (!this.stopped) {
        console.warn('[StreamClient] Watchdog timeout — resetting SSE connection');
        this.connect();
      }
    }, this.heartbeatIntervalMs + 25000);
  }

  scheduleReconnect() {
    if (this.stopped) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

    const baseDelay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), this.maxReconnectDelay);
    const jitter = Math.floor(Math.random() * 600);
    const delay = baseDelay + jitter;
    this.reconnectAttempts++;

    this.reconnectTimer = setTimeout(() => {
      if (!this.stopped) this.connect();
    }, delay);
  }

  on(eventName, handler) {
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, new Set());
    }
    this.listeners.get(eventName).add(handler);
    return () => this.off(eventName, handler);
  }

  off(eventName, handler) {
    if (this.listeners.has(eventName)) {
      this.listeners.get(eventName).delete(handler);
    }
  }

  dispatch(eventName, data) {
    if (this.listeners.has(eventName)) {
      for (const handler of this.listeners.get(eventName)) {
        try {
          handler(data);
        } catch (err) {
          console.error(`[StreamClient] Listener error on ${eventName}:`, err);
        }
      }
    }
  }

  disconnect(statusLabel = 'OFFLINE') {
    this.stopped = true;
    this._clearTimers();
    if (this.eventSource) {
      try { this.eventSource.close(); } catch {}
      this.eventSource = null;
    }
    this.isConnected = false;
    if (this.onStatusChange) this.onStatusChange(false, statusLabel);
  }
}
