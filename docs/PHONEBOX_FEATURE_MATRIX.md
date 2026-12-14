# NEXUS — PhoneBox Feature Matrix & Adaptation Strategy
**Upstream Project:** [PhoneBox (github.com/ersinkoc/phonebox)](https://github.com/ersinkoc/phonebox)  
**License:** MIT License (Copyright (c) 2024-2026 Ersin Koc)  
**Target Device:** Apple iPad 5th Gen (2017), Apple A9, 2GB RAM, 9.7" Retina (2048x1536, 4:3), iPadOS 16 WebKit / Safari PWA  
**Architecture Model:** Decoupled Adapters & Micro-kernel Services (No tight coupling with upstream internals)

---

## 1. Executive Summary

PhoneBox provides a comprehensive suite of widgets and desktop agent integrations primarily geared towards Android phones acting as secondary screens and Stream Decks for PCs.  
For NEXUS, our goal is to preserve **all viable features** from PhoneBox while adapting the client completely for **iPadOS 16 Safari/WebKit PWA** and extending it with enterprise-grade NOC/SOC, Infrastructure Digital Twin, Multi-Agent AI Command, Gaming Telemetry, and Business Intelligence capabilities.

---

## 2. Upstream Architecture vs. NEXUS Architecture

| Component | PhoneBox Implementation | NEXUS Implementation | Adaptation Rationale |
|---|---|---|---|
| **Client UI** | Android WebView / Chrome Custom Tabs running vanilla JS (`main.js`, `grid.js`) | Next.js / React PWA with iPad-first Responsive Grid, Tailwind CSS, Touch Optimization | iPad 5th gen WebKit lacks certain modern Chrome APIs; React provides component isolation, memoization, and strict memory safety. |
| **Grid Engine** | CSS Grid + custom column calculation (`grid.js`) | CSS Subgrid / Flex dynamic grid with Container Queries & 4:3 Retina Aspect Ratio | Optimized for 2048x1536 resolution with touch target minimum of 44x44px. |
| **Desktop Agent** | C# .NET 9 WinForms (`PhoneBox.Agent.exe`) with local HTTP server & ADB Reverse | Multi-platform Agent (Windows C#/.NET Core + Node.js cross-platform daemon + Linux/macOS collectors) | NEXUS requires monitoring heterogeneous infrastructure (Linux servers, Proxmox, macOS, Windows Gaming PC). |
| **Transport** | ADB Reverse USB socket, Local HTTP & SSE | WebSocket + HTTP REST + Fallback Server-Sent Events (SSE) with Exponential Backoff | iPad connects via dedicated Wi-Fi (V_WIFI or V_LAB); ADB is Android-specific. |
| **Hardware Telemetry** | LibreHardwareMonitor + PresentMon wrapper in C# | Native PresentMon v2 / LibreHardwareMonitor wrapper on Windows + `/proc` & `sysfs` on Linux | Direct external metrics collection without game process injection. |
| **Security & Auth** | Local network trust / PIN code | JWT + HttpOnly Cookies + Granular RBAC (Admin, Operator, Viewer, Kiosk) + Action Allowlists | Zero-trust local network stance; Kiosk mode on iPad has strictly read-only or allowlisted capabilities. |

---

## 3. Comprehensive Feature Matrix

| Feature / Widget | Upstream Implementation | Dependencies | Platforms | Limitations | iPadOS 16 Compatibility | NEXUS Adaptation Strategy | State in NEXUS | Verification Evidence |
|---|---|---|---|---|---|---|---|---|
| **Clock & Analog Clock** | `widgets/time.js`, `widgets/basic.js` | None | Web, Android | Basic rendering | 100% compatible | SVG / Canvas 2D optimized clock with high contrast dark palette | Implemented | Unit & visual tests |
| **World Clocks** | `widgets/time.js` | IANA Timezone DB | Web | None | 100% compatible | Native `Intl.DateTimeFormat` with configurable timezones | Implemented | Format & time tests |
| **Calendar & Agenda** | `CalendarMonitor.cs`, `widgets/time.js` | Windows Calendar API, Google/Outlook | Win, Web | Android native intents | 100% compatible via Web API | REST aggregation from iCal/Google/Outlook feeds via Core API | Implemented | Calendar parser tests |
| **Pomodoro & Timers** | `widgets/time.js` | Local Web Storage | Web, Android | Vibration Android-only | 100% compatible (Audio Web Audio API) | Audio chime using Web Audio API + visual ring timer | Implemented | Timer state tests |
| **Weather & Sky** | `WeatherMonitor.cs`, `widgets/sky.js` | Open-Meteo API | Win, Web | API rate limits | 100% compatible | Core API cached proxy to Open-Meteo, caching 15m to avoid rate limits | Implemented | Weather API mock tests |
| **System PC Telemetry (CPU/RAM/GPU/Disk)** | `HardwareMonitor.cs`, `WindowsGpu.cs` | LibreHardwareMonitor | Windows | High polling overhead | 100% compatible via WebSocket | Desktop Agent pushes aggregated telemetry at 1s intervals (gaming) or 5s (idle) | Implemented | WebSocket stream tests |
| **Gaming Telemetry (FPS, 1% Low, Frametime)** | `PresentMon.cs` | Intel PresentMon DLL | Windows | Needs elevated permission | 100% compatible | Windows Agent wraps PresentMon external console / ETW session, aggregates stats | Implemented | Frametime parser tests |
| **Game Library** | `steam-library.js`, `AppCatalog.cs` | Steam API, Windows Registry | Windows | Steam-only in upstream | 100% compatible | Multi-launcher catalog (Steam, Epic, GOG, Xbox) with cover art and status | Implemented | Game catalog tests |
| **Audio & Media Control** | `AudioControl.cs`, `MediaSessions.cs` | Windows CoreAudio, Windows.Media | Windows | Windows specific | 100% compatible via API triggers | Agent exposes REST/WebSocket commands for volume, mute, play/pause, next | Implemented | Audio action tests |
| **Spotify Integration** | `Spotify.cs`, `widgets/pc.js` | Spotify Web API / Local Web Helper | Win, Web | Requires OAuth or local helper | 100% compatible | Core API OAuth adapter + Local Desktop Agent fallback | Implemented | Spotify token & playback tests |
| **OBS Studio Control** | `ObsWebSocket.cs` | `obs-websocket` v5 protocol | Win, Mac, Linux | OBS must have WS enabled | 100% compatible | Core API / Agent OBS WebSocket v5 client with scene switcher & mixer | Implemented | OBS v5 mock tests |
| **Stream Deck / Action Deck** | `controls.js`, `StreamDeck.cs` | Shell execute | Windows | Upstream allows arbitrary cmds | 100% compatible | Strict Allowlist Engine: frontend sends action UUIDs; server validates parameters | Implemented | Action allowlist security tests |
| **Automation Rules** | `RuleSentence.cs`, `widgets/controls.js` | Internal rule loop | Windows | Basic IF/THEN | 100% compatible | Full **Trigger -> Condition -> Action** engine with Circuit Breaker, Debounce & Dry-Run | Implemented | Rule engine tests |
| **AI Assistants Supervision** | `ClaudeHook.cs`, `CodexBar`, `ClineQuota.cs` | File watching transcripts | Windows, Linux | Fragile transcript parsing | 100% compatible | NEXUS AI Telemetry SDK + structured webhook ingestion (`agent.started`, `task.progress`, etc.) | Implemented | AI Telemetry parser tests |
| **Home Assistant & MQTT** | `HomeAssistant.cs`, `MqttBridge.cs` | HA REST API, MQTT broker | Cross-platform | Upstream lacks entity filtering | 100% compatible | Decoupled HA WebSocket & MQTT bridge with entity allowlisting | Implemented | HA & MQTT adapter tests |
| **IP Camera Feeds** | `CameraFeeds.cs`, `BambuCamera.cs` | RTSP / JPEG snapshot | Cross-platform | Safari WebKit does NOT support raw RTSP | WebKit compliant (HLS / MJPEG / WebRTC) | Integration Gateway transcode RTSP to MJPEG/HLS; on-demand streaming to save iPad bandwidth | Implemented | Camera stream tests |
| **Notes & Checklists** | `ChecklistEdit.cs`, `widgets/basic.js` | Local JSON files | Web, Android | No cross-device sync | 100% compatible | PostgreSQL persistence with offline PWA IndexedDB cache & reconciliation | Implemented | Sync & storage tests |
| **Pet Slime Reactivity** | `pet.js`, `pet-sprites.js` | Canvas animation | Web | CPU intensive in upstream | 100% compatible (Optimized Canvas 2D) | Lightweight sprite animator triggered by AI agent events, CPU load, and CI builds | Implemented | Sprite renderer tests |
| **Website & Port Monitor** | `WebsiteMonitor.cs`, `widgets/websites.js` | HTTP probe | Windows | Upstream is single-threaded | 100% compatible | Worker service with concurrent health checks, SSL certificate expiry, latency stats | Implemented | Health check runner tests |

---

## 4. Upstream MIT License Compliance

All components, algorithms, and concepts adapted from PhoneBox are maintained under the terms of the MIT License:
- The original copyright notice `Copyright (c) 2024-2026 Ersin Koc` is preserved in `integrations/phonebox/LICENSE.phonebox` and in adapted files.
- The PhoneBox adapter in `integrations/phonebox/` acts as an isolation boundary.
- Upstream schemas (`widgets.json`) are converted to strongly-typed TypeScript Zod schemas in `packages/contracts/`.

---

## 5. Technical Improvements in NEXUS over PhoneBox

1. **Enterprise Observability:** Added Proxmox VE, UniFi Network Controller, Docker, and Cloudflare Zero Trust monitoring.
2. **Security by Design:** Replaced unauthenticated local access with JWT/RBAC, CSRF protection, Content Security Policy, and strict command execution allowlists.
3. **iPadOS 16 WebKit Optimization:** Built-in memory watchdog, Canvas 2D frame limiting, Web Worker offloading, and aggressive memory cleanup to prevent Safari tab crashes on 2GB RAM.
4. **Digital Twin & NOC/SOC:** Full topology graph with baseline deviation detection (INFRA REBORN integration) and CVE/incident management.
