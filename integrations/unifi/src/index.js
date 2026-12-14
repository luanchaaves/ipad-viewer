/**
 * NEXUS — UniFi SDN Controller Integration Adapter
 * Gateway: USG-3P, Switch: US-16-150W, AP: U7-LR / UAP-LR
 */

export class UniFiAdapter {
  constructor({ controllerUrl, username, password, site = 'default', isMock = true } = {}) {
    this.controllerUrl = controllerUrl;
    this.username = username;
    this.password = password;
    this.site = site;
    this.isMock = isMock;
  }

  async getDevices() {
    if (this.isMock) {
      return [
        {
          id: 'dev-usg-3p',
          name: 'UniFi Security Gateway 3P',
          model: 'USG-3P',
          role: 'GATEWAY',
          ip: '10.0.9.1',
          wanIp: '10.0.15.2',
          mac: '78:8a:20:11:22:33',
          status: 'HEALTHY',
          uptime: 5184000,
          cpuUsagePct: 14,
          ramUsagePct: 38,
          wanStatus: 'CONNECTED',
          latencyMs: 12
        },
        {
          id: 'dev-us-16-150w',
          name: 'UniFi Switch 16-150W',
          model: 'US-16-150W',
          role: 'SWITCH',
          ip: '10.0.9.2',
          mac: '78:8a:20:44:55:66',
          status: 'HEALTHY',
          uptime: 5184000,
          portsTotal: 16,
          portsActive: 9,
          poeWattsUsed: 38.4,
          poeWattsMax: 150.0,
          temperatureC: 48
        },
        {
          id: 'dev-u7-lr',
          name: 'UniFi Access Point Long Range',
          model: 'U7-LR',
          role: 'ACCESS_POINT',
          ip: '10.0.9.5',
          mac: '78:8a:20:77:88:99',
          status: 'HEALTHY',
          uptime: 4320000,
          clientsConnected: 18,
          channel2G: 6,
          channel5G: 44,
          channel6G: 37,
          wifiSatisfactionPct: 98
        }
      ];
    }

    try {
      // In live environment, authenticate against UniFi API
      const res = await fetch(`${this.controllerUrl}/api/s/${this.site}/stat/device`);
      const json = await res.json();
      return json.data;
    } catch (err) {
      return { error: err.message, status: 'ERROR' };
    }
  }

  async getNetworkSegments() {
    return [
      { id: 'vlan-mgmt', name: 'Management', vlan: 1, subnet: '10.0.9.0/24', gateway: '10.0.9.1' },
      { id: 'vlan-cftv', name: 'V_CFTV', vlan: 3, subnet: '10.0.10.0/24', gateway: '10.0.10.1' },
      { id: 'vlan-studio', name: 'V_STUDIO', vlan: 5, subnet: '10.0.11.0/24', gateway: '10.0.11.1' },
      { id: 'vlan-lab', name: 'V_LAB', vlan: 4, subnet: '10.0.12.0/24', gateway: '10.0.12.1' },
      { id: 'vlan-wifi', name: 'V_WIFI', vlan: 2, subnet: '10.0.13.0/24', gateway: '10.0.13.1' }
    ];
  }

  /**
   * Generates Topography Graph for Digital Twin
   */
  async getTopologyGraph() {
    const devices = await this.getDevices();
    const segments = await this.getNetworkSegments();

    const nodes = [
      { id: 'internet', label: 'Internet (WAN)', type: 'WAN', status: 'HEALTHY' },
      ...devices.map(d => ({ id: d.id, label: d.name, type: d.role, ip: d.ip, status: d.status })),
      { id: 'host-pve-v1', label: 'Proxmox 01 (pve-v1)', type: 'HOST', ip: '10.0.12.10', status: 'HEALTHY' },
      { id: 'host-pve-01', label: 'Proxmox 02 (pve-01)', type: 'HOST', ip: '10.0.12.18', status: 'HEALTHY' },
      { id: 'gaming-pc', label: 'Gaming PC (Win11)', type: 'WORKSTATION', ip: '10.0.12.20', status: 'HEALTHY' },
      { id: 'ipad-kiosk', label: 'iPad 5th Gen (NEXUS)', type: 'CLIENT', ip: '10.0.13.45', status: 'HEALTHY' }
    ];

    const edges = [
      { source: 'internet', target: 'dev-usg-3p', label: 'WAN 10.0.15.2' },
      { source: 'dev-usg-3p', target: 'dev-us-16-150w', label: 'Trunk (VLANs 1-5)' },
      { source: 'dev-us-16-150w', target: 'dev-u7-lr', label: 'Port 1 (PoE+)' },
      { source: 'dev-us-16-150w', target: 'host-pve-v1', label: 'Port 3 (V_LAB)' },
      { source: 'dev-us-16-150w', target: 'host-pve-01', label: 'Port 4 (V_LAB)' },
      { source: 'dev-us-16-150w', target: 'gaming-pc', label: 'Port 7 (V_LAB)' },
      { source: 'dev-u7-lr', target: 'ipad-kiosk', label: 'Wi-Fi 5GHz (V_WIFI)' }
    ];

    return { nodes, edges, segments };
  }
}
