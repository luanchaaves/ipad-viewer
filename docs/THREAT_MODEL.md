# NEXUS — Comprehensive Threat Model & Security Architecture
**Classification:** Private Infrastructure & Observability Security  
**Methodology:** STRIDE Model + Defense-in-Depth + Zero-Trust Local Architecture  
**Key Target:** 24/7 Physical Kiosk Device (iPad 5th Gen) & Remote Desktop Agents

---

## 1. System Boundary & Assets

### 1.1 Critical Assets
1. **Infrastructure Control Plane:** Proxmox VE API, UniFi Controller API, Docker Socket, Cloudflare API credentials.
2. **Business & Personal Telemetry:** Revenue, financial targets, employee/client records (RoboLed, Bruno Wash, Personal Finance).
3. **Execution Capabilities:** Remote workstation actions (shutdown, lock, mute, app launch, process execution).
4. **Agent Telemetry & Transcripts:** Multiagent tasks, internal codebase links, operational logs.
5. **Physical Device State:** iPad 24/7 display, battery preservation, screen burn-in prevention.

### 1.2 Trust Boundaries
- **Boundary 1 (Internet / Cloudflare):** Untrusted traffic from the internet. Public endpoints terminate on Cloudflare Zero Trust. NEXUS Core itself is NEVER exposed directly to the public internet without authenticated Zero Trust Access.
- **Boundary 2 (Local LAN / Wi-Fi):** The iPad connects via Wi-Fi (`V_WIFI` or `V_LAB`). Any local network client is treated as potentially hostile (Zero-Trust Local Network).
- **Boundary 3 (The Physical Kiosk iPad):** The iPad is on an open desk. A visitor or unauthorized party can physically touch the screen.
- **Boundary 4 (Desktop Workstations):** Windows Gaming PC, macOS, Linux workstations communicate via Desktop Agents.
- **Boundary 5 (NEXUS Core Data Store):** PostgreSQL and Redis contain state and encrypted credentials.

---

## 2. STRIDE Threat Analysis

| Category | Threat Description | Attack Vector | NEXUS Mitigation & Security Control |
|---|---|---|---|
| **Spoofing (S)** | An attacker or rogue device impersonates an authorized Desktop Agent or iPad Kiosk to send false metrics or inject unauthorized events. | Rogue client on LAN forging HTTP headers or token. | **Mutual Device Pairing:** Agents generate ECDSA keypairs during pairing. All API requests require signed HMAC or scoped JWTs. Unpaired devices are rejected at the gateway. |
| **Tampering (T)** | Malicious manipulation of metrics, event triggers, or automation rules to trigger unintended system actions (e.g. false high CPU triggering forced restart). | Compromised client tampering with WebSocket packets or REST payloads. | **Input Validation & Sanitization:** Zod schemas validate every ingestion payload. Automation engine enforces cooldowns, deduplication, debounce, and hard circuit breakers. |
| **Repudiation (R)** | An operator or agent initiates a disruptive action (e.g., container restart or VM snapshot delete) and denies responsibility. | Remote execution without audit logs. | **Immutable Audit Log:** Every action, trigger, login, and configuration mutation is logged with Actor ID, Device Fingerprint, Timestamp, Correlation ID, and Client IP. |
| **Information Disclosure (I)** | Sensitive business revenue, client names, server IPs, or integration API keys leaked to unauthorized viewers or stored in client-side storage. | Physical inspection of iPad screen, browser localStorage inspection, or public git commits. | **Role-Based Field Redaction & Ephemeral State:** Financial metrics masked in Kiosk mode; credentials encrypted at rest with AES-256-GCM using keys stored outside the DB (`NEXUS_ENCRYPTION_KEY`); no secrets stored in localStorage. |
| **Denial of Service (D)** | High-frequency telemetry (e.g. 240 FPS frame logs) or malicious loops crash the backend or exhaust iPad memory (2GB RAM). | Telemetry flood, WebSocket starvation, memory leak in Safari WebKit. | **Rate Limiting & Memory Watchdog:** Ingestion gateways enforce token-bucket rate limits; backend downsamples metrics before broadcasting; PWA features an auto-cleaning memory watchdog that purges canvas buffers. |
| **Elevation of Privilege (E)** | An attacker tapping the iPad Kiosk executes administrative commands (e.g. shell command execution, Proxmox VM destruction). | Physical touch on Kiosk interface or tampering with API requests. | **Kiosk Read-Only Sandbox & Strict Action Allowlist:** Kiosk role has zero mutation permissions. The frontend CANNOT send arbitrary shell commands. It can only trigger pre-registered action UUIDs requiring high-privilege confirmation. |

---

## 3. RBAC (Role-Based Access Control) Matrix

| Permission / Capability | Administrator | Operator | Viewer | Kiosk Mode | Integration Agent |
|---|---|---|---|---|---|
| **View Executive Overview & Status** | Yes | Yes | Yes | Yes | No |
| **View Infrastructure & NOC (Read-Only)** | Yes | Yes | Yes | Yes (Sanitized) | No |
| **View Financial & Sensitive Business BI** | Yes | Yes | No (Hidden) | Masked/Configurable | No |
| **Trigger Standard Actions (Media, Apps)** | Yes | Yes | No | Yes (Allowlist only) | No |
| **Trigger Administrative Actions (Reboot, VM)** | Yes (2FA/Confirm) | With Approval | No | No (Forbidden) | No |
| **Modify Automation Rules & Dashboards** | Yes | Yes | No | No | No |
| **Manage Users, Roles & Credentials** | Yes | No | No | No | No |
| **Ingest Telemetry & Heartbeats** | Yes | Yes | No | No | Yes (Scoped) |
| **View Audit Trail** | Yes | Yes | No | No | No |

---

## 4. Remote Action Allowlist Architecture

Unlike generic remote tools that pass arbitrary strings to `cmd.exe` or `/bin/sh`, NEXUS employs an **Action Registry Pattern**:

```
[Web PWA (iPad)] 
      │
      ▼  POST /api/v1/actions/{actionUuid}/execute
[Core API Security Guard]
      ├── 1. Check User/Kiosk Session RBAC
      ├── 2. Verify Action UUID in Strict Allowlist
      ├── 3. Validate Dynamic Parameters against Schema
      ├── 4. Check Cooldown & Debounce Locks
      ├── 5. Log to Audit Trail (Correlation ID)
      │
      ▼  Dispatched to Authorized Agent (e.g. Windows Gaming PC)
[Desktop Agent]
      └── Executes compiled native OS handler (Process.Start with hardcoded binary path)
```

**Prohibited Behaviors:**
- No `eval()`, no `sh -c`, no `cmd /c` with arbitrary user input.
- No direct database writes from the frontend.
- No unauthenticated endpoints except `/api/v1/health` and `/api/v1/auth/login`.

---

## 5. Defense-in-Depth for iPadOS 16 Physical Kiosk

1. **Guided Access (Acesso Guiado):** Hardens iPad hardware buttons (disables Home button, power button, volume buttons, and multi-touch gestures).
2. **Auto-Dimming & Night Protocol:** Automatically dims brightness during scheduled sleep hours (23:00 - 07:00) to protect LCD backlight and prevent room disturbance.
3. **Memory Ceiling (120 MB RAM Limit):** Dedicated client-side heap monitor cleans up stale SVG nodes, Canvas contexts, and disconnects unrendered widgets if memory exceeds safety threshold.
4. **Offline Resilience:** If Wi-Fi drops, PWA shows a sleek offline status overlay with last-known timestamp, smoothly retrying with exponential backoff without refreshing the entire browser tab.
