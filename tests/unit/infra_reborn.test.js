import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBaseline, sanitizeBaseline, detectDrift } from '../../integrations/infra-reborn/src/index.js';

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
