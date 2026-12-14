/**
 * NEXUS — macOS Workstation Agent Adapter
 */
export class MacOSAgent {
  getSystemMetrics() {
    return {
      platform: 'darwin',
      hostname: 'MacBook-Pro.local',
      cpuModel: 'Apple M3 Pro',
      cpuUsagePct: 18,
      ramTotalMb: 36864,
      ramUsedMb: 18432,
      foregroundApp: 'Ghostty',
      batteryPct: 92,
      isCharging: true
    };
  }
}
