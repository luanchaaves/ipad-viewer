# ADR-003: Desktop Agent Communication Protocol & Strict Action Allowlist
**Status:** Approved  
**Date:** 2026-12-14  
**Context:**  
The Desktop Agent must run on the owner's Windows Gaming PC, macOS, and Linux workstations to report hardware telemetry, foreground application status, and execute media / application control actions triggered by the iPad Stream Deck.  
**Decision:**  
1. Desktop Agents initiate outbound connections to the NEXUS Core Gateway (eliminating the need to open inbound listening ports on the gaming workstation).
2. All communications are authenticated via mutual HMAC device tokens established during one-time pairing.
3. The Agent will strictly refuse arbitrary shell command strings. Actions are registered statically as discrete UUIDs with predefined parameter schemas (e.g. `action.media.volume`, `action.app.launch`, `action.screen.lock`).  
**Consequences:**  
- Positive: Zero-trust protection against remote code execution even if the web layer is compromised.
- Negative: Adding new custom actions requires registration in the action configuration dictionary.
