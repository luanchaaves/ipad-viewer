/**
 * NEXUS — Proxmox VE Integration Adapter (v2.1.0 Compliant)
 * Supports live Proxmox VE API v2 (Read-Only) and High-Fidelity Mock Adapter
 */

export class ProxmoxAdapter {
  constructor({ baseUrl, tokenId, tokenSecret, isMock = true } = {}) {
    this.baseUrl = baseUrl;
    this.tokenId = tokenId;
    this.tokenSecret = tokenSecret;
    this.isMock = isMock;
  }

  async getNodes() {
    if (this.isMock) {
      return [
        {
          id: 'node-pve-v1',
          node: 'pve-v1',
          ip: '10.0.12.10',
          status: 'online',
          cpu: 0.18,
          maxcpu: 12,
          mem: 14604926976, // ~13.9 GB
          maxmem: 16133980160, // 15.3 GB
          uptime: 3024000,
          hardware: {
            model: 'Positivo Master C6300',
            cpuModel: 'Intel Core i5-10400T CPU @ 2.00GHz (6C/12T)',
            ramSlots: '1/2 populated (16GB single stick)'
          }
        },
        {
          id: 'node-pve-01',
          node: 'pve-01',
          ip: '10.0.12.18',
          status: 'online',
          cpu: 0.12,
          maxcpu: 12,
          mem: 8589934592, // 8 GB
          maxmem: 17179869184, // 16 GB
          uptime: 1814400,
          hardware: {
            model: 'Homelab SFF Host',
            cpuModel: 'Intel Core i5-10400 CPU @ 2.90GHz (6C/12T)'
          }
        }
      ];
    }

    // Live API implementation using native fetch
    try {
      const res = await fetch(`${this.baseUrl}/nodes`, {
        headers: {
          'Authorization': `PVEAPIToken=${this.tokenId}=${this.tokenSecret}`
        }
      });
      const json = await res.json();
      return json.data;
    } catch (err) {
      return { error: err.message, status: 'DEGRADED' };
    }
  }

  async getWorkloads(nodeName) {
    if (this.isMock) {
      if (nodeName === 'pve-v1') {
        return [
          {
            vmid: 101,
            name: 'roboledpartner.com.br',
            type: 'qemu',
            status: 'running',
            cpus: 4,
            maxmem: 19964887040,
            mem: 13100000000,
            ip: '10.0.12.7',
            os: 'Ubuntu 22.04 LTS'
          },
          {
            vmid: 103,
            name: 'ubuntu (UniFi Controller)',
            type: 'lxc',
            status: 'running',
            cpus: 2,
            maxmem: 2147483648,
            mem: 1288490188,
            ip: '10.0.12.49',
            os: 'Ubuntu 24.04 LTS'
          }
        ];
      }
      return [
        {
          vmid: 101,
          name: 'erp-estetica (Bruno Wash)',
          type: 'qemu',
          status: 'running',
          cpus: 4,
          maxmem: 8589934592,
          mem: 5153960755,
          ip: '10.0.12.52',
          os: 'Ubuntu 26.04 LTS'
        },
        {
          vmid: 100,
          name: 'lab-pessoal',
          type: 'qemu',
          status: 'running',
          cpus: 4,
          maxmem: 8589934592,
          mem: 3435973836,
          ip: '10.0.12.51',
          os: 'Ubuntu 26.04 LTS'
        }
      ];
    }

    try {
      const [vmsRes, lxcRes] = await Promise.all([
        fetch(`${this.baseUrl}/nodes/${nodeName}/qemu`, {
          headers: { 'Authorization': `PVEAPIToken=${this.tokenId}=${this.tokenSecret}` }
        }),
        fetch(`${this.baseUrl}/nodes/${nodeName}/lxc`, {
          headers: { 'Authorization': `PVEAPIToken=${this.tokenId}=${this.tokenSecret}` }
        })
      ]);
      const vms = (await vmsRes.json()).data || [];
      const lxcs = (await lxcRes.json()).data || [];
      return [...vms.map(v => ({ ...v, type: 'qemu' })), ...lxcs.map(l => ({ ...l, type: 'lxc' }))];
    } catch (err) {
      return { error: err.message, status: 'ERROR' };
    }
  }
}
