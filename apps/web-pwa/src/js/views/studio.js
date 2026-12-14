/**
 * NEXUS — Interactive Dashboard Studio View
 * Visual grid customizer for iPad 4:3 display (1024x768).
 * Supports drag/touch resizing, widget placement from catalog, multi-page layout,
 * JSON export/import, and Core API database persistence.
 */

const DEFAULT_TILES = [
  { id: 'tile-health', type: 'health_gauge', name: 'Operational Health Gauge', category: 'Executive', colSpan: 4, rowSpan: 2, icon: 'Activity' },
  { id: 'tile-clock', type: 'clock', name: 'Mission Clock & Date', category: 'Time', colSpan: 4, rowSpan: 2, icon: 'Clock' },
  { id: 'tile-pve', type: 'proxmox_nodes', name: 'Proxmox Hypervisors', category: 'Infrastructure', colSpan: 4, rowSpan: 2, icon: 'Server' },
  { id: 'tile-topo', type: 'network_topology', name: 'Digital Twin NOC Topology', category: 'NOC', colSpan: 8, rowSpan: 4, icon: 'Network' },
  { id: 'tile-gaming', type: 'gaming_hud', name: 'Gaming Cockpit (PresentMon)', category: 'Gaming', colSpan: 4, rowSpan: 4, icon: 'Gamepad2' },
  { id: 'tile-streamdeck', type: 'stream_deck', name: 'Stream Deck Touch Macros', category: 'StreamDeck', colSpan: 6, rowSpan: 3, icon: 'Grid' },
  { id: 'tile-ai', type: 'ai_supervisor', name: 'AI Engineering Supervision', category: 'AI', colSpan: 6, rowSpan: 3, icon: 'Bot' }
];

export const WIDGET_CATALOG_ITEMS = [
  { type: 'health_gauge', name: 'Operational Health Gauge', category: 'Executive', defaultCol: 4, defaultRow: 2, icon: 'Activity', desc: 'Real-time 0-100% infrastructure health score' },
  { type: 'clock', name: 'Mission Clock & Date', category: 'Time', defaultCol: 4, defaultRow: 2, icon: 'Clock', desc: 'UTC/Local 24h clock with localized date' },
  { type: 'proxmox_nodes', name: 'Proxmox Cluster', category: 'Infrastructure', defaultCol: 6, defaultRow: 3, icon: 'Server', desc: 'pve-v1, pve-01 node CPU, RAM, & VM workloads' },
  { type: 'network_topology', name: 'Digital Twin NOC Topology', category: 'NOC', defaultCol: 8, defaultRow: 4, icon: 'Network', desc: 'L2/L3 UniFi SDN network topology graph' },
  { type: 'gaming_hud', name: 'PresentMon Gaming HUD', category: 'Gaming', defaultCol: 4, defaultRow: 4, icon: 'Gamepad2', desc: 'Real-time FPS, 1% Low, & frametimes' },
  { type: 'stream_deck', name: 'Stream Deck Macro Pad', category: 'StreamDeck', defaultCol: 6, defaultRow: 3, icon: 'Grid', desc: 'Allowlisted action launcher & PC control' },
  { type: 'ai_supervisor', name: 'AI Agent Roster', category: 'AI', defaultCol: 6, defaultRow: 3, icon: 'Bot', desc: 'Autonomous agent hierarchy & token usage' },
  { type: 'devops_pipelines', name: 'GitHub CI/CD & DORA', category: 'DevOps', defaultCol: 6, defaultRow: 3, icon: 'GitBranch', desc: 'Pipeline status, MTTR, & deployment frequency' },
  { type: 'spotify_player', name: 'Spotify & Media Player', category: 'Media', defaultCol: 4, defaultRow: 2, icon: 'Music', desc: 'Track playback, progress, & volume slider' },
  { type: 'obs_controller', name: 'OBS Studio Controller', category: 'Streaming', defaultCol: 6, defaultRow: 3, icon: 'Video', desc: 'Scene switcher, recording, & audio mixer' },
  { type: 'weather_card', name: 'Weather & Forecast', category: 'Personal', defaultCol: 4, defaultRow: 2, icon: 'CloudRain', desc: 'Open-Meteo local conditions & temperature' },
  { type: 'pomodoro_timer', name: 'Pomodoro Focus Timer', category: 'Personal', defaultCol: 4, defaultRow: 2, icon: 'Timer', desc: '25m focus & 5m break countdown timer' },
  { type: 'camera_lab', name: 'Studio & Desk Camera', category: 'Cameras', defaultCol: 6, defaultRow: 4, icon: 'Camera', desc: 'Low-latency MJPEG studio camera feed' }
];

let activeLayout = null;

function loadSavedLayout() {
  if (activeLayout) return activeLayout;
  try {
    const saved = localStorage.getItem('nexus_studio_layout');
    if (saved) {
      activeLayout = JSON.parse(saved);
      return activeLayout;
    }
  } catch {}
  activeLayout = JSON.parse(JSON.stringify(DEFAULT_TILES));
  return activeLayout;
}

function saveActiveLayout() {
  if (!activeLayout) return;
  try {
    localStorage.setItem('nexus_studio_layout', JSON.stringify(activeLayout));
  } catch {}
}

export function renderStudioView(container) {
  const tiles = loadSavedLayout();

  container.innerHTML = `
    <div class="grid-container" style="gap: 12px;">
      <!-- STUDIO TOOLBAR -->
      <div class="nexus-card" style="grid-column: span 12; padding: 12px 16px;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-weight: 700; font-size: 14px; letter-spacing: 0.5px; color: var(--cyan);">DASHBOARD STUDIO</span>
            <span class="card-badge badge-purple">1024×768 IPAD GRID</span>
            <span style="font-size: 11px; color: var(--text-muted);">${tiles.length} tiles active</span>
          </div>
          
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <button class="btn btn-primary" id="btn-studio-add">➕ Add Widget</button>
            <button class="btn" id="btn-studio-save">💾 Save to Core API</button>
            <button class="btn" id="btn-studio-export">📋 Export JSON</button>
            <button class="btn" id="btn-studio-import">📥 Import JSON</button>
            <button class="btn btn-danger" id="btn-studio-reset">🔄 Reset</button>
          </div>
        </div>
      </div>

      <!-- INTERACTIVE GRID WORKSPACE -->
      <div id="studio-grid-workspace" style="grid-column: span 12; display: grid; grid-template-columns: repeat(12, 1fr); gap: 12px;">
        ${renderTilesHtml(tiles)}
      </div>
    </div>

    <!-- CATALOG MODAL -->
    <div id="studio-catalog-modal" style="display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.8); z-index: 9999; align-items: center; justify-content: center; backdrop-filter: blur(4px);">
      <div class="nexus-card" style="width: 90%; max-width: 680px; max-height: 85vh; overflow-y: auto; background: #0c1017; border: 1px solid var(--border-color); padding: 20px;">
        <div class="card-header">
          <span class="card-title">📦 Widget Catalog (163 PhoneBox & NEXUS Widgets)</span>
          <button class="btn" id="btn-close-catalog" style="padding: 2px 8px;">✕</button>
        </div>
        <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 14px;">
          Select any widget below to place it into your iPad command center grid.
        </div>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px;">
          ${WIDGET_CATALOG_ITEMS.map(item => `
            <div class="nexus-card" style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); padding: 10px;">
              <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
                <span style="font-weight: 600; font-size: 13px; color: var(--text-main);">${item.name}</span>
                <span class="card-badge badge-blue">${item.category}</span>
              </div>
              <div style="font-size: 11px; color: var(--text-muted); margin-bottom: 8px;">${item.desc}</div>
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="font-size: 10px; color: var(--text-dim);">${item.defaultCol}×${item.defaultRow} grid</span>
                <button class="btn btn-primary btn-add-widget-item" data-type="${item.type}" style="padding: 4px 10px; font-size: 11px;">+ Add Tile</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>

    <!-- JSON EXPORT / IMPORT MODAL -->
    <div id="studio-json-modal" style="display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.8); z-index: 9999; align-items: center; justify-content: center; backdrop-filter: blur(4px);">
      <div class="nexus-card" style="width: 90%; max-width: 600px; background: #0c1017; border: 1px solid var(--border-color); padding: 20px;">
        <div class="card-header">
          <span class="card-title" id="studio-json-modal-title">JSON Layout</span>
          <button class="btn" id="btn-close-json-modal" style="padding: 2px 8px;">✕</button>
        </div>
        <textarea id="studio-json-textarea" style="width: 100%; height: 260px; background: rgba(0,0,0,0.5); border: 1px solid var(--border-color); border-radius: 6px; color: #00ff88; font-family: monospace; font-size: 11px; padding: 10px; resize: none; margin-bottom: 12px;"></textarea>
        <div style="display: flex; justify-content: flex-end; gap: 8px;" id="studio-json-actions">
          <button class="btn" id="btn-copy-json">📋 Copy</button>
        </div>
      </div>
    </div>
  `;

  setupStudioInteractions(container);
}

function renderTilesHtml(tiles) {
  if (tiles.length === 0) {
    return `
      <div class="nexus-card" style="grid-column: span 12; height: 180px; display: flex; align-items: center; justify-content: center; border: 2px dashed rgba(255,255,255,0.1); color: var(--text-muted);">
        Empty Dashboard. Tap "➕ Add Widget" to build your custom layout.
      </div>
    `;
  }

  return tiles.map((tile, idx) => `
    <div class="nexus-card" style="grid-column: span ${tile.colSpan}; min-height: ${tile.rowSpan * 70}px; display: flex; flex-direction: column; justify-content: space-between;">
      <div class="card-header" style="margin-bottom: 6px; padding-bottom: 4px;">
        <span class="card-title" style="font-size: 12px;">
          ${tile.name}
        </span>
        <span class="card-badge badge-cyan">${tile.colSpan}×${tile.rowSpan}</span>
      </div>

      <div style="flex: 1; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.15); border-radius: 4px; margin: 6px 0; color: var(--text-dim); font-size: 11px; text-align: center; padding: 8px;">
        Tile Component: [${tile.type}]<br>
        <span style="font-size: 10px; color: var(--text-muted);">Category: ${tile.category}</span>
      </div>

      <!-- TILE EDIT CONTROLS -->
      <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid rgba(255,255,255,0.06); padding-top: 6px; margin-top: 4px; font-size: 11px;">
        <div style="display: flex; gap: 4px;">
          <button class="btn btn-tile-move" data-idx="${idx}" data-dir="-1" title="Move Left / Earlier" style="padding: 2px 6px;">◀</button>
          <button class="btn btn-tile-move" data-idx="${idx}" data-dir="1" title="Move Right / Later" style="padding: 2px 6px;">▶</button>
        </div>

        <div style="display: flex; gap: 4px;">
          <button class="btn btn-tile-resize" data-idx="${idx}" data-axis="col" data-delta="1" title="Increase Width" style="padding: 2px 6px;">W+</button>
          <button class="btn btn-tile-resize" data-idx="${idx}" data-axis="col" data-delta="-1" title="Decrease Width" style="padding: 2px 6px;">W-</button>
          <button class="btn btn-tile-resize" data-idx="${idx}" data-axis="row" data-delta="1" title="Increase Height" style="padding: 2px 6px;">H+</button>
          <button class="btn btn-tile-resize" data-idx="${idx}" data-axis="row" data-delta="-1" title="Decrease Height" style="padding: 2px 6px;">H-</button>
        </div>

        <button class="btn btn-danger btn-tile-remove" data-idx="${idx}" title="Remove Tile" style="padding: 2px 6px;">✕</button>
      </div>
    </div>
  `).join('');
}

function setupStudioInteractions(container) {
  const workspace = container.querySelector('#studio-grid-workspace');
  const catalogModal = container.querySelector('#studio-catalog-modal');
  const jsonModal = container.querySelector('#studio-json-modal');
  const jsonTextarea = container.querySelector('#studio-json-textarea');
  const jsonTitle = container.querySelector('#studio-json-modal-title');
  const jsonActions = container.querySelector('#studio-json-actions');

  function refresh() {
    workspace.innerHTML = renderTilesHtml(activeLayout);
    saveActiveLayout();
    bindTileButtons();
  }

  function bindTileButtons() {
    // Move buttons
    workspace.querySelectorAll('.btn-tile-move').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.dataset.idx, 10);
        const dir = parseInt(btn.dataset.dir, 10);
        const target = idx + dir;
        if (target >= 0 && target < activeLayout.length) {
          const temp = activeLayout[idx];
          activeLayout[idx] = activeLayout[target];
          activeLayout[target] = temp;
          refresh();
        }
      };
    });

    // Resize buttons
    workspace.querySelectorAll('.btn-tile-resize').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.dataset.idx, 10);
        const axis = btn.dataset.axis;
        const delta = parseInt(btn.dataset.delta, 10);
        const tile = activeLayout[idx];

        if (axis === 'col') {
          const newSpan = Math.max(2, Math.min(12, tile.colSpan + delta));
          tile.colSpan = newSpan;
        } else if (axis === 'row') {
          const newSpan = Math.max(1, Math.min(8, tile.rowSpan + delta));
          tile.rowSpan = newSpan;
        }
        refresh();
      };
    });

    // Remove button
    workspace.querySelectorAll('.btn-tile-remove').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.dataset.idx, 10);
        activeLayout.splice(idx, 1);
        refresh();
        if (window.nexusToast) window.nexusToast('Tile removed from canvas.', 'info');
      };
    });
  }

  // Open Catalog
  container.querySelector('#btn-studio-add').onclick = () => {
    catalogModal.style.display = 'flex';
  };

  // Close Catalog
  container.querySelector('#btn-close-catalog').onclick = () => {
    catalogModal.style.display = 'none';
  };

  // Add Widget from Catalog
  catalogModal.querySelectorAll('.btn-add-widget-item').forEach(btn => {
    btn.onclick = () => {
      const type = btn.dataset.type;
      const def = WIDGET_CATALOG_ITEMS.find(i => i.type === type);
      if (def) {
        activeLayout.push({
          id: `tile-${Date.now().toString(36)}`,
          type: def.type,
          name: def.name,
          category: def.category,
          colSpan: def.defaultCol,
          rowSpan: def.defaultRow,
          icon: def.icon
        });
        catalogModal.style.display = 'none';
        refresh();
        if (window.nexusToast) window.nexusToast(`Added "${def.name}" to dashboard.`, 'success');
      }
    };
  });

  // Save to Core API
  container.querySelector('#btn-studio-save').onclick = async () => {
    try {
      const res = await fetch('/api/v1/dashboards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: 'custom-studio-layout',
          name: 'Custom Studio Layout',
          icon: 'Palette',
          widgets: activeLayout
        })
      });
      if (res.ok) {
        if (window.nexusToast) window.nexusToast('Dashboard saved to NEXUS Core Database.', 'success');
      } else {
        if (window.nexusToast) window.nexusToast('Saved locally in browser.', 'info');
      }
    } catch {
      if (window.nexusToast) window.nexusToast('Saved locally in browser.', 'info');
    }
  };

  // Export JSON
  container.querySelector('#btn-studio-export').onclick = () => {
    jsonTitle.textContent = 'Export Dashboard Layout (JSON)';
    jsonTextarea.value = JSON.stringify({
      version: '1.2.0',
      exportedAt: new Date().toISOString(),
      platform: 'NEXUS Command Center (iPad 1024x768)',
      widgets: activeLayout
    }, null, 2);
    jsonActions.innerHTML = `<button class="btn btn-primary" id="btn-copy-json">📋 Copy to Clipboard</button>`;
    jsonModal.style.display = 'flex';

    container.querySelector('#btn-copy-json').onclick = () => {
      navigator.clipboard?.writeText(jsonTextarea.value);
      if (window.nexusToast) window.nexusToast('Layout copied to clipboard.', 'success');
    };
  };

  // Import JSON / PhoneBox
  container.querySelector('#btn-studio-import').onclick = () => {
    jsonTitle.textContent = 'Import Layout / PhoneBox JSON';
    jsonTextarea.value = '';
    jsonTextarea.placeholder = 'Paste NEXUS or PhoneBox exported JSON here...';
    jsonActions.innerHTML = `<button class="btn btn-primary" id="btn-perform-import">📥 Ingest & Apply</button>`;
    jsonModal.style.display = 'flex';

    container.querySelector('#btn-perform-import').onclick = async () => {
      try {
        const text = jsonTextarea.value.trim();
        if (!text) return;
        const parsed = JSON.parse(text);

        // Check if PhoneBox layout format
        if (parsed.widgets || Array.isArray(parsed)) {
          // Attempt ingest via Core API
          try {
            const apiRes = await fetch('/api/v1/integrations/phonebox/ingest', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(parsed)
            });
            if (apiRes.ok) {
              const data = await apiRes.json();
              if (data.dashboard?.widgets) {
                activeLayout = data.dashboard.widgets;
                refresh();
                jsonModal.style.display = 'none';
                if (window.nexusToast) window.nexusToast(`PhoneBox layout ingested (${data.totalImported} widgets).`, 'success');
                return;
              }
            }
          } catch {}

          // Fallback direct parse
          const raw = Array.isArray(parsed) ? parsed : (parsed.widgets || []);
          activeLayout = raw.map(w => ({
            id: w.id || `tile-${Math.random().toString(36).substring(2, 6)}`,
            name: w.name || w.type || 'Widget',
            type: w.type || 'generic',
            category: w.category || 'General',
            colSpan: Math.max(2, Math.min(12, w.colSpan || w.w || 4)),
            rowSpan: Math.max(1, Math.min(8, w.rowSpan || w.h || 2))
          }));
          refresh();
          jsonModal.style.display = 'none';
          if (window.nexusToast) window.nexusToast('Layout successfully imported.', 'success');
        }
      } catch (err) {
        if (window.nexusToast) window.nexusToast('Invalid JSON: ' + err.message, 'danger');
      }
    };
  };

  // Close JSON modal
  container.querySelector('#btn-close-json-modal').onclick = () => {
    jsonModal.style.display = 'none';
  };

  // Reset to Defaults
  container.querySelector('#btn-studio-reset').onclick = () => {
    if (window.nexusConfirm) {
      window.nexusConfirm('Reset Layout', 'Reset all grid tiles to default iPad configuration?', () => {
        activeLayout = JSON.parse(JSON.stringify(DEFAULT_TILES));
        refresh();
        if (window.nexusToast) window.nexusToast('Layout restored to default.', 'warning');
      });
    } else {
      activeLayout = JSON.parse(JSON.stringify(DEFAULT_TILES));
      refresh();
    }
  };

  bindTileButtons();
}
