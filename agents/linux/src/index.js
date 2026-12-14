/**
 * NEXUS — Linux Server & Workstation Telemetry Collector
 */
export class LinuxAgent {
  getSystemMetrics() {
    return {
      platform: 'linux',
      hostname: 'nexus-core',
      kernel: '6.8.0-49-generic',
      cpuUsagePct: 11,
      ramTotalMb: 16384,
      ramUsedMb: 4210,
      dockerContainersRunning: 6,
      loadAvg: [0.15, 0.22, 0.18],
      uptimeSeconds: 864000
    };
  }
}
