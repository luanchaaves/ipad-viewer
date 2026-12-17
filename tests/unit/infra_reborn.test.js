import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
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

test('ProxmoxAdapter — Dynamic Node Resolution & Workload Snapshots', async () => {
  const mockServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url === '/api2/json/nodes') {
      res.end(JSON.stringify({ data: [{ node: 'v1', status: 'online', ip: '127.0.0.1' }] }));
    } else if (req.url === '/api2/json/nodes/v1/status') {
      res.end(JSON.stringify({ data: { node: 'v1', cpu: 0.16, mem: 14000000000, maxmem: 16000000000, uptime: 98765 } }));
    } else if (req.url === '/api2/json/nodes/v1/qemu') {
      res.end(JSON.stringify({ data: [{ vmid: 101, name: 'roboled-vm', status: 'running', cpus: 4, mem: 4000000000, maxmem: 8000000000, uptime: 12345 }] }));
    } else if (req.url === '/api2/json/nodes/v1/lxc') {
      res.end(JSON.stringify({ data: [] }));
    } else if (req.url === '/api2/json/nodes/v1/qemu/101/snapshot') {
      res.end(JSON.stringify({ data: [{ name: 'snap-live', description: 'Verified state', snaptime: 1700000000, vmstate: 1 }] }));
    } else {
      res.end(JSON.stringify({ data: [] }));
    }
  });

  await new Promise(r => mockServer.listen(0, '127.0.0.1', r));
  const port = mockServer.address().port;

  const adapter = new ProxmoxAdapter({
    nodes: [
      {
        name: 'pve-v1', // Baseline alias
        baseUrl: `http://127.0.0.1:${port}`,
        tokenId: 'nexus-monitor@pve!nexus-token',
        tokenSecret: 'mock-secret'
      }
    ]
  });

  // 1. Dynamic node name resolution from /nodes
  const nodes = await adapter.getNodes();
  assert.equal(nodes.length, 2);
  const node1 = nodes.find(n => n.id === 'node-pve-v1');
  assert.ok(node1);
  assert.equal(node1.node, 'v1', 'Node name must dynamically resolve to authentic "v1" without presuming alias');
  assert.equal(node1.alias, 'pve-v1');
  assert.equal(node1.authStatus, 'AUTHENTICATED');
  assert.equal(node1.source, TELEMETRY_SOURCES.LIVE_API);
  assert.equal(node1.cpu, 0.16);

  // 2. Workload collection with resolved node name
  const workloads = await adapter.getWorkloads('v1');
  assert.equal(workloads.length, 1);
  assert.equal(workloads[0].vmid, 101);
  assert.equal(workloads[0].source, TELEMETRY_SOURCES.LIVE_API);

  // 3. Authentic snapshot collection
  const snapshots = await adapter.getSnapshots('v1', 101, 'qemu');
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].name, 'snap-live');
  assert.equal(snapshots[0].source, TELEMETRY_SOURCES.LIVE_API);

  await new Promise(r => mockServer.close(r));
});

test('TLS Certificate Fingerprint Pinning — Strict Verification & Mismatch Rejection', async () => {
  const pfxBase64 = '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';
  const authenticFp = 'CF:A0:D3:9F:6E:0D:E8:5B:22:A9:6F:CE:FC:2A:A8:24:96:21:0B:34:72:94:6E:D5:3B:D6:69:64:88:D5:67:A6';
  const bogusFp = '00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF';

  let serverReceivedRequests = 0;
  const httpsServer = https.createServer({
    pfx: Buffer.from(pfxBase64, 'base64'),
    passphrase: 'password'
  }, (req, res) => {
    serverReceivedRequests++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: { status: 'online' } }));
  });

  await new Promise(r => httpsServer.listen(0, '127.0.0.1', r));
  const httpsPort = httpsServer.address().port;

  try {
    // Case 1: Positive match with authentic pinned fingerprint transmits request normally
    const validAdapter = new ProxmoxAdapter({
      nodes: [
        {
          name: 'v1',
          baseUrl: `https://127.0.0.1:${httpsPort}`,
          tokenId: 'nexus-monitor@pve!nexus-token',
          tokenSecret: 'mock-secret',
          pinnedFingerprint: authenticFp
        }
      ]
    });

    const validRes = await validAdapter._queryNodeApi(validAdapter.nodes[0], '/version');
    assert.equal(validRes.ok, true);
    assert.equal(validRes.status, 200);
    assert.equal(serverReceivedRequests, 1, 'Authentic server receives verified request');

    // Reset request counter for pre-flight negative checks
    serverReceivedRequests = 0;

    // Case 2: Negative rejection with mismatched fingerprint (MitM or wrong host protection)
    // PRE-FLIGHT VERIFICATION: Socket MUST be destroyed before transmitting headers or credentials
    const untrustedAdapter = new ProxmoxAdapter({
      nodes: [
        {
          name: 'v1',
          baseUrl: `https://127.0.0.1:${httpsPort}`,
          tokenId: 'nexus-monitor@pve!nexus-token',
          tokenSecret: 'mock-secret',
          pinnedFingerprint: bogusFp
        }
      ]
    });

    const rejectedRes = await untrustedAdapter._queryNodeApi(untrustedAdapter.nodes[0], '/version');
    assert.equal(rejectedRes.ok, false);
    assert.equal(rejectedRes.status, 495);
    assert.ok(rejectedRes.error.includes('TLS_FINGERPRINT_MISMATCH'));
    assert.equal(serverReceivedRequests, 0, 'Server must receive ZERO requests when certificate fingerprint mismatches');

    // Case 3: UniFiAdapter TLS Fingerprint Mismatch Pre-Flight Rejection
    const unifiUntrusted = new UniFiAdapter({
      controllerUrl: `https://127.0.0.1:${httpsPort}`,
      username: 'nexus-monitor',
      password: 'secure-password',
      pinnedFingerprint: bogusFp
    });

    const unifiRejected = await unifiUntrusted.login();
    assert.equal(unifiRejected.ok, false);
    assert.equal(unifiRejected.status, 495);
    assert.equal(serverReceivedRequests, 0, 'Server must receive ZERO login requests when certificate fingerprint mismatches');
  } finally {
    await new Promise(r => httpsServer.close(r));
  }
});

test('Proxmox & UniFi — Dedicated Read-Only Token Structure & Privilege Separation', () => {
  const pveTokenId = 'nexus-monitor@pve!nexus-token';
  const adapter = new ProxmoxAdapter({
    nodes: [
      {
        name: 'pve-v1',
        baseUrl: 'https://pve-v1.example.internal:8006',
        tokenId: pveTokenId,
        tokenSecret: 'mock-secret-val',
        pinnedFingerprint: 'B6:BB:05:10:05:52:A2:94:7F:48:4F:47:33:72:7A:51:9A:45:87:9B:CF:D1:46:02:92:31:EA:AA:A8:A2:65:6F'
      }
    ]
  });

  assert.equal(adapter.nodes.length, 1);
  assert.equal(adapter.nodes[0].tokenId, 'nexus-monitor@pve!nexus-token');
  assert.ok(adapter.nodes[0].tokenId.includes('!'), 'Token must contain separation delimiter between user@realm and token name');
  assert.equal(adapter.nodes[0].pinnedFingerprint, 'B6:BB:05:10:05:52:A2:94:7F:48:4F:47:33:72:7A:51:9A:45:87:9B:CF:D1:46:02:92:31:EA:AA:A8:A2:65:6F');
});

test('ProxmoxAdapter — Production HTTP 500 Regression: pve-v1->v1, pve-01->pve01, pve-03->pve-03 Discovery, Swap, Storage & Empty Inventory', async () => {
  const createMockProxmox = ({ realNode, aliasThatReturns500, qemu = [], lxc = [], storage = [] }) => {
    const requestedPaths = [];
    const server = http.createServer((req, res) => {
      requestedPaths.push(req.url);
      // Reproduce exact production Proxmox VE 8.x HTTP 500 when alias is sent instead of real hostname
      if (aliasThatReturns500 && req.url.includes(`/nodes/${aliasThatReturns500}/`)) {
        res.writeHead(500, `hostname lookup '${aliasThatReturns500}' failed - Name or service not known`, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: null }));
        return;
      }
      if (req.url === '/api2/json/nodes') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [{ node: realNode, status: 'online', cpu: 0.14, maxcpu: 12, mem: 4294967296, maxmem: 17179869184, uptime: 86400 }] }));
        return;
      }
      if (req.url === `/api2/json/nodes/${realNode}/status`) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          data: {
            cpu: 0.21,
            cpuinfo: { cpus: 12, model: 'Intel Core i5' },
            memory: { used: 6442450944, total: 17179869184 },
            swap: { used: 134217728, total: 8589934592 },
            uptime: 172800,
            pveversion: 'pve-manager/8.4.0',
            kversion: 'Linux 6.8.12'
          }
        }));
        return;
      }
      if (req.url === `/api2/json/nodes/${realNode}/qemu`) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: qemu }));
        return;
      }
      if (req.url === `/api2/json/nodes/${realNode}/lxc`) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: lxc }));
        return;
      }
      if (req.url === `/api2/json/nodes/${realNode}/storage`) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: storage }));
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: null }));
    });
    return { server, requestedPaths };
  };

  const sV1 = createMockProxmox({
    realNode: 'v1',
    aliasThatReturns500: 'pve-v1',
    qemu: [{ vmid: 101, name: 'roboled-vm', status: 'running', cpus: 4, mem: 4294967296, maxmem: 8589934592 }],
    lxc: [{ vmid: 103, name: 'unifi-ct', status: 'running', cpus: 2, mem: 1073741824, maxmem: 2147483648 }],
    storage: [{ storage: 'local-zfs', type: 'zfspool', total: 240000000000, used: 90000000000, avail: 150000000000, active: 1 }]
  });
  const s01 = createMockProxmox({
    realNode: 'pve01',
    aliasThatReturns500: 'pve-01',
    qemu: [], // Intentionally empty — MUST NOT fall back to historical workloads!
    lxc: [],
    storage: [{ storage: 'local-lvm', type: 'lvmthin', total: 130000000000, used: 20000000000, avail: 110000000000, active: 1 }]
  });
  const s03 = createMockProxmox({
    realNode: 'pve-03',
    aliasThatReturns500: null,
    qemu: [{ vmid: 100, name: 'nexus-core', status: 'running', cpus: 4, mem: 4000000000, maxmem: 8589934592 }],
    lxc: [],
    storage: [{ storage: 'local-lvm', type: 'lvmthin', total: 130000000000, used: 15000000000, avail: 115000000000, active: 1 }]
  });

  await Promise.all([
    new Promise(r => sV1.server.listen(0, '127.0.0.1', r)),
    new Promise(r => s01.server.listen(0, '127.0.0.1', r)),
    new Promise(r => s03.server.listen(0, '127.0.0.1', r))
  ]);

  try {
    const adapter = new ProxmoxAdapter({
      nodes: [
        { id: 'node-pve-v1', name: 'pve-v1', alias: 'pve-v1', baseUrl: `http://127.0.0.1:${sV1.server.address().port}`, tokenId: 'nexus-monitor@pve!nexus-token', tokenSecret: 'sec-v1' },
        { id: 'node-pve-01', name: 'pve-01', alias: 'pve-01', baseUrl: `http://127.0.0.1:${s01.server.address().port}`, tokenId: 'nexus-monitor@pve!nexus-token', tokenSecret: 'sec-01' },
        { id: 'node-pve-03', name: 'pve-03', alias: 'pve-03', baseUrl: `http://127.0.0.1:${s03.server.address().port}`, tokenId: 'nexus-monitor@pve!nexus-token-v2', tokenSecret: 'sec-03' }
      ]
    });

    const nodes = await adapter.getNodes();
    assert.equal(nodes.length, 3, 'All 3 independent Proxmox hosts must be returned without duplicates');

    const nV1 = nodes.find(n => n.id === 'node-pve-v1');
    const n01 = nodes.find(n => n.id === 'node-pve-01');
    const n03 = nodes.find(n => n.id === 'node-pve-03');

    assert.equal(nV1.node, 'v1', 'pve-v1 alias must resolve to real hostname v1');
    assert.equal(nV1.alias, 'pve-v1');
    assert.equal(nV1.source, TELEMETRY_SOURCES.LIVE_API);
    assert.equal(nV1.authStatus, 'AUTHENTICATED');
    assert.equal(nV1.cpu, 0.21);
    assert.equal(nV1.swap.used, 134217728);
    assert.equal(nV1.storage.primaryPool, 'local-zfs');
    assert.equal(sV1.requestedPaths.some(p => p.includes('/nodes/pve-v1/')), false, 'Adapter must NEVER query alias /nodes/pve-v1/status before discovering /nodes');

    assert.equal(n01.node, 'pve01', 'pve-01 alias must resolve to real hostname pve01');
    assert.equal(n01.alias, 'pve-01');
    assert.equal(n01.source, TELEMETRY_SOURCES.LIVE_API);
    assert.equal(s01.requestedPaths.some(p => p.includes('/nodes/pve-01/')), false, 'Adapter must NEVER query alias /nodes/pve-01/status');

    assert.equal(n03.node, 'pve-03');
    assert.equal(n03.source, TELEMETRY_SOURCES.LIVE_API);

    // Workloads via alias MUST use discovered real hostname & preserve empty inventory without historical fallback
    const wV1 = await adapter.getWorkloads('pve-v1');
    assert.equal(wV1.length, 2);
    assert.equal(wV1[0].source, TELEMETRY_SOURCES.LIVE_API);

    const w01 = await adapter.getWorkloads('pve-01');
    assert.equal(w01.length, 0, 'Authenticated empty inventory must return [] without historical baseline fallback');

    const w03 = await adapter.getWorkloads('pve-03');
    assert.equal(w03.length, 1);
    assert.equal(w03[0].name, 'nexus-core');
  } finally {
    await Promise.all([
      new Promise(r => sV1.server.close(r)),
      new Promise(r => s01.server.close(r)),
      new Promise(r => s03.server.close(r))
    ]);
  }
});
