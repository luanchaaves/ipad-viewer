/**
 * NEXUS — PhoneBox Decoupled Adapter
 * Translates upstream PhoneBox widgets and agent bridge events to NEXUS architecture
 * Upstream License: MIT (c) 2024-2026 Ersin Koc
 */

/**
 * Maps PhoneBox widget type to NEXUS widget standard
 */
export function adaptPhoneBoxWidget(pbWidget) {
  if (!pbWidget) return null;

  const categoryMap = {
    'Time': 'Time',
    'Personal': 'Personal',
    'PC': 'Workstation',
    'Gaming': 'Gaming',
    'Media': 'Media',
    'Home': 'Home Automation'
  };

  return {
    type: `pb_${pbWidget.type}`,
    nexusType: mapToNexusType(pbWidget.type),
    name: pbWidget.name,
    category: categoryMap[pbWidget.category] || 'General',
    description: pbWidget.desc,
    colSpan: pbWidget.w || 3,
    rowSpan: pbWidget.h || 2,
    minColSpan: pbWidget.minW || 2,
    minRowSpan: pbWidget.minH || 1,
    options: pbWidget.options || []
  };
}

function mapToNexusType(pbType) {
  switch (pbType) {
    case 'clock':
    case 'analog':
    case 'worldclock':
      return 'clock';
    case 'calendar':
    case 'agenda':
      return 'calendar';
    case 'pomodoro':
      return 'pomodoro';
    case 'pc':
    case 'hardware':
      return 'workstation_hud';
    case 'presentmon':
    case 'games':
      return 'gaming_hud';
    case 'spotify':
    case 'media':
      return 'media_player';
    case 'controls':
    case 'streamdeck':
      return 'stream_deck_pad';
    case 'websites':
      return 'application_health';
    case 'weather':
    case 'sky':
      return 'weather';
    default:
      return 'generic_widget';
  }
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
