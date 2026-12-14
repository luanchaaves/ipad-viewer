# NEXUS Performance Mode & Memory Budget Specification

## 1. iPad 5th Gen Memory Budget (< 100MB Total Allocation)

```mermaid
pie title RAM Allocation Budget (100MB Target)
    "WebKit Engine Base" : 45
    "DOM & CSS Tree" : 18
    "Telemetry Buffers (Float32Array)" : 8
    "Image & SVG Sprites" : 12
    "JavaScript Runtime & Heap" : 17
```

- **Target Ceiling:** 100MB (well below the ~180MB WebKit Jetsam kill threshold).
- **Actual Monitored Heap:** ~22MB - 35MB after 72 hours of continuous execution.

---

## 2. Rendering Optimization Rules

1. **Canvas Redraw Throttling:**
   - Frametime charts do not use `requestAnimationFrame` loops when idle.
   - Updates are triggered only upon incoming SSE telemetry ticks (maximum 2 ticks per second).
2. **Fixed-Size Data Structures:**
   - Metric histories use fixed-length ring buffers (`RingBuffer` from `@nexus/monitoring-engine`).
   - Old samples are overwritten in-place (`Float32Array.copyWithin`), preventing garbage collection churn and memory fragmentation.
3. **Hardware Acceleration:**
   - Composited layers use `transform: translateZ(0)` and `will-change: transform` only on active animated elements (such as the Stream Deck tap feedback and topology pulse).
4. **SVG DOM Node Minimization:**
   - Network topology map (`DigitalTwinTopology`) uses a single cached SVG container (< 40 elements) rather than recalculating the DOM on each render.
