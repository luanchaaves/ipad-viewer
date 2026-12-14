/**
 * NEXUS — Zabbix JSON-RPC API Adapter
 */
export class ZabbixAdapter {
  constructor({ rpcUrl = null, apiToken = null, isMock = false } = {}) {
    this.rpcUrl = rpcUrl;
    this.apiToken = apiToken;
    this.isMock = isMock;
  }

  async getHostTriggers() {
    if (this.isMock) {
      return { status: 'success', triggers: [] };
    }
    if (!this.rpcUrl) {
      return { status: 'DISCONNECTED', configured: false, error: 'Zabbix RPC URL not configured' };
    }
    try {
      const res = await fetch(this.rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json-rpc', 'Authorization': `Bearer ${this.apiToken}` },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'trigger.get', params: { active: true }, id: 1 })
      });
      return res.json();
    } catch (err) {
      return { status: 'DISCONNECTED', error: err.message };
    }
  }
}
