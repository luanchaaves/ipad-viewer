/**
 * NEXUS — Core Type Contracts & Domain Models
 */

// User Roles & Access Control
export const ROLES = {
  ADMIN: 'ADMIN',
  OPERATOR: 'OPERATOR',
  VIEWER: 'VIEWER',
  KIOSK: 'KIOSK',
  AGENT: 'AGENT'
};

// Subsystem Health States
export const HEALTH_STATUS = {
  HEALTHY: 'HEALTHY',
  DEGRADED: 'DEGRADED',
  DOWN: 'DOWN',
  UNKNOWN: 'UNKNOWN',
  STALE: 'STALE',
  MAINTENANCE: 'MAINTENANCE'
};

// Incident Severities
export const INCIDENT_SEVERITY = {
  P1_CRITICAL: 'P1_CRITICAL',
  P2_HIGH: 'P2_HIGH',
  P3_MEDIUM: 'P3_MEDIUM',
  P4_LOW: 'P4_LOW'
};

// Action Allowlist Categories
export const ACTION_CATEGORIES = {
  MEDIA: 'MEDIA',
  WORKSTATION: 'WORKSTATION',
  STREAM: 'STREAM',
  DOCKER: 'DOCKER',
  DEVOPS: 'DEVOPS'
};

// Validation Helper
export function validateActionPayload(actionKey, params) {
  if (!actionKey || typeof actionKey !== 'string') {
    return { valid: false, error: 'Invalid or missing actionKey' };
  }
  // Allowlist schema validation
  if (actionKey.startsWith('action.media.volume')) {
    const level = params?.level;
    if (typeof level !== 'number' || level < 0 || level > 100) {
      return { valid: false, error: 'Volume level must be between 0 and 100' };
    }
  }
  return { valid: true };
}

// Telemetry Ingestion Payload Validator
export function validateTelemetryPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Payload must be an object' };
  }
  if (!payload.source || !payload.metrics || !Array.isArray(payload.metrics)) {
    return { valid: false, error: 'Missing source or metrics array in telemetry payload' };
  }
  return { valid: true };
}

// AI Agent Event Validator
export function validateAiEvent(event) {
  const allowedEvents = [
    'agent.started',
    'agent.idle',
    'task.created',
    'task.started',
    'task.progress',
    'task.completed',
    'task.failed',
    'approval.requested',
    'quality_gate.passed',
    'quality_gate.failed'
  ];
  if (!event || !allowedEvents.includes(event.eventType)) {
    return { valid: false, error: `Invalid eventType. Allowed: ${allowedEvents.join(', ')}` };
  }
  return { valid: true };
}
