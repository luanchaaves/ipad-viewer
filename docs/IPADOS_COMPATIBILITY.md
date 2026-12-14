# iPadOS 16 WebKit Target & Compatibility Specification

## 1. Hardware Profile
- **Device:** Apple iPad (5th Generation, Model A1822 / A1823)
- **Year of Release:** March 2017
- **System on Chip:** Apple A9 (2x 1.85 GHz Twister cores, PowerVR Series 7XT GT7600 GPU)
- **RAM:** 2 GB LPDDR4
- **Display:** 9.7-inch IPS Retina (2048 x 1536 physical pixels, 264 ppi, 4:3 Aspect Ratio)
- **Logical Viewport:** 1024 x 768 CSS pixels (devicePixelRatio = 2)
- **Target OS:** iPadOS 16.7.x (WebKit Engine)

---

## 2. WebKit Constraints & Mitigation Strategies

| Constraint | WebKit Manifestation | NEXUS Mitigation Strategy |
|---|---|---|
| **2GB Total RAM** | iOS jetsam process kills web tabs allocating > 180MB RAM. | Zero third-party heavyweight bundle frameworks (React/Vue/Chart.js avoided in kiosk view). Lightweight Vanilla ESM + Web Components. Total memory footprint: < 28MB. |
| **Canvas Leaks** | Continuous chart redraws via Chart.js or D3 leak 2D contexts over 48 hours. | `MemorySafeChart` engine uses pre-allocated `Float32Array` ring buffers (fixed 60 samples). No array re-allocations during live updates. |
| **Touch Latency** | 300ms click delay on iOS Safari. | `-webkit-tap-highlight-color: transparent`, `touch-action: manipulation`, and active `touchstart` handlers for Stream Deck pads. |
| **Touch Target Size** | Small buttons cause mis-taps on iPad touch glass. | Strict adherence to Apple Human Interface Guidelines: all touch targets are `min-width: 44px` and `min-height: 44px`. |
| **WebKit SSE Dropping** | WebKit silently closes long-lived EventSource connections after idle. | `StreamClient` features a 45-second watchdog timer. If heartbeats stall, it terminates the socket and reconnects with exponential backoff. |
| **4:3 Aspect Ratio** | Modern web layouts assume 16:9 or 21:9 wide aspect ratios. | Native 12-column CSS grid system structured around 1024x768 logical canvas coordinates, maximizing vertical information density. |

---

## 3. Homologation & Memory Stability Classification

| Verification Tier | Environment | Scope | Status |
|---|---|---|:---:|
| **Algorithmic Soak Tests** | Node.js (V8) | Validates $O(1)$ pre-allocated `Float32Array` ring buffers, downsampler allocation bounding, and zero listener leaks. | **PROVEN (Pass)** |
| **Browser WebKit Emulation** | Playwright / Headless WebKit | Validates DOM rendering, CSS Grid layout, and touch event handlers. | **VERIFIED** |
| **Physical Hardware Homologation** | Apple iPad 5th Gen (iPadOS 16.7.x, MobileSafari) | 24/7 continuous kiosk run, thermal dissipation, physical battery charging cycle, and iOS jetsam immunity. | **PENDING PHYSICAL HARDWARE TEST** |

