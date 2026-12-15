import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import https from 'node:https';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Known local paths on owner's machine
const REAL_REPORTS_DIR = 'C:\\Users\\Luan Chaves\\.gemini\\antigravity\\scratch\\infra-reborn\\reports';
const REAL_BASELINE_PATH = path.join(REAL_REPORTS_DIR, 'nexus-integration.json');
const REAL_INVENTORY_PATH = path.join(REAL_REPORTS_DIR, 'inventory.json');
const REAL_FINDINGS_PATH = path.join(REAL_REPORTS_DIR, 'findings.json');
const REAL_BACKUPS_PATH = path.join(REAL_REPORTS_DIR, 'real_backup_restore_benchmark.json');

const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures');
const FALLBACK_BASELINE_PATH = path.join(FIXTURES_DIR, 'nexus-integration.sample.json');
const FALLBACK_INVENTORY_PATH = path.join(FIXTURES_DIR, 'inventory.sample.json');
const FALLBACK_FINDINGS_PATH = path.join(FIXTURES_DIR, 'findings.sample.json');
const FALLBACK_BACKUPS_PATH = path.join(FIXTURES_DIR, 'backups.sample.json');

/**
 * Load INFRA REBORN baseline specification
 * Prioritizes local environment file, falls back to sanitized fixture
 */
export function loadBaseline(customPath) {
  let targetPath = customPath;

  if (!targetPath) {
    if (process.env.NODE_ENV !== 'test' && fs.existsSync(REAL_BASELINE_PATH)) {
      targetPath = REAL_BASELINE_PATH;
    } else {
      targetPath = FALLBACK_BASELINE_PATH;
    }
  }

  try {
    const raw = fs.readFileSync(targetPath, 'utf8');
    const data = JSON.parse(raw);
    return {
      success: true,
      source: targetPath === REAL_BASELINE_PATH ? 'LOCAL_ENVIRONMENT' : 'SANITIZED_FIXTURE',
      path: targetPath,
      data
    };
  } catch (err) {
    return {
      success: false,
      error: err.message,
      data: null
    };
  }
}

/**
 * Load INFRA REBORN hardware and VM inventory
 */
export function loadInventory(customPath) {
  let targetPath = customPath;

  if (!targetPath) {
    if (process.env.NODE_ENV !== 'test' && fs.existsSync(REAL_INVENTORY_PATH)) {
      targetPath = REAL_INVENTORY_PATH;
    } else {
      targetPath = FALLBACK_INVENTORY_PATH;
    }
  }

  try {
    const raw = fs.readFileSync(targetPath, 'utf8');
    const data = JSON.parse(raw);
    return {
      success: true,
      source: targetPath === REAL_INVENTORY_PATH ? 'LOCAL_ENVIRONMENT' : 'SANITIZED_FIXTURE',
      path: targetPath,
      data
    };
  } catch (err) {
    return {
      success: false,
      error: err.message,
      data: null
    };
  }
}

/**
 * Load INFRA REBORN audit findings and security closures
 */
export function loadFindings(customPath) {
  let targetPath = customPath;

  if (!targetPath) {
    if (process.env.NODE_ENV !== 'test' && fs.existsSync(REAL_FINDINGS_PATH)) {
      targetPath = REAL_FINDINGS_PATH;
    } else {
      targetPath = FALLBACK_FINDINGS_PATH;
    }
  }

  try {
    const raw = fs.readFileSync(targetPath, 'utf8');
    const data = JSON.parse(raw);
    return {
      success: true,
      source: targetPath === REAL_FINDINGS_PATH ? 'LOCAL_ENVIRONMENT' : 'SANITIZED_FIXTURE',
      path: targetPath,
      data
    };
  } catch (err) {
    return {
      success: false,
      error: err.message,
      data: null
    };
  }
}

/**
 * Load INFRA REBORN real backup and restore benchmarks
 */
export function loadBackups(customPath) {
  let targetPath = customPath;

  if (!targetPath) {
    if (process.env.NODE_ENV !== 'test' && fs.existsSync(REAL_BACKUPS_PATH)) {
      targetPath = REAL_BACKUPS_PATH;
    } else {
      targetPath = FALLBACK_BACKUPS_PATH;
    }
  }

  try {
    const raw = fs.readFileSync(targetPath, 'utf8');
    const data = JSON.parse(raw);
    return {
      success: true,
      source: targetPath === REAL_BACKUPS_PATH ? 'LOCAL_ENVIRONMENT' : 'SANITIZED_FIXTURE',
      path: targetPath,
      data: Array.isArray(data) ? data : (data.benchmarks || [])
    };
  } catch (err) {
    return {
      success: false,
      error: err.message,
      data: []
    };
  }
}

/**
 * Probe a TCP port with high-resolution latency measurement (Read-only)
 */
export function probeTcpPort(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    const socket = new net.Socket();
    socket.setTimeout(timeoutMs);

    socket.on('connect', () => {
      const diffMs = Number(process.hrtime.bigint() - start) / 1e6;
      socket.destroy();
      resolve({
        host,
        port,
        open: true,
        latencyMs: Math.round(diffMs * 10) / 10,
        status: 'ONLINE',
        testedAt: new Date().toISOString()
      });
    });

    socket.on('timeout', () => {
      socket.destroy();
      resolve({
        host,
        port,
        open: false,
        latencyMs: null,
        status: 'TIMEOUT',
        testedAt: new Date().toISOString()
      });
    });

    socket.on('error', (err) => {
      socket.destroy();
      resolve({
        host,
        port,
        open: false,
        latencyMs: null,
        status: 'OFFLINE',
        error: err.message,
        testedAt: new Date().toISOString()
      });
    });

    try {
      socket.connect(port, host);
    } catch (err) {
      resolve({
        host,
        port,
        open: false,
        latencyMs: null,
        status: 'ERROR',
        error: err.message,
        testedAt: new Date().toISOString()
      });
    }
  });
}

/**
 * Probe an HTTP/HTTPS endpoint with latency (Read-only)
 */
export function probeHttpEndpoint(urlStr, timeoutMs = 2000) {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(urlStr);
      const isHttps = parsed.protocol === 'https:';
      const client = isHttps ? https : http;
      const start = process.hrtime.bigint();

      const req = client.request(parsed, {
        method: 'GET',
        timeout: timeoutMs,
        rejectUnauthorized: false
      }, (res) => {
        const diffMs = Number(process.hrtime.bigint() - start) / 1e6;
        let body = '';
        res.on('data', chunk => {
          if (body.length < 2048) body += chunk;
        });
        res.on('end', () => {
          resolve({
            url: urlStr,
            statusCode: res.statusCode,
            latencyMs: Math.round(diffMs * 10) / 10,
            status: res.statusCode < 500 ? 'ONLINE' : 'DEGRADED',
            bodyPreview: body.slice(0, 500),
            testedAt: new Date().toISOString()
          });
        });
      });

      req.on('timeout', () => {
        req.destroy();
        resolve({
          url: urlStr,
          statusCode: null,
          latencyMs: null,
          status: 'TIMEOUT',
          testedAt: new Date().toISOString()
        });
      });

      req.on('error', (err) => {
        resolve({
          url: urlStr,
          statusCode: null,
          latencyMs: null,
          status: 'OFFLINE',
          error: err.message,
          testedAt: new Date().toISOString()
        });
      });

      req.end();
    } catch (err) {
      resolve({
        url: urlStr,
        statusCode: null,
        latencyMs: null,
        status: 'ERROR',
        error: err.message,
        testedAt: new Date().toISOString()
      });
    }
  });
}

/**
 * Sanitize baseline data for public or kiosk views
 */
export function sanitizeBaseline(data) {
  if (!data) return null;
  // Deep clone and replace all occurrences of private IP ranges and MAC addresses
  let jsonStr = JSON.stringify(data);
  jsonStr = jsonStr.replace(/\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/g, 'xxx.xxx.xxx.xxx');
  jsonStr = jsonStr.replace(/[a-f0-9]{2}:[a-f0-9]{2}:[a-f0-9]{2}:[a-f0-9]{2}:[a-f0-9]{2}:[a-f0-9]{2}/gi, 'xx:xx:xx:xx:xx:xx');
  
  return JSON.parse(jsonStr);
}

/**
 * Detect drift between INFRA REBORN Baseline and live observed state
 */
export function detectDrift(baseline, liveNodes = []) {
  const drifts = [];
  if (!baseline?.nodes) return drifts;

  for (const expectedNode of baseline.nodes) {
    const live = liveNodes.find(n => n.name === expectedNode.name || n.id === expectedNode.id);
    if (!live) {
      drifts.push({
        type: 'NODE_MISSING',
        severity: 'HIGH',
        nodeId: expectedNode.id,
        message: `Node ${expectedNode.name} defined in INFRA REBORN baseline is not reporting.`
      });
      continue;
    }

    // Check workloads
    if (expectedNode.workloads) {
      for (const expectedWl of expectedNode.workloads) {
        const liveWl = live.workloads?.find(w => w.vmid === expectedWl.vmid);
        if (!liveWl) {
          drifts.push({
            type: 'WORKLOAD_MISSING',
            severity: 'MEDIUM',
            nodeId: expectedNode.id,
            vmid: expectedWl.vmid,
            message: `Workload ${expectedWl.name} (VMID ${expectedWl.vmid}) missing on ${expectedNode.name}.`
          });
        } else if (liveWl.status !== expectedWl.status) {
          drifts.push({
            type: 'WORKLOAD_STATUS_DRIFT',
            severity: 'MEDIUM',
            nodeId: expectedNode.id,
            vmid: expectedWl.vmid,
            message: `Workload ${expectedWl.name} status is ${liveWl.status}, expected ${expectedWl.status}.`
          });
        }
      }
    }
  }

  return drifts;
}
