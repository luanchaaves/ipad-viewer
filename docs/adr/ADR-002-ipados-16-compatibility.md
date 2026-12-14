# ADR-002: iPadOS 16 WebKit Target & Memory Preservation Protocol
**Status:** Approved  
**Date:** 2026-12-14  
**Context:**  
The target terminal is an Apple iPad 5th Generation (2017) equipped with an Apple A9 processor and 2GB of LPDDR4 RAM running iPadOS 16. The MobileSafari / WebKit process enforces strict per-tab memory limits (~150-200MB max before triggering a silent tab reload/crash). Modern heavy client-side libraries and unthrottled DOM mutations will cause instability.  
**Decision:**  
1. All charts and real-time graphs will use lightweight Canvas 2D or static SVG renderers with fixed-length ring buffers.
2. WebSockets will multiplex all widget subscriptions through a single persistent connection.
3. High-frequency gaming telemetry (e.g. 1-second interval) will only be dispatched when the Gaming Center tab is actively in the viewport. Unrendered widgets will disconnect their telemetry listeners.
4. Client-side memory watchdog monitors DOM node counts and triggers garbage collection sweeps every 5 minutes.  
**Consequences:**  
- Positive: Rock-solid 24/7 uptime without memory leaks or Safari reloads.
- Negative: Cannot use heavy, full-featured charting suites that allocate unconstrained DOM nodes.
