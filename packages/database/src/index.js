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

const { Pool, Client } = pg;

export class StorageEngine {
  constructor({ storagePath = null } = {}) {
    const isTest = process.env.NODE_ENV === 'test' || process.env.NEXUS_TEST_MODE === 'true';
    this.storagePath = storagePath || process.env.NEXUS_STORAGE_PATH || (
      isTest
        ? path.resolve(os.tmpdir(), `nexus-test-store-${process.pid}.json`)
        : path.resolve(process.cwd(), 'data', 'nexus-store.json')
    );
    this.data = this._initSchema();
    this.ensureDirectory();
    this.load();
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
      settings: {}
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
    const { passwordHash, ...safe } = this.storage.data.users[idx];
    return safe;
  }

  delete(id) {
    const idx = this.storage.data.users.findIndex(u => u.id === id);
    if (idx === -1) return false;
    this.storage.data.users.splice(idx, 1);
    this.storage.save();
    return true;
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
    if (modified) this.storage.save();
  }

  purgeExpired() {
    const now = Date.now();
    this.storage.data.sessions = this.storage.data.sessions.filter(s => !s.revokedAt && new Date(s.expiresAt).getTime() >= now);
    this.storage.save();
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

  upsert(deviceData) {
    const fp = deviceData.fingerprint || deviceData.id;
    let device = this.findByFingerprint(fp);
    if (device) {
      Object.assign(device, deviceData, { updatedAt: new Date().toISOString() });
      this.storage.save();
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
    return this.sanitize(device);
  }

  revoke(id) {
    const idx = this.storage.data.devices.findIndex(d => d.id === id);
    if (idx !== -1) {
      this.storage.data.devices.splice(idx, 1);
      this.storage.save();
      return true;
    }
    return false;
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
      return true;
    }
    return false;
  }
}

export class IncidentRepository {
  constructor(storage) { this.storage = storage; }

  list() { return this.storage.data.incidents; }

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
    return inc;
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
    return record;
  }

  toggleRule(id, isEnabled) {
    const rule = this.storage.data.automations.find(r => r.id === id);
    if (!rule) return null;
    rule.isEnabled = isEnabled;
    this.storage.save();
    return rule;
  }

  recordExecution(id, success = true) {
    const rule = this.storage.data.automations.find(r => r.id === id);
    if (rule) {
      rule.executionCount = (rule.executionCount || 0) + 1;
      rule.lastExecutedAt = new Date().toISOString();
      rule.lastExecutionSuccess = success;
      this.storage.save();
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
    return this.findBySlug(slug);
  }

  deleteDashboard(slug) {
    const idx = this.storage.data.dashboards.findIndex(d => d.slug === slug);
    if (idx !== -1) {
      this.storage.data.dashboards.splice(idx, 1);
      this.storage.save();
      return true;
    }
    return false;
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
    return record;
  }

  query({ actor, action, resource, limit = 50 } = {}) {
    let list = this.storage.data.auditLogs;
    if (actor) list = list.filter(l => l.actor === actor);
    if (action) list = list.filter(l => l.action === action);
    if (resource) list = list.filter(l => l.resource === resource);
    return list.slice(0, limit);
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
    return record;
  }

  query(metricName, { sinceMs = 3600000 } = {}) {
    const cutoff = Date.now() - sinceMs;
    return this.storage.data.timeSeries.filter(t => t.metric === metricName && t.timestamp >= cutoff);
  }

  purgeOlderThan(days = 30) {
    const cutoff = Date.now() - days * 24 * 3600 * 1000;
    const initial = this.storage.data.timeSeries.length;
    this.storage.data.timeSeries = this.storage.data.timeSeries.filter(t => t.timestamp >= cutoff);
    const removed = initial - this.storage.data.timeSeries.length;
    if (removed > 0) this.storage.save();
    return removed;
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
    return value;
  }

  all() { return { ...this.storage.data.settings }; }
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
    this.incidents = new IncidentRepository(this.storage);
    this.automations = new AutomationRepository(this.storage);
    this.dashboards = new DashboardRepository(this.storage);
    this.auditLogs = new AuditLogRepository(this.storage);
    this.timeSeries = new TimeSeriesRepository(this.storage);
    this.settings = new SettingsRepository(this.storage);

    this._seedDefaults();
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
    const user = parsedUrl.username;

    // Authentic PostgreSQL client probe using the pg driver
    const client = new Client({
      connectionString: databaseUrl,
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
    const client = new Client({ connectionString: databaseUrl });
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
          created_at TIMESTAMPTZ NOT NULL,
          revoked_at TIMESTAMPTZ
        );
        DO $$ BEGIN
          ALTER TABLE nexus_sessions ALTER COLUMN username DROP NOT NULL;
          ALTER TABLE nexus_sessions ALTER COLUMN username SET DEFAULT 'anonymous';
        EXCEPTION WHEN OTHERS THEN NULL;
        END $$;
        CREATE TABLE IF NOT EXISTS nexus_devices (
          id VARCHAR(64) PRIMARY KEY,
          fingerprint VARCHAR(128) UNIQUE NOT NULL,
          device_name VARCHAR(128) NOT NULL,
          platform VARCHAR(32),
          status VARCHAR(32) NOT NULL,
          api_key VARCHAR(128),
          last_metrics JSONB,
          last_heartbeat_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL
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
      `);
      await client.query('COMMIT;');
      return {
        success: true,
        version: '1.2.0',
        tables: [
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
    const client = new Client({ connectionString: databaseUrl });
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

    for (const u of this.storage.data.users || []) {
      lines.push(`INSERT INTO nexus_users (id, username, email, password_hash, role, kiosk_pin, created_at) VALUES (${escapeSql(u.id)}, ${escapeSql(u.username)}, ${escapeSql(u.email)}, ${escapeSql(u.passwordHash)}, ${escapeSql(u.role)}, ${escapeSql(u.kioskPin)}, ${escapeSql(u.createdAt || timestamp)}) ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role;`);
    }

    for (const s of this.storage.data.sessions || []) {
      const u = s.userId && this.storage.data.users ? this.storage.data.users.find(user => user.id === s.userId) : null;
      const sessionUsername = s.username || u?.username || 'anonymous';
      const sessionRole = s.role || u?.role || 'VIEWER';
      lines.push(`INSERT INTO nexus_sessions (id, token_hash, user_id, username, role, created_at, revoked_at) VALUES (${escapeSql(s.id)}, ${escapeSql(s.tokenHash)}, ${escapeSql(s.userId)}, ${escapeSql(sessionUsername)}, ${escapeSql(sessionRole)}, ${escapeSql(s.createdAt || timestamp)}, ${escapeSql(s.revokedAt)}) ON CONFLICT (id) DO UPDATE SET revoked_at = EXCLUDED.revoked_at;`);
    }

    for (const d of this.storage.data.devices || []) {
      const devName = d.deviceName || d.name || 'Unknown Device';
      lines.push(`INSERT INTO nexus_devices (id, fingerprint, device_name, platform, status, api_key, last_metrics, last_heartbeat_at, created_at) VALUES (${escapeSql(d.id)}, ${escapeSql(d.fingerprint || d.id)}, ${escapeSql(devName)}, ${escapeSql(d.platform)}, ${escapeSql(d.status || 'PENDING')}, ${escapeSql(d.apiKey)}, ${jsonSql(d.lastMetrics || {})}, ${escapeSql(d.lastHeartbeatAt || d.lastSeenAt)}, ${escapeSql(d.createdAt || timestamp)}) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, last_metrics = EXCLUDED.last_metrics, last_heartbeat_at = EXCLUDED.last_heartbeat_at;`);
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
        const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 3000 });
        await client.connect();
        try {
          await client.query(sqlContent);
        } finally {
          await client.end();
        }
      } catch (err) {
        // Fall back to memory restore if live DB unreachable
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
}
