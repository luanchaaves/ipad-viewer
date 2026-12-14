#!/usr/bin/env bash
# ==============================================================================
# NEXUS Disaster Recovery — Restore Script
# ==============================================================================
set -euo pipefail

ARCHIVE_PATH=${1:-""}

if [ -z "${ARCHIVE_PATH}" ] || [ ! -f "${ARCHIVE_PATH}" ]; then
  echo "Error: Usage: $0 <path-to-nexus_backup_*.tar.gz>"
  exit 1
fi

echo "[-] Restoring NEXUS from: ${ARCHIVE_PATH}"

TEMP_DIR=$(mktemp -d)
tar -xzf "${ARCHIVE_PATH}" -C "${TEMP_DIR}"

# 1. Restore local data
if [ -d "${TEMP_DIR}/data" ]; then
  mkdir -p /opt/nexus/data
  cp -r "${TEMP_DIR}/data/"* /opt/nexus/data/
fi

# 2. Restore PostgreSQL if present
if [ -f "${TEMP_DIR}/nexus_postgres.sql" ] && command -v psql >/dev/null 2>&1; then
  echo "[-] Restoring PostgreSQL database..."
  psql -U nexus < "${TEMP_DIR}/nexus_postgres.sql"
fi

rm -rf "${TEMP_DIR}"

echo "[✓] Restoration completed successfully."
