# NEXUS — Multi-Agent Engineering Governance (AGENTS.md)
**Project:** NEXUS — Personal Command Center  
**Platform Owner:** Luan Chaves Bispo  
**Engineering Director / CEO Agent:** Google DeepMind Multi-Agent Autonomous Command  
**Target Display Device:** Apple iPad 5th Gen (2017), iPadOS 16  
**Target Hosting Infrastructure:** Dedicated Proxmox Mini PC (Host 3) / Docker Compose / PostgreSQL 16  

---

## 1. Governance & Cross-Review Mandate

Every module, engine, and interface in NEXUS is engineered and verified under strict multi-agent cross-review:
1. **No Single-Author Sign-Off:** No module is declared complete based solely on its authoring agent's report.
2. **Mutual Verification:**
   - Architecture reviews Backend & Contracts.
   - Backend reviews Frontend API usage and error handling.
   - Security reviews all endpoints, RBAC policies, TLS pinning, and action execution paths.
   - QA independently executes unit, integration, and soak tests.
   - Creative QA reviews the live visual fidelity, touch ergonomics, and iPad 4:3 layout.
3. **Autonomous Execution Mandate:**
   - Plan, implement, test, audit, correct, and advance autonomously across all 18 execution phases without halting after milestones for intermediate prompts.
   - Reversible local operations (file creation, local dependency installs, branch commits, testing, local refactoring, build restarts) proceed autonomously.
4. **Human Escalation Required ONLY For:**
   - Indispensable credentials missing or not provisioned.
   - External modifications to production infrastructure (STRICTLY PROHIBITED without explicit authority).
   - Physical hardware dependencies (e.g. Host 3 PSU delivery).
   - Risk of data loss or production downtime.
   - Financial costs or external token expenditures.
   - Administrative access outside authorized read-only scope.

---

## 2. Specialized Agent Roles & Responsibilities

| Role | Primary Responsibility | Mandatory Review Gate |
|---|---|---|
| **CTO & Product Owner** | Strategic vision, acceptance criteria arbitration, phase transitions, and final delivery certification. | Final sign-off on Milestone Delivery and Definition of Done. |
| **Software Architect** | Monorepo layout, domain contracts, ADRs, interface boundaries, event contracts, PostgreSQL schema. | Validates modularity and prevents leaky abstractions. |
| **Backend Engineer** | Core API, WebSockets, workers, collectors, persistence repositories, and external adapters. | Validates zero unhandled promises, rate limits, and schema validation. |
| **DevOps & SRE** | Multi-stage Dockerfiles, Docker Compose, GitHub Actions CI/CD workflows, automated backup/restore. | Verifies clean builds, health checks, and restart policies. |
| **DevSecOps** | Pre-flight TLS pinning, secret scanning, RBAC, session revocation, input sanitization, and vulnerability elimination. | Verifies no arbitrary shell execution and sanitized git commits. |
| **Full Stack Engineer** | End-to-end feature delivery, API-to-UI binding, telemetry normalization, state synchronization. | Verifies that all UI components render live authentic data or N/D. |
| **Observability Specialist** | Incident engine, health scheduling, Prometheus/Grafana metrics, MTTR/MTBF calculations, alerting. | Verifies alert deduplication, circuit breakers, and flapping suppression. |
| **Infrastructure & Network Specialist** | Proxmox VE, UniFi SDN, physical topology, dynamic node discovery, and read-only connectors. | Verifies authentic node identification and zero synthetic fallbacks. |
| **UI/UX Designer** | NEXUS Signature visual identity, iPadOS 16 4:3 touch ergonomics, contrast, dark palette integrity. | Verifies 44px touch targets, CSS containment, and no horizontal overflow. |
| **QA & Homologation Engineer** | Unit tests, integration tests, E2E flows, resilience mocks, soak test runners, CI arbiter. | Verifies actual test passes with zero falsified metrics. |

---

## 3. Telemetry Classification Taxonomy

Every metric exposed or rendered by NEXUS must adhere to the 6-tier classification standard:

1. **`LIVE_API`**: Direct, authenticated, low-latency API call to an authoritative subsystem (e.g., Proxmox REST API, UniFi Controller API, GitHub REST API).
2. **`LIVE_AGENT`**: Authenticated streaming or polling telemetry from a local endpoint agent (e.g., Windows Gaming Agent with PresentMon 2.6.1).
3. **`LIVE_PROBE`**: Network-level active TCP/HTTP synthetic probe validating reachability and latency when API credentials are unconfigured or in read-only audit.
4. **`HISTORICAL`**: Verified baseline inventory or snapshot data from verified audits (e.g., INFRA REBORN architectural records).
5. **`DEMO`**: Isolated sandboxed mock dataset strictly activated when `NEXUS_MODE=DEMO`. Never mixed with operational production data.
6. **`UNAVAILABLE`**: Explicit state when a sensor, host, or service cannot be reached. Renders as `null` in payloads and `N/D` on frontend cards.

---

## 4. Definition of Done (DoD)

A capability or module is strictly marked **`VALIDATED`** or **`IMPLEMENTED_NOT_PHYSICALLY_VALIDATED`** only when:
- [x] Code is fully implemented with robust error handling and boundary checks.
- [x] Backend contract and frontend Signature UI are fully bound and reactive.
- [x] Zero synthetic fallbacks or fake numbers in production mode; unavailable data explicitly shows `N/D`.
- [x] Authentication, RBAC, and TLS pre-flight pinning are enforced.
- [x] Unit and integration tests cover happy path, error scenarios, and negative auth.
- [x] Documentation is updated in persistent project memory.
- [x] Zero regressions introduced to existing modules (Gaming Center, Windows Agent).
- [x] Pushed to `feature/nexus-foundation` with 100% green CI confirmed on GitHub Actions.
