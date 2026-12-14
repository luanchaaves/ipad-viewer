# NEXUS — INFRA REBORN Integration Architecture
**Integration Source:** Project INFRA REBORN  
**Schema Version:** 2.1.0 (`reports/nexus-integration.json`)  
**Target Architecture:** Dual-Hypervisor Disjoint Resilient Topology (Standalone Proxmox VE Nodes)  
**Security Posture:** Read-Only Observability, Zero-Trust Inter-VLAN Monitoring, Sanitized Public Representation

---

## 1. Context & Background

Project INFRA REBORN completed a comprehensive modernization and hardening of the host's infrastructure, achieving 24/24 quality gates approved, 10 security findings closed, and 3 accepted risks with formal mitigation.

The infrastructure consists of:
- **Two independent physical Proxmox VE hypervisors** (neither clustered nor sharing storage by deliberate architectural design for blast-radius isolation).
- **Enterprise UniFi SDN stack** (USG-3P Gateway/Firewall, US-16-150W Managed Switch, UniFi Long Range Access Point).
- **Virtual and Containerized Workloads** running critical commercial systems (RoboLed Partner ecosystem) and private systems (Bruno Wash ERP, Personal Lab).
- **Cloudflare Zero Trust Tunnels** routing public production endpoints without exposing inbound ports on the firewall.
- **Future Third Node:** Dedicated Proxmox Mini PC reserved for NEXUS 24/7 hosting.

---

## 2. Infrastructure Baseline (v2.1.0)

### 2.1 Hypervisors

| Node ID | Hostname | IP Address (Static Reserved) | MAC Address | Role | Hardware Platform | CPU | RAM | Workloads |
|---|---|---|---|---|---|---|---|---|
| `node-pve-v1` | `pve-v1` | `192.168.12.10` | `a8:a1:59:d4:33:7f` | Commercial Hypervisor | Positivo Master C6300 (POS-RIH470EM) | Intel Core i5-10400T (6C/12T @ 2.00GHz) | 16GB DDR4-2667 (1x16GB, Slot 2 empty, max 32GB) | VM 101 (`roboledpartner.com.br`), LXC 103 (`UniFi Controller`) |
| `node-pve-01` | `pve-01` | `192.168.12.18` | `64:1c:67:6f:cb:a3` | Homelab / ERP Hypervisor | Custom SFF Node | Intel Core i5-10400 (6C/12T @ 2.90GHz) | 16GB DDR4 | VM 101 (`erp-estetica - Bruno Wash`), VM 100 (`lab-pessoal`) |
| `node-pve-03` | `nexus-core` | *Pending allocation in V_LAB* | *TBD* | Dedicated NEXUS Host | 3rd Mini PC (awaiting power supply) | *TBD* | 8-32GB DDR4/DDR5 | NEXUS Core API, Worker, Redis, Postgres, Gateway |

### 2.2 Workloads & Services

| Workload ID | Name | Node | Type | IP | vCPU | Allocated RAM | Real RSS | OS | Status |
|---|---|---|---|---|---|---|---|---|---|
| 101 | `roboledpartner.com.br` | `pve-v1` | QEMU VM | `192.168.12.7` | 4 cores | 19,040 MB | 12.2 GB | Ubuntu 22.04.5 LTS | Operational |
| 103 | `ubuntu (UniFi Controller)` | `pve-v1` | LXC | `192.168.12.49` | 2 cores | 2,048 MB | 1.2 GB | Ubuntu 24.04.4 LTS | Operational |
| 101 | `erp-estetica (Bruno Wash)`| `pve-01` | QEMU VM | `192.168.12.52` | 4 cores | 8,192 MB | 4.8 GB | Ubuntu 26.04.1 LTS | Operational |
| 100 | `lab-pessoal` | `pve-01` | QEMU VM | `192.168.12.51` | 4 cores | 8,192 MB | 3.2 GB | Ubuntu 26.04.1 LTS | Operational |

### 2.3 Network Matrix & VLAN Architecture

| Network Name | VLAN ID | Subnet | Gateway | DHCP Range / Reservation | Purpose & Security Policy |
|---|---|---|---|---|---|
| **Management** | Default / 1 | `192.168.9.0/24` | `192.168.9.1` | Reserved for Network Gear | Switch (`.2`), AP (`.5`), USG (`.1`) |
| **V_LAB** | 4 | `192.168.12.0/24` | `192.168.12.1` | Static: `.2-.99`, DHCP: `.100-.254` | Hypervisors, VMs, LXCs, Future NEXUS host |
| **V_CFTV** | 3 | `192.168.10.0/24` | `192.168.10.1` | Static reserved for IP Cameras | Zero-Trust L3 isolation from V_LAB (RTSP transcode via Gateway) |
| **V_STUDIO** | 5 | `192.168.11.0/24` | `192.168.11.1` | DHCP `.100-.254` | Studio equipment, smart lights, media devices |
| **V_WIFI** | 2 | `192.168.13.0/24` | `192.168.13.1` | DHCP `.100-.254` | Personal Wi-Fi devices, iPad 5th gen |
| **VPN-Casa** | - | `192.168.2.0/24` | `192.168.2.1` | WireGuard / L2TP VPN | Secure remote operator access |

### 2.4 Production Endpoints & Health Check Targets

| Target Application | Public Domain | Health Check Endpoint | Expected Code | Cloudflare Edge Point |
|---|---|---|---|---|
| **RoboLed Cotação** | `https://cotacao.roboledpartner.com.br` | `/api/health` or `/` | HTTP 200 OK | Tunnel (gru14, gru18, gru22) |
| **RoboLed Contrato** | `https://contrato.roboledpartner.com.br` | `/` | HTTP 200 OK | Tunnel |
| **RoboLed Marketing** | `https://marketing.roboledpartner.com.br` | `/` | HTTP 200 OK | Tunnel |
| **Bruno Wash ERP** | `https://brunowash.luanchaves.com.br` | `/login` | HTTP 200 OK | Tunnel (São Paulo edge) |

---

## 3. Findings & Security Baseline Import

Project INFRA REBORN tracked 13 formal security findings (`findings.json`).  
NEXUS SOC (Module 08) imports and visualizes this baseline:

1. **Closed Findings (10):**
   - `FINDING-SEC-01`: Unauthenticated Redis on `0.0.0.0:6379` -> CLOSED.
   - `FINDING-SEC-02`: Exposed DB ports (MySQL 3306, Postgres 5432) & FTP -> CLOSED.
   - `FINDING-SEC-03`: Legacy Docker crash loops -> CLOSED.
   - `FINDING-SEC-04`: Insecure SSH ciphers & root login -> CLOSED.
   - `FINDING-SEC-05`: Outdated kernel & vulnerable packages on host -> CLOSED.
   - `FINDING-SEC-06`: Missing TLS termination on local services -> CLOSED.
   - `FINDING-SEC-07`: Unrestricted ICMP flooding on V_LAB -> CLOSED.
   - `FINDING-SEC-08`: Unverified backups in local storage -> CLOSED.
   - `FINDING-SEC-09`: Orphaned container volumes consuming disk -> CLOSED.
   - `FINDING-SEC-10`: Missing log rotation causing `/var/log` exhaustion -> CLOSED.

2. **Accepted Risks (3):**
   - `RISK-ACC-01`: USG-3P Hardware Offload limits throughput above 85 Mbps if IDS/IPS is enabled (IDS disabled on USG; host-level firewalls maintained).
   - `RISK-ACC-02`: Inter-VLAN firewall rules 2000–2008 pending operator physical sign-off (mitigated by host-based UFW/nftables).
   - `RISK-ACC-03`: Single-channel RAM configuration on `pve-v1` (16GB single stick; planned upgrade to 32GB dual-channel).

---

## 4. Digital Twin Implementation

The NEXUS Digital Twin module creates an interactive SVG/Canvas representation of both:
1. **Physical Topology:**
   `USG-3P -> US-16-150W -> { pve-v1, pve-01, AP U7-LR, Gaming PC, Future NEXUS }`
2. **Logical Topology:**
   VLANs -> Subnets -> VMs -> Containers -> Microservices -> Cloudflare Tunnels -> Public DNS.
3. **Drift Detection:**
   The Digital Twin compares the INFRA REBORN Baseline with live observed telemetry. Any new unauthorized IP, missing VM, or unexpected port change is flagged as a drift alert.

---

## 5. Security & Privacy Safeguards

- **No Plaintext IP/MAC versioned in public git:** Versioned files use synthetic tokens or `*.sample.json`.
- **Local Importer Tool:** `scripts/import-infra-reborn.ts` safely reads the local `reports/nexus-integration.json` and imports it into the local NEXUS database or development fixtures.
- **Read-Only Mode:** NEXUS monitors and queries Proxmox VE API, UniFi Controller, and HTTP endpoints in strictly read-only mode (`PVEAuditor` role, UniFi `Read-Only Administrator`).
