# NEXUS — Master Engineering Plan & Technical Specification
**Platform:** NEXUS — Personal Command Center  
**Product Owner:** Luan Chaves Bispo  
**Engineering Director / CEO Agent:** Google DeepMind Multi-Agent Autonomous Command  
**Target Hardware:** Apple iPad 5th Gen (2017) + Windows Gaming PC + Linux/Proxmox Hosts  
**Repository:** https://github.com/luanchaaves/ipad-viewer  
**Branch:** `feature/nexus-foundation`

---

## 1. Executive Vision

NEXUS transforms a dedicated iPad 5th generation into a permanent, 24/7 mission control station operating on the owner's desk. It combines the rigorous engineering of an enterprise NOC and SOC with the high-performance telemetry of a gaming cockpit, the tactile convenience of a Stream Deck, the intelligence of multi-agent AI supervision, and the operational clarity of an executive business intelligence suite.

The platform is strictly decoupled from the owner's primary workstation: it runs autonomously on dedicated private infrastructure, operating initially in an isolated local environment and transitioning seamlessly to the third Proxmox Mini PC upon final deployment.

---

## 2. 16 Operational Modules Specification

### Module 01 — Executive Overview
- **Role:** High-level dashboard synthesizing overall operational health.
- **Key Metrics:** System Health Score (0-100% computed from weighted subsystem status), host/VM availability, active incident counter, agent activity gauge, pending calendar events, daily business revenue summary, last backup verification timestamp.
- **Interactions:** One-touch drill-down into any specialized module.

### Module 02 — Infrastructure Center
- **Role:** Deep compute, storage, and virtualization observability.
- **Targets:** Proxmox VE hosts (`pve-v1`, `pve-01`, future `nexus-core`), Linux containers (LXCs), QEMU virtual machines, Docker daemons, PostgreSQL, Redis.
- **Metrics:** Core CPU usage, thread frequency, RAM utilization, Swap pressure (PSI memory metrics), NVMe/SSD wear level, ZFS pool health, backup integrity.

### Module 03 — Network Operations Center & Digital Twin
- **Role:** Telemetry and visualization of the network core.
- **Targets:** UniFi USG-3P, US-16-150W Switch, U7-LR Access Point, VLANs (2, 3, 4, 5, Management, VPN).
- **Features:** Interactive L2/L3 Digital Twin topology with live packet flow, port status, PoE wattage, Wi-Fi channel utilization, and drift detection against the INFRA REBORN baseline.

### Module 04 — DevOps Center
- **Role:** Software engineering lifecycle supervision.
- **Targets:** GitHub repositories, GitHub Actions workflows, pull requests, releases, deployment environments.
- **Metrics:** Build pass/fail rates, pipeline durations, DORA metrics (Deployment Frequency, Lead Time for Changes, Change Failure Rate, Time to Restore Service).

### Module 05 — AI Command Center
- **Role:** Multi-agent supervision and telemetry hub.
- **Targets:** Antigravity, Claude Code, Codex, Cursor, Ollama local models.
- **Features:** Real-time multiagent hierarchy (CEO, Architecture, Backend, Frontend, DevOps, QA, Security, Creative Directors), active tasks queue, step progress, session runtimes, token and quota consumption tracking, approval request triggers.

### Module 06 — Application Supervision Center
- **Role:** Health and performance monitoring for owner's commercial and private apps.
- **Targets:** RoboLed Partner (Cotação, Contrato, Marketing, Site), Bruno Wash ERP, GrowthOS, Portfolio.
- **Features:** Multi-protocol health checks (HTTP 200, TCP ping, TLS cert expiration, database responsiveness), synthetic uptime, response time histograms, error budget burn rates.

### Module 07 — Business Intelligence
- **Role:** Commercial and financial executive telemetry.
- **Targets:** RoboLed Partner, AutoDetail ERP, GrowthOS, Personal Financial Control.
- **Features:** Real-time revenue trackers, quote-to-contract conversion funnels, job schedule capacity, creative campaign engagement, personal cashflow targets. Sensitive financial values automatically masked in Kiosk mode.

### Module 08 — Security Operations Center
- **Role:** Defensive security and vulnerability management.
- **Targets:** Security scan reports (Trivy, Semgrep, Gitleaks, Dependabot), INFRA REBORN findings baseline, local network audit logs.
- **Features:** CVE inventory, active security findings grouped by severity (Critical, High, Medium, Low), accepted risks tracking, TLS certificate life cycle, administrative action audit trail.

### Module 09 — Gaming Center
- **Role:** Low-latency gaming telemetry cockpit.
- **Targets:** Windows Gaming PC running games (Steam, Epic, Xbox, GOG).
- **Features:** Native PresentMon integration for real-time FPS, 1% Low FPS, 0.1% Low FPS, Frametime graph, stutter detection, GPU core/hotspot temperatures, VRAM utilization, CPU per-core clocks, active game detection, benchmark history.

### Module 10 — Workstation Center
- **Role:** Multi-workstation health and telemetry.
- **Targets:** Windows PC, macOS workstation, Linux servers.
- **Features:** Foreground window tracking, audio volume/mute controls, display state, lock screen trigger, uptime tracking, battery levels for wireless peripherals (Razer, Corsair, Bluetooth).

### Module 11 — Streaming Center
- **Role:** Content creation and media command.
- **Targets:** OBS Studio, Spotify, Discord.
- **Features:** OBS WebSocket v5 integration (Scene switching, stream/record toggle, mic mute, audio mixer sliders), Spotify now-playing with high-res album art and playback controls, Discord voice channel status.

### Module 12 — Stream Deck
- **Role:** Highly responsive touch macro pad.
- **Features:** Configurable grid pages (4x3, 5x3, 6x3) of tactile action buttons. Strict allowlist execution: triggers pre-registered backend actions (Open Antigravity, Open VS Code, Start Stream, Backup DB, Lock Workstation, Foco Mode).

### Module 13 — Automation Center
- **Role:** Event-driven orchestration engine.
- **Model:** Trigger -> Condition -> Action.
- **Features:** Visual rule builder, dry-run simulation, execution cooldown, debounce, circuit breaker protection against infinite feedback loops, integration with Home Assistant and n8n webhooks.

### Module 14 — Incident Center
- **Role:** Alert triage and resolution workflows.
- **Features:** Automated incident creation from threshold breaches, alert correlation (grouping cascade failures), severity tagging (P1-Critical to P4-Info), runbook guidance, incident timeline, MTTR tracking, maintenance mode suppression.

### Module 15 — Personal Center
- **Role:** Everyday productivity and environment monitoring.
- **Features:** World clocks, agenda/calendar integration, Pomodoro focus timer with audio cues, live weather forecast, RSS news digest, RTSP-to-MJPEG camera viewer for CCTV and studio feeds.

### Module 16 — Dashboard Studio
- **Role:** Visual layout builder and widget engine.
- **Features:** Drag-and-drop 12-column grid, widget catalog (clocks, graphs, gauges, action pads, video streams, status lights), custom page management, theme switching, Kiosk layout locking, import/export profiles.

---

## 3. Smart Context Engine

The Smart Context Engine automatically pivots the active dashboard on the iPad based on detected user state:
- **Game launched:** Switches immediately to Gaming Center.
- **Antigravity active:** Switches to AI Command Center.
- **VS Code active:** Switches to DevOps Center.
- **OBS streaming:** Switches to Streaming Center.
- **P1 Incident detected:** Flashes high-priority Incident Center.
- **Scheduled Night (23:00-07:00):** Switches to Night Mode (minimal clock, battery status, dimmed brightness).
- **Default/Idle:** Displays Executive Overview.

---

## 4. Implementation Milestones

```
Milestone 00: Discovery, Threat Modeling, PhoneBox & INFRA REBORN Analysis (Completed)
Milestone 01: Foundation, Monorepo, Database & Security Engine (In Progress)
Milestone 02: NEXUS Experience, PWA, iPadOS 16 Optimization & Kiosk Mode
Milestone 03: Infrastructure Intelligence, NOC & Digital Twin
Milestone 04: Application & DevOps Supervision (GitHub, DORA, Health Checks)
Milestone 05: AI Command Center & Telemetry SDK
Milestone 06: Gaming & Workstation Telemetry (PresentMon, Hardware Sensors)
Milestone 07: Business Intelligence & Security Operations Center
Milestone 08: Control, Automation, Stream Deck, Incident & Personal Centers
Milestone 09: Stabilization, Resiliency, Soak Tests & Creative QA
Milestone 10: GitHub Delivery, Documentation & Future Proxmox Deployment Package
```
