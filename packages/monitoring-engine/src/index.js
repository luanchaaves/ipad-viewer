/**
 * NEXUS — Monitoring & Telemetry Processing Engine
 */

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
  activeIncidents = []
}) {
  let score = 100;

  // Deduction for critical incidents
  const criticalIncidents = activeIncidents.filter(i => i.severity === 'P1_CRITICAL');
  const highIncidents = activeIncidents.filter(i => i.severity === 'P2_HIGH');
  score -= criticalIncidents.length * 30;
  score -= highIncidents.length * 15;

  // Host availability penalty
  const offlineHosts = hosts.filter(h => h.status === 'OFFLINE' || h.status === 'DOWN');
  if (hosts.length > 0) {
    score -= (offlineHosts.length / hosts.length) * 25;
  }

  // VM availability penalty
  const stoppedVms = vms.filter(v => v.status === 'stopped' || v.status === 'error');
  if (vms.length > 0) {
    score -= (stoppedVms.length / vms.length) * 15;
  }

  // Application health penalty
  const downApps = applications.filter(a => a.healthStatus === 'DOWN' || a.healthStatus === 'DEGRADED');
  if (applications.length > 0) {
    score -= (downApps.length / applications.length) * 20;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}
