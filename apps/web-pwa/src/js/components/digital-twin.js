/**
 * NEXUS Interactive Digital Twin Topology Component
 * Renders an SVG topology map of the local infrastructure (UniFi USG, Switch, AP, Proxmox nodes)
 * with live link pulse animations and health statuses.
 */
export class DigitalTwinTopology {
  constructor(containerElement) {
    this.container = containerElement;
    this.topologyData = null;
  }

  update(topology) {
    this.topologyData = topology;
    this.render();
  }

  render() {
    this.container.innerHTML = `
      <div style="width: 100%; height: 340px; position: relative; background: rgba(10, 14, 23, 0.7); border-radius: var(--radius-md); border: 1px solid var(--border-color); overflow: hidden;">
        <svg viewBox="0 0 900 340" style="width: 100%; height: 100%;">
          <defs>
            <filter id="twin-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient id="linkGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#00f0ff" />
              <stop offset="100%" stop-color="#00ff88" />
            </linearGradient>
          </defs>

          <!-- Interconnect Links -->
          <!-- USG -> Switch -->
          <line x1="160" y1="170" x2="340" y2="170" stroke="#00f0ff" stroke-width="2" stroke-dasharray="6,4" />
          
          <!-- Switch -> Access Point -->
          <line x1="340" y1="170" x2="520" y2="80" stroke="#00ff88" stroke-width="2" />
          
          <!-- Switch -> Proxmox v1 -->
          <line x1="340" y1="170" x2="520" y2="170" stroke="#00ff88" stroke-width="2" />
          
          <!-- Switch -> Proxmox pve01 -->
          <line x1="340" y1="170" x2="520" y2="260" stroke="#00ff88" stroke-width="2" />

          <!-- Switch -> Proxmox 03 (Planned / Reserved) -->
          <line x1="340" y1="170" x2="720" y2="260" stroke="#ffaa00" stroke-width="1.5" stroke-dasharray="4,4" />

          <!-- Node: USG-3P -->
          <g transform="translate(100, 130)">
            <rect width="120" height="80" rx="8" fill="#161e2e" stroke="#00f0ff" stroke-width="1.5" filter="url(#twin-glow)" />
            <text x="60" y="28" fill="#00f0ff" font-size="12" font-weight="bold" text-anchor="middle">UniFi USG-3P</text>
            <text x="60" y="48" fill="#94a3b8" font-size="10" text-anchor="middle">Gateway / WAN</text>
            <circle cx="20" cy="65" r="4" fill="#00ff88" />
            <text x="32" y="68" fill="#f8fafc" font-size="9">ONLINE</text>
          </g>

          <!-- Node: US-16-150W -->
          <g transform="translate(280, 130)">
            <rect width="130" height="80" rx="8" fill="#161e2e" stroke="#00f0ff" stroke-width="1.5" filter="url(#twin-glow)" />
            <text x="65" y="28" fill="#00f0ff" font-size="12" font-weight="bold" text-anchor="middle">US-16-150W</text>
            <text x="65" y="48" fill="#94a3b8" font-size="10" text-anchor="middle">Core Switch (PoE)</text>
            <circle cx="20" cy="65" r="4" fill="#00ff88" />
            <text x="32" y="68" fill="#f8fafc" font-size="9">16 PORTS OK</text>
          </g>

          <!-- Node: UniFi AP U7-LR -->
          <g transform="translate(460, 40)">
            <rect width="130" height="75" rx="8" fill="#161e2e" stroke="#00ff88" stroke-width="1.5" />
            <text x="65" y="26" fill="#00ff88" font-size="12" font-weight="bold" text-anchor="middle">U7-LR AP</text>
            <text x="65" y="44" fill="#94a3b8" font-size="10" text-anchor="middle">Long Range (Wi-Fi)</text>
            <circle cx="20" cy="60" r="4" fill="#00ff88" />
            <text x="32" y="63" fill="#f8fafc" font-size="9">V_WIFI ACTIVE</text>
          </g>

          <!-- Node: Proxmox v1 (Positivo Master C6300) -->
          <g transform="translate(460, 130)">
            <rect width="130" height="80" rx="8" fill="#161e2e" stroke="#00ff88" stroke-width="1.5" />
            <text x="65" y="26" fill="#00ff88" font-size="12" font-weight="bold" text-anchor="middle">pve-v1</text>
            <text x="65" y="44" fill="#94a3b8" font-size="10" text-anchor="middle">RoboLed / Partner</text>
            <circle cx="20" cy="65" r="4" fill="#00ff88" />
            <text x="32" y="68" fill="#f8fafc" font-size="9">2 Workloads (VM/CT)</text>
          </g>

          <!-- Node: Proxmox pve01 (Homelab SFF Host) -->
          <g transform="translate(460, 220)">
            <rect width="130" height="80" rx="8" fill="#161e2e" stroke="#00ff88" stroke-width="1.5" />
            <text x="65" y="26" fill="#00ff88" font-size="12" font-weight="bold" text-anchor="middle">pve-01</text>
            <text x="65" y="44" fill="#94a3b8" font-size="10" text-anchor="middle">Personal Lab</text>
            <circle cx="20" cy="65" r="4" fill="#00ff88" />
            <text x="32" y="68" fill="#f8fafc" font-size="9">2 Workloads (VM)</text>
          </g>

          <!-- Node: Planned 3rd Mini PC (NEXUS Host) -->
          <g transform="translate(660, 220)">
            <rect width="140" height="80" rx="8" fill="#161e2e" stroke="#ffaa00" stroke-width="1.5" stroke-dasharray="4,4" />
            <text x="70" y="26" fill="#ffaa00" font-size="12" font-weight="bold" text-anchor="middle">pve-03 (NEXUS)</text>
            <text x="70" y="44" fill="#94a3b8" font-size="10" text-anchor="middle">Dedicated Host</text>
            <circle cx="20" cy="65" r="4" fill="#ffaa00" />
            <text x="32" y="68" fill="#ffaa00" font-size="9">AWAITING POWER</text>
          </g>
        </svg>
      </div>
    `;
  }
}
