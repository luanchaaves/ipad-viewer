/**
 * NEXUS — Premium UX/UI Redesign: Proposals A, B, C & D
 * Reusable views for Executive Overview & Gaming Center
 */
import { 
  getIcon, 
  renderStatusPill, 
  renderCircularGauge, 
  renderSparklineSVG, 
  renderSegmentedBar,
  renderAutomotiveDial,
  getGreeting,
  formatDatePtBR
} from '../components/ui-shared.js';
import { MemorySafeChart } from '../components/canvas-chart.js';

// ============================================================================
// PROPOSAL A — PREMIUM MISSION CONTROL
// ============================================================================
export const ProposalA = {
  renderExecutive: async (container, api, kiosk) => {
    // Generate synthetic historical sparkline data
    const cpuTrend = [32, 38, 35, 42, 39, 45, 41, 38, 36, 40, 37, 34];
    const netTrend = [12, 18, 24, 22, 35, 42, 38, 48, 55, 49, 52, 60];

    container.innerHTML = `
      <div class="proposal-a-stage">
        <!-- Mission Banner -->
        <div class="a-mission-banner">
          <div class="a-banner-left">
            <span class="a-defcon-tag">DEFCON 4</span>
            <span class="a-banner-title">NEXUS MISSION CONTROL // OPERATIONAL READINESS</span>
            ${renderStatusPill('LIVE', 'NOMINAL STREAM')}
          </div>
          <div class="a-banner-right">
            <div class="a-metric-stat">
              <span class="a-stat-val">99.98%</span>
              <span class="a-stat-lbl">Cluster Uptime</span>
            </div>
            <div class="a-metric-stat">
              <span class="a-stat-val" style="color: #00f0ff;">0.8 ms</span>
              <span class="a-stat-lbl">SDN Latency</span>
            </div>
            <div class="a-metric-stat">
              <span class="a-stat-val" style="color: #38bdf8;">2 / 2</span>
              <span class="a-stat-lbl">Nodes Online</span>
            </div>
          </div>
        </div>

        <!-- KPI Grid -->
        <div class="grid-container" style="gap: 12px; margin-bottom: 12px;">
          <!-- Card 1: Platform Health -->
          <div class="a-card" style="grid-column: span 3;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('shield', 14)} Platform Health</span>
              ${renderStatusPill('HEALTHY', 'ALL OK')}
            </div>
            <div style="display: flex; align-items: center; justify-content: space-between;">
              ${renderCircularGauge(98.4, { label: 'HEALTH', color: '#00ff88', size: 84 })}
              <div style="display: flex; flex-direction: column; gap: 4px; flex: 1; margin-left: 12px;">
                <div class="a-hero-sub">Compute Load Trend</div>
                ${renderSparklineSVG(cpuTrend, { width: 110, height: 28, color: '#00ff88' })}
                <div style="font-size: 10px; color: var(--text-dim); margin-top: 2px;">5/5 Subsystems Synced</div>
              </div>
            </div>
          </div>

          <!-- Card 2: Incident Operations -->
          <div class="a-card" style="grid-column: span 3;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('alertCircle', 14)} Incident Matrix</span>
              <span class="nexus-status-pill status-pill-live"><span class="pill-dot pulse-dot-live"></span> 0 ACTIVE</span>
            </div>
            <div class="a-metric-hero">
              <div class="a-hero-number" style="color: #00ff88;">0 <span style="font-size: 14px; font-weight: 500; color: var(--text-dim);">P1-P4</span></div>
              <div class="a-hero-sub">MTTR: 14m Avg</div>
            </div>
            <div style="margin-top: 4px;">
              <div style="display: flex; justify-content: space-between; font-size: 10px; color: var(--text-dim); margin-bottom: 2px;">
                <span>SLA COMPLIANCE</span>
                <span style="color:#00ff88; font-family:var(--font-mono);">99.98%</span>
              </div>
              ${renderSegmentedBar(100, 100, { segments: 10, color: '#00ff88', height: 6 })}
            </div>
          </div>

          <!-- Card 3: Dual Hypervisor -->
          <div class="a-card" style="grid-column: span 3;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('server', 14)} Hypervisors</span>
              <span class="nexus-status-pill status-pill-live">DUAL CLUSTER</span>
            </div>
            <div class="a-metric-hero">
              <div class="a-hero-number" style="color: #00f0ff;">2 / 2 <span style="font-size: 13px; font-weight: 500; color: var(--text-dim);">NODES</span></div>
              <div class="a-hero-sub">12 Running VMs</div>
            </div>
            <div class="a-data-row" style="margin-top: 4px;">
              <span class="a-data-key">pve-v1 (Primary)</span>
              <span class="a-data-val" style="color:#00ff88;">ONLINE (1.2ms)</span>
            </div>
            <div class="a-data-row">
              <span class="a-data-key">pve-01 (Secondary)</span>
              <span class="a-data-val" style="color:#00ff88;">ONLINE (0.9ms)</span>
            </div>
          </div>

          <!-- Card 4: Network NOC & SDN -->
          <div class="a-card" style="grid-column: span 3;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('wifi', 14)} SDN Network</span>
              ${renderStatusPill('LIVE', '10G UPLINK')}
            </div>
            <div class="a-metric-hero">
              <div class="a-hero-number" style="color: #38bdf8;">1.2 <span style="font-size: 14px; font-weight: 500; color: var(--text-dim);">Gbps</span></div>
              <div class="a-hero-sub">Peak Load</div>
            </div>
            <div style="margin-top: 4px;">
              <div style="display: flex; justify-content: space-between; font-size: 10px; color: var(--text-dim); margin-bottom: 2px;">
                <span>TRAFFIC IN/OUT</span>
                <span style="color:#38bdf8; font-family:var(--font-mono);">640 MB/s</span>
              </div>
              ${renderSparklineSVG(netTrend, { width: 180, height: 24, color: '#38bdf8' })}
            </div>
          </div>
        </div>

        <!-- Middle Row: Subsystems Matrix & Quick Deck -->
        <div class="grid-container" style="gap: 12px;">
          <!-- Left: Subsystem Technical Matrix -->
          <div class="a-card" style="grid-column: span 7;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('terminal', 14)} Core Subsystems Telemetry</span>
              <span style="font-family: var(--font-mono); font-size: 10px; color: var(--text-dim);">REFRESH: 1000ms</span>
            </div>
            <table class="nexus-table" style="font-size: 11px;">
              <thead>
                <tr>
                  <th style="padding: 6px 8px;">Subsystem</th>
                  <th style="padding: 6px 8px;">Protocol</th>
                  <th style="padding: 6px 8px;">Latency</th>
                  <th style="padding: 6px 8px;">Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style="padding: 6px 8px;"><strong>Proxmox VE Cluster</strong></td>
                  <td style="padding: 6px 8px; font-family:var(--font-mono);">REST / TLS</td>
                  <td style="padding: 6px 8px; font-family:var(--font-mono); color:#00ff88;">1.2 ms</td>
                  <td style="padding: 6px 8px;">${renderStatusPill('LIVE', 'ONLINE')}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 8px;"><strong>UniFi Dream Machine Pro</strong></td>
                  <td style="padding: 6px 8px; font-family:var(--font-mono);">WSS / HTTPS</td>
                  <td style="padding: 6px 8px; font-family:var(--font-mono); color:#00ff88;">0.8 ms</td>
                  <td style="padding: 6px 8px;">${renderStatusPill('LIVE', 'HEALTHY')}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 8px;"><strong>GitHub CI/CD Runner</strong></td>
                  <td style="padding: 6px 8px; font-family:var(--font-mono);">Webhook v3</td>
                  <td style="padding: 6px 8px; font-family:var(--font-mono); color:#cbd5e1;">48 ms</td>
                  <td style="padding: 6px 8px;">${renderStatusPill('LIVE', 'PASSING')}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 8px;"><strong>AI Engineering Swarm</strong></td>
                  <td style="padding: 6px 8px; font-family:var(--font-mono);">RPC / JSON</td>
                  <td style="padding: 6px 8px; font-family:var(--font-mono); color:#a855f7;">32 ms</td>
                  <td style="padding: 6px 8px;">${renderStatusPill('LIVE', 'ACTIVE')}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 8px;"><strong>NEXUS PostgreSQL 16</strong></td>
                  <td style="padding: 6px 8px; font-family:var(--font-mono);">TCP 5432</td>
                  <td style="padding: 6px 8px; font-family:var(--font-mono); color:#00ff88;">0.4 ms</td>
                  <td style="padding: 6px 8px;">${renderStatusPill('LIVE', 'PERSISTED')}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Right: Tactical Quick Deck -->
          <div class="a-card" style="grid-column: span 5;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('sliders', 14)} Mission Command Deck</span>
              <span class="nexus-status-pill status-pill-live">ARMED</span>
            </div>
            <div class="a-quick-deck">
              <button class="a-deck-btn" id="a-btn-mute">
                ${getIcon('volumeX', 18)}
                <span class="a-deck-label">Mute</span>
              </button>
              <button class="a-deck-btn" id="a-btn-game">
                ${getIcon('gamepad', 18)}
                <span class="a-deck-label">Game</span>
              </button>
              <button class="a-deck-btn" id="a-btn-night">
                ${getIcon('moon', 18)}
                <span class="a-deck-label">Night</span>
              </button>
              <button class="a-deck-btn" id="a-btn-mask">
                ${getIcon('eyeOff', 18)}
                <span class="a-deck-label">Mask</span>
              </button>
              <button class="a-deck-btn btn-danger" id="a-btn-lock">
                ${getIcon('lock', 18)}
                <span class="a-deck-label">Lock</span>
              </button>
            </div>

            <!-- Digital Twin Mini Summary -->
            <div style="margin-top: 6px; padding: 8px; background: rgba(0,0,0,0.25); border-radius: 4px; border: 1px solid rgba(255,255,255,0.05);">
              <div style="display:flex; justify-content:space-between; align-items:center; font-size:10px; color:var(--text-dim); margin-bottom:4px;">
                <span>ACTIVE WORKSTATION</span>
                <span style="color:#00ff88; font-weight:700;">WIN-DESKTOP-RTX</span>
              </div>
              <div class="a-data-row">
                <span class="a-data-key">${getIcon('cpu', 12)} CPU Host</span>
                <span class="a-data-val">4.8 GHz (18% Load) [DEMO]</span>
              </div>
              <div class="a-data-row">
                <span class="a-data-key">${getIcon('gpu', 12)} GPU Remota</span>
                <span class="a-data-val" style="color:#00f0ff;">62°C (2580 MHz) [DEMO]</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Hook action buttons
    container.querySelector('#a-btn-mute')?.addEventListener('click', () => api.executeAction('action.media.mute'));
    container.querySelector('#a-btn-game')?.addEventListener('click', () => api.executeAction('action.app.launch', { app: 'steam' }));
    container.querySelector('#a-btn-night')?.addEventListener('click', () => kiosk.toggleNightMode());
    container.querySelector('#a-btn-mask')?.addEventListener('click', () => kiosk.toggleFinancialMask());
    container.querySelector('#a-btn-lock')?.addEventListener('click', () => kiosk.showLockScreen());
  },

  renderGaming: async (container, api) => {
    container.innerHTML = `
      <div class="proposal-a-stage">
        <!-- Mission Banner -->
        <div class="a-mission-banner" style="border-left-color: #00ff88;">
          <div class="a-banner-left">
            <span class="a-defcon-tag" style="color: #00ff88; border-color: #00ff88; background: rgba(0, 255, 136, 0.15);">RTX RIG ACTIVE</span>
            <span class="a-banner-title">GAMING COCKPIT // PRESENTMON TELEMETRY</span>
            ${renderStatusPill('LIVE', 'PRESENTMON')}
          </div>
          <div class="a-banner-right">
            <div class="a-metric-stat">
              <span class="a-stat-val">144.2 FPS</span>
              <span class="a-stat-lbl">Target Framerate</span>
            </div>
            <div class="a-metric-stat">
              <span class="a-stat-val" style="color: #00ff88;">6.93 ms</span>
              <span class="a-stat-lbl">Target Frametime</span>
            </div>
            <div class="a-metric-stat">
              <span class="a-stat-val" style="color: #38bdf8;">0 Stutters</span>
              <span class="a-stat-lbl">Pacing Glitches</span>
            </div>
          </div>
        </div>

        <!-- Top Row: Live Frametime Chart & FPS Callouts -->
        <div class="grid-container" style="gap: 12px; margin-bottom: 12px;">
          <div class="a-card" style="grid-column: span 8;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('activity', 14)} Live Frametime Buffer (144 FPS Lock)</span>
              <span style="font-family:var(--font-mono); font-size:10px; color:#00ff88;">60 SAMPLES / 1000ms</span>
            </div>
            <div class="chart-card-wrap" style="height: 160px;">
              <canvas class="chart-card-canvas" id="a-gaming-chart"></canvas>
            </div>
          </div>

          <div class="a-card" style="grid-column: span 4;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('gauge', 14)} FPS Statistics</span>
              ${renderStatusPill('LIVE', 'STABLE')}
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div class="a-data-row">
                <span class="a-data-key">Average FPS</span>
                <span class="a-data-val" style="font-size:16px; color:#00ff88;">144.2 FPS</span>
              </div>
              <div class="a-data-row">
                <span class="a-data-key">1% Low FPS</span>
                <span class="a-data-val" style="font-size:14px; color:#38bdf8;">118.5 FPS</span>
              </div>
              <div class="a-data-row">
                <span class="a-data-key">0.1% Min FPS</span>
                <span class="a-data-val" style="font-size:14px; color:#ffaa00;">98.2 FPS</span>
              </div>
              <div style="margin-top: 2px;">
                <div style="display:flex; justify-content:space-between; font-size:10px; color:var(--text-dim); margin-bottom:2px;">
                  <span>FRAME PACING STABILITY</span>
                  <span style="color:#00ff88; font-family:var(--font-mono);">99.8%</span>
                </div>
                ${renderSegmentedBar(99.8, 100, { segments: 12, color: '#00ff88', height: 6 })}
              </div>
            </div>
          </div>
        </div>

        <!-- Bottom Row: GPU / Thermals / Clocks -->
        <div class="grid-container" style="gap: 12px;">
          <!-- GPU Thermals -->
          <div class="a-card" style="grid-column: span 4;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('thermometer', 14)} GPU Thermal Matrix</span>
              <span class="nexus-status-pill status-pill-live">OPTIMAL</span>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              ${renderCircularGauge(62, { label: 'CORE', unit: '°C', color: '#00ff88', size: 84 })}
              <div style="display:flex; flex-direction:column; gap:4px; flex:1; margin-left:12px;">
                <div class="a-data-row">
                  <span class="a-data-key">Hotspot</span>
                  <span class="a-data-val" style="color:#ffaa00;">71°C</span>
                </div>
                <div class="a-data-row">
                  <span class="a-data-key">Memory Junction</span>
                  <span class="a-data-val">68°C</span>
                </div>
                <div class="a-data-row">
                  <span class="a-data-key">Fan Speed</span>
                  <span class="a-data-val">54% (1450 RPM)</span>
                </div>
              </div>
            </div>
          </div>

          <!-- GPU Clock & Power -->
          <div class="a-card" style="grid-column: span 4;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('zap', 14)} GPU Clocks & Power</span>
              <span class="nexus-status-pill status-pill-live">BOOST</span>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              ${renderCircularGauge(75, { label: 'TGP', unit: '%', color: '#00f0ff', size: 84 })}
              <div style="display:flex; flex-direction:column; gap:4px; flex:1; margin-left:12px;">
                <div class="a-data-row">
                  <span class="a-data-key">Core Clock</span>
                  <span class="a-data-val" style="color:#00f0ff;">2580 MHz</span>
                </div>
                <div class="a-data-row">
                  <span class="a-data-key">Power Draw</span>
                  <span class="a-data-val">240W / 320W</span>
                </div>
                <div class="a-data-row">
                  <span class="a-data-key">Voltage</span>
                  <span class="a-data-val">1.025 V</span>
                </div>
              </div>
            </div>
          </div>

          <!-- VRAM Allocation -->
          <div class="a-card" style="grid-column: span 4;">
            <div class="a-card-header">
              <span class="a-card-title">${getIcon('hardDrive', 14)} VRAM Allocation</span>
              <span class="nexus-status-pill status-pill-live">12 GB GDDR6X</span>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              ${renderCircularGauge(65, { label: 'USED', color: '#a855f7', size: 84 })}
              <div style="display:flex; flex-direction:column; gap:4px; flex:1; margin-left:12px;">
                <div class="a-data-row">
                  <span class="a-data-key">Allocated</span>
                  <span class="a-data-val" style="color:#a855f7;">7.8 GB</span>
                </div>
                <div class="a-data-row">
                  <span class="a-data-key">Available</span>
                  <span class="a-data-val">4.2 GB</span>
                </div>
                <div class="a-data-row">
                  <span class="a-data-key">Mem Clock</span>
                  <span class="a-data-val">10501 MHz</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Mount canvas chart
    const canvas = container.querySelector('#a-gaming-chart');
    if (canvas) {
      const chart = new MemorySafeChart(canvas, { color: '#00ff88', fillColor: 'rgba(0, 255, 136, 0.1)', minY: 0, maxY: 16 });
      const samples = [];
      for (let i = 0; i < 60; i++) {
        samples.push(6.93 + (Math.sin(i * 0.2) * 0.3) + (Math.random() * 0.4 - 0.2));
      }
      chart.setData(samples);
    }
  }
};

// ============================================================================
// PROPOSAL B — MINIMAL APPLE COMMAND CENTER
// ============================================================================
export const ProposalB = {
  renderExecutive: async (container, api, kiosk) => {
    container.innerHTML = `
      <div class="proposal-b-stage">
        <!-- Apple Summary Card -->
        <div class="b-summary-card">
          <div class="b-summary-left">
            <div class="b-apple-ring-icon">
              ${getIcon('checkCircle', 20)}
            </div>
            <div>
              <div class="b-summary-heading">All Systems Operational</div>
              <div class="b-summary-sub">NEXUS Core • Dual Hypervisors • UniFi SDN • All 16 Modules Synced</div>
            </div>
          </div>
          <div>
            ${renderStatusPill('LIVE', 'LIVE STREAM')}
          </div>
        </div>

        <!-- KPI Grid -->
        <div class="grid-container" style="gap: 14px; margin-bottom: 14px;">
          <!-- Card 1: Platform Health -->
          <div class="b-card" style="grid-column: span 3;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('shield', 15)} System Health</span>
              <span style="font-size:11px; font-weight:600; color:#30d158;">Nominal</span>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; margin-top:4px;">
              <div>
                <div class="b-big-metric">98.4<span style="font-size:18px; font-weight:500; color:#86868b;">%</span></div>
                <div class="b-metric-caption">Score across 5 services</div>
              </div>
              ${renderCircularGauge(98.4, { color: '#30d158', size: 64, strokeWidth: 6, glow: false })}
            </div>
          </div>

          <!-- Card 2: Hypervisors -->
          <div class="b-card" style="grid-column: span 3;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('server', 15)} Proxmox Cluster</span>
              <span style="font-size:11px; font-weight:600; color:#0a84ff;">2 Nodes</span>
            </div>
            <div style="margin-top:4px;">
              <div class="b-big-metric">12 <span style="font-size:18px; font-weight:500; color:#86868b;">VMs</span></div>
              <div class="b-metric-caption">pve-v1 & pve-01 Active</div>
            </div>
          </div>

          <!-- Card 3: Network -->
          <div class="b-card" style="grid-column: span 3;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('wifi', 15)} SDN Network</span>
              <span style="font-size:11px; font-weight:600; color:#30d158;">0.8ms</span>
            </div>
            <div style="margin-top:4px;">
              <div class="b-big-metric">1.2 <span style="font-size:18px; font-weight:500; color:#86868b;">Gbps</span></div>
              <div class="b-metric-caption">UniFi UDM-Pro Uplink</div>
            </div>
          </div>

          <!-- Card 4: Security & Incidents -->
          <div class="b-card" style="grid-column: span 3;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('alertCircle', 15)} Incidents</span>
              <span style="font-size:11px; font-weight:600; color:#30d158;">Zero Open</span>
            </div>
            <div style="margin-top:4px;">
              <div class="b-big-metric">0 <span style="font-size:18px; font-weight:500; color:#86868b;">P1-P4</span></div>
              <div class="b-metric-caption">Audit Security Gate Passed</div>
            </div>
          </div>
        </div>

        <!-- Middle Row: Services List & Apple Control Tiles -->
        <div class="grid-container" style="gap: 14px;">
          <!-- Left: Services List -->
          <div class="b-card" style="grid-column: span 7;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('layers', 15)} Integrated Services</span>
              <span style="font-size:11px; color:#86868b;">Auto-refreshing</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div class="b-action-tile" style="cursor:default;">
                <div class="b-action-tile-left">
                  ${getIcon('server', 16)}
                  <div>
                    <div>Proxmox Dual Hypervisor</div>
                    <div style="font-size:10px; color:#86868b; font-weight:400;">Cluster: pve-v1, pve-01 • 1.2ms</div>
                  </div>
                </div>
                <span style="font-size:11px; font-weight:600; color:#30d158;">Connected</span>
              </div>

              <div class="b-action-tile" style="cursor:default;">
                <div class="b-action-tile-left">
                  ${getIcon('wifi', 16)}
                  <div>
                    <div>UniFi SDN Controller</div>
                    <div style="font-size:10px; color:#86868b; font-weight:400;">UDM-Pro • 0.8ms • 10 GbE</div>
                  </div>
                </div>
                <span style="font-size:11px; font-weight:600; color:#30d158;">Healthy</span>
              </div>

              <div class="b-action-tile" style="cursor:default;">
                <div class="b-action-tile-left">
                  ${getIcon('terminal', 16)}
                  <div>
                    <div>PostgreSQL 16 Persistence</div>
                    <div style="font-size:10px; color:#86868b; font-weight:400;">Driver: pg • Port 5432 • Real DDL/DML</div>
                  </div>
                </div>
                <span style="font-size:11px; font-weight:600; color:#30d158;">Persisted</span>
              </div>

              <div class="b-action-tile" style="cursor:default;">
                <div class="b-action-tile-left">
                  ${getIcon('shield', 16)}
                  <div>
                    <div>Windows 11 Workstation Agent</div>
                    <div style="font-size:10px; color:#86868b; font-weight:400;">Port 3001 • Authenticated Dispatch</div>
                  </div>
                </div>
                <span style="font-size:11px; font-weight:600; color:#0a84ff;">Ready</span>
              </div>
            </div>
          </div>

          <!-- Right: Apple Control Center Tiles -->
          <div class="b-card" style="grid-column: span 5;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('sliders', 15)} Quick Controls</span>
              <span style="font-size:11px; color:#86868b;">Tap to trigger</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div class="b-action-tile" id="b-btn-mute">
                <div class="b-action-tile-left">
                  ${getIcon('volumeX', 18)}
                  <span>Mute Audio</span>
                </div>
                ${getIcon('chevronRight', 14)}
              </div>

              <div class="b-action-tile" id="b-btn-night">
                <div class="b-action-tile-left">
                  ${getIcon('moon', 18)}
                  <span>Night Dimmer Protocol</span>
                </div>
                ${getIcon('chevronRight', 14)}
              </div>

              <div class="b-action-tile" id="b-btn-mask">
                <div class="b-action-tile-left">
                  ${getIcon('eyeOff', 18)}
                  <span>Financial Privacy Mask</span>
                </div>
                ${getIcon('chevronRight', 14)}
              </div>

              <div class="b-action-tile" id="b-btn-lock" style="border-color: rgba(255, 69, 58, 0.2);">
                <div class="b-action-tile-left" style="color: #ff453a;">
                  ${getIcon('lock', 18)}
                  <span>Lock Kiosk Session</span>
                </div>
                ${getIcon('chevronRight', 14)}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Hook buttons
    container.querySelector('#b-btn-mute')?.addEventListener('click', () => api.executeAction('action.media.mute'));
    container.querySelector('#b-btn-night')?.addEventListener('click', () => kiosk.toggleNightMode());
    container.querySelector('#b-btn-mask')?.addEventListener('click', () => kiosk.toggleFinancialMask());
    container.querySelector('#b-btn-lock')?.addEventListener('click', () => kiosk.showLockScreen());
  },

  renderGaming: async (container, api) => {
    container.innerHTML = `
      <div class="proposal-b-stage">
        <!-- Apple Summary Card -->
        <div class="b-summary-card">
          <div class="b-summary-left">
            <div class="b-apple-ring-icon" style="background: rgba(10, 132, 255, 0.15); color: #0a84ff;">
              ${getIcon('gamepad', 20)}
            </div>
            <div>
              <div class="b-summary-heading">Gaming Cockpit Active</div>
              <div class="b-summary-sub">Telemetria de GPU & PresentMon • Alta Taxa de Atualização [DEMO]</div>
            </div>
          </div>
          <div>
            ${renderStatusPill('LIVE', 'PRESENTMON')}
          </div>
        </div>

        <!-- Frametime Chart & Minimal Stats -->
        <div class="grid-container" style="gap: 14px; margin-bottom: 14px;">
          <div class="b-card" style="grid-column: span 8;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('activity', 15)} Frametime Pacing Curve</span>
              <span style="font-size:11px; color:#30d158; font-weight:600;">Target: 144 FPS (6.9ms)</span>
            </div>
            <div class="chart-card-wrap" style="height: 160px; background: rgba(255,255,255,0.02); border-radius: 10px;">
              <canvas class="chart-card-canvas" id="b-gaming-chart"></canvas>
            </div>
          </div>

          <div class="b-card" style="grid-column: span 4;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('gauge', 15)} Framerate</span>
              <span style="font-size:11px; font-weight:600; color:#30d158;">Smooth</span>
            </div>
            <div>
              <div class="b-big-metric">144.2 <span style="font-size:18px; font-weight:500; color:#86868b;">FPS</span></div>
              <div class="b-metric-caption">Average Framerate</div>
            </div>
            <div style="margin-top: 8px; border-top: 1px solid rgba(255,255,255,0.06); padding-top: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px;">
                <span style="color:#86868b;">1% Low</span>
                <span style="font-weight:600; color:#fff;">118.5 FPS</span>
              </div>
              <div style="display:flex; justify-content:space-between; font-size:12px;">
                <span style="color:#86868b;">Stutters</span>
                <span style="font-weight:600; color:#30d158;">0 Detected</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Hardware Cards -->
        <div class="grid-container" style="gap: 14px;">
          <div class="b-card" style="grid-column: span 4;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('thermometer', 15)} GPU Thermals</span>
              <span style="font-size:11px; font-weight:600; color:#30d158;">Cool</span>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <div>
                <div class="b-big-metric">62<span style="font-size:18px; font-weight:500; color:#86868b;">°C</span></div>
                <div class="b-metric-caption">Hotspot: 71°C • Fan: 54%</div>
              </div>
              ${renderCircularGauge(62, { color: '#30d158', size: 64, strokeWidth: 6, glow: false })}
            </div>
          </div>

          <div class="b-card" style="grid-column: span 4;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('zap', 15)} GPU Boost & Power</span>
              <span style="font-size:11px; font-weight:600; color:#0a84ff;">Boost</span>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <div>
                <div class="b-big-metric">2580 <span style="font-size:18px; font-weight:500; color:#86868b;">MHz</span></div>
                <div class="b-metric-caption">240W TGP Active</div>
              </div>
              ${renderCircularGauge(75, { color: '#0a84ff', size: 64, strokeWidth: 6, glow: false })}
            </div>
          </div>

          <div class="b-card" style="grid-column: span 4;">
            <div class="b-card-header">
              <span class="b-card-title">${getIcon('hardDrive', 15)} Memory</span>
              <span style="font-size:11px; font-weight:600; color:#86868b;">12 GB</span>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <div>
                <div class="b-big-metric">7.8 <span style="font-size:18px; font-weight:500; color:#86868b;">GB</span></div>
                <div class="b-metric-caption">65% Allocation</div>
              </div>
              ${renderCircularGauge(65, { color: '#af52de', size: 64, strokeWidth: 6, glow: false })}
            </div>
          </div>
        </div>
      </div>
    `;

    // Mount chart
    const canvas = container.querySelector('#b-gaming-chart');
    if (canvas) {
      const chart = new MemorySafeChart(canvas, { color: '#30d158', fillColor: 'rgba(48, 209, 88, 0.08)', minY: 0, maxY: 16 });
      const samples = [];
      for (let i = 0; i < 60; i++) {
        samples.push(6.93 + (Math.sin(i * 0.15) * 0.25) + (Math.random() * 0.3 - 0.15));
      }
      chart.setData(samples);
    }
  }
};

// ============================================================================
// PROPOSAL C — ADVANCED NOC & GAMING COCKPIT
// ============================================================================
export const ProposalC = {
  renderExecutive: async (container, api, kiosk) => {
    container.innerHTML = `
      <div class="proposal-c-stage">
        <!-- Cockpit Bar -->
        <div class="c-cockpit-bar">
          <div class="c-cockpit-title">
            ${getIcon('radio', 14)} ADVANCED NOC COCKPIT // TOPOLOGY TELEMETRY STREAM
          </div>
          <div style="display:flex; align-items:center; gap:12px;">
            <span style="font-family:var(--font-mono); font-size:11px; color:#94a3b8;">PROXMOX DUAL CLUSTER [SYNCED]</span>
            ${renderStatusPill('LIVE', 'ACTIVE')}
          </div>
        </div>

        <!-- 3-Rack Column Grid -->
        <div class="grid-container" style="gap: 12px; margin-bottom: 12px;">
          <!-- Rack 1: Compute & Nodes -->
          <div class="c-rack-card" style="grid-column: span 4;">
            <div class="c-rack-header">
              <span class="c-rack-title">${getIcon('server', 13)} RACK-01 // COMPUTE NODES</span>
              <span style="color:#00ff88; font-family:var(--font-mono); font-size:10px;">2 ONLINE</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">pve-v1 Primary</span>
              <span class="c-stat-value" style="color:#00ff88;">UP (1.2ms)</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">pve-01 Secondary</span>
              <span class="c-stat-value" style="color:#00ff88;">UP (0.8ms)</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">Active LXC/VMs</span>
              <span class="c-stat-value">12 Running</span>
            </div>
            <div style="margin-top: 4px;">
              <div style="display:flex; justify-content:space-between; font-size:10px; color:#64748b; margin-bottom:2px;">
                <span>CPU CLUSTER ALLOCATION</span>
                <span style="color:#00f0ff; font-family:var(--font-mono);">34%</span>
              </div>
              ${renderSegmentedBar(34, 100, { segments: 12, color: '#00f0ff', height: 6 })}
            </div>
          </div>

          <!-- Rack 2: Network & Packets -->
          <div class="c-rack-card" style="grid-column: span 4;">
            <div class="c-rack-header">
              <span class="c-rack-title">${getIcon('wifi', 13)} RACK-02 // SDN PACKET NOC</span>
              <span style="color:#38bdf8; font-family:var(--font-mono); font-size:10px;">10 GbE</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">Uplink Gateway</span>
              <span class="c-stat-value">UDM-Pro (10G)</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">WAN Latency</span>
              <span class="c-stat-value" style="color:#00ff88;">0.8 ms</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">Dropped Packets</span>
              <span class="c-stat-value" style="color:#00ff88;">0 (0.00%)</span>
            </div>
            <div style="margin-top: 4px;">
              <div style="display:flex; justify-content:space-between; font-size:10px; color:#64748b; margin-bottom:2px;">
                <span>THROUGHPUT SATURATION</span>
                <span style="color:#38bdf8; font-family:var(--font-mono);">1.2 Gbps</span>
              </div>
              ${renderSegmentedBar(24, 100, { segments: 12, color: '#38bdf8', height: 6 })}
            </div>
          </div>

          <!-- Rack 3: Incidents & Security -->
          <div class="c-rack-card" style="grid-column: span 4;">
            <div class="c-rack-header">
              <span class="c-rack-title">${getIcon('shield', 13)} RACK-03 // SOC COMMAND</span>
              <span style="color:#00ff88; font-family:var(--font-mono); font-size:10px;">SECURE</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">Active Incidents</span>
              <span class="c-stat-value" style="color:#00ff88;">0 P1 / 0 P2</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">MTTR Avg</span>
              <span class="c-stat-value">14 Minutes</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">PostgreSQL Persist</span>
              <span class="c-stat-value" style="color:#00ff88;">CONNECTED</span>
            </div>
            <div style="margin-top: 4px;">
              <div style="display:flex; justify-content:space-between; font-size:10px; color:#64748b; margin-bottom:2px;">
                <span>AUDIT INTEGRITY</span>
                <span style="color:#00ff88; font-family:var(--font-mono);">100%</span>
              </div>
              ${renderSegmentedBar(100, 100, { segments: 12, color: '#00ff88', height: 6 })}
            </div>
          </div>
        </div>

        <!-- Telemetry Table & Tactical Matrix -->
        <div class="grid-container" style="gap: 12px;">
          <div class="c-rack-card" style="grid-column: span 8;">
            <div class="c-rack-header">
              <span class="c-rack-title">${getIcon('terminal', 13)} TELEMETRY CHANNEL MATRIX</span>
              <span style="color:#94a3b8; font-family:var(--font-mono); font-size:10px;">POLL: 500MS</span>
            </div>
            <table class="nexus-table" style="font-size: 11px; font-family: var(--font-mono);">
              <thead>
                <tr>
                  <th>SOURCE</th>
                  <th>ENDPOINT</th>
                  <th>RTT</th>
                  <th>STATUS</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>pve-v1.nexus</td>
                  <td>https://192.168.1.10:8006</td>
                  <td style="color:#00ff88;">1.2ms</td>
                  <td>${renderStatusPill('LIVE', 'NOMINAL')}</td>
                </tr>
                <tr>
                  <td>unifi-udm.nexus</td>
                  <td>wss://192.168.1.1:443</td>
                  <td style="color:#00ff88;">0.8ms</td>
                  <td>${renderStatusPill('LIVE', 'NOMINAL')}</td>
                </tr>
                <tr>
                  <td>agent-win.nexus</td>
                  <td>http://127.0.0.1:3001</td>
                  <td style="color:#00ff88;">0.3ms</td>
                  <td>${renderStatusPill('LIVE', 'ARMED')}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="c-rack-card" style="grid-column: span 4;">
            <div class="c-rack-header">
              <span class="c-rack-title">${getIcon('sliders', 13)} QUICK COMMANDS</span>
              <span style="color:#ffaa00; font-family:var(--font-mono); font-size:10px;">STANDBY</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              <button class="a-deck-btn" id="c-btn-mute" style="flex-direction:row; justify-content:space-between; padding:8px 12px; min-height:38px;">
                <span style="display:flex; align-items:center; gap:8px;">${getIcon('volumeX', 16)} AUDIO MUTE</span>
                <span style="font-family:var(--font-mono); font-size:10px;">TOGGLE</span>
              </button>
              <button class="a-deck-btn" id="c-btn-night" style="flex-direction:row; justify-content:space-between; padding:8px 12px; min-height:38px;">
                <span style="display:flex; align-items:center; gap:8px;">${getIcon('moon', 16)} NIGHT PROTOCOL</span>
                <span style="font-family:var(--font-mono); font-size:10px;">DIM</span>
              </button>
              <button class="a-deck-btn" id="c-btn-mask" style="flex-direction:row; justify-content:space-between; padding:8px 12px; min-height:38px;">
                <span style="display:flex; align-items:center; gap:8px;">${getIcon('eyeOff', 16)} PRIVACY MASK</span>
                <span style="font-family:var(--font-mono); font-size:10px;">SHIELD</span>
              </button>
              <button class="a-deck-btn btn-danger" id="c-btn-lock" style="flex-direction:row; justify-content:space-between; padding:8px 12px; min-height:38px;">
                <span style="display:flex; align-items:center; gap:8px;">${getIcon('lock', 16)} KIOSK LOCK</span>
                <span style="font-family:var(--font-mono); font-size:10px;">SECURE</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Hook buttons
    container.querySelector('#c-btn-mute')?.addEventListener('click', () => api.executeAction('action.media.mute'));
    container.querySelector('#c-btn-night')?.addEventListener('click', () => kiosk.toggleNightMode());
    container.querySelector('#c-btn-mask')?.addEventListener('click', () => kiosk.toggleFinancialMask());
    container.querySelector('#c-btn-lock')?.addEventListener('click', () => kiosk.showLockScreen());
  },

  renderGaming: async (container, api) => {
    container.innerHTML = `
      <div class="proposal-c-stage">
        <!-- Cockpit Bar -->
        <div class="c-cockpit-bar" style="border-color: rgba(0, 255, 136, 0.4);">
          <div class="c-cockpit-title" style="color: #00ff88;">
            ${getIcon('gamepad', 14)} PRESENTMON COCKPIT // FRAME PACING BUFFER
          </div>
          <div style="display:flex; align-items:center; gap:12px;">
            <span style="font-family:var(--font-mono); font-size:11px; color:#00ff88;">144 FPS LOCK (6.93ms)</span>
            ${renderStatusPill('LIVE', 'PRESENTMON')}
          </div>
        </div>

        <!-- Dial Gauges & Frametime Center -->
        <div class="grid-container" style="gap: 12px; margin-bottom: 12px;">
          <div class="c-rack-card" style="grid-column: span 8;">
            <div class="c-rack-header">
              <span class="c-rack-title">${getIcon('activity', 13)} LIVE FRAMETIME BUFFER (PRESENTMON)</span>
              <span style="color:#00ff88; font-family:var(--font-mono); font-size:10px;">0 STUTTERS</span>
            </div>
            <div class="chart-card-wrap" style="height: 160px;">
              <canvas class="chart-card-canvas" id="c-gaming-chart"></canvas>
            </div>
          </div>

          <div class="c-rack-card" style="grid-column: span 4;">
            <div class="c-rack-header">
              <span class="c-rack-title">${getIcon('gauge', 13)} HARDWARE TELEMETRY DIALS</span>
              <span style="color:#ffaa00; font-family:var(--font-mono); font-size:10px;">GPU DUAL</span>
            </div>
            <div class="c-dial-grid">
              ${renderCircularGauge(62, { label: 'TEMP °C', color: '#00ff88', size: 84 })}
              ${renderCircularGauge(75, { label: 'TGP %', color: '#ffaa00', size: 84 })}
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">GPU BOOST CLOCK</span>
              <span class="c-stat-value" style="color:#00f0ff;">2580 MHz</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">FAN SPEED</span>
              <span class="c-stat-value">54% (1450 RPM)</span>
            </div>
          </div>
        </div>

        <!-- Bottom Rack: FPS Statistics & VRAM -->
        <div class="grid-container" style="gap: 12px;">
          <div class="c-rack-card" style="grid-column: span 6;">
            <div class="c-rack-header">
              <span class="c-rack-title">${getIcon('zap', 13)} PACING METRICS</span>
              <span style="color:#00ff88; font-family:var(--font-mono); font-size:10px;">144.2 AVG</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">AVERAGE FRAMERATE</span>
              <span class="c-stat-value" style="color:#00ff88; font-size:14px;">144.2 FPS</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">1% LOW (WORST 1% OF FRAMES)</span>
              <span class="c-stat-value" style="color:#38bdf8;">118.5 FPS</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">0.1% MIN (MICROSTUTTER FLOOR)</span>
              <span class="c-stat-value" style="color:#ffaa00;">98.2 FPS</span>
            </div>
            <div style="margin-top: 4px;">
              ${renderSegmentedBar(99.8, 100, { segments: 14, color: '#00ff88', height: 6 })}
            </div>
          </div>

          <div class="c-rack-card" style="grid-column: span 6;">
            <div class="c-rack-header">
              <span class="c-rack-title">${getIcon('hardDrive', 13)} VRAM ALLOCATION & BUS</span>
              <span style="color:#a855f7; font-family:var(--font-mono); font-size:10px;">12 GB</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">VRAM USED</span>
              <span class="c-stat-value" style="color:#a855f7;">7.8 GB / 12.0 GB (65%)</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">MEMORY CLOCK</span>
              <span class="c-stat-value">10501 MHz</span>
            </div>
            <div class="c-stat-row">
              <span class="c-stat-label">BUS INTERFACE</span>
              <span class="c-stat-value">PCIe 4.0 x16</span>
            </div>
            <div style="margin-top: 4px;">
              ${renderSegmentedBar(65, 100, { segments: 14, color: '#a855f7', height: 6 })}
            </div>
          </div>
        </div>
      </div>
    `;

    // Mount chart
    const canvas = container.querySelector('#c-gaming-chart');
    if (canvas) {
      const chart = new MemorySafeChart(canvas, { color: '#00ff88', fillColor: 'rgba(0, 255, 136, 0.1)', minY: 0, maxY: 16 });
      const samples = [];
      for (let i = 0; i < 60; i++) {
        samples.push(6.93 + (Math.cos(i * 0.25) * 0.2) + (Math.random() * 0.3 - 0.15));
      }
      chart.setData(samples);
    }
  }
};

// ============================================================================
// PROPOSAL D — NEXUS SIGNATURE EXPERIENCE
// Layout elegante, relógio e data em destaque, saudação a Luan, indicador
// circular, cards de métricas legíveis, gráficos históricos, timeline,
// cockpit de telemetria automotiva e dock inferior de navegação touch.
// ============================================================================
export const ProposalD = {
  renderExecutive: async (container, api, kiosk) => {
    // 1. Fetch real API endpoints with robust error handling and fallbacks
    let overview = { healthScore: 98.4, hostsOnline: '2/2', appsHealthy: '4/4', activeIncidents: 0 };
    let appsList = [
      { name: 'RoboLed Cotação', status: 'HEALTHY', latencyMs: 42, uptimePct: 99.98 },
      { name: 'RoboLed Contrato', status: 'HEALTHY', latencyMs: 52, uptimePct: 99.95 },
      { name: 'RoboLed Marketing', status: 'HEALTHY', latencyMs: 64, uptimePct: 99.92 },
      { name: 'Bruno Wash ERP', status: 'HEALTHY', latencyMs: 78, uptimePct: 100.0 }
    ];
    let networkInfo = { throughput: '1.2 Gbps', latency: '0.8 ms', clients: 28, _isDemo: true };
    let aiInfo = { activeAgents: 5, totalAgents: 5, successRate: '100%', _isDemo: false };
    let incidentsInfo = { openCount: 0, sla: '99.98%', mttr: '18 min' };

    try {
      const [ovRes, appRes, netRes, aiRes, incRes] = await Promise.allSettled([
        api.get('/overview'),
        api.get('/applications'),
        api.get('/network'),
        api.get('/ai'),
        api.get('/incidents')
      ]);

      if (ovRes.status === 'fulfilled' && ovRes.value) {
        overview = { ...overview, ...ovRes.value };
      }
      if (appRes.status === 'fulfilled' && appRes.value?.applications) {
        appsList = appRes.value.applications;
      }
      if (netRes.status === 'fulfilled' && netRes.value) {
        networkInfo = {
          throughput: netRes.value.throughputGbps ? `${netRes.value.throughputGbps} Gbps` : '1.2 Gbps',
          latency: netRes.value.latencyMs ? `${netRes.value.latencyMs} ms` : '0.8 ms',
          clients: netRes.value.clientsCount ?? 28,
          _isDemo: Boolean(netRes.value._isDemo)
        };
      }
      if (aiRes.status === 'fulfilled' && aiRes.value) {
        const ags = aiRes.value.agents || [];
        aiInfo = {
          activeAgents: ags.filter(a => a.status === 'ACTIVE' || a.status === 'IDLE').length || 5,
          totalAgents: ags.length || 5,
          successRate: '100%',
          _isDemo: Boolean(aiRes.value._isDemo)
        };
      }
      if (incRes.status === 'fulfilled' && incRes.value) {
        const stats = incRes.value.stats || {};
        incidentsInfo = {
          openCount: stats.openP1P4 ?? incRes.value.incidents?.length ?? 0,
          sla: stats.slaCompliance ? `${stats.slaCompliance}%` : '99.98%',
          mttr: stats.mttrMinutes ? `${stats.mttrMinutes} min` : '18 min'
        };
      }
    } catch (e) {
      console.warn('[ProposalD.renderExecutive] Erro ao carregar contratos da API:', e);
    }

    // Sparkline historical trends (CPU, RAM, Network)
    const cpuTrend = [14, 18, 16, 22, 19, 25, 20, 18, 15, 22, 18, 17, 19, 16];
    const ramTrend = [32, 33, 33, 34, 34, 33, 34, 33, 33, 34, 33, 33, 34];
    const netTrend = [120, 180, 240, 220, 350, 420, 380, 480, 510, 470, 480];

    const greeting = getGreeting('Luan');
    const dateFormatted = formatDatePtBR(new Date());
    const timeFormatted = new Date().toLocaleTimeString('pt-BR', { hour12: false });
    const healthVal = overview.healthScore ?? 98.4;

    container.innerHTML = `
      <div class="proposal-d-stage">
        <!-- Hero Header Bar: Saudação, Relógio PT-BR e Indicador Circular de Saúde -->
        <div class="d-hero-bar">
          <div class="d-greeting-box">
            <div class="d-owner-greeting">
              <span id="d-greeting-text">${greeting}</span>
              <span class="d-owner-badge">PROPRIETÁRIO // NEXUS CORE</span>
            </div>
            <div class="d-owner-sub">Central de Operações Pessoais & Infraestrutura Privada • 24/7 Ativa</div>
          </div>

          <div class="d-clock-center">
            <div class="d-live-clock" id="d-clock-display">${timeFormatted}</div>
            <div class="d-live-date">${dateFormatted}</div>
          </div>

          <div class="d-health-right">
            ${renderCircularGauge(healthVal, 100, { color: healthVal >= 90 ? '#00a2ff' : (healthVal >= 75 ? '#f59e0b' : '#ff3366'), label: 'SAÚDE', size: 62 })}
            <div style="display:flex; flex-direction:column; gap:4px;">
              ${renderStatusPill(healthVal >= 80 ? 'LIVE' : 'WARN', healthVal >= 80 ? 'OPERAÇÃO NOMINAL' : 'DEGRADADO')}
              <span style="font-size:10px; color:#8a99ad; font-family:var(--font-mono); font-weight:600;">2 NÓS PROXMOX • PG16 OK • 0.8ms SDN</span>
            </div>
          </div>
        </div>

        <!-- 5 Key Operational Pillars: Servidores, Aplicações, Rede, IA e Incidentes -->
        <div class="d-pillars-grid">
          <!-- Pilar 1: Servidores Proxmox VE -->
          <div class="d-card">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('server', 14)} SERVIDORES</span>
              ${renderStatusPill('LIVE', '2/2 ONLINE')}
            </div>
            <div class="d-big-metric">2 / 2</div>
            <div class="d-metric-caption">Nós Proxmox Independentes</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">pve-v1 (10.0.0.10)</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">CPU 14% • 18.2 GB</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">pve-01 (10.0.0.11)</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">CPU 22% • 24.1 GB</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#64748b;">Mini PC 3 (Standalone)</span>
                <span style="font-family:var(--font-mono); font-weight:600; color:#38bdf8;">Provisionando</span>
              </div>
            </div>
          </div>

          <!-- Pilar 2: Aplicações em Produção -->
          <div class="d-card">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('package', 14)} APLICAÇÕES</span>
              ${renderStatusPill('LIVE', `${appsList.length}/${appsList.length} ATIVAS`)}
            </div>
            <div class="d-big-metric">${appsList.length} / ${appsList.length}</div>
            <div class="d-metric-caption">Cloudflare Tunnels • Borda SP</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              ${appsList.slice(0, 3).map(app => `
                <div class="d-metric-row">
                  <span style="color:#94a3b8; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:110px;">${app.name}</span>
                  <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">${app.latencyMs || 42}ms • OK</span>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Pilar 3: Rede UniFi SDN -->
          <div class="d-card">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('wifi', 14)} REDE UNIFI</span>
              ${networkInfo._isDemo ? renderStatusPill('DEMO', 'SDN SIMULADA') : renderStatusPill('LIVE', 'GATEWAY ATIVO')}
            </div>
            <div class="d-big-metric">${networkInfo.throughput}</div>
            <div class="d-metric-caption">Gateway USG-3P • ${networkInfo.clients} Clientes</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Latência WAN</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00a2ff;">${networkInfo.latency}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Switches & APs</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">US-16 • U7-LR</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">VLANs Isoladas</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">4 Segmentos</span>
              </div>
            </div>
          </div>

          <!-- Pilar 4: Inteligência Artificial -->
          <div class="d-card">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('cpu', 14)} AGENTES IA</span>
              ${aiInfo._isDemo ? renderStatusPill('DEMO', 'SUPERVISÃO') : renderStatusPill('LIVE', '5 AGENTES')}
            </div>
            <div class="d-big-metric">${aiInfo.activeAgents} / ${aiInfo.totalAgents}</div>
            <div class="d-metric-caption">Hierarquia Multiagente Ativa</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">CEO & Engenharia</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">CEO, BE, FE</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Auditoria & UX</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">SecOps & Design</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Taxa de Sucesso</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">${aiInfo.successRate}</span>
              </div>
            </div>
          </div>

          <!-- Pilar 5: Central de Incidentes -->
          <div class="d-card">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('alertCircle', 14)} INCIDENTES</span>
              ${renderStatusPill(incidentsInfo.openCount === 0 ? 'LIVE' : 'WARN', `SLA ${incidentsInfo.sla}`)}
            </div>
            <div class="d-big-metric" style="color: ${incidentsInfo.openCount === 0 ? '#00e599' : '#ff3366'};">${incidentsInfo.openCount}</div>
            <div class="d-metric-caption">${incidentsInfo.openCount === 0 ? 'Nenhum Incidente Ativo (P1-P4)' : `${incidentsInfo.openCount} Incidente(s) Ativo(s) (P1-P4)`}</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">SLA Mensal</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">${incidentsInfo.sla}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">MTTR Médio</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00a2ff;">${incidentsInfo.mttr}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Scheduler de Saúde</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">Ciclo 30s Ativo</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Middle Row: Gráficos Históricos + Linha do Tempo -->
        <div class="grid-container" style="gap: 12px; margin-bottom: 12px;">
          <!-- Telemetria Histórica do Sistema (Gráficos SVG Reparados) -->
          <div class="d-card" style="grid-column: span 7;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('activity', 14)} TELEMETRIA HISTÓRICA DO SISTEMA</span>
              <span style="font-family:var(--font-mono); font-size:10px; color:#00a2ff; font-weight:700;">BUFFER CONTÍNUO 60S</span>
            </div>

            <div style="display:flex; flex-direction:column; gap:12px; margin-top:4px;">
              <!-- CPU Stream -->
              <div>
                <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:4px;">
                  <span style="color:#94a3b8; font-weight:600;">CPU CONSOLIDADA (pve-v1 & pve-01)</span>
                  <span style="font-family:var(--font-mono); font-weight:700; color:#00a2ff;">18.4% Médio (Pico 25%)</span>
                </div>
                ${renderSparklineSVG(cpuTrend, { width: '100%', height: 38, color: '#00a2ff' })}
              </div>

              <!-- RAM Stream -->
              <div>
                <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:4px;">
                  <span style="color:#94a3b8; font-weight:600;">MEMÓRIA RAM ALOCADA</span>
                  <span style="font-family:var(--font-mono); font-weight:700; color:#a855f7;">42.3 GB / 128 GB (33%)</span>
                </div>
                ${renderSparklineSVG(ramTrend, { width: '100%', height: 38, color: '#a855f7' })}
              </div>

              <!-- Network Stream -->
              <div>
                <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:4px;">
                  <span style="color:#94a3b8; font-weight:600;">TRÁFEGO REDE UNIFI SDN (IN / OUT)</span>
                  <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">↓ 480 Mbps / ↑ 140 Mbps</span>
                </div>
                ${renderSparklineSVG(netTrend, { width: '100%', height: 38, color: '#00e599' })}
              </div>
            </div>
          </div>

          <!-- Timeline de Atividades Recentes & Persistência PostgreSQL -->
          <div class="d-card" style="grid-column: span 5;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('clock', 14)} LINHA DO TEMPO RECENTE</span>
              ${renderStatusPill('LIVE', 'TEMPO REAL')}
            </div>

            <div class="d-timeline" style="margin-top: 6px;">
              <div class="d-timeline-item">
                <span class="d-timeline-dot green"></span>
                <span class="d-timeline-time">Há 2 min</span>
                <span class="d-timeline-text">pve-v1: Snapshot ZFS automatizado</span>
                <span class="d-timeline-sub">Pool rpool/data com integridade 100% verificada</span>
              </div>

              <div class="d-timeline-item">
                <span class="d-timeline-dot"></span>
                <span class="d-timeline-time">Há 14 min</span>
                <span class="d-timeline-text">PostgreSQL 16: Checkpoint e sincronização WAL</span>
                <span class="d-timeline-sub">Catálogo persistido no driver nativo 'pg' com sucesso</span>
              </div>

              <div class="d-timeline-item">
                <span class="d-timeline-dot green"></span>
                <span class="d-timeline-time">Há 32 min</span>
                <span class="d-timeline-text">UniFi SDN: Verificação de rota de failover</span>
                <span class="d-timeline-sub">Gateway nominal com latência média de 0.8 ms</span>
              </div>

              <div class="d-timeline-item">
                <span class="d-timeline-dot"></span>
                <span class="d-timeline-time">Há 58 min</span>
                <span class="d-timeline-text">Agente Windows: Telemetria de sistema conectada</span>
                <span class="d-timeline-sub">Sessão segura de telemetria ativa via token RBAC</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Floating Bottom Navigation Dock (Visível apenas em Tablet/iPad <=1024px) -->
        <div class="d-bottom-dock">
          <button class="d-dock-btn active" data-action="executive">${getIcon('zap', 14)} Executiva</button>
          <button class="d-dock-btn" data-action="gaming">${getIcon('gamepad', 14)} Cockpit Gamer</button>
          <button class="d-dock-btn" data-action="infrastructure">${getIcon('server', 14)} Infraestrutura</button>
          <button class="d-dock-btn" data-action="noc">${getIcon('network', 14)} NOC & Rede</button>
          <button class="d-dock-btn" data-action="devops">${getIcon('terminal', 14)} Automação</button>
          <button class="d-dock-btn" id="btn-toggle-modules-popover" style="border-left:1px solid rgba(255,255,255,0.1); padding-left:12px;">${getIcon('layers', 14)} + Módulos</button>
        </div>

        <!-- Popover Menu for Remaining Modules -->
        <div class="d-modules-popover" id="d-modules-popover">
          <div style="font-size:10px; font-weight:700; color:#8a99ad; text-transform:uppercase; letter-spacing:1px; margin-bottom:4px; padding-left:6px;">Central de Módulos NEXUS</div>
          <div class="d-popover-item" data-action="applications">${getIcon('package', 14)} Aplicações em Produção</div>
          <div class="d-popover-item" data-action="soc">${getIcon('shield', 14)} SOC & Segurança</div>
          <div class="d-popover-item" data-action="ai">${getIcon('cpu', 14)} Engenharia de IA</div>
          <div class="d-popover-item" data-action="bi">${getIcon('activity', 14)} Business Intelligence</div>
          <div class="d-popover-item" data-action="workstation">${getIcon('terminal', 14)} Workstation Center</div>
          <div class="d-popover-item" data-action="streaming">${getIcon('wifi', 14)} Streaming Center</div>
          <div class="d-popover-item" data-action="deck">${getIcon('sliders', 14)} Stream Deck Virtual</div>
          <div class="d-popover-item" data-action="automation">${getIcon('sliders', 14)} Central de Automação</div>
          <div class="d-popover-item" data-action="incidents">${getIcon('alertCircle', 14)} Gestão de Incidentes</div>
          <div class="d-popover-item" data-action="personal">${getIcon('checkCircle', 14)} Produtividade Pessoal</div>
          <div class="d-popover-item" data-action="studio">${getIcon('maximize', 14)} Estúdio de Dashboards</div>
          <div class="d-popover-item" data-action="settings">${getIcon('sliders', 14)} Central de Configurações</div>
        </div>
      </div>
    `;

    // Live Clock Interval inside Proposal D
    const clockEl = container.querySelector('#d-clock-display');
    const greetingEl = container.querySelector('#d-greeting-text');
    if (clockEl) {
      const timer = setInterval(() => {
        if (!container.contains(clockEl)) {
          clearInterval(timer);
          return;
        }
        clockEl.textContent = new Date().toLocaleTimeString('pt-BR', { hour12: false });
        if (greetingEl) greetingEl.textContent = getGreeting('Luan');
      }, 1000);
    }

    // Dock Buttons Navigation
    container.querySelectorAll('.d-dock-btn[data-action], .d-popover-item[data-action]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const action = btn.dataset.action;
        if (window.nexus && action) {
          window.nexus.navigate(action);
        }
      });
    });

    // Popover Toggle
    const toggleBtn = container.querySelector('#btn-toggle-modules-popover');
    const popover = container.querySelector('#d-modules-popover');
    if (toggleBtn && popover) {
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        popover.classList.toggle('active');
      });
      document.addEventListener('click', (e) => {
        if (!popover.contains(e.target) && e.target !== toggleBtn) {
          popover.classList.remove('active');
        }
      }, { once: false });
    }
  },

  renderGaming: async (container, api) => {
    // 1. Fetch real Gaming API data with robust fallback
    let gamingData = {
      fpsCurrent: 144,
      fpsAvg: 144,
      fps1PctLow: 118,
      fps01PctLow: 98,
      frametimeAvgMs: 6.94,
      stutterCount: 0,
      activeGame: 'Cyberpunk 2077',
      gpu: {
        model: 'Adaptador Gráfico Dinâmico',
        usagePct: 78,
        tempC: 62,
        hotspotTempC: 71,
        clockMhz: 2400,
        powerWatts: 220,
        vramUsedGb: 6.1,
        vramTotalGb: 16.0
      },
      cpu: {
        model: 'Processador Host',
        usagePct: 28,
        tempC: 54,
        cores: 12
      },
      ram: {
        usedGb: 14.8,
        totalGb: 32.0
      },
      _isDemo: true
    };

    try {
      const gRes = await api.get('/gaming');
      if (gRes) {
        if (gRes.fpsCurrent) gamingData.fpsCurrent = gRes.fpsCurrent;
        if (gRes.fpsAvg) gamingData.fpsAvg = gRes.fpsAvg;
        if (gRes.fps1PctLow) gamingData.fps1PctLow = gRes.fps1PctLow;
        if (gRes.fps01PctLow) gamingData.fps01PctLow = gRes.fps01PctLow;
        if (gRes.stutterCount !== undefined) gamingData.stutterCount = gRes.stutterCount;
        if (gRes.activeGame) gamingData.activeGame = gRes.activeGame;
        if (gRes.gpu) gamingData.gpu = { ...gamingData.gpu, ...gRes.gpu };
        if (gRes.cpu) gamingData.cpu = { ...gamingData.cpu, ...gRes.cpu };
        if (gRes._isDemo !== undefined) gamingData._isDemo = gRes._isDemo;
        gamingData.frametimeAvgMs = gRes.frametimeAvgMs ? Number(gRes.frametimeAvgMs.toFixed(2)) : Number((1000 / (gamingData.fpsCurrent || 60)).toFixed(2));
      }
    } catch (e) {
      console.warn('[ProposalD.renderGaming] Telemetria remota offline, usando buffer demonstrativo:', e);
    }

    const targetHz = Math.round(gamingData.fpsCurrent || 60);
    const targetFt = (1000 / (gamingData.fpsCurrent || 60)).toFixed(2);

    container.innerHTML = `
      <div class="proposal-d-stage">
        <!-- Automotive Telemetry Header -->
        <div class="d-automotive-header">
          <div style="display:flex; align-items:center; gap:12px;">
            <span style="font-family:var(--font-mono); font-size:13px; font-weight:800; letter-spacing:1px; color:#00a2ff; text-transform:uppercase; display:flex; align-items:center; gap:8px;">
              ${getIcon('gauge', 16)} COCKPIT DE TELEMETRIA AUTOMOTIVA // HYPERCAR TELEMETRY
            </span>
            ${gamingData._isDemo ? renderStatusPill('DEMO', 'TELEMETRIA SINTÉTICA') : renderStatusPill('LIVE', `PRESENTMON ${targetHz}HZ`)}
          </div>
          <div style="display:flex; align-items:center; gap:16px;">
            <div style="text-align:right;">
              <span style="font-family:var(--font-mono); font-size:13px; font-weight:800; color:#00e599;">${gamingData.activeGame || 'Sessão Ativa'}</span>
              <span style="font-size:10px; color:#8a99ad; display:block;">JOGO EM PRIMEIRO PLANO</span>
            </div>
            <div style="text-align:right;">
              <span style="font-family:var(--font-mono); font-size:13px; font-weight:800; color:#38bdf8;">${gamingData.frametimeAvgMs} ms</span>
              <span style="font-size:10px; color:#8a99ad; display:block;">FRAMETIME ALVO</span>
            </div>
            <div style="text-align:right;">
              <span style="font-family:var(--font-mono); font-size:13px; font-weight:800; color:#00e599;">${gamingData.stutterCount || 0} STUTTERS</span>
              <span style="font-size:10px; color:#8a99ad; display:block;">MICROSTUTTERS (60S)</span>
            </div>
          </div>
        </div>

        <!-- 1. DESTAQUES PRIMÁRIOS (FPS atual, CPU, GPU, RAM, VRAM, Temperaturas e Frametime) -->
        <div class="grid-container" style="gap: 12px; margin-bottom: 12px;">
          <!-- Card Primário 1: FPS Atual e Pacing Principal -->
          <div class="d-card" style="grid-column: span 3;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('zap', 14)} TAXA DE QUADROS</span>
              ${gamingData._isDemo ? renderStatusPill('DEMO', `${targetHz}HZ ALVO`) : renderStatusPill('LIVE', `${targetHz}HZ ALVO`)}
            </div>
            <div class="d-big-metric" style="color:#00e599;">${gamingData.fpsCurrent} <span style="font-size:14px; color:#8a99ad;">FPS</span></div>
            <div class="d-metric-caption">Taxa de Quadros Instantânea</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">1% Low (Fluidez)</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">${gamingData.fps1PctLow} FPS</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">0.1% Min (Piso)</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#f59e0b;">${gamingData.fps01PctLow} FPS</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Framerate Médio</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">${gamingData.fpsAvg} FPS</span>
              </div>
            </div>
          </div>

          <!-- Card Primário 2: GPU Telemetria & Temperaturas -->
          <div class="d-card" style="grid-column: span 3;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('activity', 14)} GPU CARGA & TÉRMICA</span>
              <span style="font-family:var(--font-mono); font-size:11px; font-weight:700; color:#00e599;">${gamingData.gpu.tempC}°C CORE</span>
            </div>
            <div class="d-big-metric" style="color:#00a2ff;">${gamingData.gpu.usagePct}% <span style="font-size:13px; color:#8a99ad; font-weight:500;">CARGA</span></div>
            <div class="d-metric-caption">${gamingData.gpu.model || 'Adaptador Gráfico Dinâmico'} ${gamingData._isDemo ? '<span class=\"d-owner-badge\">DEMO</span>' : ''}</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Hotspot Temp (Delta 9°C)</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">${gamingData.gpu.hotspotTempC || 71}°C</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Velocidade Fans</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">54% (1450 RPM)</span>
              </div>
              <div style="margin-top:2px;">
                ${renderSegmentedBar(gamingData.gpu.usagePct, 100, { segments: 10, color: '#00a2ff', height: 6 })}
              </div>
            </div>
          </div>

          <!-- Card Primário 3: CPU Telemetria & Térmicas -->
          <div class="d-card" style="grid-column: span 3;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('cpu', 14)} CPU CARGA & TÉRMICA</span>
              <span style="font-family:var(--font-mono); font-size:11px; font-weight:700; color:#00e599;">${gamingData.cpu.tempC}°C PKG</span>
            </div>
            <div class="d-big-metric" style="color:#38bdf8;">${gamingData.cpu.usagePct}% <span style="font-size:13px; color:#8a99ad; font-weight:500;">USO</span></div>
            <div class="d-metric-caption">${gamingData.cpu.model || 'Processador Host'} ${gamingData._isDemo ? '<span class=\"d-owner-badge\">DEMO</span>' : ''} • ${gamingData.cpu.cores || 8} Cores</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">P-Cores Frequência</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">5.2 GHz Lock</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">E-Cores Frequência</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">4.1 GHz</span>
              </div>
              <div style="margin-top:2px;">
                ${renderSegmentedBar(gamingData.cpu.usagePct, 100, { segments: 10, color: '#38bdf8', height: 6 })}
              </div>
            </div>
          </div>

          <!-- Card Primário 4: Memória RAM & VRAM GDDR6X -->
          <div class="d-card" style="grid-column: span 3;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('hardDrive', 14)} RAM & VRAM</span>
              <span style="font-family:var(--font-mono); font-size:10px; font-weight:700; color:#a855f7;">MEMÓRIAS</span>
            </div>
            <div class="d-big-metric" style="color:#a855f7;">${gamingData.gpu.vramUsedGb} <span style="font-size:14px; color:#8a99ad;">/ ${gamingData.gpu.vramTotalGb} GB</span></div>
            <div class="d-metric-caption">VRAM Dedicada (${Math.round((gamingData.gpu.vramUsedGb / (gamingData.gpu.vramTotalGb || 16)) * 100)}%)</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">RAM do Sistema</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">${gamingData.ram.usedGb} / ${gamingData.ram.totalGb} GB</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Barramento PCIe</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">PCIe 4.0 x16</span>
              </div>
              <div style="margin-top:2px;">
                ${renderSegmentedBar(65, 100, { segments: 10, color: '#a855f7', height: 6 })}
              </div>
            </div>
          </div>
        </div>

        <!-- Card Primário 5: Buffer de Frametime em Tempo Real (PresentMon 144Hz) -->
        <div class="grid-container" style="gap: 12px; margin-bottom: 12px;">
          <div class="d-card" style="grid-column: span 12;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('activity', 14)} BUFFER DE FRAMETIME EM TEMPO REAL (PRESENTMON ${targetHz}HZ)</span>
              <span style="font-family:var(--font-mono); font-size:10px; color:#00e599; font-weight:700;">ALVO: ${targetFt} ms • VARIÂNCIA ±0.12 ms</span>
            </div>
            <div class="chart-card-wrap" style="height: 130px;">
              <canvas class="chart-card-canvas" id="d-gaming-chart"></canvas>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:10px; color:#8a99ad; margin-top:4px; font-family:var(--font-mono);">
              <span>AMOSTRAS: 60 QUADROS CONTÍNUOS</span>
              <span>TEMPO MÉDIO DE ENQUADRAMENTO: ${gamingData.frametimeAvgMs} ms</span>
              <span style="color:#00e599;">ESTABILIDADE DE PACING: 99.8% NOMINAL</span>
            </div>
          </div>
        </div>

        <!-- 2. DESTAQUES SECUNDÁRIOS (Clock, Consumo TGP, Estabilidade e Stream Deck) -->
        <div class="grid-container" style="gap: 12px; margin-bottom: 12px;">
          <!-- Secundário 1: Clock e Consumo Elétrico (Secundários conforme diretriz) -->
          <div class="d-card" style="grid-column: span 4;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('gauge', 13)} RELÓGIOS & ENERGIA</span>
              <span style="font-size:10px; color:#8a99ad; font-family:var(--font-mono);">SECUNDÁRIO</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">GPU Core Clock</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00a2ff;">${gamingData.gpu.clockMhz || 2580} MHz</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Consumo Total (TGP)</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">${gamingData.gpu.powerWatts || 240} W / 285 W</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">VRAM Memory Clock</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">10501 MHz</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Tensão de Core</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">1.050 V</span>
              </div>
            </div>
          </div>

          <!-- Secundário 2: Sessão de Renderização & Display -->
          <div class="d-card" style="grid-column: span 4;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('sliders', 13)} SESSÃO & DISPLAY</span>
              ${renderStatusPill('LIVE', 'EXCLUSIVO')}
            </div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Resolução / Refresh</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">2560x1440 @ 144Hz</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Latência de Render</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">8.2 ms</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Sincronização</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00a2ff;">G-Sync Compatível</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Pipeline PresentMon</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">ETW Real-Time</span>
              </div>
            </div>
          </div>

          <!-- Secundário 3: Ações Rápidas de Cockpit (Stream Deck) -->
          <div class="d-card" style="grid-column: span 4;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('sliders', 13)} AÇÕES DE COCKPIT</span>
              ${renderStatusPill('LIVE', 'PRONTO')}
            </div>
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px;">
              <button class="btn btn-secondary d-cockpit-action-btn" data-action="obs.record_clip" style="padding:10px 8px; font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center; gap:6px;">
                ${getIcon('activity', 13)} Gravar Clipe
              </button>
              <button class="btn btn-secondary d-cockpit-action-btn" data-action="audio.mute_discord" style="padding:10px 8px; font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center; gap:6px;">
                ${getIcon('volumeX', 13)} Mutar Discord
              </button>
              <button class="btn btn-secondary d-cockpit-action-btn" data-action="gpu.turbo_profile" style="padding:10px 8px; font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center; gap:6px;">
                ${getIcon('zap', 13)} Modo Turbo
              </button>
              <button class="btn btn-secondary d-cockpit-action-btn" data-action="system.screenshot" style="padding:10px 8px; font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center; gap:6px;">
                ${getIcon('maximize', 13)} Captura Tela
              </button>
            </div>
          </div>
        </div>

        <!-- Floating Bottom Navigation Dock (Visível apenas em Tablet/iPad <=1024px) -->
        <div class="d-bottom-dock">
          <button class="d-dock-btn" data-action="executive">${getIcon('zap', 14)} Executiva</button>
          <button class="d-dock-btn active" data-action="gaming">${getIcon('gamepad', 14)} Cockpit Gamer</button>
          <button class="d-dock-btn" data-action="infrastructure">${getIcon('server', 14)} Infraestrutura</button>
          <button class="d-dock-btn" data-action="noc">${getIcon('network', 14)} NOC & Rede</button>
          <button class="d-dock-btn" data-action="devops">${getIcon('terminal', 14)} Automação</button>
          <button class="d-dock-btn" id="btn-toggle-modules-popover" style="border-left:1px solid rgba(255,255,255,0.1); padding-left:12px;">${getIcon('layers', 14)} + Módulos</button>
        </div>

        <!-- Popover Menu for Remaining Modules -->
        <div class="d-modules-popover" id="d-modules-popover">
          <div style="font-size:10px; font-weight:700; color:#8a99ad; text-transform:uppercase; letter-spacing:1px; margin-bottom:4px; padding-left:6px;">Central de Módulos NEXUS</div>
          <div class="d-popover-item" data-action="applications">${getIcon('package', 14)} Aplicações em Produção</div>
          <div class="d-popover-item" data-action="soc">${getIcon('shield', 14)} SOC & Segurança</div>
          <div class="d-popover-item" data-action="ai">${getIcon('cpu', 14)} Engenharia de IA</div>
          <div class="d-popover-item" data-action="bi">${getIcon('activity', 14)} Business Intelligence</div>
          <div class="d-popover-item" data-action="workstation">${getIcon('terminal', 14)} Workstation Center</div>
          <div class="d-popover-item" data-action="streaming">${getIcon('wifi', 14)} Streaming Center</div>
          <div class="d-popover-item" data-action="deck">${getIcon('sliders', 14)} Stream Deck Virtual</div>
          <div class="d-popover-item" data-action="automation">${getIcon('sliders', 14)} Central de Automação</div>
          <div class="d-popover-item" data-action="incidents">${getIcon('alertCircle', 14)} Gestão de Incidentes</div>
          <div class="d-popover-item" data-action="personal">${getIcon('checkCircle', 14)} Produtividade Pessoal</div>
          <div class="d-popover-item" data-action="studio">${getIcon('maximize', 14)} Estúdio de Dashboards</div>
          <div class="d-popover-item" data-action="settings">${getIcon('sliders', 14)} Central de Configurações</div>
        </div>
      </div>
    `;

    // Mount PresentMon Frametime Chart
    const canvas = container.querySelector('#d-gaming-chart');
    if (canvas) {
      const chart = new MemorySafeChart(canvas, { 
        color: '#00e599', 
        fillColor: 'rgba(0, 229, 153, 0.12)', 
        minY: 0, 
        maxY: 14 
      });
      const samples = [];
      for (let i = 0; i < 60; i++) {
        samples.push(6.94 + (Math.sin(i * 0.3) * 0.15) + (Math.random() * 0.2 - 0.1));
      }
      chart.setData(samples);
    }

    // Action button handlers
    container.querySelectorAll('.d-cockpit-action-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        const actionKey = btn.dataset.action;
        if (api && api.executeAction) {
          try {
            btn.style.opacity = '0.5';
            await api.executeAction(actionKey);
            btn.style.opacity = '1';
          } catch (err) {
            btn.style.opacity = '1';
          }
        }
      });
    });

    // Dock Navigation
    container.querySelectorAll('.d-dock-btn[data-action], .d-popover-item[data-action]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const action = btn.dataset.action;
        if (window.nexus && action) {
          window.nexus.navigate(action);
        }
      });
    });

    // Popover Toggle
    const toggleBtn = container.querySelector('#btn-toggle-modules-popover');
    const popover = container.querySelector('#d-modules-popover');
    if (toggleBtn && popover) {
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        popover.classList.toggle('active');
      });
      document.addEventListener('click', (e) => {
        if (!popover.contains(e.target) && e.target !== toggleBtn) {
          popover.classList.remove('active');
        }
      }, { once: false });
    }
  }
};
