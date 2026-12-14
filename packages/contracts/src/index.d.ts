export type UserRole = 'ADMIN' | 'OPERATOR' | 'VIEWER' | 'KIOSK' | 'AGENT';

export type HealthStatus = 'HEALTHY' | 'DEGRADED' | 'DOWN' | 'UNKNOWN' | 'STALE' | 'MAINTENANCE';

export type IncidentSeverity = 'P1_CRITICAL' | 'P2_HIGH' | 'P3_MEDIUM' | 'P4_LOW';

export interface HostTelemetry {
  hostId: string;
  hostname: string;
  cpuUsagePct: number;
  ramUsedMb: number;
  ramTotalMb: number;
  swapUsedMb: number;
  status: HealthStatus;
  updatedAt: string;
}

export interface GamingTelemetry {
  fps: number;
  fpsAvg: number;
  fpsMin: number;
  fps1PctLow: number;
  fps01PctLow: number;
  frametimeMs: number;
  gpuUsagePct: number;
  gpuTempC: number;
  gpuHotspotTempC?: number;
  vramUsedMb: number;
  cpuUsagePct: number;
  cpuTempC: number;
  activeGame?: string;
  sessionDurationSec: number;
  timestamp: string;
}

export interface NetworkTopologyNode {
  id: string;
  name: string;
  type: 'GATEWAY' | 'SWITCH' | 'ACCESS_POINT' | 'HOST' | 'VM' | 'CLIENT';
  ip: string;
  status: HealthStatus;
  poeWatts?: number;
  connectedTo?: string[];
}

export interface AiAgentStatus {
  id: string;
  name: string;
  role: string;
  provider: 'Antigravity' | 'Claude Code' | 'Codex' | 'Cursor' | 'Ollama';
  status: 'ACTIVE' | 'IDLE' | 'WAITING_APPROVAL' | 'ERROR';
  currentTask?: string;
  tokensUsed: number;
  lastActive: string;
}

export interface IncidentRecord {
  id: string;
  title: string;
  severity: IncidentSeverity;
  status: 'OPEN' | 'INVESTIGATING' | 'MITIGATED' | 'RESOLVED';
  source: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface ActionDescriptor {
  actionKey: string;
  name: string;
  category: 'MEDIA' | 'WORKSTATION' | 'STREAM' | 'DOCKER' | 'DEVOPS';
  requiresConfirm: boolean;
  cooldownMs: number;
}
