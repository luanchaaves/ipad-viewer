#!/usr/bin/env bash
# ==============================================================================
# NEXUS Disaster Recovery & Daily Backup Script
# ==============================================================================
set -euo pipefail

BACKUP_DIR=${1:-"/opt/nexus/backups"}
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
TARGET_ARCHIVE="${BACKUP_DIR}/nexus_backup_${TIMESTAMP}.tar.gz"

mkdir -p "${BACKUP_DIR}"

echo "[-] Creating NEXUS Backup: ${TARGET_ARCHIVE}"

TEMP_DIR=$(mktemp -d)

# 1. Dump PostgreSQL if running
if command -v pg_dumpall >/dev/null 2>&1; then
  echo "[-] Dumping PostgreSQL databases..."
  pg_dumpall -U nexus > "${TEMP_DIR}/nexus_postgres.sql" || true
fi

# 2. Copy Local Configuration & Data
if [ -d "/opt/nexus/data" ]; then
  cp -r /opt/nexus/data "${TEMP_DIR}/data"
fi

# 3. Create compressed archive
tar -czf "${TARGET_ARCHIVE}" -C "${TEMP_DIR}" .
rm -rf "${TEMP_DIR}"

# 4. Prune backups older than 14 days
find "${BACKUP_DIR}" -name "nexus_backup_*.tar.gz" -mtime +14 -delete

echo "[✓] Backup completed successfully: ${TARGET_ARCHIVE}"
