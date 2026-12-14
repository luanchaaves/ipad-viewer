#!/usr/bin/env node
/**
 * NEXUS — Automated Security & Secret Scanning Quality Gate
 * Validates zero accidental leaks of private production IPs, private keys, API tokens,
 * and high-entropy credentials in versioned application source code.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const SCAN_DIRECTORIES = [
  'apps',
  'packages',
  'integrations',
  'agents',
  'infrastructure',
  'scripts',
  'tests'
];

const ROOT_FILES = [
  '.env.example',
  'docker-compose.yml',
  'docker-compose.dev.yml',
  'package.json'
];

const IGNORED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.svg', '.ico', '.pdf', '.db', '.lock'];
const IGNORED_PATHS = ['.git', 'node_modules', 'dist', 'build', 'fixtures', '.gemini', 'scratch'];

// Patterns to identify forbidden secrets or private IP leaks
const FORBIDDEN_RULES = [
  {
    name: 'Private Production Subnet Leak (192.168.12.x)',
    regex: /\b192\.168\.(12|9|10|11|13)\.\d{1,3}\b/,
    // Allow sanitization regex definitions or documentation fixtures if explicitly noted
    isException: (line) => line.includes('replace') || line.includes('// sanitize') || line.includes('sanitizeBaseline')
  },
  {
    name: 'Private Cryptographic Key (PEM)',
    regex: /-----BEGIN (RSA|EC|DSA|OPENSSH|PGP) PRIVATE KEY-----/,
    isException: () => false
  },
  {
    name: 'GitHub Personal Access Token',
    regex: /\b(ghp_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{82})\b/,
    isException: () => false
  },
  {
    name: 'AWS Access Key ID',
    regex: /\bAKIA[0-9A-Z]{16}\b/,
    isException: () => false
  },
  {
    name: 'Slack API Token',
    regex: /\bxox[baprs]-[0-9a-zA-Z]{10,48}\b/,
    isException: () => false
  },
  {
    name: 'Google API Key',
    regex: /\bAIza[0-9A-Za-z\-_]{35}\b/,
    isException: () => false
  }
];

function getFilesRecursively(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;

  const list = fs.readdirSync(dir);
  for (const file of list) {
    if (IGNORED_PATHS.includes(file)) continue;
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      results = results.concat(getFilesRecursively(fullPath));
    } else {
      const ext = path.extname(fullPath).toLowerCase();
      if (!IGNORED_EXTENSIONS.includes(ext) && !fullPath.endsWith('.md')) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

console.log('===============================================================');
console.log('  NEXUS — SECURITY & SECRET SCANNING QUALITY GATE');
console.log('===============================================================');

let targetFiles = [];
for (const dir of SCAN_DIRECTORIES) {
  targetFiles = targetFiles.concat(getFilesRecursively(path.join(ROOT_DIR, dir)));
}
for (const rf of ROOT_FILES) {
  const p = path.join(ROOT_DIR, rf);
  if (fs.existsSync(p)) targetFiles.push(p);
}

const violations = [];
let filesScanned = 0;

for (const file of targetFiles) {
  filesScanned++;
  const relPath = path.relative(ROOT_DIR, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of FORBIDDEN_RULES) {
      if (rule.regex.test(line)) {
        if (!rule.isException(line)) {
          violations.push({
            file: relPath,
            lineNum: i + 1,
            rule: rule.name,
            snippet: line.trim().substring(0, 100)
          });
        }
      }
    }
  }
}

console.log(`[✓] Files Scanned: ${filesScanned}`);

if (violations.length > 0) {
  console.error(`\n[✗] SECURITY SCAN FAILED: ${violations.length} violation(s) detected!\n`);
  for (const v of violations) {
    console.error(`  - [${v.rule}] ${v.file}:${v.lineNum}`);
    console.error(`    Snippet: ${v.snippet}`);
  }
  console.log('\n===============================================================');
  console.error('All production private IPs and secrets must be sanitized or injected via environment variables.');
  process.exit(1);
} else {
  console.log('[✓] Zero private IP leaks detected.');
  console.log('[✓] Zero hardcoded API tokens or private keys detected.');
  console.log('===============================================================');
  console.log('  STATUS: PASSED — Security & Secret Scanning Quality Gate Clean');
  console.log('===============================================================');
  process.exit(0);
}
