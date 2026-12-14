# Dedicated Proxmox Mini PC (Host 03) Deployment Guide

This guide describes how to deploy the NEXUS Core Platform onto the dedicated 3rd Mini PC (`pve-03`) once its hardware power supply is connected.

---

## 1. Prerequisites
- Hardware: Dedicated 3rd Mini PC powered and connected to UniFi Core Switch (US-16-150W).
- OS: Proxmox Virtual Environment 8.2+ installed.
- Network Assignment:
  - IP Address: `192.168.12.50/24` (V_LAB VLAN 4)
  - Gateway: `192.168.12.1`
  - DNS: `192.168.12.49` (UniFi Controller) / `1.1.1.1`

---

## 2. Option A: Automated LXC Container Provisioning (Recommended)

1. SSH into the Proxmox host shell:
   ```bash
   ssh root@192.168.12.50
   ```
2. Download and run the automated provisioning script from the repository:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/luanchaaves/ipad-viewer/feature/nexus-foundation/infrastructure/deployment/proxmox-lxc-setup.sh | bash
   ```
3. Enter the provisioned container (CT 300):
   ```bash
   pct enter 300
   ```
4. Clone the repository and boot the stack:
   ```bash
   git clone https://github.com/luanchaaves/ipad-viewer.git /opt/nexus
   cd /opt/nexus
   docker compose up -d
   ```
5. Verify container health:
   ```bash
   docker compose ps
   curl -s http://localhost:3000/api/v1/health
   ```

---

## 3. Option B: Bare-Metal Systemd Service

If running directly on Debian/Proxmox without Docker:
1. Install Node.js 22 LTS:
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
   apt-get install -y nodejs
   ```
2. Copy repository to `/opt/nexus`:
   ```bash
   git clone https://github.com/luanchaaves/ipad-viewer.git /opt/nexus
   ```
3. Install systemd service:
   ```bash
   cp /opt/nexus/infrastructure/deployment/nexus-core.service /etc/systemd/system/
   systemctl daemon-reload
   systemctl enable --now nexus-core
   ```
4. Check service status:
   ```bash
   systemctl status nexus-core
   ```

---

## 4. Reverse Proxy & SSL via Cloudflare Tunnel

NEXUS does not expose open ports to the public internet. Instead, Cloudflare Tunnel (`cloudflared`) connects securely to the local endpoint:
```yaml
tunnel: nexus-command-center
credentials-file: /etc/cloudflared/cert.json
ingress:
  - hostname: nexus.yourdomain.com
    service: http://192.168.12.50:8080
  - service: http_status:404
```
Access to `nexus.yourdomain.com` is protected by Cloudflare Zero Trust (Access application with email OTP / hardware security key).
Local iPad access directly connects over VLAN 4 or VLAN 5 (`http://192.168.12.50:8080`).
