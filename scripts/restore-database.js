#!/usr/bin/env node
/**
 * NEXUS — Automated Database & State Restore Script
 * Restores the persistent database and schemas from a specified or latest verified backup.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NexusDatabase } from '../packages/database/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BACKUPS_DIR = path.resolve(ROOT, 'backups');

let sourcePath = process.argv[2] ? path.resolve(process.argv[2]) : null;

if (!sourcePath && fs.existsSync(BACKUPS_DIR)) {
  const files = fs.readdirSync(BACKUPS_DIR)
    .filter(f => f.startsWith('nexus-backup-') && f.endsWith('.json'))
    .sort()
    .reverse();
  if (files.length > 0) {
    sourcePath = path.resolve(BACKUPS_DIR, files[0]);
  }
}

if (!sourcePath || !fs.existsSync(sourcePath)) {
  console.error(`[NEXUS Restore] Error: No valid backup file found to restore from.`);
  process.exit(1);
}

const db = new NexusDatabase();
const result = db.restore(sourcePath);

console.log(`[NEXUS Restore] Database successfully restored.`);
console.log(`  Source:     ${sourcePath}`);
console.log(`  RestoredAt: ${result.restoredAt}`);
