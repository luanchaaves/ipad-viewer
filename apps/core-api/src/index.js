import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PWA_ROOT = path.resolve(__dirname, '../../web-pwa');

// Engines & Security
import { ROLES, validateActionPayload, validateAiEvent } from '../../../packages/contracts/src/index.js';
import { signToken, verifyToken, hasRole, createAuditEntry } from '../../../packages/security/src/index.js';
import { calculateHealthScore } from '../../../packages/monitoring-engine/src/index.js';
import { analyzeFrametimes } from '../../../packages/gaming-engine/src/index.js';
import { CircuitBreaker, executeRule } from '../../../packages/automation-engine/src/index.js';
import { AgentSupervisor } from '../../../packages/ai-supervision/src/index.js';
import { IncidentManager } from '../../../packages/incident-engine/src/index.js';
import { WIDGET_CATALOG, calculateGridCell } from '../../../packages/widget-engine/src/index.js';

// Integrations
import { loadBaseline, sanitizeBaseline, detectDrift } from '../../../integrations/infra-reborn/src/index.js';
import { ProxmoxAdapter } from '../../../integrations/proxmox/src/index.js';
import { UniFiAdapter } from '../../../integrations/unifi/src/index.js';
import { GitHubAdapter } from '../../../integrations/github/src/index.js';
import { BusinessSystemsAdapter } from '../../../integrations/business-systems/src/index.js';
import { WindowsAgent } from '../../../agents/windows/src/index.js';

const PORT = process.env.PORT || 3000;

// State Singletons
const proxmox = new ProxmoxAdapter({ isMock: true });
const unifi = new UniFiAdapter({ isMock: true });
const github = new GitHubAdapter({ isMock: true });
const business = new BusinessSystemsAdapter({ maskConfidential: false });
const businessMasked = new BusinessSystemsAdapter({ maskConfidential: true });
const windowsAgent = new WindowsAgent();
const supervisor = new AgentSupervisor();
const incidentManager = new IncidentManager();
const circuitBreaker = new CircuitBreaker();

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
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Correlation-ID',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "default-src 'self' 'unsafe-inline' data:; connect-src *",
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

  // Handle CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Correlation-ID'
    });
    return res.end();
  }

  // Parse authorization token if present
  let authUser = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    authUser = verifyToken(authHeader.substring(7));
  }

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
      return sendJson(res, 200, {
        status: 'UP',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        version: '1.0.0-foundation'
      });
    }

    if (pathname === '/api/v1/stream' && method === 'GET') {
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
      const { username, password, kioskPin } = await getBody();
      
      // Kiosk fast-login with PIN or Operator credentials
      if (kioskPin === '1234' || (username === 'kiosk' && password === 'kiosk')) {
        const token = signToken({ role: ROLES.KIOSK, username: 'kiosk-ipad' });
        auditLogs.unshift(createAuditEntry({ actor: 'kiosk-ipad', action: 'LOGIN', resource: 'AUTH', correlationId }));
        return sendJson(res, 200, { token, user: { username: 'kiosk-ipad', role: ROLES.KIOSK } });
      }

      if (username === 'admin' && (password === 'admin' || password === 'nexus2026')) {
        const token = signToken({ role: ROLES.ADMIN, username: 'admin' });
        auditLogs.unshift(createAuditEntry({ actor: 'admin', action: 'LOGIN', resource: 'AUTH', correlationId }));
        return sendJson(res, 200, { token, user: { username: 'admin', role: ROLES.ADMIN } });
      }

      return sendJson(res, 401, { error: 'Invalid username or password' });
    }

    // ---------------------------------------------------------
    // 2. MODULE 01 — EXECUTIVE OVERVIEW
    // ---------------------------------------------------------
    if (pathname === '/api/v1/overview' && method === 'GET') {
      const nodes = await proxmox.getNodes();
      const apps = [
        { name: 'RoboLed Cotação', healthStatus: 'HEALTHY' },
        { name: 'RoboLed Contrato', healthStatus: 'HEALTHY' },
        { name: 'RoboLed Marketing', healthStatus: 'HEALTHY' },
        { name: 'Bruno Wash ERP', healthStatus: 'HEALTHY' }
      ];
      const activeIncidents = incidentManager.getActiveIncidents();
      const healthScore = calculateHealthScore({ hosts: nodes, applications: apps, activeIncidents });
      const aiStats = supervisor.getActiveStats();

      return sendJson(res, 200, {
        healthScore,
        systemStatus: healthScore >= 80 ? 'OPERATIONAL' : 'DEGRADED',
        hostsOnline: `${nodes.length}/${nodes.length}`,
        appsHealthy: `${apps.length}/${apps.length}`,
        activeIncidentsCount: activeIncidents.length,
        criticalIncidentsCount: activeIncidents.filter(i => i.severity === 'P1_CRITICAL').length,
        aiAgentsActive: aiStats.activeAgents,
        lastBackup: '2026-12-14 03:00 (PASSED)',
        currentTime: new Date().toISOString()
      });
    }

    // ---------------------------------------------------------
    // 3. MODULE 02 — INFRASTRUCTURE CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/infrastructure' && method === 'GET') {
      const nodes = await proxmox.getNodes();
      const v1Workloads = await proxmox.getWorkloads('pve-v1');
      const pve01Workloads = await proxmox.getWorkloads('pve-01');

      // Baseline reconciliation
      const baseline = loadBaseline();
      const liveForDrift = [
        { id: 'node-pve-v1', name: 'pve-v1', workloads: v1Workloads },
        { id: 'node-pve-01', name: 'pve-01', workloads: pve01Workloads }
      ];
      const drifts = detectDrift(baseline.data, liveForDrift);

      return sendJson(res, 200, {
        nodes: nodes.map(n => ({
          ...n,
          workloads: n.node === 'pve-v1' ? v1Workloads : pve01Workloads
        })),
        drifts,
        futureNode: {
          name: 'nexus-core (Proxmox 03)',
          status: 'PENDING_HARDWARE_PSU',
          targetIp: '10.0.12.30 (V_LAB)',
          assignedRole: 'Dedicated NEXUS 24/7 Hosting'
        }
      });
    }

    // ---------------------------------------------------------
    // 4. MODULE 03 — NETWORK OPERATIONS & DIGITAL TWIN
    // ---------------------------------------------------------
    if (pathname === '/api/v1/network' && method === 'GET') {
      const topology = await unifi.getTopologyGraph();
      const devices = await unifi.getDevices();
      const segments = await unifi.getNetworkSegments();

      return sendJson(res, 200, {
        topology,
        devices,
        segments,
        metrics: {
          gatewayModel: 'UniFi USG-3P',
          switchPoEUsageWatts: 38.4,
          apClients: 18,
          wanStatus: 'ONLINE (10.0.15.2)',
          internetLatencyMs: 12
        }
      });
    }

    // ---------------------------------------------------------
    // 5. MODULE 04 — DEVOPS CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/devops' && method === 'GET') {
      const pipelines = await github.getPipelines();
      const dora = await github.getDoraMetrics();
      return sendJson(res, 200, { pipelines, dora });
    }

    // ---------------------------------------------------------
    // 6. MODULE 05 — AI COMMAND CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/ai' && method === 'GET') {
      return sendJson(res, 200, {
        agents: supervisor.getHierarchy(),
        stats: supervisor.getActiveStats(),
        recentEvents: supervisor.eventLog.slice(0, 15)
      });
    }

    if (pathname === '/api/v1/ai/events' && method === 'POST') {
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
      const apps = [
        {
          id: 'app-roboled-cotacao',
          name: 'RoboLed Cotação',
          url: 'https://cotacao.roboledpartner.com.br',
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
          status: 'HEALTHY',
          httpCode: 200,
          latencyMs: 78,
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
      // In Kiosk mode, automatically mask financial numbers
      const isKiosk = authUser?.role === ROLES.KIOSK || searchParams.get('masked') === 'true';
      const adapter = isKiosk ? businessMasked : business;
      const data = await adapter.getAllMetrics();
      return sendJson(res, 200, { ...data, masked: isKiosk });
    }

    // ---------------------------------------------------------
    // 9. MODULE 08 — SECURITY OPERATIONS CENTER (SOC)
    // ---------------------------------------------------------
    if (pathname === '/api/v1/security' && method === 'GET') {
      const baseline = loadBaseline();
      const sanitized = sanitizeBaseline(baseline.data);

      return sendJson(res, 200, {
        posture: 'HARDENED',
        qualityGatesApproved: '24/24',
        findingsSummary: {
          total: 13,
          closed: 10,
          acceptedRisks: 3
        },
        findings: [
          { id: 'FINDING-SEC-01', title: 'Unauthenticated Redis Exposer', severity: 'CRITICAL', status: 'CLOSED' },
          { id: 'FINDING-SEC-02', title: 'Database Ports (MySQL/Postgres) Local Exposure', severity: 'HIGH', status: 'CLOSED' },
          { id: 'RISK-ACC-01', title: 'USG-3P Throughput Hardware Offload Limit', severity: 'MEDIUM', status: 'ACCEPTED_RISK' },
          { id: 'RISK-ACC-02', title: 'Inter-VLAN Rules 2000-2008 Physical Sign-off Pending', severity: 'MEDIUM', status: 'ACCEPTED_RISK' }
        ],
        recentAuditLogs: auditLogs.slice(0, 10),
        sanitizedBaseline: sanitized
      });
    }

    // ---------------------------------------------------------
    // 10. MODULE 09 — GAMING CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/gaming' && method === 'GET') {
      // Generate sample real-time frametimes if active
      const rawFts = Array(60).fill(16.6).map(v => v + (Math.random() * 2 - 1));
      const stats = analyzeFrametimes(rawFts);
      const metrics = windowsAgent.getSystemMetrics();

      return sendJson(res, 200, {
        activeGame: 'Cyberpunk 2077',
        isGamingActive: true,
        fpsCurrent: stats.fpsCurrent || 60,
        fpsAvg: stats.fpsAvg || 60,
        fps1PctLow: stats.fps1PctLow || 54,
        fps01PctLow: stats.fps01PctLow || 48,
        frametimeAvgMs: stats.frametimeAvgMs || 16.6,
        stutterCount: stats.stutterCount || 0,
        gpu: {
          model: metrics.gpuModel,
          usagePct: metrics.gpuUsagePct,
          tempC: metrics.gpuTempC,
          hotspotC: metrics.gpuHotspotTempC,
          vramUsedMb: metrics.vramUsedMb,
          vramTotalMb: metrics.vramTotalMb
        },
        cpu: {
          model: metrics.cpuModel,
          usagePct: metrics.cpuUsagePct,
          cores: metrics.cpuCores
        },
        installedGames: [
          { name: 'Cyberpunk 2077', launcher: 'Steam', lastPlayed: 'Today' },
          { name: 'Forza Horizon 5', launcher: 'Xbox', lastPlayed: 'Yesterday' },
          { name: 'Assetto Corsa', launcher: 'Steam', lastPlayed: '3 days ago' }
        ]
      });
    }

    // ---------------------------------------------------------
    // 11. MODULE 10 — WORKSTATION CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/workstation' && method === 'GET') {
      const metrics = windowsAgent.getSystemMetrics();
      return sendJson(res, 200, { workstation: metrics });
    }

    // ---------------------------------------------------------
    // 12. MODULE 11 — STREAMING CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/streaming' && method === 'GET') {
      return sendJson(res, 200, {
        obs: {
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
      return sendJson(res, 200, {
        incidents: Array.from(incidentManager.incidents.values()),
        stats: incidentManager.calculateStats()
      });
    }

    if (pathname.startsWith('/api/v1/incidents/') && pathname.endsWith('/ack') && method === 'POST') {
      const id = pathname.split('/')[4];
      const inc = incidentManager.acknowledge(id, authUser?.username || 'Operator');
      return sendJson(res, 200, { incident: inc });
    }

    if (pathname.startsWith('/api/v1/incidents/') && pathname.endsWith('/resolve') && method === 'POST') {
      const id = pathname.split('/')[4];
      const { notes } = await getBody();
      const inc = incidentManager.resolve(id, authUser?.username || 'Operator', notes);
      return sendJson(res, 200, { incident: inc });
    }

    // ---------------------------------------------------------
    // 16. MODULE 15 — PERSONAL CENTER
    // ---------------------------------------------------------
    if (pathname === '/api/v1/personal' && method === 'GET') {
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
    // 17. MODULE 16 — DASHBOARD STUDIO
    // ---------------------------------------------------------
    if (pathname === '/api/v1/dashboards' && method === 'GET') {
      return sendJson(res, 200, {
        catalog: WIDGET_CATALOG,
        gridConfig: calculateGridCell({ viewportWidth: 1024, viewportHeight: 768 }),
        dashboards: [
          { slug: 'executive', name: 'Executive Overview', isDefault: true, icon: 'LayoutDashboard' },
          { slug: 'infrastructure', name: 'Infrastructure Center', icon: 'Server' },
          { slug: 'network', name: 'Network NOC & Twin', icon: 'Network' },
          { slug: 'devops', name: 'DevOps Supervision', icon: 'GitBranch' },
          { slug: 'ai', name: 'AI Command Center', icon: 'Bot' },
          { slug: 'gaming', name: 'Gaming Cockpit', icon: 'Gamepad2' },
          { slug: 'streamdeck', name: 'Stream Deck', icon: 'Grid' },
          { slug: 'incidents', name: 'Incident Center', icon: 'AlertTriangle' },
          { slug: 'personal', name: 'Personal Productivity', icon: 'User' }
        ]
      });
    }

    // ---------------------------------------------------------
    // 18. SMART CONTEXT ENGINE
    // ---------------------------------------------------------
    if (pathname === '/api/v1/context' && method === 'GET') {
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
      const { actionKey, params = {} } = await getBody();
      
      const val = validateActionPayload(actionKey, params);
      if (!val.valid) {
        return sendJson(res, 400, { error: val.error });
      }

      // Execute on Windows agent dispatcher
      const result = windowsAgent.executeAction(actionKey, params);

      // Audit log entry
      auditLogs.unshift(createAuditEntry({
        actor: authUser?.username || 'kiosk',
        action: actionKey,
        resource: 'ACTION_ENGINE',
        result: result.success ? 'SUCCESS' : 'FAILED',
        correlationId,
        details: params
      }));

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
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[NEXUS Core API] Listening on http://0.0.0.0:${PORT}`);
  });
}
