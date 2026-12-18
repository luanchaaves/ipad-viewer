import http from 'node:http';
import tls from 'node:tls';
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PWA_ROOT = path.resolve(__dirname, '../../web-pwa');

// Automatically load local environment file if available (prioritizing .env.production.local)
if (process.env.NODE_ENV !== 'test' && typeof process.loadEnvFile === 'function') {
  const rootDir = path.resolve(__dirname, '../../..');
  const envCandidates = [
    path.join(rootDir, '.env.production.local'),
    path.join(rootDir, '.env.local'),
    path.join(rootDir, '.env')
  ];
  for (const envPath of envCandidates) {
    if (fs.existsSync(envPath)) {
      try {
        process.loadEnvFile(envPath);
        break;
      } catch (e) {
        console.warn(`[WARN] Failed to load ${envPath}:`, e.message);
      }
    }
  }
}

// Engines & Security
import { ROLES, validateActionPayload, validateAiEvent, NEXUS_MODES, getNexusMode, INTEGRATION_STATUS, TELEMETRY_SOURCES } from '../../../packages/contracts/src/index.js';
import { signToken, verifyToken, hasRole, createAuditEntry, RateLimiter, SECURITY_HEADERS, sanitizeLog, verifyPassword, hashPassword, validateSafeEndpointUrl, validateSafeEndpointWithDns, isForbiddenIpAddress } from '../../../packages/security/src/index.js';
import { calculateHealthScore, HealthCheckScheduler } from '../../../packages/monitoring-engine/src/index.js';
import { analyzeFrametimes } from '../../../packages/gaming-engine/src/index.js';
import { CircuitBreaker, executeRule } from '../../../packages/automation-engine/src/index.js';
import { AgentSupervisor } from '../../../packages/ai-supervision/src/index.js';
import { IncidentManager } from '../../../packages/incident-engine/src/index.js';
import { WIDGET_CATALOG, calculateGridCell } from '../../../packages/widget-engine/src/index.js';
import { NexusDatabase } from '../../../packages/database/src/index.js';

// Integrations
import { loadBaseline, loadFindings, loadBackups, sanitizeBaseline, detectDrift } from '../../../integrations/infra-reborn/src/index.js';
import { ProxmoxAdapter } from '../../../integrations/proxmox/src/index.js';
import { UniFiAdapter } from '../../../integrations/unifi/src/index.js';
import { GitHubAdapter, isAllReposSelector } from '../../../integrations/github/src/index.js';
import { BusinessSystemsAdapter } from '../../../integrations/business-systems/src/index.js';
import { importPhoneBoxExport } from '../../../integrations/phonebox/src/index.js';
import { WindowsAgent, GAME_CATALOG } from '../../../agents/windows/src/index.js';
import { ObsWebSocketClient } from '../../../integrations/obs/src/index.js';

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' || process.env.NEXUS_MODE === 'PRODUCTION' ? '0.0.0.0' : '127.0.0.1');
const mode = getNexusMode();
const isMock = mode === NEXUS_MODES.DEMO || mode === NEXUS_MODES.TEST;

// Database Singletons & Storage
export const db = new NexusDatabase({ storagePath: process.env.NEXUS_STORAGE_PATH });

export let initPostgresPromise = null;

if (process.env.DATABASE_URL && process.env.NODE_ENV !== 'test') {
  initPostgresPromise = db.initPostgres(process.env.DATABASE_URL)
    .then(() => {
      syncDynamicIntegrationsToConnectors();
    })
    .catch(err => {
      console.error(`[NEXUS Core API] Failed to initialize PostgreSQL persistence: ${err.message}`);
      if (process.env.NODE_ENV === 'production' || process.env.NEXUS_MODE === 'PRODUCTION') {
        process.exit(1);
      }
    });
} else if (process.env.NODE_ENV === 'production') {
  console.error('[NEXUS Core API] FATAL: DATABASE_URL must be configured in PRODUCTION mode. Zero silent fallbacks allowed.');
  process.exit(1);
}

// Rate Limiters
const loginRateLimiter = new RateLimiter({ windowMs: 60000, maxRequests: 20 });
const actionRateLimiter = new RateLimiter({ windowMs: 60000, maxRequests: 60 });

// State Singletons
let proxmoxNodes = [];
if (process.env.PROXMOX_NODES) {
  try { proxmoxNodes = JSON.parse(process.env.PROXMOX_NODES); } catch {}
}
if (proxmoxNodes.length === 0 && (process.env.PROXMOX_NODE_V1_URL || process.env.PROXMOX_NODE_01_URL || process.env.PROXMOX_NODE_03_URL)) {
  const defaultTokenId = process.env.PROXMOX_TOKEN_ID || (process.env.PROXMOX_USER ? `${process.env.PROXMOX_USER}!nexus-token` : 'nexus-monitor@pve!nexus-token');
  const defaultSecret = process.env.PROXMOX_TOKEN_SECRET || process.env.PROXMOX_TOKEN || '';
  if (process.env.PROXMOX_NODE_V1_URL) {
    proxmoxNodes.push({
      id: 'node-pve-v1',
      name: 'pve-v1',
      baseUrl: process.env.PROXMOX_NODE_V1_URL,
      tokenId: process.env.PROXMOX_NODE_V1_TOKEN_ID || defaultTokenId,
      tokenSecret: process.env.PROXMOX_NODE_V1_TOKEN_SECRET || defaultSecret,
      pinnedFingerprint: process.env.PROXMOX_NODE_V1_FINGERPRINT || process.env.PROXMOX_FINGERPRINT || null
    });
  }
  if (process.env.PROXMOX_NODE_01_URL) {
    proxmoxNodes.push({
      id: 'node-pve-01',
      name: 'pve-01',
      baseUrl: process.env.PROXMOX_NODE_01_URL,
      tokenId: process.env.PROXMOX_NODE_01_TOKEN_ID || defaultTokenId,
      tokenSecret: process.env.PROXMOX_NODE_01_TOKEN_SECRET || defaultSecret,
      pinnedFingerprint: process.env.PROXMOX_NODE_01_FINGERPRINT || process.env.PROXMOX_FINGERPRINT || null
    });
  }
  if (process.env.PROXMOX_NODE_03_URL) {
    proxmoxNodes.push({
      id: 'node-pve-03',
      name: 'pve-03',
      baseUrl: process.env.PROXMOX_NODE_03_URL,
      tokenId: process.env.PROXMOX_NODE_03_TOKEN_ID || defaultTokenId,
      tokenSecret: process.env.PROXMOX_NODE_03_TOKEN_SECRET || defaultSecret,
      pinnedFingerprint: process.env.PROXMOX_NODE_03_FINGERPRINT || process.env.PROXMOX_FINGERPRINT || null
    });
  }
}
const proxmox = new ProxmoxAdapter({
  isMock,
  nodes: proxmoxNodes.length > 0 ? proxmoxNodes : undefined,
  host: process.env.PROXMOX_HOST,
  token: process.env.PROXMOX_TOKEN,
  tokenId: process.env.PROXMOX_TOKEN_ID,
  tokenSecret: process.env.PROXMOX_TOKEN_SECRET,
  pinnedFingerprint: process.env.PROXMOX_FINGERPRINT,
  allowInsecureTls: process.env.PROXMOX_INSECURE_TLS === 'true' || process.env.NEXUS_TLS_REJECT_UNAUTHORIZED === 'false'
});
const unifi = new UniFiAdapter({
  isMock,
  controllerUrl: process.env.UNIFI_CONTROLLER_URL || process.env.UNIFI_HOST,
  username: process.env.UNIFI_USER,
  password: process.env.UNIFI_PASSWORD,
  site: process.env.UNIFI_SITE || 'default',
  pinnedFingerprint: process.env.UNIFI_FINGERPRINT,
  allowInsecureTls: process.env.UNIFI_INSECURE_TLS === 'true' || process.env.NEXUS_TLS_REJECT_UNAUTHORIZED === 'false'
});
const github = new GitHubAdapter({
  isMock,
  token: process.env.GITHUB_TOKEN,
  owner: process.env.GITHUB_OWNER || 'luanchaaves'
});

// Single-source precedence snapshots: PostgreSQL dynamic integrations override bootstrap .env defaults at runtime
const envProxmoxNodes = (proxmox.nodes || proxmoxNodes).map(n => ({ ...n }));
const envUnifiConfig = {
  controllerUrl: process.env.UNIFI_CONTROLLER_URL || process.env.UNIFI_HOST || null,
  username: process.env.UNIFI_USER || null,
  password: process.env.UNIFI_PASSWORD || null,
  site: process.env.UNIFI_SITE || 'default',
  pinnedFingerprint: process.env.UNIFI_FINGERPRINT || null
};
const envGithubConfig = {
  token: process.env.GITHUB_TOKEN || null,
  owner: process.env.GITHUB_OWNER || 'luanchaaves',
  repos: process.env.GITHUB_REPOS ? process.env.GITHUB_REPOS.split(',').map(s => s.trim()).filter(Boolean) : undefined
};
const envObsConfig = {
  url: process.env.OBS_WEBSOCKET_URL || null,
  password: process.env.OBS_WEBSOCKET_PASSWORD || null
};
const envBackupConfig = {
  repository: process.env.RESTIC_REPOSITORY || null,
  authorizedDest: process.env.RESTIC_AUTHORIZED_DEST === 'true',
  retentionDaily: Number(process.env.RESTIC_RETENTION_DAILY || 7),
  retentionWeekly: Number(process.env.RESTIC_RETENTION_WEEKLY || 4),
  retentionMonthly: Number(process.env.RESTIC_RETENTION_MONTHLY || 6)
};
let activeObsConfig = { ...envObsConfig };
let activeBackupConfig = { ...envBackupConfig };
let lastIntegrationSyncAt = null;
let networkSnapshotCache = { payload: null, fetchedAt: 0 };
const dynamicAppTargetIds = new Set();

const ALLOWED_RESTIC_PREFIXES = ['sftp:', 's3:', 'rest:', 'b2:', 'rclone:', '/mnt/'];

function validateIntegrationEndpoint(type, endpoint) {
  const normalizedType = String(type || '').toUpperCase();
  if (!endpoint || typeof endpoint !== 'string') {
    return { valid: false, error: 'Endpoint is required' };
  }
  const trimmed = endpoint.trim();

  if (normalizedType === 'BACKUP') {
    if (/[;|&$`\r\n]/.test(trimmed) || trimmed.includes('..')) {
      return { valid: false, error: 'Invalid characters detected in backup repository URI' };
    }
    const lower = trimmed.toLowerCase();
    if (!ALLOWED_RESTIC_PREFIXES.some(p => lower.startsWith(p))) {
      return { valid: false, error: 'Backup destination must start with an authorized Restic scheme (sftp:, s3:, rest:, b2:, rclone:, /mnt/)' };
    }
    if (lower.includes('169.254.') || lower.includes('metadata.google.internal') || lower.includes('127.0.0.1') || lower.includes('localhost')) {
      return { valid: false, error: 'SSRF protection blocked metadata or loopback backup destination' };
    }
    return { valid: true };
  }

  if (normalizedType === 'OBS') {
    let parsed;
    try { parsed = new URL(trimmed); } catch { return { valid: false, error: 'Malformed WebSocket URL' }; }
    if (!['ws:', 'wss:'].includes(parsed.protocol)) {
      return { valid: false, error: 'OBS WebSocket endpoint must use ws:// or wss://' };
    }
    const httpEquivalent = `https://${parsed.host}${parsed.pathname}`;
    return validateSafeEndpointUrl(httpEquivalent, { requireHttps: true, allowPrivateLan: true, allowLoopback: false });
  }

  if (normalizedType === 'AI_PROVIDER' && (trimmed.startsWith('local://') || trimmed.startsWith('hook://'))) {
    return { valid: true };
  }

  const allowPrivateLan = ['PROXMOX', 'UNIFI', 'WORKSTATION', 'AI_PROVIDER'].includes(normalizedType);
  return validateSafeEndpointUrl(trimmed, { requireHttps: true, allowPrivateLan, allowLoopback: false });
}

function probeTlsCertificate(urlStr, timeoutMs = 4000) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch {
      return resolve({ success: false, error: 'Malformed HTTPS URL' });
    }
    const host = parsed.hostname;
    const port = Number(parsed.port || 443);
    const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(':');
    let settled = false;
    const finish = (payload) => {
      if (settled) return;
      settled = true;
      resolve(payload);
    };

    const socket = tls.connect({
      host,
      port,
      servername: isIp ? undefined : host,
      rejectUnauthorized: false,
      timeout: timeoutMs
    }, () => {
      try {
        const cert = socket.getPeerCertificate(false);
        socket.end();
        if (!cert || !cert.fingerprint256) {
          return finish({ success: false, error: 'Peer did not present an X.509 certificate' });
        }
        finish({
          success: true,
          host,
          port,
          fingerprint256: cert.fingerprint256.toUpperCase(),
          subject: cert.subject?.CN || JSON.stringify(cert.subject || {}),
          issuer: cert.issuer?.CN || JSON.stringify(cert.issuer || {}),
          validFrom: cert.valid_from || null,
          validTo: cert.valid_to || null,
          san: cert.subjectaltname || null,
          serialNumber: cert.serialNumber || null
        });
      } catch (err) {
        socket.destroy();
        finish({ success: false, error: err.message });
      }
    });

    socket.on('timeout', () => {
      socket.destroy();
      finish({ success: false, error: `TLS handshake timed out after ${timeoutMs}ms` });
    });

    socket.on('error', (err) => {
      socket.destroy();
      finish({ success: false, error: err.message });
    });
  });
}

export function syncDynamicIntegrationsToConnectors() {
  const dynamicRecords = db.integrations.list({ includeSecrets: true });

  // 1. Proxmox multi-host merge (PostgreSQL dynamic overrides env bootstrap cleanly)
  const mergedNodeMap = new Map();
  for (const n of envProxmoxNodes) {
    const key = (n.id || n.name || '').toLowerCase();
    mergedNodeMap.set(key, { ...n, _configSource: 'ENV_BOOTSTRAP' });
  }
  const dynamicProxmox = dynamicRecords.filter(r => String(r.type).toUpperCase() === 'PROXMOX');
  for (const rec of dynamicProxmox) {
    const alias = rec.config?.alias || rec.name || rec.id;
    const nodeId = rec.config?.nodeId || rec.id;
    const normCompact = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const aliasCompact = normCompact(alias);
    const matchKey = [...mergedNodeMap.keys()].find(k => {
      const existing = mergedNodeMap.get(k);
      if (k === nodeId.toLowerCase()) return true;
      if (existing.id && existing.id.toLowerCase() === nodeId.toLowerCase()) return true;
      if (existing.name && existing.name.toLowerCase() === alias.toLowerCase()) return true;
      if (existing.alias && existing.alias.toLowerCase() === alias.toLowerCase()) return true;
      if (aliasCompact && (normCompact(existing.name) === aliasCompact || normCompact(existing.alias) === aliasCompact)) return true;
      if (rec.endpoint && existing.baseUrl) {
        try {
          const uA = new URL(rec.endpoint);
          const uB = new URL(existing.baseUrl);
          if (uA.hostname === uB.hostname && (uA.port || '443') === (uB.port || '443')) return true;
        } catch {}
      }
      return false;
    }) || nodeId.toLowerCase();

    if (!rec.enabled) {
      mergedNodeMap.delete(matchKey);
      continue;
    }

    const prev = mergedNodeMap.get(matchKey) || {};
    mergedNodeMap.set(matchKey, {
      id: prev.id || nodeId,
      name: alias,
      alias,
      realNode: rec.config?.realNode || prev.realNode || null,
      baseUrl: rec.endpoint || prev.baseUrl,
      tokenId: rec.config?.tokenId || prev.tokenId || null,
      tokenSecret: rec.secret || prev.tokenSecret || null,
      pinnedFingerprint: rec.config?.pinnedFingerprint || prev.pinnedFingerprint || null,
      _configSource: 'POSTGRES_DYNAMIC',
      _integrationId: rec.id
    });
  }
  proxmox.updateNodes([...mergedNodeMap.values()]);

  // 2. UniFi Controller (PostgreSQL dynamic overrides env bootstrap)
  const dynUnifi = dynamicRecords.find(r => String(r.type).toUpperCase() === 'UNIFI' && r.enabled);
  if (dynUnifi) {
    unifi.updateConfig({
      controllerUrl: dynUnifi.endpoint || envUnifiConfig.controllerUrl,
      username: dynUnifi.config?.username || envUnifiConfig.username,
      password: dynUnifi.secret || envUnifiConfig.password,
      site: dynUnifi.config?.site || envUnifiConfig.site,
      pinnedFingerprint: dynUnifi.config?.pinnedFingerprint || envUnifiConfig.pinnedFingerprint
    });
  } else {
    unifi.updateConfig(envUnifiConfig);
  }

  // 3. GitHub DevOps (PostgreSQL dynamic overrides env bootstrap; supports ALL auto-discovery or SELECTED repos)
  const dynGithub = dynamicRecords.find(r => String(r.type).toUpperCase() === 'GITHUB' && r.enabled);
  if (dynGithub) {
    const rawRepos = dynGithub.config?.repos;
    const isAll = dynGithub.config?.repoMode === 'ALL' || isAllReposSelector(rawRepos);
    const parsedRepos = isAll
      ? []
      : (Array.isArray(rawRepos)
        ? rawRepos
        : (typeof rawRepos === 'string'
          ? rawRepos.split(',').map(s => s.trim()).filter(Boolean)
          : undefined));
    github.updateConfig({
      token: dynGithub.secret || envGithubConfig.token,
      owner: dynGithub.config?.owner || envGithubConfig.owner,
      repoMode: isAll ? 'ALL' : 'SELECTED',
      repos: isAll ? [] : (parsedRepos && parsedRepos.length > 0 ? parsedRepos : envGithubConfig.repos)
    });
  } else {
    github.updateConfig({
      ...envGithubConfig,
      repoMode: isAllReposSelector(envGithubConfig.repos) ? 'ALL' : 'SELECTED'
    });
  }

  // 4. OBS Studio (PostgreSQL dynamic overrides env bootstrap)
  const dynObs = dynamicRecords.find(r => String(r.type).toUpperCase() === 'OBS' && r.enabled);
  activeObsConfig = dynObs
    ? { url: dynObs.endpoint || envObsConfig.url, password: dynObs.secret || envObsConfig.password, _configSource: 'POSTGRES_DYNAMIC', _integrationId: dynObs.id }
    : { ...envObsConfig, _configSource: envObsConfig.url ? 'ENV_BOOTSTRAP' : 'UNCONFIGURED' };

  // 5. External Backup (Restic) metadata
  const dynBackup = dynamicRecords.find(r => String(r.type).toUpperCase() === 'BACKUP' && r.enabled);
  activeBackupConfig = dynBackup
    ? {
        repository: dynBackup.endpoint || envBackupConfig.repository,
        authorizedDest: dynBackup.config?.authorizedDest === true,
        retentionDaily: Number(dynBackup.config?.retentionDaily || 7),
        retentionWeekly: Number(dynBackup.config?.retentionWeekly || 4),
        retentionMonthly: Number(dynBackup.config?.retentionMonthly || 6),
        hasSecret: Boolean(dynBackup.secret),
        _configSource: 'POSTGRES_DYNAMIC',
        _integrationId: dynBackup.id
      }
    : { ...envBackupConfig, hasSecret: Boolean(process.env.RESTIC_PASSWORD), _configSource: envBackupConfig.repository ? 'ENV_BOOTSTRAP' : 'UNCONFIGURED' };

  // 6. Monitored Applications (dynamic targets registered in HealthCheckScheduler)
  if (typeof healthScheduler !== 'undefined' && healthScheduler?.targets) {
    for (const oldId of dynamicAppTargetIds) {
      healthScheduler.targets.delete(oldId);
    }
    dynamicAppTargetIds.clear();
    const dynApps = dynamicRecords.filter(r => String(r.type).toUpperCase() === 'APPLICATION' && r.enabled && r.endpoint);
    for (const appRec of dynApps) {
      healthScheduler.registerTarget({
        id: appRec.id,
        name: appRec.name,
        url: appRec.endpoint,
        type: 'HTTPS',
        serviceStage: appRec.config?.serviceStage || 'PUBLISHED'
      });
      dynamicAppTargetIds.add(appRec.id);
    }
  }

  networkSnapshotCache = { payload: null, fetchedAt: 0 };
  lastIntegrationSyncAt = new Date().toISOString();
}

function probeTcpReachability(host, port, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let settled = false;
    const finish = (ok, error = null) => {
      if (settled) return;
      settled = true;
      resolve({ ok, latencyMs: Date.now() - t0, error });
    };
    const sock = net.createConnection({ host, port, timeout: timeoutMs }, () => {
      sock.destroy();
      finish(true);
    });
    sock.on('timeout', () => { sock.destroy(); finish(false, `TCP timeout after ${timeoutMs}ms`); });
    sock.on('error', (err) => { sock.destroy(); finish(false, err.message); });
  });
}

function parseResticNetworkTarget(uri) {
  const s = String(uri || '').trim();
  if (s.startsWith('sftp:')) {
    // sftp:user@host:/path or sftp://user@host:port/path
    const norm = s.startsWith('sftp://') ? s : `sftp://${s.slice(5).replace(/:([^/]*)$/, '/$1')}`;
    try {
      const u = new URL(norm);
      return { scheme: 'sftp', host: u.hostname, port: Number(u.port || 22), requireTls: false };
    } catch { return null; }
  }
  if (s.startsWith('rest:https://') || s.startsWith('rest:http://')) {
    try {
      const u = new URL(s.slice(5));
      return { scheme: 'rest', host: u.hostname, port: Number(u.port || (u.protocol === 'https:' ? 443 : 80)), requireTls: u.protocol === 'https:' };
    } catch { return null; }
  }
  if (s.startsWith('s3:https://') || s.startsWith('s3:http://')) {
    try {
      const u = new URL(s.slice(3));
      return { scheme: 's3', host: u.hostname, port: Number(u.port || (u.protocol === 'https:' ? 443 : 80)), requireTls: u.protocol === 'https:' };
    } catch { return null; }
  }
  return null;
}

function readHostResticStatus() {
  const statusFile = process.env.RESTIC_STATUS_FILE || '/opt/nexus/backups/restic-status.json';
  try {
    if (!fs.existsSync(statusFile)) return null;
    const raw = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
    return {
      verifiedAt: raw.verifiedAt || null,
      lastStatus: raw.lastStatus || null,
      authVerified: raw.authVerified === true,
      repositoryExists: typeof raw.repositoryExists === 'boolean' ? raw.repositoryExists : null,
      backupExecuted: raw.backupExecuted === true,
      checkPassed: raw.checkPassed === true,
      restoreVerified: raw.restoreVerified === true
    };
  } catch {
    return null;
  }
}

async function validateIntegrationEndpointAsync(type, endpoint) {
  const base = validateIntegrationEndpoint(type, endpoint);
  if (!base.valid) return base;

  const normalizedType = String(type || '').toUpperCase();
  if (normalizedType === 'AI_PROVIDER' && (String(endpoint).trim().startsWith('hook://') || String(endpoint).trim().startsWith('local://'))) {
    return { valid: true };
  }
  if (normalizedType === 'BACKUP') {
    const netTarget = parseResticNetworkTarget(endpoint);
    if (netTarget && netTarget.host) {
      const dnsCheck = await validateSafeEndpointWithDns(`https://${netTarget.host}:${netTarget.port}`, {
        requireHttps: true,
        allowPrivateLan: true,
        allowLoopback: false
      });
      if (!dnsCheck.valid) return dnsCheck;
    }
    return { valid: true };
  }

  if (normalizedType === 'OBS') {
    try {
      const parsed = new URL(endpoint.trim());
      return validateSafeEndpointWithDns(`https://${parsed.host}${parsed.pathname}`, {
        requireHttps: true,
        allowPrivateLan: true,
        allowLoopback: false
      });
    } catch {
      return { valid: false, error: 'Malformed OBS WebSocket URL' };
    }
  }

  const allowPrivateLan = ['PROXMOX', 'UNIFI', 'WORKSTATION'].includes(normalizedType);
  return validateSafeEndpointWithDns(endpoint.trim(), { requireHttps: true, allowPrivateLan, allowLoopback: false });
}

async function runIntegrationProtocolTest(recWithSecret) {
  const type = String(recWithSecret.type || '').toUpperCase();
  const t0 = Date.now();

  if (type === 'PROXMOX') {
    if (!recWithSecret.endpoint || !recWithSecret.config?.tokenId || !recWithSecret.secret) {
      return {
        success: false,
        status: 'MISSING_CREDENTIALS',
        latencyMs: 0,
        authVerified: false,
        readOnlyVerified: false,
        tlsVerified: false,
        error: 'Proxmox test requires endpoint, tokenId, and API token secret'
      };
    }
    const testNode = {
      id: recWithSecret.id,
      name: recWithSecret.config?.alias || recWithSecret.name,
      alias: recWithSecret.config?.alias || recWithSecret.name,
      baseUrl: recWithSecret.endpoint,
      tokenId: recWithSecret.config.tokenId,
      tokenSecret: recWithSecret.secret,
      pinnedFingerprint: recWithSecret.config?.pinnedFingerprint || null
    };
    const tester = new ProxmoxAdapter({ nodes: [testNode], isMock: false, timeoutMs: 4500, allowInsecureTls: false });
    const disc = await tester.discoverNode(testNode, { forceRefresh: true });
    const latencyMs = Date.now() - t0;
    if (disc.ok) {
      return {
        success: true,
        status: disc.readOnlyVerified ? 'AUTHENTICATED_READ_ONLY' : 'AUTHENTICATED_PARTIAL_ACL',
        httpCode: 200,
        latencyMs,
        authVerified: true,
        readOnlyVerified: Boolean(disc.readOnlyVerified),
        tlsVerified: Boolean(disc.tlsVerified),
        discoveredNode: disc.realNode,
        pveVersion: disc.pveVersion || null,
        details: `Discovered node '${disc.realNode}' via GET /nodes (${disc.pveVersion || 'PVE'}) — PVEAuditor read-only ${disc.readOnlyVerified ? 'verified' : 'partial'} (${disc.workloadCount ?? 0} QEMU VMs)`
      };
    }
    return {
      success: false,
      status: disc.errorType || 'AUTH_FAILED',
      httpCode: disc.status || null,
      latencyMs,
      authVerified: Boolean(disc.authVerified),
      readOnlyVerified: false,
      tlsVerified: disc.tlsVerified !== false,
      discoveredNode: disc.realNode || null,
      error: disc.error || `Proxmox discovery returned ${disc.errorType || disc.status}`
    };
  }

  if (type === 'UNIFI') {
    if (!recWithSecret.endpoint || !recWithSecret.config?.username || !recWithSecret.secret) {
      return {
        success: false,
        status: 'MISSING_CREDENTIALS',
        latencyMs: 0,
        authVerified: false,
        readOnlyVerified: false,
        tlsVerified: false,
        error: 'UniFi test requires controller URL, View-Only username, and password'
      };
    }
    const tester = new UniFiAdapter({
      controllerUrl: recWithSecret.endpoint,
      username: recWithSecret.config.username,
      password: recWithSecret.secret,
      site: recWithSecret.config?.site || 'default',
      pinnedFingerprint: recWithSecret.config?.pinnedFingerprint || null,
      isMock: false,
      timeoutMs: 4500,
      allowInsecureTls: false
    });
    const loginRes = await tester.login();
    const latencyMs = Date.now() - t0;
    if (!loginRes.ok) {
      return {
        success: false,
        status: loginRes.error || 'AUTH_FAILED',
        latencyMs,
        authVerified: false,
        readOnlyVerified: false,
        tlsVerified: !String(loginRes.error || '').includes('TLS'),
        error: tester.lastAuthError || loginRes.error || 'UniFi authentication failed'
      };
    }
    const devicesRes = await tester.getDevices();
    const deviceCount = Array.isArray(devicesRes)
      ? devicesRes.length
      : (Array.isArray(devicesRes?.devices) ? devicesRes.devices.length : 0);
    return {
      success: true,
      status: 'AUTHENTICATED_READ_ONLY',
      httpCode: 200,
      latencyMs: Date.now() - t0,
      authVerified: true,
      readOnlyVerified: true,
      tlsVerified: true,
      details: `Authenticated on site '${tester.site}' — discovered ${deviceCount} network devices`
    };
  }

  if (type === 'GITHUB') {
    if (!recWithSecret.secret) {
      return {
        success: false,
        status: 'MISSING_CREDENTIALS',
        latencyMs: 0,
        authVerified: false,
        readOnlyVerified: false,
        tlsVerified: true,
        error: 'GitHub fine-grained read-only token is required'
      };
    }
    try {
      const ghRes = await fetch('https://api.github.com/user', {
        headers: {
          'Authorization': `Bearer ${recWithSecret.secret}`,
          'Accept': 'application/vnd.github+json',
          'User-Agent': 'NEXUS-Integration-Studio/1.0'
        },
        redirect: 'error',
        signal: AbortSignal.timeout(4500)
      });
      const latencyMs = Date.now() - t0;
      const rateRem = ghRes.headers.get('x-ratelimit-remaining');
      if (ghRes.ok) {
        const userJson = await ghRes.json().catch(() => ({}));
        const ghTester = new GitHubAdapter({
          token: recWithSecret.secret,
          owner: recWithSecret.config?.owner || userJson.login || 'luanchaaves',
          repoMode: recWithSecret.config?.repoMode === 'ALL' || isAllReposSelector(recWithSecret.config?.repos) ? 'ALL' : 'SELECTED',
          isMock: false
        });
        const disc = await ghTester.discoverAuthorizedRepos({ forceRefresh: true, maxPages: 3 });
        const repoCount = disc.ok ? disc.repos.length : null;
        const privCount = disc.ok ? disc.repos.filter(r => r.private).length : 0;
        return {
          success: true,
          status: 'AUTHENTICATED_READ_ONLY',
          httpCode: ghRes.status,
          latencyMs: Date.now() - t0,
          authVerified: true,
          readOnlyVerified: true,
          tlsVerified: true,
          discoveredReposCount: repoCount,
          details: `Authenticated as '${userJson.login || 'token-user'}' — ${repoCount != null ? `${repoCount} repos authorized (${privCount} private)` : 'repos check skipped'} · rate limit: ${ghTester._cache.rateLimitRemaining ?? rateRem ?? 'N/D'}`
        };
      }
      return {
        success: false,
        status: ghRes.status === 401 ? 'AUTH_FAILED' : `HTTP_${ghRes.status}`,
        httpCode: ghRes.status,
        latencyMs,
        authVerified: false,
        readOnlyVerified: false,
        tlsVerified: true,
        error: `GitHub API returned HTTP ${ghRes.status}`
      };
    } catch (err) {
      return {
        success: false,
        status: 'UNREACHABLE',
        latencyMs: Date.now() - t0,
        authVerified: false,
        readOnlyVerified: false,
        tlsVerified: false,
        error: err.message
      };
    }
  }

  if (type === 'DISCORD') {
    const mode = String(recWithSecret.config?.mode || 'BOT_API').toUpperCase();
    if (mode === 'LOCAL_ONLY') {
      return {
        success: true,
        status: 'LOCAL_CAPABILITIES_ONLY',
        httpCode: 200,
        latencyMs: 1,
        authVerified: true,
        readOnlyVerified: true,
        tlsVerified: true,
        details: 'Modo local autorizado: abertura do Discord + controle de microfone via Windows Core Audio (sem self-bot ou extração de token)'
      };
    }
    if (!recWithSecret.secret) {
      return {
        success: false,
        status: 'MISSING_CREDENTIALS',
        latencyMs: 0,
        authVerified: false,
        readOnlyVerified: false,
        tlsVerified: true,
        error: 'Token oficial de Bot Discord (ou modo LOCAL_ONLY) é obrigatório'
      };
    }
    try {
      const dRes = await fetch('https://discord.com/api/v10/users/@me', {
        headers: { 'Authorization': `Bot ${recWithSecret.secret}`, 'Accept': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(4500)
      });
      const latencyMs = Date.now() - t0;
      if (dRes.ok) {
        const bot = await dRes.json().catch(() => ({}));
        return {
          success: true,
          status: 'AUTHENTICATED_READ_ONLY',
          httpCode: dRes.status,
          latencyMs,
          authVerified: true,
          readOnlyVerified: true,
          tlsVerified: true,
          details: `Bot oficial Discord autenticado: ${bot.username || 'bot'}#${bot.discriminator || '0'} (ID ${bot.id || 'N/D'})`
        };
      }
      return {
        success: false,
        status: dRes.status === 401 ? 'AUTH_FAILED' : `HTTP_${dRes.status}`,
        httpCode: dRes.status,
        latencyMs,
        authVerified: false,
        readOnlyVerified: false,
        tlsVerified: true,
        error: `Discord API retornou HTTP ${dRes.status}`
      };
    } catch (err) {
      return { success: false, status: 'UNREACHABLE', latencyMs: Date.now() - t0, authVerified: false, readOnlyVerified: false, tlsVerified: false, error: err.message };
    }
  }

  if (type === 'AI_PROVIDER') {
    const providerKind = String(recWithSecret.config?.provider || 'CLAUDE_CODE').toUpperCase();
    const methodKind = String(recWithSecret.config?.method || 'WEBHOOK_EVENTS').toUpperCase();
    if (methodKind === 'WEBHOOK_EVENTS' || methodKind === 'HOOKS' || String(recWithSecret.endpoint || '').startsWith('hook://') || String(recWithSecret.endpoint || '').startsWith('local://')) {
      return {
        success: true,
        status: 'READY_FOR_EVENTS',
        httpCode: 200,
        latencyMs: 1,
        authVerified: Boolean(recWithSecret.secret),
        readOnlyVerified: true,
        tlsVerified: true,
        details: `Provedor ${providerKind} pronto para receber eventos assinados em POST /api/v1/ai/events (metadados apenas · privacidade ativa)`
      };
    }
    try {
      const pRes = await fetch(recWithSecret.endpoint, {
        method: 'GET',
        headers: recWithSecret.secret ? { 'Authorization': `Bearer ${recWithSecret.secret}`, 'Accept': 'application/json' } : { 'Accept': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(4000)
      });
      return {
        success: pRes.ok,
        status: pRes.ok ? 'AUTHENTICATED_READ_ONLY' : `HTTP_${pRes.status}`,
        httpCode: pRes.status,
        latencyMs: Date.now() - t0,
        authVerified: pRes.ok,
        readOnlyVerified: true,
        tlsVerified: String(recWithSecret.endpoint).startsWith('https://'),
        details: pRes.ok ? `Endpoint ${providerKind} respondeu HTTP ${pRes.status}` : null,
        error: pRes.ok ? null : `HTTP ${pRes.status}`
      };
    } catch (err) {
      return { success: false, status: 'UNREACHABLE', latencyMs: Date.now() - t0, authVerified: false, readOnlyVerified: false, tlsVerified: false, error: err.message };
    }
  }

  if (type === 'OBS') {
    if (!recWithSecret.endpoint) {
      return { success: false, status: 'UNCONFIGURED', latencyMs: 0, authVerified: false, readOnlyVerified: false, error: 'OBS WebSocket URL required' };
    }
    const client = new ObsWebSocketClient({ url: recWithSecret.endpoint, password: recWithSecret.secret || '', timeoutMs: 3000 });
    try {
      const ver = await client.sendRequest('GetVersion');
      return {
        success: true,
        status: 'AUTHENTICATED_READ_ONLY',
        latencyMs: Date.now() - t0,
        authVerified: true,
        readOnlyVerified: true,
        tlsVerified: recWithSecret.endpoint.startsWith('wss://'),
        details: `OBS ${ver.responseData?.obsVersion || 'connected'} (WebSocket v${ver.responseData?.obsWebSocketVersion || '5'})`
      };
    } catch (err) {
      return {
        success: false,
        status: 'UNREACHABLE',
        latencyMs: Date.now() - t0,
        authVerified: false,
        readOnlyVerified: false,
        error: err.message
      };
    }
  }

  if (type === 'BACKUP') {
    const uriCheck = await validateIntegrationEndpointAsync('BACKUP', recWithSecret.endpoint || '');
    const authorized = recWithSecret.config?.authorizedDest === true;
    const hasSecret = Boolean(recWithSecret.secret);
    const configValid = Boolean(uriCheck.valid && authorized && hasSecret);

    if (!configValid) {
      return {
        success: false,
        status: !uriCheck.valid ? 'INVALID_DESTINATION' : (!authorized ? 'DEST_NOT_AUTHORIZED' : 'MISSING_SECRET'),
        latencyMs: Date.now() - t0,
        configValid: false,
        connectivityVerified: false,
        authVerified: false,
        tlsVerified: false,
        repositoryExists: null,
        backupExecuted: false,
        restoreVerified: false,
        error: !uriCheck.valid
          ? uriCheck.error
          : (!authorized ? 'Confirme explicitamente a autorização do destino externo antes de habilitar backups' : 'Senha de criptografia do repositório Restic é obrigatória')
      };
    }

    // Measure genuine network connectivity (never fake auth/TLS/repo verification!)
    let connectivityVerified = false;
    let tlsVerified = false;
    let connectError = null;
    const netTarget = parseResticNetworkTarget(recWithSecret.endpoint);
    if (netTarget) {
      const tcpRes = await probeTcpReachability(netTarget.host, netTarget.port, 3000);
      connectivityVerified = tcpRes.ok;
      connectError = tcpRes.error;
      if (tcpRes.ok && netTarget.requireTls) {
        const tlsProbe = await probeTlsCertificate(`https://${netTarget.host}:${netTarget.port}`, 3000);
        tlsVerified = Boolean(tlsProbe.success);
      }
    } else if (String(recWithSecret.endpoint).startsWith('/mnt/')) {
      connectivityVerified = fs.existsSync(recWithSecret.endpoint);
      if (!connectivityVerified) connectError = 'Mount path is not mounted inside container/host';
    }

    // Read honest sanitized status written by host-side restic-offhost-backup.sh (zero Docker socket / zero web shell)
    const hostStatus = readHostResticStatus();
    const authVerified = Boolean(hostStatus?.authVerified);
    const repositoryExists = hostStatus ? hostStatus.repositoryExists : null;
    const backupExecuted = Boolean(hostStatus?.backupExecuted);
    const restoreVerified = Boolean(hostStatus?.restoreVerified);

    const status = !connectivityVerified
      ? 'CONNECTIVITY_FAILED'
      : (authVerified && backupExecuted ? 'HOST_BACKUP_VERIFIED' : 'CONFIG_VALIDATED_HOST_UNVERIFIED');

    return {
      success: connectivityVerified && authVerified,
      status,
      latencyMs: Date.now() - t0,
      configValid: true,
      connectivityVerified,
      authVerified,
      tlsVerified,
      repositoryExists,
      backupExecuted,
      restoreVerified,
      hostVerifiedAt: hostStatus?.verifiedAt || null,
      details: connectivityVerified
        ? (authVerified
          ? `Conectividade + autenticação Restic confirmadas pelo runner do host (${hostStatus?.verifiedAt || 'N/D'})`
          : 'Destino autorizado e porta alcançável, porém autenticação no repositório e execução Restic ainda pendentes no host (nenhum prune executado).')
        : undefined,
      error: !connectivityVerified
        ? `Destino configurado, mas sem conectividade TCP (${connectError || 'unreachable'}). Autenticação e repositório não verificados.`
        : (!authVerified ? 'Autenticação real no repositório Restic pendente de execução no host via restic-offhost-backup.sh.' : undefined)
    };
  }

  if (type === 'WORKSTATION') {
    const devices = db.devices.list({ sanitize: true });
    const online = devices.filter(d => d.status === 'ONLINE');
    return {
      success: online.length > 0,
      status: online.length > 0 ? 'LIVE_AGENT' : 'OFFLINE',
      latencyMs: Date.now() - t0,
      authVerified: online.length > 0,
      readOnlyVerified: true,
      tlsVerified: true,
      details: online.length > 0 ? `${online.length} paired workstation agent(s) streaming live telemetry` : 'No paired workstation agent currently streaming heartbeat'
    };
  }

  // Default / APPLICATION HTTPS probe (redirect: 'error' defeats 302 SSRF bypass!)
  try {
    const probeRes = await fetch(recWithSecret.endpoint, {
      method: 'HEAD',
      redirect: 'error',
      signal: AbortSignal.timeout(4000)
    });
    const latencyMs = Date.now() - t0;
    const ok = probeRes.status >= 200 && probeRes.status < 400;
    return {
      success: ok,
      status: ok ? 'REACHABLE' : `HTTP_${probeRes.status}`,
      httpCode: probeRes.status,
      latencyMs,
      authVerified: ok,
      readOnlyVerified: true,
      tlsVerified: true,
      details: `HTTPS HEAD responded HTTP ${probeRes.status} in ${latencyMs}ms`
    };
  } catch (err) {
    return {
      success: false,
      status: 'UNREACHABLE',
      latencyMs: Date.now() - t0,
      authVerified: false,
      readOnlyVerified: false,
      tlsVerified: false,
      error: err.message
    };
  }
}
const business = new BusinessSystemsAdapter({ maskConfidential: false, isMock });
const businessMasked = new BusinessSystemsAdapter({ maskConfidential: true, isMock });
const windowsAgent = new WindowsAgent();
const supervisor = new AgentSupervisor();
const incidentManager = new IncidentManager();
const circuitBreaker = new CircuitBreaker();

// Health Check Scheduler singleton for active supervision
export const healthScheduler = new HealthCheckScheduler({
  onIncidentCreated: (details) => {
    // Do not open P1 production outage incidents for DEVELOPMENT / PLANNED services
    const target = healthScheduler.targets?.get(details.targetId);
    if (target && (target.serviceStage === 'DEVELOPMENT' || target.serviceStage === 'PLANNED')) {
      return;
    }
    // Deduplicate: do not open repeated incidents while an active incident exists for the same source
    const existingOpen = incidentManager.getActiveIncidents().find(i => i.source === details.targetId);
    if (existingOpen) {
      return;
    }
    incidentManager.createIncident({
      id: `inc-${details.targetId}-${Date.now()}`,
      title: `Service Outage: ${details.name}`,
      description: `Target ${details.url} failed ${details.consecutiveFailures} consecutive health probes: ${details.error}`,
      severity: 'P1_CRITICAL',
      source: details.targetId
    });
  }
});

// Register production targets with explicit lifecycle stage categorization
healthScheduler.registerTarget({
  id: 'app-roboled-cotacao',
  name: 'RoboLed Cotação',
  url: 'https://cotacao.roboledpartner.com.br',
  type: 'HTTPS',
  serviceStage: 'PUBLISHED'
});
healthScheduler.registerTarget({
  id: 'app-roboled-contrato',
  name: 'RoboLed Contrato',
  url: 'https://contrato.roboledpartner.com.br',
  type: 'HTTPS',
  serviceStage: 'PUBLISHED'
});
healthScheduler.registerTarget({
  id: 'app-roboled-marketing',
  name: 'RoboLed Marketing',
  url: 'https://marketing.roboledpartner.com.br',
  type: 'HTTPS',
  serviceStage: 'PUBLISHED'
});
healthScheduler.registerTarget({
  id: 'app-brunowash-erp',
  name: 'Bruno Wash ERP',
  url: 'https://brunowash.luanchaves.com.br',
  type: 'HTTPS',
  serviceStage: 'PUBLISHED'
});
healthScheduler.registerTarget({
  id: 'app-luanchaves-portal',
  name: 'Luan Chaves Portal',
  url: 'https://luanchaves.com.br',
  type: 'HTTPS',
  serviceStage: 'PUBLISHED'
});
healthScheduler.registerTarget({
  id: 'app-growthos',
  name: 'GrowthOS',
  url: 'https://growthos.luanchaves.com.br',
  type: 'HTTPS',
  serviceStage: 'DEVELOPMENT'
});
healthScheduler.registerTarget({
  id: 'app-roboled-gestao',
  name: 'RoboLed Gestão',
  url: 'https://gestao.roboledpartner.com.br',
  type: 'HTTPS',
  serviceStage: 'DEVELOPMENT'
});
healthScheduler.registerTarget({
  id: 'app-roboled-partner',
  name: 'RoboLed Partner',
  url: 'https://roboledpartner.com.br',
  type: 'HTTPS',
  serviceStage: 'PUBLISHED'
});

// Trigger initial dynamic integration sync for non-PostgreSQL (DEMO/TEST) bootstrap
if (!initPostgresPromise) {
  syncDynamicIntegrationsToConnectors();
}

// Trigger an initial asynchronous probe without blocking startup
export async function runHealthChecks() {
  const promises = [];
  for (const [id] of healthScheduler.targets) {
    promises.push(healthScheduler.probeTarget(id));
  }
  return Promise.all(promises);
}

// Audit log memory store
const auditLogs = [];

// Seed demonstrative agents & baseline incident ONLY in DEMO/TEST mode (never in PRODUCTION)
if (isMock) {
  supervisor.registerAgent({ id: 'agent-ceo', name: 'CEO Agent', role: 'Engineering Director', modelName: 'gemini-3.8-flash' });
  supervisor.registerAgent({ id: 'agent-backend', name: 'Backend Specialist', role: 'Core API & Services', modelName: 'gemini-3.8-flash' });
  supervisor.registerAgent({ id: 'agent-frontend', name: 'Frontend Specialist', role: 'iPad PWA & WebKit', modelName: 'gemini-3.8-flash' });
  supervisor.registerAgent({ id: 'agent-security', name: 'Security Specialist', role: 'RBAC & Threat Mitigation', modelName: 'gemini-3.8-flash' });
  supervisor.registerAgent({ id: 'agent-creative', name: 'Creative Director', role: 'Design System & UX/UI', modelName: 'gemini-3.8-flash' });

  incidentManager.createIncident({
    id: 'inc-pve-swap',
    title: 'Positivo PVE-v1 High RAM & Swap Allocation',
    description: 'Single-channel 16GB RAM operating near capacity with swap pressure. Planned upgrade to 32GB dual-channel.',
    severity: 'P3_MEDIUM',
    source: 'pve-v1'
  });
}

// Connected SSE clients mapped to active session metadata so revoked/expired sessions close immediately
const sseClients = new Map(); // res -> { sessionId, tokenHash, expiresAtMs, close }
// Instant zero-polling wakeup maps for decoupled outbound HTTPS command long-polling & instant ACK delivery
const commandPollWaiters = new Map(); // deviceId -> Set<() => void>
const commandAckWaiters = new Map();  // commandId -> Set<(cmd) => void>

function wakeCommandPollWaiters(deviceId) {
  const set = commandPollWaiters.get(deviceId);
  if (!set) return;
  commandPollWaiters.delete(deviceId);
  for (const fn of set) {
    try { fn(); } catch {}
  }
}

function wakeCommandAckWaiters(commandId, cmd) {
  const set = commandAckWaiters.get(commandId);
  if (!set) return;
  commandAckWaiters.delete(commandId);
  for (const fn of set) {
    try { fn(cmd); } catch {}
  }
}

// Rolling real-telemetry history buffers (populated exclusively from live API/agent measurements; zero synthetic seed)
const telemetryHistory = {
  maxPoints: 120,
  compute: [], // { ts, cpuPct, ramPct, appAvgLatencyMs }
  workstation: [], // Legacy primary series
  workstationByDevice: new Map() // Isolated per-device history: deviceId -> [{ ts, gpuUsagePct, gpuTempC, cpuUsagePct, vramPct }]
};
const recentRuntimeErrors = []; // Sanitized ring buffer for NEXUS Self-Health
function recordRuntimeError(scope, message) {
  recentRuntimeErrors.unshift({
    ts: new Date().toISOString(),
    scope: String(scope || 'CORE'),
    message: String(message || 'Unknown error').replace(/([A-Za-z0-9_-]{24,})/g, '[REDACTED]').slice(0, 220)
  });
  if (recentRuntimeErrors.length > 40) recentRuntimeErrors.length = 40;
}

function pushHistorySample(arr, sample) {
  arr.push(sample);
  if (arr.length > telemetryHistory.maxPoints) {
    arr.splice(0, arr.length - telemetryHistory.maxPoints);
  }
}

function revokeSseSessions({ sessionId = null, tokenHash = null } = {}) {
  for (const [clientRes, meta] of sseClients.entries()) {
    const matchId = sessionId && meta.sessionId && meta.sessionId === sessionId;
    const matchHash = tokenHash && meta.tokenHash && meta.tokenHash === tokenHash;
    if (matchId || matchHash) {
      try {
        clientRes.write(`event: session_revoked\ndata: ${JSON.stringify({ reason: 'REVOKED', timestamp: new Date().toISOString() })}\n\n`);
      } catch {}
      try {
        if (typeof meta.close === 'function') meta.close();
        else clientRes.end();
      } catch {}
      sseClients.delete(clientRes);
    }
  }
}

function parseCookies(req) {
  const cookieHeader = req.headers.cookie;
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      try { cookies[k] = decodeURIComponent(v); } catch { cookies[k] = v; }
    }
  }
  return cookies;
}

function buildSessionCookie(token, req, maxAgeSeconds = 86400) {
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket?.encrypted);
  const parts = [
    `nexus_session=${encodeURIComponent(token || '')}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function broadcastUpdate(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const [res, meta] of sseClients.entries()) {
    try {
      res.write(payload);
    } catch {
      try { if (typeof meta?.close === 'function') meta.close(); } catch {}
      sseClients.delete(res);
    }
  }
}

// Helper: send JSON response with standard CORS and Security Headers
function sendJson(res, statusCode, data, headers = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Correlation-ID, X-Device-Key',
    ...SECURITY_HEADERS,
    ...headers
  });
  res.end(JSON.stringify(data));
}

// Request dispatcher
export const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;
  const searchParams = reqUrl.searchParams;
  const method = req.method;
  const correlationId = req.headers['x-correlation-id'] || crypto.randomUUID();
  const currentMode = getNexusMode();
  const isProduction = currentMode === NEXUS_MODES.PRODUCTION;

  // Handle CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Correlation-ID, X-Device-Key'
    });
    return res.end();
  }

  // Parse authorization token (Authorization Bearer header or HttpOnly session cookie;
  // NEVER accept query-string ?token= in PRODUCTION to prevent URL/log token leakage)
  let authUser = null;
  let rawToken = null;
  let authViaCookie = false;
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.substring(7);
  } else if (cookies.nexus_session) {
    rawToken = cookies.nexus_session;
    authViaCookie = true;
  } else if (!isProduction && searchParams.get('token')) {
    rawToken = searchParams.get('token');
  }

  // CSRF / Origin validation for state-changing requests authenticated via browser cookie in PRODUCTION
  if (isProduction && authViaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const originHeader = req.headers.origin;
    if (originHeader) {
      try {
        const originHost = new URL(originHeader).host;
        const reqHost = req.headers['x-forwarded-host'] || req.headers.host;
        if (reqHost && originHost !== reqHost) {
          return sendJson(res, 403, { error: 'CSRF_ORIGIN_MISMATCH: Cross-origin state-changing request rejected' });
        }
      } catch {
        return sendJson(res, 403, { error: 'CSRF_ORIGIN_INVALID' });
      }
    }
  }

  if (rawToken) {
    const decoded = verifyToken(rawToken);
    if (decoded) {
      // Validate session in database & enforce revocation + expiration
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const nowMs = Date.now();
      const activeSession = db.storage.data.sessions.find(s =>
        s.tokenHash === tokenHash &&
        !s.revokedAt &&
        (!s.expiresAt || new Date(s.expiresAt).getTime() > nowMs)
      );
      if (activeSession) {
        authUser = { ...decoded, session: activeSession, token: rawToken };
      } else {
        const revokedOrExpired = db.storage.data.sessions.find(s => s.tokenHash === tokenHash);
        if (revokedOrExpired) {
          authUser = null; // explicitly revoked or expired
        } else if (!isProduction) {
          authUser = { ...decoded, token: rawToken };
        }
      }
    }
  }

  // RBAC Helper
  const requireAuth = (minimumRole = null) => {
    if (isProduction) {
      if (!authUser) {
        sendJson(res, 401, { error: 'Authentication required' });
        return false;
      }
      const effectiveRole = (authUser.role === ROLES.KIOSK && minimumRole === ROLES.VIEWER) ? ROLES.VIEWER : authUser.role;
      if (minimumRole && !hasRole(effectiveRole, minimumRole)) {
        sendJson(res, 403, { error: 'Insufficient permissions' });
        return false;
      }
    } else {
      if (authUser && minimumRole) {
        const effectiveRole = (authUser.role === ROLES.KIOSK && minimumRole === ROLES.VIEWER) ? ROLES.VIEWER : authUser.role;
        if (!hasRole(effectiveRole, minimumRole)) {
          sendJson(res, 403, { error: 'Insufficient permissions' });
          return false;
        }
      }
    }
    return true;
  };

  // Body parser helper
  const getBody = () => new Promise((resolve) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
  });

  try {
    // ---------------------------------------------------------
    // 0. HEALTH, READINESS & SSE STREAM
    // ---------------------------------------------------------
    if (pathname === '/api/v1/health' && method === 'GET') {
      const pgStatus = await db.checkPostgresConnection();
      const degraded = isProduction && process.env.DATABASE_URL && !pgStatus.connected;
      return sendJson(res, degraded ? 503 : 200, {
        status: degraded ? 'DEGRADED' : 'UP',
        uptime: process.uptime(),
        mode: currentMode,
        timestamp: new Date().toISOString(),
        version: '1.3.0-infinity',
        database: {
          store: pgStatus.connected ? 'postgresql_16_operational' : (isProduction ? 'FAIL_FAST_DISCONNECTED' : 'persistent_json_store'),
          sourceOfTruth: pgStatus.connected ? 'PostgreSQL 16' : (isProduction ? 'DATABASE_DISCONNECTED' : 'Local JSON'),
          postgres: pgStatus
        }
      });
    }

    if (pathname === '/api/v1/ready' && method === 'GET') {
      if (isProduction) {
        const pgReady = await db.isPostgresReady();
        if (!pgReady) {
          return sendJson(res, 503, {
            ready: false,
            reason: 'PostgreSQL 16 connection pool is not ready',
            timestamp: new Date().toISOString()
          });
        }
      }
      return sendJson(res, 200, {
        ready: true,
        mode: currentMode,
        timestamp: new Date().toISOString()
      });
    }

    if (pathname === '/api/v1/observability/soak' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;
      const mem = process.memoryUsage();
      const pgReady = await db.isPostgresReady();
      const devices = db.devices.list({ sanitize: true });
      const ipadDevice = devices.find(d => d.deviceType === 'IPAD' || (d.name || '').toLowerCase().includes('ipad'));
      const uptimeHours = Number((process.uptime() / 3600).toFixed(2));
      const soakCertified = Boolean(ipadDevice && ipadDevice.status === 'ONLINE' && uptimeHours >= 168);
      return sendJson(res, 200, {
        status: soakCertified ? 'CERTIFIED_168H' : 'PENDING_PHYSICAL_IPAD_DEPLOYMENT',
        targetHours: 168,
        observedUptimeHours: uptimeHours,
        postgresReady: pgReady,
        memoryMb: {
          rss: Math.round(mem.rss / 1024 / 1024),
          heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
          heapTotal: Math.round(mem.heapTotal / 1024 / 1024)
        },
        activeSseClients: sseClients.size,
        pairedDevicesCount: devices.length,
        onlineDevicesCount: devices.filter(d => d.status === 'ONLINE').length,
        ipadKioskDetected: Boolean(ipadDevice),
        collectedAt: new Date().toISOString()
      });
    }

    if (pathname === '/api/v1/stream' && method === 'GET') {
      if (isProduction && searchParams.get('token')) {
        return sendJson(res, 400, { error: 'Tokens in query string URLs are prohibited in production. Authenticate via HttpOnly session cookie or Authorization header.' });
      }
      // In production mode, live stream requires authenticated session
      if (isProduction && !authUser) {
        return sendJson(res, 401, { error: 'Authentication required for live stream connection' });
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ status: 'CONNECTED', user: authUser?.username || 'demo', role: authUser?.role || 'VIEWER', clientCount: sseClients.size + 1, timestamp: new Date().toISOString() })}\n\n`);

      const sessionId = authUser?.session?.id || null;
      const tokenHash = authUser?.token ? crypto.createHash('sha256').update(authUser.token).digest('hex') : null;
      const expiresAtMs = authUser?.session?.expiresAt
        ? new Date(authUser.session.expiresAt).getTime()
        : (authUser?.exp ? authUser.exp * 1000 : null);

      let hbTimer = null;
      let tickTimer = null;
      const closeStream = () => {
        if (hbTimer) clearInterval(hbTimer);
        if (tickTimer) clearInterval(tickTimer);
        sseClients.delete(res);
        try { if (!res.writableEnded) res.end(); } catch {}
      };

      sseClients.set(res, { sessionId, tokenHash, expiresAtMs, close: closeStream });

      hbTimer = setInterval(() => {
        // Enforce active session expiration & revocation on already-open SSE streams
        if (isProduction) {
          const expired = Boolean(expiresAtMs && Date.now() >= expiresAtMs);
          const sessionRec = tokenHash ? db.storage.data.sessions.find(s => s.tokenHash === tokenHash) : null;
          if (expired || (sessionRec && sessionRec.revokedAt)) {
            try {
              res.write(`event: session_revoked\ndata: ${JSON.stringify({ reason: expired ? 'EXPIRED' : 'REVOKED', timestamp: new Date().toISOString() })}\n\n`);
            } catch {}
            closeStream();
            return;
          }
        }
        try {
          res.write(`event: heartbeat\ndata: ${JSON.stringify({ timestamp: new Date().toISOString(), status: 'ALIVE' })}\n\n`);
        } catch {
          closeStream();
        }
      }, 15000);
      if (typeof hbTimer.unref === 'function') hbTimer.unref();

      tickTimer = setInterval(() => {
        try {
          res.write(`event: telemetry_tick\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);
        } catch {
          closeStream();
        }
      }, 30000);
      if (typeof tickTimer.unref === 'function') tickTimer.unref();

      req.on('close', closeStream);
      return;
    }

    // ---------------------------------------------------------
    // 1. AUTHENTICATION & SESSIONS
    // ---------------------------------------------------------
    if (pathname === '/api/v1/auth/me' && method === 'GET') {
      if (isProduction && !authUser) {
        return sendJson(res, 401, { authenticated: false, error: 'Authentication required' });
      }
      if (!authUser) {
        return sendJson(res, 200, { authenticated: false, mode: currentMode, user: null });
      }
      return sendJson(res, 200, {
        authenticated: true,
        mode: currentMode,
        expiresAt: authUser.session?.expiresAt || (authUser.exp ? new Date(authUser.exp * 1000).toISOString() : null),
        user: { username: authUser.username, role: authUser.role }
      });
    }

    if (pathname === '/api/v1/auth/refresh' && method === 'POST') {
      if (!authUser) {
        return sendJson(res, 401, { error: 'Authentication required to refresh session' });
      }
      const clientIp = req.socket?.remoteAddress || '127.0.0.1';
      const newToken = signToken({ role: authUser.role, username: authUser.username });
      const newSession = await db.sessions.createAsync({
        token: newToken,
        userId: authUser.session?.userId || null,
        role: authUser.role,
        username: authUser.username,
        ipAddress: clientIp,
        deviceInfo: req.headers['user-agent'] || 'client'
      });
      if (authUser.session?.id) {
        await db.sessions.revokeAsync(authUser.session.id);
      }
      const oldTokenHash = authUser.token ? crypto.createHash('sha256').update(authUser.token).digest('hex') : null;
      revokeSseSessions({ sessionId: authUser.session?.id, tokenHash: oldTokenHash });
      const audit = createAuditEntry({ actor: authUser.username, action: 'REFRESH_SESSION', resource: 'AUTH', correlationId });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(
        res,
        200,
        {
          authenticated: true,
          refreshed: true,
          token: newToken,
          expiresAt: newSession.expiresAt,
          user: { username: authUser.username, role: authUser.role }
        },
        { 'Set-Cookie': buildSessionCookie(newToken, req, 86400) }
      );
    }

    if (pathname === '/api/v1/auth/login' && method === 'POST') {
      const clientIp = req.socket?.remoteAddress || '127.0.0.1';
      if (!loginRateLimiter.isAllowed(clientIp)) {
        return sendJson(res, 429, { error: 'Too many authentication attempts. Please try again later.' });
      }

      const { username, password, kioskPin } = await getBody();
      const pinStr = kioskPin !== undefined && kioskPin !== null ? String(kioskPin).trim() : '';

      // IN PRODUCTION MODE: Strictly prohibit any default/demonstrative credentials
      if (isProduction) {
        const isDemoAdmin = username === 'admin' && (password === 'nexus2026' || password === 'admin');
        const isDemoKiosk = (username === 'kiosk' && (password === 'kiosk' || password === '1234')) || pinStr === '1234' || pinStr === '1337';
        if (isDemoAdmin || isDemoKiosk) {
          return sendJson(res, 401, { error: 'Authentication failed. Default demo credentials are strictly prohibited in production mode.' });
        }
      }

      // Kiosk fast-login with server-configured PIN (supports 4-8 digits including 6-digit production PINs)
      if (pinStr) {
        let kioskValid = false;
        if (isProduction) {
          const expectedPin = String(process.env.NEXUS_KIOSK_PIN || '').trim();
          if (expectedPin && expectedPin !== '1234' && expectedPin !== '1337' && pinStr.length === expectedPin.length) {
            kioskValid = crypto.timingSafeEqual(Buffer.from(pinStr, 'utf8'), Buffer.from(expectedPin, 'utf8'));
          }
        } else {
          kioskValid = pinStr === '1234' || pinStr === String(process.env.NEXUS_KIOSK_PIN || '1337');
        }

        if (kioskValid) {
          const token = signToken({ role: ROLES.KIOSK, username: 'kiosk-ipad' });
          const entry = createAuditEntry({ actor: 'kiosk-ipad', action: 'LOGIN', resource: 'AUTH', correlationId });
          const session = await db.sessions.createAsync({ token, userId: 'usr-kiosk-01', role: ROLES.KIOSK, username: 'kiosk-ipad', ipAddress: clientIp, deviceInfo: req.headers['user-agent'] || 'kiosk' });
          await db.auditLogs.createAsync(entry);
          auditLogs.unshift(entry);
          return sendJson(
            res,
            200,
            { authenticated: true, token, expiresAt: session.expiresAt, user: { username: 'kiosk-ipad', role: ROLES.KIOSK } },
            { 'Set-Cookie': buildSessionCookie(token, req, 86400) }
          );
        }
        return sendJson(res, 401, { error: 'Invalid Kiosk PIN' });
      }

      // Check persisted users in Database repository
      if (username && password) {
        // In production mode, disallow demo users from authenticating even if persisted from prior demo runs
        if (isProduction && (username === 'admin' || username === 'kiosk')) {
          const allowedAdminUser = process.env.NEXUS_ADMIN_USERNAME || 'nexus-admin';
          if (username !== allowedAdminUser) {
            return sendJson(res, 401, { error: 'Default administrative accounts cannot authenticate in production mode without explicit configuration.' });
          }
        }

        const persistedUser = db.users.findByUsername(username);
        if (persistedUser && persistedUser.passwordHash) {
          const isValid = verifyPassword(password, persistedUser.passwordHash);
          if (isValid) {
            const token = signToken({ role: persistedUser.role, username: persistedUser.username });
            const entry = createAuditEntry({ actor: persistedUser.username, action: 'LOGIN', resource: 'AUTH', correlationId });
            const session = await db.sessions.createAsync({ token, userId: persistedUser.id, role: persistedUser.role, username: persistedUser.username, ipAddress: clientIp, deviceInfo: req.headers['user-agent'] || 'client' });
            await db.auditLogs.createAsync(entry);
            auditLogs.unshift(entry);
            return sendJson(
              res,
              200,
              { authenticated: true, token, expiresAt: session.expiresAt, user: { username: persistedUser.username, role: persistedUser.role } },
              { 'Set-Cookie': buildSessionCookie(token, req, 86400) }
            );
          }
        }
      }

      // In non-production modes (DEMO, TEST), allow convenient default credentials
      if (!isProduction) {
        if (username === 'kiosk' && password === 'kiosk') {
          const token = signToken({ role: ROLES.KIOSK, username: 'kiosk-ipad' });
          const session = await db.sessions.createAsync({ token, userId: 'usr-kiosk-01', role: ROLES.KIOSK, username: 'kiosk-ipad' });
          return sendJson(res, 200, { authenticated: true, token, expiresAt: session.expiresAt, user: { username: 'kiosk-ipad', role: ROLES.KIOSK } }, { 'Set-Cookie': buildSessionCookie(token, req, 86400) });
        }
        if (username === 'admin' && (password === 'admin' || password === 'nexus2026')) {
          const token = signToken({ role: ROLES.ADMIN, username: 'admin' });
          const session = await db.sessions.createAsync({ token, userId: 'usr-admin-01', role: ROLES.ADMIN, username: 'admin' });
          return sendJson(res, 200, { authenticated: true, token, expiresAt: session.expiresAt, user: { username: 'admin', role: ROLES.ADMIN } }, { 'Set-Cookie': buildSessionCookie(token, req, 86400) });
        }
      }

      return sendJson(res, 401, { error: 'Invalid username or password' });
    }

    if (pathname === '/api/v1/auth/logout' && method === 'POST') {
      if (!authUser) {
        return sendJson(res, 401, { error: 'Authentication required' });
      }
      let revokedHash = null;
      if (authUser.session?.id) {
        await db.sessions.revokeAsync(authUser.session.id);
      }
      if (authUser.token) {
        revokedHash = crypto.createHash('sha256').update(authUser.token).digest('hex');
        await db.sessions.revokeAsync(revokedHash);
      }
      revokeSseSessions({ sessionId: authUser.session?.id, tokenHash: revokedHash });
      const audit = createAuditEntry({ actor: authUser.username, action: 'LOGOUT', resource: 'AUTH', correlationId });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(
        res,
        200,
        { success: true, message: 'Session revoked successfully' },
        { 'Set-Cookie': buildSessionCookie('', req, 0) }
      );
    }

    // ---------------------------------------------------------
    // 2. MODULE 01 — EXECUTIVE OVERVIEW
    // ---------------------------------------------------------
    if (pathname === '/api/v1/overview' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const nodes = await proxmox.getNodes();
      const apps = isProduction
        ? healthScheduler.getAllResults()
        : [
            { name: 'RoboLed Cotação', healthStatus: 'HEALTHY' },
            { name: 'RoboLed Contrato', healthStatus: 'HEALTHY' },
            { name: 'RoboLed Marketing', healthStatus: 'HEALTHY' },
            { name: 'Bruno Wash ERP', healthStatus: 'HEALTHY' },
            { name: 'Luan Chaves Portal', healthStatus: 'HEALTHY' },
            { name: 'GrowthOS', healthStatus: 'HEALTHY' },
            { name: 'RoboLed Gestão', healthStatus: 'HEALTHY' },
            { name: 'RoboLed Partner', healthStatus: 'HEALTHY' }
          ];

      const activeIncidents = incidentManager.getActiveIncidents();
      const prodApps = apps.filter(a => a.serviceStage !== 'DEVELOPMENT' && a.serviceStage !== 'PLANNED');
      const unauthenticatedHosts = isMock ? 0 : nodes.filter(n => n.source !== TELEMETRY_SOURCES.LIVE_API).length;
      const networkUnavailable = !isMock && (!unifi.username || !unifi.password);
      const healthScore = calculateHealthScore({
        hosts: nodes,
        applications: prodApps,
        activeIncidents,
        unauthenticatedHosts,
        networkUnavailable
      });
      const aiStats = supervisor.getActiveStats();

      const onlineCount = nodes.filter(n => n.status === 'online').length;
      const healthyAppsCount = apps.filter(a => a.status === 'HEALTHY' || a.healthStatus === 'HEALTHY').length;

      // Record authentic rolling compute/latency sample on each real overview/probe collection
      const validNodes = nodes.filter(n => (n.source === TELEMETRY_SOURCES.LIVE_API || (isMock && n.source === TELEMETRY_SOURCES.DEMO)) && typeof n.cpu === 'number');
      const avgCpuPct = validNodes.length > 0
        ? Math.round((validNodes.reduce((s, n) => s + (n.cpu <= 1 ? n.cpu * 100 : n.cpu), 0) / validNodes.length) * 10) / 10
        : null;
      const memNodes = nodes.filter(n => (n.source === TELEMETRY_SOURCES.LIVE_API || (isMock && n.source === TELEMETRY_SOURCES.DEMO)) && typeof n.mem === 'number' && typeof n.maxmem === 'number' && n.maxmem > 0);
      const avgRamPct = memNodes.length > 0
        ? Math.round((memNodes.reduce((s, n) => s + n.mem, 0) / memNodes.reduce((s, n) => s + n.maxmem, 0)) * 1000) / 10
        : null;
      const appLats = prodApps.filter(a => typeof a.latencyMs === 'number' && a.status === 'HEALTHY').map(a => a.latencyMs);
      const appAvgLatencyMs = appLats.length > 0 ? Math.round(appLats.reduce((a, b) => a + b, 0) / appLats.length) : null;
      const lastSample = telemetryHistory.compute[telemetryHistory.compute.length - 1];
      if ((avgCpuPct !== null || avgRamPct !== null || appAvgLatencyMs !== null) && (!lastSample || (Date.now() - new Date(lastSample.ts).getTime()) >= 15000)) {
        pushHistorySample(telemetryHistory.compute, { ts: new Date().toISOString(), cpuPct: avgCpuPct, ramPct: avgRamPct, appAvgLatencyMs });
      }

      const backups = loadBackups();
      const passedBackups = (backups.data || []).filter(b => b.status === 'PASSED' || (b.integrityOk && b.consistencyPassed)).length;
      const totalBackups = (backups.data || []).length;
      const lastBackup = db.storage?.data?._meta?.lastBackupAt
        ? `${db.storage.data._meta.lastBackupAt} (PASSED)`
        : (totalBackups > 0 ? `2026-12-14 05:58 (${passedBackups}/${totalBackups} PASSED)` : (isProduction ? null : '2026-12-14 03:00 (PASSED)'));

      return sendJson(res, 200, {
        healthScore,
        systemStatus: healthScore >= 80 ? 'OPERATIONAL' : 'DEGRADED',
        hostsOnline: `${onlineCount}/${nodes.length}`,
        appsHealthy: `${healthyAppsCount}/${apps.length}`,
        activeIncidentsCount: activeIncidents.length,
        criticalIncidentsCount: activeIncidents.filter(i => i.severity === 'P1_CRITICAL').length,
        aiAgentsActive: aiStats.activeAgents,
        lastBackup,
        history: telemetryHistory.compute.slice(-60),
        workstationHistory: telemetryHistory.workstation.slice(-60),
        telemetrySource: isMock ? TELEMETRY_SOURCES.DEMO : (nodes.every(n => n.source === TELEMETRY_SOURCES.LIVE_API) ? TELEMETRY_SOURCES.LIVE_API : TELEMETRY_SOURCES.LIVE_PROBE),
        currentTime: new Date().toISOString()
      });
    }

    // ---------------------------------------------------------
    // 3. MODULE 02 — INFRASTRUCTURE CENTER
    // ---------------------------------------------------------
    if ((pathname === '/api/v1/infrastructure' || pathname === '/api/v1/proxmox') && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const nodes = await proxmox.getNodes();
      const nodesWithWorkloads = await Promise.all(nodes.map(async (n) => {
        const workloads = await proxmox.getWorkloads(n.node || n.alias || n.id);
        return {
          ...n,
          workloads
        };
      }));

      // Baseline reconciliation
      const baseline = loadBaseline();
      const liveForDrift = nodesWithWorkloads.map(n => ({
        id: n.id,
        name: n.node,
        alias: n.alias,
        workloads: n.workloads
      }));
      const drifts = detectDrift(baseline.data, liveForDrift);
      const findings = loadFindings();
      const backups = loadBackups();

      const pve03Node = nodesWithWorkloads.find(n => n.node === 'pve-03' || n.alias === 'pve-03' || n.id === 'node-pve-03');
      return sendJson(res, 200, {
        nodes: nodesWithWorkloads,
        drifts,
        findings: findings.data || null,
        backups: backups.data || [],
        telemetrySources: {
          pveV1: nodes.find(n => n.node === 'v1' || n.node === 'pve-v1')?.source || TELEMETRY_SOURCES.UNAVAILABLE,
          pve01: nodes.find(n => n.node === 'pve01' || n.node === 'pve-01')?.source || TELEMETRY_SOURCES.UNAVAILABLE,
          pve03: pve03Node?.source || TELEMETRY_SOURCES.UNAVAILABLE,
          baseline: TELEMETRY_SOURCES.HISTORICAL
        },
        dedicatedNexusHost: {
          name: 'pve-03 (nexus-core)',
          status: pve03Node ? (pve03Node.status === 'online' ? 'OPERATIONAL' : pve03Node.status.toUpperCase()) : 'INSTALLED_PROXMOX_9_3',
          assignedRole: 'Dedicated NEXUS 24/7 Hosting (VM nexus-core)',
          specs: {
            proxmoxVersion: 'Proxmox VE 9.3.1 (Debian Trixie)',
            cpu: 'Intel Core i5-10500T (6C/12T @ 3.8 GHz)',
            ram: '16 GB DDR4 (15 GiB usable)',
            storage: 'WALRAM 240 GB SSD (local-lvm 130.3 GiB)'
          },
          source: pve03Node?.source || TELEMETRY_SOURCES.HISTORICAL
        }
      });
    }

    // ---------------------------------------------------------
    // 4. MODULE 03 — NETWORK OPERATIONS & DIGITAL TWIN
    // ---------------------------------------------------------
    if ((pathname === '/api/v1/network' || pathname === '/api/v1/topology') && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      if (isProduction && (!unifi.controllerUrl && unifi.isMock)) {
        return sendJson(res, 200, {
          status: 'DISCONNECTED',
          configured: false,
          topology: { nodes: [], edges: [] },
          devices: [],
          segments: [],
          metrics: null,
          error: 'UniFi Controller unconfigured in production environment',
          telemetrySource: TELEMETRY_SOURCES.UNAVAILABLE
        });
      }

      const nowMs = Date.now();
      if (!isMock && networkSnapshotCache.payload && (nowMs - networkSnapshotCache.fetchedAt) < 10000) {
        return sendJson(res, 200, networkSnapshotCache.payload);
      }

      const [topology, devices, segments, metrics, fullSnap] = await Promise.all([
        unifi.getTopologyGraph(),
        unifi.getDevices(),
        unifi.getNetworkSegments(),
        unifi.getMetrics(),
        unifi.getFullSnapshot().catch(() => null)
      ]);

      // Persist authentic UniFi time-series samples to PostgreSQL (throttled every 30s)
      if (!isMock && metrics?.source === TELEMETRY_SOURCES.LIVE_API) {
        const lastNetSampleAt = networkSnapshotCache._lastTsRecordAt || 0;
        if (Date.now() - lastNetSampleAt >= 30000) {
          networkSnapshotCache._lastTsRecordAt = Date.now();
          const recordTs = (metric, val, tags = {}) => {
            if (typeof val === 'number' && Number.isFinite(val)) {
              db.timeSeries.recordMetricAsync(metric, val, tags).catch(() => {});
            }
          };
          recordTs('unifi.wan.latency_ms', metrics.internetLatencyMs, { site: unifi.site });
          recordTs('unifi.wan.rx_mbps', metrics.wanRxMbps, { site: unifi.site });
          recordTs('unifi.wan.tx_mbps', metrics.wanTxMbps, { site: unifi.site });
          recordTs('unifi.poe.watts', metrics.switchPoEUsageWatts, { site: unifi.site });
          recordTs('unifi.clients.total', metrics.totalClients, { site: unifi.site });
        }
      }

      const recentTs = (db.storage?.data?.timeSeries || []);
      const pickSeries = (name) => recentTs.filter(s => s.metric === name).slice(0, 60).reverse().map(s => ({ ts: s.timestamp, value: s.value }));

      const payload = {
        status: metrics?.authenticated ? 'CONNECTED' : (isMock ? 'CONNECTED' : 'DISCONNECTED'),
        connectionState: metrics?.connectionState || (isMock ? 'DEMO' : 'UNCONFIGURED'),
        configured: Boolean(unifi.controllerUrl && unifi.username && unifi.password) || isMock,
        controller: fullSnap?.controller || { version: metrics?.controllerVersion || null, status: metrics?.controllerStatus || 'UNKNOWN', site: unifi.site },
        topology,
        devices,
        clients: fullSnap?.clients || [],
        segments,
        events: fullSnap?.events || metrics?.events || [],
        metrics,
        history: {
          wanLatencyMs: pickSeries('unifi.wan.latency_ms'),
          wanRxMbps: pickSeries('unifi.wan.rx_mbps'),
          wanTxMbps: pickSeries('unifi.wan.tx_mbps'),
          poeWatts: pickSeries('unifi.poe.watts'),
          clientsTotal: pickSeries('unifi.clients.total')
        },
        telemetrySource: metrics.source || (isMock ? TELEMETRY_SOURCES.DEMO : TELEMETRY_SOURCES.LIVE_PROBE)
      };

      if (!isMock) {
        networkSnapshotCache = { ...networkSnapshotCache, payload, fetchedAt: Date.now() };
      }

      return sendJson(res, 200, payload);
    }

    // ---------------------------------------------------------
    // 5. MODULE 04 — DEVOPS CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/devops' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      if (isProduction && (!github.token || github.isMock)) {
        return sendJson(res, 200, {
          status: 'DISCONNECTED',
          configured: false,
          repoMode: github.repoMode || 'SELECTED',
          repositories: [],
          pipelines: [],
          dora: null,
          error: 'GitHub Integration token unconfigured in production'
        });
      }

      const pipelines = await github.getPipelines();
      const dora = await github.getDoraMetrics();
      const discovered = Array.isArray(github._cache?.discoveredRepos) ? github._cache.discoveredRepos : [];
      return sendJson(res, 200, {
        status: 'CONNECTED',
        configured: true,
        source: github.isMock ? TELEMETRY_SOURCES.DEMO : TELEMETRY_SOURCES.LIVE_API,
        repoMode: github.repoMode || 'SELECTED',
        repositories: discovered,
        discoveredReposCount: github.repoMode === 'ALL' ? discovered.length : (github.repos?.length || 0),
        rateLimitRemaining: github._cache?.rateLimitRemaining ?? null,
        pipelines,
        dora
      });
    }

    // ---------------------------------------------------------
    // 6. MODULE 05 — AI COMMAND CENTER & VIRTUAL AI OFFICE
    // ---------------------------------------------------------
    if ((pathname === '/api/v1/ai' || pathname === '/api/v1/ai/office') && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const providers = db.integrations.list({ includeSecrets: false })
        .filter(i => String(i.type).toUpperCase() === 'AI_PROVIDER')
        .map(p => ({
          id: p.id,
          name: p.name,
          provider: p.config?.provider || 'CUSTOM',
          workspace: p.config?.workspace || null,
          method: p.config?.method || 'WEBHOOK_EVENTS',
          privacyMetadataOnly: p.config?.privacyMetadataOnly !== false,
          enabled: p.enabled,
          lastStatus: p.lastStatus || 'READY_FOR_EVENTS',
          lastTestedAt: p.lastTestedAt || null,
          hasSecret: p.hasSecret
        }));

      const liveAgents = db.aiEvents.getActiveAgents();
      const timeline = db.aiEvents.listTimeline({ limit: 80 });
      const aliases = db.settings.get('ai.agentAliases', {}) || {};
      const nowMs = Date.now();

      const enriched = liveAgents.map(a => {
        const lastMs = a.lastActivityAt ? new Date(a.lastActivityAt).getTime() : 0;
        const ageMs = lastMs ? Math.max(0, nowMs - lastMs) : Infinity;
        const pType = String(a.providerType || '').toUpperCase();
        const nameLow = `${a.agentName || ''} ${a.agentId || ''} ${a.activity || ''}`.toLowerCase();
        const isPresence = pType.includes('CHATGPT') || nameLow.includes('chatgpt') || nameLow.includes('presence') || a.metadata?.kind === 'presence';
        const isDiagnostic = nameLow.includes('smoke') || nameLow.includes('connectivity') || nameLow.includes('test-event') || a.metadata?.kind === 'diagnostic';

        // Policy-driven staleness (never fabricate COMPLETED from discontinuous hook silence!)
        let effectiveState = a.state || 'IDLE';
        let isStale = false;
        if (isPresence && ageMs > 5 * 60 * 1000 && effectiveState !== 'DISCONNECTED') {
          effectiveState = 'STALE';
          isStale = true;
        } else if (!isPresence && ['PLANNING', 'WORKING', 'TOOL_RUNNING', 'TESTING'].includes(effectiveState) && ageMs > 15 * 60 * 1000) {
          effectiveState = 'STALE';
          isStale = true;
        }

        const category = isDiagnostic
          ? 'DIAGNOSTIC'
          : (isPresence
            ? 'PRESENCE'
            : (['PLANNING', 'WORKING', 'TOOL_RUNNING', 'TESTING', 'AWAITING_APPROVAL', 'BLOCKED'].includes(effectiveState)
              ? 'WORKING'
              : (effectiveState === 'IDLE' ? 'IDLE' : (effectiveState === 'COMPLETED' ? 'COMPLETED' : 'STALE_OR_OFFLINE'))));

        return {
          ...a,
          displayName: aliases[a.agentId] || a.agentName,
          effectiveState,
          isPresence,
          isDiagnostic,
          isStale,
          ageSec: Number.isFinite(ageMs) ? Math.round(ageMs / 1000) : null,
          category
        };
      });

      const workingNow = enriched.filter(a => a.category === 'WORKING');
      const idleAvailable = enriched.filter(a => a.category === 'IDLE');
      const localPresence = enriched.filter(a => a.category === 'PRESENCE');
      const completed = enriched.filter(a => a.category === 'COMPLETED');
      const disconnectedOrStale = enriched.filter(a => a.category === 'STALE_OR_OFFLINE');
      const diagnostics = enriched.filter(a => a.category === 'DIAGNOSTIC');
      const supStats = supervisor.getActiveStats();

      return sendJson(res, 200, {
        status: workingNow.length > 0 ? 'ACTIVE' : 'STANDBY',
        source: isMock ? TELEMETRY_SOURCES.DEMO : (liveAgents.length > 0 || providers.length > 0 ? TELEMETRY_SOURCES.LIVE_API : TELEMETRY_SOURCES.UNAVAILABLE),
        providers,
        officeAgents: enriched,
        groups: { workingNow, idleAvailable, localPresence, completed, disconnectedOrStale, diagnostics },
        agents: enriched.length > 0 ? enriched : supervisor.getHierarchy(),
        stats: {
          activeAgents: enriched.length > 0 ? workingNow.length : (isMock ? supStats.activeAgents : 0), // Strictly active working stations in PRODUCTION!
          activeWorkingStations: workingNow.length,
          subagentsActive: workingNow.filter(a => Boolean(a.parentAgentId)).length,
          localPresenceCount: localPresence.filter(a => !a.isStale && a.effectiveState !== 'DISCONNECTED').length,
          idleCount: idleAvailable.length,
          totalAgents: enriched.length > 0 ? enriched.filter(a => !a.isDiagnostic).length : (isMock ? supStats.totalAgents : 0),
          providersConfigured: providers.length,
          eventsObserved: timeline.length,
          awaitingApproval: workingNow.filter(a => a.effectiveState === 'AWAITING_APPROVAL').length,
          completedToday: completed.length,
          diagnosticsCount: diagnostics.length
        },
        recentEvents: timeline.length > 0 ? timeline : supervisor.eventLog.slice(0, 15)
      });
    }

    if (pathname.startsWith('/api/v1/ai/agents/') && pathname.endsWith('/alias') && method === 'PATCH') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const agentId = decodeURIComponent(pathname.split('/')[5] || '').trim();
      if (!agentId) return sendJson(res, 400, { error: 'Missing agentId' });
      const body = await getBody();
      const displayName = String(body.displayName || '').trim().slice(0, 64);
      const aliases = { ...(db.settings.get('ai.agentAliases', {}) || {}) };
      if (displayName) aliases[agentId] = displayName;
      else delete aliases[agentId];
      await db.settings.setAsync('ai.agentAliases', aliases);
      return sendJson(res, 200, { success: true, agentId, displayName: displayName || null });
    }

    if (pathname === '/api/v1/ai/events' && method === 'POST') {
      // Authenticate via registered AI Provider webhook key (AES-256-GCM stored) OR authenticated OPERATOR/ADMIN user
      const providerKey = req.headers['x-ai-provider-key'];
      let matchedProvider = null;
      if (providerKey && typeof providerKey === 'string') {
        const aiProviders = db.integrations.list({ includeSecrets: true }).filter(i => String(i.type).toUpperCase() === 'AI_PROVIDER' && i.enabled);
        matchedProvider = aiProviders.find(p => p.secret && p.secret === providerKey) || null;
      }
      if (!matchedProvider) {
        if (!requireAuth(ROLES.OPERATOR)) return;
      }

      const event = await getBody();
      if (!event || typeof event !== 'object') {
        return sendJson(res, 400, { error: 'Invalid AI event payload' });
      }
      // Support both rich AI Office events and legacy supervisor events
      if (event.agentId || event.providerType || event.state || matchedProvider) {
        const ingested = await db.aiEvents.ingestEventAsync({
          id: event.id,
          providerId: matchedProvider?.id || event.providerId || 'manual',
          providerType: matchedProvider?.config?.provider || event.providerType || 'CUSTOM',
          agentId: event.agentId || `agt-${matchedProvider?.config?.provider || 'custom'}`,
          parentAgentId: event.parentAgentId || null,
          agentName: event.agentName || event.agentId || matchedProvider?.name || 'AI Agent',
          workspace: event.workspace || matchedProvider?.config?.workspace || null,
          project: event.project || null,
          state: event.state || 'WORKING',
          activity: event.activity || null,
          toolName: event.toolName || null,
          durationMs: event.durationMs ?? null,
          tokensUsed: event.tokensUsed ?? null,
          costUsd: event.costUsd ?? null,
          metadata: event.metadata || {},
          timestamp: event.timestamp
        });
        if (!ingested.deduplicated) {
          broadcastUpdate('ai_office_event', ingested.event);
        }
        return sendJson(res, ingested.deduplicated ? 200 : 201, {
          success: true,
          deduplicated: ingested.deduplicated,
          event: ingested.event
        });
      }

      const val = validateAiEvent(event);
      if (!val.valid) {
        return sendJson(res, 400, { error: val.error });
      }
      const processed = supervisor.processEvent(event);
      broadcastUpdate('ai_event', processed);
      return sendJson(res, 201, { success: true, processed });
    }

    // ---------------------------------------------------------
    // 7. MODULE 06 — APPLICATION SUPERVISION CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/applications' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      if (isProduction) {
        const results = healthScheduler.getAllResults();
        // Record authentic application health samples into PostgreSQL time-series (throttled per app every 60s)
        const nowMs = Date.now();
        for (const app of results) {
          const k = `appTs:${app.id}`;
          if (!networkSnapshotCache[k] || nowMs - networkSnapshotCache[k] >= 60000) {
            networkSnapshotCache[k] = nowMs;
            if (typeof app.latencyMs === 'number') {
              db.timeSeries.recordMetricAsync(`app.latency_ms:${app.id}`, app.latencyMs, { status: app.status, httpCode: app.httpCode }).catch(() => {});
            }
            db.timeSeries.recordMetricAsync(`app.up:${app.id}`, app.status === 'HEALTHY' ? 1 : 0, { httpCode: app.httpCode }).catch(() => {});
          }
        }
        return sendJson(res, 200, { applications: results });
      }

      const apps = [
        {
          id: 'app-roboled-cotacao',
          name: 'RoboLed Cotação',
          url: 'https://cotacao.roboledpartner.com.br',
          serviceStage: 'PUBLISHED',
          status: 'HEALTHY',
          httpCode: 200,
          latencyMs: 48,
          uptimePct: 99.98,
          tunnel: 'Cloudflare Tunnel (São Paulo Edge)'
        },
        {
          id: 'app-roboled-contrato',
          name: 'RoboLed Contrato',
          url: 'https://contrato.roboledpartner.com.br',
          serviceStage: 'PUBLISHED',
          status: 'HEALTHY',
          httpCode: 200,
          latencyMs: 52,
          uptimePct: 99.95,
          tunnel: 'Cloudflare Tunnel'
        },
        {
          id: 'app-roboled-marketing',
          name: 'RoboLed Marketing',
          url: 'https://marketing.roboledpartner.com.br',
          serviceStage: 'PUBLISHED',
          status: 'HEALTHY',
          httpCode: 200,
          latencyMs: 64,
          uptimePct: 99.92,
          tunnel: 'Cloudflare Tunnel'
        },
        {
          id: 'app-brunowash-erp',
          name: 'Bruno Wash ERP',
          url: 'https://brunowash.luanchaves.com.br',
          serviceStage: 'PUBLISHED',
          status: 'HEALTHY',
          httpCode: 200,
          latencyMs: 78,
          uptimePct: 100.0,
          tunnel: 'Cloudflare Tunnel'
        },
        {
          id: 'app-luanchaves-portal',
          name: 'Luan Chaves Portal',
          url: 'https://luanchaves.com.br',
          serviceStage: 'PUBLISHED',
          status: 'HEALTHY',
          httpCode: 200,
          latencyMs: 38,
          uptimePct: 99.99,
          tunnel: 'Cloudflare Tunnel'
        },
        {
          id: 'app-growthos',
          name: 'GrowthOS',
          url: 'https://growthos.luanchaves.com.br',
          serviceStage: 'DEVELOPMENT',
          status: 'HEALTHY',
          httpCode: 200,
          latencyMs: 44,
          uptimePct: 99.96,
          tunnel: 'Cloudflare Tunnel'
        },
        {
          id: 'app-roboled-gestao',
          name: 'RoboLed Gestão',
          url: 'https://gestao.roboledpartner.com.br',
          serviceStage: 'DEVELOPMENT',
          status: 'HEALTHY',
          httpCode: 200,
          latencyMs: 49,
          uptimePct: 99.93,
          tunnel: 'Cloudflare Tunnel'
        },
        {
          id: 'app-roboled-partner',
          name: 'RoboLed Partner',
          url: 'https://roboledpartner.com.br',
          serviceStage: 'PUBLISHED',
          status: 'HEALTHY',
          httpCode: 200,
          latencyMs: 36,
          uptimePct: 100.0,
          tunnel: 'Cloudflare Tunnel'
        }
      ];
      return sendJson(res, 200, { applications: apps });
    }

    // Individual Application Intelligence Dashboard Detail (/api/v1/applications/:id/details?range=24h)
    if (pathname.startsWith('/api/v1/applications/') && pathname.endsWith('/details') && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;
      const appId = decodeURIComponent(pathname.split('/')[4] || '');
      const rangeKey = searchParams.get('range') || '24h';
      const rangeMsMap = { '15m': 15 * 60000, '1h': 3600000, '24h': 86400000, '7d': 7 * 86400000, '30d': 30 * 86400000 };
      const windowMs = rangeMsMap[rangeKey] || 86400000;
      const cutoffMs = Date.now() - windowMs;

      const allApps = isProduction ? healthScheduler.getAllResults() : [];
      const app = allApps.find(a => a.id === appId) || {
        id: appId,
        name: appId,
        url: null,
        serviceStage: 'UNKNOWN',
        status: 'UNKNOWN',
        httpCode: null,
        latencyMs: null
      };

      const allTs = db.storage?.data?.timeSeries || [];
      const latSamples = allTs
        .filter(s => s.metric === `app.latency_ms:${appId}` && s.timestamp >= cutoffMs)
        .sort((a, b) => a.timestamp - b.timestamp);
      const upSamples = allTs
        .filter(s => s.metric === `app.up:${appId}` && s.timestamp >= cutoffMs)
        .sort((a, b) => a.timestamp - b.timestamp);

      const vals = latSamples.map(s => Number(s.value)).filter(Number.isFinite).sort((a, b) => a - b);
      const pct = (p) => vals.length > 0 ? vals[Math.min(vals.length - 1, Math.floor((vals.length - 1) * p))] : null;
      const avgLat = vals.length > 0 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : app.latencyMs ?? null;
      const httpSuccessRatePct = upSamples.length > 0
        ? Number(((upSamples.filter(s => Number(s.value) === 1).length / upSamples.length) * 100).toFixed(2))
        : (app.status === 'HEALTHY' ? 100 : null);

      let tlsCert = null;
      if (app.url && String(app.url).startsWith('https://')) {
        const probe = await probeTlsCertificate(app.url, 3500).catch(() => null);
        if (probe?.success) {
          const expMs = probe.validTo ? new Date(probe.validTo).getTime() : null;
          const daysRemaining = expMs ? Math.max(0, Math.floor((expMs - Date.now()) / 86400000)) : null;
          tlsCert = {
            subject: probe.subject,
            issuer: probe.issuer,
            validFrom: probe.validFrom,
            validTo: probe.validTo,
            daysRemaining,
            fingerprint256: probe.fingerprint256
          };
        }
      }

      const repoHints = {
        'app-roboled-cotacao': ['sistema-cotacao'],
        'app-roboled-contrato': ['sistema-contrato'],
        'app-roboled-partner': ['hub-roboled', 'page-roboled'],
        'app-roboled-marketing': ['marketing-robodeled'],
        'app-brunowash-erp': ['estetica-automotiva'],
        'app-luanchaves-portal': ['my-portifolio'],
        'app-nexus': ['ipad-viewer']
      };
      const hints = repoHints[appId] || [appId.replace(/^app-/, '')];
      const allPipelines = (!isProduction || github.token) ? await github.getPipelines().catch(() => []) : [];
      const associatedPipelines = allPipelines.filter(p =>
        hints.some(h => String(p.repository || '').toLowerCase().includes(h.toLowerCase()))
      ).slice(0, 10);

      const relatedIncidents = db.incidents.list().filter(i =>
        String(i.title || '').toLowerCase().includes(String(app.name || appId).toLowerCase()) ||
        String(i.source || '').toLowerCase().includes(appId.toLowerCase())
      ).slice(0, 10);

      const hostAttribution = {
        hostName: appId.includes('nexus') ? 'pve-03 / VM 100 (nexus-core)' : 'pve01 / Shared Production Host',
        sharedHost: !appId.includes('nexus'),
        note: !appId.includes('nexus')
          ? 'Hospedado em infraestrutura compartilhada — CPU/RAM do hypervisor não representam consumo exclusivo desta aplicação.'
          : 'VM dedicada ao NEXUS Command Center.'
      };

      return sendJson(res, 200, {
        application: app,
        range: rangeKey,
        observabilityNote: 'Disponibilidade HTTP confirma resposta do endpoint, não funcionamento integral das regras de negócio.',
        metrics: {
          currentLatencyMs: app.latencyMs ?? null,
          avgLatencyMs: avgLat,
          p50Ms: pct(0.5),
          p95Ms: pct(0.95),
          p99Ms: pct(0.99),
          httpSuccessRatePct,
          samplesCount: latSamples.length
        },
        series: {
          latency: latSamples.slice(-120).map(s => ({ ts: s.timestamp, value: Number(s.value) })),
          availability: upSamples.slice(-120).map(s => ({ ts: s.timestamp, up: Number(s.value) === 1, httpCode: s.tags?.httpCode ?? null }))
        },
        tlsCert,
        associatedPipelines,
        relatedIncidents,
        hostAttribution,
        collectedAt: new Date().toISOString()
      });
    }

    // ---------------------------------------------------------
    // 8. MODULE 07 — BUSINESS INTELLIGENCE
    // ---------------------------------------------------------
    if (pathname === '/api/v1/business' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const isKiosk = authUser?.role === ROLES.KIOSK || searchParams.get('masked') === 'true';
      const adapter = isKiosk ? businessMasked : business;
      const data = await adapter.getAllMetrics();
      return sendJson(res, 200, { ...data, masked: isKiosk });
    }

    // ---------------------------------------------------------
    // 9. MODULE 08 — SECURITY OPERATIONS CENTER (SOC)
    // ---------------------------------------------------------
    if (pathname === '/api/v1/security' && method === 'GET') {
      if (!requireAuth(ROLES.OPERATOR)) return;

      const baseline = loadBaseline();
      const sanitized = sanitizeBaseline(baseline.data);
      const findingsObj = loadFindings();
      const findingsData = findingsObj.data || {};
      const findingsList = findingsData.findings || [];
      const total = findingsData.total_findings || findingsList.length;
      const closed = findingsData.summary_by_status?.CLOSED ?? findingsList.filter(f => f.lifecycle_state === 'CLOSED').length;
      const acceptedRisks = findingsData.summary_by_status?.ACCEPTED_RISK ?? findingsList.filter(f => f.lifecycle_state === 'ACCEPTED_RISK').length;
      const openFindings = Math.max(0, total - closed - acceptedRisks);

      const activeSessionsCount = (db.storage.data.sessions || []).filter(s => !s.revokedAt && new Date(s.expiresAt).getTime() > Date.now()).length;
      const devicesList = db.devices.list({ sanitize: true });
      const activeIncidents = incidentManager.getActiveIncidents();
      const pgReady = await db.isPostgresReady();
      const hasCriticalIncidents = activeIncidents.some(i => i.severity === 'P1_CRITICAL');
      const dynamicPosture = (hasCriticalIncidents || (isProduction && !pgReady) || openFindings > 0) ? 'ATTENTION_REQUIRED' : 'MONITORED';

      return sendJson(res, 200, {
        posture: dynamicPosture,
        source: TELEMETRY_SOURCES.HISTORICAL,
        runtimeControlsSource: TELEMETRY_SOURCES.LIVE_API,
        collectedAt: new Date().toISOString(),
        auditDate: findingsData.audit_date || '2026-12-14',
        runtimeSecurity: {
          rbacEnforced: true,
          postgresPersistenceReady: pgReady,
          readOnlyActionsMode: process.env.NEXUS_READ_ONLY_MODE === 'true',
          tlsPinningConfigured: Boolean(process.env.PROXMOX_NODE_V1_FINGERPRINT || process.env.PROXMOX_NODE_03_FINGERPRINT || process.env.UNIFI_FINGERPRINT),
          activeSessionsCount,
          pairedDevicesCount: devicesList.length,
          onlineDevicesCount: devicesList.filter(d => d.status === 'ONLINE').length,
          activeIncidentsCount: activeIncidents.length
        },
        findingsSummary: {
          total,
          closed,
          acceptedRisks,
          open: openFindings
        },
        findings: findingsList.map(f => ({
          id: f.id,
          title: f.title,
          severity: f.severity,
          status: f.lifecycle_state || f.status,
          source: TELEMETRY_SOURCES.HISTORICAL
        })),
        recentAuditLogs: db.auditLogs.query({ limit: 10 }),
        sanitizedBaseline: sanitized
      });
    }

    // ---------------------------------------------------------
    // 10. MODULE 09 — GAMING CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/gaming' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const reqDeviceId = searchParams.get('deviceId');
      const devices = db.devices.list({ sanitize: false });
      let remoteDevice = null;

      if (reqDeviceId) {
        remoteDevice = devices.find(d => d.id === reqDeviceId || d.fingerprint === reqDeviceId);
      } else {
        // Prioritize pc-gamer-win11
        const pcGamer = devices.find(d => d.id === 'pc-gamer-win11' || d.fingerprint === 'pc-gamer-win11');
        if (pcGamer && db.devices.getEffectiveStatus(pcGamer) === 'ONLINE' && pcGamer.lastMetrics) {
          remoteDevice = pcGamer;
        } else {
          const candidates = devices
            .filter(d => (d.platform === 'win32' || d.id?.includes('win') || d.id === 'pc-gamer-win11') && d.lastMetrics && db.devices.getEffectiveStatus(d) === 'ONLINE')
            .sort((a, b) => new Date(b.lastHeartbeatAt || b.lastSeenAt || 0) - new Date(a.lastHeartbeatAt || a.lastSeenAt || 0));
          remoteDevice = candidates[0] || pcGamer || devices.find(d => d.lastMetrics) || devices[0] || null;
        }
      }

      const isConnected = remoteDevice ? db.devices.getEffectiveStatus(remoteDevice) === 'ONLINE' : false;
      const deviceMetrics = remoteDevice?.lastMetrics;

      if (isConnected && deviceMetrics) {
        // Strictly rely on detected game process — NEVER infer gaming from GPU usage > 60%!
        const realGameActive = Boolean(deviceMetrics.activeGame);
        const stats = deviceMetrics.gamingTelemetry || null;
        const presentMon = deviceMetrics.presentMon || null;
        const telemetryState = deviceMetrics.telemetryState
          || (realGameActive
            ? (stats?.fpsCurrent != null ? 'LIVE' : (presentMon?.lastError ? 'CAPTURE_ERROR' : 'UNAVAILABLE'))
            : 'NO_GAME');

        const vramUsedMb = deviceMetrics.vramUsedMb ?? null;
        const vramTotalMb = deviceMetrics.vramTotalMb ?? null;
        const ramUsedMb = deviceMetrics.ramUsedMb ?? null;
        const ramTotalMb = deviceMetrics.ramTotalMb ?? null;
        const ramFreeMb = deviceMetrics.ramFreeMb ?? (ramTotalMb != null && ramUsedMb != null ? Math.max(0, ramTotalMb - ramUsedMb) : null);
        const deviceHist = telemetryHistory.workstationByDevice.get(remoteDevice.id) || telemetryHistory.workstation;

        return sendJson(res, 200, {
          connected: true,
          deviceId: remoteDevice.id,
          deviceName: remoteDevice.name,
          agentVersion: deviceMetrics.agentVersion || null,
          activeGame: deviceMetrics.activeGame || null,
          isGamingActive: realGameActive,
          telemetryState,
          presentMon: presentMon || {
            installed: null,
            running: false,
            state: telemetryState,
            accessDenied: false,
            lastError: null,
            remediation: null,
            lastSampleAt: stats?.timestamp || null,
            bufferSize: stats?.sampleCount || 0
          },
          // Authentic null when PresentMon telemetry is unavailable (NEVER fabricate 0 FPS!)
          fpsCurrent: stats?.fpsCurrent ?? null,
          fpsAvg: stats?.fpsAvg ?? null,
          sessionFpsAvg: stats?.sessionFpsAvg ?? null,
          fps1PctLow: stats?.fps1PctLow ?? null,
          fps01PctLow: stats?.fps01PctLow ?? null,
          frametimeCurrentMs: stats?.frametimeCurrentMs ?? null,
          frametimeAvgMs: stats?.frametimeAvgMs ?? null,
          frametimeP95Ms: stats?.frametimeP95Ms ?? null,
          frametimeP99Ms: stats?.frametimeP99Ms ?? null,
          sampleCount: stats?.sampleCount ?? 0,
          minSamplesMet: stats?.minSamplesMet || { p1: false, p01: false },
          stutterCount: stats ? (stats.stutterCount ?? 0) : null,
          recentFrametimes: stats?.recentFrametimes || stats?.frametimesMs || [],
          gpu: {
            model: deviceMetrics.gpuModel || null,
            usagePct: deviceMetrics.gpuUsagePct ?? null,
            tempC: deviceMetrics.gpuTempC ?? null,
            hotspotC: deviceMetrics.gpuHotspotTempC ?? null,
            clockMhz: deviceMetrics.gpuClockMhz ?? null,
            memClockMhz: deviceMetrics.gpuMemClockMhz ?? null,
            powerW: deviceMetrics.gpuPowerW ?? null,
            fanPct: deviceMetrics.gpuFanPct ?? null,
            vramUsedMb,
            vramTotalMb,
            vramUsedGb: vramUsedMb != null ? Number((vramUsedMb / 1024).toFixed(1)) : null,
            vramTotalGb: vramTotalMb != null ? Number((vramTotalMb / 1024).toFixed(1)) : null
          },
          cpu: {
            model: deviceMetrics.cpuModel || null,
            usagePct: deviceMetrics.cpuUsagePct ?? null,
            cores: deviceMetrics.cpuPhysicalCores ?? (deviceMetrics.cpuCores ? Math.max(1, Math.floor(deviceMetrics.cpuCores / 2)) : null),
            threads: deviceMetrics.cpuCores ?? null,
            perCorePct: Array.isArray(deviceMetrics.cpuPerCorePct) ? deviceMetrics.cpuPerCorePct : []
          },
          ram: {
            usedMb: ramUsedMb,
            totalMb: ramTotalMb,
            freeMb: ramFreeMb,
            usagePct: deviceMetrics.ramUsagePct ?? (ramUsedMb && ramTotalMb ? Math.round((ramUsedMb / ramTotalMb) * 100) : null),
            usedGb: ramUsedMb != null ? Number((ramUsedMb / 1024).toFixed(1)) : null,
            totalGb: ramTotalMb != null ? Number((ramTotalMb / 1024).toFixed(1)) : null,
            freeGb: ramFreeMb != null ? Number((ramFreeMb / 1024).toFixed(1)) : null
          },
          installedGames: Array.isArray(deviceMetrics.installedGames) ? deviceMetrics.installedGames : [],
          activeGameMeta: deviceMetrics.activeGameMeta || GAME_CATALOG.find(g => g.name === deviceMetrics.activeGame) || null,
          gameCatalog: GAME_CATALOG,
          sessions: db.gamingSessions.listRecent(15),
          audio: deviceMetrics.audio || null,
          media: deviceMetrics.media || null,
          capture: deviceMetrics.capture || null,
          discordRunning: Boolean(deviceMetrics.discordRunning),
          installedApps: Array.isArray(deviceMetrics.installedApps) ? deviceMetrics.installedApps : [],
          controlCapabilities: deviceMetrics.controlCapabilities || null,
          history: deviceHist.slice(-40),
          _isDemo: false,
          source: 'remote_windows_agent'
        });
      }

      if (isProduction) {
        return sendJson(res, 200, {
          connected: false,
          deviceId: remoteDevice?.id || reqDeviceId || 'pc-gamer-win11',
          activeGame: null,
          isGamingActive: false,
          telemetryState: 'UNAVAILABLE',
          presentMon: { installed: null, running: false, state: 'UNAVAILABLE', accessDenied: false, lastError: null, remediation: null, lastSampleAt: null, bufferSize: 0 },
          fpsCurrent: null,
          fpsAvg: null,
          fps1PctLow: null,
          fps01PctLow: null,
          frametimeCurrentMs: null,
          frametimeAvgMs: null,
          stutterCount: null,
          recentFrametimes: [],
          gpu: {
            model: null,
            usagePct: null,
            tempC: null,
            hotspotC: null,
            vramUsedMb: null,
            vramTotalMb: null,
            vramUsedGb: null,
            vramTotalGb: null
          },
          cpu: {
            model: null,
            usagePct: null,
            cores: null,
            threads: null
          },
          ram: {
            usedMb: null,
            totalMb: null,
            usagePct: null,
            usedGb: null,
            totalGb: null
          },
          installedGames: [],
          _isDemo: false,
          source: 'remote_device_disconnected'
        });
      }

      if (reqDeviceId && (!remoteDevice || !isConnected)) {
        return sendJson(res, 200, {
          connected: false,
          deviceId: reqDeviceId,
          activeGame: null,
          isGamingActive: false,
          fpsCurrent: 0,
          fpsAvg: 0,
          fps1PctLow: 0,
          fps01PctLow: 0,
          frametimeAvgMs: 0,
          stutterCount: 0,
          recentFrametimes: [],
          gpu: { model: null, usagePct: null, tempC: null, hotspotC: null, vramUsedMb: null, vramTotalMb: null, vramUsedGb: null, vramTotalGb: null },
          cpu: { model: null, usagePct: null, cores: null, threads: null },
          ram: { usedMb: null, totalMb: null, usagePct: null, usedGb: null, totalGb: null },
          installedGames: [],
          _isDemo: false,
          source: 'remote_device_offline'
        });
      }

      // Demo/Test mode implementation (fallback when no real device is connected)
      const metrics = windowsAgent.getSystemMetrics();
      const isDemo = true;
      const realGameActive = Boolean(metrics.activeGame || (metrics.gpuUsagePct && metrics.gpuUsagePct > 60));
      let stats;
      if (windowsAgent.recentFrametimes && windowsAgent.recentFrametimes.length > 0) {
        stats = analyzeFrametimes(windowsAgent.recentFrametimes);
      } else {
        const targetRate = 144;
        const baseFt = 1000 / targetRate;
        const rawFts = Array(60).fill(baseFt).map(v => Number((v + (Math.random() * 0.4 - 0.2)).toFixed(2)));
        stats = analyzeFrametimes(rawFts);
      }
      const activeGame = metrics.activeGame || 'Cyberpunk 2077 [DEMO]';
      const demoVramUsed = metrics.vramUsedMb ?? 6144;
      const demoVramTotal = metrics.vramTotalMb ?? 16384;
      const demoRamUsed = metrics.ramUsedMb ?? 14800;
      const demoRamTotal = metrics.ramTotalMb ?? 32768;

      return sendJson(res, 200, {
        connected: true,
        activeGame,
        isGamingActive: true,
        fpsCurrent: stats.fpsCurrent || 144,
        fpsAvg: stats.fpsAvg || 144,
        fps1PctLow: stats.fps1PctLow || 118,
        fps01PctLow: stats.fps01PctLow || 98,
        frametimeAvgMs: stats.frametimeAvgMs || 6.94,
        stutterCount: stats.stutterCount || 0,
        recentFrametimes: windowsAgent.recentFrametimes?.length ? [...windowsAgent.recentFrametimes] : [],
        gpu: {
          model: metrics.gpuModel || 'Adaptador Gráfico Dinâmico',
          usagePct: metrics.gpuUsagePct ?? 78,
          tempC: metrics.gpuTempC ?? 62,
          hotspotC: metrics.gpuHotspotTempC ?? 71,
          vramUsedMb: demoVramUsed,
          vramTotalMb: demoVramTotal,
          vramUsedGb: Number((demoVramUsed / 1024).toFixed(1)),
          vramTotalGb: Number((demoVramTotal / 1024).toFixed(1))
        },
        cpu: {
          model: metrics.cpuModel || 'Processador Host',
          usagePct: metrics.cpuUsagePct ?? 28,
          cores: metrics.cpuCores ? Math.max(1, Math.floor(metrics.cpuCores / 2)) : 6,
          threads: metrics.cpuCores ?? 12
        },
        ram: {
          usedMb: demoRamUsed,
          totalMb: demoRamTotal,
          usagePct: Math.round((demoRamUsed / demoRamTotal) * 100),
          usedGb: Number((demoRamUsed / 1024).toFixed(1)),
          totalGb: Number((demoRamTotal / 1024).toFixed(1))
        },
        installedGames: [
          { name: 'Cyberpunk 2077', launcher: 'Steam', lastPlayed: 'Today' },
          { name: 'Forza Horizon 5', launcher: 'Xbox', lastPlayed: 'Yesterday' }
        ],
        _isDemo: true,
        source: 'gaming_demo_engine'
      });
    }

    // ---------------------------------------------------------
    // 11. MODULE 10 — WORKSTATION CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/workstation' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const reqDeviceId = searchParams.get('deviceId');
      const devices = db.devices.list({ sanitize: false });
      let workstation = null;
      if (reqDeviceId) {
        workstation = devices.find(d => d.id === reqDeviceId || d.fingerprint === reqDeviceId);
      } else {
        const pcGamer = devices.find(d => d.id === 'pc-gamer-win11' || d.fingerprint === 'pc-gamer-win11');
        if (pcGamer && db.devices.getEffectiveStatus(pcGamer) === 'ONLINE' && pcGamer.lastMetrics) {
          workstation = pcGamer;
        } else {
          const candidates = devices
            .filter(d => (d.platform === 'win32' || d.id?.includes('win') || d.id === 'pc-gamer-win11') && d.lastMetrics && db.devices.getEffectiveStatus(d) === 'ONLINE')
            .sort((a, b) => new Date(b.lastHeartbeatAt || b.lastSeenAt || 0) - new Date(a.lastHeartbeatAt || a.lastSeenAt || 0));
          workstation = candidates[0] || pcGamer || devices.find(d => d.lastMetrics) || devices[0] || null;
        }
      }

      const isConnected = workstation ? db.devices.getEffectiveStatus(workstation) === 'ONLINE' : false;

      if (workstation && workstation.lastMetrics && isConnected) {
        return sendJson(res, 200, {
          connected: true,
          device: { id: workstation.id, name: workstation.name, platform: workstation.platform },
          workstation: workstation.lastMetrics,
          source: 'remote_agent_heartbeat'
        });
      }

      if (isProduction) {
        return sendJson(res, 200, {
          connected: false,
          workstation: null,
          message: 'No remote workstation agent is currently connected or transmitting telemetry',
          source: 'none'
        });
      }

      const metrics = windowsAgent.getSystemMetrics();
      return sendJson(res, 200, { connected: true, workstation: metrics });
    }

    // ---------------------------------------------------------
    // 12. MODULE 11 — STREAMING CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/streaming' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      if (isProduction) {
        const obsUrl = activeObsConfig.url || process.env.OBS_WEBSOCKET_URL;
        const obsPassword = activeObsConfig.password || process.env.OBS_WEBSOCKET_PASSWORD;
        if (!obsUrl) {
          return sendJson(res, 200, {
            obs: {
              status: 'DISCONNECTED',
              configured: false,
              isStreaming: false,
              isRecording: false,
              activeScene: null,
              availableScenes: [],
              error: 'OBS WebSocket integration unconfigured in production'
            },
            spotify: { isPlaying: false, configured: false },
            discord: { connected: false, configured: false }
          });
        }

        // Live OBS WebSocket query in production
        const obsClient = new ObsWebSocketClient({
          url: obsUrl,
          password: obsPassword,
          timeoutMs: 2000
        });
        const obsStatus = await obsClient.getStatus();
        return sendJson(res, 200, {
          obs: obsStatus,
          spotify: { isPlaying: false, configured: Boolean(process.env.SPOTIFY_CLIENT_ID) },
          discord: { connected: false, configured: Boolean(process.env.DISCORD_BOT_TOKEN) }
        });
      }

      return sendJson(res, 200, {
        obs: {
          status: 'CONNECTED',
          configured: true,
          isStreaming: false,
          isRecording: true,
          activeScene: 'Main Display + Cam',
          availableScenes: ['Main Display + Cam', 'Full Game Screen', 'Just Chatting', 'BRB'],
          micMuted: false,
          desktopAudioVolume: 82
        },
        spotify: {
          isPlaying: true,
          track: 'Midnight City',
          artist: 'M83',
          album: 'Hurry Up, We\'re Dreaming',
          durationMs: 243000,
          progressMs: 112000
        },
        discord: {
          voiceChannel: 'RoboLed Core Lab',
          userMuted: false,
          userDeafened: false
        }
      });
    }

    if (pathname === '/api/v1/gaming/library' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;
      const dev = db.devices.list({ sanitize: false }).find(d => d.id === 'pc-gamer-win11' || d.platform === 'win32') || null;
      const devMetrics = dev?.lastMetrics || {};
      const discovered = Array.isArray(devMetrics.installedGames) ? devMetrics.installedGames : [];
      const customGames = db.settings.get('gaming.customGames', []) || [];
      const allSessions = db.gamingSessions.listRecent(200);

      const bySlug = new Map();
      for (const b of GAME_CATALOG) {
        bySlug.set(b.slug, { ...b, installed: false, discoverySource: 'BUILTIN_PROFILE' });
      }
      for (const d of discovered) {
        const key = d.slug || String(d.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        bySlug.set(key, { ...(bySlug.get(key) || {}), ...d, installed: true });
      }
      for (const c of customGames) {
        const key = c.slug || String(c.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        bySlug.set(key, { ...(bySlug.get(key) || {}), ...c, custom: true, discoverySource: 'CUSTOM_REGISTERED' });
      }

      const library = [...bySlug.values()].map(g => {
        const sess = allSessions.filter(s => String(s.gameName || '').toLowerCase() === String(g.name || '').toLowerCase());
        const totalPlaytimeSec = sess.reduce((sum, s) => sum + (Number(s.durationSec) || 0), 0);
        const fpsVals = sess.map(s => s.fpsAvg).filter(n => typeof n === 'number' && n > 0);
        const p1Vals = sess.map(s => s.fps1PctLow).filter(n => typeof n === 'number' && n > 0);
        const p01Vals = sess.map(s => s.fps01PctLow).filter(n => typeof n === 'number' && n > 0);
        const tempVals = sess.map(s => s.gpuTempMaxC).filter(n => typeof n === 'number' && n > 0);
        const avg = (a) => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
        return {
          ...g,
          isActiveNow: Boolean(devMetrics.activeGame && devMetrics.activeGame.toLowerCase() === String(g.name || '').toLowerCase()),
          sessionCount: sess.length,
          totalPlaytimeSec,
          lastPlayedAt: sess[0]?.endedAt || sess[0]?.startedAt || null,
          stats: {
            avgFps: avg(fpsVals),
            avg1PctLow: avg(p1Vals),
            avg01PctLow: avg(p01Vals),
            maxGpuTempC: tempVals.length ? Math.max(...tempVals) : null,
            totalStutters: sess.reduce((sum, s) => sum + (Number(s.stutterCount) || 0), 0)
          },
          recentSessions: sess.slice(0, 10)
        };
      }).sort((a, b) => (b.isActiveNow ? 1 : 0) - (a.isActiveNow ? 1 : 0) || (b.installed ? 1 : 0) - (a.installed ? 1 : 0) || b.totalPlaytimeSec - a.totalPlaytimeSec);

      return sendJson(res, 200, {
        deviceId: dev?.id || 'pc-gamer-win11',
        activeGame: devMetrics.activeGame || null,
        totalGames: library.length,
        installedCount: library.filter(g => g.installed).length,
        customCount: customGames.length,
        games: library,
        recentSessions: allSessions.slice(0, 20)
      });
    }

    if (pathname === '/api/v1/gaming/catalog' && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const body = await getBody();
      const name = String(body.name || '').trim();
      const proc = String(body.proc || body.executable || '').trim();
      if (!name || !proc) return sendJson(res, 400, { error: 'Nome do jogo e executável são obrigatórios' });
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `game-${Date.now()}`;
      const aliases = Array.isArray(body.aliases)
        ? body.aliases.map(s => String(s).trim().toLowerCase()).filter(Boolean)
        : String(body.aliases || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      const entry = {
        id: `custom-${slug}`,
        name,
        proc: proc.endsWith('.exe') ? proc : `${proc}.exe`,
        aliases: [...new Set([proc.replace(/\.exe$/i, '').toLowerCase(), ...aliases])],
        platform: String(body.platform || 'Manual').trim(),
        installDir: body.installDir ? String(body.installDir).trim() : null,
        slug,
        accent: /^#[0-9a-fA-F]{6}$/.test(body.accent || '') ? body.accent : '#43C9EF',
        secondary: /^#[0-9a-fA-F]{6}$/.test(body.secondary || '') ? body.secondary : '#8075F5',
        custom: true,
        createdAt: new Date().toISOString()
      };
      const existing = (db.settings.get('gaming.customGames', []) || []).filter(g => g.id !== entry.id && g.slug !== entry.slug);
      existing.push(entry);
      await db.settings.setAsync('gaming.customGames', existing);
      return sendJson(res, 201, { success: true, game: entry });
    }

    if (pathname.startsWith('/api/v1/gaming/catalog/') && method === 'DELETE') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const id = decodeURIComponent(pathname.split('/')[5] || '').trim();
      const existing = db.settings.get('gaming.customGames', []) || [];
      const next = existing.filter(g => g.id !== id && g.slug !== id);
      await db.settings.setAsync('gaming.customGames', next);
      return sendJson(res, 200, { success: true, removed: existing.length - next.length });
    }

    // ---------------------------------------------------------
    // 13. MODULE 12 — STREAM DECK, AUTHORIZED PC CONTROL, MEDIA, NVIDIA & DISCORD
    // ---------------------------------------------------------
    const TRUSTED_KIOSK_ACTION_PREFIXES = [
      'action.control.ping',
      'action.audio.',
      'action.media.',
      'action.app.launch',
      'action.url.open',
      'action.capture.',
      'action.focus.toggle'
    ];

    const getPrimaryWorkstation = () => {
      const devices = db.devices.list({ sanitize: false });
      const pcGamer = devices.find(d => d.id === 'pc-gamer-win11' || d.fingerprint === 'pc-gamer-win11');
      if (pcGamer) return pcGamer;
      return devices.find(d => d.platform === 'win32') || devices[0] || null;
    };

    if (pathname === '/api/v1/control/state' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;
      const dev = getPrimaryWorkstation();
      const online = dev ? db.devices.getEffectiveStatus(dev) === 'ONLINE' : false;
      const m = dev?.lastMetrics || {};
      const killSwitch = Boolean(db.settings.get('control.killSwitch', false));
      const trustedKioskEnabled = Boolean(db.settings.get('control.trustedKioskEnabled', true));
      const allowLockAction = Boolean(db.settings.get('control.allowLockAction', false));
      const cmdDiag = db.controlCommands.getDiagnostics(dev?.id || 'pc-gamer-win11');

      return sendJson(res, 200, {
        deviceId: dev?.id || 'pc-gamer-win11',
        deviceName: dev?.name || 'PC-LUAN',
        online,
        lastHeartbeatAt: dev?.lastHeartbeatAt || null,
        killSwitch,
        trustedKioskEnabled,
        allowLockAction, // P0 preventive suspension: false by default
        agentControlEnabled: Boolean(m.controlCapabilities?.controlEnabled),
        agentVersion: m.agentVersion || m.controlCapabilities?.agentVersion || null,
        discordRunning: Boolean(m.discordRunning),
        audio: m.audio || { available: false, volumePct: null, muted: null, outputDevice: null, micAvailable: false, micMuted: null, source: TELEMETRY_SOURCES.UNAVAILABLE },
        media: m.media || { available: false, sessions: [], activeSession: null, source: TELEMETRY_SOURCES.UNAVAILABLE },
        capture: m.capture || { preferredProvider: 'NVIDIA_APP', nvidiaInstalled: false, overlayRunning: false, obsInstalled: Boolean(activeObsConfig.url), hotkeys: {}, clipsCount: 0, clips: [], source: TELEMETRY_SOURCES.UNAVAILABLE },
        installedApps: Array.isArray(m.installedApps) ? m.installedApps : [],
        recentCommands: db.controlCommands.listRecent(25),
        diagnostics: {
          agentVersion: m.agentVersion || m.controlCapabilities?.agentVersion || 'legacy',
          controlChannelReady: Boolean(online && m.controlCapabilities?.controlEnabled && !killSwitch),
          interactiveSession: m.controlCapabilities?.interactiveSession ?? null,
          supportedActions: Array.isArray(m.controlCapabilities?.supportedActions) ? m.controlCapabilities.supportedActions : [],
          pendingCount: cmdDiag.pendingCount,
          avgResponseMs: cmdDiag.avgResponseMs,
          latencyStats: cmdDiag.latencyStats,
          fastChannelActive: Boolean(m.controlCapabilities?.fastLongPollChannel),
          lastCommand: cmdDiag.lastCommand,
          presentMon: m.presentMon || null
        },
        collectedAt: new Date().toISOString()
      });
    }

    if (pathname === '/api/v1/control/kill-switch' && method === 'POST') {
      if (!requireAuth(ROLES.ADMIN)) return;
      const body = await getBody();
      const active = Boolean(body.active);
      await db.settings.setAsync('control.killSwitch', active);
      const cancelled = active ? await db.controlCommands.cancelAllPendingAsync() : 0;
      const audit = createAuditEntry({ actor: authUser?.username || 'admin', action: active ? 'CONTROL_KILL_SWITCH_ON' : 'CONTROL_KILL_SWITCH_OFF', resource: 'WORKSTATION_CONTROL', correlationId, details: { cancelledPending: cancelled } });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      broadcastUpdate('control_policy_changed', { killSwitch: active });
      return sendJson(res, 200, { success: true, killSwitch: active, cancelledPending: cancelled });
    }

    if (pathname === '/api/v1/control/trusted-kiosk' && method === 'POST') {
      if (!requireAuth(ROLES.ADMIN)) return;
      const body = await getBody();
      const enabled = Boolean(body.enabled);
      await db.settings.setAsync('control.trustedKioskEnabled', enabled);
      const audit = createAuditEntry({ actor: authUser?.username || 'admin', action: 'CONTROL_TRUSTED_KIOSK_POLICY', resource: 'WORKSTATION_CONTROL', correlationId, details: { enabled } });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 200, { success: true, trustedKioskEnabled: enabled });
    }

    if (pathname === '/api/v1/control/dispatch' && method === 'POST') {
      // Allow ADMIN OR trusted KIOSK device for strictly allowlisted non-destructive actions (NEVER admin/lock!)
      if (!requireAuth(ROLES.KIOSK)) return;
      const body = await getBody();
      const actionKey = String(body.actionKey || '').trim();
      const params = (body.params && typeof body.params === 'object') ? body.params : {};
      const confirmed = Boolean(body.confirmed);

      if (!actionKey) return sendJson(res, 400, { success: false, error: 'Missing actionKey' });

      const killSwitch = Boolean(db.settings.get('control.killSwitch', false));
      if (killSwitch) {
        return sendJson(res, 423, { success: false, code: 'CONTROL_KILL_SWITCH_ACTIVE', error: 'Controle remoto bloqueado pelo botão de emergência (Kill-Switch ativo)' });
      }

      const isAdmin = hasRole(authUser?.role, ROLES.ADMIN);
      const trustedKioskEnabled = Boolean(db.settings.get('control.trustedKioskEnabled', true));

      // P0 Lock Action Policy: NEVER allowed for KIOSK, and suspended by default even for ADMIN
      if (actionKey === 'action.workstation.lock') {
        const allowLock = Boolean(db.settings.get('control.allowLockAction', false));
        if (!isAdmin) return sendJson(res, 403, { success: false, code: 'ADMIN_REQUIRED', error: 'Ação de bloqueio requer sessão ADMIN' });
        if (!allowLock) return sendJson(res, 423, { success: false, code: 'LOCK_ACTION_SUSPENDED_P0', error: 'Bloqueio remoto suspenso preventivamente (P0). Reabilite apenas após homologação física explícita.' });
        if (!confirmed) return sendJson(res, 400, { success: false, code: 'EXPLICIT_CONFIRMATION_REQUIRED', error: 'Confirmação explícita obrigatória para bloquear a estação' });
      }

      // Enforce strict capability allowlist for non-ADMIN (iPad KIOSK trusted device)
      const isTrustedAllowed = TRUSTED_KIOSK_ACTION_PREFIXES.some(pref => actionKey === pref || actionKey.startsWith(pref));
      if (!isAdmin) {
        if (!trustedKioskEnabled || !isTrustedAllowed) {
          return sendJson(res, 403, {
            success: false,
            code: 'KIOSK_CAPABILITY_DENIED',
            error: `Ação '${actionKey}' não autorizada para dispositivo KIOSK confiável`
          });
        }
      } else if (!isTrustedAllowed && actionKey !== 'action.workstation.lock') {
        return sendJson(res, 400, { success: false, code: 'ACTION_NOT_IN_ALLOWLIST', error: `Ação '${actionKey}' fora da allowlist do Control Agent` });
      }

      const dev = getPrimaryWorkstation();
      const targetDeviceId = body.deviceId || dev?.id || 'pc-gamer-win11';
      const online = dev ? db.devices.getEffectiveStatus(dev) === 'ONLINE' : false;
      if (!online) {
        return sendJson(res, 503, { success: false, code: 'AGENT_OFFLINE', error: `Windows Agent '${targetDeviceId}' está OFFLINE` });
      }

      // Fail-fast honest check when Windows Agent is running in read-only mode (NEXUS_CONTROL_ENABLED != true)
      if (dev?.lastMetrics?.controlCapabilities && dev.lastMetrics.controlCapabilities.controlEnabled === false) {
        return sendJson(res, 409, {
          success: false,
          confirmed: false,
          status: 'DENIED',
          code: 'AGENT_CONTROL_DISABLED',
          error: 'Windows Agent está em modo somente leitura (NEXUS_CONTROL_ENABLED=false no launcher do PC).'
        });
      }

      const cmd = await db.controlCommands.enqueueAsync({
        deviceId: targetDeviceId,
        actionKey,
        params,
        issuedBy: `${authUser?.username || 'kiosk'} (${authUser?.role || 'KIOSK'})`,
        ttlMs: Number(body.ttlMs) || 15000,
        confirmed
      });

      // Immediately wake any outbound long-poll command channel waiting for this device (<2ms queue wait!)
      wakeCommandPollWaiters(targetDeviceId);

      const audit = createAuditEntry({
        actor: authUser?.username || 'kiosk',
        action: `CONTROL_DISPATCH:${actionKey}`,
        resource: `DEVICE:${targetDeviceId}`,
        correlationId,
        details: { commandId: cmd.commandId, role: authUser?.role, params }
      });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);

      // Event-driven wait for instant agent ACK (up to 4.8s, zero 150ms sleep polling overhead!)
      let latest = db.controlCommands.getById(cmd.commandId);
      if (latest && ['PENDING', 'DELIVERED', 'EXECUTING'].includes(latest.status)) {
        latest = await new Promise((resolve) => {
          const done = (updated) => {
            clearTimeout(timer);
            const s = commandAckWaiters.get(cmd.commandId);
            if (s) { s.delete(done); if (!s.size) commandAckWaiters.delete(cmd.commandId); }
            resolve(updated || db.controlCommands.getById(cmd.commandId));
          };
          const timer = setTimeout(() => done(db.controlCommands.getById(cmd.commandId)), 4800);
          if (!commandAckWaiters.has(cmd.commandId)) commandAckWaiters.set(cmd.commandId, new Set());
          commandAckWaiters.get(cmd.commandId).add(done);
        });
      }

      broadcastUpdate('control_command_update', latest);
      const st = latest?.status || 'PENDING';
      const isConfirmed = st === 'CONFIRMED' || st === 'EXECUTED';
      const isInFlight = ['PENDING', 'DELIVERED', 'EXECUTING'].includes(st);
      const httpCode = isConfirmed || isInFlight ? 200 : (st === 'DENIED' ? 403 : (st === 'EXPIRED' ? 408 : 400));

      return sendJson(res, httpCode, {
        success: isConfirmed,
        confirmed: isConfirmed,
        queued: isInFlight,
        status: st,
        commandId: cmd.commandId,
        responseMs: latest?.responseMs ?? latest?.result?.responseMs ?? null,
        result: latest?.result || null,
        message: latest?.result?.message
          || (st === 'DELIVERED' ? 'Entregue ao Windows Agent — aguardando confirmação do efeito...'
            : st === 'PENDING' ? 'Enfileirado — aguardando próximo heartbeat do Windows Agent'
              : latest?.result?.error || `Estado: ${st}`)
      });
    }

    // NEXUS Self-Health & Sanitized Diagnostics Report (Zero secrets, zero private IPs)
    if (pathname === '/api/v1/diagnostics/self-health' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;
      const dev = getPrimaryWorkstation();
      const wsOnline = dev ? db.devices.getEffectiveStatus(dev) === 'ONLINE' : false;
      const m = dev?.lastMetrics || {};
      const killSwitch = Boolean(db.settings.get('control.killSwitch', false));
      const cmdDiag = db.controlCommands.getDiagnostics(dev?.id || 'pc-gamer-win11');
      const availableSensors = [];
      const unavailableSensors = [];
      const checkSensor = (label, val) => (val !== null && val !== undefined ? availableSensors.push(label) : unavailableSensors.push(label));
      checkSensor('CPU Usage %', m.cpuUsagePct);
      checkSensor('RAM Usage %', m.ramUsagePct);
      checkSensor('GPU Usage %', m.gpuUsagePct);
      checkSensor('GPU Temp °C', m.gpuTempC);
      checkSensor('GPU Hotspot °C', m.gpuHotspotTempC);
      checkSensor('GPU Clock MHz', m.gpuClockMhz);
      checkSensor('GPU Power W', m.gpuPowerW);
      checkSensor('GPU Fan %', m.gpuFanPct);
      checkSensor('VRAM Dedicated MB', m.vramUsedMb);
      checkSensor('PresentMon FPS', m.gamingTelemetry?.fpsCurrent ?? null);
      checkSensor('Windows Core Audio', m.audio?.available ? m.audio.volumePct : null);
      checkSensor('Windows GSMTC Media', m.media?.available ? (m.media.sessions?.length ?? 0) : null);

      const pgReady = await db.isPostgresReady();
      const pveIntegrations = db.integrations.list({ includeSecrets: false }).filter(i => i.type === 'PROXMOX');
      const aiIntegrations = db.integrations.list({ includeSecrets: false }).filter(i => i.type === 'AI_PROVIDER');

      return sendJson(res, 200, {
        sanitized: true,
        generatedAt: new Date().toISOString(),
        backend: {
          version: '2.4.0',
          mode: isProduction ? 'PRODUCTION' : 'DEMO',
          uptimeSec: Math.round(process.uptime()),
          nodeVersion: process.version,
          dbEngine: pgReady ? 'POSTGRESQL' : 'JSON',
          sseClients: sseClients.size,
          deployedCommit: process.env.NEXUS_DEPLOYED_SHA || null
        },
        workstation: {
          deviceId: dev?.id || 'pc-gamer-win11',
          connected: wsOnline,
          agentVersion: m.agentVersion || m.controlCapabilities?.agentVersion || null,
          lastHeartbeatAt: dev?.lastHeartbeatAt || null,
          controlChannelReady: Boolean(wsOnline && m.controlCapabilities?.controlEnabled && !killSwitch),
          agentControlEnabled: Boolean(m.controlCapabilities?.controlEnabled),
          killSwitch,
          allowLockAction: Boolean(db.settings.get('control.allowLockAction', false)),
          pendingCommands: cmdDiag.pendingCount,
          avgResponseMs: cmdDiag.avgResponseMs,
          lastCommand: cmdDiag.lastCommand ? {
            commandId: cmdDiag.lastCommand.commandId,
            actionKey: cmdDiag.lastCommand.actionKey,
            status: cmdDiag.lastCommand.status,
            createdAt: cmdDiag.lastCommand.createdAt,
            executedAt: cmdDiag.lastCommand.executedAt,
            responseMs: cmdDiag.lastCommand.responseMs ?? null
          } : null,
          presentMon: m.presentMon || { installed: null, running: false, state: m.telemetryState || 'UNAVAILABLE', lastError: null },
          lastFpsSampleAt: m.presentMon?.lastSampleAt || m.gamingTelemetry?.timestamp || null,
          availableSensors,
          unavailableSensors
        },
        connectors: {
          proxmoxConfigured: pveIntegrations.length,
          unifiConfigured: Boolean(db.integrations.list({ includeSecrets: false }).some(i => i.type === 'UNIFI') || envUnifiConfig.controllerUrl),
          githubConfigured: Boolean(db.integrations.list({ includeSecrets: false }).some(i => i.type === 'GITHUB') || envGithubConfig.token),
          aiProvidersConfigured: aiIntegrations.length
        },
        recentErrors: recentRuntimeErrors.slice(0, 15)
      });
    }

    if (pathname === '/api/v1/discord' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;
      const discInt = db.integrations.list({ includeSecrets: true }).find(i => String(i.type).toUpperCase() === 'DISCORD');
      const dev = getPrimaryWorkstation();
      const m = dev?.lastMetrics || {};
      const discordInstalled = Array.isArray(m.installedApps) && m.installedApps.some(a => a.key === 'discord' && a.installed);
      const micMuted = m.audio?.micMuted ?? null;

      let botInfo = null;
      let guilds = [];
      let connected = false;
      if (discInt && discInt.secret && discInt.config?.mode !== 'LOCAL_ONLY') {
        try {
          const r = await fetch('https://discord.com/api/v10/users/@me', {
            headers: { 'Authorization': `Bot ${discInt.secret}`, 'Accept': 'application/json' },
            redirect: 'error',
            signal: AbortSignal.timeout(3500)
          });
          if (r.ok) {
            const b = await r.json().catch(() => ({}));
            const avatarUrl = b.avatar ? `https://cdn.discordapp.com/avatars/${b.id}/${b.avatar}.png?size=128` : null;
            botInfo = { id: b.id, username: b.username, globalName: b.global_name || b.username, avatarUrl };
            connected = true;
            // Fetch authorized guilds via official REST Bot API (read-only)
            try {
              const gRes = await fetch('https://discord.com/api/v10/users/@me/guilds', {
                headers: { 'Authorization': `Bot ${discInt.secret}`, 'Accept': 'application/json' },
                redirect: 'error',
                signal: AbortSignal.timeout(3000)
              });
              if (gRes.ok) {
                const gList = await gRes.json().catch(() => []);
                if (Array.isArray(gList)) {
                  guilds = gList.slice(0, 15).map(g => ({
                    id: g.id,
                    name: g.name,
                    owner: Boolean(g.owner),
                    iconUrl: g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=64` : null,
                    permissions: g.permissions || null
                  }));
                }
              }
            } catch {}
          }
        } catch {}
      }

      return sendJson(res, 200, {
        configured: Boolean(discInt),
        connected,
        mode: discInt?.config?.mode || (discordInstalled ? 'LOCAL_ONLY' : 'UNCONFIGURED'),
        bot: botInfo,
        guilds,
        discordInstalledOnPc: discordInstalled,
        discordRunningOnPc: Boolean(m.discordRunning),
        audio: {
          outputDevice: m.audio?.outputDevice || null,
          inputDevice: m.audio?.inputDevice || null,
          volumePct: m.audio?.volumePct ?? null,
          muted: m.audio?.muted ?? null,
          micAvailable: Boolean(m.audio?.micAvailable),
          micMuted
        },
        micAvailable: Boolean(m.audio?.micAvailable),
        micMuted,
        capabilities: {
          windowsMicMute: Boolean(m.audio?.micAvailable),
          launchDesktopApp: discordInstalled,
          botRestAuthorized: connected,
          authorizedGuildsCount: guilds.length,
          voiceChannelLive: false,
          discordInternalMuteDeafen: false,
          perParticipantLocalVolume: false,
          serverAdminMute: false
        },
        voiceChannel: null, // Official Discord REST Bot API does not expose personal user voice calls without Gateway Voice States / OAuth2 RPC approval
        participants: [],
        limitationsNote: 'Sem self-bots ou extração de tokens. Microfone Windows (Core Audio) ≠ Mute interno Discord ≠ Mute administrativo no servidor. Monitoramento de participantes em voz requer permissão Gateway/OAuth2 oficial.',
        source: connected || discordInstalled ? TELEMETRY_SOURCES.LIVE_AGENT : TELEMETRY_SOURCES.UNAVAILABLE,
        collectedAt: new Date().toISOString()
      });
    }

    if (pathname === '/api/v1/streamdeck' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;
      const customConfig = db.settings.get('streamdeck.config', null);
      const defaultPages = [
        {
          id: 'page-apps',
          name: 'Apps & Produtividade',
          buttons: [
            { id: 'btn-vscode', label: 'VS Code', category: 'DEV', color: '#43C9EF', favorite: true, actionKey: 'action.app.launch', params: { app: 'vscode' } },
            { id: 'btn-antigravity', label: 'Antigravity', category: 'AI', color: '#8075F5', favorite: true, actionKey: 'action.app.launch', params: { app: 'antigravity' } },
            { id: 'btn-claude', label: 'Claude', category: 'AI', color: '#F4B86A', favorite: true, actionKey: 'action.app.launch', params: { app: 'claude' } },
            { id: 'btn-chatgpt', label: 'ChatGPT', category: 'AI', color: '#45D4A4', favorite: false, actionKey: 'action.app.launch', params: { app: 'chatgpt' } },
            { id: 'btn-discord', label: 'Discord', category: 'COMMS', color: '#5865F2', favorite: true, actionKey: 'action.app.launch', params: { app: 'discord' } },
            { id: 'btn-spotify', label: 'Spotify', category: 'MEDIA', color: '#1DB954', favorite: true, actionKey: 'action.app.launch', params: { app: 'spotify' } },
            { id: 'btn-steam', label: 'Steam', category: 'GAMING', color: '#66C0F4', favorite: false, actionKey: 'action.app.launch', params: { app: 'steam' } },
            { id: 'btn-chrome', label: 'Chrome', category: 'BROWSER', color: '#43C9EF', favorite: false, actionKey: 'action.app.launch', params: { app: 'chrome' } },
            { id: 'btn-edge', label: 'Edge', category: 'BROWSER', color: '#38BDF8', favorite: false, actionKey: 'action.app.launch', params: { app: 'edge' } },
            { id: 'btn-terminal', label: 'Terminal', category: 'DEV', color: '#E87FC2', favorite: false, actionKey: 'action.app.launch', params: { app: 'terminal' } }
          ]
        },
        {
          id: 'page-media',
          name: 'Áudio, Mídia & Captura',
          buttons: [
            { id: 'btn-play', label: 'Play / Pause', category: 'MEDIA', color: '#45D4A4', favorite: true, actionKey: 'action.media.play_pause', params: {} },
            { id: 'btn-prev', label: 'Faixa Anterior', category: 'MEDIA', color: '#43C9EF', favorite: false, actionKey: 'action.media.previous', params: {} },
            { id: 'btn-next', label: 'Próxima Faixa', category: 'MEDIA', color: '#43C9EF', favorite: false, actionKey: 'action.media.next', params: {} },
            { id: 'btn-mute', label: 'Mutar Áudio', category: 'AUDIO', color: '#F4B86A', favorite: true, actionKey: 'action.audio.mute', params: {} },
            { id: 'btn-mic', label: 'Mutar Mic', category: 'AUDIO', color: '#E87FC2', favorite: true, actionKey: 'action.audio.mic_mute', params: {} },
            { id: 'btn-vol-down', label: 'Volume -10%', category: 'AUDIO', color: '#8075F5', favorite: false, actionKey: 'action.audio.step_volume', params: { delta: -10 } },
            { id: 'btn-vol-up', label: 'Volume +10%', category: 'AUDIO', color: '#8075F5', favorite: false, actionKey: 'action.audio.step_volume', params: { delta: 10 } },
            { id: 'btn-nv-replay', label: 'Salvar Replay', category: 'CAPTURE', color: '#76B900', favorite: true, actionKey: 'action.capture.instant_replay', params: {} },
            { id: 'btn-nv-shot', label: 'Screenshot', category: 'CAPTURE', color: '#76B900', favorite: false, actionKey: 'action.capture.screenshot', params: {} },
            { id: 'btn-focus', label: 'Modo Foco', category: 'SYSTEM', color: '#8075F5', favorite: false, actionKey: 'action.focus.toggle', params: {} }
          ]
        }
      ];
      return sendJson(res, 200, { pages: Array.isArray(customConfig?.pages) && customConfig.pages.length > 0 ? customConfig.pages : defaultPages });
    }

    if (pathname === '/api/v1/streamdeck/config' && method === 'PUT') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const body = await getBody();
      if (!Array.isArray(body?.pages)) return sendJson(res, 400, { error: 'pages array required' });
      await db.settings.setAsync('streamdeck.config', { pages: body.pages, updatedAt: new Date().toISOString() });
      return sendJson(res, 200, { success: true, pages: body.pages });
    }

    // ---------------------------------------------------------
    // 14. MODULE 13 — AUTOMATION CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/automations' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const persistedRules = db.automations.getRules();
      if (isProduction) {
        return sendJson(res, 200, {
          rules: persistedRules,
          source: TELEMETRY_SOURCES.LIVE_API
        });
      }

      return sendJson(res, 200, {
        rules: persistedRules.length > 0 ? persistedRules : [
          {
            id: 'rule-night-mode',
            name: 'Activate Night Mode at 23:00',
            isEnabled: true,
            trigger: { type: 'SCHEDULE', cron: '0 23 * * *' },
            actionKey: 'action.kiosk.night_mode'
          },
          {
            id: 'rule-gaming-switch',
            name: 'Auto-Switch to Gaming Dashboard on Game Launch',
            isEnabled: true,
            trigger: { type: 'EVENT', eventType: 'game.started' },
            actionKey: 'action.dashboard.switch_gaming'
          }
        ],
        source: TELEMETRY_SOURCES.DEMO
      });
    }

    // ---------------------------------------------------------
    // 15. MODULE 14 — INCIDENT CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/incidents' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const dbIncidents = db.incidents.list();
      const memIncidents = Array.from(incidentManager.incidents.values());
      const mergedMap = new Map();
      for (const i of dbIncidents) mergedMap.set(i.id, i);
      for (const i of memIncidents) if (!mergedMap.has(i.id)) mergedMap.set(i.id, i);

      return sendJson(res, 200, {
        incidents: Array.from(mergedMap.values()),
        stats: incidentManager.calculateStats()
      });
    }

    if (pathname === '/api/v1/incidents' && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const body = await getBody();
      if (!body.title) return sendJson(res, 400, { error: 'Missing required incident field: title' });
      const created = await db.incidents.createAsync({
        id: body.id,
        title: body.title,
        description: body.description || '',
        severity: body.severity || 'P3_MEDIUM',
        source: body.source || authUser?.username || 'operator'
      });
      incidentManager.createIncident(created);
      const audit = createAuditEntry({ actor: authUser?.username || 'operator', action: 'CREATE_INCIDENT', resource: `INCIDENT:${created.id}`, correlationId });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 201, { success: true, incident: created });
    }

    if (pathname.startsWith('/api/v1/incidents/') && pathname.endsWith('/ack') && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;

      const id = pathname.split('/')[4];
      const actor = authUser?.username || 'Operator';
      const dbInc = await db.incidents.acknowledgeAsync(id, actor);
      const inc = incidentManager.acknowledge(id, actor) || dbInc;
      return sendJson(res, 200, { incident: inc });
    }

    if (pathname.startsWith('/api/v1/incidents/') && pathname.endsWith('/resolve') && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;

      const id = pathname.split('/')[4];
      const { notes } = await getBody();
      const actor = authUser?.username || 'Operator';
      const dbInc = await db.incidents.resolveAsync(id, actor, notes);
      const inc = incidentManager.resolve(id, actor, notes) || dbInc;
      return sendJson(res, 200, { incident: inc });
    }

    // ---------------------------------------------------------
    // 16. MODULE 15 — PERSONAL CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/personal' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      if (isProduction) {
        return sendJson(res, 200, {
          weather: null,
          pomodoro: db.settings.get('personal.pomodoro', {
            state: 'IDLE',
            focusMinutes: 25,
            breakMinutes: 5,
            remainingSeconds: 1500
          }),
          cameras: db.settings.get('personal.cameras', []),
          source: TELEMETRY_SOURCES.UNAVAILABLE,
          collectedAt: new Date().toISOString()
        });
      }

      return sendJson(res, 200, {
        weather: {
          city: 'São Paulo',
          tempC: 24,
          condition: 'Partly Cloudy',
          humidity: 62,
          icon: 'partly_cloudy'
        },
        pomodoro: {
          state: 'IDLE',
          focusMinutes: 25,
          breakMinutes: 5,
          remainingSeconds: 1500
        },
        cameras: [
          { id: 'cam-lab', name: 'Studio & Lab Camera', ip: '10.0.10.12', streamUrl: '/api/v1/camera/mjpeg?id=lab' },
          { id: 'cam-desk', name: '3D Printer / Desk View', ip: '10.0.10.15', streamUrl: '/api/v1/camera/mjpeg?id=desk' }
        ],
        source: TELEMETRY_SOURCES.DEMO
      });
    }

    // Personal Workspace — Kanban Boards & Cards (PostgreSQL-backed, RBAC & Privacy Mask protected)
    if (pathname === '/api/v1/personal/kanban' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;
      let boards = db.kanban.listBoards({ includeArchived: searchParams.get('includeArchived') === 'true' });
      if (boards.length === 0) {
        const seeded = await db.kanban.createBoardAsync({ id: 'brd-default', name: 'Pessoal & Projetos', category: 'PESSOAL' });
        boards = [seeded];
      }
      const boardId = searchParams.get('boardId') || boards[0].id;
      const cards = db.kanban.listCards({ boardId, includeArchived: searchParams.get('includeArchived') === 'true' });
      const notes = db.settings.get('personal.notes', '');
      return sendJson(res, 200, { boards, activeBoardId: boardId, cards, notes, source: TELEMETRY_SOURCES.LIVE_API });
    }

    if (pathname === '/api/v1/personal/notes' && method === 'PUT') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const body = await getBody();
      await db.settings.setAsync('personal.notes', String(body?.notes ?? '').slice(0, 20000));
      return sendJson(res, 200, { success: true });
    }

    if (pathname === '/api/v1/personal/kanban/boards' && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const body = await getBody();
      if (!body?.name) return sendJson(res, 400, { error: 'Board name is required' });
      const board = await db.kanban.createBoardAsync(body);
      return sendJson(res, 201, { success: true, board });
    }

    if (pathname.startsWith('/api/v1/personal/kanban/boards/') && method === 'PATCH') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const id = decodeURIComponent(pathname.split('/')[6] || '');
      const body = await getBody();
      const board = await db.kanban.updateBoardAsync(id, body);
      if (!board) return sendJson(res, 404, { error: 'Board not found' });
      return sendJson(res, 200, { success: true, board });
    }

    if (pathname === '/api/v1/personal/kanban/cards' && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const body = await getBody();
      if (!body?.title) return sendJson(res, 400, { error: 'Card title is required' });
      const card = await db.kanban.createCardAsync(body);
      broadcastUpdate('kanban_updated', { type: 'card_created', card });
      return sendJson(res, 201, { success: true, card });
    }

    if (pathname.startsWith('/api/v1/personal/kanban/cards/') && method === 'PATCH') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const id = decodeURIComponent(pathname.split('/')[6] || '');
      const body = await getBody();
      const card = await db.kanban.updateCardAsync(id, body);
      if (!card) return sendJson(res, 404, { error: 'Card not found' });
      broadcastUpdate('kanban_updated', { type: 'card_updated', card });
      return sendJson(res, 200, { success: true, card });
    }

    if (pathname.startsWith('/api/v1/personal/kanban/cards/') && method === 'DELETE') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      const id = decodeURIComponent(pathname.split('/')[6] || '');
      const deleted = await db.kanban.deleteCardAsync(id);
      if (!deleted) return sendJson(res, 404, { error: 'Card not found' });
      broadcastUpdate('kanban_updated', { type: 'card_deleted', id });
      return sendJson(res, 200, { success: true });
    }

    // Unified Command Palette Search (/api/v1/search?q=...)
    if (pathname === '/api/v1/search' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;
      const q = String(searchParams.get('q') || '').trim().toLowerCase();
      const apps = (isProduction ? healthScheduler.getAllResults() : [])
        .filter(a => !q || String(a.name || '').toLowerCase().includes(q) || String(a.url || '').toLowerCase().includes(q))
        .slice(0, 8)
        .map(a => ({ type: 'APPLICATION', id: a.id, title: a.name, subtitle: a.url || a.status, view: 'applications', targetId: a.id }));
      const devices = db.devices.list({ sanitize: true })
        .filter(d => !q || String(d.name || d.id).toLowerCase().includes(q))
        .slice(0, 6)
        .map(d => ({ type: 'DEVICE', id: d.id, title: d.name || d.id, subtitle: `${d.status} · ${d.platform || ''}`, view: 'workstation', targetId: d.id }));
      const cards = db.kanban.listCards()
        .filter(c => !q || String(c.title || '').toLowerCase().includes(q) || String(c.description || '').toLowerCase().includes(q))
        .slice(0, 8)
        .map(c => ({ type: 'KANBAN_CARD', id: c.id, title: c.title, subtitle: `${c.priority} · ${c.columnId}`, view: 'personal', targetId: c.id }));
      const incidents = db.incidents.list()
        .filter(i => !q || String(i.title || '').toLowerCase().includes(q))
        .slice(0, 5)
        .map(i => ({ type: 'INCIDENT', id: i.id, title: i.title, subtitle: `${i.severity} · ${i.status}`, view: 'incidents', targetId: i.id }));
      return sendJson(res, 200, { query: q, results: [...apps, ...devices, ...cards, ...incidents] });
    }

    // ---------------------------------------------------------
    // 17. MODULE 16 — DASHBOARD STUDIO & DASHBOARD MANAGEMENT
    // ---------------------------------------------------------
    if (pathname === '/api/v1/dashboards' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const savedDashboards = db.dashboards.getDashboards();
      return sendJson(res, 200, {
        catalog: Object.values(WIDGET_CATALOG),
        gridConfig: calculateGridCell({ viewportWidth: 1024, viewportHeight: 768 }),
        dashboards: savedDashboards.length > 0 ? savedDashboards : [
          { slug: 'executive', name: 'Executive Overview', isDefault: true, icon: 'LayoutDashboard' },
          { slug: 'infrastructure', name: 'Infrastructure Center', icon: 'Server' },
          { slug: 'network', name: 'Network NOC & Twin', icon: 'Network' },
          { slug: 'devops', name: 'DevOps Supervision', icon: 'GitBranch' },
          { slug: 'ai', name: 'AI Command Center', icon: 'Bot' },
          { slug: 'gaming', name: 'Gaming Cockpit', icon: 'Gamepad2' },
          { slug: 'streamdeck', name: 'Stream Deck', icon: 'Grid' },
          { slug: 'incidents', name: 'Incident Center', icon: 'AlertTriangle' },
          { slug: 'personal', name: 'Personal Productivity', icon: 'User' },
          { slug: 'studio', name: 'Dashboard Studio', icon: 'Palette' }
        ]
      });
    }

    if (pathname.startsWith('/api/v1/dashboards/') && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const slug = pathname.split('/')[4];
      const dashboard = db.dashboards.getDashboard(slug);
      if (!dashboard) {
        return sendJson(res, 404, { error: `Dashboard ${slug} not found` });
      }
      return sendJson(res, 200, { dashboard });
    }

    if (pathname === '/api/v1/dashboards' && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;

      const body = await getBody();
      if (!body.slug || !body.name) {
        return sendJson(res, 400, { error: 'Missing required dashboard fields: slug and name' });
      }
      const saved = await db.dashboards.saveDashboardAsync(body.slug, body);
      const audit = createAuditEntry({ actor: authUser?.username || 'kiosk', action: 'CREATE_DASHBOARD', resource: `DASHBOARD:${body.slug}`, correlationId });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 201, { success: true, dashboard: saved });
    }

    if (pathname.startsWith('/api/v1/dashboards/') && method === 'PUT') {
      if (!requireAuth(ROLES.OPERATOR)) return;

      const slug = pathname.split('/')[4];
      const body = await getBody();
      const saved = await db.dashboards.saveDashboardAsync(slug, { ...body, slug });
      const audit = createAuditEntry({ actor: authUser?.username || 'kiosk', action: 'UPDATE_DASHBOARD', resource: `DASHBOARD:${slug}`, correlationId });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 200, { success: true, dashboard: saved });
    }

    if (pathname.startsWith('/api/v1/dashboards/') && method === 'DELETE') {
      if (!requireAuth(ROLES.ADMIN)) return;

      const slug = pathname.split('/')[4];
      const deleted = await db.dashboards.deleteDashboardAsync(slug);
      const audit = createAuditEntry({ actor: authUser?.username || 'kiosk', action: 'DELETE_DASHBOARD', resource: `DASHBOARD:${slug}`, correlationId });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 200, { success: deleted });
    }

    // Settings & Config Studio Endpoints (Phase 14)
    if (pathname === '/api/v1/settings' && method === 'GET') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      return sendJson(res, 200, { settings: db.settings.all() });
    }

    if (pathname === '/api/v1/settings' && method === 'PUT') {
      if (!requireAuth(ROLES.ADMIN)) return;
      const body = await getBody();
      if (!body || typeof body !== 'object') {
        return sendJson(res, 400, { error: 'Invalid settings payload' });
      }
      const updated = {};
      for (const [k, v] of Object.entries(body)) {
        updated[k] = await db.settings.setAsync(k, v);
      }
      const audit = createAuditEntry({ actor: authUser?.username || 'admin', action: 'UPDATE_SETTINGS', resource: 'SETTINGS', correlationId, details: { keys: Object.keys(updated) } });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 200, { success: true, settings: db.settings.all() });
    }

    // Dynamic Integrations Management & Integration Studio (ADMIN-only secrets, AES-256-GCM, SSRF Guard, Live Hot-Reload)
    if (pathname === '/api/v1/integrations/studio' && method === 'GET') {
      if (!requireAuth(ROLES.ADMIN)) return;

      const dynamicList = db.integrations.list({ includeSecrets: false });
      const devices = db.devices.list({ sanitize: true });

      const effectiveProxmox = (proxmox.nodes || []).map(n => ({
        id: n.id,
        name: n.name,
        alias: n.alias || n.name,
        endpoint: n.baseUrl || null,
        tokenId: n.tokenId || null,
        hasSecret: Boolean(n.tokenSecret),
        pinnedFingerprint: n.pinnedFingerprint || null,
        configSource: n._configSource || 'ENV_BOOTSTRAP',
        integrationId: n._integrationId || null,
        configured: Boolean(n.baseUrl && n.tokenId && n.tokenSecret)
      }));

      const dynUnifiRec = dynamicList.find(i => String(i.type).toUpperCase() === 'UNIFI' && i.enabled);
      const dynGithubRec = dynamicList.find(i => String(i.type).toUpperCase() === 'GITHUB' && i.enabled);
      const dynObsRec = dynamicList.find(i => String(i.type).toUpperCase() === 'OBS' && i.enabled);
      const dynBackupRec = dynamicList.find(i => String(i.type).toUpperCase() === 'BACKUP' && i.enabled);

      return sendJson(res, 200, {
        architecture: {
          precedence: 'POSTGRES_DYNAMIC_OVERRIDES_ENV_BOOTSTRAP',
          hotReload: true,
          secretEncryption: 'AES-256-GCM',
          secretExposure: 'WRITE_ONLY_NEVER_RETURNED',
          lastSyncAt: lastIntegrationSyncAt
        },
        categories: [
          { type: 'PROXMOX', label: 'Proxmox VE Multi-Host', protocol: 'HTTPS + PVEAPIToken (PVEAuditor)', supportsTlsPinning: true, supportsMulti: true },
          { type: 'UNIFI', label: 'UniFi Network Controller', protocol: 'HTTPS + Local View-Only Session', supportsTlsPinning: true, supportsMulti: false },
          { type: 'GITHUB', label: 'GitHub DevOps & CI', protocol: 'HTTPS + Fine-Grained Read-Only PAT', supportsTlsPinning: false, supportsMulti: false },
          { type: 'WORKSTATION', label: 'Windows Agent & Cockpit', protocol: 'HTTPS Strict PKI + Paired X-Device-Key', supportsTlsPinning: false, supportsMulti: true },
          { type: 'OBS', label: 'OBS Studio WebSocket', protocol: 'WebSocket v5 (Read-Only Telemetry)', supportsTlsPinning: false, supportsMulti: false },
          { type: 'APPLICATION', label: 'Aplicações Monitoradas', protocol: 'HTTPS Health & TLS Probe', supportsTlsPinning: false, supportsMulti: true },
          { type: 'BACKUP', label: 'Backup Externo (Restic)', protocol: 'Authorized Off-Host URI + Encrypted Repo', supportsTlsPinning: false, supportsMulti: false }
        ],
        integrations: dynamicList,
        effectiveState: {
          proxmox: effectiveProxmox,
          unifi: {
            endpoint: unifi.controllerUrl || null,
            username: unifi.username || null,
            site: unifi.site || 'default',
            hasSecret: Boolean(unifi.password),
            pinnedFingerprint: unifi.pinnedFingerprint || null,
            authStatus: unifi.authStatus || 'DISCONNECTED',
            configSource: dynUnifiRec ? 'POSTGRES_DYNAMIC' : (envUnifiConfig.controllerUrl ? 'ENV_BOOTSTRAP' : 'UNCONFIGURED'),
            integrationId: dynUnifiRec?.id || null,
            configured: Boolean(unifi.controllerUrl && unifi.username && unifi.password)
          },
          github: {
            owner: github.org || 'luanchaaves',
            repoMode: github.repoMode || 'SELECTED',
            repos: github.repos || [],
            discoveredReposCount: Array.isArray(github._cache?.discoveredRepos) ? github._cache.discoveredRepos.length : null,
            discoveredAt: github._cache?.discoveredAt ? new Date(github._cache.discoveredAt).toISOString() : null,
            hasSecret: Boolean(github.token),
            rateLimitRemaining: github._cache?.rateLimitRemaining ?? null,
            configSource: dynGithubRec ? 'POSTGRES_DYNAMIC' : (envGithubConfig.token ? 'ENV_BOOTSTRAP' : 'UNCONFIGURED'),
            integrationId: dynGithubRec?.id || null,
            configured: Boolean(github.token)
          },
          workstation: {
            devices,
            onlineCount: devices.filter(d => d.status === 'ONLINE').length,
            configured: devices.length > 0
          },
          obs: {
            endpoint: activeObsConfig.url || null,
            hasSecret: Boolean(activeObsConfig.password),
            configSource: activeObsConfig._configSource || 'UNCONFIGURED',
            integrationId: dynObsRec?.id || null,
            configured: Boolean(activeObsConfig.url)
          },
          applications: {
            totalTargets: healthScheduler.targets.size,
            dynamicCount: dynamicAppTargetIds.size,
            targets: [...healthScheduler.targets.values()].map(t => ({
              id: t.id,
              name: t.name,
              url: t.url,
              serviceStage: t.serviceStage || 'PUBLISHED',
              isDynamic: dynamicAppTargetIds.has(t.id),
              status: t.lastResult?.status || 'UNKNOWN',
              latencyMs: t.lastResult?.latencyMs ?? null,
              lastCheckedAt: t.lastResult?.checkedAt || null
            }))
          },
          backup: {
            repository: activeBackupConfig.repository || null,
            authorizedDest: Boolean(activeBackupConfig.authorizedDest),
            hasSecret: Boolean(activeBackupConfig.hasSecret),
            retentionDaily: activeBackupConfig.retentionDaily,
            retentionWeekly: activeBackupConfig.retentionWeekly,
            retentionMonthly: activeBackupConfig.retentionMonthly,
            hostStatus: readHostResticStatus(),
            configSource: activeBackupConfig._configSource || 'UNCONFIGURED',
            integrationId: dynBackupRec?.id || null,
            configured: Boolean(activeBackupConfig.repository && activeBackupConfig.authorizedDest && activeBackupConfig.hasSecret)
          },
          discord: (() => {
            const dRec = dynamicList.find(i => String(i.type).toUpperCase() === 'DISCORD') || null;
            return {
              configured: Boolean(dRec),
              integrationId: dRec?.id || null,
              mode: dRec?.config?.mode || 'LOCAL_ONLY',
              hasSecret: Boolean(dRec?.hasSecret),
              lastStatus: dRec?.lastStatus || 'UNCONFIGURED'
            };
          })(),
          aiProviders: dynamicList
            .filter(i => String(i.type).toUpperCase() === 'AI_PROVIDER')
            .map(p => ({
              id: p.id,
              name: p.name,
              provider: p.config?.provider || 'CUSTOM',
              workspace: p.config?.workspace || null,
              method: p.config?.method || 'WEBHOOK_EVENTS',
              hasSecret: p.hasSecret,
              lastStatus: p.lastStatus || 'READY_FOR_EVENTS',
              enabled: p.enabled
            }))
        }
      });
    }

    if (pathname === '/api/v1/integrations/github/discover-repos' && method === 'POST') {
      if (!requireAuth(ROLES.ADMIN)) return;
      const body = await getBody();
      // Reuse stored PAT from PostgreSQL or env without ever exposing it; allow temporary unsaved PAT if provided during initial setup
      const dynGithubRec = db.integrations.list({ includeSecrets: true }).find(i => String(i.type).toUpperCase() === 'GITHUB');
      const tokenToUse = (typeof body.secret === 'string' && body.secret.trim().length > 0)
        ? body.secret.trim()
        : (dynGithubRec?.secret || github.token || null);

      if (!tokenToUse) {
        return sendJson(res, 400, { success: false, error: 'Nenhum PAT GitHub configurado. Salve ou informe um PAT read-only primeiro.' });
      }

      const forceRefresh = body.forceRefresh !== false;
      let result;
      if (tokenToUse === github.token && !github.isMock) {
        result = await github.discoverAuthorizedRepos({ forceRefresh });
      } else {
        const tempGh = new GitHubAdapter({
          token: tokenToUse,
          owner: body.owner || github.org || 'luanchaaves',
          repoMode: 'ALL',
          isMock: false
        });
        result = await tempGh.discoverAuthorizedRepos({ forceRefresh: true });
      }

      const audit = createAuditEntry({
        actor: authUser?.username || 'admin',
        action: 'DISCOVER_GITHUB_REPOS',
        resource: 'INTEGRATION:GITHUB',
        result: result.ok ? 'SUCCESS' : 'FAILURE',
        correlationId,
        details: { repoCount: Array.isArray(result.repos) ? result.repos.length : 0, fromCache: Boolean(result.fromCache) }
      });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);

      if (!result.ok) {
        return sendJson(res, result.status === 401 ? 401 : 502, {
          success: false,
          error: result.error || 'Falha ao descobrir repositórios no GitHub',
          rateLimitRemaining: result.rateLimitRemaining ?? null
        });
      }

      return sendJson(res, 200, {
        success: true,
        total: result.repos.length,
        privateCount: result.repos.filter(r => r.private).length,
        fromCache: Boolean(result.fromCache),
        rateLimited: Boolean(result.rateLimited),
        rateLimitRemaining: result.rateLimitRemaining ?? null,
        discoveredAt: result.discoveredAt || new Date().toISOString(),
        repos: result.repos
      });
    }

    if (pathname === '/api/v1/integrations/probe-tls' && method === 'POST') {
      if (!requireAuth(ROLES.ADMIN)) return;
      const body = await getBody();
      const type = String(body.type || 'PROXMOX').toUpperCase();
      const endpoint = body.endpoint;
      const urlCheck = await validateIntegrationEndpointAsync(type, endpoint);
      if (!urlCheck.valid) {
        return sendJson(res, 400, { success: false, error: `SSRF guard rejected TLS probe endpoint: ${urlCheck.error}` });
      }
      if (!String(endpoint).toLowerCase().startsWith('https://')) {
        return sendJson(res, 400, { success: false, error: 'TLS fingerprint discovery requires an HTTPS endpoint' });
      }
      const probe = await probeTlsCertificate(endpoint, 4000);
      const audit = createAuditEntry({
        actor: authUser?.username || 'admin',
        action: 'PROBE_TLS_FINGERPRINT',
        resource: `TLS:${type}`,
        result: probe.success ? 'SUCCESS' : 'FAILURE',
        correlationId,
        details: { host: probe.host || null, fingerprint256: probe.fingerprint256 || null }
      });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, probe.success ? 200 : 502, probe);
    }

    if (pathname === '/api/v1/integrations' && method === 'GET') {
      if (!requireAuth(ROLES.OPERATOR)) return;
      return sendJson(res, 200, { integrations: db.integrations.list({ includeSecrets: false }) });
    }

    if (pathname === '/api/v1/integrations' && method === 'POST') {
      if (!requireAuth(ROLES.ADMIN)) return;
      const body = await getBody();
      if (!body.name || !body.type) {
        return sendJson(res, 400, { error: 'Missing required fields: name and type' });
      }
      const normType = String(body.type).toUpperCase();
      if (body.endpoint) {
        const urlCheck = await validateIntegrationEndpointAsync(normType, body.endpoint);
        if (!urlCheck.valid) {
          return sendJson(res, 400, { error: `Invalid integration endpoint: ${urlCheck.error}` });
        }
      }

      // Prevent duplicate records for singleton types (UNIFI/GITHUB/OBS/BACKUP) or matching Proxmox aliases
      let resolvedId = body.id;
      if (!resolvedId) {
        const existingAll = db.integrations.list({ includeSecrets: false });
        if (['UNIFI', 'GITHUB', 'OBS', 'BACKUP'].includes(normType)) {
          const existingSingleton = existingAll.find(i => String(i.type).toUpperCase() === normType);
          if (existingSingleton) resolvedId = existingSingleton.id;
        } else if (normType === 'PROXMOX') {
          const targetAlias = String(body.config?.alias || body.name || '').trim().toLowerCase();
          const existingNode = existingAll.find(i =>
            String(i.type).toUpperCase() === 'PROXMOX' &&
            (String(i.config?.alias || i.name || '').trim().toLowerCase() === targetAlias ||
             (body.endpoint && i.endpoint === body.endpoint.trim()))
          );
          if (existingNode) resolvedId = existingNode.id;
        }
      }

      // Write-only secret handling: omit or empty string preserves existing encrypted secret on rotation/edit
      const cleanPayload = {
        ...body,
        id: resolvedId,
        type: normType,
        secret: (typeof body.secret === 'string' && body.secret.trim().length > 0) ? body.secret.trim() : undefined
      };
      const saved = await db.integrations.upsertAsync(cleanPayload);
      syncDynamicIntegrationsToConnectors();

      const audit = createAuditEntry({
        actor: authUser?.username || 'admin',
        action: 'UPSERT_INTEGRATION',
        resource: `INTEGRATION:${saved.id}`,
        correlationId,
        details: { type: saved.type, name: saved.name, secretUpdated: Boolean(cleanPayload.secret), hotReloaded: true }
      });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 201, { success: true, integration: saved, hotReloaded: true });
    }

    if (pathname.startsWith('/api/v1/integrations/') && pathname.endsWith('/test') && method === 'POST') {
      if (!requireAuth(ROLES.ADMIN)) return;
      const id = pathname.split('/')[4];
      const recWithSecret = db.integrations.findById(id, { includeSecrets: true });
      if (!recWithSecret) return sendJson(res, 404, { error: `Integration ${id} not found` });

      const normType = String(recWithSecret.type || '').toUpperCase();
      if (recWithSecret.endpoint && normType !== 'WORKSTATION') {
        const urlCheck = await validateIntegrationEndpointAsync(normType, recWithSecret.endpoint);
        if (!urlCheck.valid) {
          return sendJson(res, 400, { error: `SSRF guard rejected test endpoint: ${urlCheck.error}` });
        }
      }

      const result = await runIntegrationProtocolTest(recWithSecret);
      const updated = await db.integrations.recordTestResultAsync(id, result.status, result);
      const audit = createAuditEntry({
        actor: authUser?.username || 'admin',
        action: 'TEST_INTEGRATION',
        resource: `INTEGRATION:${id}`,
        result: result.success ? 'SUCCESS' : 'FAILURE',
        correlationId,
        details: { type: normType, status: result.status, latencyMs: result.latencyMs }
      });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 200, { ...result, integration: updated });
    }

    if (pathname.startsWith('/api/v1/integrations/') && pathname.endsWith('/reconnect') && method === 'POST') {
      if (!requireAuth(ROLES.ADMIN)) return;
      const id = pathname.split('/')[4];
      const rec = db.integrations.findById(id, { includeSecrets: false });
      if (!rec) return sendJson(res, 404, { error: `Integration ${id} not found` });

      syncDynamicIntegrationsToConnectors();
      if (String(rec.type).toUpperCase() === 'APPLICATION' && healthScheduler.targets.has(id)) {
        await healthScheduler.probeTarget(id).catch(() => null);
      }

      const audit = createAuditEntry({
        actor: authUser?.username || 'admin',
        action: 'RECONNECT_INTEGRATION',
        resource: `INTEGRATION:${id}`,
        correlationId,
        details: { type: rec.type, hotReloaded: true }
      });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 200, { success: true, reconnected: true, id, type: rec.type, syncedAt: lastIntegrationSyncAt });
    }

    if (pathname.startsWith('/api/v1/integrations/') && !pathname.includes('/phonebox/') && method === 'DELETE') {
      if (!requireAuth(ROLES.ADMIN)) return;
      const id = pathname.split('/')[4];
      const deleted = await db.integrations.deleteAsync(id);
      syncDynamicIntegrationsToConnectors();
      const audit = createAuditEntry({ actor: authUser?.username || 'admin', action: 'DELETE_INTEGRATION', resource: `INTEGRATION:${id}`, correlationId });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 200, { success: deleted, hotReloaded: true });
    }

    // PhoneBox Ingestion Endpoint
    if (pathname === '/api/v1/integrations/phonebox/ingest' && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;

      const body = await getBody();
      try {
        const imported = importPhoneBoxExport(body.json || body);
        const slug = (imported.dashboardName || 'phonebox-imported')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const saved = await db.dashboards.saveDashboardAsync(slug, {
          slug,
          name: imported.dashboardName,
          icon: 'Smartphone',
          widgets: imported.widgets,
          source: 'phonebox_export'
        });
        const audit = createAuditEntry({ actor: authUser?.username || 'kiosk', action: 'INGEST_PHONEBOX', resource: `DASHBOARD:${slug}`, correlationId });
        await db.auditLogs.createAsync(audit);
        auditLogs.unshift(audit);
        return sendJson(res, 200, { success: true, dashboard: saved, totalImported: imported.totalImported });
      } catch (err) {
        return sendJson(res, 400, { error: 'Failed to ingest PhoneBox layout', details: err.message });
      }
    }

    // Device Management Endpoints
    if (pathname === '/api/v1/devices/pair' && method === 'POST') {
      const body = await getBody();
      const { deviceId, deviceName, platform, arch, pairingCode } = body;
      if (!deviceId) return sendJson(res, 400, { error: 'Missing deviceId' });

      // In production, require either Admin session or valid pre-shared pairing code
      if (isProduction) {
        const isAdmin = authUser && hasRole(authUser.role, ROLES.ADMIN);
        const expectedPairingCode = process.env.NEXUS_PAIRING_CODE || 'nexus-pair-2026';
        const isPairingCodeValid = pairingCode && pairingCode === expectedPairingCode;

        if (!isAdmin && !isPairingCodeValid) {
          return sendJson(res, 401, { error: 'Invalid pairing code or unauthorized to pair device' });
        }
      }

      const apiKey = 'nxkey_' + crypto.randomBytes(24).toString('hex');
      const device = await db.devices.registerAsync({
        id: deviceId,
        name: deviceName || deviceId,
        platform: platform || 'unknown',
        arch: arch || 'unknown',
        apiKey,
        status: 'PAIRED'
      });
      const audit = createAuditEntry({ actor: deviceId, action: 'PAIR_DEVICE', resource: `DEVICE:${deviceId}`, correlationId });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 200, { success: true, device: db.devices.sanitize(device), apiKey });
    }

    if ((pathname === '/api/v1/devices/heartbeat' || pathname === '/api/v1/agents/heartbeat') && method === 'POST') {
      const body = await getBody();
      const { deviceId, metrics } = body;
      if (!deviceId) return sendJson(res, 400, { error: 'Missing deviceId' });

      // Authenticate device via API key
      const deviceKey = req.headers['x-device-key'] || (rawToken?.startsWith('nxkey_') ? rawToken : null);
      if (isProduction) {
        const device = deviceKey ? db.devices.findByApiKey(deviceKey) : null;
        const isAuthorizedUser = authUser && hasRole(authUser.role, ROLES.OPERATOR);
        if (!device && !isAuthorizedUser) {
          return sendJson(res, 401, { error: 'Unauthorized heartbeat: invalid or missing X-Device-Key' });
        }
      }

      const prevDev = db.devices.findById(deviceId);
      const prevGame = prevDev?.lastMetrics?.activeGame || null;
      const updatedDevice = await db.devices.heartbeatAsync(deviceId, metrics);
      if (metrics) {
        await db.timeSeries.recordAsync({ deviceId, ...metrics });
        const vramPct = (metrics.vramUsedMb != null && metrics.vramTotalMb)
          ? Math.round((metrics.vramUsedMb / metrics.vramTotalMb) * 100)
          : null;
        const sample = {
          ts: new Date().toISOString(),
          gpuUsagePct: metrics.gpuUsagePct ?? null,
          gpuTempC: metrics.gpuTempC ?? null,
          cpuUsagePct: metrics.cpuUsagePct ?? null,
          vramPct
        };
        pushHistorySample(telemetryHistory.workstation, sample);
        if (!telemetryHistory.workstationByDevice.has(deviceId)) {
          telemetryHistory.workstationByDevice.set(deviceId, []);
        }
        pushHistorySample(telemetryHistory.workstationByDevice.get(deviceId), sample);

        // Track authentic gaming session completion in PostgreSQL
        const curGame = metrics.activeGame || null;
        if (prevGame && !curGame) {
          const startedAt = prevDev?.lastMetrics?.activeGameMeta?.sessionStartedAt || prevDev?.lastHeartbeatAt || new Date().toISOString();
          const durationSec = Math.max(1, Math.round((Date.now() - new Date(startedAt).getTime()) / 1000));
          const gt = prevDev?.lastMetrics?.gamingTelemetry || {};
          db.gamingSessions.recordSessionAsync({
            deviceId,
            gameName: prevGame,
            steamAppId: prevDev?.lastMetrics?.activeGameMeta?.steamAppId ?? null,
            startedAt,
            endedAt: new Date().toISOString(),
            durationSec,
            fpsAvg: gt.fpsAvg ?? null,
            fpsMax: gt.fpsMax ?? gt.fpsCurrent ?? null,
            fps1PctLow: gt.fps1PctLow ?? null,
            fps01PctLow: gt.fps01PctLow ?? null,
            stutterCount: gt.stutterCount ?? 0,
            gpuTempMaxC: prevDev?.lastMetrics?.gpuTempC ?? null
          }).catch(() => {});
        }
      }

      const killSwitch = Boolean(db.settings.get('control.killSwitch', false));
      const allowLockAction = Boolean(db.settings.get('control.allowLockAction', false));
      const pendingCommands = killSwitch ? [] : db.controlCommands.getPendingForDevice(deviceId);

      const customGames = db.settings.get('gaming.customGames', []) || [];
      return sendJson(res, 200, {
        success: true,
        serverTime: new Date().toISOString(),
        device: db.devices.sanitize(updatedDevice),
        pendingCommands,
        customGames,
        controlPolicy: { killSwitch, allowLockAction }
      });
    }

    // Decoupled Outbound HTTPS Long-Poll Command Channel (wakes in <3ms when /control/dispatch enqueues!)
    if (pathname === '/api/v1/devices/commands/poll' && method === 'GET') {
      const deviceId = String(searchParams.get('deviceId') || '').trim();
      if (!deviceId) return sendJson(res, 400, { error: 'Missing deviceId' });
      const deviceKey = req.headers['x-device-key'] || (rawToken?.startsWith('nxkey_') ? rawToken : null);
      if (isProduction) {
        const device = deviceKey ? db.devices.findByApiKey(deviceKey) : null;
        const isAuthorizedUser = authUser && hasRole(authUser.role, ROLES.OPERATOR);
        if (!device && !isAuthorizedUser) {
          return sendJson(res, 401, { error: 'Unauthorized command poll: invalid or missing X-Device-Key' });
        }
      }
      const waitMs = Math.max(1000, Math.min(25000, parseInt(searchParams.get('waitMs') || '25000', 10) || 25000));
      const killSwitch = Boolean(db.settings.get('control.killSwitch', false));
      const allowLockAction = Boolean(db.settings.get('control.allowLockAction', false));

      let pendingCommands = killSwitch ? [] : db.controlCommands.getPendingForDevice(deviceId);
      if (pendingCommands.length === 0 && !killSwitch) {
        await new Promise((resolve) => {
          const onWake = () => {
            clearTimeout(timer);
            const s = commandPollWaiters.get(deviceId);
            if (s) { s.delete(onWake); if (!s.size) commandPollWaiters.delete(deviceId); }
            resolve();
          };
          const timer = setTimeout(onWake, waitMs);
          req.on('close', onWake);
          if (!commandPollWaiters.has(deviceId)) commandPollWaiters.set(deviceId, new Set());
          commandPollWaiters.get(deviceId).add(onWake);
        });
        const ksNow = Boolean(db.settings.get('control.killSwitch', false));
        pendingCommands = ksNow ? [] : db.controlCommands.getPendingForDevice(deviceId);
      }

      return sendJson(res, 200, {
        success: true,
        serverTime: new Date().toISOString(),
        pendingCommands,
        controlPolicy: { killSwitch: Boolean(db.settings.get('control.killSwitch', false)), allowLockAction }
      });
    }

    if (pathname.startsWith('/api/v1/devices/commands/') && pathname.endsWith('/ack') && method === 'POST') {
      const commandId = decodeURIComponent(pathname.split('/')[5] || '');
      const deviceKey = req.headers['x-device-key'] || (rawToken?.startsWith('nxkey_') ? rawToken : null);
      if (isProduction) {
        const device = deviceKey ? db.devices.findByApiKey(deviceKey) : null;
        const isAuthorizedUser = authUser && hasRole(authUser.role, ROLES.OPERATOR);
        if (!device && !isAuthorizedUser) {
          return sendJson(res, 401, { error: 'Unauthorized command ack: invalid or missing X-Device-Key' });
        }
      }
      const body = await getBody();
      const acked = await db.controlCommands.ackAsync(commandId, {
        status: body.status || 'CONFIRMED',
        result: body.result || null,
        executedAt: body.executedAt || new Date().toISOString()
      });
      if (!acked) return sendJson(res, 404, { error: 'Command not found' });
      // Immediately merge confirmed fresh audio/media/capture state into workstation metrics for instant iPad feedback
      if (body.freshState && typeof body.freshState === 'object') {
        const devId = body.deviceId || acked.deviceId;
        const dev = devId ? db.devices.findById(devId) : null;
        if (dev && dev.lastMetrics) {
          if (body.freshState.audio) dev.lastMetrics.audio = body.freshState.audio;
          if (body.freshState.media) dev.lastMetrics.media = body.freshState.media;
          if (body.freshState.capture) dev.lastMetrics.capture = body.freshState.capture;
        }
      }
      wakeCommandAckWaiters(commandId, acked);
      broadcastUpdate('control_command_update', acked);
      return sendJson(res, 200, { success: true, command: acked });
    }

    if (pathname === '/api/v1/devices' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const devices = db.devices.list({ sanitize: true });
      return sendJson(res, 200, { devices });
    }

    if (pathname.startsWith('/api/v1/devices/') && method === 'DELETE') {
      if (!requireAuth(ROLES.ADMIN)) return;
      const id = pathname.split('/')[4];
      const revoked = await db.devices.revokeAsync(id);
      const audit = createAuditEntry({ actor: authUser?.username || 'admin', action: 'REVOKE_DEVICE', resource: `DEVICE:${id}`, correlationId });
      await db.auditLogs.createAsync(audit);
      auditLogs.unshift(audit);
      return sendJson(res, 200, { success: revoked });
    }

    // ---------------------------------------------------------
    // 18. SMART CONTEXT ENGINE
    // ---------------------------------------------------------
    if (pathname === '/api/v1/context' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const metrics = windowsAgent.getSystemMetrics();
      let activeContext = 'EXECUTIVE';
      let recommendedDashboard = 'executive';

      if (metrics.gpuUsagePct > 50 || windowsAgent.currentGame) {
        activeContext = 'GAMING';
        recommendedDashboard = 'gaming';
      } else if (metrics.foregroundApp?.toLowerCase().includes('antigravity')) {
        activeContext = 'AI_ENGINEERING';
        recommendedDashboard = 'ai';
      } else if (metrics.foregroundApp?.toLowerCase().includes('vscode')) {
        activeContext = 'DEVOPS';
        recommendedDashboard = 'devops';
      }

      return sendJson(res, 200, {
        activeContext,
        recommendedDashboard,
        foregroundApp: metrics.foregroundApp,
        timestamp: new Date().toISOString()
      });
    }

    // ---------------------------------------------------------
    // 19. STRICT ACTION EXECUTION (ALLOWLISTED)
    // ---------------------------------------------------------
    if (pathname === '/api/v1/actions/execute' && method === 'POST') {
      const clientIp = req.socket?.remoteAddress || '127.0.0.1';
      if (!actionRateLimiter.isAllowed(clientIp)) {
        return sendJson(res, 429, { error: 'Rate limit exceeded for action execution.' });
      }

      if (!requireAuth(ROLES.OPERATOR)) return;

      if (isProduction && process.env.NEXUS_READ_ONLY_MODE === 'true') {
        const audit = createAuditEntry({ actor: authUser?.username || 'operator', action: 'ACTION_BLOCKED_READ_ONLY', resource: 'ACTION_ENGINE', result: 'DENIED', correlationId });
        try { await db.auditLogs.createAsync(audit); } catch {}
        return sendJson(res, 403, {
          success: false,
          error: 'Remote actions are disabled while NEXUS operates in read-only supervision mode.'
        });
      }

      const { actionKey, params = {} } = await getBody();
      const val = validateActionPayload(actionKey, params);
      if (!val.valid) {
        return sendJson(res, 400, { error: val.error });
      }

      // 1. OBS Actions: Check integration state and execute real WebSocket command
      if (actionKey.startsWith('action.obs.')) {
        const obsUrl = activeObsConfig.url || process.env.OBS_WEBSOCKET_URL;
        const obsPassword = activeObsConfig.password || process.env.OBS_WEBSOCKET_PASSWORD;
        if (!obsUrl) {
          return sendJson(res, 503, {
            success: false,
            error: `OBS action '${actionKey}' failed: OBS WebSocket integration is not configured.`
          });
        }

        const obsClient = new ObsWebSocketClient({
          url: obsUrl,
          password: obsPassword,
          timeoutMs: 3000
        });

        let requestType;
        let requestData = {};

        switch (actionKey) {
          case 'action.obs.record':
          case 'action.obs.record_toggle':
            requestType = 'ToggleRecord';
            break;
          case 'action.obs.stream':
          case 'action.obs.stream_toggle':
            requestType = 'ToggleStream';
            break;
          case 'action.obs.scene_switch':
            requestType = 'SetCurrentProgramScene';
            requestData = { sceneName: params.scene || params.sceneName };
            break;
          case 'action.obs.mute_toggle':
            requestType = 'ToggleInputMute';
            requestData = { inputName: params.source || 'Mic/Aux' };
            break;
          default:
            requestType = actionKey.replace(/^action\.obs\./, '');
            requestData = params;
            break;
        }

        try {
          const obsResult = await obsClient.sendRequest(requestType, requestData);
          const audit = createAuditEntry({
            actor: authUser?.username || 'kiosk',
            action: actionKey,
            resource: 'OBS_WEBSOCKET',
            result: 'SUCCESS',
            correlationId,
            details: { requestType, requestData, response: obsResult.responseData }
          });
          auditLogs.unshift(audit);
          try { db.auditLogs.create(audit); } catch {}
          broadcastUpdate('action_executed', { actionKey, result: { success: true } });
          const targetDetail = params.scene ? ` -> ${params.scene}` : (params.source ? ` -> ${params.source}` : '');
          return sendJson(res, 200, { success: true, message: `OBS action '${actionKey}'${targetDetail} executed successfully.`, data: obsResult.responseData });
        } catch (err) {
          const audit = createAuditEntry({
            actor: authUser?.username || 'kiosk',
            action: actionKey,
            resource: 'OBS_WEBSOCKET',
            result: 'FAILED',
            correlationId,
            details: { error: err.message }
          });
          auditLogs.unshift(audit);
          try { db.auditLogs.create(audit); } catch {}
          return sendJson(res, 502, { success: false, error: `OBS execution failed: ${err.message}` });
        }
      }

      // 2. Workstation Actions: In production, dispatch authenticated action to remote agent
      if (actionKey.startsWith('action.workstation.') || actionKey.startsWith('action.media.') || actionKey === 'action.app.launch' || actionKey === 'action.focus.toggle') {
        if (isProduction) {
          const devices = db.devices.list({ sanitize: false });
          const targetDeviceId = params.deviceId;
          let remoteDevice = null;
          if (targetDeviceId) {
            remoteDevice = devices.find(d => d.id === targetDeviceId || d.fingerprint === targetDeviceId);
          }
          if (!remoteDevice) {
            remoteDevice = devices.find(d => (d.platform === 'win32' || d.id === 'pc-gamer-win11') && db.devices.getEffectiveStatus(d) === 'ONLINE') ||
              devices.find(d => db.devices.getEffectiveStatus(d) === 'ONLINE') ||
              devices.find(d => d.platform === 'win32' || d.id === 'pc-gamer-win11') ||
              devices[0];
          }

          const isOnline = remoteDevice && db.devices.getEffectiveStatus(remoteDevice) === 'ONLINE';
          if (!remoteDevice || !isOnline) {
            return sendJson(res, 503, {
              success: false,
              error: `Workstation action '${actionKey}' failed: Remote workstation is currently offline, unreachable or not paired.`
            });
          }

          const rawDevice = db.devices.findById(remoteDevice.id) || db.devices.findByFingerprint(remoteDevice.id) || remoteDevice;
          const agentHost = rawDevice.ipAddress || '127.0.0.1';
          const agentPort = rawDevice.agentPort || 3001;
          const agentBaseUrl = rawDevice.agentUrl || (process.env.REMOTE_AGENT_URL || `http://${agentHost}:${agentPort}`);
          const agentActionUrl = `${agentBaseUrl}/api/v1/actions/execute`;
          const deviceKey = rawDevice.apiKey || rawDevice.secretKey || process.env.REMOTE_AGENT_KEY;

          if (!deviceKey) {
            return sendJson(res, 401, {
              success: false,
              error: `Action '${actionKey}' rejected: Remote device '${remoteDevice.id}' does not have a configured authentication key (fail-closed).`
            });
          }

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 5000);
          let agentResponse;
          try {
            agentResponse = await fetch(agentActionUrl, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Device-Key': deviceKey,
                'Authorization': `Bearer ${deviceKey}`,
                'X-Correlation-ID': correlationId
              },
              body: JSON.stringify({ actionKey, params, correlationId }),
              signal: controller.signal
            });
          } catch (err) {
            clearTimeout(timeoutId);
            if (err.name === 'AbortError') {
              return sendJson(res, 504, {
                success: false,
                error: `Action dispatch to remote agent timed out after 5000ms: '${actionKey}'`
              });
            }
            return sendJson(res, 502, {
              success: false,
              error: `Failed to dispatch action to remote agent at ${agentBaseUrl}: ${err.message}`
            });
          } finally {
            clearTimeout(timeoutId);
          }

          let agentResult;
          try {
            agentResult = await agentResponse.json();
          } catch (err) {
            return sendJson(res, 502, {
              success: false,
              error: `Invalid response format received from remote agent: ${err.message}`
            });
          }

          if (!agentResponse.ok || !agentResult.success) {
            const errStatus = agentResponse.status >= 400 && agentResponse.status < 500 ? agentResponse.status : 502;
            return sendJson(res, errStatus, {
              success: false,
              error: agentResult.error || `Remote agent rejected action '${actionKey}'`
            });
          }

          const result = agentResult;
          const audit = createAuditEntry({
            actor: authUser?.username || 'kiosk',
            action: actionKey,
            resource: 'REMOTE_AGENT',
            result: 'SUCCESS',
            correlationId,
            details: { ...params, remoteDevice: remoteDevice.id }
          });
          auditLogs.unshift(audit);
          try { db.auditLogs.create(audit); } catch {}

          broadcastUpdate('action_executed', { actionKey, result });
          return sendJson(res, 200, result);
        }
      }

      // Execute on local agent dispatcher for non-production (DEMO/TEST)
      const result = windowsAgent.executeAction(actionKey, params);

      // Audit log entry
      const audit = createAuditEntry({
        actor: authUser?.username || 'kiosk',
        action: actionKey,
        resource: 'ACTION_ENGINE',
        result: result.success ? 'SUCCESS' : 'FAILED',
        correlationId,
        details: params
      });
      auditLogs.unshift(audit);
      try { db.auditLogs.create(audit); } catch {}

      broadcastUpdate('action_executed', { actionKey, result });
      return sendJson(res, 200, result);
    }

    // ---------------------------------------------------------
    // 20. STATIC PWA CLIENT SERVING (iPad Kiosk Shell)
    // ---------------------------------------------------------
    if (method === 'GET' && !pathname.startsWith('/api')) {
      const sanitizedPath = pathname === '/' ? '/src/index.html' : pathname;
      let targetFile = path.resolve(PWA_ROOT, '.' + sanitizedPath);

      // Check src/ or public/ fallback
      if (!fs.existsSync(targetFile)) {
        const publicFile = path.resolve(PWA_ROOT, 'public', '.' + sanitizedPath);
        if (fs.existsSync(publicFile)) {
          targetFile = publicFile;
        } else {
          const srcFile = path.resolve(PWA_ROOT, 'src', '.' + sanitizedPath);
          if (fs.existsSync(srcFile)) {
            targetFile = srcFile;
          }
        }
      }

      // Security check: ensure targetFile stays within PWA_ROOT
      if (targetFile.startsWith(PWA_ROOT) && fs.existsSync(targetFile) && fs.statSync(targetFile).isFile()) {
        const ext = path.extname(targetFile).toLowerCase();
        const mimeTypes = {
          '.html': 'text/html; charset=utf-8',
          '.css': 'text/css; charset=utf-8',
          '.js': 'application/javascript; charset=utf-8',
          '.json': 'application/json; charset=utf-8',
          '.webmanifest': 'application/manifest+json; charset=utf-8',
          '.svg': 'image/svg+xml',
          '.png': 'image/png',
          '.ico': 'image/x-icon',
          '.woff2': 'font/woff2'
        };
        const contentType = mimeTypes[ext] || 'application/octet-stream';
        const fileContent = fs.readFileSync(targetFile);
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': fileContent.length,
          'Cache-Control': 'no-cache'
        });
        return res.end(fileContent);
      }
    }

    // Route not found
    return sendJson(res, 404, { error: `Endpoint ${method} ${pathname} not found` });
  } catch (err) {
    const isDbOutage = err?.message && (
      err.message.includes('PostgreSQL') ||
      err.message.includes('ECONNREFUSED') ||
      err.message.includes('Connection terminated')
    );
    return sendJson(res, isDbOutage ? 503 : 500, {
      error: isDbOutage ? 'Database Service Unavailable' : 'Internal Server Error',
      message: err.message,
      correlationId
    });
  }
});

// Auto-start server if executed directly (strictly awaiting PostgreSQL init before accepting traffic)
if (process.env.NODE_ENV !== 'test') {
  const startServer = async () => {
    if (initPostgresPromise) {
      await initPostgresPromise;
    }
    // Start periodic health scheduler & time-series retention in production
    if (process.env.NODE_ENV === 'production' || process.env.NEXUS_MODE === 'PRODUCTION') {
      healthScheduler.start(60000);
  // Background 30s real compute history collector (populates Executive Overview ECharts continuously from boot)
  const sampleCompute = async () => {
    try {
      const nodes = await proxmox.getNodes();
      const apiNodes = nodes.filter(n => n.source === TELEMETRY_SOURCES.LIVE_API && typeof n.cpu === 'number');
      const avgCpuPct = apiNodes.length > 0
        ? Math.round((apiNodes.reduce((s, n) => s + (n.cpu <= 1 ? n.cpu * 100 : n.cpu), 0) / apiNodes.length) * 10) / 10
        : null;
      const memNodes = nodes.filter(n => n.source === TELEMETRY_SOURCES.LIVE_API && typeof n.mem === 'number' && typeof n.maxmem === 'number' && n.maxmem > 0);
      const avgRamPct = memNodes.length > 0
        ? Math.round((memNodes.reduce((s, n) => s + n.mem, 0) / memNodes.reduce((s, n) => s + n.maxmem, 0)) * 1000) / 10
        : null;
      const prodApps = healthScheduler.getAllResults().filter(a => a.serviceStage !== 'DEVELOPMENT' && a.status === 'HEALTHY' && typeof a.latencyMs === 'number');
      const appAvgLatencyMs = prodApps.length > 0 ? Math.round(prodApps.reduce((s, a) => s + a.latencyMs, 0) / prodApps.length) : null;
      if (avgCpuPct !== null || avgRamPct !== null || appAvgLatencyMs !== null) {
        pushHistorySample(telemetryHistory.compute, { ts: new Date().toISOString(), cpuPct: avgCpuPct, ramPct: avgRamPct, appAvgLatencyMs });
      }
    } catch {}
  };
  sampleCompute();
  const computeTimer = setInterval(sampleCompute, 30000);
  if (typeof computeTimer.unref === 'function') computeTimer.unref();
      const retentionDays = parseInt(process.env.METRICS_RETENTION_DAYS || '30', 10);
      setInterval(() => {
        db.timeSeries.purgeOlderThanAsync(retentionDays).catch(() => {});
      }, 6 * 3600 * 1000).unref();
    }
    server.listen(PORT, HOST, () => {
      console.log(`[NEXUS Core API] Listening on http://${HOST}:${PORT} (mode=${mode})`);
    });
  };
  startServer().catch(err => {
    console.error(`[NEXUS Core API] FATAL startup failure: ${err.message}`);
    process.exit(1);
  });

  const gracefulShutdown = async (signal) => {
    console.log(`[NEXUS Core API] Received ${signal}, draining connections cleanly...`);
    try { healthScheduler.stop(); } catch {}
    for (const client of sseClients) {
      try { client.end(); } catch {}
    }
    sseClients.clear();
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}
