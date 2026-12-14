import test from 'node:test';
import assert from 'node:assert/strict';
import { server } from '../../apps/core-api/src/index.js';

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
  await new Promise((resolve) => server.close(resolve));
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
});

test('Core API — Module 03: Network Operations & Digital Twin', async () => {
  const res = await fetch(`${baseUrl}/api/v1/network`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.topology.nodes.length > 0);
  assert.ok(data.topology.edges.length > 0);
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
  assert.equal(data.posture, 'HARDENED');
  assert.ok(data.findings.length > 0);
});

test('Core API — Module 09: Gaming Center Telemetry', async () => {
  const res = await fetch(`${baseUrl}/api/v1/gaming`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.fpsCurrent >= 30);
  assert.ok(data.gpu.model.includes('RTX 4070'));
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
