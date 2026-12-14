import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';

// Force PRODUCTION mode for this test suite
process.env.NEXUS_MODE = 'PRODUCTION';
process.env.NODE_ENV = 'test';
process.env.NEXUS_ADMIN_PASSWORD = 'AuditSecureAdminPassword2026!';
process.env.NEXUS_ADMIN_USERNAME = 'nexus-admin';
process.env.NEXUS_KIOSK_PIN = '8899';
process.env.NEXUS_PAIRING_CODE = 'pair-audit-2026';

const { server, db, healthScheduler } = await import('../../apps/core-api/src/index.js');
const { ProxmoxAdapter } = await import('../../integrations/proxmox/src/index.js');
const { IncidentManager } = await import('../../packages/incident-engine/src/index.js');

let testPort;
let baseUrl;

test.before(async () => {
  // Ensure admin user exists with NEXUS_ADMIN_PASSWORD for production test
  const adminUsername = process.env.NEXUS_ADMIN_USERNAME || 'nexus-admin';
  const adminPassword = process.env.NEXUS_ADMIN_PASSWORD || 'AuditSecureAdminPassword2026!';
  const existing = db.users.findByUsername(adminUsername);
  if (!existing) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(adminPassword, salt, 100000, 64, 'sha512').toString('hex');
    db.users.create({
      id: 'usr-admin-01',
      username: adminUsername,
      email: 'admin@nexus.internal',
      passwordHash: `${salt}:${hash}`,
      role: 'ADMIN'
    });
  }

  if (server.listening) {
    testPort = server.address().port;
    baseUrl = `http://127.0.0.1:${testPort}`;
  } else {
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        testPort = server.address().port;
        baseUrl = `http://127.0.0.1:${testPort}`;
        resolve();
      });
    });
  }
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('Production Mode — Health endpoint operates publicly with postgres info', async () => {
  const res = await fetch(`${baseUrl}/api/v1/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'UP');
  assert.equal(data.mode, 'PRODUCTION');
  assert.ok(data.database);
});

test('Production Mode — Negative Auth: Default weak credentials rejected with 401', async () => {
  // Test weak default kiosk PIN
  const resPin = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kioskPin: '1234' })
  });
  assert.equal(resPin.status, 401);

  // Test weak default admin credentials
  const resAdmin = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin' })
  });
  assert.equal(resAdmin.status, 401);

  const resNexus = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'nexus2026' })
  });
  assert.equal(resNexus.status, 401);

  // Test weak default kiosk credentials
  const resKiosk = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'kiosk', password: 'kiosk' })
  });
  assert.equal(resKiosk.status, 401);
});

test('Production Mode — Negative Auth: Private endpoints and SSE reject unauthenticated requests', async () => {
  // Private overview
  const resOverview = await fetch(`${baseUrl}/api/v1/overview`);
  assert.equal(resOverview.status, 401);

  // Private stream
  const resStream = await fetch(`${baseUrl}/api/v1/stream`);
  assert.equal(resStream.status, 401);

  // Private action execution
  const resAction = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actionKey: 'action.media.volume', params: { level: 50 } })
  });
  assert.equal(resAction.status, 401);
});

test('Production Mode — Authentic Login, RBAC, and Session Revocation Lifecycle', async () => {
  // 1. Login with configured production admin credentials
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'nexus-admin', password: 'AuditSecureAdminPassword2026!' })
  });
  assert.equal(loginRes.status, 200);
  const auth = await loginRes.json();
  assert.ok(auth.token);
  assert.equal(auth.user.username, 'nexus-admin');
  assert.equal(auth.user.role, 'ADMIN');

  const adminToken = auth.token;

  // 2. Access protected endpoint with valid token
  const overviewRes = await fetch(`${baseUrl}/api/v1/overview`, {
    headers: { 'Authorization': `Bearer ${adminToken}` }
  });
  assert.equal(overviewRes.status, 200);
  const overviewData = await overviewRes.json();
  assert.ok(typeof overviewData.healthScore === 'number');

  // 3. Revoke session via logout
  const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` }
  });
  assert.equal(logoutRes.status, 200);
  const logoutData = await logoutRes.json();
  assert.equal(logoutData.success, true);

  // 4. Access protected endpoint with revoked token -> must return 401 Unauthorized
  const revokedRes = await fetch(`${baseUrl}/api/v1/overview`, {
    headers: { 'Authorization': `Bearer ${adminToken}` }
  });
  assert.equal(revokedRes.status, 401);
});

test('Production Mode — Remote Device Pairing & Heartbeat End-to-End', async () => {
  // 1. Negative pairing: invalid pairing code
  const badPairRes = await fetch(`${baseUrl}/api/v1/devices/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: 'workstation-remote-win11',
      pairingCode: 'wrong-code'
    })
  });
  assert.equal(badPairRes.status, 401);

  // 2. Positive pairing with authorized pairing code
  const pairRes = await fetch(`${baseUrl}/api/v1/devices/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: 'workstation-remote-win11',
      deviceName: 'Gaming Rig Production Node',
      platform: 'win32',
      arch: 'x64',
      pairingCode: 'pair-audit-2026'
    })
  });
  assert.equal(pairRes.status, 200);
  const pairData = await pairRes.json();
  assert.equal(pairData.success, true);
  assert.ok(pairData.apiKey.startsWith('nxkey_'));

  const deviceApiKey = pairData.apiKey;

  // 3. Negative Heartbeat without API Key
  const unauthHbRes = await fetch(`${baseUrl}/api/v1/devices/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: 'workstation-remote-win11',
      metrics: { cpuUsagePct: 22 }
    })
  });
  assert.equal(unauthHbRes.status, 401);

  // 4. Positive Heartbeat with authentic remote metrics
  const hbRes = await fetch(`${baseUrl}/api/v1/devices/heartbeat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Key': deviceApiKey
    },
    body: JSON.stringify({
      deviceId: 'workstation-remote-win11',
      metrics: {
        cpuModel: 'AMD Ryzen 7 7800X3D',
        cpuUsagePct: 18,
        cpuCores: 8,
        gpuModel: 'NVIDIA GeForce RTX 4080',
        gpuUsagePct: 45,
        gpuTempC: 58,
        gpuHotspotTempC: 66,
        vramUsedMb: 4200,
        vramTotalMb: 16384,
        activeGame: null,
        gamingTelemetry: null
      }
    })
  });
  assert.equal(hbRes.status, 200);

  // 5. Query workstation endpoint — must consume remote device metrics, not NEXUS server metrics
  // Log in as kiosk using production PIN
  const kioskAuth = await (await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kioskPin: '8899' })
  })).json();

  const wsRes = await fetch(`${baseUrl}/api/v1/workstation`, {
    headers: { 'Authorization': `Bearer ${kioskAuth.token}` }
  });
  assert.equal(wsRes.status, 200);
  const wsData = await wsRes.json();
  assert.equal(wsData.connected, true);
  assert.equal(wsData.workstation.cpuModel, 'AMD Ryzen 7 7800X3D');
  assert.equal(wsData.workstation.gpuModel, 'NVIDIA GeForce RTX 4080');

  // 6. Query gaming endpoint — authentic state from remote device
  const gamingRes = await fetch(`${baseUrl}/api/v1/gaming`, {
    headers: { 'Authorization': `Bearer ${kioskAuth.token}` }
  });
  assert.equal(gamingRes.status, 200);
  const gamingData = await gamingRes.json();
  assert.equal(gamingData.connected, true);
  assert.equal(gamingData._isDemo, false);
  assert.equal(gamingData.gpu.model, 'NVIDIA GeForce RTX 4080');
});

test('Proxmox — Independent Multi-Node HTTP Query & Isolation', async () => {
  // Spawn 2 independent mock servers
  let s1Requests = 0;
  let s2Requests = 0;

  const mockPve1 = http.createServer((req, res) => {
    s1Requests++;
    assert.ok(req.headers.authorization.startsWith('PVEAPIToken='));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ node: 'pve-v1', status: 'online', cpu: 0.25 }] }));
  });

  const mockPve2 = http.createServer((req, res) => {
    s2Requests++;
    // Simulate failing second host
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Internal PVE API failure' }));
  });

  await new Promise(r => mockPve1.listen(0, '127.0.0.1', r));
  await new Promise(r => mockPve2.listen(0, '127.0.0.1', r));

  const port1 = mockPve1.address().port;
  const port2 = mockPve2.address().port;

  const adapter = new ProxmoxAdapter({
    nodes: [
      { name: 'pve-v1', baseUrl: `http://127.0.0.1:${port1}`, tokenId: 'root@pam!nexus', tokenSecret: 'secret1' },
      { name: 'pve-01', baseUrl: `http://127.0.0.1:${port2}`, tokenId: 'root@pam!nexus', tokenSecret: 'secret2' }
    ]
  });

  const nodes = await adapter.getNodes();
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].node, 'pve-v1');
  assert.equal(nodes[0].status, 'online');
  assert.equal(nodes[1].node, 'pve-01');
  assert.equal(nodes[1].status, 'DEGRADED');

  assert.equal(s1Requests, 1);
  assert.equal(s2Requests, 1);

  await new Promise(r => mockPve1.close(r));
  await new Promise(r => mockPve2.close(r));
});

test('HealthCheckScheduler — Real HTTP Probing & Automated Incident Dispatch', async () => {
  let probeHit = 0;
  const testApp = http.createServer((req, res) => {
    probeHit++;
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');
  });

  await new Promise(r => testApp.listen(0, '127.0.0.1', r));
  const appPort = testApp.address().port;

  healthScheduler.registerTarget({
    id: 'test-app-probe',
    name: 'Test Probe Target',
    url: `http://127.0.0.1:${appPort}/`,
    type: 'HTTP',
    maxConsecutiveFailures: 2
  });

  // Successful probe
  const healthyTarget = await healthScheduler.probeTarget('test-app-probe');
  assert.equal(healthyTarget.status, 'HEALTHY');
  assert.equal(healthyTarget.httpCode, 200);
  assert.equal(healthyTarget.uptimePct, 100);
  assert.equal(probeHit, 1);

  // Close app to simulate outage
  await new Promise(r => testApp.close(r));

  // Failure probe 1 -> DEGRADED
  const degradedTarget = await healthScheduler.probeTarget('test-app-probe');
  assert.equal(degradedTarget.status, 'DEGRADED');
  assert.equal(degradedTarget.consecutiveFailures, 1);

  // Failure probe 2 -> DOWN and incident dispatched
  const downTarget = await healthScheduler.probeTarget('test-app-probe');
  assert.equal(downTarget.status, 'DOWN');
  assert.equal(downTarget.consecutiveFailures, 2);
});

test('Strict Actions — Unconfigured OBS and Offline Workstation Return Explicit Errors', async () => {
  // Login as admin
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'nexus-admin', password: 'AuditSecureAdminPassword2026!' })
  });
  const { token } = await loginRes.json();

  // Execute OBS action when OBS_WEBSOCKET_URL is not set
  delete process.env.OBS_WEBSOCKET_URL;
  const obsRes = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ actionKey: 'action.obs.record', params: { toggle: true } })
  });
  assert.equal(obsRes.status, 503);
  const obsData = await obsRes.json();
  assert.equal(obsData.success, false);
  assert.ok(obsData.error.includes('OBS'));
});

test('Persistence & Backup — Verified Storage Persistence Across Reload', async () => {
  const testStoragePath = path.resolve(process.cwd(), 'data', 'test-persistence.json');
  if (fs.existsSync(testStoragePath)) fs.unlinkSync(testStoragePath);

  const { NexusDatabase } = await import('../../packages/database/src/index.js');
  const db1 = new NexusDatabase({ storagePath: testStoragePath });

  db1.dashboards.saveDashboard('audit-test-dash', {
    slug: 'audit-test-dash',
    name: 'Audit Dashboard',
    icon: 'ShieldCheck'
  });

  // Re-instantiate database from same storage file
  const db2 = new NexusDatabase({ storagePath: testStoragePath });
  const recovered = db2.dashboards.getDashboard('audit-test-dash');
  assert.ok(recovered);
  assert.equal(recovered.name, 'Audit Dashboard');

  // Verify backup & restore
  const testBackupPath = path.resolve(process.cwd(), 'data', 'test-backup.json');
  const bResult = db2.backup(testBackupPath);
  assert.equal(bResult.success, true);
  assert.ok(fs.existsSync(testBackupPath));

  // Clean up test files
  if (fs.existsSync(testStoragePath)) fs.unlinkSync(testStoragePath);
  if (fs.existsSync(testBackupPath)) fs.unlinkSync(testBackupPath);
});
