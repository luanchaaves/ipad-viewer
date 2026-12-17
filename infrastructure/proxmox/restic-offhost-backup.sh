#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — Encrypted Off-Host Backup via Restic (Ready-to-Activate)
# Replicates PostgreSQL verified dumps + protected config/PKI off the 240 GB SSD
# to any owner-authorized NAS (SFTP/SMB/REST), S3-compatible bucket, or B2 target.
#
# Required env (in /opt/nexus/config/restic.env, chmod 600):
#   RESTIC_REPOSITORY="sftp:backup@<nas-host>:/backups/nexus"  # or s3:...
#   RESTIC_PASSWORD_FILE="/opt/nexus/config/restic.password"   # chmod 600
# Usage:
#   bash /opt/nexus/app/infrastructure/proxmox/restic-offhost-backup.sh
# ==============================================================================
set -euo pipefail

RESTIC_ENV="${RESTIC_ENV:-/opt/nexus/config/restic.env}"
if [ ! -f "${RESTIC_ENV}" ]; then
  echo "[SKIP] ${RESTIC_ENV} not configured yet. Configure an authorized off-host repository before enabling." >&2
  exit 2
fi

# shellcheck disable=SC1090
source "${RESTIC_ENV}"
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY must be set in ${RESTIC_ENV}}"
: "${RESTIC_PASSWORD_FILE:?RESTIC_PASSWORD_FILE must be set in ${RESTIC_ENV}}"

if ! command -v restic >/dev/null 2>&1; then
  echo "[ERROR] restic binary not installed. Run: sudo apt-get install -y restic" >&2
  exit 1
fi

# Initialize repository once if needed
if ! restic snapshots >/dev/null 2>&1; then
  restic init
fi

# Backup latest verified PostgreSQL dump + NEXUS config & Private CA PKI
restic backup \
  --tag nexus-prod \
  /opt/nexus/backups/latest.dump \
  /opt/nexus/config/.env \
  /opt/nexus/config/certs

# Retain 7 daily, 4 weekly, 3 monthly encrypted off-host snapshots
restic forget --prune --keep-daily 7 --keep-weekly 4 --keep-monthly 3
restic check --read-data-subset=5%
echo "[OK] Encrypted off-host backup & integrity check completed."
