# ADR-001: Monorepo Architecture with Modular Monolith Backend
**Status:** Approved  
**Date:** 2026-12-14  
**Context:**  
NEXUS requires coordinating 16 distinct operational domains ranging from enterprise NOC/SOC to real-time gaming telemetry, Stream Deck macro execution, and personal productivity. Microservices would introduce significant operational overhead and memory consumption on the single dedicated Mini PC (4-8 vCPU, 8-16GB RAM).  
**Decision:**  
We adopt a monorepo architecture managed by pnpm workspaces and Turborepo, featuring:
1. `apps/core-api`: A modular monolith organizing domains into isolated, testable modules with unified persistence and authentication.
2. `apps/worker`: A dedicated worker process running background metric collection, scheduled checks, and automation queues.
3. `apps/web-pwa`: Next.js / React application compiled for maximum performance on WebKit.
4. `packages/*`: Shared contracts, security, UI tokens, and engines.  
**Consequences:**  
- Positive: Minimal memory footprint (~150MB for API + Worker), unified type safety via TypeScript, atomic commits across contracts, frontend, and backend.
- Negative: Requires careful internal modularization to prevent tight coupling.
