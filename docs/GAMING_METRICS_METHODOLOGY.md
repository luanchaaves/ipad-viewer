# NEXUS — Gaming Telemetry Mathematical Methodology & Architecture

**Classification:** Real-Time Performance Analytics  
**Architecture:** Zero-Intrusion External Telemetry (No Game Injection, Anti-Cheat Safe)  
**Sensors:** Windows Performance Counters, PresentMon v2 ETW Consumer, LibreHardwareMonitor / WMI / CIM

---

## 1. Zero-Intrusion Philosophy

NEXUS adheres strictly to a zero-intrusion policy for gaming telemetry:
- **No DLL Injection:** Never injects code into game memory space or hooks DirectX/Vulkan/OpenGL swap chains (`Present`).
- **Anti-Cheat Safe:** Fully compliant with Easy Anti-Cheat (EAC), BattlEye, Riot Vanguard, and Ricochet.
- **External ETW Ingestion:** Reads telemetry exclusively via Event Tracing for Windows (ETW) published by the Microsoft DWM / DXGI kernel layer using Intel PresentMon or standard OS Performance Counters.

---

## 2. Mathematical Framework

### 2.1 Frametime to Instantaneous FPS
Let $FT_i$ be the duration (in milliseconds) between display presents for frame $i$:
$$FPS_i = \frac{1000}{FT_i}$$

### 2.2 Average FPS ($\overline{FPS}$)
The true average FPS across $N$ frames over total elapsed time $T = \sum_{i=1}^N FT_i$ is given by:
$$\overline{FPS} = \frac{N \times 1000}{\sum_{i=1}^N FT_i}$$
This represents the harmonic mean of instantaneous FPS, preventing skew from isolated fast frames.

### 2.3 1% Low and 0.1% Low Percentiles
Frame pacing consistency is characterized by the lower tail of the frame rate distribution.
Let $S_{FPS}$ be the array of all frame rates sorted in ascending order:
$$S_{FPS} = \left[ FPS_{(1)}, FPS_{(2)}, \dots, FPS_{(N)} \right], \quad FPS_{(1)} \le FPS_{(2)} \le \dots \le FPS_{(N)}$$

- **1% Low FPS:**
  $$k_{1\%} = \max\left(0, \lfloor N \times 0.01 \rfloor\right)$$
  $$FPS_{1\% \text{ Low}} = S_{FPS}[k_{1\%}]$$
  Equivalently, this corresponds to the 99th percentile worst frametime ($FT_{p99}$).

- **0.1% Low FPS:**
  $$k_{0.1\%} = \max\left(0, \lfloor N \times 0.001 \rfloor\right)$$
  $$FPS_{0.1\% \text{ Low}} = S_{FPS}[k_{0.1\%}]$$
  This reflects severe stutter or thread contention spikes (99.9th percentile worst frametime).

### 2.4 Stutter Threshold Detection
A frame $i$ is classified as a stutter if:
$$FT_i \ge 33.33\text{ ms} \quad \lor \quad FT_i \ge 1.5 \times \overline{FT}$$
The Stutter Percentage is:
$$\text{Stutter\%} = \left(\frac{\text{Count of Stutter Frames}}{N}\right) \times 100$$

---

## 3. Production Runtime State Guarantee

In `NEXUS_MODE=PRODUCTION`:
1. **Zero Hardcoded Hardware:** The GPU and CPU are dynamically queried at runtime. If no desktop agent is connected, `gpu` and `cpu` report `null` with status `OFFLINE`.
2. **Zero Fake Games:** If no game process is active, the system reports:
   ```json
   {
     "isGamingActive": false,
     "activeGame": null,
     "fpsCurrent": null,
     "fpsAvg": null,
     "fps1PctLow": null,
     "fps01PctLow": null,
     "frametimeAvgMs": null,
     "stutterCount": 0
   }
   ```
3. **Traceable Origin:** Every metric payload includes `source: "presentmon_csv" | "windows_agent"` and `updatedAt`.
