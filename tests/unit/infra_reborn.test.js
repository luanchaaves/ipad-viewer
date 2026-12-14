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
  
  // Ensure real 192.168.x IPs are masked
  const ips = JSON.stringify(sanitized);
  assert.ok(!ips.includes('192.168.12.10'), 'Sanitized data must not contain private production IPs');
  assert.ok(!ips.includes('a8:a1:59:d4:33:7f'), 'Sanitized data must not contain private MACs');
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
