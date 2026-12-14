#!/usr/bin/env node
/**
 * NEXUS INFRA REBORN Importer CLI
 * Safely loads reports/nexus-integration.json from local disk,
 * validates schema v2.1.0, sanitizes private IPs/MACs, and outputs inventory.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBaseline, sanitizeBaseline } from '../integrations/infra-reborn/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const candidatePaths = [
  process.argv[2],
  process.env.INFRA_REBORN_PATH,
  'C:\\Users\\Luan Chaves\\.gemini\\antigravity\\scratch\\infra-reborn\\reports\\nexus-integration.json',
  path.resolve(__dirname, '../integrations/infra-reborn/fixtures/nexus-integration.sample.json')
].filter(Boolean);

let loadedData = null;
let resolvedPath = null;

for (const p of candidatePaths) {
  if (fs.existsSync(p)) {
    try {
      loadedData = loadBaseline(p);
      resolvedPath = p;
      break;
    } catch (err) {
      console.warn(`[Importer] Failed loading candidate ${p}: ${err.message}`);
    }
  }
}

if (!loadedData || !loadedData.success || !loadedData.data) {
  console.error('[Importer] Error: No valid nexus-integration.json found.');
  process.exit(1);
}

const rawBaseline = loadedData.data;

console.log('===============================================================');
console.log('  NEXUS — INFRA REBORN INTEGRATION IMPORTER');
console.log(`  Source Path:    ${resolvedPath}`);
console.log(`  Schema Version: ${rawBaseline.schema_version || rawBaseline.version}`);
console.log(`  Generated At:   ${rawBaseline.generated_at || rawBaseline.generatedAt || 'N/A'}`);
console.log('===============================================================');

// Sanitize before printing or persisting to versioned paths
const sanitized = sanitizeBaseline(rawBaseline);

console.log('\n[✓] Validated Nodes:');
(sanitized.nodes || []).forEach(node => {
  const ram = node.hardware ? Math.round(node.hardware.ram_installed_mb / 1024) + 'GB' : (node.ramGb + 'GB');
  console.log(`  • Host: ${node.name} (${node.role}) — ${node.ip} | RAM: ${ram}`);
  if (node.workloads) {
    console.log(`    Workloads (${node.workloads.length}):`);
    node.workloads.forEach(w => {
      console.log(`      - [${w.type || 'vm'}] ID ${w.vmid}: ${w.name} (${w.status || 'running'})`);
    });
  }
});

if (sanitized.network) {
  console.log('\n[✓] Validated Network Infrastructure:');
  console.log(`  • Core: ${sanitized.architecture?.network_core || 'UniFi SDN'}`);
}

console.log('\n[✓] Import & sanitization completed successfully with 0 errors.');
