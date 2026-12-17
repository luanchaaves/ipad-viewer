/**
 * NEXUS — Incident Management & Correlation Engine
 */

export class IncidentManager {
  constructor() {
    this.incidents = new Map(); // id -> incident
    this.maintenanceWindows = []; // { source, startTime, endTime }
  }

  isUnderMaintenance(source) {
    const now = Date.now();
    return this.maintenanceWindows.some(m => {
      const match = !m.source || m.source === source;
      const active = now >= m.startTime && now <= m.endTime;
      return match && active;
    });
  }

  createIncident({ id, title, description, severity = 'P3_MEDIUM', source, runbookUrl }) {
    // Check maintenance suppression
    if (this.isUnderMaintenance(source)) {
      return { suppressed: true, reason: 'Suppressed by active maintenance window' };
    }

    const incidentId = id || crypto.randomUUID();
    const incident = {
      id: incidentId,
      title,
      description,
      severity,
      source,
      status: 'OPEN',
      runbookUrl: runbookUrl || `/docs/runbooks/${source || 'general'}.md`,
      createdAt: new Date().toISOString(),
      timeline: [
        {
          timestamp: new Date().toISOString(),
          action: 'CREATED',
          actor: 'INCIDENT_ENGINE',
          notes: `Incident automatically opened with severity ${severity}`
        }
      ]
    };

    this.incidents.set(incidentId, incident);
    return { suppressed: false, incident };
  }

  acknowledge(incidentId, actor) {
    const inc = this.incidents.get(incidentId);
    if (!inc) return null;
    inc.status = 'INVESTIGATING';
    inc.acknowledgedBy = actor;
    inc.timeline.push({
      timestamp: new Date().toISOString(),
      action: 'ACKNOWLEDGED',
      actor,
      notes: `Acknowledged by ${actor}`
    });
    return inc;
  }

  resolve(incidentId, actor, notes) {
    const inc = this.incidents.get(incidentId);
    if (!inc) return null;
    inc.status = 'RESOLVED';
    inc.resolvedAt = new Date().toISOString();
    inc.resolvedBy = actor;
    
    // Calculate MTTR in minutes
    const createdMs = new Date(inc.createdAt).getTime();
    const resolvedMs = new Date(inc.resolvedAt).getTime();
    inc.mttrMinutes = Math.round((resolvedMs - createdMs) / 60000);

    inc.timeline.push({
      timestamp: new Date().toISOString(),
      action: 'RESOLVED',
      actor,
      notes: notes || 'Incident resolved'
    });
    return inc;
  }

  getActiveIncidents() {
    return Array.from(this.incidents.values()).filter(i => i.status !== 'RESOLVED');
  }

  calculateStats() {
    const all = Array.from(this.incidents.values());
    const resolved = all.filter(i => i.status === 'RESOLVED' && i.mttrMinutes !== undefined);
    const avgMttr = resolved.length > 0 ? Math.round(resolved.reduce((s, i) => s + i.mttrMinutes, 0) / resolved.length) : null;

    return {
      total: all.length,
      active: all.filter(i => i.status !== 'RESOLVED').length,
      critical: all.filter(i => i.status !== 'RESOLVED' && i.severity === 'P1_CRITICAL').length,
      high: all.filter(i => i.status !== 'RESOLVED' && i.severity === 'P2_HIGH').length,
      avgMttrMinutes: avgMttr,
      mttrMinutes: avgMttr,
      slaCompliance: null
    };
  }
}
