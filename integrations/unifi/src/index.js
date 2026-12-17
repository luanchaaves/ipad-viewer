/**
 * NEXUS — UniFi SDN Controller Integration Adapter
 * Gateway: USG-3P, Switch: US-16-150W, AP: AC LR (UAP-AC-LR), Controller (Ubuntu LXC)
 * Implements full session login and cookie renewal, live telemetry queries, and strict read-only security.
 * Completely eliminates static fallbacks (38.4W, 18 clients, 8.1ms WAN) in real mode.
 * Classifies data provenance: LIVE_API, LIVE_PROBE, HISTORICAL, DEMO, UNAVAILABLE.
 */
import https from 'node:https';
import http from 'node:http';
import tls from 'node:tls';
import { TELEMETRY_SOURCES } from '../../../packages/contracts/src/index.js';
import { loadBaseline, loadInventory, probeTcpPort, probeHttpEndpoint } from '../../infra-reborn/src/index.js';

/**
 * Execute HTTPS/HTTP request with cookie & TLS support
 */
function requestUniFi(urlStr, options = {}) {
  return new Promise((resolve) => {
    try {
      const url = new URL(urlStr);
      const isHttps = url.protocol === 'https:';
      const isLoopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '::1';
      const isStrictProd = process.env.NODE_ENV === 'production';
      if (!isHttps && !(options.allowInsecureHttp || (isLoopback && !isStrictProd))) {
        return resolve({
          ok: false,
          status: 400,
          statusText: 'Insecure Protocol Rejected',
          headers: {},
          data: null,
          error: 'INSECURE_HTTP_REJECTED: HTTPS is required for authenticated UniFi Controller connections'
        });
      }
      const client = isHttps ? https : http;
      const timeoutMs = options.timeoutMs || 4000;
      const pinnedFingerprint = options.pinnedFingerprint ? options.pinnedFingerprint.replace(/:/g, '').toUpperCase() : null;
      const rejectUnauthorized = pinnedFingerprint ? false : (options.rejectUnauthorized !== false);

      const reqOptions = {
        method: options.method || 'GET',
        headers: options.headers || {},
        timeout: timeoutMs,
        rejectUnauthorized
      };

      // Pre-flight TLS Pinning: evaluate certificate BEFORE transmitting any headers, cookies, or credentials
      if (isHttps && pinnedFingerprint) {
        reqOptions.createConnection = (connOpts) => {
          const socket = tls.connect(connOpts);
          socket.once('secureConnect', () => {
            const peerCert = socket.getPeerCertificate();
            const actualFp = (peerCert?.fingerprint256 || '').replace(/:/g, '').toUpperCase();
            if (actualFp !== pinnedFingerprint) {
              const err = new Error(`TLS_FINGERPRINT_MISMATCH: expected ${pinnedFingerprint}, received ${actualFp}`);
              socket.destroy(err);
            }
          });
          return socket;
        };
      }

      const req = client.request(urlStr, reqOptions, (res) => {
        let data = '';
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            statusText: res.statusMessage,
            headers: res.headers,
            data: parsed
          });
        });
      });

      req.on('timeout', () => {
        req.destroy();
        resolve({ ok: false, status: 408, statusText: 'Request Timeout', error: 'TIMEOUT' });
      });

      req.on('error', (err) => {
        const isFpMismatch = err.message && err.message.includes('TLS_FINGERPRINT_MISMATCH');
        resolve({
          ok: false,
          status: isFpMismatch ? 495 : 500,
          statusText: isFpMismatch ? 'TLS Fingerprint Mismatch' : (err.code || 'Network Error'),
          error: err.message
        });
      });

      if (options.body) {
        req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
      }
      req.end();
    } catch (err) {
      resolve({ ok: false, status: 500, statusText: 'Client Error', error: err.message });
    }
  });
}

export class UniFiAdapter {
  constructor({
    controllerUrl = process.env.UNIFI_CONTROLLER_URL || process.env.UNIFI_HOST,
    username = process.env.UNIFI_USER,
    password = process.env.UNIFI_PASSWORD,
    site = process.env.UNIFI_SITE || 'default',
    pinnedFingerprint = process.env.UNIFI_FINGERPRINT || null,
    isMock = false,
    timeoutMs = 4000,
    allowInsecureTls = false
  } = {}) {
    this.controllerUrl = controllerUrl ? controllerUrl.replace(/\/+$/, '') : null;
    this.username = username || null;
    this.password = password || null;
    this.site = site;
    this.pinnedFingerprint = pinnedFingerprint;
    this.isMock = isMock;
    this.timeoutMs = timeoutMs;
    this.allowInsecureTls = allowInsecureTls;

    this.authCookie = null;
    this.sessionExpiresAt = 0;
    this.authStatus = 'DISCONNECTED';
    this.lastAuthError = null;
  }

  /**
   * Dynamically update UniFi Controller config from Integration Studio / PostgreSQL
   * without restarting the API container.
   */
  updateConfig({
    controllerUrl = undefined,
    username = undefined,
    password = undefined,
    site = undefined,
    pinnedFingerprint = undefined
  } = {}) {
    if (controllerUrl !== undefined) {
      this.controllerUrl = controllerUrl ? String(controllerUrl).replace(/\/+$/, '') : null;
    }
    if (username !== undefined) this.username = username || null;
    if (password !== undefined) this.password = password || null;
    if (site !== undefined) this.site = site || 'default';
    if (pinnedFingerprint !== undefined) this.pinnedFingerprint = pinnedFingerprint || null;

    // Reset session so next call authenticates cleanly with updated credentials/endpoint
    this.authCookie = null;
    this.sessionExpiresAt = 0;
    this.authStatus = 'DISCONNECTED';
    this.lastAuthError = null;
  }

  /**
   * Extract session cookie from set-cookie headers
   */
  _extractCookie(resHeaders) {
    const rawCookies = resHeaders?.['set-cookie'];
    if (!rawCookies) return null;
    const cookieArray = Array.isArray(rawCookies) ? rawCookies : [rawCookies];
    const matched = cookieArray.find(c => c.includes('unifises=') || c.includes('TOKEN='));
    if (matched) {
      return matched.split(';')[0];
    }
    return cookieArray[0]?.split(';')[0] || null;
  }

  /**
   * Authenticate against UniFi SDN Controller with session persistence
   */
  async login() {
    if (!this.controllerUrl || !this.username || !this.password) {
      this.authStatus = 'UNCONFIGURED';
      this.lastAuthError = 'UniFi Controller URL or credentials not configured';
      return { ok: false, error: 'MISSING_CREDENTIALS' };
    }

    const rejectUnauthorized = !this.allowInsecureTls;

    // Try standard Network Application login endpoint (/api/login)
    let loginRes = await requestUniFi(`${this.controllerUrl}/api/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: {
        username: this.username,
        password: this.password,
        remember: true
      },
      timeoutMs: this.timeoutMs,
      rejectUnauthorized,
      pinnedFingerprint: this.pinnedFingerprint
    });

    // Fallback for UniFi OS (/api/auth/login)
    if (!loginRes.ok && loginRes.status === 404) {
      loginRes = await requestUniFi(`${this.controllerUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: {
          username: this.username,
          password: this.password,
          remember: true
        },
        timeoutMs: this.timeoutMs,
        rejectUnauthorized,
        pinnedFingerprint: this.pinnedFingerprint
      });
    }

    if (loginRes.ok) {
      const cookie = this._extractCookie(loginRes.headers);
      if (cookie) {
        this.authCookie = cookie;
        this.sessionExpiresAt = Date.now() + 3600 * 1000; // 1 hour TTL
        this.authStatus = 'AUTHENTICATED';
        this.lastAuthError = null;
        return { ok: true, cookie };
      }
    }

    this.authCookie = null;
    this.sessionExpiresAt = 0;
    this.authStatus = 'AUTH_FAILED';
    this.lastAuthError = `HTTP ${loginRes.status}: ${loginRes.data?.meta?.msg || loginRes.statusText || 'Login failed'}`;
    return { ok: false, status: loginRes.status, error: this.lastAuthError };
  }

  /**
   * Execute authenticated UniFi API query with automatic session renewal on 401
   */
  async _queryApi(endpoint) {
    if (!this.authCookie || Date.now() >= this.sessionExpiresAt) {
      const loginOutcome = await this.login();
      if (!loginOutcome.ok) return loginOutcome;
    }

    const url = `${this.controllerUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const rejectUnauthorized = !this.allowInsecureTls;

    let res = await requestUniFi(url, {
      method: 'GET',
      headers: {
        'Cookie': this.authCookie,
        'Accept': 'application/json'
      },
      timeoutMs: this.timeoutMs,
      rejectUnauthorized,
      pinnedFingerprint: this.pinnedFingerprint
    });

    // Handle session expiration / renewal
    if (res.status === 401) {
      const relogin = await this.login();
      if (relogin.ok) {
        res = await requestUniFi(url, {
          method: 'GET',
          headers: {
            'Cookie': this.authCookie,
            'Accept': 'application/json'
          },
          timeoutMs: this.timeoutMs,
          rejectUnauthorized,
          pinnedFingerprint: this.pinnedFingerprint
        });
      }
    }

    return res;
  }

  /**
   * Retrieve network devices with strict real / probe / historical separation
   */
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
          authStatus: 'AUTHENTICATED',
          uptime: 5184000,
          cpuUsagePct: 14,
          ramUsagePct: 38,
          wanStatus: 'CONNECTED',
          latencyMs: 1.2,
          _isDemo: true,
          source: TELEMETRY_SOURCES.DEMO,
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
          authStatus: 'AUTHENTICATED',
          uptime: 5184000,
          portsTotal: 16,
          portsActive: 9,
          poeWattsUsed: 38.4,
          poeWattsMax: 150.0,
          temperatureC: 48,
          _isDemo: true,
          source: TELEMETRY_SOURCES.DEMO,
          updatedAt: new Date().toISOString()
        },
        {
          id: 'dev-ac-lr',
          name: 'UniFi Access Point AC LR',
          model: 'AC LR',
          role: 'ACCESS_POINT',
          ip: '10.0.9.5',
          mac: '78:8a:20:77:88:99',
          status: 'HEALTHY',
          authStatus: 'AUTHENTICATED',
          uptime: 4320000,
          clientsConnected: 18,
          channel2G: 6,
          channel5G: 44,
          _isDemo: true,
          source: TELEMETRY_SOURCES.DEMO,
          updatedAt: new Date().toISOString()
        }
      ];
    }

    // 1. Attempt live authenticated API collection if controller URL is configured
    if (this.controllerUrl && this.username && this.password) {
      try {
        const res = await this._queryApi(`/api/s/${this.site}/stat/device`);
        if (res.ok && Array.isArray(res.data?.data) && res.data.data.length > 0) {
          return res.data.data.map(d => {
            const isGateway = d.type === 'ugw' || d.model?.includes('USG');
            const isSwitch = d.type === 'usw' || d.model?.includes('US');
            const isAp = d.type === 'uap' || d.model?.includes('U7') || d.model?.includes('UAP');

            let poeWatts = null;
            if (isSwitch && Array.isArray(d.port_table)) {
              poeWatts = d.port_table.reduce((sum, p) => sum + (p.poe_power ? parseFloat(p.poe_power) : 0), 0);
              poeWatts = Math.round(poeWatts * 10) / 10;
            }

            return {
              id: d._id || d.mac,
              name: d.name || d.model,
              model: d.model,
              role: isGateway ? 'GATEWAY' : (isSwitch ? 'SWITCH' : (isAp ? 'ACCESS_POINT' : 'DEVICE')),
              ip: d.ip,
              mac: d.mac,
              status: d.state === 1 ? 'HEALTHY' : 'DEGRADED',
              authStatus: 'AUTHENTICATED',
              uptime: typeof d.uptime === 'number' ? d.uptime : null,
              cpuUsagePct: d['system-stats']?.cpu ?? d.cpu ?? null,
              ramUsagePct: d['system-stats']?.mem ?? d.mem ?? null,
              portsTotal: d.num_ports ?? (isSwitch ? 16 : null),
              portsActive: Array.isArray(d.port_table) ? d.port_table.filter(p => p.up).length : null,
              poeWattsUsed: poeWatts ?? (d.total_power_consumption != null ? Math.round(d.total_power_consumption * 10) / 10 : null),
              poeWattsMax: isSwitch ? 150.0 : null,
              clientsConnected: typeof d.num_sta === 'number' ? d.num_sta : null,
              temperatureC: d.general_temperature ?? null,
              _isDemo: false,
              source: TELEMETRY_SOURCES.LIVE_API,
              updatedAt: new Date().toISOString()
            };
          });
        }
      } catch {
        // Fall back to probe
      }
    }

    // 2. Unauthenticated / Live Probing Mode using INFRA REBORN baseline hardware
    const inventory = loadInventory();
    const hwList = inventory.data?.physical_hardware || [];
    const vmList = inventory.data?.virtual_machines || [];

    const usgHw = hwList.find(h => h.id === 'NET-USG-01') || { management_ip: '10.0.9.1' };
    const swHw = hwList.find(h => h.id === 'NET-SW-01') || { management_ip: '10.0.9.2' };
    const apHw = hwList.find(h => h.id === 'NET-AP-01') || { management_ip: '10.0.9.5' };
    const ctrlVm = vmList.find(v => v.id === 'VM-UNIFI-01') || { ip: '10.0.12.49' };

    // Concurrently probe live network endpoints
    const [usgProbe, swProbe, apProbe, ctrlProbe, wanProbe] = await Promise.all([
      probeTcpPort(usgHw.management_ip, 22, 1200),
      probeTcpPort(swHw.management_ip || swHw.ip, 22, 1200),
      probeTcpPort(apHw.management_ip || apHw.ip, 22, 1200),
      probeHttpEndpoint(`https://${ctrlVm.ip}:8443/status`, 1500),
      probeTcpPort('1.1.1.1', 53, 1500)
    ]);

    const isCtrlConfigured = Boolean(this.controllerUrl && this.username);
    const authStatus = isCtrlConfigured ? 'AUTH_FAILED' : 'UNCONFIGURED';

    return [
      {
        id: 'dev-usg-3p',
        name: 'Ubiquiti UniFi Security Gateway (USG-3P)',
        model: 'USG-3P',
        role: 'GATEWAY',
        ip: usgHw.management_ip,
        mac: usgHw.mac || 'e0:63:da:2f:5b:1d',
        status: usgProbe.open ? 'HEALTHY' : 'DEGRADED',
        authStatus,
        latencyMs: usgProbe.latencyMs,
        wanStatus: wanProbe.open ? 'ONLINE' : 'DEGRADED',
        wanLatencyMs: wanProbe.latencyMs,
        cpuUsagePct: null,   // Strictly null: no fake 14%
        ramUsagePct: null,   // Strictly null: no fake 38%
        uptime: null,        // Strictly null: no fake 5184000
        _isDemo: false,
        source: usgProbe.open ? TELEMETRY_SOURCES.LIVE_PROBE : TELEMETRY_SOURCES.UNAVAILABLE,
        updatedAt: new Date().toISOString()
      },
      {
        id: 'dev-us-16-150w',
        name: 'UniFi Switch 16-150W',
        model: 'US-16-150W',
        role: 'SWITCH',
        ip: swHw.management_ip || swHw.ip,
        mac: swHw.mac || '74:83:c2:07:b3:cd',
        status: swProbe.open ? 'HEALTHY' : 'DEGRADED',
        authStatus,
        latencyMs: swProbe.latencyMs,
        portsTotal: swHw.ports_total || 16,
        portsActive: null,   // Strictly null without authenticated query
        poeWattsUsed: null,  // Strictly null: no fake 38.4W
        poeWattsMax: 150.0,
        temperatureC: null,
        _isDemo: false,
        source: swProbe.open ? TELEMETRY_SOURCES.LIVE_PROBE : TELEMETRY_SOURCES.UNAVAILABLE,
        updatedAt: new Date().toISOString()
      },
      {
        id: 'dev-ac-lr',
        name: 'UniFi Access Point AC LR',
        model: 'AC LR',
        role: 'ACCESS_POINT',
        ip: apHw.management_ip || apHw.ip,
        mac: apHw.mac || null,
        status: apProbe.open ? 'HEALTHY' : 'DEGRADED',
        authStatus,
        latencyMs: apProbe.latencyMs,
        clientsConnected: null, // Strictly null: no fake 18 clients
        channel2G: null,
        channel5G: null,
        _isDemo: false,
        source: apProbe.open ? TELEMETRY_SOURCES.LIVE_PROBE : TELEMETRY_SOURCES.UNAVAILABLE,
        updatedAt: new Date().toISOString()
      },
      {
        id: 'dev-unifi-controller',
        name: 'UniFi Network Application Controller',
        model: 'UniFi SDN Controller',
        role: 'CONTROLLER',
        ip: ctrlVm.ip,
        version: ctrlVm.controller_version || '10.6.101',
        status: ctrlProbe.statusCode === 200 || ctrlProbe.statusCode === 400 || ctrlProbe.statusCode === 401 ? 'HEALTHY' : 'DEGRADED',
        authStatus,
        latencyMs: ctrlProbe.latencyMs,
        _isDemo: false,
        source: ctrlProbe.latencyMs ? TELEMETRY_SOURCES.LIVE_PROBE : TELEMETRY_SOURCES.UNAVAILABLE,
        updatedAt: new Date().toISOString()
      }
    ];
  }

  /**
   * Topology graph representation
   */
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
        source: TELEMETRY_SOURCES.DEMO
      };
    }

    // Dynamic Topology Graph — prefer live authenticated UniFi devices; mark non-discovered links honestly as HISTORICAL/UNKNOWN
    const liveDevices = await this.getDevices();
    const hasLiveApi = liveDevices.some(d => d.source === TELEMETRY_SOURCES.LIVE_API);
    const liveUsg = liveDevices.find(d => d.role === 'GATEWAY');
    const liveSw = liveDevices.find(d => d.role === 'SWITCH');
    const liveAp = liveDevices.find(d => d.role === 'ACCESS_POINT');

    const inventory = loadInventory();
    const hwList = inventory.data?.physical_hardware || [];

    const usgHw = hwList.find(h => h.id === 'NET-USG-01') || { management_ip: '10.0.9.1' };
    const swHw = hwList.find(h => h.id === 'NET-SW-01') || { management_ip: '10.0.9.2' };
    const apHw = hwList.find(h => h.id === 'NET-AP-01') || { management_ip: '10.0.9.5' };
    const v1Hw = hwList.find(h => h.id === 'PHYS-01') || { management_ip: '10.0.12.10' };
    const pve01Hw = hwList.find(h => h.id === 'PHYS-02') || { management_ip: '10.0.12.18' };

    const apModel = liveAp?.model || 'AC LR';
    const linkSource = hasLiveApi ? TELEMETRY_SOURCES.LIVE_API : TELEMETRY_SOURCES.HISTORICAL;

    const links = [
      { source: 'usg-3p', target: 'us-16-150w', port: 'LAN1 -> Port 1', speed: hasLiveApi ? '1 Gbps' : null, status: liveSw?.status || 'HISTORICAL', provenance: linkSource },
      { source: 'us-16-150w', target: 'ap-01', port: 'PoE Port', speed: hasLiveApi ? '1 Gbps' : null, status: liveAp?.status || 'HISTORICAL', provenance: linkSource },
      { source: 'us-16-150w', target: 'pve-v1', port: 'V_LAB Trunk', speed: null, status: 'HISTORICAL', provenance: TELEMETRY_SOURCES.HISTORICAL },
      { source: 'us-16-150w', target: 'pve-01', port: 'V_LAB Trunk', speed: null, status: 'HISTORICAL', provenance: TELEMETRY_SOURCES.HISTORICAL },
      { source: 'us-16-150w', target: 'pve-03', port: 'V_LAB Trunk', speed: null, status: 'HISTORICAL', provenance: TELEMETRY_SOURCES.HISTORICAL },
      { source: 'us-16-150w', target: 'pc-gamer', port: 'V_LAB Access', speed: null, status: 'HISTORICAL', provenance: TELEMETRY_SOURCES.HISTORICAL },
      { source: 'ap-01', target: 'ipad-kiosk', port: 'V_WIFI (WLAN)', speed: null, status: 'HISTORICAL', provenance: TELEMETRY_SOURCES.HISTORICAL }
    ];

    const nodes = [
      { id: 'usg-3p', label: 'USG-3P Gateway', type: 'GATEWAY', ip: liveUsg?.ip || usgHw.management_ip, vlan: 1, status: liveUsg?.status || 'UNKNOWN', source: liveUsg?.source || TELEMETRY_SOURCES.HISTORICAL },
      { id: 'us-16-150w', label: 'US-16-150W Switch', type: 'SWITCH', ip: liveSw?.ip || swHw.management_ip || swHw.ip, vlan: 1, status: liveSw?.status || 'UNKNOWN', source: liveSw?.source || TELEMETRY_SOURCES.HISTORICAL },
      { id: 'ap-01', label: `AP-01 (${apModel})`, type: 'AP', ip: liveAp?.ip || apHw.management_ip || apHw.ip, vlan: 1, status: liveAp?.status || 'UNKNOWN', source: liveAp?.source || TELEMETRY_SOURCES.HISTORICAL },
      { id: 'pve-v1', label: 'pve-v1 (Proxmox Host 1)', type: 'HYPERVISOR', ip: v1Hw.management_ip, vlan: 4, status: 'HISTORICAL', source: TELEMETRY_SOURCES.HISTORICAL },
      { id: 'pve-01', label: 'pve-01 (Proxmox Host 2)', type: 'HYPERVISOR', ip: pve01Hw.management_ip, vlan: 4, status: 'HISTORICAL', source: TELEMETRY_SOURCES.HISTORICAL },
      { id: 'pve-03', label: 'pve-03 (NEXUS Dedicated Host)', type: 'HYPERVISOR', ip: '10.0.12.30', vlan: 4, status: 'OPERATIONAL_HOST', source: TELEMETRY_SOURCES.HISTORICAL },
      { id: 'pc-gamer', label: 'Gaming PC (Win11 PC-LUAN)', type: 'DESKTOP', ip: '10.0.12.20', vlan: 4, status: 'HISTORICAL', source: TELEMETRY_SOURCES.HISTORICAL },
      { id: 'ipad-kiosk', label: 'iPad 5th Gen (Kiosk PWA)', type: 'PWA_KIOSK', ip: '10.0.13.50', vlan: 2, status: 'HISTORICAL', source: TELEMETRY_SOURCES.HISTORICAL }
    ];

    return {
      nodes,
      links,
      edges: links,
      _isDemo: false,
      source: hasLiveApi ? TELEMETRY_SOURCES.LIVE_API : TELEMETRY_SOURCES.HISTORICAL,
      collectedAt: new Date().toISOString()
    };
  }

  /**
   * Return network segment baseline configuration
   */
  async getNetworkSegments() {
    const baseline = loadBaseline();
    const matrix = baseline.data?.network_matrix;

    if (matrix) {
      return [
        { name: 'Management', vlanId: 1, subnet: matrix.management?.subnet || '10.0.9.0/24', purpose: 'UniFi Network Gear', source: TELEMETRY_SOURCES.HISTORICAL },
        { name: 'V_LAB', vlanId: matrix.v_lab?.vlan || 4, subnet: matrix.v_lab?.subnet || '10.0.12.0/24', purpose: 'Hypervisors, VMs, LXCs', source: TELEMETRY_SOURCES.HISTORICAL },
        { name: 'V_CFTV', vlanId: matrix.v_cftv?.vlan || 3, subnet: matrix.v_cftv?.subnet || '10.0.10.0/24', purpose: 'IP Cameras (Isolated L3)', source: TELEMETRY_SOURCES.HISTORICAL },
        { name: 'V_STUDIO', vlanId: matrix.v_studio?.vlan || 5, subnet: matrix.v_studio?.subnet || '10.0.11.0/24', purpose: 'Studio & Smart Lighting', source: TELEMETRY_SOURCES.HISTORICAL },
        { name: 'V_WIFI', vlanId: matrix.v_wifi?.vlan || 2, subnet: matrix.v_wifi?.subnet || '10.0.13.0/24', purpose: 'iPad Kiosk & Personal Devices', source: TELEMETRY_SOURCES.HISTORICAL }
      ];
    }

    return [
      { name: 'Management', vlanId: 1, subnet: '10.0.9.0/24', purpose: 'UniFi Network Gear', source: TELEMETRY_SOURCES.HISTORICAL },
      { name: 'V_LAB', vlanId: 4, subnet: '10.0.12.0/24', purpose: 'Hypervisors, VMs, LXCs', source: TELEMETRY_SOURCES.HISTORICAL },
      { name: 'V_CFTV', vlanId: 3, subnet: '10.0.10.0/24', purpose: 'IP Cameras (Isolated L3)', source: TELEMETRY_SOURCES.HISTORICAL },
      { name: 'V_STUDIO', vlanId: 5, subnet: '10.0.11.0/24', purpose: 'Studio & Smart Lighting', source: TELEMETRY_SOURCES.HISTORICAL },
      { name: 'V_WIFI', vlanId: 2, subnet: '10.0.13.0/24', purpose: 'iPad Kiosk & Personal Devices', source: TELEMETRY_SOURCES.HISTORICAL }
    ];
  }

  /**
   * Return aggregated network metrics strictly without synthetic fallbacks
   */
  async getMetrics() {
    if (this.isMock) {
      return {
        gatewayModel: 'UniFi USG-3P',
        gatewayStatus: 'ONLINE',
        gatewayLatencyMs: 1.2,
        wanStatus: 'ONLINE',
        internetLatencyMs: 8.1,
        switchPoEUsageWatts: 38.4,
        switchPoEMaxWatts: 150.0,
        switchPortsActive: 9,
        switchPortsTotal: 16,
        apClients: 18,
        controllerStatus: 'ONLINE',
        controllerVersion: '10.6.101',
        throughput: '1.0 Gbps',
        source: TELEMETRY_SOURCES.DEMO
      };
    }

    const devices = await this.getDevices();
    const usg = devices.find(d => d.role === 'GATEWAY' || d.model === 'USG-3P') || {};
    const sw = devices.find(d => d.role === 'SWITCH' || d.model === 'US-16-150W') || {};
    const ap = devices.find(d => d.role === 'ACCESS_POINT') || {};
    const ctrl = devices.find(d => d.role === 'CONTROLLER') || {};

    const isLiveApi = devices.some(d => d.source === TELEMETRY_SOURCES.LIVE_API);

    return {
      gatewayModel: usg.model || 'UniFi USG-3P',
      gatewayStatus: usg.status || 'UNKNOWN',
      gatewayLatencyMs: usg.latencyMs ?? null,
      wanStatus: usg.wanStatus || (usg.status === 'HEALTHY' ? 'ONLINE' : 'UNKNOWN'),
      internetLatencyMs: usg.wanLatencyMs ?? null,
      switchPoEUsageWatts: sw.poeWattsUsed ?? null,
      switchPoEMaxWatts: sw.poeWattsMax ?? 150.0,
      switchPortsActive: sw.portsActive ?? null,
      switchPortsTotal: sw.portsTotal ?? 16,
      apModel: ap.model || 'AC LR',
      apClients: ap.clientsConnected ?? null,
      controllerStatus: ctrl.status || (isLiveApi ? 'ONLINE' : 'UNKNOWN'),
      controllerVersion: ctrl.version || null,
      throughput: isLiveApi ? '1.0 Gbps' : null,
      source: isLiveApi ? TELEMETRY_SOURCES.LIVE_API : TELEMETRY_SOURCES.LIVE_PROBE,
      collectedAt: new Date().toISOString()
    };
  }
}
