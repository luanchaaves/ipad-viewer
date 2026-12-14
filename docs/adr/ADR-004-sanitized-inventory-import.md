# ADR-004: Sanitized Inventory Versioning & Local Importer Architecture
**Status:** Approved  
**Date:** 2026-12-14  
**Context:**  
The repository `https://github.com/luanchaaves/ipad-viewer` is hosted publicly on GitHub. INFRA REBORN integration artifacts (`reports/nexus-integration.json`, `inventory.json`) contain private local IP addresses, MAC addresses, hardware models, and internal network topology. Versioning real private data would violate the Product Owner's security and privacy directives.  
**Decision:**  
1. All files versioned in git contain synthetic, sanitized values (e.g. `10.0.0.x`, anonymized MAC addresses).
2. A dedicated local importer script (`scripts/import-infra-reborn.ts`) reads real reports from the local environment if present (`C:\Users\Luan Chaves\.gemini\antigravity\scratch\infra-reborn\reports\nexus-integration.json`) and populates the local development SQLite/Postgres database.
3. `.gitignore` strictly blocks any file containing `*.private.*`, `*.live.json`, or real `.env` secrets.  
**Consequences:**  
- Positive: Safe for public GitHub hosting while allowing complete, real local fidelity when running on the owner's machine.
- Negative: Requires one initial import command when setting up a new development environment with real data.
