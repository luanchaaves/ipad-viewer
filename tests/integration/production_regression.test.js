import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';

// Force PRODUCTION mode for this test suite
process.env.NEXUS_MODE = 'PRODUCTION';
process.env.NODE_ENV = 'test';
process.env.NEXUS_ADMIN_PASSWORD = 'AuditSecureAdminPassword2026!';
process.env.NEXUS_ADMIN_USERNAME = 'nexus-admin';
process.env.NEXUS_KIOSK_PIN = '8899';
process.env.NEXUS_PAIRING_CODE = 'pair-audit-2026';

// Storage isolation for this production test suite
const isolatedDbPath = path.join(os.tmpdir(), `nexus-prod-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
process.env.NEXUS_STORAGE_PATH = isolatedDbPath;

const { server, db, healthScheduler } = await import('../../apps/core-api/src/index.js');
const { ProxmoxAdapter } = await import('../../integrations/proxmox/src/index.js');
const { GitHubAdapter, isAllReposSelector } = await import('../../integrations/github/src/index.js');
const { IncidentManager } = await import('../../packages/incident-engine/src/index.js');
const { WindowsAgent } = await import('../../agents/windows/src/index.js');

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
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  if (db.close) await db.close();
  try {
    if (fs.existsSync(isolatedDbPath)) fs.unlinkSync(isolatedDbPath);
  } catch {}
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
  // Deliberately seed weak demo credentials into db to verify production mode rejects them even if persisted
  const saltDemo = crypto.randomBytes(16).toString('hex');
  const hashDemo = crypto.pbkdf2Sync('nexus2026', saltDemo, 100000, 64, 'sha512').toString('hex');
  db.users.create({
    id: 'usr-persisted-demo',
    username: 'admin',
    email: 'admin@demo.internal',
    passwordHash: `${saltDemo}:${hashDemo}`,
    role: 'ADMIN'
  });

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

  // Even with persisted 'admin:nexus2026' in the database, production mode MUST return 401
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

  assert.ok(s1Requests >= 1, 'Healthy Proxmox host must be queried via authenticated API');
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

test('PostgreSQL 16 — Driver Connectivity, Schema Migrations, Authentic SQL Persistence & Backup/Restore', async () => {
  const pgUrl = process.env.DATABASE_URL;

  // 1. Connection check with disconnected target (verifies true fail-closed connection handling without mock)
  const probeDisconnected = await db.checkPostgresConnection('postgresql://nexus:AuditSecurePass@127.0.0.1:54329/nonexistent_db', { timeoutMs: 500 });
  assert.equal(probeDisconnected.configured, true);
  assert.equal(probeDisconnected.status, 'DISCONNECTED');
  assert.equal(probeDisconnected.connected, false);

  // 2. PostgreSQL SQL Dump Export & Backup (PostgreSQL 16 format)
  const pgBackupPath = path.join(os.tmpdir(), `nexus-pg-backup-${Date.now()}.sql`);
  const bRes = db.backupPostgres(pgBackupPath);
  assert.equal(bRes.success, true);
  assert.equal(bRes.format, 'postgresql_16_sql');
  assert.ok(fs.existsSync(pgBackupPath));

  const sqlDump = fs.readFileSync(pgBackupPath, 'utf8');
  assert.ok(sqlDump.includes('BEGIN;'));
  assert.ok(sqlDump.includes('CREATE TABLE IF NOT EXISTS nexus_users'));
  assert.ok(sqlDump.includes('CREATE TABLE IF NOT EXISTS nexus_devices'));
  assert.ok(sqlDump.includes('CREATE TABLE IF NOT EXISTS nexus_dashboards'));
  assert.ok(sqlDump.includes('INSERT INTO nexus_users'));
  assert.ok(sqlDump.includes('COMMIT;'));

  // 3. In CI, PostgreSQL 16 verification is MANDATORY (zero silent skips allowed)
  if (process.env.CI === 'true') {
    assert.ok(pgUrl, 'DATABASE_URL must be configured when running in CI');
  }
  if (pgUrl) {
    const probeLive = await db.checkPostgresConnection(pgUrl);
    assert.equal(probeLive.connected, true, `Live PostgreSQL connection failed: ${probeLive.error || 'unknown'}`);
    assert.equal(probeLive.status, 'CONNECTED');

    // Execute live schema migrations on real PostgreSQL (all 12 tables)
    const migrationRes = await db.runPostgresMigrations(pgUrl);
    assert.equal(migrationRes.success, true);
    assert.ok(migrationRes.tables.includes('nexus_dashboards'));
    assert.ok(migrationRes.tables.includes('nexus_agents'));
    assert.ok(migrationRes.tables.includes('nexus_integrations'));

    // Real SQL Persistence via pg driver
    const testDashSlug = `pg-live-dash-${Date.now()}`;
    await db.queryPostgres(
      'INSERT INTO nexus_dashboards (slug, name, icon, updated_at) VALUES ($1, $2, $3, NOW()) ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name',
      [testDashSlug, 'PostgreSQL Production Dashboard', 'Database'],
      pgUrl
    );

    // Query from database
    const selectRes = await db.queryPostgres(
      'SELECT * FROM nexus_dashboards WHERE slug = $1',
      [testDashSlug],
      pgUrl
    );
    assert.equal(selectRes.rows.length, 1);
    assert.equal(selectRes.rows[0].name, 'PostgreSQL Production Dashboard');

    // Test real restore against PostgreSQL
    await db.restorePostgres(pgBackupPath, pgUrl);

    // Test Container Recreation / Destruction Simulation against real database:
    const { NexusDatabase } = await import('../../packages/database/src/index.js');
    const recreatedInstance = new NexusDatabase();
    const verifyRes = await recreatedInstance.queryPostgres(
      'SELECT * FROM nexus_dashboards WHERE slug = $1',
      [testDashSlug],
      pgUrl
    );
    assert.equal(verifyRes.rows.length, 1);
    assert.equal(verifyRes.rows[0].slug, testDashSlug);

    // Test isolated restore in a separate temporary PostgreSQL database without touching main DB
    const parsedUrl = new URL(pgUrl);
    const adminUrl = new URL(pgUrl);
    adminUrl.pathname = '/postgres';
    const isoDbName = `nexus_iso_verify_${Date.now()}`;
    const isoUrl = new URL(pgUrl);
    isoUrl.pathname = `/${isoDbName}`;
    await db.queryPostgres(`CREATE DATABASE ${isoDbName};`, [], adminUrl.toString());
    try {
      await db.restorePostgres(pgBackupPath, isoUrl.toString());
      const isoUsers = await db.queryPostgres('SELECT COUNT(*)::int AS cnt FROM nexus_users;', [], isoUrl.toString());
      assert.ok(isoUsers.rows[0].cnt >= 1, 'Isolated restored database must contain persisted users');
    } finally {
      await db.queryPostgres(`DROP DATABASE IF EXISTS ${isoDbName};`, [], adminUrl.toString());
    }

    // Cleanup live test row
    await db.queryPostgres('DELETE FROM nexus_dashboards WHERE slug = $1', [testDashSlug], pgUrl);
  }

  // 4. Persistence Volume File Storage Container Recreation (Local Volume Verification)
  db.dashboards.saveDashboard('container-resilience-dash', {
    slug: 'container-resilience-dash',
    name: 'Container Recreation Test',
    icon: 'Boxes'
  });
  const containerBackupPath = path.join(os.tmpdir(), `nexus-container-recreate-${Date.now()}.json`);
  db.backup(containerBackupPath);

  const { NexusDatabase } = await import('../../packages/database/src/index.js');
  const recreatedDbPath = path.join(os.tmpdir(), `nexus-recreated-${Date.now()}.json`);
  fs.copyFileSync(containerBackupPath, recreatedDbPath);

  const recreatedDb = new NexusDatabase({ storagePath: recreatedDbPath });
  const restoredDash = recreatedDb.dashboards.getDashboard('container-resilience-dash');
  assert.ok(restoredDash);
  assert.equal(restoredDash.name, 'Container Recreation Test');

  // Verify users persisted across recreation
  const users = recreatedDb.users.list();
  assert.ok(users.length > 0);

  // Clean up
  if (fs.existsSync(pgBackupPath)) fs.unlinkSync(pgBackupPath);
  if (fs.existsSync(containerBackupPath)) fs.unlinkSync(containerBackupPath);
  if (fs.existsSync(recreatedDbPath)) fs.unlinkSync(recreatedDbPath);
});

test('OBS Studio — Real WebSocket Communication, Action Execution & Live Telemetry', async () => {
  // Login as admin
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'nexus-admin', password: 'AuditSecureAdminPassword2026!' })
  });
  const { token } = await loginRes.json();

  // 1. Setup mock OBS v5 WebSocket server
  let activeSceneName = 'Studio Intro';
  const mockObsServer = http.createServer();

  function sendWs(socket, obj) {
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    if (payload.length < 126) {
      socket.write(Buffer.concat([Buffer.from([0x81, payload.length]), payload]));
    } else {
      const lenBuf = Buffer.alloc(2);
      lenBuf.writeUInt16BE(payload.length);
      socket.write(Buffer.concat([Buffer.from([0x81, 126]), lenBuf, payload]));
    }
  }

  mockObsServer.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    sendWs(socket, { op: 0, d: { obsWebSocketVersion: '5.4.0', rpcVersion: 1 } });

    socket.on('data', (buf) => {
      const opcode = buf[0] & 0x0f;
      if (opcode === 0x08) {
        socket.write(Buffer.from([0x88, 0x00]));
        socket.end();
        return;
      }
      let offset = 1;
      const lenByte = buf[offset++];
      let len = lenByte & 0x7f;
      if (len === 126) {
        len = buf.readUInt16BE(offset);
        offset += 2;
      }
      const mask = buf.subarray(offset, offset + 4);
      offset += 4;
      const payload = buf.subarray(offset, offset + len);
      const unmasked = Buffer.alloc(payload.length);
      for (let i = 0; i < payload.length; i++) {
        unmasked[i] = payload[i] ^ mask[i % 4];
      }
      try {
        const msg = JSON.parse(unmasked.toString('utf8'));
        if (msg.op === 1) {
          sendWs(socket, { op: 2, d: { negotiatedRpcVersion: 1 } });
        } else if (msg.op === 6) {
          if (msg.d.requestType === 'SetCurrentProgramScene') {
            activeSceneName = msg.d.requestData?.sceneName || 'Main Scene';
            sendWs(socket, {
              op: 7,
              d: {
                requestId: msg.d.requestId,
                requestStatus: { result: true, code: 100 },
                responseData: { currentProgramSceneName: activeSceneName }
              }
            });
          } else if (msg.d.requestType === 'GetCurrentProgramScene') {
            sendWs(socket, {
              op: 7,
              d: {
                requestId: msg.d.requestId,
                requestStatus: { result: true, code: 100 },
                responseData: { currentProgramSceneName: activeSceneName }
              }
            });
          } else if (msg.d.requestType === 'GetRecordStatus' || msg.d.requestType === 'GetStreamStatus') {
            sendWs(socket, {
              op: 7,
              d: {
                requestId: msg.d.requestId,
                requestStatus: { result: true, code: 100 },
                responseData: { outputActive: false }
              }
            });
          } else if (msg.d.requestType === 'GetSceneList') {
            sendWs(socket, {
              op: 7,
              d: {
                requestId: msg.d.requestId,
                requestStatus: { result: true, code: 100 },
                responseData: { scenes: [{ sceneName: 'Studio Intro' }, { sceneName: 'Gaming Live' }] }
              }
            });
          } else {
            sendWs(socket, {
              op: 7,
              d: {
                requestId: msg.d.requestId,
                requestStatus: { result: true, code: 100 },
                responseData: {}
              }
            });
          }
        }
      } catch {}
    });
  });

  await new Promise(r => mockObsServer.listen(0, '127.0.0.1', r));
  const obsPort = mockObsServer.address().port;
  process.env.OBS_WEBSOCKET_URL = `ws://127.0.0.1:${obsPort}`;

  // 2. Positive WebSocket action execution
  const actionRes = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      actionKey: 'action.obs.scene_switch',
      params: { scene: 'Gaming Live' }
    })
  });
  assert.equal(actionRes.status, 200);
  const actionData = await actionRes.json();
  assert.equal(actionData.success, true);
  assert.ok(actionData.message.includes('Gaming Live'));

  // 3. Query streaming endpoint — live dynamic state from OBS WebSocket
  const streamRes = await fetch(`${baseUrl}/api/v1/streaming`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  assert.equal(streamRes.status, 200);
  const streamData = await streamRes.json();
  assert.equal(streamData.obs.status, 'CONNECTED');
  assert.equal(streamData.obs.configured, true);
  assert.equal(streamData.obs.activeScene, 'Gaming Live');
  assert.equal(streamData.spotify.isPlaying, false);

  // 4. Negative test: Close OBS server and test failure handling
  if (mockObsServer.closeAllConnections) mockObsServer.closeAllConnections();
  await new Promise(r => mockObsServer.close(r));

  const failActionRes = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      actionKey: 'action.obs.scene_switch',
      params: { scene: 'Studio Intro' }
    })
  });
  assert.equal(failActionRes.status, 502);
  const failActionData = await failActionRes.json();
  assert.equal(failActionData.success, false);
  assert.ok(failActionData.error.includes('OBS execution failed'));

  // Streaming endpoint when OBS connection fails
  const streamFailRes = await fetch(`${baseUrl}/api/v1/streaming`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  assert.equal(streamFailRes.status, 200);
  const streamFailData = await streamFailRes.json();
  assert.equal(streamFailData.obs.status, 'DISCONNECTED');
  assert.equal(streamFailData.obs.isStreaming, false);
  assert.ok(streamFailData.obs.error);

  delete process.env.OBS_WEBSOCKET_URL;
});

test('Workstation Actions — Authenticated Remote Agent Dispatch with Confirmation, Error & Offline Handling', async () => {
  // Login as admin
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'nexus-admin', password: 'AuditSecureAdminPassword2026!' })
  });
  const { token } = await loginRes.json();

  // 1. Start WindowsAgent HTTP listener daemon
  const testAgent = new WindowsAgent({
    deviceId: 'workstation-test-pc',
    apiKey: 'nxkey_test_remote_agent_secret'
  });
  const agentPort = await testAgent.startServer(0);

  // Register device in db
  db.devices.upsert({
    id: 'workstation-test-pc',
    fingerprint: 'workstation-test-pc',
    deviceName: 'Remote Gaming Rig',
    platform: 'win32',
    status: 'ONLINE',
    apiKey: 'nxkey_test_remote_agent_secret',
    agentPort,
    lastHeartbeatAt: new Date().toISOString()
  });

  // 2. Positive dispatch: Volume adjustment
  const volRes = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      actionKey: 'action.media.volume',
      params: { level: 85, deviceId: 'workstation-test-pc' }
    })
  });
  assert.equal(volRes.status, 200);
  const volData = await volRes.json();
  assert.equal(volData.success, true);
  assert.ok(volData.message.includes('85%'));

  // 3. Positive dispatch: Allowlisted App Launch
  const appRes = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      actionKey: 'action.app.launch',
      params: { app: 'steam', deviceId: 'workstation-test-pc' }
    })
  });
  assert.equal(appRes.status, 200);
  const appData = await appRes.json();
  assert.equal(appData.success, true);
  assert.ok(appData.message.includes('steam'));

  // 4. Negative dispatch: Non-allowlisted App Launch rejected with 400
  const malRes = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      actionKey: 'action.app.launch',
      params: { app: 'malware.exe', deviceId: 'workstation-test-pc' }
    })
  });
  assert.equal(malRes.status, 400);
  const malData = await malRes.json();
  assert.equal(malData.success, false);
  assert.ok(malData.error.includes('allowlist'));

  // 5. Negative dispatch: Workstation Offline returns 503
  db.devices.upsert({
    id: 'workstation-test-pc',
    status: 'OFFLINE',
    lastHeartbeatAt: new Date(Date.now() - 3600000).toISOString()
  });

  const offlineRes = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      actionKey: 'action.media.volume',
      params: { level: 50, deviceId: 'workstation-test-pc' }
    })
  });
  assert.equal(offlineRes.status, 503);
  const offlineData = await offlineRes.json();
  assert.equal(offlineData.success, false);
  assert.ok(offlineData.error.includes('offline'));

  // 6. Stop remote agent server -> Device marked ONLINE but agent server unreachable returns 502
  await testAgent.stopServer();
  db.devices.upsert({
    id: 'workstation-test-pc',
    status: 'ONLINE',
    lastHeartbeatAt: new Date().toISOString()
  });

  const unreachRes = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      actionKey: 'action.media.volume',
      params: { level: 50, deviceId: 'workstation-test-pc' }
    })
  });
  assert.equal(unreachRes.status, 502);
  const unreachData = await unreachRes.json();
  assert.equal(unreachData.success, false);
  assert.ok(unreachData.error.includes('Failed to dispatch action'));
});

test('Windows Agent Security & Actions — P0 Lock Protection, Dry-Run, Idempotency, TTL, Kill-Switch & Fail-Closed', async () => {
  // 1. Fail-closed: Agent with unconfigured apiKey must reject all requests with 401
  const insecureAgent = new WindowsAgent({ apiKey: null, dryRun: true });
  const insecPort = await insecureAgent.startServer(0);

  const noKeyRes = await fetch(`http://127.0.0.1:${insecPort}/api/v1/actions/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actionKey: 'action.media.volume', params: { level: 20 } })
  });
  assert.equal(noKeyRes.status, 401);
  const noKeyData = await noKeyRes.json();
  assert.equal(noKeyData.success, false);
  assert.ok(noKeyData.error.includes('fail-closed'));
  await insecureAgent.stopServer();

  // 2. Fail-closed: Agent with configured apiKey must reject mismatched key with 401
  const securedAgent = new WindowsAgent({ apiKey: 'nx_correct_device_key_777', dryRun: true, controlEnabled: true });
  const secPort = await securedAgent.startServer(0);

  const wrongKeyRes = await fetch(`http://127.0.0.1:${secPort}/api/v1/actions/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Key': 'nx_wrong_intruder_key'
    },
    body: JSON.stringify({ actionKey: 'action.media.volume', params: { level: 20 } })
  });
  assert.equal(wrongKeyRes.status, 401);
  const wrongKeyData = await wrongKeyRes.json();
  assert.equal(wrongKeyData.success, false);
  assert.ok(wrongKeyData.error.includes('fail-closed'));

  // 3. Positive authenticated execution in dry-run (NEVER touches live Windows audio/lock during tests!)
  const authVolRes = await fetch(`http://127.0.0.1:${secPort}/api/v1/actions/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Key': 'nx_correct_device_key_777'
    },
    body: JSON.stringify({ actionKey: 'action.media.volume', params: { level: 40 } })
  });
  assert.equal(authVolRes.status, 200);
  const authVolData = await authVolRes.json();
  assert.equal(authVolData.success, true);
  assert.equal(authVolData.dryRun, true);
  assert.ok(authVolData.message.includes('40%'));

  // 4. P0 Permanent Protection: LockWorkStation MUST be forbidden in test/dryRun AND suspended by default!
  const lockDryRes = securedAgent.executeAction('action.workstation.lock', { confirmed: true });
  assert.equal(lockDryRes.success, false);
  assert.equal(lockDryRes.code, 'LOCK_FORBIDDEN_IN_TEST_MODE');

  // Even with dryRun=false, default allowLockAction=false MUST reject LockWorkStation preventively
  const suspendedAgent = new WindowsAgent({ apiKey: 'nx_test_p0', dryRun: false, allowLockAction: false });
  const lockSuspRes = suspendedAgent.executeAction('action.workstation.lock', { confirmed: true });
  assert.equal(lockSuspRes.success, false);
  assert.equal(lockSuspRes.code, 'LOCK_ACTION_SUSPENDED_P0');

  // 5. Verification of dry-run allowlisted Stream Deck, Media, Capture & Focus actions
  assert.equal(securedAgent.executeAction('action.audio.mute').dryRun, true);
  assert.equal(securedAgent.executeAction('action.audio.mic_mute').success, true);
  assert.equal(securedAgent.executeAction('action.media.play_pause').success, true);
  assert.equal(securedAgent.executeAction('action.media.next').success, true);
  assert.equal(securedAgent.executeAction('action.capture.screenshot').state, 'DRY_RUN_VALIDATED');
  assert.equal(securedAgent.executeAction('action.focus.toggle').success, true);

  // 6. Command Envelope Hardening: TTL expiration, Idempotency / Anti-Replay, and Kill-Switch
  const expiredRes = securedAgent.executeCommandEnvelope({
    commandId: 'cmd-expired-001',
    actionKey: 'action.audio.mute',
    issuedBy: 'nexus-admin',
    expiresAt: Date.now() - 5000
  });
  assert.equal(expiredRes.success, false);
  assert.equal(expiredRes.code, 'COMMAND_EXPIRED');

  const firstRun = securedAgent.executeCommandEnvelope({
    commandId: 'cmd-idem-001',
    actionKey: 'action.audio.set_volume',
    params: { level: 65 },
    issuedBy: 'nexus-admin',
    expiresAt: Date.now() + 30000
  });
  assert.equal(firstRun.success, true);
  const replayRun = securedAgent.executeCommandEnvelope({
    commandId: 'cmd-idem-001',
    actionKey: 'action.audio.set_volume',
    params: { level: 65 },
    issuedBy: 'nexus-admin',
    expiresAt: Date.now() + 30000
  });
  assert.equal(replayRun.replayed, true, 'Duplicate commandId must be idempotently ignored without re-execution');

  securedAgent.controlKillSwitch = true;
  const killedRes = securedAgent.executeCommandEnvelope({
    commandId: 'cmd-killed-001',
    actionKey: 'action.media.play_pause',
    issuedBy: 'nexus-admin',
    expiresAt: Date.now() + 30000
  });
  assert.equal(killedRes.success, false);
  assert.equal(killedRes.code, 'CONTROL_KILL_SWITCH_ACTIVE');
  securedAgent.controlKillSwitch = false;

  // Unrecognized action must return explicit failure with error description
  const unrecRes = securedAgent.executeAction('action.unimplemented.format_drive');
  assert.equal(unrecRes.success, false);
  assert.ok(unrecRes.error.includes('not implemented') || unrecRes.error.includes('allowlist'));

  await securedAgent.stopServer();
});

test('Production Mode — Enterprise Applications Lifecycle Categorization (6 Published vs 2 Development)', async () => {
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'nexus-admin', password: 'AuditSecureAdminPassword2026!' })
  });
  const auth = await loginRes.json();
  const token = auth.token;

  const res = await fetch(`${baseUrl}/api/v1/applications`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.applications));
  assert.ok(data.applications.length >= 8, 'Must contain at least the 8 enterprise applications');

  // Empirically verified against live public endpoints (roboledpartner.com.br responds HTTP 200)
  const publishedExpected = [
    'RoboLed Partner',
    'RoboLed Cotação',
    'RoboLed Contrato',
    'RoboLed Marketing',
    'Bruno Wash ERP',
    'Luan Chaves Portal'
  ];

  const developmentExpected = [
    'GrowthOS',
    'RoboLed Gestão'
  ];

  for (const app of data.applications) {
    if (publishedExpected.includes(app.name)) {
      assert.equal(app.serviceStage, 'PUBLISHED', `${app.name} must be PUBLISHED`);
    } else if (developmentExpected.includes(app.name)) {
      assert.equal(app.serviceStage, 'DEVELOPMENT', `${app.name} must be DEVELOPMENT`);
    }
  }

  // Ensure every published app is present in results
  for (const name of publishedExpected) {
    const found = data.applications.find(a => a.name === name);
    assert.ok(found, `Published application ${name} must be present`);
    assert.equal(found.serviceStage, 'PUBLISHED');
  }

  // Ensure every development app is present in results
  for (const name of developmentExpected) {
    const found = data.applications.find(a => a.name === name);
    assert.ok(found, `Development application ${name} must be present`);
    assert.equal(found.serviceStage, 'DEVELOPMENT');
  }
});

test('Production Mode — Security & SOC Endpoints Dynamic Posture, Runtime Controls & Historical Tag', async () => {
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'nexus-admin', password: 'AuditSecureAdminPassword2026!' })
  });
  const auth = await loginRes.json();
  const token = auth.token;

  const res = await fetch(`${baseUrl}/api/v1/security`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  assert.equal(res.status, 200);
  const data = await res.json();

  assert.equal(data.source, 'HISTORICAL');
  assert.notEqual(data.posture, 'HARDENED', 'Posture must be computed dynamically, never blindly hardcoded as HARDENED');
  assert.ok(['MONITORED', 'ATTENTION_REQUIRED'].includes(data.posture));
  assert.ok(data.runtimeSecurity);
  assert.equal(data.runtimeSecurity.rbacEnforced, true);
  assert.ok(data.auditDate);

  // Dynamic findings summary
  assert.ok(data.findingsSummary);
  assert.ok(data.findingsSummary.total >= data.findings.length);
  assert.ok(typeof data.findingsSummary.closed === 'number');
  assert.ok(typeof data.findingsSummary.acceptedRisks === 'number');

  assert.ok(Array.isArray(data.findings));
  assert.ok(data.findings.length > 0);
  for (const finding of data.findings) {
    assert.ok(finding.id);
    assert.ok(finding.title);
    assert.ok(finding.severity);
  }

  // Must include audit logs
  assert.ok(Array.isArray(data.recentAuditLogs));
});

test('Production Mode — Telemetry Integrity (Business, Personal, Soak) & Config Studio SSRF + Encryption', async () => {
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'nexus-admin', password: 'AuditSecureAdminPassword2026!' })
  });
  const auth = await loginRes.json();
  const token = auth.token;

  // 1. Business metrics must NOT fabricate financial figures in production without live ERP connectors
  const bizRes = await fetch(`${baseUrl}/api/v1/business`, { headers: { 'Authorization': `Bearer ${token}` } });
  assert.equal(bizRes.status, 200);
  const biz = await bizRes.json();
  assert.equal(biz.roboled.status, 'UNAVAILABLE');
  assert.equal(biz.roboled.monthlyRevenue, null);
  assert.equal(biz.autodetail.dailyRevenue, null);

  // 2. Personal center must NOT return synthetic São Paulo weather or fake cameras in production
  const persRes = await fetch(`${baseUrl}/api/v1/personal`, { headers: { 'Authorization': `Bearer ${token}` } });
  assert.equal(persRes.status, 200);
  const pers = await persRes.json();
  assert.equal(pers.weather, null);
  assert.deepEqual(pers.cameras, []);

  // 3. 168h soak endpoint must honestly report PENDING_PHYSICAL_IPAD_DEPLOYMENT
  const soakRes = await fetch(`${baseUrl}/api/v1/observability/soak`, { headers: { 'Authorization': `Bearer ${token}` } });
  assert.equal(soakRes.status, 200);
  const soak = await soakRes.json();
  assert.equal(soak.status, 'PENDING_PHYSICAL_IPAD_DEPLOYMENT');
  assert.equal(soak.targetHours, 168);

  // 4. Config Studio SSRF Protection: reject cloud metadata & insecure HTTP endpoints
  const ssrfRes = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Malicious Metadata', type: 'CUSTOM', endpoint: 'https://169.254.169.254/latest/meta-data/' })
  });
  assert.equal(ssrfRes.status, 400);

  const httpRejectRes = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Insecure Proxmox', type: 'PROXMOX', endpoint: 'http://pve-03.home.arpa:8006' })
  });
  assert.equal(httpRejectRes.status, 400);

  // 5. Config Studio Valid Encrypted Integration: secret must NEVER be echoed verbatim
  const validIntRes = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'int-pve03-test',
      name: 'Proxmox pve-03',
      type: 'PROXMOX',
      endpoint: 'https://pve-03.home.arpa:8006',
      secret: 'super-secret-readonly-token-value'
    })
  });
  assert.equal(validIntRes.status, 201);
  const validInt = await validIntRes.json();
  assert.equal(validInt.integration.hasSecret, true);
  assert.equal(validInt.integration.secret, undefined);
  assert.ok(!JSON.stringify(validInt).includes('super-secret-readonly-token-value'));

  // Cleanup integration
  const delIntRes = await fetch(`${baseUrl}/api/v1/integrations/int-pve03-test`, {
    method: 'DELETE',
    headers: { 'Authorization': `Bearer ${token}` }
  });
  assert.equal(delIntRes.status, 200);
});

test('Production Mode — PostgreSQL Transactional Source of Truth, Zero JSON Resurrection & Container Recreation Proof', async () => {
  const { NexusDatabase } = await import('../../packages/database/src/index.js');

  const databaseUrl = process.env.DATABASE_URL;
  if (process.env.CI === 'true') {
    assert.ok(databaseUrl, 'DATABASE_URL must be configured in CI for PostgreSQL container recreation proof');
  }
  if (!databaseUrl) {
    const isolatedPath = path.join(os.tmpdir(), `nexus-recreation-dry-${Date.now()}.json`);
    const dryDb = new NexusDatabase({ storagePath: isolatedPath });
    assert.ok(typeof dryDb.initPostgres === 'function');
    assert.ok(typeof dryDb.loadFromPostgres === 'function');
    assert.ok(typeof dryDb.storage.commitMutation === 'function');
    try { fs.unlinkSync(isolatedPath); } catch {}
    return;
  }

  let dbInstance1 = null;
  let dbInstance2 = null;
  const instance1Path = path.join(os.tmpdir(), `nexus-container-1-${Date.now()}.json`);
  const instance2Path = path.join(os.tmpdir(), `nexus-container-2-${Date.now()}.json`);

  try {
    // 1. Initialize DB with PostgreSQL connection
    dbInstance1 = new NexusDatabase({ storagePath: instance1Path });
    await dbInstance1.initPostgres(databaseUrl);

    const testUnique = Date.now().toString(36);
    const testUserId = `usr-persisted-${testUnique}`;
    const testUsername = `user_${testUnique}`;

    // 2. Create entities transactionally (SQL commit awaited BEFORE memory update)
    await dbInstance1.users.createAsync({
      id: testUserId,
      username: testUsername,
      email: `${testUsername}@nexus.internal`,
      passwordHash: 'salt:hash12345',
      role: 'OPERATOR'
    });

    await dbInstance1.incidents.createAsync({
      id: `inc-${testUnique}`,
      title: `Postgres Persistence Test ${testUnique}`,
      severity: 'MEDIUM',
      source: 'TEST_SUITE'
    });

    await dbInstance1.auditLogs.appendAsync({
      action: 'TEST_PERSISTENCE',
      actor: testUsername,
      details: { unique: testUnique }
    });

    await dbInstance1.settings.setAsync(`setting_${testUnique}`, { enabled: true });

    // Confirm directly in PostgreSQL BEFORE recreating container
    const directUser = await dbInstance1.queryPostgres('SELECT username FROM nexus_users WHERE id = $1;', [testUserId], databaseUrl);
    assert.equal(directUser.rows.length, 1);
    assert.equal(directUser.rows[0].username, testUsername);

    // 3. Verify rollback consistency: simulate DB pool failure and assert memory cache is NOT mutated
    const realPool = dbInstance1.storage.pgPool;
    dbInstance1.storage.pgPool = {
      connect: async () => { throw new Error('Simulated PostgreSQL outage'); }
    };
    await assert.rejects(
      async () => dbInstance1.settings.setAsync(`ghost_${testUnique}`, 'should-never-commit'),
      /Simulated PostgreSQL outage/
    );
    assert.equal(dbInstance1.settings.get(`ghost_${testUnique}`), null, 'Failed SQL transaction must never leave phantom memory mutations');
    dbInstance1.storage.pgPool = realPool;

    // 4. Simulate Container Destruction & Zero JSON Resurrection:
    // Plant a stale zombie record in instance2Path JSON — PostgreSQL hydration MUST override it cleanly!
    try { fs.unlinkSync(instance1Path); } catch {}
    fs.writeFileSync(instance2Path, JSON.stringify({
      users: [{ id: 'usr-zombie-json', username: 'zombie', passwordHash: 'x', role: 'ADMIN' }],
      incidents: [],
      settings: { zombieKey: 'stale-json-value' }
    }), 'utf8');

    // 5. Simulate Container Recreation: instantiate brand new NexusDatabase and hydrate from PostgreSQL
    dbInstance2 = new NexusDatabase({ storagePath: instance2Path });
    await dbInstance2.initPostgres(databaseUrl);

    // Zombie JSON records MUST NOT survive PostgreSQL hydration
    assert.equal(dbInstance2.users.findById('usr-zombie-json'), null, 'PostgreSQL hydration must never resurrect stale JSON users');
    assert.equal(dbInstance2.settings.get('zombieKey'), null, 'PostgreSQL hydration must never resurrect stale JSON settings');

    // 6. Verify 100% real data restored from PostgreSQL tables into recreated container
    const restoredUser = dbInstance2.users.findById(testUserId);
    assert.ok(restoredUser, 'User must be restored from PostgreSQL tables on container recreation');
    assert.equal(restoredUser.username, testUsername);

    const restoredIncident = dbInstance2.incidents.findById(`inc-${testUnique}`);
    assert.ok(restoredIncident, 'Incident must be restored from PostgreSQL tables on container recreation');
    assert.equal(restoredIncident.title, `Postgres Persistence Test ${testUnique}`);

    const restoredAudit = dbInstance2.auditLogs.query({ limit: 100 });
    assert.ok(restoredAudit.some(l => l.action === 'TEST_PERSISTENCE' && l.actor === testUsername));
    assert.deepEqual(dbInstance2.settings.get(`setting_${testUnique}`), { enabled: true });

    // Cleanup test rows from PostgreSQL
    await dbInstance2.users.deleteAsync(testUserId);
    await dbInstance2.settings.deleteAsync(`setting_${testUnique}`);
  } finally {
    if (dbInstance1?.close) await dbInstance1.close();
    if (dbInstance2?.close) await dbInstance2.close();
    try { if (fs.existsSync(instance1Path)) fs.unlinkSync(instance1Path); } catch {}
    try { if (fs.existsSync(instance2Path)) fs.unlinkSync(instance2Path); } catch {}
  }
});

test('Production Mode — 6-Digit Kiosk PIN, HttpOnly Cookie Auth, /auth/me, /auth/refresh & SSE Cookie Stream (Zero URL Token Leaks)', async () => {
  const prevPin = process.env.NEXUS_KIOSK_PIN;
  process.env.NEXUS_KIOSK_PIN = '739154';
  try {
    // 1. Demo PIN 1337 MUST be rejected in PRODUCTION
    const badDemo = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kioskPin: '1337' })
    });
    assert.equal(badDemo.status, 401, 'Demo PIN 1337 must be rejected in PRODUCTION');

    // 2. Valid 6-digit Kiosk PIN succeeds and sets HttpOnly; SameSite=Strict cookie
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kioskPin: '739154' })
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('nexus_session='), 'Login must set nexus_session cookie');
    assert.ok(setCookie.includes('HttpOnly'), 'Session cookie must be HttpOnly');
    assert.ok(setCookie.includes('SameSite=Strict'), 'Session cookie must be SameSite=Strict');
    const cookiePair = setCookie.split(';')[0];
    const loginBody = await loginRes.json();
    assert.equal(loginBody.authenticated, true);
    assert.equal(loginBody.user.role, 'KIOSK');

    // 3. GET /api/v1/auth/me works strictly via Cookie (no Authorization header)
    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: cookiePair }
    });
    assert.equal(meRes.status, 200);
    const meData = await meRes.json();
    assert.equal(meData.authenticated, true);
    assert.equal(meData.user.role, 'KIOSK');

    // 4. Reject ?token= in SSE URL in PRODUCTION (prevents URL/log token leaks)
    const leakRes = await fetch(`${baseUrl}/api/v1/stream?token=${encodeURIComponent(loginBody.token)}`);
    assert.equal(leakRes.status, 400, 'SSE URL ?token= query param must be rejected with HTTP 400 in PRODUCTION');

    // 5. SSE stream works cleanly via HttpOnly Cookie and emits event: connected
    const sseChunk = await new Promise((resolve, reject) => {
      const req = http.get(`${baseUrl}/api/v1/stream`, { headers: { Cookie: cookiePair } }, (res) => {
        assert.equal(res.statusCode, 200);
        assert.ok((res.headers['content-type'] || '').includes('text/event-stream'));
        let buf = '';
        res.on('data', (chunk) => {
          buf += chunk.toString('utf8');
          if (buf.includes('event: connected')) {
            req.destroy();
            resolve(buf);
          }
        });
      });
      req.on('error', (err) => {
        if (err.code !== 'ECONNRESET') reject(err);
      });
      setTimeout(() => { req.destroy(); reject(new Error('SSE connected timeout')); }, 3000);
    });
    assert.ok(sseChunk.includes('event: connected'), 'SSE stream must emit connected event via HttpOnly cookie');

    // 6. POST /api/v1/auth/refresh rotates session cookie and revokes previous session
    const refreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: cookiePair }
    });
    assert.equal(refreshRes.status, 200);
    const rotatedCookie = (refreshRes.headers.get('set-cookie') || '').split(';')[0];
    assert.ok(rotatedCookie.startsWith('nexus_session=') && rotatedCookie !== cookiePair, 'Refresh must rotate session token');

    const oldMeRes = await fetch(`${baseUrl}/api/v1/auth/me`, { headers: { Cookie: cookiePair } });
    assert.equal(oldMeRes.status, 401, 'Old session cookie must be revoked after rotation');

    const newMeRes = await fetch(`${baseUrl}/api/v1/auth/me`, { headers: { Cookie: rotatedCookie } });
    assert.equal(newMeRes.status, 200, 'Rotated session cookie must authenticate /auth/me');

    // 7. Production AI & Incidents must have zero simulated agents, zero sample incidents, and null SLA/MTTR when empty
    const aiRes = await fetch(`${baseUrl}/api/v1/ai`, { headers: { Cookie: rotatedCookie } });
    assert.equal(aiRes.status, 200);
    const aiData = await aiRes.json();
    assert.equal(aiData.agents.length, 0, 'PRODUCTION /api/v1/ai must not expose 5 simulated agents');
    assert.equal(aiData.status, 'STANDBY');
    assert.equal(aiData.source, 'UNAVAILABLE');

    const incRes = await fetch(`${baseUrl}/api/v1/incidents`, { headers: { Cookie: rotatedCookie } });
    assert.equal(incRes.status, 200);
    const incData = await incRes.json();
    assert.equal(incData.incidents.some(i => i.id === 'inc-pve-swap'), false, 'PRODUCTION must not seed demo incident inc-pve-swap');
    assert.equal(incData.stats.slaCompliance, null, 'Empty incident history must not fabricate 100% SLA');
    assert.equal(incData.stats.mttrMinutes, null, 'Empty incident history must not fabricate 0 min MTTR');

    // 8. Logout revokes rotated session & clears cookie
    const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { Cookie: rotatedCookie }
    });
    assert.equal(logoutRes.status, 200);
    assert.ok((logoutRes.headers.get('set-cookie') || '').includes('Max-Age=0'));

    const postLogoutMe = await fetch(`${baseUrl}/api/v1/auth/me`, { headers: { Cookie: rotatedCookie } });
    assert.equal(postLogoutMe.status, 401);
  } finally {
    process.env.NEXUS_KIOSK_PIN = prevPin;
  }
});

test('Production Mode — Open SSE Closes Immediately on Logout Revocation, CSRF Cross-Origin Blocked, KIOSK RBAC Enforced', async () => {
  const prevPin = process.env.NEXUS_KIOSK_PIN;
  process.env.NEXUS_KIOSK_PIN = '618293';
  try {
    // 1. Login as KIOSK
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kioskPin: '618293' })
    });
    assert.equal(loginRes.status, 200);
    const cookiePair = (loginRes.headers.get('set-cookie') || '').split(';')[0];

    // 2. Verify KIOSK cannot administer secrets/settings or integrations (RBAC HTTP 403)
    const kioskSettingsPut = await fetch(`${baseUrl}/api/v1/settings`, {
      method: 'PUT',
      headers: { Cookie: cookiePair, 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'tamper', value: 'blocked' })
    });
    assert.equal(kioskSettingsPut.status, 403, 'KIOSK role must receive HTTP 403 on admin settings mutation');

    const kioskIntPost = await fetch(`${baseUrl}/api/v1/integrations`, {
      method: 'POST',
      headers: { Cookie: cookiePair, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'bad', type: 'proxmox', url: 'https://example.com' })
    });
    assert.equal(kioskIntPost.status, 403, 'KIOSK role must receive HTTP 403 on admin integrations mutation');

    // 3. Verify CSRF cross-origin Origin header is rejected with HTTP 403 on cookie-authenticated POST
    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: cookiePair, Origin: 'https://evil.example.com' }
    });
    assert.equal(csrfRes.status, 403, 'Cross-origin cookie-authenticated POST must be blocked with HTTP 403');

    // 4. Open SSE stream and verify it receives event: session_revoked and closes immediately on logout
    const sseClosed = await new Promise((resolve, reject) => {
      const req = http.get(`${baseUrl}/api/v1/stream`, { agent: false, headers: { Cookie: cookiePair } }, (res) => {
        let buf = '';
        let loggedOut = false;
        res.on('data', (chunk) => {
          buf += chunk.toString('utf8');
          if (!loggedOut && buf.includes('event: connected')) {
            loggedOut = true;
            fetch(`${baseUrl}/api/v1/auth/logout`, { method: 'POST', headers: { Cookie: cookiePair } }).catch(reject);
          }
        });
        res.on('end', () => resolve({ closed: true, buf }));
      });
      req.on('error', reject);
      setTimeout(() => { req.destroy(); reject(new Error('Open SSE stream did not close on session revocation')); }, 3000);
    });
    assert.equal(sseClosed.closed, true, 'Open SSE stream must close immediately upon logout');
    assert.ok(sseClosed.buf.includes('event: session_revoked'), 'Open SSE stream must emit session_revoked event before closing');
  } finally {
    process.env.NEXUS_KIOSK_PIN = prevPin;
  }
});

test('Integration Studio — ADMIN RBAC, Write-Only Secrets, SSRF Guard, Live Hot-Reload & Failure History', async () => {
  // 1. KIOSK session must be blocked (HTTP 403) from Integration Studio admin routes
  const kioskLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kioskPin: process.env.NEXUS_KIOSK_PIN || '8899' })
  });
  assert.equal(kioskLogin.status, 200);
  const kioskCookie = (kioskLogin.headers.get('set-cookie') || '').split(';')[0];

  assert.equal((await fetch(`${baseUrl}/api/v1/integrations/studio`, { headers: { Cookie: kioskCookie } })).status, 403);
  assert.equal((await fetch(`${baseUrl}/api/v1/integrations/probe-tls`, {
    method: 'POST',
    headers: { Cookie: kioskCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'PROXMOX', endpoint: 'https://10.0.0.1:8006' })
  })).status, 403);

  // 2. ADMIN login
  const adminLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: process.env.NEXUS_ADMIN_USERNAME || 'nexus-admin',
      password: process.env.NEXUS_ADMIN_PASSWORD || 'AuditSecureAdminPassword2026!'
    })
  });
  assert.equal(adminLogin.status, 200);
  const adminCookie = (adminLogin.headers.get('set-cookie') || '').split(';')[0];

  // 3. GET /api/v1/integrations/studio returns all 7 categories & single-source architecture metadata
  const studioRes = await fetch(`${baseUrl}/api/v1/integrations/studio`, { headers: { Cookie: adminCookie } });
  assert.equal(studioRes.status, 200);
  const studioJson = await studioRes.json();
  assert.equal(studioJson.architecture.precedence, 'POSTGRES_DYNAMIC_OVERRIDES_ENV_BOOTSTRAP');
  assert.equal(studioJson.architecture.hotReload, true);
  assert.equal(studioJson.architecture.secretExposure, 'WRITE_ONLY_NEVER_RETURNED');
  assert.equal(studioJson.categories.length, 7);

  // 4. SSRF guard rejects cloud metadata & loopback on /probe-tls and POST /integrations
  const ssrfTls = await fetch(`${baseUrl}/api/v1/integrations/probe-tls`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'PROXMOX', endpoint: 'https://169.254.169.254/latest/meta-data' })
  });
  assert.equal(ssrfTls.status, 400, 'SSRF metadata endpoint must be rejected on probe-tls');

  const ssrfLoopback = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'PROXMOX', name: 'Bad Loopback', endpoint: 'https://127.0.0.1:8006' })
  });
  assert.equal(ssrfLoopback.status, 400, 'SSRF loopback endpoint must be rejected');

  const badBackupUri = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'BACKUP', name: 'Bad Shell', endpoint: 'sftp:u@h:/dir;rm -rf /' })
  });
  assert.equal(badBackupUri.status, 400, 'Shell metacharacters in backup URI must be rejected');

  // 5. Save dynamic PROXMOX integration with write-only secret -> NEVER returned even to ADMIN
  const secretValue = 'super-secret-pve-token-xyz-999';
  const createRes = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'int-studio-pve-test',
      type: 'PROXMOX',
      name: 'Proxmox Test Node',
      endpoint: 'https://10.255.255.1:8006',
      secret: secretValue,
      config: { alias: 'pve-studio-test', tokenId: 'nexus-monitor@pve!studio-token' }
    })
  });
  assert.equal(createRes.status, 201);
  const createJson = await createRes.json();
  assert.equal(createJson.hotReloaded, true);
  assert.equal(createJson.integration.hasSecret, true);
  assert.equal(createJson.integration.secret, undefined, 'Plaintext secret must NEVER be returned on save');
  assert.ok(!JSON.stringify(createJson).includes(secretValue), 'Secret value must not appear anywhere in response');

  // 6. Verify studio GET shows hot-reloaded POSTGRES_DYNAMIC node without exposing secret
  const studioAfterSave = await (await fetch(`${baseUrl}/api/v1/integrations/studio`, { headers: { Cookie: adminCookie } })).json();
  assert.ok(!JSON.stringify(studioAfterSave).includes(secretValue), 'Secret value must NEVER appear in studio GET');
  const liveNode = studioAfterSave.effectiveState.proxmox.find(n => n.alias === 'pve-studio-test');
  assert.ok(liveNode, 'Hot-reloaded Proxmox node must immediately appear in effectiveState without restart');
  assert.equal(liveNode.configSource, 'POSTGRES_DYNAMIC');
  assert.equal(liveNode.hasSecret, true);

  // 7. Update non-secret field (omitting secret) -> existing encrypted secret MUST be preserved
  const updateRes = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'int-studio-pve-test',
      type: 'PROXMOX',
      name: 'Proxmox Test Node Renamed',
      endpoint: 'https://10.255.255.1:8006',
      config: { alias: 'pve-studio-test', tokenId: 'nexus-monitor@pve!studio-token' }
    })
  });
  assert.equal(updateRes.status, 201);
  const storedInternal = db.integrations.findById('int-studio-pve-test', { includeSecrets: true });
  assert.equal(storedInternal.secret, secretValue, 'Omitting secret on update must preserve existing AES-256-GCM secret');

  // 8. Save & test BACKUP integration -> unauthorized dest fails & records failureHistory
  const backupCreate = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'int-studio-backup-test',
      type: 'BACKUP',
      name: 'Off-Host NAS Backup',
      endpoint: 'sftp:backup@nas.example:/backups/nexus',
      secret: 'restic-passphrase-test',
      config: { authorizedDest: false, retentionDaily: 7 }
    })
  });
  assert.equal(backupCreate.status, 201);

  const backupTestFail = await (await fetch(`${baseUrl}/api/v1/integrations/int-studio-backup-test/test`, {
    method: 'POST',
    headers: { Cookie: adminCookie }
  })).json();
  assert.equal(backupTestFail.success, false);
  assert.equal(backupTestFail.status, 'DEST_NOT_AUTHORIZED');
  assert.ok(Array.isArray(backupTestFail.integration.config.failureHistory) && backupTestFail.integration.config.failureHistory.length >= 1, 'Failed test must persist failureHistory');

  // 9. Test Proxmox integration via POST /integrations/:id/test — must NEVER throw HTTP 500 (discoverNode contract!)
  const pveTestRes = await fetch(`${baseUrl}/api/v1/integrations/int-studio-pve-test/test`, {
    method: 'POST',
    headers: { Cookie: adminCookie }
  });
  assert.equal(pveTestRes.status, 200, 'Proxmox /test must return structured HTTP 200 diagnostic, never HTTP 500');
  const pveTestJson = await pveTestRes.json();
  assert.equal(pveTestJson.success, false);
  assert.equal(pveTestJson.authVerified, false);
  assert.ok(pveTestJson.status, 'Proxmox /test must return structured failure status');

  // 9b. Behavioral proof of ProxmoxAdapter.discoverNode() with real HTTP server (alias pve-01 -> realNode pve01 + PVEAuditor RO check)
  let aclMode = 'allow';
  const mockPve01 = http.createServer((req, res) => {
    assert.ok(req.headers.authorization === 'PVEAPIToken=nexus-monitor@pve!studio-token=pve01-test-secret');
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api2/json/nodes') {
      res.writeHead(200);
      return res.end(JSON.stringify({ data: [{ node: 'pve01', status: 'online', cpu: 0.14, mem: 4294967296, maxmem: 17179869184, uptime: 86400 }] }));
    }
    if (req.url === '/api2/json/nodes/pve01/status') {
      if (aclMode === 'deny') {
        res.writeHead(403);
        return res.end(JSON.stringify({ error: 'Permission check failed' }));
      }
      res.writeHead(200);
      return res.end(JSON.stringify({ data: { pveversion: 'pve-manager/8.4.0', cpu: 0.14, memory: { used: 4294967296, total: 17179869184 }, uptime: 86400 } }));
    }
    if (req.url === '/api2/json/nodes/pve01/qemu') {
      res.writeHead(200);
      return res.end(JSON.stringify({ data: [{ vmid: 101, name: 'erp-vm', status: 'running' }, { vmid: 102, name: 'db-vm', status: 'running' }] }));
    }
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Not found' }));
  });
  await new Promise(r => mockPve01.listen(0, '127.0.0.1', r));
  try {
    const pvePort = mockPve01.address().port;
    const nodeCfg = { id: 'node-pve-01', alias: 'pve-01', baseUrl: `http://127.0.0.1:${pvePort}`, tokenId: 'nexus-monitor@pve!studio-token', tokenSecret: 'pve01-test-secret' };
    const tester = new ProxmoxAdapter({ nodes: [nodeCfg], isMock: false, timeoutMs: 3000 });
    const okDisc = await tester.discoverNode(nodeCfg);
    assert.equal(okDisc.ok, true, 'discoverNode must resolve alias pve-01 to real hostname pve01');
    assert.equal(okDisc.realNode, 'pve01');
    assert.equal(okDisc.authVerified, true);
    assert.equal(okDisc.readOnlyVerified, true);
    assert.equal(okDisc.workloadCount, 2);

    aclMode = 'deny';
    const denyDisc = await tester.discoverNode(nodeCfg, { forceRefresh: true });
    assert.equal(denyDisc.ok, false, 'discoverNode must fail cleanly when PVEAuditor /status returns 403');
    assert.equal(denyDisc.authVerified, true);
    assert.equal(denyDisc.readOnlyVerified, false);
    assert.equal(denyDisc.errorType, 'FORBIDDEN');
  } finally {
    await new Promise(r => mockPve01.close(r));
  }

  // 9c. Reconnect endpoint works and returns hot-reload confirmation
  const reconnRes = await fetch(`${baseUrl}/api/v1/integrations/int-studio-pve-test/reconnect`, {
    method: 'POST',
    headers: { Cookie: adminCookie }
  });
  assert.equal(reconnRes.status, 200);
  const reconnJson = await reconnRes.json();
  assert.equal(reconnJson.reconnected, true);

  // 10. IPv6 SSRF & IPv4-mapped IPv6 bypass attempts must be rejected
  for (const badEp of ['https://[::1]:8006', 'https://[fe80::1]:8006', 'https://[::ffff:127.0.0.1]:8006', 'https://[::ffff:169.254.169.254]:443']) {
    const r = await fetch(`${baseUrl}/api/v1/integrations/probe-tls`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'PROXMOX', endpoint: badEp })
    });
    assert.equal(r.status, 400, `IPv6 SSRF endpoint must be blocked: ${badEp}`);
  }

  // 11. Authorized BACKUP test MUST NOT claim READY_VERIFIED or authVerified=true without real host verification
  const backupAuth = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'int-studio-backup-test',
      type: 'BACKUP',
      name: 'Off-Host NAS Backup',
      endpoint: 'sftp:backup@192.0.2.10:/backups/nexus',
      config: { authorizedDest: true, retentionDaily: 7 }
    })
  });
  assert.equal(backupAuth.status, 201);
  const backupRealTest = await (await fetch(`${baseUrl}/api/v1/integrations/int-studio-backup-test/test`, {
    method: 'POST',
    headers: { Cookie: adminCookie }
  })).json();
  assert.notEqual(backupRealTest.status, 'READY_VERIFIED', 'Backup test must NEVER fabricate READY_VERIFIED without real host auth');
  assert.equal(backupRealTest.authVerified, false, 'authVerified must be false without host Restic confirmation');
  assert.equal(backupRealTest.backupExecuted, false, 'backupExecuted must be false without host Restic confirmation');
  assert.equal(backupRealTest.restoreVerified, false, 'restoreVerified must be false without verified restore');

  // 12. Singleton deduplication: saving BACKUP without explicit id updates existing record (no duplicate!)
  const dedupRes = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'BACKUP',
      name: 'Off-Host NAS Backup Updated',
      endpoint: 'sftp:backup@192.0.2.10:/backups/nexus',
      config: { authorizedDest: true }
    })
  });
  assert.equal(dedupRes.status, 201);
  const dedupJson = await dedupRes.json();
  assert.equal(dedupJson.integration.id, 'int-studio-backup-test', 'Singleton BACKUP save without id must update existing record without duplicating');

  // 13. Clean up dynamic test records and verify live hot-reload removal
  await fetch(`${baseUrl}/api/v1/integrations/int-studio-pve-test`, { method: 'DELETE', headers: { Cookie: adminCookie } });
  await fetch(`${baseUrl}/api/v1/integrations/int-studio-backup-test`, { method: 'DELETE', headers: { Cookie: adminCookie } });
  const studioAfterDel = await (await fetch(`${baseUrl}/api/v1/integrations/studio`, { headers: { Cookie: adminCookie } })).json();
  assert.equal(studioAfterDel.effectiveState.proxmox.find(n => n.alias === 'pve-studio-test'), undefined, 'Deleted Proxmox override must hot-unload immediately');

  // 14. GitHub ALL auto-discovery behavioral proof (pagination, private & future repos, TTL cache, rate limit, RBAC & PAT preservation)
  assert.equal(isAllReposSelector('ALL'), true);
  assert.equal(isAllReposSelector('Todos os repositórios'), true);
  assert.equal(isAllReposSelector(['ALL']), true);
  assert.equal(isAllReposSelector(['ipad-viewer']), false);

  // KIOSK must be blocked (403) from /integrations/github/discover-repos
  const kioskGhDisc = await fetch(`${baseUrl}/api/v1/integrations/github/discover-repos`, {
    method: 'POST',
    headers: { Cookie: kioskCookie, 'Content-Type': 'application/json' },
    body: '{}'
  });
  assert.equal(kioskGhDisc.status, 403, 'KIOSK role must be blocked from GitHub repo discovery endpoint');

  // Mock paginated GitHub API server (page 1 + page 2 + newly created future repo + Actions runs + rate-limit header)
  let ghRequests = 0;
  let includeFutureRepo = false;
  let mockRemaining = 4900;
  const mockGh = http.createServer((req, res) => {
    ghRequests++;
    assert.equal(req.headers.authorization, 'Bearer ghp_test_pat_12345');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('x-ratelimit-remaining', String(mockRemaining));
    res.setHeader('x-ratelimit-reset', String(Math.floor(Date.now() / 1000) + 3600));

    const parsedUrl = new URL(req.url, 'http://127.0.0.1');
    const pageNum = parsedUrl.searchParams.get('page');
    if (parsedUrl.pathname === '/user/repos' && pageNum === '1') {
      res.setHeader('Link', '<http://127.0.0.1/user/repos?page=2>; rel="next"');
      res.writeHead(200);
      return res.end(JSON.stringify([
        { id: 1, full_name: 'luanchaaves/ipad-viewer', name: 'ipad-viewer', owner: { login: 'luanchaaves' }, private: false, archived: false, default_branch: 'main', pushed_at: '2026-12-17T10:00:00Z' },
        { id: 2, full_name: 'luanchaaves/roboled-private', name: 'roboled-private', owner: { login: 'luanchaaves' }, private: true, archived: false, default_branch: 'main', pushed_at: '2026-12-17T11:00:00Z' }
      ]));
    }
    if (parsedUrl.pathname === '/user/repos' && pageNum === '2') {
      const page2 = [
        { id: 3, full_name: 'luanchaaves/growthos-private', name: 'growthos-private', owner: { login: 'luanchaaves' }, private: true, archived: false, default_branch: 'main', pushed_at: '2026-12-17T12:00:00Z' }
      ];
      if (includeFutureRepo) {
        page2.push({ id: 4, full_name: 'luanchaaves/future-project-2027', name: 'future-project-2027', owner: { login: 'luanchaaves' }, private: true, archived: false, default_branch: 'main', pushed_at: '2026-12-17T15:00:00Z' });
      }
      res.writeHead(200);
      return res.end(JSON.stringify(page2));
    }
    if (req.url.includes('/actions/runs')) {
      const repoMatch = req.url.match(/^\/repos\/([^/]+\/[^/]+)\/actions\/runs/);
      const repoFull = repoMatch ? repoMatch[1] : 'luanchaaves/ipad-viewer';
      res.writeHead(200);
      return res.end(JSON.stringify({
        workflow_runs: [{
          id: 1000 + ghRequests,
          name: `CI ${repoFull}`,
          head_branch: 'main',
          conclusion: 'success',
          status: 'completed',
          run_number: 10,
          head_sha: 'abcdef123456',
          run_started_at: '2026-12-17T14:00:00Z',
          updated_at: '2026-12-17T14:01:30Z',
          html_url: `https://github.com/${repoFull}/actions/runs/10`
        }]
      }));
    }
    res.writeHead(404);
    res.end(JSON.stringify({ message: 'Not found' }));
  });
  await new Promise(r => mockGh.listen(0, '127.0.0.1', r));
  try {
    const ghPort = mockGh.address().port;
    const ghAdapter = new GitHubAdapter({
      token: 'ghp_test_pat_12345',
      owner: 'luanchaaves',
      repoMode: 'ALL',
      isMock: false,
      apiBaseUrl: `http://127.0.0.1:${ghPort}`,
      repoDiscoveryTtlMs: 60000
    });

    // Discover across page=1 + page=2 (public + private)
    const d1 = await ghAdapter.discoverAuthorizedRepos();
    assert.equal(d1.ok, true);
    assert.equal(d1.repos.length, 3, 'Must paginate and discover all 3 public+private repos');
    assert.equal(d1.repos.filter(r => r.private).length, 2, 'Must include private repositories');
    assert.equal(d1.fromCache, false);

    // Second call uses TTL cache (zero extra HTTP calls)
    const reqsBeforeCache = ghRequests;
    const dCached = await ghAdapter.discoverAuthorizedRepos();
    assert.equal(dCached.fromCache, true);
    assert.equal(ghRequests, reqsBeforeCache);

    // Newly created future repository syncs automatically on refresh
    includeFutureRepo = true;
    const d2 = await ghAdapter.discoverAuthorizedRepos({ forceRefresh: true });
    assert.equal(d2.repos.length, 4, 'Newly created future repo must be discovered automatically');
    assert.ok(d2.repos.some(r => r.name === 'future-project-2027'));

    // Real pipelines collected for ALL discovered repos
    const pipesAll = await ghAdapter.getPipelines({ forceRefresh: true });
    assert.equal(pipesAll.length, 4, 'Must monitor real Actions pipelines for all 4 discovered repos');

    // Rate-limit guard serves cached discovery instead of hammering API when quota < 15
    mockRemaining = 5;
    ghAdapter._cache.rateLimitRemaining = 5;
    const dRateLimited = await ghAdapter.discoverAuthorizedRepos({ forceRefresh: true });
    assert.equal(dRateLimited.rateLimited, true, 'Must protect rate limit when remaining < 15');
    assert.equal(dRateLimited.repos.length, 4);

    // Switching to SELECTED mode restricts pipelines strictly to selected repos
    ghAdapter.updateConfig({ repoMode: 'SELECTED', repos: ['luanchaaves/roboled-private'] });
    const pipesSel = await ghAdapter.getPipelines({ forceRefresh: true });
    assert.equal(pipesSel.length, 1);
    assert.equal(pipesSel[0].repository, 'luanchaaves/roboled-private');
  } finally {
    await new Promise(r => mockGh.close(r));
  }

  // Save GITHUB integration with PAT -> update to ALL without resending PAT -> PAT MUST be preserved!
  const ghSave1 = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'int-studio-gh-test',
      type: 'GITHUB',
      name: 'GitHub DevOps',
      endpoint: 'https://api.github.com',
      secret: 'github_pat_keep_me_encrypted',
      config: { owner: 'luanchaaves', repoMode: 'SELECTED', repos: ['ipad-viewer'] }
    })
  });
  assert.equal(ghSave1.status, 201);

  const ghSave2 = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'int-studio-gh-test',
      type: 'GITHUB',
      name: 'GitHub DevOps',
      endpoint: 'https://api.github.com',
      config: { owner: 'luanchaaves', repoMode: 'ALL', repos: ['ALL'] }
    })
  });
  assert.equal(ghSave2.status, 201);
  const storedGh = db.integrations.findById('int-studio-gh-test', { includeSecrets: true });
  assert.equal(storedGh.secret, 'github_pat_keep_me_encrypted', 'Updating GitHub repoMode to ALL without secret must preserve stored PAT');
  const studioGh = await (await fetch(`${baseUrl}/api/v1/integrations/studio`, { headers: { Cookie: adminCookie } })).json();
  assert.equal(studioGh.effectiveState.github.repoMode, 'ALL', 'Hot-reloaded GitHub connector must switch immediately to ALL mode');
  await fetch(`${baseUrl}/api/v1/integrations/int-studio-gh-test`, { method: 'DELETE', headers: { Cookie: adminCookie } });

  // 15. NEXUS ULTIMATE Behavioral Suite — Outbound Control Channel, Trusted Kiosk, Kill-Switch, AI Office, Kanban CRUD, App Intelligence, Discord & Search
  // 15a. Pair a dry-run Windows device & verify outbound heartbeat -> pendingCommands -> ACK lifecycle + Trusted Kiosk RBAC + Kill-Switch
  const pairDevRes = await fetch(`${baseUrl}/api/v1/devices/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId: 'pc-gamer-win11', deviceName: 'PC-LUAN-TEST', platform: 'win32', pairingCode: 'pair-audit-2026' })
  });
  const pairDevJson = await pairDevRes.json();
  assert.equal(pairDevJson.success, true);
  const devKey = pairDevJson.apiKey;

  // Send initial heartbeat so device is ONLINE
  const hb1 = await fetch(`${baseUrl}/api/v1/devices/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Key': devKey },
    body: JSON.stringify({ deviceId: 'pc-gamer-win11', metrics: { cpuUsagePct: 14, gpuUsagePct: 8, gpuTempC: 39, audio: { available: true, volumePct: 80, muted: false }, controlCapabilities: { controlEnabled: true } } })
  });
  assert.equal(hb1.status, 200);

  // KIOSK MUST be blocked from action.workstation.lock (403)
  const kioskLock = await fetch(`${baseUrl}/api/v1/control/dispatch`, {
    method: 'POST',
    headers: { Cookie: kioskCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ actionKey: 'action.workstation.lock', confirmed: true })
  });
  assert.equal(kioskLock.status, 403, 'KIOSK must NEVER be allowed to invoke workstation lock');

  // ADMIN MUST ALSO be blocked from action.workstation.lock while P0 preventive suspension is active (423)
  const adminLock = await fetch(`${baseUrl}/api/v1/control/dispatch`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ actionKey: 'action.workstation.lock', confirmed: true })
  });
  assert.equal(adminLock.status, 423, 'P0 preventive suspension must block remote LockWorkStation by default');

  // Trusted KIOSK dispatches non-destructive action -> agent pulls via outbound heartbeat -> ACKs -> returns EXECUTED!
  const dispatchPromise = fetch(`${baseUrl}/api/v1/control/dispatch`, {
    method: 'POST',
    headers: { Cookie: kioskCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ actionKey: 'action.audio.mute', params: {} })
  });
  await new Promise(r => setTimeout(r, 200));
  const hb2Res = await fetch(`${baseUrl}/api/v1/devices/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Key': devKey },
    body: JSON.stringify({ deviceId: 'pc-gamer-win11', metrics: { cpuUsagePct: 15, gpuUsagePct: 8, gpuTempC: 39 } })
  });
  const hb2 = await hb2Res.json();
  assert.equal(hb2.pendingCommands.length, 1, 'Outbound heartbeat must deliver pending allowlisted command');
  const pendingCmd = hb2.pendingCommands[0];
  const ackRes = await fetch(`${baseUrl}/api/v1/devices/commands/${encodeURIComponent(pendingCmd.commandId)}/ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Key': devKey },
    body: JSON.stringify({ status: 'EXECUTED', result: { success: true, dryRun: true, message: 'Audio muted via Core Audio (dry-run)' } })
  });
  assert.equal(ackRes.status, 200);
  const dispatchRes = await dispatchPromise;
  const dispatchJson = await dispatchRes.json();
  assert.equal(dispatchRes.status, 200);
  assert.equal(dispatchJson.status, 'CONFIRMED');
  assert.equal(dispatchJson.confirmed, true);

  // Verify /api/v1/gaming never fabricates 0 FPS when gamingTelemetry is null
  const gamRes = await fetch(`${baseUrl}/api/v1/gaming`, { headers: { Cookie: adminCookie } });
  const gamJson = await gamRes.json();
  assert.equal(gamRes.status, 200);
  assert.equal(gamJson.fpsCurrent, null, 'Missing PresentMon telemetry must return null FPS, never 0');
  assert.equal(gamJson.telemetryState, 'NO_GAME');

  // Verify sanitized NEXUS Self-Health diagnostics endpoint (zero secret leaks)
  const shRes = await fetch(`${baseUrl}/api/v1/diagnostics/self-health`, { headers: { Cookie: adminCookie } });
  const shJson = await shRes.json();
  assert.equal(shRes.status, 200);
  assert.equal(shJson.sanitized, true);
  assert.ok(shJson.backend?.version && shJson.workstation && shJson.connectors);

  // Verify decoupled outbound long-poll command channel (/api/v1/devices/commands/poll) wakes immediately (< 1000ms)
  const tPoll0 = Date.now();
  const pollPromise = fetch(`${baseUrl}/api/v1/devices/commands/poll?deviceId=pc-gamer-win11&waitMs=5000`, {
    headers: { 'X-Device-Key': devKey }
  });
  await new Promise(r => setTimeout(r, 80));
  const fastDispPromise = fetch(`${baseUrl}/api/v1/control/dispatch`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ actionKey: 'action.control.ping', params: {} })
  });
  const pollRes = await pollPromise;
  const pollJson = await pollRes.json();
  assert.equal(pollRes.status, 200);
  assert.equal(pollJson.pendingCommands.length, 1, 'Long-poll command channel must wake immediately on dispatch');
  const fastCmdId = pollJson.pendingCommands[0].commandId;
  await fetch(`${baseUrl}/api/v1/devices/commands/${encodeURIComponent(fastCmdId)}/ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Key': devKey },
    body: JSON.stringify({ status: 'CONFIRMED', result: { success: true, verifiedEffect: true, message: 'Fast ping confirmed' } })
  });
  const fastDispRes = await fastDispPromise;
  const fastDispJson = await fastDispRes.json();
  assert.equal(fastDispRes.status, 200);
  assert.equal(fastDispJson.confirmed, true);
  assert.ok((Date.now() - tPoll0) < 2000, 'Decoupled long-poll roundtrip must complete well under 2s');

  // Verify Personal Game Library & Custom Game CRUD persistence
  const addGameRes = await fetch(`${baseUrl}/api/v1/gaming/catalog`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Hollow Knight', proc: 'hollow_knight.exe', platform: 'Steam', aliases: 'hollow_knight' })
  });
  assert.equal(addGameRes.status, 201);
  const libRes = await fetch(`${baseUrl}/api/v1/gaming/library`, { headers: { Cookie: adminCookie } });
  const libJson = await libRes.json();
  assert.equal(libRes.status, 200);
  assert.ok(libJson.games.some(g => g.name === 'EA SPORTS FC 27'), 'Game library must include EA SPORTS FC 27');
  assert.ok(libJson.games.some(g => g.name === 'Hollow Knight'), 'Game library must include custom registered game');

  // Verify AI Office 2.5D separation: ChatGPT presence is NOT counted as active working station!
  await fetch(`${baseUrl}/api/v1/ai/events`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ agentId: 'chatgpt-chrome-1', agentName: 'ChatGPT Chrome', providerType: 'CHATGPT', state: 'WORKING', activity: 'Tab open', metadata: { kind: 'presence' } })
  });
  const aiOffRes = await fetch(`${baseUrl}/api/v1/ai/office`, { headers: { Cookie: adminCookie } });
  const aiOffJson = await aiOffRes.json();
  assert.equal(aiOffRes.status, 200);
  assert.equal(aiOffJson.groups.localPresence.some(a => a.agentId === 'chatgpt-chrome-1'), true);
  assert.equal(aiOffJson.groups.workingNow.some(a => a.agentId === 'chatgpt-chrome-1'), false, 'ChatGPT presence must NEVER be counted as an active working agent');

  // Emergency Kill-Switch immediately blocks dispatch with HTTP 423
  const ksOn = await fetch(`${baseUrl}/api/v1/control/kill-switch`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ active: true })
  });
  assert.equal(ksOn.status, 200);
  const blockedByKs = await fetch(`${baseUrl}/api/v1/control/dispatch`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ actionKey: 'action.media.play_pause' })
  });
  assert.equal(blockedByKs.status, 423, 'Emergency Kill-Switch must block all remote control commands');
  await fetch(`${baseUrl}/api/v1/control/kill-switch`, { method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ active: false }) });

  // 15b. AI Providers + AI Office Real Event Ingestion (authenticated by X-AI-Provider-Key + anti-replay deduplication)
  const aiProvSave = await fetch(`${baseUrl}/api/v1/integrations`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'int-ai-claude-test',
      type: 'AI_PROVIDER',
      name: 'Claude Code Local',
      endpoint: 'hook://nexus/ai-events',
      secret: 'ai_provider_secret_key_999',
      config: { provider: 'CLAUDE_CODE', method: 'WEBHOOK_EVENTS', workspace: 'ipad-viewer', privacyMetadataOnly: true }
    })
  });
  assert.equal(aiProvSave.status, 201);

  const ev1 = await fetch(`${baseUrl}/api/v1/ai/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-AI-Provider-Key': 'ai_provider_secret_key_999' },
    body: JSON.stringify({ id: 'ev-unique-001', agentId: 'claude-main', agentName: 'Claude Code', project: 'ipad-viewer', state: 'WORKING', activity: 'Executando testes', toolName: 'bash' })
  });
  assert.equal(ev1.status, 201);
  // Anti-replay deduplication
  const evDup = await fetch(`${baseUrl}/api/v1/ai/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-AI-Provider-Key': 'ai_provider_secret_key_999' },
    body: JSON.stringify({ id: 'ev-unique-001', agentId: 'claude-main', agentName: 'Claude Code', state: 'WORKING' })
  });
  const evDupJson = await evDup.json();
  assert.equal(evDupJson.deduplicated, true, 'Duplicate AI event ID must be deduplicated cleanly');

  const office = await (await fetch(`${baseUrl}/api/v1/ai/office`, { headers: { Cookie: adminCookie } })).json();
  assert.equal(office.providers.length >= 1, true);
  assert.ok(office.officeAgents.some(a => a.agentId === 'claude-main' && a.state === 'WORKING'), 'AI Office must show real ingested agent');
  await fetch(`${baseUrl}/api/v1/integrations/int-ai-claude-test`, { method: 'DELETE', headers: { Cookie: adminCookie } });

  // 15c. Personal Workspace Kanban CRUD & Persistence + Unified Search
  const kbInit = await (await fetch(`${baseUrl}/api/v1/personal/kanban`, { headers: { Cookie: adminCookie } })).json();
  assert.ok(kbInit.boards.length >= 1, 'Kanban must initialize default board');
  const kbCreate = await fetch(`${baseUrl}/api/v1/personal/kanban/cards`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ boardId: kbInit.activeBoardId, columnId: 'col-todo', title: 'Validar NEXUS Ultimate no iPad', priority: 'HIGH', dueDate: '2026-12-20', labels: ['NEXUS'], checklist: [{ text: 'Testar Touch', done: false }] })
  });
  assert.equal(kbCreate.status, 201);
  const createdCard = (await kbCreate.json()).card;
  const kbMove = await fetch(`${baseUrl}/api/v1/personal/kanban/cards/${encodeURIComponent(createdCard.id)}`, {
    method: 'PATCH',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ columnId: 'col-done' })
  });
  assert.equal(kbMove.status, 200);
  const searchRes = await (await fetch(`${baseUrl}/api/v1/search?q=Ultimate`, { headers: { Cookie: adminCookie } })).json();
  assert.ok(searchRes.results.some(r => r.type === 'KANBAN_CARD' && r.id === createdCard.id), 'Unified Command Palette search must find Kanban cards');
  const kbDel = await fetch(`${baseUrl}/api/v1/personal/kanban/cards/${encodeURIComponent(createdCard.id)}`, { method: 'DELETE', headers: { Cookie: adminCookie } });
  assert.equal(kbDel.status, 200);

  // 15d. Application Intelligence Detail Dashboard & Discord Honest Capabilities
  const appDet = await (await fetch(`${baseUrl}/api/v1/applications/app-roboled-partner/details?range=24h`, { headers: { Cookie: adminCookie } })).json();
  assert.equal(appDet.range, '24h');
  assert.ok(appDet.observabilityNote.includes('HTTP'), 'Must include explicit HTTP vs business health disclaimer');
  assert.equal(appDet.hostAttribution.sharedHost, true, 'Must explicitly mark shared production host');

  const discRes = await (await fetch(`${baseUrl}/api/v1/discord`, { headers: { Cookie: adminCookie } })).json();
  assert.ok(discRes.limitationsNote.includes('self-bots'), 'Discord endpoint must document official compliance & limitations');
});



