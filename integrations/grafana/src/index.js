/**
 * NEXUS — Grafana API Adapter
 */
export class GrafanaAdapter {
  constructor({ baseUrl = null, apiKey = null, isMock = false } = {}) {
    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
    this.isMock = isMock;
  }

  async getHealth() {
    if (this.isMock) {
      return { commit: 'grafana-11.2', database: 'ok', version: '11.2.0' };
    }
    if (!this.baseUrl) {
      return { status: 'DISCONNECTED', configured: false, error: 'Grafana URL not configured' };
    }
    try {
      const res = await fetch(`${this.baseUrl}/api/health`, {
        headers: this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {}
      });
      return res.json();
    } catch (err) {
      return { status: 'DISCONNECTED', error: err.message };
    }
  }
}
