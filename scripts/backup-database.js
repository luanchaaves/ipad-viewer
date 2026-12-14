#!/usr/bin/env node
/**
 * NEXUS — Automated Database & State Backup Script
 * Generates an atomic, verified backup of the persistent database and metadata.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NexusDatabase } from '../packages/database/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BACKUPS_DIR = path.resolve(ROOT, 'backups');

if (!fs.existsSync(BACKUPS_DIR)) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

const targetPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(BACKUPS_DIR, `nexus-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);

const db = new NexusDatabase();
const result = db.backup(targetPath);

console.log(`[NEXUS Backup] Atomic backup generated successfully.`);
console.log(`  Destination: ${result.backupPath}`);
console.log(`  Timestamp:   ${result.timestamp}`);
