/**
 * NEXUS — Enterprise Persistence & Repository Layer
 * Supports atomic file-backed JSON store, SQLite/PostgreSQL schema compliance,
 * audit logging, time-series retention, migrations, and automated backups.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import net from 'node:net';
import pg from 'pg';
import { encryptSecret, decryptSecret, maskSecret } from '../../security/src/index.js';

const { Pool, Client } = pg;

// Ensure pg never defaults to OS user 'root' on Linux runners
if (!process.env.PGUSER && (process.env.USER === 'root' || !process.env.USER)) {
  process.env.PGUSER = 'nexus';
}

export function getPgConfig(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) return null;
  try {
    const parsed = new URL(databaseUrl);
    const user = parsed.username || process.env.PGUSER || 'nexus';
    const password = parsed.password || process.env.PGPASSWORD;
    const host = parsed.hostname || '127.0.0.1';
    const port = parseInt(parsed.port || '5432', 10);
    const database = parsed.pathname.replace(/^\//, '') || 'nexus_db';
    return {
      connectionString: databaseUrl,
      user,
      password,
      host,
      port,
      database,
      max: 10,
      idleTimeoutMillis: 1000,
      connectionTimeoutMillis: 5000
    };
  } catch {
    return {
      connectionString: databaseUrl,
      user: process.env.PGUSER || 'nexus',
      max: 10,
      idleTimeoutMillis: 1000,
      connectionTimeoutMillis: 5000
    };
  }
}

export class StorageEngine {
  constructor({ storagePath = null } = {}) {
    const isTest = process.env.NODE_ENV === 'test' || process.env.NEXUS_TEST_MODE === 'true';
    this.storagePath = storagePath || process.env.NEXUS_STORAGE_PATH || (
      isTest
        ? path.resolve(os.tmpdir(), `nexus-test-store-${process.pid}.json`)
        : path.resolve(process.cwd(), 'data', 'nexus-store.json')
    );
    this.pgPool = null;
    this.databaseUrl = null;
    this._pendingWrites = new Set();
    this.isProduction = process.env.NODE_ENV === 'production' || process.env.NEXUS_MODE === 'PRODUCTION';
    // In PRODUCTION with DATABASE_URL configured, PostgreSQL is the sole operational source of truth from boot;
    // never load or write residual operational JSON files.
    const skipJsonBoot = this.isProduction && Boolean(process.env.DATABASE_URL) && process.env.NODE_ENV !== 'test';
    this.postgresPrimary = skipJsonBoot;
    this.data = this._initSchema();

    if (!skipJsonBoot) {
      this.ensureDirectory();
      this.load();
    }
  }

  executeSql(sql, params = []) {
    if (!this.pgPool) {
      if (this.isProduction && this.postgresPrimary) {
        return Promise.reject(new Error('[NexusDatabase] FATAL: PostgreSQL pool unavailable in PRODUCTION — mutation rejected'));
      }
      return Promise.resolve(null);
    }
    const p = this.pgPool.query(sql, params).catch(err => {
      if (this.isProduction) {
        console.error(`[NexusDatabase] FATAL: PostgreSQL mutation failed in PRODUCTION: ${err.message}`);
        throw new Error(`[NexusDatabase] Production PostgreSQL mutation failed: ${err.message}`);
      }
      console.warn(`[NexusDatabase] Asynchronous SQL warning: ${err.message}`);
      return null;
    });
    this._pendingWrites.add(p);
    p.then(() => this._pendingWrites.delete(p), () => this._pendingWrites.delete(p));
    return p;
  }

  async runTransaction(fn) {
    if (!this.pgPool) {
      throw new Error('[NexusDatabase] FATAL: Cannot start PostgreSQL transaction — database pool not connected');
    }
    const client = await this.pgPool.connect();
    try {
      await client.query('BEGIN;');
      const result = await fn(client);
      await client.query('COMMIT;');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK;'); } catch {}
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Transactional write-through primitive:
   * Commits SQL to PostgreSQL BEFORE updating the in-memory read cache.
   * On SQL error, rolls back transaction and leaves cache untouched.
   */
  async commitMutation({ sql, params = [], queries = null, applyMemory }) {
    if (this.pgPool) {
      await this.runTransaction(async (client) => {
        if (Array.isArray(queries) && queries.length > 0) {
          for (const q of queries) {
            await client.query(q.sql, q.params || []);
          }
        } else if (sql) {
          await client.query(sql, params);
        }
      });
      const result = applyMemory ? applyMemory() : null;
      if (!this.isProduction) {
        this.save();
      }
      return result;
    }

    if (this.isProduction && this.postgresPrimary) {
      throw new Error('[NexusDatabase] FATAL: PostgreSQL unavailable in PRODUCTION — mutation rejected without memory update');
    }

    const result = applyMemory ? applyMemory() : null;
    this.save();
    return result;
  }

  async waitForPendingWrites() {
    if (this._pendingWrites.size === 0) return;
    await Promise.allSettled(Array.from(this._pendingWrites));
  }

  ensureDirectory() {
    const dir = path.dirname(this.storagePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  _initSchema() {
    return {
      _meta: {
        version: '1.2.0',
        migrations: [],
        lastBackupAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      users: [],
      sessions: [],
      devices: [],
      agents: [],
      integrations: [],
      dashboards: [],
      incidents: [],
      automations: [],
      auditLogs: [],
      timeSeries: [],
      settings: {},
      kanbanBoards: [],
      kanbanCards: [],
      aiEvents: [],
      controlCommands: [],
      gamingSessions: []
    };
  }

  load() {
    try {
      if (fs.existsSync(this.storagePath)) {
        const raw = fs.readFileSync(this.storagePath, 'utf8');
        const parsed = JSON.parse(raw);
        this.data = { ...this._initSchema(), ...parsed };
      } else {
        this.save();
      }
    } catch (err) {
      console.warn(`[NexusDatabase] Warning reading storage file (${err.message}), reinitializing safely.`);
      this.data = this._initSchema();
      this.save();
    }
  }

  save() {
    // In PRODUCTION with PostgreSQL active, never write residual operational JSON files
    if (this.isProduction && this.postgresPrimary) {
      this.data._meta.updatedAt = new Date().toISOString();
      return;
    }
    this.ensureDirectory();
    this.data._meta.updatedAt = new Date().toISOString();
    const tempPath = `${this.storagePath}.tmp.${Date.now()}`;
    const payload = JSON.stringify(this.data, null, 2);
    fs.writeFileSync(tempPath, payload, 'utf8');
    fs.renameSync(tempPath, this.storagePath);
  }

  backup(destinationPath) {
    this.ensureDirectory();
    const destDir = path.dirname(destinationPath);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    fs.copyFileSync(this.storagePath, destinationPath);
    this.data._meta.lastBackupAt = new Date().toISOString();
    this.save();
    return { success: true, backupPath: destinationPath, timestamp: this.data._meta.lastBackupAt };
  }

  restore(sourcePath) {
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Backup source path does not exist: ${sourcePath}`);
    }
    const raw = fs.readFileSync(sourcePath, 'utf8');
    const parsed = JSON.parse(raw);
    this.data = { ...this._initSchema(), ...parsed };
    this.save();
    return { success: true, restoredAt: new Date().toISOString() };
  }

  runMigrations() {
    const applied = this.data._meta.migrations || [];
    const migrations = [
      {
        id: '001_init_nexus_schema',
        execute: (data) => {
          data.users = data.users || [];
          data.sessions = data.sessions || [];
          data.devices = data.devices || [];
          data.incidents = data.incidents || [];
        }
      },
      {
        id: '002_add_agents_and_audit',
        execute: (data) => {
          data.agents = data.agents || [];
          data.auditLogs = data.auditLogs || [];
          data.dashboards = data.dashboards || [];
        }
      },
      {
        id: '003_timeseries_and_automations',
        execute: (data) => {
          data.timeSeries = data.timeSeries || [];
          data.automations = data.automations || [];
          data.settings = data.settings || {};
        }
      }
    ];

    let count = 0;
    for (const m of migrations) {
      if (!applied.includes(m.id)) {
        m.execute(this.data);
        applied.push(m.id);
        count++;
      }
    }
    this.data._meta.migrations = applied;
    if (count > 0) this.save();
    return { count, applied };
  }
}

// -------------------------------------------------------------
// Repositories
// -------------------------------------------------------------

export class UserRepository {
  constructor(storage) { this.storage = storage; }

  list() {
    return this.storage.data.users.map(({ passwordHash, ...u }) => u);
  }

  findById(id) {
    return this.storage.data.users.find(u => u.id === id) || null;
  }

  findByUsername(username) {
    return this.storage.data.users.find(u => u.username.toLowerCase() === username.toLowerCase()) || null;
  }

  create(user) {
    const existing = this.findByUsername(user.username);
    if (existing) {
      const updated = this.update(existing.id, {
        email: user.email !== undefined ? user.email : existing.email,
        passwordHash: user.passwordHash !== undefined ? user.passwordHash : existing.passwordHash,
        role: user.role !== undefined ? user.role : existing.role,
        kioskPin: user.kioskPin !== undefined ? user.kioskPin : existing.kioskPin,
        isActive: user.isActive !== undefined ? user.isActive : existing.isActive
      });
      this.storage.executeSql(
        'INSERT INTO nexus_users (id, username, email, password_hash, role, kiosk_pin, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (username) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, kiosk_pin = EXCLUDED.kiosk_pin;',
        [existing.id, existing.username, user.email || existing.email, user.passwordHash || existing.passwordHash, user.role || existing.role, user.kioskPin || existing.kioskPin, existing.createdAt || new Date().toISOString()]
      );
      return updated;
    }

    const record = {
      id: user.id || `usr-${crypto.randomUUID().substring(0, 8)}`,
      username: user.username,
      email: user.email || null,
      passwordHash: user.passwordHash,
      role: user.role || 'VIEWER',
      isActive: user.isActive !== undefined ? user.isActive : true,
      kioskPin: user.kioskPin || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.storage.data.users.push(record);
    this.storage.save();
    this.storage.executeSql(
      'INSERT INTO nexus_users (id, username, email, password_hash, role, kiosk_pin, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (username) DO UPDATE SET id = EXCLUDED.id, email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, kiosk_pin = EXCLUDED.kiosk_pin;',
      [record.id, record.username, record.email, record.passwordHash, record.role, record.kioskPin, record.createdAt]
    );
    const { passwordHash, ...safe } = record;
    return safe;
  }

  update(id, updates) {
    const idx = this.storage.data.users.findIndex(u => u.id === id);
    if (idx === -1) return null;
    this.storage.data.users[idx] = {
      ...this.storage.data.users[idx],
      ...updates,
      updatedAt: new Date().toISOString()
    };
    this.storage.save();
    const u = this.storage.data.users[idx];
    this.storage.executeSql(
      'UPDATE nexus_users SET username = $1, email = $2, password_hash = $3, role = $4, kiosk_pin = $5 WHERE id = $6;',
      [u.username, u.email, u.passwordHash, u.role, u.kioskPin, id]
    );
    const { passwordHash, ...safe } = this.storage.data.users[idx];
    return safe;
  }

  delete(id) {
    const idx = this.storage.data.users.findIndex(u => u.id === id);
    if (idx === -1) return false;
    this.storage.data.users.splice(idx, 1);
    this.storage.save();
    this.storage.executeSql('DELETE FROM nexus_users WHERE id = $1;', [id]);
    return true;
  }

  async createAsync(user) {
    const existing = this.findByUsername(user.username);
    const now = new Date().toISOString();
    if (existing) {
      const merged = {
        ...existing,
        email: user.email !== undefined ? user.email : existing.email,
        passwordHash: user.passwordHash !== undefined ? user.passwordHash : existing.passwordHash,
        role: user.role !== undefined ? user.role : existing.role,
        kioskPin: user.kioskPin !== undefined ? user.kioskPin : existing.kioskPin,
        isActive: user.isActive !== undefined ? user.isActive : existing.isActive,
        updatedAt: now
      };
      return this.storage.commitMutation({
        sql: 'INSERT INTO nexus_users (id, username, email, password_hash, role, kiosk_pin, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (username) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, kiosk_pin = EXCLUDED.kiosk_pin;',
        params: [merged.id, merged.username, merged.email, merged.passwordHash, merged.role, merged.kioskPin, merged.createdAt || now],
        applyMemory: () => {
          const idx = this.storage.data.users.findIndex(u => u.id === existing.id);
          if (idx !== -1) this.storage.data.users[idx] = merged;
          const { passwordHash, ...safe } = merged;
          return safe;
        }
      });
    }

    const record = {
      id: user.id || `usr-${crypto.randomUUID().substring(0, 8)}`,
      username: user.username,
      email: user.email || null,
      passwordHash: user.passwordHash,
      role: user.role || 'VIEWER',
      isActive: user.isActive !== undefined ? user.isActive : true,
      kioskPin: user.kioskPin || null,
      createdAt: now,
      updatedAt: now
    };
    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_users (id, username, email, password_hash, role, kiosk_pin, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (username) DO UPDATE SET id = EXCLUDED.id, email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, kiosk_pin = EXCLUDED.kiosk_pin;',
      params: [record.id, record.username, record.email, record.passwordHash, record.role, record.kioskPin, record.createdAt],
      applyMemory: () => {
        this.storage.data.users.push(record);
        const { passwordHash, ...safe } = record;
        return safe;
      }
    });
  }

  async deleteAsync(id) {
    const idx = this.storage.data.users.findIndex(u => u.id === id);
    if (idx === -1) return false;
    return this.storage.commitMutation({
      sql: 'DELETE FROM nexus_users WHERE id = $1;',
      params: [id],
      applyMemory: () => {
        const curIdx = this.storage.data.users.findIndex(u => u.id === id);
        if (curIdx !== -1) this.storage.data.users.splice(curIdx, 1);
        return true;
      }
    });
  }
}

export class SessionRepository {
  constructor(storage) { this.storage = storage; }

  create({ userId, token = null, tokenHash = null, deviceInfo, ipAddress, ttlHours = 24, username = null, role = null }) {
    const computedHash = tokenHash || (token ? crypto.createHash('sha256').update(token).digest('hex') : null);
    const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();
    let resolvedUsername = username;
    let resolvedRole = role;
    if ((!resolvedUsername || !resolvedRole) && userId && this.storage.data.users) {
      const u = this.storage.data.users.find(user => user.id === userId);
      if (u) {
        resolvedUsername = resolvedUsername || u.username;
        resolvedRole = resolvedRole || u.role;
      }
    }
    const session = {
      id: `ses-${crypto.randomUUID().substring(0, 8)}`,
      userId,
      username: resolvedUsername || 'anonymous',
      role: resolvedRole || 'VIEWER',
      tokenHash: computedHash,
      deviceInfo: deviceInfo || 'unknown',
      ipAddress: ipAddress || '127.0.0.1',
      expiresAt,
      createdAt: new Date().toISOString(),
      revokedAt: null
    };
    this.storage.data.sessions.push(session);
    this.storage.save();
    this.storage.executeSql(
      'INSERT INTO nexus_sessions (id, token_hash, user_id, username, role, created_at, revoked_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO UPDATE SET revoked_at = EXCLUDED.revoked_at;',
      [session.id, session.tokenHash, session.userId, session.username, session.role, session.createdAt, session.revokedAt]
    );
    return session;
  }

  findByTokenHash(tokenHash) {
    if (!tokenHash) return null;
    const session = this.storage.data.sessions.find(s => s.tokenHash === tokenHash);
    if (!session) return null;
    if (session.revokedAt || new Date(session.expiresAt).getTime() < Date.now()) {
      return null;
    }
    return session;
  }

  revoke(identifier) {
    const session = this.storage.data.sessions.find(s => s.tokenHash === identifier || s.id === identifier);
    if (session && !session.revokedAt) {
      session.revokedAt = new Date().toISOString();
      this.storage.save();
      this.storage.executeSql(
        'UPDATE nexus_sessions SET revoked_at = $1 WHERE token_hash = $2 OR id = $2;',
        [session.revokedAt, identifier]
      );
      return true;
    }
    return false;
  }

  revokeAllForUser(userId) {
    const now = new Date().toISOString();
    let modified = false;
    for (const s of this.storage.data.sessions) {
      if (s.userId === userId && !s.revokedAt) {
        s.revokedAt = now;
        modified = true;
      }
    }
    if (modified) {
      this.storage.save();
      this.storage.executeSql(
        'UPDATE nexus_sessions SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL;',
        [now, userId]
      );
    }
  }

  purgeExpired() {
    const now = Date.now();
    this.storage.data.sessions = this.storage.data.sessions.filter(s => !s.revokedAt && new Date(s.expiresAt).getTime() >= now);
    this.storage.save();
  }

  async createAsync({ userId, token = null, tokenHash = null, deviceInfo, ipAddress, ttlHours = 24, username = null, role = null }) {
    const computedHash = tokenHash || (token ? crypto.createHash('sha256').update(token).digest('hex') : null);
    const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();
    let resolvedUsername = username;
    let resolvedRole = role;
    if ((!resolvedUsername || !resolvedRole) && userId && this.storage.data.users) {
      const u = this.storage.data.users.find(user => user.id === userId);
      if (u) {
        resolvedUsername = resolvedUsername || u.username;
        resolvedRole = resolvedRole || u.role;
      }
    }
    const session = {
      id: `ses-${crypto.randomUUID().substring(0, 8)}`,
      userId,
      username: resolvedUsername || 'anonymous',
      role: resolvedRole || 'VIEWER',
      tokenHash: computedHash,
      deviceInfo: deviceInfo || 'unknown',
      ipAddress: ipAddress || '127.0.0.1',
      expiresAt,
      createdAt: new Date().toISOString(),
      revokedAt: null
    };
    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_sessions (id, token_hash, user_id, username, role, device_info, ip_address, expires_at, created_at, revoked_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (id) DO UPDATE SET revoked_at = EXCLUDED.revoked_at;',
      params: [session.id, session.tokenHash, session.userId, session.username, session.role, session.deviceInfo, session.ipAddress, session.expiresAt, session.createdAt, session.revokedAt],
      applyMemory: () => {
        this.storage.data.sessions.push(session);
        return session;
      }
    });
  }

  async revokeAsync(identifier) {
    const session = this.storage.data.sessions.find(s => s.tokenHash === identifier || s.id === identifier);
    const revokedAt = new Date().toISOString();
    return this.storage.commitMutation({
      sql: 'UPDATE nexus_sessions SET revoked_at = $1 WHERE token_hash = $2 OR id = $2;',
      params: [revokedAt, identifier],
      applyMemory: () => {
        if (session && !session.revokedAt) {
          session.revokedAt = revokedAt;
          return true;
        }
        return Boolean(session);
      }
    });
  }
}

export class DeviceRepository {
  constructor(storage) { this.storage = storage; }

  getEffectiveStatus(device, timeoutMs = 60000) {
    if (!device) return 'OFFLINE';
    if (device.status === 'REVOKED') return 'REVOKED';
    if (device.status === 'PENDING' && !device.lastHeartbeatAt) return 'PENDING';
    const lastTimestamp = device.lastHeartbeatAt
      ? new Date(device.lastHeartbeatAt).getTime()
      : (device.lastSeenAt ? new Date(device.lastSeenAt).getTime() : 0);
    if (!lastTimestamp || isNaN(lastTimestamp)) return 'OFFLINE';
    return (Date.now() - lastTimestamp < timeoutMs) ? 'ONLINE' : 'OFFLINE';
  }

  sanitize(device) {
    if (!device) return null;
    const sanitized = { ...device };
    sanitized.status = this.getEffectiveStatus(sanitized);
    delete sanitized.apiKey;
    delete sanitized.secretKey;
    delete sanitized.pairingCode;
    delete sanitized.pairing_code;
    delete sanitized.token;
    delete sanitized.password;
    delete sanitized.passwordHash;
    return sanitized;
  }

  list({ sanitize = true } = {}) {
    return this.storage.data.devices.map(d => {
      const copy = { ...d, status: this.getEffectiveStatus(d) };
      return sanitize ? this.sanitize(copy) : copy;
    });
  }

  findById(id) {
    return this.storage.data.devices.find(d => d.id === id) || null;
  }

  findByFingerprint(fingerprint) {
    return this.storage.data.devices.find(d => d.fingerprint === fingerprint || d.id === fingerprint) || null;
  }

  findByApiKey(apiKey) {
    if (!apiKey) return null;
    return this.storage.data.devices.find(d => d.apiKey === apiKey) || null;
  }

  _syncDeviceToSql(device) {
    if (!device) return;
    this.storage.executeSql(
      'INSERT INTO nexus_devices (id, fingerprint, device_name, platform, status, api_key, last_metrics, last_heartbeat_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO UPDATE SET device_name = EXCLUDED.device_name, platform = EXCLUDED.platform, status = EXCLUDED.status, api_key = EXCLUDED.api_key, last_metrics = EXCLUDED.last_metrics, last_heartbeat_at = EXCLUDED.last_heartbeat_at;',
      [
        device.id,
        device.fingerprint || device.id,
        device.name || device.deviceName || 'Device',
        device.platform || 'unknown',
        device.status || 'PENDING',
        device.apiKey || null,
        JSON.stringify(device.lastMetrics || {}),
        device.lastHeartbeatAt || device.lastSeenAt || new Date().toISOString(),
        device.createdAt || new Date().toISOString()
      ]
    );
  }

  upsert(deviceData) {
    const fp = deviceData.fingerprint || deviceData.id;
    let device = this.findByFingerprint(fp);
    if (device) {
      Object.assign(device, deviceData, { updatedAt: new Date().toISOString() });
      this.storage.save();
      this._syncDeviceToSql(device);
      return device;
    }
    return this.register(deviceData);
  }

  register({ id = null, name, fingerprint = null, deviceType, ipAddress, macAddress, apiKey = null, platform = null, arch = null, status = 'PENDING', ...rest }) {
    const fp = fingerprint || id || `dev-${crypto.randomUUID().substring(0, 8)}`;
    let device = this.findByFingerprint(fp);
    if (device) {
      Object.assign(device, rest);
      device.name = name || device.name;
      device.ipAddress = ipAddress || device.ipAddress;
      if (apiKey) device.apiKey = apiKey;
      if (platform) device.platform = platform;
      if (arch) device.arch = arch;
      device.status = status || device.status;
      device.lastSeenAt = new Date().toISOString();
      device.updatedAt = new Date().toISOString();
    } else {
      device = {
        id: id || `dev-${crypto.randomUUID().substring(0, 8)}`,
        name: name || fp,
        fingerprint: fp,
        deviceType: deviceType || 'DESKTOP', // IPAD, DESKTOP_WIN, DESKTOP_MAC, SERVER_LINUX
        platform: platform || 'unknown',
        arch: arch || 'unknown',
        apiKey: apiKey || null,
        ipAddress: ipAddress || null,
        macAddress: macAddress || null,
        status: status || 'PENDING',
        isPaired: Boolean(apiKey),
        pairingCode: crypto.randomInt(100000, 999999).toString(),
        lastSeenAt: new Date().toISOString(),
        lastHeartbeatAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...rest
      };
      this.storage.data.devices.push(device);
    }
    this.storage.save();
    this._syncDeviceToSql(device);
    return device;
  }

  pair(fingerprint, pairingCode) {
    const device = this.findByFingerprint(fingerprint);
    if (!device) return { success: false, error: 'Device not found' };
    if (device.pairingCode !== pairingCode) {
      return { success: false, error: 'Invalid pairing code' };
    }
    device.isPaired = true;
    device.pairingCode = null;
    device.pairedAt = new Date().toISOString();
    device.updatedAt = new Date().toISOString();
    this.storage.save();
    this._syncDeviceToSql(device);
    return { success: true, device: this.sanitize(device) };
  }

  updateHeartbeat(fingerprint) {
    const device = this.findByFingerprint(fingerprint);
    if (device) {
      const nowIso = new Date().toISOString();
      device.lastSeenAt = nowIso;
      device.lastHeartbeatAt = nowIso;
      device.status = 'ONLINE';
      this.storage.save();
      this._syncDeviceToSql(device);
    }
  }

  heartbeat(idOrFingerprint, metrics = null) {
    let device = this.storage.data.devices.find(d => d.id === idOrFingerprint || d.fingerprint === idOrFingerprint);
    if (!device) {
      device = this.register({ name: idOrFingerprint, fingerprint: idOrFingerprint, deviceType: 'DESKTOP' });
    }
    const nowIso = new Date().toISOString();
    device.status = 'ONLINE';
    device.lastSeenAt = nowIso;
    device.lastHeartbeatAt = nowIso;
    if (metrics) device.lastMetrics = metrics;
    this.storage.save();
    this._syncDeviceToSql(device);
    return this.sanitize(device);
  }

  revoke(id) {
    const idx = this.storage.data.devices.findIndex(d => d.id === id);
    if (idx !== -1) {
      this.storage.data.devices.splice(idx, 1);
      this.storage.save();
      this.storage.executeSql('DELETE FROM nexus_devices WHERE id = $1;', [id]);
      return true;
    }
    return false;
  }

  async registerAsync({ id = null, name, fingerprint = null, deviceType, ipAddress, macAddress, apiKey = null, platform = null, arch = null, status = 'PENDING', ...rest }) {
    const fp = fingerprint || id || `dev-${crypto.randomUUID().substring(0, 8)}`;
    const existing = this.findByFingerprint(fp);
    const nowIso = new Date().toISOString();
    const record = existing
      ? {
          ...existing,
          ...rest,
          name: name || existing.name,
          ipAddress: ipAddress || existing.ipAddress,
          apiKey: apiKey || existing.apiKey,
          platform: platform || existing.platform,
          arch: arch || existing.arch,
          status: status || existing.status,
          isPaired: Boolean(apiKey || existing.isPaired),
          lastSeenAt: nowIso,
          updatedAt: nowIso
        }
      : {
          id: id || `dev-${crypto.randomUUID().substring(0, 8)}`,
          name: name || fp,
          fingerprint: fp,
          deviceType: deviceType || 'DESKTOP',
          platform: platform || 'unknown',
          arch: arch || 'unknown',
          apiKey: apiKey || null,
          ipAddress: ipAddress || null,
          macAddress: macAddress || null,
          status: status || 'PENDING',
          isPaired: Boolean(apiKey),
          pairingCode: crypto.randomInt(100000, 999999).toString(),
          lastSeenAt: nowIso,
          lastHeartbeatAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          ...rest
        };

    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_devices (id, fingerprint, device_name, platform, status, api_key, last_metrics, last_heartbeat_at, is_paired, ip_address, arch, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) ON CONFLICT (id) DO UPDATE SET device_name = EXCLUDED.device_name, platform = EXCLUDED.platform, status = EXCLUDED.status, api_key = EXCLUDED.api_key, last_metrics = EXCLUDED.last_metrics, last_heartbeat_at = EXCLUDED.last_heartbeat_at, is_paired = EXCLUDED.is_paired, ip_address = EXCLUDED.ip_address, arch = EXCLUDED.arch;',
      params: [
        record.id,
        record.fingerprint,
        record.name,
        record.platform,
        record.status,
        record.apiKey,
        JSON.stringify(record.lastMetrics || {}),
        record.lastHeartbeatAt || record.lastSeenAt,
        Boolean(record.isPaired),
        record.ipAddress || null,
        record.arch || null,
        record.createdAt
      ],
      applyMemory: () => {
        const idx = this.storage.data.devices.findIndex(d => d.id === record.id || d.fingerprint === record.fingerprint);
        if (idx !== -1) this.storage.data.devices[idx] = record;
        else this.storage.data.devices.push(record);
        return record;
      }
    });
  }

  async heartbeatAsync(idOrFingerprint, metrics = null) {
    let device = this.storage.data.devices.find(d => d.id === idOrFingerprint || d.fingerprint === idOrFingerprint);
    if (!device) {
      device = await this.registerAsync({ id: idOrFingerprint, name: idOrFingerprint, fingerprint: idOrFingerprint, deviceType: 'DESKTOP' });
    }
    const nowIso = new Date().toISOString();
    const updated = {
      ...device,
      status: 'ONLINE',
      lastSeenAt: nowIso,
      lastHeartbeatAt: nowIso,
      lastMetrics: metrics ? metrics : device.lastMetrics
    };
    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_devices (id, fingerprint, device_name, platform, status, api_key, last_metrics, last_heartbeat_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, last_metrics = EXCLUDED.last_metrics, last_heartbeat_at = EXCLUDED.last_heartbeat_at;',
      params: [
        updated.id,
        updated.fingerprint || updated.id,
        updated.name || updated.deviceName || 'Device',
        updated.platform || 'unknown',
        updated.status,
        updated.apiKey || null,
        JSON.stringify(updated.lastMetrics || {}),
        updated.lastHeartbeatAt,
        updated.createdAt || nowIso
      ],
      applyMemory: () => {
        const idx = this.storage.data.devices.findIndex(d => d.id === updated.id);
        if (idx !== -1) this.storage.data.devices[idx] = updated;
        else this.storage.data.devices.push(updated);
        return this.sanitize(updated);
      }
    });
  }

  async revokeAsync(id) {
    return this.storage.commitMutation({
      sql: 'DELETE FROM nexus_devices WHERE id = $1;',
      params: [id],
      applyMemory: () => {
        const idx = this.storage.data.devices.findIndex(d => d.id === id);
        if (idx !== -1) {
          this.storage.data.devices.splice(idx, 1);
          return true;
        }
        return false;
      }
    });
  }
}

export class AgentRepository {
  constructor(storage) { this.storage = storage; }

  list() { return this.storage.data.agents; }

  findById(id) {
    return this.storage.data.agents.find(a => a.id === id) || null;
  }

  register({ id, name, platform, version, capabilities, deviceId }) {
    let agent = this.findById(id);
    if (agent) {
      agent.name = name || agent.name;
      agent.version = version || agent.version;
      agent.capabilities = capabilities || agent.capabilities;
      agent.status = 'ONLINE';
      agent.lastPingAt = new Date().toISOString();
      agent.updatedAt = new Date().toISOString();
    } else {
      agent = {
        id: id || `agent-${crypto.randomUUID().substring(0, 8)}`,
        name,
        platform, // win32, linux, darwin
        version: version || '1.0.0',
        status: 'ONLINE',
        capabilities: capabilities || [],
        deviceId: deviceId || null,
        apiKey: crypto.randomBytes(24).toString('hex'),
        lastPingAt: new Date().toISOString(),
        lastTelemetry: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      this.storage.data.agents.push(agent);
    }
    this.storage.save();
    return agent;
  }

  recordHeartbeat(agentId, telemetry = null) {
    const agent = this.findById(agentId);
    if (!agent) return false;
    agent.status = 'ONLINE';
    agent.lastPingAt = new Date().toISOString();
    if (telemetry) {
      agent.lastTelemetry = telemetry;
    }
    this.storage.save();
    return true;
  }

  revoke(id) {
    const idx = this.storage.data.agents.findIndex(a => a.id === id);
    if (idx !== -1) {
      this.storage.data.agents.splice(idx, 1);
      this.storage.save();
      this.storage.executeSql('DELETE FROM nexus_agents WHERE id = $1;', [id]);
      return true;
    }
    return false;
  }

  async registerAsync({ id, name, platform, version, capabilities, deviceId }) {
    const now = new Date().toISOString();
    const existing = id ? this.findById(id) : null;
    const agent = existing
      ? {
          ...existing,
          name: name || existing.name,
          version: version || existing.version,
          capabilities: capabilities || existing.capabilities,
          status: 'ONLINE',
          lastPingAt: now,
          updatedAt: now
        }
      : {
          id: id || `agent-${crypto.randomUUID().substring(0, 8)}`,
          name,
          platform: platform || 'unknown',
          version: version || '1.0.0',
          status: 'ONLINE',
          capabilities: capabilities || [],
          deviceId: deviceId || null,
          apiKey: crypto.randomBytes(24).toString('hex'),
          lastPingAt: now,
          lastTelemetry: null,
          createdAt: now,
          updatedAt: now
        };

    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_agents (id, name, platform, version, status, capabilities, device_id, api_key, last_ping_at, last_telemetry, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, version = EXCLUDED.version, status = EXCLUDED.status, capabilities = EXCLUDED.capabilities, last_ping_at = EXCLUDED.last_ping_at, updated_at = EXCLUDED.updated_at;',
      params: [agent.id, agent.name, agent.platform, agent.version, agent.status, JSON.stringify(agent.capabilities), agent.deviceId, agent.apiKey, agent.lastPingAt, JSON.stringify(agent.lastTelemetry || {}), agent.createdAt, agent.updatedAt],
      applyMemory: () => {
        const idx = this.storage.data.agents.findIndex(a => a.id === agent.id);
        if (idx !== -1) this.storage.data.agents[idx] = agent;
        else this.storage.data.agents.push(agent);
        return agent;
      }
    });
  }
}

export class IntegrationRepository {
  constructor(storage) { this.storage = storage; }

  _sanitize(rec) {
    if (!rec) return null;
    const { encryptedSecret, ...rest } = rec;
    return {
      ...rest,
      hasSecret: Boolean(encryptedSecret),
      secretPreview: encryptedSecret ? '•••••••• (AES-256-GCM)' : null
    };
  }

  list({ includeSecrets = false } = {}) {
    const items = this.storage.data.integrations || [];
    if (!includeSecrets) return items.map(r => this._sanitize(r));
    return items.map(r => this._decryptRecord(r));
  }

  findById(id, { includeSecrets = false } = {}) {
    const rec = (this.storage.data.integrations || []).find(i => i.id === id) || null;
    if (!rec) return null;
    return includeSecrets ? this._decryptRecord(rec) : this._sanitize(rec);
  }

  _decryptRecord(rec) {
    if (!rec) return null;
    let decryptedSecret = null;
    if (rec.encryptedSecret && rec.encryptedSecret.encryptedData) {
      try {
        decryptedSecret = decryptSecret(
          rec.encryptedSecret.encryptedData,
          rec.encryptedSecret.iv,
          rec.encryptedSecret.authTag
        );
      } catch {
        decryptedSecret = null;
      }
    }
    return {
      ...this._sanitize(rec),
      secret: decryptedSecret
    };
  }

  async upsertAsync({ id, type, name, enabled = true, endpoint = null, config = {}, secret = undefined, pollIntervalSec = 30 }) {
    const now = new Date().toISOString();
    const existing = (this.storage.data.integrations || []).find(i => i.id === id);
    let encryptedSecret = existing?.encryptedSecret || null;
    if (typeof secret === 'string' && secret.length > 0) {
      encryptedSecret = encryptSecret(secret);
    } else if (secret === null) {
      encryptedSecret = null;
    }

    const record = {
      id: id || `int-${crypto.randomUUID().substring(0, 8)}`,
      type: type || existing?.type || 'CUSTOM',
      name: name || existing?.name || 'Integration',
      enabled: enabled !== undefined ? Boolean(enabled) : (existing?.enabled ?? true),
      endpoint: endpoint !== undefined ? endpoint : (existing?.endpoint || null),
      config: { ...(existing?.config || {}), ...(config || {}) },
      encryptedSecret,
      pollIntervalSec: Number(pollIntervalSec || existing?.pollIntervalSec || 30),
      lastTestedAt: existing?.lastTestedAt || null,
      lastStatus: existing?.lastStatus || 'UNCONFIGURED',
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };

    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_integrations (id, type, name, enabled, endpoint, config, encrypted_secret, poll_interval_sec, last_tested_at, last_status, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO UPDATE SET type = EXCLUDED.type, name = EXCLUDED.name, enabled = EXCLUDED.enabled, endpoint = EXCLUDED.endpoint, config = EXCLUDED.config, encrypted_secret = EXCLUDED.encrypted_secret, poll_interval_sec = EXCLUDED.poll_interval_sec, updated_at = EXCLUDED.updated_at;',
      params: [
        record.id, record.type, record.name, record.enabled, record.endpoint,
        JSON.stringify(record.config), record.encryptedSecret ? JSON.stringify(record.encryptedSecret) : null,
        record.pollIntervalSec, record.lastTestedAt, record.lastStatus, record.createdAt, record.updatedAt
      ],
      applyMemory: () => {
        if (!Array.isArray(this.storage.data.integrations)) this.storage.data.integrations = [];
        const idx = this.storage.data.integrations.findIndex(i => i.id === record.id);
        if (idx !== -1) this.storage.data.integrations[idx] = record;
        else this.storage.data.integrations.push(record);
        return this._sanitize(record);
      }
    });
  }

  async deleteAsync(id) {
    return this.storage.commitMutation({
      sql: 'DELETE FROM nexus_integrations WHERE id = $1;',
      params: [id],
      applyMemory: () => {
        const idx = (this.storage.data.integrations || []).findIndex(i => i.id === id);
        if (idx !== -1) {
          this.storage.data.integrations.splice(idx, 1);
          return true;
        }
        return false;
      }
    });
  }

  async recordTestResultAsync(id, status, diagnostic = null) {
    const now = new Date().toISOString();
    const existing = (this.storage.data.integrations || []).find(i => i.id === id);
    const nextConfig = { ...(existing?.config || {}) };

    if (diagnostic && typeof diagnostic === 'object') {
      const safeDiag = {
        timestamp: now,
        status,
        latencyMs: diagnostic.latencyMs ?? null,
        httpCode: diagnostic.httpCode ?? null,
        authVerified: diagnostic.authVerified ?? null,
        readOnlyVerified: diagnostic.readOnlyVerified ?? null,
        tlsVerified: diagnostic.tlsVerified ?? null,
        details: diagnostic.details ? String(diagnostic.details).slice(0, 240) : null,
        error: diagnostic.error ? String(diagnostic.error).slice(0, 240) : null
      };
      nextConfig.lastDiagnostic = safeDiag;
      if (!diagnostic.success) {
        const prevHistory = Array.isArray(nextConfig.failureHistory) ? nextConfig.failureHistory : [];
        nextConfig.failureHistory = [safeDiag, ...prevHistory].slice(0, 10);
      }
    }

    return this.storage.commitMutation({
      sql: 'UPDATE nexus_integrations SET last_tested_at = $1, last_status = $2, config = $3, updated_at = $1 WHERE id = $4;',
      params: [now, status, JSON.stringify(nextConfig), id],
      applyMemory: () => {
        const rec = (this.storage.data.integrations || []).find(i => i.id === id);
        if (rec) {
          rec.lastTestedAt = now;
          rec.lastStatus = status;
          rec.config = nextConfig;
          rec.updatedAt = now;
          return this._sanitize(rec);
        }
        return null;
      }
    });
  }
}

export class IncidentRepository {
  constructor(storage) { this.storage = storage; }

  list() { return this.storage.data.incidents; }

  findById(id) {
    return this.storage.data.incidents.find(i => i.id === id) || null;
  }

  findActive() {
    return this.storage.data.incidents.filter(i => i.status !== 'RESOLVED');
  }

  create({ id, title, description, severity, source }) {
    const inc = {
      id: id || `inc-${Date.now()}`,
      title,
      description,
      severity: severity || 'P3_MEDIUM',
      source: source || 'system',
      status: 'OPEN',
      acknowledgedBy: null,
      acknowledgedAt: null,
      resolvedBy: null,
      resolvedAt: null,
      resolutionNotes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.storage.data.incidents.unshift(inc);
    this.storage.save();
    this.storage.executeSql(
      'INSERT INTO nexus_incidents (id, title, description, severity, source, status, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description, severity = EXCLUDED.severity, source = EXCLUDED.source, status = EXCLUDED.status, updated_at = EXCLUDED.updated_at;',
      [inc.id, inc.title, inc.description, inc.severity, inc.source, inc.status, inc.createdAt, inc.updatedAt]
    );
    return inc;
  }

  acknowledge(id, actor) {
    const inc = this.storage.data.incidents.find(i => i.id === id);
    if (!inc) return null;
    inc.status = 'ACKNOWLEDGED';
    inc.acknowledgedBy = actor;
    inc.acknowledgedAt = new Date().toISOString();
    inc.updatedAt = new Date().toISOString();
    this.storage.save();
    this.storage.executeSql(
      'UPDATE nexus_incidents SET status = $1, acknowledged_by = $2, acknowledged_at = $3, updated_at = $4 WHERE id = $5;',
      [inc.status, inc.acknowledgedBy, inc.acknowledgedAt, inc.updatedAt, id]
    );
    return inc;
  }

  resolve(id, actor, notes = null) {
    const inc = this.storage.data.incidents.find(i => i.id === id);
    if (!inc) return null;
    inc.status = 'RESOLVED';
    inc.resolvedBy = actor;
    inc.resolvedAt = new Date().toISOString();
    inc.resolutionNotes = notes;
    inc.updatedAt = new Date().toISOString();
    this.storage.save();
    this.storage.executeSql(
      'UPDATE nexus_incidents SET status = $1, resolved_by = $2, resolved_at = $3, resolution_notes = $4, updated_at = $5 WHERE id = $6;',
      [inc.status, inc.resolvedBy, inc.resolvedAt, inc.resolutionNotes, inc.updatedAt, id]
    );
    return inc;
  }

  async createAsync({ id, title, description, severity, source }) {
    const now = new Date().toISOString();
    const inc = {
      id: id || `inc-${Date.now()}-${crypto.randomUUID().substring(0, 4)}`,
      title,
      description: description || '',
      severity: severity || 'P3_MEDIUM',
      source: source || 'system',
      status: 'OPEN',
      acknowledgedBy: null,
      acknowledgedAt: null,
      resolvedBy: null,
      resolvedAt: null,
      resolutionNotes: null,
      createdAt: now,
      updatedAt: now
    };
    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_incidents (id, title, description, severity, source, status, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description, severity = EXCLUDED.severity, source = EXCLUDED.source, status = EXCLUDED.status, updated_at = EXCLUDED.updated_at;',
      params: [inc.id, inc.title, inc.description, inc.severity, inc.source, inc.status, inc.createdAt, inc.updatedAt],
      applyMemory: () => {
        this.storage.data.incidents.unshift(inc);
        return inc;
      }
    });
  }

  async acknowledgeAsync(id, actor) {
    const inc = this.storage.data.incidents.find(i => i.id === id);
    if (!inc) return null;
    const now = new Date().toISOString();
    return this.storage.commitMutation({
      sql: 'UPDATE nexus_incidents SET status = $1, acknowledged_by = $2, acknowledged_at = $3, updated_at = $4 WHERE id = $5;',
      params: ['ACKNOWLEDGED', actor, now, now, id],
      applyMemory: () => {
        inc.status = 'ACKNOWLEDGED';
        inc.acknowledgedBy = actor;
        inc.acknowledgedAt = now;
        inc.updatedAt = now;
        return inc;
      }
    });
  }

  async resolveAsync(id, actor, notes = null) {
    const inc = this.storage.data.incidents.find(i => i.id === id);
    if (!inc) return null;
    const now = new Date().toISOString();
    return this.storage.commitMutation({
      sql: 'UPDATE nexus_incidents SET status = $1, resolved_by = $2, resolved_at = $3, resolution_notes = $4, updated_at = $5 WHERE id = $6;',
      params: ['RESOLVED', actor, now, notes, now, id],
      applyMemory: () => {
        inc.status = 'RESOLVED';
        inc.resolvedBy = actor;
        inc.resolvedAt = now;
        inc.resolutionNotes = notes;
        inc.updatedAt = now;
        return inc;
      }
    });
  }
}

export class AutomationRepository {
  constructor(storage) { this.storage = storage; }

  getRules() { return this.storage.data.automations; }

  createRule(rule) {
    const record = {
      id: rule.id || `rule-${crypto.randomUUID().substring(0, 8)}`,
      name: rule.name,
      isEnabled: rule.isEnabled !== undefined ? rule.isEnabled : true,
      trigger: rule.trigger,
      condition: rule.condition || null,
      actionKey: rule.actionKey,
      actionParams: rule.actionParams || {},
      executionCount: 0,
      lastExecutedAt: null,
      createdAt: new Date().toISOString()
    };
    this.storage.data.automations.push(record);
    this.storage.save();
    this.storage.executeSql(
      'INSERT INTO nexus_automations (id, name, is_enabled, trigger, condition, action_key, action_params, execution_count, last_executed_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, is_enabled = EXCLUDED.is_enabled, trigger = EXCLUDED.trigger, condition = EXCLUDED.condition, action_key = EXCLUDED.action_key, action_params = EXCLUDED.action_params;',
      [record.id, record.name, record.isEnabled, JSON.stringify(record.trigger || {}), JSON.stringify(record.condition || {}), record.actionKey, JSON.stringify(record.actionParams || {}), record.executionCount, record.lastExecutedAt, record.createdAt]
    );
    return record;
  }

  toggleRule(id, isEnabled) {
    const rule = this.storage.data.automations.find(r => r.id === id);
    if (!rule) return null;
    rule.isEnabled = isEnabled;
    this.storage.save();
    this.storage.executeSql('UPDATE nexus_automations SET is_enabled = $1 WHERE id = $2;', [isEnabled, id]);
    return rule;
  }

  recordExecution(id, success = true) {
    const rule = this.storage.data.automations.find(r => r.id === id);
    if (rule) {
      rule.executionCount = (rule.executionCount || 0) + 1;
      rule.lastExecutedAt = new Date().toISOString();
      rule.lastExecutionSuccess = success;
      this.storage.save();
      this.storage.executeSql(
        'UPDATE nexus_automations SET execution_count = $1, last_executed_at = $2 WHERE id = $3;',
        [rule.executionCount, rule.lastExecutedAt, id]
      );
    }
  }
}

export class DashboardRepository {
  constructor(storage) { this.storage = storage; }

  getDashboards() { return this.storage.data.dashboards; }

  findBySlug(slug) {
    return this.storage.data.dashboards.find(d => d.slug === slug) || null;
  }

  getDashboard(slug) {
    return this.findBySlug(slug);
  }

  saveDashboard(slug, data) {
    const idx = this.storage.data.dashboards.findIndex(d => d.slug === slug);
    if (idx !== -1) {
      this.storage.data.dashboards[idx] = {
        ...this.storage.data.dashboards[idx],
        ...data,
        slug,
        updatedAt: new Date().toISOString()
      };
    } else {
      this.storage.data.dashboards.push({
        id: `dash-${crypto.randomUUID().substring(0, 8)}`,
        slug,
        name: data.name || slug,
        icon: data.icon || 'LayoutDashboard',
        widgets: data.widgets || [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    }
    this.storage.save();
    const dash = this.findBySlug(slug);
    if (dash) {
      this.storage.executeSql(
        'INSERT INTO nexus_dashboards (slug, name, icon, layout, widgets, updated_at) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, layout = EXCLUDED.layout, widgets = EXCLUDED.widgets, updated_at = EXCLUDED.updated_at;',
        [dash.slug, dash.name, dash.icon || 'LayoutDashboard', JSON.stringify(dash.layout || {}), JSON.stringify(dash.widgets || []), dash.updatedAt || new Date().toISOString()]
      );
    }
    return dash;
  }

  deleteDashboard(slug) {
    const idx = this.storage.data.dashboards.findIndex(d => d.slug === slug);
    if (idx !== -1) {
      this.storage.data.dashboards.splice(idx, 1);
      this.storage.save();
      this.storage.executeSql('DELETE FROM nexus_dashboards WHERE slug = $1;', [slug]);
      return true;
    }
    return false;
  }

  async saveDashboardAsync(slug, data) {
    const now = new Date().toISOString();
    const existing = this.findBySlug(slug);
    const record = existing
      ? { ...existing, ...data, slug, updatedAt: now }
      : {
          id: `dash-${crypto.randomUUID().substring(0, 8)}`,
          slug,
          name: data.name || slug,
          icon: data.icon || 'LayoutDashboard',
          layout: data.layout || {},
          widgets: data.widgets || [],
          createdAt: now,
          updatedAt: now
        };
    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_dashboards (slug, name, icon, layout, widgets, updated_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, layout = EXCLUDED.layout, widgets = EXCLUDED.widgets, updated_at = EXCLUDED.updated_at;',
      params: [record.slug, record.name, record.icon || 'LayoutDashboard', JSON.stringify(record.layout || {}), JSON.stringify(record.widgets || []), record.updatedAt],
      applyMemory: () => {
        const idx = this.storage.data.dashboards.findIndex(d => d.slug === slug);
        if (idx !== -1) this.storage.data.dashboards[idx] = record;
        else this.storage.data.dashboards.push(record);
        return record;
      }
    });
  }

  async deleteDashboardAsync(slug) {
    return this.storage.commitMutation({
      sql: 'DELETE FROM nexus_dashboards WHERE slug = $1;',
      params: [slug],
      applyMemory: () => {
        const idx = this.storage.data.dashboards.findIndex(d => d.slug === slug);
        if (idx !== -1) {
          this.storage.data.dashboards.splice(idx, 1);
          return true;
        }
        return false;
      }
    });
  }
}

export class AuditLogRepository {
  constructor(storage) { this.storage = storage; }

  create(entry) {
    return this.append(entry);
  }

  append(entry) {
    const record = {
      id: `aud-${crypto.randomUUID()}`,
      timestamp: new Date().toISOString(),
      actor: entry.actor || 'system',
      action: entry.action,
      resource: entry.resource,
      result: entry.result || 'SUCCESS',
      correlationId: entry.correlationId || crypto.randomUUID(),
      details: entry.details || null
    };
    this.storage.data.auditLogs.unshift(record);
    if (this.storage.data.auditLogs.length > 2000) {
      this.storage.data.auditLogs.length = 2000;
    }
    this.storage.save();
    this.storage.executeSql(
      'INSERT INTO nexus_audit_logs (id, timestamp, actor, action, resource, result, correlation_id, details) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING;',
      [record.id, record.timestamp, record.actor, record.action, record.resource, record.result, record.correlationId, JSON.stringify(record.details || {})]
    );
    return record;
  }

  query({ actor, action, resource, limit = 50 } = {}) {
    let list = this.storage.data.auditLogs;
    if (actor) list = list.filter(l => l.actor === actor);
    if (action) list = list.filter(l => l.action === action);
    if (resource) list = list.filter(l => l.resource === resource);
    return list.slice(0, limit);
  }

  async createAsync(entry) {
    return this.appendAsync(entry);
  }

  async appendAsync(entry) {
    const record = {
      id: `aud-${crypto.randomUUID()}`,
      timestamp: new Date().toISOString(),
      actor: entry.actor || 'system',
      action: entry.action,
      resource: entry.resource,
      result: entry.result || 'SUCCESS',
      correlationId: entry.correlationId || crypto.randomUUID(),
      details: entry.details || null
    };
    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_audit_logs (id, timestamp, actor, action, resource, result, correlation_id, details) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING;',
      params: [record.id, record.timestamp, record.actor, record.action, record.resource, record.result, record.correlationId, JSON.stringify(record.details || {})],
      applyMemory: () => {
        this.storage.data.auditLogs.unshift(record);
        if (this.storage.data.auditLogs.length > 2000) this.storage.data.auditLogs.length = 2000;
        return record;
      }
    });
  }
}

export class TimeSeriesRepository {
  constructor(storage) { this.storage = storage; }

  record(metricNameOrObj, value = 0, tags = {}) {
    let record;
    if (typeof metricNameOrObj === 'object' && metricNameOrObj !== null) {
      record = {
        timestamp: Date.now(),
        metric: metricNameOrObj.metric || 'system_metric',
        value: Number(metricNameOrObj.value || 0),
        tags: metricNameOrObj.tags || metricNameOrObj
      };
    } else {
      record = {
        timestamp: Date.now(),
        metric: metricNameOrObj,
        value: Number(value),
        tags
      };
    }
    this.storage.data.timeSeries.push(record);
    if (this.storage.data.timeSeries.length > 10000) {
      this.storage.data.timeSeries.splice(0, 1000);
    }
    this.storage.save();
    const tsIso = new Date(record.timestamp).toISOString();
    this.storage.executeSql(
      'INSERT INTO nexus_time_series (timestamp, metric, value, tags) VALUES ($1, $2, $3, $4);',
      [tsIso, record.metric, record.value, JSON.stringify(record.tags || {})]
    );
    return record;
  }

  query(metricName, { sinceMs = 3600000 } = {}) {
    const cutoff = Date.now() - sinceMs;
    return this.storage.data.timeSeries.filter(t => t.metric === metricName && t.timestamp >= cutoff);
  }

  async recordMetricAsync(metricName, value = 0, tags = {}) {
    const record = {
      timestamp: Date.now(),
      metric: String(metricName || 'system_metric'),
      value: Number(value || 0),
      tags: tags || {}
    };
    const tsIso = new Date(record.timestamp).toISOString();
    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_time_series (timestamp, metric, value, tags) VALUES ($1, $2, $3, $4);',
      params: [tsIso, record.metric, record.value, JSON.stringify(record.tags)],
      applyMemory: () => {
        this.storage.data.timeSeries.unshift(record);
        if (this.storage.data.timeSeries.length > 10000) this.storage.data.timeSeries.length = 10000;
        return record;
      }
    });
  }

  purgeOlderThan(days = 30) {
    const cutoff = Date.now() - days * 24 * 3600 * 1000;
    const initial = this.storage.data.timeSeries.length;
    this.storage.data.timeSeries = this.storage.data.timeSeries.filter(t => t.timestamp >= cutoff);
    const removed = initial - this.storage.data.timeSeries.length;
    if (removed > 0) this.storage.save();
    return removed;
  }

  async recordAsync(metricNameOrObj, value = 0, tags = {}) {
    const record = (typeof metricNameOrObj === 'object' && metricNameOrObj !== null)
      ? {
          timestamp: Date.now(),
          metric: metricNameOrObj.metric || 'system_metric',
          value: Number(metricNameOrObj.value || 0),
          tags: metricNameOrObj.tags || metricNameOrObj
        }
      : {
          timestamp: Date.now(),
          metric: metricNameOrObj,
          value: Number(value),
          tags
        };
    const tsIso = new Date(record.timestamp).toISOString();
    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_time_series (timestamp, metric, value, tags) VALUES ($1,$2,$3,$4);',
      params: [tsIso, record.metric, record.value, JSON.stringify(record.tags || {})],
      applyMemory: () => {
        this.storage.data.timeSeries.push(record);
        if (this.storage.data.timeSeries.length > 10000) this.storage.data.timeSeries.splice(0, 1000);
        return record;
      }
    });
  }

  async purgeOlderThanAsync(days = 30) {
    const cutoffIso = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
    return this.storage.commitMutation({
      sql: 'DELETE FROM nexus_time_series WHERE timestamp < $1;',
      params: [cutoffIso],
      applyMemory: () => this.purgeOlderThan(days)
    });
  }
}

export class SettingsRepository {
  constructor(storage) { this.storage = storage; }

  get(key, defaultValue = null) {
    return this.storage.data.settings[key] !== undefined ? this.storage.data.settings[key] : defaultValue;
  }

  set(key, value) {
    this.storage.data.settings[key] = value;
    this.storage.save();
    this.storage.executeSql(
      'INSERT INTO nexus_settings (key, value, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at;',
      [key, JSON.stringify(value), new Date().toISOString()]
    );
    return value;
  }

  async setAsync(key, value) {
    return this.storage.commitMutation({
      sql: 'INSERT INTO nexus_settings (key, value, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at;',
      params: [key, JSON.stringify(value), new Date().toISOString()],
      applyMemory: () => {
        this.storage.data.settings[key] = value;
        return value;
      }
    });
  }

  async deleteAsync(key) {
    return this.storage.commitMutation({
      sql: 'DELETE FROM nexus_settings WHERE key = $1;',
      params: [key],
      applyMemory: () => {
        delete this.storage.data.settings[key];
        return true;
      }
    });
  }

  all() { return { ...this.storage.data.settings }; }
}

// -------------------------------------------------------------
// Kanban Personal Workspace Repository (Boards & Cards in PostgreSQL)
// -------------------------------------------------------------
const DEFAULT_KANBAN_COLUMNS = [
  { id: 'col-backlog', title: 'Backlog', color: '#8075F5' },
  { id: 'col-todo', title: 'A fazer', color: '#43C9EF' },
  { id: 'col-doing', title: 'Em andamento', color: '#F4B86A' },
  { id: 'col-waiting', title: 'Aguardando', color: '#E87FC2' },
  { id: 'col-done', title: 'Concluído', color: '#45D4A4' }
];

export class KanbanRepository {
  constructor(storage) { this.storage = storage; }

  _ensureArrays() {
    if (!Array.isArray(this.storage.data.kanbanBoards)) this.storage.data.kanbanBoards = [];
    if (!Array.isArray(this.storage.data.kanbanCards)) this.storage.data.kanbanCards = [];
  }

  listBoards({ includeArchived = false } = {}) {
    this._ensureArrays();
    return this.storage.data.kanbanBoards
      .filter(b => includeArchived || !b.archived)
      .map(b => ({ ...b, columns: Array.isArray(b.columns) ? b.columns : DEFAULT_KANBAN_COLUMNS }));
  }

  getBoard(id) {
    this._ensureArrays();
    return this.storage.data.kanbanBoards.find(b => b.id === id) || null;
  }

  async createBoardAsync({ id, name, category = 'PESSOAL', columns = DEFAULT_KANBAN_COLUMNS }) {
    this._ensureArrays();
    const now = new Date().toISOString();
    const board = {
      id: id || `brd-${crypto.randomUUID().slice(0, 8)}`,
      name: String(name || 'Novo Board').trim().slice(0, 100),
      category: String(category || 'PESSOAL').toUpperCase().slice(0, 32),
      columns: Array.isArray(columns) && columns.length > 0 ? columns : DEFAULT_KANBAN_COLUMNS,
      archived: false,
      createdAt: now,
      updatedAt: now
    };
    return this.storage.commitMutation({
      sql: `INSERT INTO nexus_kanban_boards (id, name, category, columns, archived, created_at, updated_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7)
            ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, category=EXCLUDED.category, columns=EXCLUDED.columns, archived=EXCLUDED.archived, updated_at=EXCLUDED.updated_at;`,
      params: [board.id, board.name, board.category, JSON.stringify(board.columns), board.archived, board.createdAt, board.updatedAt],
      applyMemory: () => {
        const idx = this.storage.data.kanbanBoards.findIndex(b => b.id === board.id);
        if (idx >= 0) this.storage.data.kanbanBoards[idx] = board;
        else this.storage.data.kanbanBoards.push(board);
        return board;
      }
    });
  }

  async updateBoardAsync(id, patch = {}) {
    this._ensureArrays();
    const existing = this.getBoard(id);
    if (!existing) return null;
    const updated = {
      ...existing,
      name: patch.name !== undefined ? String(patch.name).trim().slice(0, 100) : existing.name,
      category: patch.category !== undefined ? String(patch.category).toUpperCase().slice(0, 32) : existing.category,
      columns: Array.isArray(patch.columns) && patch.columns.length > 0 ? patch.columns : existing.columns,
      archived: patch.archived !== undefined ? Boolean(patch.archived) : existing.archived,
      updatedAt: new Date().toISOString()
    };
    return this.storage.commitMutation({
      sql: `UPDATE nexus_kanban_boards SET name=$2, category=$3, columns=$4, archived=$5, updated_at=$6 WHERE id=$1;`,
      params: [updated.id, updated.name, updated.category, JSON.stringify(updated.columns), updated.archived, updated.updatedAt],
      applyMemory: () => {
        const idx = this.storage.data.kanbanBoards.findIndex(b => b.id === id);
        if (idx >= 0) this.storage.data.kanbanBoards[idx] = updated;
        return updated;
      }
    });
  }

  listCards({ boardId = null, includeArchived = false } = {}) {
    this._ensureArrays();
    return this.storage.data.kanbanCards
      .filter(c => (!boardId || c.boardId === boardId) && (includeArchived || !c.archived))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  getCard(id) {
    this._ensureArrays();
    return this.storage.data.kanbanCards.find(c => c.id === id) || null;
  }

  async createCardAsync(data = {}) {
    this._ensureArrays();
    const now = new Date().toISOString();
    const boardId = data.boardId || this.storage.data.kanbanBoards[0]?.id || 'brd-default';
    const columnId = data.columnId || 'col-todo';
    const siblings = this.storage.data.kanbanCards.filter(c => c.boardId === boardId && c.columnId === columnId && !c.archived);
    const card = {
      id: data.id || `crd-${crypto.randomUUID().slice(0, 8)}`,
      boardId,
      columnId,
      title: String(data.title || 'Nova tarefa').trim().slice(0, 200),
      description: String(data.description || '').slice(0, 4000),
      priority: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(String(data.priority || '').toUpperCase()) ? String(data.priority).toUpperCase() : 'MEDIUM',
      dueDate: data.dueDate || null,
      labels: Array.isArray(data.labels) ? data.labels.map(l => String(l).trim().slice(0, 32)).filter(Boolean).slice(0, 8) : [],
      checklist: Array.isArray(data.checklist) ? data.checklist.map((item, i) => ({
        id: item.id || `chk-${i}-${Date.now()}`,
        text: String(item.text || '').slice(0, 200),
        done: Boolean(item.done)
      })).filter(i => i.text) : [],
      position: typeof data.position === 'number' ? data.position : siblings.length,
      archived: Boolean(data.archived),
      createdAt: now,
      updatedAt: now
    };
    return this.storage.commitMutation({
      sql: `INSERT INTO nexus_kanban_cards (id, board_id, column_id, title, description, priority, due_date, labels, checklist, position, archived, created_at, updated_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            ON CONFLICT (id) DO UPDATE SET column_id=EXCLUDED.column_id, title=EXCLUDED.title, description=EXCLUDED.description,
              priority=EXCLUDED.priority, due_date=EXCLUDED.due_date, labels=EXCLUDED.labels, checklist=EXCLUDED.checklist,
              position=EXCLUDED.position, archived=EXCLUDED.archived, updated_at=EXCLUDED.updated_at;`,
      params: [
        card.id, card.boardId, card.columnId, card.title, card.description, card.priority,
        card.dueDate, JSON.stringify(card.labels), JSON.stringify(card.checklist),
        card.position, card.archived, card.createdAt, card.updatedAt
      ],
      applyMemory: () => {
        const idx = this.storage.data.kanbanCards.findIndex(c => c.id === card.id);
        if (idx >= 0) this.storage.data.kanbanCards[idx] = card;
        else this.storage.data.kanbanCards.push(card);
        return card;
      }
    });
  }

  async updateCardAsync(id, patch = {}) {
    this._ensureArrays();
    const existing = this.getCard(id);
    if (!existing) return null;
    const updated = {
      ...existing,
      boardId: patch.boardId !== undefined ? patch.boardId : existing.boardId,
      columnId: patch.columnId !== undefined ? patch.columnId : existing.columnId,
      title: patch.title !== undefined ? String(patch.title).trim().slice(0, 200) : existing.title,
      description: patch.description !== undefined ? String(patch.description).slice(0, 4000) : existing.description,
      priority: patch.priority !== undefined && ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(String(patch.priority).toUpperCase())
        ? String(patch.priority).toUpperCase() : existing.priority,
      dueDate: patch.dueDate !== undefined ? (patch.dueDate || null) : existing.dueDate,
      labels: Array.isArray(patch.labels) ? patch.labels.map(l => String(l).trim().slice(0, 32)).filter(Boolean).slice(0, 8) : existing.labels,
      checklist: Array.isArray(patch.checklist) ? patch.checklist.map((item, i) => ({
        id: item.id || `chk-${i}-${Date.now()}`,
        text: String(item.text || '').slice(0, 200),
        done: Boolean(item.done)
      })).filter(i => i.text) : existing.checklist,
      position: typeof patch.position === 'number' ? patch.position : existing.position,
      archived: patch.archived !== undefined ? Boolean(patch.archived) : existing.archived,
      updatedAt: new Date().toISOString()
    };
    return this.storage.commitMutation({
      sql: `UPDATE nexus_kanban_cards SET board_id=$2, column_id=$3, title=$4, description=$5, priority=$6, due_date=$7,
            labels=$8, checklist=$9, position=$10, archived=$11, updated_at=$12 WHERE id=$1;`,
      params: [
        updated.id, updated.boardId, updated.columnId, updated.title, updated.description, updated.priority,
        updated.dueDate, JSON.stringify(updated.labels), JSON.stringify(updated.checklist),
        updated.position, updated.archived, updated.updatedAt
      ],
      applyMemory: () => {
        const idx = this.storage.data.kanbanCards.findIndex(c => c.id === id);
        if (idx >= 0) this.storage.data.kanbanCards[idx] = updated;
        return updated;
      }
    });
  }

  async deleteCardAsync(id) {
    this._ensureArrays();
    return this.storage.commitMutation({
      sql: 'DELETE FROM nexus_kanban_cards WHERE id = $1;',
      params: [id],
      applyMemory: () => {
        const before = this.storage.data.kanbanCards.length;
        this.storage.data.kanbanCards = this.storage.data.kanbanCards.filter(c => c.id !== id);
        return this.storage.data.kanbanCards.length < before;
      }
    });
  }
}

// -------------------------------------------------------------
// AI Events & Multi-Agent Virtual Office Repository (Metadata-only, Deduplicated)
// -------------------------------------------------------------
const VALID_AI_STATES = new Set(['PLANNING', 'WORKING', 'TOOL_RUNNING', 'TESTING', 'AWAITING_APPROVAL', 'BLOCKED', 'IDLE', 'COMPLETED', 'DISCONNECTED']);

export class AiEventRepository {
  constructor(storage) { this.storage = storage; }

  _ensure() {
    if (!Array.isArray(this.storage.data.aiEvents)) this.storage.data.aiEvents = [];
  }

  async ingestEventAsync(ev = {}) {
    this._ensure();
    const id = String(ev.id || `aiev-${crypto.randomUUID().slice(0, 12)}`).slice(0, 64);
    // Strict deduplication / anti-replay by event ID
    const existing = this.storage.data.aiEvents.find(e => e.id === id);
    if (existing) return { deduplicated: true, event: existing };

    const state = VALID_AI_STATES.has(String(ev.state || '').toUpperCase()) ? String(ev.state).toUpperCase() : 'WORKING';
    const record = {
      id,
      providerId: String(ev.providerId || 'unknown').slice(0, 64),
      providerType: String(ev.providerType || 'CUSTOM').toUpperCase().slice(0, 32),
      agentId: String(ev.agentId || `agt-${ev.providerType || 'custom'}`).slice(0, 64),
      parentAgentId: ev.parentAgentId ? String(ev.parentAgentId).slice(0, 64) : null,
      agentName: String(ev.agentName || ev.agentId || 'Agent').slice(0, 96),
      workspace: ev.workspace ? String(ev.workspace).slice(0, 128) : null,
      project: ev.project ? String(ev.project).slice(0, 96) : null,
      state,
      activity: ev.activity ? String(ev.activity).slice(0, 200) : null,
      toolName: ev.toolName ? String(ev.toolName).slice(0, 64) : null,
      durationMs: typeof ev.durationMs === 'number' && Number.isFinite(ev.durationMs) ? Math.max(0, Math.round(ev.durationMs)) : null,
      tokensUsed: typeof ev.tokensUsed === 'number' && Number.isFinite(ev.tokensUsed) ? Math.max(0, Math.round(ev.tokensUsed)) : null,
      costUsd: typeof ev.costUsd === 'number' && Number.isFinite(ev.costUsd) ? Number(ev.costUsd.toFixed(6)) : null,
      // Privacy invariant: strictly metadata-only, never store raw prompts/file contents
      metadata: (ev.metadata && typeof ev.metadata === 'object') ? {
        result: ev.metadata.result ? String(ev.metadata.result).slice(0, 120) : undefined,
        branch: ev.metadata.branch ? String(ev.metadata.branch).slice(0, 64) : undefined,
        sessionId: ev.metadata.sessionId ? String(ev.metadata.sessionId).slice(0, 64) : undefined
      } : {},
      timestamp: ev.timestamp || new Date().toISOString()
    };

    const saved = await this.storage.commitMutation({
      sql: `INSERT INTO nexus_ai_events (id, provider_id, provider_type, agent_id, parent_agent_id, agent_name, workspace, project, state, activity, tool_name, duration_ms, tokens_used, cost_usd, metadata, timestamp)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
            ON CONFLICT (id) DO NOTHING;`,
      params: [
        record.id, record.providerId, record.providerType, record.agentId, record.parentAgentId,
        record.agentName, record.workspace, record.project, record.state, record.activity,
        record.toolName, record.durationMs, record.tokensUsed, record.costUsd,
        JSON.stringify(record.metadata), record.timestamp
      ],
      applyMemory: () => {
        this.storage.data.aiEvents.unshift(record);
        if (this.storage.data.aiEvents.length > 1000) this.storage.data.aiEvents.length = 1000;
        return record;
      }
    });
    return { deduplicated: false, event: saved };
  }

  listTimeline({ limit = 60, providerId = null } = {}) {
    this._ensure();
    return this.storage.data.aiEvents
      .filter(e => !providerId || e.providerId === providerId)
      .slice(0, Math.min(200, Math.max(1, limit)));
  }

  /**
   * Compute live agent states from authentic ingested events with automatic staleness expiration.
   * Zero fabricated agents when no events exist!
   */
  getActiveAgents({ staleAfterMs = 15 * 60 * 1000 } = {}) {
    this._ensure();
    const byAgent = new Map();
    const sortedAsc = [...this.storage.data.aiEvents].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    for (const ev of sortedAsc) {
      const prev = byAgent.get(ev.agentId);
      const startedAt = prev?.startedAt || ev.timestamp;
      const tools = new Set(prev?.toolsUsed || []);
      if (ev.toolName) tools.add(ev.toolName);
      byAgent.set(ev.agentId, {
        agentId: ev.agentId,
        parentAgentId: ev.parentAgentId ?? prev?.parentAgentId ?? null,
        agentName: ev.agentName || prev?.agentName || ev.agentId,
        providerId: ev.providerId,
        providerType: ev.providerType,
        workspace: ev.workspace ?? prev?.workspace ?? null,
        project: ev.project ?? prev?.project ?? null,
        state: ev.state,
        activity: ev.activity || null,
        lastTool: ev.toolName || prev?.lastTool || null,
        toolsUsed: Array.from(tools).slice(0, 20),
        startedAt,
        lastActivityAt: ev.timestamp,
        durationMs: ev.durationMs ?? Math.max(0, new Date(ev.timestamp).getTime() - new Date(startedAt).getTime()),
        tokensUsed: ev.tokensUsed ?? prev?.tokensUsed ?? null,
        costUsd: ev.costUsd ?? prev?.costUsd ?? null,
        result: ev.metadata?.result || prev?.result || null,
        eventsCount: (prev?.eventsCount || 0) + 1
      });
    }

    const now = Date.now();
    const agents = Array.from(byAgent.values()).map(a => {
      const ageMs = now - new Date(a.lastActivityAt).getTime();
      let effectiveState = a.state;
      if (ageMs > staleAfterMs && !['COMPLETED', 'DISCONNECTED'].includes(a.state)) {
        effectiveState = 'IDLE';
      }
      if (ageMs > staleAfterMs * 4 && a.state !== 'COMPLETED') {
        effectiveState = 'DISCONNECTED';
      }
      return { ...a, state: effectiveState, ageMs, subagents: [] };
    });

    // Attach subagents to parent
    const map = new Map(agents.map(a => [a.agentId, a]));
    for (const a of agents) {
      if (a.parentAgentId && map.has(a.parentAgentId)) {
        map.get(a.parentAgentId).subagents.push(a.agentId);
      }
    }
    return agents.sort((a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime());
  }
}

// -------------------------------------------------------------
// Outbound Authorized Control Command Queue & Audit Repository
// -------------------------------------------------------------
export class ControlCommandRepository {
  constructor(storage) { this.storage = storage; }

  _ensure() {
    if (!Array.isArray(this.storage.data.controlCommands)) this.storage.data.controlCommands = [];
  }

  async enqueueAsync({ id, deviceId, actionKey, params = {}, issuedBy = 'admin', ttlMs = 15000, confirmed = false }) {
    this._ensure();
    const now = Date.now();
    const cmd = {
      commandId: id || `cmd-${crypto.randomUUID().slice(0, 12)}`,
      deviceId,
      actionKey,
      params,
      issuedBy,
      confirmed: Boolean(confirmed),
      status: 'PENDING',
      result: null,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + Math.max(3000, Math.min(60000, ttlMs))).toISOString(),
      executedAt: null
    };
    return this.storage.commitMutation({
      sql: `INSERT INTO nexus_control_commands (id, device_id, action_key, params, issued_by, status, result, expires_at, created_at, executed_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10);`,
      params: [
        cmd.commandId, cmd.deviceId, cmd.actionKey, JSON.stringify(cmd.params),
        cmd.issuedBy, cmd.status, null, cmd.expiresAt, cmd.createdAt, null
      ],
      applyMemory: () => {
        this.storage.data.controlCommands.unshift(cmd);
        if (this.storage.data.controlCommands.length > 500) this.storage.data.controlCommands.length = 500;
        return cmd;
      }
    });
  }

  getPendingForDevice(deviceId) {
    this._ensure();
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const valid = [];
    for (const c of this.storage.data.controlCommands) {
      if (c.deviceId !== deviceId) continue;
      if (c.status !== 'PENDING' && c.status !== 'DELIVERED') continue;
      if (new Date(c.expiresAt).getTime() <= now) {
        c.status = 'EXPIRED';
        this.storage.executeSql('UPDATE nexus_control_commands SET status=$2 WHERE id=$1;', [c.commandId, 'EXPIRED']);
      } else if (c.status === 'PENDING') {
        c.status = 'DELIVERED';
        c.deliveredAt = nowIso;
        this.storage.executeSql('UPDATE nexus_control_commands SET status=$2 WHERE id=$1;', [c.commandId, 'DELIVERED']);
        valid.push({ ...c, remainingTtlMs: Math.max(0, new Date(c.expiresAt).getTime() - now) });
      }
    }
    return valid.reverse(); // FIFO execution order
  }

  async ackAsync(commandId, { status = 'CONFIRMED', result = null, executedAt = new Date().toISOString() } = {}) {
    this._ensure();
    const cmd = this.storage.data.controlCommands.find(c => c.commandId === commandId);
    if (!cmd) return null;
    if (!['PENDING', 'DELIVERED', 'EXECUTING'].includes(cmd.status)) return cmd; // Idempotent ACK
    const validStatuses = ['PENDING', 'DELIVERED', 'EXECUTING', 'CONFIRMED', 'EXECUTED', 'FAILED', 'REJECTED', 'EXPIRED', 'DENIED', 'UNSUPPORTED', 'CANCELLED'];
    let finalStatus = validStatuses.includes(status) ? status : 'CONFIRMED';
    if (finalStatus === 'EXECUTED') finalStatus = 'CONFIRMED';
    if (finalStatus === 'REJECTED') finalStatus = 'FAILED';
    const serverNowIso = new Date().toISOString();
    const responseMs = cmd.createdAt ? Math.max(0, Date.now() - new Date(cmd.createdAt).getTime()) : null;
    const enrichedResult = result && typeof result === 'object' ? { ...result, responseMs } : { message: result, responseMs };
    return this.storage.commitMutation({
      sql: 'UPDATE nexus_control_commands SET status=$2, result=$3, executed_at=$4 WHERE id=$1;',
      params: [commandId, finalStatus, JSON.stringify(enrichedResult), serverNowIso],
      applyMemory: () => {
        cmd.status = finalStatus;
        cmd.result = enrichedResult;
        cmd.executedAt = serverNowIso;
        cmd.responseMs = responseMs;
        return cmd;
      }
    });
  }

  async cancelAllPendingAsync() {
    this._ensure();
    return this.storage.commitMutation({
      sql: "UPDATE nexus_control_commands SET status='CANCELLED' WHERE status IN ('PENDING','DELIVERED','EXECUTING');",
      params: [],
      applyMemory: () => {
        let count = 0;
        for (const c of this.storage.data.controlCommands) {
          if (['PENDING', 'DELIVERED', 'EXECUTING'].includes(c.status)) { c.status = 'CANCELLED'; count++; }
        }
        return count;
      }
    });
  }

  getLatencyStats(deviceId = null) {
    this._ensure();
    const list = deviceId ? this.storage.data.controlCommands.filter(c => c.deviceId === deviceId) : this.storage.data.controlCommands;
    const confirmed = list.filter(c => ['CONFIRMED', 'EXECUTED'].includes(c.status));
    const catOf = (key = '') => {
      if (key.startsWith('action.audio.')) return 'audio';
      if (key.startsWith('action.media.')) return 'media';
      if (key.startsWith('action.capture.')) return 'capture';
      if (key.startsWith('action.app.') || key.startsWith('action.url.')) return 'app';
      return 'system';
    };
    const buckets = { overall: [], audio: [], media: [], capture: [], app: [], system: [] };
    for (const c of confirmed.slice(0, 200)) {
      const ms = c.responseMs ?? c.result?.responseMs ?? (c.executedAt && c.createdAt ? Math.max(0, new Date(c.executedAt).getTime() - new Date(c.createdAt).getTime()) : null);
      if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 && ms < 60000) {
        buckets.overall.push(ms);
        buckets[catOf(c.actionKey)].push(ms);
      }
    }
    const calc = (arr) => {
      if (!arr.length) return { count: 0, p50Ms: null, p95Ms: null, p99Ms: null };
      const s = [...arr].sort((a, b) => a - b);
      const pct = (p) => s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))];
      return { count: s.length, p50Ms: pct(0.50), p95Ms: pct(0.95), p99Ms: pct(0.99) };
    };
    return {
      overall: calc(buckets.overall),
      audio: calc(buckets.audio),
      media: calc(buckets.media),
      capture: calc(buckets.capture),
      app: calc(buckets.app),
      system: calc(buckets.system)
    };
  }

  getDiagnostics(deviceId = null) {
    this._ensure();
    const list = deviceId ? this.storage.data.controlCommands.filter(c => c.deviceId === deviceId) : this.storage.data.controlCommands;
    const pendingCount = list.filter(c => c.status === 'PENDING' || c.status === 'DELIVERED' || c.status === 'EXECUTING').length;
    const completed = list.filter(c => ['CONFIRMED', 'EXECUTED', 'FAILED', 'DENIED', 'UNSUPPORTED'].includes(c.status));
    const latencies = completed
      .map(c => c.responseMs ?? c.result?.responseMs ?? (c.executedAt && c.createdAt ? Math.max(0, new Date(c.executedAt).getTime() - new Date(c.createdAt).getTime()) : null))
      .filter(n => typeof n === 'number' && Number.isFinite(n));
    const avgResponseMs = latencies.length ? Math.round(latencies.slice(0, 20).reduce((a, b) => a + b, 0) / Math.min(latencies.length, 20)) : null;
    return {
      pendingCount,
      totalTracked: list.length,
      lastCommand: list[0] || null,
      avgResponseMs,
      latencyStats: this.getLatencyStats(deviceId)
    };
  }

  getById(commandId) {
    this._ensure();
    return this.storage.data.controlCommands.find(c => c.commandId === commandId) || null;
  }

  listRecent(limit = 40) {
    this._ensure();
    return this.storage.data.controlCommands.slice(0, limit);
  }
}

// -------------------------------------------------------------
// Authentic Gaming Sessions History Repository
// -------------------------------------------------------------
export class GamingSessionRepository {
  constructor(storage) { this.storage = storage; }

  _ensure() {
    if (!Array.isArray(this.storage.data.gamingSessions)) this.storage.data.gamingSessions = [];
  }

  async recordSessionAsync(sess = {}) {
    this._ensure();
    const rec = {
      id: sess.id || `gsess-${crypto.randomUUID().slice(0, 10)}`,
      deviceId: sess.deviceId || 'pc-gamer-win11',
      gameName: String(sess.gameName || 'Unknown').slice(0, 128),
      steamAppId: sess.steamAppId ?? null,
      startedAt: sess.startedAt || new Date().toISOString(),
      endedAt: sess.endedAt || new Date().toISOString(),
      durationSec: Math.max(0, Math.round(Number(sess.durationSec || 0))),
      fpsAvg: sess.fpsAvg ?? null,
      fpsMax: sess.fpsMax ?? null,
      fps1PctLow: sess.fps1PctLow ?? null,
      fps01PctLow: sess.fps01PctLow ?? null,
      stutterCount: sess.stutterCount ?? 0,
      gpuTempMaxC: sess.gpuTempMaxC ?? null
    };
    return this.storage.commitMutation({
      sql: `INSERT INTO nexus_gaming_sessions (id, device_id, game_name, steam_app_id, started_at, ended_at, duration_sec, fps_avg, fps_max, fps_1pct_low, fps_01pct_low, stutter_count, gpu_temp_max_c)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            ON CONFLICT (id) DO UPDATE SET ended_at=EXCLUDED.ended_at, duration_sec=EXCLUDED.duration_sec, fps_avg=EXCLUDED.fps_avg, fps_max=EXCLUDED.fps_max,
              fps_1pct_low=EXCLUDED.fps_1pct_low, fps_01pct_low=EXCLUDED.fps_01pct_low, stutter_count=EXCLUDED.stutter_count, gpu_temp_max_c=EXCLUDED.gpu_temp_max_c;`,
      params: [
        rec.id, rec.deviceId, rec.gameName, rec.steamAppId, rec.startedAt, rec.endedAt,
        rec.durationSec, rec.fpsAvg, rec.fpsMax, rec.fps1PctLow, rec.fps01PctLow,
        rec.stutterCount, rec.gpuTempMaxC
      ],
      applyMemory: () => {
        const idx = this.storage.data.gamingSessions.findIndex(s => s.id === rec.id);
        if (idx >= 0) this.storage.data.gamingSessions[idx] = rec;
        else this.storage.data.gamingSessions.unshift(rec);
        if (this.storage.data.gamingSessions.length > 200) this.storage.data.gamingSessions.length = 200;
        return rec;
      }
    });
  }

  listRecent(limit = 20) {
    this._ensure();
    return this.storage.data.gamingSessions.slice(0, limit);
  }
}

// -------------------------------------------------------------
// NexusDatabase Master Orchestrator
// -------------------------------------------------------------

export class NexusDatabase {
  constructor({ storagePath = null } = {}) {
    this.storage = new StorageEngine({ storagePath: storagePath || process.env.NEXUS_STORAGE_PATH });
    this.storage.runMigrations();

    this.users = new UserRepository(this.storage);
    this.sessions = new SessionRepository(this.storage);
    this.devices = new DeviceRepository(this.storage);
    this.agents = new AgentRepository(this.storage);
    this.integrations = new IntegrationRepository(this.storage);
    this.incidents = new IncidentRepository(this.storage);
    this.automations = new AutomationRepository(this.storage);
    this.dashboards = new DashboardRepository(this.storage);
    this.auditLogs = new AuditLogRepository(this.storage);
    this.timeSeries = new TimeSeriesRepository(this.storage);
    this.settings = new SettingsRepository(this.storage);
    this.kanban = new KanbanRepository(this.storage);
    this.aiEvents = new AiEventRepository(this.storage);
    this.controlCommands = new ControlCommandRepository(this.storage);
    this.gamingSessions = new GamingSessionRepository(this.storage);
    this.pgPool = null;

    // Only seed local JSON defaults when NOT awaiting PostgreSQL operational boot in production
    const deferSeedToPostgres = this.storage.isProduction && Boolean(process.env.DATABASE_URL) && process.env.NODE_ENV !== 'test';
    if (!deferSeedToPostgres) {
      this._seedDefaults();
    }
  }

  async waitForPendingWrites() {
    return this.storage.waitForPendingWrites();
  }

  async isPostgresReady() {
    if (!this.pgPool || this._isClosed) return false;
    try {
      await this.pgPool.query('SELECT 1;');
      return true;
    } catch {
      return false;
    }
  }

  async initPostgres(databaseUrl = process.env.DATABASE_URL) {
    const isProd = process.env.NODE_ENV === 'production' || process.env.NEXUS_MODE === 'PRODUCTION';
    this.storage.isProduction = isProd;
    if (!databaseUrl) {
      if (isProd) {
        throw new Error('[NexusDatabase] FATAL: DATABASE_URL is required in PRODUCTION mode. Zero silent fallbacks allowed.');
      }
      return false;
    }
    const config = getPgConfig(databaseUrl);
    try {
      this.pgPool = new Pool(config);
      this.storage.pgPool = this.pgPool;
      this.storage.databaseUrl = databaseUrl;
      this.storage.postgresPrimary = true;
      if (this._isClosed) {
        await this.pgPool.end();
        this.pgPool = null;
        this.storage.pgPool = null;
        return false;
      }
      await this.runPostgresMigrations(databaseUrl);
      if (this._isClosed) {
        await this.pgPool.end();
        this.pgPool = null;
        this.storage.pgPool = null;
        return false;
      }
      await this.loadFromPostgres();
      if (this._isClosed) {
        await this.pgPool.end();
        this.pgPool = null;
        this.storage.pgPool = null;
        return false;
      }
      // Seed required admin user & default dashboards into PostgreSQL if tables are brand new
      if (this.users.list().length === 0 && isProd && process.env.NEXUS_ADMIN_PASSWORD) {
        const adminUsername = process.env.NEXUS_ADMIN_USERNAME || 'nexus-admin';
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = crypto.pbkdf2Sync(process.env.NEXUS_ADMIN_PASSWORD, salt, 100000, 64, 'sha512').toString('hex');
        await this.users.createAsync({
          id: 'usr-admin-01',
          username: adminUsername,
          email: 'admin@nexus.internal',
          passwordHash: `${salt}:${hash}`,
          role: 'ADMIN'
        });
      }
      if (this.dashboards.getDashboards().length === 0) {
        const defaultDashboards = [
          { slug: 'executive', name: 'Executive Overview', icon: 'LayoutDashboard' },
          { slug: 'infrastructure', name: 'Infrastructure Center', icon: 'Server' },
          { slug: 'network', name: 'Network NOC & Twin', icon: 'Network' },
          { slug: 'devops', name: 'DevOps Supervision', icon: 'GitBranch' },
          { slug: 'ai', name: 'AI Command Center', icon: 'Bot' },
          { slug: 'gaming', name: 'Gaming Cockpit', icon: 'Gamepad2' },
          { slug: 'streamdeck', name: 'Stream Deck', icon: 'Grid' },
          { slug: 'incidents', name: 'Incident Center', icon: 'AlertTriangle' },
          { slug: 'personal', name: 'Personal Productivity', icon: 'User' },
          { slug: 'studio', name: 'Dashboard Studio', icon: 'Palette' }
        ];
        for (const d of defaultDashboards) {
          await this.dashboards.saveDashboardAsync(d.slug, d);
        }
      }
      console.log(`[NexusDatabase] PostgreSQL 16 operational persistence initialized: ${config.database}@${config.host}`);
      return true;
    } catch (err) {
      if (this.pgPool) {
        try { await this.pgPool.end(); } catch {}
        this.pgPool = null;
        this.storage.pgPool = null;
      }
      if (isProd) {
        throw new Error(`[NexusDatabase] FATAL: Failed to initialize PostgreSQL in PRODUCTION: ${err.message}`);
      }
      console.warn(`[NexusDatabase] PostgreSQL initialization warning: ${err.message}`);
      return false;
    }
  }

  async loadFromPostgres() {
    if (!this.pgPool) return;
    try {
      // Strictly replace every in-memory collection from PostgreSQL (even when 0 rows)
      // so stale/deleted records from legacy JSON files are NEVER resurrected.

      // 1. Users
      const usersRes = await this.pgPool.query('SELECT * FROM nexus_users ORDER BY created_at ASC;');
      this.storage.data.users = usersRes.rows.map(r => ({
        id: r.id,
        username: r.username,
        email: r.email,
        passwordHash: r.password_hash,
        role: r.role,
        kioskPin: r.kiosk_pin,
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
      }));

      // 2. Sessions (load both active and recently revoked so revocation enforcement survives restarts)
      const sessionsRes = await this.pgPool.query('SELECT * FROM nexus_sessions ORDER BY created_at DESC LIMIT 2000;');
      this.storage.data.sessions = sessionsRes.rows.map(r => ({
        id: r.id,
        tokenHash: r.token_hash,
        userId: r.user_id,
        username: r.username || 'anonymous',
        role: r.role || 'VIEWER',
        deviceInfo: r.device_info || 'restored',
        ipAddress: r.ip_address || '127.0.0.1',
        expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null
      }));

      // 3. Devices
      const devicesRes = await this.pgPool.query('SELECT * FROM nexus_devices ORDER BY created_at ASC;');
      this.storage.data.devices = devicesRes.rows.map(r => ({
        id: r.id,
        fingerprint: r.fingerprint,
        name: r.device_name,
        platform: r.platform,
        arch: r.arch || 'unknown',
        status: r.status,
        apiKey: r.api_key,
        isPaired: r.is_paired ?? Boolean(r.api_key),
        ipAddress: r.ip_address || null,
        agentUrl: r.agent_url || null,
        agentPort: r.agent_port || null,
        lastMetrics: r.last_metrics || {},
        lastHeartbeatAt: r.last_heartbeat_at ? new Date(r.last_heartbeat_at).toISOString() : null,
        lastSeenAt: r.last_heartbeat_at ? new Date(r.last_heartbeat_at).toISOString() : null,
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
      }));

      // 4. Agents
      const agentsRes = await this.pgPool.query('SELECT * FROM nexus_agents ORDER BY created_at ASC;');
      this.storage.data.agents = agentsRes.rows.map(r => ({
        id: r.id,
        name: r.name,
        platform: r.platform,
        version: r.version,
        status: r.status,
        capabilities: r.capabilities || [],
        deviceId: r.device_id,
        apiKey: r.api_key,
        lastPingAt: r.last_ping_at ? new Date(r.last_ping_at).toISOString() : null,
        lastTelemetry: r.last_telemetry || null,
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString()
      }));

      // 5. Integrations
      const intRes = await this.pgPool.query('SELECT * FROM nexus_integrations ORDER BY created_at ASC;');
      this.storage.data.integrations = intRes.rows.map(r => ({
        id: r.id,
        type: r.type,
        name: r.name,
        enabled: r.enabled,
        endpoint: r.endpoint,
        config: r.config || {},
        encryptedSecret: r.encrypted_secret || null,
        pollIntervalSec: r.poll_interval_sec || 30,
        lastTestedAt: r.last_tested_at ? new Date(r.last_tested_at).toISOString() : null,
        lastStatus: r.last_status || 'UNCONFIGURED',
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString()
      }));

      // 6. Dashboards
      const dashboardsRes = await this.pgPool.query('SELECT * FROM nexus_dashboards;');
      this.storage.data.dashboards = dashboardsRes.rows.map(r => ({
        id: `dash-${r.slug}`,
        slug: r.slug,
        name: r.name,
        icon: r.icon,
        layout: r.layout || {},
        widgets: r.widgets || [],
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString()
      }));

      // 7. Settings
      const settingsRes = await this.pgPool.query('SELECT * FROM nexus_settings;');
      this.storage.data.settings = {};
      for (const r of settingsRes.rows) {
        this.storage.data.settings[r.key] = typeof r.value === 'string' ? JSON.parse(r.value) : r.value;
      }

      // 8. Incidents
      const incidentsRes = await this.pgPool.query('SELECT * FROM nexus_incidents ORDER BY created_at DESC;');
      this.storage.data.incidents = incidentsRes.rows.map(r => ({
        id: r.id,
        title: r.title,
        description: r.description,
        severity: r.severity,
        source: r.source,
        status: r.status,
        acknowledgedBy: r.acknowledged_by,
        acknowledgedAt: r.acknowledged_at ? new Date(r.acknowledged_at).toISOString() : null,
        resolvedBy: r.resolved_by,
        resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
        resolutionNotes: r.resolution_notes,
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString()
      }));

      // 9. Automations
      const autoRes = await this.pgPool.query('SELECT * FROM nexus_automations;');
      this.storage.data.automations = autoRes.rows.map(r => ({
        id: r.id,
        name: r.name,
        isEnabled: r.is_enabled,
        trigger: r.trigger || {},
        condition: r.condition || null,
        actionKey: r.action_key,
        actionParams: r.action_params || {},
        executionCount: r.execution_count || 0,
        lastExecutedAt: r.last_executed_at ? new Date(r.last_executed_at).toISOString() : null,
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
      }));

      // 10. Audit Logs
      const auditRes = await this.pgPool.query('SELECT * FROM nexus_audit_logs ORDER BY timestamp DESC LIMIT 2000;');
      this.storage.data.auditLogs = auditRes.rows.map(r => ({
        id: r.id,
        timestamp: r.timestamp ? new Date(r.timestamp).toISOString() : new Date().toISOString(),
        actor: r.actor,
        action: r.action,
        resource: r.resource,
        result: r.result,
        correlationId: r.correlation_id,
        details: r.details || null
      }));

      // 11. Time Series
      const tsRes = await this.pgPool.query('SELECT * FROM nexus_time_series ORDER BY timestamp DESC LIMIT 4000;');
      this.storage.data.timeSeries = tsRes.rows.map(r => ({
        timestamp: r.timestamp ? new Date(r.timestamp).getTime() : Date.now(),
        metric: r.metric,
        value: Number(r.value),
        tags: r.tags || {}
      }));

      // 12. Kanban Personal Workspace (Boards & Cards)
      const kbBoardsRes = await this.pgPool.query('SELECT * FROM nexus_kanban_boards ORDER BY created_at ASC;');
      this.storage.data.kanbanBoards = kbBoardsRes.rows.map(r => ({
        id: r.id,
        name: r.name,
        category: r.category || 'PESSOAL',
        columns: Array.isArray(r.columns) ? r.columns : DEFAULT_KANBAN_COLUMNS,
        archived: Boolean(r.archived),
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString()
      }));
      const kbCardsRes = await this.pgPool.query('SELECT * FROM nexus_kanban_cards ORDER BY position ASC, created_at ASC;');
      this.storage.data.kanbanCards = kbCardsRes.rows.map(r => ({
        id: r.id,
        boardId: r.board_id,
        columnId: r.column_id,
        title: r.title,
        description: r.description || '',
        priority: r.priority || 'MEDIUM',
        dueDate: r.due_date || null,
        labels: Array.isArray(r.labels) ? r.labels : [],
        checklist: Array.isArray(r.checklist) ? r.checklist : [],
        position: typeof r.position === 'number' ? r.position : 0,
        archived: Boolean(r.archived),
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString()
      }));

      // 13. AI Events (Metadata-Only, Deduplicated)
      const aiEvRes = await this.pgPool.query('SELECT * FROM nexus_ai_events ORDER BY timestamp DESC LIMIT 1000;');
      this.storage.data.aiEvents = aiEvRes.rows.map(r => ({
        id: r.id,
        providerId: r.provider_id,
        providerType: r.provider_type,
        agentId: r.agent_id,
        parentAgentId: r.parent_agent_id || null,
        agentName: r.agent_name,
        workspace: r.workspace || null,
        project: r.project || null,
        state: r.state,
        activity: r.activity || null,
        toolName: r.tool_name || null,
        durationMs: r.duration_ms ?? null,
        tokensUsed: r.tokens_used ?? null,
        costUsd: r.cost_usd != null ? Number(r.cost_usd) : null,
        metadata: r.metadata || {},
        timestamp: r.timestamp ? new Date(r.timestamp).toISOString() : new Date().toISOString()
      }));

      // 14. Authorized Control Commands
      const cmdRes = await this.pgPool.query('SELECT * FROM nexus_control_commands ORDER BY created_at DESC LIMIT 500;');
      this.storage.data.controlCommands = cmdRes.rows.map(r => ({
        commandId: r.id,
        deviceId: r.device_id,
        actionKey: r.action_key,
        params: r.params || {},
        issuedBy: r.issued_by,
        status: r.status,
        result: r.result || null,
        expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        executedAt: r.executed_at ? new Date(r.executed_at).toISOString() : null
      }));

      // 15. Gaming Sessions History
      const gsRes = await this.pgPool.query('SELECT * FROM nexus_gaming_sessions ORDER BY started_at DESC LIMIT 200;');
      this.storage.data.gamingSessions = gsRes.rows.map(r => ({
        id: r.id,
        deviceId: r.device_id,
        gameName: r.game_name,
        steamAppId: r.steam_app_id ?? null,
        startedAt: r.started_at ? new Date(r.started_at).toISOString() : null,
        endedAt: r.ended_at ? new Date(r.ended_at).toISOString() : null,
        durationSec: r.duration_sec ?? 0,
        fpsAvg: r.fps_avg != null ? Number(r.fps_avg) : null,
        fpsMax: r.fps_max != null ? Number(r.fps_max) : null,
        fps1PctLow: r.fps_1pct_low != null ? Number(r.fps_1pct_low) : null,
        fps01PctLow: r.fps_01pct_low != null ? Number(r.fps_01pct_low) : null,
        stutterCount: r.stutter_count ?? 0,
        gpuTempMaxC: r.gpu_temp_max_c != null ? Number(r.gpu_temp_max_c) : null
      }));

      // Never overwrite local JSON when PostgreSQL is operational source of truth in production
      if (!this.storage.isProduction) {
        this.storage.save();
      }
    } catch (err) {
      console.warn(`[NexusDatabase] Warning loading from PostgreSQL: ${err.message}`);
      if (process.env.NODE_ENV === 'production' || process.env.NEXUS_MODE === 'PRODUCTION') {
        throw err;
      }
    }
  }

  async close() {
    this._isClosed = true;
    if (this.pgPool) {
      try {
        await this.pgPool.end();
      } catch {}
      this.pgPool = null;
      this.storage.pgPool = null;
    }
  }

  _seedDefaults() {
    const isProd = process.env.NODE_ENV === 'production' || process.env.NEXUS_MODE === 'PRODUCTION';
    // Seed default admin if no users exist
    if (this.users.list().length === 0) {
      if (isProd) {
        // In PRODUCTION: never seed default weak passwords. Only seed if explicit admin password is provided
        if (process.env.NEXUS_ADMIN_PASSWORD) {
          const adminUsername = process.env.NEXUS_ADMIN_USERNAME || 'admin';
          const salt = crypto.randomBytes(16).toString('hex');
          const hash = crypto.pbkdf2Sync(process.env.NEXUS_ADMIN_PASSWORD, salt, 100000, 64, 'sha512').toString('hex');
          this.users.create({
            id: 'usr-admin-01',
            username: adminUsername,
            email: 'admin@nexus.internal',
            passwordHash: `${salt}:${hash}`,
            role: 'ADMIN'
          });
        }
      } else {
        // Seed default demo/test accounts with valid PBKDF2 hashes
        const saltAdmin = crypto.randomBytes(16).toString('hex');
        const hashAdmin = crypto.pbkdf2Sync('nexus2026', saltAdmin, 100000, 64, 'sha512').toString('hex');
        this.users.create({
          id: 'usr-admin-01',
          username: 'admin',
          email: 'admin@nexus.internal',
          passwordHash: `${saltAdmin}:${hashAdmin}`,
          role: 'ADMIN'
        });

        const saltKiosk = crypto.randomBytes(16).toString('hex');
        const hashKiosk = crypto.pbkdf2Sync('kiosk', saltKiosk, 100000, 64, 'sha512').toString('hex');
        this.users.create({
          id: 'usr-kiosk-01',
          username: 'kiosk',
          email: 'kiosk@nexus.internal',
          passwordHash: `${saltKiosk}:${hashKiosk}`,
          role: 'KIOSK',
          kioskPin: '1234'
        });
      }
    }

    // Seed default dashboards if empty
    if (this.dashboards.getDashboards().length === 0) {
      const defaultDashboards = [
        { slug: 'executive', name: 'Executive Overview', icon: 'LayoutDashboard' },
        { slug: 'infrastructure', name: 'Infrastructure Center', icon: 'Server' },
        { slug: 'network', name: 'Network NOC & Twin', icon: 'Network' },
        { slug: 'devops', name: 'DevOps Supervision', icon: 'GitBranch' },
        { slug: 'ai', name: 'AI Command Center', icon: 'Bot' },
        { slug: 'gaming', name: 'Gaming Cockpit', icon: 'Gamepad2' },
        { slug: 'streamdeck', name: 'Stream Deck', icon: 'Grid' },
        { slug: 'incidents', name: 'Incident Center', icon: 'AlertTriangle' },
        { slug: 'personal', name: 'Personal Productivity', icon: 'User' },
        { slug: 'studio', name: 'Dashboard Studio', icon: 'Palette' }
      ];
      for (const d of defaultDashboards) {
        this.dashboards.saveDashboard(d.slug, d);
      }
    }
  }

  backup(destinationPath) {
    return this.storage.backup(destinationPath);
  }

  restore(sourcePath) {
    return this.storage.restore(sourcePath);
  }

  async checkPostgresConnection(databaseUrl = process.env.DATABASE_URL, { timeoutMs = 2500 } = {}) {
    if (!databaseUrl) {
      return { configured: false, status: 'UNCONFIGURED', connected: false };
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(databaseUrl);
    } catch {
      return { configured: false, status: 'ERROR', error: 'Malformed DATABASE_URL', connected: false };
    }

    const host = parsedUrl.hostname;
    const port = parseInt(parsedUrl.port || '5432', 10);
    const database = parsedUrl.pathname.replace(/^\//, '');
    const user = parsedUrl.username || process.env.PGUSER || 'nexus';

    // Authentic PostgreSQL client probe using the pg driver with explicit config
    const config = getPgConfig(databaseUrl);
    const client = new Client({
      ...config,
      connectionTimeoutMillis: timeoutMs
    });

    try {
      await client.connect();
      const res = await client.query('SELECT 1 as connected, version()');
      await client.end();
      return {
        configured: true,
        connected: true,
        status: 'CONNECTED',
        host,
        port,
        database,
        user,
        version: res.rows[0]?.version || 'PostgreSQL 16'
      };
    } catch (err) {
      try { await client.end(); } catch {}
      return {
        configured: true,
        connected: false,
        status: 'DISCONNECTED',
        host,
        port,
        database,
        user,
        error: err.message,
        code: err.code
      };
    }
  }

  async runPostgresMigrations(databaseUrl = process.env.DATABASE_URL) {
    if (!databaseUrl) throw new Error('DATABASE_URL is not configured for migrations');
    const client = new Client(getPgConfig(databaseUrl));
    await client.connect();
    try {
      await client.query('BEGIN;');
      await client.query(`
        CREATE TABLE IF NOT EXISTS nexus_meta (
          id VARCHAR(64) PRIMARY KEY,
          version VARCHAR(32) NOT NULL,
          last_backup_at TIMESTAMPTZ,
          updated_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_users (
          id VARCHAR(64) PRIMARY KEY,
          username VARCHAR(64) UNIQUE NOT NULL,
          email VARCHAR(128),
          password_hash VARCHAR(256) NOT NULL,
          role VARCHAR(32) NOT NULL,
          kiosk_pin VARCHAR(32),
          created_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_sessions (
          id VARCHAR(64) PRIMARY KEY,
          token_hash VARCHAR(128) NOT NULL,
          user_id VARCHAR(64),
          username VARCHAR(64) DEFAULT 'anonymous',
          role VARCHAR(32) NOT NULL DEFAULT 'VIEWER',
          device_info VARCHAR(256),
          ip_address VARCHAR(64),
          expires_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL,
          revoked_at TIMESTAMPTZ
        );
        DO $$ BEGIN
          ALTER TABLE nexus_sessions ALTER COLUMN username DROP NOT NULL;
          ALTER TABLE nexus_sessions ALTER COLUMN username SET DEFAULT 'anonymous';
          ALTER TABLE nexus_sessions ADD COLUMN IF NOT EXISTS device_info VARCHAR(256);
          ALTER TABLE nexus_sessions ADD COLUMN IF NOT EXISTS ip_address VARCHAR(64);
          ALTER TABLE nexus_sessions ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
        EXCEPTION WHEN OTHERS THEN NULL;
        END $$;
        CREATE TABLE IF NOT EXISTS nexus_devices (
          id VARCHAR(64) PRIMARY KEY,
          fingerprint VARCHAR(128) UNIQUE NOT NULL,
          device_name VARCHAR(128) NOT NULL,
          platform VARCHAR(32),
          arch VARCHAR(32),
          status VARCHAR(32) NOT NULL,
          api_key VARCHAR(128),
          is_paired BOOLEAN DEFAULT FALSE,
          ip_address VARCHAR(64),
          agent_url VARCHAR(256),
          agent_port INT,
          last_metrics JSONB,
          last_heartbeat_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL
        );
        DO $$ BEGIN
          ALTER TABLE nexus_devices ADD COLUMN IF NOT EXISTS arch VARCHAR(32);
          ALTER TABLE nexus_devices ADD COLUMN IF NOT EXISTS is_paired BOOLEAN DEFAULT FALSE;
          ALTER TABLE nexus_devices ADD COLUMN IF NOT EXISTS ip_address VARCHAR(64);
          ALTER TABLE nexus_devices ADD COLUMN IF NOT EXISTS agent_url VARCHAR(256);
          ALTER TABLE nexus_devices ADD COLUMN IF NOT EXISTS agent_port INT;
        EXCEPTION WHEN OTHERS THEN NULL;
        END $$;
        CREATE TABLE IF NOT EXISTS nexus_agents (
          id VARCHAR(64) PRIMARY KEY,
          name VARCHAR(128) NOT NULL,
          platform VARCHAR(32),
          version VARCHAR(32),
          status VARCHAR(32) NOT NULL,
          capabilities JSONB,
          device_id VARCHAR(64),
          api_key VARCHAR(128),
          last_ping_at TIMESTAMPTZ,
          last_telemetry JSONB,
          created_at TIMESTAMPTZ NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_integrations (
          id VARCHAR(64) PRIMARY KEY,
          type VARCHAR(64) NOT NULL,
          name VARCHAR(128) NOT NULL,
          enabled BOOLEAN NOT NULL DEFAULT TRUE,
          endpoint VARCHAR(512),
          config JSONB,
          encrypted_secret JSONB,
          poll_interval_sec INT DEFAULT 30,
          last_tested_at TIMESTAMPTZ,
          last_status VARCHAR(32),
          created_at TIMESTAMPTZ NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_dashboards (
          slug VARCHAR(64) PRIMARY KEY,
          name VARCHAR(128) NOT NULL,
          icon VARCHAR(64),
          layout JSONB,
          widgets JSONB,
          updated_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_settings (
          key VARCHAR(128) PRIMARY KEY,
          value JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_incidents (
          id VARCHAR(64) PRIMARY KEY,
          title VARCHAR(256) NOT NULL,
          description TEXT,
          severity VARCHAR(32) NOT NULL,
          source VARCHAR(64),
          status VARCHAR(32) NOT NULL,
          acknowledged_by VARCHAR(64),
          acknowledged_at TIMESTAMPTZ,
          resolved_by VARCHAR(64),
          resolved_at TIMESTAMPTZ,
          resolution_notes TEXT,
          created_at TIMESTAMPTZ NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_audit_logs (
          id VARCHAR(64) PRIMARY KEY,
          timestamp TIMESTAMPTZ NOT NULL,
          actor VARCHAR(64) NOT NULL,
          action VARCHAR(128) NOT NULL,
          resource VARCHAR(128),
          result VARCHAR(32) NOT NULL,
          correlation_id VARCHAR(64),
          details JSONB
        );
        CREATE TABLE IF NOT EXISTS nexus_automations (
          id VARCHAR(64) PRIMARY KEY,
          name VARCHAR(128) NOT NULL,
          is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          trigger JSONB,
          condition JSONB,
          action_key VARCHAR(64) NOT NULL,
          action_params JSONB,
          execution_count INT NOT NULL DEFAULT 0,
          last_executed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_time_series (
          id BIGSERIAL PRIMARY KEY,
          timestamp TIMESTAMPTZ NOT NULL,
          metric VARCHAR(128) NOT NULL,
          value NUMERIC NOT NULL,
          tags JSONB
        );
        CREATE TABLE IF NOT EXISTS nexus_kanban_boards (
          id VARCHAR(64) PRIMARY KEY,
          name VARCHAR(128) NOT NULL,
          category VARCHAR(32) NOT NULL DEFAULT 'PESSOAL',
          columns JSONB NOT NULL,
          archived BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_kanban_cards (
          id VARCHAR(64) PRIMARY KEY,
          board_id VARCHAR(64) NOT NULL,
          column_id VARCHAR(64) NOT NULL,
          title VARCHAR(256) NOT NULL,
          description TEXT,
          priority VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
          due_date VARCHAR(32),
          labels JSONB,
          checklist JSONB,
          position INT NOT NULL DEFAULT 0,
          archived BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_ai_events (
          id VARCHAR(64) PRIMARY KEY,
          provider_id VARCHAR(64) NOT NULL,
          provider_type VARCHAR(32) NOT NULL,
          agent_id VARCHAR(64) NOT NULL,
          parent_agent_id VARCHAR(64),
          agent_name VARCHAR(128) NOT NULL,
          workspace VARCHAR(128),
          project VARCHAR(128),
          state VARCHAR(32) NOT NULL,
          activity VARCHAR(256),
          tool_name VARCHAR(64),
          duration_ms INT,
          tokens_used INT,
          cost_usd NUMERIC,
          metadata JSONB,
          timestamp TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nexus_control_commands (
          id VARCHAR(64) PRIMARY KEY,
          device_id VARCHAR(64) NOT NULL,
          action_key VARCHAR(128) NOT NULL,
          params JSONB,
          issued_by VARCHAR(64) NOT NULL,
          status VARCHAR(32) NOT NULL,
          result JSONB,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL,
          executed_at TIMESTAMPTZ
        );
        CREATE TABLE IF NOT EXISTS nexus_gaming_sessions (
          id VARCHAR(64) PRIMARY KEY,
          device_id VARCHAR(64) NOT NULL,
          game_name VARCHAR(128) NOT NULL,
          steam_app_id INT,
          started_at TIMESTAMPTZ NOT NULL,
          ended_at TIMESTAMPTZ NOT NULL,
          duration_sec INT NOT NULL DEFAULT 0,
          fps_avg NUMERIC,
          fps_max NUMERIC,
          fps_1pct_low NUMERIC,
          fps_01pct_low NUMERIC,
          stutter_count INT NOT NULL DEFAULT 0,
          gpu_temp_max_c NUMERIC
        );
        CREATE INDEX IF NOT EXISTS idx_nexus_sessions_token_hash ON nexus_sessions (token_hash);
        CREATE INDEX IF NOT EXISTS idx_nexus_sessions_user_id ON nexus_sessions (user_id);
        CREATE INDEX IF NOT EXISTS idx_nexus_devices_status ON nexus_devices (status);
        CREATE INDEX IF NOT EXISTS idx_nexus_incidents_status ON nexus_incidents (status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_nexus_audit_logs_ts ON nexus_audit_logs (timestamp DESC);
        CREATE INDEX IF NOT EXISTS idx_nexus_time_series_metric_ts ON nexus_time_series (metric, timestamp DESC);
        CREATE INDEX IF NOT EXISTS idx_nexus_integrations_type ON nexus_integrations (type);
        CREATE INDEX IF NOT EXISTS idx_nexus_kanban_cards_board ON nexus_kanban_cards (board_id, column_id, position);
        CREATE INDEX IF NOT EXISTS idx_nexus_ai_events_ts ON nexus_ai_events (timestamp DESC);
        CREATE INDEX IF NOT EXISTS idx_nexus_ai_events_agent ON nexus_ai_events (agent_id, timestamp DESC);
        CREATE INDEX IF NOT EXISTS idx_nexus_control_commands_dev ON nexus_control_commands (device_id, status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_nexus_gaming_sessions_ts ON nexus_gaming_sessions (started_at DESC);
      `);
      await client.query('COMMIT;');
      return {
        success: true,
        version: '1.4.0',
        tables: [
          'nexus_meta',
          'nexus_users',
          'nexus_sessions',
          'nexus_devices',
          'nexus_agents',
          'nexus_integrations',
          'nexus_dashboards',
          'nexus_settings',
          'nexus_incidents',
          'nexus_audit_logs',
          'nexus_automations',
          'nexus_time_series',
          'nexus_kanban_boards',
          'nexus_kanban_cards',
          'nexus_ai_events',
          'nexus_control_commands',
          'nexus_gaming_sessions'
        ]
      };
    } catch (err) {
      try { await client.query('ROLLBACK;'); } catch {}
      throw err;
    } finally {
      await client.end();
    }
  }

  async queryPostgres(sql, params = [], databaseUrl = process.env.DATABASE_URL) {
    if (!databaseUrl) throw new Error('DATABASE_URL is not configured for queryPostgres');
    const client = new Client(getPgConfig(databaseUrl));
    await client.connect();
    try {
      const res = await client.query(sql, params);
      return res;
    } finally {
      await client.end();
    }
  }

  exportPostgresDump() {
    const timestamp = new Date().toISOString();
    const escapeSql = (val) => {
      if (val === null || val === undefined) return 'NULL';
      if (typeof val === 'number') return val.toString();
      if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
      return `'${String(val).replace(/'/g, "''")}'`;
    };
    const jsonSql = (obj) => `'${JSON.stringify(obj).replace(/'/g, "''")}'::jsonb`;

    const lines = [
      '-- NEXUS Command Center — PostgreSQL 16 Persistence Dump',
      `-- Generated: ${timestamp}`,
      'BEGIN;',
      '',
      'CREATE TABLE IF NOT EXISTS nexus_meta (',
      '  id VARCHAR(64) PRIMARY KEY,',
      '  version VARCHAR(32) NOT NULL,',
      '  last_backup_at TIMESTAMPTZ,',
      '  updated_at TIMESTAMPTZ NOT NULL',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS nexus_users (',
      '  id VARCHAR(64) PRIMARY KEY,',
      '  username VARCHAR(64) UNIQUE NOT NULL,',
      '  email VARCHAR(128),',
      '  password_hash VARCHAR(256) NOT NULL,',
      '  role VARCHAR(32) NOT NULL,',
      '  kiosk_pin VARCHAR(32),',
      '  created_at TIMESTAMPTZ NOT NULL',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS nexus_sessions (',
      '  id VARCHAR(64) PRIMARY KEY,',
      '  token_hash VARCHAR(128) NOT NULL,',
      '  user_id VARCHAR(64),',
      '  username VARCHAR(64) DEFAULT \'anonymous\',',
      '  role VARCHAR(32) NOT NULL DEFAULT \'VIEWER\',',
      '  created_at TIMESTAMPTZ NOT NULL,',
      '  revoked_at TIMESTAMPTZ',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS nexus_devices (',
      '  id VARCHAR(64) PRIMARY KEY,',
      '  fingerprint VARCHAR(128) UNIQUE NOT NULL,',
      '  device_name VARCHAR(128) NOT NULL,',
      '  platform VARCHAR(32),',
      '  status VARCHAR(32) NOT NULL,',
      '  api_key VARCHAR(128),',
      '  last_metrics JSONB,',
      '  last_heartbeat_at TIMESTAMPTZ,',
      '  created_at TIMESTAMPTZ NOT NULL',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS nexus_dashboards (',
      '  slug VARCHAR(64) PRIMARY KEY,',
      '  name VARCHAR(128) NOT NULL,',
      '  icon VARCHAR(64),',
      '  layout JSONB,',
      '  widgets JSONB,',
      '  updated_at TIMESTAMPTZ NOT NULL',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS nexus_settings (',
      '  key VARCHAR(128) PRIMARY KEY,',
      '  value JSONB NOT NULL,',
      '  updated_at TIMESTAMPTZ NOT NULL',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS nexus_incidents (',
      '  id VARCHAR(64) PRIMARY KEY,',
      '  title VARCHAR(256) NOT NULL,',
      '  description TEXT,',
      '  severity VARCHAR(32) NOT NULL,',
      '  source VARCHAR(64),',
      '  status VARCHAR(32) NOT NULL,',
      '  acknowledged_by VARCHAR(64),',
      '  acknowledged_at TIMESTAMPTZ,',
      '  resolved_by VARCHAR(64),',
      '  resolved_at TIMESTAMPTZ,',
      '  resolution_notes TEXT,',
      '  created_at TIMESTAMPTZ NOT NULL,',
      '  updated_at TIMESTAMPTZ NOT NULL',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS nexus_audit_logs (',
      '  id VARCHAR(64) PRIMARY KEY,',
      '  timestamp TIMESTAMPTZ NOT NULL,',
      '  actor VARCHAR(64) NOT NULL,',
      '  action VARCHAR(128) NOT NULL,',
      '  resource VARCHAR(128),',
      '  result VARCHAR(32) NOT NULL,',
      '  correlation_id VARCHAR(64),',
      '  details JSONB',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS nexus_automations (',
      '  id VARCHAR(64) PRIMARY KEY,',
      '  name VARCHAR(128) NOT NULL,',
      '  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,',
      '  trigger JSONB,',
      '  condition JSONB,',
      '  action_key VARCHAR(64) NOT NULL,',
      '  action_params JSONB,',
      '  execution_count INT NOT NULL DEFAULT 0,',
      '  last_executed_at TIMESTAMPTZ,',
      '  created_at TIMESTAMPTZ NOT NULL',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS nexus_time_series (',
      '  id BIGSERIAL PRIMARY KEY,',
      '  timestamp TIMESTAMPTZ NOT NULL,',
      '  metric VARCHAR(128) NOT NULL,',
      '  value NUMERIC NOT NULL,',
      '  tags JSONB',
      ');',
      ''
    ];

    lines.push(`INSERT INTO nexus_meta (id, version, last_backup_at, updated_at) VALUES ('main', '1.2.0', ${escapeSql(timestamp)}, ${escapeSql(timestamp)}) ON CONFLICT (id) DO UPDATE SET updated_at = EXCLUDED.updated_at, last_backup_at = EXCLUDED.last_backup_at;`);

    const seenUsernames = new Set();
    for (const u of this.storage.data.users || []) {
      const lower = (u.username || '').toLowerCase();
      if (seenUsernames.has(lower)) continue;
      seenUsernames.add(lower);
      lines.push(`DELETE FROM nexus_users WHERE username = ${escapeSql(u.username)} AND id != ${escapeSql(u.id)};`);
      lines.push(`INSERT INTO nexus_users (id, username, email, password_hash, role, kiosk_pin, created_at) VALUES (${escapeSql(u.id)}, ${escapeSql(u.username)}, ${escapeSql(u.email)}, ${escapeSql(u.passwordHash)}, ${escapeSql(u.role)}, ${escapeSql(u.kioskPin)}, ${escapeSql(u.createdAt || timestamp)}) ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, kiosk_pin = EXCLUDED.kiosk_pin;`);
    }

    for (const s of this.storage.data.sessions || []) {
      const u = s.userId && this.storage.data.users ? this.storage.data.users.find(user => user.id === s.userId) : null;
      const sessionUsername = s.username || u?.username || 'anonymous';
      const sessionRole = s.role || u?.role || 'VIEWER';
      lines.push(`INSERT INTO nexus_sessions (id, token_hash, user_id, username, role, created_at, revoked_at) VALUES (${escapeSql(s.id)}, ${escapeSql(s.tokenHash)}, ${escapeSql(s.userId)}, ${escapeSql(sessionUsername)}, ${escapeSql(sessionRole)}, ${escapeSql(s.createdAt || timestamp)}, ${escapeSql(s.revokedAt)}) ON CONFLICT (id) DO UPDATE SET revoked_at = EXCLUDED.revoked_at;`);
    }

    for (const d of this.storage.data.devices || []) {
      const devName = d.deviceName || d.name || 'Unknown Device';
      const fp = d.fingerprint || d.id;
      lines.push(`DELETE FROM nexus_devices WHERE fingerprint = ${escapeSql(fp)} AND id != ${escapeSql(d.id)};`);
      lines.push(`INSERT INTO nexus_devices (id, fingerprint, device_name, platform, status, api_key, last_metrics, last_heartbeat_at, created_at) VALUES (${escapeSql(d.id)}, ${escapeSql(fp)}, ${escapeSql(devName)}, ${escapeSql(d.platform)}, ${escapeSql(d.status || 'PENDING')}, ${escapeSql(d.apiKey)}, ${jsonSql(d.lastMetrics || {})}, ${escapeSql(d.lastHeartbeatAt || d.lastSeenAt)}, ${escapeSql(d.createdAt || timestamp)}) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, last_metrics = EXCLUDED.last_metrics, last_heartbeat_at = EXCLUDED.last_heartbeat_at;`);
    }

    lines.push('CREATE TABLE IF NOT EXISTS nexus_agents (id VARCHAR(64) PRIMARY KEY, name VARCHAR(128) NOT NULL, platform VARCHAR(32), version VARCHAR(32), status VARCHAR(32) NOT NULL, capabilities JSONB, device_id VARCHAR(64), api_key VARCHAR(128), last_ping_at TIMESTAMPTZ, last_telemetry JSONB, created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL);');
    for (const ag of this.storage.data.agents || []) {
      lines.push(`INSERT INTO nexus_agents (id, name, platform, version, status, capabilities, device_id, api_key, last_ping_at, last_telemetry, created_at, updated_at) VALUES (${escapeSql(ag.id)}, ${escapeSql(ag.name)}, ${escapeSql(ag.platform)}, ${escapeSql(ag.version)}, ${escapeSql(ag.status || 'OFFLINE')}, ${jsonSql(ag.capabilities || [])}, ${escapeSql(ag.deviceId)}, ${escapeSql(ag.apiKey)}, ${escapeSql(ag.lastPingAt)}, ${jsonSql(ag.lastTelemetry || {})}, ${escapeSql(ag.createdAt || timestamp)}, ${escapeSql(ag.updatedAt || timestamp)}) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, last_ping_at = EXCLUDED.last_ping_at;`);
    }

    lines.push('CREATE TABLE IF NOT EXISTS nexus_integrations (id VARCHAR(64) PRIMARY KEY, type VARCHAR(64) NOT NULL, name VARCHAR(128) NOT NULL, enabled BOOLEAN NOT NULL DEFAULT TRUE, endpoint VARCHAR(512), config JSONB, encrypted_secret JSONB, poll_interval_sec INT DEFAULT 30, last_tested_at TIMESTAMPTZ, last_status VARCHAR(32), created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL);');
    for (const itg of this.storage.data.integrations || []) {
      lines.push(`INSERT INTO nexus_integrations (id, type, name, enabled, endpoint, config, encrypted_secret, poll_interval_sec, last_tested_at, last_status, created_at, updated_at) VALUES (${escapeSql(itg.id)}, ${escapeSql(itg.type)}, ${escapeSql(itg.name)}, ${itg.enabled ? 'TRUE' : 'FALSE'}, ${escapeSql(itg.endpoint)}, ${jsonSql(itg.config || {})}, ${itg.encryptedSecret ? jsonSql(itg.encryptedSecret) : 'NULL'}, ${Number(itg.pollIntervalSec || 30)}, ${escapeSql(itg.lastTestedAt)}, ${escapeSql(itg.lastStatus || 'UNCONFIGURED')}, ${escapeSql(itg.createdAt || timestamp)}, ${escapeSql(itg.updatedAt || timestamp)}) ON CONFLICT (id) DO UPDATE SET enabled = EXCLUDED.enabled, endpoint = EXCLUDED.endpoint, config = EXCLUDED.config, updated_at = EXCLUDED.updated_at;`);
    }

    for (const dash of this.storage.data.dashboards || []) {
      lines.push(`INSERT INTO nexus_dashboards (slug, name, icon, layout, widgets, updated_at) VALUES (${escapeSql(dash.slug)}, ${escapeSql(dash.name)}, ${escapeSql(dash.icon)}, ${jsonSql(dash.layout || {})}, ${jsonSql(dash.widgets || [])}, ${escapeSql(dash.updatedAt || timestamp)}) ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, widgets = EXCLUDED.widgets, updated_at = EXCLUDED.updated_at;`);
    }

    for (const [k, v] of Object.entries(this.storage.data.settings || {})) {
      lines.push(`INSERT INTO nexus_settings (key, value, updated_at) VALUES (${escapeSql(k)}, ${jsonSql(v)}, ${escapeSql(timestamp)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at;`);
    }

    for (const inc of this.storage.data.incidents || []) {
      lines.push(`INSERT INTO nexus_incidents (id, title, description, severity, source, status, acknowledged_by, acknowledged_at, resolved_by, resolved_at, resolution_notes, created_at, updated_at) VALUES (${escapeSql(inc.id)}, ${escapeSql(inc.title)}, ${escapeSql(inc.description)}, ${escapeSql(inc.severity || 'P3_MEDIUM')}, ${escapeSql(inc.source || 'system')}, ${escapeSql(inc.status || 'OPEN')}, ${escapeSql(inc.acknowledgedBy)}, ${escapeSql(inc.acknowledgedAt)}, ${escapeSql(inc.resolvedBy)}, ${escapeSql(inc.resolvedAt)}, ${escapeSql(inc.resolutionNotes)}, ${escapeSql(inc.createdAt || timestamp)}, ${escapeSql(inc.updatedAt || timestamp)}) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, updated_at = EXCLUDED.updated_at;`);
    }

    for (const aud of this.storage.data.auditLogs || []) {
      lines.push(`INSERT INTO nexus_audit_logs (id, timestamp, actor, action, resource, result, correlation_id, details) VALUES (${escapeSql(aud.id)}, ${escapeSql(aud.timestamp || timestamp)}, ${escapeSql(aud.actor || 'system')}, ${escapeSql(aud.action)}, ${escapeSql(aud.resource)}, ${escapeSql(aud.result || 'SUCCESS')}, ${escapeSql(aud.correlationId)}, ${jsonSql(aud.details || {})}) ON CONFLICT (id) DO NOTHING;`);
    }

    for (const auto of this.storage.data.automations || []) {
      lines.push(`INSERT INTO nexus_automations (id, name, is_enabled, trigger, condition, action_key, action_params, execution_count, last_executed_at, created_at) VALUES (${escapeSql(auto.id)}, ${escapeSql(auto.name)}, ${auto.isEnabled ? 'TRUE' : 'FALSE'}, ${jsonSql(auto.trigger || {})}, ${jsonSql(auto.condition || {})}, ${escapeSql(auto.actionKey)}, ${jsonSql(auto.actionParams || {})}, ${Number(auto.executionCount || 0)}, ${escapeSql(auto.lastExecutedAt)}, ${escapeSql(auto.createdAt || timestamp)}) ON CONFLICT (id) DO UPDATE SET is_enabled = EXCLUDED.is_enabled, execution_count = EXCLUDED.execution_count;`);
    }

    for (const ts of (this.storage.data.timeSeries || []).slice(-1000)) {
      const tsIso = typeof ts.timestamp === 'number' ? new Date(ts.timestamp).toISOString() : ts.timestamp;
      lines.push(`INSERT INTO nexus_time_series (timestamp, metric, value, tags) VALUES (${escapeSql(tsIso)}, ${escapeSql(ts.metric)}, ${Number(ts.value || 0)}, ${jsonSql(ts.tags || {})});`);
    }

    lines.push('COMMIT;');
    return lines.join('\n');
  }

  backupPostgres(destinationPath) {
    const dump = this.exportPostgresDump();
    const destDir = path.dirname(destinationPath);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    fs.writeFileSync(destinationPath, dump, 'utf8');
    this.storage.data._meta.lastBackupAt = new Date().toISOString();
    this.storage.save();
    return {
      success: true,
      backupPath: destinationPath,
      format: 'postgresql_16_sql',
      timestamp: this.storage.data._meta.lastBackupAt,
      sizeBytes: Buffer.byteLength(dump, 'utf8')
    };
  }

  async restorePostgres(sqlOrPath, databaseUrl = process.env.DATABASE_URL) {
    let sqlContent = sqlOrPath;
    if (fs.existsSync(sqlOrPath)) {
      sqlContent = fs.readFileSync(sqlOrPath, 'utf8');
    }
    if (!sqlContent.includes('BEGIN;') || !sqlContent.includes('COMMIT;')) {
      throw new Error('Invalid PostgreSQL dump: missing transaction boundaries');
    }

    if (databaseUrl) {
      try {
        const client = new Client({ ...getPgConfig(databaseUrl), connectionTimeoutMillis: 5000 });
        await client.connect();
        try {
          await client.query(sqlContent);
        } finally {
          await client.end();
        }
      } catch (err) {
        if (process.env.NODE_ENV === 'production' || process.env.NEXUS_MODE === 'PRODUCTION') {
          console.error(`[NexusDatabase] FATAL: PostgreSQL restore failed in PRODUCTION: ${err.message}`);
          throw new Error(`[NexusDatabase] Production PostgreSQL restore failed: ${err.message}`);
        }
        console.warn(`[NexusDatabase] PostgreSQL restore warning: ${err.message}`);
      }
    }

    const userMatches = sqlContent.matchAll(/INSERT INTO nexus_users [^;]+ VALUES \(([^)]+)\)/g);
    for (const m of userMatches) {
      const parts = m[1].split(',').map(s => s.trim().replace(/^'|'$/g, ''));
      if (parts.length >= 5) {
        const [id, username, email, passwordHash, role, kioskPin] = parts;
        if (!this.users.findById(id)) {
          this.storage.data.users.push({ id, username, email: email === 'NULL' ? null : email, passwordHash, role, kioskPin: kioskPin === 'NULL' ? null : kioskPin, createdAt: new Date().toISOString() });
        }
      }
    }

    const sessionMatches = sqlContent.matchAll(/INSERT INTO nexus_sessions [^;]+ VALUES \(([^)]+)\)/g);
    for (const m of sessionMatches) {
      const parts = m[1].split(',').map(s => s.trim().replace(/^'|'$/g, ''));
      if (parts.length >= 5) {
        const [id, tokenHash, userId, username, role] = parts;
        if (!this.storage.data.sessions.find(s => s.id === id)) {
          this.storage.data.sessions.push({
            id,
            tokenHash,
            userId: userId === 'NULL' ? null : userId,
            username: username === 'NULL' ? 'anonymous' : username,
            role: role === 'NULL' ? 'VIEWER' : role,
            createdAt: new Date().toISOString(),
            revokedAt: null
          });
        }
      }
    }

    const deviceMatches = sqlContent.matchAll(/INSERT INTO nexus_devices [^;]+ VALUES \('([^']+)',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)',\s*'([^']*)'/g);
    for (const m of deviceMatches) {
      const [, id, fingerprint, deviceName, platform, status, apiKey] = m;
      if (!this.devices.findById(id)) {
        this.storage.data.devices.push({ id, fingerprint, deviceName, platform, status, apiKey, createdAt: new Date().toISOString() });
      }
    }

    const dashMatches = sqlContent.matchAll(/INSERT INTO nexus_dashboards [^;]+ VALUES \('([^']+)',\s*'([^']+)',\s*'([^']+)'/g);
    for (const m of dashMatches) {
      const [, slug, name, icon] = m;
      if (!this.dashboards.getDashboard(slug)) {
        this.dashboards.saveDashboard(slug, { slug, name, icon, widgets: [] });
      }
    }

    this.storage.save();
    return { success: true, restoredAt: new Date().toISOString() };
  }

  /**
   * Explicit, one-time, idempotent migration of legacy JSON store into PostgreSQL 16.
   * Always creates a timestamped backup of the JSON source before migrating.
   */
  async migrateLegacyJsonToPostgres(legacyJsonPath, databaseUrl = process.env.DATABASE_URL) {
    if (!databaseUrl) throw new Error('DATABASE_URL is required to migrate legacy JSON');
    if (!legacyJsonPath || !fs.existsSync(legacyJsonPath)) {
      return { migrated: false, reason: 'LEGACY_JSON_NOT_FOUND' };
    }
    const backupFile = `${legacyJsonPath}.pre-pg-migration.${Date.now()}.bak`;
    fs.copyFileSync(legacyJsonPath, backupFile);

    const parsed = JSON.parse(fs.readFileSync(legacyJsonPath, 'utf8'));
    await this.runPostgresMigrations(databaseUrl);

    const client = new Client(getPgConfig(databaseUrl));
    await client.connect();
    try {
      const check = await client.query("SELECT id FROM nexus_meta WHERE id = 'legacy_json_migrated';");
      if (check.rows.length > 0) {
        return { migrated: false, alreadyMigrated: true, backupFile };
      }

      const now = new Date().toISOString();
      await client.query('BEGIN;');
      let counts = { users: 0, devices: 0, dashboards: 0, settings: 0, incidents: 0 };

      for (const u of parsed.users || []) {
        if (!u.username || !u.passwordHash) continue;
        await client.query(
          'INSERT INTO nexus_users (id, username, email, password_hash, role, kiosk_pin, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (username) DO NOTHING;',
          [u.id || `usr-${crypto.randomUUID().slice(0, 8)}`, u.username, u.email || null, u.passwordHash, u.role || 'VIEWER', u.kioskPin || null, u.createdAt || now]
        );
        counts.users++;
      }
      for (const d of parsed.devices || []) {
        const fp = d.fingerprint || d.id;
        if (!fp) continue;
        await client.query(
          'INSERT INTO nexus_devices (id, fingerprint, device_name, platform, status, api_key, last_metrics, last_heartbeat_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (fingerprint) DO NOTHING;',
          [d.id || fp, fp, d.name || d.deviceName || fp, d.platform || 'unknown', d.status || 'OFFLINE', d.apiKey || null, JSON.stringify(d.lastMetrics || {}), d.lastHeartbeatAt || d.lastSeenAt || null, d.createdAt || now]
        );
        counts.devices++;
      }
      for (const dash of parsed.dashboards || []) {
        if (!dash.slug) continue;
        await client.query(
          'INSERT INTO nexus_dashboards (slug, name, icon, layout, widgets, updated_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (slug) DO NOTHING;',
          [dash.slug, dash.name || dash.slug, dash.icon || 'LayoutDashboard', JSON.stringify(dash.layout || {}), JSON.stringify(dash.widgets || []), dash.updatedAt || now]
        );
        counts.dashboards++;
      }
      for (const [k, v] of Object.entries(parsed.settings || {})) {
        await client.query(
          'INSERT INTO nexus_settings (key, value, updated_at) VALUES ($1,$2,$3) ON CONFLICT (key) DO NOTHING;',
          [k, JSON.stringify(v), now]
        );
        counts.settings++;
      }
      for (const inc of parsed.incidents || []) {
        if (!inc.id || !inc.title) continue;
        await client.query(
          'INSERT INTO nexus_incidents (id, title, description, severity, source, status, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING;',
          [inc.id, inc.title, inc.description || '', inc.severity || 'P3_MEDIUM', inc.source || 'legacy', inc.status || 'OPEN', inc.createdAt || now, inc.updatedAt || now]
        );
        counts.incidents++;
      }

      await client.query(
        "INSERT INTO nexus_meta (id, version, last_backup_at, updated_at) VALUES ('legacy_json_migrated', '1.3.0', $1, $1) ON CONFLICT (id) DO NOTHING;",
        [now]
      );
      await client.query('COMMIT;');
      return { migrated: true, backupFile, counts };
    } catch (err) {
      try { await client.query('ROLLBACK;'); } catch {}
      throw err;
    } finally {
      await client.end();
    }
  }
}
