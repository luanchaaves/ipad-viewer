#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — PHASES 04 & 05: Prepare Ubuntu 24.04 VM & Deploy NEXUS Stack
# Target: VM nexus-core (run with sudo on Ubuntu 24.04 LTS)
# Usage:
#   NEXUS_IP="<vm-ip>" NEXUS_DNS="nexus.home.arpa" REPO_BRANCH="feature/nexus-foundation" \
#   sudo -E bash 03-prepare-ubuntu-nexus.sh
# ==============================================================================
set -euo pipefail

NEXUS_IP="${NEXUS_IP:?NEXUS_IP must be provided}"
NEXUS_DNS="${NEXUS_DNS:-nexus.home.arpa}"
REPO_URL="${REPO_URL:-https://github.com/luanchaaves/ipad-viewer.git}"
REPO_BRANCH="${REPO_BRANCH:-feature/nexus-foundation}"
NEXUS_ROOT="/opt/nexus"

echo "=== [1/7] System Updates, Timezone, NTP & Security Packages ==="
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get -y upgrade
apt-get install -y ca-certificates curl gnupg lsb-release git ufw jq logrotate unattended-upgrades qemu-guest-agent chrony
timedatectl set-timezone America/Sao_Paulo || true
systemctl enable --now chrony qemu-guest-agent

echo "=== [2/7] Installing Official Docker Engine & Compose Plugin ==="
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "${VERSION_CODENAME}") stable" > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

echo "=== [3/7] Configuring Minimal UFW Firewall (SSH + HTTPS/HTTP Only) ==="
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp comment 'NEXUS HTTP redirect & Root CA profile'
ufw allow 443/tcp comment 'NEXUS HTTPS PWA & API'
ufw --force enable
ufw status verbose

echo "=== [4/7] Creating Persistent Production Directories ==="
mkdir -p "${NEXUS_ROOT}"/{app,config/certs,data,backups,logs}
chmod 750 "${NEXUS_ROOT}" "${NEXUS_ROOT}/config"
chmod 700 "${NEXUS_ROOT}/backups"

echo "=== [5/7] Cloning / Updating Authorized Repository (${REPO_BRANCH}) ==="
if [ ! -d "${NEXUS_ROOT}/app/.git" ]; then
  git clone --branch "${REPO_BRANCH}" "${REPO_URL}" "${NEXUS_ROOT}/app"
else
  git -C "${NEXUS_ROOT}/app" fetch origin
  git -C "${NEXUS_ROOT}/app" checkout "${REPO_BRANCH}"
  git -C "${NEXUS_ROOT}/app" pull --ff-only origin "${REPO_BRANCH}"
fi
if [ -n "${EXPECTED_COMMIT:-}" ]; then
  git -C "${NEXUS_ROOT}/app" checkout --detach "${EXPECTED_COMMIT}"
fi
DEPLOYED_COMMIT="$(git -C "${NEXUS_ROOT}/app" rev-parse HEAD)"
echo "[OK] Checked out commit: ${DEPLOYED_COMMIT}"

echo "=== [6/7] Generating Private CA TLS Certificates & High-Entropy Secrets ==="
NEXUS_IP="${NEXUS_IP}" NEXUS_DNS="${NEXUS_DNS}" CERTS_DIR="${NEXUS_ROOT}/config/certs" \
  bash "${NEXUS_ROOT}/app/infrastructure/proxmox/generate-private-ca.sh"

ENV_FILE="${NEXUS_ROOT}/config/.env"
if [ ! -f "${ENV_FILE}" ]; then
  umask 077
  PG_PASS="$(openssl rand -hex 24)"
  JWT_SEC="$(openssl rand -hex 32)"
  ENC_KEY="$(openssl rand -hex 32)"
  ADMIN_PASS="$(openssl rand -base64 20 | tr -d '/+=' | head -c 20)"
  KIOSK_PIN="$(shuf -i 200000-999999 -n 1)"
  PAIR_CODE="nxp-$(openssl rand -hex 8)"

  cat > "${ENV_FILE}" <<EOF
NODE_ENV=production
NEXUS_MODE=PRODUCTION
NEXUS_READ_ONLY_MODE=true
HOST=0.0.0.0
PORT=3000

JWT_SECRET=${JWT_SEC}
NEXUS_ENCRYPTION_KEY=${ENC_KEY}
NEXUS_ADMIN_USERNAME=nexus-admin
NEXUS_ADMIN_PASSWORD=${ADMIN_PASS}
NEXUS_KIOSK_PIN=${KIOSK_PIN}
NEXUS_PAIRING_CODE=${PAIR_CODE}

POSTGRES_USER=nexus
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_DB=nexus_db

NEXUS_CERTS_DIR=${NEXUS_ROOT}/config/certs
NEXUS_BACKUPS_DIR=${NEXUS_ROOT}/backups
BACKUP_INTERVAL_SECONDS=21600
BACKUP_RETENTION_DAYS=7
METRICS_RETENTION_DAYS=30

# Populate below with authorized read-only credentials & authoritative SHA-256 fingerprints:
PROXMOX_USER=nexus-monitor@pve
PROXMOX_NODE_V1_URL=
PROXMOX_NODE_V1_TOKEN_ID=nexus-monitor@pve!nexus-token
PROXMOX_NODE_V1_TOKEN_SECRET=
PROXMOX_NODE_V1_FINGERPRINT=
PROXMOX_NODE_01_URL=
PROXMOX_NODE_01_TOKEN_ID=nexus-monitor@pve!nexus-token
PROXMOX_NODE_01_TOKEN_SECRET=
PROXMOX_NODE_01_FINGERPRINT=
PROXMOX_NODE_03_URL=
PROXMOX_NODE_03_TOKEN_ID=nexus-monitor@pve!nexus-token
PROXMOX_NODE_03_TOKEN_SECRET=
PROXMOX_NODE_03_FINGERPRINT=
UNIFI_CONTROLLER_URL=
UNIFI_USER=nexus-monitor
UNIFI_PASSWORD=
UNIFI_SITE=default
UNIFI_FINGERPRINT=
GITHUB_TOKEN=
GITHUB_OWNER=luanchaaves
OBS_WEBSOCKET_URL=
OBS_WEBSOCKET_PASSWORD=
EOF
  chmod 600 "${ENV_FILE}"
  echo "[OK] Generated high-entropy production credentials at ${ENV_FILE} (chmod 600)."
fi

echo "=== [7/7] Deploying Docker Compose Stack & Verifying Health ==="
cd "${NEXUS_ROOT}/app"
docker compose --env-file "${ENV_FILE}" up -d --build
sleep 8
docker compose --env-file "${ENV_FILE}" ps
curl -fsS --cacert "${NEXUS_ROOT}/config/certs/ca.crt" "https://${NEXUS_IP}/api/v1/ready"
echo ""
echo "[DONE] NEXUS deployed at https://${NEXUS_IP} (commit ${DEPLOYED_COMMIT})."
