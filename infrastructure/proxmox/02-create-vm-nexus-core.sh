#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — PHASE 03: Provision Dedicated VM 100 (nexus-core) on pve-03
# Usage:
#   VM_IP="<static-ip>" VM_GW="<gateway>" VM_DNS="<dns-ip>" SSH_PUBKEY_FILE="/root/.ssh/id_ed25519.pub" \
#   bash 02-create-vm-nexus-core.sh
# ==============================================================================
set -euo pipefail

VMID="${VMID:-100}"
VM_NAME="${VM_NAME:-nexus-core}"
STORAGE="${STORAGE:-local-lvm}"
BRIDGE="${BRIDGE:-vmbr0}"
VM_IP="${VM_IP:?VM_IP must be set (without CIDR, e.g. from operator env)}"
VM_CIDR="${VM_CIDR:-24}"
VM_GW="${VM_GW:?VM_GW must be set}"
VM_DNS="${VM_DNS:-1.1.1.1}"
CI_USER="${CI_USER:-nexusadmin}"
SSH_PUBKEY_FILE="${SSH_PUBKEY_FILE:?SSH_PUBKEY_FILE path must be provided}"

IMAGE_DIR="/var/lib/vz/template/iso"
IMAGE_NAME="noble-server-cloudimg-amd64.img"
IMAGE_URL="https://cloud-images.ubuntu.com/noble/current/${IMAGE_NAME}"
SHA256_URL="https://cloud-images.ubuntu.com/noble/current/SHA256SUMS"

if [ ! -f "${SSH_PUBKEY_FILE}" ]; then
  echo "[ABORT] SSH public key not found: ${SSH_PUBKEY_FILE}"
  exit 1
fi

if qm status "${VMID}" >/dev/null 2>&1; then
  echo "[ABORT] VMID ${VMID} already exists on this host. Refusing to overwrite."
  exit 1
fi

echo "=== [1/5] Checking IP Availability (ARP + ICMP) for ${VM_IP} ==="
if arping -c 3 -w 3 -I "${BRIDGE}" "${VM_IP}" >/dev/null 2>&1 || ping -c 2 -W 1 "${VM_IP}" >/dev/null 2>&1; then
  echo "[ABORT] IP address ${VM_IP} responded to ARP/ICMP! Choose an unused address before proceeding."
  exit 1
fi
echo "[OK] No ARP or ICMP response observed for ${VM_IP}."

echo "=== [2/5] Downloading & Verifying Official Ubuntu 24.04 LTS Cloud Image ==="
mkdir -p "${IMAGE_DIR}"
cd "${IMAGE_DIR}"
curl -fsSLO "${SHA256_URL}"
if [ ! -f "${IMAGE_NAME}" ]; then
  curl -fsSLO "${IMAGE_URL}"
fi
grep -E "[ *]${IMAGE_NAME}\$" SHA256SUMS | sha256sum -c -
echo "[OK] SHA256 checksum verified for ${IMAGE_NAME}."

echo "=== [3/5] Creating VM ${VMID} (${VM_NAME}) — OVMF, q35, 4 vCPU host, 8192MB RAM ==="
qm create "${VMID}" \
  --name "${VM_NAME}" \
  --ostype l26 \
  --machine q35 \
  --bios ovmf \
  --cpu host \
  --sockets 1 \
  --cores 4 \
  --memory 8192 \
  --balloon 0 \
  --scsihw virtio-scsi-single \
  --net0 "virtio,bridge=${BRIDGE}" \
  --agent enabled=1,fstrim_cloned_disks=1 \
  --onboot 1 \
  --serial0 socket \
  --vga serial0

qm set "${VMID}" --efidisk0 "${STORAGE}:1,efitype=4m,pre-enrolled-keys=1"

echo "=== [4/5] Importing Disk Dynamically & Resizing to 80 GiB (SSD Emulation + Discard) ==="
qm importdisk "${VMID}" "${IMAGE_DIR}/${IMAGE_NAME}" "${STORAGE}"
IMPORTED_VOL="$(qm config "${VMID}" | awk '/^unused0:/ {print $2}')"
if [ -z "${IMPORTED_VOL}" ]; then
  echo "[ABORT] Failed to detect imported disk volume from qm config (unused0 missing)."
  exit 1
fi
echo "[OK] Detected imported disk volume: ${IMPORTED_VOL}"
qm set "${VMID}" --scsi0 "${IMPORTED_VOL},ssd=1,discard=on,iothread=1"
qm disk resize "${VMID}" scsi0 80G
qm set "${VMID}" --boot order=scsi0

echo "=== [5/5] Ensuring Storage Snippets Support & Configuring Cloud-Init ==="
CURRENT_CONTENT="$(awk '/^dir: local/{f=1} f && /^\tcontent /{print $2; exit}' /etc/pve/storage.cfg)"
if ! echo "${CURRENT_CONTENT}" | grep -qw "snippets"; then
  pvesm set local --content "${CURRENT_CONTENT},snippets"
  echo "[OK] Enabled 'snippets' content type on storage 'local'."
fi
qm set "${VMID}" --ide2 "${STORAGE}:cloudinit"
qm set "${VMID}" \
  --ciuser "${CI_USER}" \
  --sshkeys "${SSH_PUBKEY_FILE}" \
  --ipconfig0 "ip=${VM_IP}/${VM_CIDR},gw=${VM_GW}" \
  --nameserver "${VM_DNS}"

mkdir -p /var/lib/vz/snippets
cat > "/var/lib/vz/snippets/nexus-core-${VMID}.yaml" <<'EOF'
#cloud-config
package_update: true
package_upgrade: true
packages:
  - qemu-guest-agent
  - curl
  - git
  - ca-certificates
  - gnupg
  - ufw
  - jq
  - chrony
runcmd:
  - systemctl enable --now qemu-guest-agent
  - systemctl enable --now chrony
EOF
qm set "${VMID}" --cicustom "vendor=local:snippets/nexus-core-${VMID}.yaml"

qm start "${VMID}"
echo "[DONE] VM ${VMID} (${VM_NAME}) started. Verify boot via: ssh ${CI_USER}@${VM_IP}"
