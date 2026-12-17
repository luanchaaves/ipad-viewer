/**
 * NEXUS — Monitoring & Telemetry Processing Engine
 */
import tls from 'node:tls';
import net from 'node:net';

/**
 * Fixed-size Ring Buffer for memory-safe telemetry streams
 */
export class RingBuffer {
  constructor(capacity = 60) {
    this.capacity = capacity;
    this.buffer = new Array(capacity);
    this.head = 0;
    this.size = 0;
  }

  push(item) {
    this.buffer[this.head] = item;
    this.head = (this.head + 1) % this.capacity;
    if (this.size < this.capacity) {
      this.size++;
    }
  }

  toArray() {
    const result = new Array(this.size);
    let idx = (this.head - this.size + this.capacity) % this.capacity;
    for (let i = 0; i < this.size; i++) {
      result[i] = this.buffer[idx];
      idx = (idx + 1) % this.capacity;
    }
    return result;
  }

  latest() {
    if (this.size === 0) return null;
    const lastIdx = (this.head - 1 + this.capacity) % this.capacity;
    return this.buffer[lastIdx];
  }

  clear() {
    this.buffer = new Array(this.capacity);
    this.head = 0;
    this.size = 0;
  }
}

/**
 * Simple Downsampling Algorithm to minimize payload sent to iPad
 */
export function downsample(samples, targetCount = 30) {
  if (!Array.isArray(samples) || samples.length <= targetCount) {
    return samples;
  }

  const result = [];
  const step = samples.length / targetCount;

  for (let i = 0; i < targetCount; i++) {
    const start = Math.floor(i * step);
    const end = Math.min(Math.floor((i + 1) * step), samples.length);
    let sum = 0;
    let count = 0;

    for (let j = start; j < end; j++) {
      const val = typeof samples[j] === 'number' ? samples[j] : samples[j]?.value;
      if (typeof val === 'number') {
        sum += val;
        count++;
      }
    }

    const avg = count > 0 ? sum / count : 0;
    result.push(avg);
  }

  return result;
}

/**
 * Calculate Overall Operational Health Score (0 - 100%)
 * Transparent methodology based on weighted components
 */
export function calculateHealthScore({
  hosts = [],
  vms = [],
  applications = [],
  activeIncidents = [],
  unauthenticatedHosts = 0,
  networkUnavailable = false
}) {
  let score = 100;

  // Transparent deduction for all active incidents
  const criticalIncidents = activeIncidents.filter(i => i.severity === 'P1_CRITICAL' || i.severity === 'P1');
  const highIncidents = activeIncidents.filter(i => i.severity === 'P2_HIGH' || i.severity === 'P2');
  const mediumIncidents = activeIncidents.filter(i => i.severity === 'P3_MEDIUM' || i.severity === 'P3' || i.severity === 'MEDIUM');
  const lowIncidents = activeIncidents.filter(i => i.severity === 'P4_LOW' || i.severity === 'P4' || i.severity === 'LOW');
  const otherIncidents = activeIncidents.length - (criticalIncidents.length + highIncidents.length + mediumIncidents.length + lowIncidents.length);

  score -= criticalIncidents.length * 30;
  score -= highIncidents.length * 15;
  score -= mediumIncidents.length * 8;
  score -= lowIncidents.length * 3;
  if (otherIncidents > 0) {
    score -= otherIncidents * 5;
  }

  // If there are any active incidents, health score must never report 100%
  if (activeIncidents.length > 0 && score >= 100) {
    score = 97;
  }

  // Host availability & degraded/unauthenticated penalty (absence of incidents != 100% health)
  const offlineHosts = hosts.filter(h => h.status === 'OFFLINE' || h.status === 'DOWN' || h.status === 'DISCONNECTED');
  const degradedHosts = hosts.filter(h => h.status === 'DEGRADED');
  if (hosts.length > 0) {
    score -= (offlineHosts.length / hosts.length) * 25;
    score -= (degradedHosts.length / hosts.length) * 12;
  }
  if (unauthenticatedHosts > 0 && hosts.length > 0) {
    score -= Math.min(12, Math.round((unauthenticatedHosts / hosts.length) * 12));
  }
  if (networkUnavailable) {
    score -= 6;
  }

  // Application availability penalty
  const unhealthyApps = applications.filter(a =>
    a.status === 'DOWN' || a.status === 'DEGRADED' ||
    a.healthStatus === 'DOWN' || a.healthStatus === 'DEGRADED'
  );
  if (applications.length > 0) {
    score -= (unhealthyApps.length / applications.length) * 25;
  }

  // Clamp between 0 and 100
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Real Application Health Check Scheduler
 * Probes HTTP, HTTPS, TCP, and TLS certificates without fabrication.
 */
export class HealthCheckScheduler {
  constructor({ onIncidentCreated = null, onStateTransition = null } = {}) {
    this.targets = new Map();
    this.onIncidentCreated = onIncidentCreated;
    this.onStateTransition = onStateTransition;
  }

  registerTarget({ id, name, url, type = 'HTTPS', intervalMs = 30000, timeoutMs = 5000, maxConsecutiveFailures = 3, serviceStage = 'PUBLISHED' }) {
    this.targets.set(id, {
      id,
      name,
      url,
      type, // HTTP, HTTPS, TCP, TLS
      serviceStage, // PUBLISHED, DEVELOPMENT, UNAVAILABLE
      intervalMs,
      timeoutMs,
      maxConsecutiveFailures,
      status: 'UNKNOWN',
      httpCode: null,
      latencyMs: null,
      consecutiveFailures: 0,
      totalChecks: 0,
      successfulChecks: 0,
      uptimePct: null, // Calculated exclusively from accumulated real probes
      tlsExpiryDays: null,
      lastCheckAt: null,
      error: null
    });
  }

  async probeTarget(id) {
    const target = this.targets.get(id);
    if (!target) return null;

    const startTime = Date.now();
    let passed = false;
    let code = null;
    let errorMsg = null;

    try {
      if (target.type === 'HTTP' || target.type === 'HTTPS') {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), target.timeoutMs);
        const res = await fetch(target.url, {
          method: 'GET',
          signal: controller.signal,
          headers: { 'User-Agent': 'NEXUS-Supervision-Engine/1.0' }
        });
        clearTimeout(timeoutId);
        code = res.status;
        passed = res.status >= 200 && res.status < 400;
        if (target.type === 'HTTPS' && passed) {
          target.tlsExpiryDays = await this._probeTlsExpiry(target.url, Math.min(target.timeoutMs, 3000));
        }
      } else if (target.type === 'TCP') {
        passed = await this._probeTcp(target.url, target.timeoutMs);
        code = passed ? 200 : 503;
      }
    } catch (err) {
      passed = false;
      errorMsg = err.message;
    }

    const latencyMs = Date.now() - startTime;
    target.totalChecks++;
    if (passed) target.successfulChecks++;

    target.lastCheckAt = new Date().toISOString();
    target.latencyMs = latencyMs;
    target.httpCode = code;
    target.error = errorMsg;
    target.uptimePct = parseFloat(((target.successfulChecks / target.totalChecks) * 100).toFixed(2));

    const prevStatus = target.status;
    if (passed) {
      target.status = 'HEALTHY';
      target.consecutiveFailures = 0;
    } else {
      target.consecutiveFailures++;
      target.status = target.consecutiveFailures >= target.maxConsecutiveFailures ? 'DOWN' : 'DEGRADED';
      
      if (target.consecutiveFailures >= target.maxConsecutiveFailures && this.onIncidentCreated) {
        this.onIncidentCreated({
          targetId: target.id,
          name: target.name,
          url: target.url,
          error: errorMsg || `HTTP ${code}`,
          consecutiveFailures: target.consecutiveFailures
        });
      }
    }

    if (prevStatus !== target.status && this.onStateTransition) {
      this.onStateTransition({ target: { ...target }, previousStatus: prevStatus, newStatus: target.status });
    }

    return target;
  }

  _probeTcp(hostPort, timeoutMs) {
    return new Promise((resolve) => {
      const [host, port] = hostPort.split(':');
      const socket = new net.Socket();
      socket.setTimeout(timeoutMs);

      socket.on('connect', () => {
        socket.destroy();
        resolve(true);
      });

      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });

      socket.on('error', () => {
        socket.destroy();
        resolve(false);
      });

      socket.connect(parseInt(port || '80', 10), host);
    });
  }

  _probeTlsExpiry(urlStr, timeoutMs = 3000) {
    return new Promise((resolve) => {
      try {
        const u = new URL(urlStr);
        const port = parseInt(u.port, 10) || 443;
        const socket = tls.connect({ host: u.hostname, port, servername: u.hostname, rejectUnauthorized: true }, () => {
          try {
            const cert = socket.getPeerCertificate();
            socket.end();
            if (cert && cert.valid_to) {
              const days = Math.floor((new Date(cert.valid_to).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
              return resolve(Number.isFinite(days) ? days : null);
            }
            resolve(null);
          } catch {
            socket.destroy();
            resolve(null);
          }
        });
        socket.setTimeout(timeoutMs, () => { socket.destroy(); resolve(null); });
        socket.on('error', () => { socket.destroy(); resolve(null); });
      } catch {
        resolve(null);
      }
    });
  }

  getAllResults() {
    return Array.from(this.targets.values());
  }

  async probeAll() {
    const ids = Array.from(this.targets.keys());
    return Promise.all(ids.map(id => this.probeTarget(id).catch(() => null)));
  }

  start(intervalMs = 60000) {
    this.stop();
    // Run initial non-blocking probe cycle immediately so /api/v1/applications has live data at boot
    this.probeAll().catch(() => {});
    this._timer = setInterval(() => {
      this.probeAll().catch(() => {});
    }, intervalMs);
    if (typeof this._timer.unref === 'function') {
      this._timer.unref();
    }
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }
}
