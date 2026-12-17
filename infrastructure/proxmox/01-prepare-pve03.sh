#!/usr/bin/env bash
# ==============================================================================
# NEXUS INFINITY — PHASE 02: Proxmox VE 9.x (Debian Trixie) Host Preparation
# Target: Dedicated pve-03 host (run as root on pve-03 ONLY; never on v1/pve01)
# ==============================================================================
set -euo pipefail

EXPECTED_HOSTNAME="${EXPECTED_HOSTNAME:-pve-03}"
ACTUAL_HOSTNAME="$(hostname -s)"
BASELINE_LOG="/root/pve03-baseline-$(date -u +%Y%m%dT%H%M%SZ).log"

if [ "${ACTUAL_HOSTNAME}" != "${EXPECTED_HOSTNAME}" ]; then
  echo "[ABORT] Hostname mismatch: expected '${EXPECTED_HOSTNAME}', got '${ACTUAL_HOSTNAME}'."
  echo "Refusing to modify an unintended Proxmox host."
  exit 1
fi

echo "=== [1/6] Collecting Hardware, Kernel, Storage & SMART Baseline ==="
{
  echo "Timestamp: $(date -u -Is)"
  echo "Hostname: $(hostname -f)"
  pveversion -v
  cat /etc/os-release
  uname -a
  lscpu | grep -E 'Model name|CPU\(s\)|Thread|Core|Virtualization|Vulnerability' || true
  free -h
  lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINT,MODEL
  lvs --units g
  pvesm status
  qm list
  pct list
  ip -br addr
  ip route
  timedatectl status || true
  for dev in /dev/sd? /dev/nvme?n?; do
    [ -e "$dev" ] && smartctl -H -A "$dev" || true
  done
} | tee "${BASELINE_LOG}"

# Confirm no unexpected external workloads exist
VM_COUNT="$(qm list | awk 'NR>1' | wc -l)"
CT_COUNT="$(pct list | awk 'NR>1' | wc -l)"
echo "[INFO] Existing workloads detected: VMs=${VM_COUNT}, LXCs=${CT_COUNT}"

echo "=== [2/6] Configuring Debian Trixie / Proxmox VE 9 deb822 Repositories ==="
if [ -f /etc/apt/sources.list.d/pve-enterprise.sources ]; then
  sed -i 's/^Enabled:.*$/Enabled: false/g' /etc/apt/sources.list.d/pve-enterprise.sources || true
  grep -q '^Enabled:' /etc/apt/sources.list.d/pve-enterprise.sources || echo 'Enabled: false' >> /etc/apt/sources.list.d/pve-enterprise.sources
fi

if [ -f /etc/apt/sources.list.d/ceph.sources ]; then
  sed -i 's/^Enabled:.*$/Enabled: false/g' /etc/apt/sources.list.d/ceph.sources || true
  grep -q '^Enabled:' /etc/apt/sources.list.d/ceph.sources || echo 'Enabled: false' >> /etc/apt/sources.list.d/ceph.sources
fi

cat > /etc/apt/sources.list.d/pve-no-subscription.sources <<'EOF'
Types: deb
URIs: http://download.proxmox.com/debian/pve
Suites: trixie
Components: pve-no-subscription
Signed-By: /usr/share/keyrings/proxmox-archive-keyring.gpg
EOF

# Ensure non-free-firmware is enabled in debian.sources for intel-microcode
if [ -f /etc/apt/sources.list.d/debian.sources ] && ! grep -q 'non-free-firmware' /etc/apt/sources.list.d/debian.sources; then
  sed -i 's/Components: main contrib/Components: main contrib non-free-firmware/g' /etc/apt/sources.list.d/debian.sources
fi

echo "=== [3/6] Updating Packages & Installing Intel Microcode / Ops Tools ==="
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get -y full-upgrade
apt-get install -y intel-microcode smartmontools chrony arping curl jq

echo "=== [4/6] Validating CPU Mitigations, NTP & Disk Health ==="
grep -H . /sys/devices/system/cpu/vulnerabilities/* || true
systemctl enable --now chrony
chronyc tracking || true

echo "=== [5/6] Provisioning Dedicated Read-Only PVEAuditor User & API Token ==="
NEXUS_USER="nexus-monitor@pve"
NEXUS_TOKEN_NAME="nexus-token"
NEXUS_TOKEN_FULL="${NEXUS_USER}!${NEXUS_TOKEN_NAME}"

if ! pveum user list | grep -q "${NEXUS_USER}"; then
  pveum user add "${NEXUS_USER}" --comment "NEXUS Read-Only Infrastructure Monitor"
fi

# Grant PVEAuditor to BOTH user AND privilege-separated token (privsep=1)
pveum acl modify / -user "${NEXUS_USER}" -role PVEAuditor

TOKEN_OUT_FILE="/root/.nexus-pve03-token.secret"
if ! pveum user token list "${NEXUS_USER}" 2>/dev/null | grep -q "${NEXUS_TOKEN_NAME}"; then
  umask 077
  pveum user token add "${NEXUS_USER}" "${NEXUS_TOKEN_NAME}" --privsep 1 --output-format json > "${TOKEN_OUT_FILE}"
  chmod 600 "${TOKEN_OUT_FILE}"
  echo "[OK] Read-only token created and saved securely at ${TOKEN_OUT_FILE} (chmod 600)."
else
  echo "[INFO] Token ${NEXUS_TOKEN_FULL} already exists; preserving existing secret."
fi
pveum acl modify / -token "${NEXUS_TOKEN_FULL}" -role PVEAuditor

echo "=== [6/6] Extracting Authoritative TLS SHA-256 Fingerprint ==="
FP256="$(openssl x509 -in /etc/pve/local/pve-ssl.pem -noout -fingerprint -sha256 | cut -d= -f2)"
echo "[OK] Authoritative pve-03 TLS SHA-256 Fingerprint: ${FP256}"
echo "[DONE] Phase 02 complete. Reboot pve-03 if a new kernel or microcode was installed."
