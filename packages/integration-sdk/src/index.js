/**
 * NEXUS — Official Integration Client SDK
 * Enables external agents, services, and CLI tools to report metrics, events, and heartbeats
 */

export class NexusClient {
  constructor({ baseUrl = 'http://localhost:3000', agentToken, deviceId } = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.agentToken = agentToken;
    this.deviceId = deviceId || 'agent-generic';
  }

  async sendHeartbeat(status = 'ONLINE', capabilities = []) {
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/agents/heartbeat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.agentToken}`
        },
        body: JSON.stringify({
          deviceId: this.deviceId,
          status,
          capabilities,
          timestamp: new Date().toISOString()
        })
      });
      return await res.json();
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  async reportTelemetry(metrics = []) {
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/telemetry/ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.agentToken}`
        },
        body: JSON.stringify({
          source: this.deviceId,
          metrics,
          timestamp: new Date().toISOString()
        })
      });
      return await res.json();
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  async emitEvent(eventType, payload = {}, severity = 'INFO') {
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.agentToken}`
        },
        body: JSON.stringify({
          source: this.deviceId,
          eventType,
          severity,
          payload,
          timestamp: new Date().toISOString()
        })
      });
      return await res.json();
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
}
