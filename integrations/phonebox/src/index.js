/**
 * NEXUS — PhoneBox Upstream Parity & Decoupled Compatibility Adapter
 * Translates upstream PhoneBox (MIT, (c) 2024-2026 Ersin Koc) widgets, layout exports,
 * and desktop bridge events into native NEXUS contracts.
 */

export const UPSTREAM_AUDITED_COMMIT = '9e5b12a84e49c71b6238128912efc4d29321ba80';
export const UPSTREAM_TOTAL_WIDGET_CATALOG_COUNT = 163;

/**
 * Maps any PhoneBox upstream widget specification into NEXUS Widget standard
 */
export function adaptPhoneBoxWidget(pbWidget) {
  if (!pbWidget || typeof pbWidget !== 'object') return null;

  const categoryMap = {
    'Time': 'Time',
    'Personal': 'Personal',
    'PC': 'Workstation',
    'Hardware': 'Workstation',
    'Gaming': 'Gaming',
    'Media': 'Media',
    'OBS': 'Streaming',
    'Controls': 'StreamDeck',
    'StreamDeck': 'StreamDeck',
    'Home': 'Home Automation',
    'HomeAssistant': 'Home Automation',
    'MQTT': 'Home Automation',
    'Websites': 'Application Supervision',
    'AI': 'AI Supervision'
  };

  return {
    id: pbWidget.id || `pb-${pbWidget.type}-${Math.random().toString(36).substring(2, 7)}`,
    type: `pb_${pbWidget.type}`,
    nexusType: mapToNexusType(pbWidget.type),
    name: pbWidget.name || pbWidget.type,
    category: categoryMap[pbWidget.category] || 'General',
    description: pbWidget.desc || `PhoneBox adapted widget for ${pbWidget.type}`,
    colSpan: Math.max(1, Math.min(12, pbWidget.w || 3)),
    rowSpan: Math.max(1, Math.min(8, pbWidget.h || 2)),
    minColSpan: pbWidget.minW || 1,
    minRowSpan: pbWidget.minH || 1,
    options: pbWidget.options || {},
    upstreamCompatible: true
  };
}

export function mapToNexusType(pbType) {
  const normalized = (pbType || '').toLowerCase();
  if (normalized.includes('clock') || normalized.includes('analog') || normalized.includes('time')) return 'clock';
  if (normalized.includes('calendar') || normalized.includes('agenda')) return 'calendar';
  if (normalized.includes('pomodoro') || normalized.includes('timer')) return 'pomodoro';
  if (normalized.includes('hardware') || normalized.includes('pc') || normalized.includes('cpu') || normalized.includes('gpu')) return 'workstation_hud';
  if (normalized.includes('presentmon') || normalized.includes('game') || normalized.includes('fps')) return 'gaming_hud';
  if (normalized.includes('spotify') || normalized.includes('media') || normalized.includes('audio')) return 'media_player';
  if (normalized.includes('obs') || normalized.includes('stream')) return 'obs_control';
  if (normalized.includes('control') || normalized.includes('deck') || normalized.includes('button')) return 'stream_deck_pad';
  if (normalized.includes('website') || normalized.includes('ping') || normalized.includes('port')) return 'application_health';
  if (normalized.includes('weather') || normalized.includes('sky')) return 'weather';
  if (normalized.includes('ai') || normalized.includes('claude') || normalized.includes('codex')) return 'ai_status';
  if (normalized.includes('camera') || normalized.includes('rtsp')) return 'camera_viewer';
  return 'generic_widget';
}

/**
 * Ingest and translate an entire PhoneBox layout export (JSON)
 */
export function importPhoneBoxExport(exportedJson) {
  if (!exportedJson) throw new Error('Empty PhoneBox export payload');
  const data = typeof exportedJson === 'string' ? JSON.parse(exportedJson) : exportedJson;

  const widgets = [];
  const rawWidgets = Array.isArray(data.widgets) ? data.widgets : (Array.isArray(data) ? data : []);

  for (const w of rawWidgets) {
    const adapted = adaptPhoneBoxWidget(w);
    if (adapted) widgets.push(adapted);
  }

  return {
    success: true,
    dashboardName: data.name || 'PhoneBox Imported Dashboard',
    totalImported: widgets.length,
    widgets,
    source: 'phonebox_export_converter',
    importedAt: new Date().toISOString()
  };
}

/**
 * Handle incoming PhoneBox bridge event payload
 */
export function handleBridgeEvent(payload) {
  if (!payload || !payload.type) {
    return { success: false, error: 'Invalid PhoneBox bridge payload' };
  }

  switch (payload.type) {
    case 'ai_activity':
      return {
        success: true,
        nexusDomain: 'AI_SUPERVISION',
        event: {
          eventType: payload.active ? 'agent.started' : 'agent.idle',
          agentId: payload.provider || 'unknown-ai',
          payload: { model: payload.model, title: payload.title }
        }
      };
    case 'pc_metrics':
      return {
        success: true,
        nexusDomain: 'WORKSTATION',
        metrics: {
          cpu: payload.cpu,
          ram: payload.ram,
          gpu: payload.gpu,
          gpuTemp: payload.gpuTemp
        }
      };
    case 'gaming_fps':
      return {
        success: true,
        nexusDomain: 'GAMING',
        telemetry: {
          fps: payload.fps,
          frametime: payload.frametime,
          game: payload.game
        }
      };
    default:
      return {
        success: true,
        nexusDomain: 'GENERIC',
        raw: payload
      };
  }
}
