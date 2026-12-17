#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — SECTION 24: Persistent 168-Hour Continuous Soak Observer
# Install on nexus-core via cron (every 5 minutes):
#   */5 * * * * /opt/nexus/app/infrastructure/proxmox/soak-168h-monitor.sh
# Runs independently of Antigravity and records objective JSONL soak evidence.
# ==============================================================================
set -euo pipefail

NEXUS_HOST="${NEXUS_HOST:-$(hostname -I 2>/dev/null | awk '{print $1}')}"
NEXUS_HOST="${NEXUS_HOST:-127.0.0.1}"
CA_CERT="${CA_CERT:-/opt/nexus/config/certs/ca.crt}"
SOAK_LOG="${SOAK_LOG:-/opt/nexus/logs/soak-168h.jsonl}"

mkdir -p "$(dirname "${SOAK_LOG}")"

TS="$(date -u -Is)"
HTTP_READY="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 --cacert "${CA_CERT}" "https://${NEXUS_HOST}/api/v1/ready" 2>/dev/null || true)"
HTTP_READY="${HTTP_READY:-000}"
PG_OK="$(docker exec nexus-postgres pg_isready -U nexus -d nexus_db >/dev/null 2>&1 && echo true || echo false)"
RESTARTS="$(docker inspect -f '{{.Name}}:{{.RestartCount}}' nexus-core-api nexus-web-pwa nexus-postgres nexus-pg-backup 2>/dev/null | tr '\n' ',' | sed 's/,$//')"
MEM_AVAIL_MB="$(awk '/MemAvailable:/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || echo 0)"
DISK_USED_PCT="$(df -P /opt/nexus | awk 'NR==2 {gsub("%",""); print $5}')"
LOAD_1M="$(awk '{print $1}' /proc/loadavg 2>/dev/null || echo 0)"

printf '{"timestamp":"%s","readyHttp":%s,"postgresReady":%s,"memAvailMb":%s,"diskUsedPct":%s,"load1m":%s,"restarts":"%s"}\n' \
  "${TS}" "${HTTP_READY}" "${PG_OK}" "${MEM_AVAIL_MB}" "${DISK_USED_PCT}" "${LOAD_1M}" "${RESTARTS}" >> "${SOAK_LOG}"
