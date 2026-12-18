/**
 * NEXUS AURA — Control Deck, Now Playing (GSMTC), Discord Center & NVIDIA Capture
 * Rebuilt to match the NEXUS Control Deck executive layout:
 * - Permanent Now Playing hero widget on main screen
 * - 4x2 Quick Controls touch grid with SVG icons & semantic accent bars
 * - Compact Windows Core Audio slider (protected from heartbeat overwrite while dragging!)
 * - Balanced Favorite Apps grid with crisp local SVG logos
 * - Real command ACK state machine: PENDING -> DISPATCHED -> EXECUTED | FAILED | EXPIRED | REJECTED
 * - Non-destructive updateUltimateControlInPlace()
 */
import { esc, pill } from './utils.js';

function fmtTimeSec(s) {
  if (typeof s !== 'number' || !Number.isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

const DECK_ICONS = {
  audio: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  audioMuted: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
  mic: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>',
  micMuted: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>',
  record: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>',
  replay: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><polygon points="10 9 15 12 10 15 10 9"/></svg>',
  screenshot: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
  discord: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>',
  focus: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  lock: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  music: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  prev: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/></svg>',
  next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>',
  play: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
  pause: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>'
};

// Crisp local SVG app badges (zero external hotlinks, iPadOS 16 native)
function appLogoSvg(appKey) {
  const badges = {
    vscode: { bg: '#007ACC', glyph: '<path d="M16.5 4.5L9 11.2 5.2 8.3 3.5 9.6 7 12l-3.5 2.4 1.7 1.3L9 12.8l7.5 6.7 3.5-1.6V6.1z" fill="#fff"/>' },
    discord: { bg: '#5865F2', glyph: '<path d="M8.5 9.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm7 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z" fill="#fff"/><path d="M18.2 6.8A13 13 0 0 0 15 5.8l-.4.8a11 11 0 0 0-5.2 0L9 5.8a13 13 0 0 0-3.2 1C3.8 9.8 3.3 12.7 3.5 15.6a13 13 0 0 0 4 2l.9-1.4a8 8 0 0 1-1.3-.6l.3-.3a9.2 9.2 0 0 0 9.2 0l.3.3a8 8 0 0 1-1.3.6l.9 1.4a13 13 0 0 0 4-2c.3-3.3-.5-6.2-2.3-8.8z" stroke="#fff" stroke-width="1.3" fill="none"/>' },
    steam: { bg: '#1B2838', glyph: '<circle cx="15" cy="9" r="3" stroke="#66C0F4" stroke-width="1.8" fill="none"/><circle cx="9.5" cy="15" r="2.2" stroke="#fff" stroke-width="1.8" fill="none"/><line x1="11.3" y1="13.5" x2="13.2" y2="11.2" stroke="#66C0F4" stroke-width="2"/>' },
    spotify: { bg: '#1DB954', glyph: '<path d="M6.5 9.5c3.5-1 7.8-.8 11 .8M7.3 13c2.9-.8 6.4-.6 9.1.7M8.2 16.2c2.2-.5 4.9-.4 7 .6" stroke="#090C16" stroke-width="1.9" stroke-linecap="round" fill="none"/>' },
    antigravity: { bg: '#8075F5', glyph: '<circle cx="12" cy="12" r="5.5" stroke="#fff" stroke-width="1.6" fill="none"/><ellipse cx="12" cy="12" rx="9" ry="3.4" transform="rotate(-25 12 12)" stroke="#43C9EF" stroke-width="1.5" fill="none"/>' },
    claude: { bg: '#D97757', glyph: '<path d="M12 5v14M5 12h14M7 7l10 10M17 7L7 17" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/>' },
    chatgpt: { bg: '#10A37F', glyph: '<circle cx="12" cy="12" r="5.5" stroke="#fff" stroke-width="1.7" fill="none"/><path d="M12 6.5v11M7.2 9.2l9.6 5.6M16.8 9.2l-9.6 5.6" stroke="#fff" stroke-width="1.4"/>' },
    chrome: { bg: '#4285F4', glyph: '<circle cx="12" cy="12" r="3.4" fill="#fff"/><circle cx="12" cy="12" r="6.8" stroke="#F4B86A" stroke-width="1.9" fill="none"/>' },
    edge: { bg: '#0EA5E9', glyph: '<path d="M17.5 14.5A6 6 0 1 1 12 6a5.2 5.2 0 0 1 5.2 5.2H11" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/>' },
    terminal: { bg: '#334155', glyph: '<polyline points="7 9 10.5 12 7 15" stroke="#45D4A4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><line x1="12.5" y1="15" x2="17" y2="15" stroke="#fff" stroke-width="2" stroke-linecap="round"/>' },
    explorer: { bg: '#F59E0B', glyph: '<path d="M4 7.5A1.5 1.5 0 0 1 5.5 6H10l1.6 1.8H18.5A1.5 1.5 0 0 1 20 9.3v7.2A1.5 1.5 0 0 1 18.5 18h-13A1.5 1.5 0 0 1 4 16.5z" fill="#fff"/>' },
    calculator: { bg: '#64748B', glyph: '<rect x="6" y="4.5" width="12" height="15" rx="2" stroke="#fff" stroke-width="1.7" fill="none"/><rect x="8.5" y="7" width="7" height="2.6" rx="0.8" fill="#43C9EF"/><circle cx="9.5" cy="13" r="1" fill="#fff"/><circle cx="12" cy="13" r="1" fill="#fff"/><circle cx="14.5" cy="13" r="1" fill="#fff"/><circle cx="9.5" cy="16" r="1" fill="#fff"/><circle cx="12" cy="16" r="1" fill="#fff"/><circle cx="14.5" cy="16" r="1" fill="#45D4A4"/>' }
  };
  const b = badges[appKey] || { bg: '#475569', glyph: '<rect x="7" y="7" width="10" height="10" rx="2" fill="#fff"/>' };
  return `<span style="width:40px; height:40px; border-radius:12px; background:${b.bg}; display:inline-flex; align-items:center; justify-content:center; box-shadow:0 4px 12px ${b.bg}44; flex-shrink:0;"><svg width="24" height="24" viewBox="0 0 24 24">${b.glyph}</svg></span>`;
}

// Authentic 8-state command lifecycle (differentiates delivery from real OS confirmation)
const CMD_STATUS_META = {
  PENDING:     { label: 'ENFILEIRADO (PENDING)', tone: 'amber' },
  DELIVERED:   { label: 'ENTREGUE AO AGENTE (DELIVERED)', tone: 'glacier' },
  DISPATCHED:  { label: 'ENVIANDO...', tone: 'glacier' },
  EXECUTING:   { label: 'EXECUTANDO NO WINDOWS', tone: 'iris' },
  CONFIRMED:   { label: 'CONFIRMADO NO WINDOWS', tone: 'jade' },
  EXECUTED:    { label: 'CONFIRMADO NO WINDOWS', tone: 'jade' },
  FAILED:      { label: 'FALHOU', tone: 'crimson' },
  REJECTED:    { label: 'NEGADO', tone: 'crimson' },
  DENIED:      { label: 'NEGADO', tone: 'crimson' },
  EXPIRED:     { label: 'EXPIRADO (TTL)', tone: 'amber' },
  UNSUPPORTED: { label: 'INDISPONÍVEL', tone: 'muted' }
};

const DECK_PROFILES = {
  work:   { label: 'Trabalho',        apps: ['chrome', 'vscode', 'explorer', 'calculator', 'antigravity', 'claude', 'chatgpt', 'spotify'] },
  gaming: { label: 'Gaming',          apps: ['steam', 'discord', 'spotify', 'nvidia_app', 'chrome', 'explorer'] },
  dev:    { label: 'Desenvolvimento', apps: ['vscode', 'antigravity', 'claude', 'chatgpt', 'terminal', 'chrome', 'explorer'] },
  custom: { label: 'Personalizado',   apps: null }
};

export function renderUltimateControlDeck(stage, { deckData, controlState, discordData, userRole, api, app, onNavigate }) {
  let cs = controlState || {};
  let disc = discordData || {};
  const pages = Array.isArray(deckData?.pages) && deckData.pages.length > 0 ? deckData.pages : [];
  const isAdmin = userRole === 'ADMIN';

  const persisted = app?.viewState || {};
  let activeSection = persisted.ctrlSec || stage._ctrlSec || 'deck';
  let activeProfile = persisted.ctrlProfile || stage._ctrlProfile || 'custom';
  let selectedSessionId = persisted.ctrlMediaSess || stage._ctrlMediaSess || cs.media?.activeSession?.sessionId || null;
  let lastCmd = null; // { status, label, message, commandId, responseMs, at }

  const refreshStateInBackground = async () => {
    try {
      const fresh = await api.get('/control/state');
      if (fresh) {
        cs = fresh;
        stage._lastControlState = fresh;
      }
    } catch {}
  };

  const dispatchControl = async (actionKey, params = {}, label = actionKey) => {
    lastCmd = { status: 'DISPATCHED', label, message: `Enviando '${label}' ao PC-LUAN via HTTPS...`, commandId: null, responseMs: null, at: new Date().toLocaleTimeString('pt-BR') };
    paint();
    try {
      const r = await api.post('/control/dispatch', { actionKey, params });
      const rawSt = String(r?.status || (r?.confirmed ? 'CONFIRMED' : 'FAILED')).toUpperCase();
      let finalStatus = CMD_STATUS_META[rawSt] ? rawSt : (r?.confirmed ? 'CONFIRMED' : 'FAILED');
      let finalMsg = r?.message || r?.error || '';
      const cmdId = r?.commandId || null;
      let respMs = r?.responseMs ?? null;

      // If still in-flight (PENDING/DELIVERED/EXECUTING), poll control/state up to 5 times to observe real OS confirmation
      if (['PENDING', 'DELIVERED', 'EXECUTING'].includes(finalStatus) && cmdId) {
        lastCmd = { status: finalStatus, label, message: `${finalMsg || 'Aguardando confirmação real do Windows Agent...'}`, commandId: cmdId, responseMs: respMs, at: new Date().toLocaleTimeString('pt-BR') };
        paint();
        for (let attempt = 0; attempt < 5; attempt++) {
          await new Promise(res => setTimeout(res, 900));
          if (!stage.isConnected) return;
          await refreshStateInBackground();
          const rec = (cs.recentCommands || []).find(c => c.commandId === cmdId);
          if (rec && rec.status && !['PENDING', 'DELIVERED', 'EXECUTING'].includes(rec.status)) {
            finalStatus = CMD_STATUS_META[rec.status] ? rec.status : 'CONFIRMED';
            finalMsg = rec.result?.message || rec.result?.error || `Estado: ${rec.status}`;
            respMs = rec.responseMs ?? rec.result?.responseMs ?? respMs;
            break;
          }
        }
      } else {
        await refreshStateInBackground();
      }

      lastCmd = {
        status: finalStatus,
        label,
        message: finalMsg || (finalStatus === 'CONFIRMED' ? `Confirmado pelo Windows: ${label}` : `Estado: ${finalStatus}`),
        commandId: cmdId,
        responseMs: respMs,
        at: new Date().toLocaleTimeString('pt-BR')
      };
    } catch (err) {
      lastCmd = { status: 'FAILED', label, message: err.message || 'Falha de comunicação com Core API', commandId: null, responseMs: null, at: new Date().toLocaleTimeString('pt-BR') };
    }
    if (stage.isConnected) paint();
  };

  const paint = () => {
    stage._ctrlSec = activeSection;
    stage._ctrlProfile = activeProfile;
    stage._ctrlMediaSess = selectedSessionId;
    if (app?.viewState) {
      app.viewState.ctrlSec = activeSection;
      app.viewState.ctrlProfile = activeProfile;
      app.viewState.ctrlMediaSess = selectedSessionId;
    }

    const audio = cs.audio || {};
    const media = cs.media || {};
    const capture = cs.capture || {};
    const online = Boolean(cs.online);
    const killOn = Boolean(cs.killSwitch);
    const agentCtrlOn = Boolean(cs.agentControlEnabled);
    const canExec = online && !killOn && agentCtrlOn;
    const sessions = Array.isArray(media.sessions) ? media.sessions : [];
    const curMedia = sessions.find(s => s.sessionId === selectedSessionId) || media.activeSession || sessions[0] || null;
    const caps = curMedia?.capabilities || {};
    const mediaPct = curMedia && curMedia.durationSec > 0 ? Math.min(100, Math.round((curMedia.positionSec / curMedia.durationSec) * 100)) : 0;
    const hks = capture.hotkeys || {};
    const appsPage = pages[0] || { name: 'Favoritos', buttons: [] };
    const defaultFavApps = (appsPage.buttons || []).filter(b => b.actionKey === 'action.app.launch');
    const allKnownApps = [
      ...defaultFavApps,
      { label: 'Explorador', actionKey: 'action.app.launch', params: { app: 'explorer' } },
      { label: 'Calculadora', actionKey: 'action.app.launch', params: { app: 'calculator' } }
    ].filter((b, idx, arr) => arr.findIndex(x => x.params?.app === b.params?.app) === idx);
    const profSpec = DECK_PROFILES[activeProfile] || DECK_PROFILES.custom;
    const favApps = profSpec.apps
      ? profSpec.apps.map(k => allKnownApps.find(a => a.params?.app === k) || { label: k, actionKey: 'action.app.launch', params: { app: k } })
      : allKnownApps;

    const cmdBarHtml = lastCmd ? (() => {
      const sm = CMD_STATUS_META[lastCmd.status] || CMD_STATUS_META.PENDING;
      return `
        <div id="ctrl-cmd-status" class="aura-card" style="padding:10px 14px; margin-bottom:12px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; border-color:${sm.tone === 'jade' ? 'rgba(69,212,164,0.45)' : (sm.tone === 'crimson' ? 'rgba(251,113,133,0.5)' : 'rgba(67,201,239,0.4)')};">
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            ${pill(sm.label, sm.tone)}
            <span style="font-size:13px;"><strong>${esc(lastCmd.label)}:</strong> ${esc(lastCmd.message)}</span>
          </div>
          <span class="aura-sub aura-mono" style="font-size:11px;">${esc(lastCmd.at)}${lastCmd.commandId ? ` · ${esc(lastCmd.commandId)}` : ''}</span>
        </div>
      `;
    })() : '';

    const quickTiles = [
      { id: 'qt-audio', label: audio.muted ? 'Áudio Mutado' : 'Áudio', icon: audio.muted ? DECK_ICONS.audioMuted : DECK_ICONS.audio, accent: audio.muted ? '#FB7185' : '#43C9EF', actionKey: 'action.audio.mute', params: {}, disabled: !canExec || !audio.available },
      { id: 'qt-mic', label: audio.micMuted ? 'Mic Mutado' : 'Microfone', icon: audio.micMuted ? DECK_ICONS.micMuted : DECK_ICONS.mic, accent: audio.micMuted ? '#FB7185' : '#45D4A4', actionKey: 'action.audio.mic_mute', params: {}, disabled: !canExec || !audio.micAvailable },
      { id: 'qt-rec', label: 'Gravar', icon: DECK_ICONS.record, accent: '#E87FC2', actionKey: 'action.capture.record_toggle', params: {}, disabled: !canExec || !hks.recordToggle },
      { id: 'qt-replay', label: 'Replay', icon: DECK_ICONS.replay, accent: '#84CC16', actionKey: 'action.capture.instant_replay', params: {}, disabled: !canExec || !hks.instantReplaySave },
      { id: 'qt-shot', label: 'Screenshot', icon: DECK_ICONS.screenshot, accent: '#8075F5', actionKey: 'action.capture.screenshot', params: {}, disabled: !canExec || !hks.screenshot },
      { id: 'qt-disc', label: 'Discord', icon: DECK_ICONS.discord, accent: '#6366F1', actionKey: 'action.app.launch', params: { app: 'discord' }, disabled: !canExec },
      { id: 'qt-focus', label: 'Modo foco', icon: DECK_ICONS.focus, accent: '#F4B86A', actionKey: 'action.focus.toggle', params: {}, disabled: !canExec },
      { id: 'qt-lock', label: 'Bloquear PC', sub: 'Suspenso (P0)', icon: DECK_ICONS.lock, accent: '#64748B', actionKey: 'action.workstation.lock', params: {}, disabled: true }
    ];

    let sectionHtml = '';
    if (activeSection === 'deck') {
      sectionHtml = `
        <div id="ctrl-panel-deck" style="display:flex; flex-direction:column; gap:14px;">
          <!-- PERMANENT NOW PLAYING HERO WIDGET -->
          <div class="aura-card elevated" style="padding:16px 20px; background:linear-gradient(135deg, rgba(69,212,164,0.08), rgba(15,23,42,0.86));">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap;">
              <div style="display:flex; align-items:center; gap:14px; min-width:0; flex:1;">
                <div style="width:58px; height:58px; border-radius:12px; overflow:hidden; background:rgba(255,255,255,0.06); display:flex; align-items:center; justify-content:center; border:1px solid rgba(255,255,255,0.1); flex-shrink:0; color:var(--aura-jade);">
                  ${curMedia?.thumbnail ? `<img src="${esc(curMedia.thumbnail)}" alt="Capa" style="width:100%; height:100%; object-fit:cover;">` : DECK_ICONS.music}
                </div>
                <div style="min-width:0;">
                  <div style="font-size:10px; font-weight:700; letter-spacing:0.08em; color:var(--aura-jade); text-transform:uppercase;">
                    ${curMedia ? `NOW PLAYING · ${esc(curMedia.playbackStatus)}` : 'NOW PLAYING · STANDBY'}
                  </div>
                  <div id="ctrl-np-title" style="font-size:17px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:2px;">
                    ${curMedia ? esc(curMedia.title || 'Mídia em reprodução') : 'Nenhuma sessão multimídia ativa'}
                  </div>
                  <div id="ctrl-np-sub" class="aura-sub" style="font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    ${curMedia ? `${esc(curMedia.artist || 'N/D')} · ${esc(curMedia.appName)}` : 'Spotify ou YouTube no PC-LUAN aparecerão automaticamente via GSMTC'}
                  </div>
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:12px;">
                <button type="button" data-media-op="previous" class="aura-btn" style="min-width:44px; min-height:44px; padding:0;" title="Faixa anterior" ${(!canExec || !curMedia || !caps.canPrev) ? 'disabled' : ''}>${DECK_ICONS.prev}</button>
                <button type="button" data-media-op="play_pause" style="width:48px; height:48px; border-radius:50%; border:none; background:${curMedia && canExec ? '#45D4A4' : 'rgba(255,255,255,0.1)'}; color:${curMedia && canExec ? '#090C16' : 'var(--aura-muted)'}; display:inline-flex; align-items:center; justify-content:center; cursor:${curMedia && canExec ? 'pointer' : 'not-allowed'};" title="Play / Pause" ${(!canExec || !curMedia) ? 'disabled' : ''}>${curMedia?.playbackStatus === 'PLAYING' ? DECK_ICONS.pause : DECK_ICONS.play}</button>
                <button type="button" data-media-op="next" class="aura-btn" style="min-width:44px; min-height:44px; padding:0;" title="Próxima faixa" ${(!canExec || !curMedia || !caps.canNext) ? 'disabled' : ''}>${DECK_ICONS.next}</button>
              </div>
            </div>
            <div style="margin-top:12px; height:4px; border-radius:999px; background:rgba(255,255,255,0.1); overflow:hidden;">
              <div id="ctrl-np-bar" style="width:${mediaPct}%; height:100%; background:linear-gradient(90deg, #45D4A4, #43C9EF); transition:width 350ms linear;"></div>
            </div>
          </div>

          <!-- CONTROLES RÁPIDOS — BALANCED 4x2 TOUCH GRID -->
          <div>
            <div class="aura-sub" style="font-size:11px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; margin-bottom:8px;">CONTROLES RÁPIDOS</div>
            <div style="display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:10px;">
              ${quickTiles.map(t => `
                <button type="button" id="${t.id}" data-quick-action="${esc(t.actionKey)}" data-quick-params='${esc(JSON.stringify(t.params))}' data-quick-label="${esc(t.label)}" ${t.disabled ? 'disabled' : ''} class="aura-card interactive" style="
                  align-items:center; justify-content:center; text-align:center; gap:7px; padding:14px 8px 12px; min-height:92px;
                  opacity:${t.disabled ? '0.45' : '1'}; cursor:${t.disabled ? 'not-allowed' : 'pointer'}; position:relative;
                ">
                  <span style="color:${t.accent}; display:inline-flex;">${t.icon}</span>
                  <span style="font-size:13px; font-weight:600; color:var(--aura-pearl);">${esc(t.label)}</span>
                  ${t.sub ? `<span style="font-size:10px; color:var(--aura-amber);">${esc(t.sub)}</span>` : ''}
                  <span style="width:26px; height:3px; border-radius:999px; background:${t.accent}; opacity:0.85;"></span>
                </button>
              `).join('')}
            </div>
          </div>

          <!-- AUDIO CENTER — COMPACT PROFESSIONAL VOLUME + TOUCH STEP CONTROLS -->
          <div class="aura-card" style="padding:14px 18px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px; flex-wrap:wrap;">
              <div style="display:flex; align-items:center; gap:8px; font-weight:600; font-size:14px;">
                <span style="color:var(--aura-glacier); display:inline-flex;">${DECK_ICONS.audio}</span>
                <span>Audio Center · Volume do sistema</span>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <button type="button" data-quick-action="action.audio.step_volume" data-quick-params='{"delta":-5}' data-quick-label="Volume -5%" class="aura-btn" style="min-width:44px; min-height:38px; padding:0 10px; font-weight:700;" ${(!canExec || !audio.available) ? 'disabled' : ''}>-5%</button>
                <span id="ctrl-vol-val" class="aura-mono" style="font-weight:700; color:var(--aura-glacier); font-size:15px; min-width:44px; text-align:center;">${audio.volumePct != null ? `${audio.volumePct}%` : 'N/D'}</span>
                <button type="button" data-quick-action="action.audio.step_volume" data-quick-params='{"delta":5}' data-quick-label="Volume +5%" class="aura-btn" style="min-width:44px; min-height:38px; padding:0 10px; font-weight:700;" ${(!canExec || !audio.available) ? 'disabled' : ''}>+5%</button>
              </div>
            </div>
            <input id="ctrl-vol-slider" type="range" min="0" max="100" value="${audio.volumePct ?? 50}" ${(!canExec || !audio.available) ? 'disabled' : ''} style="width:100%; accent-color:#43C9EF; height:28px; cursor:pointer;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px; flex-wrap:wrap; gap:6px;">
              <span class="aura-sub" style="font-size:12px;">Saída: ${esc(audio.outputDevice || 'Indisponível')}</span>
              <span class="aura-sub" style="font-size:12px;">Entrada: ${esc(audio.inputDevice || 'N/D')} (${audio.micMuted ? 'Mutado' : 'Ativo'})</span>
            </div>
          </div>

          <!-- PROFILES + APLICATIVOS FAVORITOS — TOUCH-FIRST LOGO GRID -->
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
              <div class="aura-sub" style="font-size:11px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase;">APLICATIVOS & PERFIL ATIVO</div>
              <div class="aura-segmented" id="ctrl-profiles">
                ${Object.entries(DECK_PROFILES).map(([pk, pv]) => `<button type="button" data-ctrl-prof="${pk}" class="aura-seg-btn ${activeProfile === pk ? 'active' : ''}" style="min-height:34px; font-size:11.5px; padding:0 10px;">${esc(pv.label)}</button>`).join('')}
              </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(156px, 1fr)); gap:10px;">
              ${favApps.map(btn => {
                const appKey = btn.params?.app || '';
                const meta = (cs.installedApps || []).find(a => a.key === appKey);
                const unavailable = meta && !meta.available;
                const dis = !canExec || unavailable;
                return `
                  <button type="button" data-quick-action="action.app.launch" data-quick-params='${esc(JSON.stringify({ app: appKey }))}' data-quick-label="${esc(btn.label)}" ${dis ? 'disabled' : ''} class="aura-card interactive" style="
                    flex-direction:column; align-items:center; justify-content:center; gap:8px; padding:14px 10px; min-height:94px;
                    opacity:${dis ? '0.45' : '1'}; cursor:${dis ? 'not-allowed' : 'pointer'};
                  ">
                    ${appLogoSvg(appKey)}
                    <span style="font-size:13px; font-weight:600; color:var(--aura-pearl);">${esc(btn.label)}</span>
                    ${unavailable ? '<span style="font-size:10px; color:var(--aura-muted);">Não instalado</span>' : ''}
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    } else if (activeSection === 'media') {
      sectionHtml = `
        <div id="ctrl-panel-media" class="aura-card elevated" style="padding:22px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <div style="font-weight:700; font-size:16px;">Now Playing · Sessões GSMTC (${sessions.length})</div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${sessions.map(s => `<button type="button" data-media-sess="${esc(s.sessionId)}" class="aura-btn ${s.sessionId === curMedia?.sessionId ? 'primary' : ''}" style="min-height:36px; font-size:12px;">${esc(s.appName)} (${esc(s.playbackStatus)})</button>`).join('')}
            </div>
          </div>
          ${curMedia ? `
            <div style="display:grid; grid-template-columns:132px 1fr; gap:18px; align-items:center;">
              <div style="width:132px; height:132px; border-radius:16px; overflow:hidden; background:rgba(255,255,255,0.06); display:flex; align-items:center; justify-content:center; border:1px solid rgba(255,255,255,0.12);">
                ${curMedia.thumbnail ? `<img src="${esc(curMedia.thumbnail)}" alt="Capa" style="width:100%; height:100%; object-fit:cover;">` : DECK_ICONS.music}
              </div>
              <div>
                <div style="display:flex; gap:8px; margin-bottom:6px;">${pill(curMedia.appName, 'glacier')} ${pill(curMedia.playbackStatus, curMedia.playbackStatus === 'PLAYING' ? 'jade' : 'amber')}</div>
                <div style="font-size:21px; font-weight:700;">${esc(curMedia.title || 'Faixa desconhecida')}</div>
                <div class="aura-sub" style="margin-top:4px;">${esc(curMedia.artist || 'N/D')}${curMedia.album ? ` · ${esc(curMedia.album)}` : ''}</div>
                <div style="margin:12px 0;">
                  <div style="height:6px; border-radius:999px; background:rgba(255,255,255,0.12); overflow:hidden;"><div style="width:${mediaPct}%; height:100%; background:linear-gradient(90deg, #45D4A4, #43C9EF);"></div></div>
                  <div style="display:flex; justify-content:space-between; font-size:11px; margin-top:4px;" class="aura-mono aura-sub"><span>${fmtTimeSec(curMedia.positionSec)}</span><span>${fmtTimeSec(curMedia.durationSec)}</span></div>
                </div>
                <div style="display:flex; gap:10px; flex-wrap:wrap;">
                  <button type="button" data-media-op="previous" class="aura-btn" ${(!canExec || !caps.canPrev) ? 'disabled' : ''}>Anterior</button>
                  <button type="button" data-media-op="play_pause" class="aura-btn primary" ${!canExec ? 'disabled' : ''}>${curMedia.playbackStatus === 'PLAYING' ? 'Pausar' : 'Reproduzir'}</button>
                  <button type="button" data-media-op="next" class="aura-btn" ${(!canExec || !caps.canNext) ? 'disabled' : ''}>Próxima</button>
                  ${caps.canShuffle ? `<button type="button" data-media-op="shuffle" class="aura-btn" ${!canExec ? 'disabled' : ''}>Shuffle</button>` : ''}
                  ${caps.canRepeat ? `<button type="button" data-media-op="repeat" class="aura-btn" ${!canExec ? 'disabled' : ''}>Repeat</button>` : ''}
                </div>
              </div>
            </div>
          ` : `
            <div style="padding:28px 12px; text-align:center;">
              <div style="font-weight:600; margin-bottom:6px;">Nenhuma sessão multimídia ativa no Windows</div>
              <div class="aura-sub">Reproduza Spotify, YouTube (Chrome/Edge) ou qualquer player compatível com Windows GSMTC no PC-LUAN.</div>
            </div>
          `}
        </div>
      `;
    } else if (activeSection === 'capture') {
      const clips = Array.isArray(capture.clips) ? capture.clips : [];
      const isRec = capture.recordingState === 'RECORDING';
      const dvrSec = capture.instantReplayDurationSec;
      const recTone = isRec ? 'crimson' : (capture.recordingState === 'READY' ? 'jade' : 'amber');
      const recLabel = isRec ? '● REC · GRAVANDO' : (capture.recordingState === 'READY' ? 'PRONTO' : (capture.recordingState || 'DESCONHECIDO'));
      sectionHtml = `
        <div id="ctrl-panel-capture" class="aura-grid">
          <div class="aura-card elevated span-6">
            <div class="aura-card-head">
              <div>
                <div class="aura-card-title">NVIDIA Capture Center</div>
                <div class="aura-sub">Atalhos reais NVSPCAPS · SendInput com scan codes · Estado validado em disco</div>
              </div>
              ${pill(recLabel, recTone)}
            </div>

            <!-- PROMINENT INSTANT REPLAY 30s BUTTON -->
            <button type="button" data-quick-action="action.capture.instant_replay" data-quick-params="{}" data-quick-label="Salvar Replay (${dvrSec ? `${dvrSec}s` : 'NVIDIA'})" class="aura-btn primary" style="width:100%; min-height:54px; font-size:14.5px; font-weight:700; margin-bottom:10px; justify-content:center;" ${(!canExec || !hks.instantReplaySave) ? 'disabled' : ''}>
              ${dvrSec === 30 ? 'SALVAR ÚLTIMOS 30 SEGUNDOS' : `SALVAR INSTANT REPLAY (${dvrSec ? `${dvrSec}s configurados` : 'NVIDIA'})`} · ${esc(hks.instantReplaySave?.label || 'Alt+F10')}
            </button>
            ${(dvrSec && dvrSec !== 30) ? `
              <div class="aura-sub" style="padding:8px 10px; border-radius:10px; background:rgba(244,184,106,0.09); border:1px solid rgba(244,184,106,0.35); margin-bottom:10px; font-size:11.5px;">
                Duração atual lida do registro NVIDIA: <strong class="aura-mono">${dvrSec}s</strong>. Para ajustar para 30s: abra o Overlay (<span class="aura-mono">${esc(hks.overlayToggle?.label || 'Alt+Z')}</span>) → <em>Repetição Instantânea → Comprimento → 30s</em>.
              </div>
            ` : ''}

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px;">
              <button type="button" data-quick-action="action.capture.start_recording" data-quick-params="{}" data-quick-label="Iniciar Gravação" class="aura-btn" style="min-height:46px;" ${(!canExec || !hks.recordToggle || isRec) ? 'disabled' : ''}>Iniciar Gravação (${esc(hks.recordToggle?.label || 'Alt+F9')})</button>
              <button type="button" data-quick-action="action.capture.stop_recording" data-quick-params='{"forceToggle":true}' data-quick-label="Parar e Salvar Gravação" class="aura-btn ${isRec ? 'danger' : ''}" style="min-height:46px;" ${(!canExec || !hks.recordToggle) ? 'disabled' : ''}>Parar & Salvar</button>
              <button type="button" data-quick-action="action.capture.screenshot" data-quick-params="{}" data-quick-label="Screenshot" class="aura-btn" style="min-height:44px;" ${(!canExec || !hks.screenshot) ? 'disabled' : ''}>Screenshot (${esc(hks.screenshot?.label || 'Alt+F1')})</button>
              <button type="button" data-quick-action="action.capture.toggle_replay" data-quick-params="{}" data-quick-label="Alternar Instant Replay" class="aura-btn" style="min-height:44px;" ${(!canExec || !hks.instantReplayToggle) ? 'disabled' : ''}>Ativar/Desativar Replay (${esc(hks.instantReplayToggle?.label || 'Alt+Shift+F10')})</button>
              <button type="button" data-quick-action="action.capture.overlay" data-quick-params="{}" data-quick-label="Abrir NVIDIA Overlay" class="aura-btn" style="min-height:44px;" ${(!canExec || !hks.overlayToggle) ? 'disabled' : ''}>Abrir Overlay (${esc(hks.overlayToggle?.label || 'Alt+Z')})</button>
              <button type="button" data-quick-action="action.capture.open_gallery" data-quick-params="{}" data-quick-label="Abrir Pasta de Capturas" class="aura-btn" style="min-height:44px;" ${!canExec ? 'disabled' : ''}>Abrir Pasta no PC</button>
            </div>

            <div class="aura-list">
              <div class="aura-list-row"><span>NVIDIA Overlay / Provedor</span><span class="aura-mono">${capture.overlayRunning ? 'ATIVO' : 'PARADO'} · ${esc(capture.preferredProvider || 'NVIDIA_APP')}</span></div>
              <div class="aura-list-row"><span>Espaço Livre em Disco (C:)</span><span class="aura-mono">${capture.diskFreeGb != null ? `${capture.diskFreeGb} GB livres / ${capture.diskTotalGb} GB` : 'N/D'}</span></div>
              <div class="aura-list-row"><span>OBS Studio (Opcional)</span><span>${pill(capture.obsInstalled ? 'INSTALADO' : 'NÃO INSTALADO', capture.obsInstalled ? 'jade' : 'muted')}</span></div>
            </div>
          </div>

          <div class="aura-card span-6">
            <div class="aura-card-head">
              <div class="aura-card-title">Biblioteca de Capturas (${clips.length})</div>
              <span class="aura-sub">Pasta autorizada Videos\\NVIDIA</span>
            </div>
            <div class="aura-list" style="max-height:360px; overflow-y:auto;">
              ${clips.length ? clips.map(c => `
                <div class="aura-list-row" style="font-size:12px; gap:8px;">
                  <div style="min-width:0; flex:1;">
                    <div style="font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${c.isRecordingNow ? '● ' : ''}${esc(c.name)}</div>
                    <div class="aura-sub" style="font-size:10.5px;">${esc(c.game || c.folder)} · ${esc(c.type)} · ${c.sizeMb} MB · ${esc(new Date(c.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</div>
                  </div>
                  ${c.relPath ? `<button type="button" data-quick-action="action.capture.open_clip" data-quick-params='${esc(JSON.stringify({ relPath: c.relPath }))}' data-quick-label="Abrir ${esc(c.name)}" class="aura-btn" style="min-height:34px; padding:0 10px; font-size:11px;" ${!canExec ? 'disabled' : ''}>Abrir</button>` : ''}
                </div>
              `).join('') : '<div class="aura-sub">Nenhuma captura encontrada em Videos\\NVIDIA.</div>'}
            </div>
          </div>
        </div>
      `;
    } else if (activeSection === 'discord') {
      const guilds = Array.isArray(disc.guilds) ? disc.guilds : [];
      const bot = disc.bot || null;
      const dAudio = disc.audio || audio;
      sectionHtml = `
        <div id="ctrl-panel-discord" class="aura-grid">
          <!-- Bot Identity & Integration Status Card -->
          <div class="aura-card elevated span-6">
            <div class="aura-card-head">
              <div style="display:flex; align-items:center; gap:12px;">
                <div style="width:46px; height:46px; border-radius:14px; overflow:hidden; background:#5865F2; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                  ${bot?.avatarUrl ? `<img src="${esc(bot.avatarUrl)}" alt="Bot" style="width:100%; height:100%; object-fit:cover;">` : appLogoSvg('discord')}
                </div>
                <div>
                  <div style="font-weight:700; font-size:16px;">${esc(bot?.globalName || bot?.username || 'Discord Command Center')}</div>
                  <div class="aura-sub">Modo: <span class="aura-mono">${esc(disc.mode || 'LOCAL_ONLY')}</span> · Desktop: ${disc.discordRunningOnPc ? 'Em execução' : (disc.discordInstalledOnPc ? 'Instalado' : 'N/D')}</div>
                </div>
              </div>
              ${pill(disc.connected ? 'BOT AUTENTICADO' : 'MODO LOCAL', disc.connected ? 'jade' : 'iris')}
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin:12px 0;">
              <button type="button" data-quick-action="action.app.launch" data-quick-params='{"app":"discord"}' data-quick-label="Abrir Discord" class="aura-btn primary" style="min-height:48px;" ${(!canExec || !disc.discordInstalledOnPc) ? 'disabled' : ''}>Abrir Discord no PC</button>
              <button type="button" data-quick-action="action.audio.mic_mute" data-quick-params="{}" data-quick-label="Microfone Windows" class="aura-btn ${dAudio.micMuted ? 'danger' : ''}" style="min-height:48px;" ${(!canExec || !disc.micAvailable) ? 'disabled' : ''}>${dAudio.micMuted ? 'Desmutar Mic (Windows)' : 'Mutar Mic (Windows)'}</button>
            </div>

            <div class="aura-list">
              <div class="aura-list-row"><span>Saída de Áudio Ativa</span><span class="aura-mono" style="font-size:11.5px;">${esc(dAudio.outputDevice || 'N/D')}</span></div>
              <div class="aura-list-row"><span>Microfone (Core Audio)</span><span>${disc.micAvailable ? pill(dAudio.micMuted ? 'MUTADO (WIN)' : 'ATIVO (WIN)', dAudio.micMuted ? 'crimson' : 'jade') : pill('N/D', 'muted')}</span></div>
              <div class="aura-list-row"><span>Configuração Assistida</span><button type="button" id="disc-studio-btn" class="aura-btn" style="min-height:34px; font-size:11.5px;">Abrir Studio</button></div>
            </div>
          </div>

          <!-- Authorized Guilds & Voice Monitoring Status -->
          <div class="aura-card span-6">
            <div class="aura-card-head">
              <div class="aura-card-title">Servidores Autorizados (${guilds.length}) & Voz</div>
              ${pill(guilds.length > 0 ? `${guilds.length} GUILD(S)` : 'SEM SERVIDORES', guilds.length > 0 ? 'glacier' : 'amber')}
            </div>
            ${guilds.length > 0 ? `
              <div class="aura-list" style="margin-bottom:12px; max-height:145px; overflow-y:auto;">
                ${guilds.map(g => `
                  <div class="aura-list-row" style="font-size:12.5px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                      ${g.iconUrl ? `<img src="${esc(g.iconUrl)}" alt="" style="width:24px; height:24px; border-radius:8px;">` : `<span style="width:24px; height:24px; border-radius:8px; background:rgba(88,101,242,0.28); display:inline-flex; align-items:center; justify-content:center; font-size:10px; font-weight:700;">${esc(g.name.slice(0,2).toUpperCase())}</span>`}
                      <strong>${esc(g.name)}</strong>
                    </div>
                    <span class="aura-pill muted" style="font-size:10px;">${g.owner ? 'OWNER' : 'BOT MEMBER'}</span>
                  </div>
                `).join('')}
              </div>
            ` : `<div class="aura-sub" style="margin-bottom:12px;">Nenhum servidor autorizado encontrado para o bot — convide o bot <strong>NEXUS AURA</strong> ao seu servidor pelo Developer Portal / Integration Studio.</div>`}

            <div style="padding:10px 12px; border-radius:12px; background:rgba(15,23,42,0.6); border:1px solid rgba(255,255,255,0.08);">
              <div style="font-size:11.5px; font-weight:700; margin-bottom:6px; color:var(--aura-glacier);">Matriz Honesta de Capacidades (4 Ações Distintas)</div>
              <div class="aura-list" style="gap:4px; font-size:11.5px;">
                <div class="aura-list-row" style="padding:4px 0;"><span>1. Microfone do Windows (Core Audio)</span>${pill(disc.micAvailable ? 'CONFIRMADO' : 'N/D', disc.micAvailable ? 'jade' : 'muted')}</div>
                <div class="aura-list-row" style="padding:4px 0;"><span>2. Mute / Deafen Interno Discord</span>${pill('REQUER RPC/OAUTH2', 'amber')}</div>
                <div class="aura-list-row" style="padding:4px 0;"><span>3. Mute / Volume Local de Participante</span>${pill('REQUER RPC', 'muted')}</div>
                <div class="aura-list-row" style="padding:4px 0;"><span>4. Mute Administrativo no Servidor</span>${pill('REQUER PERMISSÃO VOZ', 'muted')}</div>
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (activeSection === 'customize') {
      const btns = appsPage.buttons || [];
      sectionHtml = `
        <div id="ctrl-panel-customize" class="aura-card">
          <div class="aura-card-head">
            <div class="aura-card-title">Reordenar Aplicativos Favoritos (Persistido em PostgreSQL)</div>
            <span class="aura-sub">${isAdmin ? 'Use as setas para reordenar' : 'Requer sessão ADMIN/OPERATOR'}</span>
          </div>
          <div class="aura-list">
            ${btns.map((b, idx) => `
              <div class="aura-list-row">
                <div style="display:flex; align-items:center; gap:10px;">${appLogoSvg(b.params?.app || '')}<strong>${esc(b.label)}</strong> <span class="aura-pill muted">${esc(b.category || 'APP')}</span></div>
                ${isAdmin ? `
                  <div style="display:flex; gap:6px;">
                    <button type="button" data-move-btn="${idx}:-1" class="aura-btn" style="min-height:36px; padding:0 10px;" ${idx === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" data-move-btn="${idx}:1" class="aura-btn" style="min-height:36px; padding:0 10px;" ${idx === btns.length - 1 ? 'disabled' : ''}>↓</button>
                  </div>
                ` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    stage.innerHTML = `
      <div class="aura-card hero-accent" style="padding:16px 20px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <div style="font-size:18px; font-weight:700;">NEXUS Control Deck</div>
            <div class="aura-sub" id="ctrl-sub-sync">${esc(cs.deviceName || 'PC-LUAN')} · Central de controle · Sync: ${cs.lastHeartbeatAt ? esc(new Date(cs.lastHeartbeatAt).toLocaleTimeString('pt-BR')) : 'N/D'}</div>
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <span id="ctrl-pill-online">${pill(online ? 'AGENTE ONLINE' : 'AGENTE OFFLINE', online ? 'jade' : 'crimson')}</span>
            <span id="ctrl-pill-mode">${killOn ? pill('KILL-SWITCH ATIVO', 'crimson') : pill(cs.agentControlEnabled ? 'CONTROLE ATIVO' : 'READ-ONLY', cs.agentControlEnabled ? 'glacier' : 'amber')}</span>
            ${isAdmin ? `<button type="button" id="ctrl-kill-btn" class="aura-btn ${killOn ? 'primary' : ''}" style="min-height:34px; font-size:12px;">${killOn ? 'Reativar Controles' : 'Kill-Switch'}</button>` : ''}
          </div>
        </div>
      </div>

      ${(online && !agentCtrlOn) ? `
        <div class="aura-card" style="padding:12px 16px; margin-bottom:12px; border-color:rgba(244,184,106,0.5); background:rgba(244,184,106,0.08);">
          <div style="font-weight:700; font-size:13px; color:var(--aura-amber);">Windows Agent conectado em modo somente leitura (NEXUS_CONTROL_ENABLED=false)</div>
          <div class="aura-sub" style="margin-top:3px;">Os comandos estão bloqueados pelo próprio agente local. Ative <span class="aura-mono">NEXUS_CONTROL_ENABLED=true</span> no launcher do PC-LUAN e reinicie o agente.</div>
        </div>
      ` : ''}

      ${cmdBarHtml}

      <div class="aura-segmented" style="margin-bottom:14px; flex-wrap:wrap;">
        ${[
          ['deck', 'Deck Principal'],
          ['media', `Now Playing (${sessions.length})`],
          ['capture', 'NVIDIA Capture'],
          ['discord', 'Discord Center'],
          ['customize', 'Personalizar']
        ].map(([k, lbl]) => `<button type="button" data-ctrl-sec="${k}" class="aura-seg-btn ${activeSection === k ? 'active' : ''}">${lbl}</button>`).join('')}
      </div>

      ${sectionHtml}
    `;

    stage.querySelectorAll('[data-ctrl-sec]').forEach(b => b.addEventListener('click', () => { activeSection = b.dataset.ctrlSec; paint(); }));
    stage.querySelectorAll('[data-ctrl-prof]').forEach(b => b.addEventListener('click', () => { activeProfile = b.dataset.ctrlProf; paint(); }));
    stage.querySelectorAll('[data-media-sess]').forEach(b => b.addEventListener('click', () => { selectedSessionId = b.dataset.mediaSess; paint(); }));
    stage.querySelector('#disc-studio-btn')?.addEventListener('click', () => onNavigate && onNavigate('settings'));

    stage.querySelectorAll('[data-quick-action]').forEach(b => {
      b.addEventListener('click', () => {
        let params = {};
        try { params = JSON.parse(b.dataset.quickParams || '{}'); } catch {}
        dispatchControl(b.dataset.quickAction, params, b.dataset.quickLabel || b.dataset.quickAction);
      });
    });

    stage.querySelectorAll('[data-media-op]').forEach(b => {
      b.addEventListener('click', () => dispatchControl(`action.media.${b.dataset.mediaOp}`, { sessionId: curMedia?.sessionId || null }, `Mídia: ${b.dataset.mediaOp}`));
    });

    const slider = stage.querySelector('#ctrl-vol-slider');
    const volLbl = stage.querySelector('#ctrl-vol-val');
    if (slider) {
      let sliderDebounce = null;
      const startDrag = () => { stage._sliderDragging = true; };
      const endDrag = () => { stage._sliderDragging = false; };
      slider.addEventListener('pointerdown', startDrag);
      slider.addEventListener('touchstart', startDrag, { passive: true });
      slider.addEventListener('pointerup', endDrag);
      slider.addEventListener('touchend', endDrag);
      slider.addEventListener('input', () => {
        stage._sliderDragging = true;
        if (volLbl) volLbl.textContent = `${slider.value}%`;
        // Debounce + coalesce intermediate drags without losing the final selected value!
        clearTimeout(sliderDebounce);
        const snapVal = Number(slider.value);
        sliderDebounce = setTimeout(() => {
          dispatchControl('action.audio.set_volume', { level: snapVal }, `Volume ${snapVal}%`);
        }, 160);
      });
      slider.addEventListener('change', () => {
        clearTimeout(sliderDebounce);
        stage._sliderDragging = false;
        const finalVal = Number(slider.value);
        dispatchControl('action.audio.set_volume', { level: finalVal }, `Volume ${finalVal}%`);
      });
    }

    stage.querySelectorAll('[data-move-btn]').forEach(b => {
      b.addEventListener('click', async () => {
        const [idxStr, dirStr] = b.dataset.moveBtn.split(':');
        const idx = Number(idxStr); const dir = Number(dirStr);
        const list = [...(appsPage.buttons || [])];
        const target = idx + dir;
        if (target < 0 || target >= list.length) return;
        [list[idx], list[target]] = [list[target], list[idx]];
        pages[0] = { ...appsPage, buttons: list };
        await api.put('/streamdeck/config', { pages }).catch(() => {});
        paint();
      });
    });

    stage.querySelector('#ctrl-kill-btn')?.addEventListener('click', async () => {
      await api.post('/control/kill-switch', { active: !killOn }).catch(() => {});
      await refreshStateInBackground();
      paint();
    });
  };

  paint();
}

/**
 * Strictly non-destructive in-place update on telemetry tick:
 * NEVER rebuilds DOM, NEVER overwrites slider while user is dragging, preserves active tab!
 */
export function updateUltimateControlInPlace(stage, cs) {
  if (!stage || !stage.isConnected || !cs) return;
  const audio = cs.audio || {};
  const media = cs.media || {};
  const curMedia = media.activeSession || (media.sessions || [])[0] || null;
  const online = Boolean(cs.online);

  const subSync = stage.querySelector('#ctrl-sub-sync');
  if (subSync) {
    subSync.textContent = `${cs.deviceName || 'PC-LUAN'} · Central de controle · Sync: ${cs.lastHeartbeatAt ? new Date(cs.lastHeartbeatAt).toLocaleTimeString('pt-BR') : 'N/D'}`;
  }
  const pillOn = stage.querySelector('#ctrl-pill-online');
  if (pillOn) pillOn.innerHTML = pill(online ? 'AGENTE ONLINE' : 'AGENTE OFFLINE', online ? 'jade' : 'crimson');

  if (!stage._sliderDragging && audio.volumePct != null) {
    const slider = stage.querySelector('#ctrl-vol-slider');
    const volLbl = stage.querySelector('#ctrl-vol-val');
    if (slider) slider.value = String(audio.volumePct);
    if (volLbl) volLbl.textContent = `${audio.volumePct}%`;
  }

  const npTitle = stage.querySelector('#ctrl-np-title');
  const npSub = stage.querySelector('#ctrl-np-sub');
  const npBar = stage.querySelector('#ctrl-np-bar');
  if (npTitle) npTitle.textContent = curMedia ? (curMedia.title || 'Mídia em reprodução') : 'Nenhuma sessão multimídia ativa';
  if (npSub) npSub.textContent = curMedia ? `${curMedia.artist || 'N/D'} · ${curMedia.appName}` : 'Spotify ou YouTube no PC-LUAN aparecerão automaticamente via GSMTC';
  if (npBar && curMedia && curMedia.durationSec > 0) {
    npBar.style.width = `${Math.min(100, Math.round((curMedia.positionSec / curMedia.durationSec) * 100))}%`;
  }
}
