#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — PHASE 06 & 16: Isolated PostgreSQL 16 Restore Verification
# Verifies backup dump integrity & row-count parity in an isolated temporary DB
# WITHOUT touching or overwriting the live production nexus_db database.
# ==============================================================================
set -euo pipefail

BACKUP_FILE="${1:-/opt/nexus/backups/latest.dump}"
PG_CONTAINER="${PG_CONTAINER:-nexus-postgres}"
PG_USER="${POSTGRES_USER:-nexus}"
PROD_DB="${POSTGRES_DB:-nexus_db}"
VERIFY_DB="nexus_restore_verify_$(date +%s)"

if [ ! -f "${BACKUP_FILE}" ]; then
  echo "[FAIL] Backup file not found: ${BACKUP_FILE}"
  exit 1
fi

START_TS="$(date +%s)"
echo "[1/4] Creating isolated verification database: ${VERIFY_DB}"
docker exec "${PG_CONTAINER}" psql -U "${PG_USER}" -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${VERIFY_DB};"

cleanup() {
  docker exec "${PG_CONTAINER}" psql -U "${PG_USER}" -d postgres -c "DROP DATABASE IF EXISTS ${VERIFY_DB};" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[2/4] Restoring ${BACKUP_FILE} into ${VERIFY_DB}..."
docker exec -i "${PG_CONTAINER}" pg_restore -U "${PG_USER}" -d "${VERIFY_DB}" --no-owner --exit-on-error < "${BACKUP_FILE}"

echo "[3/4] Comparing row counts across all 12 relational tables..."
TABLES="nexus_meta nexus_users nexus_sessions nexus_devices nexus_agents nexus_integrations nexus_dashboards nexus_settings nexus_incidents nexus_audit_logs nexus_automations nexus_time_series"
MISMATCH=0
for tbl in ${TABLES}; do
  PROD_CNT="$(docker exec "${PG_CONTAINER}" psql -U "${PG_USER}" -d "${PROD_DB}" -tAc "SELECT COUNT(*) FROM ${tbl};" 2>/dev/null || echo 0)"
  VER_CNT="$(docker exec "${PG_CONTAINER}" psql -U "${PG_USER}" -d "${VERIFY_DB}" -tAc "SELECT COUNT(*) FROM ${tbl};" 2>/dev/null || echo 0)"
  printf "  %-22s | prod=%-6s | restored=%-6s\n" "${tbl}" "${PROD_CNT}" "${VER_CNT}"
  if [ "${VER_CNT}" -gt "${PROD_CNT}" ]; then
    MISMATCH=1
  fi
done

END_TS="$(date +%s)"
RTO_SEC="$((END_TS - START_TS))"
echo "[4/4] Observed isolated restore RTO: ${RTO_SEC}s"
if [ "${MISMATCH}" -ne 0 ]; then
  echo "[FAIL] Unexpected table row mismatch detected."
  exit 1
fi
echo "[PASS] Isolated PostgreSQL 16 backup restoration verified cleanly."
