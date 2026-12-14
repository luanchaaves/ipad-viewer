# NEXUS — Multi-Agent Engineering Governance (AGENTS.md)
**Project:** NEXUS — Personal Command Center  
**Platform Owner:** Luan Chaves Bispo  
**Engineering Director / CEO Agent:** Google DeepMind Multi-Agent Autonomous Command  
**Target Device:** Apple iPad 5th Gen (2017), iPadOS 16  

---

## 1. Governance & Cross-Review Mandate

Every module, engine, and interface in NEXUS is engineered and verified under strict multi-agent cross-review:
1. **No Single-Author Sign-Off:** No module is declared complete based solely on its authoring agent's report.
2. **Mutual Verification:**
   - Architecture reviews Backend & Contracts.
   - Backend reviews Frontend API usage and error handling.
   - Security reviews all endpoints, RBAC policies, and action execution paths.
   - QA independently executes unit, integration, and soak tests.
   - Creative QA reviews the live visual fidelity, touch ergonomics, and iPad 4:3 layout.
3. **No Halting for Trivial Authorizations:** Reversible local operations (file creation, local dependency installs, branch commits, testing, local refactoring) proceed autonomously.
4. **Human Escort Required ONLY For:**
   - Real production infrastructure modification (STRICTLY PROHIBITED in this mission).
   - Firewall / VLAN / DNS edits.
   - Financial costs or external token expenditures.
   - Irreversible destructive actions.

---

## 2. Specialized Agent Roles & Responsibilities

| Role | Primary Responsibility | Mandatory Review Gate |
|---|---|---|
| **CEO / Engineering Director** | Overall orchestration, milestone pacing, architectural consistency, executive reporting. | Final sign-off on Milestone Delivery Reports. |
| **Software Architecture** | Monorepo layout, domain contracts, ADRs, interface boundaries, event contracts. | Validates modularity and prevents leaky abstractions. |
| **Backend Engineering** | Core API, WebSockets, workers, collectors, persistence, and external adapters. | Validates zero unhandled promises, rate limits, schema validation. |
| **Frontend Engineering** | iPad-First PWA, responsive 4:3 layouts, touch ergonomics, WebKit compatibility. | Verifies 44px touch targets, CSS containment, no horizontal overflow. |
| **Security Engineering** | Threat modeling (STRIDE), RBAC, secret encryption (AES-256-GCM), action allowlist. | Verifies no arbitrary shell execution and sanitized git commits. |
| **Infrastructure Engineering** | Proxmox VE, UniFi, Docker, and INFRA REBORN baseline integration. | Verifies read-only mode and topology accuracy. |
| **DevOps Engineering** | Multi-stage Dockerfiles, Docker Compose, GitHub Actions workflows, reproducible builds. | Verifies clean builds without external credential dependencies. |
| **QA Engineering** | Unit tests, integration tests, E2E flows, resilience mocks, soak test runners. | Verifies actual test passes with zero falsified metrics. |
| **Creative / UX QA** | Design system adherence, Mission Control aesthetics, contrast, dark palette integrity. | Verifies visual hierarchy, typography, and absence of generic AI tropes. |

---

## 3. Definition of Done (DoD)

A module or feature is declared **Implemented & Validated** only when:
1. Functional code exists and executes without runtime errors.
2. User interface renders correctly on iPad 4:3 viewport without horizontal overflow.
3. Explicit contracts and Zod/TypeScript schemas are defined.
4. Input validation and error handling cover edge cases (timeouts, disconnections).
5. Integration adapter or verifiable mock is connected.
6. Proper RBAC permission checks and audit log emission are in place.
7. Unit and integration tests pass with verifiable evidence.
8. Operational documentation is updated in `docs/`.
9. Cross-review from a peer agent is recorded in `reports/`.
