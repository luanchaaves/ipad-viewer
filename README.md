# NEXUS — Personal Command Center

<p align="center">
  <img src="apps/web-pwa/public/icon.svg" width="128" height="128" alt="NEXUS Monogram" />
</p>

<p align="center">
  <strong>24/7 Private Infrastructure, Observability, Automation & Intelligence Platform</strong><br>
  <em>Designed for Apple iPad 5th Gen (2017) Kiosk & Proxmox Dedicated Homelab Clusters</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-NEXUS%201.0.0-00f0ff?style=flat-square" alt="Version" />
  <img src="https://img.shields.io/badge/iPadOS-16.x%20WebKit%20Tested-00ff88?style=flat-square" alt="iPadOS" />
  <img src="https://img.shields.io/badge/Architecture-Modular%20Monorepo-9d4edd?style=flat-square" alt="Monorepo" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="License" />
</p>

---

## 1. Overview

**NEXUS** transforms an Apple iPad 5th generation into a permanent, 24/7 mission-critical operational cockpit. The platform unites concepts of:

- **Network Operations Center (NOC)** & **Infrastructure Digital Twin**
- **Security Operations Center (SOC)** & Threat Mitigation
- **Application Performance Monitoring (APM)**
- **DevOps Control Center** & DORA Metrics
- **AI Engineering Multiagent Supervision**
- **Business Intelligence (BI)** with Privacy Kiosk Masking
- **Gaming Performance Monitoring** (PresentMon 1% Low FPS & Frametime Spikes)
- **Interactive Stream Deck** with Allowlisted Action Execution
- **Autonomous Rule Engine** with Fault-Tolerant Circuit Breakers
- **Incident Management** & MTTR Analytics

NEXUS runs entirely self-contained and independently of the owner's primary workstation. It is pre-configured for future deployment to a dedicated 3rd Mini PC running Proxmox VE 8 (`pve-03`).

---

## 2. Architecture Diagram

```mermaid
graph TD
    subgraph Clients["Clients & Kiosk Interfaces"]
        iPad["iPad 5th Gen (Safari PWA Kiosk)<br/>1024x768 (4:3) Touch Surface"]
        Desktop["Desktop Workstation Browser"]
    end

    subgraph Edge["Edge Ingress & Reverse Proxy"]
        Nginx["Nginx Reverse Proxy / SSL<br/>Port 80/443 (Gzip, Unbuffered SSE)"]
        Tunnel["Cloudflare Zero Trust Tunnel"]
    end

    subgraph CoreEngine["NEXUS Core Engine (Node.js ESM)"]
        API["Core API Engine<br/>Native HTTP Server (Port 3000)"]
        SSE["Server-Sent Events Dispatcher<br/>(/api/v1/stream)"]
        Router["Smart Context Engine"]
        ActionEngine["Allowlisted Action Dispatcher"]
    end

    subgraph LogicEngines["Modular Logic Packages"]
        Mon["@nexus/monitoring-engine<br/>Health Score & RingBuffer"]
        Game["@nexus/gaming-engine<br/>Frametimes & 1% Low"]
        Auto["@nexus/automation-engine<br/>Rule Engine & CircuitBreaker"]
        AI["@nexus/ai-supervision<br/>AgentSupervisor State Machine"]
        Inc["@nexus/incident-engine<br/>P1-P4 Triage & MTTR"]
        Sec["@nexus/security<br/>AES-256-GCM & PBKDF2 IAM"]
    end

    subgraph Adapters["Infrastructure & Workstation Adapters"]
        PVE["Proxmox Adapter<br/>pve-v1 & pve-01 Clusters"]
        UniFi["UniFi SDN Adapter<br/>USG-3P, Switch, AP"]
        InfraReborn["INFRA REBORN Loader<br/>Sanitized Baseline v2.1.0"]
        WinAgent["Windows 11 PresentMon Agent"]
        MacAgent["macOS Telemetry Agent"]
    end

    iPad -->|Touch / SSE / Kiosk| Nginx
    Desktop -->|Admin HTTP| Nginx
    Tunnel --> Nginx
    Nginx --> API
    Nginx --> SSE
    API --> LogicEngines
    API --> Adapters
    ActionEngine --> WinAgent
```

---

## 3. The 16 Operational Domains

1. **Executive Overview:** Real-time platform operational score, active incidents, and subsystem health indicators.
2. **Infrastructure Center:** Dual-hypervisor monitoring (`pve-v1` Positivo Master & `pve-01` Dell 7060) and future host 03 provisioning specs.
3. **NOC & Digital Twin:** UniFi SDN topology, WAN ping latency, switch PoE power budget, and interactive SVG network layout.
4. **DevOps Center:** GitHub Actions pipeline tracking and DORA engineering metrics (Deployment Frequency, Lead Time, Change Failure Rate, MTTR).
5. **AI Command Center:** Governance director state machine, agent roster progression, token accounting, and deadlock prevention.
6. **Application Supervision:** 30-day uptime monitoring for commercial services (RoboLed Partner, AutoDetail ERP, Gateway).
7. **Business Intelligence:** Contracted MRR, ARR, active partner counts, and instant Privacy Kiosk Masking (`***`).
8. **Security Operations Center (SOC):** STRIDE threat mitigations, PBKDF2 auth, failed login audits, and inter-VLAN rule tracking.
9. **Gaming Center:** Real-time Canvas 2D frametime sparklines, FPS gauge, 1% Low FPS meter, GPU temperature, and stutter counter.
10. **Workstation Center:** Telemetry for Windows PC Gamer and MacBook Pro, with remote lock and sleep controls.
11. **Streaming Center:** OBS Studio status, active scene switcher, stream bitrate, and microphone noise suppressor level.
12. **Stream Deck:** Interactive 3x4 tactile macro deck with tap haptic feedback, audio click, and allowlisted action execution.
13. **Automation Center:** Autonomous trigger-condition-action routines protected by a 5-failure circuit breaker.
14. **Incident Center:** Active P1-P4 triage queue, acknowledge/resolve workflows, and MTTR historical metrics.
15. **Personal Center:** Office environmental climate (temperature, humidity, AQI), daily agenda, and autosaving scratchpad.
16. **Dashboard Studio:** Visual 12-column 4:3 iPad grid layout editor supporting custom widget layouts.

---

## 4. iPadOS 16 WebKit Optimization & Kiosk Hardening

- **A9 SoC / 2GB RAM Compliance:** Memory usage is strictly bounded (< 30MB heap) to eliminate iOS Jetsam tab kills.
- **MemorySafeChart:** Canvas 2D charts utilize pre-allocated `Float32Array` ring buffers (fixed 60 samples) with zero in-flight allocations.
- **Touch Ergonomics:** All buttons, tiles, and navigation items strictly adhere to $\ge$ 44x44px touch target standards.
- **Screen Wake Lock:** Continuous screen illumination via `navigator.wakeLock.request('screen')` with automatic watchdog re-acquisition.
- **Night Protocol:** Automatic screen dimming between 23:00 and 07:00 to eliminate Retina LCD burn-in.
- **Kiosk Security PIN:** 4-digit numeric keypad overlay (default PIN `1337`).

---

## 5. Quick Start & Execution

### Running All Verification Tests
```bash
# Execute master test suite (Unit, Integration, Security, and Engines)
npm test
# or
node scripts/run-all-tests.js
```

### Launching the Live Command Center Demo
```bash
# Boots Core API and serves the iPad PWA on port 3000
npm run demo
```
Open `http://localhost:3000` or your local LAN IP (e.g. `http://192.168.x.x:3000`) on an iPad.

### Importing Infrastructure Telemetry
```bash
npm run import:infra
```

### Seeding Initial Database
```bash
npm run seed
```

### Docker Compose Deployment
```bash
# Build and run API, PWA reverse proxy, Postgres 16, and Redis 7
docker compose up -d
```

---

## 6. Repository Structure

```text
├── .github/                 # CI/CD workflows and PR templates
├── agents/                  # Host telemetry agents (Windows, macOS, Linux)
├── apps/
│   ├── core-api/            # Native Node.js ESM REST & SSE API server
│   └── web-pwa/             # 4:3 iPad Kiosk PWA web application
├── docs/                    # Architecture ADRs, threat models, manuals
│   ├── adr/                 # Architecture Decision Records (ADR-001 - ADR-005)
│   ├── API_REFERENCE.md     # OpenAPI / REST endpoint specifications
│   ├── KIOSK_MODE.md        # iPad Guided Access & 24/7 manual
│   ├── IPADOS_COMPATIBILITY.md # WebKit technical constraints
│   ├── PERFORMANCE_MODE.md  # 2GB RAM budget and benchmark data
│   └── PROXMOX_DEPLOYMENT.md# Host 03 installation manual
├── infrastructure/          # Dockerfiles, Nginx configs, Proxmox scripts
│   ├── deployment/          # LXC provisioning and systemd units
│   ├── docker/              # Multi-stage production Dockerfiles
│   └── nginx/               # Reverse proxy & SSE buffering rules
├── integrations/            # Adapters (Proxmox, UniFi, GitHub, INFRA REBORN)
├── packages/                # Core engines (security, monitoring, gaming, AI)
├── reports/                 # Quality gate reports & delivery signoff
├── scripts/                 # Test runners, seeders, and demo launcher
└── tests/                   # Native Node.js unit and integration tests
```

---

## 7. License

Distributed under the **MIT License**. Upstream PhoneBox components preserved with attribution. See `LICENSE` and `integrations/phonebox/LICENSE.phonebox.txt`.
