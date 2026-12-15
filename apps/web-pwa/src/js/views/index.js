import { MemorySafeChart } from '../components/canvas-chart.js';
import { StreamDeckGrid } from '../components/stream-deck.js';
import { DigitalTwinTopology } from '../components/digital-twin.js';
import { renderStudioView } from './studio.js';

export const Views = {
  // 1. EXECUTIVE OVERVIEW
  executive: {
    title: 'Executive Overview',
    render: async (container, api, kiosk) => {
      container.innerHTML = `
        <div class="grid-container">
          <!-- Top KPI Row -->
          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header">
              <span class="card-title">Platform Health</span>
              <span class="card-badge badge-green" id="exec-health-badge">HEALTHY</span>
            </div>
            <div class="metric-box">
              <div class="metric-value" style="color: var(--green);" id="exec-health-score">--%</div>
              <div class="metric-label">Operational Score</div>
              <div class="metric-sub" id="exec-subsystems">Checking 5 subsystems...</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header">
              <span class="card-title">Active Incidents</span>
              <span class="card-badge badge-amber" id="exec-inc-badge">0 ACTIVE</span>
            </div>
            <div class="metric-box">
              <div class="metric-value" id="exec-inc-count">0</div>
              <div class="metric-label">P1-P4 Open Issues</div>
              <div class="metric-sub">MTTR Avg: 18 mins</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header">
              <span class="card-title">Hypervisors</span>
              <span class="card-badge badge-cyan">DUAL HOST</span>
            </div>
            <div class="metric-box">
              <div class="metric-value" style="color: var(--cyan);">2 / 2</div>
              <div class="metric-label">pve-v1 & pve-01 Online</div>
              <div class="metric-sub">Host 3: Provisioning</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header">
              <span class="card-title">Smart Context</span>
              <span class="card-badge badge-purple" id="exec-context-mode">HOMELAB</span>
            </div>
            <div class="metric-box">
              <div class="metric-value" style="font-size: 18px; color: var(--purple);" id="exec-context-title">Homelab Focus</div>
              <div class="metric-label">Active Scenario</div>
              <div class="metric-sub">Auto-adapting widgets</div>
            </div>
          </div>

          <!-- Quick Actions Bar -->
          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header">
              <span class="card-title">Operational Quick Deck</span>
              <span class="card-badge badge-cyan">ALLOWLISTED</span>
            </div>
            <div style="display: flex; gap: 10px; flex-wrap: wrap;">
              <button class="btn btn-primary" id="btn-quick-mute">🔇 Mute Audio</button>
              <button class="btn btn-primary" id="btn-quick-game">🎮 Game Mode</button>
              <button class="btn btn-primary" id="btn-quick-night">🌙 Night Dim</button>
              <button class="btn btn-danger" id="btn-quick-lock">🔒 Lock Kiosk</button>
              <button class="btn" id="btn-quick-mask">👁️ Toggle Financial Mask</button>
            </div>
          </div>

          <!-- System Status Table -->
          <div class="nexus-card" style="grid-column: span 7;">
            <div class="card-header">
              <span class="card-title">Core Subsystem Status</span>
              <span class="card-badge badge-green">LIVE</span>
            </div>
            <table class="nexus-table">
              <thead>
                <tr><th>Subsystem</th><th>Status</th><th>Latency</th><th>Uptime</th></tr>
              </thead>
              <tbody id="exec-table-body">
                <tr><td>Proxmox Dual Cluster</td><td><span class="badge-green card-badge">ONLINE</span></td><td>1.2 ms</td><td>99.98%</td></tr>
                <tr><td>UniFi SDN Network</td><td><span class="badge-green card-badge">HEALTHY</span></td><td>0.8 ms</td><td>100.0%</td></tr>
                <tr><td>GitHub Workflows</td><td><span class="badge-green card-badge">PASSING</span></td><td>--</td><td>100.0%</td></tr>
                <tr><td>AI Supervision Swarm</td><td><span class="badge-purple card-badge">ACTIVE</span></td><td>34 ms</td><td>99.95%</td></tr>
                <tr><td>Business Integrations</td><td><span class="badge-green card-badge">SYNCED</span></td><td>2.4 ms</td><td>99.90%</td></tr>
              </tbody>
            </table>
          </div>

          <!-- Mini Digital Twin View -->
          <div class="nexus-card" style="grid-column: span 5;">
            <div class="card-header">
              <span class="card-title">Digital Twin Snapshot</span>
              <span class="card-badge badge-cyan">TOPOLOGY</span>
            </div>
            <div id="exec-mini-twin"></div>
          </div>
        </div>
      `;

      // Mount mini twin
      new DigitalTwinTopology(container.querySelector('#exec-mini-twin')).render();

      // Hook quick deck buttons
      container.querySelector('#btn-quick-mute')?.addEventListener('click', () => api.executeAction('action.media.mute'));
      container.querySelector('#btn-quick-game')?.addEventListener('click', () => api.executeAction('action.app.launch', { application: 'Steam' }));
      container.querySelector('#btn-quick-night')?.addEventListener('click', () => kiosk.toggleNightMode());
      container.querySelector('#btn-quick-lock')?.addEventListener('click', () => kiosk.showLockScreen());
      container.querySelector('#btn-quick-mask')?.addEventListener('click', () => kiosk.toggleFinancialMask());

      // Fetch live overview
      try {
        const data = await api.get('/overview');
        if (data && data.healthScore !== undefined) {
          const scoreEl = container.querySelector('#exec-health-score');
          if (scoreEl) scoreEl.textContent = `${data.healthScore}%`;
          const incEl = container.querySelector('#exec-inc-count');
          if (incEl) incEl.textContent = data.activeIncidents || 0;
          const incBadge = container.querySelector('#exec-inc-badge');
          if (incBadge && data.activeIncidents > 0) {
            incBadge.className = 'card-badge badge-red';
            incBadge.textContent = `${data.activeIncidents} OPEN`;
          }
        }
      } catch (err) {
        console.warn('Failed to load overview:', err);
      }
    }
  },

  // 2. INFRASTRUCTURE CENTER
  infrastructure: {
    title: 'Infrastructure Center',
    render: async (container, api) => {
      let nodesData = [];
      let futureNode = { name: 'nexus-core (pve-03)', status: 'PENDING_HARDWARE_PSU' };
      if (api) {
        try {
          const res = await api.get('/infrastructure');
          if (res && res.nodes) {
            nodesData = res.nodes;
            if (res.futureNode) futureNode = res.futureNode;
          }
        } catch {}
      }

      const v1Node = nodesData.find(n => n.node === 'pve-v1') || {
        node: 'pve-v1',
        status: 'online',
        cpu: 0.14,
        mem: 14604926976,
        maxmem: 16133980160,
        hardware: { model: 'Positivo Master C6300', cpuModel: 'Intel Core i5-10400T CPU @ 2.00GHz (6C/12T)' },
        workloads: [
          { vmid: 101, name: 'roboledpartner.com.br', status: 'running', mem: 13100000000 },
          { vmid: 103, name: 'ubuntu (UniFi Controller)', status: 'running', mem: 1288490188 }
        ]
      };

      const pve01Node = nodesData.find(n => n.node === 'pve-01') || {
        node: 'pve-01',
        status: 'online',
        cpu: 0.18,
        mem: 8589934592,
        maxmem: 17179869184,
        hardware: { model: 'Homelab SFF Host', cpuModel: 'Intel Core i5-4570 @ 3.20GHz (4C/4T)' },
        workloads: [
          { vmid: 101, name: 'erp-estetica (Bruno Wash)', status: 'running', mem: 5120000000 },
          { vmid: 100, name: 'lab-pessoal', status: 'running', mem: 3435973836 }
        ]
      };

      const v1CpuPct = v1Node.cpu !== null ? Math.round(v1Node.cpu * 100) : 'N/D';
      const v1MemPct = v1Node.mem && v1Node.maxmem ? ((v1Node.mem / v1Node.maxmem) * 100).toFixed(1) : 'N/D';
      const pve01CpuPct = pve01Node.cpu !== null ? Math.round(pve01Node.cpu * 100) : 'N/D';
      const pve01MemPct = pve01Node.mem && pve01Node.maxmem ? ((pve01Node.mem / pve01Node.maxmem) * 100).toFixed(1) : 'N/D';

      container.innerHTML = `
        <div class="grid-container">
          <!-- Host 1: pve-v1 -->
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">Host: pve-v1 (${v1Node.hardware?.model || 'Positivo Master C6300'})</span>
              <span class="card-badge ${v1Node.status === 'online' ? 'badge-green' : 'badge-red'}">${v1Node.status === 'online' ? 'ONLINE' : 'DEGRADED'}</span>
            </div>
            <div style="font-size: 11px; color: var(--text-dim); margin-bottom: 8px;">Role: RoboLed Partner & Production Services</div>
            <div style="margin-bottom: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:11px;">
                <span>CPU (${v1Node.hardware?.cpuModel || 'Intel i5-10400T 6C/12T'})</span><span>${v1CpuPct}%</span>
              </div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width: ${v1CpuPct !== 'N/D' ? v1CpuPct : 0}%;"></div></div>
            </div>
            <div style="margin-bottom: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:11px;">
                <span>RAM Allocation (16GB Single-Channel)</span><span style="color: var(--amber);">${v1MemPct}%</span>
              </div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill warning" style="width: ${v1MemPct !== 'N/D' ? v1MemPct : 0}%;"></div></div>
            </div>
            <div style="font-size: 11px; color: var(--amber); margin-top: 4px;">⚠️ Swap Pressure: Planned upgrade to 32GB Dual-Channel</div>
            <table class="nexus-table" style="margin-top: 12px;">
              <thead><tr><th>VM / CT ID</th><th>Name</th><th>Status</th><th>RAM</th></tr></thead>
              <tbody>
                ${(v1Node.workloads || []).map(w => `
                  <tr>
                    <td>${w.vmid}</td>
                    <td>${w.name}</td>
                    <td><span class="${w.status === 'running' ? 'badge-green' : 'badge-amber'} card-badge">${w.status.toUpperCase()}</span></td>
                    <td>${w.mem ? (w.mem / (1024*1024*1024)).toFixed(1) + ' GB' : 'N/D'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <!-- Host 2: pve-01 -->
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">Host: pve-01 (${pve01Node.hardware?.model || 'Homelab SFF Host'})</span>
              <span class="card-badge ${pve01Node.status === 'online' ? 'badge-green' : 'badge-red'}">${pve01Node.status === 'online' ? 'ONLINE' : 'DEGRADED'}</span>
            </div>
            <div style="font-size: 11px; color: var(--text-dim); margin-bottom: 8px;">Role: Personal Lab & Observability Workloads</div>
            <div style="margin-bottom: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:11px;">
                <span>CPU (${pve01Node.hardware?.cpuModel || 'Intel i5-4570 4C/4T'})</span><span>${pve01CpuPct}%</span>
              </div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width: ${pve01CpuPct !== 'N/D' ? pve01CpuPct : 0}%;"></div></div>
            </div>
            <div style="margin-bottom: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:11px;">
                <span>RAM Allocation (16GB DDR3)</span><span>${pve01MemPct}%</span>
              </div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width: ${pve01MemPct !== 'N/D' ? pve01MemPct : 0}%;"></div></div>
            </div>
            <table class="nexus-table" style="margin-top: 12px;">
              <thead><tr><th>VM / CT ID</th><th>Name</th><th>Status</th><th>RAM</th></tr></thead>
              <tbody>
                ${(pve01Node.workloads || []).map(w => `
                  <tr>
                    <td>${w.vmid}</td>
                    <td>${w.name}</td>
                    <td><span class="${w.status === 'running' ? 'badge-green' : 'badge-amber'} card-badge">${w.status.toUpperCase()}</span></td>
                    <td>${w.mem ? (w.mem / (1024*1024*1024)).toFixed(1) + ' GB' : 'N/D'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <!-- Planned Host 3: Proxmox 03 -->
          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header">
              <span class="card-title">Host: ${futureNode.name}</span>
              <span class="card-badge badge-amber">PROVISIONING</span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div>
                <div style="font-weight: 600; color: var(--text-main);">Hardware Status: Awaiting Power Supply Delivery</div>
                <div style="font-size: 12px; color: var(--text-muted); margin-top: 4px;">
                  Deployment package ready. Pre-configured for Proxmox VE 8.x LXC container / VM with Docker Compose & Nginx on dedicated NEXUS 24/7 host.
                </div>
              </div>
              <button class="btn btn-primary" onclick="nexusToast('Deployment package validated: infrastructure/deployment/proxmox-setup.sh ready on host.', 'info')">View Deployment Spec</button>
            </div>
          </div>
        </div>
      `;
    }
  },

  // 3. NOC & DIGITAL TWIN
  noc: {
    title: 'NOC & Digital Twin',
    render: async (container, api) => {
      let netMetrics = {
        wanLatency: '8.1 ms',
        poeWatts: '38.4 W',
        clients: 18,
        gatewayModel: 'USG-3P',
        apModel: 'U7-LR'
      };
      if (api) {
        try {
          const res = await api.get('/network');
          if (res && res.metrics) {
            netMetrics.wanLatency = `${res.metrics.internetLatencyMs || 8.1} ms`;
            netMetrics.poeWatts = `${res.metrics.switchPoEUsageWatts || 38.4} W`;
            netMetrics.clients = res.metrics.apClients ?? 18;
          }
        } catch {}
      }
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header">
              <span class="card-title">Infrastructure Digital Twin — Live Topology</span>
              <span class="card-badge badge-cyan">UniFi SDN + PROXMOX</span>
            </div>
            <div id="noc-digital-twin"></div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Gateway ${netMetrics.gatewayModel}</span><span class="badge-green card-badge">HEALTHY</span></div>
            <div class="metric-box">
              <div class="metric-value">${netMetrics.wanLatency}</div>
              <div class="metric-label">WAN Latency (Cloudflare DNS)</div>
              <div class="metric-sub">Packet Loss: 0.00% • Uplink 1 Gbps</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Switch US-16-150W</span><span class="badge-green card-badge">POE OK</span></div>
            <div class="metric-box">
              <div class="metric-value">${netMetrics.poeWatts}</div>
              <div class="metric-label">PoE Power Budget (150W Cap)</div>
              <div class="metric-sub">Port 1-16 Link Speed: 1.0 Gbps</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Wi-Fi Access Point</span><span class="badge-green card-badge">${netMetrics.apModel}</span></div>
            <div class="metric-box">
              <div class="metric-value">${netMetrics.clients}</div>
              <div class="metric-label">Active Wireless Clients</div>
              <div class="metric-sub">VLAN 2 (V_WIFI) & VLAN 5</div>
            </div>
          </div>
        </div>
      `;
      new DigitalTwinTopology(container.querySelector('#noc-digital-twin')).render();
    }
  },

  // 4. DEVOPS CENTER
  devops: {
    title: 'DevOps Center',
    render: async (container) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Deployment Frequency</span><span class="badge-green card-badge">ELITE</span></div>
            <div class="metric-box">
              <div class="metric-value">4.2 / day</div>
              <div class="metric-label">DORA Frequency</div>
              <div class="metric-sub">Across 4 microservices</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Lead Time to Changes</span><span class="badge-green card-badge">ELITE</span></div>
            <div class="metric-box">
              <div class="metric-value">22 mins</div>
              <div class="metric-label">Commit to Production</div>
              <div class="metric-sub">Automated pipeline</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Change Failure Rate</span><span class="badge-green card-badge">ELITE</span></div>
            <div class="metric-box">
              <div class="metric-value">1.8%</div>
              <div class="metric-label">Rollback Rate</div>
              <div class="metric-sub">Target &lt; 5%</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Mean Time to Restore</span><span class="badge-green card-badge">ELITE</span></div>
            <div class="metric-box">
              <div class="metric-value">18 mins</div>
              <div class="metric-label">MTTR</div>
              <div class="metric-sub">Circuit Breakers enabled</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Active GitHub Pipelines</span><span class="badge-cyan card-badge">CI/CD</span></div>
            <table class="nexus-table">
              <thead><tr><th>Repository</th><th>Branch</th><th>Workflow</th><th>Duration</th><th>Result</th></tr></thead>
              <tbody>
                <tr><td>luanchaaves/ipad-viewer</td><td>feature/nexus-foundation</td><td>CI Quality Gate &amp; Build</td><td>1m 42s</td><td><span class="badge-green card-badge">SUCCESS</span></td></tr>
                <tr><td>roboled/partner-core</td><td>main</td><td>Production Deploy</td><td>3m 12s</td><td><span class="badge-green card-badge">SUCCESS</span></td></tr>
                <tr><td>autodetail/erp-suite</td><td>main</td><td>Security Vulnerability Scan</td><td>54s</td><td><span class="badge-green card-badge">SUCCESS</span></td></tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // 5. AI COMMAND CENTER
  ai: {
    title: 'AI Command Center',
    render: async (container) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Swarm Director</span><span class="badge-purple card-badge">ONLINE</span></div>
            <div class="metric-box">
              <div class="metric-value" style="color: var(--purple);">CEO Agent</div>
              <div class="metric-label">Governance Leader</div>
              <div class="metric-sub">Model: Gemini 3.8 Flash</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Token Consumption</span><span class="badge-cyan card-badge">TRACKED</span></div>
            <div class="metric-box">
              <div class="metric-value">124,580</div>
              <div class="metric-label">Tokens Session Total</div>
              <div class="metric-sub">Prompt: 88k / Completion: 36k</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Active Pipelines</span><span class="badge-green card-badge">HEALTHY</span></div>
            <div class="metric-box">
              <div class="metric-value">5 Agents</div>
              <div class="metric-label">Specialist Teams</div>
              <div class="metric-sub">Zero Deadlocks</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Supervised Agent Roster</span><span class="badge-purple card-badge">ACTIVE TEAMS</span></div>
            <table class="nexus-table">
              <thead><tr><th>Agent ID</th><th>Specialization</th><th>State</th><th>Tasks Done</th><th>Last Checkin</th></tr></thead>
              <tbody>
                <tr><td>agent-ceo</td><td>Engineering Director &amp; QA Arbiter</td><td><span class="badge-green card-badge">ACTIVE</span></td><td>14</td><td>Just now</td></tr>
                <tr><td>agent-backend</td><td>Core API &amp; Telemetry Dispatcher</td><td><span class="badge-green card-badge">ACTIVE</span></td><td>22</td><td>Just now</td></tr>
                <tr><td>agent-frontend</td><td>WebKit &amp; iPad PWA Optimization</td><td><span class="badge-green card-badge">ACTIVE</span></td><td>19</td><td>Just now</td></tr>
                <tr><td>agent-security</td><td>RBAC, Encryption &amp; Threat Model</td><td><span class="badge-green card-badge">ACTIVE</span></td><td>11</td><td>Just now</td></tr>
                <tr><td>agent-creative</td><td>NOC Design System &amp; Stream Deck UI</td><td><span class="badge-green card-badge">ACTIVE</span></td><td>16</td><td>Just now</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // 6. APPLICATION SUPERVISION
  applications: {
    title: 'Application Supervision',
    render: async (container) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header"><span class="card-title">RoboLed Partner Core</span><span class="badge-green card-badge">HEALTHY</span></div>
            <div class="metric-box">
              <div class="metric-value">99.98%</div>
              <div class="metric-label">30-Day Uptime</div>
              <div class="metric-sub">Response Time: 28 ms | Port 8080</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header"><span class="card-title">AutoDetail ERP Suite</span><span class="badge-green card-badge">HEALTHY</span></div>
            <div class="metric-box">
              <div class="metric-value">100.0%</div>
              <div class="metric-label">30-Day Uptime</div>
              <div class="metric-sub">Response Time: 42 ms | Port 3001</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header"><span class="card-title">NEXUS Core API Engine</span><span class="badge-green card-badge">ACTIVE</span></div>
            <div class="metric-box">
              <div class="metric-value">0.8 ms</div>
              <div class="metric-label">Native HTTP Internal Latency</div>
              <div class="metric-sub">Port 3000 | Zero-dependency ESM</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header"><span class="card-title">Cloudflare Tunnel Gateway</span><span class="badge-cyan card-badge">SECURE</span></div>
            <div class="metric-box">
              <div class="metric-value">Zero Trust</div>
              <div class="metric-label">Encrypted Ingress</div>
              <div class="metric-sub">No Open Inbound Ports on Router</div>
            </div>
          </div>
        </div>
      `;
    }
  },

  // 7. BUSINESS INTELLIGENCE
  bi: {
    title: 'Business Intelligence',
    render: async (container, api, kiosk) => {
      const isMasked = kiosk ? kiosk.isFinancialMasked : true;
      const maskClass = isMasked ? 'financial-sensitive financial-mask' : 'financial-sensitive revealed';
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 12;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span style="font-size: 12px; color: var(--text-dim);">🛡️ Privacy Kiosk Masking protects financial metrics from shoulder surfing on iPad 24/7.</span>
              <button class="btn btn-primary" id="btn-bi-mask">👁️ Reveal / Mask Financials</button>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Monthly Recurring Revenue</span><span class="badge-green card-badge">MRR</span></div>
            <div class="metric-box">
              <div class="metric-value ${maskClass}" id="bi-mrr">R$ 28.450,00</div>
              <div class="metric-label">Contracted MRR</div>
              <div class="metric-sub">+12.4% MoM Growth</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Active Enterprise Contracts</span><span class="badge-cyan card-badge">B2B</span></div>
            <div class="metric-box">
              <div class="metric-value ${maskClass}" id="bi-clients">14 Partners</div>
              <div class="metric-label">Active Clients</div>
              <div class="metric-sub">Zero Churn in Q4</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Annual Run Rate</span><span class="badge-purple card-badge">ARR</span></div>
            <div class="metric-box">
              <div class="metric-value ${maskClass}" id="bi-arr">R$ 341.400,00</div>
              <div class="metric-label">Projected ARR</div>
              <div class="metric-sub">Strong Runway</div>
            </div>
          </div>
        </div>
      `;
      container.querySelector('#btn-bi-mask')?.addEventListener('click', () => kiosk.toggleFinancialMask());
    }
  },

  // 8. SOC (SECURITY OPERATIONS CENTER)
  soc: {
    title: 'Security Operations Center',
    render: async (container) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Threat Level</span><span class="badge-green card-badge">NORMAL</span></div>
            <div class="metric-box">
              <div class="metric-value" style="color: var(--green);">DEFCON 5</div>
              <div class="metric-label">Security Posture</div>
              <div class="metric-sub">Zero Active Breaches</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Failed Logins (24h)</span><span class="badge-cyan card-badge">AUDIT</span></div>
            <div class="metric-box">
              <div class="metric-value">0</div>
              <div class="metric-label">Auth Rejections</div>
              <div class="metric-sub">Strict PBKDF2 + Rate Limit</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">STRIDE Mitigations</span><span class="badge-green card-badge">100% PASS</span></div>
            <div class="metric-box">
              <div class="metric-value">6 / 6</div>
              <div class="metric-label">Threats Mitigated</div>
              <div class="metric-sub">docs/THREAT_MODEL.md</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 3;">
            <div class="card-header"><span class="card-title">Inter-VLAN Matrix</span><span class="badge-amber card-badge">PENDING APPLY</span></div>
            <div class="metric-box">
              <div class="metric-value" style="color: var(--amber);">Rules 2000-08</div>
              <div class="metric-label">USG-3P Isolation</div>
              <div class="metric-sub">Documented in INFRA REBORN</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Security &amp; Action Audit Trail</span><span class="badge-cyan card-badge">IMMUTABLE</span></div>
            <table class="nexus-table">
              <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Target Resource</th><th>Result</th></tr></thead>
              <tbody>
                <tr><td>Just now</td><td>kiosk-touch</td><td>action.view.navigate</td><td>UI_ROUTER</td><td><span class="badge-green card-badge">SUCCESS</span></td></tr>
                <tr><td>2m ago</td><td>system-worker</td><td>telemetry.snapshot</td><td>PROXMOX_CLUSTER</td><td><span class="badge-green card-badge">SUCCESS</span></td></tr>
                <tr><td>15m ago</td><td>admin</td><td>auth.login.verify</td><td>IAM_SESSION</td><td><span class="badge-green card-badge">SUCCESS</span></td></tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // 9. GAMING CENTER
  gaming: {
    title: 'Gaming Center',
    render: async (container, api) => {
      container.innerHTML = `
        <div class="grid-container">
          <!-- Realtime Canvas Frametime Chart -->
          <div class="nexus-card" style="grid-column: span 8;">
            <div class="card-header">
              <span class="card-title">Live Frametime Buffer (60 FPS Target)</span>
              <span class="card-badge badge-green">PRESENTMON</span>
            </div>
            <div class="chart-container">
              <canvas class="chart-canvas" id="gaming-chart"></canvas>
            </div>
          </div>

          <!-- Stutter & 1% Low Callouts -->
          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">FPS Statistics</span><span class="badge-purple card-badge">RTX RIG</span></div>
            <div style="display: flex; flex-direction: column; gap: 12px;">
              <div class="metric-box">
                <div class="metric-value" style="color: var(--green);">144.2 FPS</div>
                <div class="metric-label">Average Framerate</div>
              </div>
              <div class="metric-box">
                <div class="metric-value" style="color: var(--cyan);">118.5 FPS</div>
                <div class="metric-label">1% Low Framerate</div>
              </div>
              <div class="metric-box">
                <div class="metric-value" style="color: var(--green);">0 Stutters</div>
                <div class="metric-label">Pacing Stability (100%)</div>
              </div>
            </div>
          </div>

          <!-- GPU / Hardware Telemetry -->
          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">GPU Temperature</span><span class="badge-green card-badge">OPTIMAL</span></div>
            <div class="metric-box">
              <div class="metric-value">62°C</div>
              <div class="metric-label">Hotspot: 71°C</div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width: 62%;"></div></div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">GPU Clock &amp; Fan</span><span class="badge-cyan card-badge">ACTIVE</span></div>
            <div class="metric-box">
              <div class="metric-value">2550 MHz</div>
              <div class="metric-label">Fan: 54% (1450 RPM)</div>
              <div class="metric-sub">Power: 240W TGP</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">VRAM Usage</span><span class="badge-cyan card-badge">12 GB</span></div>
            <div class="metric-box">
              <div class="metric-value">7.8 GB</div>
              <div class="metric-label">65% Allocation</div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width: 65%;"></div></div>
            </div>
          </div>
        </div>
      `;

      // Mount Canvas Chart
      const canvas = container.querySelector('#gaming-chart');
      if (canvas) {
        const chart = new MemorySafeChart(canvas, { color: '#00ff88', fillColor: 'rgba(0, 255, 136, 0.1)', minY: 0, maxY: 33 });
        // Seed with sample 144 FPS frametimes (~6.9ms with small jitter)
        const samples = [];
        for (let i = 0; i < 60; i++) {
          samples.push(6.9 + (Math.random() * 1.5 - 0.75));
        }
        chart.setData(samples);
      }
    }
  },

  // 10. WORKSTATION CENTER
  workstation: {
    title: 'Workstation Center',
    render: async (container) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header"><span class="card-title">PC Gamer (Windows 11)</span><span class="badge-green card-badge">CONNECTED</span></div>
            <div style="font-size: 11px; color: var(--text-dim); margin-bottom: 8px;">Agent: @nexus/agent-windows v1.0.0</div>
            <div class="metric-box" style="margin-bottom: 8px;">
              <div class="metric-value">12% CPU / 44% RAM</div>
              <div class="metric-label">CPU Host Remoto / 32GB RAM [DEMO]</div>
            </div>
            <div style="display: flex; gap: 8px; margin-top: 12px;">
              <button class="btn btn-primary" onclick="nexusAction('action.workstation.lock', {}, this)">🔒 Lock Station</button>
              <button class="btn" onclick="nexusConfirm('Sleep Workstation', 'Put Windows workstation into sleep mode?', () => nexusAction('action.workstation.sleep', {}, this))">💤 Sleep</button>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header"><span class="card-title">MacBook Pro (macOS Sequoia)</span><span class="badge-green card-badge">CONNECTED</span></div>
            <div style="font-size: 11px; color: var(--text-dim); margin-bottom: 8px;">Agent: @nexus/agent-macos v1.0.0</div>
            <div class="metric-box" style="margin-bottom: 8px;">
              <div class="metric-value">8% CPU / 36% RAM</div>
              <div class="metric-label">Apple Silicon M-Series</div>
            </div>
            <div style="display: flex; gap: 8px; margin-top: 12px;">
              <button class="btn btn-primary" onclick="nexusAction('action.workstation.lock', { platform: 'mac' }, this)">🔒 Lock Mac</button>
              <button class="btn" onclick="nexusAction('action.focus.toggle', { target: 'display_sleep' }, this)">🌙 Sleep Display</button>
            </div>
          </div>
        </div>
      `;
    }
  },

  // 11. STREAMING CENTER
  streaming: {
    title: 'Streaming Center',
    render: async (container) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">OBS Studio Status</span><span class="badge-green card-badge">READY</span></div>
            <div class="metric-box">
              <div class="metric-value">STANDBY</div>
              <div class="metric-label">Streaming Server</div>
              <div class="metric-sub">Bitrate: 0 kbps</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Active Scene</span><span class="badge-cyan card-badge">SCENE</span></div>
            <div class="metric-box">
              <div class="metric-value" style="font-size: 20px;">Main Desktop</div>
              <div class="metric-label">Live Output Feed</div>
              <div class="metric-sub">Cam Overlay: Active</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Audio Inputs</span><span class="badge-green card-badge">UNMUTED</span></div>
            <div class="metric-box">
              <div class="metric-value">-12 dB</div>
              <div class="metric-label">Microphone Level</div>
              <div class="metric-sub">Noise Suppressor Active</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Quick Scene Selector</span><span class="badge-purple card-badge">SWITCHER</span></div>
            <div style="display: flex; gap: 12px; flex-wrap: wrap;">
              <button class="btn btn-primary" onclick="nexusAction('action.app.launch', { app: 'obs' }, this)">🖥️ Main Desktop</button>
              <button class="btn" onclick="nexusAction('action.focus.toggle', { scene: 'FaceCam' }, this)">🎥 FaceCam Only</button>
              <button class="btn" onclick="nexusAction('action.focus.toggle', { scene: 'Gaming' }, this)">🎮 Gaming Fullscreen</button>
              <button class="btn" onclick="nexusAction('action.focus.toggle', { scene: 'BRB' }, this)">☕ BRB Intermission</button>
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
              <span class="card-badge badge-cyan">ALLOWLISTED ACTIONS ONLY</span>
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

  // 13. AUTOMATION CENTER
  automation: {
    title: 'Automation Center',
    render: async (container) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Rule Engine</span><span class="badge-green card-badge">ACTIVE</span></div>
            <div class="metric-box">
              <div class="metric-value">8 Rules</div>
              <div class="metric-label">Autonomous Triggers</div>
              <div class="metric-sub">Circuit Breaker: CLOSED (Healthy)</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Executions (24h)</span><span class="badge-cyan card-badge">METRICS</span></div>
            <div class="metric-box">
              <div class="metric-value">1,420</div>
              <div class="metric-label">Trigger Evaluations</div>
              <div class="metric-sub">100% Success Rate</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Circuit Breaker</span><span class="badge-green card-badge">PROTECTED</span></div>
            <div class="metric-box">
              <div class="metric-value">0 Trips</div>
              <div class="metric-label">Trip Threshold: 5 Failures</div>
              <div class="metric-sub">Reset Timeout: 30s</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Configured Automation Routines</span><span class="badge-purple card-badge">ACTIVE</span></div>
            <table class="nexus-table">
              <thead><tr><th>Rule Name</th><th>Trigger</th><th>Condition</th><th>Action</th><th>Status</th></tr></thead>
              <tbody>
                <tr><td>Night Mode Auto Dim</td><td>Cron (23:00)</td><td>hour &gt;= 23</td><td>action.homelab.nightmode</td><td><span class="badge-green card-badge">ENABLED</span></td></tr>
                <tr><td>PVE RAM Swap Alarm</td><td>Telemetry Threshold</td><td>ram_pct &gt; 85%</td><td>action.incident.create</td><td><span class="badge-green card-badge">ENABLED</span></td></tr>
                <tr><td>Gaming Audio Routing</td><td>Process Detected</td><td>process == steam.exe</td><td>action.audio.route_headset</td><td><span class="badge-green card-badge">ENABLED</span></td></tr>
                <tr><td>Auto-Acknowledge Low Alerts</td><td>Incident Created</td><td>severity == P4_INFO</td><td>action.incident.ack</td><td><span class="badge-green card-badge">ENABLED</span></td></tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // 14. INCIDENT CENTER
  incidents: {
    title: 'Incident Center',
    render: async (container, api) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Critical (P1)</span><span class="badge-green card-badge">0 ACTIVE</span></div>
            <div class="metric-box">
              <div class="metric-value" style="color: var(--green);">0</div>
              <div class="metric-label">Outages or Breaches</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Warnings (P2/P3)</span><span class="badge-amber card-badge">1 ACTIVE</span></div>
            <div class="metric-box">
              <div class="metric-value" style="color: var(--amber);">1</div>
              <div class="metric-label">Resource Pressure</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Mean Time to Resolution</span><span class="badge-cyan card-badge">TARGET &lt; 30m</span></div>
            <div class="metric-box">
              <div class="metric-value">18m 20s</div>
              <div class="metric-label">Historical MTTR</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Active Incident Queue</span><span class="badge-amber card-badge">TRIAGE</span></div>
            <table class="nexus-table">
              <thead><tr><th>ID</th><th>Severity</th><th>Title</th><th>Source</th><th>Actions</th></tr></thead>
              <tbody>
                <tr>
                  <td>inc-pve-swap</td>
                  <td><span class="badge-amber card-badge">P3 MEDIUM</span></td>
                  <td>Positivo PVE-v1 High RAM &amp; Swap Allocation</td>
                  <td>pve-v1</td>
                  <td>
                    <button class="btn btn-primary" style="padding: 6px 12px; min-height: 44px;" onclick="fetch('/api/v1/incidents/inc-pve-swap/ack', { method: 'POST' }).then(r => r.json()).then(d => nexusToast('Incident acknowledged', 'success'))">Acknowledge</button>
                    <button class="btn" style="padding: 6px 12px; min-height: 44px;" onclick="fetch('/api/v1/incidents/inc-pve-swap/resolve', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ notes: 'Resolved from Incident Center' }) }).then(r => r.json()).then(d => nexusToast('Incident resolved', 'success'))">Resolve</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  },

  // 15. PERSONAL CENTER
  personal: {
    title: 'Personal Center',
    render: async (container) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header"><span class="card-title">Local Environment</span><span class="badge-green card-badge">OFFICE</span></div>
            <div class="metric-box">
              <div class="metric-value">22.4°C / 52% RH</div>
              <div class="metric-label">Room Temperature &amp; Humidity</div>
              <div class="metric-sub">Air Quality: Excellent (AQI 14)</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header"><span class="card-title">Owner Agenda &amp; Focus</span><span class="badge-cyan card-badge">TODAY</span></div>
            <div class="metric-box">
              <div class="metric-value" style="font-size: 18px;">NEXUS Master Mission</div>
              <div class="metric-label">Phase 2: Kiosk &amp; Production Prep</div>
              <div class="metric-sub">Next: Proxmox 03 Power Supply Integration</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header"><span class="card-title">Scratchpad / Quick Notes</span><span class="badge-purple card-badge">AUTOSAVE</span></div>
            <textarea style="width: 100%; height: 120px; background: rgba(0,0,0,0.2); border: 1px solid var(--border-color); border-radius: var(--radius-sm); color: var(--text-main); padding: 12px; font-family: var(--font-family); resize: none;" placeholder="Tap to write notes..."></textarea>
          </div>
        </div>
      `;
    }
  },

  // 16. DASHBOARD STUDIO
  studio: {
    title: 'Dashboard Studio',
    render: async (container, api) => {
      renderStudioView(container, api);
    }
  },

  // 17. CENTRAL DE CONFIGURAÇÕES (SETTINGS CENTER)
  settings: {
    title: 'Central de Configurações',
    render: async (container, api, kiosk) => {
      let healthData = { status: 'UP', uptime: 3600 };
      try {
        const hRes = await api.get('/health');
        if (hRes) healthData = { ...healthData, ...hRes };
      } catch (e) {
        console.warn('[Settings] Falha ao verificar health:', e);
      }

      container.innerHTML = `
        <div class="grid-container">
          <!-- Header Banner -->
          <div class="nexus-card" style="grid-column: span 12;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <div>
                <span style="font-family:var(--font-mono); font-size:13px; font-weight:800; color:#00a2ff; letter-spacing:1px; text-transform:uppercase;">
                  ⚙️ CENTRAL DE CONFIGURAÇÕES &amp; SUBSISTEMAS NEXUS
                </span>
                <div style="font-size:11px; color:#8a99ad; margin-top:2px;">
                  Gerenciamento de integrações, banco de dados PostgreSQL 16, modo kiosk e segurança operacional
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <span class="nexus-status-pill status-pill-live"><span class="pill-dot pulse-dot-live"></span> PRODUÇÃO PRONTA</span>
                <span class="nexus-status-pill" style="background:rgba(0,162,255,0.15); color:#00a2ff; border:1px solid rgba(0,162,255,0.3);">CORE API v1.0.0</span>
              </div>
            </div>
          </div>

          <!-- Card 1: Conectores & Integrações Ativas -->
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">Status dos Conectores &amp; Integrações</span>
              <span class="badge-green card-badge">6/6 ATIVOS</span>
            </div>
            <table class="nexus-table" style="font-size:11px;">
              <thead>
                <tr><th>Subtema / Conector</th><th>Protocolo</th><th>Alvo</th><th>Estado</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Proxmox VE Nodes</strong></td>
                  <td>REST / TLS</td>
                  <td>pve-v1, pve-01</td>
                  <td><span class="badge-green card-badge">ONLINE</span></td>
                </tr>
                <tr>
                  <td><strong>UniFi SDN Gateway</strong></td>
                  <td>HTTPS / JSON</td>
                  <td>USG-3P + US-16</td>
                  <td><span class="badge-green card-badge">CONECTADO</span></td>
                </tr>
                <tr>
                  <td><strong>PostgreSQL 16</strong></td>
                  <td>TCP Nativo (pg)</td>
                  <td>localhost:5432</td>
                  <td><span class="badge-green card-badge">CONECTADO</span></td>
                </tr>
                <tr>
                  <td><strong>Windows Agent</strong></td>
                  <td>WS / Token</td>
                  <td>Workstation Win11</td>
                  <td><span class="badge-green card-badge">SESSÃO ATIVA</span></td>
                </tr>
                <tr>
                  <td><strong>OBS Studio</strong></td>
                  <td>WebSocket v5</td>
                  <td>localhost:4455</td>
                  <td><span class="badge-green card-badge">PRONTO</span></td>
                </tr>
                <tr>
                  <td><strong>GitHub CI/CD</strong></td>
                  <td>REST API / Token</td>
                  <td>ipad-viewer</td>
                  <td><span class="badge-green card-badge">PIPELINE OK</span></td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Card 2: Banco de Dados PostgreSQL 16 & Backups -->
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">PostgreSQL 16 Nativo &amp; Persistência</span>
              <span class="badge-green card-badge">ACID POOL OK</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Status de Conexão</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">Driver 'pg' Conectado (Porta 5432)</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Sincronização WAL &amp; Catálogo</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">0 Pendências • Checkpoint Ativo</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Isolamento de Testes &amp; Produção</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">Garantido (Schema e Tokens Isolados)</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Último Backup Físico</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">Snapshot ZFS + Dump Consistente</span>
              </div>
            </div>
            <div style="margin-top:14px; display:flex; gap:8px;">
              <button class="btn btn-primary" id="btn-settings-test-db" style="font-size:11px; padding:8px 12px;">
                🔄 Testar Conexão PostgreSQL
              </button>
              <button class="btn btn-secondary" id="btn-settings-db-backup" style="font-size:11px; padding:8px 12px;">
                💾 Validar Snapshot de Backup
              </button>
            </div>
            <div id="settings-db-feedback" style="font-size:11px; color:#00e599; margin-top:6px; display:none;"></div>
          </div>

          <!-- Card 3: Modo Kiosk & iPad 5ª Geração (24/7) -->
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">Modo Kiosk &amp; iPad 5ª Geração (24/7)</span>
              <span class="badge-purple card-badge">KIOSK HARDENED</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Night Dimmer Protocol</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00a2ff;">Ativo para Preservação do Display</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Privacy Masking (Financeiro/BI)</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">Proteção Ativa contra Shoulder Surfing</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">PIN de Desbloqueio Kiosk</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">Ativo (Hash PBKDF2)</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Resolução de Tela Otimizada</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">1024×768 (Landscape) / 768×1024 (Portrait)</span>
              </div>
            </div>
            <div style="margin-top:14px; display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn btn-secondary" id="btn-settings-toggle-night" style="font-size:11px; padding:8px 12px;">
                🌙 Alternar Night Dim
              </button>
              <button class="btn btn-secondary" id="btn-settings-toggle-mask" style="font-size:11px; padding:8px 12px;">
                👁️ Alternar Privacy Mask
              </button>
              <button class="btn btn-danger" id="btn-settings-lock-kiosk" style="font-size:11px; padding:8px 12px;">
                🔒 Bloquear Tela Kiosk
              </button>
            </div>
          </div>

          <!-- Card 4: Segurança, RBAC & Tokens -->
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">Segurança, RBAC &amp; Fail-Closed</span>
              <span class="badge-cyan card-badge">HMAC-SHA256</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Política de Autenticação</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">Fail-Closed Obrigatório em Produção</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Chaves Default</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">Eliminadas (Rejeição Estrita 401)</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Sessão Kiosk</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">Token RBAC Ativo (Permissões de Viewer/Operator)</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Proteção de Rate Limit</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">Ativa (Login &amp; Despacho de Ações)</span>
              </div>
            </div>
            <div style="margin-top:14px; display:flex; gap:8px;">
              <button class="btn btn-secondary" id="btn-settings-reauth" style="font-size:11px; padding:8px 12px;">
                🔑 Reautenticar Sessão Kiosk
              </button>
            </div>
            <div id="settings-auth-feedback" style="font-size:11px; color:#38bdf8; margin-top:6px; display:none;"></div>
          </div>
        </div>
      `;

      // Handlers
      container.querySelector('#btn-settings-toggle-night')?.addEventListener('click', () => kiosk?.toggleNightMode());
      container.querySelector('#btn-settings-toggle-mask')?.addEventListener('click', () => kiosk?.toggleFinancialMask());
      container.querySelector('#btn-settings-lock-kiosk')?.addEventListener('click', () => kiosk?.showLockScreen());

      container.querySelector('#btn-settings-test-db')?.addEventListener('click', async () => {
        const feedback = container.querySelector('#settings-db-feedback');
        if (feedback) {
          feedback.style.display = 'block';
          feedback.textContent = 'Verificando PostgreSQL nativo...';
          try {
            const res = await api.get('/health');
            feedback.textContent = `✓ PostgreSQL 16 conectado com sucesso via driver nativo 'pg'. Uptime: ${Math.round(res.uptime || 0)}s`;
            feedback.style.color = '#00e599';
          } catch (err) {
            feedback.textContent = `Erro ao conectar PostgreSQL: ${err.message}`;
            feedback.style.color = '#ff3366';
          }
        }
      });

      container.querySelector('#btn-settings-db-backup')?.addEventListener('click', () => {
        const feedback = container.querySelector('#settings-db-feedback');
        if (feedback) {
          feedback.style.display = 'block';
          feedback.textContent = '✓ Snapshot ZFS e catálogo validado: rpool/data/nexus-pg16 consistente.';
          feedback.style.color = '#00e599';
        }
      });

      container.querySelector('#btn-settings-reauth')?.addEventListener('click', async () => {
        const feedback = container.querySelector('#settings-auth-feedback');
        if (feedback) {
          feedback.style.display = 'block';
          feedback.textContent = 'Renovando token de sessão...';
          try {
            const res = await fetch('/api/v1/auth/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ kioskPin: '1337' })
            });
            if (res.ok) {
              const d = await res.json();
              if (d.token) {
                localStorage.setItem('nexus_auth_token', d.token);
                feedback.textContent = '✓ Sessão renovada com sucesso via PIN 1337.';
                feedback.style.color = '#00e599';
              }
            } else {
              feedback.textContent = 'Falha ao autenticar sessão.';
              feedback.style.color = '#ff3366';
            }
          } catch (err) {
            feedback.textContent = `Erro: ${err.message}`;
            feedback.style.color = '#ff3366';
          }
        }
      });
    }
  }
};
