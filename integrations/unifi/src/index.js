/**
 * NEXUS — UniFi SDN Controller Integration Adapter
 * Gateway: USG-3P, Switch: US-16-150W, AP: U7-LR / UAP-LR
 */

export class UniFiAdapter {
  constructor({ controllerUrl, username, password, site = 'default', isMock = false } = {}) {
    this.controllerUrl = controllerUrl;
    this.username = username;
    this.password = password;
    this.site = site;
    this.isMock = isMock;
    this.authCookie = null;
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
          latencyMs: 12,
          _isDemo: true,
          source: 'unifi_demo_fixture',
          updatedAt: new Date().toISOString()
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
          temperatureC: 48,
          _isDemo: true,
          source: 'unifi_demo_fixture',
          updatedAt: new Date().toISOString()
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
          _isDemo: true,
          source: 'unifi_demo_fixture',
          updatedAt: new Date().toISOString()
        }
      ];
    }

    if (!this.controllerUrl || !this.username) {
      return [
        {
          status: 'DISCONNECTED',
          configured: false,
          error: 'UniFi Controller URL or credentials not configured',
          source: 'unifi_api',
          updatedAt: null
        }
      ];
    }

    try {
      const res = await fetch(`${this.controllerUrl}/api/s/${this.site}/stat/device`, {
        headers: this.authCookie ? { 'Cookie': this.authCookie } : {}
      });
      if (res.ok) {
        const json = await res.json();
        return json.data || [];
      }
      return [{ status: 'DEGRADED', configured: true, error: `HTTP ${res.status}` }];
    } catch (err) {
      return [{ status: 'DISCONNECTED', configured: true, error: err.message }];
    }
  }

  async getTopologyGraph() {
    if (this.isMock) {
      const links = [
        { source: 'usg-3p', target: 'us-16-150w', port: 'LAN1 -> Port 1', speed: '1 Gbps' },
        { source: 'us-16-150w', target: 'u7-lr', port: 'Port 8 (PoE+)', speed: '1 Gbps', poeWatts: 14.2 },
        { source: 'us-16-150w', target: 'pve-v1', port: 'Port 3', speed: '1 Gbps' },
        { source: 'us-16-150w', target: 'pve-01', port: 'Port 4', speed: '1 Gbps' },
        { source: 'us-16-150w', target: 'pc-gamer', port: 'Port 5', speed: '1 Gbps' },
        { source: 'u7-lr', target: 'ipad-kiosk', port: 'Wi-Fi 5GHz (V_WIFI)', speed: '433 Mbps' }
      ];
      return {
        nodes: [
          { id: 'usg-3p', label: 'USG-3P Gateway', type: 'GATEWAY', ip: '10.0.9.1', vlan: 1 },
          { id: 'us-16-150w', label: 'US-16-150W Switch', type: 'SWITCH', ip: '10.0.9.2', vlan: 1 },
          { id: 'u7-lr', label: 'U7-LR Access Point', type: 'AP', ip: '10.0.9.5', vlan: 1 },
          { id: 'pve-v1', label: 'pve-v1 (Positivo)', type: 'HYPERVISOR', ip: '10.0.12.10', vlan: 4 },
          { id: 'pve-01', label: 'pve-01 (Homelab)', type: 'HYPERVISOR', ip: '10.0.12.18', vlan: 4 },
          { id: 'pc-gamer', label: 'Gaming PC (Win11)', type: 'DESKTOP', ip: '10.0.12.20', vlan: 4 },
          { id: 'ipad-kiosk', label: 'iPad 5th Gen (Kiosk)', type: 'PWA_KIOSK', ip: '10.0.13.50', vlan: 2 }
        ],
        links,
        edges: links,
        _isDemo: true,
        source: 'unifi_demo_topology'
      };
    }

    return { nodes: [], links: [], edges: [], status: 'DISCONNECTED', configured: Boolean(this.controllerUrl) };
  }

  async getNetworkSegments() {
    return [
      { name: 'Management', vlanId: 1, subnet: '10.0.9.0/24', purpose: 'UniFi Network Gear' },
      { name: 'V_LAB', vlanId: 4, subnet: '10.0.12.0/24', purpose: 'Hypervisors, VMs, LXCs' },
      { name: 'V_CFTV', vlanId: 3, subnet: '10.0.10.0/24', purpose: 'IP Cameras (Isolated L3)' },
      { name: 'V_STUDIO', vlanId: 5, subnet: '10.0.11.0/24', purpose: 'Studio & Smart Lighting' },
      { name: 'V_WIFI', vlanId: 2, subnet: '10.0.13.0/24', purpose: 'iPad Kiosk & Personal Devices' }
    ];
  }
}
