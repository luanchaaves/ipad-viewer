# NEXUS — Platform Changelog

All notable changes to the NEXUS platform are documented in this file.

---

## [1.0.0] - 2026-12-14 — Master Engineering Foundation Release

### Architecture & Monorepo
- Established unified monorepo with `pnpm-workspace.yaml` spanning `apps/*`, `packages/*`, `integrations/*`, and `agents/*`.
- Documented Architecture Decision Records:
  - `ADR-001`: Monorepo Architecture and Multiagent Separation.
  - `ADR-002`: iPadOS 16 WebKit Target and 2GB Memory Budget.
  - `ADR-003`: Desktop Agent Protocol and Command Allowlisting.
  - `ADR-004`: Sanitized Infrastructure Inventory Versioning.
  - `ADR-005`: Decoupled PhoneBox Adapter Pattern.
- Developed comprehensive threat model (`docs/THREAT_MODEL.md`) mitigating STRIDE attack vectors.

### Core Engines & Packages
- `@nexus/contracts`: Universal domain types, IAM roles, and Zod runtime schema validators.
- `@nexus/security`: AES-256-GCM secret encryption, PBKDF2-SHA512 password hashing with 100k iterations, HMAC token signing, and RBAC hierarchy (`ADMIN` > `OPERATOR` > `KIOSK` > `READONLY`).
- `@nexus/monitoring-engine`: Fixed-capacity `RingBuffer` (60 samples), downsampling algorithms, and composite operational health scoring.
- `@nexus/gaming-engine`: PresentMon frametime parser, average FPS, 1% Low FPS, 0.1% Low FPS, and stutter spike detection.
- `@nexus/automation-engine`: Trigger-Condition-Action evaluation engine with fault-isolating `CircuitBreaker`.
- `@nexus/ai-supervision`: `AgentSupervisor` state machine governing multiagent swarms, task progression, token accounting, and deadlock prevention.
- `@nexus/incident-engine`: P1-P4 triage state machine, acknowledge/resolve workflow, and MTTR tracking.
- `@nexus/widget-engine`: 4:3 iPad grid cell math and widget registry catalog.
- `@nexus/integration-sdk`: Client SDK for external agents.
- `@nexus/database`: Prisma schema with 38 entity models.

### Integrations & Adapters
- `integrations/infra-reborn`: Automated baseline loader for `reports/nexus-integration.json` (schema v2.1.0) with deep IP/MAC sanitization.
- `integrations/proxmox`: Proxmox VE API v2 client and mock adapter for `pve-v1` and `pve-01`.
- `integrations/unifi`: UniFi Controller adapter for USG-3P, US-16-150W switch, Wi-Fi AP, and L2/L3 topology.
- `integrations/github`: GitHub Actions pipeline monitoring and DORA metrics calculator.
- `integrations/business-systems`: Commercial adapters for RoboLed Partner, AutoDetail ERP, and personal finances.
- `integrations/phonebox`: Decoupled widget adapter preserving upstream MIT license.
- `agents/windows`, `agents/macos`, `agents/linux`: Telemetry collection agents.

### Core API Engine (`apps/core-api`)
- High-performance native Node.js ESM server.
- Endpoints for all 16 operational domains.
- Server-Sent Events (SSE) live stream (`/api/v1/stream`) with keepalive heartbeats.
- Strict command allowlist execution (`/api/v1/actions/execute`).
- Zero-external-dependency embedded static PWA file serving.

### Web PWA & iPad Kiosk (`apps/web-pwa`)
- Responsive 4:3 Retina layout (1024x768 logical / 2048x1536 physical).
- All touch targets $\ge$ 44x44px.
- Zero-memory-leak Canvas 2D charts (`MemorySafeChart`).
- Interactive 3x4 Stream Deck surface with haptics, Web Audio clicks, and live action feedback.
- Interactive SVG Digital Twin network topology.
- Kiosk security features: PIN lock overlay, Screen Wake Lock API, Night Protocol (auto-dim), Privacy Financial Masking.
- Offline Service Worker and Web App Manifest.

### Production Infrastructure & DevOps
- Multi-stage Dockerfiles (`Dockerfile.api`, `Dockerfile.pwa`).
- Production Docker Compose with Postgres 16 and Redis 7.
- Nginx reverse proxy configuration with SSE unbuffered streaming rules.
- Automated Proxmox VE 8 LXC setup script (`proxmox-lxc-setup.sh`) for dedicated 3rd Mini PC host.
- Disaster recovery backup (`backup.sh`) and restore (`restore.sh`) scripts.
- GitHub Actions CI workflow with automated secret scan and master test verification.
