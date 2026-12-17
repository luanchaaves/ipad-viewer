#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — Hardened Encrypted Off-Host Backup via Restic
# Safety guarantees:
#   1. Validates explicit RESTIC_AUTHORIZED_DEST=true & authorized repository URI scheme
#   2. Runs `restic cat config` and strictly distinguishes:
#        - missing repository (only initializes if RESTIC_ALLOW_INIT=true)
#        - authentication / network / permission errors (ABORTS immediately; NEVER auto-inits!)
#   3. Executes `restic forget --prune` ONLY AFTER BOTH `restic backup` AND `restic check` pass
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

if [ "${RESTIC_AUTHORIZED_DEST:-false}" != "true" ]; then
  echo "[FATAL] RESTIC_AUTHORIZED_DEST must be explicitly set to 'true' in ${RESTIC_ENV} before running backup or prune." >&2
  exit 4
fi

# Verify repository URI matches an authorized scheme (never arbitrary/malformed destination)
case "${RESTIC_REPOSITORY}" in
  sftp:*|s3:*|rest:*|b2:*|rclone:*|/mnt/*)
    ;;
  *)
    echo "[FATAL] Unauthorized or unrecognized RESTIC_REPOSITORY scheme: ${RESTIC_REPOSITORY}" >&2
    exit 5
    ;;
esac

if [ ! -f "${RESTIC_PASSWORD_FILE}" ]; then
  echo "[FATAL] RESTIC_PASSWORD_FILE does not exist: ${RESTIC_PASSWORD_FILE}" >&2
  exit 6
fi

if ! command -v restic >/dev/null 2>&1; then
  echo "[ERROR] restic binary not installed. Run: sudo apt-get install -y restic" >&2
  exit 1
fi

# Strictly differentiate missing repository from auth/network/permission failures
set +e
CAT_OUT="$(restic cat config 2>&1)"
CAT_RC=$?
set -e

if [ "${CAT_RC}" -ne 0 ]; then
  if echo "${CAT_OUT}" | grep -Eqi "Is there a repository at the following location|repository does not exist|config file.*does not exist"; then
    if [ "${RESTIC_ALLOW_INIT:-false}" = "true" ]; then
      echo "[INIT] Confirmed repository does not exist and RESTIC_ALLOW_INIT=true. Initializing repository..."
      restic init
    else
      echo "[FATAL] Repository does not exist at ${RESTIC_REPOSITORY}. Set RESTIC_ALLOW_INIT=true once to initialize intentionally." >&2
      exit 3
    fi
  else
    echo "[FATAL] Repository check failed (auth, connectivity, or permission error — refusing auto-init & prune): ${CAT_OUT}" >&2
    exit 1
  fi
fi

# Backup latest verified PostgreSQL dump + NEXUS config & Private CA PKI
restic backup \
  --tag nexus-prod \
  /opt/nexus/backups/latest.dump \
  /opt/nexus/config/.env \
  /opt/nexus/config/certs

# Verify integrity BEFORE executing any destructive prune
restic check --read-data-subset=5%

# Only prune after confirmed authorized destination + successful backup + successful check
restic forget --prune --keep-daily 7 --keep-weekly 4 --keep-monthly 3
echo "[OK] Encrypted off-host backup, verification, and retention pruning completed."
