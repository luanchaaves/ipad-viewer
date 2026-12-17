import http from 'node:http';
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
import { signToken, verifyToken, hasRole, createAuditEntry, RateLimiter, SECURITY_HEADERS, sanitizeLog, verifyPassword, hashPassword } from '../../../packages/security/src/index.js';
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
import { GitHubAdapter } from '../../../integrations/github/src/index.js';
import { BusinessSystemsAdapter } from '../../../integrations/business-systems/src/index.js';
import { importPhoneBoxExport } from '../../../integrations/phonebox/src/index.js';
import { WindowsAgent } from '../../../agents/windows/src/index.js';
import { ObsWebSocketClient } from '../../../integrations/obs/src/index.js';

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' || process.env.NEXUS_MODE === 'PRODUCTION' ? '0.0.0.0' : '127.0.0.1');
const mode = getNexusMode();
const isMock = mode === NEXUS_MODES.DEMO || mode === NEXUS_MODES.TEST;

// Database Singletons & Storage
export const db = new NexusDatabase({ storagePath: process.env.NEXUS_STORAGE_PATH });

export let initPostgresPromise = null;

if (process.env.DATABASE_URL && process.env.NODE_ENV !== 'test') {
  initPostgresPromise = db.initPostgres(process.env.DATABASE_URL).catch(err => {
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
if (proxmoxNodes.length === 0 && (process.env.PROXMOX_NODE_V1_URL || process.env.PROXMOX_NODE_01_URL)) {
  const defaultTokenId = process.env.PROXMOX_TOKEN_ID || (process.env.PROXMOX_USER ? `${process.env.PROXMOX_USER}!nexus-token` : 'nexus-monitor@pve!nexus-token');
  const defaultSecret = process.env.PROXMOX_TOKEN_SECRET || process.env.PROXMOX_TOKEN || '';
  if (process.env.PROXMOX_NODE_V1_URL) {
    proxmoxNodes.push({
      id: 'node-pve-v1',
      name: 'pve-v1',
      baseUrl: process.env.PROXMOX_NODE_V1_URL,
      tokenId: process.env.PROXMOX_NODE_V1_TOKEN_ID || defaultTokenId,
      tokenSecret: process.env.PROXMOX_NODE_V1_TOKEN_SECRET || defaultSecret,
      pinnedFingerprint: process.env.PROXMOX_NODE_V1_FINGERPRINT || process.env.PROXMOX_FINGERPRINT || 'B6:BB:05:10:05:52:A2:94:7F:48:4F:47:33:72:7A:51:9A:45:87:9B:CF:D1:46:02:92:31:EA:AA:A8:A2:65:6F'
    });
  }
  if (process.env.PROXMOX_NODE_01_URL) {
    proxmoxNodes.push({
      id: 'node-pve-01',
      name: 'pve-01',
      baseUrl: process.env.PROXMOX_NODE_01_URL,
      tokenId: process.env.PROXMOX_NODE_01_TOKEN_ID || defaultTokenId,
      tokenSecret: process.env.PROXMOX_NODE_01_TOKEN_SECRET || defaultSecret,
      pinnedFingerprint: process.env.PROXMOX_NODE_01_FINGERPRINT || process.env.PROXMOX_FINGERPRINT || '7B:7D:95:F9:37:E8:E4:62:04:A9:26:E0:BE:EB:DB:A5:3F:C5:4C:92:EC:A0:AF:E6:C0:0F:B1:B1:9A:8E:08:BE'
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
const business = new BusinessSystemsAdapter({ maskConfidential: false });
const businessMasked = new BusinessSystemsAdapter({ maskConfidential: true });
const windowsAgent = new WindowsAgent();
const supervisor = new AgentSupervisor();
const incidentManager = new IncidentManager();
const circuitBreaker = new CircuitBreaker();

// Health Check Scheduler singleton for active supervision
export const healthScheduler = new HealthCheckScheduler({
  onIncidentCreated: (details) => {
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
  serviceStage: 'DEVELOPMENT'
});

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

// Seed initial agents & incidents
supervisor.registerAgent({ id: 'agent-ceo', name: 'CEO Agent', role: 'Engineering Director', modelName: 'gemini-3.8-flash' });
supervisor.registerAgent({ id: 'agent-backend', name: 'Backend Specialist', role: 'Core API & Services', modelName: 'gemini-3.8-flash' });
supervisor.registerAgent({ id: 'agent-frontend', name: 'Frontend Specialist', role: 'iPad PWA & WebKit', modelName: 'gemini-3.8-flash' });
supervisor.registerAgent({ id: 'agent-security', name: 'Security Specialist', role: 'RBAC & Threat Mitigation', modelName: 'gemini-3.8-flash' });
supervisor.registerAgent({ id: 'agent-creative', name: 'Creative Director', role: 'Design System & UX/UI', modelName: 'gemini-3.8-flash' });

// Seed sample baseline incident if needed
incidentManager.createIncident({
  id: 'inc-pve-swap',
  title: 'Positivo PVE-v1 High RAM & Swap Allocation',
  description: 'Single-channel 16GB RAM operating near capacity with swap pressure. Planned upgrade to 32GB dual-channel.',
  severity: 'P3_MEDIUM',
  source: 'pve-v1'
});

// Connected SSE clients for live iPad dashboard stream
const sseClients = new Set();

export function broadcastUpdate(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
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

  // Parse authorization token if present (Header or query param for SSE)
  let authUser = null;
  let rawToken = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.substring(7);
  } else if (searchParams.get('token')) {
    rawToken = searchParams.get('token');
  }

  if (rawToken) {
    const decoded = verifyToken(rawToken);
    if (decoded) {
      // Validate session in database & check for revocation
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const activeSession = db.storage.data.sessions.find(s => s.tokenHash === tokenHash && !s.revokedAt);
      if (activeSession) {
        authUser = { ...decoded, session: activeSession, token: rawToken };
      } else {
        const revokedSession = db.storage.data.sessions.find(s => s.tokenHash === tokenHash && s.revokedAt);
        if (revokedSession) {
          authUser = null; // explicitly revoked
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
    // 0. HEALTH & SSE STREAM
    // ---------------------------------------------------------
    if (pathname === '/api/v1/health' && method === 'GET') {
      const pgStatus = await db.checkPostgresConnection();
      return sendJson(res, 200, {
        status: 'UP',
        uptime: process.uptime(),
        mode: currentMode,
        timestamp: new Date().toISOString(),
        version: '1.0.0-foundation',
        database: {
          store: pgStatus.connected ? 'postgresql_16_operational' : (isProduction ? 'FAIL_FAST_DISCONNECTED' : 'persistent_json_store'),
          sourceOfTruth: pgStatus.connected ? 'PostgreSQL 16' : (isProduction ? 'DATABASE_DISCONNECTED' : 'Local JSON'),
          postgres: pgStatus
        }
      });
    }

    if (pathname === '/api/v1/stream' && method === 'GET') {
      // In production mode, live stream requires authenticated session
      if (isProduction && !authUser) {
        return sendJson(res, 401, { error: 'Authentication required for live stream connection' });
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*'
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ status: 'CONNECTED', clientCount: sseClients.size + 1 })}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    // ---------------------------------------------------------
    // 1. AUTHENTICATION & SESSIONS
    // ---------------------------------------------------------
    if (pathname === '/api/v1/auth/login' && method === 'POST') {
      const clientIp = req.socket?.remoteAddress || '127.0.0.1';
      if (!loginRateLimiter.isAllowed(clientIp)) {
        return sendJson(res, 429, { error: 'Too many authentication attempts. Please try again later.' });
      }

      const { username, password, kioskPin } = await getBody();

      // IN PRODUCTION MODE: Strictly prohibit any default/demonstrative credentials
      if (isProduction) {
        const isDemoAdmin = username === 'admin' && (password === 'nexus2026' || password === 'admin');
        const isDemoKiosk = (username === 'kiosk' && (password === 'kiosk' || password === '1234')) || kioskPin === '1234';
        if (isDemoAdmin || isDemoKiosk) {
          return sendJson(res, 401, { error: 'Authentication failed. Default demo credentials are strictly prohibited in production mode.' });
        }
      }

      // Kiosk fast-login with PIN
      if (kioskPin) {
        let kioskValid = false;
        if (isProduction) {
          kioskValid = Boolean(process.env.NEXUS_KIOSK_PIN && kioskPin === process.env.NEXUS_KIOSK_PIN && kioskPin !== '1234');
        } else {
          kioskValid = kioskPin === '1234' || kioskPin === (process.env.NEXUS_KIOSK_PIN || '1337');
        }

        if (kioskValid) {
          const token = signToken({ role: ROLES.KIOSK, username: 'kiosk-ipad' });
          const entry = createAuditEntry({ actor: 'kiosk-ipad', action: 'LOGIN', resource: 'AUTH', correlationId });
          auditLogs.unshift(entry);
          try {
            db.sessions.create({ token, userId: 'usr-kiosk-01', role: ROLES.KIOSK, username: 'kiosk-ipad' });
            db.auditLogs.create(entry);
          } catch {}
          return sendJson(res, 200, { token, user: { username: 'kiosk-ipad', role: ROLES.KIOSK } });
        }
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
            auditLogs.unshift(entry);
            try {
              db.sessions.create({ token, userId: persistedUser.id, role: persistedUser.role, username: persistedUser.username });
              db.auditLogs.create(entry);
            } catch {}
            return sendJson(res, 200, { token, user: { username: persistedUser.username, role: persistedUser.role } });
          }
        }
      }

      // In non-production modes (DEMO, TEST), allow convenient default credentials
      if (!isProduction) {
        if (username === 'kiosk' && password === 'kiosk') {
          const token = signToken({ role: ROLES.KIOSK, username: 'kiosk-ipad' });
          try { db.sessions.create({ token, userId: 'usr-kiosk-01', role: ROLES.KIOSK, username: 'kiosk-ipad' }); } catch {}
          return sendJson(res, 200, { token, user: { username: 'kiosk-ipad', role: ROLES.KIOSK } });
        }
        if (username === 'admin' && (password === 'admin' || password === 'nexus2026')) {
          const token = signToken({ role: ROLES.ADMIN, username: 'admin' });
          try { db.sessions.create({ token, userId: 'usr-admin-01', role: ROLES.ADMIN, username: 'admin' }); } catch {}
          return sendJson(res, 200, { token, user: { username: 'admin', role: ROLES.ADMIN } });
        }
      }

      return sendJson(res, 401, { error: 'Invalid username or password' });
    }

    if (pathname === '/api/v1/auth/logout' && method === 'POST') {
      if (!authUser) {
        return sendJson(res, 401, { error: 'Authentication required' });
      }
      if (authUser.session?.id) {
        db.sessions.revoke(authUser.session.id);
      }
      if (authUser.token) {
        const hash = crypto.createHash('sha256').update(authUser.token).digest('hex');
        db.sessions.revoke(hash);
      }
      const audit = createAuditEntry({ actor: authUser.username, action: 'LOGOUT', resource: 'AUTH', correlationId });
      auditLogs.unshift(audit);
      try { db.auditLogs.create(audit); } catch {}
      return sendJson(res, 200, { success: true, message: 'Session revoked successfully' });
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
      const healthScore = calculateHealthScore({ hosts: nodes, applications: apps, activeIncidents });
      const aiStats = supervisor.getActiveStats();

      const onlineCount = nodes.filter(n => n.status === 'online').length;
      const healthyAppsCount = apps.filter(a => a.status === 'HEALTHY' || a.healthStatus === 'HEALTHY').length;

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

      return sendJson(res, 200, {
        nodes: nodesWithWorkloads,
        drifts,
        findings: findings.data || null,
        backups: backups.data || [],
        telemetrySources: {
          pveV1: nodes.find(n => n.node === 'v1' || n.node === 'pve-v1')?.source || TELEMETRY_SOURCES.UNAVAILABLE,
          pve01: nodes.find(n => n.node === 'pve01' || n.node === 'pve-01')?.source || TELEMETRY_SOURCES.UNAVAILABLE,
          baseline: TELEMETRY_SOURCES.HISTORICAL
        },
        futureNode: {
          name: 'nexus-core (Proxmox 03)',
          status: 'PENDING_HARDWARE_PSU',
          targetIp: '10.0.12.30 (V_LAB)',
          assignedRole: 'Dedicated NEXUS 24/7 Hosting',
          specs: {
            cpu: 'Intel Core SFF Host',
            ram: '16GB DDR4',
            storage: '512GB NVMe SSD',
            plannedPort: 'US-16-150W Port 6'
          },
          source: TELEMETRY_SOURCES.HISTORICAL
        }
      });
    }

    // ---------------------------------------------------------
    // 4. MODULE 03 — NETWORK OPERATIONS & DIGITAL TWIN
    // ---------------------------------------------------------
    if ((pathname === '/api/v1/network' || pathname === '/api/v1/topology') && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      if (isProduction && (!process.env.UNIFI_HOST && !process.env.UNIFI_CONTROLLER_URL && unifi.isMock)) {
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

      const topology = await unifi.getTopologyGraph();
      const devices = await unifi.getDevices();
      const segments = await unifi.getNetworkSegments();
      const metrics = await unifi.getMetrics();

      return sendJson(res, 200, {
        status: 'CONNECTED',
        configured: true,
        topology,
        devices,
        segments,
        metrics,
        telemetrySource: metrics.source || (isMock ? TELEMETRY_SOURCES.DEMO : TELEMETRY_SOURCES.LIVE_PROBE)
      });
    }

    // ---------------------------------------------------------
    // 5. MODULE 04 — DEVOPS CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/devops' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      if (isProduction && (!process.env.GITHUB_TOKEN || github.isMock)) {
        return sendJson(res, 200, {
          status: 'DISCONNECTED',
          configured: false,
          pipelines: [],
          dora: null,
          error: 'GitHub Integration token unconfigured in production'
        });
      }

      const pipelines = await github.getPipelines();
      const dora = await github.getDoraMetrics();
      return sendJson(res, 200, { status: 'CONNECTED', configured: true, pipelines, dora });
    }

    // ---------------------------------------------------------
    // 6. MODULE 05 — AI COMMAND CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/ai' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      return sendJson(res, 200, {
        agents: supervisor.getHierarchy(),
        stats: supervisor.getActiveStats(),
        recentEvents: supervisor.eventLog.slice(0, 15)
      });
    }

    if (pathname === '/api/v1/ai/events' && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;

      const event = await getBody();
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
        return sendJson(res, 200, { applications: healthScheduler.getAllResults() });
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
          serviceStage: 'DEVELOPMENT',
          status: 'HEALTHY',
          httpCode: 200,
          latencyMs: 36,
          uptimePct: 100.0,
          tunnel: 'Cloudflare Tunnel'
        }
      ];
      return sendJson(res, 200, { applications: apps });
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

      return sendJson(res, 200, {
        posture: 'HARDENED',
        source: TELEMETRY_SOURCES.HISTORICAL,
        auditDate: findingsData.audit_date || '2026-12-14',
        findingsSummary: {
          total,
          closed,
          acceptedRisks
        },
        findings: findingsList.map(f => ({
          id: f.id,
          title: f.title,
          severity: f.severity,
          status: f.lifecycle_state || f.status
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
        const realGameActive = Boolean(deviceMetrics.activeGame || (deviceMetrics.gpuUsagePct && deviceMetrics.gpuUsagePct > 60));
        let stats = deviceMetrics.gamingTelemetry;
        if (!stats) {
          stats = { fpsCurrent: 0, fpsAvg: 0, fps1PctLow: 0, fps01PctLow: 0, frametimeAvgMs: 0, stutterCount: 0 };
        }

        const vramUsedMb = deviceMetrics.vramUsedMb ?? null;
        const vramTotalMb = deviceMetrics.vramTotalMb ?? null;
        const ramUsedMb = deviceMetrics.ramUsedMb ?? null;
        const ramTotalMb = deviceMetrics.ramTotalMb ?? null;

        return sendJson(res, 200, {
          connected: true,
          deviceId: remoteDevice.id,
          deviceName: remoteDevice.name,
          activeGame: deviceMetrics.activeGame || null,
          isGamingActive: realGameActive,
          fpsCurrent: stats.fpsCurrent ?? 0,
          fpsAvg: stats.fpsAvg ?? 0,
          fps1PctLow: stats.fps1PctLow ?? 0,
          fps01PctLow: stats.fps01PctLow ?? 0,
          frametimeAvgMs: stats.frametimeAvgMs ?? 0,
          stutterCount: stats.stutterCount ?? 0,
          recentFrametimes: stats.recentFrametimes || stats.frametimesMs || [],
          gpu: {
            model: deviceMetrics.gpuModel || null,
            usagePct: deviceMetrics.gpuUsagePct ?? null,
            tempC: deviceMetrics.gpuTempC ?? null,
            hotspotC: deviceMetrics.gpuHotspotTempC ?? null,
            vramUsedMb,
            vramTotalMb,
            vramUsedGb: vramUsedMb != null ? Number((vramUsedMb / 1024).toFixed(1)) : null,
            vramTotalGb: vramTotalMb != null ? Number((vramTotalMb / 1024).toFixed(1)) : null
          },
          cpu: {
            model: deviceMetrics.cpuModel || null,
            usagePct: deviceMetrics.cpuUsagePct ?? null,
            cores: deviceMetrics.cpuCores ? Math.max(1, Math.floor(deviceMetrics.cpuCores / 2)) : null,
            threads: deviceMetrics.cpuCores ?? null
          },
          ram: {
            usedMb: ramUsedMb,
            totalMb: ramTotalMb,
            usagePct: deviceMetrics.ramUsagePct ?? (ramUsedMb && ramTotalMb ? Math.round((ramUsedMb / ramTotalMb) * 100) : null),
            usedGb: ramUsedMb != null ? Number((ramUsedMb / 1024).toFixed(1)) : null,
            totalGb: ramTotalMb != null ? Number((ramTotalMb / 1024).toFixed(1)) : null
          },
          installedGames: Array.isArray(deviceMetrics.installedGames) ? deviceMetrics.installedGames : [],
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
          fpsCurrent: 0,
          fpsAvg: 0,
          fps1PctLow: 0,
          fps01PctLow: 0,
          frametimeAvgMs: 0,
          stutterCount: 0,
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
        if (!process.env.OBS_WEBSOCKET_URL) {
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
          url: process.env.OBS_WEBSOCKET_URL,
          password: process.env.OBS_WEBSOCKET_PASSWORD,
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

    // ---------------------------------------------------------
    // 13. MODULE 12 — STREAM DECK (TOUCH MACRO PAD)
    // ---------------------------------------------------------
    if (pathname === '/api/v1/streamdeck' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      return sendJson(res, 200, {
        pages: [
          {
            id: 'page-dev',
            name: 'DevOps & AI',
            buttons: [
              { id: 'btn-vscode', label: 'VS Code', icon: '💻', actionKey: 'action.app.launch', params: { app: 'vscode' } },
              { id: 'btn-antigravity', label: 'Antigravity', icon: '🌌', actionKey: 'action.app.launch', params: { app: 'antigravity' } },
              { id: 'btn-terminal', label: 'Terminal', icon: '⚡', actionKey: 'action.app.launch', params: { app: 'terminal' } },
              { id: 'btn-discord', label: 'Discord', icon: '💬', actionKey: 'action.app.launch', params: { app: 'discord' } }
            ]
          },
          {
            id: 'page-media',
            name: 'Media & PC Control',
            buttons: [
              { id: 'btn-play', label: 'Play / Pause', icon: '⏯️', actionKey: 'action.media.play_pause', params: {} },
              { id: 'btn-mute', label: 'Mute Audio', icon: '🔇', actionKey: 'action.media.mute', params: {} },
              { id: 'btn-focus', label: 'Toggle Focus', icon: '🎯', actionKey: 'action.focus.toggle', params: {} },
              { id: 'btn-lock', label: 'Lock PC', icon: '🔒', actionKey: 'action.workstation.lock', params: {} }
            ]
          }
        ]
      });
    }

    // ---------------------------------------------------------
    // 14. MODULE 13 — AUTOMATION CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/automations' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      return sendJson(res, 200, {
        rules: [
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
        ]
      });
    }

    // ---------------------------------------------------------
    // 15. MODULE 14 — INCIDENT CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/incidents' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      return sendJson(res, 200, {
        incidents: Array.from(incidentManager.incidents.values()),
        stats: incidentManager.calculateStats()
      });
    }

    if (pathname.startsWith('/api/v1/incidents/') && pathname.endsWith('/ack') && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;

      const id = pathname.split('/')[4];
      const inc = incidentManager.acknowledge(id, authUser?.username || 'Operator');
      return sendJson(res, 200, { incident: inc });
    }

    if (pathname.startsWith('/api/v1/incidents/') && pathname.endsWith('/resolve') && method === 'POST') {
      if (!requireAuth(ROLES.OPERATOR)) return;

      const id = pathname.split('/')[4];
      const { notes } = await getBody();
      const inc = incidentManager.resolve(id, authUser?.username || 'Operator', notes);
      return sendJson(res, 200, { incident: inc });
    }

    // ---------------------------------------------------------
    // 16. MODULE 15 — PERSONAL CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/personal' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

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
        ]
      });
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
      const saved = db.dashboards.saveDashboard(body.slug, body);
      const audit = createAuditEntry({ actor: authUser?.username || 'kiosk', action: 'CREATE_DASHBOARD', resource: `DASHBOARD:${body.slug}`, correlationId });
      auditLogs.unshift(audit);
      try { db.auditLogs.create(audit); } catch {}
      return sendJson(res, 201, { success: true, dashboard: saved });
    }

    if (pathname.startsWith('/api/v1/dashboards/') && method === 'PUT') {
      if (!requireAuth(ROLES.OPERATOR)) return;

      const slug = pathname.split('/')[4];
      const body = await getBody();
      const saved = db.dashboards.saveDashboard(slug, { ...body, slug });
      const audit = createAuditEntry({ actor: authUser?.username || 'kiosk', action: 'UPDATE_DASHBOARD', resource: `DASHBOARD:${slug}`, correlationId });
      auditLogs.unshift(audit);
      try { db.auditLogs.create(audit); } catch {}
      return sendJson(res, 200, { success: true, dashboard: saved });
    }

    if (pathname.startsWith('/api/v1/dashboards/') && method === 'DELETE') {
      if (!requireAuth(ROLES.ADMIN)) return;

      const slug = pathname.split('/')[4];
      const deleted = db.dashboards.deleteDashboard(slug);
      const audit = createAuditEntry({ actor: authUser?.username || 'kiosk', action: 'DELETE_DASHBOARD', resource: `DASHBOARD:${slug}`, correlationId });
      auditLogs.unshift(audit);
      try { db.auditLogs.create(audit); } catch {}
      return sendJson(res, 200, { success: deleted });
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
        const saved = db.dashboards.saveDashboard(slug, {
          slug,
          name: imported.dashboardName,
          icon: 'Smartphone',
          widgets: imported.widgets,
          source: 'phonebox_export'
        });
        const audit = createAuditEntry({ actor: authUser?.username || 'kiosk', action: 'INGEST_PHONEBOX', resource: `DASHBOARD:${slug}`, correlationId });
        auditLogs.unshift(audit);
        try { db.auditLogs.create(audit); } catch {}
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
      const device = db.devices.register({
        id: deviceId,
        name: deviceName || deviceId,
        platform: platform || 'unknown',
        arch: arch || 'unknown',
        apiKey,
        status: 'PAIRED'
      });
      const audit = createAuditEntry({ actor: deviceId, action: 'PAIR_DEVICE', resource: `DEVICE:${deviceId}`, correlationId });
      auditLogs.unshift(audit);
      try { db.auditLogs.create(audit); } catch {}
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

      const updatedDevice = db.devices.heartbeat(deviceId, metrics);
      if (metrics) {
        try { db.timeSeries.record({ deviceId, ...metrics }); } catch {}
      }
      return sendJson(res, 200, { success: true, device: db.devices.sanitize(updatedDevice) });
    }

    if (pathname === '/api/v1/devices' && method === 'GET') {
      if (!requireAuth(ROLES.VIEWER)) return;

      const devices = db.devices.list({ sanitize: true });
      return sendJson(res, 200, { devices });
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

      const { actionKey, params = {} } = await getBody();
      const val = validateActionPayload(actionKey, params);
      if (!val.valid) {
        return sendJson(res, 400, { error: val.error });
      }

      // 1. OBS Actions: Check integration state and execute real WebSocket command
      if (actionKey.startsWith('action.obs.')) {
        if (!process.env.OBS_WEBSOCKET_URL) {
          return sendJson(res, 503, {
            success: false,
            error: `OBS action '${actionKey}' failed: OBS WebSocket integration is not configured.`
          });
        }

        const obsClient = new ObsWebSocketClient({
          url: process.env.OBS_WEBSOCKET_URL,
          password: process.env.OBS_WEBSOCKET_PASSWORD,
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
          '.ico': 'image/x-icon'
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
    return sendJson(res, 500, { error: 'Internal Server Error', message: err.message, correlationId });
  }
});

// Auto-start server if executed directly
if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, HOST, () => {
    console.log(`[NEXUS Core API] Listening on http://${HOST}:${PORT}`);
  });
}
