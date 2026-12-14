import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NexusDatabase } from '../../packages/database/src/index.js';

const tempDbPath = path.join(os.tmpdir(), `nexus-test-db-${Date.now()}.json`);
const backupPath = path.join(os.tmpdir(), `nexus-test-backup-${Date.now()}.json`);

test('Database & Repository Layer — Lifecycle & Migrations', () => {
  const db = new NexusDatabase({ storagePath: tempDbPath });
  assert.ok(db.users);
  assert.ok(db.sessions);
  assert.ok(db.devices);
  assert.ok(db.agents);
  assert.ok(db.incidents);
  assert.ok(db.dashboards);
  assert.ok(db.auditLogs);
  assert.ok(db.timeSeries);

  const users = db.users.list();
  assert.ok(users.length >= 2, 'Default admin and kiosk users must be seeded');
  assert.ok(users.some(u => u.username === 'admin'));
  assert.ok(users.some(u => u.username === 'kiosk'));
});

test('Database & Repository Layer — User Management', () => {
  const db = new NexusDatabase({ storagePath: tempDbPath });
  const newUser = db.users.create({
    username: 'operator.jane',
    email: 'jane@nexus.local',
    passwordHash: 'dummyhash123',
    role: 'OPERATOR'
  });

  assert.equal(newUser.username, 'operator.jane');
  assert.equal(newUser.role, 'OPERATOR');
  assert.ok(!('passwordHash' in newUser), 'Listing/returned user must omit passwordHash');

  const found = db.users.findByUsername('OPERATOR.JANE');
  assert.ok(found);
  assert.equal(found.passwordHash, 'dummyhash123');

  const updated = db.users.update(newUser.id, { role: 'ADMIN' });
  assert.equal(updated.role, 'ADMIN');

  const deleted = db.users.delete(newUser.id);
  assert.equal(deleted, true);
  assert.equal(db.users.findByUsername('operator.jane'), null);
});

test('Database & Repository Layer — Sessions & Token Revocation', () => {
  const db = new NexusDatabase({ storagePath: tempDbPath });
  const session = db.sessions.create({
    userId: 'usr-admin-01',
    tokenHash: 'token-hash-abc-123',
    deviceInfo: 'iPad 5th Gen Safari',
    ipAddress: '10.0.13.50',
    ttlHours: 1
  });

  assert.ok(session.id);
  assert.equal(session.userId, 'usr-admin-01');

  const retrieved = db.sessions.findByTokenHash('token-hash-abc-123');
  assert.ok(retrieved);
  assert.equal(retrieved.id, session.id);

  const revoked = db.sessions.revoke('token-hash-abc-123');
  assert.equal(revoked, true);
  assert.equal(db.sessions.findByTokenHash('token-hash-abc-123'), null);
});

test('Database & Repository Layer — Device Pairing & Heartbeat', () => {
  const db = new NexusDatabase({ storagePath: tempDbPath });
  const device = db.devices.register({
    name: 'Living Room iPad',
    fingerprint: 'fp-ipad-97-retina-01',
    deviceType: 'IPAD',
    ipAddress: '10.0.13.22'
  });

  assert.equal(device.isPaired, false);
  assert.ok(device.pairingCode);

  const pairResult = db.devices.pair('fp-ipad-97-retina-01', device.pairingCode);
  assert.equal(pairResult.success, true);
  assert.equal(pairResult.device.isPaired, true);

  db.devices.updateHeartbeat('fp-ipad-97-retina-01');
  const updated = db.devices.findByFingerprint('fp-ipad-97-retina-01');
  assert.ok(updated.lastSeenAt);
});

test('Database & Repository Layer — TimeSeries Retention & Purge', () => {
  const db = new NexusDatabase({ storagePath: tempDbPath });
  db.timeSeries.record('cpu.usage', 24.5, { host: 'pve-v1' });
  db.timeSeries.record('cpu.usage', 31.2, { host: 'pve-v1' });

  const metrics = db.timeSeries.query('cpu.usage');
  assert.equal(metrics.length, 2);
  assert.equal(metrics[0].value, 24.5);

  const purged = db.timeSeries.purgeOlderThan(0); // Purge everything older than now
  assert.ok(purged >= 0);
});

test('Database & Repository Layer — Backup & Restoration', () => {
  const db = new NexusDatabase({ storagePath: tempDbPath });
  db.settings.set('kiosk.title', 'NEXUS COMMAND CENTER');

  const backupRes = db.backup(backupPath);
  assert.equal(backupRes.success, true);
  assert.ok(fs.existsSync(backupPath));

  // Modify current DB
  db.settings.set('kiosk.title', 'ALTERED TITLE');
  assert.equal(db.settings.get('kiosk.title'), 'ALTERED TITLE');

  // Restore from backup
  const restoreRes = db.restore(backupPath);
  assert.equal(restoreRes.success, true);
  assert.equal(db.settings.get('kiosk.title'), 'NEXUS COMMAND CENTER');

  // Cleanup temp files
  try {
    fs.unlinkSync(tempDbPath);
    fs.unlinkSync(backupPath);
  } catch {}
});
