/**
 * NEXUS — Proxmox VE Multi-Instance Integration Adapter
 * Supports authentic Proxmox VE API v2 across independent nodes (PVE 8.x & 9.x)
 * with authenticated GET /nodes hostname discovery, strict separation between internal ID,
 * visual alias (e.g. pve-v1), and real Proxmox hostname (e.g. v1), pre-flight TLS pinning,
 * controlled discovery cache, and zero synthetic/historical fallbacks on authenticated API calls.
 */
import https from 'node:https';
import http from 'node:http';
import tls from 'node:tls';
import { TELEMETRY_SOURCES } from '../../../packages/contracts/src/index.js';
import { loadBaseline, loadInventory, loadBackups, probeTcpPort } from '../../infra-reborn/src/index.js';

/**
 * Execute HTTPS/HTTP JSON request with pre-flight TLS pinning and strict timeout
 */
function requestJson(urlStr, options = {}) {
  return new Promise((resolve) => {
    try {
      const url = new URL(urlStr);
      const isHttps = url.protocol === 'https:';
      const isLoopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '::1';
      const isStrictProd = process.env.NODE_ENV === 'production';

      // Reject insecure HTTP for authenticated integrations (allow loopback test servers only outside NODE_ENV=production)
      if (!isHttps && !(options.allowInsecureHttp || (isLoopback && !isStrictProd))) {
        return resolve({
          ok: false,
          status: 400,
          statusText: 'Insecure Protocol Rejected',
          error: 'INSECURE_HTTP_REJECTED: HTTPS is required for authenticated Proxmox API connections'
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

      // Pre-flight TLS Pinning: validate certificate BEFORE transmitting any headers or credentials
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
          status: isFpMismatch ? 495 : 503,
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

function classifyApiError(apiRes) {
  if (!apiRes) return 'UNAVAILABLE';
  if (apiRes.status === 401) return 'AUTH_FAILED';
  if (apiRes.status === 403) return 'FORBIDDEN';
  if (apiRes.status === 404) return 'NOT_FOUND';
  if (apiRes.status === 408 || apiRes.error === 'TIMEOUT') return 'TIMEOUT';
  if (apiRes.status === 495) return 'TLS_MISMATCH';
  if (apiRes.status === 503) return 'NETWORK_ERROR';
  return 'API_ERROR';
}

export class ProxmoxAdapter {
  constructor({
    nodes = null,
    host = null,
    token = null,
    tokenId = null,
    tokenSecret = null,
    pinnedFingerprint = process.env.PROXMOX_FINGERPRINT || null,
    isMock = false,
    timeoutMs = 4000,
    discoveryCacheTtlMs = 5 * 60 * 1000,
    allowInsecureTls = false
  } = {}) {
    this.isMock = isMock;
    this.timeoutMs = timeoutMs;
    this.discoveryCacheTtlMs = discoveryCacheTtlMs;
    this.allowInsecureTls = allowInsecureTls;
    this.pinnedFingerprint = pinnedFingerprint;
    this._discoveryCache = new Map(); // cacheKey -> { realNode, nodeSummary, discoveredAt }

    if (Array.isArray(nodes) && nodes.length > 0) {
      this.nodes = nodes.map(n => this._normalizeNodeConfig(n));
    } else if (process.env.PROXMOX_NODES) {
      try {
        const parsed = JSON.parse(process.env.PROXMOX_NODES);
        this.nodes = Array.isArray(parsed)
          ? parsed.map(n => this._normalizeNodeConfig(n))
          : [];
      } catch {
        this.nodes = [];
      }
    } else if (host) {
      const [tId, tSecret] = (token || '').includes('=')
        ? token.split('=')
        : [tokenId || process.env.PROXMOX_TOKEN_ID || '', tokenSecret || process.env.PROXMOX_TOKEN_SECRET || token || ''];
      this.nodes = [
        this._normalizeNodeConfig({
          id: 'node-pve-v1',
          name: 'pve-v1',
          alias: 'pve-v1',
          baseUrl: host.replace(/\/+$/, ''),
          tokenId: tId,
          tokenSecret: tSecret,
          pinnedFingerprint: this.pinnedFingerprint
        })
      ];
    } else {
      this.nodes = [];
    }
  }

  _normalizeNodeConfig(n) {
    const alias = n.alias || n.name || n.realNode || 'pve-node';
    return {
      ...n,
      id: n.id || `node-${alias}`,
      name: n.name || alias,
      alias,
      realNode: n.realNode || null,
      pinnedFingerprint: n.pinnedFingerprint || this.pinnedFingerprint
    };
  }

  /**
   * Dynamically register or update hypervisor nodes from Config Studio / PostgreSQL
   */
  updateNodes(nodes = []) {
    if (!Array.isArray(nodes)) return;
    this.nodes = nodes.map(n => this._normalizeNodeConfig(n));
    this._discoveryCache.clear();
  }

  /**
   * Build clean Proxmox API v2 URL
   */
  _buildApiUrl(baseUrl, endpoint) {
    const cleanBase = baseUrl.replace(/\/+$/, '').replace(/\/api2\/json$/, '');
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    return `${cleanBase}/api2/json${cleanEndpoint}`;
  }

  /**
   * Execute authenticated GET against a specific Proxmox node API
   */
  async _queryNodeApi(nodeConfig, endpoint) {
    if (!nodeConfig?.baseUrl || !nodeConfig?.tokenId || !nodeConfig?.tokenSecret) {
      return { ok: false, status: 401, error: 'MISSING_CREDENTIALS' };
    }

    const url = this._buildApiUrl(nodeConfig.baseUrl, endpoint);
    const rejectUnauthorized = nodeConfig.rejectUnauthorized ?? !this.allowInsecureTls;
    const pinnedFingerprint = nodeConfig.pinnedFingerprint || this.pinnedFingerprint;

    return requestJson(url, {
      method: 'GET',
      headers: {
        'Authorization': `PVEAPIToken=${nodeConfig.tokenId}=${nodeConfig.tokenSecret}`,
        'Accept': 'application/json'
      },
      timeoutMs: this.timeoutMs,
      rejectUnauthorized,
      pinnedFingerprint
    });
  }

  /**
   * Strictly resolve configured node entry without falling back to an unrelated host
   */
  _findConfiguredNode(identifier, targetIp = null) {
    if (!identifier && !targetIp) return null;
    const key = String(identifier || '').toLowerCase();

    // Pass 1: exact identity match (id, name, alias, realNode) — never stolen by shared IP/loopback
    const byIdentity = this.nodes.find(n => {
      if (n.id && n.id.toLowerCase() === key) return true;
      if (n.name && n.name.toLowerCase() === key) return true;
      if (n.alias && n.alias.toLowerCase() === key) return true;
      if (n.realNode && n.realNode.toLowerCase() === key) return true;
      if (key === 'pve-v1' && (n.name === 'v1' || n.realNode === 'v1')) return true;
      if (key === 'v1' && (n.name === 'pve-v1' || n.alias === 'pve-v1')) return true;
      if (key === 'pve-01' && (n.name === 'pve01' || n.realNode === 'pve01')) return true;
      if (key === 'pve01' && (n.name === 'pve-01' || n.alias === 'pve-01')) return true;
      return false;
    });
    if (byIdentity) return byIdentity;

    // Pass 2: non-loopback IP match only when identity match was absent
    if (targetIp && targetIp !== '127.0.0.1' && targetIp !== 'localhost' && targetIp !== '::1') {
      return this.nodes.find(n => {
        if (!n.baseUrl) return false;
        try { return new URL(n.baseUrl).hostname === targetIp; } catch { return false; }
      }) || null;
    }
    return null;
  }

  /**
   * Authenticated real hostname discovery via GET /nodes with controlled TTL cache.
   * Never guesses visual aliases (like pve-v1) against /nodes/{alias}/status before consulting GET /nodes.
   */
  async _discoverRealNode(configuredNode, aliasName, targetHost, { forceRefresh = false } = {}) {
    const cacheKey = configuredNode.id || configuredNode.baseUrl || aliasName;
    const now = Date.now();
    const cached = this._discoveryCache.get(cacheKey);
    if (!forceRefresh && cached && (now - cached.discoveredAt) < this.discoveryCacheTtlMs) {
      return { ok: true, realNode: cached.realNode, nodeSummary: cached.nodeSummary, fromCache: true };
    }

    const clusterRes = await this._queryNodeApi(configuredNode, '/nodes');
    if (!clusterRes.ok) {
      return { ok: false, apiResult: clusterRes };
    }

    const nodesList = Array.isArray(clusterRes.data?.data) ? clusterRes.data.data : [];
    if (nodesList.length === 0) {
      return {
        ok: false,
        apiResult: { ok: false, status: 404, statusText: 'Empty /nodes list', error: 'NO_NODES_RETURNED' }
      };
    }

    // Match the real Proxmox node belonging to this standalone host / alias
    const normAlias = String(aliasName || '').toLowerCase();
    const normAliasCompact = normAlias.replace(/^pve-?/, '');
    const matched =
      nodesList.find(n => n.node && n.node.toLowerCase() === normAlias) ||
      nodesList.find(n => configuredNode.realNode && n.node === configuredNode.realNode) ||
      nodesList.find(n => targetHost && n.ip === targetHost) ||
      nodesList.find(n => n.node && n.node.toLowerCase() === normAliasCompact) ||
      nodesList.find(n => n.node && n.node.toLowerCase().replace(/^pve-?/, '') === normAliasCompact) ||
      (nodesList.length === 1 ? nodesList[0] : null);

    if (!matched?.node) {
      return {
        ok: false,
        apiResult: {
          ok: false,
          status: 404,
          statusText: `Node alias '${aliasName}' not matched in /nodes`,
          error: 'NODE_ALIAS_UNRESOLVED'
        }
      };
    }

    configuredNode.realNode = matched.node;
    this._discoveryCache.set(cacheKey, {
      realNode: matched.node,
      nodeSummary: matched,
      discoveredAt: now
    });

    return { ok: true, realNode: matched.node, nodeSummary: matched, fromCache: false };
  }

  /**
   * Public authenticated node discovery & effective read-only (PVEAuditor) verification.
   * Used by Integration Studio / Core API to validate TLS pinning, real hostname resolution via GET /nodes,
   * and read-only access to /nodes/{realNode}/status + /nodes/{realNode}/qemu.
   */
  async discoverNode(nodeConfig, { forceRefresh = true } = {}) {
    const normalized = this._normalizeNodeConfig(nodeConfig || {});
    if (!normalized.baseUrl || !normalized.tokenId || !normalized.tokenSecret) {
      return {
        ok: false,
        status: 401,
        errorType: 'MISSING_CREDENTIALS',
        authVerified: false,
        readOnlyVerified: false,
        tlsVerified: false,
        error: 'Proxmox node discovery requires baseUrl, tokenId, and tokenSecret'
      };
    }

    const disc = await this._discoverRealNode(normalized, normalized.alias, null, { forceRefresh });
    if (!disc.ok) {
      const apiRes = disc.apiResult || {};
      const errorType = classifyApiError(apiRes);
      return {
        ok: false,
        status: apiRes.status || 503,
        errorType,
        authVerified: false,
        readOnlyVerified: false,
        tlsVerified: errorType !== 'TLS_MISMATCH',
        error: apiRes.error || apiRes.statusText || `Proxmox GET /nodes failed (${errorType})`
      };
    }

    const realNode = disc.realNode;
    // Verify effective PVEAuditor read-only permissions on discovered real hostname
    const [statusRes, qemuRes] = await Promise.all([
      this._queryNodeApi(normalized, `/nodes/${encodeURIComponent(realNode)}/status`),
      this._queryNodeApi(normalized, `/nodes/${encodeURIComponent(realNode)}/qemu`)
    ]);

    if (!statusRes.ok) {
      const errorType = classifyApiError(statusRes);
      return {
        ok: false,
        realNode,
        status: statusRes.status || 403,
        errorType,
        authVerified: true,
        readOnlyVerified: false,
        tlsVerified: errorType !== 'TLS_MISMATCH',
        error: `Discovered '${realNode}' via /nodes, but GET /nodes/${realNode}/status failed (${statusRes.status}: ${statusRes.error || statusRes.statusText || errorType}). Ensure PVEAuditor role is granted to both user and token.`
      };
    }

    const statusData = statusRes.data?.data || {};
    const qemus = qemuRes.ok && Array.isArray(qemuRes.data?.data) ? qemuRes.data.data : [];

    return {
      ok: true,
      realNode,
      status: 200,
      authVerified: true,
      readOnlyVerified: Boolean(statusRes.ok && qemuRes.ok),
      tlsVerified: true,
      pveVersion: statusData.pveversion || null,
      cpu: statusData.cpu ?? disc.nodeSummary?.cpu ?? null,
      mem: statusData.memory?.used ?? disc.nodeSummary?.mem ?? null,
      maxmem: statusData.memory?.total ?? disc.nodeSummary?.maxmem ?? null,
      uptime: statusData.uptime ?? disc.nodeSummary?.uptime ?? null,
      workloadCount: qemus.length
    };
  }

  /**
   * Query all Proxmox hypervisor nodes (deduplicated, preserving independent host isolation)
   */
  async getNodes() {
    if (this.isMock) {
      return [
        {
          id: 'node-pve-v1',
          node: 'pve-v1',
          realNode: 'v1',
          alias: 'pve-v1',
          ip: '10.0.12.10',
          status: 'online',
          authStatus: 'AUTHENTICATED',
          cpu: 0.18,
          maxcpu: 12,
          mem: 14604926976,
          maxmem: 16133980160,
          swap: { used: 134217728, total: 8589934592 },
          uptime: 3024000,
          latencyMs: 1.8,
          hardware: {
            manufacturer: 'Positivo Tecnologia SA',
            model: 'Positivo Master C6300',
            motherboard: 'POS-RIH470EM',
            cpuModel: 'Intel Core i5-10400T CPU @ 2.00GHz (6C/12T)',
            ramSlots: '1/2 populated (16GB single stick)',
            upgradePlanned: 'Add 1x 16GB DDR4-2667 to enable Dual-Channel 32GB'
          },
          storage: { primaryPool: 'rpool/data', pools: ['local', 'local-zfs'] },
          snapshots: [],
          _isDemo: true,
          source: TELEMETRY_SOURCES.DEMO,
          updatedAt: new Date().toISOString()
        },
        {
          id: 'node-pve-01',
          node: 'pve01',
          alias: 'pve-01',
          ip: '10.0.12.18',
          status: 'online',
          authStatus: 'AUTHENTICATED',
          cpu: 0.12,
          maxcpu: 4,
          mem: 8589934592,
          maxmem: 17179869184,
          swap: { used: 0, total: 8589934592 },
          uptime: 1814400,
          latencyMs: 2.1,
          hardware: {
            model: 'Homelab SFF Host',
            cpuModel: 'Intel Core i5-4570 @ 3.20GHz (4C/4T)',
            ramInstalled: '16 GB DDR3',
            storage: 'SSD local LVM-thin'
          },
          storage: { primaryPool: 'local-lvm', pools: ['local', 'local-lvm'] },
          snapshots: [],
          _isDemo: true,
          source: TELEMETRY_SOURCES.DEMO,
          updatedAt: new Date().toISOString()
        }
      ];
    }

    const baseline = loadBaseline();
    const inventory = loadInventory();
    const backups = loadBackups();

    const baselineNodes = baseline.data?.nodes || [
      { id: 'node-pve-v1', name: 'pve-v1', role: 'Hypervisor Proxmox VE 8.x' },
      { id: 'node-pve-01', name: 'pve-01', role: 'Homelab Proxmox VE 8.x' }
    ];

    // Deduplicated merge of baseline hosts + dynamically configured nodes (e.g. pve-03)
    const allTargetNodes = [...baselineNodes];
    for (const cn of this.nodes) {
      let hostIp = null;
      try { hostIp = cn.baseUrl ? new URL(cn.baseUrl).hostname : null; } catch {}

      const alreadyIncluded = allTargetNodes.some(bn =>
        bn.id === cn.id ||
        bn.name === cn.name ||
        bn.name === cn.alias ||
        (cn.realNode && bn.name === cn.realNode) ||
        (bn.ip && hostIp && bn.ip === hostIp)
      );
      if (!alreadyIncluded) {
        allTargetNodes.push({
          id: cn.id || `node-${cn.alias || cn.name}`,
          name: cn.alias || cn.name || cn.realNode || 'pve-node',
          role: cn.role || 'Hypervisor Proxmox VE',
          ip: hostIp
        });
      }
    }

    const results = [];

    for (const bNode of allTargetNodes) {
      const aliasName = bNode.name;
      const invMatch = inventory.data?.physical_hardware?.find(h =>
        h.id === (bNode.id === 'node-pve-v1' ? 'PHYS-01' : 'PHYS-02') ||
        h.hostname?.includes(aliasName)
      );

      // Strictly find credentials for THIS host (never fall back to a different host!)
      const configuredNode = this._findConfiguredNode(aliasName, bNode.ip) ||
        this._findConfiguredNode(bNode.id, bNode.ip);

      let targetHost = bNode.ip || null;
      let targetPort = 8006;
      if (configuredNode?.baseUrl) {
        try {
          const parsedUrl = new URL(configuredNode.baseUrl);
          targetHost = parsedUrl.hostname;
          targetPort = parseInt(parsedUrl.port, 10) || (parsedUrl.protocol === 'https:' ? 8006 : 80);
        } catch {}
      }

      // 1. Live TCP reachability probe
      let liveProbe = { open: false, latencyMs: null, status: 'UNKNOWN' };
      if (targetHost) {
        liveProbe = await probeTcpPort(targetHost, targetPort, 1500);
      }

      // Historical hardware specifications (strictly tagged HISTORICAL)
      const hardwareSpec = {
        manufacturer: bNode.hardware?.manufacturer || invMatch?.hardware_specs?.manufacturer || 'Unknown',
        model: bNode.hardware?.model || invMatch?.hardware_specs?.model || aliasName,
        motherboard: bNode.hardware?.motherboard || invMatch?.hardware_specs?.motherboard || null,
        cpuModel: bNode.hardware?.cpu || invMatch?.hardware_specs?.cpu || null,
        ramInstalledMb: bNode.hardware?.ram_installed_mb || 16384,
        ramSlots: bNode.hardware?.ram_slots_populated
          ? `${bNode.hardware.ram_slots_populated}/${bNode.hardware.ram_slots_total} populated (${bNode.hardware.ram_slot_1 || '16GB'})`
          : null,
        dualChannelActive: bNode.hardware?.dual_channel_active ?? false,
        upgradePlanned: bNode.hardware?.upgrade_planned || null,
        source: TELEMETRY_SOURCES.HISTORICAL
      };

      // 2. If host has API credentials, discover real hostname via GET /nodes FIRST, then query /nodes/{realNode}/status & /storage
      let apiResult = null;
      let discoveredNodeName = null;
      let discoveredSummary = null;
      let liveStoragePools = null;

      if (configuredNode && configuredNode.tokenId && configuredNode.tokenSecret) {
        let discovery = await this._discoverRealNode(configuredNode, aliasName, targetHost);

        if (discovery.ok) {
          discoveredNodeName = discovery.realNode;
          discoveredSummary = discovery.nodeSummary;

          // Query detailed status using the REAL discovered hostname (never the visual alias)
          apiResult = await this._queryNodeApi(configuredNode, `/nodes/${encodeURIComponent(discoveredNodeName)}/status`);

          // If a cached hostname failed with HTTP 404 or 500 (e.g. hostname lookup failed), refresh discovery once
          if (!apiResult.ok && discovery.fromCache && (apiResult.status === 404 || apiResult.status === 500)) {
            discovery = await this._discoverRealNode(configuredNode, aliasName, targetHost, { forceRefresh: true });
            if (discovery.ok) {
              discoveredNodeName = discovery.realNode;
              discoveredSummary = discovery.nodeSummary;
              apiResult = await this._queryNodeApi(configuredNode, `/nodes/${encodeURIComponent(discoveredNodeName)}/status`);
            } else {
              apiResult = discovery.apiResult;
            }
          }

          // If /status succeeded, also fetch real storage pools from /nodes/{realNode}/storage
          if (apiResult.ok && apiResult.data?.data) {
            const storageRes = await this._queryNodeApi(configuredNode, `/nodes/${encodeURIComponent(discoveredNodeName)}/storage`);
            if (storageRes.ok && Array.isArray(storageRes.data?.data)) {
              liveStoragePools = storageRes.data.data.map(s => ({
                storage: s.storage,
                type: s.type,
                content: s.content || null,
                totalBytes: typeof s.total === 'number' ? s.total : null,
                usedBytes: typeof s.used === 'number' ? s.used : null,
                availBytes: typeof s.avail === 'number' ? s.avail : null,
                active: Boolean(s.active),
                source: TELEMETRY_SOURCES.LIVE_API
              }));
            }
          } else if (!apiResult.ok && discoveredSummary && discoveredSummary.status === 'online' && apiResult.status !== 401 && apiResult.status !== 403 && apiResult.status !== 495) {
            // /nodes returned authentic node metrics even if /status was restricted/unavailable
            apiResult = { ok: true, status: 200, data: { data: discoveredSummary } };
          }
        } else {
          apiResult = discovery.apiResult;
        }
      }

      // Case A: Authenticated Live API Response
      if (apiResult && apiResult.ok && apiResult.data?.data) {
        let liveData = apiResult.data.data;
        if (Array.isArray(liveData)) {
          liveData = liveData.find(n => n.node === discoveredNodeName) || liveData[0] || {};
        }

        const effectiveRealNode = discoveredNodeName || liveData.node || aliasName;
        const cpuFraction = typeof liveData.cpu === 'number' ? liveData.cpu : (typeof discoveredSummary?.cpu === 'number' ? discoveredSummary.cpu : null);
        const memUsed = liveData.memory?.used ?? liveData.mem ?? discoveredSummary?.mem ?? null;
        const memTotal = liveData.memory?.total ?? liveData.maxmem ?? discoveredSummary?.maxmem ?? null;
        const swapUsed = liveData.swap?.used ?? null;
        const swapTotal = liveData.swap?.total ?? null;
        const uptimeSec = typeof liveData.uptime === 'number' ? liveData.uptime : (typeof discoveredSummary?.uptime === 'number' ? discoveredSummary.uptime : null);
        const maxCpu = liveData.cpuinfo?.cpus ?? liveData.maxcpu ?? discoveredSummary?.maxcpu ?? null;

        const primaryPool = liveStoragePools?.find(p => p.active && (p.storage === 'local-zfs' || p.storage === 'local-lvm' || p.storage === 'local')) || liveStoragePools?.[0] || null;

        results.push({
          id: bNode.id,
          node: effectiveRealNode,
          realNode: effectiveRealNode,
          alias: aliasName,
          role: bNode.role || 'Hypervisor Proxmox VE',
          ip: targetHost,
          status: liveData.status || discoveredSummary?.status || 'online',
          authStatus: 'AUTHENTICATED',
          pveVersion: liveData.pveversion || null,
          kernelVersion: liveData.kversion || null,
          latencyMs: liveProbe.latencyMs,
          probePort: targetPort,
          cpu: cpuFraction,
          maxcpu: maxCpu,
          mem: memUsed,
          maxmem: memTotal,
          swap: (swapUsed !== null || swapTotal !== null) ? { used: swapUsed, total: swapTotal } : null,
          uptime: uptimeSec,
          hardware: {
            ...hardwareSpec,
            cpuModel: liveData.cpuinfo?.model || hardwareSpec.cpuModel
          },
          storage: primaryPool
            ? {
                primaryPool: primaryPool.storage,
                type: primaryPool.type,
                health: primaryPool.active ? 'ONLINE' : 'INACTIVE',
                pools: liveStoragePools,
                source: TELEMETRY_SOURCES.LIVE_API
              }
            : {
                primaryPool: null,
                type: null,
                health: 'UNAVAILABLE',
                pools: [],
                source: TELEMETRY_SOURCES.UNAVAILABLE
              },
          snapshots: [],
          backups: backups.data || [],
          _isDemo: false,
          source: TELEMETRY_SOURCES.LIVE_API,
          updatedAt: new Date().toISOString()
        });
        continue;
      }

      // Case B: Unauthenticated or API Error while Port Open (Live Probe only — ZERO fabricated metrics)
      if (liveProbe.open) {
        const hasCreds = Boolean(configuredNode?.tokenId && configuredNode?.tokenSecret);
        const errClass = hasCreds ? classifyApiError(apiResult) : 'UNCONFIGURED';
        const isApiFailure = hasCreds && apiResult && !apiResult.ok;

        results.push({
          id: bNode.id,
          node: aliasName,
          realNode: null,
          alias: aliasName,
          role: bNode.role || 'Hypervisor Proxmox VE',
          ip: targetHost,
          status: isApiFailure ? 'DEGRADED' : 'online',
          authStatus: errClass,
          authNote: isApiFailure
            ? `Proxmox VE API error (${errClass}, HTTP ${apiResult.status || 500}): ${apiResult.error || apiResult.statusText || 'API failure'}`
            : 'Proxmox VE API credentials not configured; reporting reachability via live TCP probe',
          latencyMs: liveProbe.latencyMs,
          probePort: targetPort,
          cpu: null,
          maxcpu: null,
          mem: null,
          maxmem: null,
          swap: null,
          uptime: null,
          hardware: hardwareSpec,
          storage: {
            primaryPool: null,
            type: null,
            health: 'UNAVAILABLE',
            pools: [],
            source: TELEMETRY_SOURCES.UNAVAILABLE
          },
          snapshots: [],
          backups: backups.data || [],
          _isDemo: false,
          source: TELEMETRY_SOURCES.LIVE_PROBE,
          updatedAt: new Date().toISOString()
        });
        continue;
      }

      // Case C: Unreachable / Disconnected
      results.push({
        id: bNode.id,
        node: aliasName,
        realNode: null,
        alias: aliasName,
        role: bNode.role || 'Hypervisor Proxmox VE',
        ip: targetHost,
        status: 'DISCONNECTED',
        authStatus: apiResult ? classifyApiError(apiResult) : 'UNAVAILABLE',
        latencyMs: null,
        probePort: targetPort,
        cpu: null,
        maxcpu: null,
        mem: null,
        maxmem: null,
        swap: null,
        uptime: null,
        hardware: hardwareSpec,
        storage: {
          primaryPool: null,
          type: null,
          health: 'UNREACHABLE',
          pools: [],
          source: TELEMETRY_SOURCES.UNAVAILABLE
        },
        snapshots: [],
        backups: backups.data || [],
        _isDemo: false,
        source: TELEMETRY_SOURCES.UNAVAILABLE,
        updatedAt: new Date().toISOString()
      });
    }

    return results;
  }

  /**
   * Query workloads (VMs and LXCs) for a specific node using its real discovered hostname.
   * When authenticated API calls succeed, returns the real inventory (even if empty — zero historical fallback).
   */
  async getWorkloads(nodeName) {
    if (this.isMock) {
      if (nodeName === 'pve-v1' || nodeName === 'v1') {
        return [
          {
            vmid: 101,
            name: 'roboledpartner.com.br',
            type: 'qemu',
            status: 'running',
            liveStatus: 'HEALTHY',
            cpus: 4,
            maxmem: 19964887040,
            mem: 13100000000,
            ip: '10.0.12.7',
            os: 'Ubuntu 22.04 LTS',
            _isDemo: true,
            source: TELEMETRY_SOURCES.DEMO
          },
          {
            vmid: 103,
            name: 'ubuntu (UniFi Controller)',
            type: 'lxc',
            status: 'running',
            liveStatus: 'HEALTHY',
            cpus: 2,
            maxmem: 2147483648,
            mem: 1288490188,
            ip: '10.0.12.49',
            os: 'Ubuntu 24.04 LTS',
            _isDemo: true,
            source: TELEMETRY_SOURCES.DEMO
          }
        ];
      }
      return [
        {
          vmid: 101,
          name: 'erp-estetica (Bruno Wash)',
          type: 'qemu',
          status: 'running',
          liveStatus: 'HEALTHY',
          cpus: 4,
          maxmem: 8589934592,
          mem: 5120000000,
          ip: '10.0.12.52',
          os: 'Ubuntu 26.04 LTS',
          _isDemo: true,
          source: TELEMETRY_SOURCES.DEMO
        }
      ];
    }

    const configuredNode = this._findConfiguredNode(nodeName);

    // Authenticated LIVE_API collection
    if (configuredNode && configuredNode.tokenId && configuredNode.tokenSecret) {
      let targetHost = null;
      try { targetHost = new URL(configuredNode.baseUrl).hostname; } catch {}

      const discovery = await this._discoverRealNode(configuredNode, configuredNode.alias || nodeName, targetHost);
      if (!discovery.ok) {
        return [];
      }
      const actualNode = discovery.realNode;

      try {
        const [qemuRes, lxcRes] = await Promise.all([
          this._queryNodeApi(configuredNode, `/nodes/${encodeURIComponent(actualNode)}/qemu`),
          this._queryNodeApi(configuredNode, `/nodes/${encodeURIComponent(actualNode)}/lxc`)
        ]);

        const workloads = [];
        if (qemuRes.ok && Array.isArray(qemuRes.data?.data)) {
          for (const vm of qemuRes.data.data) {
            workloads.push({
              vmid: vm.vmid,
              name: vm.name,
              type: 'qemu',
              status: vm.status,
              liveStatus: vm.status === 'running' ? 'HEALTHY' : 'STOPPED',
              cpus: vm.cpus ?? vm.maxcpu ?? null,
              cpu: typeof vm.cpu === 'number' ? vm.cpu : null,
              maxmem: vm.maxmem ?? null,
              mem: vm.mem ?? null,
              uptime: vm.uptime ?? null,
              _isDemo: false,
              source: TELEMETRY_SOURCES.LIVE_API
            });
          }
        }

        if (lxcRes.ok && Array.isArray(lxcRes.data?.data)) {
          for (const ct of lxcRes.data.data) {
            workloads.push({
              vmid: ct.vmid,
              name: ct.name,
              type: 'lxc',
              status: ct.status,
              liveStatus: ct.status === 'running' ? 'HEALTHY' : 'STOPPED',
              cpus: ct.cpus ?? ct.maxcpu ?? null,
              cpu: typeof ct.cpu === 'number' ? ct.cpu : null,
              maxmem: ct.maxmem ?? null,
              mem: ct.mem ?? null,
              uptime: ct.uptime ?? null,
              _isDemo: false,
              source: TELEMETRY_SOURCES.LIVE_API
            });
          }
        }

        // Strict integrity: if authenticated API succeeded, return exact inventory (even if empty — ZERO historical fallback!)
        if (qemuRes.ok || lxcRes.ok) {
          return workloads;
        }
        return [];
      } catch {
        return [];
      }
    }

    // Unauthenticated host: never pretend historical baseline workloads are active LIVE workloads
    return [];
  }

  /**
   * Query storage pools for a specific node using its real discovered hostname
   */
  async getStorage(nodeName) {
    const configuredNode = this._findConfiguredNode(nodeName);
    if (!configuredNode || !configuredNode.tokenId || !configuredNode.tokenSecret) {
      return [];
    }

    let targetHost = null;
    try { targetHost = new URL(configuredNode.baseUrl).hostname; } catch {}

    const discovery = await this._discoverRealNode(configuredNode, configuredNode.alias || nodeName, targetHost);
    if (!discovery.ok) return [];

    const res = await this._queryNodeApi(configuredNode, `/nodes/${encodeURIComponent(discovery.realNode)}/storage`);
    if (res.ok && Array.isArray(res.data?.data)) {
      return res.data.data.map(s => ({
        storage: s.storage,
        type: s.type,
        content: s.content || null,
        totalBytes: typeof s.total === 'number' ? s.total : null,
        usedBytes: typeof s.used === 'number' ? s.used : null,
        availBytes: typeof s.avail === 'number' ? s.avail : null,
        active: Boolean(s.active),
        source: TELEMETRY_SOURCES.LIVE_API
      }));
    }
    return [];
  }

  /**
   * Query authentic snapshots for a specific workload (VM or LXC)
   */
  async getSnapshots(nodeName, vmid, type = 'qemu') {
    const configuredNode = this._findConfiguredNode(nodeName);
    if (!configuredNode || !configuredNode.tokenId || !configuredNode.tokenSecret) {
      return [];
    }

    let targetHost = null;
    try { targetHost = new URL(configuredNode.baseUrl).hostname; } catch {}

    const discovery = await this._discoverRealNode(configuredNode, configuredNode.alias || nodeName, targetHost);
    if (!discovery.ok) return [];

    const res = await this._queryNodeApi(configuredNode, `/nodes/${encodeURIComponent(discovery.realNode)}/${type}/${vmid}/snapshot`);
    if (res.ok && Array.isArray(res.data?.data)) {
      return res.data.data.map(s => ({
        name: s.name,
        description: s.description || null,
        snaptime: s.snaptime || null,
        vmstate: Boolean(s.vmstate),
        source: TELEMETRY_SOURCES.LIVE_API
      }));
    }
    return [];
  }
}
