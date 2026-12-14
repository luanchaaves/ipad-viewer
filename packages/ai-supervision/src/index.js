/**
 * NEXUS — Multi-Agent Supervision & Telemetry Ingestion Hub
 */

export class AgentSupervisor {
  constructor() {
    this.agents = new Map(); // agentId -> agentState
    this.tasks = new Map();  // taskId -> taskState
    this.eventLog = [];      // last 200 events
  }

  registerAgent({ id, name, role, provider, modelName }) {
    const agent = {
      id,
      name,
      role,
      provider: provider || 'Antigravity',
      modelName: modelName || 'gemini-2.5-pro',
      status: 'IDLE',
      currentTaskId: null,
      tokensUsed: 0,
      tasksCompleted: 0,
      registeredAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString()
    };
    this.agents.set(id, agent);
    return agent;
  }

  processEvent(event) {
    const { agentId, eventType, taskId, payload = {} } = event;
    const now = new Date().toISOString();

    const agent = this.agents.get(agentId) || this.registerAgent({
      id: agentId,
      name: payload.name || `Agent-${agentId}`,
      role: payload.role || 'Specialist',
      provider: payload.provider || 'Antigravity'
    });

    agent.lastSeenAt = now;

    // Event State Machine
    switch (eventType) {
      case 'agent.started':
        agent.status = 'ACTIVE';
        break;
      case 'agent.idle':
        agent.status = 'IDLE';
        agent.currentTaskId = null;
        break;
      case 'task.created':
      case 'task.started':
        agent.status = 'ACTIVE';
        agent.currentTaskId = taskId;
        this.tasks.set(taskId, {
          id: taskId,
          agentId,
          title: payload.title || 'Processing Task',
          status: 'IN_PROGRESS',
          progressPct: 0,
          startedAt: now
        });
        break;
      case 'task.progress':
        if (taskId && this.tasks.has(taskId)) {
          const t = this.tasks.get(taskId);
          t.progressPct = payload.progressPct ?? t.progressPct;
          t.step = payload.step;
        }
        break;
      case 'task.completed':
        agent.status = 'IDLE';
        agent.currentTaskId = null;
        agent.tasksCompleted++;
        if (taskId && this.tasks.has(taskId)) {
          const t = this.tasks.get(taskId);
          t.status = 'COMPLETED';
          t.completedAt = now;
        }
        break;
      case 'task.failed':
        agent.status = 'ERROR';
        if (taskId && this.tasks.has(taskId)) {
          const t = this.tasks.get(taskId);
          t.status = 'FAILED';
          t.error = payload.error;
          t.completedAt = now;
        }
        break;
      case 'approval.requested':
        agent.status = 'WAITING_APPROVAL';
        break;
    }

    if (payload.tokensUsed) {
      agent.tokensUsed += Number(payload.tokensUsed);
    }

    // Append to event log (capped at 200)
    this.eventLog.unshift({ ...event, receivedAt: now });
    if (this.eventLog.length > 200) {
      this.eventLog.pop();
    }

    return { agent, task: taskId ? this.tasks.get(taskId) : null };
  }

  getHierarchy() {
    return Array.from(this.agents.values()).map(a => ({
      ...a,
      currentTask: a.currentTaskId ? this.tasks.get(a.currentTaskId) : null
    }));
  }

  getActiveStats() {
    const all = Array.from(this.agents.values());
    return {
      totalAgents: all.length,
      activeAgents: all.filter(a => a.status === 'ACTIVE').length,
      idleAgents: all.filter(a => a.status === 'IDLE').length,
      waitingApproval: all.filter(a => a.status === 'WAITING_APPROVAL').length,
      totalTokens: all.reduce((sum, a) => sum + (a.tokensUsed || 0), 0)
    };
  }
}
