/**
 * NEXUS AURA — Control Deck, Now Playing (GSMTC), Discord Center & NVIDIA Capture Center
 * Operates strictly over the hardened outbound HTTPS Control Channel (never opens ports on Windows,
 * respects Kill-Switch, P0 Lock suspension, Trusted iPad Kiosk capabilities, and real OS states).
 */
import { esc, pill } from './utils.js';

function fmtTimeSec(s) {
  if (typeof s !== 'number' || !Number.isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function renderUltimateControlDeck(stage, { deckData, controlState, discordData, userRole, api, onRefresh, onNavigate }) {
  const cs = controlState || {};
  const audio = cs.audio || {};
  const media = cs.media || {};
  const capture = cs.capture || {};
  const disc = discordData || {};
  const pages = Array.isArray(deckData?.pages) ? deckData.pages : [];
  const isAdmin = userRole === 'ADMIN';

  let activeSection = stage._ctrlSec || 'deck';
  let activePageIdx = stage._ctrlPageIdx || 0;
  let selectedSessionId = stage._ctrlMediaSess || media.activeSession?.sessionId || null;
  let banner = null;

  const dispatchControl = async (actionKey, params = {}, label = actionKey) => {
    banner = { type: 'info', text: `Enviando '${label}' ao PC-LUAN...` };
    paint();
    try {
      const r = await api.post('/control/dispatch', { actionKey, params });
      banner = {
        type: r.success ? 'ok' : 'err',
        text: r.message || r.error || (r.success ? `Executado: ${label}` : `Rejeitado: ${label}`)
      };
      if (onRefresh) setTimeout(() => onRefresh(), 350);
    } catch (err) {
      banner = { type: 'err', text: err.message || 'Falha de comunicação' };
    }
    paint();
  };

  const paint = () => {
    stage._ctrlSec = activeSection;
    stage._ctrlPageIdx = activePageIdx;
    stage._ctrlMediaSess = selectedSessionId;

    const online = Boolean(cs.online);
    const killOn = Boolean(cs.killSwitch);
    const canExec = online && !killOn;
    const activePage = pages[activePageIdx] || pages[0] || { name: 'Deck', buttons: [] };
    const sessions = Array.isArray(media.sessions) ? media.sessions : [];
    const curMedia = sessions.find(s => s.sessionId === selectedSessionId) || media.activeSession || sessions[0] || null;
    const caps = curMedia?.capabilities || {};

    let contentHtml = '';
    if (activeSection === 'deck') {
      contentHtml = `
        <div class="aura-card" style="margin-bottom:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
            <div>
              <div style="font-weight:700;">Windows Core Audio — ${esc(audio.outputDevice || 'Saída Padrão')}</div>
              <div class="aura-sub">Microfone: ${esc(audio.inputDevice || 'N/D')} · Origem: ${esc(audio.source || 'UNAVAILABLE')}</div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" id="ctrl-mute-btn" class="aura-btn ${audio.muted ? 'danger' : ''}" ${!canExec ? 'disabled' : ''}>${audio.muted ? 'Áudio Mutado' : 'Mutar Áudio'}</button>
              <button type="button" id="ctrl-mic-btn" class="aura-btn ${audio.micMuted ? 'danger' : ''}" ${!canExec ? 'disabled' : ''}>${audio.micMuted ? 'Mic Mutado' : 'Mutar Mic'}</button>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:12px;">
            <span class="aura-sub" style="min-width:64px;">Volume</span>
            <input id="ctrl-vol-slider" type="range" min="0" max="100" value="${audio.volumePct ?? 50}" ${!canExec ? 'disabled' : ''} style="flex:1; accent-color:var(--aura-glacier); height:28px;">
            <span id="ctrl-vol-val" class="aura-mono" style="min-width:44px; text-align:right; font-weight:700;">${audio.volumePct != null ? `${audio.volumePct}%` : 'N/D'}</span>
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
          <div class="aura-segmented">
            ${pages.map((p, idx) => `<button type="button" data-deck-page="${idx}" class="aura-seg-btn ${idx === activePageIdx ? 'active' : ''}">${esc(p.name)}</button>`).join('')}
          </div>
          <div class="aura-sub">P0 Segurança: Bloqueio remoto suspenso preventivamente</div>
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(146px, 1fr)); gap:12px;">
          ${(activePage.buttons || []).map((btn, idx) => {
            const appMeta = btn.actionKey === 'action.app.launch'
              ? (cs.installedApps || []).find(a => a.key === btn.params?.app)
              : null;
            const appUnavailable = appMeta && !appMeta.available;
            const disabled = !canExec || appUnavailable;
            return `
              <div class="aura-card" style="padding:14px; border-top:3px solid ${esc(btn.color || '#8075F5')}; opacity:${disabled ? '0.52' : '1'}; display:flex; flex-direction:column; justify-content:space-between; min-height:112px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                  <span class="aura-pill muted" style="font-size:10px;">${esc(btn.category || 'DECK')}</span>
                  ${isAdmin ? `
                    <div style="display:flex; gap:4px;">
                      ${idx > 0 ? `<button type="button" data-move-btn="${idx}:-1" class="aura-btn" style="padding:2px 6px; font-size:10px;" title="Mover esquerda">◀</button>` : ''}
                      ${idx < (activePage.buttons.length - 1) ? `<button type="button" data-move-btn="${idx}:1" class="aura-btn" style="padding:2px 6px; font-size:10px;" title="Mover direita">▶</button>` : ''}
                    </div>
                  ` : ''}
                </div>
                <button type="button" data-exec-idx="${idx}" ${disabled ? 'disabled' : ''} style="background:none; border:none; color:var(--aura-pearl); text-align:left; padding:8px 0 0; cursor:${disabled ? 'not-allowed' : 'pointer'};">
                  <div style="font-weight:700; font-size:15px;">${esc(btn.label)}</div>
                  <div class="aura-sub" style="font-size:11px; margin-top:2px;">${!online ? 'Agente offline' : (killOn ? 'Kill-Switch ativo' : (appUnavailable ? 'Não instalado no PC' : 'Toque para executar'))}</div>
                </button>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (activeSection === 'media') {
      const pct = curMedia && curMedia.durationSec > 0 ? Math.min(100, Math.round((curMedia.positionSec / curMedia.durationSec) * 100)) : 0;
      contentHtml = `
        <div class="aura-card" style="padding:22px; background:linear-gradient(135deg, rgba(128,117,245,0.14), rgba(67,201,239,0.08), rgba(15,23,42,0.75));">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <div style="font-weight:700; font-size:16px;">Now Playing · Windows GSMTC</div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${sessions.map(s => `<button type="button" data-media-sess="${esc(s.sessionId)}" class="aura-btn ${s.sessionId === curMedia?.sessionId ? 'primary' : ''}" style="padding:5px 10px; font-size:11px;">${esc(s.appName)} (${esc(s.playbackStatus)})</button>`).join('')}
            </div>
          </div>
          ${curMedia ? `
            <div style="display:grid; grid-template-columns:132px 1fr; gap:18px; align-items:center;">
              <div style="width:132px; height:132px; border-radius:16px; overflow:hidden; background:rgba(255,255,255,0.06); display:flex; align-items:center; justify-content:center; border:1px solid rgba(255,255,255,0.12);">
                ${curMedia.thumbnail ? `<img src="${esc(curMedia.thumbnail)}" alt="Capa" style="width:100%; height:100%; object-fit:cover;">` : '<span class="aura-sub">Sem capa</span>'}
              </div>
              <div>
                <div style="display:flex; gap:8px; align-items:center; margin-bottom:6px;">
                  ${pill(curMedia.appName, 'glacier')}
                  ${pill(curMedia.playbackStatus, curMedia.playbackStatus === 'PLAYING' ? 'jade' : 'amber')}
                </div>
                <div style="font-size:22px; font-weight:700; line-height:1.2;">${esc(curMedia.title || 'Faixa desconhecida')}</div>
                <div class="aura-sub" style="font-size:14px; margin-top:4px;">${esc(curMedia.artist || 'N/D')}${curMedia.album ? ` · ${esc(curMedia.album)}` : ''}</div>
                <div style="margin:14px 0 6px;">
                  <div style="height:6px; border-radius:999px; background:rgba(255,255,255,0.12); overflow:hidden;">
                    <div style="width:${pct}%; height:100%; background:linear-gradient(90deg, var(--aura-iris), var(--aura-glacier));"></div>
                  </div>
                  <div style="display:flex; justify-content:space-between; font-size:11px; margin-top:4px;" class="aura-mono aura-sub">
                    <span>${fmtTimeSec(curMedia.positionSec)}</span>
                    <span>${fmtTimeSec(curMedia.durationSec)}</span>
                  </div>
                </div>
                <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:12px;">
                  <button type="button" data-media-op="previous" class="aura-btn" ${(!canExec || !caps.canPrev) ? 'disabled' : ''}>⏮ Anterior</button>
                  <button type="button" data-media-op="play_pause" class="aura-btn primary" ${(!canExec || (!caps.canPlayPause && !caps.canPlay && !caps.canPause)) ? 'disabled' : ''}>${curMedia.playbackStatus === 'PLAYING' ? '⏸ Pausar' : '▶ Reproduzir'}</button>
                  <button type="button" data-media-op="next" class="aura-btn" ${(!canExec || !caps.canNext) ? 'disabled' : ''}>⏭ Próxima</button>
                  ${caps.canShuffle ? `<button type="button" data-media-op="shuffle" class="aura-btn" ${!canExec ? 'disabled' : ''}>🔀 Shuffle</button>` : ''}
                  ${caps.canRepeat ? `<button type="button" data-media-op="repeat" class="aura-btn" ${!canExec ? 'disabled' : ''}>🔁 Repeat</button>` : ''}
                </div>
              </div>
            </div>
          ` : `
            <div style="padding:28px 12px; text-align:center;">
              <div style="font-size:16px; font-weight:600; margin-bottom:6px;">Nenhuma sessão multimídia ativa no Windows</div>
              <div class="aura-sub">Reproduza Spotify, YouTube no Chrome/Edge ou qualquer player compatível com GSMTC no PC-LUAN para controlar ao vivo aqui.</div>
            </div>
          `}
        </div>
      `;
    } else if (activeSection === 'capture') {
      const hks = capture.hotkeys || {};
      const clips = Array.isArray(capture.clips) ? capture.clips : [];
      contentHtml = `
        <div class="aura-grid-2">
          <div class="aura-card">
            <div class="aura-card-head">
              <div class="aura-card-title">NVIDIA App & Overlay Capture</div>
              ${pill(capture.nvidiaInstalled ? (capture.overlayRunning ? 'OVERLAY ATIVO' : 'INSTALADO') : 'INDISPONÍVEL', capture.overlayRunning ? 'jade' : 'amber')}
            </div>
            <div class="aura-sub" style="margin-bottom:12px;">
              Atalhos lidos diretamente do registro real <span class="aura-mono">NVSPCAPS</span> do PC-LUAN. Estado de gravação nunca é presumido sem confirmação de arquivo.
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:14px;">
              <button type="button" data-cap-act="action.capture.instant_replay" class="aura-btn primary" ${(!canExec || !hks.instantReplaySave) ? 'disabled' : ''}>Salvar Replay (${esc(hks.instantReplaySave?.label || 'N/D')})</button>
              <button type="button" data-cap-act="action.capture.screenshot" class="aura-btn" ${(!canExec || !hks.screenshot) ? 'disabled' : ''}>Screenshot (${esc(hks.screenshot?.label || 'N/D')})</button>
              <button type="button" data-cap-act="action.capture.record_toggle" class="aura-btn" ${(!canExec || !hks.recordToggle) ? 'disabled' : ''}>Gravar / Parar (${esc(hks.recordToggle?.label || 'N/D')})</button>
              <button type="button" data-cap-act="action.capture.open_gallery" class="aura-btn" ${!canExec ? 'disabled' : ''}>Abrir Galeria Local</button>
            </div>
            <div class="aura-list">
              <div class="aura-list-row"><span>Provedor Preferencial</span><span class="aura-mono">${esc(capture.preferredProvider || 'NVIDIA_APP')}</span></div>
              <div class="aura-list-row"><span>OBS Studio (Opcional)</span><span>${pill(capture.obsInstalled ? 'INSTALADO' : 'NÃO INSTALADO', capture.obsInstalled ? 'jade' : 'muted')}</span></div>
              <div class="aura-list-row"><span>Estado de Gravação</span><span class="aura-mono">${esc(capture.recordingState || 'UNVERIFIED_IDLE')}</span></div>
            </div>
          </div>
          <div class="aura-card">
            <div class="aura-card-head"><div class="aura-card-title">Clipes & Capturas Locais (${clips.length})</div><span class="aura-sub">Videos\\NVIDIA (somente metadados)</span></div>
            <div class="aura-list" style="max-height:260px; overflow-y:auto;">
              ${clips.length ? clips.map(c => `
                <div class="aura-list-row" style="font-size:12px;">
                  <div><strong>${esc(c.name)}</strong> <span class="aura-sub">(${esc(c.folder)})</span></div>
                  <div class="aura-mono">${c.sizeMb} MB · ${esc(new Date(c.createdAt).toLocaleDateString('pt-BR'))}</div>
                </div>
              `).join('') : '<div class="aura-sub">Nenhuma captura encontrada em Videos\\NVIDIA.</div>'}
            </div>
          </div>
        </div>
      `;
    } else if (activeSection === 'discord') {
      contentHtml = `
        <div class="aura-grid-2">
          <div class="aura-card">
            <div class="aura-card-head">
              <div class="aura-card-title">Discord Command Center</div>
              ${pill(disc.connected ? 'BOT AUTENTICADO' : (disc.discordInstalledOnPc ? 'MODO LOCAL' : 'NÃO CONFIGURADO'), disc.connected ? 'jade' : 'iris')}
            </div>
            <div class="aura-list" style="margin-bottom:14px;">
              <div class="aura-list-row"><span>Discord no PC-LUAN</span><span>${pill(disc.discordInstalledOnPc ? 'INSTALADO' : 'N/D', disc.discordInstalledOnPc ? 'jade' : 'muted')}</span></div>
              <div class="aura-list-row"><span>Microfone (Core Audio)</span><span>${disc.micAvailable ? pill(disc.micMuted ? 'MUTADO' : 'ATIVO', disc.micMuted ? 'rose' : 'jade') : pill('N/D', 'muted')}</span></div>
              <div class="aura-list-row"><span>Canal de Voz / Participantes</span><span class="aura-sub">${disc.voiceChannel ? esc(disc.voiceChannel) : 'Indisponível (requer aprovação RPC/OAuth2)'}</span></div>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
              <button type="button" id="disc-open-btn" class="aura-btn primary" ${(!canExec || !disc.discordInstalledOnPc) ? 'disabled' : ''}>Abrir Discord</button>
              <button type="button" id="disc-mic-btn" class="aura-btn ${disc.micMuted ? 'danger' : ''}" ${(!canExec || !disc.micAvailable) ? 'disabled' : ''}>${disc.micMuted ? 'Desmutar Microfone' : 'Mutar Microfone'}</button>
              <button type="button" id="disc-studio-btn" class="aura-btn">Configurar no Studio</button>
            </div>
          </div>
          <div class="aura-card">
            <div class="aura-card-head"><div class="aura-card-title">Política de Privacidade & Limitações Oficiais</div>${pill('COMPLIANCE', 'glacier')}</div>
            <div class="aura-sub" style="line-height:1.6;">
              ${esc(disc.limitationsNote || 'Sem self-bots, cookies ou extração de token pessoal. Chamadas de voz não são gravadas.')}
            </div>
          </div>
        </div>
      `;
    }

    stage.innerHTML = `
      <div class="aura-hero" style="padding:18px 22px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-size:18px; font-weight:700;">Control Deck & Mídia · ${esc(cs.deviceName || 'PC-LUAN')}</div>
            <div class="aura-sub">Canal outbound HTTPS autenticado (sem portas abertas no Windows) · Allowlist estrita · TTL & Anti-Replay</div>
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            ${pill(online ? 'AGENTE ONLINE' : 'AGENTE OFFLINE', online ? 'jade' : 'rose')}
            ${killOn ? pill('KILL-SWITCH ATIVO', 'rose') : pill(cs.agentControlEnabled ? 'CONTROLE ATIVO' : 'READ-ONLY', cs.agentControlEnabled ? 'glacier' : 'amber')}
            ${isAdmin ? `<button type="button" id="ctrl-kill-btn" class="aura-btn ${killOn ? 'primary' : 'danger'}">${killOn ? 'Reativar Controles' : 'Emergência: Kill-Switch'}</button>` : ''}
          </div>
        </div>
      </div>

      ${banner ? `<div class="aura-card" style="padding:10px 14px; margin-bottom:12px; border-color:${banner.type === 'ok' ? 'var(--aura-jade)' : (banner.type === 'err' ? '#FB7185' : 'var(--aura-glacier)')};">${esc(banner.text)}</div>` : ''}

      <div class="aura-segmented" style="margin-bottom:14px; flex-wrap:wrap;">
        ${[
          ['deck', 'Stream Deck & Áudio'],
          ['media', `Now Playing (${sessions.length})`],
          ['capture', 'NVIDIA Capture'],
          ['discord', 'Discord Center']
        ].map(([k, lbl]) => `<button type="button" data-ctrl-sec="${k}" class="aura-seg-btn ${activeSection === k ? 'active' : ''}">${lbl}</button>`).join('')}
      </div>

      ${contentHtml}
    `;

    stage.querySelectorAll('[data-ctrl-sec]').forEach(b => b.addEventListener('click', () => { activeSection = b.dataset.ctrlSec; paint(); }));
    stage.querySelectorAll('[data-deck-page]').forEach(b => b.addEventListener('click', () => { activePageIdx = Number(b.dataset.deckPage); paint(); }));
    stage.querySelectorAll('[data-media-sess]').forEach(b => b.addEventListener('click', () => { selectedSessionId = b.dataset.mediaSess; paint(); }));
    stage.querySelector('#ctrl-mute-btn')?.addEventListener('click', () => dispatchControl('action.audio.mute', {}, 'Alternar Mute Áudio'));
    stage.querySelector('#ctrl-mic-btn')?.addEventListener('click', () => dispatchControl('action.audio.mic_mute', {}, 'Alternar Mute Microfone'));
    stage.querySelector('#disc-open-btn')?.addEventListener('click', () => dispatchControl('action.app.launch', { app: 'discord' }, 'Abrir Discord'));
    stage.querySelector('#disc-mic-btn')?.addEventListener('click', () => dispatchControl('action.audio.mic_mute', {}, 'Mutar/Desmutar Microfone'));
    stage.querySelector('#disc-studio-btn')?.addEventListener('click', () => onNavigate && onNavigate('settings'));

    const slider = stage.querySelector('#ctrl-vol-slider');
    const volLbl = stage.querySelector('#ctrl-vol-val');
    if (slider) {
      slider.addEventListener('input', () => { if (volLbl) volLbl.textContent = `${slider.value}%`; });
      slider.addEventListener('change', () => dispatchControl('action.audio.set_volume', { level: Number(slider.value) }, `Volume ${slider.value}%`));
    }

    stage.querySelectorAll('[data-exec-idx]').forEach(b => {
      b.addEventListener('click', () => {
        const btn = (activePage.buttons || [])[Number(b.dataset.execIdx)];
        if (btn) dispatchControl(btn.actionKey, btn.params || {}, btn.label);
      });
    });

    stage.querySelectorAll('[data-move-btn]').forEach(b => {
      b.addEventListener('click', async () => {
        const [idxStr, dirStr] = b.dataset.moveBtn.split(':');
        const idx = Number(idxStr); const dir = Number(dirStr);
        const list = [...(activePage.buttons || [])];
        const target = idx + dir;
        if (target < 0 || target >= list.length) return;
        [list[idx], list[target]] = [list[target], list[idx]];
        pages[activePageIdx] = { ...activePage, buttons: list };
        await api.request('/streamdeck/config', { method: 'PUT', body: JSON.stringify({ pages }) }).catch(() => {});
        paint();
      });
    });

    stage.querySelectorAll('[data-media-op]').forEach(b => {
      b.addEventListener('click', () => dispatchControl(`action.media.${b.dataset.mediaOp}`, { sessionId: curMedia?.sessionId || null }, `Mídia: ${b.dataset.mediaOp}`));
    });

    stage.querySelectorAll('[data-cap-act]').forEach(b => {
      b.addEventListener('click', () => dispatchControl(b.dataset.capAct, {}, b.textContent.trim()));
    });

    stage.querySelector('#ctrl-kill-btn')?.addEventListener('click', async () => {
      await api.post('/control/kill-switch', { active: !killOn }).catch(() => {});
      if (onRefresh) onRefresh();
    });
  };

  paint();
}
