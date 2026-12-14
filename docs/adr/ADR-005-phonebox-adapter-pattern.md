# ADR-005: Decoupled PhoneBox Adapter Pattern & Upstream MIT Compliance
**Status:** Approved  
**Date:** 2026-12-14  
**Context:**  
PhoneBox (ersinkoc/phonebox) is a valuable open-source reference project containing widget concepts, C# telemetry integrations, and media control. However, tightly coupling NEXUS directly to PhoneBox's monolithic codebase would introduce unnecessary Android-specific code, legacy WinForms dependencies, and architectural rigidity.  
**Decision:**  
1. All PhoneBox concepts are adapted through an isolated adapter layer in `integrations/phonebox/`.
2. Upstream widget definitions (`widgets.json`) are translated into strongly-typed Zod schemas in `packages/contracts/`.
3. The upstream MIT license is strictly preserved in `integrations/phonebox/LICENSE.phonebox` and in adapted files.
4. Android-exclusive features (e.g. ADB reverse, native Android intents) are provided with modern web/WebSocket equivalents.  
**Consequences:**  
- Positive: Complete upstream compliance, modular extensibility, and clean separation between upstream concepts and NEXUS core services.
- Negative: Requires maintenance of conversion mappings between PhoneBox schemas and NEXUS schemas.
