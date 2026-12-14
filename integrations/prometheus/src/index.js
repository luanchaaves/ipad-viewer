/**
 * NEXUS — Prometheus Telemetry Query Adapter
 */
export class PrometheusAdapter {
  constructor({ endpointUrl = null, isMock = false } = {}) {
    this.endpointUrl = endpointUrl;
    this.isMock = isMock;
  }

  async queryInstant(query) {
    if (this.isMock) {
      return { status: 'success', data: { resultType: 'vector', result: [] } };
    }
    if (!this.endpointUrl) {
      return { status: 'DISCONNECTED', configured: false, error: 'Prometheus endpoint not configured' };
    }
    try {
      const res = await fetch(`${this.endpointUrl}/api/v1/query?query=${encodeURIComponent(query)}`);
      return res.json();
    } catch (err) {
      return { status: 'DISCONNECTED', error: err.message };
    }
  }
}
