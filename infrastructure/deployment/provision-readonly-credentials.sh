#!/usr/bin/env bash
# ==============================================================================
# NEXUS — Provisioning Script for Dedicated Read-Only Infrastructure Credentials
# ==============================================================================
# Architecture: Dual-Hypervisor Disjoint Resilient Topology
# Target Hosts:
#   - Proxmox v1:  pve-v1.example.internal:8006 (SHA256: B6:BB:05:10:05:52:A2:94:7F:48:4F:47:33:72:7A:51:9A:45:87:9B:CF:D1:46:02:92:31:EA:AA:A8:A2:65:6F)
#   - Proxmox 01:  pve-01.example.internal:8006 (SHA256: 7B:7D:95:F9:37:E8:E4:62:04:A9:26:E0:BE:EB:DB:A5:3F:C5:4C:92:EC:A0:AF:E6:C0:0F:B1:B1:9A:8E:08:BE)
#   - UniFi SDN:   unifi.example.internal:8443 (SHA256: 88:1C:43:93:DF:E1:37:A5:33:D0:0E:6C:48:E9:A3:C0:0A:5E:50:6F:4E:DA:84:C3:34:A1:AD:74:E8:CA:E9:EB)
# ==============================================================================

set -euo pipefail

echo "=============================================================================="
echo "NEXUS Read-Only Infrastructure Credential Provisioning Guide"
echo "=============================================================================="

# ------------------------------------------------------------------------------
# 1. Proxmox VE Configuration (Execute on both v1 and pve01)
# ------------------------------------------------------------------------------
echo ""
echo "[1/3] PROXMOX VE COMMANDS (Run via Proxmox Host Shell as root):"
echo "------------------------------------------------------------------------------"
cat << 'EOF'
# Step 1: Create dedicated read-only monitoring user in the PVE realm
pveum user add nexus-monitor@pve --comment "NEXUS Read-Only Monitor"

# Step 2: Grant PVEAuditor role to the user at root ACL level
pveum acl modify / -user nexus-monitor@pve -role PVEAuditor

# Step 3: Create dedicated API token with privilege separation (privsep=1)
pveum user token add nexus-monitor@pve nexus-token --privsep 1

# Step 4: CRITICAL - Grant PVEAuditor explicitly to the token under privsep=1
pveum acl modify / -token 'nexus-monitor@pve!nexus-token' -role PVEAuditor
EOF

# ------------------------------------------------------------------------------
# 2. UniFi SDN Controller Configuration
# ------------------------------------------------------------------------------
echo ""
echo "[2/3] UNIFI SDN CONTROLLER CONFIGURATION:"
echo "------------------------------------------------------------------------------"
cat << 'EOF'
1. Open UniFi Controller at https://<UNIFI_HOST>:8443
2. Navigate to Settings -> System -> Administration / Admins
3. Add a new local user:
   - Username: nexus-monitor
   - Role / Permissions: View Only (Read-Only)
   - Scope: Site "default"
   - Restrict to local network access only
EOF

# ------------------------------------------------------------------------------
# 3. Environment File Deployment (.env.production.local)
# ------------------------------------------------------------------------------
echo ""
echo "[3/3] SECURE LOCAL CONFIGURATION (.env.production.local):"
echo "------------------------------------------------------------------------------"
cat << 'EOF'
Create .env.production.local in the repository root (ignored by git):

NEXUS_MODE=PRODUCTION
NODE_ENV=production

# Proxmox Hypervisors (Dual Disjoint Nodes)
PROXMOX_NODE_V1_URL="https://<PROXMOX_V1_HOST>:8006/api2/json"
PROXMOX_NODE_01_URL="https://<PROXMOX_01_HOST>:8006/api2/json"
PROXMOX_USER="nexus-monitor@pve"
PROXMOX_TOKEN_ID="nexus-monitor@pve!nexus-token"
PROXMOX_TOKEN_SECRET="<PROXMOX_API_TOKEN_SECRET>"
PROXMOX_NODE_V1_FINGERPRINT="B6:BB:05:10:05:52:A2:94:7F:48:4F:47:33:72:7A:51:9A:45:87:9B:CF:D1:46:02:92:31:EA:AA:A8:A2:65:6F"
PROXMOX_NODE_01_FINGERPRINT="7B:7D:95:F9:37:E8:E4:62:04:A9:26:E0:BE:EB:DB:A5:3F:C5:4C:92:EC:A0:AF:E6:C0:0F:B1:B1:9A:8E:08:BE"

# UniFi SDN Controller
UNIFI_CONTROLLER_URL="https://<UNIFI_HOST>:8443"
UNIFI_USER="nexus-monitor"
UNIFI_PASSWORD="<UNIFI_MONITOR_PASSWORD>"
UNIFI_SITE="default"
UNIFI_FINGERPRINT="88:1C:43:93:DF:E1:37:A5:33:D0:0E:6C:48:E9:A3:C0:0A:5E:50:6F:4E:DA:84:C3:34:A1:AD:74:E8:CA:E9:EB"

# Protect file permissions:
# Linux/macOS: chmod 600 .env.production.local
# Windows PowerShell: icacls .env.production.local /inheritance:r /grant:r "$($env:USERNAME):(R,W)"
EOF
