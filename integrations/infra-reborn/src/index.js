import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Known local path on owner's machine
const REAL_LOCAL_PATH = 'C:\\Users\\Luan Chaves\\.gemini\\antigravity\\scratch\\infra-reborn\\reports\\nexus-integration.json';
const FALLBACK_SAMPLE_PATH = path.join(__dirname, '..', 'fixtures', 'nexus-integration.sample.json');

/**
 * Load INFRA REBORN baseline specification
 * Prioritizes local environment file, falls back to sanitized fixture
 */
export function loadBaseline(customPath) {
  let targetPath = customPath;

  if (!targetPath) {
    if (process.env.NODE_ENV !== 'test' && fs.existsSync(REAL_LOCAL_PATH)) {
      targetPath = REAL_LOCAL_PATH;
    } else {
      targetPath = FALLBACK_SAMPLE_PATH;
    }
  }

  try {
    const raw = fs.readFileSync(targetPath, 'utf8');
    const data = JSON.parse(raw);
    return {
      success: true,
      source: targetPath === REAL_LOCAL_PATH ? 'LOCAL_ENVIRONMENT' : 'SANITIZED_FIXTURE',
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
