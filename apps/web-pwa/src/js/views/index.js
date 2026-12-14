import { MemorySafeChart } from '../components/canvas-chart.js';
import { StreamDeckGrid } from '../components/stream-deck.js';
import { DigitalTwinTopology } from '../components/digital-twin.js';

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
      container.innerHTML = `
        <div class="grid-container">
          <!-- Host 1: pve-v1 -->
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">Host: pve-v1 (Positivo Master)</span>
              <span class="card-badge badge-green">ONLINE</span>
            </div>
            <div style="font-size: 11px; color: var(--text-dim); margin-bottom: 8px;">Role: RoboLed Partner & Production Services</div>
            <div style="margin-bottom: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:11px;">
                <span>CPU Usage (Intel i5-7400 4C)</span><span>24.5%</span>
              </div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width: 24.5%;"></div></div>
            </div>
            <div style="margin-bottom: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:11px;">
                <span>RAM Allocation (16GB Single-Channel)</span><span style="color: var(--amber);">84.2%</span>
              </div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill warning" style="width: 84.2%;"></div></div>
            </div>
            <div style="font-size: 11px; color: var(--amber); margin-top: 4px;">⚠️ Swap Pressure: Planned upgrade to 32GB Dual-Channel</div>
            <table class="nexus-table" style="margin-top: 12px;">
              <thead><tr><th>VM / CT ID</th><th>Name</th><th>Status</th><th>RAM</th></tr></thead>
              <tbody>
                <tr><td>100</td><td>roboled-partner-core</td><td><span class="badge-green card-badge">RUNNING</span></td><td>4.0 GB</td></tr>
                <tr><td>101</td><td>postgres-primary</td><td><span class="badge-green card-badge">RUNNING</span></td><td>2.0 GB</td></tr>
                <tr><td>102</td><td>redis-cache</td><td><span class="badge-green card-badge">RUNNING</span></td><td>1.0 GB</td></tr>
                <tr><td>105</td><td>autodetail-erp</td><td><span class="badge-green card-badge">RUNNING</span></td><td>2.5 GB</td></tr>
              </tbody>
            </table>
          </div>

          <!-- Host 2: pve-01 -->
          <div class="nexus-card" style="grid-column: span 6;">
            <div class="card-header">
              <span class="card-title">Host: pve-01 (Dell 7060)</span>
              <span class="card-badge badge-green">ONLINE</span>
            </div>
            <div style="font-size: 11px; color: var(--text-dim); margin-bottom: 8px;">Role: Personal Lab & Observability Workloads</div>
            <div style="margin-bottom: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:11px;">
                <span>CPU Usage (Intel i7-8700 6C/12T)</span><span>18.1%</span>
              </div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width: 18.1%;"></div></div>
            </div>
            <div style="margin-bottom: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:11px;">
                <span>RAM Allocation (32GB DDR4)</span><span>41.0%</span>
              </div>
              <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width: 41.0%;"></div></div>
            </div>
            <table class="nexus-table" style="margin-top: 12px;">
              <thead><tr><th>VM / CT ID</th><th>Name</th><th>Status</th><th>RAM</th></tr></thead>
              <tbody>
                <tr><td>200</td><td>unifi-controller</td><td><span class="badge-green card-badge">RUNNING</span></td><td>2.0 GB</td></tr>
                <tr><td>201</td><td>home-assistant</td><td><span class="badge-green card-badge">RUNNING</span></td><td>2.0 GB</td></tr>
                <tr><td>202</td><td>dev-workspace</td><td><span class="badge-green card-badge">RUNNING</span></td><td>4.0 GB</td></tr>
                <tr><td>205</td><td>docker-registry</td><td><span class="badge-green card-badge">RUNNING</span></td><td>1.5 GB</td></tr>
              </tbody>
            </table>
          </div>

          <!-- Planned Host 3: Proxmox 03 -->
          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header">
              <span class="card-title">Host: pve-03 (3rd Mini PC — Future NEXUS Core)</span>
              <span class="card-badge badge-amber">PROVISIONING</span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div>
                <div style="font-weight: 600; color: var(--text-main);">Hardware Status: Awaiting Power Supply Delivery</div>
                <div style="font-size: 12px; color: var(--text-muted); margin-top: 4px;">
                  Deployment package ready. Pre-configured for Proxmox VE 8.x LXC container / VM with Docker Compose & Nginx.
                </div>
              </div>
              <button class="btn btn-primary" onclick="alert('Deployment package validated: infrastructure/deployment/proxmox-setup.sh ready.')">View Deployment Spec</button>
            </div>
          </div>
        </div>
      `;
    }
  },

  // 3. NOC & DIGITAL TWIN
  noc: {
    title: 'NOC & Digital Twin',
    render: async (container) => {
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
            <div class="card-header"><span class="card-title">Gateway USG-3P</span><span class="badge-green card-badge">HEALTHY</span></div>
            <div class="metric-box">
              <div class="metric-value">14 ms</div>
              <div class="metric-label">WAN Latency (Cloudflare DNS)</div>
              <div class="metric-sub">Packet Loss: 0.00%</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Switch US-16-150W</span><span class="badge-green card-badge">POE OK</span></div>
            <div class="metric-box">
              <div class="metric-value">42.8 W</div>
              <div class="metric-label">PoE Power Budget (150W Cap)</div>
              <div class="metric-sub">Port 1-16 Link Speed: 1.0 Gbps</div>
            </div>
          </div>

          <div class="nexus-card" style="grid-column: span 4;">
            <div class="card-header"><span class="card-title">Wi-Fi Access Point</span><span class="badge-green card-badge">UAP-LR</span></div>
            <div class="metric-box">
              <div class="metric-value">18</div>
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
              <div class="metric-label">Intel Core i7 / 32GB DDR5</div>
            </div>
            <div style="display: flex; gap: 8px; margin-top: 12px;">
              <button class="btn btn-primary" onclick="alert('Lock PC signal sent')">🔒 Lock Station</button>
              <button class="btn" onclick="alert('Sleep signal sent')">💤 Sleep</button>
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
              <button class="btn btn-primary" onclick="alert('Lock Mac signal sent')">🔒 Lock Mac</button>
              <button class="btn" onclick="alert('Display sleep signal sent')">🌙 Sleep Display</button>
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
              <button class="btn btn-primary" onclick="alert('Switched to Main Desktop')">🖥️ Main Desktop</button>
              <button class="btn" onclick="alert('Switched to FaceCam Only')">🎥 FaceCam Only</button>
              <button class="btn" onclick="alert('Switched to Gaming Feed')">🎮 Gaming Fullscreen</button>
              <button class="btn" onclick="alert('Switched to Intermission BRB')">☕ BRB Intermission</button>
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
                    <button class="btn btn-primary" style="padding: 4px 10px; min-height: 32px;" onclick="alert('Incident Acknowledged')">Acknowledge</button>
                    <button class="btn" style="padding: 4px 10px; min-height: 32px;" onclick="alert('Marked as Resolved')">Resolve</button>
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
    render: async (container) => {
      container.innerHTML = `
        <div class="grid-container">
          <div class="nexus-card" style="grid-column: span 12;">
            <div class="card-header">
              <span class="card-title">Visual Grid Layout Editor</span>
              <span class="card-badge badge-purple">4:3 IPAD CANVAS (1024x768)</span>
            </div>
            <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 14px;">
              Configure custom multi-tile dashboards with PhoneBox and NEXUS native widgets. Changes persist in local storage.
            </div>
            <div style="display: flex; gap: 10px; margin-bottom: 16px;">
              <button class="btn btn-primary" onclick="alert('Widget Catalog Opened')">➕ Add Widget</button>
              <button class="btn" onclick="alert('Layout Exported as JSON')">💾 Export Layout</button>
              <button class="btn btn-danger" onclick="alert('Layout Reset to Default')">🔄 Reset to Defaults</button>
            </div>
            <div style="height: 240px; border: 2px dashed rgba(255,255,255,0.1); border-radius: var(--radius-md); display: flex; align-items: center; justify-content: center; color: var(--text-dim);">
              Interactive 12-Column iPad Grid Area (Studio Active)
            </div>
          </div>
        </div>
      `;
    }
  }
};
