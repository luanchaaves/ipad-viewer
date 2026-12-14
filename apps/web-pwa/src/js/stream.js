/**
 * NEXUS Resilient Server-Sent Events (SSE) Client
 * Handles live telemetry with exponential backoff and watchdog timer to avoid WebKit tab stalls.
 */
export class StreamClient {
  constructor(endpoint = '/api/v1/stream') {
    this.endpoint = endpoint;
    this.eventSource = null;
    this.listeners = new Map();
    this.reconnectAttempts = 0;
    this.maxReconnectDelay = 15000;
    this.watchdogTimer = null;
    this.heartbeatIntervalMs = 30000;
    this.isConnected = false;
    this.onStatusChange = null;
  }

  connect() {
    if (this.eventSource) {
      this.disconnect();
    }

    try {
      this.eventSource = new EventSource(this.endpoint);

      this.eventSource.onopen = () => {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.resetWatchdog();
        if (this.onStatusChange) this.onStatusChange(true);
      };

      this.eventSource.onerror = () => {
        this.isConnected = false;
        if (this.onStatusChange) this.onStatusChange(false);
        this.scheduleReconnect();
      };

      // Built-in standard SSE events
      this.eventSource.addEventListener('connected', (e) => {
        this.resetWatchdog();
        this.dispatch('connected', JSON.parse(e.data));
      });

      this.eventSource.addEventListener('heartbeat', (e) => {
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

    } catch (err) {
      console.warn('[StreamClient] Connection init error:', err);
      this.scheduleReconnect();
    }
  }

  resetWatchdog() {
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    // If no message arrives within 45s, assume silent WebKit drop and force reconnect
    this.watchdogTimer = setTimeout(() => {
      console.warn('[StreamClient] Watchdog timeout - resetting connection');
      this.connect();
    }, this.heartbeatIntervalMs + 15000);
  }

  scheduleReconnect() {
    if (this.eventSource) {
      try { this.eventSource.close(); } catch { /* noop */ }
      this.eventSource = null;
    }

    const delay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), this.maxReconnectDelay);
    this.reconnectAttempts++;

    setTimeout(() => {
      this.connect();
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

  disconnect() {
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    this.isConnected = false;
    if (this.onStatusChange) this.onStatusChange(false);
  }
}
