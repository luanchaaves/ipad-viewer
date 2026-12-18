/**
 * NEXUS AURA — AI Office Signature Experience (2.5D Futuristic Multi-Agent Virtual Office)
 * Lightweight pure SVG/CSS 2.5D architectural floorplan optimized for iPad 5th Gen (Apple A9, iPadOS 16).
 *
 * Strict Operational Integrity:
 * - Zero fabricated agents — renders ONLY real providers, agents, subagents & presence from PostgreSQL.
 * - Separates Working Now, Idle/Available, Local Presence (ChatGPT), Completed, Stale/Disconnected,
 *   and Diagnostics (hidden by default without deleting PostgreSQL records).
 * - "Estações Ativas" strictly counts active working agents (never completed/disconnected/presence/tests).
 * - Supports parent orchestrator <-> subagent hierarchy, collapsible teams & custom display aliases.
 */
import { esc, pill } from './utils.js';

const STATE_STYLE = {
  PLANNING:          { label: 'Planejando',            color: '#8075F5', active: true },
  WORKING:           { label: 'Trabalhando',           color: '#43C9EF', active: true },
  TOOL_RUNNING:      { label: 'Executando Ferramenta', color: '#38BDF8', active: true },
  TESTING:           { label: 'Testando',              color: '#45D4A4', active: true },
  AWAITING_APPROVAL: { label: 'Aguardando Aprovação',  color: '#F4B86A', active: true },
  BLOCKED:           { label: 'Bloqueado',             color: '#FB7185', active: true },
  IDLE:              { label: 'Ocioso',                color: '#94A3B8', active: false },
  COMPLETED:         { label: 'Concluído',             color: '#45D4A4', active: false },
  DISCONNECTED:      { label: 'Desconectado',          color: '#64748B', active: false },
  STALE:             { label: 'Telemetria Desatualizada', color: '#F4B86A', active: false }
};

const SECTOR_THEMES = {
  ANTIGRAVITY: { title: 'Antigravity Engineering', accent: '#8075F5', glow: 'rgba(128,117,245,0.16)', code: 'AGY' },
  CODEX:       { title: 'OpenAI Codex',            accent: '#45D4A4', glow: 'rgba(69,212,164,0.15)',  code: 'CDX' },
  CLAUDE:      { title: 'Claude Code',             accent: '#F4B86A', glow: 'rgba(244,184,106,0.15)', code: 'CLD' },
  CHATGPT:     { title: 'ChatGPT Presence',        accent: '#10B981', glow: 'rgba(16,185,129,0.13)',  code: 'GPT' },
  CUSTOM:      { title: 'Provedores Customizados', accent: '#43C9EF', glow: 'rgba(67,201,239,0.14)',  code: 'AI' }
};

function sectorKeyFor(agent) {
  const s = `${agent.providerType || ''} ${agent.agentName || ''} ${agent.agentId || ''}`.toUpperCase();
  if (s.includes('ANTIGRAVITY')) return 'ANTIGRAVITY';
  if (s.includes('CODEX')) return 'CODEX';
  if (s.includes('CLAUDE')) return 'CLAUDE';
  if (s.includes('CHATGPT') || agent.isPresence) return 'CHATGPT';
  return 'CUSTOM';
}

function fmtAge(sec) {
  if (sec == null || !Number.isFinite(sec)) return 'N/D';
  if (sec < 60) return `${sec}s atrás`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m atrás`;
  return `${Math.floor(sec / 3600)}h atrás`;
}

/**
 * Lightweight 2.5D Isometric Architectural Workstation Pod (pure inline SVG, zero heavy filters)
 */
function isoStationPodSvg(agent, sectorAccent, isSelected, isSubagent) {
  const st = STATE_STYLE[agent.effectiveState || agent.state] || STATE_STYLE.IDLE;
  const active = Boolean(st.active && !agent.isStale);
  const w = isSubagent ? 88 : 112;
  const h = isSubagent ? 70 : 88;
  return `
    <svg viewBox="0 0 120 94" width="${w}" height="${h}" aria-hidden="true" style="display:block; margin:0 auto;">
      <!-- 2.5D Isometric Floor Pad -->
      <polygon points="60,88 112,64 60,40 8,64" fill="${active ? `${st.color}22` : 'rgba(148,163,184,0.08)'}" stroke="${isSelected ? st.color : `${sectorAccent}44`}" stroke-width="${isSelected ? '1.8' : '1'}"/>
      <!-- 2.5D Desk Slab -->
      <polygon points="60,68 96,52 60,36 24,52" fill="#172036" stroke="${st.color}88" stroke-width="1"/>
      <polygon points="24,52 60,68 60,74 24,58" fill="#0E1526"/>
      <polygon points="96,52 60,68 60,74 96,58" fill="#121B31"/>
      <!-- Holographic Curved Console Screen -->
      <polygon points="40,42 80,42 84,22 36,22" fill="${active ? `${st.color}30` : 'rgba(15,23,42,0.85)'}" stroke="${st.color}" stroke-width="${active ? '1.5' : '0.9'}"/>
      <!-- Live Telemetry Code Lines (only animates when truly active) -->
      <rect x="43" y="27" width="${active ? '26' : '14'}" height="2.6" rx="1.3" fill="${st.color}" opacity="${active ? '0.95' : '0.35'}">
        ${active ? '<animate attributeName="width" values="12;32;18;32;12" dur="2.8s" repeatCount="indefinite"/>' : ''}
      </rect>
      <rect x="43" y="33" width="20" height="2.4" rx="1.2" fill="#F4F6FF" opacity="${active ? '0.55' : '0.18'}"/>
      <!-- Status Beacon Orb -->
      <circle cx="94" cy="24" r="${active ? '5' : '3.8'}" fill="${st.color}" opacity="${active ? '0.95' : '0.45'}"/>
      ${isSubagent ? `<circle cx="24" cy="24" r="4" fill="${sectorAccent}" opacity="0.7"/>` : ''}
    </svg>
  `;
}

export function renderUltimateAiOffice(stage, data, { api, onNavigate, onRefresh }) {
  const providers = Array.isArray(data?.providers) ? data.providers : [];
  const allAgents = Array.isArray(data?.officeAgents) ? data.officeAgents : [];
  const groups = data?.groups || {
    workingNow: allAgents.filter(a => a.category === 'WORKING'),
    idleAvailable: allAgents.filter(a => a.category === 'IDLE'),
    localPresence: allAgents.filter(a => a.category === 'PRESENCE'),
    completed: allAgents.filter(a => a.category === 'COMPLETED'),
    disconnectedOrStale: allAgents.filter(a => a.category === 'STALE_OR_OFFLINE'),
    diagnostics: allAgents.filter(a => a.category === 'DIAGNOSTIC')
  };
  const events = Array.isArray(data?.recentEvents) ? data.recentEvents : [];
  const stats = data?.stats || {};

  let activeFilter = stage._aiFilter || 'FLOOR'; // 'FLOOR' | 'WORKING' | 'PRESENCE' | 'COMPLETED' | 'STALE'
  let showDiagnostics = Boolean(stage._aiShowDiag);
  let selectedAgentId = stage._aiSelAgent || groups.workingNow[0]?.agentId || allAgents.find(a => !a.isDiagnostic)?.agentId || null;
  let collapsedSectors = stage._aiCollapsed instanceof Set ? stage._aiCollapsed : new Set();
  let aliasFeedback = '';

  const paint = () => {
    stage._aiFilter = activeFilter;
    stage._aiShowDiag = showDiagnostics;
    stage._aiSelAgent = selectedAgentId;
    stage._aiCollapsed = collapsedSectors;

    let pool = [];
    if (activeFilter === 'FLOOR') {
      pool = [...groups.workingNow, ...groups.idleAvailable, ...groups.localPresence];
      if (pool.length === 0) pool = [...groups.completed, ...groups.disconnectedOrStale];
    } else if (activeFilter === 'WORKING') {
      pool = [...groups.workingNow];
    } else if (activeFilter === 'PRESENCE') {
      pool = [...groups.localPresence];
    } else if (activeFilter === 'COMPLETED') {
      pool = [...groups.completed];
    } else if (activeFilter === 'STALE') {
      pool = [...groups.disconnectedOrStale];
    }
    if (showDiagnostics) pool = [...pool, ...groups.diagnostics];

    const selected = allAgents.find(a => a.agentId === selectedAgentId) || pool[0] || allAgents[0] || null;

    // Group visible floor stations by Sector -> Parent Orchestrator -> Subagents
    const sectorMap = new Map();
    for (const a of pool) {
      const sk = sectorKeyFor(a);
      if (!sectorMap.has(sk)) sectorMap.set(sk, []);
      sectorMap.get(sk).push(a);
    }

    const renderSectorCard = (sectorKey, members) => {
      const theme = SECTOR_THEMES[sectorKey] || SECTOR_THEMES.CUSTOM;
      const isCollapsed = collapsedSectors.has(sectorKey);
      const activeInSector = members.filter(m => m.category === 'WORKING').length;
      const byId = new Map(members.map(m => [m.agentId, m]));
      const roots = members.filter(m => !m.parentAgentId || !byId.has(m.parentAgentId));
      const childrenOf = (pid) => members.filter(m => m.parentAgentId === pid);

      return `
        <div class="aura-card" style="padding:14px 16px; background:linear-gradient(155deg, ${theme.glow}, rgba(14,19,34,0.92)); border-color:${theme.accent}44; margin-bottom:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:${isCollapsed ? '0' : '12px'};">
            <div style="display:flex; align-items:center; gap:10px;">
              <span style="padding:3px 8px; border-radius:8px; background:${theme.accent}24; color:${theme.accent}; font-weight:800; font-size:11px; letter-spacing:0.06em;">${theme.code}</span>
              <div>
                <div style="font-weight:700; font-size:14.5px;">${esc(theme.title)}</div>
                <div class="aura-sub" style="font-size:11px;">${sectorKey === 'CHATGPT' ? 'Presença local (não contabilizada como agente trabalhando)' : `${activeInSector} trabalhando · ${members.length} estação(ões) neste setor`}</div>
              </div>
            </div>
            <button type="button" data-ai-collapse="${sectorKey}" class="aura-btn" style="min-height:34px; padding:0 10px; font-size:11.5px;">${isCollapsed ? 'Expandir' : 'Recolher'}</button>
          </div>
          ${!isCollapsed ? `
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(185px, 1fr)); gap:10px;">
              ${roots.map(root => {
                const st = STATE_STYLE[root.effectiveState || root.state] || STATE_STYLE.IDLE;
                const isSel = selected?.agentId === root.agentId;
                const subs = childrenOf(root.agentId);
                return `
                  <div style="display:flex; flex-direction:column; gap:6px;">
                    <button type="button" data-ai-agent="${esc(root.agentId)}" style="
                      background:${isSel ? `${st.color}1C` : 'rgba(9,12,22,0.62)'};
                      border:1.5px solid ${isSel ? st.color : 'rgba(255,255,255,0.08)'};
                      border-radius:14px; padding:10px; text-align:center; color:var(--aura-pearl); cursor:pointer; width:100%;
                    ">
                      ${isoStationPodSvg(root, theme.accent, isSel, false)}
                      <div style="font-weight:700; font-size:13px; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(root.displayName || root.agentName)}</div>
                      <div class="aura-sub" style="font-size:10.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(root.project || root.workspace || root.providerType)} · ${fmtAge(root.ageSec)}</div>
                      <div style="margin-top:6px; display:flex; justify-content:center; gap:4px; flex-wrap:wrap;">
                        <span class="aura-pill" style="background:${st.color}22; color:${st.color}; border-color:${st.color}55; font-size:10px;">${root.isPresence ? 'Presença Local' : esc(st.label)}</span>
                        ${subs.length ? `<span class="aura-pill muted" style="font-size:10px;">${subs.length} sub</span>` : ''}
                      </div>
                    </button>
                    ${subs.length ? `
                      <div style="margin-left:14px; padding-left:10px; border-left:2px dashed ${theme.accent}55; display:flex; flex-direction:column; gap:6px;">
                        ${subs.map(sub => {
                          const sst = STATE_STYLE[sub.effectiveState || sub.state] || STATE_STYLE.IDLE;
                          const sSel = selected?.agentId === sub.agentId;
                          return `
                            <button type="button" data-ai-agent="${esc(sub.agentId)}" style="
                              background:${sSel ? `${sst.color}1C` : 'rgba(9,12,22,0.52)'};
                              border:1px solid ${sSel ? sst.color : 'rgba(255,255,255,0.08)'};
                              border-radius:11px; padding:7px 9px; text-align:left; color:var(--aura-pearl); cursor:pointer; display:flex; align-items:center; justify-content:space-between; gap:8px;
                            ">
                              <div style="min-width:0;">
                                <div style="font-weight:600; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">↳ ${esc(sub.displayName || sub.agentName)}</div>
                                <div class="aura-sub" style="font-size:10px;">${esc(sub.activity || sst.label)}</div>
                              </div>
                              <span style="width:8px; height:8px; border-radius:50%; background:${sst.color}; flex-shrink:0;"></span>
                            </button>
                          `;
                        }).join('')}
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>
      `;
    };

    stage.innerHTML = `
      <div class="aura-card hero-accent" style="padding:16px 20px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-size:18px; font-weight:700;">AI Office · Escritório Virtual 2.5D</div>
            <div class="aura-sub">Setores arquiteturais com hierarquia real Orquestrador ↔ Subagentes · Presença separada de atividade</div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            ${pill(`${stats.activeWorkingStations ?? groups.workingNow.length} ESTAÇÕES ATIVAS`, (stats.activeWorkingStations ?? groups.workingNow.length) > 0 ? 'jade' : 'muted')}
            ${pill(`${stats.subagentsActive ?? 0} SUBAGENTES`, 'glacier')}
            ${pill(`${stats.localPresenceCount ?? groups.localPresence.length} PRESENÇA LOCAL`, 'iris')}
            ${pill(`${stats.providersConfigured ?? providers.length} PROVEDORES`, 'muted')}
            <button type="button" id="ai-studio-btn" class="aura-btn primary" style="min-height:36px; font-size:12px;">Provedores</button>
            <button type="button" id="ai-refresh-btn" class="aura-btn" style="min-height:36px; font-size:12px;">Atualizar</button>
          </div>
        </div>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <div class="aura-segmented" style="flex-wrap:wrap;">
          <button type="button" data-ai-filter="FLOOR" class="aura-seg-btn ${activeFilter === 'FLOOR' ? 'active' : ''}">Escritório (${groups.workingNow.length + groups.idleAvailable.length + groups.localPresence.length})</button>
          <button type="button" data-ai-filter="WORKING" class="aura-seg-btn ${activeFilter === 'WORKING' ? 'active' : ''}">Trabalhando (${groups.workingNow.length})</button>
          <button type="button" data-ai-filter="PRESENCE" class="aura-seg-btn ${activeFilter === 'PRESENCE' ? 'active' : ''}">Presença Local (${groups.localPresence.length})</button>
          <button type="button" data-ai-filter="COMPLETED" class="aura-seg-btn ${activeFilter === 'COMPLETED' ? 'active' : ''}">Concluídos (${groups.completed.length})</button>
          <button type="button" data-ai-filter="STALE" class="aura-seg-btn ${activeFilter === 'STALE' ? 'active' : ''}">Offline / Stale (${groups.disconnectedOrStale.length})</button>
        </div>
        ${groups.diagnostics.length > 0 ? `
          <button type="button" id="ai-toggle-diag" class="aura-btn" style="min-height:34px; font-size:11.5px;">
            ${showDiagnostics ? 'Ocultar' : 'Mostrar'} Diagnósticos (${groups.diagnostics.length})
          </button>
        ` : ''}
      </div>

      <div style="display:grid; grid-template-columns:minmax(0, 1.55fr) minmax(280px, 1fr); gap:14px; align-items:start;">
        <div>
          ${sectorMap.size > 0
            ? [...sectorMap.entries()].map(([sk, members]) => renderSectorCard(sk, members)).join('')
            : `
              <div class="aura-card" style="padding:32px 18px; text-align:center;">
                <div style="font-size:15px; font-weight:700; margin-bottom:6px;">Nenhuma estação neste filtro</div>
                <div class="aura-sub">Agentes reais do Antigravity, Codex, Claude Code e presença do ChatGPT aparecem automaticamente ao emitir eventos em <span class="aura-mono">POST /api/v1/ai/events</span>.</div>
              </div>
            `}
        </div>

        <div class="aura-card elevated" style="position:sticky; top:12px;">
          <div class="aura-card-head">
            <div class="aura-card-title">Inspetor da Estação</div>
            ${selected ? pill(selected.isPresence ? 'PRESENÇA' : (selected.providerType || 'AI'), 'iris') : ''}
          </div>
          ${selected ? `
            <div style="display:flex; gap:6px; margin-bottom:10px;">
              <input id="ai-alias-input" class="aura-input" placeholder="Nome de exibição personalizado" value="${esc(selected.displayName || selected.agentName || '')}" style="flex:1; padding:6px 10px; font-size:12.5px;">
              <button type="button" id="ai-alias-save" class="aura-btn" style="min-height:36px; padding:0 12px; font-size:12px;">Salvar Nome</button>
            </div>
            ${aliasFeedback ? `<div class="aura-sub" style="margin-bottom:8px; color:var(--aura-jade);">${esc(aliasFeedback)}</div>` : ''}
            <div class="aura-list">
              <div class="aura-list-row"><span>ID Técnico (Auditoria)</span><span class="aura-mono" style="font-size:11px;">${esc(selected.agentId)}</span></div>
              <div class="aura-list-row"><span>Estado Real</span><span>${pill((STATE_STYLE[selected.effectiveState || selected.state] || STATE_STYLE.IDLE).label, selected.isStale ? 'amber' : 'glacier')}</span></div>
              <div class="aura-list-row"><span>Papel / Modelo</span><span class="aura-mono" style="font-size:11px;">${esc(selected.metadata?.role || 'N/D')} · ${esc(selected.metadata?.model || 'N/D')}</span></div>
              <div class="aura-list-row"><span>Workspace / Projeto</span><span class="aura-mono" style="font-size:11px;">${esc(selected.workspace || 'N/D')} · ${esc(selected.project || 'N/D')}</span></div>
              <div class="aura-list-row"><span>Atividade</span><span style="font-size:12px; text-align:right;">${esc(selected.activity || 'N/D')}</span></div>
              <div class="aura-list-row"><span>Pai / Subagentes</span><span class="aura-mono" style="font-size:11px;">${esc(selected.parentAgentId || 'Orquestrador Raiz')} · ${selected.subagents?.length || 0} sub(s)</span></div>
              <div class="aura-list-row"><span>Última Atividade</span><span class="aura-mono" style="font-size:11px;">${selected.lastActivityAt ? esc(new Date(selected.lastActivityAt).toLocaleTimeString('pt-BR')) : 'N/D'} (${fmtAge(selected.ageSec)})</span></div>
              <div class="aura-list-row"><span>Ferramentas</span><span class="aura-mono" style="font-size:11px;">${selected.toolsUsed?.length ? esc(selected.toolsUsed.join(', ')) : 'N/D'}</span></div>
              <div class="aura-list-row"><span>Tokens / Custo</span><span class="aura-mono" style="font-size:11px;">${selected.tokensUsed != null ? selected.tokensUsed.toLocaleString('pt-BR') : 'N/D'} · ${selected.costUsd != null ? `US$ ${selected.costUsd}` : 'N/D'}</span></div>
            </div>
          ` : '<div class="aura-sub">Toque em qualquer estação no escritório 2.5D para inspecionar seus metadados reais.</div>'}
        </div>
      </div>

      <div class="aura-card" style="margin-top:14px;">
        <div class="aura-card-head">
          <div class="aura-card-title">Timeline de Eventos Reais (${events.length})</div>
          <span class="aura-sub">Metadados deduplicados · sem captura de código ou conversas</span>
        </div>
        <div class="aura-list" style="max-height:210px; overflow-y:auto;">
          ${events.length ? events.map(e => `
            <div class="aura-list-row" style="font-size:12px;">
              <div><strong>${esc(e.agentName || e.agentId)}</strong> (${esc(e.providerType || 'AI')}) · ${esc(e.state)} ${e.activity ? `— ${esc(e.activity)}` : ''} ${e.toolName ? `<span class="aura-pill muted">${esc(e.toolName)}</span>` : ''}</div>
              <div class="aura-sub aura-mono">${e.timestamp ? esc(new Date(e.timestamp).toLocaleTimeString('pt-BR')) : ''}</div>
            </div>
          `).join('') : '<div class="aura-sub">Nenhum evento registrado.</div>'}
        </div>
      </div>
    `;

    stage.querySelectorAll('[data-ai-filter]').forEach(b => b.addEventListener('click', () => { activeFilter = b.dataset.aiFilter; paint(); }));
    stage.querySelectorAll('[data-ai-collapse]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.aiCollapse;
      if (collapsedSectors.has(k)) collapsedSectors.delete(k); else collapsedSectors.add(k);
      paint();
    }));
    stage.querySelectorAll('[data-ai-agent]').forEach(b => b.addEventListener('click', () => { selectedAgentId = b.dataset.aiAgent; aliasFeedback = ''; paint(); }));
    stage.querySelector('#ai-toggle-diag')?.addEventListener('click', () => { showDiagnostics = !showDiagnostics; paint(); });
    stage.querySelector('#ai-studio-btn')?.addEventListener('click', () => onNavigate && onNavigate('settings'));
    stage.querySelector('#ai-refresh-btn')?.addEventListener('click', () => onRefresh && onRefresh());
    stage.querySelector('#ai-alias-save')?.addEventListener('click', async () => {
      if (!selected || !api) return;
      const val = (stage.querySelector('#ai-alias-input')?.value || '').trim();
      try {
        await api.patch(`/ai/agents/${encodeURIComponent(selected.agentId)}/alias`, { displayName: val });
        selected.displayName = val || selected.agentName;
        aliasFeedback = 'Nome de exibição salvo no PostgreSQL (ID de auditoria preservado).';
        paint();
      } catch (err) {
        aliasFeedback = `Erro ao salvar nome: ${err.message}`;
        paint();
      }
    });
  };

  paint();
}
