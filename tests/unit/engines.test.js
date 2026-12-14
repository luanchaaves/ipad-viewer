import test from 'node:test';
import assert from 'node:assert/strict';
import { RingBuffer, downsample, calculateHealthScore } from '../../packages/monitoring-engine/src/index.js';
import { analyzeFrametimes } from '../../packages/gaming-engine/src/index.js';
import { CircuitBreaker, evaluateCondition, executeRule } from '../../packages/automation-engine/src/index.js';
import { AgentSupervisor } from '../../packages/ai-supervision/src/index.js';
import { IncidentManager } from '../../packages/incident-engine/src/index.js';
import { calculateGridCell } from '../../packages/widget-engine/src/index.js';

test('Monitoring Engine — RingBuffer & Downsampling', () => {
  const rb = new RingBuffer(5);
  for (let i = 1; i <= 7; i++) rb.push(i);
  
  assert.equal(rb.size, 5);
  assert.deepEqual(rb.toArray(), [3, 4, 5, 6, 7]);
  assert.equal(rb.latest(), 7);

  const samples = [10, 20, 30, 40, 50, 60];
  const ds = downsample(samples, 3);
  assert.equal(ds.length, 3);
  assert.equal(ds[0], 15); // (10+20)/2
});

test('Monitoring Engine — Operational Health Score', () => {
  const healthy = calculateHealthScore({
    hosts: [{ status: 'ONLINE' }],
    vms: [{ status: 'running' }],
    applications: [{ healthStatus: 'HEALTHY' }],
    activeIncidents: []
  });
  assert.equal(healthy, 100);

  const degraded = calculateHealthScore({
    hosts: [{ status: 'ONLINE' }],
    vms: [{ status: 'running' }],
    applications: [{ healthStatus: 'DOWN' }],
    activeIncidents: [{ severity: 'P1_CRITICAL' }]
  });
  assert.ok(degraded <= 50);
});

test('Gaming Engine — Statistical Frametimes & 1% Low FPS', () => {
  // 100 frames: 90 frames at 16.6ms (60 FPS), 10 frames at 33.3ms (30 FPS)
  const fts = Array(90).fill(16.6).concat(Array(10).fill(33.3));
  const res = analyzeFrametimes(fts);

  assert.equal(res.fpsMin, 30);
  assert.equal(res.fps1PctLow, 30);
  assert.ok(res.fpsAvg > 50);
  assert.ok(res.stutterCount === 10);
});

test('Automation Engine — Conditions & Circuit Breaker', () => {
  assert.equal(evaluateCondition({ field: 'cpu', operator: 'gt', value: 80 }, { cpu: 95 }), true);
  assert.equal(evaluateCondition({ field: 'cpu', operator: 'gt', value: 80 }, { cpu: 75 }), false);

  const cb = new CircuitBreaker({ maxExecutions: 2, windowMs: 1000, cooldownMs: 5000 });
  const r1 = cb.canExecute('rule-1');
  assert.equal(r1.allowed, true);
  cb.recordExecution('rule-1');
  cb.recordExecution('rule-1');

  const r2 = cb.canExecute('rule-1');
  assert.equal(r2.allowed, false); // Tripped
});

test('AI Supervision Engine — Event State Machine', () => {
  const sup = new AgentSupervisor();
  sup.registerAgent({ id: 'ceo-agent', name: 'CEO', role: 'Director' });

  sup.processEvent({
    agentId: 'ceo-agent',
    eventType: 'task.started',
    taskId: 'task-101',
    payload: { title: 'Architect System' }
  });

  let stats = sup.getActiveStats();
  assert.equal(stats.activeAgents, 1);

  sup.processEvent({
    agentId: 'ceo-agent',
    eventType: 'task.completed',
    taskId: 'task-101'
  });

  stats = sup.getActiveStats();
  assert.equal(stats.idleAgents, 1);
});

test('Incident Engine — Lifecycle & MTTR', () => {
  const im = new IncidentManager();
  const { incident } = im.createIncident({
    title: 'High Swap Pressure on PVE Node v1',
    severity: 'P2_HIGH',
    source: 'pve-v1'
  });

  assert.equal(incident.status, 'OPEN');
  im.acknowledge(incident.id, 'Operator Luan');
  assert.equal(incident.status, 'INVESTIGATING');

  im.resolve(incident.id, 'Operator Luan', 'Swap rate normalized to 0');
  assert.equal(incident.status, 'RESOLVED');
  assert.ok(incident.resolvedAt !== undefined);
});

test('Widget Engine — Grid Math for iPad 4:3 Display', () => {
  const grid = calculateGridCell({
    viewportWidth: 1024,
    viewportHeight: 768,
    columns: 12,
    rows: 6
  });

  assert.ok(grid.cellWidth >= 44, 'Cell width must meet touch ergonomics');
  assert.ok(grid.cellHeight >= 44, 'Cell height must meet touch ergonomics');
});
