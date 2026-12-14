# NEXUS API Reference (v1.0.0)

Base URL: `http://<nexus-host>:3000/api/v1`

All responses follow standard HTTP status codes and JSON formatting.
Authentication is delivered via Bearer JWT (`Authorization: Bearer <token>`).

---

## 1. Core Endpoints

### `GET /health`
Returns the status, uptime, and version of the Core API engine.
- **Auth:** None
- **Response:**
  ```json
  {
    "status": "UP",
    "uptimeSeconds": 142.5,
    "version": "1.0.0",
    "timestamp": "2026-12-14T17:00:00.000Z"
  }
  ```

### `POST /auth/login`
Authenticates a user via credentials or iPad Kiosk PIN.
- **Body:** `{ "kioskPin": "1337" }` or `{ "username": "...", "password": "..." }`
- **Response:**
  ```json
  {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "usr-kiosk-01",
      "username": "ipad-kiosk-01",
      "role": "KIOSK"
    }
  }
  ```

### `GET /stream` (Server-Sent Events)
Continuous real-time SSE stream for live telemetry and event dispatching.
- **Headers:** `Accept: text/event-stream`
- **Events Emitted:**
  - `connected`: Initial connection handshake with server time
  - `heartbeat`: Keepalive heartbeat every 30 seconds
  - `telemetry_tick`: Live resource metrics and scores
  - `action_executed`: Broadcast of allowlisted action outcomes
  - `incident_update`: State changes in incident triage
  - `ai_event`: Multiagent task state changes

---

## 2. Operational Modules Endpoints

### `GET /overview`
Returns the high-level platform health score, open incidents, and subsystem summary.

### `GET /infrastructure`
Returns the dual-hypervisor state (`pve-v1`, `pve-01`), node CPU/RAM allocations, and registered VMs/workloads.

### `GET /noc`
Returns UniFi SDN topology, WAN ping latency, switch PoE consumption, and VLAN allocation.

### `GET /devops`
Returns GitHub Actions pipeline statuses and DORA metrics (Deployment Frequency, Lead Time, Change Failure Rate, MTTR).

### `GET /ai`
Returns the multiagent supervision status, agent states, task queues, and cumulative token consumption.

### `GET /applications`
Returns 30-day uptime and latency for business applications (RoboLed Partner, AutoDetail ERP, Gateway).

### `GET /bi`
Returns revenue metrics (MRR, ARR, active contracts). If requested with `Role: KIOSK` or unauthenticated, sensitive amounts are masked.

### `GET /soc`
Returns security posture, threat score, failed authentication audits, and inter-VLAN status.

### `GET /gaming`
Returns live PresentMon frametime buffer, FPS, 1% Low, GPU temperature, clock speed, and fan RPM.

### `GET /workstation`
Returns hardware telemetry and agent connection status for Windows PC Gamer and MacBook Pro.

### `GET /streaming`
Returns OBS Studio status, active scene, bitrate, and audio input volume levels.

### `GET /incidents`
Returns list of active P1-P4 incidents and MTTR statistics.

### `POST /incidents/:id/ack`
Acknowledges an open incident.

### `POST /incidents/:id/resolve`
Resolves an open incident with resolution timestamp.

### `GET /context`
Returns the Smart Context Engine's evaluated scenario (e.g. `EXECUTIVE`, `GAMING`, `AI_ENGINEERING`, `DEVOPS`).

---

## 3. Allowlisted Action Execution

### `POST /actions/execute`
Executes a strictly allowlisted command. Arbitrary shell commands are rejected by design.
- **Headers:** `Authorization: Bearer <token>`
- **Body:**
  ```json
  {
    "actionKey": "action.media.volume",
    "params": { "level": 80 }
  }
  ```
- **Allowlisted Action Keys:**
  - `action.media.mute`
  - `action.media.volume` (`level`: 0-100)
  - `action.obs.scene` (`sceneName`: string)
  - `action.obs.record` (`toggle`: boolean)
  - `action.obs.stream` (`toggle`: boolean)
  - `action.app.launch` (`application`: 'Steam' | 'Discord' | 'OBS' | 'Chrome')
  - `action.system.lock`
  - `action.system.sleep`
  - `action.homelab.nightmode` (`enabled`: boolean)
  - `action.incident.ack_all`
