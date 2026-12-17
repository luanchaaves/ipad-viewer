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
    this._snapshotCache = { data: null, at: 0 };
    this._prevCounters = new Map();
  }

  _mapModelDisplay(modelCode, type) {
    const map = {
      UGW3: 'UniFi Security Gateway 3P (USG-3P)',
      UGW4: 'UniFi Security Gateway Pro 4',
      US16P150: 'UniFi Switch 16-150W (US-16-150W)',
      US8P150: 'UniFi Switch 8-150W',
      US24P250: 'UniFi Switch 24-250W',
      U7LR: 'UniFi AP AC LR (UAP-AC-LR)',
      U7PG2: 'UniFi AP AC Pro (UAP-AC-Pro)',
      U7LT: 'UniFi AP AC Lite (UAP-AC-Lite)',
      U6LR: 'UniFi 6 Long-Range (U6-LR)',
      U6PRO: 'UniFi 6 Pro (U6-Pro)'
    };
    return map[modelCode] || modelCode || (type === 'ugw' ? 'UniFi Gateway' : type === 'usw' ? 'UniFi Switch' : 'UniFi Access Point');
  }

  _computeDeltaRateBps(key, totalBytes, nowMs) {
    if (typeof totalBytes !== 'number' || !Number.isFinite(totalBytes) || totalBytes < 0) return null;
    const prev = this._prevCounters.get(key);
    this._prevCounters.set(key, { bytes: totalBytes, at: nowMs });
    if (!prev || nowMs <= prev.at || totalBytes < prev.bytes) return null; // Counter reset protection
    const elapsedSec = (nowMs - prev.at) / 1000;
    if (elapsedSec <= 0.2) return null;
    return Math.round((totalBytes - prev.bytes) / elapsedSec);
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
    this._snapshotCache = { data: null, at: 0 };
    this._prevCounters = new Map();
  }

  /**
   * Collect complete, cached (12s) read-only snapshot from UniFi Network Application API:
   * sysinfo, devices (with full port_table, radio_table_stats, vap_table, wan1, uplink),
   * health (www latency/drops, wan throughput), active clients, VLAN networkconf & events.
   */
  async getFullSnapshot({ forceRefresh = false } = {}) {
    if (this.isMock) return null;
    if (!this.controllerUrl || !this.username || !this.password) {
      return { authenticated: false, connectionState: 'UNCONFIGURED', devices: [], clients: [], segments: [], events: [], health: {} };
    }
    const now = Date.now();
    if (!forceRefresh && this._snapshotCache.data && (now - this._snapshotCache.at < 12000)) {
      return this._snapshotCache.data;
    }

    try {
      const base = `/api/s/${this.site}`;
      const [sysRes, devRes, healthRes, staRes, netRes, evRes] = await Promise.all([
        this._queryApi(`${base}/stat/sysinfo`),
        this._queryApi(`${base}/stat/device`),
        this._queryApi(`${base}/stat/health`),
        this._queryApi(`${base}/stat/sta`),
        this._queryApi(`${base}/rest/networkconf`),
        this._queryApi(`${base}/stat/event?_limit=15`)
      ]);

      if (!devRes.ok || !Array.isArray(devRes.data?.data)) {
        return {
          authenticated: false,
          connectionState: this.authStatus === 'AUTH_FAILED' ? 'AUTH_FAILED' : 'DISCONNECTED',
          error: devRes.error || this.lastAuthError || `HTTP ${devRes.status}`,
          devices: [], clients: [], segments: [], events: [], health: {}
        };
      }

      const rawSys = Array.isArray(sysRes.data?.data) ? sysRes.data.data[0] : null;
      const rawDevs = devRes.data.data;
      const rawHealth = Array.isArray(healthRes.data?.data) ? healthRes.data.data : [];
      const rawClients = Array.isArray(staRes.data?.data) ? staRes.data.data : [];
      const rawNets = Array.isArray(netRes.data?.data) ? netRes.data.data : [];
      const rawEvents = Array.isArray(evRes.data?.data) ? evRes.data.data : [];

      const hWww = rawHealth.find(h => h.subsystem === 'www') || {};
      const hWan = rawHealth.find(h => h.subsystem === 'wan') || {};
      const hWlan = rawHealth.find(h => h.subsystem === 'wlan') || {};
      const hLan = rawHealth.find(h => h.subsystem === 'lan') || {};
      const hVpn = rawHealth.find(h => h.subsystem === 'vpn') || {};

      const collectedAt = new Date().toISOString();

      // Normalize active clients first so switch ports & APs & VLANs can reference real clients
      const clients = rawClients.map(c => ({
        mac: c.mac,
        hostname: c.name || c.hostname || c.oui || c.mac,
        ip: c.ip || null,
        isWired: Boolean(c.is_wired),
        network: c.network || null,
        vlan: typeof c.vlan === 'number' ? c.vlan : null,
        swMac: c.sw_mac || null,
        swPort: typeof c.sw_port === 'number' ? c.sw_port : null,
        apMac: c.ap_mac || null,
        essid: c.essid || null,
        radio: c.radio || null,
        channel: c.channel ?? null,
        rssi: typeof c.rssi === 'number' ? c.rssi : null,
        signalDbm: typeof c.signal === 'number' ? c.signal : null,
        txRateKbps: typeof c.tx_rate === 'number' ? c.tx_rate : null,
        rxRateKbps: typeof c.rx_rate === 'number' ? c.rx_rate : null,
        txBytes: c.tx_bytes ?? null,
        rxBytes: c.rx_bytes ?? null,
        uptime: c.uptime ?? null,
        satisfaction: typeof c.satisfaction === 'number' && c.satisfaction >= 0 ? c.satisfaction : null
      }));

      // Normalize all UniFi hardware devices with deep per-role telemetry
      const devices = rawDevs.map(d => {
        const isGateway = d.type === 'ugw' || d.type === 'udm' || d.model?.includes('UGW') || d.model?.includes('USG');
        const isSwitch = d.type === 'usw' || d.model?.includes('US');
        const isAp = d.type === 'uap' || d.model?.includes('U7') || d.model?.includes('UAP') || d.model?.includes('U6');
        const role = isGateway ? 'GATEWAY' : (isSwitch ? 'SWITCH' : (isAp ? 'ACCESS_POINT' : 'DEVICE'));
        const modelDisplay = this._mapModelDisplay(d.model, d.type);

        const cpuRaw = d['system-stats']?.cpu ?? d.cpu;
        const memRaw = d['system-stats']?.mem ?? d.mem;
        const cpuUsagePct = cpuRaw !== undefined && cpuRaw !== null && cpuRaw !== '' ? Math.round(parseFloat(cpuRaw) * 10) / 10 : null;
        const ramUsagePct = memRaw !== undefined && memRaw !== null && memRaw !== '' ? Math.round(parseFloat(memRaw) * 10) / 10 : null;

        let poeWattsUsed = null;
        const ports = Array.isArray(d.port_table) ? d.port_table.map(p => {
          const poeW = p.poe_power != null ? Math.round(parseFloat(p.poe_power) * 100) / 100 : 0;
          const attachedClients = clients.filter(c => c.swMac === d.mac && c.swPort === p.port_idx).map(c => ({ hostname: c.hostname, ip: c.ip, mac: c.mac, vlan: c.vlan, network: c.network }));
          return {
            portIdx: p.port_idx,
            name: p.name || `Port ${p.port_idx}`,
            media: p.media || (p.port_idx > 16 ? 'SFP' : 'GE'),
            up: Boolean(p.up),
            enable: p.enable !== false,
            speedMbps: typeof p.speed === 'number' ? p.speed : null,
            fullDuplex: Boolean(p.full_duplex),
            isUplink: Boolean(p.is_uplink),
            poeCapable: Boolean(p.port_poe || p.poe_caps),
            poeEnable: Boolean(p.poe_enable),
            poePowerW: Number.isFinite(poeW) ? poeW : 0,
            rxBytes: typeof p.rx_bytes === 'number' ? p.rx_bytes : null,
            txBytes: typeof p.tx_bytes === 'number' ? p.tx_bytes : null,
            rxRateBps: typeof p['rx_bytes-r'] === 'number' ? p['rx_bytes-r'] : this._computeDeltaRateBps(`port:${d.mac}:${p.port_idx}:rx`, p.rx_bytes, now),
            txRateBps: typeof p['tx_bytes-r'] === 'number' ? p['tx_bytes-r'] : this._computeDeltaRateBps(`port:${d.mac}:${p.port_idx}:tx`, p.tx_bytes, now),
            rxErrors: (p.rx_errors || 0) + (p.rx_dropped || 0),
            txErrors: (p.tx_errors || 0) + (p.tx_dropped || 0),
            clients: attachedClients
          };
        }) : [];

        if (isSwitch && ports.length > 0) {
          poeWattsUsed = Math.round(ports.reduce((s, p) => s + (p.poePowerW || 0), 0) * 10) / 10;
        }

        const radios = Array.isArray(d.radio_table_stats) ? d.radio_table_stats.map(r => {
          const cfg = (d.radio_table || []).find(rc => rc.radio === r.radio) || {};
          return {
            band: r.radio === 'ng' ? '2.4 GHz' : (r.radio === 'na' ? '5 GHz' : (r.radio === '6e' ? '6 GHz' : r.radio)),
            radio: r.radio,
            channel: r.channel ?? cfg.channel ?? null,
            widthMhz: cfg.ht ?? null,
            txPowerDbm: r.tx_power ?? cfg.tx_power ?? null,
            channelUtilPct: typeof r.cu_total === 'number' ? r.cu_total : null,
            clients: typeof r.num_sta === 'number' ? r.num_sta : 0,
            satisfaction: typeof r.satisfaction === 'number' && r.satisfaction >= 0 ? r.satisfaction : null
          };
        }) : [];

        const ssids = Array.isArray(d.vap_table) ? d.vap_table.map(v => ({
          essid: v.essid,
          band: v.radio === 'ng' ? '2.4 GHz' : (v.radio === 'na' ? '5 GHz' : v.radio),
          channel: v.channel ?? null,
          clients: typeof v.num_sta === 'number' ? v.num_sta : 0,
          txBytes: v.tx_bytes ?? null,
          rxBytes: v.rx_bytes ?? null,
          satisfaction: typeof v.satisfaction === 'number' && v.satisfaction >= 0 ? v.satisfaction : null
        })) : [];

        const wan = d.wan1 ? {
          ip: d.wan1.ip || null,
          up: Boolean(d.wan1.up),
          speedMbps: d.wan1.speed ?? null,
          rxBytesPerSec: typeof d.wan1['rx_bytes-r'] === 'number' ? Math.round(d.wan1['rx_bytes-r']) : null,
          txBytesPerSec: typeof d.wan1['tx_bytes-r'] === 'number' ? Math.round(d.wan1['tx_bytes-r']) : null,
          rxMbps: typeof d.wan1['rx_bytes-r'] === 'number' ? Math.round((d.wan1['rx_bytes-r'] * 8 / 1e6) * 100) / 100 : null,
          txMbps: typeof d.wan1['tx_bytes-r'] === 'number' ? Math.round((d.wan1['tx_bytes-r'] * 8 / 1e6) * 100) / 100 : null
        } : null;

        const uplink = d.uplink ? {
          uplinkMac: d.uplink.uplink_mac || null,
          uplinkRemotePort: d.uplink.uplink_remote_port ?? null,
          speedMbps: d.uplink.speed ?? null,
          type: d.uplink.type || 'wire'
        } : null;

        const apClients = isAp ? clients.filter(c => c.apMac === d.mac) : [];

        return {
          id: d._id || d.mac,
          name: d.name || modelDisplay,
          model: modelDisplay,
          modelCode: d.model,
          firmware: d.version || null,
          role,
          ip: d.ip || null,
          mac: d.mac || null,
          status: d.state === 1 ? 'HEALTHY' : 'DEGRADED',
          authStatus: 'AUTHENTICATED',
          uptime: typeof d.uptime === 'number' ? d.uptime : null,
          cpuUsagePct,
          ramUsagePct,
          hasTemperature: Boolean(d.has_temperature && d.general_temperature != null),
          temperatureC: d.has_temperature && d.general_temperature != null ? d.general_temperature : null,
          portsTotal: ports.length > 0 ? ports.length : (d.num_ports ?? null),
          portsActive: ports.length > 0 ? ports.filter(p => p.up).length : null,
          ports,
          poeWattsUsed,
          poeWattsMax: typeof d.total_max_power === 'number' ? d.total_max_power : (isSwitch ? 150.0 : null),
          clientsConnected: typeof d.num_sta === 'number' ? d.num_sta : null,
          radios,
          ssids,
          apClients,
          wan,
          wanLatencyMs: isGateway && typeof hWww.latency === 'number' ? hWww.latency : null,
          wanDrops: isGateway && typeof hWww.drops === 'number' ? hWww.drops : null,
          wanStatus: isGateway ? (wan?.up !== false && hWan.status === 'ok' ? 'ONLINE' : 'DEGRADED') : null,
          uplink,
          _isDemo: false,
          source: TELEMETRY_SOURCES.LIVE_API,
          updatedAt: collectedAt
        };
      });

      // Normalize REAL VLANs / Network Segments from /rest/networkconf
      const segments = rawNets
        .filter(n => n.purpose !== 'wan')
        .map(n => {
          const vlanId = n.vlan_enabled && n.vlan ? Number(n.vlan) : (n.purpose === 'remote-user-vpn' ? null : 1);
          const subnet = n.ip_subnet || null;
          const gateway = subnet ? subnet.split('/')[0] : null;
          const segClients = clients.filter(c => (c.network && c.network === n.name) || (vlanId != null && c.vlan === vlanId));
          const totalRx = segClients.reduce((s, c) => s + (c.rxBytes || 0), 0);
          const totalTx = segClients.reduce((s, c) => s + (c.txBytes || 0), 0);
          return {
            name: n.name,
            vlanId,
            purpose: n.purpose || 'corporate',
            subnet,
            gateway,
            clientsCount: segClients.length,
            rxBytes: totalRx,
            txBytes: totalTx,
            source: TELEMETRY_SOURCES.LIVE_API,
            updatedAt: collectedAt
          };
        });

      const events = rawEvents.map(e => ({
        id: e._id || `${e.time}-${e.key}`,
        key: e.key,
        subsystem: e.subsystem || 'network',
        message: e.msg || e.key,
        timestamp: e.time ? new Date(e.time).toISOString() : collectedAt
      }));

      const snapshot = {
        authenticated: true,
        connectionState: 'AUTHENTICATED',
        controller: {
          name: rawSys?.name || 'UniFi Network Application',
          version: rawSys?.version || null,
          site: this.site,
          status: 'ONLINE'
        },
        devices,
        clients,
        segments,
        events,
        health: {
          wanStatus: hWan.status === 'ok' ? 'ONLINE' : (hWan.status || 'UNKNOWN'),
          wwwStatus: hWww.status === 'ok' ? 'ONLINE' : (hWww.status || 'UNKNOWN'),
          wanLatencyMs: typeof hWww.latency === 'number' ? hWww.latency : null,
          wanDrops: typeof hWww.drops === 'number' ? hWww.drops : null,
          wanRxBytesPerSec: typeof hWan['rx_bytes-r'] === 'number' ? Math.round(hWan['rx_bytes-r']) : null,
          wanTxBytesPerSec: typeof hWan['tx_bytes-r'] === 'number' ? Math.round(hWan['tx_bytes-r']) : null,
          wanRxMbps: typeof hWan['rx_bytes-r'] === 'number' ? Math.round((hWan['rx_bytes-r'] * 8 / 1e6) * 100) / 100 : null,
          wanTxMbps: typeof hWan['tx_bytes-r'] === 'number' ? Math.round((hWan['tx_bytes-r'] * 8 / 1e6) * 100) / 100 : null,
          wlanClients: typeof hWlan.num_user === 'number' ? hWlan.num_user : clients.filter(c => !c.isWired).length,
          lanClients: typeof hLan.num_user === 'number' ? hLan.num_user : clients.filter(c => c.isWired).length,
          totalClients: clients.length,
          vpnStatus: hVpn.status || 'UNKNOWN'
        },
        source: TELEMETRY_SOURCES.LIVE_API,
        collectedAt
      };

      this._snapshotCache = { data: snapshot, at: now };
      return snapshot;
    } catch (err) {
      return {
        authenticated: false,
        connectionState: 'DISCONNECTED',
        error: err.message,
        devices: [], clients: [], segments: [], events: [], health: {}
      };
    }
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
      const snap = await this.getFullSnapshot();
      if (snap && snap.authenticated && Array.isArray(snap.devices) && snap.devices.length > 0) {
        return snap.devices;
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

    // Dynamic Topology Graph — discover real uplink relations from authenticated UniFi snapshot
    const snap = await this.getFullSnapshot();
    const hasLiveApi = Boolean(snap?.authenticated && Array.isArray(snap.devices) && snap.devices.length > 0);

    if (hasLiveApi) {
      const macToDevice = new Map(snap.devices.map(d => [d.mac, d]));
      const nodes = snap.devices.map(d => ({
        id: d.mac || d.id,
        label: `${d.name} (${d.modelCode || d.model})`,
        friendlyName: d.name,
        model: d.model,
        modelCode: d.modelCode,
        type: d.role === 'ACCESS_POINT' ? 'AP' : d.role,
        ip: d.ip,
        mac: d.mac,
        status: d.status,
        uptime: d.uptime,
        cpuUsagePct: d.cpuUsagePct,
        ramUsagePct: d.ramUsagePct,
        clientsConnected: d.clientsConnected,
        source: TELEMETRY_SOURCES.LIVE_API
      }));

      const links = [];
      for (const d of snap.devices) {
        if (d.uplink?.uplinkMac && macToDevice.has(d.uplink.uplinkMac)) {
          const parent = macToDevice.get(d.uplink.uplinkMac);
          const remotePort = d.uplink.uplinkRemotePort;
          const parentPortObj = remotePort && Array.isArray(parent.ports) ? parent.ports.find(p => p.portIdx === remotePort) : null;
          links.push({
            source: parent.mac || parent.id,
            target: d.mac || d.id,
            port: remotePort ? `Port ${remotePort}${parentPortObj?.poePowerW > 0 ? ` (PoE ${parentPortObj.poePowerW}W)` : ''}` : (d.uplink.type || 'wire'),
            speed: d.uplink.speedMbps ? `${d.uplink.speedMbps >= 1000 ? `${d.uplink.speedMbps / 1000} Gbps` : `${d.uplink.speedMbps} Mbps`}` : null,
            poeWatts: parentPortObj?.poePowerW > 0 ? parentPortObj.poePowerW : null,
            status: d.status,
            provenance: TELEMETRY_SOURCES.LIVE_API
          });
        }
      }

      // Add discovered active named switch ports (e.g. "Servidor Nexux") or wired/wireless client summary nodes
      const sw = snap.devices.find(d => d.role === 'SWITCH');
      if (sw && Array.isArray(sw.ports)) {
        for (const p of sw.ports.filter(pt => pt.up && !pt.isUplink && !links.some(l => l.port.startsWith(`Port ${pt.portIdx}`)))) {
          const clientLabel = p.clients?.[0]?.hostname || (p.name && !/^Port \d+$/i.test(p.name) ? p.name : null);
          if (clientLabel) {
            const leafId = `sw-port-${p.portIdx}`;
            nodes.push({
              id: leafId,
              label: clientLabel,
              type: /nexu|pve|serv/i.test(clientLabel) ? 'HYPERVISOR' : 'CLIENT',
              ip: p.clients?.[0]?.ip || null,
              status: 'HEALTHY',
              source: TELEMETRY_SOURCES.LIVE_API
            });
            links.push({
              source: sw.mac || sw.id,
              target: leafId,
              port: `Port ${p.portIdx}${p.poePowerW > 0 ? ` (PoE ${p.poePowerW}W)` : ''}`,
              speed: p.speedMbps ? `${p.speedMbps >= 1000 ? `${p.speedMbps / 1000} Gbps` : `${p.speedMbps} Mbps`}` : null,
              poeWatts: p.poePowerW > 0 ? p.poePowerW : null,
              status: 'HEALTHY',
              provenance: TELEMETRY_SOURCES.LIVE_API
            });
          }
        }
      }

      return {
        nodes,
        links,
        edges: links,
        _isDemo: false,
        source: TELEMETRY_SOURCES.LIVE_API,
        collectedAt: snap.collectedAt
      };
    }

    const liveDevices = await this.getDevices();
    const liveUsg = liveDevices.find(d => d.role === 'GATEWAY');
    const liveSw = liveDevices.find(d => d.role === 'SWITCH');
    const liveAp = liveDevices.find(d => d.role === 'ACCESS_POINT');
    const inventory = loadInventory();
    const hwList = inventory.data?.physical_hardware || [];
    const usgHw = hwList.find(h => h.id === 'NET-USG-01') || { management_ip: '10.0.9.1' };
    const swHw = hwList.find(h => h.id === 'NET-SW-01') || { management_ip: '10.0.9.2' };
    const apHw = hwList.find(h => h.id === 'NET-AP-01') || { management_ip: '10.0.9.5' };

    const links = [
      { source: 'usg-3p', target: 'us-16-150w', port: 'LAN1', speed: null, status: liveSw?.status || 'HISTORICAL', provenance: TELEMETRY_SOURCES.HISTORICAL },
      { source: 'us-16-150w', target: 'ap-01', port: 'PoE Port', speed: null, status: liveAp?.status || 'HISTORICAL', provenance: TELEMETRY_SOURCES.HISTORICAL }
    ];
    const nodes = [
      { id: 'usg-3p', label: 'USG-3P Gateway', type: 'GATEWAY', ip: liveUsg?.ip || usgHw.management_ip, status: liveUsg?.status || 'UNKNOWN', source: liveUsg?.source || TELEMETRY_SOURCES.HISTORICAL },
      { id: 'us-16-150w', label: 'US-16-150W Switch', type: 'SWITCH', ip: liveSw?.ip || swHw.management_ip || swHw.ip, status: liveSw?.status || 'UNKNOWN', source: liveSw?.source || TELEMETRY_SOURCES.HISTORICAL },
      { id: 'ap-01', label: `AP-01 (${liveAp?.model || 'AC LR'})`, type: 'AP', ip: liveAp?.ip || apHw.management_ip || apHw.ip, status: liveAp?.status || 'UNKNOWN', source: liveAp?.source || TELEMETRY_SOURCES.HISTORICAL }
    ];

    return {
      nodes,
      links,
      edges: links,
      _isDemo: false,
      source: TELEMETRY_SOURCES.HISTORICAL,
      collectedAt: new Date().toISOString()
    };
  }

  /**
   * Return network segments — strictly LIVE_API from /rest/networkconf when authenticated,
   * never marking historical baseline as LIVE_API.
   */
  async getNetworkSegments() {
    if (!this.isMock && this.controllerUrl && this.username && this.password) {
      const snap = await this.getFullSnapshot();
      if (snap?.authenticated && Array.isArray(snap.segments) && snap.segments.length > 0) {
        return snap.segments;
      }
    }

    const baseline = loadBaseline();
    const matrix = baseline.data?.network_matrix;

    if (matrix) {
      return [
        { name: 'Management', vlanId: 1, subnet: matrix.management?.subnet || '10.0.9.0/24', purpose: 'UniFi Network Gear', clientsCount: null, source: TELEMETRY_SOURCES.HISTORICAL },
        { name: 'V_LAB', vlanId: matrix.v_lab?.vlan || 4, subnet: matrix.v_lab?.subnet || '10.0.12.0/24', purpose: 'Hypervisors, VMs, LXCs', clientsCount: null, source: TELEMETRY_SOURCES.HISTORICAL },
        { name: 'V_CFTV', vlanId: matrix.v_cftv?.vlan || 3, subnet: matrix.v_cftv?.subnet || '10.0.10.0/24', purpose: 'IP Cameras (Isolated L3)', clientsCount: null, source: TELEMETRY_SOURCES.HISTORICAL },
        { name: 'V_STUDIO', vlanId: matrix.v_studio?.vlan || 5, subnet: matrix.v_studio?.subnet || '10.0.11.0/24', purpose: 'Studio & Smart Lighting', clientsCount: null, source: TELEMETRY_SOURCES.HISTORICAL },
        { name: 'V_WIFI', vlanId: matrix.v_wifi?.vlan || 2, subnet: matrix.v_wifi?.subnet || '10.0.13.0/24', purpose: 'iPad Kiosk & Personal Devices', clientsCount: null, source: TELEMETRY_SOURCES.HISTORICAL }
      ];
    }

    return [
      { name: 'Management', vlanId: 1, subnet: '10.0.9.0/24', purpose: 'UniFi Network Gear', clientsCount: null, source: TELEMETRY_SOURCES.HISTORICAL },
      { name: 'V_LAB', vlanId: 4, subnet: '10.0.12.0/24', purpose: 'Hypervisors, VMs, LXCs', clientsCount: null, source: TELEMETRY_SOURCES.HISTORICAL },
      { name: 'V_CFTV', vlanId: 3, subnet: '10.0.10.0/24', purpose: 'IP Cameras (Isolated L3)', clientsCount: null, source: TELEMETRY_SOURCES.HISTORICAL },
      { name: 'V_STUDIO', vlanId: 5, subnet: '10.0.11.0/24', purpose: 'Studio & Smart Lighting', clientsCount: null, source: TELEMETRY_SOURCES.HISTORICAL },
      { name: 'V_WIFI', vlanId: 2, subnet: '10.0.13.0/24', purpose: 'iPad Kiosk & Personal Devices', clientsCount: null, source: TELEMETRY_SOURCES.HISTORICAL }
    ];
  }

  /**
   * Return aggregated network metrics strictly without synthetic fallbacks,
   * cleanly separating integration connectionState from individual metric availability.
   */
  async getMetrics() {
    if (this.isMock) {
      return {
        authenticated: true,
        connectionState: 'DEMO',
        gatewayModel: 'UniFi USG-3P',
        gatewayStatus: 'ONLINE',
        gatewayLatencyMs: 1.2,
        wanStatus: 'ONLINE',
        internetLatencyMs: 8.1,
        wanDrops: 0,
        wanRxMbps: 12.4,
        wanTxMbps: 4.2,
        switchPoEUsageWatts: 38.4,
        switchPoEMaxWatts: 150.0,
        switchPortsActive: 9,
        switchPortsTotal: 16,
        apClients: 18,
        totalClients: 18,
        devicesOnline: 3,
        devicesTotal: 3,
        controllerStatus: 'ONLINE',
        controllerVersion: '10.6.101',
        throughput: '1.0 Gbps',
        source: TELEMETRY_SOURCES.DEMO
      };
    }

    const snap = await this.getFullSnapshot();
    if (snap?.authenticated && Array.isArray(snap.devices) && snap.devices.length > 0) {
      const usg = snap.devices.find(d => d.role === 'GATEWAY') || {};
      const sw = snap.devices.find(d => d.role === 'SWITCH') || {};
      const ap = snap.devices.find(d => d.role === 'ACCESS_POINT') || {};
      const devicesOnline = snap.devices.filter(d => d.status === 'HEALTHY').length;

      return {
        authenticated: true,
        connectionState: 'AUTHENTICATED',
        gatewayName: usg.name || null,
        gatewayModel: usg.model || null,
        gatewayStatus: usg.status || 'UNKNOWN',
        gatewayCpuPct: usg.cpuUsagePct ?? null,
        gatewayRamPct: usg.ramUsagePct ?? null,
        wanStatus: snap.health?.wanStatus || usg.wanStatus || 'UNKNOWN',
        internetLatencyMs: snap.health?.wanLatencyMs ?? usg.wanLatencyMs ?? null,
        wanDrops: snap.health?.wanDrops ?? null,
        wanRxMbps: snap.health?.wanRxMbps ?? usg.wan?.rxMbps ?? null,
        wanTxMbps: snap.health?.wanTxMbps ?? usg.wan?.txMbps ?? null,
        switchName: sw.name || null,
        switchPoEUsageWatts: sw.poeWattsUsed ?? null,
        switchPoEMaxWatts: sw.poeWattsMax ?? null,
        switchPortsActive: sw.portsActive ?? null,
        switchPortsTotal: sw.portsTotal ?? null,
        switchTemperatureC: sw.temperatureC ?? null,
        apName: ap.name || null,
        apModel: ap.model || null,
        apModelCode: ap.modelCode || null,
        apClients: ap.clientsConnected ?? snap.health?.wlanClients ?? null,
        wlanClients: snap.health?.wlanClients ?? null,
        lanClients: snap.health?.lanClients ?? null,
        totalClients: snap.health?.totalClients ?? snap.clients?.length ?? null,
        devicesOnline,
        devicesTotal: snap.devices.length,
        controllerStatus: snap.controller?.status || 'ONLINE',
        controllerVersion: snap.controller?.version || null,
        controllerName: snap.controller?.name || null,
        vpnStatus: snap.health?.vpnStatus || null,
        throughput: usg.wan?.speedMbps ? `${usg.wan.speedMbps >= 1000 ? `${usg.wan.speedMbps / 1000} Gbps` : `${usg.wan.speedMbps} Mbps`}` : null,
        events: snap.events || [],
        source: TELEMETRY_SOURCES.LIVE_API,
        collectedAt: snap.collectedAt
      };
    }

    const devices = await this.getDevices();
    const usg = devices.find(d => d.role === 'GATEWAY' || d.model === 'USG-3P') || {};
    const sw = devices.find(d => d.role === 'SWITCH' || d.model === 'US-16-150W') || {};
    const ap = devices.find(d => d.role === 'ACCESS_POINT') || {};
    const ctrl = devices.find(d => d.role === 'CONTROLLER') || {};

    return {
      authenticated: false,
      connectionState: (this.controllerUrl && this.username) ? 'AUTH_FAILED' : 'UNCONFIGURED',
      gatewayModel: usg.model || null,
      gatewayStatus: usg.status || 'UNKNOWN',
      gatewayLatencyMs: usg.latencyMs ?? null,
      wanStatus: usg.wanStatus || 'UNKNOWN',
      internetLatencyMs: usg.wanLatencyMs ?? null,
      wanDrops: null,
      wanRxMbps: null,
      wanTxMbps: null,
      switchPoEUsageWatts: null,
      switchPoEMaxWatts: sw.poeWattsMax ?? null,
      switchPortsActive: null,
      switchPortsTotal: sw.portsTotal ?? null,
      apModel: ap.model || null,
      apClients: null,
      totalClients: null,
      devicesOnline: devices.filter(d => d.status === 'HEALTHY').length,
      devicesTotal: devices.length,
      controllerStatus: ctrl.status || 'UNKNOWN',
      controllerVersion: ctrl.version || null,
      throughput: null,
      events: [],
      source: TELEMETRY_SOURCES.LIVE_PROBE,
      collectedAt: new Date().toISOString()
    };
  }
}
