import { MemorySafeChart } from '../components/canvas-chart.js';
import { StreamDeckGrid } from '../components/stream-deck.js';
import { DigitalTwinTopology } from '../components/digital-twin.js';
import { renderStudioView } from './studio.js';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

function fmtGb(bytes) {
  if (bytes == null || !Number.isFinite(Number(bytes))) return 'N/D';
  return `${(Number(bytes) / (1024 ** 3)).toFixed(1)} GB`;
}

function fmtPct(ratioOrPct) {
  if (ratioOrPct == null || !Number.isFinite(Number(ratioOrPct))) return 'N/D';
  const n = Number(ratioOrPct);
  const pct = n <= 1 && n >= 0 ? n * 100 : n;
  return `${Math.round(pct * 10) / 10}%`;
}

function fmtUptime(seconds) {
  if (seconds == null || !Number.isFinite(Number(seconds))) return 'N/D';
  const s = Number(seconds);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export const Views = {
  // 1. EXECUTIVE OVERVIEW (fallback / non-proposal view)
  executive: {
    title: 'Executive Overview',
    render: async (container, api, kiosk) => {
      const [ov, infra, net, ai, apps, inc] = await Promise.allSettled([
        api.get('/overview'),
        api.get('/infrastructure'),
        api.get('/network'),
        api.get('/ai'),
        api.get('/applications'),
        api.get('/incidents')
      ]);

      const overview = ov.status === 'fulfilled' && ov.value ? ov.value : {};
      const nodes = infra.status === 'fulfilled' && Array.isArray(infra.value?.nodes) ? infra.value.nodes : [];
      const onlineNodes = nodes.filter(n => n.status === 'online');
      const netData = net.status === 'fulfilled' && net.value ? net.value : {};
      const aiData = ai.status === 'fulfilled' && ai.value ? ai.value : { agents: [], status: 'STANDBY' };
      const appsList = apps.status === 'fulfilled' && Array.isArray(apps.value?.applications) ? apps.value.applications : [];
      const openInc = inc.status === 'fulfilled' && inc.value ? (inc.value.stats?.openP1P4 ?? (inc.value.incidents || []).filter(i => i.status !== 'RESOLVED').length) : 0;
      const mttr = inc.status === 'fulfilled' && inc.value?.stats?.mttrMinutes != null ? `${inc.value.stats.mttrMinutes} min` : 'N/D';

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header">
              <span class="card-title">Platform Health</span>
              <span class="card-badge ${overview.healthScore != null ? 'badge-green' : 'badge-amber'}">${overview.healthScore != null ? 'LIVE' : 'N/D'}</span>
            </div>
            <div class="metric-box">
              <div class="metric-value" style="color: var(--green);">${overview.healthScore != null ? `${overview.healthScore}%` : 'N/D'}</div>
              <div class="metric-label">Operational Score</div>
              <div class="metric-sub">PostgreSQL 16 Persistent</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header">
              <span class="card-title">Active Incidents</span>
              <span class="card-badge ${openInc === 0 ? 'badge-green' : 'badge-red'}">${openInc} OPEN</span>
            </div>
            <div class="metric-box">
              <div class="metric-value">${openInc}</div>
              <div class="metric-label">P1-P4 Open Issues</div>
              <div class="metric-sub">MTTR Avg: ${esc(mttr)}</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header">
              <span class="card-title">Hypervisors</span>
              <span class="card-badge badge-cyan">${nodes.length} HOSTS</span>
            </div>
            <div class="metric-box">
              <div class="metric-value" style="color: var(--cyan);">${nodes.length > 0 ? `${onlineNodes.length} / ${nodes.length}` : 'N/D'}</div>
              <div class="metric-label">${esc(nodes.map(n => n.node || n.alias).join(', ') || 'No nodes')}</div>
              <div class="metric-sub">${nodes.filter(n => (n.source || n.telemetrySource) === 'LIVE_API').length} LIVE_API • ${nodes.filter(n => (n.source || n.telemetrySource) === 'LIVE_PROBE').length} LIVE_PROBE</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header">
              <span class="card-title">AI Supervision</span>
              <span class="card-badge ${(aiData.agents?.length || 0) > 0 ? 'badge-purple' : 'badge-amber'}">${esc(aiData.status || 'STANDBY')}</span>
            </div>
            <div class="metric-box">
              <div class="metric-value" style="font-size: 20px; color: var(--purple);">${aiData.agents?.length || 0} Agents</div>
              <div class="metric-label">Connected Agents</div>
              <div class="metric-sub">Source: ${esc(aiData.source || 'UNAVAILABLE')}</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 7;">
            <div class="card-header">
              <span class="card-title">Core Subsystem Status</span>
              <span class="card-badge badge-green">LIVE TELEMETRY</span>
            </div>
            <table class="nexus-table">
              <thead>
                <tr><th>Subsystem</th><th>Status</th><th>Source</th><th>Detail</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td>Proxmox Hypervisors</td>
                  <td><span class="${onlineNodes.length > 0 ? 'badge-green' : 'badge-amber'} card-badge">${onlineNodes.length}/${nodes.length} ONLINE</span></td>
                  <td>${nodes.some(n => n.telemetrySource === 'LIVE_API') ? 'LIVE_API' : 'LIVE_PROBE'}</td>
                  <td>${esc(nodes.map(n => n.node || n.alias).join(', ') || 'N/D')}</td>
                </tr>
                <tr>
                  <td>UniFi SDN Controller</td>
                  <td><span class="${netData.telemetrySource === 'LIVE_API' ? 'badge-green' : 'badge-amber'} card-badge">${esc(netData.status || netData.telemetrySource || 'UNAVAILABLE')}</span></td>
                  <td>${esc(netData.telemetrySource || 'UNAVAILABLE')}</td>
                  <td>WAN ${netData.metrics?.internetLatencyMs != null ? `${netData.metrics.internetLatencyMs} ms` : 'N/D'}</td>
                </tr>
                <tr>
                  <td>Business Applications</td>
                  <td><span class="badge-cyan card-badge">${appsList.filter(a => a.status === 'HEALTHY' || a.healthStatus === 'HEALTHY').length}/${appsList.length} HEALTHY</span></td>
                  <td>LIVE_PROBE</td>
                  <td>${appsList.length} monitored endpoints</td>
                </tr>
                <tr>
                  <td>AI Agents</td>
                  <td><span class="${(aiData.agents?.length || 0) > 0 ? 'badge-purple' : 'badge-amber'} card-badge">${esc(aiData.status || 'STANDBY')}</span></td>
                  <td>${esc(aiData.source || 'UNAVAILABLE')}</td>
                  <td>${aiData.agents?.length || 0} connected</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="nexus-card" style="grid-column: span 5;">
            <div class="card-header">
              <span class="card-title">Digital Twin Snapshot</span>
              <span class="card-badge badge-cyan">TOPOLOGY</span>
            </div>
            <div id="exec-mini-twin"></div>
          </div>
        </div>
      `;

      new DigitalTwinTopology(container.querySelector('#exec-mini-twin')).render();
    }
  },

  // 2. INFRASTRUCTURE CENTER (Dynamic across ALL configured Proxmox nodes)
  infrastructure: {
    title: 'Infrastructure Center',
    render: async (container, api) => {
      let nodesData = [];
      let summary = {};
      try {
        const res = await api.get('/infrastructure');
        if (res) {
          nodesData = Array.isArray(res.nodes) ? res.nodes : [];
          summary = res.summary || {};
        }
      } catch {}

      const cardsHtml = nodesData.length > 0 ? nodesData.map(node => {
        const cpuStr = fmtPct(node.cpu);
        const cpuWidth = node.cpu != null ? Math.min(100, Math.round(node.cpu <= 1 ? node.cpu * 100 : node.cpu)) : 0;
        const memPctNum = (node.mem != null && node.maxmem) ? Math.min(100, Math.round((node.mem / node.maxmem) * 1000) / 10) : null;
        const memStr = memPctNum != null ? `${memPctNum}% (${fmtGb(node.mem)} / ${fmtGb(node.maxmem)})` : 'N/D';
        const src = node.source || node.telemetrySource || 'UNAVAILABLE';
        const srcBadge = src === 'LIVE_API' ? 'badge-green' : (src === 'LIVE_PROBE' ? 'badge-amber' : 'badge-red');
        const workloads = Array.isArray(node.workloads) ? node.workloads : [];

        return `
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">Host: ${esc(node.node || node.alias)}</span>
              <div style="display:flex; gap:6px;">
                <span class="card-badge ${srcBadge}">${esc(src)}</span>
                <span class="card-badge ${node.status === 'online' ? 'badge-green' : 'badge-red'}">${esc((node.status || 'unknown').toUpperCase())}</span>
              </div>
            </div>
            <div style="font-size: 11px; color: var(--text-dim); margin-bottom: 8px;">
              Uptime: ${esc(fmtUptime(node.uptime))} • Latency: ${node.latencyMs != null ? `${node.latencyMs} ms` : 'N/D'} • Source: ${esc(src)}
            </div>
            <div style="margin-bottom: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:11px;">
                <span>CPU Utilization</span><span>${esc(cpuStr)}</span>
              </div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width: ${cpuWidth}%;"></div></div>
            </div>
            <div style="margin-bottom: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:11px;">
                <span>RAM Allocation</span><span>${esc(memStr)}</span>
              </div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width: ${memPctNum ?? 0}%;"></div></div>
            </div>
            <table class="nexus-table" style="margin-top: 12px;">
              <thead><tr><th>VM / CT</th><th>Name</th><th>Status</th><th>RAM</th></tr></thead>
              <tbody>
                ${workloads.length > 0 ? workloads.map(w => `
                  <tr>
                    <td>${esc(w.vmid)}</td>
                    <td>${esc(w.name)}</td>
                    <td><span class="${w.status === 'running' ? 'badge-green' : 'badge-amber'} card-badge">${esc((w.status || 'N/D').toUpperCase())}</span></td>
                    <td>${esc(fmtGb(w.mem))}</td>
                  </tr>
                `).join('') : `<tr><td colspan="4" style="color:var(--text-dim); text-align:center;">${src === 'LIVE_API' ? 'No workloads reported' : 'Credentials required for VM/LXC API inventory (LIVE_PROBE only)'}</td></tr>`}
              </tbody>
            </table>
          </div>
        `;
      }).join('') : `
        <div class="nexus-card" style="grid-column: span 12;">
          <div class="card-header"><span class="card-title">Proxmox Infrastructure</span><span class="card-badge badge-amber">UNAVAILABLE</span></div>
          <div style="color:var(--text-dim); font-size:12px;">Nenhum nó Proxmox retornado pela API.</div>
        </div>
      `;

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header">
              <span class="card-title">Proxmox Fleet Overview</span>
              <span class="card-badge badge-cyan">${nodesData.filter(n => n.status === 'online').length} / ${nodesData.length} ONLINE</span>
            </div>
            <div style="display:flex; gap:24px; flex-wrap:wrap; font-size:12px; color:var(--text-dim);">
              <span>LIVE_API: <strong style="color:#00e599;">${nodesData.filter(n => (n.source || n.telemetrySource) === 'LIVE_API').length}</strong></span>
              <span>LIVE_PROBE: <strong style="color:#f59e0b;">${nodesData.filter(n => (n.source || n.telemetrySource) === 'LIVE_PROBE').length}</strong></span>
              <span>Workloads Descobertos: <strong style="color:#fff;">${summary.totalWorkloads ?? nodesData.reduce((s, n) => s + (n.workloads?.length || 0), 0)}</strong></span>
            </div>
          </div>
          ${cardsHtml}
        </div>
      `;
    }
  },

  // 3. NOC & DIGITAL TWIN
  noc: {
    title: 'NOC & Digital Twin',
    render: async (container, api) => {
      let netRes = null;
      try {
        netRes = await api.get('/network');
      } catch {}

      const m = netRes?.metrics || {};
      const src = netRes?.telemetrySource || m.source || 'UNAVAILABLE';
      const wanLatency = m.internetLatencyMs != null ? `${m.internetLatencyMs} ms` : 'N/D';
      const poeWatts = m.switchPoEUsageWatts != null ? `${m.switchPoEUsageWatts} W` : 'N/D';
      const clients = m.apClients != null ? m.apClients : 'N/D';
      const gatewayModel = m.gatewayModel || 'USG-3P';
      const apModel = m.apModel || 'AC LR';
      const srcBadge = src === 'LIVE_API' ? 'badge-green' : (src === 'LIVE_PROBE' ? 'badge-amber' : 'badge-red');

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header">
              <span class="card-title">Infrastructure Digital Twin — Topology</span>
              <span class="card-badge ${srcBadge}">${esc(src)}</span>
            </div>
            <div id="noc-digital-twin"></div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Gateway ${esc(gatewayModel)}</span><span class="card-badge ${srcBadge}">${esc(src)}</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(wanLatency)}</div>
              <div class="metric-label">WAN Latency</div>
              <div class="metric-sub">Packet Loss: ${m.packetLossPct != null ? `${m.packetLossPct}%` : 'N/D'}</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Switch US-16-150W</span><span class="card-badge ${srcBadge}">${esc(src)}</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(poeWatts)}</div>
              <div class="metric-label">PoE Power Usage</div>
              <div class="metric-sub">${src === 'LIVE_API' ? 'Live UniFi API' : 'View-Only UniFi credentials pending'}</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Wi-Fi Access Point</span><span class="card-badge badge-cyan">${esc(apModel)}</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(clients)}</div>
              <div class="metric-label">Active Wireless Clients</div>
              <div class="metric-sub">VLANs: ${netRes?.segments?.length ?? 'N/D'}</div>
            </div>
          </div>
        </div>
      `;
      new DigitalTwinTopology(container.querySelector('#noc-digital-twin')).render();
    }
  },

  // 4. DEVOPS CENTER (Real GitHub API or explicit UNAVAILABLE)
  devops: {
    title: 'DevOps Center',
    render: async (container, api) => {
      let data = null;
      try {
        data = await api.get('/devops');
      } catch {}

      const src = data?.source || data?.telemetrySource || 'UNAVAILABLE';
      const repos = Array.isArray(data?.repositories) ? data.repositories : [];
      const workflows = Array.isArray(data?.workflows) ? data.workflows : (Array.isArray(data?.runs) ? data.runs : []);
      const dora = data?.dora || {};

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">GitHub Connector</span><span class="card-badge ${src === 'LIVE_API' ? 'badge-green' : 'badge-amber'}">${esc(src)}</span></div>
            <div class="metric-box">
              <div class="metric-value">${repos.length}</div>
              <div class="metric-label">Tracked Repositories</div>
              <div class="metric-sub">${src === 'LIVE_API' ? 'Authenticated Read-Only' : 'GITHUB_TOKEN not configured'}</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Deployment Frequency</span><span class="card-badge badge-cyan">DORA</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(dora.deploymentFrequency ?? 'N/D')}</div>
              <div class="metric-label">Measured Frequency</div>
              <div class="metric-sub">Requires observation history</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Change Failure Rate</span><span class="card-badge badge-cyan">DORA</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(dora.changeFailureRate ?? 'N/D')}</div>
              <div class="metric-label">Measured Rollback Rate</div>
              <div class="metric-sub">Real CI runs only</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Lead Time</span><span class="card-badge badge-cyan">DORA</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(dora.leadTime ?? 'N/D')}</div>
              <div class="metric-label">Commit to Release</div>
              <div class="metric-sub">No synthetic defaults</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">GitHub Actions Pipelines</span><span class="card-badge ${src === 'LIVE_API' ? 'badge-green' : 'badge-amber'}">${esc(src)}</span></div>
            <table class="nexus-table">
              <thead><tr><th>Repository</th><th>Branch</th><th>Workflow</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody>
                ${workflows.length > 0 ? workflows.map(w => `
                  <tr>
                    <td>${esc(w.repo || w.repository)}</td>
                    <td>${esc(w.branch || w.head_branch || 'N/D')}</td>
                    <td>${esc(w.name || w.workflow || 'CI')}</td>
                    <td><span class="${(w.conclusion === 'success' || w.status === 'SUCCESS') ? 'badge-green' : 'badge-amber'} card-badge">${esc((w.conclusion || w.status || 'N/D').toUpperCase())}</span></td>
                    <td>${esc(w.updatedAt || w.updated_at || 'N/D')}</td>
                  </tr>
                `).join('') : `<tr><td colspan="5" style="color:var(--text-dim); text-align:center;">N/D — Configure read-only GITHUB_TOKEN in Settings to stream live GitHub Actions pipelines.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // 5. AI COMMAND CENTER (Zero fake agents in PRODUCTION)
  ai: {
    title: 'AI Command Center',
    render: async (container, api) => {
      let data = { agents: [], status: 'STANDBY', source: 'UNAVAILABLE' };
      try {
        const res = await api.get('/ai');
        if (res) data = res;
      } catch {}

      const agents = Array.isArray(data.agents) ? data.agents : [];
      const activeCount = agents.filter(a => a.status === 'ACTIVE' || a.status === 'IDLE').length;
      const src = data.source || (data._isDemo ? 'DEMO' : (agents.length > 0 ? 'LIVE_API' : 'UNAVAILABLE'));

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Supervision Status</span><span class="card-badge ${agents.length > 0 ? 'badge-green' : 'badge-amber'}">${esc(data.status || 'STANDBY')}</span></div>
            <div class="metric-box">
              <div class="metric-value" style="color: var(--purple);">${esc(data.status || 'STANDBY')}</div>
              <div class="metric-label">Agent Orchestrator</div>
              <div class="metric-sub">Source: ${esc(src)}</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Connected Agents</span><span class="card-badge badge-cyan">${activeCount} / ${agents.length}</span></div>
            <div class="metric-box">
              <div class="metric-value">${agents.length}</div>
              <div class="metric-label">Registered Active Agents</div>
              <div class="metric-sub">Zero simulated agents in PRODUCTION</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Success Rate</span><span class="card-badge badge-cyan">METRICS</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(data.successRate ?? 'N/D')}</div>
              <div class="metric-label">Verified Executions</div>
              <div class="metric-sub">Read-only supervision mode</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Registered Agent Roster</span><span class="card-badge ${agents.length > 0 ? 'badge-purple' : 'badge-amber'}">${agents.length} CONNECTED</span></div>
            <table class="nexus-table">
              <thead><tr><th>Agent ID</th><th>Role / Specialization</th><th>State</th><th>Tasks</th><th>Last Heartbeat</th></tr></thead>
              <tbody>
                ${agents.length > 0 ? agents.map(a => `
                  <tr>
                    <td>${esc(a.id)}</td>
                    <td>${esc(a.role || a.name || 'N/D')}</td>
                    <td><span class="${a.status === 'ACTIVE' ? 'badge-green' : 'badge-amber'} card-badge">${esc(a.status || 'UNKNOWN')}</span></td>
                    <td>${esc(a.tasksCompleted ?? 'N/D')}</td>
                    <td>${esc(a.lastHeartbeat ? new Date(a.lastHeartbeat).toLocaleTimeString('pt-BR') : 'N/D')}</td>
                  </tr>
                `).join('') : '<tr><td colspan="5" style="color:var(--text-dim); text-align:center;">STANDBY — No live AI agents registered via API in PRODUCTION.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // 6. APPLICATION SUPERVISION (Real /api/v1/applications probe results)
  applications: {
    title: 'Application Supervision',
    render: async (container, api) => {
      let apps = [];
      try {
        const res = await api.get('/applications');
        if (res && Array.isArray(res.applications)) apps = res.applications;
      } catch {}

      container.innerHTML = `
        <div class="grid-container">
          ${apps.length > 0 ? apps.map(app => {
            const st = app.status || app.healthStatus || 'UNAVAILABLE';
            const badge = st === 'HEALTHY' ? 'badge-green' : (st === 'DEVELOPMENT' || st === 'PLANNED' ? 'badge-cyan' : 'badge-red');
            return `
              <div class="nexus-card" style="grid-column: span 6;">
                <div class="card-header">
                  <span class="card-title">${esc(app.name)}</span>
                  <div style="display:flex; gap:6px;">
                    <span class="card-badge badge-cyan">${esc(app.lifecycle || app.environment || 'PROD')}</span>
                    <span class="card-badge ${badge}">${esc(st)}</span>
                  </div>
                </div>
                <div class="metric-box">
                  <div class="metric-value">${app.latencyMs != null ? `${app.latencyMs} ms` : 'N/D'}</div>
                  <div class="metric-label">HTTP ${app.httpStatus ?? 'N/D'} • Source: ${esc(app.telemetrySource || 'LIVE_PROBE')}</div>
                  <div class="metric-sub">${esc(app.url || app.endpoint || 'N/D')}</div>
                </div>
              </div>
            `;
          }).join('') : `
            <div class="nexus-card" style="grid-column: span 12;">
              <div class="card-header"><span class="card-title">Applications</span><span class="card-badge badge-amber">N/D</span></div>
              <div style="color:var(--text-dim);">No monitored applications returned.</div>
            </div>
          `}
        </div>
      `;
    }
  },

  // 7. BUSINESS INTELLIGENCE (Real /api/v1/bi or N/D)
  bi: {
    title: 'Business Intelligence',
    render: async (container, api, kiosk) => {
      let data = null;
      try {
        data = await api.get('/bi');
      } catch {}
      const isMasked = kiosk ? kiosk.isFinancialMasked : true;
      const maskClass = isMasked ? 'financial-sensitive financial-mask' : 'financial-sensitive revealed';
      const src = data?.source || data?.telemetrySource || 'UNAVAILABLE';

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 12;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span style="font-size: 12px; color: var(--text-dim);">🛡️ Privacy Kiosk Masking ativo • Fonte BI: <strong>${esc(src)}</strong></span>
              <button class="btn btn-primary" id="btn-bi-mask">👁️ Reveal / Mask Financials</button>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Monthly Recurring Revenue</span><span class="card-badge ${src === 'LIVE_API' ? 'badge-green' : 'badge-amber'}">${esc(src)}</span></div>
            <div class="metric-box">
              <div class="metric-value ${maskClass}">${esc(data?.mrr ?? 'N/D')}</div>
              <div class="metric-label">Aggregated MRR</div>
              <div class="metric-sub">${data?.mrr != null ? 'Aggregated Connector' : 'ERP Connector not configured'}</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Active Partners</span><span class="card-badge badge-cyan">B2B</span></div>
            <div class="metric-box">
              <div class="metric-value ${maskClass}">${esc(data?.activePartners ?? 'N/D')}</div>
              <div class="metric-label">Aggregated Count</div>
              <div class="metric-sub">No synthetic figures</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Annual Run Rate</span><span class="card-badge badge-purple">ARR</span></div>
            <div class="metric-box">
              <div class="metric-value ${maskClass}">${esc(data?.arr ?? 'N/D')}</div>
              <div class="metric-label">Projected ARR</div>
              <div class="metric-sub">Source: ${esc(src)}</div>
            </div>
          </div>
        </div>
      `;
      container.querySelector('#btn-bi-mask')?.addEventListener('click', () => kiosk?.toggleFinancialMask());
    }
  },

  // 8. SOC (Real /api/v1/security data & PostgreSQL audit trail)
  soc: {
    title: 'Security Operations Center',
    render: async (container, api) => {
      let sec = null;
      try {
        sec = await api.get('/security');
      } catch {}

      const logs = Array.isArray(sec?.recentAuditLogs) ? sec.recentAuditLogs : (Array.isArray(sec?.auditLogs) ? sec.auditLogs : []);
      const sessions = sec?.activeSessions ?? 'N/D';
      const devices = sec?.pairedDevices ?? 'N/D';
      const failed24h = sec?.failedLogins24h ?? 'N/D';
      const tlsStatus = sec?.tlsStatus || 'PRIVATE_CA_TLS13';

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">TLS & Auth</span><span class="card-badge badge-green">ACTIVE</span></div>
            <div class="metric-box">
              <div class="metric-value" style="font-size:18px; color: var(--green);">${esc(tlsStatus)}</div>
              <div class="metric-label">HttpOnly Session Cookies</div>
              <div class="metric-sub">TLS Pinning before secret send</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Active Sessions</span><span class="card-badge badge-cyan">PG16</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(sessions)}</div>
              <div class="metric-label">PostgreSQL Verified</div>
              <div class="metric-sub">Revocation enforced on logout</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Paired Devices</span><span class="card-badge badge-cyan">AGENTS</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(devices)}</div>
              <div class="metric-label">Registered Workstations</div>
              <div class="metric-sub">Read-only telemetry keys</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Failed Logins</span><span class="card-badge badge-amber">AUDIT</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(failed24h)}</div>
              <div class="metric-label">Recorded Rejections</div>
              <div class="metric-sub">Rate-limited endpoints</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">PostgreSQL Audit Trail</span><span class="card-badge badge-cyan">${logs.length} EVENTS</span></div>
            <table class="nexus-table">
              <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Resource</th><th>Result</th></tr></thead>
              <tbody>
                ${logs.length > 0 ? logs.slice(0, 15).map(l => `
                  <tr>
                    <td>${esc(l.timestamp ? new Date(l.timestamp).toLocaleString('pt-BR') : 'N/D')}</td>
                    <td>${esc(l.actor || 'system')}</td>
                    <td>${esc(l.action || 'N/D')}</td>
                    <td>${esc(l.resource || 'N/D')}</td>
                    <td><span class="${(l.result === 'SUCCESS' || l.result === 'OK' || l.result === 'ALLOWED') ? 'badge-green' : 'badge-amber'} card-badge">${esc(l.result || 'OK')}</span></td>
                  </tr>
                `).join('') : '<tr><td colspan="5" style="color:var(--text-dim); text-align:center;">No audit entries recorded yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // 9. GAMING CENTER (fallback; main view uses ProposalD.renderGaming)
  gaming: {
    title: 'Gaming Center',
    render: async (container, api) => {
      let g = null;
      try { g = await api.get('/gaming'); } catch {}
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Gaming Telemetry</span><span class="card-badge ${g?.connected ? 'badge-green' : 'badge-amber'}">${g?.connected ? 'LIVE_AGENT' : 'OFFLINE'}</span></div>
            <div class="metric-box">
              <div class="metric-value">${g?.fpsCurrent != null ? `${g.fpsCurrent} FPS` : 'N/D'}</div>
              <div class="metric-label">${esc(g?.activeGame || 'No active game')} • GPU: ${esc(g?.gpu?.model || 'N/D')}</div>
              <div class="metric-sub">Source: ${esc(g?.source || 'UNAVAILABLE')}</div>
            </div>
          </div>
        </div>
      `;
    }
  },

  // 10. WORKSTATION CENTER (Real paired devices from PostgreSQL)
  workstation: {
    title: 'Workstation Center',
    render: async (container, api) => {
      let devices = [];
      let gaming = null;
      try {
        const [dRes, gRes] = await Promise.allSettled([api.get('/devices'), api.get('/gaming')]);
        if (dRes.status === 'fulfilled' && Array.isArray(dRes.value?.devices)) devices = dRes.value.devices;
        if (gRes.status === 'fulfilled') gaming = gRes.value;
      } catch {}

      container.innerHTML = `
        <div class="grid-container">
          ${devices.length > 0 ? devices.map(d => {
            const online = d.status === 'ONLINE';
            const cpu = d.metrics?.cpuUsagePct ?? (online && gaming?.cpu?.usagePct != null ? gaming.cpu.usagePct : null);
            const gpuTemp = d.metrics?.gpuTempC ?? (online && gaming?.gpu?.tempC != null ? gaming.gpu.tempC : null);
            return `
              <div class="nexus-card" style="grid-column: span 6;">
                <div class="card-header">
                  <span class="card-title">${esc(d.name || d.id)} (${esc(d.platform || 'unknown')})</span>
                  <span class="card-badge ${online ? 'badge-green' : 'badge-red'}">${esc(d.status || 'OFFLINE')}</span>
                </div>
                <div style="font-size: 11px; color: var(--text-dim); margin-bottom: 8px;">
                  ID: ${esc(d.id)} • Last Heartbeat: ${esc(d.lastSeen ? new Date(d.lastSeen).toLocaleString('pt-BR') : 'N/D')}
                </div>
                <div class="metric-box">
                  <div class="metric-value">CPU ${cpu != null ? `${cpu}%` : 'N/D'} • GPU ${gpuTemp != null ? `${gpuTemp}°C` : 'N/D'}</div>
                  <div class="metric-label">${esc(gaming?.gpu?.model || d.hardware?.gpu || 'Sensor telemetry via LIVE_AGENT')}</div>
                  <div class="metric-sub">Read-only mode active (remote power commands disabled)</div>
                </div>
              </div>
            `;
          }).join('') : `
            <div class="nexus-card" style="grid-column: span 12;">
              <div class="card-header"><span class="card-title">Paired Workstations</span><span class="card-badge badge-amber">NONE PAIRED</span></div>
              <div style="color:var(--text-dim); font-size:12px;">No workstation agent currently paired with this NEXUS server.</div>
            </div>
          `}
        </div>
      `;
    }
  },

  // 11. STREAMING CENTER (Real OBS WebSocket state or explicit UNAVAILABLE)
  streaming: {
    title: 'Streaming Center',
    render: async (container, api) => {
      let s = null;
      try { s = await api.get('/streaming'); } catch {}
      const connected = Boolean(s?.connected || s?.obsConnected);
      const src = s?.source || (connected ? 'LIVE_API' : 'UNAVAILABLE');

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">OBS Studio</span><span class="card-badge ${connected ? 'badge-green' : 'badge-amber'}">${connected ? 'CONNECTED' : 'UNAVAILABLE'}</span></div>
            <div class="metric-box">
              <div class="metric-value">${connected ? (s?.streaming ? 'LIVE' : 'STANDBY') : 'N/D'}</div>
              <div class="metric-label">Source: ${esc(src)}</div>
              <div class="metric-sub">${connected ? `Bitrate: ${s?.bitrateKbps ?? 'N/D'} kbps` : 'OBS WebSocket not configured'}</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Active Scene</span><span class="card-badge badge-cyan">OBS</span></div>
            <div class="metric-box">
              <div class="metric-value" style="font-size: 20px;">${esc(s?.currentScene ?? 'N/D')}</div>
              <div class="metric-label">Live Scene Output</div>
              <div class="metric-sub">Recording: ${s?.recording != null ? (s.recording ? 'ACTIVE' : 'IDLE') : 'N/D'}</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Remote Actions</span><span class="card-badge badge-amber">READ-ONLY</span></div>
            <div class="metric-box">
              <div class="metric-value" style="font-size: 18px;">DISABLED</div>
              <div class="metric-label">Read-Only Production Policy</div>
              <div class="metric-sub">No synthetic command execution</div>
            </div>
          </div>
        </div>
      `;
    }
  },

  // 12. STREAM DECK
  deck: {
    title: 'Stream Deck Control Surface',
    render: async (container, api) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header">
              <span class="card-title">3x4 Tactile Macro Deck</span>
              <span class="card-badge badge-amber">READ-ONLY HOMOLOGATION</span>
            </div>
            <div id="deck-matrix-container"></div>
          </div>
        </div>
      `;
      const grid = new StreamDeckGrid(container.querySelector('#deck-matrix-container'), (key, params) => {
        api.executeAction(key, params);
      });
      grid.render();
    }
  },

  // 13. AUTOMATION CENTER (Real /api/v1/automations from PostgreSQL)
  automation: {
    title: 'Automation Center',
    render: async (container, api) => {
      let rules = [];
      try {
        const res = await api.get('/automations');
        if (res && Array.isArray(res.automations)) rules = res.automations;
        else if (res && Array.isArray(res.rules)) rules = res.rules;
      } catch {}

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Configured Automation Rules</span><span class="card-badge badge-cyan">${rules.length} RULES</span></div>
            <table class="nexus-table">
              <thead><tr><th>Rule Name</th><th>Trigger</th><th>Action</th><th>Status</th></tr></thead>
              <tbody>
                ${rules.length > 0 ? rules.map(r => `
                  <tr>
                    <td>${esc(r.name || r.id)}</td>
                    <td>${esc(r.trigger || 'N/D')}</td>
                    <td>${esc(r.action || 'N/D')}</td>
                    <td><span class="${r.enabled ? 'badge-green' : 'badge-amber'} card-badge">${r.enabled ? 'ENABLED' : 'DISABLED'}</span></td>
                  </tr>
                `).join('') : '<tr><td colspan="4" style="color:var(--text-dim); text-align:center;">No automation rules configured in PostgreSQL.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // 14. INCIDENT CENTER (Real PostgreSQL incidents, zero fake inc-pve-swap)
  incidents: {
    title: 'Incident Center',
    render: async (container, api) => {
      let incidents = [];
      let stats = {};
      try {
        const res = await api.get('/incidents');
        if (res) {
          incidents = Array.isArray(res.incidents) ? res.incidents : [];
          stats = res.stats || {};
        }
      } catch {}

      const openList = incidents.filter(i => i.status !== 'RESOLVED');
      const p1Count = openList.filter(i => i.severity === 'P1_CRITICAL').length;
      const p23Count = openList.filter(i => i.severity === 'P2_HIGH' || i.severity === 'P3_MEDIUM').length;
      const mttr = stats.mttrMinutes != null ? `${stats.mttrMinutes} min` : (stats.avgMttrMinutes != null ? `${stats.avgMttrMinutes} min` : 'N/D');

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Critical (P1)</span><span class="card-badge ${p1Count === 0 ? 'badge-green' : 'badge-red'}">${p1Count} ACTIVE</span></div>
            <div class="metric-box">
              <div class="metric-value" style="color: ${p1Count === 0 ? 'var(--green)' : 'var(--red)'};">${p1Count}</div>
              <div class="metric-label">Critical Outages</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Warnings (P2/P3)</span><span class="card-badge ${p23Count === 0 ? 'badge-green' : 'badge-amber'}">${p23Count} ACTIVE</span></div>
            <div class="metric-box">
              <div class="metric-value" style="color: ${p23Count === 0 ? 'var(--green)' : 'var(--amber)'};">${p23Count}</div>
              <div class="metric-label">Degraded / Pressure Events</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Mean Time to Resolution</span><span class="card-badge badge-cyan">OBSERVED</span></div>
            <div class="metric-box">
              <div class="metric-value">${esc(mttr)}</div>
              <div class="metric-label">Historical MTTR (Resolved Only)</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Incident Queue (PostgreSQL)</span><span class="card-badge badge-cyan">${openList.length} OPEN</span></div>
            <table class="nexus-table">
              <thead><tr><th>ID</th><th>Severity</th><th>Title</th><th>Source</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody id="incidents-tbody">
                ${openList.length > 0 ? openList.map(i => `
                  <tr>
                    <td>${esc(i.id)}</td>
                    <td><span class="badge-amber card-badge">${esc(i.severity)}</span></td>
                    <td>${esc(i.title)}</td>
                    <td>${esc(i.source || 'system')}</td>
                    <td>${esc(i.status)}</td>
                    <td>
                      <button class="btn btn-primary btn-inc-ack" data-id="${esc(i.id)}" style="padding: 6px 12px; min-height: 44px;">Acknowledge</button>
                      <button class="btn btn-inc-res" data-id="${esc(i.id)}" style="padding: 6px 12px; min-height: 44px;">Resolve</button>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="6" style="color:var(--text-dim); text-align:center;">Nenhum incidente aberto em PostgreSQL.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;

      container.querySelectorAll('.btn-inc-ack').forEach(btn => {
        btn.addEventListener('click', async () => {
          await api.post(`/incidents/${encodeURIComponent(btn.dataset.id)}/ack`, {});
          Views.incidents.render(container, api);
        });
      });
      container.querySelectorAll('.btn-inc-res').forEach(btn => {
        btn.addEventListener('click', async () => {
          await api.post(`/incidents/${encodeURIComponent(btn.dataset.id)}/resolve`, { notes: 'Resolved via Incident Center' });
          Views.incidents.render(container, api);
        });
      });
    }
  },

  // 15. PERSONAL CENTER (Zero fake sensors)
  personal: {
    title: 'Personal Center',
    render: async (container) => {
      const savedNotes = (() => { try { return localStorage.getItem('nexus_scratchpad') || ''; } catch { return ''; } })();
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header"><span class="card-title">Local Environment</span><span class="card-badge badge-amber">UNAVAILABLE</span></div>
            <div class="metric-box">
              <div class="metric-value">N/D</div>
              <div class="metric-label">Room Temperature &amp; Humidity</div>
              <div class="metric-sub">No IoT ambient sensor paired</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header"><span class="card-title">Calendar &amp; Agenda</span><span class="card-badge badge-amber">UNAVAILABLE</span></div>
            <div class="metric-box">
              <div class="metric-value" style="font-size: 18px;">N/D</div>
              <div class="metric-label">External Calendar Connector</div>
              <div class="metric-sub">Configure calendar provider in Settings</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Scratchpad / Quick Notes</span><span class="card-badge badge-purple">LOCAL AUTOSAVE</span></div>
            <textarea id="personal-scratchpad" style="width: 100%; height: 120px; background: rgba(0,0,0,0.2); border: 1px solid var(--border-color); border-radius: var(--radius-sm); color: var(--text-main); padding: 12px; font-family: var(--font-family); resize: none;" placeholder="Tap to write notes...">${esc(savedNotes)}</textarea>
          </div>
        </div>
      `;
      container.querySelector('#personal-scratchpad')?.addEventListener('input', (e) => {
        try { localStorage.setItem('nexus_scratchpad', e.target.value); } catch {}
      });
    }
  },

  // 16. DASHBOARD STUDIO
  studio: {
    title: 'Dashboard Studio',
    render: async (container, api) => {
      renderStudioView(container, api);
    }
  },

  // 17. CENTRAL DE CONFIGURAÇÕES (Real live readiness + connector status, zero hardcoded PIN 1337)
  settings: {
    title: 'Central de Configurações',
    render: async (container, api, kiosk) => {
      const [readyRes, infraRes, netRes, devRes, meRes] = await Promise.allSettled([
        api.get('/ready'),
        api.get('/infrastructure'),
        api.get('/network'),
        api.get('/devices'),
        api.get('/auth/me')
      ]);

      const ready = readyRes.status === 'fulfilled' ? readyRes.value : {};
      const nodes = infraRes.status === 'fulfilled' && Array.isArray(infraRes.value?.nodes) ? infraRes.value.nodes : [];
      const net = netRes.status === 'fulfilled' ? netRes.value : {};
      const devices = devRes.status === 'fulfilled' && Array.isArray(devRes.value?.devices) ? devRes.value.devices : [];
      const me = meRes.status === 'fulfilled' ? meRes.value?.user : null;

      const onlineNodes = nodes.filter(n => n.status === 'online').length;
      const liveApiNodes = nodes.filter(n => (n.source || n.telemetrySource) === 'LIVE_API').length;
      const onlineDevices = devices.filter(d => d.status === 'ONLINE').length;
      const pgOk = Boolean(ready?.postgresReady ?? ready?.ready);

      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 12;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <div>
                <span style="font-family:var(--font-mono); font-size:13px; font-weight:800; color:#00a2ff; letter-spacing:1px; text-transform:uppercase;">
                  ⚙️ CENTRAL DE CONFIGURAÇÕES &amp; SUBSISTEMAS NEXUS
                </span>
                <div style="font-size:11px; color:#8a99ad; margin-top:2px;">
                  Sessão ativa: ${esc(me?.username || 'N/D')} (${esc(me?.role || 'N/D')}) • Modo: ${esc(ready?.mode || 'N/D')}
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <span class="nexus-status-pill ${ready?.ready ? 'status-pill-live' : ''}"><span class="pill-dot pulse-dot-live"></span> ${ready?.ready ? 'PRODUÇÃO PRONTA' : 'VERIFICANDO'}</span>
                <span class="nexus-status-pill" style="background:rgba(0,162,255,0.15); color:#00a2ff; border:1px solid rgba(0,162,255,0.3);">PG16: ${pgOk ? 'OK' : 'OFFLINE'}</span>
              </div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">Status Real dos Conectores</span>
              <span class="badge-cyan card-badge">LIVE CHECK</span>
            </div>
            <table class="nexus-table" style="font-size:11px;">
              <thead>
                <tr><th>Conector</th><th>Fonte</th><th>Estado</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>PostgreSQL 16</strong></td>
                  <td>Native pg Pool</td>
                  <td><span class="${pgOk ? 'badge-green' : 'badge-red'} card-badge">${pgOk ? 'CONNECTED' : 'UNAVAILABLE'}</span></td>
                </tr>
                <tr>
                  <td><strong>Proxmox VE (${nodes.length} nós)</strong></td>
                  <td>${liveApiNodes} LIVE_API / ${nodes.length - liveApiNodes} PROBE</td>
                  <td><span class="${onlineNodes > 0 ? 'badge-green' : 'badge-amber'} card-badge">${onlineNodes}/${nodes.length} ONLINE</span></td>
                </tr>
                <tr>
                  <td><strong>UniFi SDN Controller</strong></td>
                  <td>${esc(net?.telemetrySource || 'UNAVAILABLE')}</td>
                  <td><span class="${net?.telemetrySource === 'LIVE_API' ? 'badge-green' : 'badge-amber'} card-badge">${esc(net?.telemetrySource || 'UNAVAILABLE')}</span></td>
                </tr>
                <tr>
                  <td><strong>Windows Agent</strong></td>
                  <td>LIVE_AGENT</td>
                  <td><span class="${onlineDevices > 0 ? 'badge-green' : 'badge-amber'} card-badge">${onlineDevices}/${devices.length} ONLINE</span></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">PostgreSQL 16 &amp; Sessão Autenticada</span>
              <span class="badge-green card-badge">HttpOnly Cookie</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Persistência Operacional</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">${pgOk ? 'PostgreSQL 16 (Zero JSON Fallback)' : 'Indisponível'}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Autenticação</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">Cookie HttpOnly; SameSite=Strict; Secure</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Certificado CA Privada</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;"><a href="/ca/nexus-root-ca.crt" style="color:#00a2ff;">Baixar Root CA</a> • <a href="/ca/nexus-root-ca.crl" style="color:#00a2ff;">CRL</a></span>
              </div>
            </div>
            <div style="margin-top:14px; display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn btn-primary" id="btn-settings-test-db" style="font-size:11px; padding:8px 12px;">🔄 Verificar /api/v1/ready</button>
              <button class="btn btn-secondary" id="btn-settings-refresh-session" style="font-size:11px; padding:8px 12px;">🔑 Renovar Sessão (Rotate)</button>
              <button class="btn btn-secondary" id="btn-settings-toggle-night" style="font-size:11px; padding:8px 12px;">🌙 Night Dim</button>
              <button class="btn btn-secondary" id="btn-settings-toggle-mask" style="font-size:11px; padding:8px 12px;">👁️ Privacy Mask</button>
              <button class="btn btn-danger" id="btn-settings-lock-kiosk" style="font-size:11px; padding:8px 12px;">🔒 Encerrar Sessão</button>
            </div>
            <div id="settings-feedback" style="font-size:11px; color:#00e599; margin-top:8px; display:none;"></div>
          </div>
        </div>
      `;

      const showFb = (msg, ok = true) => {
        const fb = container.querySelector('#settings-feedback');
        if (fb) {
          fb.style.display = 'block';
          fb.style.color = ok ? '#00e599' : '#ff3366';
          fb.textContent = msg;
        }
      };

      container.querySelector('#btn-settings-toggle-night')?.addEventListener('click', () => kiosk?.toggleNightMode());
      container.querySelector('#btn-settings-toggle-mask')?.addEventListener('click', () => kiosk?.toggleFinancialMask());
      container.querySelector('#btn-settings-lock-kiosk')?.addEventListener('click', () => window.nexus?.logoutAndLock());

      container.querySelector('#btn-settings-test-db')?.addEventListener('click', async () => {
        try {
          const r = await api.get('/ready');
          showFb(`✓ /api/v1/ready HTTP 200 — ready:${r.ready}, postgresReady:${r.postgresReady}, mode:${r.mode}`);
        } catch (err) {
          showFb(`Falha em /api/v1/ready: ${err.message}`, false);
        }
      });

      container.querySelector('#btn-settings-refresh-session')?.addEventListener('click', async () => {
        try {
          const r = await api.post('/auth/refresh', {});
          if (r?.refreshed) {
            showFb(`✓ Sessão rotacionada com sucesso. Nova expiração: ${new Date(r.expiresAt).toLocaleString('pt-BR')}`);
          } else {
            showFb('Falha ao renovar sessão.', false);
          }
        } catch (err) {
          showFb(`Erro na renovação: ${err.message}`, false);
        }
      });
    }
  }
};
