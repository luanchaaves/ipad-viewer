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
    // 1. Fetch real API endpoints with robust error handling and strict telemetry integrity
    let overview = { healthScore: null, hostsOnline: 'N/D', appsHealthy: 'N/D', activeIncidents: 0 };
    let appsList = [];
    let networkInfo = { throughput: 'N/D', latency: 'N/D', clients: 'N/D', gateway: 'USG-3P', poeWatts: 'N/D', segmentsCount: 'N/D', source: 'UNAVAILABLE', _isDemo: false };
    let aiInfo = { activeAgents: 0, totalAgents: 0, status: 'STANDBY', successRate: 'N/D', source: 'UNAVAILABLE', _isDemo: false };
    let incidentsInfo = { openCount: 0, sla: 'N/D', mttr: 'N/D' };
    let infraNodes = [];
    let futureNode = null;
    let recentTimeline = [];

    try {
      const [ovRes, appRes, netRes, aiRes, incRes, infraRes, secRes] = await Promise.allSettled([
        api.get('/overview'),
        api.get('/applications'),
        api.get('/network'),
        api.get('/ai'),
        api.get('/incidents'),
        api.get('/infrastructure'),
        api.get('/security')
      ]);

      if (ovRes.status === 'fulfilled' && ovRes.value) {
        overview = { ...overview, ...ovRes.value };
      }
      if (appRes.status === 'fulfilled' && appRes.value?.applications) {
        appsList = appRes.value.applications;
      }
      if (netRes.status === 'fulfilled' && netRes.value) {
        const m = netRes.value.metrics || {};
        networkInfo = {
          throughput: m.throughput || (netRes.value.throughputGbps !== undefined ? `${netRes.value.throughputGbps} Gbps` : 'N/D'),
          latency: m.internetLatencyMs != null ? `${m.internetLatencyMs} ms` : (netRes.value.latencyMs != null ? `${netRes.value.latencyMs} ms` : 'N/D'),
          clients: m.apClients != null ? m.apClients : (netRes.value.clientsCount != null ? netRes.value.clientsCount : 'N/D'),
          gateway: m.gatewayModel || 'USG-3P',
          poeWatts: m.switchPoEUsageWatts != null ? `${m.switchPoEUsageWatts}W` : 'N/D',
          segmentsCount: netRes.value.segments?.length != null ? netRes.value.segments.length : 'N/D',
          source: netRes.value.telemetrySource || m.source || 'UNAVAILABLE',
          _isDemo: Boolean(netRes.value._isDemo)
        };
      }
      if (infraRes.status === 'fulfilled' && infraRes.value) {
        infraNodes = infraRes.value.nodes || [];
        futureNode = infraRes.value.futureNode || null;
      }
      if (aiRes.status === 'fulfilled' && aiRes.value) {
        const ags = aiRes.value.agents || [];
        aiInfo = {
          activeAgents: ags.filter(a => a.status === 'ACTIVE' || a.status === 'IDLE').length,
          totalAgents: ags.length,
          status: aiRes.value.status || (ags.length > 0 ? 'ACTIVE' : 'STANDBY'),
          successRate: aiRes.value.successRate ?? 'N/D',
          source: aiRes.value.source || (aiRes.value._isDemo ? 'DEMO' : (ags.length > 0 ? 'LIVE_API' : 'UNAVAILABLE')),
          _isDemo: Boolean(aiRes.value._isDemo)
        };
      }
      if (incRes.status === 'fulfilled' && incRes.value) {
        const stats = incRes.value.stats || {};
        const openList = Array.isArray(incRes.value.incidents) ? incRes.value.incidents.filter(i => i.status !== 'RESOLVED') : [];
        incidentsInfo = {
          openCount: stats.openP1P4 ?? stats.open ?? openList.length,
          sla: stats.slaCompliance != null ? `${stats.slaCompliance}%` : 'N/D',
          mttr: stats.mttrMinutes != null ? `${stats.mttrMinutes} min` : (stats.avgMttrMinutes != null ? `${stats.avgMttrMinutes} min` : 'N/D')
        };
      }
      if (secRes.status === 'fulfilled' && secRes.value) {
        const logs = secRes.value.recentAuditLogs || secRes.value.auditLogs || [];
        if (Array.isArray(logs) && logs.length > 0) {
          recentTimeline = logs.slice(0, 4).map(l => ({
            time: l.timestamp ? new Date(l.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'Recente',
            title: `${l.actor || 'NEXUS'}: ${l.action || 'Operação'}`,
            sub: `${l.resource || 'infra'} • ${l.result || 'OK'}`
          }));
        }
      }
    } catch (e) {
      console.warn('[ProposalD.renderExecutive] Erro ao carregar contratos da API:', e);
    }

    // Consolidated Metrics computation from live nodes
    const onlineNodes = infraNodes.filter(n => n.status === 'online');
    const nodesWithCpu = onlineNodes.filter(n => n.cpu != null);
    const cpuSummaryLabel = nodesWithCpu.length > 0
      ? `${Math.round((nodesWithCpu.reduce((sum, n) => sum + (n.cpu > 1 ? n.cpu : n.cpu * 100), 0) / nodesWithCpu.length) * 10) / 10}% Médio`
      : 'N/D (Sem sensor)';

    const nodesWithMem = onlineNodes.filter(n => n.mem != null);
    const ramSummaryLabel = nodesWithMem.length > 0
      ? `${(nodesWithMem.reduce((sum, n) => sum + n.mem, 0) / (1024 * 1024 * 1024)).toFixed(1)} GB Alocados`
      : 'N/D (Sem sensor)';

    const netSummaryLabel = (networkInfo.throughput && networkInfo.throughput !== 'N/D')
      ? `${networkInfo.throughput} (SDN Ativa)`
      : 'N/D (Aguardando SDN)';

    // Sparkline historical trends (Real data or waiting buffer line)
    const cpuTrend = Array.isArray(overview.cpuHistory) && overview.cpuHistory.length >= 2 ? overview.cpuHistory : [];
    const ramTrend = Array.isArray(overview.ramHistory) && overview.ramHistory.length >= 2 ? overview.ramHistory : [];
    const netTrend = Array.isArray(overview.netHistory) && overview.netHistory.length >= 2 ? overview.netHistory : [];

    const greeting = getGreeting('Luan');
    const dateFormatted = formatDatePtBR(new Date());
    const timeFormatted = new Date().toLocaleTimeString('pt-BR', { hour12: false });
    const healthVal = overview.healthScore != null ? Number(overview.healthScore) : null;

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
            ${healthVal != null ? renderCircularGauge(healthVal, { color: healthVal >= 90 ? '#00a2ff' : (healthVal >= 75 ? '#f59e0b' : '#ff3366'), label: 'SAÚDE', size: 62 }) : renderCircularGauge(0, { color: '#64748b', label: 'N/D', size: 62 })}
            <div style="display:flex; flex-direction:column; gap:4px;">
              ${renderStatusPill(healthVal != null ? (healthVal >= 80 ? 'LIVE' : 'WARN') : 'LIVE', healthVal != null ? (healthVal >= 80 ? 'OPERAÇÃO NOMINAL' : 'DEGRADADO') : 'COLETA ATIVA')}
              <span style="font-size:10px; color:#8a99ad; font-family:var(--font-mono); font-weight:600;">${infraNodes.length > 0 ? `${onlineNodes.length}/${infraNodes.length} NÓS PROXMOX` : 'NÓS PROXMOX N/D'} • PG16 OK • TELEMETRIA SEGURA</span>
            </div>
          </div>
        </div>

        <!-- 5 Key Operational Pillars: Servidores, Aplicações, Rede, IA e Incidentes -->
        <div class="d-pillars-grid">
          <!-- Pilar 1: Servidores Proxmox VE -->
          <div class="d-card">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('server', 14)} SERVIDORES</span>
              ${renderStatusPill(onlineNodes.length > 0 ? 'LIVE' : 'WARN', infraNodes.length > 0 ? `${onlineNodes.length}/${infraNodes.length} ONLINE` : 'N/D')}
            </div>
            <div class="d-big-metric">${infraNodes.length > 0 ? `${onlineNodes.length} / ${infraNodes.length}` : 'N/D'}</div>
            <div class="d-metric-caption">Nós Proxmox Independentes</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              ${infraNodes.length > 0 ? infraNodes.map(n => {
                const cpuStr = n.cpu !== null && n.cpu !== undefined ? `CPU ${Math.round(n.cpu > 1 ? n.cpu : n.cpu * 100)}%` : 'CPU N/D';
                const memGb = n.mem != null ? `${(n.mem / (1024 * 1024 * 1024)).toFixed(1)} GB` : 'RAM N/D';
                const latStr = n.latencyMs != null ? ` • ${n.latencyMs}ms` : '';
                const rawSrc = n.source || n.telemetrySource || 'UNAVAILABLE';
                const srcTag = rawSrc === 'LIVE_API' ? 'API' : (rawSrc === 'LIVE_PROBE' ? 'PROBE' : (rawSrc === 'DEMO' ? 'DEMO' : 'N/D'));
                const color = n.status === 'online' ? '#00e599' : '#f43f5e';
                return `
                  <div class="d-metric-row">
                    <span style="color:#94a3b8;">${n.node || n.alias} (${srcTag})</span>
                    <span style="font-family:var(--font-mono); font-weight:700; color:${color};">${cpuStr} • ${memGb}${latStr}</span>
                  </div>
                `;
              }).join('') : '<div class="d-metric-row" style="color:#64748b;">Aguardando coleta Proxmox</div>'}
              ${(futureNode && !infraNodes.some(n => (n.node || n.alias || '').includes('pve-03'))) ? `
              <div class="d-metric-row">
                <span style="color:#64748b;">${futureNode.name || 'pve-03'}</span>
                <span style="font-family:var(--font-mono); font-weight:600; color:#38bdf8;">${futureNode.status || 'STANDBY'}</span>
              </div>` : ''}
            </div>
          </div>

          <!-- Pilar 2: Aplicações em Produção -->
          <div class="d-card">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('package', 14)} APLICAÇÕES</span>
              ${renderStatusPill(appsList.length > 0 ? 'LIVE' : 'WARN', appsList.length > 0 ? `${appsList.filter(a => a.status === 'HEALTHY' || a.healthStatus === 'HEALTHY').length}/${appsList.length} ATIVAS` : 'N/D')}
            </div>
            <div class="d-big-metric">${appsList.length > 0 ? `${appsList.filter(a => a.status === 'HEALTHY' || a.healthStatus === 'HEALTHY').length} / ${appsList.length}` : 'N/D'}</div>
            <div class="d-metric-caption">Cloudflare Tunnels • Borda SP</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              ${appsList.length > 0 ? appsList.slice(0, 3).map(app => `
                <div class="d-metric-row">
                  <span style="color:#94a3b8; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:110px;">${app.name}</span>
                  <span style="font-family:var(--font-mono); font-weight:700; color:${(app.status === 'HEALTHY' || app.healthStatus === 'HEALTHY') ? '#00e599' : '#f43f5e'};">${app.latencyMs != null ? `${app.latencyMs}ms` : 'N/D'} • ${app.status || app.healthStatus || 'OK'}</span>
                </div>
              `).join('') : '<div class="d-metric-row" style="color:#64748b;">Aguardando telemetria</div>'}
            </div>
          </div>

          <!-- Pilar 3: Rede UniFi SDN -->
          <div class="d-card">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('wifi', 14)} REDE UNIFI</span>
              ${networkInfo._isDemo ? renderStatusPill('DEMO', 'SDN SIMULADA') : (networkInfo.source === 'LIVE_API' ? renderStatusPill('LIVE', 'GATEWAY ATIVO') : renderStatusPill('WARN', 'TCP PROBE'))}
            </div>
            <div class="d-big-metric">${networkInfo.throughput}</div>
            <div class="d-metric-caption">Gateway ${networkInfo.gateway || 'USG-3P'} • ${networkInfo.clients !== 'N/D' ? `${networkInfo.clients} Clientes` : 'Clientes N/D'}</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Latência WAN</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00a2ff;">${networkInfo.latency}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Switches & APs</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#fff;">US-16 (${networkInfo.poeWatts || 'N/D'}) • ${networkInfo.apModel || 'AC LR'}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">VLANs Isoladas</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">${networkInfo.segmentsCount !== 'N/D' ? `${networkInfo.segmentsCount} Segmentos` : 'N/D'}</span>
              </div>
            </div>
          </div>

          <!-- Pilar 4: Inteligência Artificial -->
          <div class="d-card">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('cpu', 14)} AGENTES IA</span>
              ${aiInfo._isDemo ? renderStatusPill('DEMO', 'SIMULADO') : (aiInfo.totalAgents > 0 ? renderStatusPill('LIVE', `${aiInfo.totalAgents} ATIVOS`) : renderStatusPill('WARN', 'STANDBY'))}
            </div>
            <div class="d-big-metric">${aiInfo.activeAgents} / ${aiInfo.totalAgents}</div>
            <div class="d-metric-caption">${aiInfo.totalAgents > 0 ? 'Supervisão Multiagente Conectada' : 'Nenhum Agente Conectado'}</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Estado Operacional</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:${aiInfo.totalAgents > 0 ? '#00e599' : '#94a3b8'};">${aiInfo.status}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Fonte Telemetria</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">${aiInfo.source}</span>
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
              ${renderStatusPill(incidentsInfo.openCount === 0 ? 'LIVE' : 'WARN', incidentsInfo.sla !== 'N/D' ? `SLA ${incidentsInfo.sla}` : 'MONITORANDO')}
            </div>
            <div class="d-big-metric" style="color: ${incidentsInfo.openCount === 0 ? '#00e599' : '#ff3366'};">${incidentsInfo.openCount}</div>
            <div class="d-metric-caption">${incidentsInfo.openCount === 0 ? 'Nenhum Incidente Ativo (P1-P4)' : `${incidentsInfo.openCount} Incidente(s) Ativo(s) (P1-P4)`}</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">SLA Observado</span>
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
                  <span style="color:#94a3b8; font-weight:600;">CPU CONSOLIDADA (${nodesWithCpu.length > 0 ? nodesWithCpu.map(n => n.node || n.alias).join(', ') : 'Aguardando API'})</span>
                  <span style="font-family:var(--font-mono); font-weight:700; color:#00a2ff;">${cpuSummaryLabel}</span>
                </div>
                ${renderSparklineSVG(cpuTrend, { width: '100%', height: 38, color: '#00a2ff' })}
              </div>

              <!-- RAM Stream -->
              <div>
                <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:4px;">
                  <span style="color:#94a3b8; font-weight:600;">MEMÓRIA RAM ALOCADA</span>
                  <span style="font-family:var(--font-mono); font-weight:700; color:#a855f7;">${ramSummaryLabel}</span>
                </div>
                ${renderSparklineSVG(ramTrend, { width: '100%', height: 38, color: '#a855f7' })}
              </div>

              <!-- Network Stream -->
              <div>
                <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:4px;">
                  <span style="color:#94a3b8; font-weight:600;">TRÁFEGO REDE UNIFI SDN (IN / OUT)</span>
                  <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">${netSummaryLabel}</span>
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
              ${recentTimeline.length > 0 ? recentTimeline.map(item => `
                <div class="d-timeline-item">
                  <span class="d-timeline-dot green"></span>
                  <span class="d-timeline-time">${item.time}</span>
                  <span class="d-timeline-text">${item.title}</span>
                  <span class="d-timeline-sub">${item.sub}</span>
                </div>
              `).join('') : `
                <div class="d-timeline-item">
                  <span class="d-timeline-dot green"></span>
                  <span class="d-timeline-time">AGORA</span>
                  <span class="d-timeline-text">Monitoramento Contínuo Ativo</span>
                  <span class="d-timeline-sub">Ciclo de telemetria sem anomalias ou drifts operacionais</span>
                </div>
                <div class="d-timeline-item">
                  <span class="d-timeline-dot"></span>
                  <span class="d-timeline-time">NEXUS</span>
                  <span class="d-timeline-text">Persistência PostgreSQL 16 Ativa</span>
                  <span class="d-timeline-sub">Integridade relacional e auditoria em operação</span>
                </div>
              `}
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
    if (window._nexusGamingInterval) {
      clearInterval(window._nexusGamingInterval);
      window._nexusGamingInterval = null;
    }

    const formatVal = (v, unit = '', fallback = 'N/D') => {
      if (v === null || v === undefined) return fallback;
      return `${v}${unit}`;
    };

    let gamingData = {
      connected: false,
      activeGame: null,
      isGamingActive: false,
      fpsCurrent: null,
      fpsAvg: null,
      fps1PctLow: null,
      fps01PctLow: null,
      frametimeAvgMs: null,
      stutterCount: null,
      recentFrametimes: [],
      gpu: {
        model: null,
        usagePct: null,
        tempC: null,
        hotspotC: null,
        vramUsedMb: null,
        vramTotalMb: null,
        vramUsedGb: null,
        vramTotalGb: null
      },
      cpu: {
        model: null,
        usagePct: null,
        cores: null,
        threads: null
      },
      ram: {
        usedMb: null,
        totalMb: null,
        usagePct: null,
        usedGb: null,
        totalGb: null
      },
      _isDemo: false
    };

    const applyApiResponse = (gRes) => {
      if (!gRes) return;
      if (gRes.connected !== undefined) gamingData.connected = Boolean(gRes.connected);
      if (gRes.activeGame !== undefined) gamingData.activeGame = gRes.activeGame;
      if (gRes.isGamingActive !== undefined) gamingData.isGamingActive = Boolean(gRes.isGamingActive);
      if (gRes.fpsCurrent !== undefined) gamingData.fpsCurrent = gRes.fpsCurrent;
      if (gRes.fpsAvg !== undefined) gamingData.fpsAvg = gRes.fpsAvg;
      if (gRes.fps1PctLow !== undefined) gamingData.fps1PctLow = gRes.fps1PctLow;
      if (gRes.fps01PctLow !== undefined) gamingData.fps01PctLow = gRes.fps01PctLow;
      if (gRes.frametimeAvgMs !== undefined) gamingData.frametimeAvgMs = gRes.frametimeAvgMs ? Number(gRes.frametimeAvgMs.toFixed(2)) : null;
      if (gRes.stutterCount !== undefined) gamingData.stutterCount = gRes.stutterCount;
      if (Array.isArray(gRes.recentFrametimes)) gamingData.recentFrametimes = gRes.recentFrametimes;

      if (gRes.gpu) {
        const vramUsedMb = gRes.gpu.vramUsedMb ?? null;
        const vramTotalMb = gRes.gpu.vramTotalMb ?? null;
        gamingData.gpu = {
          model: gRes.gpu.model || null,
          usagePct: gRes.gpu.usagePct ?? null,
          tempC: gRes.gpu.tempC ?? null,
          hotspotC: gRes.gpu.hotspotC ?? null,
          vramUsedMb,
          vramTotalMb,
          vramUsedGb: gRes.gpu.vramUsedGb ?? (vramUsedMb != null ? Number((vramUsedMb / 1024).toFixed(1)) : null),
          vramTotalGb: gRes.gpu.vramTotalGb ?? (vramTotalMb != null ? Number((vramTotalMb / 1024).toFixed(1)) : null)
        };
      }

      if (gRes.cpu) {
        gamingData.cpu = {
          model: gRes.cpu.model || null,
          usagePct: gRes.cpu.usagePct ?? null,
          cores: gRes.cpu.cores ?? null,
          threads: gRes.cpu.threads ?? null
        };
      }

      if (gRes.ram) {
        const ramUsedMb = gRes.ram.usedMb ?? null;
        const ramTotalMb = gRes.ram.totalMb ?? null;
        gamingData.ram = {
          usedMb: ramUsedMb,
          totalMb: ramTotalMb,
          usagePct: gRes.ram.usagePct ?? null,
          usedGb: gRes.ram.usedGb ?? (ramUsedMb != null ? Number((ramUsedMb / 1024).toFixed(1)) : null),
          totalGb: gRes.ram.totalGb ?? (ramTotalMb != null ? Number((ramTotalMb / 1024).toFixed(1)) : null)
        };
      }

      if (gRes._isDemo !== undefined) gamingData._isDemo = Boolean(gRes._isDemo);
    };

    try {
      const gRes = await api.get('/gaming');
      applyApiResponse(gRes);
    } catch (e) {
      console.warn('[ProposalD.renderGaming] Falha ao consultar endpoint /api/v1/gaming:', e);
    }

    const targetHz = gamingData.fpsCurrent ? Math.round(gamingData.fpsCurrent) : null;
    const targetFt = gamingData.frametimeAvgMs ? `${gamingData.frametimeAvgMs} ms` : (gamingData.fpsCurrent ? `${(1000 / gamingData.fpsCurrent).toFixed(2)} ms` : 'N/D');

    container.innerHTML = `
      <div class="proposal-d-stage">
        <!-- Automotive Telemetry Header -->
        <div class="d-automotive-header">
          <div style="display:flex; align-items:center; gap:12px;">
            <span style="font-family:var(--font-mono); font-size:13px; font-weight:800; letter-spacing:1px; color:#00a2ff; text-transform:uppercase; display:flex; align-items:center; gap:8px;">
              ${getIcon('gauge', 16)} COCKPIT DE TELEMETRIA AUTOMOTIVA // HYPERCAR TELEMETRY
            </span>
            <span id="d-gaming-status-pill">
              ${gamingData._isDemo ? renderStatusPill('DEMO', 'TELEMETRIA SINTÉTICA') : (gamingData.connected ? (targetHz ? renderStatusPill('LIVE', `PRESENTMON ${targetHz}HZ`) : renderStatusPill('LIVE', 'ONLINE')) : renderStatusPill('OFFLINE', 'DESCONECTADO'))}
            </span>
          </div>
          <div style="display:flex; align-items:center; gap:16px;">
            <div style="text-align:right;">
              <span id="d-gaming-active-game" style="font-family:var(--font-mono); font-size:13px; font-weight:800; color:#00e599;">${gamingData.activeGame || 'Sessão Ociosa'}</span>
              <span style="font-size:10px; color:#8a99ad; display:block;">JOGO EM PRIMEIRO PLANO</span>
            </div>
            <div style="text-align:right;">
              <span id="d-gaming-frametime-target" style="font-family:var(--font-mono); font-size:13px; font-weight:800; color:#38bdf8;">${targetFt}</span>
              <span style="font-size:10px; color:#8a99ad; display:block;">FRAMETIME ALVO</span>
            </div>
            <div style="text-align:right;">
              <span id="d-gaming-stutters" style="font-family:var(--font-mono); font-size:13px; font-weight:800; color:#00e599;">${gamingData.stutterCount !== null ? `${gamingData.stutterCount} STUTTERS` : '0 STUTTERS'}</span>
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
              <span id="d-fps-header-pill">
                ${gamingData._isDemo ? renderStatusPill('DEMO', `${targetHz || 60}HZ ALVO`) : renderStatusPill('LIVE', targetHz ? `${targetHz}HZ ATIVO` : 'PASSIVO')}
              </span>
            </div>
            <div id="d-fps-current" class="d-big-metric" style="color:#00e599;">${gamingData.fpsCurrent !== null ? `${gamingData.fpsCurrent} <span style="font-size:14px; color:#8a99ad;">FPS</span>` : 'N/D'}</div>
            <div class="d-metric-caption">Taxa de Quadros Instantânea</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">1% Low (Fluidez)</span>
                <span id="d-fps-1low" style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">${formatVal(gamingData.fps1PctLow, ' FPS')}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">0.1% Min (Piso)</span>
                <span id="d-fps-01low" style="font-family:var(--font-mono); font-weight:700; color:#f59e0b;">${formatVal(gamingData.fps01PctLow, ' FPS')}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Framerate Médio</span>
                <span id="d-fps-avg" style="font-family:var(--font-mono); font-weight:700; color:#fff;">${formatVal(gamingData.fpsAvg, ' FPS')}</span>
              </div>
            </div>
          </div>

          <!-- Card Primário 2: GPU Telemetria & Temperaturas -->
          <div class="d-card" style="grid-column: span 3;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('activity', 14)} GPU CARGA & TÉRMICA</span>
              <span id="d-gpu-temp" style="font-family:var(--font-mono); font-size:11px; font-weight:700; color:#00e599;">${gamingData.gpu.tempC !== null ? `${gamingData.gpu.tempC}°C CORE` : 'N/D'}</span>
            </div>
            <div id="d-gpu-usage" class="d-big-metric" style="color:#00a2ff;">${gamingData.gpu.usagePct !== null ? `${gamingData.gpu.usagePct}% <span style="font-size:13px; color:#8a99ad; font-weight:500;">CARGA</span>` : 'N/D'}</div>
            <div class="d-metric-caption">${gamingData.gpu.model || 'Adaptador Gráfico Dinâmico'} ${gamingData._isDemo ? '<span class=\"d-owner-badge\">DEMO</span>' : ''}</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Hotspot Temp</span>
                <span id="d-gpu-hotspot" style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">${gamingData.gpu.hotspotC !== null ? `${gamingData.gpu.hotspotC}°C` : 'N/D (Sem sensor)'}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">VRAM Utilizada</span>
                <span id="d-gpu-vram-mb" style="font-family:var(--font-mono); font-weight:700; color:#fff;">${formatVal(gamingData.gpu.vramUsedMb, ' MB')}</span>
              </div>
              <div id="d-gpu-bar-container" style="margin-top:2px;">
                ${renderSegmentedBar(gamingData.gpu.usagePct ?? 0, 100, { segments: 10, color: '#00a2ff', height: 6 })}
              </div>
            </div>
          </div>

          <!-- Card Primário 3: CPU Telemetria & Carga -->
          <div class="d-card" style="grid-column: span 3;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('cpu', 14)} CPU CARGA & TÉRMICA</span>
              <span id="d-cpu-header-stat" style="font-family:var(--font-mono); font-size:11px; font-weight:700; color:#00e599;">${gamingData.cpu.usagePct !== null ? `${gamingData.cpu.usagePct}% CARGA` : 'N/D'}</span>
            </div>
            <div id="d-cpu-usage" class="d-big-metric" style="color:#38bdf8;">${gamingData.cpu.usagePct !== null ? `${gamingData.cpu.usagePct}% <span style="font-size:13px; color:#8a99ad; font-weight:500;">USO</span>` : 'N/D'}</div>
            <div class="d-metric-caption">${gamingData.cpu.model ? gamingData.cpu.model.trim() : 'Processador Host'} ${gamingData._isDemo ? '<span class=\"d-owner-badge\">DEMO</span>' : ''}</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Núcleos Físicos</span>
                <span id="d-cpu-cores" style="font-family:var(--font-mono); font-weight:700; color:#00e599;">${formatVal(gamingData.cpu.cores, ' Cores')}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Threads Lógicas</span>
                <span id="d-cpu-threads" style="font-family:var(--font-mono); font-weight:700; color:#fff;">${formatVal(gamingData.cpu.threads, ' Threads')}</span>
              </div>
              <div id="d-cpu-bar-container" style="margin-top:2px;">
                ${renderSegmentedBar(gamingData.cpu.usagePct ?? 0, 100, { segments: 10, color: '#38bdf8', height: 6 })}
              </div>
            </div>
          </div>

          <!-- Card Primário 4: Memória RAM & VRAM -->
          <div class="d-card" style="grid-column: span 3;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('hardDrive', 14)} RAM & VRAM</span>
              <span style="font-family:var(--font-mono); font-size:10px; font-weight:700; color:#a855f7;">MEMÓRIAS</span>
            </div>
            <div id="d-vram-metric" class="d-big-metric" style="color:#a855f7;">${gamingData.gpu.vramUsedGb !== null ? `${gamingData.gpu.vramUsedGb} <span style="font-size:14px; color:#8a99ad;">/ ${gamingData.gpu.vramTotalGb} GB</span>` : 'N/D'}</div>
            <div id="d-vram-caption" class="d-metric-caption">VRAM Dedicada (${gamingData.gpu.vramUsedGb && gamingData.gpu.vramTotalGb ? `${Math.round((gamingData.gpu.vramUsedGb / gamingData.gpu.vramTotalGb) * 100)}%` : 'N/D'})</div>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">RAM do Sistema</span>
                <span id="d-ram-metric" style="font-family:var(--font-mono); font-weight:700; color:#00e599;">${gamingData.ram.usedGb !== null ? `${gamingData.ram.usedGb} / ${gamingData.ram.totalGb} GB` : 'N/D'}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Alocação de Memória</span>
                <span id="d-ram-pct" style="font-family:var(--font-mono); font-weight:700; color:#fff;">${formatVal(gamingData.ram.usagePct, '%')}</span>
              </div>
              <div id="d-ram-bar-container" style="margin-top:2px;">
                ${renderSegmentedBar(gamingData.ram.usagePct ?? 0, 100, { segments: 10, color: '#a855f7', height: 6 })}
              </div>
            </div>
          </div>
        </div>

        <!-- Card Primário 5: Buffer de Frametime em Tempo Real (PresentMon) -->
        <div class="grid-container" style="gap: 12px; margin-bottom: 12px;">
          <div class="d-card" style="grid-column: span 12;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('activity', 14)} BUFFER DE FRAMETIME EM TEMPO REAL (PRESENTMON)</span>
              <span id="d-frametime-header-info" style="font-family:var(--font-mono); font-size:10px; color:#00e599; font-weight:700;">
                ${gamingData.recentFrametimes.length > 0 ? `AMOSTRAS: ${gamingData.recentFrametimes.length} QUADROS • MÉDIA: ${targetFt}` : 'AGUARDANDO CAPTURA DE FRAMES'}
              </span>
            </div>
            <div class="chart-card-wrap" style="height: 130px; position:relative;">
              <canvas class="chart-card-canvas" id="d-gaming-chart"></canvas>
              <div id="d-chart-empty-msg" style="display:${gamingData.recentFrametimes.length === 0 ? 'flex' : 'none'}; position:absolute; inset:0; align-items:center; justify-content:center; color:#64748b; font-family:var(--font-mono); font-size:12px;">
                Sem amostras de frametime ativas no buffer do PresentMon
              </div>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:10px; color:#8a99ad; margin-top:4px; font-family:var(--font-mono);">
              <span id="d-ft-samples-count">AMOSTRAS: ${gamingData.recentFrametimes.length} QUADROS</span>
              <span id="d-ft-avg-time">TEMPO MÉDIO: ${targetFt}</span>
              <span id="d-ft-pacing-status" style="color:#00e599;">ESTABILIDADE: ${gamingData.recentFrametimes.length > 0 ? 'NOMINAL' : 'OCIOSO'}</span>
            </div>
          </div>
        </div>

        <!-- 2. DESTAQUES SECUNDÁRIOS -->
        <div class="grid-container" style="gap: 12px; margin-bottom: 12px;">
          <!-- Secundário 1: Hardware & Métricas de Execução -->
          <div class="d-card" style="grid-column: span 4;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('gauge', 13)} INFRAESTRUTURA DE PROCESSAMENTO</span>
              <span style="font-size:10px; color:#8a99ad; font-family:var(--font-mono);">SECUNDÁRIO</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Plataforma do Host</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00a2ff;">Windows 11 Pro x64</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Driver Gráfico</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">NVIDIA DCH (DirectX 12 / Vulkan)</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">VRAM em Buffer</span>
                <span id="d-sec-vram" style="font-family:var(--font-mono); font-weight:700; color:#fff;">${formatVal(gamingData.gpu.vramUsedMb, ' MB')}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">RAM do Sistema em Uso</span>
                <span id="d-sec-ram" style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">${formatVal(gamingData.ram.usedMb, ' MB')}</span>
              </div>
            </div>
          </div>

          <!-- Secundário 2: Sessão de Renderização & Pipeline -->
          <div class="d-card" style="grid-column: span 4;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('sliders', 13)} SESSÃO & PIPELINE</span>
              <span id="d-sec-status-pill">
                ${gamingData.connected ? renderStatusPill('LIVE', 'EXCLUSIVO') : renderStatusPill('OFFLINE', 'AGUARDANDO')}
              </span>
            </div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Processo Alvo</span>
                <span id="d-sec-proc-game" style="font-family:var(--font-mono); font-weight:700; color:#fff;">${gamingData.activeGame || 'Nenhum'}</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Pipeline PresentMon</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#00e599;">ETW STDOUT Streaming</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Buffer Circular</span>
                <span id="d-sec-samples-count" style="font-family:var(--font-mono); font-weight:700; color:#00a2ff;">${gamingData.recentFrametimes.length} / 120 amostras</span>
              </div>
              <div class="d-metric-row">
                <span style="color:#94a3b8;">Canal de Telemetria</span>
                <span style="font-family:var(--font-mono); font-weight:700; color:#38bdf8;">Fail-Closed / Autenticado</span>
              </div>
            </div>
          </div>

          <!-- Secundário 3: Ações de Cockpit (Read-Only) -->
          <div class="d-card" style="grid-column: span 4;">
            <div class="d-card-header">
              <span class="d-card-title">${getIcon('sliders', 13)} AÇÕES DE COCKPIT</span>
              ${renderStatusPill('WARN', 'READ-ONLY')}
            </div>
            <div style="font-size:10px; color:#f59e0b; margin-bottom:6px; font-family:var(--font-mono); font-weight:600;">
              HOMOLOGAÇÃO READ-ONLY: DISPARO DE AÇÕES REMOTAS DESABILITADO
            </div>
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px;">
              <button class="btn btn-secondary d-cockpit-action-btn" disabled style="opacity:0.4; cursor:not-allowed; padding:10px 8px; font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center; gap:6px;">
                ${getIcon('activity', 13)} Gravar Clipe
              </button>
              <button class="btn btn-secondary d-cockpit-action-btn" disabled style="opacity:0.4; cursor:not-allowed; padding:10px 8px; font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center; gap:6px;">
                ${getIcon('volumeX', 13)} Mutar Discord
              </button>
              <button class="btn btn-secondary d-cockpit-action-btn" disabled style="opacity:0.4; cursor:not-allowed; padding:10px 8px; font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center; gap:6px;">
                ${getIcon('zap', 13)} Modo Turbo
              </button>
              <button class="btn btn-secondary d-cockpit-action-btn" disabled style="opacity:0.4; cursor:not-allowed; padding:10px 8px; font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center; gap:6px;">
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

    // Mount PresentMon Frametime Chart with real data only
    const canvas = container.querySelector('#d-gaming-chart');
    let chartInstance = null;
    if (canvas) {
      chartInstance = new MemorySafeChart(canvas, { 
        color: '#00e599', 
        fillColor: 'rgba(0, 229, 153, 0.12)', 
        minY: 0, 
        maxY: 20 
      });
      if (gamingData.recentFrametimes.length > 0) {
        chartInstance.setData(gamingData.recentFrametimes);
      }
    }

    // Live update function to update DOM elements without full page reload
    const updateCockpit = async () => {
      if (!document.body.contains(container) || !container.querySelector('#d-gaming-chart')) {
        if (window._nexusGamingInterval) {
          clearInterval(window._nexusGamingInterval);
          window._nexusGamingInterval = null;
        }
        return;
      }

      try {
        const freshRes = await api.get('/gaming');
        if (!freshRes) return;
        applyApiResponse(freshRes);

        const curHz = gamingData.fpsCurrent ? Math.round(gamingData.fpsCurrent) : null;
        const curFt = gamingData.frametimeAvgMs ? `${gamingData.frametimeAvgMs} ms` : (gamingData.fpsCurrent ? `${(1000 / gamingData.fpsCurrent).toFixed(2)} ms` : 'N/D');

        const elGame = container.querySelector('#d-gaming-active-game');
        if (elGame) elGame.textContent = gamingData.activeGame || 'Sessão Ociosa';

        const elFtTarget = container.querySelector('#d-gaming-frametime-target');
        if (elFtTarget) elFtTarget.textContent = curFt;

        const elStutters = container.querySelector('#d-gaming-stutters');
        if (elStutters) elStutters.textContent = `${gamingData.stutterCount ?? 0} STUTTERS`;

        const elFps = container.querySelector('#d-fps-current');
        if (elFps) elFps.innerHTML = gamingData.fpsCurrent !== null ? `${gamingData.fpsCurrent} <span style="font-size:14px; color:#8a99ad;">FPS</span>` : 'N/D';

        const el1Low = container.querySelector('#d-fps-1low');
        if (el1Low) el1Low.textContent = formatVal(gamingData.fps1PctLow, ' FPS');

        const el01Low = container.querySelector('#d-fps-01low');
        if (el01Low) el01Low.textContent = formatVal(gamingData.fps01PctLow, ' FPS');

        const elAvg = container.querySelector('#d-fps-avg');
        if (elAvg) elAvg.textContent = formatVal(gamingData.fpsAvg, ' FPS');

        const elGpuTemp = container.querySelector('#d-gpu-temp');
        if (elGpuTemp) elGpuTemp.textContent = gamingData.gpu.tempC !== null ? `${gamingData.gpu.tempC}°C CORE` : 'N/D';

        const elGpuUsage = container.querySelector('#d-gpu-usage');
        if (elGpuUsage) elGpuUsage.innerHTML = gamingData.gpu.usagePct !== null ? `${gamingData.gpu.usagePct}% <span style="font-size:13px; color:#8a99ad; font-weight:500;">CARGA</span>` : 'N/D';

        const elHotspot = container.querySelector('#d-gpu-hotspot');
        if (elHotspot) elHotspot.textContent = gamingData.gpu.hotspotC !== null ? `${gamingData.gpu.hotspotC}°C` : 'N/D (Sem sensor)';

        const elGpuVramMb = container.querySelector('#d-gpu-vram-mb');
        if (elGpuVramMb) elGpuVramMb.textContent = formatVal(gamingData.gpu.vramUsedMb, ' MB');

        const elCpuHeader = container.querySelector('#d-cpu-header-stat');
        if (elCpuHeader) elCpuHeader.textContent = gamingData.cpu.usagePct !== null ? `${gamingData.cpu.usagePct}% CARGA` : 'N/D';

        const elCpuUsage = container.querySelector('#d-cpu-usage');
        if (elCpuUsage) elCpuUsage.innerHTML = gamingData.cpu.usagePct !== null ? `${gamingData.cpu.usagePct}% <span style="font-size:13px; color:#8a99ad; font-weight:500;">USO</span>` : 'N/D';

        const elCpuCores = container.querySelector('#d-cpu-cores');
        if (elCpuCores) elCpuCores.textContent = formatVal(gamingData.cpu.cores, ' Cores');

        const elCpuThreads = container.querySelector('#d-cpu-threads');
        if (elCpuThreads) elCpuThreads.textContent = formatVal(gamingData.cpu.threads, ' Threads');

        const elVramMetric = container.querySelector('#d-vram-metric');
        if (elVramMetric) elVramMetric.innerHTML = gamingData.gpu.vramUsedGb !== null ? `${gamingData.gpu.vramUsedGb} <span style="font-size:14px; color:#8a99ad;">/ ${gamingData.gpu.vramTotalGb} GB</span>` : 'N/D';

        const elVramCaption = container.querySelector('#d-vram-caption');
        if (elVramCaption) elVramCaption.textContent = `VRAM Dedicada (${gamingData.gpu.vramUsedGb && gamingData.gpu.vramTotalGb ? `${Math.round((gamingData.gpu.vramUsedGb / gamingData.gpu.vramTotalGb) * 100)}%` : 'N/D'})`;

        const elRamMetric = container.querySelector('#d-ram-metric');
        if (elRamMetric) elRamMetric.textContent = gamingData.ram.usedGb !== null ? `${gamingData.ram.usedGb} / ${gamingData.ram.totalGb} GB` : 'N/D';

        const elRamPct = container.querySelector('#d-ram-pct');
        if (elRamPct) elRamPct.textContent = formatVal(gamingData.ram.usagePct, '%');

        const elSecVram = container.querySelector('#d-sec-vram');
        if (elSecVram) elSecVram.textContent = formatVal(gamingData.gpu.vramUsedMb, ' MB');

        const elSecRam = container.querySelector('#d-sec-ram');
        if (elSecRam) elSecRam.textContent = formatVal(gamingData.ram.usedMb, ' MB');

        const elSecProc = container.querySelector('#d-sec-proc-game');
        if (elSecProc) elSecProc.textContent = gamingData.activeGame || 'Nenhum';

        const elSecSamples = container.querySelector('#d-sec-samples-count');
        if (elSecSamples) elSecSamples.textContent = `${gamingData.recentFrametimes.length} / 120 amostras`;

        const elFtCount = container.querySelector('#d-ft-samples-count');
        if (elFtCount) elFtCount.textContent = `AMOSTRAS: ${gamingData.recentFrametimes.length} QUADROS`;

        const elFtAvg = container.querySelector('#d-ft-avg-time');
        if (elFtAvg) elFtAvg.textContent = `TEMPO MÉDIO: ${curFt}`;

        const elEmptyMsg = container.querySelector('#d-chart-empty-msg');
        if (elEmptyMsg) elEmptyMsg.style.display = gamingData.recentFrametimes.length === 0 ? 'flex' : 'none';

        if (chartInstance && gamingData.recentFrametimes.length > 0) {
          chartInstance.setData(gamingData.recentFrametimes);
        }
      } catch (err) {}
    };

    window._nexusGamingInterval = setInterval(updateCockpit, 2000);

    // Dock Navigation
    container.querySelectorAll('.d-dock-btn[data-action], .d-popover-item[data-action]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        if (window._nexusGamingInterval) {
          clearInterval(window._nexusGamingInterval);
          window._nexusGamingInterval = null;
        }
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
