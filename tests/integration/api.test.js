import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

process.env.NODE_ENV = 'test';
process.env.NEXUS_MODE = 'TEST';
const isolatedDbPath = path.join(os.tmpdir(), `nexus-api-test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
process.env.NEXUS_STORAGE_PATH = isolatedDbPath;

const { server, db } = await import('../../apps/core-api/src/index.js');

let testPort;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      testPort = server.address().port;
      baseUrl = `http://127.0.0.1:${testPort}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  if (db.close) await db.close();
  try {
    if (fs.existsSync(isolatedDbPath)) fs.unlinkSync(isolatedDbPath);
  } catch {}
});

test('Core API — Health Endpoint', async () => {
  const res = await fetch(`${baseUrl}/api/v1/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'UP');
});

test('Core API — Auth Login & JWT Token Generation', async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kioskPin: '1234' })
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.token);
  assert.equal(data.user.role, 'KIOSK');
});

test('Core API — Module 01: Executive Overview', async () => {
  const res = await fetch(`${baseUrl}/api/v1/overview`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(typeof data.healthScore === 'number');
  assert.ok(data.systemStatus);
});

test('Core API — Module 02: Infrastructure Center', async () => {
  const res = await fetch(`${baseUrl}/api/v1/infrastructure`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.nodes));
  assert.equal(data.nodes.length, 2);
  assert.equal(data.nodes[0].node, 'pve-v1');
  assert.ok(data.telemetrySources);
  assert.ok(data.telemetrySources.baseline);
});

test('Core API — Module 03: Network Operations & Digital Twin', async () => {
  const res = await fetch(`${baseUrl}/api/v1/network`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.topology.nodes.length > 0);
  assert.ok(data.topology.edges.length > 0);
  assert.ok(data.telemetrySource);
});

test('Core API — Module 04: DevOps Pipelines', async () => {
  const res = await fetch(`${baseUrl}/api/v1/devops`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.pipelines));
  assert.ok(data.dora);
});

test('Core API — Module 05: AI Command Center', async () => {
  const res = await fetch(`${baseUrl}/api/v1/ai`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.agents));
  assert.ok(data.stats.totalAgents >= 5);
});

test('Core API — Module 07: Business Intelligence (Masked in Kiosk)', async () => {
  const res = await fetch(`${baseUrl}/api/v1/business?masked=true`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.masked, true);
  assert.ok(data.roboled.monthlyRevenue.includes('•'));
});

test('Core API — Module 08: Security Operations Center', async () => {
  const res = await fetch(`${baseUrl}/api/v1/security`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(['MONITORED', 'ATTENTION_REQUIRED'].includes(data.posture));
  assert.ok(data.runtimeSecurity);
  assert.ok(data.findings.length > 0);
});

test('Core API — Module 09: Gaming Center Telemetry', async () => {
  const res = await fetch(`${baseUrl}/api/v1/gaming`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.fpsCurrent >= 30);
  assert.ok(typeof data.gpu.model === 'string' && data.gpu.model.length > 0);
});

test('Core API — Module 12: Stream Deck & Allowlist Action Execution', async () => {
  const deckRes = await fetch(`${baseUrl}/api/v1/streamdeck`);
  assert.equal(deckRes.status, 200);
  const deck = await deckRes.json();
  assert.ok(deck.pages.length >= 2);

  // Execute valid allowlisted action
  const execRes = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actionKey: 'action.media.volume', params: { level: 75 } })
  });
  assert.equal(execRes.status, 200);
  const exec = await execRes.json();
  assert.equal(exec.success, true);

  // Execute forbidden action
  const badRes = await fetch(`${baseUrl}/api/v1/actions/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actionKey: 'action.app.launch', params: { app: 'malware.exe' } })
  });
  assert.equal(badRes.status, 200);
  const bad = await badRes.json();
  assert.equal(bad.success, false);
});

test('Core API — Smart Context Engine', async () => {
  const res = await fetch(`${baseUrl}/api/v1/context`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(['EXECUTIVE', 'GAMING', 'AI_ENGINEERING', 'DEVOPS'].includes(data.activeContext));
});

test('Core API — Web PWA Static Shell Serving (iPad Kiosk)', async () => {
  // Test root index.html
  const resRoot = await fetch(`${baseUrl}/`);
  assert.equal(resRoot.status, 200);
  assert.ok(resRoot.headers.get('content-type').includes('text/html'));
  const htmlText = await resRoot.text();
  assert.ok(htmlText.includes('NEXUS — Personal Command Center'));
  assert.ok(htmlText.includes('apple-mobile-web-app-capable'));

  // Test web manifest
  const resManifest = await fetch(`${baseUrl}/manifest.webmanifest`);
  assert.equal(resManifest.status, 200);
  const manifestData = await resManifest.json();
  assert.equal(manifestData.short_name, 'NEXUS');
  assert.equal(manifestData.display, 'standalone');

  // Test CSS & JS assets
  const resCss = await fetch(`${baseUrl}/css/variables.css`);
  assert.equal(resCss.status, 200);
  assert.ok(resCss.headers.get('content-type').includes('text/css'));

  const resJs = await fetch(`${baseUrl}/js/app.js`);
  assert.equal(resJs.status, 200);
  assert.ok(resJs.headers.get('content-type').includes('javascript'));

  // Test SVG icon
  const resIcon = await fetch(`${baseUrl}/icon.svg`);
  assert.equal(resIcon.status, 200);
  assert.ok(resIcon.headers.get('content-type').includes('image/svg+xml'));
});

test('Core API — Dashboard Studio CRUD & Persistence', async () => {
  // 1. Get initial dashboards
  const listRes = await fetch(`${baseUrl}/api/v1/dashboards`);
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  assert.ok(Array.isArray(listData.dashboards));
  assert.ok(Array.isArray(listData.catalog));
  assert.ok(listData.gridConfig);

  // 2. Create custom dashboard
  const createRes = await fetch(`${baseUrl}/api/v1/dashboards`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      slug: 'homelab-lab-view',
      name: 'Homelab Lab View',
      icon: 'Server',
      widgets: [{ id: 'w1', type: 'proxmox_cluster', colSpan: 6, rowSpan: 4 }]
    })
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.equal(created.success, true);
  assert.equal(created.dashboard.slug, 'homelab-lab-view');

  // 3. Fetch single dashboard
  const getRes = await fetch(`${baseUrl}/api/v1/dashboards/homelab-lab-view`);
  assert.equal(getRes.status, 200);
  const fetched = await getRes.json();
  assert.equal(fetched.dashboard.name, 'Homelab Lab View');

  // 4. Delete dashboard
  const delRes = await fetch(`${baseUrl}/api/v1/dashboards/homelab-lab-view`, { method: 'DELETE' });
  assert.equal(delRes.status, 200);
});

test('Core API — PhoneBox Layout Ingestion & Bridge', async () => {
  const samplePhoneBox = {
    name: 'Imported PhoneBox Desk',
    widgets: [
      { id: 'pb-cpu-1', type: 'CPU', name: 'CPU Usage', category: 'Hardware', w: 3, h: 2 },
      { id: 'pb-clock-1', type: 'Clock', name: 'Desk Clock', category: 'Time', w: 4, h: 2 }
    ]
  };

  const res = await fetch(`${baseUrl}/api/v1/integrations/phonebox/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(samplePhoneBox)
  });

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.totalImported, 2);
  assert.equal(data.dashboard.name, 'Imported PhoneBox Desk');
});

test('Core API — Device Pairing & Heartbeat Telemetry', async () => {
  // Pair device
  const pairRes = await fetch(`${baseUrl}/api/v1/devices/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: 'workstation-win11-test',
      deviceName: 'Gaming PC Test Node',
      platform: 'win32',
      arch: 'x64'
    })
  });
  assert.equal(pairRes.status, 200);
  const pairData = await pairRes.json();
  assert.equal(pairData.success, true);
  assert.ok(pairData.apiKey.startsWith('nxkey_'));

  // Heartbeat
  const hbRes = await fetch(`${baseUrl}/api/v1/devices/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: 'workstation-win11-test',
      metrics: { cpuUsagePct: 15, ramUsagePct: 42 }
    })
  });
  assert.equal(hbRes.status, 200);
  const hbData = await hbRes.json();
  assert.equal(hbData.success, true);
  assert.equal(hbData.device.status, 'ONLINE');
  assert.equal(hbData.device.apiKey, undefined, 'Device payload in heartbeat response must not leak apiKey');
});

test('Core API — Device Listing Sanitization & Dynamic Status', async () => {
  // Login as kiosk/operator
  const authRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kioskPin: '1234' })
  });
  const authData = await authRes.json();

  const devRes = await fetch(`${baseUrl}/api/v1/devices`, {
    headers: { 'Authorization': `Bearer ${authData.token}` }
  });
  assert.equal(devRes.status, 200);
  const devData = await devRes.json();
  assert.ok(Array.isArray(devData.devices));
  assert.ok(devData.devices.length >= 1);

  for (const dev of devData.devices) {
    assert.equal(dev.apiKey, undefined, 'Device listing must not leak apiKey');
    assert.equal(dev.secretKey, undefined, 'Device listing must not leak secretKey');
    assert.equal(dev.pairingCode, undefined, 'Device listing must not leak pairingCode');
    assert.ok(dev.status === 'ONLINE' || dev.status === 'OFFLINE' || dev.status === 'PENDING');
  }
});
