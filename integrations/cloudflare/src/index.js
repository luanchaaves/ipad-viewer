/**
 * NEXUS — Cloudflare Zero Trust & Tunnels Integration Adapter
 */

export class CloudflareAdapter {
  constructor({ apiToken = null, accountId = null, isMock = false } = {}) {
    this.apiToken = apiToken;
    this.accountId = accountId;
    this.isMock = isMock;
  }

  async getTunnelStatus() {
    if (this.isMock) {
      return [
        { id: 'tun-nexus-01', name: 'nexus-edge-saopaulo', status: 'HEALTHY', connections: 4, edgeLocation: 'GRU' },
        { id: 'tun-roboled', name: 'roboled-production-tunnel', status: 'HEALTHY', connections: 4, edgeLocation: 'GRU' }
      ];
    }

    if (!this.apiToken || !this.accountId) {
      return { status: 'DISCONNECTED', configured: false, error: 'Cloudflare API token not configured', tunnels: [] };
    }

    try {
      const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${this.accountId}/cfd_tunnel`, {
        headers: { 'Authorization': `Bearer ${this.apiToken}` }
      });
      const json = await res.json();
      return json.result || [];
    } catch (err) {
      return { status: 'DISCONNECTED', configured: true, error: err.message, tunnels: [] };
    }
  }
}
