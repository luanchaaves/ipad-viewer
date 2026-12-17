#!/usr/bin/env node
/**
 * NEXUS Master Test Suite Runner
 * Executes unit tests, integration tests, security gates, and outputs verification matrix.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const testSuites = [
  { name: 'Security & Cryptography Unit Tests', file: 'tests/unit/security.test.js' },
  { name: 'PKI, X.509 CDP & Binary DER CRL Regression Tests', file: 'tests/unit/pki.test.js' },
  { name: 'Hardened Restic Off-Host Backup Safety Tests', file: 'tests/unit/restic.test.js' },
  { name: 'NEXUS AURA Design System & UI Integrity Tests', file: 'tests/unit/aura_ui.test.js' },
  { name: 'Negative Auth & Brute Force Rate Limiting Tests', file: 'tests/unit/auth-negative.test.js' },
  { name: 'Persistence & Repository Unit Tests', file: 'tests/unit/persistence.test.js' },
  { name: 'Desktop Telemetry Agents Unit Tests', file: 'tests/unit/agents.test.js' },
  { name: 'Core Engines & Math Unit Tests', file: 'tests/unit/engines.test.js' },
  { name: 'INFRA REBORN Integration Unit Tests', file: 'tests/unit/infra_reborn.test.js' },
  { name: 'iPadOS 16 WebKit Memory Soak Tests', file: 'tests/soak/memory-soak.test.js' },
  { name: 'Core API & 16-Module Integration Tests', file: 'tests/integration/api.test.js' },
  { name: 'Production Mode & Targeted Regression Tests', file: 'tests/integration/production_regression.test.js' }
];

console.log('===============================================================');
console.log('  NEXUS — MASTER TEST RUNNER & QUALITY GATE ARBITER');
console.log('===============================================================');

async function runSuite(suite) {
  return new Promise((resolve) => {
    const startTime = Date.now();
    const suiteStoragePath = path.join(os.tmpdir(), `nexus-suite-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
    const proc = spawn(process.execPath, ['--test', path.join(ROOT_DIR, suite.file)], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        NEXUS_STORAGE_PATH: process.env.NEXUS_STORAGE_PATH || suiteStoragePath
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let output = '';
    proc.stdout.on('data', (data) => {
      const str = data.toString();
      output += str;
      if (process.env.CI) {
        process.stdout.write(str);
      }
    });
    proc.stderr.on('data', (data) => {
      const str = data.toString();
      output += str;
      if (process.env.CI) {
        process.stderr.write(str);
      }
    });

    const timeoutTimer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      resolve({
        suite,
        passed: false,
        duration: Date.now() - startTime,
        output: output + `\n[TIMEOUT] Test suite ${suite.name} timed out after 120000ms`,
        code: -1
      });
    }, 120000);

    proc.on('close', (code) => {
      clearTimeout(timeoutTimer);
      try {
        if (fs.existsSync(suiteStoragePath)) fs.unlinkSync(suiteStoragePath);
      } catch {}
      const duration = Date.now() - startTime;
      const passed = code === 0;
      resolve({ suite, passed, duration, output, code });
    });
  });
}

async function main() {
  const results = [];
  let allPassed = true;

  for (const s of testSuites) {
    process.stdout.write(`[-] Running ${s.name}... `);
    const res = await runSuite(s);
    results.push(res);
    if (res.passed) {
      console.log(`[PASS] (${res.duration}ms)`);
    } else {
      console.log(`[FAIL] (Exit code ${res.code})`);
      console.error(res.output);
      allPassed = false;
    }
  }

  console.log('===============================================================');
  console.log('  TEST EXECUTION SUMMARY');
  console.log('===============================================================');
  results.forEach(r => {
    const status = r.passed ? '✓ PASS' : '✗ FAIL';
    console.log(`  ${status.padEnd(8)} | ${r.suite.name.padEnd(42)} | ${r.duration}ms`);
  });

  const totalDuration = results.reduce((acc, r) => acc + r.duration, 0);
  console.log(`\n  Total Execution Time: ${totalDuration}ms`);
  console.log(`  Overall Result:       ${allPassed ? 'ALL TESTS PASSED' : 'TEST FAILURES DETECTED'}`);
  console.log('===============================================================');

  if (!allPassed) {
    process.exit(1);
  }
}

main().catch(err => {
  console.error('[TestRunner] Fatal error:', err);
  process.exit(1);
});
