/**
 * NEXUS — Widget Registry & iPad 4:3 Grid Engine
 */

export const WIDGET_CATALOG = {
  CLOCK: {
    type: 'clock',
    name: 'Mission Clock & Date',
    category: 'Time',
    defaultColSpan: 4,
    defaultRowSpan: 2,
    minColSpan: 2,
    minRowSpan: 1
  },
  HEALTH_GAUGE: {
    type: 'health_gauge',
    name: 'Operational Health Gauge',
    category: 'Executive',
    defaultColSpan: 4,
    defaultRowSpan: 2,
    minColSpan: 3,
    minRowSpan: 2
  },
  PROXMOX_NODES: {
    type: 'proxmox_nodes',
    name: 'Proxmox Hypervisors',
    category: 'Infrastructure',
    defaultColSpan: 6,
    defaultRowSpan: 3,
    minColSpan: 4,
    minRowSpan: 2
  },
  NETWORK_TOPOLOGY: {
    type: 'network_topology',
    name: 'Digital Twin L2/L3 Topology',
    category: 'NOC',
    defaultColSpan: 12,
    defaultRowSpan: 4,
    minColSpan: 6,
    minRowSpan: 3
  },
  GAMING_HUD: {
    type: 'gaming_hud',
    name: 'Gaming Cockpit (PresentMon)',
    category: 'Gaming',
    defaultColSpan: 8,
    defaultRowSpan: 3,
    minColSpan: 4,
    minRowSpan: 2
  },
  AI_COMMAND_STREAM: {
    type: 'ai_command_stream',
    name: 'Multi-Agent Hierarchy & Stream',
    category: 'AI',
    defaultColSpan: 6,
    defaultRowSpan: 3,
    minColSpan: 4,
    minRowSpan: 2
  },
  STREAM_DECK_PAD: {
    type: 'stream_deck_pad',
    name: 'Tactile Stream Deck Pad',
    category: 'Stream Deck',
    defaultColSpan: 6,
    defaultRowSpan: 3,
    minColSpan: 3,
    minRowSpan: 2
  },
  INCIDENT_TRIAGE: {
    type: 'incident_triage',
    name: 'Active Incidents & Runbooks',
    category: 'Incident',
    defaultColSpan: 6,
    defaultRowSpan: 3,
    minColSpan: 4,
    minRowSpan: 2
  },
  CAMERA_FEED: {
    type: 'camera_feed',
    name: 'IP Camera Stream (RTSP-MJPEG)',
    category: 'Personal',
    defaultColSpan: 4,
    defaultRowSpan: 3,
    minColSpan: 3,
    minRowSpan: 2
  }
};

/**
 * Grid Mathematics for 9.7" Retina 2048x1536 (4:3 aspect ratio)
 * Standard base grid: 12 columns x 6 rows in landscape
 */
export function calculateGridCell({
  viewportWidth = 1024, // CSS logical pixels on 2x retina
  viewportHeight = 768,
  columns = 12,
  rows = 6,
  gutterPx = 12,
  paddingPx = 16
}) {
  const availableWidth = viewportWidth - (paddingPx * 2) - (gutterPx * (columns - 1));
  const availableHeight = viewportHeight - (paddingPx * 2) - (gutterPx * (rows - 1));

  const cellWidth = Math.floor(availableWidth / columns);
  const cellHeight = Math.floor(availableHeight / rows);

  return {
    cellWidth,
    cellHeight,
    gutterPx,
    paddingPx,
    columns,
    rows
  };
}
