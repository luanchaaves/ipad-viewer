#!/usr/bin/env bash
# ==============================================================================
# NEXUS Host 3 (pve-03) — Proxmox VE 8 LXC Automated Provisioning Script
# ==============================================================================
# Target: 3rd Mini PC dedicated for NEXUS 24/7 Command Center Host
# Execution: Run on Proxmox VE shell as root
# ==============================================================================

set -euo pipefail

CT_ID=${1:-300}
CT_NAME="nexus-core-node"
STORAGE="local-lvm"
DISK_SIZE="32G"
CORES="4"
MEMORY="4096"
SWAP="2048"
VLAN="4" # V_LAB / Production Infrastructure VLAN
IP_CIDR="${NEXUS_IP:-10.0.12.50}/24"
GATEWAY="${NEXUS_GW:-10.0.12.1}"
TEMPLATE="local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst"

echo "=========================================================="
echo "  NEXUS — Proxmox LXC Node Provisioning"
echo "  Container ID:   ${CT_ID}"
echo "  Hostname:       ${CT_NAME}"
echo "  IP Address:     ${IP_CIDR} (VLAN ${VLAN})"
echo "=========================================================="

# 1. Download Debian 12 template if not present
if ! pveam list local | grep -q "debian-12"; then
  echo "[-] Downloading Debian 12 standard template..."
  pveam update
  pveam download local debian-12-standard_12.7-1_amd64.tar.zst
fi

# 2. Create LXC Container with Nesting enabled (for Docker support)
echo "[-] Creating unprivileged container ${CT_ID}..."
pct create "${CT_ID}" "${TEMPLATE}" \
  --hostname "${CT_NAME}" \
  --cores "${CORES}" \
  --memory "${MEMORY}" \
  --swap "${SWAP}" \
  --rootfs "${STORAGE}:${DISK_SIZE}" \
  --ostype debian \
  --unprivileged 1 \
  --features nesting=1,keyctl=1 \
  --net0 "name=eth0,bridge=vmbr0,tag=${VLAN},ip=${IP_CIDR},gw=${GATEWAY}" \
  --onboot 1 \
  --start 1

echo "[-] Waiting for container network initialization..."
sleep 8

# 3. Provision Docker & Dependencies inside LXC
echo "[-] Installing Docker, Git, and Node.js runtime inside container..."
pct exec "${CT_ID}" -- bash -c "
  apt-get update -y &&
  apt-get install -y curl ca-certificates gnupg lsb-release git &&
  mkdir -p /etc/apt/keyrings &&
  curl -fsSL https://download.docker.com/linux/debian/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg &&
  echo 'deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/debian bookworm stable' | tee /etc/apt/sources.list.d/docker.list > /dev/null &&
  apt-get update -y &&
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin &&
  systemctl enable docker &&
  systemctl start docker
"

echo "=========================================================="
echo "  PROXMOX LXC PROVISIONING COMPLETE!"
echo "  Connect via: pct enter ${CT_ID}"
echo "  Then clone NEXUS and run: docker compose up -d"
echo "=========================================================="
