import test from 'node:test';
import assert from 'node:assert/strict';
import { TELEMETRY_SOURCES } from '../../packages/contracts/src/index.js';
import { loadBaseline, sanitizeBaseline, detectDrift } from '../../integrations/infra-reborn/src/index.js';
import { ProxmoxAdapter } from '../../integrations/proxmox/src/index.js';
import { UniFiAdapter } from '../../integrations/unifi/src/index.js';

test('INFRA REBORN Integration — Baseline Loader', () => {
  const result = loadBaseline();
  assert.equal(result.success, true);
  assert.ok(result.data !== null);
  assert.equal(result.data.schema_version, '2.1.0');
  assert.ok(result.data.nodes.length >= 2);
});

test('INFRA REBORN Integration — Data Sanitization', () => {
  const result = loadBaseline();
  const sanitized = sanitizeBaseline(result.data);
  assert.notEqual(sanitized, null);
  
  // Ensure private node IPs and MAC addresses are dynamically masked
  const serialized = JSON.stringify(sanitized);
  const rawIps = result.data.nodes.map(n => n.ip).filter(Boolean);
  for (const rawIp of rawIps) {
    assert.ok(!serialized.includes(rawIp), `Sanitized data must not contain private IP: ${rawIp}`);
  }

  const rawMacs = result.data.nodes.map(n => n.mac).filter(Boolean);
  for (const rawMac of rawMacs) {
    assert.ok(!serialized.includes(rawMac), `Sanitized data must not contain private MAC: ${rawMac}`);
  }
});

test('INFRA REBORN Integration — Drift Detection', () => {
  const result = loadBaseline();
  const liveNodes = [
    {
      id: 'node-pve-v1',
      name: 'pve-v1',
      workloads: [
        { vmid: 101, status: 'stopped' } // Expected: running
      ]
    }
  ];

  const drifts = detectDrift(result.data, liveNodes);
  assert.ok(drifts.length > 0);
  assert.ok(drifts.some(d => d.type === 'NODE_MISSING'));
  assert.ok(drifts.some(d => d.type === 'WORKLOAD_STATUS_DRIFT'));
});

test('Telemetry Provenance — TELEMETRY_SOURCES Contract Definition', () => {
  assert.equal(TELEMETRY_SOURCES.LIVE_API, 'LIVE_API');
  assert.equal(TELEMETRY_SOURCES.LIVE_PROBE, 'LIVE_PROBE');
  assert.equal(TELEMETRY_SOURCES.HISTORICAL, 'HISTORICAL');
  assert.equal(TELEMETRY_SOURCES.DEMO, 'DEMO');
  assert.equal(TELEMETRY_SOURCES.UNAVAILABLE, 'UNAVAILABLE');
});

test('ProxmoxAdapter — Unauthenticated Live Probe Zero Fallbacks', async () => {
  const adapter = new ProxmoxAdapter({ isMock: false });
  const nodes = await adapter.getNodes();
  assert.ok(Array.isArray(nodes));
  assert.ok(nodes.length >= 2);

  for (const node of nodes) {
    // When unauthenticated, sensor values must be strictly null (displayed as N/D)
    assert.equal(node.cpu, null, `Node ${node.node} cpu must be null without live API auth`);
    assert.equal(node.mem, null, `Node ${node.node} mem must be null without live API auth`);
    assert.equal(node.uptime, null, `Node ${node.node} uptime must be null without live API auth`);
    assert.deepEqual(node.snapshots, [], `Node ${node.node} snapshots must not contain synthetic data`);
    assert.ok(
      node.source === TELEMETRY_SOURCES.LIVE_PROBE || node.source === TELEMETRY_SOURCES.UNAVAILABLE,
      `Source must be LIVE_PROBE or UNAVAILABLE, got ${node.source}`
    );
    // Baseline hardware specifications must carry HISTORICAL provenance
    assert.equal(node.hardware.source, TELEMETRY_SOURCES.HISTORICAL);
  }
});

test('ProxmoxAdapter — Demo Mode Isolation', async () => {
  const adapter = new ProxmoxAdapter({ isMock: true });
  const nodes = await adapter.getNodes();
  assert.equal(nodes.length, 2);
  for (const node of nodes) {
    assert.equal(node._isDemo, true);
    assert.equal(node.source, TELEMETRY_SOURCES.DEMO);
  }
});

test('UniFiAdapter — Unauthenticated Live Probe Zero Fallbacks', async () => {
  const adapter = new UniFiAdapter({ isMock: false });
  const metrics = await adapter.getMetrics();

  // In unauthenticated mode, dynamic telemetry sensors must be strictly null
  assert.equal(metrics.switchPoEUsageWatts, null, 'switchPoEUsageWatts must be null without authenticated SDN API');
  assert.equal(metrics.apClients, null, 'apClients must be null without authenticated SDN API');
  assert.equal(metrics.switchPortsActive, null, 'switchPortsActive must be null without authenticated SDN API');
  assert.ok(
    metrics.source === TELEMETRY_SOURCES.LIVE_PROBE || metrics.source === TELEMETRY_SOURCES.UNAVAILABLE,
    `UniFi metrics source must be LIVE_PROBE, got ${metrics.source}`
  );

  const devices = await adapter.getDevices();
  const usg = devices.find(d => d.model === 'USG-3P');
  if (usg) {
    assert.equal(usg.cpuUsagePct, null, 'USG cpuUsagePct must be null without API auth');
    assert.equal(usg.ramUsagePct, null, 'USG ramUsagePct must be null without API auth');
    assert.equal(usg.uptime, null, 'USG uptime must be null without API auth');
  }
});

test('UniFiAdapter — Authentication Failure Negative Test', async () => {
  const adapter = new UniFiAdapter({
    controllerUrl: 'https://127.0.0.1:18443', // dummy unreachable port
    username: 'invalid_user',
    password: 'invalid_password',
    timeoutMs: 500,
    isMock: false
  });

  const outcome = await adapter.login();
  assert.equal(outcome.ok, false);
  assert.equal(adapter.authCookie, null);
  assert.equal(adapter.authStatus, 'AUTH_FAILED');
});

test('UniFiAdapter — Demo Mode Isolation', async () => {
  const adapter = new UniFiAdapter({ isMock: true });
  const metrics = await adapter.getMetrics();
  assert.equal(metrics.source, TELEMETRY_SOURCES.DEMO);
  const devices = await adapter.getDevices();
  assert.ok(devices.every(d => d._isDemo === true && d.source === TELEMETRY_SOURCES.DEMO));
});
