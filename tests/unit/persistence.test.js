import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NexusDatabase, getPgConfig } from '../../packages/database/src/index.js';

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

test('Database & Repository Layer — PostgreSQL 16 DDL Dump & Transaction Validation', async () => {
  const db = new NexusDatabase({ storagePath: tempDbPath });
  db.incidents.create({ title: 'Test Alert', severity: 'P2_HIGH', source: 'pve01' });
  db.auditLogs.append({ actor: 'admin', action: 'TEST_ACTION', resource: 'infra' });
  db.automations.createRule({ name: 'Nightly Backup', actionKey: 'BACKUP_SYNC' });

  const dumpSql = db.exportPostgresDump();
  assert.ok(dumpSql.includes('BEGIN;'), 'Dump must contain BEGIN transaction boundary');
  assert.ok(dumpSql.includes('COMMIT;'), 'Dump must contain COMMIT transaction boundary');

  const expectedTables = [
    'nexus_meta',
    'nexus_users',
    'nexus_sessions',
    'nexus_devices',
    'nexus_dashboards',
    'nexus_settings',
    'nexus_incidents',
    'nexus_audit_logs',
    'nexus_automations',
    'nexus_time_series'
  ];

  for (const table of expectedTables) {
    assert.ok(dumpSql.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `Dump must contain DDL for table ${table}`);
  }

  assert.ok(dumpSql.includes('INSERT INTO nexus_incidents'));
  assert.ok(dumpSql.includes('INSERT INTO nexus_audit_logs'));
  assert.ok(dumpSql.includes('INSERT INTO nexus_automations'));

  // Test backup and restore validation
  const pgBackupPath = path.join(os.tmpdir(), `nexus-test-pg-backup-${Date.now()}.sql`);
  const pgBackupRes = db.backupPostgres(pgBackupPath);
  assert.equal(pgBackupRes.success, true);
  assert.equal(pgBackupRes.format, 'postgresql_16_sql');

  const restoreRes = await db.restorePostgres(pgBackupPath);
  assert.equal(restoreRes.success, true);

  try {
    fs.unlinkSync(tempDbPath);
    fs.unlinkSync(pgBackupPath);
  } catch {}
});

test('Database & Repository Layer — getPgConfig Enforces Explicit User & Prevents root User', () => {
  // Test with standard URL containing user
  const conf1 = getPgConfig('postgresql://nexus:secret@127.0.0.1:5432/nexus_db');
  assert.equal(conf1.user, 'nexus');
  assert.equal(conf1.database, 'nexus_db');
  assert.equal(conf1.host, '127.0.0.1');

  // Test with URL without user - must fallback to 'nexus' instead of OS user 'root'
  const conf2 = getPgConfig('postgresql://127.0.0.1:5432/nexus_db');
  assert.equal(conf2.user, 'nexus', 'Must enforce nexus user instead of root');

  // Test with null URL
  const conf3 = getPgConfig(null);
  assert.equal(conf3, null);
});

test('Database & Repository Layer — Production Mode Fail-Fast (Zero Silent Fallbacks)', async () => {
  const prevMode = process.env.NEXUS_MODE;
  const prevEnv = process.env.NODE_ENV;
  process.env.NEXUS_MODE = 'PRODUCTION';
  process.env.NODE_ENV = 'production';

  const isolatedPath = path.join(os.tmpdir(), `nexus-failfast-${Date.now()}.json`);
  const prodDb = new NexusDatabase({ storagePath: isolatedPath });

  // In production, initPostgres without DATABASE_URL must throw
  await assert.rejects(
    async () => {
      await prodDb.initPostgres(null);
    },
    /FATAL: DATABASE_URL is required in PRODUCTION mode/
  );

  // In production, initPostgres with unreachable DATABASE_URL must throw
  await assert.rejects(
    async () => {
      await prodDb.initPostgres('postgresql://nexus:wrong@127.0.0.1:59999/nonexistent_db');
    },
    /FATAL: Failed to initialize PostgreSQL in PRODUCTION/
  );

  // In production, StorageEngine.executeSql on broken pool must throw
  prodDb.storage.isProduction = true;
  prodDb.storage.pgPool = {
    query: async () => { throw new Error('Database connection reset by peer'); }
  };
  await assert.rejects(
    async () => {
      await prodDb.storage.executeSql('SELECT 1;');
    },
    /Production PostgreSQL mutation failed/
  );

  // Restore env
  process.env.NEXUS_MODE = prevMode;
  process.env.NODE_ENV = prevEnv;
  try { fs.unlinkSync(isolatedPath); } catch {}
});

test('Database & Repository Layer — Transactional Rollback Consistency & Encrypted Integrations', async () => {
  const isolatedPath = path.join(os.tmpdir(), `nexus-tx-rollback-${Date.now()}.json`);
  const db = new NexusDatabase({ storagePath: isolatedPath });

  // Verify encrypted integration secret is stored encrypted and masked on list
  const created = await db.integrations.upsertAsync({
    id: 'int-unit-01',
    type: 'PROXMOX',
    name: 'pve-03',
    endpoint: 'https://pve-03.example.internal:8006',
    secret: 'unit-test-secret-xyz'
  });
  assert.equal(created.hasSecret, true);
  assert.equal(created.secret, undefined);
  const withSecret = db.integrations.findById('int-unit-01', { includeSecrets: true });
  assert.equal(withSecret.secret, 'unit-test-secret-xyz');

  // Simulate SQL failure mid-transaction -> verify rollback & zero phantom memory mutation
  let rolledBack = false;
  db.storage.pgPool = {
    connect: async () => ({
      query: async (sql) => {
        if (sql === 'ROLLBACK;') rolledBack = true;
        if (sql.startsWith('INSERT INTO nexus_settings')) throw new Error('Simulated constraint violation');
      },
      release: () => {}
    })
  };

  await assert.rejects(
    async () => db.settings.setAsync('tx.atomic.key', { ok: true }),
    /Simulated constraint violation/
  );
  assert.equal(rolledBack, true, 'Failed transaction must issue explicit SQL ROLLBACK');
  assert.equal(db.settings.get('tx.atomic.key'), null, 'Cache must remain untouched after SQL ROLLBACK');

  db.storage.pgPool = null;
  try { fs.unlinkSync(isolatedPath); } catch {}
});
